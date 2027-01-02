"""Changes to the files Claude, Codex, and Antigravity/Gemini keep their MCP
servers in, as text in and text out. Nothing here touches a file.

A Claude login keeps servers as JSON in its ``.claude.json``: ``mcpServers``
for every folder, and ``projects[<folder>].mcpServers`` for one. Codex keeps
them as ``[mcp_servers.<name>]`` tables in a ``config.toml``. Antigravity/Gemini
keeps them as ``mcpServers`` JSON in ``~/.gemini/config/mcp_config.json``.

A server passes between harnesses as a spec:
``{'transport': 'http' | 'sse' | 'stdio', 'url', 'headers', 'command',
'args', 'env'}``. Codex names an environment variable for a secret where
Claude writes ``${VAR}`` inside a header, so a spec holds the Claude form.
"""
from __future__ import annotations

import copy
import json
import re
import tomllib

import codex_toml

NAME = re.compile(r"[A-Za-z0-9_-]{1,64}")
ENV_NAME = re.compile(r"[A-Za-z_][A-Za-z0-9_]*")
ENV_REFERENCE = re.compile(r"\$\{(%s)\}" % ENV_NAME.pattern)
# What a spec sets in each agent's entry. An edit replaces these and keeps
# the entry's other settings, such as Claude's `oauth` or Codex's `enabled`.
CLAUDE_KEYS = ("type", "url", "headers", "command", "args", "env")
CODEX_KEYS = ("url", "http_headers", "env_http_headers", "bearer_token_env_var", "command", "args", "env")
GEMINI_KEYS = ("type", "url", "serverUrl", "headers", "command", "args", "env")


class EditError(ValueError):
    """A change Orc refused, worded for the user."""


def clean_name(value) -> str:
    name = value.strip() if isinstance(value, str) else ""
    if not NAME.fullmatch(name):
        raise EditError("Name the server with letters, numbers, hyphens and underscores, up to 64 characters.")
    return name


# -- specs --

def _strings(value) -> dict:
    return {key: item for key, item in value.items() if isinstance(key, str) and isinstance(item, str)} \
        if isinstance(value, dict) else {}


def _stdio(entry) -> dict:
    args = entry.get("args")
    return {"transport": "stdio", "command": entry["command"],
            "args": [item for item in args if isinstance(item, str)] if isinstance(args, list) else [],
            "env": _strings(entry.get("env"))}


def spec_from_claude(entry) -> dict | None:
    """The spec of one server in a Claude config, or None for an entry that
    is neither a command nor an address."""
    if not isinstance(entry, dict):
        return None
    kind = entry.get("type")
    if isinstance(entry.get("command"), str) and kind in (None, "stdio"):
        return _stdio(entry)
    if isinstance(entry.get("url"), str) and kind in (None, "http", "sse"):
        return {"transport": "sse" if kind == "sse" else "http", "url": entry["url"],
                "headers": _strings(entry.get("headers"))}
    return None


def spec_from_codex(entry) -> dict | None:
    if not isinstance(entry, dict):
        return None
    if isinstance(entry.get("command"), str):
        return _stdio(entry)
    if not isinstance(entry.get("url"), str):
        return None
    headers = _strings(entry.get("http_headers"))
    for name, variable in _strings(entry.get("env_http_headers")).items():
        headers[name] = "${%s}" % variable
    if isinstance(entry.get("bearer_token_env_var"), str):
        headers["Authorization"] = "Bearer ${%s}" % entry["bearer_token_env_var"]
    return {"transport": "http", "url": entry["url"], "headers": headers}


def spec_from_gemini(entry) -> dict | None:
    """The spec of one server in an Antigravity/Gemini mcp_config.json."""
    if not isinstance(entry, dict):
        return None
    kind = entry.get("type")
    if isinstance(entry.get("command"), str) and kind in (None, "stdio"):
        return _stdio(entry)
    url = entry.get("url") if isinstance(entry.get("url"), str) else entry.get("serverUrl")
    if isinstance(url, str) and kind in (None, "http", "streamableHttp", "sse"):
        return {"transport": "sse" if kind == "sse" else "http", "url": url,
                "headers": _strings(entry.get("headers"))}
    return None


def _kept(current, modelled) -> dict:
    return {key: value for key, value in current.items() if key not in modelled} if isinstance(current, dict) else {}


def _same_kind(current, spec, read) -> bool:
    before = read(current)
    return before is not None and (before["transport"] == "stdio") == (spec["transport"] == "stdio")


def claude_entry(spec, current=None) -> dict:
    """The entry Claude keeps for a spec. ``current`` is the entry it
    replaces, whose other settings stay while the server is still the same
    kind: an OAuth client belongs to an address, not to a command."""
    if spec["transport"] == "stdio":
        entry = {"type": "stdio", "command": spec["command"], "args": list(spec.get("args") or []),
                 "env": dict(spec.get("env") or {})}
    else:
        entry = {"type": spec["transport"], "url": spec["url"]}
        if spec.get("headers"):
            entry["headers"] = dict(spec["headers"])
    if _same_kind(current, spec, spec_from_claude):
        entry.update(_kept(current, CLAUDE_KEYS))
    return entry


def codex_entry(spec, current=None) -> dict:
    if spec["transport"] == "sse":
        raise EditError("Codex cannot use a server that only speaks SSE.")
    if spec["transport"] == "stdio":
        entry = {"command": spec["command"]}
        if spec.get("args"):
            entry["args"] = list(spec["args"])
        if spec.get("env"):
            entry["env"] = dict(spec["env"])
    else:
        entry, literal, from_env = {"url": spec["url"]}, {}, {}
        for name, value in (spec.get("headers") or {}).items():
            bearer = re.fullmatch(r"Bearer %s" % ENV_REFERENCE.pattern, value) if name.lower() == "authorization" else None
            whole = ENV_REFERENCE.fullmatch(value)
            if bearer:
                entry["bearer_token_env_var"] = bearer.group(1)
            elif whole:
                from_env[name] = whole.group(1)
            else:
                literal[name] = value
        if literal:
            entry["http_headers"] = literal
        if from_env:
            entry["env_http_headers"] = from_env
    if _same_kind(current, spec, spec_from_codex):
        entry.update(_kept(current, CODEX_KEYS))
    return entry


def gemini_entry(spec, current=None) -> dict:
    """The entry Antigravity/Gemini keeps in ~/.gemini/config/mcp_config.json."""
    if spec["transport"] == "sse":
        raise EditError("Antigravity/Gemini does not support legacy SSE directly; wrap it with a stdio bridge.")
    if spec["transport"] == "stdio":
        entry = {"command": spec["command"]}
        if spec.get("args"):
            entry["args"] = list(spec["args"])
        if spec.get("env"):
            entry["env"] = dict(spec["env"])
    else:
        entry = {"url": spec["url"]}
        if spec.get("headers"):
            entry["headers"] = dict(spec["headers"])
    if _same_kind(current, spec, spec_from_gemini):
        entry.update(_kept(current, GEMINI_KEYS))
    return entry


# -- Claude & Gemini: JSON --

def _json_config(text, label="Claude") -> dict:
    try:
        config = json.loads(text) if text.strip() else {}
    except ValueError:
        config = None
    if not isinstance(config, dict):
        raise EditError("Orc could not read that %s config, so it left it alone." % label)
    return config


def _claude_config(text) -> dict:
    return _json_config(text, "Claude")


def _gemini_config(text) -> dict:
    return _json_config(text, "Gemini")


def claude_folders(text) -> list[str]:
    """Each folder a Claude config keeps settings for, as it spells it."""
    projects = _claude_config(text).get("projects")
    return [key for key in projects if isinstance(key, str)] if isinstance(projects, dict) else []


def claude_servers(text, folder=None) -> dict:
    """The servers a Claude config holds for every folder, or for one."""
    holder = _claude_config(text)
    if folder is not None:
        projects = holder.get("projects")
        holder = projects.get(folder) if isinstance(projects, dict) else None
    servers = holder.get("mcpServers") if isinstance(holder, dict) else None
    return servers if isinstance(servers, dict) else {}


def gemini_servers(text) -> dict:
    """The servers an Antigravity/Gemini mcp_config.json holds."""
    servers = _gemini_config(text).get("mcpServers")
    return servers if isinstance(servers, dict) else {}


def _json_text(config, was_text, was_config) -> str:
    """The config as the harness wrote it: its own escaping and final newline,
    found by writing the config it had the same way."""
    for ascii_only in (True, False):
        body = json.dumps(was_config, indent=2, ensure_ascii=ascii_only)
        for tail in ("", "\n"):
            if body + tail == was_text:
                return json.dumps(config, indent=2, ensure_ascii=ascii_only) + tail
    return json.dumps(config, indent=2, ensure_ascii=False) + "\n"


def claude_change(text, folder, name, entry) -> str:
    """The Claude config with server ``name`` set to ``entry``, or removed
    when ``entry`` is None, for every folder (``folder`` None) or for one.
    A change that changes nothing answers the same text."""
    config = _claude_config(text)
    was = copy.deepcopy(config)
    holder = config
    if folder is not None:
        projects = config.setdefault("projects", {}) if entry is not None else config.get("projects", {})
        if not isinstance(projects, dict):
            raise EditError("Orc could not read that Claude config, so it left it alone.")
        holder = projects.setdefault(folder, {}) if entry is not None else projects.get(folder, {})
    servers = holder.get("mcpServers") if isinstance(holder, dict) else None
    if not isinstance(holder, dict) or not (servers is None or isinstance(servers, dict)):
        raise EditError("Orc could not read that Claude config, so it left it alone.")
    if entry is None:
        (servers or {}).pop(name, None)
    else:
        if servers is None:
            servers = holder["mcpServers"] = {}
        servers[name] = entry
    return text if config == was else _json_text(config, text, was)


def claude_rename(text, folder, name, new_name) -> str:
    """The Claude config with a server renamed where it stands in its list."""
    config = _claude_config(text)
    was = copy.deepcopy(config)
    holder = config if folder is None else (config.get("projects") or {}).get(folder)
    servers = holder.get("mcpServers") if isinstance(holder, dict) else None
    if not isinstance(servers, dict) or name not in servers:
        raise EditError("%s is no longer in that Claude config." % name)
    if new_name in servers:
        raise EditError("Claude already has a server named %s there." % new_name)
    holder["mcpServers"] = {(new_name if key == name else key): value for key, value in servers.items()}
    return _json_text(config, text, was)


def gemini_change(text, name, entry) -> str:
    """The Antigravity/Gemini mcp_config.json with server ``name`` set to
    ``entry``, or removed when ``entry`` is None."""
    config = _gemini_config(text)
    was = copy.deepcopy(config)
    servers = config.get("mcpServers")
    if servers is not None and not isinstance(servers, dict):
        raise EditError("Orc could not read that Gemini config, so it left it alone.")
    if entry is None:
        (servers or {}).pop(name, None)
    else:
        if servers is None:
            servers = config["mcpServers"] = {}
        servers[name] = entry
    return text if config == was else _json_text(config, text, was)


# -- Codex: TOML --

def _codex_config(text) -> dict:
    try:
        config = tomllib.loads(text)
    except (ValueError, RecursionError):
        config = None
    if config is None or not isinstance(config.get("mcp_servers", {}), dict):
        raise EditError("Orc could not read that Codex config, so it left it alone.")
    return config


def codex_servers(text) -> dict:
    return {name: entry for name, entry in _codex_config(text).get("mcp_servers", {}).items() if isinstance(entry, dict)}


def codex_change(text, name, entry) -> str:
    """Set or remove one server, never overwriting a non-server setting."""
    expected = _codex_config(text)
    servers = expected.setdefault("mcp_servers", {})
    if name in servers and not isinstance(servers[name], dict):
        raise EditError("Codex setting %s is not a server table. Change it in the file." % name)
    if codex_toml.same(servers.get(name), entry):
        return text
    if entry is None:
        del servers[name]
    else:
        servers[name] = entry
    candidate = codex_toml.render(text, expected, "mcp_servers", name)
    if candidate is not None:
        return candidate
    raise EditError("Orc could not safely change %s in that Codex config. Change it in the file." % name)


def codex_rename(text, name, new_name) -> str:
    """The Codex config with a server renamed where it stands."""
    expected = _codex_config(text)
    servers = expected.get("mcp_servers", {})
    if not isinstance(servers.get(name), dict):
        raise EditError("%s is no longer in that Codex config." % name)
    if new_name in servers:
        raise EditError("Codex already has a server named %s there." % new_name)
    servers[new_name] = servers.pop(name)
    candidate = codex_toml.render(text, expected, "mcp_servers", name, rename=new_name)
    if candidate is not None:
        return candidate
    raise EditError("Orc could not safely rename %s in that Codex config. Rename it in the file." % name)
