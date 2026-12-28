"""The Git trees and paths for README comparisons in a run's whole branch."""
from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache
import hashlib
import html
import os
from pathlib import Path
import posixpath
import re
import stat
import tempfile
import threading
from urllib.parse import unquote
import weakref

import run_diff as diff
import run_search
import stat_cache


class Unavailable(Exception):
    """A failed live query is different from a successful empty diff."""


@dataclass(frozen=True)
class _Change:
    path: str
    old_path: str | None
    old_blob: str = ""
    blob: str = ""
    renamed_from: str | None = None
    prefixes: tuple[str, str] = ()


def _readme(path):
    return path and path.rsplit("/", 1)[-1].lower() == "readme.md"


@lru_cache(maxsize=128)
def _changed(repo, base, target):
    # A pathspec would hide a rename's source. Read only the raw records,
    # even when the branch includes large binary files or generated bundles.
    raw = diff._git_bytes(repo, [
        "diff", "--raw", "-z", "--no-abbrev", "--find-renames", "--no-ext-diff",
        "--no-textconv", "--diff-filter=AMRT", base, target, "--",
    ])
    if raw is None:
        raise ValueError("Cannot compare these trees")
    fields = iter(raw.split(b"\0"))
    changes = []
    for header in fields:
        if not header:
            break
        _, mode, old_blob, blob, status = header[1:].split()
        old = next(fields)
        path = next(fields) if status.startswith(b"R") else old
        if not mode.startswith(b"100"):
            continue
        try:
            name = path.decode()
            if _readme(name):
                previous = old.decode(errors="replace")
                added = status in (b"A", b"T") or (status.startswith(b"R") and not _readme(previous))
                if added or old_blob != blob:
                    changes.append(_Change(name, None if added else previous))
        except UnicodeDecodeError:
            continue
    return tuple(changes)


_INDEX = re.compile(rb"index ([0-9a-f]+)\.\.([0-9a-f]+)")


def _header(line):
    """Decode both sides before stripping prefixes, including Git's C quotes."""
    pair = line[11:].rstrip(b"\r\n")
    if pair.startswith(b'"'):
        left, separator, right = pair.partition(b'" "')
        if not separator:
            return None, ()
        left = run_search._unquote_path(left + b'"')
        right = run_search._unquote_path(b'"' + right)
    else:
        mid = len(pair) // 2
        if pair[mid:mid + 1] == b" " and pair[:mid] == pair[mid + 1:]:
            return run_search._unquote_path(pair[:mid]), ("", "")
        # Unquoted names can contain spaces. Match the repeated path.
        match = re.fullmatch(rb"([^/ ]+/)(.+) ([^/ ]+/)\2", pair)
        if not match:
            return None, ()
        return run_search._unquote_path(match[2]), (os.fsdecode(match[1]), os.fsdecode(match[3]))
    if left == right:
        return right, ("", "")
    src, slash, old = left.partition("/")
    dst, _, new = right.partition("/")
    if slash and old == new:
        return new, (src + "/", dst + "/")
    # Renames and copies name both repository paths in their own headers.
    return None, ()


def _saved_changes(filename):
    """Keep the saved patch authoritative after checkout removal. Read only
    headers, skipping pure renames, mode-only changes and deleted files."""
    changes = []
    in_header = identical = False
    with open(filename, "rb") as patch:
        for line in patch:
            if line.startswith(b"diff --git "):
                path, prefixes = _header(line)
                old = path
                in_header, identical = True, False
            elif not in_header:
                continue
            elif line.startswith(b"new file mode "):
                old = None
                in_header = line.startswith(b"new file mode 100")
            elif line.startswith(b"deleted file mode "):
                in_header = False
            elif line.startswith(b"similarity index 100%"):
                identical = True
            elif line.startswith((b"rename from ", b"copy from ")):
                old = run_search._unquote_path(line.split(b" ", 2)[2])
            elif line.startswith((b"rename to ", b"copy to ")):
                path = run_search._unquote_path(line.split(b" ", 2)[2])
                if _readme(path) and (line.startswith(b"copy ") or not _readme(old)):
                    if identical:
                        changes.append(_Change(path, None, renamed_from=old))
                        in_header = False
                    old = None
            elif match := _INDEX.match(line):
                old_blob, blob = (oid.decode() for oid in match.groups())
                regular = not line[match.end():].strip() or line[match.end():].strip().startswith(b"100")
                if regular and _readme(path) and old_blob != blob and blob.strip("0"):
                    changes.append(_Change(path, old, old_blob, blob, prefixes=prefixes))
                in_header = False
            elif line.startswith(b"@@ "):
                # Old patches without index lines still identify the change.
                if _readme(path):
                    changes.append(_Change(path, old))
                in_header = False
    return tuple(changes)


_PATCHES = stat_cache.FileCache(_saved_changes, limit=64)
_AUTHORITY = stat_cache.FileCache(stat_cache.read_json, limit=64)


@lru_cache(maxsize=128)
def _blobs(repo, tree, paths):
    """Verify the saved sides independently. A reused branch can still
    contain the same path but a completely different README."""
    if not tree or not paths:
        return {}
    if len(paths) > 1 and sum(len(os.fsencode(p)) + 3 for p in paths) > 16000:
        mid = len(paths) // 2
        return {**_blobs(repo, tree, paths[:mid]), **_blobs(repo, tree, paths[mid:])}
    raw = diff._git_bytes(repo, ["--literal-pathspecs", "ls-tree", "-z", tree, "--", *paths])
    if raw is None:
        # A timeout must not turn into a permanent negative cache entry.
        raise ValueError("Could not verify saved blobs")
    blobs = {}
    for entry in raw.split(b"\0"):
        if entry.startswith(b"100"):
            header, path = entry.split(b"\t", 1)
            blobs[path.decode()] = header.split()[2].decode()
    return blobs


def _verify(repo, tree, paths):
    try:
        return _blobs(repo, tree, paths)
    except ValueError:
        return {}


def _side(tree, path, expected, blobs):
    if not tree or not path:
        return None
    if blobs is not None and (path not in blobs or not blobs[path].startswith(expected)):
        return None
    return {"tree": tree, "path": path}


def _documents(repo, base, target, saved, prefix):
    before = after = None
    if saved is None:
        if not base or not target or base == target:
            return []
        changes = _changed(repo, base, target)
    else:
        changes = saved
        before = _verify(repo, base, tuple(c.old_path or c.renamed_from for c in changes
                                           if c.old_path or c.renamed_from))
        after = _verify(repo, target, tuple(c.path for c in changes))
    # Saved trees here are pinned independently. A legacy patch may omit
    # an object ID. Require the regular blob at that path in all cases.
    return [
        {"name": prefix + c.path, "repo": repo, "isNew": c.old_path is None,
         "before": _side(base, c.old_path, c.old_blob, before),
         "after": _side(target, c.path, before.get(c.renamed_from, "") if c.renamed_from else c.blob, after)}
        for c in changes
    ]


def _postimages(filename):
    """Without a base, demand a full postimage ID for every changed path.
    A rename without an index line or a truncated patch cannot prove a tree."""
    blobs = {}
    pending = False
    with open(filename, "rb") as patch:
        for line in patch:
            if line.startswith(b"diff --git "):
                if pending or len(blobs) >= 4096:
                    return None
                path, _ = _header(line)
                pending = True
            elif pending and (match := _INDEX.match(line)):
                if not path or path in blobs or "\0" in path or "\ufffd" in path:
                    return None
                blobs[path] = match[2].decode()
                pending = False
            elif pending and line.startswith((b"@@ ", b"rename ", b"copy ")):
                return None
    return None if pending else blobs


_POSTIMAGES = stat_cache.FileCache(_postimages, limit=8)


def _matches_postimages(repo, tree, patch_path):
    expected = _POSTIMAGES.get(patch_path)
    if not expected or any(len(oid) != len(tree) for oid in expected.values()):
        return False
    try:
        blobs = _blobs(repo, tree, tuple(expected))
    except ValueError:
        return False
    return all(blobs.get(path, "0" * len(tree)) == oid for path, oid in expected.items())


def _saved_after(repo, tree, saved, prefix, patch_path, *, committed=None):
    # Without the base we cannot replay the full patch. Require the
    # complete saved ID for each regular blob in the independently pinned tree.
    if tree and not _matches_postimages(repo, committed or tree, patch_path):
        tree = None
    docs = _documents(repo, None, tree, saved, prefix)
    for doc, change in zip(docs, saved):
        if not tree or len(change.blob) != len(tree) or not diff.HEX_OID.fullmatch(change.blob):
            doc["after"] = None
    return docs


def _base_tree(repo, info, meta, head):
    # Use run_diff's default-branch inference only when no base was recorded.
    # A missing recorded commit must not silently turn into today's main.
    configured = diff._configured_base_commit(meta)
    if configured:
        base = diff._resolve_commit_tree(repo, info, configured)
    elif head and not meta.get("buildBaseCommit"):
        base = diff._branch_base(repo, meta, head, info=info)
    else:
        return None
    return base and base[1]


# The temporary index alone would still leave raw unfiltered files in the
# project's object database. Keep the private store alive only while a listing
# or in-flight picture references this particular checkout snapshot.
_snapshots = weakref.WeakValueDictionary()
_snapshot_lock = threading.Lock()


class _Snapshot:
    def __init__(self, probe, paths, removed, omitted=()):
        directory = tempfile.TemporaryDirectory(prefix="orc-readme-")
        weakref.finalize(self, directory.cleanup)
        self.objects = directory.name
        alternate = Path(probe.info.common_dir) / "objects"
        if any(c in str(alternate) for c in "\r\n"):
            raise ValueError("Invalid alternate object path")
        info = Path(self.objects) / "info"
        info.mkdir()
        (info / "alternates").write_bytes(os.fsencode(alternate) + b"\n")
        with diff.local_only(self.objects):
            self.working = diff._working_tree_from_probe(probe, paths=paths, removed=removed, omitted=omitted)


def _prioritize_pictures(probe, base, working, removed, pictures):
    # Only when the dirty images exceed the disk budget, read the changed
    # documents from a document-only Git tree. Never open working paths.
    snapshot = _Snapshot(probe, tuple(working), tuple(removed - working))
    mentioned, exact = set(), set()
    if snapshot.working:
        with diff.local_only(snapshot.objects):
            tree = snapshot.working[1]
            for change in _changed(probe.cwd, base, tree)[:64]:
                spec = tree + ":" + change.path
                size = diff._git_text(probe.cwd, ["cat-file", "-s", spec])
                if size and int(size) <= 512 * 1024:
                    text = diff._git_text(probe.cwd, ["cat-file", "blob", spec]) or ""
                    decoded = unquote(html.unescape(text))
                    for path in pictures:
                        name = os.path.basename(path)
                        if name in text or name in decoded:
                            mentioned.add(path)
                            relative = posixpath.relpath(path, posixpath.dirname(change.path) or ".")
                            if any(candidate in decoded for candidate in (relative, "/" + path)):
                                exact.add(path)
    return sorted(pictures, key=lambda p: (p not in exact, p not in mentioned, pictures[p], p))


_SNAPSHOT_BYTES = 48 * 1024 * 1024


def _snapshot(probe, base):
    # Unrelated working edits cannot affect a pinned document. Keep the same
    # preview during code edits, including when a long page is open.
    signature, working, removed = [], set(), set()
    remaining = _SNAPSHOT_BYTES
    renames = {}
    unchanged = set()
    pictures, oversized = {}, set()
    # A removed README may have moved to a non-README path. Include
    # competing destinations so Git cannot pair it with a similar addition.
    competing = any(_readme(p) and not os.path.lexists(os.path.join(probe.cwd, p))
                    for p in probe.dirty_paths)
    if not competing:
        competing = bool(diff._git_bytes(probe.cwd, [
            "diff", "--no-renames", "--diff-filter=D", "--name-only", "-z",
            base, probe.head, "--", ":(icase,glob)**/README.md",
        ]))
    # Porcelain records precede their paths. Preserve the staged object IDs,
    # even when the replacement file has the same byte count and mtime.
    for entry in probe.sig[1]:
        if isinstance(entry, bytes):
            status = entry
            destination = True
            continue
        path = entry[0]
        if status.startswith(b"1 M. "):
            fields = status.split(b" ", 8)
            if fields[6] == fields[7] and fields[3] != fields[4]:
                unchanged.add(path)
                continue
        if destination and status.startswith(b"2 R"):
            original = os.fsdecode(status.partition(b"\0")[2])
            if _readme(original) and _readme(path):
                renames[path] = original
        candidate = competing and status.startswith((b"? ", b"1 A", b"1 D", b"1 .D", b"2 "))
        if candidate or _readme(path) or not posixpath.splitext(path)[1] or path.lower().endswith(
                (".png", ".jpg", ".jpeg", ".gif", ".webp", ".avif", ".svg", ".bmp", ".apng", ".ico", ".jfif", ".jpe", ".pjpeg", ".pjp")):
            # An unstaged deletion can be below a directory now replaced
            # by a symlink. Never probe through that replacement.
            if not destination or (status.startswith((b"1 ", b"2 ")) and b"D" in status[2:4]):
                signature.append((status, path, None))
                removed.add(path)
                destination = False
                continue
            try:
                st = os.lstat(os.path.join(probe.cwd, path))
                fingerprint = (st.st_ino, st.st_ctime_ns, st.st_mtime_ns, st.st_size)
            except OSError:
                fingerprint = None
            signature.append((status, path, fingerprint))
            # Missing and oversized files must not silently expose HEAD's
            # older picture. The overlay also handles file/directory swaps.
            if not fingerprint or not stat.S_ISREG(st.st_mode):
                removed.add(path)
            elif _readme(path):
                if st.st_size > 512 * 1024 or st.st_size > remaining:
                    oversized.add(path)
                    destination = False
                    continue
                remaining -= st.st_size
                working.add(path)
            elif st.st_size <= 8 * 1024 * 1024:
                pictures[path] = st.st_size
            else:
                removed.add(path)
        destination = False
    if not signature:
        return None
    key = (probe.info.repo_id, base, probe.head, tuple(signature))
    with _snapshot_lock:
        existing = _snapshots.get(key)
    if existing:
        return existing
    order = pictures
    if sum(pictures.values()) > remaining:
        order = _prioritize_pictures(probe, base, working, removed, pictures)
    for path in order:
        if pictures[path] <= remaining:
            working.add(path)
            remaining -= pictures[path]
        else:
            removed.add(path)
    new = _Snapshot(probe, tuple(sorted(working)), tuple(sorted(removed - working)),
                    tuple(sorted(oversized - working)))
    new.renames = renames
    new.unchanged = unchanged
    new.oversized = oversized
    new.omitted = oversized - working
    new.deleted = removed - working - oversized
    if not new.working or not probe.sig:
        return new
    with _snapshot_lock:
        return _snapshots.setdefault(key, new)


def _live_documents(probe, meta, prefix, patch_path=None):
    if not probe.head:
        raise ValueError("No checkout head")
    base = _base_tree(probe.cwd, probe.info, meta, probe.head)
    head = diff._resolve_commit_tree(probe.cwd, probe.info, probe.head)
    if not head:
        raise ValueError("Missing live revision")
    missing_base = not base
    if missing_base:
        saved = _PATCHES.get(patch_path) if patch_path else None
        if not saved and (probe.clean or not any(_readme(p) for p in probe.dirty_paths)):
            return None
        # HEAD can identify working edits, but cannot supply the missing
        # branch baseline. Never display it as the run's Before revision.
        base = head[1]
    if probe.clean and not missing_base:
        return _documents(probe.cwd, base, head[1], None, prefix)
    if not missing_base and not any(_readme(p) for p in probe.dirty_paths) and not _changed(probe.cwd, base, head[1]):
        return []
    snapshot = None if probe.clean else _snapshot(probe, base)
    if not snapshot:
        if missing_base:
            return _saved_after(probe.cwd, head[1], saved, prefix, patch_path) if saved else None
        return _documents(probe.cwd, base, head[1], None, prefix)
    if snapshot.working:
        with diff.local_only(snapshot.objects):
            docs = _documents(probe.cwd, base, snapshot.working[1], None, prefix)
        missing = tuple(sorted(snapshot.omitted))
        for doc in docs:
            if doc["name"].removeprefix(prefix) in snapshot.oversized:
                doc["after"] = None
    else:
        docs = [dict(doc, after=None) for doc in _documents(probe.cwd, base, head[1], None, prefix)
                if doc["name"] not in {prefix + p for p in snapshot.deleted}]
        missing = tuple(p for p in probe.dirty_paths if _readme(p) and p not in snapshot.deleted and p not in snapshot.unchanged)
    if missing:
        known = {doc["name"] for doc in docs}
        originals = _verify(probe.cwd, base, (*missing, *snapshot.renames.values()))
        for path in missing:
            if prefix + path not in known:
                old = path if path in originals else snapshot.renames.get(path)
                before = {"tree": base, "path": old} if old in originals else None
                docs.append(dict(name=prefix + path, repo=probe.cwd, before=before,
                                 after=None, isNew=not before))
    if not snapshot.working and not docs and not snapshot.deleted and not snapshot.unchanged:
        raise ValueError("Missing working tree")
    saved_status = {prefix + c.path: c.old_path is None for c in saved or ()} if missing_base else {}
    for doc in docs:
        if missing_base:
            doc["before"] = None
            doc["isNew"] = saved_status.get(doc["name"], doc["isNew"])
        doc["snapshot"] = snapshot
    if missing_base and saved:
        # HEAD-to-working changes only cover the dirty paths. Keep the
        # other names. Validate the patch against HEAD before overlaying
        # later local edits such as a new image at the same path.
        known = {doc["name"] for doc in docs}
        remaining = [c for c in saved if prefix + c.path not in known and c.path not in snapshot.deleted]
        tree = snapshot.working[1] if snapshot.working else None
        with diff.local_only(snapshot.objects):
            for doc in _saved_after(probe.cwd, tree, remaining, prefix, patch_path, committed=head[1]):
                doc["snapshot"] = snapshot
                docs.append(doc)
    return docs


def _patch_digest(path):
    digest = hashlib.sha256()
    with open(path, "rb") as patch:
        for block in iter(lambda: patch.read(65536), b""):
            digest.update(block)
    return digest.digest()


_DIGESTS = stat_cache.FileCache(_patch_digest, limit=64)


@lru_cache(maxsize=64)
def _comparison_digest(repo, base, target, without_index=False, abbreviated=False, prefixes=()):
    if abbreviated or prefixes:
        options = [] if abbreviated else ["--binary", "--full-index"]
        if prefixes == ("", ""):
            options.append("--no-prefix")
        elif prefixes:
            options += ["--src-prefix=" + prefixes[0], "--dst-prefix=" + prefixes[1]]
        patch = diff._git_bytes(repo, ["diff", "--no-ext-diff", "--no-textconv", "--no-color",
                                       *options, base, target, "--"], timeout=30)
    else:
        patch = diff._git_diff_trees(repo, base, target)
    if not patch:
        raise ValueError("Cannot verify the merge against the saved change")
    if without_index:
        # Without index lines an abbreviated binary diff identifies a
        # filename only. Never accept that as proof of image contents.
        if re.search(rb"^Binary files .* differ$", patch, flags=re.M):
            return None
        patch = re.sub(rb"^index [0-9a-f]+\.\.[0-9a-f]+[^\n]*\n", b"", patch, flags=re.M)
    return hashlib.sha256(patch).digest()


def _repository(run_dir, meta, participant, primary, prefix):
    failed = False
    patch_path = os.path.join(run_dir, "diff.patch") if primary else None
    settled = meta.get("status") in diff.TERMINAL_NO_LIVE_STATUSES or meta.get("status") == "complete"
    try:
        probe = None if settled else diff._probe_live_checkout(meta, max_age=diff.LIVE_PROBE_THROTTLE_ACTIVE)
        if probe:
            docs = _live_documents(probe, meta, prefix, patch_path)
            if docs is not None:
                return docs
    except (OSError, ValueError):
        # Never present a branch tip as a failed working copy. A saved
        # change may still identify the original page.
        failed = True

    # Ship writes diff.patch for the primary repository only. Never reuse
    # that patch, the primary branch or its base for another participant.
    saved = _PATCHES.get(patch_path) if patch_path else None
    if failed and not saved:
        raise Unavailable()
    if saved == ():
        return []
    # A mutable branch name cannot authenticate a saved revision, even
    # when its README blob matches. The referenced images can still differ.
    pinned = saved is not None or settled
    tip = diff._repo_branch_tip({**meta, "branch": None} if pinned else meta)
    if tip:
        repo, info, commit = tip
    else:
        path = meta.get("mainRepoPath") or meta.get("repoPath")
        if not path:
            return _documents("", None, None, saved, prefix) if saved else []
        repo = os.path.realpath(os.path.expanduser(path))
        info, commit = diff._repo_info(repo), None
    recorded = False
    if info and not failed:
        authority = _AUTHORITY.get(os.path.join(run_dir, "delivery-authority.json"))
        participants = authority.get("participants") if isinstance(authority, dict) else None
        # A recorded feature parent identifies a true merge. For a
        # fast-forward an older proof on the same branch is insufficient.
        feature_parent = None
        if participants and settled and commit and saved is None:
            feature_parent = diff._git_text(repo, ["rev-parse", "--verify", commit + "^2"])
        for entry in participants or ():
            if (isinstance(entry, dict) and entry.get("participantId") == participant
                    and entry.get("base") == diff._configured_base_commit(meta)
                    and (saved is not None or not commit or entry.get("head") == feature_parent)
                    and diff._resolve_commit_tree(repo, info, entry.get("head"))):
                commit = entry["head"]
                recorded = True
                break
    transaction = meta.get("mergeMainTransaction")
    source = transaction.get("sourceHead") if isinstance(transaction, dict) else None
    if info and settled and saved is None:
        # The source can be either parent, or the whole commit after a fast
        # forward. Orc records the actual branch head in the merge transaction.
        if diff._resolve_commit_tree(repo, info, source):
            commit = source
        elif commit and not recorded:
            # A fast-forward may end at the feature's own merge commit.
            # Parent order alone cannot identify the destination. As in
            # Files, keep the configured baseline unless Orc recorded it.
            destination = transaction.get("targetHead") if isinstance(transaction, dict) else None
            if (diff._resolve_commit_tree(repo, info, destination)
                    and diff._git_bytes(repo, ["merge-base", "--is-ancestor", destination, commit]) is not None):
                meta = {**meta, "buildBaseCommit": destination}
    target = diff._resolve_commit_tree(repo, info, commit) if info and commit and not failed else None
    base = _base_tree(repo, info, meta, commit if saved is None else None) if info else None
    legacy = saved and any(not c.blob and not c.renamed_from for c in saved)
    if saved and info and not failed:
        # Matching README text alone cannot authenticate the images. The
        # recorded proof binds the patch by digest. Otherwise require an
        # exact full comparison, including for a retained or reused branch.
        expected = _DIGESTS.get(os.path.join(run_dir, "diff.patch"))
        proof = authority.get("diff") if isinstance(authority, dict) else None
        bound = recorded and isinstance(proof, dict) and expected and proof.get("sha256") == expected.hex()
        if not bound or legacy:
            candidates = [commit, source, meta.get("mergeCommit")]
            merge = meta.get("mergeCommit")
            if isinstance(merge, str) and diff.HEX_OID.fullmatch(merge):
                candidates.append(diff._git_text(repo, ["rev-parse", "--verify", merge + "^2"]))
            branch = diff._repo_branch_tip(meta)
            if branch and branch[0] == repo:
                candidates.append(branch[2])
            if not bound:
                target = None
            prefixes = next((c.prefixes for c in saved if c.prefixes), ())
            for candidate in dict.fromkeys(c for c in candidates if isinstance(c, str)):
                revision = diff._resolve_commit_tree(repo, info, candidate)
                if not revision:
                    continue
                # A patch cannot identify unchanged assets on an inferred
                # base. Only infer from an independently recorded revision.
                baseline = base
                if not baseline and candidate in (source, meta.get("mergeCommit")):
                    baseline = _base_tree(repo, info, meta, revision[0])
                if not baseline:
                    continue
                try:
                    for short in (False, True):
                        if _comparison_digest(repo, baseline, revision[1], bool(legacy), short, prefixes) == expected:
                            return _documents(repo, baseline, revision[1], None, prefix)
                except ValueError:
                    continue
            if not bound and not base and settled and (revision := diff._resolve_commit_tree(repo, info, source)):
                return _saved_after(repo, revision[1], saved, prefix, patch_path)
    return _documents(repo, base, target and target[1], saved, prefix)


@diff.local_only()
def documents(run_dir: str, meta: dict) -> list[dict]:
    """Changed READMEs, each side pinned to a tree or absent if unverifiable."""
    roster = [r for r in meta.get("repositories") or [] if isinstance(r, dict)]
    primary = next((r for r in roster if r.get("primary")), {})
    others = [r for r in roster if not r.get("primary")]
    result = []
    unavailable = []
    for entry in [primary, *others]:
        main = entry is primary
        state = {**entry, **meta} if main else {**entry, "status": meta.get("status")}
        if not state.get("repoPath"):
            state["repoPath"] = entry.get("path")
        participant = entry.get("id") or meta.get("primaryRepositoryId") or "primary"
        prefix = f"{participant}/" if others else ""
        try:
            result.extend(_repository(run_dir, state, participant, main, prefix))
        except (Unavailable, OSError, ValueError):
            unavailable.append(prefix)
    if unavailable and not result:
        raise Unavailable()
    for prefix in unavailable:
        result.append(dict(name=prefix + "README previews", repo="", before=None, after=None, isNew=False,
                           unavailable=True))

    return result
