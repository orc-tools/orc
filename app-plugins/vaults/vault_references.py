"""What goes past while Orc builds a vault's first page: pictures of what it
draws on, and a few of its words. They come from the repos the user linked, the
vault's runs and the links they gave."""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import re
import struct
import subprocess
import threading
import time
from urllib.parse import unquote, urlsplit

import pr_body_images
import project_preview
import run_files

from . import vault_store

PICTURES_MAX = 18
RUN_PICTURES_MAX = 8
RUNS_READ = 30
WORDS_MAX = 28
PICTURE_MAX_BYTES = 4 * 1024 * 1024
# A picture narrower than this is an icon or a badge, not a view of the project.
PICTURE_MIN_WIDTH = 360
WALK_MAX = 4000
GIT_SECONDS = 6
KEPT_SECONDS = 5 * 60
PICTURE_TYPES = run_files.IMAGE_TYPES
SHOT = re.compile(r"\b(?:screen ?shots?|shots?|product ?shot|preview|demo|hero|cover|social|og|showcase|promo|gallery)\b", re.I)
DECORATION = re.compile(r"\b(?:badges?|icons?|favicon|logos?|shields?|sprites?|avatars?|emojis?|flags?|cursor|texture|pattern|thumbs?|placeholder)\b", re.I)
# Folders whose pictures are not the project's own face: other people's code,
# build output and test data.
ELSEWHERE = frozenset(("node_modules", "vendor", "vendored", "third_party", "dist", "build", "out", "target", "coverage",
                       "test", "tests", "__tests__", "spec", "specs", "fixtures", "__snapshots__", "__screenshots__",
                       "snapshots", "before", "mockup", "mockups", "pods", "venv", "site-packages"))


def words(path) -> str:
    return re.sub(r"[-_./@]+", " ", str(path))


def elsewhere(relative) -> bool:
    return any(part.startswith(".") and part != ".github" or part.lower() in ELSEWHERE for part in Path(relative).parts[:-1])


def _narrow(path) -> bool:
    """Whether a PNG or GIF says it is too small to be a view of the project."""
    try:
        with open(path, "rb") as handle:
            head = handle.read(24)
    except OSError:
        return True
    if head.startswith(b"\x89PNG") and len(head) == 24:
        return struct.unpack(">I", head[16:20])[0] < PICTURE_MIN_WIDTH
    if head.startswith(b"GIF8"):
        return struct.unpack("<H", head[6:8])[0] < PICTURE_MIN_WIDTH
    return False


def _git(project, *args) -> str:
    try:
        done = subprocess.run(["git", "-c", "core.fsmonitor=false", "-C", project, *args], capture_output=True,
                              timeout=GIT_SECONDS, stdin=subprocess.DEVNULL)
    except (OSError, subprocess.SubprocessError):
        return ""
    return done.stdout.decode("utf-8", "replace") if done.returncode == 0 else ""


def files(project, suffixes) -> list[str]:
    """Every file of the project whose name ends in one of ``suffixes``, by its
    path in it, as Git knows them, or as a short walk finds them in a folder
    that is not a repository."""
    listed = _git(project, "ls-files", "-z", "--cached", "--others", "--exclude-standard", "--",
                  *(":(icase)*%s" % suffix for suffix in suffixes))
    if listed:
        return [name for name in listed.split("\0") if name][:WALK_MAX]
    found, seen = [], 0
    for folder, folders, names in os.walk(project):
        folders[:] = sorted(name for name in folders if not name.startswith(".") and name.lower() not in ELSEWHERE)
        for name in sorted(names):
            seen += 1
            if name.lower().endswith(tuple(suffixes)):
                found.append(os.path.relpath(os.path.join(folder, name), project))
        if seen > WALK_MAX:
            break
    return found


def _title(path) -> str:
    text = re.sub(r"\s+", " ", words(Path(path).stem)).strip()
    return text[:1].upper() + text[1:80]


def _run_pictures(runs):
    """What recent runs captured of the project, newest first: the latest shot
    of each screen, never a before or a mockup."""
    seen = set()
    for run in runs[:RUNS_READ]:
        shots = Path(run["folder"]) / "shots"
        try:
            manifest = json.loads((shots / "manifest.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        rows = manifest.get("shots") if isinstance(manifest, dict) else manifest
        for row in rows if isinstance(rows, list) else []:
            after = row.get("after") if isinstance(row, dict) else None
            if not isinstance(after, str) or "\\" in after or "\0" in after:
                continue
            path = Path(after.removeprefix("./").removeprefix("shots/"))
            screen = next((row[key] for key in ("label", "view", "flow") if isinstance(row.get(key), str) and row[key]), path.stem)
            if path.is_absolute() or ".." in path.parts or screen in seen:
                continue
            seen.add(screen)
            yield shots, shots / path, screen


def _picture(home, path, label, source) -> dict | None:
    real = os.path.realpath(path)
    try:
        if not real.startswith(os.path.realpath(home) + os.sep) or not 0 < os.path.getsize(real) <= PICTURE_MAX_BYTES:
            return None
    except OSError:
        return None
    return {"id": hashlib.sha256(real.encode("utf-8", "surrogateescape")).hexdigest()[:16],
            "label": label, "from": source, "path": real}


def _run_shots(runs) -> list[dict]:
    found = []
    for home, path, screen in _run_pictures(runs):
        if len(found) >= RUN_PICTURES_MAX:
            break
        if path.suffix.lower() in PICTURE_TYPES and not _narrow(path):
            found.append(_picture(home, path, screen, "run"))
    return [row for row in found if row]


def _link(link) -> str:
    """A web page as it goes past: its site, and the name at the end of its address."""
    parts = urlsplit(link)
    last = re.sub(r"[-_]?[0-9a-f]{12,}$", "", unquote(parts.path.rstrip("/").rsplit("/", 1)[-1]))
    return " · ".join(filter(None, ((parts.hostname or "").removeprefix("www."), words(last).strip())))


def pictures(project, readme) -> list[dict]:
    """A repo's own pictures: the ones its README shows first, then its screenshots."""
    found = []
    chosen = []
    for source, alt in pr_body_images.image_references(readme, allow_html=True)[:32]:
        try:
            path = pr_body_images.local_image_path(source, Path("README.md"))
        except ValueError:
            continue
        if path and not path.is_absolute() and not DECORATION.search(words("%s %s" % (path, alt))):
            chosen.append((str(path), alt))
    ranked = sorted((name for name in files(project, PICTURE_TYPES) if not elsewhere(name) and not DECORATION.search(words(name))),
                    key=lambda name: (not SHOT.search(words(name)), len(Path(name).parts), name))
    for name, alt in chosen + [(name, "") for name in ranked]:
        path = os.path.join(project, name)
        if os.path.splitext(name)[1].lower() in PICTURE_TYPES and not _narrow(path):
            found.append(_picture(project, path, alt.strip()[:80] or _title(name), "project"))
        if len(found) >= PICTURES_MAX:
            break
    return [row for row in found if row]


def _words_of(project, readme) -> list[tuple[str, list[str]]]:
    """A repo in its own words: its README's headings, its commits and its folders."""
    prose = re.sub(r"```.*?```|<!--.*?-->|<[^>]+>|!\[[^\]]*\]\([^)]*\)", " ", readme, flags=re.S)
    prose = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", prose)
    headings = [re.sub(r"[`*_]", "", line.lstrip("# ")).strip() for line in prose.splitlines() if re.match(r"##{1,2}\s+\S", line)]
    try:
        folders = sorted(entry.name for entry in os.scandir(project)
                         if entry.is_dir() and not entry.name.startswith(".") and entry.name.lower() not in ELSEWHERE)
    except OSError:
        folders = []
    commits = _git(project, "log", "-n", "8", "--no-merges", "--format=%s").splitlines()
    return [("heading", headings), ("commit", commits), ("folder", [name + "/" for name in folders])]


def _in_turn(kinds) -> list[dict]:
    """A few of each kind, in turn, so no one kind crowds out the rest."""
    words = []
    for index in range(8):
        words += [{"kind": kind, "text": rows[index].strip()[:72]} for kind, rows in kinds if index < len(rows) and rows[index].strip()]
    unique = {word["text"].lower(): word for word in reversed(words)}
    return list(reversed(unique.values()))[:WORDS_MAX]


def _shared(rows, most) -> list:
    """Some of each repo's pictures in turn, up to ``most``."""
    found = [row for index in range(max(map(len, rows), default=0)) for group in rows if index < len(group) for row in [group[index]]]
    return list({row["id"]: row for row in reversed(found)}.values())[::-1][:most]


class References:
    """Reads what a vault draws on, keeping where each picture is for a few
    minutes: the window asks for the list once, then for each picture by its id."""

    def __init__(self, clock=time.monotonic):
        self._clock = clock
        self._kept = {}
        self._lock = threading.Lock()

    def read(self, repos, runs, links) -> dict:
        """``runs`` are {title, folder} newest first. No path is in the answer."""
        shown, kinds = [_run_shots(runs)], [("run", [run["title"] for run in runs]), ("link", [_link(link) for link in links])]
        for repo in repos:
            repo = os.path.realpath(os.path.expanduser(repo))
            readme = project_preview.preview(repo)["readme"] if os.path.isdir(repo) else ""
            shown.append(pictures(repo, readme))
            kinds += _words_of(repo, readme)
        found = _shared(shown, PICTURES_MAX)
        with self._lock:
            now = self._clock()
            self._kept = {key: row for key, row in self._kept.items() if now - row[0] < KEPT_SECONDS}
            self._kept.update((row["id"], (now, row["path"])) for row in found)
        return {"pictures": [{key: row[key] for key in ("id", "label", "from")} for row in found], "words": _in_turn(kinds)}

    def keep(self, project, path) -> str:
        """The id of one picture of ``project``, to ask for as if a list named it."""
        full = os.path.realpath(os.path.join(project, path))
        identifier = hashlib.sha256(full.encode("utf-8", "surrogateescape")).hexdigest()[:16]
        with self._lock:
            self._kept[identifier] = (self._clock(), full)
        return identifier

    def picture(self, identifier) -> tuple[bytes, str]:
        """One listed picture. Only a file a list named is ever read."""
        with self._lock:
            _at, path = self._kept.get(identifier, (0, None))
        try:
            with open(path, "rb") as handle:
                body = handle.read(PICTURE_MAX_BYTES + 1)
        except (OSError, TypeError):
            raise vault_store.VaultError(404, "That picture is not there any more.") from None
        return body, PICTURE_TYPES[os.path.splitext(path)[1].lower()]
