"""What people write on a Figma file. Orc has Claude read it, with
the sign-in Claude keeps for Figma."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from . import notices
from .engine import parse, require

WEEK = timedelta(days=7)


def writer(row):
    """Who wrote a comment, and for a reply whose thread it is in."""
    if not row["thread"]:
        return row["author"]
    return f'{row["author"]}, ' + (f'replying to {row["to"]}' if row["to"] not in ("", row["author"]) else "in a reply")


class Figma:
    def __init__(self, context, provider):
        self.context, self.provider = context, provider

    def collect(self, step, place):
        """The comments and replies written since a block last read a file, or in
        the last seven days. A thread that is resolved is left out."""
        figma = self.context.get("allow_network") and self.provider("figma")
        require(figma, "Figma is unavailable on this instance.")
        file, name = notices.figma_file(step["file"])
        since = parse(place) if place else datetime.now(timezone.utc) - WEEK
        rows, more = figma.comments(file, since)
        said = [row for row in reversed(rows) if row["message"] and not row["resolved"]]
        number = ("The newest " if more else "") + notices.count(len(said), "comment")
        by = notices.count(len({row["author"] for row in said}), "person", "people")
        return {"result": f"{number} from {by}" if said else f'Nothing new on {name or "the file"}',
                "output": notices.listed((f'{writer(row)}: {row["message"]}', row["url"]) for row in said),
                "cursor": max((row["createdAt"] for row in rows), default=since.isoformat())}

    def check(self, link):
        """Whether Claude can read a file, tried now because somebody pressed. What stands in the way is an answer too."""
        try:
            found = self.collect({"file": link}, None)["result"]
        except ValueError as error:
            return {"why": str(error), "connect": getattr(error, "signed_out", False)}
        return {"said": f"Claude can read this file. In the last seven days: {found[0].lower()}{found[1:]}."}
