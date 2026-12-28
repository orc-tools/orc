"""The QA window's server side: one payload for the window, and the actions
its buttons take on a run's QA steps (ui/qa_steps.py).

A command step runs on this computer, in the run's checkout, only when the
person presses Run: its text came from a pull request, which is someone
else's. An MCP step sends one call to the project's main app and to the
run's, and keeps both answers with the differences between them."""
import base64
import json
import os
import re
import secrets
import shutil
import signal
import subprocess
import tempfile
import threading
import time
from contextlib import ExitStack, suppress
from datetime import datetime, timezone

import qa_sandbox
import qa_steps
import run_terminal
from keyed_locks import KeyedLocks

OUTPUT_DIR = "qa/output"
SHOTS_DIR = "qa/shots"
# Outside the step id alphabet, so editing the checklist can't replace findings.
FINDINGS = {"id": "@session", "title": "Session notes"}
TAIL_BYTES = 16 * 1024
MAX_SHOT_BYTES = 8 * 1024 * 1024
MAX_SHOTS_PER_STEP = 6
# Notes pinned to elements of the tested page, per step, and how long what
# names the element may be.
MAX_ELEMENT_NOTES = 12
MAX_SELECTOR = 500
MAX_LABEL = 200
ELEMENT_NOTE_ID = re.compile(r"en-[0-9a-f]{8}")
MAX_BODY_BYTES = 256 * 1024
STOP_GRACE_SECONDS = 5
OUTPUT_DRAIN_SECONDS = 2
# A failed step goes to your review of a colleague's pull request, or to your
# own run's agent, never both: which one is the server's call (the run's kind),
# so a colleague's step text never reaches an agent that edits code.
TARGETS = ("review", "agent")
# How Orc's own test of a step ended (ui/qa_tester.py). `left` is a step it
# could not settle, so it is still the person's to do.
ORC_STATES = ("passed", "failed", "left")
FAILURE_TAIL_LINES = 12
FAILURE_TAIL_CHARS = 2000
MAX_PAGE = 2000
ANSI = re.compile(r"\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[@-Z\\-_]")
IMAGE_TYPES = {"image/png": (b"\x89PNG\r\n\x1a\n", "png"), "image/jpeg": (b"\xff\xd8\xff", "jpg")}

# One lock per run: a verdict, a finishing command and a comparison all rewrite
# the same results file.
run_lock = KeyedLocks(threading.RLock)
# The command each step is running now, by (run id, step id). A command is its
# own process group and outlives a server restart, which forgets this table:
# such a command is found again by the pid and start time its result recorded
# (`orphan_alive`), so it still reads as running and Stop still ends it.
_running = {}
_running_guard = threading.Lock()


class ActionError(Exception):
    """A QA action that cannot be taken, as (HTTP status, message)."""

    def __init__(self, status, message):
        super().__init__(message)
        self.status, self.message = status, message


def sentence(text):
    """A lower-case reason from elsewhere as a sentence the window shows."""
    text = str(text).strip()
    return text[:1].upper() + text[1:] + ("" if text.endswith((".", "!", "?")) else ".")


def now_iso():
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def clean_output(data):
    """Command output as the window shows it: colour codes gone, carriage
    returns (progress bars) folded to the line they end on."""
    text = ANSI.sub("", data.decode("utf-8", "replace")).replace("\r\n", "\n")
    return "\n".join(line.rsplit("\r", 1)[-1] for line in text.split("\n"))


def output_tail(run_dir, step_id):
    try:
        with open(os.path.join(run_dir, OUTPUT_DIR, step_id + ".log"), "rb") as handle:
            handle.seek(0, os.SEEK_END)
            size = handle.tell()
            handle.seek(max(0, size - TAIL_BYTES))
            data = handle.read()
    except OSError:
        return ""
    text = clean_output(data)
    if size > TAIL_BYTES:
        # The first line is cut wherever the window began.
        text = text.split("\n", 1)[-1]
    return text.rstrip("\n")


def step_named(document, step_id, kind=None, seen=None):
    """The step an action names. `seen` is the hash of the step as the window
    showed it: a step rewritten since then is refused, so Run never starts a
    command the person has not read."""
    for step in (document or {}).get("steps", []):
        if step["id"] == step_id:
            if kind and step["kind"] != kind:
                raise ActionError(400, "Step %s is not a %s step." % (step_id, kind))
            if seen is not None and seen != qa_steps.step_hash(step):
                raise ActionError(409, "This step changed since you opened it. Read it again.")
            return step
    raise ActionError(404, "That step is no longer in this run's QA steps.")


def _change(run_dir, run_id, document, step_id, change, kind=None, seen=None):
    """Applies `change(entry)` to one step's result and saves it."""
    step = step_named(document, step_id, kind, seen)
    with run_lock(run_id):
        results = qa_steps.read_results(run_dir)
        change(qa_steps.entry_for(results, step))
        qa_steps.write_results(run_dir, results)
    return step


def set_verdict(run_dir, run_id, document, step_id, verdict, seen=None, page=None):
    """Records pass, fail or nothing. A failure keeps `page`, the app page the
    window was on when you pressed Fail, as a path in the app; any other
    verdict forgets it and where the failure was sent, so failing the step
    again offers it again."""
    if verdict is not None and verdict not in qa_steps.VERDICTS:
        raise ActionError(400, "A verdict is pass, fail or nothing.")

    def change(entry):
        entry["verdict"] = verdict
        entry["checkedAt"] = now_iso() if verdict else None
        if verdict != "fail":
            entry.pop("sent", None)
            entry.pop("page", None)
        elif _page_path(page):
            entry["page"] = page
    _change(run_dir, run_id, document, step_id, change, seen=seen)


def stored_result(run_dir, step):
    return qa_steps.result_for(qa_steps.read_results(run_dir), step)


def set_orc(run_dir, run_id, document, step_id, state, note, head, seen, page=None, image=None):
    """Keeps what Orc's own test of a step found, beside the person's result
    and never as their verdict. It counts only for these words of the step at
    this commit (`orc_result`). `image` is the page as a JPEG."""
    step = step_named(document, step_id, seen=seen)
    with run_lock(run_id):
        results = qa_steps.read_results(run_dir)
        entry = qa_steps.entry_for(results, step)
        _drop_orc(run_dir, entry)
        entry["orc"] = {"state": state, "note": note, "hash": qa_steps.step_hash(step), "head": head, "at": now_iso(),
                        "page": page if _page_path(page) else None,
                        "shot": _save_picture(run_dir, entry, step_id + "-orc", image, "jpg") if image else None}
        qa_steps.write_results(run_dir, results)


def clear_orc(run_dir, run_id, steps):
    """Forgets what Orc found on these steps, before it tests them again."""
    with run_lock(run_id):
        results = qa_steps.read_results(run_dir)
        for step in steps:
            _drop_orc(run_dir, results["steps"].get(step["id"]) or {})
        qa_steps.write_results(run_dir, results)


def _drop_orc(run_dir, entry):
    old = entry.pop("orc", None)
    if entry.get("verdict") != "fail":
        # It was Orc's failure that went, and that failure is gone.
        entry.pop("sent", None)
    shot = old.get("shot") if isinstance(old, dict) else None
    if isinstance(shot, str) and qa_steps.SHOT_PATH.fullmatch(shot) and "-orc-" in shot:
        with suppress(OSError):
            os.unlink(os.path.join(run_dir, shot))


def orc_result(stored, step, head):
    """What Orc found on `step`, or None once the step or the code has
    changed. A result carried over from a seeded step is the person's alone."""
    orc = stored.get("orc")
    if not isinstance(orc, dict) or orc.get("state") not in ORC_STATES or not isinstance(orc.get("note"), str) \
            or orc.get("hash") != qa_steps.step_hash(step) or not orc.get("head") or orc["head"] != head():
        return None
    return orc


def _with_orc_failure(stored, step, head):
    """The result a failure is sent as. One only Orc found has its words, its
    picture and its page; the person's own come first where they gave any."""
    orc = orc_result(stored, step, head) if stored.get("verdict") in (None, "fail") else None
    if not orc or orc["state"] != "failed":
        return stored
    return {**stored, "verdict": "fail", "note": stored.get("note") or orc["note"],
            "page": stored.get("page") or orc.get("page"),
            "shots": stored.get("shots") or ([orc["shot"]] if orc.get("shot") else [])}


def set_note(run_dir, run_id, document, step_id, note, seen=None):
    if not isinstance(note, str) or len(note) > qa_steps.MAX_NOTE:
        raise ActionError(400, "A note is text of at most %d characters." % qa_steps.MAX_NOTE)
    note = note.strip()
    _change(run_dir, run_id, document, step_id, lambda entry: entry.update(note=note or None), seen=seen)


def _decode_image(image, what="screenshot"):
    """A data URL the window sent as (bytes, extension), only ever a PNG or
    JPEG whose bytes say so. `what` names the picture in the refusal."""
    match = re.fullmatch(r"data:(image/(?:png|jpeg));base64,([A-Za-z0-9+/=\s]+)", image) \
        if isinstance(image, str) else None
    if not match:
        raise ActionError(400, "A %s is a PNG or JPEG image." % what)
    magic, extension = IMAGE_TYPES[match[1]]
    try:
        data = base64.b64decode(match[2], validate=False)
    except ValueError:
        raise ActionError(400, "The %s could not be read." % what) from None
    if not data.startswith(magic):
        raise ActionError(400, "A %s is a PNG or JPEG image." % what)
    if len(data) > MAX_SHOT_BYTES:
        raise ActionError(413, "The %s is larger than 8 MB." % what)
    return data, extension


def _save_picture(run_dir, entry, stem, data, extension):
    """Writes a picture into qa/shots as `<stem>-<n>.<ext>`, n the first number
    no file there and no picture the step names has. Returns its path in the
    run. Numbered across both image types, so a step's pictures keep their
    order."""
    folder = os.path.join(run_dir, SHOTS_DIR)
    os.makedirs(folder, exist_ok=True)
    shots = entry.get("shots")
    named = [shot for shot in shots if isinstance(shot, str)] if isinstance(shots, list) else []
    named += [note["shot"] for note in _element_notes(entry) if note["shot"]]
    taken = {name.rsplit(".", 1)[0] for name in os.listdir(folder)} | {
        os.path.basename(shot).rsplit(".", 1)[0] for shot in named}
    number = 1
    while "%s-%d" % (stem, number) in taken:
        number += 1
    name = "%s-%d.%s" % (stem, number, extension)
    with open(os.path.join(folder, name), "wb") as handle:
        handle.write(data)
    return "%s/%s" % (SHOTS_DIR, name)


def add_screenshot(run_dir, run_id, document, step_id, image, seen=None):
    """Saves a picture the window took of the app as PNG or JPEG. The name is
    ours and the bytes are checked, so the file can only ever be served as
    the image it is."""
    data, extension = _decode_image(image)
    step = step_named(document, step_id, seen=seen)
    with run_lock(run_id):
        results = qa_steps.read_results(run_dir)
        entry = qa_steps.entry_for(results, step)
        shots = entry.setdefault("shots", [])
        if len(shots) >= MAX_SHOTS_PER_STEP:
            holder = "Session notes" if step is FINDINGS else "This step"
            raise ActionError(409, "%s can hold up to %d screenshots. Remove one first." % (holder, MAX_SHOTS_PER_STEP))
        stem = "session" if step is FINDINGS else step_id
        shots.append(_save_picture(run_dir, entry, stem, data, extension))
        qa_steps.write_results(run_dir, results)


def remove_screenshot(run_dir, run_id, document, step_id, path):
    step = step_named(document, step_id)
    with run_lock(run_id):
        results = qa_steps.read_results(run_dir)
        entry = qa_steps.entry_for(results, step)
        shots = entry.get("shots") or []
        # results.json sits in a folder the run's agent can write, so a path
        # is only ever one this module could have made.
        if path not in shots or not isinstance(path, str) or not qa_steps.SHOT_PATH.fullmatch(path):
            raise ActionError(404, "That screenshot is no longer on this step.")
        shots.remove(path)
        qa_steps.write_results(run_dir, results)
        try:
            os.unlink(os.path.join(run_dir, path))
        except OSError:
            pass


# ---------- notes on elements ----------

def _element_notes(stored):
    """The notes on elements a result holds, read with care: results.json
    sits in a folder the run's agent can write. Each is {id, n, note,
    selector, label, page, shot, sent}, `n` its number on the step as the
    window shows it, `shot` a path this module could have made or None, and
    `sent` where it went or None."""
    notes = stored.get("elementNotes") if isinstance(stored, dict) else None
    found = []
    for raw in notes if isinstance(notes, list) else []:
        if not (isinstance(raw, dict) and isinstance(raw.get("id"), str) and ELEMENT_NOTE_ID.fullmatch(raw["id"])
                and isinstance(raw.get("note"), str)
                and isinstance(raw.get("selector"), str)):
            continue
        label, page, shot = raw.get("label"), raw.get("page"), raw.get("shot")
        found.append({"id": raw["id"], "n": len(found) + 1, "note": raw["note"], "selector": raw["selector"],
                      "label": label if isinstance(label, str) and label else None,
                      "page": page if _page_path(page) else None,
                      "shot": shot if isinstance(shot, str) and qa_steps.SHOT_PATH.fullmatch(shot) else None,
                      "sent": _sent(raw)})
    return found


def _element_note_text(note):
    if not isinstance(note, str) or len(note) > qa_steps.MAX_NOTE:
        raise ActionError(400, "A note is text of at most %d characters." % qa_steps.MAX_NOTE)
    note = note.strip()
    if not note:
        raise ActionError(400, "Write what you noticed about this element.")
    return note


def _stored_element_note(entry, note_id):
    """The note `note_id` as stored on a step, to change or remove."""
    notes = entry.get("elementNotes")
    for raw in notes if isinstance(notes, list) else []:
        if isinstance(raw, dict) and isinstance(note_id, str) and raw.get("id") == note_id:
            return raw
    raise ActionError(404, "That note is no longer on this step.")


def add_element_note(run_dir, run_id, document, step_id, data, seen=None):
    """Pins a note to an element of the tested page: `data` holds the note,
    the element's CSS selector, its label (its text or accessible name), the
    page it is on and a picture of it, the last three optional. Returns the
    note's id."""
    data = data if isinstance(data, dict) else {}
    note = _element_note_text(data.get("note"))
    selector = data.get("selector")
    if not isinstance(selector, str) or not selector.strip() or len(selector) > MAX_SELECTOR:
        raise ActionError(400, "An element is named by a CSS selector of at most %d characters." % MAX_SELECTOR)
    label = data.get("label")
    if label is not None and (not isinstance(label, str) or len(label) > MAX_LABEL):
        raise ActionError(400, "An element's label is text of at most %d characters." % MAX_LABEL)
    page = data.get("page")
    if page is not None and page != "" and not _page_path(page):
        raise ActionError(400, "That page is not one of the app's.")
    image = data.get("image")
    picture = _decode_image(image, "picture") if image is not None and image != "" else None
    step = step_named(document, step_id, seen=seen)
    with run_lock(run_id):
        results = qa_steps.read_results(run_dir)
        entry = qa_steps.entry_for(results, step)
        if len(_element_notes(entry)) >= MAX_ELEMENT_NOTES:
            raise ActionError(409, "This step already has %d notes on elements. Remove one first." % MAX_ELEMENT_NOTES)
        if not isinstance(entry.get("elementNotes"), list):
            entry["elementNotes"] = []
        stored = {"id": "en-" + secrets.token_hex(4), "note": note, "selector": selector.strip(),
                  "label": " ".join((label or "").split()) or None, "page": page or None,
                  "shot": _save_picture(run_dir, entry, step_id + "-el", *picture) if picture else None,
                  "at": now_iso()}
        entry["elementNotes"].append(stored)
        qa_steps.write_results(run_dir, results)
    return stored["id"]


def set_element_note_text(run_dir, run_id, document, step_id, note_id, note):
    """Rewrites a note on an element that has not been sent."""
    note = _element_note_text(note)
    step = step_named(document, step_id)
    with run_lock(run_id):
        results = qa_steps.read_results(run_dir)
        stored = _stored_element_note(qa_steps.entry_for(results, step), note_id)
        if _sent(stored):
            raise ActionError(409, "That note was already sent.")
        stored["note"] = note
        qa_steps.write_results(run_dir, results)


def remove_element_note(run_dir, run_id, document, step_id, note_id):
    """Takes a note off an element, sent or not, with its picture."""
    step = step_named(document, step_id)
    with run_lock(run_id):
        results = qa_steps.read_results(run_dir)
        entry = qa_steps.entry_for(results, step)
        stored = _stored_element_note(entry, note_id)
        entry["elementNotes"].remove(stored)
        qa_steps.write_results(run_dir, results)
        shot = stored.get("shot")
        # Only a picture this module could have made for this step's notes.
        if isinstance(shot, str) and qa_steps.SHOT_PATH.fullmatch(shot) \
                and re.fullmatch(re.escape(step_id) + r"-el-\d+\.(?:png|jpg)", os.path.basename(shot)):
            try:
                os.unlink(os.path.join(run_dir, shot))
            except OSError:
                pass


def set_finished(run_dir, run_id, finished):
    with run_lock(run_id):
        results = qa_steps.read_results(run_dir)
        results["finishedAt"] = now_iso() if finished else None
        qa_steps.write_results(run_dir, results)


def verdict_counts(run_dir, document):
    """(passed, failed, total) of the run's QA steps as they stand."""
    results = qa_steps.read_results(run_dir)
    verdicts = [qa_steps.result_for(results, step).get("verdict") for step in (document or {}).get("steps", [])]
    return verdicts.count("pass"), verdicts.count("fail"), len(verdicts)


def set_tested_with(run_dir, run_id, by, finished):
    """Records on the linked run `run_id` that the QA window of `by`
    ({runId, title, passed, failed, total}) finished testing with it, and
    finishes its own QA when nothing else had. Reopening clears what that
    window recorded and nothing else: a QA the linked run finished itself
    stays finished. True when that finished or reopened the linked run's QA."""
    with run_lock(run_id):
        results = qa_steps.read_results(run_dir)
        record = results.get("testedWith") or {}
        settled = record.get("settled") is True
        if finished:
            settled = results["finishedAt"] is None or settled
            results["testedWith"] = {**by, "finishedAt": now_iso(), "settled": settled}
            if settled:
                results["finishedAt"] = results["testedWith"]["finishedAt"]
        elif record.get("runId") == by.get("runId"):
            if settled:
                results["finishedAt"] = None
            results["testedWith"] = None
        else:
            return False
        qa_steps.write_results(run_dir, results)
        return settled


# ---------- failed steps, sent on ----------

def _page_path(page):
    return isinstance(page, str) and len(page) <= MAX_PAGE and qa_steps.root_relative(page)


def _sent(stored):
    sent = stored.get("sent")
    return sent if isinstance(sent, dict) and sent.get("to") in TARGETS else None


def unsent_failures(document, results, head=lambda: None):
    """(number, step, stored result) for each failed step not sent yet:
    those the person failed, and those Orc's test did at the commit `head` reads."""
    found = []
    for number, step in enumerate((document or {}).get("steps", []), 1):
        stored = _with_orc_failure(qa_steps.result_for(results, step), step, head)
        if stored.get("verdict") == "fail" and not _sent(stored):
            found.append((number, step, stored))
    return found


def unsent_note_steps(document, results):
    """(number, step, stored result) for each step with notes on elements not
    sent yet, whatever its verdict."""
    found = []
    for number, step in enumerate((document or {}).get("steps", []), 1):
        stored = qa_steps.result_for(results, step)
        if any(not note["sent"] for note in _element_notes(stored)):
            found.append((number, step, stored))
    return found


def shot_files(run_dir, shots):
    """The screenshots a result names that this module could have made and
    that still sit in the run's qa/shots folder, as full paths. results.json
    is in a folder the run's agent can write, and these get copied and
    uploaded to GitHub, so nothing else is."""
    folder = os.path.realpath(os.path.join(run_dir, SHOTS_DIR))
    found = []
    for path in shots if isinstance(shots, list) else []:
        if not isinstance(path, str) or not qa_steps.SHOT_PATH.fullmatch(path):
            continue
        full = os.path.realpath(os.path.join(run_dir, path))
        if os.path.dirname(full) == folder and os.path.isfile(full) and full not in found:
            found.append(full)
    return found


def failure(run_dir, number, step, stored, failed=True, note_ids=None):
    """What one failed step carries: its words, your note and screenshots, the
    page it failed on, and a command's last lines of output or an MCP call's
    differences, then the notes on elements that go with it: every unsent one,
    or those `note_ids` name. A step that did not fail (`failed` False) carries
    only its words and those notes."""
    notes = [{"id": note["id"], "n": note["n"], "note": note["note"], "selector": note["selector"], "label": note["label"],
              "page": note["page"], "shot": (shot_files(run_dir, [note["shot"]]) or [None])[0]}
             for note in _element_notes(stored)
             if not note["sent"] and (note_ids is None or note["id"] in note_ids)]
    if not failed:
        return {"id": step["id"], "number": number, "kind": step["kind"], "title": step["title"],
                "expect": step.get("expect"), "command": step.get("command"),
                "tool": step["mcp"]["tool"] if step["kind"] == "mcp" else None,
                "request": "%s %s" % (step["api"]["method"], step["api"]["path"]) if step["kind"] == "api" else None,
                "note": None, "page": None, "tail": None, "differences": [], "shots": [],
                "failed": False, "elementNotes": notes}
    tail = None
    if step["kind"] == "command" and isinstance(stored.get("command"), dict):
        lines = output_tail(run_dir, step["id"]).splitlines()[-FAILURE_TAIL_LINES:]
        tail = "\n".join(lines)[-FAILURE_TAIL_CHARS:] or None
    record = stored.get("mcp") if step["kind"] == "mcp" and isinstance(stored.get("mcp"), dict) else {}
    differences = [item["label"] for item in record.get("differences") or []
                   if isinstance(item, dict) and isinstance(item.get("label"), str)][:qa_steps.MAX_DIFFERENCES + 1]
    page = stored.get("page") if _page_path(stored.get("page")) else (
        step.get("path") if step["kind"] == "page" else None)
    note = stored.get("note") if isinstance(stored.get("note"), str) else ""
    return {"id": step["id"], "number": number, "kind": step["kind"], "title": step["title"],
            "expect": step.get("expect"), "command": step.get("command"),
            "tool": step["mcp"]["tool"] if step["kind"] == "mcp" else None,
            "request": "%s %s" % (step["api"]["method"], step["api"]["path"]) if step["kind"] == "api" else None,
            "note": note.strip()[:qa_steps.MAX_NOTE] or None, "page": page, "tail": tail,
            "differences": differences, "shots": shot_files(run_dir, stored.get("shots")),
            "failed": True, "elementNotes": notes}


def item_pictures(item):
    """The pictures one sent item carries, as full paths: the step's
    screenshots, then those of the elements its notes point at."""
    return list(item["shots"]) + [note["shot"] for note in item.get("elementNotes") or [] if note.get("shot")]


def stage_shots(files, target_run_dir):
    """Copies screenshots into a run's attachments folder, the one place a
    drafted review and Chat take pictures from, each as qa-<its name>.
    Returns their paths in that run, as attachments/<name>."""
    root = os.path.realpath(target_run_dir)
    folder = os.path.join(root, "attachments")
    os.makedirs(folder, mode=0o700, exist_ok=True)
    if os.path.realpath(folder) != folder:
        raise ActionError(409, "This run's attachments folder is not one Orc can use.")
    staged = []
    for full in files:
        name = "qa-" + os.path.basename(full)
        target = os.path.join(folder, name)
        if os.path.islink(target):
            raise ActionError(409, "This run's attachments folder is not one Orc can use.")
        shutil.copyfile(full, target)
        staged.append("attachments/" + name)
    return staged


def _code(text):
    """Text as inline code that nothing in it can close."""
    text = str(text).replace("\n", " ")
    longest = max((len(run) for run in re.findall(r"`+", text)), default=0)
    fence = "`" * (longest + 1)
    pad = " " if text.startswith("`") or text.endswith("`") else ""
    return fence + pad + text + pad + fence


def _fenced(text):
    """Lines in a code block that no line of them can close."""
    longest = max((len(run) for run in re.findall(r"`+", text)), default=0)
    fence = "`" * max(3, longest + 1)
    return "%s\n%s\n%s" % (fence, text, fence)


def _evidence(item, saw_label):
    """The lines both a review comment and the agent's message carry about
    one failure, after its title."""
    lines = []
    if item["expect"]:
        lines.append("Expected: %s" % item["expect"])
    if saw_label and item["note"]:
        lines.append("%s: %s" % (saw_label, item["note"]))
    if item["page"]:
        lines.append("Page: %s" % _code(item["page"]))
    if item["kind"] == "command" and item["command"]:
        lines.append("Command: %s" % _code(item["command"]))
    if item.get("request"):
        lines.append("Request: %s" % _code(item["request"]))
    if item["differences"]:
        lines.append("Differences from main: %s" % "; ".join(item["differences"]))
    if item["tail"]:
        lines.append("Last lines of its output:\n%s" % _fenced(item["tail"]))
    return lines


def _note_lines(item):
    """One line for each note on an element an item carries."""
    lines = []
    for note in item.get("elementNotes") or []:
        where = "Note %d on %s" % (note["n"], _code(note["selector"]))
        if note.get("label"):
            where += ' ("%s")' % note["label"]
        if note.get("page"):
            where += " at %s" % _code(note["page"])
        lines.append("%s: %s" % (where, note["note"]))
    return lines


def _notes_count(count):
    return "1 note on an element" if count == 1 else "%d notes on elements" % count


def review_comment(item, images):
    """A failure as a comment in your drafted review: your note first, as if
    you typed it, then what the step expected and where it failed, then your
    notes on its elements. The step's title is the comment's header, which the
    review prints above it. A step that did not fail goes as its notes on
    elements alone, under an id of its own: a comment with a step's id would
    replace that step's failure, and a later batch of notes the earlier one."""
    notes = _note_lines(item)
    if not item.get("failed", True):
        first = item["elementNotes"][0]
        return {"id": "qa-%s-%s" % (item["id"], first["id"]), "header": item["title"],
                "finding": "Notes on step %d in your QA." % item["number"], "body": "\n".join(notes),
                "images": images}
    lines = [item["note"] or "This didn't work when I tested it.", ""] + _evidence(item, None)
    body = "\n".join(lines + ([""] + notes if notes else [])).strip()
    return {"id": "qa-" + item["id"], "header": item["title"],
            "finding": "Step %d failed in your QA." % item["number"], "body": body, "images": images}


def agent_message(items, attachments):
    """The failures and notes on elements as one Chat message to the run's
    agent. `attachments` holds each item's pictures as full paths, by step id:
    its screenshots, then the pictures of its elements (item_pictures). Chat
    shows them as pictures and the agent can open them."""
    failed = sum(1 for item in items if item.get("failed", True))
    noted = sum(len(item.get("elementNotes") or []) for item in items)
    if not noted:
        opening = "I tested this in the QA window and %s failed. Fix %s, then commit." % (
            "1 step" if failed == 1 else "%d steps" % failed, "it" if failed == 1 else "each one")
    elif failed:
        opening = "I tested this in the QA window: %s failed and I left %s. Fix each one, then commit." % (
            "1 step" if failed == 1 else "%d steps" % failed, _notes_count(noted))
    else:
        opening = ("I left %s while testing this in the QA window. Look at %s, fix what needs fixing, "
                   "then commit.") % (_notes_count(noted), "it" if noted == 1 else "each one")
    parts, pictures = [opening], []
    for item in items:
        shots = attachments.get(item["id"]) or []
        drawn = min(len(shots), sum(1 for note in item.get("elementNotes") or [] if note.get("shot")))
        screens = len(shots) - drawn
        lines = ["Step %d: %s" % (item["number"], item["title"])]
        if item.get("failed", True):
            lines += _evidence(item, "What I saw")
        lines += _note_lines(item)
        if screens:
            lines.append("Screenshots: %d, attached below." % screens if screens > 1
                         else "Screenshot: attached below.")
        if drawn:
            lines.append("Pictures of the elements: %d, attached below." % drawn if drawn > 1
                         else "Picture of the element: attached below.")
        parts.append("\n".join(lines))
        pictures += ["[Image attachment: %s]" % path for path in shots]
    return "\n\n".join(parts + (["\n".join(pictures)] if pictures else []))


def send_failures(run_dir, run_id, document, shown, to, deliver, commit=None, head=lambda: None):
    """Sends the steps the window showed, `shown` as [{id, hash, notes}], to
    `to`. An unsent failure goes whole, with every unsent note on its
    elements; any other step goes as the unsent notes on elements its `notes`
    ids name. `deliver(items)` takes them to your review or the run's agent
    and raises ActionError when it cannot; only after it returns are they
    marked sent, so what did not go is offered again. A step the window
    showed that is neither, a note that is not an unsent one on it, or a step
    whose words changed, is refused: only what you read goes. Returns how many
    steps went."""
    if to not in TARGETS:
        raise ActionError(400, "Failures go to your review or to the agent.")
    if not isinstance(shown, list) or not shown or len(shown) > qa_steps.MAX_STEPS:
        raise ActionError(400, "Name the failed steps the window showed.")
    changed = ActionError(409, "Your failed steps changed since you looked. Check them again.")
    with run_lock(run_id):
        results = qa_steps.read_results(run_dir)
        unsent = {step["id"]: (number, step, stored) for number, step, stored in unsent_failures(document, results, head)}
        noted = {step["id"]: (number, step, stored) for number, step, stored in unsent_note_steps(document, results)}
        # By step id: [found, failed, the note ids that go or None for all].
        picked = {}
        for item in shown:
            step_id = item.get("id") if isinstance(item, dict) else None
            found = unsent.get(step_id) or noted.get(step_id) if isinstance(step_id, str) else None
            if found is None or item.get("hash") != qa_steps.step_hash(found[1]):
                raise changed
            if step_id in unsent:
                picked[step_id] = [found, True, None]
                continue
            ids = item.get("notes")
            open_ids = {note["id"] for note in _element_notes(found[2]) if not note["sent"]}
            if not isinstance(ids, list) or not ids or not all(isinstance(one, str) and one in open_ids
                                                                 for one in ids):
                raise changed
            picked.setdefault(step_id, [found, False, set()])[2].update(ids)
        items = [failure(run_dir, *found, failed=failed, note_ids=ids) for found, failed, ids in picked.values()]
        went = {step_id: {note["id"] for note in _element_notes(found[2]) if not note["sent"]
                          and (ids is None or note["id"] in ids)}
                for step_id, (found, _failed, ids) in picked.items()}
        deliver(items)
        at = now_iso()
        sent = {"to": to, "at": at, **({"commit": commit} if commit else {})}
        for step_id, (found, failed, _ids) in picked.items():
            entry = qa_steps.entry_for(results, found[1])
            if failed:
                entry["sent"] = dict(sent)
            for raw in entry.get("elementNotes") or []:
                if isinstance(raw, dict) and raw.get("id") in went[step_id]:
                    raw["sent"] = {"to": to, "at": at}
        qa_steps.write_results(run_dir, results)
    return len(picked)


def retest(run_dir, run_id, document, step_id, seen=None):
    """Clears a failure you sent so the step can be checked again, keeping the
    old result beside it as `previous`."""
    def change(entry):
        if entry.get("verdict") != "fail" or not _sent(entry):
            raise ActionError(409, "Only a failure you sent can be tested again.")
        entry["previous"] = {key: entry.get(key) for key in ("verdict", "note", "checkedAt", "page", "shots", "sent")}
        entry["previous"]["elementNotes"] = entry.get("elementNotes") or []
        for key in ("verdict", "note", "checkedAt", "page", "sent"):
            entry.pop(key, None)
        entry["shots"] = []
        entry["elementNotes"] = []
    _change(run_dir, run_id, document, step_id, change, seen=seen)


def has_running_command(run_id):
    with _running_guard:
        return any(key == run_id for key, _ in _running)


def command_running(run_id, step_id):
    with _running_guard:
        return (run_id, step_id) in _running


def orphan_alive(command):
    """Whether a result's recorded command still runs although this server
    did not start it: the same pid, still leading its own process group, and
    started when the result says. The start time is what tells it from another
    process that was later given the same pid."""
    pid = command.get("pid") if isinstance(command, dict) else None
    if not isinstance(pid, int) or isinstance(pid, bool) or pid <= 1 \
            or command.get("state") not in ("running", "stopping"):
        return False
    try:
        if os.getpgid(pid) != pid:
            return False
        listed = subprocess.run(["ps", "-o", "lstart=", "-p", str(pid)], capture_output=True, text=True,
                                timeout=5, env={**os.environ, "LC_ALL": "C"}).stdout.strip()
        began = datetime.strptime(listed, "%a %b %d %H:%M:%S %Y").astimezone(timezone.utc)
        recorded = datetime.strptime(command.get("startedAt") or "", "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
    except (OSError, ValueError, subprocess.SubprocessError):
        return False
    return abs((began - recorded).total_seconds()) <= 5


def _stored_command(run_dir, step_id):
    """The command record kept for a step id, whatever words the step had
    when it started: rewriting a step must not hide a command still running."""
    stored = qa_steps.read_results(run_dir)["steps"].get(step_id)
    command = stored.get("command") if isinstance(stored, dict) else None
    return command if isinstance(command, dict) else None


def _extract_urls(env, urls=None):
    found = {}
    for source in (env, urls):
        if not isinstance(source, dict):
            continue
        for key in qa_sandbox.URL_ENV_KEYS:
            value = source.get(key)
            if isinstance(value, str) and value:
                found[key] = value
    return found


def compare_command(step, main, branch, urls):
    """Transient walkthrough evidence. Never replace a saved command or verdict."""
    if not all(path and os.path.isdir(path) for path in (main, branch)) or os.path.samefile(main, branch):
        raise ActionError(409, "Open the branch in a separate checkout to compare it with main.")

    def capture(cwd, env):
        with ExitStack() as cleanup:
            argv, sandbox_env, paths = qa_sandbox.prepare_run(step["command"], cwd, urls=env)
            cleanup.callback(qa_sandbox.cleanup_paths, paths)
            log = cleanup.enter_context(tempfile.TemporaryFile())
            process = subprocess.Popen(argv, cwd=cwd, env=sandbox_env, stdin=subprocess.DEVNULL,
                                       stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
            try:
                code = process.wait(timeout=60)
            except subprocess.TimeoutExpired:
                raise ActionError(408, "The comparison took longer than a minute on one checkout.") from None
            finally:
                with suppress(ProcessLookupError):
                    os.killpg(process.pid, signal.SIGKILL)
                process.wait()
            size = log.seek(0, os.SEEK_END)
            log.seek(max(0, size - TAIL_BYTES))
            return {"exitCode": code, "tail": clean_output(log.read(TAIL_BYTES)).rstrip("\n"),
                    "truncated": size > TAIL_BYTES}

    baseline = dict(urls)
    baseline.pop("ORC_QA_APP_URL", None)
    if baseline.get("ORC_QA_MAIN_URL"):
        baseline["ORC_QA_APP_URL"] = baseline["ORC_QA_MAIN_URL"]
    try:
        return {"main": capture(main, baseline), "branch": capture(branch, urls)}
    except (OSError, qa_sandbox.SandboxError) as error:
        raise ActionError(503, str(error)) from None


def run_command(run_dir, run_id, document, step_id, cwd, env=None, seen=None):
    """Starts a command step inside the QA sandbox in the run's checkout.
    Its output goes to a log under the run, and its exit code and duration land
    in the results when it ends."""
    step = step_named(document, step_id, "command", seen)
    if not cwd or not os.path.isdir(cwd):
        raise ActionError(409, "This run's checkout is not on this computer.")
    with run_lock(run_id), ExitStack() as rollback:
        if command_running(run_id, step_id) or orphan_alive(_stored_command(run_dir, step_id)):
            raise ActionError(409, "This command is already running.")
        try:
            argv, sandbox_env, cleanup = qa_sandbox.prepare_run(
                step["command"], cwd, urls=_extract_urls(env),
            )
        except qa_sandbox.SandboxError as error:
            raise ActionError(503, str(error)) from None
        rollback.callback(qa_sandbox.cleanup_paths, cleanup)
        folder = os.path.join(run_dir, OUTPUT_DIR)
        os.makedirs(folder, exist_ok=True)
        started, clock = now_iso(), time.monotonic()
        sandbox_meta = {"engine": qa_sandbox.ENGINE_NAME, "network": "localhost", "writes": "scratch-only"}
        log = open(os.path.join(folder, step_id + ".log"), "wb", buffering=0)
        copier = None
        try:
            # The command writes into a pipe, never the log itself: the log
            # sits under ~/.orc, which the sandbox hides, and Node aborts at
            # startup when its stdout is a file it may not look at.
            process = subprocess.Popen(argv, cwd=cwd, env=sandbox_env, stdin=subprocess.DEVNULL,
                                       stdout=subprocess.PIPE, stderr=subprocess.STDOUT, start_new_session=True)
        except OSError as error:
            process = None
            with log:
                log.write(("Could not start: %s\n" % error).encode())
            state = {"state": "failed", "exitCode": None, "startedAt": started, "durationMs": 0, "sandbox": sandbox_meta}
        else:
            rollback.callback(run_terminal.stop_process, process)
            try:
                copier = threading.Thread(target=_copy_output, name="orc-qa-command-output", daemon=True,
                                          args=(process.stdout, log))
                copier.start()
            except BaseException:
                process.stdout.close()
                log.close()
                raise
            state = {"state": "running", "exitCode": None, "startedAt": started, "durationMs": None,
                     "pid": process.pid, "sandbox": sandbox_meta}
        results = qa_steps.read_results(run_dir)
        qa_steps.entry_for(results, step)["command"] = state
        qa_steps.write_results(run_dir, results)
        if process is not None:
            # The waiter takes ownership only after the running state is on disk.
            with _running_guard:
                _running[(run_id, step_id)] = process
                try:
                    threading.Thread(target=_await_command, name="orc-qa-command", daemon=True,
                                     args=(run_dir, run_id, step_id, process, clock, cleanup, copier)).start()
                except BaseException:
                    del _running[(run_id, step_id)]
                    raise
            rollback.pop_all()


def _copy_output(pipe, log):
    """Copies a command's output into its log as it arrives, until every
    process holding the pipe has closed it. A log that stops taking writes
    still drains the pipe, so the command never blocks on a full one."""
    try:
        while True:
            chunk = os.read(pipe.fileno(), 65536)
            if not chunk:
                return
            try:
                log.write(chunk)
            except OSError:
                pass
    finally:
        pipe.close()
        log.close()


def _await_command(run_dir, run_id, step_id, process, clock, cleanup=(), copier=None):
    try:
        code = process.wait()
        if copier is not None:
            # Output the command wrote before it ended lands in the log before
            # the step reads as done. Something it left running may hold the
            # pipe open: its output keeps landing, but the step does not wait.
            copier.join(OUTPUT_DRAIN_SECONDS)
        with run_lock(run_id):
            results = qa_steps.read_results(run_dir)
            stored = results["steps"].get(step_id)
            command = stored.get("command") if isinstance(stored, dict) else None
            # A newer run of the step owns the result now.
            if not isinstance(command, dict) or command.get("pid") != process.pid:
                return
            stopped = command.get("state") == "stopping"
            command.update(state="stopped" if stopped else "done", exitCode=None if stopped else code,
                           durationMs=int((time.monotonic() - clock) * 1000))
            command.pop("pid", None)
            qa_steps.write_results(run_dir, results)
    finally:
        qa_sandbox.cleanup_paths(cleanup)
        # A stopped command's terminal state and scratch cleanup must be
        # visible before a new invocation can take its place.
        with _running_guard:
            if _running.get((run_id, step_id)) is process:
                del _running[(run_id, step_id)]


def run_in_terminal(run_dir, run_id, document, step_id, cwd, urls=None, seen=None):
    """Types a command step into its interactive sandboxed terminal."""
    step = step_named(document, step_id, "command", seen)
    if not cwd or not os.path.isdir(cwd):
        raise ActionError(409, "This run's checkout is not on this computer.")
    try:
        qa_sandbox.send_terminal_command(
            run_id, step_id, step["command"], cwd, urls=_extract_urls(None, urls),
        )
    except qa_sandbox.SandboxError as error:
        raise ActionError(503, str(error)) from None


def reset_terminal(run_id, document, step_id):
    """Closes the interactive sandboxed terminal for `step_id` and wipes its scratch dir."""
    step_named(document, step_id, "command")
    qa_sandbox.reset_terminal(run_id, step_id)


def stop_command(run_dir, run_id, document, step_id):
    """Ends a running command and everything it started. It goes by the step's
    id alone: a command keeps running, and must stay stoppable, after the
    step it came from is rewritten or the server restarts."""
    step_named(document, step_id, "command")
    with run_lock(run_id):
        with _running_guard:
            process = _running.get((run_id, step_id))
        results = qa_steps.read_results(run_dir)
        stored = results["steps"].get(step_id)
        command = stored.get("command") if isinstance(stored, dict) else None
        if process is None or process.poll() is not None:
            if not orphan_alive(command):
                raise ActionError(409, "This command is not running.")
            # No waiter will record how it ends, so this is its ending.
            pid = command.pop("pid")
            command.update(state="stopped", exitCode=None)
            qa_steps.write_results(run_dir, results)
            _signal_pid_group(pid, signal.SIGTERM)
            threading.Timer(STOP_GRACE_SECONDS, _signal_pid_group, (pid, signal.SIGKILL)).start()
            return
        if isinstance(command, dict) and command.get("pid") == process.pid:
            command["state"] = "stopping"
            qa_steps.write_results(run_dir, results)
    _signal_pid_group(process.pid, signal.SIGTERM)

    def finish():
        try:
            process.wait(STOP_GRACE_SECONDS)
        except subprocess.TimeoutExpired:
            _signal_pid_group(process.pid, signal.SIGKILL)
    threading.Thread(target=finish, name="orc-qa-command-stop", daemon=True).start()


def _signal_pid_group(pid, sig):
    try:
        os.killpg(pid, sig)
    except (ProcessLookupError, PermissionError):
        pass


def response_body(reply):
    """The part of a tool's answer worth comparing: its structured content,
    else its one text block read as JSON, else the whole result."""
    result = reply.get("result") if isinstance(reply, dict) else None
    if not isinstance(result, dict):
        return result
    if "structuredContent" in result:
        return result["structuredContent"]
    content = result.get("content")
    if isinstance(content, list) and len(content) == 1 and isinstance(content[0], dict) \
            and content[0].get("type") == "text" and isinstance(content[0].get("text"), str):
        try:
            return json.loads(content[0]["text"])
        except ValueError:
            return content[0]["text"]
    return result


def call_request(step):
    """The JSON-RPC body both servers get, as the window shows it."""
    return {"jsonrpc": "2.0", "id": 1, "method": "tools/call",
            "params": {"name": step["mcp"]["tool"], "arguments": step["mcp"]["arguments"]}}


def _call_side(act, key, server, step):
    """One side's answer as {label, url, ok, status, ms, error, body}."""
    side = {"label": server["label"], "url": server.get("url"), "ok": False, "status": None,
            "ms": None, "error": server.get("error"), "body": None}
    if side["error"]:
        return side
    started = time.monotonic()
    try:
        status, reply = act(key, {"name": server["name"], "url": server["url"],
                                  "headers": server.get("headers") or {}},
                            {"action": "call", "tool": step["mcp"]["tool"],
                             "arguments": step["mcp"]["arguments"]})
    except Exception as error:  # one side failing must still show the other
        side["error"] = "The call failed: %s" % error
        return side
    side["ms"] = round(reply.get("ms") if isinstance(reply.get("ms"), (int, float))
                       else (time.monotonic() - started) * 1000)
    if status != 200:
        side["status"] = status
        side["error"] = (("Sign in to this server in the MCP client first." if reply.get("auth") else None)
                         or reply.get("error") or "The server did not answer.")
        return side
    side["status"] = 200
    if reply.get("ok") is False:
        error = reply.get("error")
        side["error"] = (error.get("message") if isinstance(error, dict) else None) or "The tool returned an error."
        side["body"] = error
        return side
    side["ok"] = True
    side["body"] = response_body(reply)
    return side


def compare(run_dir, run_id, document, step_id, servers, act, seen=None):
    """Sends the step's call to main and to the run at once and keeps both
    answers. `servers` is {"main": ..., "pr": ...}, each {label, name, url,
    headers} or {label, error} when that side has no server to call."""
    step = step_named(document, step_id, "mcp", seen)
    sides = {}

    def call(name):
        sides[name] = _call_side(act, ("qa", run_id, name), servers[name], step)
    threads = [threading.Thread(target=call, args=(name,), name="orc-qa-compare") for name in ("main", "pr")]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    both = sides["main"]["ok"] and sides["pr"]["ok"]
    record = {"ranAt": now_iso(), "request": call_request(step),
              "differences": qa_steps.differences(sides["main"]["body"], sides["pr"]["body"]) if both else [],
              "rows": qa_steps.diff_rows(sides["main"]["body"], sides["pr"]["body"])
              if sides["main"]["body"] is not None or sides["pr"]["body"] is not None else []}
    for side in sides.values():
        # The rows carry the text; a huge body is not kept twice.
        if len(json.dumps(side["body"])) > MAX_BODY_BYTES:
            side["body"] = None
            side["truncated"] = True
    record["sides"] = sides
    _change(run_dir, run_id, document, step_id, lambda entry: entry.update(mcp=record), "mcp")


def _command_view(run_dir, run_id, step, stored):
    command = stored.get("command")
    alive = command_running(run_id, step["id"])
    if not isinstance(command, dict):
        # The step was rewritten while its old command still runs: show the
        # one that is running, so it can be stopped.
        command = _stored_command(run_dir, step["id"]) if alive else None
        if command is None:
            return None
    state = command.get("state")
    if state in ("running", "stopping"):
        state = "running" if alive or orphan_alive(command) else "stopped"
    return {"state": state, "exitCode": command.get("exitCode"), "startedAt": command.get("startedAt"),
            "durationMs": command.get("durationMs"), "tail": output_tail(run_dir, step["id"]),
            "logUrl": "/runs/%s/%s/%s.log" % (run_id, OUTPUT_DIR, step["id"]),
            **({"sandbox": command["sandbox"]} if isinstance(command.get("sandbox"), dict) else {})}


def _mcp_view(stored):
    record = stored.get("mcp")
    if not isinstance(record, dict):
        return None
    sides = {name: {key: side.get(key) for key in ("label", "url", "ok", "status", "ms", "error")}
             for name, side in (record.get("sides") or {}).items() if isinstance(side, dict)}
    return {"ranAt": record.get("ranAt"), "request": record.get("request"), "sides": sides,
            "differences": record.get("differences") or [], "rows": record.get("rows") or []}


def _shot_views(run_id, shots):
    return [{"path": path, "url": "/runs/%s/%s" % (run_id, path)}
            for path in shots if isinstance(path, str) and qa_steps.SHOT_PATH.fullmatch(path)] \
        if isinstance(shots, list) else []


def findings(run_dir, run_id):
    entry = qa_steps.result_for(qa_steps.read_results(run_dir), FINDINGS)
    return {"note": entry.get("note"), "shots": _shot_views(run_id, entry.get("shots"))}


def _element_note_views(run_id, stored):
    return [{"id": note["id"], "n": note["n"], "note": note["note"], "selector": note["selector"],
             "label": note["label"], "page": note["page"],
             "shot": (_shot_views(run_id, [note["shot"]]) or [None])[0] if note["shot"] else None,
             "sent": bool(note["sent"])} for note in _element_notes(stored)]


def _orc_view(run_id, orc):
    return orc and {"state": orc["state"], "note": orc["note"], "at": orc.get("at"),
                    "shot": (_shot_views(run_id, [orc["shot"]]) or [None])[0] if orc.get("shot") else None}


def _sent_view(stored, head):
    """Where a failure went, and for one sent to the agent whether the run has
    a new commit since, so it is worth testing again. A checkout whose head is
    unknown, then or now, never offers Retest."""
    sent = _sent(stored)
    if not sent or stored.get("verdict") != "fail":
        return None
    commit = sent.get("commit")
    retest = bool(sent["to"] == "agent" and isinstance(commit, str) and commit
                  and head and head() not in (None, commit))
    return {"to": sent["to"], "at": sent.get("at"), "retest": retest}


def _previous_view(run_id, stored):
    """The result a Retest set aside."""
    previous = stored.get("previous")
    if not isinstance(previous, dict) or previous.get("verdict") not in qa_steps.VERDICTS:
        return None
    note = previous.get("note")
    return {"verdict": previous["verdict"], "note": note if isinstance(note, str) else None,
            "checkedAt": previous.get("checkedAt") if isinstance(previous.get("checkedAt"), str) else None,
            "shots": _shot_views(run_id, previous.get("shots")),
            "elementNotes": _element_note_views(run_id, previous)}


def payload(run_dir, run_id, document, *, run, app, main, review, writing, mcp_server=None, mcp_hash=None,
            meta=None, delivery=None, saved_only=False, read_head=None):
    """Everything the QA window draws. `run`, `app`, `main` and `review` are
    built by the server, which knows the run's project and its servers. A
    page step with no page of its own opens the page in the run's `meta`
    that matches it best (qa_steps.fallback_paths). `delivery` says where
    failed steps go, {target, state, head}: `state` is "open" when they can
    go now, and `head` reads the run's commit for Retest. `read_head` reads it
    where failures do not go to the run's agent."""
    results = qa_steps.read_results(run_dir)
    shot_links = qa_steps.read_shot_links(run_dir)
    retest_head = (delivery or {}).get("head")
    read_head, cached = retest_head or read_head, []

    def head():
        if not cached:
            cached.append(read_head() if read_head else None)
        return cached[0]
    steps, checked = [], 0
    root = app.get("url") if app.get("state") == "running" else None
    fallback = qa_steps.fallback_paths((document or {}).get("steps", []), meta or {})
    for number, step in enumerate((document or {}).get("steps", []), 1):
        stored = qa_steps.result_for(results, step)
        view = {"id": step["id"], "number": number, "kind": step["kind"], "title": step["title"],
                "do": step.get("do"), "expect": step.get("expect"), "hash": qa_steps.step_hash(step)}
        # Merge only in the view: editing a step must not publish its removable links.
        view["linkedShots"] = qa_steps.linked_shots(shot_links, step, view["hash"])
        view["shots"] = step.get("shots", []) + view["linkedShots"]
        for field in ("setup", "observed", "checks"):
            if field in step:
                view[field] = step[field]
        if step.get("group") == qa_steps.EDGE:
            view.update(group=qa_steps.EDGE, why=step.get("why"))
        if step["kind"] == "page":
            path = step.get("path") or fallback.get(step["id"])
            view["path"] = path
            view["url"] = root.rstrip("/") + (path or "/") if root else None
        elif step["kind"] == "command":
            view["command"] = step["command"]
            if not saved_only:
                view["sandbox"] = qa_sandbox.step_info(run_id, step["id"])
        elif step["kind"] == "api":
            view["api"] = step["api"]
        else:
            view["mcp"] = {"server": mcp_server, "method": "tools/call", "tool": step["mcp"]["tool"],
                           "arguments": step["mcp"]["arguments"], "request": call_request(step),
                           "openHash": mcp_hash}
        verdict = stored.get("verdict") if stored.get("verdict") in qa_steps.VERDICTS else None
        checked += bool(verdict)
        view["result"] = {
            "verdict": verdict, "note": stored.get("note"), "checkedAt": stored.get("checkedAt"),
            "shots": _shot_views(run_id, stored.get("shots")),
            "elementNotes": _element_note_views(run_id, stored),
            "command": _command_view(run_dir, run_id, step, stored) if step["kind"] == "command" else None,
            "mcp": _mcp_view(stored) if step["kind"] == "mcp" else None,
            "orc": _orc_view(run_id, orc_result(stored, step, head)),
            "sent": _sent_view(_with_orc_failure(stored, step, head), head if retest_head else None), "previous": _previous_view(run_id, stored)}
        steps.append(view)
    failures = None
    if delivery and delivery.get("target") in TARGETS and steps:
        failures = {"target": delivery["target"], "state": delivery.get("state") or "none",
                    "count": len(unsent_failures(document, results, head)),
                    "notes": sum(1 for step in (document or {}).get("steps", [])
                                 for note in _element_notes(qa_steps.result_for(results, step)) if not note["sent"])}
    return {"run": run, "app": app, "main": main, "review": review,
            "source": (document or {}).get("source"), "writing": bool(writing and not steps),
            # The pull request's own QA items, which the review has not typed yet.
            "seeded": bool(steps and (document or {}).get("seeded")),
            "steps": steps, "progress": {"checked": checked, "total": len(steps)},
            "finishedAt": results["finishedAt"] if steps or results.get("testedWith") else None,
            "testedWith": _tested_with_view(results.get("testedWith")), "failures": failures}


def _tested_with_view(record):
    if not isinstance(record, dict) or not isinstance(record.get("runId"), str):
        return None
    return {key: record.get(key) for key in ("runId", "title", "passed", "failed", "total", "finishedAt")}
