"""Greg's actions: the cards under his answers (ui/qa_chat.py).

Greg answers in a read-only turn, so he never changes anything himself. He
ends an answer with one fenced ``orc-actions`` block, a JSON list, and Orc
turns each entry into a card the QA window shows:

- Window actions open something in this QA window: a page in the QA browser,
  a step, or a Terminal, API or MCP tab. The window does them as the answer
  lands.
- Step actions add, change, move or remove a QA step. Orc applies them as the
  answer lands, and each one keeps the steps from before it for Undo.
- A setup action is a command that sets up test data, such as a team, a user
  or an API key. It waits for the person's Do it, then runs in the QA
  sandbox (localhost only, writes to its own scratch) in the change's
  checkout. A value its last line prints can be saved to Secrets.
"""
import contextlib
import hashlib
import json
import os
import re
import subprocess
import threading
import time

import qa_hub
import qa_sandbox
import qa_steps

FENCE = "orc-actions"
# A fenced block whose info string is FENCE. Its body is a JSON list.
BLOCK = re.compile(r"(?:^|\n)[ \t]*```[ \t]*" + FENCE + r"[ \t]*\n(.*?)\n[ \t]*```[ \t]*(?=\n|$)", re.S)
MAX_ACTIONS = 8
MAX_WHAT = 240
MAX_SETUP_COMMAND = 4000
TABS = ("Terminal", "API", "MCP")
WINDOW_KINDS = ("page", "step", "tab")
STEP_KINDS = ("add-step", "edit-step", "move-step", "remove-step")
SETUP = "setup"
KINDS = WINDOW_KINDS + STEP_KINDS + (SETUP,)
# A secret Greg saves becomes an environment variable in the QA terminal, so
# its name has to be one.
SECRET_NAME = re.compile(r"[A-Z][A-Z0-9_]{0,63}")
RESERVED_ENV = re.compile(r"(?:ORC_|PATH\Z|HOME\Z|SHELL\Z|TERM\Z|TMPDIR\Z|XDG_|LANG\Z|LC_)")
SETUP_SECONDS = 600
OUTPUT_MAX = 64 * 1024
OUTPUT_TAIL = 2000
MASK = "••••••"


def _plain(value, limit=MAX_WHAT):
    text = " ".join(str(value or "").split())
    return text if len(text) <= limit else text[:limit - 1].rstrip() + "…"


# ---------- Reading Greg's answer ----------

def split_reply(text):
    """``(words, raw actions)``: Greg's answer without its ``orc-actions``
    block, and the block's entries. A block that is not a JSON list leaves the
    answer as it was and offers nothing."""
    text = text if isinstance(text, str) else ""
    found = list(BLOCK.finditer(text))
    if not found:
        return text.strip(), []
    block = found[-1]
    try:
        raw = json.loads(block.group(1))
    except ValueError:
        return text.strip(), []
    if isinstance(raw, dict):
        raw = [raw]
    if not isinstance(raw, list):
        return text.strip(), []
    words = (text[:block.start()] + text[block.end():]).strip()
    return words, raw[:MAX_ACTIONS]


def _step_id(value):
    return value if isinstance(value, str) and qa_steps.STEP_ID.fullmatch(value) else None


def normalise(raw, number):
    """One card from one entry Greg wrote, or None when Orc cannot act on it.
    Nothing is applied here."""
    if not isinstance(raw, dict) or raw.get("kind") not in KINDS:
        return None
    kind = raw["kind"]
    action = {"id": "a%d" % number, "kind": kind, "what": _plain(raw.get("what"))}
    if kind == "page":
        path = raw.get("path")
        if not qa_steps.root_relative(path) or len(path) > 2000:
            return None
        action["path"] = path
        action["what"] = action["what"] or "Open %s" % path
    elif kind == "step":
        if not _step_id(raw.get("id")):
            return None
        action["step"] = raw["id"]
    elif kind == "tab":
        tab = next((name for name in TABS if name.lower() == str(raw.get("tab") or "").lower()), None)
        if tab is None:
            return None
        action["tab"] = tab
        action["what"] = action["what"] or "Open a %s tab" % tab
    elif kind == "add-step":
        if not isinstance(raw.get("step"), dict):
            return None
        action["step"] = {key: value for key, value in raw["step"].items() if key not in ("id", "seeded")}
        if raw.get("after") is not None:
            action["after"] = _step_id(raw.get("after"))
    elif kind == "edit-step":
        if not _step_id(raw.get("id")) or not isinstance(raw.get("step"), dict):
            return None
        action["target"] = raw["id"]
        action["step"] = {key: value for key, value in raw["step"].items() if key not in ("id", "seeded")}
    elif kind == "move-step":
        if not _step_id(raw.get("id")) or not isinstance(raw.get("to"), int) or isinstance(raw.get("to"), bool):
            return None
        action.update(target=raw["id"], to=raw["to"])
    elif kind == "remove-step":
        if not _step_id(raw.get("id")):
            return None
        action["target"] = raw["id"]
    else:
        command = raw.get("command")
        if not isinstance(command, str) or not command.strip() or len(command) > MAX_SETUP_COMMAND \
                or re.search(r"[\x00-\x08\x0b-\x1f\x7f]", command):
            return None
        if not action["what"]:
            return None
        action["command"] = command.strip()
        secret = raw.get("secret")
        if secret is not None:
            if not isinstance(secret, str) or not SECRET_NAME.fullmatch(secret) or RESERVED_ENV.match(secret):
                return None
            action["secret"] = secret
        action["state"] = "ready"
    return action


def actions_from(raw):
    return [action for action in (normalise(entry, number) for number, entry in enumerate(raw, 1)) if action]


# ---------- QA steps ----------

class StepError(Exception):
    pass


def document_hash(document):
    steps = (document or {}).get("steps") or []
    return hashlib.sha256(json.dumps(steps, sort_keys=True).encode()).hexdigest()[:16]


def _editable(document):
    """The steps as plain entries ``qa_steps.validate`` reads back. Steps
    seeded from a pull request's QA section become typed ones."""
    steps = []
    for step in (document or {}).get("steps") or []:
        entry = {key: value for key, value in step.items() if key != "seeded" and value is not None}
        steps.append(entry)
    return steps


def _index(steps, step_id):
    for index, step in enumerate(steps):
        if step["id"] == step_id:
            return index
    raise StepError("There is no step %s any more." % step_id)


def _new_id(steps):
    taken = {step["id"] for step in steps}
    number = 1
    while "g%d" % number in taken:
        number += 1
    return "g%d" % number


def changed_steps(document, action):
    """``(new steps document, the changed step or None)`` for one step
    action, checked as an agent's steps are."""
    steps = _editable(document)
    kind = action["kind"]
    changed = None
    if kind == "add-step":
        step = dict(action["step"], id=_new_id(steps))
        if action.get("after"):
            position = _index(steps, action["after"]) + 1
        elif step.get("group") == qa_steps.EDGE:
            position = len(steps)
        else:
            position = next((index for index, entry in enumerate(steps) if entry.get("group") == qa_steps.EDGE),
                            len(steps))
        steps.insert(position, step)
        changed = step["id"]
    elif kind == "edit-step":
        index = _index(steps, action["target"])
        step = dict(steps[index], **action["step"], id=action["target"])
        steps[index] = {key: value for key, value in step.items() if value is not None}
        changed = action["target"]
    elif kind == "move-step":
        index = _index(steps, action["target"])
        step = steps.pop(index)
        steps.insert(min(max(action["to"], 1), len(steps) + 1) - 1, step)
        changed = action["target"]
    elif kind == "remove-step":
        steps.pop(_index(steps, action["target"]))
    source = (document or {}).get("source") or "diff"
    try:
        stored = qa_steps.validate({"source": source if source in qa_steps.SOURCES else "diff", "steps": steps})
    except qa_steps.QaError as error:
        raise StepError(qa_hub.sentence(str(error))) from None
    found = next((step for step in stored["steps"] if step["id"] == changed), None) if changed else None
    return stored, found


def _number(document, step_id):
    for number, step in enumerate((document or {}).get("steps") or [], 1):
        if step["id"] == step_id:
            return number
    return None


def describe(action, before, after, step):
    """The card's words for a step action Orc applied."""
    kind = action["kind"]
    if kind == "remove-step":
        gone = next((entry for entry in before["steps"] if entry["id"] == action["target"]), None)
        return "%s. %s" % (_number(before, action["target"]), _plain(gone["title"] if gone else action["target"]))
    return "%s. %s" % (_number(after, step["id"]), _plain(step["title"]))


def apply_step_action(run_dir, run_id, meta, action, *, writing=False):
    """Applies one step action to the run's QA steps and fills in the card:
    ``state`` done or failed, the words, and what Undo puts back."""
    if writing:
        action.update(state="failed", error="The steps are still being written. Ask again when they are done.")
        return action
    path = os.path.join(run_dir, qa_steps.STEPS_FILE)
    with qa_hub.run_lock(run_id):
        before = qa_steps.steps_for(run_dir, meta)
        try:
            after, step = changed_steps(before, action)
        except StepError as error:
            action.update(state="failed", error=str(error))
            return action
        had_file = os.path.isfile(path)
        qa_steps.write_json(path, after)
    action.update(state="done", what=describe(action, before or {"steps": []}, after, step),
                  undo={"steps": before if had_file else None, "after": document_hash(after)})
    if step:
        action["stepId"] = step["id"]
    return action


def undo_step_action(run_dir, run_id, meta, action):
    """Puts the steps back as they were before ``action``, when nothing has
    changed them since."""
    if action.get("kind") not in STEP_KINDS or action.get("state") != "done" or not isinstance(action.get("undo"), dict):
        raise StepError("There is nothing to undo here.")
    path = os.path.join(run_dir, qa_steps.STEPS_FILE)
    with qa_hub.run_lock(run_id):
        if document_hash(qa_steps.steps_for(run_dir, meta)) != action["undo"]["after"]:
            raise StepError("The steps have changed since. Undo the later change first.")
        before = action["undo"]["steps"]
        if before is None:
            # The run had no steps file: its steps came from its pull request.
            with contextlib.suppress(FileNotFoundError):
                os.unlink(path)
        else:
            qa_steps.write_json(path, before)
    action["state"] = "undone"
    action.pop("undo", None)
    return action


# ---------- Setup commands ----------

def masked(text, secret_value):
    return text.replace(secret_value, MASK) if secret_value else text


def secret_value(output):
    """The value a setup's last line printed, for Secrets."""
    lines = [line.strip() for line in output.replace("\r", "").split("\n") if line.strip()]
    return lines[-1] if lines else None


def run_setup(command, cwd, env, *, timeout=SETUP_SECONDS, popen=subprocess.Popen, prepare=qa_sandbox.prepare_run):
    """Runs one setup command in the QA sandbox and waits for it:
    ``{"exitCode", "output"}``. Raises qa_sandbox.SandboxError when the
    sandbox cannot start."""
    if not cwd or not os.path.isdir(cwd):
        raise qa_sandbox.SandboxError("This change's checkout is not on this computer.")
    argv, sandbox_env, cleanup = prepare(command, cwd, urls=env, extra=env)
    chunks, size = [], 0
    try:
        process = popen(argv, cwd=cwd, env=sandbox_env, stdin=subprocess.DEVNULL,
                        stdout=subprocess.PIPE, stderr=subprocess.STDOUT, start_new_session=True)
        timer = threading.Timer(timeout, _kill, (process,))
        timer.daemon = True
        timer.start()
        try:
            for chunk in iter(lambda: process.stdout.read(4096), b""):
                if size < OUTPUT_MAX:
                    chunks.append(chunk[:OUTPUT_MAX - size])
                    size += len(chunks[-1])
            code = process.wait()
        finally:
            timer.cancel()
            process.stdout.close()
    finally:
        qa_sandbox.cleanup_paths(cleanup)
    return {"exitCode": code, "output": b"".join(chunks).decode("utf-8", "replace")}


def _kill(process):
    with contextlib.suppress(ProcessLookupError, PermissionError, OSError):
        os.killpg(process.pid, 15)
    time.sleep(2)
    with contextlib.suppress(ProcessLookupError, PermissionError, OSError):
        os.killpg(process.pid, 9)


def tail(text, limit=OUTPUT_TAIL):
    text = qa_hub.clean_output(text.encode()) if isinstance(text, str) else ""
    return text if len(text) <= limit else "…" + text[-limit:]
