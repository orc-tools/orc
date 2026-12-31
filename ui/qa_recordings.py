"""Playback of QA recordings saved before Orc stopped making new ones."""
import json

RESULT = "qa/reproduction-result.json"
COMPARISON = "qa/comparison.json"


class Missing(ValueError):
    """The recording is gone, or a newer one took its place."""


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
    raise Missing("This recording is no longer available.")


def view(run, status):
    if status == "cancelled":
        return {"finished": True, "verdict": "blocked", "reason": "This QA run was cancelled."}
    try:
        result = json.loads((run / RESULT).read_text())
        if not isinstance(result, dict) or result.get("verdict") not in ("blocked", "reproduced", "not-reproduced"):
            raise ValueError
    except (OSError, ValueError):
        result = {"verdict": "blocked", "reason": "Preparation stopped before Orc saved a result."}
    if result.get("reason") == "The check was interrupted. Reopen to retry.":
        result["reason"] = "This check was interrupted and can no longer be retried."
    try:
        comparison = json.loads((run / COMPARISON).read_text())
    except (OSError, ValueError):
        comparison = None
    return {**result, "finished": status == "complete", "comparison": comparison}
