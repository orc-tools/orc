"""The data the user can review and hand to a site builder, from the same snapshot."""
from __future__ import annotations

import base64
from collections import Counter
from contextlib import ExitStack
import hashlib
import io
from itertools import islice
import json
import os
from pathlib import Path
import re
import struct
import subprocess
import sys
import tempfile
import unicodedata
import zlib

from eval_results import BENCH, JUDGED, MEASURED, bench_scores, read_bytes, read_json, read_results

RUN = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,190}")
MAX_IMAGE = 4 * 1024 * 1024
MAX_PIXELS = 10_000_000
PNG = b"\x89PNG\r\n\x1a\n"
PICTURES = {".jpg", ".jpeg", ".png", ".webp"}
INVALID = "Orc couldn’t read the results of this eval."


def _size(width, height):
    return 0 < width <= 8192 and 0 < height <= 8192 and width * height <= MAX_PIXELS


def _chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))


def _png(data):
    """Keep only pixel data. Check the CRCs, size and every scanline before
    recompressing, so even text after the deflate stream cannot come along.
    Orc's own screenshots need no external decoder."""
    if not data.startswith(PNG) or data[8:16] != b"\0\0\0\rIHDR":
        return None
    header = data[16:29]
    width, height, depth, colour, compression, filtering, interlace = struct.unpack(">IIBBBBB", header)
    channels = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}.get(colour)
    if not _size(width, height) or not channels or depth != 8 or compression or filtering or interlace:
        return None
    start, palette, compressed = 8, b"", bytearray()
    for _ in range(2048):
        length, kind = struct.unpack_from(">I4s", data, start)
        end = start + 8 + length
        checksum, = struct.unpack_from(">I", data, end)
        if checksum != zlib.crc32(data[start + 4:end]):
            return None
        if kind == b"IDAT":
            compressed.extend(data[start + 8:end])
        elif kind == b"PLTE" and colour == 3 and not palette and not compressed and 0 < length <= 768 and length % 3 == 0:
            palette = data[start:end + 4]
        elif kind == b"IEND":
            if length or end + 4 != len(data):
                return None
            break
        elif start != 8 and (kind[0] < 97 or kind in (b"acTL", b"tRNS")):
            return None
        start = end + 4
    else:
        return None
    if colour == 3 and not palette:
        return None
    stride = width * channels + 1
    decoder = zlib.decompressobj()
    rows = decoder.decompress(compressed, stride * height + 1)
    if not decoder.eof or decoder.unused_data or len(rows) != stride * height or max(rows[::stride]) > 4:
        return None
    return PNG + _chunk(b"IHDR", header) + palette + _chunk(b"IDAT", zlib.compress(rows)) + _chunk(b"IEND", b"")


def _decode(data):
    """Decode a still image from private bytes, never by passing a candidate
    path to a decoder. Like run_archive, use system sips on macOS or Pillow."""
    if data.startswith(PNG):
        return _png(data)
    jpeg = data.startswith(b"\xff\xd8\xff") and data.endswith(b"\xff\xd9")
    webp = data.startswith(b"RIFF") and data[8:12] == b"WEBP" and b"ANIM" not in data
    if not (jpeg or webp):
        return None
    if sys.platform == "darwin":
        with tempfile.TemporaryDirectory() as folder:
            source = Path(folder) / ("frame.jpg" if jpeg else "frame.webp")
            source.write_bytes(data)
            info = subprocess.check_output(
                ["/usr/bin/sips", "-g", "format", "-g", "pixelWidth", "-g", "pixelHeight", source],
                stderr=subprocess.DEVNULL, timeout=2, text=True)
            props = dict(re.findall(r"^\s+(\w+): (\w+)$", info, re.M))
            size = int(props.get("pixelWidth", 0)), int(props.get("pixelHeight", 0))
            if props.get("format") not in ("jpeg", "webp") or not _size(*size):
                return None
            resize = ["-Z", "1600"] if max(size) > 1600 else []
            subprocess.run(["/usr/bin/sips", *resize, "-s", "format", "png", source,
                            "--out", Path(folder) / "frame.png"], check=True, timeout=3,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            return _png(read_bytes(folder, "frame.png", MAX_IMAGE) or b"")
    try:
        from PIL import Image
    except ImportError:
        return None
    try:
        with Image.open(io.BytesIO(data), formats=("JPEG", "WEBP")) as image:
            if not _size(*image.size) or getattr(image, "is_animated", False):
                return None
            image.thumbnail((1600, 1600))
            out = io.BytesIO()
            image.convert("RGBA").save(out, format="PNG")
            return _png(out.getvalue())
    except Image.DecompressionBombError:
        return None


def _image(runs, path):
    data = read_bytes(runs, path, MAX_IMAGE)
    try:
        png = _decode(data) if data else None
    except (OSError, ValueError, struct.error, zlib.error, subprocess.SubprocessError):
        return None
    if png and len(png) <= MAX_IMAGE:
        return "data:image/png;base64," + base64.b64encode(png).decode("ascii")
    return None


def _files(runs, relative):
    """Bound discovery to known output folders and skip links at every level."""
    try:
        with ExitStack() as stack:
            fd = None
            for part in (runs, *relative.parts):
                fd = os.open(part, os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=fd)
                stack.callback(os.close, fd)
            with os.scandir(fd) as entries:
                return sorted(entry.name for entry in islice(entries, 128)
                              if not entry.name.startswith(".") and entry.is_file(follow_symlinks=False)
                              and Path(entry.name).suffix.lower() in PICTURES)
    except OSError:
        return []


def _frames(runs, run_id, run_meta, item, benchmark):
    """Yield a scene key and relative path. Neither is sent to the builder."""
    if benchmark and (item["jobs"].get("design") or {}).get("picture"):
        yield "benchmark", Path(run_id) / MEASURED / str(item["index"]) / "built.png"
    child_id = item["child"].get("childRunId")
    if not isinstance(child_id, str) or not RUN.fullmatch(child_id) or child_id == run_id:
        return
    if (runs / child_id).is_symlink() or (runs / child_id / "meta.json").is_symlink():
        return
    try:
        child = run_meta(child_id)
    except (OSError, ValueError):
        return
    if not child or child.get("parentRunId") != run_id or child.get("remote") or child.get("runId", child_id) != child_id:
        return
    root = Path(child_id)
    manifest = read_json(runs, root / "shots/manifest.json", 256 * 1024)
    shots = manifest.get("shots") if isinstance(manifest, dict) else manifest
    if isinstance(shots, list):
        for shot in shots[:64]:
            after = shot.get("after") if isinstance(shot, dict) else None
            if not isinstance(after, str) or len(after) > 512 or "\\" in after:
                continue
            path = Path(after.removeprefix("./").removeprefix("shots/"))
            if (path.is_absolute() or path.suffix.lower() not in PICTURES or len(path.parts) > 5
                    or any(part.startswith(".") or part.lower() in ("before", "mockups") for part in path.parts)):
                continue
            view = shot.get("view") or shot.get("flow") or shot.get("label")
            yield view if isinstance(view, str) else path.stem, root / "shots" / path
    else:
        for folder in ("shots/after", "shots"):
            for name in _files(runs, root / folder):
                yield Path(name).stem, root / folder / name
    for folder in ("demo", "media"):
        for name in _files(runs, root / folder):
            yield Path(name).stem, root / folder / name


def _images(runs, run_id, run_meta, items, benchmark):
    # Prefer the same view for all models, keeping each image with its owner.
    frames = {item["index"]: list(islice(_frames(runs, run_id, run_meta, item, benchmark), 24)) for item in items}
    frequency = Counter(key for choices in frames.values() for key in {key for key, path in choices})
    found = {}
    for index, choices in frames.items():
        for _, path in sorted(choices, key=lambda pair: -frequency[pair[0]])[:4]:
            image = _image(runs, path)
            if image:
                found[index] = image
                break
    return found


# Only short, plain report prose may supplement the structured measurements.
# Discard whole sentences rather than leaving a comparison with its units missing.
PRIVATE = re.compile(r"[/\\<>@{}\[\]`]|\b(?:data|file):|\w\.[a-z]{2,}\b|\b(?:prompts?|tokens?|diff|chat)\b", re.I)
PRICE = re.compile(r"[$€£¥¢%]|\b(?:usd|dollars?|cents?|cost\w*|pric\w*|paid|spend\w*|spent|cheap\w*|"
                   r"budget\w*|expensive|affordable|savings?|money|value for money)\b", re.I)
TIME = re.compile(r"\d:\d\d|\d\s*(?:ms|[smhd])\b|\b(?:seconds?|minutes?|hours?|days?|secs?|mins?|hrs?|time\w*|"
                  r"duration|speed\w*|quick\w*|fast\w*|slow\w*|took|elapsed|latency|sooner)\b", re.I)
OUTCOME = re.compile(r"\b(?:wins?|won|winners?|lost|losers?|tied?|judge\w*|verdict|best|preferred|picked|"
                     r"leads?|leading|beats?|outperform\w*|runner.up)\b", re.I)
ELAPSED = re.compile(r"\b\d+(?:\.\d+)?\s*(?:ms|[smhd]|seconds?|minutes?|hours?|days?|secs?|mins?|hrs?)\b", re.I)
DOLLARS = re.compile(r"(?:\$|USD\s*)\d+(?:\.\d+)?\b", re.I)


def _normal(text):
    return " ".join(unicodedata.normalize("NFKC", text).split()) if isinstance(text, str) else ""


def _plain(value, prompts, include=None):
    text = _normal(value)
    if not text or not text.isprintable() or PRIVATE.search(text):
        return ""
    # A newly launched eval may still have the first 80 characters of its prompt as its title.
    folded = text.casefold().rstrip(".…")
    if any(prompt in folded or prompt.startswith(folded) for prompt in prompts):
        return ""
    if not include and OUTCOME.search(text):
        return ""
    if not (include and include["time"]) and TIME.search(text):
        return ""
    if not (include and include["cost"]) and PRICE.search(text):
        return ""
    return text


def _names(items, prompts):
    names = {}
    for item in items:
        candidate, index = item["candidate"], item["index"]
        label = candidate.get("label") or item["child"].get("label")
        name = _normal(label).split(" · ")[0]
        model = _normal(candidate.get("model"))
        if name.casefold() == _normal(candidate.get("agent")).casefold() and model:
            name = model
        name = _plain(name, prompts) or _plain(model, prompts)
        names[index] = re.sub(r"\s+#\d+$", "", name) if name and len(name) <= 120 else "Candidate %d" % (index + 1)
    counts = Counter(names.values())
    for name, count in counts.items():
        if count > 1:
            repeats = sorted(index for index, value in names.items() if value == name)
            for trial, index in enumerate(repeats, 1):
                names[index] = "%s #%d" % (name, trial)
    return names


def _judgement(results, names, prompts, include, benchmark):
    verdict = results["verdict"]
    winner = verdict.get("winner") if verdict else None
    if winner is not None:
        title = ("The judge preferred %s" if benchmark else "Why %s won") % names[winner]
    elif verdict:
        title = "No clear winner"
    else:
        title = "Judge’s verdict"
    reason = results["reason"]
    if len(reason) > 600:
        reason = ""
    kept = []
    for sentence in re.split(r"(?<=[.!?])\s+", reason):
        text = _plain(sentence, prompts, include)
        if not text:
            continue
        # Suppress ambiguous figures when a metric is private. Still allow a
        # model version and the other metric with an explicit unit.
        if not (include["time"] and include["cost"]):
            rest = text
            for name in names.values():
                rest = rest.replace(name, "")
            if include["time"]:
                rest = ELAPSED.sub("", rest)
            if include["cost"]:
                rest = DOLLARS.sub("", rest)
            if any(c.isnumeric() for c in rest):
                continue
        kept.append(text)
    return {"title": title, "reason": " ".join(kept)}


def _breakdown(ordered, scores, benchmark):
    labels = {"asked": "Task", "correctness": "Correctness", "quality": "Code quality", "ui": "UI evidence"}
    rows = []
    for key in BENCH if benchmark else JUDGED:
        values = []
        for item in ordered:
            value = (item["jobs"].get(key, {}).get("score") if benchmark
                     else item["values"].get(key, {}).get("v"))
            if item["index"] not in scores:
                value = None
            if value is not None and (type(value) not in (int, float) or not 0 <= value <= (100 if benchmark else 5)):
                raise ValueError(INVALID)
            values.append(value)
        if benchmark and any(value is None and item["index"] in scores for value, item in zip(values, ordered)):
            continue
        if any(value is not None for value in values):
            rows.append({"label": labels.get(key, key.capitalize()), "scores": values})
    return rows


def _snapshot(run_id, meta, runs, run_meta, include):
    evals = meta["evals"]
    originals = [item for item in evals["candidates"] if not item.get("combined")]
    if (not RUN.fullmatch(run_id) or not 2 <= len(originals) <= 6
            or len(evals["candidates"]) > len(originals) + 1):
        raise ValueError(INVALID)
    indexes = {entry.get("index", at) for at, entry in enumerate(evals["candidates"])}
    if len(indexes) != len(evals["candidates"]) or any(type(index) is not int or index < 0 for index in indexes):
        raise ValueError(INVALID)
    children = evals.get("children", [])
    child_ids = [entry["childRunId"] for entry in children if entry.get("childRunId")]
    if len({entry["index"] for entry in children}) != len(children) or len(set(child_ids)) != len(child_ids):
        raise ValueError(INVALID)
    results = read_results(run_id, evals, runs)
    items = results["candidates"]
    benchmark = isinstance(meta.get("evalsBenchmark"), dict)
    left = {entry["index"] for entry in (evals.get("judgedEarly") or {}).get("leftOut", [])}
    failed = {item["index"] for item in items if item["child"].get("state") == "failed"}
    active = [item for item in items if item["index"] not in (left | failed)]
    if not results["published"] and not (benchmark and active and all(
            item["jobs"] and item["child"].get("settledAt") for item in active)):
        raise ValueError(INVALID)

    scores = bench_scores(active) if benchmark else {
        item["index"]: item["judged"] for item in active if item["judged"] is not None}
    of = 100 if benchmark else 5
    if any(not 0 <= score <= of for score in scores.values()):
        raise ValueError(INVALID)
    verdict = results["verdict"]
    if not benchmark and not verdict and not any(item["row"] for item in items):
        raise ValueError(INVALID)
    if verdict and verdict.get("winner") is not None:
        winner = verdict["winner"]
        if type(winner) is not int or winner not in indexes - left - failed:
            raise ValueError(INVALID)

    prompts = []
    for entry in (evals, *evals["candidates"]):
        prompt = re.sub(r"\[image #?\d+\]", "", _normal(entry.get("prompt")).casefold()).strip()
        if prompt:
            prompts.append(prompt)
            prompts.extend(part for part in re.split(r"(?<=[.!?])\s+", prompt) if len(part) >= 12)
    names = _names(items, prompts)
    title = re.sub(r"^Evals:\s*", "", _normal(meta.get("title")), flags=re.I)
    title = _plain(title, prompts) if len(title) <= 120 else ""
    images = _images(runs, run_id, run_meta, active, benchmark)
    available = {"images": len(images), "time": False, "cost": False,
                 "verdict": bool(verdict or results["reason"])}
    candidates = []
    # No tie-break on spend, judge preference or a later Ship pick: even the
    # ordering of the exported list must be independent of those fields.
    ordered = sorted(items, key=lambda row: (-scores.get(row["index"], -1), row["index"]))
    for item in ordered:
        index = item["index"]
        score = "%g / %d" % (scores[index], of) if index in scores else None
        row = {"name": names[index], "score": score}
        if index in left:
            row["status"] = "Left out of early judging"
        elif index in failed:
            row["status"] = "Did not start"
        else:
            if score is None:
                row["status"] = "Not scored"
            for field in ("time", "cost"):
                if field in item["values"]:
                    available[field] = True
                    if include[field]:
                        row[field] = item["values"][field]["text"]
            if include["images"] and index in images:
                row["image"] = images[index]
        candidates.append(row)

    content = {"title": title or ("Practice benchmark" if benchmark else "Model comparison"),
               "candidates": candidates}
    if not images or not include["images"]:
        if breakdown := _breakdown(ordered, scores, benchmark):
            content["breakdown"] = breakdown
    if not scores:
        content["summary"] = "No scores were recorded."
    elif len(scores) != len(items):
        content["summary"] = "%d of %d candidates received a score." % (len(scores), len(items))
    elif benchmark:
        content["summary"] = "Orc measured each candidate against the same answer key."
    else:
        content["summary"] = "%d candidates compared on a five-point scale." % len(items)
    if scores and list(scores.values()).count(max(scores.values())) > 1:
        content["summary"] += " The top score was a tie."
    if include["verdict"] and available["verdict"]:
        content["verdict"] = _judgement(results, names, prompts, include, benchmark)
    revision = hashlib.sha256(json.dumps(content, sort_keys=True).encode()).hexdigest()
    return {"revision": revision, "available": available, "content": content}


def snapshot(run_id, meta, runs_dir, run_meta, include):
    """Given the validated source and switches, return only reviewed builder inputs."""
    try:
        return _snapshot(run_id, meta, runs_dir, run_meta, include)
    except (OSError, ValueError, TypeError, AttributeError, KeyError, OverflowError, RecursionError):
        # A broken local file can carry private paths and arbitrary text.
        raise ValueError(INVALID) from None
