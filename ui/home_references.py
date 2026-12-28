"""Resolve the home composer's selected merge outputs on their own computer."""
import json
import os
from pathlib import Path
import subprocess
import tempfile

from run_relationships import valid_run_id
import staged_images

UNAVAILABLE = "A reference is no longer available for this project. Remove it or choose another."
MAX_REFERENCES = 8


def _regular(root, relative):
    path = root / relative
    if (not relative or any(part in ("", ".", "..") or part.startswith(".") for part in relative.split("/"))
            or "\\" in relative or "\0" in relative or path.resolve() != path or not path.is_file()):
        raise ValueError(UNAVAILABLE)
    return path


def _shots(folder):
    manifest = _regular(folder, "shots/manifest.json")
    if manifest.stat().st_size > 1024 * 1024:
        return
    data = json.loads(manifest.read_text())
    shots = data.get("shots") if isinstance(data, dict) else data
    # Match shotRelPath in assets-state.js. Only the already validated path
    # from the request is ever opened, never a path from the manifest.
    for shot in shots if isinstance(shots, list) else ():
        raw = shot.get("after") if isinstance(shot, dict) else None
        if isinstance(raw, str):
            relative = raw.strip().replace("\\", "/").removeprefix("./").lstrip("/")
            after = relative if relative.startswith("shots/") else "shots/" + relative
            if after.startswith("shots/after/"):
                labels = (shot.get(key) for key in ("flow", "label", "view"))
                yield after, next((text for text in labels if isinstance(text, str) and text.strip()), "")


def _after(folder, path):
    return any(after == path for after, _ in _shots(folder))


def _excluded(meta):
    return meta.get("remote") or meta.get("orchestrationWorker") or meta.get("route") == "orchestration-worker"


def _belongs(meta, project, canonical):
    path = meta.get("projectContext") or meta.get("mainRepoPath") or meta.get("repoPath")
    return (isinstance(path, str) and bool(path) and not meta.get("noProject") and not _excluded(meta)
            and meta.get("status") in ("merged", "merged-to-parent") and canonical(path) == project)


def history(root, rows, project, canonical, timestamp, started, starred=()):
    """Send only the selected checkout's merge previews."""
    root = Path(root).resolve()
    merges = []
    for row in rows:
        meta, name = row["meta"], row["id"]
        if not valid_run_id(name) or not _belongs(meta, project, canonical):
            continue
        when = timestamp(meta.get("launchedAt")) or started(name) or row.get("mtime", 0)
        entry = {"id": name, "mtime": when, "meta": {key: meta.get(key) for key in (
            "title", "sourceRef", "status", "launchedAt", "mergedAt")}}
        files = [f for f in row.get("files", []) if f["path"].startswith("shots/after/")
                 or f["path"] == "shots/manifest.json" or (f["path"].startswith("media/")
                 and f["path"].count("/") == 1 and f["path"].lower().endswith(
                     (".mp4", ".webm", ".mov", ".m4v", ".ogv", ".poster.jpg", ".poster.png", ".poster.webp")))]
        if any(f["path"] == "shots/manifest.json" or f["path"].lower().endswith(
                (".mp4", ".webm", ".mov", ".m4v", ".ogv")) for f in files):
            merges.append((timestamp(meta.get("mergedAt")) or row.get("mtime", 0), entry, files))
    result = []
    for index, (merged, entry, files) in enumerate(sorted(merges, key=lambda item: -item[0])):
        name = entry["id"]
        if index >= 16 and name not in starred:
            continue
        shots = []
        if any(f["path"] == "shots/manifest.json" for f in files):
            try:
                shots = [{"afterPath": after, "flow": label} for after, label in _shots(root / name)]
            except (ValueError, OSError, RecursionError):
                pass
        shown = {shot["afterPath"] for shot in shots}
        previews = [file for file in files if not file["path"].startswith("shots/after/") or file["path"] in shown]
        result.append(dict(entry, files=previews, shots=shots, merged=merged))
    return result


def _frame(source):
    from qa_director.video import find_ffmpeg

    encoder = find_ffmpeg()
    if not encoder:
        raise ValueError("Orc needs ffmpeg to attach a clip frame. Remove the clip or choose an image.")
    try:
        return subprocess.run([
            encoder, "-nostdin", "-v", "error", "-protocol_whitelist", "file",
            "-format_whitelist", "mov,matroska,ogg", "-threads", "2", "-i", str(source),
            "-map", "0:v:0", "-frames:v", "1", "-vf", "thumbnail=12,scale='min(1600,iw)':-2",
            "-map_metadata", "-1", "-c:v", "mjpeg", "-q:v", "3", "-f", "image2pipe", "-",
        ], check=True, timeout=12, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL).stdout
    except (subprocess.SubprocessError, OSError):
        raise ValueError(UNAVAILABLE) from None


def _local_path(path):
    return os.path.realpath(os.path.expanduser(path))


def _read(root, project, machine, run, path, version, canonical):
    folder = root / run
    try:
        meta = json.loads(_regular(folder, "meta.json").read_text())
        if not isinstance(meta, dict):
            raise ValueError
        if (not _belongs(meta, project, canonical) or meta.get("runId", run) != run
                or meta.get("machineId") not in (None, machine)):
            raise ValueError
        source = _regular(folder, path)
        if path.startswith("shots/after/"):
            if not _after(folder, path):
                raise ValueError
        elif not path.startswith("media/") or len(path.split("/")) != 2:
            raise ValueError
        with source.open("rb") as handle:
            info = os.fstat(handle.fileno())
            if version != [info.st_mtime_ns // 1_000_000, info.st_size]:
                raise ValueError
            if source.suffix.lower() in (".mp4", ".webm", ".mov", ".m4v", ".ogv"):
                header = handle.read(64)
                if not staged_images.video_type(header) and not header.startswith(b"OggS"):
                    raise ValueError
            elif path.startswith("shots/after/") and source.suffix.lower() in staged_images.IMAGE_EXTENSIONS:
                return handle.read(staged_images.MAX_BYTES + 1)
            else:
                raise ValueError
    except (OSError, ValueError, RuntimeError):
        raise ValueError(UNAVAILABLE) from None
    frame = _frame(source)
    if source.stat().st_mtime_ns != info.st_mtime_ns:
        raise ValueError(UNAVAILABLE)
    return frame


def image(root, project, machine, run, path, version, canonical=_local_path):
    if not valid_run_id(run) or not isinstance(path, str) or not path.startswith(("shots/after/", "media/")):
        raise ValueError(UNAVAILABLE)
    body = _read(Path(root).resolve(), project, machine, run, path, version, canonical)
    kind = staged_images.image_type(body)
    if not kind or len(body) > staged_images.MAX_BYTES:
        raise ValueError(UNAVAILABLE)
    return body, kind


def stage(root, project, machine, references, destination, cleanup):
    """Stage copies only at launch. A star or an open preview never gets here."""
    if not isinstance(references, list) or not 1 <= len(references) <= MAX_REFERENCES:
        raise ValueError("Choose one to eight references.")
    seen = set()
    paths = []
    try:
        for item in references:
            if not isinstance(item, dict):
                raise ValueError(UNAVAILABLE)
            run, path = item.get("runId"), item.get("path")
            body, kind = image(root, project, machine, run, path, item.get("version"))
            if (run, path) in seen:
                raise ValueError(UNAVAILABLE)
            seen.add((run, path))
            with tempfile.NamedTemporaryFile(dir=destination, prefix="reference-", delete=False,
                                             suffix="." + staged_images.TYPES[kind]) as file:
                cleanup.callback(Path(file.name).unlink, missing_ok=True)
                paths.append(file.name)
                file.write(body)
    except OSError:
        raise ValueError("Could not save the references. Try again.") from None
    return "\n\nUse these images as visual context only.\n" + "\n".join(
        f"[Image attachment: {path}]" for path in paths)
