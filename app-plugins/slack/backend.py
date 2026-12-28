"""The Slack plugin: Orc's own Slack sign-in, set up on its settings screen.

Pull requests reads review channels and adds 👀 (and ✅ once you approve,
when you ask) with this sign-in, through
the ``slack_link`` core hands it while the plugin is on. Off, Pull requests
reads nothing from Slack and these routes are gone.

Saving the Slack app and signing in handle secrets and open a browser
sign-in, so only Orc on this Mac may do them, never a preview or a paired
browser. Slack's redirect comes back to /api/integrations/slack/callback,
the address the Slack apps people already made were given.
"""
from __future__ import annotations

import json
import os
import threading
from urllib.parse import parse_qs, urlsplit

import integrations
import keychain_secrets
import slack_search

from . import slack_link

ROUTE = "/api/slack"
CALLBACK = "/api/integrations/slack/callback"
ACTIONS = ("save-app", "forget-app", "sign-in", "sign-out", "check", "reactions")
# Where the sign-in lived while Pull requests owned it; the plugin comes on
# for a Mac that has one (adoptOnUpgradeIf) and moves it on first use.
OLD_SIGN_IN = os.path.join("pr-manager", "slack-sign-in.json")
SIGN_IN = os.path.join("slack", "sign-in.json")


def sign_in_path(config_dir):
    """The sign-in's file, moved from its old place once. Both sit in Orc's
    settings folder, so its Keychain names stay the same."""
    path = os.path.join(config_dir, SIGN_IN)
    old = os.path.join(config_dir, OLD_SIGN_IN)
    if not os.path.exists(path) and os.path.exists(old):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        os.replace(old, path)
    return path


def screen(sign_in, reads, url, redirect_uri, enabled=True):
    """What the settings screen shows: the sign-in, and what Pull requests
    last read with it. ``reads`` is None while Pull requests is off;
    ``enabled`` is Settings' Integrations switch for background reads."""
    found = {"signIn": sign_in, "mcpUrl": url, "redirectUri": redirect_uri, "enabled": enabled,
             "scopes": list(slack_link.SCOPES), "prsOn": reads is not None}
    if reads is not None:
        found.update(reads)
    channels = found.get("channels") or []
    if reads is None:
        state = "prs-off"
    elif not sign_in.get("signedIn"):
        state = "signed-out"
    elif not reads.get("onboarded"):
        state = "not-set-up"
    elif not reads.get("useSlack"):
        state = "slack-off"
    elif any(channel.get("connected") is False for channel in channels):
        state = "signed-out"
    elif any(channel.get("error") for channel in channels):
        state = "error"
    elif any(channel.get("connected") is True for channel in channels):
        state = "connected"
    else:
        state = "unread"
    return {**found, "state": state}


class Service:
    def __init__(self, context):
        self.context = context
        self._lock = threading.Lock()
        self._link = None

    def link(self):
        """The one sign-in: it holds a sign-in in progress and a live
        connection, so every caller shares it. Core hands it to Pull requests."""
        config_dir = str(self.context["config_dir"]()) if "config_dir" in self.context \
            else str(self.context["home"] / ".orc")
        with self._lock:
            if self._link is None or not self._link.path.startswith(config_dir + os.sep):
                if self._link is not None:
                    self._link.close()
                self._link = slack_link.Link(sign_in_path(config_dir))
            return self._link

    def _config(self):
        config, _broken = self.context["read_config"]()
        return config if isinstance(config, dict) else {}

    def _manager(self):
        return self.context["pr_manager"]() if "pr_manager" in self.context else None

    def status(self, redirect_uri=None):
        """The settings screen's data, and Settings' Integrations card's, with
        the automations that look in Slack. Nothing here reads Slack."""
        config = self._config()
        url = slack_search.mcp_url(config)
        try:
            sign_in = self.link().status(url)
        except (OSError, ValueError):
            sign_in = {"appSaved": False, "signedIn": False, "clientId": None}
        manager = self._manager()
        reads = None
        if manager is not None:
            try:
                reads = manager.slack_status()
            except (OSError, ValueError, KeyError, TypeError):
                reads = {"onboarded": False, "useSlack": True, "channels": []}
        automations = self.context.get("automation_provider", lambda _: None)("automations")
        return {**screen(sign_in, reads, url, redirect_uri, integrations.enabled(config, "slack")),
                "automations": automations.looks_in_slack() if automations else []}

    def sign_ins(self):
        """What a run's step can wait for here (app-plugins/README.md)."""
        return [{"connection": "slack", "name": "Slack", "pages": ("Slack", "Plugins", "Integrations"),
                 "signed_in": lambda: self.link().works(slack_search.mcp_url(self._config()))}]

    def deactivate(self):
        with self._lock:
            link, self._link = self._link, None
        if link is not None:
            link.close()
        return True

    # ------------------------------------------------------------------ HTTP
    def handle(self, handler, method, path):
        if path == CALLBACK and method == "GET":
            return self.callback(handler)
        if path != ROUTE:
            return False
        if not self.context["is_enabled"]():
            handler.json_error(404, "The Slack plugin is off.", False)
            return True
        redirect_uri = "http://localhost:%d%s" % (handler.server.server_address[1], CALLBACK)
        if method == "GET":
            return self.respond(handler, 200, self.status(redirect_uri))
        if method != "POST":
            handler.send_error(405)
            return True
        data = handler.read_json_object(4 * 1024)
        if data is None or data.get("action") not in ACTIONS:
            return self.respond(handler, 400, {"error": "action must be one of %s" % ", ".join(ACTIONS)})
        body, status = self.act(data, redirect_uri, handler)
        return self.respond(handler, status, body)

    def act(self, data, redirect_uri, handler):
        action = data["action"]
        if action == "check":
            manager = self._manager()
            if manager is None:
                return {"error": "Turn on Pull requests in Settings, Plugins: Orc reads Slack for it."}, 409
            try:
                manager.check_slack()
            except manager.PrManagerError as error:
                return {"error": error.message}, error.status
            return self.status(redirect_uri), 200
        preview = self.context.get("is_preview", lambda: False)() or self.context.get("is_demo", lambda: False)()
        if preview:
            return {"error": "Set Slack up from Orc itself, not from a preview."}, 409
        if action == "reactions":
            manager = self._manager()
            if manager is None:
                return {"error": "Turn on Pull requests in Settings, Plugins: the reactions are for its review posts."}, 409
            try:
                manager.save_reactions(data.get("reactions"), self.context["update_config"])
            except manager.PrManagerError as error:
                return {"error": error.message}, error.status
            return self.status(redirect_uri), 200
        if not handler._secret_entry_local():
            return {"error": "Sign in to Slack from Orc on this computer."}, 403
        link = self.link()
        try:
            if action == "save-app":
                link.save_app(data.get("clientId"), data.get("clientSecret"))
            elif action == "forget-app":
                link.forget_app()
            elif action == "sign-out":
                link.sign_out()
            else:
                url = link.start(slack_search.mcp_url(self._config()), redirect_uri)
                return {**self.status(redirect_uri), "signInUrl": url}, 200
        except slack_link.SlackError as error:
            return {"error": str(error)}, 400 if action == "save-app" else 409
        except (keychain_secrets.SecretError, OSError):
            return {"error": f"Orc could not reach the {keychain_secrets.STORE} to keep the Slack sign-in. Try again."}, 503
        return self.status(redirect_uri), 200

    def callback(self, handler):
        """Slack's sign-in comes back here, then on to the settings screen,
        where Pull requests' first read with it shows."""
        if not self.context["is_enabled"]():
            handler.json_error(404, "The Slack plugin is off.", False)
            return True
        if not handler._secret_entry_local():
            handler.json_error(403, "Sign in to Slack from Orc on this computer.", False)
            return True
        try:
            notice = self.link().finish(parse_qs(urlsplit(handler.path).query))
        except OSError:
            notice = None
        manager = self._manager()
        if notice and notice.get("ok"):
            self.context.get("sign_in_finished", lambda: None)()
            if manager is not None:
                manager.request_refresh(force=True, after_save=True)
        # Slack came back to localhost; Orc's pages are on 127.0.0.1.
        handler._respond(302, b"", None, {"Location": "http://127.0.0.1:%d/#settings/plugin/slack"
                                                      % handler.server.server_address[1],
                                          "Cache-Control": "no-store"})
        return True

    @staticmethod
    def respond(handler, status, body):
        handler._respond(status, json.dumps(body).encode(), "application/json")
        return True


def activate(context):
    return Service(context)
