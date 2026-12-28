"""Automated compaction and visual-loop handoffs for persistent runs.

Stdlib-only module shared by serve, session_commands, harness_context, and
bin/orc-handoff.
"""
from __future__ import annotations

from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import time
import uuid

import delegation_policy
import harness_accounts
import headless_session
import persistent_mode
import run_chat
import run_checks
import run_lifecycle
import session_identity
from keychain_secrets import _write_json

SCHEMA_VERSION = 1
HANDOFFS_DIR = "handoffs"
MAX_WORKING_MEMORY_BYTES = 64 * 1024
MAX_HANDOFF_MD_CHARS = 10_000
MAX_PROMPT_EXCERPT = 1500
MAX_DECISIONS_EXCERPT = 1500

_VISUAL_TWEAK_RE = re.compile(
    r"(?:orc-shot|orc-webkit|rapids\s+visual|visual-sheet|contact-sheet|screenshot|"
    r"postcard|ffmpeg|\bPIL\b|Image\.open|\bcrop\b|\.(?:png|jpe?g|webp|gif)\b)",
    re.I,
)
_COMMIT_RE = re.compile(r"\bgit\s+commit\b", re.I)
_TEST_RUN_RE = re.compile(
    r"(?:bin/test|\bpytest\b|\bunittest\b|\bdotnet\s+test\b|\borc-check\s+run\b|"
    r"\bcargo\s+test\b|\bnpm\s+test\b|\bplaywright\b)",
    re.I,
)


class HandoffError(RuntimeError):
    """Raised when a compaction handoff cannot be created or validated."""


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def _parse_ts(value: object) -> float | None:
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        parsed = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.timestamp()


def _item_text(item: dict) -> str:
    parts = [
        item.get("title"),
        item.get("description"),
        item.get("detail"),
        item.get("name"),
    ]
    return " ".join(str(p) for p in parts if isinstance(p, str) and p)


def _is_visual_item(item: dict) -> bool:
    if item.get("category") == "read" and item.get("name") == "images":
        return True
    return bool(_VISUAL_TWEAK_RE.search(_item_text(item)))


def count_visual_tweak_cycles(items: list[dict] | tuple[dict, ...] | None) -> dict:
    """Count trailing visual-tweak cycles after substantive core edits."""
    cycles = 0
    had_core_edit = False
    total_edits = 0
    trailing_visual = 0
    in_visual_burst = False
    pending_small_edits = 0

    for item in items or ():
        if not isinstance(item, dict):
            continue
        kind = item.get("kind")
        if kind != "tool":
            continue
        category = item.get("category")
        text = _item_text(item)
        status = item.get("status")

        if category == "command":
            if _COMMIT_RE.search(text) and status != "error":
                cycles = 0
                trailing_visual = 0
                in_visual_burst = False
                pending_small_edits = 0
                continue
            if _TEST_RUN_RE.search(text) and status != "error" and not _VISUAL_TWEAK_RE.search(text):
                cycles = 0
                trailing_visual = 0
                in_visual_burst = False
                pending_small_edits = 0
                continue

        if _is_visual_item(item):
            if had_core_edit:
                trailing_visual += 1
                if not in_visual_burst:
                    cycles += 1
                    in_visual_burst = True
                    pending_small_edits = 0
            continue

        if category == "edit":
            total_edits += 1
            if not had_core_edit:
                had_core_edit = True
                in_visual_burst = False
                pending_small_edits = 0
            elif in_visual_burst or cycles > 0:
                pending_small_edits += 1
                in_visual_burst = False
                if pending_small_edits >= 2:
                    cycles = 0
                    trailing_visual = 0
                    pending_small_edits = 0
            continue

    return {
        "cycles": cycles,
        "hadCoreEdit": had_core_edit,
        "totalEdits": total_edits,
        "trailingVisualCalls": trailing_visual,
    }


def _filter_since_last_handoff(items: list[dict] | tuple[dict, ...], last_at: str | None) -> list[dict]:
    if not last_at:
        return [item for item in items if isinstance(item, dict)]
    last_ts = _parse_ts(last_at)
    if last_ts is None:
        return [item for item in items if isinstance(item, dict)]
    out = []
    for item in items:
        if not isinstance(item, dict):
            continue
        item_ts = _parse_ts(item.get("at"))
        if item_ts is not None and item_ts <= last_ts:
            continue
        out.append(item)
    return out


def safety_block_reason(run_dir: str | os.PathLike[str], meta: dict | None) -> str | None:
    """Return a non-empty reason when rotating the run session is unsafe."""
    if not isinstance(meta, dict) or not meta:
        return "missing run metadata"
    if not delegation_policy.active(meta):
        return "run is not active"
    if not headless_session.is_headless(meta):
        return "run is not headless"
    if meta.get("route") == "orchestration-worker":
        return "orchestration workers do not rotate sessions"
    if meta.get("phase") != "build" or meta.get("status") != "running":
        return f"run is at phase={meta.get('phase')} status={meta.get('status')}"
    if meta.get("harness") not in ("codex", "claude"):
        return f"unsupported harness {meta.get('harness')!r}"
    rescue = meta.get("sessionRescue")
    if isinstance(rescue, dict) and rescue.get("state") in ("stopping", "preparing", "failed"):
        return "session rescue is in progress or failed"
    if meta.get("mergeConflict") or meta.get("mergeOperation") or meta.get("deliveryOperation"):
        return "merge or delivery operation is active"
    repo_path = meta.get("repoPath") or meta.get("mainRepoPath")
    if isinstance(repo_path, str) and repo_path:
        if os.path.exists(os.path.join(os.path.expanduser(repo_path), ".git", "index.lock")):
            return "git index.lock is present"
    return None


def evaluate(run_dir: str | os.PathLike[str], meta: dict | None, *, items=None,
             config_dir: str | None = None, now: float | None = None) -> dict:
    """Evaluate whether ``run_dir`` should rotate to a fresh epoch-0 context."""
    meta = meta if isinstance(meta, dict) else {}
    repo = meta.get("repoPath") or meta.get("mainRepoPath")
    cfg = persistent_mode.config(repo, main_repo=meta.get("mainRepoPath"), config_dir=config_dir)["compactionHandoff"]
    prev = meta.get("compactionHandoff") if isinstance(meta.get("compactionHandoff"), dict) else {}
    epoch = int(prev.get("epoch") or 0) if isinstance(prev.get("epoch"), (int, float)) else 0
    last_at = prev.get("createdAt") if isinstance(prev.get("createdAt"), str) else None

    block = safety_block_reason(run_dir, meta)
    if not block and not cfg["enabled"]:
        block = "compaction handoffs disabled by config"
    if not block and not persistent_mode.is_persistent(meta) and not cfg.get("explicit"):
        block = "run is not persistent"

    if items is None:
        try:
            timeline_data = run_chat.timeline(meta, harness_run_dir=os.fspath(run_dir))
            raw_items = timeline_data.get("items", ()) if isinstance(timeline_data, dict) else ()
        except Exception:
            raw_items = ()
    else:
        raw_items = items

    recent_items = _filter_since_last_handoff(raw_items, last_at)
    compactions = sum(1 for item in recent_items if item.get("kind") == "compaction")
    visual = count_visual_tweak_cycles(recent_items)

    if not block and epoch >= cfg["maxHandoffs"]:
        block = f"reached maxHandoffs ({cfg['maxHandoffs']})"
    if not block and last_at and cfg["cooldownSeconds"] > 0:
        last_ts = _parse_ts(last_at)
        now_ts = time.time() if now is None else now
        if last_ts is not None and (now_ts - last_ts) < cfg["cooldownSeconds"]:
            block = "in handoff cooldown window"

    reason = None
    if block is None:
        if compactions >= cfg["compactionThreshold"]:
            reason = "compaction-threshold"
        elif visual["cycles"] >= cfg["visualCycleThreshold"]:
            reason = "visual-tweak-loop"

    return {
        "eligible": block is None,
        "shouldHandoff": block is None and reason is not None,
        "reason": reason,
        "epoch": epoch,
        "compactions": compactions,
        "compactionThreshold": cfg["compactionThreshold"],
        "visualCycles": visual["cycles"],
        "visualCycleThreshold": cfg["visualCycleThreshold"],
        "maxHandoffs": cfg["maxHandoffs"],
        "blockedReason": block,
    }


def _read_bounded_file(base_dir: Path, rel_path: str) -> tuple[str, bool] | None:
    candidate = base_dir / rel_path
    try:
        if not candidate.exists() or candidate.is_symlink() or not candidate.is_file():
            return None
        resolved_base = base_dir.resolve()
        resolved_file = candidate.resolve()
        if not resolved_file.is_relative_to(resolved_base):
            return None
        size = resolved_file.stat().st_size
        if size > MAX_WORKING_MEMORY_BYTES:
            return None
        text = resolved_file.read_text(encoding="utf-8", errors="replace").strip()
    except OSError:
        return None
    if not text:
        return None
    limit = 3000
    return (text[:limit], len(text) > limit)


def collect_working_memory(run_dir: str | os.PathLike[str], repo_path: str | os.PathLike[str] | None,
                           *, paths: tuple[str, ...] | list[str] | None = None) -> list[dict]:
    """Collect validated working-memory artifacts from run dir and repo checkout."""
    found: list[dict] = []
    run_root = Path(run_dir)
    for rel in ("working-memory.json", "working-memory.md"):
        read = _read_bounded_file(run_root, rel)
        if read is not None:
            content, truncated = read
            found.append({"source": "run", "path": rel, "content": content, "truncated": truncated})

    if repo_path:
        repo_root = Path(os.path.expanduser(os.fspath(repo_path)))
        if repo_root.is_dir():
            rel_paths = paths if paths is not None else persistent_mode.DEFAULT_WORKING_MEMORY_PATHS
            for rel in rel_paths:
                if not isinstance(rel, str) or not rel or Path(rel).is_absolute() or ".." in Path(rel).parts:
                    continue
                read = _read_bounded_file(repo_root, rel)
                if read is not None:
                    content, truncated = read
                    found.append({"source": "repo", "path": rel, "content": content, "truncated": truncated})
    return found


def _git_output(repo: str, *args: str) -> str | None:
    try:
        proc = subprocess.run(
            ["git", "-C", repo, *args],
            capture_output=True,
            text=True,
            timeout=6,
            check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    if proc.returncode != 0:
        return None
    return proc.stdout.strip()


def git_snapshot(repo_path: str | os.PathLike[str] | None, base_commit: str | None = None) -> dict:
    """Capture branch, HEAD, recent commits, and dirty files for ``repo_path``."""
    if not repo_path:
        return {}
    repo = os.path.expanduser(os.fspath(repo_path))
    if not os.path.isdir(repo):
        return {}
    head = _git_output(repo, "rev-parse", "HEAD")
    if not head:
        return {}
    branch = _git_output(repo, "branch", "--show-current") or ""
    porcelain = _git_output(repo, "status", "--porcelain=v1") or ""
    dirty = [line for line in porcelain.splitlines() if line.strip()][:50]
    log_range = f"{base_commit}..HEAD" if isinstance(base_commit, str) and base_commit else "-n8"
    log_args = ("log", "--oneline", "-n", "12", log_range) if ".." in log_range else ("log", "--oneline", "-n", "8")
    commits_raw = _git_output(repo, *log_args) or ""
    commits = [line for line in commits_raw.splitlines() if line.strip()][:12]
    return {
        "repoPath": repo,
        "branch": branch,
        "head": head,
        "base": base_commit or "",
        "dirtyFiles": dirty,
        "recentCommits": commits,
    }


def _prompt_excerpt(run_root: Path) -> str:
    for rel in ("inputs/start-prompt.txt", "inputs/follow-up-brief.md"):
        read = _read_bounded_file(run_root, rel)
        if read is not None:
            return read[0][:MAX_PROMPT_EXCERPT]
    return ""


def _decisions_excerpt(run_root: Path) -> str:
    path = run_root / "decisions.jsonl"
    try:
        if path.is_symlink() or not path.is_file() or path.stat().st_size > 512 * 1024:
            return ""
        text = path.read_text(encoding="utf-8", errors="replace").strip()
    except OSError:
        return ""
    if not text:
        return ""
    return text[-MAX_DECISIONS_EXCERPT:]


def _format_handoff_markdown(run_id: str, epoch: int, reason: str, created_at: str,
                             git_info: dict, checks: list[dict], memories: list[dict],
                             prompt_text: str, decisions_text: str,
                             summary: str | None, next_steps: str | None) -> str:
    lines = [
        f"# Compaction handoff (epoch {epoch})",
        "",
        f"- **Run:** `{run_id}`",
        f"- **Reason:** `{reason}`",
        f"- **Created:** {created_at}",
        "",
        "Continue this run cleanly in a fresh epoch-0 context. Do not re-explore files or "
        "work already landed in the commits and working memory below. If acceptance criteria, "
        "numeric targets, and targeted checks already pass at HEAD, proceed straight to Ship.",
        "",
    ]
    if summary or next_steps:
        lines.extend(["## Handoff notes", ""])
        if summary:
            lines.append(f"- **Summary:** {summary.strip()}")
        if next_steps:
            lines.append(f"- **Next:** {next_steps.strip()}")
        lines.append("")

    if git_info:
        lines.extend([
            "## Git state & landed commits",
            "",
            f"- **Branch:** `{git_info.get('branch') or '(detached)'}`",
            f"- **HEAD:** `{git_info.get('head', '')}`",
        ])
        if git_info.get("base"):
            lines.append(f"- **Base:** `{git_info['base']}`")
        if git_info.get("recentCommits"):
            lines.append("- **Recent commits:**")
            lines.extend(f"  - `{row}`" for row in git_info["recentCommits"])
        if git_info.get("dirtyFiles"):
            lines.append("- **Uncommitted files:**")
            lines.extend(f"  - `{row}`" for row in git_info["dirtyFiles"])
        lines.append("")

    if memories:
        lines.extend(["## Working memory", ""])
        for entry in memories:
            lines.extend([
                f"### {entry['source']}: `{entry['path']}`",
                "",
                entry["content"],
                "",
            ])

    if checks:
        lines.extend(["## Recorded checks", ""])
        for item in checks[:20]:
            head = (item.get("head") or "")[:8]
            suffix = f" ({head})" if head else ""
            detail = item.get("detail") or ""
            lines.append(f"- `{item.get('id')}` [{item.get('status')}]{suffix}: {item.get('label')} — {detail}")
        lines.append("")

    if prompt_text:
        lines.extend(["## Task brief excerpt", "", prompt_text, ""])

    if decisions_text:
        lines.extend(["## Recent decisions", "", decisions_text, ""])

    rendered = "\n".join(lines).rstrip() + "\n"
    if len(rendered) > MAX_HANDOFF_MD_CHARS:
        rendered = rendered[:MAX_HANDOFF_MD_CHARS - 20].rstrip() + "\n\n[truncated]\n"
    return rendered


def write_checkpoint(run_dir: str | os.PathLike[str], meta: dict, *, reason: str = "manual",
                     summary: str | None = None, next_steps: str | None = None,
                     compactions: int = 0, visual_cycles: int = 0,
                     config_dir: str | None = None) -> dict:
    """Persist ``handoffs/<token>/handoff.md`` and ``handoff.json`` atomically."""
    run_root = Path(run_dir)
    if not isinstance(meta, dict) or not (run_root / "meta.json").is_file():
        raise HandoffError("invalid run directory")
    repo = meta.get("repoPath") or meta.get("mainRepoPath")
    cfg = persistent_mode.config(repo, main_repo=meta.get("mainRepoPath"), config_dir=config_dir)["compactionHandoff"]
    prev = meta.get("compactionHandoff") if isinstance(meta.get("compactionHandoff"), dict) else {}
    epoch = (int(prev.get("epoch") or 0) if isinstance(prev.get("epoch"), (int, float)) else 0) + 1
    token = secrets.token_hex(8)
    created_at = _now_iso()

    folder = run_root / HANDOFFS_DIR / token
    folder.mkdir(parents=True, mode=0o700, exist_ok=True)

    git_info = git_snapshot(repo, base_commit=meta.get("buildBaseCommit"))
    checks = run_checks.checks(str(run_root))
    memories = collect_working_memory(run_root, repo, paths=cfg["workingMemoryPaths"])
    prompt_text = _prompt_excerpt(run_root)
    decisions_text = _decisions_excerpt(run_root)

    md_text = _format_handoff_markdown(
        meta.get("runId") or run_root.name,
        epoch,
        reason,
        created_at,
        git_info,
        checks,
        memories,
        prompt_text,
        decisions_text,
        summary,
        next_steps,
    )
    md_path = folder / "handoff.md"
    md_bytes = md_text.encode("utf-8")
    md_path.write_bytes(md_bytes)
    md_sha = hashlib.sha256(md_bytes).hexdigest()

    resolved_meta = session_identity.restore_launch_identity(dict(meta), str(run_root))
    previous_session = {
        key: resolved_meta.get(key)
        for key in ("harness", "sessionId", "codexThreadId", "claudeAccount", "agentAccount")
        if resolved_meta.get(key) is not None
    }
    record = {
        "schemaVersion": SCHEMA_VERSION,
        "token": token,
        "runId": meta.get("runId") or run_root.name,
        "epoch": epoch,
        "reason": reason,
        "createdAt": created_at,
        "compactions": int(compactions),
        "visualCycles": int(visual_cycles),
        "previousSession": previous_session,
        "git": git_info,
        "checks": [
            {"id": c.get("id"), "status": c.get("status"), "head": c.get("head"), "label": c.get("label")}
            for c in checks[:20]
        ],
        "workingMemoryPaths": [f"{m['source']}:{m['path']}" for m in memories],
        "files": {"handoff.md": md_sha},
    }
    json_path = folder / "handoff.json"
    _write_json(json_path, record)
    validate_handoff(json_path)
    return {
        "token": token,
        "epoch": epoch,
        "reason": reason,
        "createdAt": created_at,
        "jsonPath": str(json_path),
        "markdownPath": str(md_path),
        "relativeJson": str(json_path.relative_to(run_root)),
        "relativeMarkdown": str(md_path.relative_to(run_root)),
        "record": record,
    }


def validate_handoff(path: str | os.PathLike[str]) -> dict:
    """Validate ``handoffs/<token>/handoff.json`` and its ``handoff.md`` digest."""
    json_path = Path(path)
    if json_path.is_symlink() or not json_path.is_file():
        raise HandoffError("handoff checkpoint is missing")
    try:
        record = json.loads(json_path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise HandoffError(f"unreadable handoff checkpoint: {exc}") from exc
    if not isinstance(record, dict) or record.get("schemaVersion") != SCHEMA_VERSION:
        raise HandoffError("invalid handoff schemaVersion")
    files = record.get("files")
    expected_sha = files.get("handoff.md") if isinstance(files, dict) else None
    md_path = json_path.with_name("handoff.md")
    if not isinstance(expected_sha, str) or md_path.is_symlink() or not md_path.is_file():
        raise HandoffError("handoff markdown is missing")
    actual_sha = hashlib.sha256(md_path.read_bytes()).hexdigest()
    if actual_sha != expected_sha:
        raise HandoffError("handoff markdown digest mismatch")
    return record


def handoff_binding(meta: dict, run_dir: str | os.PathLike[str] | None,
                    handoff_json_path: str | os.PathLike[str]) -> str:
    """Prompt header handed to the fresh epoch-0 turn after a compaction handoff."""
    record = validate_handoff(handoff_json_path)
    md_path = Path(handoff_json_path).with_name("handoff.md")
    run_id = (meta or {}).get("runId") or (Path(run_dir).name if run_dir else record.get("runId"))
    return (
        f"[orc handoff] Fresh context epoch {record.get('epoch', 1)} for run `{run_id}` "
        f"(reason: {record.get('reason')}). Read {md_path} before acting. "
        "Keep the existing branch, commits, working memory, and gates; do not re-read files "
        "already summarized unless editing them. If acceptance criteria, numeric targets, and "
        "targeted checks already pass at HEAD, proceed straight to Ship."
    )


def rotate_session(run_dir: str | os.PathLike[str], *, reason: str = "compaction-threshold",
                   summary: str | None = None, next_steps: str | None = None,
                   compactions: int = 0, visual_cycles: int = 0,
                   interrupt_running: bool = False, start_turn: bool = True,
                   submit_fn=None, on_exit=None, config_dir: str | None = None) -> dict:
    """Checkpoint state and rotate ``run_dir`` to a fresh provider session."""
    run_root = Path(run_dir)
    if not (run_root / "meta.json").is_file():
        raise HandoffError("invalid run directory")

    with headless_session.control_lock(str(run_root)):
        meta = run_lifecycle.Snapshot(json.loads((run_root / "meta.json").read_text(encoding="utf-8")))
        launch = headless_session.read_launch(str(run_root))
        if not launch:
            return {"state": "blocked", "reason": "no headless launch record"}
        block = safety_block_reason(run_root, meta)
        if block is not None:
            return {"state": "blocked", "reason": block}

        state = headless_session.turn_state(str(run_root), meta=meta)
        if state and state.get("state") == "running":
            if not interrupt_running:
                return {"state": "busy", "reason": "turn is currently running"}
            outcome = headless_session.interrupt(str(run_root))
            if outcome not in ("stopped", "idle"):
                return {"state": "blocked", "reason": f"running turn did not stop ({outcome})"}
            meta = run_lifecycle.Snapshot(json.loads((run_root / "meta.json").read_text(encoding="utf-8")))
            block = safety_block_reason(run_root, meta)
            if block is not None:
                return {"state": "blocked", "reason": block}

        previous = session_identity.restore_launch_identity(dict(meta), str(run_root))
        saved = write_checkpoint(
            run_root,
            previous,
            reason=reason,
            summary=summary,
            next_steps=next_steps,
            compactions=compactions,
            visual_cycles=visual_cycles,
            config_dir=config_dir,
        )
        history = list(meta.get("sessionHistory") or [])
        history.append({
            **{k: previous.get(k) for k in ("harness", "sessionId", "codexThreadId", "claudeAccount", "agentAccount")},
            "state": "handoff",
            "reason": reason,
            "token": saved["token"],
            "handoff": saved["relativeJson"],
            "supersededAt": saved["createdAt"],
        })
        meta["sessionHistory"] = history

        agent = meta.get("harness")
        if agent == "codex":
            meta.pop("codexThreadId", None)
        elif agent == "claude":
            meta["sessionId"] = str(uuid.uuid4())

        old_turn = headless_session.turn_state(str(run_root), meta=previous) or {}
        first_turn = int(old_turn.get("turn") or 0) + 1
        old_rescue = meta.get("sessionRescue")
        if isinstance(old_rescue, dict) and old_rescue.get("checkpoint"):
            # Clear the old rescue checkpoint so the next fresh turn uses this handoff
            # instead of validating an outdated workspace snapshot, while keeping the
            # rescue token/state for optimistic-locking and history.
            meta["sessionRescue"] = {k: v for k, v in old_rescue.items() if k != "checkpoint"}
        meta["compactionHandoff"] = {
            "epoch": saved["epoch"],
            "token": saved["token"],
            "path": saved["relativeJson"],
            "markdownPath": saved["relativeMarkdown"],
            "reason": reason,
            "compactions": int(compactions),
            "visualCycles": int(visual_cycles),
            "firstTurn": first_turn,
            "createdAt": saved["createdAt"],
            "pending": True,
        }
        saved_account = (
            harness_accounts.account_from_launch(launch)
            or harness_accounts.account_from_meta(previous)
        )
        headless_session.save_launch(
            str(run_root),
            agent=launch["agent"],
            cwd=launch["cwd"],
            extra_args=launch.get("extraArgs") or [],
            claude_account=saved_account if launch["agent"] == "claude" else None,
            account=saved_account,
            first_turn=first_turn,
        )
        run_lifecycle.write_meta(run_root / "meta.json", meta, caller="compaction handoff")
        session_identity.remember_launch_identity(meta, str(run_root))

    turn_started = False
    delivery_error = None
    if start_turn:
        if submit_fn is None:
            import session_commands  # noqa: PLC0415
            submit_fn = session_commands.submit_from_orc
        continuation = (
            f"Continue this run from fresh context epoch {saved['epoch']} ({reason}). "
            f"Read `{saved['markdownPath']}` first, preserve existing commits/working memory, "
            "and finish remaining work or proceed straight to Ship if acceptance criteria and checks pass."
        )
        delivery = submit_fn(str(run_root), continuation, on_exit=on_exit)
        if getattr(delivery, "error", None) is None and not getattr(delivery, "busy", False):
            turn_started = True
        elif getattr(delivery, "error", None) is not None:
            delivery_error = delivery.error[1]

    result = {
        "state": "handed-off",
        "epoch": saved["epoch"],
        "token": saved["token"],
        "reason": reason,
        "checkpoint": saved["relativeJson"],
        "markdown": saved["relativeMarkdown"],
        "turnStarted": turn_started,
    }
    if delivery_error:
        result["deliveryError"] = delivery_error
    return result
