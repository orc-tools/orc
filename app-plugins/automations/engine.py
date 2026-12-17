"""Local automation definitions, durable event claims and side-effect-free matching."""
from __future__ import annotations

import contextlib
import json
import re
import sqlite3
import uuid
from datetime import datetime, timedelta

import webhooks

DAYS = "mon tue wed thu fri sat sun".split()
GITHUB = {"ci", "main", "review", "feedback"}
ACTIONS = {"page", "proposal", "release", "remind", "run", "prompt", "models", "linear"}
CLOCK = re.compile(r"(?:[01]\d|2[0-3]):[0-5]\d")


def stamp():
    return datetime.now().astimezone().isoformat(timespec="seconds")


def parse(value):
    return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone()


def require(condition, message):
    if not condition:
        raise ValueError(message)


def clean(value, limit=160):
    require(isinstance(value, str) and len(value.strip()) <= limit and "\0" not in value, "Check the text length.")
    return value.strip()


def schedule(data):
    require(isinstance(data, dict), "Choose a trigger.")
    kind = data.get("type")
    if kind in GITHUB:
        return {"type": kind}
    if kind == "lifecycle":
        events, repos = data.get("events", list(webhooks.EVENTS)), data.get("repos", [])
        webhooks.validate_filters(events, repos)
        return {"type": kind, "events": events, "repos": repos}
    if kind == "once":
        at = clean(data.get("at"))
        require(re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d", at), "Choose a date and time.")
        parse(at)
        return {"type": kind, "at": at}
    if kind in ("meeting", "every"):
        minutes = data.get("minutes")
        low, high = (1, 1440) if kind == "meeting" else (5, 10080)
        require(type(minutes) is int and low <= minutes <= high, f"Choose {low} to {high} minutes.")
        return {"type": kind, "minutes": minutes}
    times, days = data.get("times"), data.get("days")
    require(kind == "days" and isinstance(times, list) and 0 < len(times) <= 24
            and all(isinstance(t, str) and CLOCK.fullmatch(t) for t in times), "Choose a time.")
    require(isinstance(days, list) and days and all(d in DAYS for d in days), "Pick at least one day.")
    weeks = data.get("everyWeeks", 1)
    require(type(weeks) is int and 1 <= weeks <= 4, "Pick an interval of one to four weeks.")
    return {"type": kind, "days": [d for d in DAYS if d in days], "times": sorted(set(times)), "everyWeeks": weeks}


def definition(data, projects, vaults):
    require(isinstance(data, dict), "Choose an automation.")
    title = clean(data.get("title"), 100)
    require(title, "Name this automation.")
    trigger = schedule(data.get("trigger"))
    kind = trigger["type"]
    project = clean(data.get("project", ""), 1024)
    filters, actions = data.get("filters", []), data.get("actions", [])
    require(isinstance(filters, list) and len(filters) <= 10, "Choose up to ten filters.")
    require(isinstance(actions, list) and 0 < len(actions) <= 8, "Choose one to eight actions.")
    fields = {"title", "guest", "calendar"} if kind == "meeting" else {"title", "author", "branch"} if kind in GITHUB else set()
    if kind == "lifecycle":
        fields = {"title", "repo", "phase"}
    rule = {"title": title, "trigger": trigger, "project": project, "enabled": data.get("enabled", True) is True,
            "notify": data.get("notify") is True, "filters": [], "actions": []}
    for row in filters:
        require(isinstance(row, dict) and row.get("field") in fields, "Choose a filter for this trigger.")
        value = clean(row.get("value"))
        require(value, "Enter the text to match.")
        rule["filters"].append({"field": row["field"], "value": value, "exclude": row.get("exclude") is True})
    for i, row in enumerate(actions):
        require(isinstance(row, dict), "Choose an action.")
        action = row.get("type")
        if action == "webhook":
            require(kind == "lifecycle" and not i, "Put the webhook first after a run trigger.")
            rule["actions"].append({"type": "webhook"})
            continue
        require(kind != "lifecycle" or action != "run", "A run trigger cannot start another run.")
        if not i and kind in GITHUB:
            require(action == kind, "Keep the GitHub action paired with its trigger.")
        else:
            require(action in ACTIONS, "Choose an action for this trigger.")
        text = clean(row.get("text", ""), 8000)
        if action in {"prompt", "remind", "proposal", "page", "run"}:
            require(text, "Tell Orc what this step should do.")
        step = {"type": action, "text": text}
        if action == "linear":
            require(row.get("scope") in ("team", "project"), "Choose a Linear team or project.")
            step.update(scope=row["scope"], value=clean(row.get("value", "")))
            require(step["value"], "Enter the team key or project name.")
        if action in {"page", "proposal"}:
            require(row.get("vault") in vaults, "Choose an available vault.")
            step["vault"] = row["vault"]
        if action == "run" or kind in GITHUB:
            require(project in projects, "Choose a configured project.")
            if kind in GITHUB:
                require(projects[project], "Choose a project with a GitHub origin.")
        rule["actions"].append(step)
    model = clean(data.get("model", ""), 100)
    require(not model or re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9._-]*", model), "Check the model name.")
    rule["model"] = model
    rule["tools"] = "none" if data.get("tools") == "none" else "default"
    require(rule["tools"] != "none" or all(a["type"] not in ("page", "run") for a in rule["actions"]),
            "Page updates and Orc runs need their usual tools.")
    return rule


def match(rule, event):
    for condition in rule["filters"]:
        field, value = condition["field"], condition["value"]
        actual = event.get("guests" if field == "guest" else field) or ""
        if isinstance(actual, list):
            actual = "\n".join(actual)
        if (value.casefold() in str(actual).casefold()) == condition.get("exclude", False):
            return False, f"{field.capitalize()} " + ("contained" if condition.get("exclude") else "didn’t contain") + f" “{value}”"
    return True, "All filters matched" if rule["filters"] else "No filters"


def occurrences(rule, now, meetings, *, preview=False):
    trigger = rule["trigger"]
    kind = trigger["type"]
    if kind in GITHUB or kind in ("builtin", "lifecycle"):
        return
    if kind == "meeting":
        for event in meetings or ():
            at = parse(event["start"]) - timedelta(minutes=trigger["minutes"])
            if (str(event["id"]) + "@" + event["start"]) in rule.get("ranFor", []):
                continue
            if parse(event["start"]) > now and (preview or at <= now):
                yield str(event["id"]) + "@" + event["start"], {**event, "at": at.isoformat()}
        return
    anchor = parse(rule.get("since") or now.isoformat())
    last = parse(rule["last"]) if rule.get("last") else anchor
    if kind == "once":
        times = [parse(trigger["at"])]
    elif kind == "every":
        times = [max(last, anchor) + timedelta(minutes=trigger["minutes"])]
    else:
        times = []
        for offset in range(-7, 37):
            day = now.date() + timedelta(days=offset)
            if DAYS[day.weekday()] not in trigger["days"]:
                continue
            gap = (day - last.date()).days
            if rule.get("last") and 0 < gap <= 7 * (trigger.get("everyWeeks", 1) - 1):
                continue
            for clock in trigger["times"]:
                at = parse(f"{day}T{clock}")
                if at > max(anchor, last):
                    times.append(at)
    if preview:
        at = next((t for t in times if t > now), None) if kind == "days" else times[0]
    else:
        at = max((t for t in times if t <= now), default=None)
    if at:
        yield at.isoformat(), {"at": at.isoformat(), "title": rule["title"]}


def preview(rule, meetings, event=None, now=None):
    now = now or datetime.now().astimezone()
    lifecycle = rule["trigger"]["type"] == "lifecycle"
    if lifecycle and not event:
        event = webhooks.sample(rule["trigger"]["events"][0])
        if rule["trigger"]["repos"]:
            event["repo"] = rule["trigger"]["repos"][0].split("/")[-1]
    if event:
        ok, why = match(rule, event)
        if lifecycle and event.get("event") not in rule["trigger"]["events"]:
            ok, why = False, "The run event did not match"
        if rule["trigger"]["type"] == "meeting" and not event.get("start"):
            ok, why = False, "This event has no meeting time"
        if event.get("start") and rule["trigger"]["type"] == "meeting":
            at = parse(event["start"]) - timedelta(minutes=rule["trigger"]["minutes"])
            event = {**event, "at": at.isoformat()}
    else:
        event = next((e for _, e in occurrences(rule, now, meetings, preview=True) if match(rule, e)[0]), None)
        ok, why = (True, match(rule, event)[1]) if event else (False, "Waiting for a matching event")
    return {"matches": ok, "reason": why, "event": event, "steps": [a["type"] for a in rule["actions"]] if ok else []}


class Store:
    def __init__(self, root):
        self.root = root
        root.mkdir(mode=0o700, parents=True, exist_ok=True)
        with self.db() as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS rules (id TEXT PRIMARY KEY, body TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS state (id TEXT PRIMARY KEY, body TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS events (
                    id TEXT PRIMARY KEY, rule TEXT, occurrence TEXT, at TEXT, body TEXT,
                    UNIQUE(rule, occurrence));
                CREATE TABLE IF NOT EXISTS claims (rule TEXT, occurrence TEXT, PRIMARY KEY(rule, occurrence));
                CREATE INDEX IF NOT EXISTS timeline ON events(rule, at DESC);
            """)

    @contextlib.contextmanager
    def db(self):
        with contextlib.closing(sqlite3.connect(self.root / "local.sqlite", timeout=10)) as db, db:
            yield db

    def get(self, key, default=None):
        with self.db() as db:
            row = db.execute("SELECT body FROM state WHERE id=?", (key,)).fetchone()
            return json.loads(row[0]) if row else default

    def webhook_options(self):
        with self.db() as db:
            return {k: json.loads(body) for k, body in db.execute(
                "SELECT id, body FROM state WHERE id GLOB 'webhook:*' AND id NOT GLOB 'webhook:*:*'")}

    def put(self, key, value):
        with self.db() as db:
            db.execute("INSERT OR REPLACE INTO state VALUES (?,?)", (key, json.dumps(value)))

    def rules(self):
        with self.db() as db:
            return {key: json.loads(body) for key, body in db.execute("SELECT id,body FROM rules ORDER BY rowid")}

    def save(self, rule):
        with self.db() as db:
            db.execute("INSERT INTO rules VALUES (?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body",
                       (rule["id"], json.dumps(rule)))

    def delete(self, key):
        with self.db() as db:
            db.execute("DELETE FROM rules WHERE id=?", (key,))
            db.execute("DELETE FROM events WHERE rule=?", (key,))
            db.execute("DELETE FROM claims WHERE rule=?", (key,))
            db.execute("DELETE FROM state WHERE id=? OR substr(id,1,?)=?", (key, len(key) + 1, key + ":"))

    def claim(self, rule, occurrence, event):
        entry = {"id": uuid.uuid4().hex, "at": stamp(), "event": event, "status": "running",
                 "result": "Running", "rule": rule["id"], "steps": []}
        with self.db() as db:
            # Only pollable sources can replay an occurrence after its history expires.
            if rule["trigger"]["type"] != "lifecycle" and not db.execute(
                    "INSERT OR IGNORE INTO claims VALUES (?,?)", (rule["id"], occurrence)).rowcount:
                return None
            changed = db.execute("INSERT OR IGNORE INTO events VALUES (?,?,?,?,?)",
                                 (entry["id"], rule["id"], occurrence, entry["at"], json.dumps(entry))).rowcount
            if changed:
                db.execute("DELETE FROM events WHERE rule=? AND rowid NOT IN "
                           "(SELECT rowid FROM events WHERE rule=? ORDER BY rowid DESC LIMIT 200)",
                           (rule["id"], rule["id"]))
                return entry

    def finish(self, entry):
        with self.db() as db:
            db.execute("UPDATE events SET body=? WHERE id=?", (json.dumps(entry), entry["id"]))

    def history(self, key):
        with self.db() as db:
            return [json.loads(r[0]) for r in db.execute(
                "SELECT body FROM events WHERE rule=? ORDER BY rowid DESC LIMIT 80", (key,))]
