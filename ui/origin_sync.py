"""The default branch and origin both moved and their changes conflict.

Every queued merge catches local main up with origin first, so while that
conflict stands no merge in the repository can land. It is not a run's
conflict and it never clears by waiting: it is a repository blocker. One
record per repository holds it, beside the merge queue it blocks:

    {repo, branch, localHead, originHead, files, detectedAt,
     owner, sentAt, claim, releasedAt, reason}

`owner` is the run whose merge or push found the conflict. Orc hands that run's
session the fix (`orc-merge-main <owner> --claim-origin-sync`, then
`--land-origin-sync`). Queued merges wait on the record instead of retrying, and
the record goes once local main contains the origin head it recorded.
"""

from __future__ import annotations

from datetime import datetime, timezone
import hashlib
import os
from pathlib import Path
import subprocess
import time

from merge_queue import ProtocolError, now, queue_path, read_json, repository_path, write_json

# A sent fix whose session has gone quiet this long without landing has stopped.
STOPPED_SECONDS = 15 * 60
# A send that failed (no live session yet) tries again after this long.
RESEND_SECONDS = 5 * 60
# Queue errors this blocker owns: cleared at once when the record goes, so the
# waiting merges start without sitting out their retry cooldown.
ERROR_MARK = "have both moved and conflict in"

ORIGIN_FETCH_COALESCE_SECONDS = 30.0
MAX_BATCH_PUSH_RUNS = 10
MAX_BATCH_PUSH_AGE_SECONDS = 60.0


def record_path(runs, repository):
    digest = hashlib.sha256(str(repository_path(repository)).encode()).hexdigest()[:16]
    return Path(runs) / (".origin-sync-%s.json" % digest)


def read(runs, repository):
    path = record_path(runs, repository)
    if not path.exists():
        return None
    try:
        record = read_json(path)
    except ProtocolError:
        return None
    return record if isinstance(record.get("originHead"), str) else None


def read_for_queue(queue_file):
    """The record beside one `.merge-queue-<digest>.json`, or None."""
    name = os.path.basename(str(queue_file))
    if not name.startswith(".merge-queue-"):
        return None
    path = Path(queue_file).parent / (".origin-sync-" + name[len(".merge-queue-"):])
    try:
        record = read_json(path) if path.exists() else None
    except ProtocolError:
        return None
    return record if record and isinstance(record.get("originHead"), str) else None


def note(runs, repository, *, branch, local_head, origin_head, files, run_id):
    """Record the conflict, or refresh the heads of the one already recorded.

    The first run to find it owns it; a later finder only updates what the
    conflict is now. A record a fix gave up on stays given up: the person has
    to say retry, or the next send would repeat what just failed."""
    path = record_path(runs, repository)
    record = read(runs, repository) or {}
    fresh = not record
    record.update({
        "schemaVersion": 1,
        "repo": str(repository_path(repository)),
        "branch": branch,
        "localHead": local_head,
        "originHead": origin_head,
        "files": list(files or [])[:20],
    })
    if fresh:
        record.update({"detectedAt": now(), "owner": run_id})
    record.setdefault("owner", run_id)
    write_json(path, record)
    return record


def update(runs, repository, **fields):
    record = read(runs, repository)
    if record is None:
        raise ProtocolError("no conflict with origin is recorded for this repository")
    for key, value in fields.items():
        if value is None:
            record.pop(key, None)
        else:
            record[key] = value
    write_json(record_path(runs, repository), record)
    return record


def clear(runs, repository):
    try:
        os.unlink(record_path(runs, repository))
    except FileNotFoundError:
        pass
    clear_queue_errors(runs, repository)


def clear_queue_errors(runs, repository):
    """Drop the queue's waiting errors this conflict caused, so its merges go now."""
    path = queue_path(runs, repository)
    try:
        data = read_json(path)
    except ProtocolError:
        return
    changed = False
    for entry in data.get("entries") or []:
        if isinstance(entry, dict) and ERROR_MARK in str(entry.get("dispatchError") or ""):
            entry.pop("dispatchError", None)
            entry.pop("dispatchErrorAt", None)
            changed = True
    if changed:
        write_json(path, data)


def resolved(record):
    """True once local main contains the origin head the conflict was about."""
    repo, branch = record.get("repo"), record.get("branch")
    if not isinstance(repo, str) or not isinstance(branch, str) or not os.path.isdir(repo):
        return True
    try:
        result = subprocess.run(
            ["git", "-C", repo, "merge-base", "--is-ancestor",
             record["originHead"], "refs/heads/%s" % branch],
            capture_output=True, text=True, timeout=20)
    except (OSError, subprocess.TimeoutExpired):
        return False
    # 1 is "not an ancestor"; anything else (a vanished commit) cannot block forever.
    return result.returncode != 1


def _age(stamp):
    if not isinstance(stamp, str):
        return None
    try:
        when = datetime.fromisoformat(stamp.replace("Z", "+00:00"))
    except ValueError:
        return None
    return (datetime.now(timezone.utc) - when).total_seconds()


def state(record, *, session_working=False):
    """What the record is doing: 'stopped' (needs a person), 'resolving', or
    'send' (the fix is owed to the owner's session now)."""
    if record.get("releasedAt"):
        return "stopped"
    claim = record.get("claim") if isinstance(record.get("claim"), dict) else {}
    if claim or record.get("sentAt"):
        if session_working:
            return "resolving"
        ages = [age for age in (_age(claim.get("at")), _age(record.get("sentAt")))
                if age is not None]
        return "stopped" if ages and min(ages) >= STOPPED_SECONDS else "resolving"
    failed = _age(record.get("sendFailedAt"))
    if failed is not None and failed < RESEND_SECONDS:
        return "resolving"
    return "send"


def describe_files(record):
    files = [f for f in record.get("files") or [] if isinstance(f, str)]
    if not files:
        return "the same files"
    shown = ", ".join(files[:3])
    return shown + (" and %d more" % (len(files) - 3) if len(files) > 3 else "")


def blocked_error(record):
    """The queue's dispatch error for a merge that met a recorded conflict.
    It carries ERROR_MARK so the error clears the moment the record does."""
    branch = record.get("branch") or "main"
    return ("%s and origin/%s have both moved and conflict in %s. Nothing was merged. "
            "%s is merging origin/%s into %s; this merge starts again once that lands."
            % (branch, branch, describe_files(record), record.get("owner") or "A run",
               branch, branch))


def waiting_detail(record, owner_title=None, stopped=False):
    branch = record.get("branch") or "main"
    files = describe_files(record)
    if stopped:
        reason = record.get("reason")
        return ("%s and origin/%s conflict in %s, and the fix stopped%s. Retry now hands "
                "it back, or merge origin/%s into %s by hand and push."
                % (branch, branch, files, ": %s" % reason.rstrip(".") if reason else "",
                   branch, branch))
    who = owner_title or record.get("owner") or "a run"
    return ("Waiting for %s to merge origin/%s into %s (conflict in %s). "
            "This merge starts once that lands." % (who, branch, branch, files))


def _env_float(name, default):
    raw = os.environ.get(name, "").strip()
    if not raw:
        return default
    try:
        return float(raw)
    except ValueError:
        return default


def _env_int(name, default):
    raw = os.environ.get(name, "").strip()
    if not raw:
        return default
    try:
        return int(raw)
    except ValueError:
        return default


def fetch_coalesce_seconds():
    return _env_float("ORC_ORIGIN_FETCH_COALESCE_SECONDS", ORIGIN_FETCH_COALESCE_SECONDS)


def max_batch_push_runs():
    return _env_int("ORC_MERGE_PUSH_BATCH_MAX", MAX_BATCH_PUSH_RUNS)


def max_batch_push_age_seconds():
    return _env_float("ORC_MERGE_PUSH_BATCH_MAX_AGE", MAX_BATCH_PUSH_AGE_SECONDS)


def batch_path(runs, repository):
    digest = hashlib.sha256(str(repository_path(repository)).encode()).hexdigest()[:16]
    return Path(runs) / (".origin-batch-%s.json" % digest)


def _empty_batch(repository):
    return {
        "schemaVersion": 1,
        "repo": str(repository_path(repository)),
        "fetches": {},
        "pendingPushes": {},
    }


def read_batch(runs, repository):
    path = batch_path(runs, repository)
    if not path.exists():
        return _empty_batch(repository)
    try:
        data = read_json(path)
    except ProtocolError:
        return _empty_batch(repository)
    if (data.get("schemaVersion") != 1
            or not isinstance(data.get("fetches"), dict)
            or not isinstance(data.get("pendingPushes"), dict)):
        return _empty_batch(repository)
    return data


def _save_batch(runs, repository, data):
    path = batch_path(runs, repository)
    if not data.get("fetches") and not data.get("pendingPushes"):
        try:
            os.unlink(path)
        except FileNotFoundError:
            pass
        return
    write_json(path, data)


def record_fetch(runs, repository, branch, remote_head=None, *, now_ts=None):
    data = read_batch(runs, repository)
    ts = float(time.time() if now_ts is None else now_ts)
    entry = {"fetchedAt": ts}
    if isinstance(remote_head, str) and remote_head:
        entry["remoteHead"] = remote_head
    data["fetches"][branch] = entry
    _save_batch(runs, repository, data)
    return entry


def fetch_is_fresh(runs, repository, branch, *, window=None, now_ts=None):
    ttl = fetch_coalesce_seconds() if window is None else float(window)
    if ttl <= 0:
        return False
    entry = read_batch(runs, repository)["fetches"].get(branch)
    if not isinstance(entry, dict):
        return False
    fetched_at = entry.get("fetchedAt")
    if isinstance(fetched_at, bool) or not isinstance(fetched_at, (int, float)):
        return False
    current = float(time.time() if now_ts is None else now_ts)
    age = current - float(fetched_at)
    return 0 <= age < ttl


def add_pending_push(runs, repository, branch, item, *, old_head=None, now_ts=None):
    data = read_batch(runs, repository)
    ts = float(time.time() if now_ts is None else now_ts)
    bucket = data["pendingPushes"].get(branch)
    if not isinstance(bucket, dict) or not isinstance(bucket.get("runs"), list):
        bucket = {"oldHead": old_head, "firstAt": ts, "runs": []}
        data["pendingPushes"][branch] = bucket
    if not bucket.get("oldHead") and old_head:
        bucket["oldHead"] = old_head
    if bucket.get("firstAt") is None:
        bucket["firstAt"] = ts
    run_id = item.get("runId")
    runs_list = [existing for existing in bucket["runs"]
                 if isinstance(existing, dict) and existing.get("runId") != run_id]
    runs_list.append(dict(item))
    bucket["runs"] = runs_list
    _save_batch(runs, repository, data)
    return bucket


def pending_push_for_branch(runs, repository, branch):
    bucket = read_batch(runs, repository)["pendingPushes"].get(branch)
    if not isinstance(bucket, dict):
        return None
    runs_list = [item for item in bucket.get("runs") or [] if isinstance(item, dict) and item.get("runId")]
    if not runs_list:
        return None
    return {
        "branch": branch,
        "oldHead": bucket.get("oldHead"),
        "firstAt": bucket.get("firstAt"),
        "runs": runs_list,
    }


def all_pending_pushes(runs, repository):
    data = read_batch(runs, repository)
    batches = []
    for branch in sorted(data["pendingPushes"]):
        bucket = data["pendingPushes"][branch]
        if not isinstance(bucket, dict):
            continue
        runs_list = [item for item in bucket.get("runs") or [] if isinstance(item, dict) and item.get("runId")]
        if runs_list:
            batches.append({
                "branch": branch,
                "oldHead": bucket.get("oldHead"),
                "firstAt": bucket.get("firstAt"),
                "runs": runs_list,
            })
    return batches


def has_pending_pushes(runs, repository):
    return bool(all_pending_pushes(runs, repository))


def batch_limit_reached(runs, repository, branch, *, now_ts=None):
    max_runs = max_batch_push_runs()
    if max_runs <= 1:
        return True
    bucket = pending_push_for_branch(runs, repository, branch)
    if not bucket:
        return False
    if len(bucket["runs"]) >= max_runs:
        return True
    first_at = bucket.get("firstAt")
    if isinstance(first_at, (int, float)) and not isinstance(first_at, bool):
        current = float(time.time() if now_ts is None else now_ts)
        age = current - float(first_at)
        if age >= max_batch_push_age_seconds() or age < 0:
            return True
    return False


def clear_pending_pushes(runs, repository, branch, run_ids=None):
    data = read_batch(runs, repository)
    if branch not in data["pendingPushes"]:
        return
    if run_ids is None:
        data["pendingPushes"].pop(branch, None)
    else:
        drop = set(run_ids)
        bucket = data["pendingPushes"][branch]
        kept = [item for item in (bucket.get("runs") or [])
                if isinstance(item, dict) and item.get("runId") not in drop]
        if kept:
            bucket["runs"] = kept
        else:
            data["pendingPushes"].pop(branch, None)
    _save_batch(runs, repository, data)
