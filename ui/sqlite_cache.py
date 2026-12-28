"""Bounded read-only snapshots for frequently polled SQLite data."""
from collections import OrderedDict
from pathlib import Path
import sqlite3
import threading


class _Database:
    def __init__(self, path, identity, timeout):
        self.connection = sqlite3.connect(path.as_uri() + "?mode=ro", uri=True, timeout=timeout,
                                          check_same_thread=False)
        self.identity = identity
        self.version = None
        self.results = OrderedDict()

    def read(self, key, load, limit):
        # Only compare versions on the same connection. This also sees WAL
        # commits that have not reached the database file yet. Sample before
        # reading so a commit during load invalidates the result on the next poll.
        version = self.connection.execute("PRAGMA data_version").fetchone()[0]
        if self.version != version:
            self.results.clear()
            self.version = version
        if key in self.results:
            self.results.move_to_end(key)
            return self.results[key]
        value = load(self.connection)
        self.results[key] = value
        if len(self.results) > limit:
            self.results.popitem(last=False)
        return value


class ReadCache:
    """Each database keeps its own recent results, including empty ones.

    Loaders must finish their reads and return data the caller treats as
    read-only. Writers and transactions continue to use their own connections.
    """

    def __init__(self, *, databases=1, entries=128, timeout=0.1):
        self.databases = databases
        self.entries = entries
        self.timeout = timeout
        self._lock = threading.Lock()
        self._open = OrderedDict()

    def close(self):
        with self._lock:
            for db in self._open.values():
                db.connection.close()
            self._open.clear()

    def read(self, path, key, load):
        path = Path(path).absolute()
        with self._lock:
            db = self._open.get(path)
            try:
                stat = path.stat()
                identity = stat.st_dev, stat.st_ino
                if db is None or db.identity != identity:
                    if db is not None:
                        self._open.pop(path).connection.close()
                    elif len(self._open) >= self.databases:
                        self._open.popitem(last=False)[1].connection.close()
                    db = self._open[path] = _Database(path, identity, self.timeout)
                else:
                    self._open.move_to_end(path)
                return db.read(key, load, self.entries)
            except (OSError, sqlite3.Error):
                if path in self._open:
                    self._open.pop(path).connection.close()
                raise

    def rows(self, path, sql, params):
        return self.read(path, (sql, params), lambda db: tuple(db.execute(sql, params)))
