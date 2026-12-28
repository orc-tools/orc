"""Share discovery with Pull requests. Fetch jobs in batches and discussions only on change."""
from __future__ import annotations

import hashlib
import json
import re
import subprocess
import tempfile
import time

import run_pull_request
import zerohands_review

from datetime import datetime

CHECKS = """statusCheckRollup { state contexts(first: 100) {
  pageInfo { hasNextPage }
  nodes { ... on CheckRun { id name detailsUrl conclusion completedAt } }
} }"""
PULL = """pullRequest(number: %d) {
  state headRefOid headRefName baseRefOid isCrossRepository author { login }
  commits(last: 1) { nodes { commit { %s } } }
}"""
MAIN = """defaultBranchRef { name target { ... on Commit {
  oid parents(first: 1) { nodes { oid } } associatedPullRequests(first: 5) {
    nodes { number merged author { login } mergeCommit { oid } }
  } %s
} } }"""
SHA = re.compile(r"[a-f0-9]{40}")
REPO = re.compile(r"[A-Za-z0-9_-][\w.-]*/[A-Za-z0-9_-][\w.-]*", re.ASCII)


def digest(data):
    return hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()


def read(repo, endpoint, *, pages=False, raw=False):
    if not REPO.fullmatch(repo):
        raise ValueError("Invalid GitHub repository.")
    args = ["gh", "api", "--hostname", "github.com", f"repos/{repo}/{endpoint}"]
    if pages:
        args += ["--paginate", "--slurp"]
    res = subprocess.run(args, capture_output=True, timeout=60, cwd=tempfile.gettempdir())
    if res.returncode:
        if b"rate limit" in res.stderr.lower():
            raise ValueError("GitHub rate limit reached. Retrying later.")
        raise ValueError("GitHub could not read " + endpoint.split("?")[0] + ". Check access or expired logs.")
    if raw:
        return res.stdout.decode(errors="replace")
    body = json.loads(res.stdout)
    return [row for page in body for row in (page["check_runs"] if isinstance(page, dict) else page)] if pages else body


def comments(repo, number, viewer, own, verdict=None):
    rows = []
    for path in (f"pulls/{number}/comments", f"pulls/{number}/reviews", f"issues/{number}/comments"):
        for item in read(repo, path + "?per_page=100", pages=True):
            login = (item.get("user") or {}).get("login")
            body = (item.get("body") or "").strip()
            if not login or not body or (login.lower() == viewer.lower()) == own:
                continue
            if item.get("state") in ("PENDING", "DISMISSED"):
                continue
            if own and path.startswith("issues") and item["user"].get("type") == "Bot":
                continue
            at = item.get("submitted_at") or item.get("created_at")
            if item["user"].get("type") == "Bot" and zerohands_review.covered_by_approval(verdict or {}, login, at):
                continue
            rows.append({"id": path + "/" + str(item["id"]), "text": body[:5000], "author": login,
                         "at": at, "path": item.get("path"),
                         "sha": item.get("original_commit_id") or item.get("commit_id"), "url": item.get("html_url")})
    return sorted(rows, key=lambda r: r["at"] or "")


def discussion(store, rule, row, viewer, event):
    own = rule["trigger"]["type"] == "feedback"
    prefix = rule["id"] + ":" + row["url"]
    token = digest([row["updatedAt"], row["headOid"], row.get("reviewActivity"), row.get("feedback")])
    if store.get(prefix) == token or (own and not row.get("feedback")):
        return
    rows = comments(row["repo"], row["number"], viewer, own, row.get("zerohands"))
    if own:
        feedback = {item["login"].lower().removesuffix("[bot]") for item in row["feedback"]}
        rows = [r for r in rows if r["author"].lower().removesuffix("[bot]") in feedback
                and r["at"] >= (row.get("lastCommitAt") or "")
                and not store.get(prefix + r["id"] + digest(r["text"]))]
    if rows:
        request = viewer.lower() in [x.lower() for x in row.get("requestedReviewers", [])]
        key = digest([rows, None if own else (event["sha"], request, row.get("reviewActivity"))])
        yield rule, key, {**event, "comments": rows, "requested": request,
                          "author": rows[-1]["author"] if own else event["author"]}
        if own:
            for comment in rows:
                store.put(prefix + comment["id"] + digest(comment["text"]), True)
    store.put(prefix, token)


def failures(commit, event):
    rollup = commit.get("statusCheckRollup") or {}
    context = rollup.get("contexts") or {}
    if (context.get("pageInfo") or {}).get("hasNextPage"):
        return [{"name": j["name"], "id": str(j["id"]), "at": j["completed_at"]}
                for j in read(event["repo"], f'commits/{event["sha"]}/check-runs?per_page=100', pages=True)
                if j.get("conclusion") in ("failure", "timed_out", "startup_failure")
                and "/actions/runs/" in (j.get("details_url") or "")]
    jobs = []
    for node in context.get("nodes") or []:
        found = re.search(r"/actions/runs/\d+(?:/attempts/\d+)?/job/(\d+)", node.get("detailsUrl") or "")
        if found and node.get("conclusion") in ("FAILURE", "TIMED_OUT", "STARTUP_FAILURE"):
            jobs.append({"name": node.get("name"), "id": found[1], "at": node.get("completedAt")})
    return jobs


def check_events(store, rule, event, commit):
    jobs = failures(commit, event)
    ref = "head:" + event["url"]
    current = {"sha": event["sha"], "jobs": sorted(j["id"] for j in jobs),
               "state": (commit.get("statusCheckRollup") or {}).get("state")}
    old = store.get(ref)
    # A look that Orc stopped in the middle of never handed its news over.
    old = (old or {}).get("before", old)
    green = not jobs and old and old != current and current["state"] == "SUCCESS"
    store.put(ref, {**current, "before": old} if green else current)
    if jobs:
        yield rule, digest([ref, current["sha"], current["jobs"]]), {**event, "jobs": jobs}
    elif green:
        yield rule, digest([ref, current["sha"], old]), {**event, "green": True}
        store.put(ref, current)


def target(node, event, repo, viewer):
    if event:
        pr = node.get("pullRequest") or {}
        commits = (pr.get("commits") or {}).get("nodes") or []
        if pr.get("state") != "OPEN" or (pr.get("author") or {}).get("login") != viewer or not commits:
            return None
        return ({**event, "sha": pr["headRefOid"], "base": pr["baseRefOid"],
                 "fork": pr["isCrossRepository"], "branch": pr["headRefName"]}, commits[0]["commit"])
    branch = node.get("defaultBranchRef") or {}
    commit = branch.get("target") or {}
    parents = (commit.get("parents") or {}).get("nodes") or []
    merged = next((p for p in (commit.get("associatedPullRequests") or {}).get("nodes", [])
                   if p["merged"] and (p.get("author") or {}).get("login") == viewer
                   and (p.get("mergeCommit") or {}).get("oid") == commit.get("oid")), None)
    if parents and merged:
        return ({"repo": repo, "number": merged["number"], "title": "After merging #" + str(merged["number"]),
                 "author": viewer, "sha": commit["oid"], "base": parents[0]["oid"], "main": True,
                 "branch": branch["name"], "url": "https://github.com/" + repo}, commit)


def poll(store, manager, rules, projects):
    if time.time() < store.get("retry", 0):
        return
    if not manager:
        raise ValueError("GitHub triggers need the Pull requests service.")
    snapshot = manager.automation_snapshot()
    viewer = snapshot.get("viewer")
    if not viewer:
        return
    targets, discussions = {}, []
    for rule in rules:
        kind = rule["trigger"]["type"]
        repo = projects.get(rule["project"])
        if not repo or not REPO.fullmatch(repo) or not manager.in_scope(repo, snapshot["scope"]):
            continue
        if kind == "main":
            targets.setdefault((repo, 0), []).append((rule, {}))
            continue
        group = "reviewed" if kind == "review" else "mine"
        for row in snapshot.get(group) or []:
            if row["repo"].lower() != repo.lower() or row.get("state") != "OPEN":
                continue
            number = int(row["number"])
            origin = snapshot["runs"].get(run_pull_request.key_for_url(row["url"])) or {}
            event = {"repo": repo, "number": number, "url": row["url"], "title": row["title"],
                     "branch": row["headRef"], "sha": row["headOid"], "author": row["author"],
                     "parent": origin.get("runId") if not origin.get("review") else None}
            if kind == "ci":
                targets.setdefault((repo, number), []).append((rule, event))
            else:
                discussions.append((rule, row, viewer, event))
    keys = list(targets)
    for offset in range(0, len(keys), 20):
        batch = keys[offset:offset + 20]
        fields = []
        for i, (repo, number) in enumerate(batch):
            owner, name = repo.split("/")
            inner = PULL % (number, CHECKS) if number else MAIN % CHECKS
            fields.append(f'r{i}: repository(owner:"{owner}",name:"{name}") {{ {inner} }}')
        data, errors = manager.graphql("query { viewer { login } rateLimit { remaining resetAt } "
                                       + " ".join(fields) + " }", {})
        budget = data.get("rateLimit") or {}
        if budget.get("remaining", 100) < 60:
            store.put("retry", datetime.fromisoformat(budget["resetAt"].replace("Z", "+00:00")).timestamp() + 5)
        if (data.get("viewer") or {}).get("login") != viewer:
            raise ValueError("GitHub account changed. Refresh Pull requests.")
        for i, (repo, number) in enumerate(batch):
            for rule, event in targets[(repo, number)]:
                resolved = target(data.get(f"r{i}") or {}, event, repo, viewer)
                if resolved:
                    yield from check_events(store, rule, *resolved)
                else:
                    store.put("head:" + event.get("url", "https://github.com/" + repo), {})
        if errors:
            raise ValueError("Some checks were unavailable. Check GitHub access.")
        if budget.get("remaining", 100) < 60:
            return
    for args in discussions:
        yield from discussion(store, *args)
