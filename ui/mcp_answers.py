"""What a tool of an MCP server answered: its words, the same as data when that is all it is, and why it gave nothing."""
from __future__ import annotations

import json

# The most that is kept of why a tool gave nothing.
WHY = 400


def part_of(value, key):
    """The object under a key, or an empty one for anything else."""
    found = value.get(key)
    return found if isinstance(found, dict) else {}


def said(result):
    """The words of a tool's answer, and the same as data when that is all it is."""
    texts = []
    for part in result.get("content") or []:
        kind = part.get("type") if isinstance(part, dict) else None
        found = [part.get("text")] if kind == "text" else [part_of(part, "resource").get("text")] if kind == "resource" else [
            part.get("title") or part.get("name"), part.get("uri")] if kind == "resource_link" else []
        texts.append("\n".join(one.strip() for one in found if isinstance(one, str) and one.strip()))
    texts, data = [*filter(None, texts)], []
    for text in texts:
        try:
            one = json.loads(text)
        except ValueError:
            one = None
        if not isinstance(one, (dict, list)):
            return "\n\n".join(texts), None
        data.append(one)
    kept = result.get("structuredContent")
    return "\n\n".join(texts), data[0] if len(data) == 1 else data or (kept if isinstance(kept, (dict, list)) else None)


def reason(words):
    """What an error says, out of the data some servers wrap it in."""
    try:
        data = json.loads(words)
    except ValueError:
        return words
    found = next((data[key] for key in ("message", "error", "body", "detail") if data.get(key) and isinstance(data[key], (str, dict))), None) \
        if isinstance(data, dict) else None
    return words if not found else reason(found if isinstance(found, str) else json.dumps(found, ensure_ascii=False))


def failed(result, server):
    """Why a tool gave nothing, in its own words, or "" when it did what it was asked."""
    if result.get("isError") is not True:
        return ""
    why = " ".join(reason(said(result)[0]).split())
    return f"{server} said: {why if len(why) <= WHY else why[:WHY - 1].rstrip() + '…'}" if why else f"{server} said that it failed."
