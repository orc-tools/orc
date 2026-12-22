"""Open QA browser: what the QA page and its picker list, and fresh QA sessions.

Start fresh opens tools on the main checkout without creating a run."""
import datetime
import json
import os
import subprocess

import qa_hub_api
import qa_sessions
import qa_steps


TOOLS = ("browser", "terminal", "mcp", "api")
# The picker lists this many runs at most, and probes no more for a running app.
MAX_RUNS = 300
NO_PROJECT = "Choose a configured project to start a QA session."
NO_TOOL = "Choose a browser, terminal, MCP or API session."


def run_project(meta):
    """The run's project folder, or None for a No project run."""
    project = meta.get("mainRepoPath")
    if meta.get("noProject") or not isinstance(project, str) or not project.strip():
        return None
    return project


def project_name(path):
    return os.path.basename(path.rstrip("/")) or path


def run_kind(meta):
    if qa_hub_api.is_qa_run(meta):
        return "qa"
    return "review" if qa_hub_api.reviewed_pull_request(meta) else "run"


def run_pr(meta):
    """The run's own pull request: the one it opened, else the one its QA walks
    or its code review reviews."""
    urls = [meta.get("prUrl")] + (meta.get("prUrls") if isinstance(meta.get("prUrls"), list) else [])
    for url in urls:
        if isinstance(url, str) and url.startswith(("http://", "https://")):
            return url
    url = (qa_hub_api.qa_pull_request(meta) or {}).get("url")
    return url if isinstance(url, str) and url.startswith(("http://", "https://")) else None


def run_title(run_id, meta):
    pr = qa_hub_api.qa_pull_request(meta) or {}
    return pr.get("title") or meta.get("title") or run_id


def iso(stamp):
    return datetime.datetime.fromtimestamp(stamp, datetime.timezone.utc).isoformat().replace("+00:00", "Z")


class Service:
    """GET /api/qa/browser and POST /api/qa/fresh. `runtime` is serve.py's
    globals, or a test's fakes of the names used here."""

    def __init__(self, runtime):
        self.runtime = runtime

    # -- Picker -----------------------------------------------------------

    def listed(self, meta):
        """Whether a run has a checkout to QA: not cancelled, not an
        orchestration worker, a plan or a question, and in a project that is
        on this computer."""
        rt = self.runtime
        project = run_project(meta)
        return bool(project and meta.get("status") != "cancelled"
                    and not rt["is_orchestration_worker"](meta) and not meta.get("orchestrationWorker")
                    and not rt["planning_run"](meta) and meta.get("outcome") != "question"
                    and rt["repo_present"](project))

    def updated(self, run_id):
        """When the run's meta.json last changed, as seconds; 0 when unreadable.
        One stat a run: no run records when it last changed otherwise."""
        try:
            return os.stat(os.path.join(self.runtime["RUNS"], run_id, "meta.json")).st_mtime
        except OSError:
            return 0

    def steps(self, run_id, meta):
        document = qa_steps.steps_for(os.path.join(self.runtime["RUNS"], run_id), meta)
        return (len(document["steps"]) or None) if document else None

    def candidates(self, metas):
        """The newest MAX_RUNS listed runs of `metas` (run_metas) as
        (run_id, meta, updated), newest first."""
        found = [(run["id"], run["meta"], self.updated(run["id"]))
                 for run in metas if isinstance(run.get("meta"), dict)
                 and self.listed(run["meta"])]
        found.sort(key=lambda item: (item[2], item[0]), reverse=True)
        return found[:MAX_RUNS]

    def projects(self, metas):
        """Configured projects whose checkout is on this computer, in the
        person's project order, as absolute paths POST /api/qa/fresh takes."""
        rt = self.runtime
        config = rt["read_config"]()[0]
        out, seen = [], set()
        for project in rt["scan_projects"](config, runs=metas, settings_details=False):
            path = rt["configured_repo_cwd"](project.get("path"))
            if path and path not in seen:
                seen.add(path)
                out.append({"path": path, "name": project_name(path)})
        return out

    def running_url(self, run_id, meta, main_apps):
        """(running, url) of the app a QA of this run would open: a fresh
        session's project main app, else the run's own worktree app."""
        rt = self.runtime
        if qa_hub_api.is_qa_run(meta) and meta.get("status") == "complete":
            # Finished QA, a fresh session's too: nothing left to open.
            return False, None
        if qa_hub_api.is_fresh_session(meta):
            project = run_project(meta)
            if project not in main_apps:
                main_apps[project] = rt["_qa_main_state"](meta)
            state = main_apps[project]
            return state.get("state") == "running", state.get("url")
        wt = meta.get("worktree")
        if not isinstance(wt, dict) or not wt.get("enabled"):
            return False, None
        url = rt["worktree_app_root_url"](meta)
        return bool(url and rt["worktree_app_running"](run_id, meta)), url

    def picker(self):
        metas = self.runtime["run_metas"]()
        runs, running, main_apps = [], [], {}
        for run_id, meta, updated in self.candidates(metas):
            steps = self.steps(run_id, meta)
            path = run_project(meta)
            project = project_name(path)
            title = run_title(run_id, meta)
            runs.append({"id": run_id, "title": title, "project": project,
                         "projectPath": self.runtime["configured_repo_cwd"](path) or path, "steps": steps,
                         "status": meta.get("status"), "phase": meta.get("phase"), "pr": run_pr(meta),
                         "kind": run_kind(meta), "updatedAt": iso(updated) if updated else None})
            up, url = self.running_url(run_id, meta, main_apps)
            if up:
                running.append({"id": run_id, "title": title, "project": project, "url": url,
                                "steps": steps, "fresh": qa_hub_api.is_fresh_session(meta)})
        return {"projects": self.projects(metas), "runs": runs, "running": running}

    # -- Fresh sessions ---------------------------------------------------

    @staticmethod
    def branch(project):
        """The branch the project's main checkout is on, else "main"."""
        try:
            found = subprocess.run(["git", "-C", project, "branch", "--show-current"],
                                   capture_output=True, text=True, timeout=10)
        except (OSError, subprocess.SubprocessError):
            return "main"
        return (found.stdout.strip() or "main") if found.returncode == 0 else "main"

    def fresh(self, handler):
        data = handler.read_json_object(16 * 1024) or {}
        rt = self.runtime
        project = rt["configured_repo_cwd"](data.get("project"))
        if not project:
            return handler.json_error(400, NO_PROJECT)
        tool = data.get("tool")
        if tool not in TOOLS:
            return handler.json_error(400, NO_TOOL)
        try:
            run_id = qa_sessions.start(rt, {
                "route": qa_hub_api.QA_ROUTE, "source": qa_hub_api.FRESH_SOURCE,
                "mainRepoPath": project, "repoPath": project,
                "title": "%s on %s" % (project_name(project), self.branch(project)),
                "qa": {"fresh": {"tool": tool}},
            })
        except OSError:
            return handler.json_error(500, "Orc couldn't open the temporary session.")
        return handler.send_body(json.dumps({"runId": run_id}).encode(), "application/json")

    # -- Routes -----------------------------------------------------------

    def get(self, handler, path):
        if path != "/api/qa/browser":
            return False
        handler.send_body(json.dumps(self.picker()).encode(), "application/json")
        return True

    def post(self, handler, path):
        if path != "/api/qa/fresh":
            return False
        self.fresh(handler)
        return True
