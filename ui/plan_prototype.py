"""Keep optional plan experiments separate from Build and its verification."""
from __future__ import annotations

import contextlib
import hashlib
import json
from pathlib import Path
import re
import subprocess
import tempfile

from build_spec import atomic_write, checked_digest, compact_json, digest, frozen_bindings, read_object
import project_setup

BUNDLES = "planning/prototypes"
PLAN = "planning/planning.mdx"
BRIEF = "planning/build-brief.md"


def local(root, relative):
    """Only literal paths under the given root, including for new files."""
    if (not isinstance(relative, str) or not relative or Path(relative).is_absolute()
            or any(part in ("", ".", "..", ".git") for part in relative.split("/"))):
        raise ValueError(f"invalid relative file: {relative}")
    path = root / relative
    if path.resolve() != path:
        raise ValueError(f"refusing linked path: {relative}")
    return path


def read(root, name):
    import run_scratch
    with run_scratch.regular(root, name) as (_, _, handle):
        return handle.read()


def private_copy(run, create=False):
    import run_scratch
    scratch = run_scratch.folder(run.parent, run.name, create)
    return local(run_scratch.private(scratch / "files", create), "prototype/source")


def git(repo, *args, env=None, data=None):
    result = subprocess.run(["git", "--literal-pathspecs", *args], cwd=repo,
                            env=env or project_setup.git_env(), input=data,
                            capture_output=True, timeout=120)
    if result.returncode:
        raise ValueError(result.stderr.decode(errors="replace").strip() or "Git check failed")
    return result.stdout


@contextlib.contextmanager
def private_index(repo, copy, base):
    # Never put experimental blobs, index entries or refs in the user's project.
    objects = git(repo, "rev-parse", "--git-path", "objects").decode().strip()
    with tempfile.TemporaryDirectory(dir=copy.parent) as tmp:
        env = dict(project_setup.git_env(), GIT_WORK_TREE=str(copy),
                   GIT_INDEX_FILE=str(Path(tmp, "index")), GIT_OBJECT_DIRECTORY=tmp,
                   GIT_ALTERNATE_OBJECT_DIRECTORIES=str((repo / objects).resolve()))
        git(repo, "read-tree", base, env=env)
        yield env


def planning_repo(meta):
    if (meta.get("route") != "planning-session" or meta.get("outcome")
            or meta.get("status") == "cancelled" or meta.get("noProject")
            or not meta.get("mainRepoPath") or meta.get("designMode")):
        raise ValueError("expected an open project plan")
    return Path(meta["mainRepoPath"]).expanduser().resolve()


def prepare(run, meta, resolve_base):
    repo = planning_repo(meta)
    base, _, _ = resolve_base(repo, meta)
    copy = private_copy(run, True)
    copy.mkdir(parents=True)
    with private_index(repo, copy, base) as env:
        git(repo, "-c", "core.symlinks=false", "checkout-index", "--all", env=env)
    atomic_write(copy.parent / "base.json", compact_json({"project": str(repo), "base": base}))
    return {"copy": str(copy), "base": base}


def revision(run):
    return {name: digest(read(run, name)) for name in (PLAN, BRIEF)}


def capture_digest(root, name, target=None):
    """Copy and verify large recordings without keeping them in memory."""
    import run_scratch
    checksum = hashlib.sha256()
    with run_scratch.regular(root, name) as (_, _, handle):
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            checksum.update(chunk)
            if target is not None:
                target.write(chunk)
    return checksum.hexdigest()


def save(run, meta, files, notes, evidence):
    repo = planning_repo(meta)
    copy = private_copy(run)
    origin = read_object(local(copy.parent, "base.json"))
    base = origin.get("base")
    if origin.get("project") != str(repo) or not re.fullmatch("[0-9a-f]{40,64}", str(base)):
        raise ValueError("private copy belongs to a different project or has no base")
    for name in files:
        path = local(copy, name)
        if path.exists() and not path.is_file():
            raise ValueError(f"name individual files: {name}")
    with private_index(repo, copy, base) as env:
        git(repo, "add", "-A", "--", *files, env=env)
        diff = ("diff", "--cached", "--no-renames", "--no-ext-diff", "--no-textconv")
        changed = git(repo, *diff, "--name-only", "-z", base, env=env).decode().split("\0")[:-1]
        if not changed or set(changed) != set(files):
            raise ValueError("list only changed files, including new and deleted files")
        patch = git(repo, *diff, "--binary", "--full-index", base, env=env)
    report = read(run, notes)
    if not report.decode().strip():
        raise ValueError("provide prototype findings, checks and remaining work")
    root = local(run, BUNDLES)
    root.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=root) as tmp:
        staging = Path(tmp)
        members = {"changes.patch": digest(patch), "notes.md": digest(report)}
        (staging / "changes.patch").write_bytes(patch)
        (staging / "notes.md").write_bytes(report)
        for name in evidence:
            dest = local(staging / "evidence", name)
            dest.parent.mkdir(parents=True, exist_ok=True)
            with dest.open("xb") as target:
                members["evidence/" + name] = capture_digest(run, name, target)
        record = {"version": 1, "run": run.name, "project": str(repo), "base": base,
                  "revision": revision(run), "files": changed, "members": members}
        raw = compact_json(record)
        key = digest(raw)
        (staging / "manifest.json").write_bytes(raw)
        folder = local(root, key)
        if folder.exists():
            load(run, key)
        else:
            staging.rename(folder)
    return {"prototype": key, "folder": str(folder), "files": changed}


def load(run, key):
    checked_digest(key, "prototype")
    folder = local(run, f"{BUNDLES}/{key}")
    raw = read(folder, "manifest.json")
    if digest(raw) != key:
        raise ValueError("prototype manifest changed")
    record = json.loads(raw)
    if (not isinstance(record, dict) or record.get("version") != 1 or record.get("run") != run.name
            or record.get("revision") != revision(run)):
        raise ValueError("prototype does not match this plan and brief")
    members = record.get("members")
    if (not isinstance(members, dict) or not {"changes.patch", "notes.md"} <= members.keys()
            or not isinstance(record.get("files"), list) or not record["files"]
            or not re.fullmatch("[0-9a-f]{40,64}", str(record.get("base")))):
        raise ValueError("incomplete prototype")
    patch = read(folder, "changes.patch")
    for name, expected in members.items():
        actual = digest(patch) if name == "changes.patch" else capture_digest(folder, name)
        if actual != expected:
            raise ValueError(f"prototype file changed: {name}")
    return record, patch, folder


def pointer(run, key):
    return f"Plan prototype: {run.name}/{BUNDLES}/{key}"


def handoff(run, planning, *, whole):
    key = planning.get("prototype")
    if not key:
        return ""
    try:
        checked_digest(key, "prototype")
    except ValueError:
        return "\n\nPrototype unavailable. Continue from the settled plan and brief."
    path = "\n\n" + pointer(run, key)
    if not whole:
        return path + " (reference only). Use relevant findings for your scope. Do not apply the whole patch."
    return (path + ". After start-minimal, run `orc-worktree prototype check --run-dir <build-run-dir>`. "
            "Review notes.md, evidence and changes.patch against the plan and user notes. "
            "If compatible and in scope, use `orc-worktree prototype apply --run-dir <build-run-dir>` "
            "and finish the remaining work. Otherwise build from the brief. Keep final verification and Ship.")


def build(run, meta, apply):
    if (meta.get("phase") != "build" or meta.get("route") != "minimal-shell"
            or meta.get("status") != "running" or not meta.get("buildBaseCommit")):
        raise ValueError("enter Build with start-minimal first")
    frozen_bindings(run)
    if meta.get("planBuildAt"):
        source = run
        key = meta.get("planning", {}).get("prototype")
        request = read_object(run / "inputs/build-spec/source.json").get("brief", "")
    else:
        import run_relationships
        row = run_relationships.child_by_run(run.parent.parent, run.name) or {}
        if (row.get("planStart") is not True or row.get("planStep") or row.get("planGroup")
                or row.get("sourceRunId") != meta.get("parentRunId")
                or not run_relationships.valid_run_id(row.get("sourceRunId"))):
            raise ValueError("only Start work on a whole plan can reuse its patch")
        source = local(run.parent, row["sourceRunId"])
        request = row.get("text", "")
        key = row.get("planPrototype")
    checked_digest(key, "Start work prototype")
    if pointer(source, key) + "." not in request:
        raise ValueError("no prototype in Start work")
    record, patch, folder = load(source, key)
    repo = Path(meta["repoPath"]).resolve()
    if (Path(git(repo, "rev-parse", "--show-toplevel").decode().strip()).resolve() != repo
            or record["project"] != str(project_setup.canonical_repo(repo))
            or record["base"] != meta["buildBaseCommit"]
            or git(repo, "rev-parse", "HEAD").decode().strip() != record["base"]
            or git(repo, "branch", "--show-current").decode().strip() != meta["branch"]):
        raise ValueError(f"wrong project, branch or stale base. Review findings in {folder}")
    if git(repo, "status", "--porcelain", "--untracked-files=normal"):
        raise ValueError("Build checkout is not clean")
    for name in record["files"]:
        local(repo, name)
    git(repo, "apply", "--check", "--index", "-", data=patch)
    if apply:
        git(repo, "apply", "-", data=patch)
    return {"status": "applied" if apply else "compatible", "folder": str(folder), **record}


def add_parser(subs):
    parser = subs.add_parser("prototype", help=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    for name in ("prepare", "check", "apply"):
        sub = commands.add_parser(name)
        sub.add_argument("--run-dir", type=Path, required=True)
    sub = commands.add_parser("save")
    sub.add_argument("--run-dir", type=Path, required=True)
    sub.add_argument("--notes", required=True, help="run-relative Markdown report")
    sub.add_argument("--evidence", action="append", default=[], help="run-relative file, repeatable")
    sub.add_argument("files", nargs="+", help="individual paths relative to the private copy")


def execute(args, resolve_base):
    run = args.run_dir.expanduser().resolve()
    import run_scratch
    meta = run_scratch.metadata(run)
    if args.action == "prepare":
        return prepare(run, meta, resolve_base)
    if args.action == "save":
        return save(run, meta, args.files, args.notes, args.evidence)
    return build(run, meta, args.action == "apply")
