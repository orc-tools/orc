"""Find Rails traffic in Datadog and match it against local release history."""
from __future__ import annotations

import hashlib
import re
from collections import defaultdict
from pathlib import Path
from urllib.parse import urlsplit

from delivery_status import SHA, git

from .client import OPERATIONS, SITES, Unavailable

MAX_TARGETS = 8
RESCAN_SECONDS = 30 * 60
PRODUCTION = {"production", "prod", "live"}


def mcp_site(url):
    try:
        target = urlsplit(url)
    except ValueError:
        return None
    if target.scheme == "https" and target.path.rstrip("/") == "/v1/mcp":
        return next((site for site in SITES if target.netloc == "mcp." + site), None)
    return None


def connections(store):
    """List saved header names only. An OAuth grant for MCP does not authorize the metrics API."""
    if not store:
        return []
    found = []
    for entry in store.servers():
        site = mcp_site(entry["url"])
        if site and any(key.lower() == "authorization" for key in entry.get("headers", [])):
            found.append({"id": entry["id"], "name": entry["name"], "site": site})
    return found


def bearer(store, identifier, site):
    if store:
        with store.lock:
            if any(row["id"] == identifier and row["site"] == site for row in connections(store)):
                for name, value in store.header_values(identifier).items():
                    if name.lower() == "authorization" and re.fullmatch(r"Bearer [!-~]{1,4096}", value, re.I):
                        return value.split(" ", 1)[1]
    raise Unavailable("Reconnect the saved Datadog token in MCP Client or enter a token in Settings.")


def commit_index(projects, runs):
    """Short version tags must resolve to one project, including when repositories share history."""
    index = defaultdict(set)
    for project in projects:
        for run in runs.get(project, []):
            commit = run["commit"]
            index[commit[:7]].add((commit, project))
        repo = Path(project).expanduser()
        if (repo / "config/application.rb").is_file() or (repo / "Gemfile").is_file():
            history = git(str(repo), "rev-list", "--first-parent", "--max-count=500", "HEAD") or ""
            for commit in history.splitlines():
                if SHA.fullmatch(commit):
                    index[commit[:7]].add((commit, project))
    return index


def identify(service, versions, index, projects):
    owners = {project for version in versions for sha, project in index.get(version[:7], ())
              if version.startswith(sha) or sha.startswith(version)}
    if owners:
        return (owners.pop(), "commit") if len(owners) == 1 else (None, None)
    # A name match selects a service only. Run attribution still requires a trace and Git blame.
    name = service.lower().replace("_", "-")
    plain = re.sub(r"-(?:web|api|worker|workers|sidekiq)$", "", name)
    matches = [p for p in projects if Path(p).name.lower().replace("_", "-") in {name, plain}]
    return (matches[0], "name") if len(matches) == 1 else (None, None)


def target_id(*fields):
    return hashlib.sha256("\0".join(fields).encode()).hexdigest()[:16]


def find_targets(traffic, projects, runs):
    """Prefer the outer request counter when Rails also instruments its inner controller."""
    groups = defaultdict(set)
    for service, env, operation, version in traffic:
        versions = groups[service, env, operation]
        if SHA.fullmatch(version):
            versions.add(version.lower())
    index = commit_index(projects, runs) if groups else {}
    targets, choices, seen = [], [], set()
    for (service, env, operation), versions in sorted(groups.items(), key=lambda pair: OPERATIONS.index(pair[0][2])):
        family = (service, env, operation == "sidekiq.job")
        if family in seen:
            continue
        seen.add(family)
        project, reason = identify(service, versions, index, projects)
        target = {"service": service, "env": env, "operation": operation, "resource": ""}
        if project and env.lower() in PRODUCTION:
            targets.append({**target, "project": project, "match": reason,
                            "id": target_id(project, service, env, operation)})
        else:
            choices.append({**target, "project": project, "id": target_id(service, env, operation)})
    targets.sort(key=lambda item: (item["match"] != "commit", item["service"], item["operation"]))
    choices.sort(key=lambda item: (item["env"].lower() not in PRODUCTION, not item["project"], item["service"]))
    return targets[:MAX_TARGETS], choices, len(targets) > MAX_TARGETS
