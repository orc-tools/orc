"""What Orc already knows of somebody's own work, for the blocks that collect it:
their pull requests, today's meetings and their Orc runs."""
from __future__ import annotations

from datetime import datetime, timedelta

import event_alerts
import webhooks

from . import notices
from .engine import parse, require
from .sources import SetUp

# What each block reads, and why it can't while that is off or has nothing to read.
PULLS, CALENDAR = "pull-requests", "calendar"
OFF = {PULLS: "Turn on Pull requests in Settings, Plugins.", CALENDAR: "Turn on Calendar in Settings, Plugins."}
# What a run waits for somebody with. Everything else event_alerts.py names has ended.
WAITS = {"attention", "plan", "ship"}
STANDS = {**event_alerts.LABELS, "failed": "Run failed"}
# The most guests that a meeting's line names.
GUESTS = 5


def ended(row):
    """When a run finished: when it merged, or when its last turn ended."""
    meta = row["meta"]
    turn = meta.get("headlessTurn") or {}
    at = meta.get("mergedAt") or turn.get("endedAt") or turn.get("idleAt")
    return parse(at) if at else datetime.fromtimestamp(row["mtime"]).astimezone()


def invited(names):
    more = len(names) - GUESTS
    return ", ".join(names[:GUESTS]) + (f" and {more} more" if more > 0 else "")


class Own:
    def __init__(self, context, provider):
        self.context, self.provider = context, provider
        self.calendar_set_up = SetUp(lambda: self.provider(CALENDAR).connected())

    def missing(self):
        """What stands between a block and what it reads, by block: `off`, `setup` or nothing."""
        pulls, calendar = self.provider(PULLS), self.provider(CALENDAR)
        # An instance that may not use the network has no use for either.
        reads = self.context.get("allow_network")
        return {"pulls": "off" if not pulls else "setup" if reads and not pulls.ready() else "",
                "meetings": "off" if not calendar else "setup" if reads and not self.calendar_set_up() else ""}

    def service(self, name):
        found = self.provider(name)
        require(found, OFF[name])
        return found

    def pulls(self, step, place):
        """Every open pull request that somebody opened or was asked to review.
        All of them each time: what counts is where each one stands now."""
        rows = self.service(PULLS).open_pulls()
        return {"result": notices.count(len(rows), "open pull request") or "No open pull requests",
                "output": notices.listed((row["title"], row["says"], row["place"], row["url"]) for row in rows)}

    def meetings(self, step, place):
        """Today's meetings, the ones that are over included."""
        rows = self.service(CALENDAR).today()
        require(rows is not None, "Connect a calendar in Settings, Calendar.")
        return {"result": notices.count(len(rows), "meeting") + " today" if rows else "No meetings today",
                "output": notices.listed((f'{notices.local(row["start"]):%H:%M} to {notices.local(row["end"]):%H:%M}', row.get("title") or "(No title)",
                                          invited(row.get("guests") or []), row.get("join") or "") for row in rows)}

    def runs(self, step, place):
        """The Orc runs that finished since a block last asked, or in the last seven days, and every one that waits for somebody now."""
        now = datetime.now().astimezone()
        since, page = parse(place) if place else now - timedelta(days=7), f'http://127.0.0.1:{self.context.get("orc_port", 4173)}/#'
        done, waiting = [], []
        for row in self.context.get("listed_runs", list)():
            event = event_alerts.run_event(row["meta"], None)
            if not event:
                continue
            about = webhooks.payload(event[0], row["id"], row["meta"])
            words = about["title"], STANDS[event[0]], about["repo"]
            if event[0] in WAITS:
                # What somebody put away waits for nobody.
                if not row["settled"]:
                    waiting.append((*words, page + row["id"]))
            elif (at := ended(row)) > since:
                done.append((at, (*words, about.get("prUrl") or page + row["id"])))
        done = [line for _, line in sorted(done, key=lambda one: one[0], reverse=True)]
        said = [notices.count(len(done), "run") + " finished"] if done else []
        if waiting:
            said.append((f"{len(waiting):,}" if done else notices.count(len(waiting), "run")) + " waiting for you")
        return {"result": ", ".join(said) or "No runs finished or waiting", "output": notices.listed([*done, *waiting]), "cursor": now.isoformat()}
