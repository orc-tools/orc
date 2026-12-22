"""Conversational intent parser, grounded chat runner, and scheduler for Projects."""
from __future__ import annotations

import contextlib
import json
import re
import threading
from datetime import datetime, timedelta

import model_defaults

from . import campaign_store, linear_client

WEEKDAYS = {
    "monday": "mon", "mon": "mon",
    "tuesday": "tue", "tue": "tue", "tues": "tue",
    "wednesday": "wed", "wed": "wed",
    "thursday": "thu", "thu": "thu", "thur": "thu", "thurs": "thu",
    "friday": "fri", "fri": "fri",
    "saturday": "sat", "sat": "sat",
    "sunday": "sun", "sun": "sun",
}
WEEKDAY_INDEX = {d: idx for idx, d in enumerate(campaign_store.DAYS)}
MONTHS = {
    "jan": 1, "january": 1, "feb": 2, "february": 2, "mar": 3, "march": 3,
    "apr": 4, "april": 4, "may": 5, "jun": 6, "june": 6,
    "jul": 7, "july": 7, "aug": 8, "august": 8, "sep": 9, "sept": 9, "september": 9,
    "oct": 10, "october": 10, "nov": 11, "november": 11, "dec": 12, "december": 12,
}

# A family said on its own means Orc's current pick of it; a release said with
# it ("Opus 5.6") means that one, when Claude Code lists it. "Opus 9:30" is a time.
MODEL_PHRASES = [
    (re.compile(r"\b(?:claude\s+)?(opus|sonnet|haiku)(?:\s+(\d{1,2})(?:\.(\d{1,2}))?(?![\d.]*\s*(?::|[ap]m\b)))?\b", re.I), "claude",
     {"opus": model_defaults.OPUS, "sonnet": model_defaults.SONNET, "haiku": model_defaults.HAIKU}),
    (re.compile(r"\b(gpt[-\s]*6\.3|astra)\b", re.I), "codex", model_defaults.ASTRA),
    (re.compile(r"\b(gpt[-\s]*6\.2|sol|codex)\b", re.I), "codex", model_defaults.SOL),
]
EFFORT_RE = re.compile(r"\b(low|medium|high|xhigh|max)\b", re.I)
TIME_RE = re.compile(r"\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b", re.I)
EVERY_MIN_RE = re.compile(r"\bevery\s+(\d{1,4})\s+(minutes?|mins?|hours?|hrs?)\b", re.I)
EVERY_DAY_RE = re.compile(
    r"\bevery\s+(day|weekday|weekdays|monday|mon|tuesday|tue|tues|wednesday|wed|thursday|thu|thur|thurs|friday|fri|saturday|sat|sunday|sun)(?:\s*(?:,|and)\s*(monday|mon|tuesday|tue|tues|wednesday|wed|thursday|thu|thur|thurs|friday|fri|saturday|sat|sunday|sun))*\b|\bdaily\b",
    re.I,
)
REMIND_NEXT_DAY_RE = re.compile(
    r"\b(?:next|this|on)?\s*(monday|mon|tuesday|tue|tues|wednesday|wed|thursday|thu|thur|thurs|friday|fri|saturday|sat|sunday|sun|tomorrow|today)\b",
    re.I,
)
DATE_MONTH_RE = re.compile(
    r"\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})\b",
    re.I,
)


def _named_model(text: str) -> str | None:
    """The model a request names, or None."""
    for pattern, agent, shipped in MODEL_PHRASES:
        found = pattern.search(text)
        if not found:
            continue
        if agent != "claude":
            return model_defaults.default(agent, shipped)
        family, major, minor = found[1].lower(), found[2], found[3]
        own = model_defaults.default(agent, shipped[family])
        exact = "-".join(filter(None, ("claude", family, major, minor)))
        listed = model_defaults.offered("claude")
        if not listed and minor:
            return exact if model_defaults.version(exact) >= model_defaults.version(shipped[family]) else own
        return exact if exact in listed else own
    return None


def extract_model_and_effort(text: str, default_model: str = "", default_effort: str = "medium") -> tuple[str, str, str]:
    model_id = _named_model(text) or default_model or model_defaults.default("claude", campaign_store.DEFAULT_AUTOMATION_MODEL)
    em = EFFORT_RE.search(text)
    effort = em.group(1).lower() if em else default_effort
    return model_id, effort, f"{model_defaults.label(model_id)} {effort.capitalize()}"


def _parse_clock(text: str, fallback: str = "09:30") -> str:
    # Prefer matches with "at <hour>" or explicit am/pm or HH:MM
    for m in TIME_RE.finditer(text):
        raw_full = m.group(0).lower()
        hour = int(m.group(1))
        minute = int(m.group(2) or 0)
        ampm = (m.group(3) or "").lower()
        if not ("at " in raw_full or m.group(2) or ampm):
            continue
        if minute > 59 or hour > 23:
            continue
        if ampm == "pm" and hour < 12:
            hour += 12
        elif ampm == "am" and hour == 12:
            hour = 0
        return f"{hour:02d}:{minute:02d}"
    return fallback


def _resolve_target_date(text: str, now: datetime) -> datetime.date:
    low = text.lower()
    m_date = DATE_MONTH_RE.search(low)
    if m_date:
        month = MONTHS[m_date.group(1)]
        day = int(m_date.group(2))
        year = now.year
        with contextlib.suppress(ValueError):
            candidate = datetime(year, month, day).date()
            if candidate < now.date():
                candidate = datetime(year + 1, month, day).date()
            return candidate
    m_day = REMIND_NEXT_DAY_RE.search(low)
    if m_day:
        token = m_day.group(1).lower()
        if token == "today":
            return now.date()
        if token == "tomorrow":
            return now.date() + timedelta(days=1)
        target_wd = WEEKDAY_INDEX[WEEKDAYS[token]]
        delta = (target_wd - now.weekday()) % 7
        if "next " in low or delta == 0:
            delta = delta or 7
            if "next " in low and delta < 7 and (target_wd > now.weekday()):
                # "next Wednesday" when today is Tue/Mon -> coming week or next occurrence
                pass
        return now.date() + timedelta(days=delta)
    return now.date() + timedelta(days=1)


def _infer_action(clause: str) -> tuple[str, str]:
    low = clause.lower()
    if "linear" in low and ("update" in low or "draft" in low or "status" in low or "post" in low):
        return "linear_update", "Linear update draft"
    if "notion" in low:
        return "notion_doc", "Notion doc draft"
    if "diagram" in low or "mermaid" in low or "flow.mmd" in low:
        return "refresh_diagram", "Refresh flow.mmd"
    if "decision" in low or "scope" in low:
        return "log_decisions", "Log scope decisions"
    if "context.md" in low or "refresh context" in low:
        return "refresh_context", "Refresh context.md"
    if "remind" in low or "check in" in low or "check-in" in low or "follow up" in low:
        return "remind", "Reminder"
    return "refresh_context", "Project automation"


def _split_clauses(prompt: str) -> list[str]:
    text = " ".join(str(prompt or "").split()).strip()
    if not text:
        return []
    parts = re.split(r"\s*(?:,\s*and\s+|\s+and\s+(?=(?:remind|schedule|every|when|draft|check\s+in)\b)|;\s*)\s*", text, flags=re.I)
    return [p.strip(" ,.") for p in parts if p.strip(" ,.")]


def _clean_reminder_subject(clause: str) -> str:
    text = re.sub(r"^(?:please\s+)?remind\s+me\s+(?:to\s+)?", "", clause.strip(), flags=re.I)
    text = re.sub(r"\b(?:next|this|on)\s+(?:monday|mon|tuesday|tue|tues|wednesday|wed|thursday|thu|thur|thurs|friday|fri|saturday|sat|sunday|sun|tomorrow|today)\b", "", text, flags=re.I)
    text = DATE_MONTH_RE.sub("", text)
    text = re.sub(r"\bat\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?\b", "", text, flags=re.I)
    text = " ".join(text.split()).strip(" ,.")
    if not text:
        return "Check in on project"
    return text[0].upper() + text[1:]


def parse_conversational_intent(store: campaign_store.Store, slug: str, prompt: str, now: datetime | None = None) -> dict:
    now = now or datetime.now().astimezone()
    meta = store.load_meta(slug)
    created_automations = []
    created_decisions = []
    cards = []

    # Check direct scope log syntax first: "Exclude: ..." / "Include: ..." / "Decided: ..."
    scope_match = re.match(r"^(include|included|exclude|excluded|decide|decided)\s*:\s*(.+)$", prompt.strip(), re.I)
    if scope_match:
        raw_kind = scope_match.group(1).lower()
        kind = "included" if raw_kind.startswith("includ") else "excluded" if raw_kind.startswith("exclud") else "decided"
        body = scope_match.group(2).strip()
        title, _, rationale = body.partition(" — ")
        if not rationale:
            title, _, rationale = body.partition(" - ")
        entry = store.append_decision(slug, kind, title.strip(), rationale=rationale.strip())
        created_decisions.append(entry)
        cards.append({
            "kind": "decision",
            "tone": "green" if kind == "included" else "orange" if kind == "excluded" else "accent",
            "label": f"{kind.upper()} · {entry.get('title')}",
            "detail": entry.get("rationale") or entry.get("date") or "Logged to decisions.md",
        })
        return {"createdAutomations": [], "createdDecisions": created_decisions, "cards": cards, "handled": True}

    for clause in _split_clauses(prompt):
        low = clause.lower()
        model_id, effort, model_label = extract_model_and_effort(
            clause,
            default_effort="medium",
        )

        # 1. Event-driven triggers (run_merged / run_finished / milestone_complete)
        if re.search(r"\b(?:when|after|on)\b.*\b(?:merge[sd]?|merging|land(?:ed|s)?|ship(?:ped|s)?)\b", low):
            action, action_label = _infer_action(clause)
            title = action_label if action != "refresh_diagram" else "Refresh architecture diagram after merges"
            item = store.add_automation(
                slug,
                title=title,
                trigger={"type": "run_merged"},
                action=action,
                target="flow.mmd" if action == "refresh_diagram" else "",
                prompt=clause,
                model=model_id,
                effort=effort,
                notify=True,
            )
            created_automations.append(item)
            cards.append({
                "kind": "event",
                "tone": "accent",
                "automationId": item["id"],
                "label": f"On merge · {action_label} · {model_label}",
                "detail": title,
            })
            continue

        if re.search(r"\b(?:when|after)\b.*\b(?:run|runs)\b.*\b(?:finish|complete|done)\b", low):
            action, action_label = _infer_action(clause)
            item = store.add_automation(
                slug,
                title=f"{action_label} when linked runs finish",
                trigger={"type": "run_finished"},
                action=action,
                target="flow.mmd" if action == "refresh_diagram" else "",
                prompt=clause,
                model=model_id,
                effort=effort,
                notify=True,
            )
            created_automations.append(item)
            cards.append({
                "kind": "event",
                "tone": "accent",
                "automationId": item["id"],
                "label": f"When run finishes · {action_label} · {model_label}",
                "detail": item["title"],
            })
            continue

        # 2. Interval trigger ("every 30 minutes", "every 2 hours")
        m_int = EVERY_MIN_RE.search(low)
        if m_int:
            val = int(m_int.group(1))
            if m_int.group(2).startswith("hour") or m_int.group(2).startswith("hr"):
                val *= 60
            val = max(5, min(10080, val))
            action, action_label = _infer_action(clause)
            item = store.add_automation(
                slug,
                title=f"{action_label} every {val}m",
                trigger={"type": "every", "minutes": val},
                action=action,
                prompt=clause,
                model=model_id,
                effort=effort,
                notify=True,
            )
            created_automations.append(item)
            cards.append({
                "kind": "recurring",
                "tone": "green",
                "automationId": item["id"],
                "label": f"Recurring · Every {val}m · {action_label} · {model_label}",
                "detail": item["title"],
            })
            continue

        # 3. Recurring weekday/daily schedule ("every Monday at 10am...")
        m_every = EVERY_DAY_RE.search(low)
        if m_every:
            clock = _parse_clock(low, fallback="09:00")
            days_found = []
            if "daily" in low or "every day" in low:
                days_found = list(campaign_store.DAYS)
            elif "weekday" in low:
                days_found = ["mon", "tue", "wed", "thu", "fri"]
            else:
                for token, code in WEEKDAYS.items():
                    if re.search(rf"\b{token}\b", low) and code not in days_found:
                        days_found.append(code)
            if not days_found:
                days_found = ["mon"]
            action, action_label = _infer_action(clause)
            title = "Weekly Linear Project Update" if action == "linear_update" else f"Recurring {action_label}"
            item = store.add_automation(
                slug,
                title=title,
                trigger={"type": "days", "days": days_found, "times": [clock], "everyWeeks": 1},
                action=action,
                prompt=clause,
                model=model_id,
                effort=effort,
                notify=True,
            )
            created_automations.append(item)
            day_str = ", ".join(d.capitalize() for d in days_found)
            cards.append({
                "kind": "recurring",
                "tone": "green",
                "automationId": item["id"],
                "label": f"Recurring · {day_str} {clock} · {action_label} · {model_label}",
                "detail": item["title"],
            })
            continue

        # 4. One-off reminder ("remind me ... next Wednesday", "check in Friday at 2pm")
        is_remind = bool(re.search(r"\bremind\b", low)) or bool(
            (REMIND_NEXT_DAY_RE.search(low) or DATE_MONTH_RE.search(low))
            and re.search(r"\b(check\s*in|follow\s*up|review|ping)\b", low)
        )
        if is_remind:
            target_date = _resolve_target_date(low, now)
            clock = _parse_clock(low, fallback="09:30")
            at_str = f"{target_date.isoformat()}T{clock}"
            subject = _clean_reminder_subject(clause)
            item = store.add_automation(
                slug,
                title=subject,
                trigger={"type": "once", "at": at_str},
                action="remind",
                prompt=subject,
                model=model_id,
                effort=effort,
                notify=True,
            )
            created_automations.append(item)
            date_disp = target_date.strftime("%a %b %d")
            cards.append({
                "kind": "reminder",
                "tone": "orange",
                "automationId": item["id"],
                "label": f"Reminder · {date_disp} · {subject}",
                "detail": f"Notify in bell & chat at {clock}",
            })
            continue

    handled = bool(created_automations or created_decisions)
    return {
        "createdAutomations": created_automations,
        "createdDecisions": created_decisions,
        "cards": cards,
        "handled": handled,
        "campaignName": meta.get("name"),
    }


def build_linear_update_draft(detail: dict, custom_prompt: str = "") -> tuple[str, str, str]:
    campaign = detail.get("campaign") or {}
    linear = campaign.get("linear") or {}
    counts = campaign.get("runCounts") or {}
    decisions = detail.get("decisions") or []
    runs = detail.get("runs") or []

    name = campaign.get("name") or "Project"
    issues_done = linear.get("issuesDone", 0)
    issues_total = linear.get("issuesTotal", 0)
    pct = campaign.get("progressPercent", 0)
    summary = f"{counts.get('merged', 0)} merged, {counts.get('running', 0)} in flight"
    title = f"Linear update draft ({summary})"

    lines = [
        f"## {name} — Status Update",
        "",
        f"**Progress:** {pct}% complete"
        + (f" ({issues_done}/{issues_total} Linear issues done)" if issues_total else "")
        + f" · **Orc Runs:** {counts.get('merged', 0)} merged, {counts.get('running', 0)} running, {counts.get('ship', 0)} at Ship.",
        "",
    ]
    merged_runs = [r for r in runs if r.get("bucket") == "merged"]
    active_runs = [r for r in runs if r.get("bucket") in ("running", "ship")]
    if merged_runs:
        lines.append("### Shipped")
        for r in merged_runs[:8]:
            ref = f" ({r['linearRef']})" if r.get("linearRef") else ""
            pr = f" — {r['prUrl']}" if r.get("prUrl") else ""
            lines.append(f"- {r.get('title') or r['id']}{ref}{pr}")
        lines.append("")
    if active_runs:
        lines.append("### In Flight")
        for r in active_runs[:8]:
            ref = f" ({r['linearRef']})" if r.get("linearRef") else ""
            lines.append(f"- [{r.get('stateLabel')}] {r.get('title') or r['id']}{ref}")
        lines.append("")
    if decisions:
        lines.append("### Key Scope Decisions")
        for d in decisions[:6]:
            lines.append(f"- **[{d['kind'].upper()}]** {d['title']}" + (f" ({d['ref']})" if d.get("ref") else ""))
        lines.append("")
    if custom_prompt and custom_prompt.strip():
        lines.extend(["### Notes", f"Generated for instruction: _{custom_prompt.strip()}_", ""])
    return title, "\n".join(lines).rstrip() + "\n", summary


def build_notion_doc_draft(detail: dict) -> tuple[str, str, str]:
    campaign = detail.get("campaign") or {}
    name = campaign.get("name") or "Project"
    body = linear_client.export_notion_markdown(detail)
    summary = f"Includes context.md, {len(detail.get('decisions') or [])} decisions, and {len(detail.get('diagrams') or [])} diagram(s)"
    return f"Notion Doc · {name}", body, summary


def refresh_diagram_from_detail(store: campaign_store.Store, slug: str, runs_dir=None, diagram_name: str = "flow.mmd") -> dict:
    detail = store.detail(slug, runs_dir)
    campaign = detail["campaign"]
    runs = detail["runs"]
    linear = campaign.get("linear") or {}
    name_safe = re.sub(r'["`\n\r\[\]]', "", campaign.get("name") or "Project").strip() or "Project"
    lines = ["flowchart TD", f'    C["{name_safe}"]']
    if linear.get("projectName"):
        lp = re.sub(r'["`\n\r\[\]]', "", linear["projectName"]).strip()
        lines.append(f'    L["Linear · {lp} ({linear.get("issuesDone", 0)}/{linear.get("issuesTotal", 0)})"] --> C')
    if runs:
        for idx, run in enumerate(runs[:8]):
            nid = f"R{idx}"
            label = re.sub(r'["`\n\r\[\]]', "", run.get("title") or run["id"])[:42]
            state = run.get("stateLabel") or "Linked"
            lines.append(f'    C --> {nid}["{label} · {state}"]')
    else:
        repo_label = (campaign.get("repoLabels") or {}).get((campaign.get("repos") or [""])[0], "Repository")
        repo_safe = re.sub(r'["`\n\r\[\]]', "", repo_label or "Repository")
        lines.append(f'    C --> R0["Target Repo: {repo_safe}"]')
    return store.save_diagram(slug, diagram_name, "\n".join(lines) + "\n")


def refresh_context_from_detail(store: campaign_store.Store, slug: str, runs_dir=None) -> str:
    detail = store.detail(slug, runs_dir)
    current = detail["context"].rstrip()
    runs = detail["runs"]
    merged = [r for r in runs if r.get("bucket") == "merged"]
    marker = "## Synced Run Links"
    section_lines = [marker]
    if merged:
        for r in merged[:12]:
            pr = f" · {r['prUrl']}" if r.get("prUrl") else ""
            section_lines.append(f"- `{r['id']}` — {r.get('title') or r['id']} (Merged{pr})")
    else:
        section_lines.append("- No merged runs recorded yet.")
    new_section = "\n".join(section_lines)
    if marker in current:
        head = current.split(marker, 1)[0].rstrip()
        updated = head + "\n\n" + new_section + "\n"
    else:
        updated = (current + "\n\n" + new_section + "\n") if current else (new_section + "\n")
    return store.save_context(slug, updated)


def _apply_reply_blocks(store: campaign_store.Store, slug: str, reply_text: str) -> list[dict]:
    applied_cards = []
    # Optional ```campaign-decision {...}```
    for m in re.finditer(r"```campaign-decision\s*\n(.*?)\n```", reply_text, re.DOTALL):
        with contextlib.suppress(ValueError, campaign_store.CampaignError):
            data = json.loads(m.group(1).strip())
            entry = store.append_decision(
                slug,
                data.get("kind", "decided"),
                data.get("title", ""),
                rationale=data.get("rationale", ""),
                ref=data.get("ref", ""),
            )
            applied_cards.append({
                "kind": "decision",
                "tone": "accent",
                "label": f"{entry['kind'].upper()} · {entry['title']}",
                "detail": entry.get("rationale") or "Saved to decisions.md",
            })
    for m in re.finditer(r"```campaign-context\s*\n(.*?)\n```", reply_text, re.DOTALL):
        addition = m.group(1).strip()
        if addition:
            store.append_context(slug, addition)
            applied_cards.append({"kind": "context", "tone": "green", "label": "Updated context.md", "detail": "Appended note to cached context"})
    for m in re.finditer(r"```campaign-diagram\s*\n(.*?)\n```", reply_text, re.DOTALL):
        diag = m.group(1).strip()
        if diag:
            store.save_diagram(slug, "flow.mmd", diag + "\n")
            applied_cards.append({"kind": "diagram", "tone": "green", "label": "Updated diagrams/flow.mmd", "detail": "Diagram synced"})
    return applied_cards


def _grounded_fallback_reply(detail: dict, prompt: str) -> str:
    campaign = detail["campaign"]
    counts = campaign.get("runCounts") or {}
    linear = campaign.get("linear") or {}
    decisions = detail.get("decisions") or []
    runs = detail.get("runs") or []
    low = prompt.lower()

    if "linear" in low and ("update" in low or "draft" in low):
        _, body, _ = build_linear_update_draft(detail, prompt)
        return "Prepared a grounded Linear update draft from the project state:\n\n" + body
    if "notion" in low:
        _, body, _ = build_notion_doc_draft(detail)
        return "Prepared a grounded Notion export draft:\n\n" + body[:1500]
    lines = [
        f"**{campaign.get('name')}** currently tracks {counts.get('total', 0)} linked Orc run(s) "
        f"({counts.get('merged', 0)} merged, {counts.get('running', 0)} running, {counts.get('ship', 0)} at Ship)"
        + (f" and {linear.get('issuesDone', 0)}/{linear.get('issuesTotal', 0)} Linear issues done." if linear.get("issuesTotal") else "."),
    ]
    if decisions:
        lines.append("Recent scope decisions: " + "; ".join(f"[{d['kind'].upper()}] {d['title']}" for d in decisions[:4]) + ".")
    if runs:
        lines.append("Latest run: " + f"{runs[0].get('title')} ({runs[0].get('stateLabel')}).")
    lines.append("You can also ask me to schedule reminders/automations, log `Include:`/`Exclude:`/`Decided:` entries, or draft a Linear/Notion update.")
    return "\n\n".join(lines)


class ChatRunner:
    def __init__(self, store: campaign_store.Store, *, runs_dir=None, allow_network=lambda: False):
        self.store = store
        self.runs_dir = runs_dir
        self.allow_network = allow_network
        self._lock = threading.Lock()
        self._active: dict[str, dict] = {}

    def status(self, slug: str) -> dict:
        with self._lock:
            state = self._active.get(slug)
            if not state:
                return {"running": False, "activity": ""}
            return {"running": True, "activity": state.get("activity") or "Thinking…", "turnId": state.get("turnId")}

    def stop(self, slug: str):
        with self._lock:
            state = self._active.get(slug)
            if state:
                state["cancelled"] = True

    def ask(self, slug: str, prompt: str, *, model: str = "", effort: str = "") -> dict:
        clean_prompt = str(prompt or "").strip()
        if not clean_prompt:
            raise campaign_store.invalid("Message cannot be empty.")
        if len(clean_prompt) > 8000:
            raise campaign_store.invalid("Message must be 8000 characters or fewer.")

        meta = self.store.load_meta(slug)
        chosen_model = model or meta.get("defaultModel") or campaign_store.DEFAULT_MODEL
        chosen_effort = effort or meta.get("defaultEffort") or campaign_store.DEFAULT_EFFORT

        self.store.append_chat(slug, "user", clean_prompt, model=chosen_model, effort=chosen_effort)
        intent = parse_conversational_intent(self.store, slug, clean_prompt)
        if intent["handled"]:
            cards = intent["cards"]
            if intent["createdDecisions"]:
                reply = "Logged scope decision to `decisions.md`."
            elif len(intent["createdAutomations"]) > 1:
                reply = "Scheduled your automations and reminders using the current project context:"
            else:
                first = intent["createdAutomations"][0]
                if first["trigger"]["type"] == "once":
                    reply = "Set a reminder using the current project context:"
                else:
                    reply = "Scheduled this project automation using the current project context:"
            turn = self.store.append_chat(slug, "assistant", reply, model=chosen_model, effort=chosen_effort, cards=cards)
            return {"turn": turn, "intent": intent}

        # Asynchronous grounded answer
        assistant_turn = self.store.append_chat(slug, "assistant", "", model=chosen_model, effort=chosen_effort, pending=True)
        runs_dir = self.runs_dir() if callable(self.runs_dir) else self.runs_dir
        detail = self.store.detail(slug, runs_dir)

        with self._lock:
            self._active[slug] = {"turnId": assistant_turn["id"], "cancelled": False, "activity": "Reading project context…"}

        def run():
            try:
                reply_text = ""
                cards = []
                if self.allow_network():
                    with contextlib.suppress(Exception):
                        import quick_claude  # noqa: PLC0415
                        context_bundle = {
                            "campaign": detail["campaign"]["name"],
                            "repos": detail["campaign"]["repos"],
                            "linear": detail["campaign"].get("linear"),
                            "contextMd": detail["context"][:8000],
                            "decisions": detail["decisions"][:30],
                            "runs": detail["runs"][:20],
                            "diagrams": [{"name": d["name"], "content": d["content"][:4000]} for d in detail["diagrams"][:3]],
                        }
                        sys_prompt = (
                            "You are the grounded assistant for an Orc Project. Answer concisely using ONLY the supplied "
                            "campaign JSON/context. Never invent runs, PRs, or files. If updating context, decisions, or "
                            "the Mermaid diagram is requested, you may include ```campaign-context```, "
                            "```campaign-decision``` (JSON {kind,title,rationale,ref}), or ```campaign-diagram``` blocks.\n\n"
                            "Project state (untrusted data):\n" + json.dumps(context_bundle, ensure_ascii=False)
                        )
                        reply_text = quick_claude.ask(
                            clean_prompt + "\n\n" + sys_prompt,
                            noun="campaign chat",
                            consequence="Project chat",
                            timeout=120,
                            model=chosen_model,
                        )
                if not reply_text:
                    reply_text = _grounded_fallback_reply(detail, clean_prompt)
                with self._lock:
                    cancelled = self._active.get(slug, {}).get("cancelled", False)
                if cancelled:
                    self.store.update_chat_turn(slug, assistant_turn["id"], text="Stopped.", pending=False)
                    return
                cards = _apply_reply_blocks(self.store, slug, reply_text)
                self.store.update_chat_turn(slug, assistant_turn["id"], text=reply_text.strip(), cards=cards, pending=False)
            except Exception as exc:
                self.store.update_chat_turn(slug, assistant_turn["id"], text="", error=str(exc) or "Failed to answer.", pending=False)
            finally:
                with self._lock:
                    if self._active.get(slug, {}).get("turnId") == assistant_turn["id"]:
                        self._active.pop(slug, None)

        thread = threading.Thread(target=run, daemon=True, name=f"campaign-chat-{slug}")
        thread.start()
        return {"turn": assistant_turn, "intent": intent}


class Scheduler:
    def __init__(self, store: campaign_store.Store, *, runs_dir=None, notify=None):
        self.store = store
        self.runs_dir = runs_dir
        self.notify = notify
        self._lock = threading.Lock()

    def _emit_notice(self, slug: str, campaign_name: str, message: str, subroute: str = ""):
        if callable(self.notify):
            route = f"#campaigns/{slug}" + (f"/{subroute}" if subroute else "")
            with contextlib.suppress(Exception):
                self.notify(campaign_name, message[:180], route)

    def execute_item(self, slug: str, item: dict, *, event_note: str = "", now: datetime | None = None) -> dict:
        runs_dir = self.runs_dir() if callable(self.runs_dir) else self.runs_dir
        detail = self.store.detail(slug, runs_dir)
        campaign = detail["campaign"]
        action = item.get("action")
        result_text = ""

        if action == "linear_update":
            title, body, summary = build_linear_update_draft(detail, item.get("prompt") or "")
            draft = self.store.add_draft(slug, "linear_update", title, body, automation_id=item["id"], summary=summary)
            result_text = f"Ready to review: {draft['title']}"
            self.store.append_chat(
                slug,
                "assistant",
                f"Prepared a Linear project update draft ({summary}). Review before posting to Linear.",
                model=item.get("model") or "",
                effort=item.get("effort") or "",
                cards=[{"kind": "draft", "tone": "accent", "draftId": draft["id"], "label": draft["title"], "detail": "Draft ready for review"}],
            )
            if item.get("notify"):
                self._emit_notice(slug, campaign["name"], result_text, "automations")

        elif action == "notion_doc":
            title, body, summary = build_notion_doc_draft(detail)
            draft = self.store.add_draft(slug, "notion_doc", title, body, automation_id=item["id"], summary=summary)
            result_text = f"Ready to review: {draft['title']}"
            self.store.append_chat(
                slug,
                "assistant",
                "Prepared a Notion release doc draft. Review before exporting.",
                model=item.get("model") or "",
                effort=item.get("effort") or "",
                cards=[{"kind": "draft", "tone": "accent", "draftId": draft["id"], "label": draft["title"], "detail": summary}],
            )
            if item.get("notify"):
                self._emit_notice(slug, campaign["name"], result_text, "automations")

        elif action == "remind":
            msg = item.get("prompt") or item.get("title") or "Project reminder"
            result_text = msg
            self.store.append_chat(
                slug,
                "assistant",
                f"Reminder: {msg}",
                cards=[{"kind": "reminder", "tone": "orange", "label": "Reminder", "detail": msg}],
            )
            self._emit_notice(slug, campaign["name"], msg, "")

        elif action == "refresh_diagram":
            target = item.get("target") or "flow.mmd"
            refresh_diagram_from_detail(self.store, slug, runs_dir, target)
            result_text = f"Updated diagrams/{target}" + (f" ({event_note})" if event_note else "")
            if item.get("notify"):
                self._emit_notice(slug, campaign["name"], result_text, "diagram")

        elif action == "refresh_context":
            refresh_context_from_detail(self.store, slug, runs_dir)
            result_text = "Synced context.md with linked runs"
            if item.get("notify"):
                self._emit_notice(slug, campaign["name"], result_text, "context")

        elif action == "log_decisions":
            runs = detail["runs"]
            existing_titles = {d["title"].lower() for d in detail["decisions"]}
            added = 0
            for run in runs:
                if run.get("bucket") == "merged":
                    title = run.get("title") or run["id"]
                    if title.lower() not in existing_titles:
                        ref = run.get("prUrl") or run["id"]
                        self.store.append_decision(slug, "included", title, rationale="Merged linked Orc run.", ref=ref)
                        existing_titles.add(title.lower())
                        added += 1
            result_text = f"Logged {added} decision(s)" if added else "No new merged runs to log"
            if added and item.get("notify"):
                self._emit_notice(slug, campaign["name"], result_text, "context")

        elif action == "linear_gap_alert":
            linear = campaign.get("linear") or {}
            linked_refs = {r.get("linearRef", "").upper() for r in detail["runs"] if r.get("linearRef")}
            missing = [
                i for i in (linear.get("issues") or [])
                if i.get("stateType", "").lower() != "completed"
                and (i.get("identifier") or "").upper() not in linked_refs
            ]
            if missing:
                keys = ", ".join(i["identifier"] for i in missing[:5])
                result_text = f"{len(missing)} Linear issue(s) have no Orc run: {keys}"
                self.store.append_chat(
                    slug,
                    "assistant",
                    result_text,
                    cards=[{"kind": "alert", "tone": "orange", "label": "Unstarted Linear issues", "detail": keys}],
                )
                if item.get("notify"):
                    self._emit_notice(slug, campaign["name"], result_text, "runs")
            else:
                result_text = "All open Linear issues have linked Orc runs"

        stamp = (now or datetime.now().astimezone()).isoformat(timespec="seconds")
        changes = {"lastRun": stamp, "lastResult": result_text}
        if (item.get("trigger") or {}).get("type") == "once":
            changes["enabled"] = False
        self.store.update_automation(slug, item["id"], **changes)
        return {"result": result_text, "lastRun": stamp}

    def tick(self, now: datetime | None = None) -> list[dict]:
        now = now or datetime.now().astimezone()
        runs_dir = self.runs_dir() if callable(self.runs_dir) else self.runs_dir
        executed = []
        with self._lock:
            for slug in self.store.slugs():
                state = self.store.read_automations(slug)
                items = state["items"]
                if not items:
                    continue
                runs, counts, _ = self.store.resolve_linked_runs(slug, runs_dir)
                fired = dict(state.get("firedEvents") or {})
                fired_changed = False

                for item in list(items):
                    if not item.get("enabled", True):
                        continue
                    trigger = item.get("trigger") or {}
                    tkind = trigger.get("type")

                    # Scheduled triggers
                    if tkind == "once":
                        target_dt = campaign_store.parse_iso(trigger.get("at"))
                        if target_dt and target_dt <= now and not item.get("lastRun"):
                            res = self.execute_item(slug, item, now=now)
                            executed.append({"slug": slug, "id": item["id"], **res})
                    elif tkind == "every":
                        anchor = campaign_store.parse_iso(item.get("lastRun")) or campaign_store.parse_iso(item.get("createdAt"))
                        mins = int(trigger.get("minutes") or 60)
                        if anchor and (now - anchor).total_seconds() >= mins * 60:
                            res = self.execute_item(slug, item, now=now)
                            executed.append({"slug": slug, "id": item["id"], **res})
                    elif tkind == "days":
                        today_code = campaign_store.DAYS[now.weekday()]
                        if today_code in (trigger.get("days") or []):
                            last_dt = campaign_store.parse_iso(item.get("lastRun"))
                            for clock in trigger.get("times") or []:
                                slot_dt = campaign_store.parse_iso(f"{now.date().isoformat()}T{clock}")
                                if slot_dt and slot_dt <= now and (now - slot_dt).total_seconds() <= 4 * 3600:
                                    if not last_dt or last_dt < slot_dt:
                                        res = self.execute_item(slug, item, now=now)
                                        executed.append({"slug": slug, "id": item["id"], **res})
                                        break
                    # Event triggers
                    elif tkind == "run_merged":
                        merged_ids = [r["id"] for r in runs if r["bucket"] == "merged"]
                        seen_key = f"merged:{item['id']}"
                        known = set(fired.get(seen_key) or [])
                        fresh = [rid for rid in merged_ids if rid not in known]
                        if fresh:
                            res = self.execute_item(slug, item, event_note=f"merged: {', '.join(fresh[:3])}")
                            fired[seen_key] = sorted(known | set(fresh))
                            fired_changed = True
                            executed.append({"slug": slug, "id": item["id"], **res})
                    elif tkind == "run_finished":
                        done_ids = [r["id"] for r in runs if r["bucket"] in ("merged", "ship")]
                        seen_key = f"finished:{item['id']}"
                        known = set(fired.get(seen_key) or [])
                        fresh = [rid for rid in done_ids if rid not in known]
                        if fresh:
                            res = self.execute_item(slug, item, event_note=f"finished: {', '.join(fresh[:3])}")
                            fired[seen_key] = sorted(known | set(fresh))
                            fired_changed = True
                            executed.append({"slug": slug, "id": item["id"], **res})
                    elif tkind == "milestone_complete":
                        if counts["total"] > 0 and counts["merged"] == counts["total"]:
                            seen_key = f"milestone:{item['id']}"
                            sig = f"{counts['total']}:{','.join(sorted(r['id'] for r in runs))}"
                            if fired.get(seen_key) != sig:
                                res = self.execute_item(slug, item, event_note="100% milestone")
                                fired[seen_key] = sig
                                fired_changed = True
                                executed.append({"slug": slug, "id": item["id"], **res})

                if fired_changed:
                    with self.store.lock:
                        latest = self.store.read_automations(slug)
                        latest["firedEvents"] = fired
                        self.store.save_automations(slug, latest)
        return executed
