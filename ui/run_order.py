"""The order runs should land in, read from the `blocked-by` links between them.

`orc-start-run --after` and Run Control both save that link. Nothing here
blocks a run: Chat, the plan page and every Ship offer warn when a press would
put a run ahead of one it should follow, and the run that opened them hears
the same.
"""
from __future__ import annotations

LINK = "blocked-by"
LANDED = ("shipped", "answered", "reviewed")
SAYS = {
    "planning": "is still being planned", "plan-ready": "has a plan but no build yet",
    "building": "is still being built", "at-ship": "is waiting at Ship",
    "reviewing": "is still being reviewed", "build-failed": "has a build that failed",
    "merge-stopped": "has a merge that stopped",
    "failed": "failed", "cancelled": "was cancelled", "pr-open": "has a PR that has not merged",
    "pr-closed": "had its PR closed",
}


def blockers(links):
    """The runs each run should follow, by run, oldest link first."""
    found = {}
    for link in links or ():
        if isinstance(link, dict) and link.get("type") == LINK:
            found.setdefault(link.get("sourceRunId"), []).append(link.get("targetRunId"))
    return found


def standing(meta, stage):
    """`stage` (opened_runs.progress), or what a finished run's PR still needs.
    An open PR has shipped as far as its own run goes, but nothing that
    follows it has its code yet."""
    if stage == "shipped" and meta.get("status") == "complete" and meta.get("prUrl"):
        state = meta.get("prState")
        if state != "merged":
            return "pr-closed" if state == "closed" else "pr-open"
    return stage


def ahead(run_ids, by_run, look):
    """What has still to land before a run that goes by any of `run_ids`: its
    own ID, and its plan's. `look` gives a run's (title, stage), or None for a
    run that is gone, which no longer holds anything up."""
    waiting, seen = [], set(run_ids)
    for run_id in run_ids:
        for target in by_run.get(run_id, ()):
            if target in seen:
                continue
            seen.add(target)
            found = look(target)
            if found and found[1] not in LANDED:
                waiting.append({"runId": target, "title": found[0], "says": SAYS.get(found[1], "has not finished")})
    return waiting


def sentence(waiting):
    names = ["“%s”, which %s" % (row["title"], row["says"]) for row in waiting]
    return "should go after " + ", and after ".join(names)
