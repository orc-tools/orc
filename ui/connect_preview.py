"""Loopback-only preview proxy. The gateway authenticates a host-only preview cookie."""
import contextlib
import dataclasses
import http.client
import json
import re
import select
import socket
import ssl
from http.server import BaseHTTPRequestHandler
from urllib.parse import urlsplit

SUBDOMAIN_LOCALHOST_RE = re.compile(
    r"^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.localhost$"
)
HOP_HEADERS = frozenset({
    "connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
    "te", "trailer", "transfer-encoding", "upgrade", "content-length",
})
PRIVATE_COOKIES = frozenset({"orc_lan", "orc_phone_laptop", "__Host-orc", "__Host-preview"})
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
        # The Connect setting to turn on to fix this ("forwards" or "phone"), if any.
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


def _without_cookies(header: str, names: frozenset[str]) -> str:
    kept = [
        part.strip() for part in header.split(";")
        if part.strip() and part.strip().partition("=")[0].strip() not in names
    ]
    return "; ".join(kept)


def _rewrite_set_cookie(value: str, hostname: str) -> str:


    return DOMAIN_ATTR_RE.sub("", value)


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

    def _send_json(self, status: int, data: dict) -> None:
        body = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def forward(self, entry):
        origin = self.headers.get("Origin")
        site = self.headers.get("Sec-Fetch-Site")
        upgrade = self.headers.get("Upgrade", "").lower() == "websocket"
        navigation = (self.command == "GET" and not upgrade
                      and self.headers.get("Sec-Fetch-Mode") == "navigate"
                      and (site == "none" or (site == "same-site" and entry.orc_origin
                           and (_origin_of(self.headers.get("Referer")) == entry.orc_origin
                                or (getattr(self, "connect_entry", False) and not self.headers.get("Referer"))))))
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

    def _forwarded_headers(self, entry, *, include_upgrade: bool) -> list[tuple[str, str]]:
        target = entry.target
        public_origin = entry.public_origin
        headers: list[tuple[str, str]] = []
        for name, value in self.headers.items():
            lower = name.lower()
            if lower in ("host", "x-orc-lan-origin") or lower.startswith(("cf-", "x-forwarded-")):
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

    def _upgrade_websocket(self, entry, body: bytes) -> None:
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
