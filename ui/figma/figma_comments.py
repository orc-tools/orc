"""A file's comments, read for Automations. Claude asks Figma, with the
sign-in one of its logins keeps, and is stopped before it reads the answer."""
from __future__ import annotations

import json
from datetime import datetime

from . import figma_design as design

TOOL = "get_comments"
# Figma gives at most 50 at a time, and counts each time as one read. Some seats get 20 a month.
PAGE, PAGES = 50, 4
TIMEOUT = 60
CHANGED = "Figma has changed how it gives comments, so Orc can’t read them. Update Orc and try again."


def newer(logins, file, since):
    """The comments and replies written on a file after ``since``, newest first,
    each with whether its thread is resolved, and whether some were left unread."""
    users, items, cursor = {}, [], None
    for _ in range(PAGES):
        found = page(logins, {"fileKey": file, "limit": PAGE, **({"cursor": cursor} if cursor else {})})
        users.update(found.get("users") or {})
        items += found["comments"]
        cursor = found.get("nextCursor")
        rows = design.read_comments({"users": users, "comments": items})
        fresh = [row for row in rows if written(row) > since]
        if len(fresh) < len(rows) or not cursor:
            return fresh, False
    return fresh, True


def written(row):
    try:
        return datetime.fromisoformat(row["createdAt"]).astimezone()
    except ValueError:
        raise design.FigmaError(CHANGED) from None


def page(logins, given):
    """One page of comments, as Figma gives it."""
    words = logins.ask(TOOL, given, timeout=TIMEOUT, consequence="so Orc can’t read Figma’s comments")
    try:
        found = json.loads(words)
    except ValueError:
        found = None
    if not isinstance(found, dict) or not isinstance(found.get("comments"), list):
        raise design.FigmaError(CHANGED)
    return found
