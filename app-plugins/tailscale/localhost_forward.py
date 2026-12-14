"""On-demand private Tailscale Serve forwarding for localhost links.

Remote browsers viewing Orc over Tailscale cannot reach `localhost` or
`*.localhost` on the host Mac. When a remote browser opens a local link via
`/tailscale/open?url=...`, ForwardManager binds a thin loopback proxy, exposes
it privately over Tailscale Serve (never Funnel), and enforces the host's
paired device session on every request and WebSocket upgrade.
"""

from __future__ import annotations

import contextlib
import dataclasses
import fcntl
import http.client
import json
import os
from pathlib import Path
import re
import select
import socket
import ssl
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

from . import tailscale_access as access

RESERVED_PUBLIC_PORTS = frozenset({443, 8443, 10000})
FALLBACK_PORT_RANGE = range(14000, 15000)
SUBDOMAIN_LOCALHOST_RE = re.compile(
    r"^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.localhost$"
)
HOP_HEADERS = frozenset({
    "connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
    "te", "trailer", "transfer-encoding", "upgrade", "content-length",
})
PRIVATE_COOKIES = frozenset({"orc_lan", "orc_phone_laptop"})
DOMAIN_ATTR_RE = re.compile(r";\s*domain=([^;]+)", re.IGNORECASE)
_CHUNK_SIZE_RE = re.compile(rb"^[0-9a-fA-F]+$")
_CONTENT_LENGTH_RE = re.compile(r"^[0-9]+$")
_CHUNK_LINE_LIMIT = 65536
BODY_LIMIT = 64 * 1024 * 1024
IDLE_TIMEOUT = 30 * 60
SWEEP_INTERVAL = 15.0
DOWN_THRESHOLD = 2
WS_IDLE_TIMEOUT = 3600.0


class ForwardError(ValueError):
    """User-facing forwarding failure with an HTTP status code."""

    def __init__(self, status: int, message: str, setting: str | None = None):
        super().__init__(message)
        self.status = status
        # The Tailscale setting to turn on to fix this ("forwards" or "phone"), if any.
        self.setting = setting


@dataclasses.dataclass(frozen=True)
class Target:
    scheme: str
    hostname: str
    port: int
    host_header: str
    origin: str
    path: str

    @property
    def key(self) -> tuple[str, str, int]:
        return (self.scheme, self.hostname, self.port)


def is_loopback_hostname(hostname: str) -> bool:
    host = (hostname or "").strip().lower().rstrip(".")
    return host in ("localhost", "127.0.0.1", "::1") or bool(SUBDOMAIN_LOCALHOST_RE.fullmatch(host))


def _format_host_header(scheme: str, hostname: str, port: int) -> str:
    default_port = 80 if scheme == "http" else 443
    bare = f"[{hostname}]" if ":" in hostname else hostname
    return bare if port == default_port else f"{bare}:{port}"


def parse_local_target(raw_url: str, blocked_ports: set[int] | frozenset[int] = ()) -> Target:
    if not isinstance(raw_url, str) or not raw_url.strip():
        raise ForwardError(400, "Missing local address to forward.")
    try:
        parsed = urlsplit(raw_url.strip())
    except ValueError as exc:
        raise ForwardError(400, "Invalid local address.") from exc
    scheme = (parsed.scheme or "").lower()
    if scheme not in ("http", "https"):
        raise ForwardError(400, "Only http and https localhost links can be forwarded.")
    if parsed.username is not None or parsed.password is not None:
        raise ForwardError(400, "Localhost links with credentials cannot be forwarded.")
    hostname = (parsed.hostname or "").strip().lower().rstrip(".")
    if not is_loopback_hostname(hostname):
        raise ForwardError(400, "Only localhost links can be forwarded.")
    try:
        port = parsed.port
    except ValueError as exc:
        raise ForwardError(400, "Invalid port in local address.") from exc
    if port is None:
        port = 80 if scheme == "http" else 443
    if not 1 <= port <= 65535:
        raise ForwardError(400, "Invalid port in local address.")
    if port in blocked_ports:
        raise ForwardError(403, "That port belongs to Orc and cannot be forwarded.")
    host_header = _format_host_header(scheme, hostname, port)
    origin = f"{scheme}://{host_header}"
    path = parsed.path or "/"
    if parsed.query:
        path = f"{path}?{parsed.query}"
    if parsed.fragment:
        path = f"{path}#{parsed.fragment}"
    return Target(
        scheme=scheme,
        hostname=hostname,
        port=port,
        host_header=host_header,
        origin=origin,
        path=path,
    )


def _loopback_addresses(hostname: str, port: int) -> list[tuple[str, int]]:
    if hostname == "127.0.0.1":
        return [("127.0.0.1", port)]
    if hostname == "::1":
        return [("::1", port)]
    return [("127.0.0.1", port), ("::1", port)]


def connect_target(target: Target, timeout: float = 5.0) -> socket.socket:
    last_error: OSError | None = None
    for host, port in _loopback_addresses(target.hostname, target.port):
        try:
            sock = socket.create_connection((host, port), timeout=timeout)
        except OSError as exc:
            last_error = exc
            continue
        if target.scheme != "https":
            return sock
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
        ctx.check_hostname = False
        ctx.verify_mode = ssl.CERT_NONE
        try:
            return ctx.wrap_socket(sock, server_hostname=target.hostname)
        except OSError as exc:
            sock.close()
            last_error = exc
    raise last_error or OSError("Could not connect to local server.")


def is_target_reachable(target: Target, timeout: float = 0.5) -> bool:
    for host, port in _loopback_addresses(target.hostname, target.port):
        try:
            with socket.create_connection((host, port), timeout=timeout):
                return True
        except OSError:
            continue
    return False


def port_is_free(config: dict, port: int) -> bool:
    if not isinstance(config, dict):
        return False
    port_str = str(port)
    tcp = config.get("TCP") or {}
    web = config.get("Web") or {}
    funnel = config.get("AllowFunnel") or {}
    foreground = config.get("Foreground") or {}
    if not all(isinstance(v, dict) for v in (tcp, web, funnel, foreground)):
        return False
    if port_str in tcp:
        return False
    suffix = ":" + port_str
    if any(k.endswith(suffix) for k in web) or any(k.endswith(suffix) and v for k, v in funnel.items()):
        return False
    return all(port_is_free(child, port) for child in foreground.values())


def choose_public_port(config: dict, preferred_port: int, in_use: set[int] | frozenset[int] = ()) -> int:
    taken = set(RESERVED_PUBLIC_PORTS) | set(in_use)
    if 1024 <= preferred_port <= 65535 and preferred_port not in taken and port_is_free(config, preferred_port):
        return preferred_port
    for candidate in FALLBACK_PORT_RANGE:
        if candidate not in taken and port_is_free(config, candidate):
            return candidate
    raise ForwardError(503, "No free Tailscale port is available for forwarding.")


def _without_cookies(header: str, names: frozenset[str]) -> str:
    kept = [
        part.strip() for part in header.split(";")
        if part.strip() and part.strip().partition("=")[0].strip() not in names
    ]
    return "; ".join(kept)


def _rewrite_set_cookie(value: str, hostname: str) -> str:
    stripped_host = hostname.lower().lstrip(".")

    def replace(match: re.Match[str]) -> str:
        domain = match.group(1).strip().strip('"').lower().lstrip(".")
        if domain in ("localhost", "127.0.0.1", "::1", stripped_host):
            return ""
        return match.group(0)

    return DOMAIN_ATTR_RE.sub(replace, value)


def _rewrite_location(value: str, target: Target, public_origin: str) -> str:
    if value.startswith(target.origin):
        suffix = value[len(target.origin):]
        if not suffix or suffix[0] in ("/", "?", "#"):
            return public_origin + suffix
    for host in ("localhost", "127.0.0.1", "[::1]"):
        for candidate in (
            f"{target.scheme}://{host}:{target.port}",
            *( [f"{target.scheme}://{host}"] if (target.scheme == "http" and target.port == 80) or (target.scheme == "https" and target.port == 443) else [] ),
        ):
            if value.startswith(candidate):
                suffix = value[len(candidate):]
                if not suffix or suffix[0] in ("/", "?", "#"):
                    return public_origin + suffix
    return value


_CSP_FRAME_ANCESTORS_RE = re.compile(r"^(\s*)frame-ancestors(?=\s|$).*?(\s*)$", re.IGNORECASE | re.DOTALL)


def _origin_of(url: str | None) -> str:
    """Scheme, host and port of a URL, with no path: the private origin Orc is served from."""
    try:
        parts = urlsplit(url or "")
        host = (parts.hostname or "").lower()
        port = parts.port
    except ValueError:
        return ""
    if not parts.scheme or not host:
        return ""
    bare = f"[{host}]" if ":" in host else host
    return f"{parts.scheme.lower()}://{bare}" + (f":{port}" if port is not None else "")


def _frame_headers(headers: list[tuple[str, str]], orc_origin: str) -> list[tuple[str, str]]:
    """Let Orc's own private origin, and only it, frame a forwarded app.

    Orc's QA window frames the app under test on a remote device, and most
    apps (Rails by default) send `X-Frame-Options: SAMEORIGIN`. The forwarded
    app is a different origin (its own port), so that would blank the frame.
    Framing is opened to Orc's private origin only: `X-Frame-Options` is
    dropped, and any CSP `frame-ancestors` becomes `'self' <orc origin>`. A
    policy without `frame-ancestors` already allows framing, so it stays as
    it is; an app that sent `X-Frame-Options` but no `frame-ancestors` keeps
    its limit through an added `frame-ancestors` policy.
    """
    allowed = "'self' " + orc_origin if orc_origin else "'self'"
    directive = "frame-ancestors " + allowed
    result: list[tuple[str, str]] = []
    had_xfo = False
    had_frame_ancestors = False
    for name, value in headers:
        lower = name.lower()
        if lower == "x-frame-options":
            had_xfo = True
            continue
        if lower == "content-security-policy":
            # ';' ends a directive and ',' ends a policy: keep both, and every other byte.
            pieces = re.split(r"([;,])", value)
            for index in range(0, len(pieces), 2):
                match = _CSP_FRAME_ANCESTORS_RE.match(pieces[index])
                if match:
                    had_frame_ancestors = True
                    pieces[index] = match.group(1) + directive + match.group(2)
            value = "".join(pieces)
        result.append((name, value))
    if had_xfo and not had_frame_ancestors:
        result.append(("Content-Security-Policy", directive))
    return result


def _send_all(sock: socket.socket, data: bytes) -> None:
    view = memoryview(data)
    while view:
        try:
            sent = sock.send(view)
        except (ssl.SSLWantWriteError, ssl.SSLWantReadError, BlockingIOError):
            select.select([], [sock], [], 5.0)
            continue
        if sent <= 0:
            raise OSError("Socket closed")
        view = view[sent:]


def _pipe_sockets(a: socket.socket, b: socket.socket, on_activity=None, idle: float = WS_IDLE_TIMEOUT) -> None:
    """Relay bidirectional WebSocket bytes; single thread handles SSL sockets safely."""
    sockets = (a, b)
    for sock in sockets:
        sock.setblocking(False)
    try:
        while True:
            ready = [s for s in sockets if isinstance(s, ssl.SSLSocket) and s.pending()]
            if not ready:
                ready, _, _ = select.select(sockets, [], [], idle)
                if not ready:
                    return
            for sock in ready:
                try:
                    data = sock.recv(65536)
                except (ssl.SSLWantReadError, ssl.SSLWantWriteError, BlockingIOError):
                    continue
                if not data:
                    return
                if on_activity is not None:
                    on_activity()
                _send_all(b if sock is a else a, data)
    except OSError:
        return
    finally:
        for sock in sockets:
            with contextlib.suppress(OSError):
                sock.close()


class _PreboundHTTPConnection(http.client.HTTPConnection):
    """HTTPConnection using an already-connected (plain or TLS) loopback socket."""

    def __init__(self, sock: socket.socket, host: str, port: int, timeout: float = 30.0):
        super().__init__(host, port, timeout=timeout)
        sock.settimeout(timeout)
        self.sock = sock

    def connect(self) -> None:
        return


def _read_chunked_body(rfile, limit: int = BODY_LIMIT) -> bytes:
    """Decode an HTTP/1.1 chunked request body up to `limit` bytes."""
    chunks: list[bytes] = []
    total = 0
    while True:
        line = rfile.readline(_CHUNK_LINE_LIMIT + 1)
        if not line or len(line) > _CHUNK_LINE_LIMIT or not line.endswith(b"\n"):
            raise ForwardError(400, "Malformed chunked request.")
        size_token = line.rstrip(b"\r\n").split(b";", 1)[0].strip()
        if not size_token or not _CHUNK_SIZE_RE.fullmatch(size_token):
            raise ForwardError(400, "Malformed chunked request.")
        size = int(size_token, 16)
        if size == 0:
            trailer_bytes = 0
            while True:
                trailer = rfile.readline(_CHUNK_LINE_LIMIT + 1)
                if not trailer or len(trailer) > _CHUNK_LINE_LIMIT or not trailer.endswith(b"\n"):
                    raise ForwardError(400, "Malformed chunked request.")
                trailer_bytes += len(trailer)
                if trailer_bytes > _CHUNK_LINE_LIMIT:
                    raise ForwardError(400, "Malformed chunked request.")
                if trailer in (b"\r\n", b"\n"):
                    break
            return b"".join(chunks)
        if total + size > limit:
            raise ForwardError(413, "Request too large.")
        data = rfile.read(size)
        if len(data) != size:
            raise ForwardError(400, "Incomplete chunked request.")
        crlf = rfile.read(2)
        if crlf != b"\r\n":
            raise ForwardError(400, "Malformed chunked request.")
        chunks.append(data)
        total += size


def _read_request_body(headers, rfile, limit: int = BODY_LIMIT) -> bytes:
    """Read a request body framed by Transfer-Encoding or Content-Length."""
    te_values = [
        token.strip().lower()
        for raw in (headers.get_all("Transfer-Encoding") or ())
        for token in raw.split(",")
        if token.strip()
    ]
    cl_values = headers.get_all("Content-Length") or ()
    if te_values and cl_values:
        raise ForwardError(400, "Conflicting Content-Length and Transfer-Encoding.")
    if te_values:
        if te_values != ["chunked"]:
            raise ForwardError(400, "Unsupported Transfer-Encoding.")
        return _read_chunked_body(rfile, limit)
    if cl_values:
        cleaned = [value.strip() for value in cl_values]
        if not all(_CONTENT_LENGTH_RE.fullmatch(value) for value in cleaned):
            raise ForwardError(400, "Invalid Content-Length.")
        unique = {int(value) for value in cleaned}
        if len(unique) != 1:
            raise ForwardError(400, "Conflicting Content-Length.")
        length = unique.pop()
        if length > limit:
            raise ForwardError(413, "Request too large.")
        if length == 0:
            return b""
        body = rfile.read(length)
        if len(body) != length:
            raise ForwardError(400, "Incomplete request body.")
        return body
    return b""


class _ProxyHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *args) -> None:
        pass

    def _client_ip(self) -> str:
        peer = (getattr(self, "client_address", None) or ("",))[0]
        if peer == "127.0.0.1":
            forwarded = (self.headers.get("X-Forwarded-For") or "").split(",")[-1].strip()
            return forwarded or peer
        return peer

    def _tailscale_login(self) -> str | None:
        return (self.headers.get("Tailscale-User-Login") or "").strip()[:200] or None

    def _send_json(self, status: int, data: dict) -> None:
        body = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _handle(self) -> None:
        entry = self.server.entry
        expected_host = f"{entry.host}:{entry.public_port}"
        if self.headers.get("Tailscale-Funnel-Request") is not None:
            return self._send_json(403, {"error": "Use the private Tailscale address."})
        if (self.headers.get("Host") or "").lower() != expected_host:
            return self._send_json(403, {"error": "Use the private Tailscale address."})
        device = self.server.authenticate_device(self.headers, self._client_ip(), self._tailscale_login())
        if not device:
            dest = self.headers.get("Sec-Fetch-Dest")
            accept = (self.headers.get("Accept") or "").lower()
            if self.command == "GET" and (dest == "document" or "text/html" in accept):
                self.send_response(303)
                self.send_header("Location", f"https://{entry.host}:8443/pair")
                self.send_header("Cache-Control", "no-store")
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            return self._send_json(401, {"error": "Pair this browser with Orc first."})

        # Paired cookies span ports. Only Orc can navigate into a different
        # port (including the QA iframe). Upgrades always need the app origin.
        origin = self.headers.get("Origin")
        site = self.headers.get("Sec-Fetch-Site")
        upgrade = self.headers.get("Upgrade", "").lower() == "websocket"
        navigation = (self.command == "GET" and not upgrade
                      and self.headers.get("Sec-Fetch-Mode") == "navigate"
                      and (site == "none" or (site == "same-site" and entry.orc_origin
                           and _origin_of(self.headers.get("Referer")) == entry.orc_origin)))
        if (origin not in (None, entry.public_origin)
                or (site not in (None, "same-origin") and not navigation)
                or ((upgrade or self.command not in ("GET", "HEAD")) and not origin)):
            self.close_connection = True
            return self._send_json(403, {"error": "Open this app from Orc."})

        entry.touch()
        target = entry.target
        public_origin = entry.public_origin

        try:
            body = _read_request_body(self.headers, self.rfile, BODY_LIMIT)
        except ForwardError as exc:
            self.close_connection = True
            return self._send_json(exc.status, {"error": str(exc)})

        if upgrade:
            return self._upgrade_websocket(entry, body)

        forwarded_headers = self._forwarded_headers(entry, include_upgrade=False)
        try:
            upstream_sock = connect_target(target, timeout=10.0)
        except OSError as exc:
            return self._send_json(502, {"error": f"Could not reach {target.host_header}: {exc}"})

        conn = _PreboundHTTPConnection(upstream_sock, target.hostname, target.port, timeout=60.0)
        try:
            conn.putrequest(self.command, self.path, skip_host=True, skip_accept_encoding=True)
            for name, value in forwarded_headers:
                conn.putheader(name, value)
            if body or self.command in ("POST", "PUT", "PATCH"):
                conn.putheader("Content-Length", str(len(body)))
            conn.endheaders(body or None)
            response = conn.getresponse()
        except (OSError, http.client.HTTPException) as exc:
            conn.close()
            return self._send_json(502, {"error": f"Local app stopped answering: {exc}"})

        try:
            self.send_response(response.status, response.reason)
            upstream_content_length = None
            upstream_headers: list[tuple[str, str]] = []
            for name, value in response.getheaders():
                lower = name.lower()
                if lower == "content-length":
                    if upstream_content_length is None:
                        upstream_content_length = value
                    continue
                if lower in HOP_HEADERS:
                    continue
                if lower == "location":
                    value = _rewrite_location(value, target, public_origin)
                elif lower == "set-cookie":
                    value = _rewrite_set_cookie(value, target.hostname)
                upstream_headers.append((name, value))
            for name, value in _frame_headers(upstream_headers, entry.orc_origin):
                self.send_header(name, value)
            no_body = self.command == "HEAD" or response.status in (204, 304) or 100 <= response.status < 200
            if no_body:
                allow_cl = (
                    response.status != 204
                    and not (100 <= response.status < 200)
                    and (self.command == "HEAD" or response.status == 304)
                )
                if allow_cl and upstream_content_length is not None:
                    self.send_header("Content-Length", upstream_content_length)
                self.end_headers()
            elif response.length is not None:
                self.send_header("Content-Length", str(response.length))
                self.end_headers()
                while True:
                    chunk = response.read1(65536)
                    if not chunk:
                        if response.length:
                            self.close_connection = True
                        break
                    self.wfile.write(chunk)
            else:
                self.send_header("Transfer-Encoding", "chunked")
                self.end_headers()
                while True:
                    chunk = response.read1(65536)
                    if not chunk:
                        break
                    self.wfile.write(b"%x\r\n%s\r\n" % (len(chunk), chunk))
                    self.wfile.flush()
                self.wfile.write(b"0\r\n\r\n")
                self.wfile.flush()
        except (OSError, http.client.HTTPException):
            self.close_connection = True
        finally:
            response.close()
            conn.close()

    def _forwarded_headers(self, entry: "_ForwardEntry", *, include_upgrade: bool) -> list[tuple[str, str]]:
        target = entry.target
        public_origin = entry.public_origin
        headers: list[tuple[str, str]] = []
        for name, value in self.headers.items():
            lower = name.lower()
            if lower in ("host", "x-orc-lan-origin") or lower.startswith(("tailscale-", "x-forwarded-")):
                continue
            if include_upgrade:
                if lower in HOP_HEADERS and lower not in ("connection", "upgrade"):
                    continue
            elif lower in HOP_HEADERS:
                continue
            if lower == "cookie":
                value = _without_cookies(value, PRIVATE_COOKIES)
                if not value:
                    continue
            if lower == "origin" and value == public_origin:
                value = target.origin
            elif lower == "referer" and (value == public_origin or value.startswith(public_origin + "/")):
                value = target.origin + value[len(public_origin):]
            headers.append((name, value))
        headers.append(("Host", target.host_header))
        return headers

    def _upgrade_websocket(self, entry: "_ForwardEntry", body: bytes) -> None:
        target = entry.target
        try:
            upstream = connect_target(target, timeout=10.0)
        except OSError as exc:
            return self._send_json(502, {"error": f"Could not reach {target.host_header}: {exc}"})
        lines = [f"{self.command} {self.path} HTTP/1.1"]
        for name, value in self._forwarded_headers(entry, include_upgrade=True):
            lines.append(f"{name}: {value}")
        head = ("\r\n".join(lines) + "\r\n\r\n").encode("latin-1")
        try:
            _send_all(upstream, head + body)
        except OSError as exc:
            with contextlib.suppress(OSError):
                upstream.close()
            return self._send_json(502, {"error": f"Could not reach {target.host_header}: {exc}"})
        self.wfile.flush()
        self.close_connection = True
        _pipe_sockets(self.connection, upstream, on_activity=entry.touch)

    do_GET = do_POST = do_PUT = do_PATCH = do_DELETE = do_HEAD = do_OPTIONS = _handle


class _ForwardProxyServer(ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True


@dataclasses.dataclass
class _ForwardEntry:
    target: Target
    host: str
    public_port: int
    backend_port: int
    server: _ForwardProxyServer
    last_used: float
    down_checks: int = 0
    # Orc's own private origin (scheme, host, port), which may frame the app.
    orc_origin: str = ""

    @property
    def public_origin(self) -> str:
        return f"https://{self.host}:{self.public_port}"

    def touch(self) -> None:
        self.last_used = time.monotonic()
        self.down_checks = 0


class ForwardManager:
    """Manages on-demand Tailscale Serve routes and loopback proxies for localhost links."""

    def __init__(self, config_dir, blocked_ports, authenticate_device):
        self.path = Path(config_dir) / "tailscale-forwards.json"
        self._blocked_ports = blocked_ports
        self._authenticate_device = authenticate_device
        self._lock = threading.RLock()
        self._entries: dict[tuple[str, str, int], _ForwardEntry] = {}
        self._last_sweep = 0.0

    @contextlib.contextmanager
    def _editing(self):
        with self._lock:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            with self.path.with_suffix(".lock").open("a") as lock:
                fcntl.flock(lock, fcntl.LOCK_EX)
                yield

    def _read_state(self) -> dict:
        try:
            raw = json.loads(self.path.read_text())
        except (FileNotFoundError, OSError, ValueError):
            return {"enabled": True, "routes": {}}
        if not isinstance(raw, dict):
            return {"enabled": True, "routes": {}}
        enabled = raw.get("enabled")
        routes = raw.get("routes")
        return {
            "enabled": enabled if isinstance(enabled, bool) else True,
            "routes": routes if isinstance(routes, dict) else {},
        }

    def _save_state(self, state: dict) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        fd, temporary = tempfile.mkstemp(dir=self.path.parent, prefix=".tailscale-forwards-")
        try:
            with os.fdopen(fd, "w") as stream:
                os.fchmod(stream.fileno(), 0o600)
                json.dump(state, stream)
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(temporary, self.path)
        finally:
            if os.path.exists(temporary):
                os.unlink(temporary)

    def _record_route(self, public_port: int, host: str, backend_port: int) -> None:
        with self._editing():
            state = self._read_state()
            state["routes"][str(public_port)] = {"host": host, "backend": backend_port}
            self._save_state(state)

    def _forget_route(self, public_port: int) -> None:
        with self._editing():
            state = self._read_state()
            if state["routes"].pop(str(public_port), None) is not None:
                self._save_state(state)

    def is_enabled(self) -> bool:
        with self._lock:
            return self._read_state()["enabled"]

    def set_enabled(self, enabled: bool) -> None:
        if type(enabled) is not bool:
            raise ForwardError(400, "Choose whether localhost forwarding is on or off.")
        with self._editing():
            state = self._read_state()
            state["enabled"] = enabled
            self._save_state(state)
        if not enabled:
            self.stop_all()

    def proxy_ports(self) -> set[int]:
        with self._lock:
            return {entry.backend_port for entry in self._entries.values()}

    def status(self) -> dict:
        with self._lock:
            enabled = self._read_state()["enabled"]
            active = sorted(
                (
                    {
                        "port": entry.target.port,
                        "publicPort": entry.public_port,
                        "target": entry.target.host_header,
                        "url": entry.public_origin + "/",
                    }
                    for entry in self._entries.values()
                ),
                key=lambda item: (item["publicPort"], item["port"]),
            )
            return {"enabled": enabled, "active": active}

    def open_url(self, raw_url: str, phone_url: str | None) -> str:
        if not phone_url:
            raise ForwardError(409, "Turn on Phone access in Tailscale settings first.", setting="phone")
        host = (urlsplit(phone_url).hostname or "").strip().lower()
        if not host:
            raise ForwardError(409, "Phone access is not ready yet.", setting="phone")
        if not self.is_enabled():
            raise ForwardError(403, "Localhost forwarding is turned off in Tailscale settings.", setting="forwards")

        blocked = set(self._blocked_ports() or ()) | self.proxy_ports()
        target = parse_local_target(raw_url, blocked)

        with self._lock:
            existing = self._entries.get(target.key)
            if existing is not None and existing.host == host:
                if is_target_reachable(target):
                    existing.touch()
                    return existing.public_origin + target.path
                self._remove_entry_locked(target.key)

        if not is_target_reachable(target):
            raise ForwardError(404, f"Nothing is listening on {target.host_header} on this Mac.")

        with self._lock:
            # Re-check under lock after probe; also double-check enabled state.
            if not self.is_enabled():
                raise ForwardError(403, "Localhost forwarding is turned off in Tailscale settings.", setting="forwards")
            existing = self._entries.get(target.key)
            if existing is not None and existing.host == host:
                existing.touch()
                return existing.public_origin + target.path

            if existing is not None:
                self._remove_entry_locked(target.key)
            config = access.command_json("serve", "status", "--json")
            in_use = {entry.public_port for entry in self._entries.values()}
            public_port = choose_public_port(config, target.port, in_use)

            server = _ForwardProxyServer(("127.0.0.1", 0), _ProxyHandler)
            backend_port = server.server_address[1]
            entry = _ForwardEntry(
                target=target,
                host=host,
                public_port=public_port,
                backend_port=backend_port,
                server=server,
                last_used=time.monotonic(),
                orc_origin=_origin_of(phone_url),
            )
            server.entry = entry
            server.authenticate_device = self._authenticate_device
            threading.Thread(target=server.serve_forever, daemon=True).start()

            spec = {"port": public_port, "backend": backend_port}
            self._record_route(public_port, host, backend_port)
            try:
                access.command(
                    "serve", "--bg", "--yes",
                    "--https=%d" % public_port,
                    "http://127.0.0.1:%d" % backend_port,
                )
                if access.route_state(access.command_json("serve", "status", "--json"), host, spec) != "private":
                    raise ForwardError(409, "Tailscale did not confirm the forwarded localhost route.")
            except Exception:
                self._stop_server_quietly(server)
                self._drop_owned_route(host, public_port, backend_port)
                self._forget_route(public_port)
                raise

            self._entries[target.key] = entry
            return entry.public_origin + target.path

    @staticmethod
    def _stop_server_quietly(server: _ForwardProxyServer) -> None:
        with contextlib.suppress(OSError):
            server.shutdown()
        with contextlib.suppress(OSError):
            server.server_close()

    @staticmethod
    def _drop_owned_route(host: str, public_port: int, backend_port: int) -> None:
        spec = {"port": public_port, "backend": backend_port}
        with contextlib.suppress(access.AccessError, OSError):
            config = access.command_json("serve", "status", "--json")
            if access.route_state(config, host, spec) == "private":
                access.remove_route(host, spec, "private")

    def _remove_entry_locked(self, key: tuple[str, str, int]) -> None:
        entry = self._entries.pop(key, None)
        if entry is None:
            return
        self._stop_server_quietly(entry.server)
        self._drop_owned_route(entry.host, entry.public_port, entry.backend_port)
        self._forget_route(entry.public_port)

    def stop_all(self) -> None:
        with self._lock:
            for key in list(self._entries):
                self._remove_entry_locked(key)

    def cleanup_stale(self) -> None:
        """Remove any Orc-owned localhost forward routes left over from a previous run."""
        with self._editing():
            state = self._read_state()
            routes = state.get("routes") or {}
            if not routes:
                return
            remaining = {}
            for port_str, info in routes.items():
                if not isinstance(info, dict):
                    continue
                host = info.get("host")
                backend = info.get("backend")
                try:
                    public_port = int(port_str)
                    backend_port = int(backend)
                except (TypeError, ValueError):
                    continue
                if not isinstance(host, str) or not host:
                    continue
                spec = {"port": public_port, "backend": backend_port}
                try:
                    config = access.command_json("serve", "status", "--json")
                    if access.route_state(config, host, spec) == "private":
                        access.remove_route(host, spec, "private")
                except (access.AccessError, OSError):
                    remaining[port_str] = info
            state["routes"] = remaining
            self._save_state(state)

    def sweep(self, immediate: bool = False, now: float | None = None) -> None:
        with self._lock:
            if not self._entries:
                return
            current = time.monotonic() if now is None else now
            if not immediate and current - self._last_sweep < SWEEP_INTERVAL:
                return
            self._last_sweep = current
            snapshot = list(self._entries.items())

        to_remove: list[tuple[str, str, int]] = []
        for key, entry in snapshot:
            if current - entry.last_used >= IDLE_TIMEOUT:
                to_remove.append(key)
                continue
            if is_target_reachable(entry.target):
                entry.down_checks = 0
            else:
                entry.down_checks += 1
                if entry.down_checks >= (1 if immediate else DOWN_THRESHOLD):
                    to_remove.append(key)

        if to_remove:
            with self._lock:
                for key in to_remove:
                    entry = self._entries.get(key)
                    if entry is None:
                        continue
                    if current - entry.last_used >= IDLE_TIMEOUT or entry.down_checks >= (1 if immediate else DOWN_THRESHOLD):
                        self._remove_entry_locked(key)

    def close(self) -> None:
        with contextlib.suppress(Exception):
            self.stop_all()
