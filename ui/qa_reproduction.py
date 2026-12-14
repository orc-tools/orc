"""A saved recipe names a finite scenario in an installed, enabled QA plugin."""
from contextlib import contextmanager
from copy import deepcopy
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
from urllib.parse import urlsplit

import qa_reports

RECIPE = "qa/reproduction.json"
RESULT = "qa/reproduction-result.json"
SLUG = re.compile(r"[a-z0-9][a-z0-9-]{0,63}")
UNSUPPORTED = "This project needs one enabled plugin that can prepare isolated, fictional data."
NO_MATCH = "No single supported scenario matches. Include the setup, action and observed symptom."
INVALID = "This recipe doesn't match the installed plugin. No steps ran."
NO_COPY = "The plugin couldn't prepare an isolated copy. Check its local setup."
NO_BROWSER = "Orc couldn't run the isolated browser check. Check the local Playwright installation."
NO_OBSERVATION = "The browser couldn't confirm either outcome after the trigger."


class Blocked(ValueError):
    """Only messages written by Orc are safe to show."""


def main_commit(project):
    try:
        result = subprocess.run(["git", "-C", project, "rev-parse", "--verify", "refs/heads/main^{commit}"],
                                capture_output=True, text=True, timeout=10)
        if not result.returncode and re.fullmatch(r"[0-9a-f]{40}|[0-9a-f]{64}", result.stdout.strip()):
            return result.stdout.strip()
    except (OSError, subprocess.SubprocessError):
        pass
    raise Blocked("Orc couldn't find a local main commit to check.")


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


def code_matches(project, commit, scenario):
    # Look only in the provider's relevant source paths at the pinned commit.
    # Even the file names stay out of the portable recipe.
    for path, needle in scenario["code"].items():
        found = subprocess.run(["git", "-C", project, "grep", "-F", "-q", "-e", needle, commit, "--", path],
                               capture_output=True, timeout=10)
        if found.returncode:
            return False
    return bool(scenario["code"])


def infer(provider, project, commit, report, images, summary):
    vocabulary = set()
    for scenario in provider.SCENARIOS.values():
        for group in scenario["requires"]:
            vocabulary.update(group)
        vocabulary.update(scenario.get("untested", {}))
        vocabulary.update(scenario.get("exclude", []))
    source, facts, notices = qa_reports.evidence(project, report, images, vocabulary)
    summary.update(source=source, notices=notices)
    matches = []
    for name, scenario in provider.SCENARIOS.items():
        if (scenario["requires"] and all(facts.intersection(group) for group in scenario["requires"])
                and not facts.intersection(scenario.get("exclude", []))):
            matches.append(name)
    if not matches:
        raise Blocked(NO_MATCH)
    candidates = [name for name in matches if code_matches(project, commit, provider.SCENARIOS[name])]
    if not candidates:
        raise Blocked("The required application code wasn't found on main.")
    if len(candidates) != 1:
        raise Blocked(NO_MATCH)
    name = candidates[0]
    for term, warning in provider.SCENARIOS[name].get("untested", {}).items():
        if term in facts and warning not in notices:
            notices.append(warning)
    return recipe_for(provider, name)


@contextmanager
def prepare_copy(provider, project, commit, recipe):
    if getattr(provider, "ISOLATED", False) is not True:
        raise Blocked(UNSUPPORTED)
    if not isinstance(commit, str) or not re.fullmatch(r"[0-9a-f]{40}|[0-9a-f]{64}", commit):
        raise Blocked(INVALID)
    clean = validate_recipe(provider, recipe)
    with tempfile.TemporaryDirectory(prefix="orc-reproduction-") as directory:
        with provider.prepare(project=project, commit=commit, recipe=clean, directory=directory) as url:
            parsed = urlsplit(url)
            if (not re.fullmatch(r"http://127\.0\.0\.1:[1-9]\d{3,4}/[^\s\\]*", url)
                    or not 1024 <= parsed.port <= 65535):
                raise Blocked(NO_COPY)
            yield url


def browser_check(provider, project, commit, recipe, *, record=False):
    clean = validate_recipe(provider, recipe)
    scenario = provider.SCENARIOS[clean["scenario"]]
    with prepare_copy(provider, project, commit, clean) as url:
        payload = {"url": url, "clock": clean["clock"], "outcomes": scenario["outcomes"], "record": record,
                   "actions": [scenario["actions"][step] for step in clean["steps"]]}
        harness = Path(os.getenv("ORC_HOME", Path.home() / ".orc")) / "playwright/node_modules"
        env = {key: os.environ[key] for key in ("PATH", "HOME", "TMPDIR", "PLAYWRIGHT_BROWSERS_PATH") if key in os.environ}
        try:
            local = Path(__file__).resolve().parents[1] / "node_modules/@playwright/test"
            if not local.is_dir() and not (harness / "@playwright/test").is_dir():
                preflight = Path(__file__).resolve().parents[1] / "assets/playwright/preflight.sh"
                subprocess.run([str(preflight)], capture_output=True, timeout=180, check=True)
            result = subprocess.run(["node", str(Path(__file__).with_name("qa_replay.cjs"))],
                                    env={**env, "NODE_PATH": str(harness)}, input=json.dumps(payload),
                                    capture_output=True, text=True, timeout=60, check=True)
        except (OSError, subprocess.SubprocessError):
            raise Blocked(NO_BROWSER) from None
    replay = json.loads(result.stdout)
    verdict = replay["verdict"]
    if verdict == "trigger":
        raise Blocked("The browser couldn't reach the triggering action.")
    if verdict not in ("reproduced", "not-reproduced"):
        raise Blocked(NO_OBSERVATION)
    return {**replay, "observed": scenario["outcomes"][verdict]["observed"]}


def details(provider, recipe):
    scenario = provider.SCENARIOS[validate_recipe(provider, recipe)["scenario"]]
    return deepcopy({key: scenario[key] for key in ("title", "reset", "instructions", "trigger", "expected",
                                                    "compare", "difference") if key in scenario})
