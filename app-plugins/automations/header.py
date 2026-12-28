"""The Set header button: a Slack channel's topic, before and after, and one write once somebody has seen both.
A header that names the person already needs no press, wherever it was set.

Only the topic's first line changes. The topic is read again as the button is
pressed, and what Slack kept is read back. When that isn't what was sent, both
are shown and nothing is written again: Slack may drop a mention or a link that
an app sends, and another try could drop more.
"""
from __future__ import annotations

from datetime import datetime
import html
import re

import slack_post

from . import engine
from .engine import clean, require
from .posts import Refused, Unsure
from .slack import page_of

SCOPE = "channels:write.topic"
# The emoji a header opens with stays, unless the new line brings its own.
EMOJI = re.compile(r"(?:(?::[\w+'-]+:|[\u2600-\u27bf\U0001f000-\U0001faff]\ufe0f?)\s*)+")
MARK = re.compile(r"{(me|from|to|zone)}")
NAMED = re.compile(r"<@(\w+)\|[^>]*>")


def zone(now=None):
    """What this computer's time zone is called on that day: GMT in winter, BST in summer."""
    return (now or datetime.now()).astimezone().tzname() or ""


def same(sent, kept):
    """Whether Slack kept what it was sent, whichever way it writes an & or a mention."""
    return NAMED.sub(r"<@\1>", html.unescape(sent)).strip() == NAMED.sub(r"<@\1>", html.unescape(kept)).strip()


def filled(line, hours):
    """A line with the hours it leaves open."""
    return MARK.sub(lambda mark: dict(zip(("from", "to"), hours)).get(mark[1], mark[0]), line)


def set_in(part, channel, site):
    """What the button's tick says, and where it leads."""
    return {"said": f"Header set in #{part['channel']}", "url": page_of(channel, site=site)}


class Header:
    def __init__(self, slack):
        self.slack = slack

    def line(self, part, me, before):
        """The new first line, with {from} and {to} still to fill in."""
        line = MARK.sub(lambda mark: {"me": f"<@{me}>", "zone": zone()}.get(mark[1], mark[0]), part["pattern"])
        emoji = EMOJI.match(before)
        return emoji[0] + line if emoji and not EMOJI.match(line) else line

    def place(self, name):
        """What every look and every write needs: the sign-in, the person's own ID and the channel's."""
        link, url = self.slack.connection()
        try:
            tools = link.tools(url)
            me = slack_post.sender(tools)
            require(me, "Slack didn’t say who is signed in, so Orc can’t put you in the header.")
            return link, url, me, *self.slack.place(link, url, name, tools)
        except link.SlackError as error:
            raise Refused(str(error)) from None

    def says(self, part, hours, me, before):
        """Whether the first line is right already. A mention is enough: somebody who set it by hand may write the hours another way."""
        first = before.split("\n", 1)[0]
        if "{me}" in part["pattern"]:
            return re.search(rf"<@{re.escape(me)}[|>]", first) is not None
        return same(filled(self.line(part, me, before), hours), first)

    def already(self, part, hours):
        """The button's tick when the header is right already, or None."""
        link, url, me, channel, site = self.place(part["channel"])
        try:
            before = link.topic(url, channel)
        except link.SlackError as error:
            raise Refused(str(error)) from None
        return set_in(part, channel, site) if self.says(part, hours, me, before) else None

    def look(self, part, hours):
        """The header now and the line that would replace its first, with a name for everybody in either,
        and the button's tick when the header is right already."""
        link, url, me, channel, site = self.place(part["channel"])
        found = {"channel": part["channel"], "url": page_of(channel, site=site), "limit": link.TOPIC_LENGTH}
        try:
            before = link.topic(url, channel)
        except link.SlackError as error:
            if error.code != "missing_scope":
                raise Refused(str(error)) from None
            # The line can still be copied and pasted by hand.
            line = self.line(part, me, "")
            return {**found, "line": line, "people": link.people(url, line), "scope": "channels:read " + SCOPE}, None
        line = self.line(part, me, before)
        return {**found, "before": before, "line": line, "people": link.people(url, before + line),
                **({} if link.sets_topics(url) else {"scope": SCOPE})}, set_in(part, channel, site) if self.says(part, hours, me, before) else None

    def set(self, part, data):
        """Set the header somebody has just seen before and after. `seen` is the one they saw."""
        seen = data.get("seen")
        require(isinstance(seen, str) and len(seen) <= 4000, "Look at the header again before you set it.")
        first, last = (clean(data.get(key) or "", 5) for key in ("from", "to"))
        require(engine.CLOCK.fullmatch(first) and engine.CLOCK.fullmatch(last), "Write the hours as 09:00 and 18:00.")
        link, url, me, channel, site = self.place(part["channel"])
        line = filled(self.line(part, me, seen), (first, last))
        try:
            found = link.set_topic_line(url, channel, line, seen)
        except link.SlackError as error:
            raise (Unsure if error.unanswered else Refused)(
                "Slack didn’t answer, so the header may have changed. Look at it in Slack." if error.unanswered else str(error)) from None
        done = set_in(part, channel, site)
        if same(found["wanted"], found["kept"]):
            return done
        return {**done, "said": f"Slack changed the header in #{part['channel']}", **found, "people": link.people(url, found["wanted"] + found["kept"])}
