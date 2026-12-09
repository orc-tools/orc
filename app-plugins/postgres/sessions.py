"""The open database connections behind the screen, and what it asks of them.

Each saved connection gets one Postgres connection, opened when the screen
first asks and closed after a few idle minutes, when its details change or
when it is removed. A lock lets one statement run on it at a time, and Stop
sends Postgres a cancel request from another thread.

Browsing a table always runs in a read-only transaction. SQL typed on a
Production connection runs read-only first too: a statement that turns out
to change data is stopped by Postgres and comes back asking to be confirmed.
The transaction's begin and rollback go to Postgres as messages of their
own, and what runs between them goes through the extended protocol, which
takes one statement only. No text can end that transaction early, whatever
its quotes and comments hide.
"""
import re
import threading
import time

from . import pg_wire

IDLE_SECONDS = 5 * 60
PAGE_ROWS = 50
SQL_ROWS = 1000
CELL_MAX = 10_000
BROWSE_TIMEOUT = 30
READ_ONLY_REFUSED = '25006'
SYNTAX_ERROR = '42601'
OPEN_TRANSACTION = 'orc-open-transaction'

TABLES_SQL = """
select n.nspname, c.relname, c.relkind,
       case when c.reltuples >= 0 then c.reltuples::bigint else s.n_live_tup end
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
left join pg_stat_user_tables s on s.relid = c.oid
where c.relkind in ('r', 'p', 'v', 'm', 'f')
  and n.nspname not in ('pg_catalog', 'information_schema')
  and n.nspname not like 'pg_toast%' and n.nspname not like 'pg_temp%'
  and not c.relispartition
order by n.nspname = 'public' desc, n.nspname, c.relname
"""

COLUMNS_SQL = """
select a.attname, format_type(a.atttypid, a.atttypmod), not a.attnotnull,
       pg_get_expr(d.adbin, d.adrelid),
       coalesce(a.attnum = any(i.indkey), false)
from pg_attribute a
left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
left join pg_index i on i.indrelid = a.attrelid and i.indisprimary
where a.attrelid = %s::regclass and a.attnum > 0 and not a.attisdropped
order by a.attnum
"""

INDEXES_SQL = """
select c.relname, pg_get_indexdef(i.indexrelid)
from pg_index i join pg_class c on c.oid = i.indexrelid
where i.indrelid = %s::regclass order by c.relname
"""

CONSTRAINTS_SQL = """
select conname, pg_get_constraintdef(oid) from pg_constraint
where conrelid = %s::regclass order by contype, conname
"""

ESTIMATE_SQL = """
select case when c.reltuples >= 0 then c.reltuples::bigint else s.n_live_tup end
from pg_class c left join pg_stat_user_tables s on s.relid = c.oid where c.oid = %s::regclass
"""

READ_ONLY_WORDS = {'select', 'show', 'explain', 'values', 'table', 'with', 'fetch'}
WRITE_WORDS = re.compile(r'\b(insert|update|delete|merge|truncate|drop|alter|create|grant|revoke|copy|vacuum|'
                         r'reindex|cluster|refresh|lock|call|do|comment|security|import|begin|commit|rollback|'
                         r'set|reset|discard|listen|notify|prepare|execute|savepoint|release)\b')


class QueryError(Exception):
    """Postgres refused a statement; carries what it said."""

    def __init__(self, error):
        super().__init__(str(error))
        self.code = getattr(error, 'code', None)
        self.detail = getattr(error, 'detail', None)
        self.hint = getattr(error, 'hint', None)
        self.position = getattr(error, 'position', None)

    def payload(self):
        return {'error': str(self), 'code': self.code, 'detail': self.detail, 'hint': self.hint,
                'position': self.position}


def strip_sql(sql):
    """The statement with its comments and quoted text blanked, for reading its words."""
    out = []
    index = 0
    length = len(sql)
    while index < length:
        char = sql[index]
        pair = sql[index:index + 2]
        if pair == '--':
            end = sql.find('\n', index)
            index = length if end < 0 else end
        elif pair == '/*':
            end = sql.find('*/', index + 2)
            index = length if end < 0 else end + 2
            out.append(' ')
        elif char in ("'", '"'):
            end = index + 1
            while end < length:
                if sql[end] == char and sql[end + 1:end + 2] == char:
                    end += 2
                    continue
                if sql[end] == char:
                    break
                end += 1
            out.append(" '' " if char == "'" else ' "x" ')
            index = end + 1
        elif char == '$':
            match = re.match(r'\$[A-Za-z_]*\$', sql[index:])
            if match:
                end = sql.find(match.group(0), index + len(match.group(0)))
                index = length if end < 0 else end + len(match.group(0))
                out.append(" '' ")
            else:
                out.append(char)
                index += 1
        else:
            out.append(char)
            index += 1
    return ''.join(out)


def changes_data(sql):
    """Whether a statement may change something. Anything that does not plainly
    read only counts, so a Production connection asks first."""
    words = strip_sql(sql).lower()
    statements = [part.strip() for part in words.split(';') if part.strip()]
    for statement in statements:
        first = statement.split(None, 1)[0]
        if first not in READ_ONLY_WORDS or WRITE_WORDS.search(statement):
            if first == 'explain' and not re.search(r'\banaly[sz]e\b', statement) and not WRITE_WORDS.search(statement):
                continue
            return True
    return False


def clip(rows):
    """Rows with very long values cut short, so a page never carries megabytes."""
    clipped = False
    out = []
    for row in rows:
        kept = []
        for value in row:
            if isinstance(value, str) and len(value) > CELL_MAX:
                value = value[:CELL_MAX]
                clipped = True
            kept.append(value)
        out.append(kept)
    return out, clipped


def qualified(schema, table):
    return '%s.%s' % (pg_wire.quote_ident(schema), pg_wire.quote_ident(table))


class Session:
    def __init__(self, connection, server_version):
        self.connection = connection
        self.server_version = server_version
        self.lock = threading.Lock()
        self.used = time.monotonic()
        self.types = {}

    def close(self):
        try:
            self.connection.close()
        except OSError:
            pass

    def _call(self, work):
        with self.lock:
            self.used = time.monotonic()
            try:
                return work(self.connection)
            except pg_wire.PgError as error:
                if self.connection.closed:
                    raise ConnectionError(str(error)) from None
                raise QueryError(error) from None
            finally:
                self.used = time.monotonic()

    @property
    def in_transaction(self):
        return self.connection.transaction_status != 'I'

    def run(self, sql, *, max_rows=None, timeout=None):
        return self._call(lambda connection: connection.query(sql, max_rows=max_rows, timeout=timeout))

    def read_only(self, sql, *, max_rows=None, timeout=BROWSE_TIMEOUT):
        """The result of one statement run inside a read-only transaction that is always rolled back."""
        def work(connection):
            if connection.transaction_status != 'I':
                raise pg_wire.PgError(fields={
                    'code': OPEN_TRANSACTION,
                    'message': 'This connection has a transaction open from your SQL. '
                               'Run commit or rollback in SQL first.'})
            connection.query('begin transaction read only', timeout=timeout)
            try:
                return [connection.execute(sql, max_rows=max_rows, timeout=timeout)]
            finally:
                if not connection.closed and connection.transaction_status != 'I':
                    connection.query('rollback', timeout=BROWSE_TIMEOUT)
        return self._call(work)

    def type_names(self, columns):
        """Fills in the names of types Postgres added beyond the built-in ones."""
        unknown = sorted({column.type_oid for column in columns
                          if not column.type_name and column.type_oid not in self.types})
        if unknown:
            rows = self.run('select oid, format_type(oid, null) from pg_type where oid in (%s)'
                            % ','.join(str(int(oid)) for oid in unknown))[0].rows
            self.types.update({int(oid): name for oid, name in rows})
        return [column.type_name or self.types.get(column.type_oid) or str(column.type_oid) for column in columns]

    def result_payload(self, result, limit):
        rows, clipped = clip(result.rows)
        return {
            'columns': [{'name': column.name, 'type': name}
                        for column, name in zip(result.columns, self.type_names(result.columns))],
            'rows': rows, 'command': result.command, 'rowCount': result.row_count,
            'truncated': bool(result.truncated), 'limit': limit, 'clipped': clipped,
        }


class Sessions:
    def __init__(self, connect=None, clock=time.monotonic):
        self.connect = connect or pg_wire.connect
        self.clock = clock
        self.lock = threading.Lock()
        self.open = {}

    def session(self, key, params, password):
        with self.lock:
            session = self.open.get(key)
            if session and not session.connection.closed:
                session.used = self.clock()
                return session
        connection = self.connect(host=params['host'], port=params['port'], user=params['user'], password=password,
                                  database=params['database'], sslmode=params.get('sslmode') or 'prefer')
        session = Session(connection, connection.server_version)
        with self.lock:
            older = self.open.get(key)
            if older and not older.connection.closed:
                # Another request connected first and may be using it: keep that one.
                older.used = self.clock()
                session, spare, older = older, session, None
            else:
                self.open[key] = session
                spare = None
        for extra in (older, spare):
            if extra:
                extra.close()
        return session

    def forget(self, key):
        with self.lock:
            session = self.open.pop(key, None)
        if session:
            session.close()

    def cancel(self, key):
        with self.lock:
            session = self.open.get(key)
        if session is None:
            return False
        session.connection.cancel()
        return True

    def tidy(self):
        now = self.clock()
        with self.lock:
            idle = [key for key, session in self.open.items()
                    if not session.lock.locked() and now - session.used > IDLE_SECONDS]
            sessions = [self.open.pop(key) for key in idle]
        for session in sessions:
            session.close()

    def close_all(self):
        with self.lock:
            sessions = list(self.open.values())
            self.open.clear()
        for session in sessions:
            session.close()


def test(connect, params, password):
    """Connects once and reports how it went, in the words the screen shows."""
    started = time.monotonic()
    try:
        with connect(host=params['host'], port=params['port'], user=params['user'], password=password,
                     database=params['database'], sslmode=params.get('sslmode') or 'prefer', timeout=8) as connection:
            version = connection.server_version
    except pg_wire.PgError as error:
        return {'ok': False, 'error': str(error), 'code': error.code,
                'needsPassword': bool(getattr(error, 'needs_password', False) or error.code == '28P01')}
    except OSError as error:
        return {'ok': False, 'error': str(error) or 'Could not connect.', 'code': None, 'needsPassword': False}
    return {'ok': True, 'serverVersion': version.split(' ')[0], 'ms': round((time.monotonic() - started) * 1000)}


def tables(session):
    rows = session.read_only(TABLES_SQL)[0].rows
    kinds = {'r': 'table', 'p': 'table', 'v': 'view', 'm': 'materialized view', 'f': 'foreign table'}
    return [{'schema': schema, 'name': name, 'kind': kinds.get(kind, 'table'),
             'estimate': int(estimate) if estimate is not None else None}
            for schema, name, kind, estimate in rows]


def _columns(session, target):
    return session.read_only(COLUMNS_SQL % pg_wire.quote_literal(target))[0].rows


def rows(session, schema, table, *, where='', order=None, descending=False, page=0):
    """One page of a table's rows, sorted by a column or by its primary key."""
    target = qualified(schema, table)
    columns = _columns(session, target)
    names = [row[0] for row in columns]
    keys = [row[0] for row in columns if row[4] == 't']
    if order and order not in names:
        raise QueryError(ValueError('That table has no column named %s.' % order))
    sort = [order] if order else keys
    direction = ' desc' if descending else ''
    sql = 'select * from %s' % target
    if where.strip():
        sql += '\nwhere %s' % where.strip().rstrip(';')
    if sort:
        sql += '\norder by %s' % ', '.join(pg_wire.quote_ident(name) + direction for name in sort)
    page = max(0, int(page))
    sql += '\nlimit %d offset %d' % (PAGE_ROWS + 1, page * PAGE_ROWS)
    result = session.read_only(sql)[0]
    more = len(result.rows) > PAGE_ROWS
    result.rows = result.rows[:PAGE_ROWS]
    estimate = session.read_only(ESTIMATE_SQL % pg_wire.quote_literal(target))[0].rows[0][0]
    payload = session.result_payload(result, PAGE_ROWS)
    types = {row[0]: row[1] for row in columns}
    for column in payload['columns']:
        column['type'] = types.get(column['name'], column['type'])
    return {**payload, 'page': page, 'pageRows': PAGE_ROWS, 'more': more, 'sortedBy': sort,
            'descending': descending, 'estimate': int(estimate) if estimate is not None else None}


def structure(session, schema, table):
    target = qualified(schema, table)
    literal = pg_wire.quote_literal(target)
    return {
        'columns': [{'name': name, 'type': kind, 'nullable': nullable == 't', 'default': default,
                     'primaryKey': key == 't'} for name, kind, nullable, default, key in _columns(session, target)],
        'indexes': [{'name': name, 'definition': definition}
                    for name, definition in session.read_only(INDEXES_SQL % literal)[0].rows],
        'constraints': [{'name': name, 'definition': definition}
                        for name, definition in session.read_only(CONSTRAINTS_SQL % literal)[0].rows],
    }


def run_sql(session, sql, *, production=False, confirmed=False):
    """Runs what someone typed. On Production it runs read-only unless they confirmed."""
    started = time.monotonic()
    if production and not confirmed:
        if changes_data(sql) or session.in_transaction:
            return {'needsConfirm': True}
        try:
            results = session.read_only(sql, max_rows=SQL_ROWS, timeout=None)
        except QueryError as error:
            if error.code == READ_ONLY_REFUSED or (
                    error.code == SYNTAX_ERROR and 'multiple commands' in str(error)):
                return {'needsConfirm': True}
            raise
    else:
        results = session.run(sql, max_rows=SQL_ROWS)
    ms = round((time.monotonic() - started) * 1000)
    return {'results': [session.result_payload(result, SQL_ROWS) for result in results], 'ms': ms,
            'inTransaction': session.in_transaction}
