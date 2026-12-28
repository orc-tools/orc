"""The tests that fail on Orc's own main, and the one run Fix it starts for them.

A run that finds a test failing on main too records it as a fails-on-main row
(`orc-check fail <id> --on-main`). serve.py's watch loop calls `sweep` about
once a minute for the runs in Orc's source checkout:

1. It reruns the failing test files a row's log names on current main, once
   for every new row at the same time (`merge_checks.recheck`), and again
   after main has moved while a row is still red.
2. A row whose tests now pass is marked as passing on main.
3. A row whose tests an open fix run already has notes that run, so its card
   shows it being fixed and clears when it merges.
4. The other red rows are remembered, with their tests.

`sweep` starts no run and messages none. The user does, with Fix it on the
card of any run that hit one of those tests (`fix`): everything red goes to
the open fix run that already has one of the tests or was started for the same
main commit, or to one new change run. That run stops at Ship for the user, or
settles as "Nothing to fix" when the tests already pass. Each affected row
notes it, so the other cards show it being fixed too, and cancelling it leaves
them offering Fix it again. `offer` says what the button would do.

`backfill` rechecks every run's rows once and turns the failures older Orc
saved for an OVER BUDGET command that ran nothing into skips. State lives in
`main-fixes.json` in Orc's config folder: the shared fix runs, the rows
already looked at (with when to look again and, while red, their tests and
main's commit) and whether the backfill ran.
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
FIX_RUNS_KEPT = 50
SEEN_KEPT = 500
RECHECK_SECONDS = 600
RETRY_SECONDS = 1800
RED_RETRY_SECONDS = 600
BACKFILL_TRIES = 3
SOURCE = "main-fix"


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
            "seen": {key: mark for key, mark in seen.items() if isinstance(mark, dict)},
            "backfilled": state.get("backfilled") is True,
            "backfillRetryAt": retry if isinstance(retry, (int, float)) else 0,
            "backfillTries": tries if isinstance(tries, int) else 0}


def _save(config_dir, state):
    state["fixes"] = state["fixes"][-FIX_RUNS_KEPT:]
    state["seen"] = dict(list(state["seen"].items())[-SEEN_KEPT:])
    _write_json(os.path.join(config_dir, STATE_FILE), state)


def _seen_key(run_id, check_id):
    return "%s/%s" % (run_id, check_id)


def _waiting(mark, item, head):
    """Whether a row was looked at in this same report and is not due again.
    One that was red is due only once main has moved past that commit."""
    if not mark or mark.get("updatedAt") != item.get("updatedAt"):
        return False
    retry_at = mark.get("retryAt")
    return (isinstance(retry_at, (int, float)) and retry_at > time.time()
            or bool(mark.get("tests")) and mark.get("head") == head)


def prompt(head, tests, run_ids):
    """What a shared fix run is asked to do."""
    listed = "\n".join("- `%s`" % test for test in sorted(tests))
    command = "bin/test " + " ".join(sorted(tests))
    return (
        "Fix the tests that fail on Orc's main%s:\n\n%s\n\n"
        "The user pressed Fix it for everything red on main. %s recorded %s failing on main too. "
        "Other runs that hit the same failure while you work are noted on this run, "
        "and the user can send you any further test found red on main.\n\n"
        "First run `%s` in your worktree, which starts at main. If every test passes there, main is already fixed: "
        "publish a short answer that starts \"Nothing to fix:\" with `orc-publish-question` and stop, "
        "with no branch. Otherwise fix the cause on a branch, prove the tests pass, and stop at Ship "
        "for the user: never merge by yourself."
        % (" at " + head[:10] if head else "", listed, ", ".join(sorted(run_ids)),
           "this" if len(tests) == 1 else "these", command))


def joined_note(tests):
    listed = ", ".join("`%s`" % test for test in sorted(tests))
    return ("The user pressed Fix it for more tests red on Orc's main: %s. Fix them in this run too, "
            "and run them with the others before Ship." % listed)


def _pending(runs, fix_ids, run_state=None):
    """The fails-on-main rows with a test log that no fix run stands for, per
    run: {run id: (run dir, {check id: (row, its test files)})}. Skips the
    shared fix runs' own rows."""
    found = {}
    for run_id, run_dir in runs:
        rows = {} if run_id in fix_ids else merge_checks.inherited(run_dir, standing=run_state)
        rows = {key: row for key, row in rows.items() if not run_checks.decision(row[0])}
        if rows:
            found[run_id] = (run_dir, rows)
    return found


def _files(rows):
    return set().union(*(paths for _, items in rows.values() for _, paths in items.values()))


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


def _clear(pending, failing, known, head):
    """Clear the rows whose tests all pass now. A row with a test of uncertain
    result stays."""
    cleared = {}
    for run_id, (run_dir, rows) in pending.items():
        passed = [item for item, paths in rows.values() if paths <= known and not paths & failing]
        ids = run_checks.resolved_on_main(run_dir, passed, head) if passed else ()
        if ids:
            cleared[run_id] = sorted(ids)
    return cleared


def _open_fix(state, run_state, fits):
    """The newest shared fix run that `fits` and may still land, or None."""
    return next((fix for fix in reversed(state["fixes"])
                 if fits(fix, set(fix.get("tests") or ())) and run_state(fix["runId"]) == "working"), None)


def _note(rows, fix_id):
    """Note `fix_id` on each of these rows. Returns the runs it is now on."""
    return {run_id for run_id, (run_dir, items) in rows.items()
            if run_checks.note_fix_run(run_dir, list(items), fix_id,
                                       on_main={key: item.get("updatedAt") for key, (item, _) in items.items()})}


def _red(state, folder):
    """Each row last seen red on main: (its key, run id, run dir, the check
    while that is unchanged since or None, its red tests)."""
    for key, mark in list(state["seen"].items()):
        if not mark.get("tests"):
            continue
        run_id, _, check_id = key.partition("/")
        run_dir = folder(run_id)
        item = next((row for row in (run_checks.checks(run_dir) if run_dir else ())
                     if row["id"] == check_id and row["status"] == "fail" and row.get("onMain") is True
                     and not run_checks.decision(row) and row.get("updatedAt") == mark.get("updatedAt")), None)
        yield key, run_id, run_dir, item, set(mark["tests"])


def red_runs(config_dir):
    """The runs with a row last seen red on main, which `sweep` keeps
    rechecking once they have finished."""
    return {key.partition("/")[0] for key, mark in load(config_dir)["seen"].items() if mark.get("tests")}


def sweep(config_dir, repo, runs, *, run_state, recheck=merge_checks.recheck):
    """Recheck on main the fails-on-main rows of `runs` ([(run id, run dir)])
    that are new or due again: clear the ones that pass, note the open fix run
    on the ones it already has, and remember the rest as red for Fix it.
    `run_state(run_id)` is "working" while a fix run may still land. Returns
    what happened."""
    with _locked(config_dir, LOCK_FILE):
        state = load(config_dir)
        seen = state["seen"]
        # A row still being fixed stays, to be offered again if that run is cancelled.
        gone = [key for key, _, _, item, _ in _red(state, dict(runs).get)
                if item is None or any(run_state(fix) in ("merged", "answered") for fix in run_checks.fix_runs(item))]
        for key in gone:
            del seen[key]
        head = merge_checks.main_head(repo) if any(mark.get("tests") for mark in seen.values()) else None
        pending = {}
        for run_id, (run_dir, rows) in _pending(runs, {fix["runId"] for fix in state["fixes"]}, run_state).items():
            due = {check_id: row for check_id, row in rows.items()
                   if not _waiting(seen.get(_seen_key(run_id, check_id)), row[0], head)}
            if due:
                pending[run_id] = (run_dir, due)
        # Before the recheck, so a row is retried later, not every minute, when
        # it stays uncertain or this pass fails.
        retry_at = int(time.time()) + RETRY_SECONDS
        for run_id, (_, rows) in pending.items():
            for check_id, (item, _) in rows.items():
                key = _seen_key(run_id, check_id)
                same = seen[key] if key in seen and seen[key].get("updatedAt") == item.get("updatedAt") else {}
                seen[key] = {**same, "updatedAt": item.get("updatedAt"), "retryAt": retry_at}
        if pending or gone:
            _save(config_dir, state)
    if not pending:
        return {"status": "nothing"}
    found = _recheck(repo, _files(pending), recheck)
    if found is None:
        return {"status": "uncertain"}
    head, failing, known = found
    cleared = _clear(pending, failing, known, head)
    red, noted = set(), set()
    with _locked(config_dir, LOCK_FILE):
        state = load(config_dir)
        for run_id, (run_dir, rows) in pending.items():
            for check_id, (item, paths) in rows.items():
                key, tests = _seen_key(run_id, check_id), paths & failing
                state["seen"].pop(key, None)
                state["seen"][key] = {"updatedAt": item.get("updatedAt"), "retryAt": retry_at}
                if not tests:
                    continue
                red |= tests
                state["seen"][key].update(tests=sorted(tests), head=head, retryAt=int(time.time()) + RED_RETRY_SECONDS)
                run = _open_fix(state, run_state, lambda _, has, tests=tests: tests <= has)
                if run:
                    noted |= _note({run_id: (run_dir, {check_id: (item, tests)})}, run["runId"])
        _save(config_dir, state)
    return {"status": "red" if red else "passed", "head": head, "tests": sorted(red),
            "cleared": cleared, "noted": sorted(noted)}


def _to_fix(state, folder, run_id, live, run_state):
    """Every row red on main that no fix run stands for, as `_pending` lists
    them, with `run_id`'s own while it is `live`: `sweep` may not have reached
    those yet. Returns (the rows, their tests, the open fix run they fit)."""
    rows = {}
    for _, name, run_dir, item, tests in _red(state, folder):
        if item and not any(run_state(fix) for fix in run_checks.fix_runs(item)):
            rows.setdefault(name, (run_dir, {}))[1][item["id"]] = (item, tests)
    if live:
        fix_ids = {fix["runId"] for fix in state["fixes"]}
        for name, (run_dir, own) in _pending([(run_id, folder(run_id))], fix_ids, run_state).items():
            rows[name] = (run_dir, {**own, **rows.get(name, (run_dir, {}))[1]})
    tests, head = _files(rows), _head(state)
    return rows, tests, _open_fix(state, run_state, lambda fix, has: bool(tests & has) or (
        head is not None and fix.get("head") == head))


def _head(state):
    """Main's commit when a row was last seen red there."""
    return next((mark.get("head") for mark in reversed(state["seen"].values()) if mark.get("tests")), None)


def offer(config_dir, folder, run_id, *, live, run_state):
    """What Fix it does for `run_id`'s own fails-on-main rows: {"checks": the
    rows it covers, "tests": how many tests are red on main in all, "runId":
    the open fix run they would join, or None}. None when it covers no row."""
    rows, tests, run = _to_fix(load(config_dir), folder, run_id, live, run_state)
    if run_id not in rows:
        return None
    return {"checks": sorted(rows[run_id][1]), "tests": len(tests), "runId": run["runId"] if run else None}


def fix(config_dir, folder, run_id, *, live, start, notify, run_state):
    """Fix it on `run_id`'s card: hand every test red on main to one run.
    `start(prompt)` starts a run and returns (its id, None) or (None, why it
    could not), and `notify(run_id, text)` tells an open one about more tests
    and returns why it could not. The lock covers the start, so a second press
    joins the first one's run. Returns what happened."""
    with _locked(config_dir, LOCK_FILE):
        state = load(config_dir)
        rows, tests, run = _to_fix(state, folder, run_id, live, run_state)
        if run_id not in rows:
            return {"status": "nothing", "runs": []}
        added = tests - set(run.get("tests") or ()) if run else tests
        started = run is None
        if started:
            fix_id, error = start(prompt(_head(state), tests, rows))
            run = {"runId": fix_id, "head": _head(state), "startedAt": _now()}
            state["fixes"].append(run)
        else:
            error = notify(run["runId"], joined_note(added)) if added else None
        if error:
            return {"status": "refused", "error": error, "runs": []}
        run["tests"] = sorted(set(run.get("tests") or ()) | tests)
        run["runs"] = sorted(set(run.get("runs") or ()) | set(rows))
        _save(config_dir, state)
        return {"status": "started" if started else "joined", "runId": run["runId"], "tests": sorted(added),
                "runs": sorted(_note(rows, run["runId"]))}


def backfill(config_dir, repo, runs, *, recheck=merge_checks.recheck):
    """Once: clear the fails-on-main rows every run already holds whose tests
    pass on main now, and settle old OVER BUDGET failures. Marks nothing as
    looked at, so a live run's row still red is picked up by the next `sweep`.
    An uncertain recheck is tried again after a while, up to BACKFILL_TRIES
    times in all, since the rows it covers are not live. Returns what it
    changed, or None when it has run or is not due."""
    with _locked(config_dir, LOCK_FILE):
        state = load(config_dir)
        if state["backfilled"] or state["backfillRetryAt"] > time.time():
            return None
        state["backfillRetryAt"] = int(time.time()) + RETRY_SECONDS
        state["backfillTries"] += 1
        tries = state["backfillTries"]
        _save(config_dir, state)
    settled = {run_id: ids for run_id, run_dir in runs if (ids := run_checks.settle_over_budget(run_dir))}
    pending = _pending(runs, set())
    found = _recheck(repo, _files(pending), recheck) if pending else None
    if found is not None or not pending or tries >= BACKFILL_TRIES:
        with _locked(config_dir, LOCK_FILE):
            state = load(config_dir)
            state["backfilled"] = True
            _save(config_dir, state)
    if found is None:
        return {"status": "nothing" if not pending else "uncertain", "settled": settled, "cleared": {}}
    head, failing, known = found
    return {"status": "done", "head": head, "settled": settled, "cleared": _clear(pending, failing, known, head)}
