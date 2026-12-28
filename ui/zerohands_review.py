"""Zerohands' review of one pull request, for the Pull request panel's
Zerohands row. An enabled package's `pullRequestReviewer` names the reviewer:
a run of its `workflow` in its `repository` titled `Review <owner>/<repo>#<n>`
reviews that PR, then posts a review from an account whose login starts
with its `login`. The PR's labels carry the approval and risk, and the review's
first line says whether it passed.

Read-only and best effort: with no reviewer package enabled, without `gh`,
signed out, without access to the reviewer's repository, or with no run for
the PR, `status` returns None and the panel draws no row. One run listing is
shared by every PR for CACHE_SECONDS, and each call has a short timeout
because it sits inside the panel's own read.

A reviewer that names a `requestComment` can also be asked for a fresh
review: `request_review` posts that one line on the PR as the signed-in
person, the PR comments tab's one write of its own (an explicit click). It
waits while a feedback round's fixes are unpushed (`request_hold`)."""
from __future__ import annotations

import json
import os
import re
import subprocess
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from typing import Any

import app_plugins
import integrations
import linked_pr
from app_plugins import Registry
from stat_cache import keep_recent

RUN_LIMIT = 100
RUN_PAGES = 3
RUN_PAGE_SIZE = 34
RUNS_JQ = ("{total: .total_count, runs: [.workflow_runs[] | {databaseId: .id, displayTitle: .display_title, status, "
           "conclusion, createdAt: .created_at, startedAt: .run_started_at, updatedAt: .updated_at}]}")
JOBS_JQ = ("{attempt: ([.jobs[].run_attempt] | max // 1), jobs: [.jobs[] | {name, status, conclusion, "
           "startedAt: .started_at, completedAt: .completed_at}]}")
CACHE_SECONDS = 30
GH_TIMEOUT = 8
POST_TIMEOUT = 20
# A second click this soon after a request posts nothing: the first one is
# still starting the reviewer's run.
REQUEST_COOLDOWN_SECONDS = 60
APPROVED_LABEL = "zerohands-approved"
# How a passing review opens. Zerohands labels only a low-risk pass approved,
# so this line is what tells any other pass from a review with findings.
PASS_LINE = re.compile(r"\s*\u2705\s*(?:\*\*|__)?Looks good to merge\b", re.IGNORECASE)

QUEUED = {"queued", "waiting", "pending", "requested"}
DONE = {"success", "neutral", "skipped"}
# "Review with Codex a second time" and "Try to break the change with Claude"
# both read as that reviewer still running.
REVIEWER_RE = re.compile(r"\bwith (Claude|Codex)\b")
# The jobs that write and post the review: one step to the reader.
FINAL_JOBS = {"write the review", "post the review", "save the live-qa screenshots"}
FINAL_STEP = "Write and post the review"
MAX_STEPS = 12
MAX_FINDINGS = 5
DOWNLOAD_TIMEOUT = 45
NEVER = "0001-01-01T00:00:00Z"
_lock = threading.Lock()
# Held while the runs are listed, so callers at the same moment share one read.
_runs_lock = threading.Lock()
# Goes up with each `forget`: a read that began before one is not cached.
_forgotten = 0
_workflow_ids: dict[tuple[str, str], str] = {}
_runs_cache: tuple[float, tuple[str, str], list[dict[str, Any]] | None] | None = None
# A run's jobs and attempt, read once per window and shared by the running
# reviewers, the step list and the findings reader.
_jobs_cache: dict[int, tuple[float, int, list[dict[str, Any]]]] = {}
# What a finished reviewer found, by run, attempt and voice: a finished job's
# findings never change, so each is downloaded once. A failed download is not
# asked again for CACHE_SECONDS.
_findings_cache: dict[tuple[int, int, str], list[dict[str, Any]]] = {}
_findings_misses: dict[tuple[int, int, str], float] = {}
_download_lock = threading.Lock()
_review_links: dict[str, tuple[int, list[str], list[dict[str, Any]]]] = {}
# When a review's comments last failed to read: a failing `gh` is not asked
# again for that review until CACHE_SECONDS have passed.
_review_misses: dict[str, float] = {}
_ORIG_REGISTRY = Registry
_registry_cache: tuple[tuple[str, str], Registry] | None = None


def _shared_registry() -> Registry:
    global _registry_cache
    if Registry is not _ORIG_REGISTRY:
        return Registry()
    key = (os.path.realpath(os.path.expanduser("~")), str(app_plugins.ROOT.resolve()))
    with _lock:
        if _registry_cache is not None and _registry_cache[0] == key:
            return _registry_cache[1]
    instance = Registry()
    with _lock:
        _registry_cache = (key, instance)
    return instance


def reviewer() -> dict[str, str] | None:
    """The enabled package's pull request reviewer, or None without one."""
    try:
        return _shared_registry().pull_request_reviewer()
    except Exception:  # a broken package registry only costs the panel this row
        return None


def _gh(args: list[str], timeout: int = GH_TIMEOUT) -> Any:
    env = dict(os.environ, GH_PROMPT_DISABLED="1", GIT_TERMINAL_PROMPT="0")
    integrations.note("run-pr-panel")
    try:
        result = subprocess.run(["gh", *args], env=env, capture_output=True,
                                text=True, timeout=timeout, check=False)
    except (OSError, subprocess.SubprocessError):
        return None
    if result.returncode != 0:
        return None
    try:
        return json.loads(result.stdout)
    except ValueError:
        return None


def _workflow_id(repo: str, workflow: str) -> str | None:
    """What GitHub's API calls `workflow`, which it takes by file name or id
    but not by the name a package gives. A workflow keeps its id, so a found
    one is asked for once."""
    if workflow.isdigit() or workflow.endswith((".yml", ".yaml")):
        return workflow
    with _lock:
        if (repo, workflow) in _workflow_ids:
            return _workflow_ids[repo, workflow]
    found = _gh(["api", f"repos/{repo}/actions/workflows?per_page=100", "--jq",
                 "[.workflows[] | {id, name}]"])
    for item in found if isinstance(found, list) else []:
        if isinstance(item, dict) and str(item.get("name") or "").lower() == workflow.lower():
            with _lock:
                _workflow_ids[repo, workflow] = str(item["id"])
            return str(item["id"])
    return None


def _list_runs(repo: str, workflow_id: str) -> list[dict[str, Any]] | None:
    """The workflow's newest runs, or None when gh cannot list them. GitHub
    takes about as long as the page is big, so small pages read at once answer
    in half the time of one of RUN_LIMIT."""
    def page(size: int, number: int = 1) -> dict[str, Any]:
        found = _gh(["api", f"repos/{repo}/actions/workflows/{workflow_id}/runs"
                     f"?per_page={size}&page={number}&exclude_pull_requests=true", "--jq", RUNS_JQ])
        return found if isinstance(found, dict) and isinstance(found.get("runs"), list) else {}

    with ThreadPoolExecutor(max_workers=RUN_PAGES) as pool:
        found = list(pool.map(lambda number: page(RUN_PAGE_SIZE, number), range(1, RUN_PAGES + 1)))
    # A run that starts between two reads pushes another off its page and out
    # of both, so pages that count differently give way to a single one.
    if all(found) and len({item.get("total") for item in found}) > 1:
        found = [page(RUN_LIMIT)]
    if not all(found):
        return None
    return [run for item in found for run in item["runs"] if isinstance(run, dict)]


def _runs(repo: str, workflow: str, now: float) -> list[dict[str, Any]] | None:
    """The newest runs of `workflow` in `repo`, or None when gh cannot list
    them. A failure is cached like a listing, so a missing gh or access costs
    one read per window. Callers at the same moment share a read, and one that
    `forget` overtook is not kept."""
    global _runs_cache

    def cached() -> tuple[float, tuple[str, str], list[dict[str, Any]] | None] | None:
        hit = _runs_cache
        return hit if hit and hit[1] == (repo, workflow) and now - hit[0] < CACHE_SECONDS else None

    with _lock:
        hit = cached()
    if hit:
        return hit[2]
    with _runs_lock:
        with _lock:
            hit, era = cached(), _forgotten
        if hit:
            return hit[2]
        workflow_id = _workflow_id(repo, workflow)
        runs = _list_runs(repo, workflow_id) if workflow_id else None
        with _lock:
            if era == _forgotten:
                _runs_cache = (now, (repo, workflow), runs)
    return runs


def forget() -> None:
    """Drop the cached workflow runs, so the next status reads them again:
    a relay said a pull request changed."""
    global _runs_cache, _forgotten
    with _lock:
        _forgotten += 1
        _runs_cache = None
        _jobs_cache.clear()


def _jobs(repo: str, run_id: int, now: float) -> tuple[int, list[dict[str, Any]]]:
    """The run's attempt and jobs, [] when gh cannot read them."""
    with _lock:
        hit, era = _jobs_cache.get(run_id), _forgotten
        if hit and now - hit[0] < CACHE_SECONDS:
            return hit[1], hit[2]
    view = _gh(["api", f"repos/{repo}/actions/runs/{run_id}/jobs?per_page=100", "--jq", JOBS_JQ])
    jobs = view.get("jobs") if isinstance(view, dict) else None
    jobs = [job for job in jobs if isinstance(job, dict)] if isinstance(jobs, list) else []
    attempt = view.get("attempt") if isinstance(view, dict) else None
    attempt = attempt if type(attempt) is int and attempt > 0 else 1
    with _lock:
        if era == _forgotten:
            keep_recent(_jobs_cache, run_id, (now, attempt, jobs), RUN_LIMIT)
    return attempt, jobs


def _running_reviewers(jobs: list[dict[str, Any]]) -> list[str]:
    names: list[str] = []
    for job in jobs:
        if (job.get("status") or "").lower() != "in_progress":
            continue
        name = job.get("name") or ""
        match = REVIEWER_RE.search(name)
        name = match.group(1) if match else name
        if name and name not in names:
            names.append(name)
    return names


def _voice(name: str) -> str | None:
    """The reviewer voice a job runs, named as its findings artifact is."""
    if name.lower().startswith("try to break"):
        return "breaker"
    match = REVIEWER_RE.search(name)
    return match.group(1).lower() if match else None


def _step_state(job: dict[str, Any]) -> str:
    status = (job.get("status") or "").lower()
    if status == "completed":
        return "done" if (job.get("conclusion") or "").lower() in DONE else "failed"
    return "running" if status == "in_progress" else "waiting"


def _stamp(value: Any) -> str | None:
    return value if isinstance(value, str) and value and value != NEVER else None


def steps(jobs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """What the review has done and is doing, one step per job in the order a
    reader expects: set up, the reviewers, Live QA, then one last step for
    writing and posting the review, which waits until its jobs start. Each is
    {name, state: done | running | waiting | failed, startedAt, completedAt}
    and, for a reviewer, its `voice`."""
    rows: list[tuple[int, str, str, dict[str, Any]]] = []
    final: list[dict[str, Any]] = []
    for job in jobs:
        name = str(job.get("name") or "").strip()[:80]
        if not name:
            continue
        if name.lower() in FINAL_JOBS:
            final.append(job)
            continue
        voice = _voice(name)
        rank = 0 if name.lower().startswith("set up") else 1 if voice else 2 if name.lower() == "live qa" else 3
        step = {"name": name, "state": _step_state(job), "startedAt": _stamp(job.get("startedAt")),
                "completedAt": _stamp(job.get("completedAt"))}
        if voice:
            step["voice"] = voice
        rows.append((rank, step["startedAt"] or "", name, step))
    rows.sort(key=lambda row: row[:3])
    out = [row[3] for row in rows][:MAX_STEPS - 1]
    states = [_step_state(job) for job in final]
    posted = any((job.get("name") or "").strip().lower() == "post the review" and _step_state(job) == "done"
                 for job in final)
    started = sorted(stamp for stamp in (_stamp(job.get("startedAt")) for job in final) if stamp)
    ended = sorted(stamp for stamp in (_stamp(job.get("completedAt")) for job in final) if stamp)
    if "failed" in states:
        state = "failed"
    elif posted:
        state = "done"
    else:
        state = "running" if any(item != "waiting" for item in states) else "waiting"
    out.append({"name": FINAL_STEP, "state": state, "startedAt": started[0] if started else None,
                "completedAt": ended[-1] if state == "done" and ended else None})
    return out


def _clean_finding(item: Any) -> dict[str, Any] | None:
    """One finding as the card draws it. The text is a model's, from another
    repository's run: bounded here, and escaped where it is drawn."""
    if not isinstance(item, dict):
        return None
    title = re.sub(r"\s+", " ", str(item.get("title") or "")).strip()
    if not title:
        return None
    line = item.get("line")
    return {"headline": title[:140], "why": _sentences(str(item.get("rationale") or ""))[0][:220],
            "path": str(item.get("file") or "")[:200], "line": line if type(line) is int and line > 0 else None}


def _download(repo: str, run_id: int, name: str, into: str) -> bool:
    env = dict(os.environ, GH_PROMPT_DISABLED="1", GIT_TERMINAL_PROMPT="0")
    integrations.note("run-pr-panel")
    try:
        result = subprocess.run(["gh", "run", "download", str(run_id), "-R", repo, "-n", name, "-D", into],
                                env=env, capture_output=True, text=True, timeout=DOWNLOAD_TIMEOUT, check=False)
    except (OSError, subprocess.SubprocessError):
        return False
    return result.returncode == 0


def _voice_findings(repo: str, run_id: int, attempt: int, voice: str, now: float) -> list[dict[str, Any]] | None:
    """A finished reviewer's findings, or None while they cannot be read. Only
    its findings file is opened: the artifact also holds the model's session."""
    key = (run_id, attempt, voice)
    with _lock:
        if key in _findings_cache:
            return _findings_cache[key]
        if now - _findings_misses.get(key, -CACHE_SECONDS) < CACHE_SECONDS:
            return None
    # One download at a time: two open pages must not fetch the same artifact twice.
    with _download_lock:
        with _lock:
            if key in _findings_cache:
                return _findings_cache[key]
        found = None
        with tempfile.TemporaryDirectory(prefix="orc-zh-voice-") as folder:
            if _download(repo, run_id, f"voice-{voice}-{attempt}", folder):
                try:
                    with open(os.path.join(folder, f"findings-{voice}.json"), encoding="utf-8") as handle:
                        data = json.loads(handle.read(1_000_000))
                    raw = data.get("findings") if isinstance(data, dict) else None
                    if isinstance(raw, list):
                        found = [item for item in map(_clean_finding, raw) if item][:MAX_FINDINGS]
                except (OSError, ValueError):
                    found = None
    with _lock:
        if found is None:
            keep_recent(_findings_misses, key, now, RUN_LIMIT)
        else:
            _findings_misses.pop(key, None)
            keep_recent(_findings_cache, key, found, RUN_LIMIT)
    return found


def findings(owner_repo: str, number: int | str, now: float | None = None,
             config: dict[str, str] | None = None) -> dict[str, list[dict[str, Any]]] | None:
    """What each reviewer that has finished already found, by voice (claude,
    codex, breaker), before the review posts: the workflow uploads a
    reviewer's findings when its job ends. A voice whose findings cannot be
    read is left out. None when there is no running review to ask about."""
    config = reviewer() if config is None else config
    if not config or not owner_repo or not number:
        return None
    now = time.time() if now is None else now
    run = _newest_run(config, owner_repo, number, now)
    if not run or (run.get("status") or "").lower() in QUEUED:
        return None
    repo = config["repository"]
    attempt, jobs = _jobs(repo, run["databaseId"], now)
    out = {}
    for job in jobs:
        voice = _voice(str(job.get("name") or ""))
        if voice and _step_state(job) == "done" and voice not in out:
            found = _voice_findings(repo, run["databaseId"], attempt, voice, now)
            if found is not None:
                out[voice] = found
    return out


def _comment_details(review_id: str) -> tuple[int | None, list[str], list[dict[str, Any]]]:
    """Inline comments on a posted review: their count, their links (the
    review's own first) and the comments themselves, reused while the review
    is in the cache."""
    with _lock:
        if review_id in _review_links:
            return _review_links[review_id]
        if time.time() - _review_misses.get(review_id, 0) < CACHE_SECONDS:
            return None, [], []
    data = _gh(["api", "graphql", "-f",
                "query=query($id:ID!){node(id:$id){... on PullRequestReview{url comments(first:100)"
                "{totalCount nodes{url body path line originalLine}}}}}",
                "-f", f"id={review_id}"])
    try:
        node = data["data"]["node"]
        comments = node["comments"]
        count = int(comments["totalCount"])
        nodes = [item for item in comments.get("nodes") or [] if isinstance(item, dict)]
        urls = [node.get("url")] + [item.get("url") for item in nodes]
        details = count, [url for url in urls if url], nodes
    except (KeyError, TypeError, ValueError):
        with _lock:
            keep_recent(_review_misses, review_id, time.time(), RUN_LIMIT)
        return None, [], []
    with _lock:
        _review_misses.pop(review_id, None)
        keep_recent(_review_links, review_id, details, RUN_LIMIT)
    return details


# "Not blocking" opening a comment, bold or not, and the colon or dash after it.
NOT_BLOCKING = re.compile(r"\s*(?:\*\*|__)?Not blocking\b(?:\*\*|__)?\s*[:.,\u2014\u2013-]?\s*(?:\*\*|__)?\s*", re.IGNORECASE)


def _sentences(text: str) -> tuple[str, str]:
    """A suggestion's first sentence, and the rest of its first paragraph,
    without Markdown emphasis or code marks."""
    paragraph = re.sub(r"\*\*|__|`", "", text.strip().split("\n\n")[0])
    paragraph = re.sub(r"\s+", " ", paragraph).strip()
    match = re.match(r"(.+?[.!?])\s+(?=[A-Z`\"(])(.*)", paragraph)
    if match:
        return match.group(1), match.group(2)
    # One long sentence keeps its reason after ", so".
    head, _, reason = paragraph.partition(", so ")
    return (head, reason[:1].upper() + reason[1:]) if reason else (paragraph, "")


def _suggestion(text: str, path: Any, line: Any, url: Any) -> dict[str, Any] | None:
    headline, why = _sentences(text)
    if not headline:
        return None
    return {"headline": headline[:1].upper() + headline[1:].rstrip("."), "why": why, "path": str(path or ""),
            "line": line if type(line) is int else None, "url": str(url or "")}


def _suggestions(review: dict[str, Any], comments: list[dict[str, Any]],
                 review_url: str) -> tuple[list[dict[str, Any]], int]:
    """What a passing review leaves as optional, in the order it posted them:
    each inline comment that opens "Not blocking", then each nit from the
    findings the review's body carries in its `zh-findings` note. Also how
    many of its inline comments are not marked optional."""
    found, others = [], 0
    for comment in comments:
        body = str(comment.get("body") or "")
        match = NOT_BLOCKING.match(body)
        if not match:
            others += 1
        else:
            text = re.sub(r"<!--.*?-->", "", body[match.end():], flags=re.S)
            text = re.sub(r"```.*?(```|$)", "", text, flags=re.S)
            line = comment.get("line") if comment.get("line") is not None else comment.get("originalLine")
            found.append(_suggestion(text, comment.get("path"), line, comment.get("url")))
    note = re.search(r"<!-- zh-findings (\{.*?\}) -->", str(review.get("body") or ""), re.S)
    try:
        nits = json.loads(note.group(1)).get("nits") if note else []
    except (ValueError, AttributeError):
        nits = []
    for nit in nits if isinstance(nits, list) else []:
        if isinstance(nit, dict) and nit.get("fix"):
            found.append(_suggestion(str(nit["fix"]), nit.get("file"), nit.get("line"), review_url))
    return [item for item in found if item], others


def is_login(name: Any, login: str) -> bool:
    """Whether `name` is an account of the reviewer whose login is `login`."""
    return str(name or "").lower().startswith(login.lower())


def _newest_review(reviews: Any, login: str, since: str) -> dict[str, Any] | None:
    """The reviewer's newest review posted since `since`, or None."""
    mine = [review for review in (reviews if isinstance(reviews, list) else [])
            if isinstance(review, dict) and isinstance(review.get("author"), dict)
            and is_login(review["author"].get("login"), login)
            and (review.get("submittedAt") or "") >= since]
    return max(mine, key=lambda item: item.get("submittedAt") or "") if mine else None


def is_reviewer(login: str | None) -> bool:
    return (login or "").lower().startswith("zerohands")


def says_pass(text: str | None) -> bool:
    """Whether a review's own words open by passing the PR."""
    return bool(PASS_LINE.match(text or ""))


def covered_by_approval(verdict, login, at):
    """An approval covers the bot's review and its notes, but not a later reply."""
    return bool(verdict.get("approved") and is_reviewer(login) and at and verdict.get("reviewedAt")
                and at <= verdict["reviewedAt"])


def review_labels(labels) -> dict[str, Any]:
    """A push can withdraw approval while leaving the last risk rating."""
    names = {name.casefold() for name in labels or () if isinstance(name, str)}
    approved = APPROVED_LABEL in names
    risk = next((level for level in ("high", "medium", "low") if f"zerohands-{level}-risk" in names), None)
    if not approved and not risk:
        return {}
    return {"approved": approved, **({"risk": risk} if risk else {})}


def _says_clear(review: dict[str, Any], head: str) -> bool:
    """Whether Zerohands' review says the PR looks good to merge, about the
    commit it is at now (`head`, when known)."""
    judged = review.get("commit")
    return (is_reviewer(review["author"]["login"]) and says_pass(review.get("body"))
            and (not head or (isinstance(judged, dict) and judged.get("oid") == head)))


def _verdict(review: dict[str, Any] | None, labels, head: str = "") -> dict[str, Any]:
    """Only a posted review can own the PR's labels and optional suggestions.
    `passed` is Zerohands' own approval, which its label alone decides;
    `clear` is a review that says the PR looks good and leaves the approval to
    a person, as it does for anything over low risk."""
    if review is None:
        return {"state": "done"}
    count, urls, comments = _comment_details(review["id"]) if review.get("id") else (None, [], [])
    reviewer = review["author"]["login"]
    rating = review_labels(labels) if is_reviewer(reviewer) else {"approved": review.get("state") == "APPROVED"}
    approved = rating.pop("approved", False)
    if not approved and not _says_clear(review, head):
        return {"state": "commented", **rating, "comments": count, "reviewer": reviewer, "feedbackUrls": urls}
    suggestions, others = _suggestions(review, comments, urls[0] if urls else "")
    verdict = {"state": "passed" if approved else "clear", **rating}
    if suggestions:
        verdict["suggestions"] = suggestions
    if suggestions or not approved:
        verdict["reviewer"] = reviewer
        # Only a review whose every comment is optional stands for its
        # GitHub card; one with other comments leaves that card's own
        # Address feedback to reach them.
        if others:
            verdict["otherComments"] = others
        else:
            verdict["feedbackUrls"] = urls
    return verdict


def _newest_run(config: dict[str, str], owner_repo: str, number: int | str,
                now: float) -> dict[str, Any] | None:
    """The reviewer's newest workflow run for the PR, its `startedAt` filled
    in; {} when there is none, or None when gh cannot list runs."""
    runs = _runs(config["repository"], config["workflow"], now)
    if runs is None:
        return None
    title = f"review {owner_repo}#{number}".lower()
    matches = [run for run in runs if str(run.get("displayTitle") or "").strip().lower() == title]
    run = max(matches, key=lambda item: str(item.get("createdAt") or ""), default=None)
    if run is None or not isinstance(run.get("databaseId"), int):
        return {}
    # A re-run keeps its createdAt; startedAt is when this attempt began.
    return {**run, "startedAt": str(run.get("startedAt") or run.get("createdAt") or "")}


def progress(owner_repo: str, number: int | str, now: float | None = None,
             config: dict[str, str] | None = None) -> dict[str, Any] | None:
    """Where the reviewer's newest run on the PR stands, from the shared run
    listing alone, so the watch loop can ask about every run's PR:
    {"state": "queued" | "reviewing" | "finished", "startedAt"} and, once it
    finished, "finishedAt"; {} when it has no run, or None when that cannot
    be told."""
    config = reviewer() if config is None else config
    if not config or not owner_repo or not number:
        return None
    run = _newest_run(config, owner_repo, number, time.time() if now is None else now)
    if not run:
        return run
    state = (run.get("status") or "").lower()
    if state == "completed":
        return {"state": "finished", "startedAt": run["startedAt"], "finishedAt": str(run.get("updatedAt") or "")}
    return {"state": "queued" if state in QUEUED else "reviewing", "startedAt": run["startedAt"]}


def read_ahead(owner_repo: str, number: int | str, now: float) -> threading.Thread:
    """Start reading what `status` will ask of the reviewer's repository, which
    needs nothing from the PR itself, so it can run beside the PR's own read.
    Join the thread, then call `status` with the same `now`."""
    def read() -> None:
        try:
            config = reviewer()
            run = _newest_run(config, owner_repo, number, now) if config else None
            if config and run and (run.get("status") or "").lower() not in QUEUED | {"completed"}:
                _jobs(config["repository"], run["databaseId"], now)
        except Exception:  # `status` makes the same reads and decides what a failure means
            pass

    thread = threading.Thread(target=read, name="orc-review-read-ahead", daemon=True)
    thread.start()
    return thread


def status(owner_repo: str, number: int | str, reviews: Any = None,
           now: float | None = None, config: dict[str, str] | None = None, *, labels=(),
           head: str = "") -> dict[str, Any] | None:
    """The reviewer's newest review of `owner_repo#number`, or None when there
    is none to show. `reviews` is the PR's `reviews` as `gh pr view` gives them,
    and `head` the commit it is at; `config` is the reviewer (default: the
    enabled package's)."""
    if not owner_repo or not number:
        return None
    config = reviewer() if config is None else config
    if not config:
        return None
    repo = config["repository"]
    now = time.time() if now is None else now
    run = _newest_run(config, owner_repo, number, now)
    if not run:
        return None
    run_id, started = run["databaseId"], run["startedAt"]
    out = {"url": f"https://github.com/{repo}/actions/runs/{run_id}", "startedAt": started or None}
    state = (run.get("status") or "").lower()
    if state in QUEUED:
        return {**out, "state": "queued"}
    posted = _newest_review(reviews, config["login"], started)
    if state != "completed":
        # The last job posts the review before the workflow finishes.
        if posted is None:
            jobs = _jobs(repo, run_id, now)[1]
            return {**out, "state": "reviewing", "running": _running_reviewers(jobs), "steps": steps(jobs)}
        out["finishedAt"] = posted.get("submittedAt") or None
    else:
        out["finishedAt"] = str(run.get("updatedAt") or "") or None
        if (run.get("conclusion") or "").lower() not in DONE:
            jobs = _jobs(repo, run_id, now)[1]
            return {**out, "state": "failed", **({"steps": steps(jobs)} if jobs else {})}
    return {**out, **_verdict(posted, labels, head)}


def request_comment(config: dict[str, str] | None = None) -> str:
    """The reviewer's request comment (`/zerohands review`), or '' without one."""
    config = reviewer() if config is None else config
    return str((config or {}).get("requestComment") or "").strip()


def display_name(config: dict[str, str]) -> str:
    """The reviewer's name as Orc writes it, such as Zerohands."""
    login = str(config.get("login") or "").strip()
    return login[:1].upper() + login[1:] if login else "the reviewer"


def request_name(config: dict[str, str] | None = None) -> str | None:
    """The name of the reviewer a request comment asks, such as Zerohands,
    or None when no enabled reviewer takes a request comment."""
    config = reviewer() if config is None else config
    return display_name(config) if request_comment(config) else None


def request_model(meta: dict[str, Any], pr_url: str,
                  config: dict[str, str] | None = None) -> dict[str, Any] | None:
    """What the PR comments tab's Request review button shows for this PR, or
    None when there is no PR or the reviewer takes no request comment."""
    config = reviewer() if config is None else config
    comment = request_comment(config)
    if not pr_url or not comment:
        return None
    name = request_name(config)
    last = meta.get("reviewRequest")
    requested = (last.get("at") if isinstance(last, dict) and last.get("pr") == pr_url
                 and isinstance(last.get("at"), str) else None)
    return {"name": name, "label": "Request %s review" % name, "comment": comment,
            "requestedAt": requested, "hold": request_hold(meta, name)}


def request_hold(meta: dict[str, Any], name: str) -> str | None:
    """Why a review request waits, or None while it may go out. An open
    feedback round's fixes are not on GitHub until its push, so a request
    before then has the reviewer read the code it already reviewed."""
    feedback = meta.get("prFeedback")
    state = feedback.get("state") if isinstance(feedback, dict) else None
    if state == "awaiting-answers":
        return "Start the fixes first. %s can review again once they are pushed." % name
    if state == "awaiting-push":
        return "Push the fixes first, so %s reviews them." % name
    return None


def recently_requested(meta: dict[str, Any], pr_url: str, now: float) -> bool:
    last = meta.get("reviewRequest")
    stamp = last.get("epoch") if isinstance(last, dict) and last.get("pr") == pr_url else None
    return (isinstance(stamp, (int, float)) and not isinstance(stamp, bool)
            and 0 <= now - stamp < REQUEST_COOLDOWN_SECONDS)


def record_request(meta: dict[str, Any], pr_url: str, now: float | None = None) -> str:
    """Note on the run's meta that the reviewer was just asked about `pr_url`:
    the PR comments tab's "Last asked" time and the request cooldown read it.
    Returns the ISO time recorded."""
    now = time.time() if now is None else now
    stamp = datetime.fromtimestamp(now, timezone.utc).isoformat()
    meta["reviewRequest"] = {"pr": pr_url, "at": stamp, "epoch": now}
    return stamp


def round_request(feedback: Any) -> dict[str, Any]:
    """What a review round's Push everything & re-review recorded about asking
    the reviewer (`prFeedback.reviewRequest`): {"commit", "at"} once asked,
    {"commit", "error"} after a failed ask, else {}. A record left from
    another round's commit counts as nothing."""
    if not isinstance(feedback, dict):
        return {}
    record = feedback.get("reviewRequest")
    return record if isinstance(record, dict) and record.get("commit") == feedback.get("commit") else {}


def request_review(pr_url: str, config: dict[str, str] | None = None) -> str | None:
    """Post the reviewer's request comment on `pr_url` as the signed-in
    person. Returns None once it posted, else why it did not."""
    comment = request_comment(config)
    if not comment:
        return "No reviewer that takes a review request is enabled."
    if not linked_pr.PASTED_PULL_URL_RE.fullmatch(pr_url or ""):
        return "This run has no pull request."
    env = dict(os.environ, GH_PROMPT_DISABLED="1", GIT_TERMINAL_PROMPT="0")
    integrations.note("actions")
    try:
        # REST, not `gh pr comment`: that is GraphQL, whose hour the Pull
        # requests screen spends, and this runs right after a push.
        result = subprocess.run(["gh", "api", "--method", "POST", linked_pr.comments_endpoint(pr_url),
                                 "-f", "body=" + comment], env=env,
                                capture_output=True, text=True, timeout=POST_TIMEOUT, check=False)
    except FileNotFoundError:
        return "The GitHub CLI (gh) is not installed."
    except (OSError, subprocess.SubprocessError):
        return "GitHub did not answer in time. Try again."
    if result.returncode != 0:
        detail = (result.stderr or result.stdout or "").strip().splitlines()
        return "GitHub refused the comment" + (": " + detail[-1] if detail else ".")
    return None
