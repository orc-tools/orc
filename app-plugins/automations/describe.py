"""Turn a plain description into a draft automation. Nothing here saves or runs it."""
from __future__ import annotations

from datetime import datetime
import json

import quick_claude

from . import engine, sources
from .engine import require

# The shape Claude fills in, worded as the editor's choices so the draft opens there unchanged.
SCHEMA = """An automation is JSON: {"title", "trigger", "actions", "filters", "project", "model", "notify"}.
trigger is one of:
- {"type":"days","days":["mon".."sun"],"times":["HH:MM"],"everyWeeks":1-4}
- {"type":"once","at":"YYYY-MM-DDTHH:MM"} (local time; use the current minute for "now" or no timing)
- {"type":"every","minutes":5-10080}, optionally only on some days and between two hours: "days":["mon".."sun"],"from":"09:00","to":"18:00"
- {"type":"meeting","minutes":1-1440} (minutes before a calendar meeting; filters on "title", "guest" or "calendar")
- {"type":"slack","channel":"payments-alerts","apps":true} each time a message arrives in a Slack channel ("apps":false leaves out
  messages from apps; filters on "text" or "from")
- {"type":"mention","channel":"help-desk"} each time somebody tags the person in a Slack channel or a thread there (filters on
  "text" or "from")
- {"type":"issue","team":"PAY","events":["created","status","assigned","comment"]} when an issue in a Linear team is made, gets
  another status, is assigned to the person or gets a comment. Give only the events they asked for, and the team's key or
  name (filters on "title", "status" or "assignee")
- {"type":"watch","minutes":5-1440,"check":{"type":"pr","url":"https://github.com/o/r/pull/N"}} or check {"type":"command","command":"..."} (exit 0 when it happened)
- {"type":"ci"} a GitHub Actions check fails, {"type":"main"} CI fails after I merge, {"type":"review"} the author pushes commits after my review, {"type":"feedback"} new review comments; each needs a project with a GitHub origin and a first action of the same type
- {"type":"lifecycle","events":["plan","completed","failed","merged","attention"],"repos":[]} when an Orc run changes
actions is a list of 1-8 steps, each {"type", "text"}:
- "prompt": prepare a draft with Claude; "note": leave a note
- "remind": send a notification. For a plain reminder "text" is the message. To lay it out, leave "text" out and give
  "title" (the header) and "parts", shown in order: {"type":"text"|"quote","text"} and {"type":"button","label","does"},
  where does is "result" (open what it made), "link" (with "url"), "run" (start an Orc plan run, with "project" and
  "text"), "compose" (fill in the prompt of a new run and start nothing, with "text" and optionally "project"), "automation"
  (run another one, with its "automation" id), "on" (turn others on until a time today, with their "automations" ids and
  "until": "18:00"), "header" (show what would change in the first line of a Slack channel's topic, then set it, with
  "channel" and "pattern", such as "{me} {from} - {to} {zone}"), "later" (remind again, with "wait": "1h", "3h" or
  "tomorrow"), "copy" (with "text") or "terminal" (type a shell "command" into a new terminal and leave it for the person
  to run; {{fields}} are not filled in there). Optional: "tone" ("info", "success" or "error"), "stays":"close" to keep it up
  until closed, "phone" true or false. Add only the buttons the person asked for
- "banner": show a large banner on Orc's prompt screen for part of today, with "title", "parts" and buttons as a laid-out
  "remind" has them, "from":"09:00" and "to":"18:00". Use it for something that matters all day
- "slack": write a message for a Slack channel. It never posts by itself: Orc shows it with a Post button and waits. Give
  "channel" (its name), optionally "title" (a bold header) and "parts": {"type":"text"|"quote","text"} in standard
  Markdown, and {"type":"button","label","url"}, which Slack shows as a link. "phone": true also tells their phone.
  After a slack trigger, "goes":"thread" makes it a reply to the message that started this
- "change": change something in Linear. It never does so by itself: Orc shows it with a button and waits. "does" is
  "create" (an issue, with "team", "title" and optionally "status" and "assignee", a name or "me"), "comment" (with "issue",
  such as "PAY-214" or "{{Issue}}"), "status" (with "issue" and the new "status") or "update" (on a project, with "project"
  and "health": "onTrack", "atRisk" or "offTrack"). Its words go in "parts", as one {"type":"text","text"} in standard
  Markdown; a "status" has none. "phone": true also tells their phone
- "notion": write a new page in Notion. It never makes it by itself: Orc shows it with a button and waits. Give "under", the
  link of the Notion page it goes under, which the person has to give you, and "title" (one line). Its words go in "parts",
  as one {"type":"text","text"} in standard Markdown. "phone": true also tells their phone
- "page": update a vault page (add "vault"); "proposal": propose a vault note for review (add "vault")
- "run": start an Orc plan run in "project" (never after a lifecycle trigger)
  A "page" or "run" that reads words from Slack, Linear or Figma asks before it starts, and "phone": true also tells their phone
- "rota": see whether somebody is on a rota today, and end quietly when they aren't, {"type":"rota","from":"notion","link":
  "https://www.notion.so/...","who":"their name on it"}, or "from":"calendar" for a whole-day entry in their calendar.
  Usually a "banner" step follows
- "channel": collect what was said in a Slack channel, {"type":"channel","channel":"payments-alerts","apps":true} then usually
  a "prompt" step. "reads":"day" gives everything from the last day each time, not only what is new
- "linear": collect Linear updates, {"type":"linear","scope":"team"|"project","value":"..."} then usually a "prompt" step.
  With "stage" ("triage", "backlog", "unstarted" or "started") or "label" it gives every issue there now, not only changes
- "board": show what the collect steps above it found on a vault's live page, and alert once about what is new and needs
  somebody (add "vault", and optionally "text", what matters most, and "project", where looking into one starts)
- "pulls": collect the open pull requests they opened or were asked to review, each with where it stands; "meetings":
  collect today's meetings; "runs": collect the Orc runs that finished since it last ran and the ones waiting for them.
  None of the three has settings. Usually a "prompt" step follows
- "figma": collect the new comments on a Figma file, {"type":"figma","file":"https://www.figma.com/design/..."}, with the link
  the person has to give you, then usually a "prompt" step
- Never "lookup" (read something with a tool of an MCP server) or "act" (do something with one, once they press a button).
  Only the person can choose the server and its tool. Set up the rest, and say in "reply" to add "MCP lookup" or
  "MCP action" in the editor
- "script": run the person's own script; "text" is the code. Add "language" ("bash", "python" or "typescript"), "access"
  ("sandbox" unless it must change files or use the person's logins, such as gh; then "full") and, for a sandboxed one,
  "sites": the host names it calls, such as ["api.example.com"]. It runs in "project", or the home folder when that is "".
  It reads the earlier step's result on stdin and the event as JSON in ORC_EVENT, has only the language's own library,
  and what it prints goes to the next step
- "release": check Codex releases; "models": check for new models
- "ci"|"main"|"review"|"feedback": the GitHub step paired with its trigger; text holds extra instructions
- "webhook": send a webhook, only as the first step after a lifecycle trigger
A watch may only use "run", "note", "remind", "slack", "change" and "notion" steps.
A step may have a "name"; without one it is "Slack channel", "Linear issues", "Draft", "Script", "Vault page", "Orc run" and so on,
then "Draft 2".
Later steps can use fields in "text", "title", "label", "url" and "issue": {{Date}}, {{Automation}}, {{Draft: first line}} and
{{Draft}} (the whole of it) for a "prompt" or "script", {{Linear issues: result}} and {{Linear issues}} for the others,
{{Rota: link}} below a "rota", {{Slack message: link}} below a "slack" step, {{Notion page: link}} below a "notion", {{Linear change: link}} and
{{Linear change: issue}} (its number) below a "change", and what started it: {{Meeting}} and {{Starts}}, {{Message}},
{{From}}, {{Channel}} and {{Link}}, {{Issue}} (its number), {{Issue title}}, {{What changed}}, {{Changed by}}, {{Details}}
and {{Link}}, {{Pull request}} and {{Number}}, {{Run}} and {{Summary}}, or {{What it saw}}.
filters: [{"field","value","exclude":false}] for meeting, slack, mention, issue, GitHub and lifecycle (fields "title","repo","phase") triggers.
model: a Claude model id or alias (such as "sonnet" or "opus") for drafts, or "" for the default.
notify: true to be told when it succeeds."""

TASK = """You set up Orc automations from what the person describes. Read the conversation and the current
draft, then reply with JSON only:
{"reply": one or two plain sentences, "rule": the full automation or null, "suggestions": up to three short
follow-up changes the person might want, worded as they would type them}
Rules:
- Change the current draft when the person asks for a change; keep everything else as it was.
- When a needed choice is missing (which vault, which project, which pull request, which Slack channel, which Linear
  team, the link of the Notion page a new one goes under, the link of the Figma file to read), set "rule" to null and ask
  one short question in "reply".
- Use only the projects, vaults and automations listed. Write step text as instructions to Orc in the person's own words.
- A request with no timing runs once, now.
- Never invent secrets, tokens or webhook URLs."""


def conversation(messages):
    require(isinstance(messages, list) and messages, "Describe what Orc should do.")
    rows = []
    for row in messages[-12:]:
        require(isinstance(row, dict) and row.get("role") in ("user", "orc"), "Send the conversation as messages.")
        rows.append({"role": row["role"], "text": engine.clean(row.get("text", ""), 4000)})
    require(rows[-1]["role"] == "user" and rows[-1]["text"], "Describe what Orc should do.")
    return rows


def checked(rule, projects, vaults, automations):
    """An automation that Claude wrote down from what somebody said. A button may only start one of `automations`."""
    rule = engine.definition(rule, projects, vaults)
    require(all(key in automations for step in rule["actions"] for part in step.get("parts", [])
                for key in part.get("automations", [part["automation"]] if part.get("does") == "automation" else [])),
            "A button can only run or turn on an automation that exists.")
    require(not any(step["type"] in ("lookup", "act") for step in rule["actions"]),
            "Only the person can add a step that uses an MCP server. They do that in the editor.")
    return rule


def draft(data, projects, vaults, automations=None, now=None):
    """Orc's reply to the conversation in `data`, with a checked draft when it has one."""
    require(isinstance(data, dict), "Send a JSON object.")
    messages = conversation(data.get("messages"))
    model = engine.clean(data.get("model") or "sonnet", 100)
    now = now or datetime.now().astimezone()
    context = {"now": now.strftime("%A %Y-%m-%dT%H:%M"), "projects": projects, "vaults": vaults, "automations": automations or {},
               "currentDraft": data.get("draft"), "conversation": messages}
    prompt = TASK + "\n\n" + SCHEMA + "\n\n" + json.dumps(context, ensure_ascii=False)
    problem = refused = ""
    for _ in range(2):
        answer = sources.json_reply(quick_claude.ask(prompt + problem, noun="automation", timeout=120, model=model,
                                                     consequence="describing an automation needs Claude Code"))
        reply = engine.clean(str(answer.get("reply") or ""), 1000)
        rows = answer.get("suggestions")
        suggestions = [engine.clean(s, 60) for s in rows if isinstance(s, str) and 0 < len(s.strip()) <= 60][:3] \
            if isinstance(rows, list) else []
        if not isinstance(answer.get("rule"), dict):
            require(reply, "Orc could not read that answer. Try again.")
            return {"reply": reply, "rule": None, "suggestions": suggestions}
        try:
            rule = checked(answer["rule"], projects, vaults, automations or {})
        except ValueError as error:
            # One more go with the editor's own complaint usually fixes a slip.
            refused = str(error)
            problem = f"\n\nYour last rule was refused: {refused} Fix it, or ask the person.\n" + json.dumps(answer["rule"])
            continue
        return {"reply": reply or "Here’s what I’ll set up.", "rule": rule, "suggestions": suggestions}
    return {"reply": f"I couldn’t set that up: {refused} Can you tell me more?", "rule": None, "suggestions": []}
