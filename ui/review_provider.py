"""Local, replaceable code analysis for the review CLI and per-commit project checks.

The CLI is the review process. It has no agent session, provider login or delivery
callback. A package returns findings. Orc owns the snapshot, verdict and gate.
"""
import contextlib
import difflib
import functools
import io
import json
import os
from pathlib import Path
import re
import subprocess
import sys

import app_plugins
import local_review as local
import run_checks


# Only Orc's fixed questions may cross from a local ranking model to the independent session.
REVIEW_QUESTIONS = {
    "layout": "Where could long content, zoom or a narrow viewport hide the next action?",
    "appearance": "Do the changed state styles still distinguish selection, focus and disabled controls?",
    "interaction": "Trace a keyboard activation, repeated click and focus return. Can an action fire twice or disappear?",
    "copy": "Does the control do what its label promises, including after a failed attempt?",
    "flow": "Compare first use with a returning user who has a saved choice. Which path changes?",
    "lifecycle": "Can an old approval, completion or retry act on the wrong revision after cancellation?",
    "state": "What if the older request finishes last, or the process stops during the write?",
    "performance": "Does a repeated action multiply polling, block input or rescan unbounded history?",
    "compatibility": "Trace the oldest supported runtime and the other platform through the changed calls.",
    "reliability": "Trace an empty value, a partial failure and a successful retry. What gets lost or duplicated?",
    "scope": "Work one concrete example from the requirements through the changed code. Does the result match?",
    "privacy": "Can content cross an account, project or permission boundary after access changes?",
    "proof": "Would the new test actually fail without the change, and which important case could still regress?",
    "maintenance": "Do other callers or duplicated implementations still assume the previous contract?",
}


class NoReviewableChanges(local.ReviewError):
    """A fixed diagnostic for a change outside the analyzer's coverage."""

    def __init__(self):
        super().__init__("No supported text additions to review. Check this change manually.")


def selected(run_dir):
    import harness_context
    config = Path(harness_context._config_dir(run_dir=run_dir))
    return config, harness_context._plugin_registry(config).review_provider()


def _selected(run_dir, expected):
    config, provider = selected(run_dir)
    if not provider or expected and expected != provider["checkId"]:
        raise local.ReviewError("The selected reviewer changed or is disabled.")
    return config, provider


@contextlib.contextmanager
def _analyzer(provider):
    try:
        # A package's debug output can contain source or break the CLI's JSON response.
        with open(os.devnull, "w") as sink, contextlib.redirect_stdout(sink), contextlib.redirect_stderr(sink):
            yield app_plugins.cached_module("orc_review_", provider["root"], provider["entry"])
    except NoReviewableChanges:
        raise NoReviewableChanges() from None
    except (Exception, SystemExit):
        # Even sys.exit(0) is incomplete here. Exceptions can contain source text.
        raise local.ReviewError("The local reviewer could not finish. Check its installation.") from None


def reviewer_environment():
    """Give the reviewer its runtime and local plugin registry, never the session's authority."""
    keep = ("HOME", "PATH", "TMP", "TEMP", "TMPDIR", "LANG", "LC_ALL", "LC_CTYPE", "USERPROFILE",
            "SYSTEMROOT", "WINDIR", "PATHEXT", "APPDATA", "LOCALAPPDATA", "ORC_CONFIG_DIR",
            "ORC_PLUGIN_PLATFORM")
    return {key: os.environ[key] for key in keep if key in os.environ} | {"GIT_TERMINAL_PROMPT": "0"}


def _child(run_dir, provider, command, *, payload=None, timeout=120):
    cli = Path(__file__).resolve().parents[1] / "bin/orc-local-review"
    child = subprocess.run([sys.executable, "-I", "-B", str(cli), command,
                            "--run-dir", str(run_dir), "--provider", provider["checkId"]],
                           input=local.encoded(payload) if payload is not None else b"",
                           env=reviewer_environment(), capture_output=True, timeout=timeout, start_new_session=True)
    if child.returncode:
        raise local.ReviewError("The selected reviewer did not complete the current scope.")
    return json.loads(child.stdout)


def _checked_topics(topics):
    if (isinstance(topics, list) and len(topics) <= 3
            and all(isinstance(t, str) and t in REVIEW_QUESTIONS for t in topics)
            and len(set(topics)) == len(topics)):
        return topics
    return []


def rank_topics(run_dir, expected, data):
    """In the isolated CLI, ask the selected provider for topic IDs only."""
    root = Path(run_dir).resolve()
    config, provider = _selected(root, expected)
    with _analyzer(provider) as module:
        rank = getattr(module, "review_topics", None)
        if not callable(rank):
            return []
        return _checked_topics(rank({**data, "project": Path(data["project"]),
                                     "runDir": root, "configDir": config}))


def review_topics(run_dir, project, requirements, files, diff):
    """Optional guidance can never stop or replace the independent review."""
    try:
        provider = selected(run_dir)[1]
        if not provider:
            return []
        # Builds freeze a brief. Standalone reviews freeze the brief and ticket together.
        request = requirements if isinstance(requirements, dict) else {"requirements": requirements}
        data = {"project": str(project), "changedFiles": sorted(files), "diff": diff[:160_000]}
        for field in ("requirements", "ticket"):
            value = request.get(field)
            data[field] = value if isinstance(value, str) else ""
        topics = _child(run_dir, provider, "topics", payload=data, timeout=30)
        _selected(run_dir, provider["checkId"])
        return _checked_topics(topics)
    except (OSError, ValueError, app_plugins.PluginError, subprocess.TimeoutExpired):
        return []


def _build(run_dir, checkout=None):
    meta = local.read(run_dir, "meta.json")
    repo = Path(checkout or Path.cwd()).resolve()
    participants = meta.get("repositories") if meta.get("repositoriesVersion") == 1 else None
    record = next((entry for entry in participants or [meta] if isinstance(entry, dict)
                   and Path(entry.get("repoPath") or entry.get("path") or "/").expanduser().resolve() == repo), None)
    if not record:
        raise local.ReviewError("The current folder is not a checkout of this run.")
    if Path(meta.get("repoPath") or "/").expanduser().resolve() == repo:
        record = {**meta, **record}
    base = record.get("buildBaseCommit")
    head = run_checks.commit(str(repo))
    if not head or not isinstance(base, str) or not re.fullmatch(r"(?:[0-9a-f]{40}|[0-9a-f]{64})", base):
        raise local.ReviewError("Review needs the build base and a clean committed checkout.")
    scope = {"head": head, "baseCommit": base, "repoPath": str(repo)}
    scope["digest"] = local.digest(local.encoded(scope))
    return scope, {}, record


def _standalone(run_dir):
    meta = local.active_meta(run_dir)
    state = meta["review"]
    if state.get("state") != "reviewing":
        raise local.ReviewError("Start another round to review new changes.")
    scope, _, new = local.scope(meta["repoPath"], state["baseRef"])
    if scope["digest"] != state.get("inputScopeDigest"):
        raise local.ReviewError("The checkout changed after the review started.")
    return scope, new, meta


class _Patches(dict):
    """Map paths to patches, keeping the frozen new-side blobs private to the reader."""

    def __init__(self):
        super().__init__()
        self.blobs = {}


def _diff(repo, *revisions):
    # lines() counts context by its leading space, including unchanged blank lines.
    data = local.git(repo, "-c", "diff.suppressBlankEmpty=false", "diff", "--no-ext-diff",
                     "--no-textconv", "--find-renames", "--no-color", "--submodule=short",
                     "--full-index", "--no-abbrev", "--raw", "-z", "--patch", "--unified=6",
                     *revisions, "--")
    changes = _Patches()
    if not data:
        return changes
    raw, _, patch = data.partition(b"\0\0")
    fields = iter(raw.split(b"\0"))
    patches = re.split(rb"(?m)(?=^diff --git )", patch)[1:]
    pos = 0
    for header in fields:
        _, mode, _, blob, status = header.split()
        name = next(fields, None)
        # A rename has two names but one patch. A type change has one name and two patches.
        if status.startswith((b"R", b"C")):
            name = next(fields, None)
        count = 2 if status == b"T" else 1
        if not name or pos + count > len(patches):
            raise local.ReviewError("Missing path or patch in the review diff.")
        path = os.fsdecode(name)
        changes[path] = b"".join(patches[pos:pos + count]).decode("utf-8", "replace")
        # A pure rename or chmod has no patch index line. Raw records always include the mode and ID.
        if mode in (b"100644", b"100755") and blob.strip(b"0"):
            changes.blobs[path] = blob.decode("ascii")
        pos += count
    if pos != len(patches):
        raise local.ReviewError("Could not match all changes to their files.")
    return changes


def new_patches(new):
    # Git uses LF alone. str.splitlines would introduce additions inside quoted text.
    return {name: ("Binary or symlink" if body is None else
                   "".join(difflib.unified_diff([], io.StringIO(body).readlines(), "/dev/null", json.dumps(name))))
            for name, body in new.items()}


def _layers(scope, new, build):
    # A working edit can undo something that will still ship in the branch or index.
    revisions = {"branch": (scope["baseCommit"], scope["head"])}
    if not build:
        revisions.update(staged=("--cached", scope["head"]), unstaged=())
    for layer, args in revisions.items():
        if scope.get("patchDigests", {}).get(layer) == local.digest(b""):
            continue
        changes = _diff(scope["repoPath"], *args)
        if changes:
            yield layer, changes
    if new:
        yield "untracked", new_patches(new)


def _header(patch):
    return patch.rsplit("\ndiff --git ", 1)[-1].partition("\n@@ ")[0]


def is_link(patch):
    return bool(re.search(r"(?m)^(?:new (?:file )?mode|index \S+) (?:120000|160000)$", _header(patch)))


# Orc's own server is over 2 MB. Stay well clear of it and still bound each read.
SOURCE_LIMIT = 8_000_000


def source_reader(repo, layer, changes, new):
    """Read the new side of this patch only. Bound source size and never follow links."""
    limit = SOURCE_LIMIT

    @functools.lru_cache(maxsize=1)
    def read(name):
        if name not in changes or Path(name).is_absolute() or ".." in Path(name).parts:
            raise local.ReviewError("Source must belong to the current review layer.")
        if is_link(changes[name]):
            return None
        if layer == "untracked":
            value = new.get(name)
            if value is not None and len(value) <= limit:
                data = value.encode("utf-8")
                return data if len(data) <= limit else None
            return None
        if layer == "unstaged":
            path = repo / name
            if (not path.is_symlink() and path.resolve().is_relative_to(repo)
                    and path.is_file() and path.stat().st_size <= limit):
                return path.read_bytes()
            return None
        blob = changes.blobs.get(name)
        if not blob:
            return None
        args = ("-c", "protocol.allow=never", "cat-file")
        if int(local.git(repo, *args, "-s", blob)) <= limit:
            return local.git(repo, *args, "blob", blob)
        return None

    return read


def lines(patch, *, side="new"):
    """Yield (line number, changed, text) on one side of each unified hunk."""
    if side not in ("old", "new"):
        raise ValueError("Choose the old or new side of the diff.")
    marker = "-" if side == "old" else "+"
    number = None
    for line in patch.split("\n"):
        if line.startswith("diff --git "):
            number = None
        elif line.startswith("@@ "):
            match = re.match(r"@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@", line)
            number = int(match[1 if side == "old" else 2]) if match else None
        elif number is not None and line.startswith((marker, " ")):
            yield number, line.startswith(marker), line[1:]
            number += 1


FINDING_FIELDS = ("title", "file", "line", "evidence", "blocking", "fix")


def _evidence(item):
    evidence = tuple(item[field] for field in FINDING_FIELDS)
    # Preserve existing new-side IDs but never merge a removal with its replacement.
    return evidence + ("old",) if item.get("side") == "old" else evidence


def _combine(findings, independent):
    """Keep the independent IDs for publication. Leave disputed findings for the reviewer."""
    seen = {_evidence(item) for item in independent}
    return independent + [item for item in findings if _evidence(item) not in seen]


def _layer_details(result, changes):
    summary = result.get("summary")
    local.nonempty(summary, "review summary")
    focus = result.get("focus", [])
    if not isinstance(focus, list) or len(focus) > 3:
        raise local.ReviewError("A reviewer can suggest up to three follow-up checks.")
    for check in focus:
        local.nonempty(check, "review focus")
    incomplete = result.get("incomplete", [])
    if not isinstance(incomplete, list) or any(not isinstance(p, str) or p not in changes for p in incomplete):
        raise local.ReviewError("Incomplete review paths must belong to this change.")
    return summary, focus, incomplete


def _checked_finding(item, changes, hunks):
    if not isinstance(item, dict) or not isinstance(item.get("file"), str) or item["file"] not in changes:
        raise local.ReviewError("A finding does not point to a changed file.")
    finding = {k: item.get(k) for k in FINDING_FIELDS}
    path, side = finding["file"], item.get("side", "new")
    if side not in ("old", "new"):
        raise local.ReviewError("A finding must identify the old or new side of the diff.")
    key = path, side
    if key not in hunks:
        hunks[key] = {n: changed for n, changed, _ in lines(changes[path], side=side)}
    if type(finding["line"]) is not int or finding["line"] not in hunks[key]:
        raise local.ReviewError("A finding points outside the reviewed hunks.")
    if side == "old":
        if not hunks[key][finding["line"]]:
            raise local.ReviewError("An old-side finding must point to a removed line.")
        finding["side"] = side
    elif finding["blocking"] and not hunks[key][finding["line"]]:
        raise local.ReviewError("A new-side blocking finding must point to an added line.")
    local.validate_finding_details(finding, "open")
    return finding


def _layer_report(layer, changes, result, provider, scope):
    """Only accept evidence. A package cannot manufacture a check or override a blocker."""
    if not isinstance(result, dict) or not isinstance(result.get("findings"), list):
        raise local.ReviewError("The reviewer did not return a list of findings.")
    findings = {}
    hunks = {}
    error = None
    for item in result["findings"]:
        try:
            finding = _checked_finding(item, changes, hunks)
        except local.ReviewError as exc:
            error = exc
            continue
        evidence = _evidence(finding)
        if evidence not in findings:
            key = local.digest(local.encoded([layer, evidence]))
            findings[evidence] = {**finding, "id": "review-" + key[:16], "layer": layer}
    try:
        summary, focus, incomplete = _layer_details(result, changes)
    except local.ReviewError as exc:
        error = exc
    if error is not None:
        if not findings:
            raise error
        # Discard unsupported claims, but keep every independently validated blocker.
        summary, focus, incomplete = "Some reviewer evidence was invalid.", [], list(changes)
    report = {"source": "inline", "role": "review", "model": provider["name"], "layer": layer,
              "coverage": "semantic" if not incomplete and result.get("coverage") == "semantic" else "checks",
              "incomplete": list(dict.fromkeys(incomplete)),
              "scopeDigest": scope["digest"], "summary": summary, "focus": list(focus)}
    return list(findings.values()), report


def _candidate(layers, scope, independent=None):
    findings, reports = [], []
    for issues, report in layers:
        findings.extend(issues)
        reports.append(report)
    if not reports:
        raise local.ReviewError("No changes to review.")
    summary = reports[0]["summary"]
    multiple = len(reports) > 1
    if independent is not None:
        reports.append({"source": "inline", "role": "independent", "model": independent["model"],
                        "scopeDigest": scope["digest"], "summary": independent["summary"],
                        "focus": [REVIEW_QUESTIONS[t] for t in _checked_topics(independent.get("reviewTopics"))]})
        findings = _combine(findings, independent["findings"])
    if multiple or independent is not None:
        blockers = sum(item["blocking"] for item in findings)
        summary = "Combined findings — %d blocking, %d advisory." % (blockers, len(findings) - blockers)
    if multiple:
        for item in findings:
            if item.get("layer"):
                item["evidence"] = item["layer"].capitalize() + " change. " + item["evidence"]
    return {"schemaVersion": 1, "scopeDigest": scope["digest"], "findings": findings, "checks": [],
            "reports": reports,
            "verdict": {"ship": not any(f["blocking"] for f in findings), "summary": summary}}


def _review_layers(request, provider, scope, new, build):
    for layer, changes in _layers(scope, new, build):
        read = source_reader(request["repo"], layer, changes, new)
        try:
            with _analyzer(provider) as module:
                result = module.review({**request, "layer": layer, "changes": dict(changes), "readSource": read})
            # Validate and copy this layer before the provider can reuse its buffers.
            reviewed = _layer_report(layer, changes, result, provider, scope)
        except local.ReviewError as exc:
            if build:
                raise
            # An invalid or unsupported layer needs manual review. Keep other layers' evidence.
            incomplete = {"summary": str(exc), "incomplete": list(changes), "findings": []}
            reviewed = _layer_report(layer, changes, incomplete, provider, scope)
        yield reviewed


def _report_path(provider, scope):
    return "review/%s-%s.json" % (provider["checkId"], scope["digest"][:16])


def evaluate(run_dir, *, build=False, expected=None):
    run_dir = Path(run_dir).resolve()
    config, provider = _selected(run_dir, expected)
    snapshot = _build if build else _standalone
    scope, new, record = snapshot(run_dir)
    request = {"mode": "build" if build else "review", "runDir": run_dir, "configDir": config,
               "project": Path(record.get("mainRepoPath") or scope["repoPath"]),
               "repo": Path(scope["repoPath"]), "head": scope["head"], "base": scope["baseCommit"]}
    independent = None if build else local.independent_report(run_dir, record["review"], scope["digest"])
    layers = _review_layers(request, provider, scope, new, build)
    candidate = _candidate(layers, scope, independent)
    _selected(run_dir, provider["checkId"])
    final = snapshot(run_dir)[0]
    candidate = local.validate_result(candidate, scope, final, "inline")
    # A confirmed blocker can fail a build. It cannot complete a standalone
    # review that still has uncovered files, even with an independent pass.
    incomplete = any(r.get("incomplete") for r in candidate["reports"])
    if incomplete and (not build or candidate["verdict"]["ship"]):
        del candidate["verdict"]
    elif not build and independent is None and any(r["coverage"] != "semantic" for r in candidate["reports"]):
        # A set of checks alone cannot stand in for the reviewer's judgment.
        del candidate["verdict"]
    path = _report_path(provider, scope)
    local.write(run_dir, path, candidate)
    return {"provider": provider["name"], "input": str(run_dir / path), "result": candidate}


def at_start(run_dir, response):
    """Supply a review draft, or supplemental evidence for the built-in reviewer."""
    try:
        provider = selected(run_dir)[1]
        if provider:
            draft = _child(run_dir, provider, "evaluate")
            if "verdict" not in draft["result"]:
                response["providerAdvice"] = draft
                response["next"] = ("Continue the built-in review of the full scope. Verify the supplemental "
                                    "findings in providerAdvice and include required checks before publication.")
                return response
            response["providerReview"] = draft
            response["next"] = ("Use providerReview in place of inline or delegated code review. Verify all "
                                "findings, including the independent pass when present. Keep each independent "
                                "ID, file and line. Dismiss a duplicate or ruled-out issue with a decision. "
                                "Try relevant suggestions, run required checks and update evidence and the "
                                "verdict before normal review publication.")
    except (OSError, ValueError, app_plugins.PluginError, subprocess.TimeoutExpired):
        response["next"] = "Local reviewer unavailable. Continue the built-in review."
    return response


def _receipt(path, result):
    return "Review record — %s (sha256 %s)" % (path, local.digest(local.encoded(result)))


def _blocking_summary(findings):
    blockers = [item for item in findings if item["blocking"]]
    if blockers:
        first = blockers[0]
        return "%d blocking. %s — %s" % (len(blockers), local.finding_location(first), first["title"])


def _incomplete_summary(names):
    more = " (+%d more)" % (len(names) - 1) if len(names) > 1 else ""
    return "Review incomplete. Could not analyze %s%s." % (json.dumps(names[0], ensure_ascii=False), more)


def completed_build(run_dir, check, log):
    """After the reviewer exits, confirm its recorded verdict before granting proof."""
    if not log.strip():
        return "skip", "Review incomplete. The reviewer exited without a report."
    try:
        provider = _selected(run_dir, check["reviewProvider"])[1]
        scope = _build(run_dir, check["checkout"])[0]
        path = _report_path(provider, scope)
        result = local.read(run_dir, path)
        if scope["head"] != check["head"] or _receipt(path, result) not in log.splitlines():
            return "skip", "Review incomplete. The record does not match this check."
        validated = local.validate_result(result, scope, scope, "inline")
        analysis, = validated["reports"]
        if analysis["model"] != provider["name"] or analysis.get("layer") != "branch":
            return "skip", "Review incomplete. The reviewer or scope changed."
        if not validated["verdict"]["ship"]:
            return "fail", _blocking_summary(validated["findings"]) or validated["verdict"]["summary"]
        if analysis.get("incomplete"):
            return "skip", _incomplete_summary(analysis["incomplete"])
        return "pass", validated["verdict"]["summary"]
    except (OSError, ValueError, app_plugins.PluginError, subprocess.TimeoutExpired, RecursionError):
        return "skip", "Review incomplete. No valid verdict for this checkout."


def build_check(run_dir, expected, output):
    """The project runner distinguishes a blocker (1) from an unavailable review (2)."""
    emit = functools.partial(print, file=output)
    try:
        report = evaluate(run_dir, build=True, expected=expected)
    except (OSError, ValueError, app_plugins.PluginError, subprocess.TimeoutExpired) as exc:
        emit("Review incomplete. " + str(exc))
        return 2
    result = report["result"]
    analysis = result["reports"][0]
    for check in analysis["focus"]:
        emit("Suggested check — " + check)
    for name in analysis["incomplete"]:
        emit("Review incomplete for " + json.dumps(name, ensure_ascii=False))
    for item in result["findings"]:
        emit(local._finding_line(item))
    emit(_receipt(Path(report["input"]).relative_to(Path(run_dir).resolve()).as_posix(), result))
    if "verdict" not in result:
        # The check's row shows the last line.
        emit(_incomplete_summary(analysis["incomplete"]))
        return 2
    emit(result["verdict"]["summary"])
    if blocking := _blocking_summary(result["findings"]):
        emit(blocking)
        return 1
    return 0
