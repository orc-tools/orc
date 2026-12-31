"""Durable shared message board for Orc Swarm runs.

Each Swarm run stores its board at `<runDir>/swarm-board.json`, guarded by
`.swarm-board.lock` with `fcntl.flock` and atomic replace so posts, handoffs,
blockers, and `@name` mentions survive restarts.

stdlib-only: imported by `serve.py`, `orchestration.py`, and tests.
"""
from datetime import datetime, timezone
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import secrets

import model_defaults
import run_scratch

BOARD_FILE = "swarm-board.json"
PLAN_FILE = "swarm-plan.json"
LOCK_FILE = ".swarm-board.lock"
KEPT_SCREENSHOTS = Path("media") / "progress"
MAX_POSTS = 500
MAX_TEXT = 8000
MAX_THREADS = 8
MAX_REEL_FRAMES = 24
STALL_SECONDS = 300
VALID_KINDS = ("message", "handoff", "blocker", "status", "user")
IMAGE_EXTENSIONS = frozenset((".png", ".jpg", ".jpeg", ".webp"))
HANDLE_RE = re.compile(r"[a-z][a-z0-9_-]{0,23}")
THREAD_ID_RE = re.compile(r"[a-z0-9][a-z0-9_-]{0,39}")
MENTION_RE = re.compile(r"(?<![A-Za-z0-9_@.-])@([a-zA-Z][a-zA-Z0-9_-]{0,23})")
SCREENSHOT_LINE_RE = re.compile(
    r"^\s*Screenshot:\s*([^\n|]+?)(?:\s*\|\s*([^\n]+?))?\s*$",
    re.IGNORECASE | re.MULTILINE,
)
ACTIVE_STATES = frozenset(("queued", "launching", "running", "waiting"))
DONE_STATES = frozenset(("completed",))
TERMINAL_RUN_STATUSES = frozenset(("complete", "settled", "merged", "cancelled"))


def _now():
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _parse_iso(value):
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        parsed = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return parsed.timestamp()
    except ValueError:
        return None


def normalize_thread_id(value, fallback="thread"):
    if not isinstance(value, str):
        value = ""
    cleaned = re.sub(r"[^a-z0-9_-]+", "-", value.strip().lower()).strip("-_")
    if not cleaned:
        cleaned = fallback
    cleaned = cleaned[:40].strip("-_")
    return cleaned if THREAD_ID_RE.fullmatch(cleaned) else fallback


def is_image_path(value):
    if not isinstance(value, str):
        return False
    cleaned = value.strip()
    if not cleaned or "\x00" in cleaned:
        return False
    return Path(cleaned).suffix.lower() in IMAGE_EXTENSIONS


def media_roots(runs, run_id, meta):
    """Folders a run's agents may save a reel picture in: its checkout, its own
    folder, the main checkout and its scratch folder."""
    runs = Path(runs)
    meta = meta if isinstance(meta, dict) else {}
    roots = [meta.get("repoPath"), runs / run_id, meta.get("mainRepoPath")]
    try:
        roots.append(run_scratch.files(runs, run_id))
    except (OSError, ValueError):
        pass
    return [root for root in roots if root]


def locate_image(raw, roots):
    """The image file ``raw`` names, when it really sits inside one of ``roots``."""
    resolved_roots = []
    for root in roots:
        try:
            resolved = Path(root).resolve()
            if resolved.is_dir():
                resolved_roots.append(resolved)
        except OSError:
            continue
    candidates = [Path(raw)] if os.path.isabs(raw) else [root / raw for root in resolved_roots]
    for candidate in candidates:
        try:
            resolved = candidate.resolve()
            if not is_image_path(str(resolved)) or not resolved.is_file():
                continue
        except OSError:
            continue
        if any(resolved.is_relative_to(root) for root in resolved_roots):
            return resolved
    return None


def _is_image_data(data):
    return (data.startswith((b"\x89PNG\r\n\x1a\n", b"\xff\xd8\xff"))
            or (data[:4] == b"RIFF" and data[8:12] == b"WEBP"))


def keep_screenshot(run_dir, raw, roots):
    """Copy a posted picture into the run folder and return its full path,
    which teammates reading the post from another checkout can open.

    Workers save pictures in scratch folders and worktrees that are cleaned up
    or that the reel cannot read, so the run keeps its own copy. The name comes
    from the contents: posting twice keeps one file, and a picture saved again
    under the same name is a new frame.
    """
    raw = str(raw).strip()
    if not is_image_path(raw):
        raise ValueError(f"the screenshot must be a .png, .jpg or .webp file: {raw}")
    found = locate_image(raw, roots)
    if found is None:
        raise ValueError(
            f"could not find the screenshot {raw}. Save it in the run folder, the worktree or the "
            "folder orc-scratch prints, then post again")
    data = found.read_bytes()
    if not _is_image_data(data):
        raise ValueError(f"the screenshot {raw} is empty or is not a picture. Save it again, then post again")
    target = Path(run_dir).absolute() / KEPT_SCREENSHOTS / (
        hashlib.sha256(data).hexdigest()[:16] + found.suffix.lower())
    if not target.is_file():
        target.parent.mkdir(parents=True, exist_ok=True)
        tmp = target.with_name(f".{target.name}.{secrets.token_hex(4)}.tmp")
        try:
            tmp.write_bytes(data)
            os.replace(tmp, target)
        finally:
            tmp.unlink(missing_ok=True)
    return str(target)


def keep_text_screenshots(run_dir, text, roots, *, strict=True):
    """Point each `Screenshot:` line in ``text`` at the run's own copy.

    With ``strict`` off, a line whose picture cannot be kept stays as written.
    """
    def keep(match):
        raw = _line_path(match)
        if not is_image_path(raw):
            return match.group(0)
        try:
            kept = keep_screenshot(run_dir, raw, roots)
        except (OSError, ValueError):
            if strict:
                raise
            return match.group(0)
        start, end = (at - match.start() for at in match.span(1))
        return match.group(0)[:start] + kept + match.group(0)[end:]

    return SCREENSHOT_LINE_RE.sub(keep, text) if isinstance(text, str) else text


def _line_path(match):
    return match.group(1).strip().strip("`\"'")


def extract_screenshots(text):
    """Parse `Screenshot: <path> | <caption>` lines from a board post."""
    if not isinstance(text, str) or "screenshot:" not in text.lower():
        return []
    found = []
    for match in SCREENSHOT_LINE_RE.finditer(text):
        raw_path = _line_path(match)
        if not is_image_path(raw_path):
            continue
        caption = (match.group(2) or "").strip()
        found.append({"path": raw_path, "caption": caption[:120]})
    return found


def media_frame_id(path_str):
    return hashlib.sha256(str(path_str).encode("utf-8", "replace")).hexdigest()[:16]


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


def name_list(handles):
    """`@a`, `@a and @b` or `@a, @b and @c`."""
    names = ["@" + handle for handle in handles if handle]
    return " and ".join(filter(None, (", ".join(names[:-1]), names[-1]))) if names else ""


def held_up_by(tasks, failed):
    """Handles of the tasks that cannot start because ``failed`` did."""
    if failed.get("state") != "failed":
        return []
    handles = unique_handles(tasks)
    return [handles[task["taskId"]] for task in tasks
            if task.get("state") == "waiting" and failed["taskId"] in (task.get("waitingForNeeds") or ())]


def _needs_blocker(handle, needs, handles):
    """Why a task that needs others has not started: in the order the
    coordinator planned, or stuck behind one that failed."""
    failed = [need for need in needs if need.get("state") in ("failed", "interrupted")]
    blocked_by = [handles[need["taskId"]] for need in failed or needs]
    reason = (f"@{handle} can't start because {name_list(blocked_by)} failed" if failed
              else f"@{handle} starts when {name_list(blocked_by)} {'is' if len(needs) == 1 else 'are'} done")
    return {"blockedBy": blocked_by, "files": [], "reason": reason, "stuck" if failed else "planned": True}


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


def _plan_path(run_dir):
    return Path(run_dir) / PLAN_FILE


def _lock_path(run_dir):
    return Path(run_dir) / LOCK_FILE


def _normalize_plan(raw):
    if not isinstance(raw, dict):
        return None
    goal_raw = raw.get("goal")
    goal = None
    if isinstance(goal_raw, dict):
        title = str(goal_raw.get("title") or "").strip()[:120]
        line = str(goal_raw.get("line") or "").strip()[:240]
        if title or line:
            goal = {"title": title, "line": line}
    elif isinstance(goal_raw, str) and goal_raw.strip():
        goal = {"title": goal_raw.strip()[:120], "line": ""}

    phase = str(raw.get("phase") or "").strip()[:48] or None
    threads_in = raw.get("threads")
    threads = []
    seen_ids = set()
    if isinstance(threads_in, list):
        for idx, item in enumerate(threads_in[:MAX_THREADS]):
            if not isinstance(item, dict):
                continue
            title = str(item.get("title") or "").strip()[:80]
            if not title:
                continue
            tid = normalize_thread_id(item.get("id") or title, fallback=f"t-{idx + 1}")
            base = tid
            n = 2
            while tid in seen_ids:
                tid = f"{base[:36]}-{n}"
                n += 1
            seen_ids.add(tid)
            owners = []
            for owner in item.get("owners") or item.get("tasks") or ():
                handle = normalize_handle(str(owner))
                if handle and handle not in owners:
                    owners.append(handle)
            task_ids = [
                str(t).strip()
                for t in (item.get("taskIds") or ())
                if isinstance(t, str) and t.strip()
            ]
            steps_done = item.get("stepsDone")
            steps_total = item.get("stepsTotal")
            if type(steps_done) is not int or steps_done < 0:
                steps_done = None
            if type(steps_total) is not int or steps_total <= 0:
                steps_total = None
            threads.append({
                "id": tid,
                "title": title,
                "goal": str(item.get("goal") or "").strip()[:160],
                "now": str(item.get("now") or "").strip()[:160],
                "owners": owners,
                "taskIds": task_ids,
                **({"stepsDone": steps_done} if steps_done is not None else {}),
                **({"stepsTotal": steps_total} if steps_total is not None else {}),
            })

    reel_frames = []
    reel_raw = raw.get("reel")
    if isinstance(reel_raw, dict) and isinstance(reel_raw.get("frames"), list):
        for frame in reel_raw["frames"][:MAX_REEL_FRAMES]:
            if not isinstance(frame, dict):
                continue
            fpath = str(frame.get("path") or "").strip()
            if not is_image_path(fpath):
                continue
            reel_frames.append({
                "path": fpath,
                "caption": str(frame.get("caption") or "").strip()[:120],
                "seq": frame.get("seq") if type(frame.get("seq")) is int else None,
            })

    if not goal and not threads and not phase and not reel_frames:
        return None
    result = {
        "schemaVersion": 1,
        "goal": goal,
        "phase": phase,
        "threads": threads,
        "updatedAt": raw.get("updatedAt") or _now(),
    }
    if reel_frames:
        result["reel"] = {"frames": reel_frames}
    return result


def read_plan(run_dir):
    """Return the persisted Swarm plan for a run, or None."""
    path = _plan_path(run_dir)
    if not path.is_file():
        return None
    lock = _lock_path(run_dir)
    lock.parent.mkdir(parents=True, exist_ok=True)
    with open(lock, "a+", encoding="utf-8") as lf:
        fcntl.flock(lf.fileno(), fcntl.LOCK_SH)
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return None
        finally:
            fcntl.flock(lf.fileno(), fcntl.LOCK_UN)
    return _normalize_plan(data)


def write_plan(run_dir, *, goal=None, threads=None, phase=None, reel=None):
    """Atomically save `<runDir>/swarm-plan.json`."""
    payload = {
        "schemaVersion": 1,
        "goal": goal,
        "phase": phase,
        "threads": list(threads or ()),
        "updatedAt": _now(),
    }
    if reel is not None:
        payload["reel"] = reel
    normalized = _normalize_plan(payload)
    if normalized is None:
        raise ValueError("swarm plan needs a goal or at least one outcome thread")
    path = _plan_path(run_dir)
    lock = _lock_path(run_dir)
    lock.parent.mkdir(parents=True, exist_ok=True)
    with open(lock, "a+", encoding="utf-8") as lf:
        fcntl.flock(lf.fileno(), fcntl.LOCK_EX)
        try:
            _write_unlocked(path, normalized)
        finally:
            fcntl.flock(lf.fileno(), fcntl.LOCK_UN)
    return normalized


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
    # Give older boards stable numbers in file order. Persist on the next write.
    posts = [post for post in posts if isinstance(post, dict)]
    last = 0
    for post in posts:
        seq = post.get("seq")
        if type(seq) is not int or seq <= last:
            post["seq"] = last + 1
        last = post["seq"]
    return {"schemaVersion": 1, "posts": posts}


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
    thread=None,
    screenshot=None,
    screenshot_caption=None,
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
    if isinstance(thread, str) and thread.strip():
        entry["thread"] = normalize_thread_id(thread)
    if is_image_path(screenshot):
        entry["screenshot"] = screenshot.strip()
        if isinstance(screenshot_caption, str) and screenshot_caption.strip():
            entry["screenshotCaption"] = screenshot_caption.strip()[:120]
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
            entry["seq"] = posts[-1]["seq"] + 1 if posts else 1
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


def _collect_reel_frames(posts, plan=None, *, run_id=None):
    seen = set()
    frames = []

    def add_frame(path_str, caption, seq=None, author=None, created_at=None):
        cleaned = str(path_str or "").strip()
        if not is_image_path(cleaned) or cleaned in seen:
            return
        seen.add(cleaned)
        fid = media_frame_id(cleaned)
        entry = {
            "id": fid,
            "path": cleaned,
            "caption": str(caption or "").strip()[:120] or Path(cleaned).name,
        }
        if seq is not None:
            entry["seq"] = seq
        if author:
            entry["author"] = author
        if created_at:
            entry["createdAt"] = created_at
        if run_id:
            entry["url"] = f"/api/runs/{run_id}/swarm/media/{fid}"
        frames.append(entry)

    for post in posts or ():
        if not isinstance(post, dict):
            continue
        seq = post.get("seq")
        author = post.get("author")
        created_at = post.get("createdAt")
        if is_image_path(post.get("screenshot")):
            add_frame(post["screenshot"], post.get("screenshotCaption"), seq=seq, author=author, created_at=created_at)
        for shot in extract_screenshots(post.get("text")):
            add_frame(shot["path"], shot["caption"], seq=seq, author=author, created_at=created_at)

    if isinstance(plan, dict) and isinstance(plan.get("reel"), dict):
        for frame in plan["reel"].get("frames") or ():
            if isinstance(frame, dict):
                add_frame(frame.get("path"), frame.get("caption"), seq=frame.get("seq"))

    return frames[-MAX_REEL_FRAMES:]


def resolve_reel_media(run_dir, frame_id, *, allowed_roots=(), posts=None, plan=None):
    """Resolve a reel frame id to a verified image path within ``allowed_roots``."""
    if not isinstance(frame_id, str) or not re.fullmatch(r"[0-9a-f]{16}", frame_id):
        return None
    all_posts = list(posts) if posts is not None else read_board(run_dir)
    active_plan = plan if plan is not None else read_plan(run_dir)
    target = next((f for f in _collect_reel_frames(all_posts, active_plan) if f["id"] == frame_id), None)
    if target is None:
        return None
    return locate_image(target["path"], [root for root in (run_dir, *allowed_roots) if root])


_THREAD_STATE_ORDER = {
    "failed": 0,
    "blocked": 1,
    "waiting": 2,
    "review": 3,
    "working": 4,
    "done": 5,
}
_ATTENTION_ORDER = {
    "stalled": 0,
    "failed": 1,
    "blocked": 2,
    "waiting": 3,
    "review": 4,
}


def build_overview(
    run_dir,
    members,
    posts,
    blockers,
    *,
    coordinator_meta=None,
    plan=None,
    stalled_after_seconds=STALL_SECONDS,
    now=None,
    native_attention=None,
):
    """Deterministically build the Swarm Overview tab payload."""
    meta = coordinator_meta if isinstance(coordinator_meta, dict) else {}
    run_id = meta.get("runId")
    workers = [m for m in (members or ()) if not m.get("isCoordinator")]
    by_handle = {m["handle"]: m for m in workers if m.get("handle")}
    by_task = {m["taskId"]: m for m in workers if m.get("taskId")}
    active_plan = _normalize_plan(plan) if plan is not None else read_plan(run_dir)
    has_plan = bool(active_plan and (active_plan.get("goal") or active_plan.get("threads")))

    blocker_by_handle = {b.get("handle"): b for b in (blockers or ()) if isinstance(b, dict) and b.get("handle")}

    # Index posts by handle and thread for live status & post counts.
    posts_by_handle = {}
    posts_by_thread = {}
    for post in posts or ():
        if not isinstance(post, dict):
            continue
        author = post.get("author")
        if author:
            posts_by_handle.setdefault(author, []).append(post)
        for mentioned in post.get("mentions") or ():
            posts_by_handle.setdefault(mentioned, []).append(post)
        if post.get("thread"):
            posts_by_thread.setdefault(post["thread"], []).append(post)

    raw_threads = list((active_plan or {}).get("threads") or ())
    if not raw_threads and workers:
        # Auto-group by explicit task thread or worker role/title when no plan exists.
        grouped = {}
        for w in workers:
            role = w.get("role") or "general"
            key = normalize_thread_id(w.get("thread") or role, fallback="work")
            entry = grouped.setdefault(key, {
                "id": key,
                "title": w.get("title") or role.replace("-", " ").title(),
                "goal": "",
                "now": "",
                "owners": [],
                "taskIds": [],
            })
            if len(entry["owners"]) >= 1:
                entry["title"] = role.replace("-", " ").title()
            if w["handle"] not in entry["owners"]:
                entry["owners"].append(w["handle"])
            if w.get("taskId") and w["taskId"] not in entry["taskIds"]:
                entry["taskIds"].append(w["taskId"])
        raw_threads = list(grouped.values())[:MAX_THREADS]

    threads = []
    for item in raw_threads:
        owners = list(item.get("owners") or ())
        matched = []
        seen_handles = set()
        for tid in item.get("taskIds") or ():
            w = by_task.get(tid)
            if w and w["handle"] not in seen_handles:
                matched.append(w)
                seen_handles.add(w["handle"])
        for handle in owners:
            w = by_handle.get(handle)
            if w and w["handle"] not in seen_handles:
                matched.append(w)
                seen_handles.add(w["handle"])
        for w in matched:
            if w["handle"] not in owners:
                owners.append(w["handle"])

        thread_posts = list(posts_by_thread.get(item["id"]) or ())
        seen_post_ids = {p.get("id") for p in thread_posts}
        for handle in owners:
            for p in posts_by_handle.get(handle) or ():
                if p.get("id") not in seen_post_ids:
                    thread_posts.append(p)
                    seen_post_ids.add(p.get("id"))
        thread_posts.sort(key=lambda p: p.get("seq") or 0)

        states = [w.get("state") for w in matched]
        has_blocker = any(h in blocker_by_handle for h in owners) or any(
            p.get("kind") == "blocker" for p in thread_posts[-2:]
        )
        has_review = any(
            w.get("role") == "review" and w.get("state") == "working" for w in matched
        ) or any(p.get("kind") == "handoff" for p in thread_posts[-1:])

        if any(s == "failed" for s in states):
            state = "failed"
        elif has_blocker:
            state = "blocked"
        elif states and all(s == "done" for s in states):
            state = "done"
        elif any(s == "waiting" for s in states) and not any(s == "working" for s in states):
            state = "waiting"
        elif has_review:
            state = "review"
        elif any(s == "working" for s in states):
            state = "working"
        else:
            state = "waiting"

        steps_total = item.get("stepsTotal")
        steps_done = item.get("stepsDone")
        if steps_total is None and matched:
            steps_total = len(matched)
            steps_done = sum(1 for w in matched if w.get("state") == "done")
        elif steps_total is not None and steps_done is None:
            steps_done = 0

        now_text = item.get("now") or ""
        if not now_text:
            for h in owners:
                if h in blocker_by_handle:
                    now_text = blocker_by_handle[h].get("reason") or ""
                    break
        if not now_text and thread_posts:
            now_text = fit_text(thread_posts[-1].get("text") or "", 130)
        if not now_text and matched:
            now_text = fit_text(matched[0].get("task") or matched[0].get("title") or "", 130)

        threads.append({
            "id": item["id"],
            "title": item["title"],
            "goal": item.get("goal") or "",
            "now": now_text,
            "state": state,
            "owners": owners,
            "postCount": len(thread_posts),
            **({"latestSeq": thread_posts[-1].get("seq")} if thread_posts and thread_posts[-1].get("seq") else {}),
            **({"stepsDone": steps_done, "stepsTotal": steps_total} if steps_total is not None else {}),
        })

    threads.sort(key=lambda t: (_THREAD_STATE_ORDER.get(t["state"], 9), t["title"].lower()))

    # Ranked Needs Attention items.
    attention = []
    seen_att = set()

    def add_attention(aid, kind, severity, title, detail="", *, handle=None, seq=None, can_nudge=False):
        if aid in seen_att:
            return
        seen_att.add(aid)
        entry = {
            "id": aid,
            "kind": kind,
            "severity": severity,
            "title": str(title).strip()[:120],
            "detail": str(detail or "").strip()[:200],
        }
        if handle:
            entry["handle"] = handle
        if seq is not None:
            entry["seq"] = seq
        if can_nudge:
            entry["canNudge"] = True
        attention.append(entry)

    # Server-side stall detection: workers exist, none actively working, run still active,
    # and the latest activity is older than stalled_after_seconds.
    now_ts = float(now) if now is not None else datetime.now(timezone.utc).timestamp()
    run_status = meta.get("status") or ""
    run_phase = meta.get("phase") or ""
    run_open = run_status not in TERMINAL_RUN_STATUSES and run_phase not in ("done", "ship-review") and not meta.get("outcome")
    any_working = any(w.get("state") == "working" for w in workers)
    all_done = bool(workers) and all(w.get("state") == "done" for w in workers)
    timestamps = []
    for w in workers:
        ts = _parse_iso(w.get("updatedAt") or w.get("startedAt"))
        if ts is not None:
            timestamps.append(ts)
    for post in (posts or ())[-5:]:
        ts = _parse_iso(post.get("createdAt"))
        if ts is not None:
            timestamps.append(ts)
    last_activity = max(timestamps) if timestamps else None
    stalled = False
    if (
        workers
        and run_open
        and not any_working
        and last_activity is not None
        and stalled_after_seconds is not None
        and (now_ts - last_activity) >= stalled_after_seconds
    ):
        stalled = True
        mins = max(1, int((now_ts - last_activity) // 60))
        detail = (
            f"All workers finished {mins}m ago and the coordinator has not followed up."
            if all_done
            else f"No worker has moved for {mins}m."
        )
        add_attention(
            "att-stalled",
            "stalled",
            "high",
            "Swarm appears stalled",
            detail,
            handle="coordinator",
            seq=(posts[-1].get("seq") if posts else None),
            can_nudge=True,
        )

    for w in workers:
        if w.get("state") == "failed" and w.get("rawState") not in ("cancelled", "interrupted"):
            wposts = posts_by_handle.get(w["handle"]) or []
            add_attention(
                f"att-fail-{w['handle']}",
                "failed",
                "high",
                f"@{w['handle']} failed",
                w.get("error") or w.get("title") or "Worker exited with an error",
                handle=w["handle"],
                seq=(wposts[-1].get("seq") if wposts else None),
            )

    for b in blockers or ():
        if not isinstance(b, dict) or not b.get("handle"):
            continue
        handle = b["handle"]
        wposts = posts_by_handle.get(handle) or []
        add_attention(
            f"att-wait-{handle}",
            "waiting",
            "med",
            b.get("reason") or f"@{handle} is waiting",
            "",
            handle=handle,
            seq=(wposts[-1].get("seq") if wposts else None),
        )

    for post in reversed((posts or ())[-12:]):
        if post.get("kind") == "blocker":
            add_attention(
                f"att-post-{post.get('seq') or post.get('id')}",
                "blocked",
                "high",
                fit_text(post.get("text") or "", 110),
                "",
                handle=post.get("author"),
                seq=post.get("seq"),
            )
            break

    for post in reversed((posts or ())[-8:]):
        if post.get("kind") == "handoff" or (post.get("author") == "review" and post.get("kind") == "message"):
            add_attention(
                f"att-review-{post.get('seq') or post.get('id')}",
                "review",
                "low",
                fit_text(post.get("text") or "", 110),
                "",
                handle=post.get("author"),
                seq=post.get("seq"),
            )
            break

    for item in native_attention or ():
        if not isinstance(item, dict) or not item.get("title"):
            continue
        kind_raw = str(item.get("kind") or "review").lower()
        kind = "blocked" if kind_raw in ("decision", "stuck") else (
            "failed" if kind_raw in ("failure", "error", "quota") else "review"
        )
        seq = None
        for ref in item.get("refs") or ():
            if isinstance(ref, dict) and type(ref.get("seq")) is int:
                seq = ref["seq"]
                break
        add_attention(
            f"att-native-{item.get('id') or len(attention)}",
            kind,
            str(item.get("severity") or "med").lower(),
            item.get("short", {}).get("title") if isinstance(item.get("short"), dict) and item["short"].get("title") else item["title"],
            item.get("short", {}).get("line") if isinstance(item.get("short"), dict) and item["short"].get("line") else item.get("why") or "",
            seq=seq,
        )

    attention.sort(key=lambda a: (_ATTENTION_ORDER.get(a["kind"], 9), a["id"]))
    attention = attention[:5]

    goal = (active_plan or {}).get("goal")
    if not goal:
        title = str(meta.get("title") or "").strip() or "Swarm run"
        working_n = sum(1 for w in workers if w.get("state") == "working")
        done_n = sum(1 for w in workers if w.get("state") == "done")
        if stalled:
            line = "Swarm is quiet with unfinished work."
        elif workers and done_n == len(workers):
            line = f"All {done_n} worker{'s' if done_n != 1 else ''} finished."
        elif workers:
            line = f"{done_n} of {len(workers)} done; {working_n} active."
        else:
            line = "Waiting for the coordinator to assign workers."
        goal = {"title": title, "line": line}

    phase = (active_plan or {}).get("phase")
    if not phase:
        if stalled:
            phase = "Stalled"
        elif any(t["state"] == "review" for t in threads):
            phase = "Verification"
        elif any(t["state"] == "working" for t in threads):
            phase = "In progress"
        elif threads and all(t["state"] == "done" for t in threads):
            phase = "Complete"
        else:
            phase = "Active"

    reel_frames = _collect_reel_frames(posts, active_plan, run_id=run_id)
    return {
        "hasPlan": has_plan,
        "goal": goal,
        "phase": phase,
        "stalled": stalled,
        "threads": threads,
        "attention": attention,
        "reel": {"frames": reel_frames},
    }


def build_snapshot(run_dir, tasks, *, coordinator_meta=None, profile_name=None, now=None):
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
    by_id = {row.get("taskId"): row for row in rows}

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
        needs = [by_id[need] for need in row.get("waitingForNeeds") or () if need in by_id]
        if needs:
            blocked_by = [handles[need["taskId"]] for need in needs]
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
            **({"thread": normalize_thread_id(request["thread"])} if isinstance(request.get("thread"), str) and request["thread"].strip() else {}),
        }
        members.append(member)
        if bucket == "waiting" and needs:
            blockers.append({"handle": handle, "taskId": task_id, **_needs_blocker(handle, needs, handles)})
        elif bucket == "waiting" and (blocked_by or waiting_on_files):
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

    # A task waiting in the order the coordinator set needs nobody's attention.
    held_up = [blocker for blocker in blockers if not blocker.get("planned")]
    latest = ""
    if held_up:
        latest = held_up[0]["reason"]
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

    overview = build_overview(
        run_dir,
        members,
        posts,
        held_up,
        coordinator_meta=meta,
        now=now,
    )
    return {
        "profile": profile_name or "Automatic",
        "progress": counts,
        "members": members,
        "posts": posts,
        "blockers": blockers,
        "handoffs": handoffs,
        "latest": latest,
        "overview": overview,
    }
