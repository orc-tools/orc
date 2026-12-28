"""Local Auto-QA backend: HTTP API, Range media streaming, and background watch tick."""
from __future__ import annotations

import json
import re
from urllib.parse import unquote

import qa_hub

from . import accounts, runner, store, video

PREFIX = "/api/qa-director"
MAX_BODY_BYTES = 64 * 1024
RUN_ROUTE = re.compile(r"/api/qa-director/runs/([A-Za-z0-9][A-Za-z0-9_.-]{0,200})(?:/(guided|accounts|favourite|record-accounts|record|before-after|break-it|control|attach-pr|send-failure|media/(.+)))?")


class Service:
    def __init__(self, context: dict, *, start_worker: bool = True):
        self.context = context
        self.runner = runner.DirectorRunner(context, start_worker=start_worker)

    def watch_tick(self) -> None:
        self.runner.watch_tick()

    def deactivate(self) -> bool:
        return self.runner.deactivate()

    def handle(self, handler, method: str, path: str) -> bool:
        if path != PREFIX and not path.startswith(PREFIX + "/"):
            return False
        if not self.context.get("is_enabled", lambda: True)():
            handler.json_error(404, "Auto-QA is turned off.", False)
            return True
        if not handler._secret_entry_local():
            handler.json_error(403, "Auto-QA opens only on the computer running Orc.", False)
            return True
        try:
            self._route(handler, method, path)
        except runner.DirectorError as err:
            handler.json_error(err.status, err.message, False, code=err.code)
        except qa_hub.ActionError as err:
            handler.json_error(err.status, str(err), False)
        except OSError as err:
            handler.json_error(500, f"Auto-QA could not complete the action: {err}", False)
        except accounts.Unavailable as err:
            handler.json_error(409, str(err), False, code="account_unavailable")
        except ValueError as err:
            handler.json_error(400, str(err), False)
        return True

    def _read_json_body(self, handler) -> dict:
        try:
            length = int(handler.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        if length <= 0:
            return {}
        if length > MAX_BODY_BYTES:
            raise runner.DirectorError(413, "Request body is too large.", "too_large")
        raw = handler.rfile.read(length)
        try:
            data = json.loads(raw.decode("utf-8"))
        except ValueError as err:
            raise runner.DirectorError(400, "Invalid JSON body.", "invalid_json") from err
        if not isinstance(data, dict):
            raise runner.DirectorError(400, "JSON body must be an object.", "invalid_json")
        return data

    def _send_json(self, handler, payload: dict, status: int = 200) -> None:
        handler._respond(status, json.dumps(payload).encode("utf-8"), "application/json")

    def _route(self, handler, method: str, path: str) -> None:
        if path == PREFIX + "/status":
            if method != "GET":
                return handler.json_error(405, "Only GET.", False)
            return self._send_json(handler, self.runner.status())

        if path == PREFIX + "/settings":
            if method == "GET":
                return self._send_json(handler, {"settings": self.runner.settings(), "tools": self.runner.tools()})
            if method == "POST":
                body = self._read_json_body(handler)
                return self._send_json(handler, {"settings": self.runner.update_settings(body), "tools": self.runner.tools()})
            return handler.json_error(405, "GET or POST only.", False)

        if path == PREFIX + "/runs":
            if method != "GET":
                return handler.json_error(405, "Only GET.", False)
            runs = store.list_director_runs(self.runner.runs_dir(), self.runner.run_meta)
            return self._send_json(handler, {"runs": runs, "active": self.runner.status()["active"]})

        match = RUN_ROUTE.fullmatch(path)
        if not match:
            return handler.json_error(404, "No such Auto-QA route.", False)

        run_id, action, media_rel = match.groups()
        if not action:
            if method != "GET":
                return handler.json_error(405, "Only GET.", False)
            return self._send_json(handler, self.runner.run_detail(run_id))

        if action == "guided":
            if method not in ("GET", "POST"):
                return handler.json_error(405, "GET or POST only.", False)
            body = self._read_json_body(handler) if method == "POST" else None
            return self._send_json(handler, self.runner.guided(run_id, body))
        if action.startswith("media/"):
            if method != "GET":
                return handler.json_error(405, "Only GET.", False)
            rel = unquote(media_rel or "")
            media_path = store.safe_media_path(self.runner.runs_dir(), run_id, rel)
            return video.serve_range_file(handler, media_path)

        if method != "POST":
            return handler.json_error(405, "Only POST.", False)

        body = self._read_json_body(handler)
        if action == "accounts":
            return self._send_json(handler, self.runner.provider(run_id).list(body.get("query", "")))
        if action == "favourite":
            if "label" not in body:
                raise ValueError("A favourite needs a label or null.")
            return self._send_json(handler, self.runner.provider(run_id).save(body.get("email"), body["label"]))
        if action == "record-accounts":
            return self._send_json(handler, self.runner.start_accounts(run_id, body.get("email"), body.get("favourites")), status=202)
        if action == "record":
            res = self.runner.start_walkthrough(
                run_id,
                app_url=body.get("appUrl"),
                viewport=body.get("viewport"),
                include_break_it=body.get("includeBreakIt"),
                step_ids=body.get("stepIds"),
            )
            return self._send_json(handler, res, status=202)
        if action == "before-after":
            res = self.runner.start_before_after(run_id, base_url=body.get("baseUrl"))
            return self._send_json(handler, res, status=202)
        if action == "break-it":
            res = self.runner.start_break_it(
                run_id,
                app_url=body.get("appUrl"),
                budget_seconds=body.get("budgetSeconds"),
            )
            return self._send_json(handler, res, status=202)
        if action == "control":
            res = self.runner.control(run_id, body.get("action"), body.get("payload"))
            return self._send_json(handler, res)
        if action == "attach-pr":
            res = self.runner.attach_to_pr(run_id, fmt=body.get("format"))
            return self._send_json(handler, res)
        if action == "send-failure":
            res = self.runner.send_failure_to_build(run_id, target_id=body.get("targetId"))
            return self._send_json(handler, res)
