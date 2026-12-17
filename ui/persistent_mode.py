"""Outcome-gated persistent mode policy and repository configuration.

Stdlib-only module shared by harness_context, compaction_handoff, and serve.
"""
from __future__ import annotations

import os
from pathlib import Path

import delegation_policy
import project_settings

DEFAULT_COMPACTION_THRESHOLD = 2
DEFAULT_VISUAL_CYCLE_THRESHOLD = 4
DEFAULT_MAX_HANDOFFS = 12
DEFAULT_COOLDOWN_SECONDS = 60
DEFAULT_WORKING_MEMORY_PATHS = (
    ".orc/working-memory.json",
    ".rapids/working-memory.json",
    ".orc/working-memory.md",
    ".rapids/working-memory.md",
)


def is_persistent(meta: dict | None) -> bool:
    """Return True when ``meta`` describes a persistent run."""
    return delegation_policy.is_persistent_run(meta)


def _clamp_int(value: object, default: int, minimum: int, maximum: int) -> int:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return default
    return max(minimum, min(maximum, int(value)))


def _sanitize_memory_paths(raw: object) -> tuple[str, ...]:
    if not isinstance(raw, list):
        return DEFAULT_WORKING_MEMORY_PATHS
    cleaned = []
    seen = set()
    for item in raw:
        if not isinstance(item, str):
            continue
        rel = item.strip().replace("\\", "/")
        while rel.startswith("./"):
            rel = rel[2:]
        if not rel or "\0" in rel or len(rel) > 240 or rel.startswith(("/", "~")):
            continue
        parts = Path(rel).parts
        if any(part in ("", ".", "..", ".git") for part in parts):
            continue
        if rel not in seen:
            seen.add(rel)
            cleaned.append(rel)
    return tuple(cleaned) if cleaned else DEFAULT_WORKING_MEMORY_PATHS


def config(repo: str | os.PathLike[str] | None, *, main_repo: str | os.PathLike[str] | None = None,
           config_dir: str | None = None) -> dict:
    """Return normalized ``persistent`` settings from repo + user config."""
    effective = project_settings.effective_repo_config(repo, main_repo=main_repo, config_dir=config_dir)
    raw = effective.get("persistent")
    raw = raw if isinstance(raw, dict) else {}
    outcome_gated = raw.get("outcomeGated")
    if type(outcome_gated) is not bool:
        outcome_gated = True

    handoff_raw = raw.get("compactionHandoff")
    if isinstance(handoff_raw, bool):
        handoff_enabled = handoff_raw
        handoff_dict: dict = {}
    elif isinstance(handoff_raw, dict):
        handoff_dict = handoff_raw
        handoff_enabled = handoff_raw.get("enabled")
        if type(handoff_enabled) is not bool:
            handoff_enabled = True
    else:
        handoff_dict = {}
        handoff_enabled = True

    return {
        "outcomeGated": outcome_gated,
        "compactionHandoff": {
            "enabled": handoff_enabled,
            "explicit": handoff_raw is not None,
            "compactionThreshold": _clamp_int(
                handoff_dict.get("compactionThreshold"), DEFAULT_COMPACTION_THRESHOLD, 1, 20),
            "visualCycleThreshold": _clamp_int(
                handoff_dict.get("visualCycleThreshold"), DEFAULT_VISUAL_CYCLE_THRESHOLD, 2, 20),
            "maxHandoffs": _clamp_int(
                handoff_dict.get("maxHandoffs"), DEFAULT_MAX_HANDOFFS, 1, 50),
            "cooldownSeconds": _clamp_int(
                handoff_dict.get("cooldownSeconds"), DEFAULT_COOLDOWN_SECONDS, 0, 3600),
            "workingMemoryPaths": _sanitize_memory_paths(handoff_dict.get("workingMemoryPaths")),
        },
    }


def _ceiling_sentence(meta: dict) -> str:
    limit = meta.get("launchTimeLimit")
    if isinstance(limit, dict) and isinstance(limit.get("hours"), (int, float)):
        hours = limit["hours"]
        hours_text = f"{int(hours)}h" if float(hours).is_integer() else f"{hours:g}h"
        deadline = limit.get("deadline")
        if isinstance(deadline, str) and deadline:
            return (
                f"Your configured time limit ({hours_text}, deadline {deadline}) is a hard ceiling, "
                "not a target to fill."
            )
        return f"Your configured time limit ({hours_text}) is a hard ceiling, not a target to fill."
    return "Do not try to fill a 24-hour time budget; treat time as a hard ceiling, not a target to fill."


def hook_context(meta: dict | None, *, run_dir: str | os.PathLike[str] | None = None,
                 config_dir: str | None = None) -> str:
    """Turn guidance replacing clock-filling persistent prompts with convergence exits."""
    if (not delegation_policy.active(meta)
            or not is_persistent(meta)
            or meta.get("route") == "orchestration-worker"):
        return ""
    repo = meta.get("repoPath") or meta.get("mainRepoPath")
    cfg = config(repo, main_repo=meta.get("mainRepoPath"), config_dir=config_dir)
    if not cfg["outcomeGated"]:
        return ""

    ceiling = _ceiling_sentence(meta)
    handoff_cfg = cfg["compactionHandoff"]
    handoff_note = ""
    if handoff_cfg["enabled"]:
        handoff_note = (
            f" After {handoff_cfg['compactionThreshold']} context compactions or "
            f"{handoff_cfg['visualCycleThreshold']} repeated visual-tweak cycles, Orc rotates "
            "this session into a fresh epoch-0 context checkpointing git state and working memory "
            "(or inspect/save early with `orc-handoff status` / `orc-handoff checkpoint`)."
        )
    return (
        f"Outcome-gated persistent mode: {ceiling} Finish early and open Ship "
        "(`orc-delivery-authority ship` or `review`) as soon as: (1) all requested acceptance "
        "criteria are implemented and committed, (2) numeric visual/audio/performance targets "
        "(when applicable) pass or converge with no meaningful gain across two passes, and "
        "(3) required targeted checks pass at HEAD. Do not invent speculative visual tweaks or "
        "extra polish loops just to consume remaining time." + handoff_note
    )
