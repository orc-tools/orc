"""Whether a run's open PR shows its pr-body.md and screenshots as they are now.

The PR's body on GitHub never matches pr-body.md byte for byte: attaching a
screenshot rewrites its path to an asset URL. So Orc keeps the digest of what
it last put on the PR, in the run's ``.pr-body-published.json``, and compares
the run's files with that. The digest covers the body text and the bytes of
every local screenshot it references, so retaking a screenshot under the same
name counts as a change.

The baseline is written when Orc opens the PR or updates its body, and the
first time Orc sees an open PR with none, so a PR opened before this existed
counts as up to date until its body changes again.

When the run's files no longer match the baseline, the PR may already show
them: someone edited it on GitHub, or an agent ran ``gh pr edit``. So Orc
reads the live body when the digest changes, and a few times soon after,
off the run-list scan, and compares
it with pr-body.md with screenshot links set aside. When they match and the
screenshots are the ones Orc last attached, the new digest becomes the
baseline and the banner goes.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import NamedTuple

import pr_body_edits
import shots_freshness
import stat_cache
from keychain_secrets import _locked, _write_json
from linked_pr import GITHUB_PULL_URL_RE, cli_delivery_supported, linked_pr_url
from pr_body_images import MARKDOWN_IMAGE, local_paths

BODY_FILE = "pr-body.md"
# Dot-files stay out of the run's file list and its last-activity time.
PUBLISHED_FILE = ".pr-body-published.json"
LOCK_FILE = ".pr-body-published.lock"
# Include inode and change time so an equally sized retake with a preserved
# modification time cannot reuse the digest the user reviewed.
_FILE_DIGESTS: dict[tuple, str] = {}
_DIGEST_CACHE: dict[str, tuple[tuple, list[tuple[Path, tuple | None]], "Snapshot"]] = {}
_PUBLISHED_CACHE: dict[str, tuple[str, dict]] = {}
_CACHE_LOCK = threading.Lock()
# The digest of a body that shows no local screenshot.
NO_IMAGES = hashlib.sha256(b"").hexdigest()
# Each run's live checks of one (baseline, digest) pair: how many ran and when
# the next may. The PR is often edited just after pr-body.md (an agent's
# `gh pr edit`, or you on github.com), so a miss is read again after each of
# these waits, then left until the digest changes.
LIVE_RETRY_SECONDS = (30, 120, 600)
_LIVE_CHECKED: dict[str, tuple[tuple[str, str], int, float]] = {}
_LIVE_RUNNING: set[str] = set()
_LIVE_SLOTS = threading.BoundedSemaphore(2)
LIVE_TIMEOUT = 15
# Called after a live check moves a baseline, so the run list is rebuilt.
on_recorded = None
# Anything GitHub may put where a local screenshot was: an <img> tag, or an
# uploaded asset's URL alone on its line (how a video shows).
_HTML_IMAGE = re.compile(r"<img\b[^>]*>", re.IGNORECASE)
_BARE_ASSET = re.compile(r"(?m)^[ \t]*https://github\.com/user-attachments/assets/\S+[ \t]*$")
_IMAGE_TOKEN = "\0image\0"


def _file_digest(path: Path, stamp) -> str:
    if stamp is None:
        return "missing"
    key = (str(path), stamp)
    with _CACHE_LOCK:
        cached = _FILE_DIGESTS.get(key)
    if cached is None:
        hasher = hashlib.sha256()
        try:
            with path.open("rb") as handle:
                for chunk in iter(lambda: handle.read(1 << 20), b""):
                    hasher.update(chunk)
        except OSError:
            return "missing"
        cached = hasher.hexdigest()
        with _CACHE_LOCK:
            _FILE_DIGESTS[key] = cached
    return cached


class Snapshot(NamedTuple):
    """pr-body.md's digest, the digest of its screenshots alone, and its text."""
    digest: str
    images: str
    text: str


def snapshot(run_dir) -> Snapshot | None:
    """The run's pr-body.md as a Snapshot, or None. `digest` covers the text
    and the screenshots it shows; `images` covers the screenshots alone."""
    folder = str(run_dir)
    body = Path(folder) / BODY_FILE
    try:
        if body.is_symlink():
            return None
        body_key = stat_cache.file_key(body)
        if not body.is_file():
            return None
    except OSError:
        return None
    with _CACHE_LOCK:
        cached = _DIGEST_CACHE.get(folder)
    if cached is not None and cached[0] == body_key:
        if all(stat_cache.optional_file_key(image) == stamp for image, stamp in cached[1]):
            return cached[2]
    try:
        raw = body.read_bytes()
    except OSError:
        return None
    text = raw.decode("utf-8", "replace")
    hasher = hashlib.sha256(b"pr-body.md\0" + raw)
    images = hashlib.sha256()
    # Name each screenshot from the run's folder, so the digest is the same
    # however the runs folder is spelled (a symlink, or orc-pr's resolved path).
    root = Path(folder).resolve()
    image_stamps = []
    for image in sorted(local_paths(text, body), key=str):
        resolved = image.resolve()
        name = resolved.relative_to(root) if resolved.is_relative_to(root) else resolved
        stamp = stat_cache.optional_file_key(image)
        image_stamps.append((image, stamp))
        part = b"\0%s\0%s" % (str(name).encode(), _file_digest(image, stamp).encode())
        hasher.update(part)
        images.update(part)
    found = Snapshot(hasher.hexdigest(), images.hexdigest(), text)
    with _CACHE_LOCK:
        if len(_DIGEST_CACHE) >= 4096:
            _DIGEST_CACHE.clear()
        _DIGEST_CACHE[folder] = (body_key, image_stamps, found)
    return found


def digest(run_dir) -> str | None:
    """The digest of pr-body.md and the screenshots it shows, or None."""
    found = snapshot(run_dir)
    return found.digest if found else None


def _published_record(run_dir) -> dict:
    """Cached read-only publication receipt. Older receipts have no hosted hash."""
    folder = str(run_dir)
    try:
        text = stat_cache.RUN_FILES.read(os.path.join(folder, PUBLISHED_FILE))
    except OSError:
        return {}
    with _CACHE_LOCK:
        cached = _PUBLISHED_CACHE.get(folder)
    if cached is not None and cached[0] is text:
        return cached[1]
    try:
        data = json.loads(text)
    except ValueError:
        data = None
    data = data if isinstance(data, dict) else {}
    result = {k: v for k, v in data.items() if isinstance(v, str)}
    if not data.get("updated"):
        result.pop("at", None)
    with _CACHE_LOCK:
        if len(_PUBLISHED_CACHE) >= 4096:
            _PUBLISHED_CACHE.clear()
        _PUBLISHED_CACHE[folder] = (text, result)
    return result


def published(run_dir) -> str | None:
    return _published_record(run_dir).get("digest")


def _hash(text):
    return hashlib.sha256(text.replace("\r\n", "\n").encode()).hexdigest()


def record(run_dir, value: str, *, images: str | None = None,
           hosted: str | None = None, original: str | None = None,
           only_if_missing: bool = False, replacing: str | None = None) -> bool:
    """Save `value` as what the PR shows, with `images` as the digest of the
    screenshots it was published with when known. Returns whether it was
    written. `replacing` writes only over that baseline.

    The first-look baseline (`only_if_missing`) and a live match
    (`replacing`) are Orc's own bookkeeping, so the run's folder keeps its
    modified time and the run keeps its place in the sidebar."""
    folder = str(run_dir)
    kept = os.stat(folder) if only_if_missing or replacing else None
    try:
        with _locked(folder, LOCK_FILE):
            saved = published(run_dir)
            if only_if_missing and saved is not None:
                return False
            if replacing is not None and saved != replacing:
                return False
            data = {"digest": value}
            if images is not None:
                data["images"] = images
            if hosted is not None:
                data["hosted"] = _hash(hosted)
            elif original is not None:
                data["original"] = _hash(comparable(original))
            if not only_if_missing:
                data["updated"] = True
            data["at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
            _write_json(os.path.join(folder, PUBLISHED_FILE), data)
            return True
    finally:
        if kept is not None:
            os.utime(folder, ns=(kept.st_atime_ns, kept.st_mtime_ns))


def record_current(run_dir, value: str, *, hosted: str | None = None) -> bool:
    """Save `value` as what the PR shows, with the current screenshots when
    `value` is the run's current digest."""
    found = snapshot(run_dir)
    if found and found.digest == value:
        return record(run_dir, value, images=found.images, original=found.text, hosted=hosted)
    return record(run_dir, value, hosted=hosted)


def preserve_baseline(run_dir, found, detail=None):
    """Before replacing the draft, retain the previous text fingerprint, even
    for a PR opened before Orc stored its GitHub body. Never adopt a divergent
    GitHub edit or replace an already pending baseline."""
    saved = _published_record(run_dir)
    if saved.get("digest") not in (None, found.digest) or saved.get("hosted"):
        return
    live = detail.get("body") if detail else None
    if live is not None and comparable(live) != comparable(found.text):
        live = None
    if not saved.get("digest"):
        record(run_dir, found.digest, images=found.images, original=found.text,
               hosted=live, only_if_missing=True)
    elif live is not None or not saved.get("original"):
        with _locked(str(run_dir), LOCK_FILE):
            if _published_record(run_dir) != saved:
                return
            data = json.loads((Path(run_dir) / PUBLISHED_FILE).read_bytes())
            if live is not None:
                data["hosted"] = _hash(live)
            else:
                data["original"] = _hash(comparable(found.text))
            _write_json(os.path.join(run_dir, PUBLISHED_FILE), data)


def remote_matches(run_dir, live):
    """Only a known publication can be replaced. Exact hosted hashes cover
    attachment URL changes too. A legacy local baseline knows only the text."""
    saved = _published_record(run_dir)
    if saved.get("hosted"):
        return _hash(live) == saved["hosted"]
    if not saved.get("digest"):
        return live == ""
    return _hash(comparable(live)) == saved.get("original")


def record_partial(run_dir, previous, shown):
    """gh wrote the text but left a local path on GitHub. A retry may
    replace that exact result, without counting the upload as successful."""
    with _locked(str(run_dir), LOCK_FILE):
        if not remote_matches(run_dir, previous):
            return
        path = Path(run_dir) / PUBLISHED_FILE
        data = json.loads(path.read_bytes()) if path.exists() else {"digest": "screenshots-left-out"}
        data["hosted"] = _hash(shown)
        _write_json(path, data)


def comparable(text: str) -> str:
    """A PR body with its screenshot links set aside: GitHub swaps a local
    path for an asset URL, or an <img> tag when edited there. Line endings
    and trailing blank lines are set aside too, since github.com saves CRLF."""
    text = text.replace("\r\n", "\n")
    text = MARKDOWN_IMAGE.sub(_IMAGE_TOKEN, text)
    text = _HTML_IMAGE.sub(_IMAGE_TOKEN, text)
    text = _BARE_ASSET.sub(_IMAGE_TOKEN, text)
    return text.rstrip()


def fetch_live_body(url: str) -> str | None:
    """The PR's body on GitHub, or None when gh cannot read it."""
    import settings_backup
    env = dict(os.environ, GH_PROMPT_DISABLED="1", GIT_TERMINAL_PROMPT="0")
    try:
        result = subprocess.run(
            [settings_backup.gh_path() or "gh", "pr", "view", url, "--json", "body"],
            env=env, capture_output=True, text=True, timeout=LIVE_TIMEOUT, check=False)
        if result.returncode != 0:
            return None
        body = json.loads(result.stdout).get("body")
    except (OSError, subprocess.SubprocessError, ValueError, AttributeError):
        return None
    return body if isinstance(body, str) else None


def check_live(run_dir, url: str, saved: str) -> bool:
    """Read the PR's live body and, when it already shows pr-body.md and the
    screenshots Orc last attached, record the current digest over `saved`.
    Returns whether it did."""
    found = snapshot(run_dir)
    if found is None or found.digest == saved:
        return False
    # GitHub's copy of a screenshot cannot be compared, so the screenshots
    # must be the ones last published; an old baseline that never noted them
    # only vouches for a body that shows none.
    saved_images = _published_record(run_dir).get("images")
    if found.images != (saved_images or NO_IMAGES):
        return False
    with _LIVE_SLOTS:
        live = fetch_live_body(url)
    if live is None or comparable(live) != comparable(found.text):
        return False
    body = Path(run_dir) / BODY_FILE
    # Ignoring whole image tags would silently discard a user's changes to
    # captions or external image URLs. Leave those to the explicit update.
    if pr_body_edits.user_authored(body, run_dir) and _hash(live) != _hash(found.text):
        return False
    if local_paths(live, body) or snapshot(run_dir) != found:
        return False
    return record(run_dir, found.digest, images=found.images, hosted=live, replacing=saved)


def _check_live_in_background(folder, url, saved):
    try:
        if check_live(folder, url, saved) and on_recorded is not None:
            on_recorded()
    except (OSError, ValueError):
        pass
    finally:
        with _CACHE_LOCK:
            _LIVE_RUNNING.discard(folder)


def _schedule_live_check(folder: str, meta, saved: str, current: str, now=None) -> None:
    key = (saved, current)
    now = time.monotonic() if now is None else now
    with _CACHE_LOCK:
        if folder in _LIVE_RUNNING:
            return
        last = _LIVE_CHECKED.get(folder)
        attempts = last[1] if last and last[0] == key else 0
        if attempts and (attempts > len(LIVE_RETRY_SECONDS) or now < last[2]):
            return
        if len(_LIVE_CHECKED) >= 4096:
            _LIVE_CHECKED.clear()
        wait = LIVE_RETRY_SECONDS[attempts] if attempts < len(LIVE_RETRY_SECONDS) else 0
        _LIVE_CHECKED[folder] = (key, attempts + 1, now + wait)
        _LIVE_RUNNING.add(folder)
    try:
        start_live_check(folder, linked_pr_url(meta), saved)
    except RuntimeError:
        with _CACHE_LOCK:
            _LIVE_RUNNING.discard(folder)


def start_live_check(folder: str, url: str, saved: str) -> None:
    threading.Thread(target=_check_live_in_background, args=(folder, url, saved),
                     name="pr-body-live", daemon=True).start()


def offers_update(meta) -> bool:
    """A finished single-repository run with one open PR Orc can update."""
    url = linked_pr_url(meta)
    feedback = meta.get("prFeedback")
    return (meta.get("status") == "complete" and meta.get("phase") == "done"
            and meta.get("prState") in (None, "open") and meta.get("source") != "pr"
            and meta.get("route") != "qa" and not meta.get("outcome") and not meta.get("noDiffCompletion")
            and not meta.get("remote") and cli_delivery_supported(meta)
            and not (isinstance(feedback, dict) and feedback.get("state") == "awaiting-push")
            and bool(GITHUB_PULL_URL_RE.fullmatch(url or ""))
            and meta.get("prUrl", url) == url)


def confirmed_open(meta, detail):
    """A recorded open PR or the panel's confirmation for an older run.
    A known closed PR or a different head always wins."""
    if detail is None:
        return meta.get("prState") == "open"
    return (detail.get("state") in ("open", "draft") and not detail.get("isCrossRepository")
            and detail.get("headBranch") == meta.get("branch") and bool(meta.get("branch")))


def state(run_dir, meta):
    """The linked editor's availability and the digest the update must name.
    A run scan only consults local files and the panel's existing cache."""
    if not offers_update(meta):
        return None
    found = snapshot(run_dir)
    if found is None:
        return None
    import run_pull_request
    detail = run_pull_request.recent_detail(linked_pr_url(meta))
    editable = confirmed_open(meta, detail)
    if detail and not editable:
        return None
    result = {"editable": True} if editable else {}
    saved = _published_record(run_dir)
    if not saved.get("digest"):
        try:
            preserve_baseline(run_dir, found, detail)
        except OSError:
            pass
        saved = _published_record(run_dir)
    if saved.get("digest") in (None, found.digest):
        if saved.get("at"):
            result["at"] = saved["at"]
        return dict(result, pending=False) if result else None
    if pr_body_edits.user_authored(Path(run_dir) / BODY_FILE, run_dir):
        result["userAuthored"] = True
    if detail and not remote_matches(run_dir, detail["body"]):
        result["conflict"] = True
    _schedule_live_check(str(run_dir), meta, saved["digest"], found.digest)
    return dict(result, pending=True, digest=found.digest)


def attach(runs, runs_dir):
    """Mark each run row whose open PR lacks its current body as `prBody`,
    and one whose screenshots predate UI commits on its branch as
    `shotsStale`."""
    for run in runs:
        meta = run.get("meta")
        if not isinstance(meta, dict):
            continue
        if "prBody" in meta:
            meta.pop("prBody", None)
        if "shotsStale" in meta:
            meta.pop("shotsStale", None)
        if (meta.get("remote") or meta.get("prState") == "closed"
                or meta.get("delivery") is not None
                or not (meta.get("prUrl") or meta.get("prUrls") or meta.get("source") == "pr")):
            continue
        folder = os.path.join(runs_dir, run.get("id") or "")
        for field, read in (("prBody", state), ("shotsStale", shots_freshness.state)):
            try:
                found = read(folder, meta)
            except (OSError, ValueError, KeyError, TypeError):
                found = None
            if found:
                meta[field] = found
