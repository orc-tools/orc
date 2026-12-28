"""Automations that start when something arrives in a service: a message in a Slack channel, or a change to a Linear issue.

Orc looks there every few minutes, from the moment the automation was saved.
Each arrival starts its own run, up to `A_LOOK` from one look. The others wait
behind one alert, whose button starts them.
"""
from __future__ import annotations

from .engine import match, over, require

# How often Orc looks for each trigger, in seconds.
EVERY = {"slack": 120, "mention": 120, "issue": 300}
A_LOOK = 5
# The most that wait behind the alert. A channel that was busy all night leaves its newest.
KEPT = 100


class Arrivals:
    """`readers` has one for each trigger. `arrived(rule, place)` gives what is
    new there since `place`, oldest first and each with a `key` of its own, and
    how far that reads. `left(rule, count)` says how many more there are."""

    def __init__(self, store, readers, *, lock, enqueue, notify):
        self.store, self.readers, self.lock = store, readers, lock
        self.enqueue, self.notify = enqueue, notify

    def watching(self, kind):
        """The automations that start this way and are on."""
        return [rule for rule in self.store.rules().values() if rule["enabled"] and rule["trigger"]["type"] == kind and not over(rule)]

    def look(self, kind):
        """Look once for every automation that starts this way. One that can't be read never stops the others."""
        problems = []
        for rule in self.watching(kind):
            place = f'{rule["id"]}:seen:{kind}'
            try:
                found, seen = self.readers[kind].arrived(rule, self.store.get(place))
            except ValueError as error:
                problems.append(str(error))
                continue
            with self.lock:
                # It may have been changed, paused or deleted meanwhile. If so, the next look starts where this one did.
                if self.store.rules().get(rule["id"]) == rule:
                    # A look can go back further than the last one ended, so some may be old news.
                    ran = self.store.ran(rule["id"], [item["key"] for item in found])
                    self.start(rule, [item for item in found if item["key"] not in ran and match(rule, item)[0]])
                    if seen:
                        self.store.places({place: seen})
        require(not problems, " ".join(dict.fromkeys(problems)))

    def start(self, rule, found):
        for item in found[:A_LOOK]:
            self.enqueue(rule, item["key"], item)
        if found[A_LOOK:]:
            self.leave(rule, found[A_LOOK:])

    def leave(self, rule, found):
        """Keep what one look didn't start, and say so once: more that comes before somebody answers joins it."""
        key = rule["id"] + ":left"
        # Saved together: one noted as looked at but kept nowhere would be gone.
        with self.store.together():
            alert = self.keep(rule, key, found)
        if alert:
            self.notify(rule, *alert)

    def keep(self, rule, key, found):
        """Save what was left, and return the alert to send unless one is out already."""
        for item in found:
            self.store.started(rule["id"], item["key"])
        left = self.store.get(key) or {}
        entry = self.store.event(left.get("event", ""))
        fresh = not entry or not entry.get("needs")
        found = [*([] if fresh else left["found"]), *found][-KEPT:]
        words = self.readers[rule["trigger"]["type"]].left(rule, len(found))
        if fresh:
            entry = self.store.claim(rule, "left:" + found[0]["key"], {"title": words})
            if not entry:
                return None
        sent = {"title": words, "tone": "info", "sound": "", "stays": "close", "parts": [
            {"type": "text", "text": f"Orc starts up to {A_LOOK} runs at a time, one for each. These wait for you."},
            {"type": "button", "label": "Run them", "does": "left"}]}
        entry["event"]["title"] = words
        entry.update(status="waiting", needs=True, left=True, result=words, steps=[{"type": "remind", "name": "Left waiting", "result": words, "sent": sent}])
        self.store.finish(entry)
        self.store.put(key, {"event": entry["id"], "found": found})
        return (sent, entry["id"]) if fresh else None

    def start_left(self, rule, entry):
        """Start a run for each one that `entry` said was left."""
        left = self.store.get(rule["id"] + ":left") or {}
        require(left.get("event") == entry["id"] and rule["trigger"]["type"] in self.readers,
                "This automation has changed since, so these can’t start it.")
        for item in left["found"]:
            # One that an earlier press started, before Orc stopped, has had its run.
            self.enqueue(rule, item["key"] + ":left", item, manual=True)
        self.store.put(rule["id"] + ":left", {})
        count = len(left["found"])
        entry.update(needs=False, status="ran", result=f"Started {count} more run" + ("" if count == 1 else "s"))
        self.store.finish(entry)
        return {"said": entry["result"], "url": "#automations/" + rule["id"]}
