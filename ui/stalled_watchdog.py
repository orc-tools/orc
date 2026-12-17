"""Watchdog for stalled active builds and Persistent headless runs."""
from __future__ import annotations

import contextlib
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import tempfile
import time

import delegation_policy
import headless_session
import run_diff
import run_lifecycle
import run_rescue
import run_tasks
import run_wait
import turn_nudges

STATE_FILE = "watchdog.json"
AUTO_RECOVERY_GRACE_SECONDS = 12.0
NON_BUILD_ROUTES = frozenset({
    "planning-session",
    "local-review",
    "evals",
    "meeting-prep",
    "qa",
    "orchestration-worker",
})

CORRUPTED_SESSION_RE = re.compile(
    r"orphan(?:ed)?\s+(?:custom\s+)?tool\s+call\s+output"
    r"|no\s+tool\s+call\s+found\s+for\s+(?:function|custom|tool)\s+call\s+output"
    r"|unexpected\s+`?tool_use_id`?"
    r"|`?tool_use`?\s+ids?\s+were\s+found\s+without\s+`?tool_result`?"
    r"|tool_result.*without.*tool_use"
    r"|corrupt(?:ed)?\s+(?:session|thread|rollout)",
    re.I | re.S,
)
QUOTA_ERROR_RE = re.compile(
    r"\b(?:quota|rate[-_ ]limit(?:ed|_error)?|usage\s+limit"
    r"|(?:daily|weekly|monthly|session)\s+limit|hit\s+your\s+(?:[\w-]+\s+)?limit"
    r"|resets?\s+(?:in|at|after)\b)|·\s*resets?\b",
    re.I,
)
AUTH_ERROR_RE = re.compile(
    r"\b(?:unauthorized|invalid[_\s]+api[_\s]+key|authentication"
    r"|not\s+logged\s+in|login\s+required|sign\s+in|billing"
    r"|credit\s+balance|insufficient_quota)\b|\b(?:401|403)\b",
    re.I,
)
TRANSIENT_ERROR_RE = re.compile(
    r"\b(?:stream\s+(?:was\s+)?(?:interrupted|disconnected|closed|lost|reset|ended\s+(?:unexpectedly|prematurely))"
    r"|connection\s+(?:was\s+)?(?:interrupted|lost|reset|dropped|timed\s*out)"
    r"|econnreset|etimedout|broken\s+pipe|bad\s+gateway"
    r"|service\s+unavailable|overloaded|internal\s+server\s+error)\b"
    r"|\b(?:502|503|504)\b",
    re.I,
)


def classify_error(text: str | None) -> str:
    """Classify a failed turn's error message for safe recovery decisions."""
    raw = str(text or "").strip()
    if not raw:
        return "other"
    if CORRUPTED_SESSION_RE.search(raw):
        return "corrupted_session"
    if QUOTA_ERROR_RE.search(raw):
        return "quota"
    if AUTH_ERROR_RE.search(raw):
        return "auth"
    if TRANSIENT_ERROR_RE.search(raw):
        return "transient"
    return "other"


def _state_path(run_dir) -> Path:
    return Path(run_dir) / headless_session.STATE_DIR / STATE_FILE


def read_state(run_dir) -> dict:
    """Read durable watchdog state from ``.headless/watchdog.json``."""
    try:
        data = json.loads(_state_path(run_dir).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def record_auto_attempt(
    run_dir,
    *,
    user_turn: int | None,
    turn: int | None,
    kind: str,
    action: str,
    error: str | None = None,
) -> dict:
    """Persist one-shot auto-recovery attempt metadata atomically."""
    path = _state_path(run_dir)
    path.parent.mkdir(parents=True, mode=0o700, exist_ok=True)
    current = read_state(run_dir)
    prev = current.get("autoAttempts") if isinstance(current.get("autoAttempts"), dict) else {}
    count = (prev.get("count") or 0) + 1 if prev.get("userTurn") == user_turn else 1
    record = {
        "schemaVersion": 1,
        "autoAttempts": {
            "userTurn": user_turn,
            "count": count,
            "lastTurn": turn,
            "lastKind": kind,
            "lastAction": action,
            "at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
            "error": str(error)[:300] if error else None,
        },
    }
    fd, tmp_path = tempfile.mkstemp(dir=path.parent, prefix=".watchdog-")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump(record, handle)
            handle.write("\n")
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp_path, path)
    except OSError:
        with contextlib.suppress(OSError):
            os.unlink(tmp_path)
        raise
    return record


def has_auto_attempted(run_dir, *, user_turn: int | None, kind: str) -> tuple[bool, str | None]:
    """Return ``(attempted, error)`` for this ``user_turn`` cycle."""
    state = read_state(run_dir)
    attempts = state.get("autoAttempts")
    if (
        isinstance(attempts, dict)
        and attempts.get("userTurn") == user_turn
        and isinstance(attempts.get("count"), int)
        and attempts["count"] >= 1
    ):
        err = attempts.get("error")
        return True, (str(err) if isinstance(err, str) and err else None)
    if kind == "idle_mid_work" and (Path(run_dir) / turn_nudges.SHIP_NUDGE_FILE).exists():
        return True, None
    return False, None


def dirty_worktree_info(meta: dict, *, max_age: float = 10.0) -> tuple[bool, int]:
    """Return ``(dirty, dirty_path_count)`` for ``meta``'s checkout if available."""
    if not isinstance(meta, dict) or not meta.get("branch"):
        return False, 0
    try:
        probe = run_diff._probe_live_checkout(meta, max_age=max_age)
    except Exception:
        return False, 0
    if probe is None or probe.clean:
        return False, 0
    return True, len(probe.dirty_paths)


def _read_queue(run_dir) -> dict:
    path = Path(run_dir) / "follow-ups.json"
    if not path.is_file():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def _minimal_shell_candidate(run_dir, meta: dict) -> bool:
    if meta.get("route") not in (None, "minimal-shell") or meta.get("outcome"):
        return False
    plan_path = Path(run_dir) / "plan.mdx"
    try:
        return not plan_path.is_file() or plan_path.stat().st_size == 0
    except OSError:
        return True


def _parse_iso_epoch(value) -> float | None:
    if not isinstance(value, str) or not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.timestamp()


def _edit_phrase(dirty_files: int) -> str:
    return f"{dirty_files} uncommitted edit" if dirty_files == 1 else f"{dirty_files} uncommitted edits"


def _with_dirty_note(base: str, branch: str | None, dirty: bool, dirty_files: int) -> str:
    if dirty and branch:
        return f"{base} Branch {branch} still has {_edit_phrase(dirty_files)} and no Ship gate open."
    if branch:
        return f"{base} Branch {branch} has no Ship gate open yet."
    return base


def detect(
    run_dir,
    meta: dict,
    *,
    turn: dict | None = None,
    queue: dict | None = None,
    pending_tasks: int = 0,
    probe_dirty: bool = True,
    dirty_max_age: float = 10.0,
    now: float | None = None,
    grace_seconds: float = AUTO_RECOVERY_GRACE_SECONDS,
    preview: bool = False,
) -> dict | None:
    """Inspect a headless run and return stalled-run metadata, or None."""
    if not isinstance(meta, dict) or not headless_session.is_headless(meta):
        return None
    if meta.get("status") != "running" or meta.get("outcome"):
        return None
    if meta.get("route") in NON_BUILD_ROUTES:
        return None
    if meta.get("phase") in run_lifecycle.SHIP_GATE_PHASES:
        return None
    if (
        meta.get("pendingQuestion")
        or meta.get("waitingOnYou")
        or meta.get("secretRequests")
        or meta.get("mergeQueued")
    ):
        return None
    if (
        meta.get("runPause")
        or (meta.get("focusQueue") or {}).get("paused")
        or meta.get("orchestrationQueueHeld")
    ):
        return None
    if run_wait.active(meta) is not None or (meta.get("startAfter") or {}).get("waiting") is True:
        return None
    if (meta.get("sessionRescue") or {}).get("state") in ("stopping", "preparing"):
        return None
    if pending_tasks > 0:
        return None
    if run_rescue.unstarted_stub(meta):
        return None

    queue_data = _read_queue(run_dir) if queue is None else queue
    if isinstance(queue_data, dict) and (
        queue_data.get("held")
        or queue_data.get("runPause")
        or queue_data.get("focusPaused")
        or bool(queue_data.get("items"))
    ):
        return None

    turn_data = headless_session.turn_state(str(run_dir)) if turn is None else turn
    if not isinstance(turn_data, dict) or turn_data.get("state") != "idle":
        return None

    persistent = delegation_policy.is_persistent_run(meta)
    raw_branch = meta.get("branch")
    branch = raw_branch.strip() if isinstance(raw_branch, str) and raw_branch.strip() else None
    active_build = bool(branch) and meta.get("phase") not in run_lifecycle.SHIP_GATE_PHASES
    dirty, dirty_files = (
        dirty_worktree_info(meta, max_age=dirty_max_age)
        if (probe_dirty and branch)
        else (False, 0)
    )

    outcome = turn_data.get("outcome")
    turn_num = turn_data.get("turn")
    raw_user_turn = turn_data.get("userTurn")
    user_turn = (
        raw_user_turn
        if isinstance(raw_user_turn, int) and not isinstance(raw_user_turn, bool)
        else turn_num
    )

    err = ""
    if outcome == "failed":
        err = str(turn_data.get("error") or turn_data.get("cause") or "").strip()
        err_class = classify_error(err)
        if err_class == "corrupted_session":
            kind = "corrupted_session"
            action = "fresh_session"
            auto_safe = True
            action_label = "Unstick session"
            summary = (
                "Session history broke mid-work (orphaned tool call). "
                "Start a fresh session with your branch and context."
            )
        elif err_class == "transient":
            kind = "silent_exit"
            action = "continue"
            auto_safe = True
            action_label = "Continue"
            summary = _with_dirty_note(
                "Turn dropped mid-work after a connection error.",
                branch,
                dirty,
                dirty_files,
            )
        elif active_build or persistent:
            kind = "turn_failed"
            action = "continue"
            auto_safe = False
            action_label = "Continue"
            summary = _with_dirty_note("Last turn failed mid-work.", branch, dirty, dirty_files)
        else:
            return None
    elif outcome == "unknown":
        kind = "silent_exit"
        action = "continue"
        auto_safe = True
        action_label = "Continue"
        summary = _with_dirty_note("Turn exited silently without finishing.", branch, dirty, dirty_files)
    elif outcome == "interrupted":
        if not (active_build or persistent):
            return None
        kind = "interrupted_mid_work"
        action = "continue"
        auto_safe = False
        action_label = "Continue"
        if dirty and branch:
            summary = (
                f"Turn stopped mid-work with {_edit_phrase(dirty_files)} on {branch} "
                "and no Ship gate open."
            )
        elif branch:
            summary = f"Turn stopped on {branch} before opening Ship."
        else:
            summary = "Persistent run interrupted mid-work."
    elif outcome == "completed":
        if not (active_build or persistent):
            return None
        if not branch and persistent:
            asked = (
                not (Path(run_dir) / turn_nudges.QUESTION_NUDGE_FILE).exists()
                and turn_nudges.asks_question(turn_nudges.last_turn_assistant_text(run_dir, meta))
            )
            if asked:
                return None
        if active_build and not (
            dirty or persistent or (meta.get("lifecycleVersion") == 4 and _minimal_shell_candidate(run_dir, meta))
        ):
            return None
        kind = "idle_mid_work"
        action = "continue"
        auto_safe = True
        action_label = "Continue"
        if dirty and branch:
            summary = (
                f"Stopped mid-work with {_edit_phrase(dirty_files)} on {branch} "
                "and no Ship gate open."
            )
        elif branch:
            summary = f"Stopped on {branch} before opening Ship."
        else:
            summary = "Persistent run stopped early without finishing."
    else:
        return None

    auto_attempted, auto_error = has_auto_attempted(run_dir, user_turn=user_turn, kind=kind)
    recovering = False
    if auto_safe and not auto_attempted and not preview and grace_seconds > 0:
        idle_ts = _parse_iso_epoch(turn_data.get("idleAt"))
        now_ts = time.time() if now is None else now
        if idle_ts is not None and now_ts - idle_ts < grace_seconds:
            recovering = True

    result = {
        "kind": kind,
        "action": action,
        "autoSafe": auto_safe,
        "autoAttempted": auto_attempted,
        "recovering": recovering,
        "turn": turn_num,
        "userTurn": user_turn,
        "dirty": dirty,
        "dirtyFiles": dirty_files,
        "branch": branch,
        "persistent": persistent,
        "summary": summary,
        "actionLabel": action_label,
    }
    if err:
        result["detail"] = err[:300]
    if auto_error:
        result["autoError"] = auto_error[:300]
    return result


def continuation_prompt(run_id: str, meta: dict, stalled: dict | None, *, automatic: bool) -> str:
    """Build the continuation prompt sent to resume a stalled run."""
    stalled = stalled or {}
    kind = stalled.get("kind") or "idle_mid_work"
    branch = stalled.get("branch") or meta.get("branch")
    dirty = bool(stalled.get("dirty"))
    dirty_files = int(stalled.get("dirtyFiles") or 0)

    if kind == "silent_exit":
        reason = "the previous turn exited silently without completing"
    elif kind == "interrupted_mid_work":
        reason = "the previous turn was interrupted mid-work"
    elif kind == "turn_failed":
        reason = "the previous turn failed mid-work"
    else:
        reason = "it stopped before finishing and opening the Ship gate"

    prefix = (
        f"[Orc watchdog] Run `{run_id}` stalled because {reason}."
        if automatic
        else f"Continue run `{run_id}` from where it stopped ({reason})."
    )
    parts = [prefix]
    if branch and dirty:
        parts.append(
            f"Branch `{branch}` currently has {_edit_phrase(dirty_files)} uncommitted in the worktree."
        )
    elif branch:
        parts.append(f"Branch `{branch}` is still active without a Ship gate open.")

    parts.append(
        "Inspect `git status` and recent progress, do not repeat already-completed external actions, "
        "finish any remaining implementation and targeted verification, and open the Ship gate "
        "(`orc-delivery-authority review`, or `orc-delivery-authority ship` only when an advance Ship "
        "choice is recorded) — or call `orc-escalate` if you need a decision from the user. "
        "This nudge grants no delivery consent."
    )
    return " ".join(parts)


def fresh_session_notes(meta: dict, stalled: dict | None) -> dict:
    """Build structured rescue handoff notes for a corrupted session."""
    stalled = stalled or {}
    detail = stalled.get("detail") or "Session history became inconsistent (orphaned tool call output)."
    branch = stalled.get("branch") or meta.get("branch")
    dirty = bool(stalled.get("dirty"))
    dirty_files = int(stalled.get("dirtyFiles") or 0)

    if branch and dirty:
        next_step = (
            f"Inspect `git status` on `{branch}` ({_edit_phrase(dirty_files)} uncommitted), "
            "reconcile interrupted actions, finish remaining edits and targeted checks, and open Ship."
        )
    elif branch:
        next_step = (
            f"Inspect `{branch}` and saved artifacts, finish remaining work and targeted checks, "
            "and open Ship."
        )
    else:
        next_step = (
            "Inspect saved artifacts and recent chat, reconcile interrupted actions, "
            "and finish the run."
        )
    return {
        "failedHypotheses": f"Previous provider session failed with: {detail}",
        "nextStep": next_step,
    }


def evaluate_auto_recovery(run_dir, meta: dict, *, config_dir=None, queue: dict | None = None) -> dict | None:
    """Decide whether Orc should safely auto-recover a stalled run once."""
    run_id = (meta or {}).get("runId") or Path(run_dir).name
    pending = 0
    if config_dir is not None:
        try:
            pending = run_tasks.pending_count(config_dir, run_id)
        except Exception:
            pending = 0
    stalled = detect(
        run_dir,
        meta,
        queue=queue,
        pending_tasks=pending,
        dirty_max_age=0.0,
        grace_seconds=0.0,
        preview=False,
    )
    if not stalled or not stalled.get("autoSafe") or stalled.get("autoAttempted"):
        return None
    if stalled.get("action") == "fresh_session":
        return {
            "action": "fresh_session",
            "stalled": stalled,
            "recoveryNotes": fresh_session_notes(meta, stalled),
        }
    return {
        "action": "nudge",
        "stalled": stalled,
        "prompt": continuation_prompt(run_id, meta, stalled, automatic=True),
    }
