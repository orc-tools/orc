"""Usage resets counted by hand, for a Claude login Anthropic does not report
them to Orc for: how many, when they expire and a reminder before that.

The reminder is an ordinary Orc reminder, a ticket with ``remindAt``, so it
shows on project home and the Reminders plugin sends its alert.
"""
from datetime import date, datetime, time, timedelta, timezone

COUNT_MAX = 99
# Days before the expiry a reminder can come, at REMIND_HOUR on this computer.
REMIND_DAYS = (0, 1, 3, 7)
REMIND_HOUR = 9
FIELDS = ("count", "expiresOn", "remindDays")
CLOSED = ("done", "cancelled")


def saved(config):
    """Every login's saved entry, keyed by usage account."""
    ui = config.get("ui") if isinstance(config.get("ui"), dict) else {}
    entries = ui.get("manualResets")
    return {key: entry for key, entry in entries.items() if isinstance(entry, dict)} \
        if isinstance(entries, dict) else {}


def public(entry):
    """What the page sees of an entry: the fields it can set."""
    entry = entry or {}
    return {"count": entry.get("count", 0), "expiresOn": entry.get("expiresOn"), "remindDays": entry.get("remindDays")}


def _day(value):
    try:
        day = date.fromisoformat(value)
    except (TypeError, ValueError):
        return None
    return day if day.isoformat() == value else None


def remind_at(expires_on, days):
    """When a reminder comes, as an aware time."""
    return datetime.combine(date.fromisoformat(expires_on) - timedelta(days=days), time(REMIND_HOUR)).astimezone()


def timing(entry):
    return (entry or {}).get("expiresOn"), (entry or {}).get("remindDays")


def checked(data, previous=None, *, reminders_on=True, now=None):
    """The entry `data` asks for, or ValueError saying what to change. A date
    or reminder already saved stays valid once it has passed, so the count can
    still be changed."""
    now = now or datetime.now().astimezone()
    count, expires_on, days = (data.get(field) for field in FIELDS)
    if type(count) is not int or not 0 <= count <= COUNT_MAX:
        raise ValueError(f"Enter a number of resets from 0 to {COUNT_MAX}.")
    if expires_on is not None and _day(expires_on) is None:
        raise ValueError("Enter the expiry as a date.")
    if days is not None and (type(days) is not int or days not in REMIND_DAYS):
        raise ValueError("Pick one of the reminder times.")
    if not count:
        # Nothing left to expire or be reminded of.
        return {"count": 0, "expiresOn": None, "remindDays": None}
    if days is not None and expires_on is None:
        raise ValueError("Set an expiry date to be reminded before it.")
    if (expires_on, days) != timing(previous):
        if expires_on is not None and _day(expires_on) < now.date():
            raise ValueError("That date has passed. Pick today or later.")
        if days is not None:
            if not reminders_on:
                raise ValueError("Turn on the Reminders plugin to be reminded.")
            if remind_at(expires_on, days) <= now:
                raise ValueError("That reminder time has passed. Pick a later one.")
    return {"count": count, "expiresOn": expires_on, "remindDays": days}


def reminder_text(entry, name=""):
    day = date.fromisoformat(entry["expiresOn"])
    resets = "Claude usage reset" if entry["count"] == 1 else f"{entry['count']} Claude usage resets"
    expires = "it expires" if entry["count"] == 1 else "they expire"
    login = f" on the {name} login" if name else ""
    return (f"Use your {resets}{login} before {expires} on {day:%a} {day.day} {day:%b}.\n\n"
            "Run /limit-reset in Claude Code.")


def _own_ticket(tickets, reminder):
    """The reminder ticket Orc filed, while it is still open. Its creation time
    is checked too: a deleted ticket's number can go to another note."""
    if not isinstance(reminder, dict) or not isinstance(reminder.get("id"), str):
        return None
    ticket = tickets.read_ticket(reminder["id"])
    if not ticket or ticket.get("created") != reminder.get("created") or ticket.get("status") in CLOSED:
        return None
    return ticket


def sync_reminder(tickets, previous, entry, name=""):
    """`entry` with the reminder it asks for filed, moved or closed. One the
    user has marked done stays done until the date or lead changes."""
    reminder = (previous or {}).get("reminder")
    ticket = _own_ticket(tickets, reminder)
    if entry["remindDays"] is None:
        if ticket and not tickets.write_ticket({**ticket, "status": "done"}):
            raise OSError("The reminder could not be removed.")
        return entry
    if ticket is None and timing(entry) == timing(previous):
        return {**entry, "reminder": reminder} if reminder else entry
    body = reminder_text(entry, name)
    when = remind_at(entry["expiresOn"], entry["remindDays"]).astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    if ticket:
        if not tickets.write_ticket({**ticket, "body": body, "remindAt": when}):
            raise OSError("The reminder could not be saved.")
        return {**entry, "reminder": reminder}
    ticket = tickets.create_ticket(body, remind_at=when)
    if ticket is None:
        raise OSError("The reminder could not be saved.")
    return {**entry, "reminder": {"id": ticket["id"], "created": ticket["created"]}}
