"""Offline, two-process project trials. Only the private adapter knows the app."""

from contextlib import ExitStack, contextmanager
import hashlib
import json
import os
from pathlib import Path
import selectors
import shutil
import signal
import subprocess
import sys
import tarfile
import tempfile
import time


class Unavailable(Exception):
    """Only Orc-authored reasons may cross the fixture boundary."""


# Each side stays alive for the complete trial. The next action receives the
# previous result privately so a tab or worker can exchange a real payload.
ACTOR = """
import json, os, runpy, sys, resource
if sys.platform == 'darwin':
    import ctypes, sqlite3
    sandbox = ctypes.CDLL('/usr/lib/libsandbox.dylib')
    error = ctypes.c_char_p()
    if sandbox.sandbox_init(sys.argv[2].encode(), 0, ctypes.byref(error)):
        sys.exit(1)
resource.setrlimit(resource.RLIMIT_CPU, (20, 20))
resource.setrlimit(resource.RLIMIT_FSIZE, (64000000, 64000000))
sys.path.insert(0, os.getcwd())
handle = runpy.run_path(sys.argv[1])['handle']
for line in sys.stdin:
    result = handle(**json.loads(line))
    print(json.dumps(result), flush=True)
"""


def _command(tree, state, adapter):
    python = str(Path(sys.executable).resolve())
    command = [python, "-I", "-B", "-S", "-u", "-c", ACTOR, str(adapter)]
    if sys.platform == "darwin":
        # No network, user home, other checkout or inherited app credentials.
        profile = """(version 1)
(deny default)
(allow file-map-executable)
(allow sysctl-read file-read-metadata)
(allow file-read* (subpath "/System") (subpath "/usr/lib") (subpath "/usr/share")
    (subpath (param "RUNTIME")) (subpath (param "TREE")) (literal (param "ADAPTER"))
    (literal "/dev/urandom") (literal "/dev/random") (literal "/dev/null"))
(allow file-read* file-write* (subpath (param "STATE")))
"""
        for key, value in (("RUNTIME", sys.base_prefix), ("TREE", tree), ("ADAPTER", adapter), ("STATE", state)):
            profile = profile.replace(f'(param "{key}")', json.dumps(str(Path(value).resolve())))
        return [*command, profile]
    if sys.platform == "linux" and shutil.which("bwrap"):
        mounts = [arg for root in ("/usr", "/lib", "/lib64", "/bin") if Path(root).exists()
                  for arg in ("--ro-bind", root, root)]
        return ["bwrap", "--die-with-parent", "--unshare-all", "--cap-drop", "ALL",
                *mounts, "--dev", "/dev", "--proc", "/proc", "--ro-bind", str(tree), str(tree),
                "--ro-bind", str(adapter), str(adapter), "--bind", str(state), str(state),
                "--chdir", str(tree), *command]
    raise Unavailable("No offline sandbox. Use the macOS sandbox or Linux with bubblewrap.")


def _remaining(deadline):
    seconds = deadline - time.monotonic()
    if seconds <= 0:
        raise Unavailable("Simulation timed out. Check fixture startup and readiness.")
    return seconds


def snapshot(repo, sha, sources, dest, deadline):
    """Copy only regular files from the selected commit, never working files."""
    dest.mkdir()
    with tempfile.TemporaryFile() as archive:
        result = subprocess.run(["git", "--no-replace-objects", "-C", repo, "--literal-pathspecs", "archive", sha, "--", *sources],
                                stdout=archive, stderr=subprocess.DEVNULL, timeout=_remaining(deadline))
        if result.returncode or archive.tell() > 128 * 1024 * 1024:
            raise Unavailable("Cannot export the selected sources at both commits. Check paths and size.")
        archive.seek(0)
        with tarfile.open(fileobj=archive, mode="r:") as entries:
            for member in entries:
                if member.isdir():
                    continue
                path = dest / member.name
                if not member.isfile() or not path.resolve().is_relative_to(dest):
                    raise Unavailable("The source selection must contain only regular files.")
                path.parent.mkdir(parents=True, exist_ok=True)
                with entries.extractfile(member) as source, path.open("xb") as output:
                    shutil.copyfileobj(source, output)


@contextmanager
def _actor(tree, state, adapter, deadline):
    with _pipe(_command(tree, state, adapter), tree, state, deadline) as call:
        yield call


@contextmanager
def _pipe(command, tree, state, deadline, browser=False):
    env = {"HOME": str(state), "TMPDIR": str(state), "PATH": "/usr/bin:/bin", "LANG": "C"}
    if browser:
        cache = "Library/Caches/ms-playwright" if sys.platform == "darwin" else ".cache/ms-playwright"
        env["PLAYWRIGHT_BROWSERS_PATH"] = os.environ.get("PLAYWRIGHT_BROWSERS_PATH", str(Path.home() / cache))
        env["NODE_PATH"] = str(Path(os.environ.get("ORC_HOME", "~/.orc")).expanduser() / "playwright/node_modules")
    with subprocess.Popen(command, cwd=tree, env=env, start_new_session=True,
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                          bufsize=0) as proc, selectors.DefaultSelector() as selector:
        try:
            selector.register(proc.stdout, selectors.EVENT_READ)
            os.set_blocking(proc.stdin.fileno(), False)

            def call(message):
                data = json.dumps(message).encode() + b"\n"
                if len(data) > 32768 or proc.stdin.write(data) != len(data):
                    raise Unavailable("Adapter request too large or worker stopped.")
                reply = bytearray()
                while selector.select(_remaining(deadline)):
                    chunk = os.read(proc.stdout.fileno(), 32768)
                    if not chunk or len(reply) + len(chunk) > 24576:
                        break
                    reply.extend(chunk)
                    if reply.endswith(b"\n"):
                        result = json.loads(reply)
                        if isinstance(result, dict) and isinstance(result.get("ok"), bool):
                            return result
                        break
                raise Unavailable("No valid adapter response. Check sandbox support and the fixture protocol.")

            yield call
        finally:
            if browser:
                proc.stdin.close()
                try:
                    proc.wait(timeout=3)
                except subprocess.TimeoutExpired:
                    pass
            try:
                os.killpg(proc.pid, signal.SIGKILL)
            except PermissionError:
                proc.kill()
            except ProcessLookupError:
                pass


def trial(old, new, adapter, case, steps, seed, deadline, fields, tab=None):
    """A fresh database and queue per trial, shared through migration and rollback."""
    events = []
    with tempfile.TemporaryDirectory(dir=old.parent) as scratch, ExitStack() as stack:
        state = Path(scratch)
        actors = {key: stack.enter_context(_actor(tree, state, adapter, deadline))
                  for key, tree in (("A", old), ("B", new))}
        browser = None
        if case == "browser" and tab:
            path = (old / tab["file"]).resolve()
            if not path.is_relative_to(old) or not path.is_file() or path.stat().st_size > 20000:
                raise Unavailable("The baseline browser fixture is missing or too large.")
            html = path.read_bytes()
            node = shutil.which("node")
            if not node or hashlib.sha256(html).hexdigest() != tab["sha256"]:
                raise Unavailable("Check the reviewed baseline document digest and local Node runtime.")
            # Chromium creates Unix sockets with a short pathname limit.
            profile = Path(stack.enter_context(tempfile.TemporaryDirectory(dir="/tmp")))
            # Resolve version-manager shims before replacing HOME with the disposable profile.
            node = subprocess.check_output([node, "-p", "process.execPath"], cwd=profile,
                                           stderr=subprocess.DEVNULL, timeout=5, text=True).strip()
            command = [node, str(Path(__file__).with_name("deployment_tab.cjs"))]
            browser = stack.enter_context(_pipe(command, profile, profile, deadline, browser=True))
        payload = None
        for role, action in (("A", "health"), ("B", "health"), ("A", "seed"), *steps):
            if browser and action in ("request", "acknowledge"):
                reply = browser(dict(action=action, payload=payload))
            else:
                reply = actors[role]({"case": case, "action": action, "seed": seed, "state": scratch,
                                      "payload": payload})
                if browser and reply["ok"] and action in ("open", "reload"):
                    message = dict(action=action, payload=reply.get("payload"))
                    if action == "open":
                        message.update(html=html.decode(), fixture=tab)
                    tab_reply = browser(message)
                    tab_reply["values"] = {**reply.get("values", {}), **tab_reply["values"]}
                    reply = tab_reply
            payload = reply.get("payload")
            # Only explicitly named numeric measurements and enumerated fixture
            # values survive. Never store raw requests, stdout or adapter errors.
            values = reply.get("values")
            facts = {}
            if isinstance(values, dict):
                for name, allowed in fields.items():
                    value = values.get(name)
                    if ((allowed == "number" and type(value) is int and abs(value) < 1_000_000)
                            or (isinstance(allowed, list) and isinstance(value, str) and value in allowed)):
                        facts[name] = value
            events.append({"role": role, "action": action, "ok": reply["ok"], "values": facts})
            if not reply["ok"]:
                if action in ("seed", "health") or not facts or not any(e["role"] == "B" and e["action"] != "health" for e in events):
                    raise Unavailable("Fixture setup or observation failed. Supply a measured assertion.")
                break
        if not events[-1]["values"]:
            raise Unavailable("The final assertion has no allowed observations. Check the evidence fields.")
    return events


def run_cases(repo, identity, config, driver, selected, progress):
    deadline = time.monotonic() + 90
    with tempfile.TemporaryDirectory(prefix="orc-deployment-") as folder:
        root = Path(folder).resolve()
        old, new, adapter = root / "old", root / "new", root / "adapter.py"
        adapter.write_bytes(driver)
        for tree, revision in ((old, "baseline"), (new, "head")):
            snapshot(repo, identity[revision], config["sources"], tree, deadline)
        for case, steps in selected.items():
            def run(target):
                return trial(old, target, adapter, case, steps, config["seed"], deadline, config["fields"], config.get("tab"))

            progress(case, "running", "Running the baseline control and rollout.")
            try:
                control = run(old)
                if not control[-1]["ok"]:
                    progress(case, "untested", "The baseline control also failed. Fix the control first.", control)
                    continue
                events = run(new)
                result = "verified" if events[-1]["ok"] else "reproduced"
                progress(case, result, events[-1]["action"], control, events)
            except Unavailable as error:
                progress(case, "untested", str(error))
            except (OSError, ValueError, RecursionError, subprocess.SubprocessError):
                progress(case, "untested", "The isolated adapter did not complete. Check its inputs and runtime.")
