"""Conversations with composer agents that own their runs.

A plain external run is one call at a time: start, poll, answer. A conversation
stays open between turns and takes a message while an earlier call still works,
so its calls share one record here. ``start``, ``message`` and ``resume`` each
hold their call open while they follow a turn, and the run is at rest once the
last of them has returned.
"""
from copy import deepcopy
import fcntl
import json
import threading
import time
from datetime import datetime, timezone
from functools import partial

import external_runs
import harnesses


TURNS = ("start", "message", "resume")
SAVE_EVERY = 0.3
TEXT_LIMIT = 200_000
KINDS = ("assistant", "thinking", "tool", "notice")
CATEGORIES = ("command", "read", "edit", "search", "web", "agent", "mcp", "skill", "other")
TOOL_STATUSES = ("running", "done", "error")
TONES = ("info", "error")
_FIELDS = dict(text=TEXT_LIMIT, name=240, title=400, detail=4000, output=4000,
               category=40, status=40, tone=40, at=40, endedAt=40)

# The conversations this process has calls open on, by run folder. Entries
# change only under the run's mutation lock.
_LIVE = {}


def _now():
    return datetime.now(timezone.utc).isoformat()


def live(directory):
    return str(directory) in _LIVE


def _item(patch, old):
    """An agent's item, merged onto the one it updates. Only fields Chat draws
    are kept: the text can come from a job other people can write to."""
    from run_chat import clip  # loaded on first use, as Orc starts without it

    if not isinstance(patch, dict) or not isinstance(patch.get("id"), str) or not patch["id"]:
        raise ValueError("Each item needs an id.")
    item = dict(old or {}, id="agent:" + patch["id"])
    kind = patch.get("kind", item.get("kind"))
    if kind not in KINDS or old and kind != old["kind"]:
        raise ValueError("An item is one of: " + ", ".join(KINDS) + ", and keeps its kind.")
    item["kind"] = kind
    for field, limit in _FIELDS.items():
        if field in patch:
            if not isinstance(patch[field], str):
                raise ValueError(f"An item’s {field} is text.")
            item[field] = clip(patch[field], limit)
    item.setdefault("at", _now())
    if kind == "tool":
        if item.get("category") not in CATEGORIES:
            item["category"] = "other"
        if item.setdefault("status", "running") not in TOOL_STATUSES:
            raise ValueError("A tool’s status is one of: " + ", ".join(TOOL_STATUSES) + ".")
        item.setdefault("name", item["category"])
        item.setdefault("title", item["name"])
        if item["status"] == "running":
            item.pop("endedAt", None)
        else:
            item.setdefault("endedAt", _now())
    elif kind == "notice":
        if item.setdefault("tone", "info") not in TONES:
            raise ValueError("A notice’s tone is info or error.")
    return item


class _Conversation:
    def __init__(self, directory, record, handle, host):
        self.directory, self.record, self.handle, self.host = directory, record, handle, host
        self.lock = threading.RLock()
        self.calls = self.turns = 0
        # The last turn call to return, and whether any call reported each end.
        self.last = None
        self.rested = self.failed = self.over = False
        # A stop call is out; the turn it is for has not ended yet.
        self.stopping = self.stopped = False
        # For good: once its calls are back, a later message opens a new one.
        self.closing = False
        self.saved_at = 0
        self.timer = None

    def put(self, item):
        items = self.record["items"]
        index = next((i for i in range(len(items) - 1, -1, -1) if items[i]["id"] == item["id"]), None)
        if index is None:
            items.append(item)
        elif items[index] == item:
            return
        else:
            items[index] = item
        self.record["revision"] += 1
        self.record["changed"][item["id"]] = self.record["revision"]

    def say(self, kind, text="", **extra):
        self.put(dict(id=f"external-{len(self.record['items'])}", kind=kind, at=_now(),
                      **({"text": text} if text else {}), **extra))

    def save(self):
        if self.timer:
            self.timer.cancel()
            self.timer = None
        self.saved_at = time.monotonic()
        if not self.host["save"](self.directory / external_runs.RECORD, self.record):
            raise OSError("Could not save the conversation.")

    def _save_later(self):
        with self.lock:
            # finish() has saved everything once the conversation is over.
            if self.over or not self.timer:
                return
            self.save()
        self.host["notify"](self.directory.name)

    def confirm(self, message):
        """The agent has this message, so a restart need not warn about it."""
        if message in self.record["sending"]:
            self.record["sending"].remove(message)
            return True
        return False

    def update(self, items=(), state=None, title=None, *, _message=None):
        """What the plugin calls while a turn runs. Returns False once Orc no
        longer listens, so a late update changes nothing."""
        if state is not None:
            if not isinstance(state, dict):
                raise ValueError("The state is a JSON object.")
            state = json.loads(json.dumps(state, allow_nan=False))
        if title is not None and not isinstance(title, str):
            raise ValueError("The title is text.")
        with self.lock:
            if self.over:
                return False
            known = {item["id"]: item for item in self.record["items"]}
            rows = []
            for patch in items:
                item = _item(patch, known.get("agent:" + str(patch.get("id")) if isinstance(patch, dict) else None))
                known[item["id"]] = item
                rows.append(item)
            for item in rows:
                self.put(item)
            if state is not None:
                self.record["state"] = state
            # What a restart picks up from never waits.
            urgent = self.confirm(_message) or state is not None
            due = SAVE_EVERY - (time.monotonic() - self.saved_at)
            if urgent or due <= 0:
                self.save()
            else:
                if not self.timer:
                    self.timer = threading.Timer(due, self._save_later)
                    self.timer.daemon = True
                    self.timer.start()
                due = None
        if due is not None:
            self.host["notify"](self.directory.name)
        if title and title.strip() and title.strip()[:120] != self.record["title"]:
            run_id = self.directory.name
            with self.host["mutation_lock"](run_id), self.lock:
                meta = self.host["read_meta"](run_id)
                if meta.get("status") == "running" and self.rename(meta, title):
                    self.save()
                    self.host["write_meta"](run_id, meta)
        return True

    def rename(self, meta, title):
        """Take the agent's title, unless the user has named the run since its last one."""
        title = title.strip()[:120]
        if not title or title == meta.get("title") or meta.get("title") != self.record["title"]:
            return False
        meta["title"] = self.record["title"] = title
        return True

    def rest(self):
        """The turn is over: nothing in it still runs."""
        stopped = self.stopped or self.closing
        for item in list(self.record["items"]):
            if item["kind"] == "tool" and item["status"] == "running":
                self.put(dict(item, status="error" if stopped or self.failed else "done", endedAt=_now()))
        if stopped:
            self.say("interrupt", "Interrupted")
        self.say("turn-end")

    def rest_as(self, meta, status):
        """What the run shows once its turn is over."""
        meta["externalRun"] = dict(meta["externalRun"], status=status)
        # A cancelled run keeps that status while its agent winds down.
        if status == "failed" and meta.get("status") == "running":
            meta.update(phase="done", status="failed")

    def finish(self, operation, result, message=None):
        run_id = self.directory.name
        with self.host["mutation_lock"](run_id), self.lock:
            try:
                self.calls -= 1
                self.turns -= operation in TURNS
                self.confirm(message)
                if operation == "stop":
                    self.stopping = False
                    self.stopped &= not result.get("message")
                elif operation in TURNS:
                    self.last = result.get("status", "crashed")
                    self.failed |= self.last == "failed"
                    self.rested |= self.last == "idle"
                    if self.last == "idle" and self.turns:
                        # The turn it was for is over; the others run on.
                        self.stopped = False
                if "state" in result:
                    self.record["state"] = result["state"]
                if text := external_runs.message_of(result):
                    newest = self.record["items"][-1]
                    if newest["kind"] != "assistant" or newest.get("text") != text:
                        self.say("assistant", text)
                meta = self.host["read_meta"](run_id)
                external = meta.get("externalRun") or {}
                # A call that returned "working" leaves its turn to another
                # call. With none left, the watcher resumes the conversation.
                over = external.get("status") == "working" and not self.turns and (
                    self.failed or self.closing or self.last != "working")
                # A lost connection need not end a conversation the agent can
                # pick up again. With no saved state there is none to pick up.
                if self.last == "crashed" and not self.rested and not self.record["state"]:
                    self.failed |= over
                if over:
                    self.rest()
                changed = self.rename(meta, result.get("title", ""))
                if over:
                    changed = True
                    # On record first, so a restart in between has no turn to resume.
                    self.record["rest"] = "failed" if self.failed else "idle"
                    self.rest_as(meta, self.record["rest"])
                self.save()
                if changed and not self.host["write_meta"](run_id, meta):
                    raise OSError("Could not save the agent’s update.")
            finally:
                if not self.calls:
                    self.over = True
                    if self.timer:
                        self.timer.cancel()
                    _LIVE.pop(str(self.directory), None)
                    self.handle.close()
        self.host["notify"](run_id)

    def call(self, runner, operation, request, label, message=None):
        result = {}
        try:
            returned = runner(operation, request)
            if operation == "close":
                with self.lock:
                    self.record.pop("open", None)
            if operation in TURNS:
                result = external_runs.checked(returned, ("working", "idle", "failed"))
        except Exception as error:
            text = str(error) if isinstance(error, ValueError) else {
                "start": f"{label} stopped before it could answer.",
                "message": f"{label} stopped before it could answer. Send a message to try again.",
                "resume": f"Orc couldn’t pick this chat up again. Send {label} a message to try again.",
                "stop": f"Orc couldn’t stop {label}. Try again.",
            }.get(operation)
            result = dict(message=text) if text else {}
        finally:
            self.finish(operation, result, message)


def _open(directory, record, host):
    """Take the conversation for this process, or None while another has it."""
    handle = (directory / ".external-run.lock").open("a")
    try:
        fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        handle.close()
        return None
    return _Conversation(directory, record, handle, host)


def dispatch(directory, operation, *, text=None, **host):
    """Record the operation and hand it to the plugin on its own thread. The
    caller holds the run's mutation lock. False when the run cannot take it."""
    run_id, key = directory.name, str(directory)
    meta = host["read_meta"](run_id)
    external = meta.get("externalRun") or {}
    status, current = external.get("status"), _LIVE.get(key)
    path = directory / external_runs.RECORD
    working = status == "working"
    ready = {
        "start": working and not current and not path.exists(),
        "message": status in ("working", "idle"),
        "resume": working and not current,
        "stop": working and bool(current and current.turns) and not current.stopping,
        "close": status in ("working", "idle", "failed"),
    }[operation]
    if (not ready or meta.get("route") != external_runs.ROUTE
            or operation != "close" and meta.get("status") != "running"):
        return False
    agent = meta["harness"]
    label = harnesses.label(agent)
    if current and current.closing:
        if operation == "message":
            raise ValueError(f"{label} is still closing this chat. Try again in a moment.")
        return False
    runner = harnesses.external_runner(agent)
    if not runner and operation != "close":
        if operation == "resume":
            return False
        raise ValueError(harnesses.refusal(agent) or "Agent unavailable.")
    if operation == "message":
        external_runs.check_text(harnesses.manifest(agent), text)
    prompt = (directory / "inputs" / "start-prompt.txt").read_text().strip()
    if not current:
        if operation == "start":
            record = dict(items=[], state={}, revision=0, changed={}, sending=[], title=meta.get("title"))
        else:
            try:
                record = external_runs.read(directory)
            except FileNotFoundError:
                return False
        current = _open(directory, record, host)
        if not current:
            if operation == "message":
                raise ValueError("Another copy of Orc has this chat open. Try again in a moment.")
            return False
        if operation == "resume" and record.get("rest"):
            try:
                current.rest_as(meta, record["rest"])
                return bool(host["write_meta"](run_id, meta))
            finally:
                current.handle.close()
        if record["sending"]:
            current.say("assistant", external_runs.unconfirmed(label, "your last message"))
            record["sending"].clear()
    message = None
    with current.lock:
        if operation == "resume" and not current.record["state"]:
            current.say("assistant", external_runs.unconfirmed(label, "the start"))
            current.failed = True
        elif operation == "start":
            current.say("user", prompt)
        elif operation == "message":
            steer = working and current.turns > 0
            current.say("user", text, **({"steer": True} if steer else {}))
            message = current.record["items"][-1]["id"]
            current.record["sending"].append(message)
        elif operation == "stop":
            current.stopping = current.stopped = True
        elif operation == "close":
            current.closing = True
        request = dict(runId=run_id, runDir=key, project=meta["mainRepoPath"], prompt=prompt,
                       action=external["action"], cloud=external["cloud"], model=meta["launchModel"],
                       conversation=True, state=deepcopy(current.record["state"]), update=partial(current.update, _message=message))
        if operation == "message":
            request["message"] = text
        # Joined before anything is saved, so finish() can always undo it.
        _LIVE[key] = current
        current.calls += 1
        current.turns += operation in TURNS
        if operation in ("start", "message"):
            # The agent holds this chat from here until it is told to close.
            current.record["open"] = True
        try:
            if operation == "message" and not working:
                # Until the record has the message, the turn before it still rests.
                meta["externalRun"] = dict(external, status="working")
                if not host["write_meta"](run_id, meta):
                    raise OSError("Could not save the message.")
            if operation in TURNS:
                current.record.pop("rest", None)
            current.save()
        except OSError:
            current.finish(operation, {}, message)
            raise
    if current.failed and operation == "resume" or not runner:
        current.finish(operation, {})
        return operation == "close"
    host["notify"](run_id)
    threading.Thread(target=current.call, args=(runner, operation, request, label, message),
                     name=f"external-{operation}-{run_id}", daemon=True).start()
    return True
