"""What an agent does with automations for somebody who asks for one in a run's Chat: see what there is to add, look up
the answers, add it, and take it back. It gets here with `orc-automation`.

It adds a template that a plugin brings, or one automation the agent wrote down from their words, and nothing else. A zip
from somebody else, the approval of a script and every press that reaches another service stay on Orc's own pages.
"""
from __future__ import annotations

from copy import deepcopy
from datetime import datetime
import os
import uuid

from . import describe, engine, scripts
from .engine import require, stamp
from .posts import Refused
from .share import OPTIONAL, needs

# Where the store keeps what was added from a Chat or a template, newest last, and how much of it.
ADDED, KEPT = "added", 200
# Which of Linear's choices answer each kind of question.
LINEAR = {"team": "teams", "linear": "projects", "assignee": "people"}


def fitting(found, text):
    """The choices that say some words, in their name or in what is saved for them."""
    return {value: name for value, name in found.items() if text.casefold() in f"{value}\n{name}".casefold()}


class Chat:
    """`service` is the Automations service."""

    def __init__(self, service):
        self.service, self.store = service, service.store

    def post(self, action, data):
        does = {"list": self.list, "show": self.show, "choices": self.choices, "add": self.add, "undo": self.undo}.get(action)
        require(does, "Unknown action.")
        return does(data)

    # What there is to add, and what answers its questions.

    def list(self, data):
        """The templates, each with what they already have from it, and every automation they have."""
        return {"templates": [{"name": name, "title": bundle["title"], "about": bundle["about"], "here": self.here(name, bundle)}
                              for name, bundle in self.service.share.templates().items()], "automations": self.have()}

    def show(self, data):
        """What a template asks and what Orc knows that answers it or, with no template, how to write an automation down."""
        name = data.get("template")
        known = {"projects": self.known("project"), "vaults": self.known("vault"), "channels": [*self.known("channel")], "me": self.service.slack.me(),
                 "unready": self.unready()}
        if not name:
            return {**known, "schema": describe.SCHEMA, "now": datetime.now().strftime("%A %Y-%m-%dT%H:%M"), "automations": self.have()}
        bundle = self.service.share.template(name)
        return {**known, "title": bundle["title"], "about": bundle["about"], "needs": bundle["needs"], "here": self.here(name, bundle),
                "questions": [{**row, "optional": row["kind"] in OPTIONAL} for row in bundle["questions"]],
                "automations": [{"title": rule["title"], "on": rule.get("on") is True} for rule in bundle["automations"]]}

    def choices(self, data):
        """What there is to pick from for one kind of question that fits some words."""
        text = engine.clean(data.get("text") or "", 80).lstrip("#")
        found = self.known(str(data.get("kind")), text)
        require(found is not None, "There is nothing to look up for that. Ask for it.")
        return {"choices": fitting(found, text)}

    def have(self):
        return [{"id": key, "title": rule["title"], "on": rule["enabled"], "trigger": rule["trigger"], "startable": engine.startable(rule)}
                for key, rule in self.service.rules().items()]

    def here(self, template, bundle):
        """What they already have from a template: all that was added from it, and anything that goes by one of its names."""
        made = {key for row in self.added() if row["template"] == template for key in row["rules"]}
        names = {rule["title"].casefold() for rule in bundle["automations"]}
        return [{"id": key, "title": rule["title"], "on": rule["enabled"]} for key, rule in self.store.rules().items()
                if key in made or rule["title"].casefold() in names]

    def unready(self):
        """The services that still have to be connected in Orc before what uses them works."""
        service, own = self.service, self.service.own.missing()
        found = {"Slack": service.slack.missing(), "Linear": service.linear.missing(), "Notion": service.notion.missing(), "GitHub": own["pulls"],
                 "Calendar": own["meetings"], "MCP client": service.tools.missing(), "Vaults": not service.provider("vaults")}
        return [name for name, missing in found.items() if missing]

    def known(self, kind, text=""):
        """What there is to pick from for a kind of question, by what is saved for it, or None when it is typed."""
        service = self.service
        if kind == "project":
            return {path: slug or os.path.basename(path) for path, slug in service.projects().items()}
        if kind == "vault":
            return service.vaults()
        if kind == "channel":
            seen = service.slack.known(service.rules().values())
            return {name: name for name in (seen if not text or text in seen else [*seen, *service.slack.find(text)])}
        if kind not in LINEAR:
            return None
        return {**({"me": "Me"} if kind == "assignee" else {}), **service.linear.choices()[LINEAR[kind]]}

    def answers(self, questions, given):
        """A template's answers as its window on the page sends them, once every question that needs one has one."""
        require(isinstance(given, dict) and all(isinstance(said, str) for said in given.values()), "Give each answer as text.")
        given, asked = {key: said.strip() for key, said in given.items() if said.strip()}, {row["id"]: row for row in questions}
        odd = [key for key in given if key not in asked]
        require(not odd, f"This template has no question {', '.join(odd)}.")
        left = [f"{key} ({row['label']})" for key, row in asked.items() if key not in given and row["kind"] not in OPTIONAL]
        require(not left, f"Still to answer: {', '.join(left)}. Nothing was added.")
        return {key: self.answer(asked[key], said) for key, said in given.items()}

    def answer(self, row, said):
        """One answer, found by what is saved or by its name. When its service can't be asked it stays as typed, as on the page."""
        kind = row["kind"]
        if kind == "vault" and said.casefold() == "new":
            return {"new": True}
        said = os.path.expanduser(said) if kind == "project" else said.lstrip("#") if kind == "channel" else said
        try:
            found = self.known(kind, said)
        except Refused:
            found = None
        if found is None:
            return {"value": said}
        # A project goes by the name of its folder, and of its repository without its owner, too.
        short = os.path.basename if kind == "project" else str
        fits = [value for value in found if value == said] or [
            value for value, name in found.items() if said.casefold() in {one.casefold() for one in (value, name, short(value), short(name))}]
        near = ", ".join([name if name == value else f"{name} ({value})" for value, name in fitting(found, said).items()][:5])
        require(len(fits) == 1, f"{row['label']}: {'more than one goes by' if fits else 'there is no'} “{said}”.{near and f' Close to it: {near}.'} Nothing was added.")
        return {"value": fits[0], "name": found[fits[0]]}

    # Adding it.

    def add(self, data):
        """Add a template with their answers, or the one automation the agent wrote down. All of it, or nothing."""
        require(self.service.live(), "This instance can only preview automations.")
        run, again, template = self.run(data), data.get("again") is True, data.get("template")
        if template:
            bundle = self.service.share.template(template)
            # This can ask Slack and Linear, which the scheduler must not wait for.
            given = self.answers(bundle["questions"], data.get("answers") or {})
        with self.service.lock:
            if template:
                self.once(self.here(template, bundle), again)
                self.service.share.add(bundle, {}, given, template, run)
            else:
                rule = self.written(data.get("rule"))
                self.once(self.like(rule), again)
                self.store.save(rule, **self.noted([rule], rule["title"], run))
                self.service.refresh_run_rules()
            row = self.added()[-1]
        uses = needs(rule for key, rule in self.store.rules().items() if key in row["rules"])
        return {"added": self.card(row), "unready": [name for name in self.unready() if name in uses]}

    def run(self, data):
        """The run whose Chat asked. A worker that another run started has no Chat of its own to ask in."""
        run = data.get("run")
        meta = self.service.share.meta(run) if isinstance(run, str) and engine.RUN_ID.fullmatch(run) else {}
        require(run and meta.get("runId") == run, "Name the run whose Chat asked for this.")
        require(meta.get("route") != "orchestration-worker", "Only a Chat that somebody writes in can add an automation.")
        return run

    def written(self, rule):
        """The automation an agent wrote down, checked as one that is described on the page."""
        rule = describe.checked(rule, self.service.projects(), self.service.vaults(), self.service.startable())
        require(rule["trigger"]["type"] != "watch", "Set a watch with orc-watch, which gives it a card of its own in this Chat.")
        require(rule["actions"][0]["type"] != "webhook", "Only the person can add a webhook. They do that on Orc’s Automations page.")
        return self.service.unapproved(rule, uuid.uuid4().hex)

    def like(self, rule):
        """Their automations that go by the same name, or start the same way to do the same in the same project."""
        def does(one):
            return (one["trigger"], one["filters"], one.get("project") or "",
                    [{key: value for key, value in step.items() if key not in ("name", "asks", "approved")} for step in one["actions"]])
        return [{"title": one["title"], "on": one["enabled"]} for one in self.service.rules().values()
                if one["title"].casefold() == rule["title"].casefold() or does(one) == does(rule)]

    @staticmethod
    def once(found, again):
        require(again or not found, "They already have " + ", ".join(f"“{row['title']}” ({'on' if row['on'] else 'off'})" for row in found)
                + ". Nothing was added. Ask whether they want another, and pass --again only once they say yes.")

    # What was added, and taking it back.

    def added(self):
        return self.store.get(ADDED, [])

    def noted(self, rules, title, run, template="", vaults=()):
        """What to save together with new automations, for the card in the Chat that asked and for Undo: what was added, and how
        each vault made for it began."""
        store = self.service.vault_service().store if vaults else None
        row = {"id": uuid.uuid4().hex, "run": run, "at": stamp(), "title": title, "template": template,
               "rules": {rule["id"]: rule["title"] for rule in rules},
               "vaults": [{"slug": slug, "name": store.name(slug), "seal": store.seal(slug)} for slug in vaults]}
        return {ADDED: [*self.added(), row][-KEPT:]}

    def watches(self, run_id):
        """The watches a run set, for the card in its Chat: what each watches,
        what it does then, and how its last check went."""
        watches, _, _ = self.store.chat_sources(ADDED)
        found = []
        for rule in watches.get(run_id, ()):
            last, started = self.store.watch_summary(rule["id"])
            nxt = engine.preview(rule, [])["event"] if rule["enabled"] else None
            found.append({
                "id": rule["id"], "title": rule["title"], "at": rule.get("created") or rule.get("since"),
                "enabled": rule["enabled"], "finished": rule.get("finished"), "trigger": rule["trigger"],
                "project": rule.get("project", ""), "actions": rule["actions"], "otherwise": rule.get("otherwise", []),
                "next": nxt and nxt["at"], "run": started, "last": last})
        return deepcopy(sorted(found, key=lambda watch: watch["at"] or ""))

    def cards(self, run):
        """What one run's Chat added, oldest first."""
        _, additions, rules = self.store.chat_sources(ADDED)
        return [deepcopy(self.card(row, rules)) for row in additions.get(run, ())]

    def card(self, row, rules=None):
        """Something that was added as it is now: what is on, what each one that is off waits for, and what an Undo left."""
        if rules is None:
            rules = self.store.rules()
        vaults = self.service.vaults() if row["vaults"] else {}
        buttons = {key: {"button": part["label"], "from": rules[one]["title"]} for one in row["rules"] if one in rules for step in rules[one]["actions"]
                   for part in step.get("parts") or [] if part.get("does") == "on" for key in part["automations"]}

        def now(key, title):
            rule = rules.get(key)
            if not rule:
                return {"id": key, "title": title, "gone": True}
            kind, on = rule["trigger"]["type"], rule["enabled"]
            ahead = engine.preview(rule, [])["event"] if on and kind in engine.SCHEDULED else None
            return {"id": key, "title": rule["title"], "on": on, "trigger": rule["trigger"], "filters": rule["filters"], "next": ahead and ahead["at"],
                    "until": rule.get("onUntil"), "ran": rule.get("last") if kind == "once" and not on else None,
                    "approve": scripts.waiting(rule), **buttons.get(key, {"button": ""})}

        def made(vault):
            slug, stays = vault["slug"], vault.get("stays", "")
            # One that an Undo deleted is gone even when a new one has its name since.
            gone = bool(row.get("undoneAt") and not stays or slug not in vaults and self.service.provider("vaults"))
            return {"slug": slug, "name": vault["name"] if gone else vaults.get(slug, vault["name"]), "gone": gone, "stays": stays}
        added = {"automations": [now(*one) for one in row["rules"].items()], "vaults": [made(one) for one in row["vaults"]]}
        return {**{key: row.get(key) for key in ("id", "at", "title", "template", "undoneAt")}, **added,
                "undo": not row.get("undoneAt") and any(not one.get("gone") for one in (*added["automations"], *added["vaults"]))}

    def undo(self, data):
        """Take back what was added, with each vault made for it that nobody has used. A run can only take back what its own Chat
        added, and names which when that is more than one thing. Doing it twice changes nothing."""
        require(self.service.live(), "This instance can only preview automations.")
        wanted, run = data.get("id"), data.get("run")
        with self.service.lock:
            rows = self.added()
            found = [row for row in rows if run and row["run"] == run and (row["id"] == wanted if wanted else self.card(row)["undo"])]
            require(found, "This Chat has added nothing that is still there to undo.")
            require(len(found) == 1, "This Chat added more than one: " + ", ".join(f"“{row['title']}” ({row['id']})" for row in found) + ". Name the one to undo.")
            [row] = found
            if not row.get("undoneAt"):
                for key in row["rules"].keys() & self.store.rules().keys():
                    self.service.change("delete", {"id": key}, False)
                for vault in row["vaults"]:
                    vault["stays"] = self.put_away(vault)
                row["undoneAt"] = stamp()
                self.store.put(ADDED, rows)
        self.service.chats_changed(row["run"])
        return {"added": self.card(row)}

    def put_away(self, vault):
        """Delete a vault that was made for an automation, or say why it stays."""
        service, slug = self.service.provider("vaults"), vault["slug"]
        if not service:
            return "Vaults is off"
        if slug not in service.store.slugs():
            return ""
        # What the vault itself does on a schedule goes with it.
        user = next((rule["title"] for key, rule in self.service.rules().items()
                     if not key.startswith(f"vault:{slug}:") and any(step.get("vault") == slug for step in rule["actions"])), "")
        if user:
            return f"“{user}” uses it"
        if not service.unused(slug, vault["seal"]):
            return "it has been used since"
        service.delete(slug)
        return ""
