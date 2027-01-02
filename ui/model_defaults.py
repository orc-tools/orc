"""The models Orc picks when nobody chose one, and what replaces them.

Orc ships exact model ids so that a launch with no model chosen runs on one
it has been tried with. Those ids retire. Once the CLI that runs one stops
listing it, Orc moves to the CLI's own choice, so default launches keep
working without an Orc release. Only ids Orc itself sets are moved; a model
someone picked stays as they picked it, because a CLI accepts ids its list
leaves out.

A newer release never moves a default on its own either: the model update
prompt offers it (``model_upgrades.own_places``), and what the user accepts is
saved per family as ``ui.ownModels`` in config.json. Any job Orc picks the model
for asks ``default()``, so one answer reaches all of them. Add its model to the
constants below and its name to ``USES``; tests/test_model_inventory.py fails
on a model id written anywhere else.

The lists come from ``model_catalog``'s cache, which fills when the model
picker loads, and from Codex's own ``models_cache.json``. Asking a CLI for
its list takes seconds, so a launch never waits on it: until a list is
known, the shipped id stays.
"""
import os
import re

import model_catalog
import project_settings

OPUS, SONNET, HAIKU = "claude-opus-5-6", "claude-sonnet-5-5", "claude-haiku-5-5"
ASTRA, SOL = "gpt-6.3-astra", "gpt-6.2-sol"
NEON, HYDROGEN = "gemini-4-neon", "gemini-4-hydrogen"
LAUNCH = {"claude": OPUS, "codex": ASTRA}
TASK = {**LAUNCH, "codex": SOL}
# The jobs Orc picks the model for, as the update prompt names them.
USES = {
    "claude": {OPUS: ("runs with no model picked", "new vaults and Features"),
               SONNET: ("merge conflicts", "runs from recordings", "new Feature automations"),
               HAIKU: ("Swarm checks",)},
    "codex": {ASTRA: ("runs with no model picked",), SOL: ("background tasks", "merge conflicts", "Swarm checks")},
    "gemini": {NEON: ("pictures", "Swarm checks"), HYDROGEN: ("merge conflicts",)},
}
# Include earlier launch defaults that saved records may still carry.
EARLIER = {"claude": {"claude-opus-5-5"}, "codex": {"gpt-6.1-sol"}}
SHIPPED = {agent: frozenset(models) | EARLIER.get(agent, set()) for agent, models in USES.items()}
# Where config.json keeps the newer models the user accepted for those jobs:
# {agent: {family: {"model": id}}}.
OWN_KEY = ("ui", "ownModels")
# Claude Code resolves a family alias to that family's newest model.
CLAUDE_FAMILY = re.compile(r"claude-(opus|sonnet|haiku|fable)-")


def config_dir():
    """The folder that holds config.json. serve.py points this at its own."""
    return os.environ.get("ORC_CONFIG_DIR")


def version(model):
    """(family, release) for a numbered model, so only releases of the same
    family and variant are compared, or None."""
    match = re.fullmatch(r"(claude-(?:opus|sonnet|haiku|fable))-(\d{1,2})(?:[-.](\d{1,2}))?(?:-\d{8})?", model)
    if match:
        return match[1], (int(match[2]), int(match[3] or 0))
    match = re.fullmatch(r"(gpt|gemini)-(\d{1,2})(?:\.(\d{1,2}))?(-[a-z]+)?", model)
    if match and match[4] not in ("-preview", "-experimental", "-latest"):
        return match[1] + (match[4] or ""), (int(match[2]), int(match[3] or 0))
    return None


def newest(family, ids):
    """The highest release of family among ids, or None."""
    found = [(parsed[1], model) for model in ids for parsed in [version(model)] if parsed and parsed[0] == family]
    return max(found)[1] if found else None


def agent_of(model):
    """The core agent whose family model names, or None."""
    return next((agent for prefix, agent in (("claude-", "claude"), ("gpt-", "codex"), ("gemini-", "gemini"))
                 if isinstance(model, str) and model.startswith(prefix)), None)


def accepted(agent, model, config):
    """model, or the newer release of its family the user accepted for Orc's
    own jobs. A later Orc that ships a newer one still wins."""
    family, release = version(model)
    saved = config
    for key in (*OWN_KEY, agent, family, "model"):
        saved = saved.get(key) if isinstance(saved, dict) else None
    parsed = version(saved) if isinstance(saved, str) else None
    return saved if parsed and parsed[0] == family and parsed[1] > release else model


def default(agent, model, folder=None):
    """The model for a job Orc picks one for. ``model`` is the constant above
    that Orc ships for it."""
    return _listed(agent, accepted(agent, model, project_settings.read_config(folder or config_dir())))


def offered(agent):
    """The ids agent's CLI listed when last asked, its first choice first,
    or [] when Orc does not know."""
    rows = model_catalog.models_for(agent, discover=False)
    if not rows and agent == "codex":
        rows = model_catalog.codex_cache_rows()
    return [row["id"] for row in rows]


def current(agent, model):
    """model, unless Orc shipped it and its CLI no longer lists it: then the
    family alias for Claude, or the CLI's first choice for Codex."""
    return _listed(agent, model) if model in SHIPPED.get(agent, ()) else model


def _listed(agent, model):
    ids = offered(agent) if agent in LAUNCH else []
    if not ids or model in ids:
        return model
    if agent == "claude":
        return CLAUDE_FAMILY.match(model)[1]
    return ids[0]


def recorded(meta):
    """The model a run's record says it launched on, or None. Launches write
    ``launchModel``; the other names are from older records."""
    return meta.get("launchModel") or meta.get("orchestratorModel") or meta.get("model") or None


def launch_default(agent):
    """The model a launch with none chosen runs on, or None for an agent
    that picks its own."""
    return default(agent, LAUNCH[agent]) if agent in LAUNCH else None


def claude_label(model, rows=()):
    """A Claude model's short name, as a picker shows it: Sonnet 5.5."""
    for row in rows:
        if row.get("id") == model and isinstance(row.get("label"), str) and row["label"].strip():
            return re.sub(r"^Claude\s+", "", row["label"].strip())
    match = re.fullmatch(r"claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?", model)
    if not match:
        return model
    return "%s %s" % (match[1].capitalize(), match[2] + ("." + match[3] if match[3] else ""))


def label(model):
    """A core model's short name without its CLI's list: Opus 5.6, Astra 6.3."""
    parsed = version(model)
    if not parsed or parsed[0].startswith("claude-"):
        return claude_label(model)
    family, (major, minor) = parsed
    return "%s %d%s" % (family.split("-")[-1].capitalize(), major, ".%d" % minor if minor else "")


def claude_choices(chosen, default, rows=None):
    """The Claude models a small picker offers: the ones Claude Code listed
    when Orc's model picker last asked, with the default and the current
    choice always among them. Asking takes seconds, so a picker never does."""
    rows = model_catalog.models_for("claude", discover=False) if rows is None else rows
    valid = lambda value: isinstance(value, str) and bool(model_catalog.MODEL_ID.fullmatch(value))  # noqa: E731
    # Before the picker has asked, the models Orc ships with.
    listed = [row["id"] for row in rows if valid(row.get("id"))] or list(USES["claude"])
    ids = list(dict.fromkeys(model for model in (*listed, default, chosen) if valid(model)))
    return [{"id": model, "label": claude_label(model, rows)} for model in ids]
