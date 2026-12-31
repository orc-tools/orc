"""Explicit, per-account plugin choices. Never infer them from a local install."""
import hashlib
import re

import cloud_account

TOOLS = frozenset((
    "calendar datadog elevenlabs feedback-recording linear-conflict-checks "
    "mcp-client mcp postgres pull-requests qa-browser rex slack stay-awake"
).split())
# Keep old scopes in the shared document for older Orc versions. These moved
# into core (or follow local logins).
LEGACY_TOOLS = {"amp", "cloudflare", "reminders", "sticky-notes", "vaults"}
STORED_TOOLS = TOOLS | LEGACY_TOOLS
PREFERENCES = {"ampEmail": "amp", "linearWorkspace": "linear-conflict-checks"}
EMPTY = {"version": 1, "scopes": {}}
CONFLICT = "Changed on another computer"
NAME = re.compile(r"[\w .’'()-]{1,80}")
EMAIL = re.compile(r"[a-zA-Z0-9._%+-]{1,64}@[a-zA-Z0-9.-]{1,189}")


def valid_scope(value):
    return value in ("none", "everywhere") or (
        isinstance(value, dict) and set(value) == {"id", "name"}
        and isinstance(value["id"], str) and re.fullmatch("[a-f0-9]{32}", value["id"])
        and isinstance(value["name"], str) and NAME.fullmatch(value["name"]) and value["name"].strip())


def valid_preference(key, value):
    from run_pull_request import LINEAR_WORKSPACE_RE
    pattern = EMAIL if key == "ampEmail" else LINEAR_WORKSPACE_RE
    return isinstance(value, str) and pattern.fullmatch(value)


def validate(doc):
    if not (isinstance(doc, dict) and set(doc) <= {"version", "scopes", *PREFERENCES}
            and type(doc.get("version")) is int and doc["version"] == 1
            and isinstance(doc.get("scopes"), dict)
            and all(k in STORED_TOOLS and valid_scope(v) for k, v in doc["scopes"].items())
            and all(valid_preference(k, doc[k]) for k in PREFERENCES if k in doc)):
        raise cloud_account.CloudError("Unsupported plugin settings. Update Orc and try again.")


def fields(doc):
    return {**doc["scopes"], **{k: doc[k] for k in PREFERENCES if k in doc}}


def document(values):
    # No value means each computer keeps its own, so a cleared choice is left out.
    doc = {"version": 1, "scopes": {k: values[k] for k in STORED_TOOLS if values.get(k) is not None}}
    doc.update({k: values[k] for k in PREFERENCES if values.get(k)})
    validate(doc)
    return doc


def machine(account):
    # The local binding stays private, including across accounts on this computer.
    value = account["userId"] + ":" + account["machine"]
    return hashlib.sha256(value.encode()).hexdigest()[:32]


def status(account, record):
    values = fields(record.get("pluginBase", EMPTY))
    pending = {k: v for k, v in record.get("pluginPending", {}).items() if k not in LEGACY_TOOLS}
    values.update({key: edit["value"] for key, edit in pending.items()})
    for key in LEGACY_TOOLS:
        values.pop(key, None)
    issues = {k: v for k, v in record.get("pluginIssues", {}).items() if k not in LEGACY_TOOLS}
    if group := account.get("inventory"):
        for name in TOOLS:
            values.pop(name, None)
            pending.pop(name, None)
            issues.pop(name, None)
        for key, name in {**group.get("sharedNames", {}), **group["names"]}.items():
            if name not in TOOLS:
                continue
            change = group["pending"].get(key, {})
            scope = change.get("only") if change.get("placement") else group["rules"].get(key)
            state = change.get("state", group["base"].get(key))
            if scope:
                values[name] = {"id": scope, "name": "Computer " + scope[:6]}
            elif state:
                values[name] = "everywhere" if state == "on" else "none"
            if change:
                pending[name] = change
            reason = group.get("localIssues", {}).get(key)
            if key in group["conflicts"] and reason != "approval":
                issues[name] = CONFLICT + ". Run sync resolve to choose a state."
            elif reason:
                issues.setdefault(name, {
                    "approval": "Approve this plugin on this computer.",
                    "missing": "This plugin is missing on this computer.",
                    "unsupported": "This plugin is unavailable on this platform.",
                }.get(reason, "Check this plugin on this computer."))
    return {**document(values), "tools": sorted(TOOLS), "machine": machine(account), "pending": list(pending),
            "issues": issues, "supported": record.get("pluginSupport")}


def apply_scope(registry, key, scope, here, *, local=False):
    row, current = registry.syncable_tool(key)
    enable = runs(scope, here)
    if row["enabled"] == enable:
        return False
    if enable and not local and registry.catalog()[key][1].get("pairedSwitch") is False:
        raise ValueError("Approve this plugin on this computer before it can run.")
    if enable and not row["installed"]:
        registry.install(registry.catalog()[key][0], bundled=True, expected_revision=current)
    else:
        registry.set_enabled(key, enable, current)
    return True


def requested(data):
    """The choices a request makes: one, or several to save together as `choices`."""
    one = {"key", "value", "previous"}
    several = "choices" in data
    choices = data["choices"] if several else [{k: data[k] for k in one if k in data}]
    if (data.keys() - {"userId", "revision"} - ({"choices"} if several else one)
            or not isinstance(choices, list) or not choices
            or not all(isinstance(choice, dict) and choice.keys() == one for choice in choices)):
        raise ValueError("Check the plugin choice and try again.")
    keys = [choice["key"] for choice in choices]
    if not all(isinstance(key, str) and key in TOOLS | PREFERENCES.keys() for key in keys) or len(set(keys)) != len(keys):
        raise ValueError("Choose a bundled tool.")
    return choices


def checked(registry, current, choice, revision):
    """The value to save for one choice, once it holds against what its owner saw."""
    key, value = choice["key"], choice["value"]
    if fields(current).get(key) != choice["previous"]:
        raise ValueError("This choice changed. Check the current setting and try again.")
    if key in PREFERENCES:
        if value is not None:
            if not valid_preference(key, value) or (
                    key != "ampEmail" and not registry.syncable_tool(PREFERENCES[key])[0]["enabled"]):
                raise ValueError("Check the account or workspace and try again.")
        return value
    if value == "here":
        name = cloud_account.machine_name()
        value = {"id": current["machine"], "name": name if NAME.fullmatch(name) and name.strip() else "Computer"}
    elif value not in (None, "none", "everywhere"):
        raise ValueError("Choose where to install this plugin.")
    if type(revision) is not int:
        raise ValueError("Refresh plugins and try again.")
    # Clearing a choice changes no plugin, so it works for one this computer cannot run.
    if value is not None and registry.syncable_tool(key)[1] != revision:
        raise ValueError("Plugins changed. Check them and try again.")
    return value


def runs(scope, here):
    """Whether a tool with this choice is on for the computer `here`."""
    return scope == "everywhere" or isinstance(scope, dict) and scope["id"] == here


def edit(sync, data):
    """Save only what this host's owner just chose, against what they saw."""
    with sync.sync_lock, sync.account_lock:
        account = sync.account()
        registry = sync.owner.registry
        if not account or not registry or data.get("userId") != account["userId"]:
            raise ValueError("Check your Orc Connect account and turn on Settings sync.")
        record = sync._sync_state()
        choices = requested(data)
        if (account.get("inventoryProposal") or account.get("inventoryResumePending")) and any(
                choice["key"] in TOOLS for choice in choices):
            raise ValueError("Plugin enrollment is pending. Run sync retry before changing placement.")
        current = status(account, record)
        if current["supported"] is False:
            raise ValueError("Plugin sync is unavailable. Update Connect and retry sync.")
        # Every choice is checked before the first one changes anything.
        values = {choice["key"]: checked(registry, current, choice, data.get("revision")) for choice in choices}
        # Several together share what runs here now, so none of them can fail half way.
        if len(values) > 1 and any(
                registry.syncable_tool(key)[0]["enabled"] != runs(value, current["machine"])
                for key, value in values.items() if key in TOOLS and value is not None):
            raise ValueError("Plugins changed. Check them and try again.")
        if account.get("inventory") and any(k in TOOLS for k in values):
            import connect_inventory
            connect_inventory.placement(sync.owner, values, local=True)
            values = {k: v for k, v in values.items() if k not in TOOLS}
        base = fields(record.get("pluginBase", EMPTY))
        applied = record.setdefault("pluginApplied", {})
        pending = record.setdefault("pluginPending", {})
        changed = False
        for key, value in values.items():
            if key in TOOLS and value is not None:
                changed |= apply_scope(registry, key, value, current["machine"], local=True)
                applied[key] = value
            record.setdefault("pluginIssues", {}).pop(key, None)
            pending[key] = {"before": base.get(key), "value": value}
        sync._save_sync_state(record)
        if changed:
            sync.owner.plugins_changed()
    sync.sync()


def reconcile(sync, record):
    """Overlay explicit edits on the fresh account document, then apply accepted changes."""
    base = record.get("base") or {}
    remote = base.get("pluginSettings", EMPTY)
    validate(remote)
    values = fields(remote)
    issues = record.setdefault("pluginIssues", {})
    pending = record.setdefault("pluginPending", {})
    for legacy in (issues, pending):
        for key in LEGACY_TOOLS:
            legacy.pop(key, None)
    # Placement authority moves to the inventory before any legacy write.
    # Hold the old edits during enrollment and retire them once it succeeds.
    account = sync.account()
    inventory = account.get("inventory")
    suspended = account.get("inventoryProposal") or account.get("inventoryResumePending")
    held = {}
    for key, edit in list(pending.items()):
        if key in TOOLS and (inventory or suspended):
            if not inventory:
                held[key] = edit
            continue
        if values.get(key) not in (edit["before"], edit["value"]):
            issues[key] = CONFLICT + ". Check the new choice before trying again."
            del pending[key]
        else:
            values[key] = edit["value"]
    merged = document(values)
    if merged != remote:
        body = {**base, "pluginSettings": merged}
        saved = sync._bearer("PUT", "/v1/settings", {"revision": record["revision"], "body": body})
        revision = saved.get("revision") if isinstance(saved, dict) else None
        if type(revision) is not int or revision <= record["revision"]:
            raise cloud_account.CloudError("Could not verify the saved plugin settings. Retry sync.")
        record.update(base=body, revision=revision)
    pending.clear()
    pending.update(held)
    record["pluginBase"] = merged
    applied = record.setdefault("pluginApplied", {})
    # Nothing is asked of a plugin whose choice was cleared, so it has nothing left to fix.
    for key in [k for k in issues if values.get(k) is None and (k in TOOLS or not issues[k].startswith(CONFLICT))]:
        del issues[key]
    here = machine(sync.account())
    changed = False
    for key, value in values.items():
        if value is None or applied.get(key) == value:
            continue
        try:
            if key == "linearWorkspace":
                from run_pull_request import save_linear_workspace
                sync.owner.registry.syncable_tool(PREFERENCES[key])
                sync._write(lambda config: save_linear_workspace(config, value))
            elif key in TOOLS:
                if any(sync.account().get(k) for k in ("inventory", "inventoryProposal", "inventoryResumePending")):
                    continue
                changed |= apply_scope(sync.owner.registry, key, value, here)
        except (ValueError, OSError) as exc:
            issues[key] = str(exc)
            continue
        applied[key] = value
        if key in issues and not issues[key].startswith(CONFLICT):
            issues.pop(key)
    record["pluginApplied"] = {k: v for k, v in applied.items() if values.get(k) is not None}
    if changed:
        sync.owner.plugins_changed()
