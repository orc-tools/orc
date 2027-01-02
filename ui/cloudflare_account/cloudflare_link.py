"""Orc's Cloudflare sign-in and what it found there: one account, its sites.

``<orc>/cloudflare/state.json`` keeps the account, the sites matched to local
projects and which of them deploy after a merge. The tokens stay in the
system credential store. Orc's server and the deploy tracker share the
sign-in across processes. Each change locks the file and reads the state
again because Cloudflare may let a refresh token work only once.
"""
from __future__ import annotations

import contextlib
import fcntl
import hashlib
import json
import os
import re
import tempfile
import threading
import time
import urllib.parse
import urllib.request

import keychain_secrets
import mcp_oauth

# Orc's public OAuth client uses PKCE and needs no client secret.
PUBLIC_CLIENT_ID = "64a57e63a641a1d2816061bcdc5f79c7"
AUTH_BASE = "https://dash.cloudflare.com/oauth2"
DISCOVERY = {
    "authorizationEndpoint": AUTH_BASE + "/auth",
    "tokenEndpoint": AUTH_BASE + "/token",
    "issuer": "https://dash.cloudflare.com",
    "resource": "https://api.cloudflare.com",
    "sendResource": False,
}
REVOKE_URL = AUTH_BASE + "/revoke"
# Reading builds and sites, and deploying. Wrangler publishes a site's routes
# as part of a deploy, which is what the last two before offline_access are for.
READ_SCOPES = ("account-settings.read", "workers-scripts.metadata_read", "workers-ci.read")
DEPLOY_SCOPES = ("workers-scripts.edit", "workers-ci.write", "workers-routes.write", "zone.read")
RENEW_SCOPE = "offline_access"
SCOPES = READ_SCOPES + DEPLOY_SCOPES + (RENEW_SCOPE,)
VAULT_SCOPE = "d1.write"
CALLBACK = "/api/cloudflare/callback"
# Cloudflare matches the redirect exactly, so only Orc's usual port signs in.
PORT = 4173
REDIRECT_URI = "http://127.0.0.1:%d%s" % (PORT, CALLBACK)
USER_AGENT = "orc"
SECRET_PREFIX = "orc-cloudflare."
REAL_CONFIG_DIR = os.path.join(os.path.expanduser("~"), ".orc")
LOST = "Orc restarted before Cloudflare answered, so that sign-in is lost. Try again."
RECONNECT = "Connect Cloudflare again in Settings, Account & devices, Cloudflare."
D1_DENIED = (
    "Cloudflare signed in without D1 Write access. Disconnect Cloudflare in settings "
    "or revoke Orc in Cloudflare Connected Applications, then try again."
)


class CloudflareError(Exception):
    """Something the person can act on, in words the card or the log shows."""


class NotConnected(CloudflareError):
    def __init__(self, message="Cloudflare is not connected. Connect it in Settings, Account & devices, Cloudflare."):
        super().__init__(message)


def secret_prefix(folder):
    """``orc-cloudflare.`` for the sign-in in Orc's own settings folder, else a
    prefix named for the folder, so a test or a second Orc never shares it."""
    folder = os.path.realpath(folder)
    if folder == os.path.realpath(REAL_CONFIG_DIR):
        return SECRET_PREFIX
    return "orc-cloudflare-%s." % hashlib.sha256(folder.encode()).hexdigest()[:10]


def refused_scope(query):
    """The scope Cloudflare's answer says the client may not ask for, or None."""
    if query.get("error") != ["invalid_scope"]:
        return None
    named = re.search(r"scope '([\w.:-]{1,80})'", (query.get("error_description") or [""])[0])
    return named.group(1) if named else None


def _named_opener(request, timeout=None):
    """mcp_oauth's opener with Orc's name on the request: Cloudflare's own
    pages turn Python's default away."""
    request.add_header("User-Agent", USER_AGENT)
    return mcp_oauth._OPENER(request, timeout=timeout)


class Link:
    def __init__(self, config_dir, *, opener=None, secrets=keychain_secrets, clock=time.time, client_id=None):
        self.config_dir = str(config_dir)
        self.folder = os.path.join(self.config_dir, "cloudflare")
        self.path = os.path.join(self.folder, "state.json")
        self.prefix = secret_prefix(self.config_dir)
        self.opener = opener or _named_opener
        self.secrets = secrets
        self.clock = clock
        if client_id is None:
            client_id = os.environ.get("ORC_CLOUDFLARE_CLIENT_ID", PUBLIC_CLIENT_ID).strip()
        self.default_client_id = client_id
        self._lock = threading.RLock()
        self._pending = {}

    # -- state --

    def state(self):
        try:
            with open(self.path) as handle:
                value = json.load(handle)
        except (OSError, ValueError):
            return {}
        return value if isinstance(value, dict) else {}

    @contextlib.contextmanager
    def change(self):
        """The state to edit in place; written when the block ends. One writer
        at a time across processes. Not to be nested."""
        with self._lock:
            os.makedirs(self.folder, mode=0o700, exist_ok=True)
            with open(os.path.join(self.folder, ".lock"), "a") as guard:
                fcntl.flock(guard.fileno(), fcntl.LOCK_EX)
                state = self.state()
                before = json.dumps(state, sort_keys=True)
                yield state
                if json.dumps(state, sort_keys=True) != before:
                    self._write(state)

    def _write(self, state):
        fd, tmp = tempfile.mkstemp(prefix=".state.", dir=self.folder)
        try:
            with os.fdopen(fd, "w") as handle:
                json.dump(state, handle, indent=2, sort_keys=True)
            os.replace(tmp, self.path)
        except BaseException:
            with contextlib.suppress(OSError):
                os.unlink(tmp)
            raise

    def client_id(self, state=None):
        saved = (self.state() if state is None else state).get("clientId")
        return saved if isinstance(saved, str) and saved else self.default_client_id

    def signed_in(self, state=None):
        state = self.state() if state is None else state
        return isinstance(state.get("signIn"), dict) and not self.paused(state)

    def paused(self, state):
        """Until upgrade retires the plugin, honour its switch. An uninstalled
        plugin can leave credentials behind too. Never wake those on upgrade."""
        login = state.get("signIn")
        if not isinstance(login, dict):
            return False
        if "active" in login:
            return login["active"] is not True
        try:
            with open(os.path.join(self.config_dir, "app-plugins.json")) as handle:
                return json.load(handle)["installed"]["cloudflare"]["enabled"] is not True
        except (OSError, ValueError, TypeError, KeyError):
            return True

    def remember_activation(self, enabled):
        if self.state().get("signIn"):
            with self.change() as state:
                if isinstance(state.get("signIn"), dict):
                    state["signIn"].setdefault("active", enabled is True)

    def resume(self):
        with self.change() as state:
            if not self.paused(state):
                raise CloudflareError("Check the Cloudflare connection again.")
            state["signIn"]["active"] = True

    def works(self):
        """Whether the sign-in works now. One that ran out is renewed first,
        so this can wait on Cloudflare."""
        try:
            return bool(self.token())
        except CloudflareError:
            return False

    def account(self, state=None):
        """The connected account, ``{"id", "name"}``, or None."""
        state = self.state() if state is None else state
        found = state.get("account")
        return found if self.signed_in(state) and isinstance(found, dict) and found.get("id") else None

    def missing_scopes(self, state=None):
        """The scopes the person left out on Cloudflare's page. A sign-in with
        no refresh token ends within the hour, so that one counts as left out."""
        sign_in = (self.state() if state is None else state).get("signIn") or {}
        granted = str(sign_in.get("scope") or "").split()
        return [scope for scope in SCOPES
                if not (sign_in.get("renews") if scope == RENEW_SCOPE else scope in granted)]

    def save_client(self, value):
        value = value.strip() if isinstance(value, str) else ""
        if not value or len(value) > 200 or not all(char.isalnum() or char in "-_." for char in value):
            raise CloudflareError("Paste the client ID Cloudflare shows for the app.")
        if self.signed_in():
            raise CloudflareError("Disconnect Cloudflare before you change the client ID.")
        with self.change() as state:
            state["clientId"] = value

    # -- connect and disconnect --

    def _client(self, client_id):
        return {"client_id": client_id, "token_endpoint_auth_method": "none"}

    def start(self, scopes=SCOPES, *, reauth=False, return_to=None):
        """The Cloudflare page that asks to let Orc in."""
        client_id = self.client_id()
        if not client_id:
            raise CloudflareError("Orc has no Cloudflare client ID yet.")
        # Re-authorising an existing sign-in asks Cloudflare to show login and
        # consent again instead of silently reusing the prior grant.
        prompt = "login consent" if reauth else None
        url, pending = mcp_oauth.start(DISCOVERY, self._client(client_id), redirect_uri=REDIRECT_URI,
                                       scope=" ".join(scopes), now=self.clock(), prompt=prompt)
        with self._lock:
            now = self.clock()
            self._pending = {key: value for key, value in self._pending.items()
                             if now - value["pending"]["createdAt"] < mcp_oauth.PENDING_TTL}
            self._pending[pending["state"]] = {
                "pending": pending, "clientId": client_id, "reauth": bool(reauth), "returnTo": return_to,
            }
        with self.change() as state:
            state.pop("notice", None)
        return url

    def return_to(self, query):
        """Where this pending sign-in started, or None."""
        with self._lock:
            login = self._pending.get((query.get("state") or [""])[0])
            return login.get("returnTo") if login else None

    def without_renewal(self, query):
        """The page to ask again without the renewal scope, when that is the
        one Cloudflare refused, else None. It refuses the whole sign-in over a
        scope the client may not ask for, and an hour's sign-in beats none."""
        with self._lock:
            login = self._pending.get((query.get("state") or [""])[0])
            if (not login or refused_scope(query) != RENEW_SCOPE
                    or RENEW_SCOPE not in login["pending"]["scope"].split()):
                return None
            del self._pending[login["pending"]["state"]]
        return self.start(tuple(s for s in login["pending"]["scope"].split() if s != RENEW_SCOPE),
                          reauth=login.get("reauth", False), return_to=login.get("returnTo"))

    def finish(self, query):
        """Settle the browser's answer: True once signed in, False when it
        failed (the card's notice says why), None when Orc did not ask."""
        state_id = (query.get("state") or [""])[0]
        with self._lock:
            login = self._pending.pop(state_id, None)
            lost = login is None and not self._pending
        if login is None:
            # Pending sign-ins live in memory, so a restart part-way loses one.
            if lost and (query.get("code") or query.get("error")):
                with self.change() as state:
                    if not self.signed_in(state):
                        state["notice"] = LOST
            return None
        error = (query.get("error") or [""])[0]
        try:
            if error:
                scope = refused_scope(query)
                raise CloudflareError(
                    "You did not let Orc in to Cloudflare." if error == "access_denied"
                    else "Your OAuth client at Cloudflare does not allow %s. Add that scope to it, then connect again."
                    % scope if scope else "Cloudflare did not connect (%s)." % error[:80])
            tokens = mcp_oauth.finish(DISCOVERY, self._client(login["clientId"]), login["pending"],
                                      code=(query.get("code") or [""])[0], state=state_id,
                                      iss=(query.get("iss") or [None])[0], opener=self.opener, now=self.clock())
            requested = (login["pending"].get("scope") or "").split()
            granted = str(tokens.get("scope") or "").split()
            with self.change() as state:
                for key in ("account", "accounts", "sites", "checkedAt", "error", "notice"):
                    state.pop(key, None)
                self._keep(state, tokens, login["clientId"], fresh=True)
                if VAULT_SCOPE in requested and VAULT_SCOPE not in granted:
                    state["notice"] = D1_DENIED
            return True
        except (mcp_oauth.OAuthError, CloudflareError) as exc:
            text = str(exc)
        except (keychain_secrets.SecretError, OSError):
            text = f"Orc could not save your Cloudflare sign-in to the {keychain_secrets.STORE}. Try again."
        with self.change() as state:
            state["notice"] = text
        return False

    def _keep(self, state, tokens, client_id, fresh=False):
        """Save one answer's tokens. The refresh token goes first: losing it
        would sign the person out, losing the other only costs a refresh."""
        previous = state.get("signIn") if isinstance(state.get("signIn"), dict) else {}
        for name in ("refresh", "access"):
            value = tokens.get(name + "_token")
            if value:
                self.secrets.save(self.prefix + name, value)
            elif fresh:
                self.secrets.delete(self.prefix + name)
        state["signIn"] = {"active": True, "clientId": client_id, "expiresAt": tokens.get("expires_at"), "scope": tokens.get("scope"),
                           "at": self.clock() if fresh else previous.get("at"),
                           "renews": bool(tokens.get("refresh_token")) or (not fresh and bool(previous.get("renews")))}

    def _forget(self, state):
        for key in ("signIn", "account", "accounts", "sites", "checkedAt", "error"):
            state.pop(key, None)
        for name in ("access", "refresh"):
            with contextlib.suppress(keychain_secrets.SecretError, OSError):
                self.secrets.delete(self.prefix + name)

    def disconnect(self):
        """Forget the sign-in here and tell Cloudflare to end it. Which sites
        deploy after a merge is forgotten too: connecting again publishes
        nothing. Returns whether Cloudflare confirmed."""
        with self.change() as state:
            client_id = (state.get("signIn") or {}).get("clientId")
            token = None
            with contextlib.suppress(keychain_secrets.SecretError, OSError):
                token = self.secrets.read(self.prefix + "refresh") or self.secrets.read(self.prefix + "access")
            self._forget(state)
            state.pop("deployAfterMerge", None)
            state.pop("firstDeploy", None)
            state.pop("workerTargets", None)
            state.pop("notice", None)
        if not token or not client_id:
            return True
        body = urllib.parse.urlencode({"token": token, "client_id": client_id}).encode()
        request = urllib.request.Request(REVOKE_URL, data=body, method="POST",
                                         headers={"Content-Type": "application/x-www-form-urlencoded"})
        try:
            with self.opener(request, timeout=mcp_oauth.DEFAULT_TIMEOUT):
                return True
        except OSError:
            return False

    # -- the token --

    def token(self, fresh_for=60):
        """The access token to send now, refreshed first when it has fewer
        than ``fresh_for`` seconds left."""
        state = self.state()
        sign_in = state.get("signIn")
        if not self.signed_in(state):
            raise NotConnected()
        try:
            access = self.secrets.read(self.prefix + "access")
            if not self._expired(access, sign_in, fresh_for):
                return access
            return self._refresh(fresh_for)
        except (keychain_secrets.SecretError, OSError):
            raise CloudflareError(
                f"Orc could not read your Cloudflare sign-in from the {keychain_secrets.STORE}."
            ) from None

    def _expired(self, access, sign_in, margin):
        return mcp_oauth.expired({"access_token": access, "expires_at": sign_in.get("expiresAt")},
                                 now=self.clock(), margin=margin)

    def _refresh(self, fresh_for):
        ended = None
        with self.change() as state:
            sign_in = state.get("signIn")
            if not self.signed_in(state):
                raise NotConnected()
            # Another process may have refreshed while this one waited.
            access = self.secrets.read(self.prefix + "access")
            if not self._expired(access, sign_in, fresh_for):
                return access
            tokens = {"refresh_token": self.secrets.read(self.prefix + "refresh"), "scope": sign_in.get("scope")}
            try:
                fresh = mcp_oauth.refresh(DISCOVERY, self._client(sign_in["clientId"]), tokens,
                                          opener=self.opener, now=self.clock())
            except mcp_oauth.OAuthError as error:
                if not error.sign_in:
                    raise CloudflareError(str(error)) from None
                ended = "Cloudflare ended Orc's sign-in. " + RECONNECT
                self._forget(state)
                state["notice"] = ended
            else:
                self._keep(state, fresh, sign_in["clientId"])
                return fresh["access_token"]
        raise NotConnected(ended)
