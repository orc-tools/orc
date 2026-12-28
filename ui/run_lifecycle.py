"""Guard phase/status at the metadata replace, across server and CLI processes."""

import contextlib
import copy
import fcntl
import json
import os
import tempfile
from pathlib import Path

from state_transitions import RefusedTransition as RefusedTransition
from state_transitions import advance, refuse


# Each event names the destination requested by the caller. The two projections
# keep the diagram legible. validate() checks the phase/status pair together.
def moves(destinations):
    return {state: {target: target for target in targets.split()}
            for state, targets in destinations.items()}


SHIP_REVIEW = "ship-review"
SHIP_GATE_PHASES = ("ship", SHIP_REVIEW)

LAUNCH_PHASES = ("launching", "grilling")  # Older launchers wrote "grilling".
LAUNCH_DESTINATIONS = "clarification planning plan build local-review qa-hub ship done"


PHASE = moves({
    "unset": " ".join((*LAUNCH_PHASES, LAUNCH_DESTINATIONS)),
    **dict.fromkeys(LAUNCH_PHASES, LAUNCH_DESTINATIONS),
    "clarification": "planning plan build ship done",
    "planning": "plan build done",
    "plan": "clarification build verify ship present recap done",
    "build": "plan review verify mvp qa ship ship-review present recap done",
    "review": "build verify mvp qa ship present recap done",
    "verify": "build ship done",
    "qa": "build review present recap ship done",
    "mvp": "build qa review present recap ship done",
    "recap": "build present ship done",
    "present": "build recap ship done",
    "ship": "build ship-review done",
    SHIP_REVIEW: "build done",
    "qa-hub": "done",
    "local-review": "done",
    "done": "launching plan ship qa-hub local-review",
})
STATUS = moves({
    "unset": "running awaiting-gate escalated complete cancelled merged failed merging",
    "running": "awaiting-gate escalated paused merging merging-to-parent bringing-to-main complete merged cancelled failed",
    "awaiting-gate": "running escalated paused merging merging-to-parent bringing-to-main complete merged cancelled failed",
    "escalated": "running awaiting-gate paused merging complete merged cancelled failed",
    "paused": "running awaiting-gate escalated complete cancelled",
    "merging": "running awaiting-gate escalated merged",
    "merging-to-parent": "awaiting-gate escalated merged-to-parent",
    "bringing-to-main": "awaiting-gate escalated complete cancelled",
    "complete": "running awaiting-gate escalated merging merged cancelled",
    "failed": "running awaiting-gate complete cancelled",
    "cancelled": "",
    "merged": "running",
    "merged-to-parent": "",
})


# Restore undoes Cancel, and only Restore may: the run takes back the status
# it had, in the phase it was cancelled in.
RESTORE_CALLER = "restore_run_now"
RESTORED = ("running", "awaiting-gate", "escalated", "paused", "complete", "failed")


def state(meta):
    return (meta.get("phase") or "unset", meta.get("status") or "unset")


SETTLED = {"complete", "failed", "cancelled", "merged", "merged-to-parent"}
WATCH_GENERATION_FILE = ".watch-generation"


def _watch_ended(meta):
    return bool(meta.get("status") in SETTLED or meta.get("launchFailure"))


def watch_generation(run_dir):
    try:
        return (Path(run_dir) / WATCH_GENERATION_FILE).read_text(encoding="utf-8").strip()
    except (OSError, UnicodeDecodeError):
        return ""


def continuation_locked(meta, *, starting=False):
    return bool(meta and (meta.get("continuation") or meta.get("continuationImport")
                          or (meta.get("continuationStart") and not starting)))


REOPEN = {
    "launching": {"running"}, "plan": {"running", "escalated"},
    "ship": {"running", "escalated"}, "qa-hub": {"awaiting-gate"},
    # A published pull request review takes another round in the same run.
    "local-review": {"running"},
}


def validate(before, after, *, owner, caller):
    if before == after:
        return
    phase, status = before
    next_phase, next_status = after
    context = dict(machine="run", owner=owner, caller=caller)
    # Historical delivery helpers could leave a merged run at its final gate.
    if status == next_status == "merged" and next_phase == "done" and phase in ("ship", "recap", "present"):
        return
    if (status == "cancelled" and caller == RESTORE_CALLER and next_phase == phase
            and next_status in RESTORED and (next_phase == "done") == (next_status in SETTLED)):
        return
    if status in ("cancelled", "merged-to-parent"):
        refuse("run", owner, caller, before, after)
    if status == "merged":
        if after != ("launching", "running"):
            refuse("run", owner, caller, before, after)
        return
    if phase != next_phase:
        advance(PHASE, phase, next_phase, **context)
        if next_phase == "done" and next_status not in SETTLED:
            refuse("run", owner, caller, before, after)
        if phase == "done" and next_status not in REOPEN.get(next_phase, ()):
            refuse("run", owner, caller, before, after)
        if next_phase != "done" and next_status in SETTLED:
            refuse("run", owner, caller, before, after)
    if status != next_status:
        advance(STATUS, status, next_status, **context)
    if next_status in ("merged", "merged-to-parent", "failed") and next_phase != "done":
        refuse("run", owner, caller, before, after)


class Snapshot(dict):
    """Remember the observed document so unrelated concurrent edits survive."""
    def __init__(self, value):
        super().__init__(value)
        self.original = copy.deepcopy(dict(value))


def write_meta(path, meta, *, caller, expected=None, receipt_field=None, agent_title=None):
    """Commit changes under the per-run lock. expected is the original document
    when a helper replaces the entire metadata shape (e.g. question publication).
    """
    path = Path(path)
    with locked_run(path.parent):
        write_locked(path, meta, caller=caller, expected=expected, receipt_field=receipt_field,
                     agent_title=agent_title)


@contextlib.contextmanager
def locked_run(directory):
    """Lock the stable directory inode, since meta.json is replaced on every write."""
    fd = os.open(directory, os.O_RDONLY | os.O_DIRECTORY)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX)
        yield
    finally:
        os.close(fd)


def write_locked(path, meta, *, caller, expected=None, original_bytes=None, receipt_field=None,
                 agent_title=None):
    owner = path.parent.name
    try:
        current = json.loads(path.read_bytes())
    except FileNotFoundError:
        current = {}
    if not isinstance(current, dict):
        refuse("run", owner, caller, "invalid metadata", state(meta))
    original = expected if expected is not None else getattr(meta, "original", None)
    value = dict(meta)
    if receipt_field is not None and original is None:
        refuse("run", owner, caller, state(current), "receipt without an observed ledger")
    if original is not None:
        changed = {key for key in original.keys() | meta.keys()
                   if (key in original) != (key in meta) or original.get(key) != meta.get(key)}
        if receipt_field is not None:
            # A remote action already succeeded. Record its receipt even when the
            # lifecycle moved, but only against the same ledger that authorized it.
            if (agent_title or receipt_field in ("phase", "status") or changed - {receipt_field}
                    or original.get(receipt_field) != current.get(receipt_field)):
                refuse("run", owner, caller, state(current), f"stale {receipt_field} receipt")
        elif state(current) != state(original):
            refuse("run", owner, caller, state(current), f"stale write based on {state(original)}")
        value = current.copy()
        for key in changed:
            if key in meta:
                value[key] = meta[key]
            else:
                value.pop(key, None)
    if agent_title:
        # Check after merging concurrent edits so a rename wins even on an untitled reopen.
        reopened = value.get("reopenedAt") or value.get("deliveryHistory")
        title = value.get("title")
        if not (reopened and isinstance(title, str) and title.strip()):
            value["title"] = agent_title
        value.pop("titlePending", None)
    before, after = state(current), state(value)
    if current.get("continuation") and caller != "save_continuation" and current != value:
        refuse("run", owner, caller, before, "build continued on another computer")
    if current.get("continuationStart") and caller != "save_continuation" and (
            before != after or not value.get("continuationStart")):
        refuse("run", owner, caller, before, "start the linked build first")
    if current.get("continuationImport") and caller not in ("orc-worktree", "save_continuation") and (
            before != after or not value.get("continuationImport")):
        refuse("run", owner, caller, before, "build import is still pending")
    validate(before, after, owner=owner, caller=caller)
    if before[0] != after[0] and after[0] == "verify" and value.get("lifecycleVersion") == 4:
        refuse("run", owner, caller, before, "enter Verify in lifecycle v4")
    bump_watch_generation = False
    if original_bytes is None:
        bump_watch_generation = not _watch_ended(current) and _watch_ended(value)
        payload = (json.dumps(value, indent=2) + "\n").encode()
    elif json.loads(original_bytes) == value:
        payload = original_bytes
    else:
        refuse("run", owner, caller, state(current), "rollback document changed")
    if bump_watch_generation:
        # Record a fresh completion round beside meta.json so strict lifecycle
        # records and byte-exact rollbacks stay untouched.
        gen_fd, gen_temporary = tempfile.mkstemp(
            prefix=".watch-generation.", suffix=".tmp", dir=path.parent
        )
        try:
            with os.fdopen(gen_fd, "wb") as handle:
                handle.write((os.urandom(16).hex() + "\n").encode())
                handle.flush()
                os.fsync(handle.fileno())
            os.replace(gen_temporary, path.parent / WATCH_GENERATION_FILE)
        finally:
            with contextlib.suppress(FileNotFoundError):
                os.unlink(gen_temporary)
    fd, temporary = tempfile.mkstemp(prefix=".meta.", suffix=".tmp", dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(payload)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, path)
    finally:
        with contextlib.suppress(FileNotFoundError):
            os.unlink(temporary)
    if isinstance(meta, Snapshot):
        # Callers can keep a reference to a nested reply ledger across writes.
        for key in meta.keys() - value.keys():
            del meta[key]
        for key, item in value.items():
            if key not in meta or meta[key] != item:
                meta[key] = item
        meta.original = copy.deepcopy(value)


MODEL_SOURCES = {"self-report", "requested", "inherited"}
GENERIC_LAUNCH_MODELS = {"unknown", "<synthetic>", "claude-code", "inherited"}


def inherited_launch_model(meta):
    model = meta.get("launchModel")
    if isinstance(model, str):
        model = model.strip()
        if model and model not in GENERIC_LAUNCH_MODELS:
            return model
    return None


def record_models(run_dir, entries):
    """Append one or more (phase, role, model, source) rows to subagentModels."""
    normalized = []
    for phase, role, model, source in entries:
        if not phase or not role or not model:
            raise ValueError("phase, role, and model must be non-empty")
        if source not in MODEL_SOURCES:
            raise ValueError(f"source must be one of {sorted(MODEL_SOURCES)}, got: {source}")
        normalized.append((phase, role, model, source))
    meta_path = os.path.join(os.fspath(run_dir), "meta.json")
    with open(meta_path) as handle:
        value = json.load(handle)
    if not isinstance(value, dict):
        raise ValueError("expected a JSON object")
    meta = Snapshot(value)
    launch_model = inherited_launch_model(meta)
    subagent_models = meta.setdefault("subagentModels", {})
    recorded = []
    for phase, role, model, source in normalized:
        # An inherited orchestrator row names the run's launch model, so an
        # agent guessing a bare family like "gpt-6" cannot record the wrong id.
        resolved = launch_model if (launch_model and role == "orchestrator" and source == "inherited") else model
        subagent_models.setdefault(phase, []).append(
            {"role": role, "model": resolved, "source": source}
        )
        recorded.append((phase, role, resolved, source))
    write_meta(meta_path, meta, caller="orc-record-model")
    return recorded
