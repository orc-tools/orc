"""Run one script step: sandboxed by default, or as the person when they chose full access."""
from __future__ import annotations

import contextlib
import json
import os
import shlex
import signal
import subprocess
import tempfile
import time
from pathlib import Path

import deploys
import qa_sandbox

from . import notices
from .engine import require
from .watches import last_line

SECONDS = 600
OUTPUT_CHARS = 20000
FILES = {"bash": "script.sh", "python": "script.py", "typescript": "script.ts"}


class Failed(ValueError):
    """A script that ended badly, with what it printed."""

    def __init__(self, message, output=""):
        super().__init__(message)
        self.output = output


def approvals(rule):
    """What approving each script step of `rule` covers, or None for its other steps: the script, where and
    when it runs, and the steps before it, whose results it reads. Only a rename is free."""
    earlier = []
    for step in notices.named(rule.get("actions", [])):
        # A webhook's saved address and secret live in Settings, not in the draft.
        known = {"type": "webhook"} if step["type"] == "webhook" else {
            key: value for key, value in step.items() if key != "approved"}
        earlier.append(known)
        yield [rule.get("project") or "", rule["trigger"], rule["filters"], [*earlier]] if step["type"] == "script" else None


def approve(steps):
    return [{**step, "approved": True} if step["type"] == "script" else step for step in steps]


def waiting(rule):
    return any(step["type"] == "script" and not step.get("approved") for step in rule["actions"])


def command(step, path):
    """The shell line that runs the script saved at `path`, which is already quoted."""
    if step["language"] == "bash":
        return "bash " + path
    if step["language"] == "python":
        return "python3 " + path
    # The sandbox's only way out is its proxy, which older Node's fetch ignores.
    node = qa_sandbox.find_node(proxy=bool(step["sites"]))
    require(node, "TypeScript that reaches sites needs Node.js %s or newer." % qa_sandbox.PROXY_NODE_VERSIONS
            if step["sites"] else "TypeScript needs Node.js %d.%d or newer." % qa_sandbox.MIN_NODE_VERSION)
    return ("NODE_USE_ENV_PROXY=1 " if step["sites"] else "") + "%s --experimental-strip-types --no-warnings %s" % (
        shlex.quote(node), path)


def prepare(step, folder, private):
    """`(argv, env, cleanup)` for the step. It never falls back from the sandbox to full access."""
    name, body = FILES[step["language"]], step["text"] + "\n"
    if step["access"] == "full":
        path = Path(private) / name
        path.write_text(body, encoding="utf-8")
        env = deploys.deploy_env()
        return [deploys.login_shell(env), "-lc", command(step, shlex.quote(str(path)))], env, []
    try:
        argv, env, cleanup = qa_sandbox.prepare_run(command(step, '"$HOME"/' + name), folder, domains=step["sites"])
    except qa_sandbox.SandboxError as error:
        raise ValueError("The sandbox could not start, so the script did not run: %s" % error) from None
    try:
        (Path(env["HOME"]) / name).write_text(body, encoding="utf-8")
    except BaseException:
        qa_sandbox.cleanup_paths(cleanup)
        raise
    return argv, env, cleanup


def tail(stream):
    # Four bytes is the most one character takes.
    stream.seek(max(0, stream.seek(0, os.SEEK_END) - OUTPUT_CHARS * 4))
    return stream.read().decode("utf-8", "replace")[-OUTPUT_CHARS:].strip()


def run(step, folder, event, previous, stop):
    """Run the script in `folder` with the earlier step's result on stdin and the event in ORC_EVENT."""
    with tempfile.TemporaryDirectory(prefix="orc-script-") as private, tempfile.TemporaryFile() as given, \
            tempfile.TemporaryFile() as out, tempfile.TemporaryFile() as err:
        given.write(previous.encode())
        given.seek(0)
        argv, env, cleanup = prepare(step, folder, private)
        try:
            env["ORC_EVENT"] = json.dumps(event)
            try:
                process = subprocess.Popen(argv, cwd=folder, env=env, stdin=given, stdout=out, stderr=err,
                                           start_new_session=True)
            except OSError as error:
                raise ValueError("The script could not start: %s" % error) from None
            ended = ""
            try:
                deadline = time.monotonic() + SECONDS
                while process.poll() is None and not ended:
                    if stop.wait(.1):
                        ended = "Automations stopped before the script finished."
                    elif time.monotonic() >= deadline:
                        ended = "The script took longer than %d minutes." % (SECONDS // 60)
            finally:
                if process.poll() is None:
                    with contextlib.suppress(OSError, subprocess.TimeoutExpired):
                        os.killpg(process.pid, signal.SIGTERM)
                        # orc-ui force-kills a server that takes 2 seconds to close.
                        process.wait(.5 if stop.is_set() else 2)
                # Anything it left in the background ends too, unless it moved to a session of its own.
                with contextlib.suppress(OSError):
                    os.killpg(process.pid, signal.SIGKILL)
                process.wait()
        finally:
            qa_sandbox.cleanup_paths(cleanup)
        output, errors = tail(out), tail(err)
    if process.returncode == 0 and not ended:
        return {"result": last_line(output) or "Script finished", "output": output}
    said = last_line(errors, output)
    raise Failed(ended or "The script exited %d%s" % (process.returncode, ": " + said if said else ""),
                 "\n".join(filter(None, (output, errors))))
