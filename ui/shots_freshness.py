"""Whether a run's screenshots predate UI commits on its branch.

orc-shot notes the commit each after-shot was taken at as `head` in
shots/manifest.json, and `orc-shots-stale --stamp` notes it for a
repository's own capture tool. The newest noted commit on the branch is when
the screenshots were last current, and every later commit that touches a UI
file (ui_files.is_ui, templates included) makes them stale.

A manifest with no noted commit on the branch, such as one taken before this
existed or on a branch since rebased, falls back to the newest after-shot's
modified time: commits made after it count.
"""
from __future__ import annotations

import json
import os
import subprocess
import threading
import time
from pathlib import Path

from linked_pr import cli_delivery_supported, linked_pr_url
from ui_files import is_ui

MANIFEST = Path("shots") / "manifest.json"
GIT_TIMEOUT = 10
# The run list asks on every scan; a branch rarely moves faster than this.
CACHE_SECONDS = 20
_CACHE: dict[str, tuple[float, tuple, dict | None]] = {}
_CACHE_LOCK = threading.Lock()


def entries(run_dir) -> list[dict]:
    """The manifest's flows, or [] when there is none."""
    try:
        data = json.loads((Path(run_dir) / MANIFEST).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    if isinstance(data, dict):
        data = data.get("shots")
    return [entry for entry in data if isinstance(entry, dict)] if isinstance(data, list) else []


def _git(repo, *args) -> str | None:
    try:
        result = subprocess.run(["git", "-C", str(repo), *args], capture_output=True, text=True,
                                timeout=GIT_TIMEOUT, check=False)
    except (OSError, subprocess.SubprocessError):
        return None
    return result.stdout if result.returncode == 0 else None


def _branch_commits(repo, base: str, tip: str) -> list[tuple[str, int, list[str]]] | None:
    """(sha, commit time, changed files) for each first-parent commit in
    base..tip, newest first. A merge brings another branch's work, which is
    not this run's change, so its files are not listed."""
    out = _git(repo, "log", "--first-parent", "--no-renames", "--format=%x00%H %ct",
               "--name-only", f"{base}..{tip}")
    if out is None:
        return None
    commits = []
    for block in out.split("\0")[1:]:
        head, _, files = block.partition("\n")
        sha, _, stamp = head.strip().partition(" ")
        try:
            when = int(stamp)
        except ValueError:
            continue
        commits.append((sha, when, [line for line in files.splitlines() if line.strip()]))
    return commits


def _newest_after_mtime(run_dir, flows) -> float | None:
    times = []
    for entry in flows:
        after = entry.get("after")
        if isinstance(after, str) and after:
            try:
                times.append((Path(run_dir) / "shots" / after).stat().st_mtime)
            except OSError:
                pass
    return max(times) if times else None


def check(run_dir, repo, tip: str, base: str | None) -> dict | None:
    """{"commits": n, "files": [...], "since": <sha or None>} when UI commits
    landed on `tip` after the screenshots were taken (n may be 0), or None
    when there are no screenshots or the branch cannot be read."""
    flows = [entry for entry in entries(run_dir) if entry.get("after")]
    if not flows:
        return None
    heads = {entry["head"] for entry in flows if isinstance(entry.get("head"), str)}
    tip_sha = (_git(repo, "rev-parse", "--verify", f"{tip}^{{commit}}") or "").strip()
    if not tip_sha:
        return None
    if tip_sha in heads:
        return {"commits": 0, "files": [], "since": tip_sha}
    base_sha = (_git(repo, "rev-parse", "--verify", f"{base}^{{commit}}") or "").strip() if base else ""
    commits = _branch_commits(repo, base_sha, tip_sha) if base_sha else None
    if commits is None:
        return None
    since = None
    later = commits
    for index, (sha, _, _) in enumerate(commits):
        if sha in heads:
            since, later = sha, commits[:index]
            break
    else:
        if base_sha in heads:
            since = base_sha
        else:
            taken = _newest_after_mtime(run_dir, flows)
            if taken is None:
                return None
            later = [commit for commit in commits if commit[1] > taken]
    stale = [(sha, [f for f in files if is_ui(f, templates=True)]) for sha, _, files in later]
    stale = [(sha, files) for sha, files in stale if files]
    files = sorted({f for _, changed in stale for f in changed})
    return {"commits": len(stale), "files": files, "since": since}


def applies(meta) -> bool:
    """A single-repository run with an open PR Orc delivers."""
    return (meta.get("prState") not in ("closed", "merged") and not meta.get("remote")
            and cli_delivery_supported(meta) and bool(linked_pr_url(meta))
            and isinstance(meta.get("repoPath"), str) and isinstance(meta.get("branch"), str))


def state(run_dir, meta) -> dict | None:
    """{"commits": n, "files": [...]} when the open PR's screenshots predate
    n UI commits on its branch, else None. Cached briefly per run."""
    if not applies(meta):
        return None
    folder = str(run_dir)
    try:
        stamp = os.stat(Path(folder) / MANIFEST).st_mtime_ns
    except OSError:
        return None
    key = (stamp, meta.get("repoPath"), meta.get("branch"), meta.get("buildBaseCommit"))
    now = time.monotonic()
    with _CACHE_LOCK:
        cached = _CACHE.get(folder)
    if cached and cached[1] == key and now - cached[0] < CACHE_SECONDS:
        return cached[2]
    repo = Path(meta["repoPath"]).expanduser()
    found = check(folder, repo, f"refs/heads/{meta['branch']}", meta.get("buildBaseCommit"))
    result = {"commits": found["commits"], "files": found["files"][:12]} if found and found["commits"] else None
    with _CACHE_LOCK:
        if len(_CACHE) >= 4096:
            _CACHE.clear()
        _CACHE[folder] = (now, key, result)
    return result


def stamp(run_dir, head: str, labels=None) -> int:
    """Note `head` as the commit the after-shots show, on the flows named in
    `labels` (all when None). Returns how many flows it noted."""
    path = Path(run_dir) / MANIFEST
    data = json.loads(path.read_text(encoding="utf-8"))
    flows = data.get("shots") if isinstance(data, dict) else data
    if not isinstance(flows, list):
        raise ValueError("shots/manifest.json holds no flows")
    noted = 0
    for entry in flows:
        if isinstance(entry, dict) and entry.get("after") and (labels is None or entry.get("label") in labels):
            entry["head"] = head
            noted += 1
    temp = path.with_name(path.name + ".tmp")
    temp.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    os.replace(temp, path)
    return noted


def summary(found: dict) -> str:
    n = found["commits"]
    return f"Screenshots predate {n} UI commit{'s' if n != 1 else ''}"
