"""GitHub check fallback and deployment jobs, pinned to the run's pushed commit."""
from urllib.parse import urlencode


def check(row, old, contexts):
    provider = row["provider"]
    candidates, statuses = [], []
    for item in contexts:
        app = ((item.get("checkSuite") or {}).get("app") or {}).get("slug", "").lower()
        if app == provider or app.startswith(provider + "-"):
            if not old.get("context") and old.get("checkId") in (None, item.get("databaseId"), item.get("id")):
                candidates.append(item)
        context = item.get("context") or ""
        if context.lower().split(" ")[0] == provider and old.get("context", context) == context:
            statuses.append(item)
    # A commit can build two projects at once. Wait for exact provider data in that case.
    if len(candidates) > 1:
        return {}
    if candidates:
        item = candidates[0]
        conclusion = item.get("conclusion")
        state = {"SUCCESS": "success", "CANCELLED": "canceled", "SKIPPED": "skipped",
                 "NEUTRAL": "skipped"}.get(conclusion, "failed") if conclusion else (
                     "building" if item.get("status") == "IN_PROGRESS" else "queued")
        return {"state": state, "checkId": item.get("databaseId") or item["id"],
                "details": item.get("detailsUrl") or item.get("url"), "lines": [item.get("name") or provider]}
    if not old.get("checkId") and len(statuses) == 1:
        item = statuses[0]
        state = {"SUCCESS": "success", "FAILURE": "failed", "ERROR": "failed"}.get(item.get("state"), "building")
        return {"state": state, "context": item["context"], "details": item.get("targetUrl"),
                "lines": [item.get("description") or item["context"]]}
    return {}


def actions(row, old, registry, get):
    owner, rules = registry.deployment_workflows(row["slug"])
    trigger = old.get("workflowTrigger")
    if trigger:
        rules = {trigger: rules[trigger]} if owner == old.get("plugin") and trigger in rules else {}
    # Watches saved before plugin bindings can resume when exactly one enabled rule matches.
    matches = [(key, rule) for key, rule in rules.items()
               if (key == "dispatch") == bool(row["attempt"]) and rule["workflow"] == row["workflow"]
               and rule["environment"] == row["environment"]]
    if len(matches) != 1:
        return {"state": "lost", "lines": ["No enabled plugin rule for this deployment."]}
    trigger, rule = matches[0]
    root = f"repos/{row['slug']}/actions"
    workflow = row["workflow"]
    run_id = row["attempt"] or old.get("runId")
    if run_id:
        attempt = old.get("number")
        path = f"{root}/runs/{run_id}" + (f"/attempts/{attempt}" if attempt else "")
        run = get(path)
    else:
        query = urlencode({"head_sha": row["sha"], "branch": row["branch"], "per_page": 20})
        runs = get(f"{root}/workflows/{workflow}/runs?{query}").get("workflow_runs", [])
        run = next((r for r in runs if r.get("head_sha") == row["sha"] and r.get("head_branch") == row["branch"]
                    and (not old.get("pr") or not r.get("pull_requests") or any(p.get("number") == old["pr"] for p in r.get("pull_requests", [])))), {})
    if not run or run.get("path", "").split("@")[0] != ".github/workflows/" + workflow:
        return {}
    if row["attempt"] and run.get("event") != "workflow_dispatch":
        return {}
    if not row["attempt"] and run.get("head_sha") != row["sha"]:
        return {}
    run_id, number = run["id"], run.get("run_attempt", 1)
    jobs = get(f"{root}/runs/{run_id}/attempts/{number}/jobs?per_page=100").get("jobs", [])
    active = [j for j in jobs if j.get("status") == "in_progress"]
    target = rule["deployJob"]
    deploy_job = next((j for j in jobs if j["name"].split(" / ")[-1].lower() == target.lower()), {})
    result = {"state": "deploying" if deploy_job in active else "building" if active else "queued",
              "details": f"https://github.com/{row['slug']}/actions/runs/{run_id}/attempts/{number}",
              "runId": run_id, "number": number, "plugin": owner, "workflowTrigger": trigger}
    shown = active or [j for j in jobs if j.get("conclusion") == "failure"] or ([deploy_job] if deploy_job else [])
    if len(active) == 1:
        prior = [j for j in jobs if j.get("conclusion") == "success"]
        shown = prior[-1:] + active
    result["lines"] = [j["name"] + " · " + (j.get("conclusion") or "running") for j in shown[:3]]
    if run.get("status") != "completed":
        return result
    conclusion = deploy_job.get("conclusion")
    superseded = any(rule.get("supersededStep") and s.get("name") == rule["supersededStep"] and s.get("conclusion") == "skipped"
                     for s in deploy_job.get("steps", []))
    if conclusion == "success":
        result["state"] = "superseded" if superseded else "deployed"
    elif run.get("conclusion") in ("failure", "timed_out", "cancelled"):
        result["state"] = "canceled" if run["conclusion"] == "cancelled" else "failed"
    elif (run.get("conclusion") == "skipped" or conclusion == "skipped"
          or any(rule.get("skippedJob") and j.get("name", "").lower() == rule["skippedJob"].lower() and j.get("conclusion") == "skipped" for j in jobs)):
        result["state"] = "skipped"
    elif not jobs:
        return {}  # A transient failure reading jobs cannot confirm deployment.
    else:
        result["state"] = "unconfirmed"
    return result
