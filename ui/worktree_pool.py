"""APFS copy-on-write worktree pool, ignored-asset seeding, and git acceleration.

Stdlib-only module shared by bin/orc-worktree, ui/serve.py, ui/orchestration.py,
ui/worktree_servers.py, ui/git_worktrees.py, and ui/worktree_monitor.py.
"""

from __future__ import annotations

from contextlib import contextmanager
import ctypes
import fcntl
from functools import cache
import json
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import sys
import tempfile
import threading
import time

import merge_target
import project_settings
import project_setup

POOL_DIR_NAME = ".orc-pool"
POOL_ADMIN_PREFIX = "orc-pool-"
REPO_CONFIG_FILE = ".orc-worktree.json"

LARGE_REPO_INDEX_BYTES = 256 * 1024
LARGE_REPO_PACK_BYTES = 256 * 1024 * 1024
STALE_TEMP_SECONDS = 600
COMMIT_GRAPH_MAX_AGE_SECONDS = 3600

_GIT_ACCEL_STAMP = ".git-accel-done"
_GIT_ACCEL_VERSION = "1"
_COW_LOCK = threading.Lock()
_COW_SUPPORT_CACHE: dict[int, bool] = {}

sanitize_seed_paths = project_settings.sanitize_seed_paths


def _env_flag(name: str) -> bool | None:
    raw = os.environ.get(name)
    if raw is None:
        return None
    normalized = raw.strip().lower()
    if normalized in ("0", "false", "no", "off"):
        return False
    if normalized in ("1", "true", "yes", "on"):
        return True
    return None


@cache
def _darwin_clonefile():
    if sys.platform != "darwin":
        return None
    try:
        libc = ctypes.CDLL("/usr/lib/libSystem.B.dylib", use_errno=True)
        fn = libc.clonefile
    except (OSError, AttributeError):
        return None
    fn.argtypes = [ctypes.c_char_p, ctypes.c_char_p, ctypes.c_uint32]
    fn.restype = ctypes.c_int
    return fn


def clonefile_apfs(source: Path, destination: Path) -> bool:
    """Copy-on-write clone on APFS (flags=0 follows a top-level symlink while
    preserving inner symlinks to match shutil.copytree(..., symlinks=True)).
    Returns False when APFS cloning is disabled or unavailable."""
    if _env_flag("ORC_WORKTREE_COW") is False:
        return False
    fn = _darwin_clonefile()
    if fn is None:
        return False
    try:
        return fn(os.fsencode(source), os.fsencode(destination), 0) == 0
    except OSError:
        return False


def _existing_ancestor(directory: Path) -> Path:
    candidate = Path(os.path.abspath(str(directory)))
    while not candidate.exists():
        parent = candidate.parent
        if parent == candidate:
            return candidate
        candidate = parent
    return candidate


def cow_supported(directory: Path) -> bool:
    """Return True if APFS clonefile(2) works on the filesystem holding `directory`."""
    if _env_flag("ORC_WORKTREE_COW") is False:
        return False
    if _darwin_clonefile() is None:
        return False
    probe_dir = _existing_ancestor(directory)
    try:
        dev = probe_dir.stat().st_dev
    except OSError:
        return False
    with _COW_LOCK:
        cached = _COW_SUPPORT_CACHE.get(dev)
    if cached is not None:
        return cached
    supported = False
    src_path: Path | None = None
    dst_path: Path | None = None
    try:
        fd, src_raw = tempfile.mkstemp(prefix=".orc-cow-probe-", dir=probe_dir)
        os.close(fd)
        src_path = Path(src_raw)
        dst_path = probe_dir / (".orc-cow-probe-dst-%s" % secrets.token_hex(6))
        supported = clonefile_apfs(src_path, dst_path)
    except OSError:
        supported = False
    finally:
        if dst_path is not None:
            dst_path.unlink(missing_ok=True)
        if src_path is not None:
            src_path.unlink(missing_ok=True)
    with _COW_LOCK:
        _COW_SUPPORT_CACHE[dev] = supported
    return supported


def _resolved_path(raw: Path | str) -> Path:
    text = os.path.expanduser(os.fspath(raw))
    try:
        return Path(text).resolve()
    except OSError:
        return Path(os.path.abspath(text))


def managed_worktrees_root(repo: Path) -> Path:
    resolved = _resolved_path(repo)
    return (resolved.parent / (resolved.name + "-worktrees")).resolve()


def pool_root(repo: Path) -> Path:
    return managed_worktrees_root(repo) / POOL_DIR_NAME


def is_pool_path(path: Path | str, repo: Path | None = None) -> bool:
    """True when `path` is inside Orc's internal `.orc-pool` directory."""
    try:
        target = _resolved_path(path)
    except (OSError, ValueError):
        return False
    if repo is not None:
        root = pool_root(repo)
        return target == root or root in target.parents
    parts = target.parts
    for idx, part in enumerate(parts):
        if part == POOL_DIR_NAME and idx > 0 and parts[idx - 1].endswith("-worktrees"):
            return True
    return False


def is_pool_admin_name(name: str) -> bool:
    return isinstance(name, str) and name.startswith(POOL_ADMIN_PREFIX)


def _run_git(
    cwd: Path,
    *args: str,
    check: bool = True,
    readonly: bool = False,
    timeout: int = 120,
    disable_fsmonitor: bool = False,
) -> subprocess.CompletedProcess:
    env = project_setup.git_env()
    if readonly:
        env["GIT_OPTIONAL_LOCKS"] = "0"
    cmd = ["git", "-C", str(cwd)]
    if disable_fsmonitor:
        cmd.extend(["-c", "core.fsmonitor=false"])
    cmd.extend(args)
    return subprocess.run(
        cmd,
        text=True,
        capture_output=True,
        check=check,
        timeout=timeout,
        env=env,
    )


def _ref_commit(repo: Path, ref: str) -> str | None:
    res = _run_git(
        repo, "rev-parse", "--verify", "--quiet", "%s^{commit}" % ref,
        check=False, readonly=True, timeout=15,
    )
    return res.stdout.strip() if res.returncode == 0 and res.stdout.strip() else None


def read_repo_worktree_file(repo: Path) -> dict:
    path = Path(repo) / REPO_CONFIG_FILE
    try:
        if not path.is_file():
            return {}
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def is_large_repo(repo: Path) -> bool:
    """Fast O(1) stat check for repositories large enough to benefit from pooling."""
    git_dir = Path(repo) / ".git"
    try:
        if (git_dir / "index").stat().st_size >= LARGE_REPO_INDEX_BYTES:
            return True
    except OSError:
        pass
    pack_dir = git_dir / "objects" / "pack"
    try:
        total_pack = 0
        with os.scandir(pack_dir) as entries:
            for entry in entries:
                if entry.name.endswith(".pack"):
                    total_pack += entry.stat().st_size
                    if total_pack >= LARGE_REPO_PACK_BYTES:
                        return True
    except OSError:
        pass
    return False


def _config_file_path() -> Path:
    override = os.environ.get("ORC_CONFIG_PATH")
    if override:
        return Path(os.path.expanduser(override))
    cfg_dir = os.environ.get("ORC_CONFIG_DIR")
    if cfg_dir:
        return Path(os.path.expanduser(cfg_dir)) / "config.json"
    return Path.home() / ".orc" / "config.json"


def _load_config(config: dict | None) -> dict:
    if isinstance(config, dict):
        return config
    path = _config_file_path()
    try:
        loaded = json.loads(path.read_text(encoding="utf-8"))
        return loaded if isinstance(loaded, dict) else {}
    except (OSError, ValueError):
        return {}


def _repo_config_entry(repo: Path, config: dict) -> dict:
    repos = config.get("repos")
    if not isinstance(repos, dict):
        return {}
    target = str(_resolved_path(repo))
    merged: dict = {}
    for key, value in repos.items():
        if not isinstance(key, str) or not isinstance(value, dict):
            continue
        try:
            if os.path.realpath(os.path.expanduser(key)) == target:
                merged.update(value)
        except OSError:
            continue
    return merged


def _explicit_pool_flag(value: object) -> bool | None:
    if isinstance(value, bool):
        return value
    if isinstance(value, dict) and isinstance(value.get("enabled"), bool):
        return value["enabled"]
    return None


def pool_config(repo: Path, config: dict | None = None) -> dict:
    """Resolve effective pool, git-acceleration, and seed-path settings for `repo`."""
    resolved_repo = _resolved_path(repo)
    loaded = _load_config(config)
    repo_file = read_repo_worktree_file(resolved_repo)
    repo_entry = _repo_config_entry(resolved_repo, loaded)

    seed_paths = sanitize_seed_paths(
        list(repo_file.get("seedPaths") or [])
        + list(repo_entry.get("worktreeSeedPaths") or [])
    )
    large = is_large_repo(resolved_repo)

    enabled_override = _env_flag("ORC_WORKTREE_POOL")
    global_wt = loaded.get("worktree")
    global_disabled = isinstance(global_wt, dict) and global_wt.get("pool") is False
    entry_pool = _explicit_pool_flag(repo_entry.get("worktreePool"))
    file_pool = _explicit_pool_flag(repo_file.get("pool"))

    if enabled_override is not None:
        enabled = enabled_override
    elif global_disabled:
        enabled = False
    elif entry_pool is not None:
        enabled = entry_pool
    elif file_pool is not None:
        enabled = file_pool
    else:
        enabled = bool(seed_paths) or large

    accel_override = _env_flag("ORC_GIT_ACCELERATION")
    entry_accel = repo_entry.get("gitAcceleration") if isinstance(repo_entry.get("gitAcceleration"), bool) else None
    file_accel = repo_file.get("gitAcceleration") if isinstance(repo_file.get("gitAcceleration"), bool) else None
    if accel_override is not None:
        git_accel = accel_override
    elif entry_accel is not None:
        git_accel = entry_accel
    elif file_accel is not None:
        git_accel = file_accel
    else:
        git_accel = enabled or large

    return {
        "enabled": enabled,
        "gitAcceleration": git_accel,
        "seedPaths": seed_paths,
        "large": large,
    }


def should_fast_release(repo: Path, config: dict | None = None) -> bool:
    cfg = pool_config(repo, config)
    return bool(cfg["enabled"] or cfg["large"])


def _commit_graph_needs_refresh(repo: Path, force: bool) -> bool:
    if force:
        return True
    info_dir = Path(repo) / ".git" / "objects" / "info"
    candidates = [
        info_dir / "commit-graph",
        info_dir / "commit-graphs" / "commit-graph-chain",
    ]
    mtimes: list[float] = []
    for candidate in candidates:
        try:
            mtimes.append(candidate.stat().st_mtime)
        except OSError:
            continue
    if not mtimes:
        return True
    newest = max(mtimes)
    if time.time() - newest > COMMIT_GRAPH_MAX_AGE_SECONDS:
        return True
    for ref_file in (Path(repo) / ".git" / "HEAD", Path(repo) / ".git" / "packed-refs"):
        try:
            if ref_file.stat().st_mtime > newest + 5:
                return True
        except OSError:
            continue
    return False


def ensure_git_acceleration(
    repo: Path,
    *,
    write_commit_graph: bool = False,
    config: dict | None = None,
    force_commit_graph: bool = False,
) -> dict:
    """Enable local git speedups without overwriting explicit user choices."""
    resolved_repo = _resolved_path(repo)
    cfg = pool_config(resolved_repo, config)
    if not cfg["gitAcceleration"]:
        return {"applied": False, "reason": "disabled", "set": [], "commitGraph": False}

    root = pool_root(resolved_repo)
    stamp = root / _GIT_ACCEL_STAMP
    if not write_commit_graph and not force_commit_graph and stamp.is_file():
        return {"applied": False, "reason": "cached", "set": [], "commitGraph": False}

    desired: list[tuple[str, str]] = []
    if sys.platform in ("darwin", "win32"):
        desired.append(("core.fsmonitor", "true"))
    desired.extend([
        ("core.untrackedCache", "true"),
        ("core.commitGraph", "true"),
        ("fetch.writeCommitGraph", "true"),
        ("gc.writeCommitGraph", "true"),
    ])

    applied: list[str] = []
    for key, value in desired:
        existing = _run_git(
            resolved_repo, "config", "--local", "--get", key,
            check=False, readonly=True, timeout=15,
        )
        if existing.returncode != 0:
            res = _run_git(
                resolved_repo, "config", "--local", key, value,
                check=False, timeout=15,
            )
            if res.returncode == 0:
                applied.append(key)

    try:
        root.mkdir(parents=True, exist_ok=True)
        stamp.write_text(_GIT_ACCEL_VERSION + "\n", encoding="utf-8")
    except OSError:
        pass

    wrote_graph = False
    if (write_commit_graph or force_commit_graph) and _commit_graph_needs_refresh(resolved_repo, force_commit_graph):
        try:
            res = _run_git(
                resolved_repo, "commit-graph", "write", "--reachable", "--changed-paths", "--split",
                check=False, timeout=120,
            )
            if res.returncode != 0:
                res = _run_git(
                    resolved_repo, "commit-graph", "write", "--reachable", "--changed-paths",
                    check=False, timeout=120,
                )
            wrote_graph = res.returncode == 0
        except (OSError, subprocess.SubprocessError):
            wrote_graph = False

    return {"applied": True, "set": applied, "commitGraph": wrote_graph}


def path_stamp(path: Path) -> dict | None:
    """Fast metadata stamp for a file or directory tree (top-level stat + scandir)."""
    try:
        info = os.lstat(path)
    except OSError:
        return None
    is_dir = os.path.isdir(path) and not os.path.islink(path)
    stamp: dict = {
        "mtimeNs": int(info.st_mtime_ns),
        "size": int(info.st_size),
        "ino": int(info.st_ino),
        "isDir": is_dir,
    }
    if is_dir:
        child_count = 0
        max_mtime = int(info.st_mtime_ns)
        try:
            with os.scandir(path) as entries:
                for entry in entries:
                    child_count += 1
                    try:
                        child_mtime = int(entry.stat(follow_symlinks=False).st_mtime_ns)
                        if child_mtime > max_mtime:
                            max_mtime = child_mtime
                    except OSError:
                        pass
        except OSError:
            return None
        stamp["childCount"] = child_count
        stamp["maxChildMtimeNs"] = max_mtime
    return stamp


def _is_tracked_path(repo: Path, rel: str) -> bool:
    res = _run_git(repo, "ls-files", "--", rel, check=False, readonly=True, timeout=30)
    return res.returncode == 0 and bool(res.stdout.strip())


def _is_ignored_path(repo: Path, rel: str) -> bool:
    res = _run_git(repo, "check-ignore", "-q", rel, check=False, readonly=True, timeout=30)
    return res.returncode == 0


def _safe_source(repo: Path, rel: str) -> Path | None:
    resolved_repo = _resolved_path(repo)
    candidate = resolved_repo / rel
    if not (candidate.exists() or candidate.is_symlink()):
        return None
    try:
        resolved = candidate.resolve()
        if resolved != resolved_repo and resolved_repo not in resolved.parents:
            return None
    except OSError:
        return None
    return candidate


def _remove_path(path: Path) -> None:
    if path.is_symlink() or path.is_file():
        path.unlink(missing_ok=True)
    elif path.is_dir():
        shutil.rmtree(path, ignore_errors=True)


def seed_paths_into_worktree(
    repo: Path,
    target: Path,
    seed_paths: list[str],
    existing_stamps: dict | None = None,
    *,
    refresh: bool = False,
) -> tuple[list[str], dict]:
    """Clone configured gitignored `seed_paths` from `repo` into `target` via APFS CoW."""
    clean_paths = sanitize_seed_paths(seed_paths)
    stamps = dict(existing_stamps) if isinstance(existing_stamps, dict) else {}
    if not clean_paths or not cow_supported(target):
        return [], stamps

    seeded: list[str] = []
    resolved_repo = _resolved_path(repo)
    for rel in clean_paths:
        src = _safe_source(resolved_repo, rel)
        if src is None:
            continue
        if _is_tracked_path(resolved_repo, rel) or not _is_ignored_path(resolved_repo, rel):
            continue
        src_stamp = path_stamp(src)
        if src_stamp is None:
            continue
        dst = target / rel
        if dst.exists() or dst.is_symlink():
            if not refresh:
                stamps.setdefault(rel, src_stamp)
                continue
            if stamps.get(rel) == src_stamp:
                continue
            aside = dst.parent / (".orc-seed-old-%s" % secrets.token_hex(6))
            try:
                os.rename(dst, aside)
                _remove_path(aside)
            except OSError:
                _remove_path(dst)
                if dst.exists() or dst.is_symlink():
                    continue
        dst.parent.mkdir(parents=True, exist_ok=True)
        staged = dst.parent / (".orc-seed-%s" % secrets.token_hex(6))
        try:
            if not clonefile_apfs(src, staged):
                _remove_path(staged)
                continue
            os.rename(staged, dst)
        except OSError:
            _remove_path(staged)
            continue
        stamps[rel] = src_stamp
        seeded.append(rel)
    return seeded, stamps


def _resolve_admin_dir(repo: Path, wt: Path) -> Path | None:
    dot_git = wt / ".git"
    if not dot_git.is_file():
        return None
    try:
        raw = dot_git.read_text(encoding="utf-8").strip()
    except OSError:
        return None
    if not raw.startswith("gitdir:"):
        return None
    pointer = raw[len("gitdir:"):].strip()
    if not pointer:
        return None
    candidate = Path(pointer)
    if not candidate.is_absolute():
        candidate = wt / candidate
    try:
        resolved = candidate.resolve()
        worktrees_admin_root = (_resolved_path(repo) / ".git" / "worktrees").resolve()
    except OSError:
        return None
    if resolved == worktrees_admin_root or worktrees_admin_root not in resolved.parents:
        return None
    return resolved if resolved.is_dir() else None


def _stop_fsmonitor(wt: Path, admin_dir: Path | None = None) -> None:
    if admin_dir is not None and not (admin_dir / "fsmonitor--daemon.ipc").exists():
        return
    try:
        _run_git(wt, "fsmonitor--daemon", "stop", check=False, timeout=5)
    except (OSError, subprocess.SubprocessError):
        pass


def _write_text_atomic(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_raw = tempfile.mkstemp(prefix=".%s." % path.name, dir=path.parent)
    tmp = Path(tmp_raw)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as stream:
            stream.write(text)
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def _write_json_atomic(path: Path, payload: dict) -> None:
    _write_text_atomic(path, json.dumps(payload, indent=2, sort_keys=True) + "\n")


def _read_json_dict(path: Path) -> dict | None:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return data if isinstance(data, dict) else None


def _detach_head_fast(wt: Path, admin_dir: Path) -> str | None:
    sha = _ref_commit(wt, "HEAD")
    if not sha:
        return None
    res = _run_git(wt, "update-ref", "--no-deref", "HEAD", sha, check=False, timeout=15)
    if res.returncode != 0:
        _write_text_atomic(admin_dir / "HEAD", sha + "\n")
    return sha


def _move_to_trash(repo: Path, path: Path, admin_dir: Path | None = None) -> Path | None:
    root = pool_root(repo)
    trash_dir = root / "trash"
    trash_dir.mkdir(parents=True, exist_ok=True)
    if admin_dir is None and (path / ".git").is_file():
        admin_dir = _resolve_admin_dir(repo, path)
    _stop_fsmonitor(path, admin_dir)
    dest = trash_dir / ("rm-%s" % secrets.token_hex(8))
    try:
        if path.exists() or path.is_symlink():
            os.rename(path, dest)
    except OSError:
        return None
    if admin_dir is not None and admin_dir.is_dir():
        worktrees_admin_root = (_resolved_path(repo) / ".git" / "worktrees").resolve()
        if worktrees_admin_root in admin_dir.resolve().parents:
            shutil.rmtree(admin_dir, ignore_errors=True)
    return dest


def _clone_worktree_from_base(
    repo: Path,
    base_dir: Path,
    base_admin: Path,
    staging_dir: Path,
    admin_name: str,
) -> Path | None:
    _stop_fsmonitor(base_dir, base_admin)
    if not clonefile_apfs(base_dir, staging_dir):
        return None
    new_admin = _resolved_path(repo) / ".git" / "worktrees" / admin_name
    try:
        new_admin.mkdir(parents=True, exist_ok=False)
        for fname in ("commondir", "HEAD", "index"):
            src_file = base_admin / fname
            dst_file = new_admin / fname
            if src_file.is_file():
                if not clonefile_apfs(src_file, dst_file):
                    shutil.copy2(src_file, dst_file)
        _write_text_atomic(new_admin / "gitdir", str(staging_dir / ".git") + "\n")
        _write_text_atomic(staging_dir / ".git", "gitdir: %s\n" % new_admin)
        _run_git(
            staging_dir, "update-index", "-q", "--refresh",
            check=False, timeout=60, disable_fsmonitor=True,
        )
    except (OSError, subprocess.SubprocessError):
        shutil.rmtree(new_admin, ignore_errors=True)
        _move_to_trash(repo, staging_dir, None)
        return None
    return new_admin


@contextmanager
def _flock(lock_path: Path, *, blocking: bool = True):
    lock_path.parent.mkdir(parents=True, exist_ok=True)
    with open(lock_path, "a+", encoding="utf-8") as handle:
        flags = fcntl.LOCK_EX | (0 if blocking else fcntl.LOCK_NB)
        try:
            fcntl.flock(handle.fileno(), flags)
        except BlockingIOError:
            yield False
            return
        try:
            yield True
        finally:
            fcntl.flock(handle.fileno(), fcntl.LOCK_UN)


def _pool_lock(repo: Path, *, blocking: bool = True):
    return _flock(pool_root(repo) / ".pool.lock", blocking=blocking)


def _warm_lock(repo: Path, *, blocking: bool = False):
    return _flock(pool_root(repo) / ".warm.lock", blocking=blocking)


def _default_commit(repo: Path) -> str | None:
    cfg_dir = str(_config_file_path().parent)
    pinned = merge_target.project_branch(str(repo), cfg_dir)
    if pinned:
        commit, _ref = merge_target.branch_tip(repo, pinned)
        if commit:
            return commit
    sym = _run_git(
        repo, "symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD",
        check=False, readonly=True, timeout=15,
    )
    if sym.returncode == 0 and sym.stdout.strip():
        commit = _ref_commit(repo, sym.stdout.strip())
        if commit:
            return commit
    for name in ("main", "master"):
        commit = _ref_commit(repo, name)
        if commit:
            return commit
    return _ref_commit(repo, "HEAD")


def _clean_worktree(wt: Path) -> bool:
    res = _run_git(
        wt, "status", "--porcelain",
        check=False, readonly=True, timeout=60, disable_fsmonitor=True,
    )
    return res.returncode == 0 and not res.stdout.strip()


def _ensure_base_tree(repo: Path, target_commit: str) -> tuple[Path, Path] | None:
    root = pool_root(repo)
    base_dir = root / "base"
    base_admin = _resolve_admin_dir(repo, base_dir) if base_dir.is_dir() else None
    if base_dir.is_dir() and base_admin is not None:
        _stop_fsmonitor(base_dir, base_admin)
        if _clean_worktree(base_dir):
            head = _ref_commit(base_dir, "HEAD")
            if head != target_commit:
                res_co = _run_git(
                    base_dir, "checkout", "--quiet", "--detach", target_commit,
                    check=False, timeout=120, disable_fsmonitor=True,
                )
                res_rst = _run_git(
                    base_dir, "reset", "--hard", "--quiet", target_commit,
                    check=False, timeout=120, disable_fsmonitor=True,
                )
                _run_git(
                    base_dir, "clean", "-fdX", "--quiet",
                    check=False, timeout=60, disable_fsmonitor=True,
                )
                _run_git(
                    base_dir, "update-index", "-q", "--refresh",
                    check=False, timeout=60, disable_fsmonitor=True,
                )
                if res_co.returncode == 0 and res_rst.returncode == 0 and _clean_worktree(base_dir):
                    return base_dir, base_admin
            else:
                return base_dir, base_admin
        _move_to_trash(repo, base_dir, base_admin)
    elif base_dir.exists() or base_dir.is_symlink():
        _move_to_trash(repo, base_dir, None)

    temp_name = "%sbase-%s" % (POOL_ADMIN_PREFIX, secrets.token_hex(6))
    temp_dir = root / temp_name
    try:
        _run_git(
            repo, "worktree", "add", "--quiet", "--detach", str(temp_dir), target_commit,
            timeout=180,
        )
        admin_dir = _resolve_admin_dir(repo, temp_dir)
        if admin_dir is None:
            _move_to_trash(repo, temp_dir, None)
            return None
        _stop_fsmonitor(temp_dir, admin_dir)
        os.rename(temp_dir, base_dir)
        _write_text_atomic(admin_dir / "gitdir", str(base_dir / ".git") + "\n")
        _run_git(
            base_dir, "update-index", "-q", "--refresh",
            check=False, timeout=60, disable_fsmonitor=True,
        )
        return base_dir, admin_dir
    except (OSError, subprocess.SubprocessError):
        _move_to_trash(repo, temp_dir, None)
        return None


def _rmtree_onerror(func, path, _exc_info):
    try:
        os.chmod(path, 0o700)
        func(path)
    except OSError:
        pass


def drain_trash(repo: Path) -> dict:
    """Remove staged trash directories and orphaned pool admin metadata."""
    resolved_repo = _resolved_path(repo)
    root = pool_root(resolved_repo)
    removed_trash = 0
    removed_stale = 0
    removed_admin = 0

    trash_dir = root / "trash"
    if trash_dir.is_dir():
        try:
            entries = list(trash_dir.iterdir())
        except OSError:
            entries = []
        for entry in entries:
            if entry.is_dir() and not entry.is_symlink():
                shutil.rmtree(entry, onerror=_rmtree_onerror)
            else:
                entry.unlink(missing_ok=True)
            if not entry.exists():
                removed_trash += 1

    now = time.time()
    with _warm_lock(resolved_repo, blocking=False) as got_warm:
        if got_warm and root.is_dir():
            try:
                entries = list(root.iterdir())
            except OSError:
                entries = []
            for entry in entries:
                if not entry.name.startswith(("staging-", "recycling-")):
                    continue
                try:
                    age = now - entry.stat().st_mtime
                except OSError:
                    continue
                if age < STALE_TEMP_SECONDS:
                    continue
                admin_dir = _resolve_admin_dir(resolved_repo, entry) if entry.is_dir() else None
                _move_to_trash(resolved_repo, entry, admin_dir)
                if entry.is_dir():
                    shutil.rmtree(entry, onerror=_rmtree_onerror)
                removed_stale += 1

        if trash_dir.is_dir():
            try:
                for entry in list(trash_dir.iterdir()):
                    if entry.is_dir() and not entry.is_symlink():
                        shutil.rmtree(entry, onerror=_rmtree_onerror)
                    else:
                        entry.unlink(missing_ok=True)
            except OSError:
                pass

    worktrees_admin = resolved_repo / ".git" / "worktrees"
    if worktrees_admin.is_dir():
        try:
            admin_entries = list(worktrees_admin.iterdir())
        except OSError:
            admin_entries = []
        for admin in admin_entries:
            if not admin.is_dir() or not is_pool_admin_name(admin.name):
                continue
            gitdir_file = admin / "gitdir"
            keep = False
            if gitdir_file.is_file():
                try:
                    target_git = Path(gitdir_file.read_text(encoding="utf-8").strip())
                    keep = target_git.exists()
                except OSError:
                    keep = False
            if not keep:
                shutil.rmtree(admin, onerror=_rmtree_onerror)
                removed_admin += 1

    return {
        "ok": True,
        "removedTrash": removed_trash,
        "removedStale": removed_stale,
        "removedAdmin": removed_admin,
    }


def warm_pool(
    repo: Path,
    *,
    config: dict | None = None,
    blocking: bool = True,
    force_commit_graph: bool = False,
) -> dict:
    """Ensure git acceleration is enabled and a clean CoW standby tree is ready."""
    resolved_repo = _resolved_path(repo)
    cfg = pool_config(resolved_repo, config)
    accel = ensure_git_acceleration(
        resolved_repo,
        write_commit_graph=True,
        config=config,
        force_commit_graph=force_commit_graph,
    )
    if not cfg["enabled"]:
        drain_trash(resolved_repo)
        return {"ok": True, "warmed": False, "reason": "disabled", "gitAcceleration": accel}

    root = pool_root(resolved_repo)
    if not cow_supported(root):
        drain_trash(resolved_repo)
        return {"ok": True, "warmed": False, "reason": "cow-unsupported", "gitAcceleration": accel}

    result_payload: dict | None = None
    with _warm_lock(resolved_repo, blocking=blocking) as acquired:
        if not acquired:
            return {"ok": True, "warmed": False, "reason": "busy", "gitAcceleration": accel}

        target_commit = _default_commit(resolved_repo)
        if not target_commit:
            return {"ok": False, "warmed": False, "reason": "no-commit", "gitAcceleration": accel}

        standby = root / "standby"
        standby_meta_path = root / "standby.json"
        reused_result: dict | None = None

        with _pool_lock(resolved_repo, blocking=True):
            if standby.is_dir():
                admin = _resolve_admin_dir(resolved_repo, standby)
                if admin is not None and _clean_worktree(standby):
                    head = _ref_commit(standby, "HEAD")
                    if head == target_commit:
                        existing_meta = _read_json_dict(standby_meta_path) or {}
                        seeded, stamps = seed_paths_into_worktree(
                            resolved_repo, standby, cfg["seedPaths"],
                            existing_stamps=existing_meta.get("seedStamps"), refresh=True,
                        )
                        _write_json_atomic(standby_meta_path, {
                            "schemaVersion": 1,
                            "commit": target_commit,
                            "updatedAt": time.time(),
                            "seedPaths": cfg["seedPaths"],
                            "seedStamps": stamps,
                        })
                        reused_result = {
                            "ok": True, "warmed": True, "reused": True,
                            "commit": target_commit, "seeded": seeded,
                            "gitAcceleration": accel,
                        }
                else:
                    _move_to_trash(resolved_repo, standby, admin)
                    standby_meta_path.unlink(missing_ok=True)
            elif standby.exists() or standby.is_symlink():
                _move_to_trash(resolved_repo, standby, None)
                standby_meta_path.unlink(missing_ok=True)

        if reused_result is not None:
            result_payload = reused_result
        else:
            base_pair = _ensure_base_tree(resolved_repo, target_commit)
            if base_pair is None:
                result_payload = {"ok": False, "warmed": False, "reason": "base-failed", "gitAcceleration": accel}
            else:
                base_dir, base_admin = base_pair
                token = secrets.token_hex(6)
                staging = root / ("staging-%s" % token)
                staging_admin = _clone_worktree_from_base(
                    resolved_repo, base_dir, base_admin, staging, "%sstandby-%s" % (POOL_ADMIN_PREFIX, token),
                )
                if staging_admin is None:
                    result_payload = {"ok": False, "warmed": False, "reason": "clone-failed", "gitAcceleration": accel}
                else:
                    seeded, stamps = seed_paths_into_worktree(
                        resolved_repo, staging, cfg["seedPaths"], refresh=True,
                    )

                    promoted = False
                    replaced_old = False
                    with _pool_lock(resolved_repo, blocking=True):
                        if standby.exists() or standby.is_symlink():
                            old_admin = _resolve_admin_dir(resolved_repo, standby) if standby.is_dir() else None
                            old_head = _ref_commit(standby, "HEAD") if standby.is_dir() else None
                            if old_admin is not None and old_head == target_commit and _clean_worktree(standby):
                                _move_to_trash(resolved_repo, staging, staging_admin)
                                promoted = False
                            else:
                                _move_to_trash(resolved_repo, standby, old_admin)
                                standby_meta_path.unlink(missing_ok=True)
                                replaced_old = True
                        if not (standby.exists() or standby.is_symlink()):
                            os.rename(staging, standby)
                            _write_text_atomic(staging_admin / "gitdir", str(standby / ".git") + "\n")
                            _write_json_atomic(standby_meta_path, {
                                "schemaVersion": 1,
                                "commit": target_commit,
                                "updatedAt": time.time(),
                                "seedPaths": cfg["seedPaths"],
                                "seedStamps": stamps,
                            })
                            promoted = True
                    result_payload = {
                        "ok": True,
                        "warmed": promoted,
                        "replaced": replaced_old,
                        "commit": target_commit,
                        "seeded": seeded,
                        "gitAcceleration": accel,
                    }

    drain_trash(resolved_repo)
    return result_payload


def _trigger_background(repo: Path, subcommand: str, *extra_args: str) -> bool:
    resolved_repo = _resolved_path(repo)
    if os.environ.get("ORC_WORKTREE_POOL_SYNC") == "1":
        if subcommand == "warm":
            warm_pool(resolved_repo, blocking=True)
        elif subcommand == "drain-trash":
            drain_trash(resolved_repo)
        elif subcommand == "finalize-recycle" and len(extra_args) >= 2 and extra_args[0] == "--dir":
            finalize_recycle(resolved_repo, Path(extra_args[1]))
        return True
    if os.environ.get("ORC_WORKTREE_POOL_NO_BACKGROUND") == "1":
        if subcommand == "drain-trash":
            drain_trash(resolved_repo)
        return False
    helper = Path(__file__).resolve().parent.parent / "bin" / "orc-worktree"
    if not helper.is_file():
        return False
    try:
        subprocess.Popen(
            [sys.executable, str(helper), "pool", subcommand, "--repo", str(resolved_repo), *extra_args],
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            start_new_session=True,
        )
        return True
    except OSError:
        return False


def trigger_background_warm(repo: Path) -> bool:
    return _trigger_background(repo, "warm")


def claim_worktree(
    repo: Path,
    target: Path,
    branch: str,
    base_commit: str,
    *,
    branch_exists: bool = False,
    config: dict | None = None,
) -> dict | None:
    """Atomically claim the warm standby worktree for `(target, branch)`, or return None."""
    resolved_repo = _resolved_path(repo)
    cfg = pool_config(resolved_repo, config)
    if not cfg["enabled"]:
        return None
    if not cow_supported(target.parent):
        return None
    if target.exists() or target.is_symlink():
        return None

    ensure_git_acceleration(resolved_repo, write_commit_graph=False, config=config)

    root = pool_root(resolved_repo)
    standby = root / "standby"
    standby_meta_path = root / "standby.json"
    admin_dir: Path | None = None
    standby_meta: dict = {}

    claimed_slot = False
    with _pool_lock(resolved_repo, blocking=True):
        if standby.is_dir() and standby_meta_path.is_file():
            admin_dir = _resolve_admin_dir(resolved_repo, standby)
            loaded_meta = _read_json_dict(standby_meta_path)
            if admin_dir is None or loaded_meta is None or not _clean_worktree(standby):
                _move_to_trash(resolved_repo, standby, admin_dir)
                standby_meta_path.unlink(missing_ok=True)
            else:
                standby_meta = loaded_meta
                _stop_fsmonitor(standby, admin_dir)
                target.parent.mkdir(parents=True, exist_ok=True)
                try:
                    os.rename(standby, target)
                    _write_text_atomic(admin_dir / "gitdir", str(target / ".git") + "\n")
                    standby_meta_path.unlink(missing_ok=True)
                    claimed_slot = True
                except OSError:
                    if target.is_dir() and not standby.exists():
                        _move_to_trash(resolved_repo, target, admin_dir)

    if not claimed_slot:
        _trigger_background(resolved_repo, "warm")
        return None

    standby_head = _ref_commit(target, "HEAD")
    desired_commit = _ref_commit(resolved_repo, "refs/heads/%s" % branch) if branch_exists else base_commit
    exact_match = bool(standby_head and desired_commit and standby_head == desired_commit)
    try:
        if exact_match:
            if not branch_exists:
                _run_git(resolved_repo, "branch", branch, base_commit, timeout=30)
            _run_git(target, "symbolic-ref", "HEAD", "refs/heads/%s" % branch, timeout=30)
        else:
            if branch_exists:
                _run_git(target, "checkout", "--quiet", branch, timeout=120, disable_fsmonitor=True)
            else:
                _run_git(target, "checkout", "--quiet", "-b", branch, base_commit, timeout=120, disable_fsmonitor=True)
    except (OSError, subprocess.SubprocessError):
        _move_to_trash(resolved_repo, target, admin_dir)
        _trigger_background(resolved_repo, "warm")
        return None

    seeded, _stamps = seed_paths_into_worktree(
        resolved_repo,
        target,
        cfg["seedPaths"],
        existing_stamps=standby_meta.get("seedStamps"),
        refresh=True,
    )
    _trigger_background(resolved_repo, "warm")
    return {
        "claimed": True,
        "standbyCommit": standby_head,
        "exactMatch": exact_match,
        "seeded": seeded,
    }


def release_worktree(
    repo: Path,
    target: Path,
    *,
    config: dict | None = None,
    recycle: bool = True,
) -> dict | None:
    """Fast-release a verified clean managed worktree into the pool or async trash."""
    resolved_repo = _resolved_path(repo)
    if not should_fast_release(resolved_repo, config):
        return None
    admin_dir = _resolve_admin_dir(resolved_repo, target)
    if admin_dir is None:
        return None
    _stop_fsmonitor(target, admin_dir)
    cfg = pool_config(resolved_repo, config)
    root = pool_root(resolved_repo)

    if recycle and cfg["enabled"] and cow_supported(target.parent):
        standby = root / "standby"
        recycled_dir: Path | None = None
        trashed_in_lock = False
        lock_failed = False
        with _pool_lock(resolved_repo, blocking=True):
            if not standby.exists() and not standby.is_symlink():
                recycling_dir = root / ("recycling-%s" % secrets.token_hex(6))
                recycling_dir.parent.mkdir(parents=True, exist_ok=True)
                try:
                    os.rename(target, recycling_dir)
                    _write_text_atomic(admin_dir / "gitdir", str(recycling_dir / ".git") + "\n")
                    _detach_head_fast(recycling_dir, admin_dir)
                    recycled_dir = recycling_dir
                except OSError:
                    if recycling_dir.exists() and not target.exists():
                        _move_to_trash(resolved_repo, recycling_dir, admin_dir)
                        trashed_in_lock = True
                    else:
                        lock_failed = True
        if trashed_in_lock:
            _trigger_background(resolved_repo, "drain-trash")
            return {"released": True, "action": "trashed", "path": str(target)}
        if lock_failed:
            return None
        if recycled_dir is not None:
            _trigger_background(resolved_repo, "finalize-recycle", "--dir", str(recycled_dir))
            return {"released": True, "action": "recycled", "path": str(target)}

    trashed = _move_to_trash(resolved_repo, target, admin_dir)
    if trashed is None:
        return None
    _trigger_background(resolved_repo, "drain-trash")
    return {"released": True, "action": "trashed", "path": str(target)}


def finalize_recycle(repo: Path, recycling_dir: Path, *, config: dict | None = None) -> dict:
    """Scrub ignored files, reset to default commit, re-seed, and promote to standby."""
    resolved_repo = _resolved_path(repo)
    root = pool_root(resolved_repo)
    resolved_recycling = _resolved_path(recycling_dir)
    if root not in resolved_recycling.parents or not resolved_recycling.is_dir():
        return {"ok": True, "promoted": False, "reason": "missing"}
    admin_dir = _resolve_admin_dir(resolved_repo, resolved_recycling)
    if admin_dir is None or not _clean_worktree(resolved_recycling):
        _move_to_trash(resolved_repo, resolved_recycling, admin_dir)
        drain_trash(resolved_repo)
        return {"ok": True, "promoted": False, "reason": "dirty"}

    cfg = pool_config(resolved_repo, config)
    target_commit = _default_commit(resolved_repo)
    if not target_commit:
        _move_to_trash(resolved_repo, resolved_recycling, admin_dir)
        drain_trash(resolved_repo)
        return {"ok": False, "promoted": False, "reason": "no-commit"}

    try:
        _stop_fsmonitor(resolved_recycling, admin_dir)
        _run_git(resolved_recycling, "clean", "-fdX", "--quiet", timeout=120, disable_fsmonitor=True)
        _run_git(
            resolved_recycling, "checkout", "--quiet", "--detach", target_commit,
            timeout=120, disable_fsmonitor=True,
        )
        _run_git(
            resolved_recycling, "reset", "--hard", "--quiet", target_commit,
            timeout=120, disable_fsmonitor=True,
        )
        _run_git(
            resolved_recycling, "update-index", "-q", "--refresh",
            check=False, timeout=60, disable_fsmonitor=True,
        )
    except (OSError, subprocess.SubprocessError):
        _move_to_trash(resolved_repo, resolved_recycling, admin_dir)
        drain_trash(resolved_repo)
        return {"ok": False, "promoted": False, "reason": "reset-failed"}

    if not _clean_worktree(resolved_recycling):
        _move_to_trash(resolved_repo, resolved_recycling, admin_dir)
        drain_trash(resolved_repo)
        return {"ok": True, "promoted": False, "reason": "dirty-after-reset"}

    seeded, stamps = seed_paths_into_worktree(
        resolved_repo, resolved_recycling, cfg["seedPaths"], refresh=True,
    )

    standby = root / "standby"
    standby_meta_path = root / "standby.json"
    promoted = False
    with _pool_lock(resolved_repo, blocking=True):
        if not (standby.exists() or standby.is_symlink()):
            _stop_fsmonitor(resolved_recycling, admin_dir)
            try:
                os.rename(resolved_recycling, standby)
                _write_text_atomic(admin_dir / "gitdir", str(standby / ".git") + "\n")
                _write_json_atomic(standby_meta_path, {
                    "schemaVersion": 1,
                    "commit": target_commit,
                    "updatedAt": time.time(),
                    "seedPaths": cfg["seedPaths"],
                    "seedStamps": stamps,
                })
                promoted = True
            except OSError:
                _move_to_trash(resolved_repo, resolved_recycling, admin_dir)
        else:
            _move_to_trash(resolved_repo, resolved_recycling, admin_dir)

    drain_trash(resolved_repo)
    return {
        "ok": True,
        "promoted": promoted,
        "commit": target_commit,
        "seeded": seeded,
    }


def pool_status(repo: Path, *, config: dict | None = None) -> dict:
    resolved_repo = _resolved_path(repo)
    cfg = pool_config(resolved_repo, config)
    root = pool_root(resolved_repo)
    standby = root / "standby"
    standby_meta = _read_json_dict(root / "standby.json")
    base = root / "base"
    trash_dir = root / "trash"
    trash_count = 0
    if trash_dir.is_dir():
        try:
            trash_count = sum(1 for _ in trash_dir.iterdir())
        except OSError:
            trash_count = 0
    return {
        "ok": True,
        "repo": str(resolved_repo),
        "poolRoot": str(root),
        "cowSupported": cow_supported(root),
        "config": cfg,
        "standbyReady": standby.is_dir() and standby_meta is not None,
        "standbyCommit": standby_meta.get("commit") if standby_meta else None,
        "standbySeeded": sorted((standby_meta or {}).get("seedStamps", {}).keys()),
        "baseReady": base.is_dir(),
        "trashCount": trash_count,
    }


def pool_prune(repo: Path) -> dict:
    """Remove all pool directories (`base`, `standby`, `trash`) and pool gitdir entries."""
    resolved_repo = _resolved_path(repo)
    root = pool_root(resolved_repo)
    with _warm_lock(resolved_repo, blocking=True), _pool_lock(resolved_repo, blocking=True):
        if root.is_dir():
            for name in ("standby", "base"):
                slot = root / name
                if slot.exists() or slot.is_symlink():
                    admin = _resolve_admin_dir(resolved_repo, slot) if slot.is_dir() else None
                    _move_to_trash(resolved_repo, slot, admin)
            (root / "standby.json").unlink(missing_ok=True)
            (root / _GIT_ACCEL_STAMP).unlink(missing_ok=True)
    result = drain_trash(resolved_repo)
    _run_git(resolved_repo, "worktree", "prune", check=False, timeout=60)
    return {"ok": True, "repo": str(resolved_repo), **result}


def sweep_configured_pools(config: dict | None = None) -> list[dict]:
    """Background warm + trash drain for configured projects with pooling enabled."""
    loaded = _load_config(config)
    repos = loaded.get("repos")
    if not isinstance(repos, dict):
        return []
    results: list[dict] = []
    seen: set[Path] = set()
    for raw_key, entry in repos.items():
        if not isinstance(raw_key, str) or not isinstance(entry, dict):
            continue
        if entry.get("worktree") is False:
            continue
        candidate = Path(os.path.expanduser(raw_key))
        if not candidate.is_dir():
            continue
        try:
            canonical = project_setup.canonical_repo(candidate)
        except OSError:
            continue
        if canonical in seen or not (canonical / ".git").exists():
            continue
        seen.add(canonical)
        cfg = pool_config(canonical, loaded)
        if cfg["enabled"]:
            results.append({"repo": str(canonical), **warm_pool(canonical, config=loaded, blocking=False)})
        elif (pool_root(canonical) / "trash").is_dir():
            results.append({"repo": str(canonical), **drain_trash(canonical)})
    return results
