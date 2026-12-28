"""What a repository's own files say, so Git only runs once something moved.

Orc asks every project the same few questions every minute: where its remote
is, which branches it has, what has been pushed. Nearly always nothing changed
since the last time. Git replaces a file whenever one of those answers changes,
and replacing a file changes the time on its folder, so a few stats tell
whether the last answer still holds.
"""
import os
import subprocess
import threading
import time

from review_context import HOOK_GIT_ENV
import stat_cache

# A change these files do not show, such as one to ~/.gitconfig, is noticed
# this late.
MAX_AGE_SECONDS = 10 * 60
# How long a folder without a repository, or a failed ask, is left alone.
RETRY_SECONDS = 30
# Some disks keep times to the second or two. A repository that moved more
# recently than this could move again without its times changing.
SETTLE_SECONDS = 2
GIT_TIMEOUT = 5
_REPOS_MAX = 512

_LOCK = threading.Lock()
_ORIGINS = {}
_KNOWN = {}


def git_dirs(repo):
    """``(git_dir, common_dir)`` of a checkout or linked worktree, or
    ``(None, None)`` for a folder that is neither."""
    if not repo:
        return None, None
    repo = os.fspath(repo)
    marker = os.path.join(repo, ".git")
    try:
        if os.path.isdir(marker):
            return marker, marker
        if not os.path.isfile(marker):
            return None, None
        with open(marker, encoding="utf-8", errors="replace") as handle:
            line = handle.readline().strip()
        if not line.startswith("gitdir:"):
            return None, None
        git_dir = os.path.normpath(os.path.join(repo, line[len("gitdir:"):].strip()))
        common_file = os.path.join(git_dir, "commondir")
        if not os.path.isfile(common_file):
            return git_dir, git_dir
        with open(common_file, encoding="utf-8", errors="replace") as handle:
            return git_dir, os.path.normpath(os.path.join(git_dir, handle.readline().strip()))
    except OSError:
        return None, None


def origin_url(repo):
    """The address of `repo`'s origin remote, or None without one. Nothing is
    fetched."""
    if not isinstance(repo, (str, os.PathLike)) or not str(repo).strip():
        return None
    repo = os.path.expanduser(repo)
    common = git_dirs(repo)[1]
    stamp = stat_cache.optional_file_key(os.path.join(common, "config")) if common else None
    now = time.monotonic()
    with _LOCK:
        kept = _ORIGINS.get(repo)
    if kept is not None and kept[0] == stamp and now < kept[1]:
        return kept[2]
    code, url = _ask_origin(repo) if os.path.isdir(repo) else (None, None)
    # 2 is Git's "no such remote". Any other failure may not repeat.
    holds = stamp is not None and code in (0, 2)
    with _LOCK:
        stat_cache.keep_recent(
            _ORIGINS, repo, (stamp, now + (MAX_AGE_SECONDS if holds else RETRY_SECONDS), url), _REPOS_MAX)
    return url


def _ask_origin(repo):
    env = {name: value for name, value in os.environ.items() if name not in HOOK_GIT_ENV}
    try:
        done = subprocess.run(["git", "-C", repo, "remote", "get-url", "origin"], env=env,
                              capture_output=True, text=True, timeout=GIT_TIMEOUT)
    except (OSError, subprocess.SubprocessError):
        return None, None
    return done.returncode, (done.stdout.strip() or None) if done.returncode == 0 else None


class Known(dict):
    """Answers about one repository, by question."""

    def ask(self, question, find):
        """The kept answer, else what `find()` returns. None says it could not
        be found out, and is asked again next time."""
        answer = self.get(question)
        if answer is None:
            answer = find()
            if answer is not None:
                self[question] = answer
        return answer


def known(repo):
    """Where to keep what Git says about `repo`'s branches and history. It is
    the same `Known` until something there moves, and then an empty one. Take
    it before asking Git: a move during the ask then drops that answer too."""
    repo = os.fspath(repo)
    stamp, moved = _refs_stamp(repo)
    now = time.monotonic()
    with _LOCK:
        kept = _KNOWN.get(repo)
        if kept is not None and kept[0] == stamp and now - kept[1] < MAX_AGE_SECONDS:
            return kept[2]
        answers = Known()
        if stamp is not None and time.time() - moved > SETTLE_SECONDS:
            stat_cache.keep_recent(_KNOWN, repo, (stamp, now, answers), _REPOS_MAX)
        else:
            _KNOWN.pop(repo, None)
        return answers


def _refs_stamp(repo):
    """What changes when a branch, a remote's branch or the checkout moves, and
    when that last happened. (None, 0) without a repository. It stats folders,
    not refs: a repository may have thousands of refs in a few dozen folders."""
    git_dir, common = git_dirs(repo)
    if not common:
        return None, 0
    files = [stat_cache.optional_file_key(path) for path in (
        os.path.join(git_dir, "HEAD"),
        *(os.path.join(common, name) for name in ("config", "packed-refs", "shallow")))]
    if files[0] is None:
        return None, 0
    folders = [entry for name in ("heads", "remotes") for entry in _folder_times(os.path.join(common, "refs", name))]
    # Where Git 2.45 and later can keep every ref instead of those folders.
    folders += [(path, changed) for path in (os.path.join(git_dir, "reftable"), os.path.join(common, "reftable"))
                if (changed := stat_cache.dir_mtime_ns(path)) is not None]
    moved = max([key[3] for key in files if key] + [changed for _path, changed in folders])
    return (tuple(files), tuple(folders)), moved / 1e9


def _folder_times(top):
    """Every folder from `top` down, with when an entry in it last changed."""
    times, waiting = [], [top]
    while waiting:
        folder = waiting.pop()
        try:
            times.append((folder, os.stat(folder).st_mtime_ns))
            with os.scandir(folder) as entries:
                waiting += [entry.path for entry in entries if entry.is_dir(follow_symlinks=False)]
        except OSError:
            continue
    return sorted(times)
