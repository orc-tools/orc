"""A short README and at most one local product shot for Switch project."""
from __future__ import annotations

import base64
import os
from pathlib import Path
import re

import pr_body_images
import run_files
import staged_images


README_BYTES = 16 * 1024
SHOT_BYTES = 2 * 1024 * 1024
SHOT_NAME = re.compile(r"\b(?:screen ?shots?|product ?shot|preview|demo|hero)\b", re.I)
DECORATION = re.compile(r"\b(?:badges?|banner|icon|logo|shield)\b", re.I)


def _readme(root: Path) -> str:
    for name in ("README.md", "README.markdown", "README", "README.txt", "README.rst"):
        for stem in ("README", "Readme", "readme"):
            path = root / name.replace("README", stem)
            if not path.is_file() or path.is_symlink():
                continue
            try:
                with path.open("rb") as stream:
                    body = stream.read(README_BYTES + 1)
            except OSError:
                continue
            if b"\0" not in body:
                text = body[:README_BYTES].decode("utf-8-sig", errors="replace").strip()
                if text:
                    return text + ("\n\n…" if len(body) > README_BYTES else "")
    return ""


def _candidates(readme: str):
    # Prefer a shot the author chose for the README. A badge or banner is
    # often the first image, so look for a clue in the alt text or path.
    for source, alt in pr_body_images.image_references(readme, allow_html=True)[:32]:
        try:
            path = pr_body_images.local_image_path(source, Path("README.md"))
        except ValueError:
            continue
        if not path or path.is_absolute() or path.suffix.lower() not in run_files.IMAGE_TYPES:
            continue
        words = re.sub(r"[-_./]+", " ", f"{path} {alt}")
        if SHOT_NAME.search(words) and not DECORATION.search(words):
            yield str(path)
    for folder in ("", "docs/", ".github/"):
        for extension in ("png", "jpg", "webp"):
            yield f"{folder}screenshot.{extension}"


def preview(cwd: str) -> dict:
    readme = _readme(Path(cwd))
    result = {"readme": readme}
    for path in dict.fromkeys(_candidates(readme)):
        try:
            handle, mime = run_files.open_media([cwd], path)
            with handle:
                if os.fstat(handle.fileno()).st_size > SHOT_BYTES:
                    continue
                body = handle.read(SHOT_BYTES + 1)
        except (OSError, run_files.FilesError):
            continue
        if len(body) <= SHOT_BYTES and staged_images.image_type(body) == mime:
            result["image"] = f"data:{mime};base64,{base64.b64encode(body).decode('ascii')}"
            break
    return result
