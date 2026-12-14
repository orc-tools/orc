"""Opt-in, local Datadog watch. No credentials in configuration or run folders."""
from __future__ import annotations

import json
import re
import threading
import time
from contextlib import closing

import keychain_secrets
from app_plugins import atomic_json

from .client import Datadog, SITES, TAG, Unavailable
from .discovery import RESCAN_SECONDS, bearer, connections, find_targets
from .watch import Releases, analyse, diff_hunk, priority, project_runs

ROOT = "/api/datadog"
INTERVAL = 180
TOKEN = "ORC_DATADOG_ACCESS_TOKEN"


def configuration(data, projects):
    config = {key: data[key].strip() if isinstance(data.get(key), str) else ""
              for key in ("project", "site", "service", "env", "operation", "resource")}
    if config["project"] not in projects:
        raise Unavailable("Choose a project in Orc.")
    if config["site"] not in SITES:
        raise Unavailable("Choose your Datadog site.")
    for key in ("service", "env", "operation"):
        if not TAG.fullmatch(config[key]):
            raise Unavailable("Check the %s. Use letters, digits, dots, dashes or underscores." % key)
    if not re.fullmatch(r"[a-zA-Z0-9_:./#-]{0,180}", config["resource"]):
        raise Unavailable("Use an exact resource such as ExportsController#create or WeeklyDigestJob.")
    return config


def pending_alerts(previous, rows):
    # A sample can leave Datadog's retained set or the rate can cross the threshold again.
    sent = {(row["id"], row["failedVersion"]) for row in previous if row.get("reported")}
    alerts = []
    for row in rows:
        already = (row["id"], row["failedVersion"]) in sent
        matched = row["state"] == "alert" and bool(row["run"])
        if matched and not already:
            alerts.append(row)
        row["reported"] = matched or (already and row["state"] != "recovered")
    return alerts


class Service:
    def __init__(self, context):
        self.context = context
        self.file = context["config_dir"]() / "datadog-watch.json"
        self.lock = threading.RLock()
        self.stop = threading.Event()
        self.worker = None
        self.due = 0
        self.rescan = False
        self.error = ""
        self.feed = {}
        if not context["allow_network"]:
            self.state = {}
            return
        try:
            self.state = json.loads(self.file.read_text(encoding="utf-8"))
        except FileNotFoundError:
            self.state = {}
        except (OSError, ValueError):
            self.state = {}
            self.error = "Orc could not read the saved watch. Connect again."

    def projects(self):
        config, broken = self.context["read_config"]()
        return [] if broken else sorted((config or {}).get("repos") or {})

    def enabled(self):
        return (not self.stop.is_set() and self.context["allow_network"] and not self.context["is_demo"]()
                and self.context["is_enabled"]())

    def save(self, **changes):
        updated = {**self.state, **changes}
        atomic_json(self.file, updated)
        self.state = updated

    def snapshot(self, local):
        with self.lock:
            mcp = "partial" if any("error" in item for feed in self.feed.values() for item in feed.values()) else "ready"
            visible = self.state if local else {k: v for k, v in self.state.items() if k != "suggestions"}
            if not local and visible.get("config"):
                visible["config"] = {k: v for k, v in visible["config"].items() if k != "mcpId"}
            return {**visible, "local": local, "error": self.error, "busy": self.busy(), "mcp": mcp,
                    "connections": connections(self.mcp_store()) if local and self.context["allow_network"] else [],
                    "projects": self.projects() if local else [], "sites": SITES}

    def busy(self):
        return bool(self.worker and self.worker.is_alive())

    def start(self, force=False):
        with self.lock:
            if (self.busy() or not self.state.get("config") or (not force and time.time() < self.due)
                    or not self.enabled()):
                return
            self.rescan = force
            self.due = time.time() + INTERVAL
            self.worker = threading.Thread(target=self.poll, daemon=True, name="datadog-watch")
            self.worker.start()

    def watch_tick(self):
        if self.context["run_schedules"]() and not self.stop.is_set():
            self.start()

    def mcp_store(self):
        return self.context["mcp_store"]() if self.context.get("mcp_store") else None

    def token(self, config):
        if config.get("mcpId"):
            return bearer(self.mcp_store(), config["mcpId"], config["site"])
        token = self.context["read_secret"](TOKEN)
        if not token:
            raise Unavailable("Save a Datadog access token to start the watch.")
        return token

    def targets(self, config, token, projects, runs, now):
        if not config.get("auto"):
            return [config], {}
        cached = self.state.get("targets", [])
        if (not self.rescan and cached and all(item["project"] in projects for item in cached)
                and now - self.state["discovered"] < RESCAN_SECONDS):
            return cached, {}
        with closing(Datadog(config, token, self.enabled, now)) as client:
            found, suggestions, capped = find_targets(client.discover(), projects, runs)
        self.rescan = False
        return found, {"targets": found, "suggestions": suggestions, "discovered": now, "capped": capped}

    @staticmethod
    def collect(client, runs):
        hits = client.metrics("hits")
        errors = client.metrics("errors")
        service_hits = client.metrics("hits", releases=True) if client.config.get("resource") and hits else []
        warning = ""
        try:
            spans = client.samples() if errors else []
        except Unavailable as exc:
            spans = []
            warning = "Run matching needs indexed spans. " + str(exc)
        releases = Releases(client.config["project"], runs)
        return analyse(hits, errors, spans, releases, service_hits), warning

    def poll(self):
        try:
            config = self.state["config"]
            token = self.token(config)
            projects = self.projects()
            runs = project_runs(self.context["run_metas"](), projects, self.context["canonical_path"])
            now = int(time.time())
            targets, changes = self.targets(config, token, projects, runs, now)
            rows, warnings, feed, feeds_by_service = [], [], {}, {}
            for target in targets:
                if not self.enabled():
                    return
                key = target.get("id", "")
                try:
                    watch = configuration({**target, "site": config["site"]}, projects)
                    with closing(Datadog(watch, token, self.enabled, now)) as client:
                        items, warning = self.collect(client, runs[watch["project"]])
                        scope = (watch["service"], watch["env"])
                        if scope not in feeds_by_service:
                            feeds_by_service[scope] = client.context()
                        feed[key] = feeds_by_service[scope]
                        if warning:
                            warnings.append(watch["service"] + " · " + warning)
                        if key:
                            for row in items:
                                row.update(id=key + row["id"], target=key)
                        rows.extend(items)
                except Unavailable as exc:
                    if len(targets) == 1:
                        raise
                    warnings.append(target["service"] + " · " + str(exc))
                    rows.extend(r for r in self.state.get("rows", []) if r.get("target") == key)
            if targets and not feed:
                raise Unavailable(warnings[0])
            if len(targets) > 1:
                rows.sort(key=priority)
            with self.lock:
                if not self.enabled():
                    return
                alerts = pending_alerts(self.state.get("rows", []), rows)
                self.save(rows=rows, checked=now, warning=" ".join(warnings), **changes)
                self.error = ""
                self.feed = feed
                if alerts and self.state.get("notify"):
                    first = alerts[0]
                    source = next(t for t in targets if t.get("id") == first.get("target"))
                    message = ("Check " + first["run"]["title"] if len(alerts) == 1 else
                               "%d resources have new errors. Open the watch list." % len(alerts))
                    self.context["notify_plugin"]("Datadog · " + source["service"], message,
                                                  "#datadog/" + first["id"])
        except Unavailable as exc:
            self.error = str(exc)
        except keychain_secrets.SecretError:
            self.error = "Orc could not read the access token. Unlock the credential store and try again."
        except Exception:
            # Never forward a transport exception containing an authenticated request.
            self.error = "Orc could not refresh this watch. Check the APM data and try again."

    def configure(self, data, previous):
        projects = self.projects()
        if data.get("auto") is True and projects and data.get("site") in SITES:
            config = {"site": data["site"], "auto": True}
        else:
            config = configuration(data, projects)
        token = data.get("token")
        if data.get("mcpId"):
            config["mcpId"] = data["mcpId"]
            self.token(config)
        elif token:
            if not isinstance(token, str) or not re.fullmatch(r"[!-~]{1,4096}", token):
                raise Unavailable("Enter a Datadog access token without spaces.")
            keychain_secrets.save(TOKEN, token)
        elif previous.get("mcpId") or config["site"] != previous.get("site"):
            raise Unavailable("Enter a token for this Datadog site.")
        self.save(config=config, notify=False, checked=None, rows=[], warning="",
                  targets=[], suggestions=[], capped=False, discovered=None)
        if config.get("mcpId") and previous and not previous.get("mcpId"):
            keychain_secrets.delete(TOKEN)

    def action(self, action, data):
        with self.lock:
            if not self.enabled():
                raise Unavailable("Connect from the main Orc app on this computer.")
            if action == "inspect":
                row = next((r for r in self.state.get("rows", []) if r["id"] == data.get("id")), None)
                if not row:
                    raise Unavailable("Refresh the watch list and select a resource.")
                config = self.state["config"]
                target = next((t for t in self.state.get("targets", []) if t["id"] == row.get("target")), config)
                watch = configuration({**target, "site": config["site"]}, self.projects())
                client = Datadog(watch, self.token(config), self.enabled)
            elif action == "activity":
                return self.feed.get(str(data.get("target", "")), {})
            elif action == "refresh":
                self.start(force=True)
            elif action == "notifications":
                if not self.state.get("checked") or type(data.get("notify")) is not bool:
                    raise Unavailable("Wait for the first replay before enabling notifications.")
                self.save(notify=data["notify"])
            elif action in ("save", "choose", "disconnect"):
                if self.busy():
                    raise Unavailable("A check is running. Try again when it finishes.")
                previous = self.state.get("config") or {}
                if action == "disconnect":
                    if previous and not previous.get("mcpId"):
                        keychain_secrets.delete(TOKEN)
                    self.file.unlink(missing_ok=True)
                    self.state = {}
                else:
                    if action == "choose":
                        option = next((t for t in self.state.get("suggestions", []) if t["id"] == data.get("id")), None)
                        if not option:
                            raise Unavailable("Refresh Datadog to find active services.")
                        data = {**option, "project": data.get("project"), "site": previous["site"],
                                "mcpId": previous.get("mcpId")}
                    self.configure(data, previous)
                self.feed = {}
                self.error = ""
                self.start(force=True)
            else:
                raise Unavailable("Unknown Datadog action.")
            if action != "inspect":
                return self.snapshot(True)
        try:
            result = client.inspect(row)
            if row["run"]:
                diff = diff_hunk(client.config["project"], row)
                result["diff"] = {"text": diff} if diff else {"error": "Could not read the matching merge hunk."}
            return result
        finally:
            client.close()

    def handle(self, handler, method, path):
        if path != ROOT and not path.startswith(ROOT + "/"):
            return False
        local = handler._secret_entry_local()
        if not self.context["is_enabled"]() or self.stop.is_set() or self.context["is_demo"]():
            handler.json_error(404, "Datadog is disabled.", False)
            return True
        try:
            if method == "GET" and path == ROOT and (local or handler._signed_in_device()):
                result = self.snapshot(local)
            elif method == "POST" and local and self.context["origin_may_mutate"](handler.headers):
                data = handler.read_json_object(8192)
                if data is None:
                    handler.json_error(400, "Expected Datadog settings.", False)
                    return True
                result = self.action(path[len(ROOT) + 1:], data)
            else:
                handler.json_error(403, "Open Datadog in Orc on this computer.", False)
                return True
            handler._respond(200, json.dumps(result).encode(), "application/json", {"Cache-Control": "no-store"})
        except Unavailable as exc:
            handler.json_error(400, str(exc), False)
        except (keychain_secrets.SecretError, OSError):
            handler.json_error(503, "Could not update the watch. Check the credential store and try again.", True)
        return True

    def deactivate(self):
        self.stop.set()
        return not self.busy()


def activate(context):
    return Service(context)
