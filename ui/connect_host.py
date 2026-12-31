"""One loopback ingress for cloudflared. No proxy path to the desktop server."""
import contextlib
import dataclasses
import http.client
import json
import re
import secrets
import socket
import subprocess
import threading
import time
from pathlib import Path
from urllib.parse import parse_qs, quote, unquote, urlencode, urlsplit

import connect_preview as preview
import device_sessions
import share_server
from connect_account import ORIGIN, Error
from connect_connector import Connector
from connect_mcp import Mcp

COOKIE = "__Host-orc"
PREVIEW_COOKIE = "__Host-preview"


# A vault's own app (app-plugins/vaults), which a phone opens from its home screen.
VAULT_APP_PATH = re.compile(r"/vault/[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?")
RUN_PAGE_PATH = re.compile(r"/runs/[A-Za-z0-9][A-Za-z0-9._-]{0,200}/.+")


def cookie(name, token, *, persistent=False):
    # The app can reopen for the lifetime of a Connect login. Each request
    # still needs the current device binding and a live lease.
    lifetime = "; Max-Age=2592000" if persistent else ""
    return f"{name}={token}; Path=/; HttpOnly; Secure; SameSite=Strict{lifetime}"


def cookie_value(headers, name):
    for part in (headers.get("Cookie") or "").split(";"):
        key, _, value = part.strip().partition("=")
        if key == name:
            return value
    return None


def return_path(candidate):
    """Where a phone goes once it is signed in: the page it asked for when
    that is one of Orc's own, else the start page."""
    def unsafe(text):
        return any(ord(char) < 32 or ord(char) == 127 or char == "\\" for char in unquote(text))

    if not isinstance(candidate, str):
        return "/"
    if VAULT_APP_PATH.fullmatch(candidate):
        return candidate
    if RUN_PAGE_PATH.fullmatch(candidate):
        parts = unquote(candidate.split("#", 1)[0].split("?", 1)[0]).split("/")[3:]
        if any(not part or part.startswith(".") for part in parts):
            return "/"
    elif candidate != "/" and not candidate.startswith("/#"):
        return "/"
    return "/" if unsafe(candidate) else quote(candidate, safe="/#?=&%:+,;@!$'()*-._~")


@dataclasses.dataclass
class Preview:
    target: preview.Target
    public_origin: str
    orc_origin: str
    last_used: float = dataclasses.field(default_factory=time.monotonic)

    def touch(self):
        self.last_used = time.monotonic()


class PrivateResponse:
    """The edge must never replay an authenticated response after revocation."""

    def send_header(self, keyword, value):
        if keyword.lower() not in ("cache-control", "cdn-cache-control", "cloudflare-cdn-cache-control"):
            super().send_header(keyword, value)

    def end_headers(self):
        if origin := getattr(self, "activity_origin", None):
            super().send_header("Access-Control-Allow-Origin", origin)
            super().send_header("Access-Control-Allow-Credentials", "true")
            super().send_header("Vary", "Origin")
        super().send_header("Cache-Control", "private, no-store")
        super().end_headers()


def delegate(handler, cls, server, method, *args):
    """Hand one parsed request to a narrow handler, with no second HTTP parser."""
    class Delegate(PrivateResponse, cls):
        pass
    view = Delegate.__new__(Delegate)
    view.__dict__.update(vars(handler), server=server)
    handler.close_connection = True
    view.close_connection = True
    getattr(view, method)(*args)


class Host:
    def __init__(self, root, runs, make_server, blocked_ports, provider, *, connector=None, clock=time.time):
        self.root, self.runs = Path(root), Path(runs)
        self.make_server, self.blocked_ports = make_server, blocked_ports
        self.connector = connector or Connector(self.root)
        self.clock = clock
        self.devices = self.root / "connect/devices.json"
        self.lock = threading.RLock()
        self.process = self.server = self.webhook = self.share_server = None
        self.monitor = self.metrics_port = None
        self.ready = True
        self.unready_since = None
        self.endpoints = {}
        self.until = 0
        self.live = {}
        self.peers = []
        self.connections = {}
        self.previews, self.preview_keys = {}, {}
        self.mcp = Mcp(self.root, provider)

    def running(self):
        return self.process is not None and self.process.poll() is None

    def online(self):
        return bool(self.account.state.get("remote") and self.running() and self.clock() < self.until)

    def phone_url(self):
        return "https://" + self.endpoints["phone"] if self.online() else None

    def laptops(self):
        return {"enabled": True, "eligible": False, "remote": True, "viewing": "self",
                "selfUrl": self.phone_url(), "selfName": self.account.status()["hostName"],
                "runList": "separate", "connect": True, "peers": self.peers, "queue": []}

    def wants(self, name):
        """Whether a channel should run. MCP follows its plugin: with that on, only
        an explicit off keeps a connected computer's clients away."""
        saved = self.account.state.get(name)
        if name == "mcp":
            return bool(self.account.state.get("remote") and saved is not False and self.mcp.provider())
        return saved is True

    def feature_on(self, name):
        return self.online() and self.wants(name)

    def may_notify(self, identifier):
        proof = self.live.get(identifier)
        return bool(self.feature_on("notifications") and proof and proof["until"] > self.clock() and self.matches(proof))

    def renew(self, lease, registration=None, *, monitor=False):
        with self.lock:
            if not self.account.state.get("remote") or self.account.stopped:
                raise Error("Remote access is off.")
            if lease["until"] <= self.clock():
                raise Error("This authorization expired.")
            if registration:
                self.stop()
                self.endpoints = registration["endpoints"]
                self.server = self.make_server(self)
                self.server.orc_remote_origin = "https://" + self.endpoints["phone"]
                self.server.connect = self
                try:
                    # Choose the child’s loopback address up front. A later local
                    # enrollment can then monitor it without interrupting access.
                    self.metrics_port = self.connector.metrics_port()
                    self.process = self.connector.launch(registration["token"], metrics=self.metrics_port)
                except BaseException:
                    self.server.server_close()
                    self.server = None
                    raise
                threading.Thread(target=self.server.serve_forever, daemon=True, name="connect-phone").start()
                threading.Thread(target=self._watchdog, args=(self.server,), daemon=True, name="connect-expiry").start()
            self.until = min(lease["until"], self.clock() + 55)
            if monitor and self.monitor is None and self.process:
                self.monitor = threading.Event()
                if registration:
                    self.ready = False
                    self.unready_since = self.clock()
                threading.Thread(target=self._monitor, args=(self.monitor, self.metrics_port),
                                 daemon=True, name="connect-readiness").start()
            self.peers = lease.get("peers", [])
            updated = {p["id"]: p for p in lease["devices"] if self.matches(p)}
            for key, old in list(self.live.items()):
                if old.get("binding") != updated.get(key, {}).get("binding"):
                    del self.live[key]
            self.expire()
            self.live = updated
            self.expire()
            if registration:
                if self.feature_on("sharing"):
                    self.feature("sharing", True)
            self.follow_mcp()

    def follow_mcp(self):
        """Start or stop MCP to match its plugin. Every renewal asks again, so a
        failure here never ends remote access."""
        if not self.feature_on("mcp"):
            if self.mcp.mcp:
                self.feature("mcp", False)
            self.mcp.error = None
        elif not self.mcp.running() and not (self.mcp.provider() or {}).get("installing"):
            with contextlib.suppress(ValueError, OSError):
                self.feature("mcp", True)

    def _monitor(self, stop, port):
        # The lease watchdog must still close live streams during a slow probe.
        while not stop.wait(5):
            connected = self.connector.connected(port)
            with self.lock:
                if self.monitor is not stop or not self.online():
                    return
                if not self.account.health.protects(self.account.state):
                    self.monitor = self.unready_since = None
                    self.ready = True
                    return
                if not self._sample(connected):
                    return

    def _sample(self, connected):
        if connected:
            self.account.health.tunnel.recovered(repaired=self.unready_since is not None and self.ready)
            self.ready = True
            self.unready_since = None
        elif self.unready_since is None:
            self.unready_since = self.clock()
        elif self.clock() - self.unready_since >= 30:
            self._lost_tunnel()
            return False
        return True

    def _lost_tunnel(self):
        if self.monitor and self.account.health.protects(self.account.state):
            self.account.health.tunnel.failed("Check your network and Account & devices. Orc will retry.")
        self.stop()
        self.account.wake.set()

    def _watchdog(self, server):
        while self.server is server:
            time.sleep(.5)
            with self.lock:
                if self.server is not server:
                    return
                if not self.online():
                    self._lost_tunnel()
                    return
                self.expire()

    def expire(self):
        for key, item in list(self.live.items()):
            if item["until"] <= self.clock():
                self.live.pop(key)
        for conn, (device, channel) in list(self.connections.items()):
            if device and device not in self.live:
                self._disconnect(conn)
        for key, (host, device, deadline, _) in list(self.preview_keys.items()):
            if self.clock() >= deadline or device not in self.live:
                self.preview_keys.pop(key, None)

    def matches(self, device):
        saved = self.account.state.get("approved", {}).get(device["id"])
        return bool(saved and saved["fingerprint"] == device["fingerprint"])

    def revoke(self, identifier):
        with self.lock:
            self.live.pop(identifier, None)
            self.expire()
            device_sessions.revoke(self.devices, identifier)

    def _disconnect(self, conn):
        with contextlib.suppress(OSError):
            conn.shutdown(socket.SHUT_RDWR)
        self.connections.pop(conn, None)

    def clear_devices(self):
        device_sessions.revoke_all(self.devices)

    def stop(self):
        with self.lock:
            if self.monitor:
                self.monitor.set()
                self.monitor = None
            self.ready = True
            self.metrics_port = self.unready_since = None
            self.until = 0
            self.live.clear()
            self.previews.clear()
            self.preview_keys.clear()
            for conn in list(self.connections):
                self._disconnect(conn)
            server, self.server = self.server, None
            process, self.process = self.process, None
            if process:
                process.terminate()
                try:
                    process.wait(timeout=2)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()
            if server:
                server.shutdown()
                server.server_close()
            if self.share_server:
                self.share_server.server_close()
                self.share_server = None
            self.mcp.stop()

    def feature(self, key, enabled):
        with self.lock:
            if enabled and not self.online():
                raise Error("Wait for this machine to reconnect.")
            if not enabled:
                for conn, (_, channel) in list(self.connections.items()):
                    if channel == key:
                        self._disconnect(conn)
            if key == "sharing":
                if self.share_server:
                    if not enabled:
                        self.shares.stop_all()
                    self.share_server.server_close()
                    self.share_server = None
                if enabled:
                    # Separate namespaces keep old public copies retired on upgrades.
                    self.shares = share_server.Store(self.root / "connect/shares" / self.endpoints["share"])
                    self.shares.prune()
                    self.share_server = share_server.make_server(self.shares, ("127.0.0.1", 0))
            elif key == "mcp":
                if enabled:
                    self.mcp.start("https://" + self.endpoints["mcp"])
                else:
                    self.mcp.stop()
            elif key == "previews" and not enabled:
                self.previews.clear()
                self.preview_keys.clear()

    def share_state(self, run_id):
        if not self.feature_on("sharing") or not self.share_server:
            return {"available": False, "share": None}
        found = self.shares.get(run_id)
        if found:
            found["url"] = "https://" + self.endpoints["share"] + found["path"]
        return {"available": True, "share": found}

    def share(self, run_id, stop=False):
        if not self.feature_on("sharing") or not self.share_server:
            raise Error("Enable public read-only plan links in Account & devices first.")
        if not isinstance(run_id, str) or not share_server.RUN_ID_RE.fullmatch(run_id):
            raise Error("Invalid run.")
        if stop:
            self.shares.stop(run_id)
            return self.share_state(run_id)
        folder = self.runs / run_id
        if not folder.is_dir() or folder.is_symlink():
            raise Error("Run not found.")
        meta = json.loads((folder / "meta.json").read_text())
        self.shares.share(run_id, folder, meta.get("title") or run_id)
        return self.share_state(run_id)

    def status(self):
        name = self.endpoints.get("mcp")
        enabled = self.wants("mcp")
        return {"eligible": True, "connected": self.online(), "host": name,
                "error": None if self.online() else "Confirm this computer in Account & devices.",
                "mcp": {"enabled": enabled, "running": enabled and self.online() and self.mcp.running(),
                        "error": self.mcp.error, "url": "https://" + name + "/mcp" if name else None}}

    def mcp_enable(self):
        self.account.action("mcp", {"enabled": True})

    def mcp_disable(self):
        self.account.action("mcp", {"enabled": False})

    def mcp_owner_code(self):
        if not self.feature_on("mcp"):
            raise Error("Enable private MCP first.")
        return self.mcp.owner_code("https://" + self.endpoints["mcp"])

    def hostname(self):
        if not self.online():
            raise Error("Confirm this computer in Account & devices.")
        return self.endpoints["webhook"]

    def _remember(self, handler, identifier, channel):
        with self.lock:
            if not self.online() or (identifier and identifier not in self.live):
                raise Error("Connect authorization expired.", 401)
            self.connections[handler.connection] = (identifier, channel)

    def authenticate(self, headers):
        token = cookie_value(headers, COOKIE)
        device = device_sessions.find(self.devices, token)
        if not device or not self.online() or not self.matches(device):
            return None
        proof = self.live.get(device["id"])
        if (proof and proof["until"] > self.clock() and proof["sid"] == device["sid"]
                and proof.get("binding") == device.get("binding")
                and device["account"] == self.account.state.get("userId")
                and device["host"] == self.account.state["registration"]["host"]):
            return device
        return None

    def enter(self, handler):
        if handler.command != "POST" or handler.headers.get("Origin") != ORIGIN:
            raise Error("Sign in through Orc Connect.", 403)
        length = int(handler.headers.get("Content-Length", "0"))
        if not 0 < length <= 4096:
            raise Error("Invalid sign-in.", 400)
        form = parse_qs(handler.rfile.read(length).decode())
        ticket = form.get("ticket", [""])[0]
        target = return_path(form.get("target", ["/"])[0])
        with self.account.lock:
            result = self.account.bound("redeem", ticket=ticket)
            device = result["device"]
            # A phone approved elsewhere can arrive before the next refresh.
            if not self.matches(device):
                self.account.renew()
            with self.lock:
                if (not self.online() or result["host"] != self.account.state["registration"]["host"]
                        or result["account"] != self.account.state["userId"] or result["until"] <= self.clock()
                        or not self.matches(device)):
                    raise Error("Approve this phone on this machine.", 403)
                self.live.pop(device["id"], None)
                self.expire()
                self.live[device["id"]] = dict(device, sid=result["sid"], until=result["until"])
                token = device_sessions.connect(self.devices, device, result["sid"], result["host"], result["account"])
        app = "OrcApp/" in handler.headers.get("User-Agent", "")
        handler._respond(303, extra_headers={"Location": target, "Set-Cookie": cookie(COOKIE, token, persistent=app),
                                            "Cache-Control": "no-store"})

    def open_preview(self, handler):
        if not self.feature_on("previews"):
            raise Error("Enable localhost previews on this machine.", 403)
        if handler.headers.get("Sec-Fetch-Site") != "same-origin":
            raise Error("Open this link from Orc.", 403)
        params = parse_qs(urlsplit(handler.path).query)
        target = preview.parse_local_target(params.get("url", [""])[0], self.blocked_ports())
        if not preview.is_target_reachable(target):
            raise Error("Start the preview on this machine.")
        with self.lock:
            names = self.endpoints.get("previews")
            if not names:
                self.account.wake.set()
                raise Error("Localhost previews are still starting. Try again in a moment.")
            name = next((n for n, item in self.previews.items() if item.target.key == target.key), None)
            if not name:
                name = next((n for n in names if n not in self.previews), None)
                if not name:
                    raise Error("Four previews are open. Turn previews off and on to clear them.")
                self.previews[name] = Preview(target, "https://" + name, self.phone_url())
            ticket = secrets.token_urlsafe(32)
            self.preview_keys[ticket] = (name, handler.orc_device["id"], self.clock() + 30, target.path)
        dest = "https://" + name + "/__orc_enter/" + ticket
        if params.get("format") == ["json"]:
            handler._respond(200, json.dumps({"url": dest}).encode(), "application/json", {"Cache-Control": "no-store"})
        else:
            handler._respond(303, extra_headers={"Location": dest, "Cache-Control": "no-store"})

    def preview(self, handler, name):
        entry = self.previews[name]
        with self.lock:
            if handler.path.startswith("/__orc_enter/"):
                value = self.preview_keys.pop(handler.path.split("/")[-1], None)
                if not value or value[0] != name or not isinstance(value[3], str) or self.clock() >= value[2] or value[1] not in self.live:
                    raise Error("Open this preview from Orc again.", 401)
                token = secrets.token_urlsafe(32)
                self.preview_keys[token] = (name, value[1], self.clock() + 3600, False)
                handler._respond(303, extra_headers={"Location": entry.public_origin + value[3],
                    "Set-Cookie": cookie(PREVIEW_COOKIE, token), "Referrer-Policy": "no-referrer", "Cache-Control": "no-store"})
                return
            session = cookie_value(handler.headers, PREVIEW_COOKIE)
            item = self.preview_keys.get(session)
            if not item or item[0] != name or item[3] or self.clock() >= item[2]:
                raise Error("Open this preview from Orc.", 401)
            self._remember(handler, item[1], "previews")
            # A single navigation after redemption has no referrer, to keep the ticket private.
            handler.connect_entry = item[3] is False
            if item[3] is False:
                self.preview_keys[session] = (*item[:3], None)
        delegate(handler, preview._ProxyHandler, handler.server, "forward", entry)

    def forward_mcp(self, handler):
        if not self.mcp.running() or not self.mcp.provider():
            raise Error("Private MCP is off.", 403)
        length = int(handler.headers.get("Content-Length", "0"))
        if length < 0 or length > 16 * 1024 * 1024:
            raise Error("Request too large.", 413)
        allowed = {"host", "authorization", "content-type", "accept", "origin", "mcp-protocol-version", "mcp-session-id"}
        headers = {k: v for k, v in handler.headers.items() if k.lower() in allowed}
        if handler.path.split("?", 1)[0] == "/consent":
            for cookie in handler.headers.get("Cookie", "").split(";"):
                if cookie.strip().startswith("orc_mcp_consent="):
                    headers["Cookie"] = cookie.strip()
                    break
            if "Sec-Fetch-Site" in handler.headers:
                headers["Sec-Fetch-Site"] = handler.headers["Sec-Fetch-Site"]
        connection = http.client.HTTPConnection("127.0.0.1", 4174, timeout=60)
        try:
            connection.request(handler.command, handler.path, handler.rfile.read(length), headers)
            response = connection.getresponse()
            handler.send_response(response.status)
            for k, v in response.getheaders():
                if k.lower() not in preview.HOP_HEADERS:
                    handler.send_header(k, v)
            handler.send_header("Connection", "close")
            handler.end_headers()
            while chunk := response.read1(65536):
                handler.wfile.write(chunk)
        finally:
            connection.close()

    def route(self, handler):
        """Only authenticated requests to the exact phone hostname enter Orc's handler."""
        names = handler.headers.get_all("Host", [])
        if not self.online() or len(names) != 1 or not handler.path.startswith("/"):
            raise Error("Connect is offline.", 403)
        name = names[0]
        if name == self.endpoints["share"] and self.feature_on("sharing") and self.share_server:
            self._remember(handler, None, "sharing")
            method = "do_GET" if handler.command in ("GET", "HEAD") else "_method_not_allowed"
            delegate(handler, self.share_server.RequestHandlerClass, self.share_server, method)
        elif name == self.endpoints["webhook"] and self.webhook and handler.command == "POST":
            self._remember(handler, None, "webhook")
            delegate(handler, self.webhook.RequestHandlerClass, self.webhook, "do_POST")
        elif name == self.endpoints["mcp"] and self.feature_on("mcp"):
            self._remember(handler, None, "mcp")
            self.forward_mcp(handler)
        elif name in self.previews and self.feature_on("previews"):
            self.preview(handler, name)
        elif name != self.endpoints["phone"]:
            raise Error("Unknown Connect address.", 403)
        elif handler.path == "/connect/enter":
            self.enter(handler)
        else:
            origin = handler.headers.get("Origin")
            # A Connect window may read only figures from a sibling in this
            # host's live account lease. The destination still checks its own
            # session cookie and device approval on every request.
            activity = (handler.command == "GET" and origin and origin.startswith("https://")
                        and any(peer.get("online") and peer.get("switchUrl") == origin + "/"
                                for peer in self.peers)
                        and re.fullmatch(r"/api/(?:runs\?part=activity|timings|costs|check-timings|year-in-review/usage\?year=[0-9]{4})",
                                         handler.path))
            if not activity and origin and origin != self.phone_url() and not (origin == "null" and handler.command == "GET"
                    and handler.path.startswith(handler.remote_file_prefix)):
                raise Error("Open this link from Orc.", 403)
            if (not activity and handler.headers.get("Sec-Fetch-Site") in ("cross-site", "same-site")
                    and (handler.command != "GET" or handler.path.startswith("/api/"))):
                raise Error("Open this link from Orc.", 403)
            handler.orc_device = self.authenticate(handler.headers)
            if not handler.orc_device:
                if handler.command != "GET" or handler.path.startswith("/api/"):
                    raise Error("Sign in and approve this phone.", 401)
                # The fragment is private to the browser. Preserve it when returning to a run.
                query = urlencode({"host": self.account.state["registration"]["host"]})
                page = ('<!doctype html><title>Orc Connect</title><script>location.replace("' +
                        ORIGIN + '/?' + query + '#return="+encodeURIComponent(location.pathname+location.search+location.hash))</script>')
                handler._respond(200, page.encode(), "text/html", {"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"})
                return False
            if activity:
                handler.activity_origin = origin
            self._remember(handler, handler.orc_device["id"], "phone")
            if handler.path.split("?")[0] == "/connect/open":
                self.open_preview(handler)
            else:
                return True
        return False


def gateway(base, remote_prefix):
    class Gateway(PrivateResponse, base):
        remote_file_prefix = remote_prefix

        def handle_one_request(self):
            try:
                super().handle_one_request()
            finally:
                with self.server.connect.lock:
                    self.server.connect.connections.pop(self.connection, None)

        def parse_request(self):
            if not super().parse_request():
                return False
            self.close_connection = True
            try:
                return self.server.connect.route(self)
            except (ValueError, OSError) as exc:
                self.json_error(getattr(exc, "status", 403), str(exc), False)
                return False

        def log_message(self, *args):
            pass

    return Gateway
