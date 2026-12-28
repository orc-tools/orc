"""GitHub entry points for Orc's project picker and account settings."""
import json
import threading
from urllib.parse import parse_qs, urlsplit

from github_provider import component

github_alerts = component("github_alerts")
pr_manager = component("pr_manager")


class Service:
    pr_manager = pr_manager

    def __init__(self, context):
        self.context = context
        self.alerts = github_alerts.Alerts(context)

    def watch_tick(self):
        self.alerts.tick()

    def handle(self, handler, method, path):
        if path == github_alerts.API or path.startswith(github_alerts.API + "/"):
            return self.alerts.handle(handler, method, path)
        if method == "GET" and path == "/api/github-repos":
            query = parse_qs(urlsplit(handler.path).query)
            body = self.context["github_projects"]((query.get("q") or [""])[0])
            status = 200
        elif method == "POST" and path == "/api/project-clone":
            data = handler.read_json_object(64 * 1024)
            if not self.clone_request(data):
                handler.json_error(400, "Expected a GitHub repository and optional directory.", False)
                return True
            if handler.headers.get("Accept") == "application/x-ndjson":
                self.stream_clone(handler, data)
                return True
            body, status = self.clone(handler, data)
        elif method == "POST" and path == "/api/integrations/github":
            data = handler.read_json_object(4096)
            if not isinstance(data, dict) or not isinstance(data.get("action"), str):
                handler.json_error(400, "Expected a GitHub account action.", False)
                return True
            body, status = self.context["github_sign_in"](data, handler._secret_entry_local())
        else:
            return False
        handler._respond(status, json.dumps(body).encode(), "application/json", {"Cache-Control": "no-store"})
        return True

    def stream_clone(self, handler, data, keepalive=0):
        """Clone and write each step as a line of JSON. With `keepalive`, an
        empty line goes out every that many seconds, so a linked computer can
        tell a quiet clone from a computer that fell asleep."""
        handler.send_response(200)
        handler.send_header("Content-Type", "application/x-ndjson")
        handler.send_header("Cache-Control", "no-store")
        handler.send_header("X-Accel-Buffering", "no")
        handler.send_header("Connection", "close")
        handler.close_connection = True
        handler.connection.settimeout(15)
        handler.end_headers()
        connected, writing, finished = True, threading.Lock(), threading.Event()

        def write(line):
            nonlocal connected
            with writing:
                if connected:
                    try:
                        handler.wfile.write(line + b"\n")
                        handler.wfile.flush()
                    except OSError:
                        # A closed view must not interrupt cloning or registration.
                        connected = False

        def send(event):
            write(json.dumps(event).encode())

        def beat():
            while not finished.wait(keepalive):
                write(b"")

        if keepalive:
            threading.Thread(target=beat, name="clone-keepalive", daemon=True).start()
        try:
            body, status = self.clone(handler, data, send)
        finally:
            finished.set()
        send({"status": status, "result": body})

    def clone(self, handler, data, progress=None):
        return self.context["github_clone"](data["repo"], data.get("dir"), progress, local=handler._secret_entry_local())

    @staticmethod
    def clone_request(data):
        """Whether `data` asks for a clone in the shape both clone routes take."""
        return (isinstance(data, dict) and isinstance(data.get("repo"), str) and isinstance(data.get("dir", ""), str)
                and isinstance(data.get("onlyHere", False), bool))
