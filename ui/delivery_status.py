"""Read-only delivery observations, refreshed off the run-list request thread."""

from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import re
import subprocess
import threading
import time
from urllib.parse import urlsplit
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import integrations
from linked_pr import can_link, github_repo, linked_pr_url, list_open_prs, query_open_pr, record_branch_pr
import project_settings
import repo_state
from review_context import HOOK_GIT_ENV
import stat_cache

SHA = re.compile(r"[0-9a-fA-F]{7,64}")
REFRESH_SECONDS = 60
# GitHub allows 5,000 REST calls an hour per account, shared with everything
# the user does there, so a repository's deployments are asked about at a
# pace set by what it last answered: most projects never deploy and one call
# every half hour is enough to notice when one starts.
NO_DEPLOYMENTS_RECHECK_SECONDS = 30 * 60
FAILED_DEPLOYMENTS_RECHECK_SECONDS = 5 * 60
# A finished deployment's status rarely changes, and when a newer deployment
# replaces it, that newer one heads the list anyway.
SETTLED_STATUS_RECHECK_SECONDS = 10 * 60
SETTLED_STATES = frozenset({"success", "failure", "error", "inactive"})
POOL = ThreadPoolExecutor(max_workers=2, thread_name_prefix="delivery-status")
CACHE = {}
LOCK = threading.Lock()
_CACHE_GEN = 0
_SIG_CACHE = {}
_REPO_SIG_MEMO = {}
_DEPLOY_LISTS = {}
_DEPLOY_STATUSES = {}
# Each repository's last listing of open PRs, by owner/name, so the runs of
# its worktrees share one: {"at", "byBranch", "complete", "pages"}.
_OPEN_PR_LISTS = {}
# (commit, later commit) -> whether the later one's history holds the first
_ANCESTRY = {}
_ANCESTRY_MAX = 4096


def forget_github_reads():
    """Drop every remembered deployment list, status and PR listing. For tests."""
    with LOCK:
        _DEPLOY_LISTS.clear()
        _DEPLOY_STATUSES.clear()
        _OPEN_PR_LISTS.clear()


def cache_generation() -> int:
    with LOCK:
        return _CACHE_GEN
# Resolve once: switching runtime/current cannot change this process's code.
RUNTIME_ROOT = Path(__file__).resolve().parent.parent
RUNTIME_COMMIT = (RUNTIME_ROOT.name if RUNTIME_ROOT.parent.name == "releases"
                  and re.fullmatch(r"[0-9a-f]{40,64}", RUNTIME_ROOT.name) else None)


def run(args, cwd, timeout=8):
    env = dict(os.environ, GH_PROMPT_DISABLED="1", GIT_TERMINAL_PROMPT="0")
    for key in HOOK_GIT_ENV:
        env.pop(key, None)
    try:
        return subprocess.run(args, cwd=cwd, env=env, capture_output=True,
                              text=True, timeout=timeout)
    except (OSError, subprocess.TimeoutExpired):
        return None


def command(args, cwd, timeout=8):
    result = run(args, cwd, timeout)
    return result.stdout.strip() if result is not None and result.returncode == 0 else None


def git(repo, *args):
    return command(["git", *args], repo)


def api(repo, endpoint):
    from github_provider import component
    return component("deployments").read(repo, endpoint, run)


def web_url(value):
    if not isinstance(value, str) or any(ord(c) < 32 for c in value):
        return None
    try:
        parsed = urlsplit(value)
        return value if parsed.scheme in ("https", "http") and parsed.hostname \
            and not parsed.username and not parsed.password else None
    except ValueError:
        return None


def deployment_online(url):
    if not web_url(url):
        return False
    try:
        with urlopen(Request(url, headers={"User-Agent": "Orc-delivery-status"}), timeout=3) as response:
            return 200 <= response.status < 300
    except HTTPError as error:
        error.close()
        return False
    except (OSError, ValueError):
        return False


def deployment_rows(repo, slug, now):
    """The repository's newest deployments, asked of GitHub only once the
    last answer is due a recheck: every REFRESH_SECONDS while it has
    deployments, rarely when it has none or the call failed."""
    with LOCK:
        listed = _DEPLOY_LISTS.get(slug)
    if listed is not None:
        wait = (FAILED_DEPLOYMENTS_RECHECK_SECONDS if listed["failed"]
                else REFRESH_SECONDS if listed["rows"] else NO_DEPLOYMENTS_RECHECK_SECONDS)
        if now - listed["at"] < wait:
            return listed["rows"]
    rows = api(repo, f"repos/{slug}/deployments?per_page=20")
    with LOCK:
        if isinstance(rows, list):
            _DEPLOY_LISTS[slug] = {"at": now, "rows": rows, "failed": False}
            ids = {row.get("id") for row in rows if isinstance(row, dict)}
            for gone in [key for key in _DEPLOY_STATUSES if key[0] == slug and key[1] not in ids]:
                del _DEPLOY_STATUSES[gone]
            return rows
        # A failed read keeps the last answer it had instead of losing every badge.
        kept = listed["rows"] if listed is not None else []
        _DEPLOY_LISTS[slug] = {"at": now, "rows": kept, "failed": True}
        return kept


def deployment_status(repo, slug, deployment_id, now):
    """A deployment's newest status. A settled one is reused for a while;
    one still in progress is asked about every time."""
    key = (slug, deployment_id)
    with LOCK:
        known = _DEPLOY_STATUSES.get(key)
    if known is not None and known["status"].get("state") in SETTLED_STATES \
            and now - known["at"] < SETTLED_STATUS_RECHECK_SECONDS:
        return known["status"]
    statuses = api(repo, f"repos/{slug}/deployments/{deployment_id}/statuses?per_page=1")
    if not isinstance(statuses, list) or not statuses or not isinstance(statuses[0], dict):
        return None
    with LOCK:
        _DEPLOY_STATUSES[key] = {"at": now, "status": statuses[0]}
    return statuses[0]


_PROD_ENV_RE = re.compile(r"^production(?:$|\s*[-–—:])", re.I)


def _production_priority(environment, repo_name=None, deploy_environment=None, *, production_flag=False):
    """Rank a GitHub deployment environment for primary production selection.

    0 = explicit project setting match (exclusive when configured)
    1 = exact "Production"
    2 = "Production – <repo>" (matches the repository's own name)
    3 = any other production deployment
    None = not a production deployment (e.g. a branch preview)
    """
    env = environment.strip()
    if deploy_environment:
        return 0 if env.casefold() == deploy_environment.strip().casefold() else None
    if env.casefold() == "production":
        return 1
    if repo_name and re.fullmatch(r"production\s*(?:[-–—:]\s*|\s+)" + re.escape(repo_name), env, re.I):
        return 2
    if production_flag or _PROD_ENV_RE.match(env):
        return 3
    return None


def deployments(repo, slug, now=None, *, deploy_environment=None):
    """Newest successful deployment per environment; failed builds keep the last live one."""
    now = time.monotonic() if now is None else now
    rows = deployment_rows(repo, slug, now)
    repo_name = slug.rsplit("/", 1)[-1] if isinstance(slug, str) and "/" in slug else None
    pinned_env = deploy_environment.strip() if isinstance(deploy_environment, str) and deploy_environment.strip() else None
    if pinned_env:
        accepted = frozenset({0})
    else:
        has_preferred = any(
            isinstance(row, dict) and isinstance(row.get("environment"), str)
            and _production_priority(row["environment"], repo_name, None,
                                     production_flag=row.get("production_environment") is True) in (1, 2)
            for row in rows
        )
        accepted = frozenset({1, 2}) if has_preferred else frozenset({3})
    live, seen = [], set()
    for row in rows:
        if not isinstance(row, dict) or not isinstance(row.get("id"), int):
            continue
        environment = row.get("environment")
        if not isinstance(environment, str):
            continue
        raw_flag = row.get("production_environment") is True
        prio = _production_priority(environment, repo_name, pinned_env, production_flag=raw_flag)
        raw_prod = prio is not None or raw_flag or bool(_PROD_ENV_RE.match(environment.strip()))
        if raw_prod and prio not in accepted:
            continue
        production = prio in accepted
        key = (environment, None if production else row.get("ref"))
        if key in seen:
            continue
        sha = row.get("sha")
        if not isinstance(sha, str) or not SHA.fullmatch(sha):
            continue
        status = deployment_status(repo, slug, row["id"], now)
        if status is None:
            # Do not resurrect an older deployment when the current state is unknown.
            seen.add(key)
            continue
        if status.get("state") == "inactive":
            seen.add(key)
        if status.get("state") != "success":
            continue
        seen.add(key)
        live.append({"commit": sha, "url": web_url(status.get("environment_url")),
                     "label": environment, "production": production, "ref": row.get("ref"),
                     "_priority": prio if production else 99})
    live.sort(key=lambda row: (not row["production"], row["_priority"]))
    for row in live:
        row.pop("_priority", None)
    return live


def settled_git(repo, known, *args):
    """git(), asked again only once something in the repository moved."""
    return known.ask(args, lambda: git(repo, *args))


def tracked_branches(repo):
    """Each local branch's commit by name, and the names of origin's branches
    as last fetched, or None when git could not list them."""
    listed = git(repo, "for-each-ref", "--format=%(refname) %(objectname)", "refs/heads/", "refs/remotes/origin/")
    if listed is None:
        return None
    local, origin = {}, set()
    for line in listed.splitlines():
        name, _, commit = line.partition(" ")
        if name.startswith("refs/heads/"):
            local[name.removeprefix("refs/heads/")] = commit
        else:
            origin.add(name.removeprefix("refs/remotes/origin/"))
    return local, origin


def contained(repo, known, heads, *refs):
    """Which of `heads` the history of `refs` holds. That history is only
    listed for a head it was not checked for yet. What is kept is each head's
    answer, never the list, which is every commit of the project."""
    answers = known.setdefault(("history", *refs), {})
    if not heads <= answers.keys():
        listed = git(repo, "rev-list", *refs, "--")
        if listed is None:
            return set()
        history = set(listed.splitlines())
        answers.update((head, head in history) for head in heads)
    return {head for head in heads if answers[head]}


def is_ancestor(repo, commit, later):
    """Whether `later`'s history holds `commit`. Two commits never change, so
    each pair is asked of git once."""
    with LOCK:
        answer = _ANCESTRY.get((commit, later))
    if answer is None:
        asked = run(["git", "merge-base", "--is-ancestor", commit, later], repo)
        if asked is None or asked.returncode not in (0, 1):
            return False
        answer = asked.returncode == 0
        with LOCK:
            stat_cache.keep_recent(_ANCESTRY, (commit, later), answer, _ANCESTRY_MAX)
    return answer


def build_base(meta):
    return meta.get("buildBaseCommit") or next(
        (p.get("buildBaseCommit") for p in meta.get("repositories", []) if p.get("primary")), None)


def resolve_head(repo, meta, branches, run_dir):
    if meta.get("status") in ("merged", "merged-to-parent"):
        return full_sha(repo, meta.get("mergeCommit"))
    base = full_sha(repo, build_base(meta))
    if not base:
        return None
    head = branches.get(meta.get("branch"))
    if not head:
        try:
            authority = json.loads((Path(run_dir) / "delivery-authority.json").read_text())
            primary = next((p.get("id") for p in meta.get("repositories", []) if p.get("primary")), "main")
            head = next((p.get("head") for p in authority.get("participants", [])
                         if p.get("participantId") == primary), None)
        except (OSError, ValueError, TypeError, AttributeError):
            pass
    head = full_sha(repo, head)
    if head and (head == base or is_ancestor(repo, head, base)):
        return None
    return head


def full_sha(repo, value):
    if not isinstance(value, str) or not SHA.fullmatch(value):
        return None
    return value.lower() if len(value) == 40 else git(repo, "rev-parse", "--verify", value + "^{commit}")


def pr_branch(meta):
    """The branch whose open PR a run would link, or None when it has a PR
    already, has merged, or has no branch."""
    branch = meta.get("branch")
    if meta.get("status") in ("merged", "merged-to-parent") or not isinstance(branch, str) \
            or not branch.strip() or not can_link(meta):
        return None
    return branch.strip()


def _one_branch_pr(repo, branch, slug):
    try:
        return query_open_pr(repo, branch, slug)
    except subprocess.CalledProcessError as exc:
        integrations.github_refused(exc.stderr)
        return None
    except (OSError, subprocess.SubprocessError, ValueError):
        return None


def _listed_prs(repo, slug, wanted, now):
    """A complete listing of `slug`'s open PRs by branch, or None when asking
    per branch is cheaper. A failed listing reads as no open PRs, so a refusal
    is not repeated once per branch. A listing is reused for REFRESH_SECONDS,
    and how many pages it took decides the next choice."""
    with LOCK:
        listed = _OPEN_PR_LISTS.get(slug)
    if listed is not None and now - listed["at"] < REFRESH_SECONDS:
        return listed["byBranch"] if listed["complete"] else None
    pages = listed["pages"] if listed is not None else 1
    if wanted <= pages:
        return None
    try:
        answer = list_open_prs(repo, slug, wanted - 1)
    except subprocess.CalledProcessError as exc:
        integrations.github_refused(exc.stderr)
        return {}
    except (OSError, subprocess.SubprocessError, ValueError):
        return {}
    if answer is None:
        return None
    by_branch, complete, read = answer
    with LOCK:
        # An unfinished listing only says the repository has more pages than
        # that, so the next one tries again only for more runs.
        _OPEN_PR_LISTS[slug] = {"at": now, "byBranch": by_branch, "complete": complete,
                                "pages": read if complete else read + 1}
    return by_branch if complete else None


def branch_prs(repo, slug, branches, now=None):
    """The open PR of each branch, by branch, None where it has none. One
    listing of the repository's open PRs serves every branch when it takes
    fewer requests than asking about each; any failure reads as no PR."""
    branches = sorted(set(branches))
    if not branches:
        return {}
    now = time.time() if now is None else now
    listed = _listed_prs(repo, slug, len(branches), now)
    if listed is None:
        return {branch: _one_branch_pr(repo, branch, slug) for branch in branches}
    # Two open PRs on one branch leave the run unlinked, as a single lookup does.
    return {branch: urls[0] if len(urls := listed.get(branch, [])) == 1 else None
            for branch in branches}


def _normalize_extra_deployments(raw):
    """Validate optional plugin-contributed deployment observations."""
    if not raw:
        return [], None
    items = raw if isinstance(raw, list) else [raw]
    rows = []
    extra_live_url = None
    for item in items:
        if isinstance(item, dict):
            if extra_live_url is None:
                extra_live_url = web_url(item.get("liveUrl"))
            entries = item.get("deployments")
        elif isinstance(item, list):
            entries = item
        else:
            continue
        if not isinstance(entries, list):
            continue
        for entry in entries:
            if not isinstance(entry, dict):
                continue
            commit = entry.get("commit")
            url = web_url(entry.get("url"))
            label = entry.get("label")
            if (not isinstance(commit, str) or not SHA.fullmatch(commit) or not url
                    or not isinstance(label, str)):
                continue
            label = label.strip()
            if not label or len(label) > 80 or any(ord(c) < 32 for c in label):
                continue
            ref = entry.get("ref")
            ref_clean = ref.strip() if isinstance(ref, str) and ref.strip() else None
            rows.append({
                "commit": commit,
                "url": url,
                "label": label,
                "production": bool(entry.get("production")),
                "ref": ref_clean,
                "verified": entry.get("verified") is True,
            })
    return rows, extra_live_url


def _merge_deployments(extra_rows, gh_rows):
    merged = []
    seen = set()
    for row in (*extra_rows, *gh_rows):
        key = (bool(row.get("production")), str(row.get("commit", "")).lower(),
               None if row.get("production") else row.get("ref"))
        if key in seen:
            continue
        seen.add(key)
        merged.append(row)
    merged.sort(key=lambda row: not row["production"])
    return merged


def observe(repo, entries, runtime_commit=None, github=True, *, live_url=None, deploy_environment=None, extra_deployments=None):
    """Each run's delivery state from git, and from GitHub (its deployments
    and the open PR on its branch) unless `github` is False: the GitHub switch
    on Settings' Integrations page. Pushed and the commit link are git's."""
    known = repo_state.known(repo)
    branches, on_origin = known.ask("branches", lambda: tracked_branches(repo)) or ({}, set())
    run_heads = {run_id: resolve_head(repo, meta, branches, run_dir) for run_id, meta, run_dir in entries}
    heads = {head for head in run_heads.values() if head}
    upstream = contained(repo, known, heads, "--remotes")
    running = contained(repo, known, heads, runtime_commit) if runtime_commit else set()
    slug = github_repo(repo_state.origin_url(repo))
    extra_rows, extra_live_url = ([], None)
    if extra_deployments is not None and not runtime_commit:
        try:
            extra_rows, extra_live_url = _normalize_extra_deployments(extra_deployments(repo, slug))
        except Exception:
            extra_rows, extra_live_url = ([], None)
    configured_live_url = web_url(live_url) or extra_live_url
    gh_deployed = (deployments(repo, slug, deploy_environment=deploy_environment)
                   if github and slug and not runtime_commit else [])
    deployed = _merge_deployments(extra_rows, gh_deployed)
    has_prod_deployments = any(row["production"] for row in deployed)
    deployment_heads = [(row, contained(repo, known, heads, row["commit"])) for row in deployed]
    deployed_ancestors = set()
    if configured_live_url and not has_prod_deployments and not runtime_commit:
        deployed_shas = []
        for _rid, meta, _rdir in entries:
            rec = meta.get("deploy") if isinstance(meta.get("deploy"), dict) else None
            if rec and rec.get("state") == "deployed":
                sha = full_sha(repo, meta.get("mergeCommit") or rec.get("commit"))
                if sha:
                    deployed_shas.append(sha)
        if deployed_shas:
            deployed_ancestors = contained(repo, known, heads, *deployed_shas)
    online = {}
    result = {}
    asking = []
    for run_id, meta, run_dir in entries:
        head = run_heads[run_id]
        if not head:
            continue
        state = {"pushed": head in upstream}
        deploy_rec = meta.get("deploy") if isinstance(meta.get("deploy"), dict) else None
        deploy_state = deploy_rec.get("state") if deploy_rec else None
        deploy_blocks_live = deploy_state in ("queued", "running", "failed")
        if head in running:
            state["live"] = {"commit": runtime_commit, "label": "Running Orc app", "url": None}
        elif not deploy_blocks_live:
            merged = meta.get("status") in ("merged", "merged-to-parent")
            for row, contains in deployment_heads:
                if head in contains and (row["production"] or not merged and
                                         (row["ref"] == meta.get("branch") or row["ref"] == row["commit"])):
                    url = configured_live_url if (row["production"] and configured_live_url) else row["url"]
                    if not row.get("verified"):
                        if url not in online:
                            online[url] = deployment_online(url)
                        if not online[url]:
                            continue
                    state["live"] = {"commit": row["commit"], "url": url, "label": row["label"]}
                    state["pushed"] = True
                    break
            if ("live" not in state and merged and configured_live_url
                    and not has_prod_deployments and head in deployed_ancestors):
                if configured_live_url not in online:
                    online[configured_live_url] = deployment_online(configured_live_url)
                if online[configured_live_url]:
                    state["live"] = {"commit": head, "url": configured_live_url, "label": "Production"}
                    state["pushed"] = True
        if not state["pushed"] and meta.get("prUrl"):
            # Its PR card says how many commits the PR is missing.
            ahead = settled_git(repo, known, "rev-list", "--count", "--no-merges", head, "--not", "--remotes=origin")
            if ahead and ahead.strip().isdigit():
                state["ahead"] = int(ahead)
        # An unpushed head would be a 404 on GitHub.
        if state["pushed"] and slug:
            state["commitUrl"] = f"https://github.com/{slug}/commit/{head}"
            if "live" in state:
                state["live"]["commitUrl"] = state["commitUrl"]
        # A branch already on origin may have a PR opened outside Orc, so it
        # is asked about before the run's own commits are pushed, and the run
        # records it: Ship then offers Push to PR instead of a second PR.
        tracked = meta.get("branch") in on_origin
        branch = pr_branch(meta) if github and slug and (state["pushed"] or tracked) else None
        if branch:
            asking.append((run_id, branch, tracked, run_dir, meta["branch"]))
        result[run_id] = state
    prs = branch_prs(repo, slug, [row[1] for row in asking])
    for run_id, branch, tracked, run_dir, recorded_branch in asking:
        pr = prs.get(branch)
        if pr:
            result[run_id]["prUrl"] = pr
            if tracked and run_dir:
                record_branch_pr(run_dir, recorded_branch, pr)
    return result


def _repo_path(meta):
    return meta.get("mainRepoPath") or meta.get("repoPath")


def _has_delivery(meta, repo):
    """Whether a run in `repo` has commits here whose delivery can be read."""
    return bool(not meta.get("remote") and meta.get("outcome") != "question"
                and meta.get("status") != "cancelled" and isinstance(repo, str)
                and (meta.get("branch") or meta.get("mergeCommit")))


def _keep_github_answers(result, before):
    """Unread from GitHub, a run keeps the deployment and PR it last had."""
    for run_id, state in result.items():
        kept = {name: before[run_id][name] for name in ("live", "prUrl")
                if name not in state and name in before.get(run_id, {})}
        state.update(kept, **({"pushed": True} if "live" in kept else {}))


def attach(runs, runs_dir, orc_repo, owns_native_app, row_versions=None, github=True, partial=False, config_dir=None, extra_deployments=None):
    """Write each run's last known delivery state into its row, and start a
    background recheck of any repository whose answer is stale. With `github`
    False (the GitHub switch on Settings' Integrations page) the recheck reads
    git alone and keeps GitHub's last answers. When `partial` is True, `runs`
    holds only active runs while settled runs keep their frozen cached status,
    and the return value names those whose answer is still on its way."""
    unanswered = set()
    groups = {}
    latest = {}
    resolved = {}
    by_id = {run["id"]: run for run in runs}
    runs_prefix = runs_dir.rstrip(os.sep) + os.sep
    sig_updates = {}
    with LOCK:
        sig_cache = _SIG_CACHE if row_versions is not None else None
    for run in runs:
        rid = run["id"]
        meta = run["meta"]
        meta.pop("deliveryStatus", None)
        ver = row_versions.get(id(run)) if row_versions is not None else None
        cached_sig = sig_cache.get(rid) if sig_cache is not None and ver is not None else None
        if cached_sig is not None and cached_sig[0] == ver:
            repo_raw, sig_entry = cached_sig[1], cached_sig[2]
            if repo_raw is None:
                continue
        else:
            repo_raw = _repo_path(meta)
            if not _has_delivery(meta, repo_raw):
                if ver is not None:
                    sig_updates[rid] = (ver, None, None)
                continue
            deploy_rec = meta.get("deploy") if isinstance(meta.get("deploy"), dict) else None
            sig_entry = (
                rid, str(meta.get("branch", "")), str(meta.get("mergeCommit", "")),
                str(meta.get("status", "")), str(build_base(meta) or ""),
                str(meta.get("sessionIdleAt", "")) if meta.get("sessionIdleAt") and linked_pr_url(meta) else "",
            ) + ((str(deploy_rec.get("state", "")), str(deploy_rec.get("commit", ""))) if deploy_rec else ())
            # The merge commit can stay the same while its push finishes.
            # Recheck then, even if we just saw it only on this machine.
            if meta.get("postMergePending"):
                sig_entry += ("pushing",)
            if ver is not None:
                sig_updates[rid] = (ver, repo_raw, sig_entry)
        if repo_raw not in resolved:
            resolved[repo_raw] = os.path.realpath(os.path.expanduser(repo_raw))
        repo = resolved[repo_raw]
        groups.setdefault(repo, []).append((rid, meta, runs_prefix + rid, sig_entry))
        latest[repo] = max(latest.get(repo, 0), run.get("mtime", 0))
    if sig_updates or (not partial and sig_cache is not None and len(sig_cache) > len(runs) + 64):
        with LOCK:
            _SIG_CACHE.update(sig_updates)
            if not partial and len(_SIG_CACHE) > len(runs) + 64:
                for gone in _SIG_CACHE.keys() - by_id.keys():
                    del _SIG_CACHE[gone]
    now = time.monotonic()
    orc_root = (os.path.realpath(os.path.expanduser(orc_repo))
                if owns_native_app and isinstance(orc_repo, str) and orc_repo else None)
    active_keys = {
        (repo, RUNTIME_COMMIT if orc_root is not None and repo == orc_root else None)
        for repo in groups
    }
    if not partial:
        with LOCK:
            for gone in [k for k in _REPO_SIG_MEMO if k not in active_keys]:
                del _REPO_SIG_MEMO[gone]
            for gone in [
                k for k, entry in CACHE.items()
                if k not in active_keys and not entry.get("pending")
                and now - entry.get("at", 0) >= 2 * REFRESH_SECONDS
            ]:
                del CACHE[gone]
    settings = project_settings.entries(groups, config_dir)
    for repo in sorted(groups, key=lambda item: latest[item], reverse=True):
        entries = groups[repo]
        runtime = RUNTIME_COMMIT if orc_root is not None and repo == orc_root else None
        proj = settings[repo]
        settings_key = (project_settings.live_url(proj), project_settings.deploy_environment(proj))
        key = (repo, runtime)
        sig_by_rid = {rid: sig_entry for rid, _, _, sig_entry in entries}
        if partial:
            submit_args = None
            with LOCK:
                cached = CACHE.setdefault(key, {"at": 0, "signature": None, "sig_by_rid": {}, "result": {}, "pending": False})
                cached_by_rid = cached.get("sig_by_rid")
                if cached_by_rid is None:
                    cached_by_rid = {entry[0]: entry for entry in (cached.get("signature") or ())}
                settings_match = cached.get("settings", ("", "")) == settings_key
                exact = settings_match and all(cached_by_rid.get(rid) == sig_entry for rid, sig_entry in sig_by_rid.items())
                fresh = exact and now - cached["at"] < REFRESH_SECONDS
                result = cached["result"] if now - cached["at"] < 2 * REFRESH_SECONDS else {}
                if not fresh and not cached["pending"]:
                    cached["pending"] = True
                    cached["pendingSettings"] = settings_key
                    submit_args = (
                        refresh, key,
                        [(rid, dict(meta), run_dir) for rid, meta, run_dir, _ in entries],
                        tuple(sorted(sig_by_rid.values())), github, True, sig_by_rid, extra_deployments,
                    )
                if cached["pending"]:
                    unanswered.update(rid for rid in sig_by_rid if rid not in result)
            if submit_args is not None:
                POOL.submit(*submit_args)
            if exact:
                if result:
                    for rid, _, _, _ in entries:
                        if rid in result:
                            by_id[rid]["meta"]["deliveryStatus"] = result[rid]
                continue
            same_head = lambda entry: entry[:3] + entry[4:5]
            for rid, sig_entry in sig_by_rid.items():
                prev_entry = cached_by_rid.get(rid)
                if prev_entry == sig_entry:
                    if rid in result:
                        by_id[rid]["meta"]["deliveryStatus"] = result[rid]
                elif rid in result and prev_entry is not None and same_head(prev_entry) == same_head(sig_entry):
                    by_id[rid]["meta"]["deliveryStatus"] = {**result[rid], "checking": True}
            continue
        with LOCK:
            memo = _REPO_SIG_MEMO.get(key)
            signature = memo["signature"] if memo is not None and memo["by_rid"] == sig_by_rid else None
        if signature is None:
            signature = tuple(sorted(sig_by_rid.values()))
            with LOCK:
                _REPO_SIG_MEMO[key] = {"by_rid": sig_by_rid, "signature": signature}
        submit_args = None
        with LOCK:
            cached = CACHE.setdefault(key, {"at": 0, "signature": None, "sig_by_rid": {}, "result": {}, "pending": False})
            settings_match = cached.get("settings", ("", "")) == settings_key
            exact = settings_match and cached["signature"] == signature
            fresh = exact and now - cached["at"] < REFRESH_SECONDS
            # A repository refresh must not blink every badge or hide unrelated runs.
            same_runs = None if exact else (set(cached["signature"] or ()) & set(signature))
            result = cached["result"] if now - cached["at"] < 2 * REFRESH_SECONDS else {}
            if not fresh and not cached["pending"]:
                cached["pending"] = True
                cached["pendingSettings"] = settings_key
                # The refresh outlives this scan, whose rows the caller goes
                # on to write into, so it reads copies taken here.
                submit_args = (
                    refresh, key,
                    [(rid, dict(meta), run_dir) for rid, meta, run_dir, _ in entries],
                    signature, github, False, None, extra_deployments,
                )
            elif not exact:
                # These rows wait for a refresh that is not reading them yet.
                cached["outrun"] = True
        if submit_args is not None:
            POOL.submit(*submit_args)
        if exact:
            if result:
                for rid, _, _, _ in entries:
                    if rid in result:
                        by_id[rid]["meta"]["deliveryStatus"] = result[rid]
            continue
        for rid, *_ in same_runs:
            if rid in result:
                by_id[rid]["meta"]["deliveryStatus"] = result[rid]
        # A run on the same branch, merge commit and base whose turn just
        # ended keeps its last answer marked `checking`, so Chat waits for the
        # recheck instead of calling new commits pushed. Its status may have
        # flipped to running and back meanwhile; another branch, merge commit
        # or base is another head, so its old answer never shows.
        same_head = lambda entry: entry[:3] + entry[4:5]
        before = {same_head(entry) for entry in cached["signature"] or ()}
        for entry in set(signature) - same_runs:
            if entry[0] in result and same_head(entry) in before:
                by_id[entry[0]]["meta"]["deliveryStatus"] = {**result[entry[0]], "checking": True}
    return unanswered


# The recheck of put-away runs, whose rows no scan reads: when the last one
# ended, whether one is under way, and the runs whose answer it changed.
_SHELF = {"at": float("-inf"), "pending": False, "changed": set()}


def take_shelf_changes():
    """The runs whose delivery a shelf recheck found changed, once each."""
    with LOCK:
        changed, _SHELF["changed"] = _SHELF["changed"], set()
    return changed


def recheck_shelf_soon(rows, *args):
    """Start recheck_shelf(rows(), *args) in the background when a minute has
    passed since the last one ended."""
    with LOCK:
        if _SHELF["pending"] or time.monotonic() - _SHELF["at"] < REFRESH_SECONDS:
            return
        _SHELF["pending"] = True

    def recheck():
        try:
            recheck_shelf(rows(), *args)
        finally:
            with LOCK:
                _SHELF.update(at=time.monotonic(), pending=False)

    POOL.submit(recheck)


def recheck_shelf(rows, runs_dir, orc_repo, owns_native_app, github=True, config_dir=None, extra_deployments=None):
    """Ask git and GitHub again about `rows`, copies of the put-away runs'
    rows, and name each run whose row shows another answer in
    take_shelf_changes(). attach() then finds the new one in the cache."""
    groups = {}
    for run in rows:
        repo = _repo_path(run["meta"])
        if _has_delivery(run["meta"], repo):
            groups.setdefault(os.path.realpath(os.path.expanduser(repo)), []).append(
                (run["id"], run["meta"], os.path.join(runs_dir, run["id"])))
    orc_root = (os.path.realpath(os.path.expanduser(orc_repo))
                if owns_native_app and isinstance(orc_repo, str) and orc_repo else None)
    settings = project_settings.entries(groups, config_dir)
    for repo, entries in groups.items():
        key = (repo, RUNTIME_COMMIT if orc_root is not None and repo == orc_root else None)
        try:
            result = observe(repo, entries, key[1], github, live_url=project_settings.live_url(settings[repo]),
                             deploy_environment=project_settings.deploy_environment(settings[repo]),
                             extra_deployments=extra_deployments)
        except Exception:
            continue  # the rows keep their last answer
        shown = {rid: meta.get("deliveryStatus") for rid, meta, _ in entries}
        if not github:
            _keep_github_answers(result, {rid: state for rid, state in shown.items() if state})
        with LOCK:
            cached = CACHE.get(key)
            if cached is not None and not cached["pending"]:
                cached["result"] = {
                    **{rid: state for rid, state in cached["result"].items() if rid not in shown}, **result}
                # No scan has asked about this repository for a minute, so
                # these are all its runs. attach() drops answers older than
                # two, and would blank a kept run it reads again.
                if time.monotonic() - cached["at"] >= REFRESH_SECONDS:
                    cached["at"] = time.monotonic()
            _SHELF["changed"] |= {rid for rid, state in shown.items() if result.get(rid) != state}


def refresh(key, entries, signature, github=True, partial=False, sig_by_rid=None, extra_deployments=None):
    global _CACHE_GEN
    with LOCK:
        pending_entry = CACHE.get(key)
        settings_key = pending_entry.get("pendingSettings", ("", "")) if isinstance(pending_entry, dict) else ("", "")
    live_url, deploy_env = settings_key if isinstance(settings_key, tuple) and len(settings_key) == 2 else ("", "")
    try:
        result = observe(key[0], entries, key[1], github, live_url=live_url, deploy_environment=deploy_env, extra_deployments=extra_deployments)
    except Exception:
        result = {}
    with LOCK:
        entry = CACHE.setdefault(key, {"at": 0, "signature": None, "sig_by_rid": {}, "result": {}, "pending": False})
        before = entry["result"]
        if not github:
            _keep_github_answers(result, before)
        if partial:
            merged_result = dict(before)
            for rid, _, _ in entries:
                if rid in result:
                    merged_result[rid] = result[rid]
                else:
                    merged_result.pop(rid, None)
            merged_sig_by_rid = dict(
                entry.get("sig_by_rid")
                or {item[0]: item for item in (entry.get("signature") or ())}
            )
            if sig_by_rid:
                merged_sig_by_rid.update(sig_by_rid)
            entry.update(
                at=time.monotonic(),
                signature=tuple(sorted(merged_sig_by_rid.values())),
                sig_by_rid=merged_sig_by_rid,
                settings=settings_key,
                result=merged_result,
                pending=False,
            )
        else:
            next_by_rid = {item[0]: item for item in (signature or ())}
            # A recheck that finds what the shelf's rows already show leaves
            # them standing. An answer attach() had stopped showing, one for
            # other settings, or one the rows have moved on from is not on them.
            shown = (not entry.pop("outrun", False)
                     and entry["signature"] == signature and before == result
                     and entry.get("settings", ("", "")) == settings_key
                     and time.monotonic() - entry["at"] < 2 * REFRESH_SECONDS)
            entry.update(
                at=time.monotonic(),
                signature=signature,
                sig_by_rid=next_by_rid,
                settings=settings_key,
                result=result,
                pending=False,
            )
            if not shown:
                _CACHE_GEN += 1


def archived_description(run_dir, number):
    archive = run_dir / ".deliveries"
    folder = archive / f"round-{number}"
    body = folder / "pr-body.md"
    try:
        if any(path.is_symlink() for path in (run_dir, archive, folder, body)) or not body.is_file():
            return ""
        return body.read_text(encoding="utf-8").strip()
    except (OSError, UnicodeError):
        return ""


def earlier_deliveries(run_dir, meta, slug, lookup=None):
    """Only an explicit round lookup contacts GitHub. The client supplies no repo or SHA."""
    repo = meta.get("mainRepoPath") or meta.get("repoPath")
    rows = {}
    history = meta.get("deliveryHistory")
    for index, entry in enumerate(history if isinstance(history, list) else [], 1):
        if not isinstance(entry, dict):
            continue
        number = entry.get("round")
        if type(number) is not int or number < 1:
            number = index
        if lookup is not None and number != lookup:
            continue
        sha = full_sha(repo, entry.get("mergeCommit")) if slug and not web_url(entry.get("prUrl")) else None
        if lookup is None:
            rows[number] = {"description": archived_description(run_dir, number), "canFind": bool(sha)}
            continue
        if not sha:
            return {"error": "This round has no commit to look up on GitHub."}
        pulls = api(repo, f"repos/{slug}/commits/{sha}/pulls?per_page=100")
        if not isinstance(pulls, list):
            return {"error": "GitHub lookup failed. Try again."}
        matches = {pr["number"] for pr in pulls if isinstance(pr, dict)
                   and pr.get("merged_at") and pr.get("merge_commit_sha") == sha
                   and type(pr.get("number")) is int and pr["number"] > 0}
        if len(matches) == 1 and len(pulls) < 100:
            return {"url": f"https://github.com/{slug}/pull/{matches.pop()}"}
        return {"error": "No unique merged PR found for this commit."}
    return rows if lookup is None else {"error": "This round is unavailable."}
