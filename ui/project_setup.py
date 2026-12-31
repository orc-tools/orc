"""Project registration, canonical git root resolution, and grandfathering."""

from __future__ import annotations

import fcntl
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
from typing import Any, Callable

import config_guard
import project_settings
import repo_state
from review_context import HOOK_GIT_ENV

SETUP_VERSION = 1
# What a project's first version leaves out: secrets, logs and what a package
# manager puts back.
IGNORE_FILE = (".DS_Store\n.env\n.env.*\n!.env.example\n!.env.sample\n*.log\n"
               "node_modules/\n.venv/\nvenv/\n__pycache__/\n")
# Shared agent context (AGENTS.md and CLAUDE.md) stays committed; only
# per-developer, generated, and secret-bearing agent files are ignored.
AGENT_IGNORE_HEADER = "# agent files (orc-init)\n"
CLAUDE_LOCAL_SETTINGS = ".claude/settings.local.json\n"
AGENT_IGNORE = AGENT_IGNORE_HEADER + CLAUDE_LOCAL_SETTINGS + (
    "*.local.md\nAGENTS.override.md\n.mcp.json\n"
    ".codex/\n.aider*\n.specstory/\n.impeccable/\n.orc/\n"
)
STARTER_IGNORE = IGNORE_FILE + "\n" + AGENT_IGNORE
# One project's own files. A folder over either is a whole disk or photo library.
FIRST_VERSION_FILES = 20_000
FIRST_VERSION_BYTES = 1 << 30
FIRST_VERSION_SECONDS = 120


def git_env() -> dict[str, str]:
    env = dict(os.environ)
    for name in HOOK_GIT_ENV:
        env.pop(name, None)
    return env


def _git(target: Path, *args: str, check: bool = True, timeout: int = 10,
         env: dict[str, str] | None = None) -> subprocess.CompletedProcess:
    with subprocess.Popen(["git", *args], cwd=target, env=env or git_env(), stdout=subprocess.PIPE,
                          stderr=subprocess.PIPE, encoding="utf-8", errors="surrogateescape") as git:
        try:
            output, error = git.communicate(timeout=timeout)
        except subprocess.TimeoutExpired:
            # Killed outright, Git would leave its lock on the folder.
            git.terminate()
            raise ValueError("Git took too long to read this folder. Choose a smaller one inside it.") from None
    if check and git.returncode:
        raise ValueError(error.strip() or "Git could not set up the project.")
    return subprocess.CompletedProcess(git.args, git.returncode, output, error)


def initialize_repo(target: Path) -> None:
    """Give an Orc-created folder a branch and a commit for worktrees."""
    if not (target / ".git").exists():
        _git(target, "init", "-b", "main")
    if _git(target, "rev-parse", "--verify", "HEAD", check=False).returncode:
        _git(target, "commit", "--allow-empty", "--only", "-m", "Initial commit")


def initialize_starter(target: Path, attribution: bool, identity: tuple[str, str] | None) -> None:
    """Prepare the wizard's first version in a new, private staging folder."""
    _git(target, "init", "--template=", "-b", "main")
    if identity:
        login, email = identity
        # Global author/committer settings outrank even a local user.email.
        for section in ("user", "author", "committer"):
            _git(target, "config", "--local", f"{section}.name", login)
            _git(target, "config", "--local", f"{section}.email", email)
        # Environment overrides win over all of those, including on later
        # commits. Don't hide one just for the duration of the first commit.
        expected = f"{login} <{email}>"
        for role in ("AUTHOR", "COMMITTER"):
            if not _git(target, "var", f"GIT_{role}_IDENT").stdout.startswith(expected + " "):
                raise ValueError("Git is overriding the project's private identity.")

    (target / ".gitignore").write_text(STARTER_IGNORE, encoding="utf-8")
    helper = Path(__file__).resolve().parents[1] / "bin" / "orc-init"
    subprocess.run([helper, target, "--set-attribution", "on" if attribution else "off"],
                   check=True, timeout=30, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    _git(target, "add", "-f", "--", ".gitignore")
    # A personal signing key can identify the user even with a noreply address.
    signing = ("--no-gpg-sign",) if identity else ()
    _git(target, "commit", *signing, "--only", "-m", "Initial commit", "--", ".gitignore")
    # A user's Git hooks or filters may have changed the commit. Never send
    # another tree, parent, identity or message to a new GitHub repository.
    if identity and (
            _git(target, "show", "-s", "--format=%an <%ae>%n%cn <%ce>%n%P%n%B", "main").stdout.rstrip()
            != f"{expected}\n{expected}\n\nInitial commit"
            or _git(target, "ls-tree", "--name-only", "main").stdout != ".gitignore\n"
            or _git(target, "show", "main:.gitignore").stdout != STARTER_IGNORE):
        raise ValueError("Git changed the starter commit.")


def push_starter(target: Path, url: str) -> None:
    """Publish only a fresh main, never an existing checkout or its history."""
    _git(target, "remote", "add", "origin", url)
    # A global push URL or a rewrite could point at a different repository
    # from the one checked on GitHub. Check both before any network access.
    for flags in ((), ("--push",)):
        if _git(target, "remote", "get-url", *flags, "--all", "origin").stdout.splitlines() != [url]:
            raise ValueError("Git is overriding the GitHub destination.")
    env = dict(git_env(), GIT_TERMINAL_PROMPT="0")
    if _git(target, "ls-remote", "origin", env=env, timeout=30).stdout:
        raise ValueError("The remote is no longer empty.")
    _git(target, "push", "--set-upstream", "--no-follow-tags", "origin", "refs/heads/main:refs/heads/main",
         env=env, timeout=60)


def needs_history(folder: Path, home: Path) -> bool:
    """Whether Git has no version of this folder. Every build starts from one."""
    if not _git(folder, "rev-parse", "--verify", "--quiet", "HEAD", check=False).returncode:
        return False
    # A repository Git refuses to read, such as another user's, needs its own fix.
    if (folder / ".git").exists() and _git(folder, "rev-parse", "--git-dir", check=False).returncode:
        return False
    if folder.resolve() in (home.resolve(), *home.resolve().parents):
        raise ValueError("That is your whole home folder. Choose one project’s folder inside it.")
    return True


def check_first_version(folder: Path) -> None:
    """Raise when a folder is not one project. This writes nothing there, so it
    comes before the person is asked and before the folder is copied anywhere."""
    with tempfile.TemporaryDirectory(prefix="orc-first-version-") as scratch:
        rules = Path(scratch, "rules")
        rules.write_text(IGNORE_FILE, encoding="utf-8")
        repository = []
        if not (folder / ".git").exists():
            _git(folder, "init", "--bare", f"{scratch}/git")
            repository = [f"--git-dir={scratch}/git", f"--work-tree={folder}"]
        listed = _git(folder, *repository, "ls-files", "-z", "--cached", "--others", "--exclude-standard",
                      f"--exclude-from={rules}", timeout=30).stdout
    files = [name for name in listed.split("\0") if name]
    other = next((name for name in files if name.endswith("/")), None)
    if other:
        raise ValueError(f"This folder holds other projects, such as {other[:-1]}. Choose one of them.")
    # A file can be staged and no longer be there.
    size = sum(path.lstat().st_size for path in map(folder.joinpath, files) if os.path.lexists(path))
    if len(files) > FIRST_VERSION_FILES or size > FIRST_VERSION_BYTES:
        raise ValueError("This folder is too big for one project. Choose the project’s own folder inside it.")


def start_history(folder: Path) -> None:
    """Save what a folder holds as its first version, for someone who agreed to
    it. When that fails, the folder goes back to how it was."""
    repository, ignore = folder / ".git", folder / ".gitignore"
    made = not repository.exists()
    before: dict[Path, bytes | None] = {}
    try:
        if made:
            _git(folder, "init", "-b", "main")
        index, exclude = (folder / path for path in _git(
            folder, "rev-parse", "--git-path", "index", "--git-path", "info/exclude").stdout.splitlines())
        # A .gitignore that is there already is the person's. Git's own list for
        # this folder then takes what it does not leave out.
        rules = exclude if os.path.lexists(ignore) else ignore
        before = {path: path.read_bytes() if path.exists() else None for path in (index, rules)}
        rules.parent.mkdir(exist_ok=True)
        rules.write_bytes((before[rules] + b"\n" if before[rules] else b"") + IGNORE_FILE.encode())
        _git(folder, "add", "--all", timeout=FIRST_VERSION_SECONDS)
        _git(folder, "commit", "--allow-empty", "-m", "Initial commit", timeout=FIRST_VERSION_SECONDS)
    except BaseException:
        for path, content in before.items():
            if content is None:
                path.unlink(missing_ok=True)
            else:
                path.write_bytes(content)
        if made:
            shutil.rmtree(repository, ignore_errors=True)
        raise


def canonical_repo(raw: str | os.PathLike[str], *, expanduser: Callable[[str], str] = os.path.expanduser) -> Path:
    candidate = Path(expanduser(os.fspath(raw))).resolve()
    common = repo_state.git_dirs(candidate)[1]
    if common:
        common_path = Path(common).resolve()
        if common_path.name == ".git" and (common_path / "HEAD").is_file():
            return common_path.parent
    try:
        common = subprocess.check_output(
            ["git", "-C", str(candidate), "rev-parse", "--git-common-dir"],
            stderr=subprocess.DEVNULL,
            text=True,
            env=git_env(),
        ).strip()
        common_path = Path(common)
        common_path = (candidate / common_path).resolve() if not common_path.is_absolute() else common_path.resolve()
        if common_path.name == ".git":
            return common_path.parent
        top = subprocess.check_output(
            ["git", "-C", str(candidate), "rev-parse", "--show-toplevel"],
            stderr=subprocess.DEVNULL,
            text=True,
            env=git_env(),
        ).strip()
        if top:
            return Path(top).resolve()
    except (OSError, subprocess.SubprocessError):
        pass
    return candidate


def portable_key(repo: Path, home: Path) -> str:
    resolved = repo.resolve()
    home_resolved = home.resolve()
    if resolved == home_resolved:
        return "~"
    prefix = str(home_resolved) + os.sep
    raw = str(resolved)
    return "~/" + raw[len(prefix):] if raw.startswith(prefix) else raw


def matches_repo(key: str, target: Path, home: Path) -> bool:
    if not isinstance(key, str) or not key.strip():
        return False
    expanded = (
        str(home) + key[1:]
        if key == "~" or key.startswith("~/")
        else os.path.expanduser(key)
    )
    try:
        return Path(expanded).resolve() == target.resolve()
    except OSError:
        return False


def has_prior_non_cancelled_run(
    runs_dir: Path | str | None,
    target: Path,
    current_run_id: str | None,
    home: Path,
) -> bool:
    if not runs_dir:
        return False
    root = Path(runs_dir)
    if not root.is_dir():
        return False
    # Thousands of runs can share a handful of paths. Resolve each spelling
    # only once in this scan, keeping aliases and secondary repositories.
    seen: set[str] = set()
    for meta_path in root.glob("*/meta.json"):
        try:
            meta = json.loads(meta_path.read_text(encoding="utf-8"))
        except (OSError, UnicodeDecodeError, json.JSONDecodeError):
            continue
        if not isinstance(meta, dict):
            continue
        run_id = meta.get("runId") or meta_path.parent.name
        if current_run_id and run_id == current_run_id:
            continue
        if meta.get("status") == "cancelled":
            continue
        candidates: list[str] = []
        if isinstance(meta.get("mainRepoPath"), str):
            candidates.append(meta["mainRepoPath"])
        repositories = meta.get("repositories")
        if isinstance(repositories, list):
            for item in repositories:
                if isinstance(item, dict) and isinstance(item.get("mainRepoPath"), str):
                    candidates.append(item["mainRepoPath"])
        for raw_repo in candidates:
            if raw_repo in seen:
                continue
            seen.add(raw_repo)
            if matches_repo(raw_repo, target, home):
                return True
    return False


def legacy_worktree_setting(config: dict[str, Any], repo: Path, home: Path, preferred_key: str) -> bool | None:
    wt = config.get("worktree")
    legacy_repos = wt.get("repos") if isinstance(wt, dict) and isinstance(wt.get("repos"), dict) else {}
    found: bool | None = None
    for legacy_key, legacy_val in legacy_repos.items():
        if isinstance(legacy_val, bool) and matches_repo(legacy_key, repo, home):
            found = legacy_val
            if legacy_key == preferred_key:
                break
    return found


def initial_repo_entry(
    config: dict[str, Any],
    runs_dir: Path | str | None,
    repo: Path,
    *,
    home: Path,
    current_run_id: str | None = None,
) -> tuple[dict[str, Any], str]:
    """Build (entry, action) for a newly registered or grandfathered repo.

    A detected dev server is never saved here: the project's settings offer it
    and the user turns it on."""
    key = portable_key(repo, home)
    legacy_wt = legacy_worktree_setting(config, repo, home, key)
    if legacy_wt is not None or has_prior_non_cancelled_run(runs_dir, repo, current_run_id, home):
        entry: dict[str, Any] = {"setupVersion": SETUP_VERSION}
        if legacy_wt is not None:
            entry["worktree"] = legacy_wt
        return entry, "grandfathered"
    return {
        "setupVersion": SETUP_VERSION,
        "worktree": True,
    }, "registered"


def _atomic_write_json(path: Path, data: dict[str, Any]) -> None:
    refusal = config_guard.test_refusal(path)
    if refusal:
        raise ValueError(refusal)
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_raw = tempfile.mkstemp(prefix=".config.", suffix=".tmp", dir=path.parent)
    tmp = Path(tmp_raw)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump(data, handle, indent=2)
            handle.write("\n")
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def ensure_projects(
    raw_targets: list[str | os.PathLike[str]],
    *,
    config_path: Path | None = None,
    runs_dir: Path | None = None,
    current_run_id: str | None = None,
    home: Path | None = None,
    canonical_map: dict[str, Path] | None = None,
) -> list[dict[str, Any]]:
    """Idempotently register or grandfather target repositories in config.json."""
    resolved_home = (home or Path(os.path.expanduser("~"))).resolve()
    cfg_path = (
        config_path.expanduser().resolve()
        if config_path is not None
        else Path(os.environ.get("ORC_CONFIG_PATH") or (resolved_home / ".orc" / "config.json")).expanduser().resolve()
    )
    resolved_runs = (
        runs_dir.expanduser().resolve()
        if runs_dir is not None
        else Path(os.environ.get("ORC_RUNS_DIR") or (cfg_path.parent / "runs")).expanduser().resolve()
    )
    targets: list[Path] = []
    seen_raw: set[str] = set()
    seen: set[Path] = set()
    for raw in raw_targets:
        raw_key = os.fspath(raw)
        if raw_key in seen_raw:
            continue
        seen_raw.add(raw_key)
        repo = canonical_map[raw_key] if (canonical_map and raw_key in canonical_map) else canonical_repo(raw)
        if repo not in seen:
            seen.add(repo)
            targets.append(repo)
    cfg_path.parent.mkdir(parents=True, exist_ok=True)
    lock_path = cfg_path.parent / ".config.lock"
    with open(lock_path, "a+", encoding="utf-8") as lock_handle:
        fcntl.flock(lock_handle.fileno(), fcntl.LOCK_EX)
        try:
            if cfg_path.exists():
                loaded = json.loads(cfg_path.read_text(encoding="utf-8"))
                if not isinstance(loaded, dict):
                    raise ValueError(f"{cfg_path} must contain a JSON object")
                config: dict[str, Any] = loaded
            else:
                config = {}
            raw_repos = config.get("repos")
            if raw_repos is None:
                repos: dict[str, Any] = {}
            elif isinstance(raw_repos, dict):
                repos = dict(raw_repos)
            else:
                raise ValueError("config.json repos field must be an object")

            dirty = False
            summaries: list[dict[str, Any]] = []
            for repo in targets:
                key = portable_key(repo, resolved_home)
                matching_keys = [
                    existing_key
                    for existing_key in list(repos.keys())
                    if isinstance(repos.get(existing_key), dict)
                    and matches_repo(existing_key, repo, resolved_home)
                ]
                merged: dict[str, Any] = {}
                for existing_key in matching_keys:
                    if existing_key != key:
                        merged.update(repos[existing_key])
                if key in matching_keys:
                    merged.update(repos[key])

                version = merged.get("setupVersion")
                if isinstance(version, int) and not isinstance(version, bool) and version >= SETUP_VERSION:
                    for existing_key in matching_keys:
                        if existing_key != key:
                            repos.pop(existing_key, None)
                            dirty = True
                    if repos.get(key) != merged:
                        repos[key] = merged
                        dirty = True
                    summaries.append({"key": key, "mainRepoPath": str(repo), "action": "configured", "entry": merged})
                    continue

                if matching_keys:
                    legacy_wt = legacy_worktree_setting(config, repo, resolved_home, key)
                    for existing_key in matching_keys:
                        if existing_key != key:
                            repos.pop(existing_key, None)
                    if legacy_wt is not None and "worktree" not in merged:
                        merged["worktree"] = legacy_wt
                    merged["setupVersion"] = SETUP_VERSION
                    repos[key] = merged
                    dirty = True
                    summaries.append({"key": key, "mainRepoPath": str(repo), "action": "grandfathered", "entry": merged})
                    continue

                entry, action = initial_repo_entry(
                    config,
                    resolved_runs,
                    repo,
                    home=resolved_home,
                    current_run_id=current_run_id,
                )
                repos[key] = entry
                dirty = True
                summaries.append({"key": key, "mainRepoPath": str(repo), "action": action, "entry": entry})

            if dirty:
                project_settings.pin_default_ship_action(config)
                config["repos"] = repos
                _atomic_write_json(cfg_path, config)
        finally:
            fcntl.flock(lock_handle.fileno(), fcntl.LOCK_UN)
    return summaries
