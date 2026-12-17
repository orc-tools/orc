"""Read-only worktree inventory and the `orc-worktree monitor` command."""

from __future__ import annotations

import argparse
import json
import math
import os
from pathlib import Path
import re
import subprocess
import sys
import time

import worktree_pool
from worktree_checkout import (
    TERMINAL_RUN_STATUSES, WorktreeError, canonical_repo, command_mentions_path,
    home, listed_worktrees, normalized, read_json, run_git,
)


MONITOR_INTERVAL_SECONDS = 5.0
MONITOR_STALE_HOURS = 24.0


def positive_number(raw: str) -> float:
    try:
        value = float(raw)
    except ValueError:
        raise argparse.ArgumentTypeError("must be a number greater than zero") from None
    if not math.isfinite(value) or value <= 0:
        raise argparse.ArgumentTypeError("must be a number greater than zero")
    return value


def monitor_participants(meta: dict, warnings: list[str],
                         source: Path) -> list[tuple[dict, str | None]]:
    """Valid participant states without the multi-repo primary projection."""
    repositories = meta.get("repositories")
    version = meta.get("repositoriesVersion")
    if version == 1:
        if not isinstance(repositories, list) or not repositories:
            warnings.append(
                "skipping %s: repositoriesVersion 1 requires a non-empty "
                "repositories array" % source)
            return []
        result = []
        seen = set()
        for index, participant in enumerate(repositories):
            if not isinstance(participant, dict):
                warnings.append(
                    "skipping %s participant %d: expected an object" %
                    (source, index))
                continue
            repo_id = participant.get("id")
            if not isinstance(repo_id, str) or not repo_id.strip():
                warnings.append(
                    "skipping %s participant %d: missing repository id" %
                    (source, index))
                continue
            repo_id = repo_id.strip()
            if repo_id in seen:
                warnings.append(
                    "skipping %s participant %s: duplicate repository id" %
                    (source, repo_id))
                continue
            seen.add(repo_id)
            result.append((participant, repo_id))
        return result
    if repositories is not None or version is not None:
        warnings.append(
            "skipping %s: unsupported repository participant metadata" % source)
        return []
    return [(meta, None)]


def monitor_activity_timestamp(path: Path) -> float | None:
    try:
        value = path.stat().st_mtime
    except OSError:
        return None
    return value if math.isfinite(value) and value > 0 else None


def monitor_roots_and_claims(warnings: list[str]) -> tuple[dict[Path, dict],
                                                               dict[Path, list[dict]]]:
    """Read run metadata into canonical repo roots and active path claims."""
    runs_dir = home() / ".orc" / "runs"
    roots: dict[Path, dict] = {}
    claims: dict[Path, list[dict]] = {}
    repo_cache: dict[str, tuple[Path | None, str | None]] = {}
    try:
        meta_paths = sorted(runs_dir.glob("*/meta.json"), key=lambda item: str(item))
    except OSError as exc:
        warnings.append("cannot scan %s: %s" % (runs_dir, exc))
        return roots, claims
    for meta_path in meta_paths:
        try:
            meta = read_json(meta_path)
        except WorktreeError as exc:
            warnings.append("skipping %s: %s" % (meta_path, exc))
            continue
        participants = monitor_participants(meta, warnings, meta_path)
        run_id = meta.get("runId")
        if not isinstance(run_id, str) or not run_id.strip():
            run_id = meta_path.parent.name
        run_status = meta.get("status")
        run_status = run_status.strip() if isinstance(run_status, str) else "unknown"
        meta_activity = monitor_activity_timestamp(meta_path)
        for participant, repo_id in participants:
            identity = participant.get("identity")
            identity = identity if isinstance(identity, dict) else {}
            raw_repo = (identity.get("path") or participant.get("mainRepoPath")
                        or (meta.get("mainRepoPath") if participant is meta else None))
            if not isinstance(raw_repo, str) or not raw_repo.strip():
                warnings.append(
                    "skipping %s%s: missing repository path" %
                    (meta_path, " participant %s" % repo_id if repo_id else ""))
                continue
            cache_key = str(normalized(raw_repo))
            if cache_key not in repo_cache:
                try:
                    repo_cache[cache_key] = (canonical_repo(raw_repo), None)
                except (OSError, WorktreeError) as exc:
                    repo_cache[cache_key] = (None, str(exc))
            repo, repo_error = repo_cache[cache_key]
            if repo is None:
                warnings.append(
                    "skipping %s%s: %s" %
                    (meta_path, " participant %s" % repo_id if repo_id else "",
                     repo_error))
                continue
            managed_root = (repo.parent / (repo.name + "-worktrees")).resolve()
            roots.setdefault(repo, {"managedRoot": managed_root})
            worktree = participant.get("worktree")
            if not isinstance(worktree, dict) or worktree.get("enabled") is not True:
                continue
            raw_target = worktree.get("path") or participant.get("repoPath")
            if not isinstance(raw_target, str) or not raw_target.strip():
                warnings.append(
                    "skipping active worktree claim in %s%s: missing path" %
                    (meta_path, " participant %s" % repo_id if repo_id else ""))
                continue
            target = normalized(raw_target)
            try:
                relative = target.relative_to(managed_root)
                if not relative.parts:
                    raise ValueError
            except ValueError:
                warnings.append(
                    "skipping active worktree claim outside managed root: %s" %
                    target)
                continue
            participant_status = participant.get("status")
            claim = {
                "runId": run_id,
                "repositoryId": repo_id,
                "runStatus": run_status,
                "participantStatus": (
                    participant_status.strip()
                    if isinstance(participant_status, str) else None),
                "branch": (
                    participant.get("branch").strip()
                    if isinstance(participant.get("branch"), str) else None),
                "metaActivity": meta_activity,
                "worktree": worktree,
                "repo": repo,
            }
            claims.setdefault(target, []).append(claim)
    return roots, claims


def process_snapshot(warnings: list[str]) -> dict[int, dict]:
    """One injectable ps snapshot, including start identity for safe PID reuse."""
    injected = os.environ.get("ORC_WORKTREE_PS_SNAPSHOT")
    if injected is not None:
        try:
            values = json.loads(injected)
            if not isinstance(values, list):
                raise ValueError("snapshot must be a JSON array")
        except ValueError as exc:
            warnings.append("cannot read injected process snapshot: %s" % exc)
            return {}
        records = values
    else:
        result = subprocess.run(
            ["ps", "-axo", "pid=,ppid=,rss=,lstart=,command="],
            text=True, capture_output=True)
        if result.returncode:
            warnings.append(
                "cannot scan processes: %s" %
                ((result.stderr or result.stdout).strip() or
                 "ps exited %d" % result.returncode))
            return {}
        records = []
        pattern = re.compile(
            r"^\s*(\d+)\s+(\d+)\s+(\d+)\s+"
            r"(\S+\s+\S+\s+\d+\s+\d\d:\d\d:\d\d\s+\d{4})\s+(.*)$")
        for line in result.stdout.splitlines():
            match = pattern.match(line)
            if not match:
                continue
            pid, ppid, rss, started, command = match.groups()
            records.append({
                "pid": int(pid), "ppid": int(ppid), "rss": int(rss),
                "startedAt": started, "command": command,
            })
    snapshot = {}
    for record in records:
        if not isinstance(record, dict):
            continue
        pid, ppid, rss = record.get("pid"), record.get("ppid"), record.get("rss")
        command = record.get("command")
        if (isinstance(pid, bool) or not isinstance(pid, int) or pid <= 0
                or isinstance(ppid, bool) or not isinstance(ppid, int)
                or isinstance(rss, bool) or not isinstance(rss, int) or rss < 0
                or not isinstance(command, str)):
            continue
        identity = record.get("startedAt")
        snapshot[pid] = {
            "pid": pid, "ppid": ppid, "rss": rss, "command": command,
            "startedAt": identity if isinstance(identity, str) else None,
        }
    return snapshot


def head_activity(path: Path) -> float | None:
    result = run_git(path, "log", "-1", "--format=%ct", "HEAD", check=False, readonly=True)
    if result.returncode:
        return None
    try:
        value = float(result.stdout.strip())
    except ValueError:
        return None
    return value if math.isfinite(value) and value > 0 else None


def monitor_advice(row: dict) -> tuple[str, str]:
    if not row["exists"]:
        return "review", "worktree is missing; verify metadata and registration"
    if not row["registered"]:
        return "review", "worktree is not registered; inspect before cleanup"
    if row["dirty"] is True:
        return "review", "dirty worktree; inspect changes before cleanup"
    if row["dirty"] is None:
        return "review", "Git state is unknown; inspect before cleanup"
    if not row["claimed"]:
        return "review", "unclaimed worktree; identify its owner before cleanup"
    if row["runStatus"] in TERMINAL_RUN_STATUSES:
        return "clean-up", "terminal run and clean worktree; consider manual cleanup"
    if row["stale"]:
        return "review", "stale active run; confirm it is abandoned before cleanup"
    return "keep", "active clean worktree"


def monitor_inventory(stale_hours: float, interval: float) -> dict:
    warnings: list[str] = []
    roots, claims = monitor_roots_and_claims(warnings)
    registrations: dict[Path, dict] = {}
    for repo, root in sorted(roots.items(), key=lambda pair: str(pair[0])):
        try:
            listed = listed_worktrees(repo)
        except WorktreeError as exc:
            warnings.append("cannot scan registered worktrees for %s: %s" %
                            (repo, exc))
            continue
        for path, branch in listed.items():
            if worktree_pool.is_pool_path(path, repo):
                continue
            try:
                relative = path.relative_to(root["managedRoot"])
                if not relative.parts:
                    continue
            except ValueError:
                continue
            previous = registrations.get(path)
            if previous is not None and previous["repo"] != repo:
                warnings.append("worktree is registered by multiple repos: %s" % path)
                continue
            registrations[path] = {"repo": repo, "branch": branch}
    all_paths = sorted(set(registrations) | set(claims), key=lambda item: str(item))
    rows = []
    private_claims = {}
    for path in all_paths:
        path_claims = claims.get(path, [])
        if len(path_claims) > 1:
            owners = ", ".join(sorted(claim["runId"] for claim in path_claims))
            warnings.append("multiple runs claim %s: %s" % (path, owners))
        claim = max(
            path_claims,
            key=lambda item: (item["metaActivity"] or -1, item["runId"]),
            default=None)
        registration = registrations.get(path)
        repo = registration["repo"] if registration else (
            claim["repo"] if claim else None)
        exists = path.is_dir()
        dirty = None
        if exists:
            result = run_git(path, "status", "--porcelain", check=False, readonly=True)
            if result.returncode:
                warnings.append(
                    "cannot inspect Git state for %s: %s" %
                    (path, (result.stderr or result.stdout).strip() or
                     "git status failed"))
            else:
                dirty = bool(result.stdout.strip())
        activity = claim["metaActivity"] if claim else None
        if activity is None and exists:
            activity = head_activity(path)
        raw_age_hours = (
            max(0.0, time.time() - activity) / 3600.0
            if activity is not None else None)
        age_hours = round(raw_age_hours, 1) if raw_age_hours is not None else None
        row = {
            "path": str(path),
            "mainRepoPath": str(repo) if repo else None,
            "branch": (
                registration["branch"] if registration else
                (claim["branch"] if claim else None)),
            "claimed": claim is not None,
            "runId": claim["runId"] if claim else None,
            "repositoryId": claim["repositoryId"] if claim else None,
            "runStatus": claim["runStatus"] if claim else "unclaimed",
            "participantStatus": claim["participantStatus"] if claim else None,
            "registered": registration is not None,
            "exists": exists,
            "dirty": dirty,
            "activityAt": (
                time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(activity))
                if activity is not None else None),
            "ageHours": age_hours,
            "stale": (
                raw_age_hours is not None and raw_age_hours >= stale_hours),
            "processCount": 0,
            "rssKb": 0,
            "advice": "",
            "adviceReason": "",
        }
        rows.append(row)
        if claim:
            private_claims[path] = claim
    processes = process_snapshot(warnings)
    assignment: dict[int, Path] = {}
    resolved_home = home()
    raw_home = Path(os.environ.get("HOME", str(resolved_home))).absolute()

    def command_names(path: Path) -> list[str]:
        names = [str(path)]
        try:
            relative = path.relative_to(resolved_home)
        except ValueError:
            return names
        alias = str(raw_home / relative)
        if alias not in names:
            names.append(alias)
        return names

    for pid, process in sorted(processes.items()):
        candidates = [
            (len(name), str(path), path)
            for path in all_paths
            for name in command_names(path)
            if command_mentions_path(process["command"], name)
        ]
        matched = max(candidates)[2] if candidates else None
        if matched is not None:
            assignment[pid] = matched
    # A generic server launcher may not name its cwd in argv. Only trust its
    # recorded pid when the start-time identity from the same ps snapshot
    # matches, so a reused pid is never charged to an old worktree.
    for path, claim in private_claims.items():
        worktree = claim["worktree"]
        server = worktree.get("server")
        if not isinstance(server, dict):
            continue
        pid, identity = server.get("pid"), server.get("startedAt")
        process = processes.get(pid) if isinstance(pid, int) else None
        if (pid not in assignment and process is not None
                and isinstance(identity, str) and identity
                and process["startedAt"] == identity):
            assignment[pid] = path
    changed = True
    while changed:
        changed = False
        for pid, process in sorted(processes.items()):
            if pid in assignment:
                continue
            parent_path = assignment.get(process["ppid"])
            if parent_path is not None:
                assignment[pid] = parent_path
                changed = True
    by_path = {Path(row["path"]): row for row in rows}
    for pid, path in assignment.items():
        row = by_path[path]
        row["processCount"] += 1
        row["rssKb"] += processes[pid]["rss"]
    for row in rows:
        row["advice"], row["adviceReason"] = monitor_advice(row)
    advice_order = {"clean-up": 0, "review": 1, "keep": 2}
    rows.sort(key=lambda row: (
        -row["rssKb"],
        advice_order[row["advice"]],
        -(row["ageHours"] if row["ageHours"] is not None else -1),
        row["path"],
    ))
    summary = {
        "worktreeCount": len(rows),
        "claimedCount": sum(row["claimed"] for row in rows),
        "unclaimedCount": sum(not row["claimed"] for row in rows),
        "dirtyCount": sum(row["dirty"] is True for row in rows),
        "missingCount": sum(not row["exists"] for row in rows),
        "staleCount": sum(row["stale"] for row in rows),
        "processCount": sum(row["processCount"] for row in rows),
        "rssKb": sum(row["rssKb"] for row in rows),
    }
    return {
        "ok": True,
        "schemaVersion": 1,
        "intervalSeconds": interval,
        "staleHours": stale_hours,
        "summary": summary,
        "warnings": sorted(set(warnings)),
        "worktrees": rows,
    }


def human_age(value: float | None) -> str:
    if value is None:
        return "unknown"
    if value < 1:
        return "%dm" % round(value * 60)
    if value < 48:
        return "%.1fh" % value
    return "%.1fd" % (value / 24)


def human_rss(value: int) -> str:
    return "%.1fM" % (value / 1024) if value >= 1024 else "%dK" % value


def render_monitor(payload: dict) -> str:
    headings = ("STATUS", "AGE", "RSS", "PROCS", "GIT", "ADVICE", "WORKTREE")
    values = []
    for row in payload["worktrees"]:
        values.append((
            row["runStatus"],
            human_age(row["ageHours"]),
            human_rss(row["rssKb"]),
            str(row["processCount"]),
            "missing" if not row["exists"] else (
                "dirty" if row["dirty"] is True else
                "clean" if row["dirty"] is False else "unknown"),
            row["advice"],
            "%s/%s" % (
                Path(row["mainRepoPath"]).name
                if row["mainRepoPath"] else "unknown",
                Path(row["path"]).name),
        ))
    widths = [
        max([len(headings[index]), *(len(row[index]) for row in values)])
        for index in range(len(headings))
    ]
    lines = [
        "  ".join(headings[index].ljust(widths[index])
                  for index in range(len(headings))),
        "  ".join("-" * width for width in widths),
    ]
    lines.extend(
        "  ".join(value.ljust(widths[index])
                  for index, value in enumerate(row))
        for row in values)
    summary = payload["summary"]
    lines.append(
        "%d worktrees · %d processes · %s RSS · %d dirty · %d stale" %
        (summary["worktreeCount"], summary["processCount"],
         human_rss(summary["rssKb"]), summary["dirtyCount"],
         summary["staleCount"]))
    if payload["warnings"]:
        lines.append("Warnings:")
        visible = payload["warnings"][:10]
        lines.extend("- %s" % warning for warning in visible)
        hidden = len(payload["warnings"]) - len(visible)
        if hidden:
            lines.append("- ... %d more; use --json for full warnings" % hidden)
    return "\n".join(lines)


def run(args: argparse.Namespace) -> int:
    first = True
    try:
        while True:
            payload = monitor_inventory(args.stale_hours, args.interval)
            output = (
                json.dumps(payload, sort_keys=True)
                if args.json_output else render_monitor(payload))
            if args.watch and sys.stdout.isatty():
                sys.stdout.write("\033[2J\033[H]")
            elif args.watch and not first:
                sys.stdout.write("\n")
            sys.stdout.write(output + "\n")
            sys.stdout.flush()
            if not args.watch:
                return 0
            first = False
            time.sleep(args.interval)
    except KeyboardInterrupt:
        return 0


def add_parser(subs):
    monitor = subs.add_parser(
        "monitor", help="show read-only Orc worktree resource health")
    monitor.add_argument(
        "--json", dest="json_output", action="store_true",
        help="print the stable machine-readable snapshot")
    monitor.add_argument(
        "--watch", action="store_true",
        help="refresh until interrupted (clears an interactive terminal)")
    monitor.add_argument(
        "--interval", type=positive_number, default=MONITOR_INTERVAL_SECONDS,
        metavar="SECONDS",
        help="watch refresh interval; positive (default: %(default)s)")
    monitor.add_argument(
        "--stale-hours", type=positive_number, default=MONITOR_STALE_HOURS,
        metavar="HOURS",
        help="age threshold; positive (default: %(default)s)")
