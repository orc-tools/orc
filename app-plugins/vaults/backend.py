"""The Vaults page's routes, and the thread that runs each vault's
automations, both only while the plugin is enabled."""
import contextlib
import functools
import html
import json
import re
import threading
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import claude_accounts
import connect_files
import model_defaults
import model_upgrades
import page_frame

from . import vault_board, vault_build, vault_store, vault_sync, vault_widgets

PREFIX = "/api/vaults"
# The board's own routes start with a dot, which no vault's slug can, so a vault
# called "board" or "manager" keeps all of its routes.
BOARD = PREFIX + "/.board"
MANAGER = PREFIX + "/.manager"
MANAGER_UNDO = MANAGER + "/undo"
# A note is at most 256 KB, and JSON escaping can double it.
BODY_LIMIT = 2 * vault_store.NOTE_MAX_BYTES + 16 * 1024
NOTE = re.compile(r"/api/vaults/([a-z0-9-]+)/notes/(.+?)(/delete)?")
PAGE = re.compile(r"/api/vaults/([a-z0-9-]+)/page/(.*)")
FRAME = re.compile(r"/api/vaults/([a-z0-9-]+)/frame")
PAGE_STATE = re.compile(r"/api/vaults/([a-z0-9-]+)/page-state")
LIVE = re.compile(r"/api/vaults/([a-z0-9-]+)/live")
COMPOSE = re.compile(r"/api/vaults/([a-z0-9-]+)/compose")
PROPOSAL = re.compile(r"/api/vaults/([a-z0-9-]+)/proposals/([a-f0-9]{32})/(approve|dismiss)")
AUTOMATION = re.compile(r"/api/vaults/([a-z0-9-]+)/automations/([a-z0-9-]+)")
# A vault's own app, for a phone's home screen: its page and the box, at an
# address of its own, with a manifest that names it after the vault.
STANDALONE = re.compile(r"/vault/([a-z0-9-]+)(/manifest\.webmanifest)?")
APP_FILES = {"vault-app.js": "text/javascript", "vault-app.css": "text/css", "vault-helpers.js": "text/javascript"}
APP_FILE = re.compile(r"/vault-app/([a-z-]+\.(?:js|css))")
HERE = Path(__file__).resolve().parent
VAULT = re.compile(r"/api/vaults/([a-z0-9-]+)(/soul|/notes|/delete|/build|/unqueue|/stop|/undo|/settings|/tools|/links|/sync|/wins|/talking-points)?")
HISTORY_SHOWN = 20
# The orcVault bridge a page talks to Orc through (ui/page-script.js).
LEAD = page_frame.bridge("orcVault")


# Orc's own PWA icons: a phone shows the vault's name under them.
APP_ICONS = [
    {"src": "/pwa/icon-192.png?v=3d-1", "sizes": "192x192", "type": "image/png", "purpose": "any"},
    {"src": "/pwa/icon-512.png?v=3d-1", "sizes": "512x512", "type": "image/png", "purpose": "any"},
    {"src": "/pwa/icon-maskable-512.png?v=3d-1", "sizes": "512x512", "type": "image/png", "purpose": "maskable"},
]
APP_PAGE = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>%(name)s</title>
<link rel="manifest" href="/vault/%(slug)s/manifest.webmanifest" crossorigin="use-credentials">
<link rel="apple-touch-icon" sizes="180x180" href="/pwa/icon-180.png?v=3d-1">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="%(name)s">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="theme-color" content="#1a1c20">
<link rel="stylesheet" href="/vendor/orc-ds.tokens.css">
<link rel="stylesheet" href="/vault-app/vault-app.css">
</head>
<body data-vault="%(slug)s" style="--vault-hue: %(hue)d">
<main id="vault-app" class="vault-app" aria-busy="true"><p class="vault-app-loading">Opening %(name)s…</p></main>
<script type="module" src="/vault-app/vault-app.js"></script>
</body>
</html>
"""
MISSING_PAGE = """<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Vault not found</title><link rel="stylesheet" href="/vendor/orc-ds.tokens.css">
<style>body{margin:0;padding:24px 16px;background:var(--orc-bg);color:var(--orc-text);font-family:system-ui,sans-serif}</style>
</head><body><h1>Vault not found</h1><p>%(error)s</p><p><a href="/#vaults">Open your vaults in Orc</a></p></body></html>
"""


def vault_hue(slug):
    """frontend's vaultHue, so the app wears the vault's colour before its
    script runs."""
    value = 0
    for char in slug:
        value = (value * 31 + ord(char)) % 360
    return value


def app_manifest(slug, name):
    """A vault's app as a phone installs it. Its scope is all of Orc, so
    pairing a phone from inside the app keeps it in the app."""
    return {
        "id": "/vault/%s" % slug, "name": name, "short_name": name[:12],
        "description": "Your %s vault, from Orc." % name, "lang": "en",
        "start_url": "/vault/%s" % slug, "scope": "/", "display": "standalone",
        "background_color": "#1a1c20", "theme_color": "#1a1c20", "icons": APP_ICONS,
    }


def page_base(slug):
    """The address of the files beside a vault's page."""
    return "/api/vaults/%s/page/" % slug


class Service:
    def __init__(self, context):
        self.context = context
        self.store = vault_store.Store(
            context["home"] / ".orc",
            offered=context.get("plugin_vault_templates"),
            encryption_key=self._encryption_key,
        )
        self.builder = vault_build.Builder(self.store, meetings=context.get("calendar_meetings"),
                                           read_config=context.get("read_config_full"),
                                           notify=context.get("notify_vault"))
        config_dir = context.get("config_dir")
        self.sync = vault_sync.Sync(self.store, config_dir() if callable(config_dir) else context["home"] / ".orc",
                                    building=self.builder.building)
        # Other plugins' widgets, and the next 1:1, come through core; both
        # are empty while the plugins behind them are off.
        self.board = vault_board.Board(self.store, offered=context.get("plugin_vault_widgets"),
                                       one_to_one=context.get("calendar_one_to_one"))
        self._stop = threading.Event()
        self._threads = []
        self.builder.managed = lambda: bool(context.get("automation_provider", lambda _: None)("automations"))
        may_run = context.get("run_schedules")
        if may_run is not None:
            self._start("vault-automations", self.builder.watch, lambda: bool(may_run()) and context["is_enabled"]())
        # Only Orc's own server on the real run store syncs, never a preview or a test.
        if context.get("allow_network"):
            self._start("vault-sync", self.sync.watch, context["is_enabled"])
        pf = self._plugin_files()
        if pf is not None:
            pf.register("vaults", type("_VaultSyncAdapter", (), {"sync": lambda _s, c, st, b: self.sync_connect(c, st, b)})())

    def _encryption_key(self):
        getter = self.context.get("encryption_key")
        return getter() if callable(getter) else None

    def _plugin_files(self):
        getter = self.context.get("plugin_files")
        return getter() if callable(getter) else None

    def _notify_sync(self):
        pf = self._plugin_files()
        if pf is not None:
            pf.notify_changed("vaults")

    def sync_connect(self, client, state, base_dir):
        store = self.store
        key = self._encryption_key()

        def is_building(slug):
            if not slug or not (store.root / slug / vault_store.META).is_file():
                return False
            try:
                return self.builder.building(slug)
            except vault_store.VaultError:
                return False

        def list_local():
            out = []
            order_path = store.root / vault_store.STATE / vault_store.ORDER
            if order_path.is_file():
                out.append(".state/" + vault_store.ORDER)
            for slug in store.slugs():
                if is_building(slug):
                    continue
                folder = store.root / slug
                for name in (vault_store.META, vault_store.SOUL, vault_store.BRIEF):
                    if (folder / name).is_file():
                        out.append(f"{slug}/{name}")
                for note in store._notes(folder):
                    out.append(f"{slug}/{note['path']}")
                for ppath, _st in store._page_files(folder):
                    out.append(f"{slug}/{vault_store.PAGE}/{ppath}")
                ps = store.root / vault_store.STATE / slug / vault_store.PAGE_STATE
                if ps.is_file():
                    out.append(f".state/{slug}/{vault_store.PAGE_STATE}")
            return sorted(out)

        def _target_for(rel):
            parts = rel.split("/")
            if rel == ".state/" + vault_store.ORDER:
                return store.root / vault_store.STATE / vault_store.ORDER, None
            if len(parts) == 3 and parts[0] == ".state" and vault_store.SLUG.fullmatch(parts[1]) and parts[2] == vault_store.PAGE_STATE:
                return store.root / vault_store.STATE / parts[1] / vault_store.PAGE_STATE, parts[1]
            if len(parts) >= 2 and vault_store.SLUG.fullmatch(parts[0]):
                slug = parts[0]
                if any(p in ("", ".", "..") or p.startswith(".") for p in parts[1:]):
                    return None, None
                return store.root.joinpath(*parts), slug
            return None, None

        def read_local(rel):
            target, slug = _target_for(rel)
            if target is None or is_building(slug) or not target.is_file() or target.is_symlink():
                return None
            try:
                return vault_store._read_bytes(target, key=key)
            except (OSError, ValueError):
                return None

        def write_local(rel, data):
            target, slug = _target_for(rel)
            if target is None or is_building(slug):
                return
            vault_store._write(target, data, key=key)

        def delete_local(rel):
            target, slug = _target_for(rel)
            if target is None or is_building(slug):
                return
            if target.is_file():
                with contextlib.suppress(OSError):
                    target.unlink()

        return connect_files.sync_file_tree(
            client,
            list_local=list_local,
            read_local=read_local,
            write_local=write_local,
            delete_local=delete_local,
            state=state,
            base_dir=base_dir,
        )

    def _start(self, name, target, may_run):
        thread = threading.Thread(target=target, name=name, daemon=True, args=(self._stop, may_run))
        thread.start()
        self._threads.append(thread)

    def handle(self, handler, method, path):
        app = (STANDALONE.fullmatch(path) or APP_FILE.fullmatch(path)) if method == "GET" else None
        if not (app or path == PREFIX or path.startswith(PREFIX + "/")) or method not in ("GET", "POST"):
            return False
        if not self.context["is_enabled"]():
            handler.json_error(404, "Vaults is disabled.", False)
            return True
        try:
            if app:
                return self.serve_app(handler, app)
            page = PAGE.fullmatch(path) if method == "GET" else None
            if page:
                return self.serve_page(handler, page[1], page[2] or vault_store.PAGE_INDEX)
            frame = FRAME.fullmatch(path) if method == "GET" else None
            if frame:
                mode = (parse_qs(urlsplit(handler.path).query).get("mode") or [None])[0]
                return self.serve_frame(handler, frame[1], mode)
            if method == "GET":
                status, payload = self.get(path)
            else:
                data = handler.read_json_object(BODY_LIMIT)
                if data is None:
                    raise vault_store.invalid("Send a JSON object.")
                status, payload = self.post(path, data)
                # A change here goes to the other machines soon, not at the next minute.
                if status == 200:
                    self.sync.nudge()
                    self._notify_sync()
        except vault_store.VaultError as error:
            status, payload = error.status, error.payload()
        except OSError as error:
            status, payload = 503, {"error": "Your vaults are unavailable: %s" % error.strerror, "code": "unavailable"}
        if status is None:
            status, payload = 404, {"error": "Not found.", "code": "not_found"}
        handler._respond(status, json.dumps(payload).encode(), "application/json", {"Cache-Control": "no-store"})
        return True

    def _send(self, handler, slug, body, kind):
        headers = page_frame.headers(handler.headers.get("Host"), page_base(slug))
        if kind.startswith("video/"):
            # WebKit plays a video only from a server that answers byte ranges.
            handler.deliver(body, kind, extra_headers=headers)
        else:
            handler._respond(200, body, kind, headers)
        return True

    def serve_page(self, handler, slug, path):
        """A file beside the page, such as a picture. The page itself is
        shown only inside its frame: at an address of its own it would have
        nothing around it to keep it there."""
        body, kind = self.store.page_file(slug, path)
        if kind == "text/html":
            raise vault_store.VaultError(403, "A vault's page opens inside Orc.", "framed_only")
        return self._send(handler, slug, body, kind)

    def serve_frame(self, handler, slug, mode=None):
        name = self.store.detail(slug)["vault"]["name"]
        body, _kind = self.store.page_file(slug, vault_store.PAGE_INDEX)
        page = page_frame.framed(body, page_base(slug), "orcVault", LEAD, mode,
                                 self.store.page_state(slug), self.store.public_live(slug))
        return self._send(handler, slug, page_frame.frame("%s page" % name, page, mode), "text/html")

    def serve_app(self, handler, match):
        """A vault's standalone app: its page, its manifest or the two files
        beside them, all behind Orc's own sign-in like the rest of Orc."""
        if match.re is APP_FILE:
            kind = APP_FILES.get(match[1])
            if kind is None:
                raise vault_store.VaultError(404, "Not found.")
            body = (HERE / match[1]).read_bytes()
            handler._respond(200, body, kind, {"Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff"})
            return True
        slug = match[1]
        try:
            name = self.store.detail(slug)["vault"]["name"]
        except vault_store.VaultError as error:
            if match[2]:
                raise
            body = (MISSING_PAGE % {"error": html.escape(str(error))}).encode()
            handler._respond(error.status, body, "text/html", {
                "Cache-Control": "no-store",
                "Content-Security-Policy": "frame-ancestors 'none'",
                "X-Frame-Options": "DENY",
            })
            return True
        if match[2]:
            body, kind = json.dumps(app_manifest(slug, name)).encode(), "application/manifest+json"
            headers = {"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
                       "Referrer-Policy": "no-referrer"}
        else:
            body = (APP_PAGE % {"name": html.escape(name, quote=True), "slug": slug, "hue": vault_hue(slug)}).encode()
            kind = "text/html"
            headers = {"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
                       "Referrer-Policy": "no-referrer",
                       "Content-Security-Policy": "frame-ancestors 'none'",
                       "X-Frame-Options": "DENY"}
        handler._respond(200, body, kind, headers)
        return True

    def set_live(self, slug, data):
        """Give a vault's page new live data, for an automation of Orc's own.
        No route leads here, so a page cannot."""
        self.store.set_live(slug, data)
        self.context.get("broadcast_ui", lambda event: None)({"type": "vault-live", "slug": slug})

    def delete(self, slug):
        """Move a vault to the trash, here and on every computer it syncs to."""
        self.builder.stop(slug)
        self.sync.forget(slug)
        self.store.delete(slug)
        self.board.forget()

    def unused(self, slug, seal):
        """Whether a vault is as it was when ``seal`` was taken: nobody has put
        anything in it since, is changing its page or syncs it."""
        return (not self.builder.building(slug) and not self.sync.status(slug)["enabled"]
                and self.store.seal(slug) == seal)

    def phone_url(self):
        """Orc's private Orc Connect address while phone access is on, else None."""
        found = self.context.get("phone_url")
        try:
            return found() if callable(found) else None
        except Exception:
            return None

    def listed(self):
        return [{**vault, "building": self.builder.building(vault["slug"])} for vault in self.store.list()]

    def detail(self, slug):
        """A vault as its page in Orc shows it: the store's detail, how its
        build stands and what it was last asked."""
        # First, as reading it records a build that has just ended.
        build = self.builder.status(slug)
        return {**self.store.detail(slug), "build": build, "history": self.store.history(slug, HISTORY_SHOWN),
                "accounts": claude_accounts.available(), "phoneUrl": self.phone_url(), "sync": self.sync.status(slug)}

    @staticmethod
    def default_model():
        """What a new vault builds with when the dialog names no model."""
        return model_defaults.default("claude", vault_store.DEFAULT_MODEL)

    def model_places(self, _config):
        """Each vault's own model, for a model upgrade to move."""
        found = []
        for slug in self.store.slugs():
            with contextlib.suppress(vault_store.VaultError):
                model = self.store.saved_model(slug)
                if model:
                    found.append(model_upgrades.stored_place(
                        "vaults", "Vaults", "claude", model,
                        functools.partial(self.store.move_model, slug), items=[self.store.name(slug)]))
        return found

    def listing(self):
        """The Vaults page: the vaults, their widget board, and what the New
        vault dialog starts on (the defaults) and offers (the logins)."""
        vaults = self.listed()
        return {"vaults": vaults, "board": self.board.view(vaults), "templates": vault_store.templates(self.store.templates()),
                "root": str(self.store.root),
                "defaults": {"model": self.default_model(), "effort": vault_store.DEFAULT_EFFORT},
                "accounts": claude_accounts.available()}

    def get(self, path):
        if path == PREFIX:
            return 200, self.listing()
        match = NOTE.fullmatch(path)
        if match and not match[3]:
            return 200, {"note": self.store.read_note(match[1], match[2])}
        match = LIVE.fullmatch(path)
        if match:
            self.store.state_dir(match[1])
            return 200, {"live": self.store.public_live(match[1])}
        match = VAULT.fullmatch(path)
        if match and not match[2]:
            return 200, self.detail(match[1])
        return None, None

    def post(self, path, data):
        store = self.store
        if path == PREFIX and "order" in data:
            only(data, "order")
            store.reorder(data["order"])
            return 200, {"vaults": self.listed()}
        if path == BOARD:
            only(data, *vault_board.CHANGE_FIELDS)
            self.board.change(data, self.listed())
            return 200, self.listing()
        if path == MANAGER:
            only(data, "prompt")
            self.board.manage(data.get("prompt"), self.listed())
            return 200, self.listing()
        if path == MANAGER_UNDO:
            only(data)
            self.board.undo()
            return 200, self.listing()
        if path == PREFIX:
            only(data, "name", "template", "purpose", "model", "effort", "account")
            check_account(data)
            settings = {"model": self.default_model(),
                        **{key: data[key] for key in ("model", "effort", "account") if key in data}}
            created = store.create(data.get("name"), data.get("template") or "blank", data.get("purpose"), settings)
            return 200, self.detail(created["vault"]["slug"])
        match = PAGE_STATE.fullmatch(path)
        if match:
            only(data, "changes")
            store.save_page_state(match[1], data.get("changes"))
            return 200, {"ok": True}
        match = COMPOSE.fullmatch(path)
        if match:
            only(data, "id")
            return 200, store.compose(match[1], data.get("id"))
        match = PROPOSAL.fullmatch(path)
        if match:
            only(data)
            proposal = store.decide(match[1], match[2], match[3] == "approve")
            if match[3] == "approve":
                # The page takes up the entry now; one that cannot start
                # leaves it for the next build.
                try:
                    self.builder.absorb(match[1])
                except vault_store.VaultError:
                    pass
            return 200, {"proposal": proposal, **self.detail(match[1])}
        match = AUTOMATION.fullmatch(path)
        if match:
            only(data, "enabled", "delete", "run", "notify")
            if data.get("run") is True:
                self.builder.run_automation(match[1], match[2])
            elif data.get("delete") is True:
                store.set_automation(match[1], match[2], delete=True)
            else:
                store.set_automation(match[1], match[2], enabled=data.get("enabled"), notify=data.get("notify"))
            return 200, self.detail(match[1])
        match = NOTE.fullmatch(path)
        if match:
            if match[3]:
                only(data)
                store.delete_note(match[1], match[2])
                return 200, self.detail(match[1])
            only(data, "text", "baseMtime")
            return 200, {"note": store.save_note(match[1], match[2], data.get("text"), data.get("baseMtime"))}
        match = VAULT.fullmatch(path)
        if not match:
            return None, None
        slug, action = match[1], match[2]
        if action == "/build":
            only(data, "prompt", "attachments")
            self.builder.ask(slug, data.get("prompt"), attachments=data.get("attachments"))
        elif action == "/unqueue":
            only(data, "id")
            if not isinstance(data.get("id"), str):
                raise vault_store.invalid("id names a waiting message.")
            return 200, {"unqueued": self.builder.unqueue(slug, data["id"]), **self.detail(slug)}
        elif action == "/stop":
            only(data)
            self.builder.stop(slug)
        elif action == "/undo":
            only(data)
            if self.builder.building(slug):
                raise vault_store.VaultError(409, "Stop the build before undoing.", "busy")
            store.undo(slug)
        elif action == "/settings":
            only(data, "model", "effort", "account", "calendar")
            check_account(data)
            store.save_settings(slug, data)
        elif action == "/tools":
            only(data, "tool", "allowed")
            if not isinstance(data.get("allowed"), bool):
                raise vault_store.invalid("allowed is true or false.")
            store.allow_tool(slug, data.get("tool"), data["allowed"])
        elif action == "/links":
            only(data, "host", "allowed")
            if not isinstance(data.get("allowed"), bool):
                raise vault_store.invalid("allowed is true or false.")
            store.allow_link(slug, data.get("host"), data["allowed"])
        elif action == "/soul":
            only(data, "text", "baseMtime")
            store.save_soul(slug, data.get("text"), data.get("baseMtime"))
        elif action in ("/wins", "/talking-points"):
            # Typed into a widget on the Vaults page, which redraws from the list.
            only(data, "text")
            if action == "/wins":
                vault_widgets.log_win(store, slug, data.get("text"), self.board.clock)
                # The page takes the win up as it does an approved entry; one
                # that cannot build now leaves it for the next build.
                try:
                    self.builder.absorb(slug)
                except vault_store.VaultError:
                    pass
            else:
                vault_widgets.add_talking_point(store, slug, data.get("text"), self.board.clock)
            return 200, self.listing()
        elif action == "/notes":
            only(data, "path", "text")
            return 200, {"note": store.create_note(slug, data.get("path"), data.get("text") or "")}
        elif action == "/sync":
            only(data, "enabled", "join")
            if not isinstance(data.get("enabled"), bool) or not isinstance(data.get("join", False), bool):
                raise vault_store.invalid("enabled and join are true or false.")
            if data["enabled"] and not self.sync.available():
                raise vault_store.VaultError(409, "Set up your Cloudflare Worker first.", "no_worker")
            self.sync.set_enabled(slug, data["enabled"], data.get("join", False))
        elif action == "/delete":
            only(data, "confirm")
            if data.get("confirm") is not True:
                raise vault_store.invalid("Deleting a vault needs confirm: true.")
            self.delete(slug)
            return 200, {"vaults": self.listed()}
        else:
            only(data, "name")
            store.rename(slug, data.get("name"))
        return 200, self.detail(slug)

    def deactivate(self):
        pf = self._plugin_files()
        if pf is not None:
            pf.unregister("vaults")
        self._stop.set()
        self.sync.nudge()
        for thread in self._threads:
            if thread.is_alive():
                thread.join(timeout=2)
        self._threads = []
        return True


def check_account(data):
    if data.get("account") not in (None, "", *claude_accounts.available()):
        raise vault_store.invalid("That Claude login is not on this computer.")


def only(data, *allowed):
    unknown = sorted(set(data) - set(allowed))
    if unknown:
        raise vault_store.invalid("Unknown fields: %s." % ", ".join(unknown))


def activate(context):
    return Service(context)
