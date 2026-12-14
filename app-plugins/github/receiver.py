"""A dedicated loopback HTTP server. Funnel never forwards requests to the Orc UI."""
import hashlib
import hmac
import json
import re
import subprocess
import sys
from pathlib import Path
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PATH = "/github/webhook"
PORT = 443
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
    def __init__(self, cli, secret, verified, bad_signature):
        self.server = Listener(secret, verified, bad_signature)
        self.process = None
        self.thread = None
        try:
            host = cli.hostname()
            self.url = f"https://{host}{PATH}"
            spec = {"port": PORT, "backend": self.server.server_port}
            if cli.route_state(cli.command_json("serve", "status", "--json"), host, spec) != "absent":
                raise ValueError("Tailscale port 443 is already in use. Free that port and retry.")
            target = f"http://127.0.0.1:{self.server.server_port}"
            guard = str(Path(__file__).with_name("funnel_process.py"))
            self.process = subprocess.Popen([sys.executable, "-B", guard, cli.executable(), "funnel", "--yes",
                                             "--https=443", target], stdin=subprocess.PIPE,
                                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            self.thread = threading.Thread(target=self.server.serve_forever, daemon=True, name="github-webhook")
            self.thread.start()
            for _ in range(12):
                if self.process.poll() is not None:
                    break
                config = cli.command_json("serve", "status", "--json")
                configs = [config, *(config.get("Foreground") or {}).values()]
                if any(cli.route_state({**c, "Foreground": {}}, host, spec) == "public" for c in configs):
                    return
                time.sleep(.2)
            raise ValueError("Tailscale could not start Funnel. Allow HTTPS and Funnel for this Mac, then retry.")
        except BaseException:
            self.close()
            raise

    def close(self):
        self.server.secret = b""
        if self.process:
            self.process.stdin.close()
            self.process.wait()
        if self.thread:
            self.server.shutdown()
            self.thread.join()
        self.server.server_close()
