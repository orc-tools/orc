"""Background orchestration, Playwright job runner, PR attachment, and watch_tick."""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import queue
import re
import subprocess
import tempfile
import threading
import time
from urllib.parse import urlsplit

import qa_steps

from . import accounts, guided, store, video

MARKER_START = "<!-- orc-qa-director:start -->"
MARKER_END = "<!-- orc-qa-director:end -->"
WATCH_INTERVAL_SECONDS = 30.0
SUBPROCESS_TIMEOUT = 240


class DirectorError(Exception):
    def __init__(self, status: int, message: str, code: str = "error"):
        super().__init__(message)
        self.status = status
        self.message = message
        self.code = code


def _is_local_url(url: str | None) -> bool:
    if not isinstance(url, str) or not url.strip():
        return False
    try:
        parsed = urlsplit(url.strip())
    except ValueError:
        return False
    host = (parsed.hostname or "").lower()
    return parsed.scheme in ("http", "https") and (
        host in ("127.0.0.1", "localhost", "::1") or host.endswith(".localhost")
    )


def _is_review_meta(meta: dict | None) -> bool:
    if not isinstance(meta, dict):
        return False
    route = meta.get("route")
    review = meta.get("review") if isinstance(meta.get("review"), dict) else {}
    qa = meta.get("qa") if isinstance(meta.get("qa"), dict) else {}
    return (route == "local-review" and bool(review.get("prUrl"))) or (route == "qa" and bool(qa.get("pr")))


def _read_steps_for_run(run_dir: Path, meta: dict) -> list[dict]:
    steps = (qa_steps.steps_for(str(run_dir), meta) or {}).get("steps")
    if steps:
        return steps
    return [{
        "id": "s1",
        "kind": "page",
        "title": "Home page smoke check",
        "path": "/",
        "do": "Open the home page and verify it renders.",
        "expect": "Page renders with visible content and no errors.",
    }]


def linked_pages(run_dir, meta):
    steps = (qa_steps.steps_for(str(run_dir), meta) or {}).get("steps", [])
    pages = {}
    for step in steps:
        if step.get("kind") != "page":
            continue
        path = step.get("path")
        if not qa_steps.root_relative(path):
            continue
        page = pages.setdefault(path, {"path": path, "id": step["id"], "title": step["title"], "stepIds": []})
        page["stepIds"].append(step["id"])
    return list(pages.values())


def _steps_digest(steps: list[dict], head: str = "") -> str:
    payload = json.dumps({"head": head, "steps": steps}, sort_keys=True).encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


def _format_ms(ms: int) -> str:
    secs = max(0, int(round(ms / 1000.0)))
    m, s = divmod(secs, 60)
    return f"{m}:{s:02d}"


class DirectorRunner:
    def __init__(self, context: dict, *, start_worker: bool = True):
        self.context = context
        self.module_dir = Path(__file__).resolve().parent
        self.repo_root = self.module_dir.parents[1]
        self.driver_path = self.module_dir / "driver.mjs"
        self.queue: queue.Queue = queue.Queue()
        self.lock = threading.RLock()
        self.stopping = threading.Event()
        self.active_job: dict | None = None
        self.active_proc: subprocess.Popen | None = None
        self.guides: dict[str, guided.Guide] = {}
        self.queued_runs: set[str] = set()
        self.last_watch_at = 0.0
        self.worker: threading.Thread | None = None
        if start_worker:
            self.worker = threading.Thread(target=self._worker_loop, name="qa-director-worker", daemon=True)
            self.worker.start()

    def config_dir(self) -> Path:
        found = self.context.get("config_dir")
        return Path(found() if callable(found) else found or Path(self.context["home"]) / ".orc")

    def runs_dir(self) -> Path:
        found = self.context.get("runs_dir")
        return Path(found() if callable(found) else found or Path(self.context["home"]) / ".orc/runs")

    def run_meta(self, run_id: str) -> dict:
        fn = self.context.get("run_meta")
        if callable(fn):
            return fn(run_id) or {}
        return store.read_json(self.runs_dir() / run_id / "meta.json", {}) or {}

    def tools(self) -> dict:
        return video.probe_tools(self.repo_root)

    def settings(self) -> dict:
        return store.read_settings(self.config_dir())

    def update_settings(self, patch: dict) -> dict:
        return store.save_settings(self.config_dir(), patch)

    def status(self, run_id: str | None = None) -> dict:
        with self.lock:
            active = dict(self.active_job) if self.active_job else None
            queued = sorted(self.queued_runs)
        out = {
            "tools": self.tools(),
            "settings": self.settings(),
            "active": active,
            "queued": queued,
        }
        if run_id and store.valid_run_id(run_id):
            out["run"] = self.run_detail(run_id)
        return out

    def run_detail(self, run_id: str) -> dict:
        if not store.valid_run_id(run_id):
            raise DirectorError(400, "Invalid run ID.", "invalid_run")
        rdir = store.run_dir_for(self.runs_dir(), run_id)
        if not rdir.is_dir():
            raise DirectorError(404, "Run not found on this machine.", "missing_run")
        meta = self.run_meta(run_id)
        manifest = store.read_manifest(self.runs_dir(), run_id)
        live = store.read_live_state(self.runs_dir(), run_id)
        app_state = self._app_state(run_id, meta)
        main_state = self._main_state(meta)
        steps = _read_steps_for_run(rdir, meta)
        with self.lock:
            is_active = bool(self.active_job and self.active_job.get("runId") == run_id)
            is_queued = run_id in self.queued_runs
            account_job = self.active_job.get("account") if is_active else None
        available = accounts.eligible(self.context, meta, app_state)
        recordings = store.read_json(store.director_dir(self.runs_dir(), run_id) / "accounts.json", {})
        review = meta.get("review") if isinstance(meta.get("review"), dict) else {}
        qa = meta.get("qa") if isinstance(meta.get("qa"), dict) else {}
        is_review = _is_review_meta(meta)
        return {
            "runId": run_id,
            "title": review.get("prTitle") or (qa.get("pr") or {}).get("title") or meta.get("title") or run_id,
            "isReview": is_review,
            "hasPrBody": (rdir / "pr-body.md").is_file(),
            "app": app_state,
            "main": main_state,
            "steps": steps,
            "manifest": manifest,
            "canUseAccounts": available,
            "pageCount": len(linked_pages(rdir, meta)) if available else 0,
            "guided": self.guided(run_id),
            "accountJob": account_job,
            "recordings": list(recordings.values()),
            "live": live if is_active and not account_job else None,
            "recording": is_active,
            "queued": is_queued,
            "actions": store.read_json(store.director_dir(self.runs_dir(), run_id) / "actions.json", []),
            "consoleErrors": store.read_json(store.director_dir(self.runs_dir(), run_id) / "console.json", []),
            "networkErrors": store.read_json(store.director_dir(self.runs_dir(), run_id) / "network.json", []),
        }

    def _app_state(self, run_id: str, meta: dict) -> dict:
        fn = self.context.get("qa_app_state")
        if callable(fn):
            try:
                res = fn(run_id, meta)
                if isinstance(res, dict):
                    return res
            except Exception:
                pass
        return {"state": "stopped", "url": None}

    def _main_state(self, meta: dict) -> dict:
        fn = self.context.get("qa_main_state")
        if callable(fn):
            try:
                res = fn(meta)
                if isinstance(res, dict):
                    return res
            except Exception:
                pass
        return {"state": "stopped", "url": None}

    def _resolve_app_url(self, run_id: str, explicit_url: str | None) -> str:
        if explicit_url:
            if not _is_local_url(explicit_url):
                raise DirectorError(400, "App URL must be a localhost or 127.0.0.1 HTTP address.", "invalid_url")
            return explicit_url.strip()
        meta = self.run_meta(run_id)
        app = self._app_state(run_id, meta)
        url = app.get("url")
        if _is_local_url(url):
            return url
        rdir = store.run_dir_for(self.runs_dir(), run_id)
        for step in _read_steps_for_run(rdir, meta):
            if _is_local_url(step.get("url")):
                return step["url"]
        raise DirectorError(
            409,
            "Start the run’s app server before recording.",
            "app_not_running",
        )

    def _ensure_tools(self) -> dict:
        t = self.tools()
        if not t["ok"]:
            raise DirectorError(409, " ".join(t["issues"]), "missing_tools")
        return t

    def provider(self, run_id):
        store.run_dir_for(self.runs_dir(), run_id)
        meta = self.run_meta(run_id)
        return accounts.Accounts(self.context, self.config_dir(), run_id, meta, self._app_state(run_id, meta))

    def start_accounts(self, run_id, email, favourites=None):
        self._ensure_tools()
        provider = self.provider(run_id)
        fav = provider.favourites()
        if email is None:
            emails = [a["email"] for a in provider.list("")["accounts"]
                      if a["available"] and a["label"] is not None]
            if emails != favourites:
                raise accounts.Unavailable("Favourites changed. Reopen Record as and try again.")
        else:
            emails = [provider.resolve(email)["email"]]
        if not emails:
            raise accounts.Unavailable("Choose an available favourite on this branch.")
        rdir = store.run_dir_for(self.runs_dir(), run_id)
        meta = self.run_meta(run_id)
        pages = linked_pages(rdir, meta)
        if not pages:
            raise accounts.Unavailable("This checklist has no linked pages.")
        return self._enqueue({"kind": "accounts", "runId": run_id, "appUrl": provider.url,
                              "pages": pages, "emails": emails, "labels": fav})

    def execute_accounts(self, job):
        run_id = job["runId"]
        root = store.director_dir(self.runs_dir(), run_id)
        root.mkdir(parents=True, exist_ok=True)
        index = root / "accounts.json"
        results = store.read_json(index, {})
        cfg = self.settings()
        for number, email in enumerate(job["emails"], 1):
            if self.stopping.is_set():
                return
            identity = accounts.key(email)
            label = job["labels"].get(email.lower()) or email
            with self.lock:
                self.active_job["account"] = {"email": email, "label": label, "number": number,
                                              "total": len(job["emails"])}
            entry = {**results.get(identity, {}), "email": email, "label": label, "error": None}
            try:
                provider = self.provider(run_id)
                if provider.url != job["appUrl"]:
                    raise accounts.Unavailable("The branch changed. Choose a test account again.")
                account = provider.resolve(email)
                url, login = provider.session(account)
                with tempfile.TemporaryDirectory() as temp:
                    payload = {"mode": "account", "directorDir": temp, "appUrl": url,
                               "steps": job["pages"], "viewport": store.VIEWPORTS[cfg["viewport"]],
                               "showOverlay": cfg["showOverlay"]}
                    result = self._run_driver(payload, secret=login)
                    if not result.get("authenticated"):
                        raise accounts.Unavailable("Sign-in failed. Retry or choose another account.")
                    chapters = result["chapters"]
                    filename = f"accounts/{identity}.mp4"
                    video.encode_mp4(Path(result["rawVideoPath"]), root / filename, chapters=chapters,
                                     total_ms=result["durationMs"], fps=cfg["fps"])
                    entry.update(video=filename, recordedAt=store.now_iso(), chapters=chapters,
                                 durationMs=result["durationMs"], team=account["team"])
            except accounts.Unavailable as exc:
                entry["error"] = str(exc)
            except Exception:
                entry["error"] = "Could not record these pages. Check the app and retry."
            results[identity] = entry
            store.write_json_atomic(index, results)

    def start_walkthrough(
        self,
        run_id: str,
        *,
        app_url: str | None = None,
        viewport: str | None = None,
        include_break_it: bool | None = None,
        step_ids: list[str] | None = None,
        auto_triggered: bool = False,
    ) -> dict:
        self._ensure_tools()
        rdir = store.run_dir_for(self.runs_dir(), run_id)
        if not rdir.is_dir():
            raise DirectorError(404, "Run not found.", "missing_run")
        resolved_url = self._resolve_app_url(run_id, app_url)
        cfg = self.settings()
        vp_key = viewport if viewport in store.VIEWPORTS else cfg["viewport"]
        break_it = cfg["includeBreakIt"] if include_break_it is None else bool(include_break_it)
        job = {
            "kind": "walkthrough",
            "runId": run_id,
            "appUrl": resolved_url,
            "viewport": vp_key,
            "includeBreakIt": break_it,
            "stepIds": list(step_ids) if isinstance(step_ids, list) else None,
            "autoTriggered": auto_triggered,
            "settings": cfg,
        }
        return self._enqueue(job)

    def start_before_after(self, run_id: str, *, base_url: str | None = None) -> dict:
        self._ensure_tools()
        manifest = store.read_manifest(self.runs_dir(), run_id)
        if not manifest or not (store.director_dir(self.runs_dir(), run_id) / "trace.json").is_file():
            raise DirectorError(409, "Record a walkthrough first before generating a Before / After diff.", "missing_walkthrough")
        meta = self.run_meta(run_id)
        resolved_base = base_url or self._main_state(meta).get("url")
        if not _is_local_url(resolved_base):
            raise DirectorError(
                409,
                "Main branch app server is not running. Start Main in the QA window (or pass baseUrl) first.",
                "main_not_running",
            )
        return self._enqueue({
            "kind": "before-after",
            "runId": run_id,
            "baseUrl": resolved_base.strip(),
            "settings": self.settings(),
        })

    def start_break_it(self, run_id: str, *, app_url: str | None = None, budget_seconds: int | None = None) -> dict:
        self._ensure_tools()
        rdir = store.run_dir_for(self.runs_dir(), run_id)
        if not rdir.is_dir():
            raise DirectorError(404, "Run not found.", "missing_run")
        resolved_url = self._resolve_app_url(run_id, app_url)
        cfg = self.settings()
        budget = int(budget_seconds or cfg["breakItBudgetSeconds"])
        return self._enqueue({
            "kind": "break-it",
            "runId": run_id,
            "appUrl": resolved_url,
            "budgetSeconds": max(15, min(180, budget)),
            "settings": cfg,
        })

    def _busy(self, run_id):
        return (run_id in self.guides or run_id in self.queued_runs
                or self.active_job and self.active_job.get("runId") == run_id)

    def guided(self, run_id, body=None):
        root = store.run_dir_for(self.runs_dir(), run_id)
        if not root.is_dir():
            raise DirectorError(404, "Run not found.", "missing_run")
        with self.lock:
            if body is not None:
                meta = self.run_meta(run_id)
                document = qa_steps.steps_for(str(root), meta) or {}
                steps = document.get("steps", [])
                if body.get("action") == "start":
                    if self._busy(run_id):
                        raise DirectorError(409, "A recording is already open for this run.", "already_running")
                    index = next((i for i, s in enumerate(steps) if s["id"] == body.get("step")), None)
                    if index is None or body.get("hash") != qa_steps.step_hash(steps[index]):
                        guided.conflict()
                    if steps[index]["kind"] not in ("page", "api"):
                        guided.conflict("Run this step manually from the QA checklist.")
                    url = self._resolve_app_url(run_id, None)
                    guide = guided.Guide(self, run_id, steps, index, url, self._ensure_tools())
                    self.guides[run_id] = guide
                    guide.start()
                elif run_id in self.guides:
                    self.guides[run_id].apply(body, document)
                else:
                    guided.conflict("That session has ended. Start Auto-QA again.")
            if run_id in self.guides:
                return self.guides[run_id].detail()
            return {"state": "idle", "clips": guided.clips_for(root / "qa" / "director")}

    def _enqueue(self, job: dict) -> dict:
        run_id = job["runId"]
        with self.lock:
            if self._busy(run_id):
                raise DirectorError(409, "Auto-QA is already recording this run.", "already_running")
            self.queued_runs.add(run_id)
            self.queue.put(job)
        return {"ok": True, "queued": True, "runId": run_id, "kind": job["kind"]}

    def control(self, run_id: str, action: str, payload: dict | None = None) -> dict:
        if action not in ("pause", "resume", "stop", "click", "type", "press", "goto", "scroll"):
            raise DirectorError(400, "Unknown control action.", "invalid_action")
        with self.lock:
            active_here = (self.active_job and self.active_job.get("runId") == run_id
                           and self.active_job.get("kind") != "accounts")
        if not active_here:
            raise DirectorError(409, "No active Auto-QA recording for this run.", "not_recording")
        cmd = store.write_control(self.runs_dir(), run_id, action, payload)
        return {"ok": True, "control": cmd}

    def attach_to_pr(self, run_id: str, fmt: str | None = None) -> dict:
        rdir = store.run_dir_for(self.runs_dir(), run_id)
        pr_path = rdir / "pr-body.md"
        if not pr_path.is_file():
            raise DirectorError(409, "This run has no pr-body.md yet.", "missing_pr_body")
        manifest = store.read_manifest(self.runs_dir(), run_id)
        if not manifest or manifest.get("state") != "ready":
            raise DirectorError(409, "Record a QA walkthrough before attaching to the PR body.", "missing_walkthrough")
        chosen = fmt if fmt in ("gif", "mp4") else self.settings()["attachFormat"]
        ddir = store.director_dir(self.runs_dir(), run_id)
        if chosen == "mp4" and not (ddir / "walkthrough.mp4").is_file():
            chosen = "gif"
        if chosen == "gif" and not (ddir / "walkthrough.gif").is_file():
            chosen = "mp4"
        media_rel = f"qa/director/walkthrough.{chosen}"
        if not (rdir / media_rel).is_file():
            raise DirectorError(409, "Recorded walkthrough media file was not found.", "missing_media")

        chapters = manifest.get("chapters") or []
        summary = manifest.get("summary") or {}
        lines = [
            MARKER_START,
            "## QA Walkthrough",
            "",
            (f"![QA walkthrough]({media_rel})" if chosen == "gif"
             else f"[Watch QA walkthrough video ({_format_ms(manifest.get('durationMs', 0))})]({media_rel})"),
            "",
            f"Recorded {_format_ms(manifest.get('durationMs', 0))} · {summary.get('passed', 0)} passed, "
            f"{summary.get('failed', 0)} failed, {summary.get('warned', 0)} warned, {summary.get('skipped', 0)} skipped.",
            "",
            "| Step | Time | Result | Notes |",
            "| --- | --- | --- | --- |",
        ]
        for ch in chapters:
            note = str(ch.get("reason") or "").replace("|", "\\|").replace("\n", " ")[:120]
            lines.append(f"| {ch.get('title', ch.get('stepId'))} | {_format_ms(ch.get('startMs', 0))} | {ch.get('verdict', 'pass')} | {note} |")

        ba = manifest.get("beforeAfter") or {}
        if ba.get("state") == "ready" and (ddir / "before-after.gif").is_file():
            lines.extend(["", "### Before / After diff", "", "![Before and after QA comparison](qa/director/before-after.gif)"])

        findings = (manifest.get("breakIt") or {}).get("findings") or []
        if findings:
            lines.extend(["", f"### Exploratory Break-It ({len(findings)} finding{'s' if len(findings) != 1 else ''})", ""])
            for f in findings:
                lines.append(f"- **{f.get('title')}** (`{f.get('route')}`): {f.get('detail')}")

        lines.append(MARKER_END)
        block = "\n".join(lines)

        original = pr_path.read_text(encoding="utf-8")
        pattern = re.compile(re.escape(MARKER_START) + r".*?" + re.escape(MARKER_END), re.S)
        if pattern.search(original):
            updated = pattern.sub(lambda _m: block, original, count=1)
        else:
            updated = original.rstrip() + "\n\n" + block + "\n"
        pr_path.write_text(updated, encoding="utf-8")

        manifest["attachedToPrAt"] = store.now_iso()
        manifest["attachedFormat"] = chosen
        store.write_manifest(self.runs_dir(), run_id, manifest)
        return {"ok": True, "format": chosen, "media": media_rel, "manifest": manifest}

    def send_failure_to_build(self, run_id: str, target_id: str | None = None) -> dict:
        meta = self.run_meta(run_id)
        if _is_review_meta(meta):
            raise DirectorError(
                403,
                "Failure hand-off to Build is only available for your own runs, not colleagues' pull requests.",
                "review_forbidden",
            )
        manifest = store.read_manifest(self.runs_dir(), run_id)
        if not manifest:
            raise DirectorError(409, "No Auto-QA recording exists for this run.", "missing_walkthrough")

        item = None
        kind = "chapter"
        if target_id:
            item = next((ch for ch in (manifest.get("chapters") or []) if ch.get("stepId") == target_id), None)
            if item is None:
                item = next((f for f in ((manifest.get("breakIt") or {}).get("findings") or []) if f.get("id") == target_id), None)
                if item is not None:
                    kind = "break-it"
        if item is None:
            item = next((ch for ch in (manifest.get("chapters") or []) if ch.get("verdict") in ("fail", "warn")), None)
        if item is None:
            findings = (manifest.get("breakIt") or {}).get("findings") or []
            if findings:
                item = findings[0]
                kind = "break-it"
        if item is None:
            raise DirectorError(409, "No failing chapter or Break-It finding to send.", "no_failure")

        ddir = store.director_dir(self.runs_dir(), run_id)
        spec_text = ""
        if item.get("spec") and (ddir / item["spec"]).is_file():
            spec_text = (ddir / item["spec"]).read_text(encoding="utf-8")

        title = item.get("title") or item.get("stepId") or item.get("id")
        detail = item.get("reason") or item.get("detail") or ""
        ts = _format_ms(item.get("startMs", 0))
        brief_lines = [
            f"Fix Auto-QA failure: {title}",
            "",
            f"- Source: {'Break-It probe' if kind == 'break-it' else 'QA step ' + str(item.get('stepId', ''))} at {ts}",
            f"- Route: `{item.get('route') or item.get('path') or '/'}`",
            f"- Failure: {detail}",
        ]
        if item.get("clip"):
            brief_lines.append(f"- Repro clip: `qa/director/{item['clip']}`")
        if item.get("consoleErrors"):
            brief_lines.extend(["", "Console errors:"])
            for err in item["consoleErrors"][:5]:
                brief_lines.append(f"- [{_format_ms(err.get('offsetMs', 0))}] {err.get('text')}")
        if item.get("networkErrors"):
            brief_lines.extend(["", "Network errors:"])
            for err in item["networkErrors"][:5]:
                brief_lines.append(f"- [{_format_ms(err.get('offsetMs', 0))}] {err.get('status')} {err.get('method')} {err.get('url')}")
        if spec_text:
            brief_lines.extend(["", "Generated Playwright repro spec:", "```js", spec_text.strip(), "```"])
        brief = "\n".join(brief_lines) + "\n"
        (ddir / "failure-brief.md").write_text(brief, encoding="utf-8")

        # Also annotate qa/results.json when the failure corresponds to a QA step.
        if kind == "chapter" and item.get("stepId"):
            try:
                rdir = store.run_dir_for(self.runs_dir(), run_id)
                doc = qa_steps.steps_for(str(rdir), meta)
                step = next((s for s in (doc or {}).get("steps", []) if s["id"] == item["stepId"]), None)
                if step:
                    results = qa_steps.read_results(str(rdir))
                    entry = qa_steps.entry_for(results, step)
                    entry["verdict"] = "fail"
                    entry["note"] = f"[Auto-QA {ts}] {detail}"[:qa_steps.MAX_NOTE]
                    qa_steps.write_results(str(rdir), results)
            except Exception:
                pass

        return {"ok": True, "briefPath": "qa/director/failure-brief.md", "brief": brief}

    def watch_tick(self) -> None:
        if self.stopping.is_set() or not self.context.get("is_enabled", lambda: True)():
            return
        if self.context.get("is_preview", lambda: False)():
            return
        now = time.monotonic()
        if now - self.last_watch_at < WATCH_INTERVAL_SECONDS:
            return
        self.last_watch_at = now
        cfg = self.settings()
        if not cfg.get("autoRunReviews") and not cfg.get("autoRunShip"):
            return
        tools = self.tools()
        if not tools["ok"]:
            return
        state = store.read_state(self.config_dir())
        recorded = state.setdefault("recorded", {})
        runs_dir = self.runs_dir()
        if not runs_dir.is_dir():
            return
        for run_id in os.listdir(runs_dir):
            if not store.valid_run_id(run_id):
                continue
            rdir = runs_dir / run_id
            if not (rdir / "qa" / "steps.json").is_file():
                continue
            meta = self.run_meta(run_id)
            if not meta or meta.get("status") in ("cancelled", "complete", "merged"):
                continue
            is_review = _is_review_meta(meta)
            at_ship = meta.get("status") == "awaiting-gate" and meta.get("phase") in ("ship-review", "ship")
            if is_review and not cfg.get("autoRunReviews"):
                continue
            if not is_review and not (at_ship and cfg.get("autoRunShip")):
                continue
            app = self._app_state(run_id, meta)
            if app.get("state") != "running" or not _is_local_url(app.get("url")):
                continue
            steps = _read_steps_for_run(rdir, meta)
            head = meta.get("head") or ""
            digest = _steps_digest(steps, head)
            if (recorded.get(run_id) or {}).get("digest") == digest:
                continue
            recorded[run_id] = {"digest": digest, "at": store.now_iso()}
            store.save_state(self.config_dir(), state)
            with self.lock:
                if run_id in self.guides:
                    continue
            try:
                self.start_walkthrough(run_id, app_url=app["url"], auto_triggered=True)
            except DirectorError:
                pass
            break

    def deactivate(self) -> bool:
        self.stopping.set()
        with self.lock:
            for guide in list(self.guides.values()):
                guide.close()
            proc = self.active_proc
            active_run = self.active_job.get("runId") if self.active_job else None
        if active_run:
            try:
                store.write_control(self.runs_dir(), active_run, "stop")
            except Exception:
                pass
        if proc and proc.poll() is None:
            try:
                proc.terminate()
                proc.wait(timeout=3)
            except Exception:
                try:
                    proc.kill()
                except Exception:
                    pass
        self.queue.put(None)
        if self.worker and self.worker.is_alive():
            self.worker.join(timeout=4)
        return not (self.worker and self.worker.is_alive())

    # ---------- Worker execution ----------

    def _worker_loop(self) -> None:
        while not self.stopping.is_set():
            job = self.queue.get()
            if job is None:
                break
            run_id = job["runId"]
            with self.lock:
                self.queued_runs.discard(run_id)
                self.active_job = {"runId": run_id, "kind": job["kind"], "startedAt": store.now_iso()}
            try:
                if job["kind"] == "accounts":
                    self.execute_accounts(job)
                elif job["kind"] == "walkthrough":
                    self.execute_walkthrough_sync(job)
                elif job["kind"] == "before-after":
                    self.execute_before_after_sync(job)
                elif job["kind"] == "break-it":
                    self.execute_break_it_sync(job)
            except Exception as exc:
                self._record_failure(run_id, str(exc))
            finally:
                with self.lock:
                    self.active_job = None
                    self.active_proc = None
                self.queue.task_done()

    def _run_driver(self, job_payload: dict, *, secret=None) -> dict:
        tools = self._ensure_tools()
        ddir = Path(job_payload["directorDir"])
        ddir.mkdir(parents=True, exist_ok=True)
        job_file = ddir / f"job-{job_payload['mode']}.json"
        result_file = ddir / f"result-{job_payload['mode']}.json"
        job_payload["resultPath"] = str(result_file)
        job_payload["playwrightPath"] = tools["playwright"]
        store.write_json_atomic(job_file, job_payload)

        proc = subprocess.Popen(
            [tools["node"], str(self.driver_path), "--job", str(job_file)],
            stdin=subprocess.PIPE if secret else subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
        with self.lock:
            self.active_proc = proc
        try:
            stdout, stderr = proc.communicate(input=secret, timeout=SUBPROCESS_TIMEOUT)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.communicate()
            raise RuntimeError("Playwright recording timed out.")
        finally:
            with self.lock:
                self.active_proc = None
        if proc.returncode != 0 and secret:
            raise accounts.Unavailable("Recording failed. Check the local app and retry.")
        if proc.returncode != 0:
            err_lines = (stderr or stdout or "").strip().splitlines()
            raise RuntimeError(err_lines[-1] if err_lines else f"Driver exited {proc.returncode}")
        result = store.read_json(result_file)
        if not isinstance(result, dict):
            raise RuntimeError("Driver finished without writing result JSON.")
        return result

    def execute_walkthrough_sync(self, job: dict) -> dict:
        run_id = job["runId"]
        rdir = store.run_dir_for(self.runs_dir(), run_id)
        ddir = store.director_dir(self.runs_dir(), run_id)
        ddir.mkdir(parents=True, exist_ok=True)
        meta = self.run_meta(run_id)
        cfg = job.get("settings") or self.settings()
        vp_key = job.get("viewport") if job.get("viewport") in store.VIEWPORTS else cfg["viewport"]
        vp = store.VIEWPORTS[vp_key]
        steps = _read_steps_for_run(rdir, meta)
        if job.get("stepIds"):
            wanted = set(job["stepIds"])
            filtered = [s for s in steps if s.get("id") in wanted]
            if filtered:
                steps = filtered

        result = self._run_driver({
            "mode": "walkthrough",
            "runId": run_id,
            "directorDir": str(ddir),
            "appUrl": job["appUrl"],
            "isReview": _is_review_meta(meta),
            "viewport": {"width": vp["width"], "height": vp["height"]},
            "showOverlay": cfg.get("showOverlay", True),
            "steps": steps,
        })

        raw_video = Path(result["rawVideoPath"]) if result.get("rawVideoPath") else None
        if not raw_video or not raw_video.is_file():
            raise RuntimeError("No video file was produced by Playwright.")

        chapters = result.get("chapters") or []
        duration_ms = int(result.get("durationMs") or 0)
        mp4_path = ddir / "walkthrough.mp4"
        gif_path = ddir / "walkthrough.gif"
        video.encode_mp4(raw_video, mp4_path, chapters=chapters, total_ms=duration_ms, fps=cfg.get("fps", 18))
        video.encode_gif(mp4_path, gif_path)

        # Slice short clips for failing/warning chapters so reviewers can jump straight to them.
        hashes = {step["id"]: qa_steps.step_hash(step) for step in steps}
        for ch in chapters:
            ch["hash"] = hashes.get(ch.get("stepId"))
            if ch.get("verdict") in ("fail", "warn"):
                clip_rel = f"clips/{ch['stepId']}.mp4"
                try:
                    video.slice_clip(mp4_path, ch["startMs"], ch["endMs"], ddir / clip_rel)
                    ch["clip"] = clip_rel
                except Exception:
                    pass

        store.write_json_atomic(ddir / "chapters.json", chapters)
        store.write_json_atomic(ddir / "trace.json", result.get("trace") or [])
        store.write_json_atomic(ddir / "actions.json", result.get("actions") or [])
        store.write_json_atomic(ddir / "console.json", result.get("consoleErrors") or [])
        store.write_json_atomic(ddir / "network.json", result.get("networkErrors") or [])

        existing = store.read_manifest(self.runs_dir(), run_id) or {}
        manifest = {
            **existing,
            "state": "ready",
            "error": None,
            "recordedAt": store.now_iso(),
            "appUrl": job["appUrl"],
            "viewport": vp_key,
            "durationMs": duration_ms,
            "video": "walkthrough.mp4",
            "gif": "walkthrough.gif",
            "chapters": chapters,
            "summary": {
                "total": len(chapters),
                "passed": sum(1 for c in chapters if c.get("verdict") == "pass"),
                "failed": sum(1 for c in chapters if c.get("verdict") == "fail"),
                "warned": sum(1 for c in chapters if c.get("verdict") == "warn"),
                "blocked": sum(1 for c in chapters if c.get("verdict") == "Blocked"),
                "skipped": sum(1 for c in chapters if c.get("verdict") == "skipped"),
                "consoleErrors": len(result.get("consoleErrors") or []),
                "networkErrors": len(result.get("networkErrors") or []),
            },
        }
        store.write_manifest(self.runs_dir(), run_id, manifest)
        store.write_json_atomic(ddir / "live-state.json", {
            "state": "ready", "mode": "walkthrough", "paused": False,
            "elapsedMs": duration_ms, "updatedAt": store.now_iso(),
        })

        if job.get("includeBreakIt"):
            self.execute_break_it_sync({
                "kind": "break-it",
                "runId": run_id,
                "appUrl": job["appUrl"],
                "budgetSeconds": cfg.get("breakItBudgetSeconds", 45),
                "settings": cfg,
            })

        if job.get("autoTriggered") and _is_review_meta(meta):
            push = self.context.get("send_push")
            if callable(push):
                try:
                    summary = manifest["summary"]
                    push(
                        f"Auto-QA: {meta.get('title') or run_id}",
                        f"Video briefing ready ({summary['passed']} passed, {summary['failed']} failed).",
                    )
                except Exception:
                    pass
        return store.read_manifest(self.runs_dir(), run_id) or manifest

    def execute_before_after_sync(self, job: dict) -> dict:
        run_id = job["runId"]
        ddir = store.director_dir(self.runs_dir(), run_id)
        trace = store.read_json(ddir / "trace.json", [])
        after_mp4 = ddir / "walkthrough.mp4"
        if not after_mp4.is_file() or not trace:
            raise RuntimeError("Record a walkthrough before generating Before / After.")
        manifest = store.read_manifest(self.runs_dir(), run_id) or {}
        vp_key = manifest.get("viewport") if manifest.get("viewport") in store.VIEWPORTS else "desktop"
        vp = store.VIEWPORTS[vp_key]
        cfg = job.get("settings") or self.settings()

        result = self._run_driver({
            "mode": "replay-before",
            "runId": run_id,
            "directorDir": str(ddir),
            "baseUrl": job["baseUrl"],
            "viewport": {"width": vp["width"], "height": vp["height"]},
            "showOverlay": cfg.get("showOverlay", True),
            "trace": trace,
        })
        raw_before = Path(result["rawVideoPath"]) if result.get("rawVideoPath") else None
        if not raw_before or not raw_before.is_file():
            raise RuntimeError("Before-branch replay did not produce a video.")
        before_mp4 = ddir / "before.mp4"
        video.encode_mp4(raw_before, before_mp4, fps=cfg.get("fps", 18))
        combo_mp4 = ddir / "before-after.mp4"
        combo_gif = ddir / "before-after.gif"
        video.compose_before_after(before_mp4, after_mp4, combo_mp4, dst_gif=combo_gif)

        manifest["beforeAfter"] = {
            "state": "ready",
            "video": "before-after.mp4",
            "gif": "before-after.gif",
            "beforeVideo": "before.mp4",
            "afterVideo": "walkthrough.mp4",
            "baseUrl": job["baseUrl"],
            "createdAt": store.now_iso(),
        }
        store.write_manifest(self.runs_dir(), run_id, manifest)
        return manifest

    def execute_break_it_sync(self, job: dict) -> dict:
        run_id = job["runId"]
        rdir = store.run_dir_for(self.runs_dir(), run_id)
        ddir = store.director_dir(self.runs_dir(), run_id)
        ddir.mkdir(parents=True, exist_ok=True)
        meta = self.run_meta(run_id)
        cfg = job.get("settings") or self.settings()
        steps = _read_steps_for_run(rdir, meta)

        result = self._run_driver({
            "mode": "break-it",
            "runId": run_id,
            "directorDir": str(ddir),
            "appUrl": job["appUrl"],
            "budgetSeconds": int(job.get("budgetSeconds") or 45),
            "viewport": {"width": 1280, "height": 800},
            "showOverlay": cfg.get("showOverlay", True),
            "steps": steps,
        })
        raw_video = Path(result["rawVideoPath"]) if result.get("rawVideoPath") else None
        break_mp4 = ddir / "break-it.mp4"
        if raw_video and raw_video.is_file():
            video.encode_mp4(raw_video, break_mp4, fps=cfg.get("fps", 18))

        findings = result.get("findings") or []
        for finding in findings:
            if break_mp4.is_file():
                clip_rel = f"clips/{finding['id']}.mp4"
                try:
                    video.slice_clip(break_mp4, finding["startMs"], finding["endMs"], ddir / clip_rel)
                    finding["clip"] = clip_rel
                except Exception:
                    pass

        manifest = store.read_manifest(self.runs_dir(), run_id) or {"state": "none", "chapters": [], "summary": {}}
        manifest["breakIt"] = {
            "state": "ready",
            "video": "break-it.mp4" if break_mp4.is_file() else None,
            "findings": findings,
            "durationMs": int(result.get("durationMs") or 0),
            "createdAt": store.now_iso(),
        }
        store.write_manifest(self.runs_dir(), run_id, manifest)
        return manifest

    def _record_failure(self, run_id: str, message: str) -> None:
        try:
            existing = store.read_manifest(self.runs_dir(), run_id) or {}
            existing["state"] = "error" if existing.get("state") != "ready" else "ready"
            existing["error"] = message
            existing["failedAt"] = store.now_iso()
            store.write_manifest(self.runs_dir(), run_id, existing)
            store.write_json_atomic(store.director_dir(self.runs_dir(), run_id) / "live-state.json", {
                "state": "error", "error": message, "updatedAt": store.now_iso(),
            })
        except Exception:
            pass
