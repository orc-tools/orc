"""Explicit opt-in for reviewed, self-publishing Worker procedures."""
from __future__ import annotations

import hashlib
import json
import os
import re
import time
from pathlib import Path
import subprocess
import sys
from urllib.parse import quote

import cloudflare_builds as builds
import deploys
import project_settings

from cloudflare_account import cloudflare_link, procedures

Error = cloudflare_link.CloudflareError
FIELD = "cloudflareRelease"


def fingerprint(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True).encode()).hexdigest()


def worker_id(site):
    return fingerprint([site["accountId"], site["scriptName"], bool(site.get("autoBuild")),
                        site.get("branchRules") or []])


def project(config, path):
    if not isinstance(path, str) or not path:
        raise Error("Choose a configured checkout.")
    repo = os.path.realpath(os.path.expanduser(path))
    matches = [v for k, v in config.get("repos", {}).items()
               if os.path.realpath(os.path.expanduser(k)) == repo]
    if len(matches) != 1 or not isinstance(matches[0], dict) or not os.path.isdir(repo):
        raise Error("Choose one accessible checkout without duplicate Orc settings.")
    return repo, matches[0]


def checkout(repo, branch="main", *, commit=None, files=()):
    def git(*args):
        try:
            return subprocess.run(["git", "-C", repo, *args], capture_output=True, text=True, timeout=10,
                                  check=True, env=builds.clean_env()).stdout.strip()
        except (OSError, subprocess.SubprocessError):
            raise Error("Cannot verify the release checkout.") from None

    head = git("rev-parse", "HEAD")
    if (os.path.realpath(git("rev-parse", "--show-toplevel")) != repo
            or git("symbolic-ref", "--short", "HEAD") != branch
            or head != git("rev-parse", "--verify", "refs/remotes/origin/" + branch)
            or (commit and head != commit)
            or git("--no-optional-locks", "-c", "core.fsmonitor=false", "status", "--porcelain", "-uno")):
        raise Error(f"Use the clean {branch} checkout at origin/{branch}.")
    if files:
        production = git("for-each-ref", "--format=%(symref)", "refs/remotes/origin/HEAD")
        if production and production != "refs/remotes/origin/" + branch:
            raise Error("The production branch changed. Review the deploy again.")
        git("ls-files", "--error-unmatch", "--", *files)
    return fingerprint(git("remote", "get-url", "origin"))


def selection(repo, settings, link, command):
    state = link.state()
    account = link.account(state)
    if not account:
        raise cloudflare_link.NotConnected()
    if (state.get("deployAfterMerge") or {}).get(repo) or settings.get("mergeBranch") not in (None, "", "main"):
        raise Error("Check the merge branch and turn off the competing Worker trigger first.")
    try:
        spec = procedures.describe(repo, command)
    except ValueError as exc:
        raise Error(str(exc)) from None
    site = ((state.get("sites") or {}).get(repo) or {}).get("cloudflare") or {}
    if site and (site.get("scriptName") != spec["worker"] or site.get("autoBuild")
                 or site.get("accountId") != account["id"]):
        raise Error("The matched Worker or Git trigger conflicts with this procedure.")
    provider = deploys.read_providers(link.config_dir).get(repo)
    if provider and (provider.get("pluginId") != "cloudflare" or provider.get("site") != spec["worker"]
                     or provider.get("branchFilter") or provider.get("fallback")):
        raise Error("Another provider already owns delivery. Check its triggers first.")
    release = {**spec, "repo": repo, "origin": checkout(repo), "branch": "main", "environment": "default",
               "account": fingerprint(account["id"]), "connection": fingerprint(state["signIn"].get("at"))}
    return {**release, "id": fingerprint(release)}


def account_reader(link, account_id, opener):
    """Read complete lists directly before an upload. Missing data cannot prove availability."""
    base = builds.CF_API + "/accounts/" + quote(account_id, safe="")
    token = link.token()

    def rows(path):
        data = builds.api_json(base + path, token, opener=opener)
        info = data.get("result_info", {}) if isinstance(data, dict) else None
        if (not isinstance(data, dict) or data.get("success") is not True
                or not isinstance(data.get("result"), list)
                or any(not isinstance(row, dict) for row in data["result"])
                or not isinstance(info, dict) or info.get("total_pages", 1) not in (0, 1)
                or info.get("total_count", len(data["result"])) != len(data["result"])
                or (info.get("cursors") and (not isinstance(info["cursors"], dict) or info["cursors"].get("after")))):
            raise Error("Could not verify complete Cloudflare delivery information.")
        return data["result"]
    return rows


def verify_worker(link, release, opener):
    """Read the exact Worker and all its triggers. A missing response is not an empty list."""
    account = link.account()
    if not account or fingerprint(account["id"]) != release["account"]:
        raise Error("Check the connected account.")
    rows = account_reader(link, account["id"], opener)
    workers = [item for item in rows("/workers/scripts") if item.get("id") == release["worker"]]
    if len(workers) != 1:
        raise Error("The selected Worker was not found in this account.")
    tag = workers[0].get("tag") or release["worker"]
    if any(builds.enabled_trigger(row) for row in rows("/builds/workers/" + quote(tag, safe="") + "/triggers")):
        raise Error("Cloudflare already builds this Worker. Keep the Git trigger and do not publish twice.")
    return account["id"]


def reviewed(settings):
    release = settings.get(FIELD)
    if not isinstance(release, dict) or settings.get("deployCommand"):
        raise Error("The reviewed release conflicts with project settings.")
    try:
        command = procedures.command_for(release.get("kind"))
    except (KeyError, TypeError, ValueError):
        raise Error("Unknown Cloudflare procedure.") from None
    if release.get("id") != fingerprint({k: v for k, v in release.items() if k != "id"}):
        raise Error("The saved procedure changed. Check project settings.")
    return release, command


def compare(repo, settings, link):
    if FIELD in settings:
        release, _ = reviewed(settings)
        action = "undo"
    else:
        release = selection(repo, settings, link, settings.get("deployCommand"))
        action = "adopt"
    return {key: release[key] for key in ("worker", "branch", "config", "environment", "steps", "manual", "id")} | {
        "action": action, "project": Path(repo).name,
        "account": (link.account() or {}).get("name") or "Disconnected"}


def change(service, data):
    link = service.link()
    config = project_settings.read_config(link.config_dir)
    repo, settings = project(config, data.get("project"))
    proposal = compare(repo, settings, link)
    action = data.get("action")
    if action == "preview":
        return proposal
    if (action != proposal["action"] or data.get("approval") != proposal["id"]
            or data.get("confirm") != action + " " + proposal["worker"]):
        raise Error("Review the current procedure and confirm the exact Worker first.")
    consume_confirmation(link, data, proposal["id"] + " " + data["confirm"])
    return apply_change(service, link, repo, settings, proposal, action)


def consume_confirmation(link, data, expected):
    nonce = data.get("receipt")
    if not isinstance(nonce, str) or not re.fullmatch("[0-9a-f]{48}", nonce):
        raise Error("Confirm this action in the local owner terminal.")
    receipt = Path(link.folder) / ("approval-" + nonce)
    try:
        if (receipt.is_symlink() or not receipt.is_file() or time.time() - receipt.stat().st_mtime > 60
                or receipt.read_text() != expected):
            raise Error("The owner confirmation is missing or expired.")
        receipt.unlink()
    except OSError:
        raise Error("The owner confirmation has expired.") from None


def apply_change(service, link, repo, settings, proposal, action):
    if action == "adopt":
        release = selection(repo, settings, link, settings["deployCommand"])
        if release["id"] != proposal["id"]:
            raise Error("The procedure changed. Preview again.")
    else:
        release, command = reviewed(settings)
        current_release = selection(repo, settings, link, command)
        if current_release["origin"] != release["origin"] or current_release["digest"] != release["digest"]:
            raise Error("The release files changed. Restore the reviewed procedure before reactivating it.")
    account_id = verify_worker(link, release, service.opener)
    verify_credentials(repo, release, account_id)
    staged = provider(service.root, repo, release, link) if action == "adopt" else None
    if action == "adopt" and not staged:
        raise Error("The Cloudflare connection changed. Preview again.")

    def switch(current):
        _, entry = project(current, repo)
        if (entry != settings or compare(repo, entry, link) != proposal
                or (action == "undo" and selection(repo, entry, link, command) != current_release)):
            raise Error("The settings or procedure changed. Preview again.")
        if action == "adopt":
            del entry["deployCommand"]
            entry[FIELD] = release
        else:
            del entry[FIELD]
            entry["deployCommand"] = command

    service.context["switch_deploy_owner"](repo, switch, staged)
    return {"owner": "Cloudflare account" if action == "adopt" else "project command", "site": release["worker"]}


def releases(config_dir):
    for key, entry in project_settings.read_config(config_dir).get("repos", {}).items():
        if isinstance(entry, dict) and FIELD in entry:
            yield os.path.realpath(os.path.expanduser(key)), entry[FIELD]


def provider(root, repo, release, link):
    if not isinstance(release, dict) or not release.get("id") or not release.get("worker"):
        return None
    state = link.state()
    account = link.account(state)
    if (not account or release.get("account") != fingerprint(account["id"])
            or release.get("connection") != fingerprint(state["signIn"].get("at"))):
        return None
    return {"provider": "cloudflare", "site": release["worker"], "releaseId": release["id"],
            "workerId": worker_id({"accountId": account["id"], "scriptName": release["worker"]}),
            "label": "Cloudflare account · " + release["worker"] + " · reviewed procedure",
            "argv": [sys.executable, "-B", str(root / "track_deploy.py"), "--repo", repo,
                     "--config-dir", link.config_dir, "--release", release["id"]]}


def login_command(command, account_id):
    # Project credentials stay in the login environment. Never inject the account token.
    env = deploys.deploy_env()
    guard = ('if [ -n "${CLOUDFLARE_ENV:-}" ] || [ "${CLOUDFLARE_ACCOUNT_ID:-$1}" != "$1" ] || '
             '[ "${CF_ACCOUNT_ID:-$1}" != "$1" ]; then echo "Check the Wrangler account and environment."; '
             'exit 1; fi; export CLOUDFLARE_ACCOUNT_ID="$1"; shift; ')
    return [deploys.login_shell(env), "-lc", guard + command, "orc-cloudflare", account_id], env


def verify_credentials(repo, release, account_id):
    """Read the project's Wrangler identity privately before any release step."""
    folder = Path(repo) / Path(release["config"]).parent
    tool = "./node_modules/.bin/wrangler"
    if release["kind"] == "connect":
        # The helper itself runs pinned Wrangler outside the repository.
        import tempfile
        folder = Path(tempfile.gettempdir())
        tool = "npx --offline --yes wrangler@4.176.0"
    args, env = login_command(tool + " whoami --json", account_id)
    required = {"workers_scripts:write", "workers_routes:write", "zone:read"}
    if release["kind"] == "listening":
        required.add("d1:write")
    try:
        result = subprocess.run(args, cwd=folder, env=env, stdin=subprocess.DEVNULL, capture_output=True,
                                timeout=30, check=True)
        identity = json.loads(result.stdout)
        if (identity.get("loggedIn") is True and account_id in [row["id"] for row in identity["accounts"]]
                and required.issubset(identity["tokenPermissions"])):
            return
    except (OSError, subprocess.SubprocessError, AttributeError, KeyError, TypeError, ValueError):
        pass
    raise Error("Cannot confirm the project's Wrangler account and permissions. Check whoami --json locally.")


def execute(repo, link, expected, opener, out):
    _, settings = project(project_settings.read_config(link.config_dir), repo)
    release, command = reviewed(settings)
    if not link.account():
        raise Error("Connect Cloudflare before running this release.")
    if (release["id"] != expected or release.get("repo") != repo
            or not deploys.target_for({"mainRepoPath": repo}, link.config_dir)):
        raise Error("The release owner changed. Review before retrying.")
    if release["kind"] == "connect" and not os.path.lexists(Path(repo) / "cloud/connect/deploy.mjs"):
        print("Connect helper absent. Nothing to publish.", file=out)
        return 0
    if selection(repo, settings, link, command) != release:
        raise Error("The release procedure or account changed. Review before retrying.")
    verify_credentials(repo, release, link.account()["id"])
    account_id = verify_worker(link, release, opener)
    _, latest = project(project_settings.read_config(link.config_dir), repo)
    if latest != settings or selection(repo, latest, link, command) != release:
        raise Error("The release changed during verification.")
    args, env = login_command(command, account_id)
    print("Running the reviewed %s procedure." % release["worker"], file=out, flush=True)
    return subprocess.run(args, cwd=repo, env=env, stdin=subprocess.DEVNULL).returncode
