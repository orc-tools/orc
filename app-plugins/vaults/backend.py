"""The Vaults page's routes, and the thread that runs each vault's
automations, both only while the plugin is enabled."""
import base64
import contextlib
import functools
import html
import json
import re
import sys
import threading
from pathlib import Path
from types import SimpleNamespace
from urllib.parse import parse_qs, quote, unquote, urlsplit

import claude_accounts
import connect_files
import model_defaults
import model_upgrades
import orc_crypto
import page_frame

from . import vault_brand, vault_build, vault_references, vault_store, vault_sync, vault_work

PREFIX = "/api/vaults"
CLOUDFLARE = PREFIX + '/.cloudflare'
# What a new vault could draw on, before there is one. It starts with a dot, which
# no vault's slug can, so a vault called "references" keeps all of its routes.
REFERENCES = PREFIX + "/.references"
PICTURE = re.compile(r"/api/vaults/(\.references|[a-z0-9-]+/references)/([0-9a-f]{16})")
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
VAULT = re.compile(r"/api/vaults/([a-z0-9-]+)(/soul|/notes|/delete|/build|/unqueue|/stop|/undo|/settings|/tools|/links|/sync|/references)?")
HISTORY_SHOWN = 20
# A font of the project a page is about, in its @font-face, and how much of
# them one page carries.
FONT_URL = re.compile(r"""url\(\s*(["']?)(?:\./)?(%s/[^"'()<>\s]+?(?:%s))\1\s*\)"""
                      % (vault_store.PROJECT, "|".join(map(re.escape, vault_store.FONT_KINDS))), re.I)
FONTS_MAX_BYTES = 2 * 1024 * 1024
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
            encryption_key=context.get("encryption_key"),
        )
        self.builder = vault_build.Builder(self.store, meetings=context.get("calendar_meetings"),
                                           read_config=context.get("read_config_full"),
                                           notify=context.get("notify_vault"))
        config_dir = context.get("config_dir")
        self.sync = vault_sync.Sync(self.store, config_dir() if callable(config_dir) else context["home"] / ".orc",
                                    building=self.builder.building, changed=lambda: self._tell('vault-page', ''),
                                    allowed=self._cloud_allowed)
        provider = context.get("automation_provider", lambda _: None)
        self.work = vault_work.Work(self.store, lambda: provider("campaigns"), self._may_join)
        self.references = vault_references.References()
        self.builder.about = self.work.about
        self.builder.look = self.look
        self.builder.project_file = self.project_file
        self.builder.make_plugin = self.make_plugin
        self.builder.asked = lambda slug: self._tell("vault-page", slug)
        self._stop = threading.Event()
        self._threads = []
        self.builder.managed = lambda: bool(provider("automations"))
        may_run = context.get("run_schedules")
        if may_run is not None:
            self._start("vault-automations", self.builder.watch, lambda: bool(may_run()) and context["is_enabled"]())
        # Only Orc's own server on the real run store syncs, never a preview or a test.
        if context.get("allow_network"):
            self._start("vault-sync", self.sync.watch, lambda: self._live() and context["is_enabled"]())
        pf = self._plugin_files()
        if pf is not None:
            pf.register("vaults", type("_VaultSyncAdapter", (), {"sync": lambda _s, c, st, b: self.sync_connect(c, st, b)})())

    def _live(self):
        return (self.context.get('allow_network') is True and not self.context.get('is_preview', lambda: False)()
                and not self.context.get('is_demo', lambda: False)())

    def _cloud_allowed(self):
        return self._live() and self.context.get('vault_cloud', lambda: False)()

    def _connect_id(self, key=None):
        files = self._plugin_files()
        if not files or not self._cloud_allowed():
            return None
        account = files.account
        state = account.sync.account()
        if not state or not state.get('owner') or not account.token or account.key_mismatch:
            return None
        key = key or self._encryption_key()
        return orc_crypto.opaque_namespace('vaults:' + state['userId'], key) if key else None

    def _may_join(self):
        """Only the Orc that runs the user's schedules joins vaults and
        projects: never a preview, and never the demo."""
        may_run = self.context.get("run_schedules")
        return bool(may_run and may_run()) and not self.context.get("is_demo", lambda: False)()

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
        changed = self._sync_tree(client, state, base_dir, None)
        # Keep opted-in vaults out of the old automatic namespace, even on
        # computers still running an older release. Pin each pass to one login.
        account = client.account
        token = getattr(account, 'token', None)
        destination = self._connect_id(client.key)
        if destination and token:
            def api(path, data=None, method=None):
                if token != account.token or not self._cloud_allowed() or not account.sync.account():
                    raise ValueError('Orc Connect changed during vault sync. Try again.')
                reply = account.call(token, method, path, data)
                # A list can arrive after sign-out or a key change. Discard it
                # before the file merger can restore anything on this computer.
                if method == 'GET' and (token != account.token or destination != self._connect_id(client.key)):
                    raise ValueError('Orc Connect changed during vault sync. Try again.')
                return reply

            private = connect_files.NamespaceClient(SimpleNamespace(api=api), client.key, 'vaults:' + destination)
            tracked = state.setdefault('personal', {}).setdefault(destination, {})
            changed |= self._sync_tree(private, tracked, base_dir / destination if base_dir else None, destination)
            client.unreadable += private.unreadable
        if changed:
            self._tell('vault-page', '')
        return changed

    def _sync_tree(self, client, state, base_dir, destination):
        store = self.store
        key = client.key
        trash = connect_files.SyncTrash(store.root)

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
            if not destination and order_path.is_file():
                out.append(".state/" + vault_store.ORDER)
            for slug in store.slugs():
                if skip(slug + '/' + vault_store.META):
                    continue
                folder = store.root / slug
                for name in (vault_store.META, vault_store.SOUL, vault_store.BRIEF):
                    if (folder / name).is_file():
                        out.append(f"{slug}/{name}")
                for note in store._notes(folder):
                    out.append(f"{slug}/{note['path']}")
                for ppath, _st in store._page_files(folder):
                    out.append(f"{slug}/{vault_store.PAGE}/{ppath}")
            # An interrupted deletion can leave settings without a vault.
            state_root = store.root / vault_store.STATE
            if not destination and state_root.is_dir() and not state_root.is_symlink():
                for folder in state_root.iterdir():
                    if (vault_store.SLUG.fullmatch(folder.name) and not folder.is_symlink()
                            and (folder / vault_store.PAGE_STATE).is_file()):
                        out.append(f".state/{folder.name}/{vault_store.PAGE_STATE}")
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
                try:
                    return store._inside(store.root, rel), slug
                except vault_store.VaultError:
                    return None, None
            return None, None

        def dependent_owner(rel):
            if rel.startswith(".state/"):
                return _target_for(rel)[1]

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
                return False
            if destination:
                with store._locked():
                    if (store.root / slug).exists() and store.connect_id(slug) != destination:
                        raise ValueError('A different vault now uses this name.')
                    if not store.personal(slug):
                        vault_store._write_json(store._state(slug) / 'personal', {'connect': destination})
                    vault_store._write(target, data, key=key)
                return
            vault_store._write(target, data, key=key)

        def delete_local(rel):
            target, slug = _target_for(rel)
            if target is None or is_building(slug):
                return False
            if target.name == vault_store.META:
                trash.move_item(rel)
            else:
                trash.move(rel, owner=dependent_owner(rel))

        def skip(rel):
            if destination:
                slug, _, path = rel.partition('/')
                if not vault_store.SLUG.fullmatch(slug) or (path != vault_store.META and not store.synced_path(path)):
                    return True
                if store.personal(slug):
                    return store.connect_id(slug) != destination or is_building(slug)
                return (store.root / slug).exists()
            if rel == '.state/' + vault_store.ORDER:
                # Deleted vaults can still be named in the last saved order.
                known = set(store.slugs())
                return any(slug not in known or store.personal(slug) for slug in store._order(key=key))
            slug = rel.removeprefix('.state/').partition('/')[0]
            return store.personal(slug) or is_building(slug)

        return connect_files.sync_file_tree(
            client,
            list_local=list_local,
            read_local=read_local,
            write_local=write_local,
            delete_local=delete_local,
            state=state,
            base_dir=base_dir,
            skip=skip,
            local_root=store.root,
            nested=(vault_store.STATE,),
            marker=vault_store.META,
            dependent_owner=dependent_owner,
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
            picture = PICTURE.fullmatch(path) if method == "GET" else None
            if picture:
                body, kind = self.references.picture(picture[2])
                handler._respond(200, body, kind, {"Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff"})
                return True
            if path == CLOUDFLARE and (not self._cloud_allowed() or not handler._secret_entry_local()):
                raise vault_store.VaultError(403, 'Set up Cloudflare in the local Orc app on this computer.')
            if method == "GET":
                status, payload = self.get(path)
                if path == PREFIX and self._cloud_allowed() and handler._secret_entry_local():
                    payload['cloudStorage'] = {'connect': self._connect_id()}
            else:
                data = handler.read_json_object(BODY_LIMIT)
                if data is None:
                    raise vault_store.invalid("Send a JSON object.")
                if ((path == PREFIX and data.get('storage') in ('cloudflare', 'connect')) or
                        (path.endswith('/sync') and data.get('enabled') is True and self.sync.available())):
                    if not self._cloud_allowed() or not handler._secret_entry_local():
                        raise vault_store.VaultError(403, 'Cloud vaults are unavailable here.')
                status, payload = self.post(path, data)
                # A change here goes to the other machines soon, not at the next minute.
                if status == 200:
                    self.sync.nudge()
                    self._notify_sync()
            if status == 200 and 'sync' in payload and self._cloud_allowed() and handler._secret_entry_local():
                payload['sync']['canChoose'] = True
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
        body, kind = self.page_file(slug, path)
        if kind == "text/html":
            raise vault_store.VaultError(403, "A vault's page opens inside Orc.", "framed_only")
        return self._send(handler, slug, body, kind)

    def page_file(self, slug, path):
        """A file beside the page. One of its project's shows from there until
        the build ends and Orc keeps a copy."""
        try:
            return self.store.page_file(slug, path)
        except vault_store.VaultError as missing:
            folder, _, name = path.partition("/")
            found = self.project_file(slug, name) if missing.status == 404 and folder == vault_store.PROJECT else None
            if not found:
                raise
            return Path(found).read_bytes(), vault_store.PAGE_TYPES[Path(found).suffix.lower()]

    def project_file(self, slug, path):
        """The full path of a picture or font of the project a vault is about, or None."""
        project = self.work.project(slug)
        return vault_brand.find(project["path"], path) if project else None

    def project_icon(self, path):
        found = self.context.get("project_icon")
        return found(path) if callable(found) else None

    def look(self, slug, new):
        """What a build is told of the look of the project its vault is about."""
        project = self.work.project(slug)
        if not project or not Path(project["path"]).is_dir():
            return []
        return vault_brand.told(project["path"], project["name"], self.project_icon(project["path"]), new)

    def _with_fonts(self, slug, body):
        """The page with its project's fonts inside it. A page in a sandbox has
        no origin, and a browser refuses such a page every font it has to fetch."""
        room, fonts = FONTS_MAX_BYTES, {}

        def inside(match):
            nonlocal room
            path = unquote(match[2])
            if path not in fonts:
                try:
                    data, kind = self.page_file(slug, path)
                except (OSError, vault_store.VaultError):
                    return match[0]
                if len(data) > room:
                    return match[0]
                room -= len(data)
                fonts[path] = 'url("data:%s;base64,%s")' % (kind, base64.b64encode(data).decode("ascii"))
            return fonts[path]

        return FONT_URL.sub(inside, body.decode("utf-8", "replace")).encode("utf-8")

    @orc_crypto.file_reads()
    def serve_frame(self, handler, slug, mode=None):
        name = self.store.name(slug)
        body, _kind = self.store.page_file(slug, vault_store.PAGE_INDEX)
        body = self._with_fonts(slug, body)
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
            name = self.store.name(slug)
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
        self._tell("vault-live", slug)

    def _tell(self, kind, slug):
        """Tell open windows a vault has something new to read."""
        self.context.get("broadcast_ui", lambda event: None)({"type": kind, "slug": slug})

    def delete(self, slug):
        """Move a vault and its work to the trash, here and on every computer
        it syncs to. The vault goes first: cut off there, its work is left
        where it is and no vault is made for it again."""
        self.builder.stop(slug)
        self.sync.forget(slug)
        self.store.delete(slug)
        self.work.delete(slug)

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

    @orc_crypto.file_reads()
    def listed(self):
        records = self.work.join()
        rows = self.work.rows(records)
        return [{**vault, "building": self.builder.building(vault["slug"]), "work": rows.get(vault["slug"])}
                for vault in self.store.list()]

    @orc_crypto.file_reads()
    def detail(self, slug):
        """A vault as its page in Orc shows it: the store's detail, how its
        build stands and what it was last asked."""
        # First, as reading it records a build that has just ended.
        build = self.builder.status(slug)
        sync = self.sync.status(slug)
        connect = self.store.connect_id(slug)
        if connect:
            sync.update(connect=True, paused=connect != self._connect_id())
        return {**self.store.detail(slug), "build": build, "work": self.work.rows(vault=slug).get(slug),
                "history": self.store.history(slug, HISTORY_SHOWN),
                "accounts": claude_accounts.available(), "phoneUrl": self.phone_url(), "sync": sync}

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
        """The Vaults page: the vaults, and what a new one starts on (the
        defaults) and is offered (the templates, the repos and the logins)."""
        vaults = self.listed()
        return {"vaults": vaults, "waiting": [] if self._may_join() else self.work.waiting(),
                "repos": self.work.repos(), "templates": vault_store.templates(self.store.templates()),
                "root": str(self.store.root),
                "defaults": {"model": self.default_model(), "effort": vault_store.DEFAULT_EFFORT},
                "accounts": claude_accounts.available()}

    def get(self, path):
        if path == CLOUDFLARE:
            return 200, self.sync.destination()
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
        if match and match[2] == "/references":
            self.store.state_dir(match[1])
            return 200, self.references.read(*self.work.sources(match[1]))
        return None, None

    def post(self, path, data):
        store = self.store
        if path == CLOUDFLARE:
            only(data, 'account')
            self.sync.setup(data.get('account'))
            return 200, self.sync.destination()
        if path == PREFIX and "order" in data:
            only(data, "order")
            store.reorder(data["order"])
            return 200, {"vaults": self.listed()}
        if path == REFERENCES:
            only(data, "repos", "name", "say")
            return 200, self.drawn_on(self.work.known_repos(data.get("repos")), data.get("name", ""), data.get("say", ""))
        if path == PREFIX:
            return 200, self.create(data)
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
        elif action == "/notes":
            only(data, "path", "text")
            return 200, {"note": store.create_note(slug, data.get("path"), data.get("text") or "")}
        elif action == "/sync":
            only(data, "enabled", "join")
            if not isinstance(data.get("enabled"), bool) or not isinstance(data.get("join", False), bool):
                raise vault_store.invalid("enabled and join are true or false.")
            if data["enabled"] and not self.sync.available():
                raise vault_store.VaultError(409, "Set up Cloudflare storage first.", "no_worker")
            if data['enabled'] and (not self._cloud_allowed() or store.connect_id(slug)):
                raise vault_store.VaultError(403, 'This vault cannot use Cloudflare storage.')
            self.sync.set_enabled(slug, data["enabled"], data.get("join", False))
        elif action == "/delete":
            only(data, "confirm")
            if data.get("confirm") is not True:
                raise vault_store.invalid("Deleting a vault needs confirm: true.")
            self.delete(slug)
            return 200, {"vaults": self.listed()}
        elif action is None:
            only(data, "name")
            store.rename(slug, data.get("name"))
            self.work.rename(slug, store.name(slug))
        else:
            return None, None
        return 200, self.detail(slug)

    def drawn_on(self, repos, name, say):
        """What a new vault of this name would draw on: the one project it is
        about, which it names or links, with the icon it can wear, and what
        goes past while its page is built."""
        if not isinstance(name, str) or not isinstance(say, str):
            raise vault_store.invalid("name and say are text.")
        project = self.work.about_project(repos, name, say)
        found = self.references.read(repos or ([project["path"]] if project else []), [], [])
        if project:
            path = str(Path(project["path"]).expanduser().resolve())
            icon = self.project_icon(path)
            logo = None if icon else next((logo for logo in vault_brand.logos(path)
                                           if Path(logo).suffix.lower() in vault_references.PICTURE_TYPES), None)
            project = {**project, "icon": "/api/project-icon?project=" + quote(project["path"], safe="") if icon
                       else "%s/%s" % (REFERENCES, self.references.keep(path, logo)) if logo else ""}
        return {**found, "project": project}

    def create(self, data):
        """A new vault with what it draws on, and its first build started when
        the user said what the page is for. Everything they gave is checked
        before the vault is made. When a link cannot be saved or the build
        cannot start, the vault stays and the reason is told: a second try
        would find its name taken."""
        only(data, "name", "template", "purpose", "model", "effort", "account", "prompt", "repos", "links",
             "attachments", "storage", "destination")
        storage = data.get('storage', 'local')
        if storage not in ('local', 'cloudflare', 'connect') or (storage == 'local' and 'destination' in data):
            raise vault_store.invalid('Choose a storage location for the vault.')
        if storage != 'local' and not self._cloud_allowed():
            raise vault_store.VaultError(403, 'Cloud vaults are unavailable here.')
        connect = None
        if storage == 'connect':
            connect = self._connect_id()
            if not connect or data.get('destination') != connect:
                raise vault_store.VaultError(409, 'Check your Orc Connect account, Settings sync and encryption key.')
        check_account(data)
        repos, links = self.work.known_repos(data.get("repos")), vault_work.clean_links(data.get("links"))
        prompt, attachments = data.get("prompt"), self.builder.check(data.get("prompt"), data.get("attachments"))
        settings = {"model": self.default_model(),
                    **{key: data[key] for key in ("model", "effort", "account") if key in data}}
        avoid = self.work.kept_names()
        if storage == 'cloudflare':
            dest = self.sync.destination()
            if (not dest.get('configured') or dest.get('mismatch') or not data.get('destination')
                    or data['destination'] != (dest.get('worker') or dest.get('account'))):
                raise vault_store.VaultError(409, 'Check your Cloudflare vault storage before creating this vault.')
            name = vault_store.clean_name(data.get('name')).lower()
            remote = self.sync.remote_vaults()
            if any((row.get('name') or '').lower() == name for row in remote):
                raise vault_store.VaultError(409, 'That vault is already in Cloudflare. Open it from Vaults or choose another name.')
            avoid.update(row['slug'] for row in remote)
        slug = self.store.create(data.get("name"), data.get("template") or "blank", data.get("purpose"),
                                 settings, avoid, personal=True, connect=connect)["vault"]["slug"]
        failed = None
        sync_error = None
        if storage == 'cloudflare':
            try:
                self.sync.set_enabled(slug, True)
            except (vault_store.VaultError, OSError) as error:
                sync_error = 'Saved locally. %s Retry in Settings → Other devices.' % error
        try:
            self.work.start(slug, repos, links)
        except Exception as error:
            print("vaults: %s: could not link: %s" % (slug, error), file=sys.stderr)
            failed = "Could not save its repos and links: %s" % error
        if prompt:
            try:
                self.builder.ask(slug, prompt, attachments=attachments)
            except vault_store.VaultError as error:
                failed = " ".join(filter(None, (failed, str(error))))
        return {**self.detail(slug), "buildError": failed, "syncError": sync_error}

    def make_plugin(self, slug, brief):
        """Hand a plugin the page's builder asked for to the vault's chat,
        which starts the run that builds it."""
        self.work.join()
        source = self.context.get("orc_source_project", lambda: None)()
        self.work.chat(slug, vault_work.plugin_prompt(self.store.name(slug), brief, source))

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
