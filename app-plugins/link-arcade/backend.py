"""One library per computer, with encrypted storage and private Cloudflare sync."""
import contextlib
import json
import os
import tempfile
from urllib.parse import quote

import orc_crypto

from . import links, media
from .chat import Chat, options
from .sync import Sync
from .library import ArcadeError, Library, find

PREFIX = '/api/link-arcade/'


def public_item(item):
    row = {k: v for k, v in item.items() if k != 'files'}
    if item.get('files'):
        row['mediaRev'] = {kind: info['sha'][:16] for kind, info in item['files'].items()}
    if item['kind'] == 'link' and not item.get('cover') and links.youtube_id(links.address(item['url'])):
        row['needsVideoPreview'] = True
    return row


def public_state(state):
    return {**{k: v for k, v in state.items() if k != '_sync'},
            'items': [public_item(item) for item in state['items']]}


FOLDER_PICTURES = 12


def folder(state):
    """What Link Arcade's folder on the Vaults page shows of the library."""
    items = state['items']
    pictured = [item for item in items if item.get('cover') or item['kind'] == 'image']
    note = next((item for item in items if not item.get('cover') and item['kind'] in ('note', 'markdown', 'link')
                 and (item.get('note') or item.get('excerpt'))), None)
    return {'count': len(items), 'savedAt': max((item['added'] for item in items), default=0),
            'items': [public_item(item) for item in pictured[:FOLDER_PICTURES]], 'note': note and public_item(note)}


class Service:
    def __init__(self, context):
        self.context = context
        self.library = Library(context)
        self.chat = Chat(self.library)
        self.sync = Sync(self.library)
        with contextlib.suppress(ArcadeError, OSError):
            self.library.migrate_if_needed()

    def deactivate(self):
        return self.sync.deactivate()

    def handle(self, handler, method, path):
        if not path.startswith(PREFIX):
            return False
        try:
            if not self.context['is_enabled']():
                raise ArcadeError(404, 'Link Arcade is turned off.')
            if not handler._secret_entry_local():
                raise ArcadeError(403, 'Open Link Arcade in Orc on this computer.')
            key = self.library.encryption_key()
            if key is not None:
                with contextlib.suppress(ArcadeError, OSError):
                    self.library.migrate_if_needed(key)
            route = path[len(PREFIX):]
            if method == 'GET' and '/' in route:
                self.media(handler, *route.split('/', 1), key)
                return True
            if method == 'GET' and route == 'folder':
                state, _ = self.library.snapshot(key)
                handler._respond(200, json.dumps(folder(state)).encode(), 'application/json', {'Cache-Control': 'no-store'})
                return True
            if method == 'GET' and route == 'state':
                state, _ = self.library.snapshot(key)
                result = {}
            elif method == 'POST':
                data = handler.read_json_object(1024 * 1024)
                if data is None:
                    raise ArcadeError(400, 'Could not read this change. Try a smaller selection.')
                if route.startswith('sync-'):
                    result = self.sync.action(route[5:], data)
                    state = self.library.read()
                elif route == 'chat':
                    state, result = self.chat.send(data)
                elif route == 'preview':
                    state, result = self.library.preview(data.get('item'))
                else:
                    state, result = self.library.update(route, data)
            else:
                raise ArcadeError(404, 'Link Arcade has nothing here.')
            # A capture or a successful lookup makes exactly one commit. If any
            # other writer got there first, send the whole library instead.
            base = handler.headers.get('X-Link-Arcade-Rev')
            rev = state['rev']
            delta = None
            if route == 'capture':
                added = result.pop('added')
                if base == str(rev - 1):
                    delta = {'rev': rev, 'added': [public_item(item) for item in state['items'][:added]]}
                    if data.get('board'):
                        delta['board'] = find(state['boards'], data['board'])
            elif route == 'preview' and result.get('looked'):
                if base == str(rev - 1):
                    delta = {'rev': rev, 'item': public_item(find(state['items'], data['item']))}
            elif route in ('state', 'preview') and base == str(rev):
                delta = {'rev': rev}
            body = {'pending': self.chat.pending.copy(), 'chat': options(), 'sync': self.sync.status(state),
                    'lookups': bool(self.context.get('allow_network')), **result}
            if delta:
                body['delta'] = delta
            else:
                body['state'] = public_state(state)
            handler._respond(200, json.dumps(body).encode(), 'application/json', {'Cache-Control': 'no-store'})
        except ArcadeError as error:
            handler.json_error(error.status, str(error), False)
        except OSError:
            handler.json_error(500, 'Could not access the library. Check your disk space and permissions.', False)
        return True

    def _serve_decrypted(self, handler, path, content_type, key, *, download_name=None):
        if not orc_crypto.is_encrypted_file(path):
            if download_name is not None:
                return handler.send_file(str(path), {
                    'Content-Disposition': "attachment; filename*=UTF-8''" + quote(download_name, safe=''),
                    'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; sandbox",
                }, as_is=True)
            return handler.serve_stream_file(str(path), content_type, False)
        fd, tmp = tempfile.mkstemp(prefix='.la-dec-')
        os.close(fd)
        try:
            os.chmod(tmp, 0o600)
            orc_crypto.decrypt_file(path, tmp, key, media.DOMAIN)
            if download_name is not None:
                return handler.send_file(tmp, {
                    'Content-Disposition': "attachment; filename*=UTF-8''" + quote(download_name, safe=''),
                    'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; sandbox",
                }, as_is=True)
            return handler.serve_stream_file(tmp, content_type, False)
        except (orc_crypto.KeyMissingError, orc_crypto.KeyMismatchError) as exc:
            raise ArcadeError(403, str(exc)) from None
        except orc_crypto.CryptoError:
            raise ArcadeError(500, 'Could not decrypt this library file.') from None
        finally:
            with contextlib.suppress(OSError):
                os.unlink(tmp)

    def media(self, handler, kind, item_id, key):
        _, items = self.library.snapshot(key)
        if item_id not in items:
            raise ArcadeError(404, 'This is no longer here. Refresh Link Arcade.')
        item = items[item_id]
        path = media.path(self.library.files, item, kind if kind in media.PICTURES else 'bin')
        if path.is_symlink() or not path.is_file():
            raise ArcadeError(404, 'This file is no longer available.')
        if kind in media.PICTURES and item.get(kind):
            return self._serve_decrypted(handler, path, item[kind], key)
        if kind == 'media' and item['kind'] in ('image', 'audio', 'video'):
            return self._serve_decrypted(handler, path, item['mime'], key)
        if kind == 'download' and item.get('name'):
            return self._serve_decrypted(handler, path, item.get('mime', 'application/octet-stream'), key,
                                         download_name=item['name'])
        raise ArcadeError(404, 'This file has no preview.')


def activate(context):
    return Service(context)
