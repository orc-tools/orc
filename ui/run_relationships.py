#!/usr/bin/env python3
"""Durable relationship authority for Orc runs.

The store lives outside ``runs/<id>`` so linking and context lineage never
rewrite lifecycle records or terminal artifacts.
"""
from __future__ import annotations

import contextlib
import fcntl
import hashlib
import json
import os
import re
import shutil
import subprocess
import tempfile
from pathlib import Path
from datetime import datetime, timezone

import question_media
import run_lifecycle
import ship_when_done


SCHEMA_VERSION = 1
RUN_ID_RE = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,120}\Z")
LINK_TYPES = frozenset({"related", "blocked-by", "superseded-by"})
PLANNING_ROUTE = "planning-session"
# Routes whose runs build nothing: no branch, worktree, checks or delivery.
PROJECT_CHAT_ROUTE = "project-chat"
NON_BUILD_ROUTES = (PLANNING_ROUTE, "local-review", "evals", "meeting-prep", "qa", PROJECT_CHAT_ROUTE)
QUESTION_META_KEYS = frozenset({
    "runId", "source", "sourceRef", "sourceUrl", "title", "mode", "harness",
    "host", "claudeAccount", "agentAccount",
    "launchedBy", "machineId",
    "sessionId", "sessionBackend", "sessionRescue", "sessionHistory",
    "codexThreadId", "cursorSessionId", "model",
    "launchModel", "launchEffort", "launchFast", "launchPermissionMode", "launchTimeLimit",
    "orchestration", "orchestrationPreset", "orchestrationProfile", "powerMode",
    "subagentModels", "runtimeCommit",
    # A No project run's answer stays No project, so a follow-up that asks
    # for work continues it with no project rather than looking for one.
    "noProject", "workspace",
    # Runs opened via `orc-start-run` keep provenance across question answers
    # so `orc-start-run --list` still finds them after publication.
    "openedByRun",
})
# A question run's route survives publication only when the run's output is
# the answer itself: a finished flashcard still needs its route for its
# Flashcard tab, Calendar link and card-rewriting replies.
ANSWER_ROUTES = frozenset({"meeting-prep"})
# Where a flashcard run keeps its meeting (ui/meeting_prep.py BRIEF).
MEETING_BRIEF = "inputs/meeting.json"
# The question-run shape. ui/serve.py aliases these three rather than keeping
# its own copy, so `--repair` below and the UI predicate can never drift apart.
QUESTION_FORBIDDEN_META = frozenset({
    "mainRepoPath", "repoPath", "repository", "branch", "baseBranch",
    "defaultBranch", "buildBaseCommit",
    "worktree", "repositories",
    "repositoriesVersion", "primaryRepositoryId", "phaseDispatch",
    "qaEmbeddedInRecap", "grillingCompletionVersion", "grillingApproval",
    "grillingCompletion", "planContractVersion", "conditional", "gatedPhases",
    "mvpCheckpointVersion", "reviewEvidenceVersion", "reviewAutoRepairHeads",
    "lifecycleVersion", "verifyRepairHeads",
    "revalidationRequired", "cancelReason", "delivery", "prUrl",
    "prUrls", "prState", "prFeedback", "notionUrl", "techDocUrl",
    "techDocPublic", "forks", "forkLaunches", "parentRunId", "forkFile",
    "contextBrief", "contextPackage", "relationshipLaunchToken",
    "gitProvenance", "mergedIntoRunId",
    "mergedIntoBranch", "mergeCommit", "mergedAt", "mergeConflict",
    "deliveryHistory", "reopenedAt",
})
QUESTION_FORBIDDEN_ARTIFACTS = frozenset({
    "inputs/grilling-brief.md", "inputs/clarification-brief.md",
    "clarification/clarification.mdx", "clarification-questions.json",
    "clarification/clarification.html", "grilling-questions.json", "plan.mdx",
    "plan.html", "plan-questions.json", "diff.patch", "build-progress.md",
    "build-summary.md", "review.html", "review-questions.json", "ponytail.md",
    "review-report.md", "a11y-report.md", "analytics-report.md",
    "review-liveness.json", "review-degradation.json",
    "review-spec-drift.json", "review-evidence-admission.json",
    "qa-report.md", "qa-review.html",
    "qa-review-questions.json", "audit.html", "build-review.html",
    "audit-questions.json", "pr-body.md", "pr-comments.mdx",
    "delivery-authority.json", "verification-receipt.json", "ship/ship.mdx", "ship/ship.html",
    "pr-comments.html", "notion-comments.mdx",
    "notion-comments-questions.json", "notion-comments.html", "decisions.md",
    "decisions.jsonl",
})
QUESTION_FORBIDDEN_PREFIXES = (
    "grilling-review/", "clarification-review/", "inputs/build-spec/",
    "phase-dispatch/", "evidence/",
    "mvp/", "shots/", "adrs/", "docs/", "recap/", "present/", "ship/",
    "review-provenance-",
)


# A launch stub that was never classified stays live, not history, while its
# agent still owns it: working, escalated to the user, at a gate, or paused.
LIVE_LAUNCH_STUB_STATUSES = frozenset({"running", "escalated", "awaiting-gate", "paused"})


class RelationshipStoreError(OSError):
    pass


def retired_lifecycle(meta):
    if not isinstance(meta, dict):
        return False
    if meta.get("lifecycleVersion") is not None:
        return meta["lifecycleVersion"] not in (3, 4)
    if meta.get("outcome"):
        return False
    if meta.get("route") in NON_BUILD_ROUTES + ("orchestration-worker",):
        return False
    if not meta.get("phase"):
        return meta.get("status") in ("complete", "merged")
    # Launch stubs precede classification into a question or a v4 change run.
    # An agent may retitle one, dropping titlePending, and never classify it,
    # and may escalate, wait at a gate or pause it before classifying; only a
    # stub that finished is history.
    if (meta.get("phase") in run_lifecycle.LAUNCH_PHASES and meta.get("status") in LIVE_LAUNCH_STUB_STATUSES
            and (meta.get("titlePending") or meta.get("mode") in ("gated", "quick"))
            and not any(key in meta for key in ("branch", "buildBaseCommit", "phaseDispatch"))):
        return False
    return True


def utc_now():
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def valid_run_id(value):
    return isinstance(value, str) and RUN_ID_RE.fullmatch(value) is not None


def side_chat_dir(runs, run_id):
    """A private peer of the run, never listed as a run or a Chat artifact."""
    root = Path(runs) / ".side-chat"
    if not valid_run_id(run_id) or root.is_symlink() or (root / run_id).is_symlink():
        raise OSError("Invalid side chat path")
    return root / run_id


def store_path(config_dir):
    return os.path.join(config_dir, "relationships.json")


def context_dir(config_dir):
    return os.path.join(config_dir, "relationship-contexts")


def empty_store():
    return {"schemaVersion": SCHEMA_VERSION, "links": [], "children": [],
            "removedLinks": [], "detachedChildren": [], "questionProjects": []}


def _normalize(store):
    if not isinstance(store, dict) or store.get("schemaVersion") != SCHEMA_VERSION:
        raise ValueError("unsupported relationship store")
    if not all(isinstance(store.get(key), list)
               for key in ("links", "children", "removedLinks")):
        raise ValueError("malformed relationship store")
    links = store["links"]
    children = store["children"]
    removed = store["removedLinks"]
    detached_children = store.get("detachedChildren", [])
    if not isinstance(detached_children, list):
        detached_children = []
    question_projects = store.get("questionProjects", [])
    if not isinstance(question_projects, list):
        question_projects = []
    return {"schemaVersion": SCHEMA_VERSION, "links": links, "children": children,
            "removedLinks": removed, "detachedChildren": detached_children,
            "questionProjects": question_projects}


def read_store(config_dir):
    try:
        with open(store_path(config_dir), encoding="utf-8") as handle:
            return _normalize(json.load(handle))
    except FileNotFoundError:
        return empty_store()
    except (OSError, ValueError, TypeError) as exc:
        raise RelationshipStoreError("relationship store is unreadable") from exc


def _write_store(config_dir, store):
    os.makedirs(config_dir, mode=0o700, exist_ok=True)
    path = store_path(config_dir)
    encoded = (json.dumps(store, indent=2, sort_keys=True) + "\n").encode()
    fd, temporary = tempfile.mkstemp(dir=config_dir, prefix=".relationships.", suffix=".tmp")
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(encoded)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, path)
        try:
            directory = os.open(config_dir, os.O_RDONLY)
            try:
                os.fsync(directory)
            finally:
                os.close(directory)
        except OSError:
            pass
    except Exception:
        with contextlib.suppress(OSError):
            os.unlink(temporary)
        raise


@contextlib.contextmanager
def locked_store(config_dir):
    os.makedirs(config_dir, mode=0o700, exist_ok=True)
    lock_path = os.path.join(config_dir, ".relationships.lock")
    with open(lock_path, "a+") as lock:
        fcntl.flock(lock.fileno(), fcntl.LOCK_EX)
        store = read_store(config_dir)
        yield store
        _write_store(config_dir, store)
        fcntl.flock(lock.fileno(), fcntl.LOCK_UN)


def add_link(config_dir, source_id, target_id, link_type, created_at=None):
    if not valid_run_id(source_id) or not valid_run_id(target_id):
        raise ValueError("invalid run id")
    if source_id == target_id:
        raise ValueError("cannot link a run to itself")
    if link_type not in LINK_TYPES:
        raise ValueError("unknown link type")
    with locked_store(config_dir) as store:
        key = (source_id, target_id, link_type)
        if any((row.get("sourceRunId"), row.get("targetRunId"), row.get("type")) == key
               for row in store["links"] if isinstance(row, dict)):
            raise ValueError("link already exists")
        store["removedLinks"] = [row for row in store["removedLinks"] if not (
            isinstance(row, dict) and (row.get("sourceRunId"), row.get("targetRunId"),
                                       row.get("type")) == key)]
        store["links"].append({
            "sourceRunId": source_id, "targetRunId": target_id,
            "type": link_type, "createdAt": created_at or utc_now(),
        })


def set_blockers(config_dir, run_id, targets):
    """Make `targets` the runs `run_id` should follow, in place of any before."""
    targets = list(dict.fromkeys(targets))
    if not all(valid_run_id(item) for item in (run_id, *targets)):
        raise ValueError("invalid run id")
    with locked_store(config_dir) as store:
        links = [row for row in store["links"] if isinstance(row, dict)]
        mine = [row for row in links if row.get("sourceRunId") == run_id and row.get("type") == "blocked-by"]
        after = {}
        for row in links:
            if row.get("type") == "blocked-by" and row not in mine:
                after.setdefault(row.get("sourceRunId"), []).append(row.get("targetRunId"))
        reached, pending = set(), list(targets)
        while pending:
            step = pending.pop()
            if step == run_id:
                raise ValueError("that order goes in a circle: %s would come after itself" % run_id)
            if step not in reached:
                reached.add(step)
                pending.extend(after.get(step, ()))
        kept = {row.get("targetRunId"): row for row in mine}
        store["links"] = [row for row in links if row not in mine] + [
            kept.get(target) or {"sourceRunId": run_id, "targetRunId": target,
                                 "type": "blocked-by", "createdAt": utc_now()}
            for target in targets]


def remove_link(config_dir, source_id, target_id, link_type, legacy_exists=False):
    with locked_store(config_dir) as store:
        before = len(store["links"])
        store["links"] = [row for row in store["links"] if not (
            isinstance(row, dict) and row.get("sourceRunId") == source_id
            and row.get("targetRunId") == target_id and row.get("type") == link_type)]
        if len(store["links"]) == before and not legacy_exists:
            raise KeyError("link not found")
        key = (source_id, target_id, link_type)
        if legacy_exists and not any(
                isinstance(row, dict) and (row.get("sourceRunId"),
                    row.get("targetRunId"), row.get("type")) == key
                for row in store["removedLinks"]):
            store["removedLinks"].append({"sourceRunId": source_id,
                                          "targetRunId": target_id,
                                          "type": link_type,
                                          "removedAt": utc_now()})


def detached_child_ids(store):
    """Return run IDs explicitly detached from their parent."""
    if not isinstance(store, dict):
        return set()
    return {
        row["childRunId"]
        for row in store.get("detachedChildren", [])
        if isinstance(row, dict) and valid_run_id(row.get("childRunId"))
    }


def detach_child(config_dir, child_id, parent_id=None):
    """Detach ``child_id`` from its parent so it stands at the top level."""
    if not valid_run_id(child_id):
        raise ValueError("invalid run id")
    if parent_id is not None and not valid_run_id(parent_id):
        raise ValueError("invalid parent run id")
    with locked_store(config_dir) as store:
        existing = [row for row in store["children"]
                    if isinstance(row, dict) and row.get("childRunId") == child_id]
        if parent_id is None and existing:
            source = existing[0].get("sourceRunId")
            if valid_run_id(source):
                parent_id = source
        store["children"] = [row for row in store["children"]
                             if not (isinstance(row, dict) and row.get("childRunId") == child_id)]
        already = child_id in detached_child_ids(store)
        if not existing and parent_id is None and not already:
            raise KeyError("run has no parent")
        if not already:
            store["detachedChildren"].append({
                "childRunId": child_id,
                "detachedAt": utc_now(),
                **({"sourceRunId": parent_id} if parent_id is not None else {}),
                "rows": existing,
            })
        return {"childRunId": child_id, "parentRunId": parent_id, "alreadyDetached": already}


def reattach_child(config_dir, child_id, run_exists):
    """Take a detach back: ``child_id`` gets the exact rows it had and loses its
    detached mark. ``run_exists`` says whether a run id still has a run. Returns
    the parent's id; raises KeyError when there is nothing left to go back to."""
    if not valid_run_id(child_id):
        raise ValueError("invalid run id")
    with locked_store(config_dir) as store:
        mark = next((row for row in store["detachedChildren"]
                     if isinstance(row, dict) and row.get("childRunId") == child_id), None)
        if not mark or not isinstance(mark.get("rows"), list):
            raise KeyError("this run was not detached")
        parent_id = mark.get("sourceRunId")
        if not valid_run_id(parent_id) or not run_exists(parent_id):
            raise KeyError("its parent run is gone")
        if any(isinstance(row, dict) and row.get("childRunId") == child_id
               for row in store["children"]):
            raise KeyError("this run has another parent now")
        store["children"] = [*store["children"], *mark["rows"]]
        store["detachedChildren"] = [row for row in store["detachedChildren"] if row is not mark]
        return parent_id


def upsert_child(config_dir, record):
    token = record.get("launchToken") if isinstance(record, dict) else None
    if not isinstance(token, str) or not re.fullmatch(r"[a-f0-9]{24}", token):
        raise ValueError("invalid launch token")
    source_id = record.get("sourceRunId")
    if not valid_run_id(source_id):
        raise ValueError("invalid source run id")
    with locked_store(config_dir) as store:
        row = next((item for item in store["children"]
                    if isinstance(item, dict) and item.get("launchToken") == token), None)
        if row is None:
            row = dict(record)
            store["children"].append(row)
        else:
            row.update(record)
        row["updatedAt"] = utc_now()
        return dict(row)


# A launch writes its row as launching, then launched or failed when it
# returns, all within seconds. A row left launching longer than this was cut
# short, most often by Orc restarting for an update mid-launch. The run list
# stops showing such a row as Starting after the same five minutes.
STALE_LAUNCH_SECONDS = 300
INTERRUPTED_LAUNCH_ERROR = "Orc restarted while this run was launching, so it never started."


def _parse_utc(value):
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None


def finish_interrupted_launches(config_dir, run_exists, now=None):
    """Settle launch rows a cut-short launch left at launching. A row whose run
    was reserved becomes launched, so its plan settles and pairs with it like
    any other; a row with no run becomes failed. Returns the rows it changed."""
    now = now or datetime.now(timezone.utc)

    def stale(row):
        if not isinstance(row, dict) or row.get("state") != "launching":
            return False
        at = _parse_utc(row.get("updatedAt") or row.get("requestedAt"))
        return at is not None and (now - at).total_seconds() > STALE_LAUNCH_SECONDS

    # Most ticks find nothing, so only a stale row takes the lock and a write.
    if not any(stale(row) for row in read_store(config_dir)["children"]):
        return []
    changed = []
    with locked_store(config_dir) as store:
        for row in store["children"]:
            if not stale(row):
                continue
            child = row.get("childRunId")
            if valid_run_id(child) and run_exists(child):
                row.update(state="launched", error=None)
            else:
                row.update(state="failed", error=INTERRUPTED_LAUNCH_ERROR)
            row["updatedAt"] = utc_now()
            changed.append(dict(row))
    return changed


def child_by_token(config_dir, token):
    return next((dict(row) for row in read_store(config_dir)["children"]
                 if isinstance(row, dict) and row.get("launchToken") == token), None)


def child_by_run(config_dir, child_id):
    return next((dict(row) for row in read_store(config_dir)["children"]
                 if isinstance(row, dict) and row.get("childRunId") == child_id), None)


def _canonical_project(value):
    if not isinstance(value, str) or not value.strip():
        return None
    expanded = os.path.expanduser(value.strip())
    if not os.path.isabs(expanded):
        return None
    return os.path.realpath(expanded)


def add_question_project(config_dir, run_id, project, created_at=None):
    """Record one immutable launch-project owner for a question run."""
    if not valid_run_id(run_id):
        raise ValueError("invalid run id")
    canonical = _canonical_project(project)
    if canonical is None:
        raise ValueError("invalid project")
    with locked_store(config_dir) as store:
        rows = [row for row in store["questionProjects"]
                if isinstance(row, dict) and row.get("runId") == run_id]
        if len(rows) == 1 and rows[0].get("project") == canonical:
            return dict(rows[0])
        if rows:
            raise ValueError("question project already exists with different authority")
        row = {"runId": run_id, "project": canonical,
               "createdAt": created_at or utc_now()}
        store["questionProjects"].append(row)
        return dict(row)


def question_projects_by_run(store):
    by_run = {}
    for row in store.get("questionProjects", []):
        if isinstance(row, dict) and valid_run_id(row.get("runId")):
            by_run.setdefault(row["runId"], []).append(row)
    return by_run


def question_project_context(store, run_id):
    """Return project context only for one unambiguous, well-formed record."""
    if not valid_run_id(run_id) or not isinstance(store, dict):
        return None
    return question_project_from_rows([
        row for row in store.get("questionProjects", [])
        if isinstance(row, dict) and row.get("runId") == run_id])


def question_has_no_project(store, run_id, meta):
    """Whether an answered question belongs to no project: its answer says
    so, or, published before answers kept that mark, it records no project
    anywhere. An answer whose project was later removed still names it."""
    if not isinstance(meta, dict):
        return False
    if meta.get("noProject") is True:
        return True
    if meta.get("mainRepoPath") or meta.get("repoPath"):
        return False
    rows = store.get("questionProjects", []) if isinstance(store, dict) else []
    return not any(isinstance(row, dict) and row.get("runId") == run_id for row in rows)


def question_project_from_rows(rows, *, display=False):
    if len(rows) != 1:
        return None
    row = rows[0]
    project = row.get("project")
    canonical = _canonical_project(project)
    # A formerly canonical folder can now be a symlink. Only presentation
    # follows it. Consumers of launch authority still require the stored path.
    if (set(row) != {"runId", "project", "createdAt"}
            or not canonical or not os.path.isabs(project) or os.path.normpath(project) != project
            or (not display and canonical != project)
            or not isinstance(row.get("createdAt"), str)
            or not row["createdAt"].strip()):
        return None
    return canonical


def _configured_project(config_dir, meta):
    candidates = [_canonical_project(meta.get(key))
                  for key in ("mainRepoPath", "repoPath") if meta.get(key)]
    if not candidates:
        return None
    if any(candidate is None for candidate in candidates):
        raise ValueError("question stub has conflicting project authority")
    try:
        with open(os.path.join(config_dir, "config.json"), encoding="utf-8") as handle:
            config = json.load(handle)
    except FileNotFoundError:
        return None
    except (OSError, ValueError, TypeError) as exc:
        raise RelationshipStoreError("project configuration is unreadable") from exc
    repos = config.get("repos") if isinstance(config, dict) else None
    if not isinstance(repos, dict):
        return None
    configured = [_canonical_project(key) for key in repos]

    def configured_authority(candidate):
        possible = [candidate]
        try:
            common = subprocess.check_output(
                ["git", "-C", candidate, "rev-parse", "--git-common-dir"],
                stderr=subprocess.DEVNULL, text=True).strip()
            if common:
                if not os.path.isabs(common):
                    common = os.path.join(candidate, common)
                common = os.path.realpath(common)
                if os.path.basename(common) == ".git":
                    possible.append(os.path.dirname(common))
        except (OSError, subprocess.SubprocessError):
            pass
        matches = [project for project in configured if project in possible]
        return matches[0] if len(matches) == 1 else None

    authorities = [configured_authority(candidate) for candidate in candidates]
    if len(set(candidates)) > 1 and (None in authorities
                                      or len(set(authorities)) != 1):
        raise ValueError("question stub has conflicting project authority")
    unique = set(authority for authority in authorities if authority is not None)
    return unique.pop() if len(unique) == 1 else None


def _atomic_bytes(path, body):
    directory = os.path.dirname(path)
    fd, temporary = tempfile.mkstemp(
        dir=directory, prefix=".%s." % os.path.basename(path), suffix=".tmp")
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(body)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, path)
        try:
            directory_fd = os.open(directory, os.O_RDONLY)
            try:
                os.fsync(directory_fd)
            finally:
                os.close(directory_fd)
        except OSError:
            pass
    except Exception:
        with contextlib.suppress(OSError):
            os.unlink(temporary)
        raise


def _question_shape_violations(run_dir):
    """Artifacts in run_dir that prove lifecycle work, so it is not an answer."""
    found = []
    for root, dirs, names in os.walk(run_dir):
        dirs[:] = [name for name in dirs if not name.startswith(".")]
        for name in names:
            if name.startswith("."):
                continue
            path = os.path.relpath(os.path.join(root, name), run_dir)
            if path in QUESTION_FORBIDDEN_ARTIFACTS or any(
                    path.startswith(prefix)
                    for prefix in QUESTION_FORBIDDEN_PREFIXES):
                found.append(path)
            elif path == "grilling.mdx" and os.path.getsize(
                    os.path.join(run_dir, path)):
                found.append(path)
    return sorted(found)


def _terminal_question_meta(meta, run_dir):
    """The metadata a published answer keeps: QUESTION_META_KEYS, plus an
    answer route. A flashcard published before its route was kept is a
    calendar run with its meeting on disk; repair gives it its route back."""
    kept = {key: value for key, value in meta.items() if key in QUESTION_META_KEYS}
    route = meta.get("route")
    if route is None and meta.get("source") == "calendar" \
            and isinstance(meta.get("sourceRef"), str) \
            and os.path.isfile(os.path.join(run_dir, MEETING_BRIEF)) \
            and not os.path.islink(os.path.join(run_dir, MEETING_BRIEF)):
        route = "meeting-prep"
    if route in ANSWER_ROUTES:
        kept["route"] = route
    return kept


def publish_question(config_dir, run_dir, answer, repair=False, ui_spec=None, title=None,
                     media=None):
    """Publish a question answer while moving project ownership externally.

    ``repair`` re-runs the terminal write for a run that was published by hand
    and kept keys QUESTION_META_KEYS drops — the only reason an already-answered
    run fails is_question_run and strands itself read-only in the UI. It reuses
    the answer already on disk and never rewrites it.
    """
    if media and repair:
        raise ValueError("repair cannot add media")
    staged = question_media.stage(media)
    clean_title = None
    if title is not None:
        if not isinstance(title, str) or not title.strip() or len(title.strip()) > 80:
            raise ValueError("question title must be a non-empty string of at most 80 characters")
        clean_title = title.strip()
    config_dir = os.path.realpath(config_dir)
    run_dir = os.path.realpath(run_dir)
    runs_dir = os.path.realpath(os.path.join(config_dir, "runs"))
    if os.path.dirname(run_dir) != runs_dir or not os.path.isdir(run_dir):
        raise ValueError("question run is outside the configured run store")
    run_id = os.path.basename(run_dir)
    with run_lifecycle.locked_run(run_dir):
        return _publish_question_locked(config_dir, run_dir, run_id, answer, repair, ui_spec,
                                        staged, clean_title)


def _publish_question_locked(config_dir, run_dir, run_id, answer, repair, ui_spec, staged, clean_title):
    meta_path = os.path.join(run_dir, "meta.json")
    if os.path.islink(meta_path):
        raise ValueError("question metadata must not be a symlink")
    try:
        with open(meta_path, encoding="utf-8") as handle:
            meta = json.load(handle)
    except (OSError, ValueError, TypeError) as exc:
        raise ValueError("question metadata is unreadable") from exc
    if not isinstance(meta, dict) or meta.get("runId") != run_id:
        raise ValueError("question metadata has the wrong run id")

    run_lifecycle.validate(run_lifecycle.state(meta), ("done", "complete"),
                           owner=run_id, caller="publish question")
    answer_path = os.path.join(run_dir, "answer.md")
    terminal = (meta.get("outcome"), meta.get("phase"), meta.get("status")) \
        == ("question", "done", "complete")
    try:
        with open(answer_path, "rb") as handle:
            existing = handle.read()
    except FileNotFoundError:
        existing = b""
    except OSError as exc:
        raise ValueError("question answer is unreadable") from exc
    if repair:
        # Repair only ever republishes an answer that already exists, and only
        # for a run whose artifacts still say "answer" — otherwise stripping
        # repository authority would destroy a real run's metadata.
        if "outcome" not in meta:
            raise ValueError("run has no answered outcome to repair")
        if not existing.strip():
            raise ValueError("question answer is empty")
        violations = _question_shape_violations(run_dir)
        if violations:
            raise ValueError(
                "run carries lifecycle artifacts, refusing repair: %s"
                % ", ".join(violations))
        answer = existing
    elif terminal:
        if not existing:
            raise ValueError("terminal question answer is empty")
        # A rerun after an interruption finishes the media it was given.
        question_media.check_references(run_dir, existing, staged)
        question_media.write(run_dir, staged)
        if clean_title is not None and meta.get("title") != clean_title:
            terminal_meta = _terminal_question_meta(meta, run_dir)
            terminal_meta.update({"outcome": "question", "phase": "done",
                                  "status": "complete", "title": clean_title})
            run_lifecycle.write_locked(Path(meta_path), terminal_meta, expected=meta, caller="publish question")
        return {"runId": run_id, "answer": answer_path,
                "project": question_project_context(read_store(config_dir), run_id)}
    else:
        # Publishing over lifecycle work would strip the run's repository
        # metadata, and the UI would still not read it as an answer, so the
        # run would lose its project and Chat.
        violations = _question_shape_violations(run_dir)
        if violations:
            raise ValueError(
                "run carries lifecycle artifacts, refusing publication: %s"
                % ", ".join(violations))

    if isinstance(answer, str):
        answer = answer.encode("utf-8")
    if not isinstance(answer, bytes) or not answer.strip():
        raise ValueError("question answer is empty")
    view = None
    if ui_spec is not None:
        if repair:
            raise ValueError("repair cannot replace an answer view")
        from structured_answer import prepare_view
        view = prepare_view(ui_spec, existing or answer)
    if not repair:
        question_media.check_references(run_dir, existing or answer, staged)
    project = _configured_project(config_dir, meta)
    question_media.write(run_dir, staged)
    if view is not None:
        _atomic_bytes(os.path.join(run_dir, "answer.ui.json"), view)
    if not existing:
        _atomic_bytes(answer_path, answer)
    if project is not None:
        add_question_project(config_dir, run_id, project)

    terminal_meta = _terminal_question_meta(meta, run_dir)
    if clean_title is not None:
        terminal_meta["title"] = clean_title
    terminal_meta.update({"outcome": "question", "phase": "done",
                          "status": "complete"})
    run_lifecycle.write_locked(Path(meta_path), terminal_meta, expected=meta, caller="publish question")
    return {"runId": run_id, "answer": answer_path, "project": project}


def _completed_question(run_dir, action, config_dir=None):
    """(run_dir, meta) of a valid completed question run, or ValueError
    naming the refused action. With config_dir, the run must also sit in
    that config's run store."""
    run_dir = os.path.realpath(run_dir)
    if config_dir is not None and os.path.dirname(run_dir) != os.path.join(
            os.path.realpath(config_dir), "runs"):
        raise ValueError("question run is outside the configured run store")
    meta_path = os.path.join(run_dir, "meta.json")
    answer_path = os.path.join(run_dir, "answer.md")
    if os.path.islink(meta_path) or os.path.islink(answer_path):
        raise ValueError("question files must not be symlinks")
    try:
        with open(meta_path, encoding="utf-8") as handle:
            meta = json.load(handle)
    except (OSError, ValueError) as exc:
        raise ValueError("question metadata is unreadable") from exc
    if (not isinstance(meta, dict)
            or meta.get("runId") != os.path.basename(run_dir)
            or (meta.get("outcome"), meta.get("phase"), meta.get("status"))
            != ("question", "done", "complete")
            or QUESTION_FORBIDDEN_META.intersection(meta)
            or _question_shape_violations(run_dir)):
        raise ValueError("only valid completed question answers can be " + action)
    return run_dir, meta


def update_question(config_dir, run_dir, answer, expected_sha256, media=None):
    """Replace a completed answer, adding or replacing the media it shows."""
    run_dir, meta = _completed_question(run_dir, "updated", config_dir)
    answer_path = os.path.join(run_dir, "answer.md")
    if not isinstance(answer, bytes) or not answer.strip():
        raise ValueError("question answer is empty")
    answer.decode("utf-8")
    staged = question_media.stage(media)
    with open(answer_path, "rb") as handle:
        current = handle.read()
    if hashlib.sha256(current).hexdigest() != expected_sha256:
        raise ValueError("question answer changed; read it again before updating")
    question_media.check_references(run_dir, answer, staged)
    written = question_media.write(run_dir, staged)
    _atomic_bytes(answer_path, answer)
    result = {"runId": meta["runId"], "answer": answer_path, "updated": True}
    if written:
        result["media"] = written
    return result


def add_question_media(config_dir, run_dir, media):
    """Add or replace a completed answer's pictures and mockups, leaving the
    answer and its metadata as they are."""
    if not media:
        raise ValueError("name at least one media file")
    run_dir, meta = _completed_question(run_dir, "given media", config_dir)
    written = question_media.write(run_dir, question_media.stage(media))
    return {"runId": meta["runId"], "media": written}


FOLLOW_UP_BRIEF = "inputs/follow-up-brief.md"
# A No project run works in this empty folder inside its run folder.
RUN_WORKSPACE = "workspace"


def run_workspace(run_dir):
    return os.path.join(run_dir, RUN_WORKSPACE)
LAUNCH_DELIVERY = "inputs/launch-delivery.json"


def launch_delivery_matches(consent, run_id, meta, prompt_digest):
    return (isinstance(consent, dict)
            and consent.get("runId") == run_id
            and consent.get("schemaVersion") == 1
            and consent.get("action") == "merge-and-push"
            and consent.get("promptDigest") == prompt_digest
            and consent.get("mainRepoPath") == os.path.realpath(meta.get("mainRepoPath") or ""))


def has_launch_delivery(run_dir, meta, config_dir=None):
    root = Path(run_dir)
    consent = ship_when_done.launch_delivery_record(run_dir, config_dir=config_dir)
    if not isinstance(consent, dict):
        return False
    try:
        digest = hashlib.sha256((root / "inputs/start-prompt.txt").read_bytes()).hexdigest()
    except OSError:
        return False
    return launch_delivery_matches(consent, root.name, meta, digest)


# Composer Ship consent was given for the question; set aside, it stays on
# record but never queues a merge of work the user has not seen.
ANSWERED_LAUNCH_DELIVERY = "inputs/answer-launch-delivery.json"


def _follow_up_request(message):
    return "## Request\n\n" + message.strip() + "\n"


def awaiting_build(meta):
    """Whether a continued answer, reopened merged run or plan carrying on
    into its build has not yet entered Build: the state a retried takeover may
    report again, and a later turn must finish."""
    if not isinstance(meta, dict) or "outcome" in meta or meta.get("status") != "running":
        return False
    if meta.get("planBuildAt") and not meta.get("reopenedAt"):
        # Start work made it a change run at once (continue_plan); Build
        # starts with its branch.
        return (meta.get("phase") in (*run_lifecycle.LAUNCH_PHASES, "build")
                and meta.get("route") == "minimal-shell" and "branch" not in meta)
    return (bool(meta.get("answerContinuedAt") or meta.get("reopenedAt"))
            and meta.get("phase") in run_lifecycle.LAUNCH_PHASES
            and not any(key in meta for key in ("lifecycleVersion", "branch", "route")))


_REOPEN_CLEAR_KEYS = (
    "lifecycleVersion", "route", "branch", "buildBaseCommit", "worktree",
    "repositoriesVersion", "repositories", "phaseDispatch", "gatedPhases",
    "mergeCommit", "mergedAt", "mergeMainTransaction", "postMergePending",
    "mergeConflict", "mergeHookWarning", "broughtToMainAt", "prUrl", "prUrls",
    "prState", "prFeedback", "prReview", "slackReviewPosts", "releaseVersion",
    "desktopUpdate", "deploy", "participantMerges", "shipReadyAt", "shipClaim",
    "shipHold", "shipFeedback", "shipReverify", "noDiffCompletion", "escalation",
    "waitFor",
    "revalidationRequired", "parentBranch", "gitProvenance", "sourcePrUrl", "turnStart",
)

# Saved versions stay addressable from earlier replies after a reopen.
_REOPEN_ARCHIVE_PATHS = (
    ".turn-diff/base.json", ".turn-diff/last.patch", ".turn-diff/previous.patch",
    "inputs/build-spec", "inputs/launch-delivery.json", "inputs/follow-up-brief.md",
    "delivery-authority.json", "diff.patch", "pr-body.md", "ship-input.json",
    "merge-main-transaction.json", "merge-main.log", ".pr-body-published.json",
    "pr-comments.mdx", "pr-comments.html", "pr-replies.json", "pr-updates.json",
    "checks.json", "checks", "verification-receipt.json", "review", "ship", "recap",
    "present", "build-summary.md", "build-progress.md", "shots", ".turn-diff/context.json",
)

_REOPEN_SUMMARIES = (
    "pr-body.md", "ship/ship.mdx", "present/present.mdx", "recap/recap.mdx", "build-summary.md",
)


def can_reopen_merged(meta, run_dir=None):
    """Whether a merged run can reopen in place for a follow-up fix."""
    if not isinstance(meta, dict):
        return False
    if (meta.get("status") != "merged" or meta.get("lifecycleVersion") != 4
            or "outcome" in meta or meta.get("route") not in (None, "minimal-shell")
            or meta.get("mode") == "review" or meta.get("source") == "pr"
            or meta.get("postMergePending") is True):
        return False
    if (meta.get("delivery") is not None
            or len(meta.get("repositories") or []) > 1
            or len(meta.get("prUrls") or []) > 1
            or len(meta.get("participantMerges") or []) > 1):
        return False
    if run_dir is not None and os.path.exists(os.path.join(run_dir, "plan.mdx")):
        return False
    return True


def _reopen_delivery_entry(meta, round_num, reopened_at):
    entry = {"round": round_num, "reopenedAt": reopened_at}
    for key in ("mergedAt", "mergeCommit", "branch", "buildBaseCommit", "releaseVersion", "title"):
        value = meta.get(key)
        if isinstance(value, str) and value.strip():
            entry[key] = value.strip()
    pr_url = meta.get("prUrl")
    if not (isinstance(pr_url, str) and pr_url.strip()):
        pr_urls = meta.get("prUrls")
        if isinstance(pr_urls, list):
            pr_url = next((item for item in pr_urls if isinstance(item, str) and item.strip()), None)
    if isinstance(pr_url, str) and pr_url.strip():
        entry["prUrl"] = pr_url.strip()
    return entry


def _format_delivery_history(history):
    lines = []
    for item in history:
        parts = []
        if isinstance(item.get("branch"), str):
            parts.append("branch `%s`" % item["branch"])
        if isinstance(item.get("mergeCommit"), str):
            parts.append("merge `%s`" % item["mergeCommit"][:7])
        if isinstance(item.get("prUrl"), str):
            parts.append(item["prUrl"])
        detail = ", ".join(parts) if parts else "merged"
        lines.append("- Round %s: %s" % (item.get("round", "?"), detail))
    return "\n".join(lines)


def reopen_merged(config_dir, run_dir, project, message):
    """Reopen a single-repository v4 merged run in place for a follow-up fix.

    Archives prior round delivery artifacts into `.deliveries/round-N/` and
    records the landed metadata into `meta.deliveryHistory`, then resets the
    run to `phase=launching, status=running` with `inputs/follow-up-brief.md`
    so the follow-up branches fresh off main and goes back through Ship.
    Repeating the same request before Build starts is idempotent.
    """
    if not isinstance(message, str) or not message.strip():
        raise ValueError("follow-up text is empty")
    canonical = _canonical_project(project)
    if canonical is None:
        raise ValueError("invalid project")
    resolved = os.path.realpath(run_dir)
    with run_lifecycle.locked_run(resolved):
        return _reopen_merged_locked(resolved, canonical, message)


def _reopen_merged_locked(resolved, canonical, message):
    run_dir = resolved
    run_id = os.path.basename(resolved)
    meta_path = os.path.join(run_dir, "meta.json")
    try:
        with open(meta_path, encoding="utf-8") as handle:
            current = json.load(handle)
    except (OSError, ValueError):
        current = None
    if isinstance(current, dict) and current.get("reopenedAt") and current.get("status") != "merged":
        try:
            with open(os.path.join(run_dir, FOLLOW_UP_BRIEF), encoding="utf-8") as handle:
                same = _follow_up_request(message) in handle.read()
        except (OSError, UnicodeDecodeError):
            same = False
        if not (awaiting_build(current) and same):
            raise ValueError("this merged run already reopened as a change run")
        return {"runId": run_id, "state": "continued", "reopened": True,
                "project": current.get("mainRepoPath")}
    if not can_reopen_merged(current, run_dir=run_dir):
        raise ValueError("run cannot be reopened in place")

    meta = dict(current)
    original = dict(current)
    original_bytes = Path(meta_path).read_bytes()
    history = [dict(item) for item in (current.get("deliveryHistory") or [])
               if isinstance(item, dict)]
    round_num = len(history) + 1
    now_ts = utc_now()
    history.append(_reopen_delivery_entry(current, round_num, now_ts))

    def read_text(relative, limit=32768):
        try:
            with open(os.path.join(run_dir, relative), encoding="utf-8") as handle:
                return handle.read(limit).strip()
        except (OSError, UnicodeDecodeError):
            return ""

    start_prompt = read_text("inputs/start-prompt.txt", limit=16384)
    summary_text = ""
    for rel in _REOPEN_SUMMARIES:
        summary_text = read_text(rel)
        if summary_text:
            break
    history_md = _format_delivery_history(history)
    brief = "\n\n".join(part for part in (
        "# Follow-up fix in a merged run\n\n"
        "This run already landed earlier work and reopened in place for a "
        "follow-up fix. Branch fresh off the default branch using a new branch "
        "name so this follow-up has a clean diff.",
        _follow_up_request(message).rstrip(),
        start_prompt and "## Original request\n\n" + start_prompt,
        history_md and "## Prior deliveries\n\n" + history_md,
        summary_text and "## Last delivery summary\n\n" + summary_text,
    ) if part) + "\n"

    archive_root = os.path.join(run_dir, ".deliveries", f"round-{round_num}")
    moved = []
    wrote_brief = False
    wrote_meta = False
    brief_path = os.path.join(run_dir, FOLLOW_UP_BRIEF)
    try:
        for rel in _REOPEN_ARCHIVE_PATHS:
            src = os.path.join(run_dir, rel)
            if not os.path.lexists(src):
                continue
            dst = os.path.join(archive_root, rel)
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            os.replace(src, dst)
            moved.append((src, dst))
        os.makedirs(os.path.join(run_dir, "inputs"), exist_ok=True)
        _atomic_bytes(brief_path, brief.encode())
        wrote_brief = True
        for key in _REOPEN_CLEAR_KEYS:
            meta.pop(key, None)
        meta.update({
            "phase": "launching",
            "status": "running",
            "mainRepoPath": canonical,
            "repoPath": canonical,
            "reopenedAt": now_ts,
            "deliveryHistory": history,
        })
        if meta.get("mode") not in ("gated", "quick"):
            meta["mode"] = "gated"
        run_lifecycle.write_locked(
            Path(meta_path), meta, expected=original, caller="reopen merged run")
        wrote_meta = True
    except Exception:
        if wrote_meta:
            with contextlib.suppress(Exception):
                run_lifecycle.write_locked(
                    Path(meta_path), original, expected=meta,
                    caller="restore merged run", original_bytes=original_bytes)
        if wrote_brief:
            with contextlib.suppress(OSError):
                os.unlink(brief_path)
        for src, dst in reversed(moved):
            if os.path.lexists(dst) and not os.path.lexists(src):
                with contextlib.suppress(OSError):
                    os.makedirs(os.path.dirname(src), exist_ok=True)
                    os.replace(dst, src)
        with contextlib.suppress(OSError):
            if os.path.isdir(archive_root):
                shutil.rmtree(archive_root, ignore_errors=True)
        raise
    return {"runId": run_id, "state": "continued", "reopened": True, "project": canonical}



def compares_designs(meta):
    """Whether a run draws the composer's design variants, each on its own
    model: a Design run, or one a plugin's start choice opened with them."""
    choice = meta.get("startChoice")
    return meta.get("designMode") is True or isinstance(choice, dict) and choice.get("design") is True


def plan_run_fields(state="drafting"):
    """What makes a run a plan run, from its launch or from the moment a build
    stops with a plan. A session of question rounds opens on `grilling`."""
    return {"route": PLANNING_ROUTE, "phase": "planning",
            "planning": {"state": state, "round": 0},
            # Hides the Planning tab until View plan plays the reveal.
            "planReveal": {"version": 1}}


# Why a build stops with a plan before it starts, as
# skills/_shared/plan-or-build.md defines each one: the user asked for the
# plan, or Orc found a choice for them.
PLAN_STOPS = ("asked", "look", "runs", "undo")


def can_plan_first(meta):
    """Whether this is a change run that has neither built nor planned yet."""
    return (isinstance(meta, dict) and "outcome" not in meta
            and "branch" not in meta and not meta.get("planBuildAt")
            and meta.get("route") in (None, "minimal-shell")
            and meta.get("phase") in (*run_lifecycle.LAUNCH_PHASES, "clarification"))


def plan_undecided(meta):
    """Whether Orc has yet to decide if this run plans first or just builds."""
    return can_plan_first(meta) and meta.get("autoPlan") is True


def stopped_with_plan(meta):
    """Whether this plan is one a build stopped with. It waits for the user, so
    Ship when done never starts its build."""
    planning = meta.get("planning") if isinstance(meta, dict) else None
    return (isinstance(planning, dict) and bool(planning.get("stopReason"))
            and meta.get("route") == PLANNING_ROUTE)


def stop_with_plan(run_dir, reason):
    """Turn a build that has not started into a plan run, in place, so the
    conversation that found the choice writes the plan. Start work turns it
    back into the build (continue_plan). Asking again changes nothing."""
    if reason not in PLAN_STOPS:
        raise ValueError("unknown reason to plan first: %s" % reason)
    resolved = os.path.realpath(run_dir)
    meta_path = Path(resolved, "meta.json")
    with run_lifecycle.locked_run(resolved):
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        if stopped_with_plan(meta):
            return
        if not can_plan_first(meta) or meta.get("status") != "running":
            raise ValueError("only a build that has no branch yet can plan first")
        if reason != "asked" and not plan_undecided(meta):
            raise ValueError("this run builds without a plan unless the user asks for one")
        original = dict(meta)
        # A Clarification stop made it a change run already.
        for key in ("lifecycleVersion", "gatedPhases"):
            meta.pop(key, None)
        meta.update(plan_run_fields())
        meta["planning"]["stopReason"] = reason
        run_lifecycle.write_locked(meta_path, meta, expected=original, caller="plan first")


def plan_built_in_run(meta):
    """Whether this run wrote its plan and then carried on into the plan's
    build itself (continue_plan): it keeps the plan in planning/ and reads
    it in a Plan tab, but is a change run now."""
    return (isinstance(meta, dict) and bool(meta.get("planBuildAt"))
            and meta.get("route") not in NON_BUILD_ROUTES
            and isinstance(meta.get("planning"), dict)
            and meta["planning"].get("state") == "complete")


def continue_plan(run_dir, request):
    """Carry a finished plan run on into its build, in place, so the
    conversation that wrote the plan builds it: Start work on a whole plan.

    The run stops being a planning run and starts the change route the way
    a continued answer does (awaiting_build): inputs/follow-up-brief.md
    carries Start work's request and the plan, so the frozen build spec has
    both. The plan stays in planning/. Repeating the same request before
    Build starts returns the same result without changing anything.
    """
    if not isinstance(request, str) or not request.strip():
        raise ValueError("the build request is empty")
    resolved = os.path.realpath(run_dir)
    with run_lifecycle.locked_run(resolved):
        return _continue_plan_locked(resolved, request)


def _continue_plan_locked(run_dir, request):
    run_id = os.path.basename(run_dir)
    meta_path = os.path.join(run_dir, "meta.json")
    with open(meta_path, encoding="utf-8") as handle:
        meta = json.load(handle)
    if not isinstance(meta, dict):
        raise ValueError("meta.json is not an object")
    if meta.get("planBuildAt"):
        if not awaiting_build(meta):
            raise ValueError("this plan is already being built in its run")
        return {"runId": run_id, "state": "continued", "project": meta.get("mainRepoPath")}
    planning = meta.get("planning") if isinstance(meta.get("planning"), dict) else {}
    if meta.get("route") != PLANNING_ROUTE or planning.get("state") != "complete":
        raise ValueError("only a finished plan can carry on into its build")
    try:
        with open(os.path.join(run_dir, "planning", "planning.mdx"), encoding="utf-8") as handle:
            plan = handle.read().strip()
    except (OSError, UnicodeDecodeError):
        plan = ""
    if not plan:
        raise ValueError("the plan has no planning/planning.mdx to build")
    brief = "\n\n".join((
        "# Build the settled plan\n\n"
        "This run wrote the plan below. Start work carries it on as the plan's "
        "build, in the same run.",
        _follow_up_request(request).rstrip(),
        "## Plan\n\n" + plan,
    )) + "\n"
    original = dict(meta)
    os.makedirs(os.path.join(run_dir, "inputs"), exist_ok=True)
    _atomic_bytes(os.path.join(run_dir, FOLLOW_UP_BRIEF), brief.encode())
    # The planning gate is over. From here the run is a change run, as a
    # Clarification run is before its branch: the minimal shell's route and
    # Ship gate, entering Build. A closed plan can only reopen at launching.
    for key in ("outcome", "sentPhases"):
        meta.pop(key, None)
    meta.update({"lifecycleVersion": 4, "route": "minimal-shell", "mode": "quick",
                 "gatedPhases": ["ship"], "status": "running", "planBuildAt": utc_now(),
                 "phase": "launching" if meta.get("phase") == "done" else "build"})
    run_lifecycle.write_locked(Path(meta_path), meta, expected=original, caller="continue plan")
    return {"runId": run_id, "state": "continued", "project": meta.get("mainRepoPath")}

def continue_question(config_dir, run_dir, project, message, *, no_project=False):
    """Turn an answered question into the change run its follow-up asks for,
    in place, so the conversation that wrote the answer builds the work.

    The run gets back the repository authority publish_question moved into
    the store, and inputs/follow-up-brief.md carries the request with the
    question and answer it follows, so the frozen build spec has both. The
    answer stays as answer.md. Repeating the same request before Build
    starts returns the same result without changing anything.
    """
    if not isinstance(message, str) or not message.strip():
        raise ValueError("follow-up text is empty")
    # A No project answer continues as a No project run: it names no
    # repository and works in its own folder, as a fresh one does.
    canonical = None if no_project else _canonical_project(project)
    if canonical is None and not no_project:
        raise ValueError("invalid project")
    resolved = os.path.realpath(run_dir)
    with run_lifecycle.locked_run(resolved):
        return _continue_question_locked(config_dir, resolved, canonical, message)


def _continue_question_locked(config_dir, resolved, canonical, message):
    run_dir = resolved
    run_id = os.path.basename(resolved)
    try:
        with open(os.path.join(resolved, "meta.json"), encoding="utf-8") as handle:
            current = json.load(handle)
    except (OSError, ValueError):
        current = None
    if isinstance(current, dict) and current.get("answerContinuedAt"):
        try:
            with open(os.path.join(resolved, FOLLOW_UP_BRIEF), encoding="utf-8") as handle:
                same = _follow_up_request(message) in handle.read()
        except (OSError, UnicodeDecodeError):
            same = False
        if not (awaiting_build(current) and same):
            raise ValueError("this answer already continued as a change run")
        return {"runId": run_id, "state": "continued",
                "project": current.get("mainRepoPath")}
    run_dir, meta = _completed_question(run_dir, "continued")

    def read(relative):
        try:
            with open(os.path.join(run_dir, relative), encoding="utf-8") as handle:
                return handle.read().strip()
        except (OSError, UnicodeDecodeError):
            return ""

    brief = "\n\n".join(part for part in (
        "# Follow-up on an answered question\n\n"
        "This run answered a question first. The request below continues it "
        "as work in the same run.",
        _follow_up_request(message).rstrip(),
        read("inputs/start-prompt.txt") and "## Question\n\n" + read("inputs/start-prompt.txt"),
        "## Answer\n\n" + read("answer.md"),
    ) if part) + "\n"
    meta_path = os.path.join(run_dir, "meta.json")
    original = dict(meta)
    original_bytes = Path(meta_path).read_bytes()
    os.makedirs(os.path.join(run_dir, "inputs"), exist_ok=True)
    _atomic_bytes(os.path.join(run_dir, FOLLOW_UP_BRIEF), brief.encode())
    consent = os.path.join(run_dir, LAUNCH_DELIVERY)
    set_aside = os.path.join(run_dir, ANSWERED_LAUNCH_DELIVERY)
    if os.path.lexists(consent):
        os.replace(consent, set_aside)
    prior_launch_consent = ship_when_done.launch_delivery_record(run_dir, config_dir=config_dir)
    if prior_launch_consent is not None:
        ship_when_done.clear_launch_delivery(run_dir, config_dir=config_dir)
    meta.pop("outcome", None)
    if canonical is None:
        workspace = run_workspace(run_dir)
        os.makedirs(workspace, exist_ok=True)
        place = {"noProject": True, "workspace": workspace}
    else:
        place = {"mainRepoPath": canonical, "repoPath": canonical}
    meta.update({"phase": "launching", "status": "running", **place,
                 "answerContinuedAt": utc_now()})
    # Build names the run after its work. The answer's own title is what the
    # user remembers, so run search still finds the run by it.
    if isinstance(meta.get("title"), str) and meta["title"].strip():
        meta["answerTitle"] = meta["title"]
    # A launch stub is gated or quick; anything else reads as retired history.
    if meta.get("mode") not in ("gated", "quick"):
        meta["mode"] = "gated"
    continued = False
    try:
        run_lifecycle.write_locked(Path(meta_path), meta, expected=original, caller="continue question")
        continued = True
        with locked_store(config_dir) as store:
            store["questionProjects"] = [
                row for row in store["questionProjects"]
                if not (isinstance(row, dict) and row.get("runId") == run_id)]
    except Exception:
        # Half a takeover would be a running run nobody builds, so the answer
        # stays whole and the caller starts a child instead.
        if continued:
            run_lifecycle.write_locked(Path(meta_path), original, expected=meta, caller="restore question",
                                       original_bytes=original_bytes)
        if prior_launch_consent is not None:
            ship_when_done.record_launch_delivery(run_dir, prior_launch_consent, config_dir=config_dir)
        if os.path.lexists(set_aside) and not os.path.lexists(consent):
            os.replace(set_aside, consent)
        raise
    return {"runId": run_id, "state": "continued", "project": canonical}


def write_context(config_dir, token, package, markdown):
    root = context_dir(config_dir)
    os.makedirs(root, mode=0o700, exist_ok=True)
    json_path = os.path.join(root, token + ".json")
    md_path = os.path.join(root, token + ".md")
    encoded = (json.dumps(package, indent=2, sort_keys=True) + "\n").encode()
    for path, body in ((json_path, encoded), (md_path, markdown.encode())):
        if os.path.exists(path):
            with open(path, "rb") as handle:
                if handle.read() != body:
                    raise ValueError("context package already exists with different bytes")
            continue
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "wb") as handle:
            handle.write(body)
            handle.flush()
            os.fsync(handle.fileno())
    return md_path, json_path, hashlib.sha256(encoded).hexdigest()


def plan_handoff(runs, row):
    """Identify work started by a plan for top-level display and plan
    navigation. The runs of a plan that lists its steps beneath it
    (`planNested`, from plans_nesting_steps) stay nested under it: they list
    as its group."""
    source = runs.get(row.get("sourceRunId"))
    child = runs.get(row.get("childRunId"))
    return (isinstance(source, dict) and source.get("route") == PLANNING_ROUTE
            and isinstance(child, dict)
            and child.get("route") not in (PLANNING_ROUTE, "orchestration-worker")
            and row.get("mode") != "orc-plan-session"
            and row.get("planNested") is not True)


def plan_group_spans_repos(row):
    return row.get("planGroup") is True and type(row.get("planRepos")) is int \
        and row["planRepos"] > 1


def plan_row_steps(row):
    """The plan steps a launch row builds: the steps of one repository that a
    run builds together (`planCovers`), or else its one `planStep`."""
    covers = row.get("planCovers")
    if isinstance(covers, list) and covers and all(type(number) is int for number in covers):
        return list(covers)
    step = row.get("planStep")
    return [step] if type(step) is int else []


def plan_row_stands(row, status_of):
    """Whether a launch row still stands for its steps: waiting its turn,
    launching, or launched with a run neither cancelled nor gone. `status_of`
    gives a run's status, or None for a run that is gone."""
    if row.get("state") == "launched":
        return bool(row.get("childRunId")) and status_of(row["childRunId"]) not in (None, "cancelled")
    return row.get("state") in ("launching", "waiting")


def _plan_step_history(rows):
    """One plan's launch rows by the step they build, oldest first."""
    history = {}
    for row in sorted((row for row in rows if isinstance(row, dict)),
                      key=lambda row: row.get("requestedAt") or ""):
        for step in plan_row_steps(row):
            history.setdefault(step, []).append(row)
    return history


def plan_skips(rows, status_of):
    """The steps of one plan the user skipped, each with the row that says so
    and the steps it waited on. The mark is on the step's latest row, and a
    run that stands for the step outweighs it."""
    if not any(isinstance(row, dict) and row.get("skippedAt") for row in rows):
        return {}
    return {step: {"row": history[-1],
                   "waitsOn": next((row["waitsOn"] for row in reversed(history) if row.get("waitsOn")), ())}
            for step, history in _plan_step_history(rows).items()
            if history[-1].get("skippedAt") and not any(plan_row_stands(row, status_of) for row in history)}


def _walk_waits(row, skips):
    """The steps `row` waits on, and the skipped ones passed on the way."""
    waits, passed = set(), set()
    ahead = list(row.get("waitsOn") or ())
    while ahead:
        step = ahead.pop()
        if step not in skips:
            waits.add(step)
        elif step not in passed:
            passed.add(step)
            ahead.extend(skips[step]["waitsOn"])
    return sorted(waits - set(plan_row_steps(row))), passed


def plan_waits(row, skips):
    """The steps a waiting row waits on now: a skipped step gives way to what
    it waited on itself, so its waiters still get that work and a plan's limit
    on how many steps run at once still holds."""
    return _walk_waits(row, skips)[0]


def plan_skip_overtaken(step, rows, skips, status_of):
    """The step that opened without skipped `step` since it was skipped, or
    None while Undo still puts it back ahead of everything that waited on it."""
    skipped_at = _parse_utc(skips[step]["row"]["skippedAt"])
    for row in rows:
        if row.get("state") == "waiting" or not plan_row_stands(row, status_of):
            continue
        opened_at = _parse_utc(row.get("requestedAt"))
        if (opened_at is None or skipped_at is None or opened_at >= skipped_at) and step in _walk_waits(row, skips)[1]:
            return row.get("planStep")
    return None


def show_plan_waits(rows, status_of):
    """Say on each plan's rows, in place, what the plan page, the sidebar and
    follow-up steps show: a waiting row's `waitsOn` as it stands now, with
    `heldOn` naming the steps among them that have no run, and `skip` on the
    row of a skipped step, with whether Undo still applies."""
    plans = {}
    for row in rows:
        if isinstance(row, dict) and plan_row_steps(row):
            plans.setdefault(row.get("sourceRunId"), []).append(row)
    for plan_rows in plans.values():
        waiting = [row for row in plan_rows if row.get("state") == "waiting"]
        skips = plan_skips(plan_rows, status_of)
        for step, skip in skips.items():
            skip["row"]["skip"] = {"undo": plan_skip_overtaken(step, plan_rows, skips, status_of) is None}
        if not waiting:
            continue
        standing = {step for row in plan_rows if plan_row_stands(row, status_of) for step in plan_row_steps(row)}
        for row in waiting:
            row["waitsOn"] = plan_waits(row, skips)
            held = [step for step in row["waitsOn"] if step not in standing]
            if held:
                row["heldOn"] = held


def plans_nesting_steps(runs, rows):
    """The plans whose step runs list beneath them: one whose steps span
    repositories, or one with two or more steps standing (a run launched and
    not cancelled, launching, or waiting its turn) or skipped, so a skip never
    regroups the sidebar. A plan built as one run, or with only one step
    started, keeps that run as its build. Derived on every read, so plans
    started before this rule regroup too."""
    steps, nesting = {}, set()
    for row in rows:
        if not isinstance(row, dict) or type(row.get("planStep")) is not int:
            continue
        source = row.get("sourceRunId")
        if not isinstance(runs.get(source), dict) or runs[source].get("route") != PLANNING_ROUTE:
            continue
        if plan_group_spans_repos(row):
            nesting.add(source)
        state = row.get("state")
        if row.get("skip"):
            pass
        elif state == "launched":
            child = runs.get(row.get("childRunId"))
            if not isinstance(child, dict) or child.get("status") == "cancelled":
                continue
        elif state not in ("launching", "waiting"):
            continue
        steps.setdefault(source, set()).update(plan_row_steps(row))
    return nesting | {plan for plan, numbers in steps.items() if len(numbers) > 1}


def compatibility_view(runs, store):
    """Return deduplicated canonical plus legacy edges without writing history."""
    links = []
    children = []
    link_keys = set()
    child_keys = {}
    detached = detached_child_ids(store)
    removed_keys = {
        (row.get("sourceRunId"), row.get("targetRunId"), row.get("type"))
        for row in store.get("removedLinks", []) if isinstance(row, dict)
    }

    def take_link(row, legacy=False):
        if not isinstance(row, dict):
            return
        key = (row.get("sourceRunId"), row.get("targetRunId"), row.get("type"))
        if not all(valid_run_id(value) for value in key[:2]) or key[0] == key[1] \
                or key[2] not in LINK_TYPES or key in link_keys or key in removed_keys:
            return
        link_keys.add(key)
        links.append({**row, "legacy": legacy or bool(row.get("legacy"))})

    def take_child(row, legacy=False):
        if not isinstance(row, dict):
            return
        source_id, child_id = row.get("sourceRunId"), row.get("childRunId")
        if not valid_run_id(source_id) or (child_id is not None and not valid_run_id(child_id)):
            return
        if child_id is not None and child_id in detached:
            return
        key = (source_id, child_id or row.get("launchToken") or row.get("contextPath"))
        taken = child_keys.get(key)
        if taken is not None:
            # A legacy fork is recorded twice: the child's parentRunId carries
            # gitProvenance, the parent's forks[] carries title and file. Runs
            # arrive in no fixed order, so merge the halves instead of letting
            # whichever came first decide the payload. A store row stays whole.
            if legacy and taken["legacy"]:
                for field, value in row.items():
                    if taken.get(field) is None:
                        taken[field] = value
            return
        entry = {**row, "legacy": legacy or bool(row.get("legacy"))}
        child_keys[key] = entry
        children.append(entry)

    for row in store.get("links", []):
        take_link(row)
    for row in store.get("children", []):
        take_child(row)
    for run_id, meta in runs.items():
        if not isinstance(meta, dict):
            continue
        for row in meta.get("links") or []:
            if isinstance(row, dict):
                take_link({"sourceRunId": run_id, "targetRunId": row.get("runId"),
                           "type": row.get("type")}, legacy=True)
        parent_id = meta.get("parentRunId")
        if valid_run_id(parent_id):
            child = {"sourceRunId": parent_id, "childRunId": run_id,
                     "gitProvenance": meta.get("gitProvenance")}
            # Like a stored worker link, identify it even when the worker's
            # own row comes later in the settled part of the run list.
            if meta.get("route") == "orchestration-worker":
                child["route"] = meta["route"]
            take_child(child, legacy=True)
        for row in meta.get("forks") or []:
            if isinstance(row, dict) and valid_run_id(row.get("childRunId")):
                take_child({"sourceRunId": run_id, "childRunId": row.get("childRunId"),
                            "title": row.get("title"), "legacyFile": row.get("file")}, legacy=True)
    show_plan_waits(children, lambda run_id: (runs.get(run_id) or {}).get("status"))
    nesting = plans_nesting_steps(runs, children)
    for row in children:
        if plan_group_spans_repos(row) or (
                row.get("sourceRunId") in nesting and type(row.get("planStep")) is int):
            row["planNested"] = True
        if plan_handoff(runs, row):
            row["planHandoff"] = True
    links.sort(key=lambda row: (row["sourceRunId"], row["targetRunId"], row["type"]))
    children.sort(key=lambda row: (row["sourceRunId"], row.get("childRunId") or "",
                                   row.get("launchToken") or ""))
    return {"links": links, "children": children,
            "detachedChildren": sorted(detached),
            "questionProjects": list(store.get("questionProjects", []))}


def group_row(row):
    """A launch row that puts its run in a group: one of the step runs a plan
    lists beneath it, or a sibling a run opened in another repository."""
    return isinstance(row, dict) and (row.get("planGroup") is True or row.get("sibling") is True
                                      or row.get("planNested") is True)


def _repo_name(path):
    return os.path.basename(str(path or "").rstrip("/"))


# What a plan run started on its preset's planner records about the lead it
# would have run on, so its build starts there (planning_fork, plan-builds.js).
BUILD_LEAD_KEYS = ("agent", "model", "effort", "fast", "account", "claudeAccount", "permissionMode")


def with_build_lead(choices, plan):
    """The settings a build of `plan` was given, over the lead the plan
    recorded. Picking a model or an agent leaves the whole lead behind."""
    choices = choices if isinstance(choices, dict) else {}
    lead = plan.get("planBuildLead")
    if not isinstance(lead, dict) or "agent" in choices or "model" in choices:
        return dict(choices)
    return {**{key: lead[key] for key in BUILD_LEAD_KEYS + ("timeLimitHours",) if key in lead}, **choices}


def waiting_agent(row, plan):
    """The agent, effort and account a waiting step will start on, under the
    names a run's own meta gives them, so its row draws the same mark. Read
    from what is recorded: whether the agent can launch is settled when the
    step starts."""
    choices = with_build_lead(row.get("choices"), plan)
    agent = choices.get("agent") or plan.get("harness")
    effort = choices.get("effort") or (plan.get("launchEffort") if agent == plan.get("harness") else None)
    fields = {"harness": agent, "launchEffort": effort,
              "agentAccount": choices.get("account") or choices.get("claudeAccount")}
    return {key: value for key, value in fields.items() if isinstance(value, str) and value} if agent else {}


def group_view(root_id, rows, metas):
    """Who is in the group `root_id` heads, for the sidebar, the plan's steps
    and each member's line naming its siblings. `rows` are the root's launch
    rows and `metas` maps run ids to their meta. A plan is not a member; a run
    that opened siblings is. Returns None when the root heads no group."""
    rows = [row for row in rows if group_row(row) and row.get("sourceRunId") == root_id]
    if not rows:
        return None
    root = metas.get(root_id) or {}
    plan = root.get("route") == PLANNING_ROUTE
    members = []
    if not plan:
        # A root with no branch of its own handed its work to the runs it
        # opened: members name it as where they came from, not as a peer
        # building in its repository.
        handed_off = not (root.get("branch") or root.get("repositories"))
        members.append({"runId": root_id, "title": root.get("title") or root_id,
                        "repo": _repo_name(root.get("mainRepoPath") or root.get("repoPath")),
                        "state": "launched", "status": root.get("status"),
                        "phase": root.get("phase"), "prUrl": root.get("prUrl"),
                        "opener": True, "handedOff": handed_off,
                        "planBuilt": plan_built_in_run(root)})
    rows = sorted(rows, key=lambda row: (row.get("planStep") or 1000, row.get("requestedAt") or ""))
    for row in rows:
        # A skipped step has no run, even when one was opened and cancelled.
        state = "skipped" if row.get("skip") else row.get("state")
        child = row.get("childRunId") if state != "skipped" and valid_run_id(row.get("childRunId")) else None
        meta = metas.get(child) or {} if child else {}
        if state == "launched" and (not meta or meta.get("status") == "cancelled"):
            continue
        if state not in ("launched", "launching", "waiting", "skipped"):
            continue
        members.append({
            "runId": child, "step": row.get("planStep"),
            **({"steps": plan_row_steps(row)} if len(plan_row_steps(row)) > 1 else {}),
            "title": meta.get("title") or row.get("planStepTitle") or child or "",
            "repo": row.get("planRepo") or _repo_name(row.get("targetProject")),
            "state": state, "status": meta.get("status"), "phase": meta.get("phase"),
            "prUrl": meta.get("prUrl"), "since": row.get("requestedAt"),
            "path": row.get("targetProject"),
            "waitsOn": list(row.get("waitsOn") or []),
            **(waiting_agent(row, root) if state == "waiting" else {})})
    repos = {member["repo"] for member in members if member["repo"]}
    return {"root": root_id, "plan": plan, "repos": len(repos), "members": members}
