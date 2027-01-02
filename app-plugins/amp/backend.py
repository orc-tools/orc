"""Settings → Accounts' Amp card: who the Amp CLI is signed in as, and
signing it in or out. Every endpoint answers only Orc on the host, because
the CLI's sign-in belongs to that machine. ``usage`` adds what that account
has left to Subscription usage, and ``threads`` answers the run list's Amp
cards wherever Orc itself is open."""
from concurrent.futures import ThreadPoolExecutor
import contextlib
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import NamedTuple
from urllib.parse import parse_qs

import harnesses
import windows_host

from . import amp_accounts, amp_handover, amp_launch, amp_returns, amp_threads, amp_usage
from .amp_headless import AMP_THREAD_ID, archive_command

STATUS = "/api/amp-account"
SIGN_IN = "/api/amp-account/sign-in"
SIGN_OUT = "/api/amp-account/sign-out"
SWITCH = "/api/amp-account/switch"
THREADS = "/api/amp-threads"
REMOTE = "Manage Amp sign-in in Orc on the host machine."
# The card polls while a sign-in is open, so a short cache keeps those polls
# and several open tabs from each starting the CLI.
CACHE_SECONDS = 15
USAGE_CACHE_SECONDS = 5 * 60
USAGE_BACKOFF_SECONDS = 60 * 60
THREADS_CACHE_SECONDS = 20
# Maximum number of thread exports per refreshed page, across both origins.
STATE_READS = 8
RECENT_PAGES = 32
# The browser gives the whole usage reply 25 seconds, and this is spent before
# `amp usage` gets its own share.
USAGE_ACCOUNT_SECONDS = 8
CHANGED = "The Amp account changed. Reopen the thread."
# How long the card keeps showing a sign-in as in progress.
SIGN_IN_WAIT = 300


def _media_key(url):
    return hashlib.sha256(url.encode()).hexdigest()


def _media_path(thread, scope, key):
    return f"{THREADS}/{thread}/media/{scope}/{key}"


def _cursor(scope, thread, messages):
    # A streaming reply can change without changing its ID. Fingerprint the
    # visible history both before and after that last row, keeping no text.
    digest = hashlib.sha256(json.dumps([scope, thread, messages[:-1]]).encode())
    prefix = digest.hexdigest()
    digest.update(json.dumps(messages[-1:]).encode())
    return f"{len(messages)}:{prefix}:{digest.hexdigest()}"


class ThreadsSignedOut(amp_threads.ThreadsError):
    """The CLI confirmed there is no active Amp account."""


class Observation(NamedTuple):
    updated: str | None
    checked: int
    detail: dict


class Clip(NamedTuple):
    identity: tuple
    folder: tempfile.TemporaryDirectory
    path: Path
    kind: str
    timer: threading.Timer


def check_return(run_dir, meta, base):
    """Re-read a confirmed chat launch without syncing or starting a turn."""
    import sqlite3
    import integrations
    import run_relationships

    root = Path(os.environ.get("ORC_CONFIG_DIR") or Path.home() / ".orc")
    thread = meta["ampThread"]["id"]
    try:
        row = amp_returns.records(root).get(thread)
        if (not row or row["child"] != run_dir.name or row["opener"] != meta["openedByRun"]
                or run_dir.name in run_relationships.detached_child_ids(run_relationships.read_store(root))):
            raise ValueError("Check the original chat and the confirmed Amp launch before shipping.")
        config = json.loads((root / "config.json").read_text())
        if not isinstance(config, dict):
            raise ValueError("Check the Amp account settings before shipping.")
        service = Service({"home": Path.home(), "allow_network": True, "config_dir": lambda: root,
                           "read_config": lambda: (config, False), "owns_thread": lambda _: False})
        return amp_returns.check_current(service, row, thread, meta, base, integrations.enabled(config, "github"))
    except amp_threads.ThreadsError as error:
        raise ValueError(str(error)) from error
    except (OSError, sqlite3.Error, json.JSONDecodeError) as error:
        raise ValueError("Cannot verify the original Amp launch. Check the account and try again.") from error


class Service:
    def __init__(self, context, run=subprocess.run, which=shutil.which, popen=subprocess.Popen,
                 platform=sys.platform, clock=time.monotonic):
        self.context = context
        self.home = context["home"]
        self.allow_network = context.get("allow_network", False)
        self.read_config = context.get("read_config", lambda: ({}, False))
        self.run, self.which, self.popen, self.platform, self.clock = run, which, popen, platform, clock
        self.lock = threading.Lock()
        self.probe_lock = threading.Lock()
        self.cached = None
        self.checked_project = None
        self.signing_until = 0
        self.login_ended = None
        self.usage_lock = threading.Lock()
        # (checked at, account, row) for the last usage check, and
        # (account, row) for the last one that read figures. Naming the
        # account is what drops both after a sign-in, sign-out or switch.
        self.usage_cached = None
        self.usage_paused = {}
        self.usage_good = None
        self.is_enabled = context.get("is_enabled", lambda: True)
        self.owns_thread = context.get("owns_thread", lambda url: True)
        self.command = amp_threads.bounded_command
        self.remote_capable = None
        # Cache only the first page. Recent page IDs help find older threads
        # quickly, but never authorize reading or sending a message.
        self.page_scope = None
        self.page_ids = {}
        self.threads_cached = None
        self.threads_dirty = threading.Event()
        self.activity = None
        # Only display summaries, never the conversation itself.
        self.states = {}
        self.attachments = {}
        self.clip = None
        self.capability_lock = threading.Lock()
        self.handover_lock = threading.Lock()
        self.return_lock = threading.Lock()
        self.next_return = 0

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
        # Share a cold probe between windows. A fresh check around a CLI
        # operation must never join a probe that started before that operation.
        with contextlib.nullcontext() if refresh else self.probe_lock:
            with self.lock:
                if self.login_ended and self.login_ended():
                    self.login_ended = None
                    self.signing_until = 0
                    self.cached = None
                cached = self.cached
            if refresh or cached is None or self.clock() - cached[0] >= CACHE_SECONDS:
                cached = (self.clock(), self._probe(timeout))
                with self.lock:
                    if not self.cached or self.cached[0] <= cached[0]:
                        self.cached = cached
        status = dict(cached[1])
        with self.lock:
            if status["state"] == "signed-in":
                self.signing_until = 0
            status["signingIn"] = self.clock() < self.signing_until
            if not status["signingIn"]:
                self.login_ended = None
        if os.environ.get("AMP_API_KEY") and status["state"] != "not-installed":
            status.update(state="signed-in", apiKey=True)
        return status

    def _login(self, refresh=False):
        """``(status, API key, account)`` for the next `amp` command. An API
        key signs Amp in by itself, whatever accounts are saved. ``account``
        tells one login's answers from another's."""
        key = os.environ.get("AMP_API_KEY")
        if key:
            if not self.which("amp"):
                return {"state": "not-installed"}, None, None
            return {"state": "signed-in"}, key, "key:" + hashlib.sha256(key.encode()).hexdigest()
        login = self.status(refresh, timeout=USAGE_ACCOUNT_SECONDS)
        return login, None, login.get("email")

    def _remember_page(self, scope, offset, ids):
        # Chat and the sidebar share only these account-specific page hints.
        with self.lock:
            self.page_ids.pop((scope, offset), None)
            self.page_ids[scope, offset] = ids
            if len(self.page_ids) > RECENT_PAGES:
                del self.page_ids[next(iter(self.page_ids))]

    def _thread_page(self, scope, offset, owned):
        # LIST_LOCK serializes readers. Consume the flag before fetching, so
        # a send during a slow refresh forces the next read past the cache.
        if not offset and self.threads_dirty.is_set():
            self.threads_dirty.clear()
            self.threads_cached = None
        cached = self.threads_cached if not offset else None
        if cached and self.clock() - cached[0] < THREADS_CACHE_SECONDS:
            return cached[1], cached[2], ""
        try:
            binary = self.which("amp")
            rows, following = amp_threads.list_threads(binary, offset, run=self.run)
            ids = frozenset(rows)
            with self.lock:
                if following and any(account == scope and start < offset and ids == previous
                                     for (account, start), previous in self.page_ids.items()):
                    raise amp_threads.ThreadsError("Amp repeated a page of threads. Try again.")
            cards = []
            if rows:
                with ThreadPoolExecutor(1) as pool:
                    if not offset or not self.activity or self.clock() - self.activity[0] >= THREADS_CACHE_SECONDS:
                        self.activity = (self.clock(), pool.submit(amp_threads.running, binary, self.popen))
                    cards = amp_threads.cards(rows.values(), self.home)
                    self._check_states(binary, scope, cards, self.activity[1].result, owned)
        except amp_threads.ThreadsError as failure:
            # Only a verified login may see its own last good first page.
            _, cards, following = cached or (None, [], None)
            error = str(failure)
        else:
            error = ""
        if self._list_scope() != scope:
            raise amp_threads.ThreadsError("The Amp account changed. Refresh the list.")
        if not error:
            self._remember_page(scope, offset, ids)
            if not offset:
                self.threads_cached = (self.clock(), cards, following)
        return cards, following, error

    def threads(self, offset=0, *, local=False):
        """Serve one page for the current account, filtering ownership on every read."""
        config, _ = self.read_config()
        if config.get("ampThreads") is False:
            return {"threads": [], "error": ""}
        if not self.allow_network:
            return {"threads": [], "unavailable": True, "error": "This copy of Orc does not ask Amp for your threads."}
        harness = harnesses.reader("amp")
        if harness is None:
            return {"threads": [], "error": "Amp threads are unavailable."}
        try:
            with harness.LIST_LOCK:
                scope = self._list_scope()
                owned = self.context.get("owned_thread_urls")
                belongs_to_run = owned().__contains__ if owned else self.owns_thread
                cards, following, error = self._thread_page(scope, offset, belongs_to_run)
                visible = [row for row in cards if not belongs_to_run(row["url"])]
                with self.lock:
                    states = [self.states.get((scope, row["id"])) for row in visible]
                return {"threads": [self._card(row, state, scope) for row, state in zip(visible, states)],
                        "incomplete": any(not state or not state.detail or state.updated != row["updatedAt"]
                                          for row, state in zip(visible, states) if AMP_THREAD_ID.fullmatch(row["id"])),
                        "stale": any(state and not state.detail for state in states),
                        "error": error, "scope": scope, "nextOffset": following}
        except ThreadsSignedOut:
            if local:
                return {"threads": [], "code": "signed-out", "error": "Sign in to see your Amp runs."}
            return {"threads": [], "error": "Amp is not signed in. Sign in on the computer running Orc, then retry."}
        except amp_threads.ThreadsError as failure:
            return {"threads": [], "error": str(failure)}

    def _find_thread(self, binary, thread, hint):
        """Revalidate even a recent page. A direct link or a moved thread
        may require walking the list from the beginning."""
        if hint:
            rows, _ = amp_threads.list_threads(binary, hint, run=self.run)
            if thread in rows:
                return hint, rows
        seen = set()
        offset = 0
        while offset is not None:
            rows, following = amp_threads.list_threads(binary, offset, run=self.run, strict=True)
            if any(not AMP_THREAD_ID.fullmatch(item) for item in rows):
                raise amp_threads.ThreadsError("Amp returned an unreadable thread list. Try again.")
            if thread in rows:
                return offset, rows
            if following and seen.issuperset(rows):
                raise amp_threads.ThreadsError("Amp repeated a page of threads. Try again.")
            seen.update(rows)
            offset = following
        raise amp_threads.NotListed("This thread is unavailable in Orc.")

    def _sent(self):
        config_dir = self.context.get("config_dir")
        return amp_launch.sent(config_dir()) if config_dir else {}

    def _observe(self, scope, thread, updated, checked, detail):
        # A slow sidebar export must not undo a newer conversation read.
        key = scope, thread
        with self.lock:
            previous = self.states.get(key)
            if previous and previous.checked > checked:
                return
            if not detail and previous and previous.detail.get("attention"):
                detail = {**previous.detail, "stale": True}
                # Keep the question, never an attachment from an older revision.
                detail.pop("cover", None)
            self.states.pop(key, None)
            self.states[key] = Observation(updated, checked, detail)
            if len(self.states) > RECENT_PAGES * amp_threads.LIMIT:
                del self.states[next(iter(self.states))]

    @staticmethod
    def _card(row, observation, scope):
        if not observation or not observation.detail:
            return row
        detail = observation.detail.copy()
        cover = detail.pop("cover", None)
        if cover and row["updatedAt"] and observation.updated == row["updatedAt"] and not detail.get("stale"):
            row = {**row, "galleryImage": _media_path(row["id"], scope, _media_key(cover))}
        if observation.updated != row["updatedAt"]:
            if not detail.get("attention"):
                # A busy thread changes between reads. Its last known step still fits.
                busy = row.get("state") == "working" and detail["state"] in amp_threads.RUNNING
                return {**row, "news": detail["news"]} if busy and detail.get("news") else row
            detail = {**detail, "stale": True}
        if (detail["state"] in amp_threads.RUNNING and row.get("state") == "idle"
                or row.get("state") == "working" and detail["state"] not in (*amp_threads.RUNNING, "waiting", "approval")):
            return {**row, "observedAt": observation.checked}
        return {**row, **detail, "observedAt": observation.checked}

    def _check_states(self, binary, scope, rows, running, owned):
        """Reserve two slots for known questions and rotate the rest oldest first."""
        sent = self._sent()
        asked, pending, changed = [], [], []
        quiet = set()
        with self.lock:
            previous = {row["id"]: self.states.get((scope, row["id"])) for row in rows}
        for row in rows:
            thread = row["id"]
            if thread in sent:
                row["project"] = sent[thread]
            if owned(row["url"]) or not AMP_THREAD_ID.fullmatch(thread):
                continue
            old = previous[thread]
            if old and old.detail.get("attention"):
                pending.append(row)
            elif old and old.updated != row["updatedAt"]:
                changed.append(row)
            else:
                if old and old.detail and old.detail["state"] not in (*amp_threads.RUNNING, "waiting"):
                    quiet.add(thread)
                asked.append(row)

        def age(row):
            old = previous[row["id"]]
            return old.checked if old else 0

        pending.sort(key=age)
        changed.sort(key=age)
        rotation = sorted(asked + pending[2:] + changed[2:], key=age)

        def read(row):
            checked = time.time_ns() // 1000
            try:
                detail = amp_threads.state(binary, row["id"], self.command, lambda: self._can_continue(binary))
            except amp_threads.ThreadsError:
                detail = {}
            return checked, detail

        # New, changed and pending rooms need an export regardless of `top`.
        # Only wait for its snapshot when an otherwise quiet room reaches the
        # front of the queue. Keep the same order and per-page budget.
        with ThreadPoolExecutor(4) as pool:
            batch = []
            for row in pending[:2] + changed[:2] + rotation:
                if row["id"] in quiet and row["id"] not in (running() or ()):
                    continue
                batch.append((row, pool.submit(read, row)))
                if len(batch) == STATE_READS:
                    break
            for row, export in batch:
                checked, detail = export.result()
                self._observe(scope, row["id"], row["updatedAt"], checked, detail)
        live = running()
        if live is not None:
            for row in rows:
                row["state"] = "working" if row["id"] in live else "idle"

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
            login, key, account = self._login(refresh)
            if login["state"] != "signed-in":
                self.usage_good = self.usage_cached = None
                return []
            started = self.clock()
            self.usage_paused = {who: pause for who, pause in self.usage_paused.items() if pause[0] > started}
            if account in self.usage_paused:
                return [self.usage_paused[account][1]]
            cached = self.usage_cached
            if not refresh and cached and cached[1] == account and started - cached[0] < USAGE_CACHE_SECONDS:
                return [cached[2]]
            now = datetime.now(timezone.utc)
            try:
                row = amp_usage.row(amp_usage.run_usage(self.which("amp") or "amp", self.run), now)
                if row["status"] == "available":
                    # A turn can switch accounts between the two commands, so
                    # the figures belong to the login they came with.
                    self.usage_good = (account if key else row["email"] or account, row)
            except amp_usage.UsageError as error:
                row = self._usage_failure(account, now, error)
                if row["rateLimited"] and account:
                    self.usage_paused[account] = (self.clock() + USAGE_BACKOFF_SECONDS, row)
            self.usage_cached = (started, account, row)
            return [row]

    def _usage_failure(self, account, now, error):
        failure = {"message": str(error), "rateLimited": isinstance(error, amp_usage.UsageRateLimited)}
        good = self.usage_good
        if good and account and account == good[0]:
            return {**good[1], "stale": True, **failure}
        return {"provider": "amp", "label": "Amp", "status": "unavailable", "windows": [],
                "checkedAt": now.isoformat(), **failure}

    def sign_in(self):
        binary = self.which("amp")
        if not binary:
            raise ValueError("Install the Amp CLI first.")
        command = [binary, "login"]
        ended = None
        if windows_host.WSL or self.platform == "darwin":
            import agent_accounts
            ended = agent_accounts.launch_terminal_script(
                self.home / ".orc", "amp", command, os.environ, platform=self.platform)
        else:
            self.popen(command, env=dict(os.environ), stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                       stderr=subprocess.DEVNULL, start_new_session=True)
        with self.lock:
            self.login_ended = ended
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

    def _read_json(self, handler, limit=4096):
        try:
            length = int(handler.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        if length <= 0:
            return None
        if length > limit:
            raise ValueError("Request body is too large.")
        raw = handler.rfile.read(length)
        try:
            payload = json.loads(raw)
        except ValueError as error:
            raise ValueError("Expected JSON.") from error
        if not isinstance(payload, dict):
            raise ValueError("Expected a JSON object.")
        return payload

    def _read_account_arg(self, handler):
        return (self._read_json(handler) or {}).get("account")

    def _check_threads(self):
        config, broken = self.read_config()
        if broken or not self.is_enabled() or not self.allow_network or config.get("ampThreads") is False:
            raise amp_threads.ThreadsError("Amp threads are unavailable. Check Settings → Account.")

    def _thread_scope(self):
        self._check_threads()
        login, key, account = self._login(refresh=True)
        if login["state"] == "not-installed":
            raise amp_threads.ThreadsError("Install the Amp CLI from ampcode.com to see your threads.")
        if login["state"] == "signed-out":
            raise ThreadsSignedOut("Amp is not signed in. Run amp login on the host to see your threads.")
        if not account or (not key and login["state"] != "signed-in"):
            raise amp_threads.ThreadsError("Check your Amp sign-in under Settings → Account.")
        try:
            key = amp_threads.scope_key(self.context["config_dir"]())
        except OSError:
            raise amp_threads.ThreadsError("Orc could not verify this Amp account. Try again.") from None
        return hashlib.blake2s(account.encode(), key=key, digest_size=16).hexdigest()

    def _list_scope(self):
        scope = self._thread_scope()
        if scope != self.page_scope:
            self.threads_cached = None
            self.activity = None
            with self.lock:
                self.states = {key: value for key, value in self.states.items() if key[0] == scope}
            self.page_scope = scope
        return scope

    def _can_continue(self, binary):
        with self.capability_lock:
            if self.remote_capable is None:
                try:
                    help_text = self.command([binary, "--help"], limit=512 * 1024)
                    self.remote_capable = "--orb-execute" in help_text and "own remote executor" in help_text
                except (OSError, ValueError, subprocess.SubprocessError):
                    return False
            return self.remote_capable

    def chat(self, thread, submission=None, *, archive=False, cursor=""):
        if not AMP_THREAD_ID.fullmatch(thread):
            raise amp_threads.ThreadsError("Invalid Amp thread.")
        sending = submission is not None and not archive
        if sending:
            text, nonce = submission.get("text"), submission.get("requestId")
            if (not isinstance(text, str) or not text.strip() or len(text) > 16000 or any(0xd800 <= ord(char) <= 0xdfff for char in text)
                    or not isinstance(nonce, str) or not re.fullmatch("[a-zA-Z0-9-]{12,80}", nonce)):
                raise amp_threads.ThreadsError("Invalid message. Send up to 16,000 characters.")
        acting = sending or archive
        history = not acting and cursor != "none"
        lock = amp_returns.claim(self.context["config_dir"](), thread) if sending else contextlib.nullcontext()
        with lock, self.reading(thread, (submission or {}).get("scope"), acting, history=history) as (binary, row, scope):
            if sending:
                owner = amp_returns.records(self.context["config_dir"]()).get(thread)
                if owner and owner["account"] != scope:
                    raise amp_threads.ThreadsError("Switch back to the Amp account that sent this task.")
                digest = hashlib.sha256(json.dumps([scope, thread, text]).encode()).hexdigest()
                claim = Path(self.context["config_dir"]()) / "amp-messages" / nonce
                if claim.exists():
                    lines = claim.read_text().splitlines()
                    if lines and lines[0] != digest:
                        raise amp_threads.ThreadsError("This send ID belongs to another message. Check the thread in Amp.")
                    return {"accepted": lines[1:] == ["accepted"]}
            chat = row.get("chat") or amp_threads.conversation(binary, thread, self.command, history=history)
            work = chat.pop("work")
            prompt = work.get("prompt")
            reason = ""
            if work["state"] == "approval":
                reason = "Review this request in Amp. A message cannot approve it."
            elif not chat["remote"]:
                reason = "Only remote Amp threads accept replies here. Open this thread in Amp."
            elif (acting or history) and not self._can_continue(binary):
                reason = "Update the Amp CLI to reply to remote threads here."
            self.check_account(scope)
            finish = work.get("finishId") if not reason else None
            if not acting:
                project = self._sent().get(thread)
                handover = amp_handover.offer(
                    self.context, thread, self.context["configured_project"](project), work) if project else None
                if not history:
                    return {"scope": scope, "handover": handover}
                cover = next((url for message in reversed(chat["messages"]) if message["role"] == "assistant"
                              and (url := amp_threads.result_image(message))), None)
                self._index_media(scope, thread, row, chat)
                detail = amp_threads.summary(work, chat["remote"], lambda: not reason)
                self._observe(scope, thread, row["updatedAt"], row["observedAt"],
                              {**detail, "cover": cover} if cover else detail)
                messages = chat["messages"]
                chat["cursor"] = _cursor(scope, thread, messages)
                if match := re.fullmatch(r"([1-9][0-9]{0,7}):[a-f0-9]{64}:[a-f0-9]{64}", cursor):
                    count = int(match[1])
                    current = _cursor(scope, thread, messages[:count]) if count < len(messages) else chat["cursor"]
                    if cursor.rsplit(":", 1)[0] == current.rsplit(":", 1)[0]:
                        after = count if cursor == current else count - 1
                        chat.update(after=after, messages=messages[after:])
                return {**chat, "scope": scope, "title": row["title"], "url": row["url"], "reason": reason,
                        **detail, "observedAt": row["observedAt"], "prompt": prompt, "handover": handover,
                        "finishId": finish, "noProject": project == ""}
            if reason or self.owns_thread(row["url"]):
                raise amp_threads.ThreadsError(reason or "Open this conversation from its Orc run.")
            if (archive or "finishId" in submission) and (not finish or submission.get("finishId") != finish):
                raise amp_threads.ThreadsError("This thread changed. Check the latest reply in Amp.")
            if archive:
                try:
                    self.command(archive_command(binary, thread), limit=4096)
                except (OSError, ValueError, subprocess.SubprocessError):
                    raise amp_threads.ThreadsError("Archive unconfirmed. Check this thread in Amp.") from None
                finally:
                    self.threads_dirty.set()
                return {"archived": True}
            if "replyTo" in submission and (not prompt or submission["replyTo"] != prompt["id"]):
                raise amp_threads.ThreadsError("Amp's question changed. Check the latest reply before sending.")
            try:
                amp_returns.hold(self.context, owner, "Waiting for Amp to finish the requested update.",
                                 sending=work["turn"])
            except ValueError as error:
                raise amp_threads.ThreadsError(str(error)) from error
            # As with a launch, a message is claimed before Amp hears it, so a
            # repeated request never sends it twice, even after a restart.
            try:
                claim.parent.mkdir(mode=0o700, exist_ok=True)
                with claim.open("x") as handle:
                    handle.write(digest + "\n")
            except OSError:
                raise amp_threads.ThreadsError("Orc couldn't save the message, so it was not sent. Try again.") from None
            accepted = amp_threads.send_remote(binary, thread, text, self.command)
            if accepted:
                with contextlib.suppress(OSError), claim.open("a") as handle:
                    handle.write("accepted\n")
            self.threads_dirty.set()
            return {"accepted": accepted}

    def _index_media(self, scope, thread, row, chat):
        # Keep only the attachment references of recently opened conversations.
        # A fresh membership check still precedes every read, including seeks.
        urls = {}
        for message in chat["messages"]:
            if "media" not in message:
                continue
            media = {}
            for url, kind in message["media"].items():
                key = _media_key(url)
                urls[key] = url
                media[url] = {"src": _media_path(thread, scope, key), "kind": kind}
            message["media"] = media
        with self.lock:
            self.attachments.pop((scope, thread), None)
            if urls:
                self.attachments[scope, thread] = (row["updatedAt"], urls)
                if len(self.attachments) > STATE_READS:
                    del self.attachments[next(iter(self.attachments))]
        return urls

    def _forget_clip(self, expired=None):
        with self.lock:
            if self.clip and (expired is None or self.clip.folder is expired):
                self.clip.timer.cancel()
                self.clip.folder.cleanup()
                self.clip = None

    def _serve_media(self, handler, thread, scope, key):
        if not AMP_THREAD_ID.fullmatch(thread):
            raise amp_threads.ThreadsError("Invalid Amp thread.")
        with contextlib.ExitStack() as files:
            with self.reading(thread, scope, acting=True, media=True) as (binary, row, _):
                handle, kind = self._open_media(files, binary, row, scope, thread, key)
            handler._stream_bytes(handle, kind)

    def _open_media(self, files, binary, row, scope, thread, key):
        # Membership was rechecked by reading(). A matching observation
        # saves a second export for the gallery's one visible result.
        with self.lock:
            updated, urls = self.attachments.get((scope, thread), (None, {}))
            observed = self.states.get((scope, thread))
        cover = observed and observed.detail.get("cover")
        if cover and row["updatedAt"] and observed.updated == row["updatedAt"] and _media_key(cover) == key:
            urls = {key: cover}
        elif not updated or updated != row["updatedAt"]:
            chat = amp_threads.conversation(binary, thread, self.command)
            self.check_account(scope)
            urls = self._index_media(scope, thread, row, chat)
        if key not in urls:
            raise amp_threads.ThreadsError("No such attachment in this conversation.")
        # WebKit asks for the first two bytes, then the movie and further
        # ranges as the viewer seeks. Keep one private copy for those reads.
        identity = (scope, thread, key)
        with self.lock:
            if self.clip and self.clip.identity == identity:
                return files.enter_context(self.clip.path.open("rb")), self.clip.kind
        folder = tempfile.TemporaryDirectory(prefix="orc-amp-")
        files.callback(folder.cleanup)
        path, kind = amp_threads.download(binary, urls[key], folder.name, self.run)
        self.check_account(scope)
        if kind.startswith(("audio/", "video/")):
            self._forget_clip()
            timer = threading.Timer(90, self._forget_clip, args=(folder,))
            timer.daemon = True
            with self.lock:
                self.clip = Clip(identity, folder, path, kind, timer)
            timer.start()
            files.pop_all()  # The clip now owns the directory.
        return files.enter_context(path.open("rb")), kind

    def check_account(self, scope):
        if self._thread_scope() != scope:
            raise amp_threads.ThreadsError(CHANGED)

    @contextlib.contextmanager
    def reading(self, thread, scope=None, acting=False, *, media=False, history=True, archive_offset=None):
        """``(binary, {title, url}, scope)`` of one thread while no other
        account can take over the CLI, which switches accounts globally.
        ``acting`` needs the ``scope`` the thread was read under."""
        harness = harnesses.reader("amp")
        if harness is None:
            raise amp_threads.ThreadsError("Amp threads are unavailable.")
        with harness.account_access("media" if media else thread):
            current = self._thread_scope()
            if acting and scope != current:
                raise amp_threads.ThreadsError(CHANGED)
            binary = self.which("amp")
            url = amp_threads.thread_url(thread)
            if self.owns_thread(url):
                raise amp_threads.ThreadsError("This thread is unavailable in Orc.")
            with self.lock:
                hint = next((start for (account, start), ids in reversed(self.page_ids.items())
                             if account == current and thread in ids), None)
            # On a known thread, overlap the read with fresh membership and
            # account checks. Never return the export if either check fails.
            # Unknown IDs, sends and PRs still validate before doing any work.
            with ThreadPoolExecutor(1) as pool:
                checked = time.time_ns() // 1000
                export = (pool.submit(amp_threads.conversation, binary, thread, self.command, history=history)
                          if not acting and hint is not None else None)
                try:
                    offset, rows = self._find_thread(binary, thread, hint)
                except amp_threads.NotListed:
                    self.check_account(current)
                    if archive_offset is None:
                        raise
                    # Only a confirmed launch may check one archive page per
                    # turn. This never grants access to a chat or an action.
                    try:
                        archived, following = amp_threads.list_threads(
                            binary, archive_offset, run=self.run, include_archived=True)
                    finally:
                        self.check_account(current)
                    if thread in archived and archived[thread].get("archived") is not False:
                        yield binary, {"archived": True}, current
                    elif thread not in archived and following:
                        yield binary, {"archiveOffset": following}, current
                    else:
                        raise
                    return
                row = rows[thread]
                # A known chat checks the account once after both reads in
                # chat(). Verify before any action or new page hint here.
                if not export or offset != hint:
                    self.check_account(current)
                if offset != hint:
                    self._remember_page(current, offset, frozenset(rows))
                result = {"title": str(row.get("title") or "Untitled thread"), "url": url,
                          "updatedAt": row.get("updated"), "observedAt": checked}
                if export:
                    result["chat"] = export.result()
            yield binary, result, current

    def opened_threads(self):
        return amp_returns.listing(self.context["config_dir"]())

    def sweep_waiting_runs(self):
        if not (self.context.get("owns_native_app") and self.clock() >= self.next_return
                and self.allow_network and self.is_enabled()
                and not self.context["is_preview"]()
                and not self.context["is_demo"]() and self.read_config()[0].get("ampThreads") is not False
                and (Path(self.context["config_dir"]()) / "amp-returns.db").exists()
                and self.return_lock.acquire(blocking=False)):
            return

        self.next_return = self.clock() + 15

        def poll():
            try:
                amp_returns.sweep(self)
            finally:
                self.return_lock.release()
        threading.Thread(target=poll, daemon=True, name="amp-returns").start()

    def launch_whole_runs(self, opener, repo, items, choices, claim_guard):
        return amp_launch.chat_runs(self, opener, repo, items, choices, claim_guard)

    def handle(self, handler, method, path):
        if path in ("/api/amp-launch/check", "/api/amp-launch") and method == "POST":
            if not handler._signed_in_device():
                handler.json_error(403, "Send from a signed-in Orc device.", False)
                return True
            try:
                data = self._read_json(handler, amp_launch.BODY_LIMIT)
                result = amp_launch.request(self, data, check=path.endswith("/check"))
            except ValueError as error:
                # Sign-in opens on this computer, so only its own windows offer it.
                offer = isinstance(error, amp_launch.SignedOut) and handler._secret_entry_local()
                handler.json_error(400, str(error), False, code="signed-out" if offer else None)
            else:
                self._answer(handler, result)
            return True
        if path.startswith(THREADS + "/"):
            match = re.fullmatch(THREADS + "/([^/]+)(?:(/messages|/pr|/archive|/close-pr)|/media/([a-f0-9]{32})/([a-f0-9]{64}))?", path)
            if not match or method != ("POST" if match[2] else "GET"):
                return False
            if not handler._signed_in_device():
                handler.json_error(403, "Open this thread on a signed-in Orc device.", False)
                return True
            submission = (handler.read_json_object(100000) or {}) if match[2] else None
            try:
                if match[2] == "/close-pr":
                    try:
                        self._answer(handler, amp_returns.choose_local(self, match[1], submission))
                    except ValueError as error:
                        handler.json_error(409, str(error), False)
                    except OSError:
                        handler.json_error(409, "Check the PR and refresh Ship before retrying.", False)
                    return True
                if match[3]:
                    self._serve_media(handler, match[1], match[3], match[4])
                    return True
                cursor = handler.headers.get("X-Orc-Amp-Messages", "") if method == "GET" else ""
                self._answer(handler, amp_handover.request(self, match[1], submission) if match[2] == "/pr"
                             else self.chat(match[1], submission, archive=match[2] == "/archive", cursor=cursor))
            except amp_threads.NotListed as error:
                handler.json_error(409, str(error), False, code="not-listed")
            except (amp_threads.ThreadsError, amp_handover.HandoverError) as error:
                handler.json_error(409, str(error), False)
            return True
        if path == THREADS and method == "GET":
            if not handler._signed_in_device():
                handler.json_error(403, "View Amp threads on a signed-in Orc device.", False)
                return True
            query = parse_qs(handler.path.partition("?")[2], keep_blank_values=True)
            offsets = query.get("offset", ["0"])
            if len(offsets) != 1 or not re.fullmatch(r"[0-9]{1,10}", offsets[0]):
                handler.json_error(400, "Invalid Amp thread offset.", False)
                return True
            self._answer(handler, self.threads(int(offsets[0]), local=handler._secret_entry_local()))
            return True
        if path == "/api/amp-connected" and method == "GET":
            if not handler._signed_in_device():
                handler.json_error(403, REMOTE, False)
            else:
                status, _, _ = self._login()
                self._answer(handler, {"connected": status["state"] == "signed-in"})
            return True
        if path not in (STATUS, SIGN_IN, SIGN_OUT, SWITCH) or (path == STATUS) != (method == "GET"):
            return False
        if not handler._secret_entry_local():
            handler.json_error(403, REMOTE, False)
            return True
        try:
            if path != STATUS:
                account = self._read_account_arg(handler) if path != SIGN_IN else None
                harness = harnesses.reader("amp")
                if harness is None:
                    raise ValueError("Amp is unavailable.")
                with harness.account_access(None), harness.LIST_LOCK:
                    self.threads_cached = None
                    self.checked_project = None
                    data = (self.sign_in() if path == SIGN_IN else
                            self.sign_out(account) if path == SIGN_OUT else self.switch(account))
            else:
                data = self.status(refresh="refresh=1" in handler.path.partition("?")[2].split("&"),
                                   timeout=USAGE_ACCOUNT_SECONDS)
        except (OSError, subprocess.SubprocessError, ValueError) as error:
            handler.json_error(400 if isinstance(error, ValueError) else 500, str(error), False)
            return True
        self._answer(handler, data)
        return True

    @staticmethod
    def _answer(handler, data):
        handler._respond(200, json.dumps(data).encode(), "application/json", {"Cache-Control": "no-store"})

    def deactivate(self):
        self._forget_clip()
        return True


def activate(context):
    return Service(context)
