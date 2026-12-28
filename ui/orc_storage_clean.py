"""Auto clean: what in ~/.orc nothing needs any more, and moving it to the Bin.

`audit` finds three kinds of leftovers and `clean` moves the ones the user
kept ticked:

- `scratch`: the working files a finished run left in ~/.orc/scratch/<run>.
  The daily sweep (run_scratch.sweep) only deletes copies the run registered,
  so everything else stayed for good.
- `runs`: settled, finished runs' recordings, full-size screenshots and old
  turn logs, which run_archive otherwise moves once the wait in Settings is
  over. Left out when the user turned that off.
- `versions`: old Orc versions, chosen by bin/orc-prune-releases.

`clean` works out each list again rather than trusting the audit, so a run
that was reopened in between keeps its files. Everything lands in the Bin,
where it stays recoverable.
"""

import contextlib
import importlib.machinery
import importlib.util
import os
import subprocess
import time
from pathlib import Path

import headless_session
import run_archive
import run_scratch
from orc_storage import tree_bytes

KINDS = ("scratch", "runs", "versions")
_PRUNE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                      "bin", "orc-prune-releases")


def _prune_module():
    loader = importlib.machinery.SourceFileLoader("orc_prune_releases", _PRUNE)
    spec = importlib.util.spec_from_loader(loader.name, loader)
    module = importlib.util.module_from_spec(spec)
    loader.exec_module(module)
    return module


def _process_list():
    return subprocess.run(["ps", "-axo", "command="], capture_output=True,
                          text=True, check=True, timeout=30).stdout


def _spare_scratch(runs, name, settled, prune, texts):
    """The run's scratch folder, or None when something may still need it: a
    turn is running, a process or an unfinished run names the folder, or the
    run can carry on. A merged run is over; any other must be off the sidebar,
    and a cancelled or failed one can be put back, so it keeps its files."""
    run = runs / name
    try:
        scratch = run_scratch.folder(runs, name)
        meta = run_scratch.metadata(run)
    except (OSError, ValueError):
        return None
    over = meta.get("status") in ("merged", "merged-to-parent") or (
        meta.get("status") == "complete" and run_archive.finished(meta) and name in settled)
    if (over and headless_session.is_headless(meta) and headless_session.turn_exited(run)
            and not prune.named_in(str(scratch), texts)):
        return str(scratch)
    return None


def _scratch_names(runs):
    try:
        return sorted(entry.name for entry in run_scratch.private(runs.parent / "scratch").iterdir())
    except (OSError, ValueError):
        return []


def _scratch_sizes(runs, settled, prune, texts):
    seen = set()
    spare = (_spare_scratch(runs, name, settled, prune, texts) for name in _scratch_names(runs))
    return [tree_bytes(scratch, seen) for scratch in spare if scratch]


def _clean_scratch(runs, bin_dir, read_settled, prune, texts):
    """Moves each spare scratch folder; the number that would not move."""
    folder, moved, failed = None, 0, 0
    for name in _scratch_names(runs):
        if not _spare_scratch(runs, name, read_settled(), prune, texts):
            continue
        # Asked again under the lock, so no turn starts while it moves.
        with headless_session.after_exit(runs / name):
            scratch = _spare_scratch(runs, name, read_settled(), prune, texts)
            if not scratch:
                continue
            folder = folder or prune.bin_folder(bin_dir, "Orc scratch files")
            try:
                prune.move(scratch, os.path.join(folder, name))
                moved += 1
            except OSError:
                failed += 1
    if folder and not moved:
        with contextlib.suppress(OSError):
            os.rmdir(folder)
    return failed


def _run_sizes(runs, config, read_meta, settled, now):
    sizes = []
    for name in sorted(settled):
        run_dir = os.path.join(runs, name)
        if os.path.islink(run_dir) or not os.path.isdir(run_dir):
            continue
        if run_archive.eligible(name, read_meta(name), config, run_dir, now,
                                settled_runs=settled, days=0) and run_archive.idle(run_dir):
            size = run_archive.archivable_bytes(run_dir)
            if size:
                sizes.append(size)
    return sizes


def audit(orc_home, config, read_meta, settled, now=None):
    """[{id, count, bytes}] for each kind with something to move, largest
    first. Raises OSError or SubprocessError when the process list, which says
    what is in use, cannot be read."""
    now = time.time() if now is None else now
    runs = Path(orc_home) / "runs"
    prune, ps_text = _prune_module(), _process_list()
    _keep, versions = prune.plan(orc_home, ps_text, now)
    texts = [ps_text] + prune.live_run_texts(orc_home, now)
    seen = set()
    found = {
        "scratch": _scratch_sizes(runs, settled, prune, texts),
        "runs": _run_sizes(runs, config, read_meta, settled, now),
        "versions": [tree_bytes(path, seen) for path in versions],
    }
    items = [{"id": kind, "count": len(sizes), "bytes": sum(sizes)}
             for kind, sizes in found.items() if sizes]
    return sorted(items, key=lambda item: -item["bytes"])


def _clean_versions(orc_home, bin_dir):
    done = subprocess.run([_PRUNE, "--orc-home", orc_home, "--bin-dir", bin_dir],
                          capture_output=True, text=True, timeout=600)
    if done.returncode:
        lines = (done.stdout.strip() or done.stderr.strip()).splitlines()
        return lines[-1] if lines else "Old Orc versions could not move to the Bin."
    return None


def clean(orc_home, bin_dir, kinds, read_settled, archive_runs):
    """Moves the chosen kinds to the Bin and returns what went wrong, one
    line each. `archive_runs` archives every settled run now and returns its
    own problem, or None. One kind
    failing never stops the others."""
    errors = []

    def scratch():
        prune = _prune_module()
        texts = [_process_list()] + prune.live_run_texts(orc_home)
        failed = _clean_scratch(Path(orc_home) / "runs", bin_dir, read_settled, prune, texts)
        return "%d scratch folders could not move to the Bin." % failed if failed else None

    steps = {"scratch": scratch, "runs": archive_runs,
             "versions": lambda: _clean_versions(orc_home, bin_dir)}
    for kind in KINDS:
        if kind not in kinds:
            continue
        try:
            error = steps[kind]()
        except (OSError, subprocess.SubprocessError) as problem:
            error = str(problem)
        if error:
            errors.append(error)
    return errors
