"""The run header's menu on one of a run's HTML documents (its row's
`htmlDocs`): which checkout or run folder holds the document, and renaming or
deleting it.

For a checkout document, a rename or delete is its own commit on the run's
branch, touching only that document, and the run's diff.patch is rewritten from
the branch so the header's button and the PR follow it. Once the run merged,
its worktree is gone and the document is on the main checkout's branch, which
Orc never commits to: there the menu only opens, saves and shows it. For a plan
run's standalone HTML document in its run folder, rename updates the file on
disk and its matching links in `planning/planning.mdx`, while delete moves it to
the Trash without rewriting the plan. For an answered question run's standalone
HTML document in `media/`, the menu only opens, saves, and shows it.
"""

import collections
import os
import re
import subprocess
import tempfile
import threading

import branch_patch
import collision_radar
import eval_site_file
import plan_check
import run_assets
import run_diff
import run_files
from run_assets import AssetError

MERGED = ("merged", "merged-to-parent")
# A merge under way holds the branch; a commit now would race it.
MERGING = ("merging", "merging-to-parent")
_PLAN_DOCS_LOCK = threading.Lock()
_PLAN_DOCS_CACHE: collections.OrderedDict[tuple[str, int, int], list[str]] = collections.OrderedDict()
_PLAN_DOCS_MAX = 512
_HTML_PAGE = re.compile(r"\.html?$", re.I)
_MOCKUP_HTML = re.compile(r"-mockup\.html?$", re.I)
_ANSWER_LINK = re.compile(r"(?<!!)\[[^\]]*\]\(([^)\s]+)(?:\s+\"[^\"]*\")?\)")


def _is_question_run(meta: dict, run_dir: str | None) -> bool:
    return bool(
        run_dir
        and meta.get("outcome") == "question"
        and meta.get("phase") == "done"
        and meta.get("status") == "complete"
        and os.path.isfile(os.path.join(run_dir, "answer.md"))
    )


def question_docs(run_dir: str) -> list[str]:
    """Standalone HTML pages in ``media/`` on a completed question run,
    excluding ``*-mockup.html`` sketches."""
    media_dir = os.path.join(run_dir, "media")
    collected: set[str] = set()
    try:
        with os.scandir(media_dir) as entries:
            for entry in entries:
                name = entry.name
                if (not name.startswith(".")
                        and entry.is_file(follow_symlinks=False)
                        and _HTML_PAGE.search(name)
                        and not _MOCKUP_HTML.search(name)):
                    collected.add(name)
    except OSError:
        return []
    if not collected:
        return []
    ordered: list[str] = []
    seen: set[str] = set()
    answer_path = os.path.join(run_dir, "answer.md")
    try:
        with open(answer_path, encoding="utf-8", errors="replace") as handle:
            text = handle.read()
    except OSError:
        text = ""
    if text:
        real_media = os.path.realpath(media_dir)
        prose = plan_check._fences(text)[0]
        for target in _ANSWER_LINK.findall(prose):
            path = target.split("?")[0].split("#")[0]
            if path.startswith("./"):
                path = path[2:]
            if not path.startswith("media/"):
                continue
            try:
                full = run_files.resolve(run_dir, path)
            except run_files.FilesError:
                continue
            if os.path.dirname(full) != real_media:
                continue
            name = os.path.basename(full)
            if name in collected and name not in seen:
                seen.add(name)
                ordered.append(name)
    for name in sorted(collected - seen):
        ordered.append(name)
    return [f"media/{name}" for name in ordered]


def plan_docs(run_dir: str) -> list[str]:
    """HTML pages linked from a plan run's ``planning/planning.mdx`` that exist
    inside ``run_dir``."""
    plan_path = os.path.join(run_dir, "planning", "planning.mdx")
    try:
        st = os.stat(plan_path)
    except OSError:
        return []
    key = (plan_path, st.st_size, st.st_mtime_ns)
    with _PLAN_DOCS_LOCK:
        cached = _PLAN_DOCS_CACHE.get(key)
        if cached is not None:
            _PLAN_DOCS_CACHE.move_to_end(key)
            candidates = list(cached)
        else:
            candidates = None
    if candidates is None:
        try:
            with open(plan_path, encoding="utf-8", errors="replace") as handle:
                text = handle.read()
        except OSError:
            return []
        candidates = plan_check.html_pages(text, run_dir, must_exist=False)
        with _PLAN_DOCS_LOCK:
            _PLAN_DOCS_CACHE[key] = candidates
            _PLAN_DOCS_CACHE.move_to_end(key)
            while len(_PLAN_DOCS_CACHE) > _PLAN_DOCS_MAX:
                _PLAN_DOCS_CACHE.popitem(last=False)
    existing = []
    for rel in candidates:
        try:
            full = run_files.resolve(run_dir, rel)
        except run_files.FilesError:
            continue
        if os.path.isfile(full):
            existing.append(rel)
    return existing


def _invalidate_plan_docs_cache(plan_path: str) -> None:
    with _PLAN_DOCS_LOCK:
        for key in [entry for entry in _PLAN_DOCS_CACHE if entry[0] == plan_path]:
            del _PLAN_DOCS_CACHE[key]


def _write_text_atomic(path: str, text: str) -> None:
    tmp_name = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w", encoding="utf-8", dir=os.path.dirname(path), delete=False
        ) as handle:
            tmp_name = handle.name
            handle.write(text)
        os.replace(tmp_name, path)
    except BaseException:
        if tmp_name and os.path.exists(tmp_name):
            try:
                os.unlink(tmp_name)
            except OSError:
                pass
        raise


def home(meta: dict, checkout: str | None, *, run_dir: str | None = None, place: str = "checkout") -> tuple[str, bool]:
    """The root that holds the run's documents, and whether a rename or
    delete may change them there. `checkout` is the run's own checkout."""
    if place == "run":
        if run_dir and os.path.isdir(run_dir):
            if meta.get("route") == "planning-session":
                return run_dir, True
            if _is_question_run(meta, run_dir) or eval_site_file.documents(run_dir, meta):
                return run_dir, False
        raise AssetError(400, "That is not one of this run's documents.")
    worktree = meta.get("worktree") or {}
    merged = meta.get("status") in MERGED
    if worktree.get("enabled") and not os.path.isdir(worktree.get("path") or ""):
        # Before the merge the same path on the main checkout is someone
        # else's file.
        if merged and meta.get("mainRepoPath"):
            return meta["mainRepoPath"], False
        raise AssetError(409, "This run's worktree is gone, so its document is too.")
    if not checkout or not os.path.isdir(checkout):
        raise AssetError(404, "This run has no checkout on this device.")
    return checkout, not merged and meta.get("status") not in MERGING


def locate(run_dir: str, root: str, path, *, place: str = "checkout", meta: dict | None = None) -> str:
    """The file of one of the run's documents under `root`."""
    if place == "run":
        if meta and eval_site_file.is_file_run(meta):
            allowed = eval_site_file.documents(run_dir, meta)
        else:
            allowed = question_docs(run_dir) if (meta and _is_question_run(meta, run_dir)) else plan_docs(run_dir)
    else:
        allowed = run_diff.html_docs(run_dir)
    if not isinstance(path, str) or path not in allowed:
        raise AssetError(400, "That is not one of this run's documents.")
    try:
        full = run_files.resolve(root, path)
    except run_files.FilesError as error:
        raise AssetError(error.status, error.message) from None
    if not os.path.isfile(full):
        raise AssetError(404, f"{path} is not on this device any more.")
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
    if collision_radar.git_op_in_progress(root):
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


def rename(run_dir: str, meta: dict, root: str, path, name, *, place: str = "checkout") -> str:
    """Renames the document in its folder, keeping its extension, commits
    that on the run's branch (or updates links in `planning/planning.mdx` for
    a plan run's document) and answers its new path."""
    full = locate(run_dir, root, path, place=place)
    if place == "checkout":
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
    if place == "run":
        plan_path = os.path.join(run_dir, "planning", "planning.mdx")
        try:
            with open(plan_path, encoding="utf-8", errors="replace") as handle:
                text = handle.read()
        except OSError as error:
            raise AssetError(500, f"Could not read the plan: {error.strerror or error}") from None
        # Rewrite links before renaming on disk so case-only renames match the
        # existing file path on case-insensitive filesystems.
        updated = plan_check.rewrite_html_page(text, run_dir, path, to)
        try:
            os.rename(full, target)
        except OSError as error:
            raise AssetError(500, f"Could not rename it: {error.strerror or error}") from None
        if updated != text:
            try:
                _write_text_atomic(plan_path, updated)
            except OSError as error:
                try:
                    os.rename(target, full)
                except OSError:
                    pass
                raise AssetError(500, f"Could not update the plan: {error.strerror or error}") from None
        _invalidate_plan_docs_cache(plan_path)
        return to
    moved = _git(root, "mv", "--", path, to)
    if moved.returncode != 0:
        raise AssetError(500, f"Could not rename it: {moved.stderr.strip()}")
    _commit(run_dir, meta, root, base, f"docs: rename {os.path.basename(full)} to {renamed}", [path, to],
            undo=lambda: _git(root, "mv", "--", to, path))
    return to


def delete(run_dir: str, meta: dict, root: str, path, *, place: str = "checkout") -> str:
    """Moves the document to the Trash (deletes it off a Mac) and, for a
    checkout document, commits that on the run's branch. Answers "trash" or
    "deleted"."""
    full = locate(run_dir, root, path, place=place)
    if place == "run":
        return run_assets.trash(full)
    _added(run_dir, path)
    base = _branch_base(meta, root)
    done = run_assets.trash(full)
    # The trashed file keeps any edits; the checkout gets back the committed one.
    _commit(run_dir, meta, root, base, f"docs: delete {os.path.basename(full)}", [path],
            undo=lambda: _git(root, "checkout", "HEAD", "--", path))
    return done
