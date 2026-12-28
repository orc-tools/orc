"""Posts that wait for a press: what an automation wrote for other people to see.

A run that reaches a Post block stops there. Its words are kept with what its
blocks made and how far its sources had read, and nothing is sent until
somebody presses Post or Skip. The store hands a post to the first press only,
and one that was on its way when Orc stopped is never sent again.
"""
from __future__ import annotations

from . import engine, notices
from .engine import require


class Refused(ValueError):
    """The service said no, or was never asked: nothing was sent, so it can be tried again."""


class Unanswered(Refused):
    """No answer came back, but asking again can't send it twice."""


class Unsure(ValueError):
    """No answer came back, so it may have been sent all the same."""


class Posts:
    """`senders` has one for each service. `words(post)` is what a press would
    send, refused when it can't be, and `send(post, words)` sends it and says
    where it went. One with `repeats` can be asked to send the same post twice
    and still sends it once. `carry_on(rule, entry, held, follow)` runs the blocks
    after it, once `follow` has waited for a press that started something slow."""

    def __init__(self, store, senders, *, alert, changed, rules, carry_on):
        self.store, self.senders = store, senders
        self.alert, self.changed, self.rules, self.carry_on = alert, changed, rules, carry_on
        # The runs whose post is on its way from here. A restart cut off any other that the store calls so.
        self.sending = set()

    def hold(self, rule, entry, index, post, *, name, made, places, lead=""):
        """Stop `entry` at its block `index` until somebody answers, and say that it waits."""
        step, asks = rule["actions"][index], notices.asks(post)
        entry["steps"].append({"type": step["type"], "name": name, "result": asks, "held": True, "post": post})
        entry.update(status="held", needs=True, result=" · ".join(filter(None, (lead, asks))))
        self.replace(rule, entry)
        self.store.settle(entry, {"state": "held", "index": index, "rule": rule, "made": made, "places": places, "lead": lead})
        self.changed()
        self.alert(asks, notices.said(post)[:600], "#automations/%s/%s" % (rule["id"], entry["id"]), {
            "post": notices.short(post), "from": rule["title"], "rule": rule["id"], "event": entry["id"], "step": index,
            "phone": step.get("phone") is True})

    def replace(self, rule, entry):
        """A scheduled post covers all that is new since the last one somebody
        answered, so the ones still waiting are in it. Not in or for a run that has
        sent something: its sources' places were saved then, so only it has its news."""
        kind, url = rule["trigger"]["type"], entry["event"].get("url")
        scheduled = kind in engine.SCHEDULED
        if not scheduled and kind not in engine.GITHUB or self.has_sent(entry, len(entry["steps"]) - 1):
            return
        when = notices.local(entry["at"])
        for older, held in self.store.held(rule["id"]):
            covered = not self.has_sent(older, held["index"]) if scheduled else older["event"].get("url") == url
            if covered and self.store.take(rule["id"], older["id"], held["index"]):
                same_day = notices.local(older["at"]).date() == when.date()
                self.end(older, held, "Replaced by " + (f"the one at {when:%H:%M}" if same_day else notices.short_day(when))
                         + self.maybe(older, held))

    @staticmethod
    def has_sent(entry, index):
        """Whether somebody pressed Post on a block above the one at `index`."""
        return any("post" in step for step in entry["steps"][:index])

    @staticmethod
    def maybe(entry, held):
        """What to add about a post whose service never answered an earlier press."""
        return f'. An earlier press may have been sent, so look in {entry["steps"][held["index"]]["post"]["at"]}' if held.get("unsure") else ""

    def end(self, entry, held, result, places=None, **outcome):
        """End a run at the post it waited with, which was not sent as far as Orc knows."""
        step = entry["steps"][held["index"]]
        step.pop("held", None)
        step.update({"result": result, "failed" if outcome else "skipped": True})
        entry.update({"status": "skipped", "needs": False, "result": result, **outcome})
        self.store.settle(entry, places=places)
        self.changed()

    def unsure(self, entry, held, words):
        self.end(entry, held, words, status="failed", needs=True)

    def pressed(self, rule, data):
        """The run a press is about, and its block."""
        entry, index = self.store.event(str(data.get("event") or "")), data.get("step")
        require(entry and entry["rule"] == rule["id"], "Orc no longer has this post.")
        require(type(index) is int and 0 <= index < len(entry["steps"]) and entry["steps"][index].get("post"), "Choose a post.")
        return entry, index

    def answered(self, entry, index):
        """What an earlier press did, for one that came after it."""
        step = self.store.event(entry["id"])["steps"][index]
        require(not step.get("held"), "Orc is already sending this.")
        return {"said": step["result"], "url": step.get("url", ""), "again": True}

    def skip(self, rule, data):
        entry, index = self.pressed(rule, data)
        held = self.store.take(rule["id"], entry["id"], index)
        if not held:
            return self.answered(entry, index)
        maybe = self.maybe(entry, held)
        said = "Skipped" + (maybe or ". Nothing was sent")
        self.end(entry, held, said, held["places"])
        return {"said": said, "url": "", **({"unsure": True} if maybe else {})}

    def send(self, rule, data):
        """Send what the page showed: the words as they were edited there, or as they were saved."""
        entry, index = self.pressed(rule, data)
        post, text = entry["steps"][index]["post"], data.get("text")
        if not entry["steps"][index].get("held"):
            return self.answered(entry, index)
        if text is not None:
            require(isinstance(text, str), "Send the words as text.")
            post = {**post, "parts": [{"type": "text", "text": text.strip()}] if text.strip() else []}
        sender = self.senders[post["service"]]
        words = sender.words(post)
        held = self.store.take(rule["id"], entry["id"], index)
        if not held:
            return self.answered(entry, index)
        self.sending.add(entry["id"])
        try:
            went = sender.send(post, words)
        except Refused as error:
            self.store.settle(entry, {**held, "unsure": True} if isinstance(error, Unanswered) else held)
            raise ValueError(str(error)) from None
        except Exception as error:
            words = str(error) if isinstance(error, Unsure) else "This may have been sent. Look in %s before you try again." % post["at"]
            self.unsure(entry, held, words)
            return {"said": words, "url": "", "unsure": True}
        finally:
            self.sending.discard(entry["id"])
        return self.sent(rule, entry, held, post, went)

    def sent(self, rule, entry, held, post, went):
        """Save where a post went, then run the blocks below it while the automation still has the same ones."""
        index, result = held["index"], went.get("said") or notices.answered(post, went.get("issue"))
        entry["steps"][index] = {key: value for key, value in entry["steps"][index].items() if key != "held"} | {
            "result": result, "url": went["url"], "post": post, **({"issue": went["issue"]} if went.get("issue") else {})}
        rule, actions, follow = self.rules().get(rule["id"]), held["rule"]["actions"], went.get("follow")
        left = len(actions) > index + 1
        same = bool(left and rule and rule["actions"] == actions)
        changed = "The automation has changed since, so the steps below this one didn’t run" if left and not same else ""
        words = ". ".join(filter(None, (result, changed)))
        entry.update(status="running" if same or follow else "ran", needs=False, result=" · ".join(filter(None, (held["lead"], words))))
        if went.get("run"):
            entry["run"] = went["run"]
        self.store.settle(entry, places=held["places"])
        self.changed()
        if same or follow:
            step = entry["steps"][index]
            self.carry_on(rule if same else {**held["rule"], "actions": actions[:index + 1]}, entry, {
                **held, "lead": " · ".join(filter(None, (held["lead"], changed))), "places": {},
                "made": [*held["made"], {**step, "output": None}]}, follow)
        return {"said": words, "url": went["url"]}

    def recover(self):
        """What a restart cut off may have been sent, so nobody is offered it
        again, unless its service would notice that it had been."""
        for entry, held in self.store.held():
            if held["state"] != "sending" or entry["id"] in self.sending:
                continue
            post = entry["steps"][held["index"]]["post"]
            if getattr(self.senders[post["service"]], "repeats", False):
                self.store.settle(entry, {**held, "state": "held", "unsure": True})
            else:
                self.unsure(entry, held, f'Orc stopped while it was sending this, so it may have been sent. Look in {post["at"]}')

    def waiting(self):
        """Every post that waits, newest first, for the bell of every window. A run
        webhook or a vault's automation can be removed from outside this plugin, and
        nobody can answer a post of one that has gone."""
        rules = self.rules()
        return [{"rule": held["rule"]["id"], "from": held["rule"]["title"], "event": entry["id"], "step": held["index"],
                 "at": entry["at"], "post": notices.short(entry["steps"][held["index"]]["post"])}
                for entry, held in reversed(self.store.held()) if held["state"] == "held" and held["rule"]["id"] in rules]
