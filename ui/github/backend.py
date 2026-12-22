"""GitHub entry points for Orc's project picker and account settings."""
import json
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
            if not isinstance(data, dict) or not isinstance(data.get("repo"), str) or not isinstance(data.get("dir", ""), str):
                handler.json_error(400, "Expected a GitHub repository and optional directory.", False)
                return True
            if handler.headers.get("Accept") == "application/x-ndjson":
                self.stream_clone(handler, data)
                return True
            body, status = self.context["github_clone"](data["repo"], data.get("dir"), local=handler._secret_entry_local())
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

    def stream_clone(self, handler, data):
        handler.send_response(200)
        handler.send_header("Content-Type", "application/x-ndjson")
        handler.send_header("Cache-Control", "no-store")
        handler.send_header("X-Accel-Buffering", "no")
        handler.send_header("Connection", "close")
        handler.close_connection = True
        handler.connection.settimeout(15)
        handler.end_headers()
        connected = True

        def send(event):
            nonlocal connected
            if connected:
                try:
                    handler.wfile.write((json.dumps(event) + "\n").encode())
                    handler.wfile.flush()
                except OSError:
                    # A closed view must not interrupt cloning or registration.
                    connected = False

        body, status = self.context["github_clone"](data["repo"], data.get("dir"), send, local=handler._secret_entry_local())
        send({"status": status, "result": body})
