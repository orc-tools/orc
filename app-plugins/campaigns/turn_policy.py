"""Turn policy hook: gives each run of a vault its context.md, decisions.md,
linked repos and links, and its chat what is on the board.
"""
from __future__ import annotations

from pathlib import Path

from . import board, campaign_store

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
    store = campaign_store.Store(Path(config_dir).expanduser(), encryption_key=campaign_store.read_key)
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
        f"## This run's vault: {cmeta.get('name')} (`{slug}`)",
        f"Its folder: `{folder}`",
    ]
    if cmeta.get("vault"):
        lines.append(f"Its page and notes: `orc-vault show {cmeta['vault']}`")
    if cmeta.get("repos"):
        lines.append("Linked repos: " + ", ".join(f"`{repo}`" for repo in cmeta["repos"]))
    if cmeta.get("links"):
        lines.append("Links the user gave: " + ", ".join(cmeta["links"]))
    if meta.get("route") == campaign_store.CHAT_ROUTE:
        pieces = board.Boards(store).pieces(slug)
        lines.append("On its board now: " + (", ".join(
            f"{piece['type']} `{piece['id']}`" + (f" ({piece['title']})" if piece.get("title") else "") for piece in pieces) or "nothing"))
        lines.append(f"Change the board with `orc-project add|change|tick|remove|publish ... --project {slug}` "
                     f"(`orc-project --help`), and read it whole with `orc-project board --project {slug}`.")
        if cmeta.get("vault"):
            lines.append(f"Change its page, which is its Overview, with `orc-project ask-page \"CHANGE\" --project {slug}`.")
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
        lines.extend(["", "### Its context (`context.md`)", context_text])

    if decisions_text:
        if len(decisions_text) > DECISIONS_LIMIT:
            decisions_text = decisions_text[:DECISIONS_LIMIT].rstrip() + f"\n\n...(truncated; full file at `{folder / 'decisions.md'}`)"
        lines.extend(["", "### Scope & Decisions (`decisions.md`)", "Respect INCLUDED / EXCLUDED / DECIDED entries below:", decisions_text])

    if diagrams:
        diag_names = ", ".join(f"`diagrams/{d['name']}`" for d in diagrams[:6])
        lines.extend(["", f"### Living diagrams: {diag_names}"])

    lines.extend([
        "",
        "### Keeping it up to date",
        f"- Record newly discovered architecture notes, key files, or PR links in `context.md`: `orc-campaign update-context {slug} --append --text \"...\"`",
        f"- Log explicit scope or engineering decisions: `orc-campaign add-decision {slug} --kind included|excluded|decided --title \"...\" --rationale \"...\" --ref \"...\"`",
        f"- Update a living Mermaid diagram when architecture changes: `orc-campaign update-diagram {slug} --name flow.mmd --text \"...\"`",
    ])
    return "\n".join(lines)
