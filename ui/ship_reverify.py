"""Ship review re-verifies itself when the run's branch moves.

Local Ship review binds the commit its build proof ran at. When the branch
moves after that, for example when main is merged in at Ship review or a fix
lands, the proof is stale and delivery is refused. Rather than leave the user
with a dead button, orc-ui asks the run's own session to run
``orc-delivery-authority reverify``: it reruns the recorded checks at the new
commit and publishes Ship review again. The session runs them, under its own
permissions, because the commands are ones its agent wrote.

Progress lives in the run's ``meta.json`` under ``shipReverify``, bound to the
commit it is for, so a fast-moving main can never loop it: Orc asks once per
commit, and only a new commit asks again. The Ship card reads it to show
Re-verifying, the failing check, or the result.
"""
from __future__ import annotations

import json
import os
import shlex
import subprocess
from datetime import datetime, timezone

import run_lifecycle

KEY = "shipReverify"
SOURCE = "reverify"
# A request or a rerun that has said nothing for this long is treated as
# gone (its session ended, or the helper was stopped), and Re-verify returns.
REQUEST_STALE_SECONDS = 15 * 60
RUNNING_STALE_SECONDS = 60 * 60


def now_stamp():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _age_seconds(stamp, now=None):
    try:
        then = datetime.strptime(stamp, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
    except (TypeError, ValueError):
        return None
    now = now or datetime.now(timezone.utc)
    return (now - then).total_seconds()


def at_review(meta):
    """Whether the run waits at local Ship review, the only gate this covers."""
    return (isinstance(meta, dict) and meta.get("lifecycleVersion") == 4
            and meta.get("phase") == run_lifecycle.SHIP_REVIEW
            and meta.get("status") == "awaiting-gate")


def _git_head(path):
    try:
        result = subprocess.run(
            ["git", "-C", path, "rev-parse", "--verify", "HEAD"],
            capture_output=True, text=True, timeout=10, check=False,
            env={**os.environ, "GIT_OPTIONAL_LOCKS": "0"})
    except (OSError, subprocess.TimeoutExpired):
        return None
    head = result.stdout.strip()
    return head if result.returncode == 0 and len(head) == 40 else None


def _published(run_dir):
    """The one repository the published Ship review proved, or None."""
    try:
        with open(os.path.join(run_dir, "delivery-authority.json")) as handle:
            authority = json.load(handle)
    except (OSError, ValueError):
        return None
    participants = authority.get("participants") if isinstance(authority, dict) else None
    if not isinstance(participants, list) or len(participants) != 1 or not isinstance(participants[0], dict):
        return None
    return {**participants[0], "ampReturn": authority.get("ampReturn")}


def stale(run_dir, meta):
    """How the published Ship review fell behind its branch, or None.

    Returns {"head": live commit, "provenHead": the commit the review proved}
    when the single repository's branch moved, or its diff base was reset,
    since the review was published. None when the review is current, the run
    is not at local Ship review, or the evidence cannot be read."""
    if not at_review(meta):
        return None
    proven = _published(run_dir)
    if proven is None:
        return None
    repo = proven.get("repoPath")
    if not isinstance(repo, str) or not repo:
        return None
    live = _git_head(repo)
    if not live:
        return None
    same_tree = live == proven.get("head") and meta.get("buildBaseCommit") == proven.get("base")
    if same_tree:
        from linked_pr import amp_binding
        if not (meta.get("openedByRun") and meta.get("ampThread")
                and amp_binding(meta["ampThread"]) != proven.get("ampReturn")):
            return None
    result = {"head": live, "provenHead": proven.get("head")}
    if same_tree:
        result["ampChanged"] = True
    record = meta.get(KEY)
    if (isinstance(record, dict) and record.get("head") == live and record.get("state") == "running"
            and current(meta, live) is None):
        # Several pages can outlast the stale timer while the original command still owns the review.
        import local_review
        if local_review.in_progress(run_dir):
            result["reviewing"] = True
    return result


def current(meta, head, now=None):
    """The run's re-verify state for `head`, or None when it has none for that
    commit or the one it has went quiet (see the *_STALE_SECONDS above)."""
    state = meta.get(KEY) if isinstance(meta, dict) else None
    if not isinstance(state, dict) or state.get("head") != head:
        return None
    limit = {"requested": REQUEST_STALE_SECONDS, "running": RUNNING_STALE_SECONDS,
             "fixing": RUNNING_STALE_SECONDS}.get(state.get("state"))
    if limit is not None:
        age = _age_seconds(state.get("updatedAt"), now)
        if age is None or age > limit:
            return None
    return state


def state(name, head, **fields):
    """One `shipReverify` record."""
    record = {"state": name, "head": head, "updatedAt": now_stamp()}
    record.update({key: value for key, value in fields.items() if value is not None})
    return record


def reverify_prompt(run_id, run_dir, head, *, asked):
    """What the session is sent to re-verify. `asked` names who asked."""
    why = ("The user pressed Re-verify" if asked
           else "The branch moved to %s after local Ship review was published" % head[:7])
    return (
        "[Orc] Ship review re-verify (%s): %s, so its build proof is stale. Without asking, run "
        "`orc-delivery-authority reverify --run-dir %s`. It reruns the recorded checks at %s and "
        "publishes Ship review again; it never merges main. If it reports a failing check or "
        "uncommitted files, say which in one line and stop: the Ship card offers Fix it. Do not "
        "deliver anything." % (run_id, why, shlex.quote(run_dir), head[:7]))


def fix_prompt(run_id, run_dir, record):
    """What Fix it sends the session for a failed re-verify."""
    check = record.get("check") if isinstance(record.get("check"), dict) else None
    head = str(record.get("head") or "")[:7]
    if check:
        problem = "check %s (`orc-check` id %s) failed at %s: %s" % (
            check.get("label"), check.get("id"), head, record.get("detail") or "see its log")
        mark = (" If it fails on the base commit too, mark it with "
                "`orc-check fail %s --on-main --detail \"...\"` instead of fixing it." % check.get("id"))
    else:
        problem = "re-verify could not run at %s: %s" % (head, record.get("detail") or "unknown error")
        mark = ""
    return (
        "[Orc] Ship review Fix it (%s): %s. Fix it and commit.%s Then run "
        "`orc-delivery-authority reverify --run-dir %s` to publish Ship review again. "
        "Do not deliver anything." % (run_id, problem, mark, shlex.quote(run_dir)))


def card(meta, stale_review, now=None):
    """The Ship card's actions for a stale review: Re-verifying while it runs,
    Re-verify and Fix it after a failure, Re-verify on its own otherwise."""
    head = stale_review["head"]
    short = head[:7]
    record = meta[KEY] if stale_review.get("reviewing") else current(meta, head, now)
    name = record.get("state") if record else None
    if name in ("requested", "running"):
        if name == "running" and isinstance(record.get("total"), int) and record["total"]:
            progress = " · %d of %d checks" % (record.get("done") or 0, record["total"])
        elif name == "running":
            progress = ""
        else:
            progress = " · waiting for the session"
        return [{"label": "Re-verifying…", "disabled": True,
                 "disabledReason": "Re-verifying at %s after the branch moved%s" % (short, progress)}]
    if name == "fixing":
        check = record.get("check") if isinstance(record.get("check"), dict) else None
        what = check.get("label") if check else "The failure"
        return [{"label": "Fixing\u2026", "disabled": True,
                 "disabledReason": "%s is being fixed in the session; Orc re-verifies "
                                   "once it commits" % what}]
    reverify = {"label": "Re-verify", "endpoint": "ship-reverify", "method": "POST",
                "action": "reverify", "pendingLabel": "Re-verifying…", "secondary": True}
    if name == "failed":
        check = record.get("check") if isinstance(record.get("check"), dict) else None
        detail = record.get("detail") or ""
        note = ("%s failed at %s%s" % (check.get("label") or check.get("id"), short,
                                       ": " + detail if detail else "")
                if check else "Re-verify stopped at %s%s" % (short, ": " + detail if detail else ""))
        fix = {"label": "Fix it", "endpoint": "ship-reverify-fix", "method": "POST",
               "action": "reverify-fix", "pendingLabel": "Sent to the session"}
        return [reverify, fix, {"notice": note}]
    reverify.pop("secondary")
    reverify["note"] = ("The Amp thread or remote branch changed. Review the latest result before shipping."
                        if stale_review.get("ampChanged") else "The branch moved to %s after Ship review was published." % short)
    return [reverify]


def passed_note(run_dir, meta):
    """The line the Ship buttons carry once a re-verify brought them back, for
    as long as the review it published is the current one."""
    record = meta.get(KEY) if isinstance(meta, dict) else None
    if not isinstance(record, dict) or record.get("state") != "passed":
        return None
    proven = _published(run_dir)
    if proven is None or record.get("head") != proven.get("head"):
        return None
    total = record.get("total")
    counted = ": %d check%s passed" % (total, "" if total == 1 else "s") if isinstance(total, int) else ""
    return "Re-verified at %s%s." % (record["head"][:7], counted)
