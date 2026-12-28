"""Recorded eval scores and measurements shared by the Evals plugin and site preview.

Read only the parent's report, blind letter mapping, gathered facts and
benchmark results. The plugin adds checks, patches and its full media gallery.
"""
from __future__ import annotations

from collections import Counter
from datetime import datetime, timezone
import math
from pathlib import Path
import re
import statistics

from safe_files import read_bytes as read_bytes, read_json as read_json

REPORT = "evals-report.md"
MEASURED = Path("evals") / "measured"
JUDGED = ("asked", "correctness", "scope", "quality", "ui")
BENCH = ("build", "tests", "review", "design")


def _dict(value):
    return value if isinstance(value, dict) else {}


def _list(value):
    return value if isinstance(value, list) else []


def _amount(value):
    return value if isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value) else None


def seconds_of(value):
    if not isinstance(value, str):
        return None
    try:
        stamp = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return (stamp if stamp.tzinfo else stamp.replace(tzinfo=timezone.utc)).timestamp()


def duration(seconds):
    """72 as "1m 12s", 2460 as "41m", 4980 as "1h 23m"."""
    seconds = max(0, round(seconds))
    if seconds < 60:
        return "%ds" % seconds
    if seconds < 600:
        minutes, rest = divmod(seconds, 60)
        return "%dm %ds" % (minutes, rest) if rest else "%dm" % minutes
    minutes = round(seconds / 60)
    hours, minutes = divmod(minutes, 60)
    if not hours:
        return "%dm" % minutes
    return "%dh %dm" % (hours, minutes) if minutes else "%dh" % hours


def dollars(value):
    return "$%.2f" % value


def tokens_text(count):
    if not count:
        return ""
    return "%.1fM" % (count / 1e6) if count >= 1e6 else "%dk" % round(count / 1e3)


def table_of(text):
    """The report's scoreboard, which is all an eval from before the judge's
    verdict was recorded has: {candidate's run id or label: {column: text}}."""
    rows, columns = {}, None
    for line in text.splitlines():
        line = line.strip()
        if not line.startswith("|"):
            if columns:
                break
            continue
        cells = [cell.strip() for cell in line.strip("|").split("|")]
        if columns is None:
            lowered = [cell.lower() for cell in cells]
            if "candidate" in lowered:
                columns = lowered
            continue
        if set("".join(cells)) <= set("-: "):
            continue
        row = dict(zip(columns, cells))
        link = re.search(r"\[([^\]]*)\]\(#([^)\s]+)\)", row.get("candidate", ""))
        key = link[2] if link else re.sub(r"[*`]", "", row.get("candidate", "")).strip()
        if key:
            rows[key] = {name: re.sub(r"[*`]", "", value).strip() for name, value in row.items()}
    return rows


def _table_seconds(text):
    found = re.fullmatch(r"(?:(\d+)h)?\s*(?:(\d+)m)?\s*(?:(\d+)s)?", (text or "").strip())
    if not found or not any(found.groups()):
        return None
    hours, minutes, seconds = (int(part or 0) for part in found.groups())
    return hours * 3600 + minutes * 60 + seconds


def _table_number(text):
    found = re.search(r"\d+(?:\.\d+)?", (text or "").replace(",", ""))
    return float(found[0]) if found else None


def _facts(runs, folder):
    """What the judge gathered, by candidate rather than by blind letter."""
    letters = _dict(_dict(read_json(runs, folder / "evals" / "blind.json")).get("letters"))
    facts = _dict(_dict(read_json(runs, folder / "evals" / "facts.json")).get("candidates"))
    return {entry["index"]: _dict(facts.get(letter)) for letter, entry in letters.items()
            if isinstance(entry, dict) and isinstance(entry.get("index"), int)}


def _value(number, text, share=None, **more):
    return {"v": number, "text": text, **({"share": round(max(0.0, min(1.0, share)), 4)} if share is not None else {}),
            **{key: value for key, value in more.items() if value}}


def _candidate(runs, folder, index, candidate, child, facts, verdict, table):
    run_id = child.get("childRunId")
    row = table.get(run_id) or table.get(candidate.get("label")) or {}
    measured = _dict(read_json(runs, folder / MEASURED / str(index) / "result.json"))
    values = {}
    scores = _dict(next((entry.get("scores") for entry in _list(_dict(verdict).get("candidates"))
                         if isinstance(entry, dict) and entry.get("index") == index), None))
    known = []
    for key in JUDGED:
        entry = _dict(scores.get(key))
        if _amount(entry.get("score")) is not None:
            known.append(entry["score"])
            values[key] = _value(entry["score"], "%d of 5" % entry["score"], entry["score"] / 5, why=entry.get("evidence"))
    judged = round(sum(known) / len(known), 1) if known else None
    if judged is None and not verdict:
        # A missing numerator ("— / 5") is not a perfect score.
        found = re.fullmatch(r"([0-5](?:\.\d+)?)(?:\s*(?:/|of)\s*5)?", row.get("score", ""))
        if found and float(found[1]) <= 5:
            judged = float(found[1])

    started, stopped = seconds_of(child.get("launchedAt")), seconds_of(child.get("settledAt"))
    wall = stopped - started if started is not None and stopped is not None else _amount(facts.get("wallSeconds"))
    wall = _table_seconds(row.get("time")) if wall is None else wall
    if wall is not None and wall > 0:
        values["time"] = _value(wall, duration(wall))
    cost = _dict(facts.get("cost"))
    spent = _amount(cost.get("costUsd"))
    if spent is None and "$" in row.get("cost", ""):
        spent = _table_number(row["cost"])
    if spent is not None and math.isfinite(spent) and spent >= 0:
        tokens = tokens_text(_amount(_dict(cost.get("tokens")).get("total"))) or row.get("tokens", "")
        values["cost"] = _value(spent, dollars(spent), why="%s tokens" % tokens if re.match(r"\d", tokens) else "")
    return {"index": index, "candidate": candidate, "child": child, "row": row,
            "judged": judged, "jobs": _dict(measured.get("jobs")), "values": values}


def read_results(run_id, evals, runs_dir):
    folder = Path(run_id)
    report = read_bytes(runs_dir, folder / REPORT, 256 * 1024 + 1)
    text = report.decode("utf-8", errors="replace") if report else ""
    table, facts = table_of(text), _facts(runs_dir, folder)
    # Repeat trials need a run link. A lone label cannot tell them apart.
    labels = Counter(entry.get("label") for entry in _list(evals.get("candidates")) if isinstance(entry, dict))
    for label, count in labels.items():
        if count > 1:
            table.pop(label, None)
    verdict = evals.get("verdict") if isinstance(evals.get("verdict"), dict) else None
    children = {child.get("index"): child for child in _list(evals.get("children")) if isinstance(child, dict)}
    candidates = [
        _candidate(runs_dir, folder, index, candidate, children.get(index, {}), facts.get(index, {}), verdict, table)
        for index, candidate in ((entry.get("index", at), entry) for at, entry in enumerate(_list(evals.get("candidates")))
                                 if isinstance(entry, dict))]
    tldr = re.search(r"(?m)^\s*(?:\*\*)?TL;DR:\*{0,2}\s*(.+)$", text)
    reason = str(verdict.get("reason") or "") if verdict else re.sub(r"[*`]", "", tldr[1]).strip() if tldr else ""
    return {"published": bool(text.strip()), "verdict": verdict, "reason": reason, "candidates": candidates}


def bench_scores(candidates):
    """Each candidate's benchmark score: the mean of the jobs measured for
    everyone, so a job this computer could not measure counts against nobody."""
    jobs = [job for job in BENCH
            if all(_amount(_dict(_dict(item["jobs"]).get(job)).get("score")) is not None for item in candidates if item["jobs"])]
    return {item["index"]: round(statistics.mean(item["jobs"][job]["score"] for job in jobs))
            for item in candidates if item["jobs"] and jobs}
