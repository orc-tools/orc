"""How much space Orc's own folder (~/.orc) takes, and the warning when it
passes the limit the user chose.

The measure walks the folder without following links, counts each file's
blocks on disk once however many hard links share it (archived runs keep
their conversations as hard links), and groups the total by the folder's
top-level entries. The largest few are named, with what each one holds; the
rest add up to "Everything else".

`ui.storageWarnGb` in ~/.orc/config.json is the limit: missing means
DEFAULT_LIMIT_GB, `false` never warns, a positive integer is a number of GB
(10^9 bytes, as Finder counts).

The last measure lives in STATE_FILE, with the crossing it started: a new
crossing begins only when the total passes the limit after being under it, so
Orc warns once each time. `acknowledged` is set once a page has shown the
warning.

Old Orc versions are the one thing Orc offers to clear: bin/orc-prune-releases
already knows which runtime releases nothing can be using, and moves them to
the Bin, where they stay recoverable.
"""

import importlib.machinery
import importlib.util
import json
import os
import subprocess
import tempfile
import threading
import time

DEFAULT_LIMIT_GB = 40
LIMIT_CHOICES_GB = (20, 40, 80, 160)
GB = 1000 ** 3
STATE_FILE = "storage-usage.json"
SCHEMA_VERSION = 1
SHOWN = 5
MEASURE_EVERY_SECONDS = 24 * 3600

# Top-level folders Orc knows, with the words Settings shows for them.
FOLDERS = {
    "devd": ("Dev server logs", "Logs each project's dev server writes, and its certificates"),
    "runtime": ("Orc versions", "The version running now and older ones kept after updates"),
    "runs": ("Runs", "Plans, screenshots and chat history"),
    "voice": ("Dictation", "Speech models"),
    "harness-compat": ("Agent CLI checks", "Copies of the Claude and Codex CLIs Orc tests"),
    "radio": ("Radio", "Music for the themes"),
    "attachments": ("Attachments", "Files you added to prompts"),
    "tools": ("Tools", "The browsers Orc's checks drive"),
    "archived-assets": ("Archived run files", "Settled runs' large files"),
}

_PRUNE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                      "bin", "orc-prune-releases")
_measure_lock = threading.Lock()
_state_lock = threading.Lock()


def limit_gb(config):
    """The limit in GB, or None when Orc never warns."""
    ui = config.get("ui") if isinstance(config, dict) else None
    value = ui.get("storageWarnGb", DEFAULT_LIMIT_GB) if isinstance(ui, dict) else DEFAULT_LIMIT_GB
    if value is False:
        return None
    if type(value) is int and value > 0:
        return value
    return DEFAULT_LIMIT_GB


def _tree_bytes(path, seen):
    """Bytes on disk under path, links never followed and hard links counted
    once. A file that vanishes or cannot be read mid-walk is skipped."""
    total = 0
    stack = [path]
    while stack:
        current = stack.pop()
        try:
            entries = os.scandir(current)
        except OSError:
            continue
        with entries:
            for entry in entries:
                try:
                    info = entry.stat(follow_symlinks=False)
                except OSError:
                    continue
                key = (info.st_dev, info.st_ino)
                if key in seen:
                    continue
                seen.add(key)
                total += _disk_bytes(info)
                if entry.is_dir(follow_symlinks=False):
                    stack.append(entry.path)
    return total


def _disk_bytes(info):
    blocks = getattr(info, "st_blocks", None)
    return blocks * 512 if blocks is not None else info.st_size


def _prune_module():
    loader = importlib.machinery.SourceFileLoader("orc_prune_releases", _PRUNE)
    spec = importlib.util.spec_from_loader(loader.name, loader)
    module = importlib.util.module_from_spec(spec)
    loader.exec_module(module)
    return module


def old_versions(orc_home):
    """The old Orc versions a clean-up would move: {count, bytes}, or None
    when they cannot be worked out here (no process list, no helper)."""
    if not os.path.exists(_PRUNE):
        return None
    try:
        ps_text = subprocess.run(["ps", "-axo", "command="], capture_output=True,
                                 text=True, check=True, timeout=30).stdout
        prune = _prune_module()
        _keep, move = prune.plan(orc_home, ps_text)
    except (OSError, subprocess.SubprocessError, ImportError, SyntaxError):
        return None
    seen = set()
    return {"count": len(move), "bytes": sum(_tree_bytes(path, seen) for path in move)}


def measure(orc_home, with_old_versions=True):
    """{totalBytes, folders: [{id, label, hint, path, bytes}]}: the SHOWN
    largest top-level entries, largest first, then "Everything else"."""
    seen = set()
    sizes = []
    rest = 0
    try:
        root = os.stat(orc_home, follow_symlinks=False)
        seen.add((root.st_dev, root.st_ino))
        rest += _disk_bytes(root)
        entries = list(os.scandir(orc_home))
    except OSError:
        entries = []
    for entry in entries:
        try:
            info = entry.stat(follow_symlinks=False)
        except OSError:
            continue
        key = (info.st_dev, info.st_ino)
        if key in seen:
            continue
        seen.add(key)
        size = _disk_bytes(info)
        if entry.is_dir(follow_symlinks=False):
            size += _tree_bytes(entry.path, seen)
            sizes.append((size, entry.name))
        else:
            rest += size
    sizes.sort(key=lambda item: (-item[0], item[1]))
    folders = []
    for size, name in sizes[:SHOWN]:
        label, hint = FOLDERS.get(name, (name, ""))
        folders.append({"id": name, "label": label, "hint": hint,
                        "path": os.path.join(orc_home, name), "bytes": size})
    rest += sum(size for size, _name in sizes[SHOWN:])
    if rest:
        folders.append({"id": "", "label": "Everything else", "hint": "", "path": orc_home, "bytes": rest})
    result = {"totalBytes": sum(folder["bytes"] for folder in folders), "folders": folders}
    if with_old_versions:
        versions = old_versions(orc_home)
        if versions is not None:
            result["oldVersions"] = versions
    return result


def read_state(orc_home):
    try:
        with open(os.path.join(orc_home, STATE_FILE)) as handle:
            state = json.load(handle)
    except (OSError, ValueError):
        return None
    return state if isinstance(state, dict) and state.get("schemaVersion") == SCHEMA_VERSION else None


def _write_state(orc_home, state):
    fd, temp = tempfile.mkstemp(dir=orc_home, prefix="." + STATE_FILE + ".")
    try:
        with os.fdopen(fd, "w") as handle:
            json.dump(state, handle, indent=2)
        os.replace(temp, os.path.join(orc_home, STATE_FILE))
    except BaseException:
        try:
            os.unlink(temp)
        except OSError:
            pass
        raise


def record(orc_home, result, limit, now=None):
    """Saves a measure and returns the new state. A crossing starts when the
    total is over the limit and the last measure was not."""
    now = time.time() if now is None else now
    with _state_lock:
        before = read_state(orc_home) or {}
        limit_bytes = limit * GB if limit else None
        over = bool(limit_bytes) and result["totalBytes"] > limit_bytes
        crossing = before.get("crossing") if before.get("over") else None
        if over and not isinstance(crossing, dict):
            crossing = {"id": "%d" % (now * 1000), "at": now, "acknowledged": False}
        state = {"schemaVersion": SCHEMA_VERSION, "measuredAt": now, "limitBytes": limit_bytes,
                 "over": over, "crossing": crossing if over else None, **result}
        _write_state(orc_home, state)
        return state


def acknowledge(orc_home, crossing_id):
    """Marks the crossing as shown. False when it is not the current one."""
    with _state_lock:
        state = read_state(orc_home)
        crossing = state.get("crossing") if state else None
        if not isinstance(crossing, dict) or crossing.get("id") != crossing_id:
            return False
        crossing["acknowledged"] = True
        _write_state(orc_home, state)
        return True


def refresh(orc_home, config, now=None, fresh=False):
    """Measures and records, one measure at a time: a caller arriving while
    another measures waits for it and gets its state, or with `fresh` (after
    a clean-up the other measure may predate) measures again after it."""
    if not _measure_lock.acquire(blocking=False):
        if not fresh:
            with _measure_lock:
                return read_state(orc_home)
        _measure_lock.acquire()
    try:
        return record(orc_home, measure(orc_home), limit_gb(config), now)
    finally:
        _measure_lock.release()


def due(orc_home, now=None):
    state = read_state(orc_home)
    at = state.get("measuredAt") if state else None
    if type(at) not in (int, float):
        return True
    return (time.time() if now is None else now) - at >= MEASURE_EVERY_SECONDS


def warning(state):
    """What the notification says, or None when there is nothing to show."""
    crossing = state.get("crossing") if isinstance(state, dict) else None
    if not state or not state.get("over") or not isinstance(crossing, dict) or crossing.get("acknowledged"):
        return None
    named = [folder for folder in state.get("folders", []) if folder.get("id")]
    largest = named[0] if named else None
    return {"id": crossing["id"], "totalBytes": state["totalBytes"], "limitBytes": state["limitBytes"],
            "largest": {"label": largest["label"], "bytes": largest["bytes"]} if largest else None}


def view(state, config):
    """GET /api/storage's body: the last measure, the limit now set, and the
    warning still to show."""
    limit = limit_gb(config)
    body = {"limitBytes": limit * GB if limit else None, "measuredAt": None,
            "totalBytes": None, "folders": [], "warning": None}
    if state:
        body.update({key: state[key] for key in ("measuredAt", "totalBytes", "folders", "oldVersions")
                     if key in state})
        body["over"] = bool(body["limitBytes"]) and isinstance(body["totalBytes"], int) \
            and body["totalBytes"] > body["limitBytes"]
        # A limit raised or turned off since the measure silences its warning.
        body["warning"] = warning(state) if body["over"] else None
    return body


def clean_old_versions(orc_home, bin_dir):
    """Runs the release clean-up. Returns (ok, its one-line summary)."""
    try:
        done = subprocess.run([_PRUNE, "--orc-home", orc_home, "--bin-dir", bin_dir],
                              capture_output=True, text=True, timeout=600)
    except (OSError, subprocess.SubprocessError) as error:
        return False, str(error)
    line = (done.stdout.strip() or done.stderr.strip()).splitlines()
    return done.returncode == 0, line[-1] if line else ""
