"""Plugins an organization offers its members through Orc Connect.

Connect sends an offer only to a verified member, so the app names no
organization or private repository of its own. An offer is a prompt: nothing
installs until someone here says yes. The install and every later update are the
ones Settings → Plugins already has for a Git branch, locked to the commit
Connect names: a push to the branch reaches nobody until Connect approves it.
"""
import hashlib
import json
import sys
import threading

import app_plugins
import cloud_worker
from connect_account import Error

EVERY = 3600
RETRY = 300
MOST = 5


def _text(value, limit):
    return " ".join(value.split())[:limit] if isinstance(value, str) else ""


def _offer(row):
    """One offer Connect sent, or None when it isn't one this app would act on."""
    if not isinstance(row, dict) or not isinstance(row.get("url"), str) or not isinstance(row.get("id"), str):
        return None
    link = app_plugins.parse_git_link(row["url"])
    # GitHub is the only host: the prompt names a repository without one, and
    # only the machine's own sign-in to it is ever used, over HTTPS or SSH.
    if not link or link["host"] != "github.com" or not row["url"].startswith("https://") or link["rest"] or not app_plugins.IDENTIFIER.fullmatch(row["id"]):
        return None
    branch, subdir = row.get("branch"), row.get("subdir") or ""
    platforms = row.get("platforms") or []
    try:
        app_plugins.Registry._validate_branch(branch)
        if subdir:
            app_plugins.relative_path(subdir)
    except (app_plugins.PluginError, TypeError):
        return None
    if not isinstance(row.get("commit"), str) or not app_plugins.Registry.COMMIT.fullmatch(row["commit"]):
        return None
    if not isinstance(platforms, list) or not set(map(str, platforms)) <= set(app_plugins.PLATFORMS):
        return None
    offer = {"id": row["id"], "name": _text(row.get("name"), 80) or row["id"], "description": _text(row.get("description"), 300),
             "org": _text(row.get("org"), 60), "url": link["https"], "repo": link["path"],
             "branch": branch, "subdir": subdir, "platforms": platforms, "commit": row["commit"]}
    # What someone agrees to: a different source needs a new yes. The commit is
    # left out, since the yes covers each version approved there.
    source = json.dumps([offer[key] for key in ("id", "url", "branch", "subdir")])
    return {**offer, "key": hashlib.sha256(source.encode()).hexdigest()[:16]}


class Offers:
    def __init__(self, root, registry, clock, *, changed=lambda: None, installed=lambda: None):
        """`registry` returns the plugin registry. `changed` tells open windows
        to read the offers again, and `installed` that a plugin was added."""
        self.file = root / "connect/offers.json"
        self.registry, self.clock = registry, clock
        self.changed, self.installed = changed, installed
        self.account = None
        self.lock = threading.RLock()
        self.installing = threading.Lock()
        self.rows = []
        self.due = 0

    # ---------- what Connect offers ----------

    def _ask(self, token):
        answer = self.account.call(token, "GET", "/v1/plugins", None)
        rows = answer.get("plugins") if isinstance(answer, dict) else None
        if not isinstance(rows, list):
            raise Error("Connect sent an unreadable answer.", 502)
        return [offer for offer in map(_offer, rows[:MOST]) if offer]

    def _show(self, token, rows):
        with self.lock:
            if token != self.account.token:
                return
            before, self.rows = self.rows, rows
        self.note_installed()
        if rows != before:
            self.changed()

    def check(self):
        """Ask Connect again when it is time. It never holds up the caller,
        which keeps remote access alive."""
        token = self.account.token
        with self.lock:
            if not token or self.clock() < self.due:
                return
            self.due = self.clock() + RETRY
        threading.Thread(target=self.refresh, args=(token,), daemon=True, name="connect-offers").start()

    def refresh(self, token):
        try:
            rows = self._ask(token)
        except Error as exc:
            # A Connect from before offers has none. An outage says nothing about them.
            if exc.status not in (401, 403, 404):
                self.note_installed()
                return
            rows = []
        self._show(token, rows)
        with self.lock:
            if token != self.account.token:
                return
            self.due = self.clock() + EVERY
        self._approve(rows)

    def _approve(self, rows):
        """Move each plugin installed from an offer to the version approved
        now. One installed by hand has no lock and is left alone."""
        moved = False
        for row in rows:
            try:
                source = self.registry().git_source(row["id"])
                link = app_plugins.parse_git_link(source.get("url"))
                if link and (link["https"], source["branch"], source["subdir"]) == (row["url"], row["branch"], row["subdir"]):
                    moved = self.registry().approve_git(row["id"], row["commit"]) or moved
            except (app_plugins.PluginError, OSError) as error:
                print("[orc] offered plugin %s kept its version: %s" % (row["id"], error), file=sys.stderr, flush=True)
        if moved:
            self.installed()

    def clear(self):
        """Signed out: forget the offers, and keep what was answered here."""
        with self.lock:
            before, self.rows, self.due = self.rows, [], 0
        if before:
            self.changed()

    # ---------- what this computer answered ----------

    def _answers(self):
        try:
            value = json.loads(self.file.read_text())
        except (OSError, ValueError):
            return {}
        return value if isinstance(value, dict) else {}

    def _answer(self, identifier, answer):
        """Save an answer. Says whether it is a new one."""
        with self.lock:
            answers = self._answers()
            if answers.get(identifier) == answer:
                return False
            cloud_worker.write_json(self.file, {**answers, identifier: answer})
            return True

    def note_installed(self):
        """Remember every offered plugin that is here, however it was
        installed, so removing it later is never answered with a prompt to
        install it. What can't be read or saved now is noted next time."""
        try:
            for row in self.rows:
                if self.registry().has(row["id"]):
                    self._answer(row["id"], "installed")
        except (app_plugins.PluginError, OSError):
            pass

    def status(self):
        """The offers someone could take here. `prompt` is false once they were
        answered: those stay in Settings → Plugins and never ask again."""
        answers = self._answers() if self.rows else {}
        try:
            return [{**{key: row[key] for key in ("id", "name", "description", "org", "repo", "branch", "subdir", "commit", "key")},
                     "prompt": row["id"] not in answers}
                    for row in self.rows
                    if self.registry().platform_supported(row) and not self.registry().has(row["id"])]
        except (app_plugins.PluginError, OSError):
            # Plugins say what is wrong in their own settings. The rest of Connect still works.
            return []

    def dismiss(self, identifier):
        """Take a no, even while nothing is offered: a prompt can outlast its
        offer over a restart or a sign-out, and the offer may come back."""
        if not isinstance(identifier, str) or not app_plugins.IDENTIFIER.fullmatch(identifier):
            raise Error("Name the plugin to put off.", 400)
        if self._answer(identifier, "dismissed"):
            self.changed()

    def install(self, identifier, key):
        """Install the approved version of one offer. Connect is asked again
        first, so someone who has left, or an offer that moved to another
        repository since it was read, installs nothing."""
        if not self.installing.acquire(blocking=False):
            raise Error("A plugin is already being installed.")
        try:
            token = self.account.token
            if not token:
                raise Error("Sign in to Orc Connect first.", 401)
            rows = self._ask(token)
            self._show(token, rows)
            offer = next((row for row in rows if row["id"] == identifier), None)
            if not offer or token != self.account.token:
                raise Error("This plugin is no longer offered to you.")
            if offer["key"] != key:
                raise Error("Where this plugin comes from has changed. Close this and open it again to check.")
            registry = self.registry()
            if registry.has(identifier):
                raise Error("%s is already installed." % offer["name"])
            try:
                result = registry.install_git(registry.readable_git(offer["url"]), offer["subdir"], branch=offer["branch"],
                                              follow=True, expected_id=identifier, approved=offer["commit"])
            except app_plugins.GitFailure as exc:
                raise self._refused(exc, offer) from exc
            except app_plugins.PluginError as exc:
                raise Error("%s was not installed. %s" % (offer["name"], str(exc).rstrip(".") + ".")) from exc
            try:
                self._answer(identifier, "installed")
            except OSError:
                pass  # It is installed all the same, and note_installed() saves that later.
        finally:
            self.installing.release()
        self.installed()
        self.changed()
        return result.get("message") or "%s installed. It updates automatically." % offer["name"]

    @staticmethod
    def _refused(exc, offer):
        # One way in being refused is enough: a network that blocks SSH hides that behind its own failure.
        if not exc.kinds & {"auth", "missing"}:
            return Error("%s was not installed. %s" % (offer["name"], str(exc).rstrip(".") + "."))
        # GitHub answers "not found" for a private repository it won't show.
        error = Error("This machine’s GitHub sign-in can’t read %s. Orc Connect doesn’t give access to it. Sign in to "
                      "GitHub here with an account that can, or ask %s for access, then try again."
                      % (offer["repo"], offer["org"] or "its owner"))
        error.code = "repository-access"
        return error
