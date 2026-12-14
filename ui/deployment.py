"""Select mixed-version trials and bind their advisory evidence to a Build."""
from collections import Counter
from contextlib import nullcontext
from datetime import datetime, timezone
import fnmatch
import hashlib
import json
from pathlib import Path
import platform
import re
import signal
import subprocess
import sys
import time
import uuid

from deployment_trial import run_cases, Unavailable
from keychain_secrets import _locked, _write_json
from project_verification import private_guide_path
import run_checks

# A stays alive throughout. B is a second copy of A in the control.
CASES = {
    "browser": ("Existing browser on the new server",
                "A.open B.migrate A.request B.save A.acknowledge B.stored B.reload",
                "Accept the old request alongside the new one. Normalize before validation and check the saved value on reload."),
    "client": ("New client on an old server", "B.open A.save B.acknowledge A.reload",
               "Keep sending the old shape until every server accepts the new one."),
    "auth": ("Session and permission changes",
             "A.login B.migrate B.authorize B.renew A.authorize B.revoke A.deny B.deny",
             "Retain the legacy session verifier through the expiry window and enforce revocation on both versions."),
    "worker": ("Old worker across migration", "A.enqueue A.pause B.migrate A.resume A.retry",
               "Keep the worker's dependencies until old workers and retries drain."),
    "job": ("Queued job on the new worker", "A.enqueue B.migrate B.consume B.retry",
            "Decode the old payload on the new worker and deduplicate by job ID."),
    "record": ("Existing records after migration", "B.migrate B.read B.update B.readback",
               "Keep a reader for old and nullable records. Backfill before enforcing the new invariant."),
    "mixed": ("Overlapping instances", "B.migrate A.read B.update A.readback A.update B.readback",
              "Make writes readable by both versions while instances overlap."),
    "rollback": ("Rollback after new writes", "B.migrate B.write A.readback A.update A.drain",
                 "Keep writes and queued payloads compatible with the rollback target."),
}
RULES = {
    "API": (r"apis?|endpoints?|routes?|controllers?|request|response|graphql|openapi|fetch|autosave|patch|post|put|rpc",
            "browser client mixed rollback"),
    "schema": (r"migrat\w*|schema|sql|ddl|alter.table|drop.column|remove_column|rename_column|create_table",
               "worker job record mixed rollback"),
    "queue": (r"jobs?|workers?|tasks?|queue\w*|enqueue\w*|events?|consumers?|publishers?|retry|perform\w*|celery",
              "worker job rollback"),
    "auth": (r"auth|authentication|authenticate\w*|authoriz\w*|authoris\w*|sessions?|oauth|tokens?|cookies?|permission\w*|login|jwt|sign_in|revok\w*",
             "auth browser rollback"),
    "data": (r"models?|persist\w*|serializ\w*|deserializ\w*|storage|database|records?|localstorage|indexeddb|"
             r"json\.dump\w*|insert.into|delete.from|update.+set|select.+from|save|write_json|cache",
             "record mixed rollback"),
}
SHA = re.compile("[a-f0-9]{40}")
FILE = re.compile(r"deployment-[a-f0-9]{32}-(?:running|[a-f0-9]{64})\.json")
STALE = "The base, candidate or fixture changed. Rerun orc-check deployment on a clean checkout."
MISSING = "No valid report for this comparison. Run orc-check deployment."
ERRORS = (ValueError, OSError, TypeError, KeyError, subprocess.SubprocessError, RecursionError, Unavailable)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def git(repo, *args):
    return subprocess.check_output(["git", "--no-replace-objects", "-C", repo, *args], timeout=12,
                                   stderr=subprocess.DEVNULL)


def impact(repo, identity, patterns):
    selected = {}
    patches = hashlib.sha256()
    for base in dict.fromkeys((identity["base"], identity["baseline"])):
        if not SHA.fullmatch(base) or git(repo, "cat-file", "-t", base).strip() != b"commit":
            raise Unavailable("Missing local baseline. Supply a confirmed local commit.")
        patch = git(repo, "diff", "--no-color", "--no-renames", "--no-ext-diff", "--no-textconv",
                    "-U0", base, identity["head"], "--")
        patches.update(patch)
        scope = "PR" if base == identity["base"] else "release"
        for part in re.split(rb"(?m)^diff --git ", patch)[1:]:
            lines = part.decode("utf8", "replace").splitlines()
            path = lines[0].split(" b/", 1)[0].removeprefix("a/")
            for glob, names in patterns.items():
                if fnmatch.fnmatchcase(path, glob):
                    for case in names:
                        selected.setdefault(case, f"{scope} · project rule {glob}")
            if re.search(r"(^|/)(tests?|docs|spec|dist|vendor)/|\.(md|png|jpg|css|svg|lock)$", path):
                continue
            text = "\n".join([path, *(line for line in lines if line.startswith(("+", "-")))])
            text = re.sub(r"([a-z])([A-Z])", r"\1 \2", text)
            for label, (pattern, cases) in RULES.items():
                if re.search(r"(?<![a-z0-9])(?:" + pattern + r")(?![a-z0-9])", text, re.I):
                    for case in cases.split():
                        selected.setdefault(case, f"{scope} · {label} change in {path[:150]}")
            if re.search(rb"(?m)^(?:Binary files .* differ$|[+-]Subproject commit [a-f0-9]{40}$)", part):
                selected["unknown"] = "Inspect the changed binary or submodule for shared contracts."
    return selected, patches.hexdigest()


def participants(folder):
    meta = run_checks.read_object(folder)
    if meta.get("lifecycleVersion") != 4:
        return
    entries = {r["id"]: r for r in meta.get("repositories") or [] if isinstance(r, dict) and "id" in r}
    for pid, repo, _ in run_checks._participants(meta):
        row = entries.get(pid, meta)
        main = row.get("mainRepoPath") or (meta.get("mainRepoPath") if repo == meta.get("repoPath") else None)
        guide = private_guide_path(main or repo).with_suffix(".deployment.json")
        yield pid, repo, row.get("buildBaseCommit") or "", guide


def check_id(pid):
    return "deployment" if pid == "primary" else "deployment-" + digest(pid.encode())[:12]


def read_private(path):
    if path.is_symlink() or path.stat().st_size > 256000:
        raise ValueError()
    return path.read_bytes()


_UNSET = object()


def inputs(pid, repo, base, guide, *, known_head=_UNSET):
    head = known_head if known_head is not _UNSET else run_checks.repo_clean_head(repo, include_untracked=True, timeout=4)
    identity = dict(participant=pid, base=base, head=head, baseline=base, source="Build base proxy",
                    runtime=f"{sys.platform} · Python {platform.python_version()}", recipe="missing", version=1)
    driver = b""
    config = {}
    if guide.exists() or guide.is_symlink():
        try:
            if guide.parent.is_symlink() or guide.resolve().is_relative_to(Path(repo).resolve()):
                raise ValueError()
            raw = read_private(guide)
            config = json.loads(raw)
            driver = read_private(guide.with_suffix(".py"))
            if not isinstance(config, dict) or config.get("version") != 1 or type(config["seed"]) is not int:
                raise ValueError()
            sources = config["sources"]
            if not isinstance(sources, list) or not sources or not all(
                    isinstance(s, str) and re.fullmatch(r"[a-zA-Z0-9_./-]+", s)
                    and not Path(s).is_absolute() and ".." not in Path(s).parts and s != "." for s in sources):
                raise ValueError()
            for key in ("fields", "patterns", "fixes", "risks"):
                if not isinstance(config.get(key, {}), dict):
                    raise ValueError()
            if (not config["fields"] or len(config["fields"]) > 24
                    or not isinstance(config["cases"], list) or not driver.strip()):
                raise ValueError()
            for cases in [config["cases"], *config.get("patterns", {}).values()]:
                if not isinstance(cases, list) or any(name not in CASES for name in cases):
                    raise ValueError()
            if not all(isinstance(v, str) for k in ("fixes", "risks") for v in config.get(k, {}).values()):
                raise ValueError()
            if "tab" in config:
                tab = config["tab"]
                if (not isinstance(tab, dict) or type(tab["value"]) is not int or
                        not all(isinstance(tab[k], str) and tab[k] for k in
                                ("file", "sha256", "cookie", "input", "saved", "endpoint"))):
                    raise ValueError()
                identity["browser"] = digest(Path(__file__).with_name("deployment_tab.cjs").read_bytes())
            for key in ("restore", "replacement", "dropColumn"):
                if key in config and not isinstance(config[key], str):
                    raise ValueError()
            for key, allowed in config["fields"].items():
                if not re.fullmatch(r"[a-zA-Z][a-zA-Z0-9_]{0,39}", key) or (
                        allowed != "number" and not (isinstance(allowed, list)
                        and all(isinstance(v, str) and len(v) <= 100 for v in allowed))):
                    raise ValueError()
            if "release" in config:
                release = config["release"]
                if not SHA.fullmatch(release["commit"]) or not release["by"] or not release["at"]:
                    raise ValueError()
                datetime.fromisoformat(release["at"].replace("Z", "+00:00"))
                identity.update(baseline=release["commit"], source=f"Release · {release['by']} · {release['at']}")
            identity.update(recipe=digest(raw + b"\0" + driver), seed=config["seed"])
        except ERRORS:
            identity.update(recipe="invalid")
            config, driver = {}, b""
    return identity, config, driver


def gap(reason):
    return dict(name="Deployment comparison", status="untested", reason=reason)


def advice(rows, config):
    failure = next((r for r in rows if r["status"] == "reproduced"), None)
    column = config.get("dropColumn")
    if (isinstance(column, str) and re.fullmatch(r"\w+\.\w+", column) and
            any(r.get("key") == "worker" and r["status"] == "reproduced"
                and r["events"][-1]["values"].get("missingColumn") == column for r in rows)):
        return dict(headline="This PR requires two deployments.",
                    message="Removing this column immediately will break background jobs still running the previous code. "
                            "I've prepared a safe deployment sequence and rollback plan.",
                    sequence=[
                        f"1. Keep {column}. " + config.get("replacement", "Move every reader and writer off it.") +
                        " Keep legacy job inputs readable. Roll back to A while the old data remains current.",
                        "Wait until every server and worker runs step 1, in-flight jobs finish, delayed jobs and retries "
                        "are drained or compatible and external readers have switched. Verify step 1 on a copy without "
                        "the column and rehearse restoration before proceeding.",
                        f"2. Drop {column} in a separate migration. Verify reads, writes and retries. Roll back to step 1. "
                        + config.get("restore", "Restore and reconcile the column from a tested backup including intervening writes.")
                        + " Verify values before restarting A. If restoration is uncertain, stay on step 1."])
    if failure:
        return dict(headline=failure["name"] + " failed.", message=failure["fix"])
    if any(r["status"] == "running" for r in rows):
        return dict(headline="Simulating a rollout…", message="Comparing two local versions with a baseline control.")
    if any(r["status"] == "untested" for r in rows):
        return dict(headline="Deployment safety is uncertain.", message="Check the gaps before deploying.")
    return dict(headline="Selected scenarios passed.", message="Only the journeys below were verified.")


def describe(data):
    counts = Counter(r["status"] for r in data["rows"])
    status = ("running" if counts["running"] else "fail" if counts["reproduced"] else
              "skip" if counts["untested"] else "pass")
    return status, " · ".join(f"{counts[k]} {k}" for k in ("reproduced", "verified", "untested", "running") if counts[k])


def read_report(folder, artifact, identity):
    if not isinstance(artifact, str) or not FILE.fullmatch(artifact):
        return
    path = Path(folder) / artifact
    if path.is_symlink() or path.stat().st_size > 512000:
        return
    raw = path.read_bytes()
    running = artifact.endswith("-running.json")
    if not running and not artifact.endswith(digest(raw) + ".json"):
        return
    data = json.loads(raw)
    if not isinstance(data, dict) or data.get("identity") != identity:
        return
    if running and time.time() - path.stat().st_mtime > 120:
        return
    rows = data.get("rows")
    if not isinstance(rows, list) or not rows or not all(
            isinstance(r, dict) and isinstance(r.get("name"), str) and isinstance(r.get("reason"), str)
            and r.get("status") in ("verified", "reproduced", "untested", "running") for r in rows):
        return
    if not all(isinstance(data.get(k), str) for k in ("headline", "message")):
        return
    if any(not isinstance(text, str) for text in data.get("sequence", [])):
        return
    for row in rows:
        for key in ("events", "control"):
            for event in row.get(key, []):
                if (not isinstance(event, dict) or event.get("role") not in ("A", "B")
                        or not isinstance(event.get("action"), str) or not isinstance(event.get("values"), dict)):
                    return
        if not all(isinstance(row.get(k, ""), str) for k in ("fix", "trigger")):
            return
    if running != any(r["status"] == "running" for r in rows):
        return
    return data


def decorate(folder, row):
    if not row["id"].startswith("deployment"):
        return
    try:
        args = next((p for p in participants(folder) if check_id(p[0]) == row["id"]), None)
        if not args:
            return
        meta = run_checks.read_object(folder)
        known_head = _UNSET
        if meta.get("phase") == "done":
            authority = run_checks.read_object(folder, "delivery-authority.json")
            for entry in authority.get("participants", []):
                if isinstance(entry, dict) and entry.get("participantId") == args[0] and entry.get("base") == args[2]:
                    known_head = entry.get("head")
                    break
        identity, _, _ = inputs(*args, known_head=known_head)
        data = read_report(folder, row.get("artifact", ""), identity)
    except ERRORS:
        data = None
    if not data:
        row.pop("artifact", None)
        data = dict(rows=[gap(STALE)], headline="Deployment evidence unavailable.", message=STALE)
    status, detail = describe(data)
    row.update(deployment=data, status=status, detail=detail)


def replay(folder, filename, compare=None):
    """A historical replay or candidate fix can never replace the Build verdict."""
    folder = Path(folder)
    if not FILE.fullmatch(filename) or filename.endswith("-running.json"):
        raise run_checks.CheckError("Choose a completed deployment artifact from this run.")
    try:
        path = folder / filename
        if path.is_symlink() or path.stat().st_size > 512000:
            raise ValueError()
        pinned = json.loads(path.read_bytes())["identity"]
        data = read_report(folder, filename, pinned)
        if not data or not isinstance(pinned, dict):
            raise ValueError()
        args = next((p for p in participants(folder) if p[0] == pinned["participant"]), None)
        if not args or not SHA.fullmatch(pinned["head"]):
            raise ValueError()
        identity, config, driver = inputs(*args)
        if dict(identity, head=pinned["head"]) != pinned or not driver:
            raise ValueError()
        selected, patch = impact(args[1], pinned, config.get("patterns", {}))
        if data["diff"] != patch or not selected:
            raise ValueError()
        if compare:
            if not SHA.fullmatch(compare) or git(args[1], "cat-file", "-t", compare).strip() != b"commit":
                raise ValueError()
            pinned = dict(pinned, head=compare)
            _, patch = impact(args[1], pinned, config.get("patterns", {}))
    except ERRORS:
        raise run_checks.CheckError("Replay unavailable. Check the report, local commits and original recipe.") from None
    return simulate(folder, args, pinned, config, driver, selected, patch, "", True, replay_of=filename)


def simulate(folder, args, identity, config, driver, selected, patch, error, execute, replay_of=None):
    pid, repo, _, _ = args
    check = check_id(pid)
    attempt = "deployment-" + uuid.uuid4().hex
    pending = folder / (attempt + "-running.json")
    rows, scheduled = [], {}
    if error:
        rows.append(gap(error))
    for case, trigger in selected.items():
        name, steps, fix = CASES.get(case, ("Unknown consumer", "", ""))
        row = dict(key=case, name=name, trigger=trigger, status="untested", reason=trigger)
        if case == "browser" and case in config.get("cases", []) and not config.get("tab"):
            row.update(name="Existing client session on the new server")
            rows.append(dict(name="Browser rendering", status="untested",
                             reason="Only a session adapter is configured. Supply a real offline browser for this journey."))
        if case in config.get("cases", []) and execute and not error:
            scheduled[case] = [tuple(item.split(".")) for item in steps.split()]
            row.update(status="running", reason="Waiting for the disposable fixture.")
        elif case in CASES:
            row["reason"] = error or MISSING
            if execute and not error:
                row["reason"] = f"Add the {case} fixture to the project's private deployment adapter and rerun."
        rows.append(row)
    if identity["source"] == "Build base proxy":
        rows.append(dict(name="Deployed version unknown", status="untested",
                         reason="The build base is a proxy. Record the confirmed release commit and rerun."))
    elif identity["baseline"] != identity["base"]:
        rows.append(dict(name="Release differs from the PR base", status="untested",
                         reason="The comparison includes changes outside this PR. Check attribution separately."))
    for name, reason in config.get("risks", {}).items():
        rows.append(dict(name=name, status="untested", reason=reason))
    data = dict(identity=identity, rows=rows, diff=patch, assessed=execute, created=datetime.now(timezone.utc).isoformat())

    if replay_of:
        data["replayOf"] = replay_of

    def publish(final=False):
        data.update(advice(rows, config))
        status, detail = describe(data)
        if final:
            current = next((p for p in participants(folder) if p[0] == pid), None)
            if not replay_of and (current != args or inputs(*args)[0] != identity):
                data.update(rows=[gap(STALE)], assessed=False, headline="Deployment evidence unavailable.", message=STALE)
                status, detail = describe(data)
            raw = json.dumps(data, sort_keys=True).encode()
            path = folder / (attempt + "-" + digest(raw) + ".json")
            with path.open("xb") as handle:
                handle.write(raw)
        else:
            if replay_of or status != "running":
                return
            _write_json(pending, data)
            path = pending
        if not replay_of:
            run_checks.report(str(folder), check, status, label="Deployment simulation" +
                              ("" if pid == "primary" else " · " + pid[:28]), detail=detail, artifact=path.name)
        return path.name

    def progress(case, status, reason, control=None, events=None):
        row = next(r for r in rows if r.get("key") == case)
        if status == "verified":
            reason = f"Control and rollout both passed through the {reason} assertion."
        elif status == "reproduced":
            reason = f"The baseline passed. The rollout failed at {reason}."
        row.update(status=status, reason=reason, control=control or [], events=events or [])
        if status == "reproduced":
            row.update(fix=config.get("fixes", {}).get(case, CASES[case][2]))
        publish()

    if scheduled:
        publish()
        def stop(*_):
            raise KeyboardInterrupt()
        previous = signal.signal(signal.SIGTERM, stop)
        reason = "Simulation interrupted. Rerun the isolated fixture."
        try:
            run_cases(repo, identity, config, driver, scheduled, progress)
        except ERRORS as exc:
            reason = str(exc) if isinstance(exc, Unavailable) else "Cannot prepare the isolated fixture. Check paths and sandbox."
        finally:
            signal.signal(signal.SIGTERM, previous)
            for row in rows:
                if row["status"] == "running":
                    row.update(status="untested", reason=reason)
            artifact = publish(True)
            pending.unlink(missing_ok=True)
    else:
        artifact = publish(True)
    return dict(artifact=artifact, **data)


def ensure(folder, **options):
    """Fixture errors and a full check list must never change the command exit code."""
    try:
        _ensure(folder, **options)
    except ERRORS:
        print("Deployment comparison untested. Check the local inputs and available check slots.", file=sys.stderr)
        return False
    return True


def _ensure(folder, *, force=False, execute=True, participant=None, expected=None):
    """Serialize duplicate starts independently of checks.json and the Ship lock."""
    folder = Path(folder)
    for args in participants(folder):
        pid, repo, base, guide = args
        if participant and pid != participant:
            continue
        check = check_id(pid)
        # Publication may read a running attempt. Never queue behind the runner.
        with (_locked(folder, "." + check + ".lock") if execute else nullcontext()):
            identity, config, driver = inputs(*args)
            existing = next((r for r in run_checks.checks(str(folder)) if r["id"] == check), None)
            if expected and identity["head"] != expected:
                continue
            if not existing and not force and identity["head"] and identity["recipe"] != "invalid":
                previous = run_checks.read_object(folder, check + "-impact.json")
                if previous.get("identity") == identity:
                    continue
            if existing and not force:
                try:
                    saved = read_report(folder, existing.get("artifact", ""), identity)
                    if saved and (not execute or (saved.get("assessed") and existing["status"] != "running")):
                        continue
                except ERRORS:
                    pass
            selected, patch, error = {}, None, ""
            try:
                if not identity["head"]:
                    raise Unavailable("Commit or clear local edits and rerun on a clean candidate.")
                if identity["recipe"] == "invalid":
                    raise Unavailable("Check the private deployment recipe, release and adapter. Expected version 1.")
                selected, patch = impact(repo, identity, config.get("patterns", {}))
            except ERRORS as exc:
                error = str(exc) if isinstance(exc, Unavailable) else "Cannot compare local revisions. Check the base and candidate."
            if not selected and not error:
                if existing:
                    run_checks.remove(str(folder), check)
                _write_json(folder / (check + "-impact.json"), dict(identity=identity, diff=patch,
                            reason="No relevant change found in paths, symbols or project rules."))
                continue
            simulate(folder, args, identity, config, driver, selected, patch, error, execute)


def ship_text(folder, body):
    """Refresh the generated assessment, without including private replay contents."""
    lines = []
    for item in run_checks.view(str(folder), untested=True):
        if item["id"].startswith("database-review-") and item["status"] == "skip":
            lines.append(f'**Deployment safety** · Database performance · {item["detail"]}')
        data = item.get("deployment")
        if not data:
            continue
        info = data.get("identity", {})
        if item["status"] == "skip" and all(r["status"] == "untested" for r in data["rows"]):
            summary = f'**Deployment safety** · {item["detail"]}.'
            if info.get("recipe") == "missing":
                summary += " No simulation configured."
            if info.get("source") == "Build base proxy":
                summary += " Deployed version unknown."
            lines.append(summary)
            continue
        versions = " → ".join(str(info.get(k) or "unknown")[:10] for k in ("baseline", "head"))
        details = ", ".join(f'{CASES[r["key"]][0]} ({r["status"]})' for r in data["rows"]
                            if r.get("key") in CASES)
        if info.get("source") == "Build base proxy":
            details = "Deployed version unknown. Used the build base as a proxy. " + details
        if item["status"] == "running":
            details = "Incomplete simulation, treat remaining scenarios as untested"
        if not details:
            details = "Check the local report for missing inputs"
        if data.get("sequence"):
            headline = "This PR requires two deployments. Move old workers off the column before removal."
        elif item["status"] == "fail":
            headline = "Resolve reproduced failures before rollout."
        elif item["status"] == "pass":
            headline = "Selected scenarios passed."
        else:
            headline = "Coverage is incomplete."
        lines.append(f'**Deployment safety** · {versions} · {headline} {item["detail"]}. {details.rstrip(". ")}.')
    text = re.sub(r"(?m)^\*\*Deployment safety\*\* · .*\n?", "", body)
    if not lines:
        return text
    insert = re.search(r"(?m)^#{2,3} (?:QA|Verification|Test plan|Limitations)\b", text)
    at = insert.start() if insert else len(text)
    return text[:at].rstrip() + "\n\n" + "\n".join(lines) + "\n\n" + text[at:]
