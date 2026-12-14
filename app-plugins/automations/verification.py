"""Evidence for CI recovery and follow-up reviews. Push is reachable only from an explicit POST."""
from __future__ import annotations

import contextlib
import re
import subprocess

from . import github, sources, workspace as ws
from .engine import require


def sample(tree, paths):
    result = {}
    for name in dict.fromkeys(paths):
        with contextlib.suppress(ValueError, OSError):
            path = ws.source_path(tree, name)
            result[name] = ws.redact(path.read_text()[:16000])
        if sum(map(len, result.values())) > 60000:
            break
    return result


def replay(tree, check, media=None):
    argv = check.get("argv")
    require(isinstance(argv, list) and argv and all(isinstance(a, str) for a in argv), "Missing check command.")
    if check.get("file"):
        require(check["file"] in argv, "The command must run the generated test.")
    else:
        require(not any(arg in {"--skip", "--ignore", "--passWithNoTests", "--updateSnapshot", "-c", "-e"}
                        or arg.startswith(("--exclude", "--skip=", "--ignore=")) for arg in argv)
                and not re.fullmatch(r"(.*/)?(sh|bash|zsh|echo|printf|true|false|env)", argv[0]),
                "The command must run the project check directly.")
    result = ws.run(tree, check, media)
    failure, success = check.get("failure"), check.get("success")
    require(isinstance(failure, str) and isinstance(success, str) and len(failure.strip()) >= 5
            and success.strip() and failure != success, "The check needs distinct evidence of success and failure.")
    text = result["output"]
    if result["exit"] == 0 and success in text and failure not in text:
        verdict = "pass"
    elif result["exit"] == 1 and failure in text and not re.search(
            r"ModuleNotFoundError|command not found|Cannot find module|No such file or directory|Operation not permitted", text):
        verdict = "fail"
    else:
        verdict = "unknown"
    return {**result, "output": text[-2500:], "verdict": verdict}


TRIAGE = """Group all failed jobs by root cause using their actual logs, base comparison and previous runs.
Return JSON {cause, classification, groups:[{cause,jobs:[jobId]}],checks:[{jobs:[jobId],argv:[...],failure,success}]}.
classification is regression, existing, flaky, infrastructure or unknown. Only claim regression with concrete evidence.
Each check must invoke the project's real test or type checker directly, with a literal distinctive failure substring
from each covered job log and a positive success substring from its normal output. Never edit, skip, filter out or
relax checks, run setup, install packages, use shell wrappers or manufacture results. Use [] when uncertain."""
REPAIR = """Return JSON {summary,edits:[{file,before,after}]}. Fix the reproduced root causes together with minimal
unique literal replacements in existing production sources only. Do not alter tests, suppress checks or change
test behaviour conditionally. Return no edits if uncertain."""
REVIEW = """Turn this comment into one independent temporary behavioural test. Reply in JSON
{testable,reason,file,code,argv,failure,success}. For opinions, ambiguous feedback or missing context set testable false.
Use orc_check.py or orc_check.js etc in the checkout root. Exercise the real behaviour and assert the requested outcome.
No installs or network. On the specific bug print a unique failure marker and exit 1. On a verified fix print a different
success marker and exit 0. On a setup or unexpected error exit 2. Never inspect git, commits or test output to infer a
fix. For browser behaviour capture a WebM at the ORC_VIDEO path where possible."""


def investigate(store, rule, event, context):
    if event.get("green"):
        return {"result": "Checks passed"}
    repo, sha, base = rule["project"], event["sha"], event["base"]
    require(github.SHA.fullmatch(base) and github.SHA.fullmatch(sha), "Missing the exact base or head.")
    logs = {j["id"]: ws.redact(github.read(event["repo"], "actions/jobs/" + j["id"] + "/logs", raw=True))[-12000:]
            for j in event["jobs"]}
    require(all(text.strip() for text in logs.values()), "One or more job logs were empty.")
    history = github.read(event["repo"], "actions/runs?per_page=30")
    past = [{k: row.get(k) for k in ("name", "head_sha", "conclusion", "run_attempt", "head_branch")}
            for row in history.get("workflow_runs", [])]
    baseline = github.read(event["repo"], f"commits/{base}/check-runs?per_page=100")
    prior = [(job["name"], job["conclusion"]) for job in baseline.get("check_runs", [])]
    with ws.checkout(repo, sha) as head, ws.checkout(repo, base) as main:
        diff = ws.git(repo, "diff", "--no-ext-diff", "--no-textconv", base, sha)
        data = {"jobs": event["jobs"], "logs": logs, "baseChecks": prior, "history": past,
                "changes": ws.redact(diff[:42000]), "originalRun": context, "instructions": rule["actions"][0]["text"]}
        plan = sources.ask(TRIAGE, data, rule.get("model"), structured=True)
        diagnosis = plan.get("classification")
        if diagnosis not in {"regression", "existing", "flaky", "infrastructure"}:
            diagnosis = "unknown"
        answer = {"result": str(plan.get("cause") or "Could not identify the cause"), "classification": diagnosis,
                  "groups": plan.get("groups", []), "proof": [], "needs": diagnosis == "unknown"}
        if diagnosis != "regression":
            return answer
        checks = plan.get("checks", [])
        covered = set()
        require(0 < len(checks) <= 12, "No bounded reproducer. No fix was prepared.")
        for check in checks:
            require(not check.get("file") and all(str(j) in logs and check["failure"] in logs[str(j)]
                    for j in check["jobs"]), "The local failure does not match the job log.")
            covered.update(str(j) for j in check["jobs"])
            before, control = replay(head, check), replay(main, check)
            proof = {"argv": check["argv"], "before": before, "base": control}
            answer["proof"].append(proof)
            if before["verdict"] != "fail" or control["verdict"] != "pass":
                answer.update(classification="existing" if control["verdict"] == "fail" else "unknown", needs=True,
                              result="No isolated regression confirmed. " + answer["result"])
                return answer
            if replay(head, check)["verdict"] != "fail":
                answer.update(classification="flaky", result="Inconsistent on the same revision. " + answer["result"])
                return answer
        require(covered == set(logs), "Some jobs lack a reproducer. No push is available.")
        paths = ws.git(repo, "diff", "--name-only", base, sha).splitlines()
        fix = sources.ask(REPAIR, {**data, "diagnosis": plan, "sources": sample(head, paths)},
                          rule.get("model"), structured=True)
        require(all(edit["file"] in paths for edit in fix["edits"]), "The fix touches unrelated files.")
        patch = ws.patch(head, fix["edits"])
        for check, proof in zip(checks, answer["proof"]):
            proof["after"] = replay(head, check)
            if proof["after"]["verdict"] != "pass":
                answer.update(result="The proposed fix did not pass all checks.", needs=True)
                return answer
        tree = ws.git(head, "write-tree")
        commit = ws.git(head, "commit-tree", tree, "-p", sha, "-m", "fix: repair verified CI regression")
        ref = "orc-ci-" + commit[:16]
        if ws.git(repo, "branch", "--list", ref) != ref:
            ws.git(repo, "update-ref", "refs/heads/" + ref, commit, "0" * 40)
        answer.update(result=fix["summary"], diff=patch, commit=commit, branch=ref, needs=True,
                      target=ref if event.get("main") else event["branch"], verified=True)
        return answer


def push(project, entry, commit):
    event = entry["event"]
    require(entry.get("verified") and commit == entry.get("commit") and not entry.get("pushed")
            and not event.get("fork"), "This fix is unavailable or out of date.")
    repo = event["repo"]
    remote = ws.git(project, "remote", "get-url", "--push", "--all", "origin")
    require(remote.removesuffix(".git").lower() in [prefix + repo.lower() for prefix in
            ("https://github.com/", "git@github.com:", "ssh://git@github.com/")], "The push destination changed.")
    require(ws.git(project, "rev-parse", commit + "^") == event["sha"] and
            ws.git(project, "rev-parse", "refs/heads/" + entry["branch"]) == commit, "The fix changed.")
    if not event.get("main"):
        live = github.read(repo, "pulls/" + str(event["number"]))
        require(live["state"] == "open" and live["head"]["ref"] == event["branch"]
                and live["head"]["sha"] == event["sha"] and live["base"]["sha"] == event["base"]
                and live["head"]["repo"]["full_name"].lower() == repo.lower()
                and live["base"]["ref"] != event["branch"], "The PR changed. Wait for fresh evidence.")
    else:
        head = ws.git(project, "ls-remote", "--refs", "origin", "refs/heads/" + event["branch"])
        require(head.split("\t")[0] == event["sha"], "The default branch changed.")
    ref = "refs/heads/" + entry["target"]
    ws.git(project, "check-ref-format", ref)
    expected = "" if event.get("main") else event["sha"]
    ws.git(project, "push", "--force-with-lease=" + ref + ":" + expected, "origin", commit + ":" + ref)
    entry.update(pushed=True, result="Fix pushed. Watching CI.", needs=False)


def review(store, rule, event):
    project, sha = rule["project"], event["sha"]
    rows = []
    with ws.checkout(project, sha) as head:
        for comment in event["comments"]:
            row = {"comment": comment, "status": "judgement"}
            rows.append(row)
            original = comment.get("sha")
            if not original or not github.SHA.fullmatch(original):
                row["reason"] = "No reviewed commit attached."
                continue
            key = "test:" + github.digest([event["url"], comment["id"], comment["text"], original])
            try:
                saved = store.get(key)
                if not saved:
                    with ws.checkout(project, original) as baseline:
                        data = {"comment": comment, "source": sample(baseline, [comment.get("path")]),
                                "instructions": rule["actions"][0]["text"]}
                        check = sources.ask(REVIEW, data, rule.get("model"), structured=True)
                        if check.get("testable") is not True or not check.get("file"):
                            row["reason"] = check.get("reason") or "Needs judgement"
                            continue
                        before = replay(baseline, check, store.root / "media")
                        if before["verdict"] != "fail":
                            row.update(reason="Could not reproduce on the reviewed revision.", before=before)
                            continue
                        saved = {"check": check, "before": before}
                        store.put(key, saved)
                latest = saved["before"] if original == sha else replay(head, saved["check"], store.root / "media")
                row.update(**saved, latest=latest, status={"pass": "fixed", "fail": "reproduced"}.get(
                    latest["verdict"], "judgement"))
            except (ValueError, KeyError, OSError, subprocess.SubprocessError, sources.quick_claude.QuickError) as exc:
                row["reason"] = str(exc)
        fixed = sum(r["status"] == "fixed" for r in rows)
        reviewed = next((r["comment"]["sha"] for r in reversed(rows)
                         if github.SHA.fullmatch(r["comment"].get("sha") or "")), None)
        if reviewed:
            ws.ensure(project, reviewed)
        files = ws.git(head, "diff", "--name-only", reviewed, sha).splitlines() if reviewed else []
        return {"result": f"{fixed} of {len(rows)} comments verified fixed", "checks": rows,
                "files": files, "reviewed": reviewed, "qa": True, "needs": event["requested"]}
