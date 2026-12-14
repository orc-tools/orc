"""Run-owned access checks. The browser supplies IDs, never modules or app hosts."""
import contextlib
import copy
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import threading
import time
from urllib.parse import urlsplit

import qa_hub
import qa_steps


DRIVER = Path(__file__).resolve().parents[1] / "lib/qa-access.mjs"
IDLE = 120
JOB_TIMEOUT = 90
TERMINAL = ("passed", "failed", "blocked")


def local_origin(raw):
    try:
        url = urlsplit(raw or "")
        host = url.hostname or ""
        if (url.scheme in ("http", "https") and url.port != 0 and not url.username and not url.password
                and not re.search(r"[\s\\@]", url.netloc)
                and re.fullmatch(r"127\.0\.0\.1|::1|(?:[a-z0-9-]+\.)*localhost", host)):
            return f"{url.scheme}://{url.netloc.lower()}"
    except ValueError:
        pass
    return None


def target(runtime, run_id, meta, app, steps):
    wt = meta.get("worktree") or {}
    registry = runtime.get("APP_PLUGINS")
    if not registry or not isinstance(wt, dict) or not wt.get("enabled") or meta.get("status") == "cancelled":
        return None
    checkout = wt.get("path")
    if not checkout or not os.path.isdir(checkout):
        return None
    providers = registry.qa_access(checkout)
    if not providers:
        return None
    if app.get("state") != "running" or app.get("url") != wt.get("url"):
        return {"error": "Start this run’s app to check access."}
    origin = local_origin(app["url"])
    if not origin:
        return {"error": "Access checks need a local worktree address."}
    head = runtime["qa_run_head"](meta)
    if not head:
        return {"error": "Orc could not read the revision in this worktree."}
    pages = sorted({step["path"] for step in steps if step.get("kind") == "page" and qa_steps.root_relative(step.get("path"))})
    key = json.dumps([head, origin, checkout, providers], sort_keys=True).encode()
    revision = hashlib.sha256(key).hexdigest()
    return {"runId": run_id, "revision": revision, "origin": origin, "checkout": checkout,
            "providers": providers, "pages": pages}


def saved(path, revision):
    try:
        record = json.loads(path.read_text())
        if record.get("revision") == revision:
            return [row for row in record["rows"] if isinstance(row, dict) and row.get("status") in TERMINAL
                    and all(isinstance(row.get(field), str) for field in ("id", "title", "role", "expected", "actual"))]
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        pass
    return []


class Session:
    """One browser process per run, serial jobs, fresh browser context per visit."""

    def __init__(self, job, path):
        self.job = job
        self.path = path
        self.rows = saved(path, job["revision"])
        self.notes = {row["id"]: row["note"] for row in self.rows if row.get("note")}
        self.view = {"rows": self.rows}
        self.busy = True
        self.last_seen = time.monotonic()
        self.progress = self.last_seen
        self.lock = threading.Lock()
        self.stopped = threading.Event()
        self.closing = False
        self.process = None

    def send(self, command):
        self.progress = time.monotonic()
        self.process.stdin.write(json.dumps(command) + "\n")
        self.process.stdin.flush()

    def run(self, diff):
        try:
            patch = diff() or b""
            files = [name.decode("utf-8", "replace") for name in re.findall(rb"^diff --git a/.* b/(.+)$", patch, re.M)]
            home = Path(os.environ.get("ORC_HOME") or Path.home() / ".orc")
            env = dict(os.environ, NODE_PATH=str(home / "playwright/node_modules"))
            with self.lock:
                if self.closing:
                    return
                self.process = subprocess.Popen(["node", str(DRIVER)], cwd=DRIVER.parent, stdin=subprocess.PIPE,
                                                stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, env=env,
                                                encoding="utf-8", start_new_session=True)
                self.send(dict(self.job, files=files, previous=self.rows))
            for line in self.process.stdout:
                update = json.loads(line)
                with self.lock:
                    self.progress = time.monotonic()
                    self.busy = not update.pop("done", False)
                    self.view = update
                    self.rows = update["rows"]
                    self.save()
        except (OSError, ValueError, KeyError, subprocess.SubprocessError):
            pass
        finally:
            if self.process:
                with contextlib.suppress(OSError):
                    self.process.stdin.close()
                    self.process.stdout.close()
                try:
                    self.process.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    self.process.kill()
                    self.process.wait()
            with self.lock:
                if not self.closing:
                    self.view = {"errors": ["The access runner stopped. Check Node and the enabled QA plugin."], "rows": self.rows}
                    self.busy = False
                self.stopped.set()

    def save(self):
        for row in self.rows:
            row["note"] = self.notes.get(row["id"])
        qa_steps.write_json(self.path, {"revision": self.job["revision"], "rows": self.rows,
                                        "errors": self.view.get("errors", [])})

    def close(self):
        with self.lock:
            self.closing = True
            if self.process:
                with contextlib.suppress(OSError, ValueError):
                    self.process.stdin.close()

    def watch(self):
        while not self.stopped.wait(5):
            now = time.monotonic()
            stalled = self.busy and now - self.progress > JOB_TIMEOUT
            if self.closing or stalled or now - self.last_seen > IDLE:
                self.close()
                if not self.stopped.wait(30) and self.process:
                    self.process.kill()
                    self.stopped.wait(5)
                if stalled:
                    with self.lock:
                        for row in self.rows:
                            if row.get("status") not in TERMINAL:
                                row.update(status="blocked", actual="Setup took too long. Check the local app and retry.")
                        self.save()
                break

    def action(self, data):
        with self.lock:
            action = data.get("do")
            row = next((item for item in self.rows if item["id"] == data.get("id")), None)
            if action == "note" and row:
                note = data.get("note")
                if not isinstance(note, str) or len(note) > 4000:
                    raise qa_hub.ActionError(400, "Use a note of up to 4,000 characters.")
                self.notes[row["id"]] = note.strip()
                self.save()
                return
            if self.busy or self.closing or self.stopped.is_set():
                raise qa_hub.ActionError(409, "Wait for the access check to finish.")
            if row and action in ("retry", "open"):
                command = {"do": action, "id": row["id"]}
            elif (action == "open" and not data.get("id") and qa_steps.root_relative(data.get("path"))
                  and len(data["path"]) <= 4096 and isinstance(data.get("sso", False), bool)
                  and all(isinstance(data.get(key, ""), str) and len(data.get(key, "")) <= 100
                          for key in ("team", "plan", "account", "provider"))):
                command = {key: data.get(key) for key in ("do", "provider", "plan", "team", "account", "sso", "path")}
            else:
                raise qa_hub.ActionError(400, "Choose an access check or local page.")
            try:
                self.send(command)
            except (OSError, ValueError):
                raise qa_hub.ActionError(409, "Reopen QA to start a new test session.") from None
            self.busy = True
            self.view.update(problem=None, message=None)


class Manager:
    def __init__(self, runs):
        self.runs = runs
        self.sessions = {}
        self.lock = threading.Lock()

    def watch(self, session):
        session.watch()
        with self.lock:
            run_id = session.job["runId"]
            if session.closing and self.sessions.get(run_id) is session:
                self.sessions.pop(run_id)

    def access(self, run_id, job, finished, action=None, diff=None):
        with self.lock:
            session = self.sessions.get(run_id)
            revision = (job or {}).get("revision")
            if action and (not revision or action.get("revision") != revision or finished):
                raise qa_hub.ActionError(409, "The access checks changed. Reopen QA and try again.")
            if session and (session.job != job or finished or session.closing or (action and action.get("do") == "close")):
                session.close()
                if session.stopped.is_set():
                    self.sessions.pop(run_id)
                    session = None
                elif revision and not finished:
                    return {"revision": revision, "busy": True, "rows": []}
            if not revision:
                return {"errors": [job["error"]]} if job else None
            path = Path(self.runs) / run_id / "qa/access.json"
            if finished:
                return {"rows": saved(path, revision), "finished": True}
            if action and action.get("do") == "start" and not session:
                session = self.sessions[run_id] = Session(job, path)
                threading.Thread(target=session.run, args=(diff,), daemon=True, name="qa-access").start()
                threading.Thread(target=self.watch, args=(session,), daemon=True, name="qa-access-cleanup").start()
            if not session:
                if action and action.get("do") != "close":
                    raise qa_hub.ActionError(409, "The test session ended. Reopen QA and try again.")
                return {"revision": revision, "needsStart": True, "rows": saved(path, revision)}
            if action and action.get("do") not in ("start", "close"):
                session.action(action)
            with session.lock:
                session.last_seen = time.monotonic()
                return {**copy.deepcopy(session.view), "revision": revision, "busy": session.busy}
