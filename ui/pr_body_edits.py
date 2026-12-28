"""Remember which PR bodies the user last saved from Orc.

The PR-body lint caps the agent's draft (one-sentence context, template
checklist, step counts). Once the user edits the body in Orc they are its
author, so those caps no longer apply. The edit is recorded as a hash of the
saved bytes, so an agent rewrite after the save is linted again.
"""

import hashlib
import json
from pathlib import Path

from build_spec import atomic_write

RECORD = "pr-body-edits.json"


def _digest(data):
    return hashlib.sha256(data).hexdigest()


def _read(run_dir):
    try:
        value = json.loads((Path(run_dir) / RECORD).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return value if isinstance(value, dict) else {}


def _write(run_dir, edits):
    atomic_write(Path(run_dir) / RECORD, json.dumps(edits, indent=2, sort_keys=True).encode())


def record(run_dir, rel_path, data):
    """Record the saved bytes and return the previous markers for rollback."""
    edits = _read(run_dir)
    _write(run_dir, {**edits, rel_path: _digest(data)})
    return edits


def save(run_dir, rel_path, data):
    """Under the run lock, mark the edit before making its bytes visible.
    A failed marker write must never leave a draft eligible for auto-push."""
    previous = record(run_dir, rel_path, data)
    try:
        atomic_write(Path(run_dir) / rel_path, data)
    except OSError:
        _write(run_dir, previous)
        raise


def user_authored(body, run_dir):
    """True when `body` still holds exactly what the user last saved."""
    if run_dir is None:
        return False
    try:
        rel_path = Path(body).resolve().relative_to(Path(run_dir).resolve()).as_posix()
        data = Path(body).read_bytes()
    except (OSError, ValueError):
        return False
    return _read(run_dir).get(rel_path) == _digest(data)
