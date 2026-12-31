"""Local PTY shells for the run terminal, independent of agent turns."""
from __future__ import annotations

import base64
import functools
import hashlib
import json
import os
import re
import select
import signal
import socket
import struct
import subprocess
import sys
import termios
import threading
import time
from typing import Any

import uuid
import atexit

import shell_host

WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
MAX_FRAME = 1 << 20
WRITE_TIMEOUT = 5

_CTTY_SHIM = shell_host._CTTY_SHIM
set_size = shell_host.set_size
stop_process = shell_host.stop_process


class ProviderError(Exception):
    """A terminal multiplexer behind the terminal slot, such as herdr, refused
    or failed a request."""


class CommandUnconfirmed(ProviderError):
    """The command's tab exists but its multiplexer never confirmed it took
    the command, which it may already be running."""

    def __init__(self, message, tab_id, pane_id):
        super().__init__(message)
        self.tab_id, self.pane_id = tab_id, pane_id


class PasteRefused(CommandUnconfirmed):
    """The tab's shell never showed that it holds a paste, so none of the
    command was sent."""


# What goes around a paste, and what a shell prints as it starts and stops taking one.
PASTE_START, PASTE_END = "\x1b[200~", "\x1b[201~"
PASTES_ON, PASTES_OFF = b"\x1b[?2004h", b"\x1b[?2004l"
TYPED_LIMIT = 8192
# Pasted first where nothing says whether the shell takes pastes. Run, it does nothing.
PASTE_PROBE = ": paste"


def typeable(text: Any) -> bool:
    """Whether `text` can wait at a prompt: printable, but for newlines and
    tabs. An escape could end the paste around it and run the rest."""
    return (isinstance(text, str) and bool(text.strip()) and len(text) <= TYPED_LIMIT
            and all(ch.isprintable() or ch in "\n\t" for ch in text))


def needs_paste(text: str) -> bool:
    """Typed as keys, a newline is Enter and a tab completes a name."""
    return "\n" in text or "\t" in text


def as_paste(text: str) -> str:
    return PASTE_START + text + PASTE_END


@functools.lru_cache(maxsize=None)
def holds_pastes(shell: str) -> bool:
    """Whether `shell` keeps pasted lines at its prompt until Enter. bash does
    since 5.1; macOS's own bash 3.2 runs each line as it lands."""
    name = os.path.basename(shell)
    if name != "bash":
        return name in ("zsh", "fish")
    try:
        shown = subprocess.run([shell, "--version"], capture_output=True, text=True, timeout=5, check=False).stdout
    except (OSError, subprocess.TimeoutExpired):
        return False
    version = re.search(r"version (\d+)\.(\d+)", shown)
    return bool(version) and (int(version[1]), int(version[2])) >= (5, 1)


def _wait_until(ready, timeout) -> bool:
    deadline = time.monotonic() + timeout
    while not ready():
        if time.monotonic() >= deadline:
            return False
        time.sleep(0.05)
    return True


def _tty_of(pid) -> str | None:
    try:
        name = subprocess.run(["ps", "-o", "tty=", "-p", str(int(pid))], capture_output=True, text=True,
                              timeout=2, check=False).stdout.strip()
    except (OSError, TypeError, ValueError, subprocess.TimeoutExpired):
        return None
    return "/dev/" + name if name and "?" not in name else None


def _tty_echoes(path: str) -> bool | None:
    """Whether the terminal at `path` prints typed keys itself, or None when
    it cannot be read."""
    try:
        fd = os.open(path, os.O_RDONLY | os.O_NOCTTY | os.O_NONBLOCK)
    except OSError:
        return None
    try:
        return bool(termios.tcgetattr(fd)[3] & termios.ECHO)
    except termios.error:
        return None
    finally:
        os.close(fd)


def _in_background(send) -> None:
    """Runs `send` without holding up the tab it types into. Nothing runs from
    it, so a failure only leaves the prompt empty."""
    def attempt():
        try:
            send()
        except Exception as error:  # a plugin's provider raises its own kinds
            print("orc-ui: could not type into a new terminal tab: %s" % error, file=sys.stderr)
    threading.Thread(target=attempt, name="orc-type-at-prompt", daemon=True).start()


def send_to_tab(shell_pid, read, send, command: str, enter=True, timeout=4) -> bool:
    """Sends `command` to a multiplexer's new tab once its shell is at the
    prompt. Sent sooner, the terminal prints it and the prompt prints it again.
    A shell turns the terminal's own echo off while it edits a line, so startup
    output is never mistaken for a prompt. Where the terminal of `shell_pid()`
    cannot be read, any text from `read` counts. A shell that never gets there
    is still sent a single line, and one without `enter` is typed after this
    returns. False when it does not hold a paste."""
    tty = None

    def at_prompt():
        nonlocal tty
        tty = tty or _tty_of(shell_pid())
        echoes = _tty_echoes(tty) if tty else None
        return bool(read().strip()) if echoes is None else not echoes

    def type_line():
        _wait_until(at_prompt, timeout)
        send(command + ("\r" if enter else ""))
    if command.startswith(PASTE_START):
        _wait_until(at_prompt, timeout)
        return paste_in_tab(read, send, command)
    if enter:
        type_line()
    else:
        _in_background(type_line)
    return True


def paste_in_tab(read, send, paste: str, timeout=4) -> bool:
    """Sends `paste` to a multiplexer's new tab once its shell is seen to hold
    one. `read` returns only the tab's text, so a harmless word is pasted
    first: a shell that takes pastes shows it at the prompt with no marker
    before it. False, with no line sent, when that never shows, as when a
    startup file asks a question or starts an older bash."""
    def held():
        before, shown, _ = read().rpartition(PASTE_PROBE)
        return bool(shown) and not before.endswith("~")
    send(as_paste(PASTE_PROBE))
    taken = _wait_until(held, timeout)
    send("\x7f" * len(PASTE_PROBE) + paste if taken else "\x15")
    return taken


def _takes_pastes(shell) -> bool:
    output = bytes(shell.output)
    return output.rfind(PASTES_ON) > output.rfind(PASTES_OFF)


def paste_at_prompt(shell, text: str, timeout=5) -> bool:
    """Pastes `text` at a new shell's prompt, unrun. False, with nothing sent,
    when the shell never says it takes pastes: each line would run."""
    _wait_until(lambda: _takes_pastes(shell) or shell.proc.poll() is not None, timeout)
    if not _takes_pastes(shell):
        return False
    shell.send(as_paste(text))
    return True


def type_at_prompt(shell, text: str, timeout=5) -> None:
    """Sends `text` once a new shell shows its prompt, so the terminal does not
    print it above the prompt as well. A shell that never says it is ready is
    sent it anyway."""
    says_ready = holds_pastes(os.environ.get("SHELL") or "/bin/sh")

    def at_prompt():
        return _takes_pastes(shell) if says_ready else bool(bytes(shell.output).strip())
    _wait_until(lambda: at_prompt() or shell.proc.poll() is not None, timeout)
    shell.send(text)


def shell_index(value: Any) -> int | None:
    """A positive shell tab number from a query value, else None."""
    text = str(value or "")
    if not text.isdecimal():
        return None
    try:
        return int(text) or None
    except ValueError:
        return None


def shell_indexes(run_id, *, strict=False):
    if _HOST_DIR:
        reply = _rpc({"op": "list", "owner": run_id}, if_absent={"ok": True, "indexes": []})
        if isinstance(reply, dict) and reply.get("ok") and isinstance(reply.get("indexes"), list):
            return reply["indexes"]
        return None if strict else []
    with _SHELL_LOCK:
        return sorted(index for (owner, index), shell in _SHELLS.items()
                      if owner == run_id and isinstance(index, int) and shell.proc.poll() is None)


def shell_owners():
    """Run IDs that currently have at least one open built-in shell."""
    if _HOST_DIR:
        reply = _rpc({"op": "owners"}, start=False)
        if reply and reply.get("ok"):
            return list(reply.get("owners") or [])
        return []
    with _SHELL_LOCK:
        return sorted({owner for (owner, index), shell in _SHELLS.items()
                       if isinstance(index, int) and shell.proc.poll() is None})


def accept_key(key: str) -> str:
    digest = hashlib.sha1((key + WS_GUID).encode()).digest()
    return base64.b64encode(digest).decode()


def clamp_size(value: Any, default: int, low: int, high: int) -> int:
    try:
        number = int(value)
    except (TypeError, ValueError):
        return default
    return max(low, min(high, number))


def unmask(payload: bytes, mask: bytes) -> bytes:
    """XOR a client frame with its 4-byte mask as two big integers: a pasted
    block would otherwise cost one Python operation per byte."""
    if not payload:
        return payload
    key = (mask * (len(payload) // 4 + 1))[:len(payload)]
    value = int.from_bytes(payload, "big") ^ int.from_bytes(key, "big")
    return value.to_bytes(len(payload), "big")


class WebSocket:
    """The server half of RFC 6455 over a finished HTTP upgrade: unmasked
    frames out, masked frames in. Sends are locked because the pty pump and
    the reader (answering pings) both write."""

    def __init__(self, rfile, wfile, connection=None):
        self.rfile = rfile
        self.wfile = wfile
        self.connection = connection
        self.lock = threading.RLock()
        self.closed = False
        if connection is not None:
            connection.setblocking(False)
            self.readable = select.poll()
            self.readable.register(connection, select.POLLIN)

    def _write_frame(self, frame):
        if self.connection is None:
            self.wfile.write(frame)
            self.wfile.flush()
            return
        # The bridge may wait indefinitely for input. Give each frame its
        # own write deadline, including time spent sending partial frames.
        deadline = time.monotonic() + WRITE_TIMEOUT
        remaining = memoryview(frame)
        poll = None
        while remaining:
            try:
                sent = self.connection.send(remaining)
                if not sent:
                    raise ConnectionError("terminal viewer disconnected")
                remaining = remaining[sent:]
            except BlockingIOError:
                if poll is None:
                    poll = select.poll()
                    poll.register(self.connection, select.POLLOUT)
                if not poll.poll(max(0, int((deadline - time.monotonic()) * 1000))):
                    raise TimeoutError("terminal viewer stopped reading")
            if remaining and time.monotonic() >= deadline:
                raise TimeoutError("terminal viewer stopped reading")

    def send(self, opcode: int, payload: bytes = b"") -> bool:
        size = len(payload)
        if size < 126:
            header = struct.pack("!BB", 0x80 | opcode, size)
        elif size < 1 << 16:
            header = struct.pack("!BBH", 0x80 | opcode, 126, size)
        else:
            header = struct.pack("!BBQ", 0x80 | opcode, 127, size)
        with self.lock:
            if self.closed:
                return False
            try:
                self._write_frame(header + payload)
            except OSError:
                self._shutdown()
                return False
        return True

    def send_json(self, message: dict[str, Any]) -> bool:
        return self.send(0x1, json.dumps(message).encode())

    def close(self, code: int = 1000) -> None:
        with self.lock:
            if not self.closed:
                self.send(0x8, struct.pack("!H", code))
                self._shutdown()

    def _shutdown(self):
        self.closed = True
        if self.connection is not None:
            try:
                self.connection.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass

    def _read(self, size: int) -> bytes | None:
        # The HTTP reader may already hold bytes from the upgrade request.
        # A nonblocking buffered read returns None while waiting for more.
        data = bytearray()
        while len(data) < size and not self.closed:
            chunk = self.rfile.read(size - len(data))
            if chunk is None:
                self.readable.poll()
            elif chunk:
                data.extend(chunk)
            else:
                return None
        return bytes(data) if len(data) == size else None

    def recv(self) -> tuple[int, bytes] | None:
        """The next text/binary message as (opcode, payload), or None once the
        peer closes or breaks framing. Pings are answered here."""
        message, opcode = b"", 0
        while True:
            head = self._read(2)
            if head is None:
                return None
            fin, op = head[0] & 0x80, head[0] & 0x0F
            masked, size = head[1] & 0x80, head[1] & 0x7F
            if size == 126:
                ext = self._read(2)
                size = struct.unpack("!H", ext)[0] if ext else -1
            elif size == 127:
                ext = self._read(8)
                size = struct.unpack("!Q", ext)[0] if ext else -1
            if not masked or size < 0 or size > MAX_FRAME:
                return None
            mask = self._read(4)
            payload = self._read(size)
            if mask is None or payload is None:
                return None
            payload = unmask(payload, mask)
            if op == 0x8:
                return None
            if op == 0x9:
                self.send(0xA, payload)
                continue
            if op == 0xA:
                continue
            if op in (0x1, 0x2):
                message, opcode = payload, op
            elif op == 0x0 and opcode:
                message += payload
            else:
                return None
            if len(message) > MAX_FRAME:
                return None
            if fin:
                return opcode, message


def upgrade_refusal(handler, origins) -> tuple[int, str] | None:
    """Why this request may not become a WebSocket, or None when it may: a
    page on another site can open one here, so its origin has to be Orc's."""
    if handler.headers.get("Origin") not in origins:
        return 403, "this only opens from this Orc page"
    if (handler.headers.get("Upgrade") or "").lower() != "websocket" or not handler.headers.get("Sec-WebSocket-Key"):
        return 400, "expected a WebSocket upgrade"
    return None


def accept(handler) -> WebSocket:
    """Answers a request `upgrade_refusal` passed, and takes its connection."""
    handler.send_response(101, "Switching Protocols")
    handler.send_header("Upgrade", "websocket")
    handler.send_header("Connection", "Upgrade")
    handler.send_header("Sec-WebSocket-Accept", accept_key(handler.headers.get("Sec-WebSocket-Key")))
    handler.end_headers()
    handler.close_connection = True
    return WebSocket(handler.rfile, handler.wfile, handler.connection)


def terminal_cwd(meta: dict[str, Any]) -> str | None:
    """The first of the run's worktree, its recorded checkout, its main
    repository, and a No project run's own folder that still exists. A
    merged run's worktree is usually gone, and its repoPath with it; the
    terminal then opens in the main repository."""
    worktree = meta.get("worktree") if isinstance(meta.get("worktree"), dict) else {}
    for path in (worktree.get("path"), meta.get("repoPath"), meta.get("mainRepoPath"),
                 meta.get("workspace")):
        if isinstance(path, str) and path and os.path.isdir(path):
            return path
    return None


def shell_cwd(meta: dict[str, Any]) -> str | None:
    """A shell opens on the run's branch whatever its status, so review fixes
    on a pushed PR land in the worktree rather than the main checkout."""
    return terminal_cwd(meta)


_SHELLS = {}
_SHELL_LOCK = threading.RLock()
_HOST_DIR: str | None = None
_HOST_LOCK = threading.Lock()


def configure_host(state_dir: str | None) -> None:
    """Route built-in shells for this process through a detached shell host."""
    global _HOST_DIR
    _HOST_DIR = state_dir or None


def host_socket_path() -> str | None:
    return shell_host.socket_path_for(_HOST_DIR) if _HOST_DIR else None


def _use_host(index: Any) -> bool:
    return bool(_HOST_DIR) and isinstance(index, int) and not isinstance(index, bool)


def _try_connect(path: str) -> socket.socket | None:
    sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    try:
        sock.settimeout(5.0)
        sock.connect(path)
        sock.settimeout(None)
        return sock
    except OSError as error:
        sock.close()
        # A restart can leave the socket file behind with no listener.
        if isinstance(error, (FileNotFoundError, ConnectionRefusedError)):
            return None
        raise


def _connect_host(start: bool = False) -> socket.socket | None:
    path = host_socket_path()
    if not path:
        return None
    sock = _try_connect(path)
    if sock is not None or not start:
        return sock
    with _HOST_LOCK:
        sock = _try_connect(path)
        if sock is not None:
            return sock
        proc = subprocess.Popen(
            [sys.executable, os.path.abspath(shell_host.__file__), path],
            stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL, start_new_session=True, close_fds=True)
        threading.Thread(target=proc.wait, name="orc-shell-host-wait", daemon=True).start()
        deadline = time.monotonic() + 5.0
        while time.monotonic() < deadline:
            sock = _try_connect(path)
            if sock is not None:
                return sock
            if proc.poll() is not None:
                sock = _try_connect(path)
                if sock is not None:
                    return sock
                raise OSError("shell host exited before listening")
            time.sleep(0.05)
        raise OSError("shell host did not start")


def _rpc(request: dict[str, Any], *, start: bool = False, data: bytes | None = None,
         expect_data: bool = False, if_absent=None):
    attempts = 2 if start else 1
    for attempt in range(attempts):
        try:
            sock = _connect_host(start=start)
            if sock is None:
                return (if_absent, b"") if expect_data else if_absent
            with sock:
                shell_host.send_json_frame(sock, request)
                if data is not None:
                    shell_host.send_frame(sock, shell_host.KIND_DATA, data)
                frame = shell_host.recv_frame(sock, timeout=shell_host.WRITE_TIMEOUT)
                if frame is None or frame[0] != shell_host.KIND_JSON:
                    raise OSError("shell host closed connection")
                reply = json.loads(frame[1].decode("utf-8"))
                if not expect_data:
                    return reply
                if reply.get("ok"):
                    payload_frame = shell_host.recv_frame(sock, timeout=shell_host.WRITE_TIMEOUT)
                    if payload_frame is None or payload_frame[0] != shell_host.KIND_DATA:
                        raise OSError("shell host missing data frame")
                    return reply, payload_frame[1]
                return reply, b""
        except (OSError, ValueError, TimeoutError):
            if start and attempt == 0:
                continue
            if start:
                raise
            return (None, b"") if expect_data else None
    return (None, b"") if expect_data else None


class _RemoteProc:
    def __init__(self, shell: RemoteShell):
        self.shell = shell

    def poll(self):
        reply = _rpc({"op": "by_id", "id": self.shell.id}, start=False)
        if reply and reply.get("ok") and reply.get("shell"):
            return None if reply["shell"].get("alive") else 0
        return 0

    def wait(self, timeout=None):
        return self.poll()


class RemoteShell:
    """Proxy for a shell living inside the detached `shell_host` process."""

    def __init__(self, meta: dict[str, Any]):
        self.id = meta["id"]
        self.owner = meta["owner"]
        self.index = meta["index"]
        self.cwd = meta["cwd"]
        self.lock = threading.RLock()
        self.clients = set()
        self.tabs = None
        self.feed = None
        self.master = 0
        self.closed = False
        self.proc = _RemoteProc(self)

    def read_output(self) -> bytes:
        reply, data = _rpc({"op": "output", "id": self.id}, start=False, expect_data=True)
        if reply and reply.get("ok"):
            return data
        return b""

    @property
    def output(self) -> bytearray:
        return bytearray(self.read_output())

    def write(self, data: bytes) -> None:
        reply = _rpc({"op": "write", "id": self.id}, start=False, data=bytes(data))
        if not reply or not reply.get("ok"):
            raise OSError((reply or {}).get("error") or "shell is not running")

    def send(self, text: str) -> None:
        self.write(text.encode())

    def resize(self, cols: int, rows: int) -> None:
        _rpc({"op": "resize", "id": self.id, "cols": cols, "rows": rows}, start=False)

    def busy(self) -> bool:
        reply = _rpc({"op": "busy", "owner": self.owner, "index": self.index}, start=False)
        return bool(reply and reply.get("ok") and reply.get("busy"))

    def close(self) -> None:
        self.closed = True
        _rpc({"op": "close", "id": self.id}, start=False)


class Shell:
    """A PTY running `argv`, a login shell by default, in `environ` (the
    daemon's own environment by default) plus `env`."""

    def __init__(self, cwd, env=None, argv=None, environ=None, *, on_exit=None):
        self.id = uuid.uuid4().hex
        self.lock = threading.RLock()
        self.output = bytearray()
        self.clients = set()
        self.closed = False
        # herdr's tab state and the thread that follows it, for a herdr client.
        self.tabs = None
        self.feed = None
        # herdr and the QA sandbox clean up on SIGTERM. A login shell ignores it.
        self.stop_signal = signal.SIGTERM if argv else signal.SIGHUP
        environment = dict(os.environ if environ is None else environ,
                           TERM="xterm-256color", COLORTERM="truecolor", **(env or {}))
        self.master, slave = os.openpty()
        try:
            set_size(self.master, 80, 24)
            self.proc = subprocess.Popen(
                [sys.executable, "-c", _CTTY_SHIM, *(argv or [os.environ.get("SHELL") or "/bin/sh", "-l"])],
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

    def pump(self, on_exit):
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
                clients = tuple(self.clients)
                self.clients.clear()
            for ws in clients:
                ws.send_json({"type": "exit"})
                ws.close()
            self.proc.wait()
            if on_exit is not None:
                on_exit(self)

    def _publish_output(self, data):
        with self.lock:
            self.output.extend(data)
            del self.output[:-1024 * 1024]
            clients = tuple(self.clients)
        for ws in clients:
            if not ws.send(0x2, data):
                with self.lock:
                    self.clients.discard(ws)

    def _close_master(self):
        if self.master >= 0:
            master, self.master = self.master, -1
            os.close(master)

    def resize(self, cols, rows):
        with self.lock:
            if self.master >= 0:
                set_size(self.master, cols, rows)

    def write(self, data):
        # A write can block on a paste. Let the pump drain output, and keep
        # this descriptor valid even if the shell exits during the write.
        with self.lock:
            master = os.dup(self.master)
        try:
            os.write(master, data)
        finally:
            os.close(master)

    def send(self, text):
        self.write(text.encode())

    def busy(self):
        """Whether a command, not the shell's prompt, holds the terminal. The
        shell leads its own session, so its pid is its process group."""
        with self.lock:
            if self.master < 0:
                return False
            try:
                return os.tcgetpgrp(self.master) != self.proc.pid
            except OSError:
                return True

    def close(self):
        with self.lock:
            if self.closed:
                return
            self.closed = True
        try:
            stop_process(self.proc, self.stop_signal)
        finally:
            with self.lock:
                self._close_master()


def get_shell(run_id, index=1, cwd=None, env=None, argv=None, environ=None):
    if _use_host(index):
        request: dict[str, Any] = {"op": "get", "owner": run_id, "index": index}
        if cwd:
            request["cwd"] = cwd
            request["env"] = env
            request["argv"] = argv
            request["environ"] = dict(os.environ if environ is None else environ)
        reply = _rpc(request, start=bool(cwd))
        meta = reply.get("shell") if reply and reply.get("ok") else None
        return RemoteShell(meta) if meta else None
    with _SHELL_LOCK:
        key = (run_id, index)
        shell = _SHELLS.get(key)
        if shell is not None and shell.proc.poll() is not None:
            shell.close()
            del _SHELLS[key]
            shell = None
        if shell is None and cwd:
            def forget(exited):
                with _SHELL_LOCK:
                    if _SHELLS.get(key) is exited:
                        del _SHELLS[key]

            shell = _SHELLS[key] = Shell(cwd, env, argv, environ, on_exit=forget)
        return shell


def new_shell(run_id, cwd, command=None, env=None, enter=True):
    """(index, shell) of the run's next free shell, running `command` when
    given, or only typing it at the prompt, after this returns, when `enter`
    is false."""
    index, shell = _open_shell(run_id, cwd, env)
    if command and enter:
        type_at_prompt(shell, command + "\n")
    elif command:
        _in_background(lambda: type_at_prompt(shell, command))
    return index, shell


def _open_shell(run_id, cwd, env):
    if _HOST_DIR:
        request = {"op": "new", "owner": run_id, "cwd": cwd, "env": env, "environ": dict(os.environ)}
        reply = _rpc(request, start=True)
        if not reply or not reply.get("ok"):
            raise OSError((reply or {}).get("error") or "could not start shell")
        return reply["index"], RemoteShell(reply["shell"])
    with _SHELL_LOCK:
        used = set(shell_indexes(run_id))
        index = next(i for i in range(1, len(used) + 2) if i not in used)
        return index, get_shell(run_id, index, cwd, env)


def shell_by_id(identity):
    with _SHELL_LOCK:
        found = next((shell for shell in _SHELLS.values() if shell.id == identity), None)
    if found is not None:
        return found
    if _HOST_DIR:
        reply = _rpc({"op": "by_id", "id": identity}, start=False)
        meta = reply.get("shell") if reply and reply.get("ok") else None
        return RemoteShell(meta) if meta else None
    return None


def shell_busy(run_id, index):
    if _use_host(index):
        reply = _rpc({"op": "busy", "owner": run_id, "index": index}, start=False)
        return bool(reply and reply.get("ok") and reply.get("busy"))
    with _SHELL_LOCK:
        shell = _SHELLS.get((run_id, index))
    return bool(shell and shell.proc.poll() is None and shell.busy())


def any_shell_busy(run_id, *, unknown=True):
    """Whether any built-in shell for `run_id` has a foreground command running."""
    indexes = shell_indexes(run_id, strict=True)
    if indexes is None:
        return unknown
    for index in indexes:
        if _use_host(index):
            reply = _rpc({"op": "busy", "owner": run_id, "index": index}, start=False)
            if not reply or not reply.get("ok") or not isinstance(reply.get("busy"), bool):
                return unknown
            if reply.get("busy"):
                return True
        else:
            with _SHELL_LOCK:
                shell = _SHELLS.get((run_id, index))
            if shell and shell.proc.poll() is None and shell.busy():
                return True
    return False


def close_terminal(run_id, index=1):
    if _use_host(index):
        reply = _rpc({"op": "close", "owner": run_id, "index": index}, start=False)
        return bool(reply and reply.get("ok") and reply.get("closed"))
    with _SHELL_LOCK:
        shell = _SHELLS.pop((run_id, index), None)
    if shell:
        shell.close()
    return shell is not None


def close_run_terminals(run_id):
    """Close every open built-in shell for `run_id` and return how many closed."""
    closed = 0
    for index in shell_indexes(run_id):
        if close_terminal(run_id, index):
            closed += 1
    return closed


def close_all():
    with _SHELL_LOCK:
        shells = list(_SHELLS.values())
        _SHELLS.clear()
    for shell in shells:
        shell.close()


def shutdown_host(timeout: float = 5.0) -> None:
    """Explicit teardown helper for tests; never called by `atexit`."""
    path = host_socket_path()
    if not path or _rpc({"op": "close_all"}, start=False) is None:
        return
    # The host checks for idle shutdown only when accept() times out.
    # Connecting to check liveness keeps it busy until our own deadline.
    deadline = time.monotonic() + timeout
    while os.path.exists(path) and time.monotonic() < deadline:
        time.sleep(0.05)


atexit.register(close_all)


COPY_LIMIT = 1024 * 1024


def copy_to_mac(text):
    """Puts `text` on this Mac's clipboard, where a browser on the Mac can
    miss it: WebKit may refuse a write that lands after the gesture."""
    try:
        subprocess.run(["pbcopy"], input=text.encode(), env=dict(os.environ, LC_CTYPE="UTF-8"),
                       timeout=5, check=False)
    except (OSError, subprocess.TimeoutExpired):
        pass


def _bridge_remote(ws, shell, cols=80, rows=24, on_copy=None):
    try:
        host_sock = _connect_host(start=False)
    except OSError:
        host_sock = None
    if host_sock is None:
        ws.send_json({"type": "exit"})
        ws.close()
        return
    pump_thread = None
    try:
        shell_host.send_json_frame(host_sock, {"op": "attach", "id": shell.id, "cols": cols, "rows": rows})
        reply_frame = shell_host.recv_frame(host_sock, timeout=shell_host.WRITE_TIMEOUT)
        if not reply_frame or reply_frame[0] != shell_host.KIND_JSON:
            ws.send_json({"type": "exit"})
            return
        reply = json.loads(reply_frame[1].decode("utf-8"))
        if not reply.get("ok"):
            ws.send_json({"type": "exit"})
            return
        replay_frame = shell_host.recv_frame(host_sock, timeout=shell_host.WRITE_TIMEOUT)
        if not replay_frame or replay_frame[0] != shell_host.KIND_DATA:
            ws.send_json({"type": "exit"})
            return
        if not ws.send(0x2, replay_frame[1]):
            return
        if reply.get("exited"):
            ws.send_json({"type": "exit"})
            return

        def pump_remote():
            try:
                while True:
                    frame = shell_host.recv_frame(host_sock)
                    if frame is None:
                        break
                    kind, payload = frame
                    if kind == shell_host.KIND_DATA:
                        if not ws.send(0x2, payload):
                            break
                    else:
                        try:
                            msg = json.loads(payload.decode("utf-8"))
                        except ValueError:
                            continue
                        if isinstance(msg, dict) and msg.get("type") == "exit":
                            ws.send_json({"type": "exit"})
                            break
            except OSError:
                pass
            finally:
                ws.close()

        pump_thread = threading.Thread(target=pump_remote, daemon=True)
        pump_thread.start()

        while True:
            message = ws.recv()
            if message is None:
                break
            opcode, payload = message
            if opcode == 0x2:
                shell_host.send_frame(host_sock, shell_host.KIND_DATA, payload)
            else:
                try:
                    control = json.loads(payload)
                except ValueError:
                    continue
                if not isinstance(control, dict):
                    continue
                if control.get("type") == "resize":
                    shell_host.send_json_frame(host_sock, {
                        "type": "resize",
                        "cols": clamp_size(control.get("cols"), 80, 2, 1000),
                        "rows": clamp_size(control.get("rows"), 24, 1, 500),
                    })
                elif control.get("type") == "copy" and on_copy and isinstance(control.get("text"), str):
                    on_copy(control["text"][:COPY_LIMIT])
    except (OSError, ValueError, TimeoutError):
        pass
    finally:
        try:
            host_sock.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass
        try:
            host_sock.close()
        except OSError:
            pass
        ws.close()
        if pump_thread is not None:
            pump_thread.join(timeout=1.0)


def bridge(ws, shell, cols=80, rows=24, on_copy=None):
    """Joins `ws` to `shell`. `on_copy` takes the text the browser copied out
    of the terminal, for a browser on this Mac only."""
    if isinstance(shell, RemoteShell):
        _bridge_remote(ws, shell, cols, rows, on_copy)
        return
    try:
        # Register together with the snapshot. The viewer's lock orders its
        # replay before new frames without holding up shell state or shutdown.
        with ws.lock:
            with shell.lock:
                shell.resize(cols, rows)
                replay = bytes(shell.output)
                tabs = shell.tabs
                exited = shell.master < 0
                if not exited:
                    shell.clients.add(ws)
            if not ws.send(0x2, replay):
                return
            del replay
            if exited:
                ws.send_json({"type": "exit"})
                return
            if tabs is not None:
                ws.send_json(dict(tabs, type="tabs"))
        while True:
            message = ws.recv()
            if message is None:
                break
            opcode, payload = message
            if opcode == 0x2:
                shell.write(payload)
            else:
                try:
                    control = json.loads(payload)
                except ValueError:
                    continue
                if not isinstance(control, dict):
                    continue
                if control.get("type") == "resize":
                    shell.resize(clamp_size(control.get("cols"), 80, 2, 1000),
                                 clamp_size(control.get("rows"), 24, 1, 500))
                elif control.get("type") == "copy" and on_copy and isinstance(control.get("text"), str):
                    on_copy(control["text"][:COPY_LIMIT])
    except OSError:
        pass
    finally:
        with shell.lock:
            shell.clients.discard(ws)
        ws.close()
