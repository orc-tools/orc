"""Local automation definitions, durable event claims and side-effect-free matching."""
from __future__ import annotations

import contextlib
import json
import re
import sqlite3
import threading
import uuid
from datetime import datetime, timedelta

import run_terminal
import sqlite_cache
import webhooks

from . import notices

DAYS = "mon tue wed thu fri sat sun".split()
GITHUB = {"ci", "main", "review", "feedback"}
ACTIONS = {"page", "proposal", "board", "remind", "banner", "run", "prompt", "note", "script", *notices.COLLECTS, *notices.POSTS}
# A watch only opens plan runs, leaves notes, alerts and asks to post: never ships, pushes or merges.
WATCH_ACTIONS = {"run", "note", "remind", *notices.POSTS}
LANGUAGES = ("bash", "python", "typescript")
SITE = re.compile(r"(?:\*\.)?(?:[a-z0-9-]+\.)+[a-z](?:[a-z0-9-]*[a-z0-9])?")
WATCH_DAYS, WATCH_MAX_DAYS = 30, 180
CLOCK = re.compile(r"(?:[01]\d|2[0-3]):[0-5]\d")
PULL_URL = re.compile(r"https://github\.com/([A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+)/pull/(\d+)/?", re.ASCII)
RUN_ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,200}")
CHANNEL = re.compile(r"[\w.-]{1,80}")
# What Set header puts in place of a header's first line, and the marks it fills in.
HEADER = "{me} {from} - {to} {zone}"
HEADER_MARKS = {"me", "from", "to", "zone"}
# A rule that starts these ways covers what is new each time, so its newest post says what an older one would have.
SCHEDULED = {"days", "every", "once"}
# These start when something arrives in a service, which Orc finds by looking there.
ARRIVES = {"slack", "mention", "issue"}
# What an issue in Linear can be waiting at, as Linear calls each kind of status.
STAGES = ("triage", "backlog", "unstarted", "started")
# What can happen to a Linear issue that starts an automation.
ISSUE_EVENTS = ("created", "status", "assigned", "comment")
# What a filter is called where its field has another name.
FILTERS = {"text": "Message"}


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


def laid_out(row, noun, button="button"):
    """The parts somebody put in order: the words of each line and quote checked, each button still to check."""
    parts = row.get("parts")
    require(isinstance(parts, list) and len(parts) <= 12, f"{noun} holds up to 12 parts.")
    for part in parts:
        require(isinstance(part, dict) and part.get("type") in ("text", "quote", "button"), "Choose text, a quote or a button.")
        if part["type"] == "button":
            label = clean(part.get("label") or "", 80)
            require(label, f"Name each {button}.")
            yield {**part, "label": label}
        elif text := clean(part.get("text") or "", 8000):
            yield {"type": part["type"], "text": text}


def link(part, start):
    """Where a button leads: an address that starts one of these ways, or a field that will."""
    url = clean(part.get("url") or "", 1000)
    require(url.startswith("{{") or url.startswith(start) and notices.safe_link(url),
            f"Give “{part['label']}” a link that starts with https://.")
    return url


def channel(row):
    """The name of the Slack channel somebody chose."""
    name = clean(row.get("channel") or "").lstrip("#")
    require(CHANNEL.fullmatch(name), "Choose a Slack channel.")
    # Slack names a group message this way. Orc never reads or writes one.
    require(not name.startswith("mpdm-"), "Choose a channel, not a group message.")
    return name


def phones(row):
    """Whether somebody's phone hears that a post is ready."""
    require(row.get("phone") in (None, True, False), "Choose whether your phone hears about it.")
    return row.get("phone") is True


def message(row, trigger):
    """A Slack message somebody laid out: where it goes, a header, then lines, quotes and links in their order."""
    goes = row.get("goes") or "new"
    require(goes in ("new", "thread"), "Choose a new message or a reply.")
    require(goes == "new" or trigger.get("type") in ("slack", "mention"), "Only an automation that a Slack message starts can reply in its thread.")
    # A reply belongs in the thread it answers, which is in the channel that started this.
    step = {"type": "slack", "channel": channel(trigger if goes == "thread" else row), "title": clean(row.get("title") or "", 200),
            "parts": [], "phone": phones(row)}
    if goes == "thread":
        step["goes"] = goes
    for part in laid_out(row, "A message", "link"):
        # Slack shows a button as a link, so it only ever opens something.
        step["parts"].append({"type": "button", "label": part["label"], "url": link(part, "https://")}
                             if part["type"] == "button" else part)
    require(step["title"] or step["parts"], "Write something for the message to say.")
    return step


def written(row, noun):
    """The one text of a block that has no other parts."""
    parts = [*laid_out({"parts": row.get("parts") or []}, noun)]
    require(all(part["type"] == "text" for part in parts), "Write what it says as text.")
    return [{"type": "text", "text": "\n\n".join(part["text"] for part in parts)}]


def new_page(row):
    """A page to create in Notion: the page it goes under, and what it says."""
    step = {"type": "notion", "under": clean(row.get("under") or "", 1000), "title": clean(row.get("title") or "", 1000),
            "parts": written(row, "A page"), "phone": phones(row)}
    require(notices.notion_page(step["under"]), "Paste the link of the Notion page this goes under. A database’s link won’t do.")
    require(step["title"], "Give the page a title.")
    return step


def change(row):
    """A change in Linear somebody laid out: what it does, to what, and in which words. What was picked from
    a list keeps the name it had there, to show."""
    does = row.get("does") or "create"
    require(does in ("create", "comment", "status", "update"), "Choose what to do in Linear.")
    step = {"type": "change", "does": does, "phone": phones(row)}

    def keep(*keys):
        step.update((key, clean(row.get(key) or "", 1000 if key in ("title", "issue") else 200)) for key in keys)

    if does == "create":
        keep("team", "teamName", "title", "status", "assignee", "assigneeName")
        require(step["team"], "Choose a Linear team.")
        if step["assignee"].casefold() == "me":
            step.update(assignee="me", assigneeName="Me")
    elif does == "update":
        keep("project", "projectName")
        step["health"] = row.get("health") or "onTrack"
        require(step["project"], "Choose a Linear project.")
        require(step["health"] in notices.HEALTH, "Choose how the project is doing.")
    else:
        keep("issue", *(["status"] if does == "status" else []))
        require(step["issue"], "Say which issue, such as PAY-214.")
        require(does != "status" or step["status"], "Choose a status.")
    if does != "status":
        step["parts"] = written(row, "A change")
        require(does != "create" or step["title"], "Give the issue a title.")
        require(does == "create" or step["parts"][0]["text"], "Write something to post.")
    return step


def figma_link(row):
    """The link of the Figma file whose comments somebody wants."""
    link = clean(row.get("file") or "", 1000)
    require(notices.figma_file(link), "Paste the link of a Figma design, FigJam, Slides or Make file.")
    return link


def tool(row):
    """A tool of a server in MCP client, and what goes into it. What was picked from a list keeps the name it had there, to show."""
    step = {"type": row["type"], **{key: clean(row.get(key) or "", 200) for key in ("server", "serverName", "tool", "toolName")}}
    require(step["server"], "Choose a server.")
    require(step["tool"], "Choose a tool.")
    rows = row.get("inputs") or []
    require(isinstance(rows, list) and len(rows) <= 100 and all(isinstance(one, dict) for one in rows), "Check what goes into the tool.")
    found = {clean(one.get("key"), 200): (one.get("label"), clean(one.get("text") or "", 8000)) for one in rows}
    step["inputs"] = [{"key": key, "label": clean(label or key, 200), "text": text} for key, (label, text) in found.items() if key and text]
    return {**step, "phone": phones(row)} if row["type"] == "act" else step


def hours(row, first="09:00", last="18:00"):
    """The part of a day something covers, as (from, to)."""
    first, last = row.get("from") or first, row.get("to") or last
    require(all(isinstance(at, str) and CLOCK.fullmatch(at) for at in (first, last)), "Choose the hours, such as 09:00 to 18:00.")
    return first, last


def does(part, projects):
    """A notification's or a banner's button, checked: what it says, what it does and what that needs."""
    label, kind = part["label"], part.get("does") or "result"
    require(kind in ("result", "link", "run", "compose", "automation", "on", "header", "later", "copy", "terminal"), "Choose what the button does.")
    made = {"type": "button", "label": label, "does": kind}
    if kind in ("run", "copy", "compose"):
        made["text"] = clean(part.get("text") or "", 4000)
        require(made["text"], f"Say what “{label}” should " + ("copy." if kind == "copy" else "do."))
    if kind in ("run", "compose"):
        made["project"] = clean(part.get("project") or "", 1024)
        # A prompt that only gets filled in can leave the project to whoever starts it.
        require(made["project"] in projects or kind == "compose" and not made["project"], f"Choose a project for “{label}”.")
    if kind == "link":
        made["url"] = link(part, ("https://", "#"))
    if kind == "terminal":
        # Typed as it was written: no field is filled in, so nobody else's words reach a shell.
        made["command"] = clean(part.get("command") or "", 4000)
        require(made["command"], f"Write the command “{label}” types.")
        require(run_terminal.typeable(made["command"]), f"The command “{label}” types holds a character a terminal can’t show.")
    if kind == "automation":
        made["automation"] = clean(part.get("automation") or "", 300)
        require(made["automation"], f"Choose the automation “{label}” runs.")
    if kind == "on":
        chosen = part.get("automations")
        require(isinstance(chosen, list) and 0 < len(chosen) <= 8, f"Choose the automations “{label}” turns on.")
        made["automations"] = list(dict.fromkeys(clean(one, 300) for one in chosen))
        made["until"] = hours({"to": part.get("until")})[1]
    if kind == "header":
        made["channel"], made["pattern"] = channel(part), clean(part.get("pattern") or HEADER, 200)
        marks = set(re.findall(r"{(\w*)}", made["pattern"]))
        require("\n" not in made["pattern"] and marks <= HEADER_MARKS, "Write the header as one line, with {me}, {from}, {to} and {zone}.")
    if kind == "later":
        made["wait"] = part.get("wait") or "1h"
        require(made["wait"] in ("1h", "3h", "tomorrow"), f"Choose when “{label}” reminds you.")
    return made


def banner(row, projects):
    """A banner on the prompt screen: what it says, its buttons, and the hours of the day it shows."""
    first, last = hours(row)
    require(first < last, "Show the banner until later in the day than it starts.")
    parts = [does(part, projects) if part["type"] == "button" else part for part in laid_out({"parts": row.get("parts") or []}, "A banner")]
    title = clean(row.get("title") or "", 200)
    require(title, "Write what the banner says.")
    require(row.get("art") in (None, "", "ring"), "Choose the banner’s picture.")
    return {"type": "banner", "title": title, "parts": parts, "from": first, "to": last, "art": row.get("art") or ""}


def rota(row):
    """Where a rota is kept, and the name to look for on it."""
    step = {"type": "rota", "from": row.get("from") or "notion", "link": clean(row.get("link") or "", 1000), "who": clean(row.get("who") or "", 100)}
    require(step["from"] in ("notion", "calendar"), "Choose where the rota is.")
    require(step["who"], "Enter the name to look for on the rota.")
    require(step["from"] == "calendar" or notices.PAGE.fullmatch(step["link"]), "Paste the link of the rota in Notion.")
    require(not step["link"] or notices.safe_link(step["link"]), "Give the rota a link that starts with https://.")
    return step


def notification(row, projects):
    """A notification someone laid out themselves: a header, then lines and buttons in their order."""
    tone, sound, stays, phone = (row.get(key) for key in ("tone", "sound", "stays", "phone"))
    require(tone in (None, "info", "success", "error") and stays in (None, "", "close") and phone in (None, True, False),
            "Check how the notification looks.")
    step = {"type": "remind", "title": clean(row.get("title") or "", 200), "tone": tone or "info",
            "sound": clean(sound or "", 100), "stays": stays or "", "parts": []}
    if phone is not None:
        step["phone"] = phone
    for part in laid_out(row, "A notification"):
        step["parts"].append(does(part, projects) if part["type"] == "button" else part)
    require(step["title"] or step["parts"], "Write something for the notification to say.")
    return step


def names(rows):
    """Each block's name, checked: a field such as {{Draft: first line}} has to find one block."""
    given = [clean(row["name"], 60) for row in rows if row.get("name")]
    require(len(set(given)) == len(given) and not any(set("{}:") & set(name) for name in given),
            "Give each step a name of its own, without { } or :.")
    return [row["name"].strip() for row in notices.named(rows, notices.NAMES)]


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


def weekdays(days):
    require(isinstance(days, list) and days and all(day in DAYS for day in days), "Pick at least one day.")
    return [day for day in DAYS if day in days]


def schedule(data):
    require(isinstance(data, dict), "Choose a trigger.")
    kind = data.get("type")
    if kind in GITHUB:
        return {"type": kind}
    if kind == "slack":
        return {"type": kind, "channel": channel(data), "apps": data.get("apps") is not False}
    if kind == "mention":
        return {"type": kind, "channel": channel(data)}
    if kind == "issue":
        team, events = clean(data.get("team") or ""), data.get("events", ["created", "status"])
        require(team, "Choose a Linear team.")
        require(isinstance(events, list) and events and all(event in ISSUE_EVENTS for event in events), "Choose what happens to an issue.")
        return {"type": kind, "team": team, "teamName": clean(data.get("teamName") or ""), "events": [event for event in ISSUE_EVENTS if event in events]}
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
        trigger = {"type": kind, "minutes": minutes}
        if kind == "every" and any(data.get(key) not in (None, "") for key in ("days", "from", "to")):
            first, last = hours(data)
            # The same hour twice would be a whole day or none of it.
            require(first != last, "Choose hours that end at another time than they start.")
            trigger.update(days=weekdays(DAYS if data.get("days") is None else data["days"]), **{"from": first, "to": last})
        return trigger
    times = data.get("times")
    require(kind == "days" and isinstance(times, list) and 0 < len(times) <= 24
            and all(isinstance(t, str) and CLOCK.fullmatch(t) for t in times), "Choose a time.")
    days = weekdays(data.get("days"))
    weeks = data.get("everyWeeks", 1)
    require(type(weeks) is int and 1 <= weeks <= 4, "Pick an interval of one to four weeks.")
    return {"type": kind, "days": days, "times": sorted(set(times)), "everyWeeks": weeks}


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
    fields = {"lifecycle": {"title", "repo", "phase"}, "slack": {"text", "from"}, "mention": {"text", "from"}, "issue": {"title", "status", "assignee"}}.get(kind, fields)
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
        require(not watch or action in WATCH_ACTIONS,
                "A watch can only start a plan run, leave a note, remind you or write something for you to post.")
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
        if action in ("banner", "rota"):
            rule["actions"].append(banner(row, projects) if action == "banner" else rota(row))
            continue
        if action in ("lookup", "act"):
            rule["actions"].append(tool(row))
            continue
        if action in notices.POSTS:
            rule["actions"].append(message(row, trigger) if action == "slack" else change(row) if action == "change" else new_page(row))
            continue
        if action == "channel":
            require(row.get("reads") in (None, "", "new", "day"), "Choose which messages to read.")
            rule["actions"].append({"type": action, "channel": channel(row), "apps": row.get("apps") is not False,
                                    **({"reads": "day"} if row.get("reads") == "day" else {})})
            continue
        if action == "figma":
            rule["actions"].append({"type": action, "file": figma_link(row)})
            continue
        text = clean(row.get("text", ""), 8000)
        if action in {"prompt", "remind", "proposal", "page", "run", "note"}:
            require(text, "Tell Orc what this step should do.")
        step = {"type": action, "text": text}
        if action == "linear":
            require(row.get("scope") in ("team", "project"), "Choose a Linear team or project.")
            step.update(scope=row["scope"], value=clean(row.get("value", "")))
            require(step["value"], "Choose a Linear team or project.")
            if row.get("valueName"):
                step["valueName"] = clean(row["valueName"], 200)
            if row.get("stage"):
                require(row["stage"] in STAGES, "Choose where the issues wait.")
                step["stage"] = row["stage"]
            if row.get("label"):
                step["label"] = clean(row["label"], 100)
        if action in {"page", "proposal", "board"}:
            require(row.get("vault") in vaults, "Choose an available vault.")
            step["vault"] = row["vault"]
        if action == "board":
            require(any(above["type"] in notices.COLLECTS for above in rule["actions"]), "Put a step that collects something above the vault board.")
            step.update(project=clean(row.get("project") or "", 1024), compose=clean(row.get("compose") or "", 4000), alert=row.get("alert") is not False)
            require(not step["project"] or step["project"] in projects, "Choose a configured project.")
        if action in notices.AGENTS and row.get("phone") is True:
            step["phone"] = True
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
    require(rule["tools"] != "none" or all(a["type"] not in notices.AGENTS for a in rule["actions"]),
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


def others_words(rule, index):
    """Where the block at `index` gets words other people wrote: what started
    the run, and the blocks above it that read a service."""
    return {rule["trigger"]["type"]} & ARRIVES | {step["type"] for step in rule["actions"][:index]} & notices.OTHERS


def ask_first(rule, saved=None):
    """Mark the blocks that start an agent only once somebody presses: the ones
    given what other people wrote. One that started by itself on such words
    before Orc asked still does, until it is given them from anywhere else."""
    before = {step["name"]: (at, step) for at, step in enumerate(notices.named((saved or {}).get("actions", [])))}
    for index, step in enumerate(rule["actions"]):
        given = others_words(rule, index) if step["type"] in notices.AGENTS else None
        if given:
            at, old = before.get(step["name"], (0, {"asks": True}))
            if old.get("asks") or not given <= others_words(saved, at):
                step["asks"] = True


def uses_model(rule):
    """Whether a step drafts with the automation's own model (usesModel in describe.js)."""
    return any(step["type"] in {"prompt", "proposal", *GITHUB} for step in rule["actions"])


def startable(rule):
    """Whether a notification's button can start this automation. A project's own is started from its project."""
    return not rule["id"].startswith("campaign:") and rule["trigger"]["type"] not in {"lifecycle", "builtin", *GITHUB, *ARRIVES}


def match(rule, event):
    for condition in rule["filters"]:
        field, value = condition["field"], condition["value"]
        actual = event.get("guests" if field == "guest" else field) or ""
        if isinstance(actual, list):
            actual = "\n".join(actual)
        if (value.casefold() in str(actual).casefold()) == condition.get("exclude", False):
            return False, FILTERS.get(field, field.capitalize()) + (" contained" if condition.get("exclude") else " didn’t contain") + f" “{value}”"
    return True, "All filters matched" if rule["filters"] else "No filters"


def in_hours(trigger, at):
    """`at`, or the next time after it that a repeating trigger's days and hours take in. Hours
    that end before they start run into the next day, which is the day they started on."""
    if "from" not in trigger:
        return at
    at = at.astimezone()
    for offset in range(-1, 9):
        day = at.date() + timedelta(days=offset)
        if DAYS[day.weekday()] in trigger["days"]:
            first = parse(f"{day}T{trigger['from']}")
            last = parse(f"{day + timedelta(days=trigger['to'] <= trigger['from'])}T{trigger['to']}")
            if at < last:
                return max(at, first)
    return at


def over(rule, now=None):
    """Whether an automation that was turned on until a time has reached it."""
    return bool(rule.get("onUntil")) and parse(rule["onUntil"]) <= (now or datetime.now().astimezone())


def occurrences(rule, now, meetings, *, preview=False):
    trigger = rule["trigger"]
    kind = trigger["type"]
    if kind in GITHUB or kind in ARRIVES or kind in ("builtin", "lifecycle"):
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
        at = in_hours(trigger, max(last, anchor) + timedelta(minutes=trigger["minutes"]))
        # One missed while the Mac slept waits for the next time inside the hours.
        times = [in_hours(trigger, max(at, now)) if preview or in_hours(trigger, now) != now else at] if "from" in trigger else [at]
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
        trigger = rule["trigger"]
        none = {"slack": f'No message in #{trigger.get("channel")} fits yet',
                "mention": f'Nobody has tagged you in #{trigger.get("channel")} yet',
                "issue": f'Nothing that happened in {trigger.get("teamName") or trigger.get("team")} fits yet'}
        ok, why = (True, match(rule, event)[1]) if event else (False, none.get(trigger["type"], "Waiting for a matching event"))
    return {"matches": ok, "reason": why, "event": event, "steps": [a["type"] for a in rule["actions"]] if ok else []}


def later_place(old, new):
    """The further of two places a source has read to. Two runs can wait at
    once, so the older one answered last must never take a place back."""
    if old is None:
        return new
    if isinstance(new, dict):
        return {key: later_place(old.get(key), value) for key, value in {**old, **new}.items()}
    if isinstance(new, list):
        return [*new, *(item for item in old if item not in new)][:500]
    return max(old, new, key=lambda at: float(at) if re.fullmatch(r"[\d.]+", at) else parse(at).timestamp())


# A run that waits for a press keeps what it waits with under this name, beside the rule's other state.
HELD = "SELECT 1 FROM state WHERE state.id = events.rule || ':held:' || events.id"


class Store:
    def __init__(self, root, changed=lambda *rules: None):
        """`changed` hears of each automation once it was saved or deleted."""
        self.root, self.changed = root, changed
        self.open = threading.local()
        self.path = self.root / "local.sqlite"
        self.chat_reads = sqlite_cache.ReadCache(timeout=10)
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
        if getattr(self.open, "db", None):
            yield self.open.db
            return
        with contextlib.closing(sqlite3.connect(self.path, timeout=10)) as db, db:
            yield db

    @contextlib.contextmanager
    def together(self):
        """What this thread saves inside is saved all at once, or not at all when Orc stops on the way."""
        with self.db() as db:
            db.execute("BEGIN IMMEDIATE")
            self.open.db = db
            try:
                yield
            finally:
                self.open.db = None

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

    @staticmethod
    def _rules(db):
        return {key: json.loads(body) for key, body in db.execute("SELECT id,body FROM rules ORDER BY rowid")}

    def rules(self):
        with self.db() as db:
            return self._rules(db)

    def chat_sources(self, added_key):
        """Index the two kinds of Chat cards once per commit, across open windows.
        Only the display reads share these values. Edits and Undo read their own."""
        def index(db):
            with db:
                db.execute("BEGIN")
                rules = self._rules(db)
                row = db.execute("SELECT body FROM state WHERE id=?", (added_key,)).fetchone()
            watches, additions = {}, {}
            for rule in rules.values():
                if rule["trigger"]["type"] == "watch" and rule.get("origin"):
                    watches.setdefault(rule["origin"], []).append(rule)
            for entry in json.loads(row[0]) if row else ():
                additions.setdefault(entry["run"], []).append(entry)
            return watches, additions, rules

        return self.chat_reads.read(self.path, ("sources", added_key), index)

    def save(self, *rules, **kept):
        """Save rules, and what to keep under a name of its own beside them: all of it or none."""
        with self.db() as db:
            db.executemany("INSERT INTO rules VALUES (?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body",
                           [(rule["id"], json.dumps(rule)) for rule in rules])
            db.executemany("INSERT OR REPLACE INTO state VALUES (?,?)", [(key, json.dumps(value)) for key, value in kept.items()])
        self.changed(*rules)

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
        if body is not None:
            self.changed({**body, "id": key})
        return body is not None

    def move_model(self, key, old, new):
        """Put ``new`` where the automation still drafts with ``old``."""
        self.change(key, lambda body: {**body, "model": new} if body.get("model") == old else None)

    def delete(self, key):
        rule = self.rules().get(key)
        with self.db() as db:
            db.execute("DELETE FROM rules WHERE id=?", (key,))
            db.execute("DELETE FROM events WHERE rule=?", (key,))
            db.execute("DELETE FROM claims WHERE rule=?", (key,))
            db.execute("DELETE FROM state WHERE id=? OR substr(id,1,?)=?", (key, len(key) + 1, key + ":"))
        if rule:
            self.changed(rule)

    def claim(self, rule, occurrence, event, began=None):
        """The run `rule` starts for `occurrence`, or None when it has had one. `began` is saved
        onto the rule with it: a rule that kept its old `last` would find the same occurrence
        each time from then on, and never start again."""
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
                           f"(SELECT rowid FROM events WHERE rule=? ORDER BY rowid DESC LIMIT 200) AND NOT EXISTS ({HELD})",
                           (rule["id"], rule["id"]))
                row = began and db.execute("SELECT body FROM rules WHERE id=?", (rule["id"],)).fetchone()
                if row:
                    db.execute("UPDATE rules SET body=? WHERE id=?", (json.dumps({**json.loads(row[0]), **began}), rule["id"]))
        if not changed:
            return None
        if began:
            rule.update(began)
            self.changed(rule)
        return entry

    def ran(self, rule, occurrences):
        """The ones that `rule` has run for, or was told to leave."""
        with self.db() as db:
            return {key for key in occurrences if db.execute("SELECT 1 FROM claims WHERE rule=? AND occurrence=?", (rule, key)).fetchone()}

    def started(self, rule, occurrence):
        """Note that `rule` has run for `occurrence`, so that finding it again starts nothing."""
        with self.db() as db:
            db.execute("INSERT OR IGNORE INTO claims VALUES (?,?)", (rule, occurrence))

    def finish(self, entry):
        with self.db() as db:
            db.execute("UPDATE events SET body=? WHERE id=?", (json.dumps(entry), entry["id"]))

    def places(self, read):
        """Save how far each source has read."""
        with self.db() as db:
            db.execute("BEGIN IMMEDIATE")
            self._places(db, read)

    def _places(self, db, read):
        for key, place in read.items():
            row = db.execute("SELECT body FROM state WHERE id=?", (key,)).fetchone()
            db.execute("INSERT OR REPLACE INTO state VALUES (?,?)",
                       (key, json.dumps(later_place(json.loads(row[0]) if row else None, place))))

    def settle(self, entry, held=None, places=None):
        """Save a run all at once with what it waits for a press with, which is
        gone once nothing is given, and how far its sources read."""
        key = f'{entry["rule"]}:held:{entry["id"]}'
        with self.db() as db:
            db.execute("BEGIN IMMEDIATE")
            kept = db.execute("UPDATE events SET body=? WHERE id=?", (json.dumps(entry), entry["id"])).rowcount
            if held and kept:
                db.execute("INSERT OR REPLACE INTO state VALUES (?,?)", (key, json.dumps(held)))
            else:
                db.execute("DELETE FROM state WHERE id=?", (key,))
            self._places(db, places or {})

    def take(self, rule, run, index):
        """What `run` waits with at its block `index`, now marked as being sent. Only the first of two presses gets it."""
        key = f"{rule}:held:{run}"
        with self.db() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT body FROM state WHERE id=?", (key,)).fetchone()
            held = json.loads(row[0]) if row else None
            if not held or held["state"] != "held" or held["index"] != index:
                return None
            db.execute("UPDATE state SET body=? WHERE id=?", (json.dumps({**held, "state": "sending"}), key))
            return held

    def held(self, rule=None):
        """Every run that waits for a press, or a rule's own, oldest first, each with what it waits with."""
        with self.db() as db:
            return [(json.loads(entry), json.loads(held)) for entry, held in db.execute(
                "SELECT events.body, state.body FROM events JOIN state ON state.id = events.rule || ':held:' || events.id "
                "WHERE ? IS NULL OR events.rule=? ORDER BY events.rowid", (rule, rule))]

    def running(self):
        """Every run that is saved as running, oldest first."""
        with self.db() as db:
            return [json.loads(body) for body, in db.execute(
                "SELECT body FROM events WHERE json_extract(body, '$.status')='running' ORDER BY rowid")]

    def event(self, key):
        with self.db() as db:
            row = db.execute("SELECT body FROM events WHERE id=?", (key,)).fetchone()
            return json.loads(row[0]) if row else None

    @staticmethod
    def _history(db, key):
        return [json.loads(r[0]) for r in db.execute(
            "SELECT body FROM events WHERE rule=? AND (rowid IN "
            f"(SELECT rowid FROM events WHERE rule=? ORDER BY rowid DESC LIMIT 80) OR EXISTS ({HELD})) ORDER BY rowid DESC",
            (key, key))]

    def history(self, key):
        with self.db() as db:
            return self._history(db, key)

    def watch_summary(self, key):
        def summary(db):
            rows = self._history(db, key)
            last = {field: rows[0].get(field) for field in ("at", "status", "result")} if rows else None
            return last, next((row["run"] for row in rows if row.get("run")), None)

        return self.chat_reads.read(self.path, ("watch", key), summary)
