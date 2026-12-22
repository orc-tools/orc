"""Read-only deployment watches, persisted independently of Ship and agent turns."""
from __future__ import annotations

import contextlib
import json
import os
from pathlib import Path
import re
import sqlite3
import statistics
import subprocess
import sys
import time

from linked_pr import github_repo
import app_plugins
import deploy_branches
import deploys

DB = ".build-progress.sqlite3"
SHA = re.compile(r"[0-9a-f]{40}(?:[0-9a-f]{24})?")
ACTIVE = {"waiting", "queued", "building", "deploying"}
NAMES = {"cloudflare": "Cloudflare", "vercel": "Vercel", "actions": "GitHub Actions"}


@contextlib.contextmanager
def connection(root):
    with contextlib.closing(sqlite3.connect(Path(root) / DB, timeout=5)) as db, db:
        db.row_factory = sqlite3.Row
        db.execute("""CREATE TABLE IF NOT EXISTS watches (
            id INTEGER PRIMARY KEY, run TEXT, repo TEXT, slug TEXT, sha TEXT, branch TEXT,
            provider TEXT, environment TEXT, workflow TEXT, attempt TEXT, started REAL,
            due REAL, visible INTEGER, result TEXT DEFAULT '{}', duration REAL,
            UNIQUE(run, slug, sha, branch, provider, workflow, attempt))""")
        db.execute("CREATE INDEX IF NOT EXISTS watches_due ON watches(due)")
        db.execute("CREATE INDEX IF NOT EXISTS watches_run ON watches(run)")
        db.execute("""CREATE INDEX IF NOT EXISTS watches_history ON watches
                      (slug,provider,environment,workflow,started DESC) WHERE duration IS NOT NULL""")
        yield db


def git(repo, *args):
    proc = subprocess.run(["git", "-C", str(repo), *args], capture_output=True, text=True,
                          timeout=5, check=False)
    return proc.stdout.strip() if proc.returncode == 0 else ""


def register(run_dir, repo, branch, sha=None, *, provider=None, workflow_run=None, pr=None, registry=None):
    """Bind the observation to the pushed ref or the explicitly dispatched Actions run."""
    run_dir, repo = Path(run_dir), Path(repo)
    if not branch or not (run_dir / "meta.json").is_file():
        return
    slug = github_repo(git(repo, "remote", "get-url", "origin"))
    if not slug or not re.fullmatch(r"[\w.-]+/[\w.-]+", slug):
        return
    sha = sha or git(repo, "rev-parse", "--verify", f"refs/remotes/origin/{branch}^{{commit}}")
    if not SHA.fullmatch(sha or ""):
        return
    default = git(repo, "symbolic-ref", "--short", "refs/remotes/origin/HEAD").removeprefix("origin/")
    env = "production" if branch == (default or "main") else "preview"
    main = git(repo, "rev-parse", "--path-format=absolute", "--git-common-dir")
    project = Path(os.path.realpath(str(Path(main).parent if main and Path(main).name == ".git" else repo)))
    entry = deploys.read_providers(os.environ.get("ORC_CONFIG_DIR")).get(str(project), {})
    label = entry.get("label", "").lower()
    fallback_label = (entry.get("fallback") or {}).get("label", "").lower()
    policy = entry.get("branchFilter", {})
    markers = {"cloudflare": ("wrangler.toml", "wrangler.jsonc", "wrangler.json"),
               "vercel": (".vercel/project.json", "vercel.json")}
    configured = {
        service for service in markers
        if service == policy.get("provider") or service in label or service in fallback_label
    }
    candidates = []
    for service, files in markers.items():
        if provider not in (None, service):
            continue
        target = env
        if service == policy.get("provider"):
            if provider is None and not deploy_branches.matches(policy["rules"], branch):
                continue
            if production := policy.get("productionBranch"):
                target = "production" if branch == production else "preview"
        expected = (provider == service or service in configured
                    or (not entry and any((repo / f).is_file() for f in files)))
        candidates.append((service, target, "", "", expected))
    binding = {}
    if provider in (None, "actions"):
        owner, rules = (registry or app_plugins.Registry()).deployment_workflows(slug)
        trigger = "dispatch" if workflow_run else "defaultBranch" if env == "production" else "otherBranch"
        rule = rules.get(trigger)
        if rule:
            candidates.append(("actions", rule["environment"], rule["workflow"], str(workflow_run or ""), True))
            binding = {"plugin": owner, "workflowTrigger": trigger}
    now = time.time()
    with connection(run_dir.parent) as db:
        for service, target, workflow, attempt, visible in candidates:
            result = {"pr": pr} if pr else {}
            if provider == "cloudflare":
                result["explicit"] = True
            if service == "actions":
                result.update(binding)
            db.execute("""INSERT INTO watches
                (run,repo,slug,sha,branch,provider,environment,workflow,attempt,started,due,visible,result)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
                ON CONFLICT(run, slug, sha, branch, provider, workflow, attempt) DO UPDATE SET
                visible=MAX(visible,excluded.visible)""",
                       (run_dir.name, str(project), slug, sha, branch, service, target, workflow,
                        attempt, now, now, visible, json.dumps(result)))


def note(*args, **kwargs):
    # Failure to observe an already successful push cannot change its delivery result.
    try:
        register(*args, **kwargs)
    except (OSError, ValueError, sqlite3.Error, subprocess.SubprocessError) as exc:
        print(f"Could not record deployment watch: {exc}", file=sys.stderr)


def view(root, run, *, resolve_url=None):
    if not (Path(root) / DB).is_file():
        return []
    with connection(root) as db:
        rows = db.execute("SELECT * FROM watches WHERE run=? AND visible ORDER BY id", (run,)).fetchall()
    out = []
    for r in rows:
        item = dict(id=r["id"], provider=NAMES[r["provider"]], slug=r["slug"],
                    branch=r["branch"], sha=r["sha"], environment=r["environment"],
                    started=r["started"], state="waiting") | json.loads(r["result"])
        if resolve_url and not item.get("details"):
            url = resolve_url(r["repo"], item)
            if isinstance(url, str) and url:
                item["details"] = url
        out.append(item)
    return out


def tick(root, observe, now=time.time, *, fallback=None):
    if not (Path(root) / DB).exists():
        return
    with connection(root) as db:
        rows = db.execute("SELECT * FROM watches WHERE due<=? ORDER BY due LIMIT 12", (now(),)).fetchall()
    if not rows:
        return
    pending, missing = [], {}
    for row in rows:
        row = dict(row)
        old = json.loads(row["result"])
        try:
            update = observe(row, old) or {}
        except (ValueError, KeyError, TypeError, OSError, subprocess.SubprocessError):
            update = {}
        if not update and row["provider"] != "actions" and not old.get("providerId"):
            missing[row["id"]] = (row, old)
        pending.append((row, old, update))
    try:
        checks = fallback(missing) if missing and fallback else {}
    except (ValueError, KeyError, TypeError, OSError, subprocess.SubprocessError):
        checks = {}
    # Finish all remote reads before taking the SQLite write lock.
    with connection(root) as db:
        for row, old, update in pending:
            update = update or checks.get(row["id"], {})
            age = now() - row["started"]
            data = old | update
            state = data.get("state", "waiting")
            if state in ACTIVE and age > (7200 if state != "waiting" else 900 if row["visible"] else 120):
                state = data["state"] = "unreported" if state == "waiting" else "lost"
            terminal = state not in ACTIVE
            if terminal:
                data["finished"] = now()
            # A laptop waking long after a job finished has no trustworthy duration sample.
            duration = age if state in {"ready", "success", "deployed"} and now() - row["due"] < 60 else None
            if not terminal and (row["visible"] or update) and "estimate" not in data:
                history = db.execute("""SELECT duration FROM watches WHERE slug=? AND provider=?
                    AND environment=? AND workflow=? AND duration IS NOT NULL ORDER BY started DESC LIMIT 10""",
                                     (row["slug"], row["provider"], row["environment"], row["workflow"])).fetchall()
                if len(history) >= 3:
                    data["estimate"] = statistics.median(r[0] for r in history)
            db.execute("UPDATE watches SET result=?, due=?, visible=?, duration=? WHERE id=? AND due=?",
                       (json.dumps(data), None if terminal else now()+15, row["visible"] or bool(update),
                        duration, row["id"], row["due"]))
