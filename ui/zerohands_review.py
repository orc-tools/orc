"""Zerohands' review of one pull request, for the Pull request panel's
Zerohands row. An enabled package's `pullRequestReviewer` names the reviewer:
a run of its `workflow` in its `repository` titled `Review <owner>/<repo>#<n>`
reviews that PR, then posts a review from an account whose login starts
with its `login`. The PR's labels carry the verdict and risk.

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
import threading
import time
from datetime import datetime, timezone
from typing import Any

import app_plugins
import integrations
import linked_pr
from app_plugins import Registry
from stat_cache import keep_recent

RUN_LIMIT = 100
CACHE_SECONDS = 30
GH_TIMEOUT = 8
POST_TIMEOUT = 20
# A second click this soon after a request posts nothing: the first one is
# still starting the reviewer's run.
REQUEST_COOLDOWN_SECONDS = 60
APPROVED_LABEL = "zerohands-approved"
QUEUED = {"queued", "waiting", "pending", "requested"}
DONE = {"success", "neutral", "skipped"}
# "Review with Codex a second time" and "Try to break the change with Claude"
# both read as that reviewer still running.
REVIEWER_RE = re.compile(r"\bwith (Claude|Codex)\b")

_lock = threading.Lock()
_runs_cache: tuple[float, tuple[str, str], list[dict[str, Any]] | None] | None = None
_jobs_cache: dict[int, tuple[float, list[str]]] = {}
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


def _runs(repo: str, workflow: str, now: float) -> list[dict[str, Any]] | None:
    """The newest runs of `workflow` in `repo`, or None when gh cannot list
    them. A failure is cached like a listing, so a missing gh or access costs
    one call per window."""
    global _runs_cache
    with _lock:
        if _runs_cache and _runs_cache[1] == (repo, workflow) and now - _runs_cache[0] < CACHE_SECONDS:
            return _runs_cache[2]
    runs = _gh(["run", "list", "-R", repo, "--workflow", workflow, "--limit", str(RUN_LIMIT),
                "--json", "databaseId,displayTitle,status,conclusion,createdAt,startedAt,updatedAt"])
    runs = [run for run in runs if isinstance(run, dict)] if isinstance(runs, list) else None
    with _lock:
        _runs_cache = (now, (repo, workflow), runs)
    return runs


def forget() -> None:
    """Drop the cached workflow runs, so the next status reads them again:
    a relay said a pull request changed."""
    global _runs_cache
    with _lock:
        _runs_cache = None
        _jobs_cache.clear()


def _running_reviewers(repo: str, run_id: int, now: float) -> list[str]:
    with _lock:
        hit = _jobs_cache.get(run_id)
        if hit and now - hit[0] < CACHE_SECONDS:
            return hit[1]
    view = _gh(["run", "view", str(run_id), "-R", repo, "--json", "jobs"])
    jobs = view.get("jobs") if isinstance(view, dict) else None
    names: list[str] = []
    for job in jobs if isinstance(jobs, list) else []:
        if not isinstance(job, dict) or (job.get("status") or "").lower() != "in_progress":
            continue
        name = job.get("name") or ""
        match = REVIEWER_RE.search(name)
        name = match.group(1) if match else name
        if name and name not in names:
            names.append(name)
    with _lock:
        keep_recent(_jobs_cache, run_id, (now, names), RUN_LIMIT)
    return names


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


def _verdict(review: dict[str, Any] | None, labels) -> dict[str, Any]:
    """Only a posted review can own the PR's labels and optional suggestions."""
    if review is None:
        return {"state": "done"}
    count, urls, comments = _comment_details(review["id"]) if review.get("id") else (None, [], [])
    reviewer = review["author"]["login"]
    rating = review_labels(labels) if is_reviewer(reviewer) else {"approved": review.get("state") == "APPROVED"}
    if rating.pop("approved", False):
        suggestions, others = _suggestions(review, comments, urls[0] if urls else "")
        if not suggestions:
            return {"state": "passed", **rating}
        verdict = {"state": "passed", **rating, "suggestions": suggestions, "reviewer": reviewer}
        # Only a review whose every comment is optional stands for its
        # GitHub card; one with other comments leaves that card's own
        # Address feedback to reach them.
        if others:
            verdict["otherComments"] = others
        else:
            verdict["feedbackUrls"] = urls
        return verdict
    return {"state": "commented", **rating, "comments": count, "reviewer": reviewer, "feedbackUrls": urls}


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
    {"state": "queued" | "reviewing" | "finished", "startedAt"}, {} when it
    has no run, or None when that cannot be told."""
    config = reviewer() if config is None else config
    if not config or not owner_repo or not number:
        return None
    run = _newest_run(config, owner_repo, number, time.time() if now is None else now)
    if not run:
        return run
    state = (run.get("status") or "").lower()
    return {"state": "queued" if state in QUEUED else "finished" if state == "completed" else "reviewing",
            "startedAt": run["startedAt"]}


def status(owner_repo: str, number: int | str, reviews: Any = None,
           now: float | None = None, config: dict[str, str] | None = None, *, labels=()) -> dict[str, Any] | None:
    """The reviewer's newest review of `owner_repo#number`, or None when there
    is none to show. `reviews` is the PR's `reviews` as `gh pr view` gives them;
    `config` is the reviewer (default: the enabled package's)."""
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
            return {**out, "state": "reviewing", "running": _running_reviewers(repo, run_id, now)}
        out["finishedAt"] = posted.get("submittedAt") or None
    else:
        out["finishedAt"] = str(run.get("updatedAt") or "") or None
        if (run.get("conclusion") or "").lower() not in DONE:
            return {**out, "state": "failed"}
    return {**out, **_verdict(posted, labels)}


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
