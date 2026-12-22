"""Build agent's database review. The server can request a fix, only Build edits."""
import json
from pathlib import Path
import re
import shlex
import subprocess

from delivery_record import DeliveryError, meta_lock
from deployment import SHA, _participant_main_repo, digest, git, participants
import project_settings
import run_checks

LABEL = "Database performance"
STALE = "Review unavailable or out of date. Repeat the database review on a clean commit."
ERRORS = (OSError, ValueError, TypeError, KeyError, subprocess.SubprocessError, RecursionError)
TOKEN = re.compile("[0-9a-f]{64}")


def _key(pid):
    return "database-review-" + digest(pid.encode())[:12]


def _identity(entry):
    pid, repo, base, _ = entry
    head = run_checks.repo_clean_head(repo, include_untracked=True, timeout=4)
    if not head or not SHA.fullmatch(base):
        raise run_checks.CheckError(STALE)
    return dict(participant=pid, base=base, head=head)


def _text(item, field, limit=500):
    value = item.get(field)
    if not isinstance(value, str) or not value.strip() or len(value) > limit:
        raise run_checks.CheckError(f"Give {field} in 1–{limit} characters.")
    return " ".join(value.split())


def _finding(raw):
    if not isinstance(raw, dict):
        raise run_checks.CheckError("Expected a database finding.")
    path = raw.get("path")
    if (not isinstance(path, str) or not re.fullmatch(r"[\w./@+-]{1,250}", path)
            or any(not part or part.startswith(".") for part in path.split("/"))):
        raise run_checks.CheckError("Use a relative source file in this change.")
    line = raw.get("line")
    if type(line) is not int or line < 1:
        raise run_checks.CheckError("Give a positive source line.")
    result = dict(path=path, line=line, title=_text(raw, "title", 100),
                  reason=_text(raw, "reason"), evidence=_text(raw, "evidence"),
                  fix=_text(raw, "fix"), tradeoff=_text(raw, "tradeoff"))
    if "queries" in raw:
        counts = raw["queries"]
        if not isinstance(counts, dict) or counts.get("kind") not in ("measured", "estimated"):
            raise run_checks.CheckError("Label query counts measured or estimated.")
        result["queries"] = {"kind": counts["kind"]}
        for field in ("current", "proposed"):
            count = counts.get(field)
            if type(count) is not int or not 0 <= count <= 10**10:
                raise run_checks.CheckError("Give both query counts or omit queries.")
            result["queries"][field] = count
    if "before" in raw or "after" in raw:
        for field in ("before", "after"):
            value = raw.get(field)
            if (not isinstance(value, str) or not value.strip() or len(value) > 4000 or
                    value.endswith("\n") or any(ord(c) < 32 and c not in "\n\t" for c in value)):
                raise run_checks.CheckError("Give exact before and after lines without a final newline.")
            result[field] = value
        if result["before"] == result["after"]:
            raise run_checks.CheckError("The proposed fix changes nothing.")
    return result


def _patch(repo, identity, item):
    """Regenerate a single hunk from a tracked file. Never accept patch headers."""
    path = item["path"]
    head = identity["head"]
    name = git(repo, "--literal-pathspecs", "diff", "--name-only", "-z", "--no-ext-diff",
               identity["base"], head, "--", path)
    if name != path.encode() + b"\0":
        raise run_checks.CheckError("The finding must reference a file changed in this PR.")
    target = Path(repo) / path
    if (target.resolve() != Path(repo).resolve() / path or not target.is_file()
            or target.stat().st_size > 2_000_000):
        raise run_checks.CheckError("Choose a regular source file under 2 MB.")
    source = git(repo, "cat-file", "blob", head + ":" + path)
    if b"\0" in source or source != target.read_bytes():
        raise run_checks.CheckError(STALE)
    lines = source.decode().splitlines(keepends=True)
    start = item["line"] - 1
    if start >= len(lines):
        raise run_checks.CheckError("The finding is outside the file.")
    if "before" not in item:
        return
    old = item["before"].split("\n")
    end = start + len(old)
    if [s.rstrip("\n") for s in lines[start:end]] != old or not source.endswith(b"\n"):
        raise run_checks.CheckError("The preview must match complete source lines at the specified location.")
    updated = [s + "\n" for s in item["after"].split("\n")]
    prefix, suffix = lines[max(0, start - 3):start], lines[end:end + 3]
    first = start - len(prefix) + 1
    context = len(prefix) + len(suffix)
    header = (f"--- a/{path}\n+++ b/{path}\n"
              f"@@ -{first},{context + len(old)} +{first},{context + len(updated)} @@\n")
    groups = [(" ", prefix), ("-", lines[start:end]), ("+", updated), (" ", suffix)]
    return header + "".join(mark + line for mark, group in groups for line in group)


def _token(identity, item):
    return digest(json.dumps([identity, item], sort_keys=True).encode())


def _summary(data):
    n = len(data["findings"])
    if not n:
        return "pass", "Code review found no new database risks."
    return "skip", f"{n} database risk{'s' if n != 1 else ''} to review. Verify the cost before rollout."


def record(folder, pid=None, report=None):
    entries = list(participants(folder))
    matching = [p for p in entries if not pid or p[0] == pid]
    if len(matching) != 1:
        raise run_checks.CheckError("Select one registered checkout with --participant.")
    entry = matching[0]
    main_repo = _participant_main_repo(folder, entry[0], entry[1])
    if not project_settings.is_check_enabled(entry[1], "database-review", main_repo=main_repo):
        existing = next((r for r in run_checks.checks(str(folder)) if r["id"] == _key(entry[0])), None)
        if existing:
            run_checks.remove(str(folder), _key(entry[0]))
        return {
            "skipped": True,
            "check": "database-review",
            "participant": entry[0],
            "reason": "Database performance review is opt-in. Enable it via .orc.json checks.include database-review.",
        }
    identity = _identity(entry)
    if report is None:
        return identity
    if not isinstance(report, dict) or any(report.get(k) != v for k, v in identity.items()):
        raise run_checks.CheckError(STALE)
    raw = report.get("findings")
    if not isinstance(raw, list) or len(raw) > 8:
        raise run_checks.CheckError("Give a findings list with at most eight entries.")
    findings = [_finding(r) for r in raw]
    for item in findings:
        _patch(entry[1], identity, item)
    if identity != _identity(entry):
        raise run_checks.CheckError(STALE)
    data = dict(identity=identity, findings=findings)
    encoded = json.dumps(data, sort_keys=True).encode()
    filename = "database-" + digest(encoded) + ".json"
    path = Path(folder) / filename
    try:
        with path.open("xb") as handle:
            handle.write(encoded)
    except FileExistsError:
        if path.is_symlink() or not path.is_file() or path.stat().st_size != len(encoded) or path.read_bytes() != encoded:
            raise run_checks.CheckError("The saved database review was modified.") from None
    status, detail = _summary(data)
    return run_checks.report(str(folder), _key(entry[0]), status, label=LABEL,
                             detail=detail, artifact=filename)


def _read(folder, row):
    entry = next((p for p in participants(folder) if _key(p[0]) == row["id"]), None)
    name = row.get("artifact", "")
    if not entry or not re.fullmatch(r"database-[a-f0-9]{64}\.json", name):
        raise run_checks.CheckError(STALE)
    path = Path(folder) / name
    if path.is_symlink() or not path.is_file() or path.stat().st_size > 1_000_000:
        raise run_checks.CheckError(STALE)
    raw = path.read_bytes()
    data = json.loads(raw)
    if (name != "database-" + digest(raw) + ".json" or not isinstance(data, dict)
            or data.get("identity") != _identity(entry)
            or not isinstance(data.get("findings"), list) or len(data["findings"]) > 8):
        raise run_checks.CheckError(STALE)
    data["findings"] = [_finding(item) for item in data["findings"]]
    return entry, data


def decorate(folder, row, *, panel):
    try:
        entry, data = _read(folder, row)
        row["status"], row["detail"] = _summary(data)
        row.pop("artifact", None)
        if panel and data["findings"]:
            identity = data["identity"]
            findings = [dict(item, token=_token(identity, item)) for item in data["findings"]]
            row["database"] = dict(participant=entry[0], findings=findings)
    except ERRORS:
        row.update(status="skip", detail=STALE)
        row.pop("artifact", None)


def _proposal(folder, token, *, held=False):
    meta = run_checks.read_object(folder)
    status = "escalated" if held else "awaiting-gate"
    if (meta.get("phase") != "ship-review" or meta.get("status") != status
            or meta.get("route") not in (None, "minimal-shell") or meta.get("outcome")
            or meta.get("mergeConflict") or meta.get("mergeMainTransaction")
            or (held and not meta.get("shipHold")) or not isinstance(token, str)
            or not TOKEN.fullmatch(token)):
        raise run_checks.CheckError("This fix needs a current local Ship review.")
    authority = run_checks.read_object(folder, "delivery-authority.json")
    for row in run_checks.checks(folder):
        if not row["id"].startswith("database-review-"):
            continue
        entry, data = _read(folder, row)
        identity = data["identity"]
        if not any(p.get("participantId") == entry[0] and p.get("head") == identity["head"]
                   and p.get("base") == identity["base"] and p.get("repoPath") == str(Path(entry[1]).resolve())
                   for p in authority.get("participants", [])
                   if isinstance(p, dict)):
            continue
        for item in data["findings"]:
            if "before" in item and _token(identity, item) == token:
                return entry[1], _patch(entry[1], identity, item)
    raise run_checks.CheckError(STALE)


def request(folder, token):
    """Chat gets a fixed instruction and identifier, never text supplied by a report."""
    try:
        _proposal(folder, token)
    except ERRORS:
        raise run_checks.CheckError(STALE) from None
    arg = "--run-dir " + shlex.quote(str(folder))
    return (
        f"Apply the database fix I previewed in this run. Hold Ship with "
        f"\x60orc-ship-hold {arg} --reason 'Apply database fix and reverify'\x60, then run "
        f"\x60orc-check database {arg} --apply {token}\x60. Stop on a stale or refused patch. "
        "Inspect the change and commit only the approved fix. Follow skills/_shared/database-review.md "
        "from Orc to record a fresh database review on the new head "
        "and compare performance on disposable fixtures where available. Update the PR description. "
        f"Run \x60orc-delivery-authority reverify {arg}\x60 to repeat verification and return to manual Ship review. "
        "Do not deliver."
    )


def apply(folder, token):
    folder = Path(folder)
    try:
        with meta_lock(folder.parent, run_checks.read_object(folder)):
            repo, patch = _proposal(folder, token, held=True)
            subprocess.run(["git", "-C", repo, "apply", "--whitespace=nowarn", "-"],
                           input=patch.encode(), capture_output=True, check=True, timeout=8)
    except ERRORS + (DeliveryError,):
        raise run_checks.CheckError("Could not apply this exact fix. Refresh the review on a clean checkout.") from None
    return {"applied": token, "next": "Review the diff, commit it and rerun verification."}
