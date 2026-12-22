"""Alerts for reminders that have come due.

A reminder is a ticket with `remindAt`; this only watches the ticket store and
sends one alert per reminder time. A check runs at start, so a reminder that
came due while Orc was closed alerts as soon as it opens.
"""
import json
import sys
import threading
from datetime import datetime, timezone
from pathlib import Path

from . import reminders

CHECK_SECONDS = 20
MESSAGE_LIMIT = 180
CHECK_LOCK = threading.Lock()
SENT = set()


def own_ticket_store(context):
    """The ticket store at ~/.orc/tickets, for a host whose context does not
    hand over its own. Reading is all this does, so no route callbacks."""
    import tickets_api

    root = Path(context.get('home') or Path.home()) / '.orc' / 'tickets'

    def read_json(path):
        try:
            return json.loads(Path(path).read_text())
        except (OSError, ValueError):
            return None
    return tickets_api.Service(root=lambda: str(root), run_meta=lambda _run: {}, copy_images=None,
                               read_json=read_json, write_json=None, launch=None)


def message(ticket):
    line = next((line.strip() for line in (ticket.get("body") or "").splitlines() if line.strip()), "")
    if len(line) > MESSAGE_LIMIT:
        line = line[:MESSAGE_LIMIT - 1].rstrip() + "…"
    return line or "A reminder is due"


class Service:
    def __init__(self, context, start=True, clock=None):
        self.context = context
        self.clock = clock or (lambda: datetime.now(timezone.utc))
        self.notified = reminders.Notified(context['config_dir']())
        given = context.get('tickets_service')
        self.tickets = given if callable(given) else (lambda store=own_ticket_store(context): store)
        self.stopped = threading.Event()
        # Shared by every instance, so a quick off-and-on cannot run two checks
        # at once and alert the same reminder twice.
        self.lock = CHECK_LOCK
        # What this process has alerted, kept even when the record cannot be
        # written, so a full or read-only disk does not repeat the alert.
        self.sent = SENT
        self.thread = None
        if start:
            self.thread = threading.Thread(target=self.watch, name='reminders', daemon=True)
            self.thread.start()

    def watch(self):
        while True:
            try:
                self.check()
            except Exception as error:  # a bad ticket must not end the watch
                print("reminders: check failed: %s" % error, file=sys.stderr)
            if self.stopped.wait(CHECK_SECONDS):
                return

    def check(self):
        """Alert every due reminder not yet alerted. Returns those it alerted."""
        # A preview or test server does not alert, and leaves the reminder
        # unrecorded so the instance that does alert still sends it.
        if self.stopped.is_set() or not self.context['run_schedules']():
            return []
        with self.lock:
            if self.stopped.is_set():
                return []
            now = self.clock()
            tickets, _broken = self.tickets().list_tickets()
            alerted, sent = [], []
            try:
                for ticket in self.notified.pending(tickets, now):
                    key = (str(self.notified.path), reminders.notified_key(ticket))
                    sent.append(ticket)
                    if key in self.sent:
                        continue  # alerted already; the record missed it
                    # Counted as sent before it goes, so a failure part way
                    # through never sends it a second time.
                    self.sent.add(key)
                    alerted.append(ticket)
                    self.context['notify_plugin']("Reminder", message(ticket), "#tickets/" + ticket["id"])
            finally:
                self.notified.record(tickets, sent, now)
            return alerted

    def handle(self, handler, method, path):
        return False

    def deactivate(self):
        self.stopped.set()
        return True


def activate(context):
    return Service(context)
