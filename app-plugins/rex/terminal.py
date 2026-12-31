"""Rex in Orc's terminal slot (ui/terminal_provider.py).

Orc keeps one Rex session for each scope it opens a terminal for, a run or a
project's root, and calls it a workspace as it does herdr's: the session's id
is the workspace's id. Each of the session's windows is a tab, one shell
block in it, so a tab's id is its window's id and its pane is that block.
Rex.app attaches to every session, so the same tabs show there, and tabs
opened or closed there show in Orc.

Rex has no client that runs in a terminal, as herdr's TUI does, so `client()`
returns a `RexClient`: a stand-in for `run_terminal.Shell` that streams the
focused workspace's active tab to the browser and types into it. Which
workspace has focus is Orc's own choice, kept in `~/.orc/rex/sessions.json`
with the sessions Orc made; Rex keeps which tab each session shows.
"""
from __future__ import annotations

import json
import os
import queue
import subprocess
import threading
import time
import uuid

import run_terminal

from . import rex_api

# What the panel needs to know about Rex's client: Orc draws the tab row
# itself, the mouse selects text as in a plain shell, closing the last tab
# ends only its workspace, and the tabs can open in Rex.app.
PANEL = {"id": "rex", "label": "Rex", "drawsTabRow": False, "ownsMouse": False, "endsWithLastTab": False,
         "opensApp": True}
SESSION_NAME = "rex"
EMPTY_STATE = {"tabs": [], "focusedTabId": None, "sessionTabs": 0, "focusedWorkspaceId": None, "workspaces": []}


def _empty_state():
    """A copy of EMPTY_STATE whose lists are the caller's own."""
    return {key: list(value) if isinstance(value, list) else value for key, value in EMPTY_STATE.items()}
MAX_LABEL = 40
# What the browser's terminal is sent before a tab's screen: a full reset.
RESET = b"\x1bc"
# A replay buffer past this is rebuilt from Rex's screen, not trimmed.
REPLAY_LIMIT = 1024 * 1024
# format replies in parts no larger than this.
FORMAT_PART = 900_000
# Never draw more of a tab's history than this into the browser at once.
FORMAT_LIMIT = 8 * 1024 * 1024
# Agent statuses the panel shows, most urgent first. Rex's 'error' needs the
# person as 'blocked' does.
STATUS_ORDER = ("blocked", "working", "done", "idle")
_RECONNECT_SECONDS = 5.0


class RexProviderError(run_terminal.ProviderError):
    pass


class RexCommandUnconfirmed(RexProviderError, run_terminal.CommandUnconfirmed):
    def __init__(self, message, tab_id, pane_id):
        run_terminal.CommandUnconfirmed.__init__(self, message, tab_id, pane_id)


def provider(orc_dir):
    return RexProvider(orc_dir)


def _short(label):
    label = " ".join((label or "").split())
    return label[:MAX_LABEL - 1].rstrip() + "…" if len(label) > MAX_LABEL else label


def _status(records):
    """The most urgent of a block's reported states, or "unknown"."""
    states = {("blocked" if state == "error" else state) for state in records.values()}
    return next((state for state in STATUS_ORDER if state in states), "unknown")


def _blocks(window):
    for layer in window.get("layers") or []:
        for block in layer.get("blocks") or []:
            if block.get("block_id"):
                yield block


def _window_block(window):
    """The block a tab shows: its focused block, else its first."""
    focused = window.get("focused_block_id")
    blocks = [block["block_id"] for block in _blocks(window)]
    return focused if focused in blocks else (blocks[0] if blocks else None)


def _idle(process):
    """Whether a terminal's foreground is its shell at the prompt. On macOS
    the terminal starts `login`, which starts the shell, so the shell at its
    prompt has `login` as its only ancestor."""
    foreground, child = process.get("foreground"), process.get("child")
    if not foreground or not child:
        return False
    if foreground.get("pid") == child.get("pid"):
        return True
    ancestors = process.get("ancestors") or []
    return len(ancestors) == 1 and ancestors[0].get("pid") == child.get("pid")


def _is_dev_log_tail(window, process):
    """Fallback for pre-existing dev server log tabs opened before logTabs existed."""
    return (window.get("label") == "dev server"
            and isinstance(process, dict)
            and ((process.get("foreground") or {}).get("name") or "").lower() == "tail")


class RexProvider:
    id = "rex"
    panel = PANEL

    def __init__(self, orc_dir, environ=None):
        self.orc_dir = orc_dir
        self.environ = os.environ if environ is None else environ
        self.lock = threading.RLock()
        self.control = None
        self.views = {}  # session id -> session.view
        self.status = {}  # block id -> {record id: state}
        self.registry = None
        self.client_shell = None
        self.last_state = None
        self.last_attempt = -_RECONNECT_SECONDS
        self.connect_lock = threading.Lock()

    # The slot's plumbing.

    def available(self):
        """Rex is installed. A stat only: the panel asks on every poll."""
        return rex_api.binary(self.environ) is not None

    def session_name(self):
        return SESSION_NAME

    def shutdown(self):
        with self.lock:
            control, self.control = self.control, None
            shell, self.client_shell = self.client_shell, None
        if shell:
            shell.close()
        if control:
            control.close()

    # The registry of Orc's sessions.

    def registry_path(self):
        return os.path.join(self.orc_dir, "rex", "sessions.json")

    def _registry(self):
        if self.registry is None:
            try:
                with open(self.registry_path(), encoding="utf-8") as f:
                    data = json.load(f)
            except (OSError, ValueError):
                data = {}
            scopes = data.get("scopes") if isinstance(data, dict) else None
            scopes = {scope: entry for scope, entry in (scopes or {}).items()
                      if isinstance(entry, dict) and isinstance(entry.get("sessionId"), str)}
            focused = data.get("focused") if isinstance(data, dict) else None
            self.registry = {"scopes": scopes, "focused": focused if focused in scopes else None}
        return self.registry

    def _save_registry(self):
        path = self.registry_path()
        os.makedirs(os.path.dirname(path), exist_ok=True)
        temporary = "%s.%s.tmp" % (path, uuid.uuid4().hex)
        with open(temporary, "w", encoding="utf-8") as f:
            json.dump(self.registry, f, indent=2)
        os.replace(temporary, path)

    def _scope_of(self, session_id):
        return next((scope for scope, entry in self._registry()["scopes"].items()
                     if entry["sessionId"] == session_id), None)

    def _forget_session(self, session_id):
        registry = self._registry()
        scope = self._scope_of(session_id)
        if scope:
            del registry["scopes"][scope]
            if registry["focused"] == scope:
                registry["focused"] = next(iter(registry["scopes"]), None)
            self._save_registry()
        view = self.views.pop(session_id, None)
        for window in (view or {}).get("windows") or []:
            for block in _blocks(window):
                self.status.pop(block["block_id"], None)

    # The control connection.

    def _connect(self, start):
        """The control connection, opening it when Rex's server answers, or
        starting the server first when `start`. None while Rex is not running
        and `start` is false."""
        with self.lock:
            if self.control is not None and self.control.alive:
                return self.control
        with self.connect_lock:
            with self.lock:
                if self.control is not None and self.control.alive:
                    return self.control
            path = rex_api.socket_path(self.environ)
            if start:
                rex_api.ensure_server(rex_api.binary(self.environ), path)
            elif not rex_api.server_answers(path):
                return None
            made = []
            control = rex_api.Control(path, on_event=self._event, on_lost=lambda: made and self._lost(made[0]))
            made.append(control)
            listed = {item["session_id"] for item in control.call("session.list").get("sessions") or []}
            views = {}
            with self.lock:
                wanted = [entry["sessionId"] for entry in self._registry()["scopes"].values()]
            for session_id in wanted:
                if session_id in listed:
                    try:
                        views[session_id] = _attach(control, session_id)
                    except rex_api.RexError:
                        pass
            with self.lock:
                self.control = control
                self.views = views
                for session_id in wanted:
                    if session_id not in views:
                        self._forget_session(session_id)
            for view in views.values():
                self._read_statuses(control, view)
            self._changed()
            return control

    def _require(self, start=True):
        try:
            control = self._connect(start)
        except rex_api.RexError as error:
            raise RexProviderError(str(error)) from error
        if control is None:
            raise RexProviderError("Rex is not running")
        return control

    def _lost(self, control):
        with self.lock:
            if self.control is not control:
                return
            self.control = None
            self.views = {}
            self.status = {}
            shell, self.client_shell = self.client_shell, None
        if shell:
            shell.close()

    def _read_statuses(self, control, view):
        session_id = view.get("session_id")
        for window in view.get("windows") or []:
            for block in _blocks(window):
                try:
                    records = control.block("program_status", session_id, block["block_id"]).get("records") or []
                except rex_api.RexError:
                    continue
                with self.lock:
                    self.status[block["block_id"]] = {record.get("id", ""): record.get("state") for record in records}

    def _refresh_view(self, session_id):
        control = self.control
        if control is None:
            return
        try:
            view = control.call("session.view", {"session_id": session_id})
        except rex_api.RexError as error:
            if error.code == "session_not_found":
                with self.lock:
                    self._forget_session(session_id)
            return
        with self.lock:
            if session_id in self.views and view.get("revision", 0) >= self.views[session_id].get("revision", -1):
                self.views[session_id] = view

    def _event(self, event):
        kind, payload = event.get("type"), event.get("payload") or {}
        if kind == "session_destroyed":
            with self.lock:
                self._forget_session(payload.get("session_id") or (payload.get("session") or {}).get("session_id"))
        elif kind == "session_event":
            session_id, inner = payload.get("session_id"), payload.get("event") or {}
            name, fields = inner.get("type"), inner.get("payload") or {}
            with self.lock:
                known = session_id in self.views
                held = self.views.get(session_id, {}).get("revision", -1)
            if not known:
                return
            if name == "session_destroyed":
                with self.lock:
                    self._forget_session(session_id)
            elif name == "session_view_changed" and fields.get("revision", 0) > held:
                self._refresh_view(session_id)
            elif name == "block_event" and fields.get("name") == "program_status_changed":
                status = fields.get("payload") or {}
                with self.lock:
                    records = self.status.setdefault(fields.get("block_id"), {})
                    if status.get("record"):
                        records[status.get("id", "")] = status["record"].get("state")
                    else:
                        records.pop(status.get("id", ""), None)
            elif name == "block_closed":
                with self.lock:
                    self.status.pop(fields.get("block_id"), None)
            elif name == "block_owner_changed":
                shell = self.client_shell
                if shell and fields.get("block_id") == shell.block_id:
                    shell.owner_changed(fields.get("owner"))
                return
            else:
                return
        else:
            return
        self._changed()

    # State, as herdr's provider reports it.

    def _state(self):
        registry = self._registry()
        focused = registry["focused"]
        workspaces, tabs, focused_tab, session_tabs, focused_id = [], [], None, 0, None
        for scope, entry in registry["scopes"].items():
            view = self.views.get(entry["sessionId"])
            if view is None:
                continue
            windows = view.get("windows") or []
            session_tabs += len(windows)
            statuses = [_status(self.status.get(_window_block(window)) or {}) for window in windows]
            workspaces.append({
                "id": entry["sessionId"], "label": entry.get("label") or view.get("label") or "",
                "focused": scope == focused, "tabCount": len(windows), "scope": scope,
                "project": entry.get("project"),
                "agentStatus": next((state for state in STATUS_ORDER if state in statuses), "unknown")})
            if scope == focused:
                focused_id = entry["sessionId"]
                focused_tab = view.get("active_window_id")
                for number, (window, status) in enumerate(zip(windows, statuses), 1):
                    tabs.append({"id": window["window_id"], "number": number,
                                 "label": window.get("label") or str(number),
                                 "focused": window["window_id"] == focused_tab, "agentStatus": status,
                                 "paneCount": sum(1 for _ in _blocks(window))})
        return {"tabs": tabs, "focusedTabId": focused_tab if tabs else None, "sessionTabs": session_tabs,
                "focusedWorkspaceId": focused_id, "workspaces": workspaces}

    def _target(self):
        """(session id, block id) the client shows: the focused workspace's active tab."""
        registry = self._registry()
        entry = registry["scopes"].get(registry["focused"]) if registry["focused"] else None
        view = self.views.get(entry["sessionId"]) if entry else None
        if not view:
            return None
        windows = view.get("windows") or []
        window = next((item for item in windows if item["window_id"] == view.get("active_window_id")),
                      windows[0] if windows else None)
        block = _window_block(window) if window else None
        return (entry["sessionId"], block) if block else None

    def _changed(self):
        with self.lock:
            state = self._state()
            target = self._target()
            shell = self.client_shell
            changed = state != self.last_state
            self.last_state = state
        if shell:
            if changed:
                shell.publish_tabs(state)
            shell.follow(target)

    def current_tabs(self):
        """(running, state) from what Orc holds, without starting Rex. It
        opens the connection when Rex's server runs and Orc has sessions in
        it, at most every few seconds while that fails."""
        with self.lock:
            connected = self.control is not None and self.control.alive
            wanted = bool(self._registry()["scopes"])
        if not connected and wanted and time.monotonic() - self.last_attempt > _RECONNECT_SECONDS:
            self.last_attempt = time.monotonic()
            try:
                connected = self._connect(start=False) is not None
            except rex_api.RexError:
                connected = False
        with self.lock:
            if not connected:
                return False, _empty_state()
            state = self._state()
        return bool(state["workspaces"]), state

    # The panel's client.

    def client(self, cwd):
        self._require(start=True)
        with self.lock:
            shell = self.client_shell
            if shell is None or shell.closed:
                shell = self.client_shell = RexClient(self)
            state, target = self._state(), self._target()
        shell.publish_tabs(state)
        shell.follow(target)
        return shell

    # Workspaces and tabs.

    def _new_window(self, control, session_id, cwd, label=None, env=None, focus=True):
        options = {"cwd": cwd}
        if env:
            options["env"] = {str(key): str(value) for key, value in env.items()}
        block = {"flavor": rex_api.SHELL_FLAVOR, "options": options}
        payload = {"session_id": session_id, "layout": {"block": block}, "focus": bool(focus)}
        label = _short(label) or os.path.basename(self.environ.get("SHELL") or "") or None
        if label:
            payload["window_label"] = label
        made = control.call("session.new_window", payload)
        window, block_id = made["window_id"], made["block_ids"][0]
        self._refresh_view(session_id)
        return window, block_id

    def ensure_workspace(self, scope, cwd, label=None, project=None, focus=True):
        control = self._require(start=True)
        label = _short(label) or os.path.basename(cwd.rstrip(os.sep)) or scope
        try:
            with self.lock:
                entry = self._registry()["scopes"].get(scope)
                session_id = entry["sessionId"] if entry and entry["sessionId"] in self.views else None
            if session_id is None:
                session_id = control.call("session.create", {"label": label})["session_id"]
                view = _attach(control, session_id)
                with self.lock:
                    self.views[session_id] = view
                    self._registry()["scopes"][scope] = {"sessionId": session_id, "label": label,
                                                         "project": project}
                    self._save_registry()
                self._new_window(control, session_id, cwd)
            else:
                if entry.get("label") != label:
                    control.call("session.set_label", {"session_id": session_id, "label": label})
                with self.lock:
                    empty = not (self.views.get(session_id) or {}).get("windows")
                    entry.update(label=label, project=project)
                    self._save_registry()
                if empty:
                    # Rex keeps a session whose last window closed in Rex.app.
                    self._new_window(control, session_id, cwd)
            if focus:
                with self.lock:
                    self._registry()["focused"] = scope
                    self._save_registry()
        except rex_api.RexError as error:
            raise RexProviderError(str(error)) from error
        self._changed()
        return session_id

    def run_command(self, scope, cwd, command, label, env=None, workspace_label=None, project=None, enter=True):
        """(tab id, pane id) of a new tab in the scope's workspace, its shell
        running `command` when given, or with it typed and not run when
        `enter` is false. The workspace comes into focus, as herdr's does."""
        session_id = self.ensure_workspace(scope, cwd, workspace_label, project, focus=True)
        control = self._require()
        try:
            window, block = self._new_window(control, session_id, cwd, label, env)
        except rex_api.RexError as error:
            raise RexProviderError(str(error)) from error
        self._changed()
        if command:
            def send(text):
                control.block("write", session_id, block, {"data": text})

            def shell_pid():
                try:
                    return (control.block("process", session_id, block).get("child") or {}).get("pid")
                except rex_api.RexError:
                    return None
            try:
                if not run_terminal.send_to_tab(shell_pid, lambda: self.read_pane(block, 5), send, command, enter):
                    raise run_terminal.PasteRefused("the shell does not hold a paste", window, block)
            except (rex_api.RexError, RexProviderError) as error:
                raise RexCommandUnconfirmed(str(error), window, block) from error
        return window, block

    def _remember_log_tab(self, scope, window_id):
        if not window_id:
            return
        with self.lock:
            entry = self._registry()["scopes"].get(scope)
            if not entry:
                return
            log_tabs = entry.setdefault("logTabs", [])
            if window_id not in log_tabs:
                log_tabs.append(window_id)
                self._save_registry()

    def ensure_log_tab(self, scope, cwd, log_path, label, workspace_label=None, project=None):
        """A tab following `log_path`, such as a dev server's log, opened once
        per workspace and behind the tab on screen: Orc keeps running the
        server, and the tab shows what it writes. (tab id, pane id)."""
        label = _short(label)
        session_id = self.ensure_workspace(scope, cwd, workspace_label, project, focus=False)
        with self.lock:
            view = self.views.get(session_id) or {}
            found = next((window for window in view.get("windows") or [] if window.get("label") == label), None)
        if found:
            self._remember_log_tab(scope, found["window_id"])
            return found["window_id"], _window_block(found)
        control = self._require()
        try:
            window, block = self._new_window(control, session_id, cwd, label, focus=False)
        except rex_api.RexError as error:
            raise RexProviderError(str(error)) from error
        self._remember_log_tab(scope, window)
        self._changed()
        try:
            control.block("write", session_id, block, {"data": "tail -n 2000 -F %s\r" % _quote(log_path)})
        except rex_api.RexError as error:
            raise RexCommandUnconfirmed(str(error), window, block) from error
        return window, block

    def _owner(self, tab_id=None, block_id=None):
        """(session id, window) holding a tab or a block, reading Rex's views
        again when Orc's are out of date, as after a restart."""
        for attempt in (0, 1):
            with self.lock:
                for session_id, view in self.views.items():
                    for window in view.get("windows") or []:
                        if window["window_id"] == tab_id or (block_id and any(
                                block["block_id"] == block_id for block in _blocks(window))):
                            return session_id, window
                sessions = list(self.views)
            if attempt == 0:
                for session_id in sessions:
                    self._refresh_view(session_id)
        raise RexProviderError("Rex has no such tab")

    def create_tab(self, workspace, cwd, label=None):
        control = self._require()
        try:
            result = self._new_window(control, workspace, cwd, label)
        except rex_api.RexError as error:
            raise RexProviderError(str(error)) from error
        self._changed()
        return result

    def focus_workspace(self, workspace_id):
        with self.lock:
            scope = self._scope_of(workspace_id)
            if scope is None:
                raise RexProviderError("Rex has no such workspace")
            self._registry()["focused"] = scope
            self._save_registry()
        self._changed()

    def focus_tab(self, tab_id):
        control = self._require()
        session_id, _ = self._owner(tab_id)
        try:
            control.call("session.focus_window", {"session_id": session_id, "window_id": tab_id})
        except rex_api.RexError as error:
            raise RexProviderError(str(error)) from error
        self._refresh_view(session_id)
        self._changed()

    def rename_tab(self, tab_id, label):
        control = self._require()
        session_id, _ = self._owner(tab_id)
        try:
            control.call("session.set_window_label", {"session_id": session_id, "window_id": tab_id,
                                                      "label": label})
        except rex_api.RexError as error:
            raise RexProviderError(str(error)) from error
        self._refresh_view(session_id)
        self._changed()

    def close_tab(self, tab_id):
        """Closes a tab. Rex keeps a session whose last window closed, so the
        workspace's last tab closes the workspace too, and says "workspace"."""
        control = self._require()
        session_id, _ = self._owner(tab_id)
        with self.lock:
            last = len(self.views.get(session_id, {}).get("windows") or []) <= 1
        if last:
            return self.close_workspace(session_id)
        try:
            control.call("session.close_window", {"session_id": session_id, "window_id": tab_id})
        except rex_api.RexError as error:
            raise RexProviderError(str(error)) from error
        self._refresh_view(session_id)
        self._changed()
        return None

    def close_tab_only(self, tab_id):
        self.close_tab(tab_id)

    def close_workspace(self, workspace_id):
        control = self._require()
        try:
            control.call("session.destroy", {"session_id": workspace_id})
        except rex_api.RexError as error:
            if error.code != "session_not_found":
                raise RexProviderError(str(error)) from error
        with self.lock:
            self._forget_session(workspace_id)
        self._changed()
        return "workspace"

    def close_scope(self, scope):
        with self.lock:
            entry = self._registry()["scopes"].get(scope)
        if entry:
            self.close_workspace(entry["sessionId"])

    def busy(self, tab_id=None, workspace_id=None, *, ignore_log_tabs=False):
        """Whether a terminal of the tab, or of any tab in the workspace, runs
        something besides its shell. True when Rex cannot say."""
        try:
            control = self._require(start=False)
            log_tabs = set()
            if workspace_id:
                session_id = workspace_id
                with self.lock:
                    windows = list((self.views.get(workspace_id) or {}).get("windows") or [])
                    if ignore_log_tabs:
                        entry = next((e for e in self._registry()["scopes"].values()
                                      if isinstance(e, dict) and e.get("sessionId") == workspace_id), None)
                        log_tabs = set((entry or {}).get("logTabs") or ())
            else:
                session_id, window = self._owner(tab_id)
                windows = [window]
            for window in windows:
                if ignore_log_tabs and window.get("window_id") in log_tabs:
                    continue
                for block in _blocks(window):
                    proc = control.block("process", session_id, block["block_id"])
                    if not _idle(proc):
                        if ignore_log_tabs and workspace_id and not log_tabs and _is_dev_log_tail(window, proc):
                            continue
                        return True
        except (rex_api.RexError, run_terminal.ProviderError, KeyError):
            return True
        return False

    def read_pane(self, pane_id, lines):
        control = self._require(start=False)
        session_id, _ = self._owner(block_id=pane_id)
        try:
            text = control.block("format", session_id, pane_id, {"format": "text", "trim": True, "unwrap": True,
                                                                  "max_bytes": FORMAT_PART})
        except rex_api.RexError as error:
            raise RexProviderError(str(error)) from error
        content = text.get("content") or ""
        if text.get("id") is not None:
            content = self._read_rest(control, session_id, pane_id, text, content.encode()).decode(
                "utf-8", errors="replace")
        return "\n".join(content.splitlines()[-lines:])

    def pane_exists(self, pane_id):
        try:
            self._require(start=False)
            self._owner(block_id=pane_id)
        except run_terminal.ProviderError:
            return False
        return True

    def _read_rest(self, control, session_id, block_id, first, content):
        """The whole of a format reply that came in parts, keeping its last
        FORMAT_LIMIT bytes."""
        parts = [content]
        offset, total = len(content), first.get("total") or 0
        while offset < total:
            more = control.block("blob_read", session_id, block_id,
                                 {"id": first["id"], "offset": offset, "max_bytes": FORMAT_PART})
            chunk = (more.get("content") or "").encode()
            if not chunk:
                break
            parts.append(chunk)
            offset += len(chunk)
        data = b"".join(parts)
        return data[-FORMAT_LIMIT:]

    def screen(self, control, session_id, block_id):
        """The terminal's screen and history as escape sequences that redraw it."""
        reply = control.block("format", session_id, block_id, {
            "format": "vt", "max_bytes": FORMAT_PART, "extra_modes": True, "extra_cursor": True,
            "extra_style": True, "extra_scrolling_region": True, "extra_keyboard": True,
            "extra_charsets": True, "extra_tabstops": True, "extra_pwd": True}, timeout=20)
        content = (reply.get("content") or "").encode()
        if reply.get("id") is not None:
            content = self._read_rest(control, session_id, block_id, reply, content)
        return content

    # Rex.app.

    def open_app(self, workspace_id, tab_id=None):
        """Shows a workspace in Rex.app, on `tab_id` or its active tab, and
        hands that terminal's size to Rex.app: Orc's panel stops sizing it
        until someone types there again."""
        control = self._require()
        if tab_id:
            try:
                control.call("session.focus_window", {"session_id": workspace_id, "window_id": tab_id})
            except rex_api.RexError as error:
                raise RexProviderError(str(error)) from error
        block = self._shown_block(workspace_id, tab_id)
        with self.lock:
            shell = self.client_shell
        if shell and block:
            shell.yield_block(workspace_id, block)
        suffix = workspace_id.split(":", 1)[-1]
        script = ('tell application id "%s"\n activate\n show (first session whose id ends with "%s")\nend tell'
                  % (rex_api.BUNDLE_ID, suffix.replace('"', "")))
        try:
            done = subprocess.run(["/usr/bin/osascript", "-e", script], capture_output=True, text=True, timeout=15)
        except (OSError, subprocess.TimeoutExpired) as error:
            raise RexProviderError("Rex.app did not open: %s" % error) from error
        if done.returncode:
            raise RexProviderError("Rex.app did not open: %s" % (done.stderr.strip() or done.returncode))


    def _shown_block(self, session_id, tab_id=None):
        """The block Rex.app shows for a session: `tab_id`'s, else the active tab's."""
        with self.lock:
            view = self.views.get(session_id) or {}
        windows = view.get("windows") or []
        wanted = tab_id or view.get("active_window_id")
        window = next((item for item in windows if item["window_id"] == wanted), None)
        return _window_block(window) if window else None

    def block_owner(self, session_id, block_id):
        """The client that sizes a block, as Rex's view of its session says, or None."""
        with self.lock:
            view = self.views.get(session_id) or {}
        for window in view.get("windows") or []:
            for block in _blocks(window):
                if block["block_id"] == block_id:
                    return block.get("owner")
        return None


def _attach(control, session_id):
    """Attaches the connection to a session and returns the session's view."""
    return control.call("session.attach", {"session_id": session_id}).get("view") or {"session_id": session_id}


def _quote(path):
    return "'" + str(path).replace("'", "'\\''") + "'"


class _Alive:
    """The `proc` the bridge polls: alive until the client closes."""

    def __init__(self, shell):
        self.shell = shell

    def poll(self):
        return 0 if self.shell.closed else None


class RexClient:
    """The panel's client, standing in for `run_terminal.Shell`: what
    `run_terminal.bridge` reads and calls. It shows one Rex terminal at a
    time, the focused workspace's active tab, and follows it as focus moves.

    Calls to Rex run on one worker thread in the order they were asked for,
    never under `lock`, which the bridge holds while it resizes."""

    def __init__(self, rex):
        self.rex = rex
        self.id = uuid.uuid4().hex
        self.lock = threading.RLock()
        self.output = bytearray()
        self.clients = set()
        self.tabs = None
        self.feed = None
        self.closed = False
        self.master = 0
        self.proc = _Alive(self)
        self.size = (80, 24)
        self.session_id = None
        self.block_id = None
        self.owned = False
        # Blocks Rex.app holds: the panel shows them but leaves their size to
        # Rex.app until someone types in the panel.
        self.yielded = set()
        self.stream = None
        # Output is dropped while a tab's screen is first read, which holds it.
        self.loading = False
        self.rebuilding = False
        self.work = queue.Queue()
        threading.Thread(target=self._work, name="orc-rex-client", daemon=True).start()

    # What the bridge calls.

    def resize(self, cols, rows):
        with self.lock:
            self.size = (cols, rows)
        self.work.put(("resize",))

    def write(self, data):
        self.work.put(("write", bytes(data)))

    def send(self, text):
        self.write(text.encode())

    def busy(self):
        return False

    def close(self):
        with self.lock:
            if self.closed:
                return
            self.closed = True
            self.master = -1
            clients = tuple(self.clients)
            self.clients.clear()
            stream, self.stream = self.stream, None
        self.work.put(None)
        if stream:
            stream.close()
        for ws in clients:
            ws.send_json({"type": "exit"})
            ws.close()

    # What the provider calls.

    def publish_tabs(self, state):
        with self.lock:
            self.tabs = state
            clients = tuple(self.clients)
        for ws in clients:
            ws.send_json(dict(state, type="tabs"))

    def follow(self, target):
        with self.lock:
            # With nothing to show, the notice saying so is drawn once.
            if (target or (None, None)) == (self.session_id, self.block_id) and (
                    self.stream is not None if target else bool(self.output)):
                return
        self.work.put(("follow", target))

    def owner_changed(self, owner):
        control = self.rex.control
        mine = control is not None and owner == control.client_id
        with self.lock:
            self.owned = mine
            if owner and not mine and self.block_id is not None:
                self.yielded.add(self.block_id)

    def yield_block(self, session_id, block_id):
        """Leaves a block's size to Rex.app, which is showing it."""
        with self.lock:
            self.yielded.add(block_id)
        self.work.put(("disown", session_id, block_id))

    # The worker.

    def _work(self):
        while True:
            job = self.work.get()
            if job is None or self.closed:
                return
            try:
                getattr(self, "_" + job[0])(*job[1:])
            except (rex_api.RexError, run_terminal.ProviderError, OSError) as error:
                # A tab or session closed in Rex.app while the job waited: the
                # tabs event that follows moves the client on.
                if getattr(error, "code", None) in ("session_not_found", "block_not_found", "not_found"):
                    continue
                print("orc-rex: %s failed: %s" % (job[0], error))

    def _control(self):
        control = self.rex.control
        if control is None or not control.alive:
            raise rex_api.RexError("the connection to Rex is closed")
        return control

    def _take(self, control):
        """Takes the terminal back from Rex.app at Orc's size: the last device
        someone used wins, as in Rex itself."""
        if self.block_id is None:
            return
        with self.lock:
            self.yielded.discard(self.block_id)
        if not self.owned:
            control.call("session.own_block", {"session_id": self.session_id, "block_ids": [self.block_id],
                                               "mode": "take"})
            self.owned = True
        cols, rows = self.size
        control.block("resize", self.session_id, self.block_id, {"columns": cols, "rows": rows})

    def _resize(self):
        """Sizes the terminal to the panel, unless Rex.app holds it: a panel
        that only re-fits is not someone using it, so that size waits for
        the next keystroke."""
        with self.lock:
            held = self.block_id in self.yielded
        if self.block_id is not None and not held:
            self._take(self._control())

    def _disown(self, session_id, block_id):
        with self.lock:
            mine = self.owned and (session_id, block_id) == (self.session_id, self.block_id)
            if mine:
                self.owned = False
        if mine:
            self._control().call("session.disown_block", {"session_id": session_id, "block_ids": [block_id]})

    def _write(self, data):
        if self.block_id is None:
            return
        control = self._control()
        if not self.owned:
            self._take(control)
        control.block("write", self.session_id, self.block_id, {"data": data.decode("utf-8", errors="replace")})

    def _follow(self, target):
        with self.lock:
            if target is not None and target == (self.session_id, self.block_id) and self.stream is not None:
                return
            stream, self.stream = self.stream, None
            self.session_id, self.block_id = target or (None, None)
            self.owned = False
        if stream:
            stream.close()
        if target is None:
            self._show(RESET + b"\r\n  No Rex tab is open here.\r\n")
            return
        control = self._control()
        owner = self.rex.block_owner(*target)
        with self.lock:
            if owner and owner != control.client_id:
                self.yielded.add(target[1])
            held = target[1] in self.yielded
        if not held:
            self._take(control)
        ready = threading.Event()
        with self.lock:
            self.loading = True
        made = []
        stream = rex_api.TerminalStream(control, target[0], target[1], self._output, on_ready=ready.set,
                                        on_end=lambda code: self._ended(made[0] if made else None))
        made.append(stream)
        with self.lock:
            self.stream = stream
        ready.wait(5)
        self._redraw(control)

    def _redraw(self, control):
        """Draws the tab's screen afresh from Rex: what a stream can't give,
        since it opens with a snapshot xterm can't read. Output that arrives
        while the screen is read is already on it."""
        try:
            screen = self.rex.screen(control, self.session_id, self.block_id)
        except rex_api.RexError:
            screen = b""
        with self.lock:
            self.loading = False
        self._show(RESET + screen)

    def _show(self, data):
        with self.lock:
            self.output = bytearray(data)
            clients = tuple(self.clients)
        for ws in clients:
            if not ws.send(0x2, data):
                with self.lock:
                    self.clients.discard(ws)

    def _output(self, data):
        with self.lock:
            if self.loading:
                return
            self.output.extend(data)
            overflow = len(self.output) > REPLAY_LIMIT and not self.rebuilding
            if overflow:
                self.rebuilding = True
            clients = tuple(self.clients)
        for ws in clients:
            if not ws.send(0x2, data):
                with self.lock:
                    self.clients.discard(ws)
        if overflow:
            # A viewer joining later replays `output`: rebuild it from Rex's
            # screen rather than cut its front, with the reset, away.
            self.work.put(("rebuild",))

    def _rebuild(self):
        control = self._control()
        try:
            screen = self.rex.screen(control, self.session_id, self.block_id)
        except rex_api.RexError:
            screen = None
        with self.lock:
            if screen is not None:
                self.output = bytearray(RESET + screen)
            else:
                del self.output[:-REPLAY_LIMIT // 2]
            self.rebuilding = False

    def _ended(self, stream):
        with self.lock:
            if stream is not None and self.stream is not stream:
                return
            self.stream = None
        # The tab closed or its stream broke: show whatever has focus now.
        with self.rex.lock:
            target = self.rex._target()
        self.work.put(("follow", target))
