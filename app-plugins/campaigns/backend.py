"""HTTP API routes and background scheduler for Orc Projects."""
from __future__ import annotations

import contextlib
import functools
import json
import os
import re
import shutil
import threading
import time
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import connect_files
import model_defaults
import model_upgrades
import project_settings
import run_pull_request

from . import campaign_engine, campaign_store, features, linear_client, project_pages, project_routes
from .campaign_store import CampaignError

PREFIX = "/api/campaigns"
BODY_LIMIT = 512 * 1024
HIDDEN_PROJECTS = "hiddenProjects"
# How often a feature's Linear projects are read again, and how long after it
# starts a run is still looked up to join a feature.
LINEAR_SYNC_SECONDS = 15 * 60
JOIN_WINDOW_SECONDS = 2 * 24 * 3600
JOIN_STATE = ".linear-joined.json"
JOIN_STATE_LIMIT = 500
JOIN_EVERY_SECONDS = 60
# A run Linear will not answer for is given up on after this many tries.
JOIN_TRIES = 3
# Background reads give up sooner than one a person is waiting on.
BACKGROUND_TIMEOUT = 8


def issue_ref(meta: dict) -> str:
    """The Linear issue a run started from, such as ZER-414, or ""."""
    ticket = run_pull_request.run_ticket(meta, lambda: None, None) if isinstance(meta, dict) else None
    return ticket["ref"] if ticket else ""

SLUG_ACTION_RE = re.compile(
    r"^/api/campaigns/([a-z0-9-]+)(?:/(repository|delete|sync-linear|linear|done|deadline|rename|context|decisions|diagrams|chat|chat/stop|runs/new|runs/link|automations|drafts))?$"
)


def _only(data: dict, *allowed: str):
    extra = set(data.keys()) - set(allowed)
    if extra:
        raise campaign_store.invalid("Unexpected field: " + ", ".join(sorted(extra)))


class Service:
    def __init__(self, context: dict):
        self.context = context
        config_fn = context.get("config_dir")
        self.config_dir = config_fn() if callable(config_fn) else (Path(context["home"]) / ".orc")
        self.runs_dir = context.get("runs_dir") or (lambda: self.config_dir / "runs")
        self.store = campaign_store.Store(
            self.config_dir,
            functools.partial(model_defaults.default, "claude"),
            encryption_key=self._encryption_key,
        )
        self.chat = campaign_engine.ChatRunner(
            self.store,
            runs_dir=self.runs_dir,
            allow_network=lambda: bool(self.context.get("allow_network")),
        )
        self.scheduler = campaign_engine.Scheduler(
            self.store,
            runs_dir=self.runs_dir,
            notify=self._notify,
        )
        self.pages = project_routes.Pages(self)
        self._lock = threading.RLock()
        self._next_tick = 0.0
        self._next_linear_sync = time.monotonic() + LINEAR_SYNC_SECONDS
        self._next_linear_join = 0.0
        self._linear_worker = None
        self._join_tries = {}
        self._stopped = False
        pf = self._plugin_files()
        if pf is not None:
            pf.register("campaigns", self)

    def _encryption_key(self):
        getter = self.context.get("encryption_key")
        return getter() if callable(getter) else None

    def _plugin_files(self):
        getter = self.context.get("plugin_files")
        return getter() if callable(getter) else None

    def _notify_sync(self):
        pf = self._plugin_files()
        if pf is not None:
            pf.notify_changed("campaigns")

    def sync(self, client, state, base_dir):
        home = Path(self.context.get("home") or Path.home()).resolve()
        home_str = str(home)
        key = self._encryption_key()

        def to_portable(path_str: str) -> str:
            if not isinstance(path_str, str):
                return path_str
            try:
                real = str(Path(path_str).expanduser().resolve())
            except OSError:
                real = path_str
            if real == home_str:
                return "~"
            if real.startswith(home_str + os.sep):
                return "~/" + real[len(home_str) + 1:].replace("\\", "/")
            return path_str

        def from_portable(path_str: str) -> str:
            if not isinstance(path_str, str):
                return path_str
            if path_str == "~":
                return home_str
            if path_str.startswith("~/"):
                return str((home / path_str[2:]).resolve())
            return path_str

        def list_local():
            out = []
            for slug in self.store.slugs():
                folder = self.store.root / slug
                for name in (campaign_store.CAMPAIGN_JSON, campaign_store.CONTEXT_MD,
                             campaign_store.DECISIONS_MD, campaign_store.AUTOMATIONS_JSON,
                             campaign_store.CHAT_JSON):
                    if (folder / name).is_file():
                        out.append(f"{slug}/{name}")
                diag_dir = folder / campaign_store.DIAGRAMS_DIR
                if diag_dir.is_dir():
                    for p in sorted(diag_dir.iterdir()):
                        if p.is_file() and not p.is_symlink() and campaign_store.DIAGRAM_RE.fullmatch(p.name):
                            out.append(f"{slug}/{campaign_store.DIAGRAMS_DIR}/{p.name}")
            return sorted(out)

        def read_local(rel: str):
            parts = rel.split("/")
            if len(parts) < 2 or not campaign_store.SLUG_RE.fullmatch(parts[0]):
                return None
            target = self.store.root.joinpath(*parts)
            if not target.is_file() or target.is_symlink():
                return None
            if parts[1] == campaign_store.CAMPAIGN_JSON and len(parts) == 2:
                data = campaign_store._read_json(target, key=key)
                if not isinstance(data, dict):
                    return None
                portable = dict(data)
                if isinstance(portable.get("repos"), list):
                    portable["repos"] = [to_portable(r) for r in portable["repos"]]
                return (json.dumps(portable, indent=2, ensure_ascii=False) + "\n").encode("utf-8")
            if target.suffix == ".json":
                data = campaign_store._read_json(target, key=key)
                if data is None:
                    return None
                return (json.dumps(data, indent=2, ensure_ascii=False) + "\n").encode("utf-8")
            return campaign_store._read_text(target, key=key).encode("utf-8")

        def write_local(rel: str, raw: bytes):
            parts = rel.split("/")
            if len(parts) < 2 or not campaign_store.SLUG_RE.fullmatch(parts[0]):
                return
            if len(parts) == 3 and parts[1] == campaign_store.DIAGRAMS_DIR:
                if not campaign_store.DIAGRAM_RE.fullmatch(parts[2]):
                    return
            elif len(parts) != 2 or parts[1] not in (
                campaign_store.CAMPAIGN_JSON, campaign_store.CONTEXT_MD,
                campaign_store.DECISIONS_MD, campaign_store.AUTOMATIONS_JSON, campaign_store.CHAT_JSON
            ):
                return
            target = self.store.root.joinpath(*parts)
            if parts[1] == campaign_store.CAMPAIGN_JSON and len(parts) == 2:
                try:
                    data = json.loads(raw.decode("utf-8"))
                except (ValueError, UnicodeDecodeError):
                    return
                if isinstance(data, dict) and isinstance(data.get("repos"), list):
                    data["repos"] = [from_portable(r) for r in data["repos"]]
                campaign_store._write_json(target, data, key=key)
                return
            if target.suffix == ".json":
                try:
                    data = json.loads(raw.decode("utf-8"))
                except (ValueError, UnicodeDecodeError):
                    return
                campaign_store._write_json(target, data, key=key)
                return
            campaign_store._write_atomic(target, raw, key=key)

        def delete_local(rel: str):
            parts = rel.split("/")
            if len(parts) < 2 or not campaign_store.SLUG_RE.fullmatch(parts[0]):
                return
            target = self.store.root.joinpath(*parts)
            with contextlib.suppress(OSError):
                if target.is_file():
                    target.unlink()
            folder = self.store.root / parts[0]
            if folder.is_dir() and not (folder / campaign_store.CAMPAIGN_JSON).exists():
                with contextlib.suppress(OSError):
                    shutil.rmtree(folder)

        return connect_files.sync_file_tree(
            client,
            list_local=list_local,
            read_local=read_local,
            write_local=write_local,
            delete_local=delete_local,
            state=state,
            base_dir=base_dir,
        )

    def _notify(self, title: str, message: str, route: str):
        fn = self.context.get("notify_plugin")
        if callable(fn):
            fn(title, message, route)

    def _read_secret(self, name: str) -> str:
        reader = self.context.get("read_secret")
        if not callable(reader):
            return ""
        try:
            return reader(name) or ""
        except Exception:
            return ""

    def _projects(self) -> dict[str, str]:
        fn = self.context.get("automation_projects")
        return fn() if callable(fn) else {}

    def _config(self) -> dict:
        fn = self.context.get("read_config")
        config = fn()[0] if callable(fn) else None
        return config if isinstance(config, dict) else {}

    def _hidden(self) -> list[str]:
        ui = self._config().get("ui")
        rows = ui.get(HIDDEN_PROJECTS) if isinstance(ui, dict) else None
        return [path for path in rows if isinstance(path, str)] if isinstance(rows, list) else []

    def _project_rows(self) -> list[dict]:
        """Every project as {path, name}. `path` is the key Settings files it
        under, which is what a project's page and the switcher go by."""
        repos = self._config().get("repos") or {}
        keys = {features.real(key): key for key in repos if isinstance(key, str)}
        rows = []
        for path in self._projects():
            key = keys.get(features.real(path), path)
            name = project_settings.display_name(repos.get(key)) or Path(features.real(path)).name or path
            rows.append({"path": key, "name": name})
        return rows

    def _overview(self, rows: list[dict]) -> list[dict]:
        found = features.overview(self._project_rows(), rows, self.store.run_facts(self._runs_path()), self._hidden())
        return [{**row, "id": project_pages.page_id(row["path"])} for row in found]

    def project_logo(self, path) -> str | None:
        """The logo picked for a project, for core to show as its icon."""
        return self.pages.store.logo(path)

    def _listing(self) -> dict:
        rows = self.store.list(self._runs_path())
        overview = self._overview(rows)
        for row in rows:
            row["realRepos"] = [features.real(repo) for repo in row.get("repos") or []]
        return {"campaigns": rows, "overview": overview}

    def set_hidden(self, project, hidden) -> list[str]:
        """Take a project off the Projects list and the switcher, or bring it
        back. Its runs stay where they are, and it stays hidden until brought
        back, even when a new run starts in it."""
        known = {features.real(row["path"]): row["path"] for row in self._project_rows()}
        if not isinstance(project, str) or features.real(project) not in known or type(hidden) is not bool:
            raise campaign_store.invalid("Choose a project to hide or show.")
        path = known[features.real(project)]

        def change(config):
            ui = dict(config.get("ui")) if isinstance(config.get("ui"), dict) else {}
            kept = [entry for entry in ui.get(HIDDEN_PROJECTS) or []
                    if isinstance(entry, str) and features.real(entry) != features.real(path)]
            ui[HIDDEN_PROJECTS] = kept + ([path] if hidden else [])
            return {**config, "ui": ui}
        try:
            self.context["update_config"](change)
        except OSError as error:
            raise CampaignError(503, "Could not save the change. Try again.", "unavailable") from error
        return self._hidden()

    def feature_names(self) -> dict:
        """Each feature's name, by the runs linked to it and by its own id,
        which a run started inside it carries as `campaign`."""
        names = {"runs": {}, "slugs": {}}
        for slug in self.store.slugs():
            with contextlib.suppress(CampaignError, OSError):
                meta = self.store.load_meta(slug)
                names["slugs"][slug] = meta["name"]
                names["runs"].update(dict.fromkeys(meta.get("linkedRuns") or [], meta["name"]))
        return names

    def _linear_token(self) -> str:
        if not self.context.get("allow_network"):
            raise CampaignError(400, "Linear API is unavailable in previews.", "network_disabled")
        return self._read_secret("LINEAR_API_KEY")

    def sync_linear(self, slug: str, timeout: int = 25) -> dict:
        """Read a feature's Linear projects again: issues, target dates and completion."""
        meta = self.store.load_meta(slug)
        if not meta["linearProjects"]:
            raise campaign_store.invalid("This feature is not linked to a Linear project.")
        token = self._linear_token()
        return self.store.set_linear_projects(slug, [
            linear_client.fetch_project(token, project["projectId"], timeout=timeout)
            for project in meta["linearProjects"]])

    def _sync_all_linear(self):
        if not self.context.get("allow_network") or not self._read_secret("LINEAR_API_KEY"):
            return
        for slug in self.store.slugs():
            if self._stopped:
                return
            try:
                meta = self.store.load_meta(slug)
                if meta["linearProjects"] and not (meta["done"] and meta.get("doneBy") == "user"):
                    self.sync_linear(slug, timeout=BACKGROUND_TIMEOUT)
            except CampaignError as error:
                if error.code == "linear_network":
                    # Linear cannot be reached: the next round reads them all.
                    return
            except OSError:
                continue

    def _joined(self) -> list[str]:
        rows = campaign_store._read_json(self.store.root / JOIN_STATE, [])
        return [row for row in rows if isinstance(row, str)] if isinstance(rows, list) else []

    def join_linear_runs(self, limit: int = 3):
        """Put a run started from a Linear issue in the feature for that issue's
        Linear project, making the feature when there is none. Each run is
        looked up once, soon after it starts."""
        if not self.context.get("allow_network"):
            return
        token = self._read_secret("LINEAR_API_KEY")
        if not token:
            return
        seen = self._joined()
        claimed = {run for slug in self.store.slugs() for run in self.store.load_meta(slug).get("linkedRuns") or []}
        fresh = time.time() - JOIN_WINDOW_SECONDS
        pending = []
        for run_id, run, path in self.store._run_metadata(self._runs_path()):
            repo = run.get("mainRepoPath") or run.get("repoPath")
            folder = path.parent.stat()
            if (run_id in seen or run_id in claimed or run.get("campaign") or not repo
                    or run.get("route") == "orchestration-worker"
                    or getattr(folder, "st_birthtime", folder.st_ctime) < fresh):
                continue
            ref = issue_ref(run)
            if ref:
                pending.append((run_id, ref, str(repo)))
        # A run whose lookup failed waits behind the ones not tried yet.
        pending.sort(key=lambda row: self._join_tries.get(row[0], 0))
        for run_id, ref, repo in pending[:limit]:
            try:
                project = linear_client.project_for_issue(token, ref, timeout=BACKGROUND_TIMEOUT)
            except CampaignError as error:
                self._join_tries[run_id] = self._join_tries.get(run_id, 0) + 1
                if self._join_tries[run_id] >= JOIN_TRIES:
                    seen.append(run_id)
                if error.code == "linear_network":
                    # Linear cannot be reached: the rest wait for the next round.
                    break
                continue
            self._join_tries.pop(run_id, None)
            seen.append(run_id)
            if not project:
                continue
            feature = self.store.find_by_linear(project["projectId"])
            slug = feature["slug"] if feature else self.store.create(
                project["projectName"], repos=[repo], linear_projects=[project],
                brief=project.get("description") or "")["campaign"]["slug"]
            if feature and feature["done"]:
                # New work on a finished feature brings it back to the list.
                self.store.set_done(slug, False)
            self.store.add_repo(slug, repo)
            self.store.link_run(slug, run_id, link=True)
        if pending:
            self.store._ensure_root()
            campaign_store._write_json(self.store.root / JOIN_STATE, seen[-JOIN_STATE_LIMIT:])

    def _models(self) -> list[dict]:
        fn = self.context.get("plugin_offered_models")
        if callable(fn):
            rows = fn()
            if rows:
                return rows
        return [{"id": model, "label": model_defaults.label(model), "agent": agent}
                for agent, model in (("claude", model_defaults.OPUS), ("claude", model_defaults.SONNET),
                                     ("claude", model_defaults.HAIKU), ("codex", model_defaults.ASTRA))]

    def model_places(self, _config):
        """Each feature's chat and automation models, and the model that builds
        each project's page, for a model upgrade to move."""
        found = []
        names = {features.real(row["path"]): row["name"] for row in self._project_rows()}
        for project in self.pages.store.projects():
            model = self.pages.store.record(project)["model"]
            agent = model_defaults.agent_of(model)
            if agent and project in names:
                found.append(model_upgrades.stored_place("project-pages", "Project pages", agent, model, functools.partial(
                    self.pages.store.move_model, project), items=[names[project]]))
        for slug in self.store.slugs():
            with contextlib.suppress(CampaignError):
                name, models = self.store.load_meta(slug).get("name") or slug, self.store.saved_models(slug)
                found += [model_upgrades.stored_place(
                              "features", "Features", agent, model, functools.partial(self.store.move_model, slug), items=[name])
                          for model in sorted(models) for agent in [model_defaults.agent_of(model)] if agent]
        return found

    def _runs_path(self) -> Path:
        return Path(self.runs_dir() if callable(self.runs_dir) else self.runs_dir)

    def _detail(self, slug: str) -> dict:
        detail = self.store.detail(slug, self._runs_path(), chat_state=self.chat.status(slug))
        detail["projects"] = self._projects()
        # The feature's projects as Settings files them, for the way back to their page.
        known = {features.real(row["path"]): row for row in self._project_rows()}
        detail["homes"] = [known[features.real(repo)] for repo in detail["campaign"]["repos"] if features.real(repo) in known]
        campaign = detail["campaign"]
        campaign["repoLabels"] = {repo: known.get(features.real(repo), {}).get("name")
                                  or campaign.get("repoLabels", {}).get(repo) or repo for repo in campaign["repos"]}
        detail["models"] = self._models()
        detail["automationModel"] = self.store.own_model(campaign_store.DEFAULT_AUTOMATION_MODEL)
        detail["linearConfigured"] = bool(self._read_secret("LINEAR_API_KEY"))
        detail["notionConfigured"] = bool(self._read_secret("NOTION_API_KEY"))
        return detail

    def rules_for_automations(self) -> list[dict]:
        rows = []
        for slug in self.store.slugs():
            meta = self.store.load_meta(slug)
            state = self.store.read_automations(slug)
            for item in state["items"]:
                trigger = dict(item.get("trigger") or {})
                if trigger.get("type") not in ("days", "once", "every"):
                    trigger = {"type": "builtin", "label": campaign_store.describe_trigger(trigger)}
                history = []
                if item.get("lastRun"):
                    history.append({
                        "at": item["lastRun"],
                        "event": {"title": item.get("title") or "Project automation"},
                        "status": "ran",
                        "result": item.get("lastResult") or "Ran",
                        "steps": [],
                    })
                rows.append({
                    "id": f"campaign:{slug}:{item['id']}",
                    "title": item.get("title") or "Project automation",
                    "enabled": bool(item.get("enabled", True)),
                    "trigger": trigger,
                    "actions": [{"type": "prompt", "text": item.get("prompt") or item.get("title") or ""}],
                    "filters": [],
                    "project": (meta.get("repos") or [""])[0],
                    "campaign": slug,
                    "campaignName": meta.get("name") or slug,
                    "since": item.get("createdAt"),
                    "last": item.get("lastRun"),
                    "notify": bool(item.get("notify")),
                    "model": item.get("model") or "",
                    "history": history,
                })
        return rows

    def watch_tick(self):
        if self._stopped or not self.context["is_enabled"]():
            return
        may_run = self.context.get("run_schedules")
        if callable(may_run) and not may_run():
            return
        if self.context.get("is_demo", lambda: False)():
            return
        now_mono = time.monotonic()
        if now_mono < self._next_tick:
            return
        self._next_tick = now_mono + 20.0
        with self._lock:
            with contextlib.suppress(Exception):
                self.scheduler.tick()
        with contextlib.suppress(Exception):
            self.pages.settle()
        self._read_linear(now_mono)

    def _read_linear(self, now_mono: float):
        """Join runs to features and refresh Linear projects on a thread of
        their own: the watch loop also moves the merge queue, and a Linear that
        is slow or cannot be reached must not hold it up."""
        if self._linear_worker is not None and self._linear_worker.is_alive():
            return
        join = now_mono >= self._next_linear_join
        sync = now_mono >= self._next_linear_sync
        if not join and not sync:
            return
        if join:
            self._next_linear_join = now_mono + JOIN_EVERY_SECONDS
        if sync:
            self._next_linear_sync = now_mono + LINEAR_SYNC_SECONDS

        def work():
            if join:
                with contextlib.suppress(Exception):
                    self.join_linear_runs()
            if sync and not self._stopped:
                with contextlib.suppress(Exception):
                    self._sync_all_linear()
        self._linear_worker = threading.Thread(target=work, name="orc-projects-linear", daemon=True)
        self._linear_worker.start()

    def deactivate(self):
        self._stopped = True
        pf = self._plugin_files()
        if pf is not None:
            pf.unregister("campaigns")
        return True

    def handle(self, handler, method: str, path: str) -> bool:
        if path != PREFIX and not path.startswith(PREFIX + "/"):
            return False
        if method not in ("GET", "POST"):
            return False
        if not self.context["is_enabled"]():
            handler.json_error(404, "Projects is disabled.", False)
            return True
        try:
            if method == "GET":
                query = parse_qs(urlsplit(handler.path).query)
                if self.pages.respond(handler, path, query):
                    return True
                status, payload = self._get(path, query)
            else:
                data = handler.read_json_object(BODY_LIMIT)
                if data is None:
                    raise campaign_store.invalid("Send a JSON object.")
                status, payload = self._post(path, data)
                if status and 200 <= status < 300:
                    self._notify_sync()
        except CampaignError as err:
            status, payload = err.status, err.payload()
        except OSError as err:
            status, payload = 503, {"error": f"Projects storage unavailable: {err.strerror}", "code": "unavailable"}

        if status is None:
            status, payload = 404, {"error": "Not found.", "code": "not_found"}
        handler._respond(status, json.dumps(payload, ensure_ascii=False).encode("utf-8"), "application/json", {"Cache-Control": "no-store"})
        return True

    def _get(self, path: str, query: dict) -> tuple[int | None, dict | None]:
        if path == PREFIX:
            return 200, {
                **self._listing(),
                "projects": self._projects(),
                "models": self._models(),
                "presets": campaign_store.PRESETS,
                "linearConfigured": bool(self._read_secret("LINEAR_API_KEY")),
                "notionConfigured": bool(self._read_secret("NOTION_API_KEY")),
                "root": str(self.store.root),
            }
        if path == f"{PREFIX}/linear/projects":
            q = (query.get("q") or [""])[0]
            return 200, {"projects": linear_client.list_projects(self._linear_token(), q)}
        found = self.pages.get(path)
        if found:
            return found

        m = SLUG_ACTION_RE.fullmatch(path)
        if m and not m[2]:
            return 200, self._detail(m[1])
        return None, None

    def _post(self, path: str, data: dict) -> tuple[int | None, dict | None]:
        if path == PREFIX:
            _only(data, "name", "slug", "repos", "linear", "linearProjects", "linearProjectId", "linearProjectIds",
                  "dueDate", "seedContext", "brief", "enablePresets", "defaultModel", "defaultEffort")
            linked = [row for row in [data.get("linear"), *(data.get("linearProjects") or [])] if isinstance(row, dict)]
            wanted = [str(item) for item in [data.get("linearProjectId"), *(data.get("linearProjectIds") or [])] if item]
            if wanted and not linked:
                token = self._linear_token()
                linked = [linear_client.fetch_project(token, item) for item in dict.fromkeys(wanted)]
            first = linked[0] if linked else {}
            name = data.get("name") or first.get("projectName") or first.get("name") or ""
            detail = self.store.create(
                name,
                slug=data.get("slug"),
                repos=data.get("repos") or [],
                linear_projects=linked,
                due_date=str(data.get("dueDate") or ""),
                seed_context=data.get("seedContext", True) is True,
                brief=data.get("brief") or "",
                enable_presets=data.get("enablePresets", False) is True,
                default_model=data.get("defaultModel") or "",
                default_effort=data.get("defaultEffort") or campaign_store.DEFAULT_EFFORT,
            )
            return 200, self._detail(detail["campaign"]["slug"])

        if path == f"{PREFIX}/projects/hide":
            _only(data, "project", "hidden")
            self.set_hidden(data.get("project"), data.get("hidden"))
            return 200, self._listing()

        found = self.pages.post(path, data)
        if found:
            return found

        m = SLUG_ACTION_RE.fullmatch(path)
        if not m or not m[2]:
            return None, None
        slug, action = m[1], m[2]

        if action == "done":
            _only(data, "done")
            if type(data.get("done")) is not bool:
                raise campaign_store.invalid("Say whether the feature is done.")
            self.store.set_done(slug, data["done"])
            return 200, self._detail(slug)

        if action == "deadline":
            _only(data, "date")
            self.store.set_due(slug, data.get("date"))
            return 200, self._detail(slug)

        if action == "rename":
            _only(data, "name")
            self.store.rename(slug, data.get("name"))
            return 200, self._detail(slug)

        if action == "linear":
            _only(data, "op", "projectId", "linear")
            current = self.store.load_meta(slug)["linearProjects"]
            project_id = str(data.get("projectId") or (data.get("linear") or {}).get("projectId") or "")
            if data.get("op") == "remove":
                current = [project for project in current if project["projectId"] != project_id]
            elif data.get("op") in (None, "add") and project_id:
                current = [*current, data["linear"] if isinstance(data.get("linear"), dict)
                           else linear_client.fetch_project(self._linear_token(), project_id)]
            else:
                raise campaign_store.invalid("Choose a Linear project to link or unlink.")
            self.store.set_linear_projects(slug, current)
            return 200, self._detail(slug)

        if action == "repository":
            _only(data, "repo")
            repo = data.get("repo")
            if not isinstance(repo, str) or repo not in self._projects():
                raise campaign_store.invalid("Choose a configured repository.")
            self.store.add_repo(slug, repo)
            return 200, self._detail(slug)

        if action == "delete":
            _only(data)
            self.store.delete(slug)
            return 200, {"deleted": slug, **self._listing()}

        if action == "sync-linear":
            _only(data, "linear")
            if isinstance(data.get("linear"), dict):
                # A project read elsewhere replaces its own entry and leaves the others.
                fresh = campaign_store._normalize_linear_payload(data["linear"])
                kept = [project for project in self.store.load_meta(slug)["linearProjects"]
                        if project["projectId"] != fresh["projectId"]]
                self.store.set_linear_projects(slug, [*kept, fresh])
            else:
                self.sync_linear(slug)
            return 200, self._detail(slug)

        if action == "context":
            _only(data, "text", "op")
            if data.get("op") == "refresh":
                campaign_engine.refresh_context_from_detail(self.store, slug, self._runs_path())
            else:
                self.store.save_context(slug, data.get("text", ""))
            return 200, self._detail(slug)

        if action == "decisions":
            _only(data, "op", "kind", "title", "rationale", "ref", "date", "id", "text")
            op = data.get("op") or "add"
            if op == "add":
                self.store.append_decision(
                    slug,
                    data.get("kind", "decided"),
                    data.get("title", ""),
                    rationale=data.get("rationale", ""),
                    ref=data.get("ref", ""),
                    date=data.get("date", ""),
                )
            elif op == "delete":
                self.store.delete_decision(slug, str(data.get("id") or ""))
            elif op == "save":
                self.store.save_decisions_text(slug, str(data.get("text") or ""))
            else:
                raise campaign_store.invalid("Unsupported decisions op.")
            return 200, self._detail(slug)

        if action == "diagrams":
            _only(data, "op", "name", "content")
            op = data.get("op") or "save"
            name = str(data.get("name") or "flow.mmd")
            if op == "refresh":
                campaign_engine.refresh_diagram_from_detail(self.store, slug, self._runs_path(), name)
            elif op == "save":
                self.store.save_diagram(slug, name, str(data.get("content") or ""))
            else:
                raise campaign_store.invalid("Unsupported diagrams op.")
            return 200, self._detail(slug)

        if action == "chat":
            _only(data, "prompt", "model", "effort")
            res = self.chat.ask(slug, data.get("prompt", ""), model=data.get("model", ""), effort=data.get("effort", ""))
            return 200, {"turn": res["turn"], "intent": res["intent"], **self._detail(slug)}

        if action == "chat/stop":
            _only(data)
            self.chat.stop(slug)
            return 200, self._detail(slug)

        if action == "runs/new":
            _only(data, "repo", "prompt", "mode", "model", "effort", "linearRef")
            meta = self.store.load_meta(slug)
            repo = data.get("repo") or (meta.get("repos") or [None])[0]
            if not repo:
                raise campaign_store.invalid("Put this feature under a project before launching a run.")
            prompt = str(data.get("prompt") or "").strip()
            if not prompt:
                raise campaign_store.invalid("Enter a prompt for the new run.")
            mode = data.get("mode") if data.get("mode") in ("orc", "orc-plan", "orc-plan-session") else "orc-plan"
            launcher = self.context.get("campaign_run")
            if not callable(launcher):
                raise CampaignError(503, "Run launching is unavailable.", "unavailable")
            run_payload = {"repo": repo, "mode": mode, "prompt": prompt}
            if data.get("model"):
                run_payload["model"] = data["model"]
            if data.get("effort"):
                run_payload["effort"] = data["effort"]
            meta_fields = {"campaign": slug}
            if data.get("linearRef"):
                meta_fields["linearRef"] = str(data["linearRef"])
            reply = launcher(run_payload, meta_fields=meta_fields)
            if not reply.get("runId"):
                raise CampaignError(400, reply.get("error") or "Orc could not start this run.", "launch_failed")
            self.store.link_run(slug, reply["runId"], link=True)
            return 200, {"runId": reply["runId"], **self._detail(slug)}

        if action == "runs/link":
            _only(data, "runId", "link")
            link_flag = data.get("link", True) is True
            self.store.link_run(slug, str(data.get("runId") or ""), link=link_flag)
            return 200, self._detail(slug)

        if action == "automations":
            _only(data, "op", "id", "presetId", "enabled", "notify", "title", "trigger", "action", "prompt", "model", "effort", "target")
            op = data.get("op") or "create"
            if op == "enable_preset":
                self.store.enable_preset(slug, str(data.get("presetId") or ""))
            elif op == "toggle":
                self.store.update_automation(slug, str(data.get("id") or ""), enabled=bool(data.get("enabled")))
            elif op == "delete":
                self.store.delete_automation(slug, str(data.get("id") or ""))
            elif op == "run":
                state = self.store.read_automations(slug)
                item = next((i for i in state["items"] if i.get("id") == data.get("id")), None)
                if not item:
                    raise campaign_store.not_found("Automation not found.")
                self.scheduler.execute_item(slug, item, event_note="manual run")
            elif op == "create":
                self.store.add_automation(
                    slug,
                    title=str(data.get("title") or ""),
                    trigger=data.get("trigger") or {"type": "days", "days": ["mon"], "times": ["09:00"]},
                    action=str(data.get("action") or "remind"),
                    prompt=str(data.get("prompt") or ""),
                    model=str(data.get("model") or ""),
                    effort=str(data.get("effort") or "medium"),
                    notify=bool(data.get("notify", True)),
                    target=str(data.get("target") or ""),
                )
            else:
                raise campaign_store.invalid("Unsupported automations op.")
            return 200, self._detail(slug)

        if action == "drafts":
            _only(data, "op", "id", "kind", "title", "body", "health", "parentPageId")
            op = data.get("op") or "create"
            detail = self._detail(slug)
            if op == "create":
                kind = data.get("kind") or "linear_update"
                if kind == "linear_update":
                    title, body, summary = campaign_engine.build_linear_update_draft(detail)
                elif kind == "notion_doc":
                    title, body, summary = campaign_engine.build_notion_doc_draft(detail)
                else:
                    raise campaign_store.invalid("Draft kind must be linear_update or notion_doc.")
                draft = self.store.add_draft(slug, kind, title, body, summary=summary)
                return 200, {"draft": draft, **self._detail(slug)}
            draft_id = str(data.get("id") or "")
            if op == "save":
                draft = self.store.update_draft(slug, draft_id, title=data.get("title"), body=data.get("body"))
                return 200, {"draft": draft, **self._detail(slug)}
            if op == "dismiss":
                self.store.delete_draft(slug, draft_id)
                return 200, self._detail(slug)
            if op == "post_linear":
                state = self.store.read_automations(slug)
                draft = next((d for d in state["drafts"] if d.get("id") == draft_id), None)
                if not draft:
                    raise campaign_store.not_found("Draft not found.")
                project_id = features.update_target(detail["campaign"]["linearProjects"])
                body_text = str(data.get("body") if data.get("body") is not None else draft.get("body") or "")
                token = self._linear_token()
                posted = linear_client.post_project_update(token, project_id, body_text, health=str(data.get("health") or "onTrack"))
                updated = self.store.update_draft(
                    slug,
                    draft_id,
                    body=body_text,
                    status="posted",
                    postedAt=campaign_store.now_iso(),
                    externalUrl=posted.get("url") or "",
                )
                return 200, {"draft": updated, "posted": posted, **self._detail(slug)}
            if op == "export_notion":
                state = self.store.read_automations(slug)
                draft = next((d for d in state["drafts"] if d.get("id") == draft_id), None)
                body_text = str(data.get("body") if data.get("body") is not None else (draft or {}).get("body") or linear_client.export_notion_markdown(detail))
                title = str(data.get("title") or (draft or {}).get("title") or detail["campaign"]["name"])
                parent_id = str(data.get("parentPageId") or "").strip()
                if parent_id:
                    if not self.context.get("allow_network"):
                        raise CampaignError(400, "Notion API is unavailable in previews.", "network_disabled")
                    token = self._read_secret("NOTION_API_KEY")
                    created = linear_client.create_notion_page(token, parent_id, title, body_text)
                    if created.get("url"):
                        self.store.set_notion_url(slug, created["url"])
                    if draft:
                        self.store.update_draft(slug, draft_id, body=body_text, status="posted", postedAt=campaign_store.now_iso(), externalUrl=created.get("url") or "")
                    return 200, {"exported": created, "markdown": body_text, **self._detail(slug)}
                return 200, {"markdown": body_text, **self._detail(slug)}
            raise campaign_store.invalid("Unsupported drafts op.")


def activate(context: dict) -> Service:
    return Service(context)
