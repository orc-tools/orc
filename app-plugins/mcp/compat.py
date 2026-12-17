"""Compatibility probe steps for the bundled MCP server plugin."""
import json
import os
from pathlib import Path
import subprocess
import sys

from harness_compat import COMMAND_SECONDS, flag_failures

MCP_PLUGIN = Path(__file__).resolve().parent
ORC_ROOT = Path(__file__).resolve().parents[2]

# Claude Code mcp_cli.setup_clients registering, reading back and removing Orc's MCP server.
MCP_ADD = ("mcp", "add", "--scope", "user", "--transport", "stdio")
MCP_GET = ("mcp", "get")
MCP_REMOVE = ("mcp", "remove")
MCP_REMOVE_FLAGS = ("--scope", "user")

# What orc-mcp setup prints as it registers, keeps and then replaces its server for Codex.
MCP_SETUP_REPLIES = (
    ("register", "codex: Orc MCP installed"),
    ("keep", "codex: kept existing Orc MCP registration"),
    ("replace", "codex: replacing an Orc MCP registration"),
)

_CODEX_MCP_READER = r"""
import argparse, contextlib, io, json, sys
from pathlib import Path
sys.path[:0] = sys.argv[1:3]
command, state_dir = sys.argv[3], sys.argv[4]
import mcp_cli
sys.argv[0] = command
out = io.StringIO()
with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
    code = mcp_cli.setup_clients(argparse.Namespace(
        clients="codex", state_dir=Path(state_dir), orc_port=9, bridge_token_file=Path(state_dir) / "token"))
sys.stdout.write("\n" + json.dumps([code, out.getvalue()]) + "\n")
"""


def claude_mcp_flags(claude):
    return flag_failures(claude.binary, MCP_ADD[:2], MCP_ADD, claude.env)


def claude_mcp_failures(claude):
    """Registering, reading back and removing Orc's MCP server the way
    ``orc-mcp setup`` does (app-plugins/mcp/mcp_cli.py)."""
    command = str(claude.root / "bin" / "orc-mcp")
    steps = (
        (MCP_ADD + ("orc", "--", command, "stdio"), True),
        (MCP_GET + ("orc",), True),
        (MCP_REMOVE + ("orc",) + MCP_REMOVE_FLAGS, True),
        (MCP_GET + ("orc",), False),
    )
    for index, (args, succeeds) in enumerate(steps):
        done = claude.run(*args)
        if (done.returncode == 0) != succeeds:
            return ["`claude %s` %s, which `orc-mcp setup` relies on: %s"
                    % (" ".join(args[:2]), "failed" if succeeds else "still found a removed server",
                       (done.stderr or done.stdout).strip()[:200])]
        if index == 1 and command not in done.stdout:
            return ["`claude mcp get orc` no longer prints the registered command, which `orc-mcp setup` reads "
                    "to replace a registration whose orc-mcp is gone"]
    return []


def codex_mcp_failures(s):
    """``orc-mcp setup --clients codex`` registering, keeping and replacing
    its server through ``codex mcp add``, ``get`` and ``remove``."""
    folder = s.root / "mcp"
    folder.mkdir(exist_ok=True)
    command = folder / "orc-mcp"
    command.write_text("")
    failures = {
        "register": "`codex mcp add orc -- ...` did not register Orc's MCP server",
        "keep": "`codex mcp get orc` no longer shows a registered server's command the way orc-mcp setup "
                "reads it, so setup cannot tell a current registration from a stale one",
        "replace": "`codex mcp get` or `codex mcp remove orc` no longer lets orc-mcp setup replace a "
                   "registration whose orc-mcp is gone",
    }
    env = {**s.env, "PYTHONDONTWRITEBYTECODE": "1",
           "PATH": os.pathsep.join([str(Path(s.binary).parent), s.env["PATH"]])}
    for name, expected in MCP_SETUP_REPLIES:
        failure = failures[name]
        if name == "replace":
            command.unlink()
        try:
            done = subprocess.run(
                [sys.executable, "-c", _CODEX_MCP_READER, str(ORC_ROOT / "ui"),
                 str(MCP_PLUGIN), str(command), str(folder / "state")],
                env=env, cwd=str(s.work), capture_output=True, text=True,
                timeout=COMMAND_SECONDS, stdin=subprocess.DEVNULL)
            lines = done.stdout.strip().splitlines()
            if done.returncode != 0 or not lines:
                return ["Orc's orc-mcp setup stopped: " + (done.stderr.strip()[-400:] or "exit %d" % done.returncode)]
            code, output = json.loads(lines[-1])
        except (OSError, ValueError, subprocess.SubprocessError) as error:
            return ["Orc's orc-mcp setup stopped: " + str(error)]
        if code != 0 or expected not in output:
            return ["%s (orc-mcp setup said: %s)" % (failure, " ".join(output.split())[:300])]
    return []


def compat_steps(cli):
    if cli == "claude":
        return [claude_mcp_flags, claude_mcp_failures]
    if cli == "codex":
        return [codex_mcp_failures]
    return []
