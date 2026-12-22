"""In-memory snapshot cache with ETags for Activity's JSON feeds."""
import json
import os
import threading
import time

FULL_RECHECK_SECONDS = 300.0
WATCH_LIMIT = 64


def _file_key(path):
    try:
        stat = os.stat(path)
    except OSError:
        return None
    return (stat.st_ino, stat.st_mtime_ns, stat.st_size)


def _watch_current(watch_paths):
    if watch_paths is None:
        return False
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
            self._dirty_gen[runs_dir] = self._dirty_gen.get(runs_dir, 0) + 1

    def clear(self):
        with self._state_lock:
            self._snapshots.clear()
            self._dirty_gen.clear()

    def _snapshot_valid(self, snap, runs_dir, usage_dir, price_key, now):
        if snap is None:
            return False
        if snap["scope"] != (runs_dir, usage_dir) or snap["pending"] != 0:
            return False
        if snap["priceKey"] != price_key:
            return False
        if snap["dirtyGen"] != self._dirty_gen.get(runs_dir, 0):
            return False
        if now - snap["checkedAt"] >= self._full_recheck_seconds:
            return False
        if snap["runsDirKey"] != _file_key(runs_dir):
            return False
        return _watch_current(snap["watchPaths"])

    def is_stale(self, feed, runs_dir, usage_dir, *, price_key=None, clock=time.monotonic):
        now = clock()
        with self._state_lock:
            snap = self._snapshots.get(feed)
            return not self._snapshot_valid(snap, runs_dir, usage_dir, price_key, now)

    def get(self, feed, runs_dir, usage_dir, compute_fn, *,
            encode_etag, gzip_fn, price_key=None, clock=time.monotonic):
        with self._feed_lock(feed):
            now = clock()
            with self._state_lock:
                snap = self._snapshots.get(feed)
                if self._snapshot_valid(snap, runs_dir, usage_dir, price_key, now):
                    return snap["body"], snap["gzipBody"], snap["etag"], 0
                dirty_gen = self._dirty_gen.get(runs_dir, 0)
            runs_dir_key = _file_key(runs_dir)
            watch = []
            payload = compute_fn(watch)
            pending = int(payload.get("pending") or 0)
            body = json.dumps(payload).encode("utf-8")
            gzip_body = gzip_fn(body)
            etag = encode_etag(body) if pending == 0 else None
            unique_watch = tuple(dict.fromkeys(watch))
            watch_paths = None if len(unique_watch) > WATCH_LIMIT else unique_watch
            with self._state_lock:
                if pending == 0:
                    self._snapshots[feed] = {
                        "scope": (runs_dir, usage_dir),
                        "pending": 0,
                        "body": body,
                        "gzipBody": gzip_body,
                        "etag": etag,
                        "runsDirKey": runs_dir_key,
                        "dirtyGen": dirty_gen,
                        "watchPaths": watch_paths,
                        "checkedAt": clock(),
                        "priceKey": price_key,
                    }
                else:
                    self._snapshots.pop(feed, None)
            return body, gzip_body, etag, pending
