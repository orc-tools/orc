"""Steps a run leaves for the user to do by hand.

A run's agent records each one with ``bin/orc-manual-step add``: a deploy, a
migration, a database to start. The run's Chat lists them with the exact
command to paste, and orc-ui refuses to settle the run until every step is
ticked, skipped or closed. Skip keeps the step visible and Close hides it.
Both record that the user skipped the step. They are kept in the run's ``manual-steps.json``.

A done run's PR body ``Follow-up:`` items join the list once, as steps of kind
``follow-up``: Chat offers each as a run to start. Starting that run ticks the
step, and closing one drops it. Each run started from a follow-up
is noted on its step, so Chat links to that run instead of offering another.
Fix here sends one to the run's own agent instead, which ticks it too.

A step that asks for a key names the secret it waits for, and one that asks for
a sign-in names the connection (sign_ins.py). Each ticks itself once Orc has
what it waits for.
"""
from __future__ import annotations

import copy
import os
import re
import secrets
from datetime import datetime, timezone

import next_runs
import sign_ins
import stat_cache
from keychain_secrets import _locked, _write_json, validate_name
from run_relationships import valid_run_id

STEPS_FILE = "manual-steps.json"
LOCK_FILE = ".manual-steps.lock"
TITLE_MAX = 200
COMMAND_MAX = 2000
DETAIL_MAX = 600
STEPS_MAX = 20
FOLLOW_UP_PREFIX = "Follow-up: "
RUNS_PER_STEP = 10
# What ticked a follow-up the user sent to the run's own agent.
FIX_HERE = "fix-here"
STATES = ("open", "done", "skipped")
# A step in neither of these states, such as one saved with no state, still
# holds the run.
CLOSED = ("done", "skipped")
# A step written without `secret` still says which key it wants when its title
# saves one name in Orc's own Secrets. Another app's secrets are not Orc's.
SAVES_IN_ORC = re.compile(r"(?:save|add|set|store|put|enter)\b.*\borc['\u2019]s (?:settings\W+)?secrets\b", re.I)
# A key that is there already is the one such a step wants gone.
REPLACES = re.compile(r"\b(?:new|replac\w*|rotat\w*|renew\w*|updat\w*|expir\w*)\b", re.I)
SECRET_NAME = re.compile(r"\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b")
SIMILAR_MAX = 3


class StepError(ValueError):
    pass


def _now():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _text(value, label, limit):
    if not isinstance(value, str):
        raise StepError("%s must be text." % label)
    value = value.strip()
    if len(value) > limit:
        raise StepError("Keep the %s under %d characters." % (label.lower(), limit))
    return value


def _load(run_dir):
    try:
        data = stat_cache.read_json(os.path.join(run_dir, STEPS_FILE))
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def _items(data):
    return [item for item in data.get("items") or [] if isinstance(item, dict)
            and isinstance(item.get("id"), str) and isinstance(item.get("title"), str)]


def _for_edit(run_dir):
    """Read fresh under the lock. Keep the imported follow-ups even when a step is removed."""
    data = _load(run_dir)

    def save(items):
        data["items"] = items
        _write_json(os.path.join(run_dir, STEPS_FILE), data)

    return _items(data), save


_STEPS = stat_cache.FileCache(stat_cache.read_json, limit=128)


def _shared_steps(run_dir):
    data = _STEPS.get(os.path.join(run_dir, STEPS_FILE))
    return _items(data) if isinstance(data, dict) else []


def steps(run_dir):
    return copy.deepcopy(_shared_steps(run_dir))


def is_open(item):
    return item.get("state") not in CLOSED


def open_count(run_dir):
    return sum(is_open(item) for item in _shared_steps(run_dir))


def _linkable(item):
    return item.get("kind") == "follow-up" and not item.get("autoLinkDisabled")


def open_summary(run_dir):
    """Open IDs and whether to look for related runs, from one file read."""
    items = [item for item in _shared_steps(run_dir) if is_open(item)]
    return [item["id"] for item in items], any(_linkable(item) for item in items)


def has_open_follow_up(run_dir):
    """True when the run has any open follow-up eligible for auto-linking."""
    return any(_linkable(item) and is_open(item) for item in _shared_steps(run_dir))


def wanted_secret(step):
    """The name of the secret a step asks the user to save, or None."""
    if step.get("kind") == "follow-up":
        return None
    if isinstance(step.get("secret"), str) and step["secret"]:
        return step["secret"]
    if step.get("command") or not SAVES_IN_ORC.match(step["title"]) or REPLACES.search(step["title"]):
        return None
    names = set(SECRET_NAME.findall(step["title"]))
    return names.pop() if len(names) == 1 else None


def waits_for_sign_in(step):
    """Whether Orc may tick this step for a sign-in, told from its words alone."""
    return is_open(step) and not step.get("connectionTickDisabled") and sign_ins.may_ask(step)


def _tick_found(run_dir, kind, find):
    """Tick each open step for which `find(step)` gives what its tick records,
    except one the user unticked. `kind` is what Orc has now: a "secret" or a
    "connection". Returns whether any was ticked."""
    def waiting():
        return [item for item in items if is_open(item) and not item.get(kind + "TickDisabled")]

    # Asked before the lock is taken: a credential store or a service can be slow to answer.
    items = steps(run_dir)
    found = {item["id"]: record for item in waiting() if (record := find(item))}
    if not found:
        return False
    with _locked(run_dir, LOCK_FILE):
        items, save = _for_edit(run_dir)
        ticked = [item for item in waiting() if item["id"] in found]
        for item in ticked:
            item.update(state="done", doneAt=_now(), doneBy=kind, **found[item["id"]])
        if ticked:
            save(items)
    return bool(ticked)


def tick_saved_secrets(run_dir, is_saved):
    """Tick each open step whose secret `is_saved(name)` finds."""
    return _tick_found(run_dir, "secret", lambda item: (name := wanted_secret(item)) and is_saved(name) and {"secret": name})


def tick_signed_in(run_dir, signed_in_to):
    """Tick each open step for which `signed_in_to(step)` names the sign-in it
    waited for."""
    return _tick_found(run_dir, "connection", lambda item: (name := signed_in_to(item)) and {"connectionName": name})


def similar_secrets(name, saved_names):
    """Saved names that end in the whole of `name`, such as TEAM_API_KEY for API_KEY."""
    return [saved for saved in saved_names if saved.endswith("_" + name)][:SIMILAR_MAX]


def add(run_dir, title, command="", detail="", follow_up=False, secret="", connection=""):
    """Record one step. A follow-up step is a run for the user to start, such
    as a review comment the user moved out of its PR: Chat offers it as a run
    rather than a command. `secret` or `connection` names what the step waits
    for, so Orc can tick it."""
    title = _text(title, "Title", TITLE_MAX)
    command = _text(command, "Command", COMMAND_MAX)
    detail = _text(detail, "Detail", DETAIL_MAX)
    if not title or "\n" in title:
        raise StepError("Give the step a one-line title that says what to do.")
    if follow_up and command:
        raise StepError("A follow-up run takes no command.")
    if follow_up and (secret or connection):
        raise StepError("A follow-up run waits for no secret or sign-in.")
    if secret and connection:
        raise StepError("A step waits for a secret or a sign-in, not both.")
    if secret:
        validate_name(secret)
    kind, name = ("connection", sign_ins.clean(connection)) if connection else ("secret", secret)
    with _locked(run_dir, LOCK_FILE):
        items, save = _for_edit(run_dir)
        for item in items:
            if (item["title"] != title or item.get("command", "") != command
                    or not (is_open(item) or item.get("doneBy") in ("secret", "connection"))):
                continue
            wanted = item.get("connection") or wanted_secret(item)
            if name and not wanted:
                item[kind] = wanted = name
                save(items)
            if not name or wanted == name:
                return item
        if len(items) >= STEPS_MAX:
            raise StepError("A run holds at most %d steps. Remove one that no longer applies." % STEPS_MAX)
        item = {"id": secrets.token_hex(4), "title": title, "command": command,
                "detail": detail, "state": "open", "addedAt": _now()}
        if follow_up:
            item.update(kind="follow-up", task=title)
        if name:
            item[kind] = name
        save(items + [item])
        return item


def _find(items, step_id):
    item = next((entry for entry in items if entry["id"] == step_id), None)
    if item is None:
        raise StepError("That step is no longer on this run.")
    return item


def set_state(run_dir, step_id, state, by="user", disable_auto_link=False, disable_tick="", keep_visible=False):
    """Mark a step open, done or skipped. A skipped step no longer holds
    the run. Only an explicit Skip keeps it on the card.
    `disable_tick` keeps a step the user unticked open, though Orc has the
    "secret" or the "connection" it waits for."""
    if state not in STATES:
        raise StepError("A step is open, done or skipped.")
    with _locked(run_dir, LOCK_FILE):
        items, save = _for_edit(run_dir)
        item = _find(items, step_id)
        for key in ("doneAt", "doneBy", "run", "skippedAt", "keepVisible", "connectionName"):
            item.pop(key, None)
        item["state"] = state
        if state == "done":
            item.update(doneAt=_now(), doneBy=by)
            item.pop("secretTickDisabled", None)
            item.pop("connectionTickDisabled", None)
        elif state == "skipped":
            item["skippedAt"] = _now()
            if keep_visible:
                item["keepVisible"] = True
        else:
            if disable_auto_link:
                item["autoLinkDisabled"] = True
            if disable_tick:
                item[disable_tick + "TickDisabled"] = True
        save(items)
        return item


def set_done(run_dir, step_id, done, by="user"):
    return set_state(run_dir, step_id, "done" if done else "open", by=by)


def remove(run_dir, step_id):
    with _locked(run_dir, LOCK_FILE):
        items, save = _for_edit(run_dir)
        item = _find(items, step_id)
        save([entry for entry in items if entry is not item])
        return item


def started_runs(step):
    """The run ids noted as started for a follow-up step, oldest first, with
    the run that ticked it when its prompt named the follow-up."""
    noted = [run_id for run_id in step.get("runs") or [] if isinstance(run_id, str)]
    ticked = step.get("run") if step.get("doneBy") == "run" else None
    return noted + [ticked] if isinstance(ticked, str) and ticked not in noted else noted


def note_run_started(run_dir, step_id, run_id, *, sent_to=None):
    """Note `run_id` as started for the follow-up step `step_id`. Returns the
    step, or None when the run no longer holds that follow-up."""
    with _locked(run_dir, LOCK_FILE):
        items, save = _for_edit(run_dir)
        item = next((entry for entry in items if entry["id"] == step_id
                     and entry.get("kind") == "follow-up"), None)
        if item is None:
            return None
        if sent_to:
            item["sentTo"] = sent_to
        else:
            started = [known for known in started_runs(item) if known != run_id]
            item["runs"] = (started + [run_id])[-RUNS_PER_STEP:]
        save(items)
        return item


def import_follow_ups(run_dir):
    """Add the PR body's follow-up items not yet imported as follow-up steps.
    Returns how many were added."""
    found = next_runs.suggestions(run_dir)
    if not found:
        return 0
    data = _STEPS.get(os.path.join(run_dir, STEPS_FILE))
    if isinstance(data, dict) and set(found) <= set(data.get("followUpsImported") or []):
        return 0
    with _locked(run_dir, LOCK_FILE):
        data = _load(run_dir)
        imported = [text for text in data.get("followUpsImported") or [] if isinstance(text, str)]
        items = _items(data)
        added = 0
        for text in found:
            if text in imported or len(items) >= STEPS_MAX:
                continue
            title = text if len(text) <= TITLE_MAX else text[:TITLE_MAX - 1].rsplit(" ", 1)[0] + "\u2026"
            items.append({"id": secrets.token_hex(4), "title": title, "command": "",
                          "detail": text if title != text else "", "kind": "follow-up",
                          "task": text, "state": "open", "addedAt": _now()})
            imported.append(text)
            added += 1
        data.update(items=items, followUpsImported=imported)
        _write_json(os.path.join(run_dir, STEPS_FILE), data)
        return added


def tick_started_follow_ups(runs_dir, run_id, prompt):
    """Tick the follow-ups a new run was started for. Chat's Start run drafts
    ``<run-id> Follow-up: <task>``, so a follow-up is started when the prompt
    names its run and has a line ending in its exact task after that prefix.
    Returns the ids of the runs whose steps were ticked."""
    if not isinstance(prompt, str) or FOLLOW_UP_PREFIX not in prompt:
        return []
    ticked = []
    for parent in dict.fromkeys(prompt.split()):
        if parent == run_id or not valid_run_id(parent):
            continue
        run_dir = os.path.join(runs_dir, parent)
        if not os.path.exists(os.path.join(run_dir, STEPS_FILE)):
            continue
        with _locked(run_dir, LOCK_FILE):
            items, save = _for_edit(run_dir)
            started = [item for item in items if item.get("kind") == "follow-up"
                       and is_open(item) and item.get("task")
                       and re.search(re.escape(FOLLOW_UP_PREFIX + item["task"]) + r"[ \t]*$",
                                     prompt, re.MULTILINE)]
            if not started:
                continue
            for item in started:
                item.update(state="done", doneAt=_now(), doneBy="run", run=run_id)
            save(items)
        ticked.append(parent)
    return ticked
