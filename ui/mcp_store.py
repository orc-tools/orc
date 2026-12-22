"""Canonical MCP server store, cross-harness discovery, preview-first sync,
backups, and undo for Antigravity/Gemini, Claude Code accounts, and Codex
accounts.

stdlib-only, like the rest of ui/.
"""
from __future__ import annotations

from contextlib import ExitStack
from datetime import datetime, timezone
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import tempfile
import time

import mcp_config_edit as edit

try:
    import agent_accounts
    import claude_accounts
    import codex_accounts
    ACCOUNT_NAMES_FILE = agent_accounts.NAMES_FILE
    available_claude_accounts = claude_accounts.available
    available_codex_accounts = codex_accounts.available
    default_account_label = agent_accounts.label
except ImportError:
    ACCOUNT_NAMES_FILE = "agent-account-names.json"
    _NUMBER_WORDS = {
        "two": 2, "three": 3, "four": 4, "five": 5,
        "six": 6, "seven": 7, "eight": 8, "nine": 9,
    }

    def available_claude_accounts(home=None):
        root = Path(home) if home else Path.home()
        try:
            extra = sorted(
                entry.name for entry in root.glob(".claude-*")
                if (entry / ".claude.json").is_file()
                and not (entry / ".orc-forgotten").exists()
                and not (entry / ".orc-removed").exists()
            )
        except OSError:
            extra = []
        return [".claude", *extra]

    def available_codex_accounts(home=None):
        root = Path(home) if home else Path.home()
        try:
            extra = sorted(
                entry.name for entry in root.glob(".codex-*")
                if entry.is_dir() and not entry.is_symlink()
                and ((entry / "auth.json").is_file() or (entry / ".orc-account").is_file())
                and not (entry / ".orc-forgotten").exists()
                and not (entry / ".orc-removed").exists()
            )
        except OSError:
            extra = []
        return [".codex", *extra]

    def default_account_label(provider, account):
        if provider == "gemini":
            return "Gemini"
        if provider == "codex":
            if not account or account == ".codex":
                return "Codex"
            suffix = account[len(".codex-"):] if account.startswith(".codex-") else account
            return "Codex %s" % _NUMBER_WORDS.get(suffix.lower(), suffix)
        if account == ".claude":
            return "Claude"
        suffix = account[len(".claude-"):]
        return f"Claude {_NUMBER_WORDS.get(suffix.lower(), suffix)}"


LOCK_SUFFIX = ".orc-trust.lock"
CLAUDE_SAVING = ".lock"
CLAUDE_SAVING_WAIT = 2.0
UNDO_TOKEN_RE = re.compile(r"\d{8}T\d{6}Z-(?:sync|remove)-[0-9a-f]{8}\Z")
MAX_BACKUPS = 40


class McpStoreError(ValueError):
    def __init__(self, message: str, status: int = 400, code: str = "invalid_request", **extra):
        super().__init__(message)
        self.status = status
        self.code = code
        self.extra = extra

    def payload(self) -> dict:
        return {"error": str(self), "code": self.code, **self.extra}


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def _new_token(kind: str) -> str:
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    return f"{stamp}-{kind}-{secrets.token_hex(4)}"


def normalize_spec(raw: dict) -> dict:
    """Validate and normalize an MCP server spec into canonical form."""
    if not isinstance(raw, dict):
        raise McpStoreError("Server spec must be an object.")
    transport = raw.get("transport")
    if transport is None:
        if raw.get("command"):
            transport = "stdio"
        elif raw.get("url"):
            transport = "http"
    if transport not in ("stdio", "http", "sse"):
        raise McpStoreError("Transport must be stdio, http, or sse.")
    if transport == "stdio":
        command = raw.get("command")
        if not isinstance(command, str) or not command.strip():
            raise McpStoreError("A stdio server requires a non-empty command.")
        args_raw = raw.get("args") or []
        if not isinstance(args_raw, list) or not all(isinstance(item, str) for item in args_raw):
            raise McpStoreError("args must be a list of strings.")
        env_raw = raw.get("env") or {}
        if not isinstance(env_raw, dict) or not all(
            isinstance(k, str) and isinstance(v, str) and edit.ENV_NAME.fullmatch(k)
            for k, v in env_raw.items()
        ):
            raise McpStoreError("env must map valid environment variable names to strings.")
        return {
            "transport": "stdio",
            "command": command.strip(),
            "args": list(args_raw),
            "env": dict(sorted(env_raw.items())),
        }
    url = raw.get("url")
    if not isinstance(url, str) or not url.strip():
        raise McpStoreError(f"An {transport} server requires a non-empty url.")
    url = url.strip()
    if not (url.startswith("http://") or url.startswith("https://")):
        raise McpStoreError("Remote MCP server url must start with http:// or https://.")
    headers_raw = raw.get("headers") or {}
    if not isinstance(headers_raw, dict) or not all(
        isinstance(k, str) and k.strip() and isinstance(v, str)
        for k, v in headers_raw.items()
    ):
        raise McpStoreError("headers must map non-empty header names to strings.")
    return {
        "transport": transport,
        "url": url,
        "headers": dict(sorted(headers_raw.items())),
    }


def spec_digest(spec: dict) -> str:
    canonical = normalize_spec(spec)
    encoded = json.dumps(canonical, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def _mask_value(value: str, *, header_name: str | None = None) -> str:
    """Keep ${ENV_VAR} references readable; mask literal secret values."""
    if edit.ENV_REFERENCE.fullmatch(value):
        return value
    if header_name and header_name.lower() == "authorization":
        if re.fullmatch(r"Bearer %s" % edit.ENV_REFERENCE.pattern, value):
            return value
        if value.startswith("Bearer "):
            return "Bearer ***"
    return "***"


def redact_spec(spec: dict | None) -> dict | None:
    """Return a display-safe copy of a server spec with secret values masked."""
    if not isinstance(spec, dict):
        return None
    out = dict(spec)
    if isinstance(spec.get("env"), dict):
        out["env"] = {k: _mask_value(v) for k, v in spec["env"].items()}
    if isinstance(spec.get("headers"), dict):
        out["headers"] = {k: _mask_value(v, header_name=k) for k, v in spec["headers"].items()}
    return out


def _atomic_write_bytes(path: Path, data: bytes, mode: int = 0o600) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix=f".{path.name}.", dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(data)
            handle.flush()
            os.fsync(handle.fileno())
        os.chmod(tmp, mode)
        os.replace(tmp, path)
    except BaseException:
        Path(tmp).unlink(missing_ok=True)
        raise


def _atomic_write_json(path: Path, data: dict, mode: int = 0o600) -> None:
    payload = (json.dumps(data, indent=2, ensure_ascii=False) + "\n").encode("utf-8")
    _atomic_write_bytes(path, payload, mode=mode)


def _wait_for_claude(path: Path) -> None:
    saving = path.with_name(path.name + CLAUDE_SAVING)
    deadline = time.monotonic() + CLAUDE_SAVING_WAIT
    while saving.exists() and time.monotonic() < deadline:
        time.sleep(0.05)


def _read_bytes(path: Path) -> bytes | None:
    try:
        return path.read_bytes()
    except FileNotFoundError:
        return None


def _parse_target_servers(provider: str, text: str) -> dict[str, dict]:
    """Read normalized specs from a harness config file's text."""
    if not text.strip():
        return {}
    if provider == "gemini":
        raw = edit.gemini_servers(text)
        read_spec = edit.spec_from_gemini
    elif provider == "claude":
        raw = edit.claude_servers(text, folder=None)
        read_spec = edit.spec_from_claude
    elif provider == "codex":
        raw = edit.codex_servers(text)
        read_spec = edit.spec_from_codex
    else:
        return {}
    found = {}
    for name, entry in raw.items():
        parsed = read_spec(entry)
        if parsed is not None:
            try:
                found[name] = normalize_spec(parsed)
            except McpStoreError:
                continue
    return found


def _apply_target_edit(provider: str, text: str, name: str, spec: dict | None) -> str:
    """Apply a single add/update/remove edit to a harness config file's text."""
    if provider == "gemini":
        if spec is None:
            return edit.gemini_change(text, name, None)
        current = edit.gemini_servers(text).get(name) if text.strip() else None
        entry = edit.gemini_entry(spec, current)
        return edit.gemini_change(text, name, entry)
    if provider == "claude":
        if spec is None:
            return edit.claude_change(text, None, name, None)
        current = edit.claude_servers(text, folder=None).get(name) if text.strip() else None
        entry = edit.claude_entry(spec, current)
        return edit.claude_change(text, None, name, entry)
    if provider == "codex":
        if spec is None:
            return edit.codex_change(text, name, None)
        current = edit.codex_servers(text).get(name) if text.strip() else None
        entry = edit.codex_entry(spec, current)
        return edit.codex_change(text, name, entry)
    raise McpStoreError(f"Unsupported provider: {provider}")


def _check_target_support(provider: str, spec: dict) -> str | None:
    """Return an error reason if this provider cannot represent ``spec``, else None."""
    try:
        if provider == "gemini":
            edit.gemini_entry(spec)
        elif provider == "claude":
            edit.claude_entry(spec)
        elif provider == "codex":
            edit.codex_entry(spec)
    except edit.EditError as exc:
        return str(exc)
    return None


class McpStore:
    def __init__(self, config_dir: Path, home: Path):
        self.config_dir = Path(config_dir).expanduser().resolve()
        self.home = Path(home).expanduser().resolve()
        self.root = self.config_dir / "mcp-manager"
        self.registry_path = self.root / "registry.json"
        self.backups_dir = self.root / "backups"

    def _ensure_root(self) -> None:
        self.root.mkdir(parents=True, exist_ok=True)
        os.chmod(self.root, 0o700)

    def _account_names(self) -> dict[str, str]:
        path = self.config_dir / ACCOUNT_NAMES_FILE
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {}
        if not isinstance(data, dict):
            return {}
        return {k: v for k, v in data.items() if isinstance(k, str) and isinstance(v, str) and v.strip()}

    def _read_registry(self) -> dict:
        try:
            raw = json.loads(self.registry_path.read_text(encoding="utf-8"))
        except FileNotFoundError:
            return {"version": 1, "servers": {}}
        except (OSError, ValueError) as exc:
            raise McpStoreError(f"Could not read MCP registry: {exc}", 500, "corrupt_registry") from exc
        if not isinstance(raw, dict) or not isinstance(raw.get("servers", {}), dict):
            raise McpStoreError("MCP registry format is invalid.", 500, "corrupt_registry")
        return {"version": raw.get("version", 1), "servers": dict(raw.get("servers") or {})}

    def _write_registry(self, registry: dict) -> None:
        self._ensure_root()
        _atomic_write_json(self.registry_path, registry, mode=0o600)

    def discover_targets(self) -> list[dict]:
        """Discover Antigravity/Gemini, all Claude Code accounts, and all Codex accounts."""
        names = self._account_names()
        targets: list[dict] = [
            {
                "id": "gemini",
                "provider": "gemini",
                "label": "Antigravity (Gemini)",
                "shortLabel": "Gemini",
                "configPath": str(self.home / ".gemini/config/mcp_config.json"),
                "displayPath": "~/.gemini/config/mcp_config.json",
                "present": (self.home / ".gemini").exists() or bool(shutil.which("agy")),
            },
        ]

        claude_folders = list(available_claude_accounts(self.home))
        if self.home == Path.home().resolve():
            env_claude = os.environ.get("CLAUDE_CONFIG_DIR", "").strip()
            if env_claude:
                env_path = (self.home / env_claude[2:]) if env_claude.startswith("~/") else Path(env_claude)
                try:
                    if env_path.resolve().parent == self.home and env_path.name not in claude_folders:
                        claude_folders.append(env_path.name)
                except OSError:
                    pass
        for folder in claude_folders:
            key = f"claude:{folder}"
            default_label = default_account_label("claude", folder)
            custom = names.get(key)
            if folder == ".claude":
                config_path = self.home / ".claude.json"
                display_path = "~/.claude.json"
                present = config_path.exists() or (self.home / ".claude").exists() or bool(shutil.which("claude"))
            else:
                config_path = self.home / folder / ".claude.json"
                display_path = f"~/{folder}/.claude.json"
                present = config_path.exists()
            targets.append({
                "id": key,
                "provider": "claude",
                "account": folder,
                "label": custom or default_label,
                "shortLabel": custom or default_label,
                "defaultLabel": default_label,
                "configPath": str(config_path),
                "displayPath": display_path,
                "present": present,
            })

        for folder in available_codex_accounts(self.home):
            key = f"codex:{folder}"
            default_label = default_account_label("codex", folder)
            custom = names.get(key)
            config_path = self.home / folder / "config.toml"
            display_path = f"~/{folder}/config.toml"
            present = (
                (self.home / folder).exists()
                or (folder == ".codex" and bool(shutil.which("codex")))
            )
            targets.append({
                "id": key,
                "provider": "codex",
                "account": folder,
                "label": custom or default_label,
                "shortLabel": custom or default_label,
                "defaultLabel": default_label,
                "configPath": str(config_path),
                "displayPath": display_path,
                "present": present,
            })

        deduped: list[dict] = []
        seen_paths: set[str] = set()
        for item in targets:
            try:
                resolved = str(Path(item["configPath"]).resolve())
            except OSError:
                resolved = item["configPath"]
            if resolved in seen_paths:
                continue
            seen_paths.add(resolved)
            deduped.append(item)
        return deduped

    def _read_target_servers(self, target: dict) -> tuple[dict[str, dict], str | None]:
        """Return (servers_by_name, read_error) for one target."""
        path = Path(target["configPath"])
        raw = _read_bytes(path)
        if raw is None:
            return {}, None
        try:
            text = raw.decode("utf-8")
            return _parse_target_servers(target["provider"], text), None
        except (UnicodeError, edit.EditError) as exc:
            return {}, str(exc)

    def _resolve_target_filter(self, all_targets: list[dict], requested: list[str] | None) -> list[dict]:
        if not requested:
            return [t for t in all_targets if t["present"]]
        by_id = {t["id"]: t for t in all_targets}
        selected: list[dict] = []
        seen: set[str] = set()
        for token in requested:
            if token in by_id:
                matches = [by_id[token]]
            elif token in ("gemini", "claude", "codex"):
                matches = [t for t in all_targets if t["provider"] == token and t["present"]]
                if not matches:
                    matches = [t for t in all_targets if t["provider"] == token]
            else:
                valid = ", ".join(t["id"] for t in all_targets)
                raise McpStoreError(f"Unknown target '{token}'. Available targets: {valid}.")
            for item in matches:
                if item["id"] not in seen:
                    seen.add(item["id"])
                    selected.append(item)
        return selected

    def snapshot(self) -> dict:
        registry = self._read_registry()
        targets = self.discover_targets()
        target_maps: dict[str, dict[str, dict]] = {}
        target_errors: dict[str, str | None] = {}
        for target in targets:
            servers_map, err = self._read_target_servers(target)
            target_maps[target["id"]] = servers_map
            target_errors[target["id"]] = err

        managed = registry["servers"]
        all_names = sorted(set(managed) | {name for m in target_maps.values() for name in m})

        server_rows = []
        synced_count = 0
        drifted_count = 0
        conflict_count = 0
        unmanaged_count = 0

        for name in all_names:
            rec = managed.get(name)
            is_managed = rec is not None
            canonical_spec = normalize_spec(rec["spec"]) if is_managed else None
            canonical_digest = spec_digest(canonical_spec) if canonical_spec else None
            last_synced = (rec.get("lastSynced") or {}) if is_managed else {}
            desired_ids = set(rec["targets"]) if (is_managed and isinstance(rec.get("targets"), list)) else None

            instances = []
            has_missing_or_outdated = False
            has_conflict = False
            for target in targets:
                tid = target["id"]
                err = target_errors[tid]
                found_spec = target_maps[tid].get(name)
                found_digest = spec_digest(found_spec) if found_spec else None
                included = target["present"] if desired_ids is None else (tid in desired_ids)

                if err:
                    state = "error"
                    reason = err
                elif not is_managed:
                    state = "unmanaged" if found_spec else "absent"
                    reason = None
                elif not included:
                    state = "present-excluded" if found_spec else "excluded"
                    reason = None
                else:
                    unsupported = _check_target_support(target["provider"], canonical_spec)
                    if unsupported:
                        state = "unsupported"
                        reason = unsupported
                    elif found_spec is None:
                        state = "missing"
                        reason = None
                        has_missing_or_outdated = True
                    elif found_digest == canonical_digest:
                        state = "synced"
                        reason = None
                    elif last_synced.get(tid) == found_digest:
                        state = "outdated"
                        reason = None
                        has_missing_or_outdated = True
                    else:
                        state = "diverged"
                        reason = "Local config differs from Orc's store."
                        has_conflict = True

                instances.append({
                    "targetId": tid,
                    "provider": target["provider"],
                    "label": target["label"],
                    "shortLabel": target["shortLabel"],
                    "displayPath": target["displayPath"],
                    "present": target["present"],
                    "state": state,
                    "reason": reason,
                    "spec": redact_spec(found_spec),
                })

            if not is_managed:
                sync_status = "unmanaged"
                unmanaged_count += 1
            elif has_conflict:
                sync_status = "conflict"
                conflict_count += 1
            elif has_missing_or_outdated:
                sync_status = "drifted"
                drifted_count += 1
            else:
                sync_status = "synced"
                synced_count += 1

            server_rows.append({
                "name": name,
                "managed": is_managed,
                "syncStatus": sync_status,
                "spec": redact_spec(canonical_spec),
                "targets": rec.get("targets") if is_managed else None,
                "updatedAt": rec.get("updatedAt") if is_managed else None,
                "instances": instances,
            })

        return {
            "targets": targets,
            "servers": server_rows,
            "summary": {
                "total": len(server_rows),
                "managed": len(managed),
                "unmanaged": unmanaged_count,
                "synced": synced_count,
                "drifted": drifted_count,
                "conflicts": conflict_count,
            },
        }

    def detail(self, name: str) -> dict:
        clean = edit.clean_name(name)
        snap = self.snapshot()
        item = next((s for s in snap["servers"] if s["name"] == clean), None)
        if item is None:
            raise McpStoreError(f"MCP server '{clean}' not found in Orc or any configured harness.", 404, "not_found")
        return {"server": item, "targets": snap["targets"]}

    def add_server(
        self,
        name: str,
        raw_spec: dict,
        *,
        targets: list[str] | None = None,
        replace: bool = False,
    ) -> dict:
        """Register or update a server in Orc's canonical store without writing
        to any harness config."""
        clean = edit.clean_name(name)
        spec = normalize_spec(raw_spec)
        all_targets = self.discover_targets()
        target_ids = None
        if targets:
            resolved = self._resolve_target_filter(all_targets, targets)
            target_ids = [t["id"] for t in resolved]

        registry = self._read_registry()
        existing = registry["servers"].get(clean)
        if existing is not None and not replace:
            raise McpStoreError(
                f"MCP server '{clean}' is already registered in Orc. Pass --replace to update it.",
                409,
                "already_exists",
            )
        now = _utc_now()
        last_synced = dict(existing.get("lastSynced") or {}) if existing else {}
        registry["servers"][clean] = {
            "name": clean,
            "spec": spec,
            "targets": target_ids,
            "createdAt": existing.get("createdAt", now) if existing else now,
            "updatedAt": now,
            "lastSynced": last_synced,
        }
        self._write_registry(registry)
        plan = self.plan_sync(clean)
        return {
            "name": clean,
            "registered": True,
            "updated": existing is not None,
            "spec": redact_spec(spec),
            "targets": target_ids,
            "plan": plan,
        }

    def import_server(
        self,
        name: str,
        *,
        from_target: str | None = None,
        replace: bool = False,
    ) -> dict:
        """Adopt an existing server from a harness config into Orc's canonical
        store without modifying any harness config."""
        clean = edit.clean_name(name)
        all_targets = self.discover_targets()
        matches: list[tuple[dict, dict]] = []
        for target in all_targets:
            servers_map, _err = self._read_target_servers(target)
            if clean in servers_map:
                matches.append((target, servers_map[clean]))
        if not matches:
            raise McpStoreError(f"No configured harness has an MCP server named '{clean}'.", 404, "not_found")

        if from_target:
            chosen = next((pair for pair in matches if pair[0]["id"] == from_target), None)
            if chosen is None:
                found_ids = ", ".join(t["id"] for t, _ in matches)
                raise McpStoreError(
                    f"Target '{from_target}' does not have '{clean}'. Found in: {found_ids}.",
                    404,
                    "not_found",
                )
            chosen_target, chosen_spec = chosen
        else:
            digests = {spec_digest(spec) for _, spec in matches}
            if len(digests) > 1:
                found_ids = ", ".join(t["id"] for t, _ in matches)
                raise McpStoreError(
                    f"Multiple targets hold different configs for '{clean}' ({found_ids}). "
                    f"Re-run with --from <target-id>.",
                    409,
                    "conflict",
                )
            chosen_target, chosen_spec = matches[0]

        registry = self._read_registry()
        if clean in registry["servers"] and not replace:
            raise McpStoreError(
                f"MCP server '{clean}' is already registered in Orc. Pass --replace to overwrite it.",
                409,
                "already_exists",
            )
        digest = spec_digest(chosen_spec)
        last_synced = {t["id"]: digest for t, spec in matches if spec_digest(spec) == digest}
        now = _utc_now()
        registry["servers"][clean] = {
            "name": clean,
            "spec": chosen_spec,
            "targets": None,
            "createdAt": now,
            "updatedAt": now,
            "lastSynced": last_synced,
        }
        self._write_registry(registry)
        plan = self.plan_sync(clean)
        return {
            "name": clean,
            "importedFrom": chosen_target["id"],
            "spec": redact_spec(chosen_spec),
            "plan": plan,
        }

    def _compute_sync_plan(
        self,
        name: str | None = None,
        *,
        targets: list[str] | None = None,
        prefer: str | None = None,
    ) -> tuple[dict, list[dict], list[dict], dict[str, dict]]:
        registry = self._read_registry()
        all_targets = self.discover_targets()
        target_by_id = {t["id"]: t for t in all_targets}

        if name is not None:
            clean = edit.clean_name(name)
            if clean not in registry["servers"]:
                raise McpStoreError(
                    f"MCP server '{clean}' is not registered in Orc. Register it with `orc-mcps add` "
                    f"or import it with `orc-mcps import {clean}` first.",
                    404,
                    "not_found",
                )
            server_names = [clean]
        else:
            server_names = sorted(registry["servers"])

        if prefer is not None and prefer != "store" and prefer not in target_by_id:
            valid = ", ".join(["store", *target_by_id])
            raise McpStoreError(f"Unknown --prefer value '{prefer}'. Use one of: {valid}.")

        selected_targets = self._resolve_target_filter(all_targets, targets)
        target_maps: dict[str, dict[str, dict]] = {}
        target_errors: dict[str, str | None] = {}
        for target in all_targets:
            servers_map, err = self._read_target_servers(target)
            target_maps[target["id"]] = servers_map
            target_errors[target["id"]] = err

        actions: list[dict] = []
        adopted_specs: dict[str, dict] = {}

        for sname in server_names:
            rec = registry["servers"][sname]
            canonical_spec = normalize_spec(rec["spec"])
            if prefer and prefer != "store":
                if sname not in target_maps.get(prefer, {}):
                    raise McpStoreError(
                        f"Target '{prefer}' does not hold a copy of '{sname}'.",
                        404,
                        "not_found",
                    )
                canonical_spec = normalize_spec(target_maps[prefer][sname])
                adopted_specs[sname] = canonical_spec

            canonical_digest = spec_digest(canonical_spec)
            last_synced = rec.get("lastSynced") or {}
            allowed_ids = set(rec["targets"]) if isinstance(rec.get("targets"), list) else None

            for target in selected_targets:
                tid = target["id"]
                if allowed_ids is not None and targets is None and tid not in allowed_ids:
                    continue
                err = target_errors[tid]
                if err:
                    actions.append({
                        "server": sname,
                        "targetId": tid,
                        "label": target["label"],
                        "displayPath": target["displayPath"],
                        "action": "skip",
                        "reason": err,
                    })
                    continue
                unsupported = _check_target_support(target["provider"], canonical_spec)
                if unsupported:
                    actions.append({
                        "server": sname,
                        "targetId": tid,
                        "label": target["label"],
                        "displayPath": target["displayPath"],
                        "action": "skip",
                        "reason": unsupported,
                    })
                    continue

                found_spec = target_maps[tid].get(sname)
                found_digest = spec_digest(found_spec) if found_spec else None

                if found_spec is None:
                    actions.append({
                        "server": sname,
                        "targetId": tid,
                        "label": target["label"],
                        "displayPath": target["displayPath"],
                        "action": "add",
                        "reason": None,
                        "spec": redact_spec(canonical_spec),
                    })
                elif found_digest == canonical_digest:
                    actions.append({
                        "server": sname,
                        "targetId": tid,
                        "label": target["label"],
                        "displayPath": target["displayPath"],
                        "action": "noop",
                        "reason": "Already synced.",
                    })
                elif last_synced.get(tid) == found_digest or prefer is not None:
                    actions.append({
                        "server": sname,
                        "targetId": tid,
                        "label": target["label"],
                        "displayPath": target["displayPath"],
                        "action": "update",
                        "reason": (
                            f"Overwrite using --prefer {prefer}."
                            if prefer is not None and last_synced.get(tid) != found_digest
                            else "Orc store updated since last sync."
                        ),
                        "spec": redact_spec(canonical_spec),
                    })
                else:
                    actions.append({
                        "server": sname,
                        "targetId": tid,
                        "label": target["label"],
                        "displayPath": target["displayPath"],
                        "action": "conflict",
                        "reason": "Local config differs from Orc's store. Re-run with --prefer store or --prefer <target-id>.",
                    })

        return registry, all_targets, actions, adopted_specs

    def plan_sync(
        self,
        name: str | None = None,
        *,
        targets: list[str] | None = None,
        prefer: str | None = None,
    ) -> dict:
        _registry, _all_targets, actions, adopted_specs = self._compute_sync_plan(
            name, targets=targets, prefer=prefer
        )
        return {
            "dryRun": True,
            "applied": False,
            "adoptedIntoStore": sorted(adopted_specs),
            "actions": actions,
            "summary": _summarize_actions(actions),
        }

    def apply_sync(
        self,
        name: str | None = None,
        *,
        targets: list[str] | None = None,
        prefer: str | None = None,
    ) -> dict:
        registry, all_targets, actions, adopted_specs = self._compute_sync_plan(
            name, targets=targets, prefer=prefer
        )
        target_by_id = {t["id"]: t for t in all_targets}
        writes = [a for a in actions if a["action"] in ("add", "update")]
        if not writes and not adopted_specs:
            return {
                "dryRun": False,
                "applied": True,
                "undoToken": None,
                "changedTargets": [],
                "adoptedIntoStore": [],
                "actions": actions,
                "summary": _summarize_actions(actions),
            }

        # Group edits per target file so each config is read, locked, backed up, and replaced once.
        edits_by_target: dict[str, list[tuple[str, dict]]] = {}
        for item in writes:
            sname = item["server"]
            spec = adopted_specs.get(sname) or normalize_spec(registry["servers"][sname]["spec"])
            edits_by_target.setdefault(item["targetId"], []).append((sname, spec))

        token = _new_token("sync")
        backup_entries = self._apply_file_batch(
            token,
            kind="sync",
            edits_by_target=edits_by_target,
            target_by_id=target_by_id,
            registry_before=registry,
        )

        # Update canonical registry with adopted specs and lastSynced digests.
        now = _utc_now()
        for sname, spec in adopted_specs.items():
            registry["servers"][sname]["spec"] = spec
            registry["servers"][sname]["updatedAt"] = now
        for tid, pairs in edits_by_target.items():
            for sname, spec in pairs:
                rec = registry["servers"][sname]
                rec.setdefault("lastSynced", {})[tid] = spec_digest(spec)
                rec["updatedAt"] = now
        self._write_registry(registry)

        return {
            "dryRun": False,
            "applied": True,
            "undoToken": token,
            "changedTargets": sorted(edits_by_target),
            "backupCount": len(backup_entries),
            "adoptedIntoStore": sorted(adopted_specs),
            "actions": actions,
            "summary": _summarize_actions(actions),
        }

    def plan_remove(
        self,
        name: str,
        *,
        targets: list[str] | None = None,
        keep_store: bool = False,
    ) -> dict:
        clean = edit.clean_name(name)
        registry = self._read_registry()
        all_targets = self.discover_targets()
        selected_targets = self._resolve_target_filter(all_targets, targets)
        in_store = clean in registry["servers"]
        actions: list[dict] = []
        for target in selected_targets:
            servers_map, err = self._read_target_servers(target)
            if err:
                actions.append({
                    "server": clean,
                    "targetId": target["id"],
                    "label": target["label"],
                    "displayPath": target["displayPath"],
                    "action": "skip",
                    "reason": err,
                })
            elif clean in servers_map:
                actions.append({
                    "server": clean,
                    "targetId": target["id"],
                    "label": target["label"],
                    "displayPath": target["displayPath"],
                    "action": "remove",
                    "reason": None,
                })
            else:
                actions.append({
                    "server": clean,
                    "targetId": target["id"],
                    "label": target["label"],
                    "displayPath": target["displayPath"],
                    "action": "noop",
                    "reason": "Not present.",
                })
        remove_from_store = in_store and not keep_store
        if not remove_from_store and not any(a["action"] == "remove" for a in actions):
            raise McpStoreError(f"MCP server '{clean}' is not registered in Orc or present in selected targets.", 404, "not_found")
        return {
            "dryRun": True,
            "applied": False,
            "server": clean,
            "removeFromStore": remove_from_store,
            "actions": actions,
            "summary": _summarize_actions(actions),
        }

    def apply_remove(
        self,
        name: str,
        *,
        targets: list[str] | None = None,
        keep_store: bool = False,
    ) -> dict:
        plan = self.plan_remove(name, targets=targets, keep_store=keep_store)
        clean = plan["server"]
        registry = self._read_registry()
        all_targets = self.discover_targets()
        target_by_id = {t["id"]: t for t in all_targets}

        edits_by_target: dict[str, list[tuple[str, dict | None]]] = {}
        for item in plan["actions"]:
            if item["action"] == "remove":
                edits_by_target.setdefault(item["targetId"], []).append((clean, None))

        token = _new_token("remove")
        self._apply_file_batch(
            token,
            kind="remove",
            edits_by_target=edits_by_target,
            target_by_id=target_by_id,
            registry_before=registry,
        )

        if plan["removeFromStore"]:
            registry["servers"].pop(clean, None)
        elif clean in registry["servers"]:
            last_synced = registry["servers"][clean].get("lastSynced")
            if isinstance(last_synced, dict):
                for tid in edits_by_target:
                    last_synced.pop(tid, None)
        self._write_registry(registry)

        return {
            "dryRun": False,
            "applied": True,
            "server": clean,
            "removedFromStore": plan["removeFromStore"],
            "undoToken": token,
            "changedTargets": sorted(edits_by_target),
            "actions": plan["actions"],
            "summary": plan["summary"],
        }

    def _apply_file_batch(
        self,
        token: str,
        *,
        kind: str,
        edits_by_target: dict[str, list[tuple[str, dict | None]]],
        target_by_id: dict[str, dict],
        registry_before: dict,
    ) -> list[dict]:
        """Lock all target files, compute edits in memory, back up originals +
        registry, and atomically write all changed files."""
        self._ensure_root()
        backup_dir = self.backups_dir / token
        backup_dir.mkdir(parents=True, exist_ok=True)
        os.chmod(backup_dir, 0o700)

        path_to_target: dict[Path, dict] = {}
        for tid in edits_by_target:
            target = target_by_id[tid]
            path_to_target[Path(target["configPath"]).expanduser().resolve()] = target

        manifest_files: list[dict] = []
        with ExitStack() as stack:
            for path in sorted(path_to_target):
                path.parent.mkdir(parents=True, exist_ok=True)
                lock_path = path.with_name(path.name + LOCK_SUFFIX)
                lock_handle = stack.enter_context(open(lock_path, "a", encoding="utf-8"))
                fcntl.flock(lock_handle.fileno(), fcntl.LOCK_EX)
                if path_to_target[path]["provider"] == "claude":
                    _wait_for_claude(path)

            planned: dict[Path, tuple[bytes | None, bytes, int]] = {}
            for path, target in path_to_target.items():
                was = _read_bytes(path)
                try:
                    text = (was or b"").decode("utf-8")
                except UnicodeError as exc:
                    raise McpStoreError(f"Could not decode {path.name} as UTF-8.") from exc
                updated = text
                for sname, spec in edits_by_target[target["id"]]:
                    try:
                        updated = _apply_target_edit(target["provider"], updated, sname, spec)
                    except edit.EditError as exc:
                        raise McpStoreError(str(exc)) from exc
                if updated != text:
                    mode = (os.stat(path).st_mode & 0o777) if was is not None else 0o600
                    planned[path] = (was, updated.encode("utf-8"), mode)

            # Verify no concurrent write happened while computing edits.
            for path, (was, _updated, _mode) in planned.items():
                if _read_bytes(path) != was:
                    raise McpStoreError(f"{path.name} changed while Orc was saving. Try again.", 409, "concurrent_edit")

            # Save registry snapshot + every target file backup before writing.
            registry_existed = self.registry_path.exists()
            registry_bytes = _read_bytes(self.registry_path)
            if registry_bytes is not None:
                _atomic_write_bytes(backup_dir / "registry.json.bak", registry_bytes, mode=0o600)

            for idx, (path, (was, _updated, mode)) in enumerate(planned.items()):
                bak_name = f"file-{idx:03d}.bak"
                if was is not None:
                    _atomic_write_bytes(backup_dir / bak_name, was, mode=0o600)
                manifest_files.append({
                    "path": str(path),
                    "existed": was is not None,
                    "backupFile": bak_name if was is not None else None,
                    "mode": mode,
                })

            manifest = {
                "token": token,
                "kind": kind,
                "createdAt": _utc_now(),
                "registry": {
                    "path": str(self.registry_path),
                    "existed": registry_existed,
                    "backupFile": "registry.json.bak" if registry_bytes is not None else None,
                },
                "files": manifest_files,
            }
            _atomic_write_json(backup_dir / "manifest.json", manifest, mode=0o600)

            for path, (_was, updated, mode) in planned.items():
                _atomic_write_bytes(path, updated, mode=mode)

        self._prune_old_backups()
        return manifest_files

    def _prune_old_backups(self) -> None:
        if not self.backups_dir.is_dir():
            return
        dirs = sorted(p for p in self.backups_dir.iterdir() if p.is_dir())
        for old in dirs[: max(0, len(dirs) - MAX_BACKUPS)]:
            shutil.rmtree(old, ignore_errors=True)

    def list_backups(self, limit: int = 10) -> list[dict]:
        if not self.backups_dir.is_dir():
            return []
        entries: list[dict] = []
        for path in self.backups_dir.iterdir():
            if not path.is_dir():
                continue
            manifest_path = path / "manifest.json"
            if not manifest_path.is_file():
                continue
            try:
                manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError):
                continue
            token = manifest.get("token")
            if not isinstance(token, str) or not UNDO_TOKEN_RE.fullmatch(token):
                continue
            entries.append({
                "token": token,
                "kind": manifest.get("kind") or "sync",
                "createdAt": manifest.get("createdAt") or "",
                "fileCount": len(manifest.get("files") or []),
            })
        entries.sort(key=lambda item: (item["createdAt"], item["token"]), reverse=True)
        return entries[: max(0, limit)]

    def undo(self, token: str) -> dict:
        if not isinstance(token, str) or not UNDO_TOKEN_RE.fullmatch(token.strip()):
            raise McpStoreError("Invalid undo token.", 400, "invalid_token")
        clean_token = token.strip()
        backup_dir = self.backups_dir / clean_token
        manifest_path = backup_dir / "manifest.json"
        if not manifest_path.is_file():
            raise McpStoreError(f"Undo token '{clean_token}' not found.", 404, "not_found")
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        file_entries = manifest.get("files") or []

        paths = [Path(entry["path"]) for entry in file_entries]
        restored: list[str] = []
        with ExitStack() as stack:
            for path in sorted(paths):
                path.parent.mkdir(parents=True, exist_ok=True)
                lock_path = path.with_name(path.name + LOCK_SUFFIX)
                lock_handle = stack.enter_context(open(lock_path, "a", encoding="utf-8"))
                fcntl.flock(lock_handle.fileno(), fcntl.LOCK_EX)

            for entry in file_entries:
                path = Path(entry["path"])
                if entry["existed"]:
                    bak = backup_dir / entry["backupFile"]
                    _atomic_write_bytes(path, bak.read_bytes(), mode=entry.get("mode", 0o600))
                else:
                    path.unlink(missing_ok=True)
                restored.append(str(path))

        reg_info = manifest.get("registry") or {}
        if reg_info.get("existed") and reg_info.get("backupFile"):
            reg_bak = backup_dir / reg_info["backupFile"]
            if reg_bak.is_file():
                _atomic_write_bytes(self.registry_path, reg_bak.read_bytes(), mode=0o600)
        elif reg_info and not reg_info.get("existed"):
            self.registry_path.unlink(missing_ok=True)

        return {
            "undone": clean_token,
            "restoredFiles": restored,
        }


def _summarize_actions(actions: list[dict]) -> dict:
    counts = {"add": 0, "update": 0, "remove": 0, "noop": 0, "conflict": 0, "skip": 0}
    for item in actions:
        act = item.get("action")
        if act in counts:
            counts[act] += 1
    return counts
