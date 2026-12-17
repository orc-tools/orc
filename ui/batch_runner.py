"""Parallel DAG command runner and subprocess stall watchdog.

Shared by ``bin/orc-batch`` (zero-polling concurrent execution of independent
or dependency-ordered commands) and ``bin/orc-check run`` (stall/wall-clock
fast-fail with process-tree diagnostics).
"""
from __future__ import annotations

from collections import deque
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait
import contextlib
import json
import os
from pathlib import Path
import re
import selectors
import signal
import stat
import subprocess
import sys
import threading
import time

SCHEMA_VERSION = 1
DEFAULT_STALL_TIMEOUT = 60.0
DEFAULT_WALL_TIMEOUT = 300.0
DEFAULT_GRACE_SECONDS = 2.0
DEFAULT_TAIL_LINES = 40
DEFAULT_PASS_TAIL_LINES = 5
DEFAULT_TAIL_BYTES = 16 * 1024
DEFAULT_PASS_TAIL_BYTES = 1024
LOW_POWER_JOBS = 2
STALL_EXIT_CODE = 124
SPAWN_ERROR_EXIT_CODE = 127
CANCELLED_EXIT_CODE = 130
ANSI_RE = re.compile(r"\x1b\[[0-9;?]*[ -/]*[@-~]")
_SAFE_ID_RE = re.compile(r"[A-Za-z0-9._-]+")
_POLL_SLICE_SECONDS = 0.2
_HEARTBEAT_SCAN_CAP = 256


class BatchError(ValueError):
    """Invalid batch manifest, task specification, or DAG."""


def clean_line(raw: str) -> str:
    """Strip ANSI escapes and collapse carriage-return progress redraws."""
    return ANSI_RE.sub("", raw).rstrip("\r\n").rsplit("\r", 1)[-1]


def _validate_task_id(task_id: object) -> str:
    if not isinstance(task_id, str) or not task_id or task_id in (".", "..") or not _SAFE_ID_RE.fullmatch(task_id):
        raise BatchError(f"Invalid task id {task_id!r}: use [A-Za-z0-9._-]+")
    return task_id


def _validate_non_negative_number(value: object, field: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or value < 0:
        raise BatchError(f"{field} must be a non-negative number, got {value!r}")
    return float(value)


def snapshot_process_tree(root_pid: int) -> list[dict]:
    """Return process-tree rows for ``root_pid``'s group and descendants."""
    if not isinstance(root_pid, int) or root_pid <= 0:
        return []
    try:
        done = subprocess.run(
            ["ps", "-A", "-o", "pid=,ppid=,pgid=,stat=,%cpu=,etime=,command="],
            capture_output=True,
            text=True,
            timeout=2,
            env={**os.environ, "LC_ALL": "C"},
        )
    except (OSError, subprocess.SubprocessError):
        return []
    if done.returncode != 0:
        return []

    rows: dict[int, dict] = {}
    children: dict[int, list[int]] = {}
    for line in done.stdout.splitlines():
        parts = line.strip().split(None, 6)
        if len(parts) < 6:
            continue
        try:
            pid, ppid, pgid = int(parts[0]), int(parts[1]), int(parts[2])
        except ValueError:
            continue
        cmd = parts[6].strip()[:200] if len(parts) > 6 else ""
        rows[pid] = {
            "pid": pid,
            "ppid": ppid,
            "pgid": pgid,
            "stat": parts[3],
            "cpu": parts[4],
            "elapsed": parts[5],
            "command": cmd,
        }
        children.setdefault(ppid, []).append(pid)

    selected: set[int] = {pid for pid, row in rows.items() if row["pgid"] == root_pid}
    if root_pid in rows:
        selected.add(root_pid)
    queue = list(selected)
    while queue:
        current = queue.pop()
        for child in children.get(current, ()):
            if child not in selected and child > 1:
                selected.add(child)
                queue.append(child)

    return [rows[pid] for pid in sorted(selected) if pid in rows]


def format_process_tree(tree: list[dict], limit: int = 8) -> str:
    """Format a compact one-line summary of captured process-tree rows."""
    if not tree:
        return ""
    shown = tree[:limit]
    parts = [
        f"pid {row['pid']} ({row['stat']}, {row['cpu']}% CPU, {row['elapsed']}) {row['command']}"
        for row in shown
    ]
    if len(tree) > limit:
        parts.append(f"(+{len(tree) - limit} more)")
    return "; ".join(parts)


def _signal_targets(root_pid: int, extra_pids: set[int], sig: int) -> None:
    with contextlib.suppress(ProcessLookupError, PermissionError, OSError):
        os.killpg(root_pid, sig)
    for pid in extra_pids:
        if pid > 1 and pid != root_pid:
            with contextlib.suppress(ProcessLookupError, PermissionError, OSError):
                os.kill(pid, sig)


def terminate_process_tree(
    process: subprocess.Popen,
    *,
    grace_seconds: float = DEFAULT_GRACE_SECONDS,
) -> None:
    """Send SIGTERM then SIGKILL to ``process``'s process group and descendants."""
    root_pid = process.pid
    tree = snapshot_process_tree(root_pid)
    extra_pids = {row["pid"] for row in tree if row["pgid"] != root_pid}
    if process.poll() is not None and not tree:
        return

    _signal_targets(root_pid, extra_pids, signal.SIGTERM)
    deadline = time.monotonic() + max(0.0, grace_seconds)
    while time.monotonic() < deadline:
        if process.poll() is not None:
            remaining = snapshot_process_tree(root_pid)
            if not remaining:
                return
            extra_pids.update(row["pid"] for row in remaining)
        time.sleep(0.05)

    remaining = snapshot_process_tree(root_pid)
    extra_pids.update(row["pid"] for row in remaining)
    _signal_targets(root_pid, extra_pids, signal.SIGKILL)
    with contextlib.suppress(subprocess.SubprocessError, OSError):
        process.wait(timeout=2)


def _heartbeat_signature(path: str | os.PathLike[str] | None):
    """Return an mtime/size signature for a heartbeat file or directory."""
    if not path:
        return None
    try:
        st = os.stat(path)
    except OSError:
        return None
    if stat.S_ISDIR(st.st_mode):
        max_mtime = st.st_mtime_ns
        count = 0
        try:
            with os.scandir(path) as entries:
                for entry in entries:
                    count += 1
                    with contextlib.suppress(OSError):
                        child_mtime = entry.stat(follow_symlinks=False).st_mtime_ns
                        if child_mtime > max_mtime:
                            max_mtime = child_mtime
                    if count >= _HEARTBEAT_SCAN_CAP:
                        break
        except OSError:
            return None
        return ("dir", st.st_mtime_ns, max_mtime, count)
    return ("file", st.st_mtime_ns, st.st_size)


def _append_cleaned_line(
    raw_line: str,
    lines: deque[str],
    chunks: deque[str],
    total_bytes: int,
    keep_limit: int,
) -> int:
    cleaned = clean_line(raw_line)
    lines.append(cleaned)
    piece = cleaned + "\n"
    chunks.append(piece)
    total_bytes += len(piece.encode("utf-8", "replace"))
    while total_bytes > keep_limit and len(chunks) > 1:
        dropped = chunks.popleft()
        total_bytes -= len(dropped.encode("utf-8", "replace"))
    return total_bytes


def _drain_nonblocking(fd: int, max_seconds: float = 0.2) -> bytes:
    out = bytearray()
    deadline = time.monotonic() + max_seconds
    while time.monotonic() < deadline:
        try:
            chunk = os.read(fd, 65536)
        except BlockingIOError:
            break
        except OSError:
            break
        if not chunk:
            break
        out.extend(chunk)
        if len(out) >= 256 * 1024:
            break
    return bytes(out)


def _diagnostic_error(prefix: str, tree: list[dict]) -> str:
    summary = format_process_tree(tree)
    return f"{prefix} — {summary}" if summary else prefix


def _write_log_file(log_path: str | os.PathLike[str] | None, content: str) -> None:
    if not log_path:
        return
    path = Path(log_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8", errors="replace")


def run_watched(
    command: str | list[str],
    *,
    cwd: str | os.PathLike[str] | None = None,
    env: dict[str, str] | None = None,
    shell: bool = False,
    stall_timeout: float = 0.0,
    wall_timeout: float = 0.0,
    heartbeat_path: str | os.PathLike[str] | None = None,
    grace_seconds: float = DEFAULT_GRACE_SECONDS,
    stream_to=None,
    log_path: str | os.PathLike[str] | None = None,
    max_lines: int = 2000,
    max_log_bytes: int = 512 * 1024,
    cancel_event: threading.Event | None = None,
) -> dict:
    """Execute a command with silence-based stall and wall-clock watchdogs."""
    started = time.monotonic()
    resolved_env = os.environ if env is None else env
    if shell:
        if not isinstance(command, str):
            raise BatchError("Shell command must be a string")
        shell_bin = resolved_env.get("SHELL") or "/bin/sh"
        argv = [shell_bin, "-c", command]
    else:
        if not isinstance(command, (list, tuple)) or not command or not all(isinstance(item, str) for item in command):
            raise BatchError("Command argv must be a non-empty list of strings")
        argv = list(command)

    try:
        process = subprocess.Popen(
            argv,
            cwd=os.fspath(cwd) if cwd else None,
            env=resolved_env,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            start_new_session=True,
        )
    except OSError as exc:
        msg = f"{argv[0]}: {exc.strerror or exc}"
        if stream_to is not None:
            stream_to.write((msg + "\n").encode("utf-8", "replace"))
            stream_to.flush()
        log_text = msg + "\n"
        with contextlib.suppress(OSError):
            _write_log_file(log_path, log_text)
        return {
            "status": "spawn_error",
            "exitCode": SPAWN_ERROR_EXIT_CODE,
            "durationMs": int((time.monotonic() - started) * 1000),
            "stalled": False,
            "timedOut": False,
            "error": msg,
            "lines": [msg],
            "logText": log_text,
        }

    lines: deque[str] = deque(maxlen=max_lines)
    chunks: deque[str] = deque()
    total_bytes = 0
    pending = bytearray()
    last_activity = started
    last_heartbeat = _heartbeat_signature(heartbeat_path)
    next_heartbeat_at = started + _POLL_SLICE_SECONDS

    stdout_pipe = process.stdout
    assert stdout_pipe is not None
    stdout_fd = stdout_pipe.fileno()
    os.set_blocking(stdout_fd, False)
    selector = selectors.DefaultSelector()
    selector.register(stdout_fd, selectors.EVENT_READ)

    def consume_bytes(data: bytes) -> None:
        nonlocal total_bytes
        if not data:
            return
        if stream_to is not None:
            stream_to.write(data)
            stream_to.flush()
        pending.extend(data)
        while True:
            idx = pending.find(b"\n")
            if idx < 0:
                break
            raw_line = bytes(pending[: idx + 1]).decode("utf-8", "replace")
            del pending[: idx + 1]
            total_bytes = _append_cleaned_line(raw_line, lines, chunks, total_bytes, max_log_bytes)

    def flush_pending() -> None:
        nonlocal total_bytes
        if pending:
            raw_line = bytes(pending).decode("utf-8", "replace")
            pending.clear()
            total_bytes = _append_cleaned_line(raw_line, lines, chunks, total_bytes, max_log_bytes)

    status = "failed"
    exit_code = 1
    error_msg: str | None = None
    stalled = False
    timed_out = False
    silent_seconds: float | None = None
    tree: list[dict] = []

    try:
        eof = False
        while not eof:
            if cancel_event is not None and cancel_event.is_set():
                terminate_process_tree(process, grace_seconds=grace_seconds)
                consume_bytes(_drain_nonblocking(stdout_fd))
                flush_pending()
                status = "cancelled"
                exit_code = CANCELLED_EXIT_CODE
                error_msg = "Cancelled before completion"
                break

            now = time.monotonic()
            if heartbeat_path and now >= next_heartbeat_at:
                next_heartbeat_at = now + _POLL_SLICE_SECONDS
                sig = _heartbeat_signature(heartbeat_path)
                if sig != last_heartbeat:
                    last_heartbeat = sig
                    if sig is not None:
                        last_activity = now

            if stall_timeout > 0 and (now - last_activity) >= stall_timeout:
                silent = now - last_activity
                tree = snapshot_process_tree(process.pid)
                terminate_process_tree(process, grace_seconds=grace_seconds)
                consume_bytes(_drain_nonblocking(stdout_fd))
                flush_pending()
                status = "stalled"
                stalled = True
                exit_code = STALL_EXIT_CODE
                silent_seconds = round(silent, 2)
                error_msg = _diagnostic_error(f"Stalled after {silent:.1f}s with no output", tree)
                break

            if wall_timeout > 0 and (now - started) >= wall_timeout:
                elapsed = now - started
                tree = snapshot_process_tree(process.pid)
                terminate_process_tree(process, grace_seconds=grace_seconds)
                consume_bytes(_drain_nonblocking(stdout_fd))
                flush_pending()
                status = "timed_out"
                timed_out = True
                exit_code = STALL_EXIT_CODE
                error_msg = _diagnostic_error(f"Timed out after {elapsed:.1f}s", tree)
                break

            wait_slice = _POLL_SLICE_SECONDS
            if stall_timeout > 0:
                wait_slice = min(wait_slice, max(0.01, stall_timeout - (now - last_activity)))
            if wall_timeout > 0:
                wait_slice = min(wait_slice, max(0.01, wall_timeout - (now - started)))

            events = selector.select(timeout=wait_slice)
            if not events:
                if process.poll() is not None:
                    # Drain once after exit in case stdout closed slightly after wait status.
                    trailing = _drain_nonblocking(stdout_fd, max_seconds=0.05)
                    if trailing:
                        last_activity = time.monotonic()
                        consume_bytes(trailing)
                    flush_pending()
                    exit_code = process.wait()
                    status = "passed" if exit_code == 0 else "failed"
                    eof = True
                continue

            for _key, _mask in events:
                while True:
                    try:
                        chunk = os.read(stdout_fd, 65536)
                    except BlockingIOError:
                        break
                    except OSError:
                        chunk = b""
                    if not chunk:
                        flush_pending()
                        exit_code = process.wait()
                        status = "passed" if exit_code == 0 else "failed"
                        eof = True
                        break
                    last_activity = time.monotonic()
                    consume_bytes(chunk)
    except BaseException:
        terminate_process_tree(process, grace_seconds=grace_seconds)
        raise
    finally:
        with contextlib.suppress(Exception):
            selector.close()
        with contextlib.suppress(OSError):
            stdout_pipe.close()

    log_text = "".join(chunks)
    if tree and error_msg:
        diag_lines = [f"[orc-watchdog] {error_msg}"]
        for row in tree:
            diag_lines.append(
                f"  pid={row['pid']} ppid={row['ppid']} pgid={row['pgid']} "
                f"stat={row['stat']} cpu={row['cpu']}% etime={row['elapsed']} cmd={row['command']}"
            )
        diag_block = "\n".join(diag_lines) + "\n"
        if log_text and not log_text.endswith("\n"):
            log_text += "\n"
        log_text += diag_block

    with contextlib.suppress(OSError):
        _write_log_file(log_path, log_text)

    result = {
        "status": status,
        "exitCode": exit_code,
        "durationMs": int((time.monotonic() - started) * 1000),
        "stalled": stalled,
        "timedOut": timed_out,
        "lines": list(lines),
        "logText": log_text,
    }
    if error_msg is not None:
        result["error"] = error_msg
    if silent_seconds is not None:
        result["silentSeconds"] = silent_seconds
    if tree:
        result["processTree"] = tree
    return result


def normalize_tasks(
    raw_tasks: object,
    *,
    default_cwd: str | None = None,
    default_stall_timeout: float = DEFAULT_STALL_TIMEOUT,
    default_wall_timeout: float = DEFAULT_WALL_TIMEOUT,
) -> list[dict]:
    """Validate and normalize raw task dicts into canonical batch task records."""
    if not isinstance(raw_tasks, list) or not raw_tasks:
        raise BatchError("Batch tasks must be a non-empty list")
    _validate_non_negative_number(default_stall_timeout, "stallTimeout")
    _validate_non_negative_number(default_wall_timeout, "timeout")

    normalized: list[dict] = []
    seen_ids: set[str] = set()
    for index, raw in enumerate(raw_tasks, start=1):
        if not isinstance(raw, dict):
            raise BatchError(f"Task #{index} must be an object")
        task_id = _validate_task_id(raw.get("id"))
        if task_id in seen_ids:
            raise BatchError(f"Duplicate task id: {task_id!r}")
        seen_ids.add(task_id)

        has_cmd = "cmd" in raw and raw["cmd"] is not None
        has_argv = "argv" in raw and raw["argv"] is not None
        if has_cmd == has_argv:
            raise BatchError(f"Task {task_id!r} must specify exactly one of 'cmd' or 'argv'")
        if has_cmd:
            cmd = raw["cmd"]
            if not isinstance(cmd, str) or not cmd.strip():
                raise BatchError(f"Task {task_id!r} 'cmd' must be a non-empty string")
            shell = True
            command: str | list[str] = cmd
        else:
            argv = raw["argv"]
            if not isinstance(argv, list) or not argv or not all(isinstance(arg, str) and arg for arg in argv):
                raise BatchError(f"Task {task_id!r} 'argv' must be a non-empty list of strings")
            shell = False
            command = list(argv)

        depends_on = raw.get("dependsOn") or []
        if not isinstance(depends_on, list) or not all(isinstance(dep, str) for dep in depends_on):
            raise BatchError(f"Task {task_id!r} 'dependsOn' must be a list of task IDs")
        if task_id in depends_on:
            raise BatchError(f"Task {task_id!r} cannot depend on itself")

        task_cwd = raw.get("cwd") if raw.get("cwd") is not None else default_cwd
        if task_cwd is not None and not isinstance(task_cwd, str):
            raise BatchError(f"Task {task_id!r} 'cwd' must be a string")

        task_env = raw.get("env")
        if task_env is not None:
            if not isinstance(task_env, dict) or not all(
                isinstance(k, str) and isinstance(v, str) for k, v in task_env.items()
            ):
                raise BatchError(f"Task {task_id!r} 'env' must be a string-to-string object")

        stall = (
            _validate_non_negative_number(raw["stallTimeout"], f"task {task_id!r} stallTimeout")
            if raw.get("stallTimeout") is not None
            else float(default_stall_timeout)
        )
        wall = (
            _validate_non_negative_number(raw["timeout"], f"task {task_id!r} timeout")
            if raw.get("timeout") is not None
            else float(default_wall_timeout)
        )
        heartbeat = raw.get("heartbeatPath")
        if heartbeat is not None and not isinstance(heartbeat, str):
            raise BatchError(f"Task {task_id!r} 'heartbeatPath' must be a string")

        normalized.append({
            "id": task_id,
            "shell": shell,
            "command": command,
            "cwd": task_cwd,
            "env": dict(task_env) if task_env else None,
            "dependsOn": list(dict.fromkeys(depends_on)),
            "stallTimeout": stall,
            "timeout": wall,
            "heartbeatPath": heartbeat or None,
        })

    validate_dag(normalized)
    return normalized


def validate_dag(tasks: list[dict]) -> None:
    """Verify dependencies exist and contain no cycles (Kahn's algorithm)."""
    by_id = {task["id"]: task for task in tasks}
    in_degree: dict[str, int] = {}
    dependents: dict[str, list[str]] = {task["id"]: [] for task in tasks}

    for task in tasks:
        tid = task["id"]
        deps = task["dependsOn"]
        for dep in deps:
            if dep not in by_id:
                raise BatchError(f"Task {tid!r} depends on unknown task {dep!r}")
            dependents[dep].append(tid)
        in_degree[tid] = len(deps)

    ready = deque(tid for tid, deg in in_degree.items() if deg == 0)
    visited = 0
    while ready:
        current = ready.popleft()
        visited += 1
        for nxt in dependents[current]:
            in_degree[nxt] -= 1
            if in_degree[nxt] == 0:
                ready.append(nxt)

    if visited != len(tasks):
        cyclic = [tid for tid, deg in in_degree.items() if deg > 0]
        raise BatchError(f"Dependency cycle detected involving tasks: {', '.join(cyclic)}")


def default_jobs(task_count: int, requested: int | None = None, env: dict[str, str] | None = None) -> int:
    """Resolve worker concurrency, respecting ORC_LOW_POWER=1 unless overridden."""
    count = max(1, task_count)
    if requested is not None:
        if isinstance(requested, bool) or not isinstance(requested, int) or requested < 1:
            raise BatchError(f"jobs must be a positive integer, got {requested!r}")
        return min(requested, count)
    source = os.environ if env is None else env
    cap = LOW_POWER_JOBS if source.get("ORC_LOW_POWER") == "1" else min(4, os.cpu_count() or 2)
    return max(1, min(cap, count))


def format_tail(lines: list[str], *, max_lines: int, max_bytes: int) -> str:
    """Return the last ``max_lines`` lines trimmed from the front to fit ``max_bytes``."""
    if max_lines <= 0 or max_bytes <= 0 or not lines:
        return ""
    selected = lines[-max_lines:]
    text = "\n".join(selected)
    encoded = text.encode("utf-8", "replace")
    if len(encoded) <= max_bytes:
        return text
    trimmed = encoded[-max_bytes:].decode("utf-8", "ignore")
    if "\n" in trimmed:
        trimmed = trimmed.split("\n", 1)[1]
    return trimmed


def _task_result_record(
    task: dict,
    outcome: dict,
    *,
    tail_lines: int,
    tail_bytes: int,
    pass_tail_lines: int,
    pass_tail_bytes: int,
    quiet_pass: bool,
    log_path: str | None = None,
) -> dict:
    status = outcome["status"]
    if status == "passed":
        tail = "" if quiet_pass else format_tail(
            outcome.get("lines", []), max_lines=pass_tail_lines, max_bytes=pass_tail_bytes
        )
    else:
        tail = format_tail(outcome.get("lines", []), max_lines=tail_lines, max_bytes=tail_bytes)

    record = {
        "id": task["id"],
        "status": status,
        "exitCode": outcome.get("exitCode"),
        "durationMs": outcome.get("durationMs", 0),
        "stalled": bool(outcome.get("stalled", False)),
        "timedOut": bool(outcome.get("timedOut", False)),
        "tail": tail,
    }
    if outcome.get("error"):
        record["error"] = outcome["error"]
    if outcome.get("silentSeconds") is not None:
        record["silentSeconds"] = outcome["silentSeconds"]
    if outcome.get("processTree"):
        record["processTree"] = outcome["processTree"]
    if log_path:
        record["logPath"] = log_path
    return record


def run_batch(
    tasks: list[dict],
    *,
    jobs: int | None = None,
    cwd: str | None = None,
    env: dict[str, str] | None = None,
    stall_timeout: float = DEFAULT_STALL_TIMEOUT,
    wall_timeout: float = DEFAULT_WALL_TIMEOUT,
    fail_fast: bool = False,
    log_dir: str | None = None,
    tail_lines: int = DEFAULT_TAIL_LINES,
    tail_bytes: int = DEFAULT_TAIL_BYTES,
    pass_tail_lines: int = DEFAULT_PASS_TAIL_LINES,
    pass_tail_bytes: int = DEFAULT_PASS_TAIL_BYTES,
    quiet_pass: bool = False,
    grace_seconds: float = DEFAULT_GRACE_SECONDS,
    cancel_event: threading.Event | None = None,
) -> dict:
    """Execute normalized DAG tasks concurrently without polling turns."""
    started = time.monotonic()
    normalized = normalize_tasks(
        tasks,
        default_cwd=cwd,
        default_stall_timeout=stall_timeout,
        default_wall_timeout=wall_timeout,
    )
    resolved_jobs = default_jobs(len(normalized), jobs, env)
    base_env = dict(os.environ if env is None else env)
    resolved_log_dir = Path(log_dir) if log_dir else None
    if resolved_log_dir is not None:
        resolved_log_dir.mkdir(parents=True, exist_ok=True)

    internal_cancel = threading.Event()

    def is_cancelled() -> bool:
        return internal_cancel.is_set() or (cancel_event is not None and cancel_event.is_set())

    class _CancelRelay(threading.Event):
        def is_set(self) -> bool:
            return is_cancelled()

    relay_cancel = _CancelRelay()

    by_id = {task["id"]: task for task in normalized}
    dependents: dict[str, list[str]] = {task["id"]: [] for task in normalized}
    remaining_deps: dict[str, int] = {}
    for task in normalized:
        for dep in task["dependsOn"]:
            dependents[dep].append(task["id"])
        remaining_deps[task["id"]] = len(task["dependsOn"])

    results: dict[str, dict] = {}
    in_flight: dict = {}

    def mark_skipped(tid: str, reason: str) -> None:
        results[tid] = {
            "id": tid,
            "status": "skipped",
            "exitCode": None,
            "durationMs": 0,
            "stalled": False,
            "timedOut": False,
            "tail": "",
            "error": reason,
        }

    def cascade_skip(failed_id: str, failed_status: str) -> None:
        queue = deque(dependents[failed_id])
        while queue:
            dep_id = queue.popleft()
            if dep_id in results or dep_id in in_flight.values():
                continue
            mark_skipped(dep_id, f"Skipped because dependency '{failed_id}' {failed_status}")
            queue.extend(dependents[dep_id])

    def run_one(task: dict) -> dict:
        task_env = {**base_env, **task["env"]} if task.get("env") else base_env
        task_log_path = str(resolved_log_dir / f"{task['id']}.log") if resolved_log_dir is not None else None
        outcome = run_watched(
            task["command"],
            cwd=task["cwd"],
            env=task_env,
            shell=task["shell"],
            stall_timeout=task["stallTimeout"],
            wall_timeout=task["timeout"],
            heartbeat_path=task["heartbeatPath"],
            grace_seconds=grace_seconds,
            log_path=task_log_path,
            cancel_event=relay_cancel,
        )
        return _task_result_record(
            task,
            outcome,
            tail_lines=tail_lines,
            tail_bytes=tail_bytes,
            pass_tail_lines=pass_tail_lines,
            pass_tail_bytes=pass_tail_bytes,
            quiet_pass=quiet_pass,
            log_path=task_log_path,
        )

    ready = deque(task["id"] for task in normalized if remaining_deps[task["id"]] == 0)

    with ThreadPoolExecutor(max_workers=resolved_jobs) as pool:
        def fill_pool() -> None:
            while ready and len(in_flight) < resolved_jobs:
                tid = ready.popleft()
                if tid in results:
                    continue
                if is_cancelled():
                    mark_skipped(tid, "Skipped due to batch cancellation")
                    continue
                future = pool.submit(run_one, by_id[tid])
                in_flight[future] = tid

        fill_pool()
        while in_flight:
            done, _ = wait(in_flight.keys(), return_when=FIRST_COMPLETED)
            for future in done:
                tid = in_flight.pop(future)
                record = future.result()
                results[tid] = record
                status = record["status"]
                if status == "passed":
                    for nxt in dependents[tid]:
                        if nxt in results:
                            continue
                        remaining_deps[nxt] -= 1
                        if remaining_deps[nxt] == 0:
                            ready.append(nxt)
                else:
                    if fail_fast:
                        internal_cancel.set()
                    cascade_skip(tid, status)
            fill_pool()

    for task in normalized:
        if task["id"] not in results:
            mark_skipped(task["id"], "Skipped because an upstream dependency did not pass")

    ordered_results = [results[task["id"]] for task in normalized]
    summary = {
        "total": len(ordered_results),
        "passed": sum(1 for item in ordered_results if item["status"] == "passed"),
        "failed": sum(1 for item in ordered_results if item["status"] in ("failed", "spawn_error")),
        "stalled": sum(1 for item in ordered_results if item["status"] == "stalled"),
        "timedOut": sum(1 for item in ordered_results if item["status"] == "timed_out"),
        "skipped": sum(1 for item in ordered_results if item["status"] == "skipped"),
        "cancelled": sum(1 for item in ordered_results if item["status"] == "cancelled"),
    }
    return {
        "schemaVersion": SCHEMA_VERSION,
        "ok": summary["passed"] == summary["total"],
        "summary": summary,
        "durationMs": int((time.monotonic() - started) * 1000),
        "jobs": resolved_jobs,
        "tasks": ordered_results,
    }


def exit_code_for_report(report: dict, *, interrupted: bool = False) -> int:
    """Compute the process exit code matching a batch execution report."""
    if report.get("ok"):
        return 0
    summary = report.get("summary") or {}
    if interrupted or summary.get("cancelled", 0) > 0:
        return CANCELLED_EXIT_CODE
    if summary.get("stalled", 0) > 0 or summary.get("timedOut", 0) > 0:
        return STALL_EXIT_CODE
    return 1


def load_manifest(source: str, stdin=None) -> tuple[list[dict], dict]:
    """Load a batch JSON manifest from a file path or '-' (stdin)."""
    try:
        if source == "-":
            raw_text = (sys.stdin if stdin is None else stdin).read()
        else:
            raw_text = Path(source).read_text(encoding="utf-8")
    except OSError as exc:
        raise BatchError(f"Could not read manifest {source!r}: {exc}") from exc

    try:
        data = json.loads(raw_text)
    except ValueError as exc:
        raise BatchError(f"Invalid manifest JSON: {exc}") from exc

    if isinstance(data, list):
        return data, {}
    if isinstance(data, dict):
        tasks = data.get("tasks")
        if not isinstance(tasks, list):
            raise BatchError("Manifest object must contain a 'tasks' array")
        options = {key: data[key] for key in ("jobs", "cwd", "stallTimeout", "timeout", "failFast", "logDir") if key in data}
        return tasks, options
    raise BatchError("Manifest must be a JSON object with 'tasks' or a JSON array of tasks")
