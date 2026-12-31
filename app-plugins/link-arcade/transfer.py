"""Crash-safe transfer of one conditional index and its immutable media."""
import os
import secrets
import shutil
import time

import orc_crypto

from . import index, media, recovery, reconcile
from .library import ArcadeError


class Changed(ArcadeError):
    def __init__(self):
        super().__init__(409, 'The library changed. Review the latest changes and try again.')


class Moving(Changed):
    """Every attempt lost to a newer save. Nothing is wrong and nothing needs a review."""
    def __init__(self):
        ArcadeError.__init__(self, 409, 'Your library kept changing during sync. Orc will try again by itself.')


def count(rows, other=None):
    other = other or reconcile.empty()
    result = {k: sum(bool(row) and row != other[k].get(key) for key, row in rows[k].items())
              for k in ('items', 'boards')}
    known = {f['sha'] for _, _, f, _ in index.attachments(other, other.get('trash', {}))}
    sizes = {f['sha']: f['size'] for _, _, f, _ in index.attachments(rows, rows.get('trash', {}))}
    result['bytes'] = sum(size for sha, size in sizes.items() if sha not in known)
    return result


def compare(library, state, remote, config, choices=None):
    enc_key = library.encryption_key()
    local = index.snapshot(library.files, state, key=enc_key)
    rows, conflicts = reconcile.merge(config.get('base', reconcile.empty()), local, remote, choices)
    target = index.prepare(rows, remote, config, int(time.time()), encrypt=enc_key is not None)
    return local, target, conflicts


def preview(library, state, remote, config):
    local, target, conflicts = compare(library, state, remote, config)
    here = {**local, 'trash': config.get('trash', {})}
    return {'account': config['account'], 'bucket': config['bucket'], 'library': config['library'],
            'first': not remote['receipts'], 'conflicts': conflicts,
            'download': count(target, here), 'upload': count(target, remote), 'total': count(target)}


def keys(value):
    return {index.object_key(entry, sha) for sha, entry in value['objects'].items()} | set(value['retired'])


class Transfer:
    def __init__(self, library, store, guard):
        self.library, self.store, self.guard = library, store, guard
        self.stage = library.folder / '.transfer'
        self.remote_was_plaintext = False

    def read(self, config, *, first=False):
        raw, etag = self.store.read()
        self.remote_was_plaintext = False
        if raw is None:
            if not first:
                raise ArcadeError(409, 'The library index is missing. Check the bucket and joining details.')
            return index.blank(config['library']), None
        decoded, was_encrypted = index.decode_envelope(raw, config['library'], key=self.library.encryption_key())
        self.remote_was_plaintext = not was_encrypted
        return decoded, etag

    def reset_stage(self):
        if self.stage.exists():
            shutil.rmtree(self.stage)
        self.stage.mkdir(mode=0o700, exist_ok=False)

    def stage_files(self, state, local, target, remote):
        # Hard links pin outgoing bytes against a concurrent local delete.
        self.reset_stage()
        enc_key = self.library.encryption_key()
        old = {item['id']: item for item in state['items']}
        sources = {}
        for row, kind, info, _ in index.attachments(local, state.get('_sync', {}).get('trash', {})):
            sources[info['sha']] = media.path(self.library.files, old.get(row['id'], row), kind)
        uploads = {}
        for row, kind, info, mime in index.attachments(target, target['trash']):
            self.guard()
            sha, size = info['sha'], info['size']
            staged = self.stage / sha
            remote_entry = remote['objects'].get(sha)
            if not staged.exists():
                if sha in sources and sources[sha].exists():
                    if enc_key is not None and not orc_crypto.is_encrypted_file(sources[sha]):
                        # Encrypt legacy plaintext media into staging without modifying the original yet.
                        if media.descriptor(sources[sha], key=enc_key) != info:
                            raise ArcadeError(409, 'An original file changed on disk. Check it before syncing.')
                        orc_crypto.encrypt_file(sources[sha], staged, enc_key, media.DOMAIN)
                    else:
                        os.link(sources[sha], staged)
                        if (sha not in remote['objects'] or '_sync' not in state) and media.descriptor(staged, key=enc_key) != info:
                            raise ArcadeError(409, 'An original file changed on disk. Check it before syncing.')
                else:
                    if index.is_encrypted_object(remote_entry):
                        wire_key = index.object_key(remote_entry, sha)
                        self.store.download(wire_key, staged, remote_entry['sha'], remote_entry['size'])
                        if media.descriptor(staged, key=enc_key) != info:
                            raise ArcadeError(409, 'An incomplete download was discarded. Retry sync.')
                    else:
                        # Legacy plaintext object in R2: download, verify plaintext, then encrypt if key is active.
                        wire_key = index.object_key(remote_entry, sha)
                        if enc_key is not None:
                            raw_tmp = self.stage / (sha + '.plain')
                            self.store.download(wire_key, raw_tmp, sha, size)
                            if media.descriptor(raw_tmp, key=enc_key) != info:
                                raw_tmp.unlink(missing_ok=True)
                                raise ArcadeError(409, 'An incomplete download was discarded. Retry sync.')
                            orc_crypto.encrypt_file(raw_tmp, staged, enc_key, media.DOMAIN)
                            raw_tmp.unlink(missing_ok=True)
                        else:
                            self.store.download(wire_key, staged, sha, size)
                            if media.descriptor(staged, key=enc_key) != info:
                                raise ArcadeError(409, 'An incomplete download was discarded. Retry sync.')
            media.check(staged, info, mime, key=enc_key)
            needs_upload = (
                sha not in remote['objects']
                or (enc_key is not None and not index.is_encrypted_object(remote_entry))
            )
            if needs_upload:
                if enc_key is not None:
                    wire = media.raw_descriptor(staged)
                    gen = target['objects'][sha] if isinstance(target['objects'][sha], str) else target['objects'][sha]['gen']
                    target['objects'][sha] = {'gen': gen, 'sha': wire['sha'], 'size': wire['size']}
                    uploads[sha] = {'sha': wire['sha'], 'size': wire['size']}
                else:
                    uploads[sha] = {'sha': sha, 'size': size}
        return uploads

    def start(self, state, config, remote, tag, choices=None):
        enc_key = self.library.encryption_key()
        local, target, conflicts = compare(self.library, state, remote, config, choices)
        if conflicts and choices is None:
            return conflicts
        initial = '_sync' not in state
        force_encrypt_upgrade = self.remote_was_plaintext and enc_key is not None
        publish = target != remote or tag is None or force_encrypt_upgrade
        if not publish and not initial and not config['dirty'] and config['base'] == local and all(
                local[k] == remote.get(k) for k in local) and config['trash'] == target['trash']:
            return []
        uploads = self.stage_files(state, local, target, remote)
        if publish:
            target['receipts'] = {**target['receipts'], config['device']: secrets.token_hex(16)}
        index.encode_envelope(target, key=enc_key)
        self.guard()
        if self.store.read()[1] != tag or (tag is None and not self.store.empty()):
            raise Changed()
        with self.library.locked() as live:
            if live['rev'] != state['rev']:
                raise Changed()
            if initial:
                recovery.backup(self.library, live)
            # A single atomic record describes both sides of a possible lost
            # response. Only this record and the OS vault survive a restart.
            live['_sync'] = config
            config.update(dirty=True, intent={'rev': live['rev'] + 1, 'tag': tag, 'target': target,
                          'local': local, 'uploads': uploads, 'publish': publish, 'initial': initial,
                          'deleted': sorted(target['trash'].keys() - remote['trash'].keys()),
                          'collect': sorted(keys(remote) - keys(target))})
            self.library.commit(live, set())
        self.resume(live, remote, tag)
        return []

    def stamp_deletions(self, intent):
        # Start the restore window at publication, even after a long outage.
        now = int(time.time())
        if not any(intent['target']['trash'][name]['at'] != now for name in intent['deleted']):
            return intent
        with self.library.locked() as live:
            if live.get('_sync', {}).get('intent') != intent:
                raise Changed()
            updated = live['_sync']['intent']
            for name in updated['deleted']:
                updated['target']['trash'][name]['at'] = now
            self.library.save_json(live)
            return updated

    def resume(self, state, remote, tag, *, retry=False):
        enc_key = self.library.encryption_key()
        config = state['_sync']
        intent = config['intent']
        target = intent['target']
        device = config['device']
        committed = intent['publish'] and remote['receipts'].get(device) == target['receipts'][device]
        if not committed:
            if tag != intent['tag']:
                self.abandon(intent, remote)
                raise Changed()
            if retry and tag is None and not self.store.contains_only(keys(target)):
                raise ArcadeError(409, 'Unexpected files appeared in this bucket. Check it before retrying.')
            if intent['publish']:
                for sha, up in intent['uploads'].items():
                    wire_sha, wire_size = (up['sha'], up['size']) if isinstance(up, dict) else (sha, up)
                    name = index.object_key(target['objects'][sha], sha)
                    self.store.upload(name, self.stage / sha, wire_sha, wire_size)
                self.guard()
                intent = self.stamp_deletions(intent)
                target = intent['target']
                self.store.publish(index.encode_envelope(target, key=enc_key), tag)
        self.guard()
        with self.library.locked() as live:
            sync = live.get('_sync')
            if not sync or sync.get('intent') != intent:
                raise Changed()
            before = media.references(self.library.files, live)
            if live['rev'] == intent['rev']:
                for row, kind, info, mime in index.attachments(target, target['trash']):
                    dest = media.path(self.library.files, row, kind)
                    staged = self.stage / info['sha']
                    media.check(staged, info, mime, key=enc_key)
                    if not dest.exists():
                        os.link(staged, dest)
                    elif enc_key is not None and not orc_crypto.is_encrypted_file(dest):
                        if media.descriptor(dest, key=enc_key) != info:
                            raise ArcadeError(409, 'Check the damaged local copy before syncing.')
                        tmp_dest = dest.with_suffix(dest.suffix + '.enc.tmp')
                        os.link(staged, tmp_dest)
                        os.replace(tmp_dest, dest)
                    elif not os.path.samefile(staged, dest) and media.descriptor(dest, key=enc_key) != info:
                        raise ArcadeError(409, 'Check the damaged local copy before syncing.')
                recovery.install(live, target, intent['local'])
            else:
                # Edits landed during the PUT. Rebase from the exact snapshot
                # we sent, so a second pass imports remote-only edits too.
                sync.update(base=intent['local'], dirty=True)
            sync.pop('intent')
            sync['collect'] = list(dict.fromkeys([*sync.get('collect', []), *intent['collect']]))
            self.library.commit(live, before)
        shutil.rmtree(self.stage, ignore_errors=True)
        if sync['dirty']:
            raise Changed()

    def abandon(self, intent, remote):
        """The conditional write lost. Never apply an old conflict decision again."""
        with self.library.locked() as live:
            config = live.get('_sync', {})
            if config.get('intent') != intent:
                raise Changed()
            config.pop('intent')
            if intent['initial']:
                live.pop('_sync')
            self.library.commit(live, set())
        shutil.rmtree(self.stage, ignore_errors=True)
        for sha in intent['uploads']:
            name = index.object_key(intent['target']['objects'][sha], sha)
            if name not in keys(remote):
                self.store.remove(name)

    def collect(self, config, remote):
        pending = config.get('collect')
        if not pending:
            return
        current = keys(remote)
        for name in pending:
            if name not in current:
                self.store.remove(name)
        with self.library.locked() as live:
            sync = live.get('_sync')
            if sync and sync.get('collect') == pending:
                sync.pop('collect')
                self.library.commit(live, set())
