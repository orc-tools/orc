"""The Figma plugin's server half: what Chat's Figma card shows, Connect
Figma, and the Figma check's measurements under Self-verification.

Orc does not read Figma: the run's agent does, with Figma's MCP server, and
keeps what it read with ``orc-figma`` (``figma_design.py``). This only reads
those files. Connect Figma gives the run's agent login Figma's server and
opens its sign-in in Terminal, so only Orc on this Mac may press it.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import tomllib
from pathlib import Path

import agent_accounts
import claude_accounts
import headless_session

from . import figma_design as design

ROUTE = re.compile(r"/api/figma/runs/([A-Za-z0-9][A-Za-z0-9._-]{0,120})")
ACTIONS = ("connect", "connected", "carry-on")
MCP_URL = "https://mcp.figma.com/mcp"
FIGMA_ADDRESSES = ("mcp.figma.com", "127.0.0.1:3845", "localhost:3845")
# The agents Connect Figma knows how to give Figma's server and sign in.
CONNECTABLE = ("claude", "codex")
ADD_TIMEOUT = 30


def _figma_server(servers):
    return isinstance(servers, dict) and any(
        isinstance(server, dict) and any(address in str(server.get("url") or "") for address in FIGMA_ADDRESSES)
        for server in servers.values())


def claude_config(home, account):
    """The ``.claude.json`` and settings folder of a Claude login."""
    if not account or account == claude_accounts.DEFAULT:
        return Path(home) / ".claude.json", Path(home) / ".claude"
    return Path(home) / account / ".claude.json", Path(home) / account


def has_figma(home, agent, account=None, cwd=None):
    """Whether the agent login lists Figma's MCP server, for every folder or
    for ``cwd``. It says nothing of whether the login has signed in to it."""
    if agent == "codex":
        try:
            with open(Path(home) / ".codex" / "config.toml", "rb") as handle:
                config = tomllib.load(handle)
        except (OSError, tomllib.TOMLDecodeError):
            return False
        return _figma_server(config.get("mcp_servers"))
    path, folder = claude_config(home, account)
    config = design.read_json(path, {}) or {}
    projects = config.get("projects") if isinstance(config.get("projects"), dict) else {}
    local = projects.get(str(cwd)) if cwd else None
    settings = design.read_json(folder / "settings.json", {}) or {}
    plugins = settings.get("enabledPlugins") if isinstance(settings.get("enabledPlugins"), dict) else {}
    return (_figma_server(config.get("mcpServers"))
            or _figma_server((local or {}).get("mcpServers") if isinstance(local, dict) else None)
            or _figma_server(design.read_json(Path(cwd) / ".mcp.json", {}).get("mcpServers") if cwd else None)
            or any(name.startswith("figma@") and on for name, on in plugins.items()))


def run_agent(run_dir, meta):
    """The agent and Claude login the run's turns use."""
    launch = headless_session.read_launch(run_dir) or {}
    agent = launch.get("agent") or meta.get("harness") or "claude"
    account = launch.get("claudeAccount") or meta.get("claudeAccount") or claude_accounts.DEFAULT
    return agent, account if agent == "claude" else None


def login_label(agent, account):
    if agent != "claude":
        return {"codex": "Codex"}.get(agent, str(agent or "This agent").capitalize())
    name = (account or claude_accounts.DEFAULT).lstrip(".")
    suffix = name[len("claude-"):] if name.startswith("claude-") else ""
    return "Claude's %s login" % suffix if suffix else "Claude's login"


class Service:
    def __init__(self, context):
        self.context = context

    def _run(self, run_id):
        run_dir = Path(self.context["runs_dir"]()) / run_id
        meta = self.context["run_meta"](run_id) if (run_dir / "meta.json").is_file() else None
        return (run_dir, meta) if isinstance(meta, dict) else (None, None)

    def card(self, run_id):
        """GET /api/figma/runs/<id>: Chat's Figma card. ``signIn`` is set while
        the run waits for Figma: the agent said it could not reach it, or the
        run links a frame, has read none, and its login lists no Figma server."""
        run_dir, meta = self._run(run_id)
        if run_dir is None:
            return None
        data = design.card(run_dir)
        agent, account = run_agent(run_dir, meta)
        configured = has_figma(self.context["home"], agent, account, meta.get("repoPath"))
        said = data["signIn"]
        # The agent's word wins; Carry on without it (or a frame read since) clears it.
        waiting = (not said.get("cleared")) if said else (
            bool(data["links"]) and not data["frames"] and not configured)
        if agent not in CONNECTABLE:
            # Orc cannot read this agent's servers: only its own word says it waits.
            configured, waiting = True, bool(said) and not said.get("cleared")
        data["signIn"] = {**{key: said.get(key) for key in ("reason", "connecting", "at") if said},
                          "agent": agent, "login": login_label(agent, account),
                          "configured": configured, "canConnect": agent in CONNECTABLE} if waiting else None
        return data

    def connect(self, run_id):
        """Give the run's agent login Figma's server, then open its sign-in in
        Terminal. Returns what Chat says next."""
        run_dir, meta = self._run(run_id)
        if run_dir is None:
            raise design.FigmaError("No such run.")
        agent, account = run_agent(run_dir, meta)
        if agent not in CONNECTABLE:
            raise design.FigmaError("Orc can connect Figma for Claude Code and Codex only. Add Figma's "
                                    "MCP server to this agent yourself, then carry on.")
        home = Path(self.context["home"])
        if agent == "codex":
            binary = shutil.which("codex")
            env = dict(os.environ)
            add, login, prelude = ([binary, "mcp", "add", "figma", "--url", MCP_URL],
                                   [binary, "mcp", "login", "figma"], ())
        else:
            binary = shutil.which("claude")
            env = agent_accounts._claude_env(account, home)
            config_dir = env.get("CLAUDE_CONFIG_DIR")
            add = [binary, "mcp", "add", "--scope", "user", "--transport", "http", "figma", MCP_URL]
            # Claude Code signs in to an MCP server from its /mcp screen.
            login = [binary, "/mcp"]
            prelude = ("export CLAUDE_CONFIG_DIR=%s" % agent_accounts._sh(config_dir) if config_dir
                       else "unset CLAUDE_CONFIG_DIR",
                       "echo 'Choose figma, then Authenticate. Close this window when Figma says you are signed in.'")
        if not binary:
            raise design.FigmaError("Install the %s CLI first." % ("Codex" if agent == "codex" else "Claude Code"))
        if not has_figma(home, agent, account):
            done = subprocess.run(add, env=env, capture_output=True, text=True, timeout=ADD_TIMEOUT,
                                  stdin=subprocess.DEVNULL)
            if done.returncode:
                raise design.FigmaError("Figma's server could not be added: %s"
                                        % ((done.stderr or done.stdout).strip().splitlines() or ["no reason"])[-1])
        agent_accounts.launch_terminal_script(self.context["config_dir"](), "figma-sign-in", login, env,
                                              prelude=prelude)
        design.write_json(design.folder(run_dir) / design.SIGN_IN,
                          {**(design.read_json(design.folder(run_dir) / design.SIGN_IN, {}) or {}),
                           "at": design.now(), "connecting": True})
        return self.card(run_id)

    def carry_on(self, run_id, connected=False):
        """Stop waiting: the user signed in (``connected``) or goes on without Figma."""
        run_dir, _meta = self._run(run_id)
        if run_dir is None:
            raise design.FigmaError("No such run.")
        design.write_json(design.folder(run_dir) / design.SIGN_IN,
                          {"cleared": True, "connected": connected, "at": design.now()})
        return self.card(run_id)

    def check_details(self, run_dir, rows):
        """Core asks each plugin for more about the checks it lists under
        Self-verification: here, each Figma check's differences, pictures
        and answers, keyed by check id."""
        found = {}
        for row in rows or []:
            check_id = str(row.get("id") or "")
            slug = check_id[len(design.CHECK_PREFIX):]
            if check_id.startswith(design.CHECK_PREFIX) and slug in design.frame_slugs(run_dir):
                found[check_id] = design.details(run_dir, slug)
        return found

    def deactivate(self):
        return True

    def handle(self, handler, method, path):
        match = ROUTE.fullmatch(path)
        if not match:
            return False
        if not self.context["is_enabled"]():
            handler.json_error(404, "The Figma plugin is off.", False)
            return True
        run_id = match.group(1)
        if method == "GET":
            try:
                data = self.card(run_id)
            except (design.FigmaError, ValueError, TypeError, AttributeError, KeyError) as error:
                return self.respond(handler, 409, {"error": "This run's Figma files could not be read: %s" % error})
            return self.respond(handler, 200 if data is not None else 404, data or {"error": "No such run."})
        if method != "POST":
            handler.send_error(405)
            return True
        data = handler.read_json_object(4 * 1024)
        if data is None or data.get("action") not in ACTIONS:
            return self.respond(handler, 400, {"error": "action must be one of %s" % ", ".join(ACTIONS)})
        if data["action"] == "connect":
            if self.context.get("is_preview", lambda: False)() or self.context.get("is_demo", lambda: False)():
                return self.respond(handler, 409, {"error": "Connect Figma from Orc itself, not from a preview."})
            if not handler._secret_entry_local():
                return self.respond(handler, 403, {"error": "Connect Figma from Orc on this computer."})
        try:
            # Signed in, or carry on without it: either way the run stops waiting.
            body = self.connect(run_id) if data["action"] == "connect" else \
                self.carry_on(run_id, connected=data["action"] == "connected")
        except (design.FigmaError, OSError, subprocess.SubprocessError) as error:
            return self.respond(handler, 409, {"error": str(error)})
        return self.respond(handler, 200, body)

    @staticmethod
    def respond(handler, status, body):
        handler._respond(status, json.dumps(body).encode(), "application/json")
        return True


def activate(context):
    return Service(context)
