"""Where a pull request's branch stands against its base on GitHub, and
**Update from main** on the PR card, which merges that base in.

Git only: the caller fetches first, holds the repository lock around `merge`,
and does the push and the message to the run's agent (update_from_base in
ui/serve.py). Main is `origin/main` here, never the local one, which can hold
merges GitHub has not seen.
"""
from __future__ import annotations

from pathlib import Path

import collision_radar as radar

# meta.json's note of an update that is not on GitHub yet: {base, target (the
# base's commit), files (how many the run's agent is settling, 0 once it
# stops), rereview (the push has to ask for a new review), at}. The watch loop
# drops it once GitHub's branch holds `target`.
KEY = "baseUpdate"


def heads(repo: str | Path, branch: str, base: str) -> dict:
    """The branch here, the branch on GitHub and the base on GitHub, as the
    last fetch left them; None for one that does not exist."""
    return {"local": radar.ref_sha(repo, f"refs/heads/{branch}"),
            "remote": radar.ref_sha(repo, f"refs/remotes/origin/{branch}"),
            "base": radar.ref_sha(repo, f"refs/remotes/origin/{base}")}


def compare(repo: str | Path, branch: str, base: str, config_dir: str | None = None) -> dict | None:
    """{base, behind, conflicts} for the PR card's Main row: how many commits
    the base has that the branch lacks, and how many files conflict. The
    branch is the one here, which counts a merge that waits for its push,
    unless GitHub's is further on. None when git cannot tell."""
    at = heads(repo, branch, base)
    if not at["base"] or not (at["local"] or at["remote"]):
        return None
    head = at["local"]
    if not head or at["remote"] and radar.is_ancestor(repo, head, at["remote"]):
        head = at["remote"]
    count = radar.run_git(repo, "rev-list", "--count", f"{head}..{at['base']}", readonly=True)
    if count is None or count.returncode != 0:
        return None
    behind = int(count.stdout)
    trial = radar.trial_merge(repo, head, target_branch=base, target_head=at["base"],
                              config_dir=config_dir) if behind else {}
    # A generated file conflicts on GitHub all the same, though the update
    # rebuilds it without the agent.
    return {"base": base, "behind": behind,
            "conflicts": len(trial.get("conflictFiles") or []) + len(trial.get("regeneratedFiles") or [])}


def blocker(checkout: str | Path | None, branch: str, at: dict) -> str | None:
    """Why the base cannot be merged into `checkout` and pushed right now."""
    if not checkout or not Path(checkout).is_dir():
        return "This run's worktree is gone, so there is nowhere to merge."
    current = radar.run_git(checkout, "symbolic-ref", "--quiet", "--short", "HEAD", readonly=True)
    if current is None or current.stdout.strip() != branch:
        return f"The worktree is not on {branch}."
    if radar.git_op_in_progress(str(checkout)):
        return "The worktree is in the middle of another git operation. Finish or abort it first."
    dirty = radar.dirty_and_untracked(checkout)
    if dirty:
        more = f" and {len(dirty) - 1} more" if len(dirty) > 1 else ""
        return f"The worktree has uncommitted changes in {dirty[0]}{more}. Commit or discard them first."
    if not at["remote"]:
        return f"GitHub has no {branch} branch to update."
    if at["local"] == at["remote"]:
        return None
    if radar.is_ancestor(checkout, at["remote"], at["local"]):
        return "This branch has commits the PR does not have yet. Push them first."
    return f"{branch} has moved on GitHub since this run last pushed, so nothing was changed. Pull it into the worktree first."


def merge(repo: str | Path, checkout: str | Path, branch: str, base: str, at: dict,
          config_dir: str | None = None) -> dict:
    """Merge the base into the checkout `blocker` cleared; `repo` is its main
    repository, which Settings keeps the generated-file rules under. state is
    ``merged`` with the new `head`, ``conflicted`` with the `files` the agent
    has to settle, or ``error``; the last two leave the branch as it was."""
    result = radar.merge_commit_into_checkout(
        checkout, at["base"], f"chore: merge {base} ({at['base'][:7]}) into {branch}",
        radar.both_sides_changed_files(checkout, at["local"], at["base"]),
        radar.repo_generated_rules(repo, config_dir=config_dir))
    if result["state"] == "conflicted":
        radar.run_git(checkout, "merge", "--abort")
    return result


def rebase_diff(meta: dict, repo: str | Path, branch: str, base: str) -> None:
    """Measure the run's changes from the newest commit of the base the branch
    holds, so the diff leaves out what the merge brought in."""
    at = heads(repo, branch, base)
    found = radar.run_git(repo, "merge-base", at["local"] or "", at["base"] or "", readonly=True)
    held = found.stdout.strip() if found is not None and found.returncode == 0 else ""
    measured = meta.get("buildBaseCommit")
    if not held or not isinstance(measured, str) or radar.is_ancestor(repo, held, measured):
        return
    fresh = radar.stack_base_commit(str(repo), measured, held, base)
    if fresh:
        radar.update_meta_base(meta, fresh, str(repo))


def conflict_request(url: str, branch: str, base: str, files: list[str]) -> str:
    """What the run's agent is asked once a press found real conflicts."""
    listed = ", ".join(f"`{path}`" for path in files[:10]) + (f" and {len(files) - 10} more" if len(files) > 10 else "")
    return (f"Update {branch} from {base}. It conflicts with origin/{base} in {listed}.\n\n"
            f"Run `git fetch origin {base}` and `git merge origin/{base}` in this run's worktree. Resolve each "
            "conflict so both sides' changes survive, run the tests that cover those files, and commit the merge. "
            f"Do not rebase, and stop before pushing: I'll push it to {url} myself.")
