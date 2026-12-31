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
import project_settings
import sqlite_cache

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
        db.execute("CREATE TABLE IF NOT EXISTS deploy_setup_requests (repo TEXT PRIMARY KEY)")
        db.execute("""CREATE INDEX IF NOT EXISTS watches_history ON watches
                      (slug,provider,environment,workflow,started DESC) WHERE duration IS NOT NULL""")
        yield db


def git(repo, *args):
    proc = subprocess.run(["git", "-C", str(repo), *args], capture_output=True, text=True,
                          timeout=5, check=False)
    return proc.stdout.strip() if proc.returncode == 0 else ""


def _local_deploy(project, config_dir):
    settings = project_settings.entry(project, config_dir)
    return "cloudflareRelease" in settings or bool(project_settings.deploy_command(settings))


def _expects_vercel(entry):
    # A config file alone proves no build: its hidden watch shows once one is seen.
    return bool(entry) and (entry.get("branchFilter", {}).get("provider") == "vercel"
            or "vercel" in entry["label"].lower()
            or "vercel" in entry.get("fallback", {}).get("label", "").lower())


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
    config_dir = os.environ.get("ORC_CONFIG_DIR")
    entry = deploys.read_providers(config_dir).get(str(project), {})
    policy = entry.get("branchFilter", {})
    candidates = []
    for service in ("cloudflare", "vercel"):
        if provider not in (None, service):
            continue
        target = env
        if service == policy.get("provider"):
            if provider is None and not deploy_branches.matches(policy["rules"], branch):
                continue
            if production := policy.get("productionBranch"):
                target = "production" if branch == production else "preview"
        if provider == service:
            expected = True
        elif service == "cloudflare":
            # Local publishes have their own deploy card. Only a Git trigger predicts a build.
            git_build = policy.get("provider") == service
            if entry.get("onRequest") or entry.get("releaseId") or (entry.get("provider") == service and not git_build):
                continue
            expected = git_build and not _local_deploy(str(project), config_dir)
        else:
            expected = _expects_vercel(entry)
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
                visible=1, started=excluded.started, due=excluded.due,
                result=json_patch(json_remove(result, '$.state', '$.finished'), excluded.result)
                WHERE NOT visible AND excluded.visible""",
                       (run_dir.name, str(project), slug, sha, branch, service, target, workflow,
                        attempt, now, now, visible, json.dumps(result)))


def note(*args, **kwargs):
    # Failure to observe an already successful push cannot change its delivery result.
    try:
        register(*args, **kwargs)
    except (OSError, ValueError, sqlite3.Error, subprocess.SubprocessError) as exc:
        print(f"Could not record deployment watch: {exc}", file=sys.stderr)


_READS = sqlite_cache.ReadCache(timeout=5)


def _read(root, key, load):
    def query(db):
        db.row_factory = sqlite3.Row
        return load(db)

    try:
        return _READS.read(Path(root) / DB, key, query)
    except sqlite3.OperationalError as error:
        # An older database may still need a table that connection() creates.
        if "no such table" not in str(error):
            raise
        with connection(root) as db:
            return load(db)


def view(root, run, *, resolve_url=None):
    if not (Path(root) / DB).is_file():
        return []
    rows = _read(root, ("cards", run), lambda db: db.execute(
        "SELECT * FROM watches WHERE run=? AND visible ORDER BY id", (run,)).fetchall())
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


def guessed(item):
    """A build Orc only expected: nobody asked it to watch, and none was seen."""
    return item["state"] in ("waiting", "unreported") and not item.get("explicit")


def remember_setup(root, repo):
    """An accepted request belongs to the checkout, independent of runs and settings."""
    try:
        with connection(root) as db:
            db.execute("INSERT OR IGNORE INTO deploy_setup_requests VALUES (?)", (repo,))
    except (OSError, sqlite3.Error) as exc:
        # Don't invite a duplicate send. The transcript can recover this later.
        print(f"Could not record deploy setup: {exc}", file=sys.stderr)


def setup_requested(root, repo):
    if not (Path(root) / DB).is_file():
        return False
    return _read(root, ("setup", repo), lambda db: bool(db.execute(
        "SELECT 1 FROM deploy_setup_requests WHERE repo=?", (repo,)).fetchone()))


def project_pushes(root, repo):
    if not (Path(root) / DB).is_file():
        return []
    rows = _read(root, ("pushes", repo), lambda db: db.execute(
        "SELECT run FROM watches WHERE repo=? GROUP BY run ORDER BY MAX(id) DESC", (repo,)).fetchall())
    return [row[0] for row in rows]


def latest_production_push(root, repo):
    if not (Path(root) / DB).is_file():
        return None
    return _read(root, ("latest-production", repo), lambda db: db.execute(
        """SELECT run, slug, branch, sha FROM watches WHERE repo=? AND environment='production'
           ORDER BY started DESC, id DESC LIMIT 1""", (repo,)).fetchone())


def production_push(root, run, repo, slug, branch, sha):
    """Proof of this exact push, excluding guesses about CI and unrelated refs."""
    if not (Path(root) / DB).is_file():
        return False
    with connection(root) as db:
        return bool(db.execute("""SELECT 1 FROM watches WHERE run=? AND repo=? AND slug=? COLLATE NOCASE
                               AND branch=? AND sha=? AND environment='production' LIMIT 1""",
                               (run, repo, slug, branch, sha)).fetchone())


def unbuilt_merges(root, run, work_branch):
    """The runs whose merges reached the same branch on GitHub as ``run``'s,
    newest first, or [] when this one's has not or its project has had a build.
    Every push records a watch, shown or not."""
    if not (Path(root) / DB).is_file():
        return []

    def read(db):
        landed = db.execute("SELECT slug, branch FROM watches WHERE run=? AND branch IS NOT ? ORDER BY id DESC LIMIT 1",
                            (run, work_branch)).fetchone()
        if not landed or db.execute("""SELECT 1 FROM watches WHERE slug=? AND json_extract(result, '$.state')
                NOT IN ('waiting', 'unreported') LIMIT 1""", (landed["slug"],)).fetchone():
            return []
        return [row["run"] for row in db.execute(
            "SELECT run FROM watches WHERE slug=? AND branch=? GROUP BY run ORDER BY MAX(started) DESC, MAX(id) DESC",
            tuple(landed))]

    return list(_read(root, ("unbuilt", run, work_branch), read))


def tick(root, observe, now=time.time, *, fallback=None, on_failure=None):
    if not (Path(root) / DB).exists():
        return
    due = _read(root, "due", lambda db: db.execute("SELECT MIN(due) FROM watches").fetchone()[0])
    current = now()
    if due is None or due > current:
        return
    with connection(root) as db:
        rows = db.execute("SELECT * FROM watches WHERE due<=? ORDER BY due LIMIT 12", (current,)).fetchall()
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
    failures = []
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
            saved = db.execute("UPDATE watches SET result=?, due=?, visible=?, duration=? WHERE id=? AND due=? AND visible=?",
                               (json.dumps(data), None if terminal else now()+15, row["visible"] or bool(update),
                                duration, row["id"], row["due"], row["visible"]))
            if on_failure and saved.rowcount and state == "failed":
                failures.append(row)
        # An older attempt can finish after its replacement. Only the current
        # watch can wake the run, and only once Chat can read the committed result.
        latest = [row for row in failures if not db.execute("""SELECT 1 FROM watches
            WHERE run=:run AND slug=:slug AND branch=:branch AND provider=:provider
            AND visible AND id>:id LIMIT 1""", row).fetchone()]
    for row in latest:
        on_failure(row["run"], row["slug"])
