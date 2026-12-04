"""A run that waits for other runs to merge, and how Orc decides it is over.

`orc-escalate --until-merged <run>` records `meta.waitFor` in place of an
escalation: the run is not waiting on the user, so it keeps status=running
and the card and Chat say what it waits for. orc-ui's watch tick checks the
runs it names (no agent turn), resumes the run with a prompt once enough of
them have merged, and escalates it instead when that can no longer happen.

    {"reason": str, "need": "any" | "all", "since": iso,
     "runs": [{"runId": str, "title": str}, ...]}
"""

from __future__ import annotations

KEY = "waitFor"
NEEDS = ("any", "all")
MAX_RUNS = 8

LANDED = "landed"
ENDED = "ended"
PENDING = "pending"

RELEASE = "release"
STUCK = "stuck"
WAIT = "wait"


def active(meta):
    """The run's wait record when it is waiting, else None."""
    wait = (meta or {}).get(KEY)
    if (isinstance(wait, dict) and isinstance(wait.get("runs"), list) and wait["runs"]
            and (meta or {}).get("status") == "running"):
        return wait
    return None


def record(reason, runs, need, now):
    return {"reason": reason, "need": need if need in NEEDS else "any", "since": now,
            "runs": [{"runId": run["runId"], "title": run.get("title") or run["runId"]}
                     for run in runs]}


def outcome(target_meta):
    """Where one awaited run stands. Only a merge into main lands it; a run
    that is gone, cancelled, merged into another branch, done with no diff,
    an answered question or a closed PR never will."""
    if not isinstance(target_meta, dict):
        return ENDED
    status = target_meta.get("status")
    if status == "merged":
        return LANDED
    if status in ("cancelled", "merged-to-parent"):
        return ENDED
    if (target_meta.get("noDiffCompletion") or target_meta.get("outcome") == "question"
            or (status == "complete" and target_meta.get("prState") == "closed")):
        # Nothing left to merge: done with no diff, an answered question, or a closed PR.
        return ENDED
    return PENDING


def verdict(wait, outcomes):
    """RELEASE when enough runs landed, STUCK when that can no longer happen,
    else WAIT. `outcomes` maps each awaited run id to `outcome()`."""
    states = [outcomes.get(run["runId"], ENDED) for run in wait["runs"]]
    if wait.get("need") == "all":
        if ENDED in states:
            return STUCK
        return RELEASE if all(state == LANDED for state in states) else WAIT
    if LANDED in states:
        return RELEASE
    return STUCK if all(state == ENDED for state in states) else WAIT


def titles(runs):
    names = ['"%s"' % run.get("title", run["runId"]) for run in runs]
    if len(names) < 3:
        return " and ".join(names)
    return ", ".join(names[:-1]) + " and " + names[-1]


def release_prompt(wait, outcomes):
    landed = [run for run in wait["runs"] if outcomes.get(run["runId"]) == LANDED]
    return ("Orc: %s merged into main, which this run was waiting for (%s). "
            "Bring your checkout up to date with main and continue the work."
            % (titles(landed), wait.get("reason") or "no reason given"))


def continue_prompt(wait):
    return ("Orc: the user asked you to continue now instead of waiting for %s to merge "
            "(%s). Check where things stand and carry on as best you can."
            % (titles(wait["runs"]), wait.get("reason") or "no reason given"))


def unresumed_reason(wait, outcomes):
    landed = [run for run in wait["runs"] if outcomes.get(run["runId"]) == LANDED]
    return ("%s merged, which this run was waiting for, but Orc could not resume it. "
            "Reply to continue." % titles(landed or wait["runs"]))


def stuck_reason(wait, outcomes):
    ended = [run for run in wait["runs"] if outcomes.get(run["runId"]) == ENDED]
    return ("%s ended without merging into main, so the wait for it is over. Reply to "
            "say how to continue." % titles(ended))
