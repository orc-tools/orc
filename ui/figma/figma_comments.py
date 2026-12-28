"""A file's comments, read for Automations. Claude asks Figma, with the
sign-in one of its logins keeps, and is stopped before it reads the answer."""
from __future__ import annotations

import json
from datetime import datetime

import quick_claude

from . import figma_design as design
from . import figma_login as login

TOOL = "get_comments"
# Figma gives at most 50 at a time, and counts each time as one read. Some seats get 20 a month.
PAGE, PAGES = 50, 4
TIMEOUT = 60
CHANGED = "Figma has changed how it gives comments, so Orc can’t read them. Update Orc and try again."


class SignedOut(design.FigmaError):
    """Claude has no sign-in for Figma. Another plugin can tell by ``signed_out``."""

    signed_out = True


def newer(logins, file, since):
    """The comments and replies written on a file after ``since``, newest first,
    each with whether its thread is resolved, and whether some were left unread."""
    account, server, config = logins.reader()
    env = login.claude_login(logins.home, account)
    users, items, cursor = {}, [], None
    for _ in range(PAGES):
        found = ask(logins, account, server, config, env, {"fileKey": file, "limit": PAGE, **({"cursor": cursor} if cursor else {})})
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


def ask(logins, account, server, config, env, given):
    """One page of comments, as Figma gives it."""
    try:
        words, failed = quick_claude.fetch(server, config, TOOL, given, called="Figma", timeout=TIMEOUT, env=env,
                                           consequence="so Orc can’t read Figma’s comments")
    except quick_claude.SignedOut:
        logins.lapse("claude", account)
        raise SignedOut("Claude isn’t signed in to Figma. Connect Figma in Settings → Account & devices.") from None
    except quick_claude.QuickError as error:
        raise design.FigmaError(str(error)) from None
    if failed:
        why = next((line.strip() for line in words.splitlines() if line.strip()), "no reason given")[:300]
        raise design.FigmaError(why if why.startswith("Figma") else "Figma said: " + why)
    try:
        found = json.loads(words)
    except ValueError:
        found = None
    if not isinstance(found, dict) or not isinstance(found.get("comments"), list):
        raise design.FigmaError(CHANGED)
    return found
