"""The branch a run merges into.

A run's own pick (meta `mergeBranch`, from the Ship menu's Merge to another
branch) wins, then its project's pinned merge branch (the project's
`mergeBranch` in ~/.orc/config.json), then the repository's default branch.
Merging, syncing, opening a PR, the worktree's starting point and the Ship
bar's labels all read it here, so they never disagree.

stdlib-only, like the rest of ui/.
"""
import os
import re
import subprocess

import project_settings

KEY = "mergeBranch"
# Where a project's merges land (Settings' Merge into): "fixed" merges every
# run into the project's branch, "ask" asks which branch on each run,
# starting from the last one picked. It goes with any Ship action that
# merges (Merge, Merge and push, Yeet it); without it runs merge into the
# default branch, or into a branch pinned before the key existed.
MODE_KEY = "mergeBranchMode"
MODES = ("fixed", "ask")
# The project's branches picked most recently, newest first, for the branch
# box's chips in Settings and on the Ship bar.
RECENT_KEY = "mergeBranchRecent"
MAX_RECENT = 5
MAX_BRANCH = 200
# A conservative subset of git check-ref-format: never a flag, never a range,
# never a reflog selector, never a lock file.
_BRANCH_RE = re.compile(r"[A-Za-z0-9._/+-]+")


def clean_branch(value):
    """`value` as a branch name Orc may hand to git, or None."""
    if not isinstance(value, str):
        return None
    name = value.strip()
    if (not name or len(name) > MAX_BRANCH or not _BRANCH_RE.fullmatch(name)
            or name.startswith(("-", "/", ".")) or name.endswith(("/", ".", ".lock"))
            or ".." in name or "//" in name or "/." in name or name == "HEAD"):
        return None
    return name


def project_branch(main_repo, config_dir=None):
    """The project's pinned merge branch, or None. Helpers outside serve.py
    find a test's config through ORC_CONFIG_DIR, as deploys do."""
    return clean_branch(project_entry(main_repo, config_dir).get(KEY))


def mode(project):
    """"fixed" or "ask" when the project merges into a branch of its own,
    else None. A project on Open PR has no merge to aim."""
    if not isinstance(project, dict) or project.get("shipAction") == "pr":
        return None
    value = project.get(MODE_KEY)
    return value if value in MODES else None


def recent(project):
    """The project's recent merge branches, newest first, cleaned."""
    raw = project.get(RECENT_KEY) if isinstance(project, dict) else None
    names = []
    for value in raw if isinstance(raw, list) else ():
        name = clean_branch(value)
        if name and name not in names:
            names.append(name)
    return names[:MAX_RECENT]


def remember(project, name):
    """Put `name` first in the project's recent merge branches, in place.
    Returns whether the list changed."""
    name = clean_branch(name)
    if not name or not isinstance(project, dict):
        return False
    before = project.get(RECENT_KEY)
    after = ([name] + [other for other in recent(project) if other != name])[:MAX_RECENT]
    if before == after:
        return False
    project[RECENT_KEY] = after
    return True


def project_entry(main_repo, config_dir=None):
    """The project's merged settings (project_settings.entry), with a test's
    config found through ORC_CONFIG_DIR as project_branch does."""
    config_dir = config_dir or os.environ.get("ORC_CONFIG_DIR") or None
    return project_settings.entry(main_repo, config_dir)


def _main_repo(meta):
    return (meta.get("mainRepoPath") or meta.get("repoPath")) if isinstance(meta, dict) else None


def chosen_branch(meta, config_dir=None):
    """The run's own pick, else its project's pin, else None for the default.
    A run that delivers several repositories merges each into its default
    branch: the Ship bar has no way yet to show one target per repository."""
    if not isinstance(meta, dict):
        return None
    repositories = meta.get("repositories")
    if meta.get("delivery") is not None or (isinstance(repositories, list) and len(repositories) > 1):
        return None
    return clean_branch(meta.get(KEY)) or project_branch(_main_repo(meta), config_dir)


def target_branch(meta, default, config_dir=None):
    """The branch this run merges into, given the repository's default."""
    return chosen_branch(meta, config_dir) or default


def _git(repo, *args, timeout=5):
    try:
        return subprocess.run(["git", "-C", str(repo), *args], capture_output=True,
                              text=True, timeout=timeout)
    except (OSError, subprocess.TimeoutExpired):
        return None


def _sha(repo, ref):
    result = _git(repo, "rev-parse", "--verify", "--quiet", "%s^{commit}" % ref)
    sha = result.stdout.strip() if result is not None and result.returncode == 0 else ""
    return sha if re.fullmatch(r"[0-9a-f]{40,64}", sha) else None


def _ancestor(repo, older, newer):
    result = _git(repo, "merge-base", "--is-ancestor", older, newer)
    return result is not None and result.returncode == 0


def branch_tip(repo, branch):
    """(commit, ref) to start new work from: the newer of the local branch and
    origin's copy, so a local branch left behind never hides pushed work.
    (None, None) when neither exists."""
    local = _sha(repo, "refs/heads/%s" % branch)
    remote = _sha(repo, "refs/remotes/origin/%s" % branch)
    if remote and (not local or (local != remote and _ancestor(repo, local, remote))):
        return remote, "origin/%s" % branch
    if local:
        return local, branch
    return None, None


def ensure_local_branch(repo, branch):
    """Make `refs/heads/<branch>` exist, tracking origin's copy when only that
    exists, and fast-forward it when it only lags origin. Returns the error, or
    None once the local branch is there."""
    local = _sha(repo, "refs/heads/%s" % branch)
    remote = _sha(repo, "refs/remotes/origin/%s" % branch)
    if not local and not remote:
        return "branch %s does not exist here or on origin" % branch
    if not local:
        result = _git(repo, "branch", "--quiet", "--track", branch, "origin/%s" % branch)
        if result is None or result.returncode:
            return "could not create %s from origin" % branch
        return None
    if remote and local != remote and _ancestor(repo, local, remote):
        # Moving a ref that a checkout holds would leave its files behind, so
        # only a branch nobody has checked out moves here; the merge itself
        # catches a checked-out one up with origin before it pushes.
        listed = _git(repo, "worktree", "list", "--porcelain")
        held = listed is not None and ("branch refs/heads/%s\n" % branch) in (listed.stdout + "\n")
        if not held:
            _git(repo, "update-ref", "refs/heads/%s" % branch, remote, local)
    return None


def branches(repo, limit=200):
    """Local and origin branch names for the Ship bar's branch picker, newest
    commit first, without duplicates or origin/HEAD."""
    result = _git(repo, "for-each-ref", "--sort=-committerdate",
                  "--format=%(refname)", "refs/heads", "refs/remotes/origin")
    if result is None or result.returncode:
        return []
    seen = []
    for ref in result.stdout.splitlines():
        if ref.startswith("refs/heads/"):
            name = ref[len("refs/heads/"):]
        elif ref.startswith("refs/remotes/origin/"):
            name = ref[len("refs/remotes/origin/"):]
        else:
            continue
        name = clean_branch(name)
        if name and name not in seen:
            seen.append(name)
        if len(seen) >= limit:
            break
    return seen

