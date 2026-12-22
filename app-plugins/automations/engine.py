"""Local automation definitions, durable event claims and side-effect-free matching."""
from __future__ import annotations

import contextlib
import json
import re
import sqlite3
import uuid
from datetime import datetime, timedelta

import webhooks

from . import notices

DAYS = "mon tue wed thu fri sat sun".split()
GITHUB = {"ci", "main", "review", "feedback"}
ACTIONS = {"page", "proposal", "release", "remind", "run", "prompt", "models", "linear", "note", "script"}
# A watch only opens plan runs, leaves notes and alerts: never ships, pushes or merges.
WATCH_ACTIONS = {"run", "note", "remind"}
LANGUAGES = ("bash", "python", "typescript")
SITE = re.compile(r"(?:\*\.)?(?:[a-z0-9-]+\.)+[a-z](?:[a-z0-9-]*[a-z0-9])?")
WATCH_DAYS, WATCH_MAX_DAYS = 30, 180
CLOCK = re.compile(r"(?:[01]\d|2[0-3]):[0-5]\d")
PULL_URL = re.compile(r"https://github\.com/([A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+)/pull/(\d+)/?", re.ASCII)
RUN_ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,200}")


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


def watch_check(data):
    """What a watch looks at: a GitHub pull request, or a shell command whose
    exit code says met (0) or not yet (1)."""
    require(isinstance(data, dict), "Choose what to watch.")
    if data.get("type") == "pr":
        url = clean(data.get("url"), 300).rstrip("/")
        found = PULL_URL.fullmatch(url)
        require(found, "Paste a GitHub pull request link.")
        return {"type": "pr", "url": url, "repo": found[1], "number": int(found[2])}
    require(data.get("type") == "command", "Watch a pull request or a command.")
    command = clean(data.get("command"), 2000)
    require(command, "Enter the command to run.")
    # Only the Automations page approves a command: Service.approve sets this.
    return {"type": "command", "command": command, "approved": False}


def script(row, project, projects):
    """A step that runs the person's own script, sandboxed unless they chose full access."""
    text = row.get("text", "")
    require(clean(text, 8000), "Write the script to run.")
    require(row.get("language") in LANGUAGES, "Choose Bash, Python or TypeScript.")
    access, sites = row.get("access", "sandbox"), row.get("sites") or []
    require(access in ("sandbox", "full"), "Choose what the script can access.")
    require(not project or project in projects, "Choose a configured project.")
    require(isinstance(sites, list) and len(sites) <= 20, "List up to 20 sites.")
    sites = [clean(site).lower() for site in sites] if access == "sandbox" else []
    for site in sites:
        # The sandbox's proxy would take a .localhost name to this computer.
        require(SITE.fullmatch(site) and not site.endswith(".localhost"), f"“{site}” is not a site name. Use one like api.example.com.")
    # Leading spaces are part of a script. Only the Automations page approves one: Service.approve.
    return {"type": "script", "text": text.replace("\r\n", "\n").strip("\n"), "language": row["language"],
            "access": access, "sites": sites, "approved": False}


def notification(row, projects):
    """A notification someone laid out themselves: a header, then lines and buttons in their order."""
    parts, title = row.get("parts"), clean(row.get("title") or "", 200)
    tone, sound, stays, phone = (row.get(key) for key in ("tone", "sound", "stays", "phone"))
    require(isinstance(parts, list) and len(parts) <= 12, "A notification holds up to 12 parts.")
    require(tone in (None, "info", "success", "error") and stays in (None, "", "close") and phone in (None, True, False),
            "Check how the notification looks.")
    step = {"type": "remind", "title": title, "tone": tone or "info", "sound": clean(sound or "", 100),
            "stays": stays or "", "parts": []}
    if phone is not None:
        step["phone"] = phone
    for part in parts:
        require(isinstance(part, dict) and part.get("type") in ("text", "quote", "button"), "Choose text, a quote or a button.")
        if part["type"] != "button":
            text = clean(part.get("text") or "", 8000)
            if text:
                step["parts"].append({"type": part["type"], "text": text})
            continue
        label, does = clean(part.get("label") or "", 80), part.get("does") or "result"
        require(label, "Name each button.")
        require(does in ("result", "link", "run", "automation", "later", "copy"), "Choose what the button does.")
        made = {"type": "button", "label": label, "does": does}
        if does in ("run", "copy"):
            made["text"] = clean(part.get("text") or "", 4000)
            require(made["text"], f"Say what “{label}” should " + ("do." if does == "run" else "copy."))
        if does == "run":
            made["project"] = clean(part.get("project") or "", 1024)
            require(made["project"] in projects, f"Choose a project for “{label}”.")
        if does == "link":
            made["url"] = clean(part.get("url") or "", 1000)
            require(notices.safe_link(made["url"]) or made["url"].startswith("{{"),
                    f"Give “{label}” a link that starts with https://.")
        if does == "automation":
            made["automation"] = clean(part.get("automation") or "", 300)
            require(made["automation"], f"Choose the automation “{label}” runs.")
        if does == "later":
            made["wait"] = part.get("wait") or "1h"
            require(made["wait"] in ("1h", "3h", "tomorrow"), f"Choose when “{label}” reminds you.")
        step["parts"].append(made)
    require(title or step["parts"], "Write something for the notification to say.")
    return step


def names(rows):
    """Each block's name, checked: a field such as {{Draft: first line}} has to find one block."""
    given = [clean(row["name"], 60) for row in rows if row.get("name")]
    require(len(set(given)) == len(given) and not any(set("{}:") & set(name) for name in given),
            "Give each block a name of its own, without { } or :.")
    return [row["name"].strip() for row in notices.named(rows)]


def watch_until(value, now=None):
    now = now or datetime.now().astimezone()
    if not value:
        return (now + timedelta(days=WATCH_DAYS)).isoformat(timespec="minutes")
    try:
        until = parse(clean(value))
    except ValueError:
        raise ValueError("Choose when to stop watching.") from None
    if until <= now:
        # A watch that ran out and is turned on again gets a fresh window.
        return watch_until("", now)
    require(until <= now + timedelta(days=WATCH_MAX_DAYS), f"Watch for at most {WATCH_MAX_DAYS} days.")
    return until.isoformat(timespec="minutes")


def watch_target(check):
    return f'{check["repo"]}#{check["number"]}' if check["type"] == "pr" else "the command"


def schedule(data):
    require(isinstance(data, dict), "Choose a trigger.")
    kind = data.get("type")
    if kind in GITHUB:
        return {"type": kind}
    if kind == "watch":
        minutes = data.get("minutes")
        require(type(minutes) is int and 5 <= minutes <= 1440, "Check every 5 to 1440 minutes.")
        return {"type": kind, "minutes": minutes, "check": watch_check(data.get("check")),
                "until": watch_until(data.get("until"))}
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
    watch = kind == "watch"
    rule = {"title": title, "trigger": trigger, "project": project, "enabled": data.get("enabled", True) is True,
            "notify": watch or data.get("notify") is True, "filters": [], "actions": []}
    origin = data.get("origin")
    if origin:
        require(isinstance(origin, str) and RUN_ID.fullmatch(origin), "Check the run that set this watch.")
        rule["origin"] = origin
    for row in filters:
        require(isinstance(row, dict) and row.get("field") in fields, "Choose a filter for this trigger.")
        value = clean(row.get("value"))
        require(value, "Enter the text to match.")
        rule["filters"].append({"field": row["field"], "value": value, "exclude": row.get("exclude") is True})
    require(all(isinstance(row, dict) for row in actions), "Choose an action.")
    for i, row in enumerate(actions):
        action = row.get("type")
        if action == "webhook":
            require(kind == "lifecycle" and not i, "Put the webhook first after a run trigger.")
            rule["actions"].append({"type": "webhook"})
            continue
        require(kind != "lifecycle" or action != "run", "A run trigger cannot start another run.")
        require(not watch or action in WATCH_ACTIONS, "A watch can only start a plan run, leave a note or remind you.")
        if not i and kind in GITHUB:
            require(action == kind, "Keep the GitHub action paired with its trigger.")
        else:
            require(action in ACTIONS, "Choose an action for this trigger.")
        if action == "script":
            rule["actions"].append(script(row, project, projects))
            continue
        if action == "remind" and row.get("parts") is not None:
            rule["actions"].append(notification(row, projects))
            continue
        text = clean(row.get("text", ""), 8000)
        if action in {"prompt", "remind", "proposal", "page", "run", "note"}:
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
    for step, name in zip(rule["actions"], names(actions)):
        step["name"] = name
    for i, step in enumerate(rule["actions"]):
        early = notices.below(rule["actions"], i, notices.texts(step))
        require(not early, f"Move “{step['name']}” below “{early[0].split(':')[0]}”, which it uses." if early else "")
    if watch:
        rule["otherwise"] = otherwise(data.get("otherwise", []))
    model = clean(data.get("model", ""), 100)
    require(not model or re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9._-]*", model), "Check the model name.")
    rule["model"] = model
    rule["tools"] = "none" if data.get("tools") == "none" else "default"
    require(rule["tools"] != "none" or all(a["type"] not in ("page", "run") for a in rule["actions"]),
            "Page updates and Orc runs need their usual tools.")
    return rule


def otherwise(rows):
    """What a watch does when it ends without its condition: the pull request
    closed, the watch ran out, or its check kept failing. Notes and alerts only."""
    require(isinstance(rows, list) and len(rows) <= 4, "Choose up to four steps for when the watch ends.")
    steps = []
    for row in rows:
        require(isinstance(row, dict) and row.get("type") in ("note", "remind"),
                "When a watch ends it can only leave a note or remind you.")
        text = clean(row.get("text", ""), 8000)
        require(text, "Tell Orc what the note should say.")
        steps.append({"type": row["type"], "text": text})
    return steps


def uses_model(rule):
    """Whether a step drafts with the automation's own model (usesModel in describe.js)."""
    return any(step["type"] in {"prompt", "proposal", *GITHUB} for step in rule["actions"])


def startable(rule):
    """Whether a notification's button can start this automation. A project's own is started from its project."""
    return not rule["id"].startswith("campaign:") and rule["trigger"]["type"] not in {"lifecycle", "builtin", *GITHUB}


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
    if kind == "watch":
        # The first check runs as soon as the watch is set or turned back on;
        # after that one check per interval. A check missed while the Mac slept
        # or Orc was closed runs once when it is back, not once per missed slot.
        at = anchor if not rule.get("last") or last < anchor else last + timedelta(minutes=trigger["minutes"])
        if preview or at <= now:
            yield at.isoformat(), {"at": at.isoformat(), "title": rule["title"]}
        return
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

    def change(self, key, edit):
        """Save ``edit(body)`` over what is stored now, unless it returns None,
        so two changes at once both land. A run webhook keeps its model and
        steps beside its other options, not in a rule."""
        table = "state" if key.startswith("webhook:") else "rules"
        with self.db() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute(f"SELECT body FROM {table} WHERE id=?", (key,)).fetchone()
            body = edit(json.loads(row[0])) if row else None
            if body is not None:
                db.execute(f"UPDATE {table} SET body=? WHERE id=?", (json.dumps(body), key))
            return body is not None

    def move_model(self, key, old, new):
        """Put ``new`` where the automation still drafts with ``old``."""
        self.change(key, lambda body: {**body, "model": new} if body.get("model") == old else None)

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

    def event(self, key):
        with self.db() as db:
            row = db.execute("SELECT body FROM events WHERE id=?", (key,)).fetchone()
            return json.loads(row[0]) if row else None

    def history(self, key):
        with self.db() as db:
            return [json.loads(r[0]) for r in db.execute(
                "SELECT body FROM events WHERE rule=? ORDER BY rowid DESC LIMIT 80", (key,))]
