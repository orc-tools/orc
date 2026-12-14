"""Runs another run opened for you (`orc-start-run`).

A run you ask to start other work opens it as a run of its own, nested under
it, as the composer would: a plan run (which also answers a plain question),
a build run, or a review of a pull request. Each child carries
`openedByRun` in its meta. This module says where each child has got to, and
keeps `<config_dir>/opened-run-notes.json`: the notes already sent to the
opener, so a restart never sends one twice. The server delivers the notes
into the opener's Chat. The opener never presses Start work or Ship for you.
"""
from __future__ import annotations

import contextlib
import fcntl
import json
import os
import tempfile

import run_relationships

STORE_NAME = "opened-run-notes.json"
META_KEY = "openedByRun"
KINDS = ("plan", "build", "review")
SHIPPED_STATUSES = ("merged", "merged-to-parent", "complete")
SHIP_PHASES = ("ship", "ship-review")
MAX_ENTRIES = 2000


def opened_by(meta):
    """The run that opened this one, or None."""
    opener = meta.get(META_KEY) if isinstance(meta, dict) else None
    return opener if run_relationships.valid_run_id(opener) else None


def builds_by_plan(rows):
    """Index Start work launches once, preserving each plan's build order."""
    builds = {}
    for row in rows or ():
        if (isinstance(row, dict) and isinstance(row.get("sourceRunId"), str)
                and row.get("mode") != "orc-plan-session" and row.get("state") == "launched"
                and run_relationships.valid_run_id(row.get("childRunId"))):
            builds.setdefault(row["sourceRunId"], {})[row["childRunId"]] = None
    return builds


def _build_state(run_id, meta):
    status = meta.get("status")
    return {"runId": run_id, "title": meta.get("title") or run_id,
            "phase": meta.get("phase"), "status": status,
            "atShip": meta.get("phase") in SHIP_PHASES and status in ("awaiting-gate", "escalated"),
            "shipped": status in SHIPPED_STATUSES}


def kind_of(meta):
    if meta.get("route") == "planning-session":
        return "plan"
    if meta.get("route") == "local-review":
        return "review"
    return "build"


def progress(run_id, meta, launches, meta_of):
    """Where one opened run has got to. `stage` is one of planning,
    plan-ready, building, at-ship, shipped, reviewing, reviewed, answered or
    cancelled. A plan lists the builds its Start work launched."""
    kind = kind_of(meta)
    builds = []
    if kind == "plan":
        for build_id in launches.get(run_id, ()):
            build = meta_of(build_id) or {}
            if isinstance(build, dict) and build.get("status") != "cancelled":
                builds.append(_build_state(build_id, build))
    status = meta.get("status")
    planning = meta.get("planning") if isinstance(meta.get("planning"), dict) else {}
    if meta.get("outcome") == "question":
        stage = "answered"
    elif status == "cancelled" and not builds:
        stage = "cancelled"
    elif kind == "review":
        stage = "reviewed" if status in ("awaiting-gate", "complete") else "reviewing"
    elif kind == "build":
        own = _build_state(run_id, meta)
        stage = "shipped" if own["shipped"] else "at-ship" if own["atShip"] else "building"
    elif builds and all(build["shipped"] for build in builds):
        stage = "shipped"
    elif builds:
        stage = "building"
    elif planning.get("state") == "complete":
        stage = "plan-ready"
    else:
        stage = "planning"
    return {"runId": run_id, "kind": kind, "title": meta.get("title") or run_id,
            "stage": stage, "phase": meta.get("phase"), "status": status, "builds": builds}


def events(state):
    """The notes one opened run's progress calls for, as (key, text) pairs.
    Keys are stable, so a note goes out once however often this is read."""
    title, stage, kind = state["title"], state["stage"], state["kind"]
    if stage == "answered":
        return [("answered", '"%s" is answered; its answer is on run %s.'
                 % (title, state["runId"]))]
    if kind == "review":
        return [("reviewed", 'The review "%s" is done; read it on run %s.'
                 % (title, state["runId"]))] if stage == "reviewed" else []
    if kind == "build":
        found = []
        if stage in ("at-ship", "shipped"):
            found.append(("ship", 'Run %s ("%s") is ready for the user\'s Ship review; '
                                  "do not ship it yourself." % (state["runId"], title)))
        if stage == "shipped":
            found.append(("shipped", 'Run %s ("%s") shipped.' % (state["runId"], title)))
        return found
    found = []
    if stage not in ("planning", "cancelled"):
        found.append(("ready", 'The plan "%s" is ready. It waits for the user to read it '
                               "and press Start work; do not start it yourself." % title))
    for build in state["builds"]:
        found.append(("build:" + build["runId"],
                      'Work on the plan "%s" started as run %s.' % (title, build["runId"])))
        if build["shipped"]:
            found.append(("shipped:" + build["runId"],
                          'Run %s, building the plan "%s", shipped.' % (build["runId"], title)))
    return found


def store_path(config_dir):
    return os.path.join(config_dir, STORE_NAME)


def _load(config_dir):
    try:
        with open(store_path(config_dir), encoding="utf-8") as handle:
            data = json.load(handle)
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


@contextlib.contextmanager
def _locked(config_dir):
    os.makedirs(config_dir, exist_ok=True)
    with open(store_path(config_dir) + ".lock", "a+") as handle:
        fcntl.flock(handle.fileno(), fcntl.LOCK_EX)
        yield


def sent_by_run(config_dir):
    """One read for a notification sweep. Writers always reload under the lock."""
    return {run_id: {key for key in keys if isinstance(key, str)}
            for run_id, keys in _load(config_dir).items()
            if isinstance(keys, list)}


def sent(config_dir, run_id):
    return sent_by_run(config_dir).get(run_id, set())


def mark_sent(config_dir, run_id, keys):
    """Record notes as sent for `run_id`, atomically."""
    with _locked(config_dir):
        data = _load(config_dir)
        current = data.get(run_id) if isinstance(data.get(run_id), list) else []
        data[run_id] = current + [key for key in keys if key not in current]
        if len(data) > MAX_ENTRIES:
            for stale in list(data)[:len(data) - MAX_ENTRIES]:
                data.pop(stale, None)
        fd, tmp = tempfile.mkstemp(dir=config_dir, prefix=".opened-run-notes.")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as handle:
                json.dump(data, handle, indent=2, sort_keys=True)
            os.replace(tmp, store_path(config_dir))
        except BaseException:
            with contextlib.suppress(OSError):
                os.unlink(tmp)
            raise
