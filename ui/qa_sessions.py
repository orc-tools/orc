"""Temporary QA lives beside the runs store. Only Create run publishes it."""
import contextlib
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import socket
import time

import qa_hub
import qa_steps
import run_lifecycle


SESSION = re.compile(r"qa-session-[0-9a-f]{32}")
# A reload also sends leave. The window polls every ten seconds, so another
# window on this session can cancel the close too.
CLOSE_GRACE = 60
ABANDONED = 24 * 60 * 60


def root(runtime):
    runs = Path(runtime["RUNS"])
    return runs.with_name(runs.name + ".qa-sessions")


def directory(runtime, key):
    if SESSION.fullmatch(key):
        draft = root(runtime) / key
        if not draft.is_symlink() and not draft.parent.is_symlink() and (draft / "session.json").is_file():
            return draft
    return Path(runtime["RUNS"]) / key


def meta(runtime, key):
    if SESSION.fullmatch(key):
        with qa_hub.run_lock(key):
            path = directory(runtime, key)
            if path.parent == root(runtime):
                try:
                    return json.loads((path / "session.json").read_text())
                except (OSError, ValueError):
                    return {}
    return runtime["run_meta"](key)


def start(runtime, info):
    key = "qa-session-" + secrets.token_hex(16)
    folder = root(runtime) / key
    if folder.parent.is_symlink():
        raise OSError("Invalid QA sessions folder")
    folder.mkdir(mode=0o700, parents=True)
    try:
        qa_steps.write_json(folder / "session.json", dict(info, temporary=True))
    except OSError:
        shutil.rmtree(folder, ignore_errors=True)
        raise
    return key


def visit(folder, *, leaving=False):
    marker = folder / "session.json"
    if leaving:
        (folder / "closing").touch()
    else:
        (folder / "closing").unlink(missing_ok=True)
        os.utime(marker, None)


def publish(runtime, key, info):
    # Rename on the same filesystem keeps the tools' identity and every
    # finding together. A lost response can be retried with the same key.
    draft = root(runtime) / key
    target = Path(runtime["RUNS"]) / key
    try:
        if target.exists():
            raise FileExistsError(key)
        record = dict(info, runId=key, phase="qa-hub", status="awaiting-gate",
                      sourceRef="qa-session", launchedBy="orc-ui", mode="gated",
                      host=socket.gethostname().split(".")[0], machineId=runtime["load_or_create_machine_id"]())
        del record["temporary"]
        run_lifecycle.write_meta(draft / "meta.json", record, caller="create_qa_run")
        target.parent.mkdir(parents=True, exist_ok=True)
        draft.rename(target)
    except (OSError, ValueError) as error:
        raise qa_hub.ActionError(500, "Could not create the run. Your session is still open. Try again.") from error
    runtime["invalidate_runs_body"]()
    with contextlib.suppress(OSError):
        (target / "session.json").unlink(missing_ok=True)
        (target / "closing").unlink(missing_ok=True)


def expire(runtime):
    """Reap closed windows and, after a crash or missed beacon, stale sessions."""
    store = root(runtime)
    if not store.is_dir() or store.is_symlink():
        return
    now = time.time()
    try:
        folders = list(store.iterdir())
    except OSError:
        return
    for folder in folders:
        key = folder.name
        if not SESSION.fullmatch(key) or folder.is_symlink():
            continue
        try:
            lock = qa_hub.run_lock(key)
            if not lock.acquire(blocking=False):
                continue
            try:
                closing = folder / "closing"
                stamp = (folder / "session.json").stat().st_mtime
                if now - stamp < ABANDONED and (not closing.exists() or now - closing.stat().st_mtime < CLOSE_GRACE):
                    continue
                if qa_hub.has_running_command(key):
                    continue
                shutil.rmtree(folder)
            finally:
                lock.release()
            import qa_chat
            import run_mcp
            run_mcp.close_run(key)
            qa_chat.close(runtime["QA_CHAT_DIR"], key)
        except OSError:
            continue
