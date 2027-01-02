"""Immutable local snapshots for Try from here.

A version holds two different diffs. The reply shows only this turn's
edits. To start a build, apply the cumulative patch to the *recorded*
integration base in a private index and require the original tree ID.
This needs no additional Git refs, surviving worktree or source branch.
"""
from __future__ import annotations

import base64
import hashlib
import json
import os
from pathlib import Path
import re
import tempfile
import time

import merge_target
import run_diff as diff

MAX_VERSIONS = 12
MAX_MARKERS = 48
MAX_BYTES = 32 * 1024 * 1024
MAX_VERSION = 8 * 1024 * 1024
MAX_CONTEXT = 64 * 1024
INDEX = "versions.json"
KEY = re.compile(r"[0-9a-f]{64}")
OID = re.compile(r"(?:[0-9a-f]{40}|[0-9a-f]{64})")
UNVERIFIED_CHECKOUT = "Orc could not verify the original checkout."
MISSING = "This checkpoint is missing or expired. Choose another reply."
CORRUPT = "This checkpoint failed its integrity check. Choose another reply."
UNSAFE = "This edit may contain credentials. Orc did not save a checkpoint."
OVERSIZE = "This edit was too large to save as a checkpoint."
SECRET_PATH = re.compile(
    r"(^|/)(\.env(?:\..*)?|\.netrc|\.npmrc|\.pypirc|\.git-credentials|\.aws|\.ssh|"
    r"id_(?:rsa|dsa|ecdsa|ed25519).*|credentials(?:\..*)?|secrets?(?:\..*)?|"
    r".*\.(?:pem|p12|pfx|key|keystore|kdbx))($|/)", re.I)
CREDENTIAL = (
    r"-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:gh[pousr]_|github_pat_|sk-(?:proj-)?|xox[baprs]-)[\w-]{10,}"
    r"|(?:sk|rk)_(?:live|test)_[a-z0-9]{8,}|whsec_[a-z0-9]{8,}|AIza[\w-]{30,}|ASIA[A-Z0-9]{16}"
    r"|AKIA[A-Z0-9]{16}|://[^\s/:]+:[^\s/@]+@|\bBearer\s+[a-z0-9._~-]{6,}")
CREDENTIAL_NAME = r"(?:api[_-]?key|password|passwd|secret|token|authorization)"
# Deliberately broad: withholding an ordinary line is safer than saving a credential.
SECRET = re.compile(CREDENTIAL + "|" + CREDENTIAL_NAME +
                    r"""["']?\s*[:=]\s*["']?[\w./+~-]{4,}""", re.I)


class Unavailable(ValueError):
    """Safe to show without exposing a path, a credential or Git output."""


def private_path(path):
    return diff.STATE_DIR in Path(os.fspath(path).casefold()).parts


def validate_checkout(meta, cwd):
    """Every dispatch must stay in the managed checkout, even after a restart."""
    start = meta.get("turnStart")
    worktree = meta.get("worktree") or {}
    message = "This build needs its original worktree and branch. Restore them before continuing."
    if (not isinstance(start, dict) or not worktree.get("managedByOrc")
            or not cwd or cwd != worktree.get("path") or cwd != meta.get("repoPath")
            or not os.path.isdir(cwd) or os.path.realpath(cwd) != cwd):
        raise Unavailable(message)
    repo, identity = _repository(meta)
    info = diff._repo_info(cwd)
    if (cwd == repo or not info or list(info.common_id) != identity
            or diff._git_text(cwd, ["rev-parse", "--show-toplevel"]) != cwd
            or diff._git_text(cwd, ["symbolic-ref", "--quiet", "--short", "HEAD"]) != meta.get("branch")):
        raise Unavailable(message)


def _folder(run_dir):
    path = Path(run_dir) / diff.STATE_DIR
    if path.is_symlink() or Path(run_dir).is_symlink():
        raise Unavailable(MISSING)
    return path


def _read(path, limit):
    if path.is_symlink() or not path.is_file():
        raise Unavailable(MISSING)
    with path.open("rb") as stream:
        raw = stream.read(limit + 1)
    if len(raw) > limit:
        raise Unavailable(CORRUPT)
    return raw


def _markers(folder):
    path = folder / INDEX
    if not path.exists():
        return []
    rows = json.loads(_read(path, 64 * 1024))
    if not isinstance(rows, list) or len(rows) > MAX_MARKERS:
        raise Unavailable(CORRUPT)
    for row in rows:
        if (not isinstance(row, dict) or not KEY.fullmatch(row.get("id", ""))
                or type(row.get("turn")) is not int or row["turn"] < 1
                or not all(isinstance(row.get(k), str) and 0 < len(row[k]) <= 512 for k in ("at", "replyId"))
                or set(row) - {"id", "at", "turn", "replyId", "local", "shortTree", "size", "reason"}):
            raise Unavailable(CORRUPT)
        if "reason" in row:
            if not isinstance(row["reason"], str) or not 0 < len(row["reason"]) <= 256:
                raise Unavailable(CORRUPT)
        elif (type(row.get("size")) is not int or not 0 < row["size"] <= MAX_VERSION
              or type(row.get("local")) is not bool or not re.fullmatch("[0-9a-f]{12}", row.get("shortTree", ""))):
            raise Unavailable(CORRUPT)
    return rows


def history(run_dir):
    """Small enough for Chat refreshes. No patches, context or local paths."""
    try:
        rows = _markers(_folder(run_dir))
        if not any(row.get("reason") == UNVERIFIED_CHECKOUT for row in rows):
            return rows
        # Older versions attempted checkpoints even for replies after merge.
        meta = diff._read_meta(run_dir)
        merged = diff._parse_iso_epoch(meta.get("mergedAt"))
        if merged is None or meta.get("status") not in {"merged", "merged-to-parent"}:
            return rows
        return [row for row in rows if row.get("reason") != UNVERIFIED_CHECKOUT
                or (at := diff._parse_iso_epoch(row["at"])) is None or at < merged]
    except (OSError, TypeError, ValueError):
        return []


def _encode(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"), sort_keys=True).encode()


def _save(run_dir, marker, version=None):
    # The reaper owns the turn lock. Never prune on a corrupt index.
    folder = _folder(run_dir)
    rows = _markers(folder)
    owned = {row["id"] for row in rows if not row.get("reason")}
    if any((r["at"], r["replyId"]) == (marker["at"], marker["replyId"]) for r in rows):
        return
    if version:
        raw = _encode({**version, **marker})
        if len(raw) > MAX_VERSION:
            raise Unavailable(OVERSIZE)
        key = hashlib.sha256(raw).hexdigest()
        if not diff._atomic_write_bytes(str(folder / (key + ".version")), raw):
            raise Unavailable("Orc could not store this checkpoint.")
        marker = dict(marker, id=key, size=len(raw))
    else:
        marker = dict(marker, id=hashlib.sha256(_encode(marker)).hexdigest())
    rows = [marker, *rows[:MAX_MARKERS - 1]]
    keep = set()
    total = 0
    for row in rows:
        if row.get("reason"):
            continue
        total += row["size"]
        if len(keep) >= MAX_VERSIONS or total > MAX_BYTES:
            row["reason"] = "This checkpoint expired to make room for newer edits."
        else:
            keep.add(row["id"])
    if not diff._atomic_write_bytes(str(folder / INDEX), _encode(rows)):
        if version and key not in owned:
            (folder / (key + ".version")).unlink(missing_ok=True)
        return
    for expired in owned - keep:
        path = folder / (expired + ".version")
        if not path.is_symlink() and path.is_file():
            path.unlink(missing_ok=True)


def _completed_reply(page, state, terminal=None):
    # Keep the transcript's own turn boundary. The last text before a tool
    # call may only be a progress update, even after a zero process exit.
    if page.get("more"):
        return None
    items = [item for item in page.get("items", []) if item.get("kind") not in ("notice", "usage")]
    # Some harnesses omit turn-duration records. Their terminal result
    # must then match the very last transcript item, in full.
    if items and items[-1]["kind"] == "assistant" and isinstance(terminal, str) and (
            terminal.strip() == items[-1].get("text")):
        items.append({"kind": "turn-end", "at": state["endedAt"]})
    if (len(items) < 3 or items[-1]["kind"] != "turn-end" or items[-2]["kind"] != "assistant"
            or not items[-2].get("text") or items[-2].get("questions")):
        return None
    started = state["userTurnAt"] - 0.005  # Transcript timestamps are rounded to milliseconds.
    ended = diff._parse_iso_epoch(state["endedAt"]) + 1
    for item in reversed(items[:-2]):
        if item["kind"] in ("interrupt", "turn-end"):
            return None
        if item["kind"] == "user" and not item.get("steer"):
            times = [diff._parse_iso_epoch(i.get("at")) for i in (item, items[-2], items[-1])]
            if all(t is not None for t in times) and started <= times[0] <= times[1] <= times[2] <= ended:
                return items[:-1], item
            return None
    return None


def _conversation(run_dir, meta, state, terminal=None):
    import run_chat

    # A provider can finish a little before its transcript reaches disk.
    for delay in (0, 0.04, 0.1, 0.2):
        if delay:
            time.sleep(delay)
        completed = _completed_reply(run_chat.timeline(meta, harness_run_dir=run_dir), state, terminal)
        if completed:
            break
    else:
        return None
    items, prompt = completed
    messages = []
    task = ""
    for item in items:
        if item["kind"] not in ("assistant", "user") or any(item.get(k) for k in (
                "source", "gateAnswers", "questions", "note", "chatSubmission", "forwardedFrom", "promptFile")):
            continue
        text = item.get("text", "").strip()
        if not text or text.startswith(("Ship action (", "Ship feedback (", "Clarification review (")):
            continue
        if SECRET.search(text):
            text = "[Message omitted because it may contain credentials.]"
        elif item["kind"] == "user" and re.fullmatch(
                r"(?:yes|approved?|go ahead|ship(?: it)?|merge(?: it)?|push(?: it)?)[.!]*", text, re.I):
            continue
        elif item is prompt:
            task = text
        messages.append({"role": item["kind"], "text": text})
    return items[-1], messages, task


def _repository(meta):
    main = meta.get("mainRepoPath")
    if not main or meta.get("remote") or len(meta.get("repositories") or []) > 1:
        raise Unavailable("This checkpoint needs a single local repository.")
    repo = os.path.realpath(main)
    info = diff._repo_info(repo)
    if not info:
        raise Unavailable("The original repository is unavailable on this computer.")
    return repo, list(info.common_id)


def _check_paths(cwd, before, tree):
    raw = diff._git_bytes(cwd, ["diff", "--raw", "--no-abbrev", "--no-renames", "-z", before, tree])
    if raw is None:
        raise Unavailable("Orc could not check every changed file.")
    fields = raw.rstrip(b"\0").split(b"\0") if raw else []
    for entry, name in zip(fields[::2], fields[1::2]):
        if SECRET_PATH.search(os.fsdecode(name)):
            raise Unavailable(UNSAFE)
        if any(mode not in (b"100644", b"100755", b"000000") for mode in entry[1:].split()[:2]):
            raise Unavailable("This edit involves a symlink or submodule. Choose another reply.")


def _snapshot(run_dir, meta, state, messages):
    repo, identity = _repository(meta)
    probe = diff._probe_live_checkout(meta)
    if (not probe or not probe.branch or probe.branch != meta.get("branch")
            or list(probe.info.common_id) != identity):
        raise Unavailable(UNVERIFIED_CHECKOUT)
    base = diff._configured_base_commit(meta)
    if not base or not OID.fullmatch(base) or not diff._object_exists(repo, base + "^{commit}"):
        raise Unavailable("The original integration base is missing.")
    if state.get("beforeBuild"):
        prior_head, prior_tree = base, diff._git_text(repo, ["rev-parse", base + "^{tree}"])
    else:
        prior = diff._read_turn_base(run_dir)
        if (not prior or prior.get("turn") != state["turn"] or prior.get("branch") != probe.branch
                or prior["repoRoot"] != probe.cwd or not OID.fullmatch(prior["tree"])
                or not diff._tree_exists(repo, probe.info, prior["tree"])):
            raise Unavailable("Orc could not verify the files at the start of this turn.")
        prior_head, prior_tree = prior["head"], prior["tree"]
    if not probe.clean and diff._git_bytes(probe.cwd, ["ls-files", "-u", "-z"]) != b"":
        raise Unavailable("Unresolved files prevent an exact checkpoint.")
    snap = diff._working_tree_from_probe(probe, fresh=True)
    after = diff._probe_live_checkout(meta)
    if not snap or not after or (after.sig, after.branch) != (probe.sig, probe.branch):
        raise Unavailable("The checkout changed during capture. Orc could not save it reliably.")
    head, tree = snap
    if tree == prior_tree:
        return None
    edits = diff._edits_since(probe, meta, prior_head, prior_tree, tree).patch
    if not edits:
        return None
    if not messages or len(_encode(messages)) > MAX_CONTEXT:
        raise Unavailable("The conversation through this reply could not fit in a checkpoint.")
    _check_paths(repo, prior_tree, tree)
    _check_paths(repo, base, tree)
    full = diff._git_bytes(repo, ["diff", "--no-ext-diff", "--no-textconv", "--no-color",
                                  "--no-renames", "--binary", "--full-index", base, tree])
    if full is None:
        raise Unavailable("Orc could not save the full change.")
    if len(full) + len(edits) > MAX_VERSION:
        raise Unavailable(OVERSIZE)
    if any(b"\nGIT binary patch\n" in p for p in (full, edits)):
        raise Unavailable("This edit includes binary data Orc cannot check for credentials.")
    if any(SECRET.search(p.decode("utf-8", "replace")) for p in (full, edits)):
        raise Unavailable(UNSAFE)
    return {"schema": 1, "source": meta["runId"], "repo": repo, "identity": identity,
            "base": base, "tree": tree, "head": head, "local": not probe.clean,
            "mergeBranch": merge_target.clean_branch(meta.get(merge_target.KEY)),
            "messages": messages, "patch": base64.b64encode(edits).decode(),
            "full": base64.b64encode(full).decode()}


def capture(run_dir, state, *, terminal=None):
    """Called once per successfully completed user turn, never from a GET."""
    meta = diff._read_meta(run_dir)
    if (meta.get("status") in diff.TERMINAL_NO_LIVE_STATUSES
            or not meta.get("branch") or meta.get("runId") != Path(run_dir).name
            or meta.get("route") == "orchestration-worker" or meta.get("remote")):
        return
    conversation = _conversation(run_dir, meta, state, terminal)
    if not conversation:
        return
    reply, messages, task = conversation
    marker = {"turn": state["turn"], "replyId": reply["id"], "at": reply["at"]}
    try:
        version = _snapshot(run_dir, meta, state, messages)
        if version:
            _save(run_dir, dict(marker, shortTree=version["tree"][:12], local=version["local"]),
                  dict(version, task=task))
    except Unavailable as exc:
        _save(run_dir, dict(marker, reason=str(exc)))


def load(run_dir, key, meta):
    if not isinstance(key, str) or not KEY.fullmatch(key):
        raise Unavailable("Invalid checkpoint.")
    marker = next((r for r in history(run_dir) if r["id"] == key), None)
    if not marker or marker.get("reason"):
        raise Unavailable(marker["reason"] if marker else MISSING)
    try:
        raw = _read(_folder(run_dir) / (key + ".version"), MAX_VERSION)
        if len(raw) != marker["size"] or hashlib.sha256(raw).hexdigest() != key:
            raise Unavailable(CORRUPT)
        data = json.loads(raw)
        repo, identity = _repository(meta)
        if (data["schema"] != 1 or data["source"] != Path(run_dir).name
                or data["source"] != meta["runId"] or data["repo"] != repo or data["identity"] != identity
                or not all(data[k] == marker[k] for k in ("turn", "replyId", "at", "local", "shortTree"))
                or data["tree"][:12] != marker["shortTree"]
                or not all(OID.fullmatch(data[k]) for k in ("base", "tree", "head"))):
            raise Unavailable(CORRUPT)
        data["patch"] = base64.b64decode(data["patch"], validate=True)
        data["full"] = base64.b64decode(data["full"], validate=True)
        return data
    except Unavailable:
        raise
    except OSError:
        raise Unavailable(MISSING) from None
    except (TypeError, KeyError, ValueError):
        raise Unavailable(CORRUPT) from None


def starting_commit(version):
    """Reproduce and verify before reserving a child. Parent only the real
    integration base, excluding discarded history and previous commit messages."""
    repo, base, tree = version["repo"], version["base"], version["tree"]
    env = {**diff.GIT_IDENTITY_ENV, "GIT_NO_REPLACE_OBJECTS": "1", "GIT_NO_LAZY_FETCH": "1"}
    with tempfile.TemporaryDirectory(prefix="orc-reply-") as tmp:
        env["GIT_INDEX_FILE"] = os.path.join(tmp, "index")
        if diff._git_bytes(repo, ["read-tree", base], extra_env=env) is None:
            raise Unavailable("The original integration base is no longer available locally.")
        if version["full"]:
            path = Path(tmp) / "changes.patch"
            path.write_bytes(version["full"])
            if diff._git_bytes(repo, ["apply", "--cached", "--binary", "--whitespace=nowarn", str(path)],
                               extra_env=env) is None:
                raise Unavailable("Orc could not restore all files from this checkpoint.")
        if diff._git_text(repo, ["write-tree"], extra_env=env) != tree:
            raise Unavailable("The restored files do not match this checkpoint.")
        commit = diff._git_text(repo, ["commit-tree", tree, "-p", base, "-m",
                                      "Restore code through reply %d" % version["turn"]], extra_env=env)
        if not commit:
            raise Unavailable("Orc could not prepare the starting commit.")
        return commit
