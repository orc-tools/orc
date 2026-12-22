"""Settings → Accounts' Amp card: who the Amp CLI is signed in as, and
signing it in or out. Every endpoint answers only Orc on the host, because
the CLI's sign-in belongs to that machine. ``usage`` adds what that account
has left to Subscription usage."""
import hashlib
import json
import os
import shutil
import subprocess
import sys
import threading
import time
from datetime import datetime, timezone

import harnesses

from . import amp_accounts, amp_usage

STATUS = "/api/amp-account"
SIGN_IN = "/api/amp-account/sign-in"
SIGN_OUT = "/api/amp-account/sign-out"
SWITCH = "/api/amp-account/switch"
REMOTE = "Manage Amp sign-in in Orc on the host machine."
# The card polls while a sign-in is open, so a short cache keeps those polls
# and several open tabs from each starting the CLI.
CACHE_SECONDS = 15
USAGE_CACHE_SECONDS = 60
# The browser gives the whole usage reply 25 seconds, and this is spent before
# `amp usage` gets its own share.
USAGE_ACCOUNT_SECONDS = 8
# How long the card keeps showing a sign-in as in progress.
SIGN_IN_WAIT = 300


class Service:
    def __init__(self, context, run=subprocess.run, which=shutil.which, popen=subprocess.Popen,
                 platform=sys.platform, clock=time.monotonic):
        self.home = context["home"]
        self.allow_network = context.get("allow_network", False)
        self.run, self.which, self.popen, self.platform, self.clock = run, which, popen, platform, clock
        self.lock = threading.Lock()
        self.cached = None
        self.signing_until = 0
        self.usage_lock = threading.Lock()
        # (checked at, account, row) for the last usage check, and
        # (account, row) for the last one that read figures. Naming the
        # account is what drops both after a sign-in, sign-out or switch.
        self.usage_cached = None
        self.usage_good = None

    def _probe(self, timeout=20):
        binary = self.which("amp")
        if not binary:
            return {"state": "not-installed"}
        try:
            rows = amp_accounts.list_accounts(binary, run=self.run, timeout=timeout)
        except (OSError, subprocess.SubprocessError, ValueError) as error:
            return {"state": "error", "error": str(error)}
        if not rows:
            return {"state": "signed-out"}
        current = amp_accounts.active_account(rows)
        return {"state": "signed-in", "email": str(current.get("email") or ""),
                "accounts": [{"email": str(row["email"]), "active": row is current} for row in rows if row.get("email")]}

    def status(self, refresh=False, timeout=20):
        with self.lock:
            cached = self.cached
        if refresh or cached is None or self.clock() - cached[0] >= CACHE_SECONDS:
            cached = (self.clock(), self._probe(timeout))
            with self.lock:
                self.cached = cached
            harness = harnesses.get("amp")
            if harness is not None:
                harness.forget_accounts()
        status = dict(cached[1])
        with self.lock:
            if status["state"] == "signed-in":
                self.signing_until = 0
            status["signingIn"] = self.clock() < self.signing_until
        return status

    def usage(self, refresh):
        """What the signed-in account has left, as one Subscription usage row.
        Orc's own check for a login comes first: `amp usage` signed out would
        wait for a browser sign-in nobody asked for."""
        if not self.allow_network:
            return []
        asked = self.clock()
        with self.usage_lock:
            # Checks queue here. One that started since this was asked answers
            # it too, so a slow Amp cannot outlast the browser's wait.
            if self.usage_cached and self.usage_cached[0] > asked:
                refresh = False
            login = self.status(refresh, timeout=USAGE_ACCOUNT_SECONDS)
            key = os.environ.get("AMP_API_KEY")
            if login["state"] == "not-installed" or (login["state"] == "signed-out" and not key):
                self.usage_good = None
                return []
            account = "key:" + hashlib.sha256(key.encode()).hexdigest() if key else login.get("email")
            cached = self.usage_cached
            if not refresh and cached and cached[1] == account and self.clock() - cached[0] < USAGE_CACHE_SECONDS:
                return [cached[2]]
            started = self.clock()
            now = datetime.now(timezone.utc)
            try:
                if login["state"] == "error" and not key:
                    raise amp_usage.UsageError("Orc could not check who Amp is signed in as. Try again shortly.")
                row = amp_usage.row(amp_usage.run_usage(self.which("amp") or "amp", self.run), now)
                if row["status"] == "available":
                    # A turn can switch accounts between the two commands, so
                    # the figures belong to the login they came with.
                    self.usage_good = (account if key else row["email"] or account, row)
            except amp_usage.UsageError as error:
                good = self.usage_good
                # With no answer about who is signed in, the last login stands.
                if good and account in (good[0], None):
                    row = {**good[1], "stale": True, "message": str(error)}
                else:
                    row = {"provider": "amp", "label": "Amp", "status": "unavailable", "windows": [],
                           "message": str(error), "checkedAt": now.isoformat()}
            self.usage_cached = (started, account, row)
            return [row]

    def sign_in(self):
        binary = self.which("amp")
        if not binary:
            raise ValueError("Install the Amp CLI first.")
        command = [binary, "login"]
        # Like Claude Code's login, Amp's may ask for a code, so on the Mac it
        # runs where the person can type.
        if self.platform == "darwin":
            folder = self.home / ".orc" / "agent-login"
            folder.mkdir(parents=True, exist_ok=True)
            script = folder / "amp.command"
            script.write_text("#!/bin/sh\nexec " + " ".join(_sh(part) for part in command) + "\n")
            script.chmod(0o700)
            command = ["open", "-a", "Terminal", str(script)]
        self.popen(command, env=dict(os.environ), stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                   stderr=subprocess.DEVNULL, start_new_session=True)
        with self.lock:
            self.signing_until = self.clock() + SIGN_IN_WAIT
            self.cached = None
        return self.status()

    def sign_out(self, account=None):
        binary = self.which("amp")
        if not binary:
            raise ValueError("Install the Amp CLI first.")
        command = [binary, "logout"]
        if isinstance(account, str) and account.strip():
            command.append(account.strip())
        done = self.run(command, capture_output=True, text=True, timeout=30, stdin=subprocess.DEVNULL)
        with self.lock:
            self.cached = None
            self.signing_until = 0
        if done.returncode != 0:
            raise ValueError((done.stderr or done.stdout or "").strip()[:200] or "amp logout failed")
        return self.status(refresh=True)

    def switch(self, account):
        if not isinstance(account, str) or not account.strip():
            raise ValueError("Choose an Amp account.")
        binary = self.which("amp")
        if not binary:
            raise ValueError("Install the Amp CLI first.")
        done = self.run([binary, "account", "switch", account.strip()], capture_output=True, text=True,
                        timeout=30, stdin=subprocess.DEVNULL)
        with self.lock:
            self.cached = None
        if done.returncode != 0:
            raise ValueError((done.stderr or done.stdout or "").strip()[:200] or "amp account switch failed")
        return self.status(refresh=True)

    def _read_account_arg(self, handler):
        try:
            length = int(handler.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        if length <= 0:
            return None
        if length > 4096:
            raise ValueError("Request body is too large.")
        raw = handler.rfile.read(length)
        try:
            payload = json.loads(raw)
        except ValueError as error:
            raise ValueError("Expected JSON.") from error
        if not isinstance(payload, dict):
            raise ValueError("Expected a JSON object.")
        return payload.get("account")

    def handle(self, handler, method, path):
        if path not in (STATUS, SIGN_IN, SIGN_OUT, SWITCH) or (path == STATUS) != (method == "GET"):
            return False
        if not handler._secret_entry_local():
            handler.json_error(403, REMOTE, False)
            return True
        try:
            if path == SIGN_IN:
                data = self.sign_in()
            elif path == SIGN_OUT:
                data = self.sign_out(self._read_account_arg(handler))
            elif path == SWITCH:
                data = self.switch(self._read_account_arg(handler))
            else:
                data = self.status(refresh="refresh=1" in handler.path.partition("?")[2].split("&"))
        except (OSError, subprocess.SubprocessError, ValueError) as error:
            handler.json_error(400 if isinstance(error, ValueError) else 500, str(error), False)
            return True
        handler._respond(200, json.dumps(data).encode(), "application/json", {"Cache-Control": "no-store"})
        return True

    def deactivate(self):
        return True


def _sh(value):
    return "'" + str(value).replace("'", "'\\''") + "'"


def activate(context):
    return Service(context)
