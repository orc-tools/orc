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
- {"type":"every","minutes":5-10080}
- {"type":"meeting","minutes":1-1440} (minutes before a calendar meeting; filters on "title", "guest" or "calendar")
- {"type":"watch","minutes":5-1440,"check":{"type":"pr","url":"https://github.com/o/r/pull/N"}} or check {"type":"command","command":"..."} (exit 0 when it happened)
- {"type":"ci"} a GitHub Actions check fails, {"type":"main"} CI fails after I merge, {"type":"review"} the author pushes commits after my review, {"type":"feedback"} new review comments; each needs a project with a GitHub origin and a first action of the same type
- {"type":"lifecycle","events":["plan","completed","failed","merged","attention"],"repos":[]} when an Orc run changes
actions is a list of 1-8 steps, each {"type", "text"}:
- "prompt": prepare a draft with Claude; "note": leave a note
- "remind": send a notification. For a plain reminder "text" is the message. To lay it out, leave "text" out and give
  "title" (the header) and "parts", shown in order: {"type":"text"|"quote","text"} and {"type":"button","label","does"},
  where does is "result" (open what it made), "link" (with "url"), "run" (start an Orc plan run, with "project" and
  "text"), "automation" (run another one, with its "automation" id), "later" (remind again, with "wait": "1h", "3h" or
  "tomorrow") or "copy" (with "text"). Optional: "tone" ("info", "success" or "error"), "stays":"close" to keep it up
  until closed, "phone" true or false. Add only the buttons the person asked for
- "page": update a vault page (add "vault"); "proposal": propose a vault note for review (add "vault")
- "run": start an Orc plan run in "project" (never after a lifecycle trigger)
- "linear": collect Linear updates, {"type":"linear","scope":"team"|"project","value":"..."} then usually a "prompt" step
- "script": run the person's own script; "text" is the code. Add "language" ("bash", "python" or "typescript"), "access"
  ("sandbox" unless it must change files or use the person's logins, such as gh; then "full") and, for a sandboxed one,
  "sites": the host names it calls, such as ["api.example.com"]. It runs in "project", or the home folder when that is "".
  It reads the earlier step's result on stdin and the event as JSON in ORC_EVENT, has only the language's own library,
  and what it prints goes to the next step
- "release": check Codex releases; "models": check for new models
- "ci"|"main"|"review"|"feedback": the GitHub step paired with its trigger; text holds extra instructions
- "webhook": send a webhook, only as the first step after a lifecycle trigger
A watch may only use "run", "note" and "remind" steps.
A step may have a "name"; without one it is "Linear", "Draft", "Script", "Vault page", "Orc run" and so on, then "Draft 2".
Later steps can use fields in "text", "title", "label" and "url": {{Date}}, {{Automation}}, {{Draft: first line}} and
{{Draft}} (the whole of it) for a "prompt" or "script", {{Linear: result}} and {{Linear}} for the others, and what
started it: {{Meeting}} and {{Starts}}, {{Pull request}} and {{Number}}, {{Run}} and {{Summary}}, or {{What it saw}}.
filters: [{"field","value","exclude":false}] for meeting, GitHub and lifecycle (fields "title","repo","phase") triggers.
model: a Claude model id or alias (such as "sonnet" or "opus") for drafts, or "" for the default.
notify: true to be told when it succeeds."""

TASK = """You set up Orc automations from what the person describes. Read the conversation and the current
draft, then reply with JSON only:
{"reply": one or two plain sentences, "rule": the full automation or null, "suggestions": up to three short
follow-up changes the person might want, worded as they would type them}
Rules:
- Change the current draft when the person asks for a change; keep everything else as it was.
- When a needed choice is missing (which vault, which project, which pull request), set "rule" to null and ask one
  short question in "reply".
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
            rule = engine.definition(answer["rule"], projects, vaults)
            require(all(part.get("does") != "automation" or part["automation"] in (automations or {})
                        for step in rule["actions"] for part in step.get("parts", [])),
                    "A button can only run an automation that exists.")
        except ValueError as error:
            # One more go with the editor's own complaint usually fixes a slip.
            refused = str(error)
            problem = f"\n\nYour last rule was refused: {refused} Fix it, or ask the person.\n" + json.dumps(answer["rule"])
            continue
        return {"reply": reply or "Here’s what I’ll set up.", "rule": rule, "suggestions": suggestions}
    return {"reply": f"I couldn’t set that up: {refused} Can you tell me more?", "rule": None, "suggestions": []}
