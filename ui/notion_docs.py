"""The Notion pages a run's agent created, for its Assets tab.

Nothing is stored: the run's own transcripts already hold each page's title,
Markdown and link, so this reads them, applies the edits the agent made
afterwards and keeps what it found in memory. That needs no Notion login and
covers runs from before Orc listed pages. The preview is the page as the run
last left it, so a later edit in Notion does not show here.
"""

import collections
import glob
import gzip
import hashlib
import json
import os
import re
import threading
from urllib.parse import urlsplit

import run_chat

# The id ends the link, straight after a title that can itself end in hex.
PAGE_ID = re.compile(r"[0-9a-f]{32}(?![0-9a-f])")
PAGE_LINK = re.compile(r"https://[^\s\"'<>\\)]+")
HOSTS = ("notion.so", "notion.com", "notion.site")
# The page tools as each agent names them: mcp__notion__notion-create-pages,
# mcp__claude_ai_Notion__..., and Codex's codex_apps notion.notion-create-pages.
TOOL = re.compile(r"notion.*?(create[-_]pages|duplicate[-_]page|update[-_]page|fetch)$", re.I | re.S)
FETCHED = re.compile(r"<content>\n?(.*)\n?</content>", re.S)
LOGS_MAX = 256
SAVED = (("notionUrl", "Notion doc", "feature.md"), ("techDocUrl", "Tech doc", "tech-doc.md"))

_lock = threading.Lock()
_logs: collections.OrderedDict[str, "_Log"] = collections.OrderedDict()


def page_id(value):
    """The 32 hex digits that name a page, from its id or its link."""
    if not isinstance(value, str):
        return None
    found = PAGE_ID.findall(urlsplit(value).path.replace("-", "").lower() if "://" in value
                            else value.replace("-", "").lower())
    return found[-1] if found else None


def page_url(value):
    """``value`` when it is an https link to Notion, else None."""
    try:
        parts = urlsplit(value)
        host = (parts.hostname or "").lower()
    except (ValueError, AttributeError, TypeError):
        return None
    known = any(host == name or host.endswith("." + name) for name in HOSTS)
    return value if parts.scheme == "https" and known else None


def _object(value):
    """A dict or list that may have come as its JSON text."""
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except ValueError:
            return None
    return value


def _tool(name):
    match = TOOL.search(name or "")
    return match.group(1).lower().replace("_", "-") if match else None


def _title(properties):
    properties = _object(properties)
    if isinstance(properties, dict):
        value = properties.get("title") or properties.get("Name")
        if isinstance(value, str) and value.strip():
            return " ".join(value.split())
    return None


def _created(given, answer, at):
    """What a create call made. A page counts only once Notion answered with
    its link, so a refused or still pending call lists nothing."""
    asked = _object(given.get("pages"))
    asked = asked if isinstance(asked, list) else []
    parsed = _object(answer)
    made = parsed.get("pages") if isinstance(parsed, dict) else None
    if not isinstance(made, list):
        # An answer cut short is no longer JSON. Its links still are links.
        links = dict.fromkeys(link for link in PAGE_LINK.findall(answer) if page_url(link) and page_id(link))
        made = [{"url": link} for link in links]
        if len(made) != len(asked):
            asked = []
    for index, page in enumerate(made):
        if not isinstance(page, dict):
            continue
        url, ident = page_url(page.get("url")), page_id(page.get("id") or page.get("url"))
        if not url or not ident:
            continue
        source = asked[index] if index < len(asked) and isinstance(asked[index], dict) else {}
        content, icon = source.get("content"), source.get("icon")
        yield {"id": ident, "url": url, "title": _title(source.get("properties")) or _title(page.get("properties")),
               "icon": icon if isinstance(icon, str) and len(icon) <= 16 else None,
               "content": content if isinstance(content, str) else None,
               "createdAt": at, "updatedAt": at, "partial": False}


def _edit(doc, given):
    """Apply one update-page call. ``partial`` marks a preview that misses an
    edit this could not follow."""
    command = given.get("command")
    content = doc["content"]
    if command == "replace_content" and isinstance(given.get("new_str"), str):
        doc.update(content=given["new_str"], partial=False)
    elif command == "update_properties":
        doc["title"] = _title(given.get("properties")) or doc["title"]
    elif command == "update_content" and content is not None:
        changes = _object(given.get("content_updates"))
        for change in changes if isinstance(changes, list) else ():
            old, new = (change.get("old_str"), change.get("new_str")) if isinstance(change, dict) else (None, None)
            if isinstance(old, str) and old and isinstance(new, str) and old in content:
                content = content.replace(old, new, -1 if change.get("replace_all_matches") else 1)
            elif not (isinstance(new, str) and new and new in content):
                doc["partial"] = True
        doc["content"] = content
    elif command == "insert_content" and content is not None and isinstance(given.get("content"), str):
        position = _object(given.get("position"))
        position = position if isinstance(position, dict) else {}
        where, anchor, added = position.get("type") or "end", position.get("anchor"), given["content"]
        at = content.find(anchor) if isinstance(anchor, str) and anchor else -1
        if where == "end":
            doc["content"] = content + "\n\n" + added
        elif where == "start":
            doc["content"] = added + "\n\n" + content
        elif where == "before_content" and at >= 0:
            doc["content"] = content[:at] + added + "\n\n" + content[at:]
        elif where == "after_content" and at >= 0:
            end = at + len(anchor)
            doc["content"] = content[:end] + "\n\n" + added + content[end:]
        else:
            doc["partial"] = True
    elif command != "update_verification":
        doc["partial"] = True


class _Log:
    """The Notion steps in one transcript, read from where it last stopped."""

    def __init__(self, path):
        self.path = path
        self.steps = []
        self.created = set()
        self.skipped = set()
        self._reset(None)

    def _reset(self, identity):
        self.identity, self.offset, self.stamp = identity, 0, None
        self.steps.clear()
        self.created.clear()
        self.skipped.clear()
        self.calls = {}

    def read(self, known):
        """The steps so far. ``known`` holds the pages every transcript made,
        whose later reads are worth keeping too."""
        if self.skipped & known:
            self._reset(None)
        packed = self.path.endswith(".gz")
        try:
            with (gzip.open if packed else open)(self.path, "rb") as stream:
                info = os.fstat(stream.fileno())
                identity, stamp = (info.st_dev, info.st_ino), (info.st_size, info.st_mtime_ns)
                if identity != self.identity or (stamp != self.stamp and (packed or info.st_size < self.offset)):
                    self._reset(identity)
                if stamp != self.stamp:
                    stream.seek(self.offset)
                    for line in stream:
                        # The agent may still be writing the last record.
                        if not line.endswith(b"\n"):
                            break
                        self.offset += len(line)
                        self._line(line, known)
                    self.stamp = stamp
        except (OSError, EOFError):
            pass
        return self.steps

    def _line(self, line, known):
        # Most of a long transcript never mentions Notion, so few lines parse.
        if b"otion" not in line and not any(ident in line for ident in self.calls):
            return
        try:
            record = json.loads(line)
        except ValueError:
            return
        if not isinstance(record, dict):
            return
        at = record.get("timestamp")
        for call in self._answered(record):
            self._step(*call, at, known)

    def _answered(self, record):
        """(tool, input, answer text) for each Notion call this record ends."""
        # Codex: a rollout's item_completed event, or a turn log's own line.
        payload = record.get("payload") if isinstance(record.get("payload"), dict) else record
        item = payload.get("item")
        if payload.get("type") in ("item_completed", "item.completed") and isinstance(item, dict):
            tool = _tool("%s.%s" % (item.get("server"), item.get("tool")))
            result, given = item.get("result"), _object(item.get("arguments"))
            if tool and isinstance(result, dict) and isinstance(given, dict) and not (
                    item.get("error") or result.get("isError") or result.get("is_error")):
                yield tool, given, run_chat._flatten(result.get("content"))
            return
        # Claude, and the packages that write its records.
        message = record.get("message")
        blocks = message.get("content") if isinstance(message, dict) else None
        for block in blocks if isinstance(blocks, list) else ():
            if not isinstance(block, dict):
                continue
            if block.get("type") == "tool_use" and isinstance(block.get("id"), str):
                tool = _tool(block.get("name"))
                if tool and isinstance(block.get("input"), dict):
                    self.calls[block["id"].encode()] = (tool, block["input"])
            elif block.get("type") == "tool_result":
                call = self.calls.pop(str(block.get("tool_use_id")).encode(), None)
                if call and not block.get("is_error"):
                    yield *call, run_chat._flatten(block.get("content"))

    def _step(self, tool, given, answer, at, known):
        if tool == "create-pages":
            for doc in _created(given, answer, at):
                self.created.add(doc["id"])
                self.steps.append(("create", doc["id"], doc, at))
        elif tool == "duplicate-page":
            link = next((link for link in PAGE_LINK.findall(answer) if page_url(link) and page_id(link)), None)
            if link and page_id(link) != page_id(given.get("page_id")):
                ident = page_id(link)
                self.created.add(ident)
                self.steps.append(("create", ident, {
                    "id": ident, "url": link, "title": None, "icon": None, "content": None,
                    "createdAt": at, "updatedAt": at, "partial": False}, at))
        else:
            ident = page_id(given.get("page_id") or given.get("id"))
            if tool == "update-page":
                self.steps.append(("update", ident, given, at))
                return
            # An agent reads many pages it did not write. Keep none of those.
            if ident not in self.created and ident not in known:
                self.skipped.add(ident)
                return
            answer = _object(answer)
            text = FETCHED.search(str(answer.get("text"))) if isinstance(answer, dict) else None
            if text:
                self.steps.append(("fetch", ident, {"title": answer.get("title"), "content": text.group(1).strip("\n")}, at))


def _paths(meta, run_dir):
    """Every transcript of the run, oldest session first, each followed by
    those of the subagents it started."""
    paths = []
    for _key, harness, path in run_chat.search_transcripts(meta, run_dir):
        paths.append(path)
        if harness == "claude":
            folder = os.path.splitext(path)[0]
            paths += sorted(glob.glob(os.path.join(glob.escape(folder), "subagents", "agent-*.jsonl")))
    # Codex packs old rollouts where Chat cannot read them. The turn logs stay.
    return paths or sorted(glob.glob(os.path.join(glob.escape(str(run_dir)), ".headless", "turn-*.jsonl")))


def _read(path):
    try:
        with open(path, encoding="utf-8", errors="replace") as handle:
            return handle.read()
    except OSError:
        return None


def pages(meta, run_dir):
    """The pages the run's agent created, oldest first, with their content."""
    docs = {}
    with _lock:
        logs = []
        for path in _paths(meta, run_dir):
            logs.append(_logs.setdefault(path, _Log(path)))
            _logs.move_to_end(path)
        known = set().union(*(log.created for log in logs))
        for log in logs:
            log.read(known)
            known |= log.created
        # The second read is for a page made in a transcript read after this one.
        steps = [step for log in logs for step in log.read(known)]
        while len(_logs) > LOGS_MAX:
            _logs.popitem(last=False)
    # A subagent's page may be edited by the agent that started it, so the
    # transcripts are followed together, in the order things happened.
    for kind, ident, detail, at in sorted(steps, key=lambda step: step[3] or ""):
        doc = docs.get(ident)
        if kind == "create":
            docs.setdefault(ident, dict(detail))
        elif doc is None:
            continue
        elif kind == "update":
            _edit(doc, detail)
            doc["updatedAt"] = at or doc["updatedAt"]
        else:
            title = detail["title"]
            doc.update(content=detail["content"], partial=False,
                       title=title if isinstance(title, str) and title else doc["title"])
    # A link the run saved still counts once its transcript is gone. The page
    # was written from a file orc-docs keeps in the run folder.
    for key, title, name in SAVED:
        url = page_url(meta.get(key))
        ident = page_id(url)
        if ident and ident not in docs:
            docs[ident] = {"id": ident, "url": url, "title": title, "icon": None,
                           "content": _read(os.path.join(run_dir, "docs", name)),
                           "createdAt": None, "updatedAt": None, "partial": False}
    return [{**doc, "title": doc["title"] or "Untitled page"} for doc in docs.values()]


def listing(meta, run_dir):
    """The Assets rows: each page without its text, whether it has any, and a
    revision that changes whenever the text does."""
    return [{**{key: value for key, value in doc.items() if key != "content"},
             "preview": bool((doc["content"] or "").strip()),
             "revision": hashlib.sha256((doc["content"] or "").encode("utf-8", "replace")).hexdigest()[:16]}
            for doc in pages(meta, run_dir)]


def content(meta, run_dir, ident):
    """One page's Markdown, or None when the run has no copy of it."""
    return next((doc["content"] for doc in pages(meta, run_dir) if doc["id"] == ident), None)
