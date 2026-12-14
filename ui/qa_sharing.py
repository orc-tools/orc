"""Only the installed plugin's canonical recipe can cross a PR boundary."""
import hashlib
import json
from pathlib import Path
import re

import pr_body_edits
import qa_reproduction as repro
import qa_steps
from build_spec import atomic_write

SHARED = "qa/shared-reproduction.json"
FENCE = "```orc-reproduction"
BLOCK = re.compile(r"(?m)^```orc-reproduction[ \t]*\n([^\n]{1,8192})\n```[ \t]*$")
INVALID = "Orc couldn't validate the reproduction in this PR. No steps ran."


def link(run, project, branch, commit):
    # A reproduction and the build it tested are different runs. Match the
    # exact local project, branch and tip, even when the build uses a worktree.
    key = json.dumps([str(Path(project).expanduser().resolve()), branch, commit])
    return Path(run).parent / ".qa-reproductions" / (hashlib.sha256(key.encode()).hexdigest() + ".json")


def read_recipe(body):
    body = body.replace("\r\n", "\n")
    if FENCE not in body:
        return None
    start, end = qa_steps.qa_bounds(body)
    block = BLOCK.search(body, start, end)
    if not block or body.count(FENCE) != 1:
        raise repro.Blocked(INVALID)

    def unique(pairs):
        if len(dict(pairs)) != len(pairs):
            raise repro.Blocked(INVALID)
        return dict(pairs)

    try:
        recipe = json.loads(block[1], object_pairs_hook=unique)
    except (ValueError, RecursionError):
        raise repro.Blocked(INVALID) from None
    if not isinstance(recipe, dict):
        raise repro.Blocked(INVALID)
    return recipe


def checked(recipe, project, registry=None):
    if registry is None:
        from app_plugins import Registry
        registry = Registry()
    return repro.validate_recipe(repro.installed(registry, project), recipe)


def for_ship(run, meta, head, body, registry=None):
    project, branch = meta.get("mainRepoPath"), meta.get("branch")
    existing = read_recipe(body)
    if existing is not None:
        checked(existing, project, registry)
        return body
    if not project or not branch:
        return body
    candidate = link(run, project, branch, head)
    if not candidate.is_file() or pr_body_edits.user_authored(Path(run) / "pr-body.md", run):
        return body
    recipe = checked(json.loads(candidate.read_text()), project, registry)
    encoded = json.dumps(recipe, separators=(",", ":"))
    if len(encoded) > 8192:
        raise repro.Blocked(INVALID)
    start, end = qa_steps.qa_bounds(body)
    prefix = body[:end].rstrip() if start else body.rstrip() + "\n\n### QA"
    suffix = "\n\n" + body[end:].lstrip() if start and body[end:].strip() else "\n"
    return f"{prefix}\n\nIn Orc QA, choose **Open reproduction**.\n\n{FENCE}\n{encoded}\n```{suffix}"


def prepare_body(run, meta, head):
    path = Path(run) / "pr-body.md"
    if not path.is_file() or path.is_symlink():
        return
    body = path.read_text(encoding="utf-8")
    shared = for_ship(run, meta, head, body)
    if body != shared:
        atomic_write(path, shared.encode())


def seed_review(run, body, project, registry=None):
    """Seed separately from QA steps, which the review agent replaces."""
    path = Path(run) / SHARED
    if not isinstance(body, str) or FENCE not in body:
        path.unlink(missing_ok=True)
        return
    try:
        shared = {"recipe": checked(read_recipe(body), project, registry)}
    except Exception as error:
        shared = {"reason": str(error) if isinstance(error, repro.Blocked) else INVALID}
    qa_steps.write_json(path, shared)


def shared_recipe(run):
    path = Path(run) / SHARED
    try:
        shared = json.loads(path.read_text())
        if isinstance(shared, dict) and isinstance(shared.get("recipe"), dict):
            return shared["recipe"]
        if isinstance(shared, dict) and shared.get("reason") == repro.UNSUPPORTED:
            raise repro.Blocked(repro.UNSUPPORTED)
    except FileNotFoundError:
        return None
    except (OSError, json.JSONDecodeError):
        pass
    raise repro.Blocked(INVALID)
