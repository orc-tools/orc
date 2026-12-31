"""What blocks hand on to each other, and the notification or post that comes out.

output.js draws the same thing before anything is sent. Both are checked
against tests/fixtures/automation-notices.json, so the preview is what arrives.
"""
from __future__ import annotations

import re
import urllib.parse
from datetime import datetime, time, timedelta

NAMES = {"channel": "Slack channel", "linear": "Linear issues", "pulls": "Pull requests", "meetings": "Meetings", "runs": "Orc runs",
         "figma": "Figma comments", "lookup": "MCP lookup", "rota": "Rota", "release": "Codex releases", "models": "New models", "prompt": "Draft", "script": "Script",
         "slack": "Slack message", "change": "Linear change", "notion": "Notion page", "act": "MCP action",
         "remind": "Notification", "banner": "Banner", "note": "Note", "page": "Vault page", "board": "Vault board", "proposal": "Vault proposal", "run": "Orc run", "webhook": "Webhook",
         "ci": "Recover failing CI", "main": "Check my merges", "review": "Verify my comments", "feedback": "Address review feedback"}
# What a Linear block was called when blocks had no names of their own, so its runs and the words that use it still find it.
OLD_NAMES = {**NAMES, "linear": "Linear"}
GIVES_NOTHING = {"remind", "banner", "note", "webhook"}
# Blocks that gather something to write from, and the ones among them that hold what other people wrote.
COLLECTS = {"channel", "linear", "pulls", "meetings", "runs", "figma", "lookup", "rota", "release", "models"}
OTHERS = {"channel", "linear", "figma", "lookup", "rota"}
# Buttons that hand somebody's words to an agent, with what the words' fields stand for beside them as data.
TO_AGENT = {"run", "compose"}
# Blocks that start an agent with tools of its own. One given what other people wrote asks first.
AGENTS = {"run", "page"}
# Blocks that write where other people see it, or may change something there. Each one waits for its own press.
POSTS = {"slack", "change", "notion", "act"}
# What a post is called while it waits and once it has gone, in post-card.js's words.
READY = {"post": "Ready to post to {}", "reply": "Ready to reply in {}", "run": "Ready to start an Orc run in {}",
         "build": "Ready to update {}", "create": "Ready to create an issue in {}", "comment": "Ready to comment on {}", "status": "Ready to move {} to {}",
         "update": "Ready to post an update on {}", "page": "Ready to create a page in {}", "act": "Ready to run {} in {}"}
SENT = {"post": "Posted to {}", "reply": "Replied in {}", "run": "Started an Orc run in {}", "build": "Updated {}",
        "create": "Created {}", "comment": "Commented on {}", "status": "Moved {} to {}", "update": "Posted an update on {}", "page": "Created a page in {}",
        "act": "Ran {} in {}"}
# How a project is doing, as Linear asks with every update.
HEALTH = {"onTrack": "On track", "atRisk": "At risk", "offTrack": "Off track"}
# Written blocks are quoted by their first line; the others say what they did.
WRITTEN = {"prompt", "script"}
TOKEN = re.compile(r"{{\s*([^{}]+?)\s*}}")
DAYS = "Monday Tuesday Wednesday Thursday Friday Saturday Sunday".split()
MONTHS = "January February March April May June July August September October November December".split()
# The most of one line a notification carries, of one part of a post, and of the title of an issue or a page.
LINE, PART, TITLE = 1000, 20000, 250
# How much of what an Orc run would read a pop-up shows.
SHOWN = 280
# Slack's marks for calling a whole channel, a group or one person.
CALL = re.compile(r"<(?:!(here|channel|everyone|subteam\^\w+)|@(\w+))(?:\|@?([^<>]*))?>", re.A)
CALL_ALL = re.compile(r"@(?=(?:here|channel|everyone)\b)", re.I | re.A)
# Linear calls the person whose page an address leads to, with or without words of its own.
PROFILE = r"(?:https?://)?(?:www\.)?linear\.app/[^\s/()<>]+/profiles/"
PERSON = re.compile(r"\[([^\]\n]*)\]\(<?%s[^\s()]*\)|<?%s([\w.%%-]+)[^\s()<>\]]*>?" % (PROFILE, PROFILE), re.I | re.A)
# A line that starts a list, a quote, a heading or a table.
BLOCK = re.compile(r"\s*(?:[-*+]\s|[>|]|#{1,6}\s|\d+[.)]\s)")
# What Markdown adds to a line's words: how it starts, a link's address, and the marks around bold, struck and code words.
STARTS = re.compile(r"^\s*(?:#{1,6}|>|[-*+]|\d+[.)])\s+")
MARKS = re.compile(r"\[([^\]]*)\]\([^)]*\)|\*\*|~~|`")
# An issue's number, by itself, at the start of a title or in an issue's address.
NUMBER = re.compile(r"(?:^|\s|/issue/)([A-Za-z]\w*-\d+)\b", re.A)
# A link to a page in Notion ends with its name and its ID. One opened beside a database has its ID in `p`, after the database's.
PAGE_ID = "[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}"
PAGE = re.compile(r"https://(?:[\w-]+\.)*notion\.(?:so|site|com)/(?:[^?#]*/)?([^/?#]*?)-?(%s)/?(?:\?([^#]*))?(?:#.*)?" % PAGE_ID, re.I | re.A)
BESIDE = re.compile(r"(?:^|&)p=(%s)(?:&|$)" % PAGE_ID, re.I)
# A link to a file in Figma has its key, the key of a branch of it when it leads to one, and then its name.
FILE = re.compile(r"https://(?:www\.)?figma\.com/(?:design|file|proto|board|slides|deck|make)/([0-9a-z]{22,128})"
                  r"(?:/branch/([0-9a-z]{22,128}))?(?:/([^/?#]*))?(?:[/?#].*)?", re.I | re.A)
# Code in Markdown, where a mark is only a character: a fence down to its end, and what is between backticks on one line.
FENCE = re.compile(r"^[ \t>]*(?:(?:[-*+]|\d+[.)])[ \t]+)*(`{3,}(?=[^`\n]*$)|~{3,}).*?(?:^[ \t>]*\1[`~]*[ \t]*$|\Z)", re.M | re.S)
SPAN = re.compile(r"(?<![`\\])(`+)(?!`)[^\n]+?(?<!`)\1(?!`)")
# What starts an image: with its address when it has no words, or with its words when an address follows them.
IMAGE = re.compile(r"!\[(?:\]\(([^\s<>()]+)|(?=((?:[^\[\]]|\[[^\[\]]*\])*\]\()?))")


def named(actions, names=OLD_NAMES):
    """The blocks, each with a name. Rules saved before blocks had names get
    them in the order they run, beside the stored rule and never in it."""
    taken, rows = {a["name"] for a in actions if a.get("name")}, []
    for action in actions:
        name = action.get("name")
        if not name:
            name = base = names.get(action.get("type"), "Block")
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
    return f"{DAYS[when.weekday()][:3]} {short_day(when)}, {when:%H:%M}"


def short_day(when):
    return f"{when.day} {MONTHS[when.month - 1][:3]}"


def count(number, one, many=""):
    """`3 messages`, `1 message`, or nothing for none."""
    return f"{number:,} {one if number == 1 else many or one + 's'}" if number else ""


def listed(rows):
    """What a Collect block found, for people and for a model: the words about each thing on one line, and its address under them."""
    return "\n".join("\n".join(filter(None, (" · ".join(filter(None, words)), address))) for *words, address in rows)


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
    "slack": {"Message": lambda ev: ev.get("text"), "From": lambda ev: ev.get("from"),
              "Channel": lambda ev: ev.get("channel") and "#" + ev["channel"], "Link": lambda ev: ev.get("url")},
    "mention": {"Message": lambda ev: ev.get("text"), "From": lambda ev: ev.get("from"),
                "Channel": lambda ev: ev.get("channel") and "#" + ev["channel"], "Link": lambda ev: ev.get("url")},
    "issue": {"Issue": lambda ev: ev.get("issue"), "Issue title": lambda ev: ev.get("name"), "What changed": lambda ev: ev.get("changed"),
              "Changed by": lambda ev: ev.get("from"), "Details": lambda ev: ev.get("text"), "Link": lambda ev: ev.get("url")},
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


def bare(text):
    """A line without its Markdown, for what shows words alone, such as an issue's title."""
    return " ".join(MARKS.sub(lambda found: found[1] or "", STARTS.sub("", text)).split())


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
        if action.get("type") in POSTS:
            # What was sent gives its own link once it has been, and a change to an issue that issue's number.
            about = {"issue": "issue"} if action["type"] == "change" and action.get("does") != "update" else {}
            known.update((f"{name}: {key}", (step or {}).get(value) or f"[{name}: {key}]") for key, value in {**about, "link": "url"}.items())
            continue
        # A block the run never got to, or that failed, gave no words of its own.
        whole = f"[{name}]" if not step or step.get("failed") else str(step.get("output") or step.get("result") or "")
        if action.get("type") in WRITTEN:
            known[name + ": first line"] = first_line(whole)
        else:
            known[name + ": result"] = first_line(whole) if whole == f"[{name}]" else str(step.get("result") or first_line(whole))
        known[name] = whole
        if action.get("type") == "rota":
            known[name + ": link"] = action.get("link") or ""
    return known


def handed(made):
    """What a writing block reads of the ones above it, as (name, words): all
    that the Collect blocks right above it found, or the last thing made there.
    What only sends or starts something hands nothing on."""
    found = []
    for row in reversed(made):
        if row["type"] in GIVES_NOTHING or row["type"] in POSTS or row["type"] == "run":
            continue
        if found and row["type"] not in COLLECTS:
            break
        # A script that printed nothing hands on nothing, not its "Script finished".
        silent = row["type"] == "script" and row.get("output") == ""
        found.insert(0, (row["name"], "" if silent else str(row.get("output") or row["result"])))
        if row["type"] not in COLLECTS:
            break
    # The words of a reminder nobody laid out reach the next block when nothing else does.
    return found or [(row["name"], row["result"]) for row in made[-1:] if row["type"] == "remind" and "sent" not in row]


def together(rows):
    """What several blocks handed on, as one text that says which made what."""
    return "\n\n".join(f"{name}:\n{words}" for name, words in rows) if len(rows) > 1 else "".join(words for _, words in rows)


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
    return [action.get("title"), action.get("text"), action.get("issue"),
            *(part.get(key) for part in action.get("parts", []) for key in ("text", "label", "url")),
            *(one["text"] for one in action.get("inputs", []))]


def safe_link(url):
    return bool(re.match(r"https://[^\s/]|#[^\s]", url))


def plain(text):
    """Somebody else's words with nothing in them that would call people in Slack or Linear."""
    # An address goes first: what it leaves could read as one of Slack's marks.
    text = PERSON.sub(lambda found: "@" + (found[1] or found[2] or ""), text)
    return CALL_ALL.sub("@\u200b", CALL.sub(lambda found: "@" + (found[3] or found[1] or found[2]), text))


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
            if part["does"] in TO_AGENT:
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
        {key: part[key] for key in ("type", "text", "label", "does", "url", "command")
         if key in part and not (key == "text" and part.get("does") in TO_AGENT)} for part in sent["parts"]]}


def slug(text):
    """The name in a link, as words."""
    return " ".join(urllib.parse.unquote(text or "").replace("-", " ").split())


def figma_file(link):
    """The file a link to Figma leads to, as its key and what the link calls it. None for any other address."""
    found = FILE.fullmatch(link)
    return found and (found[2] or found[1], slug(found[3]))


def notion_page(link):
    """The page a link to Notion leads to, as its ID and what the link calls it. None for any other address, such as a database's."""
    found = PAGE.fullmatch(link)
    query = found[3] or "" if found else ""
    beside = BESIDE.search(query)
    if not found or not beside and re.search(r"(?:^|&)v=", query):
        return None
    return (beside[1] if beside else found[2]).replace("-", "").lower(), "" if beside else slug(found[1])


def given(step, words):
    """What goes into a tool, by the names it was picked with. One that comes out empty is left out."""
    rows = [{"name": one["label"], "text": words(one["text"]), "key": one["key"]} for one in step["inputs"]]
    return [row for row in rows if row["text"]]


def post(step, rule, index, row):
    """What a Post block would send: its header, lines, quotes and links, in
    the order they were put. A line or link that comes out empty is left out."""
    known = {key: plain(value) for key, value in fields(rule, index, row).items()}

    def words(text):
        return fill(text, known).strip()[:PART]

    if step["type"] == "change":
        return change(step, words)
    if step["type"] == "notion":
        page, name = notion_page(step["under"])
        return {"service": "notion", "does": "page", "at": name or "Notion", "page": page, "parts": worded(step, words, titled=True)}
    if step["type"] == "act":
        return {"service": "mcp", "does": "act", "at": step["serverName"], "tool": step["toolName"] or step["tool"],
                "server": step["server"], "call": step["tool"], "parts": [], "data": given(step, words)}

    def full(part):
        if part["type"] != "link":
            return part["text"]
        return part["label"] and part["url"].startswith("https://") and safe_link(part["url"])

    parts = [{"type": "head", "text": " ".join(words(step.get("title")).split())}]
    for part in step.get("parts") or []:
        parts.append({"type": "link", "label": words(part.get("label")), "url": words(part.get("url"))}
                     if part["type"] == "button" else {"type": part["type"], "text": words(part.get("text"))})
    made = {"service": "slack", "does": "post", "at": "#" + step["channel"], "parts": [*filter(full, parts)]}
    if step.get("goes") == "thread":
        made.update(does="reply", thread=((row or {}).get("event") or {}).get("thread"))
    return made


def worded(step, words, titled):
    """What a post with one text says: that text, and over it the one plain line that names something new."""
    head = [{"type": "head", "text": bare(first_line(words(step["title"])))[:TITLE]}] if titled else []
    return [part for part in (*head, *({"type": "text", "text": words(part["text"])} for part in step.get("parts") or [])) if part["text"]]


def change(step, words):
    """What a Linear change would do: the words it takes, and beside them, as data, what else somebody chose for it."""
    does = step["does"]
    made = {"service": "linear", "does": does}
    if does == "create":
        made.update({key: step.get(key) or "" for key in ("team", "status", "assignee")}, at=step.get("teamName") or step["team"])
        rows = {"Status": made["status"], "Assignee": step.get("assigneeName") or made["assignee"]}
    elif does == "update":
        made.update(project=step["project"], health=step["health"], at=step.get("projectName") or step["project"])
        rows = {"Health": HEALTH[step["health"]]}
    else:
        number = NUMBER.search(words(step["issue"]))
        made.update(at=number[1].upper() if number else "", **({"status": step["status"]} if does == "status" else {}))
        rows = {"New status": made.get("status")}
    return {**made, "parts": worded(step, words, does == "create"), "data": [{"name": name, "text": text} for name, text in rows.items() if text]}


def titled(words):
    """The title of an issue or a page, which is the first line of its words, and the rest of them."""
    first, _, rest = words.strip().partition("\n")
    return bare(first)[:TITLE], rest.strip()


def as_data(said):
    """What an agent reads beside its instructions, each thing under its name."""
    return [{"name": name, "text": words[:PART]} for name, words in said.items() if words]


def agent_post(step, rule, index, row, at):
    """What an Orc run or a vault's builder would be told, shown before it starts: the
    words somebody wrote, and beside them, as data, what they read of other people's."""
    known = fields(rule, index, row)
    text, used = quoted(step["text"], known)
    said = {key: known[key] for key in TRIGGER.get(rule["trigger"]["type"], {})} | dict(handed((row or {}).get("steps") or [])) | used
    starts = ({"service": "orc", "does": "run", "project": rule["project"]} if step["type"] == "run" else
              {"service": "vault", "does": "build", "vault": step["vault"],
               "automation": {"id": row["id"], "title": rule["title"], "label": "Automations"}})
    return {**starts, "at": at, "parts": [{"type": "text", "text": text}], "data": as_data(said)}


def short(post):
    """A post for a pop-up and the bell. What an agent would read can be a whole
    channel's day, so they show how it begins and its page has the rest."""
    if post["service"] not in ("orc", "vault"):
        return post
    return {**post, "data": [{**row, "text": row["text"] if len(row["text"]) <= SHOWN else row["text"][:SHOWN - 1].rstrip() + "…"}
                             for row in post["data"]]}


def told(phrases, post, at=""):
    """What a post does, in the words for that: a tool and its server, or where it goes and the status it sets."""
    names = (post["tool"], post["at"]) if post["does"] == "act" else (at or post["at"], post.get("status"))
    return phrases[post["does"]].format(*names)


def asks(post):
    return told(READY, post)


def answered(post, issue=""):
    """What a press did. One that made an issue says its number, which nobody knew before."""
    return told(SENT, post, issue)


def said(post):
    """A post's words alone, as a phone shows them. One without any says what it sets, or what goes into its tool."""
    return "\n".join(part["text"] for part in post["parts"] if part["type"] != "link") or "\n".join(
        f'{row["name"]}: {row["text"]}' for row in post.get("data", []))


def around(code, words, change, inside):
    """`words` with `change` made to what is around the `code` in them, and `inside` to the code."""
    made, at = [], 0
    for found in code.finditer(words):
        made += change(words[at:found.start()]), inside(found[0])
        at = found.end()
    return "".join((*made, change(words[at:])))


def unpictured(words):
    """Words without images. One shows as a link before it is sent, and somebody who opens it later would fetch it from anywhere."""
    def link(found):
        return f"[{found[1]}]({found[1]}" if found[1] else "[" if found[2] else "!\u200b["

    def kept(code):
        return IMAGE.sub(lambda found: "!\u200b" + found[0][1:] if found[1] or found[2] else found[0], code)
    return around(FENCE, words, lambda text: around(SPAN, text, lambda text: IMAGE.sub(link, text), kept), kept)


def markdown(parts):
    """A post's words as the services take them: standard Markdown. A list, a
    quote, a heading or a table stands apart from the parts beside it."""
    said, before, apart = "", "", False
    for part in parts:
        kind, text = part["type"], part.get("text", "")
        if kind == "head":
            text = f"**{text}**"
        elif kind == "quote":
            text = "\n".join("> " + line for line in text.split("\n"))
        elif kind == "link":
            label = part["label"].replace("[", "(").replace("]", ")")
            text = "[%s](%s)" % (label, re.sub(r"[ \t\r\n()<>]", lambda found: "%%%02X" % ord(found[0]), part["url"]))
        first, last = (BLOCK.match(line) for line in (text.split("\n")[0], text.split("\n")[-1]))
        gap = " · " if kind == before == "link" else "\n\n" if apart or first else "\n"
        said, before, apart = said + (gap if said else "") + text, kind, last
    return unpictured(said.strip())


def later(wait, now=None):
    """When a Remind me later button goes off, and how to say it."""
    now = now or datetime.now().astimezone()
    if wait == "tomorrow":
        return datetime.combine(now.date() + timedelta(days=1), time(9)).astimezone(), "tomorrow at 09:00"
    when = now + timedelta(hours=3 if wait == "3h" else 1)
    return when, f"at {when:%H:%M}"
