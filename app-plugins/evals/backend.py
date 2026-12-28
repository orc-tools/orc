"""The Evals page's routes, and the thread that measures a benchmark's
candidates as each one stops, both only while the plugin is enabled."""
from __future__ import annotations

import json
import mimetypes
from pathlib import Path, PurePosixPath
import re
import threading
from urllib.parse import unquote

import orchestrate_rules

from . import eval_advice, eval_bench, eval_page, eval_report

PREFIX = "/api/evals"
# Orc's own routes start with a dot, which no run's id does.
BENCHMARK = PREFIX + "/.benchmark"
PICTURE = PREFIX + "/.practice/order.png"
RUN = r"[A-Za-z0-9][A-Za-z0-9_.-]{0,190}"
PAGE = re.compile(r"/api/evals/\.(page|chat|undo)/(%s)" % RUN)
SITE = re.compile(r"/api/evals/(%s)/site/(\d{1,2})/(.+)" % RUN)
REPORT = re.compile(r"/api/evals/(%s)" % RUN)
BODY_LIMIT = 64 * 1024
MEASURE_EVERY = 10
FILE_MAX = 32 * 1024 * 1024
HOST = re.compile(r"[A-Za-z0-9.\-\[\]:]{1,255}\Z")
FONTS = (".woff2", ".woff", ".ttf", ".otf")
# What a page a candidate built may load from beside it.
SITE_TYPES = {".html": "text/html", ".htm": "text/html", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript",
              ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".woff": "font/woff",
              ".ttf": "font/ttf", ".otf": "font/otf"}


def site_policy(host, base):
    """A candidate's page runs as a mockup does: its own script and the files
    beside it, in an origin of its own that cannot read or call Orc."""
    own = " http://%s%s https://%s%s" % (host, base, host, base) if isinstance(host, str) and HOST.fullmatch(host) else ""
    return ("sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'%s; style-src 'unsafe-inline'%s; "
            "img-src data: blob:%s; media-src data: blob:%s; font-src data:%s; form-action 'none'; base-uri 'none'; "
            "frame-src 'none'; frame-ancestors 'self'; webrtc 'block'" % ((own,) * 5))


class Service:
    def __init__(self, context):
        self.context = context
        self.runs_dir, self.config_dir = context["runs_dir"], context["config_dir"]
        self.reader = eval_report.Reader(self.runs_dir, context["run_metas"], context["run_meta"])
        self.pages = eval_page.Pages(self.reader, self.runs_dir, self.config_dir, eval_report.standings, self.advice)
        self._stop, self._wake, self._starting = threading.Event(), threading.Event(), threading.Lock()
        self._thread = threading.Thread(target=self._watch, name="evals-measure", daemon=True)
        self._thread.start()

    # ---------- Measuring a benchmark ----------

    def _watch(self):
        while not self._stop.is_set():
            self._wake.wait(MEASURE_EVERY)
            self._wake.clear()
            if self._stop.is_set() or not self.context["run_schedules"]() or not self.context["is_enabled"]():
                continue
            try:
                self.measure()
            except Exception as error:  # noqa: BLE001  one bad eval must not end the thread
                print("evals: could not measure a benchmark: %s" % error)

    def measure(self):
        """Measure every benchmark candidate that has stopped and has no
        result yet. Returns how many it measured."""
        done = 0
        for entry in self.context["run_metas"]():
            if not eval_report.is_eval(entry["meta"]) or not isinstance(entry["meta"].get("evalsBenchmark"), dict):
                continue
            for child in entry["meta"]["evals"].get("children") or []:
                if not child.get("settledAt") or not child.get("childRunId"):
                    continue
                folder = Path(self.runs_dir()) / entry["id"] / eval_report.MEASURED / str(child["index"])
                if (folder / "result.json").is_file():
                    continue
                self._measure_one(entry["meta"], child["childRunId"], folder)
                done += 1
        return done

    def _measure_one(self, parent, child_id, folder):
        meta = self.context["run_meta"](child_id) or {}
        repo = parent.get("mainRepoPath") or parent.get("repoPath")
        worktree = meta.get("worktree") if isinstance(meta.get("worktree"), dict) else {}
        try:
            with eval_bench.tempfile.TemporaryDirectory(prefix="orc-evals-work-") as work:
                eval_bench.work_of(repo, meta.get("branch"), worktree.get("path"), parent["evals"].get("baseCommit"), work)
                jobs = eval_bench.measure(work, folder)
        except (eval_bench.BenchError, OSError, eval_bench.tarfile.TarError) as error:
            jobs = {job: {"score": 0, "missing": str(error)} for job in eval_bench.JOBS}
        folder.mkdir(parents=True, exist_ok=True)
        eval_page.keychain_secrets._write_json(str(folder / "result.json"), {"schemaVersion": 1, "jobs": jobs})

    def start(self, data):
        """Launch the benchmark: the same prompt, in the practice shop, for
        each of the candidates. Returns the eval's run id."""
        candidates = data.get("candidates")
        if not isinstance(candidates, list) or not all(isinstance(item, dict) and not item.get("prompt") for item in candidates):
            raise eval_page.PageError(400, "Pick the models to test.")
        with self._starting:
            try:
                repo = eval_bench.prepare(self.config_dir())
            except (eval_bench.BenchError, OSError, eval_bench.subprocess.SubprocessError) as error:
                raise eval_page.PageError(500, "The practice shop could not be set up: %s" % error, "unavailable") from None
            project, status = self.context["add_project"](str(repo))
            if status >= 400:
                raise eval_page.PageError(status, project.get("error") or "The practice shop could not be added to your projects.")
            reply = self.context["plugin_start_run"]("evals", {
                "mode": "orc", "repo": project["key"], "prompt": eval_bench.PROMPT, "evals": {"candidates": candidates},
                **{key: data[key] for key in ("agent", "model", "effort") if data.get(key)}},
                meta_fields={"title": "Evals: " + eval_bench.TITLE, "evalsBenchmark": {"schemaVersion": 1}})
        if reply.get("error") or not reply.get("runId"):
            raise eval_page.PageError(409, reply.get("error") or "Orc could not start the benchmark.")
        return {"id": reply["runId"]}

    # ---------- Reading ----------

    def presets(self):
        config, _broken = self.context["read_config"]()
        return orchestrate_rules.read(config)["presets"]

    def advice(self, row):
        return eval_advice.advise(row, self.presets())

    def listing(self):
        rows = self.reader.all()
        return {"evals": [eval_report.listed(row) for row in rows], "standings": eval_report.standings(rows),
                "page": self.pages.show(eval_page.EVERY, rows),
                "tested": sorted({(item["agent"], item["model"]) for row in rows for item in row["candidates"]
                                  if item["agent"] and item["model"]})}

    def report(self, run_id):
        row = self.reader.one(run_id)
        if row is None:
            raise eval_page.PageError(404, "This eval is gone. Its run was deleted.", "not_found")
        return {"eval": row, "measures": [{"key": key, "name": name, "about": about, "better": better, "group": group}
                                          for key, name, about, better, group in eval_report.MEASURES],
                "sections": eval_page.SECTIONS, "advice": self.advice(row), "page": self.pages.show(run_id, row)}

    def site_file(self, run_id, index, path):
        """A file of a candidate's own change, as its branch has it, or its
        worktree while there is no branch."""
        row = self.reader.one(run_id)
        item = next((item for item in row["candidates"] if item["index"] == index), None) if row else None
        meta = self.context["run_meta"](item["runId"]) if item and item["runId"] else None
        parts = PurePosixPath(path).parts
        if not meta or not parts or path.startswith("/") or any(part in ("..", ".git") for part in parts):
            raise eval_page.PageError(404, "Not found.", "not_found")
        repo, branch = meta.get("mainRepoPath") or meta.get("repoPath"), meta.get("branch")
        if repo and isinstance(branch, str) and branch:
            try:
                return eval_bench.git(repo, "cat-file", "blob", "refs/heads/%s:%s" % (branch, "/".join(parts)))
            except (eval_bench.BenchError, OSError, eval_bench.subprocess.SubprocessError):
                pass
        root = Path((meta.get("worktree") or {}).get("path") or "/nonexistent")
        file = (root / Path(*parts)).resolve()
        if not file.is_relative_to(root.resolve()) or not file.is_file() or file.stat().st_size > FILE_MAX:
            raise eval_page.PageError(404, "This page is gone. Its branch was deleted.", "not_found")
        return file.read_bytes()

    # ---------- Routes ----------

    def handle(self, handler, method, path):
        if not (path == PREFIX or path.startswith(PREFIX + "/")) or method not in ("GET", "POST"):
            return False
        if not self.context["is_enabled"]():
            handler.json_error(404, "Evals is disabled.", False)
            return True
        try:
            if method == "GET":
                site = SITE.fullmatch(path)
                if site:
                    return self.send_site(handler, site[1], int(site[2]), unquote(site[3]))
                if path == PICTURE:
                    handler._respond(200, (eval_bench.PRACTICE / eval_bench.PICTURE).read_bytes(), "image/png",
                                     {"Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff"})
                    return True
                status, payload = self.get(path)
            else:
                data = handler.read_json_object(BODY_LIMIT)
                if data is None:
                    raise eval_page.PageError(400, "Send a JSON object.")
                status, payload = self.post(path, data)
        except eval_page.PageError as error:
            status, payload = error.status, {"error": str(error), "code": error.code}
        except OSError as error:
            status, payload = 503, {"error": "Your evals could not be read: %s" % error.strerror, "code": "unavailable"}
        handler._respond(status, json.dumps(payload).encode(), "application/json", {"Cache-Control": "no-store"})
        return True

    def send_site(self, handler, run_id, index, path):
        suffix = PurePosixPath(path).suffix.lower()
        kind = SITE_TYPES.get(suffix) or mimetypes.guess_type(path)[0] or ""
        if suffix not in SITE_TYPES and not kind.startswith(("image/", "video/", "audio/")):
            raise eval_page.PageError(404, "Not found.", "not_found")
        body = self.site_file(run_id, index, path)
        headers = {"Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
                   "X-Frame-Options": "SAMEORIGIN",
                   "Content-Security-Policy": site_policy(handler.headers.get("Host"), "%s/%s/site/%d/" % (PREFIX, run_id, index))}
        if suffix in FONTS:
            # The page's origin is its own, and a font is the one file it needs leave to read.
            headers["Access-Control-Allow-Origin"] = "null"
        handler._respond(200, body, kind, headers)
        return True

    def get(self, path):
        if path == PREFIX:
            return 200, self.listing()
        match = REPORT.fullmatch(path)
        if match:
            return 200, self.report(match[1])
        return 404, {"error": "Not found.", "code": "not_found"}

    def post(self, path, data):
        if path == BENCHMARK:
            only(data, "candidates", "agent", "model", "effort")
            return 200, self.start(data)
        match = PAGE.fullmatch(path)
        if not match:
            return 404, {"error": "Not found.", "code": "not_found"}
        action, scope = match[1], match[2]
        if action == "page":
            only(data, "ops")
            if not isinstance(data.get("ops"), dict):
                raise eval_page.PageError(400, "ops says what to change.")
            return 200, self.pages.change(scope, data["ops"])
        if action == "chat":
            only(data, "message")
            return 200, self.pages.say(scope, data.get("message"))
        only(data)
        return 200, self.pages.undo(scope)

    def deactivate(self):
        self._stop.set()
        self._wake.set()
        self._thread.join(timeout=2)
        return not self._thread.is_alive()


def only(data, *allowed):
    unknown = sorted(set(data) - set(allowed))
    if unknown:
        raise eval_page.PageError(400, "Unknown fields: %s." % ", ".join(unknown))


def activate(context):
    return Service(context)
