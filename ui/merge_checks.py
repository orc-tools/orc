"""Run Orc's shared regression checks on a frozen Git tree, away from the live checkout."""

import contextlib
import os
from pathlib import Path
import re
import signal
import subprocess
import sys
import tempfile


SOURCE_FILES = ("bin/orc-merge-main", "skills/orc/SKILL.md", "ui/serve.py",
                "distribution/policy.json", "bin/test", "bin/orc-test-select", "tests/selection.json")
TEST_PATH = re.compile(r"tests/(?:test_[a-zA-Z0-9_]+\.py|test-[a-zA-Z0-9_-]+\.m?js)")


def is_source(repo):
    return all((Path(repo) / name).is_file() for name in SOURCE_FILES)


def _run(root, *argv, timeout=30):
    env = {key: value for key, value in os.environ.items()
           if not key.startswith(("GIT_", "ORC_TEST_"))}
    with subprocess.Popen(argv, cwd=root, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                          start_new_session=True, text=True, errors="replace") as proc:
        try:
            output, _ = proc.communicate(timeout=timeout)
        except subprocess.TimeoutExpired:
            os.killpg(proc.pid, signal.SIGKILL)
            proc.communicate()
            raise ValueError(f"{argv[0]} did not finish in {timeout}s") from None
    return proc.returncode, output


def _checked(root, *argv):
    code, output = _run(root, *argv)
    if code:
        raise ValueError(output.strip() or f"{argv[0]} exited {code}")
    return output.strip()


@contextlib.contextmanager
def snapshot(repo, tree):
    # The index may contain a conflict resolution that has never been committed.
    # A local clone borrows Git objects but has its own index, refs and test records.
    with tempfile.TemporaryDirectory(prefix="orc-regressions-") as folder:
        root = Path(folder).resolve()
        _checked(root, "git", "clone", "-q", "--shared", "--no-checkout", "--", str(Path(repo).resolve()), ".")
        _checked(root, "git", "read-tree", "--reset", "-u", tree)
        common = Path(_checked(repo, "git", "rev-parse", "--path-format=absolute", "--git-common-dir"))
        # Match bin/test in a linked worktree, including its preinstalled static checks.
        for local, source in ((".git/orc-lint", common / "orc-lint"),
                              ("node_modules", Path(repo).resolve() / "node_modules")):
            if source.is_dir() and not (root / local).exists():
                (root / local).symlink_to(source, target_is_directory=True)
        yield root


def _tests(root, targets, timeout=120):
    if not targets or any(not TEST_PATH.fullmatch(t) or not (root / t).is_file() for t in targets):
        raise ValueError("Expected explicit, tracked Python or JavaScript tests")
    return _run(root, "bin/test", *targets, timeout=timeout)


def failed_files(output):
    """Only complete bin/test reports can identify the files to recheck."""
    if "[earlier output omitted" in output:
        return set()
    layers = re.findall(r"^FAIL (\w+) \(", output, re.M)
    if layers == ["python"]:
        paths = re.findall(r"^--- (.+?)(?:#\d+of\d+)? \(exit [1-9]\d*\) ---$", output, re.M)
    elif layers == ["javascript"]:
        paths = re.findall(r"^✖ (.+?) \([\d.]+ms\)$", output, re.M)
    else:
        return set()
    return set(paths) if all(TEST_PATH.fullmatch(path) for path in paths) else set()


def _failure(output, root):
    # Keep assertion values and subtest names. A red file alone cannot identify a regression.
    if not failed_files(output) or "AssertionError" not in output:
        return ""
    start = re.search(r"^--- tests/|^==> javascript$", output, re.M)
    if not start:
        return ""
    failure = output[start.start():].replace(str(root), "<checkout>")
    return re.sub(r"(?<=\()\d+(?:\.\d+)?m?s(?=[,)])|(?<= in )\d+\.\d+s$|(?<=duration_ms )[\d.]+$",
                  "<time>", failure, flags=re.M)


def check(repo, base, tree, run_dir=None):
    if not is_source(repo):
        return
    with snapshot(repo, tree) as candidate:
        targets = _checked(candidate, "bin/orc-test-select", "--before-merge", "--base", base).splitlines()
        pending = inherited(run_dir) if run_dir else {}
        for _, paths in pending.values():
            targets.extend(path for path in paths if (candidate / path).is_file())
        # bin/test stops at the first failing layer. An inherited Python failure
        # must not hide a new JavaScript failure.
        for python in (True, False):
            files = sorted({path for path in targets if path.endswith(".py") == python})
            if not files:
                continue
            code, output = _tests(candidate, files)
            if not code:
                continue
            failure = _failure(output, candidate)
            if code == 1 and failure:
                with snapshot(repo, base) as previous:
                    if all((previous / path).is_file() for path in files):
                        old_code, old = _tests(previous, files)
                        if old_code == code and _failure(old, previous) == failure:
                            print("Same assertion on base: " + ", ".join(sorted(failed_files(output))),
                                  file=sys.stderr)
                            continue
            raise ValueError("Fix the regression in this run before merging. Run bin/test "
                             + " ".join(files) + "\n" + output[-2500:])
    if pending:
        recheck_main(repo, run_dir, pending)


def inherited(run_dir, ids=None):
    import run_checks

    pending = {}
    for item in run_checks.checks(run_dir):
        key = item["id"]
        if (item["status"] != "fail" or item.get("onMain") is not True or run_checks.fix_runs(item)
                or (ids is not None and key not in ids) or item.get("artifact") != run_checks.check_log_path(key)):
            continue
        path = Path(run_dir) / item["artifact"]
        try:
            if path.is_symlink() or path.parent.is_symlink() or not path.is_file() or path.stat().st_size > 256 * 1024:
                continue
            files = failed_files(path.read_text(errors="replace"))
        except OSError:
            continue
        if files:
            pending[key] = (item, files)
    return pending


def recheck(repo, files, timeout=45):
    """Run `files` on local main: (main's commit, the files still failing,
    the files that ran), or None when the result is uncertain: not Orc's
    checkout, none of them on main, main moved while they ran, or a failure
    no complete log names. A file main does not have is left out, so one
    renamed test cannot cost the others their result."""
    if not files or not is_source(repo):
        return None
    try:
        ref = ("git", "rev-parse", "--verify", "refs/heads/main")
        head = _checked(repo, *ref)
        with snapshot(repo, head) as main:
            ran = {path for path in files if TEST_PATH.fullmatch(path) and (main / path).is_file()}
            if not ran:
                return None
            code, output = _tests(main, sorted(ran), timeout=timeout)
        if head != _checked(repo, *ref):
            return None
    except (OSError, ValueError):
        return None
    if not code:
        return head, set(), ran
    failing = failed_files(output) & ran
    return (head, failing, ran) if failing else None


def recheck_main(repo, run_dir, pending, timeout=45):
    """Mark the inherited failures whose tests now pass on main. A missing
    file, moved main or uncertain result keeps the original failure visible."""
    import run_checks

    if not pending:
        return set()
    found = recheck(repo, set().union(*(paths for _, paths in pending.values())), timeout)
    if found is None:
        return set()
    head, failing, ran = found
    passed = [item for item, paths in pending.values() if paths <= ran and not paths & failing]
    return run_checks.resolved_on_main(run_dir, passed, head) if passed else set()
