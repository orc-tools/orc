"""Auto-link follow-up checklist steps to runs that already exist.

A finished run's PR body ``Follow-up:`` items often describe work that is
already underway or queued in the same plan group (for example ``step 3 ...``)
or in another standing run. Instead of offering Start run or blocking Settle,
the checklist links directly to those runs and marks the step done while they
stand. If every linked run is cancelled or fails, or if the user unticks the
step, Start run returns.
"""
from __future__ import annotations

import functools
import os
import re

import manual_steps
import opened_runs
import run_relationships

DONE_BY_EXISTING = "existing-run"
PLAN_SIBLING_MIN_SCORE = 0.45
SAME_PROJECT_MIN_SCORE = 0.65
MAX_STEP_RANGE = 20

_STEP_CLAUSE_RE = re.compile(
    r"\bsteps?\s+("
    r"\d+(?:\s*(?:[-–—]|\bto\b)\s*\d+)?"
    r"(?:\s*(?:,?\s*(?:\band\b|&)|,|/)\s*(?:steps?\s+)?\d+(?:\s*(?:[-–—]|\bto\b)\s*\d+)?)*"
    r")",
    re.I,
)
_STEP_PART_RE = re.compile(r"(\d+)(?:\s*(?:[-–—]|\bto\b)\s*(\d+))?", re.I)
_RUN_TOKEN_STRIP = "`'\"()[]{}.,;:!#"


def is_standing_meta(meta, *, allow_question=False):
    """True when a run exists, is not cancelled/failed/worker/retired."""
    if not isinstance(meta, dict) or not meta:
        return False
    if meta.get("status") == "cancelled" or meta.get("launchFailure"):
        return False
    if meta.get("route") == "orchestration-worker":
        return False
    if run_relationships.retired_lifecycle(meta):
        return False
    if not allow_question and meta.get("outcome") == "question" and meta.get("phase") == "done":
        return False
    return True


@functools.lru_cache(maxsize=2048)
def _realpath(raw):
    return os.path.realpath(os.path.expanduser(raw))


def _canonical_project(meta):
    if not isinstance(meta, dict) or meta.get("noProject"):
        return None
    raw = meta.get("mainRepoPath") or meta.get("repoPath")
    if not isinstance(raw, str) or not raw.strip():
        return None
    return _realpath(raw)


def build_project_index(metas):
    """Group standing non-question runs by canonical project path once per scan."""
    by_repo = {}
    for cid, cmeta in (metas or {}).items():
        if not is_standing_meta(cmeta, allow_question=False):
            continue
        repo = _canonical_project(cmeta)
        if repo:
            by_repo.setdefault(repo, []).append((cid, cmeta))
    return by_repo


def referenced_step_numbers(text):
    """Extract referenced 1-based plan step numbers from follow-up text."""
    if not isinstance(text, str) or not text:
        return []
    found = []
    seen = set()
    for clause in _STEP_CLAUSE_RE.finditer(text):
        for part in _STEP_PART_RE.finditer(clause.group(1)):
            start = int(part.group(1))
            end = int(part.group(2)) if part.group(2) is not None else start
            if start < 1:
                continue
            if part.group(2) is not None and (end < start or end - start > MAX_STEP_RANGE):
                numbers = [start] if end < start else [start, end]
            else:
                numbers = list(range(start, end + 1))
            for number in numbers:
                if number not in seen:
                    seen.add(number)
                    found.append(number)
    return found


def _waiting_label(row):
    if row.get("state") == "launching":
        return "Starting"
    waits = [n for n in (row.get("waitsOn") or ()) if type(n) is int and n >= 1]
    if not waits:
        return "Waiting"
    if len(waits) == 1:
        return "Waiting on step %d" % waits[0]
    if len(waits) == 2:
        return "Waiting on steps %d and %d" % (waits[0], waits[1])
    return "Waiting on steps %s and %d" % (", ".join(str(n) for n in waits[:-1]), waits[-1])


def _step_text(step):
    base = (step.get("task") or step.get("title") or "").strip()
    detail = (step.get("detail") or "").strip()
    if detail and detail.casefold() not in base.casefold():
        return "%s %s" % (base, detail)
    return base


def _dedupe_runs(entries):
    seen = set()
    result = []
    for entry in entries:
        rid = entry.get("id")
        if not rid or rid in seen:
            continue
        seen.add(rid)
        result.append(entry)
    return result


def _dedupe_waiting(entries):
    seen = set()
    result = []
    for entry in entries:
        key = (entry.get("planId"), entry.get("step"))
        if key in seen:
            continue
        seen.add(key)
        result.append(entry)
    return result


def _match_plan_siblings(run_id, task, rel_children, metas, read_prompt):
    """Match a follow-up against sibling steps in the same plan group."""
    own_rows = [
        row for row in (rel_children or ())
        if isinstance(row, dict)
        and row.get("childRunId") == run_id
        and type(row.get("planStep")) is int
        and run_relationships.valid_run_id(row.get("sourceRunId"))
    ]
    if not own_rows:
        return [], [], set()

    plan_root_ids = {row["sourceRunId"] for row in own_rows}
    referenced = referenced_step_numbers(task)

    for own in own_rows:
        plan_id = own["sourceRunId"]
        own_step = own["planStep"]
        own_repo = (own.get("planRepo") or "").strip()

        by_step = {}
        for row in rel_children or ():
            if (isinstance(row, dict)
                    and row.get("sourceRunId") == plan_id
                    and type(row.get("planStep")) is int
                    and row.get("childRunId") != run_id):
                # A run that builds one repository's steps answers to each.
                for step in run_relationships.plan_row_steps(row):
                    if step != own_step:
                        by_step.setdefault(step, []).append(row)
        if not by_step:
            continue

        step_entries = {}
        for step_num, srows in sorted(by_step.items()):
            launched = []
            seen_ids = set()
            for row in srows:
                cid = row.get("childRunId")
                if (row.get("state") in ("launched", "launching")
                        and isinstance(cid, str) and cid not in seen_ids
                        and is_standing_meta(metas.get(cid), allow_question=True)):
                    seen_ids.add(cid)
                    cmeta = metas.get(cid) or {}
                    launched.append({
                        "id": cid,
                        "title": cmeta.get("title") or row.get("planStepTitle") or cid,
                    })
            waiting = None
            if not launched:
                for row in reversed(srows):
                    if row.get("state") in ("waiting", "launching"):
                        waiting = {
                            "planId": plan_id,
                            "step": step_num,
                            "title": row.get("planStepTitle") or ("Step %d" % step_num),
                            "repo": row.get("planRepo") or "",
                            "state": row.get("state"),
                            "waitsOn": [n for n in (row.get("waitsOn") or ()) if type(n) is int],
                            "label": _waiting_label(row),
                        }
                        break
            step_entries[step_num] = {
                "launched": launched,
                "waiting": waiting,
                "rows": srows,
                "standing": bool(launched or waiting),
            }

        # 1a. Explicit step numbers (e.g. "step 3", "steps 3-5").
        known = [n for n in referenced if n != own_step and n in step_entries]
        if known:
            if not all(step_entries[n]["standing"] for n in known):
                return [], [], plan_root_ids
            matched_runs = _dedupe_runs(
                entry for n in known for entry in step_entries[n]["launched"]
            )
            matched_waiting = _dedupe_waiting(
                step_entries[n]["waiting"] for n in known if step_entries[n]["waiting"]
            )
            return matched_runs, matched_waiting, plan_root_ids

        # 1b. Sibling title / prompt overlap.
        best_score = 0.0
        best_steps = []
        for step_num, info in step_entries.items():
            if not info["standing"]:
                continue
            step_score = 0.0
            for entry in info["launched"]:
                cid = entry["id"]
                cmeta = metas.get(cid) or {}
                hit = opened_runs.match_candidate(task, {
                    "title": entry["title"],
                    "prompt": read_prompt(cid),
                    "prUrl": cmeta.get("prUrl"),
                })
                if hit and hit["score"] > step_score:
                    step_score = hit["score"]
            for row in info["rows"]:
                step_title = row.get("planStepTitle") or ""
                if step_title:
                    hit = opened_runs.match_candidate(task, {
                        "title": step_title,
                        "prompt": step_title,
                    })
                    if hit and hit["score"] > step_score:
                        step_score = hit["score"]
            if step_score >= PLAN_SIBLING_MIN_SCORE:
                if step_score > best_score:
                    best_score = step_score
                    best_steps = [step_num]
                elif step_score == best_score:
                    best_steps.append(step_num)

        if best_steps:
            matched_runs = _dedupe_runs(
                entry for n in best_steps for entry in step_entries[n]["launched"]
            )
            matched_waiting = _dedupe_waiting(
                step_entries[n]["waiting"] for n in best_steps if step_entries[n]["waiting"]
            )
            return matched_runs, matched_waiting, plan_root_ids

        # 1c. Unique sibling repository name mentioned in the follow-up.
        if own_repo:
            steps_by_repo = {}
            for step_num, info in step_entries.items():
                for row in info["rows"]:
                    repo_name = (row.get("planRepo") or "").strip()
                    if repo_name and repo_name.casefold() != own_repo.casefold():
                        steps_by_repo.setdefault(repo_name.casefold(), (repo_name, set()))[1].add(step_num)
            repo_hits = []
            for repo_name, step_nums in steps_by_repo.values():
                if len(step_nums) != 1:
                    continue
                only_step = next(iter(step_nums))
                if not step_entries[only_step]["standing"]:
                    continue
                pattern = r"(?<![A-Za-z0-9_-])" + re.escape(repo_name) + r"(?![A-Za-z0-9_-])"
                if re.search(pattern, task, re.I):
                    repo_hits.append(only_step)
            if repo_hits:
                matched_runs = _dedupe_runs(
                    entry for n in sorted(repo_hits) for entry in step_entries[n]["launched"]
                )
                matched_waiting = _dedupe_waiting(
                    step_entries[n]["waiting"] for n in sorted(repo_hits) if step_entries[n]["waiting"]
                )
                return matched_runs, matched_waiting, plan_root_ids

    return [], [], plan_root_ids


def _match_existing_runs(run_id, meta, task, rel_children, metas, excluded_ids, read_prompt,
                         same_project_candidates=None):
    """Match a follow-up outside a plan group: explicit ID, child/sibling, or strong same-project."""
    # 2a. Explicit run ID mentioned in the follow-up text.
    explicit = []
    seen_explicit = set()
    for raw_token in task.split():
        token = raw_token.strip(_RUN_TOKEN_STRIP)
        if (not token or token == run_id or token in excluded_ids or token in seen_explicit
                or ("-" not in token and "_" not in token)
                or not run_relationships.valid_run_id(token)):
            continue
        cmeta = metas.get(token)
        if is_standing_meta(cmeta, allow_question=True):
            seen_explicit.add(token)
            explicit.append({"id": token, "title": cmeta.get("title") or token})
    if explicit:
        return explicit

    # 2b. Direct child runs or explicit sibling runs.
    sibling_roots = {
        row.get("sourceRunId") for row in (rel_children or ())
        if isinstance(row, dict) and row.get("childRunId") == run_id and row.get("sibling") is True
    }
    related_ids = []
    seen_related = set()
    for row in rel_children or ():
        if not isinstance(row, dict):
            continue
        cid = row.get("childRunId")
        if not isinstance(cid, str) or cid == run_id or cid in excluded_ids or cid in seen_related:
            continue
        is_direct_child = row.get("sourceRunId") == run_id
        is_sibling = row.get("sibling") is True and row.get("sourceRunId") in sibling_roots
        if (is_direct_child or is_sibling) and is_standing_meta(metas.get(cid), allow_question=True):
            seen_related.add(cid)
            related_ids.append(cid)
    if related_ids:
        best_hit = None
        for cid in related_ids:
            cmeta = metas.get(cid) or {}
            hit = opened_runs.match_candidate(task, {
                "title": cmeta.get("title") or "",
                "prompt": read_prompt(cid),
                "prUrl": cmeta.get("prUrl"),
            })
            if hit and hit["score"] >= PLAN_SIBLING_MIN_SCORE:
                rank = (hit["score"], cid)
                if best_hit is None or rank > best_hit[0]:
                    best_hit = (rank, {"id": cid, "title": cmeta.get("title") or cid})
        if best_hit is not None:
            return [best_hit[1]]

    # 2c. Conservative same-project match.
    run_repo = _canonical_project(meta)
    if not run_repo:
        return []
    if same_project_candidates is None:
        candidates = [
            (cid, cmeta) for cid, cmeta in (metas or {}).items()
            if cid != run_id and cid not in excluded_ids
            and is_standing_meta(cmeta, allow_question=False)
            and _canonical_project(cmeta) == run_repo
        ]
    else:
        candidates = [
            (cid, cmeta) for cid, cmeta in same_project_candidates
            if cid != run_id and cid not in excluded_ids
        ]
    best = None
    for cid, cmeta in candidates:
        hit = opened_runs.match_candidate(task, {
            "title": cmeta.get("title") or "",
            "prompt": read_prompt(cid),
            "prUrl": cmeta.get("prUrl"),
        }, repo_name=run_repo)
        if hit and hit["score"] >= SAME_PROJECT_MIN_SCORE:
            rank = (hit["score"], cid)
            if best is None or rank > best[0]:
                best = (rank, {"id": cid, "title": cmeta.get("title") or cid})
    return [best[1]] if best is not None else []


def resolve_steps(run_id, meta, raw_steps, *, standing_runs_of, rel_children=None, metas=None,
                  read_prompt=None, project_index=None):
    """Build the UI step payloads, auto-linking open follow-ups whose runs exist."""
    metas = metas if isinstance(metas, dict) else {}
    prompt_of = read_prompt or (lambda _rid: "")
    parent_ids = {
        row.get("sourceRunId") for row in (rel_children or ())
        if isinstance(row, dict) and row.get("childRunId") == run_id and row.get("sourceRunId")
    }
    same_project_candidates = None
    same_project_loaded = False
    resolved = []
    for step in raw_steps or ():
        entry = {
            "id": step["id"],
            "title": step["title"],
            "command": step.get("command") or "",
            "detail": step.get("detail") or "",
            "state": step.get("state"),
            "doneBy": step.get("doneBy"),
            **({"run": step["run"]} if step.get("doneBy") == "run" and step.get("run") else {}),
            **({"secret": secret} if (secret := manual_steps.wanted_secret(step)) else {}),
            **{key: step[key] for key in ("connection", "connectionName", "keepVisible") if step.get(key)},
        }
        if step.get("kind") == "follow-up":
            standing = standing_runs_of(step)
            entry.update({
                "kind": "follow-up",
                "task": step.get("task") or step["title"],
                "runs": standing,
                **({"sentTo": step["sentTo"]} if step.get("sentTo") else {}),
            })
            if manual_steps.is_open(step) and not step.get("autoLinkDisabled") and not standing:
                task = _step_text(step)
                matched_runs, matched_waiting, plan_roots = _match_plan_siblings(
                    run_id, task, rel_children, metas, prompt_of)
                if not matched_runs and not matched_waiting:
                    if not same_project_loaded:
                        same_project_loaded = True
                        run_repo = _canonical_project(meta)
                        if run_repo:
                            if project_index is not None:
                                same_project_candidates = project_index.get(run_repo, ())
                            else:
                                same_project_candidates = [
                                    (cid, cmeta) for cid, cmeta in metas.items()
                                    if cid != run_id and is_standing_meta(cmeta, allow_question=False)
                                    and _canonical_project(cmeta) == run_repo
                                ]
                        else:
                            same_project_candidates = ()
                    matched_runs = _match_existing_runs(
                        run_id, meta, task, rel_children, metas,
                        parent_ids | plan_roots, prompt_of,
                        same_project_candidates=same_project_candidates)
                if matched_runs or matched_waiting:
                    entry["state"] = "done"
                    entry["doneBy"] = DONE_BY_EXISTING
                    entry["autoLinked"] = True
                    entry["runs"] = matched_runs
                    if matched_waiting:
                        entry["waiting"] = matched_waiting
        resolved.append(entry)
    return resolved


def open_count(resolved_steps):
    """Count open steps after auto-linking."""
    return sum(manual_steps.is_open(step) for step in resolved_steps or ())
