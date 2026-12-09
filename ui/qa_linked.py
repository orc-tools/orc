"""Review in Orc's linked pull requests: the pull requests in other
repositories that a reviewed one links to, or that link to it. Each is
checked out in its own project and joins the QA run as a participant of
`meta.repositories`, so `orc-worktree adopt-checkout --repo-id` starts its
app beside the reviewed one's, and the QA window shows every app."""

import json
import os
import re
from pathlib import Path

import run_lifecycle

LINKED_FIELDS = ("url", "repo", "number", "title", "author", "baseRef", "project", "checkout")
# The QA window's own app targets, so no participant id can name them.
RESERVED_IDS = ("pr", "main")
# What an app's files say about it being an MCP server.
MCP_PACKAGES = ("@modelcontextprotocol/sdk", "fastmcp", "mcp-framework")
MCP_GEMS = re.compile(r"""^\s*gem\s+["'](?:mcp|fast-mcp|model-context-protocol)["']""", re.M)
MCP_PYTHON = re.compile(r"""(?:^|["'\s])(?:mcp|fastmcp)(?:\[[\w,]+\])?\s*(?:[<>=~!]=?|["',\n]|$)""", re.M)


def brief_entries(linked):
    """What inputs/qa.json records about each linked pull request."""
    return [{key: pull[key] for key in LINKED_FIELDS} for pull in linked or ()]


def participant_id(repo, taken):
    """A roster id from the repository's name, unique within the run."""
    base = re.sub(r"[^a-z0-9]+", "-", repo.split("/")[-1].lower()).strip("-") or "repo"
    found, number = base, 2
    while found in taken:
        found, number = "%s-%d" % (base, number), number + 1
    taken.add(found)
    return found


def roster(brief, project, checkout, operation):
    """The meta fields that make each linked pull request a participant of
    the QA run, or {} when it has none. `operation()` makes a new worktree
    operation, so the QA window says the app is starting from the first
    paint. The primary participant keeps the root worktree block."""
    linked = brief.get("linked") or []
    if not linked or not isinstance(project, str) or not project:
        return {}
    taken = set(RESERVED_IDS)
    repositories = [{"id": participant_id(brief["repo"], taken), "primary": True,
                     "mainRepoPath": project, "repoPath": checkout}]
    for pull in linked:
        repositories.append({
            "id": participant_id(pull["repo"], taken), "mainRepoPath": pull["project"],
            "repoPath": pull["checkout"],
            "pullRequest": {key: pull[key] for key in ("url", "repo", "number", "title")},
            # The checkout is the Pull requests plugin's, so Orc never deletes it.
            "worktree": {"enabled": True, "path": pull["checkout"], "managedByOrc": False,
                         "operation": operation()},
        })
    return {"repositoriesVersion": 1, "repositories": repositories}


def participants(meta):
    """The run's linked participants, in roster order."""
    repositories = meta.get("repositories") if isinstance(meta, dict) else None
    return [repo for repo in repositories if isinstance(repo, dict) and repo.get("primary") is not True
            and isinstance(repo.get("pullRequest"), dict) and isinstance(repo.get("id"), str)
            ] if isinstance(repositories, list) else []


def participant(meta, repo_id):
    return next((repo for repo in participants(meta) if repo["id"] == repo_id), None)


def project_name(repo):
    """A participant's project folder name, as Orc names a project's app."""
    return os.path.basename(str(repo.get("mainRepoPath") or "").rstrip("/")) or repo["id"]


def worktree(repo):
    return repo.get("worktree") if isinstance(repo.get("worktree"), dict) else {}


def update(run_dir, repo_id, change):
    """Applies `change(participant)` to one linked participant under the
    run's lock, so `orc-worktree`, which writes the roster too, keeps its
    changes. `change` returns False to write nothing."""
    path = Path(run_dir) / "meta.json"
    with run_lifecycle.locked_run(path.parent):
        try:
            meta = run_lifecycle.Snapshot(json.loads(path.read_bytes()))
        except (OSError, ValueError):
            return False
        found = participant(meta, repo_id)
        if found is None or change(found) is False:
            return False
        run_lifecycle.write_locked(path, meta, caller="qa-linked")
    return True


def is_mcp_server(checkout):
    """True when the checkout's own files say it is an MCP server: its
    package.json, Gemfile or Python project depends on an MCP server SDK."""
    if not isinstance(checkout, str) or not os.path.isdir(checkout):
        return False

    def read(name):
        try:
            with open(os.path.join(checkout, name), encoding="utf-8") as handle:
                return handle.read(256 * 1024)
        except (OSError, UnicodeDecodeError):
            return ""

    try:
        package = json.loads(read("package.json") or "{}")
    except ValueError:
        package = {}
    if isinstance(package, dict) and any(
            name in (package.get(key) or {}) for key in ("dependencies", "devDependencies")
            if isinstance(package.get(key), dict) for name in MCP_PACKAGES):
        return True
    if MCP_GEMS.search(read("Gemfile")):
        return True
    return any(MCP_PYTHON.search(read(name)) for name in ("pyproject.toml", "requirements.txt"))


def mcp_participant(meta, named=None):
    """The linked participant an MCP step calls: the one the step names
    (`mcp.app`, a participant id or repository), else the only linked
    checkout that is an MCP server. None sends the step to the reviewed app."""
    found = participants(meta)
    if isinstance(named, str) and named:
        wanted = named.lower()
        return next((repo for repo in found if wanted in (
            repo["id"], str(repo["pullRequest"].get("repo") or "").lower(),
            str(repo["pullRequest"].get("repo") or "").lower().split("/")[-1])), None)
    servers = [repo for repo in found if is_mcp_server(worktree(repo).get("path") or repo.get("repoPath"))]
    return servers[0] if len(servers) == 1 else None
