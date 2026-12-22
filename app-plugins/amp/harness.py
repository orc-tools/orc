"""Amp as an Orc agent: what core asks a harness package about its agent.

Core imports this only while the Amp package is enabled (``ui/harnesses.py``).
"""
import contextlib
import json
import os
import re
import shutil
import subprocess
import threading
import time
import urllib.parse

import headless_session
import run_chat

from . import amp_accounts, amp_headless, amp_session

MANIFEST = amp_headless.MANIFEST
LABEL = MANIFEST["label"]
# Every Amp turn already allows all tools; it has no other mode to pick.
PERMISSION_MODES = {"bypass": []}
EFFORT_LEVELS = tuple(MANIFEST["effortLevels"])
# Amp's turns read it as their `fast` thread feature.
FAST_ARGS = ["--fast"]
MODES = tuple(mode["id"] for mode in MANIFEST["modes"])
DEFAULT_MODEL = MODES[0]
REVIEWS = False
SIGNED_OUT = "Amp is not signed in. Sign in under Settings → Account, then try again."


def turn_argv(binary, *, session_id=None, resume=False, extra_args=()):
    return amp_headless.amp_turn_argv(binary, session_id=session_id, resume=resume, extra_args=extra_args)


# The npm package the daily compatibility check installs its newest release from.
COMPAT_PACKAGE = "@ampcode/cli"
# Amp accepts this without listing it in --help, which names the setting
# instead, and ignores any option it does not know, so help is the only check.
UNLISTED_FLAGS = {"--dangerously-allow-all": "amp.dangerouslyAllowAll"}


def compat_probe(binary):
    """What changed in Amp's command line that Orc relies on. Amp's model
    service cannot be scripted, so this checks only the flags and commands
    Orc passes, not a real turn."""
    import harness_compat

    thread = "T-00000000-0000-0000-0000-000000000000"
    extra = ["--model", MODES[0], "--fast", "--effort", "high", "--mcp-config", "{}"]
    # A model mode takes its effort as a flag, Claude Code mode as a feature.
    model_mode = next(mode for mode in MODES if mode not in amp_headless.AMP_CLAUDE_CODE_MODELS)
    checks = ((), turn_argv(binary, extra_args=extra)), \
        ((), turn_argv(binary, extra_args=["--model", model_mode, "--effort", "high"])), \
        (("threads", "continue"), turn_argv(binary, session_id=thread, resume=True, extra_args=extra)), \
        (("threads", "archive"), ["--unarchive"]), (("threads", "delete"), []), \
        (("account", "list"), ["--json"]), (("usage",), [])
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
        listed = text + top + "".join(" %s " % flag for flag, setting in UNLISTED_FLAGS.items() if setting in top)
        failures += harness_compat.missing_flag_failures(named, listed, argv)
    return list(dict.fromkeys(failures))


def takes_effort(model):
    return (model or DEFAULT_MODEL) in MODES


def check_launch(model, effort):
    if model is not None and model not in MODES:
        raise ValueError("unknown Amp mode")
    if effort is not None and effort not in EFFORT_LEVELS:
        raise ValueError("invalid effort level")


def launch_prompt(meta, run_dir, entry, arguments, **kwargs):
    return amp_session.launch_prompt(meta, run_dir, entry, arguments, **kwargs)


def turn_prompt(meta, text, **kwargs):
    return amp_session.turn_prompt(meta, text, **kwargs)


def session_id(run_dir):
    return amp_headless.amp_thread_id(run_dir)


def before_turn(run_dir):
    # Pruning drops old turn logs, and they are Amp's only local history.
    amp_headless.sync_amp_transcript(run_dir)
    if _signed_out():
        raise headless_session.HeadlessError(SIGNED_OUT, "spawn_failed")


def _signed_out():
    """Whether a turn would only wait for a browser sign-in nobody sees. Only
    an empty account list says so: a CLI that cannot list its accounts runs
    the turn and reports its own trouble."""
    env = headless_session.child_env(os.environ)
    if env.get("AMP_API_KEY"):
        return False
    try:
        return not amp_accounts.list_accounts(headless_session.agent_binary("amp"), env=env, timeout=10)
    except (OSError, subprocess.SubprocessError, ValueError):
        return False


def sync_transcript(run_dir, final=False, strict=False):
    return amp_headless.sync_amp_transcript(run_dir, final=final, strict=strict)


def thread_link(run_dir):
    thread = amp_headless.amp_thread_id(run_dir)
    return {"url": "https://ampcode.com/threads/" + urllib.parse.quote(thread, safe=""), "name": "Amp thread " + thread} if thread else None


def set_archived(run_dir, archived):
    amp_headless.set_amp_thread_archived(run_dir, archived)


def task_selection(model, effort):
    check_launch(model, effort)
    return {"agent": "amp", "model": model or DEFAULT_MODEL, "effort": effort}


def orchestration_provider():
    # Amp is not a Run Control task agent, so the coordinator's own Amp is
    # offered only to an Amp coordinator. Each Amp mode picks its own model,
    # and every Amp turn already allows all tools.
    return {"providerInstanceId": "amp", "provider": "amp", "runtimeModes": ["inherit"],
            "options": {"effort": list(EFFORT_LEVELS), "fast": True},
            "models": [{"id": mode["id"], "name": mode["label"]} for mode in MANIFEST["modes"]]}


def orchestration_args(server):
    # Amp has no system-prompt flag; each turn's <orc-context> block carries
    # the orchestration instructions instead.
    return ["--mcp-config", json.dumps({"orc-orchestrator": server})]


_ACCOUNT_LOCK = threading.Lock()


def _list_accounts(run=subprocess.run, which=shutil.which):
    binary = which("amp")
    if not binary:
        return None, []
    try:
        rows = amp_accounts.list_accounts(binary, run=run, timeout=5)
    except (OSError, subprocess.SubprocessError, ValueError):
        return None, []
    rows = [row for row in rows if row.get("email")]
    if not rows:
        return None, []
    active = str(amp_accounts.active_account(rows)["email"])
    seen = [active] + [str(row["email"]) for row in rows if str(row["email"]) != active]
    return active, list(dict.fromkeys(seen))


def default_account():
    """The currently active saved Amp account email, or None."""
    return _list_accounts()[0]


# Every open window asks for the accounts with its settings, and listing them
# starts the CLI, so a listing answers for as long as the Accounts card's does.
ACCOUNTS_SECONDS = 15
_LISTED = {"at": None, "accounts": []}


def available_accounts():
    """Saved Amp account emails, the active account first."""
    at = _LISTED["at"]
    if at is None or time.monotonic() - at >= ACCOUNTS_SECONDS:
        now = time.monotonic()
        _LISTED.update(accounts=_list_accounts()[1], at=now)
    return list(_LISTED["accounts"])


def forget_accounts():
    """List the accounts again on the next ask, after a sign-in or switch."""
    _LISTED["at"] = None


@contextlib.contextmanager
def prepare_account_launch(account, *, run=subprocess.run, which=shutil.which):
    """Switch Amp's active account under a lock held across subprocess spawn so
    concurrent Amp turns do not overwrite each other's selected account."""
    if not account:
        yield
        return
    with _ACCOUNT_LOCK:
        binary = which("amp")
        if binary:
            active, _ = _list_accounts(run=run, which=which)
            if active != account:
                done = run([binary, "account", "switch", account], capture_output=True, text=True,
                           timeout=15, stdin=subprocess.DEVNULL)
                if done.returncode != 0:
                    detail = (done.stderr or done.stdout or "").strip()[:200] or "amp account switch failed"
                    raise RuntimeError(f"Could not switch Amp account to {account}: {detail}")
                forget_accounts()
        yield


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
