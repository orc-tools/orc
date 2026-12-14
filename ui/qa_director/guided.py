"""One local browser per guided review. Only the visible player can start an armed step."""
from __future__ import annotations

import json
import secrets
import subprocess
import threading
import time

import qa_hub
import qa_steps

from . import store, video


def clips_for(directory):
    return store.read_json(directory / "guided.json", {})


def conflict(message="This step changed. Reopen Auto-QA to see the current step."):
    raise qa_hub.ActionError(409, message)


class Guide:
    def __init__(self, runner, run_id, steps, index, url, tools):
        self.runner = runner
        self.run_id = run_id
        self.root = store.run_dir_for(runner.runs_dir(), run_id)
        self.directory = self.root / "qa" / "director"
        self.url = url
        self.steps = steps
        self.paths = qa_steps.fallback_paths(steps, runner.run_meta(run_id))
        self.index = index
        self.settings = runner.settings()
        self.token = secrets.token_hex(12)
        self.state = "opening"
        self.error = None
        self.started = None
        self.closed = threading.Event()
        self.touched = time.monotonic()
        self.clips = clips_for(self.directory)
        viewport = store.VIEWPORTS[self.settings["viewport"]]
        job = {"mode": "guided", "directorDir": str(self.directory), "appUrl": url,
               "playwrightPath": tools["playwright"], "showOverlay": self.settings["showOverlay"],
               "viewport": {key: viewport[key] for key in ("width", "height")}}
        job_path = self.directory / "job-guided.json"
        store.write_json_atomic(job_path, job)
        self.process = subprocess.Popen(
            [tools["node"], str(runner.driver_path), "--job", str(job_path)],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding="utf-8")
        self.reader = threading.Thread(target=self._read, name="qa-guided", daemon=True)
        self.watchdog = threading.Thread(target=self._timeout, name="qa-guided-timeout", daemon=True)

    def start(self):
        self.reader.start()
        self.watchdog.start()

    @property
    def step(self):
        return self.steps[self.index]

    def detail(self):
        self.touched = time.monotonic()
        live = store.read_live_state(self.runner.runs_dir(), self.run_id)
        return {"state": self.state, "stepId": self.step["id"], "hash": qa_steps.step_hash(self.step),
                "token": self.token, "error": self.error, "clips": self.clips,
                "live": live if live and live.get("mode") == "guided" and live.get("token") == self.token else None}

    def _timeout(self):
        while not self.closed.wait(15):
            with self.runner.lock:
                if self.started and time.monotonic() - self.started > 240:
                    self.state = "error"
                    self.error = "Recording timed out. Stop Auto-QA and try again."
                    self.started = None
                    self.process.terminate()
                if time.monotonic() - self.touched > 300:
                    self.close()
                    return

    def close(self):
        if self.closed.is_set():
            return
        self.closed.set()
        self.runner.guides.pop(self.run_id, None)
        if self.process.poll() is None:
            self.process.terminate()

    def _read(self):
        try:
            for line in self.process.stdout:
                if self.closed.is_set():
                    return
                event = json.loads(line)
                if event.get("error"):
                    raise RuntimeError(event["error"])
                with self.runner.lock:
                    if event.get("ready"):
                        self.state = "ready"
                        continue
                    if event.get("token") != self.token or self.state != "recording":
                        continue
                    self.started = None
                    self.state = "encoding"
                self._save_clip(event)
            if not self.closed.is_set():
                raise RuntimeError("The local recording browser stopped.")
        except Exception as exc:
            with self.runner.lock:
                if not self.closed.is_set() and self.state != "error":
                    self.state = "error"
                    self.error = str(exc)[:300]
        finally:
            self.process.stdin.close()
            self.process.stdout.close()
            try:
                self.process.wait(timeout=4)
            except subprocess.TimeoutExpired:
                self.process.kill()
                self.process.wait()
            (self.directory / (self.token + ".webm")).unlink(missing_ok=True)

    def _save_clip(self, event):
        token = event["token"]
        raw = self.directory / (token + ".webm")
        relative = f"clips/{token}.mp4"
        target = self.directory / relative
        try:
            video.encode_mp4(raw, target, fps=self.settings["fps"])
            # The screencast can hold its last frame longer than the recorded action.
            seconds = video.probe_duration(target, default=event["durationMs"] / 1000)
            event["durationMs"] = round(seconds * 1000)
        finally:
            raw.unlink(missing_ok=True)
        with self.runner.lock:
            if self.closed.is_set():
                target.unlink(missing_ok=True)
                return
            clip = {**event, "video": relative, "hash": qa_steps.step_hash(self.step)}
            updated = {**self.clips, self.step["id"]: clip}
            store.write_json_atomic(self.directory / "guided.json", updated)
            self.clips = updated
            self.state = "review"

    def _prepare(self):
        self.token = secrets.token_hex(12)
        self.state = "ready" if self.step["kind"] in ("page", "api") else "manual"

    def apply(self, body, document):
        if body.get("token") != self.token:
            conflict()
        action = body.get("action")
        if action == "stop":
            self.close()
            return
        if self.state == "recording" and action in ("pause", "resume", "click", "type", "press", "scroll", "goto"):
            store.write_control(self.runner.runs_dir(), self.run_id, action, body.get("payload"))
            return
        if body.get("step") != self.step["id"]:
            conflict()
        if body.get("hash") != qa_steps.step_hash(self.step) or document.get("steps") != self.steps:
            conflict("The checklist changed. Stop Auto-QA and read the updated steps.")
        step = dict(self.step)
        if step["kind"] == "page" and not step.get("path"):
            step["path"] = self.paths.get(step["id"])
        if action == "begin" and self.state == "ready":
            if self.runner._resolve_app_url(self.run_id, None) != self.url:
                conflict("The app changed. Stop Auto-QA and start again.")
            command = {"step": step, "token": self.token, "number": self.index + 1, "total": len(self.steps)}
            self.process.stdin.write(json.dumps(command) + "\n")
            self.process.stdin.flush()
            self.started = time.monotonic()
            self.state = "recording"
        elif action == "retry" and self.state == "review":
            self._prepare()
        elif action in ("pass", "fail") and self.state in ("review", "manual"):
            # Save first. A failed write leaves this exact clip and token available for retry.
            qa_hub.set_verdict(str(self.root), self.run_id, document, self.step["id"], action,
                               body["hash"], step.get("path"))
            if action == "pass":
                if self.index + 1 == len(self.steps):
                    self.close()
                else:
                    self.index += 1
                    self._prepare()
        else:
            conflict()
