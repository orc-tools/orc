"""When a turn stops on a usage limit: when Orc may continue the run.

A limit error usually says when it lifts ("resets 1pm (Europe/London)",
"try again in 2 hours"). Orc continues the run a minute after that time, or
sooner when the provider's usage, once seen exhausted, shows room again.
Nothing here guesses a time: a limit that names none waits on the usage.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
import re
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

RESUME_MARGIN_SECONDS = 60
# How long a limit that names no time waits for the usage to show it ran out
# before Orc leaves it to the user: not a window limit, or no usage to read.
USAGE_GRACE_SECONDS = 10 * 60
# Continues after limits that end within this long of each other count as one
# streak; past MAX_STREAK the limit is evidently not lifting and Orc stops.
STREAK_WINDOW_SECONDS = 15 * 60
MAX_STREAK = 3
USAGE_HARNESSES = frozenset({"claude", "codex"})

_MONTHS = {name: index for index, name in enumerate(
    ("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"), start=1)}
_EPOCH_RE = re.compile(r"\|\s*(\d{10})\b")
_CLOCK_RE = re.compile(
    r"\b(?:resets?|try\s+again)\s+(?:at\s+|on\s+)?"
    r"(?:(?P<mon>jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(?P<day>\d{1,2}),?\s+(?:at\s+)?)?"
    r"(?P<hour>\d{1,2})(?::(?P<minute>\d{2}))?\s*(?P<ampm>[ap]\.?m\.?)"
    r"(?:\s*\((?P<tz>[A-Za-z_]+(?:/[A-Za-z0-9_+\-]+)*)\))?",
    re.I,
)
_IN_RE = re.compile(
    r"\b(?:resets?|try\s+again)\s+in\s+"
    r"(?:(?P<days>\d+)\s*d(?:ays?)?\b[\s,]*(?:and\s+)?)?"
    r"(?:(?P<hours>\d+)\s*h(?:ours?|rs?)?\b[\s,]*(?:and\s+)?)?"
    r"(?:(?P<minutes>\d+)\s*m(?:in(?:ute)?s?)?\b)?",
    re.I,
)
_WINDOW_RE = re.compile(r"\b(\d+-hour|weekly|daily|session)\s+limit\b", re.I)


def _zone(name: str | None):
    if name:
        try:
            return ZoneInfo(name)
        except (ZoneInfoNotFoundError, ValueError):
            pass
    return datetime.now().astimezone().tzinfo


def reset_at(error: str | None, failed_at: float) -> float | None:
    """The epoch at which ``error`` says its limit lifts, or None.

    ``failed_at`` anchors relative ("in 2 hours") and clock ("1pm") times: a
    clock time earlier than the failure means the next day."""
    text = str(error or "")
    if not text:
        return None
    match = _EPOCH_RE.search(text)
    if match:
        return float(match.group(1))
    match = _IN_RE.search(text)
    if match and any(match.group(key) for key in ("days", "hours", "minutes")):
        seconds = (int(match.group("days") or 0) * 86400
                   + int(match.group("hours") or 0) * 3600
                   + int(match.group("minutes") or 0) * 60)
        return failed_at + seconds
    match = _CLOCK_RE.search(text)
    if not match:
        return None
    hour = int(match.group("hour"))
    minute = int(match.group("minute") or 0)
    if not 1 <= hour <= 12 or minute > 59:
        return None
    hour = hour % 12 + (12 if match.group("ampm").lower().startswith("p") else 0)
    zone = _zone(match.group("tz"))
    base = datetime.fromtimestamp(failed_at, zone)
    if match.group("mon"):
        month = _MONTHS[match.group("mon").lower()[:3]]
        try:
            when = base.replace(month=month, day=int(match.group("day")), hour=hour, minute=minute,
                                second=0, microsecond=0)
        except ValueError:
            return None
        if when.timestamp() < failed_at - 86400:
            when = when.replace(year=when.year + 1)
        return when.timestamp()
    when = base.replace(hour=hour, minute=minute, second=0, microsecond=0)
    if when.timestamp() < failed_at - RESUME_MARGIN_SECONDS:
        # Add a day in wall-clock terms, so a clock change keeps the hour.
        when = (when.replace(tzinfo=None) + timedelta(days=1)).replace(tzinfo=zone)
    return when.timestamp()


def window_name(error: str | None) -> str | None:
    """The limit the error names, such as ``5-hour`` or ``weekly``."""
    match = _WINDOW_RE.search(str(error or ""))
    return match.group(1).lower() if match else None


def _epoch(value) -> float | None:
    if not isinstance(value, str) or not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.timestamp()


def _iso(epoch: float | None) -> str | None:
    if epoch is None:
        return None
    return datetime.fromtimestamp(epoch, timezone.utc).isoformat().replace("+00:00", "Z")


def usage_blocked_until(windows) -> tuple[bool, float | None] | None:
    """``(blocked, lifts_at)`` from a usage probe's windows, or None when the
    probe reported none. ``lifts_at`` is the latest reset of an exhausted
    window: every one of them must lift before a turn can run."""
    rows = [row for row in windows or () if isinstance(row, dict)
            and isinstance(row.get("remainingPercent"), (int, float))]
    if not rows:
        return None
    exhausted = [row for row in rows if row["remainingPercent"] <= 0]
    if not exhausted:
        return False, None
    resets = [_epoch(row.get("resetsAt")) for row in exhausted]
    resets = [value for value in resets if value is not None]
    return True, (max(resets) if resets else None)


def observe(record: dict | None, *, turn, windows) -> dict:
    """Fold one usage probe into the wait record for ``turn``.

    Remembers that usage was seen exhausted (so room later means the limit
    lifted) and, when the error named no time, the exhausted window's reset."""
    current = dict(record) if isinstance(record, dict) and record.get("turn") == turn else {"turn": turn}
    usage = usage_blocked_until(windows)
    if usage is None:
        return current
    blocked, lifts_at = usage
    if blocked:
        current["sawBlocked"] = True
        current["roomAgain"] = False
        if lifts_at is not None:
            current["usageResetAt"] = _iso(lifts_at)
    elif current.get("sawBlocked"):
        current["roomAgain"] = True
    return current


def start(record: dict | None, *, turn, failed_at: float | None) -> dict:
    """The wait record for a newly failed ``turn``. A failure soon after Orc
    continued the previous one carries that streak on."""
    record = record if isinstance(record, dict) else {}
    if record.get("turn") == turn:
        return dict(record)
    fresh = {"turn": turn}
    continued = _epoch(record.get("continuedAt"))
    if continued is not None and failed_at is not None and failed_at - continued <= STREAK_WINDOW_SECONDS:
        fresh["streak"] = int(record.get("streak") or 0)
    return fresh


def continued(record: dict | None, *, turn, now: float) -> dict:
    """The wait record once Orc has sent its continue for ``turn``."""
    current = dict(record) if isinstance(record, dict) and record.get("turn") == turn else {"turn": turn}
    current["continuedAt"] = _iso(now)
    current["streak"] = int(current.get("streak") or 0) + 1
    return current


def describe(error: str | None, *, failed_at: float | None, record: dict | None, turn, harness,
             now: float | None = None) -> dict:
    """What Orc will do about a limit failure, for the card and the watch tick.

    ``state`` is ``scheduled`` (a time is known), ``usage`` (waiting for the
    usage to show it ran out and then room), ``unknown`` (no time, and the
    usage did not run out within the grace, as with a spend limit),
    ``stopped`` (Orc continued it MAX_STREAK times and it hit the limit each
    time) or ``off`` (the user turned it off for this turn), and ``continued``
    once Orc has sent its continue."""
    now = datetime.now(timezone.utc).timestamp() if now is None else now
    record = record if isinstance(record, dict) and record.get("turn") == turn else {}
    checks_usage = harness in USAGE_HARNESSES
    stated = reset_at(error, failed_at if failed_at is not None else now)
    lifts_at = stated if stated is not None else _epoch(record.get("usageResetAt"))
    resume_at = lifts_at + RESUME_MARGIN_SECONDS if lifts_at is not None else None
    waited = now - failed_at if failed_at is not None else 0.0
    if record.get("dismissed"):
        state = "off"
    elif int(record.get("streak") or 0) >= MAX_STREAK:
        state = "stopped"
    elif resume_at is not None:
        state = "scheduled"
    elif checks_usage and (record.get("sawBlocked") or waited < USAGE_GRACE_SECONDS):
        state = "usage"
    else:
        state = "unknown"
    info = {
        "state": state,
        "resumeAt": _iso(resume_at),
        "source": "error" if stated is not None else ("usage" if resume_at is not None else None),
        "window": window_name(error),
        "checksUsage": checks_usage,
        "continued": bool(record.get("continuedAt")),
    }
    return info


def due(info: dict, record: dict | None, now: float) -> bool:
    """True when Orc should send its continue now."""
    if not info or info.get("state") not in ("scheduled", "usage") or info.get("continued"):
        return False
    if isinstance(record, dict) and record.get("roomAgain"):
        return True
    resume_at = _epoch(info.get("resumeAt"))
    return resume_at is not None and now >= resume_at
