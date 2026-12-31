"""Whether each agent can use a server it has, as that agent's own CLI says.

An agent signs in to a server for itself, apart from Orc's sign-in and from
every other login's. Nothing here reads a token or changes a sign-in. Claude
Code is asked for the one server, which it connects to. Codex lists all of its
servers with how it signs in to each, without saying whether a server answers.
"""
from __future__ import annotations

import json
import re
import shlex
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import agent_accounts
import claude_accounts
import codex_accounts
import headless_session
from . import agents as agents_module
from . import servers as store_module

CONNECTED, SIGNED_IN, SIGNED_OUT = "connected", "signed-in", "signed-out"
TOKEN, HEADERS, OPEN, FAILED, UNKNOWN = "token", "headers", "open", "failed", "unknown"
# Claude Code gives a server 30 seconds to answer.
TIMEOUT = 40
CLAUDE_FIELD = re.compile(r"^\s*(Status|URL):\s*(.*?)\s*$", re.MULTILINE)
CLAUDE_STATES = (("connected", CONNECTED), ("needs authentication", SIGNED_OUT), ("failed", FAILED))
CODEX_STATES = {"o_auth": SIGNED_IN, "bearer_token": TOKEN, "not_logged_in": SIGNED_OUT, "unsupported": OPEN}


def _same(url, member) -> bool:
    """Whether the CLI spoke of the server Orc shows. Another scope can hold a
    different server under the same name."""
    return isinstance(url, str) and "url:" + store_module.address(url) == member["address"]


def claude_state(output, member) -> str:
    """What ``claude mcp get`` printed of one server."""
    fields = dict(CLAUDE_FIELD.findall(output))
    if not _same(fields.get("URL"), member):
        return UNKNOWN
    said = re.sub(r"^\W+", "", fields.get("Status", "")).lower()
    return next((state for start, state in CLAUDE_STATES if said.startswith(start)), UNKNOWN)


def codex_state(output, member) -> str:
    """What ``codex mcp list --json`` printed of one server. A server Codex
    sends a header, such as an API key, may need no sign-in."""
    try:
        rows = json.loads(output)
    except ValueError:
        return UNKNOWN
    for row in rows if isinstance(rows, list) else []:
        transport = row.get("transport") if isinstance(row, dict) and row.get("name") == member["name"] else None
        if isinstance(transport, dict) and _same(transport.get("url"), member):
            state = CODEX_STATES.get(row.get("auth_status"), UNKNOWN)
            return HEADERS if state == SIGNED_OUT and member["headers"] else state
    return UNKNOWN


def _login(member) -> tuple[str, str]:
    """The agent's provider and login folder. Default Codex is ``codex``."""
    provider, _, login = member["agent"].partition(":")
    return provider, login or codex_accounts.DEFAULT


def _short(path, home) -> str:
    """A folder for a shell, from ``~`` when it is inside home."""
    path = Path(path)
    return "~/" + shlex.quote(str(path.relative_to(home))) if home in path.parents else shlex.quote(str(path))


def command(member, project, home) -> str:
    """What signs the member's agent in to the server, for a terminal."""
    provider, login = _login(member)
    default, variable = ((claude_accounts.DEFAULT, "CLAUDE_CONFIG_DIR") if provider == "claude"
                         else (codex_accounts.DEFAULT, "CODEX_HOME"))
    folder = "" if project == agents_module.GLOBAL else "cd %s && " % _short(project, home)
    account = "" if login == default else "%s=~/%s " % (variable, shlex.quote(login))
    return "%s%s%s mcp login %s" % (folder, account, provider, shlex.quote(member["name"]))


class SignIns:
    def __init__(self, home, *, run=subprocess.run):
        self.home = Path(home)
        self.run = run

    def _ask(self, member, cwd) -> str:
        provider, login = _login(member)
        if provider == "claude":
            arguments, env, read = ["mcp", "get", member["name"]], agent_accounts._claude_env(login, self.home), claude_state
        elif provider == "codex":
            arguments, env, read = ["mcp", "list", "--json"], agent_accounts._codex_env(login, self.home), codex_state
        else:
            return UNKNOWN
        try:
            done = self.run([headless_session.agent_binary(provider), *arguments], cwd=str(cwd), env=env,
                            stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=TIMEOUT)
        except (OSError, ValueError, subprocess.SubprocessError):
            return UNKNOWN
        return UNKNOWN if done.returncode else read(done.stdout, member)

    def check(self, project, members, *, commands) -> list[dict]:
        """Each member's state, asked for at the same time. ``commands`` adds
        the one that signs in an agent that is not."""
        cwd = self.home if project == agents_module.GLOBAL else project
        with ThreadPoolExecutor(max_workers=4) as pool:
            states = list(pool.map(lambda member: self._ask(member, cwd), members))
        return [{"agent": member["agent"], "state": state,
                 "command": command(member, project, self.home) if commands and state == SIGNED_OUT else None}
                for member, state in zip(members, states)]
