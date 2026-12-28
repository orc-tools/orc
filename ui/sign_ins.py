"""What a run's step can ask the user to sign in to, by name.

``orc-manual-step add --connection NAME`` says which sign-in a step waits for.
NAME is one word for a sign-in of Orc's own, such as ``slack``, or an MCP
server by its host (``mcp.notion.com``) or its address
(``https://mcp.notion.com/mcp``). The name a server is shown by does not count
there, because each agent can call one server something else.

Orc describes each sign-in it knows as a row: ``connection``, the word or the
address; ``name``, as the user sees it; and ``signed_in()``, whether it works
now. That may renew a sign-in that ran out, so nothing may call it while a page
waits (sign_in_steps.py). ``names`` are other names a title may use, and
``pages`` the screens in Orc's settings where the user signs in. A title has to
mention one of them when ``needs_page`` says that Orc signs in to the same
service elsewhere too.
"""
from __future__ import annotations

import hashlib
import re
import urllib.parse

NAME_MAX = 300
HOST = re.compile(r"(?:\[[0-9a-f:.]+\]|[\w-]+(?:\.[\w-]+)*)(?::\d{1,5})?")
PATH_DIGEST = re.compile(r"[0-9a-f]{10}")
# A host that is all one service's own, such as mcp.notion.com. The first part
# of acme.vercel.app says nothing of Vercel, nor docs.mcp.example.com of Example.
OWN_HOST = re.compile(r"(?:mcp\.)?([\w-]+)\.(?:(?:ac|co|com|edu|gov|net|org)\.)?[a-z]+")
# Why the sign-in that is there may not be the one a step's detail wants: it
# names an account, asks for more access, or says the service turned Orc away.
OTHER_SIGN_IN = re.compile(
    r"(?<![\w'])(?:40[13]|accounts?|again|den(?:ied|y)|expir\w*|invalid|no longer|permissions?|re ?(?:auth|connect|log|sign)\w*"
    r"|refus\w*|reject\w*|remov\w*|replac\w*|revok\w*|scopes?|stopped working|switch\w*|workspaces?|wrong|\S+@\S+"
    r"|(?:log|sign)\w* out|(?:admin|edit|full|more|write) access"
    r"|(?:another|different|new|old|other|second)(?: \w+){0,2} (?:e ?mail|login|sign in|user)"
    r"|(?:company|personal|shared|team|work) (?:e ?mail|login|one|user))\b")


class SignInError(ValueError):
    """A name Orc cannot use for a sign-in, worded for the agent that gave it."""


def clean(value) -> str:
    """A sign-in's name as a step keeps it: a word or a host and, for a longer
    address, a digest of its path, because every part but the host can hold a
    key."""
    text = value.strip().lower() if isinstance(value, str) else ""
    try:
        parts = urllib.parse.urlsplit(text if "://" in text else "//" + text)
    except ValueError:
        parts = urllib.parse.urlsplit("")
    host, path = parts.netloc.rpartition("@")[2].rstrip("."), parts.path.rstrip("/")
    if len(text) > NAME_MAX or parts.scheme not in ("", "http", "https") or not HOST.fullmatch(host):
        raise SignInError("Name the sign-in by one word, such as slack, or an MCP server by its host, such as mcp.notion.com.")
    digest = hashlib.sha256(path.encode()).hexdigest()[:10] if path else parts.fragment
    return "%s#%s" % (host, digest) if PATH_DIGEST.fullmatch(digest) else host


def host_of(connection: str) -> str:
    return connection.partition("#")[0]


def is_server(connection: str) -> bool:
    """Whether a name is an MCP server's, not a word for one of Orc's own sign-ins."""
    return re.search(r"[.:#]", connection) is not None


def _plain(text: str) -> str:
    """Text as titles are compared: lower case, words one space apart, and an
    address as its host."""
    text = re.sub(r"https?://([^\s/]+)\S*", r"\1", text.lower().replace("\u2019", "'"))
    words = (word.strip(".:'") for word in re.split(r"(?:[^\w.:'&@]|_)+", text))
    return " ".join(word for word in words if word)


def _either(names) -> str:
    return "|".join(sorted(re.escape(name) for name in names))


def _names(row) -> set[str]:
    """What a title may call a sign-in: the names it is shown by and, for a
    server, its host or whose host that is, such as notion for mcp.notion.com."""
    host = host_of(row["connection"])
    own = OWN_HOST.fullmatch(host.split(":")[0])
    found = (_plain(name) for name in (row["name"], *row.get("names", ()), host, *(own.groups() if own else ())))
    return {name for name in found if name}


def _asks_for(title: str, row) -> bool:
    """Whether a title asks for this sign-in in Orc and says nothing else. A
    word left over, such as "again", "new" or a second service, makes it
    unclear what the user has to do."""
    names, pages = _either(_names(row)), _either(_plain(page) for page in row.get("pages", ()))
    what = rf"(?:the |your )?(?:{names})(?:'s)?(?: (?:{names}))*(?: mcp)?(?: server| account)?"
    on_page = rf"(?: (?:{pages})(?: (?:{names}))?)" + ("" if row.get("needs_page") else "?") if pages else ""
    page = r"(?: settings)?" + on_page
    in_orc = rf"(?:in|from|through) orc(?:'s)?{page}"
    return re.fullmatch(
        rf"(?:(?:sign|log) ?in ?to|connect(?: to)?) {what} {in_orc}"
        rf"|(?:(?:sign|log) orc in ?to|connect orc to) {what}(?: in| from| through)?{page}"
        rf"|add {what} {in_orc} and (?:sign|log) ?in", title) is not None


def may_ask(step) -> bool:
    """Whether a step can be waiting for a sign-in at all, told from its words
    alone, so that a run without one costs nothing to look at."""
    if step.get("kind") == "follow-up":
        return False
    if step.get("connection"):
        return True
    if step.get("command") or step.get("secret") or OTHER_SIGN_IN.search(_plain(step.get("detail") or "")):
        return False
    return re.match(r"(?:(?:sign|log)(?:in)?|connect|add)\b.*\borc\b", _plain(step["title"])) is not None


def wanted(step, rows) -> list[dict]:
    """The sign-ins a step waits for: every server on the host it names, the
    one at its address or, when it names none, what its title plainly asks the
    user to sign in to, unless that is on two hosts."""
    if not may_ask(step):
        return []
    if name := step.get("connection"):
        return [row for row in rows if name in (row["connection"], host_of(row["connection"]))]
    title = _plain(step["title"])
    asked = [row for row in rows if _asks_for(title, row)]
    return asked if len({host_of(row["connection"]) for row in asked}) == 1 else []


def shown_name(rows) -> str | None:
    """What to call the sign-ins a step waits for. Servers with different names share a host."""
    names = {row["name"] for row in rows}
    return names.pop() if len(names) == 1 else host_of(rows[0]["connection"]) if rows else None


def signed_in_to(step, rows) -> str | None:
    """The name of what a step waits for once Orc is signed in to all of it, or
    None. One server can be listed at two addresses on its host, such as /mcp
    and /sse, so of those with one name any will do. This asks the sign-ins,
    which can take a trip to their service."""
    waits_for = wanted(step, rows)
    by_name = {}
    for row in waits_for:
        by_name.setdefault(_plain(row["name"]), []).append(row)
    works = all(any(row["signed_in"]() for row in same) for same in by_name.values())
    return shown_name(waits_for) if waits_for and works else None
