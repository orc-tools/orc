"""The terminal slot: the multiplexer Orc's terminal panel drives.

An enabled plugin that contributes `terminal` fills the slot first, then herdr
when it is installed. With neither, the panel runs Orc's own numbered shells
and `current()` is None.

Every provider speaks herdr's vocabulary, which the panel was built on: a
session of Orc's own holds a workspace for each scope (a run, or a project's
root), each workspace holds tabs, and one client shows the focused tab of the
focused workspace. `client()` returns that client as a `run_terminal.Shell`
look-alike, so `run_terminal.bridge` joins it to the browser unchanged, and
it pushes the session's state to the browser as `{"type": "tabs", ...}`.

A plugin's `terminal` entry names a Python module whose `provider(orc_dir)`
returns an object with the methods of `HerdrProvider`, or None while the
program it drives is not installed.
"""
from __future__ import annotations

import sys
import threading
import time

import app_plugins
import run_herdr
import run_terminal

ProviderError = run_terminal.ProviderError
CommandUnconfirmed = run_terminal.CommandUnconfirmed

# The panel's client in the browser: `tab=herdr` names whichever provider fills the slot.
CLIENT_TAB = run_herdr.HERDR_TAB


class HerdrProvider:
    """herdr behind the slot: run_herdr, with the session Orc keeps in `orc_dir`."""

    id = "herdr"
    # What the panel needs to know about the client it draws. herdr draws its
    # own tab row on the top line, which the panel clips, and runs its own
    # mouse UI: selection, pane focus and copying.
    panel = {"id": "herdr", "label": "herdr", "drawsTabRow": True, "ownsMouse": True, "endsWithLastTab": True}

    def __init__(self, orc_dir):
        self.orc_dir = orc_dir

    def session_name(self):
        return run_herdr.session_name(self.orc_dir)

    def shell(self):
        """The shell its tabs open, when that is set apart from $SHELL."""
        return run_herdr.default_shell(self.orc_dir)

    def current_tabs(self):
        return run_herdr.current_tabs(self.orc_dir)

    def client(self, cwd):
        return run_herdr.client(self.orc_dir, cwd)

    def ensure_workspace(self, scope, cwd, label=None, project=None, focus=True):
        return run_herdr.ensure_workspace(self.orc_dir, scope, cwd, label, project, focus)[1]

    def run_command(self, scope, cwd, command, label, env=None, workspace_label=None, project=None, enter=True):
        return run_herdr.run_command(self.orc_dir, scope, cwd, command, label, env, workspace_label, project,
                                     enter=enter)

    def create_tab(self, workspace, cwd, label=None):
        return run_herdr.create_tab(run_herdr.session_socket(self.orc_dir), workspace, cwd, label)

    def focus_workspace(self, workspace_id):
        run_herdr.call(run_herdr.session_socket(self.orc_dir), "workspace.focus", {"workspace_id": workspace_id})

    def focus_tab(self, tab_id):
        run_herdr.call(run_herdr.session_socket(self.orc_dir), "tab.focus", {"tab_id": tab_id})

    def rename_tab(self, tab_id, label):
        run_herdr.call(run_herdr.session_socket(self.orc_dir), "tab.rename", {"tab_id": tab_id, "label": label})

    def close_tab(self, tab_id):
        return run_herdr.close_tab(self.orc_dir, tab_id)

    def close_tab_only(self, tab_id):
        """Closes one tab, leaving the session running even when it was the last."""
        run_herdr.call(run_herdr.session_socket(self.orc_dir), "tab.close", {"tab_id": tab_id})

    def close_workspace(self, workspace_id):
        return run_herdr.close_workspace(self.orc_dir, workspace_id)

    def close_scope(self, scope):
        run_herdr.close_scope(self.orc_dir, scope)

    def busy(self, tab_id=None, workspace_id=None, *, ignore_log_tabs=False):
        return run_herdr.busy(self.orc_dir, tab_id, workspace_id)

    def read_pane(self, pane_id, lines):
        return run_herdr.read_pane(run_herdr.session_socket(self.orc_dir), pane_id, lines)

    def pane_exists(self, pane_id):
        return run_herdr.pane_exists(run_herdr.session_socket(self.orc_dir), pane_id)


_LOCK = threading.Lock()
# (module, orc_dir) -> the plugin's provider, which may hold connections open.
_PLUGIN_PROVIDERS = {}
_PLUGIN_ENTRIES = {}
# The registry is read at most this often: the panel polls its tabs.
_REGISTRY_SECONDS = 2.0
_registry_read = (0.0, None, None)


def _plugin_entry(registry):
    """(root, module path) of the enabled plugin that contributes `terminal`, or None."""
    global _registry_read
    at, cached_registry, entry = _registry_read
    if cached_registry is registry and time.monotonic() - at < _REGISTRY_SECONDS:
        return entry
    try:
        providers = registry.contributions("terminal")
    except (OSError, ValueError, app_plugins.PluginError):
        providers = []
    entry = providers[0] if providers else None
    _registry_read = (time.monotonic(), registry, entry)
    return entry


def plugin_provider(orc_dir, registry):
    entry = _plugin_entry(registry)
    if entry is None:
        if _PLUGIN_PROVIDERS:
            forget_plugin_providers()
        return None
    root, module_path = entry
    try:
        module = app_plugins.cached_module("orc_terminal_", root, module_path)
        key = (module.__name__, orc_dir)
        with _LOCK:
            if key not in _PLUGIN_PROVIDERS:
                _PLUGIN_PROVIDERS[key] = module.provider(orc_dir)
                _PLUGIN_ENTRIES[key] = (str(root), str(module_path))
            provider = _PLUGIN_PROVIDERS[key]
        if provider is None or not provider.available():
            return None
    except Exception as error:  # a broken plugin leaves the slot to herdr, not every terminal broken
        _report_broken(root, error)
        return None
    return provider


_BROKEN = set()


def _report_broken(root, error):
    key = (str(root), type(error).__name__, str(error))
    if key not in _BROKEN:
        _BROKEN.add(key)
        print("orc-ui: terminal plugin at %s failed: %s" % (root, error), file=sys.stderr)


def current(orc_dir, registry=None):
    """The provider that fills the slot now, or None for Orc's own shells."""
    if registry is not None:
        provider = plugin_provider(orc_dir, registry)
        if provider is not None:
            return provider
    if run_herdr.binary():
        return HerdrProvider(orc_dir)
    return None


def forget_plugin_providers():
    """Drops cached plugin providers, as a plugin is turned off or upgraded."""
    global _registry_read
    with _LOCK:
        providers = list(_PLUGIN_PROVIDERS.values())
        _PLUGIN_PROVIDERS.clear()
        _PLUGIN_ENTRIES.clear()
        _registry_read = (0.0, None, None)
    for provider in providers:
        stop = getattr(provider, "shutdown", None)
        if stop:
            stop()


def sync_registry(registry=None):
    """Drop the cached registry lookup and shut down any terminal plugin
    provider that is no longer enabled, leaving an unchanged active
    provider running."""
    global _registry_read
    with _LOCK:
        _registry_read = (0.0, None, None)
    if registry is None:
        forget_plugin_providers()
        return
    entry = _plugin_entry(registry)
    active_entry = (str(entry[0]), str(entry[1])) if entry is not None else None
    stale = []
    with _LOCK:
        for key in list(_PLUGIN_PROVIDERS):
            if _PLUGIN_ENTRIES.get(key) != active_entry:
                stale.append(_PLUGIN_PROVIDERS.pop(key))
                _PLUGIN_ENTRIES.pop(key, None)
    for provider in stale:
        stop = getattr(provider, "shutdown", None)
        if stop:
            stop()
