"""Parse iCal (.ics) feeds and expand their events into occurrences for a time window."""

from __future__ import annotations

import calendar as _calendar
import html
import re
from datetime import date, datetime, time, timedelta, timezone
from itertools import chain, groupby, islice
from urllib.parse import urlparse
from zoneinfo import ZoneInfo

import bundled_python

UTC = timezone.utc
MAX_STEPS = 50_000
# The most guests an event names. It still counts them all.
GUESTS_LIMIT = 50
DESCRIPTION_LIMIT = 4000

WEEKDAYS = {"MO": 0, "TU": 1, "WE": 2, "TH": 3, "FR": 4, "SA": 5, "SU": 6}
FIXED_PERIODS = {"HOURLY": timedelta(hours=1), "DAILY": timedelta(days=1), "WEEKLY": timedelta(weeks=1)}

# Outlook and Exchange export Windows zone names that zoneinfo does not know.
WINDOWS_ZONES = {
    "GMT Standard Time": "Europe/London",
    "Greenwich Standard Time": "Atlantic/Reykjavik",
    "W. Europe Standard Time": "Europe/Berlin",
    "Central European Standard Time": "Europe/Berlin",
    "Central Europe Standard Time": "Europe/Budapest",
    "Romance Standard Time": "Europe/Paris",
    "E. Europe Standard Time": "Europe/Chisinau",
    "FLE Standard Time": "Europe/Kiev",
    "GTB Standard Time": "Europe/Bucharest",
    "Pacific Standard Time": "America/Los_Angeles",
    "Mountain Standard Time": "America/Denver",
    "US Mountain Standard Time": "America/Phoenix",
    "Central Standard Time": "America/Chicago",
    "Eastern Standard Time": "America/New_York",
    "Atlantic Standard Time": "America/Halifax",
    "AUS Eastern Standard Time": "Australia/Sydney",
    "India Standard Time": "Asia/Kolkata",
    "Tokyo Standard Time": "Asia/Tokyo",
    "China Standard Time": "Asia/Shanghai",
    "Singapore Standard Time": "Asia/Singapore",
    "UTC": "UTC",
    "Coordinated Universal Time": "UTC",
}

JOIN_HOSTS = (
    "meet.google.com",
    "zoom.us",
    "teams.microsoft.com",
    "teams.live.com",
    "whereby.com",
    "around.co",
    "webex.com",
)

_DATE_TIME = re.compile(r"(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$")
_DURATION = re.compile(
    r"([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$"
)
_BYDAY = re.compile(r"([+-]?\d{1,2})?(MO|TU|WE|TH|FR|SA|SU)$")
_ESCAPE = re.compile(r"\\([nN\\,;:])")
_URL = re.compile(r"https?://[^\s<>\"'()\[\]{}]+", re.I)
_HTML = re.compile(r"<(?:br|p|div|a|b|i|u|span|ul|ol|li|strong|em|html|body)\b[^>]*>|</[a-z]+>", re.I)
_UNSAFE_ID = re.compile(r"[^A-Za-z0-9_-]")
_GOOGLE_RULE = "-::~:~::~"


class FeedError(ValueError):
    """The text is not an iCal VCALENDAR."""


class Calendar:
    __slots__ = ("name", "_series")

    def __init__(self, name, series):
        self.name = name
        self._series = series


class _Prop:
    __slots__ = ("name", "params", "value")

    def __init__(self, name, params, value):
        self.name = name
        self.params = params
        self.value = value


class _Component:
    __slots__ = ("name", "props", "children")

    def __init__(self, name):
        self.name = name
        self.props = []
        self.children = []

    def first(self, name):
        for prop in self.props:
            if prop.name == name:
                return prop
        return None

    def every(self, name):
        return [prop for prop in self.props if prop.name == name]


class _Rule:
    __slots__ = ("freq", "interval", "count", "until", "byday", "bymonthday", "bymonth", "bysetpos", "wkst", "clock")


class _Event:
    __slots__ = (
        "uid", "recurrence", "sequence", "status", "all_day", "wall", "zone", "start", "span",
        "rule", "exkeys", "exdays", "rdates", "title", "fields", "earliest", "latest",
    )


def parse(text: str) -> Calendar:
    if not isinstance(text, str) or not re.search(r"^BEGIN:VCALENDAR[ \t]*\r?$", text, re.I | re.M):
        raise FeedError("not an iCal feed: no BEGIN:VCALENDAR")
    calendars = [c for c in _components(_content_lines(text)) if c.name == "VCALENDAR"]
    if not calendars:
        raise FeedError("not an iCal feed: no VCALENDAR component")

    name = None
    aliases = {}
    vevents = []
    for vcal in calendars:
        prop = vcal.first("X-WR-CALNAME")
        if name is None and prop is not None:
            name = _unescape(prop.value).strip() or None
        for child in vcal.children:
            if child.name == "VTIMEZONE":
                tzid, location = child.first("TZID"), child.first("X-LIC-LOCATION")
                if tzid is not None and location is not None:
                    aliases[tzid.value.strip()] = location.value.strip()
            elif child.name == "VEVENT":
                vevents.append(child)

    zones = _Zones(aliases)
    owner = name.lower() if name and "@" in name else None
    groups = {}
    for index, component in enumerate(vevents):
        event = _build_event(component, zones, owner, index)
        if event is None:
            continue
        group = groups.setdefault(event.uid, [None, {}])
        if event.recurrence is not None:
            previous = group[1].get(event.recurrence)
            if previous is None or event.sequence >= previous.sequence:
                group[1][event.recurrence] = event
        elif group[0] is None or event.sequence >= group[0].sequence:
            group[0] = event
    return Calendar(name, [(master, overrides) for master, overrides in groups.values()])


def events_between(calendar: Calendar, start: datetime, end: datetime) -> list[dict]:
    start, end = _aware(start), _aware(end)
    if end <= start:
        return []
    out = []
    for master, overrides in calendar._series:
        if master is not None and master.earliest < end and (master.latest is None or master.latest >= start):
            for instant in _occurrences(master, start, end):
                key = _key(instant)
                if key not in overrides:
                    _emit(out, master, instant, key)
        for key, override in overrides.items():
            if _overlaps(override.start, override.span, start, end):
                _emit(out, override, override.start, key)
    out.sort(key=lambda item: (not item["allDay"], item["start"], item["title"], item["id"]))
    return out


# --- content lines -----------------------------------------------------------


def _content_lines(text):
    lines = []
    for raw in re.split(r"\r\n|\n|\r", text.lstrip("﻿")):
        if raw[:1] in (" ", "\t"):
            if lines:
                lines[-1].append(raw[1:])
        elif raw:
            lines.append([raw])
    return ["".join(parts) for parts in lines]


def _parse_line(line):
    n = len(line)
    i = 0
    while i < n and line[i] not in ";:":
        i += 1
    name = line[:i].strip().upper()
    params = {}
    while i < n and line[i] == ";":
        i += 1
        j = i
        while j < n and line[j] not in "=;:":
            j += 1
        pname = line[i:j].strip().upper()
        values = []
        if j < n and line[j] == "=":
            j += 1
            while True:
                if j < n and line[j] == '"':
                    close = line.find('"', j + 1)
                    if close < 0:
                        close = n
                    values.append(line[j + 1 : close])
                    j = close + 1
                    while j < n and line[j] not in ",;:":
                        j += 1
                else:
                    k = j
                    while k < n and line[k] not in ",;:":
                        k += 1
                    values.append(line[j:k])
                    j = k
                if j < n and line[j] == ",":
                    j += 1
                    continue
                break
        if pname:
            params[pname] = ",".join(values)
        i = j
    if not name or i >= n or line[i] != ":":
        return None
    return _Prop(name, params, line[i + 1 :])


def _components(lines):
    roots = []
    stack = []
    for line in lines:
        prop = _parse_line(line)
        if prop is None:
            continue
        if prop.name == "BEGIN":
            component = _Component(prop.value.strip().upper())
            (stack[-1].children if stack else roots).append(component)
            stack.append(component)
        elif prop.name == "END":
            name = prop.value.strip().upper()
            for depth in range(len(stack) - 1, -1, -1):
                if stack[depth].name == name:
                    del stack[depth:]
                    break
        elif stack:
            stack[-1].props.append(prop)
    return roots


# --- values ------------------------------------------------------------------


class _Zones:
    def __init__(self, aliases):
        self._aliases = aliases
        self._cache = {}

    def get(self, tzid):
        tzid = tzid.strip().strip('"')
        if tzid not in self._cache:
            parts = [p for p in tzid.split("/") if p]
            candidates = [tzid, self._aliases.get(tzid), WINDOWS_ZONES.get(tzid)]
            # Mozilla-style ids embed the Olson name as a path suffix.
            candidates += ["/".join(parts[-size:]) for size in (3, 2) if len(parts) > size]
            self._cache[tzid] = next(filter(None, map(_zone, candidates)), UTC)
        return self._cache[tzid]


def _zone(key):
    if not key:
        return None
    try:
        return ZoneInfo(key)
    except Exception:
        return None


def _time_of(prop, zones, value=None):
    """Return (wall, zone): a date, or a naive wall-clock datetime with its zone (None = floating)."""
    match = _DATE_TIME.match((prop.value if value is None else value).strip().upper())
    if not match:
        return None
    y, mo, d, hh, mm, ss, z = match.groups()
    try:
        if hh is None:
            return date(int(y), int(mo), int(d)), None
        wall = datetime(int(y), int(mo), int(d), int(hh), int(mm), min(int(ss or 0), 59))
    except ValueError:
        return None
    if z:
        return wall, UTC
    tzid = prop.params.get("TZID")
    return wall, (zones.get(tzid) if tzid else None)


def _to_utc(wall, zone):
    if not isinstance(wall, datetime):
        return _local_midnight(wall)
    if zone is None:
        return wall.astimezone(UTC)
    return wall.replace(tzinfo=zone).astimezone(UTC)


def _local_midnight(day):
    return datetime(day.year, day.month, day.day).astimezone(UTC)


def _aware(moment):
    return moment.replace(tzinfo=UTC) if moment.tzinfo is None else moment.astimezone(UTC)


def _parse_duration(value):
    match = _DURATION.match(value.strip().upper())
    if not match:
        return None
    sign, weeks, days, hours, minutes, seconds = match.groups()
    delta = timedelta(
        weeks=int(weeks or 0), days=int(days or 0), hours=int(hours or 0),
        minutes=int(minutes or 0), seconds=int(seconds or 0),
    )
    return -delta if sign == "-" else delta


def _unescape(value):
    return _ESCAPE.sub(lambda m: "\n" if m.group(1) in "nN" else m.group(1), value)


def _key(instant):
    if isinstance(instant, datetime):
        return instant.strftime("%Y%m%dT%H%M%SZ")
    return instant.strftime("%Y%m%d")


# --- events ------------------------------------------------------------------


def _build_event(component, zones, owner, index):
    dtstart = component.first("DTSTART")
    parsed = _time_of(dtstart, zones) if dtstart is not None else None
    if parsed is None:
        return None
    event = _Event()
    event.wall, event.zone = parsed
    event.all_day = not isinstance(event.wall, datetime)
    event.start = event.wall if event.all_day else _to_utc(event.wall, event.zone)
    event.span = _span(component, event, zones)

    uid = component.first("UID")
    event.uid = (uid.value.strip() if uid is not None else "") or f"event-{index}"
    recurrence = component.first("RECURRENCE-ID")
    rid = _time_of(recurrence, zones) if recurrence is not None else None
    event.recurrence = _key(_instant(rid, event)) if rid is not None else None
    sequence = component.first("SEQUENCE")
    try:
        event.sequence = int(sequence.value) if sequence is not None else 0
    except ValueError:
        event.sequence = 0
    status = component.first("STATUS")
    event.status = status.value.strip().upper() if status is not None else ""

    rrule = component.first("RRULE")
    event.rule = _parse_rule(rrule.value, event) if rrule is not None and event.recurrence is None else None
    event.exkeys, event.exdays = set(), set()
    for prop in component.every("EXDATE"):
        for value in prop.value.split(","):
            item = _time_of(prop, zones, value)
            if item is None:
                continue
            if isinstance(item[0], datetime):
                event.exkeys.add(_key(_to_utc(*item)))
            else:
                event.exdays.add(item[0])
                event.exkeys.add(_key(item[0]))
    event.rdates = []
    for prop in component.every("RDATE"):
        for value in prop.value.split(","):
            item = _time_of(prop, zones, value.split("/")[0])
            if item is not None:
                event.rdates.append(_instant(item, event))

    event.title, event.fields = _fields(component, owner)
    _bound(event)
    return event


def _instant(item, event):
    wall, zone = item
    if event.all_day:
        return wall.date() if isinstance(wall, datetime) else wall
    if not isinstance(wall, datetime):
        return _to_utc(datetime.combine(wall, event.wall.time()), event.zone)
    return _to_utc(wall, zone)


def _span(component, event, zones):
    dtend = component.first("DTEND")
    parsed = _time_of(dtend, zones) if dtend is not None else None
    if parsed is not None:
        wall, zone = parsed
        if event.all_day:
            days = ((wall.date() if isinstance(wall, datetime) else wall) - event.wall).days
            return timedelta(days=max(days, 1))
        if not isinstance(wall, datetime):
            wall, zone = datetime.combine(wall, time()), event.zone
        return max(_to_utc(wall, zone) - event.start, timedelta(0))
    duration = component.first("DURATION")
    delta = _parse_duration(duration.value) if duration is not None else None
    if delta is not None:
        if event.all_day:
            return timedelta(days=max(delta.days, 1))
        return max(delta, timedelta(0))
    return timedelta(days=1) if event.all_day else timedelta(0)


def _parse_rule(value, event):
    if len(value) > 4096:
        return None
    parts = {}
    for chunk in value.split(";"):
        name, _, setting = chunk.partition("=")
        parts[name.strip().upper()] = setting.strip().upper()
    if parts.get("FREQ") not in (*FIXED_PERIODS, "MONTHLY", "YEARLY"):
        return None

    def numbers(name, minimum, maximum):
        if name not in parts:
            return None
        values = {int(item) for item in parts[name].split(",")}
        if any(n < minimum or n > maximum or (minimum < 0 and not n) for n in values):
            raise ValueError(name)
        return sorted(values)

    rule = _Rule()
    rule.freq = parts["FREQ"]
    if event.all_day and rule.freq == "HOURLY":
        return None
    try:
        rule.interval = int(parts.get("INTERVAL", "1"))
        rule.count = int(parts["COUNT"]) if "COUNT" in parts else None
        if not 1 <= rule.interval <= MAX_STEPS or (rule.count is not None and rule.count < 1):
            return None
        rule.bymonthday = numbers("BYMONTHDAY", -31, 31)
        rule.bymonth = numbers("BYMONTH", 1, 12)
        rule.bysetpos = numbers("BYSETPOS", -366, 366)
        clock = time() if event.all_day else event.wall.time()
        hours = None if event.all_day else numbers("BYHOUR", 0, 23)
        minutes = None if event.all_day else numbers("BYMINUTE", 0, 59)
        seconds = None if event.all_day else numbers("BYSECOND", 0, 59)
        # dateutil builds the whole time set before yielding. Allow up to a
        # minute-by-minute schedule, but not an 86,400-element product.
        if len(hours or [0]) * len(minutes or [0]) * len(seconds or [0]) > 1440:
            return None
        rule.clock = dict(byhour=hours if rule.freq == "HOURLY" else hours or [clock.hour],
                          byminute=minutes or [clock.minute], bysecond=seconds or [clock.second])
    except ValueError:
        return None
    rule.until = None
    if parts.get("UNTIL"):
        match = _DATE_TIME.match(parts["UNTIL"])
        try:
            if match and match.group(4) is None:
                rule.until = date(*map(int, match.groups()[:3]))
            elif match:
                y, mo, d, hh, mm, ss, z = match.groups()
                wall = datetime(int(y), int(mo), int(d), int(hh), int(mm), min(int(ss or 0), 59))
                rule.until = wall.replace(tzinfo=UTC) if z else _to_utc(wall, event.zone)
        except (ValueError, OverflowError):
            rule.until = None
    rule.byday = set()
    for item in parts.get("BYDAY", "").split(","):
        match = _BYDAY.match(item.strip())
        if match:
            ordinal = int(match.group(1)) if match.group(1) else None
            # dateutil indexes its weekday mask before testing the period bounds.
            if ordinal and abs(ordinal) > (53 if rule.freq == "YEARLY" and not rule.bymonth else 5):
                return None
            rule.byday.add((ordinal or None, WEEKDAYS[match.group(2)]))
    rule.wkst = WEEKDAYS.get(parts.get("WKST", "MO"), 0)
    return rule


def _bound(event):
    """Precompute the UTC range a series can touch, so events_between skips it cheaply."""
    starts = [event.start, *event.rdates]
    event.earliest = min(_bounds(s, event.span)[0] for s in starts)
    rule = event.rule
    if rule is None:
        event.latest = max(_bounds(s, event.span)[1] for s in starts)
    elif rule.until is None or rule.until.year == date.max.year:
        # An end-of-time sentinel leaves no room for the slack below.
        event.latest = None
    else:
        if isinstance(rule.until, datetime) and not event.all_day:
            last = rule.until
        else:
            last_day = rule.until.date() if isinstance(rule.until, datetime) else rule.until
            last = _local_midnight(last_day + timedelta(days=1))
        # A day of slack covers wall-clock vs UTC drift at the UNTIL boundary.
        last = last + event.span + timedelta(days=1)
        event.latest = max([last, *(_bounds(s, event.span)[1] for s in event.rdates)])


def _fields(component, owner):
    def text(name):
        prop = component.first(name)
        value = _unescape(prop.value).strip() if prop is not None else ""
        return value or None

    title = text("SUMMARY") or "(no title)"
    location = text("LOCATION")
    raw_description = text("DESCRIPTION")
    conference = component.first("X-GOOGLE-CONFERENCE")

    organizer = None
    prop = component.first("ORGANIZER")
    if prop is not None:
        organizer = prop.params.get("CN", "").strip() or _strip_mailto(prop.value) or None

    attendees = component.every("ATTENDEE")
    response = None
    if owner:
        for attendee in attendees:
            email = _strip_mailto(attendee.params.get("EMAIL") or attendee.value)
            if email.lower() == owner:
                response = attendee.params.get("PARTSTAT", "NEEDS-ACTION").strip().lower()
                break

    url = component.first("URL")
    transparency = component.first("TRANSP")
    return title, {
        "location": location,
        "join": join_link(conference.value if conference is not None else None, location, raw_description),
        "description": clean_description(raw_description) if raw_description else None,
        "organizer": organizer,
        "response": response,
        "attendees": len(attendees),
        "guests": list(_guests(attendees, owner))[:GUESTS_LIMIT],
        "url": (url.value.strip() or None) if url is not None else None,
        # "Show as: Free" in Google and Outlook. An event without it keeps you busy.
        "free": transparency is not None and transparency.value.strip().upper() == "TRANSPARENT",
    }


def _guests(attendees, owner):
    """The other people invited. A room is no guest, and neither is whose calendar this is."""
    for attendee in attendees:
        email, name = _strip_mailto(attendee.params.get("EMAIL") or attendee.value), attendee.params.get("CN", "").strip()
        if email.lower() != owner and attendee.params.get("CUTYPE", "").strip().upper() not in ("ROOM", "RESOURCE"):
            yield {"name": "" if name.lower() == email.lower() else name, "email": email}


def _strip_mailto(value):
    value = value.strip()
    return value[7:] if value.lower().startswith("mailto:") else value


def _urls(text):
    for match in _URL.finditer(text):
        yield match.group(0).rstrip(".,;:!?")


def join_link(conference, location, description):
    if conference:
        for url in _urls(conference):
            return url
    for text in (location, description):
        if not text:
            continue
        if _HTML.search(text):
            text = html.unescape(text)
        for url in _urls(text):
            host = (urlparse(url).hostname or "").lower()
            if any(host == h or host.endswith("." + h) for h in JOIN_HOSTS):
                return url
    return None


def clean_description(text):
    if _HTML.search(text):
        text = re.sub(r"(?i)<br\s*/?>", "\n", text)
        text = re.sub(r"(?i)</(?:p|div|li|h[1-6]|tr)>", "\n", text)
        text = re.sub(r"<[^>]+>", "", text)
        text = html.unescape(text)
    text = _drop_google_block(text)
    text = re.sub(r"[ \t]+\n", "\n", text)
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    return text[:DESCRIPTION_LIMIT].rstrip() or None


def _drop_google_block(text):
    # Google wraps its invite boilerplate between two identical "-::~:~::~...::-" lines.
    first = text.find(_GOOGLE_RULE)
    if first < 0:
        return text
    line_end = text.find("\n", first)
    second = text.find(_GOOGLE_RULE, line_end) if line_end >= 0 else -1
    if second < 0:
        return text[:first]
    close = text.find("\n", second)
    return text[:first] + ("" if close < 0 else text[close:])


# --- expansion ---------------------------------------------------------------


def _bounds(instant, span):
    if isinstance(instant, datetime):
        return instant, instant + span
    return _local_midnight(instant), _local_midnight(instant + span)


def _overlaps(instant, span, start, end):
    s, e = _bounds(instant, span)
    if e > s:
        return s < end and e > start
    return start <= s < end


def _emit(out, event, instant, key):
    if event.status == "CANCELLED" or event.fields["response"] == "declined":
        return
    finish = instant + event.span
    if event.all_day:
        first, last = instant.isoformat(), finish.isoformat()
    else:
        first, last = instant.strftime("%Y-%m-%dT%H:%M:%SZ"), finish.strftime("%Y-%m-%dT%H:%M:%SZ")
    out.append({
        "id": _UNSAFE_ID.sub("_", f"{event.uid}_{key}"),
        "uid": event.uid,
        "title": event.title,
        "allDay": event.all_day,
        "start": first,
        "end": last,
        **event.fields,
    })


def _occurrences(event, start, end):
    instants = _series(event, *_wall_window(event, start, end)) if event.rule else (event.start,)
    seen = set()
    for instant in chain(instants, event.rdates):
        key = _key(instant)
        if key in seen or key in event.exkeys or not _overlaps(instant, event.span, start, end):
            continue
        if event.exdays and not event.all_day and _wall_day(event, instant) in event.exdays:
            continue
        seen.add(key)
        yield instant


def _wall_day(event, instant):
    if event.zone is None:
        return instant.astimezone().date()
    return instant.astimezone(event.zone).date()


def _wall_window(event, start, end):
    if event.all_day:
        first, last = start.astimezone().date(), end.astimezone().date()
    else:
        first, last = _wall_day(event, start), _wall_day(event, end)
    return first - timedelta(days=event.span.days + 2), last + timedelta(days=1)


def _series(event, from_day, stop_day):
    """Yield the rule's instants in order: DTSTART first, then each period's matches."""
    yield event.start
    rule = event.rule
    produced = 1
    if rule.count == 1:
        return
    rr = bundled_python.load("dateutil.rrule")
    first = datetime.combine(event.wall, time()) if event.all_day else event.wall
    # Count from DTSTART before removing exclusions. Only uncounted rules can seek.
    lower = max(first, datetime.combine(from_day, time()))
    upper = datetime.combine(stop_day, time.max)
    expand = _fixed_matches if rule.freq in FIXED_PERIODS else _calendar_matches
    try:
        matches = expand(rr, rule, first, first if rule.count else lower, upper)
        for match in islice(matches, MAX_STEPS):
            if match <= first:
                continue
            if match > upper:
                return
            wall = match.date() if event.all_day else match
            instant = wall if event.all_day else _to_utc(wall, event.zone)
            if _past_until(rule.until, wall, instant, event.all_day):
                return
            if match >= lower:
                yield instant
            produced += 1
            if produced == rule.count:
                return
    except (ValueError, OverflowError):
        # An unreachable hour or an out-of-range date invalidates only this rule.
        return


def _past_until(until, wall, instant, all_day):
    if until is None:
        return False
    if isinstance(until, datetime):
        return wall > until.date() if all_day else instant > until
    return (wall if all_day else wall.date()) > until


def _fixed_matches(rr, rule, first, lower, upper):
    """Seek in wall time. Apply potentially impossible date filters *after* limiting the scan."""
    period = FIXED_PERIODS[rule.freq]
    step = period * rule.interval
    anchor = first.replace(minute=0, second=0)
    if rule.freq != "HOURLY":
        anchor = anchor.replace(hour=0)
    weekdays = None
    if rule.freq == "WEEKLY":
        anchor -= timedelta(days=(first.weekday() - rule.wkst) % 7)
        weekdays = {wd for _, wd in rule.byday} or {first.weekday()}
    anchor += ((lower - anchor) // step) * step
    # dateutil checks UNTIL only on a match. An empty rule (e.g. February 31)
    # must not search to year 9999 while Calendar holds the feed lock.
    candidates = rr.rrule(getattr(rr, rule.freq), dtstart=anchor, interval=rule.interval,
                          until=upper + period, byweekday=weekdays, wkst=rule.wkst, **rule.clock)
    matches = (wall for wall in islice(candidates, MAX_STEPS) if _day_matches(wall, rule))
    if not rule.bysetpos:
        yield from matches
        return
    for _, group in groupby(matches, lambda wall: (wall - anchor) // period):
        times = list(group)
        yield from sorted({times[p - 1 if p > 0 else p] for p in rule.bysetpos if abs(p) <= len(times)})


def _day_matches(day, rule):
    if rule.bymonth and day.month not in rule.bymonth:
        return False
    if rule.bymonthday:
        length = _calendar.monthrange(day.year, day.month)[1]
        if not any(day.day == (n if n > 0 else length + n + 1) for n in rule.bymonthday):
            return False
    if rule.byday and day.weekday() not in {wd for _, wd in rule.byday}:
        return False
    return True


def _calendar_matches(rr, rule, first, lower, upper):
    """Let dateutil select ordinals and positions within one month or year at a time."""
    monthly = rule.freq == "MONTHLY"
    months = rule.bymonth
    monthdays = rule.bymonthday
    weekdays = [rr.weekday(wd, ordinal) for ordinal, wd in rule.byday] or None
    if not monthdays and not weekdays:
        monthdays = [first.day]
        if not monthly and not months:
            months = [first.month]
    step = rule.interval * (1 if monthly else 12)
    anchor = first.year * 12 + (first.month - 1 if monthly else 0)
    start = lower.year * 12 + lower.month - 1
    anchor += ((start - anchor) // step) * step
    # Even when a period has no matches, the next iteration must stop. Set
    # dateutil's next period beyond MAXYEAR rather than relying on UNTIL.
    single = date.max.year * (12 if monthly else 1)
    for index in islice(range(anchor, upper.year * 12 + upper.month, step), MAX_STEPS):
        year, month = divmod(index, 12)
        yield from rr.rrule(getattr(rr, rule.freq), dtstart=datetime(year, month + 1, 1), interval=single,
                            until=upper, bymonth=months, bymonthday=monthdays, byweekday=weekdays,
                            bysetpos=rule.bysetpos, wkst=rule.wkst, **rule.clock)
