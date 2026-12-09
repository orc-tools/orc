"""Pure-Python PostgreSQL client for Orc's Postgres plugin.

Speaks the v3 frontend/backend protocol over TCP or a Unix socket with only the
standard library: SSL negotiation, trust, cleartext, MD5 and SCRAM-SHA-256
authentication, and the simple query protocol with text-format results.
"""
import base64
import codecs
import hashlib
import hmac
import re
import secrets
import socket
import ssl
import struct
import threading
from dataclasses import dataclass, field
from typing import Dict, List, Optional
from urllib.parse import parse_qsl, quote, unquote, urlencode, urlsplit

PROTOCOL_VERSION = 196608
SSL_REQUEST_CODE = 80877103
CANCEL_REQUEST_CODE = 80877102
SSL_MODES = ("disable", "allow", "prefer", "require", "verify-ca", "verify-full")
MAX_NOTICES = 50

ERROR_FIELDS = {
    "S": "severity", "V": "severity_nonlocalized", "C": "code", "M": "message",
    "D": "detail", "H": "hint", "P": "position", "p": "internal_position",
    "q": "internal_query", "W": "where", "s": "schema", "t": "table",
    "c": "column", "d": "data_type", "n": "constraint", "F": "file",
    "L": "line", "R": "routine",
}

AUTH_METHOD_NAMES = {
    2: "Kerberos V5", 6: "SCM credentials", 7: "GSSAPI", 8: "GSSAPI",
    9: "SSPI",
}

_BASE_TYPES = {
    16: "bool", 17: "bytea", 18: "char", 19: "name", 20: "bigint",
    21: "smallint", 23: "integer", 25: "text", 26: "oid", 114: "json",
    142: "xml", 700: "real", 701: "double precision", 790: "money",
    1042: "character", 1043: "character varying", 1082: "date", 1083: "time",
    1114: "timestamp", 1184: "timestamptz", 1186: "interval", 1266: "timetz",
    1560: "bit", 1562: "varbit", 1700: "numeric", 2950: "uuid",
    3802: "jsonb", 869: "inet", 650: "cidr", 829: "macaddr",
}
_ARRAY_TYPES = {
    1000: 16, 1001: 17, 1005: 21, 1007: 23, 1009: 25, 1014: 1042,
    1015: 1043, 1016: 20, 1021: 700, 1022: 701, 1115: 1114, 1182: 1082,
    1185: 1184, 1231: 1700, 199: 114, 2951: 2950, 3807: 3802,
}
TYPE_NAMES: Dict[int, str] = dict(_BASE_TYPES)
TYPE_NAMES.update({oid: _BASE_TYPES[base] + "[]" for oid, base in _ARRAY_TYPES.items()})

_ENCODINGS = {"UTF8": "utf-8", "SQL_ASCII": "utf-8", "LATIN1": "latin-1",
              "WIN1252": "cp1252", "EUC_JP": "euc_jp", "SJIS": "shift_jis"}


class PgError(Exception):
    """An error the server reported, or a failure talking to it."""

    def __init__(self, message: str = "", fields: Optional[Dict[str, str]] = None):
        self.fields = dict(fields or {})
        if message and not self.fields.get("message"):
            self.fields["message"] = message
        super().__init__(self.message)

    def __str__(self):
        return self.message

    @property
    def message(self) -> str:
        return self.fields.get("message", "")

    @property
    def code(self) -> Optional[str]:
        return self.fields.get("code")

    @property
    def detail(self) -> Optional[str]:
        return self.fields.get("detail")

    @property
    def hint(self) -> Optional[str]:
        return self.fields.get("hint")

    @property
    def position(self) -> Optional[int]:
        try:
            return int(self.fields["position"])
        except (KeyError, ValueError):
            return None


class PgConnectError(PgError):
    """Could not connect to or authenticate with the server."""

    def __init__(self, message: str = "", fields: Optional[Dict[str, str]] = None,
                 needs_password: bool = False):
        super().__init__(message, fields)
        self.needs_password = needs_password


@dataclass
class Column:
    name: str
    type_oid: int
    type_name: Optional[str] = None
    table_oid: int = 0
    column_number: int = 0


@dataclass
class Result:
    columns: List[Column] = field(default_factory=list)
    rows: List[List[Optional[str]]] = field(default_factory=list)
    command: str = ""
    row_count: Optional[int] = None
    truncated: bool = False


def _cstr_in(text: str, encoding: str) -> bytes:
    return text.encode(encoding, "replace") + b"\0"


def _cstr(text: str) -> bytes:
    return text.encode("utf-8") + b"\0"


def _parse_fields(body: bytes) -> Dict[str, str]:
    fields = {}
    for part in body.split(b"\0"):
        if part:
            key = ERROR_FIELDS.get(chr(part[0]), chr(part[0]))
            fields[key] = part[1:].decode("utf-8", "replace")
    return fields


def _socket_reason(err: OSError) -> str:
    if isinstance(err, ConnectionRefusedError):
        return "connection refused"
    if isinstance(err, socket.timeout):
        return "timed out"
    if isinstance(err, FileNotFoundError):
        return "no server socket there"
    if isinstance(err, socket.gaierror):
        return "unknown host"
    return err.strerror or str(err)


class Connection:
    """One session with a PostgreSQL server. Make one with connect()."""

    def __init__(self):
        self.server_version = ""
        self.parameters: Dict[str, str] = {}
        self.backend_pid: Optional[int] = None
        self.closed = True
        self.transaction_status = "I"
        self.notices: List[str] = []
        self.notifications: List[tuple] = []
        self._sock = None
        self._buf = bytearray()
        self._secret = b""
        self._cancel_target = None
        self._timeout = 10.0
        self._lock = threading.Lock()

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()

    @property
    def encoding(self) -> str:
        name = self.parameters.get("client_encoding", "UTF8").upper()
        if name in _ENCODINGS:
            return _ENCODINGS[name]
        try:
            return codecs.lookup(name.lower()).name
        except LookupError:
            return "utf-8"

    def _start(self, host, port, user, password, database, sslmode, timeout, application_name):
        if sslmode not in SSL_MODES:
            raise PgConnectError(f"unknown sslmode {sslmode!r}")
        self._timeout = timeout
        unix = host.startswith("/")
        label = f"{host}/.s.PGSQL.{port}" if unix else f"{host}:{port}"
        try:
            if unix:
                sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
                sock.settimeout(timeout)
                try:
                    sock.connect(label)
                except OSError:
                    sock.close()
                    raise
            else:
                sock = socket.create_connection((host, port), timeout=timeout)
            self._cancel_target = (sock.family, sock.getpeername())
        except OSError as err:
            raise PgConnectError(f"could not connect to {label}: {_socket_reason(err)}") from err
        self._sock = sock
        self.closed = False
        try:
            if not unix and sslmode not in ("disable", "allow"):
                self._negotiate_ssl(host, sslmode, label)
            params = {"user": user, "database": database,
                      "application_name": application_name, "client_encoding": "UTF8"}
            body = struct.pack("!i", PROTOCOL_VERSION) + b"".join(
                _cstr(k) + _cstr(v) for k, v in params.items() if v) + b"\0"
            self._sock.sendall(struct.pack("!i", len(body) + 4) + body)
            self._authenticate(user, password)
            self._sock.settimeout(None)
        except PgError:
            self._abandon()
            raise
        except OSError as err:
            self._abandon()
            raise PgConnectError(f"lost the connection to {label}: {_socket_reason(err)}") from err

    def _negotiate_ssl(self, host, sslmode, label):
        self._sock.sendall(struct.pack("!ii", 8, SSL_REQUEST_CODE))
        answer = self._sock.recv(1)
        if answer == b"N":
            if sslmode in ("require", "verify-ca", "verify-full"):
                raise PgConnectError(f"{label} does not support SSL, but sslmode is {sslmode}")
            return
        if answer != b"S":
            raise PgConnectError(f"{label} gave an unexpected answer to the SSL request")
        if sslmode in ("verify-ca", "verify-full"):
            context = ssl.create_default_context()
            context.check_hostname = sslmode == "verify-full"
        else:
            context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
            context.check_hostname = False
            context.verify_mode = ssl.CERT_NONE
        try:
            self._sock = context.wrap_socket(self._sock, server_hostname=host)
        except ssl.SSLError as err:
            raise PgConnectError(f"SSL with {label} failed: {err.reason or err}") from err
        except ssl.CertificateError as err:
            raise PgConnectError(f"SSL with {label} failed: {err}") from err

    def _authenticate(self, user, password):
        scram = None
        while True:
            kind, body = self._read_message()
            if kind == b"E":
                raise PgConnectError(fields=_parse_fields(body))
            if kind == b"K":
                self.backend_pid = struct.unpack("!i", body[:4])[0]
                self._secret = body[4:]
            elif kind == b"Z":
                return
            elif kind == b"R":
                code = struct.unpack("!i", body[:4])[0]
                payload = body[4:]
                if code == 0:
                    continue
                if code in (3, 5, 10) and not password:
                    raise PgConnectError("the server needs a password", needs_password=True)
                if code == 3:
                    self._send(b"p", _cstr(password))
                elif code == 5:
                    inner = hashlib.md5((password + user).encode("utf-8")).hexdigest()
                    outer = hashlib.md5(inner.encode("ascii") + payload[:4]).hexdigest()
                    self._send(b"p", _cstr("md5" + outer))
                elif code == 10:
                    mechanisms = [m.decode() for m in payload.split(b"\0") if m]
                    if "SCRAM-SHA-256" not in mechanisms:
                        raise PgConnectError("the server asked for SASL "
                                             f"{', '.join(mechanisms)}, which Orc does not support")
                    scram = _Scram(password)
                    first = scram.client_first().encode("utf-8")
                    self._send(b"p", _cstr("SCRAM-SHA-256") + struct.pack("!i", len(first)) + first)
                elif code == 11 and scram:
                    self._send(b"p", scram.client_final(payload.decode("utf-8")).encode("utf-8"))
                elif code == 12 and scram:
                    scram.verify_server(payload.decode("utf-8"))
                else:
                    method = AUTH_METHOD_NAMES.get(code, f"method {code}")
                    raise PgConnectError(f"the server asked for {method} authentication, "
                                         "which Orc does not support")
            elif kind == b"v":
                continue

    def _send(self, kind: bytes, body: bytes = b""):
        self._sock.sendall(kind + struct.pack("!i", len(body) + 4) + body)

    def _fill(self, size: int):
        while len(self._buf) < size:
            chunk = self._sock.recv(65536)
            if not chunk:
                raise ConnectionResetError("the server closed the connection")
            self._buf += chunk

    def _read_message(self):
        while True:
            self._fill(5)
            length = struct.unpack("!i", self._buf[1:5])[0]
            self._fill(1 + length)
            kind = bytes(self._buf[:1])
            body = bytes(self._buf[5:1 + length])
            del self._buf[:1 + length]
            if kind == b"S":
                name, value = (part.decode("utf-8", "replace") for part in body.split(b"\0")[:2])
                self.parameters[name] = value
                if name == "server_version":
                    self.server_version = value
            elif kind == b"N":
                fields = _parse_fields(body)
                self.notices.append(f"{fields.get('severity', 'NOTICE')}: {fields.get('message', '')}")
                del self.notices[:-MAX_NOTICES]
            elif kind == b"A":
                pid = struct.unpack("!i", body[:4])[0]
                channel, payload = (p.decode("utf-8", "replace") for p in body[4:].split(b"\0")[:2])
                self.notifications.append((pid, channel, payload))
                del self.notifications[:-MAX_NOTICES]
            else:
                return kind, body

    def query(self, sql: str, *, max_rows: Optional[int] = None,
              timeout: Optional[float] = None) -> List[Result]:
        """Run sql with the simple query protocol and return one Result per statement."""
        return self._exchange([(b"Q", _cstr_in(sql, self.encoding))], max_rows, timeout)

    def execute(self, sql: str, *, max_rows: Optional[int] = None,
                timeout: Optional[float] = None) -> Result:
        """Run exactly one statement with the extended query protocol.

        Postgres refuses text holding more than one statement here ("cannot
        insert multiple commands into a prepared statement", 42601), so what
        runs cannot end a transaction its caller opened and carry on.
        """
        text = _cstr_in(sql, self.encoding)
        results = self._exchange([
            (b"P", b"\0" + text + struct.pack("!h", 0)),
            (b"B", b"\0\0" + struct.pack("!hhh", 0, 0, 0)),
            (b"D", b"P\0"),
            (b"E", b"\0" + struct.pack("!i", 0)),
            (b"S", b""),
        ], max_rows, timeout)
        return results[0] if results else Result()

    def _exchange(self, messages, max_rows, timeout) -> List[Result]:
        if self.closed:
            raise PgError("the connection is closed")
        with self._lock:
            try:
                self._sock.settimeout(timeout)
                for kind, body in messages:
                    self._send(kind, body)
                results, error = self._collect(max_rows, timeout)
                self._sock.settimeout(None)
            except OSError as err:
                self._abandon()
                raise PgError(f"lost the connection to the server: {_socket_reason(err)}") from err
            except BaseException:
                # A reply only partly read would leave the next one reading this one's end.
                self._abandon()
                raise
        if error:
            raise error
        return results

    def _collect(self, max_rows, timeout):
        results: List[Result] = []
        current: Optional[Result] = None
        error: Optional[PgError] = None
        cancelled = False
        while True:
            try:
                kind, body = self._read_message()
            except socket.timeout:
                if cancelled:
                    raise
                cancelled = True
                self.cancel()
                self._sock.settimeout(max(5.0, timeout or 0))
                continue
            if kind == b"T":
                current = Result(columns=self._parse_columns(body))
            elif kind == b"D":
                current = current or Result()
                if max_rows is None or len(current.rows) < max_rows:
                    current.rows.append(self._parse_row(body))
                else:
                    current.truncated = True
            elif kind == b"C":
                result = current or Result()
                result.command = body.rstrip(b"\0").decode("utf-8", "replace")
                last = result.command.rsplit(" ", 1)[-1]
                result.row_count = int(last) if last.isdigit() else None
                results.append(result)
                current = None
            elif kind == b"E":
                error = error or PgError(fields=_parse_fields(body))
                current = None
            elif kind == b"G":
                self._send(b"f", _cstr("COPY FROM STDIN is not supported here"))
            elif kind == b"Z":
                self.transaction_status = body[:1].decode("ascii", "replace") or "I"
                return results, error

    def _parse_columns(self, body: bytes) -> List[Column]:
        count = struct.unpack("!h", body[:2])[0]
        columns, pos = [], 2
        for _ in range(count):
            end = body.index(b"\0", pos)
            name = body[pos:end].decode(self.encoding, "replace")
            table_oid, number, type_oid = struct.unpack("!ihI", body[end + 1:end + 11])
            columns.append(Column(name, type_oid, TYPE_NAMES.get(type_oid), table_oid, number))
            pos = end + 19
        return columns

    def _parse_row(self, body: bytes) -> List[Optional[str]]:
        count = struct.unpack("!h", body[:2])[0]
        row, pos, encoding = [], 2, self.encoding
        for _ in range(count):
            size = struct.unpack("!i", body[pos:pos + 4])[0]
            pos += 4
            if size < 0:
                row.append(None)
            else:
                row.append(body[pos:pos + size].decode(encoding, "replace"))
                pos += size
        return row

    def cancel(self):
        """Ask the server to cancel the running query; safe from any thread."""
        if self.closed or self._cancel_target is None or self.backend_pid is None:
            return
        family, address = self._cancel_target
        packet = struct.pack("!iii", 12 + len(self._secret), CANCEL_REQUEST_CODE,
                             self.backend_pid) + self._secret
        try:
            with socket.socket(family, socket.SOCK_STREAM) as sock:
                sock.settimeout(self._timeout)
                sock.connect(address)
                sock.sendall(packet)
                try:
                    sock.recv(1)
                except OSError:
                    pass
        except OSError as err:
            raise PgError(f"could not send the cancel request: {_socket_reason(err)}") from err

    def close(self):
        if self.closed:
            return
        try:
            self._send(b"X")
        except OSError:
            pass
        self._abandon()

    def _abandon(self):
        self.closed = True
        if self._sock is not None:
            try:
                self._sock.close()
            except OSError:
                pass


class _Scram:
    """Client side of SCRAM-SHA-256 without channel binding (RFC 5802, 7677)."""

    def __init__(self, password: str):
        self.password = password.encode("utf-8")
        self.nonce = base64.b64encode(secrets.token_bytes(18)).decode("ascii")
        self.first_bare = f"n=,r={self.nonce}"
        self.server_signature = b""

    def client_first(self) -> str:
        return "n,," + self.first_bare

    def client_final(self, server_first: str) -> str:
        attrs = dict(part.split("=", 1) for part in server_first.split(",") if "=" in part)
        nonce = attrs.get("r", "")
        if not nonce.startswith(self.nonce) or "s" not in attrs or "i" not in attrs:
            raise PgConnectError("the server sent an invalid SCRAM challenge")
        salted = hashlib.pbkdf2_hmac("sha256", self.password, base64.b64decode(attrs["s"]),
                                     int(attrs["i"]))
        client_key = hmac.digest(salted, b"Client Key", "sha256")
        stored_key = hashlib.sha256(client_key).digest()
        without_proof = f"c=biws,r={nonce}"
        auth_message = f"{self.first_bare},{server_first},{without_proof}".encode("utf-8")
        signature = hmac.digest(stored_key, auth_message, "sha256")
        proof = bytes(a ^ b for a, b in zip(client_key, signature))
        server_key = hmac.digest(salted, b"Server Key", "sha256")
        self.server_signature = hmac.digest(server_key, auth_message, "sha256")
        return f"{without_proof},p={base64.b64encode(proof).decode('ascii')}"

    def verify_server(self, server_final: str):
        attrs = dict(part.split("=", 1) for part in server_final.split(",") if "=" in part)
        if "e" in attrs:
            raise PgConnectError(f"SCRAM authentication failed: {attrs['e']}")
        received = base64.b64decode(attrs.get("v", ""))
        if not hmac.compare_digest(received, self.server_signature):
            raise PgConnectError("the server's SCRAM signature did not match; "
                                 "it may not be the server it claims to be")


def connect(*, host: str = "localhost", port: int = 5432, user: str,
            password: Optional[str] = None, database: str, sslmode: str = "prefer",
            timeout: float = 10.0, application_name: str = "Orc") -> Connection:
    """Open and authenticate a Connection. host starting with / is a socket directory."""
    conn = Connection()
    conn._start(host or "localhost", int(port or 5432), user, password, database,
                sslmode or "prefer", timeout, application_name)
    return conn


_DSN_KEYS = {"host": "host", "hostaddr": "host", "port": "port", "user": "user",
             "password": "password", "dbname": "database", "database": "database",
             "sslmode": "sslmode"}


def _dsn_result(values: Dict[str, str]) -> dict:
    result = {"host": None, "port": 5432, "user": None, "password": None,
              "database": None, "sslmode": None, "options": {}}
    for key, value in values.items():
        target = _DSN_KEYS.get(key)
        if target is None:
            result["options"][key] = value
        elif target == "host" and key == "hostaddr" and result["host"]:
            continue
        else:
            result[target] = value if value != "" else None
    port = result["port"]
    if isinstance(port, str):
        if not port.isdigit():
            raise ValueError(f"the port {port!r} is not a number")
        result["port"] = int(port)
    elif port is None:
        result["port"] = 5432
    return result


def _parse_url(text: str) -> dict:
    parts = urlsplit(text)
    userinfo, _, hostport = parts.netloc.rpartition("@")
    user, _, password = userinfo.partition(":")
    if hostport.startswith("["):
        end = hostport.find("]")
        if end < 0:
            raise ValueError("the IPv6 host is missing its closing ]")
        host, rest = hostport[1:end], hostport[end + 1:]
        if rest and not rest.startswith(":"):
            raise ValueError("unexpected text after the IPv6 host")
        port = rest[1:]
    else:
        host, _, port = hostport.partition(":")
    values = {"host": unquote(host), "port": port or None, "user": unquote(user),
              "password": unquote(password), "dbname": unquote(parts.path.lstrip("/"))}
    values.update(parse_qsl(parts.query, keep_blank_values=True))
    return _dsn_result(values)


def _parse_keywords(text: str) -> dict:
    values, pos, size = {}, 0, len(text)
    while True:
        while pos < size and text[pos].isspace():
            pos += 1
        if pos >= size:
            return _dsn_result(values)
        match = re.compile(r"([A-Za-z_][A-Za-z0-9_]*)\s*=\s*").match(text, pos)
        if not match:
            raise ValueError(f"expected key=value at {text[pos:pos + 20]!r}")
        key, pos = match.group(1), match.end()
        quote_char = text[pos] if pos < size and text[pos] in "'\"" else None
        if quote_char:
            pos += 1
        chars = []
        while pos < size:
            char = text[pos]
            if char == "\\" and pos + 1 < size:
                chars.append(text[pos + 1])
                pos += 2
                continue
            if (quote_char and char == quote_char) or (not quote_char and char.isspace()):
                break
            chars.append(char)
            pos += 1
        if quote_char:
            if pos >= size:
                raise ValueError(f"the value for {key} is missing its closing quote")
            pos += 1
        values[key] = "".join(chars)


def parse_dsn(text: str) -> dict:
    """Parse a postgres:// URL or a libpq key=value string into connection settings."""
    text = (text or "").strip()
    if not text:
        raise ValueError("the connection string is empty")
    if re.match(r"postgres(ql)?://", text, re.IGNORECASE):
        return _parse_url(text)
    if "://" not in text and re.match(r"[A-Za-z_][A-Za-z0-9_]*\s*=", text):
        return _parse_keywords(text)
    raise ValueError("expected a postgres:// URL or key=value settings like host=localhost dbname=app")


def format_dsn(params: dict, *, include_password: bool = False) -> str:
    """Build a postgres:// URL from connection settings, hiding the password by default."""
    host = params.get("host") or ""
    socket_dir = host.startswith("/")
    auth = quote(params.get("user") or "", safe="")
    password = params.get("password") if include_password else None
    if password:
        auth += ":" + quote(password, safe="")
    netloc = auth + "@" if auth else ""
    if host and not socket_dir:
        netloc += f"[{host}]" if ":" in host else quote(host, safe="")
    port = params.get("port")
    if port and int(port) != 5432:
        netloc += f":{int(port)}"
    database = params.get("database")
    path = "/" + quote(database, safe="") if database else ""
    query = []
    if socket_dir:
        query.append(("host", host))
    if params.get("sslmode") not in (None, "", "prefer"):
        query.append(("sslmode", params["sslmode"]))
    query.extend((params.get("options") or {}).items())
    suffix = "?" + urlencode(query, quote_via=quote) if query else ""
    return f"postgres://{netloc}{path}{suffix}"


def quote_ident(name: str) -> str:
    """Quote an identifier such as a table or column name."""
    if "\0" in name:
        raise ValueError("identifiers cannot contain a NUL character")
    return '"' + name.replace('"', '""') + '"'


def quote_literal(value) -> str:
    """Quote a value as an SQL string literal; None becomes NULL."""
    if value is None:
        return "NULL"
    text = value if isinstance(value, str) else str(value)
    if "\0" in text:
        raise ValueError("string literals cannot contain a NUL character")
    text = text.replace("'", "''")
    if "\\" in text:
        return "E'" + text.replace("\\", "\\\\") + "'"
    return "'" + text + "'"
