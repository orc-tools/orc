"""The Linear, Figma, Notion and GitHub links a run is about, for the row at
the top of Pull request.

Nothing is stored. The links are read from what the user asked, the run's
source, its pull request descriptions, the pull requests it opened and the
Notion pages its agent made. A link every description carries because the
repository's template holds it ("Manual QA tips") says nothing about this
change, so it is left out.
"""
from __future__ import annotations

import json
import math
from pathlib import Path
import re
from typing import Any, Iterator, NamedTuple
from urllib.parse import unquote, urlsplit

from figma import figma_design
import notion_docs
import run_pull_request

KINDS = ("linear", "figma", "notion", "github")
LIMIT = 40
START_PROMPT = "inputs/start-prompt.txt"
TEXT_MAX = 200_000
TEMPLATES = (".github/pull_request_template.md", ".github/PULL_REQUEST_TEMPLATE.md")
# What Orc adds around a message is not something the user linked.
ORC_CONTEXT = re.compile(r"<orc-context>.*?</orc-context>", re.S)
LINK = re.compile(r"(?:\[(?P<words>[^\[\]\n]{1,200})\]\(<?)?(?P<url>https://[^\s<>\"'`\])\\|]+)")
LINEAR_PATH = re.compile(r"/[\w-]+/(issue|project|document|initiative)/([^/]+)(?:/([^/]*))?")
FIGMA_PATH = re.compile(r"/(design|file|proto|board|slides|make)/([A-Za-z0-9]{10,64})(?:/([^/]*))?")
GITHUB_PATH = re.compile(r"/([\w.-]+)/([\w.-]+)/(pull|issues|discussions)/(\d+)(?:/.*)?")
GITHUB_NAMES = {"pull": "Pull request", "issues": "Issue", "discussions": "Discussion"}
# Linear and Notion end a link's readable words with an id.
TRAILING_ID = re.compile(r"-?(?:[0-9a-f]{32}|[0-9a-f]{12})$", re.I)


class Link(NamedTuple):
    key: tuple[str, ...]  # What the link opens, however it is written.
    kind: str
    url: str
    label: str
    title: str  # Empty when the link itself does not say.


def _words(slug: str | None) -> str:
    text = " ".join(TRAILING_ID.sub("", unquote(slug or "")).replace("-", " ").split())
    return text[:1].upper() + text[1:]


def _linear(url, parts, words):
    match = LINEAR_PATH.fullmatch(parts.path.rstrip("/"))
    if not match:
        return None
    kind, name, slug = match.groups()
    if kind != "issue":
        return Link(("linear", name.lower()), "linear", url, _words(name) or kind.capitalize(), "")
    if not run_pull_request.LINEAR_REF_RE.match(name):
        return None
    return Link(("linear", name.upper()), "linear", url, name.upper(), _words(slug))


def _figma(url, parts, words):
    match = FIGMA_PATH.match(parts.path)
    if not match:
        return None
    # Frames of one file open the same file, so they share a chip.
    return Link(("figma", match[2]), "figma", url, _words(match[3]) or words or "Figma file", "")


def _notion(url, parts, words):
    page = notion_docs.page_id(url)
    if not page:
        return None
    return Link(("notion", page), "notion", url, _words(parts.path.rsplit("/", 1)[-1]) or words or "Notion page", "")


def _github(url, parts, words):
    match = GITHUB_PATH.fullmatch(parts.path.rstrip("/"))
    if not match:
        return None
    owner, repo, kind, number = match.groups()
    # GitHub numbers pull requests and issues together and redirects between them.
    return Link(("github", owner.lower(), repo.lower(), number), "github",
                "https://github.com/%s/%s/%s/%s" % (owner, repo, kind, number),
                "%s #%s" % (repo, number), GITHUB_NAMES[kind])


def parse(url: Any, words: str = "") -> Link | None:
    """The link a URL is, or None when it is not one worth showing. ``words``
    are what its writer called it."""
    if not isinstance(url, str):
        return None
    url = url.strip().rstrip(".,;:!?*_")
    try:
        parts = urlsplit(url)
        host = (parts.hostname or "").lower()
    except ValueError:
        return None
    if parts.scheme != "https" or parts.username or parts.password:
        return None
    words = " ".join(words.split()).strip("*_` ")
    words = "" if "://" in words else words
    if host == "linear.app":
        return _linear(url, parts, words)
    if host in figma_design.FIGMA_HOSTS:
        return _figma(url, parts, words)
    if host in ("github.com", "www.github.com"):
        return _github(url, parts, words)
    return _notion(url, parts, words) if notion_docs.page_url(url) else None


def find(text: str | None) -> Iterator[Link]:
    for match in LINK.finditer((text or "")[:TEXT_MAX]):
        link = parse(match["url"], match["words"] or "")
        if link:
            yield link


def _read(path: Path) -> str:
    try:
        return path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return ""


def _template_keys(meta: dict[str, Any]) -> set[tuple[str, ...]]:
    for repo in (meta.get("mainRepoPath"), meta.get("repoPath")):
        for name in TEMPLATES if isinstance(repo, str) and repo else ():
            text = _read(Path(repo) / name)
            if text:
                return {link.key for link in find(text)}
    return set()


def _asked(run: Path) -> str:
    """The user's own words: the launch prompt, then each later message."""
    turns = sorted((run / ".headless").glob("turn-*.prompt"))
    texts = [_read(run / START_PROMPT), *map(_read, turns)]
    return "\n".join(ORC_CONTEXT.sub("", text)[:TEXT_MAX // 4] for text in texts)


def _source(run: Path, meta: dict[str, Any]) -> Iterator[Link]:
    link = parse(meta.get("sourceUrl"))
    if link:
        yield link
    try:
        source = json.loads(_read(run / "inputs" / "source.json") or "null")
    except ValueError:
        return
    for text in figma_design.strings(source):
        yield from find(text)


def _described(run: Path, meta: dict[str, Any], pulls: list[str]) -> Iterator[Link]:
    boilerplate = _template_keys(meta)
    texts = [_read(path) for path in sorted(run.glob("pr-body*.md"))]
    if not any(texts):
        # A run on someone's open pull request has no file of its own. The last
        # description read, however old, says more than none.
        texts = [(run_pull_request.recent_detail(url, math.inf) or {}).get("body") for url in pulls]
    for text in texts:
        yield from (link for link in find(text) if link.key not in boilerplate)


def listing(meta: dict[str, Any], run_dir: str) -> list[dict[str, str]]:
    """The run's links, grouped by app in KINDS order and otherwise in the
    order they were found."""
    run = Path(run_dir)
    # A run is about a pull request when its first prompt alone is that link.
    pulls = run_pull_request.linked_urls(meta, lambda: _read(run / START_PROMPT))
    found: dict[tuple[str, ...], Link] = {}

    def add(links):
        for link in links:
            known = found.get(link.key)
            # A copy that carries its title says more than a bare one.
            if known is None or (link.title and not known.title):
                found[link.key] = link

    add(filter(None, map(parse, pulls)))
    add(_source(run, meta))
    add(find(_asked(run)))
    add(_described(run, meta, pulls))
    # Frames in a ticket the agent read, which none of the texts above hold.
    add(filter(None, (parse(link["url"]) for link in figma_design.run_links(run))))
    for page in notion_docs.pages(meta, run_dir):
        link = parse(page["url"])
        if link:
            found[link.key] = link._replace(label=page["title"])
    links = sorted(found.values(), key=lambda link: KINDS.index(link.kind))
    return [{"kind": link.kind, "url": link.url, "label": link.label, "title": link.title}
            for link in links[:LIMIT]]
