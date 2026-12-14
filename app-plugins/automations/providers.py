"""Adapters for schedules created by Vaults."""
from __future__ import annotations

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


def save_vault(service, store, rule, alert):
    _, slug, identifier = rule["id"].split(":")
    first = rule["actions"][0]
    require(first["type"] == "page" and first["vault"] == slug, "Keep the original vault as the first step.")
    service.store.edit_automation(slug, {"id": identifier, "title": rule["title"], "do": first["text"],
                                         "when": vault_when(rule["trigger"]), "alert": alert},
                                  enabled=rule["enabled"], notify=rule["notify"])
    store.put(rule["id"], {"filters": rule["filters"], "after": rule["actions"][1:], "project": rule["project"]})


def previous(service, rule):
    if rule["id"].startswith("vault:") and service:
        _, slug, identifier = rule["id"].split(":")
        for row in reversed(service.store.history(slug)):
            if row.get("source") == "automation" and (row.get("automationId") == identifier or
                    (not row.get("automationId") and row.get("title") == rule["title"])):
                yield {"at": row["at"], "event": {"title": rule["title"]}, "status": "failed" if row.get("error") else "ran",
                       "result": row.get("error") or row.get("reply") or "Updated vault page", "steps": []}
    elif rule.get("last"):
        yield {"at": rule["last"], "event": {"title": rule["title"]}, "status": "failed" if rule.get("error") else "ran",
               "result": rule.get("error") or "Last scheduled run", "steps": []}
