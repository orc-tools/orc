"""Idle-TTL warm Claude streaming worker pool with ``--resume`` fallback.

Each eligible Claude headless turn can reuse an idle ``claude -p
--input-format stream-json --output-format stream-json`` process for up to
``IDLE_TTL_SECONDS`` (default 120s), bounded by a RAM-scaled LRU cap.

Worker ``stdout`` and ``stderr`` go directly to files in ``.headless/``
(``warm-NNN.jsonl`` / ``warm-NNN.err``) rather than pipes, so an in-flight
turn survives an ``orc-ui`` restart without hitting ``SIGPIPE`` while idle
workers still exit cleanly on ``stdin`` EOF. A per-worker tailer mirrors each
turn's slice into ``turn-NNN.jsonl`` / ``turn-NNN.err`` and triggers exit
recording, diff capture, and follow-up flushing when a turn finishes.

A Chat message sent while a warm turn works goes straight to the worker's
``stdin`` (``steer``). Claude Code folds it into the turn at its next tool
result, or, when the turn has no tool call left, answers it in a turn of its
own straight after the first ``result``. ``--replay-user-messages`` makes it
echo every message it takes, with the ``uuid`` it was sent under, before the
``result`` that answers it, so the Orc turn ends only at a ``result`` with no
injected message still unechoed. A message the worker never took goes back to
the run's follow-up queue, which keeps a record of each until then
(``follow_up_queue.handed``) in case Orc restarts before the turn ends. So does one still unechoed ``steer_ack_seconds()``
after the turn's last output: Orc then ends the turn and retires the worker,
so the message is sent at the end of the turn and the next turn starts fresh.
"""
from __future__ import annotations

import collections
import contextlib
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import threading
import time
import uuid

IDLE_TTL_SECONDS = 120.0
POLL_INTERVAL_SECONDS = 0.025
RETIRE_WAIT_SECONDS = 2.0
EXTERNAL_GRACE_SECONDS = 1.5
STEER_ACK_SECONDS = 30.0

TERMINAL_RUN_STATUSES = frozenset({
    "complete", "merged", "merged-to-parent", "cancelled", "failed",
})
NON_WARM_ROUTES = frozenset({
    "orchestration-worker", "evals", "meeting-prep", "qa",
})

_FALSE_VALUES = frozenset({"0", "false", "off", "no"})
_TRUE_VALUES = frozenset({"1", "true", "on", "yes"})

_CONFIG_CACHE_LOCK = threading.Lock()
_CONFIG_CACHE = None  # (path, mtime_ns, size, enabled_bool)

_POOL_LOCK = threading.Lock()
_WORKERS = {}  # norm_run_dir -> _WarmWorker
_IDLE_ORDER = collections.OrderedDict()  # norm_run_dir -> _WarmWorker (LRU order)
_RETIRING = {}  # norm_run_dir -> set of _WarmWorker finishing watch_loop
_SYNC_LOCK = threading.Lock()


def _norm_dir(run_dir):
    return os.path.normpath(os.fspath(run_dir))


def _mark_retiring_locked(worker):
    if _WORKERS.get(worker.run_dir) is worker:
        del _WORKERS[worker.run_dir]
    if _IDLE_ORDER.get(worker.run_dir) is worker:
        del _IDLE_ORDER[worker.run_dir]
    if worker.thread is not None and not worker.watch_done:
        _RETIRING.setdefault(worker.run_dir, set()).add(worker)


def idle_ttl_seconds():
    raw = os.environ.get("ORC_CLAUDE_WARM_TTL")
    if raw is None or not raw.strip():
        return IDLE_TTL_SECONDS
    try:
        return float(raw)
    except ValueError:
        return IDLE_TTL_SECONDS


def steer_ack_seconds():
    """How long a finished turn waits for the worker to echo a steered
    message before giving up on it (``ORC_CLAUDE_STEER_ACK_SECONDS``)."""
    raw = os.environ.get("ORC_CLAUDE_STEER_ACK_SECONDS")
    try:
        return float(raw) if raw and raw.strip() else STEER_ACK_SECONDS
    except ValueError:
        return STEER_ACK_SECONDS


def system_ram_gb():
    try:
        pages = os.sysconf("SC_PHYS_PAGES")
        page_size = os.sysconf("SC_PAGE_SIZE")
        if pages > 0 and page_size > 0:
            return (pages * page_size) / (1024 ** 3)
    except (AttributeError, OSError, ValueError):
        pass
    return 16.0


def max_workers(ram_gb=None):
    raw = os.environ.get("ORC_CLAUDE_WARM_MAX")
    if raw is not None and raw.strip():
        try:
            return max(0, int(raw))
        except ValueError:
            pass
    gb = system_ram_gb() if ram_gb is None else float(ram_gb)
    if gb <= 20.0:
        return 2
    if gb <= 40.0:
        return 4
    return 6


def _config_allows(config_path=None):
    global _CONFIG_CACHE
    if config_path is None:
        config_dir = os.environ.get("ORC_CONFIG_DIR") or os.path.join(os.path.expanduser("~"), ".orc")
        path = os.path.join(config_dir, "config.json")
    else:
        path = os.fspath(config_path)
    try:
        st = os.stat(path)
        key = (path, st.st_mtime_ns, st.st_size)
    except OSError:
        return True
    with _CONFIG_CACHE_LOCK:
        if _CONFIG_CACHE is not None and _CONFIG_CACHE[:3] == key:
            return _CONFIG_CACHE[3]
    allowed = True
    try:
        with open(path, encoding="utf-8") as handle:
            data = json.load(handle)
        ui = data.get("ui") if isinstance(data, dict) else None
        if isinstance(ui, dict) and ui.get("claudeWarmWorkers") is False:
            allowed = False
    except (OSError, ValueError):
        allowed = True
    with _CONFIG_CACHE_LOCK:
        _CONFIG_CACHE = (*key, allowed)
    return allowed


def enabled(config_path=None):
    raw = os.environ.get("ORC_CLAUDE_WARM_WORKERS")
    if raw is not None and raw.strip():
        val = raw.strip().lower()
        if val in _FALSE_VALUES:
            return False
        if val in _TRUE_VALUES:
            return True
    # Fake test binaries and Orc's demo stub read raw text until EOF, so they
    # stay on the cold path unless ORC_CLAUDE_WARM_WORKERS explicitly opts in.
    if os.environ.get("ORC_HEADLESS_CLAUDE_BIN") or os.environ.get("ORC_UI_DEMO"):
        return False
    return _config_allows(config_path)


def eligible_meta(meta, *, fork_from=None):
    if fork_from:
        return False
    if isinstance(meta, dict):
        if meta.get("route") in NON_WARM_ROUTES:
            return False
        if meta.get("status") in TERMINAL_RUN_STATUSES:
            return False
    return True


def stream_input_argv(argv):
    """``argv`` reading stream-json messages from stdin and echoing each one
    it takes (``--replay-user-messages``), which is how a steered message is
    acknowledged."""
    args = list(argv or [])
    added = [] if "--input-format" in args else ["--input-format", "stream-json"]
    if "--replay-user-messages" not in args:
        added.append("--replay-user-messages")
    if not added:
        return args
    for anchor in ("-p", "--print"):
        if anchor in args:
            idx = args.index(anchor) + 1
            return [*args[:idx], *added, *args[idx:]]
    return [*args, *added]


def fingerprint(argv, cwd, env):
    args = stream_input_argv(argv)
    canonical = []
    index = 0
    while index < len(args):
        item = args[index]
        if item in ("--session-id", "--resume") and index + 1 < len(args):
            canonical.append("--session-or-resume")
            canonical.append(args[index + 1])
            index += 2
            continue
        canonical.append(item)
        index += 1
    env_items = tuple(sorted((str(k), str(v)) for k, v in (env or {}).items()))
    return (tuple(canonical), os.path.realpath(os.fspath(cwd)), env_items)


def encode_user_message(prompt, message_uuid=None):
    payload = {"type": "user", "message": {"role": "user", "content": prompt}}
    if message_uuid:
        payload["uuid"] = message_uuid
    return (json.dumps(payload) + "\n").encode("utf-8")


def _find_transcript(session_id, env):
    if not isinstance(session_id, str) or not session_id:
        return None
    config_dir = (env or {}).get("CLAUDE_CONFIG_DIR")
    if isinstance(config_dir, str) and config_dir:
        matches = sorted(Path(config_dir).glob("projects/*/%s.jsonl" % session_id))
        return str(matches[0]) if matches else None
    import run_chat
    found = run_chat.claude_transcript(session_id)
    return str(found) if found else None


def _snapshot_transcript(session_id, env, ended_wall):
    path = _find_transcript(session_id, env)
    if not path:
        return None
    try:
        st = os.stat(path)
    except OSError:
        return None
    return (path, st.st_size, st.st_mtime_ns, ended_wall)


def _transcript_modified_externally(worker):
    snap = worker.transcript_snapshot
    if snap is None:
        path = _find_transcript(worker.session_id, worker.env)
        if not path:
            return False
        try:
            st = os.stat(path)
        except OSError:
            return False
        if st.st_mtime > worker.last_ended_wall + EXTERNAL_GRACE_SECONDS and st.st_size > 0:
            return True
        worker.transcript_snapshot = (path, st.st_size, st.st_mtime_ns, worker.last_ended_wall)
        return False
    path, snap_size, snap_mtime_ns, snap_ended_wall = snap
    try:
        st = os.stat(path)
    except OSError:
        return True
    if st.st_size < snap_size:
        return True
    if (st.st_size, st.st_mtime_ns) == (snap_size, snap_mtime_ns):
        return False
    if st.st_size > snap_size:
        if st.st_mtime > snap_ended_wall + EXTERNAL_GRACE_SECONDS:
            return True
        try:
            with open(path, "rb") as handle:
                handle.seek(snap_size)
                tail = handle.read().decode("utf-8", "replace")
        except OSError:
            return True
        for line in tail.splitlines():
            line = line.strip()
            if not line:
                continue
            try:
                event = json.loads(line)
            except ValueError:
                continue
            if isinstance(event, dict) and event.get("type") in ("user", "assistant"):
                return True
    worker.transcript_snapshot = (path, st.st_size, st.st_mtime_ns, snap_ended_wall)
    return False


def _stop_process(process, *, wait=True):
    if process.stdin is not None:
        with contextlib.suppress(OSError, ValueError):
            process.stdin.close()
    if not wait:
        return
    try:
        process.wait(timeout=RETIRE_WAIT_SECONDS)
        return
    except subprocess.TimeoutExpired:
        pass
    with contextlib.suppress(OSError):
        os.killpg(process.pid, signal.SIGKILL)
    with contextlib.suppress(subprocess.TimeoutExpired, OSError):
        process.wait(timeout=RETIRE_WAIT_SECONDS)


def _retire_workers(workers, *, wait=True, join_thread=True):
    for worker in workers:
        _stop_process(worker.process, wait=wait)
    if wait and join_thread:
        current = threading.current_thread()
        for worker in workers:
            thread = worker.thread
            if thread is not None and thread is not current:
                thread.join(timeout=RETIRE_WAIT_SECONDS + 1.0)


def _read_from(path, pos):
    """The bytes written to ``path`` after ``pos``, or b"" when there are none.

    A turn's two logs are read 40 times a second and rarely have anything
    new, and asking for the size costs a tenth of opening the file."""
    try:
        if os.stat(path).st_size <= pos:
            return b""
        with open(path, "rb") as src:
            src.seek(pos)
            return src.read()
    except OSError:
        return b""


class _WarmWorker:
    def __init__(self, *, run_dir, process, spawned_at, fp, session_id, env,
                 warm_log_name, warm_log_path, warm_err_name, warm_err_path):
        self.run_dir = _norm_dir(run_dir)
        self.process = process
        self.pid = process.pid
        self.spawned_at = spawned_at
        self.fingerprint = fp
        self.session_id = session_id
        self.env = dict(env or {})
        self.warm_log_name = warm_log_name
        self.warm_log_path = warm_log_path
        self.warm_err_name = warm_err_name
        self.warm_err_path = warm_err_path
        self.lock = threading.Lock()
        self.cond = threading.Condition(self.lock)
        self.thread = None
        self.active_turn = None  # dict with turn, turn_log_path, turn_err_path, on_exit, offsets
        self.finishing = False
        self.stopping = False
        self.retired = False
        self.detached = False
        self.watch_done = False
        self.idle_since = None
        self.last_ended_wall = spawned_at
        self.transcript_snapshot = None
        self.read_pos = 0
        self.err_pos = 0
        # Set once this CLI has echoed a message it took; a CLI that never
        # does could not acknowledge a steer, so none is sent to it.
        self.echoes = False

    def send_prompt(self, prompt):
        """Start the turn ``dispatch`` chose this worker for. Returns None, or
        the error when the worker is gone and never took it."""
        with self.cond:
            try:
                self.process.stdin.write(encode_user_message(prompt))
                self.process.stdin.flush()
            except (OSError, ValueError) as error:
                return error
        return None

    def wait_until_settled(self, timeout=2.0):
        deadline = time.monotonic() + timeout
        with self.cond:
            while self.finishing:
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    return False
                self.cond.wait(timeout=remaining)
            return True

    def activate_turn(self, *, turn, turn_log_path, turn_err_path, on_exit):
        with self.cond:
            self.stopping = False
            self.active_turn = {
                "turn": turn,
                "turn_log_path": turn_log_path,
                "turn_err_path": turn_err_path,
                "on_exit": on_exit,
                "assisted": False,
                "bg_tasks": [],
                "saw_result": False,
                "result_failed": False,
                # Steered messages written to stdin and not yet echoed:
                # [{"uuid": ..., "item": <follow-up queue item>}], in order.
                "pending": [],
                # When the turn last wrote anything or took a steer, and the
                # steered messages given up on unechoed, which go back to the queue.
                "active_at": time.monotonic(),
                "untaken": [],
                "steered": False,
            }
            if self.thread is None:
                self.thread = threading.Thread(
                    target=self.watch_loop,
                    name="headless-warm-%d" % self.pid,
                    daemon=True,
                )
                self.thread.start()
            self.cond.notify_all()

    def _drain_lines(self, info, *, flush_partial=False):
        chunk = _read_from(self.warm_log_path, self.read_pos)
        if not chunk:
            return
        if flush_partial:
            complete = chunk
            consumed = len(chunk)
        else:
            last_nl = chunk.rfind(b"\n")
            if last_nl < 0:
                return
            complete = chunk[:last_nl + 1]
            consumed = last_nl + 1
        self.read_pos += consumed
        info["active_at"] = time.monotonic()
        with contextlib.suppress(OSError):
            with open(info["turn_log_path"], "ab") as dst:
                dst.write(complete)
                dst.flush()
        for raw_line in complete.splitlines():
            text = raw_line.decode("utf-8", "replace").strip()
            if not text:
                continue
            try:
                event = json.loads(text)
            except ValueError:
                continue
            if not isinstance(event, dict):
                continue
            kind = event.get("type")
            if kind == "assistant":
                info["saw_result"] = False
                info["assisted"] = True
            elif kind == "user":
                info["saw_result"] = False
                if event.get("isReplay"):
                    with self.cond:
                        self.echoes = True
                        info["pending"] = [entry for entry in info["pending"]
                                           if entry["uuid"] != event.get("uuid")]
            elif kind == "system" and event.get("subtype") == "background_tasks_changed":
                info["bg_tasks"] = [
                    task for task in (event.get("tasks") or []) if isinstance(task, dict)
                ]
            elif kind == "result":
                info["saw_result"] = True
                info["result_failed"] = bool(event.get("is_error")) or (
                    event.get("subtype") != "success"
                )

    def _drain_err(self, info):
        chunk = _read_from(self.warm_err_path, self.err_pos)
        if not chunk:
            return
        self.err_pos += len(chunk)
        with contextlib.suppress(OSError):
            with open(info["turn_err_path"], "ab") as dst:
                dst.write(chunk)
                dst.flush()

    def _drop_from_pool(self):
        with _POOL_LOCK:
            _mark_retiring_locked(self)

    def _complete_active_turn(self, info):
        import headless_session

        turn = info["turn"]
        on_exit = info["on_exit"]
        turn_code = 1 if info["result_failed"] else 0
        ended_wall = time.time()
        with self.cond:
            self.finishing = True
            self.last_ended_wall = ended_wall
            self.transcript_snapshot = _snapshot_transcript(self.session_id, self.env, ended_wall)

        recorded = False
        try:
            with contextlib.suppress(FileNotFoundError):
                with headless_session._locked(self.run_dir, ".exit.lock"):
                    recorded = bool(
                        headless_session._record_exit(self.run_dir, turn, self.pid, turn_code)
                    )
        except OSError:
            recorded = False

        meta = headless_session._read_run_meta(self.run_dir)
        cap = max_workers()
        ttl = idle_ttl_seconds()
        retire_now = (
            turn_code != 0
            or self.stopping
            or self.retired
            or ttl <= 0
            or cap <= 0
            or meta.get("status") in TERMINAL_RUN_STATUSES
            or not eligible_meta(meta)
            or self.process.poll() is not None
        )

        evicted = []
        if retire_now:
            with _POOL_LOCK:
                _mark_retiring_locked(self)
            with self.cond:
                self.retired = True
                self.active_turn = None
                self.finishing = False
                self.cond.notify_all()
            _stop_process(self.process, wait=True)
            _requeue(self.run_dir, info, info["untaken"])
            if recorded and on_exit is not None:
                on_exit(self.run_dir)
            return False

        with _POOL_LOCK:
            with self.cond:
                if self.retired or self.stopping or _WORKERS.get(self.run_dir) is not self:
                    _mark_retiring_locked(self)
                    self.retired = True
                    self.active_turn = None
                    self.finishing = False
                    self.cond.notify_all()
                    retire_now = True
                else:
                    self.active_turn = None
                    self.finishing = False
                    self.idle_since = time.monotonic()
                    _IDLE_ORDER[self.run_dir] = self
                    _IDLE_ORDER.move_to_end(self.run_dir)
                    while len(_IDLE_ORDER) > cap:
                        _, oldest = _IDLE_ORDER.popitem(last=False)
                        _mark_retiring_locked(oldest)
                        with oldest.cond:
                            oldest.retired = True
                            oldest.cond.notify_all()
                        evicted.append(oldest)
                    self.cond.notify_all()

        _requeue(self.run_dir, info, [])
        if retire_now:
            _stop_process(self.process, wait=True)
            if recorded and on_exit is not None:
                on_exit(self.run_dir)
            return False

        if evicted:
            _retire_workers(evicted, wait=True)
        if recorded and on_exit is not None:
            on_exit(self.run_dir)
        return True

    def watch_loop(self):
        import headless_session

        try:
            while True:
                with self.cond:
                    if self.detached:
                        return
                    info = self.active_turn
                    retired = self.retired
                if info is not None:
                    self._drain_lines(info)
                    self._drain_err(info)
                    with self.cond:
                        # Decided with finishing set in one step, so a steer
                        # either lands before it (and holds the turn open) or
                        # is refused and queued.
                        done = info["saw_result"] and not info["bg_tasks"] and not info["pending"]
                        if (not done and info["saw_result"] and not info["bg_tasks"]
                                and time.monotonic() - info["active_at"] >= steer_ack_seconds()):
                            # The worker finished and never took these: give
                            # them back and start the next turn on a fresh one.
                            info["untaken"] = [entry["item"] for entry in info["pending"]]
                            info["pending"] = []
                            self.stopping = True
                            done = True
                        if done:
                            self.finishing = True
                    if done:
                        self._drain_err(info)
                        keep_alive = self._complete_active_turn(info)
                        if not keep_alive:
                            return
                        continue
                    if self.process.poll() is not None:
                        code = self.process.wait()
                        if self.process.stdin is not None:
                            with contextlib.suppress(OSError, ValueError):
                                self.process.stdin.close()
                        self._drain_lines(info, flush_partial=True)
                        self._drain_err(info)
                        self._drop_from_pool()
                        with self.cond:
                            self.retired = True
                            self.active_turn = None
                            untaken = [entry["item"] for entry in info["pending"]]
                            info["pending"] = []
                            self.cond.notify_all()
                        recorded = False
                        with contextlib.suppress(FileNotFoundError):
                            with headless_session._locked(self.run_dir, ".exit.lock"):
                                recorded = bool(
                                    headless_session._record_exit(
                                        self.run_dir, info["turn"], self.pid, code
                                    )
                                )
                        # After the exit, so a queue lock held elsewhere cannot
                        # delay it; before on_exit, whose flush may send them.
                        _requeue(self.run_dir, info, untaken)
                        on_exit = info["on_exit"]
                        if recorded and on_exit is not None:
                            on_exit(self.run_dir)
                        return
                    time.sleep(POLL_INTERVAL_SECONDS)
                    continue

                if retired or self.process.poll() is not None:
                    self._drop_from_pool()
                    with self.cond:
                        self.retired = True
                        self.cond.notify_all()
                    _stop_process(self.process, wait=True)
                    return

                ttl = idle_ttl_seconds()
                with self.cond:
                    if self.active_turn is not None:
                        continue
                    if self.retired:
                        break
                    elapsed = time.monotonic() - (self.idle_since or time.monotonic())
                    remaining = ttl - elapsed
                    if remaining <= 0:
                        should_expire = True
                    else:
                        should_expire = False
                        self.cond.wait(timeout=min(remaining, 0.25))
                if should_expire:
                    expired = False
                    with _POOL_LOCK:
                        with self.cond:
                            if self.active_turn is not None:
                                continue
                            _mark_retiring_locked(self)
                            self.retired = True
                            self.cond.notify_all()
                            expired = True
                    if expired:
                        _stop_process(self.process, wait=True)
                        return

            self._drop_from_pool()
        finally:
            with _POOL_LOCK:
                self.watch_done = True
                bucket = _RETIRING.get(self.run_dir)
                if bucket is not None:
                    bucket.discard(self)
                    if not bucket:
                        del _RETIRING[self.run_dir]


def _requeue(run_dir, info, items):
    """The turn in ``info`` is over: put steered messages the worker never
    took back at the front of the run's follow-up queue, where the PostToolUse
    hook or the end-of-turn flush sends them as if they had never left."""
    if not info["steered"]:
        return
    import follow_up_queue

    try:
        follow_up_queue.end_turn(run_dir, info["turn"], {item["id"] for item in items},
                                 caller="claude_warm_worker")
    except Exception as error:  # the watcher thread must still record the exit
        print("claude_warm_worker: could not requeue %d steered message(s) for %s: %s"
              % (len(items), run_dir, error), file=sys.stderr)


def _refusal(worker, turn, pid):
    """Why ``worker`` cannot take a steer for ``turn`` now, or None. Called
    under ``worker.cond``."""
    if worker is None or worker.pid != pid:
        return "the run has no warm worker for this turn (it stopped or was replaced)"
    if worker.process.poll() is not None:
        return "the warm worker had exited"
    if worker.retired or worker.stopping:
        return "the warm worker was stopping"
    info = worker.active_turn
    if info is None or info["turn"] != turn or worker.finishing:
        return "the warm worker had already finished the turn"
    if not worker.echoes:
        return "the warm worker never echoed a message it took (--replay-user-messages)"
    return None


def steer_refusal(run_dir, *, turn, pid):
    """Why ``steer`` would refuse a message for ``turn`` now, or None."""
    with _POOL_LOCK:
        worker = _WORKERS.get(_norm_dir(run_dir))
    if worker is None:
        return _refusal(None, turn, pid)
    with worker.cond:
        return _refusal(worker, turn, pid)


def _steer_uuid(item):
    """The uuid ``item`` is sent under, which the worker echoes. Claude Code
    also echoes a uuid it has already seen in the session, but never answers
    it, so an item is steered at most once."""
    return str(uuid.uuid5(uuid.NAMESPACE_OID, item["id"]))


def untaken(run_dir, turn, items):
    """The ids of ``items``, handed to the finished ``turn``, that its log
    does not show the worker taking."""
    import headless_session

    echoed = set()
    for line in headless_session.turn_log_lines(run_dir, turn):
        if b'"isReplay"' in line:
            with contextlib.suppress(ValueError, AttributeError):
                echoed.add(json.loads(line).get("uuid"))
    return {item["id"] for item in items if _steer_uuid(item) not in echoed}


def steer(run_dir, *, turn, pid, text, item):
    """Write ``text`` to the warm worker running ``turn`` as a mid-turn
    message. Returns False, sending nothing, unless that turn is still
    working on a worker that echoes the messages it takes. The caller holds
    the run's follow-up queue lock."""
    import follow_up_queue
    import orc_context
    import visual_feedback

    norm = _norm_dir(run_dir)
    with _POOL_LOCK:
        worker = _WORKERS.get(norm)
    if worker is None:
        return False
    message_uuid = _steer_uuid(item)
    text = orc_context.wrap(visual_feedback.guidance(run_dir, text), text)
    with worker.cond:
        if _refusal(worker, turn, pid):
            return False
        info = worker.active_turn
        try:
            follow_up_queue.hand_over(run_dir, item, turn, caller="claude_warm_worker")
        except (OSError, ValueError):
            return False
        info["steered"] = True
        try:
            worker.process.stdin.write(encode_user_message(text, message_uuid))
            worker.process.stdin.flush()
        except (OSError, ValueError, AttributeError):
            follow_up_queue.take_back(run_dir, item, caller="claude_warm_worker")
            return False
        info["pending"].append({"uuid": message_uuid, "item": dict(item)})
        info["active_at"] = time.monotonic()
        worker.cond.notify_all()
    return True


def active_worker_pid(run_dir):
    norm = _norm_dir(run_dir)
    with _POOL_LOCK:
        worker = _WORKERS.get(norm)
        if worker is None or worker.retired or worker.process.poll() is not None:
            return None
        return worker.pid


def active_warm_logs(run_dir):
    norm = _norm_dir(run_dir)
    with _POOL_LOCK:
        worker = _WORKERS.get(norm)
        if worker is None or worker.retired:
            return frozenset()
        return frozenset({worker.warm_log_name, worker.warm_err_name})


def _is_active_mirror(run_dir, turn, pid):
    norm = _norm_dir(run_dir)
    with _POOL_LOCK:
        worker = _WORKERS.get(norm)
    if worker is None or worker.pid != pid:
        return False
    with worker.lock:
        return worker.active_turn is not None and worker.active_turn["turn"] == turn


def sync_warm_log(run_dir, state):
    """Mirror any uncopied bytes from ``warmLog`` / ``warmErr`` into ``turn-NNN.*``.

    Used after an ``orc-ui`` restart when the detached ``claude`` process kept
    writing directly to ``warm-NNN.jsonl`` / ``warm-NNN.err`` with no local
    watcher thread left in memory.
    """
    if not isinstance(state, dict):
        return False
    turn = state.get("turn")
    pid = state.get("pid")
    warm_log = state.get("warmLog")
    if not isinstance(turn, int) or not warm_log:
        return False
    if _is_active_mirror(run_dir, turn, pid):
        return False
    import headless_session

    changed = False
    pairs = (
        (warm_log, state.get("warmOffset") or 0, headless_session._turn_name(turn, "jsonl")),
        (state.get("warmErr"), state.get("warmErrOffset") or 0, headless_session._turn_name(turn, "err")),
    )
    with _SYNC_LOCK:
        for src_name, base_offset, dst_name in pairs:
            if not src_name:
                continue
            src_path = headless_session._path(run_dir, src_name)
            dst_path = headless_session._path(run_dir, dst_name)
            try:
                cur_size = os.path.getsize(dst_path)
            except OSError:
                cur_size = 0
            try:
                src_size = os.path.getsize(src_path)
            except OSError:
                continue
            read_from = int(base_offset) + cur_size
            if src_size <= read_from:
                continue
            try:
                with open(src_path, "rb") as src, open(dst_path, "ab") as dst:
                    src.seek(read_from)
                    data = src.read()
                    if data:
                        dst.write(data)
                        dst.flush()
                        changed = True
            except OSError:
                continue
    return changed


def mark_stopping(run_dir):
    norm = _norm_dir(run_dir)
    with _POOL_LOCK:
        worker = _WORKERS.get(norm)
    if worker is not None:
        with worker.cond:
            worker.stopping = True
            worker.cond.notify_all()


def retire(run_dir, *, wait=True, join_thread=True):
    norm = _norm_dir(run_dir)
    workers = []
    with _POOL_LOCK:
        worker = _WORKERS.get(norm)
        if worker is not None:
            _mark_retiring_locked(worker)
            workers.append(worker)
        for retiring in _RETIRING.get(norm, ()):
            if retiring is not worker:
                workers.append(retiring)
    if not workers:
        return False
    for target in workers:
        with target.cond:
            target.retired = True
            target.cond.notify_all()
    _retire_workers(workers, wait=wait, join_thread=join_thread)
    return True


def shutdown_idle():
    """Close stdin on every idle warm worker during orc-ui shutdown.

    Active in-flight workers are left untouched so running turns finish
    writing their logs and survive the restart.
    """
    idle = []
    with _POOL_LOCK:
        for worker in list(_IDLE_ORDER.values()):
            with worker.cond:
                if worker.active_turn is not None:
                    continue
                _mark_retiring_locked(worker)
                worker.retired = True
                worker.cond.notify_all()
                idle.append(worker)
    _retire_workers(idle, wait=False)
    return len(idle)


def close_all(*, wait=True):
    workers = []
    seen = set()
    with _POOL_LOCK:
        for worker in list(_WORKERS.values()):
            _mark_retiring_locked(worker)
            if id(worker) not in seen:
                seen.add(id(worker))
                workers.append(worker)
        for bucket in list(_RETIRING.values()):
            for worker in list(bucket):
                if id(worker) not in seen:
                    seen.add(id(worker))
                    workers.append(worker)
        _WORKERS.clear()
        _IDLE_ORDER.clear()
    for worker in workers:
        with worker.cond:
            worker.retired = True
            worker.cond.notify_all()
    _retire_workers(workers, wait=wait)
    return len(workers)


def _try_reuse(norm_dir, fp):
    with _POOL_LOCK:
        worker = _WORKERS.get(norm_dir)
    if worker is None:
        return None
    worker.wait_until_settled(timeout=2.0)
    with _POOL_LOCK:
        worker = _WORKERS.get(norm_dir)
        if worker is None:
            return None
        with worker.cond:
            if (worker.retired or worker.stopping or worker.active_turn is not None
                    or worker.process.poll() is not None):
                return None
            if worker.fingerprint != fp:
                return None
        # Check external transcript edits outside _POOL_LOCK? Safe under worker.cond since no file locks taken.
        if _transcript_modified_externally(worker):
            return None
        _IDLE_ORDER.pop(norm_dir, None)
        with worker.cond:
            return worker, worker.read_pos, worker.err_pos


def dispatch(run_dir, *, turn, argv, cwd, env, session_id=None,
             popen=subprocess.Popen, warm_log_name, warm_log_path,
             warm_err_name, warm_err_path):
    """Reuse an idle warm worker matching ``(argv, cwd, env)`` or spawn one.
    It does nothing until ``send_prompt``, which the caller calls once the turn
    is on disk. When Orc dies before that, the worker's stdin closes and it
    exits, so a restart never finds a run idle whose worker is at work.

    Returns ``(worker, log_offset, err_offset, reused)``. Raises ``HeadlessError``
    if spawning a new worker fails.
    """
    import headless_session

    norm = _norm_dir(run_dir)
    fp = fingerprint(argv, cwd, env)

    reused = _try_reuse(norm, fp)
    if reused is not None:
        worker, log_offset, err_offset = reused
        return worker, log_offset, err_offset, True

    # Retire any stale/mismatched worker and wait for the OS process to exit so
    # its transcript flush finishes before the replacement --resume process
    # reads it. Skip thread.join here because start_turn holds .turn.lock while
    # a retiring watcher thread may be calling on_exit() -> turn_state().
    retire(norm, wait=True, join_thread=False)

    cap = max_workers()
    evicted = []
    with _POOL_LOCK:
        while cap > 0 and len(_IDLE_ORDER) >= cap:
            _, oldest = _IDLE_ORDER.popitem(last=False)
            _mark_retiring_locked(oldest)
            with oldest.cond:
                oldest.retired = True
                oldest.cond.notify_all()
            evicted.append(oldest)
    if evicted:
        _retire_workers(evicted, wait=True, join_thread=False)

    spawn_argv = stream_input_argv(argv)
    spawned = time.time()
    try:
        with open(warm_log_path, "wb") as stdout, open(warm_err_path, "wb") as stderr:
            process = popen(
                spawn_argv,
                stdin=subprocess.PIPE,
                stdout=stdout,
                stderr=stderr,
                cwd=cwd,
                env=env,
                start_new_session=True,
                close_fds=True,
            )
    except OSError as error:
        for path in (warm_log_path, warm_err_path):
            with contextlib.suppress(OSError):
                os.unlink(path)
        raise headless_session.HeadlessError(
            "could not start %s: %s" % (spawn_argv[0], error), "spawn_failed"
        )

    worker = _WarmWorker(
        run_dir=norm,
        process=process,
        spawned_at=spawned,
        fp=fp,
        session_id=session_id,
        env=env,
        warm_log_name=warm_log_name,
        warm_log_path=warm_log_path,
        warm_err_name=warm_err_name,
        warm_err_path=warm_err_path,
    )
    with _POOL_LOCK:
        _WORKERS[norm] = worker
    return worker, 0, 0, False


def rollback_spawn(run_dir, worker):
    """Kill and unregister a freshly spawned worker if state.json could not be saved."""
    norm = _norm_dir(run_dir)
    with _POOL_LOCK:
        if _WORKERS.get(norm) is worker:
            del _WORKERS[norm]
        if _IDLE_ORDER.get(norm) is worker:
            del _IDLE_ORDER[norm]
    with worker.cond:
        worker.retired = True
        worker.cond.notify_all()
    with contextlib.suppress(OSError):
        os.killpg(worker.pid, signal.SIGKILL)
    with contextlib.suppress(subprocess.TimeoutExpired, OSError):
        worker.process.wait(timeout=2)
