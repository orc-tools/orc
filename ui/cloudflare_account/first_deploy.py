"""Review a first Worker for an already-pushed project. Only the local
owner's matching confirmation may put the reviewed commit on the deploy queue."""
from __future__ import annotations

import contextlib
import os
from pathlib import Path
import re
from urllib.parse import quote

import cloudflare_builds as builds
import command_suggestions
import deploys
import project_settings

from cloudflare_account import cloudflare_link, cloudflare_sites, handover, procedures

Error = cloudflare_link.CloudflareError


def local_target(repo, link, branch, commit=None):
    """Resolve everything from Orc, Git and the merged files, never posted paths or commands."""
    state = link.state()
    account = link.account(state)
    if not account or link.missing_scopes(state):
        raise cloudflare_link.NotConnected("Connect Cloudflare with all requested permissions first.")
    _, settings = handover.project(project_settings.read_config(link.config_dir), repo)
    if (project_settings.deploy_command(settings) or handover.FIELD in settings
            or project_settings.live_url(settings) or project_settings.deploy_environment(settings)
            or settings.get("mergeBranch") not in (None, "", branch)
            or (Path(repo) / ".vercel/project.json").is_file()):
        raise Error("Check the production branch and the existing deploy owner in project settings.")
    slug = builds.github_slug(repo)
    config = builds.find_wrangler(repo)
    if not slug or not config or not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,62}", config["name"]):
        raise Error("Use a GitHub project with one named Worker in its Wrangler configuration.")
    path = Path(config["path"])
    relative = path.relative_to(repo).as_posix()
    root = Path(repo)
    try:
        procedures.check_ci(root)
        procedures.worker_config(root, relative, config["name"], {})
    except (ValueError, OSError, TypeError):
        raise Error("Check for a competing CI deploy, a custom Wrangler build or an ambiguous configuration.") from None
    if config["accountId"] not in ("", account["id"]):
        raise Error("The Wrangler configuration names another Cloudflare account.")
    if config["missingDatabases"]:
        raise Error("Set a production D1 database_id for " + ", ".join(config["missingDatabases"]) + " first.")
    commands = command_suggestions.worker_commands(root, path.parent)
    if commands["problem"]:
        raise Error(commands["problem"])
    files = [relative]
    package = commands["package"] / "package.json"
    if package.is_file():
        if package.is_symlink():
            raise Error("Use a tracked package.json in this checkout.")
        files.append(package.relative_to(root).as_posix())
    origin = handover.checkout(repo, branch, commit=commit, files=files)
    return {"worker": config["name"], "config": relative, "slug": slug, "branch": branch, "origin": origin,
            "account": account["id"], "accountName": account["name"], "build": commands["build"],
            "connection": state["signIn"]["at"], "deploy": commands["deploy"]}


def verify_owner(link, target, opener):
    """A Git build may own this repository under a different Worker name."""
    account = link.account()
    if not account or account["id"] != target["account"]:
        raise Error("The connected account changed. Review the deploy again.")
    read = handover.account_reader(link, target["account"], opener)
    found = False
    for script in read("/workers/scripts"):
        name = script.get("id") or script.get("name")
        tag = script.get("tag") or name
        if not isinstance(name, str) or not name or not isinstance(tag, str):
            raise Error("Cloudflare did not identify every Worker.")
        match = target["worker"] in (name, script.get("name"))
        if match:
            if found or not script.get("tag") or tag != target.get("tag"):
                raise Error("The Worker name is taken. Orc never replaces another Worker.")
            found = True
        for trigger in read("/builds/workers/" + quote(tag, safe="") + "/triggers"):
            if not builds.enabled_trigger(trigger):
                continue
            slug = builds.trigger_repo_slug(trigger)
            if match or not slug or slug.casefold() == target["slug"].casefold():
                raise Error("A Cloudflare Git build may already deploy this project. Check its trigger first.")
    if target.get("tag") and not found:
        raise Error("The approved Worker no longer exists.")


def _plan(meta, link, run_id, when):
    repo = deploys.project_key(meta)
    target = local_target(repo, link, deploys.target_branch(meta), meta["mergeCommit"])
    return {**target, "repo": repo, "runId": run_id, "when": when, "commit": meta["mergeCommit"]}


def review(service, data):
    run_id, when = data.get("runId"), data.get("when")
    if not isinstance(run_id, str) or when not in ("once", "merges"):
        raise Error("Choose a merged run and when to deploy.")
    link = service.link()
    meta = service.context["first_deploy_candidate"](run_id)
    plan = _plan(meta, link, run_id, when)
    repo = plan["repo"]
    approval = handover.fingerprint(plan)
    preview = data.get("action") == "preview"
    if not preview and (data.get("action") != "publish" or data.get("approval") != approval
                        or data.get("confirm") != "Publish " + plan["worker"]):
        raise Error("Review the current commit, Worker, account and deploy schedule before publishing.")
    verify_owner(link, plan, service.opener)
    if preview:
        return {key: plan[key] for key in ("accountName", "worker", "branch", "commit", "config",
                                           "slug", "build", "deploy", "when")} | {"approval": approval}

    @contextlib.contextmanager
    def register(current):
        if _plan(current, link, run_id, when) != plan or not service._live():
            raise Error("The deploy changed. Check the current target again.")
        waiting = {**plan, "approval": approval}
        with link.change() as state:
            if (link.account(state) or {}).get("id") != plan["account"] or any(
                    repo in (state.get(key) or {}) for key in ("sites", "firstDeploy", "workerTargets", "deployAfterMerge")):
                raise Error("The account or deploy owner changed. Check the project again.")
            if any(entry.get("account") == plan["account"] and entry.get("worker") == plan["worker"]
                   for entry in (state.get("firstDeploy") or {}).values()):
                raise Error("Another project already requested this Worker.")
            state.setdefault("firstDeploy", {})[repo] = waiting
        try:
            yield
        except Exception:
            with link.change() as state:
                if cloudflare_sites.first_deploy(state, repo) == waiting:
                    del state["firstDeploy"][repo]
            raise

    service.context["queue_first_deploy"](run_id, repo, approval, register)
    return {"queued": True, "site": plan["worker"]}


def check_upload(repo, link, target, worker_id, opener):
    """Recheck on the runner's fetched checkout, including after the build."""
    actual = local_target(repo, link, target["branch"], target.get("commit"))
    if any(actual[key] != target[key] for key in actual):
        raise Error("The reviewed Worker, build, repository or account changed.")
    provider = deploys.read_providers(link.config_dir).get(repo) or {}
    if (not worker_id or provider.get("workerId") != worker_id or provider.get("pluginId") != "cloudflare"
            or provider.get("deployBranch") != target["branch"] or provider.get("branchFilter")
            or provider.get("site") != target["worker"]):
        raise Error("Another provider may own this deploy.")
    if target.get("approval") and (worker_id != target["approval"]
                                   or os.environ.get("ORC_DEPLOY_RUN_ID") != target["runId"]):
        raise Error("Only the approved run may publish this first Worker.")
    verify_owner(link, target, opener)
