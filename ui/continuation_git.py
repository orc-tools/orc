"""Transfer a linear Git delta between checkouts sharing an exact base.

Only changed UTF-8 files and the original commit records cross the wire. No
checkout, patch, clean/smudge filter or hook gets to interpret their contents.
"""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import tempfile
import unicodedata

_LIMIT = 8 * 1024 * 1024
_FILE = 1024 * 1024
_COMMITS = 64
_CHANGES = 512
_MODES = {"100644": 0o644, "100755": 0o755}
_SHA = re.compile("[a-f0-9]{40}")
_UNSAFE = "Can't safely continue this Git state. Keep working on the source or retry from a clean, matching worktree."
_SECRET = "A tracked file or commit may contain credentials. Remove them from the changes and history before retrying."
_LARGE = "This change is too large to continue. Reduce the changes or continue on the source."
_DIRTY = "Destination has local changes or conflicting files. Retry in a fresh worktree at the original base."

_CREDENTIAL = re.compile(
    r"-----BEGIN [^-\r\n]*PRIVATE KEY-----|\b(?:AKIA|ASIA)[A-Z0-9]{16}\b"
    r"|\b(?:gh[pousr]_|github_pat_|glpat-|sk-(?:proj-)?|[sr]k_(?:live|test)_|xox[baprs]-|AIza)[\w.-]{10,}"
    r"|\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]+"
    r"|\b\w+://[^\s/:@]+:[^\s/@]+@|\bhttps?://[^\s/@]+@|\bbearer\s+[\w./+=~-]{8,}"
    r"|\bbasic\s+(?=[A-Za-z0-9+/]*[0-9+/=])[A-Za-z0-9+/=]{8,}"
    r"|(?:password|passwd|token|secret|(?:api|private|auth|access)[_ -]?key(?:_id)?|authorization)"
    r"""['"]?\s*(?:[:=]|\bis\b)\s*['"]?[^\s'"\x60,;}{]{3,}""", re.I)
_PRIVATE_PATH = re.compile(
    r"(^|/)(?:\.env[^/]*|\.ssh|\.aws|\.gnupg|\.npmrc|\.pypirc|\.netrc|\.git-credentials|\.kube|"
    r"\.docker|\.azure|\.config/gcloud|\.gitconfig|\.codex|\.claude|auth\.json|\.yarnrc(?:\.yml)?|"
    r"id_(?:rsa|dsa|ed25519|ecdsa)[^/]*|[^/]*(?:credentials?|secrets?|tokens?|passwords?)(?:[._-][^/]*)?"
    r"|[^/]+\.(?:pem|key|p12|pfx|jks|kdbx))(/|$)", re.I)


def sensitive(text: str) -> bool:
    """Conservative credential check for conversation, file and commit text."""
    return bool(_CREDENTIAL.search(text))


def _require(ok, message=_UNSAFE):
    if not ok:
        raise ValueError(message)


def _path(name):
    _require(isinstance(name, str) and len(name.encode()) <= 1024 and name.count("/") < 64)
    for part in name.split("/"):
        _require(part and len(part.encode()) <= 255 and not part.endswith((" ", ".")) and
                 not re.search(r'[\\:*?"<>|\x00-\x1f\x7f]', part) and
                 not re.fullmatch(r"\.git|git~\d+|\.gitmodules|\.gitattributes|"
                                  r"(?:con|prn|aux|nul|com\d|lpt\d)(?:\..*)?", part, re.I) and
                 not any(unicodedata.category(c) == "Cf" for c in part))


def _private(name):
    return bool(_PRIVATE_PATH.search(name)) or sensitive(name)


def _text(data):
    _require(len(data) <= _FILE, _LARGE)
    text = data.decode()
    _require(not re.search(r"[\x00-\x08\x0e-\x1f\x7f]", text),
             "Binary changes can't be continued. Continue on the source.")
    return text


def _oid(kind, data):
    return hashlib.sha1(f"{kind} {len(data)}\0".encode() + data).hexdigest()


class _Git:
    def __init__(self, repo):
        self.root = Path(repo).resolve(strict=True)
        self.env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
        self.env.update(GIT_NO_LAZY_FETCH="1", GIT_ALLOW_PROTOCOL="", GIT_NO_REPLACE_OBJECTS="1",
                        GIT_OPTIONAL_LOCKS="0", GIT_TERMINAL_PROMPT="0")
        _require(Path(self.line("rev-parse", "--show-toplevel")).samefile(self.root))
        self.directory = Path(self.line("rev-parse", "--absolute-git-dir"))
        for marker in ("MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "rebase-apply",
                       "rebase-merge", "sequencer", "index.lock"):
            _require(not (self.directory / marker).exists())
        _require(self.line("config", "--bool", "--default=false", "core.sparseCheckout") == "false")
        self.filemode = self.line("config", "--bool", "--default=true", "core.fileMode") == "true"

    def run(self, *args, data=b"", codes=(0,)):
        result = subprocess.run(
            ["git", "-c", "core.fsmonitor=false", "-c", "core.hooksPath=" + os.devnull,
             "-c", "core.splitIndex=false", "-c", "core.untrackedCache=false", *args],
            cwd=self.root, env=self.env, input=data, timeout=30,
            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        _require(result.returncode in codes)
        return result.stdout

    def line(self, *args, **kwargs):
        return self.run(*args, **kwargs).decode().rstrip("\n")

    def records(self, *args):
        return self.run(*args).decode().split("\0")[:-1]

    def read(self, kind, oid):
        _require(int(self.line("cat-file", "-s", oid)) <= _FILE, _LARGE)
        data = self.run("cat-file", kind, oid)
        _require(_oid(kind, data) == oid)
        return _text(data)

    def tree(self, commit):
        entries = {}
        for row in self.records("ls-tree", "-rz", commit):
            meta, name = row.split("\t", 1)
            mode, kind, oid = meta.split()
            _require(mode in _MODES and kind == "blob")
            entries[name] = (mode, oid)
        return entries

    def crlf_paths(self):
        """Windows checkouts can contain CRLF for an unchanged LF blob."""
        auto = self.line("config", "--default=false", "core.autocrlf").lower() in ("true", "input")
        paths = set()
        for row in self.records("ls-files", "--eol", "-z"):
            info, name = row.split("\t", 1)
            index, work, attr = info.split(maxsplit=2)
            if (index in ("i/lf", "i/none") and work in ("w/crlf", "w/mixed")
                    and (attr.startswith("attr/text") or (auto and attr.strip() == "attr/"))):
                paths.add(name)
        return paths

    def index(self):
        entries = {}
        for row in self.records("ls-files", "-svz"):
            meta, name = row.split("\t", 1)
            flag, mode, oid, stage = meta.split()
            _require(flag == "H" and mode in _MODES and stage == "0",
                     "Resolve conflicts, symlinks, submodules or hidden index entries before retrying.")
            entries[name] = (mode, oid)
        # Intent-to-add looks like a staged empty file in ls-files.
        empty = _oid("blob", b"")
        if any(oid == empty for _, oid in entries.values()):
            args = ("diff-index", "--cached", "--raw", "-z", "--no-renames")
            _require(self.run(*args, "--ita-visible-in-index", "HEAD") ==
                     self.run(*args, "--ita-invisible-in-index", "HEAD"))
        return entries


def _commit(raw):
    _require(not sensitive(raw), _SECRET)
    header, blank, _ = raw.partition("\n\n")
    match = re.fullmatch(
        r"tree ([a-f0-9]{40})\nparent ([a-f0-9]{40})\n"
        r"author [^\n]+ <[^<>\n]*> \d+ [+-]\d{4}\ncommitter [^\n]+ <[^<>\n]*> \d+ [+-]\d{4}"
        r"(?:\nencoding UTF-8)?(?:\ngpgsig [^\n]+(?:\n [^\n]*)*)?", header)
    _require(blank and match, "Only linear, single-parent UTF-8 commits can continue. Continue on the source.")
    return match.groups()


def _delta(git, before, after):
    changes, size = {}, 0
    for name in sorted(before.keys() | after.keys()):
        if before.get(name) == after.get(name):
            continue
        _require(len(changes) < _CHANGES, _LARGE)
        _path(name)
        _require(not _private(name), _SECRET)
        changes[name] = None
        if name in after:
            mode, oid = after[name]
            text = git.read("blob", oid)
            _require(not sensitive(text), _SECRET)
            changes[name] = [mode, text]
        size = _budget(size, name, changes[name])
    return changes


def _bound(value):
    _require(len(json.dumps(value)) <= _LIMIT, _LARGE)


def _budget(size, name, value):
    size += len(json.dumps({name: value}))
    _require(size <= _LIMIT, _LARGE)
    return size


def _disk(root, name, indexed, filemode, crlf=False):
    path = root / name
    for parent in path.parents:
        if parent == root:
            break
        _require(not parent.is_symlink())
    try:
        info = path.lstat()
    except FileNotFoundError:
        _require(indexed)
        return None
    _require(stat.S_ISREG(info.st_mode))
    _require(indexed or info.st_size <= _FILE, _LARGE)
    mode = "100755" if info.st_mode & stat.S_IXUSR else "100644"
    if indexed and not filemode:
        mode = indexed[0]
    # Compare raw bytes even when Git would trust cached stats or run a filter.
    digest = hashlib.sha1(f"blob {info.st_size}\0".encode())
    with os.fdopen(os.open(path, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0)), "rb") as stream:
        for block in iter(lambda: stream.read(131072), b""):
            digest.update(block)
        if indexed == (mode, digest.hexdigest()):
            return False
        stream.seek(0)
        raw = stream.read(_FILE + 1)
        if crlf:
            _require(len(raw) <= _FILE, _LARGE)
            raw = raw.replace(b"\r\n", b"\n")
            if indexed == (mode, _oid("blob", raw)):
                return False
        return [mode, _text(raw)]


def _work(git, index, clean=False):
    edits, new, excluded, size = {}, {}, 0, 0
    others = git.records("ls-files", "--others", "--exclude-standard", "-z")
    _require(not clean or not others, _DIRTY)
    crlf = git.crlf_paths()
    for name, entry in index.items():
        value = _disk(git.root, name, entry, git.filemode, name in crlf)
        if value is not False:
            _require(not clean, _DIRTY)
            _require(len(edits) < _CHANGES, _LARGE)
            _path(name)
            _require(not _private(name) and (not value or not sensitive(value[1])), _SECRET)
            edits[name] = value
            size = _budget(size, name, value)
    for name in others:
        _path(name)
        if _private(name):
            excluded += 1
            continue
        value = _disk(git.root, name, None, git.filemode)
        if sensitive(value[1]):
            excluded += 1
            continue
        _require(len(new) < _CHANGES, _LARGE)
        new[name] = value
        size = _budget(size, name, value)
    return edits, new, excluded


def _summary(history, staged, edits, new, excluded):
    paths = set(staged) | set(edits) | set(new)
    _require(edits.keys().isdisjoint(new))
    _require(len(staged) + len(edits) + len(new) + sum(len(d) for _, d in history) <= _CHANGES, _LARGE)
    for _, delta in history:
        paths.update(delta)
    return dict(commits=len(history), staged=len(staged), edits=len(edits), new=len(new),
                excluded=excluded, paths=sorted(paths))


def _portable(paths, base):
    # A new src/util next to an unchanged SRC/main aliases a directory on Mac.
    names = set(paths) | base.keys()
    seen = {}
    for name in names:
        parts = name.split("/")
        for i in range(1, len(parts) + 1):
            prefix = "/".join(parts[:i])
            key = unicodedata.normalize("NFD", prefix).casefold()
            _require(seen.setdefault(key, prefix) == prefix and (prefix == name or prefix not in names),
                     "Some names collide across filesystems. Rename conflicting files before retrying.")


def capture(repo: str, base: str) -> dict:
    """Read without refreshing the source index or sending unrelated objects."""
    try:
        git = _Git(repo)
        _require(isinstance(base, str) and _SHA.fullmatch(base) and git.line("cat-file", "-t", base) == "commit")
        head = current = git.line("rev-parse", "HEAD")
        history = []
        head_tree = tree = git.tree(head)
        while current != base:
            _require(len(history) < _COMMITS, _LARGE)
            raw = git.read("commit", current)
            _, current = _commit(raw)
            parent = git.tree(current)
            history.append([raw, _delta(git, parent, tree)])
            _bound(history)
            tree = parent
        history.reverse()
        index = git.index()
        staged = _delta(git, head_tree, index)
        edits, new, excluded = _work(git, index)
        result = dict(base=base, head=head, history=history, staged=staged, edits=edits, new=new,
                      summary=_summary(history, staged, edits, new, excluded))
        _portable(result["summary"]["paths"], tree)
        _require(not _ignored(git, result["summary"]["paths"]),
                 "A changed path matches local ignore rules. Remove ignored changes or keep working here.")
        _bound(result)
        _require(head == git.line("rev-parse", "HEAD") and index == git.index())
        return result
    except (OSError, subprocess.SubprocessError, UnicodeError, TypeError, RecursionError):
        raise ValueError(_UNSAFE) from None


def _validate(snapshot):
    _bound(snapshot)
    _require(type(snapshot) is dict and set(snapshot) ==
             {"base", "head", "history", "staged", "edits", "new", "summary"})
    history = snapshot["history"]
    _require(type(history) is list and len(history) <= _COMMITS)
    parent = snapshot["base"]
    _require(_SHA.fullmatch(parent))
    for item in history:
        _require(type(item) is list and len(item) == 2)
        raw, _ = item
        _require(_commit(_text(raw.encode()))[1] == parent)
        parent = _oid("commit", raw.encode())
    _require(parent == snapshot["head"])
    for changes in [item[1] for item in history] + [snapshot[k] for k in ("staged", "edits", "new")]:
        _require(type(changes) is dict)
        for name, value in changes.items():
            _path(name)
            _require(not _private(name), _SECRET)
            if value is not None:
                _require(type(value) is list and len(value) == 2 and value[0] in _MODES)
                _require(not sensitive(_text(value[1].encode())), _SECRET)
    summary = snapshot["summary"]
    count = summary["excluded"]
    _require(type(count) is int and count >= 0)
    expected = _summary(history, snapshot["staged"], snapshot["edits"], snapshot["new"], count)
    _require(summary == expected and all(type(summary[k]) is int for k in expected if k != "paths"))


def _advance(git, entries, changes, *, write=True, new=False):
    records = []
    for name, value in changes.items():
        if new:
            _require(name not in entries and value is not None)
        elif not write:
            _require(name in entries)
        if value is None:
            _require(name in entries)
            del entries[name]
            mode, oid = "0", "0" * 40
        else:
            mode, text = value
            data = text.encode()
            oid = _oid("blob", data)
            _require(entries.get(name) != (mode, oid))
            entries[name] = (mode, oid)
            if write:
                _require(git.line("hash-object", "-w", "--no-filters", "--stdin", data=data) == oid)
        records.append(f"{mode} {oid}\t{name}\0")
    if write and records:
        git.run("update-index", "-z", "--index-info", data="".join(records).encode())


def _prepare(git, snapshot, base, scratch, objects):
    # Quarantine received objects until *every* commit tree and layer agrees.
    git.env.update(GIT_OBJECT_DIRECTORY=str(scratch), GIT_ALTERNATE_OBJECT_DIRECTORIES=str(objects),
                   GIT_INDEX_FILE=str(scratch / "index"))
    try:
        git.run("read-tree", snapshot["base"])
        entries = base.copy()
        files = {}
        for raw, delta in snapshot["history"]:
            _advance(git, entries, delta)
            _require(git.line("write-tree") == _commit(raw)[0])
            git.run("hash-object", "-t", "commit", "-w", "--stdin", data=raw.encode())
            files.update(delta)
        _advance(git, entries, snapshot["staged"])
        _require(git.index() == entries)
        index = entries.copy()
        for key in ("edits", "new"):
            _advance(git, entries, snapshot[key], write=False, new=key == "new")
        for key in ("staged", "edits", "new"):
            files.update(snapshot[key])
        return index, files
    finally:
        for name in ("GIT_OBJECT_DIRECTORY", "GIT_ALTERNATE_OBJECT_DIRECTORIES", "GIT_INDEX_FILE"):
            git.env.pop(name)


def _ignored(git, paths, *args):
    if not paths:
        return set()
    names = "".join(name + "\0" for name in paths).encode()
    ignored = git.run(*args, "check-ignore", "--no-index", "-z", "--stdin", data=names, codes=(0, 1))
    return set(ignored.decode().split("\0")[:-1])


def _check_ignores(git, files, preview):
    # A change to ignore rules could expose previously ignored local files.
    preserved = set()
    if any(Path(name).name == ".gitignore" for name in files):
        preserved.update(git.records("ls-files", "--others", "--ignored", "--exclude-standard", "-z"))
    paths = preserved | files.keys()
    if not paths:
        return
    # Check local excludes with the incoming .gitignore files, including any
    # unstaged changes. Never let Git run a checkout on the received data.
    preview.mkdir()
    rules = {str(parent / ".gitignore") for name in paths for parent in Path(name).parents}
    for name in rules:
        source = git.root / name
        target = preview / name
        target.parent.mkdir(parents=True, exist_ok=True)
        if name in files:
            if files[name] is not None:
                target.write_bytes(files[name][1].encode())
        elif source.is_file() and not source.is_symlink():
            target.write_bytes(source.read_bytes())
    ignored = _ignored(git, paths, "--git-dir", str(git.directory), "--work-tree", str(preview))
    _require(ignored == preserved,
             "Different files would be ignored here. Check local ignore rules and retry in a fresh worktree.")


def _preflight(git, snapshot, base, branch):
    _require(git.line("symbolic-ref", "HEAD") == branch and branch.startswith("refs/heads/") and
             git.line("rev-parse", "HEAD") == snapshot["base"] and git.index() == base, _DIRTY)
    _work(git, base, clean=True)
    for name in snapshot["summary"]["paths"]:
        path = git.root / name
        for parent in path.parents:
            if parent == git.root:
                break
            _require(not parent.is_symlink() and (not parent.exists() or parent.is_dir()), _DIRTY)
        _require(name in base or not os.path.lexists(path), _DIRTY)


def _install(git, snapshot, base, index, files, scratch, objects, branch):
    crlf = git.crlf_paths()
    for source in scratch.glob("[0-9a-f][0-9a-f]/*"):
        target = objects / source.parent.name / source.name
        target.parent.mkdir(exist_ok=True)
        if not target.exists():
            os.link(source, target)
    for name, value in files.items():
        path = git.root / name
        if name in base:
            _require(_disk(git.root, name, base[name], git.filemode, name in crlf) is False, _DIRTY)
            path.unlink()
        if value is not None:
            path.parent.mkdir(parents=True, exist_ok=True)
            with path.open("xb") as out:
                out.write(value[1].encode())
            path.chmod(_MODES[value[0]])
    os.replace(scratch / "index", git.directory / "index")
    git.run("update-ref", branch, snapshot["head"], snapshot["base"])
    _require(git.line("rev-parse", "HEAD") == snapshot["head"] and git.index() == index)
    _require(_work(git, index) == (snapshot["edits"], snapshot["new"], 0))


def apply(repo: str, snapshot: dict) -> None:
    """Restore into the caller's fresh, isolated branch at the agreed base."""
    try:
        _validate(snapshot)
        git = _Git(repo)
        branch = git.line("symbolic-ref", "HEAD")
        _require(git.line("rev-parse", "HEAD") == snapshot["base"], _DIRTY)
        base = git.tree(snapshot["base"])
        _portable(snapshot["summary"]["paths"], base)
        objects = Path(git.line("rev-parse", "--path-format=absolute", "--git-path", "objects"))
        with tempfile.TemporaryDirectory(dir=objects) as tmp:
            scratch = Path(tmp)
            index, files = _prepare(git, snapshot, base, scratch, objects)
            lock = git.directory / "index.lock"
            lock.touch(exist_ok=False)
            try:
                _preflight(git, snapshot, base, branch)
                _check_ignores(git, files, scratch / "preview")
                _install(git, snapshot, base, index, files, scratch, objects, branch)
            finally:
                lock.unlink()
    except (OSError, subprocess.SubprocessError, UnicodeError, TypeError, KeyError,
            AttributeError, RecursionError, IndexError):
        raise ValueError(_UNSAFE) from None
