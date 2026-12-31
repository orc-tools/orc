"""Assemble pinned child commits without checking out, advancing or locking their branches."""
from __future__ import annotations

import collections
import os
from pathlib import Path
import shutil
import signal
import subprocess
import tempfile

import collision_radar as git
import qa_sandbox


class Incomplete(Exception):
    """Evidence is unavailable, so the parent must not report a pass."""


def _git(repo, *args, allow_conflict=False, output=None):
    env = git.git_env(readonly=True)
    env.update(GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL=os.devnull, GIT_TERMINAL_PROMPT="0",
               GIT_NO_LAZY_FETCH="1", GIT_NO_REPLACE_OBJECTS="1")
    result = subprocess.run(["git", "-C", str(repo), "-c", "core.hooksPath=" + os.devnull,
                             "-c", "user.email=stack@orc.invalid", "-c", "user.name=Orc",
                             *args], env=env, text=True, errors="replace", timeout=60,
                            stdout=output or subprocess.PIPE, stderr=subprocess.PIPE)
    if result.returncode and not (allow_conflict and result.returncode == 1):
        raise Incomplete("Git could not %s in %s. %s" % (args[0], repo.name, result.stderr.strip()[:300]))
    return result


def _order(children):
    pending = {row["id"]: row for row in children}
    seen = set()
    while pending:
        ready = [key for key, row in pending.items() if set(row["depends"]) <= seen]
        if not ready:
            raise Incomplete("Missing or circular dependencies for " +
                             ", ".join(row["label"] for row in pending.values()) + ".")
        for key in ready:
            seen.add(key)
            yield pending.pop(key)


def finding(title, detail, fix, members, *, kind="risk", proof=""):
    return {"title": title, "detail": detail, "fix": fix, "kind": kind, "proof": proof,
            "children": [row["id"] for row in members],
            "target": next((row["id"] for row in reversed(members) if row["writable"]), None)}


def _ancestor(repo, commit, tip):
    return not _git(repo, "merge-base", "--is-ancestor", commit, tip, allow_conflict=True).returncode


def _private_repo(root, source, base):
    # Only Git objects are shared. Even a test that writes refs in the disposable
    # checkout has a separate common directory, index, hooks and config.
    repo = root / "integration.git"
    _git(root, "init", "--bare", "--quiet", str(repo))
    objects = _git(Path(source), "rev-parse", "--path-format=absolute", "--git-path", "objects").stdout.strip()
    if not objects or "\n" in objects:
        raise Incomplete("Could not locate this project's Git objects.")
    (repo / "objects/info/alternates").write_text(objects + "\n")
    # Borrowed objects do not say where a shallow repository's history stops.
    shallow = Path(_git(Path(source), "rev-parse", "--path-format=absolute", "--git-path", "shallow").stdout.strip())
    if shallow.is_file():
        shutil.copyfile(shallow, repo / "shallow")
    _git(repo, "update-ref", "refs/heads/" + base["branch"], base["head"])
    return repo


def _changes(repo, child, main):
    tip = child["head"]
    start = child["start"]
    if not start or not _ancestor(repo, start, tip):
        start = _git(repo, "merge-base", main, tip).stdout.strip()
    paths = _git(repo, "diff", "--name-only", "-z", start, tip).stdout.split("\0")
    # Keep the comparison bounded even for a rebuilt bundle or a large fixture.
    with tempfile.TemporaryFile() as stream:
        _git(repo, "diff", "--no-ext-diff", "--no-textconv", "--unified=1", start, tip, "--", ".",
             ":(exclude)**/dist/**", ":(exclude)*.lock", ":(exclude)*.min.*",
             ":(exclude)**/.env*", ":(exclude)*.pem", ":(exclude)*.key", output=stream)
        stream.seek(0)
        patch = stream.read(12001).decode(errors="replace")
    return start, [p for p in paths if p], patch


def _combine(repo, base, members, findings, evidence):
    tip = base["head"]
    owners = collections.defaultdict(list)
    included = {}
    for child in members:
        name, head = child["label"], child["head"]
        if not head:
            raise Incomplete("%s has no available commit." % name)
        start, paths, patch = _changes(repo, child, base["head"])
        evidence[child["id"]] = {"paths": paths[:200], "patch": patch[:12000],
                                  "partial": len(patch) > 12000 or len(paths) > 200}
        for key in child["depends"]:
            lower = included.get(key)
            if lower and not lower["landed"] and not _ancestor(repo, lower["head"], head):
                findings.append(finding(name + " is behind " + lower["label"],
                    "%s does not include %s at %s." % (name, lower["label"], lower["head"][:10]),
                    "Update the dependency and rerun its checks.", [lower, child]))
        included[child["id"]] = child
        if child["landed"]:
            landed = child["landed"]
            if not _ancestor(repo, landed, tip) and not any(
                    not other["landed"] and _ancestor(repo, landed, other["head"]) for other in members):
                raise Incomplete(name + " merged but its merge commit is missing from the local base.")
            continue
        if not paths:
            raise Incomplete(name + " has no committed changes yet.")
        if not _ancestor(repo, head, tip):
            # After a squash merge the original parent is not an ancestor of main.
            # Replay only the dependent's own changes in that case.
            options = []
            if any(included.get(key, {}).get("landed") for key in child["depends"]) and not _ancestor(repo, start, tip):
                options = ["--merge-base=" + start]
            trial = _git(repo, "merge-tree", "--write-tree", "--name-only", *options, tip, head, allow_conflict=True)
            tree, *lines = trial.stdout.splitlines()
            if trial.returncode:
                conflicts = lines[:lines.index("")] if "" in lines else lines
                other = {owner["id"]: owner for path in conflicts for owner in owners[path]}
                names = ", ".join(row["label"] for row in other.values()) or base["branch"]
                findings.append(finding("Merge conflict in " + name, "%s conflicts with %s in %s." %
                    (name, names, ", ".join(conflicts[:5])), "Resolve these conflicting edits and check again.",
                    [*other.values(), child], kind="conflict", proof=trial.stdout[:1600]))
                raise Incomplete("Tests stopped at a merge conflict.")
            tip = _git(repo, "commit-tree", tree, "-p", tip, "-p", head, "-m", "Disposable stack").stdout.strip()
        for path in paths:
            owners[path].append(child)
    return tip


def run_test(command, cwd, root):
    argv, env, cleanup = qa_sandbox.prepare_run(command, str(cwd), writable_scratch=str(root))
    try:
        with tempfile.TemporaryFile() as log:
            with subprocess.Popen(argv, cwd=cwd, env=env, stdin=subprocess.DEVNULL, stdout=log,
                                  stderr=subprocess.STDOUT, start_new_session=True) as process:
                try:
                    code = process.wait(timeout=300)
                except subprocess.TimeoutExpired:
                    raise Incomplete("Test timed out after five minutes.") from None
                finally:
                    try:
                        os.killpg(process.pid, signal.SIGKILL)
                    except ProcessLookupError:
                        pass
            log.seek(max(0, log.tell() - 2400))
            return code, log.read().decode(errors="replace").strip()
    finally:
        qa_sandbox.cleanup_paths(cleanup)


def _tests(root, repo, cwd, members, tests, output, run):
    for kind in ("targeted", "end-to-end"):
        selected = [test for test in tests if test["kind"] == kind]
        if not selected:
            output["blocked"].append("No approved %s tests for %s." % (kind, cwd.name))
        for test in selected:
            command = test["command"]
            code, log = run(command, cwd, root)
            result = {"name": test["name"], "kind": kind, "code": code, "command": command,
                      "project": cwd.name, "detail": log, "individual": []}
            output["tests"].append(result)
            if code == 0:
                continue
            if code < 0 or code in (126, 127):
                result["unavailable"] = True
                output["blocked"].append("%s could not run in %s. Check the command and dependencies." %
                                         (test["name"], cwd.name))
                continue
            failed = []
            for index, child in enumerate(members):
                status = test["proof"].get(child["id"])
                if status is None:
                    with tempfile.TemporaryDirectory(dir=root) as separate:
                        checkout = Path(separate) / cwd.name
                        _git(repo, "worktree", "add", "--quiet", "--detach", str(checkout), child["head"])
                        status, _ = run(command, checkout, root)
                if status < 0 or status in (126, 127):
                    output["blocked"].append(test["name"] + " could not run on " + child["label"] + ".")
                    result["individual"].append(child["label"] + " unavailable")
                    continue
                result["individual"].append("%s %s" % (child["label"], "failed" if status else "passed"))
                if status:
                    failed.append(child)
            together = not failed and len(members) > 1 and all(s.endswith(" passed") for s in result["individual"])
            output["findings"].append(finding(test["name"] + (" failed only together" if together else " failed"),
                ", ".join(result["individual"]) + ". The combined check exited with %d." % code,
                "Reproduce the failure with these commits and fix " +
                ("the interaction between the changes." if together else "the failing check."),
                failed or members, kind="test", proof=command + "\n" + log))


def verify(snapshot, approved, run=run_test):
    output = {"tests": [], "findings": [], "blocked": [], "evidence": {}}
    try:
        ordered = list(_order(snapshot["children"]))
        with tempfile.TemporaryDirectory(prefix="orc-stack-") as temporary:
            root = Path(temporary).resolve()
            projects = root / "projects"
            projects.mkdir()
            checkouts = []
            for i, (source, base) in enumerate(snapshot["bases"].items()):
                if not base["head"]:
                    raise Incomplete("The local base is unavailable for %s." % Path(source).name)
                members = [row for row in ordered if row["repo"] == source]
                dest = root / str(i)
                dest.mkdir()
                repo = _private_repo(dest, source, base)
                tip = _combine(repo, base, members, output["findings"], output["evidence"])
                checkout = projects / Path(source).name
                if checkout.exists():
                    raise Incomplete("Two projects share the checkout name " + checkout.name + ".")
                _git(repo, "worktree", "add", "--quiet", "--detach", str(checkout), tip)
                tests = [t for t in snapshot["tests"] if t["repo"] == source and t["id"] in approved]
                checkouts.append((repo, checkout, members, tests))
            for args in checkouts:
                _tests(root, *args, output, run)
    except (Incomplete, qa_sandbox.SandboxError) as error:
        output["blocked"].append(str(error))
    except (OSError, subprocess.SubprocessError) as error:
        output["blocked"].append("Couldn't assemble or test the stack. " + str(error)[:200])
    return output
