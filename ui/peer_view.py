"""The laptop switch: this laptop's windows onto its linked laptops' Orcs.

Each linked laptop gets a loopback-only listener that forwards every request
through the link to that laptop's own Orc, rewriting Host and Origin so that
Orc treats the page as its own. While that laptop sleeps the listener answers
with this laptop's own page and code and the last data it saw, read-only, and
holds messages, question answers and new runs in a
queue that replays when the laptop is back.

`/api/link/` stays on this laptop: it describes the links from the viewer's
side, so the switch and the queues work from any window.

stdlib-only, like the rest of ui/.
"""

import base64
import collections
import contextlib
import functools
import gzip
import hashlib
import html
import http.client
import http.cookies
import json
import os
import re
import secrets
import select
import shutil
import socket
import ssl
import tempfile
import threading
import time
import zlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, quote, urlencode, urlsplit

import peer_link
import runs_delta
import staged_images

CACHE_LIMIT = 2 * 1024 * 1024
MEM_CACHE_LIMIT = 24 * 1024 * 1024
MEM_CACHE_ENTRY_LIMIT = 8 * 1024 * 1024
PREFETCH_JOIN_S = 0.35
SHELL_FRESH_S = 10.0
SHELL_MAX_AGE_S = 300.0
PREFETCH_FRESH_S = 10.0
ONLINE_CACHE_FRESH_S = 3.0
SWR_MAX_AGE_S = 300.0
ARRIVAL_HEADER = "X-Orc-Link-Arrival"
SWR_HEADER = "X-Orc-Link-SWR"
REFRESH_HEADER = "X-Orc-Link-Refresh"
STALE_HEADER = "X-Orc-Link-Stale"
CACHE_HEADER = "X-Orc-Link-Cache"
SHELL_COMMIT_HEADER = "X-Orc-Shell-Commit"
RUN_ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$")
HOST_THEME_ACTIONS = frozenset(("add", "enable", "disable", "remove"))
HOST_THEME_ETAG_SEP = "-ht-"
INBOX_HEADER = "X-Orc-Inbox-Unread"
# Saved with a run-list part and sent again offline, so an asleep laptop
# answers with a matching live and settled pair.
SIDEBAR_HEADERS = (INBOX_HEADER, "ETag", "X-Orc-Settled-Etag", "X-Orc-Sidebar-Settled-Etag")
REPLAYED_HEADERS = (*SIDEBAR_HEADERS, "X-Orc-Live-Events", "X-Orc-Power-Mode",
                    "X-Orc-Queue-Builds-Only", "X-Orc-Queue-Runs-At-Once", "X-Orc-Priority-Runs")
BODY_LIMIT = 64 * 1024 * 1024
HOP_HEADERS = {"connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "te",
               "trailer", "transfer-encoding", "upgrade", "content-length"}
GENERATED_HEADERS = {"server", "date"}
STATIC = re.compile(r"^/(?:js|dist|vendor|theme-kit|assets|fonts|pwa)/|^/[\w.-]+\.(?:js|css|wav|woff2?|png|webmanifest)$")
# While the other laptop sleeps, its page runs this laptop's code. The saved
# copy holds only the files that loaded before, from whatever Orc it ran then,
# and a page mixing two versions' modules fails to start. Plugin files are
# named by a digest that changes with each version, so the plugin list that
# names them comes from here too. Only data comes from the saved copy.
OWN_CODE_OFFLINE = re.compile(STATIC.pattern + r"|^/app-plugin-assets/|^/api/app-plugins$"
                              r"|^/(?:sounds|gallery-backdrops)/")
NEVER_CACHE = re.compile(
    r"^/api/(?:link|events|live-events|lan|connect)\b|/terminal\b|^/api/runs/[^/]+/(?:streams/|media$)"
)
QUEUEABLE = (
    (re.compile(r"^/runs/([^/]+)/chat-send$"), "orc", "Message to %s"),
    (re.compile(r"^/runs/([^/]+)/answer-question$"), "orc", "Answer for %s"),
    (re.compile(r"^/api/new-conversation$"), "orc", "New run"),
)
TEXT_KEYS = ("text", "prompt")
# Each fresh tunnel costs a TCP, TLS and CONNECT round trip before the request,
# so a page load through the switch borrows tunnels dialled ahead instead.
POOL_SIZE = 8
POOL_AGE = 15
# Set on /api/link/ requests relayed from a switched window to the id of the
# laptop it shows, so this laptop answers with its own side of that link.
VIEW_HEADER = "X-Orc-Link-View"
# Set on every request forwarded to the other laptop's Orc. That Orc then
# answers a run file itself rather than redirect to its files origin, a
# loopback port this laptop cannot reach.
LINKED_HEADER = "X-Orc-Via-Link"
# Set on a phone's request relayed through a view. The Orc that answers it
# then grants only what a phone may do, so a phone signed in to one laptop
# reaches a linked one without that laptop's terminals or settings. It can
# only take rights away, so it needs no proof.
PHONE_HEADER = "X-Orc-Via-Phone"
PHONE_QA_APP = ("This run is on a linked laptop, and its app is on that laptop's localhost. "
                "Open QA from that laptop's own phone address.")


QA_PAGE = re.compile(r"/qa/[A-Za-z0-9][A-Za-z0-9_.-]*")


class UnreadInboxes:
    """Only a window's unread bit crosses the link. Expire closed windows
    after missed link polls, allowing for background timer throttling."""

    def __init__(self):
        self._windows = {}
        self._lock = threading.Lock()

    def report(self, window, unread):
        if not isinstance(window, str) or not re.fullmatch("[0-9a-f]{32}", window) or type(unread) is not bool:
            raise ValueError("Invalid inbox status")
        with self._lock:
            if unread:
                self._windows[window] = time.monotonic() + 90
            else:
                self._windows.pop(window, None)

    def active(self):
        now = time.monotonic()
        with self._lock:
            self._windows = {key: end for key, end in self._windows.items() if end > now}
            return bool(self._windows)


def sidebar_read(port, part, etag, phone, query, swr=False):
    """Read just the sidebar resources through the same cache as a switched window."""
    headers = {PHONE_HEADER: "1"} if phone else {}
    if part in ("live", "settled"):
        path = "/api/runs"
        headers["X-Orc-Runs-Part"] = part
    elif part == "search":
        params = parse_qs(query)
        path = "/api/run-search?" + urlencode({k: params[k][0] for k in ("q", "limit", "offset") if k in params})
    elif part == "marks":
        path = "/api/sidebar-settled"
    elif part == "projects":
        path = "/api/launch-projects" + ("?details=1" if parse_qs(query).get("details") == ["1"] else "")
    else:
        raise ValueError
    if etag:
        headers["If-None-Match"] = etag
    if swr and part in ("live", "settled", "marks"):
        headers[SWR_HEADER] = "1"
    else:
        headers[REFRESH_HEADER] = "1"
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=8)
    try:
        conn.request("GET", path, headers=headers)
        response = conn.getresponse()
        if response.status not in (200, 304):
            raise peer_link.LinkError(503, "Could not read this laptop’s runs.")
        extra = {key: response.getheader(key) for key in (*SIDEBAR_HEADERS, "X-Orc-Link-Offline", STALE_HEADER)
                 if response.getheader(key)}
        return response.status, response.read(), extra
    except (OSError, http.client.HTTPException) as exc:
        raise peer_link.LinkError(503, "Could not reach this laptop.") from exc
    finally:
        conn.close()


# Use the staged attachment routes on both computers. Sending the file through
# the window proxy would buffer it and reject videos larger than BODY_LIMIT.
@contextlib.contextmanager
def _attachment_request(view, local_port, phone, method, path, body=None, headers=None,
                        *, require_success=True):
    port = local_port
    if view:
        peer = view.link.peer()
        if not peer:
            raise peer_link.LinkError(404, "That computer is no longer linked.")
        port = peer.get("orcPort") or local_port
    with contextlib.closing(http.client.HTTPConnection("127.0.0.1", port, timeout=60,
                                                       blocksize=64 * 1024)) as conn:
        if view:
            conn.sock = view.link.open_tunnel()
            conn.sock.settimeout(conn.timeout)
        # Each transfer owns its connection. Rollback and error paths can close
        # without reading the reply, resetting a peer waiting for another request.
        fields = {"Origin": "http://127.0.0.1:%d" % port, **(headers or {}), "Connection": "close"}
        if view:
            fields[LINKED_HEADER] = "1"
        if phone:
            fields[PHONE_HEADER] = "1"
        conn.request(method, path, body, fields)
        with conn.getresponse() as response:
            if require_success and response.status != 200:
                raise ValueError("Attachment request failed")
            yield response


_DRAFT_MEDIA = {ext: (mime, limit)
                for types, limit in ((staged_images.TYPES, staged_images.MAX_BYTES),
                                     (staged_images.VIDEO_TYPES, staged_images.MAX_VIDEO_BYTES),
                                     (staged_images.AUDIO_TYPES, staged_images.MAX_AUDIO_BYTES))
                for mime, ext in types.items()}


def _staged_name(path):
    if (not isinstance(path, str) or not os.path.isabs(path)
            or os.path.basename(os.path.dirname(path)) != "attachments"
            or not re.fullmatch(r"[a-zA-Z0-9_-]+\.[a-z0-9]+", os.path.basename(path))):
        raise ValueError("Invalid staged attachment")
    return os.path.basename(path)


def _copy_attachment(source, destination, path):
    name = _staged_name(path)
    stem, _, extension = name.rpartition(".")
    if extension not in _DRAFT_MEDIA:
        raise ValueError("Invalid attachment name")
    with source("GET", "/api/attachments/" + name) as response:
        mime, limit = _DRAFT_MEDIA[extension]
        size = response.length
        if not size or size > limit:
            raise ValueError("Invalid attachment size")
        # Strip the previous upload's unique suffix before the receiver adds its own.
        filename = re.sub(r"-[0-9a-f]+-[0-9a-f]{10}$", "", stem) + "." + extension
        headers = {"Content-Type": mime, "Content-Length": str(size), "X-Orc-Filename": filename}
        with destination("POST", "/api/attachments", response, headers) as saved:
            result = json.loads(saved.read(16384))
    reference = result.get("reference") if isinstance(result, dict) else None
    if _staged_name(reference) != result.get("name") or result.get("size") != size:
        raise ValueError("Invalid attachment receipt")
    return reference


def _discard_copy(destination, reference):
    with contextlib.suppress(OSError, http.client.HTTPException, ValueError, peer_link.LinkError):
        with destination("DELETE", "/api/attachments/" + os.path.basename(reference)):
            pass


def attachment_requests(computer, local_port, phone, linked_window):
    view = None if computer == "self" else linked_window(computer)
    return functools.partial(_attachment_request, view, local_port, phone)


def linked_json(view, local_port, phone, path, data):
    """JSON over the same live tunnel used by switched views and uploads."""
    try:
        with _attachment_request(view, local_port, phone, "POST", path, json.dumps(data).encode(),
                                 {"Content-Type": "application/json"}, require_success=False) as response:
            status, raw = response.status, response.read()
    except (OSError, http.client.HTTPException) as exc:
        raise peer_link.LinkError(503, "The selected computer stopped answering. Try again.") from exc
    try:
        return status, json.loads(raw)
    except ValueError:
        return status, {}


def copy_attachments(source, destination, files, rollback):
    copies = []
    for index, path in enumerate(files, 1):
        try:
            reference = _copy_attachment(source, destination, path)
        except (OSError, http.client.HTTPException, ValueError, peer_link.LinkError) as exc:
            raise peer_link.LinkError(502, "Couldn't copy attachment %d of %d. Try again."
                                      % (index, len(files))) from exc
        rollback.callback(_discard_copy, destination, reference)
        copies.append(reference)
    return copies


def transfer_draft(data, device, shown, local_port, phone, linked_window):
    draft = data.get("payload", {}).get("draft") if "take" not in data else None
    files = draft.get("attachments") if isinstance(draft, dict) else None
    if not files:
        return window_transfers.exchange(data, device, shown)
    if shown == data["target"] or not isinstance(files, list):
        raise peer_link.LinkError(400, "Invalid draft attachments.")

    def requests_for(computer):
        view = None if computer == "self" else linked_window(computer)
        # Older composers append incoming files to any thumbnails saved on that computer.
        if view and computer == data["target"] and not (view.link.peer_hello or {}).get(
                peer_link.DRAFT_ATTACHMENTS_CAPABILITY):
            raise peer_link.LinkError(409, "Update Orc on the other computer to switch with attachments. "
                                      "Your draft is here.")
        return functools.partial(_attachment_request, view, local_port, phone)

    source, destination = requests_for(shown), requests_for(data["target"])
    with contextlib.ExitStack() as rollback:
        copies = copy_attachments(source, destination, files, rollback)
        draft["attachments"] = copies
        ticket = window_transfers.exchange(data, device, shown)
        rollback.pop_all()
        return {**ticket, "copied": len(copies)}


class WindowTransfers:
    """One-use transfers between view origins. Only a random key travels in the URL."""

    def __init__(self):
        self.lock = threading.Lock()
        self.pending = {}

    def exchange(self, data, device, shown):
        with self.lock:
            now = time.monotonic()
            self.pending = {k: v for k, v in self.pending.items() if v[0] > now}
            if "take" in data:
                key = data["take"]
                entry = self.pending.get(key)
                if not entry or entry[1:3] != (device, shown):
                    raise peer_link.LinkError(409, "This laptop switch expired. Go back and try again.")
                return self.pending.pop(key)[3]
            if len(self.pending) >= 40:
                raise peer_link.LinkError(429, "Too many pending laptop switches. Try again in a minute.")
            key = secrets.token_urlsafe(24)
            self.pending[key] = (now + 60, device, data["target"], data["payload"])
            return {"key": key}


window_transfers = WindowTransfers()


def _is_theme_plugin(row):
    return isinstance(row, dict) and bool((row.get("contributes") or {}).get("theme"))


def _is_theme_only_plugin(row):
    contributes = (row or {}).get("contributes") or {}
    return bool(contributes.get("theme")) and set(contributes.keys()) <= {"theme", "frontend"}


def _plugin_sort_key(row):
    return (
        not (row.get("required") and (row.get("contributes") or {}).get("theme")),
        not row.get("required"),
        not (row.get("private") or not row.get("bundled")),
        str(row.get("name") or "").lower(),
    )


def _merge_host_themes(peer_state, host_state, host_theme):
    """Overlay the host's theme plugins onto the peer's plugin state so Combined
    mode always uses the host's themes while keeping the peer's tool plugins."""
    if not isinstance(peer_state, dict) or not isinstance(host_state, dict):
        return peer_state
    host_fun = (host_theme or {}).get("funMode") if isinstance(host_theme, dict) else None
    host_plugins = [row for row in (host_state.get("plugins") or []) if isinstance(row, dict)]
    host_theme_only = [dict(row) for row in host_plugins if _is_theme_only_plugin(row)]
    host_active = next(
        (dict(row) for row in host_plugins
         if _is_theme_plugin(row) and (row.get("contributes") or {}).get("theme", {}).get("id") == host_fun),
        None,
    )
    if host_active is not None:
        host_active["enabled"] = True
        host_active["state"] = "enabled"
        host_active["error"] = None
        active_id = host_active.get("id")
        if not any(row.get("id") == active_id for row in host_theme_only):
            host_theme_only.append(host_active)
        else:
            host_theme_only = [
                host_active if row.get("id") == active_id else row
                for row in host_theme_only
            ]
    host_ids = {row.get("id") for row in host_theme_only if row.get("id")}
    kept = [
        row for row in (peer_state.get("plugins") or [])
        if isinstance(row, dict) and not _is_theme_only_plugin(row) and row.get("id") not in host_ids
    ]
    merged_plugins = sorted([*kept, *host_theme_only], key=_plugin_sort_key)
    merged = {**peer_state, "plugins": merged_plugins}
    if isinstance(host_state.get("revision"), int):
        merged["hostRevision"] = host_state["revision"]
    return merged


def _host_theme_fingerprint(host_theme, host_plugins):
    themes = [
        (r.get("id"), r.get("digest"), r.get("enabled"), r.get("state"), r.get("error"))
        for r in ((host_plugins or {}).get("plugins") or [])
        if isinstance(r, dict) and _is_theme_plugin(r)
    ]
    payload = json.dumps(
        {"t": host_theme, "p": themes, "r": (host_plugins or {}).get("revision")},
        sort_keys=True,
    ).encode()
    return hashlib.sha256(payload).hexdigest()[:12]


def _tag_etag(etag, fp):
    if not etag:
        return None
    if etag.endswith('"'):
        return etag[:-1] + HOST_THEME_ETAG_SEP + fp + '"'
    return etag + HOST_THEME_ETAG_SEP + fp


def _split_etag(etag, fp):
    """Return the peer's underlying ETag if the host theme fingerprint matches."""
    if not etag:
        return None
    marker = HOST_THEME_ETAG_SEP + fp
    if etag.endswith(marker + '"'):
        return etag[:-(len(marker) + 1)] + '"'
    if etag.endswith(marker):
        return etag[:-len(marker)]
    return None


_HOST_THEME_JS_RE = re.compile(rb"window\.ORC_HOST_THEME = [^;\r\n]*;")
_APP_PLUGINS_JS_RE = re.compile(rb"window\.ORC_APP_PLUGINS = (\{[^\r\n]*\});")
_PLUGIN_STYLE_LINK_RE = re.compile(
    rb'<link\s+rel="stylesheet"\s+data-app-plugin-style="([^"]+)"\s+href="[^"]*">'
)


def _apply_host_theme_js(data, host_plugins, host_theme):
    """Replace window.ORC_APP_PLUGINS in /app-plugin-state.js with merged themes."""
    if not host_plugins:
        return data

    def _replace(match):
        try:
            peer_state = json.loads(match[1].decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            return match[0]
        merged = _merge_host_themes(peer_state, host_plugins, host_theme)
        encoded = json.dumps(merged).replace("<", "\\u003c").encode("utf-8")
        return b"window.ORC_APP_PLUGINS = " + encoded + b";"

    return _APP_PLUGINS_JS_RE.sub(_replace, data, count=1)


def _apply_host_theme_html(data, host_theme, host_plugins):
    """Rewrite HTML shell bytes so Combined mode paints the host's theme before first paint."""
    theme_json = json.dumps(host_theme).replace("<", "\\u003c").encode("utf-8")
    data = _HOST_THEME_JS_RE.sub(lambda _: b"window.ORC_HOST_THEME = " + theme_json + b";", data, count=1)
    if not host_plugins:
        return data
    merged_plugins_list = None

    def _replace_plugins(match):
        nonlocal merged_plugins_list
        try:
            peer_state = json.loads(match[1].decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            return match[0]
        merged = _merge_host_themes(peer_state, host_plugins, host_theme)
        merged_plugins_list = merged.get("plugins") or []
        encoded = json.dumps(merged).replace("<", "\\u003c").encode("utf-8")
        return b"window.ORC_APP_PLUGINS = " + encoded + b";"

    data = _APP_PLUGINS_JS_RE.sub(_replace_plugins, data, count=1)
    if merged_plugins_list is None:
        return data
    wanted_styles = {}
    for row in merged_plugins_list:
        theme = (row.get("contributes") or {}).get("theme")
        if row.get("enabled") and not row.get("error") and theme and theme.get("css") and row.get("id") and row.get("base"):
            wanted_styles[row["id"]] = row["base"] + theme["css"]
    seen_ids = set()

    def _replace_link(match):
        plugin_id = match[1].decode("utf-8", "replace")
        if plugin_id not in wanted_styles:
            return b""
        seen_ids.add(plugin_id)
        href = html.escape(wanted_styles[plugin_id], quote=True).encode("utf-8")
        return b'<link rel="stylesheet" data-app-plugin-style="' + match[1] + b'" href="' + href + b'">'

    data = _PLUGIN_STYLE_LINK_RE.sub(_replace_link, data)
    missing = [
        b'<link rel="stylesheet" data-app-plugin-style="'
        + html.escape(pid, quote=True).encode("utf-8")
        + b'" href="'
        + html.escape(href, quote=True).encode("utf-8")
        + b'">'
        for pid, href in wanted_styles.items()
        if pid not in seen_ids
    ]
    if missing and b"</head>" in data:
        data = data.replace(b"</head>", b"".join(missing) + b"</head>", 1)
    return data


def _mark_view(page):
    return page.replace(b"</head>", b"<script>window.ORC_LINK_VIEW = true;</script></head>", 1)


def _mark_asleep_view(page):
    """This laptop's own page standing in for a sleeping one. The cover reads
    the mark: a page served from here starts in a second or two, or not at all."""
    return page.replace(b"</head>", b"<script>window.ORC_LINK_VIEW = true; window.ORC_LINK_VIEW_ASLEEP = true;"
                                    b"</script></head>", 1)


def _write_atomic(path, data):
    os.makedirs(os.path.dirname(path), mode=0o700, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(path), prefix=".view-")
    try:
        with os.fdopen(fd, "wb") as stream:
            stream.write(data)
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)


class Cache:
    """The last successful GET for each path, for read-only offline viewing."""

    def __init__(self, directory, mem_limit=MEM_CACHE_LIMIT):
        self.dir = directory
        self._lock = threading.Lock()
        self._cv = threading.Condition(self._lock)
        self._pending = collections.deque()
        self._inflight_path = None
        self._closed = False
        self._worker = None
        self._mem = collections.OrderedDict()
        self._mem_bytes = 0
        self._mem_limit = mem_limit
        self._has_data = None

    def _file(self, path):
        return os.path.join(self.dir, hashlib.sha256(path.encode()).hexdigest() + ".json")

    def _put_mem(self, path, entry):
        body = entry[1]
        with self._lock:
            old = self._mem.pop(path, None)
            if old is not None:
                self._mem_bytes -= len(old[1])
            if len(body) <= MEM_CACHE_ENTRY_LIMIT and len(body) <= self._mem_limit:
                self._mem[path] = entry
                self._mem_bytes += len(body)
                while self._mem_bytes > self._mem_limit and self._mem:
                    _, evicted = self._mem.popitem(last=False)
                    self._mem_bytes -= len(evicted[1])
            if path.startswith("/api/runs"):
                self._has_data = True

    def _put_disk(self, path, content_type, body, headers=None):
        saved_at = time.time()
        saved_headers = dict(headers or {})
        record = {"path": path, "contentType": content_type, "savedAt": saved_at,
                  "body": base64.b64encode(body).decode(), "headers": saved_headers}
        _write_atomic(self._file(path), json.dumps(record).encode())
        self._put_mem(path, (content_type, body, saved_at, saved_headers))

    def _get_disk(self, path):
        try:
            with open(self._file(path)) as stream:
                record = json.load(stream)
            entry = (record["contentType"], base64.b64decode(record["body"]), record["savedAt"],
                     record.get("headers") or {})
        except (OSError, ValueError, KeyError):
            return None
        self._put_mem(path, entry)
        return entry

    def has_data(self):
        with self._lock:
            if self._has_data is not None:
                return self._has_data
            if any(key.startswith("/api/runs") for key in self._mem):
                self._has_data = True
                return True
        found = any(os.path.exists(self._file(key)) for key in ("/api/runs#part=live", "/api/runs"))
        with self._lock:
            self._has_data = found
        return found

    def _wait_for_path(self, path):
        with self._cv:
            while not self._closed and (
                self._inflight_path == path or any(item[0] == path for item in self._pending)
            ):
                self._cv.wait()

    def _run_worker(self):
        while True:
            with self._cv:
                while not self._pending and not self._closed:
                    self._cv.wait()
                if self._closed:
                    self._pending.clear()
                    self._cv.notify_all()
                    return
                job = self._pending.popleft()
                self._inflight_path = job[0]
            try:
                self._apply_job(*job)
            except Exception:
                pass
            with self._cv:
                self._inflight_path = None
                self._cv.notify_all()

    def _apply_job(self, path, content_type, body, headers, gzipped, delta, max_bytes):
        if gzipped:
            try:
                body = gzip.decompress(body)
            except (OSError, EOFError, zlib.error):
                return
            if max_bytes is not None and len(body) > max_bytes:
                return
        if not body:
            return
        if delta:
            existing = self._get_disk(path)
            if not existing:
                return
            _, cached_data, _, cached_headers = existing
            merged = runs_delta.apply_delta_bytes(cached_data, body, cached_headers.get("ETag"))
            if merged is None:
                return
            body = merged
        self._put_disk(path, content_type, body, headers)

    def put(self, path, content_type, body, headers=None):
        with self._cv:
            self._pending = collections.deque(item for item in self._pending if item[0] != path)
            while self._inflight_path == path:
                self._cv.wait()
        self._put_disk(path, content_type, body, headers)

    def put_async(self, path, content_type, body, headers=None, *, gzipped=False, delta=False, max_bytes=None):
        with self._cv:
            if self._closed:
                return
            if not delta:
                self._pending = collections.deque(item for item in self._pending if item[0] != path)
            self._pending.append((path, content_type, body, dict(headers or {}),
                                  bool(gzipped), bool(delta), max_bytes))
            if self._worker is None or not self._worker.is_alive():
                self._worker = threading.Thread(target=self._run_worker, daemon=True)
                self._worker.start()
            self._cv.notify_all()

    def get(self, path):
        """(content type, body, saved at, headers to replay), or None."""
        self._wait_for_path(path)
        with self._lock:
            entry = self._mem.get(path)
            if entry is not None:
                self._mem.move_to_end(path)
                return entry
        return self._get_disk(path)

    def flush(self, timeout=None):
        deadline = None if timeout is None else time.monotonic() + timeout
        with self._cv:
            while not self._closed and (self._pending or self._inflight_path is not None):
                if deadline is not None:
                    remaining = deadline - time.monotonic()
                    if remaining <= 0:
                        return False
                    self._cv.wait(remaining)
                else:
                    self._cv.wait()
            return True

    def clear(self):
        with self._cv:
            self._pending.clear()
            while self._inflight_path is not None:
                self._cv.wait()
            self._mem.clear()
            self._mem_bytes = 0
            self._has_data = False
        try:
            names = os.listdir(self.dir)
        except OSError:
            return
        for name in names:
            try:
                os.unlink(os.path.join(self.dir, name))
            except OSError:
                pass

    def close(self, timeout=5):
        with self._cv:
            self._closed = True
            self._pending.clear()
            worker = self._worker
            self._cv.notify_all()
        if worker is not None and worker.is_alive() and worker is not threading.current_thread():
            worker.join(timeout=timeout)


class Queue:
    """Requests held for a sleeping laptop, sent in order when it's back."""

    def __init__(self, path):
        self.path = path
        self._lock = threading.RLock()

    def items(self):
        try:
            with open(self.path) as stream:
                data = json.load(stream)
            return data if isinstance(data, list) else []
        except (OSError, ValueError):
            return []

    def _save(self, items):
        _write_atomic(self.path, (json.dumps(items, indent=2) + "\n").encode())

    @staticmethod
    def match(method, path):
        if method != "POST":
            return None
        for pattern, target, label in QUEUEABLE:
            found = pattern.match(path)
            if found:
                return target, (label % found[1]) if found.groups() else label
        return None

    def add(self, method, path, body):
        matched = self.match(method, path)
        if not matched or not isinstance(body, dict):
            return None
        if path == "/api/new-conversation":
            # A draft explicitly routed to this computer needs a live project check.
            if ("launchKey" in body or body.get("explicitDestination") is True
                    or body.get("launchAction", "start") != "start"):
                return None
        target, label = matched
        item = {"id": secrets.token_hex(6), "method": method, "path": path, "body": body,
                "target": target, "label": label, "createdAt": time.time(),
                "state": "waiting", "error": None}
        with self._lock:
            self._save(self.items() + [item])
        return item

    def edit(self, item_id, text):
        if not isinstance(text, str) or not text.strip():
            raise peer_link.LinkError(400, "Write something to send.")
        with self._lock:
            items = self.items()
            for item in items:
                if item["id"] == item_id:
                    key = next((k for k in TEXT_KEYS if isinstance(item["body"].get(k), str)), None)
                    if key is None:
                        raise peer_link.LinkError(409, "This item has no text to edit.")
                    item["body"][key] = text
                    item["state"], item["error"] = "waiting", None
                    self._save(items)
                    return item
        raise peer_link.LinkError(404, "That item already went or was deleted.")

    def delete(self, item_id):
        with self._lock:
            items = self.items()
            kept = [item for item in items if item["id"] != item_id]
            if len(kept) == len(items):
                raise peer_link.LinkError(404, "That item already went or was deleted.")
            self._save(kept)

    def drop_all(self):
        with self._lock:
            count = sum(1 for item in self.items())
            try:
                os.unlink(self.path)
            except FileNotFoundError:
                pass
            return count

    def flush(self, send):
        """Send waiting items in order with `send(method, path, body) -> status, data`.
        Stops at the first item the laptop can't take yet; a refusal marks the
        item failed and moves on, so one bad item doesn't block the rest."""
        sent = 0
        with self._lock:
            for item in self.items():
                if item["state"] != "waiting" or not self.match(item["method"], item["path"]):
                    continue
                try:
                    status, data = send(item["method"], item["path"], item["body"])
                except peer_link.LinkError:
                    break
                if status >= 500:
                    break
                items = self.items()
                if status < 400:
                    items = [other for other in items if other["id"] != item["id"]]
                    sent += 1
                else:
                    for other in items:
                        if other["id"] == item["id"]:
                            other["state"] = "failed"
                            other["error"] = (data or {}).get("error") or "Refused (%d)." % status
                self._save(items)
        return sent

    def public(self):
        return [{key: item.get(key) for key in ("id", "label", "target", "path", "createdAt", "state", "error")}
                | {"text": next((item["body"][k] for k in TEXT_KEYS if isinstance(item["body"].get(k), str)), None)}
                for item in self.items() if self.match(item["method"], item["path"])]


def _unused(sock):
    """True while a dialled tunnel has heard nothing, so it is still open and
    no stray bytes would land in front of the next response."""
    try:
        if isinstance(sock, ssl.SSLSocket) and sock.pending():
            return False
        if not select.select([sock], [], [], 0)[0]:
            return True
        sock.setblocking(False)
        try:
            sock.recv(1)
            return False
        except (ssl.SSLWantReadError, ssl.SSLWantWriteError, BlockingIOError):
            return True
        finally:
            sock.setblocking(True)
    except (OSError, ValueError):
        return False


class TunnelPool:
    """Tunnels to the other laptop's Orc, dialled before the switch needs them.

    `warm` keeps up to `size` ready for the next `max_age` seconds, and every
    borrow extends that, so the pool stays full while the switched window is in
    use and empties once nobody is switching. Only reads borrow: a pooled
    tunnel can be dead without knowing it, and a read can safely go again on a
    fresh one."""

    def __init__(self, link, size=POOL_SIZE, max_age=POOL_AGE, clock=time.monotonic):
        self.link = link
        self.size = size
        self.max_age = max_age
        self.clock = clock
        self._lock = threading.Lock()
        self._ready = []
        self._lent = {}
        self._dialling = 0
        self._wanted_until = 0.0
        self._generation = 0

    @property
    def generation(self):
        with self._lock:
            return self._generation

    def ready(self):
        with self._lock:
            return len(self._ready)

    def warm(self):
        with self._lock:
            self._wanted_until = self.clock() + self.max_age
        self._fill()

    def take(self):
        """A ready tunnel, or None when the caller should dial its own."""
        self.warm()
        while True:
            with self._lock:
                if not self._ready:
                    return None
                sock, dialled = self._ready.pop()
                fresh = self.clock() - dialled < self.max_age
                if fresh:
                    self._lent[sock] = self._generation
            if fresh and _unused(sock):
                return sock
            self.done(sock)
            _close(sock)

    def put(self, sock, generation=None):
        """Return an idle HTTP/1.1 keep-alive tunnel to the pool, or close it."""
        reusable = sock is not None and _unused(sock)
        now = self.clock()
        discarded = False
        with self._lock:
            lent_gen = self._lent.pop(sock, None)
            same_gen = (generation == self._generation) if generation is not None else (lent_gen == self._generation)
            if (reusable and same_gen and self.link.online
                    and self._wanted_until > 0 and len(self._ready) < self.size):
                self._wanted_until = max(self._wanted_until, now + self.max_age)
                self._ready.append((sock, now))
                return True
            discarded = lent_gen is not None
        if sock is not None:
            _close(sock)
        if discarded:
            self._fill()
        return False

    def done(self, sock):
        with self._lock:
            was_lent = self._lent.pop(sock, None) is not None
        if was_lent:
            self._fill()

    def prune(self):
        """Close tunnels nobody borrowed in time."""
        now = self.clock()
        with self._lock:
            stale = [sock for sock, dialled in self._ready if now - dialled >= self.max_age]
            self._ready = [(sock, dialled) for sock, dialled in self._ready if now - dialled < self.max_age]
        for sock in stale:
            _close(sock)

    def drain(self):
        """The other laptop went away: drop the pool and hang up borrowed
        tunnels, so a request on one fails over instead of waiting it out."""
        with self._lock:
            self._generation += 1
            ready, self._ready = self._ready, []
            lent, self._lent = list(self._lent), {}
            self._wanted_until = 0.0
        for sock, _ in ready:
            _close(sock)
        for sock in lent:
            try:
                sock.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass

    def _fill(self):
        with self._lock:
            if not self.link.online or self.clock() >= self._wanted_until:
                return
            need = self.size - len(self._ready) - len(self._lent) - self._dialling
            if need <= 0:
                return
            self._dialling += need
            gen = self._generation
        for _ in range(need):
            threading.Thread(target=self._dial, args=(gen,), daemon=True).start()

    def _dial(self, gen=0):
        try:
            sock = self.link.open_tunnel()
        except (peer_link.LinkError, OSError):
            sock = None
        with self._lock:
            self._dialling -= 1
            if (sock is not None and gen == self._generation and self.link.online
                    and self.clock() < self._wanted_until and len(self._ready) < self.size):
                self._ready.append((sock, self.clock()))
                sock = None
        if sock is not None:
            _close(sock)


def _close(sock):
    try:
        sock.close()
    except OSError:
        pass


class PortForwards:
    """Local loopback ports that tunnel to the linked laptop's worktree apps."""

    def __init__(self, link):
        self.link = link
        self._lock = threading.Lock()
        self._listeners = {}

    def local_port(self, peer_port):
        with self._lock:
            if peer_port in self._listeners:
                return self._listeners[peer_port].getsockname()[1]
            listener = socket.create_server(("127.0.0.1", 0))
            self._listeners[peer_port] = listener
        threading.Thread(target=self._accept, args=(listener, peer_port), daemon=True).start()
        return listener.getsockname()[1]

    def _accept(self, listener, peer_port):
        while True:
            try:
                client, _ = listener.accept()
            except OSError:
                return
            threading.Thread(target=self._serve, args=(client, peer_port), daemon=True).start()

    def _serve(self, client, peer_port):
        try:
            upstream = self.link.open_tunnel(peer_port)
        except (peer_link.LinkError, OSError):
            client.close()
            return
        peer_link.pipe(client, upstream)

    def close_all(self):
        with self._lock:
            listeners, self._listeners = self._listeners, {}
        for listener in listeners.values():
            listener.close()


class ViewProxy:
    def __init__(self, link, local_port, view_port, cache, queue, forwards, same_version=lambda: False,
                 view_id="1", is_combined=lambda: False, host_theme=lambda: None, host_plugins=lambda: None,
                 is_local_only=lambda: False):
        self.link = link
        self.view_id = view_id
        self.local_port = local_port
        self.view_port = view_port
        self.cache = cache
        self.queue = queue
        self.forwards = forwards
        self.same_version = same_version
        self.is_combined = is_combined
        self.is_local_only = is_local_only
        self.host_theme = host_theme
        self.host_plugins = host_plugins
        self.pool = TunnelPool(link)
        self.server = None
        self.error = None
        self._lock = threading.Lock()
        self._revalidate_lock = threading.Lock()
        self._revalidating = {}

    def peer_commit(self):
        version = (self.link.peer_hello or {}).get("version") or {}
        return str(version.get("commit") or "")

    def is_host_theme_plugin(self, plugin_id):
        if not plugin_id:
            return False
        plugins = self.host_plugins()
        if not isinstance(plugins, dict):
            return False
        host_fun = (self.host_theme() or {}).get("funMode") if isinstance(self.host_theme(), dict) else None
        for row in plugins.get("plugins") or []:
            if not isinstance(row, dict) or row.get("id") != plugin_id:
                continue
            if _is_theme_only_plugin(row):
                return True
            if host_fun and _is_theme_plugin(row) and (row.get("contributes") or {}).get("theme", {}).get("id") == host_fun:
                return True
        return False

    def warm(self, run_id=None):
        """Dial tunnels ahead and prefetch key shell/run reads in Combined mode."""
        self.pool.warm()
        if not self.is_combined() or not self.link.online:
            return
        self._maybe_revalidate("/", SHELL_FRESH_S)
        self._maybe_revalidate("/api/runs#part=live", PREFETCH_FRESH_S,
                               request_path="/api/runs", extra_headers={"X-Orc-Runs-Part": "live"})
        if isinstance(run_id, str) and RUN_ID_RE.fullmatch(run_id):
            self._maybe_revalidate("/api/runs/%s/chat" % quote(run_id, safe=""), PREFETCH_FRESH_S)

    def _maybe_revalidate(self, cache_key, fresh_s, request_path=None, extra_headers=None):
        cached = self.cache.get(cache_key)
        if cached is not None:
            saved_at = cached[2]
            saved_headers = cached[3]
            if time.time() - saved_at <= fresh_s:
                if cache_key != "/" or saved_headers.get(SHELL_COMMIT_HEADER) == self.peer_commit():
                    return
        self.revalidate_async(cache_key, request_path=request_path, extra_headers=extra_headers)

    def revalidate_async(self, cache_key, request_path=None, extra_headers=None):
        """Refresh one cached GET entry from the peer in the background."""
        if not self.link.online:
            return
        with self._revalidate_lock:
            if cache_key in self._revalidating:
                return
            self._revalidating[cache_key] = threading.Event()
        target_path = request_path or cache_key.split("#part=", 1)[0]
        threading.Thread(
            target=self._revalidate_worker,
            args=(cache_key, target_path, dict(extra_headers or {})),
            daemon=True,
        ).start()

    def _revalidate_worker(self, cache_key, target_path, extra_headers):
        sock = None
        conn = None
        reusable = False
        try:
            peer = self.link.peer()
            if not peer or not self.link.online:
                return
            port = peer.get("orcPort")
            gen = self.pool.generation
            sock = self.pool.take()
            if sock is None:
                sock = self.link.open_tunnel()
            conn = http.client.HTTPConnection("127.0.0.1", port, timeout=15)
            conn.sock = sock
            conn.putrequest("GET", target_path, skip_host=True, skip_accept_encoding=True)
            conn.putheader("Host", "127.0.0.1:%d" % port)
            conn.putheader(LINKED_HEADER, "1")
            conn.putheader("Accept-Encoding", "gzip")
            for name, value in extra_headers.items():
                conn.putheader(name, value)
            conn.endheaders()
            response = conn.getresponse()
            body = response.read()
            reusable = (not response.will_close and response.version == 11
                        and response.isclosed() and conn.sock is sock)
            if response.status != 200 or not body:
                return
            encoding = (response.getheader("Content-Encoding") or "").strip().lower()
            if encoding == "gzip":
                try:
                    body = gzip.decompress(body)
                except (OSError, EOFError, zlib.error):
                    return
            limit = BODY_LIMIT if "X-Orc-Runs-Part" in extra_headers else CACHE_LIMIT
            if len(body) > limit:
                return
            content_type = response.getheader("Content-Type") or "application/octet-stream"
            saved = {name: response.getheader(name) for name in REPLAYED_HEADERS
                     if response.getheader(name) is not None}
            if cache_key == "/":
                saved[SHELL_COMMIT_HEADER] = self.peer_commit()
            self.cache.put(cache_key, content_type, body, saved)
        except (OSError, http.client.HTTPException, peer_link.LinkError):
            reusable = False
        finally:
            if conn is not None:
                if reusable and sock is not None:
                    conn.sock = None
                    conn.close()
                    self.pool.put(sock, generation=gen)
                else:
                    conn.close()
                    if sock is not None:
                        self.pool.done(sock)
            elif sock is not None:
                self.pool.done(sock)
                _close(sock)
            with self._revalidate_lock:
                self._revalidating.pop(cache_key).set()

    def arrival_cache(self, key, max_age):
        """Join a hover prefetch only when there is no usable copy yet."""
        with self._revalidate_lock:
            pending = self._revalidating.get(key)
        cached = self.cache.get(key)
        if pending and (not cached or time.time() - cached[2] > max_age
                        or (key == "/" and cached[3].get(SHELL_COMMIT_HEADER) != self.peer_commit())):
            # A stuck preload must not stall the foreground request.
            if pending.wait(timeout=PREFETCH_JOIN_S):
                cached = self.cache.get(key)
        return cached

    def sync(self, want):
        with self._lock:
            if want and self.server is None:
                try:
                    self.server = ThreadingHTTPServer(("127.0.0.1", self.view_port), _ViewHandler)
                except OSError as exc:
                    self.error = "could not listen on port %d: %s" % (self.view_port, exc.strerror or exc)
                    return
                self.error = None
                self.server.daemon_threads = True
                self.server.view = self
                self.view_port = self.server.server_address[1]
                threading.Thread(target=self.server.serve_forever, daemon=True).start()
            elif not want and self.server is not None:
                server, self.server = self.server, None
                server.shutdown()
                server.server_close()
                self.pool.drain()
                self.cache.close()

    def base_url(self):
        return "http://127.0.0.1:%d/" % self.view_port


class Views:
    """One switch window per linked laptop, each with its own loopback port,
    saved pages and send queue under `directory/peers/<id>/`."""

    def __init__(self, link, local_port, first_port, directory, same_version=lambda handle: False,
                 is_combined=lambda: False, host_theme=lambda: None, host_plugins=lambda: None,
                 is_local_only=lambda: False):
        self.link = link
        self.local_port = local_port
        self.first_port = first_port
        self.dir = directory
        self.same_version = same_version
        self.is_combined = is_combined
        self.is_local_only = is_local_only
        self.host_theme = host_theme
        self.host_plugins = host_plugins
        self._views = {}
        self._lock = threading.Lock()

    def _dir(self, fingerprint):
        return os.path.join(self.dir, "peers", peer_link.peer_id(fingerprint))

    def get(self, fingerprint):
        return self._views.get(fingerprint)

    def all(self):
        return list(self._views.values())

    def _adopt_single_link_files(self, peers):
        """A laptop that held one link kept its saved pages and unsent
        messages beside state.json; they belong to that one laptop."""
        if not peers:
            return
        home = self._dir(peers[0]["fingerprint"])
        for name in ("queue.json", "cache"):
            old, new = os.path.join(self.dir, name), os.path.join(home, name)
            if os.path.exists(old) and not os.path.exists(new):
                os.makedirs(home, mode=0o700, exist_ok=True)
                os.replace(old, new)

    def _make(self, peer, taken):
        handle = self.link.of(peer["fingerprint"])
        port = peer.get("viewPort")
        if port is None:
            port = self.first_port if self.first_port not in taken else 0
        home = self._dir(peer["fingerprint"])
        return ViewProxy(handle, self.local_port, port, Cache(os.path.join(home, "cache")),
                         Queue(os.path.join(home, "queue.json")), PortForwards(handle),
                         same_version=functools.partial(self.same_version, handle), view_id=handle.id,
                         is_combined=self.is_combined, host_theme=self.host_theme,
                         host_plugins=self.host_plugins, is_local_only=self.is_local_only)

    def sync(self):
        """Open a window for every linked laptop and close the others."""
        peers = self.link.peers()
        with self._lock:
            self._adopt_single_link_files(peers)
            wanted = {peer["fingerprint"] for peer in peers}
            for fingerprint in [found for found in self._views if found not in wanted]:
                self._close(self._views.pop(fingerprint))
            taken = {peer.get("viewPort") for peer in peers}
            for peer in peers:
                view = self._views.get(peer["fingerprint"])
                if view is None:
                    view = self._views[peer["fingerprint"]] = self._make(peer, taken)
                    taken.add(view.view_port)
                if view.server is not None:
                    continue
                view.sync(True)
                if view.server is None and view.view_port not in (0, self.first_port):
                    # Another program took the port this window had last time.
                    view.view_port = 0
                    view.sync(True)
                if view.server is not None and peer.get("viewPort") != view.view_port:
                    self.link.update_peer(peer["fingerprint"], viewPort=view.view_port)

    @staticmethod
    def _close(view):
        view.forwards.close_all()
        view.pool.drain()
        view.cache.close()
        threading.Thread(target=view.sync, args=(False,), daemon=True).start()

    def drop(self, fingerprint):
        """Delete everything kept for a laptop that is no longer linked.
        Returns how many unsent items went with it."""
        with self._lock:
            view = self._views.pop(fingerprint, None)
        if view is not None:
            self._close(view)
        home = self._dir(fingerprint)
        dropped = Queue(os.path.join(home, "queue.json")).drop_all()
        shutil.rmtree(home, ignore_errors=True)
        return dropped


def _copy_body(handler, response):
    """Finish the headers and pass the body on as it arrives, so an event
    stream reaches the page as it is sent."""
    if response.length is not None:
        remaining = response.length
        handler.send_header("Content-Length", str(remaining))
        handler.end_headers()
        while remaining > 0:
            chunk = response.read(min(65536, remaining))
            if not chunk:
                handler.close_connection = True
                return
            handler.wfile.write(chunk)
            remaining -= len(chunk)
        handler.wfile.flush()
        return
    handler.send_header("Transfer-Encoding", "chunked")
    handler.end_headers()
    while True:
        chunk = response.read1(65536)
        if not chunk:
            break
        handler.wfile.write(b"%x\r\n%s\r\n" % (len(chunk), chunk))
        handler.wfile.flush()
    handler.wfile.write(b"0\r\n\r\n")
    handler.wfile.flush()


def _without_cookies(header, names):
    kept = [part.strip() for part in header.split(";")
            if part.strip() and part.strip().partition("=")[0] not in names]
    return "; ".join(kept)


def _is_sandboxed_response(response):
    csp = response.getheader("Content-Security-Policy") or ""
    return any(part.strip() == "sandbox" or part.strip().startswith("sandbox ")
               for part in csp.split(";"))


def _is_active_content_type(content_type):
    ctype = (content_type or "").split(";", 1)[0].strip().lower()
    return ctype in ("text/html", "image/svg+xml", "application/xhtml+xml",
                     "text/xml", "application/xml") or ctype.endswith("+xml")


def relay_from_phone(handler, view, public_origin, keep_out=(), private_cookies=(), *,
                     upstream_path=None, sandbox_redirect=None, extra_headers=None,
                     require_sandbox_for_active=False):
    """Answer a phone's request with a linked laptop's, through that laptop's
    view, so the phone gets the forwarding, saved copy and send queue a
    desktop window gets. `public_origin` is the phone's address, mapped to the
    view's own origin on the way in and back on the way out. Headers named in
    `keep_out` and the cookies in `private_cookies` stay on this laptop."""
    own = view.base_url().rstrip("/")
    try:
        length = int(handler.headers.get("Content-Length") or 0)
    except ValueError:
        length = 0
    if length > BODY_LIMIT:
        handler.close_connection = True
        return _send_json(handler, 413, {"error": "Request too large."})
    body = handler.rfile.read(length) if length > 0 else b""
    if handler.headers.get("Upgrade"):
        return _send_json(handler, 403, {"error": "Open a linked laptop's terminals on that laptop."})
    dropped = {name.lower() for name in keep_out} | {"host", PHONE_HEADER.lower(), "x-forwarded-for"}
    headers = []
    for name, value in handler.headers.items():
        lower = name.lower()
        if lower in HOP_HEADERS or lower in dropped:
            continue
        if lower == "cookie":
            value = _without_cookies(value, set(private_cookies))
            if not value:
                continue
        if public_origin and lower in ("origin", "referer") and value.startswith(public_origin):
            value = own + value[len(public_origin):]
        headers.append((name, value))
    headers += [("Host", "127.0.0.1:%d" % view.view_port), (PHONE_HEADER, "1"),
                ("Content-Length", str(len(body)))]
    conn = http.client.HTTPConnection("127.0.0.1", view.view_port, timeout=300)
    try:
        conn.putrequest(handler.command, upstream_path or handler.path,
                        skip_host=True, skip_accept_encoding=True)
        for name, value in headers:
            conn.putheader(name, value)
        conn.endheaders(body or None)
        response = conn.getresponse()
    except (OSError, http.client.HTTPException) as exc:
        conn.close()
        return _send_json(handler, 502, {"error": "Couldn't reach the linked laptop: %s" % exc})
    try:
        if sandbox_redirect and response.status == 200 and _is_sandboxed_response(response):
            handler.send_response(307)
            handler.send_header("Location", sandbox_redirect)
            handler.send_header("Cache-Control", "no-store")
            handler.send_header("Vary", "Sec-Fetch-Dest, Sec-Fetch-Site")
            handler.send_header("Content-Length", "0")
            handler.end_headers()
            return
        if (require_sandbox_for_active and response.status in (200, 206)
                and _is_active_content_type(response.getheader("Content-Type"))
                and not _is_sandboxed_response(response)):
            handler.send_response(404)
            handler.send_header("Content-Length", "0")
            handler.end_headers()
            return
        overridden = {k.lower() for k in (extra_headers or {})}
        handler.send_response(response.status, response.reason)
        for name, value in response.getheaders():
            lower = name.lower()
            if lower in HOP_HEADERS or lower in GENERATED_HEADERS or lower in overridden:
                continue
            if public_origin and lower == "location" and value.startswith(own):
                value = public_origin + value[len(own):]
            handler.send_header(name, value)
        for name, value in (extra_headers or {}).items():
            handler.send_header(name, value)
        if handler.command == "HEAD" or response.status in (204, 304) or 100 <= response.status < 200:
            handler.send_header("Content-Length", "0")
            handler.end_headers()
        else:
            _copy_body(handler, response)
    except OSError:
        handler.close_connection = True
    finally:
        conn.close()


def _send_json(handler, status, data):
    body = json.dumps(data).encode()
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json; charset=utf-8")
    handler.send_header("Content-Length", str(len(body)))
    handler.send_header("Cache-Control", "no-store")
    handler.end_headers()
    if handler.command != "HEAD":
        handler.wfile.write(body)


LOCAL_ONLY_HINT = "Turn off Hide other computers in the computer menu to open another computer."


class _ViewHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *args):
        pass

    @property
    def view(self):
        return self.server.view

    def do_GET(self):
        self._handle()

    do_POST = do_PUT = do_PATCH = do_DELETE = do_HEAD = do_OPTIONS = do_GET

    def _body(self):
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        if length > BODY_LIMIT:
            raise peer_link.LinkError(413, "Request too large.")
        return self.rfile.read(length) if length > 0 else b""

    def _json(self, status, data):
        _send_json(self, status, data)

    def _handle(self):
        path = urlsplit(self.path).path
        try:
            body = self._body()
        except peer_link.LinkError as exc:
            self.close_connection = True
            return self._json(exc.status, {"error": str(exc)})
        if self.headers.get(PHONE_HEADER):
            name = (self.view.link.peer() or {}).get("name") or "the other laptop"
            return self._json(409, {"error": "Confirm %s in Account & devices and open it directly in Orc Connect." % name})
        if path == "/api/link" or path.startswith("/api/link/"):
            return self._relay_local(body, view=True)
        # The desktop can reopen an old view URL even without a switch ticket.
        if self.view.is_local_only():
            if self.command == "GET" and (path == "/" or self.headers.get("Sec-Fetch-Dest") == "document"):
                self.send_response(302)
                self.send_header("Location", f"http://127.0.0.1:{self.view.local_port}/?orc-local-only=1#new")
                self.send_header("Cache-Control", "no-store")
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            return self._json(409, {"error": LOCAL_ONLY_HINT})
        combined = self.view.is_combined()
        if combined:
            if path == "/api/theme" and self.command in ("GET", "HEAD", "POST"):
                return self._relay_local(body)
            if path == "/app-plugin-themes.css" and self.command in ("GET", "HEAD"):
                return self._relay_local(body)
            if self.command in ("GET", "HEAD") and path.startswith("/app-plugin-assets/"):
                plugin_id = path[len("/app-plugin-assets/"):].split("/", 1)[0]
                if self.view.is_host_theme_plugin(plugin_id):
                    fallback = (404,) if self.view.link.online else ()
                    if self._relay_local(body, fallback_statuses=fallback):
                        return
            if path == "/api/app-plugins" and self.command == "POST":
                if self._maybe_post_host_theme_plugin(body):
                    return
        # The QA window reads the mark too: it reaches the app it tests
        # through the link, not this laptop's own localhost.
        is_shell = self.command == "GET" and (path == "/" or QA_PAGE.fullmatch(path))
        if is_shell and combined:
            transform = self._host_shell_transform
        elif is_shell:
            transform = _mark_view
        elif combined and self.command == "GET" and path == "/app-plugin-state.js":
            transform = lambda data: _apply_host_theme_js(
                data, self.view.host_plugins(), self.view.host_theme()
            )
        else:
            transform = None
        if self._loads_code(path) and self._page_code() == "here":
            # A page opened while the other laptop slept keeps running this
            # laptop's code after it wakes, so its modules and plugins match.
            return self._relay_local(body)
        if self.command in ("GET", "HEAD") and STATIC.match(path) and self.view.same_version():
            return self._relay_local(body)
        if self.command in ("GET", "HEAD") and path.startswith("/app-plugin-assets/") and self.view.same_version():
            fallback = (404,) if self.view.link.online else ()
            if self._relay_local(body, fallback_statuses=fallback):
                return
        # Each dial to a sleeping laptop can take seconds per host, and the page
        # loads dozens of files, so wait for the heartbeat to see it back.
        if not self.view.link.online:
            return self._offline(path, body)
        if combined and self.command == "GET" and self._maybe_serve_combined_cache(path):
            return
        preview = re.fullmatch(r"/runs/([^/]+)/preview", path)
        if preview and self.command == "GET":
            return self._preview(preview[1])
        qa_app = re.fullmatch(r"/runs/([^/]+)/qa-app", path)
        if qa_app and self.command == "GET":
            return self._qa_app(qa_app[1])
        if self.headers.get("Upgrade", "").lower() == "websocket":
            return self._upgrade(body)
        peer = self.view.link.peer()
        if not peer:
            return self._offline(path, body)
        port = peer.get("orcPort")
        pool = self.view.pool
        can_pool = self.command in ("GET", "HEAD")
        if can_pool:
            pooled = pool.take()
            if pooled is not None:
                if self._forward(pooled, port, body, cache=True, transform=transform, retry=True, pool=pool):
                    return
            gen = pool.generation
            try:
                upstream = self.view.link.open_tunnel()
            except peer_link.LinkError:
                return self._offline(path, body)
            self._forward(upstream, port, body, cache=True, transform=transform, pool=pool, pool_generation=gen)
            return
        try:
            upstream = self.view.link.open_tunnel()
        except peer_link.LinkError:
            return self._offline(path, body)
        self._forward(upstream, port, body, cache=True, transform=transform)

    def _host_shell_transform(self, data):
        return _mark_view(_apply_host_theme_html(
            data, self.view.host_theme(), self.view.host_plugins()
        ))

    def _arrival_read(self):
        if self.headers.get(ARRIVAL_HEADER) != "1" or self.headers.get(PHONE_HEADER):
            return False
        if self.path == "/api/runs":
            return self.headers.get("X-Orc-Runs-Part") == "live"
        chat = re.fullmatch(r"/api/runs/([^/]+)/chat", self.path)
        return bool(chat and RUN_ID_RE.fullmatch(chat[1]))

    def _maybe_serve_combined_cache(self, path):
        """Serve cached shell or fresh/SWR API reads immediately in Combined mode."""
        # WebKit adds no-cache to fetch(no-store). Only the two initial
        # reads opt into the peer cache independently of the HTTP cache.
        arrival = self._arrival_read()
        cc = (self.headers.get("Cache-Control") or "").lower()
        pragma = (self.headers.get("Pragma") or "").lower()
        if self.headers.get(REFRESH_HEADER) == "1" or (not arrival and ("no-cache" in cc or "no-cache" in pragma)):
            return False
        if path == "/":
            cached = self.view.arrival_cache("/", SHELL_MAX_AGE_S)
            if not cached:
                return False
            content_type, data, saved_at, saved = cached
            if saved.get(SHELL_COMMIT_HEADER) != self.view.peer_commit():
                return False
            age = time.time() - saved_at
            stale = age > SHELL_FRESH_S
            if stale:
                if age > SHELL_MAX_AGE_S:
                    return False
                self.view.revalidate_async("/")
            rendered = self._host_shell_transform(data)
            self.send_response(200)
            self.send_header("Set-Cookie", "%s=there; Path=/; HttpOnly; SameSite=Strict" % self._code_cookie())
            self.send_header("Content-Type", content_type or "text/html; charset=utf-8")
            self.send_header("Cache-Control", "no-cache")
            self.send_header(CACHE_HEADER, "stale" if stale else "hit")
            if stale:
                self.send_header(STALE_HEADER, "1")
            self.send_header("Content-Length", str(len(rendered)))
            self.end_headers()
            self.wfile.write(rendered)
            self.wfile.flush()
            return True
        if NEVER_CACHE.search(path) or OWN_CODE_OFFLINE.match(path):
            return False
        want_swr = arrival or self.headers.get(SWR_HEADER) == "1"
        cache_key = self._cache_key()
        cached = (self.view.arrival_cache(cache_key, SWR_MAX_AGE_S) if arrival
                  else self.view.cache.get(cache_key))
        if not cached:
            return False
        content_type, data, saved_at, saved = cached
        age = time.time() - saved_at
        is_fresh = age <= ONLINE_CACHE_FRESH_S
        if not is_fresh and not (want_swr and age <= SWR_MAX_AGE_S):
            return False
        stale = not is_fresh
        # The arriving page follows up itself, using the chat cursor.
        if stale and not arrival:
            extra = {}
            part = self.headers.get("X-Orc-Runs-Part")
            if part:
                extra["X-Orc-Runs-Part"] = part
            self.view.revalidate_async(cache_key, request_path=self.path, extra_headers=extra)
        unchanged = (saved.get("ETag") is not None
                     and self.headers.get("If-None-Match") == saved["ETag"])
        self.send_response(304 if unchanged else 200)
        self.send_header("Content-Type", content_type)
        self.send_header("Cache-Control", "no-store")
        for name, value in saved.items():
            if name != SHELL_COMMIT_HEADER:
                self.send_header(name, value)
        self.send_header(CACHE_HEADER, "stale" if stale else "hit")
        if stale:
            self.send_header(STALE_HEADER, "1")
        self.send_header("Content-Length", "0" if unchanged else str(len(data)))
        self.end_headers()
        if not unchanged:
            self.wfile.write(data)
            self.wfile.flush()
        return True

    def _maybe_post_host_theme_plugin(self, body):
        """Route theme-only plugin mutations to the host in Combined mode."""
        try:
            data = json.loads(body or b"{}")
        except ValueError:
            return False
        if not isinstance(data, dict):
            return False
        action = data.get("action")
        identifier = data.get("id")
        if action not in HOST_THEME_ACTIONS or not isinstance(identifier, str):
            return False
        if not self.view.is_host_theme_plugin(identifier):
            return False
        try:
            sock = socket.create_connection(("127.0.0.1", self.view.local_port), timeout=15)
        except OSError:
            self._json(502, {"error": "The local Orc stopped answering."})
            return True
        conn = http.client.HTTPConnection("127.0.0.1", self.view.local_port, timeout=15)
        conn.sock = sock
        try:
            conn.putrequest("POST", "/api/app-plugins", skip_host=True, skip_accept_encoding=True)
            for name, value in self._rewrite_headers(self.view.local_port, self._own_origin()):
                conn.putheader(name, value)
            conn.putheader("Content-Length", str(len(body)))
            conn.endheaders(body or None)
            response = conn.getresponse()
            raw = response.read()
            status = response.status
            ctype = response.getheader("Content-Type") or "application/json"
        except (OSError, http.client.HTTPException) as exc:
            self._json(502, {"error": "The local Orc stopped answering: %s" % exc})
            return True
        finally:
            conn.close()
        if status == 200:
            try:
                host_state = json.loads(raw)
            except ValueError:
                host_state = None
            if isinstance(host_state, dict):
                cached_peer = self.view.cache.get("/api/app-plugins")
                peer_state = None
                if cached_peer:
                    try:
                        peer_state = json.loads(cached_peer[1])
                    except (ValueError, TypeError):
                        peer_state = None
                if not isinstance(peer_state, dict):
                    peer_state = host_state
                merged = _merge_host_themes(peer_state, host_state, self.view.host_theme())
                self._json(200, merged)
                return True
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)
        return True

    def _rewrite_headers(self, port, origin_from):
        headers = []
        target = "http://127.0.0.1:%d" % port
        req_path = urlsplit(self.path).path
        merge_plugins = (self.view.is_combined() and self.command == "GET" and req_path == "/api/app-plugins")
        host_fp = (_host_theme_fingerprint(self.view.host_theme(), self.view.host_plugins())
                   if merge_plugins else None)
        for name, value in self.headers.items():
            lower = name.lower()
            if lower in HOP_HEADERS or lower == "host":
                continue
            if lower == "if-none-match" and host_fp is not None:
                stripped = _split_etag(value, host_fp)
                if stripped is None:
                    continue
                value = stripped
            if lower in ("origin", "referer") and value.startswith(origin_from):
                value = target + value[len(origin_from):]
            headers.append((name, value))
        headers.append(("Host", "127.0.0.1:%d" % port))
        headers.append((LINKED_HEADER, "1"))
        return headers

    def _own_origin(self):
        return "http://127.0.0.1:%d" % self.view.view_port

    def _loads_code(self, path):
        return path != "/" and self.command in ("GET", "HEAD") and OWN_CODE_OFFLINE.match(path) is not None

    # Each page records whose code it runs, in a cookie named for this window's
    # port, since cookies are shared by every port on 127.0.0.1. Its later
    # script, style and plugin requests then come from the same Orc after the
    # other laptop falls asleep or wakes.
    def _code_cookie(self):
        return "orc-view-code-%d" % self.view.view_port

    def _page_code(self):
        cookie = http.cookies.SimpleCookie()
        try:
            cookie.load(self.headers.get("Cookie") or "")
        except http.cookies.CookieError:
            return None
        found = cookie.get(self._code_cookie())
        return found.value if found else None

    def _forward(self, sock, port, body, cache=False, transform=None, extra=(), retry=False,
                 pool=None, pool_generation=None, fallback_statuses=()):
        """Send the request down `sock` and relay the answer. With `retry`, a
        tunnel that fails before answering returns False and sends nothing, so
        the caller can go again on a fresh one."""
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=300)
        conn.sock = sock
        try:
            conn.putrequest(self.command, self.path, skip_host=True, skip_accept_encoding=True)
            for name, value in [*self._rewrite_headers(port, self._own_origin()), *extra]:
                conn.putheader(name, value)
            conn.putheader("Content-Length", str(len(body)))
            conn.endheaders(body or None)
            response = conn.getresponse()
        except (OSError, http.client.HTTPException) as exc:
            conn.close()
            if pool is not None:
                pool.done(sock)
            if retry or fallback_statuses:
                return False
            self._json(502, {"error": "The other laptop stopped answering: %s" % exc})
            return True
        if fallback_statuses and response.status in fallback_statuses:
            conn.close()
            if pool is not None:
                pool.done(sock)
            return False
        reusable = False
        try:
            self._send_response(response, port, cache, transform)
            reusable = (pool is not None and not response.will_close and response.version == 11
                        and response.isclosed() and conn.sock is sock)
        except OSError:
            self.close_connection = True
            reusable = False
        finally:
            if reusable:
                conn.sock = None
                conn.close()
                pool.put(sock, generation=pool_generation)
            else:
                conn.close()
                if pool is not None:
                    pool.done(sock)
        return True

    def _cache_key(self):
        """The run list's live and settled parts share a path and differ by
        header, so each part is saved under its own key."""
        part = self.headers.get("X-Orc-Runs-Part")
        return self.path + "#part=" + part if part else self.path

    def _cache_limit(self):
        # A busy machine's settled part runs to several MB, and an offline
        # live part names a settled ETag that only the saved settled part can
        # answer, so run-list parts are saved up to the body limit.
        return BODY_LIMIT if self.headers.get("X-Orc-Runs-Part") else CACHE_LIMIT

    def _begin_response(self, response, port, transform, drop_encoding=False, override_etag=None):
        source = "http://127.0.0.1:%d" % port
        self.send_response(response.status, response.reason)
        if transform is not None:
            self.send_header("Set-Cookie", "%s=%s; Path=/; HttpOnly; SameSite=Strict" % (
                self._code_cookie(), "here" if transform is _mark_asleep_view else "there"))
        for name, value in response.getheaders():
            lower = name.lower()
            if lower in HOP_HEADERS or lower in GENERATED_HEADERS or (drop_encoding and lower == "content-encoding"):
                continue
            if lower == "etag" and override_etag is not None:
                value = override_etag
            if lower == "location" and value.startswith(source):
                value = self._own_origin() + value[len(source):]
            self.send_header(name, value)
        if override_etag is not None and not response.getheader("ETag"):
            self.send_header("ETag", override_etag)

    def _send_response(self, response, port, cache, transform):
        req_path = urlsplit(self.path).path
        content_type = response.getheader("Content-Type") or ""
        encoding = (response.getheader("Content-Encoding") or "").strip().lower()
        is_gzip = encoding == "gzip"
        cacheable_encoding = encoding in ("", "identity", "gzip")
        combined = self.view.is_combined()
        merge_plugins = (combined and cache and self.command == "GET" and req_path == "/api/app-plugins"
                         and response.status in (200, 304) and cacheable_encoding)
        host_fp = (_host_theme_fingerprint(self.view.host_theme(), self.view.host_plugins())
                   if merge_plugins else None)
        cache_shell = (combined and cache and self.command == "GET" and req_path == "/"
                       and response.status == 200 and cacheable_encoding and transform is not None
                       and transform is not _mark_asleep_view)
        should_cache = (transform is None and cache and cacheable_encoding
                        and self.command == "GET" and response.status == 200
                        and not NEVER_CACHE.search(req_path)
                        and not OWN_CODE_OFFLINE.match(req_path)
                        and (response.length or 0) <= self._cache_limit()
                        and response.length is not None)
        whole = transform is not None or should_cache or merge_plugins
        no_body = self.command == "HEAD" or response.status in (204, 304) or 100 <= response.status < 200
        if no_body:
            override_etag = (_tag_etag(response.getheader("ETag"), host_fp)
                             if merge_plugins and response.status == 304 else None)
            self._begin_response(response, port, transform, override_etag=override_etag)
            self.send_header("Content-Length", "0")
            self.end_headers()
            response.read()
            return
        if whole:
            raw_data = response.read()
            data = raw_data
            drop_encoding = False
            raw_shell = None
            override_etag = None
            if merge_plugins:
                plain = raw_data
                if is_gzip:
                    try:
                        plain = gzip.decompress(raw_data)
                    except (OSError, EOFError, zlib.error):
                        plain = None
                if plain is not None:
                    try:
                        peer_state = json.loads(plain)
                    except (ValueError, TypeError):
                        peer_state = None
                    if isinstance(peer_state, dict):
                        self.view.cache.put_async("/api/app-plugins", content_type, plain, {})
                        merged = _merge_host_themes(peer_state, self.view.host_plugins(), self.view.host_theme())
                        data = json.dumps(merged).encode("utf-8")
                        drop_encoding = is_gzip
                        base_etag = response.getheader("ETag")
                        if base_etag:
                            override_etag = _tag_etag(base_etag, host_fp)
                        else:
                            override_etag = 'W/"%s"' % hashlib.sha256(data).hexdigest()[:16]
            elif transform is not None:
                if is_gzip:
                    try:
                        plain = gzip.decompress(raw_data)
                    except (OSError, EOFError, zlib.error):
                        pass
                    else:
                        if cache_shell and plain:
                            raw_shell = plain
                        data = transform(plain)
                        drop_encoding = True
                else:
                    if cache_shell and raw_data:
                        raw_shell = raw_data
                    data = transform(raw_data)
            self._begin_response(response, port, transform, drop_encoding=drop_encoding, override_etag=override_etag)
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            self.wfile.flush()
            if raw_shell is not None:
                self.view.cache.put_async(
                    "/", content_type or "text/html; charset=utf-8", raw_shell,
                    {SHELL_COMMIT_HEADER: self.view.peer_commit()},
                )
            if should_cache and raw_data:
                saved = {name: response.getheader(name) for name in REPLAYED_HEADERS
                         if response.getheader(name) is not None}
                self.view.cache.put_async(
                    self._cache_key(), content_type, raw_data, saved,
                    gzipped=is_gzip,
                    delta=response.getheader(runs_delta.DELTA_RESPONSE_HEADER) == "1",
                    max_bytes=self._cache_limit(),
                )
            return
        self._begin_response(response, port, transform)
        _copy_body(self, response)

    def _relay_local(self, body, view=False, transform=None, fallback_statuses=()):
        try:
            sock = socket.create_connection(("127.0.0.1", self.view.local_port), timeout=10)
        except OSError:
            if fallback_statuses:
                return False
            self._json(502, {"error": "The local Orc stopped answering."})
            return True
        if view and urlsplit(self.path).path in ("/api/link/transfer", "/api/link/launch"):
            # The local connection is quick, but a video can take longer to copy.
            sock.settimeout(300)
        extra = [(VIEW_HEADER, self.view.view_id)] if view else []
        return self._forward(sock, self.view.local_port, body, transform=transform, extra=extra,
                             fallback_statuses=fallback_statuses)

    def _upgrade(self, body):
        """Terminal WebSockets: send the request head, then copy raw bytes."""
        try:
            upstream = self.view.link.open_tunnel()
        except peer_link.LinkError as exc:
            return self._json(503, {"error": str(exc), "offline": True})
        port = self.view.link.peer().get("orcPort")
        head = "%s %s HTTP/1.1\r\n" % (self.command, self.path)
        for name, value in self.headers.items():
            lower = name.lower()
            if lower == "host":
                continue
            if lower == "origin" and value.startswith(self._own_origin()):
                value = "http://127.0.0.1:%d" % port + value[len(self._own_origin()):]
            head += "%s: %s\r\n" % (name, value)
        head += "Host: 127.0.0.1:%d\r\n\r\n" % port
        upstream.sendall(head.encode("latin-1") + body)
        self.wfile.flush()
        self.close_connection = True
        peer_link.pipe(self.connection, upstream)

    def _tunnelled(self, peer_path, missing):
        """(target, local port) for a port the other laptop shares at
        `peer_path`, or None once an error has been answered."""
        try:
            status, target = self.view.link.orc_request("GET", peer_path)
        except peer_link.LinkError as exc:
            self._json(503, {"error": str(exc), "offline": True})
            return None
        if status != 200 or not isinstance(target.get("port"), int):
            self._json(status if status >= 400 else 409, {"error": target.get("error") or missing})
            return None
        return target, self.view.forwards.local_port(target["port"])

    def _qa_app(self, run_id):
        """GET /runs/<id>/qa-app?url=: where this laptop reaches an app the
        run's QA window shows, as {"url"}, through its own tunnelled port.
        That port is on this laptop's loopback, so a phone can't use it."""
        if self.headers.get(PHONE_HEADER):
            return self._json(409, {"error": PHONE_QA_APP})
        url = (parse_qs(urlsplit(self.path).query).get("url") or [""])[0]
        found = self._tunnelled("/api/link/qa-target/%s?url=%s" % (quote(run_id, safe=""), quote(url, safe="")),
                                "That app isn't running for this run's QA.")
        if found:
            target, local = found
            scheme = "https" if target.get("scheme") == "https" else "http"
            self._json(200, {"url": "%s://127.0.0.1:%d%s" % (scheme, local, target.get("path") or "/")})

    def _preview(self, run_id):
        """Open a run's worktree app through its own tunnelled port."""
        query = parse_qs(urlsplit(self.path).query)
        found = self._tunnelled("/api/link/worktree-target/%s" % run_id, "This run has no worktree app.")
        if not found:
            return
        target, local = found
        path = (query.get("path") or [target.get("path") or "/"])[0]
        if not path.startswith("/"):
            path = "/" + path
        self.send_response(303)
        self.send_header("Location", "http://127.0.0.1:%d%s" % (local, path))
        self.send_header("Content-Length", "0")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()

    def _offline(self, path, body):
        """The other laptop is asleep: last-known pages, read-only, plus the queue."""
        name = (self.view.link.peer() or {}).get("name") or "The other laptop"
        if self.command == "POST":
            try:
                data = json.loads(body or b"{}")
            except ValueError:
                data = None
            item = self.view.queue.add(self.command, path, data)
            if item:
                return self._json(202, {"queued": True, "item": {"id": item["id"], "label": item["label"]},
                                        "ok": True})
            return self._json(503, {"error": "%s is asleep, so this can't be done right now." % name,
                                    "offline": True})
        if self.command in ("GET", "HEAD"):
            if path == "/":
                return self._relay_local(body, transform=_mark_asleep_view if self.command == "GET" else None)
            if self._loads_code(path):
                if self._page_code() == "there" and not self.view.same_version():
                    # A page from the other laptop's Orc, open when it fell
                    # asleep: this laptop's files would not fit it.
                    return self._json(503, {"error": "%s is asleep." % name, "offline": True})
                return self._relay_local(body)
            cached = self.view.cache.get(self._cache_key())
            if cached:
                content_type, data, saved_at, saved = cached
                unchanged = (saved.get("ETag") is not None
                             and self.headers.get("If-None-Match") == saved["ETag"])
                self.send_response(304 if unchanged else 200)
                self.send_header("Content-Type", content_type)
                for name, value in saved.items():
                    self.send_header(name, value)
                self.send_header("Content-Length", "0" if unchanged else str(len(data)))
                self.send_header("X-Orc-Link-Offline", "1")
                self.send_header("X-Orc-Link-Saved-At", str(int(saved_at)))
                self.end_headers()
                if self.command != "HEAD" and not unchanged:
                    self.wfile.write(data)
                return
        return self._json(503, {"error": "%s is asleep. Showing what it last sent." % name, "offline": True})
