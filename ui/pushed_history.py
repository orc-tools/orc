"""Whether a commit still builds on what GitHub already has on a PR's branch.

Orc never force-pushes. A commit made by rebasing or amending a branch after
it was pushed no longer builds on the branch's tip on GitHub, so git refuses
its push as non-fast-forward. Checking first lets Orc refuse to offer that
push, and say why in plain words, instead of showing git's rejection on every
click.
"""

import os
import subprocess


def _git(repo, *args):
    return subprocess.run(["git", *args], cwd=repo, capture_output=True, text=True, timeout=60,
                          env=dict(os.environ, GIT_TERMINAL_PROMPT="0"))


def replaced_tip(repo, branch, head):
    """The commit origin's `branch` is at when `head` and it have split apart,
    so a push of `head` could only replace it. None when the push would
    fast-forward, when GitHub is already ahead of `head`, or when origin's
    branch cannot be read (the push then reports its own error)."""
    if not (repo and branch and head) or not os.path.isdir(repo):
        return None
    tracking = f"refs/remotes/origin/{branch}"
    try:
        if _git(repo, "fetch", "--no-tags", "origin", f"+refs/heads/{branch}:{tracking}").returncode:
            return None
        tip = _git(repo, "rev-parse", "--verify", "--quiet", f"{tracking}^{{commit}}").stdout.strip()
        if not tip:
            return None
        # --is-ancestor exits 1 for "no" and 128 when it cannot tell.
        if _git(repo, "merge-base", "--is-ancestor", tip, head).returncode != 1:
            return None
        if _git(repo, "merge-base", "--is-ancestor", head, tip).returncode != 1:
            return None
    except (OSError, subprocess.TimeoutExpired):
        return None
    return tip


def refusal(branch, tip, head):
    """Why a push of `head` onto `branch` at `tip` would be refused."""
    return (f"GitHub's {branch} is at {tip[:7]}, and {head[:7]} does not build on it: the branch "
            "was rebased or amended after it was pushed, and Orc never force-pushes. Redo the "
            f"round's commit on top of {tip[:7]}, merging the new base into the branch instead "
            "of rebasing it.")
