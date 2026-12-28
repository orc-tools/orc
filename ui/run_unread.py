"""Remember which requests for user action have already been seen."""
import hashlib
import json
import os
import tempfile
import threading
from datetime import datetime

_LOCK = threading.Lock()
# Another server on the same run store may write the file, so it is read again
# whenever its mtime moves.
_HELD = {"path": None, "stamp": None, "runs": {}}


def _stamp(path):
    try:
        return os.stat(path).st_mtime_ns
    except OSError:
        return None


def _load(path):
    stamp = _stamp(path)
    if _HELD["path"] == path and _HELD["stamp"] == stamp:
        return _HELD["runs"]
    runs = {}
    try:
        with open(path) as handle:
            data = json.load(handle)
        if isinstance(data, dict):
            runs = {run_id: value for run_id, value in data.items()
                    if isinstance(run_id, str) and (isinstance(value, dict)
                        or value in ("working", "unread", "gate-working"))}
    except (OSError, ValueError):
        pass
    _HELD.update(path=path, stamp=stamp, runs=runs)
    return runs


def _save(path, runs):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    handle, temp = tempfile.mkstemp(dir=os.path.dirname(path), prefix=".unread-")
    try:
        with os.fdopen(handle, "w") as out:
            json.dump(runs, out, sort_keys=True)
        os.replace(temp, path)
    except OSError:
        try:
            os.unlink(temp)
        except OSError:
            pass
        raise
    _HELD.update(path=path, stamp=_stamp(path), runs=runs)


def _key(kind, *identity):
    data = json.dumps(identity, sort_keys=True, separators=(",", ":")).encode()
    return kind + ":" + hashlib.sha256(data).hexdigest()[:24]


FINISHED = ("complete", "merged", "merged-to-parent")
RESULT = "result:"
# Kept in a working run's marks, never shown: a result that appears after it
# came back while Orc watched, where one already there was settled before.
WORKING = "working"


def working(meta, status):
    return status in ("running", "merging", "merging-to-parent") or meta.get("sessionActivity") == "running"


def result(meta, status):
    """The finished run's latest result: what it came back with, keyed on the
    user's last turn so a reply to a follow-up is a new result."""
    if status not in FINISHED or meta.get("route") == "orchestration-worker":
        return None
    turn = meta.get("headlessTurn") or {}
    return _key("result", turn.get("userTurn", turn.get("turn")))


def _asked_after_merge(meta):
    """The user's last turn started after the run merged: a follow-up."""
    started = (meta.get("headlessTurn") or {}).get("userTurnAt")
    try:
        merged = datetime.fromisoformat(str(meta.get("mergedAt")).replace("Z", "+00:00")).timestamp()
    except ValueError:
        return False
    return isinstance(started, (int, float)) and started > merged


def actions(meta, status):
    """Yield stable identities for outstanding actions and whether each is visible."""
    if status == "cancelled":
        return
    active = status in ("running", "escalated", "awaiting-gate")
    pending = meta.get("pendingQuestion") or {}
    questions = pending.get("questions", []) if isinstance(pending, dict) else []
    for question in questions:
        if isinstance(question, dict) and question.get("replyState") != "sending":
            yield _key("question", question.get("version") or question), True
    for request in meta.get("secretRequestIds", []):
        yield _key("secret", request), True
    if active and meta.get("waitingOnYou") and not (questions or meta.get("secretRequestIds")):
        yield "reply", True
    idle = meta.get("sessionActivity") != "running"
    if status == "awaiting-gate" and not meta.get("mergeQueued"):
        planning = meta.get("planning") or {}
        progress = meta.get("planProgress") or {}
        identity = (meta.get("phase"), planning.get("round"), planning.get("state"), meta.get("feedbackRevision"))
        if "addedWork" in progress:
            identity += (progress["steps"],)
            idle = idle and progress["addedWork"] and not meta.get("planRevising")
        yield _key("gate", *identity), idle
    elif status == "escalated" and not (meta.get("mergeConflict") or {}).get("resolutionPending"):
        yield _key("escalation", meta.get("escalation"), meta.get("shipHold"),
                   (meta.get("mergeConflict") or {}).get("detail")), idle
    elif status == "running" and not meta.get("mergeQueued"):
        turn = meta.get("headlessTurn") or {}
        # A turn the user stopped by pausing the run is no surprise.
        stopped = turn.get("outcome") == "interrupted" and (
            meta.get("runPause") or (meta.get("focusQueue") or {}).get("paused"))
        stalled = meta.get("stalledRun")
        # A turn that stopped on a usage limit Orc will continue asks nothing
        # of the user yet; it counts once Orc has continued it or turned that off.
        waiting = (isinstance(stalled, dict) and stalled.get("kind") == "limit_reached"
                   and stalled.get("autoSafe") and not stalled.get("autoAttempted"))
        if turn.get("outcome") in ("failed", "interrupted", "unknown") and idle and not stopped and not waiting:
            yield _key("turn", turn.get("turn"), turn["outcome"]), True
        if isinstance(stalled, dict) and idle and not stalled.get("recovering") and not waiting:
            yield _key("stalled", stalled.get("turn"), stalled.get("kind")), True
    if (meta.get("prReview") or {}).get("attention"):
        yield "pr-update", idle
    deploy = meta.get("deploy") or {}
    if status == "merged" and deploy.get("state") == "failed" and not deploy.get("dismissedAt"):
        yield _key("deploy", deploy.get("finishedAt")), idle
    if status in FINISHED and meta.get("manualSteps"):
        yield "manual-steps", idle
    latest = result(meta, status)
    if latest:
        yield latest, idle


def _project(row, previous, status, *, observing):
    meta = row["meta"]
    meta.pop("unread", None)
    meta.pop("unreadVersion", None)
    meta.pop("attentionVersion", None)
    outstanding = dict(actions(meta, status))
    # A reminder belongs to the request the user saw. Reading it clears
    # unreadVersion, but does not change the request. Steps have their own ids.
    asks = sorted(key for key, visible in outstanding.items()
                  if visible and key != "manual-steps" and not key.startswith(RESULT))
    external = meta.get("externalRun") or {}
    origin = meta.get("mergeOriginSync") or {}
    if (asks or external.get("status") == "needs-you" or origin.get("state") == "origin-sync-stopped"
            or meta.get("route") == "local-review" and status == "running"):
        turn = meta.get("headlessTurn") or {}
        pr = meta.get("prReview") or {}
        meta["attentionVersion"] = _key(
            "ask", row["id"], status, meta.get("phase"), asks, turn.get("turn"),
            meta.get("sessionIdleAt") if not turn and ("reply" in asks or not asks) else None,
            meta.get("gateDigest"), (meta.get("review") or {}).get("resultDigest"),
            external.get("generation"), origin.get("detail"), pr.get("attentionAt"),
            [item.get("id") for item in pr.get("waiting") or ()], (meta.get("prFeedback") or {}).get("round"))
    # Older stores kept a single mark per run. Carry it forward only for an
    # outstanding action. A first scan of an already waiting run stays quiet.
    old = previous if isinstance(previous, dict) else {}
    new_unread = previous is not None and previous != "gate-working"
    marks = {}
    busy = working(meta, status)
    for key, visible in outstanding.items():
        unseen = new_unread or (previous is None and not visible)
        if key.startswith(RESULT):
            # A result counts once it came back while Orc watched: the run
            # was working, or it is the reply to a follow-up on a run that had
            # already finished. Merging is something you did, so a merged
            # run's first result stays read, as does one an older Orc settled.
            earlier = any(name.startswith(RESULT) for name in old)
            unseen = earlier or (busy or WORKING in old if status == "complete" else _asked_after_merge(meta))
        marks[key] = old.get(key, unseen if observing else previous in ("working", "unread"))
    if busy and observing:
        marks[WORKING] = False
    paused = meta.get("runPause") or (meta.get("focusQueue") or {}).get("paused")
    visible = sorted(key for key, show in outstanding.items() if not paused and show and marks[key])
    if visible:
        meta["unread"] = True
        meta["unreadVersion"] = ",".join(visible)
    return marks


def marks(path):
    """Every run's marks, by id. A change replaces the mapping, never edits it."""
    with _LOCK:
        return _load(path)


def working_ids(held):
    """The runs in ``marks()`` last seen working, or marked by an older Orc."""
    return {run_id for run_id, seen in held.items()
            if not isinstance(seen, dict) or WORKING in seen}


def observe(path, rows, raw_metas=None, *, frozen=()):
    """Write each row's unread state and return every run's marks after it."""
    with _LOCK:
        held = _load(path)
        # A frozen row keeps its read result so even a whole follow-up
        # between scans can be compared with the last turn we saw.
        runs = {key: marks for key, marks in held.items() if key in frozen}
        for row in rows:
            run_id = row["id"]
            meta = row["meta"]
            previous = held.get(run_id)
            # The sidebar calls a gate "running" while its agent writes.
            # Its durable status tells us whether the same gate is still open.
            status = (raw_metas or {}).get(run_id, {}).get("status", meta.get("status"))
            if (previous is None
                    and status not in ("running", "awaiting-gate", "escalated")
                    and meta.get("sessionActivity") != "running"
                    and "unread" not in meta
                    and "unreadVersion" not in meta):
                if status == "cancelled":
                    continue
                if (not meta.get("headlessTurn")
                        and not meta.get("pendingQuestion")
                        and not meta.get("secretRequestIds")
                        and not meta.get("prReview")
                        and not meta.get("manualSteps")
                        and not (status == "merged" and meta.get("deploy"))):
                    continue
            marks = _project(row, previous, status, observing=True)
            if status in FINISHED and not working(meta, status) and not any(marks.values()):
                if meta.get("headlessTurn") and any(key.startswith(RESULT) for key in marks):
                    runs[run_id] = marks
                continue
            if marks or status in ("running", "awaiting-gate", "escalated") or meta.get("sessionActivity") == "running":
                runs[run_id] = marks
        if runs != held:
            try:
                _save(path, runs)
            except OSError:
                _HELD.update(path=path, runs=runs)
        return _HELD["runs"]


def apply(path, rows):
    """Project persisted marks onto boot rows without changing the store."""
    with _LOCK:
        held = _load(path)
        for row in rows:
            _project(row, held.get(row["id"]), row["meta"].get("status"), observing=False)


def mark_read(path, run_id, version=None):
    """Acknowledge only the requests the reader saw."""
    with _LOCK:
        held = _load(path)
        marks = held.get(run_id)
        if not isinstance(marks, dict):
            if marks not in ("working", "unread"):
                return False
            if not version and marks == "working":
                return False
            changed = dict.fromkeys(version.split(","), False) if version else "gate-working"
        else:
            unread = sorted(key for key, value in marks.items() if value)
            if not unread:
                return False
            seen = set(version.split(",")) if version else set(unread)
            if not seen.intersection(unread):
                return False
            changed = {key: value and key not in seen for key, value in marks.items()}
        _save(path, {**held, run_id: changed})
        return True
