"""One small Claude call: a quick piece of writing, or what one MCP tool answers.

Both run from an empty folder with no settings and no saved session. A piece of
writing gets no tools and no MCP servers. The other gets one tool of one server.
"""
from __future__ import annotations

import contextlib
import json
import os
import shutil
import subprocess
import tempfile
import threading
from pathlib import Path

import headless_session

MODEL = "haiku"
# Claude Code cuts an MCP answer at 25,000 tokens unless this says otherwise.
WHOLE_ANSWER = {"MAX_MCP_OUTPUT_TOKENS": "250000"}


class QuickError(Exception):
    """Why no reply came back, worded for the person who asked."""


class SignedOut(QuickError):
    """Claude has no sign-in for the service it was asked to read."""


def binary(override_env=None):
    return (override_env and os.environ.get(override_env)) or headless_session.agent_binary("claude")


def _argv(model, consequence, *output, override_env=None):
    command = binary(override_env)
    if not shutil.which(command):
        raise QuickError("Claude Code is not installed, %s." % consequence)
    return [command, "-p", "--model", model, "--effort", "low", "--tools", "",
            "--setting-sources", "", "--strict-mcp-config", "--no-session-persistence",
            "--output-format", *output]


def ask(request, *, noun, consequence, timeout, override_env=None, run=subprocess.run, model=MODEL):
    """Claude's reply to ``request``, stripped. ``noun`` names the reply
    and ``consequence`` explains what the caller cannot do without Claude Code."""
    argv = _argv(model, consequence, "text", override_env=override_env)
    with tempfile.TemporaryDirectory(prefix="orc-quick-") as cwd:
        try:
            result = run(argv, input=request, cwd=cwd, env=headless_session.standalone_env(), capture_output=True,
                         text=True, timeout=timeout)
        except OSError:
            raise QuickError("Claude Code could not be started, %s." % consequence) from None
        except subprocess.TimeoutExpired:
            raise QuickError("The %s took longer than %d seconds. Try again." % (noun, timeout)) from None
    text = (result.stdout or "").strip()
    if result.returncode or not text:
        raise QuickError("Claude Code returned no %s. Try again." % noun)
    return text


def object_in(reply):
    """The JSON object in a reply, with or without a code fence or words round it, or None."""
    text = str(reply or "")
    start, end = text.find("{"), text.rfind("}")
    try:
        value = json.loads(text[start:end + 1]) if 0 <= start < end else None
    except ValueError:
        return None
    return value if isinstance(value, dict) else None


def fetch(server, config, tool, given, *, called, consequence, timeout, env=None, model=MODEL, note=""):
    """What one tool of an MCP server answers to ``given``, read with the sign-in
    Claude keeps for that server: its words, and whether they are an error.

    ``config`` is the server as Claude lists it, ``called`` its name for people,
    ``env`` what picks a Claude login and ``note`` what Claude should know of the
    tool. Claude can use this tool and nothing else, and is stopped as soon as it
    has answered, so it never acts on what it says."""
    argv = _argv(model, consequence, "stream-json", "--verbose")
    name = "mcp__%s__%s" % (server, tool)
    request = ("Call %s exactly once with these arguments: %s. Whatever it answers, reply DONE and nothing else.%s"
               % (tool, json.dumps(given), " " + note if note else ""))
    # Once more if Claude went without calling it, or changed what it was told to ask.
    for _ in range(2):
        with tempfile.TemporaryDirectory(prefix="orc-quick-") as cwd:
            servers = Path(cwd, "servers.json")
            servers.write_text(json.dumps({"mcpServers": {server: config}}), encoding="utf-8")
            try:
                process = subprocess.Popen(
                    [*argv, "--mcp-config", str(servers), "--allowedTools", name], cwd=cwd, text=True,
                    encoding="utf-8", errors="replace", stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                    stderr=subprocess.DEVNULL, env=headless_session.standalone_env(extra={**WHOLE_ANSWER, **(env or {})}))
            except OSError:
                raise QuickError("Claude Code could not be started, %s." % consequence) from None
            with _stopped_after(process, timeout) as late:
                with contextlib.suppress(OSError):
                    process.stdin.write(request)
                    process.stdin.close()
                answer = _answer(process.stdout, server, name, given, called)
        if answer:
            return answer
        if late.is_set():
            raise QuickError("%s took longer than %d seconds to answer. Try again." % (called, timeout))
    raise QuickError("Claude did not ask %s. Try again." % called)


@contextlib.contextmanager
def _stopped_after(process, timeout):
    """Ends the process with the block, or after ``timeout`` seconds, which sets the event this gives."""
    late = threading.Event()

    def expire():
        late.set()
        process.kill()

    timer = threading.Timer(timeout, expire)
    timer.daemon = True
    timer.start()
    try:
        yield late
    finally:
        timer.cancel()
        process.terminate()
        try:
            process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()
        process.stdout.close()


def _answer(lines, server, name, given, called):
    """The tool's answer to the one call Claude was told to make, as ``fetch``
    gives it, or None when Claude ended without making it."""
    asked = None
    for line in lines:
        try:
            event = json.loads(line)
        except ValueError:
            continue
        kind = event.get("type")
        if kind == "system":
            state = next((row.get("status") for row in event.get("mcp_servers") or [] if row.get("name") == server), None)
            if state == "needs-auth":
                raise SignedOut("Claude isn’t signed in to %s." % called)
            if state == "failed":
                raise QuickError("Claude could not reach %s. Try again." % called)
        if kind == "result" and event.get("is_error"):
            why = " ".join(_words(event.get("result")).split())[:300]
            raise QuickError("Claude could not ask %s%s" % (called, ": " + why if why else ". Try again."))
        message = event.get("message")
        parts = message.get("content") if isinstance(message, dict) else None
        for part in parts if isinstance(parts, list) else []:
            if part.get("type") == "tool_use" and part.get("name") == name and part.get("input") == given:
                asked = part.get("id")
            elif part.get("type") == "tool_result" and asked and part.get("tool_use_id") == asked:
                failed = bool(part.get("is_error"))
                # What Claude is given to read can be cut. The other copy is whole.
                whole = "" if failed else _words(event.get("tool_use_result"))
                return whole or _words(part.get("content")), failed
    return None


def _words(value):
    """The text of an answer, however Claude Code wraps it."""
    if isinstance(value, dict):
        value = value.get("content")
    if isinstance(value, list):
        value = "\n".join(part["text"] for part in value if isinstance(part, dict) and isinstance(part.get("text"), str))
    return value if isinstance(value, str) else ""
