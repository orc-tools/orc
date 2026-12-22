"""Local Project Memory routes and run integrations."""
from contextlib import suppress
import json

from . import project_memory as memory


class MemoryService:
    def handle_memory(self, handler, method, path):
        if method != "POST" or path != "/api/project-memory":
            return False
        if self.context["is_enabled"]():
            self.post_memory(handler)
        else:
            handler.json_error(404, "Project Memory is turned off")
        return True

    def chat_intro(self, run_id, meta):
        with suppress(*memory.ERRORS):
            entries = memory.history(memory.for_run(self.config_dir, meta), run_id)
            return [dict(entry, title=(self.context["run_meta"](entry["source"]) or {}).get("title"))
                    for entry in entries]

    def launch_context(self, run_id, meta, start_prompt):
        with suppress(*memory.ERRORS):
            repo = memory.project(self.config_dir, meta)
            path = memory.database(self.config_dir, repo) if repo else None
            if not path or not path.exists():
                return None
            start = start_prompt() or {}
            query = (start.get("promptFile") or {}).get("body") or start.get("text", "")
            entries = memory.select(path, run_id, query, repo)
            if entries:
                def record_delivery():
                    with suppress(*memory.ERRORS):
                        memory.delivered(path, run_id, entries)
                return memory.context(entries), record_delivery

    def chat_user_message(self, run_id, meta, text):
        with suppress(*memory.ERRORS):
            memory.note(memory.for_run(self.config_dir, meta), run_id, text)

    def memory_preferences(self):
        return memory.preferences(self.context["read_config"]()[0])

    def post_memory(self, handler):
        if not self.context["origin_may_mutate"](handler.headers):
            return handler.json_error(403, "cross-site request rejected")
        data = handler.read_json_object(8192)
        # The switch for every project belongs to no one project.
        if data and data.get("action") in ("all-on", "all-off"):
            off = data["action"] == "all-off"
            try:
                self.context["update_config"](lambda config: memory.set_preferences(config, off=off))
                result = self.memory_preferences()
            except OSError:
                return handler.json_error(503, "Could not save the setting. Try again.")
            return handler.send_body(json.dumps(result).encode(), "application/json")
        if data and data.get("action") in ("storage", "clear"):
            if not handler._secret_entry_local():
                return handler.json_error(403, "Manage storage on the host computer")
            clear = None
            if data["action"] == "clear":
                clear = data.get("target")
                if not isinstance(clear, str) or data.get("confirmed") is not True:
                    return handler.json_error(400, "Confirm which memories to clear")
            try:
                result = memory.storage(self.config_dir, self.context["read_config"]()[0].get("repos", {}), clear)
            except memory.ERRORS:
                return handler.json_error(503, "Could not access project memory. Refresh and try again.")
            return handler.send_body(json.dumps({**result, **self.memory_preferences()}).encode(), "application/json")
        if not data or not isinstance(data.get("project"), str):
            return handler.json_error(400, "Choose a project")
        project = self.context["configured_project"](data["project"])
        if not project or self.context["project_deleting"](project):
            return handler.json_error(404, "Project unavailable")
        action = data.get("action", "view")
        if action in ("restore", "undo", "pin", "unpin") and (
                not isinstance(data.get("topic"), str) or type(data.get("version")) is not int):
            return handler.json_error(400, "Choose a memory")
        try:
            path = memory.database(self.config_dir, project)
            if action == "summary":
                return handler.send_body(json.dumps({**memory.summary(path), **self.memory_preferences()}).encode(),
                                         "application/json")
            result = {**memory.panel(path, action, data.get("topic"), data.get("version")),
                      **self.memory_preferences()}
            titles = {}
            for row in result.get("memories", []):
                source = row["source"]
                if source not in titles:
                    titles[source] = (self.context["run_meta"](source) or {}).get("title")
                row["title"] = titles[source]
        except ValueError as exc:
            return handler.json_error(409, str(exc))
        except memory.ERRORS:
            return handler.json_error(503, "Project memory unavailable")
        return handler.send_body(json.dumps(result).encode(), "application/json")
