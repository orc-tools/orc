"""Cold, tool-free provider sessions for a supplied snapshot only."""

import base64
import json
import os
from pathlib import Path
import subprocess
import tempfile

import claude_warm_worker
import harness_accounts
import harnesses
import headless_session
import model_defaults
import permission_modes
import staged_images

# These take pictures with the message. Any other agent would need a tool that
# reads files, so it answers from the text alone.
SEES_PICTURES = ("claude", "codex")


def _environment(extra=None):
    base = {key: os.environ[key] for key in (
        "HOME", "PATH", "USER", "LOGNAME", "LANG", "LC_ALL", "TMPDIR", "SHELL",
        "SSL_CERT_FILE", "SSL_CERT_DIR", "HTTPS_PROXY", "NO_PROXY",
    ) if key in os.environ}
    return headless_session.standalone_env(base, extra)


def launch(agent, account, model, effort=None):
    if agent not in ("claude", "codex"):
        raise ValueError("This agent has no tool-free review mode.")
    account_env = harness_accounts.launch_env(agent, account)
    if account and account != harness_accounts.default_account(agent) and not account_env:
        raise ValueError("The selected account is unavailable. Reconnect it before retrying.")
    env = _environment(account_env)
    model = model or model_defaults.launch_default(agent)
    selection = ["--model", model] if model else []
    if effort:
        selection += (["-c", "model_reasoning_effort=" + json.dumps(effort)]
                      if agent == "codex" else ["--effort", effort])
    if agent == "claude":
        argv = [headless_session.agent_binary(agent), "-p", "--output-format", "stream-json",
                "--verbose", "--restricted", "--safe-mode", "--permission-mode", "dontAsk",
                "--permission-prompts", "none", "--tools", "", "--strict-mcp-config",
                "--setting-sources", "", "--no-session-persistence", *selection]
    else:
        args = [*permission_modes.codex_no_tools_args(), *selection]
        argv = headless_session.turn_argv(agent, extra_args=args)
    return argv, env


def with_pictures(agent, argv, prompt, paths):
    """The stdin for a ``launch`` that also shows the pictures at ``paths``, in
    that order. The provider gets the pixels directly, never a file tool."""
    if agent == "codex":
        argv[-1:-1] = [arg for path in paths for arg in ("--image", str(path))]
        return prompt
    argv.extend(["--input-format", "stream-json"])
    blocks = []
    for path in paths:
        body = Path(path).read_bytes()
        blocks.append({"type": "image", "source": {"type": "base64", "media_type": staged_images.image_type(body),
                                                   "data": base64.b64encode(body).decode("ascii")}})
    blocks.append({"type": "text", "text": prompt})
    return claude_warm_worker.encode_user_message(blocks).decode()


def agents():
    """The agents ``ask`` can put a question to: core's, then each offered
    harness that can start a turn without tools."""
    return ("claude", "codex", *(agent for agent, module in harnesses.enabled().items()
                                 if hasattr(module, "tool_free_argv")))


def ask(agent, model, prompt, pictures=(), *, timeout, account=None):
    """One answer from ``agent``, with no tools and no saved session, or "" when
    it gave none. ``pictures`` holds image bytes, for an agent in SEES_PICTURES.
    Raises ValueError for a choice the agent cannot run, OSError when its CLI
    does not start and subprocess.TimeoutExpired after ``timeout`` seconds."""
    with tempfile.TemporaryDirectory(prefix="orc-ask-") as folder:
        cwd = Path(folder, "empty")
        cwd.mkdir(mode=0o700)
        if agent in SEES_PICTURES:
            argv, env = launch(agent, account, model)
            paths = []
            for number, body in enumerate(pictures, 1):
                kind = (staged_images.image_type(body) or "image/jpeg").split("/")[1]
                paths.append(Path(folder, "picture-%d.%s" % (number, kind)))
                paths[-1].write_bytes(body)
            if paths:
                prompt = with_pictures(agent, argv, prompt, paths)
        elif account:
            raise ValueError("This agent cannot choose an account for a tool-free turn.")
        elif agent in agents():
            module = harnesses.get(agent)
            argv, env = module.tool_free_argv(headless_session.agent_binary(agent), cwd, model), _environment()
            prompt = module.encode_prompt(prompt)
        else:
            raise ValueError(harnesses.refusal(agent) or "%s cannot answer without tools." % harnesses.label(agent))
        result = subprocess.run(argv, input=prompt, cwd=cwd, env=env, capture_output=True, text=True,
                                encoding="utf-8", errors="replace", timeout=timeout)
    return "" if result.returncode else _reply(_events(result.stdout))


def _events(output):
    for line in output.splitlines():
        try:
            event = json.loads(line)
        except ValueError:
            continue
        if isinstance(event, dict):
            yield event


def _reply(events):
    """The last answer among a turn's ``events``, or ""."""
    for event in reversed(list(events)):
        item = event.get("item") or {}
        if event.get("type") == "result":
            text = "" if event.get("is_error") else event.get("result")
        elif event.get("type") == "item.completed" and item.get("type") == "agent_message":
            text = item.get("text")
        elif event.get("event") == "result":
            text = (event.get("result") or {}).get("response")
        else:
            continue
        return text.strip() if isinstance(text, str) else ""
    return ""


def answer(folder, turn):
    return _reply(headless_session.turn_events(folder, turn))
