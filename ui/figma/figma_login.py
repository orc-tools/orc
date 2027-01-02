"""Which agent logins can read Figma, and connecting one.

Orc holds no Figma token: the agent's own CLI signs in to Figma's MCP server
and keeps the token itself. Connect gives a login that server, then runs the
CLI's ``mcp login figma``, which opens the browser to approve. The CLI wants a
terminal, so it gets a pseudo-terminal nobody has to look at. A CLI too old for
``mcp login`` signs in from its own screen in Terminal instead.

``figma.json`` in Orc's folder says which logins were connected, and nothing
else about them. ``harness_context`` imports this in a turn's hook, so it reads
files only until ``Logins.connect`` is called.
"""
from __future__ import annotations

import os
import re
import select
import shutil
import signal
import subprocess
import threading
import time
import tomllib
from pathlib import Path

import agent_accounts
import claude_accounts
import codex_accounts
import harness_accounts
import headless_session
import quick_claude

from . import figma_design as design

MCP_URL = "https://mcp.figma.com/mcp"
REMOTE_ADDRESSES = ("mcp.figma.com",)
FIGMA_ADDRESSES = REMOTE_ADDRESSES + ("127.0.0.1:3845", "localhost:3845")
# The agents Connect Figma knows how to give Figma's server and sign in.
CONNECTABLE = ("claude", "codex")
STORE = "figma.json"
ADD_TIMEOUT = 30
LOGIN_TIMEOUT = 5 * 60
ANSI = re.compile(r"\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|[\x00-\x08\x0b-\x1f]")


def _figma_servers(servers, addresses=FIGMA_ADDRESSES):
    """The names a config lists Figma's server under."""
    return [name for name, server in (servers.items() if isinstance(servers, dict) else ())
            if isinstance(server, dict) and any(address in str(server.get("url") or "") for address in addresses)]


def claude_config(home, account):
    """The ``.claude.json`` and settings folder of a Claude login."""
    if not account or account == claude_accounts.DEFAULT:
        return Path(home) / ".claude.json", Path(home) / ".claude"
    return Path(home) / account / ".claude.json", Path(home) / account


def claude_login(home, account):
    """What a Claude login needs set, for a call that starts from a clean
    environment. The default one needs nothing (see claude_accounts)."""
    return {} if account == claude_accounts.DEFAULT else {"CLAUDE_CONFIG_DIR": str(claude_config(home, account)[1])}


def user_servers(home, agent, account=None):
    """The MCP servers a login lists for every folder, by name."""
    if agent == "codex":
        try:
            with open(Path(home) / (account or codex_accounts.DEFAULT) / "config.toml", "rb") as handle:
                servers = tomllib.load(handle).get("mcp_servers")
        except (OSError, tomllib.TOMLDecodeError):
            return {}
    else:
        servers = (design.read_json(claude_config(home, account)[0], {}) or {}).get("mcpServers")
    return servers if isinstance(servers, dict) else {}


def has_figma(home, agent, account=None, cwd=None):
    """Whether the agent login lists Figma's MCP server, for every folder or
    for ``cwd``. It says nothing of whether the login has signed in to it."""
    if _figma_servers(user_servers(home, agent, account)):
        return True
    if agent == "codex":
        return False
    path, folder = claude_config(home, account)
    config = design.read_json(path, {}) or {}
    projects = config.get("projects") if isinstance(config.get("projects"), dict) else {}
    local = projects.get(str(cwd)) if cwd else None
    settings = design.read_json(folder / "settings.json", {}) or {}
    plugins = settings.get("enabledPlugins") if isinstance(settings.get("enabledPlugins"), dict) else {}
    return bool(
        _figma_servers((local or {}).get("mcpServers") if isinstance(local, dict) else None)
        or _figma_servers(design.read_json(Path(cwd) / ".mcp.json", {}).get("mcpServers") if cwd else None)
        or any(name.startswith("figma@") and on for name, on in plugins.items()))


def run_agent(run_dir, meta):
    """The agent and login the run's turns use."""
    launch = headless_session.read_launch(run_dir) or {}
    agent = launch.get("agent") or meta.get("harness") or "claude"
    defaults = {"claude": claude_accounts.DEFAULT, "codex": codex_accounts.DEFAULT}
    return agent, harness_accounts.account_from_launch(launch) or harness_accounts.account_from_meta(meta) \
        or defaults.get(agent)


def login_label(agent, account):
    return agent_accounts.label(agent, account) if agent in CONNECTABLE else str(agent or "This agent").capitalize()


def _key(agent, account):
    return "%s:%s" % (agent, account or "")


def saved(config_dir):
    logins = (design.read_json(Path(config_dir) / STORE, {}) or {}).get("logins")
    return logins if isinstance(logins, dict) else {}


def save(config_dir, agent, account, state):
    logins = {**saved(config_dir), _key(agent, account): {"state": state, "at": design.now()}}
    design.write_json(Path(config_dir) / STORE, {"logins": logins})


def connection(config_dir, home, agent, account, cwd=None):
    """``connected``, ``lapsed`` (it was, and Figma asked again), ``none``, or
    ``unknown`` for an agent whose servers Orc cannot read. A server the user
    added without Orc counts as connected until the agent says otherwise."""
    if agent not in CONNECTABLE:
        return "unknown"
    if not has_figma(home, agent, account, cwd):
        return "none"
    record = saved(config_dir).get(_key(agent, account))
    state = record.get("state") if isinstance(record, dict) else "connected"
    return state if state in ("connected", "lapsed") else "none"


def run_connected(config_dir, home, run_dir, meta):
    """What ``figma_design.hook_context`` takes as ``connected`` for a run. A
    lapsed login still says to try: signing in again may have happened since."""
    state = connection(config_dir, home, *run_agent(run_dir, meta), meta.get("repoPath"))
    return None if state == "unknown" else state != "none"


def _said(output):
    """The CLI's last line worth showing. Addresses go: one may hold a code."""
    text = re.sub(r"\S*(?:https?://|code=|state=|token)\S*", "", ANSI.sub("", output))
    lines = [" ".join(line.split()) for line in text.splitlines()]
    return next((line[:200] for line in reversed(lines) if re.search(r"[A-Za-z]{3}", line)), "")


class SignedOut(design.FigmaError):
    """Claude has no sign-in for Figma. Another plugin can tell by ``signed_out``."""

    signed_out = True


class Logins:
    """The server's half: one sign-in at a time, and how it is going."""

    def __init__(self, config_dir, home, which=shutil.which, timeout=LOGIN_TIMEOUT):
        self.config_dir, self.home = config_dir, Path(home)
        self.which, self.timeout = which, timeout
        self.lock = threading.Lock()
        self.attempt = None  # {agent, account, state, error, process}

    def _env(self, agent, account):
        return agent_accounts._claude_env(account, self.home) if agent == "claude" \
            else agent_accounts._codex_env(account, self.home)

    def state(self, agent, account, cwd=None):
        """One login as Settings and the Design tab show it."""
        row = {"agent": agent, "account": account, "login": login_label(agent, account),
               "canConnect": agent in CONNECTABLE, "state": connection(self.config_dir(), self.home, agent, account, cwd)}
        with self.lock:
            attempt = self.attempt
            if attempt and (attempt["agent"], attempt["account"]) == (agent, account):
                # Connecting again and giving up leaves a login that worked as it was.
                if attempt["state"] in ("waiting", "terminal") or row["state"] == "none":
                    row["state"] = attempt["state"]
                if attempt.get("error"):
                    row["error"] = attempt["error"]
        return row

    def rows(self):
        """Every Claude login, then every Codex one that has been used."""
        logins = [("claude", account) for account in claude_accounts.available(self.home)]
        logins += [("codex", account) for account in codex_accounts.available(self.home)
                   if (self.home / account).is_dir()]
        return [self.state(*login) for login in logins]

    def reader(self):
        """The Claude login that reads Figma for Orc itself, with the name and
        config of its Figma server: the first that is connected, else the default
        one, which can be signed in to Figma without listing its server."""
        for account in claude_accounts.available(self.home):
            listed = user_servers(self.home, "claude", account)
            server = next(iter(_figma_servers(listed, REMOTE_ADDRESSES)), None)
            if server and connection(self.config_dir(), self.home, "claude", account) == "connected":
                return account, server, listed[server]
        return claude_accounts.DEFAULT, "figma", {"type": "http", "url": MCP_URL}

    def ask(self, tool, given, *, timeout, consequence, note=""):
        """What one of Figma's tools answers, asked by Claude with the sign-in one of
        its logins keeps. Claude is stopped before it reads the answer."""
        account, server, config = self.reader()
        try:
            words, failed = quick_claude.fetch(server, config, tool, given, called="Figma", timeout=timeout,
                                               env=claude_login(self.home, account), consequence=consequence, note=note)
        except quick_claude.SignedOut:
            self.lapse("claude", account)
            raise SignedOut("Claude isn’t signed in to Figma. Connect Figma in Settings → Account & devices.") from None
        except quick_claude.QuickError as error:
            raise design.FigmaError(str(error)) from None
        if failed:
            why = next((line.strip() for line in words.splitlines() if line.strip()), "no reason given")[:300]
            raise design.FigmaError(why if why.startswith("Figma") else "Figma said: " + why)
        return words

    def lapse(self, agent, account):
        if connection(self.config_dir(), self.home, agent, account) == "connected":
            save(self.config_dir(), agent, account, "lapsed")

    def confirm(self, agent, account):
        """The user says Terminal's sign-in went through."""
        if agent not in CONNECTABLE:
            return
        with self.lock:
            self.attempt = None
        save(self.config_dir(), agent, account, "connected")

    def cancel(self):
        with self.lock:
            attempt = self.attempt
            if not attempt or attempt["state"] not in ("waiting", "terminal"):
                return
            attempt["state"] = "cancelled"
            process = attempt.get("process")
        if process:
            _stop(process)

    def connect(self, agent, account):
        """Start signing a login in to Figma. Returns once the browser is
        asked for; ``state`` says how it went."""
        if agent not in CONNECTABLE:
            raise design.FigmaError("Orc can connect Figma for Claude Code and Codex only. Add Figma's MCP "
                                    "server to this agent yourself.")
        known = claude_accounts.available(self.home) if agent == "claude" else codex_accounts.available(self.home)
        if account not in known:
            raise design.FigmaError("That login is not on this computer.")
        binary = self.which(agent)
        if not binary:
            raise design.FigmaError("Install the %s CLI first." % ("Codex" if agent == "codex" else "Claude Code"))
        with self.lock:
            if self.attempt and self.attempt["state"] == "waiting":
                if (self.attempt["agent"], self.attempt["account"]) == (agent, account):
                    return
                raise design.FigmaError("%s is still being connected. Finish or cancel that first."
                                        % login_label(self.attempt["agent"], self.attempt["account"]))
            attempt = self.attempt = {"agent": agent, "account": account, "state": "waiting"}
        try:
            env = self._env(agent, account)
            listed = user_servers(self.home, agent, account)
            # The desktop app's own server and Claude's Figma plugin have no
            # sign-in to run here, so those logins get Figma's server as well.
            server = next(iter(_figma_servers(listed, REMOTE_ADDRESSES)), None)
            if not server:
                server = "orc-figma" if "figma" in listed else "figma"
                worked = has_figma(self.home, agent, account)
                self._add_server(binary, agent, env, server)
                if not worked:
                    # Listed but not signed in, until the browser says so.
                    save(self.config_dir(), agent, account, "added")
            if self._has_login_command(binary, env):
                self._start(attempt, [binary, "mcp", "login", server], env)
            else:
                self._open_terminal(binary, agent, env, server)
                attempt["state"] = "terminal"
        except BaseException:
            with self.lock:
                if self.attempt is attempt:
                    self.attempt = None
            raise

    @staticmethod
    def _add_server(binary, agent, env, server):
        add = [binary, "mcp", "add", server, "--url", MCP_URL] if agent == "codex" else \
            [binary, "mcp", "add", "--scope", "user", "--transport", "http", server, MCP_URL]
        done = subprocess.run(add, env=env, capture_output=True, text=True, timeout=ADD_TIMEOUT,
                              stdin=subprocess.DEVNULL)
        if done.returncode:
            raise design.FigmaError("Figma's server could not be added: %s"
                                    % (_said(done.stderr) or _said(done.stdout) or "no reason given"))

    @staticmethod
    def _has_login_command(binary, env):
        if not hasattr(os, "openpty"):
            return False
        done = subprocess.run([binary, "mcp", "login", "--help"], env=env, capture_output=True, text=True,
                              timeout=ADD_TIMEOUT, stdin=subprocess.DEVNULL)
        # Claude Code answers for a command it does not have with the help of
        # the one above it, and exits 0.
        return done.returncode == 0 and "mcp login" in done.stdout

    def _open_terminal(self, binary, agent, env, server):
        config_dir = env.get("CLAUDE_CONFIG_DIR")
        prelude = () if agent == "codex" else (
            "export CLAUDE_CONFIG_DIR=%s" % agent_accounts._sh(config_dir) if config_dir else "unset CLAUDE_CONFIG_DIR",
            "echo %s" % agent_accounts._sh("Choose %s, then Authenticate. Close this window when Figma says you are signed in." % server))
        command = [binary, "mcp", "login", server] if agent == "codex" else [binary, "/mcp"]
        agent_accounts.launch_terminal_script(self.config_dir(), "figma-sign-in", command, env, prelude=prelude)

    def _start(self, attempt, command, env):
        ours, theirs = os.openpty()
        try:
            process = subprocess.Popen(command, env={**env, "TERM": "xterm-256color"}, stdin=theirs, stdout=theirs,
                                       stderr=theirs, start_new_session=True, cwd=str(self.home))
        except BaseException:
            os.close(ours)
            raise
        finally:
            os.close(theirs)
        with self.lock:
            attempt["process"] = process
            cancelled = attempt["state"] != "waiting"
        if cancelled:
            _stop(process)
        threading.Thread(target=self._wait, args=(attempt, process, ours), name="figma-login", daemon=True).start()

    def _wait(self, attempt, process, terminal):
        """Read the CLI until it ends: an unread terminal would block it."""
        deadline, output = time.monotonic() + self.timeout, b""
        try:
            while time.monotonic() < deadline:
                ready, _, _ = select.select([terminal], [], [], 0.25)
                if ready:
                    try:
                        data = os.read(terminal, 4096)
                    except OSError:  # Linux: the CLI closed its end.
                        data = b""
                    output = (output + data)[-8192:]
                    if data:
                        continue
                if process.poll() is not None or ready:
                    break
            timed_out = time.monotonic() >= deadline
            if timed_out:
                _stop(process)
            code = process.wait(timeout=10)
        except (OSError, subprocess.SubprocessError):
            _stop(process)
            timed_out, code = False, -1
        finally:
            os.close(terminal)
        if code == 0:
            save(self.config_dir(), attempt["agent"], attempt["account"], "connected")
        with self.lock:
            attempt.pop("process", None)
            if attempt["state"] != "waiting":
                return
            if code == 0:
                self.attempt = None
            else:
                attempt["state"] = "failed"
                attempt["error"] = "Figma was not approved within %d minutes." % round(self.timeout / 60) if timed_out \
                    else _said(output.decode("utf-8", "replace")) or "The sign-in ended without an answer."

    def stop(self):
        self.cancel()


def _stop(process):
    """End the CLI and what it started, such as its own callback listener."""
    for sign in (signal.SIGTERM, signal.SIGKILL):
        try:
            os.killpg(process.pid, sign)
        except (ProcessLookupError, PermissionError):
            return
        try:
            process.wait(timeout=2)
            return
        except subprocess.TimeoutExpired:
            continue
