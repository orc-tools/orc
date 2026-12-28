"""Reading messages with Slack's MCP server: a channel's review posts, what
automations collect or start on, and what other Slack plugins search for.

Slack has answered in two shapes. One is JSON rows. The other is a transcript,
where each message starts `=== Message from Name (U123) at … ===` with its
timestamp on the next line, and its words may be quoted with "> ". `messages`
reads both. `pages` steps back through a channel from its newest message.
"""
from __future__ import annotations

import re
from datetime import datetime, timezone

from slack_search import unpack

READ_CHANNEL = "slack_read_channel"
# The most messages Slack gives at once.
PAGE = 100
HEADER = re.compile(r"^=== (?P<kind>Message|Reply) from (?P<name>.*?) \((?P<id>[A-Z0-9]+)\) at (?P<when>[^=\n]*?)\s*===[ \t]*$",
                    re.M)
STAMP = re.compile(r"^Message TS:\s*(\d+(?:\.\d+)?)\s*$", re.M)
TS = re.compile(r"\d+(?:\.\d+)?")
# How many replies a message has, in a transcript.
THREAD = re.compile(r"^Thread:\s*(\d+) repl", re.M)
# A message in a search's answer: a heading, its own lines, then its words down to a rule.
RESULT = re.compile(r"^#{2,4} Result \d+ of \d+[ \t]*$", re.M)
LABEL = re.compile(r"^([A-Z][\w ]*):[ \t]*(.*)$", re.M)
NAMED = re.compile(r"(.*?)\s*\(ID: ([A-Z0-9]+)\)")
ADDRESS = re.compile(r"https://[^\s()<>]+")
IN_THREAD = re.compile(r"[?&]thread_ts=(\d+\.\d+)")
RULE = re.compile(r"\n---\s*$")
# The lines Slack adds to a message's own.
NOTES = ("Message TS:", "Reactions:", "Thread:")
# One leading "> " goes, so a quoted transcript reads as an unquoted one does.
QUOTED = re.compile(r"^> ?", re.M)
JOINED = re.compile(r"\S.{0,99} has (?:joined|left) the channel\W*")
# The next page's cursor in Slack's own words: "To view the next page, use
# cursor: `bmV4dF90czox...`" (older servers wrote next_cursor: abc).
CURSOR = re.compile(r"cursor\W{1,4}([A-Za-z0-9=_%-]{4,})", re.I)

CODE = re.compile(r"(```.*?```|`[^`\n]*`)", re.S)
LINK = re.compile(r"<((?:https?://|mailto:)[^|<>\s]+)(?:\|([^<>]*))?>")
CALL = re.compile(r"<([@#!])([\w^]+)(?:[^|<>]*\|([^<>]*))?>")
BOLD, STRUCK = (re.compile(r"(?<![\w%s])%s(?=\S)([^%s\n]+?)(?<=\S)%s(?![\w%s])" % ((mark,) * 5)) for mark in (r"\*", "~"))


def messages(answer):
    """Each message in one answer, in Slack's order: its `ts`, the `id` and
    `name` of who wrote it, its `text`, whether an `app` wrote it or it is a
    `reply` in a thread, and how many `replies` its own thread has. Notices that somebody joined are left out."""
    body = _body(answer)
    if isinstance(body, list):
        for row in body:
            if not isinstance(row, dict) or not isinstance(row.get("text"), str) or JOINED.fullmatch(row["text"].strip()):
                continue
            ts, person = str(row.get("ts")), str(row.get("user") or row.get("bot_id"))
            name = str(row.get("user_name") or row.get("username") or person)
            yield {"ts": ts, "id": person, "name": name, "text": row["text"],
                   "app": bool(row.get("bot_id")) or by_app(person, name), "reply": str(row.get("thread_ts") or ts) != ts,
                   "replies": row["reply_count"] if type(row.get("reply_count")) is int else 0}
        return
    for header, block in blocks(body):
        stamp = STAMP.search(block)
        text = "\n".join(line for line in block.splitlines() if not line.startswith(NOTES)).strip()
        if stamp and not JOINED.fullmatch(text):
            name, answers = header["name"].strip(), THREAD.search(block)
            yield {"ts": stamp[1], "id": header["id"], "name": name, "text": text,
                   "app": by_app(header["id"], name), "reply": header["kind"] == "Reply",
                   "replies": int(answers[1]) if answers else 0}


def found(answer):
    """Each message in a message search's answer, as `messages` has it, with the
    ID of its `channel`, its own address as `url`, and the `thread` it is in."""
    data = unpack(answer)
    body = data.get("results") if isinstance(data, dict) else answer
    for block in RESULT.split(body.replace("\\/", "/"))[1:] if isinstance(body, str) else []:
        head, _, text = block.partition("\nText:")
        own = {key: value.strip() for key, value in LABEL.findall(head)}
        stamp, by, channel = own.get("Message_ts", ""), NAMED.fullmatch(own.get("From", "")), NAMED.fullmatch(own.get("Channel", ""))
        if not TS.fullmatch(stamp) or not by or not channel:
            continue
        url = (ADDRESS.search(own.get("Permalink", "")) or [""])[0]
        thread = (IN_THREAD.search(url) or [None, stamp])[1]
        replies = own.get("Reply count", "")
        yield {"ts": stamp, "id": by[2], "name": by[1].strip(), "text": QUOTED.sub("", RULE.sub("", text).strip()).strip(), "app": by_app(by[2], by[1]),
               "reply": thread != stamp, "replies": int(replies) if replies.isdigit() else 0, "channel": channel[2], "url": url, "thread": thread}


def by_app(person, name):
    """Whether an app wrote a message, by the ID and the name on it."""
    return person.startswith("B") or "(via " in name


def blocks(text):
    """(header, lines) for each message in a transcript, the lines with Slack's own notes among them."""
    text = text.replace("\\/", "/")
    headers = [*HEADER.finditer(text)]
    for header, after in zip(headers, [*headers[1:], None]):
        yield header, QUOTED.sub("", text[header.end():after.start() if after else len(text)])


def pages(link, url, channel, since, most):
    """The answers that hold a channel's messages, from the newest back to
    `since`, each as (texts, failed), and `most` of them at most.

    It never asks Slack to start at `since`: given an `oldest`, Slack pages
    forward from there, so a busy channel would run out of pages before today.
    Without it, what a channel busier than `most` pages loses is its oldest."""
    cursor = None
    for _ in range(most):
        texts, failed = link.call(url, READ_CHANNEL, {"channel_id": channel, "limit": PAGE,
                                                      **({"cursor": cursor} if cursor else {})})
        yield texts, failed
        cursor = None if failed else next(filter(None, map(next_cursor, texts)), None)
        start = min(filter(None, map(earliest, texts)), default=None)
        if not cursor or start is not None and start < since:
            return


def next_cursor(answer):
    """What to ask for the page after this one with, or None on the last."""
    data = unpack(answer)
    if not isinstance(data, dict):
        return None
    page = data.get("pagination_info") or data.get("response_metadata") or data
    if isinstance(page, dict):
        cursor = page.get("next_cursor")
        return cursor if isinstance(cursor, str) and cursor else None
    found = CURSOR.search(str(page))
    return found[1] if found else None


def earliest(answer):
    """The time of the oldest message in one answer, whatever it is, or None when it shows none."""
    body = _body(answer)
    if isinstance(body, list):
        stamps = [float(row["ts"]) for row in body if isinstance(row, dict) and TS.fullmatch(str(row.get("ts")))]
    else:
        body = body.replace("\\/", "/")
        stamps = [float(ts) for ts in STAMP.findall(body)] or [
            *filter(None, (slack_time(header["when"]) for header in HEADER.finditer(body)))]
    return min(stamps, default=None)


def slack_time(when):
    """The time a transcript's header gives, such as `2026-11-12 14:24:57 GMT`."""
    match = re.fullmatch(r"(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)\s*(\w+)?", when.strip())
    if not match:
        return None
    offset = {"BST": 3600, "CEST": 7200, "CET": 3600}.get((match[2] or "").upper(), 0)
    moment = datetime.strptime(match[1], "%Y-%m-%d %H:%M:%S").replace(tzinfo=timezone.utc)
    return moment.timestamp() - offset


def permalink(domain, channel_id, ts):
    if not (domain and channel_id and ts):
        return None
    return "https://%s/archives/%s/p%s" % (domain, channel_id, ts.replace(".", ""))


def markdown(text, names=None):
    """Slack's own markup as standard Markdown, with the people in `names`
    named by their IDs. Code keeps every mark it holds."""
    def link_to(found):
        label = (found[2] or "").replace("[", "(").replace("]", ")").strip()
        return f"[{label}]({found[1]})" if label and label != found[1] else found[1]

    def call(found):
        mark, who, said = found.groups()
        words = (said or (names or {}).get(who) or who).lstrip("@#")
        return words if who.startswith("date^") else ("#" if mark == "#" else "@") + words

    pieces = CODE.split(text)
    for at in range(0, len(pieces), 2):
        piece = CALL.sub(call, LINK.sub(link_to, pieces[at]))
        pieces[at] = STRUCK.sub(r"~~\1~~", BOLD.sub(r"**\1**", piece))
    return "".join(pieces).replace("&lt;", "<").replace("&gt;", ">").replace("&amp;", "&")


def _body(answer):
    """What an answer holds: a list of rows, or a transcript."""
    data = unpack(answer)
    if isinstance(data, dict):
        data = next((data[key] for key in ("messages", "replies", "thread") if key in data), None)
    return data if isinstance(data, (list, str)) else str(answer)
