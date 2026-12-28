"""A saved recipe names a finite scenario in an installed, enabled QA plugin."""
from contextlib import contextmanager
from copy import deepcopy
import json
import re
import subprocess
import tempfile

RECIPE = "qa/reproduction.json"
RESULT = "qa/reproduction-result.json"
SLUG = re.compile(r"[a-z0-9][a-z0-9-]{0,63}")
UNSUPPORTED = "This project needs one enabled plugin that can prepare isolated, fictional data."
INVALID = "This recipe doesn't match the installed plugin. No steps ran."
NO_COPY = "The plugin couldn't prepare an isolated copy. Check its local setup."


class Blocked(ValueError):
    """Only messages written by Orc are safe to show."""


def local_heads(project):
    """Resolve the whole pair in one read. User input never becomes a Git expression."""
    try:
        refs = subprocess.check_output(
            ["git", "-C", project, "for-each-ref", "--sort=-committerdate",
             "--format=%(refname:strip=2)%00%(objectname)", "refs/heads/"],
            text=True, errors="replace", stderr=subprocess.DEVNULL, timeout=10)
    except (OSError, subprocess.SubprocessError):
        return {}
    return dict(line.split("\0", 1) for line in refs.split("\n") if "\0" in line and "\ufffd" not in line)


def installed(registry, project):
    try:
        provider = registry.qa_reproduction(project) if project else None
    except Exception:
        raise Blocked(UNSUPPORTED) from None
    if not provider or getattr(provider, "ISOLATED", False) is not True:
        raise Blocked(UNSUPPORTED)
    return provider


def recipe_for(provider, name):
    scenario = provider.SCENARIOS[name]
    setup, steps, check = scenario["setup"], list(scenario["actions"]), scenario["check"]
    # Only labels travel. In particular, no selector, command, URL or free-form
    # argument can come back from a PR as an instruction to a provider.
    labels = [name, check, *steps, *setup, *setup.values()]
    if (not setup or not steps or len(steps) > 20 or not all(
            isinstance(label, str) and SLUG.fullmatch(label) for label in labels)):
        raise Blocked(INVALID)
    return {"schemaVersion": 1, "scenario": name, "clock": "2026-01-15T12:00:00Z",
            "seed": 418, "setup": dict(setup), "steps": steps, "check": check}


def validate_recipe(provider, recipe):
    if not isinstance(recipe, dict) or not isinstance(recipe.get("scenario"), str):
        raise Blocked(INVALID)
    name = recipe["scenario"]
    if name not in provider.SCENARIOS:
        raise Blocked(INVALID)
    canonical = recipe_for(provider, name)
    if json.dumps(recipe, sort_keys=True) != json.dumps(canonical, sort_keys=True):
        raise Blocked(INVALID)
    return canonical


def details(provider, recipe):
    scenario = provider.SCENARIOS[validate_recipe(provider, recipe)["scenario"]]
    return deepcopy({key: scenario[key] for key in ("title", "reset", "instructions", "trigger", "expected",
                                                    "compare", "difference") if key in scenario})


def takeover(provider, recipe):
    """Optional interaction metadata stays with the enabled provider, never in v1."""
    spec = provider.SCENARIOS[validate_recipe(provider, recipe)["scenario"]].get("takeover")
    if spec is None:
        return None
    if (not isinstance(spec, dict) or type(spec.get("version")) is not int or spec["version"] != 1
            or not callable(getattr(provider, "prepare_pair", None))
            or spec.get("action") not in recipe["steps"]
            or not SLUG.fullmatch(spec.get("checkpoint", ""))
            or type(spec.get("clickMs")) is not int or not 0 < spec["clickMs"] <= 30000
            or not isinstance(spec.get("delays"), list) or not spec["delays"]
            or any(type(ms) is not int or not 0 <= ms <= 30000 for ms in spec["delays"])
            or not isinstance(spec.get("aim"), list) or len(spec["aim"]) != 2
            or any(type(v) not in (int, float) or not 0 <= v <= 1 for v in spec["aim"])):
        raise Blocked(INVALID)
    return spec


@contextmanager
def prepare_pair(provider, project, commits, recipe):
    if getattr(provider, "ISOLATED", False) is not True or not takeover(provider, recipe):
        raise Blocked(UNSUPPORTED)
    if (not isinstance(commits, list) or len(commits) != 2 or any(
            not isinstance(pin, str) or not re.fullmatch(r"[0-9a-f]{40}|[0-9a-f]{64}", pin) for pin in commits)):
        raise Blocked(INVALID)
    try:
        with tempfile.TemporaryDirectory(prefix="orc-comparison-") as directory:
            with provider.prepare_pair(project=project, commits=commits,
                                       recipe=validate_recipe(provider, recipe), directory=directory) as pair:
                yield pair
    except Blocked:
        raise
    except ValueError as error:
        # Only explicit provider diagnostics can be shown to a reviewer.
        raise Blocked(str(error) if type(error) is ValueError else NO_COPY) from None
    except Exception:
        raise Blocked(NO_COPY) from None
