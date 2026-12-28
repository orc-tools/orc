"""Collision radar: Build-time main sync, queue trial merges (`git merge-tree`),
and per-project generated-file regeneration rules.

stdlib-only, shared by `ui/serve.py` and `bin/` helpers.
"""
from __future__ import annotations

from collections import OrderedDict
import contextlib
from datetime import datetime, timezone
import fcntl
import functools
import hashlib
import json
import os
from pathlib import Path
import re
import signal
import subprocess
import threading
import time

import merge_target
import project_settings
from repo_state import git_dirs
from review_context import HOOK_GIT_ENV
import run_lifecycle
import run_relationships
import stat_cache

SHA_RE = re.compile(r"^[0-9a-fA-F]{40}$")

_CACHE_LOCK = threading.Lock()
_TRIAL_MERGE_CACHE: OrderedDict[tuple, dict] = OrderedDict()
_DEFAULT_BRANCH_HEAD_CACHE: OrderedDict[str, tuple[tuple, tuple[str | None, str | None]]] = OrderedDict()

TRIAL_CACHE_LIMIT = 512
DEFAULT_BRANCH_HEAD_LIMIT = 128
REGENERATE_TIMEOUT_SECONDS = 120


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def git_env(*, readonly: bool = False) -> dict[str, str]:
    env = dict(os.environ, ORC_DEFER_RUNTIME_CHECK="1")
    for name in HOOK_GIT_ENV:
        env.pop(name, None)
    if readonly:
        env["GIT_OPTIONAL_LOCKS"] = "0"
    return env


def run_git(repo: str | Path, *args: str, timeout: float = 30, readonly: bool = False):
    try:
        return subprocess.run(
            ["git", "-C", str(repo), *args],
            capture_output=True,
            text=True,
            errors="replace",
            timeout=timeout,
            env=git_env(readonly=readonly),
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired):
        return None


def _terminate_process_group(proc: subprocess.Popen, grace_seconds: float = 2.0) -> None:
    if os.name == "posix":
        for sig in (signal.SIGTERM, signal.SIGKILL):
            try:
                os.killpg(proc.pid, sig)
            except (ProcessLookupError, PermissionError, OSError):
                break
            if sig == signal.SIGTERM:
                try:
                    proc.wait(timeout=grace_seconds)
                    return
                except subprocess.TimeoutExpired:
                    continue
    else:
        proc.kill()
    try:
        proc.wait(timeout=grace_seconds)
    except subprocess.TimeoutExpired:
        proc.kill()


def run_command_with_timeout(
    command: list[str] | tuple[str, ...],
    *,
    cwd: str | Path | None = None,
    env: dict[str, str] | None = None,
    stdin=None,
    timeout: float | None = None,
    errors: str = "replace",
) -> subprocess.CompletedProcess:
    """Run `command`, terminating its whole process group on timeout.

    Falls back to `subprocess.run` when tests monkeypatch it.
    """
    if subprocess.run is not _DEFAULT_SUBPROCESS_RUN:
        return subprocess.run(
            command,
            cwd=str(cwd) if cwd is not None else None,
            env=env,
            stdin=stdin,
            capture_output=True,
            text=True,
            errors=errors,
            timeout=timeout,
            check=False,
        )
    proc = subprocess.Popen(
        command,
        cwd=str(cwd) if cwd is not None else None,
        env=env,
        stdin=stdin,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        errors=errors,
        start_new_session=(os.name == "posix"),
    )
    try:
        stdout, stderr = proc.communicate(timeout=timeout)
    except subprocess.TimeoutExpired:
        _terminate_process_group(proc)
        try:
            stdout, stderr = proc.communicate(timeout=1)
        except (subprocess.TimeoutExpired, OSError, ValueError):
            stdout, stderr = "", ""
        raise subprocess.TimeoutExpired(command, timeout, output=stdout, stderr=stderr)
    return subprocess.CompletedProcess(command, proc.returncode, stdout, stderr)


_DEFAULT_SUBPROCESS_RUN = subprocess.run
_DEFAULT_RUN_GIT = run_git


def canonical_repo(path: str | Path | None) -> str | None:
    if not isinstance(path, (str, Path)) or not str(path).strip():
        return None
    expanded = os.path.expanduser(str(path).strip())
    if not os.path.isdir(expanded):
        return None
    if os.path.exists(os.path.join(expanded, ".git")):
        return os.path.realpath(expanded)
    res = run_git(expanded, "rev-parse", "--show-toplevel", readonly=True)
    if res is not None and res.returncode == 0 and res.stdout.strip():
        return os.path.realpath(res.stdout.strip())
    return os.path.realpath(expanded)


def default_branch(repo: str | Path) -> str | None:
    res = run_git(repo, "symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD", readonly=True)
    if res is not None and res.returncode == 0 and "/" in res.stdout:
        return res.stdout.strip().split("/", 1)[1]
    for candidate in ("main", "master"):
        verify = run_git(repo, "rev-parse", "--verify", "--quiet", f"refs/heads/{candidate}", readonly=True)
        if verify is not None and verify.returncode == 0:
            return candidate
    return None


def ref_sha(repo: str | Path, ref: str | None) -> str | None:
    if not isinstance(ref, str) or not ref.strip():
        return None
    res = run_git(repo, "rev-parse", "--verify", "--quiet", f"{ref.strip()}^{{commit}}", readonly=True)
    if res is None or res.returncode != 0:
        return None
    sha = res.stdout.strip()
    return sha if SHA_RE.fullmatch(sha) else None


def _default_branch_head_stamp(common_dir: str, branch: str | None) -> tuple:
    return (
        stat_cache.optional_file_key(os.path.join(common_dir, "refs", "remotes", "origin", "HEAD")),
        stat_cache.optional_file_key(os.path.join(common_dir, "refs", "heads", "main")),
        stat_cache.optional_file_key(os.path.join(common_dir, "refs", "heads", "master")),
        stat_cache.optional_file_key(os.path.join(common_dir, "refs", "heads", branch)) if branch else None,
        stat_cache.optional_file_key(os.path.join(common_dir, "packed-refs")),
    )


def default_branch_head(repo: str | Path) -> tuple[str | None, str | None]:
    repo_str = os.fspath(repo)
    _git_dir, common_dir = git_dirs(repo_str) if run_git is _DEFAULT_RUN_GIT else (None, None)
    if common_dir:
        with _CACHE_LOCK:
            cached = _DEFAULT_BRANCH_HEAD_CACHE.get(repo_str)
        if cached is not None:
            cached_stamp, cached_value = cached
            if _default_branch_head_stamp(common_dir, cached_value[0]) == cached_stamp:
                return cached_value
    branch = default_branch(repo)
    if not branch:
        result: tuple[str | None, str | None] = (None, None)
    else:
        result = (branch, ref_sha(repo, f"refs/heads/{branch}"))
    if common_dir:
        stamp = _default_branch_head_stamp(common_dir, result[0])
        with _CACHE_LOCK:
            if len(_DEFAULT_BRANCH_HEAD_CACHE) >= DEFAULT_BRANCH_HEAD_LIMIT:
                _DEFAULT_BRANCH_HEAD_CACHE.popitem(last=False)
            _DEFAULT_BRANCH_HEAD_CACHE[repo_str] = (stamp, result)
    return result


def merge_target_head(repo: str | Path, meta: dict | None,
                      config_dir: str | None = None) -> tuple[str | None, str | None]:
    """(branch, head) the run merges into: the default branch's, unless the
    run or its project picked another (ui/merge_target.py)."""
    branch, head = default_branch_head(repo)
    target = merge_target.target_branch(meta, branch, config_dir)
    if target == branch:
        return branch, head
    return target, ref_sha(repo, f"refs/heads/{target}")


def worktree_sync_stamp(
    worktree: str | Path,
    branch: str | None,
    extra_files: tuple[str, ...] | list[str] = (),
) -> tuple | None:
    """Stat stamp of the git and working-tree files that determine whether
    ``sync_worktree_with_main`` could produce a different outcome."""
    wt_str = os.fspath(worktree)
    wt_git_dir, common_dir = git_dirs(wt_str)
    if not wt_git_dir or not common_dir:
        return None
    branch_name = branch.strip() if isinstance(branch, str) and branch.strip() else None
    return (
        tuple(
            stat_cache.optional_file_key(os.path.join(wt_git_dir, name))
            for name in ("HEAD", "index", "MERGE_HEAD", "index.lock", "CHERRY_PICK_HEAD", "REVERT_HEAD")
        ),
        tuple(
            stat_cache.dir_mtime_ns(os.path.join(wt_git_dir, name))
            for name in ("rebase-merge", "rebase-apply")
        ),
        stat_cache.optional_file_key(os.path.join(common_dir, "refs", "heads", branch_name)) if branch_name else None,
        stat_cache.optional_file_key(os.path.join(common_dir, "packed-refs")),
        tuple(stat_cache.optional_file_key(os.path.join(wt_str, rel)) for rel in extra_files),
    )


def is_ancestor(repo: str | Path, older: str | None, newer: str | None) -> bool:
    if not older or not newer:
        return False
    if older == newer:
        return True
    res = run_git(repo, "merge-base", "--is-ancestor", older, newer, readonly=True)
    return bool(res is not None and res.returncode == 0)


def unmerged_paths(repo: str | Path) -> list[str]:
    res = run_git(repo, "diff", "--name-only", "--diff-filter=U", readonly=True)
    if res is None or res.returncode != 0:
        return []
    return [line for line in res.stdout.splitlines() if line]


@functools.lru_cache(maxsize=512)
def glob_regex(pattern: str) -> re.Pattern[str]:
    """Compile a repo-relative glob. A bare filename with no `/` matches at any
    depth (like `.gitignore`), while a pattern containing `/` is root-anchored."""
    pattern = pattern.strip().replace("\\", "/")
    while pattern.startswith("./"):
        pattern = pattern[2:]
    out: list[str] = []
    if "/" not in pattern and not pattern.startswith("**"):
        out.append("(?:.*/)?")
    i = 0
    while i < len(pattern):
        if pattern.startswith("**/", i):
            out.append("(?:.*/)?")
            i += 3
        elif pattern.startswith("**", i):
            out.append(".*")
            i += 2
        elif pattern[i] == "*":
            out.append("[^/]*")
            i += 1
        elif pattern[i] == "?":
            out.append("[^/]")
            i += 1
        else:
            out.append(re.escape(pattern[i]))
            i += 1
    return re.compile("".join(out) + r"\Z")


def repo_generated_rules(repo: str | Path | None, config_dir: str | None = None) -> list[dict]:
    if not repo:
        return []
    user_rules = project_settings.generated_files(project_settings.entry(str(repo), config_dir=config_dir))
    repo_rules = project_settings.generated_files(project_settings.repo_merge_config(repo))
    if not repo_rules:
        return user_rules
    if not user_rules:
        return repo_rules
    user_patterns = {rule["pattern"] for rule in user_rules}
    merged = list(user_rules)
    for rule in repo_rules:
        if rule["pattern"] not in user_patterns:
            merged.append(rule)
            if len(merged) >= project_settings.MAX_GENERATED_RULES:
                break
    return merged


def rules_digest(rules: list[dict]) -> str:
    if not rules:
        return ""
    payload = json.dumps(rules, sort_keys=True, separators=(",", ":")).encode()
    return hashlib.sha256(payload).hexdigest()[:16]


def partition_generated_paths(paths: list[str], rules: list[dict]) -> tuple[list[str], list[str], list[dict]]:
    """Split `paths` into `(generated_paths, code_paths, matched_rules)`."""
    if not paths or not rules:
        return [], list(paths), []
    compiled = [(rule, glob_regex(rule["pattern"])) for rule in rules]
    generated: list[str] = []
    code: list[str] = []
    triggered_indices: list[int] = []
    for path in paths:
        matched = False
        for idx, (_rule, rx) in enumerate(compiled):
            if rx.match(path):
                matched = True
                if idx not in triggered_indices:
                    triggered_indices.append(idx)
        if matched:
            generated.append(path)
        else:
            code.append(path)
    return generated, code, [rules[idx] for idx in triggered_indices]


def both_sides_changed_files(repo: str | Path, ours: str, theirs: str) -> list[str]:
    mb_res = run_git(repo, "merge-base", ours, theirs, readonly=True)
    if mb_res is None or mb_res.returncode != 0 or not mb_res.stdout.strip():
        return []
    mb = mb_res.stdout.strip()
    ours_res = run_git(repo, "diff", "--name-only", f"{mb}..{ours}", readonly=True)
    theirs_res = run_git(repo, "diff", "--name-only", f"{mb}..{theirs}", readonly=True)
    if ours_res is None or theirs_res is None or ours_res.returncode != 0 or theirs_res.returncode != 0:
        return []
    ours_files = {line for line in ours_res.stdout.splitlines() if line}
    theirs_files = {line for line in theirs_res.stdout.splitlines() if line}
    return sorted(ours_files & theirs_files)


# The operations that stop on a conflict: the ref that names the commit coming
# in, and how each goes on once its files are staged. A rebase can set
# CHERRY_PICK_HEAD too, so it is told first.
INCOMING_OPERATIONS = (
    ("MERGE_HEAD", "merge"),
    ("REBASE_HEAD", "rebase"),
    ("CHERRY_PICK_HEAD", "cherry-pick"),
    ("REVERT_HEAD", "revert"),
)


def _rebasing(checkout: str | Path) -> bool:
    """Git leaves REBASE_HEAD behind when a rebase ends, but not its folder."""
    found = run_git(checkout, "rev-parse", "--path-format=absolute",
                    "--git-path", "rebase-merge", "--git-path", "rebase-apply", readonly=True)
    return found is not None and found.returncode == 0 and any(map(os.path.isdir, found.stdout.splitlines()))


def incoming_operation(checkout: str | Path) -> tuple[str, str] | None:
    """``(ref, git command)`` of the merge, rebase, cherry-pick or revert that
    is under way in ``checkout``, or None."""
    for ref, command in INCOMING_OPERATIONS:
        if command == "rebase" and not _rebasing(checkout):
            continue
        found = run_git(checkout, "rev-parse", "--verify", "--quiet", ref, readonly=True)
        if found is not None and found.returncode == 0:
            return ref, command
    return None


def _clear_generated_conflict(checkout: str | Path, path: str, incoming: str = "MERGE_HEAD") -> None:
    """Replace conflict markers in `path` with a clean single-side blob before
    running its generator command, so generators that read the existing file
    never fail on `<<<<<<<` conflict markers."""
    ours_exists = run_git(checkout, "cat-file", "-e", f"HEAD:{path}", readonly=True)
    if ours_exists is not None and ours_exists.returncode == 0:
        run_git(checkout, "checkout", "--ours", "--", path)
        run_git(checkout, "add", "--", path)
        return
    theirs_exists = run_git(checkout, "cat-file", "-e", f"{incoming}:{path}", readonly=True)
    if theirs_exists is not None and theirs_exists.returncode == 0:
        run_git(checkout, "checkout", "--theirs", "--", path)
        run_git(checkout, "add", "--", path)
        return
    run_git(checkout, "rm", "-f", "--ignore-unmatch", "--", path)


def _saved_conflicts(checkout: str | Path, paths: list[str]) -> tuple[bytes, dict[str, bytes | None]]:
    """What ``_restore_conflicts`` needs to put ``paths`` back as Git left them."""
    entries = subprocess.run(["git", "-C", str(checkout), "ls-files", "-u", "-z", "--", *paths],
                             env=git_env(), capture_output=True, check=True).stdout
    files = {path: Path(checkout, path) for path in paths}
    return entries, {path: file.read_bytes() if file.is_file() else None for path, file in files.items()}


def _restore_conflicts(checkout: str | Path, saved: tuple[bytes, dict[str, bytes | None]]) -> None:
    entries, files = saved
    cleared = b"".join(b"0 " + b"0" * 40 + b"\t" + os.fsencode(path) + b"\0" for path in files)
    subprocess.run(["git", "-C", str(checkout), "update-index", "-z", "--index-info"],
                   input=cleared + entries, env=git_env(), capture_output=True, check=True)
    for path, content in files.items():
        file = Path(checkout, path)
        if content is None:
            file.unlink(missing_ok=True)
        else:
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_bytes(content)


def dirty_and_untracked(checkout: str | Path) -> list[str]:
    changed: set[str] = set()
    for args in (
        ("diff", "--name-only"),
        ("diff", "--name-only", "--cached"),
        ("ls-files", "--others", "--exclude-standard"),
    ):
        res = run_git(checkout, *args, readonly=True)
        if res is not None and res.returncode == 0:
            changed.update(line for line in res.stdout.splitlines() if line)
    return sorted(changed)


def _worktree_dirty_and_untracked(checkout: str | Path) -> list[str]:
    changed: set[str] = set()
    for args in (
        ("diff", "--name-only"),
        ("ls-files", "--others", "--exclude-standard"),
    ):
        res = run_git(checkout, *args, readonly=True)
        if res is not None and res.returncode == 0:
            changed.update(line for line in res.stdout.splitlines() if line)
    return sorted(changed)


def _cached_dirty(checkout: str | Path) -> list[str]:
    res = run_git(checkout, "diff", "--name-only", "--cached", readonly=True)
    if res is not None and res.returncode == 0:
        return sorted({line for line in res.stdout.splitlines() if line})
    return []


def group_generated_rules(
    rules: list[dict],
    default_timeout: float = REGENERATE_TIMEOUT_SECONDS,
) -> list[tuple[str, list[dict], float]]:
    """Group generated-file rules by command, pairing each group with its timeout."""
    grouped: list[tuple[str, list[dict]]] = []
    by_command: dict[str, list[dict]] = {}
    for rule in rules:
        cmd = rule["command"]
        bucket = by_command.get(cmd)
        if bucket is None:
            bucket = []
            by_command[cmd] = bucket
            grouped.append((cmd, bucket))
        bucket.append(rule)
    result: list[tuple[str, list[dict], float]] = []
    for cmd, group_rules in grouped:
        timeouts = [
            rule["timeout"] for rule in group_rules
            if isinstance(rule.get("timeout"), (int, float)) and not isinstance(rule.get("timeout"), bool)
        ]
        group_timeout = max(timeouts) if timeouts else default_timeout
        result.append((cmd, group_rules, group_timeout))
    return result


def generated_rules_timeout(
    rules: list[dict],
    default_timeout: float = REGENERATE_TIMEOUT_SECONDS,
) -> float:
    """Total configured timeout budget across distinct generated-file commands."""
    return sum(group_timeout for _cmd, _rules, group_timeout in group_generated_rules(rules, default_timeout))


def regenerate_in_checkout(
    checkout: str | Path,
    rules_to_run: list[dict],
    unmerged_generated: list[str],
    *,
    env: dict[str, str] | None = None,
    timeout: float = REGENERATE_TIMEOUT_SECONDS,
    matched_paths: list[str] | tuple[str, ...] | set[str] | None = None,
) -> tuple[bool, list[str], str | None]:
    """Run triggered generated-file commands in `checkout` and stage outputs."""
    if not rules_to_run:
        return True, [], None
    if unmerged_generated:
        operation = incoming_operation(checkout)
        incoming = operation[0] if operation else "MERGE_HEAD"
        for path in unmerged_generated:
            _clear_generated_conflict(checkout, path, incoming)
    run_env = dict(env or git_env())
    shell = run_env.get("SHELL") or "/bin/sh"

    candidate_files = set(matched_paths or ()) | set(unmerged_generated)
    unmerged_set = set(unmerged_generated)

    for cmd, group_rules, group_timeout in group_generated_rules(rules_to_run, timeout):
        group_patterns = [glob_regex(rule["pattern"]) for rule in group_rules]
        matched_for_group = sorted(
            path for path in candidate_files if any(rx.match(path) for rx in group_patterns)
        )
        unmerged_for_group = sorted(
            path for path in unmerged_set if any(rx.match(path) for rx in group_patterns)
        )
        cmd_env = dict(run_env)
        cmd_env["ORC_REGEN_FILES"] = "\n".join(matched_for_group)
        cmd_env["ORC_REGEN_UNMERGED"] = "\n".join(unmerged_for_group)
        pattern_label = ", ".join(rule["pattern"] for rule in group_rules)
        try:
            proc = run_command_with_timeout(
                [shell, "-c", cmd],
                cwd=checkout,
                env=cmd_env,
                stdin=subprocess.DEVNULL,
                timeout=group_timeout,
            )
        except subprocess.TimeoutExpired:
            return False, [], f"generated file command timed out for {pattern_label}: {cmd}"
        except OSError as exc:
            return False, [], f"generated file command could not run for {pattern_label}: {exc}"
        if proc.returncode != 0:
            lines = [ln.strip() for ln in (proc.stderr or proc.stdout or "").splitlines() if ln.strip()]
            detail = lines[-1] if lines else f"exit {proc.returncode}"
            return False, [], f"generated file command failed for {pattern_label}: {detail}"

    patterns = [glob_regex(rule["pattern"]) for rule in rules_to_run]
    worktree_dirty = {
        path for path in _worktree_dirty_and_untracked(checkout)
        if any(rx.match(path) for rx in patterns)
    }
    cached_dirty = {
        path for path in _cached_dirty(checkout)
        if any(rx.match(path) for rx in patterns)
    }
    if worktree_dirty:
        add_res = run_git(checkout, "add", "-A", "--", *sorted(worktree_dirty))
        if add_res is None or add_res.returncode != 0:
            detail = (add_res.stderr or add_res.stdout).strip() if add_res else "git add failed"
            return False, [], f"could not stage regenerated files: {detail}"
    remaining = [p for p in unmerged_paths(checkout) if any(rx.match(p) for rx in patterns)]
    if remaining:
        return False, [], f"generated files remain unmerged: {', '.join(remaining[:5])}"
    reported = sorted(unmerged_set | worktree_dirty | cached_dirty)
    return True, reported, None


def settle_generated_conflicts(checkout: str | Path, config_dir: str | None = None) -> dict:
    """Settle the generated files a plain Git merge, rebase, cherry-pick or
    revert stopped on, with the rules the repository declares, and stage them.

    Files written by hand are never touched. While one still conflicts nothing
    is built, because the generated files come from it. state is ``clean``,
    ``conflicted`` (with the hand-written ``files``), ``settled`` or ``error``."""
    rules = repo_generated_rules(checkout, config_dir=config_dir)
    if not rules:
        main_repo = canonical_repo(checkout)
        rules = repo_generated_rules(main_repo, config_dir=config_dir)
    operation = incoming_operation(checkout)
    result = {"operation": operation[1] if operation else None}
    generated, by_hand, triggered = partition_generated_paths(unmerged_paths(checkout), rules)
    if by_hand:
        return {**result, "state": "conflicted", "files": by_hand, "regenerableFiles": generated}
    if not generated:
        return {**result, "state": "clean"}
    if not operation:
        # A squash merge, `cherry-pick -n` or stash leaves no name for the
        # other side, so a build would drop what that side added.
        return {**result, "state": "error", "error": "Git does not say which commit these conflicts come from "
                "(a squash merge, `cherry-pick --no-commit` or a stash), so nothing was changed. "
                "Use a plain merge, rebase or cherry-pick instead."}
    saved = _saved_conflicts(checkout, generated)
    ok, regenerated, error = regenerate_in_checkout(checkout, triggered, generated)
    if not ok:
        # Left staged, one side's copy would pass for a settled file next time.
        _restore_conflicts(checkout, saved)
        return {**result, "state": "error", "error": error}
    return {**result, "state": "settled", "regeneratedFiles": regenerated}


INTERACTION_SNAPSHOTS = ("base", "A", "B", "A+B")


def interaction_verdict(trees: dict, test: dict, cells: list[dict]) -> dict:
    """Judge two fresh runs of a frozen test with one terminal assertion.

    Compare observations within each snapshot. A passing A can behave differently
    from a passing base, but neither may change between runs.
    """
    incomplete = {"state": "inconclusive", "reason": "Missing or mismatched replay evidence"}
    if (set(trees) != set(INTERACTION_SNAPSHOTS)
            or not all(isinstance(t, str) and SHA_RE.fullmatch(t) for t in trees.values())
            or len(set(trees.values())) != 4 or len(cells) != 8
            or type(test.get("steps")) is not int or test["steps"] < 1
            or type(test.get("seed")) is not int
            or not all(isinstance(test.get(k), str) and test[k] for k in ("digest", "runner", "assertion"))):
        return incomplete

    seen = set()
    observations = {}
    expected = None
    for cell in cells:
        name, repeat = cell.get("snapshot"), cell.get("round")
        if (name not in INTERACTION_SNAPSHOTS or cell.get("tree") != trees[name]
                or type(repeat) is not int or repeat not in (1, 2) or (name, repeat) in seen
                or cell.get("test") != test or type(cell.get("assertions")) is not int
                or cell["assertions"] != 1 or cell.get("status") not in ("pass", "fail")
                or not cell.get("expected") or not cell.get("actual")):
            return incomplete
        seen.add((name, repeat))
        if expected is None:
            expected = cell["expected"]
        if cell["expected"] != expected:
            return incomplete
        observation = (cell["status"], cell["actual"])
        if name in observations and observations[name] != observation:
            return {"state": "inconclusive", "reason": f"{name} changed between replays"}
        observations[name] = observation

    failed = [name for name in INTERACTION_SNAPSHOTS if observations[name][0] == "fail"]
    if failed == ["A+B"]:
        return {"state": "warning", "reason": "The same assertion failed twice only on A+B"}
    if failed:
        return {"state": "non-unique", "reason": "Failure on " + ", ".join(failed)}
    return {"state": "clear", "reason": "All eight checks passed"}


def trial_merge(
    repo: str | Path | None,
    source_head: str | None,
    *,
    target_branch: str | None = None,
    target_head: str | None = None,
    config_dir: str | None = None,
) -> dict:
    """Non-mutating `git merge-tree` check of `source_head` into `main`, or
    into `target_branch`, at its local tip unless `target_head` names another
    commit, such as origin's."""
    empty = {
        "conflictsWithMain": False,
        "conflictFiles": [],
        "regeneratedFiles": [],
        "targetBranch": target_branch,
        "targetHead": None,
    }
    real_repo = canonical_repo(repo)
    if not real_repo or not source_head:
        return empty
    if target_branch:
        branch = target_branch
        target_head = target_head or ref_sha(real_repo, f"refs/heads/{branch}")
    else:
        branch, target_head = default_branch_head(real_repo)
    if not branch:
        return empty
    if not target_head:
        return {**empty, "targetBranch": branch, "targetHead": target_head}
    rules = repo_generated_rules(real_repo, config_dir=config_dir)
    r_digest = rules_digest(rules)
    raw_source = source_head.strip() if isinstance(source_head, str) else ""
    if SHA_RE.fullmatch(raw_source):
        cache_key = (real_repo, target_head, raw_source.lower(), r_digest)
        with _CACHE_LOCK:
            cached = _TRIAL_MERGE_CACHE.get(cache_key)
            if cached is not None:
                _TRIAL_MERGE_CACHE.move_to_end(cache_key)
                return {**cached, "targetBranch": branch}

    resolved_source = ref_sha(real_repo, source_head)
    if not resolved_source:
        return {**empty, "targetBranch": branch, "targetHead": target_head}
    cache_key = (real_repo, target_head, resolved_source.lower(), r_digest)
    if resolved_source.lower() != raw_source.lower():
        with _CACHE_LOCK:
            cached = _TRIAL_MERGE_CACHE.get(cache_key)
            if cached is not None:
                _TRIAL_MERGE_CACHE.move_to_end(cache_key)
                return {**cached, "targetBranch": branch}

    if is_ancestor(real_repo, resolved_source, target_head):
        verdict = {
            "conflictsWithMain": False,
            "conflictFiles": [],
            "regeneratedFiles": [],
            "targetBranch": branch,
            "targetHead": target_head,
            "contained": True,
        }
        with _CACHE_LOCK:
            _TRIAL_MERGE_CACHE[cache_key] = dict(verdict)
            while len(_TRIAL_MERGE_CACHE) > TRIAL_CACHE_LIMIT:
                _TRIAL_MERGE_CACHE.popitem(last=False)
        return verdict

    res = run_git(
        real_repo,
        "merge-tree",
        "--write-tree",
        "--name-only",
        "--no-messages",
        target_head,
        resolved_source,
        readonly=True,
    )
    if res is None or res.returncode not in (0, 1):
        return {**empty, "targetBranch": branch, "targetHead": target_head}
    raw_conflicts = [line for line in res.stdout.splitlines()[1:] if line] if res.returncode == 1 else []
    regenerated, blocking, _ = partition_generated_paths(raw_conflicts, rules)
    verdict = {
        "conflictsWithMain": bool(blocking),
        "conflictFiles": blocking,
        "regeneratedFiles": regenerated,
        "targetBranch": branch,
        "targetHead": target_head,
    }
    with _CACHE_LOCK:
        _TRIAL_MERGE_CACHE[cache_key] = dict(verdict)
        while len(_TRIAL_MERGE_CACHE) > TRIAL_CACHE_LIMIT:
            _TRIAL_MERGE_CACHE.popitem(last=False)
    return verdict


def _read_json_dict(path: Path) -> dict | None:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return data if isinstance(data, dict) else None


@contextlib.contextmanager
def run_repo_lock(runs_dir: Path, main_repo: str | None, timeout: float = 30.0):
    identity = canonical_repo(main_repo) or "unknown"
    digest = hashlib.sha256(identity.encode()).hexdigest()[:16]
    lock_file = runs_dir / f".merge-parent-{digest}.lock"
    runs_dir.mkdir(parents=True, exist_ok=True)
    with lock_file.open("a+") as handle:
        deadline = time.monotonic() + timeout
        while True:
            try:
                fcntl.flock(handle.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
                break
            except BlockingIOError as exc:
                if time.monotonic() >= deadline:
                    raise RuntimeError("another repository operation is holding the lock") from exc
                time.sleep(0.1)
        try:
            yield
        finally:
            fcntl.flock(handle.fileno(), fcntl.LOCK_UN)


def update_meta_base(meta: dict, new_base: str, main_repo: str) -> None:
    meta["buildBaseCommit"] = new_base
    meta.pop("buildMergeConflict", None)
    meta.pop("buildSyncNotifiedCommit", None)
    if meta.get("parentBranch"):
        # The run stops building on its parent once the parent lands on main,
        # not when it merges the parent's own new commits.
        parent_sha = ref_sha(main_repo, f"refs/heads/{meta['parentBranch']}")
        _main_branch, main_head = merge_target_head(main_repo, meta)
        if not parent_sha or (main_head and is_ancestor(main_repo, parent_sha, main_head)
                              and is_ancestor(main_repo, parent_sha, new_base)):
            meta.pop("parentBranch", None)
    repos = meta.get("repositories")
    if isinstance(repos, list):
        for entry in repos:
            if not isinstance(entry, dict):
                continue
            entry_main = canonical_repo(entry.get("mainRepoPath") or entry.get("repoPath"))
            if (entry.get("primary") is True or entry_main == main_repo) and entry.get("buildBaseCommit"):
                entry["buildBaseCommit"] = new_base


def git_op_in_progress(checkout: str) -> str | None:
    res = run_git(checkout, "rev-parse", "--git-dir", readonly=True)
    if res is None or res.returncode != 0:
        return "git-unavailable"
    git_dir = res.stdout.strip()
    if not os.path.isabs(git_dir):
        git_dir = os.path.join(checkout, git_dir)
    if os.path.exists(os.path.join(git_dir, "index.lock")):
        return "index-locked"
    if os.path.exists(os.path.join(git_dir, "MERGE_HEAD")):
        return "merge-in-progress"
    for marker in ("rebase-merge", "rebase-apply", "CHERRY_PICK_HEAD", "REVERT_HEAD"):
        if os.path.exists(os.path.join(git_dir, marker)):
            return marker
    return None


LANDED_RUN_STATUSES = ("merged", "merged-to-parent", "complete")


def stack_parents(runs_dir: Path, meta: dict, main_repo: str, main_head: str) -> list[dict]:
    """The runs a stacked run builds on, as `stackedOn` (a plan step stacked
    on the steps it waits on) or `basedOnRun` (Build on) records them, each
    with its branch tip and whether that has landed on main."""
    rows = meta.get("stackedOn")
    based_on = meta.get("basedOnRun")
    if not isinstance(rows, list) or not rows:
        rows = [based_on] if isinstance(based_on, dict) else []
    parents = []
    for row in rows:
        if not isinstance(row, dict) or not isinstance(row.get("branch"), str) or not row["branch"].strip():
            continue
        tip = ref_sha(main_repo, f"refs/heads/{row['branch'].strip()}")
        run_id = row.get("runId")
        parent = _read_json_dict(runs_dir / run_id / "meta.json") if (
            isinstance(run_id, str) and run_relationships.valid_run_id(run_id)) else None
        # A parent squash-merged on GitHub, or whose branch was deleted once it
        # merged, has landed too.
        merged = bool(parent) and (parent.get("status") in ("merged", "merged-to-parent")
                                   or parent.get("prState") == "merged")
        if tip:
            landed = merged or is_ancestor(main_repo, tip, main_head)
        else:
            # One deleted unmerged has nothing more to bring in either.
            landed = not parent or merged or parent.get("status") in LANDED_RUN_STATUSES
        parents.append({"runId": row.get("runId"), "branch": row["branch"].strip(),
                        "tip": tip, "landed": landed})
    return parents


def stack_base_commit(worktree: str, build_base: str, tip: str, branch: str) -> str | None:
    """The base a stacked run takes when it brings in a parent's new commits:
    the parent's tip when the run's base is behind it, else a merge of the two
    made without a checkout (a run stacked on two steps starts from one)."""
    if is_ancestor(worktree, build_base, tip):
        return tip
    tree = run_git(worktree, "merge-tree", "--write-tree", build_base, tip, readonly=True)
    if tree is None or tree.returncode != 0 or not tree.stdout.split():
        return None
    commit = run_git(worktree, "commit-tree", tree.stdout.split()[0], "-p", build_base, "-p", tip,
                     "-m", f"chore: bring {branch} ({tip[:7]}) into the stack base")
    sha = commit.stdout.strip().lower() if commit is not None and commit.returncode == 0 else ""
    return sha if SHA_RE.fullmatch(sha) else None


def _abort_regeneration(checkout: str | Path, paths: list[str]) -> None:
    """Abort a merge whose generated-file command failed. Git refuses to while
    a file the command wrote differs from the index, so `paths` go back to
    HEAD's copy first."""
    for path in paths:
        restored = run_git(checkout, "checkout", "HEAD", "--", path)
        if restored is None or restored.returncode != 0:
            run_git(checkout, "rm", "-qf", "--ignore-unmatch", "--", path)
    run_git(checkout, "merge", "--abort")


def merge_commit_into_checkout(checkout: str | Path, commit: str, message: str,
                               shared_files: list[str], rules: list[dict]) -> dict:
    """Merge `commit` into a clean checkout as one merge commit, running the
    project's generated-file commands for the `shared_files` both sides
    changed. state is ``merged`` (with its `head`), ``conflicted``, which
    leaves the merge open for the caller to hand over or abort, or ``error``,
    which leaves the checkout as it was."""
    result = run_git(checkout, "merge", "--no-ff", "--no-commit", commit)
    if result is None:
        run_git(checkout, "merge", "--abort")
        return {"state": "error", "error": "git merge could not run"}
    unmerged_gen, unmerged_code, triggered = partition_generated_paths(unmerged_paths(checkout), rules)
    if unmerged_code:
        return {"state": "conflicted", "files": unmerged_code, "regenerableFiles": unmerged_gen}
    if result.returncode != 0 and not unmerged_gen:
        # Untracked file collisions fail git merge before writing MERGE_HEAD or unmerged entries.
        run_git(checkout, "merge", "--abort")
        return {"state": "error", "error": (result.stderr or result.stdout).strip()}
    both_gen, _both_code, both_rules = partition_generated_paths(shared_files, rules)
    triggered += [rule for rule in both_rules if rule not in triggered]
    regenerated: list[str] = []
    if triggered:
        ok, regenerated, error = regenerate_in_checkout(
            checkout, triggered, unmerged_gen, matched_paths=both_gen + unmerged_gen)
        if not ok:
            _abort_regeneration(checkout, both_gen + unmerged_gen)
            return {"state": "error", "error": error}
    committed = run_git(checkout, "commit", "-m", message, "--no-verify")
    if committed is None or committed.returncode != 0:
        # Merging into an identical tree rejects plain commit without --allow-empty,
        # which is still needed so the merged commit becomes an ancestor of HEAD.
        committed = run_git(checkout, "commit", "--allow-empty", "-m", message, "--no-verify")
    if committed is None or committed.returncode != 0:
        detail = (committed.stderr or committed.stdout).strip() if committed else "git commit failed"
        run_git(checkout, "merge", "--abort")
        return {"state": "error", "error": detail}
    return {"state": "merged", "head": ref_sha(checkout, "HEAD"), "regeneratedFiles": regenerated}


def sync_worktree_with_main(
    run_dir: str | Path,
    *,
    leave_conflicts: bool = True,
    config_dir: str | None = None,
    use_lock: bool = True,
) -> dict:
    """Merge the default branch into a live Build worktree, or one waiting at
    local Ship review, when `main` has moved, regenerate configured generated
    files, and reset `buildBaseCommit`."""
    run_path = Path(run_dir).expanduser().resolve()
    meta_path = run_path / "meta.json"
    meta = _read_json_dict(meta_path)
    if not meta:
        return {"state": "skipped", "reason": "run metadata unavailable"}

    lock_cm = run_repo_lock(run_path.parent, meta.get("mainRepoPath")) if use_lock else contextlib.nullcontext()
    with lock_cm:
        meta = _read_json_dict(meta_path)
        if not meta:
            return {"state": "skipped", "reason": "run metadata unavailable"}
        if run_lifecycle.continuation_locked(meta):
            return {"state": "skipped", "reason": "linked build transfer"}
        # At local Ship review the merge moves the branch past the review's
        # proof, and orc-ui then has the session re-verify (ship_reverify). A
        # run held for more work there (bin/orc-ship-hold) reopens it itself.
        in_build = meta.get("phase") == "build" and meta.get("status") in ("running", "escalated")
        at_review = meta.get("phase") == "ship-review" and (
            meta.get("status") == "awaiting-gate"
            or meta.get("status") == "escalated" and isinstance(meta.get("shipHold"), dict))
        # A conflicted Merge to main is cleared by taking main in here; the
        # helper then retires the conflict (bin/orc-merge-main --clear-conflict).
        held_by_conflict = (meta.get("phase") in run_lifecycle.SHIP_GATE_PHASES
                            and meta.get("status") == "escalated"
                            and isinstance(meta.get("mergeConflict"), dict)
                            and meta["mergeConflict"].get("target") == "main")
        if not (in_build or at_review or held_by_conflict):
            return {"state": "skipped", "reason": "run is not in Build or Ship review"}
        meta = run_lifecycle.Snapshot(meta)
        main_repo = canonical_repo(meta.get("mainRepoPath"))
        worktree = canonical_repo(meta.get("repoPath"))
        branch = meta.get("branch")
        if not main_repo or not worktree or main_repo == worktree:
            return {"state": "skipped", "reason": "run has no separate Build worktree"}
        if not isinstance(branch, str) or not branch.strip():
            return {"state": "skipped", "reason": "run has no branch"}

        cur_branch_res = run_git(worktree, "symbolic-ref", "--quiet", "--short", "HEAD", readonly=True)
        if cur_branch_res is None or cur_branch_res.returncode != 0 or cur_branch_res.stdout.strip() != branch:
            return {"state": "skipped", "reason": "worktree is not on recorded branch"}

        # "main" below is the branch the run merges into: the default branch,
        # or the run's or project's pinned merge branch.
        main_branch, main_head = merge_target_head(main_repo, meta, config_dir)
        worktree_head = ref_sha(worktree, "HEAD")
        build_base = meta.get("buildBaseCommit")
        if not main_branch or not main_head or not worktree_head or not (isinstance(build_base, str) and SHA_RE.fullmatch(build_base)):
            return {"state": "skipped", "reason": "git heads unavailable"}

        git_op = git_op_in_progress(worktree)
        if git_op == "index-locked":
            return {"state": "busy", "reason": "git index is locked"}
        if git_op == "merge-in-progress":
            conflict_files = unmerged_paths(worktree)
            rules = repo_generated_rules(main_repo, config_dir=config_dir)
            unmerged_gen, unmerged_code, unmerged_rules = partition_generated_paths(conflict_files, rules)
            merge_head = ref_sha(worktree, "MERGE_HEAD")
            if not unmerged_code and merge_head and is_ancestor(worktree, build_base, merge_head):
                both = both_sides_changed_files(worktree, "HEAD", merge_head)
                both_gen, _both_code, both_rules = partition_generated_paths(both, rules)
                triggered = list(unmerged_rules)
                for rule in both_rules:
                    if rule not in triggered:
                        triggered.append(rule)
                regenerated: list[str] = []
                if triggered:
                    ok, regenerated, err = regenerate_in_checkout(
                        worktree, triggered, unmerged_gen, matched_paths=both_gen + unmerged_gen
                    )
                    if not ok:
                        return {"state": "error", "error": err}
                msg = f"chore: merge {main_branch} ({merge_head[:7]}) into {branch}"
                commit_res = run_git(worktree, "commit", "-m", msg, "--no-verify")
                if commit_res is None or commit_res.returncode != 0:
                    commit_res = run_git(worktree, "commit", "--allow-empty", "-m", msg, "--no-verify")
                if commit_res is None or commit_res.returncode != 0:
                    detail = (commit_res.stderr or commit_res.stdout).strip() if commit_res else "git commit failed"
                    return {"state": "error", "error": detail}
                new_base = main_head if merge_head == main_head else merge_head
                old_base = build_base
                update_meta_base(meta, new_base, main_repo)
                run_lifecycle.write_meta(meta_path, meta, caller="sync worktree")
                return {
                    "state": "synced",
                    "fastForward": False,
                    "targetBranch": main_branch,
                    "oldBase": old_base,
                    "newBase": new_base,
                    "head": ref_sha(worktree, "HEAD") or worktree_head,
                    "sharedFiles": [],
                    "regeneratedFiles": regenerated,
                }
            return {
                "state": "conflict-in-progress",
                "targetBranch": main_branch,
                "targetHead": merge_head or main_head,
                "files": unmerged_code,
                "regenerableFiles": unmerged_gen,
            }
        if git_op:
            return {"state": "busy", "reason": f"git operation in progress ({git_op})"}

        if build_base == main_head:
            changed = False
            if meta.pop("buildMergeConflict", None) is not None:
                changed = True
            if meta.pop("buildSyncNotifiedCommit", None) is not None:
                changed = True
            if changed:
                run_lifecycle.write_meta(meta_path, meta, caller="sync worktree")
            return {"state": "up-to-date", "base": build_base, "head": worktree_head}

        # Stacked runs (Build on, or a plan step stacked on the step it waits
        # on) bring in their parent's new commits until the parent lands on
        # `main`, then merge `main` like any other run.
        target_branch, target_head, new_base = main_branch, main_head, main_head
        if not is_ancestor(worktree, build_base, main_head):
            parents = stack_parents(run_path.parent, meta, main_repo, main_head)
            if not parents or not all(parent["landed"] for parent in parents):
                moved = next((parent for parent in parents
                              if not parent["landed"] and parent["tip"]
                              and not is_ancestor(worktree, parent["tip"], worktree_head)), None)
                stack_base = moved and stack_base_commit(
                    worktree, build_base, moved["tip"], moved["branch"])
                if not stack_base:
                    return {"state": "waiting-parent-branch", "base": build_base, "mainHead": main_head}
                target_branch, target_head, new_base = moved["branch"], moved["tip"], stack_base

        # Settling a Build merge conflict manually commits the merge before re-running sync.
        if (new_base == main_head and is_ancestor(worktree, main_head, worktree_head)
                and worktree_head != build_base):
            old_base = build_base
            update_meta_base(meta, main_head, main_repo)
            run_lifecycle.write_meta(meta_path, meta, caller="sync worktree")
            return {
                "state": "reset-base",
                "targetBranch": main_branch,
                "oldBase": old_base,
                "newBase": main_head,
                "head": worktree_head,
                "sharedFiles": [],
                "regeneratedFiles": [],
            }

        main_changed_res = run_git(worktree, "diff", "--name-only", f"{build_base}..{new_base}", readonly=True)
        main_changed = {line for line in (main_changed_res.stdout.splitlines() if main_changed_res and main_changed_res.returncode == 0 else []) if line}
        run_changed_res = run_git(worktree, "diff", "--name-only", f"{build_base}..{worktree_head}", readonly=True)
        run_changed = {line for line in (run_changed_res.stdout.splitlines() if run_changed_res and run_changed_res.returncode == 0 else []) if line}
        shared_files = sorted(main_changed & run_changed)

        dirty = set(dirty_and_untracked(worktree))
        dirty_overlap = sorted(dirty & main_changed)
        if dirty_overlap:
            return {
                "state": "dirty-overlap",
                "targetBranch": target_branch,
                "targetHead": target_head,
                "files": dirty_overlap,
            }

        old_base = build_base
        old_head = worktree_head
        if worktree_head == build_base:
            ff = run_git(worktree, "merge", "--ff-only", "--quiet", new_base)
            if ff is None or ff.returncode != 0:
                detail = (ff.stderr or ff.stdout).strip() if ff else "fast-forward failed"
                return {"state": "error", "error": detail}
            update_meta_base(meta, new_base, main_repo)
            run_lifecycle.write_meta(meta_path, meta, caller="sync worktree")
            return {
                "state": "synced",
                "fastForward": True,
                "targetBranch": target_branch,
                "oldBase": old_base,
                "newBase": new_base,
                "oldHead": old_head,
                "head": new_base,
                "sharedFiles": [],
                "regeneratedFiles": [],
            }

        rules = repo_generated_rules(main_repo, config_dir=config_dir)
        merged = merge_commit_into_checkout(
            worktree, new_base, f"chore: merge {target_branch} ({target_head[:7]}) into {branch}",
            shared_files, rules)
        if merged["state"] == "error":
            return merged
        if merged["state"] == "merged":
            update_meta_base(meta, new_base, main_repo)
            run_lifecycle.write_meta(meta_path, meta, caller="sync worktree")
            both_gen = set(partition_generated_paths(shared_files, rules)[0])
            return {
                "state": "synced",
                "fastForward": False,
                "targetBranch": target_branch,
                "oldBase": old_base,
                "newBase": new_base,
                "oldHead": old_head,
                "head": merged["head"],
                "sharedFiles": [f for f in shared_files if f not in both_gen],
                "regeneratedFiles": merged["regeneratedFiles"],
            }
        unmerged_code, unmerged_gen = merged["files"], merged["regenerableFiles"]

        if not leave_conflicts:
            run_git(worktree, "merge", "--abort")
            return {
                "state": "conflicted",
                "aborted": True,
                "targetBranch": target_branch,
                "targetHead": target_head,
                "files": unmerged_code,
                "regenerableFiles": unmerged_gen,
            }

        conflict_record = {
            "target": target_branch,
            "targetHead": target_head,
            "files": unmerged_code,
            "regenerableFiles": unmerged_gen,
            "detectedAt": now_iso(),
        }
        meta["buildMergeConflict"] = conflict_record
        run_lifecycle.write_meta(meta_path, meta, caller="sync worktree")
        return {
            "state": "conflicted",
            "aborted": False,
            "targetBranch": target_branch,
            "targetHead": target_head,
            "files": unmerged_code,
            "regenerableFiles": unmerged_gen,
        }
