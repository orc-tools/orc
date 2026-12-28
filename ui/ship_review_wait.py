"""Timing and lifecycle of a tool-free reviewer while a Ship command owns the review lock."""

import contextlib
import hashlib
import json
import math
from pathlib import Path
import shutil
import signal
import sys
import tempfile
import threading
import time

import headless_session
import local_review


QUIET_SECONDS = {"xhigh": 900, "max": 1200, "ultra": 1200}
DEFAULT_QUIET = 480
MAX_SECONDS = 1800
CHECK_SECONDS = 2


class ReviewTimeout(ValueError):
    pass


def _content(event):
    """Only new model content counts, never init, retries, keepalives or stderr."""
    if not isinstance(event, dict):
        return
    if event.get("type") in ("item.updated", "item.completed"):
        item = event.get("item")
        if isinstance(item, dict) and item.get("type") in ("reasoning", "agent_message"):
            yield item.get("text")
    elif event.get("type") == "result" and event.get("subtype") == "success" and not event.get("is_error"):
        yield event.get("result")
    elif event.get("type") == "assistant":
        message = event.get("message")
        if isinstance(message, dict) and isinstance(message.get("content"), list):
            for block in message["content"]:
                if isinstance(block, dict):
                    yield block.get("text") or block.get("thinking")


class Progress:
    """One provider call. The reaper timestamps output independently of the waiting thread."""

    def __init__(self, effort):
        self.quiet = QUIET_SECONDS.get(effort, DEFAULT_QUIET)
        self.start = self.last = time.monotonic()
        self.ended = None
        self.seen = set()

    @property
    def deadline(self):
        return min(self.start + MAX_SECONDS, self.last + self.quiet)

    def finish(self):
        self.ended = time.monotonic()

    def receive(self, line):
        at = time.monotonic()
        if at > self.deadline or not line.endswith(b"\n"):
            return
        try:
            event = json.loads(line)
        except (ValueError, RecursionError):
            return
        for part in _content(event):
            if isinstance(part, str) and part.strip():
                key = hashlib.sha256(part.encode(errors="replace")).digest()
                if key not in self.seen:
                    self.seen.add(key)
                    self.last = at


def _group_gone(state):
    members = headless_session._process_group_members(state["pid"])
    return members is not headless_session._UNKNOWN and headless_session._group_done(members)


def _stop(folder, state):
    spawned = state.get("spawnedAt")
    if (type(spawned) not in (int, float) or not math.isfinite(spawned) or spawned <= 0
            or state.get("runId") != folder.name or type(state.get("pid")) is not int
            or state["pid"] <= 1 or state.get("harness") not in ("claude", "codex")):
        raise ValueError("Invalid Ship reviewer state.")
    identity = (state["turn"], state["pid"])
    if state.get("status") == "exited" and "cleanupMembers" not in state and _group_gone(state):
        return
    headless_session.remember_exiting_group(str(folder), state)
    result = headless_session.interrupt(str(folder), expect=identity, wait=2)
    current = headless_session._read_state(str(folder))
    if (result not in ("idle", "stopped") or not current or "cleanupMembers" in current
            or (current["turn"], current.get("pid")) != identity or not _group_gone(state)):
        raise ValueError("Could not stop the independent reviewer. Ship is blocked. "
                         "Check the selected agent before retrying cleanup.")


def finish_cleanup(run_dir):
    """Under the review lock, resolve abandoned calls before even a cache hit."""
    root = local_review.path_at(run_dir, headless_session.STATE_DIR)
    for previous in root.glob("orc-blind-*"):
        if previous.is_symlink() or (previous / headless_session.STATE_DIR).is_symlink():
            raise ValueError("Invalid Ship reviewer directory.")
        _cleanup(previous)


def _cleanup(folder, pending=None):
    path = local_review.path_at(folder, headless_session.STATE_DIR + "/" + headless_session.STATE_FILE)
    if pending is not None or path.exists():
        state, finished = pending if pending is not None else (headless_session._read_state(str(folder)), None)
        if not state or state.get("status") not in ("running", "exited"):
            raise ValueError("Cannot verify the previous Ship reviewer. Check its state before retrying.")
        _stop(folder, state)
        if finished is not None and not finished.wait(5):
            raise ValueError("Could not confirm the reviewer exit. Ship stays blocked.")
    retired = folder.with_name(".closed-" + folder.name)
    folder.rename(retired)
    shutil.rmtree(retired)


@contextlib.contextmanager
def session(run_dir, review):
    root = local_review.path_at(run_dir, headless_session.STATE_DIR)
    root.mkdir(mode=0o700, exist_ok=True)
    with contextlib.ExitStack() as stack:
        if threading.current_thread() is threading.main_thread():
            # Defer signals through launch and cleanup so neither can lose the child PID.
            for sig in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
                previous_handler = signal.signal(sig, review.cancel)
                stack.callback(signal.signal, sig, previous_handler)
        # Only the control files belong under the run. Keep the provider's working
        # directory away from the builder's project, run and instructions.
        review.cwd = stack.enter_context(tempfile.TemporaryDirectory(prefix="orc-review-cwd-"))
        folder = Path(tempfile.mkdtemp(prefix="orc-blind-", dir=root))
        try:
            yield folder
        except BaseException as failure:
            # start_turn can release the child and then fail to start its reaper.
            try:
                _cleanup(folder, review.pending)
                review.pending = None
            except (OSError, ValueError) as cleanup:
                # A full disk can prevent interrupt from checkpointing even a
                # live, silent reviewer. Only signal the child we still own.
                if review.process.kill() and review.pending is not None:
                    review.pending[1].wait(5)
                if isinstance(failure, ReviewTimeout):
                    raise ValueError(f"{failure} Cleanup must finish before retry. {cleanup}") from cleanup
                raise
            raise
        else:
            shutil.rmtree(folder)
        review()
    if review.cancelled:
        raise ValueError("Independent Ship review interrupted. Ship stays blocked.")


class Review:
    def __init__(self, run_dir, check_owner):
        self.run_dir = run_dir
        self.check_owner = check_owner
        initial = headless_session._read_state(run_dir) or {}
        self.parent_turn = initial.get("turn"), initial.get("userTurn")
        self.process = headless_session.ReviewProcess()
        self.cancelled = False
        self.pending = None

    def cancel(self, *_):
        self.cancelled = True

    def __call__(self):
        self.check_owner()
        current = headless_session._read_state(self.run_dir) or {}
        if (self.cancelled or (current.get("turn"), current.get("userTurn")) != self.parent_turn
                or current.get("interruptedAt") or "cleanupMembers" in current):
            raise ValueError("Independent Ship review interrupted. Ship stays blocked.")
        return current

    def wait(self, state, finished, progress):
        self.pending = state, finished
        _wait(progress, finished, self)
        if not _group_gone(state):
            raise ValueError("Cannot confirm that the independent reviewer stopped. Ship stays blocked.")
        self.pending = None


def _wait(progress, finished, check):
    report_at = progress.start + 30
    while True:
        check()
        left = progress.deadline - time.monotonic()
        finished.wait(max(0, min(CHECK_SECONDS, left)))
        now = time.monotonic()
        if progress.ended is not None and progress.ended <= progress.deadline:
            check()
            return
        if now >= progress.deadline:
            reason = ("total time limit" if now >= progress.start + MAX_SECONDS
                      else f"{progress.quiet}s without new output")
            raise ReviewTimeout(f"Independent review timed out after {int(now - progress.start)}s ({reason}).")
        if now >= report_at:
            print(f"Independent review still waiting ({int(now - progress.start)}s elapsed).", file=sys.stderr, flush=True)
            report_at = now + 30
