"""The pull request a single-repository run already has."""

import json
import os
from pathlib import Path
import re
import subprocess
from urllib.parse import quote

import integrations

GITHUB_PULL_URL_RE = re.compile(r"https://github\.com/[^/]+/[^/]+/pull/\d+")
# A PR link as people paste it: a tab of the PR (/files) or a query still names it.
PASTED_PULL_URL_RE = re.compile(
    r"https://github\.com/([\w.-]+)/([\w.-]+)/pull/(\d+)(?:/[\w/-]*)?(?:[?#]\S*)?")
GH_TIMEOUT = 20


def github_repo(remote):
    """The owner/name a GitHub remote URL points at, or None."""
    match = re.fullmatch(r"(?:https://github\.com/|git@github\.com:|ssh://git@github\.com/)([\w.-]+/[\w.-]+?)(?:\.git)?/?", remote or "")
    return match[1] if match else None


def checked_pr_link(repo, branch, url):
    """(canonical PR URL, None) when `url` can be the PR of the run delivering
    `branch` from `repo`, else (None, why not).

    It reads only the checkout, never GitHub: the session looks the PR up and
    fetches its branch itself, and delivery checks with GitHub that the PR is
    still open on this branch before it pushes anything."""
    match = PASTED_PULL_URL_RE.fullmatch((url or "").strip())
    if not match:
        return None, "%s is not a GitHub pull request link" % url
    owner, name, number = match.groups()
    canonical = "https://github.com/%s/%s/pull/%s" % (owner, name, number)
    git = ["git", "-C", os.path.expanduser(str(repo))]
    origin = subprocess.run([*git, "remote", "get-url", "origin"],
                            capture_output=True, text=True, check=False)
    slug = github_repo(origin.stdout.strip()) if origin.returncode == 0 else None
    if not slug:
        return None, "this project's origin is not a GitHub repository"
    if slug.casefold() != ("%s/%s" % (owner, name)).casefold():
        return None, "PR #%s belongs to %s/%s, not this project's %s" % (number, owner, name, slug)
    tracked = subprocess.run(
        [*git, "rev-parse", "--verify", "--quiet", "refs/remotes/origin/%s^{commit}" % branch],
        capture_output=True, text=True, check=False)
    if tracked.returncode != 0:
        return None, ("branch %s is not on origin in this checkout, so it is not PR #%s's "
                      "branch: Orc pushes to a PR only from the PR's own branch. Fetch that "
                      "branch (`git fetch origin <headRefName>`) if it is this one"
                      % (branch, number))
    return canonical, None


def linked_pr_url(meta):
    """The PR a single-repository run already has, or None.

    Two ways to have one: a step recorded it (`prUrl`/`prUrls`), or the run was
    *seeded from* it (`source: "pr"` — the route that fixes an open PR's review
    comments and works on that PR's own branch). The second kind never reaches
    `prUrl`, and offering to create a PR there pushes and then dies in
    `gh pr create`, because the branch already has one.

    Grouped/manifest delivery reconciles its own per-repository PRs and is never
    this."""
    if meta.get("delivery") is not None:
        return None
    repositories = meta.get("repositories")
    if isinstance(repositories, list) and len(repositories) > 1:
        return None
    urls = meta.get("prUrls") if isinstance(meta.get("prUrls"), list) \
        else [meta.get("prUrl")]
    for url in urls:
        if isinstance(url, str) and url.startswith(("http://", "https://")):
            return url
    source = meta.get("sourceUrl")
    return source if meta.get("source") == "pr" and isinstance(source, str) \
        and GITHUB_PULL_URL_RE.fullmatch(source) else None


def open_pr_for_branch(repo, branch):
    """The open same-repository PR whose head is `branch`, or None.

    A branch Orc created for the run has no remote-tracking ref until its first
    push, and a branch with no remote ref has no PR, so that case never reaches
    GitHub. Any gh failure reads as no PR: the caller then offers Open PR, which
    is what it offered before this lookup existed."""
    if not isinstance(repo, str) or not isinstance(branch, str) or not branch.strip():
        return None
    repo, branch = os.path.expanduser(repo), branch.strip()
    try:
        tracked = subprocess.run(
            ["git", "-C", repo, "rev-parse", "--verify", "--quiet",
             "refs/remotes/origin/%s^{commit}" % branch],
            capture_output=True, timeout=5, check=False)
        if tracked.returncode != 0:
            return None
        return query_open_pr(repo, branch)
    except (OSError, subprocess.SubprocessError, ValueError):
        return None


# Delivery and the run checks read PRs over GitHub's REST API, never GraphQL:
# the Pull requests screen spends the GraphQL hour, and a push must not wait
# for it to reset. REST has its own hourly limit.
def open_prs_endpoint(branch, slug=None):
    """The REST listing of open PRs whose head is `branch`. Without `slug`, gh
    fills {owner}/{repo} from the checkout's origin."""
    owner = slug.split("/", 1)[0] if slug else "{owner}"
    return "repos/%s/pulls?state=open&per_page=10&head=%s:%s" % (
        slug or "{owner}/{repo}", owner, quote(branch, safe=""))


def same_repo_heads(rows):
    """(head branch, link) of each listed PR whose head is in the PR's own
    repository, from GitHub's REST answer. Forks are never a run's PR."""
    if not isinstance(rows, list):
        raise ValueError("GitHub returned an invalid PR list")
    heads = []
    for row in rows:
        head = row.get("head") if isinstance(row, dict) else None
        base = row.get("base") if isinstance(row, dict) else None
        if not (isinstance(head, dict) and isinstance(base, dict)) or not isinstance(head.get("ref"), str):
            continue
        head_repo, base_repo = head.get("repo"), base.get("repo")
        same = (isinstance(head_repo, dict) and isinstance(base_repo, dict)
                and isinstance(head_repo.get("full_name"), str)
                and head_repo["full_name"].casefold() == str(base_repo.get("full_name") or "").casefold())
        url = row.get("html_url")
        if same and isinstance(url, str) and GITHUB_PULL_URL_RE.fullmatch(url):
            heads.append((head["ref"], url))
    return heads


def same_repo_head_urls(rows, branch):
    """The links of the listed PRs whose head is `branch` in the PR's own
    repository, from GitHub's REST answer."""
    return [url for ref, url in same_repo_heads(rows) if ref == branch]


def _pull_parts(url):
    match = PASTED_PULL_URL_RE.fullmatch((url or "").strip())
    if not match:
        raise ValueError("%s is not a GitHub pull request link" % url)
    return match.groups()


def pr_endpoint(url):
    """The REST path of the PR at `url`."""
    return "repos/%s/%s/pulls/%s" % _pull_parts(url)


def comments_endpoint(url):
    """The REST path that posts a conversation comment on the PR at `url`:
    GitHub keeps those on the PR's issue."""
    return "repos/%s/%s/issues/%s/comments" % _pull_parts(url)


def pr_fields(data):
    """state, headRefName, headRefOid and body of a PR from GitHub's REST
    answer, named and valued as `gh pr view --json` gives them."""
    if not isinstance(data, dict):
        raise ValueError("GitHub returned an invalid pull request")
    head = data.get("head") if isinstance(data.get("head"), dict) else {}
    state = "MERGED" if data.get("merged_at") else str(data.get("state") or "").upper()
    return {"state": state, "headRefName": head.get("ref"), "headRefOid": head.get("sha"),
            "body": data.get("body") or ""}


def _gh_api(repo, endpoint):
    """GitHub's REST answer at `endpoint`, counted as a run check. Raises
    CalledProcessError when gh fails, so the caller can read a refusal."""
    integrations.note("run-prs")
    result = subprocess.run(["gh", "api", endpoint], cwd=repo,
                            env=dict(os.environ, GH_PROMPT_DISABLED="1"),
                            capture_output=True, text=True, timeout=GH_TIMEOUT, check=True)
    return json.loads(result.stdout)


def query_open_pr(repo, branch, slug=None):
    from github_provider import enabled
    if not enabled():
        return None
    matches = same_repo_head_urls(_gh_api(repo, open_prs_endpoint(branch, slug)), branch)
    if len(matches) > 1:
        raise ValueError("multiple open PRs use the run branch")
    return next(iter(matches), None)


# One page of a repository's open PRs, the most GitHub's REST API gives.
OPEN_PRS_PAGE = 100


def list_open_prs(repo, slug, max_pages):
    """(links by head branch, complete, pages read) for `slug`'s open
    same-repository PRs, read a page at a time and at most `max_pages` pages.
    `complete` is False when more pages remain: a branch missing from that
    listing may still have a PR. None when the GitHub switch is off."""
    from github_provider import enabled
    if not enabled():
        return None
    by_branch = {}
    for page in range(1, max_pages + 1):
        rows = _gh_api(repo, "repos/%s/pulls?state=open&per_page=%d&page=%d"
                       % (slug, OPEN_PRS_PAGE, page))
        for ref, url in same_repo_heads(rows):
            by_branch.setdefault(ref, []).append(url)
        if len(rows) < OPEN_PRS_PAGE:
            return by_branch, True, page
    return by_branch, False, max_pages


def can_link(meta):
    """True for a single-repository run that has no PR linked yet."""
    repositories = meta.get("repositories")
    return (meta.get("delivery") is None and not linked_pr_url(meta)
            and not (isinstance(repositories, list) and len(repositories) > 1))


def branch_pr_to_link(meta):
    """The open PR to record on a run that has none linked yet, or None."""
    if not can_link(meta):
        return None
    return open_pr_for_branch(meta.get("repoPath"), meta.get("branch"))


# A finished run has nothing left to push, and a merge in flight owns the run.
UNLINKABLE_STATUSES = {"complete", "merged", "merged-to-parent", "cancelled",
                       "merging", "merging-to-parent"}


def record_branch_pr(run_dir, branch, url):
    """Link the open PR that Orc found on a run's branch before Ship, so Ship
    offers Push to PR from the start instead of Open PR. True when recorded;
    False, writing nothing, when the run has moved on since it was read."""
    from run_lifecycle import Snapshot, locked_run, write_locked

    path = Path(run_dir) / "meta.json"
    try:
        with locked_run(path.parent):
            meta = Snapshot(json.loads(path.read_bytes()))
            if (meta.get("branch") != branch or meta.get("status") in UNLINKABLE_STATUSES
                    or meta.get("outcome") or not can_link(meta)):
                return False
            meta["prUrl"] = url
            meta["prUrls"] = [url]
            write_locked(path, meta, caller="orc-ui delivery status")
            return True
    except (OSError, ValueError):
        return False


def cli_delivery_supported(meta):
    return (meta.get("lifecycleVersion") == 4 and len(meta.get("prUrls") or []) <= 1
            and meta.get("delivery") is None and len(meta.get("repositories") or []) <= 1
            and meta.get("route") not in {"orchestration-worker", "local-review",
                                          "meeting-prep", "evals", "planning-session"})
