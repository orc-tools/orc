"""Which run a QA window tests with: a run in another repository whose app
this run's app is tested through, such as the local MCP server that reads a
Rails branch.

Pure choices over run metadata. ui/serve.py reads the runs and starts the
servers; this module only decides which run is linked and what the picker
offers.

A run's link lives in its meta as ``qaLink``: ``{"runId": "<id>"}`` once the
person picked a run, ``{"runId": null}`` once they pressed Unlink. Without
the key, QA links a run by itself when the plan's other repository has one
run, or one stack of runs (its top, which holds every part).
"""

from __future__ import annotations

import os
import re

LINK = "qaLink"
CLOSED = frozenset({"merged", "merged-to-parent", "cancelled"})
OPTIONS_LIMIT = 30
ENV_NAME = re.compile(r"[A-Za-z_][A-Za-z0-9_]{0,63}")
PR_URL = re.compile(r"https://github\.com/([\w.-]+)/([\w.-]+)/pull/(\d+)/?")


def project_key(meta: dict) -> str | None:
    path = meta.get("mainRepoPath") or meta.get("repoPath")
    return os.path.realpath(os.path.expanduser(path.rstrip("/"))) if isinstance(path, str) and path else None


def project_name(meta: dict) -> str:
    key = project_key(meta)
    return os.path.basename(key) if key else ""


def is_open(meta: dict) -> bool:
    """A run another run's QA can test with: not closed, not an answered
    question or plan, and on a branch of its own."""
    if not isinstance(meta, dict) or meta.get("status") in CLOSED or meta.get("outcome") == "question":
        return False
    if meta.get("route") in ("planning-session", "qa"):
        return False
    branch = meta.get("branch")
    return isinstance(branch, str) and bool(branch.strip())


def pull_request(meta: dict) -> dict | None:
    """{url, repo, number} of the run's pull request, from its first PR link."""
    urls = [meta.get("prUrl")] + list(meta.get("prUrls") or [] if isinstance(meta.get("prUrls"), list) else [])
    for url in urls:
        match = PR_URL.fullmatch(url) if isinstance(url, str) else None
        if match:
            return {"url": url, "repo": match.group(2), "number": int(match.group(3))}
    return None


def stack_parents(meta: dict) -> list[str]:
    """The runs this run is built on, as Split and stacked plan steps record
    them: `stackedOn` rows, else the older single `basedOnRun`."""
    rows = meta.get("stackedOn")
    if not isinstance(rows, list) or not rows:
        based = meta.get("basedOnRun")
        rows = [based] if isinstance(based, dict) else []
    return [row["runId"] for row in rows if isinstance(row, dict) and isinstance(row.get("runId"), str)]


def stacks(runs: dict) -> list[list[str]]:
    """The runs of one repository as stacks, each top first and walking down
    to the run it was built on. A run no other run in `runs` is built on is a
    top; a lone run is a stack of one. Stacks come in `runs` order."""
    parents = {run_id: [parent for parent in stack_parents(meta) if parent in runs and parent != run_id]
               for run_id, meta in runs.items()}
    below = {parent for found in parents.values() for parent in found}
    ordered = []
    for top in (run_id for run_id in runs if run_id not in below):
        chain, seen, current = [], set(), top
        while current is not None and current not in seen:
            chain.append(current)
            seen.add(current)
            current = parents[current][0] if parents[current] else None
        ordered.append(chain)
    return ordered


def candidates(run_id: str, meta: dict, group_ids, open_runs: dict) -> dict:
    """{run id: meta} of the runs this run's QA may link by itself: the
    group's open runs in other repositories, with the open runs stacked on
    them (Split's parts), in group order. Runs in this run's own repository
    are never linked by themselves."""
    own = project_key(meta)
    found = {}
    for other in group_ids:
        other_meta = open_runs.get(other)
        if other != run_id and other_meta is not None and project_key(other_meta) != own:
            found[other] = other_meta
    grew = True
    while grew:
        grew = False
        for other, other_meta in open_runs.items():
            if other in found or other == run_id or project_key(other_meta) == own:
                continue
            if any(parent in found for parent in stack_parents(other_meta)):
                found[other] = other_meta
                grew = True
    return found


def auto_link(found: dict) -> str | None:
    """The run to link when there is one clear choice: every candidate is in
    one repository and they make one stack. Its top holds every part."""
    if not found or len({project_key(meta) for meta in found.values()}) != 1:
        return None
    tops = stacks(found)
    return tops[0][0] if len(tops) == 1 else None


def linked_id(meta: dict, auto: str | None) -> tuple[str | None, bool]:
    """(the linked run id, whether QA picked it by itself)."""
    link = meta.get(LINK)
    if isinstance(link, dict) and "runId" in link:
        chosen = link.get("runId")
        return (chosen if isinstance(chosen, str) and chosen else None), False
    return auto, auto is not None


def _label(meta: dict, run_id: str) -> str:
    return (meta.get("title") if isinstance(meta.get("title"), str) and meta.get("title").strip() else run_id).strip()


def option(run_id: str, meta: dict, part: int | None = None, top: bool = False) -> dict:
    pr = pull_request(meta)
    return {"runId": run_id, "title": _label(meta, run_id), "project": project_name(meta),
            "pr": pr, "part": part, "top": top}


def options(run_id: str, meta: dict, found: dict, open_runs: dict, linked: str | None) -> list[dict]:
    """What the picker offers, the plan's runs first: each stack top first
    with its part numbers (part 1 at the bottom), then the other open runs in
    other repositories, newest first as `open_runs` lists them. The linked
    run is always offered, so the picker can show it."""
    own = project_key(meta)
    listed, seen = [], set()
    for chain in stacks(found):
        for index, other in enumerate(chain):
            part = len(chain) - index if len(chain) > 1 else None
            listed.append(option(other, found[other], part, top=index == 0 and len(chain) > 1))
            seen.add(other)
    for other, other_meta in open_runs.items():
        if len(listed) >= OPTIONS_LIMIT:
            break
        if other in seen or other == run_id or project_key(other_meta) == own:
            continue
        listed.append(option(other, other_meta))
        seen.add(other)
    if linked and linked not in seen and linked in open_runs:
        listed.insert(0, option(linked, open_runs[linked]))
    return listed


def env_name(server: dict | None) -> str | None:
    """The variable the linked project's dev server reads its app address
    from (`linkedAppEnv` in its Live dev server setting), or None."""
    value = server.get("linkedAppEnv") if isinstance(server, dict) else None
    return value if isinstance(value, str) and ENV_NAME.fullmatch(value) else None
