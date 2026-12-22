"""How long each verification check took, across every run, for Activity's
Verification tab (GET /api/check-timings).

A check `orc-check run` finished since it began timing itself carries its own
``seconds``. An older one is timed from the run's transcript: the gap between
the Bash call that ran `orc-check run <id>` and that call's result. Each such
call is a sample, so a check run three times shows three times; the last one
stands for the check as checks.json holds it.

A call that ran several checks one after another is a chain: its first check
took from the call's start to that check's finish, and each later one the gap
between the finish before it and its own. Only checks.json holds those
finishes, so a chain times only the checks whose stored run it was."""
import datetime
import json
import math
import os
import re
import shlex
import tempfile
import threading
import time

import run_chat
import run_checks

# A worker's checks are its parent's to show.
LEFT_OUT_ROUTES = frozenset({"orchestration-worker"})
STORE_NAME = "check-timings.json"
STORE_VERSION = 3
SETTLE_AGE_SECONDS = 120.0
BUDGET_SECONDS = 2.0
RUN_STAMP = re.compile(r"-(\d{8}-\d{4})(?:-\d+)?$")
TIMED = frozenset({"pass", "fail"})
_RUN_RE = re.compile(r"(?:^|[\s;&|(`'\"/])orc-check\s+run\s+")
_VALUE_OPTIONS = frozenset({"--label", "--cwd", "--stall-timeout", "--timeout", "--heartbeat-path",
                            "--run-dir", "--run-id"})
_COMMAND_END = frozenset({"--", "&&", "||", ";", "|", "&"})
# A lone & runs what follows side by side, so the finishes' gaps time nothing.
_PARALLEL_RE = re.compile(r"(?<![&|>])&(?![&>])|\borc-batch\b")
_EXIT_RE = re.compile(r"^Exit code (\d+)")
# bin/test reused an earlier pass, so the call's time is not the check's.
_REUSED_RE = re.compile(r"^REUSED ", re.M)
# The result of a call the agent sent to the background, or one Claude Code
# moved there at its timeout, comes before the command finished.
_UNFINISHED = ("Command running in background", "was moved to the background")
# The result lands just after orc-check writes the check's updatedAt; a slow
# deployment simulation after the command can stretch that.
MATCH_BEFORE = 5.0
MATCH_AFTER = 600.0

_LOCK = threading.Lock()
_STORE_CACHE = {"path": None, "key": None, "runs": None}


def _seconds(stamp):
    if not isinstance(stamp, str):
        return None
    try:
        return datetime.datetime.fromisoformat(stamp.replace("Z", "+00:00")).timestamp()
    except ValueError:
        return None


def _iso(seconds):
    return datetime.datetime.fromtimestamp(seconds, datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def check_id(command):
    """The check a Bash command runs with `orc-check run`, or None when it
    runs none or several (their times cannot be told apart)."""
    ids = check_ids(command)
    return ids[0] if len(ids) == 1 else None


def check_ids(command):
    """Each check a Bash command runs with `orc-check run`, in the order it
    names them; None for one whose id cannot be read."""
    if not isinstance(command, str):
        return []
    found = list(_RUN_RE.finditer(command))
    ends = [match.start() for match in found[1:]] + [len(command)]
    return [_first_id(command[match.end():end]) for match, end in zip(found, ends)]


def _first_id(rest):
    try:
        words = shlex.split(rest)
    except ValueError:
        words = rest.split()
    skip = False
    for word in words:
        if skip:
            skip = False
        elif word in _COMMAND_END:
            return None
        elif word in _VALUE_OPTIONS:
            skip = True
        elif not word.startswith("-"):
            word = word.rstrip(";&|)")
            return word if run_checks.ID_RE.fullmatch(word) else None
    return None


def _text(content):
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "\n".join(block.get("text", "") for block in content
                         if isinstance(block, dict) and isinstance(block.get("text"), str))
    return ""


def _result_status(block):
    """pass, fail or skip from a Bash result, or None when the command did
    not finish inside the call (denied, interrupted, sent to the background)."""
    text = _text(block.get("content"))
    if any(marker in text for marker in _UNFINISHED):
        return None
    if block.get("is_error") is not True:
        return "pass"
    code = _EXIT_RE.match(text)
    if not code:
        return None
    if code.group(1) == "4" and ("OVER BUDGET" in text or "TOO MANY BROWSER SPECS" in text):
        return "skip"
    return "fail" if code.group(1) != "0" else "pass"


def _blocks(record, kind):
    message = record.get("message") if isinstance(record.get("message"), dict) else {}
    content = message.get("content")
    return [block for block in (content if isinstance(content, list) else [])
            if isinstance(block, dict) and block.get("type") == kind]


def _chain(command):
    """The checks a call runs one after another, or None when it runs fewer
    than two or runs them side by side."""
    ids = check_ids(command)
    if len(ids) < 2 or _PARALLEL_RE.search(command):
        return None
    return ids


def measure(harness, path):
    """({check id: [{at, seconds, status}, ...]}, [{start, end, ids}, ...]):
    the calls that ran one check, in the order they finished, and the
    finished calls that ran several one after another, with their start and
    end in epoch seconds. None when the transcript cannot be read. Codex
    keeps its sessions compressed in a form Orc does not read, so it has
    no samples."""
    if harness == "codex":
        return {}, []
    calls, keys, samples, chains = {}, set(), {}, []
    try:
        handle = run_chat._open_transcript(path)
    except OSError:
        return None
    try:
        with handle:
            for line in handle:
                call = b"tool_use" in line and b"orc-check" in line
                answer = keys and b"tool_result" in line and any(key in line for key in keys)
                if not (call or answer):
                    continue
                try:
                    record = json.loads(line)
                except (ValueError, UnicodeDecodeError):
                    continue
                if not isinstance(record, dict) or record.get("isSidechain"):
                    continue
                at = _seconds(record.get("timestamp"))
                if at is None:
                    continue
                if record.get("type") == "assistant":
                    for block in _blocks(record, "tool_use"):
                        given = block.get("input") if isinstance(block.get("input"), dict) else {}
                        if (block.get("name") != "Bash" or given.get("run_in_background")
                                or not isinstance(block.get("id"), str)):
                            continue
                        found = check_id(given.get("command")) or _chain(given.get("command"))
                        if found:
                            calls[block["id"]] = (found, at)
                            keys.add(block["id"].encode())
                elif record.get("type") == "user":
                    for block in _blocks(record, "tool_result"):
                        started = calls.pop(block.get("tool_use_id"), None)
                        if started is None:
                            continue
                        keys.discard(block["tool_use_id"].encode())
                        status = _result_status(block)
                        if status is None or at < started[1]:
                            continue
                        if isinstance(started[0], list):
                            chains.append({"start": started[1], "end": at, "ids": started[0]})
                            continue
                        seconds = None if _REUSED_RE.search(_text(block.get("content"))) else round(at - started[1], 1)
                        samples.setdefault(started[0], []).append(
                            {"at": _iso(at), "seconds": seconds, "status": status})
    except (OSError, EOFError):
        return None
    return samples, chains


def chained_times(chains, items):
    """{check id: seconds} for each stored check a chain ran, from the gaps
    between finishes. A check is timed only when the finish before it (or
    the chain's start) is known, and a chain whose known finishes land out
    of the order it names them, as when they ran side by side, times none."""
    stored = {item["id"]: item for item in items}
    times = {}
    for chain in chains or []:
        start, end, ids = chain.get("start"), chain.get("end"), chain.get("ids")
        if not (isinstance(start, (int, float)) and isinstance(end, (int, float)) and isinstance(ids, list)):
            continue
        finishes = []
        for check in ids:
            item = stored.get(check) if ids.count(check) == 1 else None
            finished = _seconds(item.get("updatedAt")) if item and item.get("status") in TIMED else None
            # A finish outside the call belongs to a run of the check before or after it.
            inside = finished is not None and start - 1 <= finished <= end + MATCH_BEFORE
            finishes.append(finished if inside else None)
        known = [finished for finished in finishes if finished is not None]
        if known != sorted(known):
            continue
        for index, finished in enumerate(finishes):
            before = start if index == 0 else finishes[index - 1]
            if finished is not None and before is not None:
                times[ids[index]] = round(max(0.0, finished - before), 1)
    return times


def _recorded(item):
    seconds = item.get("seconds")
    if isinstance(seconds, bool) or not isinstance(seconds, (int, float)):
        return None
    return round(float(seconds), 1) if math.isfinite(seconds) and seconds >= 0 else None


def _match(item, samples):
    """The index of the sample that stands for the stored check: the call
    that finished as it was written, else the last earlier call with the same
    result (a failure marked --on-main later), or None."""
    finished = _seconds(item.get("updatedAt"))
    if finished is None:
        return None
    near = [(abs(_seconds(sample["at"]) - finished), index) for index, sample in enumerate(samples)
            if -MATCH_BEFORE <= _seconds(sample["at"]) - finished <= MATCH_AFTER]
    if near:
        return min(near)[1]
    earlier = [index for index, sample in enumerate(samples) if _seconds(sample["at"]) <= finished]
    if earlier and samples[earlier[-1]]["status"] == item["status"]:
        return earlier[-1]
    return None


def rows(run_id, project, items, measured, chains=()):
    """One row per finished check and per earlier call of it in the transcript."""
    found = []
    chained = chained_times(chains, items)

    def row(item, status, at, seconds, source):
        timed = status in TIMED and seconds is not None
        found.append({"runId": run_id, "project": project, "id": item["id"], "label": item["label"],
                      "status": status, "at": at, "seconds": seconds if timed else None,
                      "source": source if timed else None})

    for item in items:
        samples = list((measured or {}).get(item["id"], []))
        if item["status"] in ("pass", "fail", "skip"):
            index = _match(item, samples)
            sample = samples.pop(index) if index is not None else None
            recorded = _recorded(item)
            at = item.get("updatedAt") if isinstance(item.get("updatedAt"), str) else None
            if recorded is not None:
                row(item, item["status"], at, recorded, "recorded")
            elif item["id"] in chained:
                # The call that finished it ran it among others.
                if sample is not None:
                    samples.insert(index, sample)
                row(item, item["status"], at, chained[item["id"]], "transcript")
            elif sample is not None:
                row(item, item["status"], at, sample["seconds"], "transcript")
            else:
                row(item, item["status"], at, None, None)
        for sample in samples:
            row(item, sample["status"], sample["at"], sample["seconds"], "transcript")
    return found


def _stamp(path):
    try:
        stat = os.stat(path)
    except OSError:
        return None
    return [str(path), stat.st_mtime_ns, stat.st_size]


def _file_key(path):
    try:
        stat = os.stat(path)
    except OSError:
        return None
    return (stat.st_ino, stat.st_mtime_ns, stat.st_size)


def _run_stamp(run_id):
    stamp = RUN_STAMP.search(run_id)
    return stamp.group(1) if stamp else ""


def _load(path):
    key = _file_key(path)
    if _STORE_CACHE["path"] == path and _STORE_CACHE["key"] == key and _STORE_CACHE["runs"] is not None:
        return _STORE_CACHE["runs"]
    try:
        with open(path, encoding="utf-8") as handle:
            stored = json.load(handle)
    except (OSError, ValueError):
        runs = {}
    else:
        parsed = stored.get("runs") if isinstance(stored, dict) and stored.get("version") == STORE_VERSION else None
        runs = parsed if isinstance(parsed, dict) else {}
    _STORE_CACHE.update(path=path, key=key, runs=runs)
    return runs


def _save(path, runs):
    temporary = None
    try:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        fd, temporary = tempfile.mkstemp(prefix=".check-timings-", dir=os.path.dirname(path))
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump({"version": STORE_VERSION, "runs": runs}, handle)
        os.replace(temporary, path)
        _STORE_CACHE.update(path=path, key=_file_key(path), runs=runs)
    except (OSError, TypeError, ValueError):
        if temporary and os.path.exists(temporary):
            os.unlink(temporary)


def _current(entry, checks_stamp, checks_age=None):
    """Whether a stored entry still holds. A grown transcript matters only
    while a finished check still lacks a time it could give, and a settled
    run skips the transcript stat until its checks change."""
    if not isinstance(entry, dict) or entry.get("checks") != checks_stamp or not isinstance(entry.get("rows"), list):
        return False
    transcript = entry.get("transcript")
    if entry.get("leftOut") or transcript is None:
        return True
    if all(row.get("seconds") is not None for row in entry["rows"] if row.get("status") in TIMED):
        return True
    if checks_age is not None and checks_age >= SETTLE_AGE_SECONDS:
        return True
    return isinstance(transcript, list) and bool(transcript) and _stamp(transcript[0]) == transcript


def _counts(meta):
    return meta.get("route") not in LEFT_OUT_ROUTES and not meta.get("orchestrationWorker")


def _measure_run(run_id, run_dir, meta, entry, checks_stamp):
    project = meta.get("projectContext") or meta.get("mainRepoPath") or meta.get("repoPath")
    project = project if isinstance(project, str) else ""
    old = entry.get("samples") if isinstance(entry, dict) and isinstance(entry.get("samples"), dict) else None
    old_chains = entry.get("chains") if old is not None and isinstance(entry.get("chains"), list) else []
    meta.setdefault("runId", run_id)
    harness, path = run_chat.session_transcript_path(meta)
    transcript = _stamp(path) if path is not None else None
    if transcript is None or (old is not None and entry.get("transcript") == transcript):
        measured, chains = old or {}, old_chains
    else:
        measured, chains = measure(harness, path) or (old or {}, old_chains)
    return {"checks": checks_stamp, "transcript": transcript, "samples": measured, "chains": chains,
            "rows": rows(run_id, project, run_checks.checks(run_dir), measured, chains)}


def summary(runs_dir, usage_dir, read_meta, budget=BUDGET_SECONDS, clock=time.monotonic,
            watch=None, now=time.time):
    """Every finished check of every run, with how long it took where that
    is known, kept in ``usage_dir`` so a transcript is read once.

    ``pending`` counts the runs this call ran out of time to read; asking
    again reads more. A figure outlives its transcript."""
    store = os.path.join(usage_dir, STORE_NAME)
    now_wall = now()
    with _LOCK:
        stored = _load(store)
        kept, found, pending, changed = {}, [], 0, False
        deadline = clock() + budget
        try:
            names = sorted(os.listdir(runs_dir), key=lambda name: (_run_stamp(name), name), reverse=True)
        except OSError:
            names = []
        for run_id in names:
            run_dir = os.path.join(runs_dir, run_id)
            checks_path = os.path.join(run_dir, run_checks.CHECKS_FILE)
            try:
                checks_st = os.stat(checks_path)
            except OSError:
                if watch is not None:
                    try:
                        meta_st = os.stat(os.path.join(run_dir, "meta.json"))
                    except OSError:
                        pass
                    else:
                        if now_wall - meta_st.st_mtime < SETTLE_AGE_SECONDS:
                            watch.append((checks_path, None))
                continue
            checks_stamp = [checks_st.st_mtime_ns, checks_st.st_size]
            checks_age = now_wall - checks_st.st_mtime
            entry = stored.get(run_id)
            if not _current(entry, checks_stamp, checks_age):
                meta = read_meta(run_id) or {}
                if not _counts(meta):
                    entry = {"checks": checks_stamp, "transcript": None, "samples": {}, "rows": [], "leftOut": True}
                elif clock() >= deadline:
                    pending += 1
                    # Rows that may be out of date still beat a gap.
                    entry = entry if isinstance(entry, dict) and isinstance(entry.get("rows"), list) else None
                else:
                    entry = _measure_run(run_id, run_dir, dict(meta), entry, checks_stamp)
                changed = changed or entry != stored.get(run_id)
            if watch is not None and (entry is None or checks_age < SETTLE_AGE_SECONDS):
                watch.append((checks_path, (checks_st.st_mtime_ns, checks_st.st_size)))
                if (isinstance(entry, dict) and isinstance(entry.get("transcript"), list)
                        and entry["transcript"]
                        and not all(row.get("seconds") is not None for row in entry.get("rows", ())
                                    if row.get("status") in TIMED)):
                    watch.append((entry["transcript"][0], (entry["transcript"][1], entry["transcript"][2])))
            if entry is None:
                continue
            kept[run_id] = entry
            found.extend(entry["rows"])
        if changed or len(kept) != len(stored):
            _save(store, kept)
    found.sort(key=lambda row: (row["at"] or "", row["runId"], row["id"]))
    return {"checks": found, "pending": pending}
