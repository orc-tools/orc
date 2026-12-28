"""Guarded, journaled, crash-resumable project deletion and /api/project-delete routes."""
import contextlib
from datetime import datetime, timezone
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import tempfile
from urllib.parse import parse_qs, quote

import project_setup
import run_relationships


class ProjectDeleteAuthorityError(Exception):
    """A destructive project inventory could not be proved complete."""


def project_slug(project):
    name = os.path.basename(os.path.normpath(os.path.expanduser(project)))
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "project"


def local_memory_path(config_dir, repo):
    """Find existing local memory data for permanent project deletion."""
    path = Path(repo).expanduser().resolve()
    if (path / ".git").is_file():
        path = project_setup.canonical_repo(path)
    key = hashlib.sha256(str(path).encode()).hexdigest()
    return Path(config_dir) / "context" / "memory" / (key + ".sqlite3")


def normalize_journal(journal):
    if not isinstance(journal, dict) or journal.get("schemaVersion") != 1:
        return journal
    targets = journal.get("targets")
    completed = journal.get("completed")
    if isinstance(targets, dict):
        targets.pop("remoteRuns", None)
    if isinstance(completed, dict):
        completed.pop("remoteKeys", None)
    if journal.get("stage") == "remote":
        journal["stage"] = "worktrees"
        journal.pop("error", None)
    return journal


def update_progress(journal, stage, error=None):
    journal["stage"] = stage
    if error:
        journal["error"] = error
    else:
        journal.pop("error", None)
    journal["updatedAt"] = datetime.now(timezone.utc).isoformat().replace(
        "+00:00", "Z")


def valid_journal(journal, project):
    if (not isinstance(journal, dict)
            or journal.get("schemaVersion") != 1
            or journal.get("project") != project
            or not isinstance(journal.get("confirmationToken"), str)
            or not isinstance(journal.get("targets"), dict)
            or not isinstance(journal.get("completed"), dict)):
        return False
    targets, completed = journal["targets"], journal["completed"]
    if (not isinstance(targets.get("localRuns"), list)
            or not isinstance(targets.get("worktrees"), list)
            or not isinstance(targets.get("private"), dict)
            or not isinstance(completed.get("worktrees"), list)
            or not isinstance(completed.get("localRuns"), list)
            or not isinstance(completed.get("privateFiles"), list)
            or not isinstance(completed.get("config"), bool)
            or not all(isinstance(value, str) for key in (
                "worktrees", "localRuns", "privateFiles")
                       for value in completed[key])):
        return False
    local_ids = []
    for run in targets["localRuns"]:
        run_id = run.get("runId") if isinstance(run, dict) else None
        if (not isinstance(run_id, str) or not run_id
                or run_id.startswith(".") or "/" in run_id or "\\" in run_id):
            return False
        local_ids.append(run_id)
    if len(local_ids) != len(set(local_ids)):
        return False
    for target in targets["worktrees"]:
        worktree = target.get("worktree") if isinstance(target, dict) else None
        path = worktree.get("path") if isinstance(worktree, dict) else None
        if (not isinstance(target, dict)
                or target.get("runId") not in set(local_ids)
                or not isinstance(worktree, dict)
                or path is not None and not isinstance(path, str)):
            return False
    if set(targets["private"]) not in ({"glossary"}, {"glossary", "memory"}):
        return False
    private_targets = {value for value in targets["private"].values()
                       if isinstance(value, str)}
    worktree_targets = {
        target["worktree"].get("path") or target["runId"]
        for target in targets["worktrees"]}
    local_targets = {run["runId"] for run in targets["localRuns"]}
    return (all(value is None or isinstance(value, str)
                for value in targets["private"].values())
            and set(completed["worktrees"]).issubset(worktree_targets)
            and set(completed["localRuns"]).issubset(local_targets)
            and set(completed["privateFiles"]).issubset(private_targets))


class Service:
    """Project-deletion preview, transactional confirmation, and HTTP handlers."""

    def __init__(
        self,
        *,
        runs,
        config_dir,
        live_statuses,
        canonical_path,
        read_config,
        config_guard,
        write_config,
        fsync_directory,
        merge_lock_path,
        read_merge_queue,
        worktree_dirty_error,
        teardown_worktree,
    ):
        self._runs = runs
        self._config_dir = config_dir
        self._live_statuses = live_statuses
        self._canonical_path = canonical_path
        self._read_config = read_config
        self._config_guard = config_guard
        self._write_config = write_config
        self._fsync_directory = fsync_directory
        self._merge_lock_path = merge_lock_path
        self._read_merge_queue = read_merge_queue
        self._worktree_dirty_error = worktree_dirty_error
        self._teardown_worktree = teardown_worktree

    def digest(self, project):
        return hashlib.sha256(
            self._canonical_path(project).encode()).hexdigest()[:16]

    def journal_path(self, project):
        return os.path.join(
            self._runs(), ".project-delete-%s.json" % self.digest(project))

    @contextlib.contextmanager
    def lock(self, project):
        """Serialize project deletion with run, queue, and merge mutations."""
        os.makedirs(self._runs(), exist_ok=True)
        project_root = os.path.realpath(
            os.path.expanduser(self._canonical_path(project)))
        lock_root = project_root if os.path.isdir(project_root) else self._config_dir()
        project_fd = os.open(lock_root, os.O_RDONLY)
        try:
            fcntl.flock(project_fd, fcntl.LOCK_EX)
            meta = {"mainRepoPath": project_root}
            with open(self._merge_lock_path(meta), "a+") as handle:
                fcntl.flock(handle.fileno(), fcntl.LOCK_EX)
                try:
                    yield
                finally:
                    fcntl.flock(handle.fileno(), fcntl.LOCK_UN)
        finally:
            fcntl.flock(project_fd, fcntl.LOCK_UN)
            os.close(project_fd)

    def queue_entries(self, project):
        data, error = self._read_merge_queue(
            {"mainRepoPath": os.path.expanduser(project)})
        if error:
            raise ProjectDeleteAuthorityError("project merge queue is malformed")
        return list(data["entries"])

    def private_paths(self, project):
        """Resolve only Orc-private, deterministic project state."""
        memory = local_memory_path(self._config_dir(), project)
        return {
            **({"memory": str(memory)} if memory.exists() else {}),
            "glossary": os.path.join(
                self._config_dir(), "context", project_slug(project) + ".md"),
        }

    def validate_private_paths(self, private):
        """Fail closed if an Orc-private parent escapes through a symlink."""
        context_root = os.path.realpath(
            os.path.join(self._config_dir(), "context"))
        lexical_root = os.path.abspath(
            os.path.join(self._config_dir(), "context"))
        for path in private.values():
            if not path:
                continue
            try:
                lexical = os.path.abspath(path)
                parent = os.path.realpath(os.path.dirname(path))
                if (os.path.commonpath([lexical_root, lexical]) != lexical_root
                        or os.path.commonpath([context_root, parent]) != context_root):
                    raise ProjectDeleteAuthorityError(
                        "private context path escapes Orc ownership")
            except (OSError, ValueError) as exc:
                if isinstance(exc, ProjectDeleteAuthorityError):
                    raise
                raise ProjectDeleteAuthorityError(
                    "private context ownership could not be verified") from exc

    def worktree_error(self, project, wt):
        if not isinstance(wt, dict) or not wt.get("enabled"):
            return None
        path = wt.get("path")
        if wt.get("managedByOrc") is not True or wt.get("handedTo"):
            return "worktree was not created by Orc"
        if not isinstance(path, str) or not path.strip():
            return "managed worktree has no path"
        root = os.path.realpath(os.path.expanduser(project)) + "-worktrees"
        resolved = os.path.realpath(os.path.expanduser(path))
        if not (resolved + os.sep).startswith(root + os.sep):
            return "worktree path is outside the managed root"
        if wt.get("adapter") not in (None, "generic", "devd"):
            return "worktree adapter is not recognized"
        return self._worktree_dirty_error(resolved)

    def inventory(self, project):
        project = self._canonical_path(project.strip()) if isinstance(project, str) else ""
        if not project:
            raise ProjectDeleteAuthorityError("missing project")
        config, _mtime, config_error = self._read_config()
        if config_error:
            raise ProjectDeleteAuthorityError("config.json is malformed")
        runs_dir = self._runs()
        local, known_projects = [], set()
        repos = config.get("repos") if isinstance(config.get("repos"), dict) else {}
        for key in repos:
            if isinstance(key, str):
                known_projects.add(self._canonical_path(key))
        try:
            names = sorted(os.listdir(runs_dir))
        except FileNotFoundError:
            names = []
        except OSError as exc:
            raise ProjectDeleteAuthorityError("could not inventory local runs") from exc
        question_projects = None
        for name in names:
            run_dir = os.path.join(runs_dir, name)
            if name.startswith(".") or not os.path.isdir(run_dir):
                continue
            meta_path = os.path.join(run_dir, "meta.json")
            try:
                with open(meta_path) as handle:
                    meta = json.load(handle)
            except (OSError, ValueError) as exc:
                raise ProjectDeleteAuthorityError(
                    "local run %s has malformed metadata" % name) from exc
            # A No project run belongs to no project, so no deletion takes it.
            if meta.get("noProject") is True:
                continue
            repo = meta.get("mainRepoPath") or meta.get("repoPath")
            if not repo and meta.get("outcome") == "question":
                if question_projects is None:
                    try:
                        store = run_relationships.read_store(self._config_dir())
                    except run_relationships.RelationshipStoreError as exc:
                        raise ProjectDeleteAuthorityError("question ownership is unreadable") from exc
                    question_projects = run_relationships.question_projects_by_run(store)
                if name not in question_projects:
                    continue
                repo = run_relationships.question_project_from_rows(question_projects[name])
            if not isinstance(repo, str) or not repo.strip():
                raise ProjectDeleteAuthorityError(
                    "local run %s has no project identity" % name)
            identity = self._canonical_path(repo)
            known_projects.add(identity)
            if identity == project:
                local.append({
                    "runId": name,
                    "title": meta.get("title") or name,
                    "status": meta.get("status"),
                    "path": run_dir,
                    "worktree": meta.get("worktree"),
                })
        queues = self.queue_entries(project)
        if project not in known_projects:
            raise ProjectDeleteAuthorityError("project not found")

        live_statuses = self._live_statuses()
        blockers = []
        for run in local:
            if run.get("status") in live_statuses:
                blockers.append({
                    "type": "run", "runId": run["runId"],
                    "title": run["title"], "status": run.get("status"),
                    "href": "#" + quote(run["runId"], safe=""),
                })
        for entry in queues:
            blockers.append({
                "type": "queue", "runId": entry["runId"],
                "title": next((run["title"] for run in local
                               if run["runId"] == entry["runId"]), entry["runId"]),
                "status": "queued",
                "href": "#" + quote(entry["runId"], safe=""),
                "claimed": bool(entry.get("claimToken")),
            })

        worktrees = {}
        for run in local:
            wt = run.get("worktree")
            if not isinstance(wt, dict) or not wt.get("enabled"):
                continue
            path = wt.get("path") or "run:%s" % run["runId"]
            if path in worktrees:
                continue
            worktrees[path] = {"runId": run["runId"], "worktree": wt}
            error = self.worktree_error(project, wt)
            if error:
                blockers.append({
                    "type": "worktree", "runId": run["runId"],
                    "title": run["title"], "status": "unsafe",
                    "href": "#" + quote(run["runId"], safe=""),
                    "detail": error,
                })

        private = self.private_paths(project)
        self.validate_private_paths(private)
        hazards = []
        slug = project_slug(project)
        collisions = sorted(other for other in known_projects
                            if other != project and project_slug(other) == slug)
        if collisions and os.path.lexists(private["glossary"]):
            blockers.append({
                "type": "glossary-collision", "status": "ambiguous",
                "title": "Project glossary is shared by multiple projects",
                "projects": collisions,
                "detail": "Rename or separate the colliding glossary before deletion",
            })
            private["glossary"] = None

        result = {
            "project": project,
            "localRuns": local,
            "worktrees": list(worktrees.values()),
            "private": private,
            "blockers": blockers,
            "hazards": hazards,
            "counts": {
                "runs": len(local),
                "localRuns": len(local),
                "worktrees": len(worktrees),
                "privateFiles": sum(bool(path and os.path.lexists(path))
                                    for path in private.values()),
            },
        }
        token_body = {
            "project": project,
            "local": [(run["runId"], run.get("status"),
                       (run.get("worktree") or {}).get("path")) for run in local],
            "queues": [(entry["runId"], entry.get("sequence"),
                        entry.get("claimToken")) for entry in queues],
            "blockers": blockers,
            "private": private,
        }
        result["confirmationToken"] = hashlib.sha256(json.dumps(
            token_body, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
        return result

    def preview(self, project):
        project = self._canonical_path(project.strip()) if isinstance(project, str) else ""
        journal = None
        try:
            with open(self.journal_path(project)) as handle:
                journal = json.load(handle)
        except FileNotFoundError:
            pass
        except (OSError, ValueError) as exc:
            raise ProjectDeleteAuthorityError(
                "project deletion journal is malformed") from exc
        journal = normalize_journal(journal)
        if journal is not None and not valid_journal(journal, project):
            raise ProjectDeleteAuthorityError("project deletion journal is malformed")
        try:
            inventory = self.inventory(project)
        except ProjectDeleteAuthorityError as exc:
            if journal is None or str(exc) != "project not found":
                raise
            inventory = {
                "project": project, "counts": {
                    "runs": 0, "localRuns": 0,
                    "worktrees": 0, "privateFiles": 0},
                "blockers": [], "hazards": [],
                "confirmationToken": journal["confirmationToken"],
            }
        result = {
            "project": inventory["project"],
            "counts": inventory["counts"],
            "blockers": inventory["blockers"],
            "hazards": inventory["hazards"],
            "confirmationToken": (journal or inventory)["confirmationToken"],
        }
        if journal is not None:
            result["progress"] = {
                "stage": journal.get("stage"),
                "completed": journal["completed"],
            }
        return result

    def write_journal(self, path, journal):
        try:
            os.makedirs(os.path.dirname(path), exist_ok=True)
            fd, temporary = tempfile.mkstemp(
                dir=os.path.dirname(path), prefix=".project-delete.", suffix=".tmp")
            with os.fdopen(fd, "w") as handle:
                json.dump(journal, handle, indent=2)
                handle.write("\n")
                handle.flush()
                os.fsync(handle.fileno())
            os.replace(temporary, path)
            return self._fsync_directory(os.path.dirname(path))
        except OSError:
            with contextlib.suppress(OSError, UnboundLocalError):
                os.unlink(temporary)
            return False

    def retry_response(self, journal, path, stage, error):
        update_progress(journal, stage, error)
        self.write_journal(path, journal)
        return ({
            "ok": False, "complete": False, "retryable": True,
            "project": journal["project"], "error": error,
            "progress": {
                "stage": stage, "completed": journal["completed"],
            },
        }, 200)

    def remove_project_config(self, project):
        try:
            with self._config_guard():
                return self.remove_project_config_locked(project)
        except OSError:
            return None, "could not lock config.json"

    def remove_project_config_locked(self, project):
        config, _mtime, broken = self._read_config()
        if broken:
            return None, "config.json is malformed"
        # read_config hands out its memoized object — this is the one caller that
        # edits the parsed config in place, so it works on its own copy.
        config = json.loads(json.dumps(config))
        repos = config.get("repos")
        if isinstance(repos, dict):
            config["repos"] = {key: value for key, value in repos.items()
                               if not isinstance(key, str)
                               or self._canonical_path(key) != project}
        ui = config.get("ui")
        if isinstance(ui, dict) and isinstance(ui.get("projectOrder"), list):
            ui["projectOrder"] = [key for key in ui["projectOrder"]
                                  if not isinstance(key, str)
                                  or self._canonical_path(key) != project]
        worktree = config.get("worktree")
        if isinstance(worktree, dict):
            legacy = worktree.get("repos")
            if isinstance(legacy, dict):
                worktree["repos"] = {key: value for key, value in legacy.items()
                                     if not isinstance(key, str)
                                     or self._canonical_path(key) != project}
            for field in ("railsWorktreeCliRepos", "cliRepos"):
                values = worktree.get(field)
                if isinstance(values, list):
                    worktree[field] = [key for key in values
                                       if not isinstance(key, str)
                                       or self._canonical_path(key) != project]
        return self._write_config(config)

    def confirm(self, project, confirmation_token):
        project = self._canonical_path(project.strip()) if isinstance(project, str) else ""
        journal_path = self.journal_path(project)
        with self.lock(project):
            try:
                with open(journal_path) as handle:
                    journal = json.load(handle)
            except FileNotFoundError:
                journal = None
            except (OSError, ValueError):
                return ({"ok": False, "retryable": False,
                         "error": "project deletion journal is malformed"}, 409)

            journal = normalize_journal(journal)
            if journal is not None and not valid_journal(journal, project):
                return ({"ok": False, "retryable": False,
                         "error": "project deletion journal is malformed"}, 409)
            try:
                inventory = self.inventory(project)
            except ProjectDeleteAuthorityError as exc:
                # Final journal removal is itself retryable. Once every selected
                # record is gone, "project not found" is expected authority, not
                # permission to start a new deletion transaction.
                if journal is None or str(exc) != "project not found":
                    return ({"ok": False, "retryable": True,
                             "error": str(exc)}, 409)
                inventory = {
                    "project": project, "localRuns": [],
                    "worktrees": [], "blockers": [], "hazards": [],
                    "counts": {"runs": 0, "localRuns": 0, "worktrees": 0,
                               "privateFiles": 0},
                    "confirmationToken": journal["confirmationToken"],
                }

            if inventory["blockers"]:
                return ({
                    "ok": False, "retryable": False,
                    "error": "project deletion is blocked",
                    "project": project,
                    "counts": inventory["counts"],
                    "blockers": inventory["blockers"],
                    "hazards": inventory["hazards"],
                    "confirmationToken": inventory["confirmationToken"],
                }, 409)
            if journal is None:
                if confirmation_token != inventory["confirmationToken"]:
                    preview = self.preview(project)
                    preview.update({"ok": False, "retryable": False,
                                    "error": "project inventory changed"})
                    return preview, 409
                journal = {
                    "schemaVersion": 1, "project": project,
                    "confirmationToken": confirmation_token,
                    "targets": {
                        "localRuns": inventory["localRuns"],
                        "worktrees": inventory["worktrees"],
                        "private": inventory["private"],
                    },
                    "completed": {
                        "worktrees": [], "localRuns": [],
                        "privateFiles": [], "config": False,
                    },
                    "stage": "worktrees",
                }
                if not self.write_journal(journal_path, journal):
                    return ({"ok": False, "retryable": True,
                             "error": "could not create project deletion journal"}, 200)
            else:
                if confirmation_token != journal.get("confirmationToken"):
                    return ({"ok": False, "retryable": False,
                             "error": "confirmation token does not own this retry"}, 409)
                target_local = {run["runId"] for run in journal["targets"]["localRuns"]}
                target_worktrees = {
                    target["worktree"].get("path") or target["runId"]
                    for target in journal["targets"]["worktrees"]}
                if ({run["runId"] for run in inventory["localRuns"]} - target_local
                        or {(target["worktree"].get("path") or target["runId"])
                            for target in inventory["worktrees"]} - target_worktrees):
                    preview = self.preview(project)
                    preview.update({"ok": False, "retryable": False,
                                    "error": "project inventory changed"})
                    return preview, 409

            completed = journal["completed"]
            for target in journal["targets"]["worktrees"]:
                run_id, wt = target["runId"], target["worktree"]
                marker = wt.get("path") or run_id
                if marker in completed["worktrees"]:
                    continue
                error = self.worktree_error(project, wt)
                if error:
                    return self.retry_response(
                        journal, journal_path, "worktrees", error)
                ok, error = self._teardown_worktree(
                    run_id, wt, os.path.expanduser(project),
                    allow_disposable_cleanup=False)
                if not ok:
                    return self.retry_response(
                        journal, journal_path, "worktrees",
                        error or "could not remove managed worktree")
                completed["worktrees"].append(marker)
                update_progress(journal, "worktrees")
                if not self.write_journal(journal_path, journal):
                    return self.retry_response(
                        journal, journal_path, "worktrees",
                        "could not persist worktree cleanup progress")

            runs_dir = self._runs()
            runs_root = os.path.realpath(runs_dir)
            for target in journal["targets"]["localRuns"]:
                run_id = target["runId"]
                if run_id in completed["localRuns"]:
                    continue
                run_path = os.path.join(runs_dir, run_id)
                resolved = os.path.realpath(run_path)
                if (not run_id or run_id.startswith(".") or os.sep in run_id
                        or not resolved.startswith(runs_root + os.sep)
                        or os.path.islink(run_path)):
                    return self.retry_response(
                        journal, journal_path, "local-runs",
                        "local run path failed ownership validation")
                try:
                    if run_relationships.valid_run_id(run_id):
                        side = run_relationships.side_chat_dir(runs_dir, run_id)
                        if side.is_dir():
                            shutil.rmtree(side)
                    if os.path.isdir(run_path):
                        shutil.rmtree(run_path)
                except OSError as exc:
                    return self.retry_response(
                        journal, journal_path, "local-runs",
                        "could not remove local run %s: %s" % (run_id, exc))
                completed["localRuns"].append(run_id)
                update_progress(journal, "local-runs")
                if not self.write_journal(journal_path, journal):
                    return self.retry_response(
                        journal, journal_path, "local-runs",
                        "could not persist local cleanup progress")

            try:
                self.validate_private_paths(journal["targets"]["private"])
            except ProjectDeleteAuthorityError as exc:
                return self.retry_response(
                    journal, journal_path, "private-context", str(exc))
            for key, path in journal["targets"]["private"].items():
                if not path or path in completed["privateFiles"]:
                    continue
                try:
                    if os.path.lexists(path):
                        os.unlink(path)
                except OSError as exc:
                    return self.retry_response(
                        journal, journal_path, "private-context",
                        "could not remove private %s: %s" % (key, exc))
                completed["privateFiles"].append(path)
                update_progress(journal, "private-context")
                if not self.write_journal(journal_path, journal):
                    return self.retry_response(
                        journal, journal_path, "private-context",
                        "could not persist private cleanup progress")

            config_mtime = None
            if not completed["config"]:
                config_mtime, error = self.remove_project_config(project)
                if error:
                    return self.retry_response(
                        journal, journal_path, "config", error)
                completed["config"] = True
                update_progress(journal, "config")
                if not self.write_journal(journal_path, journal):
                    return self.retry_response(
                        journal, journal_path, "config",
                        "could not persist config cleanup progress")
            try:
                os.unlink(journal_path)
            except FileNotFoundError:
                pass
            except OSError as exc:
                return self.retry_response(
                    journal, journal_path, "journal-finalize",
                    "cleanup finished but the journal could not be removed: %s" % exc)
            if not self._fsync_directory(os.path.dirname(journal_path)):
                return self.retry_response(
                    journal, journal_path, "journal-finalize",
                    "cleanup finished but journal removal could not be made durable")
            return ({
                "ok": True, "complete": True, "retryable": False,
                "project": project, "counts": inventory["counts"],
                "hazards": inventory["hazards"], "configMtime": config_mtime,
            }, 200)

    def get(self, handler, path):
        if path != "/api/project-delete":
            return False
        query = handler.path.split("?", 1)[1] if "?" in handler.path else ""
        project = (parse_qs(query).get("project") or [""])[0].strip()
        if not project:
            handler.json_error(400, "missing project", False)
            return True
        try:
            preview = self.preview(project)
        except ProjectDeleteAuthorityError as exc:
            handler.json_error(409, str(exc), False)
            return True
        handler.send_body(json.dumps(preview).encode(), "application/json")
        return True

    def post(self, handler, path):
        if path != "/api/project-delete":
            return False
        try:
            length = int(handler.headers.get("Content-Length") or 0)
        except ValueError:
            handler.send_error(400)
            return True
        if length <= 0 or length > 64 * 1024:
            handler.send_error(400)
            return True
        try:
            data = json.loads(handler.rfile.read(length))
        except ValueError:
            handler.json_error(400, "invalid JSON", False)
            return True
        if (not isinstance(data, dict)
                or not isinstance(data.get("project"), str)
                or not data["project"].strip()
                or not isinstance(data.get("confirmationToken"), str)
                or not data["confirmationToken"].strip()):
            handler.json_error(
                400, "expected {project: string, confirmationToken: string}",
                False)
            return True
        result, status = self.confirm(data["project"], data["confirmationToken"])
        handler._respond(
            status, json.dumps(result).encode(), "application/json")
        return True
