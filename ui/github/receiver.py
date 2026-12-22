"""A dedicated loopback HTTP server. Connect dispatches only signed webhook deliveries."""
import hashlib
import hmac
import json
import re
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PATH = "/github/webhook"
LIMIT = 2 * 1024 * 1024


class Delivery(BaseHTTPRequestHandler):
    timeout = 5

    def log_message(self, *_args):
        pass

    def reply(self, status):
        self.send_response(status)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_POST(self):
        if self.path != PATH:
            return self.reply(404)
        lengths = self.headers.get_all("Content-Length") or []
        if self.headers.get("Transfer-Encoding") or len(lengths) != 1 or not re.fullmatch(r"[0-9]{1,8}", lengths[0]):
            return self.reply(400)
        length = int(lengths[0])
        if length > LIMIT:
            return self.reply(413)
        raw = self.rfile.read(length)
        if len(raw) != length:
            return self.reply(400)
        signature = self.headers.get("X-Hub-Signature-256", "")
        secret = self.server.secret
        if not secret:
            return self.reply(503)
        expected = "sha256=" + hmac.new(secret, raw, hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected.encode(), signature.encode("latin1")):
            self.server.bad_signature()
            return self.reply(403)
        try:
            payload = json.loads(raw)
        except (UnicodeError, ValueError, RecursionError):
            return self.reply(400)
        if not isinstance(payload, dict):
            return self.reply(400)
        self.server.verified(self.headers.get("X-GitHub-Event"), payload)
        self.reply(202)


class Listener(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, secret, verified, bad_signature):
        self.secret = secret.encode()
        self.verified = verified
        self.bad_signature = bad_signature
        self.slots = threading.BoundedSemaphore(8)
        super().__init__(("127.0.0.1", 0), Delivery)

    def process_request(self, request, client_address):
        if not self.slots.acquire(blocking=False):
            self.shutdown_request(request)
            return
        super().process_request(request, client_address)

    def process_request_thread(self, request, client_address):
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.slots.release()


class Receiver:
    def __init__(self, host, secret, verified, bad_signature):
        self.host = host
        self.url = "https://" + host.hostname() + PATH
        self.server = Listener(secret, verified, bad_signature)
        host.webhook = self.server

    def running(self):
        return self.host.online() and self.url == "https://" + self.host.hostname() + PATH

    def close(self):
        if self.host.webhook is self.server:
            self.host.webhook = None
        self.server.secret = b""
        self.server.server_close()
