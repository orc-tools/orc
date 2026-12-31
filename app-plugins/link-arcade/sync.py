"""Opt-in sync on a trusted local Orc instance, with one job per library."""
from contextlib import contextmanager
import fcntl
import hashlib
import secrets
import threading
import time

from cloudflare_account.cloudflare_link import Link
import keychain_secrets

from . import index, r2, recovery, transfer, wrangler
from .library import ArcadeError

# Passes in a row that newer saves may interrupt before sync reports it.
PATIENCE = 5


def credential(config):
    scope = '/'.join(config[k] for k in ('accountId', 'bucket', 'library'))
    return 'orc.link-arcade.' + hashlib.sha256(scope.encode()).hexdigest()


def timer(seconds, action):
    job = threading.Timer(seconds, action)
    job.daemon = True
    job.start()
    return job


class Sync:
    def __init__(self, library, *, schedule=timer):
        self.library = library
        self.context = library.context
        self.link = Link(self.context['config_dir']())
        self.schedule = schedule
        self.mutex = threading.RLock()
        self.job = self.expiry = self.offer = self.setup = None
        self.stopped = self.busy = False
        self.serial = self.failures = self.interrupted = 0
        self.last = None
        self.error = ''
        self.conflicts = []
        self.library.on_write = self.wake
        if library.file.exists() and self.context.get('allow_network'):
            try:
                if library.read().get('_sync'):
                    self.wake()
            except (ArcadeError, OSError):
                pass  # Opening the library reports its normal disk error.

    def status(self, state):
        config = state.get('_sync', {})
        deleted = []
        for name, entry in config.get('trash', {}).items():
            expires = (entry['at'] or int(time.time())) + index.RETENTION
            if expires > time.time():
                section, key = name.split('/')
                row = entry['row']
                deleted.append({'section': section, 'id': key, 'expires': expires,
                                'title': row.get('title') or row['name']})
        return {'enabled': bool(config), 'paused': config.get('paused', False), 'busy': self.busy,
                'dirty': config.get('dirty', False), 'error': self.error, 'last': self.last or config.get('last'),
                'account': config.get('account', ''), 'bucket': config.get('bucket', ''),
                'library': config.get('library', ''), 'deleted': deleted, 'conflicts': self.conflicts}

    def wake(self, seconds=1.5, *, replace=True):
        with self.mutex:
            if self.stopped or not self.context.get('allow_network') or (self.job and not replace):
                return
            if self.job:
                self.job.cancel()
            self.job = self.schedule(seconds, self.tick)

    def deactivate(self):
        with self.mutex:
            self.stopped = True
            self.serial += 1
            self.forget()
            if self.job:
                self.job.cancel()
            return not self.busy

    def tick(self):
        with self.mutex:
            self.job = None
        delay = 60
        try:
            config = self.library.read().get('_sync')
            if not config or config.get('paused') or self.stopped:
                return
            if self.busy:
                self.wake(3, replace=False)
                return
            self.library.migrate_if_needed()
            self.action('retry', {})
            self.failures = self.interrupted = 0
            if self.library.read().get('_sync', {}).get('dirty') and not self.conflicts:
                delay = 2
        except (ArcadeError, OSError) as exc:
            self.failures = min(self.failures + 1, 7)
            self.interrupted = self.interrupted + 1 if isinstance(exc, transfer.Moving) else 0
            if 0 < self.interrupted < PATIENCE:
                self.error = ''  # Saves are still landing. They stay pending for the next pass.
            else:
                self.error = str(exc) if isinstance(exc, ArcadeError) else 'Check your local library and retry sync.'
            delay = min(300, 2 ** self.failures)
        self.wake(delay, replace=False)

    def account(self, expected=None):
        if self.stopped or self.context.get('allow_network') is not True or not self.context['is_enabled']():
            raise ArcadeError(403, 'Open Link Arcade in the local Orc app to sync.')
        account = self.link.account()
        if not account or not index.identifier(account['id'], 32) or (expected and account['id'] != expected):
            raise ArcadeError(403, 'Check the connected account in Settings → Account & devices → Cloudflare.')
        return account

    def connection(self, config, keys=None):
        serial = self.serial

        def guard():
            if serial != self.serial or config.get('paused'):
                raise ArcadeError(409, 'Sync has stopped on this computer.')
            self.account(config['accountId'])

        guard()
        if keys is None:
            keys = (keychain_secrets.read(credential(config)) or '').split(':')
            if len(keys) != 2:
                raise ArcadeError(403, 'Storage access is missing. Stop sync and join again with a new key.')
        store = r2.Store(config['accountId'], config['bucket'], *keys, guard)
        return transfer.Transfer(self.library, store, guard)

    @contextmanager
    def operation(self):
        with self.mutex:
            if self.busy or self.stopped:
                raise ArcadeError(409, 'A sync is already running. Try again shortly.')
            self.busy = True
        try:
            folder = self.library.folder
            lock = folder / '.sync.lock'
            if folder.is_symlink() or lock.is_symlink():
                raise OSError('Unsafe sync directory')
            folder.mkdir(mode=0o700, parents=True, exist_ok=True)
            with lock.open('a') as handle:
                try:
                    fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
                except BlockingIOError:
                    raise ArcadeError(409, 'Sync is already running on this computer.') from None
                yield
        finally:
            with self.mutex:
                self.busy = False

    def forget(self, token=None):
        with self.mutex:
            if self.offer and (token is None or self.offer['token'] == token):
                self.offer = None
                if self.expiry:
                    self.expiry.cancel()

    def configure(self, action, state, data):
        account = self.account()
        account_id = account['id']
        if action == 'setup':
            self.forget()
            self.setup = {'account': account.get('name') or account_id, 'accountId': account_id,
                          'bucket': 'link-arcade-' + secrets.token_hex(6),
                          'wrangler': wrangler.available(account_id)}
            return {'setup': {**self.setup, **transfer.count(index.snapshot(self.library.files, state, key=self.library.encryption_key()))}}
        if not self.setup or self.setup['accountId'] != account_id or data.get('accountId') != account_id:
            raise transfer.Changed()
        bucket = data.get('bucket')
        first = data.get('library') == ''
        if action == 'create':
            if not self.setup['wrangler'] or bucket != self.setup['bucket']:
                raise transfer.Changed()
            wrangler.create(account_id, bucket)
            return {}
        keys = data.get('access'), data.get('secret')
        r2.validate(account_id, bucket, *keys)
        if first and bucket != self.setup['bucket']:
            raise transfer.Changed()
        if not first and not index.identifier(data.get('library'), 32):
            raise ArcadeError(400, 'Copy the library ID from the other computer.')
        if data.get('private') is not True:
            raise ArcadeError(403, 'Check that the bucket is private before syncing.')
        private = wrangler.private(account_id, bucket)
        if private is False:
            raise ArcadeError(403, 'Disable public access and remove custom domains before syncing.')
        config = {'accountId': account_id, 'account': self.setup['account'], 'bucket': bucket,
                  'library': secrets.token_hex(16) if first else data['library'], 'device': secrets.token_hex(16),
                  'verified': bool(private), 'paused': False, 'dirty': True, 'trash': {}}
        return self.preview(state, config, keys, first=first)

    def preview(self, state, config, keys=None, *, first=False):
        job = self.connection(config, keys)
        remote, tag = job.read(config, first=first)
        if first and (tag is not None or not job.store.empty()):
            raise ArcadeError(409, 'Use an empty private bucket or join the existing library.')
        details = transfer.preview(self.library, state, remote, config)
        token = secrets.token_hex(16)
        with self.mutex:
            self.forget()
            self.offer = {'config': config, 'keys': keys, 'token': token, 'tag': tag, 'rev': state['rev'],
                          'until': time.monotonic() + 600, 'conflicts': details['conflicts']}
            self.expiry = self.schedule(600, lambda: self.forget(token))
        return {'preview': {**details, 'token': token}}

    def check_private(self, config):
        private = wrangler.private(config['accountId'], config['bucket'])
        if private is False or config.get('verified') and not private:
            raise ArcadeError(403, 'Check private access to this bucket before retrying sync.')

    def confirm(self, state, data):
        with self.mutex:
            offer = self.offer
            if not offer or data.get('token') != offer['token'] or time.monotonic() >= offer['until']:
                raise transfer.Changed()
            self.forget()
        config, keys = offer['config'], offer['keys']
        choices = data.get('choices', {})
        required = {row['section'] + '/' + row['id'] for row in offer['conflicts']}
        if (state['rev'] != offer['rev'] or type(choices) is not dict or choices.keys() != required
                or any(value not in ('local', 'remote') for value in choices.values())):
            raise transfer.Changed()
        job = self.connection(config, keys)
        first = offer['tag'] is None
        if keys:
            self.check_private(config)
        remote, tag = job.read(config, first=first)
        if tag != offer['tag'] or first and not job.store.empty():
            raise transfer.Changed()
        if keys:
            keychain_secrets.save(credential(config), ':'.join(keys))
        try:
            job.start(state, config, remote, tag, choices)
        except Exception:
            if keys and '_sync' not in self.library.read():
                keychain_secrets.delete(credential(config))
            raise
        finally:
            self.wake(2)
        self.last, self.error, self.conflicts = time.time(), '', []
        self.setup = None
        return {}

    def retry(self):
        # A lost conditional write restarts with fresh heads, never old choices.
        for _ in range(3):
            state = self.library.read()
            config = state.get('_sync')
            if not config:
                raise transfer.Changed()
            job = self.connection(config)
            intent = config.get('intent')
            remote, tag = job.read(config, first=bool(intent and intent['tag'] is None))
            try:
                if intent:
                    if intent['initial']:
                        self.check_private(config)
                    job.resume(state, remote, tag, retry=True)
                    continue
                if config.get('collect'):
                    job.collect(config, remote)
                    state = self.library.read()
                    config = state['_sync']
                self.conflicts = job.start(state, config, remote, tag)
                latest = self.library.read()
                if latest.get('_sync', {}).get('collect'):
                    fresh, _ = job.read(latest['_sync'])
                    job.collect(latest['_sync'], fresh)
                self.error = ''
                if not self.conflicts:
                    self.last = time.time()
                return {}
            except (r2.Stale, transfer.Changed):
                continue
        raise transfer.Moving()

    def control(self, action, data):
        with self.library.locked() as state:
            config = state.get('_sync')
            if not config or (action == 'pause' and type(data.get('paused')) is not bool):
                raise transfer.Changed()
            self.serial += 1
            self.forget()
            if action == 'stop':
                state.pop('_sync')
                self.last, self.conflicts = None, []
            else:
                config['paused'] = data['paused']
            self.library.commit(state, set())
        self.error = ''
        if action == 'stop':
            keychain_secrets.delete(credential(config))
        elif not config['paused']:
            self.wake(.1)
        return {}

    def action(self, action, data):
        try:
            if self.context.get('allow_network') is not True or self.stopped:
                raise ArcadeError(403, 'Sync is unavailable in previews. Open Orc on this computer.')
            if action == 'cancel':
                self.forget(data.get('token'))
                return {}
            if action in ('pause', 'stop'):
                return self.control(action, data)
            with self.operation():
                state = self.library.read()
                config = state.get('_sync')
                if not config and action in ('setup', 'create', 'preview'):
                    return self.configure(action, state, data)
                if action == 'confirm':
                    return self.confirm(state, data)
                if config and action == 'retry':
                    return self.retry()
                if config and action == 'review' and not config.get('intent'):
                    return self.preview(state, config)
                if config and action == 'restore':
                    recovery.restore(self.library, data.get('section'), data.get('id'))
                    return {}
                raise transfer.Changed()
        except keychain_secrets.SecretError:
            raise ArcadeError(403, 'Check access to the credential store on this computer.') from None
        except (OSError, ValueError):
            raise ArcadeError(409, 'Check your local library, media and available disk space, then retry sync.') from None
