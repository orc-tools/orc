"""Runs another run opened for you (`orc-start-run`).

A run you ask to start other work opens it as a run of its own, nested under
it, as the composer would: a plan run (which also answers a plain question),
a build run, or a review of a pull request. Each child carries
`openedByRun` in its meta. This module says where each child has got to, and
keeps `<config_dir>/opened-run-notes.json`: the notes already sent to the
opener, so a restart never sends one twice. The server delivers the notes
into the opener's Chat. The opener never presses Start work or Ship for you.
"""
from __future__ import annotations

import contextlib
import fcntl
import json
import os
import re
import tempfile

import run_relationships

STORE_NAME = "opened-run-notes.json"
META_KEY = "openedByRun"
KINDS = ("plan", "build", "review")
SHIPPED_STATUSES = ("merged", "merged-to-parent", "complete")
SHIP_PHASES = ("ship", "ship-review")
MAX_ENTRIES = 2000


def opened_by(meta):
    """The run that opened this one, or None."""
    opener = meta.get(META_KEY) if isinstance(meta, dict) else None
    return opener if run_relationships.valid_run_id(opener) else None


def builds_by_plan(rows):
    """Index Start work launches once, preserving each plan's build order."""
    builds = {}
    for row in rows or ():
        if (isinstance(row, dict) and isinstance(row.get("sourceRunId"), str)
                and row.get("mode") != "orc-plan-session" and row.get("state") == "launched"
                and run_relationships.valid_run_id(row.get("childRunId"))):
            builds.setdefault(row["sourceRunId"], {})[row["childRunId"]] = None
    return builds


def _build_state(run_id, meta):
    status = meta.get("status")
    return {"runId": run_id, "title": meta.get("title") or run_id,
            "phase": meta.get("phase"), "status": status,
            "atShip": meta.get("phase") in SHIP_PHASES and status in ("awaiting-gate", "escalated"),
            "shipped": status in SHIPPED_STATUSES}


def kind_of(meta):
    if meta.get("route") == "planning-session":
        return "plan"
    if meta.get("route") == "local-review":
        return "review"
    return "build"


def progress(run_id, meta, launches, meta_of):
    """Where one opened run has got to. `stage` is one of planning,
    plan-ready, building, at-ship, shipped, reviewing, reviewed, answered or
    cancelled. A plan lists the builds its Start work launched."""
    kind = kind_of(meta)
    builds = []
    if kind == "plan":
        for build_id in launches.get(run_id, ()):
            build = meta_of(build_id) or {}
            if isinstance(build, dict) and build.get("status") != "cancelled":
                builds.append(_build_state(build_id, build))
    status = meta.get("status")
    planning = meta.get("planning") if isinstance(meta.get("planning"), dict) else {}
    if meta.get("outcome") == "question":
        stage = "answered"
    elif status == "cancelled" and not builds:
        stage = "cancelled"
    elif kind == "review":
        stage = "reviewed" if status in ("awaiting-gate", "complete") else "reviewing"
    elif kind == "build":
        own = _build_state(run_id, meta)
        stage = "shipped" if own["shipped"] else "at-ship" if own["atShip"] else "building"
    elif builds and all(build["shipped"] for build in builds):
        stage = "shipped"
    elif builds:
        stage = "building"
    elif planning.get("state") == "complete":
        stage = "plan-ready"
    else:
        stage = "planning"
    return {"runId": run_id, "kind": kind, "title": meta.get("title") or run_id,
            "stage": stage, "phase": meta.get("phase"), "status": status, "builds": builds}


def events(state):
    """The notes one opened run's progress calls for, as (key, text) pairs.
    Keys are stable, so a note goes out once however often this is read."""
    title, stage, kind = state["title"], state["stage"], state["kind"]
    if stage == "answered":
        return [("answered", '"%s" is answered; its answer is on run %s.'
                 % (title, state["runId"]))]
    if kind == "review":
        return [("reviewed", 'The review "%s" is done; read it on run %s.'
                 % (title, state["runId"]))] if stage == "reviewed" else []
    if kind == "build":
        found = []
        if stage in ("at-ship", "shipped"):
            found.append(("ship", 'Run %s ("%s") is ready for the user\'s Ship review; '
                                  "do not ship it yourself." % (state["runId"], title)))
        if stage == "shipped":
            found.append(("shipped", 'Run %s ("%s") shipped.' % (state["runId"], title)))
        return found
    found = []
    if stage not in ("planning", "cancelled"):
        found.append(("ready", 'The plan "%s" is ready. It waits for the user to read it '
                               "and press Start work; do not start it yourself." % title))
    for build in state["builds"]:
        found.append(("build:" + build["runId"],
                      'Work on the plan "%s" started as run %s.' % (title, build["runId"])))
        if build["shipped"]:
            found.append(("shipped:" + build["runId"],
                          'Run %s, building the plan "%s", shipped.' % (build["runId"], title)))
    return found


def store_path(config_dir):
    return os.path.join(config_dir, STORE_NAME)


def _load(config_dir):
    try:
        with open(store_path(config_dir), encoding="utf-8") as handle:
            data = json.load(handle)
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


@contextlib.contextmanager
def _locked(config_dir):
    os.makedirs(config_dir, exist_ok=True)
    with open(store_path(config_dir) + ".lock", "a+") as handle:
        fcntl.flock(handle.fileno(), fcntl.LOCK_EX)
        yield


def sent_by_run(config_dir):
    """One read for a notification sweep. Writers always reload under the lock."""
    return {run_id: {key for key in keys if isinstance(key, str)}
            for run_id, keys in _load(config_dir).items()
            if isinstance(keys, list)}


def sent(config_dir, run_id):
    return sent_by_run(config_dir).get(run_id, set())


def mark_sent(config_dir, run_id, keys):
    """Record notes as sent for `run_id`, atomically."""
    with _locked(config_dir):
        data = _load(config_dir)
        current = data.get(run_id) if isinstance(data.get(run_id), list) else []
        data[run_id] = current + [key for key in keys if key not in current]
        if len(data) > MAX_ENTRIES:
            for stale in list(data)[:len(data) - MAX_ENTRIES]:
                data.pop(stale, None)
        fd, tmp = tempfile.mkstemp(dir=config_dir, prefix=".opened-run-notes.")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as handle:
                json.dump(data, handle, indent=2, sort_keys=True)
            os.replace(tmp, store_path(config_dir))
        except BaseException:
            with contextlib.suppress(OSError):
                os.unlink(tmp)
            raise


PR_REF_RE = re.compile(r"https?://github\.com/([\w.-]+)/([\w.-]+)/pull/(\d+)", re.I)
_ATTACHMENT_LINE_RE = re.compile(r"^\[(?:Image|Video) attachment: [^\r\n]+\][ \t]*$", re.M)
_TIME_LIMIT_RE = re.compile(r"\n\nTime limit: finish within [^\n]+\.\Z")
_OPENED_BOILERPLATE_RE = re.compile(r'\n\nRun [A-Za-z0-9][A-Za-z0-9._-]* \(".*', re.S)
_SLASH_CMD_RE = re.compile(r"^\s*[/$]orc(?::run|-plan|-plan-session|-review)?(?:\s+|$)", re.I)
_STOP_WORDS = frozenset({
    "a", "an", "and", "are", "as", "at", "be", "by", "can", "do", "for", "from",
    "has", "have", "how", "if", "in", "into", "is", "it", "its", "no", "not",
    "of", "on", "or", "our", "out", "so", "that", "the", "their", "them", "then",
    "there", "these", "they", "this", "to", "up", "us", "was", "we", "were",
    "what", "when", "where", "which", "who", "why", "will", "with", "you", "your",
    "add", "build", "change", "changes", "check", "create", "fix", "implement",
    "issue", "make", "new", "plan", "refactor", "remove", "review", "run",
    "runs", "task", "update", "use", "using", "work",
})


def clean_prompt(text):
    """Strip Orc-added attachments, deadlines, child boilerplate, and slash commands."""
    if not isinstance(text, str):
        return ""
    cleaned = _TIME_LIMIT_RE.sub("", text)
    cleaned = _ATTACHMENT_LINE_RE.sub("", cleaned)
    cleaned = _OPENED_BOILERPLATE_RE.sub("", cleaned)
    cleaned = _SLASH_CMD_RE.sub("", cleaned)
    return " ".join(cleaned.split())


def pr_refs(text):
    """Normalized ``owner/repo#number`` pull request references found in text."""
    if not isinstance(text, str) or not text:
        return set()
    return {
        "%s/%s#%s" % (owner.lower(), repo.lower(), number)
        for owner, repo, number in PR_REF_RE.findall(text)
    }


def normalize_text(text):
    """Lowercase alphanumeric-only whitespace-collapsed text for exact/containment checks."""
    if not isinstance(text, str) or not text:
        return ""
    return re.sub(r"[^a-z0-9]+", " ", text.lower()).strip()


def meaningful_tokens(text):
    """Significant word tokens and hyphenated identifiers from text."""
    if not isinstance(text, str) or not text:
        return set()
    lowered = text.lower()
    tokens = {
        tok for tok in re.findall(r"[a-z0-9]+", lowered)
        if len(tok) >= 2 and tok not in _STOP_WORDS
    }
    for compound in re.findall(r"[a-z0-9]+(?:-[a-z0-9]+)+", lowered):
        parts = compound.split("-")
        if any(part not in _STOP_WORDS for part in parts):
            tokens.add(compound)
    return tokens


def match_candidate(item, candidate):
    """Compare a candidate launch item against an active or queued run record.

    Returns ``{"score": float, "reason": str}`` when they overlap, else None.
    """
    if not isinstance(item, str) or not item.strip() or not isinstance(candidate, dict):
        return None
    cleaned_prompt = clean_prompt(candidate.get("prompt"))
    title = candidate.get("title") or ""

    item_prs = pr_refs(item)
    if item_prs:
        cand_prs = pr_refs(candidate.get("prUrl")) | pr_refs(title) | pr_refs(cleaned_prompt)
        if item_prs & cand_prs:
            return {"score": 1.0, "reason": "same pull request"}

    norm_item = normalize_text(item)
    if norm_item:
        for target_raw in (title, cleaned_prompt):
            norm_target = normalize_text(target_raw)
            if not norm_target:
                continue
            if norm_item == norm_target:
                return {"score": 1.0, "reason": "matches active run"}
            shorter, longer = (norm_item, norm_target) if len(norm_item) <= len(norm_target) else (norm_target, norm_item)
            if len(shorter) >= 12 and shorter in longer and len(meaningful_tokens(shorter)) >= 2:
                return {"score": 0.95, "reason": "matches active run"}

    item_tokens = meaningful_tokens(item)
    if not item_tokens:
        return None
    best = None
    for target_raw in (title, cleaned_prompt):
        target_tokens = meaningful_tokens(target_raw)
        if not target_tokens:
            continue
        shared = item_tokens & target_tokens
        if not shared:
            continue
        score = None
        if len(item_tokens) == 1 and len(target_tokens) == 1 and len(next(iter(shared))) >= 4:
            score = 0.85
        elif len(shared) >= 2:
            jaccard = len(shared) / len(item_tokens | target_tokens)
            overlap = len(shared) / min(len(item_tokens), len(target_tokens))
            if jaccard >= 0.4 or (overlap >= 0.65 and len(shared) >= 3) or (overlap >= 0.75 and len(shared) >= 2):
                score = round(max(jaccard, overlap * 0.85), 2)
        if score is not None and (best is None or score > best["score"]):
            best = {
                "score": score,
                "reason": "overlapping terms: " + ", ".join(sorted(shared)[:4]),
            }
    return best


def find_overlaps(items, candidates, *, limit=3):
    """Find overlapping active/queued runs for each requested item."""
    overlaps = []
    for item in items or ():
        matches = []
        for candidate in candidates or ():
            hit = match_candidate(item, candidate)
            if not hit:
                continue
            matches.append({
                "runId": candidate["runId"],
                "title": candidate.get("title") or candidate["runId"],
                "state": candidate.get("state") or candidate.get("status") or "running",
                "status": candidate.get("status"),
                "phase": candidate.get("phase"),
                "score": hit["score"],
                "reason": hit["reason"],
            })
        if matches:
            matches.sort(key=lambda m: (-m["score"], m["runId"]))
            overlaps.append({"item": item, "matches": matches[:limit]})
    return overlaps


def format_overlap_error(overlaps):
    """Human-readable 409 error message describing overlapping active/queued runs."""
    parts = []
    for entry in overlaps or ():
        item_label = entry.get("item") or ""
        if len(item_label) > 60:
            item_label = item_label[:59].rstrip() + "…"
        match_desc = "; ".join(
            '%s ("%s", %s — %s)' % (m["runId"], m["title"], m["state"], m["reason"])
            for m in entry.get("matches") or ()
        )
        parts.append('"%s" overlaps %s' % (item_label, match_desc))
    return (
        "Possible duplicate or overlapping run: "
        + "; ".join(parts)
        + ". Re-run with --allow-duplicate to launch anyway."
    )
