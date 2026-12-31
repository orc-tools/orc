"""One library on this computer. Boards keep ordered references, never copies of a save."""
import base64
from contextlib import contextmanager
import fcntl
import io
from pathlib import Path
import secrets
import threading
import time

import app_plugins
import orc_crypto
import staged_images
from stat_cache import optional_file_key

from . import links, media

LIBRARY_DOMAIN = 'link-arcade:library'


class ArcadeError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def words(value, label, limit, *, optional=False):
    if not isinstance(value, str) or not optional and not value.strip():
        raise ArcadeError(400, 'Enter %s.' % label)
    if len(value) > limit:
        raise ArcadeError(413, 'Use at most %s characters for %s.' % (f'{limit:,}', label))
    return value.strip()


def find(rows, key):
    for row in rows:
        if row['id'] == key:
            return row
    raise ArcadeError(404, 'This is no longer here. Refresh Link Arcade.')


def subject(state, key):
    return find(state['boards'], key) if key else state


def changed(board):
    # Neither a proposal nor its Undo can overwrite newer work.
    board.pop('proposal', None)
    board.pop('undo', None)


def new_board(state, name):
    board = {'id': secrets.token_hex(8), 'name': words(name, 'a board name', 80), 'frames': [], 'history': []}
    state['boards'].insert(0, board)
    return board


def append(board, ids):
    present = {frame['id'] for frame in board['frames']}
    fresh = [key for key in dict.fromkeys(ids) if key not in present]
    if fresh:
        changed(board)
        board['frames'].extend({'id': key, 'caption': ''} for key in fresh)
    return len(fresh)


def selection(data, state):
    ids = data.get('items', [])
    if not isinstance(ids, list) or not all(isinstance(key, str) for key in ids):
        raise ArcadeError(400, 'Choose saves from the library.')
    if set(ids).difference(item['id'] for item in state['items']):
        raise ArcadeError(409, 'One of those saves is no longer in the library.')
    return list(dict.fromkeys(ids))


def add(state, kind, title, **fields):
    item = {'id': secrets.token_hex(8), 'kind': kind, 'title': title, 'added': time.time(), 'note': '', **fields}
    state['items'].insert(0, item)
    return item


def paste(state, data):
    text = words(data.get('text'), 'a link or note', 64000)
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    if not all(links.address(line) for line in lines):
        title = lines[0].lstrip('# ').strip()[:100] or 'Note'
        return [add(state, 'note', title, note=text)['id']], []
    known = {links.key(item['url']): item for item in state['items'] if item['kind'] == 'link'}
    saved, previews = [], []
    for url in lines:
        key = links.key(url)
        if key not in known:
            known[key] = add(state, 'link', links.title(links.address(url)), url=url)
            previews.append(known[key]['id'])
        saved.append(known[key]['id'])
    return list(dict.fromkeys(saved)), previews


class Library:
    def __init__(self, context):
        self.context = context
        self.folder = Path(context['config_dir']()) / 'link-arcade'
        self.file = self.folder / 'library.json'
        self.files = self.folder / 'files'
        self.on_write = None
        self._migrated = None
        self._snapshot = None
        self._snapshot_lock = threading.Lock()

    def encryption_key(self):
        getter = self.context.get('encryption_key')
        if callable(getter):
            return getter()
        return getter if isinstance(getter, (bytes, bytearray)) else None

    def _check_paths(self):
        if self.folder.is_symlink() or self.file.is_symlink() or self.files.is_symlink():
            raise ArcadeError(500, 'Check the library folder. Symbolic links are not supported.')

    def _read(self, key):
        try:
            return orc_crypto.read_maybe_encrypted_json(self.file, LIBRARY_DOMAIN, key)
        except FileNotFoundError:
            return {'rev': 0, 'boards': [], 'items': [], 'history': []}, False
        except (orc_crypto.KeyMissingError, orc_crypto.KeyMismatchError) as exc:
            raise ArcadeError(403, str(exc)) from None
        except (ValueError, orc_crypto.CryptoError):
            raise ArcadeError(500, 'Could not read the library. Check library.json before saving again.') from None

    def read(self):
        self._check_paths()
        return self._read(self.encryption_key())[0]

    def snapshot(self, key):
        """Share one read-only snapshot across concurrent picture requests, never with writers."""
        with self._snapshot_lock:
            self._check_paths()
            stamp = optional_file_key(self.file), orc_crypto.key_id(key) if key is not None else None
            if not self._snapshot or stamp != self._snapshot[0] or stamp[0] is None:
                self._snapshot = None
                state, _ = self._read(key)
                self._snapshot = stamp, state, {item['id']: item for item in state['items']}
            return self._snapshot[1:]

    def save_json(self, state, *, append_only=False):
        key = self.encryption_key()
        if key is not None:
            # A text paste adds no files. Carry the completed check through
            # this locked write only if the key and media directory still match.
            checked = append_only and self._migrated and self._migration_stamp(key) == self._migrated
            orc_crypto.write_maybe_encrypted_json(self.file, state, LIBRARY_DOMAIN, key)
            if checked:
                self._migrated = optional_file_key(self.file), *self._migrated[1:]
        else:
            app_plugins.atomic_json(self.file, state)

    def _migration_stamp(self, key):
        return optional_file_key(self.file), optional_file_key(self.files), orc_crypto.key_id(key)

    def migrate_if_needed(self, key=None):
        """Convert an existing plaintext library and its local media files to encrypted storage without losing data."""
        if key is None:
            key = self.encryption_key()
        if key is None or not self.file.exists():
            return False
        # Media is immutable. Recheck when the library, files directory or key
        # changes, not once per picture on the wall.
        stamp = self._migration_stamp(key)
        if stamp == self._migrated:
            return False
        with self._lock():
            if stamp == self._migrated or not self.file.exists():
                return False
            self._check_paths()
            state, encrypted = self._read(key)
            refs = media.references(self.files, state)
            plain_files = [p for p in refs if p.is_file() and not orc_crypto.is_encrypted_file(p)]
            if encrypted and not plain_files:
                self._migrated = stamp
                return False
            for p in plain_files:
                media.encrypt_in_place(p, key)
            if '_sync' in state:
                state['_sync']['dirty'] = True
            self.save_json(state)
            has_sync = '_sync' in state
        if has_sync and self.on_write:
            self.on_write(0.5)
        return True

    @contextmanager
    def _lock(self):
        if self.folder.is_symlink() or self.files.is_symlink() or (self.folder / '.lock').is_symlink():
            raise ArcadeError(500, 'Check the library folder before saving.')
        self.files.mkdir(mode=0o700, parents=True, exist_ok=True)
        with (self.folder / '.lock').open('a') as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            yield

    @contextmanager
    def locked(self):
        with self._lock():
            yield self.read()

    def commit(self, state, before):
        obsolete = before - media.references(self.files, state) if before is not None else ()
        state['rev'] += 1
        self.save_json(state, append_only=before is None)
        for path in obsolete:
            path.unlink(missing_ok=True)

    @contextmanager
    def write(self, *, append_only=False):
        with self.locked() as state:
            before = None if append_only else media.references(self.files, state)
            yield state
            if '_sync' in state:
                state['_sync']['dirty'] = True
            self.commit(state, before)
        if '_sync' in state and self.on_write:
            self.on_write()

    def attachment(self, state, data):
        paths, error = self.context['staged_attachments']([data.get('reference')], 1)
        if error:
            raise ArcadeError(400, error)
        source = Path(paths[0])
        name = words(data.get('name'), 'a file name', 512).replace('\\', '/').split('/')[-1]
        mime = staged_images.media_type_for(source.name) or staged_images.FILE_TYPE
        kind = mime.split('/')[0] if mime != staged_images.FILE_TYPE else 'file'
        extra = {}
        if source.suffix.lower() in ('.md', '.mdx', '.markdown', '.txt'):
            kind = 'markdown' if source.suffix.lower() != '.txt' else 'file'
            with source.open('rb') as handle:
                text = handle.read(32768)
            extra = {'excerpt': text.decode('utf-8-sig', errors='replace'), 'truncated': len(text) < source.stat().st_size}
        item = add(state, kind, name, name=name, size=source.stat().st_size, mime=mime, **extra)
        if kind in ('image', 'video') and data.get('cover'):
            self.thumbnail(item, data['cover'])
        # Orc's attachment tray owns its staged copy, which is disposable. Only
        # a server-issued id ever names a file here, never the supplied name.
        with source.open('rb') as stream:
            media.store(self.files, item, 'bin', stream, key=self.encryption_key())
        return item['id']

    def thumbnail(self, item, encoded):
        try:
            picture = base64.b64decode(encoded, validate=True)
        except (ValueError, TypeError):
            raise ArcadeError(400, 'Could not read the thumbnail.') from None
        if staged_images.image_type(picture) != 'image/jpeg':
            raise ArcadeError(400, 'The thumbnail must be a JPEG.')
        self.keep_picture(item, 'cover', picture)
        # The picture chosen stands alone, without the rest of the post's own.
        if item.pop('second', None):
            item['files'].pop('second', None)

    def keep_picture(self, item, kind, picture):
        media.store(self.files, item, kind, io.BytesIO(picture), key=self.encryption_key())
        item[kind] = staged_images.image_type(picture)

    def preview(self, key):
        item = find(self.read()['items'], key)
        if item['kind'] != 'link' or not self.context.get('allow_network'):
            raise ArcadeError(403, 'Web previews are unavailable here.')
        found = links.preview(item['url'])
        fresh = {field: value for field, value in found.items()
                 if value != item.get(field) and not (field == 'title' and item.get('renamed'))}
        if not fresh:
            return self.read(), {}
        with self.write() as state:
            live = find(state['items'], key)
            if fresh.get('title') and not live.get('renamed'):
                live['title'] = fresh['title']
            for field in ('excerpt', 'post'):
                if field in fresh:
                    live[field] = fresh[field]
            # A pasted still replaces the post's own pictures, however late they arrive.
            own = ('cover', 'second') if live.get('cover') else ()
            for kind in media.PICTURES:
                if fresh.get(kind) and kind not in own:
                    self.keep_picture(live, kind, fresh[kind])
        return state, {'looked': True}

    def update(self, action, data):
        result = {}
        with self.write(append_only=action == 'capture') as state:
            if 'baseRev' in data and data['baseRev'] != state['rev']:
                raise ArcadeError(409, 'The library changed while you were editing. Copy your changes and reopen the save or board.')
            scope = subject(state, data.get('board'))
            board = scope if scope is not state else None
            if action == 'capture':
                before = len(state['items'])
                if 'reference' in data:
                    ids, previews = [self.attachment(state, data)], []
                else:
                    ids, previews = paste(state, data)
                added = len(state['items']) - before
                count = append(board, ids) if board else added
                result = {'saved': ids, 'count': count, 'added': added,
                          'previews': previews if self.context.get('allow_network') else []}
            elif action == 'story':
                ids = selection(data, state)
                if not board:
                    board = new_board(state, data.get('name'))
                elif 'name' in data:
                    board['name'] = words(data['name'], 'a board name', 80)
                result = {'open': board['id'], 'count': append(board, ids)}
            elif action == 'delete-story' and board:
                if '_sync' in state:
                    state['_sync'].setdefault('history', {})[board['id']] = board['history']
                    row_copy = {k: board[k] for k in ('id', 'name', 'frames', 'history', 'proposal', 'undo') if k in board}
                    state['_sync']['trash']['boards/' + board['id']] = {'row': row_copy, 'at': 0}
                state['boards'].remove(board)
                result = {'open': ''}
            elif action == 'move' and board:
                frames = board['frames']
                source = find(frames, data.get('item'))
                index = frames.index(find(frames, data.get('target')))
                frames.remove(source)
                frames.insert(index, source)
                changed(board)
            elif action == 'edit':
                item = find(state['items'], data.get('item'))
                title = words(data.get('title', item['title']), 'a title', 512)
                if item['title'] != title:
                    item.update(title=title, renamed=True)
                item['note'] = words(data.get('note'), 'a note', 64000, optional=True)
                if board:
                    frame = find(board['frames'], item['id'])
                    caption = words(data.get('caption'), 'a caption', 2000, optional=True)
                    if frame['caption'] != caption:
                        frame['caption'] = caption
                        changed(board)
                if item['kind'] == 'link' and data.get('cover'):
                    self.thumbnail(item, data['cover'])
            elif action == 'remove':
                item = find(state['items'], data.get('item'))
                if board:
                    board['frames'].remove(find(board['frames'], item['id']))
                    changed(board)
                else:
                    state['items'].remove(item)
                    discard = item['id']
                    changed(state)
                    if '_sync' in state:
                        frames = [{'board': b['id'], 'index': n, 'caption': f['caption']}
                                  for b in state['boards'] for n, f in enumerate(b['frames']) if f['id'] == discard]
                        state['_sync']['trash']['items/' + discard] = {'row': item, 'frames': frames, 'at': 0}
                    for story in state['boards']:
                        if any(row['id'] == discard for row in story['frames'] + story.get('undo', [])
                               + story.get('proposal', {}).get('frames', [])):
                            story['frames'] = [row for row in story['frames'] if row['id'] != discard]
                            changed(story)
            elif action == 'apply':
                proposal = scope.get('proposal')
                if not proposal or data.get('proposal') != proposal['id']:
                    raise ArcadeError(409, 'The board changed. Ask for a fresh sequence.')
                scope.pop('proposal')
                if board:
                    board['undo'] = board['frames']
                else:
                    board = new_board(state, proposal['name'])
                    board['history'] = state['history'][-1:]
                board['frames'] = proposal['frames']
                result = {'open': board['id']}
            elif action == 'undo' and board and 'undo' in board:
                board['frames'] = board.pop('undo')
            else:
                raise ArcadeError(400, 'That change is no longer available.')
        return state, result
