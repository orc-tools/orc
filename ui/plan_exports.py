"""Publish a plan as a Claude artifact, keep its link, and update it.

An export runs as a process of its own (``plan_exports.py worker``), so it
outlives the request that started it. It writes each step Claude Code takes to
``job.json`` while it works and stops when cancelled. The link Claude returns
is saved in ``artifact.json`` beside it, so the plan opens and updates that
same artifact later: from another device, after a restart, and by itself after
each finished revision of the plan (``auto_update``, from orc-plan-ready).

Both files live in ``~/.orc/plan-exports/<run-id>/``, outside the run folder.
"""
import contextlib
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
from uuid import uuid4

sys.path.insert(0, str(Path(__file__).resolve().parent))

import headless_session  # noqa: E402
import quick_claude  # noqa: E402
from app_plugins import atomic_json  # noqa: E402
from plan_source import read_markdown  # noqa: E402

ROOT = Path.home() / ".orc" / "plan-exports"
# Claude Code returns either form, depending on its version.
ARTIFACT_LINK = re.compile(r"https://claude\.ai/(?:code/)?artifact/[a-zA-Z0-9_-]+")
SAVED_LINK = re.compile(r"\A" + ARTIFACT_LINK.pattern + r"\Z")

# Claude Code reads a file before it publishes it and publishes a page only as
# HTML, so the export reads plan.md and writes the page beside it. Every file
# tool is held to the throwaway folder, which is the session's working folder.
TOOLS = ("Read", "Write", "Edit", "Skill", "Artifact")
ALLOWED = ("Read(./**)", "Write(./**)", "Edit(./**)", "Skill", "Artifact")
REQUEST = ("Read plan.md, then publish it as a private Claude artifact: an HTML page that keeps all of "
           "the plan's text, headings and lists. Write the page in this folder.")
UPDATE = ("This plan already has a Claude artifact at {url}. Read that artifact with the Artifact tool, then "
          "read plan.md and publish it to the same url, so the link stays the same: an HTML page that keeps "
          "all of the plan's text, headings and lists. Write the page in this folder.")
TIMEOUT = 240
# A worker records its own pid as it starts; until then a new export is alive.
STARTUP_GRACE = 20
# Past its timeout every worker has ended, so an older pid may be anyone's.
STALE_AFTER = TIMEOUT + 60
RECEIPTS = "*-*-*-*-*.json"


class ExportError(ValueError):
    def __init__(self, message, status=400, *, uncertain=False):
        super().__init__(message)
        self.status = status
        self.uncertain = uncertain


def digest(markdown):
    return hashlib.sha256(markdown.encode()).hexdigest()


def plan_markdown(run_dir):
    _, markdown = read_markdown(run_dir)
    if not markdown.strip():
        raise ExportError("The plan has no content to export.")
    return markdown


def _read(path):
    try:
        value = json.loads(Path(path).read_text())
    except (OSError, ValueError):
        return None
    return value if isinstance(value, dict) else None


@contextlib.contextmanager
def _locked(store):
    """One writer at a time across the server and its export workers."""
    store.mkdir(parents=True, exist_ok=True, mode=0o700)
    with open(store / ".lock", "a") as handle:
        fcntl.flock(handle, fcntl.LOCK_EX)
        yield


def store_for(root, run_dir):
    return Path(root) / Path(run_dir).name


def _alive(pid):
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True


def saved(store):
    record = _read(store / "artifact.json")
    if record and isinstance(record.get("url"), str) and SAVED_LINK.match(record["url"]):
        return {**record, "auto": record.get("auto", True) is not False}
    return _adopt_receipt(store)


def _adopt_receipt(store):
    """Plans exported before Orc saved links kept one receipt per try; the
    newest finished one becomes the plan's artifact."""
    newest = None
    for path in store.glob(RECEIPTS) if store.is_dir() else ():
        receipt = _read(path) or {}
        url = (receipt.get("result") or {}).get("url")
        if isinstance(url, str) and SAVED_LINK.match(url):
            stamp = path.stat().st_mtime
            if not newest or stamp > newest[0]:
                newest = (stamp, url, receipt.get("sourceDigest"))
    if not newest:
        return None
    return {"url": newest[1], "sourceDigest": newest[2], "updatedAt": newest[0], "auto": True}


def job(store):
    """The latest export; one whose worker died reads as failed."""
    record = _read(store / "job.json")
    if not record or record.get("state") != "running":
        return record
    pid = record.get("pid")
    age = time.time() - (record.get("startedAt") or 0)
    if (isinstance(pid, int) and age < STALE_AFTER and _alive(pid)) or (pid is None and age < STARTUP_GRACE):
        return record
    with _locked(store):
        record = _read(store / "job.json") or record
        if record.get("state") == "running":
            record = {**record, "state": "failed", "endedAt": time.time(), "uncertain": True,
                      "error": "The export stopped before it finished. Check your artifacts in Claude "
                               "before trying again."}
            atomic_json(store / "job.json", record)
    return record


def status(run_dir, root=ROOT):
    store = store_for(root, run_dir)
    try:
        plan = digest(plan_markdown(run_dir))
    except (OSError, ValueError):
        plan = None
    return {"saved": saved(store), "job": job(store), "planDigest": plan}


def start(run_dir, root, kind, expected=None):
    """Start an export, or return the one already running for this plan."""
    store = store_for(root, run_dir)
    current = job(store)
    if current and current.get("state") == "running":
        return current
    source = digest(plan_markdown(run_dir))
    if expected is not None and expected != source:
        raise ExportError("The plan changed. Reopen Share to export the latest version.", 409)
    with _locked(store):
        existing = saved(store)
        if kind == "artifact" and existing:
            raise ExportError("This plan already has a Claude artifact. Use Update now to change it.", 409)
        if kind == "update" and not existing:
            raise ExportError("This plan has no Claude artifact to update yet.", 409)
        record = {"id": str(uuid4()), "kind": kind, "state": "running", "startedAt": time.time(),
                  "sourceDigest": source, "log": []}
        if kind == "update":
            record["target"] = existing["url"]
        atomic_json(store / "job.json", record)
    _spawn([sys.executable, str(Path(__file__).resolve()), "worker",
            str(Path(run_dir).resolve()), str(store), record["id"]])
    return record


def _spawn(argv):
    """The worker outlives the request, and the server, that started it."""
    subprocess.Popen(argv, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                     start_new_session=True, close_fds=True)


def cancel(run_dir, root, job_id):
    store = store_for(root, run_dir)
    record = job(store)
    if not record or record.get("id") != job_id:
        raise ExportError("That export is no longer running.", 409)
    if record.get("state") != "running":
        return record
    pid = record.get("pid")
    if isinstance(pid, int) and time.time() - record["startedAt"] < STALE_AFTER and _alive(pid):
        # The worker stops Claude Code and keeps any link it already returned.
        os.kill(pid, signal.SIGTERM)
        return {**record, "cancelling": True}
    with _locked(store):
        record = {**record, "state": "cancelled", "endedAt": time.time()}
        atomic_json(store / "job.json", record)
    return record


def forget(run_dir, root):
    store = store_for(root, run_dir)
    current = job(store)
    if current and current.get("state") == "running":
        raise ExportError("Wait for the export to finish, or cancel it first.", 409)
    with _locked(store):
        (store / "artifact.json").unlink(missing_ok=True)
        (store / "job.json").unlink(missing_ok=True)
        for path in store.glob(RECEIPTS):
            path.unlink(missing_ok=True)
    return status(run_dir, root)


def set_auto(run_dir, root, on):
    store = store_for(root, run_dir)
    with _locked(store):
        record = saved(store)
        if not record:
            raise ExportError("This plan has no Claude artifact yet.", 409)
        atomic_json(store / "artifact.json", {**record, "auto": bool(on)})
    return status(run_dir, root)


def auto_update(run_dir, root=ROOT):
    """After a finished revision, send the plan to its saved artifact if the
    plan changed. Returns the started export, or None."""
    store = store_for(root, run_dir)
    record = saved(store)
    if not record or not record.get("auto"):
        return None
    current = job(store)
    if current and current.get("state") == "running":
        return None
    try:
        if digest(plan_markdown(run_dir)) == record.get("sourceDigest"):
            return None
        return start(run_dir, root, "update")
    except (OSError, ValueError):
        return None


def export_plan(run_dir, root, data, title=""):
    """One request from the plan page's Share menu or its export dialog."""
    action = data.get("action")
    if action == "artifact":
        started = start(run_dir, root, "artifact", data.get("sourceDigest"))
    elif action == "update":
        started = start(run_dir, root, "update")
    elif action == "cancel":
        started = cancel(run_dir, root, data.get("jobId"))
    elif action == "forget":
        return forget(run_dir, root)
    elif action == "auto":
        return set_auto(run_dir, root, data.get("on") is True)
    else:
        raise ExportError("Unknown plan export.")
    return {**status(run_dir, root), "job": started}


class Stream:
    """Reads Claude Code's stream-json output into plain steps, the
    artifact's link and Claude's closing words."""

    def __init__(self):
        self.calls = set()
        self.url = None
        self.result = ""
        self.said = set()

    def _once(self, text):
        if text in self.said:
            return []
        self.said.add(text)
        return [text]

    def feed(self, line):
        try:
            event = json.loads(line)
        except ValueError:
            return []
        if not isinstance(event, dict):
            return []
        if event.get("type") == "result" and isinstance(event.get("result"), str):
            self.result = event["result"]
            return []
        steps = []
        message = event.get("message")
        for block in message.get("content", []) if isinstance(message, dict) else ():
            if not isinstance(block, dict):
                continue
            if event.get("type") == "assistant" and block.get("type") == "tool_use":
                steps += self._tool(block)
            elif (event.get("type") == "user" and block.get("type") == "tool_result"
                  and block.get("tool_use_id") in self.calls):
                if block.get("is_error"):
                    steps.append("Claude's publish did not go through")
                    continue
                match = ARTIFACT_LINK.search(json.dumps(block.get("content", "")))
                if match and not self.url:
                    self.url = match.group()
                    steps += self._once("Published")
        return steps

    def _tool(self, block):
        name = block.get("name")
        given = block.get("input") if isinstance(block.get("input"), dict) else {}
        if name == "Read" and str(given.get("file_path", "")).endswith("plan.md"):
            return self._once("Read the plan")
        if name in ("Write", "Edit"):
            return self._once("Wrote the page")
        if name == "Skill":
            return self._once("Read Claude's page design guide")
        if name == "Artifact":
            action = given.get("action") or "publish"
            if action == "read":
                return self._once("Read the current artifact")
            # Only a page publish returns the plan's link; a listing or an
            # asset upload carries other links.
            if action == "publish" and not given.get("asset"):
                self.calls.add(block.get("id"))
                return self._once("Publishing…")
        return []


def _streamed(output):
    stream = Stream()
    for line in output.splitlines():
        stream.feed(line)
    return stream


def artifact_link(output):
    return _streamed(output).url


def refusal(output):
    """Claude's own words when it ended without publishing, on one line."""
    return _one_line(_streamed(output).result)


def _one_line(text):
    text = " ".join((text or "").split())
    return text[:297] + "…" if len(text) > 300 else text


class Worker:
    """Runs one export: Claude Code's steps go to job.json as they happen."""

    def __init__(self, run_dir, store, job_id):
        self.run_dir, self.store, self.job_id = Path(run_dir), Path(store), job_id
        self.record = None
        self.proc = None
        self.cancelled = False
        self.timed_out = False

    def write(self, **changes):
        with _locked(self.store):
            self.record = {**self.record, **changes}
            atomic_json(self.store / "job.json", self.record)

    def log(self, text):
        entry = {"at": round(time.time() - self.record["startedAt"], 1), "text": text}
        self.write(log=[*self.record.get("log", []), entry])

    def stop(self, *_):
        self.cancelled = True
        if self.proc and self.proc.poll() is None:
            self.proc.terminate()

    def expire(self):
        self.timed_out = True
        if self.proc and self.proc.poll() is None:
            self.proc.kill()

    def run(self):
        self.record = _read(self.store / "job.json")
        if not self.record or self.record.get("id") != self.job_id or self.record.get("state") != "running":
            return 1
        signal.signal(signal.SIGTERM, self.stop)
        self.write(pid=os.getpid())
        stream = Stream()
        try:
            stream = self.publish(stream)
        except ExportError as exc:
            return self.finish(stream, error=str(exc))
        except OSError:
            return self.finish(stream, error="Claude Code could not start on this host.")
        return self.finish(stream)

    def publish(self, stream):
        cli = quick_claude.binary()
        if not cli or not shutil.which(cli):
            raise ExportError("Claude Code is unavailable on this host.")
        target = self.record.get("target")
        request = UPDATE.format(url=target) if target else REQUEST
        with tempfile.TemporaryDirectory(prefix="orc-plan-artifact-") as folder:
            Path(folder, "plan.md").write_text(plan_markdown(self.run_dir), encoding="utf-8")
            argv = [cli, "-p", "--tools", ",".join(TOOLS), "--allowedTools", *ALLOWED,
                    "--permission-mode", "dontAsk", "--strict-mcp-config", "--setting-sources", "user",
                    "--no-session-persistence", "--output-format", "stream-json", "--verbose"]
            if self.cancelled:
                return stream
            self.proc = subprocess.Popen(
                argv, cwd=folder, text=True, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
                env=headless_session.standalone_env(extra={"CLAUDE_CODE_ARTIFACT_AUTO_OPEN": "0"}))
            self.log("Started Claude Code on this computer")
            timer = threading.Timer(TIMEOUT, self.expire)
            timer.daemon = True
            timer.start()
            try:
                with contextlib.suppress(OSError):
                    self.proc.stdin.write(request)
                    self.proc.stdin.close()
                for line in self.proc.stdout:
                    for step in stream.feed(line):
                        self.log(step)
                self.proc.wait()
            finally:
                timer.cancel()
        return stream

    def finish(self, stream, error=None):
        ended = time.time()
        if stream.url:
            with _locked(self.store):
                prior = saved(self.store) or {}
                atomic_json(self.store / "artifact.json", {
                    "url": stream.url, "sourceDigest": self.record["sourceDigest"], "updatedAt": ended,
                    "createdAt": prior.get("createdAt") or ended, "auto": prior.get("auto", True)})
            target = self.record.get("target")
            if target and target != stream.url:
                self.log("Claude published to a new link instead of updating the old one")
            self.log("Cancelled after Claude published, so the link is saved on this plan"
                     if self.cancelled else "Saved on this plan")
            self.write(state="done", url=stream.url, endedAt=ended)
            # A revision finished while this one ran: send that one too.
            auto_update(self.run_dir, self.store.parent)
            return 0
        if self.cancelled:
            self.log("Cancelled. Nothing was published.")
            self.write(state="cancelled", endedAt=ended)
            return 0
        if self.timed_out:
            self.write(state="failed", endedAt=ended, uncertain=True,
                       error="Claude Code did not finish within 4 minutes. Check your artifacts in Claude "
                             "before trying again.")
            return 1
        reason = _one_line(stream.result)
        self.write(state="failed", endedAt=ended, error=error or (
            "Claude Code did not publish the artifact: " + reason if reason
            else "Claude Code did not return an artifact link. You can finish in Claude."))
        return 1


if __name__ == "__main__":
    if len(sys.argv) == 5 and sys.argv[1] == "worker":
        sys.exit(Worker(*sys.argv[2:]).run())
    print("usage: plan_exports.py worker <run-dir> <store> <job-id>", file=sys.stderr)
    sys.exit(2)
