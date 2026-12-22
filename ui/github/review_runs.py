"""Where each pull request's newest Orc review stands, for the Pull requests
page's Your reviews, and the queue that starts several reviews at once.

`review_runs_by_pr` reads the run store. `ReviewQueue` holds what the run
store cannot say yet: a review waiting for its turn, one whose run is being
made, and one that never got as far as a run. `merge` puts the two together."""
from __future__ import annotations

import collections
import json
import os
import sys
import threading

import headless_session
import local_review
import pr_review_draft
import stat_cache
from run_pull_request import PrManagerError, iso, key_for_url, run_started

# Every review of a pull request names it here, so a run without these bytes
# is passed over before its meta.json is parsed.
PR_REVIEW_HINT = b'"prUrl"'
STOPPED = "The review stopped before it finished. Its run says why."
# A review in one of these is on its way, so another is not started beside it.
UNDER_WAY = ("queued", "starting", "reviewing", "asking")
# {runs_dir: {run id: (meta.json's file key, its meta when it is a review)}}. The
# page asks every few seconds, and most of thousands of runs never change again.
_METAS = {}


def _review_metas(runs_dir):
    """(entry, mtime, meta) for every review on this computer."""
    known, seen = _METAS.get(runs_dir, {}), {}
    try:
        entries = [entry for entry in os.scandir(runs_dir) if not entry.name.startswith(".")]
    except OSError:
        entries = []
    for entry in entries:
        path = os.path.join(entry.path, "meta.json")
        key = stat_cache.optional_file_key(path)
        if key is None:
            continue
        cached = known.get(entry.name)
        if cached is None or cached[0] != key:
            try:
                with open(path, "rb") as handle:
                    raw = handle.read()
                meta = json.loads(raw) if PR_REVIEW_HINT in raw else None
            except (OSError, ValueError):
                continue
            cached = key, meta if local_review.is_review(meta) and meta.get("remote") is not True else None
        seen[entry.name] = cached
        if cached[1] is not None:
            yield entry, key[3] / 1e9, cached[1]
    _METAS[runs_dir] = seen


def _reviews(runs_dir):
    """Each PR's newest review run as {key: (started, mtime, entry, meta)}."""
    newest = {}
    for entry, mtime, meta in _review_metas(runs_dir):
        review = meta.get("review") if isinstance(meta.get("review"), dict) else {}
        url = review.get("prUrl")
        key = key_for_url(url) if isinstance(url, str) else None
        # Only a flag review can be posted; its launch stub has no mode yet.
        if not key or review.get("mode") not in (None, "flag"):
            continue
        # Two runs started in the same minute share a stamp, so the later write wins.
        found = (run_started(entry, meta) or mtime, mtime, entry, meta)
        if key not in newest or found[:2] > newest[key][:2]:
            newest[key] = found
    return newest


def review_runs_by_pr(runs_dir, settled=(), working=lambda run_id: False):
    """What each PR's newest review of someone else's code says now, keyed
    like key_for_url. A review you posted, closed, cancelled or settled is
    over, so its PR has none; an older run never stands in for it. `working`
    says whether a run has helpers still going, which it waits for between turns."""
    found = {}
    for key, (started, _mtime, entry, meta) in _reviews(runs_dir).items():
        if entry.name in settled or meta.get("status") in ("complete", "cancelled"):
            continue
        state = _state(entry.path, meta, working)
        if state is None:
            continue
        # A later round starts long after its run did, and nothing records when.
        first = (meta["review"].get("round") or 1) == 1
        found[key] = {"runId": entry.name, "startedAt": iso(started) if first else None, **state}
    return found


def _state(run_dir, meta, working):
    if local_review.published(meta):
        return _finished(run_dir, meta)
    if meta.get("pendingQuestion"):
        return {"state": "asking"}
    error = _failure(run_dir, meta, working)
    if error is None:
        return {"state": "reviewing"}
    launch = {"agent": meta.get("harness"), "model": meta.get("launchModel"), "effort": meta.get("launchEffort")}
    return {"state": "failed", "error": error,
            "launch": {name: value for name, value in launch.items() if isinstance(value, str) and value}}


def _failure(run_dir, meta, working):
    """Why a review that published nothing is not going to, or None while it runs."""
    launch = meta.get("launchFailure")
    if isinstance(launch, dict):
        return launch.get("error") or STOPPED
    if meta.get("status") in ("failed", "escalated"):
        return STOPPED
    turn = headless_session.turn_state(run_dir, meta=meta) if headless_session.is_headless(meta) else None
    if turn and turn["state"] == "idle":
        return turn.get("error") or (None if working(os.path.basename(run_dir)) else STOPPED)
    return None


def _finished(run_dir, meta):
    """A published review as its row shows it. `approve` is the only state
    with a button that posts: the review found nothing and recommends
    approving, no comment or note goes with it, and `digest` holds the post to
    exactly that draft, `commit` to the code Orc saw it read."""
    try:
        draft = pr_review_draft.load(run_dir)
    except pr_review_draft.DraftError:
        draft = None
    if draft and draft["posted"]:
        return None
    if draft is None or not pr_review_draft.applies(meta):
        return {"state": "ready", "finishedAt": _published_at(run_dir)}
    commit = _reviewed_commit(run_dir, meta)
    found = {"finishedAt": _published_at(run_dir), "commit": commit}
    if draft["state"] == "drafting":
        return {**found, "state": "comments", "comments": len(draft["comments"])}
    kept = len(pr_review_draft.kept_comments(draft))
    if (kept or draft["note"] or draft["noteImages"] or draft["recommended"] != "APPROVE"
            or meta["review"].get("state") != "clean" or not commit):
        return {**found, "state": "ready", "comments": kept}
    return {**found, "state": "approve", "digest": draft["digest"]}


def _recorded(run_dir, name, field):
    """A text field of one of the review's own records, or None."""
    try:
        with open(os.path.join(run_dir, name)) as handle:
            record = json.load(handle)
    except (OSError, ValueError):
        return None
    value = record.get(field) if isinstance(record, dict) else None
    return value if isinstance(value, str) else None


def _published_at(run_dir):
    return _recorded(run_dir, local_review.RESULT, "publishedAt")


def _reviewed_commit(run_dir, meta):
    """The PR's commit this review read, from what Orc recorded as it started.
    The draft names one too, but its agent wrote that, and may have looked it up
    after a push. None when the review ran outside the PR's own checkout."""
    scope = os.path.join("review", "scope.json")
    if _recorded(run_dir, scope, "branch") != local_review.review_branch(meta["review"]["prUrl"]):
        return None
    return _recorded(run_dir, scope, "head")


class ReviewQueue:
    """Starts reviews on the server, so leaving the page stops none of them.

    Each project is a lane that starts one review at a time, since they all
    make worktrees from the same clone, and lanes run side by side. A review
    that cannot start keeps its reason and its choices for Try again, and the
    rest of its lane carries on. It lives in memory: a review that Orc's
    restart catches before its run exists is asked for again."""

    def __init__(self, start_thread):
        self._start_thread = start_thread
        self._lock = threading.Lock()
        self._entries = {}
        self._lanes = {}

    def add(self, key, lane, choices, start, current=None):
        """Queue the review of the PR `key`: `start()` makes its run.
        `choices` is what Try again sends again, and `current` the PR's review
        now. False when a review of it is already on its way."""
        with self._lock:
            waiting = self._entries.get(key)
            if (waiting or {}).get("state") in UNDER_WAY or (current or {}).get("state") in UNDER_WAY:
                return False
            # The run this start replaces, kept through a start that failed.
            replaces = (current or {}).get("runId") or (waiting or {}).get("replaces")
            self._entries[key] = {"state": "queued", "launch": choices, "replaces": replaces}
            idle = lane not in self._lanes
            self._lanes.setdefault(lane, collections.deque()).append((key, start))
        if idle:
            self._start_thread(lambda: self._run(lane))
        return True

    def _run(self, lane):
        while True:
            with self._lock:
                if not self._lanes[lane]:
                    del self._lanes[lane]
                    return
                key, start = self._lanes[lane].popleft()
                self._entries[key]["state"] = "starting"
            try:
                start()
            except Exception as error:
                if not isinstance(error, PrManagerError):
                    print("review of %s could not start: %r" % (key, error), file=sys.stderr)
                message = error.message if isinstance(error, PrManagerError) else str(error)
                with self._lock:
                    self._entries[key].update(state="failed", error=message or "Orc could not start the review.")
            else:
                with self._lock:
                    del self._entries[key]

    def merge(self, read):
        """What `read()` finds in the run store, as review_runs_by_pr does,
        with each queued, starting or failed start in place of the PR's last
        review. A run made since the start was asked for is newer news, so it stands."""
        with self._lock:
            before = {key: dict(entry) for key, entry in self._entries.items()}
        runs = read()
        with self._lock:
            # A start that ended during `read` can have made its run too late to
            # be found. It stays as it was, so the PR never looks free to review.
            entries = {**before, **self._entries}
            for key, entry in list(entries.items()):
                run_id = (runs.get(key) or {}).get("runId")
                if run_id and run_id != entry["replaces"] and (entry["state"] == "failed" or key not in self._entries):
                    del entries[key]
                    self._entries.pop(key, None)
            return {**runs, **{key: {name: value for name, value in entry.items() if name != "replaces"}
                               for key, entry in entries.items()}}
