"""Opt-in notifications from settled run transitions and approved vault rules."""
from contextlib import contextmanager, ExitStack
import fcntl
import json
import os
import queue
import re
import secrets
import time
import sys
import threading
from urllib.parse import quote

import run_unread


LABELS = {"attention": "Input is needed", "plan": "Plan is ready", "answered": "Question answered",
          "ship": "Ready to merge", "finished": "Run finished", "merged": "Merged"}
LIMIT = 50


# Vault alerts start on: unlike run alerts, Settings saves them switched off.
VAULT_LABELS = {"vaultReady": "Vault is ready", "vaultProposal": "Vault proposal waiting"}


def vault_alert_on(settings, kind):
    return kind in VAULT_LABELS and settings.get(kind) is not False


def review_prompts_on(settings):
    """The pop-ups that bring a run's next press, such as a review round's
    buttons, Start run or Ship, to whichever run is open
    (ui/js/review-prompts.js). They start on too."""
    return settings.get("reviewPrompts") is not False


def push_gate(event, meta):
    """The commit whose push ``event`` waits for, or None when it says anything
    more than that the run stopped to have its review fixes pushed. The pop-up
    with Push on it (ui/js/review-prompts.js) says that once for each commit."""
    feedback = meta.get("prFeedback") or {}
    if (event and event[0] == "attention" and feedback.get("state") == "awaiting-push"
            and all(key.startswith("gate:") or key == "pr-update" for key in event[1])):
        return feedback.get("commit") or feedback.get("round") or ""
    return None


# An alert's identity for a reply to a follow-up on a finished run.
REPLY = ("reply-to-follow-up",)

# While someone is at the computer, a finished run's phone alert waits this long
# to be read there first. Input this recent counts as being there.
HOLD_SECONDS = 120

# What the user's own press leaves on a run that settles once it lands.
SETTLE_PRESSES = ("settleAfterMerge", "settleAfterReview")


def has_finish_notice(event, meta):
    """The page says this ending itself, with Undo and the next run
    (ui/js/finish-notice.js)."""
    return event[0] in ("merged", "finished") and any(meta.get(mark) is True for mark in SETTLE_PRESSES)


def only_finished(event, meta):
    """Whether this alert says only that a run finished, with nothing left that
    needs you: no steps to do, failed deploy or news on its pull request."""
    return ((event[0] in ("finished", "merged", "answered") or event[1][:1] == REPLY)
            and not any(visible and not key.startswith(run_unread.RESULT)
                        for key, visible in run_unread.actions(meta, meta.get("status"))))


def choices(config):
    ui = config.get("ui") if isinstance(config, dict) else None
    saved = ui.get("eventAlerts") if isinstance(ui, dict) else None
    return saved if isinstance(saved, dict) else {}


def watching(settings, linked=False):
    return linked or any(settings.get(key) is True for key in LABELS)


def lifecycle_event(event, meta):
    kind = event[0]
    if kind == "attention":
        if event[1][:1] == REPLY:
            return None
        if (meta.get("headlessTurn") or {}).get("outcome") == "failed" and any(
                action.startswith("turn:") for action in event[1]):
            return "failed"
    return {"finished": "completed", "answered": "completed", "ship": "attention"}.get(kind, kind)


def run_event(meta, previous):
    """One visible result, with the identity of the request it belongs to."""
    status = meta.get("status")
    phase = meta.get("phase")
    if (not status or status == "cancelled" or meta.get("mergeQueued") or meta.get("runPause")
            or (meta.get("focusQueue") or {}).get("paused") or meta.get("route") == "orchestration-worker"):
        return None
    if status == "failed":
        return ("failed",)
    if meta.get("pendingQuestion") or meta.get("secretRequestIds"):
        requests = tuple(key for key, visible in run_unread.actions(meta, status)
                         if visible and key.startswith(("question:", "secret:")))
        if requests:
            return "attention", requests
    # The sidebar temporarily projects an open gate as running during a reply.
    # Keep the same gate claimed until it changes or closes.
    if meta.get("sessionActivity") == "running" or meta.get("postMergePending") or meta.get("tasksRunning"):
        if previous and previous[0] == "attention" and previous[1][:1] == REPLY:
            return previous
        if previous and previous[0] in ("plan", "ship", "merged", "finished") and previous[1] == phase:
            return previous
        return None
    if status == "complete" and meta.get("outcome") == "question":
        return "answered", (meta.get("headlessTurn") or {}).get("turn")
    latest = run_unread.result(meta, status)
    if latest:
        # A finished run that comes back again answered a follow-up.
        replied = bool(previous) and previous[0] == "attention" and tuple(previous[1][:1]) == REPLY
        if previous and (replied or previous[0] in ("merged", "finished")):
            if (previous[1][-1] if replied else previous[-1]) != latest:
                return "attention", REPLY + (latest,)
            if replied:
                return previous
        return ("merged" if status != "complete" else "finished"), phase, latest
    if status == "awaiting-gate":
        if phase in ("ship", "ship-review"):
            return "ship", phase
        if phase == "plan" or (phase == "planning" and (meta.get("planning") or {}).get("state") == "complete"):
            progress = meta.get("planProgress") or {}
            if progress.get("addedWork") and not meta.get("planRevising"):
                if any(row.get("state") == "launching" and row.get("mode") != "orc-plan-session"
                       for row in meta.get("relationshipChildren") or [] if isinstance(row, dict)):
                    return None
                return "plan", phase, progress["steps"]
            if meta.get("planRevising") or any(
                    child.get("state") == "launched" and child.get("childRunId") and child.get("mode") != "orc-plan-session"
                    for child in meta.get("relationshipChildren") or [] if isinstance(child, dict)):
                return None
            return "plan", phase
    if (meta.get("mergeConflict") or {}).get("resolutionPending"):
        return None
    actions = tuple(key for key, visible in run_unread.actions(meta, status) if visible)
    return ("attention", actions) if actions else None


def client_alert(item):
    """Only the desktop knows about a saved download or a plugin's browser
    alert. Never take an automation's actions or a waiting post from a page."""
    if not isinstance(item, dict) or not re.fullmatch(r"app-[a-f0-9-]{32,64}", str(item.get("id"))):
        raise ValueError
    row = dict(id=item["id"], ts=time.time())
    if item.get("kind") == "download":
        name, path, size = item.get("name"), item.get("path"), item.get("size")
        if not (isinstance(name, str) and name and isinstance(path, str) and path.startswith("/")
                and os.path.basename(path) == name and type(size) is int and 0 <= size <= 2**53):
            raise ValueError
        return dict(row, kind="download", name=name, path=path, size=size)
    if not all(isinstance(item.get(k, ""), str) for k in ("title", "message", "url", "detail")):
        raise ValueError
    if not ("title" in item and "message" in item and re.match(
            r"#|https://github\.com/[\w.-]+/[\w.-]+/(?:pull|actions|commit)/", item.get("url", ""))):
        raise ValueError
    return dict(row, title=item["title"], message=item["message"], url=item["url"], detail=item.get("detail", ""))


class Notifications:
    """One observer per server. The first snapshot establishes a quiet baseline."""

    def __init__(self, broadcast, push, linked=lambda: False, *, path=None, save=None):
        self.linked = linked
        self.path, self.save = path, save
        self.memory = {}
        self.broadcast = broadcast
        self.push = push
        self.previous = None
        self.notified_plan_sizes = {}
        self.push_gates = {}
        self.outbox = queue.Queue(maxsize=64)
        self.lock = threading.Lock()
        self.sending = False
        self.input_at = self.phone_message_at = 0

    def observe(self, rows, settings, on_transition=None, listed=lambda _run_id: True,
                settles=lambda _run_id, _meta: True, gate_pop_up=lambda _run_id, _meta: False):
        """``listed`` says whether a run is off the Settled shelf, where no
        pop-up comes for it, and ``gate_pop_up`` whether a finished plan or
        build brings one of its own. ``settles`` says whether a run your press
        finished has nothing left to hold it in the list, so its own notice
        is on the way."""
        previous = self.previous
        current, pending = {}, []
        for row in rows:
            name, meta = row["id"], row["meta"]
            old = previous.get(name) if previous else None
            event = run_event(meta, old)
            current[name] = event
            push = push_gate(event, meta)
            has_pop_up = push is not None and self.push_gates.get(name) != push
            if has_pop_up:
                self.push_gates[name] = push
            # A revision can briefly disappear while editing or retrying a launch.
            if event and event[0] == "plan" and len(event) == 3:
                if self.notified_plan_sizes.get(name) == event[2]:
                    continue
                self.notified_plan_sizes[name] = event[2]
            if previous is None or not event or event == old:
                continue
            if on_transition and (kind := lifecycle_event(event, meta)):
                on_transition(kind, name, meta)
            if event[0] not in LABELS:
                continue
            enabled = settings.get(event[0]) is True
            if not enabled and not self.linked():
                continue
            has_pop_up = has_pop_up or (event[0] in ("plan", "ship") and gate_pop_up(name, meta))
            prompt = has_pop_up and review_prompts_on(settings) and listed(name)
            message = "Replied" if event[0] == "attention" and event[1][:1] == REPLY else LABELS[event[0]]
            title, url = meta.get("title") or name, "#" + quote(name, safe="")
            if enabled:
                pending.append((title, message, url, prompt or has_finish_notice(event, meta) and settles(name, meta),
                                only_finished(event, meta)))
            elif event[0] == "merged" or prompt:
                # Linked computers choose whether to show these independently of local pop-ups.
                self.remember(title, message, url)
        self.notified_plan_sizes = {name: size for name, size in self.notified_plan_sizes.items()
                                    if name in current}
        self.push_gates = {name: push for name, push in self.push_gates.items() if name in current}
        self.previous = current
        for title, message, url, quiet, can_wait in pending:
            if not can_wait:
                self._drop_held(url, time.time())  # This alert is newer news of the same run.
            self.send(title, message, url, settings, quiet=quiet, can_wait=can_wait)

    def _read(self):
        if not self.path:
            return self.memory
        try:
            with open(self.path) as f:
                state = json.load(f)
            return state if isinstance(state, dict) else {}
        except (FileNotFoundError, ValueError):
            return {}

    @contextmanager
    def _edit(self):
        # Read under the lock, even when an older window started the request.
        # Two Orc processes can briefly share the run store during a restart.
        with self.lock, ExitStack() as stack:
            if self.path:
                os.makedirs(os.path.dirname(self.path), mode=0o700, exist_ok=True)
                guard = stack.enter_context(open(self.path + ".lock", "a"))
                fcntl.flock(guard, fcntl.LOCK_EX)
            state = self._read().copy()
            yield state
            state["revision"] = state.get("revision", 0) + 1
            if not self.path:
                self.memory = state
            elif not self.save(self.path, state):
                raise OSError("Could not save notifications")

    def remember(self, title, message, url, detail="", *, event=None, event_id=None):
        # Only the source computer can act on a prompt or an automation. A
        # linked-only summary must never switch on its local counterpart.
        row = dict(id=event_id or secrets.token_hex(12), ts=time.time(), title=title,
                   message=message, url=url, detail=detail or "")
        linked = event is None or self.linked()
        try:
            with self._edit() as state:
                if linked:
                    state["linked"] = [row, *state.get("linked", [])[:LIMIT - 1]]
                if event is not None and dict(state.get("marks", [])).get("self:" + row["id"]) != "remove":
                    local = dict(row, design=event["design"]) if "design" in event else row
                    state["rows"] = [local, *state.get("rows", [])[:LIMIT - 1]]
            if event is not None:
                event.update(id=row["id"], ts=row["ts"], revision=state["revision"])
        except (OSError, ValueError) as error:
            # A full disk must not stop live delivery or a phone alert.
            print("Orc could not keep a notification: %s" % error, file=sys.stderr)

    def linked_alerts(self):
        return self._read().get("linked", [])

    def inbox(self, *, marks_only=False):
        state = self._read()
        marks = dict(state.get("marks", []))
        if marks_only:
            # A switched window reads the summaries through the existing link,
            # never this computer's local rows, file paths or action buttons.
            shared = {"self:" + row["id"] for row in state.get("linked", [])}
            marks = {k: v for k, v in marks.items() if not k.startswith("self:") or k in shared}
        return dict(revision=state.get("revision", 0), marks=marks,
                    rows=[] if marks_only else state.get("rows", []))

    def change(self, data, *, marks_only=False):
        action, keys = data.get("action"), data.get("keys")
        if action == "add" and not marks_only:
            items = data.get("items")
            if not isinstance(items, list) or not 1 <= len(items) <= LIMIT:
                raise ValueError
            additions = [client_alert(item) for item in items]
        elif (action not in ("read", "unread", "remove") or not isinstance(keys, list) or not keys
              or not all(isinstance(k, str) and re.fullmatch(r"(?:self|[0-9a-f]{16}):[\w.-]{1,128}", k) for k in keys)):
            raise ValueError
        with self._edit() as state:
            rows = state.get("rows", [])
            marks = dict(state.get("marks", []))
            if action == "add":
                # Another window may have reported, read or dismissed it first.
                known = {r["id"] for r in rows}
                for row in additions:
                    if row["id"] not in known and marks.get("self:" + row["id"]) != "remove":
                        rows = [row, *rows[:LIMIT - 1]]
                        known.add(row["id"])
                state["rows"] = rows
            else:
                shared = {"self:" + r["id"] for r in state.get("linked", [])}
                for key in keys:
                    if marks_only and key.startswith("self:") and key not in shared:
                        raise ValueError
                    # A late read or a stale feed must not revive a dismissal.
                    if marks.get(key) == "remove":
                        continue
                    marks.pop(key, None)
                    if action != "unread":
                        marks[key] = action
                if action == "remove":
                    state["rows"] = [r for r in rows if marks.get("self:" + r["id"]) != "remove"]
                # Keep marks for the current lists plus a bounded tail for
                # sleeping computers and repeated client reports.
                keep = shared | {"self:" + r["id"] for r in rows}
                state["marks"] = [(k, v) for i, (k, v) in enumerate(marks.items()) if k in keep or i >= len(marks) - 1000]
        self.broadcast({"type": "notification-inbox", "revision": state["revision"]})

    def send(self, title, message, url, settings, detail="", quiet=False, design=None, ask=None, *, event_id=None,
             can_wait=False):
        """``quiet`` goes to the bell's list with no pop-up on the page, which
        has one of its own for it. The phone is told either way. ``design`` is
        how somebody laid their automation's notification out (Automations'
        notices.py): the page draws it, and its ``phone``, when it has one,
        decides over Settings' switch. ``ask`` is the request for review whose
        buttons its pop-up brings (ui/js/review-prompts.js). ``can_wait`` lets
        the phone's copy wait while somebody is at the computer."""
        event = {"type": "notification", "title": title, "message": message, "url": url}
        if detail:
            event["detail"] = detail
        if quiet:
            event["quiet"] = True
        if ask:
            event["ask"] = ask
        phone = settings.get("phone") is True
        if design:
            event["design"] = {key: value for key, value in design.items() if key != "phone"}
            phone = design.get("phone", phone)
        # Automations owns waiting posts locally. A linked computer still
        # gets the same plain summary, never the action itself.
        if design and design.get("post"):
            if self.linked():
                self.remember(title, message, url, detail)
        else:
            self.remember(title, message, url, detail, event=event, event_id=event_id)
        self.broadcast(event)
        if not phone:
            return
        text = message + " " + detail if detail else message
        if can_wait:
            if settings.get("phoneHold") is not False and self._hold(title, text, url):
                return
            self._drop_held(url, time.time())  # This one replaces it.
        self._push(title, text, url)

    def note_presence(self, run_id, idle, phone):
        """A page's beat: the run it shows and the seconds since its last input,
        None before any. An open run on the computer counts as read only with
        input since it finished, because a focused window can sit unattended."""
        now = time.time()
        if phone:
            used = now
        elif idle is None:
            return
        else:
            used = now - idle
            self.input_at = max(self.input_at, used)
        if run_id:
            self._drop_held("#" + quote(run_id, safe=""), used)

    def note_phone_message(self):
        """Somebody wrote from a phone, so they left the computer until it is used again."""
        self.phone_message_at = time.time()

    def _hold(self, title, text, url):
        now = time.time()
        if self.input_at <= max(now - HOLD_SECONDS, self.phone_message_at):
            return False
        try:
            # Kept on disk: leaving the computer is also when Orc restarts to update.
            with self._edit() as state:
                held = {row["url"]: row for row in state.get("held", [])}
                # A run that finishes again unread keeps the first alert's time.
                due = held[url]["due"] if url in held else now + HOLD_SECONDS
                held[url] = dict(title=title, text=text, url=url, at=now, due=due)
                state["held"] = list(held.values())
        except (OSError, ValueError) as error:
            print("Orc could not hold a phone alert: %s" % error, file=sys.stderr)
            return False
        return True

    def _take_held(self, wanted):
        """Remove and return the held alerts ``wanted`` picks. Another Orc
        process can share the file, and only the one that removes a row sends it."""
        if not any(map(wanted, self._read().get("held", []))):
            return []
        with self._edit() as state:
            held = state.get("held", [])
            state["held"] = [row for row in held if not wanted(row)]
        return [row for row in held if wanted(row)]

    def _drop_held(self, url, seen_at):
        try:
            self._take_held(lambda row: row["url"] == url and row["at"] <= seen_at)
        except (OSError, ValueError) as error:
            print("Orc could not drop a held phone alert: %s" % error, file=sys.stderr)

    def release_held(self, settings):
        """Send the held alerts nobody read in time. The watch loop calls this."""
        now = time.time()
        # A clock that moved back must not hold an alert for longer.
        for row in self._take_held(lambda row: not 0 < row["due"] - now <= HOLD_SECONDS):
            if settings.get("phone") is True:
                self._push(row["title"], row["text"], row["url"])

    def _push(self, title, text, url):
        # Network calls must never hold a vault's build lock or delay the next run scan.
        with self.lock:
            try:
                self.outbox.put_nowait((title, text, url))
            except queue.Full:
                print("Orc phone notifications are backed up. Dropped an alert.", file=sys.stderr)
                return
            if not self.sending:
                self.sending = True
                threading.Thread(target=self._deliver, daemon=True, name="orc-alerts").start()

    def _deliver(self):
        while True:
            with self.lock:
                try:
                    title, message, url = self.outbox.get_nowait()
                except queue.Empty:
                    self.sending = False
                    return
            try:
                self.push(title, message, url=url, thread=url)
            except Exception as error:
                print("Orc phone notification failed: %s" % error, file=sys.stderr)
