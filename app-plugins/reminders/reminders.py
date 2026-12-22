"""Reminder times, due checks and the record of which reminders have alerted.

Shared by the backend and `orc-remind`, so it imports nothing from Orc: a
reminder is a ticket with a `remindAt` scalar, and these helpers only read the
ticket dictionaries the ticket store already returns.
"""
import json
import os
import re
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

DURATION_RE = re.compile(r"(?:(\d+)d)?(?:(\d+)h)?(?:(\d+)m)?")
UTC_FORMAT = "%Y-%m-%dT%H:%M:%SZ"


def parse_at(text):
    """An aware datetime from an ISO time, or None.

    A time with no zone is the Mac's own local time, because that is how the
    user said it ("tomorrow at 9") and how the agent wrote it after `date`.
    """
    if not isinstance(text, str) or not text.strip():
        return None
    value = text.strip()
    if value.endswith(("Z", "z")):
        value = value[:-1] + "+00:00"
    try:
        when = datetime.fromisoformat(value)
    except ValueError:
        return None
    if "T" not in value.upper() and " " not in value:
        # A bare date: the morning of that day, as the turn policy promises.
        when = when.replace(hour=9, minute=0)
    if when.tzinfo is None:
        when = when.astimezone()
    return when


def parse_in(text, now=None):
    """`now` plus a duration such as `90m`, `1h`, `2h30m` or `1d`, or None."""
    if not isinstance(text, str):
        return None
    match = DURATION_RE.fullmatch(text.strip().lower())
    if not match or not any(match.groups()):
        return None
    days, hours, minutes = (int(part or 0) for part in match.groups())
    delta = timedelta(days=days, hours=hours, minutes=minutes)
    if not delta:
        return None
    return (now or datetime.now(timezone.utc)) + delta


def utc_text(when):
    return when.astimezone(timezone.utc).strftime(UTC_FORMAT)


def remind_time(ticket):
    """When a ticket is due, as an aware UTC datetime, or None for a plain note."""
    value = ticket.get("remindAt") if isinstance(ticket, dict) else None
    if not isinstance(value, str) or not value:
        return None
    try:
        return datetime.strptime(value, UTC_FORMAT).replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def due(tickets, now):
    """The reminder tickets whose time has come. A done or cancelled ticket
    has been dealt with, so it never alerts."""
    return [ticket for ticket in tickets
            if ticket.get("status") not in ("done", "cancelled")
            and (when := remind_time(ticket)) is not None and when <= now]


def notified_key(ticket):
    # The time is part of the key, so moving a reminder makes it alert again.
    return "%s@%s" % (ticket.get("id"), ticket.get("remindAt"))


def describe(when, now=None):
    """`Mon 21 Dec, 09:00` in local time, with the year only when it differs."""
    local = when.astimezone()
    now = (now or datetime.now(timezone.utc)).astimezone()
    day = "%s %d %s" % (local.strftime("%a"), local.day, local.strftime("%b"))
    if local.year != now.year:
        day += " %d" % local.year
    return "%s, %s" % (day, local.strftime("%H:%M"))


class Notified:
    """Which reminders have alerted, kept in `<config>/reminders/notified.json`.

    A file rather than memory, so a restart does not repeat every alert that
    already went out.
    """

    def __init__(self, config_dir):
        self.path = Path(config_dir) / "reminders" / "notified.json"

    def read(self):
        try:
            data = json.loads(self.path.read_text())
        except (OSError, ValueError):
            return {}
        return {key: value for key, value in data.items() if isinstance(key, str)} \
            if isinstance(data, dict) else {}

    def write(self, data):
        self.path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        fd, temporary = tempfile.mkstemp(dir=self.path.parent, prefix=".notified-", suffix=".tmp")
        try:
            with os.fdopen(fd, "w") as handle:
                json.dump(data, handle, sort_keys=True)
            os.replace(temporary, self.path)
        except OSError:
            try:
                os.unlink(temporary)
            except OSError:
                pass
            raise

    def pending(self, tickets, now):
        """Due reminders that have not alerted yet."""
        seen = self.read()
        return [ticket for ticket in due(tickets, now) if notified_key(ticket) not in seen]

    def record(self, tickets, alerted, now):
        """Mark `alerted` as sent and forget reminders whose ticket is gone or
        has moved, so the file never grows past the notes still on the board."""
        seen = self.read()
        live = {notified_key(ticket) for ticket in tickets if remind_time(ticket)}
        kept = {key: value for key, value in seen.items() if key in live}
        for ticket in alerted:
            kept[notified_key(ticket)] = utc_text(now)
        if kept != seen:
            self.write(kept)
