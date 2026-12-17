"""Parallel multi-lane mission decomposition, disjointness, and clean auto-merge.

Stdlib-only module shared by ui/orchestration.py, ui/serve.py, and bin/orc-lanes.
"""
from __future__ import annotations

import contextlib
from datetime import datetime, timedelta, timezone
import fcntl
import json
import math
import os
from pathlib import Path, PurePosixPath
import re
import subprocess
import tempfile

import run_tasks

SCHEMA_VERSION = 1
STATE_FILE = "mission-lanes.json"
LOCK_FILE = ".mission-lanes.lock"

MIN_LANES = 1
RECOMMENDED_MIN_LANES = 3
RECOMMENDED_MAX_LANES = 5
MAX_LANES = 5

DEFAULT_LANE_BUDGET_MINUTES = 45
MIN_LANE_BUDGET_MINUTES = 15
MAX_LANE_BUDGET_MINUTES = 90

WRITING_ROLES = frozenset({"implementation", "test", "general", "design", "images"})
LANE_ID_RE = re.compile(r"^[a-z0-9][a-z0-9._-]{0,47}$")
MISSION_ID_RE = re.compile(r"^[a-z0-9][a-z0-9._-]{0,63}$")
_CONFLICT_PATH_RE = re.compile(r"^CONFLICT \([^)]+\): .*? in (.+?)\s*$")
_GIT_ENV_STRIP = (
    "GIT_DIR",
    "GIT_COMMON_DIR",
    "GIT_WORK_TREE",
    "GIT_INDEX_FILE",
    "GIT_OBJECT_DIRECTORY",
    "GIT_ALTERNATE_OBJECT_DIRECTORIES",
)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def normalize_repo_path(raw: object) -> str:
    """Validate and normalize a repository-relative file or directory path."""
    if not isinstance(raw, str):
        raise ValueError("lane file paths must be strings")
    stripped = raw.strip()
    if not stripped or "\x00" in stripped:
        raise ValueError("lane file paths must be non-empty")
    if "\\" in stripped or stripped.startswith("/"):
        raise ValueError(f"lane file path must be repository-relative: {raw!r}")
    if re.match(r"^[A-Za-z]:", stripped):
        raise ValueError(f"lane file path must be repository-relative: {raw!r}")
    parts = [part for part in stripped.split("/") if part and part != "."]
    if not parts:
        raise ValueError(f"lane file path resolves to repository root: {raw!r}")
    if any(part == ".." for part in parts):
        raise ValueError(f"lane file path cannot escape repository: {raw!r}")
    if parts[0] == ".git":
        raise ValueError(f"lane file path cannot target .git: {raw!r}")
    return str(PurePosixPath(*parts))


def paths_overlap(path_a: str, path_b: str) -> bool:
    """Return True when two normalized repo paths are equal or one nests the other."""
    return path_a == path_b or path_b.startswith(path_a + "/") or path_a.startswith(path_b + "/")


def find_file_overlaps(lane_files: dict[str, list[str]]) -> list[dict]:
    """Return all overlapping lane/path pairs across ``{lane_id: [paths]}``."""
    overlaps = []
    lane_ids = sorted(lane_files)
    for idx, lane_a in enumerate(lane_ids):
        files_a = lane_files[lane_a]
        for lane_b in lane_ids[idx + 1:]:
            files_b = lane_files[lane_b]
            for file_a in files_a:
                for file_b in files_b:
                    if paths_overlap(file_a, file_b):
                        overlaps.append({"lanes": [lane_a, lane_b], "paths": [file_a, file_b]})
    return overlaps


def _normalize_title(lane_id: str, title: object, task_text: str) -> str:
    raw = title if isinstance(title, str) and title.strip() else f"{lane_id}: {task_text.splitlines()[0]}"
    compact = " ".join(raw.split())
    if len(compact) > 60:
        return compact[:59].rstrip() + "…"
    return compact


def _validate_single_lane(raw: object, index: int) -> dict:
    if not isinstance(raw, dict):
        raise ValueError(f"lane[{index}] must be an object")
    lane_id = raw.get("laneId")
    if not isinstance(lane_id, str) or not LANE_ID_RE.fullmatch(lane_id):
        raise ValueError(f"lane[{index}].laneId must match {LANE_ID_RE.pattern}")
    task = raw.get("task")
    if not isinstance(task, str) or not task.strip() or len(task) > 32000:
        raise ValueError(f"lane {lane_id}: task must contain 1 to 32000 characters")
    role = raw.get("role", "implementation")
    if not isinstance(role, str) or role not in WRITING_ROLES:
        raise ValueError(f"lane {lane_id}: role must be one of {', '.join(sorted(WRITING_ROLES))}")
    raw_files = raw.get("files")
    if not isinstance(raw_files, list) or not raw_files:
        raise ValueError(f"lane {lane_id}: files must be a non-empty list of repository-relative paths")
    files = list(dict.fromkeys(normalize_repo_path(item) for item in raw_files))
    budget = raw.get("budgetMinutes", DEFAULT_LANE_BUDGET_MINUTES)
    if (
        isinstance(budget, bool)
        or not isinstance(budget, (int, float))
        or not math.isfinite(budget)
        or not (MIN_LANE_BUDGET_MINUTES <= budget <= MAX_LANE_BUDGET_MINUTES)
    ):
        raise ValueError(
            f"lane {lane_id}: budgetMinutes must be between {MIN_LANE_BUDGET_MINUTES} "
            f"and {MAX_LANE_BUDGET_MINUTES}"
        )
    raw_checks = raw.get("checks", [])
    if not isinstance(raw_checks, list) or any(not isinstance(c, str) or not c.strip() for c in raw_checks):
        raise ValueError(f"lane {lane_id}: checks must be a list of non-empty command strings")
    checks = [c.strip() for c in raw_checks]
    target = raw.get("target")
    if target is not None:
        if not isinstance(target, dict):
            raise ValueError(f"lane {lane_id}: target must be an object")
        options = target.get("options")
        if options is not None:
            if not isinstance(options, dict):
                raise ValueError(f"lane {lane_id}: target.options must be an object")
            if options.get("effort") == "persistent":
                raise ValueError("lane workers use focused effort with a 45-60 min budget, not persistent")
    runtime_mode = raw.get("runtimeMode")
    if runtime_mode is not None and not isinstance(runtime_mode, str):
        raise ValueError(f"lane {lane_id}: runtimeMode must be a string")
    return {
        "laneId": lane_id,
        "task": task.strip(),
        "role": role,
        "files": files,
        "budgetMinutes": int(budget) if float(budget).is_integer() else float(budget),
        "checks": checks,
        "title": _normalize_title(lane_id, raw.get("title"), task.strip()),
        **({"target": target} if target is not None else {}),
        **({"runtimeMode": runtime_mode} if runtime_mode is not None else {}),
    }


def validate_lane_specs(
    lanes: object,
    *,
    existing_active_lanes: tuple[dict, ...] | list[dict] = (),
    max_lanes: int = MAX_LANES,
) -> tuple[list[dict], list[dict]]:
    """Validate lane definitions and enforce strict disjoint file ownership."""
    if not isinstance(lanes, list) or not (MIN_LANES <= len(lanes) <= max_lanes):
        raise ValueError(f"lanes must contain {MIN_LANES} to {max_lanes} lane definitions")
    normalized = [_validate_single_lane(raw, idx) for idx, raw in enumerate(lanes)]
    seen_ids: set[str] = set()
    for lane in normalized:
        lane_id = lane["laneId"]
        if lane_id in seen_ids:
            raise ValueError(f"duplicate laneId: {lane_id}")
        seen_ids.add(lane_id)

    existing_by_id = {
        item["laneId"]: item
        for item in existing_active_lanes
        if isinstance(item, dict) and isinstance(item.get("laneId"), str)
    }
    new_lanes = [lane for lane in normalized if lane["laneId"] not in existing_by_id]
    total_active = len(existing_active_lanes) + len(new_lanes)
    if total_active > max_lanes:
        raise ValueError(
            f"active lane limit exceeded: {total_active} > {max_lanes} "
            f"({len(existing_active_lanes)} active + {len(new_lanes)} new)"
        )

    lane_files = {lane["laneId"]: lane["files"] for lane in normalized}
    overlaps = find_file_overlaps(lane_files)
    if overlaps:
        first = overlaps[0]
        raise ValueError(
            f"lanes {first['lanes'][0]} and {first['lanes'][1]} have overlapping files: "
            f"{first['paths'][0]} vs {first['paths'][1]}"
        )

    active_overlaps: list[dict] = []
    for lane in normalized:
        for existing in existing_active_lanes:
            if not isinstance(existing, dict):
                continue
            other_id = existing.get("laneId")
            if not other_id or other_id == lane["laneId"]:
                continue
            other_files = [normalize_repo_path(p) for p in (existing.get("files") or [])]
            for file_a in lane["files"]:
                for file_b in other_files:
                    if paths_overlap(file_a, file_b):
                        active_overlaps.append(
                            {"lanes": [lane["laneId"], other_id], "paths": [file_a, file_b]}
                        )
    if active_overlaps:
        first = active_overlaps[0]
        raise ValueError(
            f"lane {first['lanes'][0]} overlaps active lane {first['lanes'][1]}: "
            f"{first['paths'][0]} vs {first['paths'][1]}"
        )
    return normalized, []


def check_lane_specs(
    lanes: object,
    *,
    existing_active_lanes: tuple[dict, ...] | list[dict] = (),
    max_lanes: int = MAX_LANES,
) -> dict:
    """Non-raising validator returning ``{ok, lanes, errors, conflicts}``."""
    conflicts: list[dict] = []
    if isinstance(lanes, list):
        parsed_files: dict[str, list[str]] = {}
        for idx, raw in enumerate(lanes):
            if isinstance(raw, dict) and isinstance(raw.get("laneId"), str) and isinstance(raw.get("files"), list):
                try:
                    parsed_files[raw["laneId"]] = [normalize_repo_path(p) for p in raw["files"]]
                except ValueError:
                    pass
        conflicts.extend(find_file_overlaps(parsed_files))
        for lane_id, files in parsed_files.items():
            for existing in existing_active_lanes:
                if not isinstance(existing, dict) or existing.get("laneId") == lane_id:
                    continue
                other_id = existing.get("laneId")
                if not other_id:
                    continue
                for file_a in files:
                    for file_b in existing.get("files") or []:
                        if paths_overlap(file_a, file_b):
                            conflicts.append({"lanes": [lane_id, other_id], "paths": [file_a, file_b]})
    try:
        normalized, _ = validate_lane_specs(
            lanes, existing_active_lanes=existing_active_lanes, max_lanes=max_lanes
        )
        return {"ok": True, "lanes": normalized, "errors": [], "conflicts": []}
    except ValueError as exc:
        return {"ok": False, "lanes": [], "errors": [str(exc)], "conflicts": conflicts}


def lane_deadline(budget_minutes: int | float, now: datetime | None = None) -> str:
    """Return the UTC ISO-8601 target deadline for a lane's budget."""
    base = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)
    return (base + timedelta(minutes=float(budget_minutes))).isoformat(timespec="seconds").replace("+00:00", "Z")


def format_lane_prompt(
    lane: dict,
    *,
    mission_id: str,
    integration_branch: str,
    deadline: str,
) -> str:
    """Wrap a lane specification in a concise, self-contained worker prompt."""
    files_list = ", ".join(lane["files"])
    checks_block = (
        "\nTargeted checks for this lane:\n" + "\n".join(f"- `{cmd}`" for cmd in lane["checks"])
        if lane.get("checks")
        else ""
    )
    budget = lane.get("budgetMinutes", DEFAULT_LANE_BUDGET_MINUTES)
    return (
        f"Mission: `{mission_id}` · Lane: `{lane['laneId']}` · Integration branch: `{integration_branch}`\n"
        f"Lane budget: finish within {budget} minutes (target deadline {deadline}).\n"
        f"Owned files (disjoint): {files_list}\n"
        f"{checks_block}\n\n"
        "Execution rules for this parallel lane:\n"
        "- Edit ONLY your declared owned files in this isolated CoW worktree; never touch files owned by sibling lanes.\n"
        "- Run your lane-targeted checks and commit each time they pass, leaving a clean committed HEAD on your lane branch.\n"
        "- Leave whole-repo integration QA and cross-lane checks to the mission coordinator.\n"
        "- Call `task_complete` with `summary`, `status`, `checks`, and `head` so the coordinator can auto-merge "
        f"your clean commits into `{integration_branch}`.\n\n"
        f"Lane objective:\n{lane['task']}"
    ).strip()


def _state_path(run_dir: str | Path) -> Path:
    return Path(run_dir) / STATE_FILE


def _lock_path(run_dir: str | Path) -> Path:
    return Path(run_dir) / LOCK_FILE


def read_state(run_dir: str | Path) -> dict:
    """Read ``mission-lanes.json`` for ``run_dir``, returning an empty store when absent."""
    path = _state_path(run_dir)
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {"schemaVersion": SCHEMA_VERSION, "missions": []}
    except (OSError, ValueError) as exc:
        raise ValueError(f"mission-lanes state is unreadable: {exc}") from exc
    if not isinstance(data, dict) or data.get("schemaVersion") != SCHEMA_VERSION or not isinstance(data.get("missions"), list):
        raise ValueError("unsupported mission-lanes state")
    return data


def _write_json_atomic(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_raw = tempfile.mkstemp(dir=path.parent, prefix="." + path.name + ".", suffix=".tmp")
    tmp = Path(tmp_raw)
    try:
        text = json.dumps(payload, indent=2, sort_keys=True) + "\n"
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(text)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp, path)
        dir_fd = os.open(path.parent, os.O_RDONLY)
        try:
            os.fsync(dir_fd)
        finally:
            os.close(dir_fd)
    finally:
        with contextlib.suppress(OSError):
            tmp.unlink()


@contextlib.contextmanager
def locked_state(run_dir: str | Path):
    """Lock ``run_dir`` and persist modifications to ``mission-lanes.json`` atomically."""
    run_path = Path(run_dir)
    run_path.mkdir(parents=True, exist_ok=True)
    with open(_lock_path(run_path), "a+", encoding="utf-8") as lock_file:
        fcntl.flock(lock_file.fileno(), fcntl.LOCK_EX)
        state = read_state(run_path)
        before = json.dumps(state, sort_keys=True)
        yield state
        if json.dumps(state, sort_keys=True) != before:
            _write_json_atomic(_state_path(run_path), state)


def active_lanes(state: dict, task_lookup=None) -> list[dict]:
    """Return lanes whose task state is not terminal."""
    found: list[dict] = []
    for mission in state.get("missions") or []:
        if not isinstance(mission, dict):
            continue
        for lane in mission.get("lanes") or []:
            if not isinstance(lane, dict):
                continue
            task_id = lane.get("taskId")
            task = task_lookup(task_id) if (task_lookup and task_id) else None
            live_state = (task or {}).get("state") or lane.get("taskState") or "queued"
            if live_state not in run_tasks.TERMINAL:
                found.append(lane)
    return found


def find_lane_by_task(state: dict, task_id: str) -> tuple[dict | None, dict | None]:
    """Return ``(mission, lane)`` matching ``task_id``, or ``(None, None)``."""
    for mission in state.get("missions") or []:
        if not isinstance(mission, dict):
            continue
        for lane in mission.get("lanes") or []:
            if isinstance(lane, dict) and lane.get("taskId") == task_id:
                return mission, lane
    return None, None


def record_mission(state: dict, mission: dict) -> dict:
    """Append or replace a mission entry in ``state``."""
    missions = state.setdefault("missions", [])
    for idx, existing in enumerate(missions):
        if isinstance(existing, dict) and existing.get("missionId") == mission.get("missionId"):
            missions[idx] = mission
            return mission
    missions.append(mission)
    return mission


def update_lane(state: dict, lane_id: str, *, mission_id: str | None = None, **changes) -> dict | None:
    """Update fields on a lane inside ``state`` and return the updated lane."""
    for mission in reversed(state.get("missions") or []):
        if not isinstance(mission, dict):
            continue
        if mission_id and mission.get("missionId") != mission_id:
            continue
        for lane in mission.get("lanes") or []:
            if isinstance(lane, dict) and lane.get("laneId") == lane_id:
                lane.update(changes)
                return lane
    return None


def _git_env() -> dict[str, str]:
    env = dict(os.environ)
    for key in _GIT_ENV_STRIP:
        env.pop(key, None)
    return env


def _git(cwd: str | Path, *args: str, check: bool = True, timeout: float = 60) -> subprocess.CompletedProcess:
    proc = subprocess.run(
        ["git", "-C", str(cwd), *args],
        capture_output=True,
        text=True,
        timeout=timeout,
        env=_git_env(),
    )
    if check and proc.returncode != 0:
        detail = (proc.stderr or proc.stdout).strip()
        raise ValueError(f"git {' '.join(args)} failed{': ' + detail if detail else ''}")
    return proc


def is_ancestor(repo_cwd: str | Path, commit: str, head: str) -> bool:
    return _git(repo_cwd, "merge-base", "--is-ancestor", commit, head, check=False, timeout=15).returncode == 0


def check_merge_tree(repo_cwd: str | Path, target_head: str, lane_head: str) -> dict:
    """Run read-only ``git merge-tree --write-tree`` to detect merge conflicts."""
    proc = _git(
        repo_cwd,
        "merge-tree",
        "--write-tree",
        "--name-only",
        "--no-messages",
        target_head,
        lane_head,
        check=False,
        timeout=30,
    )
    if proc.returncode == 0:
        tree = (proc.stdout.strip().splitlines() or [""])[0].strip() or None
        return {"clean": True, "tree": tree, "conflictFiles": []}
    if proc.returncode == 1:
        lines = proc.stdout.splitlines()
        conflict_files: list[str] = []
        for line in lines[1:]:
            stripped = line.strip()
            if not stripped:
                break
            conflict_files.append(stripped)
        if not conflict_files:
            for line in lines[1:]:
                match = _CONFLICT_PATH_RE.match(line.strip())
                if match:
                    conflict_files.append(match.group(1).strip())
        return {"clean": False, "tree": None, "conflictFiles": sorted(set(conflict_files))}
    detail = (proc.stderr or proc.stdout).strip()
    raise ValueError(f"git merge-tree failed: {detail or f'exit {proc.returncode}'}")


def cleanup_lane_worktree(
    main_repo: str | Path,
    integration_cwd: str | Path,
    worktree_path: str | Path | None,
    branch: str | None,
) -> dict:
    """Remove a merged lane's isolated worktree and ``orc/task-*`` branch."""
    cleaned = False
    branch_deleted = False
    errors: list[str] = []
    main_resolved = Path(main_repo).resolve()
    integration_resolved = Path(integration_cwd).resolve()
    if worktree_path:
        wt_path = Path(worktree_path)
        wt_resolved = wt_path.resolve() if wt_path.exists() else Path(os.path.abspath(str(wt_path)))
        if wt_resolved in (main_resolved, integration_resolved):
            errors.append("refusing to remove active integration or main checkout")
        elif wt_path.exists():
            proc = _git(main_resolved, "worktree", "remove", "--force", str(wt_path), check=False, timeout=30)
            if proc.returncode == 0:
                cleaned = True
            else:
                errors.append((proc.stderr or proc.stdout).strip() or f"worktree remove exited {proc.returncode}")
    if isinstance(branch, str) and branch.startswith("orc/task-"):
        proc = _git(main_resolved, "branch", "-d", branch, check=False, timeout=15)
        if proc.returncode == 0:
            branch_deleted = True
        else:
            detail = (proc.stderr or proc.stdout).strip()
            if "not found" not in detail.lower():
                errors.append(detail or f"branch -d {branch} exited {proc.returncode}")
    return {
        "cleanedUp": cleaned,
        "branchDeleted": branch_deleted,
        **({"cleanupError": "; ".join(errors)} if errors else {}),
    }


def merge_lane(
    run_dir: str | Path,
    parent_cwd: str | Path,
    parent_branch: str,
    main_repo: str | Path,
    lane: dict,
    task: dict | None,
    *,
    dry_run: bool = False,
    cleanup: bool = True,
    default_branch: str | None = None,
) -> dict:
    """Cleanly merge one completed lane commit into ``parent_branch``."""
    del run_dir
    lane_id = lane["laneId"]
    task_id = lane.get("taskId")
    if not parent_branch or parent_branch in ("main", "master", default_branch):
        raise ValueError(f"refusing to merge lane {lane_id} into protected branch {parent_branch!r}")
    live_branch = _git(parent_cwd, "branch", "--show-current", timeout=15).stdout.strip()
    if live_branch != parent_branch:
        raise ValueError(f"integration checkout is on {live_branch!r}, expected {parent_branch!r}")
    if not task or task.get("state") != "completed":
        return {"laneId": lane_id, "taskId": task_id, "status": "skipped_incomplete"}
    manifest = task.get("manifest") or {}
    if manifest.get("outcome") != "completed" or not isinstance(manifest.get("headCommit"), str) or not manifest["headCommit"]:
        return {"laneId": lane_id, "taskId": task_id, "status": "skipped_incomplete"}

    lane_head = manifest["headCommit"]
    base_commit = manifest.get("baseCommit") or (task.get("workspace") or {}).get("baseCommit")
    changed_files = list(manifest.get("changedFiles") or [])
    owned = list(lane.get("files") or [])
    if any(not any(paths_overlap(path, owner) and (path == owner or path.startswith(owner + "/")) for owner in owned) for path in changed_files):
        return {
            "laneId": lane_id,
            "taskId": task_id,
            "status": "rejected_ownership",
            "changedFiles": changed_files,
        }

    current_head = _git(parent_cwd, "rev-parse", "HEAD", timeout=15).stdout.strip()
    if is_ancestor(parent_cwd, lane_head, current_head):
        status = "noop" if base_commit == lane_head and not changed_files else "already_merged"
        cleanup_info = {}
        if cleanup and not dry_run:
            ws = task.get("workspace") or {}
            cleanup_info = cleanup_lane_worktree(main_repo, parent_cwd, ws.get("repoPath"), ws.get("branch"))
        return {
            "laneId": lane_id,
            "taskId": task_id,
            "status": status,
            "headCommit": lane_head,
            "changedFiles": changed_files,
            **cleanup_info,
        }

    tree_check = check_merge_tree(parent_cwd, current_head, lane_head)
    if not tree_check["clean"]:
        return {
            "laneId": lane_id,
            "taskId": task_id,
            "status": "conflict",
            "headCommit": lane_head,
            "conflictFiles": tree_check["conflictFiles"],
        }

    if dry_run:
        return {
            "laneId": lane_id,
            "taskId": task_id,
            "status": "would_merge",
            "headCommit": lane_head,
            "changedFiles": changed_files,
        }

    dirty = _git(parent_cwd, "status", "--porcelain", "--untracked-files=all", timeout=15).stdout.strip()
    if dirty:
        return {
            "laneId": lane_id,
            "taskId": task_id,
            "status": "deferred_dirty",
            "headCommit": lane_head,
        }

    message = f"merge(lane): {lane_id} ({lane.get('title') or lane_id})"
    proc = _git(
        parent_cwd,
        "merge",
        "--no-ff",
        "--no-edit",
        "-m",
        message,
        lane_head,
        check=False,
        timeout=60,
    )
    if proc.returncode != 0:
        _git(parent_cwd, "merge", "--abort", check=False, timeout=15)
        return {
            "laneId": lane_id,
            "taskId": task_id,
            "status": "conflict",
            "headCommit": lane_head,
            "conflictFiles": tree_check.get("conflictFiles") or [],
            "detail": (proc.stderr or proc.stdout).strip(),
        }

    merge_commit = _git(parent_cwd, "rev-parse", "HEAD", timeout=15).stdout.strip()
    ws = task.get("workspace") or {}
    cleanup_info = (
        cleanup_lane_worktree(main_repo, parent_cwd, ws.get("repoPath"), ws.get("branch"))
        if cleanup
        else {"cleanedUp": False, "branchDeleted": False}
    )
    return {
        "laneId": lane_id,
        "taskId": task_id,
        "status": "merged",
        "headCommit": lane_head,
        "mergeCommit": merge_commit,
        "changedFiles": changed_files,
        **cleanup_info,
    }


def _mission_summary_counts(mission: dict, tasks_by_id: dict[str, dict]) -> dict:
    lanes = mission.get("lanes") or []
    counts = {
        "total": len(lanes),
        "active": 0,
        "completed": 0,
        "merged": 0,
        "conflicted": 0,
        "failed": 0,
        "cancelled": 0,
        "deferred": 0,
    }
    completed_unmerged = 0
    for lane in lanes:
        task = tasks_by_id.get(lane.get("taskId"))
        merge_state = lane.get("mergeState") or "pending"
        task_state = (task or {}).get("state") or lane.get("taskState") or "queued"
        if merge_state in ("merged", "already_merged", "noop") and task_state not in run_tasks.TERMINAL:
            task_state = "completed"
        if task_state not in run_tasks.TERMINAL:
            counts["active"] += 1
        elif task_state == "completed":
            counts["completed"] += 1
            if merge_state in ("merged", "already_merged", "noop"):
                counts["merged"] += 1
            else:
                completed_unmerged += 1
                if merge_state == "conflict":
                    counts["conflicted"] += 1
                elif merge_state == "deferred_dirty":
                    counts["deferred"] += 1
        elif task_state == "failed":
            counts["failed"] += 1
        else:
            counts["cancelled"] += 1
    ready_for_final_qa = (
        counts["total"] > 0
        and counts["active"] == 0
        and completed_unmerged == 0
        and counts["conflicted"] == 0
        and counts["merged"] > 0
    )
    return {**counts, "completedUnmerged": completed_unmerged, "readyForFinalQa": ready_for_final_qa}


def merge_mission_lanes(
    run_dir: str | Path,
    parent_meta: dict,
    tasks_by_id: dict[str, dict],
    *,
    lane_ids: list[str] | None = None,
    dry_run: bool = False,
    cleanup: bool = True,
) -> dict:
    """Merge eligible completed mission lanes into the integration branch."""
    parent_cwd = parent_meta.get("repoPath") or parent_meta.get("mainRepoPath")
    main_repo = parent_meta.get("mainRepoPath") or parent_cwd
    parent_branch = parent_meta.get("branch") or ""
    default_branch = parent_meta.get("defaultBranch")
    if not parent_cwd or not main_repo:
        raise ValueError("mission coordinator has no integration checkout")
    before_head = _git(parent_cwd, "rev-parse", "HEAD", timeout=15).stdout.strip()
    wanted = set(lane_ids) if lane_ids else None
    results: list[dict] = []
    merged: list[str] = []
    conflicts: list[dict] = []
    skipped: list[str] = []

    with locked_state(run_dir) as state:
        missions = state.get("missions") or []
        if not missions:
            return {
                "integrationBranch": parent_branch,
                "beforeHead": before_head,
                "afterHead": before_head,
                "dryRun": bool(dry_run),
                "results": [],
                "merged": [],
                "conflicts": [],
                "skipped": [],
                "remainingActive": 0,
                "readyForFinalQa": False,
            }
        target_missions = missions if wanted else [missions[-1]]
        for mission in target_missions:
            if not isinstance(mission, dict):
                continue
            for lane in mission.get("lanes") or []:
                if not isinstance(lane, dict):
                    continue
                lane_id = lane["laneId"]
                if wanted is not None and lane_id not in wanted:
                    continue
                task = tasks_by_id.get(lane.get("taskId"))
                if task and task.get("state"):
                    lane["taskState"] = task["state"]
                if lane.get("mergeState") in ("merged", "already_merged", "noop"):
                    results.append({"laneId": lane_id, "taskId": lane.get("taskId"), "status": lane["mergeState"]})
                    merged.append(lane_id)
                    continue
                outcome = merge_lane(
                    run_dir,
                    parent_cwd,
                    parent_branch,
                    main_repo,
                    lane,
                    task,
                    dry_run=dry_run,
                    cleanup=cleanup,
                    default_branch=default_branch,
                )
                results.append(outcome)
                status = outcome["status"]
                if status in ("merged", "already_merged", "noop"):
                    merged.append(lane_id)
                    if not dry_run:
                        lane["mergeState"] = status
                        lane["conflictFiles"] = []
                        if outcome.get("mergeCommit"):
                            lane["mergeCommit"] = outcome["mergeCommit"]
                        if outcome.get("headCommit"):
                            lane["headCommit"] = outcome["headCommit"]
                        lane["mergedAt"] = _now_iso()
                elif status == "conflict":
                    conflicts.append(
                        {"laneId": lane_id, "conflictFiles": outcome.get("conflictFiles") or []}
                    )
                    if not dry_run:
                        lane["mergeState"] = "conflict"
                        lane["conflictFiles"] = outcome.get("conflictFiles") or []
                else:
                    skipped.append(lane_id)
                    if not dry_run and status in ("deferred_dirty", "rejected_ownership"):
                        lane["mergeState"] = status

        after_head = _git(parent_cwd, "rev-parse", "HEAD", timeout=15).stdout.strip()
        last_mission = missions[-1]
        summary = _mission_summary_counts(last_mission, tasks_by_id)
        return {
            "missionId": last_mission.get("missionId"),
            "integrationBranch": parent_branch,
            "beforeHead": before_head,
            "afterHead": after_head,
            "dryRun": bool(dry_run),
            "results": results,
            "merged": merged,
            "conflicts": conflicts,
            "skipped": skipped,
            "remainingActive": summary["active"],
            "readyForFinalQa": summary["readyForFinalQa"],
        }


def auto_merge_completed_lane(
    run_dir: str | Path,
    parent_meta: dict,
    task: dict,
    *,
    tasks_by_id: dict[str, dict] | None = None,
) -> dict | None:
    """Auto-merge one newly completed lane when its mission allows clean auto-merge."""
    if not _state_path(run_dir).is_file():
        return None
    task_id = task.get("taskId")
    if not task_id:
        return None
    state = read_state(run_dir)
    mission, lane = find_lane_by_task(state, task_id)
    if not mission or not lane or not mission.get("autoMergeClean", True):
        return None
    if lane.get("mergeState", "pending") not in ("pending", "deferred_dirty"):
        return None
    all_tasks = dict(tasks_by_id or {})
    all_tasks[task_id] = task
    report = merge_mission_lanes(
        run_dir,
        parent_meta,
        all_tasks,
        lane_ids=[lane["laneId"]],
        dry_run=False,
        cleanup=True,
    )
    lane_result = next((item for item in report["results"] if item.get("laneId") == lane["laneId"]), None)
    if not lane_result:
        return None
    refreshed = summarize_state(
        run_dir,
        task_lookup=lambda tid: all_tasks.get(tid),
        mission_id=mission.get("missionId"),
    )
    return {
        "missionId": mission.get("missionId"),
        "laneId": lane["laneId"],
        "integrationBranch": report["integrationBranch"],
        **lane_result,
        "allLanesMerged": refreshed["readyForFinalQa"],
    }


def summarize_state(
    run_dir: str | Path,
    *,
    repo_path: str | Path | None = None,
    task_lookup=None,
    mission_id: str | None = None,
    check_mergeability: bool = False,
) -> dict:
    """Return a structured summary of mission lanes and merge status."""
    state = read_state(run_dir)
    missions = state.get("missions") or []
    selected = None
    if mission_id:
        selected = next((m for m in reversed(missions) if isinstance(m, dict) and m.get("missionId") == mission_id), None)
        if selected is None:
            raise ValueError(f"unknown missionId: {mission_id}")
    elif missions:
        selected = missions[-1]

    if selected is None:
        return {
            "missionId": None,
            "lanes": [],
            "total": 0,
            "active": 0,
            "completed": 0,
            "merged": 0,
            "conflicted": 0,
            "failed": 0,
            "cancelled": 0,
            "deferred": 0,
            "completedUnmerged": 0,
            "readyForFinalQa": False,
        }

    tasks_by_id: dict[str, dict] = {}
    current_head = None
    if check_mergeability and repo_path:
        with contextlib.suppress(ValueError):
            current_head = _git(repo_path, "rev-parse", "HEAD", timeout=15).stdout.strip()

    enriched_lanes: list[dict] = []
    for lane in selected.get("lanes") or []:
        if not isinstance(lane, dict):
            continue
        task_id = lane.get("taskId")
        task = task_lookup(task_id) if (task_lookup and task_id) else None
        if task and task_id:
            tasks_by_id[task_id] = task
        entry = dict(lane)
        if task:
            entry["taskState"] = task.get("state")
            manifest = task.get("manifest") or {}
            if manifest.get("headCommit"):
                entry["headCommit"] = manifest["headCommit"]
            if (
                check_mergeability
                and current_head
                and task.get("state") == "completed"
                and entry.get("mergeState", "pending") not in ("merged", "already_merged", "noop")
                and manifest.get("headCommit")
            ):
                if is_ancestor(repo_path, manifest["headCommit"], current_head):
                    entry["mergeable"] = True
                else:
                    tree = check_merge_tree(repo_path, current_head, manifest["headCommit"])
                    entry["mergeable"] = tree["clean"]
                    if not tree["clean"]:
                        entry["conflictFiles"] = tree["conflictFiles"]
        enriched_lanes.append(entry)

    counts = _mission_summary_counts(selected, tasks_by_id)
    return {
        "missionId": selected.get("missionId"),
        "integrationBranch": selected.get("integrationBranch"),
        "integrationBaseCommit": selected.get("integrationBaseCommit"),
        "autoMergeClean": bool(selected.get("autoMergeClean", True)),
        "createdAt": selected.get("createdAt"),
        "lanes": enriched_lanes,
        **counts,
    }
