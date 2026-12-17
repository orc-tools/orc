"""HTTP API routes and background scheduler for Orc Campaigns."""
from __future__ import annotations

import contextlib
import json
import re
import threading
import time
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from . import campaign_engine, campaign_store, linear_client
from .campaign_store import CampaignError

PREFIX = "/api/campaigns"
BODY_LIMIT = 512 * 1024

SLUG_ACTION_RE = re.compile(
    r"^/api/campaigns/([a-z0-9-]+)(?:/(delete|sync-linear|context|decisions|diagrams|chat|chat/stop|runs/new|runs/link|automations|drafts))?$"
)


def _only(data: dict, *allowed: str):
    extra = set(data.keys()) - set(allowed)
    if extra:
        raise campaign_store.invalid("Unexpected field: " + ", ".join(sorted(extra)))


class Service:
    def __init__(self, context: dict):
        self.context = context
        config_fn = context.get("config_dir")
        self.config_dir = config_fn() if callable(config_fn) else (Path(context["home"]) / ".orc")
        self.runs_dir = context.get("runs_dir") or (lambda: self.config_dir / "runs")
        self.store = campaign_store.Store(self.config_dir)
        self.chat = campaign_engine.ChatRunner(
            self.store,
            runs_dir=self.runs_dir,
            allow_network=lambda: bool(self.context.get("allow_network")),
        )
        self.scheduler = campaign_engine.Scheduler(
            self.store,
            runs_dir=self.runs_dir,
            notify=self._notify,
        )
        self._lock = threading.RLock()
        self._next_tick = 0.0
        self._stopped = False

    def _notify(self, title: str, message: str, route: str):
        fn = self.context.get("notify_plugin")
        if callable(fn):
            fn(title, message, route)

    def _read_secret(self, name: str) -> str:
        reader = self.context.get("read_secret")
        if not callable(reader):
            return ""
        try:
            return reader(name) or ""
        except Exception:
            return ""

    def _projects(self) -> dict[str, str]:
        fn = self.context.get("automation_projects")
        return fn() if callable(fn) else {}

    def _models(self) -> list[dict]:
        fn = self.context.get("plugin_offered_models")
        if callable(fn):
            rows = fn()
            if rows:
                return rows
        return [
            {"id": "claude-opus-5-5", "label": "Opus 5.5", "agent": "claude"},
            {"id": "claude-sonnet-5-5", "label": "Sonnet 5.5", "agent": "claude"},
            {"id": "claude-haiku-4-5", "label": "Haiku 4.5", "agent": "claude"},
            {"id": "gpt-6.3-astra", "label": "Astra 6.3", "agent": "codex"},
        ]

    def _runs_path(self) -> Path:
        return Path(self.runs_dir() if callable(self.runs_dir) else self.runs_dir)

    def _detail(self, slug: str) -> dict:
        detail = self.store.detail(slug, self._runs_path(), chat_state=self.chat.status(slug))
        detail["projects"] = self._projects()
        detail["models"] = self._models()
        detail["linearConfigured"] = bool(self._read_secret("LINEAR_API_KEY"))
        detail["notionConfigured"] = bool(self._read_secret("NOTION_API_KEY"))
        return detail

    def rules_for_automations(self) -> list[dict]:
        rows = []
        for slug in self.store.slugs():
            meta = self.store.load_meta(slug)
            state = self.store.read_automations(slug)
            for item in state["items"]:
                trigger = dict(item.get("trigger") or {})
                if trigger.get("type") not in ("days", "once", "every"):
                    trigger = {"type": "builtin", "label": campaign_store.describe_trigger(trigger)}
                history = []
                if item.get("lastRun"):
                    history.append({
                        "at": item["lastRun"],
                        "event": {"title": item.get("title") or "Campaign automation"},
                        "status": "ran",
                        "result": item.get("lastResult") or "Ran",
                        "steps": [],
                    })
                rows.append({
                    "id": f"campaign:{slug}:{item['id']}",
                    "title": item.get("title") or "Campaign automation",
                    "enabled": bool(item.get("enabled", True)),
                    "trigger": trigger,
                    "actions": [{"type": "prompt", "text": item.get("prompt") or item.get("title") or ""}],
                    "filters": [],
                    "project": (meta.get("repos") or [""])[0],
                    "campaign": slug,
                    "campaignName": meta.get("name") or slug,
                    "since": item.get("createdAt"),
                    "last": item.get("lastRun"),
                    "notify": bool(item.get("notify")),
                    "model": item.get("model") or "",
                    "history": history,
                })
        return rows

    def watch_tick(self):
        if self._stopped or not self.context["is_enabled"]():
            return
        may_run = self.context.get("run_schedules")
        if callable(may_run) and not may_run():
            return
        if self.context.get("is_demo", lambda: False)():
            return
        now_mono = time.monotonic()
        if now_mono < self._next_tick:
            return
        self._next_tick = now_mono + 20.0
        with self._lock:
            with contextlib.suppress(Exception):
                self.scheduler.tick()

    def deactivate(self):
        self._stopped = True
        return True

    def handle(self, handler, method: str, path: str) -> bool:
        if path != PREFIX and not path.startswith(PREFIX + "/"):
            return False
        if method not in ("GET", "POST"):
            return False
        if not self.context["is_enabled"]():
            handler.json_error(404, "Campaigns is disabled.", False)
            return True
        try:
            if method == "GET":
                query = parse_qs(urlsplit(handler.path).query)
                status, payload = self._get(path, query)
            else:
                data = handler.read_json_object(BODY_LIMIT)
                if data is None:
                    raise campaign_store.invalid("Send a JSON object.")
                status, payload = self._post(path, data)
        except CampaignError as err:
            status, payload = err.status, err.payload()
        except OSError as err:
            status, payload = 503, {"error": f"Campaigns storage unavailable: {err.strerror}", "code": "unavailable"}

        if status is None:
            status, payload = 404, {"error": "Not found.", "code": "not_found"}
        handler._respond(status, json.dumps(payload, ensure_ascii=False).encode("utf-8"), "application/json", {"Cache-Control": "no-store"})
        return True

    def _get(self, path: str, query: dict) -> tuple[int | None, dict | None]:
        if path == PREFIX:
            return 200, {
                "campaigns": self.store.list(self._runs_path()),
                "projects": self._projects(),
                "models": self._models(),
                "presets": campaign_store.PRESETS,
                "linearConfigured": bool(self._read_secret("LINEAR_API_KEY")),
                "notionConfigured": bool(self._read_secret("NOTION_API_KEY")),
                "root": str(self.store.root),
            }
        if path == f"{PREFIX}/linear/projects":
            q = (query.get("q") or [""])[0]
            if not self.context.get("allow_network"):
                raise CampaignError(400, "Linear API is unavailable in previews.", "network_disabled")
            token = self._read_secret("LINEAR_API_KEY")
            projects = linear_client.list_projects(token, q)
            return 200, {"projects": projects}

        m = SLUG_ACTION_RE.fullmatch(path)
        if m and not m[2]:
            return 200, self._detail(m[1])
        return None, None

    def _post(self, path: str, data: dict) -> tuple[int | None, dict | None]:
        if path == PREFIX:
            _only(data, "name", "slug", "repos", "linear", "linearProjectId", "seedContext", "brief", "enablePresets", "defaultModel", "defaultEffort")
            linear_data = data.get("linear")
            if not linear_data and data.get("linearProjectId"):
                if not self.context.get("allow_network"):
                    raise CampaignError(400, "Linear API is unavailable in previews.", "network_disabled")
                token = self._read_secret("LINEAR_API_KEY")
                linear_data = linear_client.fetch_project(token, str(data["linearProjectId"]))
            name = data.get("name") or (linear_data or {}).get("projectName") or (linear_data or {}).get("name") or ""
            detail = self.store.create(
                name,
                slug=data.get("slug"),
                repos=data.get("repos") or [],
                linear=linear_data,
                seed_context=data.get("seedContext", True) is True,
                brief=data.get("brief") or "",
                enable_presets=data.get("enablePresets", False) is True,
                default_model=data.get("defaultModel") or campaign_store.DEFAULT_MODEL,
                default_effort=data.get("defaultEffort") or campaign_store.DEFAULT_EFFORT,
            )
            return 200, self._detail(detail["campaign"]["slug"])

        m = SLUG_ACTION_RE.fullmatch(path)
        if not m or not m[2]:
            return None, None
        slug, action = m[1], m[2]

        if action == "delete":
            _only(data)
            self.store.delete(slug)
            return 200, {"deleted": slug, "campaigns": self.store.list(self._runs_path())}

        if action == "sync-linear":
            _only(data, "linear")
            meta = self.store.load_meta(slug)
            if isinstance(data.get("linear"), dict):
                meta["linear"] = campaign_store._normalize_linear_payload(data["linear"])
            else:
                project_id = (meta.get("linear") or {}).get("projectId")
                if not project_id:
                    raise campaign_store.invalid("This campaign is not linked to a Linear project.")
                if not self.context.get("allow_network"):
                    raise CampaignError(400, "Linear API is unavailable in previews.", "network_disabled")
                token = self._read_secret("LINEAR_API_KEY")
                meta["linear"] = campaign_store._normalize_linear_payload(linear_client.fetch_project(token, project_id))
            self.store.save_meta(slug, meta)
            return 200, self._detail(slug)

        if action == "context":
            _only(data, "text", "op")
            if data.get("op") == "refresh":
                campaign_engine.refresh_context_from_detail(self.store, slug, self._runs_path())
            else:
                self.store.save_context(slug, data.get("text", ""))
            return 200, self._detail(slug)

        if action == "decisions":
            _only(data, "op", "kind", "title", "rationale", "ref", "date", "id", "text")
            op = data.get("op") or "add"
            if op == "add":
                self.store.append_decision(
                    slug,
                    data.get("kind", "decided"),
                    data.get("title", ""),
                    rationale=data.get("rationale", ""),
                    ref=data.get("ref", ""),
                    date=data.get("date", ""),
                )
            elif op == "delete":
                self.store.delete_decision(slug, str(data.get("id") or ""))
            elif op == "save":
                self.store.save_decisions_text(slug, str(data.get("text") or ""))
            else:
                raise campaign_store.invalid("Unsupported decisions op.")
            return 200, self._detail(slug)

        if action == "diagrams":
            _only(data, "op", "name", "content")
            op = data.get("op") or "save"
            name = str(data.get("name") or "flow.mmd")
            if op == "refresh":
                campaign_engine.refresh_diagram_from_detail(self.store, slug, self._runs_path(), name)
            elif op == "save":
                self.store.save_diagram(slug, name, str(data.get("content") or ""))
            else:
                raise campaign_store.invalid("Unsupported diagrams op.")
            return 200, self._detail(slug)

        if action == "chat":
            _only(data, "prompt", "model", "effort")
            res = self.chat.ask(slug, data.get("prompt", ""), model=data.get("model", ""), effort=data.get("effort", ""))
            return 200, {"turn": res["turn"], "intent": res["intent"], **self._detail(slug)}

        if action == "chat/stop":
            _only(data)
            self.chat.stop(slug)
            return 200, self._detail(slug)

        if action == "runs/new":
            _only(data, "repo", "prompt", "mode", "model", "effort", "linearRef")
            meta = self.store.load_meta(slug)
            repo = data.get("repo") or (meta.get("repos") or [None])[0]
            if not repo:
                raise campaign_store.invalid("Link a repository to this campaign before launching a run.")
            prompt = str(data.get("prompt") or "").strip()
            if not prompt:
                raise campaign_store.invalid("Enter a prompt for the new run.")
            mode = data.get("mode") if data.get("mode") in ("orc", "orc-plan", "orc-plan-session") else "orc-plan"
            launcher = self.context.get("campaign_run")
            if not callable(launcher):
                raise CampaignError(503, "Run launching is unavailable.", "unavailable")
            run_payload = {"repo": repo, "mode": mode, "prompt": prompt}
            if data.get("model"):
                run_payload["model"] = data["model"]
            if data.get("effort"):
                run_payload["effort"] = data["effort"]
            meta_fields = {"campaign": slug}
            if data.get("linearRef"):
                meta_fields["linearRef"] = str(data["linearRef"])
            reply = launcher(run_payload, meta_fields=meta_fields)
            if not reply.get("runId"):
                raise CampaignError(400, reply.get("error") or "Orc could not start this run.", "launch_failed")
            self.store.link_run(slug, reply["runId"], link=True)
            return 200, {"runId": reply["runId"], **self._detail(slug)}

        if action == "runs/link":
            _only(data, "runId", "link")
            link_flag = data.get("link", True) is True
            self.store.link_run(slug, str(data.get("runId") or ""), link=link_flag)
            return 200, self._detail(slug)

        if action == "automations":
            _only(data, "op", "id", "presetId", "enabled", "notify", "title", "trigger", "action", "prompt", "model", "effort", "target")
            op = data.get("op") or "create"
            if op == "enable_preset":
                self.store.enable_preset(slug, str(data.get("presetId") or ""))
            elif op == "toggle":
                self.store.update_automation(slug, str(data.get("id") or ""), enabled=bool(data.get("enabled")))
            elif op == "delete":
                self.store.delete_automation(slug, str(data.get("id") or ""))
            elif op == "run":
                state = self.store.read_automations(slug)
                item = next((i for i in state["items"] if i.get("id") == data.get("id")), None)
                if not item:
                    raise campaign_store.not_found("Automation not found.")
                self.scheduler.execute_item(slug, item, event_note="manual run")
            elif op == "create":
                self.store.add_automation(
                    slug,
                    title=str(data.get("title") or ""),
                    trigger=data.get("trigger") or {"type": "days", "days": ["mon"], "times": ["09:00"]},
                    action=str(data.get("action") or "remind"),
                    prompt=str(data.get("prompt") or ""),
                    model=str(data.get("model") or "claude-sonnet-5-5"),
                    effort=str(data.get("effort") or "medium"),
                    notify=bool(data.get("notify", True)),
                    target=str(data.get("target") or ""),
                )
            else:
                raise campaign_store.invalid("Unsupported automations op.")
            return 200, self._detail(slug)

        if action == "drafts":
            _only(data, "op", "id", "kind", "title", "body", "health", "parentPageId")
            op = data.get("op") or "create"
            detail = self._detail(slug)
            if op == "create":
                kind = data.get("kind") or "linear_update"
                if kind == "linear_update":
                    title, body, summary = campaign_engine.build_linear_update_draft(detail)
                elif kind == "notion_doc":
                    title, body, summary = campaign_engine.build_notion_doc_draft(detail)
                else:
                    raise campaign_store.invalid("Draft kind must be linear_update or notion_doc.")
                draft = self.store.add_draft(slug, kind, title, body, summary=summary)
                return 200, {"draft": draft, **self._detail(slug)}
            draft_id = str(data.get("id") or "")
            if op == "save":
                draft = self.store.update_draft(slug, draft_id, title=data.get("title"), body=data.get("body"))
                return 200, {"draft": draft, **self._detail(slug)}
            if op == "dismiss":
                self.store.delete_draft(slug, draft_id)
                return 200, self._detail(slug)
            if op == "post_linear":
                state = self.store.read_automations(slug)
                draft = next((d for d in state["drafts"] if d.get("id") == draft_id), None)
                if not draft:
                    raise campaign_store.not_found("Draft not found.")
                project_id = ((detail["campaign"].get("linear") or {}).get("projectId") or "")
                body_text = str(data.get("body") if data.get("body") is not None else draft.get("body") or "")
                if not self.context.get("allow_network"):
                    raise CampaignError(400, "Linear API is unavailable in previews.", "network_disabled")
                token = self._read_secret("LINEAR_API_KEY")
                posted = linear_client.post_project_update(token, project_id, body_text, health=str(data.get("health") or "onTrack"))
                updated = self.store.update_draft(
                    slug,
                    draft_id,
                    body=body_text,
                    status="posted",
                    postedAt=campaign_store.now_iso(),
                    externalUrl=posted.get("url") or "",
                )
                return 200, {"draft": updated, "posted": posted, **self._detail(slug)}
            if op == "export_notion":
                state = self.store.read_automations(slug)
                draft = next((d for d in state["drafts"] if d.get("id") == draft_id), None)
                body_text = str(data.get("body") if data.get("body") is not None else (draft or {}).get("body") or linear_client.export_notion_markdown(detail))
                title = str(data.get("title") or (draft or {}).get("title") or detail["campaign"]["name"])
                parent_id = str(data.get("parentPageId") or "").strip()
                if parent_id:
                    if not self.context.get("allow_network"):
                        raise CampaignError(400, "Notion API is unavailable in previews.", "network_disabled")
                    token = self._read_secret("NOTION_API_KEY")
                    created = linear_client.create_notion_page(token, parent_id, title, body_text)
                    meta = self.store.load_meta(slug)
                    if created.get("url"):
                        meta["notionUrl"] = created["url"]
                        self.store.save_meta(slug, meta)
                    if draft:
                        self.store.update_draft(slug, draft_id, body=body_text, status="posted", postedAt=campaign_store.now_iso(), externalUrl=created.get("url") or "")
                    return 200, {"exported": created, "markdown": body_text, **self._detail(slug)}
                return 200, {"markdown": body_text, **self._detail(slug)}
            raise campaign_store.invalid("Unsupported drafts op.")


def activate(context: dict) -> Service:
    return Service(context)
