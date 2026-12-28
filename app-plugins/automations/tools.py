"""The tools of the servers in MCP client, for the blocks that use one: what
each one takes, what a lookup finds, and what a press runs.

A server says which of its tools only read. A lookup runs one of those by
itself and nothing else. Any other tool waits for a press, with everything it
will be given already settled.
"""
from __future__ import annotations

import json
import re

from mcp_answers import failed, part_of, said

from . import notices
from .engine import require
from .posts import Refused, Unsure
from .sources import SetUp

CLIENT = "mcp-client"
# The most of an answer a run goes on with, and of what a server says about a tool.
ANSWER, ABOUT = 100_000, 160
SENTENCE = re.compile(r".+?[.!?](?<!e\.g\.)(?<!i\.e\.)(?=\s|$)")
# Where one word of a name such as `fromDate` or `from_date` ends.
WORDS = re.compile(r"(?<=[a-z0-9])(?=[A-Z])|[\s_./-]+")
LINK = re.compile(r"https://[^\s<>\"'\\`]+")
BULLET = re.compile(r"[-*•]\s+")
YES = {"yes": True, "true": True, "no": False, "false": False}
# What a thing in an answer is called, and where it is.
CALLED, AT = ("title", "name"), ("url", "link", "permalink", "webUrl", "web_url", "html_url")
# Words this long go on a line of their own.
LONG = 160


def readable(key):
    """`from_date` or `fromDate` as somebody would write it: From date."""
    words = " ".join(word if word[1:] != word[1:].lower() else word.lower() for word in WORDS.split(key) if word)
    words = re.sub(r"\b(id|url)(s?)\b", lambda found: found[1].upper() + found[2], words)
    return words[:1].upper() + words[1:]


def sentence(text):
    """The first sentence of what a server says about something."""
    text = " ".join(re.split(r"\n\s*\n", text.strip(), maxsplit=1)[0].split()) if isinstance(text, str) else ""
    said = (SENTENCE.match(text) or [text])[0]
    if len(said) > ABOUT:
        return said[:ABOUT - 1].rstrip() + "…"
    return said + "." if said and said[-1] not in ".!?…" else said


def takes(schema, root):
    """What one input takes: the schema a `$ref` leads to, and of several kinds the one that is easiest to write."""
    for _ in range(8):
        if not isinstance(schema, dict):
            return {}
        if isinstance(schema.get("$ref"), str):
            found = root
            for key in schema["$ref"].removeprefix("#/").split("/"):
                found = part_of(found, key)
            schema = {**found, **{key: value for key, value in schema.items() if key != "$ref"}}
            continue
        kinds = [one for key in ("anyOf", "oneOf", "allOf") for one in schema.get(key) or [] if isinstance(one, dict) and one.get("type") != "null"]
        if not kinds:
            break
        rest = {key: value for key, value in schema.items() if key not in ("anyOf", "oneOf", "allOf")}
        if all("const" in one for one in kinds):
            schema = {**rest, "enum": [one["const"] for one in kinds]}
        else:
            schema = {**next((one for one in kinds if one.get("type") == "string"), kinds[0]), **rest}
    if isinstance(schema.get("type"), list):
        kinds = [kind for kind in schema["type"] if kind != "null"]
        schema = {**schema, "type": "string" if "string" in kinds else next(iter(kinds), None)}
    return schema


def inputs(tool):
    """What goes into a tool, in its own order, as (key, label, what it takes, whether it needs it)."""
    root = part_of(tool, "inputSchema")
    needs = root.get("required") if isinstance(root.get("required"), list) else []
    for key, schema in part_of(root, "properties").items():
        kind = takes(schema, root)
        yield key, notices.first_line(str(kind.get("title") or "")) or readable(key), kind, key in needs


def choices(kind):
    """The words to pick from, for an input that takes only some."""
    named = ["Yes", "No"] if kind.get("type") == "boolean" else kind.get("enum")
    return [str(one) for one in named if one is not None] if isinstance(named, list) else []


def about(tool):
    """A tool as the page offers it, in what its server says of it now."""
    said, rows = part_of(tool, "annotations"), []
    for key, label, kind, needed in inputs(tool):
        how = {"array": "One on each line.", "object": "As JSON."}.get(kind.get("type"), "")
        rows.append({"key": key, "label": label, "required": needed, "choices": choices(kind),
                     "hint": " ".join(filter(None, ("" if needed else "Optional.", how, sentence(kind.get("description")))))})
    name = tool.get("title") or said.get("title")
    return {"name": tool["name"], "title": name if isinstance(name, str) and name.strip() else readable(tool["name"]),
            "about": sentence(tool.get("description")), "reads": said.get("readOnlyHint") is True, "inputs": rows}


def argument(kind, text, label, root):
    """What somebody wrote for an input, as the kind of thing its tool takes. `root` has what a schema's `$ref` leads to."""
    of, named = kind.get("type"), kind.get("enum")
    if isinstance(named, list):
        found = [one for one in named if str(one).casefold() == text.casefold()]
        require(found, f"“{label}” has to be one of these: {', '.join(choices(kind))}.")
        return found[0]
    if of == "boolean":
        require(text.casefold() in YES, f"“{label}” has to be Yes or No.")
        return YES[text.casefold()]
    if of in ("integer", "number"):
        # An issue's or a pull request's number is often written with a # in front.
        number = text.removeprefix("#")
        require(re.fullmatch(r"-?\d+" + (r"(\.\d+)?" if of == "number" else ""), number, re.A),
                f"“{label}” has to be a {'whole ' if of == 'integer' else ''}number.")
        return float(number) if "." in number else int(number)
    if of in ("array", "object"):
        try:
            given = json.loads(text)
        except ValueError:
            given = None
        if isinstance(given, list if of == "array" else dict):
            return given
        require(of == "array", f"“{label}” has to be JSON, such as {{\"status\": \"open\"}}.")
        each = takes(kind.get("items"), root)
        return [argument(each, line, label, root) for line in (BULLET.sub("", line.strip(), 1) for line in text.split("\n")) if line]
    return text


def arguments(tool, given, title):
    """What a tool is called with, from the words in its block. A tool that has
    changed since they were written is not guessed at."""
    known, made = {key: kind for key, _, kind, _ in inputs(tool)}, {}
    for row in given:
        require(row["key"] in known, f"{title} no longer takes “{row['name']}”. Open this block and save it again.")
        made[row["key"]] = argument(known[row["key"]], row["text"], row["name"], part_of(tool, "inputSchema"))
    empty = next((label for key, label, _, needed in inputs(tool) if needed and key not in made), None)
    require(not empty, f"“{empty}” is empty, and {title} needs it.")
    return made


def name_in(value):
    """The key a thing's own name is under, or None."""
    return next((key for key in CALLED if isinstance(value.get(key), str) and value[key].strip()), None)


def one_line(value):
    """A value inside a line. What else is said of a thing with a name goes in brackets after it."""
    if isinstance(value, dict):
        called = name_in(value)
        rest = ", ".join(f"{readable(key).lower()} {words}" for key, words in (
            (key, one_line(one)) for key, one in value.items() if key != called) if words)
        return f"{value[called].strip()} ({rest})" if called and rest else value[called].strip() if called else rest
    if isinstance(value, list):
        return ", ".join(filter(None, map(one_line, value)))
    return "" if value is None else ("yes" if value else "no") if isinstance(value, bool) else str(value).strip()


def laid_out(value):
    """One thing of an answer: what it is called and its short details on one line, then its longer words and its address."""
    if not isinstance(value, dict):
        return one_line(value)
    called = name_in(value)
    line, under = [value[called].strip()] if called else [], []
    for key, one in value.items():
        words = one_line(one)
        if not words or key == called:
            continue
        if key in AT and words.startswith("https://"):
            under.append(words)
        elif isinstance(one, list) and any(isinstance(each, dict) for each in one):
            under.append(readable(key) + ":\n" + "\n".join(map(laid_out, one)))
        else:
            (under if "\n" in words or len(words) > LONG else line).append(f"{readable(key)}: {words}")
    return "\n".join(filter(None, (" · ".join(line), *under)))


def rows_of(data):
    """The one list in an answer and what it holds, for one that is a list, or that is only there to carry it."""
    if isinstance(data, list):
        return data, "results"
    lists = [key for key, value in data.items() if isinstance(value, list)]
    if len(lists) != 1 or any(data.get(key) for key in (*CALLED, *AT, "id")):
        return None, ""
    return data[lists[0]], lists[0]


class Tools:
    def __init__(self, context, provider):
        self.context, self.provider = context, provider
        self.has_servers = SetUp(lambda: self.client().servers())

    def client(self):
        found = self.provider(CLIENT)
        require(found, "Turn on MCP client in Settings, Plugins.")
        return found.tools

    def missing(self, ready=None):
        """What stands between a block and a tool: `off` while MCP client is, `setup` until that has what the block needs, or nothing."""
        if not self.provider(CLIENT):
            return "off"
        # An instance that may not use the network has no use for it.
        return "setup" if self.context.get("allow_network") and not (ready or self.has_servers)() else ""

    def offered(self, server):
        """The servers to pick from, or the tools of one, asked now."""
        if not server:
            return {"servers": [{"id": row["id"], "name": row["name"]} for row in self.client().servers()]}
        return {"tools": sorted(map(about, self.client().offers(server)), key=lambda tool: tool["title"].casefold())}

    def picked(self, step):
        """The server and the tool of a block as they are now, which both can have changed since they were picked."""
        client = self.client()
        server = next((row["name"] for row in client.servers() if row["id"] == step["server"]), None)
        require(server, f"{step['serverName'] or 'That server'} is no longer in MCP client.")
        tool = next((tool for tool in client.offers(step["server"]) if tool["name"] == step["tool"]), None)
        require(tool, f"{server} no longer has {step['toolName'] or step['tool']}. Choose another tool.")
        return client, server, tool

    def lookup(self, step, place):
        """What a tool that only reads answers. Its server is asked again each time whether it does."""
        client, server, tool = self.picked(step)
        shown = about(tool)
        require(shown["reads"], f"{server} doesn’t say that {shown['title']} only reads, so it can’t run by itself. "
                                "Use MCP action, which waits for your press.")
        result = client.call(step["server"], step["tool"], arguments(tool, step["data"], shown["title"]))
        why = failed(result, server)
        require(not why, why)
        words, data = said(result)
        if data is None:
            return {"result": f"{server} answered" if words else "Found nothing", "output": words[:ANSWER]}
        rows, kind = rows_of(data)
        if rows is None:
            return {"result": f"{server} answered", "output": laid_out(data)[:ANSWER]}
        if not rows:
            return {"result": "Found nothing", "output": ""}
        many = f"{len(rows):,} {readable(kind).lower()}" if len(rows) > 1 and kind.endswith("s") else notices.count(len(rows), "result")
        rest = laid_out({key: value for key, value in data.items() if key != kind}) if isinstance(data, dict) else ""
        return {"result": many + " found", "output": "\n".join(filter(None, (*map(laid_out, rows), rest)))[:ANSWER]}

    def settled(self, step, post):
        """A post with everything its tool will be given, so a press sends what the page showed."""
        _, server, tool = self.picked(step)
        title = about(tool)["title"]
        return {**post, "at": server, "tool": title, "arguments": arguments(tool, post["data"], title)}

    # The rest is what a press does (posts.py).

    def words(self, post):
        """Nothing to look at again: what the tool is given was settled before anybody was asked."""
        return post["arguments"]

    def send(self, post, words):
        return {"url": self.found_link(self.run(post["server"], post["at"], post["call"], words))}

    def run(self, server, name, tool, given, done="run"):
        """What a tool that can change things answered. `done` says what may have happened when no answer came."""
        try:
            result = self.client().call(server, tool, given)
        except ValueError as error:
            if getattr(error, "unanswered", False):
                raise Unsure(f"{name} didn’t answer, so this may have {done}. Look there before you try again.") from None
            raise Refused(str(error)) from None
        why = failed(result, name)
        if why:
            raise Refused(why)
        return result

    @staticmethod
    def found_link(result):
        """Where to see what a tool made, when its answer has one address to go to."""
        words, data = said(result)
        rows = rows_of(data)[0] if data else None
        if rows and len(rows) == 1:
            data = rows[0]
        named = [data[key] for key in AT if isinstance(data.get(key), str)] if isinstance(data, dict) else []
        found = named[:1] if named else list(dict.fromkeys(link.rstrip(".,;:)]}") for link in LINK.findall(words)))
        return found[0] if len(found) == 1 and notices.safe_link(found[0]) and found[0].startswith("https://") else ""
