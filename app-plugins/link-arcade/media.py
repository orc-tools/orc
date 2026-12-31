"""Immutable media. A JSON commit switches all the references together."""
import hashlib
import io
import os
import re
import tempfile

import orc_crypto
import staged_images

DOMAIN = 'link-arcade:media'
# A post can bring a second photo and its author's avatar and banner.
PICTURES = ('cover', 'second', 'avatar', 'banner')
# The field on a save that says it has each file.
FIELDS = {'bin': 'name', **{kind: kind for kind in PICTURES}}


def path(folder, item, kind):
    info = item.get('files', {}).get(kind)
    # Older local libraries and showcase fixtures use the original save ID.
    stem = info['sha'] if info else item['id']
    if not re.fullmatch('[0-9a-f]{64}' if info else '[a-zA-Z0-9_-]{1,64}', stem) or kind not in FIELDS:
        raise ValueError('Invalid media reference')
    target = folder / f'{stem}.{kind}'
    if folder.is_symlink() or target.is_symlink():
        raise OSError('Unsafe media path')
    return target


def measure(stream, output=None):
    hash_value = hashlib.sha256()
    size = 0
    while block := stream.read(1024 * 1024):
        size += len(block)
        if size > staged_images.MAX_VIDEO_BYTES:
            raise OSError('File too large')
        hash_value.update(block)
        if output:
            output.write(block)
    return {'sha': hash_value.hexdigest(), 'size': size}


def raw_descriptor(source):
    """SHA-256 and byte length of the exact bytes currently stored on disk."""
    if source.is_symlink() or not source.is_file():
        raise OSError('Missing media')
    with source.open('rb') as stream:
        return measure(stream)


def descriptor(source, key=None):
    """Plaintext SHA-256 and size, transparently decrypting ORCE files."""
    if source.is_symlink() or not source.is_file():
        raise OSError('Missing media')
    if orc_crypto.is_encrypted_file(source):
        try:
            with source.open('rb') as stream:
                info = orc_crypto.decrypt_stream(stream, None, key, DOMAIN)
        except orc_crypto.CryptoError as exc:
            raise OSError(str(exc)) from exc
        if info['plainSize'] > staged_images.MAX_VIDEO_BYTES:
            raise OSError('File too large')
        return {'sha': info['plainSha'], 'size': info['plainSize']}
    with source.open('rb') as stream:
        return measure(stream)


def _sniff_header(header, mime):
    if mime == staged_images.FILE_TYPE:
        return
    sniff = {'image': staged_images.image_type, 'audio': lambda h: staged_images.audio_type(
        h, allow_generic_mp4=True), 'video': staged_images.video_type}
    if sniff[mime.split('/')[0]](header) != mime:
        raise ValueError('The file does not match its preview type')


def check(source, info, mime, key=None):
    if source.is_symlink() or not source.is_file():
        raise OSError('Missing or incomplete media')
    if orc_crypto.is_encrypted_file(source):
        head = bytearray()

        class _HeadSink:
            def write(self, data):
                if len(head) < 64:
                    head.extend(data[: 64 - len(head)])

        try:
            with source.open('rb') as stream:
                dec = orc_crypto.decrypt_stream(stream, _HeadSink(), key, DOMAIN)
        except orc_crypto.CryptoError as exc:
            raise OSError(str(exc)) from exc
        if dec['plainSize'] != info['size'] or dec['plainSha'] != info['sha']:
            raise OSError('Missing or incomplete media')
        _sniff_header(bytes(head), mime)
        return
    if source.stat().st_size != info['size']:
        raise OSError('Missing or incomplete media')
    with source.open('rb') as stream:
        header = stream.read(64)
    _sniff_header(header, mime)


def read_bytes(source, key=None):
    if source.is_symlink() or not source.is_file():
        raise FileNotFoundError(source)
    data, _ = orc_crypto.read_maybe_encrypted_bytes(source, DOMAIN, key)
    return data


def store(folder, item, kind, stream, key=None):
    with tempfile.NamedTemporaryFile(dir=folder, delete=False) as copy:
        tmp_path = copy.name
        try:
            os.chmod(tmp_path, 0o600)
            if key is not None:
                enc = orc_crypto.encrypt_stream(stream, copy, key, DOMAIN)
                if enc['plainSize'] > staged_images.MAX_VIDEO_BYTES:
                    raise OSError('File too large')
                info = {'sha': enc['plainSha'], 'size': enc['plainSize']}
            else:
                info = measure(stream, copy)
            copy.flush()
            os.fsync(copy.fileno())
        except BaseException:
            os.unlink(tmp_path)
            raise
    try:
        item.setdefault('files', {})[kind] = info
        dest = path(folder, item, kind)
        if not dest.exists():
            os.link(tmp_path, dest)
        elif key is not None and not orc_crypto.is_encrypted_file(dest):
            if descriptor(dest, key) != info:
                raise OSError('Damaged existing copy')
            os.replace(tmp_path, dest)
            tmp_path = None
        elif descriptor(dest, key) != info:
            raise OSError('Damaged existing copy')
    finally:
        if tmp_path and os.path.exists(tmp_path):
            os.unlink(tmp_path)


def encrypt_in_place(source, key):
    """Convert a legacy plaintext media file on disk to ORCE v1 atomically."""
    if key is None or not source.is_file() or source.is_symlink() or orc_crypto.is_encrypted_file(source):
        return False
    orc_crypto.encrypt_file(source, source, key, DOMAIN)
    return True


def references(folder, state):
    """Include recoverable rows while the library still promises a restore."""
    items = list(state['items'])
    for key, entry in state.get('_sync', {}).get('trash', {}).items():
        if key.startswith('items/'):
            items.append(entry['row'])
    return {path(folder, item, kind) for item in items
            for kind, field in FIELDS.items() if field in item}
