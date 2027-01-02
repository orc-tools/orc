"""Detached background PTY shell host for Orc's built-in terminal tabs.

Runs one host process per Orc UI instance directory so active built-in shell
tabs keep running across ``orc-ui`` restarts and updates, while remaining
isolated from preview instances and test suites.

This module uses only Python's standard library so a running host stays
self-contained even if older release directories are pruned.
"""
from __future__ import annotations

import fcntl
import hashlib
import json
import os
import select
import signal
import socket
import stat
import struct
import subprocess
import sys
import tempfile
import termios
import threading
import time
import uuid
from typing import Any

KIND_JSON = 1
KIND_DATA = 2
PROTOCOL_VERSION = 1

OUTPUT_LIMIT = 1024 * 1024
WRITE_TIMEOUT = 5
MAX_FRAME = 16 * 1024 * 1024
DEFAULT_IDLE_SECONDS = 1.0
DEFAULT_STARTUP_GRACE = 15.0

# A controlling terminal delivers resize signals to interactive programs.
# Forking a threaded server to acquire one would inherit unsafe locks.
_CTTY_SHIM = ("import fcntl,os,sys,termios;"
              "fcntl.ioctl(0,termios.TIOCSCTTY,0);"
              "os.execvp(sys.argv[1],sys.argv[1:])")


def set_size(fd: int, cols: int, rows: int) -> None:
    fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))


def stop_process(proc: subprocess.Popen, sig: int = signal.SIGTERM) -> None:
    if proc.poll() is None:
        try:
            os.killpg(proc.pid, sig)
        except OSError:
            pass
    try:
        proc.wait(timeout=2)
    except subprocess.TimeoutExpired:
        try:
            os.killpg(proc.pid, signal.SIGKILL)
        except OSError:
            pass
        proc.wait()


def _ensure_private_dir(path: str) -> None:
    os.makedirs(path, mode=0o700, exist_ok=True)
    info = os.stat(path)
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.getuid():
        raise OSError("shell host directory is not owned by this user: %s" % path)
    if stat.S_IMODE(info.st_mode) & 0o077:
        os.chmod(path, 0o700)


def socket_path_for(state_dir: str) -> str:
    """Unix domain socket path for `state_dir`, staying under macOS's 104-byte
    `sun_path` limit by hashing deep temp/preview paths into a private folder."""
    primary = os.path.join(os.path.abspath(state_dir), "host.sock")
    if len(primary.encode("utf-8")) <= 96:
        _ensure_private_dir(os.path.dirname(primary))
        return primary
    digest = hashlib.sha1(os.path.realpath(state_dir).encode("utf-8")).hexdigest()[:16]
    uid = os.getuid()
    candidate = os.path.join(tempfile.gettempdir(), f"orc-sh-{uid}", f"{digest}.sock")
    if len(candidate.encode("utf-8")) > 96:
        candidate = os.path.join("/tmp", f"orc-sh-{uid}", f"{digest}.sock")
    _ensure_private_dir(os.path.dirname(candidate))
    return candidate


def send_frame(sock: socket.socket, kind: int, payload: bytes = b"",
               timeout: float | None = WRITE_TIMEOUT) -> None:
    frame = struct.pack("!BI", kind, len(payload)) + payload
    remaining = memoryview(frame)
    deadline = None if timeout is None else time.monotonic() + timeout
    flags = getattr(socket, "MSG_DONTWAIT", 0)
    poll = None
    while remaining:
        try:
            sent = sock.send(remaining, flags) if flags else sock.send(remaining)
            if not sent:
                raise ConnectionError("shell host peer disconnected")
            remaining = remaining[sent:]
        except BlockingIOError:
            if poll is None:
                poll = select.poll()
                poll.register(sock, select.POLLOUT)
            wait_ms = -1 if deadline is None else max(0, int((deadline - time.monotonic()) * 1000))
            if deadline is not None and wait_ms == 0 and time.monotonic() >= deadline:
                raise TimeoutError("shell host peer stopped reading")
            if not poll.poll(wait_ms):
                raise TimeoutError("shell host peer stopped reading")
        if remaining and deadline is not None and time.monotonic() >= deadline:
            raise TimeoutError("shell host peer stopped reading")


def send_json_frame(sock: socket.socket, obj: dict[str, Any],
                    timeout: float | None = WRITE_TIMEOUT) -> None:
    send_frame(sock, KIND_JSON, json.dumps(obj).encode("utf-8"), timeout=timeout)


def _recv_exact(sock: socket.socket, size: int, timeout: float | None = None) -> bytes | None:
    data = bytearray()
    deadline = None if timeout is None else time.monotonic() + timeout
    poll = None
    while len(data) < size:
        if deadline is not None:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                return None
            if poll is None:
                poll = select.poll()
                poll.register(sock, select.POLLIN)
            if not poll.poll(max(1, int(remaining * 1000))):
                return None
        try:
            chunk = sock.recv(size - len(data))
        except InterruptedError:
            continue
        except OSError:
            return None
        if not chunk:
            return None
        data.extend(chunk)
    return bytes(data)


def recv_frame(sock: socket.socket, timeout: float | None = None) -> tuple[int, bytes] | None:
    header = _recv_exact(sock, 5, timeout=timeout)
    if header is None:
        return None
    kind, size = struct.unpack("!BI", header)
    if kind not in (KIND_JSON, KIND_DATA) or size > MAX_FRAME:
        return None
    payload = _recv_exact(sock, size, timeout=timeout) if size else b""
    if payload is None:
        return None
    return kind, payload


class _Viewer:
    """One attached client reading a shell's live output."""

    def __init__(self, conn: socket.socket):
        self.conn = conn
        self.lock = threading.Lock()
        self.closed = False

    def send_data(self, data: bytes) -> bool:
        with self.lock:
            if self.closed:
                return False
            try:
                send_frame(self.conn, KIND_DATA, data)
                return True
            except (OSError, TimeoutError):
                self._shutdown()
                return False

    def send_exit(self) -> bool:
        with self.lock:
            if self.closed:
                return False
            try:
                send_json_frame(self.conn, {"type": "exit"})
                return True
            except (OSError, TimeoutError):
                self._shutdown()
                return False

    def close(self) -> None:
        with self.lock:
            if not self.closed:
                self._shutdown()

    def _shutdown(self) -> None:
        self.closed = True
        try:
            self.conn.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass
        try:
            self.conn.close()
        except OSError:
            pass


class HostedShell:
    """A PTY running a login shell inside the detached host."""

    def __init__(self, owner: str, index: int, cwd: str, env: dict[str, str] | None = None,
                 argv: list[str] | None = None, environ: dict[str, str] | None = None, *,
                 on_exit=None):
        self.id = uuid.uuid4().hex
        self.owner = owner
        self.index = index
        self.cwd = cwd
        self.lock = threading.RLock()
        self.output = bytearray()
        self.viewers: set[_Viewer] = set()
        self.closed = False
        self.exited = False
        base_env = os.environ if environ is None else environ
        environment = dict(base_env, TERM="xterm-256color", COLORTERM="truecolor", **(env or {}))
        shell_cmd = argv or [environment.get("SHELL") or "/bin/sh", "-l"]
        self.master, slave = os.openpty()
        try:
            set_size(self.master, 80, 24)
            self.proc = subprocess.Popen(
                [sys.executable, "-c", _CTTY_SHIM, *shell_cmd],
                cwd=cwd, stdin=slave, stdout=slave, stderr=slave, env=environment,
                start_new_session=True, close_fds=True)
        except BaseException:
            os.close(self.master)
            raise
        finally:
            os.close(slave)
        try:
            threading.Thread(target=self.pump, args=(on_exit,), daemon=True).start()
        except BaseException:
            self.close()
            raise

    def pump(self, on_exit) -> None:
        try:
            while True:
                try:
                    data = os.read(self.master, 65536)
                except OSError:
                    break
                if not data:
                    break
                self._publish_output(data)
        finally:
            with self.lock:
                self._close_master()
                self.exited = True
                viewers = tuple(self.viewers)
                self.viewers.clear()
            for viewer in viewers:
                viewer.send_exit()
                viewer.close()
            self.proc.wait()
            if on_exit is not None:
                on_exit(self)

    def _publish_output(self, data: bytes) -> None:
        with self.lock:
            self.output.extend(data)
            del self.output[:-OUTPUT_LIMIT]
            viewers = tuple(self.viewers)
        for viewer in viewers:
            if not viewer.send_data(data):
                with self.lock:
                    self.viewers.discard(viewer)

    def _close_master(self) -> None:
        if self.master >= 0:
            master, self.master = self.master, -1
            os.close(master)

    def resize(self, cols: int, rows: int) -> None:
        with self.lock:
            if self.master >= 0:
                set_size(self.master, cols, rows)

    def write(self, data: bytes) -> None:
        with self.lock:
            if self.master < 0:
                return
            master = os.dup(self.master)
        try:
            os.write(master, data)
        finally:
            os.close(master)

    def busy(self) -> bool:
        with self.lock:
            if self.master < 0 or self.exited:
                return False
            try:
                return os.tcgetpgrp(self.master) != self.proc.pid
            except OSError:
                return True

    def close(self) -> None:
        with self.lock:
            if self.closed:
                return
            self.closed = True
        try:
            # An interactive shell ignores SIGTERM. A hangup has it save its
            # history, end its jobs and exit, as closing any terminal does.
            stop_process(self.proc, signal.SIGHUP)
        finally:
            with self.lock:
                self._close_master()

    def metadata(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "owner": self.owner,
            "index": self.index,
            "cwd": self.cwd,
            "alive": not self.exited and self.proc.poll() is None,
        }


def _ping_socket(path: str) -> bool:
    try:
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as conn:
            conn.settimeout(1.0)
            conn.connect(path)
            send_json_frame(conn, {"op": "ping"}, timeout=1.0)
            frame = recv_frame(conn, timeout=1.0)
            if frame and frame[0] == KIND_JSON:
                reply = json.loads(frame[1].decode("utf-8"))
                return bool(reply.get("ok"))
    except (OSError, ValueError, TimeoutError):
        return False
    return False


class ShellHostServer:
    """Unix-socket server owning live PTY shells independent of orc-ui."""

    def __init__(self, socket_path: str, state_dir: str | None = None):
        self.socket_path = os.path.abspath(socket_path)
        self.state_dir = state_dir
        self.lock_path = self.socket_path + ".lock"
        self.lock = threading.RLock()
        self.shells: dict[tuple[str, int], HostedShell] = {}
        self.by_id: dict[str, HostedShell] = {}
        self.ever_had_shell = False
        self.empty_since: float | None = None
        self.started_at = self.state_seen = time.monotonic()
        self.active_rpcs = 0
        self.stopping = False
        self.owns_socket = False
        self.server_sock: socket.socket | None = None
        self.idle_seconds = float(os.environ.get("ORC_SHELL_HOST_IDLE_SECONDS", str(DEFAULT_IDLE_SECONDS)))
        self.startup_grace = float(os.environ.get("ORC_SHELL_HOST_STARTUP_GRACE", str(DEFAULT_STARTUP_GRACE)))

    def _acquire_startup(self) -> bool:
        _ensure_private_dir(os.path.dirname(self.socket_path))
        with open(self.lock_path, "a+") as lock_file:
            fcntl.flock(lock_file.fileno(), fcntl.LOCK_EX)
            if os.path.exists(self.socket_path):
                if _ping_socket(self.socket_path):
                    return False
                try:
                    os.unlink(self.socket_path)
                except OSError:
                    pass
            sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
            old_umask = os.umask(0o077)
            try:
                sock.bind(self.socket_path)
                self.owns_socket = True
                os.chmod(self.socket_path, 0o600)
                sock.listen(64)
            except BaseException:
                sock.close()
                raise
            finally:
                os.umask(old_umask)
            sock.settimeout(0.1)
            self.server_sock = sock
            return True

    def _forget_shell(self, shell: HostedShell) -> None:
        with self.lock:
            key = (shell.owner, shell.index)
            if self.shells.get(key) is shell:
                del self.shells[key]
            if self.by_id.get(shell.id) is shell:
                del self.by_id[shell.id]
            if not self.shells:
                self.empty_since = time.monotonic()

    def _spawn(self, owner: str, index: int, cwd: str, env=None, argv=None, environ=None) -> HostedShell:
        shell = HostedShell(owner, index, cwd, env=env, argv=argv, environ=environ, on_exit=self._forget_shell)
        self.shells[(owner, index)] = shell
        self.by_id[shell.id] = shell
        self.ever_had_shell = True
        self.empty_since = None
        return shell

    def _idle_due(self, now: float) -> bool:
        if self.active_rpcs > 0 or self.shells:
            return False
        if self.ever_had_shell:
            return self.empty_since is not None and (now - self.empty_since) >= self.idle_seconds
        return (now - self.started_at) >= self.startup_grace

    def _orphaned(self, now: float) -> bool:
        """Whether the Orc these shells belong to was deleted, as a browser
        test's is when it ends. Only a folder that stays gone counts."""
        if not self.state_dir or os.path.isdir(self.state_dir):
            self.state_seen = now
        return now - self.state_seen >= self.startup_grace

    def _try_idle_shutdown(self) -> bool:
        with self.lock:
            if not self._idle_due(time.monotonic()):
                return False
        with open(self.lock_path, "a+") as lock_file:
            fcntl.flock(lock_file.fileno(), fcntl.LOCK_EX)
            with self.lock:
                if not self._idle_due(time.monotonic()):
                    return False
                self.stopping = True
                if self.server_sock is not None:
                    try:
                        self.server_sock.close()
                    except OSError:
                        pass
                    self.server_sock = None
                if self.owns_socket:
                    try:
                        os.unlink(self.socket_path)
                    except OSError:
                        pass
                    self.owns_socket = False
                return True

    def shutdown(self) -> None:
        with self.lock:
            self.stopping = True
            sock, self.server_sock = self.server_sock, None
            shells = list(self.shells.values())
            self.shells.clear()
            self.by_id.clear()
        if sock is not None:
            try:
                sock.close()
            except OSError:
                pass
        for shell in shells:
            shell.close()
        if self.owns_socket:
            try:
                os.unlink(self.socket_path)
            except OSError:
                pass
            self.owns_socket = False

    def serve(self) -> int:
        if not self._acquire_startup():
            return 0
        try:
            while True:
                with self.lock:
                    sock = self.server_sock
                    if sock is None or self.stopping:
                        break
                try:
                    conn, _ = sock.accept()
                except socket.timeout:
                    if self._try_idle_shutdown() or self._orphaned(time.monotonic()):
                        break
                    continue
                except OSError:
                    break
                with self.lock:
                    if self.stopping:
                        conn.close()
                        break
                    self.active_rpcs += 1
                threading.Thread(target=self._serve_conn, args=(conn,), daemon=True).start()
        finally:
            self.shutdown()
        return 0

    def _release_rpc(self, state: list[bool]) -> None:
        if state[0]:
            state[0] = False
            with self.lock:
                self.active_rpcs = max(0, self.active_rpcs - 1)

    def _serve_conn(self, conn: socket.socket) -> None:
        counted = [True]
        close_conn = True
        try:
            conn.settimeout(None)
            frame = recv_frame(conn, timeout=WRITE_TIMEOUT)
            if not frame or frame[0] != KIND_JSON:
                return
            request = json.loads(frame[1].decode("utf-8"))
            if not isinstance(request, dict):
                return
            op = request.get("op")
            if op == "attach":
                close_conn = False
                self._handle_attach(conn, request, counted)
                return
            self._handle_rpc(conn, op, request)
        except (OSError, ValueError, TimeoutError):
            pass
        finally:
            self._release_rpc(counted)
            if close_conn:
                try:
                    conn.close()
                except OSError:
                    pass

    def _handle_rpc(self, conn: socket.socket, op: str | None, req: dict[str, Any]) -> None:
        if op == "ping":
            with self.lock:
                count = len(self.shells)
            send_json_frame(conn, {"ok": True, "version": PROTOCOL_VERSION, "pid": os.getpid(), "count": count})
            return

        if op == "list":
            owner = req.get("owner")
            with self.lock:
                indexes = sorted(idx for (own, idx), shell in self.shells.items()
                                 if own == owner and isinstance(idx, int) and shell.proc.poll() is None)
            send_json_frame(conn, {"ok": True, "indexes": indexes})
            return

        if op == "owners":
            with self.lock:
                owners = sorted({own for (own, idx), shell in self.shells.items()
                                 if isinstance(idx, int) and shell.proc.poll() is None})
            send_json_frame(conn, {"ok": True, "owners": owners})
            return

        if op == "get":
            owner = req.get("owner")
            index = req.get("index")
            cwd = req.get("cwd")
            if not isinstance(owner, str) or not isinstance(index, int) or isinstance(index, bool):
                send_json_frame(conn, {"ok": False, "error": "invalid shell key"})
                return
            with self.lock:
                key = (owner, index)
                shell = self.shells.get(key)
                if shell is not None and shell.proc.poll() is not None:
                    shell.close()
                    self._forget_shell(shell)
                    shell = None
                if shell is None and cwd:
                    shell = self._spawn(owner, index, cwd, env=req.get("env"), argv=req.get("argv"),
                                        environ=req.get("environ"))
                meta = shell.metadata() if shell is not None else None
            send_json_frame(conn, {"ok": True, "shell": meta})
            return

        if op == "new":
            owner = req.get("owner")
            cwd = req.get("cwd")
            if not isinstance(owner, str) or not isinstance(cwd, str) or not cwd:
                send_json_frame(conn, {"ok": False, "error": "invalid owner or cwd"})
                return
            with self.lock:
                used = {idx for (own, idx), sh in self.shells.items()
                        if own == owner and isinstance(idx, int) and sh.proc.poll() is None}
                index = next(i for i in range(1, len(used) + 2) if i not in used)
                shell = self._spawn(owner, index, cwd, env=req.get("env"), argv=req.get("argv"),
                                    environ=req.get("environ"))
                meta = shell.metadata()
            send_json_frame(conn, {"ok": True, "index": index, "shell": meta})
            return

        if op == "by_id":
            identity = req.get("id")
            with self.lock:
                shell = self.by_id.get(identity)
                if shell is not None and shell.proc.poll() is not None:
                    shell.close()
                    self._forget_shell(shell)
                    shell = None
                meta = shell.metadata() if shell is not None else None
            send_json_frame(conn, {"ok": True, "shell": meta})
            return

        if op == "output":
            identity = req.get("id")
            with self.lock:
                shell = self.by_id.get(identity)
            if shell is None:
                send_json_frame(conn, {"ok": False, "error": "shell not found"})
                return
            with shell.lock:
                data = bytes(shell.output)
                alive = not shell.exited and shell.proc.poll() is None
            send_json_frame(conn, {"ok": True, "alive": alive})
            send_frame(conn, KIND_DATA, data)
            return

        if op == "busy":
            owner = req.get("owner")
            index = req.get("index")
            with self.lock:
                shell = self.shells.get((owner, index))
            busy = bool(shell and shell.proc.poll() is None and shell.busy())
            send_json_frame(conn, {"ok": True, "busy": busy})
            return

        if op == "write":
            data_frame = recv_frame(conn, timeout=WRITE_TIMEOUT)
            if not data_frame or data_frame[0] != KIND_DATA:
                send_json_frame(conn, {"ok": False, "error": "missing payload"})
                return
            with self.lock:
                shell = self.by_id.get(req.get("id"))
            if shell is None:
                send_json_frame(conn, {"ok": False, "error": "shell not found"})
                return
            shell.write(data_frame[1])
            send_json_frame(conn, {"ok": True})
            return

        if op == "resize":
            with self.lock:
                shell = self.by_id.get(req.get("id"))
            if shell is None:
                send_json_frame(conn, {"ok": False, "error": "shell not found"})
                return
            shell.resize(int(req.get("cols") or 80), int(req.get("rows") or 24))
            send_json_frame(conn, {"ok": True})
            return

        if op == "close":
            with self.lock:
                if "id" in req and req["id"]:
                    shell = self.by_id.pop(req["id"], None)
                    if shell is not None:
                        self.shells.pop((shell.owner, shell.index), None)
                else:
                    shell = self.shells.pop((req.get("owner"), req.get("index")), None)
                    if shell is not None:
                        self.by_id.pop(shell.id, None)
                if not self.shells:
                    self.empty_since = time.monotonic()
            if shell is not None:
                shell.close()
            send_json_frame(conn, {"ok": True, "closed": shell is not None})
            return

        if op == "close_all":
            with self.lock:
                shells = list(self.shells.values())
                self.shells.clear()
                self.by_id.clear()
                self.empty_since = time.monotonic()
            for shell in shells:
                shell.close()
            send_json_frame(conn, {"ok": True})
            return

        send_json_frame(conn, {"ok": False, "error": "unknown operation"})

    def _handle_attach(self, conn: socket.socket, req: dict[str, Any], counted: list[bool]) -> None:
        identity = req.get("id")
        cols = int(req.get("cols") or 80)
        rows = int(req.get("rows") or 24)
        with self.lock:
            shell = self.by_id.get(identity)
        if shell is None:
            try:
                send_json_frame(conn, {"ok": False, "error": "shell not found"})
            finally:
                try:
                    conn.close()
                except OSError:
                    pass
            return
        viewer = _Viewer(conn)
        try:
            try:
                with viewer.lock:
                    with shell.lock:
                        shell.resize(cols, rows)
                        replay = bytes(shell.output)
                        exited = shell.exited or shell.master < 0
                        if not exited:
                            shell.viewers.add(viewer)
                    send_json_frame(conn, {"ok": True, "exited": exited})
                    send_frame(conn, KIND_DATA, replay)
                    del replay
                    if exited:
                        send_json_frame(conn, {"type": "exit"})
                        return
            finally:
                self._release_rpc(counted)
            while True:
                frame = recv_frame(conn)
                if frame is None:
                    break
                kind, payload = frame
                if kind == KIND_DATA:
                    shell.write(payload)
                else:
                    try:
                        control = json.loads(payload.decode("utf-8"))
                    except ValueError:
                        continue
                    if not isinstance(control, dict):
                        continue
                    if control.get("type") == "resize":
                        shell.resize(int(control.get("cols") or 80), int(control.get("rows") or 24))
        except OSError:
            pass
        finally:
            with shell.lock:
                shell.viewers.discard(viewer)
            viewer.close()


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    if len(args) not in (1, 2) or not all(args):
        print("usage: shell_host.py <socket-path> [state-dir]", file=sys.stderr)
        return 2
    # Shells inherit an ignored signal but not a handler. One that ignored
    # SIGHUP would leave its commands running after its tab closed.
    signal.signal(signal.SIGHUP, lambda _signum, _frame: None)
    signal.signal(signal.SIGPIPE, signal.SIG_IGN)
    if args[1:]:
        # A long path keeps its socket elsewhere, so the folder may not exist yet.
        _ensure_private_dir(args[1])
    server = ShellHostServer(*args)

    def _stop(_signum, _frame):
        server.shutdown()
        sys.exit(0)

    signal.signal(signal.SIGTERM, _stop)
    signal.signal(signal.SIGINT, _stop)
    return server.serve()


if __name__ == "__main__":
    raise SystemExit(main())
