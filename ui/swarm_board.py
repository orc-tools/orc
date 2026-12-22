"""Durable shared message board for Orc Swarm runs.

Each Swarm run stores its board at `<runDir>/swarm-board.json`, guarded by
`.swarm-board.lock` with `fcntl.flock` and atomic replace so posts, handoffs,
blockers, and `@name` mentions survive restarts.

stdlib-only: imported by `serve.py`, `orchestration.py`, and tests.
"""
from datetime import datetime, timezone
import fcntl
import json
import os
from pathlib import Path
import re
import secrets

import model_defaults

BOARD_FILE = "swarm-board.json"
LOCK_FILE = ".swarm-board.lock"
MAX_POSTS = 500
MAX_TEXT = 8000
VALID_KINDS = ("message", "handoff", "blocker", "status", "user")
HANDLE_RE = re.compile(r"[a-z][a-z0-9_-]{0,23}")
MENTION_RE = re.compile(r"(?<![A-Za-z0-9_@.-])@([a-zA-Z][a-zA-Z0-9_-]{0,23})")
ACTIVE_STATES = frozenset(("queued", "launching", "running", "waiting"))
DONE_STATES = frozenset(("completed",))
FAILED_STATES = frozenset(("failed", "cancelled", "interrupted"))


def _now():
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def normalize_handle(value):
    """Return a clean lowercase `@name` handle without the leading `@`, or ''."""
    if not isinstance(value, str):
        return ""
    cleaned = value.strip().lstrip("@").lower()
    cleaned = re.sub(r"[^a-z0-9_-]+", "-", cleaned).strip("-_")
    if not cleaned:
        return ""
    if not cleaned[0].isalpha():
        cleaned = "w-" + cleaned
    cleaned = cleaned[:24].strip("-_")
    return cleaned if HANDLE_RE.fullmatch(cleaned) else ""


def extract_mentions(text):
    """Return deduplicated normalized handle strings mentioned with `@name`."""
    if not isinstance(text, str) or "@" not in text:
        return []
    found = []
    seen = set()
    for match in MENTION_RE.finditer(text):
        handle = match.group(1).lower()
        if handle not in seen and HANDLE_RE.fullmatch(handle):
            seen.add(handle)
            found.append(handle)
    return found


def worker_handle(task):
    """Return the stable handle for a task row (without leading `@`)."""
    request = task.get("request") if isinstance(task, dict) and isinstance(task.get("request"), dict) else {}
    explicit = normalize_handle(request.get("handle") or task.get("handle"))
    if explicit:
        return explicit
    title = request.get("title") or ""
    if isinstance(title, str) and title.strip():
        first_word = title.strip().split()[0]
        candidate = normalize_handle(first_word)
        if candidate and candidate not in ("the", "fix", "add", "run", "a", "an"):
            return candidate
    role = normalize_handle(request.get("kind") or "")
    task_id = str(task.get("taskId") or "")[:4].lower()
    if role and task_id:
        return normalize_handle(f"{role}-{task_id}")
    return normalize_handle(role or f"worker-{task_id or '1'}")


def unique_handles(tasks):
    """Map taskId -> unique handle across all tasks in a Swarm run."""
    assigned = {}
    used = {"coordinator", "user"}
    for task in tasks or ():
        task_id = task.get("taskId")
        if not task_id:
            continue
        base = worker_handle(task) or "worker"
        handle = base
        n = 2
        while handle in used:
            suffix = f"-{n}"
            handle = (base[:24 - len(suffix)].rstrip("-_") + suffix)
            n += 1
        used.add(handle)
        assigned[task_id] = handle
    return assigned


def fit_text(text, limit=MAX_TEXT):
    """Return `text` stripped, with blank-line runs folded, cut to `limit` characters.

    A cut lands on a word boundary and ends with `…`, so a reader can tell
    the post is not the whole text.
    """
    body = re.sub(r"\n\s*\n\s*", "\n\n", str(text or "").strip())
    if len(body) <= limit:
        return body
    cut = body[:limit - 1]
    space = cut.rfind(" ")
    if space > limit // 2:
        cut = cut[:space]
    return cut.rstrip() + "…"


def _board_path(run_dir):
    return Path(run_dir) / BOARD_FILE


def _lock_path(run_dir):
    return Path(run_dir) / LOCK_FILE


def _read_unlocked(path):
    if not path.is_file():
        return {"schemaVersion": 1, "posts": []}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {"schemaVersion": 1, "posts": []}
    if not isinstance(data, dict):
        return {"schemaVersion": 1, "posts": []}
    posts = data.get("posts")
    if not isinstance(posts, list):
        posts = []
    return {"schemaVersion": 1, "posts": [p for p in posts if isinstance(p, dict)]}


def _write_unlocked(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.{os.getpid()}.{secrets.token_hex(4)}.tmp")
    encoded = json.dumps(data, indent=2, ensure_ascii=False) + "\n"
    with open(tmp, "w", encoding="utf-8") as handle:
        handle.write(encoded)
        handle.flush()
        os.fsync(handle.fileno())
    os.replace(tmp, path)


def read_board(run_dir):
    """Return the persisted list of board posts for a run."""
    path = _board_path(run_dir)
    if not path.is_file():
        return []
    lock = _lock_path(run_dir)
    lock.parent.mkdir(parents=True, exist_ok=True)
    with open(lock, "a+", encoding="utf-8") as lf:
        fcntl.flock(lf.fileno(), fcntl.LOCK_SH)
        try:
            return list(_read_unlocked(path)["posts"])
        finally:
            fcntl.flock(lf.fileno(), fcntl.LOCK_UN)


def post_message(
    run_dir,
    author,
    text,
    *,
    kind="message",
    role=None,
    agent=None,
    model=None,
    task_id=None,
    worker_run_id=None,
    file=None,
    to=None,
    handoff_label=None,
    meta=None,
):
    """Atomically append a durable post to `<runDir>/swarm-board.json`."""
    if not isinstance(text, str) or not text.strip():
        raise ValueError("board post text is required")
    body = text.strip()
    if len(body) > MAX_TEXT:
        raise ValueError(f"board post text exceeds {MAX_TEXT} characters")
    if kind not in VALID_KINDS:
        raise ValueError(f"board post kind must be one of {', '.join(VALID_KINDS)}")
    norm_author = normalize_handle(author) or "coordinator"
    mentions = extract_mentions(body)
    if isinstance(to, str):
        norm_to = normalize_handle(to)
        if norm_to and norm_to not in mentions:
            mentions.insert(0, norm_to)
    entry = {
        "id": secrets.token_hex(8),
        "author": norm_author,
        "kind": kind,
        "text": body,
        "mentions": mentions,
        "createdAt": _now(),
    }
    if role:
        entry["role"] = str(role)
    if agent:
        entry["agent"] = str(agent)
    if model:
        entry["model"] = str(model)
    if task_id:
        entry["taskId"] = str(task_id)
    if worker_run_id:
        entry["workerRunId"] = str(worker_run_id)
    if file:
        entry["file"] = str(file)
    if handoff_label:
        entry["handoffLabel"] = str(handoff_label)[:80]
    if isinstance(meta, dict) and meta:
        entry["meta"] = meta

    path = _board_path(run_dir)
    lock = _lock_path(run_dir)
    lock.parent.mkdir(parents=True, exist_ok=True)
    with open(lock, "a+", encoding="utf-8") as lf:
        fcntl.flock(lf.fileno(), fcntl.LOCK_EX)
        try:
            state = _read_unlocked(path)
            posts = state["posts"]
            posts.append(entry)
            if len(posts) > MAX_POSTS:
                posts = posts[-MAX_POSTS:]
            state["posts"] = posts
            _write_unlocked(path, state)
        finally:
            fcntl.flock(lf.fileno(), fcntl.LOCK_UN)
    return entry


def update_deliveries(run_dir, post_id, deliveries):
    """Attach wake/delivery receipts to an existing post."""
    if not post_id or not isinstance(deliveries, list):
        return None
    path = _board_path(run_dir)
    lock = _lock_path(run_dir)
    if not path.is_file():
        return None
    with open(lock, "a+", encoding="utf-8") as lf:
        fcntl.flock(lf.fileno(), fcntl.LOCK_EX)
        try:
            state = _read_unlocked(path)
            target = next((p for p in state["posts"] if p.get("id") == post_id), None)
            if target is None:
                return None
            target["deliveries"] = deliveries
            _write_unlocked(path, state)
            return dict(target)
        finally:
            fcntl.flock(lf.fileno(), fcntl.LOCK_UN)


def task_status_bucket(state):
    """Group task state into working | waiting | done | failed."""
    if state in ("waiting", "queued"):
        return "waiting"
    if state in ("launching", "running"):
        return "working"
    if state in DONE_STATES:
        return "done"
    return "failed"


def build_snapshot(run_dir, tasks, *, coordinator_meta=None, profile_name=None):
    """Build the API payload for `GET /api/runs/<id>/swarm/board`."""
    rows = list(tasks or ())
    handles = unique_handles(rows)
    posts = read_board(run_dir)
    meta = coordinator_meta if isinstance(coordinator_meta, dict) else {}

    coord_state = "working" if meta.get("status") == "running" else (
        "done" if meta.get("status") in ("complete", "settled", "merged") else "waiting"
    )
    members = [{
        "id": "coordinator",
        "handle": "coordinator",
        "name": "Coordinator",
        "role": "coordinator",
        "isCoordinator": True,
        "agent": meta.get("harness"),
        "model": model_defaults.recorded(meta),
        "effort": meta.get("launchEffort"),
        "state": coord_state,
        "runId": meta.get("runId"),
        "task": meta.get("title") or "",
        "files": [],
    }]

    counts = {"working": 0, "waiting": 0, "done": 0, "failed": 0}
    blockers = []
    handoffs = []

    for row in rows:
        task_id = row.get("taskId")
        request = row.get("request") if isinstance(row.get("request"), dict) else {}
        selection = row.get("selection") if isinstance(row.get("selection"), dict) else {}
        handle = handles.get(task_id) or worker_handle(row)
        raw_state = row.get("state") or "queued"
        bucket = task_status_bucket(raw_state)
        counts[bucket] += 1
        blocked_by = row.get("blockedBy") if isinstance(row.get("blockedBy"), list) else []
        waiting_on_files = row.get("waitingForFiles") if isinstance(row.get("waitingForFiles"), list) else []
        handoff_to = normalize_handle(request.get("handoffTo") or "")
        member = {
            "id": task_id,
            "taskId": task_id,
            "handle": handle,
            "name": "@" + handle,
            "role": request.get("kind") or "general",
            "isCoordinator": False,
            "agent": selection.get("agent"),
            "model": selection.get("model"),
            "effort": selection.get("effort"),
            "state": bucket,
            "rawState": raw_state,
            "runId": row.get("childRunId"),
            "title": request.get("title") or "",
            "task": " ".join(str(request.get("text") or "").split())[:240],
            "files": list(request.get("files") or []),
            "error": row.get("error"),
            "startedAt": row.get("createdAt"),
            "updatedAt": row.get("updatedAt"),
            **({"blockedBy": blocked_by} if blocked_by else {}),
            **({"waitingForFiles": waiting_on_files} if waiting_on_files else {}),
            **({"handoffTo": handoff_to} if handoff_to else {}),
        }
        members.append(member)
        if bucket == "waiting" and (blocked_by or waiting_on_files):
            blockers.append({
                "handle": handle,
                "taskId": task_id,
                "blockedBy": blocked_by,
                "files": waiting_on_files,
                "reason": (
                    f"@{handle} is waiting on shared file{'s' if len(waiting_on_files) != 1 else ''}: "
                    + ", ".join(waiting_on_files[:2])
                    if waiting_on_files
                    else f"@{handle} is waiting for " + ", ".join("@" + b for b in blocked_by[:2])
                ),
            })
        if handoff_to:
            handoffs.append({
                "from": handle,
                "to": handoff_to,
                "label": request.get("handoffLabel") or request.get("title") or "Handoff",
                "taskId": task_id,
            })

    # Include recent explicit handoff/blocker posts as well.
    for post in posts[-30:]:
        if post.get("kind") == "handoff" and post.get("mentions"):
            for target in post["mentions"][:1]:
                if target != post.get("author"):
                    pair = {"from": post["author"], "to": target}
                    if not any(h["from"] == pair["from"] and h["to"] == pair["to"] for h in handoffs):
                        handoffs.append({
                            **pair,
                            "label": post.get("handoffLabel") or post["text"][:36],
                            "postId": post.get("id"),
                        })

    latest = ""
    if blockers:
        latest = blockers[0]["reason"]
    elif posts:
        last = posts[-1]
        prefix = "You" if last.get("author") == "user" else ("Coordinator" if last.get("author") == "coordinator" else "@" + last["author"])
        latest = f"{prefix}: {last['text']}"
        if len(latest) > 160:
            latest = latest[:159].rstrip() + "…"
    else:
        working_names = [m["name"] for m in members if not m["isCoordinator"] and m["state"] == "working"]
        waiting_names = [m["name"] for m in members if not m["isCoordinator"] and m["state"] == "waiting"]
        parts = []
        if working_names:
            parts.append(f"{working_names[0]} is working.")
        if waiting_names:
            parts.append(f"{waiting_names[0]} is waiting.")
        latest = " ".join(parts)

    return {
        "profile": profile_name or "Automatic",
        "progress": counts,
        "members": members,
        "posts": posts,
        "blockers": blockers,
        "handoffs": handoffs,
        "latest": latest,
    }
