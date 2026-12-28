"""Claude Code, Codex and Gemini accounts, as each CLI reports its own sign-in.

One row per config folder: every Claude login from ``claude_accounts``, the
one Codex home, and Gemini's one agy login. Claude Code and Codex are
asked who is signed in (``claude auth status --json`` and ``codex login
status``). One that is not here can be installed with its maker's own
installer, and a Claude Code too old to answer can be updated
(``agent_install``). Gemini's row comes from ``harnesses.signed_in``.
Orc asks agy itself to sign in (``agy login``, Google in the browser) and to
clear its saved sign-in, and never reads its token.

stdlib-only, like the rest of ui/.
"""
import json
import os
import re
import shlex
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import agent_install
import claude_accounts
import codex_accounts
import harnesses
import provider_usage
import windows_host

CACHE_FILE = "agent-accounts.json"
NAMES_FILE = "agent-account-names.json"
NAME_MAX = 40
FRESH_SECONDS = 5 * 60
CODEX_SIGN_IN_SECONDS = 60
CLAUDE_SIGN_IN_SECONDS = CODEX_SIGN_IN_SECONDS
PROBE_TIMEOUT = 15
CODEX_ACCESS_TIMEOUT = 5
CLAUDE_ACCESS_TIMEOUT = CODEX_ACCESS_TIMEOUT
# Long enough to make an account or change its plan on the way.
SIGN_IN_WAIT = 10 * 60
SIGN_IN_POLL = 3
NUMBER_WORDS = {"two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9}
WORD_NUMBERS = {number: word for word, number in NUMBER_WORDS.items()}
PLAN_WORDS = {"max": "Max", "pro": "Pro", "team": "Team", "enterprise": "Enterprise", "plus": "Plus",
              "free": "Free", "business": "Business", "edu": "Edu"}
SLUG = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")


class AccountError(ValueError):
    pass


def label(provider, account):
    """"Claude" for ~/.claude, "Claude 2" for ~/.claude-two, "Codex", "Codex 2"."""
    if provider == "gemini":
        return "Gemini"
    if provider == "codex":
        if not account or account == codex_accounts.DEFAULT:
            return "Codex"
        suffix = account[len(".codex-"):] if account.startswith(".codex-") else account
        return "Codex %s" % NUMBER_WORDS.get(suffix.lower(), suffix)
    if account == claude_accounts.DEFAULT:
        return "Claude"
    suffix = account[len(".claude-"):]
    return "Claude %s" % NUMBER_WORDS.get(suffix.lower(), suffix)


def plan_label(value):
    """``max_20x`` reads "Max 20x"; ``pro`` reads "Pro"."""
    if not isinstance(value, str) or not value.strip():
        return None
    words = [part for part in re.split(r"[_\s-]+", value.strip().lower()) if part]
    return " ".join(PLAN_WORDS.get(word, word if re.fullmatch(r"\d+x", word) else word.capitalize())
                    for word in words) or None


def _short(text):
    lines = [line.strip() for line in (text or "").splitlines() if line.strip()]
    return (lines[-1] if lines else "")[:200]


def _run(command, env, run, timeout=PROBE_TIMEOUT):
    try:
        result = run(command, env=env, capture_output=True, text=True,
                     stdin=subprocess.DEVNULL, timeout=timeout)
    except FileNotFoundError:
        return None
    except subprocess.TimeoutExpired:
        return "timeout"
    except OSError as exc:
        return exc
    return result


def _claude_env(account, home):
    """The default login runs with no CLAUDE_CONFIG_DIR, even an inherited
    one: CLAUDE_CONFIG_DIR=~/.claude makes Claude Code treat it as a fresh
    install (see claude_accounts)."""
    env = dict(os.environ)
    env.pop("CLAUDE_CONFIG_DIR", None)
    if account != claude_accounts.DEFAULT:
        env["CLAUDE_CONFIG_DIR"] = str(Path(home) / account)
    return env


def _codex_env(account, home):
    """Extra Codex logins run under their own CODEX_HOME. The default login
    preserves an externally sandboxed CODEX_HOME (such as compat probes), while
    stripping any inherited extra-account sibling under home."""
    env = dict(os.environ)
    if account and account != codex_accounts.DEFAULT:
        env["CODEX_HOME"] = str(Path(home) / account)
    elif env.get("CODEX_HOME"):
        try:
            configured = Path(env["CODEX_HOME"]).expanduser().resolve()
            root = Path(home).resolve()
            if configured.parent == root and configured.name.startswith(".codex-"):
                env.pop("CODEX_HOME", None)
        except OSError:
            pass
    return env


# What each vendor's install page recommends for macOS, Linux and WSL, where Orc's
# server runs. A row for a missing CLI carries it, for someone who would rather
# run it than press Install.
INSTALL = {
    **{provider: {"command": agent_install.pasted(provider), "guide": agent_install.GUIDES[provider]}
       for provider in agent_install.INSTALLERS},
    # Antigravity CLI publishes no one-line installer, only its guide.
    "gemini": {"guide": "https://antigravity.google/docs/install?tab=cli"},
}
GEMINI = ("gemini", ".gemini")
GEMINI_DETAIL = {
    "signin": "Sign in with Google through Antigravity CLI to run Gemini models in Orc.",
    "missing": "Gemini runs through Antigravity CLI (agy), which is not on this computer.",
    "unfinished": "Sign-in ended, but agy still says it is signed out. Select Sign in to try again.",
}


def _gemini_forced():
    """A fixture's ORC_GEMINI_SIGNED_IN answers for agy, which then never runs."""
    return os.environ.get("ORC_GEMINI_SIGNED_IN") in ("0", "1")


def _missing(provider, account):
    detail = "Claude Code is not on this computer." if provider == "claude" else "The Codex CLI is not on this computer."
    return _row(provider, account, "missing", detail=detail, install=dict(INSTALL[provider]))


def _row(provider, account, state, **extra):
    row = {"provider": provider, "account": account, "label": label(provider, account), "state": state,
           "email": None, "plan": None, "org": None, "expiresAt": None, "detail": None}
    row.update(extra)
    return row


def probe_claude(account, home=None, run=subprocess.run, which=shutil.which, timeout=PROBE_TIMEOUT):
    home = Path(home) if home else Path.home()
    binary = which("claude")
    if not binary:
        return _missing("claude", account)
    result = (_run([binary, "auth", "status", "--json"], _claude_env(account, home), run)
              if timeout == PROBE_TIMEOUT else
              _run([binary, "auth", "status", "--json"], _claude_env(account, home), run, timeout=timeout))
    if result is None:
        return _missing("claude", account)
    if result == "timeout":
        return _row("claude", account, "error", detail="claude auth status timed out.")
    if isinstance(result, OSError):
        return _row("claude", account, "error", detail=str(result)[:200])
    try:
        status = json.loads(result.stdout or "")
    except ValueError:
        status = None
    if not isinstance(status, dict):
        # An old Claude Code has no auth command, so nobody could sign in to it here either.
        if re.search(r"unknown (option|command)", "%s\n%s" % (result.stderr, result.stdout)):
            return _row("claude", account, "missing", outdated=True,
                        detail="The Claude Code on this computer is too old for Orc.",
                        install={**INSTALL["claude"], "command": shlex.join(agent_install.updater(binary))})
        return _row("claude", account, "error",
                    detail=_short(result.stderr) or _short(result.stdout) or "claude auth status gave no answer.")
    if status.get("loggedIn") is not True:
        return _row("claude", account, "signin")
    def text(key):
        value = status.get(key)
        return value if isinstance(value, str) and value else None
    return _row("claude", account, "ready", email=text("email"),
                plan=plan_label(text("planTier") or text("subscriptionType")),
                org=text("orgName"), expiresAt=text("loginExpiresAt"))


def probe_codex(run=subprocess.run, which=shutil.which, claims=None, timeout=PROBE_TIMEOUT,
                *, account=codex_accounts.DEFAULT, home=None):
    binary = which("codex")
    if not binary:
        return _missing("codex", account)
    resolved_home = Path(home) if home else Path.home()
    result = _run([binary, "login", "status"], _codex_env(account, resolved_home), run, timeout=timeout)
    if result is None:
        return _missing("codex", account)
    if result == "timeout":
        return _row("codex", account, "error", detail="codex login status timed out.")
    if isinstance(result, OSError):
        return _row("codex", account, "error", detail=str(result)[:200])
    output = "%s\n%s" % (result.stdout or "", result.stderr or "")
    if re.search(r"not logged in", output, re.I):
        return _row("codex", account, "signin")
    # An API-key sign-in prints "API key configured", with no "logged in".
    if result.returncode != 0 or not re.search(r"logged in|api key configured", output, re.I):
        return _row("codex", account, "error", detail=_short(output) or "codex login status failed.")
    if claims is None:
        claims = provider_usage._codex_sign_in(account=account, home=resolved_home)
    auth = claims.get("https://api.openai.com/auth")
    plan = plan_label(auth.get("chatgpt_plan_type") if isinstance(auth, dict) else None)
    if plan is None and re.search(r"api key", output, re.I):
        plan = "API key"
    return _row("codex", account, "ready", email=provider_usage.email("codex", account=account, home=resolved_home), plan=plan)


def _now():
    return time.time()


def _provider_state(rows):
    if isinstance(rows, dict):
        rows = [rows]
    if not isinstance(rows, list):
        return None
    states = [row.get("state") for row in rows if isinstance(row, dict)]
    if "ready" in states:
        return True
    if states and all(state in ("signin", "missing") for state in states):
        return False
    return None


def _codex_state(rows):
    return _provider_state(rows)


def _claude_state(rows):
    return _provider_state(rows)


class Accounts:
    """The probed rows, cached in memory for five minutes and on disk so the
    first paint after a restart needs no CLI call."""

    def __init__(self, config_dir, home=None, run=subprocess.run, which=shutil.which,
                 launch=None, platform=sys.platform):
        self.config_dir = Path(config_dir)
        self.home = Path(home) if home else None
        self.run, self.which, self.platform = run, which, platform
        self.launch = launch or self._launch
        self.lock = threading.Lock()
        self.actions = threading.RLock()
        self.rows, self.checked = None, 0.0
        self.refreshing = False
        self.pending = set()
        self.signing_in = {}
        self.logins = {}    # the login processes Orc runs itself, by account
        self.installing = set()
        # Why each agent's last install left nothing behind, until the next one.
        self.install_failed = {}
        # An agy login that ended while agy still said signed out, shown on
        # Gemini's card until the next sign-in starts.
        self.gemini_unfinished = False
        self._codex_access = None
        self._codex_at = -1.0
        self._codex_checking = False
        self._claude_access = None
        self._claude_at = -1.0
        self._claude_checking = False

    def _seed_codex_from_disk(self):
        rows = self.rows if self.rows is not None else self._disk() or []
        return _codex_state([row for row in rows if isinstance(row, dict) and row.get("provider") == "codex"])

    def _seed_claude_from_disk(self):
        rows = self.rows if self.rows is not None else self._disk() or []
        return _claude_state([row for row in rows if isinstance(row, dict) and row.get("provider") == "claude"])

    def _record_codex_locked(self, rows, started=None):
        stamp = time.monotonic() if started is None else started
        if self._codex_at > stamp:
            self._codex_checking = False
            return
        found = _codex_state(rows)
        if found is not None:
            self._codex_access = found
        elif self._codex_access is None:
            self._codex_access = False
        self._codex_at = stamp
        self._codex_checking = False

    def _record_claude_locked(self, rows, started=None):
        stamp = time.monotonic() if started is None else started
        if self._claude_at > stamp:
            self._claude_checking = False
            return
        found = _claude_state(rows)
        if found is not None:
            self._claude_access = found
        elif self._claude_access is None:
            self._claude_access = False
        self._claude_at = stamp
        self._claude_checking = False

    def _check_codex(self):
        started = time.monotonic()
        try:
            accounts = [account for provider, account in self.folders() if provider == "codex"]
            home = self._home()
            if len(accounts) > 1:
                with ThreadPoolExecutor(max_workers=len(accounts)) as pool:
                    probed = list(pool.map(
                        lambda account: probe_codex(self.run, self.which, timeout=CODEX_ACCESS_TIMEOUT,
                                                    account=account, home=home),
                        accounts,
                    ))
            else:
                probed = [probe_codex(self.run, self.which, timeout=CODEX_ACCESS_TIMEOUT,
                                      account=account, home=home)
                          for account in accounts]
            by_account = {row["account"]: row for row in probed if row["state"] != "error"}
        except Exception:
            with self.lock:
                self._codex_checking = False
            raise
        with self.lock:
            self._record_codex_locked(probed, started)
            if self.rows is not None and by_account:
                self.rows = [by_account.get(item.get("account"), item) if item.get("provider") == "codex"
                             else item for item in self.rows]

    def _check_claude(self):
        started = time.monotonic()
        try:
            accounts = [account for provider, account in self.folders() if provider == "claude"]
            if len(accounts) > 1:
                with ThreadPoolExecutor(max_workers=len(accounts)) as pool:
                    probed = list(pool.map(
                        lambda account: probe_claude(account, self._home(), self.run, self.which, timeout=CLAUDE_ACCESS_TIMEOUT),
                        accounts,
                    ))
            else:
                probed = [probe_claude(account, self._home(), self.run, self.which, timeout=CLAUDE_ACCESS_TIMEOUT)
                          for account in accounts]
            by_account = {row["account"]: row for row in probed if row["state"] != "error"}
        except Exception:
            with self.lock:
                self._claude_checking = False
            raise
        with self.lock:
            self._record_claude_locked(probed, started)
            if self.rows is not None and by_account:
                self.rows = [by_account.get(item.get("account"), item) if item.get("provider") == "claude"
                             else item for item in self.rows]

    def codex_signed_in(self, refresh=False, probe=True):
        """Whether Codex is installed and signed in. Returns the disk-seeded or
        last-known state immediately and refreshes in a background thread when
        never checked or stale unless ``refresh=True``; ``ORC_CODEX_SIGNED_IN=1``
        or ``0`` overrides for tests and fixture servers."""
        forced = os.environ.get("ORC_CODEX_SIGNED_IN")
        if forced in ("0", "1"):
            return forced == "1"
        with self.lock:
            if self._codex_access is None:
                seeded = self._seed_codex_from_disk()
                if seeded is not None:
                    self._codex_access = seeded
            never_checked = self._codex_at < 0.0
            stale = not never_checked and time.monotonic() - self._codex_at >= CODEX_SIGN_IN_SECONDS
            if not probe:
                return bool(self._codex_access)
            start = (never_checked or stale) and not self._codex_checking and not refresh
            if start:
                self._codex_checking = True
        if refresh:
            self._check_codex()
        elif start:
            threading.Thread(target=self._check_codex, daemon=True).start()
        with self.lock:
            return bool(self._codex_access)

    def claude_signed_in(self, refresh=False, probe=True):
        """Whether at least one Claude Code account is installed and signed in.
        Returns the disk-seeded or last-known state immediately and refreshes in
        a background thread when never checked or stale unless ``refresh=True``;
        ``ORC_CLAUDE_SIGNED_IN=1`` or ``0`` overrides for tests and fixture
        servers."""
        forced = os.environ.get("ORC_CLAUDE_SIGNED_IN")
        if forced in ("0", "1"):
            return forced == "1"
        with self.lock:
            if self._claude_access is None:
                seeded = self._seed_claude_from_disk()
                if seeded is not None:
                    self._claude_access = seeded
            never_checked = self._claude_at < 0.0
            stale = not never_checked and time.monotonic() - self._claude_at >= CLAUDE_SIGN_IN_SECONDS
            if not probe:
                return bool(self._claude_access)
            start = (never_checked or stale) and not self._claude_checking and not refresh
            if start:
                self._claude_checking = True
        if refresh:
            self._check_claude()
        elif start:
            threading.Thread(target=self._check_claude, daemon=True).start()
        with self.lock:
            return bool(self._claude_access)

    def _home(self):
        return self.home or Path.home()

    def folders(self):
        home = self._home()
        claude_names = claude_accounts.available(home)
        codex_names = codex_accounts.available(home)
        with self.lock:
            claude_extra = sorted(acc for prov, acc in self.pending if prov == "claude" and acc not in claude_names)
            codex_extra = sorted(acc for prov, acc in self.pending if prov == "codex" and acc not in codex_names)
        return [("claude", name) for name in claude_names + claude_extra] + [
            ("codex", name) for name in codex_names + codex_extra
        ]

    def gemini_row(self, refresh=False, probe=True):
        """Gemini's one login: signed in, signed out, or agy not installed.
        It is never cached or saved, as harnesses keeps its sign-in."""
        signed = (harnesses.signed_in("gemini", refresh=refresh) if probe
                  else harnesses.last_sign_in("gemini", unknown=None))
        if signed:
            state = "ready"
        elif signed is None:
            state = "checking"
        elif not _gemini_forced() and not self.which(harnesses.builtin("gemini").BINARY):
            state = "missing"
        else:
            state = "signin"
        with self.lock:
            unfinished = self.gemini_unfinished and state == "signin"
        extra = {"detail": GEMINI_DETAIL.get("unfinished" if unfinished else state)}
        if state == "missing":
            extra["install"] = dict(INSTALL["gemini"])
        return _row(*GEMINI, state, builtin=True, **extra)

    def probe(self, provider, account):
        if (provider, account) == GEMINI:
            return self.gemini_row(refresh=True)
        if provider == "codex":
            return probe_codex(self.run, self.which, account=account, home=self._home())
        return probe_claude(account, self._home(), self.run, self.which)

    def _disk(self):
        try:
            data = json.loads((self.config_dir / CACHE_FILE).read_text())
        except (OSError, ValueError):
            return None
        rows = data.get("accounts") if isinstance(data, dict) else None
        return rows if isinstance(rows, list) else None

    def _write(self, name, data):
        self.config_dir.mkdir(parents=True, exist_ok=True)
        fd, tmp = tempfile.mkstemp(dir=self.config_dir, prefix="." + name + ".")
        try:
            with os.fdopen(fd, "w") as stream:
                json.dump(data, stream)
            os.replace(tmp, self.config_dir / name)
        except OSError:
            if os.path.exists(tmp):
                os.unlink(tmp)
            raise

    def _save(self, rows, checked):
        try:
            self._write(CACHE_FILE, {"checkedAt": checked, "accounts": rows})
        except OSError:
            pass

    def names(self):
        """The names the user gave accounts, keyed ``provider:account``."""
        try:
            data = json.loads((self.config_dir / NAMES_FILE).read_text())
        except (OSError, ValueError):
            return {}
        if not isinstance(data, dict):
            return {}
        return {key: value for key, value in data.items() if isinstance(value, str) and value}

    def provider_names(self, provider):
        """Each account folder's name for ``provider`` as Settings shows it."""
        names = self.names()
        mod = codex_accounts if provider == "codex" else claude_accounts
        return {account: names.get("%s:%s" % (provider, account)) or label(provider, account)
                for account in mod.available(self._home())}

    def claude_names(self):
        """Each Claude folder's name as Settings shows it: the user's, else its label."""
        return self.provider_names("claude")

    def all_names(self):
        """``{provider: {account: label}}`` for multi-account core providers."""
        return {provider: self.provider_names(provider) for provider in ("claude", "codex")}

    def name_usage(self, providers):
        """Adds ``name`` to each usage row whose account the user renamed."""
        names = self.names()
        for row in providers:
            name = names.get("%s:%s" % (row.get("provider"), row.get("account") or "." + str(row.get("provider"))))
            if name:
                row["name"] = name
        return providers

    def rename(self, provider, account, name):
        """An empty name returns the account to its folder's label."""
        with self.actions:
            if not isinstance(provider, str) or not isinstance(account, str) or (provider, account) not in self.folders():
                raise AccountError("Unknown account.")
            if not isinstance(name, str):
                raise AccountError("Name the account with text.")
            name = " ".join(name.split())
            if len(name) > NAME_MAX:
                raise AccountError("Keep the name to %d characters or fewer." % NAME_MAX)
            names, key = self.names(), "%s:%s" % (provider, account)
            names.pop(key, None)
            if name and name != label(provider, account):
                taken = {(names.get("%s:%s" % folder) or label(*folder)).casefold()
                         for folder in self.folders() if folder != (provider, account)}
                if name.casefold() in taken:
                    raise AccountError("Another account already uses that name.")
                names[key] = name
            self._write(NAMES_FILE, names)

    def refresh(self):
        with self.actions:
            return self._refresh()

    def _refresh(self):
        started = time.monotonic()
        folders = self.folders()
        with ThreadPoolExecutor(max_workers=max(1, len(folders))) as pool:
            rows = list(pool.map(lambda folder: self.probe(*folder), folders))
        checked = _now()
        with self.lock:
            self.rows, self.checked = rows, checked
            for row in rows:
                if row["state"] == "ready":
                    self.pending.discard((row["provider"], row["account"]))
                    if row["provider"] == "codex" and row["account"] != codex_accounts.DEFAULT:
                        self._touch_codex_marker(row["account"])
            self._record_codex_locked([row for row in rows if row["provider"] == "codex"], started)
            self._record_claude_locked([row for row in rows if row["provider"] == "claude"], started)
        self._save(rows, checked)
        return rows

    def _background(self):
        try:
            self.refresh()
        finally:
            with self.lock:
                self.refreshing = False

    def snapshot(self, refresh=False, probe=True):
        """probe=False serves what is cached and never starts a CLI."""
        if refresh and probe:
            rows = self.refresh()
        else:
            with self.lock:
                rows, fresh = self.rows, self.rows is not None and _now() - self.checked < FRESH_SECONDS
                start = probe and not fresh and not self.refreshing
                if start:
                    self.refreshing = True
            if start:
                threading.Thread(target=self._background, daemon=True).start()
            rows = rows if rows is not None else self._disk() or []
        folders = self.folders()
        known = {(row.get("provider"), row.get("account")) for row in rows}
        rows = [row for row in rows if (row.get("provider"), row.get("account")) in folders]
        rows = rows + [_row(provider, account, "checking") for provider, account in folders
                       if (provider, account) not in known]
        order = {folder: index for index, folder in enumerate(folders)}
        rows.sort(key=lambda row: order.get((row.get("provider"), row.get("account")), len(order)))
        with self.lock:
            signing = {key for key, until in self.signing_in.items() if until > _now()}
            refreshing = self.refreshing
            installing, install_failed = set(self.installing), dict(self.install_failed)
        names = self.names()

        def named(provider, account):
            default = label(provider, account)
            custom = names.get("%s:%s" % (provider, account))
            return {"label": custom or default, "defaultLabel": default, "renamed": bool(custom)}

        rows = [dict(row, signingIn=(row.get("provider"), row.get("account")) in signing,
                     installing=row.get("provider") in installing,
                     installFailed=install_failed.get(row.get("provider")) if row.get("state") == "missing" else None,
                     **named(row.get("provider"), row.get("account"))) for row in rows]
        # Gemini is a CLI login, never a folder Orc manages, names or saves.
        rows.append(dict(self.gemini_row(refresh=refresh, probe=probe), signingIn=GEMINI in signing,
                         defaultLabel="Gemini", renamed=False))
        listed_claude = {account for provider, account in folders if provider == "claude"}
        listed_codex = {account for provider, account in folders if provider == "codex"}
        removed = [
            {"provider": "claude", "account": account, "label": named("claude", account)["label"]}
            for account in claude_accounts.available(self._home(), include_removed=True)
            if account not in listed_claude
        ] + [
            {"provider": "codex", "account": account, "label": named("codex", account)["label"]}
            for account in codex_accounts.available(self._home(), include_removed=True)
            if account not in listed_codex
        ]
        return {"accounts": rows, "removed": removed, "refreshing": refreshing,
                "anyReady": any(row.get("state") == "ready" for row in rows)}

    def install(self, provider):
        """Starts the maker's own installer for an agent that is not here, or
        updates one that is too old. The rows say it is installing until they
        can say what came of it."""
        if not isinstance(provider, str) or provider not in agent_install.INSTALLERS:
            raise AccountError("Orc can only install Claude Code or Codex.")
        with self.lock:
            if provider in self.installing:
                return
            self.installing.add(provider)
            self.install_failed.pop(provider, None)
        threading.Thread(target=self._install, args=(provider,), daemon=True).start()

    def _outdated(self, provider):
        return "outdated" in self.probe(provider, "." + provider)

    def _install(self, provider):
        try:
            here = self.which(provider)
            update = agent_install.updater(here) if here and self._outdated(provider) else None
            if update or not here:
                try:
                    code, printed = agent_install.run(provider, dict(os.environ), command=update)
                except OSError as exc:
                    code, printed = 1, str(exc)
                if self._outdated(provider) if update else not self.which(provider):
                    with self.lock:
                        self.install_failed[provider] = agent_install.failure(provider, code, printed, updating=bool(update))
            self.refresh()
        finally:
            with self.lock:
                self.installing.discard(provider)

    def _command(self, provider, account):
        """The login command and the whole environment it runs with."""
        if provider == "gemini":
            binary = self.which(harnesses.builtin("gemini").BINARY)
            return ([binary, "login"] if binary else None), dict(os.environ)
        if provider == "codex":
            binary = self.which("codex")
            return ([binary, "login"] if binary else None), _codex_env(account, self._home())
        binary = self.which("claude")
        return ([binary, "auth", "login"] if binary else None), _claude_env(account, self._home())

    def _launch(self, provider, account, command, env):
        """Starts the login and returns a call that is true once it has ended."""
        # Codex and agy finish their logins through the browser on their own.
        # Claude Code may ask to paste a code back, so it runs where the user
        # can type.
        if (provider in ("codex", "gemini") or self.platform != "darwin") and not windows_host.WSL:
            process = subprocess.Popen(command, env=env, stdin=subprocess.DEVNULL,
                                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
            self.logins[(provider, account)] = process
            return lambda: process.poll() is not None
        # Terminal starts the script from a fresh login shell, not from env.
        if provider == "codex":
            codex_home = env.get("CODEX_HOME")
            prelude = ("export CODEX_HOME=%s" % _sh(codex_home) if codex_home else "unset CODEX_HOME",)
        else:
            config_dir = env.get("CLAUDE_CONFIG_DIR")
            prelude = ("export CLAUDE_CONFIG_DIR=%s" % _sh(config_dir) if config_dir
                       else "unset CLAUDE_CONFIG_DIR",)
        return launch_terminal_script(
            self.config_dir, account.lstrip("."), command, env,
            platform=self.platform, prelude=prelude)

    def _unused_folder(self, account, provider="claude"):
        """True for ~/.claude-<slug> or ~/.codex-<slug> made by an add whose login never finished."""
        prefix = ".codex-" if provider == "codex" else ".claude-"
        if not (isinstance(account, str) and account.startswith(prefix)
                and SLUG.fullmatch(account[len(prefix):])):
            return False
        folder = self._home() / account
        if not folder.is_dir() or folder.is_symlink():
            return False
        if provider == "codex":
            return not (folder / "auth.json").exists() and not (folder / codex_accounts.ACCOUNT_MARKER).exists()
        return not (folder / ".claude.json").exists()

    def _touch_codex_marker(self, account):
        if not account or account == codex_accounts.DEFAULT:
            return
        folder = self._home() / account
        marker = folder / codex_accounts.ACCOUNT_MARKER
        if folder.is_dir() and not folder.is_symlink() and not marker.is_symlink() and not marker.exists():
            try:
                descriptor = os.open(marker, os.O_CREAT | os.O_WRONLY, 0o600)
                os.close(descriptor)
            except OSError:
                pass

    def sign_in(self, provider, account):
        with self.actions:
            return self._sign_in(provider, account)

    def _sign_in(self, provider, account):
        if provider == "gemini":
            account = GEMINI[1]
            if _gemini_forced():
                raise AccountError("Cannot sign in to a simulated Gemini login.")
        elif provider == "codex":
            if account is None:
                account = codex_accounts.DEFAULT
            if not (account in [name for kind, name in self.folders() if kind == "codex"]
                    or self._unused_folder(account, "codex")):
                raise AccountError("Unknown account.")
        elif provider != "claude" or not (
                account in [name for kind, name in self.folders() if kind == "claude"]
                or self._unused_folder(account, "claude")):
            raise AccountError("Unknown account.")
        started, key = {"provider": provider, "account": account}, (provider, account)
        with self.lock:
            if self.signing_in.get(key, 0) > _now():
                return started
            until = self.signing_in[key] = _now() + SIGN_IN_WAIT
            if key == GEMINI:
                self.gemini_unfinished = False
            rows = self.rows
        # The CLI reports a reconnected login as signed in from the start, so
        # only the end of the login process shows that it finished.
        reconnect = any((row.get("provider"), row.get("account")) == key and row.get("state") == "ready"
                        for row in (rows if rows is not None else self._disk() or []))
        try:
            command, env = self._command(provider, account)
            if not command:
                raise AccountError("Install the %s first." % {
                    "codex": "Codex CLI", "gemini": "Antigravity CLI (agy)"}.get(provider, "Claude Code CLI"))
            if (provider == "claude" and account != claude_accounts.DEFAULT) or (
                    provider == "codex" and account != codex_accounts.DEFAULT):
                with self.lock:
                    self.pending.add((provider, account))
            self._stop_login(key)
            ended = self.launch(provider, account, command, env)
            with self.lock:
                cancelled = self.signing_in.get(key) != until
            if cancelled:
                # Cancel was pressed before there was a login to end.
                self._stop_login(key)
        except BaseException:
            with self.lock:
                self.signing_in.pop(key, None)
                # Pending logins use folder names in older builds and provider/folder pairs in multi-account builds.
                self.pending.difference_update((account, key))
            raise
        threading.Thread(target=self._wait, args=(provider, account, ended, reconnect, until), daemon=True).start()
        return started

    def cancel_sign_in(self, provider, account):
        """Gives the Sign in button back for a login that will not finish, such
        as one whose browser page was closed."""
        if not isinstance(provider, str) or not isinstance(account, str):
            raise AccountError("Unknown account.")
        key = (provider, account)
        with self.lock:
            self.signing_in.pop(key, None)
        self._stop_login(key)

    def _stop_login(self, key):
        """Ends a login that Orc runs itself. One in a Terminal window is the
        user's to close."""
        process = self.logins.pop(key, None)
        if process and process.poll() is None:
            try:
                os.killpg(process.pid, signal.SIGTERM)
            except OSError:
                pass

    def _action_target(self, provider, account):
        if not isinstance(provider, str) or not isinstance(account, str) or (provider, account) not in self.folders():
            raise AccountError("Unknown account.")
        if provider in ("claude", "codex") and (self._home() / account).is_symlink():
            raise AccountError("Manage linked account folders outside Orc.")
        with self.lock:
            if self.signing_in.get((provider, account), 0) > _now():
                raise AccountError("Finish signing in before changing this account.")

    def _logout(self, provider, account):
        command, env = self._command(provider, account)
        if not command:
            raise AccountError("Install the agent CLI before disconnecting.")
        command[-1] = "logout"
        result = _run(command, env, self.run)
        if result is None or result == "timeout" or isinstance(result, OSError):
            raise AccountError("Could not disconnect. Check the CLI and try again.")
        if result.returncode:
            raise AccountError("Could not disconnect. Sign out through the agent CLI and try again.")

    def _sign_out_agy(self):
        # A fixture's forced login must never reach the host's real CLI.
        if _gemini_forced():
            raise AccountError("Cannot sign out of a simulated Gemini login.")
        binary = self.which("agy")
        if not binary or not harnesses.signed_in("gemini", refresh=True):
            raise AccountError("No agy login found. Select Check everything again.")
        env = dict(os.environ)
        # Older versions can interpret an unknown command as a prompt.
        help_result = _run([binary, "--help"], env, self.run)
        if getattr(help_result, "returncode", None) != 0:
            raise AccountError("Could not check agy. Select Check everything again.")
        if not re.search(r"(?m)^\s*logout\s", help_result.stdout + help_result.stderr):
            raise AccountError("Could not find agy logout. Update agy and select Check everything again.")
        result = _run([binary, "logout"], env, self.run)
        provider_usage.invalidate("agy")
        if getattr(result, "returncode", None) != 0:
            raise AccountError("Could not sign out of agy. Select Check everything again before retrying.")
        if harnesses.signed_in("gemini", refresh=True):
            raise AccountError("Orc could not confirm that agy signed out. Select Check everything again.")

    def disconnect(self, provider, account):
        with self.actions:
            if (provider, account) == GEMINI:
                return self._sign_out_agy()
            self._action_target(provider, account)
            if provider == "codex" and account != codex_accounts.DEFAULT:
                self._touch_codex_marker(account)
            self._logout(provider, account)
            with self.lock:
                rows = [row for row in self.rows or []
                        if (row["provider"], row["account"]) != (provider, account)]
                rows.append(_row(provider, account, "signin"))
                self.rows, self.checked = rows, _now()
                if provider == "codex":
                    self._record_codex_locked([row for row in rows if row["provider"] == "codex"])
                elif provider == "claude":
                    self._record_claude_locked([row for row in rows if row["provider"] == "claude"])
            self._save(rows, self.checked)
        provider_usage.invalidate(provider, account)

    @staticmethod
    def _account_module(provider):
        if provider == "claude":
            return claude_accounts
        if provider == "codex":
            return codex_accounts
        return None

    def remove(self, provider, account):
        with self.actions:
            self._action_target(provider, account)
            mod = self._account_module(provider)
            if mod is None or account == mod.DEFAULT:
                raise AccountError("Only extra Claude or Codex accounts can be removed. Use Disconnect to sign out.")
            marker = self._home() / account / mod.REMOVED
            descriptor = os.open(marker, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
            os.close(descriptor)
            with self.lock:
                self.pending.discard((provider, account))
                self.rows = [row for row in self.rows or []
                             if (row["provider"], row["account"]) != (provider, account)]
                if provider == "codex":
                    self._record_codex_locked([row for row in self.rows if row["provider"] == "codex"])
                else:
                    self._record_claude_locked([row for row in self.rows if row["provider"] == "claude"])
            self._save(self.rows, self.checked)

    def _removed_marker(self, provider, account):
        home = self._home()
        mod = self._account_module(provider)
        if (mod is None or not isinstance(account, str)
                or account not in mod.available(home, include_removed=True)
                or account in mod.available(home)):
            raise AccountError("Unknown account.")
        marker = home / account / mod.REMOVED
        if (home / account).is_symlink() or marker.is_symlink() or not marker.is_file():
            raise AccountError("Manage linked account folders outside Orc.")
        return marker

    def restore(self, provider, account):
        """Lists a removed account again. Its login was never touched, so
        this starts no sign-in."""
        with self.actions:
            self._removed_marker(provider, account).unlink()
            with self.lock:
                if provider == "codex":
                    self._codex_at = -1.0
                else:
                    self._claude_at = -1.0

    def forget(self, provider, account):
        """Signs a removed account out and stops offering it to restore. The
        folder and its transcripts stay on disk."""
        with self.actions:
            marker = self._removed_marker(provider, account)
            mod = self._account_module(provider)
            self._logout(provider, account)
            descriptor = os.open(marker.with_name(mod.FORGOTTEN), os.O_CREAT | os.O_WRONLY, 0o600)
            os.close(descriptor)
            names = self.names()
            if names.pop("%s:%s" % (provider, account), None) is not None:
                self._write(NAMES_FILE, names)

    def _wait(self, provider, account, ended, reconnect, until):
        """Polls the account until its login finishes, SIGN_IN_WAIT passes or
        it is cancelled. ``ended`` is the launcher's call that is true once the
        login process is gone; a reconnect finishes only then. ``until`` tells
        this login from one started after it was cancelled."""
        key = (provider, account)

        def finish():
            """Stops waiting, and says whether this login was still waited
            for. Needs the lock."""
            if self.signing_in.get(key) != until:
                return False
            del self.signing_in[key]
            return True

        while True:
            with self.lock:
                if self.signing_in.get(key) != until or until <= _now():
                    finish()
                    return
            time.sleep(SIGN_IN_POLL)
            gone = bool(ended and ended())
            row = self.probe(provider, account)
            if key == GEMINI:
                done = gone or row["state"] == "ready"
                if done:
                    with self.lock:
                        if finish():
                            self.gemini_unfinished = row["state"] == "signin"
                    provider_usage.invalidate("agy")
                    return
                continue
            with self.lock:
                rows = list(self.rows or [])
                rows = [row if (item["provider"], item["account"]) == (provider, account) else item for item in rows]
                if (provider, account) not in [(item["provider"], item["account"]) for item in rows]:
                    rows.append(row)
                self.rows = rows
                if provider == "codex":
                    self._record_codex_locked([item for item in rows if item["provider"] == "codex"])
                elif provider == "claude":
                    self._record_claude_locked([item for item in rows if item["provider"] == "claude"])
                done = gone or (row["state"] == "ready" and not reconnect)
                if done:
                    finish()
                    if row["state"] == "ready":
                        self.pending.discard((provider, account))
                        if provider == "codex" and account != codex_accounts.DEFAULT:
                            self._touch_codex_marker(account)
            if done:
                if provider in ("codex", "claude"):
                    self._save(rows, _now())
                provider_usage.invalidate(provider, account)
                return

    def add_account(self, provider, name=None):
        with self.actions:
            return self._add_account(provider, name)

    def _next_number(self, provider="claude"):
        """The lowest number from 2 that no login folder holds, as a digit or
        a word. A folder left by an add whose login never finished is reused."""
        prefix = ".codex-" if provider == "codex" else ".claude-"
        home, number = self._home(), 2
        while True:
            folder = "%s%d" % (prefix, number)
            word = WORD_NUMBERS.get(number)
            if not (word and os.path.lexists(home / (prefix + word))) and (
                    not os.path.lexists(home / folder) or self._unused_folder(folder, provider)):
                return str(number)
            number += 1

    def _add_account(self, provider, name):
        """Make ~/.<provider>-<slug> and sign in there; no name takes the next
        free number."""
        mod = self._account_module(provider)
        if mod is None:
            raise AccountError("Unknown account provider.")
        prefix = ".codex-" if provider == "codex" else ".claude-"
        if name is None or (isinstance(name, str) and not name.strip()):
            name = self._next_number(provider)
        slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:32].strip("-") if isinstance(name, str) else ""
        if not SLUG.fullmatch(slug):
            raise AccountError("Name the account with letters or numbers.")
        home = self._home()
        folder = home / (prefix + slug)
        if folder.resolve().parent != home.resolve():
            raise AccountError("That name points outside your home folder.")
        marker = folder / mod.REMOVED
        if not folder.is_symlink() and marker.is_file():
            marker.unlink()
            marker.with_name(mod.FORGOTTEN).unlink(missing_ok=True)
            with self.lock:
                self.pending.add((provider, folder.name))
            return self.sign_in(provider, folder.name)
        if not self._unused_folder(folder.name, provider):
            if os.path.lexists(folder):
                raise AccountError("~/%s%s already exists. Pick another name." % (prefix, slug))
            folder.mkdir(mode=0o700)
        if provider == "codex":
            config = folder / "config.toml"
            if not config.exists():
                config.write_text('cli_auth_credentials_store = "file"\n')
        return self.sign_in(provider, folder.name)


def _sh(value):
    return "'" + str(value).replace("'", "'\\''") + "'"


def launch_terminal_script(config_dir, slug, command, env, *, platform=sys.platform, prelude=()):
    """Launch an interactive CLI command in Terminal (macOS) or WSL and return a
    callable that becomes True when the command exits or its window closes."""
    folder = Path(config_dir) / "agent-login"
    folder.mkdir(parents=True, exist_ok=True)
    script = folder / ("%s.command" % slug)
    ended = folder / ("%s.ended" % slug)
    ended.unlink(missing_ok=True)
    lines = ["#!/bin/sh", *prelude]
    # Terminal's own process outlives the login, so the script leaves a
    # file when the login ends, a closed window included.
    lines += ["ended=%s" % _sh(ended), """trap 'touch "$ended"' EXIT HUP INT TERM"""]
    if windows_host.WSL:
        lines.append("export PATH=" + _sh(env.get("PATH", os.defpath)))
        lines.append("export BROWSER=" + _sh(str(Path(windows_host.__file__).resolve())))
    lines.append(" ".join(_sh(part) for part in command))
    script.write_text("\n".join(lines) + "\n")
    script.chmod(0o700)
    if windows_host.WSL:
        distro = os.environ.get("WSL_DISTRO_NAME")
        if not distro:
            raise AccountError("Orc could not identify the Ubuntu distribution for sign-in.")
        arguments = subprocess.list2cmdline(["-d", distro, "--exec", "/bin/sh", str(script)])
        try:
            result = windows_host.powershell(
                "Start-Process -FilePath (Join-Path $env:SystemRoot 'System32/wsl.exe') "
                "-ArgumentList ([Text.Encoding]::UTF8.GetString($data))", arguments.encode())
        except FileNotFoundError as exc:
            raise AccountError("Orc could not find Windows PowerShell to open sign-in.") from exc
        except (OSError, subprocess.TimeoutExpired) as exc:
            raise AccountError("Orc could not start Windows PowerShell for sign-in.") from exc
        if result.returncode:
            raise AccountError("Windows could not open the Ubuntu sign-in window. Try again.")
    elif platform == "darwin":
        subprocess.Popen(["open", "-a", "Terminal", str(script)], stdin=subprocess.DEVNULL,
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    else:
        raise OSError("Terminal launch is unsupported on %s." % platform)
    return ended.exists
