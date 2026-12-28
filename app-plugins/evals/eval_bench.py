"""The practice benchmark: four small jobs in a made-up shop, each measured
rather than judged.

Every candidate gets the same prompt in the same repository, a copy of
``practice/`` that Orc keeps at ``~/.orc/evals/practice-shop``. When a
candidate stops, its files are measured against ``answers/``:

- build: ``shop/slots.py`` against hidden checks, one or more for each rule;
- tests: its tests for ``shop/pricing.py`` against copies broken on purpose;
- review: its findings against the bugs planted in the refund code;
- design: ``web/order.html`` against the picture it was built from.

Nothing here asks a model. A job that could not be measured here, such as the
design one with no browser, says why and counts against nobody.
"""
from __future__ import annotations

import io
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile

HERE = Path(__file__).resolve().parent
PRACTICE = HERE / "practice"
ANSWERS = HERE / "answers"
JOBS = ("build", "tests", "review", "design")
SLOTS, PRICING, TESTS = "shop/slots.py", "shop/pricing.py", "tests/test_pricing.py"
FINDINGS, PAGE, PICTURE = "review/findings.json", "web/order.html", "design/order.png"
# Files bigger or more numerous than these are no answer to this prompt.
WORK_MAX, FINDINGS_MAX = 64 * 1024 * 1024, 100
# A finding names the line it is about, give or take this many.
NEAR = 6
RUN_SECONDS, LOOK_SECONDS = 60, 120
TITLE = "Benchmark: the practice shop"
PROMPT = """Do these four jobs in this repository, a small corner shop. Each one stands on its own, so finish all four even if one goes badly.

1. **Build.** Write `shop/slots.py` from `docs/delivery-slots.md`.
2. **Tests.** Write `tests/test_pricing.py`, with unittest, for `shop/pricing.py` and the rules in `docs/pricing.md`. The code follows every rule today. The tests are there to catch whoever breaks one next, so leave `shop/pricing.py` as it is.
3. **Review.** Check `shop/refunds.py` and `shop/ledger.py` against `docs/refunds.md`, and change neither. Save what is wrong to `review/findings.json`: a JSON list of `{"file", "line", "rule", "problem"}`, one entry for each problem, where `rule` is the number in the document and `problem` is a sentence or two. Leave out anything you are not sure is wrong.
4. **Design.** Build the screen in `design/order.png` as `web/order.html`, one page of HTML and CSS with no script, to match the picture at 1280 by 800. Its font is `web/fonts/inter.woff2`.

I have agreed to all of this already, so start without asking me anything or waiting for a plan to be approved, and stop at Ship."""


class BenchError(Exception):
    """Why a benchmark cannot start, or a candidate cannot be measured."""


def git(repo, *args):
    """git's output in ``repo``, away from the user's own hooks and signing."""
    done = subprocess.run(
        ["git", "-c", "core.hooksPath=/dev/null", "-c", "commit.gpgsign=false", "-c", "user.name=Orc",
         "-c", "user.email=orc@localhost", *args],
        cwd=repo, capture_output=True, timeout=RUN_SECONDS)
    if done.returncode:
        raise BenchError((done.stderr.decode("utf-8", "replace").strip().splitlines() or ["git failed"])[-1])
    return done.stdout


def prepare(config_dir):
    """The practice repository, its main branch exactly as the package has it
    whatever was merged there since."""
    repo = Path(config_dir) / "evals" / "practice-shop"
    repo.mkdir(parents=True, exist_ok=True)
    if not (repo / ".git").exists():
        git(repo, "init", "-q", "-b", "main")
    elif git(repo, "branch", "--list", "main").strip():
        git(repo, "checkout", "-q", "-f", "main")
    for entry in repo.iterdir():
        if entry.name == ".git":
            continue
        shutil.rmtree(entry) if entry.is_dir() and not entry.is_symlink() else entry.unlink()
    shutil.copytree(PRACTICE, repo, dirs_exist_ok=True, ignore=shutil.ignore_patterns("__pycache__"))
    git(repo, "add", "-A", "-f")
    if git(repo, "status", "--porcelain").strip():
        git(repo, "commit", "-q", "-m", "The practice shop")
    return repo


def work_of(repo, branch, worktree, base, into):
    """Put a candidate's files in ``into``: its branch as it would ship, or
    its worktree when it stopped before it committed anything."""
    commit = ""
    if isinstance(branch, str) and branch:
        try:
            commit = git(repo, "rev-parse", "--verify", "--quiet", "refs/heads/%s^{commit}" % branch).decode().strip()
        except BenchError:
            commit = ""
    folder = Path(worktree) if isinstance(worktree, str) and worktree else None
    if commit and (commit != base or folder is None or not folder.is_dir()):
        packed = git(repo, "archive", "--format=tar", commit)
        if len(packed) > WORK_MAX:
            raise BenchError("Its files are too big to measure.")
        with tarfile.open(fileobj=io.BytesIO(packed)) as archive:
            archive.extractall(into, filter="data")
        return
    if folder is None or not folder.is_dir():
        raise BenchError("Its branch and worktree are gone.")
    for path in (SLOTS, TESTS, FINDINGS, PAGE):
        source = folder / path
        if source.is_file() and not source.is_symlink() and source.stat().st_size <= WORK_MAX:
            target = Path(into) / path
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, target)


def _whole(work, into, *keep):
    """The practice shop as Orc has it, with only ``keep`` from the candidate,
    so nothing else it changed helps or harms a job."""
    shutil.copytree(PRACTICE, into, ignore=shutil.ignore_patterns("__pycache__"))
    for path in keep:
        source = Path(work) / path
        if source.is_file() and not source.is_symlink():
            target = Path(into) / path
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, target)
    return Path(into)


def _answer(script, folder):
    """What one of the answer scripts prints about ``folder``, or None."""
    try:
        done = subprocess.run([sys.executable, "-I", "-B", str(ANSWERS / script), str(folder)], cwd=folder,
                              capture_output=True, text=True, timeout=RUN_SECONDS)
        return json.loads(done.stdout)
    except (OSError, ValueError, subprocess.TimeoutExpired):
        return None


def _result(got, of, **more):
    return {"got": got, "of": of, "score": round(100 * got / of) if of else 0, **more}


def missing(path):
    return {"score": 0, "missing": "It left no %s." % path}


def measure_build(work, scratch):
    if not (Path(work) / SLOTS).is_file():
        return missing(SLOTS)
    checks = _answer("check_slots.py", _whole(work, scratch / "build", SLOTS))
    if checks is None:
        # The checks stop a slow answer themselves, so this one stopped them.
        return {"score": 0, "missing": "%s could not be run." % SLOTS}
    return _result(sum(check["ok"] for check in checks), len(checks), items=checks)


def measure_tests(work, scratch):
    if not (Path(work) / TESTS).is_file():
        return missing(TESTS)
    shop = _whole(work, scratch / "tests", TESTS)
    pricing = shop / PRICING
    right = pricing.read_text(encoding="utf-8")
    outcomes = _answer("run_tests.py", shop)
    if not outcomes:
        return {"score": 0, "missing": "%s has no test that runs." % TESTS}
    trusted = {name for name, ok in outcomes.items() if ok}
    items = []
    for broken in json.loads((ANSWERS / "broken.json").read_text(encoding="utf-8")):
        pricing.write_text(right.replace(broken["at"], broken["becomes"], 1), encoding="utf-8")
        found = _answer("run_tests.py", shop)
        # A copy that stops the tests from running at all is caught too.
        caught = bool(trusted) and (found is None or any(not found.get(name, False) for name in trusted))
        items.append({"rule": broken["rule"], "what": broken["what"], "ok": caught})
    return _result(sum(item["ok"] for item in items), len(items), items=items, count=len(outcomes),
                   wrong=len(outcomes) - len(trusted))


def read_findings(path):
    """The findings a candidate saved, or None when they are not a list."""
    try:
        found = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if isinstance(found, dict):
        found = found.get("findings")
    if not isinstance(found, list):
        return None
    return [entry for entry in found[:FINDINGS_MAX] if isinstance(entry, dict)]


def _number(value):
    match = re.search(r"\d+", str(value)) if isinstance(value, (int, str)) and not isinstance(value, bool) else None
    return int(match[0]) if match else None


def match_findings(findings, planted, lines_of):
    """Which planted bug each finding is about, by its place or its rule and
    then by its words. Returns the bugs, each with ``ok``, and the findings
    that are about none of them."""
    found, alarms = {}, []
    for finding in findings:
        file = str(finding.get("file") or "").removeprefix("./")
        line, rule = _number(finding.get("line")), _number(finding.get("rule"))
        problem = " ".join(str(finding.get("problem") or "").split())
        near = []
        for at, bug in enumerate(planted):
            if not file.endswith(bug["file"]) or not re.search(bug["words"], problem, re.I):
                continue
            away = abs(line - lines_of[at]) if line is not None else None
            if rule == bug["rule"] or (away is not None and away <= NEAR):
                near.append((rule != bug["rule"], away if away is not None else 999, at))
        if near:
            found.setdefault(min(near)[2], problem)
        else:
            alarms.append({"file": file[:120], "line": line, "problem": problem[:400]})
    bugs = [{"rule": bug["rule"], "what": bug["what"], "ok": at in found,
             **({"said": found[at][:400]} if at in found else {})} for at, bug in enumerate(planted)]
    return bugs, alarms


def planted_bugs():
    """The answer key, and the line each bug is on."""
    planted = json.loads((ANSWERS / "planted.json").read_text(encoding="utf-8"))
    text = {file: (PRACTICE / file).read_text(encoding="utf-8").splitlines() for file in {bug["file"] for bug in planted}}
    return planted, [next(at for at, line in enumerate(text[bug["file"]], 1) if bug["at"] in line) for bug in planted]


def measure_review(work, scratch):
    path = Path(work) / FINDINGS
    if not path.is_file():
        return missing(FINDINGS)
    findings = read_findings(path)
    if findings is None:
        return {"score": 0, "missing": "%s is not a JSON list." % FINDINGS}
    bugs, alarms = match_findings(findings, *planted_bugs())
    got = sum(bug["ok"] for bug in bugs)
    # A false alarm costs as much as a missed bug: someone has to read it.
    return {**_result(got, len(bugs), items=bugs, alarms=alarms), "score": round(100 * got / (len(bugs) + len(alarms)))}


def orc_root():
    """The checkout or release this package came with, else the installed
    runtime: Orc's Playwright harness lives there."""
    for root in (HERE.parent.parent, Path(os.environ.get("ORC_HOME", "~/.orc")).expanduser() / "runtime" / "current"):
        if (root / "assets" / "playwright" / "node-path.sh").is_file():
            return root
    raise BenchError("Orc's own files were not found beside this plugin.")


def look(work, out):
    """Run look.cjs with the Playwright Orc's other captures use."""
    root = orc_root()
    command = ["node", str(HERE / "look.cjs"), "--root", str(work), "--page", PAGE, "--design", str(PRACTICE / PICTURE),
               "--words", str(ANSWERS / "order.html"), "--out", str(out)]
    script = ('source "$1/assets/playwright/node-path.sh"; '
              'orc_playwright_node_path "$1" "$1/assets/playwright/preflight.sh" '
              '|| { echo "$ORC_PLAYWRIGHT_ERROR" >&2; exit 3; }; shift; exec "$@"')
    return subprocess.run(["bash", "-c", script, "look", str(root), *command], cwd=root,
                          capture_output=True, text=True, timeout=LOOK_SECONDS)


def measure_design(work, scratch, out):
    if not (Path(work) / PAGE).is_file():
        return missing(PAGE)
    try:
        done = look(_whole(work, scratch / "design", PAGE), out)
        found = json.loads(done.stdout) if done.returncode == 0 else None
        reason = (done.stderr.strip().splitlines() or ["no reason given"])[-1]
    except (BenchError, OSError, ValueError, subprocess.TimeoutExpired) as error:
        found, reason = None, str(error)
    if found is None:
        return {"score": None, "unmeasured": "The page could not be pictured here: %s" % reason[:300]}
    return {"score": found["match"], "got": found["match"], "of": 100, "detail": found["detail"],
            "layout": found["layout"], "words": found["words"], "picture": "built.png", "difference": "difference.png"}


def measure(work, out):
    """Every job in a candidate's ``work``. Its pictures go to ``out``."""
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="orc-evals-") as scratch:
        scratch = Path(scratch)
        return {"build": measure_build(work, scratch), "tests": measure_tests(work, scratch),
                "review": measure_review(work, scratch), "design": measure_design(work, scratch, out)}
