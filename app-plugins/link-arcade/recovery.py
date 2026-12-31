"""Local recovery records and non-destructive imports for a synced library."""
from copy import deepcopy
import os
from pathlib import Path
import tempfile
import time

import app_plugins
import orc_crypto

from . import index, media
from .library import ArcadeError, LIBRARY_DOMAIN, changed


def backup(library, state):
    # Library media are immutable. Separate directory entries survive a later
    # replacement or deletion without duplicating a 200 MB clip.
    root = library.folder / 'backups'
    if root.is_symlink():
        raise OSError('Unsafe backup directory')
    root.mkdir(mode=0o700, exist_ok=True)
    folder = Path(tempfile.mkdtemp(prefix='before-sync-', dir=root))
    (folder / 'files').mkdir(mode=0o700)
    for source in media.references(library.files, state):
        if source.exists():
            os.link(source, folder / 'files' / source.name)
    key = library.encryption_key()
    if key is not None:
        orc_crypto.write_maybe_encrypted_json(folder / 'library.json', state, LIBRARY_DOMAIN, key)
    else:
        app_plugins.atomic_json(folder / 'library.json', state)


def install(state, target, local):
    config = state['_sync']
    boards = {row['id']: row for row in state['boards']}
    history = config.setdefault('history', {})
    for key, board in boards.items():
        if not target['boards'].get(key) and board.get('history'):
            history[key] = board['history']
    state['items'] = sorted((row for row in target['items'].values() if row),
                            key=lambda row: row['added'], reverse=True)
    # Apply synced root chat and proposal.
    chat = target.get('chat')
    if isinstance(chat, dict):
        state['history'] = deepcopy(chat.get('history') or [])
        if chat.get('proposal'):
            state['proposal'] = deepcopy(chat['proposal'])
        else:
            state.pop('proposal', None)
    state['boards'] = []
    for key, row in target['boards'].items():
        if not row:
            continue
        board = {'id': row['id'], 'name': row['name'], 'frames': deepcopy(row['frames']),
                 'history': deepcopy(row.get('history') or history.pop(key, []))}
        if row.get('proposal') is not None:
            board['proposal'] = deepcopy(row['proposal'])
        if row.get('undo') is not None:
            board['undo'] = deepcopy(row['undo'])
        state['boards'].append(board)
    base_snapshot = {'items': target['items'], 'boards': target['boards'], 'chat': target.get('chat', {'history': []})}
    config.update(base=base_snapshot, trash=target['trash'],
                  history={k: v for k, v in history.items() if 'boards/' + k in target['trash']},
                  dirty=False, last=time.time())


def restore(library, section, key):
    if section not in ('items', 'boards') or not index.identifier(key):
        raise ArcadeError(400, 'Choose a deleted save or board.')
    enc_key = library.encryption_key()
    with library.write() as state:
        config = state.get('_sync', {})
        name = section + '/' + key
        entry = config.get('trash', {}).get(name)
        if not entry or (entry['at'] and entry['at'] + index.RETENTION <= time.time()):
            raise ArcadeError(409, 'That deletion is no longer available to restore.')
        if any(row['id'] == key for row in state[section]):
            raise ArcadeError(409, 'A newer version already exists.')
        row = deepcopy(entry['row'])
        boards = {b['id']: b for b in state['boards']}
        if section == 'boards':
            missing = {frame['id'] for frame in row['frames']} - {i['id'] for i in state['items']}
            if missing:
                raise ArcadeError(409, 'Restore the deleted saves on this board first.')
            row['history'] = row.get('history') or config.get('history', {}).pop(key, [])
        else:
            for kind, info in row.get('files', {}).items():
                if media.descriptor(media.path(library.files, row, kind), key=enc_key) != info:
                    raise ArcadeError(409, 'Check the original file before restoring.')
            for frame in entry['frames']:
                board = boards.get(frame['board'])
                if board and not any(f['id'] == key for f in board['frames']):
                    board['frames'].insert(frame['index'], {'id': key, 'caption': frame['caption']})
                    changed(board)
        state[section].insert(0, row)
        del config['trash'][name]
        changed(state)
