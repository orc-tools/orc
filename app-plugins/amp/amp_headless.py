"""Amp's headless turns: their argv, the transcript Orc gathers from their
logs, and their threads.

Amp keeps its threads on ampcode.com, so its turns' output is gathered into
``amp-transcript.jsonl`` in the run's ``.headless/`` folder, where Chat reads
it as it reads a Claude transcript.
"""
import json
import os
import re
import subprocess
from pathlib import Path

import headless_session
import headless_transcript


MANIFEST = json.loads((Path(__file__).resolve().parent / "orc-plugin.json").read_text())["contributes"]["harness"]
AMP_LAUNCH_MODES = tuple(mode["id"] for mode in MANIFEST["modes"])
# Claude Code mode runs the Claude model it is pinned to, on the Claude
# subscription linked to Amp. Opus 5.6 and Sonnet 5.6 run in it because Amp's
# own model table lacks them. Amp rejects Codex CLI as an external agent, so
# every other mode is a model it names itself, as ``provider/name``.
AMP_CLAUDE_CODE_MODE = "claude-code"
AMP_CLAUDE_CODE_MODELS = {
    mode["id"]: mode["model"] for mode in MANIFEST["modes"]
    if mode["id"] in (AMP_CLAUDE_CODE_MODE, "anthropic/claude-opus-5-6", "anthropic/claude-sonnet-5-6")}
# Every mode a run may have started in. Later turns rebuild ``-m`` from the
# launch flags, so runs started in the retired medium and high modes keep them.
AMP_MODES = (*AMP_LAUNCH_MODES, "medium", "high")
# Without --no-archive-after-execute a turn archives its thread and the next
# turn cannot continue it.
AMP_TURN_ARGS = ("-x", "--stream-json", "--dangerously-allow-all",
                 "--no-archive-after-execute", "--no-ide", "--no-notifications")
AMP_THREAD_ID = re.compile(r"T-[0-9A-Za-z-]{8,64}")
AMP_TRANSCRIPT = "amp-transcript.jsonl"


def amp_flags(extra_args, resume=False):
    """The launch flags Amp keeps: the mode ``--model`` names, or Claude Code
    mode on Opus 5.5 when it names none of ``AMP_MODES``, the mode's ``--effort``,
    ``--fast``, and Orchestrate's ``--mcp-config``. Every other launch flag is
    Claude's or Codex's and means nothing to Amp."""
    extra = list(extra_args or [])

    def value(flag):
        return extra[extra.index(flag) + 1] if flag in extra[:-1] else None

    mode = value("--model") if value("--model") in AMP_MODES else AMP_CLAUDE_CODE_MODE
    effort = value("--effort")
    pinned = AMP_CLAUDE_CODE_MODELS.get(mode)
    flags = ["-m", AMP_CLAUDE_CODE_MODE if pinned else mode]
    # Amp keeps the thread's features from its first turn, so repeating them
    # on `threads continue` changes nothing.
    features = ["fast"] if "--fast" in extra else []
    if pinned:
        features.append("model:" + pinned)
        if effort:
            features.append("effort:" + effort)
    elif effort and mode in AMP_LAUNCH_MODES and not resume:
        # Amp sets a model's effort only on a new thread, which then keeps it.
        flags += ["--effort", effort]
    if features:
        flags += ["--features", ",".join(features)]
    if value("--mcp-config"):
        flags += ["--mcp-config", value("--mcp-config")]
    return flags


def amp_turn_argv(binary, *, session_id=None, resume=False, extra_args=()):
    turn = [*AMP_TURN_ARGS, *amp_flags(extra_args, resume)]
    if not resume:
        return [binary, *turn]
    if not isinstance(session_id, str) or not AMP_THREAD_ID.fullmatch(session_id):
        raise headless_session.HeadlessError("a resumed Amp turn needs a thread id", "no_session")
    return [binary, "threads", "continue", session_id, *turn]


def sync_amp_transcript(run_dir, final=False, strict=False):
    return headless_transcript.sync(run_dir, "amp", final=final, strict=strict)


def amp_thread_id(run_dir):
    """The Amp thread this run's turns continue, from the first ``init``
    record Amp wrote, or None before it reported one."""
    try:
        with open(sync_amp_transcript(run_dir)) as handle:
            for line in handle:
                try:
                    record = json.loads(line)
                except ValueError:
                    continue
                if isinstance(record, dict) and record.get("type") == "system" \
                        and record.get("subtype") == "init":
                    thread = record.get("session_id")
                    return thread if isinstance(thread, str) and AMP_THREAD_ID.fullmatch(thread) else None
    except OSError:
        return None
    return None


def set_amp_thread_archived(run_dir, archived):
    """Archive or restore the run's thread. Best
    effort: Orc's settled list stays the record when Amp is unreachable."""
    launch = headless_session.read_launch(run_dir)
    if not launch or launch["agent"] != "amp":
        return
    for thread in filter(None, (amp_thread_id(run_dir),)):
        argv = [headless_session.agent_binary("amp"), "threads", "archive", thread, *([] if archived else ["--unarchive"])]
        try:
            subprocess.run(argv, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                           stderr=subprocess.DEVNULL, env=headless_session.child_env(os.environ), timeout=60)
        except (OSError, subprocess.SubprocessError):
            pass
