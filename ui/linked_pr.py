"""The pull request a single-repository run already has."""

from datetime import datetime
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


def _amp_repo(repo):
    remote = subprocess.run(["git", "remote", "get-url", "origin"], cwd=repo, capture_output=True,
                            text=True, timeout=5, check=True).stdout.strip()
    slug = github_repo(remote)
    if not slug and not os.path.isabs(remote):
        raise ValueError()
    return slug


def _amp_branches(repo, slug, branch):
    endpoint = "repos/%s/pulls?state=all&head=%s:%s" % (slug, slug.split("/")[0], quote(branch, safe=""))
    rows = _gh_api(repo, endpoint)
    if not isinstance(rows, list) or not all(isinstance(row, dict) for row in rows):
        raise ValueError()
    return rows


def _amp_branch(repo, slug, branch, *, reported_head=None):
    rows = _amp_branches(repo, slug, branch)
    if reported_head and len(rows) > 1:
        # A branch can be reused. Refuse to guess between indistinguishable
        # PRs, and keep the stricter single-PR rule for the write path.
        rows = [row for row in rows if row["head"]["sha"] == reported_head]
        if len(rows) != 1:
            return None
    if not rows:
        return None
    pull, = rows
    return pull


def _amp_identity(pull, slug, base, *, observing=False):
    """The target and both repositories matter, including after a branch is deleted."""
    number = pull["number"]
    if type(number) is not int or number <= 0:
        return False
    url = "https://github.com/%s/pull/%d" % (slug, number)
    repos = (pull["head"]["repo"], pull["base"]["repo"])
    return (base and pull["base"]["ref"] == base
            and isinstance(pull["head"]["ref"], str) and pull["head"]["ref"]
            and all(repo and repo["full_name"].casefold() == slug.casefold() for repo in repos)
            and GITHUB_PULL_URL_RE.fullmatch(pull["html_url"])
            and (pull["html_url"] == url or observing and pull["html_url"].casefold() == url.casefold()))


def amp_pull(repo, branch, head, base, *, approved=None):
    """Look up the original branch even when Orc had to choose another local name."""
    try:
        slug = _amp_repo(repo)
        if not slug:
            return None
        pull = _amp_branch(repo, slug, branch)
        if pull is None:
            return None
        if (pull["state"] == "open" and pull["head"]["ref"] == branch and _amp_identity(pull, slug, base)
                and pull["head"]["sha"] in ({head, approved} if approved else {head})):
            return pull["html_url"]
    except (OSError, subprocess.SubprocessError, ValueError, TypeError, AttributeError, KeyError) as error:
        raise ValueError("Cannot verify the Amp PR. Check GitHub access and the original branch.") from error
    raise ValueError("Amp PR changed, closed or merged. Check the base, branch and commit before continuing.")


def _amp_commit(commit, thread_url):
    """Only a distinct trailer in the final Git trailer block names the thread."""
    message = commit["commit"]["message"].replace("\r\n", "\n").rstrip()
    _, separator, block = message.rpartition("\n\n")
    lines = block.splitlines()
    if not separator or not all(re.fullmatch(r"[\w-]+: .+", line) for line in lines):
        return False
    return [line for line in lines if line.startswith("Amp-Thread-ID:")] == ["Amp-Thread-ID: " + thread_url]


def _amp_number(repo, slug, number):
    if type(number) is not int or number <= 0:
        return None
    try:
        pull = _gh_api(repo, "repos/%s/pulls/%d" % (slug, number))
    except subprocess.CalledProcessError as error:
        if "(HTTP 404)" in str(error.stderr):
            return None  # A link in the reply can point at a missing PR.
        raise
    return pull if pull["number"] == number else None


def _amp_candidates(repo, slug, thread_url, number, report, synced):
    """Try the cheap hints first. None of them, even a PR link, is proof."""
    if report:
        yield _amp_branch(repo, slug, report["branch"], reported_head=report["head"])
    if number:
        yield _amp_number(repo, slug, number)

    # A branch can disappear after merge. GitHub still associates the
    # commit with its PR, even for older launches without an accessible thread.
    def associated(sha):
        rows = _gh_api(repo, "repos/%s/commits/%s/pulls" % (slug, sha))
        if not isinstance(rows, list):
            raise ValueError()
        if len(rows) > 1:
            rows = [row for row in rows if row["head"]["sha"] == sha]
        return rows[0] if len(rows) == 1 else None

    def search(where, terms=""):
        query = quote('repo:%s %s"%s"' % (slug, terms, thread_url.rsplit("/", 1)[-1]))
        results = _gh_api(repo, "search/%s?q=%s&per_page=10" % (where, query))
        if results.get("incomplete_results") or not isinstance(results["items"], list):
            raise ValueError()
        return results["items"]

    if re.fullmatch("[0-9a-f]{40}", synced):
        yield associated(synced)
    for item in search("commits"):
        sha = item["sha"]
        # A squash may have moved the trailer into the middle of its
        # message. It can locate a PR, never prove which thread made it.
        if not re.fullmatch("[0-9a-f]{40}", sha) or thread_url not in item["commit"]["message"]:
            continue
        yield associated(sha)
    # A closed, unmerged tip may never appear on the default branch. A PR
    # description can locate a candidate, but cannot establish its identity.
    for item in search("issues", "is:pr in:body "):
        yield _amp_number(repo, slug, item["number"])


def _amp_proof(repo, slug, pull, thread_url, report, synced):
    """Only a commit on this PR can prove its connection to the launch."""
    head = pull["head"]["sha"]
    if not re.fullmatch("[0-9a-f]{40}", head):
        return False
    expected = report and report["head"]
    if not expected or expected == head:
        if head == synced:
            return True
        tip = _gh_api(repo, "repos/%s/commits/%s" % (slug, head))
        if tip["sha"] != head:
            return False
        if _amp_commit(tip, thread_url):
            return True
    # GitHub's Update branch or a later human fix can sit above Amp's
    # commit. Require the same tip across reads and the exact reported SHA
    # when present. Do not search unrelated ancestors on the base branch.
    endpoint = "repos/%s/pulls/%d/commits?per_page=100" % (slug, pull["number"])
    commits = []
    for page in range(1, 4):
        rows = _gh_api(repo, endpoint if page == 1 else endpoint + "&page=%d" % page)
        if not isinstance(rows, list):
            raise ValueError()
        commits.extend(rows)
        if len(rows) < 100 or rows[-1]["sha"] == head:
            break
    if not commits or commits[-1]["sha"] != head:
        raise ValueError()
    return any(re.fullmatch("[0-9a-f]{40}", item["sha"]) and (not expected or item["sha"] == expected)
               and (item["sha"] == synced or _amp_commit(item, thread_url)) for item in commits[:-1])


def _amp_state(pull):
    if pull["state"] == "closed":
        merged = pull["merged_at"] is not None
        if merged and not datetime.fromisoformat(pull["merged_at"].replace("Z", "+00:00")).tzinfo:
            raise ValueError()
        if pull.get("merged", merged) is not merged:
            raise ValueError()
        return "merged" if merged else "closed"
    if pull["state"] == "open" and not pull.get("merged_at") and not pull.get("merged"):
        return "open"
    raise ValueError()


def amp_outcome(repo, origin, base, thread_url, *, number=None, report=None, synced=""):
    """Verified (state, number) for display only, never a PR to update or ship."""
    slug = github_repo(origin)
    if not slug:
        return None
    try:
        if slug.casefold() != (_amp_repo(repo) or "").casefold():
            return None
        seen = set()
        for pull in _amp_candidates(repo, slug, thread_url, number, report, synced):
            if pull is None or pull["number"] in seen:
                continue
            seen.add(pull["number"])
            if not _amp_identity(pull, slug, base, observing=True):
                continue
            if report and pull["head"]["ref"] != report["branch"]:
                continue
            if _amp_proof(repo, slug, pull, thread_url, report, synced):
                break
        else:
            return None
        return _amp_state(pull), pull["number"]
    except (OSError, subprocess.SubprocessError, ValueError, TypeError, AttributeError, KeyError) as error:
        raise ValueError("Orc could not check this task on GitHub.") from error


def _returned_pull(repo, slug, amp, base, sent_at):
    """Branch names can be reused. Never settle a run on the name alone."""
    rows = _amp_branches(repo, slug, amp["branch"])
    if len(rows) >= 30:
        raise ValueError("Incomplete GitHub branch history.")
    prior = amp.get("remote") or {}
    opened, uncertain, closed = [], [], []
    for pull in rows:
        head = pull["head"]["sha"]
        if (not _amp_identity(pull, slug, base, observing=True) or pull["head"]["ref"] != amp["branch"]
                or not re.fullmatch("[a-f0-9]{40}", head)):
            raise ValueError()
        state = _amp_state(pull)
        item = dict(url=pull["html_url"], prHead=head, state=state)
        known = (prior.get("url") == item["url"] and prior.get("prHead") == head
                 and prior.get("state") in ("open", "closed"))
        if state == "open":
            opened.append(item)
        elif state == "closed":
            if known or head == amp["head"] or len(rows) == 1:
                closed.append(item)
        elif head == amp["head"] or known:
            return item
        elif datetime.fromisoformat(pull["merged_at"].replace("Z", "+00:00")).timestamp() >= sent_at:
            if _amp_proof(repo, slug, pull, "https://ampcode.com/threads/" + amp["id"], None, amp["head"]):
                return item
            uncertain.append(dict(item, state="unconfirmed"))
    if len(opened) > 1:
        raise ValueError()
    return next(iter(opened or uncertain or closed), {})


def close_amp_pull(repo, amp, base):
    """Close only the reviewed PR. Never delete its branch or start delivery."""
    remote = amp["remote"]
    try:
        slug = _amp_repo(repo)
        number = int(_pull_parts(remote["url"])[2])
        pull = _amp_number(repo, slug, number)
        if (not pull or not _amp_identity(pull, slug, base, observing=True)
                or pull["html_url"] != remote["url"] or pull["head"]["ref"] != amp["branch"]
                or pull["head"]["sha"] != remote["prHead"] or _amp_state(pull) != "open"):
            raise ValueError()
        integrations.note("run-prs")
        result = subprocess.run(["gh", "api", "--method", "PATCH", pr_endpoint(remote["url"]), "-f", "state=closed"],
                                cwd=repo, env=dict(os.environ, GH_PROMPT_DISABLED="1"), capture_output=True,
                                text=True, timeout=GH_TIMEOUT, check=True)
        closed = json.loads(result.stdout)
        if (closed["html_url"] != remote["url"] or closed["head"]["sha"] != remote["prHead"]
                or _amp_state(closed) != "closed"):
            raise ValueError()
    except (OSError, subprocess.SubprocessError, ValueError, TypeError, AttributeError, KeyError) as error:
        raise ValueError("PR closure was not confirmed. Check the PR and refresh Ship before retrying.") from error


def amp_remote(repo, amp, base, origin, *, sent_at):
    """Observe the exact launch branch even after a rebase or branch deletion."""
    import merge_target

    branch = amp.get("branch")
    if not branch or merge_target.clean_branch(branch) != branch or not re.fullmatch("[a-f0-9]{40}", amp.get("head") or ""):
        raise ValueError("Amp no longer lists this thread. Check the linked run and its original commit.")
    try:
        slug = _amp_repo(repo)
        if (slug or "").casefold() != (github_repo(origin) or "").casefold():
            raise ValueError()
        ref = "refs/heads/" + branch
        output = subprocess.run(["git", "ls-remote", "--refs", "origin", ref], cwd=repo,
                                env=dict(os.environ, GIT_TERMINAL_PROMPT="0"), capture_output=True,
                                text=True, timeout=GH_TIMEOUT, check=True).stdout.strip()
        result = {"branchHead": None}
        if output:
            sha, name = output.split()
            if name != ref or not re.fullmatch("[a-f0-9]{40}", sha):
                raise ValueError()
            result["branchHead"] = sha
        if slug:
            result.update(_returned_pull(repo, slug, amp, base, sent_at))
        return result
    except (OSError, subprocess.SubprocessError, ValueError, TypeError, AttributeError, KeyError) as error:
        raise ValueError("Cannot verify the Amp branch and PR. Check origin and GitHub access, then retry.") from error


def record_amp_observation(meta, current):
    meta["ampThread"] = current
    if current.get("remote", {}).get("state") == "merged" and meta.get("status") in ("awaiting-gate", "escalated"):
        meta.update(status="complete", phase="done")


def amp_binding(amp):
    return {key: amp.get(key) for key in ("id", "head", "branch", "unlisted", "remote")}


def amp_manual(meta):
    amp = meta.get("ampThread") or {}
    remote = amp.get("remote") or {}
    return bool(meta.get("openedByRun") and (amp.get("unlisted") or amp_choice(meta)
                or remote.get("state") == "unconfirmed"
                or any(remote.get(key) and remote[key] != amp.get("head") for key in ("branchHead", "prHead"))))


def amp_choice(meta):
    amp = meta.get("ampThread") or {}
    remote = amp.get("remote") or {}
    if amp.get("blocked"):
        return amp["blocked"]
    if remote.get("state") == "merged":
        return "The Amp PR already merged. This local run is settled."
    if remote.get("state") == "open" and not amp.get("prHead"):
        return ("Review %s in Pull requests or choose Use local run at Ship and confirm closing the PR. "
                "Then re-verify." % remote["url"])


class AmpWorkChanged(ValueError):
    """Positive evidence of later work must survive a subsequent disappearance."""


def refresh_amp_return(run_dir, meta, base, *, review=False):
    """Check the same receipt, account and origin at review and at the last write boundary."""
    import app_plugins
    import harnesses
    from run_lifecycle import locked_run, write_locked

    run_dir = Path(run_dir)
    service = app_plugins.enabled_module(harnesses.registry(), "amp", "backend.py")
    if not hasattr(service, "check_return"):
        raise ValueError("Enable and update the Amp plugin to verify this run before shipping.")
    try:
        current = service.check_return(run_dir, meta, base)
    except AmpWorkChanged as error:
        current = dict(meta["ampThread"], blocked=str(error), unverified=True)
        current.pop("unlisted", None)
    with locked_run(run_dir):
        path = run_dir / "meta.json"
        live = json.loads(path.read_text())
        if any(live.get(key) != meta.get(key) for key in ("ampThread", "openedByRun", "phase", "status")):
            raise ValueError("The returned run changed during the Amp check. Refresh Ship.")
        if current != meta["ampThread"] or current.get("blocked"):
            record_amp_observation(live, current)
            write_locked(path, live, caller="Amp return check")
            meta.update(ampThread=current, status=live["status"], phase=live["phase"])
    if current.get("blocked"):
        raise ValueError(current["blocked"])
    if review:
        return
    if problem := amp_choice(meta):
        raise ValueError(problem)
    reviewed = json.loads((run_dir / "delivery-authority.json").read_text()).get("ampReturn")
    if reviewed != amp_binding(current):
        remote = current["remote"]
        latest = remote.get("prHead") or remote.get("branchHead") or "unavailable"
        raise ValueError("Amp changed since review (verified %s, remote %s). Refresh Ship and choose again."
                         % (current["head"][:8], latest[:8]))


def check_amp_remote(repo, meta, base, *, approved=None):
    """Compare the original PR with GitHub, including during a held import."""
    amp = meta["ampThread"]
    if not amp.get("branch"):
        raise ValueError("This older Amp report has no branch. Verify its PR before pushing.")
    url = amp_pull(repo, amp["branch"], amp.get("prHead", amp["head"]), base,
                   approved=approved if amp.get("prHead") else None)
    if url and (url != linked_pr_url(meta) or meta.get("branch") != amp["branch"]):
        raise ValueError("Amp already opened a PR. Link its branch before continuing.")
    if amp.get("prHead") and not url:
        raise ValueError("The original Amp PR is unavailable. Check GitHub.")


def verify_amp_pull(repo, meta, base, *, approved=None):
    amp = meta.get("ampThread")
    if amp:
        if amp.get("blocked") or amp.get("pending"):
            raise ValueError("The latest Amp work has not been verified. Check the thread.")
        if not (meta.get("openedByRun") and not amp.get("prHead") and amp.get("remote", {}).get("state") in ("closed", "unconfirmed")):
            check_amp_remote(repo, meta, base, approved=approved)


def query_open_pr(repo, branch, slug=None):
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
    # The Amp return flow owns late PRs, even if the local checkout kept the
    # very same branch name. Linking one here would offer to push over it.
    amp = meta.get("ampThread") or {}
    if meta.get("openedByRun") and amp.get("branch") and amp["branch"] == meta.get("branch"):
        return False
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
                                          "meeting-prep", "evals", "planning-session", "project-chat"})
