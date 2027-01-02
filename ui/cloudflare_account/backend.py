"""Cloudflare in Account & devices: one sign-in, the sites it deploys, and what their
builds are doing.

Connecting, disconnecting and choosing what deploys belong to the computer running Orc,
never a preview, a demo or a paired browser. ``orc-cloudflare`` calls the same
routes for the run's agent, which never sees a token.
"""
from __future__ import annotations

import json
import os
from pathlib import Path
import threading
import time
from urllib.parse import parse_qs, urlsplit
import urllib.request

import cloudflare_builds as builds
import keychain_secrets
import deploys
import project_settings

from . import cloudflare_link, cloudflare_sites, first_deploy, handover

ROUTE = "/api/cloudflare"
RUN_ROUTE = ROUTE + "/run"
LOG_ROUTE = ROUTE + "/log"
DEPLOY_ROUTE = ROUTE + "/deploy"
FIRST_ROUTE = ROUTE + "/first-deploy"
HANDOVER_ROUTE = ROUTE + "/handover"
ACTIONS = ("connect", "connect-vaults", "resume", "disconnect", "refresh", "choose-account", "deploy-after-merge", "save-client")
SCAN_SECONDS = 10 * 60
# Opening the card reads the account again when the last read is this old.
CARD_SCAN_SECONDS = 60
OBSERVE_SECONDS = 60
RUN_BUILDS = 5
LOG_LINES = 200


def build_row(item):
    """One Cloudflare build as ``orc-cloudflare status`` prints it."""
    meta = item.get("build_trigger_metadata") or {}
    state = item.get("build_outcome") if item.get("status") == "stopped" else item.get("status")
    return {"id": builds.build_identity(item), "state": state or "unknown",
            "branch": meta.get("branch") or item.get("branch"),
            "commit": str(meta.get("commit_hash") or item.get("commit_hash") or "")[:12],
            "startedAt": item.get("created_on")}


def failed(item):
    return item.get("status") == "stopped" and item.get("build_outcome") not in (
        "success", "skipped", "canceled", "cancelled")


class Service:
    opener = staticmethod(urllib.request.urlopen)

    def __init__(self, context):
        self.context = context
        self.root = Path(__file__).resolve().parent
        self.allow_network = context.get("allow_network") is True
        self.stopped = threading.Event()
        self._lock = threading.Lock()
        self._link = None
        self._scanning = False
        self._last_scan = None
        self._observed = {}

    # -- the sign-in and its sites --

    def link(self):
        config_dir = str(self.context["config_dir"]())
        with self._lock:
            if self._link is None or self._link.config_dir != config_dir:
                self._link = cloudflare_link.Link(config_dir)
            return self._link

    def sign_ins(self):
        """What a run's step can wait for here (app-plugins/README.md)."""
        return [{"connection": "cloudflare", "name": "Cloudflare", "pages": ("Cloudflare", "Account & devices"),
                 "signed_in": lambda: self.link().works()}]

    def _on(self):
        return not self.stopped.is_set()

    def _live(self):
        """Whether this Orc may talk to Cloudflare at all."""
        return self.allow_network and self._on() and not self._pretend()

    def _pretend(self):
        return self.context.get("is_preview", lambda: False)() or self.context.get("is_demo", lambda: False)()

    def follows(self, repo):
        """Whether this project's site is one Orc follows. Another
        plugin that tracks deploys asks, and leaves the site alone when it is."""
        return self._on() and self._site(repo) is not None

    def scan(self, older_than=0):
        """Read the account again on a thread, unless one is already reading
        or the last read is recent."""
        if not self._live() or not self.link().signed_in():
            return
        with self._lock:
            recent = self._last_scan is not None and time.monotonic() - self._last_scan < older_than
            if self._scanning or recent:
                return
            self._scanning, self._last_scan = True, time.monotonic()
        link = self.link()

        def work():
            try:
                cloudflare_sites.scan(link, opener=self.opener)
            except (cloudflare_link.CloudflareError, builds.ApiError, OSError) as error:
                text = cloudflare_sites.explain(error) if isinstance(error, builds.ApiError) else str(error)
                if link.signed_in():
                    with link.change() as state:
                        state["error"] = text
            finally:
                with self._lock:
                    self._scanning = False
        threading.Thread(target=work, name="cloudflare-sites", daemon=True).start()

    def _site(self, repo):
        """What the last read found for a project, or None."""
        state = self.link().state()
        if not self.link().account(state):
            return None
        if not repo:
            return None
        repo = os.path.realpath(os.path.expanduser(repo))
        return self._records(state).get(repo)

    def _records(self, state):
        records = dict(state.get("sites") or {})
        link = self.link()
        for repo, release in handover.releases(link.config_dir):
            if handover.provider(self.root, repo, release, link) and repo not in records:
                records[repo] = {"cloudflare": {"scriptName": release["worker"], "accountId": state["account"]["id"]}}
        return records

    # -- what Orc's core asks (see app-plugins/README.md) --

    def watch_tick(self):
        if self.context.get("owns_native_app") is True:
            self.scan(older_than=SCAN_SECONDS)

    def deploy_providers(self):
        link = self.link()
        state = link.state()
        if not self._on() or not link.account(state):
            return {}
        entries = {repo: cloudflare_sites.tracker_entry(repo, record, state, self.root, link.config_dir)
                   for repo, record in (state.get("sites") or {}).items()}
        # A site found under a new project's name is someone else's until its
        # first deploy has checked, so that deploy comes before any match.
        for repo in state.get("firstDeploy") or {}:
            if waiting := cloudflare_sites.first_deploy(state, repo):
                entries[repo] = cloudflare_sites.first_deploy_entry(repo, waiting, self.root, link.config_dir)
        for repo, release in handover.releases(link.config_dir):
            entries[repo] = handover.provider(self.root, repo, release, link)
        return {repo: entry for repo, entry in entries.items() if entry}

    def first_deploy_target(self):
        """Whether a project with no site yet can be put on Cloudflare."""
        if not self._on():
            return {"state": "off"}
        link = self.link()
        state = link.state()
        account = link.account(state)
        if account and link.missing_scopes(state):
            return {"state": "connect"}
        return {"state": "ready", "account": account} if account else {"state": "connect"}

    def deploy_first(self, repo, account_id):
        """Deploy `repo` after each merge, starting with a new site on this
        account. Without one, stop planning a site that was never made. Answers
        `{"error"}` when it cannot."""
        link = self.link()
        with link.change() as state:
            if not account_id:
                if (state.get("firstDeploy") or {}).pop(repo, None):
                    (state.get("deployAfterMerge") or {}).pop(repo, None)
                return {}
            account = link.account(state) if self._on() else None
            if not account or account["id"] != account_id:
                return {"error": "Cloudflare is connected to another account. Choose again where this ships."}
            if (cloudflare_sites.first_deploy(state, repo) or {}).get("account") != account_id:
                state.setdefault("firstDeploy", {})[repo] = {"account": account_id}
            state.setdefault("deployAfterMerge", {})[repo] = True
        return {}

    def deployment_observations(self, repo, slug):
        record = self._site(repo) if self._live() else None
        if not record:
            return {}
        site = record["cloudflare"]
        key = (record.get("slug"), site["accountId"], site["scriptName"])
        with self._lock:
            kept = self._observed.get(key)
        if kept and time.monotonic() - kept[0] < OBSERVE_SECONDS:
            return kept[1]
        rows = []
        if cloudflare_sites.builds_itself(record):
            try:
                rows = builds.cloudflare_deployments(site, self.link().token(), opener=self.opener)
            except (builds.ApiError, cloudflare_link.CloudflareError):
                return {}
        found = {"deployments": rows, **({"liveUrl": site["liveUrl"]} if site.get("liveUrl") else {})}
        with self._lock:
            self._observed[key] = (time.monotonic(), found)
        return found

    def build_progress(self, row, old):
        record = self._site(row["repo"]) if row["provider"] == "cloudflare" and self._live() else None
        if not record or not cloudflare_sites.builds_itself(record) \
                or record["slug"].casefold() != row["slug"].casefold():
            return {}
        try:
            return builds.build_progress(record["cloudflare"], row, old, self.link().token(), opener=self.opener)
        except cloudflare_link.CloudflareError:
            return {}

    def build_progress_url(self, repo, item):
        record = self._site(repo) if item.get("provider") == "Cloudflare" and self._on() else None
        if not record:
            return None
        site = record["cloudflare"]
        return builds.cloudflare_builds_url(site["accountId"], site["scriptName"], item.get("providerId"))

    def deactivate(self):
        self.stopped.set()
        return True

    # -- HTTP --

    def _summary(self, repo, record, state):
        site = cloudflare_sites.summary(repo, record, state)
        config_dir = self.link().config_dir
        site["owner"] = deploys.cloudflare_guidance({"mainRepoPath": repo}, config_dir)
        settings = project_settings.entry(repo, config_dir)
        if handover.FIELD in settings or project_settings.deploy_command(settings):
            site["canDeploy"] = False
        if handover.FIELD in settings:
            try:
                release, _ = handover.reviewed(settings)
            except cloudflare_link.CloudflareError:
                site["owner"] = "Delivery blocked. Check the saved procedure and project settings."
                return site
            site.update(steps=release["steps"], manual=release["manual"], config=release["config"],
                        branch=release["branch"], environment=release["environment"])
        elif project_settings.deploy_command(settings):
            site["owner"] = "The saved project command runs after merge and takes precedence."
            try:
                spec = handover.procedures.describe(repo, settings["deployCommand"])
            except ValueError:
                pass
            else:
                site.update(steps=spec["steps"], manual=spec["manual"], config=spec["config"],
                            environment="default")
        return site

    def status(self, port):
        link = self.link()
        state = link.state()
        account = link.account(state)
        signed_in = link.signed_in(state)
        sites = [self._summary(repo, record, state) for repo, record in self._records(state).items()]
        with self._lock:
            scanning = self._scanning
        return {
            "paused": link.paused(state), "customClient": bool(state.get("clientId")),
            "clientReady": bool(link.client_id(state)), "port": port, "portReady": port == cloudflare_link.PORT,
            "orcPort": cloudflare_link.PORT, "redirectUri": cloudflare_link.REDIRECT_URI,
            "signedIn": signed_in, "signedInAt": (state.get("signIn") or {}).get("at"), "account": account,
            "accounts": (state.get("accounts") or []) if signed_in and not account else [],
            "sites": sorted(sites, key=lambda site: site["name"].casefold()) if account else [],
            "others": state.get("others") or 0 if account else 0,
            "missing": link.missing_scopes(state) if signed_in else [],
            "scanning": scanning or (signed_in and self._live() and not state.get("checkedAt") and not state.get("error")
                                     and not state.get("accounts")),
            "error": state.get("error"), "notice": state.get("notice"),
        }

    def handle(self, handler, method, path):
        if path not in (ROUTE, RUN_ROUTE, LOG_ROUTE, DEPLOY_ROUTE, FIRST_ROUTE, HANDOVER_ROUTE, cloudflare_link.CALLBACK):
            return False
        if not self._on() and path == cloudflare_link.CALLBACK and method == "GET":
            # A person is looking at this one, so send them where they can turn it on.
            self._send_on(handler, self._settings_page(handler))
        elif not self._on():
            handler.json_error(404, "Cloudflare is unavailable.", False)
        elif not handler._secret_entry_local():
            handler.json_error(403, "Use Cloudflare on the computer running Orc.", False)
        elif path == cloudflare_link.CALLBACK and method == "GET":
            self._callback(handler)
        elif path == ROUTE and method == "GET":
            self.scan(older_than=CARD_SCAN_SECONDS)
            self._respond(handler, self.status(handler.server.server_address[1]))
        elif path in (RUN_ROUTE, LOG_ROUTE) and method == "GET":
            query = parse_qs(urlsplit(handler.path).query)
            self._answer(handler, lambda: self.run_log(query) if path == LOG_ROUTE else self.run_status(query))
        elif path in (ROUTE, DEPLOY_ROUTE, FIRST_ROUTE, HANDOVER_ROUTE) and method == "POST":
            data = handler.read_json_object(4 * 1024)
            if data is None:
                handler.json_error(400, "Send a JSON object.", False)
            elif self._pretend():
                handler.json_error(409, "Use Cloudflare from Orc itself, not from a preview.", False)
            elif path == ROUTE and data.get('action') == 'connect-vaults' and not self.context.get('vault_cloud', lambda: False)():
                handler.json_error(403, 'Cloud vaults are unavailable on this computer.', False)
            elif path == FIRST_ROUTE:
                if (not self._live() or not self.context.get("owns_native_app")
                        or not self.context["project_owner_request"](handler)):
                    handler.json_error(403, "Review the first deploy on the computer running Orc.", False)
                else:
                    self._answer(handler, lambda: first_deploy.review(self, data))
            elif path == HANDOVER_ROUTE:
                if not self._live() or not self.context.get("owns_native_app"):
                    handler.json_error(403, "Change delivery on the computer running Orc.", False)
                else:
                    self._answer(handler, lambda: handover.change(self, data))
            else:
                self._answer(handler, lambda: self.deploy(data) if path == DEPLOY_ROUTE
                             else self.act(data, handler.server.server_address[1]))
        else:
            handler.json_error(405, "That is not something this address does.", False)
        return True

    def _answer(self, handler, call):
        try:
            self._respond(handler, call())
        except builds.ApiError as error:
            handler.json_error(502, cloudflare_sites.explain(error), True)
        except (cloudflare_link.CloudflareError, deploys.DeployError) as error:
            handler.json_error(409, str(error), False)
        except (keychain_secrets.SecretError, OSError):
            handler.json_error(503, "Orc could not save that. Try again.", True)

    def act(self, data, port):
        action = data.get("action")
        link = self.link()
        if action not in ACTIONS:
            raise cloudflare_link.CloudflareError("action must be one of %s" % ", ".join(ACTIONS))
        extra = {}
        if link.paused(link.state()) and action not in ("resume", "disconnect"):
            raise cloudflare_link.CloudflareError("Resume Cloudflare in Account & devices first.")
        if action == "resume":
            if not self._live():
                raise cloudflare_link.CloudflareError("This Orc stays off the network.")
            link.resume()
            self.scan()
        elif action in ("connect", "connect-vaults"):
            if port != cloudflare_link.PORT:
                raise cloudflare_link.CloudflareError("Cloudflare signs in only to Orc on port %d." % cloudflare_link.PORT)
            if not self._live():
                raise cloudflare_link.CloudflareError("This Orc stays off the network.")
            scopes = cloudflare_link.SCOPES
            if action == "connect-vaults":
                scopes += (cloudflare_link.VAULT_SCOPE,)
            extra["signInUrl"] = link.start(
                scopes,
                reauth=link.signed_in(),
                return_to="vaults" if action == "connect-vaults" else None,
            )
        elif action == "disconnect":
            if not link.disconnect():
                extra["warning"] = "Orc forgot the sign-in, but could not reach Cloudflare to end it there."
            self._reset()
        elif action == "save-client":
            link.save_client(data.get("clientId"))
        elif action == "refresh":
            self._reset()
            self.scan()
        elif action == "choose-account":
            with link.change() as state:
                chosen = next((row for row in state.get("accounts") or [] if row["id"] == data.get("account")), None)
                if chosen:
                    state["account"] = chosen
                    state.pop("sites", None)
                    state.pop("checkedAt", None)
            if not chosen:
                raise cloudflare_link.CloudflareError("That is not one of this sign-in's accounts.")
            self.scan()
        else:
            self._deploy_after_merge(link, data.get("repo"), data.get("on"))
        return {**self.status(port), **extra}

    def _reset(self):
        builds.clear_caches()
        with self._lock:
            self._observed.clear()

    @staticmethod
    def _deploy_after_merge(link, repo, on):
        settings = project_settings.entry(repo, link.config_dir) if isinstance(repo, str) else {}
        if project_settings.deploy_command(settings):
            raise cloudflare_link.CloudflareError("The saved project command already deploys this site.")
        if handover.FIELD in settings:
            raise cloudflare_link.CloudflareError("Use orc-cloudflare undo before changing a reviewed release.")
        with link.change() as state:
            record = (state.get("sites") or {}).get(repo) if isinstance(repo, str) else None
            usable = link.account(state) and record and not cloudflare_sites.builds_itself(record) and record.get("wranglerDir")
            if usable and isinstance(on, bool):
                chosen = state.setdefault("deployAfterMerge", {})
                if on:
                    chosen[repo] = True
                else:
                    chosen.pop(repo, None)
        if not usable or not isinstance(on, bool):
            raise cloudflare_link.CloudflareError("Orc does not deploy that site.")

    def _callback(self, handler):
        """Cloudflare's page comes back here, then on to the screen that started it."""
        query = parse_qs(urlsplit(handler.path).query)
        onward = self.link().without_renewal(query)
        if not onward:
            target = self.link().return_to(query)
            onward = self._return_page(handler, target)
            if self.link().finish(query):
                self.context.get("sign_in_finished", lambda: None)()
                self._reset()
                self.scan()
        self._send_on(handler, onward)

    @staticmethod
    def _settings_page(handler):
        return "http://127.0.0.1:%d/#settings/account/cloudflare" % handler.server.server_address[1]

    @classmethod
    def _return_page(cls, handler, target):
        if target == "vaults":
            return "http://127.0.0.1:%d/#vaults/.new/cloudflare" % handler.server.server_address[1]
        return cls._settings_page(handler)

    @staticmethod
    def _send_on(handler, onward):
        handler._respond(302, b"", None, {"Location": onward, "Cache-Control": "no-store"})

    # -- one run's site, for orc-cloudflare --

    def _run_site(self, run_id, *, optional=False):
        meta = self.context["run_meta"](run_id) if isinstance(run_id, str) and run_id else None
        if not meta:
            raise cloudflare_link.CloudflareError("Orc has no run %s." % run_id)
        if not self.link().account():
            raise cloudflare_link.NotConnected()
        record = self._site(meta.get("mainRepoPath"))
        if not record and not optional:
            raise cloudflare_link.CloudflareError(
                "This run's project is not one of the connected account's sites. A project matches by the name in its "
                "Wrangler configuration, or by the GitHub repository Cloudflare builds.")
        return meta, record

    def _builds(self, record):
        site = record["cloudflare"]
        if not cloudflare_sites.builds_itself(record) or not self._live():
            return []
        return [row for row in builds.cloudflare_builds(site["accountId"], site.get("scriptId") or site["scriptName"],
                                                        self.link().token(), self.opener, strict=True)
                if isinstance(row, dict)]

    def run_status(self, query):
        meta, record = self._run_site((query.get("run") or [""])[0], optional=True)
        if not record:
            setup = deploys.unrouted(meta, self.link().config_dir)
            if not setup or not setup.get("worker"):
                raise cloudflare_link.CloudflareError("Orc found no matching Worker or Git build. Check the deploy owner.")
            return {"setup": {key: setup[key] for key in ("worker", "config", "build", "missingDatabases", "problem")},
                    "branch": deploys.target_branch(meta), "account": self.link().account()["name"]}
        state = self.link().state()
        repo = os.path.realpath(os.path.expanduser(meta["mainRepoPath"]))
        deploy = meta.get("deploy") if isinstance(meta.get("deploy"), dict) else None
        return {"site": self._summary(repo, record, state),
                "deploy": {key: deploy.get(key) for key in ("state", "commit", "branch", "error")} if deploy else None,
                "builds": [build_row(item) for item in self._builds(record)[:RUN_BUILDS]]}

    def run_log(self, query):
        """The end of one build's log: the one named, or the newest failed one."""
        _meta, record = self._run_site((query.get("run") or [""])[0])
        wanted = (query.get("build") or [""])[0]
        rows = self._builds(record)
        item = next((row for row in rows if (builds.build_identity(row) == wanted if wanted else failed(row))), None) \
            or (rows[0] if rows and not wanted else None)
        if not item:
            return {"build": None, "lines": []}
        lines = builds.fetch_cloudflare_build_logs(record["cloudflare"]["accountId"], builds.build_identity(item),
                                                   self.link().token(), tail_lines=LOG_LINES, opener=self.opener)
        return {"build": build_row(item), "lines": lines}

    def deploy(self, data):
        """Queue the deploy the user asked for; its card is in the run's Chat."""
        run_id = data.get("runId")
        meta, record = self._run_site(run_id)
        repo = os.path.realpath(os.path.expanduser(meta["mainRepoPath"]))
        settings = project_settings.entry(repo, self.link().config_dir)
        if project_settings.deploy_command(settings):
            raise cloudflare_link.CloudflareError("The project command owns delivery. Check its release steps first.")
        entry = deploys.read_providers(self.link().config_dir).get(repo)
        if entry and (entry.get("pluginId") != "cloudflare" or
                      entry.get("site") != record["cloudflare"]["scriptName"]):
            raise cloudflare_link.CloudflareError("Another provider owns this project. Check the trigger first.")
        release = settings.get(handover.FIELD) or {}
        expected = {"workerId": handover.worker_id(record["cloudflare"]), "releaseId": release.get("id")}
        reconciled = data.get("reconciled") is True
        if reconciled:
            handover.consume_confirmation(self.link(), data, "checked " + run_id)
        error = self.context["ask_deploy"](run_id, expected=expected, reconciled=reconciled)
        if error:
            raise cloudflare_link.CloudflareError(error[0].upper() + error[1:] + ".")
        return {"queued": True, "site": record["cloudflare"]["scriptName"],
                "liveUrl": record["cloudflare"].get("liveUrl")}

    @staticmethod
    def _respond(handler, body):
        handler._respond(200, json.dumps(body).encode(), "application/json", {"Cache-Control": "no-store"})
