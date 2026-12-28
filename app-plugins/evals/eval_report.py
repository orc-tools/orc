"""What the Evals page shows about each eval, read from the runs it left behind.

An eval is a parent run with ``route=evals`` and one child run for each
candidate. Everything here comes from files those runs already have: the
judge's verdict and the gathered facts on the parent, and each candidate's
checks, screenshots, diff and Figma measurements. The practice benchmark adds
its own measurements under the parent's ``evals/measured``.

A measure nobody took is left out, never guessed.
"""
from __future__ import annotations

from datetime import datetime, timezone
import json
import math
import os
from pathlib import Path
import re
import statistics
import threading
from urllib.parse import quote

from eval_results import (
    BENCH, JUDGED, MEASURED, REPORT, _amount, _dict, _list, _value,
    bench_scores, dollars, duration, read_results, seconds_of,
)

EVALS_ROUTE = "evals"
SETTLED = {"escalated", "complete", "merged", "merged-to-parent", "cancelled", "failed"}
PICTURES = (".png", ".jpg", ".jpeg", ".webp", ".avif", ".bmp")
VIDEOS = (".mp4", ".webm", ".mov", ".m4v", ".ogv")
# Orc's own pages in a run's folder, which are not something a candidate made.
ORC_PAGES = {"plan.html", "planning/planning.html", "clarification/clarification.html", "ship/ship.html",
             "review/recap.html", "recap/recap.html"}
SKIP_FOLDERS = {"inputs", "checks", "context", "evals", "node_modules", "chat-images", "before"}
MEDIA_MAX, WALK_MAX = 24, 4000
PATCH_MAX = 32 * 1024 * 1024
TEXT_MAX = 256 * 1024

# key, name, what it says, which way is better, and the group the report lists it in.
MEASURES = (
    ("build", "Rules built right", "Hidden checks its code passes, one or more for each rule it was given", "high", "Building"),
    ("tries", "Tries to get it right", "How many times its checks ran before they all passed", "low", "Building"),
    ("asked", "Did what was asked", "The judge's score, without knowing which model it was reading", "high", "Building"),
    ("correctness", "Correct, with proof", "The judge's score for checks that ran and passed", "high", "Building"),
    ("scope", "Kept to the task", "The judge's score for changing nothing it was not asked to", "high", "Building"),
    ("quality", "Code quality", "The judge's score for how well the code fits the project", "high", "Building"),
    ("tests", "Broken copies caught", "Copies of the code broken on purpose that its tests noticed", "high", "Tests"),
    ("review", "Planted bugs found", "Bugs planted in the code it reviewed", "high", "Review"),
    ("alarms", "False alarms", "Problems it reported that were not there", "low", "Review"),
    ("design", "Match to the design", "How closely the page it built matches the picture", "high", "Design"),
    ("ui", "Showed the UI works", "The judge's score for its screenshots", "high", "Design"),
    ("time", "Time", "From launch until it stopped", "low", "Time and cost"),
    ("cost", "Cost", "At the provider's list prices", "low", "Time and cost"),
    ("size", "Size of the change", "Lines added and removed", None, "Time and cost"),
)
NAMES = {key: name for key, name, *_ in MEASURES}
BETTER = {key: better for key, _name, _about, better, _group in MEASURES}
# Scores closer than this are a tie: half a point of five for a judge, and
# five of a hundred for the benchmark, which is about two of its items.
CLOSE = {5: 0.5, 100: 5}


def read_json(path, limit=8 * 1024 * 1024):
    try:
        path = Path(path)
        if path.stat().st_size > limit:
            return None
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def read_text(path, limit=TEXT_MAX):
    try:
        with open(path, encoding="utf-8", errors="replace") as handle:
            return handle.read(limit)
    except OSError:
        return ""


def iso(seconds):
    return datetime.fromtimestamp(seconds, timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def is_eval(meta):
    return isinstance(meta, dict) and meta.get("route") == EVALS_ROUTE and isinstance(meta.get("evals"), dict)


def started_at(run_id, meta):
    evals = _dict(meta.get("evals"))
    stamps = [evals.get("createdAt"), *(child.get("launchedAt") for child in _list(evals.get("children"))
                                        if isinstance(child, dict)), meta.get("createdAt")]
    found = next((at for at in map(seconds_of, stamps) if at is not None), None)
    if found is not None:
        return found
    match = re.search(r"-(\d{8})-(\d{4})(?:-\d+)?$", run_id)
    # A run's id holds the time it started on this computer's own clock.
    return datetime.strptime("".join(match.groups()), "%Y%m%d%H%M").timestamp() if match else 0


# ---------- What one candidate left ----------

def checks_of(folder):
    """How the candidate's own checks went: how many passed, and how many
    tries the hardest one took. ``tries`` is None for a run from before Orc
    counted them."""
    items = [item for item in _list(_dict(read_json(folder / "checks.json")).get("items"))
             if isinstance(item, dict) and item.get("status") in ("pass", "fail") and not item.get("onMain")]
    if not items:
        commands = [command for entry in _list(_dict(read_json(folder / "delivery-authority.json")).get("buildProof"))
                    if isinstance(entry, dict) for command in _list(entry.get("commands")) if isinstance(command, dict)]
        if not commands:
            return None
        passed = sum(command.get("status") == "pass" or command.get("exitCode") == 0 for command in commands)
        return {"passed": passed, "ran": len(commands), "tries": None}
    counted = [item for item in items if isinstance(item.get("fails"), int)]
    never = [str(item.get("label") or item["id"]) for item in items if item["status"] == "fail"]
    hardest = max(counted, key=lambda item: item["fails"], default=None)
    return {"passed": len(items) - len(never), "ran": len(items), "never": never,
            "tries": hardest["fails"] + 1 if hardest is not None else None,
            "first": sum(item["fails"] == 0 and item["status"] == "pass" for item in counted), "counted": len(counted),
            "hardest": str(hardest.get("label") or "") if hardest is not None and hardest["fails"] else ""}


def patch_files(folder):
    """The files a candidate's diff leaves in place, with its line counts."""
    path = folder / "diff.patch"
    try:
        if path.stat().st_size > PATCH_MAX:
            return None
        handle = open(path, encoding="utf-8", errors="replace")
    except OSError:
        return None
    files, added, removed, inside = [], 0, 0, False
    with handle:
        for line in handle:
            head = re.match(r"diff --git a/.* b/(.*)$", line.rstrip("\n"))
            if head:
                files.append(head[1])
                inside = False
            elif not inside and line.startswith("deleted file mode") and files:
                files.pop()
            elif line.startswith("@@"):
                inside = True
            elif inside and line.startswith("+"):
                added += 1
            elif inside and line.startswith("-"):
                removed += 1
    return {"files": files, "added": added, "removed": removed}


def kind_of(path):
    lowered = str(path).lower()
    if lowered.endswith(".gif"):
        return "gif"
    if lowered.endswith(PICTURES):
        return "picture"
    if lowered.endswith(VIDEOS):
        return "video"
    if lowered.endswith((".html", ".htm")):
        return "page"
    return None


def run_url(run_id, path):
    return "/runs/%s/%s" % (quote(run_id), quote(str(path)))


def _title(path):
    return re.sub(r"[-_]+", " ", re.sub(r"\.[^.]+$", "", os.path.basename(str(path)))).strip().capitalize()


def shot_media(folder, run_id):
    """What shots/manifest.json lists, in its order, each with what it was
    before and the design it was built to."""
    manifest = read_json(folder / "shots" / "manifest.json")
    shots = manifest if isinstance(manifest, list) else _dict(manifest).get("shots")
    found = []

    def saved(value):
        if not isinstance(value, str) or ".." in value.split("/"):
            return None
        path = value.strip().removeprefix("./").lstrip("/")
        path = path if path.startswith("shots/") else "shots/" + path
        return path if kind_of(path) and (folder / path).is_file() else None

    for shot in _list(shots):
        if not isinstance(shot, dict):
            continue
        after = saved(shot.get("after"))
        if not after:
            continue
        name = next((shot[key].strip() for key in ("flow", "label", "view")
                     if isinstance(shot.get(key), str) and shot[key].strip()), _title(after))
        entry = {"path": after, "src": run_url(run_id, after), "kind": kind_of(after), "name": name}
        for key, side in (("before", "before"), ("mockup", "design")):
            path = saved(shot.get(key))
            if path:
                entry[side] = run_url(run_id, path)
        found.append(entry)
    return found


def folder_media(folder, run_id, skip=()):
    """Pictures, clips and pages a candidate saved elsewhere in its run's
    folder, which no manifest lists."""
    found, walked = [], 0
    for root, folders, files in os.walk(folder):
        folders[:] = sorted(name for name in folders if not name.startswith(".") and name not in {*SKIP_FOLDERS, *skip})
        for name in sorted(files):
            walked += 1
            if walked > WALK_MAX:
                return found
            path = os.path.relpath(os.path.join(root, name), folder).replace(os.sep, "/")
            kind = kind_of(name)
            if not kind or name.startswith(".") or path in ORC_PAGES:
                continue
            if path.startswith("figma/") and not path.endswith("built.png"):
                continue
            entry = {"path": path, "src": run_url(run_id, path), "kind": kind, "name": _title(path)}
            if path.startswith("figma/"):
                frame = _dict(read_json(folder / os.path.dirname(path) / "frame.json"))
                entry["name"] = str(frame.get("name") or os.path.basename(os.path.dirname(path)))
                design = os.path.dirname(path) + "/frame.png"
                if (folder / design).is_file():
                    entry["design"] = run_url(run_id, design)
            found.append(entry)
    return found


def work_media(parent_id, index, run_id, files):
    """Pictures, clips and pages in the candidate's own change."""
    found = []
    for path in files:
        kind = kind_of(path)
        if not kind:
            continue
        src = ("/api/evals/%s/site/%d/%s" % (quote(parent_id), index, quote(path)) if kind == "page"
               else "/api/runs/%s/media?path=%s" % (quote(run_id), quote(path, safe="")))
        found.append({"path": path, "src": src, "kind": kind, "name": _title(path)})
    return found


def figma_match(folder):
    """How many of the measurements a Figma check made were right."""
    matched = total = 0
    for path in sorted(folder.glob("figma/*/check.json")):
        check = _dict(read_json(path))
        if isinstance(check.get("matched"), int) and isinstance(check.get("total"), int) and check["total"] > 0:
            matched += check["matched"]
            total += check["total"]
    return (matched, total) if total else None


# ---------- One eval ----------

def setup_of(candidate):
    """What makes two candidates the same setup, whichever eval they were in."""
    return (candidate["agent"], candidate["model"], candidate["effort"], candidate["fast"], candidate["orchestration"])


def _measured_values(measured):
    values = {}
    for job in BENCH:
        result = _dict(measured.get(job))
        score = _amount(result.get("score"))
        if score is None:
            continue
        if result.get("missing"):
            values[job] = _value(0, "Nothing", 0, why=result["missing"])
            continue
        got, of = result.get("got"), result.get("of")
        if job == "design":
            words = _dict(result.get("words"))
            values[job] = _value(score, "%d%%" % score, score / 100,
                                 why="Layout %s%%, detail %s%%, and %s of %s pieces of text right"
                                 % (result.get("layout"), result.get("detail"), words.get("right"), words.get("of")))
            continue
        missed = [str(item.get("what")) for item in _list(result.get("items")) if isinstance(item, dict) and not item.get("ok")]
        why = "Missed: %s" % "; ".join(missed[:3]) + (" and %d more" % (len(missed) - 3) if len(missed) > 3 else "") \
            if missed else "Nothing missed"
        if result.get("wrong"):
            why += ". %d of its own tests fail on the correct code" % result["wrong"]
        values[job] = _value(got / of if of else 0, "%s of %s" % (got, of), got / of if of else 0, why=why)
        if job == "review":
            alarms = _list(result.get("alarms"))
            values["alarms"] = _value(len(alarms), str(len(alarms)) if alarms else "None",
                                      why=str(_dict(alarms[0]).get("problem") or "")[:200] if alarms else "")
    return values


def _candidate(parent_id, runs_dir, result, run_meta):
    """Add the candidate's checks, media and changes to its recorded scores."""
    index, candidate, child = result["index"], result["candidate"], result["child"]
    row, jobs, values = result["row"], result["jobs"], result["values"]
    run_id = child.get("childRunId") if isinstance(child.get("childRunId"), str) else None
    run = run_meta(run_id) if run_id else None
    folder = runs_dir / run_id if run_id else None
    here = folder is not None and folder.is_dir()
    media = []
    values.update(_measured_values(jobs))

    checks = checks_of(folder) if here else None
    if checks and checks["tries"] is not None:
        if checks["never"]:
            values["tries"] = _value(None, "Never", why="Still failing: %s" % ", ".join(checks["never"][:3]))
        else:
            tries = checks["tries"]
            why = "%d of %d checks passed first time" % (checks["first"], checks["counted"])
            if checks["hardest"]:
                why += "; %s took %d tries" % (checks["hardest"], tries)
            values["tries"] = _value(tries, "First time" if tries == 1 else "%d tries" % tries, why=why)
    if checks is None and row.get("checks"):
        counts = re.search(r"(\d+)\s*/\s*(\d+)", row["checks"])
        checks = {"passed": int(counts[1]), "ran": int(counts[2]), "tries": None} if counts else None

    if here and "design" not in values:
        match = figma_match(folder)
        if match:
            share = match[0] / match[1]
            values["design"] = _value(round(share * 100), "%d%%" % round(share * 100), share,
                                      why="%d of %d measurements match the Figma frame" % match)

    patch = patch_files(folder) if here else None
    if patch:
        lines = patch["added"] + patch["removed"]
        values["size"] = _value(lines, "+%d −%d" % (patch["added"], patch["removed"]),
                                why="%d file%s" % (len(patch["files"]), "" if len(patch["files"]) == 1 else "s"))

    if jobs.get("design") and _dict(jobs["design"]).get("picture"):
        base = MEASURED / str(index)
        media.append({"path": str(base / "built.png"), "src": run_url(parent_id, base / "built.png"), "kind": "picture",
                      "name": "Order page", "design": "/api/evals/.practice/order.png",
                      "difference": run_url(parent_id, base / "difference.png")})
    if here:
        shots = shot_media(folder, run_id)
        media += shots + folder_media(folder, run_id, ["shots"] if shots else [])
        media += work_media(parent_id, index, run_id, patch["files"] if patch else [])

    status = run.get("status") if run else None
    return {
        "index": index, "label": str(candidate.get("label") or child.get("label") or candidate.get("model") or "Candidate"),
        "agent": candidate.get("agent"), "model": candidate.get("model"), "effort": candidate.get("effort"),
        "fast": candidate.get("fast") or False, "orchestration": candidate.get("orchestration") is True,
        "combined": candidate.get("combined") is True,
        "ownPrompt": candidate.get("prompt") if isinstance(candidate.get("prompt"), str) else None,
        "runId": run_id if run else None, "error": child.get("error"),
        "settled": bool(child.get("settledAt")) or child.get("state") == "failed" or status in SETTLED,
        "judged": result["judged"], "checks": checks, "jobs": jobs or None, "values": values,
        "media": media[:MEDIA_MAX], "more": max(0, len(media) - MEDIA_MAX),
    }


def rank(candidates, benchmark, winner):
    """Put the candidates best first and say who won: ``winner`` is the
    judge's, which a benchmark's measurements outrank. Each scored one has a
    place when somebody won, and nobody has when nobody did."""
    of = 100 if benchmark else 5
    scores = bench_scores(candidates) if benchmark else {
        item["index"]: item["judged"] for item in candidates if item["judged"] is not None}
    for item in candidates:
        score = scores.get(item["index"])
        item["score"] = {"v": score, "of": of, "text": "%g" % score} if score is not None else None
        item["place"] = None
    cost = {item["index"]: _dict(item["values"].get("cost")).get("v", math.inf) for item in candidates}
    if benchmark:
        top = sorted(scores.values(), reverse=True)
        winner = next(index for index, score in scores.items() if score == top[0]) \
            if len(top) > 1 and top[0] > top[1] else None
    candidates.sort(key=lambda item: (item["index"] != winner, -(scores.get(item["index"], -1)), cost[item["index"]], item["index"]))
    place, last = 0, object()
    for at, item in enumerate(candidates if winner is not None else [], 1):
        score = scores.get(item["index"])
        if score is None and item["index"] != winner:
            continue
        if score != last or at == 2:
            place, last = at, score
        item["place"] = place
    return winner


def best_of(candidates):
    """Who did best on each measure: {measure: [index]}, empty for a tie
    between everyone measured, and missing when fewer than two were."""
    found = {}
    for key, better in BETTER.items():
        if better is None:
            continue
        values = [(item["index"], item["values"][key]["v"]) for item in candidates
                  if key in item["values"] and item["values"][key]["v"] is not None]
        failed = any(key in item["values"] and item["values"][key]["v"] is None for item in candidates)
        if len(values) + failed < 2 or not values:
            continue
        top = (max if better == "high" else min)(value for _index, value in values)
        won = [index for index, value in values if math.isclose(value, top)]
        found[key] = [] if len(won) == len(values) and not failed else won
    return found


def _names(items):
    items = list(items)
    return items[0] if len(items) == 1 else "%s and %s" % (", ".join(items[:-1]), items[-1])


def solid_of(row, candidates, best):
    """What to know before leaning on this result, plainest first."""
    notes = []
    scored = [item for item in candidates if item["score"]]
    setups = [setup_of(item) for item in candidates if not item.get("combined")]
    if len(setups) != len(candidates):
        notes.append({"kind": "care", "text": "The combined build saw the originals. It does not count in model standings."})
    repeats = min((setups.count(setup) for setup in setups), default=0)
    if repeats <= 1:
        notes.append({"kind": "care", "text": "Each setup ran once. Run the same line-up again before you treat a small gap as real."})
    else:
        notes.append({"kind": "good", "text": "Each setup ran at least %d times." % repeats})
    if len(scored) > 1:
        of = scored[0]["score"]["of"]
        gap = abs(scored[0]["score"]["v"] - scored[1]["score"]["v"])
        if gap <= CLOSE[of]:
            notes.append({"kind": "care", "text": "The top two are %s apart out of %d, which is close enough to swap on another run."
                          % ("%g" % round(gap, 1), of) if gap else "The top two have the same score."})
    full = [NAMES[key] for key in best if key in (*JUDGED, *BENCH) and len(best[key]) == 0
            and all(item["values"][key].get("share", 0) >= 0.999 for item in candidates if key in item["values"])]
    if full:
        notes.append({"kind": "care", "text": "Everyone got full marks for %s, so this task was too easy to separate them there."
                      % _names("“%s”" % name for name in full)})
    left = [str(_dict(entry).get("label")) for entry in _list(_dict(row.get("judgedEarly")).get("leftOut"))]
    if left:
        notes.append({"kind": "care", "text": "Judged early, without %s." % _names(left)})
    own = [item["label"] for item in candidates if item["ownPrompt"]]
    if own:
        notes.append({"kind": "care", "text": "%s had %s own prompt, so this compares prompts as well as models."
                      % (_names(own), "its" if len(own) == 1 else "their")})
    if row["benchmark"]:
        notes.append({"kind": "good", "text": "The scores are measured by Orc against an answer key. No model marked them."})
        for job in BENCH:
            reason = next((_dict(_dict(item["jobs"]).get(job)).get("unmeasured") for item in candidates if item["jobs"]
                           and _dict(_dict(item["jobs"]).get(job)).get("unmeasured")), None)
            if reason:
                notes.append({"kind": "care", "text": "%s was not measured. %s" % (NAMES[job], reason)})
        if row["judge"] is not None and row["winner"] is not None and row["judge"] != row["winner"]:
            label = {item["index"]: item["label"] for item in candidates}.get(row["judge"])
            if label:
                notes.append({"kind": "care", "text": "The judge, who read the code without knowing whose it was, preferred %s." % label})
    elif any(item["judged"] is not None for item in candidates):
        notes.append({"kind": "good", "text": "One model judged them all without being told which was which."})
    return notes


def value_of(candidates):
    """The candidate nearly as good as the winner for clearly less money."""
    priced = [item for item in candidates if item["score"] and "cost" in item["values"]]
    if not priced or priced[0] is not candidates[0]:
        return None
    top = candidates[0]
    near = [item for item in priced[1:]
            if top["score"]["v"] - item["score"]["v"] <= CLOSE[top["score"]["of"]]
            and item["values"]["cost"]["v"] <= top["values"]["cost"]["v"] * 0.85]
    if not near:
        return None
    pick = min(near, key=lambda item: item["values"]["cost"]["v"])
    behind = top["score"]["v"] - pick["score"]["v"]
    saved = 1 - pick["values"]["cost"]["v"] / top["values"]["cost"]["v"]
    gap = round(abs(behind), 1)
    finish = "matched the score" if not gap else "finished %g %s %s" % (
        gap, "point" if gap == 1 else "points", "behind" if behind > 0 else "ahead")
    return {"index": pick["index"], "text": "%s %s and cost %d%% less." % (pick["label"], finish, round(saved * 100))}


def bench_title(candidates):
    """Every benchmark is the same four jobs, so who took part names it."""
    setups = [re.sub(r"\s+#\d+$", "", item["label"]) for item in candidates]
    models = list(dict.fromkeys(label.split(" · ")[0] for label in setups))
    return _names(models if len(models) > 1 else dict.fromkeys(setups))


def read_eval(run_id, meta, runs_dir, run_meta):
    """The whole report of one eval. ``run_meta`` reads another run's meta."""
    evals = meta["evals"]
    results = read_results(run_id, evals, runs_dir)
    published, verdict = results["published"], results["verdict"]
    candidates = [_candidate(run_id, Path(runs_dir), result, run_meta) for result in results["candidates"]]
    benchmark = isinstance(meta.get("evalsBenchmark"), dict)
    title = bench_title(candidates) if benchmark and candidates else re.sub(r"^Evals:\s*", "", str(meta.get("title") or "")).strip()
    judge = verdict.get("winner") if verdict and isinstance(verdict.get("winner"), int) else None
    winner = judge
    if verdict is None and published:
        # Before the verdict was recorded, the scoreboard's top score won.
        scored = sorted((item["judged"] for item in candidates if item["judged"] is not None), reverse=True)
        if len(scored) > 1 and scored[0] > scored[1]:
            winner = next(item["index"] for item in candidates if item["judged"] == scored[0])
    waiting = benchmark and any(item["settled"] and not item["jobs"] and item["runId"] for item in candidates)
    settled = bool(candidates) and all(item["settled"] for item in candidates)
    done = published or (benchmark and settled and not waiting)
    winner = rank(candidates, benchmark, winner) if done else rank(candidates, False, None)
    stopped = [seconds_of(child.get("settledAt")) for child in _list(evals.get("children")) if isinstance(child, dict)]
    pick = _dict(evals.get("pick"))
    project = meta.get("mainRepoPath") or meta.get("repoPath") or ""
    row = {
        "id": run_id, "title": title[:1].upper() + title[1:] or "Untitled eval",
        "project": os.path.basename(str(project).rstrip("/")) or "No project", "projectPath": str(project),
        "startedAt": iso(started_at(run_id, meta)),
        "stoppedAt": iso(max(stopped)) if stopped and None not in stopped else None,
        "state": "done" if done else "measuring" if waiting and settled else "judging" if settled else "running",
        "benchmark": benchmark, "prompt": str(evals.get("prompt") or ""), "judge": judge, "winner": winner,
        "judgedEarly": evals.get("judgedEarly"), "pick": pick.get("index") if isinstance(pick.get("index"), int) else None,
        "report": published,
    }
    row["best"] = best_of(candidates) if done else {}
    row["reason"] = bench_reason(candidates, row["best"]) if benchmark and done else results["reason"]
    row["value"] = value_of(candidates) if done and winner is not None else None
    row["solid"] = solid_of(row, candidates, row["best"]) if done else []
    row["candidates"] = candidates
    return row


def bench_reason(candidates, best):
    """Explain a benchmark win with the measures its winner led on."""
    top = candidates[0] if candidates and candidates[0]["place"] == 1 else None
    if top is None:
        return ""
    jobs = {"build": ("code", "got %s rules right"), "tests": ("tests", "caught %s broken copies"),
            "review": ("review", "found %s planted bugs"), "design": ("design", "matched %s of the design")}
    ahead = [job for job in jobs if best.get(job) == [top["index"]]]
    shown = ahead or [job for job in jobs if job in top["values"]]
    facts = [jobs[job][1] % top["values"][job]["text"] for job in shown]
    lead = "%s led on %s. " % (top["label"].split(" · ")[0], _names([jobs[job][0] for job in ahead])) if ahead else ""
    return lead + ("It %s." % _names(facts) if facts else "")


# ---------- Every eval ----------

class Reader:
    """Reads evals, keeping each one until a file it came from changes."""

    def __init__(self, runs_dir, run_metas, run_meta):
        self.runs_dir, self.run_metas, self.run_meta = runs_dir, run_metas, run_meta
        self._kept, self._lock = {}, threading.Lock()

    def _stamp(self, run_id, meta):
        runs = Path(self.runs_dir())
        folder = runs / run_id
        watched = [folder / "meta.json", folder / REPORT, folder / "evals" / "facts.json", folder / MEASURED]
        for index, child in enumerate(_list(meta["evals"].get("children"))):
            name = _dict(child).get("childRunId")
            watched.append(folder / MEASURED / str(_dict(child).get("index", index)) / "result.json")
            if isinstance(name, str):
                watched += [runs / name / file for file in ("meta.json", "checks.json", "diff.patch", "shots/manifest.json", "")]
        found = []
        for path in watched:
            try:
                state = os.stat(path)
                found.append((state.st_mtime_ns, state.st_size))
            except OSError:
                found.append(None)
        return tuple(found)

    def one(self, run_id, meta=None):
        """The report of one eval, or None when the run is not one."""
        meta = meta or self.run_meta(run_id)
        if not is_eval(meta):
            return None
        stamp = self._stamp(run_id, meta)
        with self._lock:
            kept = self._kept.get(run_id)
        if kept and kept[0] == stamp:
            return kept[1]
        found = read_eval(run_id, meta, self.runs_dir(), lambda name: self.run_meta(name) or None)
        with self._lock:
            self._kept[run_id] = (stamp, found)
        return found

    def all(self):
        """Every eval on this computer, the newest first."""
        parents = [(entry["id"], entry["meta"]) for entry in self.run_metas() if is_eval(entry["meta"])]
        with self._lock:
            for gone in set(self._kept) - {run_id for run_id, _meta in parents}:
                del self._kept[gone]
        return sorted((self.one(run_id, meta) for run_id, meta in parents), key=lambda row: row["startedAt"], reverse=True)


def listed(row):
    """What the list and the gallery need of an eval."""
    keep = ("index", "label", "agent", "model", "effort", "fast", "orchestration", "runId", "settled", "place", "score", "more")
    return {**{key: row[key] for key in ("id", "title", "project", "projectPath", "startedAt", "stoppedAt", "state",
                                         "benchmark", "winner", "reason", "best", "pick")},
            "prompt": row["prompt"][:300],
            "candidates": [{**{key: item[key] for key in keep}, "media": item["media"][:4],
                            "values": {key: item["values"][key]["text"] for key in ("time", "cost") if key in item["values"]}}
                           for item in row["candidates"]]}


def standings(rows):
    """How each setup has done over every finished eval, most wins first.
    A candidate with its own prompt is left out: its result is the prompt's
    as much as the model's."""
    found = {}
    for row in rows:
        if row["state"] != "done":
            continue
        for item in row["candidates"]:
            if item["ownPrompt"] or item.get("combined") or not item["model"]:
                continue
            entry = found.setdefault(setup_of(item), {
                "label": re.sub(r"\s+#\d+$", "", item["label"]), "agent": item["agent"], "model": item["model"],
                "effort": item["effort"], "fast": item["fast"], "orchestration": item["orchestration"],
                "evals": [], "runs": 0, "wins": 0, "firsts": [], "seconds": [], "costs": [], "passed": 0, "checked": 0,
                "judged": [], "shares": {}})
            entry["runs"] += 1
            entry["wins"] += item["index"] == row["winner"]
            if row["id"] not in entry["evals"]:
                entry["evals"].append(row["id"])
            for key, into in (("time", "seconds"), ("cost", "costs")):
                if key in item["values"]:
                    entry[into].append(item["values"][key]["v"])
            if item["checks"]:
                entry["checked"] += 1
                entry["passed"] += item["checks"]["passed"] == item["checks"]["ran"]
            if item["judged"] is not None:
                entry["judged"].append(item["judged"])
            for key in BENCH:
                share = _dict(item["values"].get(key)).get("share")
                if share is not None:
                    entry["shares"].setdefault(key, []).append(share)
            tries = _dict(item["values"].get("tries"))
            if tries:
                entry["firsts"].append(tries["v"] == 1)
    out = []
    for entry in found.values():
        jobs = {key: {"share": statistics.mean(shares), "text": "%d%%" % round(100 * statistics.mean(shares))}
                for key, shares in entry["shares"].items()}
        if entry["judged"]:
            judged = statistics.mean(entry["judged"])
            jobs["judged"] = {"share": judged / 5, "text": "%g of 5" % round(judged, 1)}
        cost = statistics.mean(entry["costs"]) if entry["costs"] else None
        # Money spent for each run that worked: a cheap model that often fails is not cheap.
        per_pass = sum(entry["costs"]) / entry["passed"] if entry["costs"] and len(entry["costs"]) == entry["checked"] == entry["runs"] \
            and entry["passed"] else None
        out.append({
            **{key: entry[key] for key in ("label", "agent", "model", "effort", "fast", "orchestration", "runs", "wins", "passed", "checked")},
            "evals": len(entry["evals"]), "ids": entry["evals"],
            "time": duration(statistics.median(entry["seconds"])) if entry["seconds"] else None,
            "cost": dollars(cost) if cost is not None else None, "costPerPass": dollars(per_pass) if per_pass is not None else None,
            "firstTime": [sum(entry["firsts"]), len(entry["firsts"])] if entry["firsts"] else None,
            "jobs": jobs,
        })
    return sorted(out, key=lambda entry: (-entry["wins"], -(entry["wins"] / entry["runs"]), -entry["evals"], entry["label"]))
