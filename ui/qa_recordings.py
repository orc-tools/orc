"""Local playback and independent observations for one pinned pair of revisions."""
import json
import uuid

import qa_reproduction as repro
import qa_sharing
import qa_steps

COMPARISON = "qa/comparison.json"
MISSING = "This recording is no longer available. Run the check again."


def save(run, sides):
    # Polls need only the verdicts. Load both films together on demand and
    # refuse to pair a previous poll's labels with a newer recording.
    films = [side.pop("recording", None) for side in sides]
    if not any(films):
        return None
    token = uuid.uuid4().hex
    name = "comparison" if len(sides) == 2 else "check"
    qa_steps.write_json(run / f"qa/{name}-frames.json", {"id": token, "films": films})
    return {"name": name, "id": token}


def load(run, name, token):
    if name in ("check", "comparison"):
        try:
            path = run / f"qa/{name}-frames.json"
            if not path.is_symlink():
                data = json.loads(path.read_text())
                if data["id"] == token:
                    return data["films"]
        except (OSError, ValueError, KeyError, TypeError):
            pass
    raise repro.Blocked(MISSING)


def compare(run, project, provider, recipe, revisions, current):
    sides = []
    for branch, commit in revisions:
        if not current():
            return
        side = {"branch": branch, "commit": commit}
        try:
            side.update(repro.browser_check(provider, project, commit, recipe, record=True))
        except Exception as error:
            side.update(verdict="blocked", reason=str(error) if isinstance(error, repro.Blocked) else repro.NO_COPY)
        sides.append(side)
    if not current():
        return
    result = {"sides": sides, "recording": save(run, sides)}
    if all(side["verdict"] != "blocked" for side in sides):
        target = qa_sharing.link(run, project, *revisions[1])
        qa_steps.write_json(target, recipe)
        result["shared"] = True
    qa_steps.write_json(run / COMPARISON, result)
