"""In-memory snapshot cache with ETags for Activity's JSON feeds."""
from functools import lru_cache
import json
import os
import re
import tempfile
import threading
import time

import stat_cache

FULL_RECHECK_SECONDS = 300.0
RUN_STAMP = re.compile(r"-(\d{8}-\d{4})(?:-\d+)?$")


def run_names(runs_dir):
    """Check membership on every rebuild, sharing the sort across all three feeds."""
    return _newest_first(tuple(os.listdir(runs_dir)))


@lru_cache(maxsize=2)
def _newest_first(names):
    def key(name):
        stamp = RUN_STAMP.search(name)
        return (stamp.group(1) if stamp else "", name)

    return tuple(sorted(names, key=key, reverse=True))


def transcript_stamp(path):
    try:
        stat = os.stat(path)
    except OSError:
        return None
    return [str(path), stat.st_mtime_ns, stat.st_size]


class RunStore:
    """One feed's on-disk history, accessed under the feed's writer lock.

    Timings have a versioned envelope. Year in review stores the run map directly.
    """

    def __init__(self, version=None):
        self.version = version
        self._key = None
        self._runs = None

    def load(self, path):
        key = stat_cache.optional_file_key(path)
        if key is None:
            return {}
        if self._key == (path, key):
            return self._runs
        try:
            runs = stat_cache.read_json(path)
        except (OSError, ValueError):
            return {}
        if self.version is not None:
            if not isinstance(runs, dict) or runs.get("version") != self.version:
                return {}
            runs = runs.get("runs")
        if not isinstance(runs, dict):
            return {}
        self._key, self._runs = (path, key), runs
        return runs

    def save(self, path, runs):
        data = runs if self.version is None else {"version": self.version, "runs": runs}
        directory = os.path.dirname(path)
        temporary = None
        try:
            os.makedirs(directory, exist_ok=True)
            fd, temporary = tempfile.mkstemp(prefix=".activity-", dir=directory)
            with os.fdopen(fd, "w", encoding="utf-8") as handle:
                # dumps uses the C encoder for the whole history, even when
                # only one run changed.
                handle.write(json.dumps(data))
                written = os.fstat(fd)
            os.replace(temporary, path)
            temporary = None
            key = stat_cache.file_key(path)
            if key[:2] == (written.st_dev, written.st_ino):
                self._key, self._runs = (path, key), runs
        except (OSError, TypeError, ValueError):
            if temporary and os.path.exists(temporary):
                os.unlink(temporary)


class _Watch(list):
    """Files to check and the next retry for a missing transcript."""

    deadline = float("inf")

    def retry_at(self, when):
        self.deadline = min(self.deadline, when)


def _watch_current(watch_paths):
    for path, expected in watch_paths:
        try:
            stat = os.stat(path)
        except OSError:
            if expected is not None:
                return False
            continue
        if expected is None or (stat.st_mtime_ns, stat.st_size) != expected:
            return False
    return True


class ActivityFeedCache:
    """Caches encoded Activity feed responses until a run, watched file,
    price table, or explicit invalidation changes them."""

    def __init__(self, full_recheck_seconds=FULL_RECHECK_SECONDS):
        self._full_recheck_seconds = full_recheck_seconds
        self._state_lock = threading.Lock()
        self._feed_locks = {}
        self._snapshots = {}
        self._dirty_gen = {}

    def _feed_lock(self, feed):
        with self._state_lock:
            lock = self._feed_locks.get(feed)
            if lock is None:
                lock = threading.Lock()
                self._feed_locks[feed] = lock
            return lock

    def mark_dirty(self, runs_dir):
        with self._state_lock:
            self._dirty_gen[runs_dir] = object()

    def clear(self):
        with self._state_lock:
            self._snapshots.clear()
            self._dirty_gen.clear()

    def _current(self, feed, runs_dir, usage_dir, price_key, now):
        with self._state_lock:
            snap = self._snapshots.get(feed)
            if snap is None or snap["dirtyGen"] is not self._dirty_gen.get(runs_dir):
                return None
        if (snap["scope"] != (runs_dir, usage_dir) or snap["priceKey"] != price_key
                or now >= snap["deadline"]):
            return None
        # Check every live input outside the shared lock so a large feed
        # cannot delay a run write or another feed. A racing write wins.
        if (snap["runsDirKey"] != stat_cache.optional_file_key(runs_dir)
                or not _watch_current(snap["watchPaths"])):
            return None
        with self._state_lock:
            if snap is self._snapshots.get(feed) and snap["dirtyGen"] is self._dirty_gen.get(runs_dir):
                return snap
        return None

    def is_stale(self, feed, runs_dir, usage_dir, *, price_key=None, clock=time.monotonic):
        return self._current(feed, runs_dir, usage_dir, price_key, clock()) is None

    def get(self, feed, runs_dir, usage_dir, compute_fn, *,
            encode_etag, gzip_fn, price_key=None, clock=time.monotonic):
        with self._feed_lock(feed):
            snap = self._current(feed, runs_dir, usage_dir, price_key, clock())
            if snap is not None:
                return snap["body"], snap["gzipBody"], snap["etag"], 0
            with self._state_lock:
                previous = self._snapshots.get(feed)
                dirty_gen = self._dirty_gen.setdefault(runs_dir, object())
            runs_dir_key = stat_cache.optional_file_key(runs_dir)
            watch = _Watch()
            payload = compute_fn(watch)
            pending = int(payload.get("pending") or 0)
            body = json.dumps(payload).encode("utf-8")
            if not pending and previous and body == previous["body"]:
                body, gzip_body, etag = previous["body"], previous["gzipBody"], previous["etag"]
            else:
                gzip_body = gzip_fn(body)
                etag = encode_etag(body) if not pending else None
            watch_paths = tuple(dict.fromkeys(watch))
            deadline = min(watch.deadline, clock() + self._full_recheck_seconds)
            with self._state_lock:
                if not pending and dirty_gen is self._dirty_gen.get(runs_dir):
                    self._snapshots[feed] = {
                        "scope": (runs_dir, usage_dir),
                        "body": body,
                        "gzipBody": gzip_body,
                        "etag": etag,
                        "runsDirKey": runs_dir_key,
                        "dirtyGen": dirty_gen,
                        "watchPaths": watch_paths,
                        "deadline": deadline,
                        "priceKey": price_key,
                    }
                else:
                    self._snapshots.pop(feed, None)
            return body, gzip_body, etag, pending
