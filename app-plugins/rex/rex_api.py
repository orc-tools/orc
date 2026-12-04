"""A client for the Rex server's API on its Unix socket.

Rex documents the API itself, at `/llms.txt` on the same socket. Two kinds of
WebSocket connection are used here:

- The control connection (`/api/control`, subprotocol `rex.control.v1`):
  JSON requests with an id, their responses, and events the server sends
  unasked. `Control` keeps one open, matches responses to requests, and hands
  events to a callback on a thread of their own, in the order they came.
- A data connection (`/api/data`, subprotocol `rex.data.terminal.v1`), one per
  terminal Orc shows: `TerminalStream` follows a terminal's output. The stream
  opens with a snapshot in Ghostty's binary format, which xterm cannot read,
  so it is dropped up to the `resize` message that ends it, and Rex's own
  messages (APC `ESC _ rex1;<nonce>;<json> ESC \\`) are taken out of what
  follows.

Nothing here starts Rex except `ensure_server`.
"""
from __future__ import annotations

import base64
import json
import os
import queue
import socket
import struct
import subprocess
import threading
import time

API_REVISION = 31
APP_CLI = "/Applications/Rex.app/Contents/Helpers/Rex Server.rex/Contents/MacOS/rex"
DEFAULT_SOCKET = "~/Library/Application Support/rex/server.sock"
BUNDLE_ID = "com.superlogical.rex"
CONTROL_PROTOCOL = "rex.control.v1"
TERMINAL_PROTOCOL = "rex.data.terminal.v1"
SHELL_FLAVOR = "com.superlogical.terminal.shell"
TERMINAL = "com.superlogical.terminal."

# A held APC message longer than this is a program's, not Rex's: let it through.
_APC_LIMIT = 64 * 1024
_APC_START = b"\x1b_rex1;"
_ST = b"\x1b\\"


class RexError(Exception):
    """Rex refused a request, or could not be reached. `code` is Rex's error
    code, such as `not_found`, or None when the connection failed."""

    def __init__(self, message, code=None):
        super().__init__(message)
        self.code = code


def binary(environ=None):
    """The `rex` command line inside Rex.app, or the one REX_BIN_PATH names,
    when it is there to run. Tests point REX_BIN_PATH at nothing."""
    environ = os.environ if environ is None else environ
    path = environ.get("REX_BIN_PATH") or APP_CLI
    return path if os.path.isfile(path) and os.access(path, os.X_OK) else None


def socket_path(environ=None):
    environ = os.environ if environ is None else environ
    return os.path.expanduser(environ.get("REX_SOCKET_PATH") or DEFAULT_SOCKET)


def server_answers(path=None, timeout=0.5):
    path = path or socket_path()
    try:
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as probe:
            probe.settimeout(timeout)
            probe.connect(path)
        return True
    except OSError:
        return False


def ensure_server(rex=None, path=None, timeout=15):
    """Starts Rex's server when nothing answers on its socket. Rex.app need
    not be open: the server runs on its own."""
    path = path or socket_path()
    if server_answers(path):
        return
    rex = rex or binary()
    if not rex:
        raise RexError("Rex is not installed")
    try:
        subprocess.run([rex, "server", "start"], capture_output=True, timeout=timeout,
                       stdin=subprocess.DEVNULL, check=False)
    except (OSError, subprocess.TimeoutExpired) as error:
        raise RexError("Rex's server did not start: %s" % error) from error
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if server_answers(path):
            return
        time.sleep(0.1)
    raise RexError("Rex's server did not start")


class WebSocket:
    """A WebSocket client over a Unix socket: one reader, any number of writers."""

    def __init__(self, path, resource, protocol, timeout=10):
        self.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.send_lock = threading.Lock()
        self.buffer = b""
        self.closed = False
        try:
            self.sock.settimeout(timeout)
            self.sock.connect(path)
            key = base64.b64encode(os.urandom(16)).decode()
            self.sock.sendall((
                "GET %s HTTP/1.1\r\nHost: localhost\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                "Sec-WebSocket-Key: %s\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Protocol: %s\r\n\r\n"
                % (resource, key, protocol)).encode())
            head = b""
            while b"\r\n\r\n" not in head:
                chunk = self.sock.recv(4096)
                if not chunk:
                    raise RexError("Rex closed the connection during its handshake")
                head += chunk
                if len(head) > 65536:
                    raise RexError("Rex sent an oversized handshake")
            head, self.buffer = head.split(b"\r\n\r\n", 1)
            status = head.split(b"\r\n", 1)[0]
            if b" 101 " not in status + b" ":
                raise RexError("Rex refused the connection: %s" % status.decode("latin-1"))
        except OSError as error:
            self.sock.close()
            raise RexError("Rex's server is not answering: %s" % error) from error
        except BaseException:
            self.sock.close()
            raise

    def send(self, data, opcode=None):
        if isinstance(data, str):
            data, opcode = data.encode(), opcode or 0x1
        opcode = opcode or 0x2
        mask = os.urandom(4)
        size = len(data)
        if size < 126:
            head = struct.pack("!BB", 0x80 | opcode, 0x80 | size)
        elif size < 65536:
            head = struct.pack("!BBH", 0x80 | opcode, 0x80 | 126, size)
        else:
            head = struct.pack("!BBQ", 0x80 | opcode, 0x80 | 127, size)
        masked = bytes(b ^ mask[i & 3] for i, b in enumerate(data)) if size < 4096 else _mask(data, mask)
        with self.send_lock:
            if self.closed:
                raise RexError("the connection to Rex is closed")
            try:
                self.sock.sendall(head + mask + masked)
            except OSError as error:
                raise RexError("lost the connection to Rex: %s" % error) from error

    def _need(self, size):
        while len(self.buffer) < size:
            chunk = self.sock.recv(65536)
            if not chunk:
                raise EOFError
            self.buffer += chunk
        out, self.buffer = self.buffer[:size], self.buffer[size:]
        return out

    def recv(self):
        """("text"|"binary", bytes) for a message, or ("close", code). Pings
        are answered here; fragmented messages are joined."""
        parts, kind = [], None
        while True:
            first, second = self._need(2)
            size = second & 0x7F
            if size == 126:
                size = struct.unpack("!H", self._need(2))[0]
            elif size == 127:
                size = struct.unpack("!Q", self._need(8))[0]
            if second & 0x80:
                mask = self._need(4)
                payload = _mask(self._need(size), mask)
            else:
                payload = self._need(size)
            opcode = first & 0x0F
            if opcode == 0x9:
                try:
                    self.send(payload, 0xA)
                except RexError:
                    pass
                continue
            if opcode == 0xA:
                continue
            if opcode == 0x8:
                code = struct.unpack("!H", payload[:2])[0] if len(payload) >= 2 else 1005
                return "close", code
            if opcode in (0x1, 0x2):
                kind = "text" if opcode == 0x1 else "binary"
            parts.append(payload)
            if first & 0x80:
                return kind or "binary", b"".join(parts)

    def close(self, code=1000):
        with self.send_lock:
            if self.closed:
                return
            try:
                self.sock.sendall(struct.pack("!BB", 0x88, 0x80 | 2) + b"\0\0\0\0" + struct.pack("!H", code))
            except OSError:
                pass
            self.closed = True
        try:
            self.sock.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass
        self.sock.close()


def _mask(data, mask):
    """XOR `data` with the four-byte `mask`, fast for large frames."""
    if not data:
        return b""
    whole = (mask * (len(data) // 4 + 1))[:len(data)]
    return (int.from_bytes(data, "big") ^ int.from_bytes(whole, "big")).to_bytes(len(data), "big")


class Control:
    """The control connection. `call` sends a request and waits for its
    response; `on_event(event)` gets each event's inner payload
    (`{"type", "payload"}`) on the event thread; `on_lost()` runs once when the
    connection ends. A lost connection is not reopened here."""

    def __init__(self, path=None, on_event=None, on_lost=None, client="orc", version="1"):
        self.path = path or socket_path()
        self.on_event = on_event
        self.on_lost = on_lost
        self.lock = threading.Lock()
        self.pending = {}
        self.counter = 0
        self.alive = True
        self.events = queue.Queue()
        self.ws = WebSocket(self.path, "/api/control", CONTROL_PROTOCOL)
        try:
            self.ws.send(json.dumps({"type": "hello", "client": {"name": client, "version": version},
                                     "api_revision": API_REVISION}))
            kind, body = self.ws.recv()
            welcome = json.loads(body) if kind == "text" else {}
            if welcome.get("type") != "welcome":
                raise RexError("Rex did not welcome Orc: %s" % (welcome.get("error") or welcome))
        except (EOFError, OSError, ValueError) as error:
            self.ws.close()
            raise RexError("Rex's server is not answering: %s" % error) from error
        except BaseException:
            self.ws.close()
            raise
        self.ws.sock.settimeout(None)
        self.welcome = welcome
        self.client_id = (welcome.get("client") or {}).get("id")
        threading.Thread(target=self._read, name="orc-rex-control", daemon=True).start()
        threading.Thread(target=self._dispatch, name="orc-rex-events", daemon=True).start()

    def call(self, method, payload=None, timeout=10):
        with self.lock:
            if not self.alive:
                raise RexError("the connection to Rex is closed")
            self.counter += 1
            request_id = str(self.counter)
            waiter = self.pending[request_id] = [threading.Event(), None]
        message = {"type": "request", "id": request_id, "method": method}
        if payload is not None:
            message["payload"] = payload
        try:
            self.ws.send(json.dumps(message))
            if not waiter[0].wait(timeout):
                raise RexError("Rex did not answer %s" % method)
        finally:
            with self.lock:
                self.pending.pop(request_id, None)
        response = waiter[1]
        if response is None:
            raise RexError("lost the connection to Rex during %s" % method)
        error = response.get("error")
        if error:
            raise RexError("%s: %s" % (method, error.get("message") or error.get("code")), error.get("code"))
        return response.get("payload") or {}

    def block(self, method, session_id, block_id, args=None, timeout=10):
        """Calls one of a terminal block's own methods, such as `write`."""
        return self.call(TERMINAL + method, {"session_id": session_id, "block_id": block_id, "args": args or {}},
                         timeout)

    def _read(self):
        try:
            while True:
                kind, body = self.ws.recv()
                if kind == "close":
                    break
                if kind != "text":
                    continue
                try:
                    message = json.loads(body)
                except ValueError:
                    continue
                if message.get("type") == "response":
                    with self.lock:
                        waiter = self.pending.get(message.get("id"))
                    if waiter:
                        waiter[1] = message
                        waiter[0].set()
                elif message.get("type") == "event" and isinstance(message.get("payload"), dict):
                    self.events.put(message["payload"])
        except (EOFError, OSError, RexError):
            pass
        finally:
            self._lost()

    def _dispatch(self):
        while True:
            event = self.events.get()
            if event is None:
                return
            if self.on_event:
                try:
                    self.on_event(event)
                except Exception as error:  # an event the provider cannot handle must not end the feed
                    print("orc-rex: event failed: %s" % error)

    def _lost(self):
        with self.lock:
            if not self.alive:
                return
            self.alive = False
            waiters = list(self.pending.values())
        for waiter in waiters:
            waiter[0].set()
        self.ws.close()
        self.events.put(None)
        if self.on_lost:
            self.on_lost()

    def close(self):
        """Closes the connection without calling `on_lost`."""
        self.on_lost = None
        self._lost()


class TerminalStream:
    """Follows one terminal's output on a data connection.

    `on_ready()` runs once the snapshot has passed, `on_data(bytes)` gets the
    program's output, `on_message(dict)` gets Rex's own messages (`resize`,
    `theme`, `child_exited`), and `on_end(code)` runs once when the stream
    ends, with 4000 when the terminal closed."""

    def __init__(self, control, session_id, block_id, on_data, on_ready=None, on_message=None, on_end=None):
        self.on_data, self.on_ready, self.on_message, self.on_end = on_data, on_ready, on_message, on_end
        self.stopped = False
        ticket = control.call("data.connect", {"session_id": session_id, "block_id": block_id,
                                               "data_ref_id": "terminal", "subprotocol": TERMINAL_PROTOCOL})
        raw = base64.urlsafe_b64decode(ticket["ticket"] + "=" * (-len(ticket["ticket"]) % 4))
        self.ws = WebSocket(control.path, "/api/data", TERMINAL_PROTOCOL)
        try:
            self.ws.send(b"\x01" + raw, 0x2)
            kind, welcome = self.ws.recv()
            if kind == "close":
                raise RexError("Rex closed the terminal's stream (%s)" % welcome)
            if not welcome or welcome[0] != 0x81 or len(welcome) < 32:
                reason = welcome[1] if len(welcome) > 1 else None
                raise RexError("Rex refused the terminal's stream (%s)" % reason)
        except (EOFError, OSError) as error:
            self.ws.close()
            raise RexError("lost the terminal's stream: %s" % error) from error
        except BaseException:
            self.ws.close()
            raise
        self.ws.sock.settimeout(None)
        self.parser = StreamParser(struct.unpack("<Q", welcome[24:32])[0])
        threading.Thread(target=self._read, name="orc-rex-stream", daemon=True).start()

    def _read(self):
        code = None
        try:
            while not self.stopped:
                kind, body = self.ws.recv()
                if kind == "close":
                    code = body
                    break
                was_ready = self.parser.ready
                data, messages = self.parser.feed(body)
                if self.stopped:
                    break
                if self.parser.ready and not was_ready and self.on_ready:
                    self.on_ready()
                for item in messages:
                    if self.on_message:
                        self.on_message(item)
                if data:
                    self.on_data(data)
        except (EOFError, OSError, RexError):
            pass
        finally:
            self.ws.close()
            if not self.stopped and self.on_end:
                self.on_end(code)

    def close(self):
        """Ends the stream. Closing with 1000 tells Rex it is not coming back."""
        self.stopped = True
        self.ws.close(1000)


class StreamParser:
    """Splits a terminal stream into the program's bytes and Rex's messages.
    Bytes carry over between frames, since a message can straddle two."""

    def __init__(self, nonce):
        self.prefix = _APC_START + str(nonce).encode() + b";"
        self.ready = False
        self.held = b""

    def feed(self, chunk):
        """(program bytes, [Rex messages]) for the next chunk of the stream."""
        data = self.held + chunk
        self.held = b""
        out, messages = [], []
        at = 0
        while True:
            start = data.find(self.prefix, at)
            if start < 0:
                keep = _partial_suffix(data, self.prefix, at)
                if self.ready:
                    out.append(data[at:len(data) - keep])
                # Before the snapshot ends, only a possible start of the message ending it is kept.
                self.held = data[len(data) - keep:] if keep else b""
                break
            end = data.find(_ST, start + len(self.prefix))
            if end < 0:
                if len(data) - start > _APC_LIMIT:
                    if self.ready:
                        out.append(data[at:])
                    break
                if self.ready:
                    out.append(data[at:start])
                self.held = data[start:]
                break
            if self.ready:
                out.append(data[at:start])
            try:
                message = json.loads(data[start + len(self.prefix):end])
            except ValueError:
                message = None
            if isinstance(message, dict):
                if not self.ready and message.get("type") == "resize":
                    self.ready = True
                messages.append(message)
            at = end + len(_ST)
        return b"".join(out), messages


def _partial_suffix(data, prefix, start):
    """How many bytes at the end of `data` (from `start` on) could begin `prefix`."""
    for size in range(min(len(prefix) - 1, len(data) - start), 0, -1):
        if prefix.startswith(data[len(data) - size:]):
            return size
    return 0
