"""Orc's own Slack sign-in, and the Slack calls Pull requests and Automations
make with it. The Slack plugin owns the one ``Link``; they borrow it while the
plugin is on.

Slack's MCP server has no self-registration, so the user makes a Slack app in
their workspace and pastes its client ID and secret here. Orc then signs in to
Slack in the browser with that app (OAuth with PKCE, ``mcp_oauth``) and calls
the server's tools itself (``mcp_client``): no model and no Claude Code session
runs, so a read is a few HTTP requests.

The client secret and both tokens are Keychain secrets named
``orc-slack.<field>``. Everything else, which says nothing secret, is kept in
``slack/sign-in.json`` in Orc's settings folder, on this Mac only:
config.json is backed up and synced. A sign-in belongs to the MCP address it
was made for. Its token goes to that address and, because Slack's MCP server
has no tool for a channel's topic, to Slack's own Web API on slack.com. A
sign-in made for any other host never leaves that host.
"""
from __future__ import annotations

import hashlib
import json
import os
import pwd
import re
import tempfile
import threading
import time
import urllib.parse
import urllib.request

import keychain_secrets
import mcp_client
import mcp_oauth

# What Pull requests does in Slack: read review channels, find a channel by
# name, read and add reactions, name who reacted, and post a review ask when
# you press Post on a run's PR card. Automations also reads a channel's topic,
# and sets it when you press Set header.
SCOPES = ("channels:history", "groups:history", "reactions:read", "reactions:write", "users:read",
          "search:read.public", "search:read.private", "chat:write", "channels:read", "channels:write.topic")
# A sign-in made before posting was added lacks this one, so Ask for review
# asks for a fresh sign-in instead of letting Slack turn the post away.
POST_SCOPE = "chat:write"
# Either of these lets Orc set a topic; Orc asks new sign-ins for the narrower one.
TOPIC_SCOPES = ("channels:write.topic", "channels:write")
API = "https://slack.com/api/"
# The most characters Slack keeps in a topic.
TOPIC_LENGTH = 250
MENTION = re.compile(r"<@([UW][A-Z0-9]+)(?:\|[^>]*)?>")
# The Web API's answers to a token that MCP would turn away with a 401.
TURNED_AWAY = ("invalid_auth", "not_authed", "token_expired", "token_revoked")
API_ERRORS = {
    "missing_scope": "Your Slack sign-in can’t do this yet. Add the scope to your Slack app, then sign in again from Settings, Slack.",
    "not_in_channel": "Join the channel in Slack first.",
    "channel_not_found": "Slack can’t find that channel for you. Join it in Slack first.",
    "is_archived": "That channel is archived.",
    "too_long": "The new header is too long for Slack.",
    "ratelimited": "Slack is busy. Try again in a minute.",
}
# Slack's user tokens say "user" where OAuth says "Bearer"; they are sent as Bearer.
TOKEN_TYPES = ("bearer", "user")
SECRET_PREFIX = "orc-slack."
# Orc's own settings folder, under the account's real home: a fixture server
# or a test runs with another HOME and must not share its Keychain items.
REAL_CONFIG_DIR = os.path.join(pwd.getpwuid(os.getuid()).pw_dir, ".orc")
FIELDS = ("client-secret", "access", "refresh")
CLIENT_ID_RE = re.compile(r"[0-9]{3,20}\.[0-9]{3,20}")
CLIENT_INFO = {"name": "orc", "title": "Orc", "version": "1.0"}
CALL_TIMEOUT = 30.0
SIGN_IN_AGAIN = "Sign in again from Settings, Slack."
NOT_SIGNED_IN = "Orc is not signed in to Slack. Sign in from Settings, Slack."


class SlackError(Exception):
    """A Slack step failed; str(exc) is a sentence for the user. ``unanswered``
    says that Slack may have done it all the same, and ``code`` is Slack's own
    word for what went wrong when its Web API gave one."""

    def __init__(self, message, unanswered=False, code=""):
        super().__init__(message)
        self.unanswered, self.code = unanswered, code


class NotSignedIn(SlackError):
    def __init__(self, message=NOT_SIGNED_IN):
        super().__init__(message)


class Link:
    """One Mac's Slack sign-in for Pull requests. Thread-safe: reads run two
    at a time, and a click can react while they do. Its errors hang on it, so
    Pull requests catches them without importing this module."""

    SlackError = SlackError
    NotSignedIn = NotSignedIn
    TOPIC_LENGTH = TOPIC_LENGTH

    def __init__(self, path, *, read_secret=None, save_secret=None, delete_secret=None,
                 opener=None, connection=None, clock=time.time, api=API):
        self.path = path
        self.prefix = secret_prefix(path)
        self.read_secret = read_secret or keychain_secrets.read
        self.save_secret = save_secret or keychain_secrets.save
        self.delete_secret = delete_secret or keychain_secrets.delete
        self.opener = opener
        self.connection_factory = connection or mcp_client.Connection
        self.clock, self.api = clock, api
        self._lock = threading.RLock()
        self._secrets = {}
        self._pending = {}
        self._connection = None
        self._tools = None

    # -- saved state --

    def _meta(self):
        try:
            with open(self.path) as handle:
                data = json.load(handle)
        except (OSError, ValueError):
            return {}
        return data if isinstance(data, dict) else {}

    def _write(self, data):
        directory = os.path.dirname(self.path)
        os.makedirs(directory, exist_ok=True)
        fd, tmp = tempfile.mkstemp(dir=directory, prefix=".slack-sign-in.")
        try:
            with os.fdopen(fd, "w") as handle:
                json.dump(data, handle)
            os.chmod(tmp, 0o600)
            os.replace(tmp, self.path)
        finally:
            if os.path.exists(tmp):
                os.unlink(tmp)

    def _secret(self, field):
        if field not in self._secrets:
            try:
                self._secrets[field] = self.read_secret(self.prefix + field)
            except keychain_secrets.SecretError:
                self._secrets[field] = None
        return self._secrets[field]

    def _set_secret(self, field, value):
        name = self.prefix + field
        if value:
            self.save_secret(name, value)
        else:
            try:
                self.delete_secret(name)
            except keychain_secrets.SecretError:
                pass
        self._secrets[field] = value or None

    def _drop_connection(self):
        connection, self._connection, self._tools = self._connection, None, None
        if connection is not None:
            connection.close()

    def close(self):
        """Hang up on Slack's server, as the plugin is switched off."""
        with self._lock:
            self._drop_connection()

    def _forget_tokens(self, meta):
        meta.pop("signIn", None)
        self._set_secret("access", None)
        self._set_secret("refresh", None)
        self._drop_connection()

    # -- what the card shows --

    def status(self, mcp_url):
        with self._lock:
            meta = self._meta()
            sign_in = meta.get("signIn") if isinstance(meta.get("signIn"), dict) else None
            return {"clientId": meta.get("clientId"),
                    "appSaved": bool(meta.get("clientId") and self._secret("client-secret")),
                    "signedIn": self.signed_in(mcp_url),
                    "canPost": self.granted(mcp_url, POST_SCOPE),
                    "signedInAt": (sign_in or {}).get("at"),
                    "notice": meta.get("notice")}

    def signed_in(self, mcp_url):
        """True when a sign-in for ``mcp_url`` and its token are both here."""
        with self._lock:
            sign_in = self._meta().get("signIn")
            return bool(isinstance(sign_in, dict) and sign_in.get("mcpUrl") == mcp_url
                        and (self._secret("access") or self._secret("refresh")))

    def works(self, mcp_url):
        """Whether the sign-in for ``mcp_url`` works now. One that ran out is
        renewed first, so this can wait on Slack."""
        try:
            return bool(self._token(mcp_url))
        except SlackError:
            return False

    def granted(self, mcp_url, scope):
        """Whether the sign-in for ``mcp_url`` was given ``scope``. A sign-in
        whose token answer named no scopes counts as given it: Slack then has
        the last word."""
        with self._lock:
            sign_in = self._meta().get("signIn")
            if not (isinstance(sign_in, dict) and sign_in.get("mcpUrl") == mcp_url):
                return False
            saved = sign_in.get("scope")
            return not isinstance(saved, str) or not saved.strip() or scope in re.split(r"[\s,]+", saved)

    # -- the app and the sign-in --

    def save_app(self, client_id, client_secret):
        """Keep the Slack app's client ID and secret. Another app's sign-in
        does not carry over, so a new client ID signs Orc out."""
        client_id = client_id.strip() if isinstance(client_id, str) else ""
        if not CLIENT_ID_RE.fullmatch(client_id):
            raise SlackError("Paste the app's Client ID from Basic Information, two numbers joined by a dot.")
        typed = isinstance(client_secret, str) and client_secret.strip() != ""
        if typed and not re.fullmatch(r"[0-9a-f]{16,128}", client_secret.strip()):
            raise SlackError("Paste the app's Client Secret from Basic Information, letters a to f and digits.")
        with self._lock:
            meta = self._meta()
            if not typed and not (meta.get("clientId") == client_id and self._secret("client-secret")):
                raise SlackError("Paste the app's Client Secret too.")
            if meta.get("clientId") != client_id or typed:
                self._forget_tokens(meta)
            if typed:
                self._set_secret("client-secret", client_secret.strip())
            meta["clientId"] = client_id
            meta.pop("notice", None)
            self._write(meta)

    def forget_app(self):
        with self._lock:
            meta = self._meta()
            self._forget_tokens(meta)
            self._set_secret("client-secret", None)
            self._pending.clear()
            self._write({})

    def sign_out(self):
        with self._lock:
            meta = self._meta()
            self._forget_tokens(meta)
            meta.pop("notice", None)
            self._write(meta)

    def _client(self, meta):
        secret = self._secret("client-secret")
        if not meta.get("clientId") or not secret:
            raise SlackError("Save your Slack app's client ID and secret first.")
        return {"client_id": meta["clientId"], "client_secret": secret,
                "token_endpoint_auth_method": "client_secret_post"}

    def start(self, mcp_url, redirect_uri):
        """The Slack page that asks you to let Orc in."""
        with self._lock:
            client = self._client(self._meta())
        try:
            discovery = mcp_oauth.discover(mcp_url, opener=self.opener)
            url, pending = mcp_oauth.start(discovery, client, redirect_uri=redirect_uri, scope=" ".join(SCOPES),
                                           now=self.clock())
        except mcp_oauth.OAuthError as error:
            raise SlackError(str(error)) from None
        now = self.clock()
        with self._lock:
            self._pending = {state: login for state, login in self._pending.items()
                             if now - login["at"] < mcp_oauth.PENDING_TTL}
            self._pending[pending["state"]] = {"pending": pending, "discovery": discovery, "client": client,
                                               "mcpUrl": mcp_url, "at": now}
        return url

    def finish(self, query):
        """Settle the browser's answer. Returns a notice for the card, or
        None when the answer was not for a sign-in Orc started."""
        state = (query.get("state") or [""])[0]
        with self._lock:
            login = self._pending.pop(state, None)
        if login is None:
            return None
        error = (query.get("error") or [""])[0]
        if error:
            notice = {"ok": False, "text": "You did not let Orc in to Slack." if error == "access_denied"
                      else "Slack did not sign you in (%s)." % error[:80]}
        else:
            try:
                tokens = mcp_oauth.finish(login["discovery"], login["client"], login["pending"],
                                          code=(query.get("code") or [""])[0], state=state,
                                          iss=(query.get("iss") or [None])[0], opener=self.opener,
                                          now=self.clock(), token_types=TOKEN_TYPES)
                with self._lock:
                    meta = self._meta()
                    if meta.get("clientId") != login["client"]["client_id"]:
                        raise SlackError("Your Slack app changed while you signed in. Sign in again.")
                    self._save_tokens(meta, login["discovery"], login["mcpUrl"], tokens, fresh_sign_in=True)
                notice = {"ok": True, "text": "Signed in to Slack."}
            except (mcp_oauth.OAuthError, SlackError) as exc:
                notice = {"ok": False, "text": str(exc)}
            except (keychain_secrets.SecretError, OSError):
                notice = {"ok": False, "text": "Orc could not save the Slack sign-in. Try again."}
        with self._lock:
            meta = self._meta()
            meta["notice"] = notice
            self._write(meta)
        return notice

    def _save_tokens(self, meta, discovery, mcp_url, tokens, fresh_sign_in=False):
        previous = meta.get("signIn") if isinstance(meta.get("signIn"), dict) else {}
        self._set_secret("access", tokens.get("access_token"))
        self._set_secret("refresh", tokens.get("refresh_token"))
        meta["signIn"] = {"mcpUrl": mcp_url, "discovery": discovery, "expiresAt": tokens.get("expires_at"),
                          "scope": tokens.get("scope"),
                          "at": self.clock() if fresh_sign_in else previous.get("at")}
        meta.pop("notice", None)
        self._write(meta)
        self._drop_connection()

    # -- calls --

    def _token(self, mcp_url, rejected=None):
        """The access token to send ``mcp_url``, refreshed first when it has
        expired or the server just turned ``rejected`` away. One refresh at a
        time: Slack's refresh tokens work once."""
        with self._lock:
            meta = self._meta()
            sign_in = meta.get("signIn")
            if not isinstance(sign_in, dict) or sign_in.get("mcpUrl") != mcp_url:
                raise NotSignedIn()
            access, refresh = self._secret("access"), self._secret("refresh")
            tokens = {"access_token": access, "refresh_token": refresh, "expires_at": sign_in.get("expiresAt"),
                      "scope": sign_in.get("scope")}
            if access and access != rejected and not mcp_oauth.expired(tokens, now=self.clock()):
                return access
            if not refresh:
                self._forget_tokens(meta)
                self._write(meta)
                raise NotSignedIn("Your Slack sign-in has expired. " + SIGN_IN_AGAIN)
            try:
                fresh = mcp_oauth.refresh(sign_in["discovery"], self._client(meta), tokens, opener=self.opener,
                                          now=self.clock(), token_types=TOKEN_TYPES)
            except mcp_oauth.OAuthError as error:
                if error.sign_in:
                    self._forget_tokens(meta)
                    self._write(meta)
                    raise NotSignedIn("Slack ended Orc's sign-in (%s). %s"
                                      % (str(error).rstrip("."), SIGN_IN_AGAIN)) from None
                raise SlackError(str(error)) from None
            self._save_tokens(meta, sign_in["discovery"], mcp_url, fresh)
            return fresh["access_token"]

    def _connect(self, mcp_url, token):
        with self._lock:
            connection = self._connection
            if connection is None or connection.closed or connection.url != mcp_url \
                    or connection.headers.get("Authorization") != "Bearer " + token:
                self._drop_connection()
                connection = self.connection_factory(mcp_url, {"Authorization": "Bearer " + token},
                                                     client_info=CLIENT_INFO, timeout=CALL_TIMEOUT)
                self._connection = connection
            return connection

    def _request(self, mcp_url, method, params=None):
        rejected = None
        for attempt in (0, 1):
            token = self._token(mcp_url, rejected)
            connection = self._connect(mcp_url, token)
            try:
                if method == "tools/list":
                    return connection.list_all("tools/list", "tools")["items"]
                return connection.request(method, params)["result"]
            except mcp_client.TransportError as error:
                with self._lock:
                    if self._connection is connection:
                        self._drop_connection()
                if error.auth and attempt == 0:
                    rejected = token
                    continue
                if error.auth:
                    raise NotSignedIn("Slack turned Orc's sign-in away. " + SIGN_IN_AGAIN) from None
                raise SlackError("Slack could not be reached: %s" % str(error).rstrip("."), error.unanswered) from None
            except mcp_client.McpError as error:
                raise SlackError("Slack answered with an error: %s" % error.message.strip()[:200]) from None
        raise AssertionError("unreachable")

    def tools(self, mcp_url):
        """Slack's tools, by name, each with its input schema."""
        with self._lock:
            if self._tools is not None and self._connection is not None:
                return self._tools
        found = {tool["name"]: tool for tool in self._request(mcp_url, "tools/list")
                 if isinstance(tool, dict) and isinstance(tool.get("name"), str)}
        with self._lock:
            self._tools = found
        return found

    def call(self, mcp_url, name, arguments):
        """(texts, is_error) from one tool call."""
        result = self._request(mcp_url, "tools/call", {"name": name, "arguments": arguments})
        result = result if isinstance(result, dict) else {}
        texts = [item["text"] for item in result.get("content") or []
                 if isinstance(item, dict) and item.get("type") == "text" and isinstance(item.get("text"), str)]
        return texts, bool(result.get("isError"))

    # -- a channel's topic, on Slack's Web API --

    def _web(self, mcp_url, method, fields):
        """One Web API method's answer. The token leaves for the API only when it was made for the same site."""
        host, api = (urllib.parse.urlsplit(url).hostname or "" for url in (mcp_url, self.api))
        if host != api and not host.endswith("." + api):
            raise SlackError("Orc only reads a channel’s header from Slack itself, not from %s." % (host or "that address"))
        rejected = None
        for attempt in (0, 1):
            token = self._token(mcp_url, rejected)
            request = urllib.request.Request(self.api + method, urllib.parse.urlencode(fields).encode(), {
                "Authorization": "Bearer " + token, "Content-Type": "application/x-www-form-urlencoded"})
            try:
                status, body = mcp_oauth.send(request, self.opener, CALL_TIMEOUT)
            except mcp_oauth.OAuthError:
                raise SlackError("Slack could not be reached.", unanswered=True) from None
            answer = mcp_oauth.json_object(body) or {}
            code = "" if answer.get("ok") is True else str(answer.get("error") or ("ratelimited" if status == 429 else "HTTP %s" % status))
            if code in TURNED_AWAY:
                if attempt == 0:
                    rejected = token
                    continue
                raise NotSignedIn("Slack turned Orc's sign-in away. " + SIGN_IN_AGAIN)
            if code:
                raise SlackError(API_ERRORS.get(code, "Slack answered with an error: %s." % code[:80]), status >= 500, code)
            return answer
        raise AssertionError("unreachable")

    def sets_topics(self, mcp_url):
        return any(self.granted(mcp_url, scope) for scope in TOPIC_SCOPES)

    def topic(self, mcp_url, channel):
        """The topic of ``channel`` (its ID) as Slack stores it, mentions and links in Slack's own markup."""
        found = self._web(mcp_url, "conversations.info", {"channel": channel}).get("channel")
        topic = found.get("topic") if isinstance(found, dict) else None
        if not isinstance(topic, dict) or not isinstance(topic.get("value"), str):
            raise SlackError("Slack answered without the channel’s header.")
        return topic["value"]

    def set_topic_line(self, mcp_url, channel, line, seen):
        """Put ``line`` in place of the first line of ``channel``'s topic, then read it back. ``seen`` is the topic
        the person agreed to change: when it has changed since, nothing is sent. What Slack kept is returned
        whether or not it is what was sent, because writing again could lose more of it."""
        if self.topic(mcp_url, channel) != seen:
            raise SlackError("Somebody changed the header while this was open. Look again before you set it.", code="changed")
        wanted = with_first_line(seen, line)
        if len(wanted) > TOPIC_LENGTH:
            raise SlackError("The new header has %d characters. Slack keeps %d." % (len(wanted), TOPIC_LENGTH), code="too_long")
        self._web(mcp_url, "conversations.setTopic", {"channel": channel, "topic": wanted})
        try:
            kept = self.topic(mcp_url, channel)
        except SlackError:
            raise SlackError("Slack took the header, but Orc could not read it back. Look at it in Slack.", unanswered=True) from None
        return {"wanted": wanted, "kept": kept}

    def people(self, mcp_url, text):
        """The names behind the mentions in ``text``, by ID. A person Slack won't name is left out."""
        names = {}
        for person in dict.fromkeys(MENTION.findall(text)):
            try:
                user = self._web(mcp_url, "users.info", {"user": person}).get("user")
            except SlackError:
                continue
            user = user if isinstance(user, dict) else {}
            profile = user.get("profile") if isinstance(user.get("profile"), dict) else {}
            name = profile.get("display_name") or profile.get("real_name") or user.get("real_name") or user.get("name")
            if isinstance(name, str) and name.strip():
                names[person] = name.strip()
        return names


def with_first_line(topic, line):
    """``topic`` with ``line`` for its first line and every other line as it was."""
    return line + topic[len(topic.split("\n", 1)[0]):]


def secret_prefix(path):
    """``orc-slack.`` for the sign-in kept in Orc's own settings folder, else
    a prefix named for the folder that keeps it."""
    folder = os.path.realpath(os.path.dirname(os.path.dirname(path)))
    if folder == os.path.realpath(REAL_CONFIG_DIR):
        return SECRET_PREFIX
    return "orc-slack-%s." % hashlib.sha256(folder.encode()).hexdigest()[:10]
