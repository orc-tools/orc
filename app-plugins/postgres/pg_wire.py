"""Connection settings and the text results and errors Orc shows for Postgres."""
import re
from dataclasses import dataclass, field
from typing import Dict, List, Optional
from urllib.parse import parse_qsl, unquote, urlsplit

import app_plugins

SSL_MODES = ("disable", "allow", "prefer", "require", "verify-ca", "verify-full")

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


class PgError(Exception):
    """An error the server reported, or a failure talking to it."""

    def __init__(self, message="", fields=None):
        self.fields = dict(fields or {})
        super().__init__(self.fields.get("message") or message)
        self.code = self.fields.get("code")
        self.detail = self.fields.get("detail")
        self.hint = self.fields.get("hint")
        try:
            self.position = int(self.fields["position"])
        except (KeyError, ValueError):
            self.position = None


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


def connect(*, host: str = "localhost", port: int = 5432, user: str,
            password: Optional[str] = None, database: str, sslmode: str = "prefer",
            timeout: float = 10.0, application_name: str = "Orc"):
    """Load the bundled driver only when opening a database, never at startup."""
    try:
        with app_plugins.no_bytecode():
            from .driver import Connection
    except ImportError as error:
        raise PgConnectError(f"Could not load the Postgres driver: {error}") from error
    return Connection(host or "localhost", int(port or 5432), user, password, database,
                      sslmode or "prefer", timeout, application_name)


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
