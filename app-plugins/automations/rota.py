"""Whether somebody is on a rota today: a database in Notion, or a whole-day entry in the calendar.

Nothing here writes, and no model reads the rota. The name has to be there as a
word, on a day that covers today. A rota that can't be read is an error and
never "not today": a quiet miss would cost somebody their day on support.
"""
from __future__ import annotations

from datetime import date, datetime
import json
import re

from . import notices
from .engine import require
from .tools import failed, inputs, rows_of, said

FETCH, QUERY = "notion-fetch", "notion-query-data-sources"
DAY = re.compile(r"\d{4}-\d\d-\d\d")
# A date somebody wrote, one that runs to another, and one Notion marks inside words.
RANGE = re.compile(r"\s*(\d{4}-\d\d-\d\d)\s*(?:(?:→|->|–|—|to|/)\s*(\d{4}-\d\d-\d\d)\s*)?")
MARKED = re.compile(r'<mention-date\s+start="([^"]+)"(?:\s+end="([^"]+)")?')
# How Notion names the two ends of a date in a row.
END_OF = re.compile(r"date:(.+):(start|end|is_datetime)")
VIEW = re.compile(r"[\"'(>](view://[\w-]+)")
# A database that sits on a page, whose own quotes are escaped when the page comes inside an answer's data.
ON_PAGE = re.compile(r'<database\s+url=\\?"([^"\\]+)')
PERSON = re.compile(r"user://[\w-]+")
# Notion sends a view a page at a time, of 100 rows at most.
PAGES = 20


def on_day(value):
    """The local day a date or a time falls on, or None for anything else."""
    if not isinstance(value, str) or not DAY.match(value):
        return None
    try:
        if len(value) == 10:
            return date.fromisoformat(value)
        at = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return (at.astimezone() if at.tzinfo else at).date()
    except ValueError:
        return None


def spans(row):
    """The days a row covers, as (first, last). Notion counts the last day in."""
    named, found = {}, []
    for key, value in row.items():
        part = END_OF.fullmatch(key)
        if part:
            named.setdefault(part[1], {})[part[2]] = value
        elif isinstance(value, dict) and "start" in value:
            named.setdefault(key, {}).update(value)
        elif isinstance(value, str):
            # A time with a clock in it is when somebody made or changed the row, so only bare dates count.
            whole = RANGE.fullmatch(value)
            found += [whole.groups()] if whole else MARKED.findall(value)
    found = [(one.get("start"), one.get("end")) for one in named.values()] or found
    days = ((on_day(first), on_day(last)) for first, last in found)
    return [(first, last or first) for first, last in days if first]


def words(value, key=""):
    """What a row says, without its addresses and dates."""
    if isinstance(value, dict):
        return " · ".join(filter(None, (words(one, name) for name, one in value.items() if name not in ("url", "id", "start", "end"))))
    if isinstance(value, list):
        return " · ".join(filter(None, map(words, value)))
    if not isinstance(value, str) or END_OF.fullmatch(key) or RANGE.fullmatch(value) or on_day(value):
        return ""
    return " ".join(re.sub(r"\b(?:https?|collection|user)://\S+|<[^>]*>", " ", value).split())


def names(text, who):
    """Whether `who` is in `text` as whole words, so that a longer name with the same start is somebody else."""
    return bool(re.search(r"(?<!\w)" + r"\s+".join(map(re.escape, who.split())) + r"(?!\w)", text, re.I))


class Rota:
    def __init__(self, notion, provider):
        self.notion, self.provider = notion, provider

    def collect(self, step, since):
        """The entry that names somebody today. Nothing to go on with when no entry does, which ends the run."""
        today = date.today()
        found = self.calendar(step, today) if step["from"] == "calendar" else self.database(step, today)
        if found is None:
            return {"result": f"{step['who']} isn’t on the rota today", "output": ""}
        entry = f": {found}" if found and found.casefold() != step["who"].casefold() else ""
        return {"result": f"{step['who']} is on the rota today",
                "output": "\n".join(filter(None, (f"{step['who']} is on the rota on {notices.day('')}{entry}", step["link"])))}

    def calendar(self, step, today):
        service = self.provider("calendar")
        require(service, "Turn on Calendar in Settings, Plugins.")
        entries = service.whole_days()
        require(entries is not None, "Connect a calendar in Settings, Calendar.")
        return next((entry["title"] for entry in entries if names(entry.get("title") or "", step["who"])), None)

    def database(self, step, today):
        client, server = self.notion.tools.client(), self.notion.server()
        require(server, "Sign in to Notion in MCP client.")
        offers = {tool["name"]: tool for tool in client.offers(server)}
        require(QUERY in offers, "Notion’s server can’t read a database for Orc.")
        dated, on = [], []
        for rows, more in self.pages(client, server, offers, step["link"]):
            fresh = [(row, spans(row)) for row in rows]
            today_only = [row for row, days in fresh if any(first <= today <= last for first, last in days)]
            found = next((text for text in map(words, today_only) if names(text, step["who"])), None)
            if found is not None:
                return found
            dated += fresh
            on += today_only
        # Somebody else today, or an entry for the whole stretch, says nothing of the rows that never came.
        require(not more, "Notion sent only part of the rota, and your name wasn’t in it for today. Link to a view of it with fewer days, such as this month.")
        require(dated, "The rota came back empty. Check its link, and that you can open it in Notion.")
        require(any(days for _, days in dated), "Orc found no dates on the rota.")
        require(not any(PERSON.search(json.dumps(row)) and not words(row) for row in on),
                "Today’s entry has no name Orc can read, only a link to a person. Put the name in the entry’s title.")
        return None

    def view(self, client, server, offers, link):
        """The view a link opens, or the first view of the database it opens or of the only one on its page."""
        if re.search(r"[?&]v=", link):
            return link
        require(FETCH in offers, "Link to a view of the rota. In Notion, open the view and copy the page’s address.")
        text, _ = self.read(client, server, FETCH, {"id": link})
        on_page = set(ON_PAGE.findall(text))
        if not VIEW.search(text) and len(on_page) == 1:
            text, _ = self.read(client, server, FETCH, {"id": on_page.pop()})
        found = VIEW.search(text)
        require(found, "Orc found no view of a database at that link. Link to the rota itself.")
        return found[1]

    def pages(self, client, server, offers, link):
        """The rows of the view a link opens, a page at a time, each with whether more were left after it."""
        given = {"mode": "view", "view_url": self.view(client, server, offers, link)}
        # Some of the server's versions take what a tool is given inside one input called data.
        whole = {key for key, *_ in inputs(offers[QUERY])} == {"data"}
        for _ in range(PAGES):
            _, data = self.read(client, server, QUERY, {"data": given} if whole else given)
            rows = data.get("results") if isinstance(data, dict) and isinstance(data.get("results"), list) else rows_of(data)[0] if data else None
            require(rows is not None, "Orc could not read Notion’s answer about the rota.")
            more = isinstance(data, dict) and data.get("has_more") is True
            yield [row for row in rows if isinstance(row, dict)], more
            after = data.get("next_cursor") if more else None
            # The same place twice would only bring the same rows.
            if not after or after == given.get("start_cursor"):
                return
            given = {**given, "start_cursor": after}

    @staticmethod
    def read(client, server, tool, given):
        result = client.call(server, tool, given)
        why = failed(result, "Notion")
        require(not why, why)
        return said(result)
