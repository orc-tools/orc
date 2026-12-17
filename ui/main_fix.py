"""One fix run for the tests that fail on Orc's own main.

A run that finds a test failing on main too records it as a fails-on-main row
(`orc-check fail <id> --on-main`). Before this, every run that selected the
broken test showed its own card, and nothing fixed main until someone pressed
Fix it. Now serve.py's watch loop calls `sweep` about once a minute for the
live runs in Orc's source checkout:

1. It reruns the failing test files a row's log names on current main, once
   for every new row at the same time (`merge_checks.recheck`).
2. A row whose tests now pass is marked as passing on main, as Fix it's own
   recheck does.
3. Tests still red join the open shared fix run that already has one of them
   or was started for the same main commit, or start one: a change run that
   stops at Ship for the user, or settles as "Nothing to fix" when the tests
   already pass. Each affected row notes that run, so its card shows it being
   fixed and clears when it merges.

The `fixRedMain` setting (on unless `ui.fixRedMain` is false) turns all of
this off. `backfill` rechecks every run's rows once, starts nothing, and
turns the failures older Orc saved for an OVER BUDGET command that ran nothing
into skips. State lives in `main-fixes.json` in Orc's config folder: the
shared fix runs, the rows already looked at and when to look again (so a row
left uncertain, or whose fix run did not start, is retried after a while
rather than every minute or never) and whether the backfill ran.
"""
from __future__ import annotations

import json
import os
import time
from datetime import datetime, timezone

import merge_checks
import run_checks
from keychain_secrets import _locked, _write_json

STATE_FILE = "main-fixes.json"
LOCK_FILE = ".main-fixes.lock"
SETTING = "fixRedMain"
FIX_RUNS_KEPT = 50
SEEN_KEPT = 500
RECHECK_SECONDS = 600
RETRY_SECONDS = 1800
BACKFILL_TRIES = 3
SOURCE = "main-fix"


def enabled(config):
    ui = config.get("ui") if isinstance(config, dict) else None
    return not (isinstance(ui, dict) and ui.get(SETTING) is False)


def _now():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def load(config_dir):
    try:
        with open(os.path.join(config_dir, STATE_FILE)) as handle:
            state = json.load(handle)
    except (OSError, ValueError):
        state = {}
    if not isinstance(state, dict):
        state = {}
    fixes = state.get("fixes") if isinstance(state.get("fixes"), list) else []
    seen = state.get("seen") if isinstance(state.get("seen"), dict) else {}
    retry = state.get("backfillRetryAt")
    tries = state.get("backfillTries")
    return {"fixes": [fix for fix in fixes if isinstance(fix, dict) and isinstance(fix.get("runId"), str)],
            "seen": seen, "backfilled": state.get("backfilled") is True,
            "backfillRetryAt": retry if isinstance(retry, (int, float)) else 0,
            "backfillTries": tries if isinstance(tries, int) else 0}


def _save(config_dir, state):
    state["fixes"] = state["fixes"][-FIX_RUNS_KEPT:]
    state["seen"] = dict(list(state["seen"].items())[-SEEN_KEPT:])
    _write_json(os.path.join(config_dir, STATE_FILE), state)


def _seen_key(run_id, check_id):
    return "%s/%s" % (run_id, check_id)


def _waiting(seen, key, item):
    """Whether a row was looked at in this same report and its retry is not
    due yet. A row handed over or cleared leaves the pending rows by itself."""
    mark = seen.get(key)
    return (isinstance(mark, dict) and mark.get("updatedAt") == item.get("updatedAt")
            and isinstance(mark.get("retryAt"), (int, float)) and mark["retryAt"] > time.time())


def prompt(head, tests, run_ids):
    """What a shared fix run is asked to do."""
    listed = "\n".join("- `%s`" % test for test in sorted(tests))
    command = "bin/test " + " ".join(sorted(tests))
    return (
        "Fix the tests that fail on Orc's main at %s:\n\n%s\n\n"
        "Orc started this run by itself: %s recorded %s failing on main too, and a rerun on main "
        "failed again. Other runs that hit the same failure while you work are noted on this run, "
        "and Orc sends you any further test it finds red on main.\n\n"
        "First run `%s` in your worktree, which starts at main. If every test passes there, main is already fixed: "
        "publish a short answer that starts \"Nothing to fix:\" with `orc-publish-question` and stop, "
        "with no branch. Otherwise fix the cause on a branch, prove the tests pass, and stop at Ship "
        "for the user: never merge by yourself."
        % (head[:10], listed, ", ".join(sorted(run_ids)),
           "this" if len(tests) == 1 else "these", command))


def joined_note(head, tests):
    listed = ", ".join("`%s`" % test for test in sorted(tests))
    return ("Orc found more tests red on main at %s: %s. Fix them in this run too, "
            "and run them with the others before Ship." % (head[:10], listed))


def _pending(runs, seen, fix_ids):
    """New fails-on-main rows with a test log, per run, skipping the shared
    fix runs' own rows and rows waiting for their retry."""
    found = {}
    for run_id, run_dir in runs:
        if run_id in fix_ids:
            continue
        rows = {key: value for key, value in merge_checks.inherited(run_dir).items()
                if seen is None or not _waiting(seen, _seen_key(run_id, key), value[0])}
        if rows:
            found[run_id] = (run_dir, rows)
    return found


def _files(pending):
    return set().union(*(paths for _, rows in pending.values() for _, paths in rows.values()))


def _recheck(repo, files, recheck):
    """Python and JavaScript tests run apart, as the merge checks run them,
    so one red layer cannot hide the other's result. Returns (main's commit,
    files still failing, files with a sure result), or None when no layer
    gave one."""
    head, failing, known = None, set(), set()
    for layer in ({path for path in files if path.endswith(".py")},
                  {path for path in files if not path.endswith(".py")}):
        found = recheck(repo, layer, RECHECK_SECONDS) if layer else None
        if found is None or head not in (None, found[0]):
            continue
        head = found[0]
        failing |= found[1]
        known |= found[2]
    return (head, failing, known) if head else None


def _split(pending, failing, known):
    """Per run: the rows whose tests all pass now, and the rows still red
    ({id: (row, its failing tests)}). A row with a test of uncertain result is
    neither."""
    passed, red = {}, {}
    for run_id, (run_dir, rows) in pending.items():
        clear = [item for item, paths in rows.values() if paths <= known and not paths & failing]
        if clear:
            passed[run_id] = (run_dir, clear)
        still = {key: (item, paths & failing) for key, (item, paths) in rows.items() if paths & failing}
        if still:
            red[run_id] = (run_dir, still)
    return passed, red


def _clear(passed, head):
    return {run_id: sorted(ids) for run_id, (run_dir, items) in passed.items()
            if (ids := run_checks.resolved_on_main(run_dir, items, head))}


def _open_fix(fixes, head, tests, run_state):
    for fix in reversed(fixes):
        if run_state(fix["runId"]) == "working" and (fix.get("head") == head or tests & set(fix.get("tests") or ())):
            return fix
    return None


def sweep(config_dir, repo, runs, *, start, notify, run_state, recheck=merge_checks.recheck):
    """Recheck the new fails-on-main rows of `runs` ([(run id, run dir)]) on
    main and hand the tests still red to one shared fix run. `start(prompt)`
    starts a run and returns its id or None, `notify(run_id, text)` tells a
    running fix run about more tests, and `run_state(run_id)` is "working"
    while a fix run may still land. Returns what happened."""
    state = load(config_dir)
    pending = _pending(runs, state["seen"], {fix["runId"] for fix in state["fixes"]})
    if not pending:
        return {"status": "nothing"}
    # Before the recheck, so a row is retried later, not every minute, when
    # it stays uncertain, its fix run does not start or this pass fails.
    with _locked(config_dir, LOCK_FILE):
        state = load(config_dir)
        retry_at = int(time.time()) + RETRY_SECONDS
        for run_id, (_, rows) in pending.items():
            for key, (item, _) in rows.items():
                state["seen"].pop(_seen_key(run_id, key), None)
                state["seen"][_seen_key(run_id, key)] = {"updatedAt": item.get("updatedAt"), "retryAt": retry_at}
        _save(config_dir, state)
    found = _recheck(repo, _files(pending), recheck)
    if found is None:
        return {"status": "uncertain"}
    head, failing, known = found
    passed, red = _split(pending, failing, known)
    cleared = _clear(passed, head)
    if not red:
        return {"status": "passed", "head": head, "cleared": cleared}
    tests = set().union(*(paths for _, rows in red.values() for _, paths in rows.values()))
    with _locked(config_dir, LOCK_FILE):
        state = load(config_dir)
        fix = _open_fix(state["fixes"], head, tests, run_state)
        started = fix is None
        added = tests if started else tests - set(fix.get("tests") or ())
        if started:
            fix_id = start(prompt(head, tests, red))
            if not fix_id:
                return {"status": "not-started", "head": head, "cleared": cleared}
            fix = {"runId": fix_id, "head": head, "tests": [], "runs": [], "startedAt": _now()}
            state["fixes"].append(fix)
        fix["tests"] = sorted(set(fix["tests"]) | tests)
        fix["runs"] = sorted(set(fix["runs"]) | set(red))
        _save(config_dir, state)
    for run_dir, rows in red.values():
        run_checks.note_fix_run(run_dir, list(rows), fix["runId"],
                                on_main={key: item.get("updatedAt") for key, (item, _) in rows.items()})
    if not started and added:
        notify(fix["runId"], joined_note(head, added))
    return {"status": "started" if started else "joined", "runId": fix["runId"], "head": head,
            "tests": sorted(tests), "cleared": cleared}


def backfill(config_dir, repo, runs, *, recheck=merge_checks.recheck):
    """Once: clear the fails-on-main rows every run already holds whose tests
    pass on main now, and settle old OVER BUDGET failures. Starts no run and
    marks nothing as looked at, so a live run's row still red is picked up by
    the next `sweep`. An uncertain recheck is tried again after a while, up
    to BACKFILL_TRIES times in all, since the rows it covers are not live.
    Returns what it changed, or None when it has run or is not due."""
    with _locked(config_dir, LOCK_FILE):
        state = load(config_dir)
        if state["backfilled"] or state["backfillRetryAt"] > time.time():
            return None
        state["backfillRetryAt"] = int(time.time()) + RETRY_SECONDS
        state["backfillTries"] += 1
        tries = state["backfillTries"]
        _save(config_dir, state)
    settled = {run_id: ids for run_id, run_dir in runs if (ids := run_checks.settle_over_budget(run_dir))}
    pending = _pending(runs, None, set())
    found = _recheck(repo, _files(pending), recheck) if pending else None
    if found is not None or not pending or tries >= BACKFILL_TRIES:
        with _locked(config_dir, LOCK_FILE):
            state = load(config_dir)
            state["backfilled"] = True
            _save(config_dir, state)
    if found is None:
        return {"status": "nothing" if not pending else "uncertain", "settled": settled, "cleared": {}}
    head, failing, known = found
    passed, _ = _split(pending, failing, known)
    return {"status": "done", "head": head, "settled": settled, "cleared": _clear(passed, head)}
