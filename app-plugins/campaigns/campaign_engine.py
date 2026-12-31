"""The drafts, refreshes and scheduled automations of a project."""
from __future__ import annotations

import contextlib
import re
import threading
from datetime import datetime

from . import campaign_store, linear_client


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
            if item.get("notify"):
                self._emit_notice(slug, campaign["name"], result_text, "automations")

        elif action == "notion_doc":
            title, body, summary = build_notion_doc_draft(detail)
            draft = self.store.add_draft(slug, "notion_doc", title, body, automation_id=item["id"], summary=summary)
            result_text = f"Ready to review: {draft['title']}"
            if item.get("notify"):
                self._emit_notice(slug, campaign["name"], result_text, "automations")

        elif action == "remind":
            msg = item.get("prompt") or item.get("title") or "Project reminder"
            result_text = msg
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
