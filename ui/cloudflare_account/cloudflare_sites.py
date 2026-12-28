"""Which of the account's sites are Orc projects, and how each one deploys."""
from __future__ import annotations

import os
import sys
import time
import urllib.parse

import cloudflare_builds as builds
import project_settings

from cloudflare_account import handover

LABEL = "Cloudflare Workers · %s"
TRACKER = "track_deploy.py"
NO_READ = "Cloudflare did not let Orc read this account's builds. Connect again and allow every permission."


def accounts(token, opener=None):
    """Every account the sign-in reaches, ``[{"id", "name"}]``."""
    data = builds.api_json(builds.CF_API + "/accounts?per_page=50", token, opener=opener)
    rows = data.get("result") if isinstance(data, dict) else None
    return [{"id": row["id"], "name": str(row.get("name") or "Cloudflare account")}
            for row in rows or [] if isinstance(row, dict) and isinstance(row.get("id"), str) and row["id"]]


def explain(error):
    """A failed read as a sentence for the card."""
    if error.status in (401, 403):
        return NO_READ
    return "Orc could not read Cloudflare just now (%s). It tries again by itself." % error


def discover(repo, account_id, token, opener=None, clock=time.monotonic, *, selected=None):
    """The site one project deploys to, or None."""
    slug = builds.github_slug(repo)
    wrangler = builds.find_wrangler(repo)
    if selected:
        from pathlib import Path
        path = Path(repo) / selected
        if not path.is_relative_to(repo) or path.resolve() != path or path.name not in builds.WRANGLER_FILES:
            return None
        wrangler = builds.parse_wrangler(path)
        if not wrangler:
            return None
    if not slug and not wrangler:
        return None
    found = builds.discover_cloudflare(slug, wrangler, token, account_id, opener, clock, strict=True)
    if not found:
        return None
    named = wrangler is not None and wrangler["name"] == found["scriptName"]
    return {"slug": slug, "cloudflare": found,
            "wranglerDir": os.path.dirname(wrangler["path"]) if named else None}


def scan(link, opener=None, clock=time.monotonic):
    """Read the account and match its sites to Orc's projects."""
    try:
        token = link.token()
        found = accounts(token, opener=opener)
    except builds.ApiError as error:
        with link.change() as state:
            state["error"] = explain(error)
        return
    with link.change() as state:
        chosen = (state.get("account") or {}).get("id")
        account = next((row for row in found if row["id"] == chosen), found[0] if len(found) == 1 else None)
        state["accounts"] = found
        state["error"] = None if found else "This Cloudflare sign-in has no account Orc can read."
        if account:
            state["account"] = account
        else:
            state.pop("account", None)
            state.pop("sites", None)
    if not account:
        return
    known = link.state().get("sites") or {}
    sites, problem = {}, None
    for repo in builds.configured_repos(link.config_dir):
        try:
            release = project_settings.entry(repo, link.config_dir).get("cloudflareRelease")
            selected = release.get("config") if isinstance(release, dict) else None
            record = discover(repo, account["id"], token, opener=opener, clock=clock, selected=selected)
        except builds.ApiError as error:
            # What Orc knew of a site stays through a bad minute at Cloudflare.
            problem, record = explain(error), known.get(repo)
        if record:
            sites[repo] = record
    others = 0
    if problem is None:
        scripts = builds.cloudflare_account_state(token, account["id"], opener=opener, clock=clock)["scripts"]
        others = max(0, len(scripts) - len({row["cloudflare"]["scriptName"] for row in sites.values()}))
    with link.change() as state:
        # Someone may have disconnected or picked another account meanwhile.
        if (state.get("account") or {}).get("id") == account["id"]:
            state.update(sites=sites, others=others, error=problem, checkedAt=link.clock())


def builds_itself(record):
    """Whether Cloudflare builds this site from its GitHub repository."""
    return builds.cloudflare_build_project(record) is not None


def deploys_after_merge(state, repo):
    return (state.get("deployAfterMerge") or {}).get(repo) is True


def first_deploy(state, repo):
    """`{"account"}` while a project the user chose to put on Cloudflare has
    yet to get there, with the `worker` name once Orc has begun, or None."""
    found = (state.get("firstDeploy") or {}).get(repo)
    return found if isinstance(found, dict) and found.get("account") else None


def _tracker_argv(repo, root, config_dir):
    return [sys.executable or "python3", "-B", os.path.join(str(root), TRACKER),
            "--repo", repo, "--config-dir", str(config_dir)]


def first_deploy_entry(repo, waiting, root, config_dir):
    """How Orc deploys a project Cloudflare has never seen. Its site is only
    known once the merged Wrangler configuration names it."""
    entry = {"label": "Cloudflare Workers", "argv": _tracker_argv(repo, root, config_dir), "provider": "cloudflare",
             "detailsUrl": "https://dash.cloudflare.com/%s/workers-and-pages" % waiting["account"]}
    if waiting.get("approval"):
        # Only the reviewed commit may create this Worker. Automatic delivery
        # starts after the first upload is confirmed.
        entry.update(onRequest=True, workerId=waiting["approval"], deployBranch=waiting["branch"], site=waiting["worker"])
        entry["argv"].extend(["--worker-id", waiting["approval"]])
    return entry


def tracker_entry(repo, record, state, root, config_dir):
    """How Orc deploys this site or follows its deploy (ui/deploys.py), or None."""
    site = record["cloudflare"]
    name = site["scriptName"]
    own = builds_itself(record)
    if not own and not record.get("wranglerDir"):
        return None
    entry = {
        "label": LABEL % name,
        "argv": _tracker_argv(repo, root, config_dir),
        "provider": "cloudflare",
        "site": name,
        "liveUrl": site.get("liveUrl"),
        "detailsUrl": (builds.cloudflare_builds_url if own else builds.cloudflare_deployments_url)(site["accountId"], name),
    }
    entry["workerId"] = handover.worker_id(site)
    entry["argv"].extend(["--worker-id", entry["workerId"]])
    approved = (state.get("workerTargets") or {}).get(repo)
    if approved:
        if (site["accountId"] != approved["account"] or name != approved["worker"]
                or site.get("scriptId") != approved["tag"] or record.get("slug") != approved["slug"]):
            return None
        if not own:
            entry["deployBranch"] = approved["branch"]
    if own:
        entry["branchFilter"] = {"provider": "cloudflare", "rules": site.get("branchRules"),
                                 "productionBranch": site.get("productionBranch")}
    elif not deploys_after_merge(state, repo):
        entry["onRequest"] = True
    return entry


def summary(repo, record, state):
    """One row of the account card, and of ``orc-cloudflare sites``."""
    site = record["cloudflare"]
    own = builds_itself(record)
    live = site.get("liveUrl") or ""
    return {"repo": repo, "name": site["scriptName"], "liveUrl": live, "host": urllib.parse.urlsplit(live).netloc,
            "builds": own, "branch": site.get("productionBranch") if own else None,
            "canDeploy": own or bool(record.get("wranglerDir")),
            "deployAfterMerge": not own and deploys_after_merge(state, repo)}
