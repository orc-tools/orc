"""Local playback and independent observations for one pinned pair of revisions."""
from contextlib import nullcontext
import hashlib
import json
from pathlib import Path
import uuid

import qa_reproduction as repro
import qa_steps

COMPARISON = "qa/comparison.json"
MISSING = "This recording is no longer available."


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


# The paired player needs a local checkpoint in addition to the two films.
CHECKPOINT = "qa/checkpoint.json"
DEMO = "qa/demo.json"
CASE = "qa/regression.json"
NO_OBSERVATION = "The browser could not confirm both sides of the comparison."
STALE = "This comparison changed. Compare again in QA."


def read(path):
    try:
        if not path.is_symlink() and path.stat().st_size <= 65536:
            value = json.loads(path.read_text())
            if isinstance(value, dict):
                return value
    except (OSError, ValueError, RecursionError):
        pass
    return {}


def digest(data):
    return hashlib.sha256(json.dumps(data, sort_keys=True, allow_nan=False).encode()).hexdigest()


def identity(project):
    return digest(str(Path(project).resolve()))


def checkpoint(driver):
    ready = driver.ready
    state = ready.get("state")
    if not isinstance(state, dict) or not state or len(ready["sides"]) != 2:
        raise repro.Blocked("The copies could not confirm a common starting state.")
    if not all(side.get("image") for side in ready["sides"]):
        raise repro.Blocked(NO_OBSERVATION)
    return digest(state)


def observe(driver, delay):
    result = driver.play(delay)
    if (len(result["sides"]) != 2 or not result.get("explanation") or "firstDifference" not in result
            or any(not side.get("image") or not side.get("hit") or not side.get("observed")
                   or type(side.get("passed")) is not bool or type(side.get("menu")) is not bool
                   or type(side.get("moved")) is not bool or type(side.get("attempts")) is not int
                   for side in result["sides"])):
        raise repro.Blocked(NO_OBSERVATION)
    return result


def trace(result, delay, click):
    """Keep measurements locally, without persisting a second copy of the images."""
    keys = ("hit", "moved", "menu", "attempts", "passed", "beforeRect", "clickRect", "offerRect",
            "point", "eventPoint", "offerMs", "clickMs", "pendingAtClick")
    order = ["reply", "click"] if delay <= click else ["click", "reply"]
    return {"order": order, "firstDifference": result["firstDifference"],
            "sides": [{k: side[k] for k in keys if k in side} for side in result["sides"]]}


def visible(spec, token):
    fields = ("title", "action", "label", "delayLabel", "delays", "clickMs", "expected", "checkpoint")
    return {"id": token, **{k: spec[k] for k in fields}}


def regression(spec, recipe, delay):
    if type(delay) is not int or delay not in spec["delays"]:
        raise repro.Blocked(repro.INVALID)
    return {"schemaVersion": 1, "scenario": recipe["scenario"], "check": recipe["check"], "delay": delay,
            **{key: spec[key] for key in ("version", "checkpoint", "action", "clickMs", "aim")}}


def index(run, project, branch, commit, spec):
    key = digest([spec["screen"], spec["before"], spec["after"]])
    # Keep existing Changes links resolvable by their original project and tip.
    tip = digest([str(Path(project).expanduser().resolve()), branch, commit])
    return Path(run).parent / ".qa-reproductions" / f"{tip}.{key}.pair"


def record_pair(run, project, provider, recipe, revisions, current, *, historical=False, publication=nullcontext):
    spec = repro.takeover(provider, recipe)
    commits = [commit for _, commit in revisions]
    delay, click = spec["delays"][0], spec["clickMs"]
    with repro.prepare_pair(provider, project, commits, recipe) as driver:
        state = checkpoint(driver)
        if not current():
            return
        result = observe(driver, delay)
        sides = []
        for (branch, commit), start, end in zip(revisions, driver.ready["sides"], result["sides"]):
            frames = [[0, start["image"]]]
            if delay <= click:
                frames.append([delay, end["offerImage"]])
            frames.append([click, end["image"]])
            sides.append({"branch": branch, "commit": commit, "observed": end["observed"],
                          "verdict": "not-reproduced" if end["passed"] else "reproduced",
                          "recording": {"marks": [0, click], "frames": frames}})
    with publication():
        if not current():
            return
        recording = save(run, sides)
        token = recording["id"]
        # Historical examples are never shared as a test of current tips. They
        # may illustrate Changes when the exact local branch is unambiguous.
        branch, head = revisions[1]
        if historical:
            matches = [b for b, sha in repro.local_heads(project).items() if b != "main" and sha == head]
            branch = matches[0] if len(matches) == 1 else None
        info = {"schemaVersion": 1, "id": token, "recipe": recipe, "provider": digest(spec),
                "project": identity(project), "commits": commits, "branch": branch,
                "state": state, "screen": spec["screen"], "before": spec["before"], "after": spec["after"],
                "control": visible(spec, token), "observations": trace(result, delay, click)}
        qa_steps.write_json(run / CHECKPOINT, info)
        comparison = {"recording": recording, "sides": sides, "historical": historical,
                      "takeover": info["control"], "explanation": result["explanation"],
                      "firstDifference": result["firstDifference"]}
        qa_steps.write_json(run / COMPARISON, comparison)
        if branch:
            qa_steps.write_json(index(run, project, branch, head, spec), {"run": run.name, "id": token})
    return sides[0]


def resolve(run, project, key, token):
    info = read(run / key)
    if (not token or info.get("schemaVersion") != 1 or info.get("id") != token
            or info.get("project") != identity(project) or info.get("recipe") != read(run / repro.RECIPE)
            or info.get("control", {}).get("id") != token):
        raise repro.Blocked(STALE)
    if key != DEMO:
        recorded = read(run / COMPARISON)
        if (recorded.get("recording", {}).get("id") != token or recorded.get("takeover") != info["control"]
                or info.get("commits") != [s.get("commit") for s in recorded.get("sides", [])]):
            raise repro.Blocked(STALE)
    return info


def saved(run):
    demo = read(run / DEMO)
    control = demo.get("control")
    case = read(run / CASE)
    fields = {"schemaVersion", "scenario", "check", "delay", "version", "checkpoint", "action", "clickMs", "aim"}
    return {"savedDemo": {**control, "delay": demo.get("delay")} if isinstance(control, dict) else None,
            "savedTest": case if case.keys() == fields else None}
