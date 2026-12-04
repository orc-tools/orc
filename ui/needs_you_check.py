"""Check a stale Needs you before Orc brings its run back.

A run escalated to the user (bin/orc-escalate) can sit at Needs you for days.
When Orc touches it again on its own, as the Build sync does each time main
moves, its old ask resurfaces at the top of the run list, often no longer
true: the work landed, the cleanup finished, the question answered itself.

So the first time Orc brings back a run whose escalation is older than
STALE_SECONDS, it asks the run's agent for one short turn to check the ask
still stands, and records that under meta[KEY]. While that check is queued or
running the run list reads Checking instead of Needs you
(ui/js/run-presentation.js). The agent ends the check by re-raising the ask
with a current reason (orc-escalate --reason, which settles the check), by
clearing it (orc-escalate --clear), or by finishing the run. Each escalation
is checked once.
"""

from __future__ import annotations

import shlex
from datetime import datetime, timezone

KEY = "needsYouCheck"
SOURCE = "needs-you-check"
# An ask this old may have gone stale since the user last read it.
STALE_SECONDS = 6 * 3600


def _now_iso():
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _epoch(value):
    if not isinstance(value, str) or not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp()
    except ValueError:
        return None


def escalated_at(meta):
    escalation = meta.get("escalation")
    value = escalation.get("escalatedAt") if isinstance(escalation, dict) else None
    return value if isinstance(value, str) and value else None


def reason(meta):
    escalation = meta.get("escalation")
    text = escalation.get("reason") if isinstance(escalation, dict) else None
    text = text if isinstance(text, str) and text.strip() else meta.get("escalationReason")
    return " ".join(text.split()) if isinstance(text, str) else ""


def pending(meta):
    """True while this escalation's check has been asked for and not settled."""
    check = meta.get(KEY)
    return (meta.get("status") == "escalated" and isinstance(check, dict)
            and not check.get("checkedAt") and check.get("escalatedAt") == escalated_at(meta))


def due(meta, now):
    """True when Orc should check this run's Needs you before bringing it back:
    an escalation of its own (not a merge conflict or a Ship hold, which
    settle themselves), older than STALE_SECONDS, not yet checked."""
    if meta.get("status") != "escalated" or meta.get("route") == "orchestration-worker":
        return False
    if isinstance(meta.get("mergeConflict"), dict) or isinstance(meta.get("shipHold"), dict):
        return False
    check = meta.get(KEY)
    if isinstance(check, dict) and check.get("escalatedAt") == escalated_at(meta):
        return False
    since = _epoch(escalated_at(meta))
    # Older runs escalated without a date; treat them as stale.
    return since is None or now - since >= STALE_SECONDS


def mark(meta):
    meta[KEY] = {"escalatedAt": escalated_at(meta), "queuedAt": _now_iso()}


def settle(meta):
    """Record that the agent answered the check. Returns True when it was pending."""
    if not pending(meta):
        return False
    meta[KEY] = {**meta[KEY], "checkedAt": _now_iso()}
    return True


def prompt(meta, run_dir):
    since = escalated_at(meta)
    asked = reason(meta) or "a reply from the user"
    quoted_dir = shlex.quote(str(run_dir))
    return (
        "[Orc] This run has waited on the user%s for: %s\n\n"
        "Before Orc shows that again, check in one short turn whether it still "
        "stands: look at the repository, main and the run's own state, since the "
        "work may have landed or the problem gone. Then end the turn with one of:\n"
        "- still needed: `orc-escalate --run-dir %s --reason '<what the user must do now>'`, "
        "worded for today;\n"
        "- no longer needed: `orc-escalate --run-dir %s --clear`, then settle the run "
        "as its route says if its work is done, or say in one line what is left.\n"
        "Do not start new work in this turn."
        % (" since %s" % since[:10] if since else "", asked, quoted_dir, quoted_dir)
    )
