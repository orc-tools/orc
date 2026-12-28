"""Private OAuth storage shared by the MCP process and the host-only settings API."""
from contextlib import contextmanager
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import stat
import time
from urllib.parse import urlsplit


def _private_file(path):
    path = Path(os.path.abspath(path))
    directory = os.open('/', os.O_RDONLY | os.O_DIRECTORY)
    try:
        for part in path.parent.parts[1:]:
            try:
                os.mkdir(part, 0o700, dir_fd=directory)
            except FileExistsError:
                pass
            child = os.open(part, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=directory)
            os.close(directory)
            directory = child
        info = os.fstat(directory)
        if info.st_uid != os.getuid() or stat.S_IMODE(info.st_mode) != 0o700:
            raise ValueError('OAuth state directory must be owned by this user with mode 0700')
        fd = os.open(path.name, os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600, dir_fd=directory)
        try:
            info = os.fstat(fd)
            if (not stat.S_ISREG(info.st_mode) or info.st_nlink != 1
                    or info.st_uid != os.getuid() or stat.S_IMODE(info.st_mode) != 0o600):
                raise ValueError('OAuth state must be a private regular file with mode 0600')
        finally:
            os.close(fd)
        for suffix in ('-journal', '-wal', '-shm'):
            try:
                info = os.stat(path.name + suffix, dir_fd=directory, follow_symlinks=False)
            except FileNotFoundError:
                continue
            if (not stat.S_ISREG(info.st_mode) or info.st_nlink != 1
                    or info.st_uid != os.getuid() or stat.S_IMODE(info.st_mode) != 0o600):
                raise ValueError('Unsafe OAuth database sidecar')
    finally:
        os.close(directory)
    return path


@contextmanager
def _transaction(path):
    connection = sqlite3.connect(_private_file(path), timeout=10)
    connection.row_factory = sqlite3.Row
    try:
        connection.execute('PRAGMA secure_delete = ON')
        connection.execute('BEGIN IMMEDIATE')
        connection.execute('CREATE TABLE IF NOT EXISTS clients (id TEXT PRIMARY KEY, data TEXT NOT NULL)')
        connection.execute('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)')
        connection.execute('CREATE TABLE IF NOT EXISTS pairing (hash TEXT PRIMARY KEY, expires REAL NOT NULL)')
        connection.execute('CREATE TABLE IF NOT EXISTS pending (hash TEXT PRIMARY KEY, data TEXT NOT NULL, expires REAL NOT NULL, csrf TEXT)')
        connection.execute('CREATE TABLE IF NOT EXISTS codes (hash TEXT PRIMARY KEY, data TEXT NOT NULL, expires REAL NOT NULL, family TEXT)')
        connection.execute('CREATE TABLE IF NOT EXISTS families (id TEXT PRIMARY KEY, client TEXT NOT NULL, resource TEXT NOT NULL, expires INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0)')
        connection.execute('CREATE TABLE IF NOT EXISTS tokens (hash TEXT PRIMARY KEY, kind TEXT NOT NULL, family TEXT NOT NULL, scopes TEXT NOT NULL, expires INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0)')
        connection.execute('CREATE INDEX IF NOT EXISTS active_tokens ON tokens(family) WHERE used = 0')
        connection.execute('CREATE TABLE IF NOT EXISTS refresh_retries (family TEXT PRIMARY KEY, previous TEXT NOT NULL, nonce BLOB NOT NULL, issued INTEGER NOT NULL)')
        connection.execute('CREATE TABLE IF NOT EXISTS static_tokens (name TEXT PRIMARY KEY, hash TEXT NOT NULL UNIQUE, scopes TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER, revoked INTEGER NOT NULL DEFAULT 0, last_used INTEGER)')
        yield connection
        connection.commit()
    except BaseException:
        connection.rollback()
        raise
    finally:
        connection.close()


def pairing_until(db):
    row = db.execute("SELECT value FROM settings WHERE key = 'pair_until'").fetchone()
    return float(row[0]) if row else 0


def consent_opened(path):
    """When the newest consent page still asking for an owner code expires, or 0."""
    if not path.is_file():
        return 0
    with _transaction(path) as db:
        rows = db.execute('SELECT data, expires FROM pending WHERE expires > ? AND csrf IS NOT NULL', (time.time(),))
        return max((row['expires'] for row in rows if not json.loads(row['data']).get('number')), default=0)


def _client_id(client):
    return hashlib.sha256(client.encode()).hexdigest()


def _identity(data):
    callback = urlsplit(data['params']['redirect_uri'])
    return {'name': (data.get('name') or 'MCP client')[:100],
            'origin': f'{callback.scheme}://{callback.netloc}'}


def _clients(db, now):
    clients = {}
    for row in db.execute(
            'SELECT f.client, c.data, t.scopes FROM families f '
            'JOIN codes c ON c.family = f.id JOIN tokens t ON t.family = f.id '
            'WHERE f.revoked = 0 AND f.expires > ? AND t.used = 0 AND t.expires > ?', (now, now)):
        key = _client_id(row['client'])
        if key not in clients:
            clients[key] = dict(_identity(json.loads(row['data'])), id=key, scopes=[])
        scopes = clients[key]['scopes']
        for scope in json.loads(row['scopes']):
            if scope not in scopes:
                scopes.append(scope)
    return list(clients.values())


def _revoke(db, key):
    # Include approved requests and unredeemed codes so a callback racing
    # the owner's click cannot bring a revoked client back.
    for row in db.execute('SELECT DISTINCT client FROM families WHERE revoked = 0').fetchall():
        if _client_id(row['client']) == key:
            db.execute('UPDATE families SET revoked = 1 WHERE client = ?', (row['client'],))
    for table in ('pending', 'codes'):
        for row in db.execute(f'SELECT hash, data FROM {table} WHERE expires > ?', (time.time(),)).fetchall():
            if _client_id(json.loads(row['data'])['client_id']) == key:
                db.execute(f'DELETE FROM {table} WHERE hash = ?', (row['hash'],))


def manage(path, resource, action='', body=None):
    body = body or {}
    with _transaction(path) as db:
        saved = db.execute("SELECT value FROM settings WHERE key = 'resource'").fetchone()
        if not saved or saved[0] != resource:
            raise ValueError('Reconnect this computer before managing MCP clients.')
        now = time.time()
        key = body.get('id')
        if action == 'pair':
            db.execute("INSERT OR REPLACE INTO settings VALUES ('pair_until', ?)", (str(now + 300),))
        elif action == 'revoke':
            _revoke(db, key)
        pending = []
        answered = False
        for row in db.execute('SELECT * FROM pending WHERE expires > ? AND csrf IS NOT NULL', (now,)).fetchall():
            data = json.loads(row['data'])
            if not data.get('number') or 'decision' in data:
                continue
            requested = data['params']['scopes']
            if action in ('approve', 'deny') and key == row['hash']:
                if action == 'approve':
                    scopes = body.get('scopes')
                    if not isinstance(scopes, list) or not scopes or any(s not in requested for s in scopes):
                        raise ValueError('Choose only permissions the client requested.')
                    data['params']['scopes'] = [s for s in requested if s in scopes]
                data['decision'] = action
                db.execute('UPDATE pending SET data = ? WHERE hash = ?', (json.dumps(data), key))
                answered = True
            else:
                pending.append(dict(_identity(data), id=row['hash'], number=data['number'],
                                    expires=row['expires'], scopes=requested))
        if action in ('approve', 'deny') and not answered:
            raise ValueError('This request expired or was already answered. Connect again.')
        return {'pending': pending, 'clients': _clients(db, now), 'until': pairing_until(db)}
