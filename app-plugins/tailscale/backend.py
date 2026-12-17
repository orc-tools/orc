"""The Tailscale plugin's routes: setup checks, phone access and shared plans.

Only Orc on this Mac, on the instance behind Orc.app, may read or change
them (``handler._host_owner()``); a paired phone or a preview sees nothing.
The routes come back on their own when that instance starts, as they did
when this lived in core.
"""
import html
import json
import re
import threading
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from . import localhost_forward
from . import share_server
from . import tailscale_access as access

RUN_ID = re.compile(r'[A-Za-z0-9][A-Za-z0-9._-]{0,200}')
HOST_ONLY = 'Manage Tailscale in Orc on the host machine.'
REMOTE_ONLY = 'Localhost forwarding works only from a paired remote browser.'
# A phone showing a linked laptop asks this Mac for that laptop's links, and
# this Mac's localhost is not that laptop's.
ON_LINKED_LAPTOP = ("This page is from a linked laptop, whose localhost isn't on this Mac. "
                    "Open it from that laptop's own phone address.")


def _error_page(title, detail):
    return (
        '<!doctype html><html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1">'
        f'<title>{html.escape(title)}</title>'
        '<style>'
        ':root{color-scheme:light dark;--bg:#e3e5e4;--panel:#eceeec;--border:#a8b0aa;--text:#38423c;--heading:#202722;--accent:#2d6983;}'
        '@media(prefers-color-scheme:dark){:root{--bg:#1a1c20;--panel:#16181b;--border:#3b4540;--text:#c7cfca;--heading:#e0e5e2;--accent:#78a9c2;}}'
        'body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:var(--bg);color:var(--text);font:14px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;}'
        'main{max-width:440px;padding:20px 24px;border:1px solid var(--border);border-radius:10px;background:var(--panel);}'
        'h1{margin:0 0 8px;font-size:17px;color:var(--heading);}p{margin:0 0 14px;}'
        'a{color:var(--accent);text-decoration:none;font-weight:600;}a:hover{text-decoration:underline;}'
        '</style></head><body><main>'
        f'<h1>{html.escape(title)}</h1><p>{html.escape(detail)}</p>'
        '<a href="/">Back to Orc</a>'
        '</main></body></html>'
    ).encode('utf-8')


class Service:
    def __init__(self, context):
        self.context = context
        config_dir = Path(context['config_dir']())
        mcp_provider = context.get('mcp_provider')
        self.mcp_provider = mcp_provider if callable(mcp_provider) else (lambda: None)
        self.shares = share_server.Store(config_dir / 'shares')
        self.manager = access.Manager(config_dir, access.Backends(
            context['make_server'],
            config_dir,
            context.get('orc_port', 4173),
            lambda: (self.mcp_provider() or {}).get('command'),
            make_share=lambda address: share_server.make_server(self.shares, address),
            bot_provider=self.mcp_provider,
        ))
        self.forwards = localhost_forward.ForwardManager(
            config_dir,
            blocked_ports=context.get('blocked_forward_ports') or (lambda: set()),
            authenticate_device=context.get('authenticate_device') or (lambda *args: None),
        )
        if context.get('owns_native_app') is True:
            threading.Thread(target=self.restore, name='tailscale-restore', daemon=True).start()

    def restore(self):
        try:
            self.shares.prune()
        except OSError:
            pass
        try:
            self.forwards.cleanup_stale()
        except Exception:
            pass
        self.manager.restore()

    def watch_tick(self):
        self.forwards.sweep()

    def sweep_forwards(self, immediate=True):
        self.forwards.sweep(immediate=bool(immediate))
        return True

    # Core reaches these through APP_PLUGIN_RUNTIME.invoke.
    def phone_url(self):
        return self.manager.phone_url()

    def close(self):
        self.forwards.close()
        self.manager.backends.close()
        return True

    def deactivate(self):
        self.forwards.close()
        self.manager.backends.close()
        self.manager.suspend_public()
        return True

    # ------------------------------------------------------------------ HTTP
    def handle(self, handler, method, path):
        if path == '/tailscale/open':
            return self._handle_open(handler, method)
        if path != '/api/tailscale' and not path.startswith('/api/tailscale/'):
            return False
        action = path[len('/api/tailscale/'):] if path.startswith('/api/tailscale/') else ''
        if not handler._host_owner():
            if method == 'GET' and action == '':
                self.respond(handler, {'eligible': False, 'error': HOST_ONLY})
            else:
                handler.json_error(403, 'manage Tailscale in Orc on the host machine', False)
            return True
        try:
            if method == 'GET':
                if action == '':
                    return self.respond(handler, self.status())
                if action == 'setup':
                    return self.respond(handler, {'steps': access.setup_steps(), **self.status()})
                if action == 'share':
                    return self.respond(handler, self.share_state(self.query_run(handler)))
                handler.send_error(404)
                return True
            if method != 'POST':
                handler.send_error(405)
                return True
            if action == 'pairing-code':
                if Path(self.context['pairing_code_path']()).exists():
                    return self.respond(handler, {'customCodeSet': True})
                return self.respond(handler, self.context['new_pairing_code']())
            if action == 'mcp-owner-code':
                return self.respond(handler, {'code': self.manager.owner_code()})
            if action == 'share':
                return self.respond(handler, self.share(self.body_run(handler)))
            if action == 'share-stop':
                run_id = self.body_run(handler)
                self.shares.stop(run_id)
                return self.respond(handler, self.share_state(run_id))
            if action == 'sign-out-all':
                self.context['sign_out_all_devices']()
            elif action == 'forwards-enable':
                self.forwards.set_enabled(True)
            elif action == 'forwards-disable':
                self.forwards.set_enabled(False)
            elif action == 'forwards-stop':
                self.forwards.stop_all()
            elif action in ('phone-enable', 'phone-disable',
                            'mcp-enable', 'mcp-disable',
                            'share-enable', 'share-disable'):
                channel, operation = action.split('-')
                if action == 'phone-disable':
                    self.forwards.stop_all()
                self.manager.change(channel, operation == 'enable')
            else:
                handler.send_error(404)
                return True
            return self.respond(handler, self.status())
        except ValueError as exc:  # AccessError, ShareError, and ForwardError are ValueErrors
            handler.json_error(409, str(exc), False)
            return True
        except OSError as exc:
            handler.json_error(409, str(exc), False)
            return True

    def _handle_open(self, handler, method):
        if method != 'GET':
            handler.send_error(405)
            return True
        query = parse_qs(urlsplit(handler.path).query)
        as_json = (query.get('format') or [''])[0] == 'json'

        def fail(status, message, setting=None, title="Can't open local link"):
            if as_json:
                body = {'error': message}
                if setting:
                    body['setting'] = setting
                handler._respond(status, json.dumps(body).encode(), 'application/json',
                                 {'Cache-Control': 'no-store'})
            else:
                handler._respond(status, _error_page(title, message), 'text/html',
                                 {'Cache-Control': 'no-store'})
            return True

        if not handler._lan_listener() or not handler.orc_device or handler._phone_relayed():
            return fail(403, REMOTE_ONLY, title='Unavailable')
        headers = handler.headers
        if (headers.get('Sec-Fetch-Site') != 'same-origin'
                or (not as_json and headers.get('Sec-Fetch-Mode') != 'navigate')
                or headers.get('Origin') not in (None, 'https://' + headers.get('Host', ''))):
            return fail(403, 'Open this link from Orc.')
        if handler._phone_laptop():
            return fail(409, ON_LINKED_LAPTOP)
        raw_url = (query.get('url') or [''])[0]
        try:
            dest = self.forwards.open_url(raw_url, self.phone_url())
        except localhost_forward.ForwardError as exc:
            return fail(exc.status, str(exc), exc.setting)
        except (ValueError, OSError) as exc:
            return fail(409, str(exc))
        if as_json:
            handler._respond(200, json.dumps({'url': dest}).encode(), 'application/json',
                             {'Cache-Control': 'no-store'})
        else:
            handler._respond(303, b'', None, {'Location': dest, 'Cache-Control': 'no-store'})
        return True

    def mcp_enable(self):
        self.manager.change('mcp', True)
        return self.status()

    def mcp_disable(self):
        self.manager.change('mcp', False)
        return self.status()

    def mcp_owner_code(self):
        return self.manager.owner_code()

    def status(self):
        status = self.manager.status()
        status['customCodeSet'] = Path(self.context['pairing_code_path']()).exists()
        status['forwards'] = self.forwards.status()
        provider = self.mcp_provider()
        if isinstance(provider, dict) and provider.get('id'):
            status['mcp']['provider'] = {
                'id': provider['id'],
                'name': provider.get('name') or provider['id'],
            }
        return status

    @staticmethod
    def respond(handler, value):
        handler.send_body(json.dumps(value).encode(), 'application/json')
        return True

    @staticmethod
    def query_run(handler):
        values = parse_qs(urlsplit(handler.path).query).get('run') or ['']
        if not RUN_ID.fullmatch(values[0]):
            raise access.AccessError('Choose a run.')
        return values[0]

    @staticmethod
    def body_run(handler):
        data = handler.read_json_object(4096) or {}
        run_id = data.get('runId')
        if not isinstance(run_id, str) or not RUN_ID.fullmatch(run_id):
            raise access.AccessError('Choose a run.')
        return run_id

    # --------------------------------------------------------------- sharing
    def share_state(self, run_id):
        status = self.manager.status()
        entry = status.get('share') or {}
        found = self.shares.get(run_id)
        origin = entry.get('url', '').rstrip('/') if entry.get('running') and entry.get('url') else None
        return {
            'available': bool(origin),
            'enabled': bool(entry.get('enabled')),
            'error': entry.get('error'),
            'share': {**found, 'url': origin + found['path']} if found and origin else None,
        }

    def share(self, run_id):
        state = self.share_state(run_id)
        if not state['available']:
            raise access.AccessError('Turn on Share plans by link in Tailscale settings first.')
        run_dir = Path(self.context['runs_dir']()) / run_id
        if not run_dir.is_dir():
            raise access.AccessError('That run is gone.')
        meta = self.context['run_meta'](run_id) or {}
        title = meta.get('title') if isinstance(meta.get('title'), str) else run_id
        self.shares.share(run_id, run_dir, title)
        return self.share_state(run_id)


def activate(context):
    return Service(context)
