"""Amp's launch modes and flags, and the runs Orc once worked on through it.

Amp keeps its threads on ampcode.com, so those runs' output was gathered into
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
import staged_images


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
# Orc offers Fast on Codex's models alone, as it does on this computer.
AMP_FAST_MODES = frozenset(mode["id"] for mode in MANIFEST["modes"] if mode["agent"] == "codex")
AMP_THREAD_ID = re.compile(r"T-[0-9A-Za-z-]{8,64}")


def amp_flags(mode, effort, fast=False):
    """The flags that start a thread on ``mode`` at ``effort``. Claude Code
    mode takes its model and effort as thread features instead. ``fast`` is for
    ``AMP_FAST_MODES``."""
    pinned = AMP_CLAUDE_CODE_MODELS.get(mode)
    if pinned:
        return ["-m", AMP_CLAUDE_CODE_MODE, "--features", "model:%s,effort:%s" % (pinned, effort)]
    return ["-m", mode, "--effort", effort, *(["--fast"] if fast else [])]


def thread_title(title):
    """The launch title can end in a clipped attachment reference."""
    text = title if isinstance(title, str) else ""
    text = re.split(staged_images.LINE_START, text, maxsplit=1)[0]
    text = re.sub(r"[\s\x00-\x1f\x7f-\x9f\ud800-\udfff]+", " ", text).strip()
    text = re.sub(r"^(?:Orc ·(?: |$))+", "", text, flags=re.IGNORECASE)
    return "Orc · " + (text[:80].rstrip() or "Untitled run")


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


def archive_command(binary, thread, archived=True):
    return [binary, "threads", "archive", thread, *([] if archived else ["--unarchive"])]


def set_amp_thread_archived(run_dir, archived):
    """Archive or restore the run's thread. Best
    effort: Orc's settled list stays the record when Amp is unreachable."""
    launch = headless_session.read_launch(run_dir)
    if not launch or launch["agent"] != "amp":
        return
    for thread in filter(None, (amp_thread_id(run_dir),)):
        argv = archive_command(headless_session.agent_binary("amp"), thread, archived)
        try:
            subprocess.run(argv, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                           stderr=subprocess.DEVNULL, env=headless_session.child_env(os.environ), timeout=60)
        except (OSError, subprocess.SubprocessError):
            pass
