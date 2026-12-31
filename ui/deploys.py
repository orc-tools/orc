"""Deploy after merge: run a project's deploy command once a run's merge
reaches origin.

A project's `deployCommand` (Settings -> project -> Delivery) is empty by
default. When a merge lands on origin -- Merge and push, Yeet it, or a pull
request Orc sees merged -- the code that saw it calls `request`, which marks
the run's meta.json with a queued `deploy` record. orc-ui's watcher then calls
`Runner.tick` every few seconds, and the runner:

- runs one deploy per project at a time, in the project's own checkout, on
  its default branch brought level with origin;
- lets the newest queued run lead and every other run queued with it share
  that one deploy's result (`coveredBy`), so runs merged close together
  deploy once;
- runs the command detached in the user's login shell, writing `deploy.log`
  and an exit-code file into the leading run's folder, so an orc-ui restart
  mid-deploy picks the result up again;
- clears an earlier failed deploy of the same project once a later one
  succeeds, since that deploy shipped its merge too;
- lets only the newest failed deploy of a project ask for the user: each
  earlier one is dismissed and names it (`supersededBy`), and asks again if
  that newest run is reopened or deleted.

A failed deploy the user dismissed (a newer run will ship it anyway) stays
failed, so its card keeps its log and Retry deploy, but it stops holding the
run open: `blocking` is False and the run can settle.

A plugin may mark its tracker `onRequest`: merges leave that project alone, and
only a deploy the user asked for (Chat, or Retry deploy) runs it.

The command's environment names the run it deploys for: ORC_DEPLOY_RUN_ID,
ORC_DEPLOY_TITLE and ORC_DEPLOY_VIA (`via`, below).

The record (`meta["deploy"]`):
  state        queued | running | deployed | failed
  via          what queued it: merge-and-push, yeet, pr, push, chat or retry
  requestedAt  when it was queued
  command, branch, commit, startedAt, finishedAt, exitCode, error
  pid          the leading deploy's process, while it runs
  attemptId    identifies the running deploy's exit file
  liveUrl, provider, site, detailsUrl
               what a plugin's deploy tracker says of the site it deploys
  coveredBy    the run whose deploy stands for this one
  dismissedAt  when the user dismissed a failed deploy, or a newer one failed
               too; retrying clears it
  supersededBy the run whose newer failed deploy dismissed this one

stdlib-only, like the rest of ui/.
"""
from __future__ import annotations

import contextlib
import datetime as _dt
import functools
import json
import os
import re
import shlex
import signal
import subprocess
import run_lifecycle
import time
import uuid
from pathlib import Path
from urllib.parse import quote

import fcntl
import hashlib
import tempfile
from concurrent.futures import ThreadPoolExecutor

import collision_radar
import command_suggestions
import deploy_branches
import live_check
import merge_queue
import project_settings

# Fields that name another run, whose title `view` adds as `<field>Title`.
RUN_LINKS = ("coveredBy", "supersededBy")
SUPERSEDED_FIELDS = ("dismissedAt", "supersededBy")
STATES = ("queued", "running", "deployed", "failed")
PENDING_STATES = ("queued", "running")
# What queued a deploy the user asked for themselves, rather than a merge.
ASKED_VIAS = ("chat", "retry")
APPROVAL_FIELDS = ("approvedCommit", "approvedCommand")
# What a plugin's tracker says of the site it deploys, kept on the run's record.
SITE_FIELDS = ("liveUrl", "provider", "site", "detailsUrl")
LOG_NAME = "deploy.log"
EXIT_NAME = ".deploy-exit"
PROVIDERS_FILE = "deploy-providers.json"
TIMEOUT_SECONDS = 30 * 60
KILL_GRACE_SECONDS = 5
LOCK_WAIT_SECONDS = 30
GIT_TIMEOUT = 30
TAIL_LINES = 6
LOG_VIEW_BYTES = 48_000
MAX_PROVIDER_LABEL = 200
MAX_SITE_NAME = 100
MAX_PROVIDER_ARGS = 32


class DeployError(Exception):
    """Why a deploy could not start, in words the run's card shows."""


def iso_now(clock=time.time):
    return _dt.datetime.fromtimestamp(clock(), _dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse_iso(value):
    try:
        return _dt.datetime.strptime(value, "%Y-%m-%dT%H:%M:%SZ").replace(
            tzinfo=_dt.timezone.utc).timestamp()
    except (TypeError, ValueError):
        return None


def record(meta):
    """The run's deploy record, or None."""
    value = meta.get("deploy") if isinstance(meta, dict) else None
    return value if isinstance(value, dict) and value.get("state") in STATES else None


def state(meta):
    """The run's deploy state, or None when it has no deploy."""
    current = record(meta)
    return current["state"] if current else None


def pending(meta):
    return state(meta) in PENDING_STATES


def failed(meta):
    return state(meta) == "failed"


def orphaned(meta, read):
    """A failed deploy left to a newer one whose run was since reopened or
    deleted, so neither asks. ``read(run_id)`` gives a run's meta."""
    newest = failed(meta) and record(meta).get("supersededBy")
    return bool(newest) and not record(read(newest))


def dismissed(meta):
    """A failed deploy the user dismissed from its card."""
    return failed(meta) and bool(record(meta).get("dismissedAt"))


def blocking(meta):
    """The deploy still holds the run open: queued, running, or failed and
    not dismissed."""
    return pending(meta) or (failed(meta) and not dismissed(meta))


def providers_path(config_dir=None):
    """Where enabled deploy-provider plugins publish repo -> tracker entries."""
    base = config_dir or os.path.join(os.path.expanduser("~"), ".orc")
    return os.path.join(base, PROVIDERS_FILE)


def _normalize_provider_entry(entry):
    out = _normalize_tracker(entry)
    if not out or "branchFilter" not in entry:
        return out
    policy = entry["branchFilter"]
    if not isinstance(policy, dict) or not isinstance(policy.get("provider"), str) or not policy["provider"]:
        return None
    out["branchFilter"] = {"provider": policy["provider"], "rules": deploy_branches.normalize_rules(policy.get("rules"))}
    production = policy.get("productionBranch")
    if isinstance(production, str) and production.strip() and "*" not in production:
        out["branchFilter"]["productionBranch"] = production.strip()
    fallback = _normalize_tracker(entry.get("fallback"))
    if fallback:
        out["fallback"] = fallback
    return out


def _normalize_tracker(entry):
    if not isinstance(entry, dict):
        return None
    label = entry.get("label")
    if not isinstance(label, str):
        return None
    label = label.strip()
    if not label or len(label) > MAX_PROVIDER_LABEL or any(c in label for c in ("\n", "\r", "\0")):
        return None
    raw_argv = entry.get("argv")
    if not isinstance(raw_argv, list) or not (1 <= len(raw_argv) <= MAX_PROVIDER_ARGS):
        return None
    argv = []
    for item in raw_argv:
        if not isinstance(item, str) or "\0" in item:
            return None
        argv.append(item)
    if not argv[0].strip():
        return None
    out = {"label": label, "argv": argv}
    live = project_settings.live_url({"liveUrl": entry.get("liveUrl")})
    if live:
        out["liveUrl"] = live
    for key in ("pluginId", "provider", "site", "releaseId", "workerId", "deployBranch"):
        name = _short_name(entry.get(key))
        if name:
            out[key] = name
    details = project_settings.live_url({"liveUrl": entry.get("detailsUrl")})
    if details:
        out["detailsUrl"] = details
    if entry.get("onRequest") is True:
        out["onRequest"] = True
    return out


def _short_name(value):
    value = value.strip() if isinstance(value, str) else ""
    return value if value and len(value) <= MAX_SITE_NAME and not any(ord(c) < 32 for c in value) else None


def read_providers(config_dir=None):
    """Plugin-provided deploy trackers keyed by normalized repository path."""
    try:
        with open(providers_path(config_dir)) as handle:
            data = json.load(handle)
    except (OSError, ValueError):
        return {}
    raw = data.get("repos") if isinstance(data, dict) else None
    if not isinstance(raw, dict):
        return {}
    providers = {}
    for repo, entry in raw.items():
        if not isinstance(repo, str) or not repo.strip():
            continue
        normalized = _normalize_provider_entry(entry)
        if not normalized:
            continue
        key = os.path.realpath(os.path.expanduser(repo))
        providers[key] = normalized
    return providers


def merge_providers(collected):
    """One tracker per project from ``(plugin id, {repo: tracker})`` pairs. A
    tracker that names one provider follows part of what another plugin's covers
    whole, so it gives way; one that waits to be asked comes last. Otherwise
    the first plugin wins."""
    def rank(entry):
        return entry.get("onRequest") is True, bool(entry.get("provider"))
    merged = {}
    for identifier, result in collected:
        if not isinstance(result, dict):
            continue
        for repo, entry in result.items():
            if not isinstance(repo, str) or not repo.strip() or not isinstance(entry, dict):
                continue
            key = os.path.realpath(os.path.expanduser(repo))
            if key not in merged or rank(entry) < rank(merged[key]):
                merged[key] = {**entry, "pluginId": identifier}
    return merged


def write_providers(providers, config_dir=None):
    """Persist plugin-provided deploy trackers atomically when changed."""
    repos = {}
    if isinstance(providers, dict):
        for repo in sorted(providers):
            if not isinstance(repo, str) or not repo.strip():
                continue
            normalized = _normalize_provider_entry(providers[repo])
            if not normalized:
                continue
            key = os.path.realpath(os.path.expanduser(repo))
            if key not in repos:
                repos[key] = normalized
    path = providers_path(config_dir)
    serialized = json.dumps({"version": 1, "repos": dict(sorted(repos.items()))}, indent=2, sort_keys=True) + "\n"
    try:
        with open(path) as handle:
            if handle.read() == serialized:
                return False
    except OSError:
        pass
    os.makedirs(os.path.dirname(path), exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix=".%s." % PROVIDERS_FILE, dir=os.path.dirname(path))
    try:
        with os.fdopen(fd, "w") as handle:
            handle.write(serialized)
        os.replace(tmp, path)
    except BaseException:
        with contextlib.suppress(OSError):
            os.unlink(tmp)
        raise
    return True


def _config_entry_for_deploy(repo, config_dir=None):
    """Return ``(entry, ok)`` for `repo` from config.json, distinguishing a
    missing config file from an unreadable or malformed one."""
    if not isinstance(repo, str) or not repo.strip():
        return {}, False
    path = os.path.join(config_dir or os.path.join(os.path.expanduser("~"), ".orc"), "config.json")
    try:
        with open(path) as handle:
            config = json.load(handle)
    except FileNotFoundError:
        return {}, True
    except (OSError, ValueError):
        return {}, False
    if not isinstance(config, dict):
        return {}, False
    repos = config.get("repos")
    if repos is None:
        return {}, True
    if not isinstance(repos, dict):
        return {}, False
    target = os.path.realpath(os.path.expanduser(repo))
    merged = {}
    for key, value in repos.items():
        if isinstance(key, str) and key.strip() and isinstance(value, dict):
            if os.path.realpath(os.path.expanduser(key)) == target:
                merged.update(value)
    return merged, True


def release_settings_changed(current, posted):
    """A generic Settings save cannot grant or replace local plugin approval."""
    def selected(config):
        repos = config.get("repos")
        if not isinstance(repos, dict):
            return {}
        return {key: (value["cloudflareRelease"], value.get("deployCommand"))
                for key, value in repos.items() if isinstance(value, dict) and "cloudflareRelease" in value}
    return selected(current) != selected(posted)


def cloudflare_guidance(meta, config_dir=None):
    """Describe delivery without embedding shell text in prompts or status."""
    repo = project_key(meta) or meta.get("repoPath")
    if not repo:
        return ""
    repo = os.path.realpath(os.path.expanduser(repo))
    settings = project_settings.entry(repo, config_dir)
    provider = read_providers(config_dir).get(repo) or {}
    release = settings.get("cloudflareRelease")
    command = project_settings.deploy_command(settings)
    if "cloudflareRelease" in settings or provider.get("releaseId"):
        if command or not _matches_release(release, provider):
            return "Cloudflare delivery is blocked. Check the connection and reviewed procedure before retrying."
        return ("Orc runs the reviewed %s procedure after merges to main. "
                "Check orc-cloudflare status for covered steps. Do not duplicate them." % provider["site"])
    if provider.get("provider") != "cloudflare" and (provider.get("branchFilter") or {}).get("provider") != "cloudflare":
        if not command or not re.search(r"wrangler|cloudflare|cloud/connect/deploy", command, re.I):
            return ""
    if command:
        return ("The project's Deploy after merge command takes precedence over the Cloudflare account. "
                "Check its steps. Never duplicate a covered deploy or migration.")
    if provider.get("deployBranch") and target_branch(meta) not in (None, provider["deployBranch"]):
        return "Cloudflare publishes only the production branch. Do not deploy this branch."
    if provider.get("branchFilter"):
        branch = target_branch(meta)
        if branch and not deploy_branches.matches(provider["branchFilter"]["rules"], branch):
            return "Cloudflare Git builds exclude this branch. Check the project's other delivery rules."
        return "Cloudflare builds matching Git pushes. Orc follows them. Do not schedule another deploy."
    if provider.get("onRequest"):
        return "Cloudflare deploys only when asked. No automatic deploy or migration is covered."
    return "Orc publishes after merge. Do not duplicate it. Check migrations separately."


def _matches_release(release, provider):
    return (isinstance(release, dict) and bool(release.get("id")) and release.get("branch") == "main"
            and provider.get("pluginId") == "cloudflare" and provider.get("provider") == "cloudflare"
            and provider.get("site") == release.get("worker") and provider.get("releaseId") == release["id"])


def deploy_preview(meta, config_dir=None, *, branch=None):
    """Return ``"configured"``, ``"none"``, or ``"unknown"`` for whether Orc
    will queue a Deploy after merge (explicit command or matching plugin) for
    `meta`'s project and `branch`."""
    repo = meta.get("mainRepoPath") if isinstance(meta, dict) else None
    entry_cfg, cfg_ok = _config_entry_for_deploy(repo, config_dir)
    if not cfg_ok:
        return "unknown"
    raw_cmd = entry_cfg.get("deployCommand")
    if raw_cmd is not None and not isinstance(raw_cmd, str):
        return "unknown"
    if "cloudflareRelease" in entry_cfg:
        return "configured" if target_for(meta, config_dir, branch=branch) else "unknown"
    if project_settings.deploy_command(entry_cfg):
        return "configured"
    key = project_key(meta)
    if not key:
        return "unknown"
    try:
        with open(providers_path(config_dir)) as handle:
            data = json.load(handle)
    except FileNotFoundError:
        return "none"
    except (OSError, ValueError):
        return "unknown"
    raw = data.get("repos") if isinstance(data, dict) else None
    if not isinstance(raw, dict):
        return "unknown"
    provider = None
    for provider_repo, value in raw.items():
        if not isinstance(provider_repo, str) or not provider_repo.strip():
            continue
        if os.path.realpath(os.path.expanduser(provider_repo)) == key:
            provider = _normalize_provider_entry(value)
            if not provider:
                return "unknown"
            break
    if provider and provider.get("releaseId"):
        return "unknown"
    if not provider or provider.get("onRequest"):
        return "none"
    if provider.get("deployBranch"):
        return "configured" if (branch or target_branch(meta)) == provider["deployBranch"] else "none"
    policy = provider.get("branchFilter")
    if not policy:
        return "configured"
    clean_branch = branch.strip() if isinstance(branch, str) and branch.strip() else None
    if not clean_branch:
        return "configured" if provider.get("fallback") else "unknown"
    if deploy_branches.matches(policy["rules"], clean_branch):
        return "configured"
    return "configured" if provider.get("fallback") else "none"


def _comparison_project(meta):
    site = meta.get("evalSite")
    return isinstance(site, dict) and site.get("format") == "project"


def unrouted(meta, config_dir=None):
    """What a project that looks deployable, but that nothing deploys, says of
    itself: ``{project, name, asks, provider, config, command}``. None when
    something deploys it, it does not look deployable, or Orc cannot tell.
    ``asks`` is False once the user chose Don't ask for this project."""
    key = project_key(meta)
    if not key or deploy_preview(meta, config_dir) != "none" or key in read_providers(config_dir):
        return None
    settings, _ = _config_entry_for_deploy(key, config_dir)
    repo = Path(key)
    if (project_settings.live_url(settings) or project_settings.deploy_environment(settings)
            or (repo / ".vercel/project.json").is_file() or command_suggestions.deploys_from_github(repo)):
        return None
    host = command_suggestions.hosting(repo) or {}
    command = (command_suggestions.deploy_command(repo) or {}).get("command")
    if not host and not command and not _comparison_project(meta):
        return None
    setup = {"project": meta["mainRepoPath"], "name": repo.name, "asks": settings.get("deploySetup") is not False,
             "provider": host.get("provider"), "config": host.get("config"), "command": command}
    if host.get("worker"):
        commands = command_suggestions.worker_commands(repo, (repo / host["config"]).parent)
        setup.update(worker=host["worker"], build=commands["build"], command=commands["deploy"] or command,
                     missingDatabases=host["missingDatabases"], problem=commands["problem"])
    return setup


def target_for(meta, config_dir=None, *, branch=None, asked=False):
    """Resolved deploy target for a run's project, or None. ``asked`` is True
    for a deploy the user asked for, which an `onRequest` tracker needs.

    An explicit per-project `deployCommand` always takes precedence over a
    plugin-registered deploy provider.
    """
    repo = meta.get("mainRepoPath") if isinstance(meta, dict) else None
    settings = project_settings.entry(repo, config_dir)
    explicit = project_settings.deploy_command(settings)
    if explicit and "cloudflareRelease" not in settings:
        return {"command": explicit, "argv": None, "liveUrl": None}
    key = project_key(meta)
    if not key:
        return None
    entry = read_providers(config_dir).get(key)
    if "cloudflareRelease" in settings or (entry and entry.get("releaseId")):
        release = settings.get("cloudflareRelease")
        if explicit or not _matches_release(release, entry or {}):
            return None
        if (branch or target_branch(meta) or release["branch"]) != release["branch"]:
            return None
    if not entry or (entry.get("onRequest") and not asked):
        return None
    if entry.get("deployBranch"):
        branch = branch or target_branch(meta)
        if branch != entry["deployBranch"]:
            return None
    policy = entry.get("branchFilter")
    if policy:
        branch = branch or target_branch(meta) or collision_radar.default_branch_head(key)[0]
        if not deploy_branches.matches(policy["rules"], branch):
            entry = entry.get("fallback")
            if not entry:
                return None
    target = {"command": entry["label"], "argv": list(entry["argv"]), "liveUrl": None,
              **{key: entry[key] for key in SITE_FIELDS if entry.get(key)}}
    if entry.get("pluginId") == "cloudflare" and entry.get("workerId"):
        target["workerId"] = entry["workerId"]
    if entry.get("releaseId"):
        target["releaseId"] = entry["releaseId"]
        target["branch"] = settings["cloudflareRelease"]["branch"]
    if (policy or entry.get("deployBranch")) and branch:
        target["branch"] = branch
    return target


def command_for(meta, config_dir=None):
    """The deploy command or provider label saved for the run's project, or ''."""
    target = target_for(meta, config_dir)
    return target["command"] if target else ""


def request(meta, via, config_dir=None, clock=time.time, *, branch=None):
    """Queue a deploy on `meta` in place when its project has a deploy
    command, and say whether it did. The caller writes meta.json."""
    target = target_for(meta, config_dir, branch=branch, asked=via in ASKED_VIAS)
    if not target:
        return False
    previous = record(meta) if via in ASKED_VIAS and failed(meta) else {}
    meta["deploy"] = {"state": "queued", "via": via, "requestedAt": iso_now(clock),
                      **{key: previous[key] for key in APPROVAL_FIELDS if key in previous}}
    for key in ("workerId", "releaseId"):
        if target.get(key):
            meta["deploy"][key] = target[key]
    if "branch" in target:
        meta["deploy"]["branch"] = target["branch"]
    return True


def _retry_problem(meta, config_dir, reconciled=False):
    previous = record(meta) or {}
    if not failed(meta) or not previous.get("workerId"):
        return None
    target = target_for(meta, config_dir, asked=True) or {}
    if any(target.get(key) != previous.get(key) for key in ("workerId", "releaseId")):
        return "the Cloudflare release owner changed. Check the live version before scheduling another release"
    if previous.get("releaseId") and not reconciled:
        return "check the live version and migration state first, then use orc-cloudflare deploy --reconciled"
    return None


def retry(meta, config_dir=None, clock=time.time):
    """Queue a failed deploy again. Returns why it cannot, or None."""
    if not failed(meta):
        return "this run has no failed deploy"
    if problem := _retry_problem(meta, config_dir):
        return problem
    if not request(meta, "retry", config_dir, clock):
        return "this project has no deploy command; add one in its Delivery settings"
    return None


def ask(meta, config_dir=None, clock=time.time, *, expected=None, reconciled=False):
    """Queue the deploy the user asked for in Chat. Returns why it cannot, or
    None. Only what has merged ships, so a run with unmerged work is refused."""
    if pending(meta):
        return "this run is already deploying"
    if meta.get("branch") and not meta.get("mergeCommit") and meta.get("status") != "merged" \
            and meta.get("prState") != "merged":
        return "this run's changes have not merged yet; merge them first, then deploy"
    if problem := _retry_problem(meta, config_dir, reconciled):
        return problem
    before = dict(meta)
    if not request(meta, "chat", config_dir, clock):
        return "Orc has no way to deploy this project"
    if expected and any(meta["deploy"].get(k) != v for k, v in expected.items()):
        meta.clear()
        meta.update(before)
        return "the Worker or deploy owner changed. Check Cloudflare status"
    return None


def dismiss(meta, clock=time.time):
    """Mark a failed deploy dismissed in place. Returns why it cannot, or None."""
    if not failed(meta):
        return "this run has no failed deploy"
    if not dismissed(meta):
        meta["deploy"] = {**record(meta), "dismissedAt": iso_now(clock)}
    return None


def undismiss(meta):
    """Take a dismiss back in place, so the failed deploy asks again. Returns
    why it cannot, or None."""
    if not failed(meta):
        return "this run has no failed deploy"
    if record(meta).get("supersededBy"):
        return "a newer run is deploying this work"
    meta["deploy"] = {key: value for key, value in record(meta).items() if key != "dismissedAt"}
    return None


def project_key(meta):
    repo = meta.get("mainRepoPath") if isinstance(meta, dict) else None
    if not isinstance(repo, str) or not repo.strip():
        return None
    return os.path.realpath(os.path.expanduser(repo))


def target_branch(meta):
    """The branch the run merged into, when its meta names one."""
    transaction = meta.get("mergeMainTransaction")
    for value in ((transaction.get("targetBranch") if isinstance(transaction, dict) else None),
                  (record(meta) or {}).get("branch"), meta.get("mergeBranch"), meta.get("baseBranch"), meta.get("defaultBranch")):
        if isinstance(value, str) and value.strip():
            return value.strip()
    return None


def deploy_env(base=None):
    """The environment a deploy runs with: Orc's own, less the git state a
    hook may have left, so the login shell's profile decides the rest."""
    env = dict(os.environ if base is None else base)
    for key in list(env):
        if key.startswith("GIT_"):
            env.pop(key)
    return env


def _git(repo, *args, timeout=GIT_TIMEOUT):
    return subprocess.run(["git", "-C", repo, *args], capture_output=True, text=True,
                          errors="replace", timeout=timeout, env=deploy_env())


def _last_line(result, fallback):
    lines = [line.strip() for line in (result.stderr or result.stdout or "").splitlines() if line.strip()]
    return lines[-1] if lines else fallback


def prepare_checkout(repo, branch_hint=None, merged_commit=None, *, approved_commit=None):
    """Bring the project's checkout level with origin on its default branch
    and return ``(branch, short commit)``. Raises DeployError rather than
    deploy anything but origin's copy of that branch: a checkout on another
    branch, with uncommitted changes to tracked files, with commits origin
    lacks, or without the run's merge commit."""
    if not os.path.isdir(repo):
        raise DeployError("The project's checkout is missing at %s." % repo)
    try:
        current = _git(repo, "symbolic-ref", "--quiet", "--short", "HEAD").stdout.strip()
        branch = branch_hint
        if not branch:
            origin_head = _git(repo, "symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD").stdout.strip()
            branch = origin_head.split("/", 1)[1] if origin_head.startswith("origin/") else current or "main"
        if current != branch:
            raise DeployError("The project's checkout is on %s, not %s. Switch it back to %s and retry."
                              % (current or "a detached HEAD", branch, branch))
        if _git(repo, "status", "--porcelain", "--untracked-files=no").stdout.strip():
            raise DeployError("The project's checkout has uncommitted changes. Commit or discard them and retry.")
        has_origin = _git(repo, "remote", "get-url", "origin").returncode == 0
        if has_origin:
            remote = "refs/remotes/origin/%s" % branch
            fetched = _git(repo, "fetch", "--quiet", "origin", "+refs/heads/%s:%s" % (branch, remote))
            if fetched.returncode:
                raise DeployError("Could not fetch origin: %s" % _last_line(fetched, "git fetch failed"))
            head = _git(repo, "rev-parse", "HEAD").stdout.strip()
            if approved_commit and _git(repo, "rev-parse", remote).stdout.strip() != approved_commit:
                raise DeployError("The approved merge is no longer the latest. Check the latest merge.")
            behind = _git(repo, "merge-base", "--is-ancestor", head, remote).returncode == 0
            ahead = _git(repo, "merge-base", "--is-ancestor", remote, head).returncode == 0
            if behind and not ahead:
                merged = _git(repo, "merge", "--ff-only", "--quiet", remote)
                if merged.returncode:
                    raise DeployError("Could not bring %s level with origin: %s"
                                      % (branch, _last_line(merged, "git merge failed")))
            elif not behind:
                raise DeployError("%s has commits origin/%s does not. Push or drop them and retry."
                                  % (branch, branch))
        if approved_commit and (not has_origin or _git(repo, "rev-parse", "HEAD").stdout.strip() != approved_commit):
            raise DeployError("Could not verify the approved merge against origin.")
        if isinstance(merged_commit, str) and merged_commit.strip() and _git(
                repo, "merge-base", "--is-ancestor", merged_commit.strip(), "HEAD").returncode:
            raise DeployError("%s does not hold this run's merge %s yet." % (branch, merged_commit.strip()[:7]))
        commit = _git(repo, "rev-parse", "--short", "HEAD").stdout.strip()
    except subprocess.TimeoutExpired:
        raise DeployError("git timed out preparing the project's checkout.") from None
    except OSError as exc:
        raise DeployError("Could not run git: %s" % exc) from None
    return branch, commit


# The wrapper outlives orc-ui: it records the command's exit code beside the
# log, so a restart mid-deploy still learns how it ended.
_WRAPPER = '"$0" -lc "$1"; code=$?; printf "%s\\n" "$code" > "$2.tmp" && mv -f "$2.tmp" "$2"'
_ARGV_WRAPPER = 'exit_path="$1"; shift; "$@"; code=$?; printf "%s\\n" "$code" > "$exit_path.tmp" && mv -f "$exit_path.tmp" "$exit_path"'


def login_shell(env):
    shell = env.get("SHELL")
    return shell if shell and os.path.isabs(shell) and os.access(shell, os.X_OK) else "/bin/sh"


def spawn_command(command, cwd, log_path, exit_path, env):
    """Start `command` detached in the user's login shell. Returns the Popen."""
    with open(log_path, "ab") as log:
        return subprocess.Popen(["/bin/sh", "-c", _WRAPPER, login_shell(env), command, exit_path],
                                cwd=cwd, env=env, stdin=subprocess.DEVNULL, stdout=log,
                                stderr=subprocess.STDOUT, start_new_session=True)


def spawn_argv(argv, cwd, log_path, exit_path, env):
    """Start `argv` directly without shell interpolation. Returns the Popen."""
    with open(log_path, "ab") as log:
        return subprocess.Popen(["/bin/sh", "-c", _ARGV_WRAPPER, "_", exit_path, *argv],
                                cwd=cwd, env=env, stdin=subprocess.DEVNULL, stdout=log,
                                stderr=subprocess.STDOUT, start_new_session=True)


def marker_path(runs_dir, repo):
    """The project's running-deploy marker: beside its merge queue, under the
    same digest, so the queue can hold merges while it deploys."""
    digest = hashlib.sha256(str(merge_queue.repository_path(repo)).encode()).hexdigest()[:16]
    return os.path.join(runs_dir, ".deploy-%s.json" % digest)


def read_marker(path):
    try:
        with open(path) as handle:
            value = json.load(handle)
    except (OSError, ValueError):
        return None
    return value if isinstance(value, dict) else None


def deploying(runs_dir, digest):
    """Whether a deploy is running in the project whose merge queue file is
    `.merge-queue-<digest>.json`. Merges wait for it: they would change the
    checkout under the deploy."""
    marker = read_marker(os.path.join(runs_dir, ".deploy-%s.json" % digest))
    return bool(marker) and _alive(marker.get("pid"))


def _write_marker(path, value):
    tmp = path + ".tmp"
    with open(tmp, "w") as handle:
        json.dump(value, handle)
    os.replace(tmp, path)


def _alive(pid):
    if not isinstance(pid, int) or isinstance(pid, bool) or pid <= 0:
        return False
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        pass
    except (OSError, OverflowError):
        return False
    # kill(pid, 0) also succeeds for a wrapper that has exited but has no reaper yet.
    try:
        result = subprocess.run(["ps", "-o", "stat=", "-p", str(pid)],
                                capture_output=True, text=True, timeout=2)
    except (OSError, subprocess.TimeoutExpired):
        return True
    return result.returncode != 0 or not result.stdout.strip().startswith("Z")


def _exit_path(run_dir, attempt):
    if attempt is None:
        return os.path.join(run_dir, EXIT_NAME)
    if isinstance(attempt, str) and re.fullmatch(r"[0-9a-f]{32}", attempt):
        return os.path.join(run_dir, "%s-%s" % (EXIT_NAME, attempt))
    return None


def _exit_code(run_dir, current):
    attempt = current.get("attemptId")
    path = _exit_path(run_dir, attempt)
    if path is None:
        return None
    try:
        with open(path, "rb") as handle:
            if attempt is None:
                # Legacy wrappers used one filename, which may hold a previous result.
                started = parse_iso(current.get("startedAt"))
                if started is None or os.fstat(handle.fileno()).st_mtime < started:
                    return None
            raw = handle.read(5)
    except OSError:
        return None
    if re.fullmatch(rb"(0|[1-9][0-9]{0,2})\n", raw):
        code = int(raw)
        if code <= 255:
            return code
    return None


def read_log(path, limit=LOG_VIEW_BYTES):
    """The end of a deploy log, at most `limit` bytes, or ''."""
    try:
        with open(path, "rb") as handle:
            handle.seek(0, os.SEEK_END)
            size = handle.tell()
            handle.seek(max(0, size - limit))
            data = handle.read()
    except OSError:
        return ""
    text = data.decode("utf-8", "replace")
    if size > limit:
        text = text.split("\n", 1)[-1]
    return text


def log_tail(text, lines=TAIL_LINES):
    kept = [line.rstrip() for line in text.splitlines() if line.strip()]
    return "\n".join(kept[-lines:])


def _title(meta):
    title = meta.get("title")
    return " ".join(title.split())[:200] if isinstance(title, str) else ""


def _file_update(runs_dir):
    """read/write callbacks that work straight on run folders."""
    def read(run_id):
        try:
            with open(os.path.join(runs_dir, run_id, "meta.json")) as handle:
                value = json.load(handle)
        except (OSError, ValueError):
            return None
        return run_lifecycle.Snapshot(value) if isinstance(value, dict) else None

    def write(run_id, meta):
        path = os.path.join(runs_dir, run_id, "meta.json")
        try:
            run_lifecycle.write_meta(path, meta, caller="deployment")
        except (OSError, ValueError):
            return False
        return True
    return read, write


def _supersede(current, newest, at):
    """The failed record once `newest`'s deploy failed too. One the user
    dismissed stays as they left it."""
    if current.get("dismissedAt") and not current.get("supersededBy"):
        return current
    return {**current, "dismissedAt": current.get("dismissedAt") or at, "supersededBy": newest}


class Runner:
    """Starts and finishes queued deploys, one per project at a time. orc-ui's
    watcher calls `tick` with the ids of runs whose deploy is `pending` or
    `orphaned`; only the instance that owns the native app may run one."""

    def __init__(self, runs_dir, config_dir=None, *, read=None, write=None, lock=None,
                 spawn=spawn_command, prepare=prepare_checkout, clock=time.time,
                 timeout=TIMEOUT_SECONDS):
        default_read, default_write = _file_update(runs_dir)
        self.runs_dir = runs_dir
        self.config_dir = config_dir
        self.read = read or default_read
        self.write = write or default_write
        self.lock = lock
        self.spawn = spawn
        self.prepare = prepare
        self.clock = clock
        self.timeout = timeout
        self.children = {}
        self.address_checks = {}
        self.address_pool = ThreadPoolExecutor(max_workers=2, thread_name_prefix="deploy-address")

    def _update(self, run_id, change):
        """Re-read the run's meta, apply `change(meta)` and write it when it
        says so. Under the caller's lock when one was given."""
        def apply():
            meta = self.read(run_id)
            if meta is None or not change(meta):
                return False
            return self.write(run_id, meta)
        if self.lock is None:
            return apply()
        with self.lock:
            return apply()

    def tick(self, run_ids):
        # Reopen can remove meta.deploy while we still own its wrapper.
        for pid, child in list(self.children.items()):
            if child.poll() is not None:
                del self.children[pid]
        groups = {}
        for run_id in run_ids:
            meta = self.read(run_id)
            current = record(meta)
            key = project_key(meta) if current else None
            if key:
                groups.setdefault(key, []).append((run_id, meta, current))
        for runs in groups.values():
            self._tick_project(runs)
        active = {d.get("attemptId") for runs in groups.values() for _, _, d in runs if d["state"] == "running"}
        for attempt in self.address_checks.keys() - active:
            self.address_checks.pop(attempt).cancel()

    def _ask_again(self, runs):
        """The newest failed deploy left the project when its run was reopened
        or deleted: the last one it stood for asks instead, for the others too."""
        stood_for = {}
        for run_id, meta, current in runs:
            if orphaned(meta, self.read):
                stood_for.setdefault(current["supersededBy"], []).append((str(current.get("finishedAt") or ""), run_id, current))
        for waiting in stood_for.values():
            heir = max(waiting, key=lambda item: item[:2])[1]
            for _finished, run_id, current in waiting:
                def change(meta, run_id=run_id, current=current):
                    if record(meta) != current:
                        return False
                    if run_id == heir:
                        meta["deploy"] = {key: value for key, value in current.items() if key not in SUPERSEDED_FIELDS}
                    else:
                        meta["deploy"] = {**current, "supersededBy": heir}
                    return True
                self._update(run_id, change)

    def _tick_project(self, runs):
        self._ask_again(runs)
        leaders = {run_id for run_id, _meta, current in runs
                   if current["state"] == "running" and not current.get("coveredBy")}
        if leaders:
            for leader in sorted(leaders):
                self._check(leader, runs)
            return
        waiting = [(run_id, meta, current) for run_id, meta, current in runs
                   if current["state"] == "queued"
                   or (current["state"] == "running" and current.get("coveredBy") not in leaders)]
        if waiting:
            self._start(waiting)

    def _start(self, waiting):
        waiting.sort(key=lambda item: (str(item[2].get("requestedAt") or ""), item[0]))
        leader_id, leader_meta, queued = waiting[-1]
        branch_hint = target_branch(leader_meta)
        waiting = [item for item in waiting if target_branch(item[1]) == branch_hint]
        target = target_for(leader_meta, self.config_dir,
                            asked=any(item[2].get("via") in ASKED_VIAS for item in waiting))
        if any(item[2].get(key) != (target or {}).get(key)
               for item in waiting for key in ("releaseId", "workerId")):
            self._fail_waiting(waiting, {"state": "failed", "finishedAt": iso_now(self.clock),
                                         "error": "The Cloudflare procedure changed. Check ownership before retrying."},
                               branch_hint)
            return
        if not target:
            # The command was cleared since: the user deploys by hand again.
            for run_id, _meta, _current in waiting:
                self._update(run_id, lambda meta: meta.pop("deploy", None) is not None)
            return
        command = target["command"]
        argv = target.get("argv")
        started = iso_now(self.clock)
        repo = project_key(leader_meta)
        marker = marker_path(self.runs_dir, repo)
        current = read_marker(marker)
        if current and _alive(current.get("pid")):
            # A deploy is still running: a stale write took its record back to
            # queued. Put the record back rather than start it twice.
            leader = current.get("leader")
            for run_id, _meta, waiting_record in waiting:
                if run_id == leader:
                    fields = {key: current.get(key) for key in
                              ("state", "command", "branch", "commit", "startedAt",
                               "pid", "attemptId", *SITE_FIELDS)}
                    self._finish_record(leader, fields, expected=waiting_record)
                    break
            return
        attempt = uuid.uuid4().hex
        try:
            with self._merge_lock(repo):
                pin = {"approved_commit": queued["approvedCommit"]} if queued.get("approvedCommit") else {}
                branch, commit = self.prepare(repo, branch_hint, leader_meta.get("mergeCommit"), **pin)
                if pin and (argv or command != queued.get("approvedCommand")
                            or target != target_for(leader_meta, self.config_dir, branch=branch, asked=True)):
                    raise DeployError("The approved deploy command changed. Check the latest settings.")
                if target.get("workerId") and target != target_for(
                        leader_meta, self.config_dir, branch=branch,
                        asked=any(item[2].get("via") in ASKED_VIAS for item in waiting)):
                    raise DeployError("Cloudflare delivery changed during checkout. Check the current owner.")
                base = {"state": "running", "command": command, "branch": branch, "commit": commit,
                        "startedAt": started, "attemptId": attempt}
                base.update({key: target[key] for key in SITE_FIELDS if target.get(key)})
                if any(_comparison_project(m) for _, m, _ in waiting):
                    # Pin the approved target at launch. A later settings edit
                    # must not send someone to a different, unchecked site.
                    settings = project_settings.entry(repo, self.config_dir)
                    base["liveUrl"] = (project_settings.live_url(settings) or target.get("liveUrl")
                                       or project_settings.live_url({"liveUrl": _command_site_url(command)}))
                child = self._spawn(leader_id, repo, base, argv=argv, run_env={
                    "ORC_DEPLOY_RUN_ID": leader_id, "ORC_DEPLOY_TITLE": _title(leader_meta),
                    "ORC_DEPLOY_VIA": str(queued.get("via") or "")})
        except DeployError as exc:
            self._fail_waiting(waiting, {"state": "failed", "command": command, "branch": branch_hint,
                                         "startedAt": started, "finishedAt": started, "error": str(exc),
                                         **{key: target.get(key) for key in SITE_FIELDS}},
                               branch_hint)
            return
        self._finish_record(leader_id, dict(base, pid=child.pid), expected=queued)
        for run_id, _meta, waiting_record in waiting[:-1]:
            self._finish_record(run_id, dict(base, coveredBy=leader_id), expected=waiting_record)

    def _fail_waiting(self, waiting, fields, branch):
        """Fail queued runs whose deploy never started. The last one leads."""
        saved = [self._finish_record(run_id, fields, expected=current) for run_id, _meta, current in waiting]
        if saved[-1]:
            self._settle_earlier_failures(waiting[-1][0], fields["finishedAt"], branch, shipped=False)

    @contextlib.contextmanager
    def _merge_lock(self, repo):
        """orc-merge-main's lock on the project's checkout, held while the
        deploy prepares the checkout and starts, so it never races a merge."""
        path = merge_queue.lock_path(self.runs_dir, repo)
        with open(path, "a+") as handle:
            deadline = time.monotonic() + LOCK_WAIT_SECONDS
            while True:
                try:
                    fcntl.flock(handle.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
                    break
                except BlockingIOError:
                    if time.monotonic() >= deadline:
                        raise DeployError("A merge into the project's checkout is still running. Retry once it lands.") from None
                    time.sleep(0.1)
            try:
                yield
            finally:
                fcntl.flock(handle.fileno(), fcntl.LOCK_UN)

    def _spawn(self, leader_id, repo, fields, *, argv=None, run_env=None):
        """Start the leader's deploy and mark the project as deploying."""
        run_dir = os.path.join(self.runs_dir, leader_id)
        log_path = os.path.join(run_dir, LOG_NAME)
        exit_path = _exit_path(run_dir, fields["attemptId"])
        command = fields["command"]
        env = {**deploy_env(), **(run_env or {})}
        try:
            with open(log_path, "w") as log:
                log.write("$ %s\n# on %s at %s, %s\n\n" %
                          (command, fields["branch"], fields["commit"], fields["startedAt"]))
            if argv and self.spawn is spawn_command:
                child = spawn_argv(argv, repo, log_path, exit_path, env)
            else:
                child = self.spawn(command, repo, log_path, exit_path, env)
        except OSError as exc:
            raise DeployError("Could not start the deploy: %s" % exc) from None
        self.children[child.pid] = child
        try:
            _write_marker(marker_path(self.runs_dir, repo), dict(fields, leader=leader_id, pid=child.pid))
        except OSError:
            pass
        return child

    def _finish_record(self, run_id, fields, *, expected):
        """Replace the run's deploy record's outcome fields, keeping why it was
        queued."""
        def change(meta):
            current = record(meta)
            if current != expected:
                return False
            keys = ("via", "requestedAt", "releaseId", "workerId", *APPROVAL_FIELDS)
            kept = {key: current[key] for key in keys if key in current}
            meta["deploy"] = {**kept, **{key: value for key, value in fields.items() if value is not None}}
            return True
        return self._update(run_id, change)

    def _stop(self, pid):
        """Stop a deploy's process group: TERM, then KILL after a grace."""
        try:
            os.killpg(pid, signal.SIGTERM)
        except OSError:
            return
        deadline = time.monotonic() + KILL_GRACE_SECONDS
        child = self.children.get(pid)
        while time.monotonic() < deadline:
            if (child.poll() is not None) if child is not None else not _alive(pid):
                return
            time.sleep(0.1)
        try:
            os.killpg(pid, signal.SIGKILL)
        except OSError:
            pass

    def _check(self, leader_id, runs):
        meta = self.read(leader_id)
        current = record(meta)
        if not current or current["state"] != "running" or current.get("coveredBy"):
            return
        run_dir = os.path.join(self.runs_dir, leader_id)
        pid = current.get("pid")
        child = self.children.get(pid)
        running = child.poll() is None if child is not None else _alive(pid)
        code = None
        error = None
        if running:
            started = parse_iso(current.get("startedAt"))
            if started is None or self.clock() - started < self.timeout:
                return
            self._stop(pid)
            error = "The deploy took longer than %d minutes, so Orc stopped it." % (self.timeout // 60)
        else:
            code = _exit_code(run_dir, current)
            if code is None:
                error = "The deploy stopped before it reported how it ended."
        ok = code == 0 and error is None
        verified = None
        if ok and any(_comparison_project(m) for rid, m, d in runs
                      if rid == leader_id or d.get("coveredBy") == leader_id):
            verified = False
            address = current.get("liveUrl")
            if address:
                # Keep ticking other projects while DNS or the site catches up.
                attempt = current["attemptId"]
                check = self.address_checks.get(attempt)
                if check is None:
                    self.address_checks[attempt] = self.address_pool.submit(
                        live_check.check_live_url, "Comparison site", address)
                    return
                if not check.done():
                    return
                verified = check.exception() is None and check.result() is True
                del self.address_checks[attempt]
        marker = marker_path(self.runs_dir, project_key(meta))
        saved = read_marker(marker) or {}
        if (saved.get("leader") == leader_id and saved.get("pid") == pid
                and saved.get("attemptId") == current.get("attemptId") and not (running and _alive(pid))):
            try:
                os.unlink(marker)
            except OSError:
                pass
        finished = iso_now(self.clock)
        fields = {"state": "deployed" if ok else "failed", "command": current.get("command"),
                  "siteVerified": verified,
                  "branch": current.get("branch"), "commit": current.get("commit"),
                  "startedAt": current.get("startedAt"), "finishedAt": finished,
                  "exitCode": code, "error": error, **{key: current.get(key) for key in SITE_FIELDS}}
        saved_result = self._finish_record(leader_id, fields, expected=current)
        for run_id, _meta, other in runs:
            if run_id != leader_id and other.get("coveredBy") == leader_id and other["state"] == "running":
                self._finish_record(run_id, dict(fields, coveredBy=leader_id), expected=other)
        if saved_result:
            # A failure also stands for the runs that shared it, which finished with it.
            self._settle_earlier_failures(leader_id, current.get("startedAt") if ok else finished,
                                          current.get("branch"), shipped=ok)

    def _settle_earlier_failures(self, leader_id, until, branch, *, shipped):
        """Stop the project's other failed deploys, finished by `until`, asking
        for attention. A deploy that succeeded shipped their merges too. One
        that failed asks for all of them, when its run is merged: only a merged
        run's failed deploy asks for the user."""
        leader = self.read(leader_id)
        if not shipped and (leader or {}).get("status") != "merged":
            return
        key = project_key(leader)
        try:
            names = [name for name in os.listdir(self.runs_dir) if not name.startswith(".")]
        except OSError:
            return
        for run_id in names:
            if run_id == leader_id:
                continue
            meta = self.read(run_id)
            current = record(meta)
            if (not current or current["state"] != "failed" or project_key(meta) != key
                    or (not shipped and meta.get("status") != "merged")
                    or str(current.get("finishedAt") or "") > str(until or "")
                    or (target_branch(meta) or branch) != branch):
                continue

            def change(fresh, leader_id=leader_id):
                now = record(fresh)
                if not now or now["state"] != "failed":
                    return False
                if shipped:
                    covered = {key: value for key, value in now.items() if key not in SUPERSEDED_FIELDS}
                    fresh["deploy"] = {**covered, "state": "deployed", "coveredBy": leader_id}
                else:
                    fresh["deploy"] = _supersede(now, leader_id, iso_now(self.clock))
                return fresh["deploy"] != now
            self._update(run_id, change)


_GITHUB_SLUG_RE = re.compile(r"^[\w.-]+/[\w.-]+$")
_HEX_COMMIT_RE = re.compile(r"^[0-9a-fA-F]{4,64}$")
_COMMAND_TOKEN_RE = re.compile(r"[^\s'\";&|()<>]+")


def _candidate_repo_path(token):
    if not token or token.startswith(("-", "/", "~")) or "://" in token or "=" in token:
        return None
    cleaned = token
    while cleaned.startswith("./"):
        cleaned = cleaned[2:]
    if not cleaned or cleaned.endswith("/"):
        return None
    parts = cleaned.split("/")
    if any(part in ("", ".", "..") for part in parts):
        return None
    if "/" not in token and ("." not in cleaned or cleaned.startswith(".") or cleaned.endswith(".")):
        return None
    return cleaned


def _tracked_blobs_uncached(repo, ref, paths):
    if not repo or not ref or not paths or not os.path.isdir(repo):
        return frozenset()
    query = "".join(f"{ref}:{path}\n" for path in paths)
    try:
        result = subprocess.run(
            ["git", "-C", repo, "cat-file", "--batch-check=%(objecttype)"],
            input=query, capture_output=True, text=True, errors="replace",
            timeout=GIT_TIMEOUT, env=deploy_env())
    except (subprocess.TimeoutExpired, OSError):
        return frozenset()
    if result.returncode != 0:
        return frozenset()
    lines = result.stdout.splitlines()
    return frozenset(path for path, line in zip(paths, lines) if line.strip() == "blob")


@functools.lru_cache(maxsize=256)
def _tracked_blobs_for_commit(repo, commit, paths):
    return _tracked_blobs_uncached(repo, commit, paths)


def _command_github_links(command, github_slug, repo, ref, *, immutable_ref=False):
    if not isinstance(command, str) or not command or not repo or not ref:
        return []
    matches = []
    seen = []
    seen_set = set()
    for match in _COMMAND_TOKEN_RE.finditer(command):
        path = _candidate_repo_path(match.group(0))
        if not path:
            continue
        matches.append((match.start(), match.end(), path))
        if path not in seen_set:
            seen_set.add(path)
            seen.append(path)
    if not matches:
        return []
    paths_key = tuple(seen)
    real_repo = os.path.realpath(os.path.expanduser(repo))
    blobs = (_tracked_blobs_for_commit(real_repo, ref, paths_key)
             if immutable_ref else _tracked_blobs_uncached(real_repo, ref, paths_key))
    if not blobs:
        return []
    encoded_ref = quote(ref, safe="/")
    return [
        {
            "start": start,
            "end": end,
            "path": path,
            "url": f"https://github.com/{github_slug}/blob/{encoded_ref}/{quote(path, safe='/')}",
        }
        for start, end, path in matches if path in blobs
    ]


def _command_site_url(command):
    """Read one literal SITE_URL assignment without evaluating the deploy command."""
    if not isinstance(command, str) or "SITE_URL=" not in command:
        return ""
    lexer = shlex.shlex(command, posix=True, punctuation_chars=True)
    lexer.whitespace_split = True
    lexer.commenters = ""  # A URL can include a fragment.
    try:
        words = list(lexer)
    except ValueError:
        return ""
    prefix = True
    url = None
    for word in words:
        if word.startswith("#"):
            break
        if not prefix or not re.match(r"^[A-Za-z_]\w*=", word):
            prefix = word in ("&&", ";")
            continue
        if word.startswith("SITE_URL="):
            if url is not None:
                return ""
            url = word.removeprefix("SITE_URL=")
    if not url or re.search(r"[\s$`\\{}]", url):
        return ""
    return url


def view(runs_dir, run_id, meta, titles=None, *, github_slug=None, repo=None, live_url=None, config_dir=None):
    """What the run's Chat card shows, or None when the run has no deploy."""
    current = record(meta)
    if not current:
        return None
    covered = current.get("coveredBy")
    source = covered if isinstance(covered, str) and covered and "/" not in covered else run_id
    log = read_log(os.path.join(runs_dir, source, LOG_NAME)) if current["state"] != "queued" else ""
    out = {key: current.get(key) for key in ("state", "via", "requestedAt", "command", "branch", "commit",
                                             "startedAt", "finishedAt", "exitCode", "error", "dismissedAt",
                                             "provider", "site", "detailsUrl")
           if current.get(key) is not None}
    if current["state"] == "queued" and config_dir is not None:
        target = target_for(meta, config_dir, branch=out.get("branch"), asked=current.get("via") in ASKED_VIAS)
        for key in ("command", "provider", "site", "detailsUrl"):
            if target and key not in out and target.get(key):
                out[key] = target[key]
        if "branch" not in out:
            branch = (target.get("branch") if target else None) or target_branch(meta)
            if branch:
                out["branch"] = branch
        if "commit" not in out and current.get("via") != "retry":
            merge_commit = meta.get("mergeCommit")
            if isinstance(merge_commit, str) and _HEX_COMMIT_RE.fullmatch(merge_commit.strip()):
                out["commit"] = merge_commit.strip()[:7]
    out["log"] = log
    if current["state"] == "deployed":
        resolved_live = live_url or current.get("liveUrl") or _command_site_url(current.get("command"))
        if _comparison_project(meta):
            out["siteVerified"] = current.get("siteVerified") is True
            resolved_live = current.get("liveUrl") if out["siteVerified"] else None
        cleaned_live = project_settings.live_url({"liveUrl": resolved_live})
        if cleaned_live:
            out["liveUrl"] = cleaned_live
    if current["state"] == "failed":
        out["tail"] = current.get("error") or log_tail(log)
    for key in RUN_LINKS:
        other = current.get(key)
        if isinstance(other, str) and other:
            out[key] = other
            title = (titles or {}).get(other)
            if title:
                out[key + "Title"] = title
    if isinstance(github_slug, str) and _GITHUB_SLUG_RE.fullmatch(github_slug):
        branch = out.get("branch") if isinstance(out.get("branch"), str) and out.get("branch").strip() else None
        commit = out.get("commit") if isinstance(out.get("commit"), str) and _HEX_COMMIT_RE.fullmatch(out.get("commit").strip()) else None
        if branch:
            out["branchUrl"] = f"https://github.com/{github_slug}/tree/{quote(branch.strip(), safe='/')}"
        if commit:
            out["commitUrl"] = f"https://github.com/{github_slug}/commit/{commit.strip()}"
        file_ref = commit.strip() if commit else (branch.strip() if branch else None)
        links = _command_github_links(
            out.get("command"), github_slug, repo or project_key(meta), file_ref,
            immutable_ref=bool(commit))
        if links:
            out["commandLinks"] = links
    return out
