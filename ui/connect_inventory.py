"""Opt-in desktop plugin replication. Only opaque identities leave this computer."""
import hashlib
import contextlib
import copy
import re
import secrets
import time

import connect_plugins
import plugin_inventory as inventory

PATH = "/v1/plugin-list"
STATES = ("on", "off", "removed")
REASONS = ("missing", "approval", "unsupported", "conflict", "blocked")


def membership_proof(state):
    # Domain-separated from the stable public machine ID and the login credential.
    return hashlib.sha256(("orc-plugin-list:" + state["userId"] + ":" + state["machine"]).encode()).hexdigest()


def enrollment(state):
    proof = membership_proof(state)
    return connect_plugins.machine(state) + "." + hashlib.sha256(proof.encode()).hexdigest()


def remember_login(saved, registry):
    """Track local choices across sign-out even before first enrollment."""
    if not saved.get("userId") and "inventoryBoundary" not in saved:
        return
    boundary = saved.setdefault("inventoryBoundary", {})
    here = connect_plugins.machine(saved) if saved.get("userId") and saved.get("machine") else ""
    boundary["pending"] = True
    actual, names = inventory.snapshot(registry, "local-boundary")
    latest = inventory.edits(registry)
    current = {names[k]: [k, v] for k, v in actual.items()}
    owners = boundary.setdefault("owners", {})
    for name in set(current) | set(latest) | set(boundary.get("actual", {})):
        if (latest.get(name) != boundary.get("edits", {}).get(name)
                or current.get(name) != boundary.get("actual", {}).get(name)):
            owners[name] = here
    boundary.update(edits=latest, actual=current)
    boundary.pop("pending", None)


def recover_boundary(state, registry):
    boundary = state.get("inventoryBoundary", {})
    if boundary.get("pending"):
        # Treat a missed sign-out snapshot as unowned until we can read it.
        remember_login({"inventoryBoundary": boundary}, registry)


def resume(state, registry=None):
    if registry and (state.get("inventoryBoundary") or state.get("suspendedInventory") or state.get("suspendedProposals")):
        try:
            recover_boundary(state, registry)
            latest = inventory.edits(registry)
            state["inventoryLoginEdits"] = state.pop("inventoryDeferredEdits", latest)
        except (ValueError, OSError):
            # Finish account sign-in independently. Leave inventory suspended
            # until its local ownership boundary can be established.
            boundary = state.get("inventoryBoundary", {})
            if not boundary.get("pending") and "edits" in boundary:
                state.setdefault("inventoryDeferredEdits", boundary["edits"].copy())
            state["inventoryResumePending"] = True
            return
    state.pop("inventoryResumePending", None)
    proposals = state.get("suspendedProposals", {})
    proposal = proposals.pop(connect_plugins.machine(state), None)
    if not proposals:
        state.pop("suspendedProposals", None)
    if proposal:
        if registry and "atSignout" in proposal:
            ignored = set(proposal.get("otherAccount", []))
            for name, edit in state["inventoryLoginEdits"].items():
                if edit != proposal["atSignout"].get(name):
                    proposal["edits"][name] = edit
                    ignored.add(name)
            proposal["otherAccount"] = sorted(ignored)
        state["inventoryProposal"] = proposal
    suspended = state.get("suspendedInventory", {})
    record = suspended.pop(connect_plugins.machine(state), None)
    if not suspended:
        state.pop("suspendedInventory", None)
    if record:
        # Never turn an unobserved edit from a suspended interval into an
        # action by the returning account, even if sign-out reads failed.
        ignored = set(record.get("otherAccount", []))
        ignored.update(name for name, editor in state.get("inventoryBoundary", {}).get("owners", {}).items()
                       if editor != connect_plugins.machine(state))
        for name, edit in state.get("inventoryLoginEdits", {}).items():
            if edit != record["seen"].get(name):
                boundary = state.get("inventoryBoundary", {})
                if (boundary.get("owners", {}).get(name) == connect_plugins.machine(state)
                        and boundary.get("edits", {}).get(name) == edit):
                    ignored.discard(name)
                    continue
                ignored.add(name)
                record["seen"][name] = edit
        record["otherAccount"] = sorted(ignored)
        state["inventory"] = record


def valid_members(ids):
    return (isinstance(ids, list) and 1 <= len(ids) <= 32
            and all(isinstance(i, str) and re.fullmatch("[a-f0-9]{32}", i) for i in ids)
            and len(set(ids)) == len(ids))


def valid_map(values, allowed):
    return isinstance(values, dict) and all(
        re.fullmatch("[a-f0-9]{64}", k) and v in allowed for k, v in values.items())


def validate(doc):
    if not (isinstance(doc, dict) and set(doc) - {"receipts", "group", "writes"} == {"version", "members", "bindings", "items", "rules", "reports"}
            and ("group" not in doc or isinstance(doc["group"], str) and re.fullmatch("[a-f0-9]{32}", doc["group"]))
            and isinstance(doc.get("receipts", {}), dict)
            and isinstance(doc.get("items"), dict) and doc.get("receipts", {}).keys() <= doc["items"].keys()
            and all(isinstance(v, str) and re.fullmatch("[a-f0-9]{32}", v)
                    for v in doc.get("receipts", {}).values())
            and type(doc["version"]) is int and doc["version"] == 1 and valid_members(doc["members"])
            and isinstance(doc.get("writes", {}), dict)
            and all(k in doc["members"] and isinstance(v, str) and re.fullmatch("[a-f0-9]{32}", v)
                    for k, v in doc.get("writes", {}).items())
            and isinstance(doc["bindings"], list) and len(doc["bindings"]) == len(doc["members"])
            and all(isinstance(k, str) and re.fullmatch("[a-f0-9]{64}", k) for k in doc["bindings"])
            and len(set(doc["bindings"])) == len(doc["bindings"])
            and len({k[:32] for k in doc["items"]}) == len(doc["items"])
            and valid_map(doc["items"], (*STATES, "inactive")) and valid_map(doc["rules"], doc["members"])
            and isinstance(doc["reports"], dict) and doc["reports"].keys() <= set(doc["members"])
            and all(isinstance(r, dict) and set(r) - {"checked", "details"} == {"actual", "issues"}
                    and ("details" not in r or isinstance(r["details"], str)
                         and len(r["details"]) == 2 * len(doc["items"])
                         and re.fullmatch("(?:[0-3][0-5])*", r["details"]))
                    and type(r.get("checked", 0)) is int and 0 <= r.get("checked", 0) < 2**53
                    and valid_map(r["actual"], STATES) and valid_map(r["issues"], REASONS)
                    for r in doc["reports"].values())):
        raise ValueError("Unsupported plugin list. Update Orc and retry.")


class SessionChanged(ValueError):
    """The old request has no authority over the current desktop."""


def exchange(owner, method, body, *, reporting=False):
    """Serialize list commands, but never keep a session lock over network I/O."""
    token, state = owner.token, owner.state
    group = state.get("inventory")
    pending = copy.deepcopy(group.get("pending")) if group else None
    lock = owner.sync.account_lock
    lock.release()
    try:
        result = owner.call(token, method, PATH, body)
    finally:
        lock.acquire()
        if (getattr(owner, "stopped", False) or token != owner.token or state is not owner.state
                or (not reporting and group and pending != group.get("pending"))):
            raise SessionChanged("Session or plugin choices changed. Retry sync.")
    return result


def read(owner):
    result = exchange(owner, "GET", None)
    if not (isinstance(result, dict) and type(result.get("revision")) is int
            and result["revision"] >= 0 and "body" in result):
        raise ValueError("Could not verify the plugin list.")
    if result["revision"] or result["body"] is not None:
        validate(result["body"])
    return result["revision"], result["body"]


class ListFull(ValueError):
    status = 413


def check_capacity(doc, *, remote=None):
    # Budget for every item becoming a removal with a receipt, plus each
    # desktop's compact report, examples, proof binding and write marker.
    count = len(doc["items"])
    # New editable rules receive receipts only after the candidate fits.
    fixed = len(fixed_rules(remote if remote is not None else doc))
    rules = max(len(doc["rules"]), fixed + len(connect_plugins.TOOLS))
    size = 1024 + 186 * count + 105 * rules + len(doc["members"]) * (1500 + 2 * count)
    if size > 262144:
        raise ListFull("Plugin list too large. Cancel new additions and retry.")


def write(owner, revision, doc, *, reporting=False, recover=False):
    validate(doc)
    if any(doc["items"].get(key) != "on" for key in doc["rules"]):
        raise ValueError("Exclusive plugins must be on at their target.")
    check_capacity(doc)
    payload = {"revision": revision, "body": doc, "proof": membership_proof(owner.state)}
    if recover:
        payload["recover"] = True
    result = exchange(owner, "PUT", payload, reporting=reporting)
    if result.get("revision") != revision + 1:
        raise ValueError("Could not confirm plugin changes.")
    return revision + 1


def local_key(names, actual, identifier):
    keys = [k for k, name in names.items() if name == identifier]
    matches = [k for k in keys if k in actual] or keys
    if len(matches) != 1:
        raise ValueError("Choose a unique local plugin.")
    return matches[0]


def previous_accounts(state, edits=None):
    login = state.get("inventoryLoginEdits")
    chosen = {name for name, edit in (edits or {}).items() if login is not None and edit != login.get(name)}
    groups = [*state.get("suspendedInventory", {}).values(), *state.get("suspendedProposals", {}).values()]
    owners = state.get("inventoryBoundary", {}).get("owners", {})
    excluded = {name for name, editor in owners.items() if name not in chosen and editor != connect_plugins.machine(state)}
    return excluded | {name for group in groups for name in (
        set(group.get("otherAccount", [])) | set(group.get("seen", {})) | set(group.get("edits", {})) | set(group.get("sharedNames", {}).values())
        | {group["names"][key] for key in group["actual"] if key in group["names"]})
        if name not in chosen and group.get("foreignEditors", {}).get(name) != connect_plugins.machine(state)}


def fixed_rules(doc):
    return {k: v for k, v in doc["rules"].items() if k not in doc.get("receipts", {})}


def fixed_here(doc, key, here):
    return doc["rules"].get(key) == here and key not in doc.get("receipts", {})


def check_exclusive_policy(registry, fixed, names):
    if not fixed:
        return
    catalog = registry.catalog()
    for key in fixed:
        name = names[key]
        if ((name in catalog and catalog[name][1].get("required"))
                or registry._always_on(name, catalog) or registry._blocked_by_policy(name, catalog)):
            raise ValueError(f"{name} cannot be exclusive under local plugin policy. Remove it from --only and retry.")


def recover_exceptions(owner, proposal, doc, data, here, actual, names, revision):
    planned = proposal["document"]
    fixed = fixed_rules(planned)
    confirmed = {local_key(names, actual, name): here for name in data.get("only", [])}
    if confirmed != fixed or any(data[k] != planned[k] or doc[k] != planned[k] for k in ("members", "bindings")):
        raise ValueError("Verify the same members and repeat enable with every pending exclusive --only package.")
    check_exclusive_policy(owner.registry, fixed, names)
    issues = inventory.health(owner.registry, owner.state["userId"])
    existing = {k[:32] for k in doc["items"]}
    for key in fixed:
        if actual.get(key) != "on" or key in issues:
            raise ValueError("Verify and enable the exclusive package locally before recovery.")
        if fixed_here(doc, key, here):
            continue
        if key[:32] in existing:
            raise ValueError("A shared package already uses this ID. Review its source and placement before joining.")
        doc["items"][key] = "on"
        doc["rules"][key] = here
    doc["reports"] = {}
    doc.setdefault("writes", {})[here] = secrets.token_hex(16)
    return write(owner, revision, doc, recover=True)


def placement_state(scope, installed):
    if scope == "none":
        return "off" if installed else "inactive"
    return "on"


def join_placements(uid, here, scopes, record):
    """Keep legacy choices intact until their owner reconciles them."""
    actual = record["actual"]
    for name, scope in (scopes or {}).items():
        key = inventory.identity(uid, name, ("app-plugins",))
        if name in record["otherAccount"] or key in record["fixed"]:
            continue
        target = record["rules"].get(key)
        state = record["base"].get(key)
        if not target and state is None and not any(
                k != key and k[:32] == key[:32] for k in actual.keys() | record["base"].keys()):
            only = scope["id"] if isinstance(scope, dict) else None
            expected = "on" if connect_plugins.runs(scope, here) else "off"
            if actual.get(key, expected) == expected and (not only or only in record["members"]):
                queue_placement(record, key, placement_state(scope, key in actual), only)
                continue
        elif target and isinstance(scope, dict) and scope["id"] == target:
            continue
        elif not target and state and scope == ("everywhere" if state == "on" else "none"):
            continue
        raise ValueError(f"Review {name} before enrollment. Its saved placement differs from the group. "
                         "Change or clear the placement in Settings and retry.")


def saved_placements(owner):
    # The account-specific local snapshot survives turning Settings sync off.
    return connect_plugins.status(owner.state, owner.sync._sync_state())["scopes"]


def seed(owner, data, here, actual, names):
    members = data.get("members")
    if not valid_members(members) or here not in members:
        raise ValueError("Specify the verified computer IDs, including this one.")
    excluded = previous_accounts(owner.state, inventory.edits(owner.registry))
    health = inventory.health(owner.registry, owner.state["userId"])
    actual = {k: v for k, v in actual.items() if names[k] not in excluded and health.get(k) != "approval"}
    doc = dict(version=1, group=secrets.token_hex(16), members=members, bindings=data["bindings"], rules={}, items=dict(actual), reports={})
    for name, scope in saved_placements(owner).items():
        if name in excluded:
            continue
        # Legacy placements refer exclusively to shipped tools. A missing
        # catalog entry is still identifiable and can await installation.
        key = inventory.identity(owner.state["userId"], name, ("app-plugins",))
        if any(k != key and names.get(k) == name for k in actual):
            continue
        expected = "on" if connect_plugins.runs(scope, here) else "off"
        if (key in actual and actual[key] != expected
                and name not in data.get("only", [])):
            raise ValueError(f"Review {name} before enrollment. Its local switch and saved placement disagree.")
        if isinstance(scope, dict):
            doc["rules"][key] = scope["id"]
            doc.setdefault("receipts", {})[key] = secrets.token_hex(16)
            doc["items"][key] = "on"
        elif scope == "everywhere":
            doc["items"][key] = "on"
        else:
            # Only an absent legacy tool with no install intent stays absent.
            doc["items"][key] = "off" if key in actual else "inactive"
    for name in data.get("only", []):
        key = local_key(names, actual, name)
        if key in health:
            raise ValueError("Verify the exclusive package locally before enrollment.")
        if actual.get(key) != "on":
            raise ValueError("Enable the exclusive plugin locally first.")
        doc["rules"][key] = here
        doc.get("receipts", {}).pop(key, None)
        doc["items"][key] = "on"
    validate(doc)
    return doc


def collect(owner, record, actual, names, edits, *, save=True, state=None):
    # Preserve the first unseen base across retries, even after a lost PUT reply.
    seen = record["seen"].copy()
    for name, edit in edits.items():
        if edit == record["seen"].get(name):
            continue
        try:
            removed = None
            if edit[1] == "removed":
                removed = inventory.removed_identity(owner.registry, (state or owner.state)["userId"], name,
                                                     record.get("verifiedSources", {}))
                for original, fingerprint in record.get("sourceHistory", {}).items():
                    if (original in record["base"] and original != removed
                            and record.get("sharedNames", {}).get(original, record["names"].get(original)) == name
                            and inventory.previously_removed(owner.registry, name, fingerprint, record["seen"].get(name))):
                        removed = original
                        break
            key = removed or local_key(names if name in names.values() else record["names"], actual, name)
        except ValueError:
            continue
        if edit[1] != "removed" and key not in actual:
            # Missing legacy code has no trustworthy source until its catalog
            # returns. Preserve the edit cursor so it is collected then.
            continue
        supplying = (edit[1] == "on" and key not in record["actual"] and key not in record["pending"]
                     and key in actual and record["base"].get(key) in ("on", "off")
                     and inventory.supplied(owner.registry, name, edit, record["seen"].get(name)))
        if not record["pending"].get(key, {}).get("only"):
            # A temporary replacement can span several offline collection ticks.
            # Keep the shared removal's original comparison point until publication.
            pending = record["pending"]
            prior = next((k for k in pending if k[:32] == key[:32]), None)
            saved = pending.get(prior, {}).get("priorRemoval")
            if prior and prior != key and prior in record["base"] and pending[prior]["state"] == "removed":
                saved = {field: pending[prior][field] for field in ("before", "receipt")}
                saved["key"] = prior
            if saved and (fingerprint := record.get("sourceHistory", {}).get(saved["key"])):
                if not inventory.previously_removed(owner.registry, name, fingerprint, None):
                    pending.get(prior, {}).pop("priorRemoval", None)
                    saved = None
            if saved and (edit[1] == "removed" or key == saved["key"]):
                key = saved["key"]
                pending[key] = dict(before=saved["before"], receipt=saved["receipt"])
                saved = None
            queue(record, key, edit[1])
            if saved:
                pending[key]["priorRemoval"] = saved
            record["pending"][key].update(supplying=supplying, edit=edit)
        record.get("foreignEditors", {}).pop(name, None)
        if name in record.get("otherAccount", []):
            record["otherAccount"].remove(name)
        seen[name] = edit
    record.update(seen=seen, names=names, actual=actual)
    if save:
        owner.save()


def queue(record, key, state):
    pending = record["pending"]
    for older in list(pending):
        if older != key and older[:32] == key[:32]:
            del pending[older]
    pending.setdefault(key, {"before": record["base"].get(key),
                             "receipt": record.get("receipts", {}).get(key)})["state"] = state
    if state == "removed":
        pending[key].pop("replace", None)
    record["conflicts"].pop(key, None)


def queue_placement(record, key, state, target):
    queue(record, key, state)
    if key in record.get("rejectedPlacements", []):
        record["rejectedPlacements"].remove(key)
    record["pending"][key].update(placement=True, choice=secrets.token_hex(16))
    previous = next((k for k, v in record["base"].items()
                     if k[:32] == key[:32] and k != key and v == "removed"), None)
    if previous and state == "on":
        record["pending"][key]["replace"] = previous
    record["pending"][key].pop("only", None)
    if target:
        record["pending"][key]["only"] = target


def placement(owner, values, *, local=False):
    """Keep old placement controls from writing competing settings."""
    record = owner.state["inventory"]
    edits = inventory.edits(owner.registry)
    actual, names = inventory.snapshot(owner.registry, owner.state["userId"])
    changes = {}
    for name, scope in values.items():
        if name not in connect_plugins.TOOLS:
            continue
        bundled = inventory.identity(owner.state["userId"], name, ("app-plugins",))
        key = bundled if bundled in names else local_key(names, actual, name)
        target = scope["id"] if isinstance(scope, dict) else None
        if key in record["fixed"] or (target and target not in record["members"]):
            raise ValueError("This computer group has fixed exceptions. Use sync status to check placement.")
        if scope is None:
            raise ValueError("You cannot clear a placement while enrolled. Choose everywhere or turn the tool off.")
        installed = key in actual or record["base"].get(key) in ("on", "off")
        changes[key] = (target, placement_state(scope, installed))
    if local:
        here = connect_plugins.machine(owner.state)
        for name, scope in values.items():
            if name in connect_plugins.TOOLS and connect_plugins.apply_scope(owner.registry, name, scope, here, local=True):
                owner.plugins_changed()
        edits = inventory.edits(owner.registry)
        actual, names = inventory.snapshot(owner.registry, owner.state["userId"])
    collect(owner, record, actual, names, edits, save=False)
    for key, (target, state) in changes.items():
        queue_placement(record, key, state, target)
    owner.save()
    owner.wake.set()


def desired(state, actual):
    if state == "inactive":
        return "removed" if actual == "removed" else "off"
    return state


def merge(record, doc, here, actual):
    items = doc["items"]
    items.update(dict.fromkeys(doc["rules"], "on"))
    validate(doc)
    sources = {k[:32]: k for k in items}

    def mismatch(key):
        return sources.get(key[:32], key) != key

    for stale, state in list(record["conflicts"].items()):
        # Matching switch states cannot establish ownership after an account change.
        if record.get("sharedNames", {}).get(stale, record["names"].get(stale)) in record.get("otherAccount", []):
            continue
        accepted = sources.get(stale[:32])
        rejected = record.get("rejected", {}).get(stale, {})
        settled = (accepted == stale and state == items[stale]
                   and desired(state, actual.get(stale, "removed")) == actual.get(stale, "removed")
                   and (not rejected.get("placement") or rejected.get("only") == doc["rules"].get(stale))
                   and doc["rules"].get(stale, here) == here)
        if settled or (stale not in actual and accepted != stale and accepted in actual and (actual[accepted] == items[accepted] or accepted in record["pending"])):
            record["conflicts"].pop(stale)
    initial = record.get("initial", {}).copy() if record["joining"] else {}
    if record["joining"]:
        for key in actual.keys() - record["base"].keys() - record["pending"].keys():
            if key not in record.get("attempted", {}):
                initial.setdefault(key, actual[key])
    for key, original in initial.items():
        if record["names"].get(key) in record.get("otherAccount", []):
            continue
        if (key in items and key not in doc["rules"]
                and original != desired(record["base"].get(key, items[key]), original)):
            current = actual.get(key, "removed")
            if current != desired(items[key], current):
                record["conflicts"][key] = current
                record.get("verificationOnly", set()).discard(key)
    for key, state in actual.items():
        if key in record.get("retired", ()) and key not in record["pending"]:
            continue
        if key in doc["rules"] or record["names"].get(key) in record.get("otherAccount", []):
            continue
        if mismatch(key):
            record["conflicts"][key] = state
        elif (key in items and key not in record["base"] and key not in record["pending"]
              and key in record.get("attempted", {}) and doc.get("writes", {}).get(here) != record.get("attemptId")
              and state != desired(items[key], state)):
            record["conflicts"][key] = state
        elif key not in items and key not in record["pending"] and key not in record["base"] and key not in record["conflicts"]:
            items[key] = state
            sources[key[:32]] = key
    for key, change in record["pending"].items():
        name = record.get("sharedNames", {}).get(key, record["names"].get(key))
        if name in record.get("otherAccount", []):
            record["conflicts"][key] = change["state"]
            continue
        if key in doc["rules"]:
            same_rule = record["rules"].get(key) == doc["rules"][key]
            if (change.get("placement") and same_rule and key not in record["fixed"]
                    and change.get("receipt") == doc.get("receipts", {}).get(key)):
                if not change.get("only"):
                    del doc["rules"][key]
            else:
                if (change.get("placement") and change.get("only") != doc["rules"][key]
                        or not same_rule and not change.get("placement")
                        and change["state"] != ("on" if doc["rules"][key] == here else "removed")):
                    record["conflicts"][key] = change["state"]
                continue
        if record["joining"] and key in record["conflicts"] and not change.get("replace"):
            record["conflicts"][key] = change["state"]
            continue
        if (change["state"] == "removed" and key not in items and not mismatch(key)
                and change["before"] in (None, "removed")):
            # An unpublished addition cancelled offline needs no shared tombstone.
            continue
        if change["before"] == "removed" and key not in items and not mismatch(key):
            # A peer compacted an acknowledged removal while this device was offline.
            change = {**change, "before": None, "receipt": None}
        if (change.get("supplying") and not change.get("placement")
                and doc.get("receipts", {}).get(key) == change.get("receipt")
                and items.get(key) == change["before"]):
            continue
        if (doc.get("receipts", {}).get(key) != change.get("receipt")
                and (items.get(key) != change["state"] or change.get("only"))):
            record["conflicts"][key] = change["state"]
            continue
        replaced = change.get("replace")
        if (replaced and sources.get(key[:32]) == replaced and replaced not in doc["rules"]
                and items.get(replaced) == change.get("source", {}).get("state", record["base"].get(replaced))
                and doc.get("receipts", {}).get(replaced) == change.get("source", {}).get("receipt", record.get("receipts", {}).get(replaced))
                and items.get(key) in (change["before"], change["state"])):
            del items[replaced]
            sources[key[:32]] = key
            record["conflicts"].pop(key, None)
        if not mismatch(key) and items.get(key) in (change["before"], change["state"]):
            items[key] = change["state"]
            sources[key[:32]] = key
            if change.get("only"):
                doc["rules"][key] = change["only"]
        else:
            record["conflicts"][key] = change["state"]



def visible(record, names, values):
    excluded = set(record.get("otherAccount", []))
    return {k: v for k, v in values.items() if names.get(k) not in excluded}


def enforce_exclusions(owner, record, here, uid, actual, names, edits, *, error=None):
    """An unreachable service cannot waive a saved local exclusion."""
    rules = record.get("observedRules", record["rules"]).copy()
    denied = getattr(error, "status", 0) in (401, 403)
    if denied:
        # A denied request can neither authorize an install nor lift a local exclusion.
        rules = {k: target for k, target in rules.items() if target != here}
    uncertain = denied or record.get("stalePlacement", False)
    # A rejected write casts doubt on pending moves, not the last verified rules.
    for key, choice in record["pending"].items():
        if (not uncertain and choice.get("placement") and key not in record["fixed"]
                and key not in record.get("rejectedPlacements", [])):
            rules.pop(key, None)
            if choice.get("only"):
                rules[key] = choice["only"]
    excluded = {k for k, target in rules.items() if target != here}
    targets = {k: "on" for k, target in rules.items() if target == here}
    targets.update({key: "removed" for key in actual if key in excluded})
    for key in actual:
        if key not in excluded and any(other[:32] == key[:32] for other in excluded):
            record.setdefault("localIssues", {})[key] = "conflict"
    for key, state in visible(record, names, targets).items():
        state = desired(state, actual.get(key, "removed"))
        if actual.get(key, "removed") == state:
            continue
        reason = inventory.apply(owner.registry, uid, key, state, expected_edits=edits)
        if reason:
            record.setdefault("localIssues", {})[key] = reason
        else:
            owner.plugins_changed()
    owner.save()


def expand_report(report, items):
    details = report.pop("details", "")
    if details:
        for i, key in enumerate(sorted(items)):
            value, issue = map(int, details[2*i:2*i+2])
            if value:
                report["actual"][key] = STATES[value - 1]
            if issue:
                report["issues"][key] = REASONS[issue - 1]


def retire_removals(remote, doc):
    # Each difference report covers the same revision. Another plugin awaiting
    # approval must not prevent an acknowledged removal from being retired.
    removed = {k for k, value in remote["items"].items() if value == "removed"}
    if len(removed) < 64:
        try:
            check_capacity(doc, remote=remote)
            return
        except ListFull:
            pass  # Reclaim even a single confirmed removal under pressure.
    if not removed or remote["reports"].keys() != set(remote["members"]):
        return
    for report in copy.deepcopy(remote["reports"]).values():
        if not 0 <= int(time.time()) - report.get("checked", 0) < 360:
            return
        expand_report(report, remote["items"])
        disputed = {k[:32] for k in (*report["actual"], *report["issues"])}
        removed = {k for k in removed if k[:32] not in disputed}
    for key in removed:
        if doc["items"].get(key) == "removed":
            del doc["items"][key]


def withdraw(owner, record, here, revision, doc, report):
    # A peer can confirm in the same window. Rebase only our withdrawal,
    # and never remove a newer report or write across enrollment changes.
    for attempt in range(3):
        if not doc or doc.get("group") != record.get("group") or doc["reports"].get(here) != report:
            break
        del doc["reports"][here]
        try:
            write(owner, revision, doc)
            break
        except ValueError as error:
            if getattr(error, "status", 0) != 409 or attempt == 2:
                raise
            revision, doc = read(owner)


def reconcile(owner, record, here, uid, actual, names, edits, *, verified=None, compact=True):
    collect(owner, record, actual, names, edits)
    for key, name in record.get("sharedNames", {}).items():
        if name in record.get("otherAccount", []) and key in record["base"]:
            record["conflicts"].setdefault(key, actual.get(key, "removed"))
    try:
        revision, remote = verified or read(owner)
    except SessionChanged:
        raise
    except (ValueError, OSError) as error:
        enforce_exclusions(owner, record, here, uid, actual, names, edits, error=error)
        raise
    if (not remote or remote.get("group") != record.get("group") or revision < record["revision"] or remote["members"] != record["members"] or remote["bindings"] != record["bindings"]
            or not record["fixed"].items() <= fixed_rules(remote).items() or here not in remote["members"]):
        enforce_exclusions(owner, record, here, uid, actual, names, edits)
        raise ValueError("Plugin group changed. Check membership and exceptions before rejoining.")
    record["fixed"] = fixed_rules(remote)
    advanced = revision != record["revision"]
    if advanced:
        # Never show reports for the old base if applying this revision fails.
        record["reports"] = {}
    # Persist verified placements even if the registry changed during the read.
    # Keep the merge base intact for detecting competing placement edits.
    stale = record.pop("stalePlacement", False)
    if advanced or stale or remote["rules"] != record.get("observedRules", record["rules"]):
        record["observedRules"] = remote["rules"]
        owner.save()
    if inventory.edits(owner.registry) != edits or inventory.snapshot(owner.registry, uid) != (actual, names):
        raise ValueError("Plugins changed during sync. Retry to compare the new changes.")
    for key, attempted in record.get("attempted", {}).items():
        accepted = remote.get("writes", {}).get(here) == record.get("attemptId")
        if accepted:
            record.get("initial", {}).pop(key, None)
        if (accepted
                and key in record["pending"] and record["pending"][key] == record.get("sent", {}).get(key)):
            del record["pending"][key]
            continue
        if (key in record["pending"] and remote["items"].get(key) == attempted
                and remote.get("receipts", {}).get(key) == record.get("attemptId")):
            record["pending"][key].update(before=attempted, receipt=record.get("attemptId"))
            if key in remote["rules"]:
                record["rules"][key] = remote["rules"][key]
            else:
                record["rules"].pop(key, None)
    doc = copy.deepcopy(remote)
    candidate = {**record, "conflicts": record["conflicts"].copy()}
    health = visible(record, names, inventory.health(owner.registry, uid))
    unverified = {k for k, reason in health.items() if reason == "approval"}
    candidate["pending"] = {k: v for k, v in record["pending"].items() if k not in unverified}
    starting = record.setdefault("verificationInitial", {})
    if record["joining"]:
        for key in unverified & record["initial"].keys():
            starting.setdefault(key, record["initial"][key])
    other_account = record.get("otherAccount", [])
    visible_actual = visible(record, names, actual)
    for key in record.get("awaitingVerification", []):
        if ((names.get(key) or record.get("sharedNames", {}).get(key)) in other_account
                or any(k[:32] == key[:32] and names.get(k) in other_account for k in actual)):
            if key not in remote["items"] and key not in record["pending"]:
                candidate["conflicts"].pop(key, None)
            starting.pop(key, None)
            continue
        if key not in unverified:
            verified = next((k for k in visible_actual if k[:32] == key[:32] and k not in unverified), None)
            if verified:
                candidate["conflicts"].pop(key, None)
                original = starting.pop(key, None)
                if (original and verified in remote["items"] and verified not in remote["rules"]
                        and original != desired(remote["items"][verified], original)
                        and actual[verified] != desired(remote["items"][verified], actual[verified])):
                    candidate["conflicts"][verified] = actual[verified]
                if verified != key and key in candidate["pending"]:
                    change = candidate["pending"].pop(key)
                    if verified in remote["items"]:
                        candidate["conflicts"][verified] = change["state"]
    verification_only = unverified - (candidate["conflicts"].keys() - set(record.get("awaitingVerification", ())))
    candidate["verificationOnly"] = verification_only
    for key in unverified:
        if key in actual:
            candidate["conflicts"].setdefault(key, actual[key])
    merge(candidate, doc, here, actual)
    # Disagreements are based on the verified read. A failed unrelated
    # publication must not erase them when it replaces our attempt marker.
    record["awaitingVerification"] = sorted(verification_only)
    record["conflicts"] = candidate["conflicts"].copy()
    # Resolution accepts exactly the competing revision the user saw, even
    # when unrelated writes failed before the complete base advanced.
    sources = {k[:32]: k for k in remote["items"]}
    old_sources = record.get("disputedSources", {})
    old_disputes = record.get("disputedBase", {})
    record["disputedSources"] = {k: dict(key=s, state=remote["items"][s],
                                          receipt=remote.get("receipts", {}).get(s), target=remote["rules"].get(s))
                                  for k in record["conflicts"] if (s := sources.get(k[:32])) and s != k}
    record["disputedBase"] = {k: dict(before=remote["items"].get(k),
                                      receipt=remote.get("receipts", {}).get(k),
                                      target=remote["rules"].get(k))
                               for k in record["conflicts"]}
    changed_disputes = set(record.get("changedDisputes", ()))
    for k in record["conflicts"]:
        if k in old_disputes and (old_disputes[k] != record["disputedBase"][k]
                                  or old_sources.get(k) != record["disputedSources"].get(k)):
            changed_disputes.add(k)
        if k in record["pending"]:
            record.setdefault("rejected", {})[k] = copy.deepcopy(record["pending"][k])
    record["changedDisputes"] = sorted(changed_disputes.intersection(record["conflicts"]))
    record["rejectedPlacements"] = [k for k in candidate["conflicts"] if record["pending"].get(k, {}).get("placement")]
    owner.save()
    if compact:
        retire_removals(remote, doc)
    deferred = set()
    try:
        check_capacity(doc, remote=remote)
    except ListFull:
        # An addition must not block applying and acknowledging the removals
        # which will make space for it. Retry the addition after confirmation.
        existing = {k[:32] for k in remote["items"]}
        additions = {}
        for key in list(doc["items"]):
            if key[:32] not in existing or (key in doc["rules"] and key not in remote["rules"] and key in remote["items"]):
                additions[key] = doc["items"][key], doc["rules"].get(key)

        def defer(key):
            doc["rules"].pop(key, None)
            if key in remote["items"]:
                doc["items"][key] = remote["items"][key]
            else:
                del doc["items"][key]

        for key in additions:
            defer(key)
        check_capacity(doc, remote=remote)
        for key in sorted(additions):
            state, target = additions[key]
            doc["items"][key] = state
            if target:
                doc["rules"][key] = target
            try:
                check_capacity(doc, remote=remote)
            except ListFull:
                defer(key)
                deferred.add(key)
    if doc != remote:
        # Invalidate every acknowledgment atomically, even on an on/off/on round trip.
        doc["reports"] = {}
        record["reports"] = {}
        record["attemptId"] = secrets.token_hex(16)
        doc.setdefault("writes", {})[here] = record["attemptId"]
        doc["receipts"] = {k: v for k, v in remote.get("receipts", {}).items() if k in doc["items"]}
        for key, state in doc["items"].items():
            if key not in record["fixed"] and (state != remote["items"].get(key) or doc["rules"].get(key) != remote["rules"].get(key)):
                doc["receipts"][key] = record["attemptId"]
        record["attempted"] = {k: doc["items"][k] for k, receipt in doc["receipts"].items()
                               if receipt == record["attemptId"]}
        record["sent"] = {k: copy.deepcopy(v) for k, v in record["pending"].items()
                          if k in record["attempted"] and k not in candidate["conflicts"]}
        owner.save()
        try:
            revision = write(owner, revision, doc)
        except SessionChanged:
            raise
        except (ValueError, OSError) as error:
            if compact and getattr(error, "status", 0) == 412:
                # The server clock rejected retirement. Recalculate capacity
                # with removals retained and publish unrelated edits once.
                record["attempted"] = {}
                owner.save()
                return reconcile(owner, record, here, uid, actual, names, edits, compact=False)
            if getattr(error, "status", 0) == 409:
                record["stalePlacement"] = True
                owner.save()
            enforce_exclusions(owner, record, here, uid, actual, names, edits, error=error)
            if 400 <= getattr(error, "status", 0) < 500:
                record["attempted"] = {k: v for k, v in record["attempted"].items()
                                       if k not in record["pending"] and k not in remote["items"]}
                owner.save()
            raise
    if doc["rules"] != record.get("observedRules", record["rules"]):
        record["observedRules"] = doc["rules"]
        owner.save()
    issues = dict.fromkeys(candidate["conflicts"], "conflict")
    issues.update(dict.fromkeys(deferred, "blocked"))
    changed = False
    # Remember compacted removals locally so defaults cannot resurrect them.
    retired = set(record.get("retired", ()))
    retired.update(k for k, v in record["base"].items() if v == "removed")
    retired.difference_update(doc["items"])
    record["retired"] = sorted(retired)
    targets = dict(doc["items"])
    targets.update(dict.fromkeys(retired.intersection(actual) - deferred, "removed"))
    disputed = {k[:32] for k in candidate["conflicts"]}
    for key, state in visible(record, names, targets).items():
        # Turning code off needs no approval. A competing local edit still wins a review.
        can_disable = (key in verification_only and key not in record["pending"]
                       and actual.get(key) == "on" and state in ("off", "inactive"))
        if key[:32] in disputed and key not in doc["rules"] and not can_disable:
            continue
        if doc["rules"].get(key, here) != here:
            state = "removed"
        state = desired(state, actual.get(key, "removed"))
        if actual.get(key, "removed") == state:
            continue
        if inventory.edits(owner.registry) != edits:
            break
        reason = inventory.apply(owner.registry, uid, key, state, expected_edits=edits)
        if reason:
            issues[key] = reason
        else:
            changed = True
    if changed:
        owner.plugins_changed()
    actual, names = inventory.snapshot(owner.registry, uid)
    issues.update(visible(record, names, inventory.health(owner.registry, uid)))
    if inventory.edits(owner.registry) != edits:
        raise ValueError("Local edits are waiting for the next plugin sync.")
    rejected = {key: record["pending"].get(key, record.get("rejected", {}).get(key, {}))
                for key in candidate["conflicts"]}
    shared_names = {**record.get("sharedNames", {}), **names}
    record.setdefault("sourceHistory", {}).update(inventory.source_history(owner.registry, uid))
    record.setdefault("verifiedSources", {}).update(inventory.verified_sources(owner.registry, uid, actual))
    record["sharedNames"] = {k: shared_names[k] for k in doc["items"] if k in shared_names}
    pending = {k: v for k, v in record["pending"].items() if k in deferred or k in unverified}
    record.update(rejected=rejected, base=doc["items"], rules=doc["rules"], receipts=doc.get("receipts", {}),
                  pending=pending, joining=False, initial={}, conflicts=candidate["conflicts"],
                  revision=revision, localIssues=issues, reports=copy.deepcopy(doc["reports"]), actual=actual, names=names, attempted={})
    if edits != record["seen"]:
        # An edit without a verified catalog identity cannot appear in a report yet.
        previous = record["reports"].pop(here, None)
        record["error"] = None
        owner.save()
        if previous is not None:
            withdraw(owner, record, here, revision, doc, previous)
        return
    owner.save()
    report = dict(actual=visible(record, names, actual), issues=visible(record, names, issues))
    # Report only an already shared identity when another login owns the local copy.
    hidden = {k[:32] for k in actual.keys() - report["actual"].keys()}
    hidden.update(k[:32] for k, name in record["sharedNames"].items() if name in record.get("otherAccount", []))
    for key in doc["items"]:
        if key[:32] in hidden:
            report["issues"][key] = "blocked"
    # Every desired change clears all reports. A fresh empty difference map
    # confirms every item, even for a list too large to repeat per desktop.
    observed = report["actual"]
    differences = {}
    for key, state in doc["items"].items():
        if key[:32] in hidden:
            continue
        value = observed.get(key, "removed")
        expected = desired(state, value) if doc["rules"].get(key, here) == here else "removed"
        if value != expected:
            differences[key] = value
    # Keep same-name disputes attached to the shared source even when
    # alternate-source examples must be abbreviated on the wire.
    disputed_names = {k[:32] for k in report["issues"]}
    for key in doc["items"]:
        if key[:32] in disputed_names:
            report["issues"].setdefault(key, "conflict")
    for key in observed.keys() - doc["items"].keys():
        report["issues"].setdefault(key, "blocked")
    report["actual"] = differences
    if len(differences) + len(report["issues"]) > 12:
        # Two digits per shared key in canonical order keep every shared reason.
        report["details"] = "".join(
            str((None, *STATES).index(differences.get(k))) +
            str((None, *REASONS).index(report["issues"].get(k))) for k in sorted(doc["items"]))
        report["actual"] = {}
        report["issues"] = {k: v for k, v in report["issues"].items() if k not in doc["items"]}
        if len(report["issues"]) > 12:
            examples = {v: k for k, v in report["issues"].items()}
            report["issues"] = {k: v for v, k in examples.items()}
    pending_at_report = copy.deepcopy(record["pending"])
    previous = doc["reports"].get(here, {}).get("checked", 0)
    now = int(time.time())
    report["checked"] = previous if 0 <= now - previous < 90 else now
    lost_report = None
    if doc["reports"].get(here) != report:
        doc["reports"][here] = report
        try:
            revision = write(owner, revision, doc, reporting=True)
        except SessionChanged:
            raise
        except (ValueError, OSError) as error:
            if getattr(error, "status", 0) in (401, 403):
                raise
            lost_report = error
    latest = inventory.edits(owner.registry)
    if pending_at_report != record["pending"] or latest != edits or inventory.snapshot(owner.registry, uid) != (actual, names):
        actual, names = inventory.snapshot(owner.registry, uid)
        collect(owner, record, actual, names, latest)
        if lost_report:
            revision, doc = read(owner)
        withdraw(owner, record, here, revision, doc, report)
        raise ValueError("Plugins changed during confirmation. Retry to publish the new edits.")
    if lost_report:
        raise lost_report
    record.update(revision=revision, actual=actual, names=names, reports=doc["reports"], error=None)
    owner.save()


def command(owner, data):
    with getattr(owner, "inventory_lock", contextlib.nullcontext()), owner.sync.account_lock:
        if getattr(owner, "stopped", False) or not owner.token or not owner.registry or not owner.state.get("userId"):
            raise ValueError("Sign in on this desktop first.")
        if owner.state.get("inventoryResumePending"):
            resume(owner.state, owner.registry)
            if owner.state.get("inventoryResumePending"):
                raise ValueError("Waiting for the local plugin registry. Retry later.")
            owner.save()
        uid = owner.state["userId"]
        here = connect_plugins.machine(owner.state)
        action = data.get("action")
        verified = None
        record = owner.state.get("inventory")
        proposal = owner.state.get("inventoryProposal")
        recovering = action == "retry" and not record and proposal and not proposal.get("paused")
        if recovering:
            planned = proposal["document"]
            data = dict(members=[m + "." + b for m, b in zip(planned["members"], planned["bindings"])])
            action = "enable"
        if action == "pause" and proposal:
            proposal["paused"] = True
            owner.save()
        if action == "pause" and record:
            record["paused"] = True
            record["reports"].pop(here, None)
            owner.save()
            try:
                revision, current = read(owner)
                if current and here in current["reports"]:
                    withdraw(owner, record, here, revision, current, current["reports"][here])
            except SessionChanged:
                raise
            except (ValueError, OSError):
                record["error"] = "Paused locally. Last confirmation may remain until expiry."
                owner.save()
        edits = inventory.edits(owner.registry)
        actual, names = inventory.snapshot(owner.registry, uid)
        if action == "preview":
            return dict(machine=here, enrollment=enrollment(owner.state), actual=actual, names=names)
        if action == "enable":
            recover_boundary(owner.state, owner.registry)
            codes = data.get("members")
            if not (isinstance(codes, list) and enrollment(owner.state) in codes and all(
                    isinstance(c, str) and re.fullmatch("[a-f0-9]{32}[.][a-f0-9]{64}", c) for c in codes)):
                raise ValueError("Use each desktop's enrollment code from sync preview.")
            data = dict(data, members=[c[:32] for c in codes], bindings=[c[33:] for c in codes])
            if record:
                if data.get("members") != record["members"] or data["bindings"] != record["bindings"]:
                    raise ValueError("Use the original membership order to resume.")
                for name in data.get("only", []):
                    if record["fixed"].get(local_key(names, actual, name)) != here:
                        raise ValueError("The exclusive rule does not match this computer.")
                record["paused"] = False
            else:
                old_scopes = saved_placements(owner)
                try:
                    revision, doc = read(owner)
                except SessionChanged:
                    raise
                except (OSError, ValueError) as error:
                    if proposal and not proposal.get("paused"):
                        planned = proposal["document"]
                        fixed = fixed_rules(planned)
                        enforce_exclusions(owner, dict(rules=planned["rules"], fixed=fixed, pending={},
                                                      otherAccount=proposal.get("otherAccount", [])),
                                           here, uid, actual, names, edits, error=error)
                    raise
                if inventory.edits(owner.registry) != edits or inventory.snapshot(owner.registry, uid) != (actual, names):
                    raise ValueError("Plugins changed during enrollment. Preview again before enabling.")
                current_scopes = saved_placements(owner)
                if old_scopes != current_scopes:
                    raise ValueError("Placement changed during enrollment. Review and retry.")
                if recovering and doc and doc.get("group") != planned["group"]:
                    raise ValueError("A different group exists. Verify membership before enabling.")
                if proposal and doc and not fixed_rules(proposal["document"]).items() <= fixed_rules(doc).items():
                    revision = recover_exceptions(owner, proposal, doc, data, here, actual, names, revision)
                if doc is None:
                    if proposal:
                        doc = proposal["document"]
                        if data["members"] != doc["members"] or data["bindings"] != doc["bindings"]:
                            raise ValueError("Use the original enrollment codes to retry.")
                        for name in data.get("only", []):
                            if not fixed_here(doc, local_key(names, actual, name), here):
                                raise ValueError("The pending exclusive rule does not match this computer.")
                        fixed = fixed_rules(doc)
                        checks = dict(rules=fixed, fixed=fixed, pending={}, otherAccount=proposal.get("otherAccount", []))
                        enforce_exclusions(owner, checks, here, uid, actual, names, edits)
                        actual, names = inventory.snapshot(owner.registry, uid)
                        issues = {**inventory.health(owner.registry, uid), **checks.get("localIssues", {})}
                        proposal["issues"] = {k: issues.get(k, "missing") for k in fixed
                                              if actual.get(k) != "on" or k in issues}
                        if proposal["issues"] or inventory.edits(owner.registry) != edits:
                            owner.save()
                            raise ValueError("Enrollment pending. Check the exclusive package and retry.")
                        # The initial request never committed. Fold intervening
                        # choices into its first publication, retaining exceptions.
                        for k in list(doc["items"]):
                            name = proposal["names"].get(k)
                            if issues.get(k) == "approval" and k not in doc["rules"]:
                                del doc["items"][k]
                                doc.get("receipts", {}).pop(k, None)
                                continue
                            if k in doc["rules"] or name in proposal.get("otherAccount", []):
                                continue
                            if name in edits and edits[name] != proposal["edits"].get(name):
                                replacement = next((other for other in actual if names.get(other) == name), None)
                                if replacement and replacement != k:
                                    # Nothing was published, so no peer saw the old
                                    # source. Start from the user's new source.
                                    del doc["items"][k]
                                    doc.get("receipts", {}).pop(k, None)
                                    if issues.get(replacement) == "approval":
                                        continue
                                    doc["items"][replacement] = actual[replacement]
                                    proposal["names"][replacement] = name
                                elif not replacement:
                                    # Neither the original nor a replacement was
                                    # ever shared. Absence cannot instruct peers.
                                    del doc["items"][k]
                                    doc.get("receipts", {}).pop(k, None)
                                else:
                                    doc["items"][k] = actual[k]
                                proposal["edits"][name] = edits[name]
                                proposal["actual"].pop(k, None)
                                if replacement:
                                    proposal["actual"][replacement] = actual[replacement]
                    else:
                        doc = seed(owner, data, here, actual, names)
                        proposal = dict(actual=actual, names=names, edits=edits, document=doc)
                    check_exclusive_policy(owner.registry, fixed_rules(doc), names)
                    proposal.pop("paused", None)
                    owner.state["inventoryProposal"] = proposal
                    owner.save()
                    try:
                        revision = write(owner, revision, doc)
                    except SessionChanged:
                        raise
                    except (OSError, ValueError) as error:
                        status = getattr(error, "status", 0)
                        if status == 413 or (status == 409 and not fixed_rules(doc)):
                            owner.state.pop("inventoryProposal", None)
                            owner.save()
                        else:
                            enforce_exclusions(owner, dict(rules=doc["rules"], fixed=fixed_rules(doc), pending={},
                                                           otherAccount=proposal.get("otherAccount", [])),
                                               here, uid, actual, names, edits, error=error)
                        raise
                baseline = doc
                ignored = previous_accounts(owner.state, edits)
                # Recognizing an absent public package does not confer ownership.
                # Retain isolation for installed copies and alternative sources.
                public = {name for k, name in names.items() if k == inventory.identity(uid, name, ("app-plugins",))}
                protected = {name for k, name in names.items()
                             if k in actual or k != inventory.identity(uid, name, ("app-plugins",))}
                unowned = {name for name, editor in owner.state.get("inventoryBoundary", {}).get("owners", {}).items()
                           if not editor}
                ignored -= public - protected - unowned
                founding = proposal and proposal["document"]["group"] == doc.get("group")
                if founding:
                    actual, names, edits = proposal["actual"], proposal["names"], proposal["edits"]
                    baseline = proposal["document"]
                    ignored.update(proposal.get("otherAccount", []))
                if here not in doc["members"] or doc["members"] != data.get("members") or data["bindings"] != doc["bindings"]:
                    raise ValueError("Verify the plugin group on this computer.")
                for name in data.get("only", []):
                    if not fixed_here(doc, local_key(names, actual, name), here):
                        raise ValueError("The exclusive rule does not match this computer.")
                # Fixed rules have no editable placement receipt.
                fixed = fixed_rules(doc)
                record = dict(otherAccount=sorted(ignored), group=doc.get("group"), bindings=doc["bindings"], fixed=fixed, members=doc["members"], rules=doc["rules"], base=baseline["items"],
                              actual=actual, names=names, seen=edits, revision=revision, receipts=baseline.get("receipts", {}),
                              initial={} if founding else actual.copy(), pending={}, conflicts={}, reports={}, joining=True, paused=False)
                if not founding:
                    join_placements(uid, here, current_scopes, record)
                record["sourceHistory"] = inventory.source_history(owner.registry, uid)
                record["verifiedSources"] = inventory.verified_sources(owner.registry, uid, actual)
                owner.state["inventory"] = record
                owner.state.pop("inventoryProposal", None)
                edits = inventory.edits(owner.registry)
                actual, names = inventory.snapshot(owner.registry, uid)
            owner.save()
        elif action == "resolve" and record:
            if inventory.health(owner.registry, uid).get(data.get("key")) == "approval":
                raise ValueError("Verify the local package before resolving its source.")
            if record["paused"]:
                raise ValueError("Resume plugin sync before resolving conflicts.")
            key = data.get("key")
            if key not in record["conflicts"] or data.get("choice") not in ("local", "shared"):
                raise ValueError("Choose a conflict and local or shared.")
            if key in record.get("changedDisputes", ()):
                raise ValueError("The shared choice changed. Check sync status before resolving.")
            state = record["conflicts"][key]
            # This decision supersedes earlier edits for this identity alone.
            name = names.get(key) or record.get("sharedNames", {}).get(key)
            other = next((k for k in record["base"] if k != key and k[:32] == key[:32]), None)
            source = record.get("disputedSources", {}).get(key)
            if source:
                other = source["key"]
            if name in edits and edits[name] != record["seen"].get(name):
                removed = (inventory.removed_identity(owner.registry, uid, name, record.get("verifiedSources", {}))
                           if edits[name][1] == "removed" else None)
                if (removed and removed != key) or any(k != key and k[:32] == key[:32] for k in actual):
                    raise ValueError("The local source changed. Retry sync before resolving.")
            if data["choice"] == "local":
                if key in record["fixed"]:
                    raise ValueError("Accept the existing exclusive rule with sync resolve KEY shared.")
                if other and (other in record["rules"] or key not in actual or source and source["target"]):
                    raise ValueError("An exclusive or missing source cannot replace the shared package.")
                choice = record.get("rejected", {}).get(key, {})
                if name in edits and edits[name] != record["seen"].get(name):
                    state = edits[name][1]
                    if state != "on":
                        choice = {}
                disputed = record.get("disputedBase", {}).get(key)
                if (disputed or {}).get("target", record["rules"].get(key)) and not choice.get("placement"):
                    raise ValueError("The current switch cannot override an exclusive rule. Choose a placement or accept shared.")
                record["pending"].pop(key, None)
                queue(record, key, state)
                if disputed:
                    record["pending"][key].update(before=disputed["before"], receipt=disputed["receipt"])
                    if disputed["target"]:
                        record["rules"][key] = disputed["target"]
                    else:
                        record["rules"].pop(key, None)
                if choice.get("placement"):
                    record["pending"][key]["placement"] = True
                    if choice.get("only"):
                        record["pending"][key]["only"] = choice["only"]
                if other:
                    record["pending"][key]["replace"] = other
                    if source:
                        record["pending"][key]["source"] = source
            else:
                disputed = record.get("disputedBase", {}).get(key)
                if not other and disputed:
                    revision, current = read(owner)
                    verified = (revision, current)
                    if (not current or current.get("group") != record.get("group") or revision < record["revision"]
                            or current["members"] != record["members"] or current["bindings"] != record["bindings"]
                            or current["items"].get(key) != disputed["before"]
                            or current.get("receipts", {}).get(key) != disputed["receipt"]
                            or current["rules"].get(key) != disputed["target"]
                            or inventory.edits(owner.registry) != edits):
                        raise ValueError("The shared choice changed. Retry sync before resolving.")
                    if disputed["before"] is not None:
                        record["base"][key] = disputed["before"]
                        if disputed["receipt"]:
                            record["receipts"][key] = disputed["receipt"]
                        else:
                            record["receipts"].pop(key, None)
                if other:
                    revision, current = read(owner)
                    verified = (revision, current)
                    if (not current or current.get("group") != record.get("group") or revision < record["revision"]
                            or current["members"] != record["members"] or current["bindings"] != record["bindings"]
                            or current["items"].get(other) != (source["state"] if source else record["base"][other])
                            or current["rules"].get(other) != (source["target"] if source else record["rules"].get(other))
                            or source and current.get("receipts", {}).get(other) != source["receipt"]
                            or inventory.edits(owner.registry) != edits):
                        raise ValueError("The group changed. Retry before accepting this source.")
                    if key in actual:
                        if current["items"][other] != "removed" and current["rules"].get(other, here) == here:
                            raise ValueError("Install and approve the shared source locally, then retry sync. "
                                             "The current package is still installed.")
                        if inventory.apply(owner.registry, uid, key, "removed", expected_edits=edits):
                            raise ValueError("Remove the conflicting package on this computer first.")
                        owner.plugins_changed()
                        actual, names = inventory.snapshot(owner.registry, uid)
                record["conflicts"].pop(key)
            record.get("initial", {}).pop(key, None)
            record.get("attempted", {}).pop(key, None)
            if name in edits:
                record["seen"][name] = edits[name]
            if data["choice"] == "shared":
                record["pending"].pop(key, None)
            if name in record.get("otherAccount", []):
                record["otherAccount"].remove(name)
            owner.save()
        elif action not in ("status", "pause", "retry"):
            raise ValueError("Unknown plugin list command.")
        if record and not record["paused"] and action != "status":
            record["error"] = "Plugin reconciliation is pending."
            reconcile(owner, record, here, uid, actual, names, edits, verified=verified)
            actual, names = record["actual"], record["names"]
        waiting = list(proposal["document"]["members"]) if proposal and not record else []
        if record:
            if action == "status" and record.get("changedDisputes"):
                record["changedDisputes"] = []
                owner.save()
            record = copy.deepcopy(record)
            local_health = visible(record, names, inventory.health(owner.registry, uid))
            record.setdefault("localIssues", {}).update(local_health)
            for report in record["reports"].values():
                expand_report(report, record["base"])
            for member in record["members"]:
                report = record["reports"].get(member)
                unconfirmed = member == here and (
                    local_health or record["paused"] or record.get("error") or record["pending"] or record["conflicts"]
                    or edits != record["seen"] or actual != record["actual"])
                fresh = report and 0 <= int(time.time()) - report.get("checked", 0) < 360
                if unconfirmed or not fresh or report["issues"] or report["actual"]:
                    waiting.append(member)
        return dict(machine=here, waiting=waiting, enabled=bool(record and not record["paused"]),
                    enrollmentIssues=proposal.get("issues", {}) if proposal and not record else {},
                    actual=actual, names=names, sync=record)


def active(state):
    record = state.get("inventory") or state.get("inventoryProposal")
    return bool(state.get("inventoryResumePending") or record and not record.get("paused"))


def tick(owner):
    record = owner.state.get("inventory") or owner.state.get("inventoryProposal")
    if active(owner.state):
        try:
            command(owner, {"action": "retry"})
        except (ValueError, OSError, KeyError, TypeError):
            if record:
                record["error"] = "Plugin list pending. Run retry for details."
