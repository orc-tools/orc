"""Run Orc's shared regression checks on a frozen Git tree, away from the live checkout."""

import contextlib
import fcntl
import os
from pathlib import Path
import re
import shutil
import signal
import subprocess
import sys
import tempfile


SOURCE_FILES = ("bin/orc-merge-main", "skills/orc/SKILL.md", "ui/serve.py",
                "distribution/policy.json", "bin/test", "bin/orc-test-select", "tests/selection.json")
TEST_PATH = re.compile(r"tests/(?:test_[a-zA-Z0-9_]+\.py|test-[a-zA-Z0-9_-]+\.m?js)")
# The core tests take about 40 minutes at low priority on a quiet Mac, and about 50 on a busy one.
MAIN_CORE_SECONDS = 90 * 60
STOP_SECONDS = 10


class TimedOut(ValueError):
    """A command stopped at its time limit, with what it had printed."""

    def __init__(self, message, output):
        super().__init__(message)
        self.output = output


def is_source(repo):
    return all((Path(repo) / name).is_file() for name in SOURCE_FILES)


def _run(root, *argv, timeout=30, **settings):
    env = {key: value for key, value in os.environ.items()
           if not key.startswith(("GIT_", "ORC_TEST_"))}
    # These checks compare with main themselves.
    env.update(settings, ORC_TEST_ON_MAIN="1")
    with subprocess.Popen(argv, cwd=root, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                          start_new_session=True, text=True, errors="replace") as proc:
        try:
            output, _ = proc.communicate(timeout=timeout)
        except subprocess.TimeoutExpired:
            # A kill alone leaves bin/test's records of the run behind, about 250 MB.
            for stop in (signal.SIGTERM, signal.SIGKILL):
                # macOS refuses to signal a group that has ended but is not collected yet.
                with contextlib.suppress(ProcessLookupError, PermissionError):
                    os.killpg(proc.pid, stop)
                try:
                    output, _ = proc.communicate(timeout=STOP_SECONDS)
                    break
                except subprocess.TimeoutExpired as waiting:
                    output = (waiting.output or b"").decode(errors="replace")
            raise TimedOut(f"{argv[0]} did not finish in {timeout}s", output) from None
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
        common = Path(_checked(repo, "git", "rev-parse", "--path-format=absolute", "--git-common-dir"))
        clone = ("git", "clone", "-q", "--shared", "--no-checkout", "--", str(Path(repo).resolve()), ".")
        shallow = common / "shallow"
        if shallow.is_file():
            # Git ignores --shared for a shallow repository: it copies every reachable
            # object and misses the uncommitted tree. Lend the objects during the clone
            # and after it, and keep the list of commits where history stops.
            objects = _checked(repo, "git", "rev-parse", "--path-format=absolute", "--git-path", "objects")
            _checked(root, "env", f"GIT_ALTERNATE_OBJECT_DIRECTORIES={objects}", *clone)
            (root / ".git/objects/info/alternates").write_text(objects + "\n")
            shutil.copyfile(shallow, root / ".git/shallow")
        else:
            _checked(root, *clone)
        _checked(root, "git", "read-tree", "--reset", "-u", tree)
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


def waived_files(output):
    """The Python and JavaScript test files that `bin/test --changed` passed over,
    because main fails them in the same way."""
    if not re.search(r"^PASS \d+ layers \(.*, known main failures waived\)$", output, re.M):
        return set()
    return set(filter(TEST_PATH.fullmatch, re.findall(r"^KNOWN MAIN FAILURE (\S+) › ", output, re.M)))


def _terminal_output(match):
    captured = match["actual"]
    lines = captured.split(r"\r\n")
    welcome = [i for i, line in enumerate(lines)
               if line.startswith("Welcome to Ubuntu ") and "microsoft-standard-WSL" in line]
    end = [i for i, line in enumerate(lines)
           if re.fullmatch(r"/tmp/tmp[\w-]+/\.hushlogin file\.", line)]
    if len(welcome) != 1 or len(end) != 1 or welcome[0] >= end[0]:
        return match[0]
    for i in range(welcome[0] + 1, end[0]):
        if re.fullmatch(r" System information as of [\w :+-]+|"
                        r"  (?:System load|Processes|Users logged in|Memory usage|Swap usage|Usage of /): [ \d.%ofGB]+|"
                        r"  IPv[46] address for \w+: [\da-fA-F:.]+", lines[i]):
            lines[i] = lines[i].split(": ", 1)[0] if lines[i].startswith("  ") else " System information"
    lines[end[0]] = "<hushlogin>"
    return match["prefix"] + r"\r\n".join(lines)


def _request_progress(progress):
    # Gemini's sign-in check prints elapsed time even when no request failed.
    progress = re.sub(
        r"^([.FEsx]*gemini sign-in check: (?:signed in|signed out|inconclusive) in )\d+\.\d{3}s$",
        r"\1<time>", progress, flags=re.M)
    # Request threads can print their headers out of order among progress dots
    # and tracebacks. Keep their count, every traceback and the test results.
    progress, requests = re.subn(
        r"^([.FEsx]*)-{40}\nException occurred during processing of request from "
        r"\('127\.0\.0\.1', \d{1,5}\)\n", lambda m: m[1] + "\n" if m[1] else "", progress, flags=re.M)
    if not requests:
        return progress
    marks = []
    diagnostics = []
    for line in progress.splitlines():
        result = re.match(r"^[.FEsx]+(?=-{40}$|Traceback \(most recent call last\):$|gemini sign-in check: |$)", line)
        if result:
            marks.append(result[0])
            line = line[result.end():]
            if not line:
                continue
        diagnostics.append(line)
    return f"{requests} requests\n{''.join(marks)}\n" + "\n".join(diagnostics) + "\n"


def _temp_dir_pattern():
    custom = []
    for candidate in dict.fromkeys((tempfile.gettempdir(), os.path.realpath(tempfile.gettempdir()))):
        normalized = candidate.rstrip("/")
        if normalized and normalized != "/tmp" and not re.fullmatch(
                r"(?:/private)?/var/folders/[^/]+/[^/]+/T", normalized):
            custom.append(re.escape(normalized))
    roots = [*sorted(custom, key=len, reverse=True),
             r"(?:/private)?/var/folders/[^\s/'\"`(),:;]+/[^\s/'\"`(),:;]+/T",
             r"/tmp"]
    return re.compile(rf"(?<![a-zA-Z0-9_./>-])(?:{'|'.join(roots)})/tmp[a-z0-9_]{{8}}(?![a-zA-Z0-9_.-])")


def _temp_dirs(text):
    """Replace Python TemporaryDirectory roots with per-report placeholders while
    keeping relative subpaths and distinct temp directory identities intact."""
    seen = {}

    def alias(match):
        key = match[0]
        if key not in seen:
            seen[key] = f"<tmp{len(seen) + 1}>"
        return seen[key]

    return _temp_dir_pattern().sub(alias, text)


def _python_failure(section):
    first = re.search(r"^(?:FAIL|ERROR): .+", section, re.M)
    if not first or not re.match(r"--- tests/[\w.]+(?:#\d+of\d+)? \(exit 1\) ---\n", section):
        return ""
    progress, details = section[:first.start()], section[first.start():]
    summary = re.search(r"^Ran \d+ tests? in \d+(?:\.\d+)?s\n\nFAILED \((\w+=\d+(?:, \w+=\d+)*)\)$", details, re.M)
    if not summary or len(re.findall(r"^FAILED \(", details, re.M)) != 1:
        return ""
    counts = dict(field.split("=") for field in summary[1].split(", "))
    if len(counts) != len(summary[1].split(", ")) or counts.keys() - {"failures", "errors", "skipped"}:
        return ""
    for label, key in (("FAIL", "failures"), ("ERROR", "errors")):
        count = len(re.findall(rf"^{label}: .+", details, re.M))
        if count != int(counts.get(key, 0)):
            return ""
    if re.search(r"^(?:FAIL|ERROR): ", details[summary.end():], re.M):
        return ""
    details = re.sub(r"^(AssertionError: .*? not found in ['\"]Orc: install failed \(exit \d+\)\. Read "
                     r"/tmp/orc-install-)[\w-]+(?= or rerun with --verbose\.)", r"\1<log>", details, flags=re.M)
    details = re.sub(r"""^(?P<prefix>AssertionError: timed out waiting for b(['"])(?:\\.|[^\\\n])*?\2 in )"""
                     r"""(?P<actual>b['"].+)$""", _terminal_output, details, flags=re.M)
    normalized = _request_progress(progress) + re.sub(
        r"^(Ran \d+ tests? in )[\d.]+s(?=\n\nFAILED \()", r"\1<time>", details, flags=re.M)
    return _temp_dirs(normalized)


def _failure(output, root):
    if not failed_files(output) or "AssertionError" not in output or "\ufffd" in output:
        return ""
    footer = re.search(r"^FAIL (python|javascript) \(\d+(?:\.\d+)?s, exit 1\)\n?\Z", output, re.M)
    if not footer:
        return ""
    # The line that names the run's own log is never the same twice.
    report = re.sub(r"^Full output: .*\n", "", output[:footer.start()], flags=re.M).replace(str(root), "<checkout>")
    if footer[1] == "python":
        sections = re.split(r"(?=^--- tests/)", report, flags=re.M)[1:]
        failures = [_python_failure(section) for section in sections]
        if all(failures) and any(re.search(r"^AssertionError: .+", f, re.M) for f in failures):
            return "".join(failures)
        return ""
    start = re.search(r"^==> javascript$", report, re.M)
    if not start:
        return ""
    failure = re.sub(r"^([✖✔] .+ \()[\d.]+ms\)$", r"\1<time>)", report[start.start():], flags=re.M)
    return re.sub(r"^ℹ duration_ms [\d.]+$", "ℹ duration_ms <time>", failure, flags=re.M)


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


def inherited(run_dir, ids=None, standing=None):
    """The fails-on-main rows whose log names the test files that failed:
    {check id: (row, files)}. Leaves out a row a fix run was started for,
    unless `standing(run id)` says that run no longer stands."""
    import run_checks

    pending = {}
    for item in run_checks.checks(run_dir):
        key = item["id"]
        noted = [run_id for run_id in run_checks.fix_runs(item) if standing is None or standing(run_id)]
        if (item["status"] != "fail" or item.get("onMain") is not True or noted
                or (ids is not None and key not in ids) or item.get("artifact") != run_checks.check_log_path(key)):
            continue
        path = Path(run_dir) / item["artifact"]
        try:
            if path.is_symlink() or path.parent.is_symlink() or not path.is_file() or path.stat().st_size > 256 * 1024:
                continue
            text = path.read_text(errors="replace")
            files = failed_files(text) or waived_files(text)
        except OSError:
            continue
        if files:
            pending[key] = (item, files)
    return pending


def main_head(repo):
    """Local main's commit, or None when there is none."""
    try:
        return _checked(repo, "git", "rev-parse", "--verify", "refs/heads/main")
    except (OSError, ValueError):
        return None


def start_main_core(repo):
    """Start at most one core check per source checkout. Never queue old heads."""
    repo = Path(repo)
    if not (repo / ".git/orc-lint").is_dir() or not (repo / "node_modules").is_dir():
        return None
    folder = repo / ".git/orc"
    folder.mkdir(exist_ok=True)
    with (folder / "main-core.lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return None
        head = main_head(repo)
        if not head:
            return None
        with contextlib.suppress(FileNotFoundError):
            with (folder / "main-core.log").open() as log:
                if log.readline().strip() in (f"PASS {head}", f"FAIL {head}", f"TIMEOUT {head}"):
                    return None
        # An update can restart the viewer mid-check. The worker keeps the
        # lock, its private clone and the log until this exact commit finishes.
        return subprocess.Popen([sys.executable, "-B", str(Path(__file__).resolve()), "--main-core", head],
                                cwd=repo, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                                # Never import from the viewer's checkout or depend on its working directory.
                                env={key: value for key, value in os.environ.items() if key != "PYTHONPATH"},
                                start_new_session=True, pass_fds=(lock.fileno(),))


def check_main_core(repo, head, limit=MAIN_CORE_SECONDS):
    """Run the core tests on `head` and save the verdict and what they printed.
    A check stopped at its limit is a TIMEOUT: it cannot say main is broken."""
    try:
        with snapshot(repo, head) as main:
            # snapshot also accepts an uncommitted index. Here we have a real
            # commit, so make HEAD match even if the source is on another branch.
            _checked(main, "git", "update-ref", "--no-deref", "HEAD", head)
            code, output = _run(main, "bin/test", timeout=limit, ORC_TEST_BACKGROUND="1", ORC_TEST_JOBS="2")
        verdict = "FAIL" if code else "PASS"
    except TimedOut as error:
        verdict, output = "TIMEOUT", f"{error}, so this does not say main is broken.\n{error.output}"
    except (OSError, ValueError) as error:
        verdict, output = "FAIL", str(error)
    log = Path(repo) / ".git/orc/main-core.log"
    pending = log.with_suffix(".tmp")
    pending.write_text(f"{verdict} {head}\n{output}")
    pending.replace(log)
    if verdict == "PASS":
        return 0
    print(f"Core tests {'failed' if verdict == 'FAIL' else 'did not finish'} on main at {head[:12]}. See {log.resolve()}",
          file=sys.stderr)
    return 1


def recheck(repo, files, timeout=45):
    """Run `files` on local main: (main's commit, the files still failing,
    the files that ran), or None when the result is uncertain: not Orc's
    checkout, none of them on main, main moved while they ran, or a failure
    no complete log names. A file main does not have is left out, so one
    renamed test cannot cost the others their result."""
    head = main_head(repo) if files and is_source(repo) else None
    if head is None:
        return None
    try:
        with snapshot(repo, head) as main:
            ran = {path for path in files if TEST_PATH.fullmatch(path) and (main / path).is_file()}
            if not ran:
                return None
            code, output = _tests(main, sorted(ran), timeout=timeout)
    except (OSError, ValueError):
        return None
    if head != main_head(repo):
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


if __name__ == "__main__" and sys.argv[1:2] == ["--main-core"]:
    os.nice(15)
    sys.exit(check_main_core(Path.cwd(), sys.argv[2]))
