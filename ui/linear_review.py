"""A bounded, read-only comparison by the Build agent using its Linear MCP.

The check runs alongside real verification work. There is no task to join:
the last ordinary check closes the window, and an expired window reads as a
skip even if its command was interrupted. Only comparisons reach the UI.

All of it, and every Linear ticket link and badge, waits on the Linear
conflict checks plugin (app-plugins/linear-conflict-checks): while it is off
no review starts, the agent is never asked for one, and nothing shows.
"""
from __future__ import annotations

import re
import time

PLUGIN = "linear-conflict-checks"
WINDOW = 30
LABEL = "Linear conflicts"
TIMEOUT = "The 30-second Linear check timed out"
FINISHED = "Other checks finished before the Linear review"
CHANGED = "The code changed since the Linear review"
OFF = "Linear conflict checks is off"
SKIPS = {"unavailable": "Linear access unavailable", "incomplete": "Could not verify ticket behaviour",
         "timeout": TIMEOUT}
KINDS = ("conflict", "regression", "overlap", "possible-fix")
LIMITS = {"title": 250, "status": 80, "assignee": 120, "summary": 500, "action": 350,
          "expected": 800, "actual": 800, "path": 500}


def enabled(config_dir=None, run_dir=None):
    """Whether the Linear conflict checks plugin is on for this Orc home.
    A registry that cannot be read counts as off."""
    import app_plugins
    import harness_context
    try:
        config = harness_context._config_dir(run_dir=run_dir, config_dir=config_dir)
        return bool(harness_context._plugin_registry(config).enabled_root(PLUGIN))
    except (app_plugins.PluginError, OSError, ValueError):
        return False


def guidance(config_dir, meta):
    """The turn line that asks a Build for the review, only while the plugin is on."""
    if not isinstance(meta, dict) or meta.get("route") == "orchestration-worker" \
            or meta.get("outcome") == "question" or meta.get("phase") == "planning" \
            or not enabled(config_dir):
        return ""
    return ("Linear conflict checks is on. In Build, run `_shared/linear-review.md` from Orc's "
            "skills alongside the first verification check of each commit.")


def start(meta, head, previous):
    base = meta.get("buildBaseCommit")
    if meta.get("phase") != "build" or not isinstance(base, str) or not re.fullmatch("[0-9a-f]{40}", base):
        return previous
    if previous.get("head") == head and previous.get("base") == base:
        return previous
    return {"head": head, "base": base, "deadline": time.time() + WINDOW}


def finish(review, reason="", findings=None):
    if reason:
        return {**review, "status": "skip", "detail": reason, "findings": []}
    count = len(findings)
    detail = ("%d ticket%s to review" % (count, "" if count == 1 else "s")) if count else "No findings"
    return {**review, "status": "pass", "detail": detail, "findings": findings}


def settle(review, items):
    if not review:
        return None
    if not all(isinstance(review.get(key), str) and re.fullmatch("[0-9a-f]{40}", review[key])
               for key in ("head", "base")) or review.get("status") not in (None, "pass", "skip"):
        return finish(review, SKIPS["incomplete"])
    if review.get("status"):
        return review
    deadline = review.get("deadline")
    now = time.time()
    if not isinstance(deadline, (int, float)) or not now < deadline <= now + WINDOW:
        return finish(review, TIMEOUT)
    if not any(item["status"] == "running" for item in items):
        return finish(review, FINISHED)
    return review


def context(review, meta):
    from run_pull_request import run_ticket
    ticket = run_ticket(meta, lambda: None, None)
    return {"base": review["base"], "head": review["head"], "excludeOverlap": ticket["ref"] if ticket else None,
            "secondsLeft": round(review["deadline"] - time.time(), 2)}


def _text(value, limit):
    if not isinstance(value, str):
        return ""
    compact = " ".join(value.split())
    return compact if len(compact) <= limit else ""


def comparisons(rows, exclude=None, paths=None):
    """Keep one supported comparison per ticket, favouring a contradiction.
    Treat saved reports like untrusted input on read as well as write."""
    selected = {}
    for source in rows if isinstance(rows, list) else ():
        if not isinstance(source, dict) or source.get("kind") not in KINDS:
            continue
        kind = source["kind"]
        ref = _text(source.get("id"), 32).upper()
        url = _text(source.get("url"), 1024)
        match = re.fullmatch(r"https://linear\.app/([\w-]+)/issue/([A-Za-z][A-Za-z0-9]*-\d+)(?:/[^/?#\\\s]*)?", url)
        if not match or match[2].upper() != ref or (kind == "overlap" and ref == exclude):
            continue
        fields = {key: _text(source.get(key), limit) for key, limit in LIMITS.items()}
        if source.get("assignee") is None:
            fields["assignee"] = "Unassigned"
        if not all(fields.values()) or fields["actual"] == fields["expected"]:
            continue
        if paths is not None and (fields["path"] not in paths or source.get("confidence") != "high"):
            continue
        if ref in selected and KINDS.index(selected[ref]["kind"]) <= KINDS.index(kind):
            continue
        selected[ref] = dict(fields, kind=kind, id=ref, url="https://linear.app/%s/issue/%s" % (match[1], ref))
    return sorted(selected.values(), key=lambda row: KINDS.index(row["kind"]))


def row(review):
    status = review.get("status", "running")
    out = {"id": "linear-review", "label": LABEL, "status": status, "detail": _text(review.get("detail"), 200)}
    if status == "pass":
        findings = comparisons(review.get("findings"))
        if findings:
            out["linearFindings"] = findings
    return out
