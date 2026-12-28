"""Posting one message with Slack's MCP server: Ask for review on a run's PR
card, the nudge in that post's thread, and an automation's Slack message.

Slack's send tool has been called `slack_send_message` with `channel_id` and
`message`; like slack_search, the arguments are read from the tool's own input
schema so a renamed field still gets the text. The tools that save a draft or
schedule a message for later are never the send tool. `posted_ref` reads the
new message's timestamp and link back out of the answer, whichever shape Slack
sends it in.
"""
from __future__ import annotations

import re

import slack_search

# Slack's own limit on a message's text is 40,000 characters; a review ask is
# a line or two, so a much lower cap catches a paste gone wrong.
TEXT_MAX = 4000
CANNOT_POST = "Orc's Slack sign-in can't post yet. Sign in to Slack again from Settings, Slack."
SEND_TOOL = re.compile(r"(?:\w+_)?send_message")
CHANNEL_FIELDS = ("channel_id", "channel")
TEXT_FIELDS = ("message", "text", "content")
THREAD_FIELDS = ("thread_ts", "thread")
# The send tool's description names who the messages come from.
SENDER = re.compile(r"user_id is\W{1,3}([UW][A-Z0-9]{6,})")
PERMALINK = re.compile(r"https://[\w.-]+\.slack\.com/archives/[CG][A-Z0-9]+/p\d+(?:\?[^\s\"')>]*)?")
TS = re.compile(r"\"?(?:message_)?ts\"?\s*[:=]\s*\"?(\d{9,}\.\d+)")


def send_tool(tools):
    """Slack's tool for posting a message now, from its tool list by name, or None."""
    return next((tool for name, tool in tools.items() if SEND_TOOL.fullmatch(name)), None)


def send_arguments(fields, channel_id, text, thread_ts=None):
    """The arguments that post `text` to the channel `channel_id`, as a reply
    to the message `thread_ts` when given. None when the tool cannot reply in
    a thread: the reply must never land in the channel instead."""
    channel = next((field for field in CHANNEL_FIELDS if field in fields), CHANNEL_FIELDS[0])
    body = next((field for field in TEXT_FIELDS if field in fields), TEXT_FIELDS[0])
    arguments = {channel: channel_id, body: text}
    if thread_ts:
        thread = next((field for field in THREAD_FIELDS if field in fields), None)
        if thread is None:
            return None
        arguments[thread] = thread_ts
    return arguments


def sender(tools):
    """The Slack user ID of the person whose name goes on every post, or None.
    A message sent to that ID reaches them alone."""
    found = SENDER.search(str((send_tool(tools) or {}).get("description") or ""))
    return found[1] if found else None


def send(link, url, name, channel_id, text, thread_ts=None, tools=None):
    """(ts, permalink) of `text` posted to #`name` with the sign-in `link`, or
    in the thread of its message `thread_ts`. Raises `link.SlackError`, whose
    `unanswered` says that Slack may have posted it all the same."""
    tools = link.tools(url) if tools is None else tools
    tool = send_tool(tools)
    if tool is None:
        raise link.SlackError("Slack's server has no tool for posting a message. Post it in Slack instead.")
    arguments = send_arguments(slack_search.properties(tool), channel_id, text, thread_ts)
    if arguments is None:
        raise link.SlackError("Slack's server can't reply in a thread. Reply in Slack instead.")
    try:
        texts, failed = link.call(url, tool["name"], arguments)
    except link.SlackError as error:
        if not error.unanswered:
            raise
        raise link.SlackError("Slack did not answer, so the message may have been posted. Look in #%s before you try "
                              "again." % name, unanswered=True) from None
    said = " ".join(texts).strip()
    if failed:
        if "missing_scope" in said or "not_allowed_token_type" in said:
            raise link.SlackError(CANNOT_POST)
        if "not_in_channel" in said or "channel_not_found" in said:
            raise link.SlackError("Slack would not post in #%s: join the channel in Slack first." % name)
        raise link.SlackError("Slack refused the post: %s" % (said[:200] or "no reason given"))
    return posted_ref(texts)


def posted_ref(texts):
    """(ts, permalink) of the message Slack just posted, each None when the
    answer does not say."""
    ts = link = None
    for text in texts:
        text = str(text).replace("\\/", "/")
        data = slack_search.unpack(text)
        if isinstance(data, dict):
            message = data.get("message") if isinstance(data.get("message"), dict) else data
            for field in ("permalink", "message_link", "link", "url"):
                value = message.get(field) if isinstance(message.get(field), str) else data.get(field)
                if isinstance(value, str) and PERMALINK.fullmatch(value):
                    link = link or value
            for field in ("ts", "message_ts"):
                value = message.get(field) or data.get(field)
                if isinstance(value, str) and re.fullmatch(r"\d+\.\d+", value):
                    ts = ts or value
        link = link or _first(PERMALINK, text, 0)
        ts = ts or _first(TS, text, 1)
    if ts is None and link:
        digits = re.search(r"/p(\d{7,})", link).group(1)
        ts = "%s.%s" % (digits[:-6], digits[-6:])
    return ts, link


def _first(pattern, text, group):
    found = pattern.search(text)
    return found.group(group) if found else None
