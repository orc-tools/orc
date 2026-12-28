"""A project's own page, under ~/.orc/project-pages/<id>/.

    project.json    what the user chose: logo, sidebar, sprint, model. Orc's own record.
    logo.png        the logo they picked, when they picked one.
    page/           index.html, the pictures beside it, and data.json, which names
                    the project files and pictures the page shows.
    PAGE-BRIEF.md   what the page's builder keeps about how the page should be.
    .state/         builds, their history, undo, and what the page saved about itself.

A project goes by its folder's place under the home folder, so a page stays
with its project when Settings files that folder under another spelling of it,
and has the same id on every computer that keeps the project in the same place.

Standard library only: orc-project imports this without Orc's server.
"""
from __future__ import annotations

import base64
import binascii
import contextlib
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import threading
import time

try:
    from . import campaign_store, features
except ImportError:  # orc-project imports this file on its own
    import campaign_store
    import features

ROOT = "project-pages"
RECORD = "project.json"
LOGO = "logo.png"
PAGE = "page"
INDEX = "index.html"
PICTURES = "pictures"
DATA = "data.json"
BRIEF = "PAGE-BRIEF.md"
STATE = ".state"
SAVED = "page-state.json"
LOG = "log.jsonl"
UNDO = "undo"
REPLACED = "replaced"
BUILD = "build"
PENDING = "pending.json"

PAGE_ID = re.compile(r"[a-z0-9][a-z0-9-]{0,63}\Z")
# One step of a path beside the page: no dot files, no way up.
SEGMENT = re.compile(r"[^./\\\x00-\x1f\x7f][^/\\\x00-\x1f\x7f]{0,118}\Z")
TEAM = re.compile(r"[A-Za-z0-9]{1,12}\Z")
AGENTS = ("claude", "codex")
# What the page may show from its own folder. The page itself is shown only in its frame.
FILE_TYPES = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif",
              ".webp": "image/webp", ".avif": "image/avif", ".svg": "image/svg+xml",
              ".mp4": "video/mp4", ".webm": "video/webm"}
PNG = b"\x89PNG\r\n\x1a\n"
LOGO_MAX_BYTES = 256 * 1024
INDEX_MAX_BYTES = 4 * 1024 * 1024
FILE_MAX_BYTES = 8 * 1024 * 1024
PAGE_MAX_BYTES = 60 * 1024 * 1024
PAGE_FILES_MAX = 200
SAVED_MAX_BYTES = 64 * 1024
SAVED_KEY_MAX = 200
BRIEF_MAX_BYTES = 256 * 1024
NOTE_MAX = 300
UNDO_KEPT = 20
LOG_KEPT = 200
# The project files a page shows, named in its data.json.
SHOWN_FILES_MAX = 12
SHOWN_FILE_BYTES = 96 * 1024
SECRET_NAME = re.compile(r"secret|credential|password|token|private[-_.]?key|id_(?:rsa|ed25519)|\.(?:pem|key|p12|pfx)$", re.I)

# What the user can choose, with what a project starts with. `sidebar` and
# `sprint` None mean they never said, so a plugin's own project can start with
# either on.
CHOICES = {"sidebar": None, "sprint": None, "team": "", "agent": "", "model": "", "effort": ""}


def portable(path) -> str:
    """A project's folder as ~/code/app when it is under the home folder."""
    real, home = features.real(path), features.real("~")
    return "~" + real[len(home):] if real.startswith(home + os.sep) else real


def page_id(path) -> str:
    """The folder a project's page is kept in: readable, and one per folder on disk."""
    folder = portable(path)
    name = re.sub(r"[^a-z0-9]+", "-", os.path.basename(folder).lower()).strip("-")[:40] or "project"
    return "%s-%s" % (name, hashlib.sha256(folder.encode("utf-8", "surrogateescape")).hexdigest()[:10])


def _checked(field, value):
    """`value` for one of CHOICES, or a CampaignError saying what it takes."""
    if field in ("sidebar", "sprint"):
        if type(value) is not bool:
            raise campaign_store.invalid("%s is on or off." % field.capitalize())
    elif not isinstance(value, str):
        raise campaign_store.invalid("%s is text." % field.capitalize())
    elif field == "team" and value and not TEAM.fullmatch(value):
        raise campaign_store.invalid("A team goes by its Linear key, such as FOR.")
    elif field == "agent" and value not in ("", *AGENTS):
        raise campaign_store.invalid("Claude or Codex builds a project's page.")
    elif field == "model" and value and not campaign_store.MODEL_RE.fullmatch(value):
        raise campaign_store.invalid("Choose a model from the list.")
    elif field == "effort" and len(value) > 20:
        raise campaign_store.invalid("Choose an effort from the list.")
    return value


class Store:
    def __init__(self, config_dir):
        self.root = Path(config_dir) / ROOT
        self._lock = threading.RLock()

    # ---------- What the user chose ----------

    def folder(self, project) -> Path:
        return self.root / page_id(project)

    def state(self, project) -> Path:
        return self.folder(project) / STATE

    def record(self, project) -> dict:
        saved = campaign_store._read_json(self.folder(project) / RECORD, {})
        saved = saved if isinstance(saved, dict) else {}
        found = dict(CHOICES)
        for field in CHOICES:
            with contextlib.suppress(campaign_store.CampaignError):
                if saved.get(field) is not None:
                    found[field] = _checked(field, saved[field])
        logo = saved.get("logo")
        found["logo"] = logo if type(logo) is int and (self.folder(project) / LOGO).is_file() else 0
        return found

    def choose(self, project, **choices) -> dict:
        """Save what the user chose, leaving the rest as it is."""
        checked = {field: _checked(field, value) for field, value in choices.items()}
        with self._lock:
            self._write_record(project, checked)
        return self.record(project)

    def _write_record(self, project, changes):
        path = self.folder(project) / RECORD
        saved = campaign_store._read_json(path, {})
        saved = saved if isinstance(saved, dict) else {}
        campaign_store._write_json(path, {**saved, **changes, "path": portable(project)})

    def set_logo(self, project, png: bytes | None) -> dict:
        """Keep a logo, or go back to the project's own icon. `logo` counts up,
        so a new one is never mistaken for the last."""
        if png is not None and not (png.startswith(PNG) and len(png) <= LOGO_MAX_BYTES):
            raise campaign_store.invalid("A logo is a PNG of at most %d KB." % (LOGO_MAX_BYTES // 1024))
        with self._lock:
            path = self.folder(project) / LOGO
            if png is None:
                path.unlink(missing_ok=True)
                self._write_record(project, {"logo": 0})
            else:
                campaign_store._write_atomic(path, png)
                self._write_record(project, {"logo": time.time_ns() // 1_000_000})
        return self.record(project)

    def logo(self, project) -> str | None:
        """The path of the logo they picked, or None while the project wears its own."""
        return str(self.folder(project) / LOGO) if self.record(project)["logo"] else None

    def move_model(self, project, old, new):
        """Take a project's page to the model that replaced its own."""
        with self._lock:
            if self.record(project)["model"] == old:
                self._write_record(project, {"model": new})

    def projects(self) -> list[str]:
        """The full path of every project that has a record."""
        found = []
        with contextlib.suppress(OSError):
            for entry in sorted(self.root.iterdir()):
                saved = campaign_store._read_json(entry / RECORD, {}) if PAGE_ID.fullmatch(entry.name) else {}
                path = saved.get("path") if isinstance(saved, dict) else None
                if isinstance(path, str) and page_id(path) == entry.name:
                    found.append(features.real(path))
        return found

    # ---------- The page ----------

    def _index(self, project) -> Path:
        return self.folder(project) / PAGE / INDEX

    def version(self, project) -> str:
        """What tells one version of the page from the next, or "" without a page."""
        try:
            stat = os.stat(self._index(project), follow_symlinks=False)
        except OSError:
            return ""
        return "%x-%x" % (stat.st_mtime_ns, stat.st_size) if stat.st_size else ""

    def index(self, project) -> bytes:
        body = self._inside(project, INDEX, INDEX_MAX_BYTES)
        if body is None:
            raise campaign_store.not_found("This project has no page yet.")
        return body

    def _inside(self, project, relative, limit) -> bytes | None:
        """A file of the page's folder, or None: absent, over `limit`, or a way out of it."""
        parts = relative.split("/")
        if not all(SEGMENT.fullmatch(part) for part in parts):
            return None
        home = os.path.realpath(self.folder(project) / PAGE)
        path = os.path.realpath(os.path.join(home, *parts))
        try:
            if not path.startswith(home + os.sep) or not os.path.isfile(path) or os.path.getsize(path) > limit:
                return None
            with open(path, "rb") as handle:
                return handle.read(limit + 1)
        except OSError:
            return None

    def file(self, identifier, relative) -> tuple[bytes, str]:
        """A picture or clip beside the page `identifier` names, and its type."""
        kind = FILE_TYPES.get(os.path.splitext(relative)[1].lower())
        project = next((path for path in self.projects() if page_id(path) == identifier), None)
        body = self._inside(project, relative, FILE_MAX_BYTES) if project and kind else None
        if body is None:
            raise campaign_store.not_found("Not found.")
        return body, kind

    def _data(self, project) -> dict:
        """What the page asks Orc for in its data.json."""
        body = self._inside(project, DATA, SHOWN_FILE_BYTES)
        with contextlib.suppress(ValueError):
            found = json.loads(body) if body else None
            if isinstance(found, dict):
                return found
        return {}

    @staticmethod
    def _of_project(project, name) -> str | None:
        """The project file `name` names, or None. A dot file, one whose name
        says it holds a secret and anything outside the project stay unread,
        whatever the page asks for."""
        parts = name.split("/") if isinstance(name, str) else [""]
        if not all(SEGMENT.fullmatch(part) for part in parts):
            return None
        home = features.real(project)
        path = os.path.realpath(os.path.join(home, *parts))
        inner = os.path.relpath(path, home).split(os.sep)
        if inner[0] == ".." or any(part.startswith(".") or SECRET_NAME.search(part) for part in (*parts, *inner)):
            return None
        return path

    def shown_files(self, project) -> dict[str, str]:
        """The text of the project files the page's data.json names."""
        names, shown = self._data(project).get("files"), {}
        for name in (names if isinstance(names, list) else [])[:SHOWN_FILES_MAX]:
            path = self._of_project(project, name)
            with contextlib.suppress(OSError, TypeError):
                with open(path, "rb") as handle:
                    text = handle.read(SHOWN_FILE_BYTES)
                if b"\0" not in text:
                    shown[name] = text.decode("utf-8", "replace")
        return shown

    def place(self, project, offered):
        """Copy beside the page each picture it shows: one Orc offered its
        builder ({address: path}), or a project file its data.json names. The
        builder has no way to copy a file, so it cannot write anywhere else."""
        wanted = self._data(project).get("pictures")
        wanted = {name: self._of_project(project, path) for name, path in wanted.items()} if isinstance(wanted, dict) else {}
        body = self._inside(project, INDEX, INDEX_MAX_BYTES)
        text = body.decode("utf-8", "replace") if body else ""
        for name, path in list({**offered, **wanted}.items())[:PAGE_FILES_MAX]:
            parts = name.split("/")
            if (not path or name not in text or os.path.splitext(name)[1].lower() not in FILE_TYPES
                    or not all(SEGMENT.fullmatch(part) for part in parts)):
                continue
            target = self.folder(project).joinpath(PAGE, *parts)
            with contextlib.suppress(OSError):
                if os.path.getsize(path) <= FILE_MAX_BYTES and not target.exists() and target.parent.resolve().is_relative_to(
                        (self.folder(project) / PAGE).resolve()):
                    target.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copyfile(path, target)

    def _page_files(self, project) -> list[tuple[str, int]]:
        home, found = self.folder(project) / PAGE, []
        for folder, folders, names in os.walk(home):
            folders[:] = sorted(name for name in folders if not os.path.islink(os.path.join(folder, name)))
            for name in sorted(names):
                path = os.path.join(folder, name)
                if not os.path.islink(path):
                    found.append((os.path.relpath(path, home), os.path.getsize(path)))
        return found

    # ---------- Undo ----------

    def _snapshots(self, project) -> list[str]:
        with contextlib.suppress(OSError):
            return sorted(entry.name for entry in (self.state(project) / UNDO).iterdir() if entry.is_dir())
        return []

    def can_undo(self, project) -> bool:
        return bool(self._snapshots(project))

    def snapshot(self, project) -> str | None:
        """Keep the page as it is now, so Undo can bring it back. None when
        there is no page, or it is too large to copy."""
        with self._lock:
            if not self.version(project) or sum(size for _name, size in self._page_files(project)) > PAGE_MAX_BYTES:
                return None
            # Names sort in the order they were taken, which Undo relies on.
            name = "%020d" % time.time_ns()
            target = self.state(project) / UNDO / name
            target.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
            shutil.copytree(self.folder(project) / PAGE, target, symlinks=True)
            for old in self._snapshots(project)[:-UNDO_KEPT]:
                shutil.rmtree(target.parent / old, ignore_errors=True)
        return name

    def forget_snapshot(self, project, name):
        """Drop a snapshot whose build changed nothing."""
        if name in self._snapshots(project):
            shutil.rmtree(self.state(project) / UNDO / name, ignore_errors=True)

    def undo(self, project):
        """Put the page back as it was before its last change. The page it
        replaces is kept once more, as a design can cost an hour of work."""
        with self._lock:
            names = self._snapshots(project)
            if not names:
                raise campaign_store.CampaignError(409, "There is nothing to undo.", "nothing_to_undo")
            page, replaced = self.folder(project) / PAGE, self.state(project) / REPLACED
            shutil.rmtree(replaced, ignore_errors=True)
            if page.exists():
                os.replace(page, replaced)
            os.replace(self.state(project) / UNDO / names[-1], page)

    def clear(self, project):
        """Take the page away, so the project is back to choosing one. Undo brings it back."""
        with self._lock:
            self.snapshot(project)
            shutil.rmtree(self.folder(project) / PAGE, ignore_errors=True)

    def publish(self, project, source, note="") -> list[str]:
        """Make a page that already exists this project's page: an HTML file,
        or a folder laid out as page-guide.md says, or just its page folder.
        `note` is the maker's line on it for the user. Undo brings the page it
        replaces back. Returns the files that were left out."""
        if (self.state(project) / BUILD / PENDING).exists():
            raise campaign_store.CampaignError(409, "This page is being built in Orc. Wait for it to finish, or stop it there.", "busy")
        if len(note) > NOTE_MAX:
            raise campaign_store.invalid("Keep the note to %d characters." % NOTE_MAX)
        source = Path(source).expanduser()
        home = source if (source / INDEX).exists() or not (source / PAGE).is_dir() else source / PAGE
        index = home / INDEX if source.is_dir() else source
        if index.resolve().is_relative_to(self.folder(project).resolve()):
            raise campaign_store.invalid("That is the page Orc shows. Copy its folder, change the copy and publish that.")
        try:
            body = index.read_bytes()
        except OSError as error:
            raise campaign_store.invalid("There is no page at %s: %s." % (index, error.strerror)) from None
        if not body.strip() or len(body) > INDEX_MAX_BYTES:
            raise campaign_store.invalid("A page is one HTML file of at most %d MB." % (INDEX_MAX_BYTES // 1024 // 1024))
        beside, left, size = [], [], len(body)
        if source.is_dir():
            for folder, folders, names in os.walk(home):
                folders[:] = sorted(name for name in folders if SEGMENT.fullmatch(name) and name != "node_modules")
                for name in sorted(names):
                    path = Path(folder, name)
                    relative = path.relative_to(home).as_posix()
                    if relative in (INDEX, BRIEF):
                        continue
                    kept = ((relative == DATA or os.path.splitext(name)[1].lower() in FILE_TYPES)
                            and SEGMENT.fullmatch(name) and not path.is_symlink() and path.stat().st_size <= FILE_MAX_BYTES)
                    (beside if kept else left).append(relative)
                    size += path.stat().st_size if kept else 0
        if len(beside) > PAGE_FILES_MAX or size > PAGE_MAX_BYTES:
            raise campaign_store.invalid("A page keeps at most %d files and %d MB beside it."
                                         % (PAGE_FILES_MAX, PAGE_MAX_BYTES // 1024 // 1024))
        brief = (home.parent if home.name == PAGE else home) / BRIEF
        with self._lock:
            first = not self.version(project)
            self.snapshot(project)
            page = self.folder(project) / PAGE
            shutil.rmtree(page, ignore_errors=True)
            page.mkdir(parents=True, mode=0o700)
            if source.is_dir() and brief.is_file() and brief.stat().st_size <= BRIEF_MAX_BYTES:
                shutil.copyfile(brief, self.folder(project) / BRIEF)
            for relative in beside:
                (page / relative).parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(home / relative, page / relative)
            # Last, as its version is what tells Orc there is a new page to show.
            campaign_store._write_atomic(page / INDEX, body)
            self._write_record(project, {})
            self.log(project, {"at": campaign_store.now_iso(), "prompt": "", "reply": note.strip() or "An agent made this page and put it here.",
                               "outcome": "completed", "error": None, "first": first})
        return left

    # ---------- What was asked, and what the page keeps about itself ----------

    def log(self, project, entry):
        with self._lock:
            kept = self.history(project, LOG_KEPT - 1) + [entry]
            text = "".join(json.dumps(item, ensure_ascii=False) + "\n" for item in kept)
            campaign_store._write_atomic(self.state(project) / LOG, text.encode("utf-8"))

    def history(self, project, limit=30) -> list[dict]:
        """The page's last builds, oldest first."""
        found = []
        with contextlib.suppress(OSError, UnicodeDecodeError):
            for line in (self.state(project) / LOG).read_text(encoding="utf-8").splitlines():
                with contextlib.suppress(ValueError):
                    entry = json.loads(line)
                    if isinstance(entry, dict):
                        found.append(entry)
        return found[-limit:]

    def saved(self, project) -> dict[str, str]:
        """What the page last saved about itself (its localStorage): text under names."""
        values = campaign_store._read_json(self.state(project) / SAVED, {})
        return {key: value for key, value in values.items()
                if isinstance(value, str)} if isinstance(values, dict) else {}

    def save(self, project, changes):
        """Apply the page's changes: text sets a name, null clears it. The
        whole is capped, so a page cannot fill the disk."""
        if not isinstance(changes, dict) or not all(
                key and len(key) <= SAVED_KEY_MAX and (value is None or isinstance(value, str))
                for key, value in changes.items()):
            raise campaign_store.invalid("A page saves text, or null to clear it, under short names.")
        with self._lock:
            values = {**self.saved(project), **changes}
            values = {key: value for key, value in values.items() if value is not None}
            if len(json.dumps(values, ensure_ascii=False).encode("utf-8")) > SAVED_MAX_BYTES:
                raise campaign_store.CampaignError(413, "The page saves more than %d KB." % (SAVED_MAX_BYTES // 1024), "full")
            campaign_store._write_json(self.state(project) / SAVED, values)


def png_from_url(value) -> bytes | None:
    """The bytes of a data:image/png URL, which is how the window sends a
    logo. None clears it."""
    if value is None:
        return None
    head, _, data = value.partition(",") if isinstance(value, str) else ("", "", "")
    if head != "data:image/png;base64":
        raise campaign_store.invalid("Send the logo as a PNG.")
    try:
        return base64.b64decode(data, validate=True)
    except (binascii.Error, ValueError):
        raise campaign_store.invalid("That logo could not be read.") from None
