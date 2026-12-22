"""One check of a watch: has the thing it waits for happened yet?

A check answers `met`, `waiting` or `ended` with a line saying what it saw, or
raises ValueError when it could not look. It never changes anything itself.
"""
from __future__ import annotations

import os
import subprocess
from pathlib import Path

from . import github
from .engine import require, watch_target

COMMAND_SECONDS = 120
FAILURE_LIMIT = 3
OUTPUT_LIMIT = 300


def pull_request(check):
    pull = github.read(check["repo"], "pulls/%d" % check["number"])
    name = watch_target(check)
    if pull.get("merged") or pull.get("merged_at"):
        return "met", name + " merged"
    if pull.get("state") == "closed":
        return "ended", name + " closed without merging"
    return "waiting", name + " is still open"


def last_line(*texts):
    for text in texts:
        lines = [line.strip() for line in (text or "").splitlines() if line.strip()]
        if lines:
            line = lines[-1]
            return line if len(line) <= OUTPUT_LIMIT else line[:OUTPUT_LIMIT - 1] + "…"
    return ""


def command(check, project):
    require(check.get("approved"), "Turn this watch on in Automations to approve its command.")
    folder = project if project and os.path.isdir(project) else str(Path.home())
    try:
        done = subprocess.run(["/bin/sh", "-c", check["command"]], cwd=folder, capture_output=True, text=True,
                              stdin=subprocess.DEVNULL, timeout=COMMAND_SECONDS, errors="replace")
    except subprocess.TimeoutExpired:
        raise ValueError("The command took longer than %d seconds." % COMMAND_SECONDS) from None
    except OSError as error:
        raise ValueError("The command could not start: %s" % error) from None
    said = last_line(done.stdout, done.stderr)
    if done.returncode == 0:
        return "met", said or "The command succeeded"
    if done.returncode == 1:
        return "waiting", said or "Not yet"
    raise ValueError("The command exited %d%s" % (done.returncode, ": " + said if said else ""))


def check(rule, allow_network):
    spec = rule["trigger"]["check"]
    if spec["type"] == "pr":
        require(allow_network, "GitHub is unavailable on this instance.")
        return pull_request(spec)
    return command(spec, rule.get("project"))
