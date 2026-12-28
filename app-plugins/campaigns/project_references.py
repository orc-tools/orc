"""What Orc shows of a project while it builds its page, and hands the builder
to work from: pictures of the thing itself, and a few of its own words."""
from __future__ import annotations

import hashlib
import os
from pathlib import Path
import re
import struct
import subprocess
import threading
import time

import pr_body_images
import project_preview
import run_files

from . import campaign_store, features

PICTURES_MAX = 18
RUN_PICTURES_MAX = 8
RUNS_READ = 30
LOGOS_MAX = 12
WORDS_MAX = 28
PICTURE_MAX_BYTES = 4 * 1024 * 1024
LOGO_MAX_BYTES = 1024 * 1024
# A picture narrower than this is an icon or a badge, not a view of the project.
PICTURE_MIN_WIDTH = 360
WALK_MAX = 4000
GIT_SECONDS = 6
KEPT_SECONDS = 5 * 60
PICTURE_TYPES = run_files.IMAGE_TYPES
LOGO_TYPES = {**PICTURE_TYPES, ".svg": "image/svg+xml", ".ico": "image/x-icon"}
SHOT = re.compile(r"\b(?:screen ?shots?|shots?|product ?shot|preview|demo|hero|cover|social|og|showcase|promo|gallery)\b", re.I)
DECORATION = re.compile(r"\b(?:badges?|icons?|favicon|logos?|shields?|sprites?|avatars?|emojis?|flags?|cursor|texture|pattern|thumbs?|placeholder)\b", re.I)
LOGO = re.compile(r"\b(?:logo|icon|favicon|mark|brand|emblem)s?\b", re.I)
# Folders whose pictures are not the project's own face: other people's code,
# build output and test data.
ELSEWHERE = frozenset(("node_modules", "vendor", "vendored", "third_party", "dist", "build", "out", "target", "coverage",
                       "test", "tests", "__tests__", "spec", "specs", "fixtures", "__snapshots__", "__screenshots__",
                       "snapshots", "before", "mockup", "mockups", "pods", "venv", "site-packages"))


def _words(path) -> str:
    return re.sub(r"[-_./@]+", " ", str(path))


def _elsewhere(relative) -> bool:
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


def _images(project) -> list[str]:
    """Every image file of the project, by its path in it, as Git knows them,
    or as a short walk finds them in a folder that is not a repository."""
    suffixes = tuple(LOGO_TYPES)
    listed = _git(project, "ls-files", "-z", "--cached", "--others", "--exclude-standard", "--",
                  *("*%s" % suffix for suffix in suffixes))
    if listed:
        return [name for name in listed.split("\0") if name][:WALK_MAX]
    found, seen = [], 0
    for folder, folders, names in os.walk(project):
        folders[:] = sorted(name for name in folders if not name.startswith(".") and name.lower() not in ELSEWHERE)
        for name in sorted(names):
            seen += 1
            if name.lower().endswith(suffixes):
                found.append(os.path.relpath(os.path.join(folder, name), project))
        if seen > WALK_MAX:
            break
    return found


def _title(path) -> str:
    text = re.sub(r"\s+", " ", _words(Path(path).stem)).strip()
    return text[:1].upper() + text[1:80]


def _run_pictures(runs):
    """What recent runs captured of the project, newest first: the latest shot
    of each screen, never a before or a mockup."""
    seen = set()
    for run in runs[:RUNS_READ]:
        shots = Path(run["folder"]) / "shots"
        manifest = campaign_store._read_json(shots / "manifest.json", {})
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


def _picture(home, path, label, source, limit=PICTURE_MAX_BYTES) -> dict | None:
    real = os.path.realpath(path)
    try:
        if not real.startswith(os.path.realpath(home) + os.sep) or not 0 < os.path.getsize(real) <= limit:
            return None
    except OSError:
        return None
    return {"id": hashlib.sha256(real.encode("utf-8", "surrogateescape")).hexdigest()[:16],
            "label": label, "from": source, "path": real}


def _pictures(project, readme, images, runs) -> list[dict]:
    found = []
    for home, path, screen in _run_pictures(runs):
        if len(found) < RUN_PICTURES_MAX and path.suffix.lower() in PICTURE_TYPES and not _narrow(path):
            found.append(_picture(home, path, screen, "run"))
    chosen = []
    for source, alt in pr_body_images.image_references(readme, allow_html=True)[:32]:
        try:
            path = pr_body_images.local_image_path(source, Path("README.md"))
        except ValueError:
            continue
        if path and not path.is_absolute() and not DECORATION.search(_words("%s %s" % (path, alt))):
            chosen.append((str(path), alt))
    ranked = sorted((name for name in images if not _elsewhere(name) and not DECORATION.search(_words(name))),
                    key=lambda name: (not SHOT.search(_words(name)), len(Path(name).parts), name))
    for name, alt in chosen + [(name, "") for name in ranked]:
        path = os.path.join(project, name)
        if os.path.splitext(name)[1].lower() in PICTURE_TYPES and not _narrow(path):
            found.append(_picture(project, path, alt.strip()[:80] or _title(name), "project"))
        if len(found) >= PICTURES_MAX * 2:
            break
    unique = {row["id"]: row for row in reversed(found) if row}
    return [row for row in dict.fromkeys(row["id"] for row in found if row) for row in [unique[row]]][:PICTURES_MAX]


def _logos(project, images, worn) -> list[dict]:
    """Logos the project could wear, other than `worn`, the icon it has by itself."""
    ranked = sorted((name for name in images if not _elsewhere(name) and LOGO.search(_words(name))
                     and os.path.join(project, name) != worn),
                    key=lambda name: (len(Path(name).parts), len(name), name))
    found = [_picture(project, os.path.join(project, name), _title(name), "logo", LOGO_MAX_BYTES) for name in ranked[:LOGOS_MAX * 2]]
    return [row for row in found if row][:LOGOS_MAX]


def _facts(project, readme, runs, names) -> dict:
    """The project in its own words: what the README calls it and says it is,
    and the headings, folders, commits, features and runs that go past."""
    prose = re.sub(r"```.*?```|<!--.*?-->|<[^>]+>|!\[[^\]]*\]\([^)]*\)", " ", readme, flags=re.S)
    prose = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", prose)
    title = next((line.lstrip("# ").strip() for line in prose.splitlines() if re.match(r"#\s+\S", line)), "")
    tagline = next((block for block in (re.sub(r"\s+", " ", block).strip() for block in re.split(r"\n\s*\n", prose))
                    if len(block) > 24 and not block.startswith(("#", "|", "-", "*", ">", "="))), "")
    if len(tagline) > 180:
        tagline = tagline[:179].rsplit(" ", 1)[0].rstrip(" ,.;:-") + "…"
    headings = [re.sub(r"[`*_]", "", line.lstrip("# ")).strip() for line in prose.splitlines() if re.match(r"##{1,2}\s+\S", line)]
    try:
        folders = sorted(entry.name for entry in os.scandir(project)
                         if entry.is_dir() and not entry.name.startswith(".") and entry.name.lower() not in ELSEWHERE)
    except OSError:
        folders = []
    commits = _git(project, "log", "-n", "8", "--no-merges", "--format=%s").splitlines()
    words = []
    # A few of each kind, in turn, so no one kind crowds out the rest.
    kinds = [("feature", names), ("run", [run["title"] for run in runs]), ("heading", headings),
             ("commit", commits), ("folder", [name + "/" for name in folders])]
    for index in range(8):
        words += [{"kind": kind, "text": rows[index].strip()[:72]} for kind, rows in kinds if index < len(rows) and rows[index].strip()]
    unique = {word["text"].lower(): word for word in reversed(words)}
    return {"title": title[:80], "tagline": tagline.replace("**", "").replace("`", ""),
            "words": list(reversed(unique.values()))[:WORDS_MAX]}


class References:
    """Reads a project's references, keeping them for a few minutes: the page
    asks for the list once and then for each picture on it by id."""

    def __init__(self, clock=time.monotonic):
        self._clock = clock
        self._kept = {}
        self._lock = threading.Lock()

    def read(self, project, runs, names, worn=None) -> dict:
        """`runs` are {title, folder} newest first, `names` the project's
        features and `worn` the file of the icon it has by itself."""
        project = features.real(project)
        images = _images(project)
        readme = project_preview.preview(project)["readme"] if os.path.isdir(project) else ""
        found = {"pictures": _pictures(project, readme, images, runs), "logos": _logos(project, images, worn),
                 **_facts(project, readme, runs, names)}
        with self._lock:
            self._kept[project] = (self._clock(), found)
        return found

    def kept(self, project) -> dict | None:
        with self._lock:
            at, found = self._kept.get(features.real(project), (0, None))
        return found if found and self._clock() - at < KEPT_SECONDS else None

    def picture(self, found, identifier) -> tuple[bytes, str]:
        """One listed picture. Only a file the list names is ever read."""
        row = next((row for row in found["pictures"] + found["logos"] if row["id"] == identifier), None)
        try:
            with open(row["path"], "rb") as handle:
                body = handle.read(PICTURE_MAX_BYTES + 1)
        except (OSError, TypeError):
            raise campaign_store.not_found("That picture is not there any more.") from None
        return body, LOGO_TYPES[os.path.splitext(row["path"])[1].lower()]


def public(found) -> dict:
    """The references as the window sees them: no paths."""
    hide = lambda rows: [{key: value for key, value in row.items() if key != "path"} for row in rows]
    return {**found, "pictures": hide(found["pictures"]), "logos": hide(found["logos"])}
