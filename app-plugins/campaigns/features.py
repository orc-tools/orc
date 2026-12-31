"""What a stored project works out from what it links: its deadline and
whether it is done, from its Linear projects, and what each repo has running.

Standard library only, like the store that imports it.
"""
from __future__ import annotations

from datetime import date
import os

FINISHED_STATES = ("completed", "canceled", "cancelled")
# Computed each time a record is read, never stored.
COMPUTED = ("deadline", "done")


def linear_projects(meta: dict) -> list[dict]:
    """The Linear projects a feature links. Records written before a feature
    could link several keep one under `linear`."""
    rows = meta.get("linearProjects")
    if isinstance(rows, list):
        return [row for row in rows if isinstance(row, dict)]
    single = meta.get("linear")
    return [single] if isinstance(single, dict) and single.get("projectId") else []


def finished(project: dict) -> bool:
    return bool(project.get("completedAt")) or str(project.get("state") or "").lower() in FINISHED_STATES


def day(value) -> str:
    """The YYYY-MM-DD at the start of a date or timestamp, or "" for anything else."""
    text = str(value or "")[:10]
    try:
        date.fromisoformat(text)
    except ValueError:
        return ""
    return text


def deadline(meta: dict) -> dict | None:
    """Linear decides the deadline of a linked feature: the latest target date
    of its projects, or none when Linear has none. Only a feature with no
    Linear project uses the date set by hand."""
    projects = linear_projects(meta)
    if projects:
        days = [found for found in (day(project.get("targetDate")) for project in projects) if found]
        return {"date": max(days), "source": "linear"} if days else None
    found = day(meta.get("dueDate"))
    return {"date": found, "source": "manual"} if found else None


def summary(projects: list[dict]) -> dict | None:
    """Several Linear projects read as one, for the brief and the drafts: the
    first project's identity with every project's issues."""
    if not projects:
        return None
    if len(projects) == 1:
        return projects[0]
    return {
        **projects[0],
        "projectName": ", ".join(project.get("projectName") or "" for project in projects),
        "issuesTotal": sum(project.get("issuesTotal") or 0 for project in projects),
        "issuesDone": sum(project.get("issuesDone") or 0 for project in projects),
        "issues": [issue for project in projects for issue in project.get("issues") or []],
    }


def settle(meta: dict, stamp: str) -> None:
    """Keep Done in step with Linear. A feature is done once every Linear
    project it links is finished, and comes back if Linear reopens one. Marking
    it done or bringing it back by hand holds until Linear's answer changes."""
    projects = linear_projects(meta)
    complete = bool(projects) and all(finished(project) for project in projects)
    if not complete:
        meta.pop("keptOpen", None)
        if meta.get("doneBy") == "linear":
            meta.pop("doneAt", None)
            meta.pop("doneBy", None)
    elif not meta.get("doneAt") and not meta.get("keptOpen"):
        meta["doneAt"] = stamp
        meta["doneBy"] = "linear"


def update_target(projects: list) -> str:
    """The Linear project a status update is posted to: the first one still
    open, since a finished project is no place for news of the work left."""
    ordered = sorted(projects or [], key=finished)
    return ordered[0]["projectId"] if ordered else ""


def mark(meta: dict, done: bool, stamp: str) -> None:
    """Mark done or bring back by hand."""
    if done:
        meta["doneAt"] = stamp
        meta["doneBy"] = "user"
        meta.pop("keptOpen", None)
    else:
        meta.pop("doneAt", None)
        meta.pop("doneBy", None)
        meta["keptOpen"] = True


def public(meta: dict) -> dict:
    """A stored record as every reader sees it."""
    projects = linear_projects(meta)
    return {**meta, "linearProjects": projects, "linear": summary(projects),
            "deadline": deadline(meta), "done": bool(meta.get("doneAt"))}


def stored(meta: dict, stamp: str) -> dict:
    """The record to write: computed fields dropped, Done settled."""
    record = {key: value for key, value in meta.items() if key not in COMPUTED}
    record["linearProjects"] = linear_projects(record)
    record["linear"] = summary(record["linearProjects"])
    settle(record, stamp)
    return record


def by_deadline(feature: dict):
    """Soonest deadline first, features with no date after, newest change first within a tie."""
    due = (feature.get("deadline") or {}).get("date")
    return (0, due) if due else (1, "")


def real(path) -> str:
    return os.path.realpath(os.path.expanduser(str(path))) if path else ""


def repos(rows: list[dict], runs: list[dict], hidden=()) -> list[dict]:
    """One row for each repo Orc works in, with what is moving there.

    `rows` are {path, name} in list order, `runs` are {repo, working, needsYou,
    at} for every run, and `hidden` are the paths taken off the switcher.
    """
    hidden_real, found = {real(path) for path in hidden}, []
    for row in rows:
        home = real(row["path"])
        here = [run for run in runs if run["repo"] == home]
        found.append({**row, "real": home, "hidden": home in hidden_real,
                      "working": sum(1 for run in here if run["working"]),
                      "needsYou": sum(1 for run in here if run["needsYou"]),
                      "lastRunAt": max((run["at"] for run in here), default="")})
    return found
