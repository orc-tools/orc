"""Phase-aware model routing for mechanical Orc checks and tasks.

Routes mechanical phases (check, postcard, manifest, verify, ship) to cheaper,
lower-latency models at low effort unless the caller or user route rules specify
otherwise. Stdlib-only.
"""
from __future__ import annotations

import json
import os

import delegation_policy
import model_defaults
import model_upgrades
import persistent_mode
import project_settings

MECHANICAL_PHASES = ("check", "postcard", "manifest", "verify", "ship")
ALL_PHASES = ("implementation", "research", "review", "design", "images", *MECHANICAL_PHASES)
VALID_EFFORTS = ("low", "medium", "high", "xhigh", "max", "ultra")
CLAUDE_FAST_CANDIDATES = (model_defaults.HAIKU, model_defaults.SONNET)


def _normalize_provider(provider: object) -> str | None:
    if not isinstance(provider, str) or not provider.strip():
        return None
    low = provider.strip().lower()
    if low == "codex" or low.startswith("codex-"):
        return "codex"
    if low == "claude" or low.startswith("claude-"):
        return "claude"
    if low == "gemini" or low.startswith("gemini-"):
        return "gemini"
    return None


def model_places(config: dict) -> list[dict]:
    """The check models a project's settings in config.json name, for a model
    upgrade to move. A repository's own .orc.json is its committers' to change."""
    repos = config.get("repos")
    found = []
    for repo, project in (repos.items() if isinstance(repos, dict) else ()):
        raw = project.get("phaseRouting") if isinstance(project, dict) else None
        phases = raw.get("phases") if isinstance(raw, dict) else None
        for name, value in (phases.items() if isinstance(phases, dict) else ()):
            agent = model_defaults.agent_of(value.get("model")) if isinstance(value, dict) else None
            if agent:
                found.append(model_upgrades.place(
                    "phase-models", "Swarm check models", agent, ("repos", repo, "phaseRouting", "phases", name), value,
                    items=[os.path.basename(repo.rstrip("/")) or repo]))
    return found


def _fast_claude(offered: list[str], config_dir: str | None) -> str:
    """The quickest Claude model on offer: Orc's pick, else its family's newest."""
    for shipped in CLAUDE_FAST_CANDIDATES:
        pick = model_defaults.default("claude", shipped, config_dir)
        found = pick if pick in offered else model_defaults.newest(model_defaults.version(shipped)[0], offered)
        if found:
            return found
    return offered[0] if offered else model_defaults.default("claude", model_defaults.SONNET, config_dir)


def default_fast_profile(provider: object, *, offered_models: list[str] | tuple[str, ...] | None = None,
                         fast_available: bool = True, config_dir: str | None = None) -> dict | None:
    """Return the default low-latency profile for ``provider``, or None if unknown."""
    norm = _normalize_provider(provider)
    if norm == "codex":
        model = model_defaults.default("codex", model_defaults.SOL, config_dir)
        if offered_models and model not in offered_models:
            model = offered_models[0]
        return {"provider": "codex", "model": model, "effort": "low", "fast": bool(fast_available)}
    if norm == "claude":
        offered = list(offered_models) if offered_models is not None else model_defaults.offered("claude")
        return {"provider": "claude", "model": _fast_claude(offered, config_dir), "effort": "low", "fast": False}
    if norm == "gemini":
        return {"provider": "gemini", "model": model_defaults.default("gemini", model_defaults.NEON, config_dir), "effort": "low", "fast": False}
    return None


def _sanitize_override(raw: object) -> dict:
    if not isinstance(raw, dict):
        return {}
    out: dict = {}
    model = raw.get("model")
    if isinstance(model, str) and model.strip() and len(model.strip()) <= 128:
        out["model"] = model.strip()
    effort = raw.get("effort")
    if isinstance(effort, str) and effort.strip().lower() in VALID_EFFORTS:
        out["effort"] = effort.strip().lower()
    fast = raw.get("fast")
    if isinstance(fast, bool) or fast == "ultrafast":
        out["fast"] = fast
    return out


def repo_phase_config(repo: str | os.PathLike[str] | None, *, main_repo: str | os.PathLike[str] | None = None,
                      config_dir: str | None = None) -> dict:
    """Read normalized ``phaseRouting`` settings from repo + user config."""
    effective = project_settings.effective_repo_config(repo, main_repo=main_repo, config_dir=config_dir)
    raw = effective.get("phaseRouting")
    if isinstance(raw, bool):
        return {"enabled": raw, "phases": {}}
    if not isinstance(raw, dict):
        return {"enabled": True, "phases": {}}
    enabled = raw.get("enabled")
    if type(enabled) is not bool:
        enabled = True
    phases: dict[str, dict] = {}
    raw_phases = raw.get("phases")
    if isinstance(raw_phases, dict):
        for name, val in raw_phases.items():
            if not isinstance(name, str):
                continue
            key = name.strip().lower()
            if key in ALL_PHASES:
                cleaned = _sanitize_override(val)
                if cleaned:
                    phases[key] = cleaned
    return {"enabled": enabled, "phases": phases}


def resolve(provider: object, phase: object = None, *, role: object = None,
            repo: str | os.PathLike[str] | None = None,
            main_repo: str | os.PathLike[str] | None = None,
            config_dir: str | None = None,
            offered_models: list[str] | tuple[str, ...] | None = None,
            fast_available: bool | None = None) -> dict | None:
    """Resolve phase routing for ``provider`` and ``phase`` (or ``role == 'test'``)."""
    cfg = repo_phase_config(repo, main_repo=main_repo, config_dir=config_dir)
    if not cfg["enabled"]:
        return None
    phase_key: str | None = None
    if isinstance(phase, str) and phase.strip():
        phase_key = phase.strip().lower()
    elif role == "test":
        phase_key = "check"
    if not phase_key:
        return None
    if phase_key not in MECHANICAL_PHASES and phase_key not in cfg["phases"]:
        return None
    if fast_available is None:
        fast_available = project_settings.offers_fast_mode(project_settings.read_config(config_dir))
    base = default_fast_profile(provider, offered_models=offered_models, fast_available=fast_available,
                                config_dir=config_dir)
    if base is None:
        return None
    override = cfg["phases"].get(phase_key, {})
    return {
        "phase": phase_key,
        "provider": base["provider"],
        "model": override.get("model", base["model"]),
        "effort": override.get("effort", base["effort"]),
        # Orc never offers Claude's Fast mode, whatever a repository asks.
        "fast": fast_available and base["provider"] != "claude" and override.get("fast", base["fast"]),
    }


def _strip_flag_pairs(args: list[str], flags: tuple[str, ...]) -> list[str]:
    out = []
    idx = 0
    while idx < len(args):
        item = args[idx]
        if item in flags:
            idx += 2
            continue
        if any(item.startswith(flag + "=") for flag in flags if flag.startswith("--")):
            idx += 1
            continue
        out.append(item)
        idx += 1
    return out


def _strip_codex_config(args: list[str], keys: tuple[str, ...]) -> list[str]:
    out = []
    idx = 0
    while idx < len(args):
        item = args[idx]
        if item in ("-c", "--config") and idx + 1 < len(args):
            key = args[idx + 1].split("=", 1)[0].strip()
            if key in keys:
                idx += 2
                continue
        if item.startswith("--config=") and item[len("--config="):].split("=", 1)[0].strip() in keys:
            idx += 1
            continue
        if item.startswith("-c") and len(item) > 2 and item[2:].split("=", 1)[0].strip() in keys:
            idx += 1
            continue
        out.append(item)
        idx += 1
    return out


def _strip_claude_fast_settings(args: list[str]) -> list[str]:
    out = []
    idx = 0
    while idx < len(args):
        item = args[idx]
        if item == "--settings" and idx + 1 < len(args):
            try:
                parsed = json.loads(args[idx + 1])
            except ValueError:
                parsed = None
            if isinstance(parsed, dict) and "fastMode" in parsed:
                remaining = {k: v for k, v in parsed.items() if k != "fastMode"}
                if remaining:
                    out.extend(["--settings", json.dumps(remaining)])
                idx += 2
                continue
        out.append(item)
        idx += 1
    return out


def apply_turn_args(agent: str, extra_args: list[str] | tuple[str, ...] | None, route: dict | None) -> list[str]:
    """Return a copy of ``extra_args`` overridden for a single routed turn."""
    args = list(extra_args or [])
    if not isinstance(route, dict) or not route.get("model"):
        return args
    if agent == "codex":
        args = _strip_flag_pairs(args, ("--model", "-m"))
        args = _strip_codex_config(args, ("model_reasoning_effort", "service_tier"))
        args.extend(["--model", route["model"]])
        if route.get("effort"):
            args.extend(["-c", "model_reasoning_effort=" + json.dumps(route["effort"])])
        fast = route.get("fast")
        if fast == "ultrafast":
            args.extend(["-c", 'service_tier="ultrafast"'])
        elif fast is True:
            args.extend(["-c", 'service_tier="fast"'])
        return args
    if agent == "claude":
        args = _strip_flag_pairs(args, ("--model", "--effort"))
        args = _strip_claude_fast_settings(args)
        args.extend(["--model", route["model"]])
        if route.get("effort"):
            args.extend(["--effort", route["effort"]])
        return args
    return args


def capabilities_summary(provider: object, *, repo: str | os.PathLike[str] | None = None,
                         main_repo: str | os.PathLike[str] | None = None,
                         config_dir: str | None = None,
                         offered_models: list[str] | tuple[str, ...] | None = None,
                         fast_available: bool = True) -> dict:
    """Return phase-routing advertisement for ``orchestrator_capabilities``."""
    cfg = repo_phase_config(repo, main_repo=main_repo, config_dir=config_dir)
    routes = {}
    if cfg["enabled"]:
        for phase_name in MECHANICAL_PHASES:
            resolved = resolve(
                provider,
                phase_name,
                repo=repo,
                main_repo=main_repo,
                config_dir=config_dir,
                offered_models=offered_models,
                fast_available=fast_available,
            )
            if resolved:
                routes[phase_name] = resolved
    return {
        "enabled": cfg["enabled"],
        "mechanicalPhases": list(MECHANICAL_PHASES),
        "routes": routes,
    }


def hook_context(meta: dict | None, *, config_dir: str | None = None) -> str:
    """Turn guidance describing automatic mechanical-phase routing."""
    if (not delegation_policy.active(meta)
            or meta.get("route") == "orchestration-worker"
            or not (meta.get("orchestration") is True or persistent_mode.is_persistent(meta))):
        return ""
    repo = meta.get("repoPath") or meta.get("mainRepoPath")
    cfg = repo_phase_config(repo, main_repo=meta.get("mainRepoPath"), config_dir=config_dir)
    if not cfg["enabled"]:
        return ""
    return (
        "Phase model routing: mechanical phases (`check`, `postcard`, `manifest`, `verify`, `ship`) "
        "route automatically to low-latency, low-effort models when `phase` is passed to "
        "`delegate_task` (or automatically for `role=\"test\"`)."
    )
