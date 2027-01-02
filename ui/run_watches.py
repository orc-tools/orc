"""Run-to-run notifications, outside both runs' lifecycle records.

The opener saves a subscription before contacting the other Orc. That Orc
observes its own run and calls back only on a milestone. Both sides keep the
same random subscription ID, pinned to the other computer's full fingerprint.
No network call holds a database or inbox lock.
"""
from __future__ import annotations

import contextlib
import hashlib
from pathlib import Path
import re
import secrets
import sqlite3
import sys
import time

import cloud_worker
import peer_link
import run_lifecycle
import run_notes
import run_relationships
import stat_cache

PATH = "/api/run-notes"
LINKED = PATH + "/linked"
DB = ".run-watches.sqlite3"
REJECTED = "watch-rejected"
CHECK_INTERVAL = 300
STORE_ERRORS = (OSError, sqlite3.Error, run_notes.RunNotesError)
READY = {"plan-ready": "The plan is ready.", "at-ship": "The build is ready at Ship.",
         "review-ready": "The review is ready.",
         "merge-stopped": "The merge stopped before it landed. `orc-run show` says where it is now."}
ENDED = {"shipped": "The plan’s builds have shipped.", "build-failed": "A build for this plan failed.",
         "answered": "The question was answered.", "reviewed": "The review finished.",
         "complete": "The run finished.", "merged": "The run merged.",
         "merged-to-parent": "The run merged into its parent.", "cancelled": "The run was cancelled.",
         "failed": "The run failed.", "unavailable": "Orc could no longer watch this run."}


def milestone(meta):
    status = meta.get("status")
    if status == "cancelled":
        return status
    if meta.get("launchFailure"):
        return "failed"
    if status == "complete":
        return {"question": "answered", "review": "reviewed"}.get(meta.get("outcome"), "complete")
    if status in run_lifecycle.SETTLED:
        return status
    if status == "awaiting-gate":
        if meta.get("phase") in run_lifecycle.SHIP_GATE_PHASES:
            return "at-ship"
        if meta.get("route") == "local-review":
            return "review-ready"
        planning = meta.get("planning")
        if meta.get("route") == "planning-session" and isinstance(planning, dict) and planning.get("state") == "complete":
            return "plan-ready"
    return None


def completion(meta, stage, generation=""):
    """Compare repeat watches without sending the subject's metadata to the opener."""
    if stage not in ENDED:
        return ""
    review = meta.get("review")
    values = (stage, meta.get("reopenedAt"), meta.get("answerContinuedAt"),
              review.get("round") if isinstance(review, dict) else None)
    if generation:
        values += (generation,)
    return hashlib.sha256(repr(values).encode()).hexdigest()


def address(peer, run):
    return f"@{peer_link.peer_id(peer)}:{run}" if peer else run


def _linked_index(path):
    """Chat can read both ends of a launch without opening the store per run."""
    launches, watchers = {}, {}
    try:
        with contextlib.closing(sqlite3.connect(path.as_uri() + "?mode=ro", uri=True, timeout=0.05)) as db:
            for watcher, subject, peer, side in db.execute("""
                    SELECT DISTINCT watcher, subject, peer, side FROM watches
                    WHERE side='sender' OR (side='receiver' AND opened!='')"""):
                if side == "sender":
                    watchers.setdefault(subject, set()).add((peer, watcher))
                else:
                    launches.setdefault(watcher, []).append(address(peer, subject))
    except sqlite3.Error as exc:
        raise OSError(str(exc)) from exc
    return launches, watchers


_LINKED_INDEX = stat_cache.FileCache(_linked_index, limit=4)


def linked_index(root):
    """Display only. Commands must still consult the owner's live evidence."""
    return _LINKED_INDEX.get(Path(root).absolute() / DB, ({}, {}))


def watched_from(root, subject, peer, watcher):
    """Whether chat `watcher` on linked computer `peer` has ever watched this run."""
    if not (Path(root) / DB).exists():
        return False
    with store(root) as db:
        return bool(db.execute("SELECT 1 FROM watches WHERE side='sender' AND subject=? AND peer=? AND watcher=?",
                               (subject, peer, watcher)).fetchone())


def merge_retried(root, run):
    """The user asked for another try at a merge, so if this one stops too, that is news again."""
    if not (Path(root) / DB).exists():
        return
    try:
        with store(root) as db:
            db.execute("""INSERT OR IGNORE INTO retried SELECT subject FROM watches
                WHERE subject=? AND side!='receiver' AND state='active' AND observed='merge-stopped'""", (run,))
    except STORE_ERRORS as exc:
        print(f"orc-ui: could not note a merge retry for its watches: {exc}", file=sys.stderr)


def split_address(value):
    if isinstance(value, str) and value.startswith("@"):
        computer, _, value = value[1:].partition(":")
        if not re.fullmatch("[0-9a-f]{16}", computer):
            raise ValueError("Use @computer:run-id for a linked run.")
    else:
        computer = ""
    if not run_relationships.valid_run_id(value):
        raise ValueError("Use a full run ID.")
    return computer, value


@contextlib.contextmanager
def store(root):
    with contextlib.closing(sqlite3.connect(Path(root) / DB, timeout=5)) as db, db:
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys=ON")
        db.execute("""CREATE TABLE IF NOT EXISTS watches (
            id TEXT PRIMARY KEY, watcher TEXT, subject TEXT, peer TEXT, side TEXT,
            project TEXT, opened TEXT, state TEXT, stage TEXT DEFAULT '', due REAL DEFAULT 0,
            completion TEXT DEFAULT '', observed TEXT DEFAULT '',
            issued INTEGER DEFAULT 0, received INTEGER DEFAULT 0, predecessor TEXT, recheck INTEGER DEFAULT 0)""")
        db.execute("CREATE INDEX IF NOT EXISTS watches_due ON watches(state, due)")
        db.execute("""CREATE TABLE IF NOT EXISTS wakeups (
            watch TEXT PRIMARY KEY REFERENCES watches(id) ON DELETE CASCADE)""")
        db.execute("CREATE TABLE IF NOT EXISTS retried (subject TEXT PRIMARY KEY)")
        db.execute("""CREATE TABLE IF NOT EXISTS events (
            watch TEXT REFERENCES watches(id) ON DELETE CASCADE,
            seq INTEGER, stage TEXT, completion TEXT, PRIMARY KEY(watch, seq))""")
        db.execute("""CREATE TABLE IF NOT EXISTS tells (
            watch TEXT REFERENCES watches(id) ON DELETE CASCADE,
            text TEXT, message TEXT, PRIMARY KEY(watch, text))""")
        db.execute("""CREATE TRIGGER IF NOT EXISTS retire_watch AFTER UPDATE OF state ON watches
            WHEN NEW.state IN ('done','stopped','stopping') BEGIN
                DELETE FROM events WHERE watch=NEW.id;
                DELETE FROM tells WHERE watch=NEW.id;
            END""")
        yield db


def wakes_chat(root, note):
    """Only the watching computer opts in. Check at delivery so unwatch also
    silences a milestone still in the inbox. Free-form tells have no sequence."""
    token, _, seq = (note.get("eventId") or "").partition(":")
    if not seq.isdecimal():
        return False
    with store(root) as db:
        row = db.execute("""SELECT peer, subject FROM watches JOIN wakeups ON watch=id
            WHERE id=? AND watcher=? AND side!='sender'""", (token, note["toRunId"])).fetchone()
        return bool(row and address(row["peer"], row["subject"]) == note["fromRunId"])


def forget(root, peer):
    # Keep the unlink request across restarts if SQLite is temporarily unavailable.
    marker = Path(root) / (DB + ".forget-" + peer)
    try:
        try:
            if (Path(root) / DB).exists():
                with store(root) as db:
                    db.execute("DELETE FROM watches WHERE peer=?", (peer,))
        finally:
            run_notes.forget_linked(root, address(peer, ""))
        marker.unlink(missing_ok=True)
    except STORE_ERRORS as exc:
        print(f"orc-ui: could not remove linked watches: {exc}", file=sys.stderr)
        marker.touch()


def listing(root, run, *, opened=False, warnings=None):
    try:
        if not (Path(root) / DB).exists():
            return []
        with store(root) as db:
            rows = db.execute("""SELECT * FROM watches WHERE (watcher=? AND side!='sender')
                OR (subject=? AND side='sender') ORDER BY rowid""", (run, run)).fetchall()
    except STORE_ERRORS:
        message = "Watch information is unavailable."
        if warnings is None:
            print(message, file=sys.stderr)
        else:
            warnings.append(message)
        return []
    result = {}
    for row in rows:
        receiving = row["side"] != "sender"
        other = address(row["peer"], row["subject"] if receiving else row["watcher"])
        if opened:
            # A run opened here is read from its own metadata.
            if row["opened"] and row["peer"]:
                stage = row["state"] if row["state"] in ("stopping", "stopped") else row["stage"] or row["state"]
                result[other] = {"runId": other, "kind": row["opened"], "title": "", "stage": stage}
        elif row["state"] in ("active", "pending"):
            # A previous watch may still be delivering its last note.
            result[other, receiving] = {"runId": other, "watching": receiving, "state": row["state"]}
    return list(result.values())


class Service:
    def __init__(self, root, link, meta, project_key, *, plan_builds=None, merge=None, runs_dir=None):
        self.root, self.link, self.meta, self.project_key = root, link, meta, project_key
        self.runs_dir = Path(runs_dir) if runs_dir is not None else Path(root) / "runs"
        self.machine = cloud_worker.machine_id(root)
        self.plan_builds, self.merge = plan_builds, merge

    def _completion(self, run, meta, stage):
        generation = run_lifecycle.watch_generation(self.runs_dir / run) if meta else ""
        return completion(meta or {}, stage, generation)

    def local_run(self, run):
        meta = run_notes.local_meta(self.meta, self.machine, run)
        if (meta.get("runId") != run or meta.get("route") == "orchestration-worker"
                or run_lifecycle.continuation_locked(meta)):
            raise ValueError("A watch needs a locally owned run outside a worker task.")
        return meta

    def _project(self, run, meta):
        return run_notes.local_project(run, meta, config_dir=self.root)

    def _stage(self, meta, observed=""):
        stage = milestone(meta)
        # A run stays at Ship while it waits to merge, so that alone says nothing about how the merge goes.
        if self.merge and (stage == "at-ship" or meta.get("status") in ("merging", "escalated")):
            merge = self.merge(meta)
            if merge == "merging":
                # Orc's own retries pass through here. Only one the user asks for (`merge_retried`) is news again.
                return "merge-stopped" if observed == "merge-stopped" else "building"
            return merge or stage
        if (self.plan_builds and meta.get("route") == "planning-session"
                and stage not in ("cancelled", "failed", "answered")):
            return self.plan_builds(meta) or stage
        return stage

    @classmethod
    def _covers(cls, db, prior, stage, finished):
        """Only the subject's Orc knows if an active watch has already ended offline."""
        if prior["state"] == "done":
            return bool(finished and prior["completion"] == finished)
        if prior["state"] != "active":
            return False
        if prior["observed"] not in ENDED:
            cls._observe(db, prior["id"], stage, finished)
            return True
        last = db.execute("SELECT completion FROM events WHERE watch=? AND seq=?",
                          (prior["id"], prior["issued"])).fetchone()
        return bool(last and last["completion"] == finished)

    @staticmethod
    def _subscribe(db, watcher, subject, peer, key, opened, prior):
        previous = prior["completion"] if prior and prior["state"] == "done" else ""
        predecessor = prior["id"] if prior and prior["state"] == "active" else None
        if prior:
            opened = prior["opened"] or opened
            db.execute("UPDATE watches SET opened=NULL, recheck=0 WHERE id=?", (prior["id"],))
        token = secrets.token_hex(16)
        side, state = ("receiver", "pending") if peer else ("local", "active")
        db.execute("""INSERT INTO watches
            (id, watcher, subject, peer, side, project, opened, state, completion, predecessor)
            VALUES (?,?,?,?,?,?,?,?,?,?)""",
                   (token, watcher, subject, peer, side, key, opened, state, previous, predecessor))
        return token

    def follow(self, watcher, target, key):
        """Keep hearing about a linked run whose merge this chat asked for. `key`
        is the run's project, as its own computer names it."""
        if not any(row["runId"] == target and row["watching"] for row in listing(self.root, watcher)):
            self.watch(watcher, target, opened="build", key=key)

    def watch(self, watcher, target, *, opened="", project=None, wake=False, key=""):
        computer, subject = split_address(target)
        owner = self.local_run(watcher)
        if owner.get("status") == "cancelled":
            raise ValueError("A cancelled run cannot watch another run.")
        project = project or (not key and self._project(watcher, owner))
        peer = ""
        if computer:
            found = self.link.find(computer)
            if not found or not self.link.enabled():
                raise ValueError("That computer is not linked.")
            peer = found["fingerprint"]
            key = key or self.project_key(project)
            if not key:
                raise ValueError("Linked runs need a shared project remote.")
        else:
            meta = self.local_run(subject)
            stage = self._stage(meta)
            # A run may open work in any project, and still hears how it goes.
            if watcher == subject or (not opened and self._project(subject, meta) != project):
                raise ValueError("Choose another run in the same project.")
        with store(self.root) as db:
            db.execute("BEGIN IMMEDIATE")
            prior = db.execute("""SELECT * FROM watches WHERE watcher=? AND subject=? AND peer=?
                AND side!='sender' ORDER BY rowid DESC LIMIT 1""", (watcher, subject, peer)).fetchone()
            if wake and prior and prior["state"] in ("active", "pending"):
                # A pending recheck can still reuse the original subscription.
                db.execute("""INSERT OR IGNORE INTO wakeups SELECT id FROM watches
                    WHERE id IN (?, ?) AND state IN ('active','pending')""", (prior["id"], prior["predecessor"]))
            if prior and peer and prior["state"] in ("pending", "active"):
                # A registration reply can be lost while the other Orc is already
                # collecting events. Resolve that registration before checking again.
                db.execute("UPDATE watches SET due=0, recheck=1 WHERE id=?", (prior["id"],))
                return "pending"
            finished = "" if computer else self._completion(subject, meta, stage)
            if prior and not computer and self._covers(db, prior, stage, finished):
                return prior["stage"] or prior["state"]
            token = self._subscribe(db, watcher, subject, peer, key, opened, prior)
            if wake:
                db.execute("INSERT INTO wakeups VALUES (?)", (token,))
            if not peer:
                self._observe(db, token, stage, finished)
        return "pending" if peer else "active"

    def command(self, data):
        run, target, action = data.get("runId"), data.get("to"), data.get("action")
        if action == "watch":
            return {"state": self.watch(run, target, wake=data.get("wake") is True)}
        computer, other = split_address(target)
        meta = self.local_run(run)
        with store(self.root) as db:
            if action == "unwatch":
                db.execute("""DELETE FROM wakeups WHERE watch IN (SELECT id FROM watches
                    WHERE watcher=? AND subject=? AND substr(peer,1,16)=? AND side!='sender')""", (run, other, computer))
                db.execute("""UPDATE watches SET state=CASE WHEN state='done' THEN state
                    WHEN peer='' THEN 'stopped' ELSE 'stopping' END, recheck=0, due=0
                    WHERE watcher=? AND subject=? AND substr(peer,1,16)=? AND side!='sender'
                    AND (state IN ('pending','active') OR recheck=1)""", (run, other, computer))
                return {"state": "stopped"}
            if action != "tell" or not computer or meta.get("status") in run_lifecycle.SETTLED:
                raise ValueError("Only an active run can send a linked FYI.")
            text = run_notes.clean_text(data.get("text"))
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("""SELECT * FROM watches WHERE state='active' AND substr(peer,1,16)=?
                AND ((side='sender' AND subject=? AND watcher=?) OR
                     (side='receiver' AND watcher=? AND subject=?))
                ORDER BY EXISTS(SELECT 1 FROM tells WHERE watch=watches.id AND text=?) DESC,
                         rowid DESC LIMIT 1""", (computer, run, other, run, other, text)).fetchone()
            if not row:
                raise ValueError("No active watch connects these runs. Check orc-note list.")
            # A lost reply belongs to the original watch even if the other run
            # started watching back before this retry.
            db.execute("INSERT OR IGNORE INTO tells VALUES (?,?,?)", (row["id"], text, secrets.token_hex(16)))
            message, = db.execute("SELECT message FROM tells WHERE watch=? AND text=?", (row["id"], text)).fetchone()
            receipt = Path(self.root) / (DB + ".ack-" + message)
            if receipt.exists():
                message = secrets.token_hex(16)
                db.execute("UPDATE tells SET message=? WHERE watch=? AND text=?", (message, row["id"], text))
        result = self._post(row, "tell", text=text, message=message)
        retired = False
        try:
            with store(self.root) as db:
                deleted = db.execute("DELETE FROM tells WHERE watch=? AND message=?", (row["id"], message))
                # The peer has acknowledged this ID. History is optional and
                # must never roll back removal of the retry identity.
                db.commit()
                retired = True
                if deleted.rowcount:
                    db.execute("BEGIN IMMEDIATE")
                    if db.execute("SELECT 1 FROM watches WHERE id=?", (row["id"],)).fetchone():
                        run_notes.watch_note(self.root, run, target, text, row["id"] + message, sent=True)
            return {"noteId": result.get("noteId")}
        except STORE_ERRORS:
            if not retired:
                # SQLite could not forget this retry ID. Remember the acknowledgement
                # outside it so even a restarted sender uses a fresh ID next time.
                try:
                    (Path(self.root) / (DB + ".ack-" + message)).touch(mode=0o600)
                except OSError:
                    raise peer_link.LinkError(503, "The FYI arrived but its receipt could not be saved. "
                                              "Retry the same text to confirm it before sending it again.")
            return {"noteId": result.get("noteId"),
                    "warning": "The FYI was delivered but could not be saved to local history."}

    def _post(self, row, action, **fields):
        peer = row["peer"]
        if not self.link.enabled() or not self.link.peer(peer) or not self.link.is_online(peer):
            raise peer_link.LinkError(503, "That computer is offline. Try again when it reconnects.")
        status, result = self.link.orc_request("POST", LINKED, {"action": action, "id": row["id"], **fields},
                                               timeout=4, fingerprint=peer)
        if status >= 400 or not isinstance(result, dict) or result.get("ok") is not True:
            # A link or service refusal can be temporary. Only the watch handler
            # can retire a subscription, even if the transport also returns a 4xx.
            rejected = status == 400 and isinstance(result, dict) and result.get("code") == REJECTED
            raise peer_link.LinkError(status if status >= 400 else 503, "The other Orc did not accept the note.",
                                      rejected=rejected or (action == "watch" and status == 404))
        return result

    def linked(self, peer, data):
        """The admitted tunnel supplies peer. The saved pair supplies both ends of every message."""
        token, action = data.get("id"), data.get("action")
        if not isinstance(token, str) or not re.fullmatch("[a-f0-9]{32}", token):
            raise ValueError("Invalid watch ID.")
        if action == "watch":
            subject, watcher, key = data.get("subject"), data.get("watcher"), data.get("project")
            if (not run_relationships.valid_run_id(watcher) or not run_relationships.valid_run_id(subject)
                    or not isinstance(key, str) or not key):
                raise ValueError("Invalid linked watch.")
            try:
                meta = self.local_run(subject)
            except ValueError:
                meta = None
            if meta and self.project_key(self._project(subject, meta)) != key:
                raise ValueError("Linked watches need the same project.")
            stage = self._stage(meta) if meta else "unavailable"
            with store(self.root) as db:
                db.execute("BEGIN IMMEDIATE")
                if not self.link.peer(peer):
                    raise ValueError("That computer is no longer linked.")
                existing = db.execute("SELECT * FROM watches WHERE id=?", (token,)).fetchone()
                if existing:
                    if (existing["watcher"], existing["subject"], existing["peer"], existing["side"],
                            existing["project"]) != (watcher, subject, peer, "sender", key):
                        raise ValueError("The watch does not match.")
                    return {}
                finished = self._completion(subject, meta, stage)
                if meta and data.get("previous") and data["previous"] == finished:
                    return {"unchanged": stage}
                predecessor = data.get("predecessor")
                if predecessor is not None:
                    if not isinstance(predecessor, str):
                        raise ValueError("Invalid previous watch.")
                    prior = db.execute("""SELECT * FROM watches WHERE id=? AND watcher=? AND subject=?
                        AND peer=? AND side='sender' AND project=?""",
                                       (predecessor, watcher, subject, peer, key)).fetchone()
                    if not prior:
                        raise ValueError("The previous watch does not match.")
                    # Only the old subscription reports a disappearance. Its
                    # queued completion, if any, takes precedence.
                    if self._covers(db, prior, stage, finished) or not meta:
                        return {"reused": True}
                if not meta:
                    raise ValueError("That run is unavailable.")
                db.execute("""INSERT INTO watches (id, watcher, subject, peer, side, project, state, predecessor)
                    VALUES (?,?,?,?,'sender',?,'active',?)""", (token, watcher, subject, peer, key, predecessor))
                self._observe(db, token, stage, finished)
            return {}
        with store(self.root) as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT * FROM watches WHERE id=? AND peer=?", (token, peer)).fetchone()
            if not row or not self.link.peer(peer):
                raise ValueError("Unknown watch.")
            if action == "check" and row["side"] == "sender" and row["state"] == "active":
                return {}
            if action == "stop" and row["side"] == "sender":
                db.execute("UPDATE watches SET state='stopped' WHERE id=?", (token,))
                return {}
            if action == "event" and row["side"] == "receiver":
                self._receive(db, row, data.get("seq"), data.get("stage"), data.get("completion", ""))
                return {}
            # A message on the authenticated pair also acknowledges registration.
            confirms = row["side"] == "receiver" and row["state"] == "pending"
            if action != "tell" or (row["state"] != "active" and not confirms):
                raise ValueError("No active watch.")
            sender, target = row["subject"], row["watcher"]
            if row["side"] == "sender":
                sender, target = target, sender
            message = data.get("message")
            status = self.local_run(target).get("status")
            # A run hears from the runs it opened after it has finished.
            hears = row["side"] == "receiver" and row["opened"] and status != "cancelled"
            if (status in run_lifecycle.SETTLED and not hears or not isinstance(message, str)
                    or not re.fullmatch("[a-f0-9]{32}", message)):
                raise ValueError("The run cannot take this note.")
            note = run_notes.watch_note(self.root, address(peer, sender), target, data.get("text"), token + message)
            if confirms:
                db.execute("UPDATE watches SET state='active', due=0 WHERE id=?", (token,))
            return {"noteId": note["id"]}

    def _receive(self, db, row, seq, stage, finished):
        if type(seq) is not int or seq < 1 or seq > row["received"] + 1:
            raise ValueError("Invalid event sequence.")
        if seq <= row["received"]:
            return
        if not isinstance(finished, str) or (finished and not re.fullmatch("[a-f0-9]{64}", finished)):
            raise ValueError("Invalid run completion.")
        if not isinstance(stage, str) or stage not in READY and stage not in ENDED and stage != "building":
            raise ValueError("Unknown run milestone.")
        if row["state"] not in ("active", "pending") or self.local_run(row["watcher"]).get("status") == "cancelled":
            raise ValueError("Watch stopped.")
        if stage != "building":
            sender = address(row["peer"], row["subject"])
            text = READY.get(stage) or ENDED[stage]
            run_notes.watch_note(self.root, sender, row["watcher"], text, f"{row['id']}:{seq}",
                                 opened=bool(row["opened"]))
        self._record(db, row, seq, stage, finished)

    @staticmethod
    def _record(db, row, seq, stage, finished):
        state = "stopped" if stage == "unavailable" else "done" if stage in ENDED else "active"
        due = time.time() + CHECK_INTERVAL if row["side"] == "receiver" and state == "active" else 0
        db.execute("""UPDATE watches SET stage=?, state=?, received=?, completion=?, due=?
            WHERE id=? AND state IN ('active','pending')""", (stage, state, seq, finished, due, row["id"]))
        db.execute("DELETE FROM events WHERE watch=? AND seq=?", (row["id"], seq))

    @staticmethod
    def _observe(db, token, stage, finished):
        # Record transitions, including a silent return to work. A new visit to
        # the same gate gets a new sequence number. Retries retain the old one.
        row = db.execute("SELECT observed, issued FROM watches WHERE id=? AND state='active'", (token,)).fetchone()
        if not row or row["observed"] in ENDED:
            return
        if not stage:
            if not row["observed"]:
                return
            stage = "building"
        if row["observed"] != stage:
            seq = row["issued"] + 1
            db.execute("INSERT INTO events VALUES (?,?,?,?)", (token, seq, stage, finished))
            db.execute("UPDATE watches SET observed=?, issued=? WHERE id=?", (stage, seq, token))

    def _step(self, row, events):
        if row["state"] == "stopping":
            self._post(row, "stop")
            return "stopped"
        if row["side"] != "sender":
            try:
                cancelled = self.local_run(row["watcher"]).get("status") == "cancelled"
            except ValueError:
                cancelled = True
            if cancelled:
                return "stopping" if row["peer"] else "stopped"
        if row["side"] == "receiver":
            try:
                if row["state"] == "active":
                    if row["due"] > time.time():
                        return None
                    # Confirm quiet subscriptions without polling the run's state.
                    self._post(row, "check")
                    return "active"
                reply = self._post(row, "watch", watcher=row["watcher"], subject=row["subject"],
                                   project=row["project"], previous=row["completion"], predecessor=row["predecessor"])
            except peer_link.LinkError as error:
                if not error.data.get("rejected"):
                    raise
                self._receive_local(row, row["received"] + 1, "unavailable", "")
                return None
            if row["predecessor"] and reply.get("reused") is True:
                with store(self.root) as db:
                    removed = db.execute("DELETE FROM watches WHERE id=? AND state='pending'", (row["id"],))
                    if removed.rowcount and row["opened"]:
                        db.execute("UPDATE watches SET opened=? WHERE id=?", (row["opened"], row["predecessor"]))
                return None
            stage = reply.get("unchanged")
            if row["completion"] and isinstance(stage, str) and stage in ENDED:
                with store(self.root) as db:
                    self._record(db, row, 0, stage, row["completion"])
                return None
            return "active"

        for seq, stage, finished in events:
            if row["side"] == "sender":
                hello = self.link.hello_of(row["peer"]) or {}
                # An Orc from before this milestone would reject it and end the watch.
                known = stage != "merge-stopped" or hello.get(peer_link.RUN_CONTROL_CAPABILITY)
                self._post(row, "event", seq=seq, stage=stage if known else "building", completion=finished)
                with store(self.root) as db:
                    self._record(db, row, seq, stage, finished)
            else:
                self._receive_local(row, seq, stage, finished)
        return None

    def _receive_local(self, row, seq, stage, finished):
        with store(self.root) as db:
            db.execute("BEGIN IMMEDIATE")
            current = db.execute("SELECT * FROM watches WHERE id=?", (row["id"],)).fetchone()
            if current:
                self._receive(db, current, seq, stage, finished)

    def _collect(self):
        """Save observations for every run before the first network wait, even during backoff."""
        now = time.time()
        with store(self.root) as db:
            rechecks = "SELECT * FROM watches WHERE recheck=1 AND state IN ('active','done')"
            if db.execute(rechecks).fetchone():
                db.execute("BEGIN IMMEDIATE")
                for prior in db.execute(rechecks).fetchall():
                    token = self._subscribe(db, prior["watcher"], prior["subject"], prior["peer"],
                                            prior["project"], prior["opened"], prior)
                    db.execute("INSERT INTO wakeups SELECT ? FROM wakeups WHERE watch=?", (token, prior["id"]))
            rows = db.execute("""SELECT * FROM watches WHERE state IN ('active','pending','stopping')
                AND (due<=? OR state='active')""", (now,)).fetchall()
            retried = {row["subject"] for row in db.execute("SELECT subject FROM retried")}
            for row in rows:
                if row["state"] != "active" or row["side"] == "receiver":
                    continue
                try:
                    meta = self.local_run(row["subject"])
                except ValueError:
                    meta = None
                try:
                    observed = "" if row["subject"] in retried else row["observed"]
                    stage = self._stage(meta, observed) if meta is not None else "unavailable"
                except OSError:
                    continue
                if stage or row["observed"]:
                    self._observe(db, row["id"], stage, self._completion(row["subject"], meta, stage))
            # A retry is spent once its watches have seen the merge leave the stop.
            db.execute("""DELETE FROM retried WHERE subject NOT IN (SELECT subject FROM watches
                WHERE side!='receiver' AND state='active' AND observed='merge-stopped')""")
            pending = {}
            # Observe the new round immediately, but drain older completions first.
            events = db.execute("""SELECT watch, seq, events.stage, events.completion FROM events
                JOIN watches ON watches.id=events.watch WHERE state='active' AND due<=?
                AND NOT EXISTS (SELECT 1 FROM watches older
                    WHERE older.id=watches.predecessor AND older.state='active')
                ORDER BY watch, seq""", (now,))
            for token, seq, stage, finished in events:
                pending.setdefault(token, []).append((seq, stage, finished))
        return [(row, pending.get(row["id"], ())) for row in rows
                if row["due"] <= now or row["side"] == "receiver"]

    def sweep(self):
        """Run on the app's group sweep, including after a restart or a missed acknowledgement."""
        if not (Path(self.root) / DB).exists():
            return
        try:
            for marker in Path(self.root).glob(DB + ".forget-*"):
                forget(self.root, marker.name.split(".forget-")[-1])
            for receipt in Path(self.root).glob(DB + ".ack-*"):
                with contextlib.suppress(*STORE_ERRORS):
                    with store(self.root) as db:
                        db.execute("DELETE FROM tells WHERE message=?", (receipt.name.split(".ack-")[-1],))
                    receipt.unlink(missing_ok=True)
            batch = self._collect()
        except STORE_ERRORS as exc:
            print(f"orc-ui: could not read run watches: {exc}", file=sys.stderr)
            return
        for row, events in batch:
            due = 0
            try:
                state = self._step(row, events)
                if state == "active" and row["side"] == "receiver":
                    due = time.time() + CHECK_INTERVAL
            except peer_link.LinkError as error:
                if not error.data.get("rejected"):
                    state, due = row["state"], time.time() + 30
                else:
                    state = "stopped"
            except ValueError:
                state = "stopped"
            except STORE_ERRORS:
                # An unreadable inbox must not lose the event or block the other watches.
                state, due = row["state"], time.time() + 30
            if state:
                with store(self.root) as db:
                    db.execute("UPDATE watches SET state=?, due=? WHERE id=? AND state=?",
                               (state, due, row["id"], row["state"]))
