"""Cross-agent permission mode translation and auto-mode recovery."""
from __future__ import annotations

import codex_rpc
import harnesses

PERMISSION_MODES = harnesses.Table({
    "claude": {
        "default": [],
        "acceptEdits": ["--permission-mode", "acceptEdits"],
        "plan": ["--permission-mode", "plan"],
        "auto": ["--permission-mode", "auto"],
        "bypass": ["--dangerously-skip-permissions"],
    },
    "codex": {
        "default": [],
        "fullAuto": list(codex_rpc.AUTO_MODE_ARGS),
        "readOnly": ["--sandbox", "read-only"],
        "bypass": ["--dangerously-bypass-approvals-and-sandbox"],
    },
}, "PERMISSION_MODES")

AUTO_PERMISSION_MODES = ("auto", "fullAuto")
_CODEX_PERMISSION_CONFIG_KEYS = ("sandbox_mode", "approval_policy", "approvals_reviewer")
_CODEX_PERMISSION_FLAGS = (
    codex_rpc.LEGACY_AUTO_FLAG,
    "--sandbox",
    "-s",
    "--ask-for-approval",
    "--dangerously-bypass-approvals-and-sandbox",
)
_FLAG_PREFIX_TOKENS = ("--permission-mode", "--dangerously-skip-permissions")


def codex_no_tools_args():
    # A read-only sandbox alone leaves connectors, hooks and web search available.
    disabled = ("shell_tool", "unified_exec", "apps", "plugins", "hooks", "multi_agent",
                "multi_agent_v2", "computer_use", "browser_use", "image_generation",
                "view_image", "code_mode_host", "skill_mcp_dependency_install", "goals")
    return [*args_for_meta({"launchPermissionMode": "readOnly"}, "codex"),
            "--ephemeral", "--ignore-user-config", "--ignore-rules",
            "-c", 'approval_policy="never"', "-c", 'web_search="disabled"',
            "-c", "mcp_servers={}", "-c", "project_doc_max_bytes=0",
            *(arg for feature in disabled for arg in ("--disable", feature))]


def _flag_matches(item: str, flag: str) -> bool:
    return item == flag or (flag.startswith("--") and item.startswith(flag + "="))


def _codex_config_key(args: list[str], index: int) -> str | None:
    item = args[index]
    if item in ("-c", "--config") and index + 1 < len(args):
        return args[index + 1].split("=", 1)[0].strip()
    if item.startswith("--config="):
        return item[len("--config="):].split("=", 1)[0].strip()
    if item.startswith("-c") and len(item) > 2:
        return item[2:].split("=", 1)[0].strip()
    return None


def _default_key(modes: dict) -> str:
    return "default" if "default" in modes else next(iter(modes), "default")


def resolve_mode(mode: str | None, agent: str, modes_table=None) -> str:
    """Translate ``mode`` for ``agent``.

    Auto modes (Claude ``auto``, Codex ``fullAuto``) translate to the target
    agent's auto mode, or ``bypass`` when the target harness defines no auto
    mode. Other modes unknown to ``agent`` fall back to ``default``.
    """
    table = PERMISSION_MODES if modes_table is None else modes_table
    modes = table.get(agent, {})
    if mode in modes:
        return mode
    if mode in AUTO_PERMISSION_MODES:
        auto_mode = next((key for key in AUTO_PERMISSION_MODES if key in modes), None)
        if auto_mode is not None:
            return auto_mode
        if "bypass" in modes:
            return "bypass"
    return _default_key(modes)


def mode_from_args(agent: str, args, modes_table=None) -> str:
    """Return the permission mode whose flags appear adjacent in ``args``."""
    table = PERMISSION_MODES if modes_table is None else modes_table
    items = list(args or ())
    modes = table[agent]
    for name, flags in modes.items():
        if flags and any(items[i:i + len(flags)] == flags for i in range(len(items))):
            return name
    if agent == "codex" and "fullAuto" in modes and codex_rpc.LEGACY_AUTO_FLAG in items:
        return "fullAuto"
    return _default_key(modes)


def has_explicit_permission_args(agent: str, args, modes_table=None) -> bool:
    """Whether ``args`` already specifies a permission or sandbox flag for ``agent``."""
    table = PERMISSION_MODES if modes_table is None else modes_table
    items = list(args or ())
    modes = table.get(agent, {})
    for flags in modes.values():
        if flags and any(items[i:i + len(flags)] == flags for i in range(len(items))):
            return True
    if agent == "codex":
        for index, item in enumerate(items):
            if any(_flag_matches(item, flag) for flag in _CODEX_PERMISSION_FLAGS):
                return True
            if _codex_config_key(items, index) in _CODEX_PERMISSION_CONFIG_KEYS:
                return True
        return False
    return any(_flag_matches(item, flag) for item in items for flag in _FLAG_PREFIX_TOKENS)


def args_for_meta(meta: dict, agent: str, modes_table=None) -> list[str]:
    """Launch flags preserving ``meta``'s recorded permission mode on ``agent``."""
    table = PERMISSION_MODES if modes_table is None else modes_table
    modes = table[agent]
    # Runs created before the selected mode was recorded launched with bypass.
    raw_mode = meta.get("launchPermissionMode", "bypass")
    mode = resolve_mode(raw_mode, agent, modes_table=table)
    return list(modes.get(mode, modes.get("default", [])))


def rescue_mode(meta: dict, agent: str, extra_args, modes_table=None) -> str | None:
    """Permission mode key to record on ``meta`` after rescuing to ``agent``."""
    table = PERMISSION_MODES if modes_table is None else modes_table
    if agent not in table:
        return None
    inferred = mode_from_args(agent, extra_args, modes_table=table)
    if inferred != "default":
        return inferred
    if "launchPermissionMode" in meta:
        if has_explicit_permission_args(agent, extra_args, modes_table=table):
            return inferred
        return resolve_mode(meta["launchPermissionMode"], agent, modes_table=table)
    return None


def recover_auto_args(agent: str, meta: dict, extra_args, modes_table=None) -> tuple[list[str], str | None]:
    """Restore missing auto-approval flags when ``meta`` recorded an auto mode."""
    items = list(extra_args or ())
    table = PERMISSION_MODES if modes_table is None else modes_table
    raw_mode = meta.get("launchPermissionMode")
    if raw_mode not in AUTO_PERMISSION_MODES or agent not in table:
        return items, None
    if has_explicit_permission_args(agent, items, modes_table=table):
        return items, None
    target = resolve_mode(raw_mode, agent, modes_table=table)
    flags = list(table[agent].get(target) or ())
    if not flags:
        return items, None
    return flags + items, target
