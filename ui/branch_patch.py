"""A run branch's whole change as ``<run_dir>/diff.patch``: what Ship records
and what the run's row reads (its ``htmlDocs``). Standard library only, so
Orc's delivery helpers can import it on any supported Python."""

import os
import subprocess
import tempfile


def read(repo: str, base: str) -> bytes:
    """``base..HEAD`` in ``repo``. Raises ValueError when git cannot diff it."""
    proc = subprocess.run(
        ["git", "-C", repo, "diff", "--no-ext-diff", "--no-textconv", "--no-color",
         "--binary", "--full-index", f"{base}..HEAD"],
        capture_output=True, check=False, env={**os.environ, "GIT_OPTIONAL_LOCKS": "0"})
    if proc.returncode != 0:
        raise ValueError(proc.stderr.decode("utf-8", "replace").strip() or "git diff failed")
    return proc.stdout


def write(run_dir: str, repo: str, base: str) -> bool:
    """Rewrites ``<run_dir>/diff.patch`` from the branch after Orc itself
    committed on it, so what reads the patch follows."""
    try:
        patch = read(repo, base)
        fd, temporary = tempfile.mkstemp(dir=run_dir, prefix=".diff-")
    except (OSError, ValueError):
        return False
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(patch)
        os.replace(temporary, os.path.join(run_dir, "diff.patch"))
        return True
    except OSError:
        try:
            os.unlink(temporary)
        except OSError:
            pass
        return False
