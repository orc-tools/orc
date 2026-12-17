"""The arguments Slack's MCP search tools take.

Slack has renamed these tools' fields more than once: a single `query`, then
`search_query`, and now `keywords` with `filters` (messages) or `keywords`
with `natural_language_query` (channels). Each builder reads the tool's own
input schema and fills the fields it finds there, so the Slack plugins send
what the connected server asks for. `channel_id` reads a channel's ID back
out of the channel search's answer, whichever shape Slack sends it in.
"""
from __future__ import annotations

import json
import re

# Slack search modifiers, which the newer tools take in `filters`.
MODIFIER = re.compile(r"-?(?:in|from|to|with|creator|has|hasmy|is|before|after|on|during):\S+")
TERM = re.compile(r'"[^"]*"|\S+')
BOTH_CHANNEL_TYPES = "public_channel,private_channel"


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
# Where a block holds its channel's ID, most explicit first. Slack's newest
# format has only the permalink.
ID_PLACES = [re.compile(p % CHANNEL_ID) for p in (r"\bID:\s*(%s)\b", r"\((%s)\)", r"/archives/(%s)\b")]


def channel_id(texts, name):
    """The ID of the channel called `name` in channel search results, or None.

    Slack has answered in several shapes: JSON rows, one channel per line
    (`#name (C123)`), and blocks whose ID is only in a permalink lines below
    the name. Only a channel whose name is exactly `name` counts."""
    named = re.compile(r"(?<![\w.-])#?%s(?![\w.-])" % re.escape(name))
    for text in texts:
        data = _unpack(text)
        rows = data.get("channels") if isinstance(data, dict) else None
        if isinstance(rows, list) and rows:
            for row in rows:
                if (isinstance(row, dict) and row.get("name") == name and not row.get("is_mpim")
                        and re.fullmatch(CHANNEL_ID, str(row.get("id", "")))):
                    return row["id"]
            continue
        body = next((data[key] for key in ("results", "channels") if isinstance(data.get(key), str)),
                    None) if isinstance(data, dict) else None
        body = (body if body is not None else str(text)).replace("\\n", "\n").replace("\\/", "/")
        blocks = RESULT_HEADING.split(body) if RESULT_HEADING.search(body) else body.splitlines()
        for block in blocks:
            found = _block_channel_id(block, named)
            if found:
                return found
    return None


def _unpack(text):
    try:
        return json.loads(text)
    except (TypeError, ValueError):
        return text


def _block_channel_id(block, named):
    label = NAME_LABEL.search(block)
    if label:
        if not named.fullmatch(label[1]):
            return None
        for place in ID_PLACES:
            match = place.search(block)
            if match:
                return match[1]
        return None
    ids = re.findall(r"\b%s\b" % CHANNEL_ID, block)
    return ids[0] if named.search(block) and len(ids) == 1 else None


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
