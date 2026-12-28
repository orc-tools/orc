"""The Assets tab's right-click menu on one asset: open it in the Mac's app
for its type, show it in Finder, rename it or move it to the Trash.

An asset lives in one of two places: the run's checkout (what the diff
changed) or the run's own folder (clips and pictures it saved there). Every
path is confined to its place, names a regular media file, and is never a
mockup: Orc pairs each mockup with its built screen by name.
"""

import math
import os
import shutil
import subprocess
import sys
import tempfile
from contextlib import contextmanager

import run_files

PLACES = ("checkout", "run")
MOCKUPS = "shots/mockup/"
# macOS 15 and later: it trashes the way Finder does, so Put Back works and a
# file on another disk goes to that disk's Trash.
TRASH_TOOL = "/usr/bin/trash"


class AssetError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


def _relative(path) -> str:
    if not isinstance(path, str) or not path or "\0" in path or os.path.isabs(path):
        raise AssetError(400, "That is not an asset's path.")
    path = path.replace("\\", "/")
    return path[2:] if path.startswith("./") else path


def locate(root: str, path) -> str:
    """The real file `path` names under `root`, which must be media."""
    relative = _relative(path)
    try:
        full = run_files.resolve(root, relative)
    except run_files.FilesError as error:
        raise AssetError(error.status, error.message) from None
    if os.path.splitext(full)[1].lower() not in run_files.MEDIA_TYPES:
        raise AssetError(415, "Only images, audio and video are assets.")
    if not os.path.isfile(full):
        raise AssetError(404, f"{relative} is not on this device any more.")
    return full


def media_version(info: os.stat_result) -> str:
    """Identify a picture or clip without reading its contents."""
    return f"{info.st_mtime_ns:x}-{info.st_size:x}-{info.st_ino:x}-{info.st_ctime_ns:x}"


@contextmanager
def video_clip(full: str, version, start, end):
    """Render a local selection to a temporary MP4. Never edit the source."""
    from qa_director.video import find_ffmpeg

    if os.path.splitext(full)[1].lower() not in run_files.VIDEO_TYPES:
        raise AssetError(415, "Choose a video to export.")
    if not all(type(t) in (int, float) and 0 <= t < 1e9 and math.isfinite(t) for t in (start, end)) or start >= end:
        raise AssetError(400, "Choose a start and a later end for the clip.")
    encoder = find_ffmpeg()
    if not encoder:
        raise AssetError(503, "Exporting an MP4 needs ffmpeg on the computer running Orc.")
    with tempfile.TemporaryDirectory(prefix="orc-clip-") as directory:
        output = os.path.join(directory, "clip.mp4")
        try:
            if media_version(os.stat(full)) != version:
                raise AssetError(409, "The video changed. Reopen it before exporting.")
            # Only allow the containers in VIDEO_TYPES, never a playlist or a URL.
            subprocess.run([
                encoder, "-nostdin", "-v", "error", "-xerror", "-abort_on", "empty_output",
                "-protocol_whitelist", "file", "-format_whitelist", "mov,matroska,ogg",
                "-ss", str(start), "-i", full, "-t", str(end - start),
                "-map", "0:v:0", "-map", "0:a:0?", "-map_metadata", "-1", "-map_chapters", "-1",
                "-c:v", "libx264", "-pix_fmt", "yuv420p", "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2",
                "-threads", "2", "-preset", "veryfast", "-c:a", "aac", "-movflags", "+faststart", output,
            ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True, timeout=120)
            if media_version(os.stat(full)) != version:
                raise AssetError(409, "The video changed during export. Reopen it and try again.")
        except subprocess.TimeoutExpired:
            raise AssetError(504, "The export timed out. Try a shorter selection.") from None
        except (subprocess.CalledProcessError, OSError):
            raise AssetError(422, "Could not export this section. Check the video and selection.") from None
        yield output


def _changeable(root: str, place: str, path) -> str:
    """The file a rename or delete may change. Judged on the resolved path,
    so `shots//mockup` or another letter case still finds a mockup."""
    full = locate(root, path)
    inside = os.path.relpath(full, os.path.realpath(root)).replace(os.sep, "/")
    if place == "run" and inside.lower().startswith(MOCKUPS):
        raise AssetError(400, "A mockup keeps its name, so Orc can pair it with what was built.")
    return full


def new_name(current: str, name) -> str:
    """`name` as the file's new name, with the current extension kept."""
    if not isinstance(name, str):
        raise AssetError(400, "Enter a name.")
    name = name.strip()
    if not name:
        raise AssetError(400, "Enter a name.")
    if "/" in name or "\\" in name or "\0" in name or ":" in name:
        raise AssetError(400, "A name cannot hold / \\ or :.")
    if name.startswith("."):
        raise AssetError(400, "A name cannot start with a dot.")
    extension = os.path.splitext(current)[1]
    if os.path.splitext(name)[1].lower() != extension.lower():
        name += extension
    if len(name.encode()) > 255:
        raise AssetError(400, "That name is too long.")
    return name


def rename(root: str, place: str, path, name) -> str:
    """Renames the asset in its own folder and answers its new path, relative
    to `root` as `path` was."""
    full = _changeable(root, place, path)
    renamed = new_name(full, name)
    # The answer names where the file really is, relative to the root.
    inside = os.path.relpath(full, os.path.realpath(root)).replace(os.sep, "/")
    folder = os.path.dirname(inside)
    if renamed == os.path.basename(full):
        return inside
    target = os.path.join(os.path.dirname(full), renamed)
    # A case-only change on a case-insensitive disk names the same file.
    if os.path.lexists(target) and not (
            os.path.exists(target) and os.path.samefile(target, full)):
        raise AssetError(409, f"{renamed} is already taken in this folder.")
    try:
        os.rename(full, target)
    except OSError as error:
        raise AssetError(500, f"Could not rename it: {error.strerror or error}") from None
    return f"{folder}/{renamed}" if folder else renamed


def _trash_target(name: str) -> str:
    trash = os.path.expanduser("~/.Trash")
    os.makedirs(trash, exist_ok=True)
    stem, extension = os.path.splitext(name)
    target, count = os.path.join(trash, name), 2
    while os.path.lexists(target):
        target = os.path.join(trash, f"{stem} {count}{extension}")
        count += 1
    return target


def delete(root: str, place: str, path) -> str:
    """Moves the asset to the Trash on a Mac and deletes it elsewhere. Answers
    "trash" or "deleted"."""
    return trash(_changeable(root, place, path))


def trash(full: str) -> str:
    """Moves the file at `full` to the Trash on a Mac and deletes it
    elsewhere. Answers "trash" or "deleted"."""
    try:
        if sys.platform == "darwin":
            if os.access(TRASH_TOOL, os.X_OK):
                done = subprocess.run([TRASH_TOOL, full], capture_output=True, text=True, timeout=30)
                if done.returncode != 0:
                    raise AssetError(500, f"Could not move it to the Trash: {done.stderr.strip()}")
            else:
                shutil.move(full, _trash_target(os.path.basename(full)))
            return "trash"
        os.remove(full)
        return "deleted"
    except (OSError, subprocess.SubprocessError) as error:
        raise AssetError(500, f"Could not delete it: {error.strerror or error}") from None
