"""Disposable QA copies. A check never shares a copy with a person."""
import atexit
from collections import deque
from contextlib import ExitStack
import json
from pathlib import Path
import threading
import time
from urllib.parse import urlsplit

import qa_reproduction as repro
import qa_recordings
import qa_steps

STANDBYS = 3
EXPIRE_AFTER = 30 * 60


def background(target, *args):
    thread = threading.Thread(target=target, args=args, daemon=True, name="orc-reproduction")
    thread.start()
    return thread


class Copies:
    """Keep two immediate resets behind the first open. Refill off the click path."""

    def __init__(self, prepare):
        self.prepare = prepare
        self.ready = deque()
        self.current = None
        self.used = set()
        self.lock = threading.Condition()
        self.filling = False
        self.closed = False
        self.failed = False
        self.discard_failed = False
        self.discarding = 0
        self.touched = time.monotonic()

    def fill(self):
        with self.lock:
            if self.filling or self.closed:
                return
            self.filling = True
        try:
            while True:
                with self.lock:
                    if self.closed or len(self.ready) >= STANDBYS:
                        return
                with ExitStack() as stack:
                    url = stack.enter_context(self.prepare())
                    origin = urlsplit(url).netloc
                    with self.lock:
                        if self.closed:
                            return
                        if origin in self.used:
                            raise repro.Blocked(repro.NO_COPY)
                        self.used.add(origin)
                        self.ready.append((url, stack.pop_all()))
                        self.lock.notify_all()
        except Exception:
            with self.lock:
                self.failed = True
        finally:
            with self.lock:
                self.filling = False
                if not self.closed and not self.failed and len(self.ready) < STANDBYS:
                    background(self.fill)
                self.lock.notify_all()

    def switch(self, reset):
        with self.lock:
            self.touched = time.monotonic()
            if self.current and not reset:
                return
            self.lock.wait_for(lambda: self.ready or self.failed or self.closed, timeout=30)
            if self.closed or not self.ready:
                raise repro.Blocked("No fresh copy is ready. Try again or restart the reproduction.")
            old, self.current = self.current, self.ready.popleft()
            if old:
                self.discarding += 1
            if not self.failed and not self.filling:
                background(self.fill)
        if old:
            background(self.discard, old)

    def discard(self, copy):
        try:
            copy[1].close()
        except Exception:
            with self.lock:
                self.discard_failed = True
        finally:
            with self.lock:
                self.discarding -= 1
                self.lock.notify_all()

    def close(self):
        with self.lock:
            self.closed = True
            copies = [*self.ready, *([self.current] if self.current else [])]
            self.current = None
            self.ready.clear()
            self.lock.notify_all()
            self.discarding += len(copies)
        for copy in copies:
            self.discard(copy)
        with self.lock:
            done = self.lock.wait_for(lambda: not self.discarding and not self.filling, timeout=30)
            return done and not self.discard_failed

    def view(self):
        with self.lock:
            self.touched = time.monotonic()
            return {"url": self.current[0] if self.current else None,
                    "ready": len(self.ready), "refillFailed": self.failed, "discardFailed": self.discard_failed}


class Sessions:
    def __init__(self, runtime):
        self.runtime = runtime
        self.sessions = {}
        self.lock = threading.RLock()
        atexit.register(self.close)

    def close(self):
        with self.lock:
            sessions, self.sessions = self.sessions, {}
        for session in sessions.values():
            if session.get("pool"):
                session["pool"].close()

    def expire(self):
        with self.lock:
            stale = [run for run, session in self.sessions.items()
                     if (session.get("pool") and time.monotonic() - session["pool"].touched > EXPIRE_AFTER)
                     or self.runtime["run_meta"](run).get("status") in (None, "complete", "cancelled")]
            removed = [self.sessions.pop(run_id) for run_id in stale]
        for session in removed:
            if session.get("pool"):
                background(session["pool"].close)

    def stop(self, run_id):
        with self.lock:
            if self.sessions.get(run_id, {}).get("comparing"):
                raise repro.Blocked("Wait for the comparison to finish before closing QA.")
            session = self.sessions.pop(run_id, None)
        if session and session.get("pool"):
            return session["pool"].close()
        return True

    def start(self, run_id, project, intake=None, *, shared=None, preferred=None):
        with self.lock:
            if run_id in self.sessions:
                raise repro.Blocked("A reproduction is already active.")
            session = self.sessions[run_id] = {"preparing": True, "reopening": intake is None}
        return background(self._prepare, session, run_id, project, intake, shared, preferred)

    def _prepare(self, session, run_id, project, intake, shared, preferred):
        run = Path(self.runtime["RUNS"]) / run_id
        result = {"notices": []}
        pool = None
        try:
            if intake is None and shared is None:
                previous = json.loads((run / repro.RESULT).read_text())
                result.update(commit=previous["commit"], notices=previous.get("notices", []), source=previous.get("source"),
                              preferred=previous.get("preferred"))
            provider = repro.installed(self.runtime["APP_PLUGINS"], project)
            if intake is not None or shared is not None:
                commit = result["commit"] = repro.main_commit(project)
                if shared is None:
                    recipe = repro.infer(provider, project, commit, *intake, result)
                else:
                    recipe = repro.validate_recipe(provider, shared)
                    # Reviewers have the scenario, never the original report.
                    warnings = provider.SCENARIOS[recipe["scenario"]].get("untested", {})
                    result.update(source="Pull request", preferred=preferred,
                                  notices=list(dict.fromkeys(warnings.values())))
                intake = None
                with self.lock:
                    if self.sessions.get(run_id) is not session:
                        return
                    qa_steps.write_json(run / repro.RECIPE, recipe)
                    qa_steps.write_json(run / repro.RESULT, {**result, "verdict": "blocked",
                                                             "reason": "The check was interrupted. Reopen to retry."})
            else:
                commit = result["commit"]
                recipe = repro.validate_recipe(provider, json.loads((run / repro.RECIPE).read_text()))
            result.update(repro.details(provider, recipe))
            with self.lock:
                if self.sessions.get(run_id) is not session:
                    return
            result.update(repro.browser_check(provider, project, commit, recipe, record=True))
            with self.lock:
                if self.sessions.get(run_id) is not session:
                    return
                result["recording"] = qa_recordings.save(run, [result])
                session.update(recipe=recipe, project=project)
                pool = session["pool"] = Copies(lambda: repro.prepare_copy(provider, project, commit, recipe))
            pool.fill()
            if session["reopening"] and not pool.failed:
                pool.switch(False)
            if pool.failed:
                raise repro.Blocked(repro.NO_COPY)
        except Exception as error:
            if pool:
                pool.close()
                pool = None
            result.update(verdict="blocked", reason=str(error) if isinstance(error, repro.Blocked) else repro.NO_COPY)
        with self.lock:
            if self.sessions.get(run_id) is not session:
                if pool:
                    pool.close()
                return
            try:
                qa_steps.write_json(run / repro.RESULT, result)
            except OSError:
                if pool:
                    pool.close()
                result = {"verdict": "blocked", "reason": "Orc couldn't save this check."}
                pool = None
            session.update(preparing=False, pool=pool, result=result)
            if not pool:
                self.sessions.pop(run_id, None)

    def compare(self, run_id, project, branch):
        heads = repro.local_heads(project) if project else {}
        if not isinstance(branch, str) or branch == "main" or branch not in heads:
            raise repro.Blocked("Choose an available local branch other than main.")
        if "main" not in heads:
            raise repro.Blocked("Orc couldn't find a local main commit to check.")
        run = Path(self.runtime["RUNS"]) / run_id
        provider = repro.installed(self.runtime["APP_PLUGINS"], project)
        try:
            recipe = repro.validate_recipe(provider, json.loads((run / repro.RECIPE).read_text()))
        except (OSError, ValueError):
            raise repro.Blocked(repro.INVALID) from None
        revisions = [("main", heads["main"]), (branch, heads[branch])]
        with self.lock:
            session = self.sessions.get(run_id)
            if not session or session["preparing"] or session["project"] != project or session["recipe"] != recipe:
                raise repro.Blocked("Open the saved reproduction before comparing branches.")
            if session.get("comparing"):
                raise repro.Blocked("A comparison is already running.")
            session["comparing"] = branch
            session.pop("comparisonError", None)

        def replay():
            try:
                qa_recordings.compare(run, project, provider, recipe, revisions,
                                      lambda: self.sessions.get(run_id) is session)
            except Exception:
                with self.lock:
                    session["comparisonError"] = "Orc couldn't save this comparison. Try again."
            finally:
                with self.lock:
                    session.pop("comparing", None)

        return background(replay)

    def view(self, run_id, finished):
        run = Path(self.runtime["RUNS"]) / run_id
        with self.lock:
            session = self.sessions.get(run_id)
            if session:
                if session["preparing"]:
                    return {"preparing": True}
                view = {**session["result"], **session["pool"].view(), "active": True,
                        "comparing": session.get("comparing"), "comparisonError": session.get("comparisonError")}
        try:
            comparison = json.loads((run / qa_recordings.COMPARISON).read_text())
        except (OSError, ValueError):
            comparison = None
        if session:
            branches = [name for name in repro.local_heads(session["project"]) if name != "main"]
            return {**view, "branches": branches, "comparison": comparison}
        try:
            result = json.loads((run / repro.RESULT).read_text())
            if not isinstance(result, dict) or result.get('verdict') not in ('blocked', 'reproduced', 'not-reproduced'):
                raise ValueError
        except (OSError, ValueError):
            result = {"verdict": "blocked", "reason": "Preparation stopped. Paste the report again to retry."}
        return {**result, "active": False, "url": None, "finished": finished,
                "saved": (run / repro.RECIPE).is_file(), "comparison": comparison}

    def switch(self, run_id, reset):
        with self.lock:
            session = self.sessions.get(run_id, {})
            pool = None if session.get("preparing") else session.get("pool")
        if not pool or pool.closed:
            raise repro.Blocked("The disposable copies are no longer running. Reopen the saved reproduction.")
        pool.switch(reset)
