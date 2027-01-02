"""Direct phone access. A scan pins the computer, never approves the phone.

Use the linked computer's TLS identity, when phones can read it, but not its
mutual trust or tunnels.
The only routes before local consent are the one-use scan and its status.
Afterwards requests pass through the same restricted phone handler as Connect.
"""
import contextlib
import ipaddress
import secrets
import socket
import ssl
import subprocess
import threading
import time
from pathlib import Path

import connect_host
import device_sessions
import http_transfer
import peer_link

PORT = 4189
COOKIE = "__Host-orc-wifi"
NETWORKS = tuple(map(ipaddress.ip_network, ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")))


def private(address):
    ip = ipaddress.ip_address(address)
    return any(ip in network for network in NETWORKS)


def local_address():
    # A UDP connect asks the OS for a route without sending any packet.
    for target in ("192.0.2.1", "10.255.255.255"):
        with contextlib.suppress(OSError), socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
            probe.connect((target, 1))
            address = probe.getsockname()[0]
            if private(address):
                return address
    return None


class Listener(http_transfer.LoopbackHTTPServer):
    def verify_request(self, request, client_address):
        return private(client_address[0])

    def process_request_thread(self, request, client_address):
        # A silent client must never hold up accept() or a revocation.
        request.settimeout(10)
        with contextlib.suppress(OSError):
            with self.tls.wrap_socket(request, server_side=True) as encrypted:
                super().process_request_thread(encrypted, client_address)


class Wifi:
    def __init__(self, root, link, handler, remote_prefix):
        self.devices = Path(root) / "connect/wifi-phones.json"
        self.own_identity = [str(self.devices.with_name("wifi-identity" + end)) for end in (".crt", ".key")]
        self.link = link
        self.handler = connect_host.gateway(handler, remote_prefix)
        self.lock = threading.RLock()
        self.connections = {}
        self.server = self.offer = self.pending = self.error = None

    def laptops(self):
        return {"remote": True, "eligible": False, "viewing": "self", "peers": [], "queue": [],
                "selfName": self.link.self_name(), "runList": "separate"}

    def feature_on(self, name):
        return False  # No hosted previews, push notifications or other account services.

    def close(self):
        with self.lock:
            if self.server:
                self.server.shutdown()
                self.server.server_close()
                self.server = None
            for connection in self.connections:
                with contextlib.suppress(OSError):
                    socket.socket.shutdown(connection, socket.SHUT_RDWR)

    def _expire(self):
        if self.offer and self.offer["expiresAt"] <= time.time():
            self.offer = self.pending = None
        for device in device_sessions.wifi_devices(self.devices):
            if device["expiresAt"] <= time.time():
                self._revoke(device["id"])

    def _revoke(self, key):
        device_sessions.revoke(self.devices, key)
        for connection, owner in self.connections.items():
            if owner == key:
                with contextlib.suppress(OSError):
                    socket.socket.shutdown(connection, socket.SHUT_RDWR)

    def _identity(self):
        """The linked computer's certificate, or a separate one when phones can't read it.

        Linked laptops pin the first, so replacing it would break their links.
        """
        found = self.link.identity()
        if peer_link.names_curve(found[2]):
            return found
        cert, key = self.own_identity
        if not (Path(cert).is_file() and Path(key).is_file()):
            peer_link.create_identity(cert, key, self.link.openssl)
        return cert, key, Path(cert).read_text()

    def sync(self):
        with self.lock:
            self._expire()
            self.error = None
            phones = device_sessions.wifi_devices(self.devices)
            address = local_address() if self.offer or phones else None
            if self.server and self.server.server_address[0] != address:
                self.close()
                self.offer = self.pending = None
            if self.server or not (self.offer or phones):
                return
            if not address:
                self.error = "Join a private Wi-Fi network on this computer and try again."
                return
            try:
                cert, key, pem = self._identity()
                tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
                tls.minimum_version = ssl.TLSVersion.TLSv1_2
                tls.load_cert_chain(cert, key)
                server = Listener((address, PORT), self.handler)
            except (OSError, ValueError, subprocess.SubprocessError) as exc:
                self.error = f"Couldn’t start Wi-Fi pairing: {exc}"
                return
            server.tls = tls
            server.pin = peer_link.fingerprint(pem)
            server.connect = self
            server.orc_remote_origin = f"https://{address}:{server.server_port}"
            self.server = server
            threading.Thread(target=server.serve_forever, args=(0.1,), daemon=True, name="wifi-phone").start()

    def status(self):
        with self.lock:
            self._expire()
            phones = [{k: row[k] for k in ("id", "name", "createdAt")}
                      for row in device_sessions.wifi_devices(self.devices)]
            return {"phones": phones, "error": self.error, "offer": self.offer and {
                k: self.offer[k] for k in ("id", "expiresAt", "code", "name") if k in self.offer}}

    def action(self, action, key):
        with self.lock:
            self._expire()
            if action == "start":
                if self.offer:
                    raise peer_link.LinkError(409, "Cancel the current pairing before starting another.")
                nonce = secrets.token_urlsafe(32)
                self.offer = {"id": secrets.token_hex(16), "nonce": nonce, "expiresAt": time.time() + 300}
                self.sync()
                if not self.server or not self.offer:
                    self.offer = None
                    raise peer_link.LinkError(409, self.error or "Network changed. Try again.")
                address, port = self.server.server_address
                return {**self.status(), "qr": f"orc-wifi://{address}:{port}/{self.server.pin}/{nonce}"}
            if not isinstance(key, str) or not key:
                raise peer_link.LinkError(400, "Choose a phone.")
            if action == "revoke":
                self._revoke(key)
            elif self.offer and self.offer["id"] == key and action in ("approve", "cancel"):
                if action == "approve":
                    if not self.pending:
                        raise peer_link.LinkError(409, "Scan the code first.")
                    device_sessions.approve_wifi(self.devices, dict(self.pending, createdAt=time.time(),
                                                                    expiresAt=time.time() + 2592000))
                self.pending = self.offer = None
            else:
                raise peer_link.LinkError(410, "This pairing has ended. Start again.")
            self.sync()
            return self.status()

    def route(self, handler):
        origin = handler.server.orc_remote_origin
        headers = handler.headers
        # A sandboxed viewer has an opaque origin. Only signed, device-bound
        # run files can be loaded there, as on the hosted phone listener.
        viewer = handler.command == "GET" and handler.path.startswith(handler.remote_file_prefix)
        origins = headers.get_all("Origin", [origin])
        if (headers.get_all("Host") != [origin[8:]] or not handler.path.startswith("/")
                or origins != [origin] and not (viewer and origins == ["null"])
                or not viewer and headers.get("Sec-Fetch-Site") in ("cross-site", "same-site")):
            raise connect_host.Error("Open this from the paired phone.", 403)
        token = connect_host.cookie_value(headers, COOKIE)
        with self.lock:
            if self.server is not handler.server:
                raise connect_host.Error("Wi-Fi access ended.", 403)
            if handler.command == "GET" and handler.path == "/wifi/join":
                self._expire()
                nonce = headers.get("X-Orc-Wifi", "")
                if (not self.offer or self.pending or not nonce.isascii()
                        or not secrets.compare_digest(nonce, self.offer["nonce"])):
                    raise connect_host.Error("Scan a new code on the computer.", 410)
                token = secrets.token_urlsafe(32)
                code = str(secrets.randbelow(9000) + 1000)
                agent = headers.get("User-Agent", "")
                name = next((kind for kind in ("iPhone", "iPad", "Android") if kind in agent), "Phone")
                self.pending = {"id": secrets.token_hex(16), "name": name,
                                "tokenHash": device_sessions.token_hash(token)}
                self.offer.update(code=code, name=name)
            else:
                device = device_sessions.find(self.devices, token)
                if device and device.get("method") == "wifi" and device["expiresAt"] > time.time():
                    handler.orc_device = device
                    self.connections[handler.connection] = device["id"]
                    if handler.path != "/wifi/status":
                        return True
                    status = 204
                elif (handler.command == "GET" and handler.path == "/wifi/status" and self.pending and token
                      and self.offer["expiresAt"] > time.time()
                      and secrets.compare_digest(self.pending["tokenHash"], device_sessions.token_hash(token))):
                    status = 202
                else:
                    raise connect_host.Error("Pair this phone again in Orc Connect.", 401)
        if handler.path == "/wifi/join":
            handler._respond(200, WAITING.replace("NUMBER", code).encode(), "text/html", {
                "Set-Cookie": connect_host.cookie(COOKIE, token, persistent=True),
                "Content-Security-Policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'"})
        else:
            handler._respond(status)
        return False


WAITING = """<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Orc Connect</title><style>
body { color-scheme:dark; margin:0; background:#1a1c20; color:#e0e5e2; font:17px/1.45 system-ui;
       display:grid; min-height:100dvh; place-items:center; text-align:center }
main { padding:24px; max-width:22em } h1 { font-size:24px } strong { font-size:48px; font-variant-numeric:tabular-nums }
p { color:#c7cfca }
</style><main><h1>Check the number</h1><strong>NUMBER</strong>
<p role="status">If this matches the number in Orc Connect on your computer, choose Approve there.</p></main>
<script>async function check() {
  try {
    const r = await fetch('/wifi/status', {cache:'no-store'});
    if (r.status === 204) return location.replace('/');
    if (r.status !== 202) throw Error();
    setTimeout(check, 1200);
  } catch {
    document.querySelector('h1').textContent = 'Pairing ended';
    document.querySelector('strong').remove();
    document.querySelector('p').textContent = 'Check that both devices are on the same Wi-Fi, then go back and scan a new code.';
  }
} check()</script>"""
