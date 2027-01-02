"""Mac-local Connect consent. The personal Worker never supplies credentials here."""
import contextlib
import hashlib
import json
import re
import secrets
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import urlencode, parse_qs, urlsplit

import cloud_account
import cloud_worker
import connect_files
import connect_health
import connect_instructions
import connect_plugins
import connect_inventory
import keychain_secrets
import orc_crypto
import pr_relay

ORIGIN = "https://connect.orc.tools"
FEATURES = ("previews", "mcp", "notifications", "sharing")
PAUSED_FIELDS = ("registration", "confirmed", "remote", "revoking", *FEATURES)
# On unless someone turns them off, so an off has to outlive a sign-in.
DEFAULT_ON = ("previews", "mcp")
WORKING_LIMIT = 999  # The Worker refuses a larger count.
USAGE_FIELDS = ("sync", "remote", "notifications")
USAGE_VERSION = re.compile(r"v?[0-9]{1,5}\.[0-9]{1,6}\.[0-9]{1,5}")
# Public ids only, even when a private package looks like a bundled one.
PUBLIC_PLUGINS = frozenset((
    "aero amp automations basics bricks calendar campaigns datadog dino elevenlabs feedback-recording "
    "hotel jellyfish linear-conflict-checks mcp mcp-client orbit phosphor postgres pull-requests qa-browser "
    "reminders rex slack stay-awake swamp synthwave upside-down vaults"
).split())
SESSION = "orc.connect.session"
HOST_KEY = "orc.connect.host."
ENDED = "orc.connect.ended."
LOCKED = ("Orc can’t access your login Keychain. Unlock it in Keychain Access, then retry."
          if sys.platform == "darwin" else f"Orc can’t access the {keychain_secrets.STORE}. Check access and retry.")
ACTIONS = {"rules", "approve", "decline", "retry", "withdraw", "revoke", "suspend", "resume", "read",
           "lookup", "allow", "remove"}


class Error(ValueError):
    def __init__(self, message, status=409, code=None):
        super().__init__(message)
        self.status = status
        self.code = code


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def request(token, method, path, data=None):
    headers = {"Content-Type": "application/json", "User-Agent": "Orc-Connect/1"}
    if token:
        headers["Authorization"] = "Bearer " + token
    body = json.dumps(data).encode() if data is not None else None
    req = urllib.request.Request(ORIGIN + path, body, headers, method=method)
    try:
        # Presence and links are asked for over and over, with something waiting behind each.
        timeout = {"/v1/presence": 4, "/v1/links": 6}.get(path, 15)
        with urllib.request.build_opener(NoRedirect).open(req, timeout=timeout) as res:
            return json.load(res)
    except urllib.error.HTTPError as exc:
        try:
            result = json.load(exc)
        except ValueError:
            result = None
        if not isinstance(result, dict):
            result = {}
        raise Error(result.get("error") or "Connect returned HTTP %d." % exc.code, exc.code, result.get("code")) from exc
    except (OSError, ValueError) as exc:
        raise Error("Connect is offline. Check your connection and retry.", 503) from exc


class Sync(cloud_account.Cloud):
    """Share the three-way merger, with a separate base for each account."""

    def __init__(self, owner, update, applied):
        super().__init__(owner.root, update, applied=applied)
        self.owner = owner

    @property
    def status_file(self):
        return "connect/settings-" + hashlib.sha256(self.owner.state.get("userId", "").encode()).hexdigest() + ".json"

    def account(self):
        state = self.owner.state
        return state if state.get("sync") and state.get("userId") else None

    def sync(self):
        record = super().sync()
        if record is not None and record.get("ok"):
            self.owner.instructions.sync()
            self.owner.plugin_files.start_sync()
        return record

    def _bearer(self, method, path, payload=None):
        if not self.account():
            raise cloud_account.CloudError("Settings sync is off.")
        try:
            enc_key = self.owner.encryption_key(strict=True)
            send_payload = payload
            if method == "PUT" and path == "/v1/settings":
                if enc_key is None:
                    raise cloud_account.CloudError("Unlock settings sync before sharing settings.")
                body = payload.get("body")
                if isinstance(body, dict) and not orc_crypto.is_envelope(body):
                    send_payload = {**payload, "body": orc_crypto.encrypt_json(body, enc_key, "connect:settings")}
            result = self.owner.api(path, send_payload, method)
            if method == "GET" and path == "/v1/settings" and isinstance(result, dict):
                self.plugin_support = result.get("pluginSettingsVersion") == 1
                if self.plugin_support and isinstance(result.get("revision"), int) and result["revision"] < self.last_revision:
                    raise cloud_account.CloudError("Connect returned an older settings revision. Retry sync.")
                body = result.get("body")
                self.remote_was_plaintext = False
                if orc_crypto.is_envelope(body):
                    expected_kid = body.get("kid")
                    if enc_key is None or (orc_crypto.key_id(enc_key) != expected_kid and self.owner._key_auto_created):
                        copied = self.owner.try_copy_peer_key(expected_kid=expected_kid)
                        if copied is not None:
                            enc_key = copied
                            self.owner._key_auto_created = False
                    try:
                        body = orc_crypto.decrypt_json(body, enc_key, "connect:settings")
                    except (orc_crypto.KeyMissingError, orc_crypto.KeyMismatchError) as exc:
                        self.owner.note_key_mismatch(exc.expected_kid)
                        raise cloud_account.CloudError(str(exc)) from exc
                    except orc_crypto.CryptoError as exc:
                        raise cloud_account.CloudError("Could not decrypt settings. Check your encryption key.") from exc
                    self.owner.clear_key_mismatch()
                    self.owner._key_auto_created = False
                    result = {**result, "body": body}
                else:
                    self.remote_was_plaintext = isinstance(body, dict)
                    self.owner.clear_key_mismatch()
                    if enc_key is None and self.owner.ensure_default_encryption_key() is None:
                        raise cloud_account.CloudError(LOCKED)
                if isinstance(body, dict) and "pluginSettings" in body:
                    connect_plugins.validate(body["pluginSettings"])
            if method == "PUT" and path == "/v1/settings" and enc_key is not None:
                self.owner._key_auto_created = False
            return result
        except Error as exc:
            raise cloud_account.CloudError("HTTP %d. %s" % (exc.status, exc)) from exc

    def _merge_once(self, record):
        # Finish ordinary settings first. Unsupported servers still sync those.
        self.last_revision = record.get("revision") or 0
        self.remote_was_plaintext = False
        result = super()._merge_once(record)
        if self.remote_was_plaintext and self.owner.encryption_key() is not None and isinstance(record.get("base"), dict):
            # Convert existing plaintext Orc Connect settings to encrypted ciphertext immediately.
            saved = self._bearer("PUT", "/v1/settings", {"revision": record["revision"], "body": record["base"]})
            revision = saved.get("revision") if isinstance(saved, dict) else None
            if type(revision) is int and revision > record["revision"]:
                record["revision"] = revision
        if self.owner.registry:
            record["pluginSupport"] = self.plugin_support
            if self.plugin_support:
                connect_plugins.reconcile(self, record)
        return result


def machine_id(root, *, create):
    path = root / "connect/local-id"
    if create and not path.is_file():
        cloud_worker.write_json(path, secrets.token_hex(32))
    salt = json.loads(path.read_text())
    if sys.platform != "darwin":
        return salt
    # A whole-home restore can copy both local.json and the login keychain.
    # Bind the local choice to this Mac without publishing its hardware ID.
    try:
        output = subprocess.check_output(["/usr/sbin/ioreg", "-rd1", "-c", "IOPlatformExpertDevice"],
                                         timeout=4, stderr=subprocess.DEVNULL)
    except (OSError, subprocess.SubprocessError) as exc:
        raise Error("Could not identify this machine. Retry sign-in.") from exc
    identity = re.search(rb'"IOPlatformUUID" = "([0-9A-Fa-f-]{36})"', output)
    if not identity:
        raise Error("Could not identify this machine. Retry sign-in.")
    return hashlib.sha256(salt.encode() + identity[1]).hexdigest()

class Account:
    def __init__(self, root, update, applied, host, *, call=request, keys=keychain_secrets, clock=time.time,
                 version=None, plugins=None, registry=None, plugins_changed=lambda: None, working=None,
                 offers=None, home=None, changed=lambda: None, pairings_changed=lambda: None,
                 instructions_changed=lambda: None, notify=lambda *_: None):
        self.registry, self.plugins_changed = registry, plugins_changed
        self.version, self.plugins, self.working = version, plugins, working
        # Plugins an organization offers (connect_offers.Offers), where this Orc can install them.
        self.offers = offers
        if offers:
            offers.account = self
        # Called when the account signs in or out, or Connect says something about it changed.
        self.changed = changed
        self.pairings_changed = pairings_changed
        self.root = Path(root)
        self.file = self.root / "connect/local.json"
        self.call, self.keys, self.clock = call, keys, clock
        self.host = host
        self.host.account = self
        self.health = connect_health.Protection(self.root, self.machine, notify)
        self.connecting = threading.Lock()
        self.lock = threading.RLock()
        self.wake = threading.Event()
        self.inventory_lock = threading.Lock()
        self.inventory_worker = None
        self.stopped = False
        self.epoch = 0
        self.pending = self.listener = self.error = None
        self.alerts = []
        self.pairings, self.answered = [], set()
        self.state = {}
        self.token = None
        self.peer_link = None
        self.key_mismatch = None
        self._key_auto_created = False
        self.on_encryption_key_changed = lambda: None
        self.sync = Sync(self, update, applied)
        self.instructions = connect_instructions.InstructionSync(self, home or self.root.parent, instructions_changed)
        self.plugin_files = connect_files.PluginFileSync(self)
        self._restore()

    def _restore(self):
        """At startup or after an unlock, check the same machine and session binding."""
        self.locked = False
        self.error = None
        if self.file.is_file():
            try:
                saved = json.loads(self.file.read_text())
                self._migrate_keys(saved)
                if paused := saved.get("pausedHost"):
                    # A restored home cannot resume or close the original computer.
                    if paused.get("installation") != connect_health.installation(self.machine()):
                        saved.pop("pausedHost")
                elif saved.get("machine") == self.machine() and saved.get("userId"):
                    token = self.keys.read(SESSION)
                    if token and saved.get("binding") == hashlib.sha256(token.encode()).hexdigest():
                        self.state, self.token = saved, token
                        if not saved.get("confirmed"):
                            saved["remote"] = False
                if not self.token:
                    self.state = self._suspend(saved)
            except (keychain_secrets.SecretError, Error, OSError):
                # A failed migration must not overwrite a recoverable registration.
                self.locked = True
                self.error = LOCKED
            except (ValueError, AttributeError, TypeError):
                self.error = "Sign in again to use Connect."

    def _store_key(self, key):
        if not isinstance(key, str) or not re.fullmatch("[a-f0-9]{64}", key):
            raise Error("Invalid registration. Reconnect this computer in Account & devices.")
        ref = hashlib.sha256(("orc-host/" + key).encode()).hexdigest()
        try:
            self.keys.save(HOST_KEY + ref, key)
            if self.keys.read(HOST_KEY + ref) != key:
                raise ValueError()
        except (ValueError, OSError):
            raise Error(LOCKED) from None
        return {"keyRef": ref}

    def _migrate_keys(self, saved):
        changed = False
        if isinstance(saved.get("registering"), str):
            saved["registering"] = self._store_key(saved["registering"])
            changed = True
        for entry in [saved.get("registration"), *saved.get("cleanup", [])]:
            if entry and "key" in entry:
                entry.update(self._store_key(entry.pop("key")))
                changed = True
        if changed:
            cloud_worker.write_json(self.file, saved)

    def _host_key(self, entry):
        ref = entry.get("keyRef")
        if isinstance(ref, str) and re.fullmatch("[a-f0-9]{64}", ref):
            try:
                key = self.keys.read(HOST_KEY + ref)
            except (ValueError, OSError):
                raise Error(LOCKED, 503) from None
            if isinstance(key, str) and hashlib.sha256(("orc-host/" + key).encode()).hexdigest() == ref:
                return key
        raise Error("This machine’s registration key is missing. Reconnect this computer in Account & devices.", 503)

    def _forget_key(self, entry):
        with contextlib.suppress(ValueError, OSError):
            self.keys.delete(HOST_KEY + entry["keyRef"])

    def machine(self):
        return machine_id(self.root, create=True)

    def save(self):
        if self.locked:
            raise Error(LOCKED)
        cloud_worker.write_json(self.file, self.state)

    def api(self, path, data=None, method=None):
        if not self.token:
            raise Error("Sign in again to use Connect.", 401)
        return self.call(self.token, method or ("POST" if data is not None else "GET"), path, data)

    def bound(self, path, **fields):
        if not self.state.get("remote"):
            raise Error("Confirm this computer in Account & devices first.")
        return self._host_call(path, **fields)

    def _host_call(self, path, **fields):
        # Only renewal may use the existing credential while recovering a cleared flag.
        registration = self.state.get("registration")
        if not registration or not (self.state.get("remote") or self.health.protects(self.state)):
            raise Error("Confirm this computer in Account & devices first.")
        return self.api("/v1/" + path, {**fields, "host": registration["host"], "key": self._host_key(registration)})

    # ---------- linked computers (serve.link_account_refresh) ----------

    def account(self):
        """The verified account this computer's links belong to, or None.
        `session` changes with every sign-in, which needs its own certificate row."""
        if self.locked:
            # The sign-in may be intact behind a locked store, so don't answer "signed out".
            raise cloud_account.CloudError(LOCKED)
        token, state = self.token, self.state
        if not token or not state.get("userId") or not state.get("confirmed"):
            return None
        return {"id": state["userId"], "login": state.get("login"), "session": state.get("binding")}

    def _links(self, method, data=None):
        token = self.token
        if not token:
            raise cloud_account.CloudError("Sign in again to use Connect.")
        try:
            return self.call(token, method, "/v1/links", data)
        except Error as exc:
            if exc.status == 409:
                raise cloud_account.LinksRefused(str(exc)) from exc
            if exc.status not in (401, 403, 404):
                raise cloud_account.CloudError(str(exc)) from exc
        # A Connect from before links refuses the path as it refuses an ended session.
        try:
            self.call(token, "GET", "/v1/session", None)
        except Error as exc:
            self.wake.set()
            raise cloud_account.CloudError(str(exc)) from exc
        raise cloud_account.LinksUnsupported(
            "Orc Connect can’t link computers for this account yet. Pair them with a code for now.")

    def publish_link(self, cert, name):
        """Show this computer's link certificate to the account's other computers."""
        self._links("PUT", {"cert": cert, "name": name})

    def link_machines(self):
        """The account's other signed-in computers: [{name, cert}]."""
        answer = self._links("GET")
        rows = answer.get("links") if isinstance(answer, dict) else None
        if not isinstance(rows, list):
            raise cloud_account.CloudError("Connect sent an unreadable answer.")
        return [{"name": str(row.get("name") or ""), "cert": row["cert"]}
                for row in rows if isinstance(row, dict) and isinstance(row.get("cert"), str)]

    def encryption_key(self, *, strict=False):
        try:
            return orc_crypto.read_key(keychain=self.keys)
        except orc_crypto.CryptoError as exc:
            if strict:
                raise Error(str(exc)) from exc
        except (keychain_secrets.SecretError, OSError):
            if strict:
                raise Error(LOCKED, 503) from None
        return None

    def note_key_mismatch(self, expected_kid):
        with self.sync.account_lock:
            self.key_mismatch = expected_kid

    def clear_key_mismatch(self):
        with self.sync.account_lock:
            self.key_mismatch = None

    def _key_peers(self):
        # A hosted computer ID is not a pinned link ID. Only the latter can serve /data-key.
        if not self.peer_link:
            return []
        try:
            return [{"id": p["id"], "name": p["name"]} for p in self.peer_link.status()["peers"] if p.get("online")]
        except (OSError, ValueError):
            return []

    def _import_key(self, text, expected_kid):
        try:
            key = orc_crypto.parse_recovery_key(text)
            if expected_kid and orc_crypto.key_id(key) != expected_kid:
                raise Error("That key doesn’t match your synced settings. Try another linked computer or recovery key.")
            return orc_crypto.save_key(key, keychain=self.keys)
        except orc_crypto.CryptoError as exc:
            raise Error(str(exc), 400) from exc
        except (keychain_secrets.SecretError, OSError):
            raise Error(LOCKED, 503) from None

    def try_copy_peer_key(self, *, expected_kid=None):
        """If a linked computer already holds a matching encryption key, copy it over mTLS."""
        for peer in self._key_peers():
            try:
                reply = self.peer_link.fetch_data_key(peer["id"])
            except Exception:
                continue
            if not isinstance(reply, dict) or not reply.get("configured"):
                continue
            if expected_kid and reply.get("keyId") != expected_kid:
                continue
            try:
                key = self._import_key(reply.get("recoveryKey"), expected_kid)
            except Error:
                continue
            self.clear_key_mismatch()
            with contextlib.suppress(Exception):
                self.on_encryption_key_changed()
            return key
        return None

    def ensure_default_encryption_key(self):
        """Auto-enable encryption for signed-in Connect sync, adopting a linked peer's key first."""
        if self.locked:
            return None
        existing = self.encryption_key(strict=True)
        if existing is not None:
            return existing
        copied = self.try_copy_peer_key()
        if copied is not None:
            self._key_auto_created = False
            return copied
        try:
            key, created = orc_crypto.ensure_key(keychain=self.keys)
        except (orc_crypto.CryptoError, keychain_secrets.SecretError, OSError):
            return None
        if created:
            self._key_auto_created = True
            self.clear_key_mismatch()
            with contextlib.suppress(Exception):
                self.on_encryption_key_changed()
        return key

    def encryption_status(self):
        try:
            key = self.encryption_key(strict=True)
        except Error as exc:
            return {"configured": False, "error": str(exc), "credentialsLocked": str(exc) == LOCKED}
        return {
            "configured": key is not None,
            "keyId": orc_crypto.key_id(key) if key is not None else None,
            "keyMismatch": self.key_mismatch,
            "backedUp": bool(self.state.get("encryptionBackedUp")),
            "peers": self._key_peers() if self.sync.account() and (key is None or self.key_mismatch) else [],
        }

    def heard(self, *_):
        self.wake.set()
        self.plugin_files.start_sync()
        self.changed()

    def status(self):
        s = self.state
        return {
            "signedIn": bool(self.token), "login": s.get("login"), "owner": bool(s.get("owner")),
            "credentialsLocked": self.locked or self.error == LOCKED,
            "keychain": sys.platform == "darwin",
            "resumeAfterSignIn": bool(s.get("pausedHost")),
            "userId": s.get("userId"), "hostName": cloud_account.machine_name(),
            # Signed out, this is what the next sign-in will do.
            "sync": bool(s.get("sync", not self.token)), "remote": bool(s.get("remote")),
            "instructionSync": self.instructions.status(),
            "encryption": self.encryption_status() if self.token else {},
            "pluginFiles": self.plugin_files.status(),
            "features": {k: self.host.wants(k) for k in FEATURES},
            "online": self.host.online() and self.host.ready, "phoneUrl": self.host.phone_url() if self.host.ready else None,
            "pairings": [{k: p[k] for k in ("id", "name", "code", "expiresAt")} for p in self.pairings],
            "devices": [{"id": i, "name": p["name"], "at": p["at"]} for i, p in s.get("approved", {}).items()],
            "peers": [{k: p[k] for k in ("id", "name", "online")} for p in self.host.peers] if self.host.online() else [],
            "pluginSync": connect_plugins.status(s, self.sync._sync_state())
                if self.token and self.registry and self.sync.account() else None,
            "pluginOffers": self.offers.status() if self.offers else [],
            "error": self.error, **self.sync.status(),
        }

    def begin(self):
        if self.locked:
            raise Error(LOCKED)
        state, verifier = secrets.token_hex(32), secrets.token_hex(32)
        self.pending = state, verifier, self.clock() + 600
        self.error = None
        return {"authorizeUrl": ORIGIN + "/sign-in?" + urlencode({
            "state": state, "challenge": hashlib.sha256(verifier.encode()).hexdigest()})}

    def finish(self, query):
        with self.lock:
            state = query.get("state", [""])[0]
            if (not self.pending or not re.fullmatch("[a-f0-9]{64}", state)
                    or not secrets.compare_digest(state, self.pending[0]) or self.clock() >= self.pending[2]):
                raise Error("Sign-in expired. Return to Orc and try again.")
            _, verifier, _ = self.pending
            self.pending = None
            result = self.call("", "POST", "/v1/exchange", {"ticket": query.get("ticket", [""])[0], "verifier": verifier})
            machine = self.machine()
            paused = self.state.get("pausedHost")
            if paused and paused.get("installation") != connect_health.installation(machine):
                self.state.pop("pausedHost")
                paused = None
            if not paused or paused.get("userId") != result["userId"]:
                self.sign_out()
            token = result["token"]
            try:
                self.keys.save(SESSION, token)
            except (ValueError, OSError):
                raise Error(LOCKED) from None
            with self.sync.account_lock:
                if paused := self.state.pop("pausedHost", None):
                    # The next tick must resume with the original host key and
                    # obtain a fresh lease before any phone can reach this host.
                    self.state.update({k: paused[k] for k in PAUSED_FIELDS if k in paused})
                self.state.update(userId=result["userId"], login=result["login"], owner=result["owner"],
                                  machine=machine, binding=hashlib.sha256(token.encode()).hexdigest())
                self.state.setdefault("sync", True)
                self.token = token
                connect_inventory.resume(self.state, self.registry)
                self.save()
                self.instructions.changed()
            self.wake.set()
            self.changed()

    def sign_out(self, *, expired=False):
        token = self.token
        with self.sync.account_lock:
            self.instructions.reset()
            self.disable(expired=expired)
            if self.listener:
                self.listener.stop()
                self.listener = None
            self.token = self.pending = self.error = None
            self.key_mismatch = None
            self.alerts = []
            if self.offers:
                self.offers.clear()
            self.state = self._suspend(self.state)
            self.save()
            self.instructions.changed()
            self.changed()
            if token:
                told = expired or self._log_out(token)
                try:
                    if not told:
                        # Other computers trust this one until Connect hears, so tick() keeps telling it.
                        ref = hashlib.sha256(token.encode()).hexdigest()
                        self.keys.save(ENDED + ref, token)
                        self.state.setdefault("signOuts", []).append(ref)
                        self.save()
                    self.keys.delete(SESSION)
                except (ValueError, OSError):
                    raise Error(LOCKED) from None

    def _suspend(self, saved):
        if self.registry:
            with contextlib.suppress(ValueError, OSError):
                connect_inventory.remember_login(saved, self.registry)
        # Edits made under this login do not become another account's intent.
        if saved.get("userId") and self.registry and saved.get("inventory"):
            import plugin_inventory
            with contextlib.suppress(ValueError, OSError):
                edits = plugin_inventory.edits(self.registry)
                actual, names = plugin_inventory.snapshot(self.registry, saved["userId"])
                connect_inventory.collect(self, saved["inventory"], actual, names, edits, save=False, state=saved)
        if self.registry and saved.get("suspendedInventory"):
            import plugin_inventory
            for machine, group in saved["suspendedInventory"].items():
                with contextlib.suppress(ValueError, OSError):
                    latest = plugin_inventory.edits(self.registry)
                    actual, names = plugin_inventory.snapshot(self.registry, saved.get("userId", ""))
                    previous = {group["names"][k]: v for k, v in group["actual"].items()}
                    current = {names[k]: v for k, v in actual.items()}
                    ignored = set(group.get("otherAccount", []))
                    ignored.update(n for n in previous.keys() | current.keys() if previous.get(n) != current.get(n))
                    changed = {name for name in latest if latest[name] != group["seen"].get(name)}
                    # A cursor includes edits from other logins. Remember who made
                    # them so that login can still enroll its own new packages.
                    if saved.get("userId") and saved.get("machine"):
                        group.setdefault("foreignEditors", {}).update(dict.fromkeys(changed, connect_plugins.machine(saved)))
                    else:
                        for name in changed:
                            group.get("foreignEditors", {}).pop(name, None)
                    boundary = saved.get("inventoryBoundary", {})
                    own = {name for name in changed if boundary.get("owners", {}).get(name) == machine
                           and boundary.get("edits", {}).get(name) == latest[name]}
                    ignored.update(changed)
                    group["otherAccount"] = sorted(ignored - own)
                    group["seen"].update({k: v for k, v in latest.items() if k not in own})
        if self.registry and saved.get("inventoryProposal"):
            import plugin_inventory
            saved["inventoryProposal"]["atSignout"] = {}
            with contextlib.suppress(ValueError, OSError):
                saved["inventoryProposal"]["atSignout"] = plugin_inventory.edits(self.registry)
        return self._unfinished(saved)

    @staticmethod
    def _unfinished(saved):
        """Keep pending work inert until the same account returns on this machine."""
        suspended = saved.get("suspendedInventory", {})
        if saved.get("inventory") and saved.get("userId") and saved.get("machine"):
            suspended = {**suspended, connect_plugins.machine(saved): saved["inventory"]}
        proposals = saved.get("suspendedProposals", {})
        if saved.get("inventoryProposal") and saved.get("userId") and saved.get("machine"):
            proposals = {**proposals, connect_plugins.machine(saved): saved["inventoryProposal"]}
        return {**({"inventoryBoundary": saved["inventoryBoundary"]} if "inventoryBoundary" in saved else {}),
                **({"suspendedInventory": suspended} if suspended else {}),
                **({"suspendedProposals": proposals} if proposals else {}),
                **({"pausedHost": saved["pausedHost"]} if "pausedHost" in saved else {}),
                "cleanup": saved.get("cleanup", []), "signOuts": saved.get("signOuts", []),
                **{key: False for key in (*DEFAULT_ON, "sync") if saved.get(key) is False}}

    def _log_out(self, token):
        """Whether Connect no longer holds this sign-in."""
        try:
            self.call(token, "POST", "/v1/logout", {})
        except Error as exc:
            return exc.status == 401
        return True

    def _finish_sign_outs(self):
        for ref in list(self.state.get("signOuts", [])):
            try:
                token = self.keys.read(ENDED + ref)
                if token and not self._log_out(token):
                    continue
                self.keys.delete(ENDED + ref)
            except (ValueError, OSError):
                continue
            with self.lock:
                self.state["signOuts"].remove(ref)
                self.save()

    def disable(self, *, expired=False):
        # This path never waits on a network operation in tick or enable.
        with self.host.lock:
            self.epoch += 1
            self._disable(expired)

    def _disable(self, expired):
        self.health.tunnel.reset()
        if expired and self.state.get("remote") and connect_health.binding(self.state):
            # Keep consent inert, including any revocations still to deliver.
            # Never retain the login, open connections or local phone cookies.
            self.state["registration"].setdefault("firstBinding", self.state["binding"])
            self.state["pausedHost"] = {
                "installation": connect_health.installation(self.state["machine"]),
                "userId": self.state["userId"],
                **{k: self.state[k] for k in PAUSED_FIELDS if k in self.state},
            }
        elif paused := self.state.pop("pausedHost", None):
            self.state.setdefault("cleanup", []).append(paused["registration"])
        self.state["remote"] = False
        self.state.pop("confirmed", None)
        self.host.stop()
        pending = self.state.pop("registering", None)
        if registration := self.state.pop("registration", None):
            self.host.clear_devices()
            if not self.state.get("pausedHost"):
                self.state.setdefault("cleanup", []).append(registration)
        off = {key: False for key in DEFAULT_ON if self.state.get(key) is False}
        for key in (*FEATURES, "approved", "revoking"):
            self.state.pop(key, None)
        self.state.update(off)
        self.show_pairings([])
        self.save()
        if pending:
            self._forget_key(pending)
        self.wake.set()

    def prepare_host(self, epoch, *, code=None):
        # A first download or repair must not block switching remote access off.
        self.host.connector.prepare()
        with self.host.lock:
            if self.epoch != epoch or self.stopped:
                raise Error("Remote access is off.")
            register = code is not None
            if register:
                if not self.state.get("registration") and not self.state.get("registering"):
                    self.state["registering"] = self._store_key(secrets.token_hex(32))
                    self.save()
                pending = self.state.get("registration") or self.state["registering"]
                key = self._host_key(pending)
        if not register:
            reply = self._host_call("resume")
            if (not isinstance(reply, dict) or not isinstance(reply.get("token"), str) or not reply["token"]
                    or not isinstance(reply.get("endpoints"), dict) or not reply["endpoints"].get("phone")):
                raise Error("Connect could not resume this tunnel. Retry the connection.", 502)
            return reply
        registration = self.api("/v1/hosts", {"consent": True, "key": key, "code": code,
                                               "name": cloud_account.machine_name()})
        self.api("/v1/join", {"host": registration["id"], "key": key, "code": code})
        with self.host.lock:
            bound = {**pending, "host": registration["id"]}
            self.state.pop("registering", None)
            if self.epoch != epoch or self.stopped:
                # A cancellation can delete the pending key while the request is in flight.
                self._store_key(key)
                self.state.setdefault("cleanup", []).append(bound)
                self.save()
                self.wake.set()
                raise Error("Remote access is off.")
            self.state.update(remote=True, confirmed=True, registration=bound)
            # Opening a run's local app is what remote access is for. A Mac
            # that turned previews off keeps them off.
            self.state.setdefault("previews", True)
            self.save()
        return registration

    def renew(self, registration=None):
        epoch = self.epoch
        bound = self.state.get("registration")
        if not bound:
            return
        for item in list(self.state.get("revoking", [])):
            try:
                self._host_call("revoke", id=item)
            except Error as exc:
                if exc.status != 404:
                    raise
            with self.host.lock:
                if self.epoch != epoch:
                    return
                if item in self.state.get("revoking", []):
                    self.state["revoking"].remove(item)
                    self.save()
        lease = self._host_call("lease")
        if self.epoch != epoch:
            return
        if (not isinstance(lease, dict) or not isinstance(lease.get("until"), (int, float))
                or not lease["until"] > self.clock() or not isinstance(lease.get("devices"), list)
                or not isinstance(lease.get("pairings"), list)):
            raise Error("Connect returned an invalid or expired authorization.", 502)
        if lease.get("host") != bound["host"] or lease.get("account") != self.state.get("userId"):
            raise Error("This authorization is for a different machine.")
        names = None
        if self.state.get("previews") and (registration or not self.host.endpoints.get("previews")):
            # Previews cannot hold up remote access. The next renewal asks again.
            with contextlib.suppress(Error):
                names = self._host_call("previews")["names"]
        with self.host.lock:
            if self.epoch != epoch or self.stopped:
                return
            if not self.state.get("remote"):
                self.health.refresh()
                if not registration or not self.health.protects(self.state):
                    return
                self.state["remote"] = True
                self.save()
            if "phones" in lease:
                self.sync_phones(lease["phones"])
            self.host.renew(lease, registration, monitor=self.health.protects(self.state))
            if names and self.state.get("previews"):
                self.host.endpoints["previews"] = names
            self.show_pairings(lease["pairings"])
            self.error = None

    def sync_phones(self, phones):
        old = self.state.get("approved", {})
        current = {p["id"]: {k: p[k] for k in ("fingerprint", "name", "at")} for p in phones
                   if p["id"] not in self.state.get("revoking", [])}
        if current != old:
            for identifier in old.keys() - current.keys():
                self.host.revoke(identifier)
            self.state["approved"] = current
            self.save()

    def show_pairings(self, pairings):
        """Keep the requests a person can still answer, and tell open windows when they change."""
        # A lease read before an answer can arrive after it.
        with self.host.lock:
            pairings = [p for p in pairings if p["id"] not in self.answered]
            changed = [p["id"] for p in pairings] != [p["id"] for p in self.pairings]
            self.pairings = pairings
        if changed:
            self.pairings_changed()

    def settle_pairing(self, identifier):
        with self.host.lock:
            self.answered.add(identifier)
            self.show_pairings(self.pairings)

    def decide(self, action, identifier):
        if not isinstance(identifier, str):
            raise Error("Choose a device.")
        approved = self.state.setdefault("approved", {})
        if action == "revoke":
            if identifier not in approved:
                raise Error("Unknown device.")
            approved.pop(identifier)
            self.host.revoke(identifier)
            self.state.setdefault("revoking", []).append(identifier)
            self.save()
            self.renew()
            return
        found = next((p for p in self.pairings if p["id"] == identifier), None)
        if not found or found["expiresAt"] <= self.clock():
            raise Error("This request expired or was already answered.")
        try:
            self.bound(action, id=identifier, fingerprint=found["fingerprint"])
        except Error as exc:
            # Only Connect answers 409 here. A locked keychain leaves the request to try again.
            if exc.status == 409:
                self.settle_pairing(identifier)
            raise
        if action == "approve":
            approved[identifier] = {k: found[k] for k in ("fingerprint", "name", "at")}
            self.save()
        self.settle_pairing(identifier)
        # The answer is already saved, so a dropped renewal is not a failure.
        try:
            self.renew()
        except Error:
            self.wake.set()

    def action(self, action, data):
        if action == "retry-credentials" and sys.platform == "darwin":
            # Only an explicit, host-local action can open the macOS password dialog.
            # Never read a password into Orc, or hold the account lock while the user answers.
            try:
                subprocess.run(["/usr/bin/security", "unlock-keychain", "-u"], check=True, timeout=90,
                               stdin=subprocess.DEVNULL, capture_output=True)
            except (OSError, subprocess.SubprocessError):
                raise Error(LOCKED, 503) from None
        if self.token and (action == "sign-out" or (action == "remote" and data.get("enabled") is False)):
            if action == "remote" and data.get("confirm") is not True:
                self.health.refresh()
                if self.health.protects(self.state):
                    raise Error("This computer keeps remote access on. To stop it, sign out or confirm disconnection.")
            self.disable()
            if action == "remote":
                self.changed()
                return self.status()
        with self.lock:
            if action == "retry-credentials":
                restore_host = self.locked or self.error == LOCKED
                if self.locked:
                    self._restore()
                    if self.locked:
                        raise Error(LOCKED, 503)
                if restore_host and self.token and self.state.get("remote"):
                    try:
                        if self.host.online():
                            self._host_key(self.state["registration"])
                        else:
                            self._connect(self.epoch, manual=True)
                    except Error as exc:
                        self.error = str(exc)
                        raise
                if self.error == LOCKED:
                    self.error = None
                if self.token:
                    self.wake.set()
                    self.changed()
                    self.sync.start_pull()
                return self.status()
            if action == "sign-in":
                return self.begin()
            if action == "request":
                if data:
                    raise Error("Request access in your browser at " + ORIGIN + "/request-access.", 400)
                return {"authorizeUrl": ORIGIN + "/request-access"}
            if action == "sign-out":
                self.sign_out()
            elif action == "encryption-create":
                if self.locked:
                    raise Error(LOCKED)
                with self.sync.account_lock:
                    if self.key_mismatch:
                        raise Error("Recover the key for your synced settings first.")
                    key = self.ensure_default_encryption_key()
                    if key is None:
                        raise Error(LOCKED, 503)
                    self._key_auto_created = False
                    self.state["encryptionBackedUp"] = True
                    with contextlib.suppress(Error, OSError):
                        self.save()
                with contextlib.suppress(Exception):
                    self.on_encryption_key_changed()
                if self.sync.account():
                    self.sync.start_pull()
                    self.plugin_files.start_sync()
                return {**self.status(), "recoveryKey": orc_crypto.format_recovery_key(key)}
            elif action == "encryption-reveal":
                if self.locked:
                    raise Error(LOCKED)
                key = self.encryption_key(strict=True)
                if key is None:
                    raise Error("Create or import an encryption key first.", 404)
                self.state["encryptionBackedUp"] = True
                with contextlib.suppress(Error, OSError):
                    self.save()
                return {**self.status(), "keyId": orc_crypto.key_id(key), "recoveryKey": orc_crypto.format_recovery_key(key)}
            elif action in ("encryption-import", "encryption-copy-peer"):
                if self.locked:
                    raise Error(LOCKED)
                text = data.get("recoveryKey")
                if action == "encryption-copy-peer":
                    peer_id = data.get("peerId")
                    if not any(peer["id"] == peer_id for peer in self._key_peers()):
                        raise Error("That linked computer is offline. Wake it and try again.", 503)
                    try:
                        reply = self.peer_link.fetch_data_key(peer_id)
                    except Exception as exc:
                        raise Error("Could not reach that computer. Check that both computers are on the same network.", 503) from exc
                    if not isinstance(reply, dict) or not reply.get("configured") or not reply.get("recoveryKey"):
                        raise Error("That computer does not have an encryption key yet.", 404)
                    text = reply["recoveryKey"]
                with self.sync.account_lock:
                    key = self._import_key(text, self.key_mismatch)
                    self._key_auto_created = False
                    self.clear_key_mismatch()
                    if action == "encryption-import":
                        self.state["encryptionBackedUp"] = True
                        with contextlib.suppress(Error, OSError):
                            self.save()
                with contextlib.suppress(Exception):
                    self.on_encryption_key_changed()
                if self.sync.account():
                    self.sync.start_pull()
                    self.plugin_files.start_sync()
                return {**self.status(), "keyId": orc_crypto.key_id(key)}
            elif not self.token and action == "sync" and type(data.get("enabled")) is bool:
                if self.locked:
                    raise Error(LOCKED)
                with self.sync.account_lock:
                    self.state["sync"] = data["enabled"]
                    self.save()
            elif not self.token:
                raise Error("Sign in to Orc Connect first.", 401)
            elif action.startswith("access/") and action[7:] in ACTIONS and self.state.get("owner"):
                result = self.api("/v1/" + action, data)
                self.alerts = []
                self.wake.set()
                return result
            elif action == "computer-code":
                # The issuer's session alone can withdraw its code, even with the host key locked.
                cancel = data.get("cancel") is True
                registration = self.state.get("registration")
                key = self._host_key(registration) if registration and not cancel else None
                return self.api("/v1/computer-code", {"key": key, "cancel": cancel})
            elif action == "remove-computer":
                self.bound("remove-computer", id=data.get("id"))
                self.renew()
                self.changed()
            elif action in ("approve", "deny", "revoke"):
                self.decide(action, data.get("id"))
            elif action == "sync-instructions":
                self.instructions.switch(data.get("userId"), data.get("enabled"))
                if data["enabled"]:
                    self.instructions.sync()
            elif action == "instruction-review":
                return self.instructions.review(data.get("id"))
            elif action == "instruction-resolve" and data.get("choice") in ("local", "remote"):
                self.instructions.sync(data["choice"], data.get("id"))
            elif action == "plugin-choice":
                connect_plugins.edit(self.sync, data)
            elif action == "sync-now":
                if not self.sync.account():
                    raise Error("Enable sync on this machine first.")
                self.sync.sync()
            elif action in ("sync", "remote", *FEATURES) and type(data.get("enabled")) is bool:
                enabled = data["enabled"]
                if action == "sync":
                    with self.sync.account_lock:
                        self.instructions.reset()
                        self.state["sync"] = enabled
                        self.save()
                    if enabled:
                        self.sync.sync()
                elif action == "remote":
                    if enabled:
                        code = None if self.state.get("confirmed") else data.get("code")
                        if not self.state.get("confirmed") and data.get("first") is True:
                            # Offline computers still require an invitation. The Worker checks
                            # again when issuing and consuming the first computer's code.
                            if self.api("/v1/hosts")["hosts"]:
                                return {"codeRequired": True}
                            invitation = self.api("/v1/computer-code", {})
                            if invitation.get("first") is not True:
                                raise Error("Get a code from a connected computer.", 409)
                            code = invitation.get("code")
                        if not self.state.get("confirmed") and not re.fullmatch("[0-9a-fA-F]{12}", str(code)):
                            raise Error("Enter the 12-character computer code.", 400)
                        self._connect(self.epoch, code=code, manual=True)
                        self.changed()
                    else:
                        self.disable()
                elif self.state.get("remote"):
                    epoch = self.epoch
                    names = self.bound("previews")["names"] if action == "previews" and enabled else None
                    with self.host.lock:
                        if self.epoch != epoch or not self.state.get("remote"):
                            raise Error("Remote access is off.")
                        if names:
                            self.host.endpoints["previews"] = names
                        self.host.feature(action, enabled)
                        self.state[action] = enabled
                        self.save()
                else:
                    raise Error("Confirm this computer first.")
            else:
                raise Error("Unknown Connect action.", 400)
            return self.status()

    def report_presence(self, token):
        # Keep this independent of synced settings, remote access and their credentials.
        if not self.version or token != self.token:
            return
        version = self.version()
        body = {"version": version if isinstance(version, str) and USAGE_VERSION.fullmatch(version) else None}
        if self.plugins:
            ids = {p["id"] for p in self.plugins()
                   if p.get("id") in PUBLIC_PLUGINS and p.get("bundled") is True and p.get("enabled") is True
                   and not any(p.get(k) for k in ("private", "hidden", "linked", "gitSource", "error"))}
            body.update(plugins=sorted(ids), settings={k: self.state.get(k) is True for k in USAGE_FIELDS})
        # How many runs are working: a number, never which ones.
        if self.working:
            with contextlib.suppress(Exception):
                body["working"] = min(int(self.working()), WORKING_LIMIT)
        if token != self.token or self.stopped:
            return
        try:
            return self.call(token, "POST", "/v1/presence", body).get("ok") is True
        except Error as exc:
            if exc.status != 400 or "working" not in body:
                raise
        # A Worker from before the count refuses it, so check in the old way.
        del body["working"]
        if token == self.token and not self.stopped:
            ok = self.call(token, "POST", "/v1/presence", body).get("ok") is True
            self.working = None  # it was the count, so leave it out until a restart
            return ok

    def connected_users(self):
        """Only the owner's Mac asks for this. Never cache the response."""
        token = self.token
        if not token or self.state.get("owner") is not True:
            raise Error("Sign in as the Connect owner.", 403)
        result = self.call(token, "GET", "/v1/presence", None)
        if token != self.token or self.state.get("owner") is not True:
            raise Error("Sign in as the Connect owner.", 403)
        users = []
        for row in result["users"]:
            email, version, plugins = row["email"], row["version"], row["plugins"]
            if not isinstance(email, str) or len(email) > 254 or "@" not in email:
                raise ValueError()
            if version is not None and not USAGE_VERSION.fullmatch(version):
                raise ValueError()
            users.append({"email": email, "version": version,
                          "plugins": None if plugins is None else sorted(PUBLIC_PLUGINS.intersection(plugins))})
        summary = result.get("summary")
        if summary is not None:
            total = summary["total"]
            counts = {k: summary["counts"][k] for k in USAGE_FIELDS}
            if type(total) is not int or total < 3 or any(
                    n is not None and (type(n) is not int or not 0 < n < total) for n in counts.values()):
                raise ValueError()
            summary = {"total": total, "counts": counts}
        live = result.get("live")
        if live is not None:
            live = {k: live[k] for k in ("runs", "people", "accounts")}
            if any(type(n) is not int or n < 0 for n in live.values()) or live["people"] > live["accounts"]:
                raise ValueError()
        return {"users": users, "summary": summary, "live": live}

    def _connect(self, epoch, *, code=None, manual=False):
        if not self.connecting.acquire(blocking=False):
            if manual:
                raise Error("Already connecting. Check again shortly.")
            return
        try:
            protected = self.health.protects(self.state)
            retry = self.health.tunnel
            restart = not self.host.running() or not self.state.get("remote")
            if protected and restart and not manual and time.monotonic() < retry.retry_at:
                return
            registration = None
            if protected and restart and (not self.state.get("remote") or self.host.process is not None):
                retry.interrupted = True
            if restart or code is not None or (manual and not protected):
                registration = self.prepare_host(epoch, code=code)
            if self.epoch == epoch:
                self.renew(registration)
        finally:
            self.connecting.release()

    def _wait_time(self):
        if self.health.protects(self.state) and not self.host.running():
            return max(1, self.health.tunnel.retry_at - time.monotonic())
        return 42 if self.state.get("remote") else 120

    def tick(self):
        self.health.refresh()
        self._finish_sign_outs()
        for entry in list(self.state.get("cleanup", [])):
            try:
                self.call("", "POST", "/v1/close", {"host": entry["host"], "key": self._host_key(entry)})
            except Error:
                continue
            with self.lock:
                if entry in self.state.get("cleanup", []):
                    self.state["cleanup"].remove(entry)
                    self.save()
                    self._forget_key(entry)
        with self.lock:
            if self.stopped or not self.token:
                return
            token, epoch = self.token, self.epoch
            if not self.listener:
                self.listener = pr_relay.Listener(ORIGIN.replace("https:", "wss:") + "/v1/signals",
                    lambda: self.token, self.heard,
                    parse=lambda msg: ("connect", 1) if msg == "refresh" else None).start()
        if (connect_inventory.active(self.state)
                and (not self.inventory_worker or not self.inventory_worker.is_alive())):
            self.inventory_worker = threading.Thread(target=connect_inventory.tick, args=(self,),
                                                     name="connect-plugins", daemon=True)
            self.inventory_worker.start()
        if token != self.token or epoch != self.epoch:
            return
        protected = self.health.protects(self.state)
        try:
            if self.state.get("remote") or protected:
                try:
                    self._connect(epoch)
                except Error as exc:
                    if exc.status != 404:
                        raise
                    with self.host.lock:
                        if self.epoch != epoch:
                            return
                        self.disable()
                        self.error = "This computer was removed. Enter a new code to reconnect."
                        if protected:
                            self.health.tunnel.failed(self.error, immediate=True)
                    self.changed()
                    return
            if token != self.token:
                return
            if self.state.get("owner"):
                alerts = self.call(token, "GET", "/v1/access", None).get("alerts", [])
                if token == self.token:
                    self.alerts = alerts
            # A successful check-in already verified the session. Older Workers
            # and an unavailable plugin catalog must not interrupt a lease.
            checked = False
            with contextlib.suppress(Exception):
                checked = self.report_presence(token)
            if not checked and not self.state.get("owner") and not self.state.get("remote") and token == self.token:
                self.call(token, "GET", "/v1/session", None)
            if self.offers:
                self.offers.check()
        except (Error, OSError) as exc:
            with self.lock:
                if token != self.token or self.epoch != epoch:
                    return
                self.host.stop()
                self.show_pairings([])
                self.alerts = []
                self.error = str(exc)
                if isinstance(exc, Error) and exc.status in (401, 403):
                    self.sign_out(expired=exc.status == 401 and exc.code == "session_expired")
                    self.error = "Your session ended. Sign in again."
                    if protected:
                        self.health.tunnel.failed(self.error, immediate=True)
                elif protected:
                    self.health.tunnel.failed("Check your network and Account & devices. Orc will retry.")

    def start(self):
        def watch():
            while not self.stopped:
                self.wake.clear()
                try:
                    self.tick()
                except (OSError, ValueError, KeyError, TypeError, AttributeError) as exc:
                    self.host.stop()
                    self.show_pairings([])
                    self.error = str(exc)
                    if self.health.protects(self.state):
                        self.health.tunnel.failed("Check Account & devices. Orc will retry.")
                self.wake.wait(self._wait_time())
        threading.Thread(target=watch, daemon=True, name="connect-watch").start()

    def close(self):
        self.epoch += 1
        self.stopped = True
        self.wake.set()
        if self.listener:
            self.listener.stop()
        self.plugin_files.close()
        self.host.stop()

    def handle(self, handler, method, path, linked):
        action = path.removeprefix("/api/connect").lstrip("/")
        callback = method == "GET" and action == "return"
        if linked or handler._on_lan() or handler._foreign_loopback_host() or (not callback and not handler._host_owner()):
            return handler.json_error(403, "Manage Connect on the host machine.", False)
        try:
            if callback:
                self.finish(parse_qs(urlsplit(handler.path).query))
                self.sync.start_pull()
                return handler._respond(200, b"Signed in. Return to Orc on this machine.", "text/plain",
                                        {"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"})
            if method == "POST":
                # A list of plugins kept on named computers outgrows the usual limit.
                data = handler.read_json_object(16384 if action in ("plugin-choice", "plugin-list") else 4096)
                if data is None:
                    raise Error("Invalid request.", 400)
                if action == "plugin-list":
                    answer = connect_inventory.command(self, data)
                elif action == "test-push":
                    if not self.host.feature_on("notifications"):
                        raise Error("Enable phone notifications on this machine first.")
                    import apns
                    answer = apns.notify(self.root, self.host.devices, "Orc", "Notifications from this machine are working.",
                                         allowed=self.host.may_notify)
                elif action in ("plugin-install", "plugin-dismiss") and self.offers:
                    # Outside action(), whose lock a slow clone would hold against signing out.
                    message = None
                    if action == "plugin-install":
                        message = self.offers.install(data.get("id"), data.get("key"))
                    else:
                        self.offers.dismiss(data.get("id"))
                    answer = {**self.status(), "message": message}
                elif action in ("share", "share-stop"):
                    answer = self.host.share(data.get("runId"), stop=action == "share-stop")
                else:
                    answer = self.action(action, data)
            elif not action:
                answer = self.status()
            elif action == "share":
                answer = self.host.share_state(parse_qs(urlsplit(handler.path).query).get("run", [""])[0])
            elif action == "options":
                answer = self.call("", "GET", "/v1/options")
            elif action == "connected":
                try:
                    answer = self.connected_users()
                except Error:
                    raise
                except (KeyError, TypeError, AttributeError, ValueError) as exc:
                    raise Error("Could not read who is connected.", 502) from exc
            elif action == "alerts":
                answer = {"alerts": self.alerts if self.state.get("owner") else []}
            elif action == "access" and self.state.get("owner"):
                answer = self.api("/v1/access")
                self.alerts = answer.get("alerts", [])
            else:
                raise Error("Unknown Connect action.", 404)
            return handler._respond(200, json.dumps(answer).encode(),
                                    "application/json", {"Cache-Control": "no-store"})
        except (ValueError, OSError) as exc:
            # A host-key read can fail before the previous lease runs out. Let every
            # window offer recovery immediately, until a retry or renewal succeeds.
            if callback or (str(exc) == LOCKED and action in ("computer-code", "remote")):
                self.error = str(exc)
            return handler.json_error(getattr(exc, "status", 409), str(exc), False, code=getattr(exc, "code", None))
