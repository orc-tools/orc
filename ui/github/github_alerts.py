"""Private GitHub App registration, webhook lifecycle and personal alert history."""
from collections import deque
from contextlib import closing, contextmanager
import atexit
import hashlib
import hmac
import html
import json
import re
import secrets
import sqlite3
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import parse_qs, quote, urlsplit
from urllib.request import Request, urlopen

import keychain_secrets
import zerohands_review
from github_provider import component

from .receiver import PATH, Receiver

personal = component("personal_alerts")
API = "/api/github/alerts"
CATEGORIES = ("comments", "reviews", "checks")
SECRET = "orc.github.webhook"
DATABASE = "github-alerts.sqlite"
OWNER = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?")
EVENTS = ["pull_request", "pull_request_review", "pull_request_review_comment", "issue_comment",
          "check_run", "workflow_run", "status"]
POLL_SECONDS = 60
FULL_SECONDS = 15 * 60
HOLD_SECONDS = 5


class Alerts:
    def __init__(self, context):
        self.ctx = context
        self.snapshot = None
        self.board = None
        self.next_full = 0
        self.last_scan = 0
        self.failures = 0
        self.ready = False
        self.init_lock = threading.Lock()
        self.lock = threading.RLock()
        self.wake = threading.Event()
        self.inbox = deque(maxlen=256)
        self.inbox_lock = threading.Lock()
        self.earliest_scan = 0
        self.closed = threading.Event()
        self.thread = None
        self.receiver = None
        self.registration = None
        self.last_delivery = None
        self.signature_error = False
        self.error = ""
        self.poll_error = ""
        self.next_restore = 0
        self.next_scan = 0
        self.held = {}

    def available(self):
        return (self.ctx.get("allow_network") and self.ctx.get("owns_native_app") and not self.closed.is_set())

    @contextmanager
    def database(self):
        root = Path(self.ctx["config_dir"]())
        folder = root / "github"
        folder.mkdir(mode=0o700, parents=True, exist_ok=True)
        with closing(sqlite3.connect(folder / DATABASE, timeout=5, uri=True)) as db, db:
            if not self.ready:
                with self.init_lock:
                    if not self.ready:
                        self.initialize(db, root)
                        self.ready = True
            yield db

    @staticmethod
    def initialize(db, root):
        db.execute("CREATE TABLE IF NOT EXISTS prefs (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
        db.execute("CREATE TABLE IF NOT EXISTS seen (id TEXT PRIMARY KEY, stamp REAL NOT NULL)")
        db.execute("CREATE INDEX IF NOT EXISTS seen_stamp ON seen(stamp)")
        if db.execute("SELECT 1 FROM prefs WHERE key='initialized'").fetchone():
            return
        # Older installations stored this database under the providing plugin's ID.
        # Never follow a link or choose between conflicting histories.
        sources = [path for path in root.glob("*/" + DATABASE)
                   if path.parent.name != "github" and re.fullmatch(r"[a-z0-9-]+", path.parent.name)
                   and not path.parent.is_symlink() and not path.is_symlink() and path.is_file()]
        with db:
            if len(sources) == 1:
                legacy = sources[0]
                db.execute("ATTACH DATABASE ? AS legacy", (legacy.resolve().as_uri() + "?mode=ro",))
                db.execute("INSERT OR IGNORE INTO prefs SELECT key, value FROM legacy.prefs "
                           "WHERE key IN ('since','enabled','owner','endpoint','last_delivery')")
                db.execute("INSERT OR IGNORE INTO seen SELECT id, stamp FROM legacy.seen")
                db.execute("INSERT OR IGNORE INTO prefs VALUES ('legacyPlugin', ?)", (legacy.parent.name,))
            db.execute("INSERT OR IGNORE INTO prefs VALUES ('initialized','1')")

    def settings(self):
        with self.database() as db:
            return dict(db.execute("SELECT key, value FROM prefs"))

    def preferences(self):
        prefs = self.settings()
        return {name: prefs.get(name) != "off" for name in CATEGORIES}

    def read(self, key, default=None):
        with self.database() as db:
            row = db.execute("SELECT value FROM prefs WHERE key=?", (key,)).fetchone()
        return row[0] if row else default

    def save(self, **settings):
        with self.database() as db:
            db.executemany("INSERT OR REPLACE INTO prefs VALUES (?,?)", settings.items())

    def tick(self):
        if self.thread is not None:
            return
        if not self.available():
            self.disconnect()
            return
        with self.lock:
            if self.thread is None:
                self.thread = threading.Thread(target=self.work, daemon=True, name="personal-github-alerts")
                self.thread.start()
                atexit.register(self.stop)

    def authored(self):
        """Your open PRs as the last scan read them: (viewer, records, when
        that scan began), or None once it is a minute old."""
        board = self.board
        if board and 0 <= time.time() - board[0] < POLL_SECONDS and self.available():
            return board[1], board[2], board[0]
        return None

    def recent_checks(self, since):
        snapshot = self.snapshot
        if snapshot and self.last_scan >= since and self.authored():
            return snapshot.checks or {}
        return {}

    def work(self):
        while not self.closed.is_set():
            try:
                self.step(time.time())
            except (ValueError, OSError, RuntimeError, sqlite3.Error, KeyError, TypeError) as exc:
                self.poll_error = str(exc)
                self.failures = min(self.failures + 1, 5)
                self.next_scan = self.earliest_scan = time.time() + POLL_SECONDS * 2 ** (self.failures - 1)
                self.next_full = 0
            self.closed.wait(1)

    def step(self, now):
        if self.held:
            self.release(now)
        # Wall time advances while the Mac sleeps. Do one catch-up, never one per missed tick.
        if self.last_scan and now < self.last_scan:
            self.next_scan = now
        if self.last_scan and (now - self.last_scan > POLL_SECONDS + 10 or now < self.last_scan):
            self.next_full = 0
        due = now >= self.next_scan or (self.wake.is_set() and now >= self.earliest_scan)
        if not due and time.monotonic() < self.next_restore:
            return
        if not self.available():
            self.disconnect()
            self.next_scan = now + POLL_SECONDS
            self.next_restore = time.monotonic() + 30
            self.wake.clear()
            return
        self.restore()
        if due:
            self.wake.clear()
            self.earliest_scan = now + 3
            if now >= self.next_scan:
                self.next_scan = now + POLL_SECONDS
            self.scan()

    def scan(self):
        if not self.available() or not self.ctx["github_poll_allowed"]():
            self.board = None
            self.next_full = 0
            return
        if not any(self.preferences().values()) or not self.ctx["github_account"]():
            self.next_full = 0
            self.board = None
            return
        with self.inbox_lock:
            deliveries = tuple(self.inbox)
        now = time.time()
        since = self.read("since")
        if since is None:
            since = str(now)
            self.save(since=since)
        full = now >= self.next_full
        snapshot, board, events = personal.scan(deliveries, None if full else self.snapshot)
        if not self.available() or not self.ctx["github_poll_allowed"]():
            return
        # The first account inherits the original cutoff and event IDs on upgrade.
        account = "since:" + snapshot.viewer.casefold()
        with self.database() as db:
            prefs = dict(db.execute("SELECT key, value FROM prefs"))
            if account not in prefs:
                cutoff = now if any(k.startswith("since:") for k in prefs) else float(since)
                db.execute("INSERT INTO prefs VALUES (?,?)", (account, str(cutoff)))
            else:
                cutoff = float(prefs[account])
            floor = max(cutoff, now - 30 * 86400)
        pending = {}
        for event in events:
            stamp = datetime.fromisoformat(event.at.replace("Z", "+00:00")).timestamp()
            setting = prefs.get(event.category, "0")
            if setting == "off" or stamp < max(floor, float(setting)):
                continue
            digest = hashlib.sha256((event.pr + "|" + event.key).encode()).hexdigest()
            pending.setdefault(digest, (event, stamp))
        # Look up only this scan's candidates, even with a month of saved history.
        with self.database() as db:
            keys = list(pending)
            for start in range(0, len(keys), 500):
                batch = keys[start:start + 500]
                marks = ",".join("?" for _ in batch)
                for (digest,) in db.execute(f"SELECT id FROM seen WHERE id IN ({marks})", batch):
                    del pending[digest]
            if full:
                db.execute("DELETE FROM seen WHERE stamp < ?", (now - 30 * 86400,))
        # A webhook for a review can beat the one for its comments, so hold
        # discussion news from deliveries briefly and send the burst as one alert.
        for digest, (event, stamp) in pending.items():
            if digest not in self.held:
                wait = HOLD_SECONDS if deliveries and event.kind == "github-discussion" else 0
                self.held[digest] = (event, stamp, now + wait)
        if not self.release(now, snapshot):
            return
        with self.inbox_lock:
            for event in deliveries:
                if event in self.inbox:
                    self.inbox.remove(event)
        self.snapshot = snapshot
        self.board = (now, snapshot.viewer, board)
        self.last_scan = now
        if full:
            self.next_full = now + FULL_SECONDS
        self.failures = 0
        self.poll_error = ""

    def release(self, now, snapshot=None):
        """Send each held burst once all of its parts are due; False if Orc went unavailable."""
        groups = personal.bursts([(event, stamp, digest) for digest, (event, stamp, _) in self.held.items()])
        for group in groups:
            if max(self.held[digest][2] for _, _, digest in group) > now:
                continue
            if not self.available():
                return False
            with self.database() as db:
                fresh = [(event, stamp, digest) for event, stamp, digest in group
                         if not db.execute("SELECT 1 FROM seen WHERE id=?", (digest,)).fetchone()]
            for _, _, digest in group:
                del self.held[digest]
            if not fresh:
                continue
            self.send([(event, digest) for event, _, digest in fresh], snapshot)
            # Saved in a write of its own, as sending can wait on GitHub while
            # a webhook saves here too. What was not sent is found again.
            with self.database() as db:
                db.executemany("INSERT OR IGNORE INTO seen VALUES (?,?)", [(digest, stamp) for _, stamp, digest in fresh])
        return True

    def send(self, fresh, snapshot):
        """One alert for a burst of news, and its card in the run's Chat."""
        said = [event for event, _ in fresh]
        event = personal.combined(said)
        chat, extra = event, ()
        if event.bot and zerohands_review.is_reviewer(event.actor):
            records = (snapshot or self.snapshot).records
            verdict = next((row.get("zerohands", {}) for row in records.values()
                            if row and row.get("url") == event.pr), {})
            said = [item for item in said
                    if not zerohands_review.covered_by_approval(verdict, item.actor, item.at)]
            chat = personal.combined(said) if said else None
            extra = (event.actor, verdict.get("risk"))
        ask = self.review_ask(event, snapshot or self.snapshot)
        lead = chat or event
        digest = next(digest for item, digest in fresh if item.key == lead.key)
        run = self.ctx["github_chat_alert"](lead.pr, lead.kind, lead.message, lead.url, digest, lead.at,
                                            *extra, comment=personal.comment(said),
                                            feedback=personal.feedback(said),
                                            approval=not chat or any(item.approval for item in said),
                                            card=bool(chat), asked=bool(ask))
        # A comment that brought a settled run back, or news that the run's
        # own pop-up brings with its buttons, leads to that run.
        title, link = ((run["title"], "#" + quote(run["runId"], safe="")) if run else
                       (event.pr.removeprefix("https://github.com/").replace("/pull/", "#"), event.url))
        options = {"detail": "\u201c" + event.snippet + "\u201d"} if event.snippet else {}
        if ask:
            options["ask"] = ask
        elif run and run.get("prompted"):
            options["quiet"] = True
        # The same news can lead to a local run here and a GitHub URL elsewhere.
        self.ctx["notify_plugin"](title, event.message, link, event_id="github-" + digest, **options)

    def review_ask(self, event, snapshot):
        """The ask for a person's review that comes with the reviewer's pass
        of your PR, or None. Its own words say it passed, so the buttons need
        not wait for its run to end and be read."""
        if not (event.bot and event.category == "reviews" and zerohands_review.is_reviewer(event.actor)
                and zerohands_review.says_pass(event.snippet)):
            return None
        row = next((row for row in snapshot.records.values() if row and row.get("url") == event.pr), None)
        # Words about an older commit say nothing of the one it is at. A commit
        # can be pushed long after it was made, so its time only counts when
        # GitHub no longer says which one was reviewed.
        current = row and (event.commit == row.get("headOid") if event.commit
                           else event.at >= (row.get("lastCommitAt") or ""))
        return self.ctx["github_review_ask"](row) if current else None

    def verified(self, event, payload):
        if not self.available():
            return
        self.last_delivery = datetime.now(timezone.utc).isoformat(timespec="seconds")
        self.signature_error = False
        self.save(last_delivery=self.last_delivery)
        if event in EVENTS:
            item = personal.delivery_event(event, payload)
            if item:
                with self.inbox_lock:
                    self.inbox.append(item)
            if item or event == "pull_request":
                self.wake.set()

    def disconnect(self):
        with self.lock:
            receiver, self.receiver = self.receiver, None
            if receiver:
                receiver.close()

    def stop(self):
        self.closed.set()
        self.disconnect()
        atexit.unregister(self.stop)

    def cli(self):
        return self.ctx["github_connect"]()

    def restore(self):
        if time.monotonic() < self.next_restore:
            return
        with self.lock:
            self.next_restore = time.monotonic() + 30
            if self.receiver and self.receiver.running():
                return
            self.disconnect()
            if self.read("enabled") != "1":
                return
            try:
                legacy = self.read("legacyPlugin", "")
                name = f"orc.{legacy}.github-webhook" if re.fullmatch(r"[a-z0-9-]+", legacy) else SECRET
                secret = self.ctx["read_secret"](name)
                if not secret:
                    raise ValueError("Enter the webhook signing secret again.")
                self.connect(self.read("endpoint"), secret)
            except (ValueError, OSError) as exc:
                self.error = str(exc)

    def connect(self, expected, secret):
        cli = self.cli()
        if "https://" + cli.hostname() + PATH != expected:
            raise ValueError("The Connect URL changed. Update the GitHub App and reconnect.")
        self.disconnect()
        receiver = Receiver(cli, secret, self.verified, lambda: setattr(self, "signature_error", True))
        if receiver.url != expected:
            receiver.close()
            raise ValueError("The Connect URL changed during setup. Retry.")
        self.receiver = receiver
        self.error = ""

    def status(self, webhook=False):
        ready, endpoint, setup_url = False, "", None
        error = self.error
        login = None
        active = self.available()
        prefs = self.settings() if active else {}
        if active:
            login = self.ctx["github_account"]()
        if active and webhook:
            try:
                cli = self.cli()
                endpoint = "https://" + cli.hostname() + PATH
                ready = True
                saved = prefs.get("endpoint")
                if prefs.get("enabled") == "1" and saved and saved != endpoint:
                    error = "The Connect URL changed. Update the app and reconnect."
            except (ValueError, OSError) as exc:
                error = str(exc)
        return {"available": active, "login": login, "preferences": {k: prefs.get(k) != "off" for k in CATEGORIES} if active else {},
                "polling": bool(active and self.ctx["github_poll_allowed"]()), "pollError": self.poll_error, "ready": ready, "endpoint": endpoint, "setupUrl": setup_url,
                "enabled": prefs.get("enabled") == "1", "running": bool(self.receiver and self.receiver.running()),
                "owner": prefs.get("owner", ""), "lastDelivery": self.last_delivery or prefs.get("last_delivery"),
                "error": "A signature did not match. Check the app's webhook secret." if self.signature_error else error}

    def enable(self, endpoint, secret, owner):
        if not isinstance(secret, str) or not re.fullmatch(r"[\x20-\x7e]{1,4096}", secret):
            raise ValueError("Enter the app's webhook signing secret.")
        # Keep the registration through an outage during the GitHub callback.
        keychain_secrets.save(SECRET, secret)
        self.save(enabled="1", legacyPlugin="", endpoint=endpoint, owner=owner, since=self.read("since") or str(time.time()))
        self.next_restore = 0
        try:
            self.connect(endpoint, secret)
        except (OSError, ValueError) as exc:
            self.error = str(exc)
            self.disconnect()
        self.signature_error = False
        self.wake.set()

    def act(self, data, origin):
        action = data.get("action")
        with self.lock:
            if not self.available():
                raise ValueError("Open GitHub settings on the computer running Orc.")
            if action == "preference":
                category, enabled = data.get("category"), data.get("enabled")
                if category not in CATEGORIES or not isinstance(enabled, bool):
                    raise ValueError("Choose an alert type and whether to enable it.")
                if enabled != self.preferences()[category]:
                    self.save(**{category: str(time.time()) if enabled else "off"})
                    self.wake.set()
                return {"preferences": self.preferences()}
            if action == "disable":
                self.save(enabled="0")
                self.registration = None
                self.disconnect()
                self.error = ""
                return {}
            endpoint = "https://" + self.cli().hostname() + PATH
            if endpoint != data.get("endpoint"):
                raise ValueError("The Connect URL changed. Refresh and check the new URL.")
            if action == "connect":
                self.enable(endpoint, data.get("secret"), "")
                return {}
            owner = data.get("owner")
            if action != "register" or not isinstance(owner, str) or not OWNER.fullmatch(owner):
                raise ValueError("Enter the GitHub account or organization that owns the repositories.")
            login = self.ctx["github_account"]()
            if not login:
                raise ValueError("Sign in with the GitHub CLI first.")
            token = secrets.token_urlsafe(32)
            account = "settings" if owner.casefold() == login.casefold() else "organizations/" + owner + "/settings"
            self.registration = {"state": token, "expire": time.monotonic() + 600, "endpoint": endpoint,
                                 "owner": owner, "origin": origin, "account": account}
            return {"url": origin + API + "/register?state=" + token}

    def browser(self, handler, route):
        params = parse_qs(urlsplit(handler.path).query)
        state = params.get("state", [""])[0]
        with self.lock:
            reg = self.registration
            if (not self.available() or not reg or time.monotonic() >= reg["expire"]
                    or not hmac.compare_digest(reg["state"].encode(), state.encode())):
                raise ValueError("This setup link expired. Start again in GitHub settings.")
            if route.endswith("/register"):
                manifest = {"name": "Orc alerts " + reg["state"][:8], "url": "https://github.com", "public": False,
                            "redirect_url": reg["origin"] + API + "/callback",
                            "hook_attributes": {"url": reg["endpoint"], "active": True}, "default_events": EVENTS,
                            "default_permissions": dict.fromkeys(["pull_requests", "issues", "actions", "checks", "statuses"], "read")}
                url = "https://github.com/" + reg["account"] + "/apps/new?state=" + reg["state"]
                body = ('<!doctype html><meta charset=utf-8><title>Connect GitHub to Orc</title>'
                        '<form method="post" action="' + html.escape(url) + '"><input type="hidden" name="manifest" value="'
                        + html.escape(json.dumps(manifest), quote=True) + '"><button>Create private GitHub App on GitHub</button></form>')
                handler._respond(200, body.encode(), "text/html; charset=utf-8", {
                    "Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
                    "Content-Security-Policy": "default-src 'none'; form-action https://github.com; frame-ancestors 'none'"})
                return
            code = params.get("code", [""])[0]
            if not re.fullmatch(r"[A-Za-z0-9_-]{1,256}", code):
                raise ValueError("GitHub did not return a registration code.")
            self.registration = None
            req = Request("https://api.github.com/app-manifests/" + code + "/conversions", method="POST",
                          headers={"Accept": "application/vnd.github+json", "User-Agent": "orc-github"})
            with urlopen(req, timeout=12) as response:
                app = json.load(response)
            slug = app.get("slug")
            if not isinstance(slug, str) or not re.fullmatch(r"[\w-]+", slug, re.ASCII):
                raise ValueError("GitHub returned an invalid app name.")
            self.enable(reg["endpoint"], app.get("webhook_secret"), reg["owner"])
            handler._respond(302, b"", None, {"Location": "https://github.com/apps/" + quote(slug) + "/installations/new",
                                             "Cache-Control": "no-store", "Referrer-Policy": "no-referrer"})

    def handle(self, handler, method, route):
        if not handler._secret_entry_local():
            handler.json_error(403, "Open GitHub settings on the computer running Orc.", False)
            return True
        try:
            if route == API and method == "GET":
                data = self.status(parse_qs(urlsplit(handler.path).query).get("webhook") == ["1"])
            elif route == API and method == "POST":
                fields = handler.read_json_object(8192)
                if fields is None:
                    raise ValueError("Expected a JSON object.")
                data = self.act(fields, "http://127.0.0.1:%d" % handler.server.server_address[1])
            elif method == "GET" and route in (API + "/register", API + "/callback"):
                self.browser(handler, route)
                return True
            else:
                handler.json_error(405, "Unsupported GitHub alerts request.", False)
                return True
            handler._respond(200, json.dumps(data).encode(), "application/json", {"Cache-Control": "no-store"})
        except (ValueError, OSError, sqlite3.Error) as exc:
            handler.json_error(409, str(exc), False)
        return True
