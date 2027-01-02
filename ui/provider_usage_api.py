"""Provider usage routes and saved per-account settings."""
import hashlib
import json
import re
import time
from urllib.parse import parse_qs

import manual_resets
import peer_link
import peer_view
import provider_usage


# Weekly windows the viewer left out of the sidebar usage bar, as
# "<account>|<label>" keys. They live with the host so every device that
# opens it shows the same bar.
USAGE_EXCLUDED_WINDOWS_MAX = 100
MAX_CLAIM_IDS = 32
CELEBRATION_LIFETIME = 7 * 24 * 60 * 60


def plan_renewal_days(config):
    """Plan renewal days set by hand in Settings, keyed by usage account."""
    ui = config.get("ui") if isinstance(config.get("ui"), dict) else {}
    days = ui.get("planRenewalDays")
    return days if isinstance(days, dict) else {}


def usage_excluded_windows(config):
    """Usage windows left out of the sidebar bar, keyed "<account>|<label>",
    or None until this host has saved a choice."""
    ui = config.get("ui") if isinstance(config.get("ui"), dict) else {}
    saved = ui.get("usageExcludedWindows")
    return [key for key in saved if isinstance(key, str)] if isinstance(saved, list) else None


def hidden_usage(config):
    """Plugins whose row this computer leaves out of the sidebar, by provider id."""
    ui = config.get("ui") if isinstance(config.get("ui"), dict) else {}
    saved = ui.get("hiddenUsage")
    return [provider for provider in saved if isinstance(provider, str)] if isinstance(saved, list) else []


class Service:
    def __init__(self, *, read_config, config_guard, write_config, plugin_usage, name_usage,
                 auto_reset, preview, may_mutate, claude_auto_reset=None,
                 tickets=None, reminders_on=None, open_terminal=None, link=None):
        self.link = link
        self.read_config = read_config
        self.config_guard = config_guard
        self.write_config = write_config
        self.plugin_usage = plugin_usage
        self.name_usage = name_usage
        self.auto_reset = auto_reset
        self.claude_auto_reset = claude_auto_reset
        self.preview = preview
        self.may_mutate = may_mutate
        self.tickets = tickets
        self.reminders_on = reminders_on
        self.open_terminal = open_terminal
        self._last_usage = None

    def save_plan_renewal_day(self, account, day):
        """Save or clear (None) one account's manual renewal day in config.json,
        keeping every other key."""
        if not isinstance(account, str) or account not in provider_usage.account_keys():
            raise ValueError("Unknown account.")
        if day is not None and not provider_usage.valid_renewal_day(day):
            raise ValueError("Enter a day of the month from 1 to 31.")
        with self.config_guard():
            config, _, error = self.read_config()
            if error:
                raise OSError("config.json could not be read")
            saved = plan_renewal_days(config)
            days = {key: value for key, value in saved.items() if key != account}
            if day is not None:
                days[account] = day
            if days != saved:
                ui = config.get("ui") if isinstance(config.get("ui"), dict) else {}
                _, error = self.write_config({**config, "ui": {**ui, "planRenewalDays": days}})
                if error:
                    raise OSError(error)
            return days

    def save_usage_excluded_window(self, account, label, excluded):
        """Leave one account's model-specific weekly window out of the sidebar bar
        (excluded=True) or count it again, keeping every other config key."""
        if not isinstance(account, str) or account not in provider_usage.account_keys():
            raise ValueError("Unknown account.")
        if (not isinstance(label, str) or len(label) > 80 or "|" in label
                or not (label.startswith("Weekly · ") or label.endswith(" · Weekly"))):
            raise ValueError("Only a model's own weekly window can be left out.")
        if not isinstance(excluded, bool):
            raise ValueError("Send excluded as true or false.")
        key = f"{account}|{label}"
        with self.config_guard():
            config, _, error = self.read_config()
            if error:
                raise OSError("config.json could not be read")
            saved = usage_excluded_windows(config) or []
            result = [entry for entry in saved if entry != key] + ([key] if excluded else [])
            result = result[-USAGE_EXCLUDED_WINDOWS_MAX:]
            ui = config.get("ui") if isinstance(config.get("ui"), dict) else {}
            if result != ui.get("usageExcludedWindows"):
                _, error = self.write_config({**config, "ui": {**ui, "usageExcludedWindows": result}})
                if error:
                    raise OSError(error)
            return result

    def save_manual_resets(self, account, data):
        """Save one Claude login's own reset count, expiry and reminder,
        keeping every other config key."""
        name = self.claude_login(account)
        with self.config_guard():
            config, _, error = self.read_config()
            if error:
                raise OSError("config.json could not be read")
            saved = manual_resets.saved(config)
            previous = saved.get(account)
            entry = manual_resets.checked(data, previous, reminders_on=self.reminders_on())
            entry = manual_resets.sync_reminder(self.tickets(), previous, entry, name)
            entries = {key: value for key, value in saved.items() if key != account}
            if entry["count"]:
                entries[account] = entry
            if entries != saved:
                ui = config.get("ui") if isinstance(config.get("ui"), dict) else {}
                _, error = self.write_config({**config, "ui": {**ui, "manualResets": entries}})
                if error:
                    if entry.get("reminder") != (previous or {}).get("reminder"):
                        # Nothing would point at the new reminder, so close it.
                        manual_resets.sync_reminder(self.tickets(), entry, manual_resets.public(None), name)
                    raise OSError(error)
            return manual_resets.public(entry)

    def claude_login(self, account):
        """The name the user gave a Claude login, or "" for one never renamed."""
        provider, _, folder = account.partition(":") if isinstance(account, str) else ("", "", "")
        if provider != "claude" or account not in provider_usage.account_keys():
            raise ValueError("Unknown Claude login.")
        row = {"provider": provider, **({"account": folder} if folder else {})}
        self.name_usage([row])
        return row.get("name", "")

    def _record_celebration(self, digest, attempt, related=()):
        owner = hashlib.sha256(attempt.encode()).hexdigest()
        with self.config_guard():
            config, _, error = self.read_config()
            if error:
                raise OSError("config.json could not be read")
            ui = config.get("ui") if isinstance(config.get("ui"), dict) else {}
            claims = ui.get("resetCelebrations")
            # Expire a whole attempt together, after the viewer's pending
            # lifetime. Give pre-upgrade claims a full week on first write.
            now = time.time()
            saved = ui.get("resetCelebrationTimes")
            saved = saved if isinstance(saved, dict) else {}
            times = {}
            active = {}
            for key, value in (claims.items() if isinstance(claims, dict) else ()):
                if not isinstance(value, str):
                    continue
                at = saved.get(value, now)
                if isinstance(at, (int, float)) and now - at <= CELEBRATION_LIFETIME:
                    times[value] = at
                    active[key] = value

            # A partial report may arrive first. Extend that winner to the
            # other windows under the same lock, even when denying playback.
            keys = (digest, *related)
            winner = next((active[key] for key in keys if key in active), owner)
            if any(key not in active for key in keys):
                for key in keys:
                    active.setdefault(key, winner)
                times[winner] = now
                ui = {**ui, "resetCelebrations": active, "resetCelebrationTimes": times}
                _, error = self.write_config({**config, "ui": ui})
                if error:
                    raise OSError(error)
            return winner == owner

    def _claim_celebration(self, digest, attempt, related=()):
        link = self.link
        peers = link.peers() if link and not link.turned_off() else []
        if not peers:
            return self._record_celebration(digest, attempt, related)
        # Choose from the whole group, including sleeping computers. Changing the
        # owner on disconnect lets both sides win while they cannot see each other.
        here = link.own_fingerprint()
        owner = min([here, *(peer["fingerprint"] for peer in peers)])
        if owner == here:
            return self._record_celebration(digest, attempt, related)
        if not link.is_online(owner):
            raise OSError("Waiting for the linked computer")
        try:
            def request(body):
                return link.orc_request("POST", "/api/provider-usage/celebration", body,
                                        timeout=3, fingerprint=owner)

            body = {"digest": digest, "attempt": attempt}
            status, result = request({**body, "related": related} if related else body)
            if related and status == 400:
                # Older owners only understand the highlighted window.
                status, result = request(body)
        except peer_link.LinkError as error:
            raise OSError("Waiting for the linked computer") from error
        if status != 200 or not isinstance(result, dict) or not isinstance(result.get("play"), bool):
            raise OSError("Could not check the other computer")
        return result["play"]

    def post_celebration(self, handler):
        if self.preview():
            return handler.send_body(b'{"play": true}', "application/json")
        data = handler.read_json_object(32768) or {}
        attempt = data.get("attempt")
        if not isinstance(attempt, str) or not re.fullmatch("[0-9a-f]{32}", attempt):
            return handler.json_error(400, "Invalid celebration attempt.")
        related = data.pop("related", [])
        if not isinstance(related, list) or len(related) >= MAX_CLAIM_IDS:
            return handler.json_error(400, "Invalid celebration.")
        try:
            if set(data) == {"event", "attempt"}:
                events = [data["event"], *related]
                if not all(isinstance(event, str) and event for event in events):
                    return handler.json_error(400, "Invalid celebration.")
                digest, *others = [hashlib.sha256(event.encode()).hexdigest() for event in events]
                play = self._claim_celebration(digest, attempt, others)
            elif (set(data) == {"digest", "attempt"} and all(
                    isinstance(key, str) and re.fullmatch("[0-9a-f]{64}", key)
                    for key in [data["digest"], *related])):
                play = self._record_celebration(data["digest"], attempt, related)
            else:
                return handler.json_error(400, "Invalid celebration.")
        except OSError:
            return handler.json_error(503, "Could not check this celebration.")
        return handler.send_body(json.dumps({"play": play}).encode(), "application/json")

    def post_manual_resets(self, handler):
        data = handler.read_json_object(1024)
        if data is None or set(data) != {"account", *manual_resets.FIELDS}:
            return handler.json_error(400, "Send an account, count, expiresOn and remindDays.")
        try:
            saved = self.save_manual_resets(data["account"], data)
        except ValueError as error:
            return handler.json_error(400, str(error))
        except OSError as error:
            return handler.json_error(500, str(error))
        return handler.send_body(json.dumps({"manualResets": saved}).encode(), "application/json")

    def post_open_limit_reset(self, handler):
        """Start Claude Code on one login with /limit-reset, in a new terminal
        tab at a project's root. Claude Code asks before it spends a reset."""
        if self.preview():
            return handler.json_error(409, "Opening Claude Code is disabled in previews.")
        data = handler.read_json_object(4096)
        if data is None or set(data) != {"account", "project"}:
            return handler.json_error(400, "Send an account and a project.")
        try:
            self.claude_login(data["account"])
        except ValueError as error:
            return handler.json_error(400, str(error))
        env = provider_usage.claude_accounts.launch_env(
            data["account"].partition(":")[2] or provider_usage.claude_accounts.DEFAULT)
        try:
            tab = self.open_terminal(data["project"], "claude /limit-reset", "/limit-reset", env)
        except OSError as error:
            return handler.json_error(500, str(error))
        if tab is None:
            return handler.json_error(404, "Pick a project on the home screen first. The terminal opens there.")
        return handler.send_body(json.dumps({**tab, "ok": True}).encode(), "application/json")

    def post_codex_auto_reset(self, handler):
        data = handler.read_json_object(1024)
        if data is None:
            return handler.json_error(400, "Send an account and whether to enable auto-reset.")
        keys = set(data)
        provider = data.get("provider", "codex")
        if (keys not in ({"account", "enabled"}, {"provider", "account", "enabled"})
                or provider not in ("codex", "claude")
                or not isinstance(data.get("account"), str) or not isinstance(data.get("enabled"), bool)):
            return handler.json_error(400, "Send an account and whether to enable auto-reset.")
        reset = (self.claude_auto_reset() if callable(self.claude_auto_reset) else None) if provider == "claude" else self.auto_reset()
        if reset is None:
            return handler.json_error(409, "Auto-reset is available on your Orc host.")
        label = "Claude" if provider == "claude" else "Codex"
        try:
            status = reset.set_enabled(data["account"], data["enabled"])
        except ValueError as error:
            return handler.json_error(409, str(error))
        except OSError:
            return handler.json_error(500, f"Could not save {label} auto-reset.")
        field = "claudeAutoReset" if provider == "claude" else "codexAutoReset"
        return handler.send_body(json.dumps({field: status}).encode(), "application/json")

    def post_provider_reset(self, handler):
        if self.preview():
            return handler.json_error(409, "Reset redemption is disabled in previews.")
        data = handler.read_json_object(1024)
        if data is None or data.get('confirmed') is not True:
            return handler.json_error(400, "Confirm spending one usage limit reset.")
        provider = data.get("provider", "codex")
        if provider not in ("codex", "claude"):
            return handler.json_error(400, "Unsupported provider.")
        account = data.get("account")
        label = "Claude" if provider == "claude" else "Codex"
        if account is not None and (not isinstance(account, str) or not account):
            return handler.json_error(400, f"Invalid {label} account.")
        try:
            if provider == "claude":
                result = (provider_usage.redeem_claude_reset(data.get('idempotencyKey'), account=account)
                          if account else provider_usage.redeem_claude_reset(data.get('idempotencyKey')))
            else:
                result = (provider_usage.redeem_reset(data.get('idempotencyKey'), account=account)
                          if account else provider_usage.redeem_reset(data.get('idempotencyKey')))
        except ValueError as error:
            return handler.json_error(400, str(error))
        except provider_usage.ProbeError as error:
            return handler.json_error(502, str(error))
        return handler.send_body(json.dumps(result).encode(), "application/json")

    def post_plan_renewal_day(self, handler):
        data = handler.read_json_object(1024)
        if data is None or set(data) != {"account", "day"}:
            return handler.json_error(400, "Send an account and a day of the month.")
        account, day = data["account"], data["day"]
        try:
            days = self.save_plan_renewal_day(account, day)
        except ValueError as error:
            return handler.json_error(400, str(error))
        except OSError as error:
            return handler.json_error(500, str(error))
        provider, _, name = account.partition(":")
        return handler.send_body(json.dumps({"account": account, "renewal": provider_usage.renewal(
            provider, name or None, days)}).encode(), "application/json")

    def post_usage_excluded_window(self, handler):
        data = handler.read_json_object(1024)
        if data is None or set(data) != {"account", "label", "excluded"}:
            return handler.json_error(400, "Send an account, a window label and excluded.")
        try:
            saved = self.save_usage_excluded_window(data["account"], data["label"], data["excluded"])
        except ValueError as error:
            return handler.json_error(400, str(error))
        except OSError as error:
            return handler.json_error(500, str(error))
        return handler.send_body(json.dumps({"excludedWindows": saved}).encode(), "application/json")

    def get(self, handler, path):
        if path != "/api/provider-usage":
            return False
        query = parse_qs(handler.path.partition("?")[2])
        # Returning to this computer has no view proxy. Keep its last reply in
        # memory for the sidebar, without extending the provider probe caches.
        started = time.monotonic()
        login = provider_usage.login_revision
        saved = self._last_usage
        if (not query and handler.headers.get(peer_view.ARRIVAL_HEADER) == "1"
                and handler.headers.get(peer_view.REFRESH_HEADER) != "1" and saved
                and saved[1] is login and started - saved[0] <= peer_view.SWR_MAX_AGE_S):
            handler._respond(200, saved[2], "application/json",
                             {peer_view.STALE_HEADER: "1", "Cache-Control": "no-store"})
            return True
        config = self.read_config()[0]
        # Asked per request, not from the runtime's context, so a server
        # whose runs folder moved after start never asks plugins to go online.
        usage = provider_usage.snapshot(refresh=query.get("refresh") == ["1"],
                                        renewal_days=plan_renewal_days(config),
                                        plugin_usage=self.plugin_usage())
        self.name_usage(usage["providers"])
        counted = manual_resets.saved(config)
        for row in usage["providers"]:
            if row["provider"] == "claude":
                key = f"claude:{row['account']}" if row.get("account") else "claude"
                row["manualResets"] = manual_resets.public(counted.get(key))
        reset = self.auto_reset()
        claude_reset = self.claude_auto_reset() if callable(self.claude_auto_reset) else None
        usage = {**usage, "excludedWindows": usage_excluded_windows(config),
                 "hiddenUsage": hidden_usage(config), "reminders": self.reminders_on(),
                 "codexAutoReset": reset.status() if reset else None,
                 "codexAutoResets": reset.statuses() if reset else {},
                 "claudeAutoResets": claude_reset.statuses() if claude_reset else {}}
        body = json.dumps(usage).encode()
        if not self._last_usage or started >= self._last_usage[0]:
            self._last_usage = (started, login, body)
        handler.send_body(body, "application/json")
        return True

    def post(self, handler, path):
        action = self.POST.get(path)
        if action is None:
            return False
        if not self.may_mutate(handler.headers):
            handler.json_error(403, "cross-site POST rejected")
        else:
            action(self, handler)
        return True

    POST = {
        "/api/provider-usage/celebration": post_celebration,
        "/api/provider-usage/auto-reset": post_codex_auto_reset,
        "/api/provider-usage/redeem-reset": post_provider_reset,
        "/api/provider-usage/renewal-day": post_plan_renewal_day,
        "/api/provider-usage/manual-resets": post_manual_resets,
        "/api/provider-usage/open-limit-reset": post_open_limit_reset,
        "/api/provider-usage/excluded-window": post_usage_excluded_window,
    }
