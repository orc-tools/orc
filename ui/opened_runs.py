"""Runs another run opened for you (`orc-start-run`).

A run you ask to start other work opens it as a top-level run of its own, as
the composer would: a plan run (which also answers a plain question), a build
run, or a review of a pull request. Each opened run carries `openedByRun` in
its meta and a `related` link in `relationships.json`. This module reports
where each opened run has got to for `orc-start-run --list` and for the news
the opener gets (`deliver_opened_news` in serve.py), and checks for likely
duplicate active or queued runs before launching. The opener presses Start
work or Ship only when you ask it to in its Chat (`orc-run`).
"""
from __future__ import annotations

import os
import re

import run_order
import run_relationships
import staged_images

META_KEY = "openedByRun"
KINDS = ("plan", "build", "review")
SHIPPED_STATUSES = ("merged", "merged-to-parent", "complete")
SHIP_PHASES = ("ship", "ship-review")


def opened_by(meta):
    """The run that opened this one, or None."""
    opener = meta.get(META_KEY) if isinstance(meta, dict) else None
    return opener if run_relationships.valid_run_id(opener) else None


LINKED_KEY = "openedByLinked"


def opened_from(meta, peer, chat):
    """Whether chat `chat` on linked computer `peer` opened this run. None
    when the run was opened before Orc saved that."""
    mark = meta.get(LINKED_KEY)
    return (mark.get("peer"), mark.get("runId")) == (peer, chat) if isinstance(mark, dict) else None


def builds_by_plan(rows):
    """Index Start work launches once, preserving each plan's build order."""
    builds = {}
    for row in rows or ():
        if (isinstance(row, dict) and isinstance(row.get("sourceRunId"), str)
                and row.get("mode") != "orc-plan-session" and row.get("state") == "launched"
                and run_relationships.valid_run_id(row.get("childRunId"))):
            builds.setdefault(row["sourceRunId"], {})[row["childRunId"]] = None
    return builds


def pending_builds(rows):
    """Start work can still have steps queued without a child run ID."""
    for row in rows or ():
        if (isinstance(row, dict) and isinstance(row.get("sourceRunId"), str)
                and row.get("mode") != "orc-plan-session" and row.get("state") in ("waiting", "launching")):
            yield row


def _build_state(run_id, meta):
    status = "failed" if meta.get("launchFailure") else meta.get("status")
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


def plan_exceptions(plan, rows, meta_of):
    """Return obsolete missing builds and any unresolved launch failure."""
    rows = [r for r in rows or () if isinstance(r, dict) and r.get("sourceRunId") == plan
            and r.get("mode") != "orc-plan-session"]

    def status_of(run):
        return (meta_of(run) or {}).get("status")

    covered = set(run_relationships.plan_skips(rows, status_of))
    obsolete, failed = set(), False
    whole = unnumbered = False
    # Later launches can replace a failed attempt. An unrelated unnumbered
    # build cannot stand in for an explicitly numbered step.
    for row in reversed(sorted(rows, key=lambda r: r.get("requestedAt") or "")):
        steps = set(run_relationships.plan_row_steps(row))
        state, child = row.get("state"), row.get("childRunId")
        if run_relationships.plan_row_stands(row, status_of):
            whole |= bool(row.get("planWhole"))
            unnumbered |= not steps
            covered.update(steps)
        elif state == "failed":
            replaced = steps <= covered if steps else unnumbered
            if not whole and not replaced:
                failed = True
            covered.update(steps)
        elif state == "launched" and child and (whole or (steps and steps <= covered)):
            obsolete.add(child)
    return obsolete, failed


def progress(run_id, meta, launches, meta_of, *, pending=False, rows=()):
    """A plan includes all its builds and settles only when no steps are pending."""
    kind = kind_of(meta)
    builds, failed = [], False
    if kind == "plan":
        metadata = {child: meta_of(child) for child in launches.get(run_id, ())}
        obsolete, failed = plan_exceptions(run_id, rows, metadata.get)
        for build_id, build in metadata.items():
            if build_id not in obsolete and (build or {}).get("status") != "cancelled":
                builds.append(_build_state(build_id, build or {}))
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
        if own["status"] == "failed":
            stage = "failed"
        else:
            stage = "shipped" if own["shipped"] else "at-ship" if own["atShip"] else "building"
    elif pending:
        stage = "building"
    elif (builds or failed) and all(build["shipped"] or build["status"] == "failed" for build in builds):
        stage = "build-failed" if failed or any(not build["shipped"] for build in builds) else "shipped"
    elif builds:
        stage = "building"
    elif planning.get("state") == "complete":
        stage = "plan-ready"
    else:
        stage = "planning"
    return {"runId": run_id, "kind": kind, "title": meta.get("title") or run_id,
            "stage": stage, "phase": meta.get("phase"), "status": status, "builds": builds}


STAGES = {"plan-ready": "plan ready", "at-ship": "at Ship",
          "stopping": "stopping watch", "stopped": "watch stopped", "build-failed": "build failed", "merge-stopped": "merge stopped"}
WAITS_FOR_USER = ("plan-ready", "at-ship", "merge-stopped")


def overview(states):
    """One line for each opened run: where it is, and whether it is its turn."""
    lines = []
    for state in states:
        first, stage = state.get("mergeFirst"), state["stage"]
        turn = ("; " + run_order.sentence(first) if first
                else "; the user can take it on now" if stage in WAITS_FOR_USER else "")
        name = "“%s” (%s)" % (state["title"], state["runId"]) if state.get("title") else state["runId"]
        lines.append("- %s: %s%s" % (name, STAGES.get(stage, stage), turn))
    return "\n".join(lines)


PR_REF_RE = re.compile(r"https?://github\.com/([\w.-]+)/([\w.-]+)/pull/(\d+)", re.I)
_ATTACHMENT_LINE_RE = re.compile("^" + staged_images.LINE_START + r" [^\r\n]+\][ \t]*$", re.M)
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


def meaningful_tokens(text, *, exclude=None):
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
    if exclude:
        tokens.difference_update(exclude)
    return tokens


def repo_name_tokens(repo):
    """Meaningful tokens derived from a repository path or folder name."""
    if not isinstance(repo, str) or not repo.strip():
        return frozenset()
    name = os.path.basename(repo.strip().rstrip("/\\"))
    return frozenset(meaningful_tokens(name))


def match_candidate(item, candidate, *, repo_name=None):
    """Compare a candidate launch item against an active or queued run record.

    Returns ``{"score": float, "reason": str, "blocking": bool}`` when they
    overlap, else None. Only matching PR URLs and exact normalized prompt or
    title duplicates set ``blocking`` to True; symmetric containment and
    Jaccard keyword overlaps return non-blocking warnings.
    """
    if not isinstance(item, str) or not item.strip() or not isinstance(candidate, dict):
        return None
    cleaned_item = clean_prompt(item)
    cleaned_prompt = clean_prompt(candidate.get("prompt"))
    title = candidate.get("title") or ""

    item_prs = pr_refs(item)
    if item_prs:
        cand_prs = pr_refs(candidate.get("prUrl")) | pr_refs(title) | pr_refs(cleaned_prompt)
        if item_prs & cand_prs:
            return {"score": 1.0, "reason": "same pull request", "blocking": True}

    norm_item = normalize_text(cleaned_item)
    if norm_item:
        for target_raw in (title, cleaned_prompt):
            norm_target = normalize_text(target_raw)
            if norm_target and norm_item == norm_target:
                return {"score": 1.0, "reason": "matches active run", "blocking": True}

    excluded = repo_name_tokens(repo_name) | repo_name_tokens(
        candidate.get("repoName") or candidate.get("mainRepoPath") or candidate.get("repoPath")
    )
    item_text = PR_REF_RE.sub(" ", cleaned_item)
    item_tokens = meaningful_tokens(item_text, exclude=excluded)
    if not item_tokens:
        return None

    norm_item_fuzzy = normalize_text(item_text)
    if norm_item_fuzzy:
        for target_raw in (title, cleaned_prompt):
            norm_target = normalize_text(PR_REF_RE.sub(" ", target_raw))
            if not norm_target:
                continue
            shorter, longer = (
                (norm_item_fuzzy, norm_target) if len(norm_item_fuzzy) <= len(norm_target)
                else (norm_target, norm_item_fuzzy)
            )
            if len(shorter) >= 12 and shorter in longer and len(shorter) / len(longer) >= 0.5:
                shorter_tokens = meaningful_tokens(shorter, exclude=excluded)
                longer_tokens = meaningful_tokens(longer, exclude=excluded)
                if (len(shorter_tokens) >= 2 and longer_tokens
                        and len(shorter_tokens & longer_tokens) / len(shorter_tokens | longer_tokens) >= 0.5):
                    return {"score": 0.95, "reason": "matches active run", "blocking": False}

    best = None
    for target_raw in (title, cleaned_prompt):
        target_tokens = meaningful_tokens(PR_REF_RE.sub(" ", target_raw), exclude=excluded)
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
            if jaccard >= 0.4:
                score = round(jaccard, 2)
        if score is not None and (best is None or score > best["score"]):
            best = {
                "score": score,
                "reason": "overlapping terms: " + ", ".join(sorted(shared)[:4]),
                "blocking": False,
            }
    return best


def find_overlaps(items, candidates, *, limit=3, repo_name=None):
    """Find overlapping active/queued runs for each requested item."""
    overlaps = []
    for item in items or ():
        matches = []
        for candidate in candidates or ():
            hit = match_candidate(item, candidate, repo_name=repo_name)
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
                "blocking": bool(hit.get("blocking")),
            })
        if matches:
            matches.sort(key=lambda m: (-int(m["blocking"]), -m["score"], m["runId"]))
            overlaps.append({"item": item, "matches": matches[:limit]})
    return overlaps


def blocking_overlaps(overlaps):
    """Filter overlaps to exact duplicate prompts and matching PR URLs."""
    blocking = []
    for entry in overlaps or ():
        matches = [m for m in (entry.get("matches") or ()) if m.get("blocking")]
        if matches:
            blocking.append({"item": entry["item"], "matches": matches})
    return blocking


def format_overlap_error(overlaps, *, override="--allow-duplicate"):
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
        + ". Re-run with " + override + " to launch anyway."
    )
