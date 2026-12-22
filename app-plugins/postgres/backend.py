"""Postgres routes, which exist only while the plugin is enabled.

The screen at #postgres starts with quick start, the databases Orc found
(discovery.py), and keeps saved connections as tabs (store.py). Each tab
browses its database's tables and runs SQL over one connection Orc holds
open for it (sessions.py, speaking Postgres itself through pg_wire.py).

Every route answers Orc on this Mac alone: a paired phone or a linked
laptop never sees the connections, their passwords or their data.

Another plugin offers databases by giving its backend a
`postgres_databases()` that returns a list of
`{id, database, host, port, user, password?, sslmode?, name?, detail?, kind?, group?}`;
see README.md.
"""
import json
import os
import re
import threading

import keychain_secrets

from . import discovery
from . import pg_wire
from . import sessions as sessions_module
from . import store as store_module

ROOT = '/api/postgres'
CONNECTION = re.compile(r'/api/postgres/connections/([a-z0-9]{10})/(tables|rows|structure|sql|cancel|status|remove)')
BODY_LIMIT = 256 * 1024
TIDY_SECONDS = 60


class Keychain:
    """The Keychain as the store uses it."""

    save = staticmethod(keychain_secrets.save)
    read = staticmethod(keychain_secrets.read)
    delete = staticmethod(keychain_secrets.delete)


class Refused(Exception):
    def __init__(self, status, message, extra=None):
        super().__init__(message)
        self.status = status
        self.extra = extra or {}


def offers_from(context):
    """What other plugins offer, each checked and named by the plugin that gave it."""
    collect = context.get('offered_databases')
    found = []
    for provider_id, provider_name, items in (collect() if collect else []):
        for item in items if isinstance(items, list) else []:
            if not isinstance(item, dict):
                continue
            try:
                port = int(item.get('port') or 5432)
            except (TypeError, ValueError):
                continue
            if not all(isinstance(item.get(key), str) and item.get(key) for key in ('id', 'database', 'host', 'user')):
                continue
            found.append({
                'id': 'plugin:%s:%s' % (provider_id, item['id']), 'database': item['database'], 'host': item['host'],
                'port': port, 'user': item['user'],
                'password': item.get('password') if isinstance(item.get('password'), str) else None,
                'sslmode': item.get('sslmode') if item.get('sslmode') in store_module.SSL_MODES else 'prefer',
                'name': str(item.get('name') or item['database'])[:store_module.NAME_MAX],
                'detail': str(item.get('detail') or '')[:200],
                'kind': item.get('kind') if item.get('kind') in store_module.KINDS else 'local',
                'group': str(item.get('group') or provider_name)[:60],
                'source': 'from the %s plugin' % provider_name,
            })
    return found


class Service:
    def __init__(self, context, *, keychain=None, scanner=None, connect=None):
        self.context = context
        folder = context['config_dir']() / 'postgres' if context.get('config_dir') else context['home'] / '.orc' / 'postgres'
        self.store = store_module.Store(str(folder), keychain or Keychain())
        self.connect = connect or pg_wire.connect
        self.scanner = scanner or discovery.Scanner(connect=self.connect, projects=self.projects,
                                                    offers=lambda: offers_from(context))
        self.sessions = sessions_module.Sessions(self.connect)
        self.found = {}
        self.lock = threading.Lock()
        self.stopped = threading.Event()
        self.tidier = threading.Thread(target=self._tidy, name='postgres-tidy', daemon=True)
        self.tidier.start()

    def _tidy(self):
        while not self.stopped.wait(TIDY_SECONDS):
            self.sessions.tidy()

    def projects(self):
        config = self.context['read_config']()[0]
        repos = config.get('repos') if isinstance(config, dict) else None
        return [os.path.expanduser(path) for path in (repos if isinstance(repos, dict) else {})
                if isinstance(path, str) and os.path.isabs(os.path.expanduser(path))]

    # -- passwords and connections --

    def found_password(self, source):
        """The password a found database's source holds, read now."""
        if not source:
            return None
        if source['type'] == 'env':
            return discovery.env_password(source['path'], source['key'])
        if source['type'] == 'docker':
            return self.scanner.docker_password(source['container'])
        if source['type'] == 'plugin':
            return next((offer.get('password') for offer in offers_from(self.context) if offer['id'] == source['offer']), None)
        return None

    def password(self, connection):
        if connection.get('passwordFrom'):
            return self.found_password(connection['passwordFrom'])
        return self.store.password(connection)

    def session(self, connection):
        return self.sessions.session(connection['id'], connection, self.password(connection))

    @staticmethod
    def fields_of(data):
        """Connection fields from a request: a pasted connection string, or the fields themselves."""
        dsn = data.get('dsn')
        if isinstance(dsn, str) and dsn.strip():
            try:
                parsed = pg_wire.parse_dsn(dsn.strip())
            except ValueError as error:
                raise Refused(400, str(error)) from None
            fields = {key: parsed.get(key) for key in ('host', 'port', 'user', 'database', 'sslmode')}
            fields['host'] = fields['host'] or 'localhost'
            fields.update({key: data.get(key) for key in ('name', 'kind') if data.get(key)})
            return fields, parsed.get('password')
        password = data.get('password')
        return data, password if isinstance(password, str) else None

    def found_entry(self, data):
        with self.lock:
            entry = self.found.get(data.get('id'))
        if entry is None:
            raise Refused(404, 'Orc no longer has that database in its list. Scan again.')
        return entry

    # -- routes --

    def handle(self, handler, method, path):
        if path != ROOT and not path.startswith(ROOT + '/'):
            return False
        if not handler._secret_entry_local():
            handler.json_error(403, 'Only Orc on this computer can open Postgres.', False)
            return True
        try:
            payload = self.route(handler, method, path)
        except Refused as refused:
            body = {'error': str(refused), **refused.extra}
            handler._respond(refused.status, json.dumps(body).encode(), 'application/json', {'Cache-Control': 'no-store'})
            return True
        except store_module.StoreError as error:
            handler.json_error(400, str(error), False)
            return True
        except keychain_secrets.SecretError as error:
            handler.json_error(503, str(error), True)
            return True
        except sessions_module.QueryError as error:
            handler._respond(422, json.dumps(error.payload()).encode(), 'application/json', {'Cache-Control': 'no-store'})
            return True
        except pg_wire.PgError as error:
            body = {'error': str(error), 'code': error.code, 'disconnected': True,
                    'needsPassword': bool(getattr(error, 'needs_password', False) or error.code == '28P01')}
            handler._respond(502, json.dumps(body).encode(), 'application/json', {'Cache-Control': 'no-store'})
            return True
        except OSError as error:
            body = {'error': str(error) or 'Orc lost the connection to the database.', 'disconnected': True}
            handler._respond(502, json.dumps(body).encode(), 'application/json', {'Cache-Control': 'no-store'})
            return True
        if payload is None:
            handler.json_error(404, 'Orc has no such Postgres route.', False)
            return True
        handler._respond(200, json.dumps(payload).encode(), 'application/json', {'Cache-Control': 'no-store'})
        return True

    def route(self, handler, method, path):
        if method == 'GET' and path == ROOT + '/state':
            return self.state()
        if method != 'POST':
            return None
        data = handler.read_json_object(BODY_LIMIT)
        if data is None:
            raise Refused(400, 'expected a JSON object')
        match = CONNECTION.fullmatch(path)
        if match:
            return self.connection_route(match.group(1), match.group(2), data)
        if path == ROOT + '/scan':
            return self.scan()
        if path == ROOT + '/found/test':
            entry = self.found_entry(data)
            return sessions_module.test(self.connect, entry, self.found_password(entry.get('passwordFrom')))
        if path == ROOT + '/found/open':
            return self.open_found(data)
        if path == ROOT + '/test':
            return self.test(data)
        if path == ROOT + '/connections':
            return self.save(data)
        if path == ROOT + '/mark':
            last = data.get('last')
            self.store.mark(last=last if isinstance(last, str) and (not last or store_module.ID.fullmatch(last)) else None,
                            started=True if data.get('started') is True else None)
            return self.state()
        return None

    def state(self):
        state = self.store.state()
        return {'connections': [self.store.public(item) for item in state['connections']],
                'recent': {item['id']: self.store.recent(item['id']) for item in state['connections']},
                'last': state['last'], 'started': state['started']}

    def scan(self):
        entries = self.scanner.scan()
        with self.lock:
            self.found = {entry['id']: entry for entry in entries}
        return {'found': [discovery.public(entry) for entry in entries]}

    def open_found(self, data):
        entry = self.found_entry(data)
        password = data.get('password') if isinstance(data.get('password'), str) and data.get('password') else None
        fields = {key: entry[key] for key in ('host', 'port', 'user', 'database', 'sslmode', 'kind', 'name')}
        found = '%s · %s' % (entry.get('groupLabel') or discovery.GROUPS.get(entry['group'], ''), entry.get('detail') or '')
        if password:
            result = sessions_module.test(self.connect, entry, password)
            if not result['ok']:
                raise Refused(422, result['error'], {'needsPassword': result['needsPassword']})
        existing = next((item for item in self.store.state()['connections']
                         if all(item.get(key) == fields[key] for key in ('host', 'port', 'user', 'database'))), None)
        saved = self.store.save({**fields, 'name': existing['name'] if existing else fields['name'],
                                 'kind': existing['kind'] if existing else fields['kind']},
                                connection_id=existing['id'] if existing else None, password=password,
                                password_from=None if password else entry.get('passwordFrom'),
                                found=found.strip(' ·'))
        return {'connection': self.store.public(saved), **self.state()}

    def test(self, data):
        fields, password = self.fields_of(data)
        cleaned = store_module.clean_fields(fields)
        if not password and data.get('id'):
            saved = self.store.get(data['id'])
            if all(saved.get(key) == cleaned[key] for key in ('host', 'port', 'user', 'sslmode')):
                password = self.password(saved)
        return {**sessions_module.test(self.connect, cleaned, password), 'address': discovery.address(cleaned['host'], cleaned['port'])}

    def save(self, data):
        fields, password = self.fields_of(data)
        connection_id = data.get('id') if isinstance(data.get('id'), str) and data.get('id') else None
        if data.get('forgetPassword') is True:
            password = ''
        saved = self.store.save(fields, connection_id=connection_id, password=password)
        self.sessions.forget(saved['id'])
        return {'connection': self.store.public(saved), **self.state()}

    def connection_route(self, connection_id, action, data):
        if action == 'remove':
            self.sessions.forget(connection_id)
            self.store.remove(connection_id)
            return self.state()
        if action == 'cancel':
            return {'cancelled': self.sessions.cancel(connection_id)}
        connection = self.store.get(connection_id)
        if action == 'status':
            result = sessions_module.test(self.connect, connection, self.password(connection))
            if data.get('reconnect') is True:
                self.sessions.forget(connection_id)
            return {**result, 'address': discovery.address(connection['host'], connection['port'])}
        session = self.session(connection)
        try:
            return self.session_route(connection, session, action, data)
        except OSError:
            self.sessions.forget(connection_id)
            raise

    def session_route(self, connection, session, action, data):
        connection_id = connection['id']
        if action == 'tables':
            return {'tables': sessions_module.tables(session), 'recent': self.store.recent(connection_id),
                    'serverVersion': session.server_version.split(' ')[0]}
        schema, table = data.get('schema'), data.get('table')
        if action in ('rows', 'structure') and not (isinstance(schema, str) and isinstance(table, str) and schema and table):
            raise Refused(400, 'Pick a table first.')
        if action == 'structure':
            return sessions_module.structure(session, schema, table)
        if action == 'rows':
            where = data.get('where') if isinstance(data.get('where'), str) else ''
            if ';' in sessions_module.strip_sql(where):
                raise Refused(400, 'A filter is one condition, without a semicolon.')
            order = data.get('order') if isinstance(data.get('order'), str) and data.get('order') else None
            page = data.get('page') if isinstance(data.get('page'), int) and data.get('page') >= 0 else 0
            return sessions_module.rows(session, schema, table, where=where, order=order,
                                        descending=data.get('descending') is True, page=page)
        if action == 'sql':
            sql = data.get('sql')
            if not isinstance(sql, str) or not sql.strip():
                raise Refused(400, 'Write a query first.')
            if len(sql) > store_module.QUERY_MAX:
                raise Refused(400, 'That query is too long to run from here.')
            self.store.remember_query(connection_id, sql)
            result = sessions_module.run_sql(session, sql, production=connection['kind'] == 'production',
                                             confirmed=data.get('confirm') is True)
            return {**result, 'recent': self.store.recent(connection_id)}
        return None

    def deactivate(self):
        self.stopped.set()
        self.sessions.close_all()
        return True


def activate(context):
    return Service(context)
