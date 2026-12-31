"""A project's board: the pieces on it and where each one sits.

    ~/.orc/campaigns/<slug>/board.json        the pieces, back to front
    ~/.orc/campaigns/<slug>/pictures/         the pictures its pieces show
    ~/.orc/campaigns/<slug>/.board-undo.json  the boards before the last changes

The window and an agent's `orc-project` change one board from two processes, so
each change names the piece it is about and is applied to the board as it is on
disk, under a lock both take. Neither ever writes back a board it read earlier.

Standard library only, like the store it sits beside.
"""
from __future__ import annotations

import contextlib
import fcntl
import hashlib
import os
from pathlib import Path
import re
import uuid

try:
    from . import campaign_store
except ImportError:  # orc-project imports this file on its own
    import campaign_store

BOARD = "board.json"
UNDO = ".board-undo.json"
LOCK = ".board.lock"
PICTURES = "pictures"

PIECE_ID = re.compile(r"[a-z0-9][a-z0-9-]{0,39}\Z")
PICTURE_NAME = re.compile(r"[0-9a-f]{20}\.(?:png|jpg|gif|webp)\Z")
VAULT_SLUG = re.compile(r"[a-z0-9][a-z0-9-]{0,63}\Z")
COLOURS = ("yellow", "green", "blue", "pink", "plain")
# What a piece starts at, and the least it can be.
SIZES = {"note": (320, 160), "list": (340, 260), "table": (380, 240), "runs": (340, 260),
         "repos": (384, 160), "picture": (420, 300), "page": (1180, 860)}
LEAST = (160, 80)
MOST = (4000, 6000)
EDGE = 20000
GAP = 32
# A new piece starts a row of its own rather than run past this.
ROW = 1640
PIECES_MAX = 200
UNDO_KEPT = 30
TITLE_MAX, TEXT_MAX, LINE_MAX = 200, 20000, 500
ITEMS_MAX, ROWS_MAX, CELLS_MAX = 200, 200, 12
PICTURE_MAX_BYTES = 8 * 1024 * 1024
PICTURE_KINDS = ((b"\x89PNG\r\n\x1a\n", "png", "image/png"), (b"\xff\xd8\xff", "jpg", "image/jpeg"),
                 (b"GIF8", "gif", "image/gif"), (b"RIFF", "webp", "image/webp"))
PICTURE_TYPES = {suffix: kind for _head, suffix, kind in PICTURE_KINDS}

# The fields each kind of piece keeps besides its id, type and place.
FIELDS = {"note": ("title", "text", "colour"), "list": ("title", "items"), "table": ("title", "rows"),
          "runs": ("title",), "repos": ("title",), "picture": ("title", "picture"),
          "page": ("title", "vault", "source")}
PLACE = ("x", "y", "w", "h")
# Moving a piece is undone by moving it back, so it takes no place in Undo.
QUIET = {*PLACE}


def _text(value, field, limit) -> str:
    if not isinstance(value, str):
        raise campaign_store.invalid("%s is text." % field)
    if len(value) > limit:
        raise campaign_store.invalid("Keep the %s to %d characters." % (field.lower(), limit))
    return value


def _items(value) -> list[dict]:
    if not isinstance(value, list) or len(value) > ITEMS_MAX:
        raise campaign_store.invalid("A list holds up to %d items." % ITEMS_MAX)
    found, seen = [], set()
    for item in value:
        item = {"text": item} if isinstance(item, str) else item
        if not isinstance(item, dict) or type(item.get("done", False)) is not bool:
            raise campaign_store.invalid("Each item is its text, and whether it is done.")
        name = item.get("id")
        if not isinstance(name, str) or not PIECE_ID.fullmatch(name) or name in seen:
            name = uuid.uuid4().hex[:8]
        seen.add(name)
        found.append({"id": name, "text": _text(item.get("text"), "Item", LINE_MAX).strip(), "done": item.get("done", False)})
    return found


def _rows(value) -> list[list[str]]:
    if not isinstance(value, list) or len(value) > ROWS_MAX or not all(
            isinstance(row, list) and len(row) <= CELLS_MAX for row in value):
        raise campaign_store.invalid("A table holds up to %d rows of %d cells." % (ROWS_MAX, CELLS_MAX))
    width = max(map(len, value), default=0)
    return [[_text(cell, "Cell", LINE_MAX) for cell in row] + [""] * (width - len(row)) for row in value]


def _checked(kind, field, value):
    if field in PLACE:
        if type(value) not in (int, float) or value != value or abs(value) > EDGE:
            raise campaign_store.invalid("A piece's place is in whole numbers.")
        value = round(value)
        at = "wh".find(field)
        return min(MOST[at], max(LEAST[at], value)) if at >= 0 else value
    if field not in FIELDS[kind]:
        raise campaign_store.invalid("A %s piece has no %s." % (kind, field))
    if field == "items":
        return _items(value)
    if field == "rows":
        return _rows(value)
    if field == "colour" and value not in COLOURS:
        raise campaign_store.invalid("A note is %s." % ", ".join(COLOURS[:-1]) + " or " + COLOURS[-1])
    if field == "picture" and not (isinstance(value, str) and PICTURE_NAME.fullmatch(value)):
        raise campaign_store.invalid("Add the picture before the piece that shows it.")
    if field == "vault" and not (isinstance(value, str) and VAULT_SLUG.fullmatch(value)):
        raise campaign_store.invalid("There is no such vault.")
    return _text(value, field.capitalize(), TEXT_MAX if field in ("text", "source") else TITLE_MAX)


def _hit(a, b) -> bool:
    return (a["x"] < b["x"] + b["w"] + GAP and b["x"] < a["x"] + a["w"] + GAP
            and a["y"] < b["y"] + b["h"] + GAP and b["y"] < a["y"] + a["h"] + GAP)


def place(pieces, width, height) -> tuple[int, int]:
    """The highest free place for a new piece, then the one furthest left."""
    if not pieces:
        return 40, GAP
    left = min(40, *(piece["x"] for piece in pieces))
    lines = {left, *(piece["x"] + piece["w"] + GAP for piece in pieces)}
    tops = {min(GAP, *(piece["y"] for piece in pieces)), *(piece["y"] + piece["h"] + GAP for piece in pieces)}
    for y in sorted(tops):
        for x in sorted(lines):
            spot = {"x": x, "y": y, "w": width, "h": height}
            if (x == left or x + width <= left + ROW) and not any(_hit(spot, piece) for piece in pieces):
                return x, y
    raise AssertionError("below every piece there is always room")


def _stored(value) -> list[dict]:
    """The pieces of a stored board that still make sense, whoever wrote it."""
    found, seen = [], set()
    for piece in value if isinstance(value, list) else []:
        kind = piece.get("type") if isinstance(piece, dict) else None
        name = piece.get("id") if kind in FIELDS else None
        if not isinstance(name, str) or not PIECE_ID.fullmatch(name) or name in seen:
            continue
        kept = {"id": name, "type": kind}
        for field in (*PLACE, *FIELDS[kind]):
            with contextlib.suppress(campaign_store.CampaignError):
                if field in piece:
                    kept[field] = _checked(kind, field, piece[field])
        width, height = SIZES[kind]
        seen.add(name)
        found.append({"x": 40, "y": GAP, "w": width, "h": height, **kept})
    return found


class Boards:
    """`store` is the project store: a board is one more file of a project's."""

    def __init__(self, store):
        self.store = store

    def _folder(self, slug) -> Path:
        return self.store._require_dir(slug)

    @contextlib.contextmanager
    def _locked(self, slug):
        # The thread lock first: two threads of one process may share a file lock.
        with self.store.lock, open(self._folder(slug) / LOCK, "a+b") as handle:
            fcntl.flock(handle, fcntl.LOCK_EX)
            yield

    def _first(self, slug) -> list[dict]:
        """What a project nobody has arranged yet starts with."""
        meta, pieces = self.store.load_meta(slug), []
        brief = self.store.read_context(slug).split("## Brief", 1)
        brief = brief[1].split("\n## ", 1)[0].strip() if len(brief) == 2 else ""
        if brief:
            self._put(pieces, "note", {"title": "Brief", "text": brief[:TEXT_MAX]}, "brief")
        if not meta.get("vault") or meta.get("repos") or meta.get("linkedRuns"):
            self._put(pieces, "runs", {"title": "Runs"}, "runs")
        if meta.get("repos"):
            self._put(pieces, "repos", {"title": "Linked repos"}, "repos")
        return pieces

    @staticmethod
    def _put(pieces, kind, fields, name) -> dict:
        given = {field: _checked(kind, field, value) for field, value in fields.items()}
        width, height = SIZES[kind]
        piece = {"id": name, "type": kind, "w": width, "h": height, **given}
        if "x" not in piece or "y" not in piece:
            piece["x"], piece["y"] = place(pieces, piece["w"], piece["h"])
        pieces.append(piece)
        return piece

    def pieces(self, slug) -> list[dict]:
        """The pieces, back to front."""
        saved = self.store._rj(self._folder(slug) / BOARD)
        return _stored(saved.get("pieces")) if isinstance(saved, dict) else self._first(slug)

    def _undo(self, slug) -> list:
        """Each board as it was before a change, oldest first, with where that
        change itself put a piece."""
        kept = self.store._rj(self._folder(slug) / UNDO, [])
        return [row for row in kept if isinstance(row, dict)] if isinstance(kept, list) else []

    def can_undo(self, slug) -> bool:
        return bool(self._undo(slug))

    def _save(self, slug, pieces, before=None, put=None):
        folder = self._folder(slug)
        if before is not None:
            self.store._wj(folder / UNDO, [*self._undo(slug), {"pieces": before, "put": put or {}}][-UNDO_KEPT:])
        self.store._wj(folder / BOARD, {"schemaVersion": 1, "pieces": pieces})

    def add(self, slug, kind, fields, *, first=False) -> dict:
        """Put a new piece on the board, in a free place unless it is given one.
        `first` starts the board with it, rather than with what a board starts with."""
        if kind not in FIELDS:
            raise campaign_store.invalid("A piece is one of: %s." % ", ".join(FIELDS))
        with self._locked(slug):
            before = [] if first else self.pieces(slug)
            if len(before) >= PIECES_MAX:
                raise campaign_store.invalid("A board holds up to %d pieces." % PIECES_MAX)
            if fields.get("picture") and not (self._folder(slug) / PICTURES / str(fields["picture"])).is_file():
                raise campaign_store.invalid("Add the picture before the piece that shows it.")
            pieces = list(before)
            piece = self._put(pieces, kind, fields, "%s-%s" % (kind, uuid.uuid4().hex[:6]))
            self._save(slug, pieces, None if first else before)
        return piece

    @staticmethod
    def _at(pieces, name) -> int:
        at = next((index for index, piece in enumerate(pieces) if piece["id"] == name), None)
        if at is None:
            raise campaign_store.not_found("That piece is no longer on the board.")
        return at

    def change(self, slug, name, fields) -> dict:
        """Change some of a piece's fields, leaving the rest of the board as it is."""
        with self._locked(slug):
            pieces = self.pieces(slug)
            at = self._at(pieces, name)
            given = {field: _checked(pieces[at]["type"], field, value) for field, value in fields.items()}
            if set(given) - QUIET and {**pieces[at], **given} != pieces[at]:
                before = list(pieces)
            else:
                before = None
            pieces[at] = {**pieces[at], **given}
            self._save(slug, pieces, before, {name: {side: value for side, value in given.items() if side in PLACE}})
            return pieces[at]

    def tick(self, slug, name, item, done) -> dict:
        """Tick one item of a list, whatever else has changed in it since it was drawn."""
        if type(done) is not bool:
            raise campaign_store.invalid("An item is done or not.")
        with self._locked(slug):
            pieces = self.pieces(slug)
            at = self._at(pieces, name)
            rows = pieces[at].get("items") or []
            if item not in [row["id"] for row in rows]:
                raise campaign_store.not_found("That item is no longer in the list.")
            before = list(pieces)
            pieces[at] = {**pieces[at], "items": [{**row, "done": done} if row["id"] == item else row for row in rows]}
            self._save(slug, pieces, before)
            return pieces[at]

    def raise_piece(self, slug, name):
        """Bring a piece in front of the ones it overlaps."""
        with self._locked(slug):
            pieces = self.pieces(slug)
            pieces.append(pieces.pop(self._at(pieces, name)))
            self._save(slug, pieces)

    def remove(self, slug, name) -> dict:
        with self._locked(slug):
            before = self.pieces(slug)
            at = self._at(before, name)
            self._save(slug, before[:at] + before[at + 1:], before)
            return before[at]

    def undo(self, slug):
        """Put back the pieces as they were before the last change to what one
        says. A piece that was moved since stays where it was put."""
        with self._locked(slug):
            kept = self._undo(slug)
            if not kept:
                raise campaign_store.CampaignError(409, "There is nothing to undo.", "nothing_to_undo")
            now, before, put = self.pieces(slug), _stored(kept[-1].get("pieces")), kept[-1].get("put") or {}
            said, here = {piece["id"]: piece for piece in before}, {piece["id"] for piece in now}
            pieces = [{**said[piece["id"]], **{side: piece[side] for side in PLACE if put.get(piece["id"], {}).get(side) != piece[side]}}
                      for piece in now if piece["id"] in said]
            for at, piece in enumerate(before):
                if piece["id"] not in here:
                    pieces.insert(at, piece)
            self._save(slug, pieces)
            self.store._wj(self._folder(slug) / UNDO, kept[:-1])

    def restore(self, slug, name):
        """Put back one piece that was removed, whatever has changed since."""
        with self._locked(slug):
            before = self.pieces(slug)
            if any(piece["id"] == name for piece in before):
                raise campaign_store.CampaignError(409, "That piece is already on the board.", "already_there")
            gone = next((piece for kept in reversed(self._undo(slug)) for piece in _stored(kept.get("pieces")) if piece["id"] == name), None)
            if gone is None:
                raise campaign_store.not_found("That piece can no longer be put back.")
            if len(before) >= PIECES_MAX:
                raise campaign_store.invalid("A board holds up to %d pieces." % PIECES_MAX)
            self._save(slug, [*before, gone], before)

    # ---------- Pictures ----------

    def keep_picture(self, slug, body: bytes) -> str:
        """Keep a picture for a piece to show, and return the name it goes by."""
        suffix = next((suffix for head, suffix, _kind in PICTURE_KINDS if body.startswith(head)), None)
        if suffix is None or (suffix == "webp" and body[8:12] != b"WEBP"):
            raise campaign_store.invalid("A picture is a PNG, JPEG, GIF or WebP.")
        if len(body) > PICTURE_MAX_BYTES:
            raise campaign_store.invalid("A picture is at most %d MB." % (PICTURE_MAX_BYTES // 1024 // 1024))
        name = "%s.%s" % (hashlib.sha256(body).hexdigest()[:20], suffix)
        path = self._folder(slug) / PICTURES / name
        if not path.is_file():
            campaign_store._write_atomic(path, body)
        return name

    def picture(self, slug, name) -> tuple[bytes, str]:
        path = self._folder(slug) / PICTURES / name
        if not PICTURE_NAME.fullmatch(name) or path.is_symlink() or not path.is_file():
            raise campaign_store.not_found("Not found.")
        return path.read_bytes(), PICTURE_TYPES[os.path.splitext(name)[1][1:]]
