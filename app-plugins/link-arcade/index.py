"""The only data allowed to cross computers. Validate before trusting any remote path or MIME."""
import json
import math
import re
import secrets

import orc_crypto
import staged_images

from . import links, media
from .library import ArcadeError
from .reconcile import empty

R2_INDEX_DOMAIN = 'link-arcade:r2-index'
LIMIT = 32 * 1024 * 1024
RETENTION = 30 * 86400
ITEM_FIELDS = {'id', 'kind', 'title', 'note', 'added', 'renamed', 'excerpt', 'truncated',
               'url', 'files', 'name', 'size', 'mime', 'post', *media.PICTURES}
BOARD_FIELDS = {'id', 'name', 'frames', 'history', 'proposal', 'undo'}
IMAGE = staged_images.TYPES
LIMITS = {'video': staged_images.MAX_VIDEO_BYTES, 'audio': staged_images.MAX_AUDIO_BYTES,
          'image': staged_images.MAX_BYTES, 'file': staged_images.MAX_FILE_BYTES,
          'markdown': staged_images.MAX_FILE_BYTES}


def require(condition):
    if not condition:
        raise ValueError('Invalid library data')


def unique(pairs):
    result = dict(pairs)
    require(len(result) == len(pairs))
    return result


def identifier(value, size=16):
    return isinstance(value, str) and len(value) == size and re.fullmatch('[0-9a-f]+', value)


def proposal_id(value):
    return isinstance(value, str) and bool(re.fullmatch('[A-Za-z0-9_-]{1,64}', value))


def text(value, limit, optional=False):
    require(isinstance(value, str) and (optional or value.strip()) and len(value) <= limit)
    value.encode('utf-8')


def check_frame(frame):
    require(type(frame) is dict and set(frame) == {'id', 'caption'} and identifier(frame['id']))
    text(frame['caption'], 2000, True)


def check_history(rows):
    require(type(rows) is list and len(rows) <= 80)
    for row in rows:
        require(type(row) is dict and set(row) <= {'asked', 'reply'} and bool(row))
        if 'asked' in row:
            text(row['asked'], 4000, True)
        if 'reply' in row:
            text(row['reply'], 8000, True)


def check_proposal(proposal):
    require(type(proposal) is dict and set(proposal) <= {'id', 'name', 'frames'}
            and 'id' in proposal and 'frames' in proposal)
    require(proposal_id(proposal['id']))
    if 'name' in proposal:
        text(proposal['name'], 80, True)
    require(type(proposal['frames']) is list)
    for frame in proposal['frames']:
        check_frame(frame)
    require(len({f['id'] for f in proposal['frames']}) == len(proposal['frames']))


def check_undo(frames):
    require(type(frames) is list)
    for frame in frames:
        check_frame(frame)
    require(len({f['id'] for f in frames}) == len(frames))


def check_chat(chat):
    require(type(chat) is dict and set(chat) <= {'history', 'proposal'})
    if 'history' in chat:
        check_history(chat['history'])
    if 'proposal' in chat and chat['proposal'] is not None:
        check_proposal(chat['proposal'])


def check_post(post):
    require(type(post) is dict and set(post) <= {'name', 'site', 'photos', 'seconds'})
    for field, limit in (('name', 150), ('site', 253)):
        if field in post:
            text(post[field], limit)
    for field in ('photos', 'seconds'):
        if field in post:
            require(type(post[field]) is int and 0 < post[field] < 2**31)


def check_row(section, key, row):
    require(type(row) is dict and row['id'] == key)
    if section == 'boards':
        require(row.keys() <= BOARD_FIELDS and {'id', 'name', 'frames'} <= row.keys() and type(row['frames']) is list)
        text(row['name'], 80)
        for frame in row['frames']:
            check_frame(frame)
        require(len({f['id'] for f in row['frames']}) == len(row['frames']))
        if 'history' in row:
            check_history(row['history'])
        if 'proposal' in row and row['proposal'] is not None:
            check_proposal(row['proposal'])
        if 'undo' in row and row['undo'] is not None:
            check_undo(row['undo'])
        return
    require(row.keys() <= ITEM_FIELDS and type(row['added']) in (float, int)
            and math.isfinite(row['added']) and 0 <= row['added'] < 2**40)
    kind = row['kind']
    text(row['title'], 512)
    text(row['note'], 64000, True)
    require(type(row.get('renamed', False)) is bool)
    if 'excerpt' in row:
        text(row['excerpt'], 32768, True)
        require(kind in ('link', 'markdown', 'file'))
    if 'truncated' in row:
        require(type(row['truncated']) is bool and kind in ('markdown', 'file'))
    require(('url' in row) == (kind == 'link'))
    if kind == 'link':
        text(row['url'], 64000)
        require(links.address(row['url']))
    files = row.get('files', {})
    require(type(files) is dict and files.keys() <= media.FIELDS.keys())
    for picture in media.PICTURES:
        require((picture in row) == (picture in files))
        if picture in files:
            require(kind in (('link', 'image', 'video') if picture == 'cover' else ('link',)) and row[picture] in IMAGE)
    if 'post' in row:
        require(kind == 'link')
        check_post(row['post'])
    if kind in LIMITS:
        text(row['name'], 512)
        require(not re.search(r'[/\\\x00-\x1f]', row['name']) and row['name'] not in ('.', '..'))
        types = {'image': IMAGE, 'video': staged_images.VIDEO_TYPES, 'audio': staged_images.AUDIO_TYPES}
        require(row['mime'] in types.get(kind, (staged_images.FILE_TYPE,)))
        require('bin' in files and type(row['size']) is int and row['size'] == files['bin']['size'])
    else:
        require(kind in ('link', 'note') and not row.keys() & {'name', 'size', 'mime'} and 'bin' not in files)
    for ext, info in files.items():
        limit = 2 * 1024 * 1024 if ext in media.PICTURES else LIMITS[kind]
        require(set(info) == {'sha', 'size'} and identifier(info['sha'], 64)
                and type(info['size']) is int and 0 <= info['size'] <= limit)


def attachments(rows, trash):
    for item in [*rows['items'].values(), *(e['row'] for k, e in trash.items() if k.startswith('items/'))]:
        if item:
            for kind, info in item.get('files', {}).items():
                yield item, kind, info, item[kind if kind in media.PICTURES else 'mime']


def is_encrypted_object(entry):
    return (
        type(entry) is dict
        and set(entry) == {'gen', 'sha', 'size'}
        and identifier(entry['gen'], 32)
        and identifier(entry['sha'], 64)
        and type(entry['size']) is int
        and 0 < entry['size'] <= staged_images.MAX_VIDEO_BYTES + 1024 * 1024
    )


def object_key(entry, plain_sha):
    if isinstance(entry, dict):
        return f"media/{entry['gen']}/{entry['sha']}"
    return f'media/{entry}/{plain_sha}'


def check(index):
    allowed_top = {'version', 'library', 'items', 'boards', 'trash', 'objects', 'receipts', 'retired', 'chat'}
    required_top = allowed_top - {'chat'}
    require(type(index) is dict and required_top <= set(index) <= allowed_top)
    require(type(index['version']) is int and index['version'] in (1, 2) and identifier(index['library'], 32))
    for section in ('items', 'boards', 'trash', 'objects', 'receipts', 'retired'):
        require(type(index[section]) is dict)
    if 'chat' in index:
        check_chat(index['chat'])
        prop = index['chat'].get('proposal')
        if prop:
            require(all(index['items'].get(f['id']) for f in prop['frames']))
    for section in ('items', 'boards'):
        for key, row in index[section].items():
            require(identifier(key))
            if row is not None:
                check_row(section, key, row)
                if section == 'boards':
                    require(all(index['items'].get(f['id']) for f in row['frames']))
                    if row.get('proposal'):
                        require(all(index['items'].get(f['id']) for f in row['proposal']['frames']))
                    if row.get('undo'):
                        require(all(index['items'].get(f['id']) for f in row['undo']))
    for name, entry in index['trash'].items():
        section, key = name.split('/')
        require(section in ('items', 'boards') and index[section][key] is None)
        check_row(section, key, entry['row'])
        require(type(entry['at']) is int and 0 < entry['at'] < 2**40)
        if section == 'items':
            require(set(entry) == {'row', 'at', 'frames'} and type(entry['frames']) is list)
            for f in entry['frames']:
                require(set(f) == {'board', 'index', 'caption'} and identifier(f['board'])
                        and type(f['index']) is int and 0 <= f['index'] < 2**31)
                text(f['caption'], 2000, True)
        else:
            require(set(entry) == {'row', 'at'})
    require(all(identifier(device, 32) and identifier(op, 32) for device, op in index['receipts'].items()))
    sizes = {}
    for _, _, info, _ in attachments(index, index['trash']):
        require(sizes.setdefault(info['sha'], info['size']) == info['size'])
    require(sizes.keys() == index['objects'].keys())
    live_keys = set()
    for plain_sha, entry in index['objects'].items():
        require(identifier(entry, 32) or is_encrypted_object(entry))
        live_keys.add(object_key(entry, plain_sha))
    for name, stamp in index['retired'].items():
        require(re.fullmatch('media/[0-9a-f]{32}/[0-9a-f]{64}', name) and type(stamp) is int and stamp > 0)
        require(name not in live_keys)


def decode_envelope(raw, library_id, *, key=None):
    """Decode a remote index (encrypted envelope or legacy plaintext).
    Returns (index_dict, was_encrypted).
    """
    try:
        require(raw and len(raw) <= LIMIT)
        parsed = json.loads(raw.decode('utf-8'), object_pairs_hook=unique)
    except (ValueError, KeyError, AttributeError, TypeError, RecursionError, OverflowError):
        raise ArcadeError(409, 'Cloudflare returned an incomplete or unsupported library. Check the bucket.') from None
    was_encrypted = False
    if orc_crypto.is_envelope(parsed):
        try:
            value = orc_crypto.decrypt_json(parsed, key, R2_INDEX_DOMAIN)
        except (orc_crypto.KeyMissingError, orc_crypto.KeyMismatchError) as exc:
            raise ArcadeError(403, str(exc)) from None
        except orc_crypto.CryptoError:
            raise ArcadeError(409, 'Could not decrypt the Cloudflare library. Check your encryption key.') from None
        was_encrypted = True
    else:
        value = parsed
    try:
        check(value)
    except (ValueError, KeyError, AttributeError, TypeError, RecursionError, OverflowError):
        raise ArcadeError(409, 'Cloudflare returned an incomplete or unsupported library. Check the bucket.') from None
    if value['library'] != library_id:
        raise ArcadeError(409, 'That bucket belongs to a different library. Check the joining details.')
    return value, was_encrypted


def decode(raw, library_id, *, key=None):
    value, _ = decode_envelope(raw, library_id, key=key)
    return value


def encode(index):
    try:
        check(index)
        result = json.dumps(index, ensure_ascii=False, allow_nan=False, separators=(',', ':')).encode()
    except (ValueError, KeyError, TypeError, AttributeError, OverflowError):
        raise ArcadeError(409, 'Check your local library and files before syncing.') from None
    if len(result) > LIMIT:
        raise ArcadeError(413, 'The library index is too large to sync safely.')
    return result


def encode_envelope(index, *, key=None):
    raw = encode(index)
    if key is None:
        return raw
    envelope = orc_crypto.encrypt_json(index, key, R2_INDEX_DOMAIN)
    result = json.dumps(envelope, ensure_ascii=False, allow_nan=False, separators=(',', ':')).encode()
    if len(result) > LIMIT:
        raise ArcadeError(413, 'The library index is too large to sync safely.')
    return result


def blank(library_id):
    return {**empty(), 'version': 2, 'library': library_id, 'chat': {'history': []},
            'objects': {}, 'trash': {}, 'retired': {}, 'receipts': {}}


def _clean_board_row(row, live_items):
    entry = {'id': row['id'], 'name': row['name'], 'frames': row['frames']}
    if row.get('history'):
        entry['history'] = list(row['history'])[-40:]
    prop = row.get('proposal')
    if isinstance(prop, dict) and all(f['id'] in live_items for f in prop.get('frames', [])):
        entry['proposal'] = prop
    undo = row.get('undo')
    if isinstance(undo, list) and all(f['id'] in live_items for f in undo):
        entry['undo'] = undo
    return entry


def snapshot(folder, state, *, key=None):
    """Snapshot items, boards, chats, suggested sequences and Undo (never credentials)."""
    config = state.get('_sync', {})
    rows = empty()
    for section, records in rows.items():
        for key_id, row in config.get('base', empty())[section].items():
            if row is None:
                records[key_id] = None
        for name in config.get('trash', {}):
            if name.startswith(section + '/'):
                records[name.split('/')[1]] = None
        if section == 'items':
            for row in state['items']:
                entry = {k: v for k, v in row.items() if k in ITEM_FIELDS}
                for ext, field in media.FIELDS.items():
                    if field in row and ext not in entry.get('files', {}):
                        entry.setdefault('files', {})[ext] = media.descriptor(media.path(folder, row, ext), key=key)
                records[entry['id']] = entry
        else:
            live_items = {item['id'] for item in state['items']}
            for row in state['boards']:
                records[row['id']] = _clean_board_row(row, live_items)
    live_items = {item['id'] for item in state['items']}
    chat = {'history': list(state.get('history') or [])[-40:]}
    prop = state.get('proposal')
    if isinstance(prop, dict) and all(f['id'] in live_items for f in prop.get('frames', [])):
        chat['proposal'] = prop
    rows['chat'] = chat
    return rows


def prepare(rows, remote, config, now, *, encrypt=False):
    # Never reuse a retired generation. A concurrent collector can only remove
    # a key excluded by a successful conditional write.
    trash = {}
    for name, entry in {**config.get('trash', {}), **remote['trash']}.items():
        section, key_id = name.split('/')
        if rows[section][key_id] is not None:
            continue
        if not entry['at']:
            entry = {**entry, 'at': now}
        if entry['at'] + RETENTION > now:
            trash[name] = entry
    objects = {}
    retired = {name: stamp for name, stamp in remote['retired'].items() if stamp > now}
    for _, _, info, _ in attachments(rows, trash):
        sha = info['sha']
        if sha not in objects:
            existing = remote['objects'].get(sha)
            if encrypt:
                if is_encrypted_object(existing):
                    objects[sha] = existing
                else:
                    # Legacy plaintext object is replaced by a newly encrypted upload;
                    # omit the plaintext key from retired so it is collected immediately after commit.
                    objects[sha] = secrets.token_hex(16)
            else:
                objects[sha] = existing or secrets.token_hex(16)
    expired = {info['sha'] for _, _, info, _ in attachments(empty(), remote['trash'])}
    for sha, existing in remote['objects'].items():
        if sha not in objects and sha not in expired:
            retired[object_key(existing, sha)] = now + RETENTION
    return {
        **remote,
        'version': 2 if encrypt else remote.get('version', 1),
        'items': rows['items'],
        'boards': rows['boards'],
        'chat': rows.get('chat', {'history': []}),
        'trash': trash,
        'objects': objects,
        'retired': retired,
    }
