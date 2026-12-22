"""Read a run's saved evidence without preparing its QA browser or app."""
from pathlib import Path

import qa_hub
import qa_steps
from qa_director import store
import run_checks
import shots_freshness


def _picture(root, value):
    if not isinstance(value, str) or "\0" in value or "\\" in value:
        return None
    path = Path(value.removeprefix("shots/"))
    if path.is_absolute() or ".." in path.parts or path.suffix.lower() not in {".png", ".jpg", ".jpeg", ".webp", ".gif"}:
        return None
    current = root
    for part in ("shots", *path.parts):
        current /= part
        if current.is_symlink():
            return None
    return current.relative_to(root).as_posix() if current.is_file() else None


def _pictures(root, meta, read_head):
    entries = shots_freshness.entries(root)
    head = None
    if read_head and meta.get("branch") and any(item.get("head") for item in entries):
        head = read_head(meta)
    for item in entries:
        label = item.get("label") or item.get("view")
        if not isinstance(label, str):
            continue
        stamp = item.get("head")
        yield {"label": label, "new": item.get("new") is True,
               "beforeCaption": item.get("beforeCaption"), "afterCaption": item.get("afterCaption"),
               "before": _picture(root, item.get("before")), "after": _picture(root, item.get("after")),
               "stale": bool(stamp and head and stamp != head), "head": stamp}


def _recordings(root, run_id, steps):
    folder = root / "qa" / "director"
    if not folder.is_dir():
        return
    guided = store.read_json(folder / "guided.json")
    manifest = store.read_json(folder / "manifest.json")
    chapters = manifest.get("chapters") if isinstance(manifest, dict) else None

    def video(path):
        try:
            if store.safe_media_path(root.parent, run_id, path).is_file():
                return path
        except (ValueError, OSError):
            pass
        return None

    for step in steps:
        clips = []
        guide = guided.get(step["id"]) if isinstance(guided, dict) else None
        if isinstance(guide, dict) and guide.get("hash") == step["hash"] and (path := video(guide.get("video"))):
            clips.append({"label": "Guided recording", "path": path})
        for chapter in chapters if isinstance(chapters, list) else []:
            if not isinstance(chapter, dict) or chapter.get("stepId") != step["id"]:
                continue
            # Older walkthroughs only saved the step id and title.
            matches = (chapter["hash"] == step["hash"] if chapter.get("hash")
                       else chapter.get("title") == step["title"])
            if not matches:
                continue
            if path := video(chapter.get("clip")):
                clips.append({"label": "Walkthrough clip", "path": path})
            elif path := video(manifest.get("video")):
                clips.append({"label": "Walkthrough", "path": path,
                              "startMs": chapter.get("startMs"), "endMs": chapter.get("endMs")})
        if clips:
            step["recordings"] = clips


def read(run_dir, run_id, meta, read_head=None):
    root = Path(run_dir)
    document = qa_steps.steps_for(run_dir, meta)
    saved = qa_hub.payload(run_dir, run_id, document, run={}, app={}, main={}, review=None,
                           writing=False, meta=meta, saved_only=True)
    _recordings(root, run_id, saved["steps"])
    return {"steps": saved["steps"], "source": saved["source"], "checks": run_checks.qa_checks(run_dir),
            "pictures": list(_pictures(root, meta, read_head))}
