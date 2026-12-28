"""Opt-in notifications from settled run transitions and approved vault rules."""
from collections import deque
import queue
import secrets
import time
import sys
import threading
from urllib.parse import quote

import run_unread


LABELS = {"attention": "Input is needed", "plan": "Plan is ready", "answered": "Question answered",
          "ship": "Ready to merge", "finished": "Run finished", "merged": "Merged"}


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

# What the user's own press leaves on a run that settles once it lands.
SETTLE_PRESSES = ("settleAfterMerge", "settleAfterReview")


def has_finish_notice(event, meta):
    """The page says this ending itself, with Undo and the next run
    (ui/js/finish-notice.js)."""
    return event[0] in ("merged", "finished") and any(meta.get(mark) is True for mark in SETTLE_PRESSES)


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


class Notifications:
    """One observer per server. The first snapshot establishes a quiet baseline."""

    def __init__(self, broadcast, push, linked=lambda: False):
        self.linked = linked
        self.recent = deque(maxlen=50)
        self.broadcast = broadcast
        self.push = push
        self.previous = None
        self.notified_plan_sizes = {}
        self.push_gates = {}
        self.outbox = queue.Queue(maxsize=64)
        self.lock = threading.Lock()
        self.sending = False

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
                pending.append((title, message, url, prompt or has_finish_notice(event, meta) and settles(name, meta)))
            elif event[0] == "merged" or prompt:
                # Linked computers choose whether to show these independently of local pop-ups.
                self.remember(title, message, url)
        self.notified_plan_sizes = {name: size for name, size in self.notified_plan_sizes.items()
                                    if name in current}
        self.push_gates = {name: push for name, push in self.push_gates.items() if name in current}
        self.previous = current
        for title, message, url, quiet in pending:
            self.send(title, message, url, settings, quiet=quiet)

    def remember(self, title, message, url, detail=""):
        # Only the source computer can act on a prompt or an automation.
        with self.lock:
            self.recent.appendleft(dict(id=secrets.token_hex(12), ts=time.time(), title=title,
                                        message=message, url=url, detail=detail or ""))

    def linked_alerts(self):
        with self.lock:
            return list(self.recent)

    def send(self, title, message, url, settings, detail="", quiet=False, design=None, ask=None):
        """``quiet`` goes to the bell's list with no pop-up on the page, which
        has one of its own for it. The phone is told either way. ``design`` is
        how somebody laid their automation's notification out (Automations'
        notices.py): the page draws it, and its ``phone``, when it has one,
        decides over Settings' switch. ``ask`` is the request for review whose
        buttons its pop-up brings (ui/js/review-prompts.js)."""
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
        if self.linked():
            self.remember(title, message, url, detail)
        self.broadcast(event)
        if not phone:
            return
        # Network calls must never hold a vault's build lock or delay the next run scan.
        with self.lock:
            try:
                self.outbox.put_nowait((title, message + " " + detail if detail else message, url))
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
