"""Read and link a run's saved evidence without preparing its QA browser or app."""
from collections import Counter
from pathlib import Path

import qa_hub
import qa_steps
from qa_director import store
import run_checks
import run_lifecycle
import ship_offer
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


def _pictures(root, meta=None, read_head=None):
    if (root / "shots").is_symlink() or (root / shots_freshness.MANIFEST).is_symlink():
        return
    entries = shots_freshness.entries(root)
    labels = Counter(label for item in entries if isinstance(label := item.get("label") or item.get("view"), str))
    head = None
    if read_head and meta.get("branch") and any(item.get("head") for item in entries):
        head = read_head(meta)
    # Most runs say what a picture shows in the pull request's table instead.
    said = {screen["after"]: screen for screen in reversed(ship_offer.screens(root))} if entries and meta is not None else {}
    for item in entries:
        label = item.get("label") or item.get("view")
        if not isinstance(label, str):
            continue
        stamp = item.get("head")
        # orc-shot labels a picture with a slug and describes it in `flow`.
        flow = item.get("flow")
        described = isinstance(flow, str) and " " in flow.strip() and " " not in label
        before = _picture(root, item.get("before"))
        after = _picture(root, item.get("after"))
        missing_before = item.get("before") is not None and before is None
        screen = said.get(after, {})
        yield {"label": label, "title": flow.strip() if described else label, "new": item.get("new") is True,
               "beforeCaption": item.get("beforeCaption") or screen.get("beforeAlt"),
               "afterCaption": item.get("afterCaption") or screen.get("afterAlt"),
               "before": before, "after": after, "missingBefore": missing_before,
               "linkable": (qa_steps.valid_ref(item.get("label")) and labels[label] == 1
                            and after is not None and not missing_before),
               "stale": bool(stamp and head and stamp != head), "head": stamp}


def change_shot(run_dir, run_id, read_meta, step_id, seen, label, *, unlink=False):
    """Update one explicit association. The CLI and server share the directory lock;
    Greg's step edits take the QA lock. Resolve the step only after acquiring both."""
    if not seen:
        raise qa_hub.ActionError(400, "A screenshot link needs the current step hash.")
    if not qa_steps.valid_ref(label):
        raise qa_hub.ActionError(400, "Choose a screenshot by its exact manifest label.")
    root = Path(run_dir)
    with qa_hub.run_lock(run_id), run_lifecycle.locked_run(root):
        document = qa_steps.steps_for(root, read_meta())
        step = qa_hub.step_named(document, step_id, seen=seen)
        links = qa_steps.read_shot_links(root)
        if links is None:
            raise qa_hub.ActionError(409, "Orc could not read this run's saved screenshot links.")
        linked = qa_steps.linked_shots(links, step, seen)
        if unlink:
            # Allow removal even after a file or its manifest entry disappeared.
            if label not in linked:
                raise qa_hub.ActionError(404, "That step has no removable link to this screenshot.")
            linked.remove(label)
        else:
            picture = next((item for item in _pictures(root) if item["label"] == label), None)
            if picture is None:
                raise qa_hub.ActionError(404, "That screenshot is not in this run's manifest.")
            if not picture["linkable"]:
                raise qa_hub.ActionError(409, "Choose a unique screenshot label with all its files available.")
            if label in linked or label in step.get("shots", []):
                return
            if len(linked) + len(step.get("shots", [])) >= qa_steps.MAX_REFS:
                raise qa_hub.ActionError(409, "This step already has %d screenshots." % qa_steps.MAX_REFS)
            linked.append(label)
        if linked:
            links[step_id] = {"hash": seen, "shots": linked}
        else:
            del links[step_id]
        qa_steps.write_json(root / qa_steps.SHOT_LINKS_FILE, links)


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
            comparison = manifest.get("beforeAfter") or {}
            start, end = chapter.get("startMs"), chapter.get("endMs")
            if (isinstance(comparison, dict) and comparison.get("state") == "ready"
                    and isinstance(start, (float, int)) and isinstance(end, (float, int)) and 0 <= start < end
                    and (path := video(comparison.get("video")))):
                clips.append({"label": "Main and this branch", "path": path,
                              "startMs": start, "endMs": end, "comparison": True})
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
                           writing=False, meta=meta, saved_only=True,
                           read_head=(lambda: read_head(meta)) if read_head else None)
    _recordings(root, run_id, saved["steps"])
    return {"steps": saved["steps"], "source": saved["source"], "finishedAt": saved["finishedAt"],
            "seeded": saved["seeded"], "derived": bool(document and document.get("derived")),
            "checks": run_checks.qa_checks(run_dir),
            "pictures": list(_pictures(root, meta, read_head))}
