"""Search runs by what is inside them.

Sidebar search and the command palette's "Search runs" match a run's title in
the browser; this index lets them also find a run by its prompt, plan, answer,
PR body, evals report or the paths its diff changed. One SQLite FTS5 table holds
a row per (run, field) and a row per changed path, with the run and the field
packed into the rowid so a query never reads the text back:

    rowid = run_number << 3 | slot      slot 0: the changed paths, one per line
                                        slot 1..5: a text field

The table is contentless, so the index costs only the token lists, never a
second copy of the text. Matching is on word starts: every query token must
prefix-match some word of the run (``"tok"*``), across all its fields.

The index lives under Orc's config directory and is built once per machine in
the background, then kept current by comparing each source file's mtime and
size. Only the builder instance (not a preview) may create or rebuild it.
"""
import json
import os
import re
import sqlite3
import threading
import time

# Bump when the tables or what goes into them change: the builder then drops
# the old file and indexes every run again, once.
SCHEMA_VERSION = 1

TEXT_CAP = 256 * 1024          # bytes read from each text file
DIFF_SCAN_CAP = 64 * 1024 * 1024  # bytes of diff.patch scanned for headers
MAX_PATHS = 20000              # changed paths kept per run
MIN_QUERY = 3                  # characters, after trimming
DEFAULT_LIMIT = 50
MAX_LIMIT = 200
BATCH = 50                     # runs per write transaction

SLOT_BITS = 3

# Label keys in priority order; a text field's slot is its index here.
FIELDS = ("changed", "pr-body", "answer", "plan", "prompt", "evals-report")
TEXT_SOURCES = (
    ("pr-body", "pr-body.md"),
    ("answer", "answer.md"),
    ("plan", os.path.join("planning", "planning.mdx")),
    ("prompt", os.path.join("inputs", "start-prompt.txt")),
    ("evals-report", "evals-report.md"),
)
DIFF_SOURCE = "diff.patch"
SOURCES = (DIFF_SOURCE,) + tuple(relative for _, relative in TEXT_SOURCES)
RECENCY_SOURCES = ("meta.json",) + SOURCES

_TOKEN = re.compile(r"[^\W_]+")
_HUNK = re.compile(rb"^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@")


def query_tokens(query):
    """The distinct lowercase word tokens of ``query``, in order."""
    seen = []
    for token in _TOKEN.findall((query or "").lower()):
        if token not in seen:
            seen.append(token)
    return seen


def _unquote_path(raw):
    """A header path as text: git's C-quoted form undone, tab suffix dropped."""
    text = raw.decode("utf-8", "replace").rstrip("\r\n")
    if text.startswith('"') and text.endswith('"') and len(text) >= 2:
        try:
            text = text[1:-1].encode("latin-1", "backslashreplace").decode("unicode_escape") \
                .encode("latin-1", "replace").decode("utf-8", "replace")
        except (UnicodeError, ValueError):
            text = text[1:-1]
    elif "\t" in text:
        text = text.split("\t", 1)[0]
    return text


def _strip_side(path):
    if path == "/dev/null":
        return None
    if path[:2] in ("a/", "b/"):
        return path[2:]
    return path


def _git_header_paths(line):
    """The new (or, failing that, old) path of a ``diff --git a/X b/Y`` line,
    when the split is unambiguous."""
    rest = line[len(b"diff --git "):].rstrip(b"\r\n")
    if rest.startswith(b'"'):
        end = rest.find(b'" ', 1)
        if end < 0:
            return None
        return _strip_side(_unquote_path(rest[end + 2:]))
    # Unquoted: a/X b/X has the same path on both sides, so the split is the
    # middle space. A rename shows up again in "rename to", so skip guessing.
    half = (len(rest) - 1) // 2
    if len(rest) % 2 == 1 and rest[half:half + 3] == b" b/" and rest[:2] == b"a/" \
            and rest[2:half] == rest[half + 3:]:
        return rest[half + 3:].decode("utf-8", "replace")
    return None


def changed_paths(path, scan_cap=DIFF_SCAN_CAP, max_paths=MAX_PATHS):
    """The file paths a unified or git diff changes, in diff order, read line
    by line. Only header lines count: hunk lines are skipped by their counts,
    so an added line that reads ``++ b/x`` (``+++ b/x`` in the patch) never
    passes for a header."""
    paths = []
    seen = set()

    def keep(value):
        if value and value not in seen and len(paths) < max_paths:
            seen.add(value)
            paths.append(value)

    old_left = new_left = 0
    pending = None  # the current file's header path, until --- / +++ name it
    renamed = []  # the current file's old name, kept after its new one
    scanned = 0
    try:
        handle = open(path, "rb")
    except OSError:
        return paths
    with handle:
        for line in handle:
            scanned += len(line)
            if scanned > scan_cap or len(paths) >= max_paths:
                break
            if old_left > 0 or new_left > 0:
                first = line[:1]
                if first == b" " or line in (b"\n", b"\r\n"):
                    old_left -= 1
                    new_left -= 1
                elif first == b"-":
                    old_left -= 1
                elif first == b"+":
                    new_left -= 1
                elif first == b"\\":
                    pass
                else:
                    old_left = new_left = 0  # malformed: fall back to headers
                if old_left > 0 or new_left > 0:
                    continue
                if first in (b" ", b"-", b"+", b"\\") or line in (b"\n", b"\r\n"):
                    continue
            if line.startswith(b"diff --git "):
                keep(pending)
                for old in renamed:
                    keep(old)
                renamed = []
                pending = _git_header_paths(line)
            elif line.startswith(b"rename from ") or line.startswith(b"copy from "):
                renamed.append(_unquote_path(line.split(b" ", 2)[2]))
            elif line.startswith(b"rename to ") or line.startswith(b"copy to "):
                pending = _unquote_path(line.split(b" ", 2)[2])
            elif line.startswith(b"--- "):
                old = _strip_side(_unquote_path(line[4:]))
                if old and pending is None:
                    pending = old
            elif line.startswith(b"+++ "):
                new = _strip_side(_unquote_path(line[4:]))
                if new:
                    pending = new
            elif line.startswith(b"@@"):
                keep(pending)
                for old in renamed:
                    keep(old)
                renamed = []
                pending = None
                match = _HUNK.match(line)
                if match:
                    old_left = int(match.group(1)) if match.group(1) is not None else 1
                    new_left = int(match.group(2)) if match.group(2) is not None else 1
    keep(pending)
    for old in renamed:
        keep(old)
    return paths


def best_path(paths, tokens):
    """The first path holding the most query tokens as word starts, the
    first token breaking ties; the first path when none does (the index
    folds accents the way this check does not)."""
    best, best_key = (paths[0] if paths else ""), (0, False)
    for path in paths:
        words = _TOKEN.findall(path.lower())
        held = [any(word.startswith(token) for word in words) for token in tokens]
        key = (sum(held), held[0])
        if key > best_key:
            best, best_key = path, key
            if key[0] == len(tokens):
                break
    return best


def _read_text(path, cap=TEXT_CAP):
    try:
        with open(path, "rb") as handle:
            return handle.read(cap).decode("utf-8", "replace")
    except OSError:
        return None


def _stat_sig(path):
    try:
        st = os.stat(path)
    except OSError:
        return None
    return [st.st_mtime_ns, st.st_size]


def empty_result(query, indexing, available=True):
    return {"query": query, "hits": [], "total": 0, "indexing": indexing,
            "available": available}


class RunSearchIndex:
    """The content index for every run folder under ``runs_dir``.

    ``runs_dir`` may be a callable, read on each refresh, so a test that
    patches the server's run store is followed. Nothing touches the disk until
    the first ``refresh``/``refresh_soon``/``search``.
    """

    def __init__(self, runs_dir, db_path, builder=True):
        self._runs_dir = runs_dir
        self.db_path = db_path
        self.builder = builder
        self._open_lock = threading.Lock()
        self._read_lock = threading.Lock()
        self._write_lock = threading.Lock()
        self._thread_lock = threading.Lock()
        self._reader = None
        self._ready = None  # None: not tried; True/False: schema usable
        self._progress = None
        self._thread = None

    # -- opening -----------------------------------------------------------

    def runs_dir(self):
        return self._runs_dir() if callable(self._runs_dir) else self._runs_dir

    def _connect(self):
        conn = sqlite3.connect(self.db_path, timeout=5, isolation_level=None,
                               check_same_thread=False)
        conn.execute("PRAGMA busy_timeout = 5000")
        return conn

    def _remove_files(self):
        for suffix in ("", "-wal", "-shm", "-journal"):
            try:
                os.remove(self.db_path + suffix)
            except FileNotFoundError:
                pass

    def _schema(self, conn):
        try:
            row = conn.execute("SELECT value FROM meta WHERE key = 'schema'").fetchone()
        except sqlite3.DatabaseError:
            return None
        return row[0] if row else None

    def _create(self, conn):
        conn.execute("PRAGMA journal_mode = WAL")
        conn.execute("BEGIN")
        conn.execute("CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT)")
        conn.execute("CREATE TABLE runs (num INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL,"
                     " sig TEXT, recency REAL NOT NULL DEFAULT 0)")
        conn.execute("CREATE INDEX runs_recency ON runs (recency)")
        conn.execute("CREATE TABLE paths (run INTEGER PRIMARY KEY, list TEXT NOT NULL)")
        conn.execute("CREATE VIRTUAL TABLE fts USING fts5(body, content='',"
                     " contentless_delete=1, tokenize='unicode61', prefix='2 3')")
        conn.execute("INSERT INTO meta VALUES ('schema', ?)", (str(SCHEMA_VERSION),))
        conn.execute("COMMIT")

    def _ensure(self):
        """Whether the database is open-able at the current schema, creating
        or rebuilding it when this instance is the builder."""
        if self._ready is not None:
            return self._ready
        with self._open_lock:
            if self._ready is not None:
                return self._ready
            ready = self._prepare()
            # A preview asks again later: the main server may not have
            # created the index yet, or may rebuild it at the new schema.
            if ready or self.builder:
                self._ready = ready
            return ready

    def _prepare(self):
        try:
            exists = os.path.exists(self.db_path)
            if not exists and not self.builder:
                return False
            if exists:
                conn = self._connect()
                try:
                    schema = self._schema(conn)
                finally:
                    conn.close()
                if schema == str(SCHEMA_VERSION):
                    return True
                if not self.builder:
                    return False
                self._remove_files()
            os.makedirs(os.path.dirname(self.db_path) or ".", exist_ok=True)
            conn = self._connect()
            try:
                self._create(conn)
            finally:
                conn.close()
            return True
        except (sqlite3.Error, OSError):
            return False

    def available(self):
        return self._ensure()

    # -- building ----------------------------------------------------------

    def progress(self):
        """``{"done", "total"}`` runs during the first build, else None."""
        progress = self._progress
        return dict(progress) if progress else None

    def refresh_soon(self):
        """Refresh in a daemon thread unless one is still running. Returns
        the thread, or None when the previous one is still alive."""
        with self._thread_lock:
            if self._thread is not None and self._thread.is_alive():
                return None
            self._thread = threading.Thread(target=self._refresh_quietly,
                                            name="orc-run-search", daemon=True)
            self._thread.start()
            return self._thread

    def _refresh_quietly(self):
        try:
            self.refresh()
        except Exception:
            pass

    def refresh(self, on_run=None):
        """Bring the index up to date with the run store: index new and
        changed runs, drop removed ones. Returns how many runs were
        (re)indexed, or None when the index is unavailable or another refresh
        holds it. ``on_run(name)`` is called after each run is looked at."""
        if not self.builder or not self._ensure():
            return None
        if not self._write_lock.acquire(blocking=False):
            return None
        try:
            return self._refresh(on_run)
        finally:
            self._write_lock.release()

    def _run_names(self, root):
        try:
            with os.scandir(root) as entries:
                return [entry.name for entry in entries
                        if not entry.name.startswith(".") and entry.is_dir()]
        except OSError:
            return []

    def _refresh(self, on_run):
        root = self.runs_dir()
        names = self._run_names(root)
        conn = self._connect()
        try:
            # Taken before reading what is known, so a second builder on the
            # same store waits instead of inserting the same runs twice.
            conn.execute("BEGIN IMMEDIATE")
            built = conn.execute("SELECT value FROM meta WHERE key = 'built'").fetchone()
            first = built is None
            if first:
                self._progress = {"done": 0, "total": len(names)}
            known = {name: (num, sig, recency) for num, name, sig, recency in
                     conn.execute("SELECT num, name, sig, recency FROM runs")}
            indexed = 0
            pending = 0
            for done, name in enumerate(names, 1):
                run_dir = os.path.join(root, name)
                sigs = [_stat_sig(os.path.join(run_dir, relative)) for relative in SOURCES]
                meta_sig = _stat_sig(os.path.join(run_dir, "meta.json"))
                recency = max([s[0] for s in sigs + [meta_sig] if s] or [0]) / 1e9
                sig = json.dumps(sigs)
                row = known.get(name)
                if row is None or row[1] != sig:
                    # One unreadable run is skipped, and tried again next
                    # pass, rather than costing every run after it.
                    conn.execute("SAVEPOINT run")
                    try:
                        self._index_run(conn, run_dir, name, row[0] if row else None, sig, recency)
                    except (OSError, ValueError, sqlite3.IntegrityError):
                        conn.execute("ROLLBACK TO run")
                    else:
                        indexed += 1
                        pending += 1
                    conn.execute("RELEASE run")
                elif row[2] != recency:
                    conn.execute("UPDATE runs SET recency = ? WHERE num = ?", (recency, row[0]))
                    pending += 1
                if pending >= BATCH:
                    conn.execute("COMMIT")
                    conn.execute("BEGIN IMMEDIATE")
                    pending = 0
                if first:
                    self._progress = {"done": done, "total": len(names)}
                if on_run:
                    on_run(name)
            present = set(names)
            for name, (num, _, _) in known.items():
                if name not in present:
                    self._drop_run(conn, num)
            if first:
                conn.execute("INSERT OR REPLACE INTO meta VALUES ('built', ?)", (str(time.time()),))
            conn.execute("COMMIT")
            return indexed
        except BaseException:
            if conn.in_transaction:
                conn.execute("ROLLBACK")
            raise
        finally:
            self._progress = None
            conn.close()

    def _drop_run(self, conn, num):
        low = num << SLOT_BITS
        conn.execute("DELETE FROM fts WHERE rowid >= ? AND rowid < ?",
                     (low, low + (1 << SLOT_BITS)))
        conn.execute("DELETE FROM paths WHERE run = ?", (num,))
        conn.execute("DELETE FROM runs WHERE num = ?", (num,))

    def _index_run(self, conn, run_dir, name, num, sig, recency):
        if num is None:
            num = conn.execute("INSERT INTO runs (name, sig, recency) VALUES (?, ?, ?)",
                               (name, sig, recency)).lastrowid
        else:
            low = num << SLOT_BITS
            conn.execute("DELETE FROM fts WHERE rowid >= ? AND rowid < ?",
                         (low, low + (1 << SLOT_BITS)))
            conn.execute("DELETE FROM paths WHERE run = ?", (num,))
            conn.execute("UPDATE runs SET sig = ?, recency = ? WHERE num = ?", (sig, recency, num))
        base = num << SLOT_BITS
        rows = []
        for field, relative in TEXT_SOURCES:
            text = _read_text(os.path.join(run_dir, relative))
            if text:
                rows.append((base + FIELDS.index(field), text))
        paths = changed_paths(os.path.join(run_dir, DIFF_SOURCE))
        if paths:
            rows.append((base + FIELDS.index("changed"), "\n".join(paths)))
            conn.execute("INSERT INTO paths VALUES (?, ?)", (num, json.dumps(paths)))
        conn.executemany("INSERT INTO fts (rowid, body) VALUES (?, ?)", rows)

    # -- searching ---------------------------------------------------------

    def _read_conn(self):
        if self._reader is None:
            self._reader = self._connect()
        return self._reader

    def search(self, query, limit=DEFAULT_LIMIT, offset=0):
        """The endpoint's JSON body for ``query``: one hit per matching run,
        newest first, each labelled with the field it matched in."""
        query = (query or "").strip()
        indexing = self.progress()
        if len(query) < MIN_QUERY:
            return empty_result(query, indexing)
        if not self._ensure():
            return empty_result(query, None, available=False)
        tokens = query_tokens(query)
        if not tokens:
            return empty_result(query, indexing)
        try:
            limit = max(1, min(MAX_LIMIT, int(limit)))
        except (TypeError, ValueError):
            limit = DEFAULT_LIMIT
        try:
            offset = max(0, int(offset))
        except (TypeError, ValueError):
            offset = 0
        matches = ['"%s"*' % token for token in tokens]
        try:
            with self._read_lock:
                conn = self._read_conn()
                runs_sql = " INTERSECT ".join(
                    ["SELECT rowid >> %d FROM fts WHERE fts MATCH ?" % SLOT_BITS] * len(matches))
                rows = conn.execute(
                    "SELECT num, name FROM runs WHERE num IN (%s) ORDER BY recency DESC, num DESC"
                    % runs_sql, matches).fetchall()
                hits = self._labels(conn, rows[offset:offset + limit], tokens, matches)
        except sqlite3.Error:
            with self._read_lock:
                if self._reader is not None:
                    try:
                        self._reader.close()
                    except sqlite3.Error:
                        pass
                    self._reader = None
            return empty_result(query, None, available=False)
        return {"query": query, "hits": hits, "total": len(rows),
                "indexing": indexing, "available": True}

    def _labels(self, conn, rows, tokens, matches):
        """One hit per ``(num, name)`` row. One query per token covers every
        row: a scan of the token's matches filtered in SQLite is far cheaper
        than a rowid-range seek per run."""
        nums = json.dumps([num for num, _ in rows])
        held = {}  # run -> slot -> indexes of the tokens it holds
        for index, match in enumerate(matches):
            for (rowid,) in conn.execute(
                    "SELECT rowid FROM fts WHERE fts MATCH ? AND (rowid >> %d) IN"
                    " (SELECT value FROM json_each(?))" % SLOT_BITS, (match, nums)):
                slots = held.setdefault(rowid >> SLOT_BITS, {})
                slots.setdefault(rowid & ((1 << SLOT_BITS) - 1), set()).add(index)
        return [self._label(conn, num, name, tokens, held.get(num, {})) for num, name in rows]

    def _label(self, conn, num, name, tokens, slot_tokens):
        if not slot_tokens:  # reindexed since the run list was read
            return {"id": name, "where": FIELDS[1]}
        everything = set(range(len(tokens)))
        field_tokens = {FIELDS[slot]: held for slot, held in slot_tokens.items()}
        ranked = [field for field in FIELDS if field in field_tokens]
        where = next((field for field in ranked if field_tokens[field] == everything), None)
        if where is None:
            where = next((field for field in ranked if 0 in field_tokens[field]), ranked[0])
        hit = {"id": name, "where": where}
        if where == FIELDS[0]:
            row = conn.execute("SELECT list FROM paths WHERE run = ?", (num,)).fetchone()
            hit["path"] = best_path(json.loads(row[0]) if row else [], tokens)
        return hit

    def close(self):
        with self._read_lock:
            if self._reader is not None:
                self._reader.close()
                self._reader = None
