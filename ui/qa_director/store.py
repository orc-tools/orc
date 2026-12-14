"""Settings, watermarks, per-run QA Director manifests, and safe path helpers."""
from __future__ import annotations

import json
import os
from pathlib import Path
import re
import tempfile
import threading
import time

RUN_ID_RE = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,200}")
ALLOWED_MEDIA_EXTS = {".mp4", ".webm", ".gif", ".jpg", ".jpeg", ".png", ".spec.js"}

DEFAULT_SETTINGS = {
    "autoRunReviews": False,
    "autoRunShip": False,
    "viewport": "desktop",
    "includeBreakIt": False,
    "breakItBudgetSeconds": 45,
    "fps": 18,
    "showOverlay": True,
    "attachFormat": "gif",
}

VIEWPORTS = {
    "desktop": {"width": 1280, "height": 800, "label": "Desktop (1280×800)"},
    "phone": {"width": 390, "height": 844, "label": "Phone (390×844)"},
}

_LOCK = threading.RLock()


def now_iso() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


def read_json(path: Path, default=None):
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data
    except (OSError, ValueError):
        return default


def write_json_atomic(path: Path, payload) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=".tmp-", suffix=".json", dir=str(path.parent))
    tmp = Path(tmp_name)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump(payload, handle, indent=2)
            handle.write("\n")
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def plugin_dir(config_dir: Path) -> Path:
    return Path(config_dir) / "qa-director"


def normalize_settings(raw: dict | None) -> dict:
    merged = dict(DEFAULT_SETTINGS)
    if not isinstance(raw, dict):
        return merged
    merged["autoRunReviews"] = bool(raw.get("autoRunReviews", merged["autoRunReviews"]))
    merged["autoRunShip"] = bool(raw.get("autoRunShip", merged["autoRunShip"]))
    vp = raw.get("viewport")
    merged["viewport"] = vp if vp in VIEWPORTS else merged["viewport"]
    merged["includeBreakIt"] = bool(raw.get("includeBreakIt", merged["includeBreakIt"]))
    try:
        budget = int(raw.get("breakItBudgetSeconds", merged["breakItBudgetSeconds"]))
    except (TypeError, ValueError):
        budget = merged["breakItBudgetSeconds"]
    merged["breakItBudgetSeconds"] = max(15, min(180, budget))
    try:
        fps = int(raw.get("fps", merged["fps"]))
    except (TypeError, ValueError):
        fps = merged["fps"]
    merged["fps"] = fps if fps in (12, 18, 24) else 18
    merged["showOverlay"] = bool(raw.get("showOverlay", merged["showOverlay"]))
    fmt = raw.get("attachFormat")
    merged["attachFormat"] = fmt if fmt in ("gif", "mp4") else merged["attachFormat"]
    return merged


def read_settings(config_dir: Path) -> dict:
    with _LOCK:
        return normalize_settings(read_json(plugin_dir(config_dir) / "settings.json"))


def save_settings(config_dir: Path, patch: dict) -> dict:
    with _LOCK:
        current = read_settings(config_dir)
        if isinstance(patch, dict):
            current.update({k: v for k, v in patch.items() if k in DEFAULT_SETTINGS})
        normalized = normalize_settings(current)
        write_json_atomic(plugin_dir(config_dir) / "settings.json", normalized)
        return normalized


def read_state(config_dir: Path) -> dict:
    with _LOCK:
        data = read_json(plugin_dir(config_dir) / "state.json")
        if not isinstance(data, dict) or not isinstance(data.get("recorded"), dict):
            return {"recorded": {}}
        return data


def save_state(config_dir: Path, state: dict) -> None:
    with _LOCK:
        write_json_atomic(plugin_dir(config_dir) / "state.json", state)


def valid_run_id(run_id: str) -> bool:
    return isinstance(run_id, str) and bool(RUN_ID_RE.fullmatch(run_id))


def run_dir_for(runs_dir: Path, run_id: str) -> Path:
    if not valid_run_id(run_id):
        raise ValueError("Invalid run ID")
    base = Path(runs_dir).resolve()
    target = (base / run_id).resolve()
    if not target.is_relative_to(base) or target == base:
        raise ValueError("Invalid run path")
    return target


def director_dir(runs_dir: Path, run_id: str) -> Path:
    return run_dir_for(runs_dir, run_id) / "qa" / "director"


def manifest_path(runs_dir: Path, run_id: str) -> Path:
    return director_dir(runs_dir, run_id) / "manifest.json"


def read_manifest(runs_dir: Path, run_id: str) -> dict | None:
    with _LOCK:
        data = read_json(manifest_path(runs_dir, run_id))
        return data if isinstance(data, dict) else None


def write_manifest(runs_dir: Path, run_id: str, manifest: dict) -> dict:
    with _LOCK:
        path = manifest_path(runs_dir, run_id)
        write_json_atomic(path, manifest)
        return manifest


def read_live_state(runs_dir: Path, run_id: str) -> dict | None:
    data = read_json(director_dir(runs_dir, run_id) / "live-state.json")
    return data if isinstance(data, dict) else None


def write_control(runs_dir: Path, run_id: str, action: str, payload: dict | None = None) -> dict:
    with _LOCK:
        path = director_dir(runs_dir, run_id) / "control.json"
        existing = read_json(path)
        seq = int(existing.get("seq", 0)) + 1 if isinstance(existing, dict) else 1
        history = existing.get("commands") if isinstance(existing, dict) and isinstance(existing.get("commands"), list) else []
        cmd = {
            "seq": seq,
            "action": action,
            "payload": payload if isinstance(payload, dict) else {},
            "at": now_iso(),
        }
        ring = [*history, cmd][-20:]
        write_json_atomic(path, {**cmd, "commands": ring})
        return cmd


def safe_media_path(runs_dir: Path, run_id: str, rel_path: str) -> Path:
    if not isinstance(rel_path, str) or not rel_path or rel_path.startswith("/") or "\\" in rel_path:
        raise ValueError("Invalid media path")
    parts = Path(rel_path).parts
    if not parts or any(part in ("", ".", "..") for part in parts):
        raise ValueError("Invalid media path")
    lower = rel_path.lower()
    if not any(lower.endswith(ext) for ext in ALLOWED_MEDIA_EXTS):
        raise ValueError("Unsupported media file type")
    base = run_dir_for(runs_dir, run_id)
    root = base / "qa" / "director"
    if root.is_symlink() or root.parent.is_symlink():
        raise ValueError("Symlinked media paths are refused")
    candidate = root / rel_path
    # Reject symlinks anywhere along the relative chain before resolving.
    cur = root
    for part in parts:
        cur = cur / part
        if cur.is_symlink():
            raise ValueError("Symlinked media paths are refused")
    resolved = candidate.resolve()
    if not resolved.is_relative_to(root):
        raise ValueError("Media path escaped run directory")
    return resolved


def list_director_runs(runs_dir: Path, run_meta_fn) -> list[dict]:
    base = Path(runs_dir)
    if not base.is_dir():
        return []
    entries: list[dict] = []
    try:
        names = os.listdir(base)
    except OSError:
        return []
    for run_id in names:
        if not valid_run_id(run_id):
            continue
        rdir = base / run_id
        if not rdir.is_dir():
            continue
        meta = run_meta_fn(run_id) or {}
        if not isinstance(meta, dict) or meta.get("status") == "cancelled":
            continue
        manifest = read_manifest(base, run_id)
        has_steps = (rdir / "qa" / "steps.json").is_file()
        has_pr = (rdir / "pr-body.md").is_file()
        if not (manifest or has_steps or has_pr):
            continue
        review = meta.get("review") if isinstance(meta.get("review"), dict) else {}
        qa = meta.get("qa") if isinstance(meta.get("qa"), dict) else {}
        is_review = meta.get("route") in ("local-review", "qa") and bool(review.get("prUrl") or qa.get("pr"))
        try:
            sort_mtime = max(
                (manifest_path(base, run_id).stat().st_mtime if manifest else 0.0),
                (rdir / "meta.json").stat().st_mtime if (rdir / "meta.json").is_file() else 0.0,
            )
        except OSError:
            sort_mtime = 0.0
        entries.append({
            "runId": run_id,
            "title": (review.get("prTitle") or (qa.get("pr") or {}).get("title")
                      or meta.get("title") or run_id),
            "status": meta.get("status") or "unknown",
            "phase": meta.get("phase") or "",
            "isReview": is_review,
            "hasSteps": has_steps,
            "hasPrBody": has_pr,
            "director": manifest,
            "sortKey": sort_mtime,
        })
    entries.sort(key=lambda item: (item["sortKey"], item["runId"]), reverse=True)
    for item in entries:
        item.pop("sortKey", None)
    return entries[:80]
