"""Saved QA recordings and paired comparison sessions."""
import atexit
from contextlib import contextmanager
import json
from pathlib import Path
import threading
import time

import qa_reproduction as repro
import qa_hub
import qa_recordings
import qa_takeover
import run_lifecycle

EXPIRE_AFTER = 30 * 60


def background(target, *args):
    thread = threading.Thread(target=target, args=args, daemon=True, name="orc-reproduction")
    thread.start()
    return thread


class Sessions:
    def __init__(self, runtime):
        self.runtime = runtime
        self.sessions = {}
        self.pairs = qa_takeover.Pairs(runtime)
        self.lock = threading.RLock()
        atexit.register(self.close)

    def close(self):
        with self.lock:
            self.sessions.clear()
        self.pairs.discard(lambda *_: True)

    def expire(self):
        def status(run):
            return (self.runtime["run_meta"](run) or {}).get("status")

        self.pairs.discard(lambda run, touched: time.monotonic() - touched > EXPIRE_AFTER
                           or status(run) in (None, "cancelled"))
        with self.lock:
            for run in list(self.sessions):
                if status(run) in (None, "complete", "cancelled"):
                    del self.sessions[run]

    def stop(self, run_id):
        with self.lock:
            if self.sessions.get(run_id, {}).get("comparing"):
                raise repro.Blocked("Wait for the comparison to finish before closing QA.")
            self.sessions.pop(run_id, None)
        self.pairs.discard(lambda run, _: run == run_id)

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
        if not qa_recordings.read(run / repro.RESULT).get("paired") or not repro.takeover(provider, recipe):
            raise repro.Blocked(repro.INVALID)
        revisions = [("main", heads["main"]), (branch, heads[branch])]
        # Finish can win while Git and the provider resolve the comparison.
        with qa_hub.run_lock(run_id), self.lock:
            if (self.runtime["run_meta"](run_id) or {}).get("status") != "awaiting-gate":
                raise repro.Blocked("This QA session is closed.")
            session = self.sessions.setdefault(run_id, {})
            if session.get("comparing"):
                raise repro.Blocked("A comparison is already running.")
            session["comparing"] = branch
            session.pop("comparisonError", None)

        def current():
            return (self.sessions.get(run_id) is session
                    and (self.runtime["run_meta"](run_id) or {}).get("status") == "awaiting-gate")

        @contextmanager
        def publication():
            # Serialize the final status check and recording writes with cancellation.
            # Keep the provider and browser outside the metadata lock.
            with qa_hub.run_lock(run_id), self.lock, run_lifecycle.locked_run(run):
                yield

        def replay():
            try:
                self.pairs.discard(lambda key, _: key == run_id)
                qa_recordings.record_pair(run, project, provider, recipe, revisions,
                                          current, publication=publication)
            except repro.Blocked as error:
                with self.lock:
                    session["comparisonError"] = str(error)
            except Exception:
                with self.lock:
                    session["comparisonError"] = "Orc couldn't save this comparison. Try again."
            finally:
                with self.lock:
                    session.pop("comparing", None)

        return background(replay)

    def view(self, run_id, meta):
        status = meta.get("status")
        if status == "cancelled":
            return {"active": False, "finished": True, "verdict": "blocked",
                    "reason": "This QA run was cancelled."}
        run = Path(self.runtime["RUNS"]) / run_id
        try:
            result = json.loads((run / repro.RESULT).read_text())
            if not isinstance(result, dict) or result.get('verdict') not in ('blocked', 'reproduced', 'not-reproduced'):
                raise ValueError
        except (OSError, ValueError):
            result = {"verdict": "blocked", "reason": "Preparation stopped before Orc saved a result."}
        if result.get("reason") == "The check was interrupted. Reopen to retry.":
            result["reason"] = "This check was interrupted and can no longer be retried."
        if result.get("paired"):
            project = self.runtime["configured_repo_cwd"](meta.get("mainRepoPath"))
            heads = list(repro.local_heads(project)) if project else []
            with self.lock:
                result.update(self.sessions.get(run_id, {}))
            result.update(qa_recordings.saved(run), candidates=heads, branches=[b for b in heads if b != "main"])
        # Read the recording after the pending flag so a completed job exposes its new token.
        try:
            comparison = json.loads((run / qa_recordings.COMPARISON).read_text())
        except (OSError, ValueError):
            comparison = None
        return {**result, "active": bool(result.get("paired")) and status == "awaiting-gate",
                "finished": status == "complete", "comparison": comparison}
