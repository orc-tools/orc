"""The run header's menu on one of a run's HTML documents (its row's
`htmlDocs`): which checkout holds the document, and renaming or deleting it.

A rename or delete is its own commit on the run's branch, touching only that
document, and the run's diff.patch is rewritten from the branch so the
header's button and the PR follow it. Once the run merged, its worktree is gone
and the document is on the main checkout's branch, which Orc never commits
to: there the menu only opens, saves and shows it.
"""

import os
import subprocess

import branch_patch
import collision_radar
import run_assets
import run_diff
import run_files
from run_assets import AssetError

MERGED = ("merged", "merged-to-parent")
# A merge under way holds the branch; a commit now would race it.
MERGING = ("merging", "merging-to-parent")


def home(meta: dict, checkout: str | None) -> tuple[str, bool]:
    """The checkout that holds the run's documents, and whether a rename or
    delete may commit there. `checkout` is the run's own checkout."""
    worktree = meta.get("worktree") or {}
    merged = meta.get("status") in MERGED
    if worktree.get("enabled") and not os.path.isdir(worktree.get("path") or ""):
        # Before the merge the same path on the main checkout is someone
        # else's file.
        if merged and meta.get("mainRepoPath"):
            return meta["mainRepoPath"], False
        raise AssetError(409, "This run's worktree is gone, so its document is too.")
    if not checkout or not os.path.isdir(checkout):
        raise AssetError(404, "This run has no checkout on this Mac.")
    return checkout, not merged and meta.get("status") not in MERGING


def locate(run_dir: str, root: str, path) -> str:
    """The file of one of the run's documents under `root`."""
    if not isinstance(path, str) or path not in run_diff.html_docs(run_dir):
        raise AssetError(400, "That is not one of this run's documents.")
    try:
        full = run_files.resolve(root, path)
    except run_files.FilesError as error:
        raise AssetError(error.status, error.message) from None
    if not os.path.isfile(full):
        raise AssetError(404, f"{path} is not on this Mac any more.")
    return full


def _git(root: str, *args: str) -> subprocess.CompletedProcess:
    try:
        return subprocess.run(["git", "-C", root, *args], capture_output=True, text=True,
                              timeout=30, check=False)
    except (OSError, subprocess.SubprocessError) as error:
        return subprocess.CompletedProcess(args, 1, "", str(error))


def _added(run_dir: str, path) -> None:
    if path not in run_diff.new_html_docs(run_dir):
        raise AssetError(409, "This document was there before the run, so Orc leaves it as it is.")


def _branch_base(meta: dict, root: str) -> str:
    """The commit the run's branch started from, once `root` is checked out
    on that branch with no git operation under way."""
    branch, base = meta.get("branch"), meta.get("buildBaseCommit")
    if not isinstance(branch, str) or not branch or not isinstance(base, str) or not base:
        raise AssetError(409, "This run has no branch to commit the change on.")
    if collision_radar._git_op_in_progress(root):
        raise AssetError(409, "Git is busy in this run's checkout. Try again in a moment.")
    current = _git(root, "symbolic-ref", "--quiet", "--short", "HEAD")
    if current.returncode != 0 or current.stdout.strip() != branch:
        raise AssetError(409, f"This run's checkout is not on {branch}.")
    return base


def _commit(run_dir: str, meta: dict, root: str, base: str, message: str, paths: list[str], undo) -> None:
    # --only commits these paths alone, whatever else is staged.
    done = _git(root, "commit", "--quiet", "--no-verify", "-m", message, "--only", "--", *paths)
    if done.returncode != 0:
        undo()
        raise AssetError(500, f"Could not commit it: {(done.stderr or done.stdout).strip()}")
    branch_patch.write(run_dir, root, base)
    run_diff.invalidate_live_probe(meta)


def rename(run_dir: str, meta: dict, root: str, path, name) -> str:
    """Renames the document in its folder, keeping its extension, commits
    that on the run's branch and answers its new path."""
    full = locate(run_dir, root, path)
    _added(run_dir, path)
    base = _branch_base(meta, root)
    renamed = run_assets.new_name(full, name)
    if renamed == os.path.basename(full):
        return path
    target = os.path.join(os.path.dirname(full), renamed)
    # A case-only change on a case-insensitive disk names the same file.
    if os.path.lexists(target) and not (os.path.exists(target) and os.path.samefile(target, full)):
        raise AssetError(409, f"{renamed} is already taken in this folder.")
    folder = os.path.dirname(path)
    to = f"{folder}/{renamed}" if folder else renamed
    moved = _git(root, "mv", "--", path, to)
    if moved.returncode != 0:
        raise AssetError(500, f"Could not rename it: {moved.stderr.strip()}")
    _commit(run_dir, meta, root, base, f"docs: rename {os.path.basename(full)} to {renamed}", [path, to],
            undo=lambda: _git(root, "mv", "--", to, path))
    return to


def delete(run_dir: str, meta: dict, root: str, path) -> str:
    """Moves the document to the Trash (deletes it off a Mac) and commits
    that on the run's branch. Answers "trash" or "deleted"."""
    full = locate(run_dir, root, path)
    _added(run_dir, path)
    base = _branch_base(meta, root)
    done = run_assets.trash(full)
    # The trashed file keeps any edits; the checkout gets back the committed one.
    _commit(run_dir, meta, root, base, f"docs: delete {os.path.basename(full)}", [path],
            undo=lambda: _git(root, "checkout", "HEAD", "--", path))
    return done
