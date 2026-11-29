"""Git checkouts and run metadata shared by the worktree CLI and its monitor."""

from __future__ import annotations

import json
import os
from pathlib import Path
import re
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
