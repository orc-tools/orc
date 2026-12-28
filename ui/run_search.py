"""Search runs by what is inside them.

Sidebar search and the command palette's "Search runs" match a run's title in
the browser; this index lets them also find a run by its prompt, plan, answer,
PR body, evals report, the paths its diff changed, or anything the user or the
agent wrote in its chat. One SQLite FTS5 table holds a row per (run, field),
with the run and the field packed into the rowid so a query never reads the
text back:

    rowid = run_number << 16 | slot     slot 0: the changed paths, one per line
                                        slot 1..5: a text field
                                        slot 6...: chat, one row per pass that
                                        found new messages

The table is contentless, so the index costs only the token lists, never a
second copy of the text. Matching is on word starts: every query token must
prefix-match some word of the run (``"tok"*``), across all its fields.

The index lives under Orc's config directory and is built once per machine in
the background. Each source file has its own stamp and index row.
A conversation only grows, so its rows are appended: each pass reads the
transcript from where the last one stopped, and a live run costs one stat until
it writes more. Only the builder instance (not a preview) may create or rebuild
it.
"""
import json
import os
import re
import sqlite3
import threading
import time

import sqlite_cache

# Bump when the tables or what goes into them change: the builder then drops
# the old file and indexes every run again, once.
SCHEMA_VERSION = 2

TEXT_CAP = 256 * 1024          # bytes read from each text file
DIFF_SCAN_CAP = 64 * 1024 * 1024  # bytes of diff.patch scanned for headers
MAX_PATHS = 20000              # changed paths kept per run
CHAT_CAP = 4 * 1024 * 1024     # characters of chat kept per run
MIN_QUERY = 3                  # characters, after trimming
DEFAULT_LIMIT = 50
MAX_LIMIT = 200
BATCH = 50                     # runs per write transaction
CHAT_LOOK_SECONDS = 86400      # how long a run is looked for a conversation it lacks

SLOT_BITS = 16

# Label keys in priority order; a text field's slot is its index here. Chat
# comes last and takes every slot from its index up.
TEXT_SOURCES = (
    ("pr-body", "pr-body.md"),
    ("answer", "answer.md"),
    ("plan", os.path.join("planning", "planning.mdx")),
    ("prompt", os.path.join("inputs", "start-prompt.txt")),
    ("evals-report", "evals-report.md"),
)
DIFF_SOURCE = "diff.patch"
SOURCES = (DIFF_SOURCE,) + tuple(relative for _, relative in TEXT_SOURCES)
FIELDS = ("changed",) + tuple(field for field, _ in TEXT_SOURCES) + ("chat",)
CHAT_SLOT = FIELDS.index("chat")
# Check the small text files before spending up to 64 MiB on a patch
# that a failed read would make us scan again on the next refresh.
_READ_ORDER = (*range(1, CHAT_SLOT), 0)
_SOURCE_PARENTS = tuple(os.path.dirname(relative) for relative in SOURCES)
_SOURCE_DIRS = tuple(sorted({parent for parent in _SOURCE_PARENTS if parent}))
_RACY_DIR_NS = 2_000_000_000  # guard against coarse filesystem mtime ticks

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
    with open(path, "rb") as handle:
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
    with open(path, "rb") as handle:
        return handle.read(cap).decode("utf-8", "replace")


def _source_sig(path):
    """Only an absent file should remove its words from the index."""
    try:
        st = os.stat(path)
    except (FileNotFoundError, NotADirectoryError):
        return None
    return [st.st_mtime_ns, st.st_size, st.st_ino, st.st_ctime_ns]


def _stat_sig(path):
    try:
        st = os.stat(path)
    except OSError:
        return None
    return [st.st_mtime_ns, st.st_size]


def _dir_mtime_ns(path):
    try:
        return os.stat(path).st_mtime_ns
    except (FileNotFoundError, NotADirectoryError):
        return None


def empty_result(query, indexing, available=True):
    return {"query": query, "hits": [], "total": 0, "indexing": indexing,
            "available": available}


class RunSearchIndex:
    """The content index for every run folder under ``runs_dir``.

    ``runs_dir`` may be a callable, read on each refresh, so a test that
    patches the server's run store is followed. Nothing touches the disk until
    the first ``refresh``/``refresh_soon``/``search``.

    ``chat`` reads conversations, as ``run_chat`` does:
    ``search_transcripts(meta, run_dir)`` gives ``[(key, harness, path)]`` and
    ``message_texts(harness, path, resume)`` gives ``(texts, resume)``. Without
    it no chat is indexed.
    """

    def __init__(self, runs_dir, db_path, builder=True, chat=None):
        self._runs_dir = runs_dir
        self.db_path = db_path
        self.builder = builder
        self.chat = chat
        self._open_lock = threading.Lock()
        self._pages = sqlite_cache.ReadCache(entries=32, timeout=5)
        self._write_lock = threading.Lock()
        self._thread_lock = threading.Lock()
        self._ready = None  # None: not tried; True/False: schema usable
        self._progress = None
        self._thread = None
        self._dir_cache = {}       # run_dir -> (root_mtime, sub_mtimes, sigs)
        self._known_sigs = {}      # name -> (sig_str, observed stamps, stored stamps)
        self._chat_row_cache = {}  # num -> (meta_key, parsed_meta, files_str, parsed_files)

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
        # Where each run's conversations are and how far each has been read:
        # the meta.json signature they were found under; per session its
        # harness, transcript, signature and the reader's resume point; and the
        # chat rows and characters so far.
        conn.execute("CREATE TABLE chats (run INTEGER PRIMARY KEY, meta TEXT, files TEXT NOT NULL,"
                     " rows INTEGER NOT NULL DEFAULT 0, size INTEGER NOT NULL DEFAULT 0)")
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
        except FileNotFoundError:
            return []
        except OSError:
            # A failed listing cannot tell us which runs were removed.
            return None

    def _scan_run_sigs(self, run_dir, now_ns):
        """Return ``(sigs, meta_sig)`` for ``run_dir``, skipping stat calls for
        absent source files when their containing directory has been untouched."""
        root_mtime = _dir_mtime_ns(run_dir)
        cached = self._dir_cache.get(run_dir)
        use_dir_shortcut = (
            cached is not None
            and root_mtime is not None
            and cached[0] == root_mtime
            and now_ns - root_mtime > _RACY_DIR_NS
        )
        if use_dir_shortcut:
            _, prev_subs, prev_sigs = cached
            sub_mtimes = {}
            for subdir in _SOURCE_DIRS:
                if prev_subs.get(subdir) is None:
                    sub_mtimes[subdir] = None
                else:
                    sub_mtimes[subdir] = _dir_mtime_ns(os.path.join(run_dir, subdir))
            sigs = []
            for idx, relative in enumerate(SOURCES):
                if prev_sigs[idx] is not None:
                    sigs.append(_source_sig(os.path.join(run_dir, relative)))
                    continue
                parent = _SOURCE_PARENTS[idx]
                if not parent:
                    sigs.append(None)
                else:
                    cur_sub = sub_mtimes[parent]
                    prev_sub = prev_subs.get(parent)
                    if cur_sub is None or (cur_sub == prev_sub and now_ns - cur_sub > _RACY_DIR_NS):
                        sigs.append(None)
                    else:
                        sigs.append(_source_sig(os.path.join(run_dir, relative)))
        else:
            sub_mtimes = {
                subdir: _dir_mtime_ns(os.path.join(run_dir, subdir))
                for subdir in _SOURCE_DIRS
            }
            sigs = [_source_sig(os.path.join(run_dir, relative)) for relative in SOURCES]
        self._dir_cache[run_dir] = (root_mtime, sub_mtimes, sigs)
        meta_sig = _stat_sig(os.path.join(run_dir, "meta.json"))
        return sigs, meta_sig

    def _known_sources(self, name, sig_str, current):
        """Stamps for detecting changes, then those safe to reuse when writing."""
        cached = self._known_sigs.get(name)
        if cached is not None and cached[0] == sig_str:
            return cached[1], cached[2]
        try:
            parsed = json.loads(sig_str) if sig_str is not None else None
        except ValueError:
            parsed = None
        if not isinstance(parsed, list) or len(parsed) != len(SOURCES):
            parsed = None
        observed = parsed
        if parsed and all(old == stamp or (stamp and old == stamp[:2])
                          for old, stamp in zip(parsed, current)):
            # Old indexes have only time and size. Watch for replacements
            # from now on, but verify those fields before saving richer stamps.
            observed = current
        self._known_sigs[name] = (sig_str, observed, parsed)
        return observed, parsed

    def _chat_needs_update(self, num, meta_sig, recency, row, now):
        """Return whether ``_index_chat`` has any discovery or transcript growth
        to write, using cached parsed signatures to skip unchanged runs."""
        if row is None:
            return True
        _, meta_key, files_str, _, _ = row
        cached = self._chat_row_cache.get(num)
        if cached is not None and cached[0] == meta_key and cached[2] == files_str:
            _, parsed_meta, _, parsed_files = cached
        else:
            try:
                parsed_meta = json.loads(meta_key) if meta_key is not None else None
            except ValueError:
                parsed_meta = None
            try:
                raw_files = json.loads(files_str)
            except ValueError:
                return True
            parsed_files = []
            for _key, entry in raw_files.items():
                if not isinstance(entry, list) or len(entry) < 3:
                    return True
                path, sig_str = entry[1], entry[2]
                try:
                    sig_parsed = json.loads(sig_str) if sig_str is not None else None
                except ValueError:
                    sig_parsed = None
                parsed_files.append((path, sig_parsed))
            self._chat_row_cache[num] = (meta_key, parsed_meta, files_str, parsed_files)
        if meta_sig != parsed_meta:
            return True
        if not parsed_files and now - recency < CHAT_LOOK_SECONDS:
            return True
        for path, sig_parsed in parsed_files:
            current = _stat_sig(path)
            if current is not None and current != sig_parsed:
                return True
        return False

    def _refresh(self, on_run):
        root = self.runs_dir()
        names = self._run_names(root)
        if names is None:
            return None
        conn = self._connect()
        try:
            built = conn.execute("SELECT value FROM meta WHERE key = 'built'").fetchone()
            first = built is None
            if first:
                self._progress = {"done": 0, "total": len(names)}
            known = {name: (num, sig, recency) for num, name, sig, recency in
                     conn.execute("SELECT num, name, sig, recency FROM runs")}
            chats = {row[0]: row for row in conn.execute("SELECT * FROM chats")}
            indexed = 0
            pending = 0
            in_tx = False

            def ensure_tx():
                nonlocal in_tx
                if not in_tx:
                    conn.execute("BEGIN IMMEDIATE")
                    in_tx = True

            def report_progress(done, name):
                if first:
                    self._progress = {"done": done, "total": len(names)}
                if on_run:
                    on_run(name)

            if first:
                ensure_tx()
            now_ns = time.time_ns()
            talks = []  # (recency, num, run_dir, meta_sig) for the chat pass
            for done, name in enumerate(names, 1):
                run_dir = os.path.join(root, name)
                try:
                    sigs, meta_sig = self._scan_run_sigs(run_dir, now_ns)
                except OSError:
                    # Keep the last complete result on a temporary access failure.
                    report_progress(done, name)
                    continue
                recency = max([s[0] for s in sigs + [meta_sig] if s] or [0]) / 1e9
                row = known.get(name)
                num = row[0] if row else None
                observed, previous = self._known_sources(name, row[1], sigs) if row else (None, None)
                if observed != sigs:
                    ensure_tx()
                    # One unreadable run is skipped, and tried again next
                    # pass, rather than costing every run after it.
                    conn.execute("SAVEPOINT run")
                    try:
                        num, sig = self._index_run(conn, run_dir, name, num, recency, previous, sigs)
                    except (OSError, ValueError, sqlite3.IntegrityError):
                        conn.execute("ROLLBACK TO run")
                        num = row[0] if row else None
                    else:
                        self._known_sigs[name] = (sig, sigs, sigs)
                        indexed += 1
                        pending += 1
                    conn.execute("RELEASE run")
                elif row[2] != recency:
                    ensure_tx()
                    conn.execute("UPDATE runs SET recency = ? WHERE num = ?", (recency, row[0]))
                    pending += 1
                if num is not None and self.chat is not None:
                    talks.append((recency, num, run_dir, meta_sig))
                if pending >= BATCH:
                    conn.execute("COMMIT")
                    in_tx = False
                    pending = 0
                report_progress(done, name)
            present = set(names)
            removed_names = [name for name in known if name not in present]
            if removed_names:
                ensure_tx()
                for name in removed_names:
                    num = known[name][0]
                    self._drop_run(conn, num)
                    self._known_sigs.pop(name, None)
                    self._chat_row_cache.pop(num, None)
                    self._dir_cache.pop(os.path.join(root, name), None)
            if first:
                ensure_tx()
                conn.execute("INSERT OR REPLACE INTO meta VALUES ('built', ?)", (str(time.time()),))
            if in_tx:
                conn.execute("COMMIT")
                in_tx = False
            # Conversations last, newest first: the files are searchable while
            # a first build still reads every transcript.
            self._progress = None
            pending = 0
            now = time.time()
            for recency, num, run_dir, meta_sig in sorted(talks, key=lambda talk: -talk[0]):
                chat_row = chats.get(num)
                if not self._chat_needs_update(num, meta_sig, recency, chat_row, now):
                    continue
                ensure_tx()
                conn.execute("SAVEPOINT chat")
                try:
                    if self._index_chat(conn, num, run_dir, meta_sig, recency, chat_row):
                        pending += 1
                        self._chat_row_cache.pop(num, None)
                except Exception:  # noqa: BLE001 - a conversation the reader trips on
                    # stays as it was and is tried again next pass.
                    conn.execute("ROLLBACK TO chat")
                conn.execute("RELEASE chat")
                if pending >= BATCH:
                    conn.execute("COMMIT")
                    in_tx = False
                    pending = 0
            if in_tx:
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
        conn.execute("DELETE FROM chats WHERE run = ?", (num,))
        conn.execute("DELETE FROM runs WHERE num = ?", (num,))

    def _index_run(self, conn, run_dir, name, num, recency, previous, sigs):
        """Replace only changed fields. A failed read rolls back the run's savepoint."""
        sig = json.dumps(sigs)
        existing = num is not None
        if num is None:
            num = conn.execute("INSERT INTO runs (name, sig, recency) VALUES (?, ?, ?)",
                               (name, sig, recency)).lastrowid
        else:
            conn.execute("UPDATE runs SET sig = ?, recency = ? WHERE num = ?", (sig, recency, num))
        base = num << SLOT_BITS
        rows = []
        for slot in _READ_ORDER:
            relative, stamp = SOURCES[slot], sigs[slot]
            if previous is not None and previous[slot] == stamp:
                continue
            if existing:
                conn.execute("DELETE FROM fts WHERE rowid = ?", (base + slot,))
                if relative == DIFF_SOURCE:
                    conn.execute("DELETE FROM paths WHERE run = ?", (num,))
            if stamp is None:
                continue
            path = os.path.join(run_dir, relative)
            if relative == DIFF_SOURCE:
                paths = changed_paths(path)
                text = "\n".join(paths)
                if paths:
                    conn.execute("INSERT INTO paths VALUES (?, ?)", (num, json.dumps(paths)))
            else:
                text = _read_text(path)
            if _source_sig(path) != stamp:
                raise OSError("Source changed during indexing")
            if text:
                rows.append((base + slot, text))
        conn.executemany("INSERT INTO fts (rowid, body) VALUES (?, ?)", rows)
        return num, sig

    def _chat_sources(self, run_dir):
        try:
            with open(os.path.join(run_dir, "meta.json"), "rb") as handle:
                meta = json.load(handle)
        except (OSError, ValueError):
            return []
        return self.chat.search_transcripts(meta, run_dir) if isinstance(meta, dict) else []

    def _index_chat(self, conn, num, run_dir, meta_sig, recency, row):
        """Append what the run's conversations added since the last pass.
        Returns whether anything was written."""
        _, meta_key, files, rows, size = row or (num, None, "{}", 0, 0)
        files = json.loads(files)  # session key -> [harness, path, sig, resume]
        found = json.dumps(meta_sig)
        # Transcripts are looked for again only when meta.json changes, or,
        # while none is known, each pass for a run active in the last day.
        if found != meta_key or (not files and time.time() - recency < CHAT_LOOK_SECONDS):
            # A session whose transcript Claude Code has since deleted keeps
            # its rows and its place.
            for key, harness, path in self._chat_sources(run_dir):
                if key in files:
                    files[key][:2] = [harness, path]
                else:
                    files[key] = [harness, path, None, None]
        reads = []
        for key, (harness, path, sig, resume) in files.items():
            current = _stat_sig(path)
            if current is not None and json.dumps(current) != sig:
                reads.append((key, current))
        if not reads:
            if found != meta_key:
                self._save_chat(conn, num, found, files, rows, size)
            return found != meta_key
        texts = []
        for key, current in reads:
            harness, path, _, resume = files[key]
            before = json.loads(resume) if resume else None
            got, after = self.chat.message_texts(harness, path, before)
            if before and after[0] != before[0]:
                # Another file for the session now (a gzipped archive), read
                # from its start: so is every other, into rows of their own.
                return self._reindex_chat(conn, num, found, files)
            texts += got
            files[key][2:] = [json.dumps(current), json.dumps(after)]
        if rows >= (1 << SLOT_BITS) - CHAT_SLOT:
            return self._reindex_chat(conn, num, found, files)
        rows, size = self._add_chat(conn, num, texts, rows, size)
        self._save_chat(conn, num, found, files, rows, size)
        return True

    def _reindex_chat(self, conn, num, found, files):
        low = num << SLOT_BITS
        conn.execute("DELETE FROM fts WHERE rowid >= ? AND rowid < ?",
                     (low + CHAT_SLOT, low + (1 << SLOT_BITS)))
        texts = []
        for key, (harness, path, _, _) in files.items():
            current = _stat_sig(path)
            if current is None:
                files[key][2:] = [None, None]  # gone: its words go with it
                continue
            got, after = self.chat.message_texts(harness, path, None)
            texts += got
            files[key][2:] = [json.dumps(current), json.dumps(after)]
        rows, size = self._add_chat(conn, num, texts, 0, 0)
        self._save_chat(conn, num, found, files, rows, size)
        return True

    @staticmethod
    def _add_chat(conn, num, texts, rows, size):
        text = "\n".join(texts)[:max(0, CHAT_CAP - size)]
        if text:
            conn.execute("INSERT INTO fts (rowid, body) VALUES (?, ?)",
                         ((num << SLOT_BITS) + CHAT_SLOT + rows, text))
            rows += 1
            size += len(text)
        return rows, size

    @staticmethod
    def _save_chat(conn, num, meta_key, files, rows, size):
        conn.execute("INSERT OR REPLACE INTO chats VALUES (?, ?, ?, ?, ?)",
                     (num, meta_key, json.dumps(files), rows, size))

    # -- searching ---------------------------------------------------------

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
        try:
            hits, total = self._pages.read(
                self.db_path, (tuple(tokens), limit, offset),
                lambda conn: self._page(conn, tokens, limit, offset))
        except (OSError, sqlite3.Error):
            return empty_result(query, None, available=False)
        return {"query": query, "hits": [dict(hit) for hit in hits], "total": total,
                "indexing": self.progress(), "available": True}

    def _page(self, conn, tokens, limit, offset):
        matches = ['"%s"*' % token for token in tokens]
        runs_sql = " INTERSECT ".join(
            ["SELECT rowid >> %d FROM fts WHERE fts MATCH ?" % SLOT_BITS] * len(matches))
        # Keep the ordering, labels and paths on the same index revision even
        # when a background batch commits between these queries.
        with conn:
            conn.execute("BEGIN")
            # Count the same matches we page through, but fetch names only for
            # this page. The left join keeps the count even past the last hit.
            rows = conn.execute(
                f"""WITH matched AS MATERIALIZED (
                        SELECT num, recency FROM runs WHERE num IN ({runs_sql})
                    ), page AS (
                        SELECT num, recency FROM matched ORDER BY recency DESC, num DESC LIMIT ? OFFSET ?
                    )
                    SELECT total, page.num, runs.name FROM (SELECT count(*) AS total FROM matched)
                    LEFT JOIN page ON 1
                    LEFT JOIN runs ON runs.num = page.num
                    ORDER BY page.recency DESC, page.num DESC""",
                (*matches, limit, min(offset, 2**63 - 1))).fetchall()
            page = [(num, name) for _, num, name in rows if num is not None]
            hits = self._labels(conn, page, tokens, matches)
        return hits, rows[0][0]

    def _labels(self, conn, rows, tokens, matches):
        """One hit per ``(num, name)`` row. One query per token covers every
        row: a scan of the token's matches filtered in SQLite is far cheaper
        than a rowid-range seek per run."""
        if not rows:
            return []
        # The bounds let FTS seek straight to the page. Test membership
        # first so SQLite rejects gaps cheaply when recency scatters hits.
        nums = [num for num, _ in rows]
        low, high = min(nums) << SLOT_BITS, (max(nums) + 1) << SLOT_BITS
        page = json.dumps(nums)
        held = {}  # run -> slot -> indexes of the tokens it holds
        for index, match in enumerate(matches):
            for num, slot in conn.execute(
                    f"SELECT DISTINCT rowid >> {SLOT_BITS}, min(rowid & {(1 << SLOT_BITS) - 1}, {CHAT_SLOT})"
                    f" FROM fts WHERE fts MATCH ? AND (rowid >> {SLOT_BITS}) IN (SELECT value FROM json_each(?))"
                    " AND rowid >= ? AND rowid < ?", (match, page, low, high)):
                slots = held.setdefault(num, {})
                slots.setdefault(slot, set()).add(index)
        hits = []
        by_path = {}
        for num, name in rows:
            where = self._where(tokens, held.get(num, {}))
            hit = {"id": name, "where": where}
            hits.append(hit)
            if where == FIELDS[0]:
                hit["path"] = ""
                by_path[num] = hit
        if by_path:
            for num, paths in conn.execute(
                    "SELECT run, list FROM paths WHERE run IN (SELECT value FROM json_each(?))",
                    (json.dumps(list(by_path)),)):
                by_path[num]["path"] = best_path(json.loads(paths), tokens)
        return hits

    @staticmethod
    def _where(tokens, slot_tokens):
        if not slot_tokens:
            return FIELDS[1]
        everything = set(range(len(tokens)))
        field_tokens = {FIELDS[slot]: held for slot, held in slot_tokens.items()}
        ranked = [field for field in FIELDS if field in field_tokens]
        where = next((field for field in ranked if field_tokens[field] == everything), None)
        if where is None:
            where = next((field for field in ranked if 0 in field_tokens[field]), ranked[0])
        return where

    def close(self):
        self._pages.close()
