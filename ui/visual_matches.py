"""Compare a pasted image to nearby evidence, entirely on this machine."""
from __future__ import annotations

from dataclasses import dataclass
import io
import math
from pathlib import Path
import re
import struct
import subprocess
import sys
import tempfile
import time

from safe_files import read_bytes, read_json
import staged_images

SIDE = 48
PIXELS = 24_000_000
MIN_SIMILARITY = .66


@dataclass
class Preview:
    width: int
    height: int
    pixels: bytes


def _mac_preview(data):
    # Use a private copy. Never pass an attachment path to the decoder.
    with tempfile.TemporaryDirectory() as folder:
        source = Path(folder) / "source"
        bmp = Path(folder) / "grid.bmp"
        source.write_bytes(data)
        info = subprocess.check_output(["/usr/bin/sips", "-g", "pixelWidth", "-g", "pixelHeight", source],
                                       stderr=subprocess.DEVNULL, text=True, timeout=2)
        size = dict(re.findall(r"pixel(Width|Height): (\d+)", info))
        width, height = int(size.get("Width", 0)), int(size.get("Height", 0))
        if not 0 < width * height <= PIXELS:
            return None
        subprocess.run(["/usr/bin/sips", "-z", str(SIDE), str(SIDE), "-s", "format", "bmp", source,
                        "--out", bmp], check=True, timeout=2, capture_output=True)
        body = bmp.read_bytes()
        offset, = struct.unpack_from("<I", body, 10)
        w, h, _, bpp = struct.unpack_from("<iiHH", body, 18)
        if (w, abs(h)) != (SIDE, SIDE) or bpp not in (24, 32):
            return None
        stride = SIDE * (bpp // 8)
        rows = [body[i:i + stride] for i in range(offset, offset + SIDE * stride, stride)]
        if len(rows[-1]) != stride:
            return None
        if h > 0:
            rows.reverse()
        return Preview(width, height, bytes(v for row in rows for i in range(0, stride, bpp // 8)
                                            for v in row[i:i + 3][::-1]))


def preview(data):
    """An optional thumbnail. Exact comparison and agent vision work without a decoder."""
    if not data or not staged_images.image_type(data):
        return None
    try:
        try:
            from PIL import Image
        except ImportError:
            return _mac_preview(data) if sys.platform == "darwin" else None
        try:
            with Image.open(io.BytesIO(data), formats=("JPEG", "PNG", "WEBP", "GIF", "BMP")) as image:
                if image.width * image.height <= PIXELS and not getattr(image, "is_animated", False):
                    pixels = image.convert("RGB").resize((SIDE, SIDE)).tobytes()
                    return Preview(image.width, image.height, pixels)
        except Image.DecompressionBombError:
            return None
    except (OSError, ValueError, SyntaxError, KeyError, ImportError, OverflowError, struct.error,
            subprocess.SubprocessError):
        pass
    return None


def compare(a, b):
    """Normalise by contrast so two mostly empty dark pages don't look identical."""
    if not a or not b or abs(math.log(a.width * b.height / (b.width * a.height))) > .08:
        return 0, None
    delta = [(x - y) ** 2 for x, y in zip(a.pixels, b.pixels)]
    mean = sum(a.pixels) / len(a.pixels)
    contrast = sum((x - mean) ** 2 for x in a.pixels)
    if contrast < 25 * len(delta):
        return 0, None
    similarity = 1 - sum(delta) / contrast
    # Report a region only for localised differences on otherwise aligned pages.
    region = None
    if similarity > .5 and max(delta) > 400:
        cells = [0] * 9
        for i, value in enumerate(delta):
            y, x = divmod(i // 3, SIDE)
            cells[(3 * y // SIDE) * 3 + 3 * x // SIDE] += value
        if max(cells) > sum(delta) * .45:
            y, x = divmod(cells.index(max(cells)), 3)
            region = ("top", "middle", "bottom")[y] + " " + ("left", "centre", "right")[x]
    return max(0, similarity), region


def _candidates(run, repo, tracked):
    manifest = read_json(run, "shots/manifest.json", 512 * 1024)
    if isinstance(manifest, dict):
        manifest = manifest.get("shots")
    if isinstance(manifest, list):
        for index, entry in enumerate(manifest[:40]):
            if not isinstance(entry, dict):
                continue
            for side in ("after", "before", "mockup"):
                path = entry.get(side)
                if not isinstance(path, str) or not path or "\0" in path:
                    continue
                path = Path(path.removeprefix("shots/"))
                if path.is_absolute() or ".." in path.parts:
                    continue
                frames = entry.get("capture")
                frame = frames.get(side) if isinstance(frames, dict) else None
                info = {"side": side, "label": entry.get("label"), "flow": entry.get("flow"),
                        "head": entry.get("head") if side == "after" else None}
                if isinstance(frame, dict):
                    info.update({key: frame.get(key) for key in ("view", "target", "setup", "method")})
                info = {k: v for k, v in info.items() if isinstance(v, str) and 0 < len(v) <= 240}
                size = frame.get("viewport") if isinstance(frame, dict) else None
                if isinstance(size, dict) and all(type(size.get(k)) is int and 0 < size[k] <= 100000
                                                  for k in ("width", "height")):
                    info["viewport"] = [size["width"], size["height"]]
                yield run, "shots/" + str(path), info, index
    for path in tracked:
        if ({"shots", "screenshots", "snapshots", "__screenshots__"}.intersection(Path(path).parts)
                and path.lower().endswith(staged_images.IMAGE_EXTENSIONS)):
            yield repo, path, {}, None


def find_matches(data, run, repo, tracked):
    reference = preview(data)
    result = {}
    if reference:
        result["imagePixels"] = [reference.width, reference.height]
    matches = []
    deadline = time.monotonic() + 5
    remaining = 64 * 1024 * 1024
    candidates = _candidates(run, repo, tracked)
    siblings = {}
    for index, (root, path, info, pair) in enumerate(candidates):
        if index >= 80 or time.monotonic() > deadline or remaining <= 0:
            result["partial"] = True
            break
        other = read_bytes(root, path, min(remaining, staged_images.MAX_BYTES))
        if not other:
            continue
        remaining -= len(other)
        if pair is not None and staged_images.image_type(other):
            siblings.setdefault(pair, {})[info["side"]] = path
        exact = data == other
        similarity, region = (1, None) if exact else compare(reference, preview(other) if reference else None)
        if similarity < MIN_SIMILARITY:
            continue
        match = dict(info, path=path, root="run" if root == run else "project",
                     match="identical" if exact else "similar")
        if region:
            match["largestDifference"] = region
        matches.append((similarity, match, pair))
    matches.sort(key=lambda item: -item[0])
    result["pictures"] = []
    for _, match, pair in matches[:3]:
        result["pictures"].append(match)
        for side, path in siblings.get(pair, {}).items():
            if side != match["side"]:
                match[side] = path
    return result
