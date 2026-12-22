"""What blocks hand on to each other, and the notification that comes out.

output.js draws the same thing before anything is sent. Both are checked
against tests/fixtures/automation-notices.json, so the preview is what arrives.
"""
from __future__ import annotations

import re
from datetime import datetime, time, timedelta

NAMES = {"linear": "Linear", "release": "Codex releases", "models": "New models", "prompt": "Draft", "script": "Script",
         "remind": "Notification", "note": "Note", "page": "Vault page", "proposal": "Vault proposal", "run": "Orc run",
         "webhook": "Webhook", "ci": "Recover failing CI", "main": "Check my merges", "review": "Verify my comments",
         "feedback": "Address review feedback"}
GIVES_NOTHING = {"remind", "note", "webhook"}
# Written blocks are quoted by their first line; the others say what they did.
WRITTEN = {"prompt", "script"}
TOKEN = re.compile(r"{{\s*([^{}]+?)\s*}}")
DAYS = "Monday Tuesday Wednesday Thursday Friday Saturday Sunday".split()
MONTHS = "January February March April May June July August September October November December".split()
# The most of one line a notification carries.
LINE = 1000


def named(actions):
    """The blocks, each with a name. Rules saved before blocks had names get
    them in the order they run, beside the stored rule and never in it."""
    taken, rows = {a["name"] for a in actions if a.get("name")}, []
    for action in actions:
        name = action.get("name")
        if not name:
            name = base = NAMES.get(action.get("type"), "Block")
            count = 1
            while name in taken:
                count += 1
                name = f"{base} {count}"
            taken.add(name)
        rows.append({**action, "name": name})
    return rows


def local(at):
    return datetime.fromisoformat(at.replace("Z", "+00:00")).astimezone()


def moment(at):
    if not at:
        return ""
    when = local(at)
    return f"{DAYS[when.weekday()][:3]} {when.day} {MONTHS[when.month - 1][:3]}, {when:%H:%M}"


def day(at):
    when = local(at) if at else datetime.now()
    return f"{DAYS[when.weekday()]} {when.day} {MONTHS[when.month - 1]}"


GITHUB = {"Pull request": lambda ev: ev.get("title"), "Number": lambda ev: ev.get("number") and "#%s" % ev["number"],
          "Author": lambda ev: ev.get("author")}
TRIGGER = {
    "meeting": {"Meeting": lambda ev: ev.get("title"), "Starts": lambda ev: moment(ev.get("start")),
                "Calendar": lambda ev: ev.get("calendar")},
    "lifecycle": {"Run": lambda ev: ev.get("title"), "Repository": lambda ev: ev.get("repo"), "Summary": lambda ev: ev.get("summary")},
    "watch": {"What it saw": lambda ev: ev.get("detail")},
    **dict.fromkeys(("ci", "main", "review", "feedback"), GITHUB),
}


def made(row, action, index):
    """What `action` made in `row`. Rows from before blocks had names match by position."""
    steps = (row or {}).get("steps") or []
    for step in steps:
        if step.get("name") == action["name"]:
            return step
    if index < len(steps) and not steps[index].get("name") and steps[index].get("type") == action.get("type"):
        return steps[index]
    return None


def first_line(text):
    return next((line.strip() for line in text.split("\n") if line.strip()), "")


def fields(rule, index, row):
    """Every field the block at `index` can use, and the words it stands for in
    `row`. With no run to read, a field stands for its own name in brackets."""
    def blank(key):
        return "" if row else f"[{key}]"

    event = (row or {}).get("event") or {}
    known = {key: str(read(event) or blank(key))
             for key, read in TRIGGER.get((rule.get("trigger") or {}).get("type"), {}).items()}
    known["Date"] = day((row or {}).get("at"))
    known["Automation"] = rule.get("title") or blank("Automation")
    for at, action in enumerate(named(rule["actions"])[:index]):
        if action.get("type") in GIVES_NOTHING:
            continue
        name, step = action["name"], made(row, action, at)
        # A block the run never got to, or that failed, gave no words of its own.
        whole = f"[{name}]" if not step or step.get("failed") else str(step.get("output") or step.get("result") or "")
        if action.get("type") in WRITTEN:
            known[name + ": first line"] = first_line(whole)
        else:
            known[name + ": result"] = first_line(whole) if whole == f"[{name}]" else str(step.get("result") or first_line(whole))
        known[name] = whole
    return known


def fill(text, known):
    """`text` with its fields filled in. Words in brackets that never named a field stay as typed."""
    return TOKEN.sub(lambda found: known.get(found[1], found[0]), text or "")


def quoted(text, known):
    """`text` for a model to read, and the values it names. A value is somebody
    else's words, so it travels as data and never inside the instructions."""
    used = {}

    def name(found):
        if found[1] not in known:
            return found[0]
        used[found[1]] = known[found[1]]
        return f"“{found[1]}”"
    return TOKEN.sub(name, text or ""), used


def below(actions, index, texts):
    """The fields in `texts` that only a block under `index` could give."""
    rule = {"actions": actions}
    known, every = fields(rule, index, None), fields(rule, len(actions), None)
    return [key for text in texts for key in TOKEN.findall(text or "") 
            if key in every and key not in known and key.split(":")[0] != actions[index]["name"]]


def texts(action):
    """The words of a block that fields can sit in."""
    if action["type"] == "script":
        return []
    return [action.get("title"), action.get("text"),
            *(part.get(key) for part in action.get("parts", []) for key in ("text", "label", "url"))]


def safe_link(url):
    return bool(re.match(r"https://[^\s/]|#[^\s]", url))


def notice(step, rule, index, row):
    """The notification in full. A line or button that comes out empty is left out."""
    known = fields(rule, index, row)

    def words(text):
        value = fill(text, known).strip()
        return value if len(value) <= LINE else value[:LINE - 1].rstrip() + "…"

    parts = []
    for part in step.get("parts") or [{"type": "text", "text": step.get("text")},
                                      {"type": "button", "label": "Open", "does": "result"}]:
        part = dict(part)
        if part["type"] == "button":
            part["label"] = words(part.get("label"))
            if part["does"] == "run":
                part["text"], part["data"] = quoted(part.get("text"), known)
            elif part["does"] == "copy":
                part["text"] = fill(part.get("text"), known).strip()
            elif part["does"] == "link":
                part["url"] = fill(part.get("url"), known).strip()
            if not part["label"] or part["does"] == "link" and not safe_link(part["url"]):
                continue
        else:
            part["text"] = words(part.get("text"))
            if not part["text"]:
                continue
        parts.append(part)
    sent = {"title": words(step.get("title")) or rule.get("title") or "New automation", "tone": step.get("tone") or "info",
            "sound": step.get("sound") or "", "stays": step.get("stays") or "", "parts": parts}
    if step.get("phone") is not None:
        sent["phone"] = step["phone"]
    return sent


def spoken(sent):
    """The words alone, as a phone shows them."""
    return "\n".join(part["text"] for part in sent["parts"] if part["type"] != "button")


def drawn(sent):
    """What a page needs to draw it. What a button would start stays on the server."""
    return {key: sent[key] for key in ("tone", "sound", "stays")} | {"parts": [
        {key: part[key] for key in ("type", "text", "label", "does", "url")
         if key in part and not (key == "text" and part.get("does") == "run")} for part in sent["parts"]]}


def later(wait, now=None):
    """When a Remind me later button goes off, and how to say it."""
    now = now or datetime.now().astimezone()
    if wait == "tomorrow":
        return datetime.combine(now.date() + timedelta(days=1), time(9)).astimezone(), "tomorrow at 09:00"
    when = now + timedelta(hours=3 if wait == "3h" else 1)
    return when, f"at {when:%H:%M}"
