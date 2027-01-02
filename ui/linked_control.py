"""Run controls between linked computers: sent once, answered once.

A chat's `orc-run merge @computer:run` crosses a link that can drop at any
moment. The calling Orc saves a request ID before it dials and keeps it until
the owner's answer is certain, so the same command repeated in between is the
same request. A different control for the same run ends that: pause, resume,
pause has to pause again. The owning Orc claims that ID before it acts and keeps its
answer, so a repeat gets the answer again and never a second merge or message.

After a lost reply the caller asks what became of the ID. An owner that never
saw it withdraws it there and then, so a copy still on its way is refused and
"it did not happen" stays true. No network call holds a database lock.
"""
from __future__ import annotations

import contextlib
import hashlib
from http.client import HTTPException
import json
from pathlib import Path
import re
import secrets
import sqlite3
import threading
import time
from typing import NamedTuple

import peer_link

PROTOCOL = peer_link.RUN_CONTROL_PROTOCOL
CONTROL = "/api/run-control/control-here"
CHECK = "/api/run-control/control-check-here"
DB = ".linked-control.sqlite3"
KEEP_SECONDS = 30 * 86400
GIVE_UP_SECONDS = 7 * 86400
REPLY_TIMEOUT = 45
# Longer than one command waits, so the sweep leaves a request in flight alone.
IN_FLIGHT_SECONDS = 180
CHECK_WAITS = (0.5, 1, 2, 3, 4, 4)
CHECK_TIMEOUT = 4
RETRY_SECONDS = 30
STORE_ERRORS = (OSError, sqlite3.Error)
REQUEST_ID = re.compile(r"[0-9a-f]{32}\Z")
STATES = frozenset({"done", "working", "unknown", "withdrawn"})
# Doing these again adds a second message or build, so a repeat is always the same request.
ADDS_UP = frozenset({"send", "start-plan"})

# Requests this process is acting on now. An unfinished claim that is not here
# was cut short by a restart, and nobody can say how far it got.
_running = set()
_running_lock = threading.Lock()


class Outcome(NamedTuple):
    """What became of one request. `kind` is a state in STATES, or how far it got:
    unreachable (never sent), lost (sent, no answer), refused (turned away
    before it was claimed) or outdated (that Orc has no such controls)."""
    kind: str
    status: int = 0
    body: dict = {}


def digest(caller, action, payload):
    return hashlib.sha256(json.dumps([caller, action, payload], sort_keys=True).encode()).hexdigest()


class Ledger:
    def __init__(self, root):
        self.root = str(root)

    def exists(self):
        return (Path(self.root) / DB).exists()

    @contextlib.contextmanager
    def _store(self):
        Path(self.root).mkdir(mode=0o700, parents=True, exist_ok=True)
        with contextlib.closing(sqlite3.connect(Path(self.root) / DB, timeout=5)) as db, db:
            db.row_factory = sqlite3.Row
            db.execute("""CREATE TABLE IF NOT EXISTS sent (
                id TEXT PRIMARY KEY, peer TEXT, caller TEXT, action TEXT, payload TEXT, digest TEXT,
                receipt TEXT, at REAL, due REAL, asked TEXT, UNIQUE(peer, asked))""")
            db.execute("""CREATE TABLE IF NOT EXISTS taken (
                id TEXT PRIMARY KEY, peer TEXT, digest TEXT, targets TEXT, state TEXT,
                status INTEGER, body TEXT, at REAL)""")
            yield db

    # ---------- the calling computer ----------

    def send(self, peer, caller, action, payload, receipt=None):
        """The saved request for this exact ask, and whether an earlier one is still unanswered."""
        now, found = time.time(), digest(caller, action, payload)
        token = secrets.token_hex(16)
        with self._store() as db:
            db.execute("BEGIN IMMEDIATE")
            runs = set(payload.get("targetRunIds") or ())
            for row in db.execute("SELECT * FROM sent WHERE peer=? AND caller=? AND asked!=?",
                                  (peer, caller, found)).fetchall():
                if row["action"] not in ADDS_UP and runs & set(json.loads(row["payload"]).get("targetRunIds") or ()):
                    # Still checked and settled, but no longer what a repeat means.
                    db.execute("UPDATE sent SET asked=NULL WHERE id=?", (row["id"],))
            db.execute("""INSERT INTO sent VALUES (?,?,?,?,?,?,?,?,?,?)
                ON CONFLICT(peer, asked) DO UPDATE SET due=excluded.due""",
                       (token, peer, caller, action, json.dumps(payload), found, receipt or token[:16],
                        now, now + IN_FLIGHT_SECONDS, found))
            row = dict(db.execute("SELECT * FROM sent WHERE peer=? AND asked=?", (peer, found)).fetchone())
        return row, row["id"] != token

    def later(self, token):
        with self._store() as db:
            db.execute("UPDATE sent SET due=? WHERE id=?", (time.time() + RETRY_SECONDS, token))

    def close(self, token):
        with self._store() as db:
            db.execute("DELETE FROM sent WHERE id=?", (token,))

    def unanswered(self):
        with self._store() as db:
            return [dict(row) for row in db.execute("SELECT * FROM sent WHERE due<=? ORDER BY at", (time.time(),))]

    def forget(self, peer):
        """Unlinked: nothing more can be asked, and a late copy has no way in. Returns the open requests."""
        if not self.exists():
            return []
        with self._store() as db:
            rows = [dict(row) for row in db.execute("SELECT * FROM sent WHERE peer=?", (peer,))]
            db.execute("DELETE FROM sent WHERE peer=?", (peer,))
            db.execute("DELETE FROM taken WHERE peer=?", (peer,))
        return rows

    # ---------- the computer that owns the runs ----------

    def take(self, token, peer, found, targets):
        """Claim a request, or answer with what became of it. None means act on it now."""
        with _running_lock, self._store() as db:
            db.execute("DELETE FROM taken WHERE at<?", (time.time() - KEEP_SECONDS,))
            claimed = db.execute("INSERT OR IGNORE INTO taken VALUES (?,?,?,?,'working',NULL,NULL,?)",
                                 (token, peer, found, json.dumps(targets), time.time())).rowcount
            row = db.execute("SELECT * FROM taken WHERE id=?", (token,)).fetchone()
            if claimed:
                _running.add((self.root, token))
            return None if claimed else self._answer(row, peer, found)

    def finish(self, token, status, body):
        with self._store() as db:
            db.execute("UPDATE taken SET state='done', status=?, body=? WHERE id=?",
                       (status, json.dumps(body), token))

    def release(self, token):
        with _running_lock:
            _running.discard((self.root, token))

    def check(self, token, peer, found):
        """What became of a request. One that never came is withdrawn here."""
        with _running_lock, self._store() as db:
            db.execute("INSERT OR IGNORE INTO taken VALUES (?,?,?,'[]','withdrawn',NULL,NULL,?)",
                       (token, peer, found, time.time()))
            row = db.execute("SELECT * FROM taken WHERE id=?", (token,)).fetchone()
            return self._answer(row, peer, found)

    def _answer(self, row, peer, found):
        # Callers hold _running_lock from reading the row, or a request that
        # finishes in between would look cut short.
        if (row["peer"], row["digest"]) != (peer, found):
            raise ValueError("This request ID belongs to a different request.")
        if row["state"] == "done":
            return {"id": row["id"], "state": "done", "status": row["status"], "body": json.loads(row["body"])}
        state = row["state"]
        if state == "working":
            state = "working" if (self.root, row["id"]) in _running else "unknown"
        return {"id": row["id"], "state": state, "targets": json.loads(row["targets"])}


def _read(token, status, reply):
    if status == 200 and reply.get("id") == token and reply.get("state") in STATES:
        if reply["state"] != "done":
            return Outcome(reply["state"], body=reply)
        if type(reply.get("status")) is int and isinstance(reply.get("body"), dict):
            return Outcome("done", reply["status"], reply["body"])
    if 400 <= status < 500:
        # Every refusal from an Orc with these controls carries a code.
        return Outcome("refused" if reply.get("code") else "outdated", status, reply)
    return Outcome("lost")


def _ask(link, peer, path, token, message, timeout):
    try:
        status, reply = link.orc_request("POST", path, message, timeout=timeout, fingerprint=peer)
    except peer_link.LinkError as error:
        return Outcome("lost" if error.data.get("sent") else "unreachable")
    except (OSError, HTTPException):
        return Outcome("lost")
    return _read(token, status, reply if isinstance(reply, dict) else {})


def check(link, row):
    return _ask(link, row["peer"], CHECK, row["id"],
                {"protocol": PROTOCOL, "id": row["id"], "digest": row["digest"]}, CHECK_TIMEOUT)


def deliver(link, row, title):
    """Send a saved request. When the answer is lost, ask what became of it for a few seconds."""
    outcome = _ask(link, row["peer"], CONTROL, row["id"], {
        "protocol": PROTOCOL, "id": row["id"], "action": row["action"], "payload": json.loads(row["payload"]),
        "caller": {"runId": row["caller"], "title": title}}, REPLY_TIMEOUT)
    for wait in CHECK_WAITS:
        if outcome.kind not in ("lost", "working"):
            break
        time.sleep(wait)
        found = check(link, row)
        # An Orc that stops answering now still had the request a moment ago.
        outcome = found if found.kind in STATES else Outcome("lost")
    return outcome
