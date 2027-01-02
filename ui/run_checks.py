"""The checks a run's agent ran on its own work, as the agent reports them.

The agent records each one with ``bin/orc-check``: targeted tests, a type
check, a flow it drove in the running app, an edge case, a check it skipped
and why. They are kept in the run's ``checks.json``. The Pull request panel
lists them under Checks at every stage, while Chat shows a
failed-checks card above the chat box only once the run reaches Ship (and after
delivery), never during Build, Verify, or a Ship hold.

The list is the agent's own report. Orc's source checkout has separate
pre-merge tests. It also rechecks inherited failures with an identifiable
test log on main about once a minute, and Fix it on one of them hands every
test still red there to one shared fix run (``main_fix``). Other projects only rerun at Ship review's
re-verify (``orc-delivery-authority reverify``): when the branch moves after
Ship review was published, the session reruns each command check that
ran at an older commit or failed (``rerunnable``). A check the agent ran
through ``orc-check run`` also keeps its command, exit code and, when it ran
in one of the run's checkouts, that checkout's commit (``proof``); Ship's
template fills its build proof from the ones that passed at the current commit
(``proven_commands``). A hand-reported pass carries none of that. A failed check the agent found failing on main too carries
``onMain``, so Orc can say the run did not break it. A failed check Fix it in
a new run started a run for carries that run under ``fixRuns``, so Chat can
show it being fixed until that run merges. When an ``onMain`` failure has no
standing fix run of its own, ``match_related_fix_run`` checks other fix builds
in the same repository so Orc can flag one that already looks like it is fixing
the same failure. A plugin can name checks a repository's pushes need
(``projectChecks``); ``orc-check project`` runs them, their rows carry ``when``,
and ``project_gaps`` lists what is still open before a push. Chat and the panel
show the parts of one split test suite, and the WebKit captures, as one row each (``view``), and a run holds at most
``CHECKS_MAX`` of those rows. A run that reported none shows the commands and flows it
recorded at Ship instead (``ship_proof``). The panel adds the automatic review
Orc ran before Ship, and the files that review did not read (``review_rows``).
"""
from __future__ import annotations

import collections
import copy
import hashlib
import json
import math
import os
import posixpath
import re
import shlex
import stat
import subprocess
import threading
import time
from datetime import datetime, timezone
from pathlib import Path

import linear_review
import stat_cache
from keychain_secrets import _locked, _write_json

CHECKS_FILE = "checks.json"
LOCK_FILE = ".checks.lock"
AUTHORITY_FILE = "delivery-authority.json"
LOG_DIR = "checks"
STATUSES = ("running", "pass", "fail", "skip")
ID_RE = re.compile(r"[a-z0-9][a-z0-9-]{0,39}")
LABEL_MAX = 60
DETAIL_MAX = 200
COMMENT_MAX = 1000
COMMAND_MAX = 300
ARTIFACT_MAX = 200
CHECKS_MAX = 20
# Rows sharing a group (the parts of one over-budget test command, or the
# WebKit captures) count and show as one, so the file may hold more items.
ITEMS_MAX = CHECKS_MAX * 3
RUN_COMMAND_MAX = 1000
PROOF_KEYS = ("command", "exitCode", "participantId", "head")
# A test command that stopped over budget before anything ran, and the parts
# it asked for: Chat folds it into those parts' row once one is reported.
SPLIT_KEYS = ("splitParts", "splitCommand")
# How long a finished check took: when it started, and its length in seconds.
TIMING_KEYS = ("startedAt", "seconds")
TIMED_STATUSES = ("pass", "fail")
# When a plugin's project check has to have run:
# at the very commit being pushed, or once at any commit the branch has held.
EVERY_PUSH, FIRST_PUSH = "every-push", "first-push"
# A start left running longer than this was abandoned, not timed.
STALE_START_SECONDS = 6 * 3600
# A report whose command's time says nothing about the check, such as a
# pass bin/test reused, records none.
UNTIMED = "untimed"
_STAMP_RE = re.compile(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z")
SPLIT_PARTS_MAX = 99
_SHA_RE = re.compile(r"[0-9a-f]{40}")
PICTURES_MAX = 50
FIX_RUNS_MAX = 3
PICTURE_RE = re.compile(r"\.(?:png|jpe?g|gif|webp|avif|svg)$", re.I)

_RUN_ID_RE = re.compile(r"\b[a-z0-9][a-z0-9-]*-\d{8}-\d{4}(?:-\d+)?\b", re.I)
_FIX_BRANCH_RE = re.compile(r"^(?:fix|bugfix|hotfix)/", re.I)
_FIX_INTENT_RE = re.compile(
    r"\b(?:fix(?:es|ed|ing)?|repair(?:s|ed|ing)?|unbreak(?:s|ing)?|broken|"
    r"fail(?:s|ed|ing|ure|ures)?|flak(?:y|e|es)|regression|restore(?:s|d|ing)?|"
    r"not defined|undefined|crash(?:es|ed|ing)?)\b",
    re.I,
)
_CAMEL_RE = re.compile(r"\b(?:[a-z][a-z0-9]*[A-Z][A-Za-z0-9]*|[A-Z][a-z]+[A-Z][A-Za-z0-9]*)\b")
_SNAKE_RE = re.compile(r"\b[A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)+\b")
_KEBAB_OR_FILE_RE = re.compile(
    r"(?<![A-Za-z0-9_])(?:[A-Za-z0-9_.-]+/)*[A-Za-z0-9_*]+(?:-[A-Za-z0-9_*]+)+(?:\.[A-Za-z0-9*]+)*"
    r"|(?<![A-Za-z0-9_/.-])[A-Za-z0-9_][A-Za-z0-9_.*-]*\.(?:spec\.[jt]s|test\.[jt]s|py|js|mjs|cjs|ts|tsx|jsx|rb|go|rs|swift)\b"
)
_EXT_RE = re.compile(
    r"(?:\.(?:spec|test))?\.(?:py|js|mjs|cjs|ts|tsx|jsx|rb|go|rs|swift|json|html|css|md|mdx|sh|txt)$",
    re.I,
)
_WORD_SPLIT_RE = re.compile(r"(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])|[^A-Za-z0-9]+")

_GENERIC_STRONG = frozenset({
    "changed-file", "pre-existing", "on-main", "base-commit", "build-base",
    "self-verification", "type-check", "unit-test", "unit-tests", "e2e-test",
    "e2e-tests", "bin-test", "orc-check", "orc-shot", "run-checks", "test-suite",
    "main-branch", "new-run", "fix-it", "no-emit", "dry-run", "follow-up",
    "right-click", "left-click", "read-only", "in-place", "non-empty",
    "one-line", "end-to-end", "cross-site", "up-to-date", "built-in", "no-op",
    "index", "main", "app", "utils", "config", "package", "readme", "meta",
    "checks", "check", "tests", "test", "spec", "specs", "changed", "targeted",
    "selected", "javascript", "python", "typescript",
})

_MATCH_STOPWORDS = frozenset({
    "about", "above", "after", "again", "against", "already", "also", "another",
    "apart", "around", "base", "because", "been", "before", "being", "below",
    "between", "both", "branch", "broken", "build", "builds", "case", "cases",
    "change", "changed", "changes", "check", "checks", "clean", "code", "command",
    "commands", "commit", "commits", "could", "crash", "crashes", "crashing",
    "current", "data", "default", "defined", "detail", "diff", "does", "done",
    "dont", "down", "during", "each", "edge", "edges", "empty", "error", "errors",
    "every", "existing", "fail", "failed", "failing", "fails", "failure",
    "failures", "false", "feat", "file", "files", "find", "first", "five", "fix",
    "fixed", "fixes", "fixing", "flake", "flakes", "flaky", "flow", "flows",
    "follow", "four", "from", "full", "green", "have", "head", "here", "identically",
    "into", "item", "items", "javascript", "just", "keep", "known", "label",
    "last", "later", "layer", "left", "like", "line", "lines", "list", "live",
    "local", "main", "make", "many", "merge", "merged", "merging", "message",
    "more", "most", "must", "name", "named", "names", "need", "needs", "never",
    "next", "nine", "none", "note", "nothing", "null", "once", "only", "open",
    "other", "over", "page", "part", "pass", "passed", "passes", "passing",
    "path", "paths", "plan", "project", "prompt", "pull", "push", "python",
    "ready", "real", "record", "recorded", "regression", "repair", "report",
    "reported", "repo", "rest", "restore", "result", "right", "rows", "rule",
    "rules", "running", "runs", "same", "save", "saved", "screen", "second",
    "selected", "self", "send", "seven", "ship", "should", "show", "shows",
    "side", "single", "skip", "skipped", "some", "source", "spec", "specs",
    "start", "started", "state", "status", "stay", "step", "steps", "still",
    "stop", "stopped", "suite", "targeted", "test", "testing", "tests", "text",
    "than", "that", "their", "them", "then", "there", "these", "they", "thing",
    "this", "those", "three", "through", "time", "title", "true", "turn", "turns",
    "type", "typescript", "unbreak", "undefined", "under", "unit", "until",
    "update", "updated", "used", "user", "using", "valid", "value", "verify",
    "verification", "view", "wait", "waits", "waiting", "want", "were", "what",
    "when", "where", "which", "while", "with", "without", "work", "working",
    "works", "worktree", "would", "zero",
})


class CheckError(ValueError):
    pass


def _now():
    # Two otherwise identical reports in a second are distinct review targets.
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")


def stamp_seconds(stamp):
    """Seconds since the epoch for an ISO UTC stamp such as updatedAt, or None."""
    if not isinstance(stamp, str) or not _STAMP_RE.fullmatch(stamp):
        return None
    try:
        return datetime.fromisoformat(stamp[:-1] + "+00:00").timestamp()
    except ValueError:
        return None


def _timing(timing):
    """A check's start and length as `orc-check run` measured them."""
    if timing is None:
        return {}
    if timing == UNTIMED:
        return UNTIMED
    if not isinstance(timing, dict):
        raise CheckError("A check's timing is its startedAt and seconds.")
    started, seconds = timing.get("startedAt"), timing.get("seconds")
    if stamp_seconds(started) is None:
        raise CheckError("startedAt must be an ISO UTC time such as 2026-12-18T14:21:00Z.")
    if (isinstance(seconds, bool) or not isinstance(seconds, (int, float))
            or not math.isfinite(seconds) or seconds < 0):
        raise CheckError("seconds must be a non-negative number.")
    return {"startedAt": started, "seconds": round(float(seconds), 1)}


def _line(value, label, limit):
    if not isinstance(value, str):
        raise CheckError("%s must be text." % label)
    value = " ".join(value.split())
    if len(value) > limit:
        raise CheckError("Keep the %s under %d characters." % (label.lower(), limit))
    return value


def clip_detail(value, limit=DETAIL_MAX):
    if not isinstance(value, str):
        raise CheckError("Detail must be text.")
    value = " ".join(value.split())
    if len(value) <= limit:
        return value
    return value[:limit - 1].rstrip() + "…"


def _safe_artifact(path):
    """A path inside the run folder, or None. It is checked again on every
    read, because the file is the agent's to write."""
    if not isinstance(path, str) or not path or len(path) > ARTIFACT_MAX:
        return None
    if path.startswith(("/", "~")) or "\\" in path or "\0" in path:
        return None
    parts = path.split("/")
    if any(part in ("", ".", "..") or part.startswith(".") for part in parts):
        return None
    return path


def read_object(run_dir, name="meta.json"):
    try:
        with open(os.path.join(run_dir, name)) as handle:
            data = json.load(handle)
        if isinstance(data, dict):
            return data
    except (OSError, ValueError):
        pass
    return {}


def _load(run_dir):
    """The saved checks, in the order they were first reported. A file Orc
    cannot read as checks lists none: the card is a convenience, and Chat
    must not fail over it."""
    return _parse_checks(read_object(run_dir, CHECKS_FILE))


def _parse_checks(data):
    items = data.get("items") if isinstance(data, dict) else None
    found, seen = [], set()
    for item in items if isinstance(items, list) else []:
        if (isinstance(item, dict) and isinstance(item.get("id"), str)
                and ID_RE.fullmatch(item["id"]) and isinstance(item.get("label"), str)
                and item["label"].strip() and item.get("status") in STATUSES
                and item["id"] not in seen):
            seen.add(item["id"])
            found.append(item)
    result = {"items": _bounded(found)}
    if isinstance(data, dict) and isinstance(data.get("linear"), dict):
        result["linear"] = data["linear"]
    return result


_PART_RE = re.compile(r"\s--part(?:=|\s+)(\d+)/(\d+)(?=\s|$)")
_PART_LABEL_RE = re.compile(r"^(.*?)\s*(?:\(|,|·|-|–)?\s*(?:part\s*)?(\d+)\s*(?:of|/)\s*(\d+)\)?\s*$", re.I)


def _group(item):
    """What a row shows as: the parts of one split test command ("Browser
    specs 2/5", or `bin/test --part I/N`) are one row, and so are the WebKit
    captures, the way edge cases already share one. Every other check is its
    own row."""
    label = _PART_LABEL_RE.match(item.get("label") or "")
    if label and label.group(1).strip():
        return "part:%s/%s" % (" ".join(label.group(1).split()).lower(), label.group(3))
    command = item.get("command")
    if isinstance(command, str):
        match = _PART_RE.search(" " + command)
        if match:
            return "part:" + " ".join(_PART_RE.sub(" ", " " + command).split())
    if item["id"] == "webkit" or item["id"].startswith("webkit-"):
        return "webkit"
    return item["id"]


def _bounded(items):
    """The items that fit: at most CHECKS_MAX rows once grouped. A plugin's
    project checks always fit, since a gate waits on them."""
    kept, groups, own = [], set(), 0
    for item in items:
        if item.get("when"):
            kept.append(item)
            continue
        own += 1
        if own > ITEMS_MAX:
            continue
        key = _group(item)
        if key not in groups and len(groups) >= CHECKS_MAX:
            continue
        groups.add(key)
        kept.append(item)
    return kept


def _items(run_dir):
    return _load(run_dir)["items"]


def _save(run_dir, data):
    if "linear" in data:
        data["linear"] = linear_review.settle(data["linear"], data["items"])
    _write_json(os.path.join(run_dir, CHECKS_FILE), data)


def _current_review(run_dir, data):
    review = linear_review.settle(data.get("linear"), data["items"])
    if not review or review.get("status") == "skip":
        return review
    meta = read_object(run_dir)
    if meta.get("phase") == "done":
        proof = read_object(run_dir, AUTHORITY_FILE)
        if any(isinstance(entry, dict) and entry.get("head") == review["head"]
               for entry in _list(proof.get("buildProof"))):
            return review
        return linear_review.finish(review, linear_review.CHANGED)
    repo = meta.get("repoPath")
    if (not isinstance(repo, str) or not repo or review.get("base") != meta.get("buildBaseCommit")
            or repo_clean_head(repo, include_untracked=False, timeout=1) != review["head"]):
        return linear_review.finish(review, linear_review.CHANGED)
    return review


def linear_check(run_dir, *, report=None, skip=None):
    """The agent owns its MCP session. Never run an MCP command or wait for a
    model here. Recheck the window under the lock after validating evidence."""
    if not linear_review.enabled(run_dir=run_dir):
        return {"status": "skip", "detail": linear_review.OFF}
    data = _load(run_dir)
    review = _current_review(run_dir, data)
    if not review:
        return {"status": "skip", "detail": "No active Build check"}
    # A fast command can finish before the agent reports missing access.
    if review.get("status") and not (skip == "unavailable" and review.get("detail") == linear_review.FINISHED):
        return {"status": review["status"], "detail": review.get("detail")}
    meta = read_object(run_dir)
    if meta.get("phase") != "build":
        return {"status": "skip", "detail": "Build verification ended"}
    if skip:
        result = linear_review.finish(review, linear_review.SKIPS[skip])
    else:
        context = linear_review.context(review, meta)
        if report is None:
            return context
        if not isinstance(report, dict) or report.get("head") != review["head"]:
            return {"status": "skip", "detail": "Report belongs to another commit"}
        rows = report.get("findings")
        if not isinstance(rows, list):
            raise CheckError("Linear needs a findings list.")
        paths = _git(meta["repoPath"], "diff", "--no-ext-diff", "--name-only", "-z",
                     review["base"], review["head"], "--", timeout=1)
        if paths is None:
            result = linear_review.finish(review, "Could not read the Build diff")
        else:
            findings = linear_review.comparisons(rows, context["excludeOverlap"], set(paths.split("\0")))
            result = linear_review.finish(review, findings=findings)
    with _locked(run_dir, LOCK_FILE):
        data = _load(run_dir)
        current = linear_review.settle(data.get("linear"), data["items"])
        if current != review:
            return {"status": "skip", "detail": "Linear review closed or superseded"}
        data["linear"] = result
        _save(run_dir, data)
    return {"status": result["status"], "detail": result["detail"]}


def checks(run_dir):
    return _items(run_dir)


def failed_parts(run_dir, ids):
    items = _items(run_dir)
    groups = {_group(item) for item in items if item["id"] in ids}
    return [item for item in items if item["status"] == "fail" and _group(item) in groups]


def decision(item):
    choice = item.get("decision")
    if (item["status"] == "fail" and isinstance(choice, dict) and choice.get("action") in ("ignore", "force-pass")
            and isinstance(choice.get("comment"), str) and len(choice["comment"]) <= COMMENT_MAX
            and (not item.get("when") or choice["comment"].strip())):
        return {"action": choice["action"], "comment": choice["comment"]}
    return None


def _review_token(failures):
    # Include all the failed parts, not just the one whose id labels the row.
    return hashlib.sha256(json.dumps(failures, sort_keys=True).encode()).hexdigest()


def decide(run_dir, check_id, token, action, comment):
    """Apply the reader's choice to exactly the failures they saw. Keep the
    recorded result, proof, timing and log intact, even on a manual pass."""
    if (not isinstance(check_id, str) or not ID_RE.fullmatch(check_id) or not isinstance(token, str)
            or not re.fullmatch(r"[a-f0-9]{64}", token) or action not in ("ignore", "force-pass", "undo")):
        raise CheckError("Choose a failed check and an action.")
    if not isinstance(comment, str) or len(comment) > COMMENT_MAX:
        raise CheckError(f"Use at most {COMMENT_MAX} characters for the comment.")
    with _locked(run_dir, LOCK_FILE):
        data = _load(run_dir)
        failed = [item for item in data["items"] if item["status"] == "fail"]
        group = next((_group(item) for item in failed if item["id"] == check_id), None)
        parts = [item for item in failed if _group(item) == group]
        if not parts or _review_token(parts) != token or (action == "undo") != all(decision(item) for item in parts):
            return False
        if action != "undo" and not comment.strip() and any(item.get("when") for item in parts):
            raise CheckError("Add a reason to override this required project check.")
        for item in parts:
            if action == "undo":
                item.pop("decision", None)
            else:
                item["decision"] = {"action": action, "comment": comment.strip()}
        _save(run_dir, data)
        return True


def resolved_on_main(run_dir, reports, head):
    """Keep the log, never count a main recheck as proof for this build."""
    resolved = set()
    with _locked(run_dir, LOCK_FILE):
        data = _load(run_dir)
        for item in data["items"]:
            if item not in reports or item.get("onMain") is not True or item["status"] != "fail":
                continue
            entry = _entry(item["id"], "skip", detail=f"Previously failing tests passed on main {head[:10]}.",
                           artifact=item.get("artifact", ""))
            _apply(data["items"], entry, run_dir)
            item["resolvedOnMain"] = head
            resolved.add(item["id"])
        if resolved:
            _save(run_dir, data)
    return resolved


def _entry(check_id, status, label="", detail="", artifact="", on_main=False, proof=None, split=None,
           timing=None, accepted="", when=None, runner=None):
    """One report, checked before anything is written."""
    if not isinstance(check_id, str) or not ID_RE.fullmatch(check_id):
        raise CheckError("Name the check with a short id of lowercase letters, digits and hyphens, "
                         "such as tests or edge-cases.")
    if status not in STATUSES:
        raise CheckError("A check is running, pass, fail or skip.")
    if on_main and status != "fail":
        raise CheckError("Only a failed check can fail on main too.")
    if accepted and status != "fail":
        raise CheckError("Only a failed check can be accepted.")
    if artifact and _safe_artifact(artifact) is None:
        raise CheckError("Name the file by its path inside the run folder, such as shots/after/sign-in.jpg.")
    if split is not None and status != "skip":
        raise CheckError("Only a skipped check can stand for the parts it split into.")
    if timing is not None and status not in TIMED_STATUSES:
        raise CheckError("Only a passed or failed check has a time.")
    return {"id": check_id, "status": status, "label": _line(label, "Label", LABEL_MAX),
            "detail": clip_detail(detail), "artifact": artifact,
            "onMain": bool(on_main), "proof": _proof(proof), "split": _split(split),
            "timing": _timing(timing), "accepted": clip_detail(accepted), "when": when, "runner": runner}


_SPLIT_LINE_RE = re.compile(r"^\s+(\S.*\s--part\s+1/(\d+))\s*$")


def over_budget(lines):
    """The parts `bin/test` asked for when it stopped OVER BUDGET before
    anything ran, as {parts, command} with the first part's command, or None."""
    lines = list(lines)
    if not (any(line.startswith("OVER BUDGET:") for line in lines)
            and any(line.startswith("Nothing ran.") for line in lines)):
        return None
    for line in lines:
        match = _SPLIT_LINE_RE.match(line)
        if match:
            return {"parts": int(match.group(2)), "command": match.group(1).strip()}
    return None


def too_many_specs(lines):
    """What to say when `bin/test` refused a list of browser specs and printed
    the ones closest to the change instead, or None."""
    lines = list(lines)
    if (any(line.startswith("TOO MANY BROWSER SPECS:") for line in lines)
            and any(line.startswith("Nothing ran.") for line in lines)):
        return "Too many browser specs, nothing ran. Run the shorter lists it printed"
    return None


def over_budget_detail(split):
    return "Over budget, nothing ran. Run its %d parts, starting with `%s`" % (split["parts"], split["command"])


def settle_over_budget(run_dir):
    """Turn the failures older Orc saved for an OVER BUDGET command that ran
    nothing into the skip it now records, so Chat folds them into their
    parts. Returns the ids it changed."""
    changed = []
    with _locked(run_dir, LOCK_FILE):
        data = _load(run_dir)
        for item in data["items"]:
            if item["status"] != "fail" or item.get("artifact") != check_log_path(item["id"]):
                continue
            try:
                with open(os.path.join(run_dir, item["artifact"]), errors="replace") as handle:
                    split = over_budget(handle.read(64 * 1024).splitlines())
            except OSError:
                continue
            if split:
                detail = over_budget_detail(split)
                _apply(data["items"], _entry(item["id"], "skip", detail=detail, split=split), run_dir)
                changed.append(item["id"])
        if changed:
            _save(run_dir, data)
    return changed


def _split(split):
    """The parts an over-budget command asked for: how many, and the first
    part's command, which names the group its parts are reported under."""
    if not isinstance(split, dict):
        return {}
    parts, command = split.get("parts"), split.get("command")
    if (isinstance(parts, int) and not isinstance(parts, bool) and 2 <= parts <= SPLIT_PARTS_MAX
            and isinstance(command, str) and len(command) <= RUN_COMMAND_MAX
            and _PART_RE.search(" " + command)):
        return {"splitParts": parts, "splitCommand": command}
    return {}


def _proof(proof):
    """The command fields `orc-check run` keeps, only those it can stand
    behind: a command and its exit code, and a commit only with the
    participant whose checkout it was."""
    if not isinstance(proof, dict):
        return {}
    kept = {}
    command = proof.get("command")
    if isinstance(command, str) and command.strip() and len(command) <= RUN_COMMAND_MAX:
        kept["command"] = command
    if isinstance(proof.get("exitCode"), int) and not isinstance(proof["exitCode"], bool):
        kept["exitCode"] = proof["exitCode"]
    if (isinstance(proof.get("participantId"), str) and proof["participantId"]
            and isinstance(proof.get("head"), str) and _SHA_RE.fullmatch(proof["head"])):
        kept["participantId"] = proof["participantId"]
        kept["head"] = proof["head"]
    return kept


def check_log_path(check_id):
    return "%s/%s.log" % (LOG_DIR, check_id)


def _apply(items, entry, run_dir=None):
    item = next((known for known in items if known["id"] == entry["id"]), None)
    if entry["accepted"] and (item is None or item["status"] != "fail"):
        raise CheckError("There is no failed result to accept. Run the check first.")
    if item is not None and item["status"] == "fail" and (entry["accepted"] or entry["onMain"]):
        # A mark on the failure already here: it says why that result stands,
        # so what failed, and at which commit, stay with it.
        entry = {**entry, "detail": entry["detail"] or clip_detail(item.get("detail") or ""),
                 "proof": entry["proof"] or _proof(item), "when": entry["when"] or item.get("when")}
    if item is None:
        if not entry["label"]:
            raise CheckError("Give a new check a --label that says what it checks.")
        own = [known for known in items if not known.get("when")]
        groups = {_group(known) for known in own}
        if not entry["when"] and (
                len(own) >= ITEMS_MAX or len(groups) >= CHECKS_MAX
                and _group({"id": entry["id"], "label": entry["label"], **entry["proof"]}) not in groups):
            raise CheckError("A run holds at most %d checks. Group related ones, such as "
                             "\"Edge cases (2)\"." % CHECKS_MAX)
        item = {"id": entry["id"], "label": entry["label"]}
        items.append(item)
    elif entry["label"]:
        item["label"] = entry["label"]
    # Keep a saved failure log linked when the agent re-reports the same failed
    # check (for example with --on-main and a shorter --detail) without naming
    # another artifact.
    artifact = entry["artifact"]
    if not artifact and entry["status"] == "fail":
        existing = item.get("artifact")
        if existing == check_log_path(entry["id"]) and run_dir and os.path.isfile(os.path.join(run_dir, existing)):
            artifact = existing
    now = _now()
    timing = _finished_timing(item, entry, now)
    if entry["status"] in TIMED_STATUSES:
        # How many times the check has failed, which the Evals page reads as
        # tries. A failure reported again or marked is not another try.
        item["fails"] = item.get("fails", 0) + (entry["status"] == "fail" and item.get("status") != "fail")
    item.update(status=entry["status"], detail=entry["detail"], updatedAt=now)
    item.pop("resolvedOnMain", None)
    item.pop("fixRuns", None)
    item.pop("sentTo", None)
    item.pop("decision", None)
    for key, value in (("artifact", artifact), ("onMain", entry["onMain"]), ("accepted", entry["accepted"]),
                       ("when", entry["when"]), ("runner", entry["runner"])):
        if value:
            item[key] = value
        else:
            item.pop(key, None)
    for keys, given in ((PROOF_KEYS, entry["proof"]), (SPLIT_KEYS, entry["split"]), (TIMING_KEYS, timing)):
        for key in keys:
            if key in given:
                item[key] = given[key]
            else:
                item.pop(key, None)
    return item


def _finished_timing(item, entry, now):
    """The time this report records: the one given, else the gap since the
    check was listed as running (up to six hours), else the earlier time when the same result
    is reported again (a failure marked --on-main). A skip has none."""
    if entry["status"] not in TIMED_STATUSES:
        return {}
    if entry["timing"] == UNTIMED:
        return {}
    if entry["timing"]:
        return entry["timing"]
    if item.get("status") == "running":
        started, finished = stamp_seconds(item.get("updatedAt")), stamp_seconds(now)
        if started is not None and finished is not None and 0 <= finished - started <= STALE_START_SECONDS:
            return {"startedAt": item["updatedAt"], "seconds": round(finished - started, 1)}
        return {}
    if item.get("status") == entry["status"]:
        try:
            return _timing({key: item.get(key) for key in TIMING_KEYS})
        except CheckError:
            return {}
    return {}


def report(run_dir, check_id, status, label="", detail="", artifact="", on_main=False, proof=None,
           verification_head=None, split=None, timing=None, accepted="", when=None, runner=None, owner=None):
    """Record one check, or the new state of one already reported. The label
    is kept when a later report leaves it out. The detail, the file, whether
    a failure happens on main too and the command proof are what this report
    says, so a stale "running" line never outlives it and a hand-reported
    pass never inherits an earlier run's command. The runs started to fix the
    last report go with it, since a new report is not the failure they fix.
    ``timing`` ({startedAt, seconds}) is how long a pass or failure took; left
    out, a report that follows "running" times itself from that report, and
    UNTIMED records no time. ``accepted`` is why a failure already recorded may
    stand. ``when`` marks a plugin's project check, which only its own run, a
    skip or a mark on its failure records, and ``runner`` is the process
    running one. With ``owner``, the report counts only while that process
    still has the row: a skip given meanwhile stands."""
    if status == "skip" and proof is None and split is None:
        proof, when = _skip_stamp(run_dir, check_id)
    entry = _entry(check_id, status, label, detail, artifact, on_main, proof, split, timing,
                   accepted, when, runner)
    with _locked(run_dir, LOCK_FILE):
        data = _load(run_dir)
        items = data["items"]
        current = next((known for known in items if known["id"] == check_id), {})
        if owner is not None and current.get("runner") != owner:
            return current
        item = _apply(items, entry, run_dir=run_dir)
        if verification_head and status == "running" and linear_review.enabled(run_dir=run_dir):
            review = linear_review.start(read_object(run_dir), verification_head, data.get("linear", {}))
            if review:
                data["linear"] = review
        _save(run_dir, data)
        return item


def report_many(run_dir, reports, status):
    """Record several checks in one write, all or none: the skips a verify
    script decides together. Each report is a dict with id, label and detail."""
    if not isinstance(reports, list) or not reports:
        raise CheckError("List at least one check, each with an id, a label and a detail.")
    entries = []
    for index, given in enumerate(reports):
        if not isinstance(given, dict):
            raise CheckError("Check %d must be an object with an id, a label and a detail." % (index + 1))
        proof, when = _skip_stamp(run_dir, given.get("id")) if status == "skip" else (None, None)
        entries.append(_entry(given.get("id"), status, given.get("label") or "",
                              given.get("detail") or "", proof=proof, when=when))
    if len({entry["id"] for entry in entries}) != len(entries):
        raise CheckError("Name each check once.")
    with _locked(run_dir, LOCK_FILE):
        data = _load(run_dir)
        items = data["items"]
        recorded = [_apply(items, entry, run_dir=run_dir) for entry in entries]
        _save(run_dir, data)
        return recorded


def unresolved_failures(run_dir):
    """Failed checks in `checks.json` that are neither marked `onMain`,
    accepted with a reason nor tracked by a fix run, so `ship-template` can
    remind the agent before Ship. `project_gaps` covers the plugins' own."""
    found = []
    for item in _items(run_dir):
        if item["status"] != "fail" or item.get("when") or may_stand(item) or fix_runs(item):
            continue
        found.append({
            "id": item["id"],
            "label": item["label"],
            "detail": item.get("detail") if isinstance(item.get("detail"), str) else "",
            "head": item.get("head") if isinstance(item.get("head"), str) else None,
        })
    return found


def accepted_reason(item):
    reason = item.get("accepted")
    return clip_detail(reason) if isinstance(reason, str) else ""


def may_stand(item):
    """The failure is inherited, accepted by the agent or settled by the user."""
    return item.get("onMain") is True or bool(accepted_reason(item) or decision(item))


def fitted_id(text):
    """`text` as a check id. One too long keeps a digest of the whole, so two
    that start alike stay apart."""
    if len(text) > 40:
        text = "%s-%s" % (text[:33].rstrip("-"), hashlib.sha1(text.encode()).hexdigest()[:6])
    return text.rstrip("-")


def project_checks(run_dir):
    """The checks enabled plugins name for the run's checkouts
    (app_plugins.Registry.project_checks), each with its ``participantId`` and
    ``checkout``. Raises CheckError when the plugins cannot be read."""
    import app_plugins
    import harness_context
    participants = _participants(read_object(run_dir))
    found = []
    try:
        registry = harness_context._plugin_registry(harness_context._config_dir(run_dir=run_dir))
        for participant, path, _devd in participants:
            path = os.path.realpath(os.path.expanduser(path))
            for check in registry.project_checks(path):
                if len(participants) > 1:
                    # One repository's result never stands for another's.
                    suffix = re.sub(r"[^a-z0-9]+", "-", participant.lower())
                    check["id"] = fitted_id("%s-%s" % (check["id"], suffix))
                found.append({**check, "participantId": participant, "checkout": path})
    except (app_plugins.PluginError, OSError, ValueError) as error:
        raise CheckError("Orc could not read the plugins' project checks: %s" % error) from None
    return found


def _checkout_head(path):
    head = _git(path, "rev-parse", "--verify", "HEAD")
    return head if head and _SHA_RE.fullmatch(head) else None


def _skip_stamp(run_dir, check_id):
    """(proof, when) for a hand-reported skip. One of a project check holds
    for the commit its checkout is at, so the next push asks again."""
    try:
        check = next((check for check in project_checks(run_dir) if check["id"] == check_id), None)
    except CheckError:
        check = None
    if check is None:
        return None, None
    return {"participantId": check["participantId"], "head": _checkout_head(check["checkout"])}, check["when"]


def push_whens(meta):
    """Which project checks the run's next push needs. A finished run has
    pushed already, so its fix rounds need only the every-push ones."""
    return (EVERY_PUSH,) if meta.get("phase") == "done" else (EVERY_PUSH, FIRST_PUSH)


def _runner_alive(item):
    runner = item.get("runner")
    if not isinstance(runner, int) or isinstance(runner, bool) or runner <= 0:
        return False
    try:
        os.kill(runner, 0)
    except ProcessLookupError:
        return False
    except OSError:
        pass
    return True


def _gap(item, check, head, *, fresh=False):
    """(state, why) for a project check still open before a push of `head`,
    or None. The state is due, running or fail."""
    if item is None:
        return "due", "has not run"
    if item["status"] == "running":
        return ("running", "is still running") if _runner_alive(item) else ("due", "stopped before it finished")
    if item.get("when") != check["when"]:
        return "due", "was reported by hand or by `orc-check run`, not run by `orc-check project`"
    ran_at = item.get("head") if item.get("participantId") == check["participantId"] else None
    if not ran_at:
        return "due", "has no result at a commit: %s" % (item.get("detail") or "run it again")
    if (fresh or check["when"] == EVERY_PUSH) and ran_at != head:
        return "due", "ran at %s, not %s" % (ran_at[:7], (head or "the current commit")[:7])
    if item["status"] == "fail" and not may_stand(item):
        return "fail", "failed: %s" % (item.get("detail") or "see its log")
    return None


def project_gaps(run_dir, whens, heads=None, checks=None):
    """The project checks (``checks``, else every one the plugins name) that
    still stand before a push: no result, or a failure with no later pass,
    ``--on-main`` or accepted reason. A skip closes one. ``heads`` maps a
    participant to the commit being pushed, else its checkout's HEAD. Each is
    the check with ``head``, ``gap`` (due, running or fail) and ``why``."""
    items = {item["id"]: item for item in _items(run_dir)}
    meta = read_object(run_dir)
    fresh = bool(meta.get("ampThread") and meta.get("openedByRun"))
    gaps = []
    for check in project_checks(run_dir) if checks is None else checks:
        if check["when"] not in whens:
            continue
        head = (heads or {}).get(check["participantId"]) or _checkout_head(check["checkout"])
        gap = _gap(items.get(check["id"]), check, head, fresh=fresh)
        if gap:
            gaps.append({**check, "head": head, "gap": gap[0], "why": gap[1]})
    return gaps


def round_gaps(run_dir, meta):
    """`project_gaps` for a PR feedback round's push of ``prFeedback.commit``.
    A round that made no commit pushes nothing, so it has none."""
    feedback = meta.get("prFeedback")
    participants = _participants(meta)
    commit_ref = feedback.get("commit") if isinstance(feedback, dict) else None
    if not participants or not isinstance(commit_ref, str) or not commit_ref:
        return []
    participant, path, _devd = participants[0]
    path = os.path.expanduser(path)
    head = _git(path, "rev-parse", "--verify", commit_ref + "^{commit}")
    if not head:
        return []
    if _git(path, "merge-base", "--is-ancestor", head, "refs/remotes/origin/%s" % meta.get("branch")) is not None:
        return []
    # Only that repository's push waits on this round.
    checks = [check for check in project_checks(run_dir) if check["participantId"] == participant]
    return project_gaps(run_dir, (EVERY_PUSH,), {participant: head}, checks)


def gap_message(gaps, run_dir):
    """What an agent reads when a gate stays shut on `gaps`, on one line."""
    listed = "; ".join("%s (%s) %s" % (gap["label"], gap["id"], gap["why"]) for gap in gaps)
    failed = any(gap["gap"] == "fail" for gap in gaps)
    return ("Project checks still open before this push: %s. Run `orc-check project --run-dir %s` until it exits 0.%s "
            "When one cannot run, or the user says not to wait, record `orc-check skip <id> --detail \"<why>\"`."
            % (listed, shlex.quote(str(run_dir)),
               " For a failure, fix it and add `--again` once to repeat it, mark one that fails on the base commit "
               "too with `orc-check fail <id> --on-main`, or say why it may stand with "
               "`orc-check fail <id> --accept \"<why>\"`." if failed else ""))


def require_amp_integration(run_dir, meta, head, target):
    """Require the combined tree to be the very head reviewed at Ship."""
    if not (meta.get("ampThread") and meta.get("openedByRun")):
        return
    import merge_target

    amp = meta["ampThread"]
    if amp.get("blocked"):
        raise CheckError(amp["blocked"])
    if amp.get("pending") or "sentTurn" in amp:
        raise CheckError("Wait for Orc to verify the requested Amp update.")
    tree = meta["repoPath"]
    if not amp.get("head") or not merge_target._ancestor(tree, amp["head"], head):
        raise CheckError("The run lacks the last verified Amp commit. Restore it and repeat local checks.")
    if (not target or target != meta.get("buildBaseCommit")
            or not merge_target._ancestor(tree, target, head)):
        raise CheckError("Target moved. Sync the returned run with orc-sync-main and repeat its local checks at Ship.")
    items = checks(run_dir)
    tests = next((row for row in items if row["id"] == "tests"), {})
    if (tests.get("status") != "pass" or tests.get("head") != head or tests.get("exitCode") != 0
            or not tests.get("command") or not tests.get("participantId")
            or any(row["status"] == "running" or row["status"] == "fail" and not may_stand(row)
                   for row in items)):
        raise CheckError("Run the combined project tests with orc-check run tests at the current commit.")
    heads = {tests["participantId"]: head}
    gaps = project_gaps(run_dir, push_whens(meta), heads)
    if gaps:
        raise CheckError(gap_message(gaps, run_dir))


def proven_commands(run_dir, heads):
    """Ship's build proof from `orc-check run`: per participant, the checks
    that passed at its current commit (`heads` maps participant to commit),
    and the passing checks left out because they ran at an older commit, or
    at none: outside the run's checkouts or over uncommitted edits. A
    first-push project check is in neither: it runs once, not per commit."""
    filled = {participant: [] for participant in heads}
    stale = []
    for item in _items(run_dir):
        if item["status"] != "pass" or item.get("exitCode") != 0 or not isinstance(item.get("command"), str):
            continue
        if item.get("when") == FIRST_PUSH:
            continue
        if item.get("participantId") not in heads or item.get("head") != heads[item["participantId"]]:
            # head None: it ran outside the checkouts or over uncommitted edits.
            stale.append({"id": item["id"], "label": item["label"], "head": item.get("head")})
            continue
        detail = item.get("detail") if isinstance(item.get("detail"), str) else ""
        filled[item["participantId"]].append({
            "command": item["command"], "status": "pass", "exitCode": 0,
            "result": detail.strip() or "exit 0"})
    return filled, stale


def command_line(argv, cwd=None):
    """How `orc-check run` records a command: the command, after a `cd` into
    the folder it was given with --cwd. `split_command_line` reads it back."""
    command = shlex.join(argv)
    return "cd %s && %s" % (shlex.quote(cwd), command) if cwd else command


def split_command_line(command):
    """(folder or None, argv) from a recorded `command_line`, or None when
    it does not read back as one."""
    try:
        words = shlex.split(command)
    except ValueError:
        return None
    cwd = None
    if len(words) >= 4 and words[0] == "cd" and words[2] == "&&":
        cwd, words = words[1], words[3:]
    return (cwd, words) if words else None


def running(run_dir):
    """Whether any check is still listed as running."""
    return any(item["status"] == "running" for item in _items(run_dir))


def rerunnable(run_dir, heads):
    """The `orc-check run` checks to run again at the participants' current
    commits (`heads`): each as its id, label, command, folder and argv. That
    is every command check that passed, and every one that failed but not on
    main too or accepted, so a check a re-verify failed runs again on the next
    one. A plugin's project check is never in the plan: `orc-check project`
    runs those. A check that already passed at the current commit needs no
    rerun; `done` counts those."""
    plan, done = [], 0
    for item in _items(run_dir):
        if not isinstance(item.get("command"), str) or item.get("when") == FIRST_PUSH:
            continue
        if not (item["status"] == "pass" and item.get("exitCode") == 0
                or item["status"] == "fail" and not may_stand(item)):
            continue
        if (item["status"] == "pass" and item.get("participantId") in heads
                and item.get("head") == heads[item["participantId"]]):
            done += 1
            continue
        if item.get("when"):
            continue
        parsed = split_command_line(item["command"])
        if parsed is None:
            continue
        cwd, argv = parsed
        plan.append({"id": item["id"], "label": item["label"], "command": item["command"],
                     "cwd": cwd, "argv": argv})
    return plan, done


def _devd_id(state):
    worktree = state.get("worktree") if isinstance(state, dict) else None
    devd = worktree.get("devd") if isinstance(worktree, dict) else None
    value = devd.get("id") if isinstance(devd, dict) else None
    return value if isinstance(value, str) and value else None


def _participants(meta):
    """Each of the run's checkouts as (participant id, path, orc-devd id),
    under the ids Ship's delivery authority uses."""
    root_devd = _devd_id(meta)
    repositories = meta.get("repositories") if meta.get("repositoriesVersion") == 1 else None
    if isinstance(repositories, list) and repositories:
        primary = meta.get("primaryRepositoryId")
        found = []
        for entry in repositories:
            if not isinstance(entry, dict) or not isinstance(entry.get("id"), str):
                continue
            path = entry.get("repoPath") or entry.get("path")
            if isinstance(path, str) and path:
                is_primary = entry.get("primary") is True or entry["id"] == primary
                found.append((entry["id"], path, _devd_id(entry) or (root_devd if is_primary else None)))
        return found
    participant = meta.get("primaryRepositoryId") or "primary"
    path = meta.get("repoPath")
    if not isinstance(participant, str) or not isinstance(path, str) or not path:
        return []
    return [(participant, path, root_devd)]


def _git(path, *args, timeout=30):
    try:
        result = subprocess.run(["git", "-C", path, "-c", "core.fsmonitor=false", *args],
                                text=True, capture_output=True,
                                timeout=timeout, env={**os.environ, "GIT_OPTIONAL_LOCKS": "0"})
    except (OSError, ValueError, subprocess.TimeoutExpired):
        return None
    if result.returncode:
        return None
    return result.stdout if "-z" in args else result.stdout.strip()


def _devd_target(argv):
    """The orc-devd worktree id a command runs in, from `orc-devd exec <id> -- ...`."""
    if len(argv) >= 3 and os.path.basename(argv[0]) == "orc-devd" and argv[1] == "exec":
        return argv[2]
    return None


def checkout(run_dir, cwd, argv):
    """The run's checkout a command runs against, as (participant id, path),
    or None when it runs anywhere else. `orc-devd exec <id>` runs in the
    checkout registered under that id; any other command in the checkout
    that holds its folder. Orc's main checkout and other runs' worktrees are
    elsewhere."""
    participants = _participants(read_object(run_dir))
    target = _devd_target(argv)
    if target:
        return next(((pid, path) for pid, path, devd in participants if devd == target), None)
    top = _git(cwd, "rev-parse", "--show-toplevel")
    if not top:
        return None
    top = os.path.realpath(top)
    for pid, path, _devd in participants:
        if os.path.realpath(os.path.expanduser(path)) == top:
            return pid, path
    return None


def commit(path, *, timeout=30):
    """The checkout's commit when it holds no uncommitted change to a tracked
    file, else None: a command run over edits did not run at that commit."""
    head = _git(path, "rev-parse", "--verify", "HEAD", timeout=timeout)
    if not head or not _SHA_RE.fullmatch(head):
        return None
    dirty = _git(path, "status", "--porcelain", "--untracked-files=no", timeout=timeout)
    return head if dirty == "" else None


_ORIGINAL_COMMIT = commit
_ORIGINAL_GIT = _git
_CALL_HEAD_MEMO = threading.local()
_REPO_HEAD_CACHE = collections.OrderedDict()
_REPO_HEAD_CACHE_LOCK = threading.Lock()
_REPO_HEAD_CACHE_MAX = 128
_VIEW_CACHE = collections.OrderedDict()
_VIEW_CACHE_LOCK = threading.Lock()
_VIEW_CACHE_MAX = 256
_VIEW_INPUTS = stat_cache.FileCache(lambda path: _parse_checks(stat_cache.read_json(path)), limit=64)


def _git_state_stamp(repo):
    if not isinstance(repo, str) or not repo:
        return None
    expanded = os.path.expanduser(repo)
    dot_git = os.path.join(expanded, ".git")
    try:
        st = os.lstat(dot_git)
    except OSError:
        return None
    if stat.S_ISDIR(st.st_mode):
        gitdir = dot_git
        common = dot_git
    elif stat.S_ISREG(st.st_mode):
        try:
            first = Path(dot_git).read_text(encoding="utf-8", errors="replace").splitlines()[0]
        except (OSError, IndexError):
            return None
        if not first.startswith("gitdir:"):
            return None
        raw_dir = first[7:].strip()
        gitdir = raw_dir if os.path.isabs(raw_dir) else os.path.normpath(os.path.join(expanded, raw_dir))
        common = gitdir
        try:
            rel = Path(os.path.join(gitdir, "commondir")).read_text(encoding="utf-8", errors="replace").strip()
            if rel:
                common = rel if os.path.isabs(rel) else os.path.normpath(os.path.join(gitdir, rel))
        except OSError:
            pass
    else:
        return None
    head_path = os.path.join(gitdir, "HEAD")
    try:
        head_val = Path(head_path).read_text(encoding="utf-8", errors="replace").strip()
    except OSError:
        head_val = None
    ref_stat = None
    common_ref_stat = None
    if head_val and head_val.startswith("ref:"):
        ref_rel = head_val[4:].strip()
        ref_stat = stat_cache.optional_file_key(os.path.join(gitdir, ref_rel))
        if common != gitdir:
            common_ref_stat = stat_cache.optional_file_key(os.path.join(common, ref_rel))
    return (
        gitdir,
        head_val,
        stat_cache.optional_file_key(head_path),
        ref_stat,
        common_ref_stat,
        stat_cache.optional_file_key(os.path.join(common, "packed-refs")),
        stat_cache.optional_file_key(os.path.join(gitdir, "index")),
    )


def repo_clean_head(path, *, include_untracked=True, timeout=4, max_age=None):
    """The checkout's HEAD SHA when clean (tracked-only if ``include_untracked``
    is false, or all files if true), else None. Reused within one ``view()``
    call, optionally cached up to ``max_age`` seconds, and bypassed when
    ``commit`` or ``_git`` is patched."""
    if commit is not _ORIGINAL_COMMIT or _git is not _ORIGINAL_GIT:
        head = commit(path, timeout=timeout)
        if not head or not include_untracked:
            return head
        return head if _git(path, "status", "--porcelain", timeout=timeout) == "" else None
    if not isinstance(path, str) or not path:
        return None
    real_path = os.path.realpath(os.path.expanduser(path))
    memo = getattr(_CALL_HEAD_MEMO, "active", None)
    if memo is not None and real_path in memo:
        head, clean_tracked, clean_all = memo[real_path]
        return head if (clean_all if include_untracked else clean_tracked) else None
    effective_max_age = max_age if max_age is not None else getattr(_CALL_HEAD_MEMO, "max_age", 0.0)
    stamp = _git_state_stamp(real_path)
    cache_key = (real_path, stamp)
    now = time.monotonic()
    if effective_max_age > 0:
        with _REPO_HEAD_CACHE_LOCK:
            cached = _REPO_HEAD_CACHE.get(cache_key)
            if cached is not None and (now - cached[0]) < effective_max_age:
                _REPO_HEAD_CACHE.move_to_end(cache_key)
                _, head, clean_tracked, clean_all = cached
                if memo is not None:
                    memo[real_path] = (head, clean_tracked, clean_all)
                return head if (clean_all if include_untracked else clean_tracked) else None
    head = _git(real_path, "rev-parse", "--verify", "HEAD", timeout=timeout)
    if not head or not _SHA_RE.fullmatch(head):
        head = None
        clean_tracked = False
        clean_all = False
    else:
        status_out = _git(real_path, "status", "--porcelain", "-z", timeout=timeout)
        if status_out is None:
            clean_tracked = False
            clean_all = False
        else:
            clean_all = status_out == ""
            clean_tracked = clean_all or all(
                entry.startswith("?? ") for entry in status_out.split("\0") if entry
            )
    if memo is not None:
        memo[real_path] = (head, clean_tracked, clean_all)
    with _REPO_HEAD_CACHE_LOCK:
        _REPO_HEAD_CACHE[cache_key] = (
            time.monotonic(),
            head, clean_tracked, clean_all,
        )
        _REPO_HEAD_CACHE.move_to_end(cache_key)
        while len(_REPO_HEAD_CACHE) > _REPO_HEAD_CACHE_MAX:
            _REPO_HEAD_CACHE.popitem(last=False)
    return head if (clean_all if include_untracked else clean_tracked) else None


def fix_runs(item):
    runs = item.get("fixRuns")
    return [run for run in runs if isinstance(run, str)] if isinstance(runs, list) else []


def _extract_signals(text):
    """High-signal identifiers, test globs and domain words in a check or run
    description. Run ids are stripped first so mentioning a parent run never
    creates a false match."""
    cleaned = _RUN_ID_RE.sub(" ", text or "")
    strong = set()
    globs = set()
    words = set()
    for match in _CAMEL_RE.finditer(cleaned):
        token = match.group(0).lower()
        if len(token) >= 5 and token not in _GENERIC_STRONG:
            strong.add(token)
    for match in _SNAKE_RE.finditer(cleaned):
        token = match.group(0).lower().strip("_")
        if len(token) >= 5 and token not in _GENERIC_STRONG:
            strong.add(token)
        if token.startswith("test_") and len(token) > 9 and token[5:] not in _GENERIC_STRONG:
            strong.add(token[5:])
    for match in _KEBAB_OR_FILE_RE.finditer(cleaned):
        base = match.group(0).rsplit("/", 1)[-1]
        has_glob = "*" in base
        stem = _EXT_RE.sub("", base).lower()
        if has_glob:
            prefix = stem.split("*", 1)[0].rstrip("-_.")
            if len(prefix) >= 5 and prefix not in _GENERIC_STRONG:
                strong.add(prefix)
                globs.add(prefix + "-")
            continue
        stem = stem.strip("-_.")
        if len(stem) >= 5 and stem not in _GENERIC_STRONG and not stem.isdigit():
            strong.add(stem)
            for prefix in ("test-", "spec-"):
                if stem.startswith(prefix):
                    short = stem[len(prefix):]
                    if ("-" in short or "_" in short) and len(short) >= 5 and short not in _GENERIC_STRONG:
                        strong.add(short)
    for part in _WORD_SPLIT_RE.split(cleaned):
        word = part.lower()
        if len(word) >= 4 and not word.isdigit() and word not in _MATCH_STOPWORDS:
            words.add(word)
    return strong, globs, words


def has_fix_intent(candidate):
    """Whether a candidate build looks like a fix rather than unrelated feature
    work in the same area."""
    if not isinstance(candidate, dict):
        return False
    if candidate.get("explicitFix"):
        return True
    branch = candidate.get("branch") or ""
    if isinstance(branch, str) and _FIX_BRANCH_RE.match(branch):
        return True
    text = "%s\n%s" % (candidate.get("title") or "", candidate.get("prompt") or "")
    return bool(_FIX_INTENT_RE.search(text))


def _glob_hits(globs, tokens):
    return sum(1 for prefix in globs if any(tok == prefix[:-1] or tok.startswith(prefix) for tok in tokens))


def match_related_fix_run(row, candidates):
    """The best candidate fix build in the same repository that looks like it
    already addresses an unfixed ``onMain`` failure, as ``{id, title, state}``,
    or None when no candidate matches strongly enough."""
    if not isinstance(row, dict) or row.get("status") != "fail" or row.get("onMain") is not True or row.get("fix"):
        return None
    check_text = "%s\n%s" % (row.get("label") or "", row.get("detail") or "")
    check_strong, check_globs, check_words = _extract_signals(check_text)
    if not check_strong and not check_globs and len(check_words) < 2:
        return None
    best_score = None
    best = None
    for cand in candidates or ():
        if not has_fix_intent(cand) or not isinstance(cand.get("id"), str):
            continue
        cand_text = "%s\n%s\n%s" % (cand.get("title") or "", cand.get("branch") or "", cand.get("prompt") or "")
        cand_strong, cand_globs, cand_words = _extract_signals(cand_text)
        exact_strong = len(check_strong & cand_strong)
        glob_strong = _glob_hits(check_globs, cand_strong - check_strong) + _glob_hits(cand_globs, check_strong - cand_strong)
        strong_hits = exact_strong + glob_strong
        word_hits = len(check_words & cand_words)
        if not strong_hits and not (word_hits >= 2 and (word_hits >= 3 or word_hits * 100 >= len(check_words) * 35)):
            continue
        score = (strong_hits * 4 + word_hits, 1 if cand.get("explicitFix") else 0, cand.get("recency") or 0)
        if best_score is None or score > best_score:
            best_score = score
            best = cand
    if not best:
        return None
    return {
        "id": best["id"],
        "title": best.get("title") or best["id"],
        "state": "merged" if best.get("state") == "merged" else "working",
    }


def note_fix_run(run_dir, check_ids, run_id, *, on_main=None, sent_to=None):
    """Note `run_id` as started to fix each of `check_ids` that still failed,
    and every failed part grouped with one of them, since Chat shows a group
    under one id. With `on_main` ({check id: its updatedAt when rechecked}),
    only fails-on-main rows count, and only while unchanged since, so a
    regression reported meanwhile keeps its own Fix it. Returns the ids it was
    noted on."""
    with _locked(run_dir, LOCK_FILE):
        data = _load(run_dir)
        items = data["items"]

        def counts(item):
            return not decision(item) and (on_main is None or item.get("onMain") is True)

        groups = {_group(item) for item in items if item["id"] in check_ids and counts(item)
                  and (on_main is None or item.get("updatedAt") == on_main.get(item["id"]))}
        noted = []
        for item in items:
            if _group(item) in groups and item["status"] == "fail" and counts(item):
                if sent_to:
                    item["sentTo"] = sent_to
                else:
                    item["fixRuns"] = ([known for known in fix_runs(item) if known != run_id] + [run_id])[-FIX_RUNS_MAX:]
                noted.append(item["id"])
        if noted:
            _save(run_dir, data)
        return noted


def remove(run_dir, check_id):
    with _locked(run_dir, LOCK_FILE):
        data = _load(run_dir)
        items = data["items"]
        item = next((entry for entry in items if entry["id"] == check_id), None)
        if item is None:
            raise CheckError("This run has no check named %s." % check_id)
        items.remove(item)
        _save(run_dir, data)
        if item.get("artifact") == check_log_path(check_id):
            try:
                os.unlink(os.path.join(run_dir, item["artifact"]))
            except OSError:
                pass
        return item


def _row(run_dir, item, *, panel=False):
    row = {"id": item["id"], "label": " ".join(item["label"].split())[:LABEL_MAX],
           "status": item["status"],
           "detail": clip_detail(item["detail"])
           if isinstance(item.get("detail"), str) else ""}
    if row["status"] == "fail" and item.get("onMain") is True:
        row["onMain"] = True
    if row["status"] == "fail" and accepted_reason(item):
        row["accepted"] = accepted_reason(item)
    if choice := decision(item):
        row["decision"] = choice
    if row["status"] == "fail" and fix_runs(item):
        row["fixRuns"] = fix_runs(item)
    if row["status"] == "fail" and item.get("sentTo"):
        row["sentTo"] = item["sentTo"]
    artifact = _safe_artifact(item.get("artifact"))
    if artifact and os.path.isfile(os.path.join(run_dir, artifact)):
        row["artifact"] = artifact
        pictures = _pictures(run_dir, artifact)
        if pictures:
            row["pictures"] = pictures
    if row["id"].startswith("deployment"):
        from deployment import decorate
        decorate(run_dir, row)
    elif row["id"].startswith("database-review-"):
        from database_review import decorate
        decorate(run_dir, row, panel=panel)
    return row


def _out_picture(run_dir, item):
    """The picture an `orc-webkit --out` command saved inside the run folder,
    so a WebKit capture opens in the lightbox without its own --artifact."""
    parsed = split_command_line(item.get("command")) if isinstance(item.get("command"), str) else None
    argv = parsed[1] if parsed else []
    if "orc-webkit" not in os.path.basename(argv[0] if argv else ""):
        return None
    out = next((argv[i + 1] for i, word in enumerate(argv[:-1]) if word == "--out"), None)
    if not isinstance(out, str):
        return None
    root = os.path.realpath(run_dir)
    path = os.path.realpath(out if os.path.isabs(out) else os.path.join(root, out))
    relative = os.path.relpath(path, root)
    if (_safe_artifact(relative) and PICTURE_RE.search(relative) and not relative.startswith("..")
            and os.path.isfile(path)):
        return {"path": relative, "label": " ".join(item["label"].split())[:LABEL_MAX * 2]}
    return None


def _split_groups(item):
    """The groups the parts of an over-budget command show under: by the
    label "<label> I/N" the guide gives them, or by their `--part` command."""
    label = "%s 1/%d" % (item.get("label") or "", item["splitParts"])
    return {_group({"id": "-", "label": label}), _group({"id": "-", "label": "", "command": item["splitCommand"]})}


def _parts(item):
    """N from a "2/5" label or a `--part I/N` command, or 0."""
    match = _PART_LABEL_RE.match(item.get("label") or "")
    if match and match.group(1).strip():
        return int(match.group(3))
    match = _PART_RE.search(" " + item["command"]) if isinstance(item.get("command"), str) else None
    return int(match.group(2)) if match else 0


def _merged(key, members, total=0):
    """Keep the failure and its log first, and collect every member's pictures."""
    failing = [row for row in members if row["status"] == "fail"]
    bad = failing + [row for row in members if row["status"] == "running"]
    first = bad[0] if bad else members[0]
    statuses = [row["status"] for row in members]
    status = next((s for s in ("fail", "running", "skip") if s in statuses), "pass")
    incomplete = total > len(members) and not bad
    if incomplete:
        status = "running"
    count = len(members)
    noun = "captures"
    if key.startswith("part:"):
        count = max(total, count)
        match = _PART_LABEL_RE.match(first["label"])
        base = (match.group(1).strip() if match else "") or first["label"]
        label = "%s (%d parts)" % (base, count)
        noun = "parts"
    else:
        label = "WebKit check (%d)" % count if count > 1 else first["label"]
    if bad:
        detail = "; ".join("%s: %s" % (row["label"], row["detail"]) if row["detail"] else row["label"]
                           for row in bad)
    elif key.startswith("part:"):
        detail = "%d of %d %s passed" % (statuses.count("pass"), count, noun)
        if len(members) < count:
            detail += "; %d not reported" % (count - len(members))
    else:
        detail = " · ".join(row["label"] + (" (skipped)" if row["status"] == "skip" else "") for row in members)
    row = {"id": first["id"], "label": label[:LABEL_MAX], "status": status,
           "detail": clip_detail(detail)}
    if noun == "parts":
        row["parts"] = {"passed": statuses.count("pass"), "total": count}
    if incomplete:
        row["incomplete"] = True
    if failing and all(member.get("onMain") for member in failing):
        row["onMain"] = True
    if failing and first.get("decision") and all(member.get("decision") == first["decision"] for member in failing):
        row["decision"] = first["decision"]
    fixes = [run for member in failing for run in member.get("fixRuns", [])]
    if fixes:
        row["fixRuns"] = list(dict.fromkeys(fixes))[-FIX_RUNS_MAX:]
    if failing and failing[0].get("sentTo"):
        row["sentTo"] = failing[0]["sentTo"]
    pictures = [picture for member in members for picture in member.get("pictures", [])][:PICTURES_MAX]
    if pictures:
        row["pictures"] = pictures
    artifact = next((member["artifact"] for member in (bad or members) if member.get("artifact")), None)
    if artifact or pictures:
        row["artifact"] = artifact or pictures[0]["path"]
    return row


def _untested_deployment(item, row):
    """A Deployment simulation that reported itself skipped and tried
    nothing. One that claimed a pass stays, so missing proof shows."""
    if not row["id"].startswith("deployment") or item["status"] != "skip" or row["status"] != "skip":
        return False
    data = row.get("deployment")
    scenarios = data.get("rows") if isinstance(data, dict) else None
    return not any(isinstance(r, dict) and r.get("status") in ("verified", "reproduced")
                   for r in scenarios or [])


def _view_stamp(run_dir, panel, untested, data, checks_stat):
    meta_stat = stat_cache.optional_file_key(os.path.join(run_dir, "meta.json"))
    auth_stat = stat_cache.optional_file_key(os.path.join(run_dir, AUTHORITY_FILE))
    artifact_stats = []
    has_dep = False
    has_db = False
    for item in data["items"]:
        iid = item["id"]
        if iid.startswith("deployment"):
            has_dep = True
        elif iid.startswith("database-review-"):
            has_db = True
        artifact = _safe_artifact(item.get("artifact"))
        if artifact:
            artifact_stats.append((artifact, stat_cache.optional_file_key(os.path.join(run_dir, artifact))))
    linear_obj = data.get("linear")
    linear_active = isinstance(linear_obj, dict) and linear_obj.get("status") != "skip"
    repo_stamps = ()
    guide_stamps = ()
    needs_working_tree = False
    if has_dep or has_db or linear_active:
        meta = read_object(run_dir)
        phase = meta.get("phase")
        repos = [repo for _pid, repo, _devd in _participants(meta)]
        repo_path = meta.get("repoPath")
        if isinstance(repo_path, str) and repo_path:
            repos.append(repo_path)
        repo_stamps = tuple((r, _git_state_stamp(r)) for r in dict.fromkeys(repos))
        if has_dep:
            import deployment
            guides = []
            for _pid, _repo, _base, guide in deployment.participants(run_dir):
                guides.append((str(guide), stat_cache.optional_file_key(guide),
                               stat_cache.optional_file_key(guide.with_suffix(".py"))))
            guide_stamps = tuple(guides)
        needs_working_tree = has_db or (phase != "done" and (has_dep or linear_active))
    return (
        os.path.realpath(run_dir),
        bool(panel),
        bool(untested),
        checks_stat,
        meta_stat,
        auth_stat,
        tuple(artifact_stats),
        repo_stamps,
        guide_stamps,
    ), needs_working_tree


def view(run_dir, *, panel=False, untested=False, max_age=0.0):
    """The reported checks as Chat and the Pull request panel draw them. The
    parts of one test command and the WebKit captures show as one row each,
    and skipped simulations with no results appear only in Deployment
    safety and in Ship's assessment. The Linear review's row shows only while
    the Linear conflict checks plugin is on, on old runs too."""
    rows = _view(run_dir, panel=panel, untested=untested, max_age=max_age)
    if any(row["id"] == "linear-review" for row in rows) and not linear_review.enabled(run_dir=run_dir):
        rows = [row for row in rows if row["id"] != "linear-review"]
    return rows


def _view(run_dir, *, panel=False, untested=False, max_age=0.0):
    use_cache = commit is _ORIGINAL_COMMIT and _git is _ORIGINAL_GIT
    if use_cache:
        try:
            checks_stat, data = _VIEW_INPUTS.read_with_key(os.path.join(run_dir, CHECKS_FILE))
        except (OSError, ValueError):
            return []
        stamp, needs_working_tree = _view_stamp(run_dir, panel, untested, data, checks_stat)
    else:
        data = _load(run_dir)
        stamp, needs_working_tree = None, True
    cache_eligible = stamp is not None and (not needs_working_tree or max_age > 0)
    if cache_eligible:
        now = time.monotonic()
        with _VIEW_CACHE_LOCK:
            cached = _VIEW_CACHE.get(stamp)
            if cached is not None and (not needs_working_tree or (now - cached[0]) < max_age):
                _VIEW_CACHE.move_to_end(stamp)
                return copy.deepcopy(cached[1])
    prev_memo = getattr(_CALL_HEAD_MEMO, "active", None)
    prev_max_age = getattr(_CALL_HEAD_MEMO, "max_age", 0.0)
    _CALL_HEAD_MEMO.active = {}
    _CALL_HEAD_MEMO.max_age = max_age
    try:
        grouped, totals, split_commands, over_budget = {}, {}, set(), {}
        failures = {}
        for item in data["items"]:
            row = _row(run_dir, item, panel=panel)
            if "pictures" not in row and (picture := _out_picture(run_dir, item)):
                row["pictures"] = [picture]
                row.setdefault("artifact", picture["path"])
            if not untested and _untested_deployment(item, row):
                if not panel or not row.get("deployment"):
                    continue
                row["deploymentOnly"] = True
            key = _group(item)
            grouped.setdefault(key, []).append(row)
            if panel and item["status"] == "fail":
                failures.setdefault(key, []).append(item)
            totals[key] = max(totals.get(key, 0), _parts(item))
            if key.startswith("part:") and _PART_RE.search(" " + (item.get("command") or "")):
                split_commands.add(key)
            if item["status"] == "skip" and item.get("splitParts"):
                over_budget[key] = _split_groups(item)
        # The parts' row takes the place of the command that asked for them.
        placed = {}
        for key, parts in over_budget.items():
            found = next((part for part in grouped if part in parts), None)
            if len(grouped[key]) == 1 and found:
                placed[key] = found
        if placed:
            taken, ordered = set(placed.values()), {}
            for key, members in grouped.items():
                if key in placed:
                    ordered[placed[key]] = grouped[placed[key]]
                elif key not in taken:
                    ordered[key] = members
            grouped = ordered
        rows = []
        for key, members in grouped.items():
            row = members[0] if len(members) == 1 and key not in split_commands else _merged(key, members, totals[key])
            if key in failures and row["status"] == "fail":
                row["reviewToken"] = _review_token(failures[key])
                if any(part.get("when") for part in failures[key]):
                    row["reasonRequired"] = True
            rows.append(row)
        review = _current_review(run_dir, data)
        if review and not any(row["id"] == "linear-review" for row in rows):
            rows.append(linear_review.row(review))
    finally:
        _CALL_HEAD_MEMO.active = prev_memo
        _CALL_HEAD_MEMO.max_age = prev_max_age
    if cache_eligible:
        with _VIEW_CACHE_LOCK:
            _VIEW_CACHE[stamp] = (time.monotonic(), copy.deepcopy(rows))
            _VIEW_CACHE.move_to_end(stamp)
            while len(_VIEW_CACHE) > _VIEW_CACHE_MAX:
                _VIEW_CACHE.popitem(last=False)
    return rows


def summary(rows):
    """One line such as "3 passed, 1 fails on main, 1 running", for the helper's reply."""
    def kind(row):
        if row["status"] != "fail":
            return row["status"]
        if choice := decision(row):
            return choice["action"]
        return "main" if row.get("onMain") is True else "accepted" if row.get("accepted") else "fail"
    words = (("pass", "passed"), ("fail", "failed"), ("accepted", "failed and accepted"),
             ("ignore", "ignored"), ("force-pass", "manually passed"),
             ("main", "fails on main"), ("skip", "skipped"),
             ("running", "running"))
    parts = ["%d %s" % (count, word if status != "main" or count == 1 else "fail on main")
             for status, word in words for count in [sum(kind(row) == status for row in rows)] if count]
    return ", ".join(parts) or "no checks"


def _list(value):
    return value if isinstance(value, list) else []


def manifest_shots(run_dir, path):
    """The entries a shots manifest lists, or None when it cannot be read. A
    manifest is a list of entries or an object holding them under "shots"."""
    try:
        with open(os.path.join(run_dir, path)) as handle:
            listed = json.load(handle)
    except (OSError, ValueError):
        return None
    return [shot for shot in _list(listed.get("shots") if isinstance(listed, dict) else listed)
            if isinstance(shot, dict)]


def shot_picture(run_dir, manifest, value):
    """The picture a shots manifest names, as its path in the run folder, or
    None. It is named from the manifest's own folder or from the run folder."""
    if not isinstance(value, str) or not PICTURE_RE.search(value):
        return None
    folder = posixpath.dirname(manifest)
    return next((path for path in (posixpath.join(folder, value) if folder else value, value)
                 if _safe_artifact(path) and os.path.isfile(os.path.join(run_dir, path))), None)


def _pictures(run_dir, artifact, shots=None):
    """The pictures a check's file stands for, so its Open link shows them in
    the lightbox instead of a bare browser tab: the file itself when it is a
    picture, or each "after" picture a shots manifest names, labelled with its
    flow."""
    if PICTURE_RE.search(artifact):
        return [{"path": artifact, "label": ""}]
    if not artifact.endswith(".json"):
        return []
    if shots is None:
        shots = manifest_shots(run_dir, artifact) or []
    pictures = []
    for shot in shots:
        path = shot_picture(run_dir, artifact, shot.get("after"))
        if path:
            label = next((shot[key] for key in ("flow", "label") if isinstance(shot.get(key), str)), "")
            pictures.append({"path": path, "label": " ".join(label.split())[:LABEL_MAX * 2]})
    return pictures[:PICTURES_MAX]


def _shots(run_dir, hands_on):
    """The screenshots row, linking the first picture the manifest names and
    carrying every one for the lightbox."""
    shots = hands_on.get("shots")
    path = _safe_artifact(shots.get("path")) if isinstance(shots, dict) else None
    if not path:
        return None
    listed = manifest_shots(run_dir, path)
    if not listed:
        return None
    pictures = _pictures(run_dir, path, listed)
    row = {"id": "ship-shots", "label": "Screenshots", "status": "pass",
           "detail": "%d state%s captured" % (len(listed), "" if len(listed) == 1 else "s"),
           "artifact": pictures[0]["path"] if pictures else path}
    if pictures:
        row["pictures"] = pictures
    return row


def ship_proof(run_dir):
    """What a run recorded at Ship, as check rows: each command of its build
    proof, each test it listed as failing before the change too, each flow it
    exercised by hand and its screenshots. This stands in for a run that
    reported no checks, and is read from the delivery authority file without
    changing how Ship writes or validates it. That file is validated when it
    is written, but a damaged one must still not fail the panel."""
    authority = read_object(run_dir, AUTHORITY_FILE)
    rows = []
    for proof in _list(authority.get("buildProof")):
        if not isinstance(proof, dict):
            continue
        for command in _list(proof.get("commands")):
            if isinstance(command, dict) and isinstance(command.get("command"), str):
                rows.append({"label": command["command"], "kind": "command",
                             "status": "pass" if command.get("status") == "pass" else "fail",
                             "detail": command.get("result")})
        for known in _list(proof.get("knownFailures")):
            if isinstance(known, dict) and isinstance(known.get("spec"), str):
                rows.append({"label": known["spec"], "kind": "command", "status": "skip",
                             "detail": "Known failure: %s" % known["reason"]
                             if isinstance(known.get("reason"), str) else "Known failure"})
    hands_on = authority.get("handsOn")
    if isinstance(hands_on, dict) and hands_on.get("applicable"):
        ready = hands_on.get("state") == "ready"
        for flow in _list(hands_on.get("flows")):
            if isinstance(flow, str):
                rows.append({"label": flow, "kind": "flow", "status": "pass" if ready else "skip",
                             "detail": "" if ready else "Recorded at Ship without a capture"})
        shots = _shots(run_dir, hands_on) if ready else None
        if shots:
            rows.append(shots)
    shown = []
    for index, row in enumerate(rows[:CHECKS_MAX * 2]):
        label = " ".join(row["label"].split())[:COMMAND_MAX]
        detail = clip_detail(row["detail"]) if isinstance(row["detail"], str) else ""
        if label:
            shown.append({"id": "ship-%d" % index, **row, "label": label, "detail": detail})
    return shown


def review_rows(run_dir):
    """Show only the report bound to Ship. Never credit unread pages or later edits."""
    import build_spec
    import review_text
    authority = read_object(run_dir, AUTHORITY_FILE)
    bases = {item.get("participantId"): item.get("base") for item in _list(authority.get("participants"))
             if isinstance(item, dict) and isinstance(item.get("participantId"), str)}
    proofs = [proof for proof in _list(authority.get("buildProof"))
              if isinstance(proof, dict) and isinstance(proof.get("blindReview"), dict)]
    rows = []
    for proof in proofs:
        review = proof["blindReview"]
        try:
            raw = build_spec.safe_file(Path(run_dir), review.get("path"), "review").read_bytes()
            report = json.loads(raw) if build_spec.digest(raw) == review.get("sha256") else {}
        except (OSError, ValueError):
            continue
        if (not isinstance(report, dict) or not isinstance(report.get("files"), int)
                or not isinstance(report.get("unread"), list)):
            continue
        read = max(0, report["files"] - len(report["unread"]))
        findings = [item for item in report.get("findings") or [] if isinstance(item, dict)]
        blocking = sum(1 for item in findings if item.get("blocking", True))
        notes = sum(1 for item in findings if item.get("blocking") is False)
        parts = []
        if blocking:
            parts.append("%d finding%s answered" % (blocking, "" if blocking == 1 else "s"))
        if notes:
            parts.append("%d note%s" % (notes, "" if notes == 1 else "s"))
        outcome = report.get("status", "complete")
        head = report.get("head")
        base = bases.get(proof.get("participantId")) if isinstance(proof.get("participantId"), str) else None
        moved = (isinstance(head, str) and (head != proof.get("head") or base and base != report.get("base")))
        if outcome == "complete" and not moved:
            status = "pass"
            detail = "%d file%s read, %s" % (read, "" if read == 1 else "s", ", ".join(parts) or "no findings")
        else:
            status = "unfinished" if outcome in ("incomplete", "failed") else "skip"
            if outcome == "complete":
                detail = f"Reviewed {head[:8]} only. Later changes were not reviewed."
            elif outcome == "incomplete" and report.get("pages"):
                detail = f'Incomplete. Reviewed {report.get("completedPages", 0)} of {report["pages"]} pages.'
            else:
                detail = {"failed": "Review failed. No verdict.", "incomplete": "Review interrupted. No verdict."}.get(
                    outcome, "Reviewer unavailable. No verdict.")
            if moved and outcome != "complete":
                detail += f" Based on {head[:8]}."
            if parts:
                detail += " " + ", ".join(parts) + "."
        row = {"id": "automatic-review", "label": "Automatic review", "status": status,
               "detail": detail, "unread": review_text.groups(report["unread"])}
        if len(proofs) > 1:
            name = proof.get("participantId")
            row.update(id="automatic-review-%s" % name, label="Automatic review · %s" % name)
        rows.append(row)
    return rows


def qa_checks(run_dir):
    """Keep the panel's grouping, with the commands and log links for each part.
    The automatic review stays out: this list has no place for the files it did not read."""
    rows = [row for row in panel(run_dir)["checks"] if "unread" not in row]
    items = checks(run_dir)
    groups, by_id = {}, {}
    for item in items:
        parts = groups.setdefault(_group(item), [])
        by_id[item["id"]] = parts
        part = {"id": item["id"]}
        if isinstance(item.get("command"), str):
            part["command"] = item["command"]
        log = check_log_path(item["id"])
        if item.get("artifact") == log and os.path.isfile(os.path.join(run_dir, log)):
            part["log"] = log
        parts.append(part)
    for row in rows:
        if row["id"] in by_id:
            row["parts"] = by_id[row["id"]]
    return rows


def panel(run_dir):
    """GET /api/runs/<id>/checks: the rows of the Pull request panel's
    Checks section, and where they came from."""
    reported, reviews = view(run_dir, panel=True), review_rows(run_dir)
    if any(not row.get("deploymentOnly") for row in reported):
        return {"source": "reported", "checks": reported + reviews}
    recorded = ship_proof(run_dir)
    return {"source": "ship" if recorded else None, "checks": recorded + reported + reviews}
