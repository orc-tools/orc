"""HTTP routes for Orc's Settings -> MCP servers tab."""
from __future__ import annotations

import json
from pathlib import Path
import re
import threading
from urllib.parse import unquote

import mcp_store

PREFIX = "/api/mcps"
BODY_LIMIT = 256 * 1024
SERVER_ROUTE_RE = re.compile(
    r"/api/mcps/servers/([^/]+)(/import|/sync/plan|/sync/apply|/remove/plan|/remove/apply)?"
)


def _only(data: dict, *allowed: str) -> None:
    unknown = sorted(set(data) - set(allowed))
    if unknown:
        raise mcp_store.McpStoreError("Unknown fields: %s." % ", ".join(unknown))


def _can_manage(handler) -> bool:
    checker = getattr(handler, "_secret_entry_local", None)
    if callable(checker):
        if checker():
            return True
        mcp_scope = getattr(handler, "_mcp_has_scope", None)
        return bool(callable(mcp_scope) and mcp_scope("orc:admin"))
    return True


def _optional_str_list(value, field: str) -> list[str] | None:
    if value is None:
        return None
    if not isinstance(value, list) or not all(isinstance(item, str) for item in value):
        raise mcp_store.McpStoreError(f"'{field}' must be a list of strings.")
    return value or None


class Service:
    mcp_store = mcp_store

    def __init__(self, context: dict):
        self.context = context
        self._lock = threading.Lock()
        self._store: mcp_store.McpStore | None = None
        self._store_key: tuple[str, str] | None = None

    def _resolve_paths(self) -> tuple[Path, Path]:
        if "config_dir" in self.context and callable(self.context["config_dir"]):
            cfg = Path(self.context["config_dir"]()).resolve()
        elif "config_dir" in self.context and self.context["config_dir"]:
            cfg = Path(self.context["config_dir"]).resolve()
        else:
            cfg = (Path(self.context.get("home") or Path.home()) / ".orc").resolve()

        if "home_dir" in self.context and callable(self.context["home_dir"]):
            home = Path(self.context["home_dir"]()).resolve()
        elif "home_dir" in self.context and self.context["home_dir"]:
            home = Path(self.context["home_dir"]).resolve()
        elif cfg.name == ".orc":
            home = cfg.parent
        else:
            home = Path(self.context.get("home") or Path.home()).resolve()
        return cfg, home

    def store(self) -> mcp_store.McpStore:
        cfg, home = self._resolve_paths()
        key = (str(cfg), str(home))
        with self._lock:
            if self._store is None or self._store_key != key:
                self._store = mcp_store.McpStore(cfg, home)
                self._store_key = key
            return self._store

    def _decorated_snapshot(self, store: mcp_store.McpStore, handler) -> dict:
        return {
            **store.snapshot(),
            "recentBackups": store.list_backups(),
            "canManage": _can_manage(handler),
        }

    def handle(self, handler, method: str, path: str) -> bool:
        if not (path == PREFIX or path.startswith(PREFIX + "/")) or method not in ("GET", "POST"):
            return False
        if method == "POST" and not _can_manage(handler):
            handler.json_error(403, "Manage MCP servers in Orc on this machine.", False)
            return True

        try:
            if method == "GET":
                status, payload = self._get(path, handler)
            else:
                data = handler.read_json_object(BODY_LIMIT)
                if data is None:
                    raise mcp_store.McpStoreError("Send a JSON object.")
                status, payload = self._post(path, data, handler)
        except mcp_store.McpStoreError as error:
            status, payload = error.status, error.payload()
        except OSError as error:
            reason = error.strerror or str(error)
            status, payload = 503, {"error": f"MCP servers are unavailable: {reason}", "code": "unavailable"}

        if status is None:
            status, payload = 404, {"error": "Not found.", "code": "not_found"}
        handler._respond(
            status,
            json.dumps(payload).encode("utf-8"),
            "application/json",
            {"Cache-Control": "no-store"},
        )
        return True

    def _get(self, path: str, handler) -> tuple[int | None, dict | None]:
        store = self.store()
        if path == PREFIX:
            return 200, self._decorated_snapshot(store, handler)
        match = SERVER_ROUTE_RE.fullmatch(path)
        if match and not match[2]:
            name = unquote(match[1])
            detail = store.detail(name)
            detail["recentBackups"] = store.list_backups()
            detail["canManage"] = _can_manage(handler)
            return 200, detail
        return None, None

    def _post(self, path: str, data: dict, handler) -> tuple[int | None, dict | None]:
        store = self.store()

        if path == PREFIX + "/servers":
            _only(data, "name", "spec", "targets", "replace")
            if not isinstance(data.get("name"), str):
                raise mcp_store.McpStoreError("Server name is required.")
            if not isinstance(data.get("spec"), dict):
                raise mcp_store.McpStoreError("Server spec must be an object.")
            result = store.add_server(
                data["name"],
                data["spec"],
                targets=_optional_str_list(data.get("targets"), "targets"),
                replace=bool(data.get("replace")),
            )
            return 200, {**result, "snapshot": self._decorated_snapshot(store, handler)}

        if path == PREFIX + "/sync/plan":
            _only(data, "targets", "prefer")
            prefer = data.get("prefer")
            if prefer is not None and not isinstance(prefer, str):
                raise mcp_store.McpStoreError("'prefer' must be a string.")
            plan = store.plan_sync(
                None,
                targets=_optional_str_list(data.get("targets"), "targets"),
                prefer=prefer or None,
            )
            return 200, plan

        if path == PREFIX + "/sync/apply":
            _only(data, "targets", "prefer")
            prefer = data.get("prefer")
            if prefer is not None and not isinstance(prefer, str):
                raise mcp_store.McpStoreError("'prefer' must be a string.")
            result = store.apply_sync(
                None,
                targets=_optional_str_list(data.get("targets"), "targets"),
                prefer=prefer or None,
            )
            return 200, {**result, "snapshot": self._decorated_snapshot(store, handler)}

        if path == PREFIX + "/undo":
            _only(data, "token")
            result = store.undo(data.get("token"))
            return 200, {**result, "snapshot": self._decorated_snapshot(store, handler)}

        match = SERVER_ROUTE_RE.fullmatch(path)
        if not match or not match[2]:
            return None, None
        name, action = unquote(match[1]), match[2]

        if action == "/import":
            _only(data, "fromTarget", "replace")
            from_target = data.get("fromTarget")
            if from_target is not None and not isinstance(from_target, str):
                raise mcp_store.McpStoreError("'fromTarget' must be a string.")
            result = store.import_server(
                name,
                from_target=from_target or None,
                replace=bool(data.get("replace")),
            )
            return 200, {**result, "snapshot": self._decorated_snapshot(store, handler)}

        if action == "/sync/plan":
            _only(data, "targets", "prefer")
            prefer = data.get("prefer")
            if prefer is not None and not isinstance(prefer, str):
                raise mcp_store.McpStoreError("'prefer' must be a string.")
            plan = store.plan_sync(
                name,
                targets=_optional_str_list(data.get("targets"), "targets"),
                prefer=prefer or None,
            )
            return 200, plan

        if action == "/sync/apply":
            _only(data, "targets", "prefer")
            prefer = data.get("prefer")
            if prefer is not None and not isinstance(prefer, str):
                raise mcp_store.McpStoreError("'prefer' must be a string.")
            result = store.apply_sync(
                name,
                targets=_optional_str_list(data.get("targets"), "targets"),
                prefer=prefer or None,
            )
            return 200, {**result, "snapshot": self._decorated_snapshot(store, handler)}

        if action == "/remove/plan":
            _only(data, "targets", "keepStore")
            plan = store.plan_remove(
                name,
                targets=_optional_str_list(data.get("targets"), "targets"),
                keep_store=bool(data.get("keepStore")),
            )
            return 200, plan

        if action == "/remove/apply":
            _only(data, "targets", "keepStore")
            result = store.apply_remove(
                name,
                targets=_optional_str_list(data.get("targets"), "targets"),
                keep_store=bool(data.get("keepStore")),
            )
            return 200, {**result, "snapshot": self._decorated_snapshot(store, handler)}

        return None, None


def activate(context: dict) -> Service:
    return Service(context)
