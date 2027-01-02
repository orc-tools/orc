"""A project over HTTP: its board, the pages on it, its chats, its logo and
its team's sprint.

A page goes by project_pages.page_id's id, so no address holds a path from this
computer. What a page draws from (its live data) is read here too.
"""
from __future__ import annotations

import contextlib
import re
import subprocess
import threading
import time
from datetime import datetime
from pathlib import Path
from urllib.parse import quote, unquote

import orc_crypto
import page_frame

from . import board, campaign_store, features, linear_sprint, project_pages
from .campaign_store import CampaignError

PAGES = "/api/campaigns/projects/"
PAGE = re.compile(r"/api/campaigns/projects/([a-z0-9][a-z0-9-]*-[0-9a-f]{10})/(.+)")
PROJECT = re.compile(r"/api/campaigns/([a-z0-9][a-z0-9-]*)/(board|chats|choose|logo|pictures|sprint)(?:/([^/]+))?")
# The orcProject bridge a page talks to Orc through (ui/page-script.js).
LEAD = page_frame.bridge("orcProject")
RUNS_MAX = 40
COMMITS_MAX = 12
GIT_SECONDS = 6
COMMITS_KEPT_SECONDS = 20
SPRINT_KEPT_SECONDS = 2 * 60
SPRINT_RETRY_SECONDS = 30
CHAT_NAME_MAX = 80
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
    """`service` is the Vault work plugin's: its store, its config and its context."""

    def __init__(self, service):
        self.service = service
        self.store = project_pages.Store(service.config_dir)
        self.boards = board.Boards(service.store)
        self.sprints = Sprints(service._linear_token, self._tell)
        self._git, self._seen = {}, None

    # ---------- Which project ----------

    def key(self, slug) -> str:
        """What a project's own choices and logo are kept under."""
        return str(self.service.store.root / slug)

    def page_key(self, slug, piece) -> str:
        return project_pages.key(self.service.store.root, slug, piece)

    def _pages(self):
        """Every page of Orc's own on a board, as (slug, piece, key)."""
        for slug in self.service.store.slugs():
            for piece in self.boards.pieces(slug):
                if piece["type"] == "page" and not piece.get("vault"):
                    yield slug, piece, self.page_key(slug, piece)

    def _page(self, identifier):
        found = next((row for row in self._pages() if project_pages.page_id(row[2]) == identifier), None)
        if found is None:
            raise campaign_store.not_found("Orc has no page at this address.")
        return found

    def _tell(self, slug=""):
        """Tell open windows a project has something new to read."""
        self.service.context.get("broadcast_ui", lambda event: None)({"type": "project-page", "id": slug})

    def settle(self):
        """Show open windows what an agent changed with orc-project."""
        seen = {}
        for slug in self.service.store.slugs():
            with contextlib.suppress(OSError):
                seen[slug] = ((self.service.store.root / slug / campaign_store.CAMPAIGN_JSON).stat().st_mtime_ns,
                              str(self.store.record(self.key(slug))))
            with contextlib.suppress(OSError):
                seen[slug] = (seen.get(slug), (self.service.store.root / slug / board.BOARD).stat().st_mtime_ns)
        if self._seen not in (None, seen):
            self._tell()
        self._seen = seen

    def shown(self, slug) -> dict:
        """What the user chose for a project."""
        record = self.store.record(self.key(slug))
        return {key: record[key] for key in ("sidebar", "sprint", "logo", "icon", "hue")}

    # ---------- What a board and its pages draw from ----------

    def _own(self, slug, home=""):
        """The project's runs and chats, newest first, from one scan of the run folders.
        With `home`, a repo's folder, every run that works in it counts too."""
        linked = set(self.service.store.load_meta(slug).get("linkedRuns") or [])
        found = []
        for run_id, run, mtime in self.service.store.run_summaries(self.service._runs_path()):
            own = run.get("campaign") == slug or run_id in linked or (
                home and not run.get("noProject") and features.real(run.get("mainRepoPath") or run.get("repoPath")) == home)
            if own and run.get("route") != "orchestration-worker":
                found.append((mtime, run_id, run))
        runs, chats = [], []
        for mtime, run_id, run in sorted(found, key=lambda row: (row[0], row[1]), reverse=True):
            at = datetime.fromtimestamp(mtime).astimezone().isoformat(timespec="seconds")
            if run.get("route") == campaign_store.CHAT_ROUTE:
                if run.get("status") != "cancelled":
                    chats.append({"id": run_id, "title": str(run.get("title") or "Chat"), "at": at})
            else:
                runs.append((run_id, run, at))
        return runs, chats

    @staticmethod
    def _run_rows(runs) -> list[dict]:
        found = []
        for run_id, run, at in runs:
            state = run_state(run)
            if not state:
                continue
            number = PR_NUMBER.search(str(run.get("prUrl") or ""))
            found.append({"id": run_id, "title": str(run.get("title") or run_id), "state": state, "label": LABELS[state],
                          "href": "#" + quote(run_id, safe=""), "at": at,
                          "repo": str(run.get("mainRepoPath") or run.get("repoPath") or ""),
                          "pr": {"number": int(number[1]), "url": run["prUrl"]} if number else None})
            if len(found) == RUNS_MAX:
                break
        return found

    def runs(self, slug) -> list[dict]:
        runs, _ = self._own(slug)
        return self._run_rows(runs)

    def run_folders(self, slug) -> list[dict]:
        """The project's runs, newest first, as {title, folder}."""
        root = self.service._runs_path()
        runs, _ = self._own(slug)
        return [{"title": str(run.get("title") or run_id), "folder": str(root / run_id)}
                for run_id, run, _at in runs if run.get("status") != "cancelled"]

    def _commits(self, repo) -> dict:
        until, found = self._git.get(repo, (0, None))
        if time.monotonic() >= until:
            found = git_facts(repo)
            self._git[repo] = (time.monotonic() + COMMITS_KEPT_SECONDS, found)
        return found

    def _features(self, home, besides) -> list[dict]:
        """The projects that link the repo at `home`, soonest deadline first,
        without the one the page itself is in."""
        found = []
        for row in self.service.store.list(self.service._runs_path()):
            if row["slug"] == besides or home not in {features.real(repo) for repo in row.get("repos") or []}:
                continue
            linear, counts = row.get("linear") or {}, row["runCounts"]
            issues = linear.get("issuesTotal") or 0
            found.append({"id": row["slug"], "name": row["name"], "href": "#campaigns/" + row["slug"],
                          "done": linear.get("issuesDone") or 0 if issues else counts["merged"],
                          "total": issues or counts["total"], "unit": "issues" if issues else "runs",
                          "finished": bool(row.get("done")), "deadline": (row.get("deadline") or {}).get("date")})
        return found

    def live(self, slug, piece, runs=None) -> dict:
        """What orcProject.live holds, as page-guide.md describes it. A page
        built when every repo was a project draws from that repo, and still
        gets the features and the path it was written for."""
        source = features.real(piece.get("source"))
        key = self.page_key(slug, piece)
        if not source:
            return self._live(slug, key, source, self.runs(slug) if runs is None else runs)
        own, _ = self._own(slug, source)
        found = self._live(slug, key, source, self._run_rows(own))
        names = self.service.feature_names()
        features_of = {run_id: run["campaign"] if run.get("campaign") in names["slugs"] else names["runs"].get(run_id)
                       for run_id, run, _at in own}
        return {**found, "project": {**found["project"], "path": source}, "features": self._features(source, slug),
                "runs": [{**run, "feature": features_of.get(run["id"])} for run in found["runs"]]}

    def _live(self, slug, key, source, runs) -> dict:
        meta, record, sprint = self.service.store.load_meta(slug), self.store.record(self.key(slug)), None
        homes = [features.real(repo) for repo in meta["repos"]]
        if source:
            homes = [source, *(home for home in homes if home != source)]
        git = self._commits(homes[0]) if homes else {"branch": "", "commits": []}
        if record["sprint"] and self.service.context.get("allow_network"):
            sprint = self.sprints.kept(record["team"])
        return {"project": {"name": meta["name"], "repos": [Path(home).name for home in homes], "branch": git["branch"]},
                "runs": runs, "commits": git["commits"], "files": self.store.shown_files(key, homes),
                "sprint": {name: value for name, value in sprint.items() if name != "teams"} if sprint else None}

    @orc_crypto.file_reads()
    def detail(self, slug) -> dict:
        """A project's board as the window shows it."""
        meta, pieces, pages = self.service.store.load_meta(slug), self.boards.pieces(slug), {}
        own, chats = self._own(slug)
        runs = self._run_rows(own)
        for piece in pieces:
            if piece["type"] == "page" and not piece.get("vault"):
                key = self.page_key(slug, piece)
                pages[piece["id"]] = {"id": project_pages.page_id(key), "version": self.store.version(key),
                                      "canUndo": self.store.can_undo(key), "live": self.live(slug, piece, runs)}
        names = {features.real(row["path"]): row for row in self.service.project_rows()} if meta["repos"] else {}
        repos = [{"path": repo, "key": names.get(features.real(repo), {}).get("path", ""),
                  "name": names.get(features.real(repo), {}).get("name") or Path(repo).name} for repo in meta["repos"]]
        return {"project": {"slug": slug, "name": meta["name"], "repos": repos, "vault": meta.get("vault") or "", **self.shown(slug)},
                "pieces": pieces, "pages": pages, "runs": runs, "chats": chats,
                "canUndo": self.boards.can_undo(slug)}

    # ---------- Pages from when every repo was a project ----------

    def unplaced(self) -> list[str]:
        """The repos whose own page is on no board yet."""
        records = features.real(self.service.store.root)
        found = [path for path in self.store.projects()
                 if self.store.version(path) and not Path(path).is_relative_to(records) and not self.store.retired(path)]
        if not found:
            return []
        placed = {features.real(piece["source"]) for slug in self.service.store.slugs()
                  for piece in self.boards.pieces(slug) if piece.get("source")}
        return [path for path in found if path not in placed]

    def retire(self, slug):
        """Leave the pages on this board where they are, for good."""
        for piece in self.boards.pieces(slug):
            if piece.get("source"):
                self.store.retire(piece["source"])

    def bring(self):
        """Give each such page a project of its own, with the page as one large
        piece. The page stays where it is, so nothing that feeds it stops. A
        project made for one says so, and is found again if this was cut off."""
        names = {features.real(row["path"]): row["name"] for row in self.service.project_rows()}
        store = self.service.store
        for path in self.unplaced():
            source, name = project_pages.portable(path), names.get(path) or Path(path).name
            slug = next((slug for slug in store.slugs() if store.load_meta(slug).get("broughtFrom") == source), None)
            if slug is None:
                slug = store.create(name, repos=[path], brought_from=source)["campaign"]["slug"]
            record, logo = self.store.record(source), self.store.logo(source)
            self.store.choose(self.key(slug), **{key: record[key] for key in ("sidebar", "sprint", "team") if record[key]})
            if logo:
                self.store.set_logo(self.key(slug), Path(logo).read_bytes())
            # Last, as the piece is what says this page has its place.
            self.boards.add(slug, "page", {"title": name, "source": source, "x": 40, "y": board.GAP}, first=True)

    # ---------- Addresses ----------

    @orc_crypto.file_reads()
    def respond(self, handler, path, query) -> bool:
        """Answer the addresses that send a file rather than JSON."""
        own = PROJECT.fullmatch(path)
        if own and own[2] == "pictures" and own[3]:
            body, kind = self.boards.picture(own[1], own[3])
            handler._respond(200, body, kind, {"Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff"})
            return True
        if own and own[2] == "logo":
            logo = self.store.logo(self.key(own[1]))
            if not logo:
                raise campaign_store.not_found("This project has no logo.")
            handler._respond(200, Path(logo).read_bytes(), "image/png", {"Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff"})
            return True
        match = PAGE.fullmatch(path)
        rest = unquote(match[2]) if match else ""
        if rest == "frame":
            slug, piece, key = self._page(match[1])
            mode, base = (query.get("mode") or [None])[0], "%s%s/page/" % (PAGES, match[1])
            page = page_frame.framed(self.store.index(key), base, "orcProject", LEAD, mode, self.store.saved(key), self.live(slug, piece))
            body, kind = page_frame.frame(piece.get("title") or "Page", page, mode), "text/html"
        elif rest.startswith("page/"):
            body, kind = self.store.file(self._page(match[1])[2], rest[len("page/"):])
        else:
            return False
        headers = page_frame.headers(handler.headers.get("Host"), "%s%s/page/" % (PAGES, match[1]))
        if kind.startswith("video/"):
            # WebKit plays a video only from a server that answers byte ranges.
            handler.deliver(body, kind, extra_headers=headers)
        else:
            handler._respond(200, body, kind, headers)
        return True

    def get(self, path) -> tuple[int, dict] | None:
        if path == PAGES + "index":
            return 200, {"projects": [{"slug": slug, "name": self.service.store.load_meta(slug)["name"], **self.shown(slug)}
                                      for slug in self.service.store.slugs()]}
        match = PROJECT.fullmatch(path)
        if not match or match[3]:
            return None
        if match[2] == "board":
            return 200, self.detail(match[1])
        if match[2] == "sprint":
            self.service.store.load_meta(match[1])
            return 200, self.sprints.read(self.store.record(self.key(match[1]))["team"])
        return None

    def post(self, path, data) -> tuple[int, dict] | None:
        def only(*allowed):
            extra = set(data) - set(allowed)
            if extra:
                raise campaign_store.invalid("Unexpected field: " + ", ".join(sorted(extra)))

        page = PAGE.fullmatch(path)
        if page:
            slug, _piece, key = self._page(page[1])
            if page[2] == "state":
                only("changes")
                self.store.save(key, data.get("changes"))
                return 200, {}
            if page[2] != "undo":
                return None
            only()
            self.store.undo(key)
            return 200, self.detail(slug)
        match = PROJECT.fullmatch(path)
        if not match or match[3]:
            return None
        slug, action = match[1], match[2]
        self.service.store.load_meta(slug)
        if action == "board":
            only("op", "id", "type", "fields", "item", "done")
            self._change(slug, data)
        elif action == "pictures":
            only("picture")
            return 200, {"picture": self.boards.keep_picture(slug, project_pages.picture_from_url(data.get("picture")))}
        elif action == "chats":
            only("prompt", "agent", "model", "effort")
            return 200, {"runId": self.start_chat(slug, data)}
        elif action == "choose":
            only("sidebar", "sprint", "team", "icon", "logo", "hue")
            key = self.key(slug)
            if "logo" in data:
                self.store.set_logo(key, project_pages.picture_from_url(data["logo"]) if data["logo"] else None)
            self.store.choose(key, **{name: value for name, value in data.items() if name != "logo"})
        else:
            return None
        self._tell(slug)
        return 200, self.detail(slug)

    def _change(self, slug, data):
        op, name, fields = data.get("op"), data.get("id"), data.get("fields", {})
        if not isinstance(fields, dict):
            raise campaign_store.invalid("Say what to change.")
        if op == "add":
            if {"vault", "source"} & set(fields):
                raise campaign_store.invalid("A vault's page is on its Overview.")
            self.boards.add(slug, data.get("type"), fields)
        elif op == "change":
            if {"vault", "source"} & set(fields):
                raise campaign_store.invalid("A page stays the page it is.")
            self.boards.change(slug, name, fields)
        elif op == "tick":
            self.boards.tick(slug, name, data.get("item"), data.get("done"))
        elif op == "raise":
            self.boards.raise_piece(slug, name)
        elif op == "remove":
            self.boards.remove(slug, name)
        elif op == "restore":
            self.boards.restore(slug, name)
        elif op == "undo":
            self.boards.undo(slug)
        else:
            raise campaign_store.invalid("Unsupported change to a board.")

    def start_chat(self, slug, data) -> str:
        """Start one of the project's chats: a run with no repo, that stays open."""
        prompt = data.get("prompt")
        if not isinstance(prompt, str) or not prompt.strip():
            raise campaign_store.invalid("Say something to start a chat.")
        launch = self.service.context.get("campaign_run")
        if not callable(launch):
            raise CampaignError(503, "Orc cannot start a chat right now.", "unavailable")
        reply = launch({"repo": "", "mode": "orc", "prompt": prompt.strip(), "orchestration": False,
                        **{key: data[key] for key in ("agent", "model", "effort") if data.get(key)}},
                       meta_fields={"campaign": slug, "route": campaign_store.CHAT_ROUTE})
        if not reply.get("runId"):
            raise CampaignError(400, reply.get("error") or "Orc could not start this chat.", "launch_failed")
        return reply["runId"]
