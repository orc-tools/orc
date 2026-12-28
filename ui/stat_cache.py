"""Cache helpers for frequently read data."""
import json
import os
import threading


def keep_recent(entries, key, value, limit):
    """Keep the last `limit` writes. The caller owns the mapping and its lock."""
    entries.pop(key, None)
    entries[key] = value
    if len(entries) > limit:
        del entries[next(iter(entries))]


def file_key(path):
    """Changes whenever the file is written, replaced or removed. Taken before
    a read, so a write that lands during the read leaves a key that no longer
    matches. ctime is in it because a writer can restore mtime (cp -p,
    rsync -t) but not ctime. nlink catches subdirectories added within a single
    coarse filesystem timestamp tick. Raises OSError when the file cannot be stat'ed."""
    st = os.stat(path)
    return st.st_dev, st.st_ino, st.st_size, st.st_mtime_ns, st.st_ctime_ns, st.st_nlink


def optional_file_key(path):
    """Like ``file_key(path)``, returning None when the file cannot be stat'ed."""
    try:
        return file_key(path)
    except OSError:
        return None


def dir_mtime_ns(path):
    """A directory's ``st_mtime_ns``, or None when it cannot be stat'ed."""
    try:
        return os.stat(path).st_mtime_ns
    except OSError:
        return None


def read_json(path):
    with open(path, encoding="utf-8") as handle:
        return json.load(handle)


class FileCache:
    """Keep each file's most recent successful read. Treat results as read-only."""

    def __init__(self, load, *, limit):
        self._load = load
        self._limit = limit
        self._entries = {}
        self._lock = threading.Lock()

    def read(self, path):
        return self.read_with_key(path)[1]

    def get(self, path, default=None):
        """A missing or malformed file returns the default and is retried next time."""
        try:
            return self.read(path)
        except (OSError, ValueError):
            return default

    def read_with_key(self, path):
        """Return the key from before the read alongside the result."""
        key = file_key(path)
        with self._lock:
            hit = self._entries.get(path)
            if hit is not None and hit[0] == key:
                self._entries.pop(path)
                self._entries[path] = hit
                return hit
        entry = key, self._load(path)
        with self._lock:
            keep_recent(self._entries, path, entry, self._limit)
        return entry


class TextCache(FileCache):
    """A hit costs one stat instead of an open, a read and a close."""

    def __init__(self, limit=16384):
        super().__init__(self._text, limit=limit)

    @staticmethod
    def _text(path):
        with open(path) as handle:
            return handle.read()


# Run metadata and launch identities: every run-list scan and watcher tick
# reads one of each per run, and nearly all of them are unchanged since the
# last read.
RUN_FILES = TextCache()
