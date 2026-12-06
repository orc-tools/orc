"""Remember which requests for user action have already been seen."""
import hashlib
import json
import os
import tempfile
import threading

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


def _actions(meta, status):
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
        yield _key("gate", meta.get("phase"), planning.get("round"), planning.get("state"),
                   meta.get("feedbackRevision")), idle
    elif status == "escalated" and not (meta.get("mergeConflict") or {}).get("resolutionPending"):
        yield _key("escalation", meta.get("escalation"), meta.get("shipHold"),
                   (meta.get("mergeConflict") or {}).get("detail")), idle
    elif status == "running" and not meta.get("mergeQueued"):
        turn = meta.get("headlessTurn") or {}
        if turn.get("outcome") == "failed" and idle:
            yield _key("turn", turn.get("turn"), turn["outcome"]), True
    if (meta.get("prReview") or {}).get("attention"):
        yield "pr-update", idle
    deploy = meta.get("deploy") or {}
    if status == "merged" and deploy.get("state") == "failed" and not deploy.get("dismissedAt"):
        yield _key("deploy", deploy.get("finishedAt")), idle
    if status in ("complete", "merged", "merged-to-parent") and meta.get("manualSteps"):
        yield "manual-steps", idle


def _project(row, previous, status, *, observing):
    meta = row["meta"]
    meta.pop("unread", None)
    meta.pop("unreadVersion", None)
    actions = dict(_actions(meta, status))
    # Older stores kept a single mark per run. Carry it forward only for an
    # outstanding action. A first scan of an already waiting run stays quiet.
    old = previous if isinstance(previous, dict) else {}
    new_unread = previous is not None and previous != "gate-working"
    marks = {}
    for key, visible in actions.items():
        unseen = new_unread or (previous is None and not visible)
        marks[key] = old.get(key, unseen if observing else previous in ("working", "unread"))
    paused = meta.get("runPause") or (meta.get("focusQueue") or {}).get("paused")
    visible = sorted(key for key, show in actions.items() if not paused and show and marks[key])
    if visible:
        meta["unread"] = True
        meta["unreadVersion"] = ",".join(visible)
    return marks


def tracked_ids(path):
    """Run IDs currently holding unread/action state in ``path``."""
    with _LOCK:
        return frozenset(_load(path).keys())


def observe(path, rows, raw_metas=None):
    with _LOCK:
        held = _load(path)
        runs = {}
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
                if (not meta.get("pendingQuestion")
                        and not meta.get("secretRequestIds")
                        and not meta.get("prReview")
                        and not meta.get("manualSteps")
                        and not (status == "merged" and meta.get("deploy"))):
                    continue
            marks = _project(row, previous, status, observing=True)
            if marks or status in ("running", "awaiting-gate", "escalated") or meta.get("sessionActivity") == "running":
                runs[run_id] = marks
        if runs != held:
            try:
                _save(path, runs)
            except OSError:
                _HELD.update(path=path, runs=runs)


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
