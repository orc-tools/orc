"""Model replacements offered by a signed-in CLI, scoped to that agent.

An offer names everything still on the old model: a starred model, Swarm
profiles, and places. A place is one saved default model outside the picker,
such as the one Review in Orc starts on, as the module or plugin that owns it
describes it with ``place()`` when config.json holds it, or ``stored_place()``
when another store does. Places that share an id share one tick box, so ten
vaults are one choice that names them.
"""
import sys

import harnesses
import model_defaults
import orchestrate_rules as rules


def place(identifier, label, agent, key, value, field="model", items=()):
    """One saved default model. ``key`` is the path in config.json of the
    setting, ``value`` that setting with its defaults filled in, and ``field``
    the entry of ``value`` that holds the model. ``items`` names what this
    place stands for inside a tick box it shares."""
    return {"id": identifier, "label": label, "agent": agent, "key": tuple(key), "value": value, "field": field,
            "items": tuple(items)}


def stored_place(identifier, label, agent, model, save, items=()):
    """One default model kept outside config.json. ``save(old, new)`` moves it
    there, and leaves a model that is no longer ``old`` alone."""
    return {**place(identifier, label, agent, (), {"model": model}, items=items), "save": save}


def own_places(config):
    """The models Orc picks itself, for jobs with no model setting."""
    found = []
    for agent, models in model_defaults.USES.items():
        for model, uses in models.items():
            key = (*model_defaults.OWN_KEY, agent, model_defaults.version(model)[0])
            found.append(place("orc-defaults", "Orc’s own picks", agent, key,
                               {"model": model_defaults.accepted(agent, model, config)}, items=uses))
    return found


def _boxes(places):
    """What the prompt shows for places: one row per id, naming its items."""
    boxes = {}
    for item in places:
        box = boxes.setdefault(item["id"], {"id": item["id"], "label": item["label"]})
        if item["items"]:
            box["items"] = list(dict.fromkeys([*box.get("items", ()), *item["items"]]))
    return list(boxes.values())


def _uses(item, agent, model):
    return item["agent"] == agent and item["value"][item["field"]] == model


def _write_place(config, item, model):
    """config with one place moved to model, sharing nothing it changed."""
    config = result = dict(config)
    *parents, last = item["key"]
    for name in parents:
        config[name] = dict(_mapping(config.get(name)))
        config = config[name]
    config[last] = {**item["value"], item["field"]: model}
    return result


def _mapping(value):
    return value if isinstance(value, dict) else {}


def _successors(agent, rows, ui, saved):
    hidden = {entry["model"] for entry in ui.get("hiddenModels") or []
              if isinstance(entry, dict) and entry.get("agent") == agent and isinstance(entry.get("model"), str)}
    aliases = {old: mode["id"] for mode in (harnesses.manifest(agent) or {}).get("modes", [])
               for old in mode.get("aliases", [])} if agent == "gemini" else {}
    configured = _mapping(_mapping(ui.get("modelSuccessors")).get(agent))
    listed = {row["id"] for row in rows}
    targets = listed - hidden - aliases.keys() - {"default"}
    newest = {}
    for model in sorted(targets):
        parsed = model_defaults.version(model)
        if parsed:
            family, number = parsed
            if family not in newest or number > newest[family][0]:
                newest[family] = number, model

    sources = listed.union(saved, configured, aliases, model_defaults.SHIPPED.get(agent, ()))
    for old in sorted(sources):
        if old == "default" or not rules.MODEL.fullmatch(old):
            continue
        target = configured.get(old, aliases.get(old))
        if old not in configured and target is None:
            parsed = model_defaults.version(old)
            if parsed and parsed[0] in newest and newest[parsed[0]][0] > parsed[1]:
                target = newest[parsed[0]][1]
        if isinstance(target, str) and target in targets and target != old and rules.MODEL.fullmatch(target):
            yield old, target


CLOSED_CARDS = 100


def closed_cards(config):
    """The new models whose pop-up the user closed, each ``{agent, target}``,
    newest last. Closing one says nothing about the upgrade itself: its offer
    stays, for the launch prompt."""
    saved = _mapping(config.get("ui")).get("closedModelCards")
    return [{"agent": entry["agent"], "target": entry["target"]} for entry in (saved if isinstance(saved, list) else [])
            if isinstance(entry, dict) and isinstance(entry.get("agent"), str) and isinstance(entry.get("target"), str)]


def close_card(config, agent, target):
    """config with this card closed, or None when it already was."""
    closed, card = closed_cards(config), {"agent": agent, "target": target}
    if card in closed:
        return None
    return {**config, "ui": {**_mapping(config.get("ui")), "closedModelCards": [*closed, card][-CLOSED_CARDS:]}}


def offers(config, models, pins, places=()):
    """Include unpinned choices so a launch can warn about them too."""
    ui = config.get("ui", {})
    presets = rules.read(config)["presets"]
    dismissed = ui.get("dismissedModelUpgrades")
    result = []
    for agent, rows in models.items():
        if not rows:
            continue
        pinned = {pin["model"] for pin in pins if pin["agent"] == agent}
        routed = {route["model"] for preset in presets for route in preset["routes"].values()
                  if route["provider"] == agent}
        placed = {item["value"][item["field"]] for item in places if item["agent"] == agent}
        for old, target in _successors(agent, rows, ui, pinned | routed | placed):
            pair = {"agent": agent, "model": old, "target": target}
            if isinstance(dismissed, list) and pair in dismissed:
                continue
            affected = []
            for preset in presets:
                jobs = [job for job, route in preset["routes"].items()
                        if route["provider"] == agent and route["model"] == old]
                if jobs:
                    affected.append({"id": preset["id"], "name": preset["name"], "jobs": jobs})
            result.append({**pair, "pinned": old in pinned, "presets": affected,
                           "places": _boxes(item for item in places if _uses(item, agent, old))})
    return result


def move_stored(offer, places):
    """Move the chosen places config.json does not hold, and return the labels
    of the ones that could not be saved."""
    failed = []
    for item in places:
        if "save" in item and _uses(item, offer["agent"], offer["model"]):
            try:
                item["save"](offer["model"], offer["target"])
            except Exception as error:
                print("model upgrade, %s: %s" % (item["id"], error), file=sys.stderr)
                failed.append(item["label"])
    return list(dict.fromkeys(failed))


def apply(config, pins, offer, pin, preset_ids, dismiss, places=()):
    """Change just the confirmed references in the current config under its write lock.
    ``places`` holds the chosen places themselves, not their ids; the ones
    another store keeps are ``move_stored``'s."""
    agent, old, target = offer["agent"], offer["model"], offer["target"]
    ui = dict(config.get("ui", {}))
    if dismiss:
        previous = ui.get("dismissedModelUpgrades")
        ui["dismissedModelUpgrades"] = (previous if isinstance(previous, list) else []) + [
            {"agent": agent, "model": old, "target": target}]
    if pin:
        updated = []
        for entry in pins:
            if entry == {"agent": agent, "model": old}:
                entry = {"agent": agent, "model": target}
            if entry not in updated:
                updated.append(entry)
        ui["modelPins"] = updated
        ui.pop("modelFavourites", None)
    if preset_ids:
        presets = rules.read(config)["presets"]
        for preset in presets:
            if preset["id"] in preset_ids:
                for route in preset["routes"].values():
                    if route["provider"] == agent and route["model"] == old:
                        route["model"] = target
                        if not rules.valid_fast(agent, target, route.get("fast", False)):
                            route["fast"] = True
        config = rules.with_presets(config, presets)
    config = {**config, "ui": ui}
    for item in places:
        if "save" not in item and _uses(item, agent, old):
            config = _write_place(config, item, target)
    return config
