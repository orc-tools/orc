"""Saved Postgres connections, their recent queries and which one was open last.

`~/.orc/postgres/connections.json` keeps everything but passwords. A typed
password goes to the Keychain under `orc-postgres.<id>`. A connection opened
from what quick start found keeps where its password came from instead (a
project's `.env`, a Docker container or another plugin), and Orc reads it
from there each time it connects, so the password is never copied.
"""
import json
import os
import re
import secrets
import tempfile
import threading

KINDS = ('local', 'staging', 'production')
SSL_MODES = ('disable', 'prefer', 'require', 'verify-full')
ID = re.compile(r'[a-z0-9]{10}')
RECENT_KEPT = 20
QUERY_MAX = 100_000
MAX_CONNECTIONS = 50
NAME_MAX = 60


class StoreError(ValueError):
    """A saved connection that is missing or a value that is not allowed."""


def keychain_name(connection_id):
    return 'orc-postgres.' + connection_id


def _text(value, label, *, limit=255, required=False):
    if value is None or value == '':
        if required:
            raise StoreError('Enter the %s.' % label)
        return ''
    if not isinstance(value, str) or len(value) > limit or any(ch in value for ch in '\r\n\0'):
        raise StoreError('That %s is not allowed.' % label)
    return value.strip()


def clean_fields(data):
    """The connection fields a request may set, checked."""
    if not isinstance(data, dict):
        raise StoreError('Expected a connection.')
    port = data.get('port') or 5432
    try:
        port = int(port)
    except (TypeError, ValueError):
        raise StoreError('The port is a number, such as 5432.') from None
    if not 0 < port < 65536:
        raise StoreError('The port is a number from 1 to 65535.')
    kind = data.get('kind') or 'local'
    if kind not in KINDS:
        raise StoreError('Mark the connection Local, Staging or Production.')
    sslmode = data.get('sslmode') or 'prefer'
    if sslmode not in SSL_MODES:
        raise StoreError('That SSL mode is not one Orc knows.')
    fields = {
        'host': _text(data.get('host'), 'host', required=True),
        'port': port,
        'database': _text(data.get('database'), 'database', required=True),
        'user': _text(data.get('user'), 'user', required=True),
        'sslmode': sslmode,
        'kind': kind,
    }
    name = _text(data.get('name'), 'name', limit=NAME_MAX)
    fields['name'] = name or fields['database']
    return fields


def _password_from(value):
    """Where a found database's password lives, as quick start found it."""
    if not isinstance(value, dict):
        return None
    kind = value.get('type')
    if kind == 'env' and isinstance(value.get('path'), str) and isinstance(value.get('key'), str):
        return {'type': 'env', 'path': value['path'], 'key': value['key']}
    if kind == 'docker' and isinstance(value.get('container'), str):
        return {'type': 'docker', 'container': value['container']}
    if kind == 'plugin' and isinstance(value.get('offer'), str):
        return {'type': 'plugin', 'offer': value['offer']}
    return None


class Store:
    def __init__(self, folder, keychain):
        self.folder = folder
        self.path = os.path.join(folder, 'connections.json')
        self.keychain = keychain
        self.lock = threading.Lock()

    def _read(self):
        try:
            with open(self.path, encoding='utf-8') as handle:
                data = json.load(handle)
        except FileNotFoundError:
            data = {}
        except (OSError, ValueError):
            data = {}
        if not isinstance(data, dict):
            data = {}
        connections = [item for item in data.get('connections', []) if isinstance(item, dict)
                       and isinstance(item.get('id'), str) and ID.fullmatch(item['id'])]
        recent = data.get('recent') if isinstance(data.get('recent'), dict) else {}
        return {'connections': connections, 'recent': recent,
                'last': data.get('last') if isinstance(data.get('last'), str) else '',
                'started': data.get('started') is True}

    def _write(self, data):
        os.makedirs(self.folder, mode=0o700, exist_ok=True)
        handle, temporary = tempfile.mkstemp(prefix='.connections.', dir=self.folder)
        try:
            with os.fdopen(handle, 'w', encoding='utf-8') as out:
                json.dump(data, out, indent=2)
                out.write('\n')
            os.replace(temporary, self.path)
        except BaseException:
            try:
                os.unlink(temporary)
            except OSError:
                pass
            raise

    def state(self):
        with self.lock:
            return self._read()

    def get(self, connection_id):
        found = next((item for item in self.state()['connections'] if item['id'] == connection_id), None)
        if found is None:
            raise StoreError('Orc has no saved connection by that name. It may have been removed.')
        return found

    def public(self, connection):
        """What the browser may see: everything but the password."""
        source = connection.get('passwordFrom')
        if source:
            password = {'env': 'project', 'docker': 'docker', 'plugin': 'plugin'}[source['type']]
        else:
            password = 'keychain' if connection.get('hasPassword') else 'none'
        keys = ('id', 'name', 'host', 'port', 'database', 'user', 'sslmode', 'kind', 'found')
        return {**{key: connection.get(key) for key in keys}, 'password': password}

    def save(self, data, *, connection_id=None, password=None, password_from=None, found=None):
        """Adds or changes a connection. `password` None keeps the one saved,
        '' forgets it, and any other value goes to the Keychain."""
        fields = clean_fields(data)
        with self.lock:
            state = self._read()
            existing = next((item for item in state['connections'] if item['id'] == connection_id), None)
            if connection_id and existing is None:
                raise StoreError('Orc has no saved connection by that name. It may have been removed.')
            if existing is None and len(state['connections']) >= MAX_CONNECTIONS:
                raise StoreError('Orc keeps at most %d connections. Remove one first.' % MAX_CONNECTIONS)
            entry = dict(existing or {'id': secrets.token_hex(5)})
            moved = existing is not None and any(existing.get(key) != fields[key] for key in ('host', 'port', 'user'))
            entry.update(fields)
            if moved and password is None:
                # A saved password belongs to the server and user it was saved for.
                password = ''
            if found is not None:
                entry['found'] = _text(found, 'source', limit=120)
            source = _password_from(password_from)
            if password:
                self.keychain.save(keychain_name(entry['id']), password)
                entry['hasPassword'] = True
                entry.pop('passwordFrom', None)
            elif password == '':
                if entry.get('hasPassword'):
                    self.keychain.delete(keychain_name(entry['id']))
                entry['hasPassword'] = False
                entry.pop('passwordFrom', None)
            elif source:
                entry['passwordFrom'] = source
            if existing is None:
                state['connections'].append(entry)
            else:
                state['connections'] = [entry if item['id'] == entry['id'] else item for item in state['connections']]
            state['last'] = entry['id']
            self._write(state)
            return entry

    def remove(self, connection_id):
        with self.lock:
            state = self._read()
            entry = next((item for item in state['connections'] if item['id'] == connection_id), None)
            if entry is None:
                return
            if entry.get('hasPassword'):
                self.keychain.delete(keychain_name(connection_id))
            state['connections'] = [item for item in state['connections'] if item['id'] != connection_id]
            state['recent'].pop(connection_id, None)
            if state['last'] == connection_id:
                state['last'] = ''
            self._write(state)

    def password(self, connection):
        if connection.get('hasPassword'):
            return self.keychain.read(keychain_name(connection['id']))
        return None

    def remember_query(self, connection_id, sql):
        sql = sql.strip()
        if not sql or len(sql) > QUERY_MAX:
            return
        with self.lock:
            state = self._read()
            if not any(item['id'] == connection_id for item in state['connections']):
                return
            kept = [item for item in state['recent'].get(connection_id, []) if isinstance(item, str) and item != sql]
            state['recent'][connection_id] = [sql, *kept][:RECENT_KEPT]
            self._write(state)

    def recent(self, connection_id):
        return [item for item in self.state()['recent'].get(connection_id, []) if isinstance(item, str)]

    def mark(self, *, last=None, started=None):
        with self.lock:
            state = self._read()
            if last is not None:
                state['last'] = last
            if started is not None:
                state['started'] = started
            self._write(state)
