"""Choose what the automatic review reads: every changed line except binary, built and repeated data.

A change must not be able to keep code from its own reviewer. The bytes decide whether a file is binary,
never its name or the change's own .gitattributes, and each file the reviewer gets only in part is named.
"""

from concurrent.futures import ThreadPoolExecutor
import contextlib
import os
from pathlib import Path
import re
import stat
import tempfile

import local_review
import run_files

LARGE = 40_000  # Characters of changed text.
NAMED = 200  # Files a page lists under one label.
# Why the reviewer does not get a file in full, as it is told. A file with several reasons keeps the first.
REASONS = {
    "binary": "binary",
    "built": "built file, marked as generated before this change",
    "data": "large data file, without checksums, repeats and most numbers",
    "encoded": "encoded data replaced by its length",
}
# The same for a person: one file, several files, what the review missed, and what it did get.
LABELS = {
    "binary": ("binary file", "binary files", "not read", ""),
    "built": ("built file", "built files", "not read", ""),
    "data": ("data file", "data files", "not read in full",
             "Numbers, checksums and repeats were left out. The reviewer got every other word."),
    "encoded": ("file with encoded data", "files with encoded data", "not read in full",
                "Encoded data, such as an embedded picture, was left out. The reviewer got everything else."),
}
ABSENT, SUBMODULE = "000000", "160000"
LITERAL = {"GIT_LITERAL_PATHSPECS": "1"}  # app/[id]/page.tsx is a pattern to Git otherwise.
CONTROL = bytes({*range(32), 127} - set(b"\t\n\f\r\x1b"))
UTF16 = (b"\xff\xfe", b"\xfe\xff")
# What Git holds for a file that Git LFS keeps elsewhere.
POINTER = re.compile(
    rb"version https://git-lfs\.github\.com/spec/v1\n(?:ext-\d-\w+ sha256:[0-9a-f]{64}\n)*"
    rb"oid sha256:[0-9a-f]{64}\nsize (\d{1,15})\n")
LOCKS = {
    "Cargo.lock", "Gemfile.lock", "Package.resolved", "Pipfile.lock", "Podfile.lock", "bun.lock", "composer.lock",
    "deno.lock", "flake.lock", "go.sum", "mix.lock", "npm-shrinkwrap.json", "package-lock.json",
    "packages.lock.json", "pnpm-lock.yaml", "poetry.lock", "pubspec.lock", "uv.lock", "yarn.lock"}
DATA = (".csv", ".geojson", ".gltf", ".ipynb", ".json", ".jsonl", ".ndjson", ".obj", ".ply", ".svg", ".topojson", ".tsv")
# A JSON string, with the switch it sets. One left open ends with its line, so no word spans two.
WORD = re.compile(
    r'"(?:[^"\\\n]|\\.?)*(?:"|$)(?:[ \t]*:[ \t]*(?:true|false|null)\b)?|\b(?:true|false|null)\b', re.MULTILINE)
CHECKSUM = re.compile(r"\bsha\d+-[A-Za-z0-9+/=]+|\bh1:[A-Za-z0-9+/=]+|\b[0-9a-f]{32,}\b")
NUMBER = re.compile(r"[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?")
# One unbroken run, or eight full lines of base64. Working code has a space, bracket, quote or dot long before.
ENCODED = re.compile(
    r"(^[-+ ]|(?<![\w+/-]))"
    r"(?:[\w+/-]{512,}={0,2}|[A-Za-z0-9+/]{60,}(\n[-+ ]?|\\n)(?:[A-Za-z0-9+/]{60,}\2){7,})", re.ASCII | re.MULTILINE)


def _plain(data):
    """UTF-16 text without its zero bytes. Decoding it would let a false mark turn code into other letters."""
    return data.replace(b"\0", b"") if data.startswith(UTF16) else data


def is_binary(data):
    """Binary files are at least 9% control characters. Text has almost none, so a stray one hides nothing."""
    data = _plain(data)
    return (len(data) - len(data.translate(None, CONTROL)) > max(8, len(data) * 0.02)
            # Data without them is binary when it holds far more than a few accents in an older encoding.
            or len(data) - len(data.decode("utf-8", "ignore").encode()) > max(8, len(data) * 0.3))


def decoded(data):
    r"""Text for the reviewer. A byte that is not UTF-8 is written out as \x8c, so no two bytes look the same."""
    return _plain(data).decode("utf-8", "backslashreplace")


def shown(path):
    """A file name on one line, whatever bytes Git holds in it."""
    return re.sub(r"[\0-\x1f\x7f-\x9f\u2028\u2029]", lambda match: match[0].encode("unicode_escape").decode(),
                  os.fsencode(path).decode("utf-8", "backslashreplace"))


def without_encoded(text):
    """Swap each long run of encoded data, such as an embedded picture, for a note of its length."""
    def note(match):
        before, after = match[1], match[2] or ""
        return "%s[encoded data, %d characters]%s" % (before, len(match[0]) - len(before + after), after)

    return ENCODED.sub(note, text)


def _diff(repo, *args):
    return local_review.git(repo, *local_review.DIFF, *args, env=LITERAL)


def _row(part, was, path, old, new, unmerged=False):
    return {"part": part, "was": was, "path": path, "old": old, "new": new, "unmerged": unmerged,
            "why": "", "head": "", "body": ""}


def _listed(repo, part, *selection):
    """The files in one Git diff, each with its mode and object before and after."""
    rows, fields = [], iter(_diff(repo, "--raw", "-z", "--no-abbrev", "--find-renames", *selection).split(b"\0")[:-1])
    for line in fields:
        before, after, old, new, status = line[1:].decode().split()
        was = path = os.fsdecode(next(fields))
        if status[0] == "R":
            path = os.fsdecode(next(fields))
        rows.append(_row(part, was, path, (before, old), (after, new), status == "U"))
    return rows


def _untracked(repo, path):
    mode = os.lstat(os.path.join(repo, path)).st_mode
    mode = "120000" if stat.S_ISLNK(mode) else "100755" if mode & stat.S_IXUSR else "100644"
    return _row("new files", path, path, (ABSENT, ""), (mode, ""))


def _committed(repo, path):
    """The mode and object the last commit has for a file."""
    fields = local_review.git(repo, "ls-tree", "HEAD", "--", path, env=LITERAL).split(None, 3)
    return (fields[0].decode(), fields[2].decode()) if fields and fields[1] != b"tree" else (ABSENT, "")


def _side(repo, path, mode, name):
    """A file before or after the change: what to show of it, its size, and whether it is binary."""
    if mode == ABSENT:
        return b"", 0, False
    path, held = Path(repo, path), name.strip("0")  # What Git holds no object for is on disk.
    if mode == SUBMODULE:
        commit = name.encode() if held else local_review.git(path, "rev-parse", "HEAD").strip()
        return b"Subproject commit %s\n" % commit, 0, False
    if held:
        data = local_review.git(repo, "cat-file", "blob", name)
    else:  # Never follow a link.
        data = os.fsencode(os.readlink(path)) if path.is_symlink() else path.read_bytes()
    pointer = POINTER.fullmatch(data)
    size = int(pointer[1]) if pointer else len(data)
    if pointer or is_binary(data):
        return b"[binary data, %d bytes]\n" % size, size, True
    return data, size, False


def _edits(repo, row, wide):
    """The lines that differ between two versions of a text file."""
    # Two objects are compared as they are. By its path, a file could bring in others or hide behind an attribute.
    objects = row["old"][1], row["new"][1]
    patch = _diff(repo, "--text", "-U3", *((*objects, "--") if objects[1].strip("0") else ("--", row["path"])))
    start = patch.find(b"\n@@ ") + 1
    patch = patch[start:] if start else b""
    return (patch.replace(b"\0", b"") if wide else patch).decode("utf-8", "backslashreplace")


def _whole(old, new):
    """A patch that takes out every old line and puts in every new one."""
    counts, texts = [], []
    for sign, data in (("-", old), ("+", new)):
        *lines, last = decoded(data).split("\n")
        lines = ["%s%s\n" % (sign, line) for line in lines]
        if last:
            lines.append("%s%s\n\\ No newline at end of file\n" % (sign, last))
        counts.append("%s%d,%d" % (sign, bool(lines), len(lines)))
        texts += lines
    return "@@ %s @@\n%s" % (" ".join(counts), "".join(texts)) if texts else ""


def _head(row, body):
    """The lines above a file's patch: its name, and its mode or old name when that changed."""
    was, path = shown(row["was"]), shown(row["path"])
    before, after, change = row["old"][0], row["new"][0], row["change"]
    lines = ["diff --git a/%s b/%s" % (was, path)] + ["unmerged"] * row["unmerged"]
    if change == "added":
        lines.append("new file mode " + after)
    elif change == "deleted":
        lines.append("deleted file mode " + before)
    elif before != after:
        lines += ["old mode " + before, "new mode " + after]
    if change == "renamed":
        lines += ["rename from " + was, "rename to " + path]
    if body:
        lines += ["--- " + ("/dev/null" if change == "added" else "a/" + was),
                  "+++ " + ("/dev/null" if change == "deleted" else "b/" + path)]
    return "\n".join(lines) + "\n"


def _read(repo, row):
    """Give a changed file its size and its patch. Each side is judged by itself, so neither can hide the other."""
    if row["unmerged"]:  # The index has no one version of it, so this is the change since the last commit.
        row["old"] = _committed(repo, row["path"])
    (old, old_size, old_binary), (new, new_size, new_binary) = (
        _side(repo, row["path"], *row[side]) for side in ("old", "new"))
    added, deleted = (row[side][0] == ABSENT for side in ("old", "new"))
    row.update(bytes=old_size if deleted else new_size, change=(
        "added" if added else "deleted" if deleted else "renamed" if row["was"] != row["path"] else "changed"))
    if new_binary or deleted and old_binary:
        _because(row, "binary")
    elif old_binary:
        _because(row, "encoded")
    if (added or old_binary) and (deleted or new_binary):
        return  # No side of it is text.
    # A mode starts with the kind of file: 100 is an ordinary one, 120 a link and 160 a submodule.
    before, after = (row[side][0][:3] for side in ("old", "new"))
    wide = old.startswith(UTF16)
    if old == new and before == after:
        body = ""
    elif (before == after == "100" and wide == new.startswith(UTF16)
          and not (row["unmerged"] or old_binary or new_binary)):
        body = _edits(repo, row, wide)
    else:
        body = _whole(old, new)
    row.update(head=_head(row, body), body=body)


def _generated(repo, base, paths):
    """The files this project marked as generated before the change, so a change cannot mark its own."""
    # A temporary index answers for an older commit in every Git version. If Git cannot say, every file is read.
    with tempfile.TemporaryDirectory(prefix="orc-review-") as folder, contextlib.suppress(local_review.ReviewError):
        env = {"GIT_INDEX_FILE": os.path.join(folder, "index")}
        local_review.git(repo, "-c", "core.splitIndex=false", "read-tree", base, env=env)
        fields = local_review.git(
            repo, "check-attr", "--cached", "-z", "--stdin", "linguist-generated", env=env,
            stdin=b"".join(os.fsencode(path) + b"\0" for path in paths)).split(b"\0")
        return {os.fsdecode(path) for path, value in zip(fields[::3], fields[2::3]) if value in (b"set", b"true")}
    return set()


def _words(patch, lock):
    """Each distinct word a data file's patch adds and removes, without checksums. Only a lock file keeps numbers."""
    out, body = [], patch.split("\n")
    for sign in "+-":
        words = [line[1:] for line in body if line[:1] == sign]
        side = "\n".join(words)
        if '"' in side and not re.search(r"[^\s\d.eE+\-,:\[\]{}]", WORD.sub("", side)):  # Nothing but JSON.
            words = [CHECKSUM.sub("", word) for word in WORD.findall(side)]
        elif lock:
            words = [CHECKSUM.sub("", line) for line in words]
        else:
            words = [re.sub(r"[ \t]+", " ", NUMBER.sub("", CHECKSUM.sub("", line))) for line in words]
        out += ["%s %s\n" % (sign, word) for word in dict.fromkeys(word.strip() for word in words) if word.strip('" ')]
    return "".join(out)


def _because(row, why):
    """Name a file the reviewer does not get in full. It keeps the first of its reasons."""
    row["why"] = min(row["why"] or why, why, key=list(REASONS).index)


def _trim(row):
    """Shorten encoded data everywhere, and a large data file to its words when that saves enough."""
    text = without_encoded(row["body"])
    if text != row["body"]:
        _because(row, "encoded")
    name = os.path.basename(row["path"])
    if len(text) > LARGE and (name in LOCKS or name.lower().endswith(DATA)):
        words = _words(text, name in LOCKS)
        if len(words) < len(text) * 0.6:
            _because(row, "data")
            text = "Only the words of this data file:\n" + words
    row["body"] = text


def names(repo, base, head):
    """Every file one change touches, as the reviewer sees its name."""
    return {shown(row["path"]) for row in _listed(repo, "branch", base + ".." + head)}


def changes(repo, base, head, new=None):
    """Review text and unread rows for one change, without running ``git diff --binary``.

    NEW names a checkout's untracked files, when its staged and unstaged edits are reviewed as well.
    """
    rows = _listed(repo, "branch", base + ".." + head)
    if new is not None:
        # An unmerged file is in the unstaged part too, and is shown whole there.
        rows += [row for row in _listed(repo, "staged", "--cached") if not row["unmerged"]]
        rows += _listed(repo, "unstaged", "-0", "--no-renames")
        rows += [_untracked(repo, path) for path in new]
    with ThreadPoolExecutor(8) as pool:
        list(pool.map(lambda row: _read(repo, row), rows))
    if sum(len(row["body"]) for row in rows) > LARGE:
        marked = _generated(repo, base, [row["path"] for row in rows])
        built = [row for row in rows if row["body"] and row["path"] in marked]
        if sum(len(row["body"]) for row in built) > LARGE:
            for row in built:
                _because(row, "built")
                row.update(head="", body="")
    parts, unread = {}, {}
    for row in rows:
        _trim(row)
        if row["head"]:
            parts.setdefault(row["part"], []).append(row["head"] + row["body"])
        if row["why"]:
            # A file edited in several parts of a checkout is one row, at its newest size.
            listed = unread.setdefault(row["path"], {
                "path": shown(row["path"]), "change": row["change"], "bytes": 0, "why": ""})
            listed["bytes"] = row["bytes"]
            _because(listed, row["why"])
            if row["change"] == "renamed":
                listed["was"] = shown(row["was"])
            if row["change"] == "deleted":
                listed["change"] = "deleted"
            elif listed["change"] == "deleted":
                listed["change"] = "changed"  # It is back.
    unread = list(unread.values())
    text = "".join("".join(texts) if new is None else "%s:\n%s\n" % (part, "".join(texts))
                   for part, texts in parts.items())
    if unread:
        text = "Not read in full:\n%s\n%s" % ("".join("- %s%s: %s, %d bytes, %s\n" % (
            row["path"], " (was %s)" % row["was"] if "was" in row else "", row["change"], row["bytes"],
            REASONS[row["why"]]) for row in unread), text)
    return text, unread


def groups(unread):
    """The files a review did not read in full, under the words a person sees for them."""
    found = []
    for why, (one, several, missed, note) in LABELS.items():
        files = [{key: row[key] for key in ("path", "change", "bytes")} for row in unread if row["why"] == why]
        pictures = sum(row["path"].lower().endswith(tuple(run_files.IMAGE_TYPES)) for row in files)
        if why == "binary" and pictures:
            one, several = "picture", "pictures" if pictures == len(files) else "pictures and other binary files"
        if files:
            found.append({"kind": why, "label": "%d %s %s" % (len(files), one if len(files) == 1 else several, missed),
                          "note": note, "files": files[:NAMED], "more": len(files[NAMED:])})
    return found
