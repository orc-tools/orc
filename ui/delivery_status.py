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
from linked_pr import can_link, github_repo, linked_pr_url, query_open_pr, record_branch_pr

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


def forget_github_reads():
    """Drop every remembered deployment list and status. For tests."""
    with LOCK:
        _DEPLOY_LISTS.clear()
        _DEPLOY_STATUSES.clear()


def cache_generation() -> int:
    with LOCK:
        return _CACHE_GEN
# Resolve once: switching runtime/current cannot change this process's code.
RUNTIME_ROOT = Path(__file__).resolve().parent.parent
RUNTIME_COMMIT = (RUNTIME_ROOT.name if RUNTIME_ROOT.parent.name == "releases"
                  and re.fullmatch(r"[0-9a-f]{40,64}", RUNTIME_ROOT.name) else None)


def run(args, cwd, timeout=8):
    env = dict(os.environ, GH_PROMPT_DISABLED="1", GIT_TERMINAL_PROMPT="0")
    for key in ("GIT_DIR", "GIT_COMMON_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE",
                "GIT_OBJECT_DIRECTORY", "GIT_ALTERNATE_OBJECT_DIRECTORIES"):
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
    integrations.note("run-prs")
    result = run(["gh", "api", endpoint], repo)
    if result is None:
        return None
    if result.returncode != 0:
        integrations.github_refused(result.stderr or result.stdout)
        return None
    try:
        return json.loads(result.stdout)
    except ValueError:
        return None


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


def deployments(repo, slug, now=None):
    """Newest successful deployment per environment; failed builds keep the last live one."""
    now = time.monotonic() if now is None else now
    rows = deployment_rows(repo, slug, now)
    live, seen = [], set()
    for row in rows:
        if not isinstance(row, dict) or not isinstance(row.get("id"), int):
            continue
        environment = row.get("environment")
        if not isinstance(environment, str):
            continue
        production = row.get("production_environment") is True or bool(re.match(r"^production(?:$|\s*[-–:])", environment, re.I))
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
                     "label": environment, "production": production, "ref": row.get("ref")})
    return sorted(live, key=lambda row: not row["production"])


def ancestors(repo, *refs):
    output = git(repo, "rev-list", *refs, "--")
    return set(output.splitlines()) if output else set()


def build_base(meta):
    return meta.get("buildBaseCommit") or next(
        (p.get("buildBaseCommit") for p in meta.get("repositories", []) if p.get("primary")), None)


def resolve_head(repo, meta, branches, run_dir):
    merged = meta.get("status") in ("merged", "merged-to-parent")
    head = meta.get("mergeCommit") if merged else branches.get(meta.get("branch"))
    if not head and not merged:
        try:
            authority = json.loads((Path(run_dir) / "delivery-authority.json").read_text())
            primary = next((p.get("id") for p in meta.get("repositories", []) if p.get("primary")), "main")
            head = next((p.get("head") for p in authority.get("participants", [])
                         if p.get("participantId") == primary), None)
        except (OSError, ValueError, TypeError, AttributeError):
            pass
    head = full_sha(repo, head)
    base = full_sha(repo, build_base(meta))
    if not merged and not base:
        return None
    if head and base and not merged and (
            head == base or git(repo, "merge-base", "--is-ancestor", head, base) is not None):
        return None
    return head


def full_sha(repo, value):
    if not isinstance(value, str) or not SHA.fullmatch(value):
        return None
    return value.lower() if len(value) == 40 else git(repo, "rev-parse", "--verify", value + "^{commit}")


def branch_pr(repo, meta, slug):
    """The open PR a run's branch already has when the run records none."""
    branch = meta.get("branch")
    if meta.get("status") in ("merged", "merged-to-parent") or not isinstance(branch, str) \
            or not branch.strip() or not can_link(meta):
        return None
    try:
        return query_open_pr(repo, branch.strip(), slug)
    except subprocess.CalledProcessError as exc:
        integrations.github_refused(exc.stderr)
        return None
    except (OSError, subprocess.SubprocessError, ValueError):
        return None


def observe(repo, entries, runtime_commit=None, github=True):
    """Each run's delivery state from git, and from GitHub (its deployments
    and the open PR on its branch) unless `github` is False: the GitHub switch
    on Settings' Integrations page. Pushed and the commit link are git's."""
    refs = git(repo, "for-each-ref", "--format=%(refname:strip=2) %(objectname)", "refs/heads/") or ""
    branches = dict(line.split(" ", 1) for line in refs.splitlines() if " " in line)
    on_origin = set((git(repo, "for-each-ref", "--format=%(refname:strip=3)",
                         "refs/remotes/origin/") or "").splitlines())
    upstream = ancestors(repo, "--remotes")
    running = ancestors(repo, runtime_commit) if runtime_commit else set()
    slug = github_repo(git(repo, "remote", "get-url", "origin"))
    deployed = deployments(repo, slug) if github and slug and not runtime_commit else []
    deployment_heads = [(row, ancestors(repo, row["commit"])) for row in deployed]
    online = {}
    result = {}
    for run_id, meta, run_dir in entries:
        head = resolve_head(repo, meta, branches, run_dir)
        if not head:
            continue
        state = {"pushed": head in upstream}
        if head in running:
            state["live"] = {"commit": runtime_commit, "label": "Running Orc app", "url": None}
        else:
            merged = meta.get("status") in ("merged", "merged-to-parent")
            for row, contains in deployment_heads:
                if head in contains and (row["production"] or not merged and
                                         (row["ref"] == meta.get("branch") or row["ref"] == row["commit"])):
                    url = row["url"]
                    if url not in online:
                        online[url] = deployment_online(url)
                    if not online[url]:
                        continue
                    state["live"] = {key: row[key] for key in ("commit", "url", "label")}
                    state["pushed"] = True
                    break
        # An unpushed head would be a 404 on GitHub.
        if state["pushed"] and slug:
            state["commitUrl"] = f"https://github.com/{slug}/commit/{head}"
            if "live" in state:
                state["live"]["commitUrl"] = state["commitUrl"]
        # A branch already on origin may have a PR opened outside Orc, so it
        # is asked about before the run's own commits are pushed, and the run
        # records it: Ship then offers Push to PR instead of a second PR.
        tracked = meta.get("branch") in on_origin
        if github and slug and (state["pushed"] or tracked):
            pr = branch_pr(repo, meta, slug)
            if pr:
                state["prUrl"] = pr
                if tracked and run_dir:
                    record_branch_pr(run_dir, meta["branch"], pr)
        result[run_id] = state
    return result


def attach(runs, runs_dir, orc_repo, owns_native_app, row_versions=None, github=True, partial=False):
    """Write each run's last known delivery state into its row, and start a
    background recheck of any repository whose answer is stale. With `github`
    False (the GitHub switch on Settings' Integrations page) the recheck reads
    git alone and keeps GitHub's last answers. When `partial` is True, `runs`
    holds only active runs while settled runs keep their frozen cached status."""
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
            repo_raw = meta.get("mainRepoPath") or meta.get("repoPath")
            if meta.get("remote") or meta.get("outcome") == "question" or meta.get("status") == "cancelled" \
                    or not isinstance(repo_raw, str) or not (meta.get("branch") or meta.get("mergeCommit")):
                if ver is not None:
                    sig_updates[rid] = (ver, None, None)
                continue
            sig_entry = (
                rid, str(meta.get("branch", "")), str(meta.get("mergeCommit", "")),
                str(meta.get("status", "")), str(build_base(meta) or ""),
                str(meta.get("sessionIdleAt", "")) if meta.get("sessionIdleAt") and linked_pr_url(meta) else "",
            )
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
    for repo in sorted(groups, key=lambda item: latest[item], reverse=True):
        entries = groups[repo]
        runtime = RUNTIME_COMMIT if orc_root is not None and repo == orc_root else None
        key = (repo, runtime)
        sig_by_rid = {rid: sig_entry for rid, _, _, sig_entry in entries}
        if partial:
            submit_args = None
            with LOCK:
                cached = CACHE.setdefault(key, {"at": 0, "signature": None, "sig_by_rid": {}, "result": {}, "pending": False})
                cached_by_rid = cached.get("sig_by_rid")
                if cached_by_rid is None:
                    cached_by_rid = {entry[0]: entry for entry in (cached.get("signature") or ())}
                exact = all(cached_by_rid.get(rid) == sig_entry for rid, sig_entry in sig_by_rid.items())
                fresh = exact and now - cached["at"] < REFRESH_SECONDS
                result = cached["result"] if now - cached["at"] < 2 * REFRESH_SECONDS else {}
                if not fresh and not cached["pending"]:
                    cached["pending"] = True
                    submit_args = (
                        refresh, key,
                        [(rid, dict(meta), run_dir) for rid, meta, run_dir, _ in entries],
                        tuple(sorted(sig_by_rid.values())), github, True, sig_by_rid,
                    )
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
            exact = cached["signature"] == signature
            fresh = exact and now - cached["at"] < REFRESH_SECONDS
            # A repository refresh must not blink every badge or hide unrelated runs.
            same_runs = None if exact else (set(cached["signature"] or ()) & set(signature))
            result = cached["result"] if now - cached["at"] < 2 * REFRESH_SECONDS else {}
            if not fresh and not cached["pending"]:
                cached["pending"] = True
                # The refresh outlives this scan, whose rows the caller goes
                # on to write into, so it reads copies taken here.
                submit_args = (
                    refresh, key,
                    [(rid, dict(meta), run_dir) for rid, meta, run_dir, _ in entries],
                    signature, github,
                )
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


def refresh(key, entries, signature, github=True, partial=False, sig_by_rid=None):
    global _CACHE_GEN
    try:
        result = observe(key[0], entries, key[1], github)
    except Exception:
        result = {}
    with LOCK:
        entry = CACHE.setdefault(key, {"at": 0, "signature": None, "sig_by_rid": {}, "result": {}, "pending": False})
        before = entry["result"]
        if not github:
            # Unread from GitHub, a run keeps the deployment and PR it last had.
            for run_id, state in result.items():
                kept = {name: before[run_id][name] for name in ("live", "prUrl")
                        if name not in state and name in before.get(run_id, {})}
                state.update(kept, **({"pushed": True} if "live" in kept else {}))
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
                result=merged_result,
                pending=False,
            )
        else:
            next_by_rid = {item[0]: item for item in (signature or ())}
            entry.update(
                at=time.monotonic(),
                signature=signature,
                sig_by_rid=next_by_rid,
                result=result,
                pending=False,
            )
            _CACHE_GEN += 1
