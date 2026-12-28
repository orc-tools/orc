"""A project's page over HTTP: everything under /api/campaigns/projects/<id>/.

The id is project_pages.page_id's, so no address holds a path from this
computer. What a page draws from (its live data) is read here too: the
project's runs, features, commits, Linear sprint and the files it names.
"""
from __future__ import annotations

import contextlib
import re
import subprocess
import threading
import time
from datetime import datetime
from urllib.parse import quote, unquote

import page_frame

from . import campaign_store, features, linear_sprint, project_builder, project_pages, project_references
from .campaign_store import CampaignError

PREFIX = "/api/campaigns/projects/"
ROUTE = re.compile(r"/api/campaigns/projects/([a-z0-9][a-z0-9-]*-[0-9a-f]{10})(?:/(.+))?")
# The orcProject bridge a page talks to Orc through (ui/page-script.js).
LEAD = page_frame.bridge("orcProject")
RUNS_MAX = 40
COMMITS_MAX = 12
GIT_SECONDS = 6
COMMITS_KEPT_SECONDS = 20
SPRINT_KEPT_SECONDS = 2 * 60
SPRINT_RETRY_SECONDS = 30
HISTORY_SHOWN = 12
# What the page's builder is shown of the live data: enough to see its shape.
SHORT = 8
PR_NUMBER = re.compile(r"/(?:pull|merge_requests)/(\d+)")
LABELS = {"needs-you": "Needs you", "working": "Working", "ready": "Ready to ship", "merged": "Merged",
          "done": "Done", "failed": "Failed"}


def run_state(run) -> str | None:
    """Where a run stands, in a page's own six words, or None for one the user called off."""
    status, phase = str(run.get("status") or "").lower(), str(run.get("phase") or "").lower()
    if status == "cancelled":
        return None
    if status in ("merged", "merged-to-parent"):
        return "merged"
    if status in ("complete", "done"):
        return "done"
    if status == "failed":
        return "failed"
    if status in ("awaiting-gate", "escalated"):
        return "ready" if status == "awaiting-gate" and phase in ("ship", "ship-review") else "needs-you"
    return "working"


def git_facts(project) -> dict:
    """The branch checked out in the project, and its last commits."""
    def git(*args):
        try:
            done = subprocess.run(["git", "-c", "core.fsmonitor=false", "-C", project, *args], capture_output=True,
                                  timeout=GIT_SECONDS, stdin=subprocess.DEVNULL)
        except (OSError, subprocess.SubprocessError):
            return ""
        return done.stdout.decode("utf-8", "replace").strip() if done.returncode == 0 else ""
    rows = (line.split("\x1f") for line in git("log", "-n", str(COMMITS_MAX), "--no-merges",
                                               "--format=%s%x1f%an%x1f%aI").splitlines())
    return {"branch": git("branch", "--show-current"),
            "commits": [{"subject": row[0], "author": row[1], "at": row[2]} for row in rows if len(row) == 3]}


class Sprints:
    """The Linear sprint of each team asked for. Linear is slow and counts what
    it is asked, so a sprint is kept for a few minutes and read again behind
    the page, which is told once there is a newer one."""

    def __init__(self, token, changed, clock=time.monotonic):
        self._token, self._changed, self._clock = token, changed, clock
        self._kept, self._reading = {}, set()
        self._lock = threading.Lock()

    def read(self, team) -> dict:
        """The team's sprint as Linear has it now."""
        found = linear_sprint.read(self._token(), team)
        with self._lock:
            self._kept[team] = (self._clock() + SPRINT_KEPT_SECONDS, found)
        return found

    def kept(self, team) -> dict | None:
        """The team's sprint as last read, or None before the first read."""
        with self._lock:
            until, found = self._kept.get(team, (0, None))
            if self._clock() < until or team in self._reading:
                return found
            self._reading.add(team)
        threading.Thread(target=self._refresh, args=(team, found), name="orc-project-sprint", daemon=True).start()
        return found

    def _refresh(self, team, before):
        try:
            if self.read(team) != before:
                self._changed()
        except CampaignError:
            # What was read before stays on the page until Linear answers again.
            with self._lock:
                self._kept[team] = (self._clock() + SPRINT_RETRY_SECONDS, before)
        finally:
            with self._lock:
                self._reading.discard(team)


class Pages:
    """`service` is the Projects plugin's: its store of features, its config and its context."""

    def __init__(self, service):
        self.service = service
        self.store = project_pages.Store(service.config_dir)
        self.builder = project_builder.Builder(self.store, notify=self._built)
        self.references = project_references.References()
        self.sprints = Sprints(service._linear_token, self._tell)
        self._git, self._seen = {}, None

    # ---------- Which project ----------

    def project(self, identifier) -> dict:
        """The listed project an address names, as {path, name, id}."""
        found = next((row for row in self.service._project_rows() if project_pages.page_id(row["path"]) == identifier), None)
        if found is None:
            raise campaign_store.not_found("Orc has no project at this address.")
        return {**found, "id": identifier}

    def _tell(self, identifier=""):
        """Tell open windows a page has something new to read."""
        self.service.context.get("broadcast_ui", lambda event: None)({"type": "project-page", "id": identifier})

    def _built(self, project, message):
        identifier = project_pages.page_id(project)
        with contextlib.suppress(CampaignError):
            row = self.project(identifier)
            self.service._notify(row["name"], message, "#campaigns/" + quote(row["path"], safe=""))
        self._tell(identifier)

    def settle(self):
        """Record each build that ended with nobody watching, and show what an
        agent put in place with orc-project."""
        seen = {}
        for project in self.store.projects():
            self.builder.settle(project)
            seen[project] = (self.store.version(project), self.store.record(project))
        if self._seen not in (None, seen):
            self._tell()
        self._seen = seen

    def listed(self) -> list[dict]:
        """Every project with what the user chose for it, for the sidebar and
        for a plugin that brings a project's page."""
        found = []
        for row in self.service._project_rows():
            record = self.store.record(row["path"])
            found.append({**row, "id": project_pages.page_id(row["path"]), "real": features.real(row["path"]),
                          "page": bool(self.store.version(row["path"])),
                          **{key: record[key] for key in ("sidebar", "sprint", "logo")}})
        return found

    # ---------- What a page draws from ----------

    def runs(self, project) -> list[dict]:
        """The project's runs, newest first."""
        names, found = self.service.feature_names(), []
        for run_id, run, path in self.service.store._run_metadata(self.service._runs_path()):
            home = run.get("mainRepoPath") or run.get("repoPath")
            state = run_state(run)
            if not home or features.real(home) != project or not state or run.get("noProject") or run.get("route") == "orchestration-worker":
                continue
            with contextlib.suppress(OSError):
                number = PR_NUMBER.search(str(run.get("prUrl") or ""))
                feature = run.get("campaign") if run.get("campaign") in names["slugs"] else names["runs"].get(run_id)
                found.append({"id": run_id, "title": str(run.get("title") or run_id), "state": state, "label": LABELS[state],
                              "href": "#" + quote(run_id, safe=""),
                              "at": datetime.fromtimestamp(path.stat().st_mtime).astimezone().isoformat(timespec="seconds"),
                              "pr": {"number": int(number[1]), "url": run["prUrl"]} if number else None,
                              "feature": feature or None, "folder": str(path.parent)})
        return sorted(found, key=lambda run: run["at"], reverse=True)

    def features(self, project) -> list[dict]:
        """The project's features, soonest deadline first."""
        found = []
        for row in self.service.store.list(self.service._runs_path()):
            if project not in {features.real(repo) for repo in row.get("repos") or []}:
                continue
            linear, counts = row.get("linear") or {}, row["runCounts"]
            issues = linear.get("issuesTotal") or 0
            found.append({"id": row["slug"], "name": row["name"], "href": "#campaigns/" + row["slug"],
                          "done": linear.get("issuesDone") or 0 if issues else counts["merged"],
                          "total": issues or counts["total"], "unit": "issues" if issues else "runs",
                          "finished": bool(row.get("done")), "deadline": (row.get("deadline") or {}).get("date")})
        return found

    def _commits(self, project) -> dict:
        until, found = self._git.get(project, (0, None))
        if time.monotonic() >= until:
            found = git_facts(project)
            self._git[project] = (time.monotonic() + COMMITS_KEPT_SECONDS, found)
        return found

    def live(self, row) -> dict:
        """What orcProject.live holds, as page-guide.md describes it."""
        project, record, sprint = features.real(row["path"]), self.store.record(row["path"]), None
        git = self._commits(project)
        if record["sprint"] and self.service.context.get("allow_network"):
            sprint = self.sprints.kept(record["team"])
        return {"project": {"name": row["name"], "path": row["path"], "branch": git["branch"]},
                "runs": [{key: value for key, value in run.items() if key != "folder"} for run in self.runs(project)[:RUNS_MAX]],
                "features": self.features(project), "commits": git["commits"], "files": self.store.shown_files(project),
                "sprint": {key: value for key, value in sprint.items() if key != "teams"} if sprint else None}

    def _short(self, live) -> dict:
        """The live data for the builder: a few of each, and which files there are."""
        sprint = live["sprint"]
        return {**live, "runs": live["runs"][:SHORT], "features": live["features"][:SHORT], "commits": live["commits"][:SHORT],
                "files": sorted(live["files"]),
                "sprint": sprint and {**sprint, "columns": [{**column, "issues": column["issues"][:2]} for column in sprint["columns"]]}}

    def detail(self, row) -> dict:
        """A project's page as the window shows it."""
        project = row["path"]
        # First, as reading it records a build that has just ended.
        build, record = self.builder.status(project), self.store.record(project)
        return {"project": {**row, "real": features.real(project)}, "version": self.store.version(project), "build": build,
                "canUndo": self.store.can_undo(project), "history": self.store.history(project, HISTORY_SHOWN),
                "selection": self.builder.selection(project), "logo": record["logo"],
                "choices": {key: record[key] for key in ("sidebar", "sprint", "team")},
                "linear": bool(self.service._read_secret("LINEAR_API_KEY")), "live": self.live(row)}

    def _references(self, row) -> dict:
        project = features.real(row["path"])
        found = self.references.kept(project)
        return found or self.references.read(project, self.runs(project), [item["name"] for item in self.features(project)],
                                             self.service.context.get("project_icon", lambda path: None)(project))

    def start_facts(self, row) -> dict:
        """What the empty page shows and offers: the project's pictures and
        words, and the wizard's choices with what this project has for each."""
        found, live = self._references(row), self.live(row)
        return {"references": project_references.public(found), "wizard": project_builder.wizard(),
                "has": {"features": bool(live["features"]), "pictures": bool(found["pictures"]), "commits": bool(live["commits"]),
                        "sprint": bool(self.store.record(row["path"])["sprint"])}}

    # ---------- Addresses ----------

    def respond(self, handler, path, query) -> bool:
        """Answer the addresses that send a file rather than JSON."""
        match = ROUTE.fullmatch(path)
        rest = unquote(match[2] or "") if match else ""
        if rest == "frame":
            row = self.project(match[1])
            mode, base = (query.get("mode") or [None])[0], "%s%s/page/" % (PREFIX, match[1])
            page = page_frame.framed(self.store.index(row["path"]), base, "orcProject", LEAD, mode,
                                     self.store.saved(row["path"]), self.live(row))
            body, kind = page_frame.frame("%s page" % row["name"], page, mode), "text/html"
        elif rest.startswith("page/"):
            body, kind = self.store.file(match[1], rest[len("page/"):])
        elif rest.startswith("references/"):
            body, kind = self.references.picture(self._references(self.project(match[1])), rest[len("references/"):])
        else:
            return False
        headers = page_frame.headers(handler.headers.get("Host"), "%s%s/page/" % (PREFIX, match[1]))
        if kind.startswith("video/"):
            # WebKit plays a video only from a server that answers byte ranges.
            handler.deliver(body, kind, extra_headers=headers)
        else:
            handler._respond(200, body, kind, headers)
        return True

    def get(self, path) -> tuple[int, dict] | None:
        if path == PREFIX + "index":
            return 200, {"projects": self.listed()}
        match = ROUTE.fullmatch(path)
        if not match:
            return None
        row = self.project(match[1])
        if not match[2]:
            return 200, self.detail(row)
        if match[2] == "start":
            return 200, self.start_facts(row)
        if match[2] == "sprint":
            return 200, self.sprints.read(self.store.record(row["path"])["team"])
        return None

    def _idle(self, project):
        if self.builder.building(project):
            raise CampaignError(409, "This page is still building. Stop it, or wait for it to finish.", "busy")

    def _build(self, row, data):
        """Start a build: the wizard's first page, or a change the user asked for."""
        project = row["path"]
        chosen = data.get("selection")
        if chosen is not None:
            if not isinstance(chosen, dict) or set(chosen) - {"agent", "model", "effort"}:
                raise campaign_store.invalid("Choose a model from the list.")
            self.store.choose(project, **{key: value or "" for key, value in chosen.items()})
        note = data.get("prompt")
        if note is not None and not isinstance(note, str):
            raise campaign_store.invalid("Say what the page should show or change.")
        note, prompt = (note or "").strip(), None
        if "choices" in data:
            prompt = project_builder.first_prompt(data["choices"], note)
            if "sprint" in (data["choices"] or {}).get("sections", []):
                self.store.choose(project, sprint=True)
        found = self._references(row)
        self.builder.start(project, name=row["name"], prompt=prompt or note, asked=note if prompt else None,
                           facts={"tagline": found["tagline"], "live": self._short(self.live(row))}, pictures=found["pictures"])

    def post(self, path, data) -> tuple[int, dict] | None:
        match = ROUTE.fullmatch(path)
        if not match:
            return None
        row, action = self.project(match[1]), match[2]
        project = row["path"]

        def only(*allowed):
            extra = set(data) - set(allowed)
            if extra:
                raise campaign_store.invalid("Unexpected field: " + ", ".join(sorted(extra)))

        if action == "state":
            only("changes")
            self.store.save(project, data.get("changes"))
            return 200, {}
        if action == "choose":
            only("sidebar", "sprint", "team", "logo")
            if "logo" in data:
                self.store.set_logo(project, project_pages.png_from_url(data["logo"]))
            self.store.choose(project, **{key: value for key, value in data.items() if key != "logo"})
        elif action == "build":
            only("prompt", "choices", "selection")
            self._build(row, data)
        elif action == "stop":
            only()
            self.builder.stop(project)
        elif action == "undo":
            only()
            self._idle(project)
            self.store.undo(project)
        elif action == "clear":
            only()
            self._idle(project)
            self.store.clear(project)
        else:
            return None
        self._tell(row["id"])
        return 200, self.detail(row)
