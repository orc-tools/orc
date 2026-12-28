"""Amp as an Orc agent: what core asks a harness package about its agent.

Amp takes whole runs, so nothing here starts a turn. This reads the runs Orc
worked on through Amp before that, and checks the commands Orc still gives it.
Core imports it only while the Amp package is enabled (``ui/harnesses.py``).
"""
import contextlib
import os
import re
import threading

import run_chat
from keyed_locks import KeyedLocks

from . import amp_headless, amp_threads

MANIFEST = amp_headless.MANIFEST
SIGNED_OUT = "Amp is not signed in. Run amp login on the host, then try again."
# The sidebar already bounds its own parallel exports. Leave room alongside
# it for a download, a launch and two independent conversations.
LIST_LOCK = threading.Lock()
_PARALLEL = 4
_slots = threading.BoundedSemaphore(_PARALLEL)
_gate = threading.Lock()
_operations = KeyedLocks()

# The npm package the daily compatibility check installs its newest release from.
COMPAT_PACKAGE = "@ampcode/cli"


@contextlib.contextmanager
def account_access(operation):
    """Serialize one thread's actions, not every CLI call on the computer.
    A login change (None) stops admissions and waits for all slots to drain.
    Take a queue's lock first so queued requests don't occupy slots."""
    with contextlib.ExitStack() as stack:
        if operation is not None:
            stack.enter_context(_operations(operation))
        with _gate:
            for _ in range(_PARALLEL if operation is None else 1):
                stack.enter_context(_slots)
        yield


def compat_probe(binary):
    """What changed in Amp's command line that Orc relies on. Amp's model
    service cannot be scripted, so this checks only the flags and commands
    Orc passes, not a real thread."""
    import harness_compat

    # A model mode takes its effort as a flag, Claude Code mode as a feature.
    modes = [flag for mode in amp_headless.AMP_LAUNCH_MODES
             for flag in amp_headless.amp_flags(mode, "high", fast=mode in amp_headless.AMP_FAST_MODES)]
    checks = (
        ((), ["-ox", "--project", "--attach", "--title", "--label", *modes]),
        (("projects", "status"), ["--json"]), (("projects", "get"), ["--json"]),
        (("threads", "list"), ["--json", "--limit"]), (("threads", "export"), []),
        (("files", "get"), ["--output"]),
        (("threads", "continue"), ["-ox"]), (("threads", "archive"), ["--unarchive"]),
        (("top",), ["--stream-jsonl"]), (("sync",), ["--apply", "--checkout"]),
        (("account", "list"), ["--json"]), (("account", "switch"), []), (("usage",), []))
    failures = []
    top = None
    for command, argv in checks:
        named = " ".join(("amp", *command))
        try:
            # A subcommand's help leaves out most of the global options.
            top = harness_compat.help_text(binary) if top is None else top
            text = harness_compat.help_text(binary, *command) if command else top
        except (OSError, harness_compat.subprocess.SubprocessError) as error:
            failures.append("`%s --help` did not run: %s" % (named, error))
            continue
        if command and not re.search(r"Usage: amp %s\b" % r"\s+".join(command), text):
            failures.append("Amp has no `%s` command, which Orc runs" % named)
            continue
        failures += harness_compat.missing_flag_failures(named, text + top, argv)
    return list(dict.fromkeys(failures))


def check_launch(model, effort, fast=False):
    if model not in amp_headless.AMP_LAUNCH_MODES:
        raise ValueError("unknown Amp mode")
    if effort not in MANIFEST["effortLevels"]:
        raise ValueError("invalid effort level")
    if not isinstance(fast, bool) or (fast and model not in amp_headless.AMP_FAST_MODES):
        raise ValueError("Fast is only for Codex models on Amp")


def session_id(run_dir):
    return amp_headless.amp_thread_id(run_dir)


def sync_transcript(run_dir, final=False, strict=False):
    return amp_headless.sync_amp_transcript(run_dir, final=final, strict=strict)


def thread_link(run_dir):
    thread = amp_headless.amp_thread_id(run_dir)
    return {"url": amp_threads.thread_url(thread), "name": "Amp thread " + thread} if thread else None


def set_archived(run_dir, archived):
    amp_headless.set_amp_thread_archived(run_dir, archived)


def _amp_command(data, cwd):
    command = data.get("command") or data.get("cmd") or ""
    return "command", run_chat._first_line(command, 400), run_chat.clip(command, run_chat.DETAIL_LIMIT), {}


def _amp_edit(data, cwd):
    path = data.get("path") or data.get("file_path")
    return "edit", run_chat.display_path(path, cwd), None, (
        {"fullPath": path} if isinstance(path, str) and os.path.isabs(path) else {})


def _amp_patch(data, cwd):
    paths = AMP_PATCH_FILE.findall(data.get("patchText") or "")
    title = run_chat.display_path(paths[0], cwd) if paths else "Edited files"
    if len(paths) > 1:
        title += " and %d more" % (len(paths) - 1)
    return "edit", title, None, (
        {"fullPath": paths[0]} if len(paths) == 1 and os.path.isabs(paths[0]) else {})


AMP_PATCH_FILE = re.compile(r"^\*\*\* (?:Add|Update|Delete) File: (.+)$", re.M)

# Amp calls its own tools, not Claude Code's. Its GPT modes edit through
# apply_patch rather than edit_file.
CHAT_TOOLS = {
    "shell_command": _amp_command,
    "edit_file": _amp_edit,
    "create_file": _amp_edit,
    "apply_patch": _amp_patch,
    "skill": lambda data, cwd: ("skill", run_chat.clip(data.get("name") or data.get("skill") or "skill", 200), None, {}),
    "web_search": lambda data, cwd: ("web", run_chat.clip(data.get("query") or data.get("objective") or "", 400), None, {}),
    "read_web_page": lambda data, cwd: ("web", run_chat.clip(data.get("url") or "", 400), None, {}),
}
