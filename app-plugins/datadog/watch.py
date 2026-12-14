"""Compare like-for-like resources and attribute failures only with Git evidence."""
from __future__ import annotations

import hashlib
import math
import os
import re
from collections import defaultdict
from functools import lru_cache

from delivery_status import SHA, full_sha, git

from .client import Unavailable, tags

FRAME = re.compile(r"(?:^|[\s/])((?:app|lib)/(?:[\w-]+/)*[\w.-]+\.rb):([1-9]\d{0,6})", re.M)
ORDER = ("alert", "checking", "recovered", "existing", "idle", "watching")
UNKNOWN = {"", "n/a", "none", "unknown", "null"}
UNTAGGED = "untagged"


def counts(series, *, versions_only=False):
    result = {}
    for item in series:
        labels = tags(item.get("tag_set") or item.get("scope", "").split(","))
        version = labels.get("version", "")
        resource = "all" if versions_only else labels.get("resource_name") or labels.get("resource")
        if not resource or resource.lower() in UNKNOWN:
            raise Unavailable("APM needs a resource_name tag to compare requests.")
        if version.lower() in UNKNOWN:
            version = UNTAGGED
        points = [(int(stamp), float(value)) for stamp, value in item["pointlist"] if value is not None and value != 0]
        if not points:
            continue
        total = sum(value for _, value in points)
        if not math.isfinite(total) or total < 0 or (resource, version) in result:
            raise Unavailable("Datadog returned ambiguous request counts.")
        result[resource, version] = (round(total), min(t for t, _ in points), max(t for t, _ in points))
    return result


def samples(spans):
    """Retain a frame and a trace reference, never a request, message, user or log."""
    found = {}
    workspaces = defaultdict(set)
    frames = defaultdict(set)
    for span in spans:
        attrs = span.get("attributes") or {}
        version = span.get("version") or tags(span.get("tags", [])).get("version") or attrs.get("version")
        resource = span.get("resource_name")
        if not resource:
            continue
        if not version or version.lower() in UNKNOWN:
            version = UNTAGGED
        custom = span.get("custom") or {}
        error = custom.get("error") or attrs.get("error") or {}
        if not isinstance(error, dict):
            continue
        trace, kind = str(span.get("trace_id", "")), str(error.get("type", ""))
        match = FRAME.search(str(error.get("stack", "")))
        record = {}
        if re.fullmatch("[a-fA-F0-9]{1,32}", trace):
            record["trace"] = trace
        if re.fullmatch(r"[A-Za-z][\w.:]{0,120}", kind):
            record["type"] = kind
        if match:
            record.update(file=match[1], line=int(match[2]))
        key = (resource.casefold(), version.casefold())
        if match:
            frames[key].add((record["file"], record["line"]))
        workspace = custom.get("workspace_id") or tags(span.get("tags", [])).get("workspace_id")
        if isinstance(workspace, (str, int)) and workspace:
            workspaces[key].add(workspace)
        if key not in found or ("file" in record and "file" not in found[key]):
            found[key] = record
    for key, values in workspaces.items():
        found[key]["workspaces"] = len(values)
    for key, locations in frames.items():
        if len(locations) > 1:
            found[key]["multipleFrames"] = True
    return found


def project_runs(rows, projects, canonical):
    """A squashed PR and a merge commit both have an identity on the destination branch."""
    by_path = defaultdict(list)
    for row in rows:
        meta = row["meta"]
        repo = meta.get("mainRepoPath") or meta.get("repoPath")
        if not isinstance(repo, str) or meta.get("remote") or meta.get("status") != "merged":
            continue
        commit = meta.get("mergeCommit")
        if isinstance(commit, str) and SHA.fullmatch(commit):
            by_path[canonical(repo)].append({"id": row["id"], "title": meta.get("title") or row["id"],
                                             "commit": commit.lower()})
    return {project: by_path[canonical(project)] for project in projects}


class Releases:
    def __init__(self, project, runs):
        self.repo = os.path.expanduser(project)
        self.runs = runs
        self.commit = lru_cache(maxsize=128)(lambda version: full_sha(self.repo, version))

    def attribute(self, previous, failed, sample):
        if not previous or not sample.get("file") or not self.runs or sample.get("multipleFrames"):
            return None
        base, head = self.commit(previous["version"]), self.commit(failed["version"])
        if not base or not head or git(self.repo, "merge-base", "--is-ancestor", base, head) is None:
            return None
        # --first-parent reports the merge that brought this specific line onto main.
        line = str(sample["line"])
        blame = git(self.repo, "blame", "--first-parent", "--porcelain", "-L", line + "," + line,
                    head, "--", sample["file"])
        if not blame:
            return None
        sha = blame.split()[0]
        if not SHA.fullmatch(sha) or git(self.repo, "merge-base", base, sha) != base or sha == base:
            return None
        matches = [run for run in self.runs if sha.startswith(run["commit"]) and self.commit(run["commit"]) == sha]
        if len(matches) != 1:
            return None
        return {**matches[0], "commit": sha, "mergeLine": int(blame.split()[1])}


def diff_hunk(project, row):
    """Read the changed line at the merge, even when another release moved it."""
    run = row["run"]
    sha, path = run["commit"], row["sample"]["file"]
    if not SHA.fullmatch(sha) or not FRAME.fullmatch(path + ":1"):
        return None
    patch = git(os.path.expanduser(project), "diff", "--no-ext-diff", "--no-textconv", "--unified=2",
                sha + "^1", sha, "--", path)
    for hunk in re.split(r"(?=^@@ -)", patch or "", flags=re.M):
        match = re.match(r"@@ -[\d,]+ \+(\d+)(?:,(\d+))? @@", hunk)
        if match and int(match[1]) <= run["mergeLine"] < int(match[1]) + int(match[2] or 1):
            return path + "\n" + hunk[:4096]
    return None


def regression(before, after):
    if not after["errors"]:
        return False
    if not before or not before["errors"]:
        return True
    return after["errors"] * before["hits"] >= 2 * before["errors"] * after["hits"]


def analyse(hits, errors, spans, releases, service_hits=()):
    """A rolling seven-day replay. Each action has one row across retries and releases."""
    requests, failures = counts(hits), counts(errors)
    if set(failures) - set(requests) or any(t[0] > requests[k][0] for k, t in failures.items()):
        raise Unavailable("The request and error counters disagree. Orc will check again.")
    # A filtered job might have no traffic yet on the release already serving other jobs.
    versions = {v: data[1] for (_, v), data in counts(service_hits, versions_only=True).items()}
    resources = defaultdict(dict)
    for (resource, version), (count, first, last) in requests.items():
        if not count:
            continue
        versions[version] = min(first, versions.get(version, first))
        resources[resource][version] = {"version": version, "hits": count, "last": last,
                                        "errors": failures.get((resource, version), (0,))[0]}
    if not versions:
        return []
    # Hourly rollups can tie. Order those releases only when Git proves the order.
    groups = defaultdict(list)
    for name, stamp in versions.items():
        if name == UNTAGGED:
            continue
        groups[stamp].append(name)
    ordered, ambiguous = [], set()
    for stamp in sorted(groups):
        names = groups[stamp]
        if len(names) > 1:
            shas = {name: releases.commit(name) for name in names} if len(names) <= 20 else {}
            if shas and all(shas.values()):
                names.sort(key=lambda n: int(git(releases.repo, "rev-list", "--count", shas[n]) or "0"))
            if len(names) > 20 or not all(shas.values()) or any(
                    git(releases.repo, "merge-base", shas[a], shas[b]) != shas[a] for a, b in zip(names, names[1:])):
                ambiguous.update(names)
        ordered.extend(names)
    seen = samples(spans)
    current = ordered[-1] if ordered else UNTAGGED
    rows = []
    for resource, records in resources.items():
        if UNTAGGED in records:
            # Unknown versions cannot establish a baseline, even if some requests carry a SHA.
            records = {UNTAGGED: {"version": UNTAGGED, "hits": sum(item["hits"] for item in records.values()),
                                  "errors": sum(item["errors"] for item in records.values()),
                                  "last": max(item["last"] for item in records.values())}}
        history = [records[name] for name in ordered if name in records]
        if not history:
            history = [records[UNTAGGED]]
        latest = history[-1]
        previous = history[-2] if len(history) > 1 else None
        failed = next((record for record in reversed(history) if record["errors"]), None)
        before = previous
        state = "watching"
        run, sample = None, {}
        if failed:
            index = history.index(failed)
            prior = history[index - 1] if index else None
            sample = seen.get((resource.casefold(), failed["version"].casefold()), {})
            if failed == latest:
                state = "alert" if regression(prior, failed) else "existing"
            else:
                before = failed
                # A handful of requests after a fix is weak evidence on a busy route.
                state = "recovered" if latest["hits"] >= min(failed["hits"], 100) else "checking"
            if prior and regression(prior, failed) and not {failed["version"], prior["version"]} & ambiguous:
                run = releases.attribute(prior, failed, sample)
        if current not in records and UNTAGGED not in records:
            before, latest = latest, {"version": current, "hits": 0, "errors": 0}
            state = "idle"
        uncertain = UNTAGGED not in records and (current in ambiguous or bool(before and before["version"] in ambiguous))
        if failed and failed != latest and latest["hits"] and latest["last"] <= failed["last"]:
            uncertain = True
        if uncertain:
            state, run = "checking", None
        rows.append({"id": hashlib.sha256(resource.encode()).hexdigest()[:16],
                     "state": state, "uncertain": uncertain, "resource": resource, "previous": before, "current": latest,
                     "sample": sample, "run": run, "failedVersion": failed["version"] if failed else None,
                     "firstError": failures[resource, failed["version"]][1] if failed and UNTAGGED not in records else None,
                     "last": history[-1]["last"]})
    return sorted(rows, key=priority)


def priority(row):
    return (ORDER.index(row["state"]), not row["run"], -row["current"]["errors"], -row["last"], row["resource"])
