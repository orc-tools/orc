"""Hears from a pull request relay the moment GitHub tells it a PR changed.

An enabled plugin names the relay (``pullRequestRelay`` in its manifest):
a WebSocket endpoint that a GitHub webhook feeds. Orc connects with the
person's own ``gh`` token, which the relay checks, and the relay sends only
nudges, ``{"type": "pr", "repo": "owner/name", "number": 123}``. A nudge
carries no PR content: Orc reads the PR with ``gh`` as it always has, so a
fake nudge costs one read and nothing more. Polling stays on underneath, so a
relay that is down or refuses this person only makes Orc slower.

The protocol, which a relay keeps to:

- The upgrade request carries ``Authorization: Bearer <token>``. HTTP 401 or
  403 refuses the person; Orc waits ``REFUSED_WAIT`` before trying again.
- Orc sends the text frame ``ping`` every ``PING_SECONDS`` and expects
  ``pong``; ``SILENT_SECONDS`` without any frame drops the connection.
- Close code 4401 or 4403 refuses the person as 401 and 403 do. Any other
  close, or a dropped connection, reconnects after a growing wait.
"""
from __future__ import annotations

import base64
import hashlib
import json
import os
import re
import select
import socket
import ssl
import struct
import sys
import threading
import time
from typing import Any, Callable
from urllib.parse import urlsplit

PING_SECONDS = 30
SILENT_SECONDS = 90
CONNECT_TIMEOUT = 15
BACKOFF = (2, 5, 15, 30, 60, 120, 300)
# A refused person's membership changes rarely; the relay rechecks hourly too.
REFUSED_WAIT = 3600
REFUSED_CLOSE_CODES = (4401, 4403)
# A nudge is one short JSON object; anything bigger is not from a relay.
FRAME_MAX = 4096
REPO_RE = re.compile(r"[A-Za-z0-9-]+/[A-Za-z0-9_.-]+\Z")
GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"


class RelayError(Exception):
    pass


class Refused(RelayError):
    """The relay will not take this person: no token, not a member."""


def parse_nudge(text: str) -> tuple[str, int] | None:
    """``(repo, number)`` from one relay message, or None when it is not a
    well-formed nudge. The repo comes back lower case, as Orc keys PRs."""
    try:
        message = json.loads(text)
    except ValueError:
        return None
    if not isinstance(message, dict) or message.get("type") != "pr":
        return None
    repo, number = message.get("repo"), message.get("number")
    if not isinstance(repo, str) or not REPO_RE.fullmatch(repo):
        return None
    if isinstance(number, bool) or not isinstance(number, int) or not 0 < number < 10 ** 9:
        return None
    return repo.lower(), number


class WebSocket:
    """A bearer-authenticated client. Reads go through its own buffer, since
    a socket file refuses every read after one times out."""

    def __init__(self, url: str, token: str, timeout: float = CONNECT_TIMEOUT, *, user_agent="orc-pr-relay"):
        parts = urlsplit(url)
        secure = parts.scheme == "wss"
        host = parts.hostname or ""
        port = parts.port or (443 if secure else 80)
        self._buffer = b""
        self._partial = bytearray()
        self._opcode = None
        raw = socket.create_connection((host, port), timeout=timeout)
        try:
            self.sock = ssl.create_default_context().wrap_socket(raw, server_hostname=host) if secure else raw
            key = base64.b64encode(os.urandom(16)).decode()
            host_header = host if parts.port is None else "%s:%d" % (host, port)
            self.sock.sendall((
                "GET %s HTTP/1.1\r\nHost: %s\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                "Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: %s\r\n"
                "Authorization: Bearer %s\r\nUser-Agent: %s\r\n\r\n"
                % (parts.path or "/", host_header, key, token, user_agent)).encode())
            status = self._line()
            headers = {}
            for _ in range(64):
                line = self._line()
                if not line:
                    break
                name, _, value = line.partition(":")
                headers[name.strip().lower()] = value.strip()
            code = status.split(" ")[1] if " " in status else ""
            if code in ("401", "403"):
                raise Refused("the relay refused this GitHub account (HTTP %s)" % code)
            expected = base64.b64encode(hashlib.sha1((key + GUID).encode()).digest()).decode()
            if code != "101" or headers.get("sec-websocket-accept") != expected:
                raise RelayError("the relay did not open a WebSocket (%s)" % (status or "no answer"))
        except BaseException:
            raw.close()
            raise

    def _fill(self) -> None:
        chunk = self.sock.recv(16384)
        if not chunk:
            raise RelayError("the relay closed the connection")
        self._buffer += chunk

    def _line(self) -> str:
        while b"\n" not in self._buffer:
            if len(self._buffer) > 8192:
                raise RelayError("the relay sent an unreadable answer")
            self._fill()
        line, _, self._buffer = self._buffer.partition(b"\n")
        return line.rstrip(b"\r").decode("latin-1")

    def _read(self, size: int) -> bytes:
        while len(self._buffer) < size:
            self._fill()
        data, self._buffer = self._buffer[:size], self._buffer[size:]
        return data

    def send(self, opcode: int, payload: bytes) -> None:
        head = bytes([0x80 | opcode])
        size = len(payload)
        if size < 126:
            head += bytes([0x80 | size])
        elif size < 65536:
            head += b"\xfe" + struct.pack("!H", size)
        else:
            head += b"\xff" + struct.pack("!Q", size)
        mask = os.urandom(4)
        self.sock.sendall(head + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(payload)))

    def readable(self, timeout: float) -> bool:
        """Whether a frame has begun arriving within ``timeout`` seconds."""
        if self._buffer or (isinstance(self.sock, ssl.SSLSocket) and self.sock.pending()):
            return True
        return bool(select.select([self.sock], [], [], timeout)[0])

    def receive(self, *, limit: int = FRAME_MAX) -> tuple[int, bytes]:
        """One frame. Accumulate fragmented data messages across control frames."""
        head = self._read(2)
        size, opcode = head[1] & 127, head[0] & 15
        if size == 126:
            size = struct.unpack("!H", self._read(2))[0]
        elif size == 127:
            size = struct.unpack("!Q", self._read(8))[0]
        final = head[0] & 0x80
        if head[1] & 128 or head[0] & 0x70:
            raise RelayError("the relay sent a frame Orc does not read")
        if opcode in (8, 9, 10) and final and size <= 125:
            return opcode, self._read(size)
        if (opcode not in (0, 1, 2) or (opcode == 0) != (self._opcode is not None)
                or size + len(self._partial) > limit):
            raise RelayError("the relay sent an invalid or oversized message")
        if final and opcode:
            return opcode, self._read(size)
        self._opcode = opcode or self._opcode
        self._partial.extend(self._read(size))
        if not final:
            return 0, b""
        opcode, self._opcode = self._opcode, None
        data, self._partial = bytes(self._partial), bytearray()
        return opcode, data

    def close(self) -> None:
        try:
            self.send(8, struct.pack("!H", 1000))
        except OSError:
            pass
        try:
            self.sock.close()
        except OSError:
            pass


class Listener:
    """Keeps one connection to the relay at ``url`` on a daemon thread and
    calls ``on_nudge(repo, number)`` for each nudge. ``token()`` returns the
    person's GitHub token, or None while gh is signed out."""

    def __init__(self, url: str, token: Callable[[], str | None],
                 on_nudge: Callable[[str, int], Any], log: Callable[[str], Any] = lambda _m: None,
                 clock: Callable[[], float] = time.monotonic, parse=parse_nudge):
        self._parse = parse
        self.url = url
        self._token = token
        self._on_nudge = on_nudge
        self._log = log
        self._clock = clock
        self._stop = threading.Event()
        self._lock = threading.Lock()
        self._socket: WebSocket | None = None
        self._thread: threading.Thread | None = None
        self.state = "connecting"
        self.detail = ""
        self.nudges = 0

    def start(self) -> "Listener":
        self._thread = threading.Thread(target=self._run, name="orc-pr-relay", daemon=True)
        self._thread.start()
        return self

    def stop(self) -> None:
        self._stop.set()
        with self._lock:
            sock = self._socket
        if sock is not None:
            sock.close()

    def alive(self) -> bool:
        return self._thread is not None and self._thread.is_alive()

    def status(self) -> dict[str, Any]:
        return {"url": self.url, "state": self.state, "detail": self.detail, "nudges": self.nudges}

    def _set(self, state: str, detail: str = "") -> None:
        if (state, detail) != (self.state, self.detail):
            self._log("pr-relay: %s%s" % (state, ": " + detail if detail else ""))
        self.state, self.detail = state, detail

    def _run(self) -> None:
        attempt = 0
        while not self._stop.is_set():
            wait = BACKOFF[min(attempt, len(BACKOFF) - 1)]
            try:
                token = self._token()
                if not token:
                    # Signing gh in again should not wait out a refusal's hour.
                    self._set("signed-out", "gh is signed out")
                    attempt += 1
                    self._stop.wait(BACKOFF[-1])
                    continue
                self._set("connecting")
                sock = WebSocket(self.url, token)
                with self._lock:
                    if self._stop.is_set():
                        sock.close()
                        return
                    self._socket = sock
                self._set("connected")
                attempt = 0
                self._listen(sock)
            except Refused as error:
                self._set("refused", str(error))
                wait = REFUSED_WAIT
            except (OSError, RelayError, ValueError) as error:
                self._set("retrying", str(error) or type(error).__name__)
            finally:
                with self._lock:
                    sock, self._socket = self._socket, None
                if sock is not None:
                    sock.close()
            attempt += 1
            self._stop.wait(wait)
        self._set("stopped")

    def _listen(self, sock: WebSocket) -> None:
        heard = sent = self._clock()
        while not self._stop.is_set():
            now = self._clock()
            if now - heard > SILENT_SECONDS:
                raise RelayError("the relay went quiet")
            if now - sent >= PING_SECONDS:
                sock.send(1, b"ping")
                sent = now
            if not sock.readable(max(0.05, min(sent + PING_SECONDS, heard + SILENT_SECONDS) - now)):
                continue
            opcode, payload = sock.receive()
            heard = self._clock()
            if opcode == 8:
                code = struct.unpack("!H", payload[:2])[0] if len(payload) >= 2 else 1005
                if code in REFUSED_CLOSE_CODES:
                    raise Refused("the relay closed with %d" % code)
                raise RelayError("the relay closed with %d" % code)
            if opcode == 9:
                sock.send(10, payload)
            elif opcode == 1:
                nudge = self._parse(payload.decode("utf-8", "replace"))
                if nudge:
                    self.nudges += 1
                    try:
                        self._on_nudge(*nudge)
                    except Exception as error:  # a handler fault must not drop the connection
                        self._log("pr-relay: nudge for %s#%d failed: %s" % (*nudge, error))


class Batch:
    """Gathers nudges for ``settle`` seconds and hands them on together.
    GitHub sends several events for one act (a review, its comments, the
    PR's own update), and one read covers them all."""

    def __init__(self, handle: Callable[[set[str]], Any], settle: float = 1.5,
                 start: Callable[[Callable[[], None]], Any] | None = None):
        self._handle = handle
        self._settle = settle
        self._start = start or (lambda work: threading.Thread(target=work, name="orc-pr-nudges",
                                                              daemon=True).start())
        self._lock = threading.Lock()
        self._keys: set[str] = set()
        self._waiting = False

    def add(self, key: str) -> None:
        with self._lock:
            self._keys.add(key)
            if self._waiting:
                return
            self._waiting = True
        self._start(self._drain)

    def _drain(self) -> None:
        time.sleep(self._settle)
        with self._lock:
            keys, self._keys = self._keys, set()
            self._waiting = False
        if keys:
            try:
                self._handle(keys)
            except Exception as error:  # polling still catches what this read missed
                print("pr-relay: reading %s failed: %s" % (", ".join(sorted(keys)), error), file=sys.stderr)
