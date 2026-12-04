"""Git checkouts and run metadata shared by the worktree CLI and its monitor."""

from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess

from project_setup import git_env

TERMINAL_RUN_STATUSES = {
    "complete", "merged", "merged-to-parent", "cancelled",
}


class WorktreeError(Exception):
    pass


def run_git(repo: Path, *args: str, check: bool = True,
            readonly: bool = False) -> subprocess.CompletedProcess:
    env = git_env()
    if readonly:
        env["GIT_OPTIONAL_LOCKS"] = "0"
    result = subprocess.run(
        ["git", "-C", str(repo), *args], text=True, capture_output=True,
        env=env)
    if check and result.returncode:
        detail = (result.stderr or result.stdout).strip()
        raise WorktreeError(
            "git %s failed%s" % (" ".join(args), ": " + detail if detail else ""))
    return result


def read_json(path: Path) -> dict:
    try:
        value = json.loads(path.read_text())
    except (OSError, ValueError) as exc:
        raise WorktreeError("cannot read %s: %s" % (path, exc)) from exc
    if not isinstance(value, dict):
        raise WorktreeError("%s must contain a JSON object" % path)
    return value


def home() -> Path:
    return Path(os.environ.get("HOME", str(Path.home()))).resolve()


def expand_path(raw: str | Path) -> Path:
    text = str(raw)
    if text == "~":
        return home()
    if text.startswith("~/"):
        return home() / text[2:]
    return Path(text).expanduser()


def canonical_repo(raw: str | Path) -> Path:
    candidate = expand_path(raw).resolve()
    common = run_git(
        candidate, "rev-parse", "--path-format=absolute", "--git-common-dir",
        check=False)
    if common.returncode:
        raise WorktreeError("not a Git checkout: %s" % candidate)
    common_path = Path(common.stdout.strip()).resolve()
    return common_path.parent if common_path.name == ".git" else candidate


def normalized(raw: str | Path) -> Path:
    return expand_path(raw).resolve()


def listed_worktrees(repo: Path) -> dict[Path, str | None]:
    result = run_git(repo, "worktree", "list", "--porcelain")
    listed = {}
    path = None
    branch = None
    for line in result.stdout.splitlines() + [""]:
        if line.startswith("worktree "):
            if path is not None:
                listed[path] = branch
            path = Path(line[9:]).resolve()
            branch = None
        elif line.startswith("branch refs/heads/"):
            branch = line[len("branch refs/heads/"):]
        elif not line and path is not None:
            listed[path] = branch
            path = None
            branch = None
    return listed


def command_mentions_path(command: str, path: str) -> bool:
    """Match one argv path, not a sibling that merely shares its prefix."""
    return re.search(
        re.escape(path) + r"""(?=$|[/\s'",;)\]])""", command) is not None


def preview_id_for(worktree_path: str | Path) -> str:
    """Compute the preview state directory name matching `bin/orc-ui preview_id`."""
    resolved = os.path.realpath(os.path.abspath(str(expand_path(worktree_path))))
    name = re.sub(r"[^a-z0-9]+", "-", os.path.basename(resolved).lower()).strip("-") or "preview"
    return "%s-%s" % (name[:32], hashlib.sha256(resolved.encode()).hexdigest()[:10])


def stop_worktree_preview(
    worktree_path: str | Path,
    *,
    home_dir: str | Path | None = None,
    orc_ui: str | Path | None = None,
) -> tuple[bool, str | None]:
    """Stop any Orc UI preview server for `worktree_path` and prune its state dir."""
    base_home = Path(home_dir).resolve() if home_dir is not None else home()
    previews_dir = base_home / ".orc" / "previews"
    if not previews_dir.is_dir():
        return True, None
    target = os.path.realpath(os.path.abspath(str(expand_path(worktree_path))))
    by_id = previews_dir / preview_id_for(target)
    matched: list[Path] = [by_id] if by_id.is_dir() else []
    seen = set(matched)
    try:
        entries = sorted(previews_dir.iterdir())
    except OSError:
        entries = []
    for entry in entries:
        if entry in seen or not entry.is_dir():
            continue
        wt_file = entry / "worktree"
        try:
            raw = wt_file.read_text(encoding="utf-8").strip()
        except OSError:
            continue
        if raw and os.path.realpath(os.path.abspath(os.path.expanduser(raw))) == target:
            matched.append(entry)
            seen.add(entry)
    if not matched:
        return True, None
    orc_ui_bin = Path(orc_ui) if orc_ui else (
        Path(__file__).resolve().parent.parent / "bin" / "orc-ui"
    )
    env = {
        k: v for k, v in os.environ.items()
        if not k.startswith("ORC_UI_") or k == "ORC_UI_STOP_WAIT_TENTHS"
    }
    if home_dir is not None:
        env["HOME"] = str(base_home)
    for state_dir in matched:
        try:
            res = subprocess.run(
                [str(orc_ui_bin), "preview", "stop", state_dir.name],
                capture_output=True, text=True, timeout=30, env=env,
            )
        except (OSError, subprocess.SubprocessError) as exc:
            return False, str(exc)
        if res.returncode != 0:
            detail = (res.stderr or res.stdout).strip()
            return False, detail or "could not stop preview server"
        shutil.rmtree(state_dir, ignore_errors=True)
    return True, None
