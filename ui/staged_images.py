"""Attachments: the image, video and audio types Orc shows and plays, every
other file it takes as it is, and the staged files a composer paste leaves
under ``~/.orc/attachments`` for a message to reference.

A message carries each image as a ``[Image attachment: <path>]`` line. The
path only means something on the machine that took the upload, so anything
that hands the message to an agent running elsewhere checks the file here
first and delivers the bytes itself.

A video travels as a ``[Video attachment: <path>]`` line, an audio clip as an
``[Audio attachment: <path>]`` line, and any other file, such as Markdown, text
or a PDF, as a ``[File attachment: <path>]`` line. None is delivered elsewhere:
the agent reading the message inspects the file at that path.
"""
from __future__ import annotations

import os
import stat

MAX_BYTES = 10 * 1024 * 1024
TYPES = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/gif": "gif",
    "image/webp": "webp",
    "image/bmp": "bmp",
    "image/avif": "avif",
}
MAX_VIDEO_BYTES = 200 * 1024 * 1024
VIDEO_TYPES = {
    "video/mp4": "mp4",
    "video/quicktime": "mov",
    "video/webm": "webm",
}
MAX_AUDIO_BYTES = 50 * 1024 * 1024
AUDIO_TYPES = {
    "audio/mpeg": "mp3",
    "audio/wav": "wav",
    "audio/mp4": "m4a",
    "audio/ogg": "ogg",
    "audio/flac": "flac",
    "audio/aac": "aac",
    "audio/aiff": "aiff",
}
AUDIO_MIME_ALIASES = {
    "audio/mp3": "audio/mpeg",
    "audio/x-mp3": "audio/mpeg",
    "audio/wave": "audio/wav",
    "audio/x-wav": "audio/wav",
    "audio/vnd.wave": "audio/wav",
    "audio/x-m4a": "audio/mp4",
    "audio/m4a": "audio/mp4",
    "audio/mp4a-latm": "audio/mp4",
    "audio/opus": "audio/ogg",
    "application/ogg": "audio/ogg",
    "audio/x-flac": "audio/flac",
    "audio/x-aac": "audio/aac",
    "audio/aacp": "audio/aac",
    "audio/x-aiff": "audio/aiff",
}
# Any other file is stored as it came: nothing about its content is checked, so
# it is never shown or played, only read as text or downloaded.
MAX_FILE_BYTES = 50 * 1024 * 1024
FILE_TYPE = "application/octet-stream"
IMAGE_EXTENSIONS = (".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".avif")
AUDIO_EXTENSIONS = (".mp3", ".wav", ".m4a", ".ogg", ".oga", ".opus", ".flac", ".aac", ".aif", ".aiff")
VIDEO_EXTENSIONS = (".mp4", ".mov", ".webm")
# ISO BMFF major brands that hold video. Audio-only (M4A) and still-image
# (HEIC) files share the container and stay out.
MP4_BRANDS = (b"isom", b"iso2", b"iso4", b"iso5", b"iso6", b"mp41", b"mp42",
              b"avc1", b"M4V ", b"M4VH", b"M4VP", b"mmp4", b"dash")
M4A_BRANDS = (b"M4A ", b"M4B ")
GENERIC_MP4_AUDIO_BRANDS = (b"mp41", b"mp42", b"isom", b"iso2")
# How an attachment line opens, for every reader of one to build on.
LINE_START = r"\[(?:Image|Video|Audio|File) attachment:"


def image_type(body):
    """Return a browser-safe image MIME from its signature, never its name."""
    if body.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if body.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if body.startswith((b"GIF87a", b"GIF89a")):
        return "image/gif"
    if len(body) >= 12 and body[:4] == b"RIFF" and body[8:12] == b"WEBP":
        return "image/webp"
    if body.startswith(b"BM"):
        return "image/bmp"
    # ISO BMFF: the major or a compatible brand identifies AVIF.
    if len(body) >= 16 and body[4:8] == b"ftyp" and any(
            body[i:i + 4] in (b"avif", b"avis")
            for i in range(8, min(len(body) - 3, 32), 4)):
        return "image/avif"
    return None


def video_type(head):
    """Return the video container MIME from its signature, never its name."""
    if len(head) >= 12 and head[4:8] == b"ftyp":
        if head[8:12] == b"qt  ":
            return "video/quicktime"
        if head[8:12] in MP4_BRANDS:
            return "video/mp4"
    # Matroska shares the EBML magic; only its WebM doctype plays in a browser.
    if head.startswith(b"\x1a\x45\xdf\xa3") and b"webm" in head[:64]:
        return "video/webm"
    return None


def audio_type(head, *, allow_generic_mp4=False):
    """Return a browser-safe audio MIME from its signature, never its name."""
    if head.startswith(b"ID3") or (len(head) > 1 and head[0] == 0xFF
                                   and (head[1] & 0xE0) == 0xE0 and (head[1] & 0x06) != 0):
        # 0xFFF0/0xFFF1 with layer bits 00 is AAC in ADTS, not MP3.
        return "audio/mpeg"
    if len(head) > 1 and head[0] == 0xFF and (head[1] & 0xF6) == 0xF0:
        return "audio/aac"
    if len(head) >= 12 and head[:4] == b"RIFF" and head[8:12] == b"WAVE":
        return "audio/wav"
    if head.startswith(b"OggS"):
        return "audio/ogg"
    if head.startswith(b"fLaC"):
        return "audio/flac"
    if len(head) >= 12 and head[:4] == b"FORM" and head[8:12] in (b"AIFF", b"AIFC"):
        return "audio/aiff"
    if len(head) >= 12 and head[4:8] == b"ftyp":
        brand = head[8:12]
        if brand in M4A_BRANDS or (allow_generic_mp4 and brand in GENERIC_MP4_AUDIO_BRANDS):
            return "audio/mp4"
    return None


def attachment_label(path):
    """The prompt line label (`Image`, `Video`, `Audio`, or `File`) for an attachment path."""
    extension = os.path.splitext(str(path or ""))[1].lower()
    if extension in VIDEO_EXTENSIONS:
        return "Video"
    if extension in AUDIO_EXTENSIONS:
        return "Audio"
    return "Image" if extension in IMAGE_EXTENSIONS else "File"


def media_type_for(name):
    """The image, video or audio MIME a file's extension names, or None."""
    extension = os.path.splitext(str(name or ""))[1].lower()
    extension = {".jpeg": ".jpg", ".oga": ".ogg", ".opus": ".ogg", ".aif": ".aiff"}.get(extension, extension)
    return next((mime for types in (TYPES, VIDEO_TYPES, AUDIO_TYPES)
                 for mime, known in types.items() if "." + known == extension), None)


def attachment_line(path):
    return "[%s attachment: %s]" % (attachment_label(path), path)


def jail(config_dir):
    return os.path.realpath(os.path.join(config_dir, "attachments"))


def _staged(config_dir, path):
    """``(size, None)`` for a regular file inside this machine's attachment
    jail, else ``(None, why not)``."""
    base = jail(config_dir)
    if not isinstance(path, str) or os.path.dirname(path) != base or os.path.realpath(path) != path:
        return None, "not one of Orc's attachments on this machine"
    try:
        info = os.lstat(path)
    except OSError:
        return None, "not on this machine"
    if not stat.S_ISREG(info.st_mode):
        return None, "not on this machine"
    return info.st_size, None


def check(config_dir, path):
    """Why the staged image at ``path`` cannot be delivered, or None when it
    is a regular image file inside this machine's attachment jail."""
    size, reason = _staged(config_dir, path)
    if reason:
        return reason
    if size > MAX_BYTES:
        return "larger than 10 MB"
    try:
        with open(path, "rb") as handle:
            head = handle.read(64)
    except OSError:
        return "unreadable"
    return None if image_type(head) else "not a supported image"


def _over(limit):
    return "over %d MB" % (limit // (1024 * 1024))


def attachable(config_dir, path):
    """``(MIME type, None)`` of the staged file at ``path``, or ``(None, why
    not)``: outside the jail, over the most a run's chat takes of its kind (10
    MB image, 50 MB audio or other file, 200 MB video), or not the image, video
    or audio its name says."""
    size, reason = _staged(config_dir, path)
    if reason:
        return None, reason
    try:
        with open(path, "rb") as handle:
            head = handle.read(64)
    except OSError:
        return None, "unreadable"
    if attachment_label(path) == "File":
        return (FILE_TYPE, None) if size <= MAX_FILE_BYTES else (None, _over(MAX_FILE_BYTES))
    kind = (image_type(head)
            or audio_type(head, allow_generic_mp4=path.lower().endswith(".m4a"))
            or video_type(head))
    if not kind:
        return None, "not a supported image, video or audio file"
    if kind.startswith("video/"):
        limit = MAX_VIDEO_BYTES
    elif kind.startswith("audio/"):
        limit = MAX_AUDIO_BYTES
    else:
        limit = MAX_BYTES
    if size > limit:
        return None, _over(limit)
    return kind, None
