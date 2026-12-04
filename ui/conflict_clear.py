"""Retire a main merge conflict that a run's branch has moved past.

A conflicted Merge to main escalates the run, and every helper that would move
it on refuses while the conflict stands. Once the branch contains the default
branch (or already landed on it) the conflict is gone, so those helpers ask
`orc-merge-main --clear-conflict` first: it returns the run to Ship review, or
records the merge, under the repository's merge lock. Call it before taking
the run's metadata lock, which the merge helper takes in turn.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
import subprocess
import sys

HELPER = Path(__file__).resolve().parent.parent / "bin" / "orc-merge-main"


def main_conflict(meta) -> bool:
    return (isinstance(meta, dict) and isinstance(meta.get("mergeConflict"), dict)
            and meta["mergeConflict"].get("target") == "main")


def try_clear(run_dir, *, released_only=False, timeout=180):
    """(cleared, message) for the run at `run_dir`. (False, None) when it holds
    no main conflict; otherwise the helper's own words, which name the way out
    when the branch still lacks the default branch."""
    run_dir = Path(run_dir)
    try:
        meta = json.loads((run_dir / "meta.json").read_text())
    except (OSError, ValueError):
        return False, None
    if not main_conflict(meta):
        return False, None
    command = [sys.executable, str(HELPER), run_dir.name, "--clear-conflict"]
    if released_only:
        command.append("--released-only")
    try:
        result = subprocess.run(
            command, capture_output=True, text=True, timeout=timeout, check=False,
            env={**os.environ, "ORC_RUNS_DIR": str(run_dir.parent)})
    except (OSError, subprocess.TimeoutExpired) as exc:
        return False, "could not clear the merge conflict: %s" % exc
    output = (result.stdout if result.returncode == 0 else result.stderr).strip()
    return result.returncode == 0, output.removeprefix("orc-merge-main: ")
