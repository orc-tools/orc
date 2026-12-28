"""Slack for automations, with the Slack plugin's own sign-in: its channels,
what is said in them, and posting as the person signed in."""
from __future__ import annotations

from datetime import datetime
import re
import threading
import time

import slack_post
import slack_read
import slack_search

from . import notices
from .engine import match, parse, require
from .posts import Refused, Unsure

# How many channel names the picker starts with before anybody types.
KNOWN = 50
PROFILE = "slack_read_user_profile"
# The search that can only find what is in public channels. Orc never searches private messages for a tag.
SEARCH = "slack_search_public"
# A name in Slack's profile, written `Real Name: Maya Lin` or as JSON.
NAME = re.compile(r'(?:\b(?:real|display)[ _]name|^\W*name)[^\w\n]{1,8}(\w[^"\n,*|<>{}]{0,80})', re.I | re.M)
# Between two lines of one paragraph.
JOINS = re.compile(r"(?<=\S)[ \t]*\n(?=[ \t]*\S)")
# The most pages of 100 messages that one read goes back: for a look, and for a block that collects.
LOOK, COLLECT = 3, 10
DAY = 24 * 3600
WEEK = 7 * DAY
# Slack can take a while to find a new message in a search, so each look for a tag goes back this far.
LATE = 3600
# The most of one message that is kept, and of the line that names it.
WORDS, TITLE = 4000, 160
# An answer this long that holds no message Orc can find is not an empty channel.
EMPTY = 600


def kept_lines(text):
    """Standard Markdown joins two lines that have nothing between them, so
    each one ends with its own line break. Code keeps its lines anyway."""
    return notices.around(notices.FENCE, text, lambda words: JOINS.sub("  \n", words), str)


def page_of(channel, ts=None, site=None):
    """Where a message, or a whole channel, opens in Slack."""
    return slack_read.permalink(site, channel, ts) or f"https://slack.com/app_redirect?channel={channel}" + (f"&message_ts={ts}" if ts else "")


class Slack:
    def __init__(self, context, store):
        self.context, self.store = context, store
        # Each channel's ID and its workspace, looked up once: Orc reads some of them every two minutes.
        self.places = {}
        # Held while a post goes out, so no look finds it in the channel before Orc has noted that it is its own.
        self.posting = threading.Lock()

    def config(self):
        return self.context.get("read_config", lambda: ({}, False))()[0] or {}

    def url(self):
        return slack_search.mcp_url(self.config())

    def link(self):
        return self.context.get("slack_link", lambda: None)()

    def missing(self):
        """What stands between Orc and Slack: `sign-in`, `post` when the sign-in can only read, or nothing. Slack isn't asked."""
        link, url = self.link(), self.url()
        if link is None or not link.signed_in(url):
            return "sign-in"
        return "" if link.granted(url, "chat:write") else "post"

    def connection(self):
        if not self.context.get("allow_network"):
            raise Refused("Slack is unavailable on this instance.")
        link, url = self.link(), self.url()
        if link is None or not link.signed_in(url):
            raise Refused("Orc isn’t signed in to Slack. Sign in from Settings, Slack.")
        return link, url

    def me(self):
        """The name on every post, once Slack has said it."""
        return (self.store.get("slack:me") or {}).get("name", "")

    def meet(self, link, url, tools):
        """Learn the name of the person signed in. Slack names their ID with its send tool, so this asks once for each."""
        person = slack_post.sender(tools)
        if not person or PROFILE not in tools or (self.store.get("slack:me") or {}).get("id") == person:
            return
        try:
            texts, failed = link.call(url, PROFILE, {})
        except link.SlackError:
            return
        found = None if failed else NAME.search("\n".join(texts).replace("\\n", "\n"))
        self.store.put("slack:me", {"id": person, "name": found[1].strip() if found else ""})

    def known(self, rules):
        """Channel names to pick from before anybody types: those in use, those found before and Pull requests' own."""
        used = [row["channel"] for rule in rules for row in (rule["trigger"], *rule["actions"]) if row.get("channel")]
        saved = self.config().get("prManager")
        reviews = saved.get("slackChannels") if isinstance(saved, dict) else None
        names = [*used, *self.store.get("slack:channels", []), *(reviews if isinstance(reviews, list) else [])]
        return list(dict.fromkeys(name.lstrip("#") for name in names if isinstance(name, str)))[:KNOWN]

    def find(self, text):
        """The channels whose name matches what somebody typed, never a direct or group message."""
        link, url = self.connection()
        try:
            tools = link.tools(url)
            tool = tools.get(slack_search.CHANNEL_SEARCH)
            require(tool, "Slack’s server has no channel search.")
            texts, failed = link.call(url, tool["name"], slack_search.channel_arguments(slack_search.properties(tool), text))
            require(not failed, "Slack could not search its channels. Try again.")
            self.meet(link, url, tools)
        except link.SlackError as error:
            raise Refused(str(error)) from None
        names = [*slack_search.channels(texts)]
        if names:
            self.store.put("slack:channels", list(dict.fromkeys([*names, *self.store.get("slack:channels", [])]))[:KNOWN])
        return names

    def place(self, link, url, name, tools):
        """The ID of #`name` and its workspace's address, looked up once."""
        if (url, name) not in self.places:
            self.places[url, name] = slack_search.find_channel(link, url, name, tools)
        return self.places[url, name]

    def heard(self, name, since, apps, most):
        """What was said in #`name` after `since`, oldest first, the newest
        timestamp there, and whether some was too far back to read. Replies in
        threads don't count, and nor does what Orc posted."""
        link, url = self.connection()
        found, length, read, shown = {}, 0, 0, False
        # The place a channel is read to never goes back, so a time that has yet to come can't be a message's own.
        now = time.time() + 60
        try:
            tools = link.tools(url)
            require(slack_read.READ_CHANNEL in tools, "Slack’s server can’t read a channel for Orc.")
            channel, site = self.place(link, url, name, tools)
            for texts, failed in slack_read.pages(link, url, channel, since, most):
                if failed:
                    # It may have been renamed or closed since Orc looked it up.
                    self.places.pop((url, name), None)
                    said = " ".join(texts).strip()
                    raise Refused(f"Slack would not read #{name}: " + (
                        "join the channel in Slack first" if re.search("not_in_channel|channel_not_found", said) else said[:200] or "no reason given"))
                read, length = read + 1, length + sum(map(len, texts))
                shown = shown or any(slack_read.earliest(text) for text in texts)
                found.update((said["ts"], said) for text in texts for said in slack_read.messages(text)
                             if slack_read.TS.fullmatch(said["ts"]) and float(said["ts"]) < now)
        except link.SlackError as error:
            raise Refused(str(error)) from None
        require(shown or length < EMPTY, f"Slack has changed how it writes messages, so Orc can’t read #{name}. Update Orc and try again.")
        stamps = sorted(found, key=float)
        fresh = [found[ts] for ts in stamps if float(ts) > since]
        names = {said["id"]: said["name"] for said in found.values()}
        with self.posting:
            own = set(self.store.get("slack:sent", []))
        return {"url": page_of(channel, site=site), "events": [
                    {**self.event(said, name, channel, site, names), "replies": said["replies"], "tagged": self.tags(said)} for said in fresh
                           if not said["reply"] and (apps or not said["app"]) and f'{channel}:{said["ts"]}' not in own],
                "newest": fresh[-1]["ts"] if fresh else None, "more": read == most and len(fresh) == len(stamps) > 0}

    @staticmethod
    def event(said, name, channel, site, names):
        """A message, as what starts a run or as one that a block collects."""
        ts, text = said["ts"], slack_read.markdown(said["text"], names).strip()[:WORDS]
        first = notices.bare(notices.first_line(text)) or "A message with no words"
        return {"title": f'{said["name"]}: {first}'[:TITLE], "from": said["name"], "channel": name, "text": text, "app": said["app"],
                "at": datetime.fromtimestamp(float(ts)).astimezone().isoformat(timespec="seconds"), "url": page_of(channel, ts, site),
                "key": f"{channel}:{ts}", "thread": {"channel": channel, "ts": ts}}

    def tags(self, said):
        """Whether a message tags the person signed in, as Slack writes it."""
        me = (self.store.get("slack:me") or {}).get("id")
        return bool(me) and re.search(rf"<@{me}(?:\|[^>]*)?>", said["text"]) is not None

    def mentions(self, name, since):
        """The messages in #`name` after `since` that tag the person signed in, oldest first, those in threads too."""
        link, url = self.connection()
        try:
            tools = link.tools(url)
            require(SEARCH in tools, "Slack’s server can’t search messages for Orc.")
            me = slack_post.sender(tools)
            require(me, "Slack didn’t say who is signed in, so Orc can’t look for your name.")
            channel, site = self.place(link, url, name, tools)
            fields = slack_search.properties(tools[SEARCH])
            # `after` leaves out the day it names, in the workspace's own time zone.
            day = datetime.fromtimestamp(since - 2 * DAY).date().isoformat()
            ask = {**slack_search.message_arguments(fields, f"<@{me}> in:<#{channel}> after:{day}"),
                   **{key: value for key, value in (("sort", "timestamp"), ("limit", 20), ("include_context", False)) if key in fields}}
            texts, failed = link.call(url, SEARCH, ask)
            if failed:
                raise Refused(f"Slack would not search #{name}: " + (" ".join(texts).strip()[:200] or "no reason given"))
        except link.SlackError as error:
            raise Refused(str(error)) from None
        found = {said["ts"]: said for text in texts for said in slack_read.found(text)
                 if said["channel"] == channel and said["id"] != me and float(said["ts"]) > since}
        return [{**self.event(said, name, channel, site, {}), "url": said["url"] or page_of(channel, said["ts"], site), "replies": said["replies"],
                 "tagged": True, "thread": {"channel": channel, "ts": said["thread"]}} for _, said in sorted(found.items(), key=lambda row: float(row[0]))]

    def today(self, step):
        """Everything said in a channel in the last day, with who answered, and every tag there, for a page that shows how things stand."""
        name, since = step["channel"], time.time() - DAY
        tagged = {event["key"]: event for event in self.mentions(name, since)}
        heard = self.heard(name, since, step["apps"], COLLECT)
        # A tag at the top of the channel is in both. The channel's own has how many replied.
        events = {**tagged, **{event["key"]: {**event, "tagged": event["tagged"] or event["key"] in tagged} for event in heard["events"] if event["text"]}}
        items = [{"id": "slack:" + key.split(":")[1], "source": "slack", "key": key,
                  "title": event["title"].split(": ", 1)[-1], "from": event["from"], "at": event["at"], "url": event["url"], "text": event["text"],
                  "tagged": event["tagged"], "open": not event["replies"],
                  "state": notices.count(event["replies"], "reply", "replies") or "Nobody has replied"}
                 for key, event in sorted(events.items(), key=lambda row: row[1]["at"])]
        return {"result": f"{notices.count(len(items), 'message')} in the last day" if items else f"Nothing in #{name} in the last day",
                "output": "\n".join(f'{item["from"]}: {item["text"]} ({item["state"]})' for item in items), "items": items,
                "source": {"id": "slack", "name": "#" + name, "url": heard["url"]}}

    def collect(self, step, place):
        """What was said since a block last read a channel, or in the last seven days."""
        if step.get("reads") == "day":
            return self.today(step)
        since = place or f"{time.time() - WEEK:.6f}"
        heard = self.heard(step["channel"], float(since), step["apps"], COLLECT)
        said = [event for event in heard["events"] if event["text"]]
        writers = {(event["app"], event["from"]) for event in said}
        apps = sum(app for app, _ in writers)
        by = " and ".join(filter(None, (notices.count(len(writers) - apps, "person", "people"), notices.count(apps, "app"))))
        number = ("The newest " if heard["more"] else "") + notices.count(len(said), "message")
        return {"result": f"{number} from {by}" if said else f'Nothing new in #{step["channel"]}',
                "output": "\n".join(f'{event["from"]}: {event["text"]}' for event in said), "cursor": heard["newest"] or since}

    def arrived(self, rule, place):
        """The messages in a rule's channel since Orc last looked, or since it was saved or turned on."""
        trigger, since = rule["trigger"], parse(rule["since"]).timestamp()
        heard = self.heard(trigger["channel"], max(float(place or 0), since), trigger["apps"], LOOK)
        return heard["events"], heard["newest"]

    def newest(self, rule):
        """The newest message that would start a rule, or None when none of the last few hundred would."""
        trigger = rule["trigger"]
        heard = self.heard(trigger["channel"], 0, trigger["apps"], LOOK)
        return next((event for event in reversed(heard["events"]) if match(rule, event)[0]), None)

    @staticmethod
    def left(rule, count):
        return f'{notices.count(count, "more message")} in #{rule["trigger"]["channel"]}'

    def words(self, post):
        words = notices.markdown(post["parts"])
        require(words, "Write something to post.")
        require(len(words) <= slack_post.TEXT_MAX,
                f"This is {len(words):,} characters. Slack takes up to {slack_post.TEXT_MAX:,} here, so shorten it and post it again.")
        return words

    def send(self, post, words):
        link, url = self.connection()
        name, thread, site = post["at"].lstrip("#"), post.get("thread") or {}, None
        if post["does"] == "reply" and not thread:
            raise Refused("Orc no longer knows which message this answers.")
        try:
            tools = link.tools(url)
            channel = thread.get("channel")
            if not channel:
                # Looked up at every press: a channel can have been renamed since somebody chose it.
                channel, site = slack_search.find_channel(link, url, name, tools)
        except link.SlackError as error:
            raise Refused(str(error)) from None
        with self.posting:
            ts, page = self._send(link, url, name, channel, words, tools, thread.get("ts"))
            if ts:
                self.store.places({"slack:sent": [f"{channel}:{ts}"]})
        return {"url": page or page_of(channel, ts, site)}

    def test(self, post):
        """Send a post to the person signed in and nobody else."""
        words = self.words(post)
        link, url = self.connection()
        try:
            tools = link.tools(url)
        except link.SlackError as error:
            raise Refused(str(error)) from None
        person = slack_post.sender(tools)
        require(person, "Slack didn’t say who is signed in, so Orc can’t send you a test.")
        try:
            self._send(link, url, post["at"].lstrip("#"), person, words, tools)
        except Unsure:
            raise Refused("Slack didn’t answer, so your test may have arrived. Look in Slack before you send another.") from None

    @staticmethod
    def _send(link, url, name, channel, words, tools, thread=None):
        try:
            return slack_post.send(link, url, name, channel, kept_lines(words), thread, tools)
        except link.SlackError as error:
            raise (Unsure if getattr(error, "unanswered", False) else Refused)(str(error)) from None


class Mentions:
    """What starts an automation each time somebody tags the person signed in, in one channel or a thread there."""

    def __init__(self, slack):
        self.slack = slack

    def arrived(self, rule, place):
        since = parse(rule["since"]).timestamp()
        found = self.slack.mentions(rule["trigger"]["channel"], max(float(place or 0) - LATE, since))
        return found, found[-1]["key"].split(":")[1] if found else None

    def newest(self, rule):
        found = self.slack.mentions(rule["trigger"]["channel"], time.time() - WEEK)
        return next((event for event in reversed(found) if match(rule, event)[0]), None)

    @staticmethod
    def left(rule, count):
        return f'{notices.count(count, "more tag")} in #{rule["trigger"]["channel"]}'
