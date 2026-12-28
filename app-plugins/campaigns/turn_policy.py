"""Turn policy hook: automatically injects Project context.md, decisions.md,
and living diagram paths into child runs spawned from or linked to a Project.
"""
from __future__ import annotations

import os
from . import campaign_store
from pathlib import Path

try:
    import orc_crypto
except ImportError:
    orc_crypto = None


def _read_key():
    if os.environ.get("ORC_DISABLE_ENCRYPTION") or orc_crypto is None:
        return None
    try:
        return orc_crypto.read_key()
    except Exception:
        return None

SETTLED = {"merged", "complete", "done", "cancelled"}
CONTEXT_LIMIT = 10000
DECISIONS_LIMIT = 4000


def guidance(config_dir, meta) -> str:
    if not isinstance(meta, dict):
        return ""
    if meta.get("route") == "orchestration-worker":
        return ""
    if str(meta.get("status") or "").lower() in SETTLED:
        return ""
    run_id = str(meta.get("runId") or "")
    store = campaign_store.Store(Path(config_dir).expanduser(), encryption_key=_read_key)
    cmeta = store.campaign_for_run(run_id, meta)
    if not cmeta:
        return ""

    slug = cmeta["slug"]
    folder = store.root / slug
    context_text = store.read_context(slug).strip()
    decisions_text = store.read_decisions_text(slug).strip()
    diagrams = store.list_diagrams(slug)
    linear = cmeta.get("linear") or {}

    lines = [
        f"## Active Orc Project: {cmeta.get('name')} (`{slug}`)",
        f"Project folder: `{folder}`",
    ]
    if linear.get("projectName"):
        team = f" ({linear['teamName']})" if linear.get("teamName") else ""
        url = f" — {linear['url']}" if linear.get("url") else ""
        lines.append(
            f"Linear project: {linear['projectName']}{team} "
            f"({linear.get('issuesDone', 0)}/{linear.get('issuesTotal', 0)} issues done){url}"
        )

    if context_text:
        if len(context_text) > CONTEXT_LIMIT:
            context_text = context_text[:CONTEXT_LIMIT].rstrip() + f"\n\n...(truncated; full file at `{folder / 'context.md'}`)"
        lines.extend(["", "### Cached Project Context (`context.md`)", context_text])

    if decisions_text:
        if len(decisions_text) > DECISIONS_LIMIT:
            decisions_text = decisions_text[:DECISIONS_LIMIT].rstrip() + f"\n\n...(truncated; full file at `{folder / 'decisions.md'}`)"
        lines.extend(["", "### Scope & Decisions (`decisions.md`)", "Respect INCLUDED / EXCLUDED / DECIDED entries below:", decisions_text])

    if diagrams:
        diag_names = ", ".join(f"`diagrams/{d['name']}`" for d in diagrams[:6])
        lines.extend(["", f"### Living Feature Diagrams: {diag_names}"])

    lines.extend([
        "",
        "### Updating this Project",
        f"- Record newly discovered architecture notes, key files, or PR links in `context.md`: `orc-campaign update-context {slug} --append --text \"...\"`",
        f"- Log explicit scope or engineering decisions: `orc-campaign add-decision {slug} --kind included|excluded|decided --title \"...\" --rationale \"...\" --ref \"...\"`",
        f"- Update a living Mermaid diagram when architecture changes: `orc-campaign update-diagram {slug} --name flow.mmd --text \"...\"`",
    ])
    return "\n".join(lines)
