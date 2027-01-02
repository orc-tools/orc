"""Hive's side of the server: what its page cannot read from the run list, and the
page itself for a window of its own. Only this computer may ask."""
from datetime import datetime
import json
from pathlib import Path
import re
import threading
import time
from urllib.parse import parse_qs, urlencode, urlsplit

import connect_files
import orc_crypto
import peer_link

from .crews import Crews
from .usage import Usage, midnight

FEED, PAGE, PLOTS = '/api/orc-hive/feed', '/api/orc-hive/page', '/api/orc-hive/plots'
LINKED_FEED = re.compile(r'/api/orc-hive/feed/([0-9a-f]{16})')
PLOTS_DOMAIN = 'orc-hive:plots'
RUN_ID = re.compile(r'[A-Za-z0-9][A-Za-z0-9._-]{0,255}')
# Finding the merges of today means looking at every run there ever was.
MERGED_EVERY = 60


def _merge_plots(base, local, remote):
    out = dict(remote or {})
    base = base or {}
    for world, plots in (local or {}).items():
        if world not in out or plots != base.get(world):
            out[world] = {**(out.get(world) if isinstance(out.get(world), dict) else {}), **(plots if isinstance(plots, dict) else {})}
    return out


class Service:
    def __init__(self, context, now=time.time):
        self.context, self.now = context, now
        self.root = Path(context['root'])
        self.crews = Crews(context['run_factory'], context['run_waterfall'])
        self.folder = Path(context['config_dir']()) / 'orc-hive'
        self.plots_path = self.folder / 'plots.json'
        self._sync = threading.local()
        self.usage = Usage(
            self.folder, context['year_usage'], now,
            encryption_key=self._encryption_key,
            on_save=self._notify_sync,
        )
        self.merged = (None, [])
        pf = self._plugin_files()
        if pf is not None:
            pf.register('orc-hive', self)

    def _encryption_key(self):
        if hasattr(self._sync, "key"):
            return self._sync.key
        getter = self.context.get('encryption_key')
        return getter() if callable(getter) else None

    def _plugin_files(self):
        getter = self.context.get('plugin_files')
        return getter() if callable(getter) else None

    def _notify_sync(self):
        pf = self._plugin_files()
        if pf is not None:
            pf.notify_changed('orc-hive')

    def _read_plots(self, *, strict=False):
        key = self._encryption_key()
        try:
            data, was_enc = orc_crypto.read_maybe_encrypted_json(self.plots_path, PLOTS_DOMAIN, key)
            if not isinstance(data, dict):
                raise ValueError("Invalid Hive plots")
            if key is not None and not was_enc and data:
                self._write_plots(data)
            return data
        except FileNotFoundError:
            return {}
        except (OSError, ValueError):
            if strict:
                raise
            return {}

    def _write_plots(self, data):
        self.folder.mkdir(mode=0o700, parents=True, exist_ok=True)
        key = self._encryption_key()
        orc_crypto.write_maybe_encrypted_json(self.plots_path, data, PLOTS_DOMAIN, key)

    def sync(self, client, state, _base_dir):
        # Usage also writes from its sampling thread. Only pin this pass.
        self._sync.key = client.key
        try:
            return self._sync_docs(client, state)
        finally:
            del self._sync.key

    def _sync_docs(self, client, state):
        changed = False
        # Older clients share a single baseline. Never import their inflated counts.
        state.pop('usage', None)
        if connect_files.sync_json_doc(
            client, 'usage-by-computer.json',
            read_local=self.usage.snapshot,
            write_local=self.usage.apply_synced,
            merge_fn=self.usage.merge,
            # Always merge by owner. A stale local cache must never replace
            # another computer's history just because the cloud is unchanged.
            state={},
        ):
            changed = True
        plots_state = state.setdefault('plots', {})
        if connect_files.sync_json_doc(
            client, 'plots.json',
            read_local=lambda: self._read_plots(strict=True) or None,
            write_local=self._write_plots,
            merge_fn=_merge_plots,
            state=plots_state,
        ):
            changed = True
        return changed

    def deactivate(self):
        pf = self._plugin_files()
        if pf is not None:
            pf.unregister('orc-hive')
        return True

    def handle(self, handler, method, path):
        linked = LINKED_FEED.fullmatch(path)
        if not linked and path not in (FEED, PAGE, PLOTS):
            return False
        if path == PLOTS and method == 'POST':
            if not self.context['is_enabled']():
                handler.json_error(404, 'Hive is off.', False)
            elif not handler._secret_entry_local() or not self.context['origin_may_mutate'](handler.headers):
                handler.json_error(403, 'Hive opens only on the computer that runs Orc.', False)
            else:
                data = handler.read_json_object(64 * 1024)
                world = data.get('world') if isinstance(data, dict) else None
                plots = data.get('plots') if isinstance(data, dict) else None
                if not isinstance(world, str) or not 1 <= len(world) <= 80 or not isinstance(plots, dict):
                    handler.json_error(400, 'Expected world and plots.', False)
                else:
                    saved = self._read_plots()
                    saved[world] = plots
                    self._write_plots(saved)
                    self._notify_sync()
                    handler._respond(200, json.dumps({'ok': True}).encode(), 'application/json', {'Cache-Control': 'no-store'})
            return True
        if method != 'GET':
            handler.json_error(405, 'Only GET.', False)
        elif not self.context['is_enabled']():
            handler.json_error(404, 'Hive is off.', False)
        elif not handler._secret_entry_local():
            handler.json_error(403, 'Hive opens only on the computer that runs Orc.', False)
        elif path == PLOTS:
            handler._respond(200, json.dumps({'plots': self._read_plots()}).encode(), 'application/json', {'Cache-Control': 'no-store'})
        elif path == PAGE:
            handler._respond(200, handler._with_host_state((self.root / 'page.html').read_bytes()), 'text/html', {
                'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "frame-ancestors 'none'"})
        else:
            query = parse_qs(urlsplit(handler.path).query)
            params = {name: query.get(name, [''])[0] for name in ('runs', 'working')}
            if linked:
                # Only request the other Hive's own feed. Its run IDs need not exist here.
                try:
                    peer = handler._linked_window(linked[1]).link
                    status, body = peer.orc_request('GET', FEED + '?' + urlencode(params), timeout=3)
                except (peer_link.LinkError, OSError):
                    return self._unavailable(handler)
                if status != 200 or not isinstance(body, dict) or 'crews' not in body:
                    return self._unavailable(handler)
            else:
                body = self.feed(self._runs(params['runs']), self._runs(params['working']))
            handler._respond(200, json.dumps(body).encode(), 'application/json', {'Cache-Control': 'no-store'})
        return True

    def _unavailable(self, handler):
        handler.json_error(503, 'This computer’s Hive feed is unavailable.', False)
        return True

    def _runs(self, text):
        return [run for run in dict.fromkeys(text.split(',')) if RUN_ID.fullmatch(run) and self.context['run_meta'](run)]

    def feed(self, runs, working):
        """What Hive shows besides the run list itself, for the ``runs`` it lists."""
        crews, unknown = self.crews.read(runs, set(working))
        settled, used = self.context['settled_runs'](), self.usage.runs
        return {
            'settled': [run for run in runs if run in settled],
            'crews': crews,
            'unknown': unknown,
            'used': {run: {key: used[run][key] for key in ('tokens', 'cost')} for run in runs if run in used},
            'usage': self.usage.view(),
            'localUsage': self.usage.view(local=True),
            'merged': self.merged_today(),
        }

    def merged_today(self):
        """Every run that merged today, oldest first."""
        now = self.now()
        read, rows = self.merged
        if read is None or not 0 <= now - read < MERGED_EVERY or midnight(now) > read:
            rows = []
            for run in self.context['run_metas']():
                meta = run['meta']
                try:
                    at = datetime.fromisoformat(meta['mergedAt']).timestamp()
                except (KeyError, TypeError, ValueError):
                    continue
                if at >= midnight(now):
                    rows.append({'id': run['id'], 'name': meta.get('title') or run['id'], 'at': at})
            rows.sort(key=lambda row: row['at'])
            self.merged = (now, rows)
        return rows

    def watch_tick(self):
        # The lines on the board are about the whole day, so they do not wait for someone to look.
        if not self.context['is_demo']():
            self.usage.tick()


def activate(context):
    return Service(context)
