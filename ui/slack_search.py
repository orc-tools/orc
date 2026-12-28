"""Slack's MCP server: its address, and the arguments its search tools take.

Slack has renamed these tools' fields more than once: a single `query`, then
`search_query`, and now `keywords` with `filters` (messages) or `keywords`
with `natural_language_query` (channels). Each builder reads the tool's own
input schema and fills the fields it finds there, so the Slack plugins send
what the connected server asks for. `channels` and `channel_id` read channels'
IDs back out of the channel search's answer, whichever shape Slack sends it in.
"""
from __future__ import annotations

import json
import re

# Slack's MCP server, unless config.json's prManager.slackMcpUrl names another.
DEFAULT_MCP_URL = "https://mcp.slack.com/mcp"
CHANNEL_SEARCH = "slack_search_channels"
# Slack search modifiers, which the newer tools take in `filters`.
MODIFIER = re.compile(r"-?(?:in|from|to|with|creator|has|hasmy|is|before|after|on|during):\S+")
TERM = re.compile(r'"[^"]*"|\S+')
BOTH_CHANNEL_TYPES = "public_channel,private_channel"


def mcp_url(config):
    """Slack's MCP server, as Pull requests settings name it."""
    raw = config.get("prManager") if isinstance(config, dict) else None
    value = raw.get("slackMcpUrl") if isinstance(raw, dict) else None
    return value.strip() if isinstance(value, str) and value.strip() else DEFAULT_MCP_URL


def properties(tool):
    """The field names in an MCP tool's input schema."""
    schema = tool.get("inputSchema") if isinstance(tool, dict) else None
    fields = schema.get("properties") if isinstance(schema, dict) else None
    return set(fields) if isinstance(fields, dict) else set()


def _single_query(fields, query):
    return {"search_query" if "search_query" in fields and "query" not in fields else "query": query}


def channel_arguments(fields, name):
    """The arguments that search for the channel called `name`, public or
    private."""
    if "keywords" not in fields:
        return _single_query(fields, name)
    args = {"keywords": [name]}
    if "natural_language_query" in fields:
        args["natural_language_query"] = "the %s channel" % name
    if "channel_types" in fields:
        args["channel_types"] = BOTH_CHANNEL_TYPES
    return args


CHANNEL_ID = r"[CG][A-Z0-9]{6,}"
# Slack's detailed channel results give each channel a block under a heading,
# with its name, creator and permalink on lines of their own.
RESULT_HEADING = re.compile(r"^#{2,4} Result\b", re.M)
NAME_LABEL = re.compile(r"^\s*Name:\s*(\S+)", re.M)
HASH_NAME = re.compile(r"#([\w.-]+)")
# A workspace's own address, in any link to one of its channels.
WORKSPACE = re.compile(r"https://([a-z0-9-]+\.slack\.com)/archives/")
# Where a block holds its channel's ID, most explicit first. Slack's newest
# format has only the permalink.
ID_PLACES = [re.compile(p % CHANNEL_ID) for p in (r"\bID:\s*(%s)\b", r"\((%s)\)", r"/archives/(%s)\b")]


def channel_id(texts, name):
    """The ID of the channel called `name` in channel search results, or None.

    Slack has answered in several shapes: JSON rows, one channel per line
    (`#name (C123)`), and blocks whose ID is only in a permalink lines below
    the name. Only a channel whose name is exactly `name` counts."""
    return next(filter(None, (_id_of(result, name) for result in _results(texts))), None)


def channels(texts):
    """{name: ID} of the channels in channel search results, best match first.
    A group message is never one of them."""
    found = {}
    for result in _results(texts):
        if isinstance(result, dict):
            name = str(result.get("name") or "")
        else:
            named = NAME_LABEL.search(result) or HASH_NAME.search(result)
            name = named[1].lstrip("#") if named else ""
        if name and not name.startswith("mpdm-") and (channel := _id_of(result, name)):
            found.setdefault(name, channel)
    return found


def find_channel(link, url, name, tools):
    """The ID of #`name` and its workspace's address, None when Slack doesn't
    say it, from Slack's channel search with the sign-in `link`."""
    tool = tools.get(CHANNEL_SEARCH)
    if tool is None:
        raise link.SlackError("Slack's server has no channel search.")
    texts, failed = link.call(url, tool["name"], channel_arguments(properties(tool), name))
    if failed:
        raise link.SlackError("Slack would not search for #%s: %s" % (name, " ".join(texts).strip()[:200]))
    found = channel_id(texts, name)
    if not found:
        raise link.SlackError("Slack found no channel named #%s that you can read." % name)
    site = next(filter(None, (WORKSPACE.search(str(text).replace("\\/", "/")) for text in texts)), None)
    return found, site and site[1]


def _results(texts):
    """Each channel's own piece of a channel search's answer: a JSON row, or its lines."""
    for text in texts:
        data = unpack(text)
        rows = data.get("channels") if isinstance(data, dict) else None
        if isinstance(rows, list) and rows:
            yield from (row for row in rows if isinstance(row, dict))
            continue
        body = next((data[key] for key in ("results", "channels") if isinstance(data.get(key), str)),
                    None) if isinstance(data, dict) else None
        body = (body if body is not None else str(text)).replace("\\n", "\n").replace("\\/", "/")
        yield from RESULT_HEADING.split(body) if RESULT_HEADING.search(body) else body.splitlines()


def unpack(text):
    """What a tool answered: the JSON it wrote, or its text when it wrote none."""
    try:
        return json.loads(text)
    except (TypeError, ValueError):
        return text


def _id_of(result, name):
    """The channel ID in one result, when that result is the channel called `name`."""
    if isinstance(result, dict):
        fits = result.get("name") == name and not result.get("is_mpim")
        return result["id"] if fits and re.fullmatch(CHANNEL_ID, str(result.get("id", ""))) else None
    named = re.compile(r"(?<![\w.-])#?%s(?![\w.-])" % re.escape(name))
    label = NAME_LABEL.search(result)
    if label:
        if not named.fullmatch(label[1]):
            return None
        for place in ID_PLACES:
            match = place.search(result)
            if match:
                return match[1]
        return None
    # A line starts with its own channel, and may go on to name others.
    first = HASH_NAME.search(result)
    ids = re.findall(r"\b%s\b" % CHANNEL_ID, result)
    return ids[0] if (named.fullmatch(first[0]) if first else named.search(result)) and len(ids) == 1 else None


def message_arguments(fields, query):
    """The arguments for a message search written in Slack's search syntax,
    such as `<@U123> after:2026-12-01 -in:random`. Modifiers go in `filters`
    and the other terms in `keywords`."""
    if "keywords" not in fields and "filters" not in fields:
        return _single_query(fields, query)
    terms = TERM.findall(query)
    filters = [term for term in terms if MODIFIER.fullmatch(term)]
    keywords = [term for term in terms if not MODIFIER.fullmatch(term)]
    if "filters" not in fields:
        keywords, filters = terms, []
    args = {}
    if keywords:
        args["keywords"] = keywords
    if filters:
        args["filters"] = " ".join(filters)
    return args
