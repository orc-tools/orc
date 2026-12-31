"""The side panel's Pull request view: one linked PR, read through `gh pr view`
and trimmed to what the panel draws, with Zerohands' review of it
(zerohands_review.py). Read-only; the panel never writes to the
host. A short cache keeps a panel left open from calling `gh` on every poll, and
the Pull requests list's light rows let it keep a read whose PR has not
changed since."""
from __future__ import annotations

from concurrent.futures import Future
from datetime import datetime, timezone
import html
import json
import os
import re
import subprocess
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Callable, Iterable, NamedTuple

from run_lifecycle import SHIP_GATE_PHASES
import github_cli
import integrations
from linked_pr import PASTED_PULL_URL_RE
from next_runs import bodies as pr_bodies
import settings_backup
import zerohands_review
from stat_cache import FileCache, keep_recent, read_json

CACHE_SECONDS = 30
# A read kept because the Pull requests list shows its PR unchanged is read
# again in full at least this often, in case GitHub changed something that
# list does not show.
FULL_READ_SECONDS = 300
CACHE_LIMIT = 64
FIELDS = ",".join([
    "number", "title", "state", "isDraft", "isCrossRepository", "url", "author", "baseRefName",
    "headRefName", "additions", "deletions", "changedFiles", "updatedAt",
    "body", "labels", "reviewRequests", "reviews", "comments", "commits",
    "statusCheckRollup", "reviewDecision", "mergeable", "mergeStateStatus", "headRefOid",
])
PULL_URL_RE = re.compile(r"https://[^/\s]+/([^/\s]+/[^/\s]+)/pull/(\d+)/?")
# A private repository's image only loads for a signed-in github.com session,
# which Orc's page never has, so the server fetches it with gh's token.
ASSET_URL_RE = re.compile(r"https://github\.com/user-attachments/assets/[0-9a-fA-F-]{36}")
# An image committed to the PR's own repository, as GitHub links to it.
REPO_IMAGE_RE = re.compile(
    r"https://github\.com/([\w.-]+/[\w.-]+)/(?:blob|raw)/((?:[\w.@+~-]|%20|/)+\.(?:png|jpe?g|gif|webp))"
    r"(?:\?raw=(?:true|1))?", re.I)
ASSET_MAX_BYTES = 20 * 1024 * 1024
# What every response carrying one of these pictures is served with.
ASSET_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
    "Content-Disposition": "inline",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Cache-Control": "private, max-age=86400",
}
ALLOWED_ASSET_TYPES = {
    "image/png": "image/png",
    "image/jpeg": "image/jpeg",
    "image/jpg": "image/jpeg",
    "image/gif": "image/gif",
    "image/webp": "image/webp",
    "image/avif": "image/avif",
    "image/apng": "image/apng",
    "image/bmp": "image/bmp",
    "video/mp4": "video/mp4",
    "video/webm": "video/webm",
    "video/quicktime": "video/quicktime",
    "video/ogg": "video/ogg",
}
ACTIVE_ASSET_SNIFF_RE = re.compile(
    rb"^\s*(?:\xef\xbb\xbf)?(?:<!doctype\b|<html\b|<svg\b|<script\b|<\?xml\b)", re.I)
# url -> (checked at, detail, read in full at, the light row the read matched)
_cache: dict[str, tuple[Any, ...]] = {}
_reading: dict[str, Future] = {}
_lock = threading.Lock()


def recent_detail(url, max_age=FULL_READ_SECONDS):
    """The panel's recent read, without fetching GitHub on a run scan or save."""
    with _lock:
        hit = _cache.get(url)
        if hit and time.time() - hit[0] < max_age:
            return hit[1]
    return None


def safe_web_url(url: Any) -> str | None:
    """An http(s) URL safe to open in a browser, else None."""
    if not isinstance(url, str):
        return None
    trimmed = url.strip()
    if not trimmed or any(ord(ch) < 32 or ord(ch) == 127 for ch in trimmed):
        return None
    parts = urllib.parse.urlsplit(trimmed)
    if parts.scheme.lower() not in ("http", "https") or not parts.netloc:
        return None
    return trimmed


class PullRequestError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


class PrManagerError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


def _recorded_urls(meta):
    urls: list[str] = []
    delivery = meta.get("delivery")
    if isinstance(delivery, dict) and isinstance(delivery.get("groups"), list):
        for group in delivery["groups"]:
            pr = group.get("pr") if isinstance(group, dict) else None
            if isinstance(pr, dict) and isinstance(pr.get("url"), str):
                urls.append(pr["url"])
    if not urls:
        recorded = meta.get("prUrls") if isinstance(meta.get("prUrls"), list) \
            else [meta.get("prUrl")]
        urls.extend(url for url in recorded if isinstance(url, str))
    return urls


def linked_urls(meta: dict[str, Any], read_start_prompt: Callable[[], str | None] | None = None) -> list[str]:
    """Every PR the run is linked to: grouped delivery first, then the
    recorded prUrl(s), then the PR a `source: "pr"` run was seeded from or a
    local review is reviewing, then the PR a branchless run started from."""
    urls = _recorded_urls(meta)
    if not urls and meta.get("source") == "pr" and isinstance(meta.get("sourceUrl"), str):
        urls.append(meta["sourceUrl"])
    review = meta.get("review")
    if not urls and meta.get("route") == "local-review" and isinstance(review, dict) \
            and isinstance(review.get("prUrl"), str):
        urls.append(review["prUrl"])
    if not urls:
        source = source_pr_url(meta, read_start_prompt)
        if source:
            urls.append(source)
    return [url for url in urls if PULL_URL_RE.fullmatch(url)]


# A request that is nothing but one PR link, such as "Review PR 8904" pasted as
# its URL.
SINGLE_PR_LINK_RE = PASTED_PULL_URL_RE


def single_pr_link(text: str | None) -> str | None:
    """The PR a prompt consists of, as its canonical URL, or None when the
    prompt says anything more than one GitHub PR link."""
    match = SINGLE_PR_LINK_RE.fullmatch((text or "").strip())
    return "https://github.com/%s/%s/pull/%s" % match.groups() if match else None


# Words that ask for a review of the PR a prompt links...
REVIEW_ASK_RE = re.compile(
    r"\b(?:review(?:ing)?|look(?:ing)? (?:at|over|through)|(?:have|take) a look|"
    r"check (?:out|over|through|this|it)|go(?:ing)? (?:over|through))\b", re.I)
# ...and words that ask for other work on it, which a plan run takes.
OTHER_WORK_RE = re.compile(
    r"\b(?:fix(?:es|ing)?|plan(?:s|ning)?|build|implement|add|change|update|address|"
    r"rebase|merge|resolve|write|refactor|rename|remove|delete|ship|push|deploy|land|"
    r"follow[- ]?up|continue|finish)\b", re.I)
REVIEW_ASK_MAX_WORDS = 30


def pr_review_ask(text: str | None) -> str | None:
    """The PR a prompt asks to have reviewed, as its canonical URL: one PR
    link, alone or beside a short ask to review it ("help me review this",
    "take a look, focus on the migrations"). None when the prompt asks for
    other work on the PR, holds more than one link, or asks for no review."""
    text = (text or "").strip()
    bare = single_pr_link(text)
    if bare:
        return bare
    links = list(PASTED_PULL_URL_RE.finditer(text))
    if len(links) != 1:
        return None
    rest = text[:links[0].start()] + " " + text[links[0].end():]
    if len(rest.split()) > REVIEW_ASK_MAX_WORDS or not REVIEW_ASK_RE.search(rest) \
            or OTHER_WORK_RE.search(rest):
        return None
    return "https://github.com/%s/%s/pull/%s" % links[0].groups()


def source_pr_url(meta: dict[str, Any], read_start_prompt: Callable[[], str | None] | None = None) -> str | None:
    """The PR a branchless run started from: the link Orc recorded at launch,
    else, for runs launched before it recorded one, the start prompt when that
    prompt is a single PR link. A run with a branch opens its own PR, so the PR
    it started from is never its badge or its Open PR state."""
    if meta.get("branch"):
        return None
    recorded = meta.get("sourceUrl")
    if isinstance(recorded, str):
        return single_pr_link(recorded)
    return single_pr_link(read_start_prompt()) if read_start_prompt else None


def _login(actor: Any) -> str | None:
    return actor.get("login") if isinstance(actor, dict) else None


# A job GitHub skips before working its name out keeps the workflow file's
# expression as its name, with or without the braces.
UNRESOLVED_NAME_RE = re.compile(r"\$\{\{|\b(?:github|matrix|needs|inputs)\.[\w.-]+\s*(?:[!=]=|&&|\|\|)")


def check_name(name: str | None, workflow: str | None) -> str:
    """What to call a check: its workflow's name when its own was never filled in."""
    if name and not UNRESOLVED_NAME_RE.search(name):
        return name
    return workflow or "Check"


def _check(item: dict[str, Any]) -> dict[str, Any]:
    # CheckRun reports status + conclusion; a legacy StatusContext reports state
    if item.get("__typename") == "StatusContext":
        state = (item.get("state") or "").upper()
        outcome = {"SUCCESS": "pass", "FAILURE": "fail", "ERROR": "fail"}.get(state, "pending")
        return {"name": item.get("context") or "Status", "outcome": outcome,
                "url": safe_web_url(item.get("targetUrl"))}
    conclusion = (item.get("conclusion") or "").upper()
    if (item.get("status") or "").upper() != "COMPLETED":
        outcome = "pending"
    elif conclusion in ("SUCCESS", "NEUTRAL"):
        outcome = "pass"
    elif conclusion == "SKIPPED":
        outcome = "skipped"
    else:
        outcome = "fail"
    return {"name": check_name(item.get("name"), item.get("workflowName")),
            "outcome": outcome, "url": safe_web_url(item.get("detailsUrl"))}


def normalize(raw: dict[str, Any], url: str) -> dict[str, Any]:
    match = PULL_URL_RE.fullmatch(url)
    state = (raw.get("state") or "").lower()
    timeline = []
    for comment in raw.get("comments") or []:
        timeline.append({"kind": "comment", "author": _login(comment.get("author")),
                         "at": comment.get("createdAt"), "body": comment.get("body") or ""})
    for review in raw.get("reviews") or []:
        timeline.append({"kind": "review", "author": _login(review.get("author")),
                         "at": review.get("submittedAt"),
                         "state": (review.get("state") or "").lower(),
                         "body": review.get("body") or ""})
    for commit in raw.get("commits") or []:
        authors = commit.get("authors") or []
        timeline.append({"kind": "commit", "author": _login(authors[0]) if authors else None,
                         "at": commit.get("committedDate"),
                         "oid": (commit.get("oid") or "")[:7],
                         "body": commit.get("messageHeadline") or ""})
    requested = [_login(r) or (r.get("name") if isinstance(r, dict) else None)
                 for r in raw.get("reviewRequests") or []]
    reviewed = {}
    for review in raw.get("reviews") or []:
        login = _login(review.get("author"))
        verdict = review.get("state")
        # As on GitHub, a later comment does not replace someone's verdict.
        if login and (verdict in ("APPROVED", "CHANGES_REQUESTED")
                      or verdict == "COMMENTED" and login not in reviewed):
            reviewed[login] = verdict.lower()
    reviewers = [{"login": login, "outcome": outcome} for login, outcome in reviewed.items()]
    reviewers += [{"login": login, "outcome": None}
                  for login in requested if login and login not in reviewed]
    return {
        "url": raw.get("url") or url,
        "repository": match.group(1) if match else "",
        "number": raw.get("number"),
        "title": raw.get("title") or "",
        "state": "draft" if state == "open" and raw.get("isDraft") else state,
        "isCrossRepository": bool(raw.get("isCrossRepository")),
        "author": _login(raw.get("author")),
        "baseBranch": raw.get("baseRefName") or "",
        "headBranch": raw.get("headRefName") or "",
        "additions": raw.get("additions") or 0,
        "deletions": raw.get("deletions") or 0,
        "changedFiles": raw.get("changedFiles") or 0,
        "updatedAt": raw.get("updatedAt"),
        # Whether GitHub counts it approved and could merge it, for the PR card.
        "reviewDecision": raw.get("reviewDecision") or "",
        "mergeable": raw.get("mergeable") or "UNKNOWN",
        "mergeState": raw.get("mergeStateStatus") or "UNKNOWN",
        "headOid": raw.get("headRefOid") or "",
        "body": raw.get("body") or "",
        "pictures": pictures(raw.get("body") or "", match.group(1) if match else ""),
        "labels": [label.get("name") for label in raw.get("labels") or []
                   if isinstance(label, dict) and label.get("name")],
        "reviewers": reviewers,
        "checks": [_check(item) for item in raw.get("statusCheckRollup") or []
                   if isinstance(item, dict)],
        "timeline": sorted((item for item in timeline if item["at"]),
                           key=lambda item: item["at"]),
    }


PICTURES_MAX = 2
# Every part is bounded and none can take what the next one may: whoever opened
# the PR wrote this text, and a slow match here holds up all of Orc.
PICTURE_RE = re.compile(r"!\[([^\]\n]{0,300})\]\( {0,3}<?([^\s()<>]{1,2000})>?(?:\s[^)\n]{0,300})?\)|<img\b([^<>]{0,2000})>", re.I)
IMG_ATTRIBUTE_RE = re.compile(r"\b(src|alt)\s*=\s*(?:\"([^\"]*)\"|'([^']*)')", re.I)
NOT_SHOWN_RE = re.compile(r"<!--.*?(?:-->|\Z)|```.*?(?:```|\Z)", re.S)


def _asset_request_url(src: str, repository: str) -> str | None:
    """Where one of the PR's images is read from, or None for anything that
    is neither a GitHub attachment nor an image in the PR's repository."""
    if ASSET_URL_RE.fullmatch(src or ""):
        return src
    match = REPO_IMAGE_RE.fullmatch(src or "")
    if match and match.group(1).lower() == (repository or "").lower() and ".." not in match.group(2):
        return "https://raw.githubusercontent.com/%s/%s" % match.groups()
    return None


def _table_heading(lines: list[str], row: int, column: int) -> str:
    """The heading over one cell of a Markdown table, "" outside a table."""
    while row > 0 and "|" in lines[row]:
        if "-" in lines[row] and not lines[row].strip(" \t|:-"):
            cells = lines[row - 1].strip().strip("|").split("|")
            return cells[column].strip(" *_`#") if column < len(cells) else ""
        row -= 1
    return ""


def pictures(body: str, repository: str) -> list[dict[str, str]]:
    """The first pictures a PR's description shows, each with its alt text and
    the heading over it when it sits in a table such as Before and After."""
    found: list[dict[str, str]] = []
    lines = NOT_SHOWN_RE.sub("", body or "").splitlines()
    for row, line in enumerate(lines):
        for match in PICTURE_RE.finditer(line):
            alt, src = match.group(1) or "", match.group(2)
            if not src:
                attributes = {name.lower(): html.unescape(double or single)
                              for name, double, single in IMG_ATTRIBUTE_RE.findall(match.group(3) or "")}
                src, alt = attributes.get("src", "").strip(), attributes.get("alt", "")
            if not _asset_request_url(src, repository) or any(item["src"] == src for item in found):
                continue
            column = line[:match.start()].strip().removeprefix("|").count("|")
            found.append({"src": src, "alt": alt.strip(), "heading": _table_heading(lines, row, column)})
            if len(found) == PICTURES_MAX:
                return found
    return found


def approved(detail: dict[str, Any]) -> bool:
    """Whether GitHub counts the PR approved, as pr-status.js prApproved says."""
    if detail.get("reviewDecision"):
        return detail["reviewDecision"] == "APPROVED"
    outcomes = [reviewer.get("outcome") for reviewer in detail.get("reviewers") or []]
    return "approved" in outcomes and "changes_requested" not in outcomes


def _matching_row(raw: dict[str, Any], row: dict[str, Any] | None) -> dict[str, Any] | None:
    """`row` when it describes the PR as `raw` read it: same state, last
    change and head commit. A row taken before the PR moved matches nothing."""
    commits = raw.get("commits") or []
    head = commits[-1].get("oid") if commits and isinstance(commits[-1], dict) else None
    if row and row.get("updatedAt") == raw.get("updatedAt") and row.get("state") == raw.get("state") \
            and row.get("headOid") == head:
        return row
    return None


def fetch(url: str, cwd: str | None = None, now: float | None = None,
          light_rows: Callable[[], dict[str, Any]] | None = None) -> dict[str, Any]:
    """The panel's read of the PR at `url`. `light_rows` gives the Pull
    requests list's rows by PR key ({} when that list is old or off): while
    the row still matches the last full read and CI is not running, that
    read is kept without asking GitHub, for up to FULL_READ_SECONDS."""
    match = PULL_URL_RE.fullmatch(url or "")
    if not match:
        raise PullRequestError(400, "not a pull request URL")
    now = time.time() if now is None else now
    with _lock:
        hit = _cache.get(url)
        if hit and now - hit[0] < CACHE_SECONDS:
            return hit[1]
        pending = _reading.get(url)
        if pending is None:
            flight = _reading[url] = Future()
    if pending is not None:
        return pending.result()
    try:
        entry = _read_detail(url, match, cwd, now, light_rows, hit)
        with _lock:
            # A relay or a manual refresh can retire this read while gh runs.
            if _reading.get(url) is flight:
                keep_recent(_cache, url, entry, CACHE_LIMIT)
        flight.set_result(entry[1])
        return entry[1]
    except BaseException as error:
        flight.set_exception(error)
        raise
    finally:
        with _lock:
            if _reading.get(url) is flight:
                del _reading[url]


def _read_detail(url, match, cwd, now, light_rows, hit):
    row = (light_rows() if light_rows else {}).get(key_for_url(url))
    read_at, matched = hit[2:4] if hit and len(hit) == 4 else (None, None)
    # GitHub works mergeability out after a push or a base move, neither of
    # which the list's row shows, so an UNKNOWN read is never kept that long.
    if row and row == matched and row.get("checkStatus") != "pending" and now - read_at < FULL_READ_SECONDS \
            and "UNKNOWN" not in (hit[1].get("mergeable"), hit[1].get("mergeState")):
        return now, hit[1], read_at, matched
    env = dict(os.environ, GH_PROMPT_DISABLED="1", GIT_TERMINAL_PROMPT="0")
    integrations.note("run-pr-panel")
    gh = settings_backup.gh_path() or "gh"
    review_read = zerohands_review.read_ahead(match.group(1), match.group(2), now)
    try:
        result = subprocess.run(
            [gh, "pr", "view", url, "--json", FIELDS],
            cwd=cwd if cwd and os.path.isdir(cwd) else None, env=env,
            capture_output=True, text=True, timeout=15, check=False)
    except FileNotFoundError:
        raise PullRequestError(502, github_cli.GH_MISSING_ERROR) from None
    except (OSError, subprocess.SubprocessError):
        raise PullRequestError(502, "couldn't run gh") from None
    if result.returncode != 0:
        combined = "\n".join(part for part in (result.stderr, result.stdout) if part)
        auth_error = github_cli.auth_error_message(combined)
        if auth_error:
            raise PullRequestError(502, auth_error)
        lines = (result.stderr or "").strip().splitlines()
        raise PullRequestError(502, lines[-1] if lines else "gh pr view failed")
    try:
        raw = json.loads(result.stdout)
        detail = normalize(raw, url)
    except (ValueError, AttributeError, TypeError):
        raise PullRequestError(502, "gh returned an unreadable pull request") from None
    review_read.join()
    try:
        detail["zerohands"] = zerohands_review.status(detail["repository"], detail["number"],
                                                      raw.get("reviews"), now, labels=detail["labels"],
                                                      head=detail["headOid"])
    except Exception:  # the Zerohands row is extra: never let it cost the panel its PR
        detail["zerohands"] = None
    return now, detail, now, _matching_row(raw, row)


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def _gh_token() -> str:
    env = dict(os.environ, GH_PROMPT_DISABLED="1")
    integrations.note("run-pr-panel")
    gh = settings_backup.gh_path() or "gh"
    try:
        result = subprocess.run([gh, "auth", "token", "--hostname", "github.com"],
                                env=env, capture_output=True, text=True, timeout=10, check=False)
    except FileNotFoundError:
        raise PullRequestError(502, github_cli.GH_MISSING_ERROR) from None
    except (OSError, subprocess.SubprocessError):
        raise PullRequestError(502, "couldn't run gh") from None
    token = result.stdout.strip()
    if result.returncode != 0 or not token:
        raise PullRequestError(502, github_cli.GH_SIGNED_OUT_ERROR)
    return token


def fetch_asset(src: str, opener: Any = None, repository: str = "") -> tuple[bytes, str]:
    """One image or video a PR body shows, read as the gh user: an attachment,
    or an image in ``repository``, the PR's own. GitHub
    answers with a short-lived signed storage URL, which must be fetched
    without the token: the storage host refuses a request carrying both."""
    source = _asset_request_url(src, repository)
    if not source:
        raise PullRequestError(400, "not a GitHub attachment URL")
    opener = opener or urllib.request.build_opener(_NoRedirect)
    request = urllib.request.Request(source, headers={"Authorization": f"token {_gh_token()}"})
    try:
        response = opener.open(request, timeout=15)
    except urllib.error.HTTPError as error:
        location = error.headers.get("Location") if error.headers else None
        if error.code not in (301, 302, 303, 307, 308) or not location:
            raise PullRequestError(404 if error.code == 404 else 502,
                                   f"GitHub answered {error.code}") from None
        redirect = urllib.parse.urlsplit(location)
        if redirect.scheme.lower() != "https" or not redirect.netloc:
            raise PullRequestError(502, "GitHub redirected to an unsupported URL") from None
        try:
            response = opener.open(urllib.request.Request(location), timeout=15)
        except (urllib.error.URLError, OSError):
            raise PullRequestError(502, "couldn't download the attachment") from None
    except (urllib.error.URLError, OSError):
        raise PullRequestError(502, "couldn't reach GitHub") from None
    with response:
        content_type = (response.headers.get("Content-Type") or "").split(";")[0].strip().lower()
        body = response.read(ASSET_MAX_BYTES + 1)
    canonical = ALLOWED_ASSET_TYPES.get(content_type)
    if not canonical:
        raise PullRequestError(415, "the attachment type is not allowed")
    if len(body) > ASSET_MAX_BYTES:
        raise PullRequestError(413, "the attachment is too large")
    if ACTIVE_ASSET_SNIFF_RE.match(body[:512]):
        raise PullRequestError(415, "the attachment contains active content")
    return body, canonical


PR_LINK_RE = re.compile(r"https://github\.com/([\w.-]+)/([\w.-]+)/pull/(\d+)")
LINEAR_LINK_RE = re.compile(r"https://linear\.app/([\w-]+)/issue/([A-Za-z]{2,10}-\d{1,6})\b")
LINEAR_REF_RE = re.compile(r"^[a-z]{2,10}-\d{1,6}$", re.I)


def forget(keys: set[str]) -> None:
    """Drop the cached reads of these PRs (keyed like key_for_url), so the
    panel's next read asks GitHub: a relay said they changed."""
    with _lock:
        for url in _cache.keys() | _reading.keys():
            if key_for_url(url) in keys:
                _cache.pop(url, None)
                _reading.pop(url, None)


class _Run(NamedTuple):
    project: str
    title: str
    branch: str | None
    harness: str | None
    status: str | None
    review: dict | None
    waiting: bool
    links: tuple[str, ...]
    recorded: bool


def _pr_run(path):
    """Keep just the PR fields. Only a local review needs its full launch and turn details."""
    meta = read_json(path)
    if not isinstance(meta, dict):
        return None
    project = meta.get("mainRepoPath") or meta.get("repoPath")
    review = meta.get("route") == "local-review"
    urls = linked_urls(meta)
    return _Run(
        project=project if isinstance(project, str) else "",
        title=meta.get("title") or "",
        branch=meta.get("branch") if isinstance(meta.get("branch"), str) else None,
        harness=meta.get("harness") if isinstance(meta.get("harness"), str) else None,
        status=meta.get("status"),
        review=meta if review else None,
        waiting=not review and not urls and meta.get("phase") in SHIP_GATE_PHASES and meta.get("status") == "awaiting-gate",
        links=tuple(key for url in urls if (key := key_for_url(url))),
        recorded=bool(urls and _recorded_urls(meta)))


_PR_RUNS = FileCache(_pr_run, limit=16384)


def pr_runs(runs_dir):
    """One stat per run on a warm read. Always list the folder to see arrivals and removals."""
    try:
        with os.scandir(runs_dir) as entries:
            visible = [entry for entry in entries if not entry.name.startswith(".")]
    except OSError:
        return
    for entry in visible:
        try:
            key, run = _PR_RUNS.read_with_key(os.path.join(entry.path, "meta.json"))
        except (OSError, ValueError):
            continue
        if run is not None:
            yield entry, key[3] / 1e9, run


def runs_linking(runs_dir: str | os.PathLike[str], keys: set[str]) -> list[str]:
    """The runs whose linked pull requests include any of ``keys``."""
    return sorted(entry.name for entry, _, run in pr_runs(runs_dir)
                  if run.links and not keys.isdisjoint(run.links))


def iso(epoch: float | None) -> str | None:
    if epoch is None:
        return None
    return datetime.fromtimestamp(float(epoch), timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def pr_key(owner_repo: str, number: int | str) -> str:
    return "%s#%s" % (owner_repo.lower(), int(number))


def key_for_url(url: str | None) -> str | None:
    match = PR_LINK_RE.search(url or "")
    return pr_key(match[1] + "/" + match[2], match[3]) if match else None


LINEAR_SETTINGS = "linearConflictChecks"
LINEAR_WORKSPACE_RE = re.compile(r"[\w-]{1,64}")


def save_linear_workspace(config, workspace):
    """Keep the workspace under this plugin, and drop Pull requests' old copy."""
    section = dict(config.get(LINEAR_SETTINGS) or {}) if isinstance(config.get(LINEAR_SETTINGS), dict) else {}
    if workspace:
        section['workspace'] = workspace
    else:
        section.pop('workspace', None)
    if section:
        config[LINEAR_SETTINGS] = section
    else:
        config.pop(LINEAR_SETTINGS, None)
    old = config.get('prManager')
    if isinstance(old, dict) and 'linearWorkspace' in old:
        config['prManager'] = {key: value for key, value in old.items() if key != 'linearWorkspace'}
    return config


def configured_linear_workspace(config: Any) -> str | None:
    """The workspace saved on the Linear conflict checks plugin's settings
    page, else the one Pull requests kept before that page existed."""
    for section, key in ((LINEAR_SETTINGS, "workspace"), ("prManager", "linearWorkspace")):
        raw = config.get(section) if isinstance(config, dict) else None
        value = raw.get(key) if isinstance(raw, dict) else None
        if isinstance(value, str) and value.strip():
            return value.strip()
    return None


def runs_linear_workspace(config: Any, metas: Any) -> str | None:
    """The configured workspace, else the one a Linear-launched run recorded."""
    configured = configured_linear_workspace(config)
    if configured:
        return configured
    for meta in metas:
        url = meta.get("sourceUrl") if isinstance(meta, dict) else None
        match = LINEAR_LINK_RE.match(url) if isinstance(url, str) else None
        if match:
            return match[1]
    return None


def run_ticket(meta: dict[str, Any], read_start_prompt: Callable[[], str | None], workspace: str | None) -> dict[str, Any] | None:
    """The run's Linear ticket as {ref, url}: its recorded source link, else a
    Linear source key or the branch's `<author>/<ref>/...` slot. Runs launched
    before sourceUrl was recorded keep the link in their start prompt."""
    source_url = meta.get("sourceUrl")
    linked = LINEAR_LINK_RE.match(source_url) if isinstance(source_url, str) else None
    if linked:
        return {"ref": linked[2].upper(), "url": "https://linear.app/%s/issue/%s" % (linked[1], linked[2].upper())}
    source_ref = meta.get("sourceRef")
    segment = meta.get("branch").split("/") if isinstance(meta.get("branch"), str) else []
    if meta.get("source") == "linear" and isinstance(source_ref, str) and LINEAR_REF_RE.match(source_ref):
        ref = source_ref.upper()
    elif len(segment) > 2 and LINEAR_REF_RE.match(segment[1]):
        ref = segment[1].upper()
    else:
        return None
    for match in LINEAR_LINK_RE.finditer(read_start_prompt() or ""):
        if match[2].upper() == ref:
            workspace = match[1]
            break
    return {"ref": ref, "url": "https://linear.app/%s/issue/%s" % (workspace, ref) if workspace else None}


def run_review_posts(urls: list[str], posts: dict[str, Any]) -> list[dict[str, Any]]:
    """The Slack review post of each PR a run links, in link order. PRs with
    no post in the channel are left out."""
    result = []
    for url in urls:
        post = posts.get(key_for_url(url) or "")
        if post and post.get("permalink"):
            item = {"prUrl": url, "channel": post["channel"],
                    "permalink": post["permalink"], "state": post["state"]}
            if post.get("postedAt"):
                item["postedAt"] = post["postedAt"]
            if post.get("by"):
                item["by"] = post["by"]
            result.append(item)
    return result


def review_ask_state(open_urls: Iterable[str], posts: list[dict[str, Any]] | None) -> str | None:
    """How far the Slack review asks for a run's open PRs have got: "waiting"
    until someone reacts to one, then "picked-up". None when none is posted, so
    a post about a PR that already merged says nothing about the others."""
    keys = {key_for_url(url) for url in open_urls if isinstance(url, str)}
    states = {post["state"] for post in posts or [] if key_for_url(post["prUrl"]) in keys}
    if not states:
        return None
    return "waiting" if states == {"waiting"} else "picked-up"


def review_pr_key(meta: dict[str, Any]) -> str | None:
    """The key_for_url of a local review run's PR, else None."""
    if not isinstance(meta, dict) or meta.get("route") != "local-review":
        return None
    review = meta.get("review")
    url = review.get("prUrl") if isinstance(review, dict) else None
    return key_for_url(url) if isinstance(url, str) else None


def waiting_review_key(meta: dict[str, Any]) -> str | None:
    """The PR key of a review card still on Ready or Needs you: a finished
    review at its gate with no review posted from Orc."""
    key = review_pr_key(meta)
    if key is None or meta.get("status") != "awaiting-gate" or meta["review"].get("posted"):
        return None
    return key


def review_outcome(meta: dict[str, Any], outcomes: dict[str, str]) -> str | None:
    """How a local review run's PR settled on GitHub ("approved", "merged"
    or "closed"), from the Pull requests plugin's review_outcomes."""
    key = review_pr_key(meta)
    return outcomes.get(key) if key else None


RUN_STAMP = re.compile(r"-(\d{8}-\d{4})(?:-(\d+))?$")


def run_started(name: str, mtime: float) -> float:
    """When a run started, from the local time in its id, else when its
    meta.json last changed."""
    stamp = RUN_STAMP.search(name)
    if stamp:
        try:
            return time.mktime(time.strptime(stamp[1], "%Y%m%d-%H%M"))
        except (ValueError, OverflowError):
            pass
    return mtime


def runs_ready_to_open(runs_dir: str | os.PathLike[str],
                       accept_project: Callable[[str], bool] | None = None, *, runs=None) -> list[dict[str, Any]]:
    """Orc runs here waiting at the Ship gate with a PR body written and no
    PR opened yet, newest first."""
    rows = []
    for entry, mtime, run in pr_runs(runs_dir) if runs is None else runs:
        if not run.waiting:
            continue
        gate = next(iter(pr_bodies(entry.path)), None)
        if gate is None:
            continue
        if accept_project is not None and not accept_project(run.project):
            continue
        rows.append({"runId": entry.name, "title": run.title or entry.name,
                     "project": os.path.basename(run.project.rstrip("/")), "projectPath": run.project,
                     "branch": run.branch,
                     "gate": os.path.relpath(gate, entry.path).replace(os.sep, "/"),
                     "updatedAt": iso(mtime)})
    return sorted(rows, key=lambda row: row["updatedAt"], reverse=True)


def review_branch(number: int | str) -> str:
    return "orc-review/pr-%d" % int(number)


# A run nested under the run that built a PR reads that run first. Feedback
# cards and the Pull requests page's Resolve the conflict button send
# it, and a launch whose parent run is gone strips it again.
BUILT_RUN_FOLLOW_UP = ("This follows up run %s, which built the pull request: read ~/.orc/runs/%s first for "
                       "its context. ")


def conflict_prompt(pr: dict[str, Any]) -> str:
    """What a run resolving `pr`'s merge conflict with its base is told.
    Conflict cards and the PR page's Resolve the conflict button send
    the same words, so both routes behave the same."""
    base = pr.get("baseRef") or "the base branch"
    return ("Resolve the merge conflict between %s and %s on pull request %s (\"%s\"): merge origin/%s "
            "into the branch, resolve each conflict keeping both sides' intent, run the repository's "
            "checks and stop before pushing." % (pr.get("headRef") or "the branch", base, pr["url"],
                                                 pr["title"], base))


def conflict_run_prompt(pr: dict[str, Any]) -> str:
    """The whole prompt for a run resolving `pr`'s conflict: the follow-up
    line naming the run that built it, when one did, then conflict_prompt.
    The PR page's button starts a run with it and a Do next row puts it in
    the composer, so both say the same."""
    built = pr.get("orcRun") or {}
    # A local review did not build the PR, so it has no context to hand on.
    parent = None if built.get("review") else built.get("runId")
    return (BUILT_RUN_FOLLOW_UP % (parent, parent) if parent else "") + conflict_prompt(pr)


def review_where(number: int | str, base_ref: str) -> str:
    """Where a PR review finds the PR: without the base, init falls
    back to origin/HEAD, the wrong diff for a stacked PR."""
    return "It is checked out here on branch %s; compare it against origin/%s." % (review_branch(number), base_ref)
