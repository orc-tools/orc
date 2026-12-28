"""HTTP response coding and fixed-length file transfers for the UI server."""
from collections import OrderedDict
import gzip
from http.server import ThreadingHTTPServer
import os
import re
from socketserver import TCPServer
import threading


class LoopbackHTTPServer(ThreadingHTTPServer):
    def server_bind(self):
        # HTTPServer reverse-resolves the address before it listens. Both UI
        # origins use numeric loopback URLs and must start even with DNS down.
        TCPServer.server_bind(self)
        self.server_name, self.server_port = self.server_address[:2]


COMPRESSIBLE = {"application/javascript", "text/javascript", "text/css", "text/html",
                "application/json", "application/manifest+json"}
_UNSET = object()


def gzip_body(body):
    """Return gzip-compressed bytes when compression shrinks the payload, else None."""
    if len(body) < 512:
        return None
    encoded = gzip.compress(body, compresslevel=1, mtime=0)
    return encoded if len(encoded) < len(body) else None


def accepts_gzip(header):
    weights = {}
    for item in header.lower().split(","):
        coding, separator, parameter = item.strip().partition(";")
        coding = coding.strip()
        if coding not in {"gzip", "*", "identity"}:
            continue
        quality = 1.0
        if separator:
            match = re.fullmatch(r"\s*q\s*=\s*(0(?:\.\d{0,3})?|1(?:\.0{0,3})?)\s*", parameter)
            quality = float(match[1]) if match else 0.0
        weights[coding] = quality
    quality = weights.get("gzip", weights.get("*", 0))
    return quality > 0 and quality >= weights.get("identity", 0)


def _compression_plan(status, body_len, ctype, request, headers, linked_header=None):
    """Apply Vary headers for compressible responses and report whether gzip applies."""
    media_type = (ctype or "").partition(";")[0].strip().lower()
    if (status not in (200, 304) or media_type not in COMPRESSIBLE
            or "Content-Encoding" in headers or "Content-Range" in headers):
        return False
    # Linked laptop proxies handle gzip directly and decompress only when rewriting or caching.
    vary = [name.strip() for name in headers.get("Vary", "").split(",") if name.strip()]
    if "*" not in vary:
        known = {name.lower() for name in vary}
        if "accept-encoding" not in known:
            vary.append("Accept-Encoding")
        headers["Vary"] = ", ".join(vary)
    return (body_len >= 512
            and not request.get("Range")
            and accepts_gzip(request.get("Accept-Encoding", "")))


def encode_body(body, status, ctype, request, headers, linked_header, *, gzip_bytes=_UNSET):
    """Update the response headers for the selected representation."""
    if not _compression_plan(status, len(body), ctype, request, headers, linked_header):
        return body
    encoded = gzip_body(body) if gzip_bytes is _UNSET else gzip_bytes
    if not encoded or len(encoded) >= len(body):
        return body
    headers["Content-Encoding"] = "gzip"
    return encoded


class BodyReader:
    """Bounded wrapper around a request stream that tracks unread bytes."""

    def __init__(self, raw, length):
        self._raw = raw
        self.remaining = max(0, int(length))

    def read(self, size=-1):
        if self.remaining <= 0:
            return b""
        to_read = self.remaining if size is None or size < 0 else min(size, self.remaining)
        if to_read <= 0:
            return b""
        chunk = self._raw.read(to_read)
        self.remaining -= len(chunk)
        return chunk

    def read1(self, size=-1):
        if self.remaining <= 0:
            return b""
        to_read = self.remaining if size is None or size < 0 else min(size, self.remaining)
        if to_read <= 0:
            return b""
        read_fn = getattr(self._raw, "read1", self._raw.read)
        chunk = read_fn(to_read)
        self.remaining -= len(chunk)
        return chunk

    def readline(self, size=-1):
        if self.remaining <= 0:
            return b""
        to_read = self.remaining if size is None or size < 0 else min(size, self.remaining)
        if to_read <= 0:
            return b""
        chunk = self._raw.readline(to_read)
        self.remaining -= len(chunk)
        return chunk

    def __getattr__(self, name):
        return getattr(self._raw, name)


class StaticAssetCache:
    """Thread-safe bounded LRU cache of static asset bytes keyed by path, stat and revision."""

    def __init__(self, max_entries=512, max_bytes=32 * 1024 * 1024, max_file_bytes=4 * 1024 * 1024):
        self.max_entries = max_entries
        self.max_bytes = max_bytes
        self.max_file_bytes = max_file_bytes
        self._lock = threading.Lock()
        self._entries = OrderedDict()
        self._by_path = {}
        self._total_bytes = 0

    @staticmethod
    def _entry_size(entry):
        return len(entry[0]) + (len(entry[1]) if isinstance(entry[1], bytes) else 0)

    def _remove_key(self, key):
        entry = self._entries.pop(key, None)
        if entry is None:
            return
        self._total_bytes -= self._entry_size(entry)
        if self._by_path.get(key[0]) == key:
            self._by_path.pop(key[0], None)

    def _trim(self, protect_key=None):
        while len(self._entries) > self.max_entries or self._total_bytes > self.max_bytes:
            victim = next(iter(self._entries))
            if victim == protect_key:
                if len(self._entries) == 1:
                    break
                self._entries.move_to_end(victim)
                victim = next(iter(self._entries))
            self._remove_key(victim)

    def clear(self):
        with self._lock:
            self._entries.clear()
            self._by_path.clear()
            self._total_bytes = 0

    def read_and_encode(self, path, st, ctype, request, headers, linked_header, *, revision=None):
        """Return cached raw or gzipped bytes for ``path``, updating ``headers``."""
        path_str = os.fspath(path)
        key = (path_str, st.st_mtime_ns, st.st_size, revision)
        if st.st_size > self.max_file_bytes:
            with open(path_str, "rb") as f:
                raw = f.read()
            return encode_body(raw, 200, ctype, request, headers, linked_header)
        with self._lock:
            entry = self._entries.get(key)
            if entry is not None:
                self._entries.move_to_end(key)
                raw, gz = entry[0], entry[1]
            else:
                raw, gz = None, None
        if raw is None:
            with open(path_str, "rb") as f:
                raw = f.read()
            if len(raw) == st.st_size:
                with self._lock:
                    old_key = self._by_path.get(path_str)
                    if old_key is not None and old_key != key:
                        self._remove_key(old_key)
                    if key not in self._entries:
                        entry = [raw, None]
                        self._entries[key] = entry
                        self._by_path[path_str] = key
                        self._total_bytes += len(raw)
                        self._trim(protect_key=key)
                    else:
                        self._entries.move_to_end(key)
                        gz = self._entries[key][1]
        if not _compression_plan(200, len(raw), ctype, request, headers, linked_header):
            return raw
        if gz is False:
            return raw
        if gz is None:
            candidate = gzip.compress(raw, compresslevel=1, mtime=0)
            gz = candidate if len(candidate) < len(raw) else False
            if len(raw) == st.st_size:
                with self._lock:
                    entry = self._entries.get(key)
                    if entry is not None and entry[1] is None:
                        entry[1] = gz
                        if isinstance(gz, bytes):
                            self._total_bytes += len(gz)
                            self._trim(protect_key=key)
        if isinstance(gz, bytes):
            headers["Content-Encoding"] = "gzip"
            return gz
        return raw


STATIC_CACHE = StaticAssetCache()


def write_file_body(handler, stream, length, block_size=65536):
    """Close on a short read so the next response can't complete this one."""
    try:
        while length:
            chunk = stream.read(min(block_size, length))
            if not chunk:
                break
            handler.wfile.write(chunk)
            length -= len(chunk)
    except OSError:
        handler.close_connection = True
        return
    if length:
        handler.close_connection = True
