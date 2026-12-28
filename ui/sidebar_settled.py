"""Dedicated storage for the sidebar's settled shelf and plan companions.

Keeping ui.settledRuns and ui.settledPlanByBuild out of ~/.orc/config.json
prevents settling/unsettling runs from rewriting settings, shrinks config.json,
and avoids invalidating cached run rows across config writes.

stdlib-only: ui/ imports it.
"""

from __future__ import annotations

import contextlib
import fcntl
import hashlib
import json
import math
import os
import pwd
import sys
import tempfile
import threading

import config_guard

STATE_FILE = "sidebar-settled.json"
LOCK_FILE = ".sidebar-settled.lock"
SCHEMA_VERSION = 1

_WRITE_LOCK = threading.Lock()
_CACHE_LOCK = threading.Lock()
_CACHE: dict[str, dict] = {}
_CACHE_MAX = 8


def state_path(config_dir: str) -> str:
    return os.path.join(config_dir, STATE_FILE)


def real_state_path() -> str:
    """The user's own sidebar-settled.json, resolved from the account rather than HOME."""
    try:
        home = pwd.getpwuid(os.getuid()).pw_dir
    except KeyError:
        home = os.path.expanduser("~")
    return os.path.realpath(os.path.join(home, ".orc", STATE_FILE))


def test_refusal(path: str) -> str | None:
    """Refuse reads/writes against the real ~/.orc/sidebar-settled.json under tests."""
    target = os.path.realpath(os.fspath(path))
    test_home = os.environ.get("ORC_TEST_REAL_HOME")
    if test_home and target == os.path.realpath(os.path.join(test_home, ".orc", STATE_FILE)):
        return "refusing to touch the real sidebar-settled.json under the test suite"
    if target == real_state_path() and any(name in sys.modules for name in config_guard.TEST_RUNNERS):
        return "refusing to touch the real sidebar-settled.json under the test suite"
    return None


@contextlib.contextmanager
def write_guard(config_dir: str):
    """Serialize sidebar-settled read/modify/write across threads and processes."""
    os.makedirs(config_dir, exist_ok=True)
    with _WRITE_LOCK:
        lock_fd = os.open(
            os.path.join(config_dir, LOCK_FILE),
            os.O_RDWR | os.O_CREAT,
            0o600,
        )
        try:
            fcntl.flock(lock_fd, fcntl.LOCK_EX)
            yield
        finally:
            with contextlib.suppress(OSError):
                fcntl.flock(lock_fd, fcntl.LOCK_UN)
            os.close(lock_fd)


def sanitize_settled(raw) -> dict:
    if not isinstance(raw, dict):
        return {}
    return {
        k: v for k, v in raw.items()
        if isinstance(k, str)
        and (v is None or (type(v) in (int, float) and math.isfinite(v)))
    }


def sanitize_companions(raw) -> dict:
    if not isinstance(raw, dict):
        return {}
    return {
        k: v for k, v in raw.items()
        if isinstance(k, str) and isinstance(v, str)
    }


def legacy_from_config(config) -> tuple[bool, dict, dict]:
    ui = config.get("ui") if isinstance(config, dict) else None
    has_legacy = isinstance(ui, dict) and ("settledRuns" in ui or "settledPlanByBuild" in ui)
    if not isinstance(ui, dict):
        return False, {}, {}
    settled = ui.get("settledRuns")
    companions = ui.get("settledPlanByBuild")
    return (
        has_legacy,
        settled if isinstance(settled, dict) else {},
        companions if isinstance(companions, dict) else {},
    )


def bytes_and_etag(settled: dict) -> tuple[bytes, str]:
    body = json.dumps(settled, sort_keys=True).encode()
    etag = 'W/"%s"' % hashlib.sha256(body).hexdigest()[:16]
    return body, etag


def store_exists(config_dir: str) -> bool:
    path = state_path(config_dir)
    if test_refusal(path):
        return False
    return os.path.exists(path)


def read_store(config_dir: str) -> tuple[dict, dict, tuple | None, bool, bool]:
    """Return (settled, companions, stamp, exists, error) for sidebar-settled.json."""
    path = state_path(config_dir)
    if test_refusal(path):
        return {}, {}, None, False, False
    try:
        st = os.stat(path)
    except OSError:
        return {}, {}, None, False, False
    stamp = (st.st_ino, st.st_size, st.st_mtime_ns)
    with _CACHE_LOCK:
        entry = _CACHE.get(path)
        if entry is not None and entry["stamp"] == stamp:
            return entry["settled"], entry["companions"], stamp, True, False
    try:
        with open(path) as handle:
            data = json.load(handle)
    except (OSError, ValueError):
        return {}, {}, stamp, True, True
    if not isinstance(data, dict):
        return {}, {}, stamp, True, True
    raw_settled = data.get("settledRuns")
    raw_companions = data.get("settledPlanByBuild")
    settled = raw_settled if isinstance(raw_settled, dict) else {}
    companions = raw_companions if isinstance(raw_companions, dict) else {}
    with _CACHE_LOCK:
        if len(_CACHE) >= _CACHE_MAX and path not in _CACHE:
            _CACHE.clear()
        _CACHE[path] = {
            "stamp": stamp,
            "settled": settled,
            "companions": companions,
            "body": None,
            "etag": None,
        }
    return settled, companions, stamp, True, False


def read_bytes_and_etag(config_dir: str, fallback_config=None) -> tuple[bytes, str]:
    settled, _companions, stamp, exists, error = read_store(config_dir)
    if exists:
        if error:
            raise ValueError("sidebar-settled.json could not be read")
        path = state_path(config_dir)
        with _CACHE_LOCK:
            entry = _CACHE.get(path)
            if (entry is not None and entry["stamp"] == stamp
                    and entry["body"] is not None and entry["etag"] is not None):
                return entry["body"], entry["etag"]
        body, etag = bytes_and_etag(settled)
        with _CACHE_LOCK:
            entry = _CACHE.get(path)
            if entry is not None and entry["stamp"] == stamp:
                entry["body"] = body
                entry["etag"] = etag
        return body, etag
    _, legacy, _ = legacy_from_config(fallback_config)
    return bytes_and_etag(legacy)


def _fsync_directory(path: str) -> None:
    try:
        dir_fd = os.open(path, os.O_RDONLY)
        try:
            os.fsync(dir_fd)
        finally:
            os.close(dir_fd)
    except OSError:
        pass


def write_store(config_dir: str, settled: dict, companions: dict) -> None:
    path = state_path(config_dir)
    refusal = test_refusal(path)
    if refusal:
        raise OSError(refusal)
    os.makedirs(config_dir, exist_ok=True)
    payload = {
        "schemaVersion": SCHEMA_VERSION,
        "settledRuns": settled,
        "settledPlanByBuild": companions,
    }
    fd, tmp = tempfile.mkstemp(dir=config_dir, prefix=".sidebar-settled.", suffix=".tmp")
    try:
        with os.fdopen(fd, "w") as handle:
            json.dump(payload, handle, separators=(",", ":"), sort_keys=True)
            handle.write("\n")
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp, path)
    except OSError:
        with contextlib.suppress(OSError):
            os.unlink(tmp)
        raise
    _fsync_directory(config_dir)
    with _CACHE_LOCK:
        _CACHE.pop(path, None)


def forget_unsettled(config_dir: str, run_id: str) -> None:
    """Drop the mark an un-settle left on this run, so the next automatic
    settle takes it. A settled run keeps its time."""
    with write_guard(config_dir):
        settled, companions, _, exists, error = read_store(config_dir)
        if exists and not error and run_id in settled and settled[run_id] is None:
            write_store(config_dir, {key: at for key, at in settled.items() if key != run_id}, companions)


def prune_dict(settled: dict, companions: dict, existing_ids: set[str]) -> tuple[dict, dict, bool]:
    pruned_settled = {rid: val for rid, val in settled.items() if rid in existing_ids}
    pruned_companions = {
        bid: pid for bid, pid in companions.items()
        if bid in existing_ids and pid in existing_ids
    }
    changed = (len(pruned_settled) != len(settled)
               or len(pruned_companions) != len(companions))
    return pruned_settled, pruned_companions, changed


def clear_cache() -> None:
    with _CACHE_LOCK:
        _CACHE.clear()
