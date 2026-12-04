"""Where each dev server Orc knows about writes its output, and reading it.

Servers' Logs view lists a source per log: a project's main-checkout dev
server, a run's worktree dev server, and each orc-devd process (a run's rails
web, MCP and the rest, and the main rails and MCP servers). A source is named
by an id the page sends back; the file behind it is always worked out here,
never taken from the request.
"""

from __future__ import annotations

import json
import os
import re
from pathlib import Path

SERVER_LOG = "worktree-server.log"
INSTALL_LOG = "worktree-install.log"

# The first read of a log shows its end: this many lines, from at most this
# many bytes. Each later read returns what was appended, up to READ_BYTES.
TAIL_LINES = 500
TAIL_BYTES = 256 * 1024
READ_BYTES = 512 * 1024

_NAME = re.compile(r"[A-Za-z0-9._-]+")
_SANITIZE = re.compile(r"[^a-zA-Z0-9._-]+")
# CSI sequences (colours, cursor moves), OSC sequences (titles, links) and the
# odd single-character escape. Rails and Vite colour their output even into a
# file.
_ANSI = re.compile(r"\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[@-Z\\-_]")


def devd_log_name(worktree_id: str, process: str) -> str:
    """orc-devd's file name for one process's log: `<worktree id>:<process>`
    with every run of other characters made `_`, as its ProcessManager does."""
    return _SANITIZE.sub("_", "%s:%s" % (worktree_id, process)) + ".log"


def clean(text: str) -> str:
    """Log text as a terminal would leave it: escape sequences gone, and a
    line a progress bar redrew with `\\r` reduced to its last state."""
    text = _ANSI.sub("", text).replace("\r\n", "\n")
    if "\r" not in text:
        return text
    return "\n".join(line.rsplit("\r", 1)[-1] if "\r" in line else line
                     for line in text.split("\n"))


def _decodable(chunk: bytes) -> int:
    """How many leading bytes of `chunk` decode whole: a read that stops inside
    a multibyte character leaves its first bytes for the next read."""
    for cut in range(0, min(4, len(chunk) + 1)):
        try:
            chunk[:len(chunk) - cut].decode("utf-8")
            return len(chunk) - cut
        except UnicodeDecodeError as error:
            if error.reason != "unexpected end of data":
                return len(chunk)
    return len(chunk)


def _last_attempt(path: Path | None) -> str:
    """The last attempt in an install log: Orc heads each one with `=== `."""
    if path is None:
        return ""
    try:
        with open(path, "rb") as handle:
            handle.seek(0, os.SEEK_END)
            handle.seek(max(0, handle.tell() - TAIL_BYTES))
            text = handle.read().decode("utf-8", "replace")
    except OSError:
        return ""
    start = text.rfind("\n=== ")
    return clean(text[start + 1:] if start >= 0 else text).strip("\n")


def read(path: Path, offset: int | None = None, install: Path | None = None) -> dict:
    """The log at `path` from byte `offset`, as {text, offset, size, reset,
    missing}. With no offset, or when the log is now shorter than `offset`
    (it was cleared or replaced), it starts again from the log's last
    TAIL_LINES lines and says `reset`. That first read puts the install's last
    attempt above the server's output when there is an `install` log."""
    try:
        size = path.stat().st_size
    except OSError:
        # An install that stopped before the server started leaves only its
        # own log: show that, and read the server's from its start once it
        # appears.
        before = _last_attempt(install) if offset is None else ""
        return {"text": before, "offset": 0, "size": 0, "reset": offset is None, "missing": not before}
    reset = offset is None or offset > size
    start = max(0, size - TAIL_BYTES) if reset else offset
    try:
        with open(path, "rb") as handle:
            handle.seek(start)
            chunk = handle.read(size - start if reset else READ_BYTES)
    except OSError:
        return {"text": "", "offset": 0, "size": 0, "reset": True, "missing": True}
    used = _decodable(chunk)
    text = chunk[:used].decode("utf-8", "replace")
    if reset and start > 0:
        # Drop the partial line the tail starts in.
        newline = text.find("\n")
        text = text[newline + 1:] if newline >= 0 else text
    text = clean(text)
    if reset:
        lines = text.split("\n")
        if len(lines) > TAIL_LINES + 1:
            text = "\n".join(lines[-TAIL_LINES - 1:])
        before = _last_attempt(install)
        if before:
            text = before + "\n\n" + text
    return {"text": text, "offset": start + used, "size": size, "reset": reset, "missing": False}


def _inside(path: Path, base: Path) -> bool:
    try:
        return os.path.commonpath([os.path.realpath(path), os.path.realpath(base)]) \
            == os.path.realpath(base)
    except ValueError:
        return False


def main_servers(config_dir: str, canonical) -> dict:
    """{project key: (folder, state)} for each main checkout
    `orc-worktree start-main-server` keeps state for: the folder holds the
    server's `state.json` and its logs."""
    root = Path(config_dir) / "main-servers"
    try:
        names = sorted(os.listdir(root))
    except OSError:
        return {}
    found = {}
    for name in names:
        try:
            state = json.loads((root / name / "state.json").read_text())
        except (OSError, ValueError):
            continue
        repo = state.get("mainRepoPath") if isinstance(state, dict) else None
        if isinstance(repo, str) and repo:
            found[canonical(repo)] = (root / name, state)
    return found


def _has_log(folder: Path) -> bool:
    """Whether a dev server Orc started has written its log, or its install
    has, which is all a server that never started leaves."""
    return (folder / SERVER_LOG).is_file() or (folder / INSTALL_LOG).is_file()


def generic_logs(source: str, folder: Path | None) -> list[dict]:
    """The one log of a dev server Orc started itself, from the folder that
    holds its state: a run's folder or a main checkout's state folder. An
    install that stopped before the server started counts as its log."""
    if folder is None or not _has_log(folder):
        return []
    return [{"id": source, "label": "dev server"}]


def devd_logs(worktree_id: str | None, processes: dict | None, logs_dir: Path | None) -> list[dict]:
    """One log per orc-devd process of a worktree that has written one, in
    orc-devd's own order, each with its state."""
    if not worktree_id or not logs_dir or not _NAME.fullmatch(worktree_id):
        return []
    found = []
    for name, status in (processes or {}).items():
        if not isinstance(name, str) or not _NAME.fullmatch(name):
            continue
        if (logs_dir / devd_log_name(worktree_id, name)).is_file():
            found.append({"id": "devd:%s:%s" % (worktree_id, name), "label": name,
                          "state": devd_state(status)})
    return found


def devd_main_logs(main_id: str | None, listening: bool, logs_dir: Path | None) -> list[dict]:
    """The logs of a main checkout orc-devd serves. Its status names no
    processes for a main, so they are the files under the main's id; a
    main orc-devd did not start itself has none."""
    if not main_id or not logs_dir or not _NAME.fullmatch(main_id):
        return []
    prefix = _SANITIZE.sub("_", main_id + ":")
    try:
        names = sorted(os.listdir(logs_dir))
    except OSError:
        return []
    found = []
    for file in names:
        if not (file.startswith(prefix) and file.endswith(".log")):
            continue
        process = file[len(prefix):-len(".log")]
        if _NAME.fullmatch(process):
            found.append({"id": "devd:%s:%s" % (main_id, process), "label": process,
                          "state": "running" if listening else "stopped"})
    return found


def devd_state(status) -> str:
    """running, failed or stopped, from orc-devd's status for a process."""
    if not isinstance(status, dict):
        return "stopped"
    state = status.get("state")
    if state in ("running", "starting"):
        return "running"
    code = status.get("code")
    if state == "failed" or (state == "exited" and isinstance(code, int) and code != 0):
        return "failed"
    return "stopped"


def resolve(source: str, *, runs_dir: str, main_dirs: dict, devd_dir: Path | None):
    """(server log, install log or None) for a source id, or None when the id
    is malformed or names a log Orc does not keep."""
    if not isinstance(source, str):
        return None
    kind, _, rest = source.partition(":")
    if kind == "run" and _NAME.fullmatch(rest):
        folder = Path(runs_dir) / rest
        log = folder / SERVER_LOG
        return (log, folder / INSTALL_LOG) if _inside(log, runs_dir) and _has_log(folder) else None
    if kind == "main":
        folder = main_dirs.get(rest)
        return (folder / SERVER_LOG, folder / INSTALL_LOG) if folder and _has_log(folder) else None
    if kind == "devd" and devd_dir:
        worktree_id, _, process = rest.rpartition(":")
        if not (_NAME.fullmatch(worktree_id or "") and _NAME.fullmatch(process or "")):
            return None
        log = devd_dir / devd_log_name(worktree_id, process)
        return (log, None) if _inside(log, devd_dir) and log.is_file() else None
    return None
