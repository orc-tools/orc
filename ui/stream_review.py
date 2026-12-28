"""Run-local review jobs, media allowlists and Chat frame pins for Assets."""

import contextlib
import json
import os
import re
import secrets
import stat
import subprocess
import tempfile
import threading
from urllib.parse import quote

import run_files
import run_streams
import staged_images
import windows_host
from run_streams import StreamError

VISUAL_FIELDS = ("beforeImage", "afterImage", "contactSheet", "diffCropImage")
AUDIO_FIELDS = ("timelineImage", "beforeAudio", "afterAudio")
CAPABILITIES = {"visual": "compare", "audio": "audioCritique"}
MAX_JOBS = 32
MAX_PINS = 500
MAX_NOTE = 2000
MAX_SECONDS = 365 * 24 * 60 * 60
_jobs = {}
_jobs_lock = threading.Lock()
_providers = threading.BoundedSemaphore(3)
_catalogs = threading.BoundedSemaphore(3)
_pin_lock = threading.Lock()


def _number(value):
    return type(value) in (int, float) and -1e308 <= value <= 1e308


def _timestamp(value):
    return _number(value) and 0 <= value <= MAX_SECONDS


def _text(value, limit):
    return (isinstance(value, str) and 0 < len(value) <= limit and value.strip() == value
            and not re.search(r"[\x00-\x1f\x7f\ud800-\udfff]", value))


def _target(run_id, run_dir, meta, target, repo_config, host):
    if not _text(target, run_streams.MAX_TARGET_LEN):
        raise StreamError(400, "Invalid stream target.")
    if not _catalogs.acquire(blocking=False):
        raise StreamError(429, "Stream catalog is busy. Try again shortly.")
    try:
        return run_streams.MANAGER.review_target(run_id, run_dir, meta, target, repo_config=repo_config, host=host)
    finally:
        _catalogs.release()


def _open_regular(root, relative):
    """Walk from a trusted directory descriptor. Never follow a replaced parent
    directory, open a device or block on a FIFO, including on subsequent reads."""
    parts = relative.split("/")
    if not parts or any(p in ("", ".", "..") or "\\" in p or "\0" in p for p in parts):
        raise ValueError("Invalid relative path")
    flags = os.O_RDONLY | os.O_NOFOLLOW
    parent = os.open(root, flags | os.O_DIRECTORY)
    try:
        for part in parts[:-1]:
            child = os.open(part, flags | os.O_DIRECTORY, dir_fd=parent)
            os.close(parent)
            parent = child
        before = os.stat(parts[-1], dir_fd=parent, follow_symlinks=False)
        if not stat.S_ISREG(before.st_mode) or before.st_nlink != 1:
            raise ValueError("Not a regular file")
        handle = os.fdopen(os.open(parts[-1], flags | os.O_NONBLOCK, dir_fd=parent), "rb")
    finally:
        os.close(parent)
    info = os.fstat(handle.fileno())
    if not os.path.samestat(before, info) or info.st_nlink != 1:
        handle.close()
        raise ValueError("File changed during open")
    return handle


def _media(handle, path, types):
    mime = types.get(os.path.splitext(path)[1].lower())
    head = handle.read(64)
    handle.seek(0)
    if types is run_files.IMAGE_TYPES:
        actual = staged_images.image_type(head)
    elif types is run_files.AUDIO_TYPES:
        actual = staged_images.audio_type(head, allow_generic_mp4=mime == "audio/mp4")
    else:
        actual = "video/ogg" if head.startswith(b"OggS") else staged_images.video_type(head)
    if not mime or mime != actual:
        raise ValueError("Unsupported media")
    return mime


def _artifact_path(directory, raw):
    if not _text(raw, 4096) or ".." in raw.replace("\\", "/").split("/"):
        raise ValueError("Invalid artifact path")
    path = windows_host.project_path(raw).replace("\\", "/")
    if not os.path.isabs(path):
        path = os.path.normpath(path)
        parent = os.path.dirname(directory) if path.startswith(os.path.basename(directory) + "/") else directory
        path = os.path.join(parent, path)
    path = os.path.normpath(path)
    if not path.startswith(directory + os.sep):
        raise ValueError("Expected a file in the inspection directory")
    return os.path.relpath(path, os.path.dirname(directory))


def _stamp(handle):
    info = os.fstat(handle.fileno())
    return info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns


def _measurements(section, raw):
    fields = {}
    if section == "visual":
        for key, lower, upper in (("ssim", -1, 1), ("changedPercent", 0, 100), ("seconds", 0, MAX_SECONDS)):
            if _number(raw.get(key)) and lower <= raw[key] <= upper:
                fields[key] = raw[key]
    else:
        for key in ("lufs", "truePeakDb"):
            if _number(raw.get(key)):
                fields[key] = raw[key]
        count = raw.get("clippingCount")
        if type(count) is int and 0 <= count <= 2**53 - 1:
            fields["clippingCount"] = count
        if isinstance(raw.get("flags"), list):
            fields["flags"] = [s for s in raw["flags"] if _text(s, 500)][:100]
        if isinstance(raw.get("silenceSpans"), list):
            fields["silenceSpans"] = [
                {"start": span["start"], "end": span["end"]} for span in raw["silenceSpans"]
                if isinstance(span, dict) and _timestamp(span.get("start")) and _timestamp(span.get("end"))
                and span["start"] <= span["end"]
            ][:1000]
    key = "metrics" if section == "visual" else "bandBalance"
    if isinstance(raw.get(key), dict):
        fields[key] = {k: v for k, v in raw[key].items() if _text(k, 100) and _number(v)}
    return fields


class _Job:
    def __init__(self, provider, target, kind):
        self.id = secrets.token_hex(12)
        self.run_dir = provider.run_dir
        self.run_id = provider.run_id
        self.target, self.kind = target, kind
        self.key = (provider.key, target, kind)
        self.payload = {"id": self.id, "target": target, "state": "pending"}
        self.directory = tempfile.TemporaryDirectory(prefix=".stream-review-", dir=self.run_dir,
                                                     ignore_cleanup_errors=True)
        self.files = {}

    @contextlib.contextmanager
    def media(self, field):
        if self.payload["state"] != "ready" or field not in self.files:
            raise StreamError(404, "Unknown inspection media.")
        path, stamp, types = self.files[field]
        with contextlib.ExitStack() as stack:
            try:
                handle = stack.enter_context(_open_regular(self.run_dir, path))
                if _stamp(handle) != stamp:
                    raise ValueError("Artifact changed")
                mime = _media(handle, path, types)
            except (OSError, ValueError):
                raise StreamError(404, "Inspection media is no longer available.") from None
            yield handle, mime

    def read(self):
        payload = self.payload
        if payload["state"] == "ready":
            for field in self.files:
                try:
                    with self.media(field):
                        pass
                except StreamError as exc:
                    return {"id": self.id, "target": self.target, "state": "error", "error": exc.message}
        return payload

    def _normalize(self, raw):
        if not isinstance(raw, dict):
            raise ValueError("Expected an inspection object")
        result = {}
        for section, names in (("visual", VISUAL_FIELDS), ("audio", AUDIO_FIELDS)):
            data = raw.get(section)
            if self.kind not in (section, "both") or not isinstance(data, dict):
                continue
            fields = _measurements(section, data)
            for field in names:
                if data.get(field) is None:
                    continue
                path = _artifact_path(self.directory.name, data[field])
                types = run_files.AUDIO_TYPES if field.endswith("Audio") else run_files.IMAGE_TYPES
                with _open_regular(self.run_dir, path) as handle:
                    _media(handle, path, types)
                    self.files[field] = path, _stamp(handle), types
                fields[field] = f"/api/runs/{quote(self.run_id)}/streams/inspect/{self.id}/{field}"
            if fields:
                result[section] = fields
        if not result:
            raise ValueError("Inspection returned no usable data")
        return result

    def run(self, provider):
        result = dict(self.payload, state="error", error="The provider returned invalid inspection data or media.")
        try:
            raw = provider.inspect(self.target, self.directory.name, self.kind)
            result = dict(self.payload, state="ready", **self._normalize(raw))
        except StreamError as exc:
            result["error"] = exc.message
        except (ValueError, OSError, RecursionError, subprocess.SubprocessError):
            pass
        finally:
            with _jobs_lock:
                self.payload = result
                _providers.release()


def job(run_id, run_dir, job_id):
    with _jobs_lock:
        item = _jobs.get(job_id)
        if not item or item.run_id != run_id or item.run_dir != run_dir:
            raise StreamError(404, "Unknown inspection.")
        return item


def inspect(run_id, run_dir, meta, data, repo_config, host):
    target, kind = data.get("target"), data.get("kind")
    if kind not in ("visual", "audio", "both") or not isinstance(data.get("refresh", False), bool):
        raise StreamError(400, "Invalid inspection request.")
    provider, _, caps = _target(run_id, run_dir, meta, target, repo_config, host)
    if any(not caps.get(cap) for section, cap in CAPABILITIES.items() if kind in ("both", section)):
        raise StreamError(409, "The provider does not offer this inspection.")
    with _jobs_lock:
        for item in reversed(_jobs.values()):
            if item.key == (provider.key, target, kind):
                if item.payload["state"] == "pending" or not data.get("refresh"):
                    return item.read()
                break
        if not _providers.acquire(blocking=False):
            raise StreamError(429, "Stream reviews are busy. Try again shortly.")
        try:
            if len(_jobs) >= MAX_JOBS:
                old = next(j for j in _jobs.values() if j.payload["state"] != "pending")
                del _jobs[old.id]
                old.directory.cleanup()
            item = _Job(provider, target, kind)
            threading.Thread(target=item.run, args=(provider,), daemon=True).start()
            _jobs[item.id] = item
            return item.payload
        except Exception:
            _providers.release()
            raise


def pins(run_dir):
    try:
        with _open_regular(run_dir, ".stream-pins.json") as handle:
            if os.fstat(handle.fileno()).st_size > 32 * 1024 * 1024:
                raise ValueError("Oversize pin history")
            rows = json.load(handle)
            if not isinstance(rows, list):
                raise ValueError("Invalid pin history")
            return rows[-MAX_PINS:]
    except FileNotFoundError:
        return []
    except (ValueError, OSError, RecursionError):
        raise StreamError(500, "Cannot read the run's frame pins.") from None


def _recording(run_dir, meta, target, source):
    if (not _text(target, 1024) or any(p.startswith(".") for p in target.split("/"))
            or source not in ("video", "image") or re.match(r"^[A-Za-z]:", target)):
        raise StreamError(400, "Invalid recording.")
    # Only the display name comes from this path. Chat always gets a separate
    # staged PNG, including for videos shown from the run's worktree.
    for root in (run_dir, run_streams.stream_checkout_dir(meta)):
        if not root:
            continue
        try:
            with _open_regular(root, target) as handle:
                _media(handle, target, run_files.VIDEO_TYPES if source == "video" else run_files.IMAGE_TYPES)
                return {"title": os.path.basename(target)}
        except FileNotFoundError:
            continue
        except (OSError, ValueError):
            break
    raise StreamError(400, "Invalid recording in this run.")


def _stage_frame(provider, target, seconds, staged_dir):
    if not _providers.acquire(blocking=False):
        raise StreamError(429, "Stream reviews are busy. Try again shortly.")
    try:
        with tempfile.TemporaryDirectory(prefix=".stream-review-", dir=provider.run_dir) as folder:
            provider.frame(target, seconds, os.path.join(folder, "frame.png"))
            with _open_regular(provider.run_dir, os.path.basename(folder) + "/frame.png") as handle:
                body = handle.read(staged_images.MAX_BYTES + 1)
                if len(body) > staged_images.MAX_BYTES or staged_images.image_type(body) != "image/png":
                    raise StreamError(502, "The provider did not return a valid PNG frame.")
            with tempfile.NamedTemporaryFile(dir=staged_dir, prefix="frame-", suffix=".png", delete=False) as dst:
                dst.write(body)
                return dst.name
    except (OSError, ValueError, subprocess.SubprocessError):
        raise StreamError(502, "Could not capture the requested frame.") from None
    finally:
        _providers.release()


def _image(reference, staged_dir, staged_image_paths):
    if (not _text(reference, 4096) or os.path.dirname(reference) != staged_dir
            or not reference.lower().endswith(".png") or re.search(r"[\[\]]", reference)):
        raise StreamError(400, "Attach a staged PNG frame.")
    try:
        with _open_regular(staged_dir, os.path.basename(reference)) as handle:
            _media(handle, reference, run_files.IMAGE_TYPES)
        paths, error = staged_image_paths([reference], 1)
        if error or paths != [reference]:
            raise ValueError("Invalid staged attachment")
    except (OSError, ValueError):
        raise StreamError(400, "Attach a staged PNG frame.") from None
    return staged_images.attachment_line(paths[0])


def send_pin(run_id, run_dir, meta, data, repo_config, host, *, staged_attachment_path,
             staged_image_paths, send, atomic_json):
    target, source, seconds = data.get("target"), data.get("source"), data.get("seconds")
    note = data.get("note")
    if (not isinstance(note, str) or not note.strip() or len(note) > MAX_NOTE
            or re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ud800-\udfff]", note)):
        raise StreamError(400, f"Write a review note of up to {MAX_NOTE} characters.")
    if source not in ("video", "image", *VISUAL_FIELDS):
        raise StreamError(400, "Invalid frame source.")
    if (source == "video" or seconds is not None) and not _timestamp(seconds):
        raise StreamError(400, "Invalid frame time.")
    fallback = "reference" not in data
    if fallback and (source != "video" or "assetPath" in data):
        raise StreamError(400, "Attach a PNG frame.")
    if "assetPath" in data:
        if target != data["assetPath"]:
            raise StreamError(400, "The recording must match the target.")
        info = _recording(run_dir, meta, target, source)
    else:
        provider, info, caps = _target(run_id, run_dir, meta, target, repo_config, host)
        if fallback and not caps.get("framePin"):
            raise StreamError(409, "This provider requires a captured PNG frame.")
    marker = dict(id=secrets.token_hex(12), target=target, title=info["title"],
                  seconds=seconds, source=source, note=note.strip())
    if "launchId" in info:
        marker["launchId"] = info["launchId"]
    if (not _text(marker["title"], 1024) or not _text(marker.get("launchId", "-"), 512)
            or any(re.search(staged_images.LINE_START, s, re.I) for s in marker.values() if isinstance(s, str))):
        raise StreamError(400, "Invalid frame context or attachment reference in note.")
    pins(run_dir)  # Fail before sending if the marker file is unsafe or unreadable.
    staged_dir = staged_attachment_path(create=fallback)
    reference = _stage_frame(provider, target, seconds, staged_dir) if fallback else data["reference"]
    attachment = _image(reference, staged_dir, staged_image_paths)
    prompt = "Asset frame review\n" + json.dumps(marker, ensure_ascii=False) + "\n" + attachment
    result = send(prompt)
    if result.get("sent") is not True and result.get("queued") is not True:
        raise StreamError(409, "Chat did not accept the frame.")
    try:
        with _pin_lock:
            rows = pins(run_dir)
            rows.append(marker)
            if not atomic_json(os.path.join(run_dir, ".stream-pins.json"), rows[-MAX_PINS:]):
                raise OSError
    except (OSError, StreamError):
        # The message is already in Chat. Retrying would send it twice.
        result["warning"] = "Chat accepted the message, but the marker could not be saved."
    return result
