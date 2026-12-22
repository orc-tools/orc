"""Two widgets Orc offers for any vault on the Vaults page: Log a win, and 1:1
prep. Each reads the vault's notes as they are, and writes to them only when
the owner types into it: a win is a dated line in the wins note, a talking
point is a box under "## Talking points" in one-to-ones.md.

The notes follow the vault's soul: one dated line each, `- YYYY-MM-DD text`.
"""
from __future__ import annotations

import hashlib
import re
from datetime import date, datetime, timedelta

from . import vault_store

# The note a win goes to: the first of these that exists, or the first.
WIN_NOTES = ("wins.md", "good-things.md")
FEEDBACK_NOTE = "feedback.md"
ONE_TO_ONES = "one-to-ones.md"
POINTS_HEADING = "## Talking points"
DATED = re.compile(r"^\s*[-*]\s+(\d{4}-\d{2}-\d{2})\b[:\s·-]*(.*)$")
DATED_HEADING = re.compile(r"^#{2,4}\s+.*?(\d{4}-\d{2}-\d{2})")
OPEN_ACTION = re.compile(r"^\s*[-*]\s+\[ \]\s+(.+)$")
POINT = re.compile(r"^\s*[-*]\s+\[ \]\s+(.+?)(?:\s+\(added (\d{4}-\d{2}-\d{2})\))?\s*$")
LINK = re.compile(r"\[([^\]]*)\]\([^)]*\)")
HEADING = re.compile(r"^#{1,6}\s")
TEXT_MAX = 300
RECENT = 3
POINTS_SHOWN = 4
DAYS = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")


def _today(clock):
    return (clock() if clock else datetime.now().astimezone()).date()


def _read(store, slug, path):
    """A note's text, or "" when the vault has no such note."""
    try:
        return store.read_note(slug, path)["text"]
    except vault_store.VaultError:
        return ""


def _parse_day(value):
    try:
        return date.fromisoformat(value)
    except ValueError:
        return None


def _plain(text):
    """A note's line as the widget shows it: links as their words, no marks."""
    text = LINK.sub(lambda match: match[1], text)
    return " ".join(text.replace("**", "").replace("`", "").split())


def dated_lines(text):
    """``[(day, text)]`` for each dated line of a note, in the note's order."""
    found = []
    for line in text.splitlines():
        match = DATED.match(line)
        day = _parse_day(match[1]) if match else None
        if day:
            found.append((day, _plain(match[2])))
    return found


def win_note(store, slug):
    """The note this vault keeps its wins in."""
    return next((name for name in WIN_NOTES if store.note_exists(slug, name)), WIN_NOTES[0])


def _when(day, today):
    if day == today:
        return "Today"
    if today - timedelta(days=6) <= day < today:
        return DAYS[day.weekday()]
    return day.strftime("%-d %b")


def wins(store, slug, clock=None):
    """What Log a win shows: this week's wins as dots, the year's count and
    the latest three."""
    today = _today(clock)
    note = win_note(store, slug)
    lines = dated_lines(_read(store, slug, note))
    monday = today - timedelta(days=today.weekday())
    week = []
    for offset, name in enumerate(DAYS):
        day = monday + timedelta(days=offset)
        week.append({"day": name, "count": sum(1 for when, _text in lines if when == day),
                     "today": day == today, "ahead": day > today})
    # Newest first; the same day keeps the note's order, newest last.
    recent = sorted(enumerate(lines), key=lambda pair: (pair[1][0], pair[0]), reverse=True)[:RECENT]
    return {"note": note, "week": week,
            "weekCount": sum(1 for when, _text in lines if monday <= when <= today),
            "yearCount": sum(1 for when, _text in lines if when.year == today.year and when <= today),
            "recent": [{"when": _when(day, today), "text": text} for _index, (day, text) in recent]}


def _last_one_to_one(text):
    days = []
    for line in text.splitlines():
        match = DATED_HEADING.match(line) or DATED.match(line)
        day = _parse_day(match[1]) if match else None
        if day:
            days.append(day)
    return max(days, default=None)


def _sections(text):
    """``(before, points, after)``: the note split around its talking points."""
    lines = text.splitlines()
    start = next((index for index, line in enumerate(lines) if line.strip().lower() == POINTS_HEADING.lower()), None)
    if start is None:
        return lines, None, []
    end = next((index for index in range(start + 1, len(lines)) if HEADING.match(lines[index])), len(lines))
    return lines[:start], lines[start:end], lines[end:]


def talking_points(text):
    _before, points, _after = _sections(text)
    found = []
    for line in points or ():
        match = POINT.match(line)
        if match:
            found.append({"text": _plain(match[1]), "added": match[2]})
    return found


def one_to_one(store, slug, meeting=None, clock=None):
    """What 1:1 prep shows: the next 1:1 (``meeting``, from Calendar, or
    None), what the vault gained since the last one, and the talking points."""
    today = _today(clock)
    notes = _read(store, slug, ONE_TO_ONES)
    last = _last_one_to_one(notes)
    since = (lambda day: day > last) if last else (lambda day: today - timedelta(days=14) < day <= today)
    before, _points, after = _sections(notes)
    points = talking_points(notes)
    for point in points:
        day = _parse_day(point["added"] or "")
        point["added"] = "added %s" % _when(day, today).replace("Today", "today") if day else None
    return {"meeting": meeting, "last": last.isoformat() if last else None,
            "wins": sum(1 for day, _text in dated_lines(_read(store, slug, win_note(store, slug))) if since(day)),
            "feedback": sum(1 for day, _text in dated_lines(_read(store, slug, FEEDBACK_NOTE)) if since(day)),
            "actions": sum(1 for line in [*before, *after] if OPEN_ACTION.match(line)),
            "points": points[-POINTS_SHOWN:], "pointCount": len(points)}


def _line(text):
    if not isinstance(text, str):
        raise vault_store.invalid("Type something first.")
    text = " ".join(text.split())
    if not text:
        raise vault_store.invalid("Type something first.")
    if len(text) > TEXT_MAX:
        raise vault_store.invalid("Keep it to %d characters." % TEXT_MAX)
    if "<!--" in text:
        raise vault_store.invalid("Leave out <!--.")
    return text


def win_slot(lines):
    """Where a new win goes among a note's ``lines``: in its first list of
    dated lines, which ends at the next heading, at the newest end of it.
    A list kept newest first gets it on top. None, with no dated line, adds
    it at the end of the note."""
    start = next((index for index, line in enumerate(lines) if DATED.match(line)), None)
    if start is None:
        return None
    end = next((index for index in range(start, len(lines)) if HEADING.match(lines[index])), len(lines))
    dated = [(index, _parse_day(DATED.match(lines[index])[1])) for index in range(start, end) if DATED.match(lines[index])]
    dated = [(index, day) for index, day in dated if day]
    if len(dated) > 1 and dated[0][1] > dated[-1][1]:
        first = dated[0][0]
        # Its hidden mark, when the first win has one, stays with it.
        return first - 1 if first and lines[first - 1].startswith("<!-- vault entry") else first
    return dated[-1][0] + 1 if dated else None


def log_win(store, slug, text, clock=None):
    """Save a win as a dated line in the vault's wins note, among its other
    wins (see win_slot), so a section that follows them stays below them.
    The vault's page takes it up as it does an approved entry. Raises when
    the same win was already logged today."""
    day = _today(clock).isoformat()
    line = "- %s %s" % (day, _line(text))
    note = win_note(store, slug)
    key = hashlib.sha256(("%s\n%s" % (note, line)).encode("utf-8")).hexdigest()[:32]
    saved = store.append(slug, note, line, key=key, origin="Log a win", place=win_slot)
    if not saved["saved"]:
        raise vault_store.VaultError(409, "That win is already logged today.")
    return saved


def add_talking_point(store, slug, text, clock=None):
    """Add an open box to the talking points in one-to-ones.md, making the
    note or the section when there is none."""
    point = "- [ ] %s (added %s)" % (_line(text), _today(clock).isoformat())

    def change(current):
        before, points, after = _sections(current or "# 1:1s\n")
        if points is None:
            while before and not before[-1].strip():
                before.pop()
            return "\n".join([*before, "", POINTS_HEADING, "", point]) + "\n"
        while len(points) > 1 and not points[-1].strip():
            points.pop()
        if len(points) == 1:
            points.append("")
        return "\n".join([*before, *points, point, *([""] + after if after else [])]) + "\n"

    return store.edit_note(slug, ONE_TO_ONES, change)
