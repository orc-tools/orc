"""A new page in Notion, made with the tool its own server has for it. Orc's MCP
client holds the sign-in, and a press makes the page.

Notion reads tags of its own in Markdown, and some reach past the page they are
in: one moves a page that exists, another calls somebody. Part of what a page
says is other people's words, so nothing in it gets there as a tag.
"""
from __future__ import annotations

import re

from . import notices
from .engine import require
from .sources import SetUp

HOST, CREATE = "mcp.notion.com", "notion-create-pages"
# Between a mark and what follows it, so that it is only a character and still reads the same.
APART = "\u200b"
# The tags that lead to something outside a page. These come apart wherever they are: where Orc sees code, Notion may see none.
REACHES = re.compile(r"<(?=/?(?:page|database|data-source|folder|file|mention|synced|custom|external|meeting|agent))", re.I)
# What starts any tag. An address between the same brackets is a link.
TAG = re.compile(r"<(?=[/a-z!?])(?!https?:)", re.I)
# That, and what starts a sum. What has a \ before it is only a character already.
MARK = re.compile(r"\\.|%s|\$" % TAG.pattern, re.I)
# A line across, or one that makes the line above it a heading. Then a table's second row, and what begins below the line before it.
ACROSS = r"\s*([-*_=])(?:\s*\1)*\s*$"
DIVIDES = re.compile(r"\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)+\|?\s*$")
BEGINS = re.compile(notices.BLOCK.pattern + r"|\s*(?:`{3}|~{3})|" + ACROSS)
# A line that nothing can go on from: a heading, a row of a table, a line across and code by its indent.
ENDS = re.compile(r"\s*(?:#{1,6}\s|\|)|(?: {4}|\t)|" + ACROSS)
QUOTE = re.compile(r"\s*> ?")


def plain(text):
    """Words with nothing in them that Notion would take for more than words."""
    return MARK.sub(lambda found: {"<": "<" + APART, "$": "\\$"}.get(found[0], found[0]), text)


def goes_on(line, after):
    """Whether `after` is the next line of the paragraph `line` is in."""
    while QUOTE.match(line) and QUOTE.match(after):
        line, after = QUOTE.sub("", line, count=1), QUOTE.sub("", after, count=1)
    return bool(line.strip() and after.strip()) and not ENDS.match(line) and not BEGINS.match(after)


def broken(text):
    """Lines that stay lines: Notion runs those of a paragraph together, unless each says that it ends."""
    lines, made, table = text.split("\n"), [], False
    for line, after in zip(lines, [*lines[1:], ""]):
        table = bool(line.strip()) and (table or bool(DIVIDES.match(after)))
        ends = not table and goes_on(line, after) and not line.endswith("\\")
        made.append(line.rstrip() + "\\" if ends else line)
    return "\n".join(made)


def content(words):
    """A post's words as Notion's own kind of Markdown, for a page that reads as the post did."""
    made = notices.around(notices.FENCE, words, lambda text: broken(notices.around(notices.SPAN, text, plain, str)), str)
    return REACHES.sub("<" + APART, made)


class Notion:
    def __init__(self, tools):
        self.tools, self.signed_in = tools, SetUp(self.server)

    def server(self):
        """Notion's server in MCP client, once somebody has signed in to it there."""
        client = self.tools.client()
        return next((row["id"] for row in client.servers() if row["host"] == HOST and client.signed_in(row["id"])), None)

    def missing(self):
        return self.tools.missing(self.signed_in)

    # The rest is what a press does (posts.py).

    def words(self, post):
        """What a press sends: the server, and the page as its tool takes it. The first line of the words is the title."""
        title, text = notices.titled(notices.markdown(post["parts"]))
        require(title, "Give the page a title.")
        server = self.server()
        require(server, "Sign in to Notion in MCP client.")
        return server, {"parent": {"page_id": post["page"]},
                        "pages": [{"properties": {"title": TAG.sub("<" + APART, title)}, "content": content(text)}]}

    def send(self, post, words):
        server, given = words
        return {"url": self.tools.found_link(self.tools.run(server, "Notion", CREATE, given, done="made the page"))}
