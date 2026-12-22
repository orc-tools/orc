"""Adapters for schedules created by Vaults."""
from __future__ import annotations

import webhooks

from .engine import DAYS, require


def vault_trigger(when):
    if "beforeMeeting" in when:
        return {"type": "meeting", "minutes": when["beforeMeeting"]}
    if "every" in when:
        return {"type": "every", "minutes": when["every"]}
    return {"type": "days", "days": when.get("days", DAYS), "times": [when["daily"]]}


def vault_when(trigger):
    kind = trigger["type"]
    if kind == "days":
        require(len(trigger["times"]) == 1 and trigger.get("everyWeeks", 1) == 1,
                "Choose one daily time for this vault schedule.")
        return {"daily": trigger["times"][0], "days": trigger["days"]}
    require(kind in {"meeting", "every"}, "Choose a repeating schedule for this vault.")
    return {"beforeMeeting" if kind == "meeting" else "every": trigger["minutes"]}


def vault_rules(service, store):
    for slug in service.store.slugs():
        for item in service.store.settings(slug)["automations"]:
            key = f'vault:{slug}:{item["id"]}'
            extra = store.get(key, {})
            yield {"id": key, "title": item["title"], "enabled": item["enabled"], "trigger": vault_trigger(item["when"]),
                   "actions": [{"type": "page", "vault": slug, "text": item["do"]}, *extra.get("after", [])],
                   "filters": extra.get("filters", []), "project": extra.get("project", ""),
                   "since": item.get("createdAt"), "last": item.get("lastRun"), "alert": item["alert"],
                   "notify": item["notify"], "ranFor": item.get("ranFor", [])}


def campaign_rules(service):
    if not service or not hasattr(service, "rules_for_automations"):
        return
    yield from service.rules_for_automations()


def save_vault(service, store, rule, alert):
    _, slug, identifier = rule["id"].split(":")
    first = rule["actions"][0]
    require(first["type"] == "page" and first["vault"] == slug, "Keep the original vault as the first step.")
    service.store.edit_automation(slug, {"id": identifier, "title": rule["title"], "do": first["text"],
                                         "when": vault_when(rule["trigger"]), "alert": alert},
                                  enabled=rule["enabled"], notify=rule["notify"])
    store.put(rule["id"], {"filters": rule["filters"], "after": rule["actions"][1:], "project": rule["project"]})


def previous(service, rule):
    """Runs from before Automations kept them, each with what its first block made."""
    def row(at, error, result):
        step = {"type": rule["actions"][0]["type"], "result": error or result, **({"failed": True} if error else {})}
        return {"at": at, "event": {"title": rule["title"]}, "status": "failed" if error else "ran",
                "result": step["result"], "steps": [step]}

    if rule["id"].startswith("vault:") and service:
        _, slug, identifier = rule["id"].split(":")
        for run in reversed(service.store.history(slug)):
            if run.get("source") == "automation" and (run.get("automationId") == identifier or
                    (not run.get("automationId") and run.get("title") == rule["title"])):
                yield row(run["at"], run.get("error"), run.get("reply") or "Updated vault page")
    elif rule.get("last"):
        yield row(rule["last"], rule.get("error"), "Last scheduled run")


def webhook_rules(config, store):
    """Settings and Automations share one rule. The secret stays in config.json."""
    hooks = webhooks.entries(config)
    options = store.webhook_options() if hooks else {}
    for hook in hooks:
        try:
            webhooks.validate(hook)
        except ValueError:
            continue
        key = "webhook:" + hook["id"]
        extra = options.get(key, {})
        step = {field: hook[field] for field in ("url", "header", "payload") if field in hook}
        step.update(type="webhook", auth=webhooks.mode(hook), hasSecret=bool(hook.get("secret")))
        yield {"id": key, "title": hook.get("name") or "Run webhook", "enabled": hook.get("enabled", True),
               "trigger": {"type": "lifecycle", "events": hook.get("events", list(webhooks.EVENTS)),
                           "repos": hook.get("repos", [])},
               "actions": [step, *extra.get("after", [])], "project": extra.get("project", ""), "filters": extra.get("filters", []),
               "notify": extra.get("notify", False), "model": extra.get("model", ""), "tools": extra.get("tools", "default")}


def webhook_draft(rule, step, config):
    hook = {k: step[k] for k in ("url", "header", "auth", "secret", "hasSecret", "payload") if k in step}
    hook.update(id=rule["id"].split(":", 1)[-1], name=rule["title"], enabled=rule["enabled"],
                events=rule["trigger"]["events"], repos=rule["trigger"]["repos"])
    return webhooks.resolve([hook], config)[0]


def edit_webhook(context, key, transform):
    def change(config):
        rows = webhooks.entries(config)
        old = next((h for h in rows if h.get("id") == key), None)
        new = transform(config, old)
        if old is None:
            require(new is not None, "This webhook no longer exists.")
            rows.append(new)
        elif new is None:
            rows.remove(old)
        else:
            rows[rows.index(old)] = new
        return {**config, "webhooks": rows}
    context["update_config"](change)
