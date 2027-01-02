"""Orc's adapter to the pinned pg8000 core, loaded on the first connect.

The DB-API cursor combines results and can switch to simple queries when
there are no parameters. Use the two explicit execution paths instead.
"""
import socket
import ssl
import struct
import threading
from contextlib import suppress

import bundled_python

from .pg_wire import Column, PgConnectError, PgError, Result, SSL_MODES, TYPE_NAMES

core = bundled_python.load('pg8000.core')
scramp = bundled_python.load('scramp.core')
SSL_REQUEST_CODE = 80877103
CANCEL_REQUEST_CODE = 80877102
ERROR_FIELDS = {'S': 'severity', 'M': 'message', 'C': 'code', 'D': 'detail', 'H': 'hint', 'P': 'position'}
AUTH_METHODS = {2: 'Kerberos V5', 6: 'SCM credentials', 7: 'GSSAPI', 8: 'GSSAPI', 9: 'SSPI'}


class Connection(core.CoreConnection):
    def __init__(self, host, port, user, password, database, sslmode, timeout, application_name):
        if sslmode not in SSL_MODES:
            raise PgConnectError(f'unknown sslmode {sslmode!r}')
        unix = host.startswith('/')
        label = f'{host}/.s.PGSQL.{port}' if unix else f'{host}:{port}'
        self.closed = False
        self._timeout = timeout
        self._lock = threading.Lock()
        sock = None
        try:
            if unix:
                sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
                sock.settimeout(timeout)
                sock.connect(label)
            else:
                sock = socket.create_connection((host, port), timeout=timeout)
            self._cancel_target = sock.family, sock.getpeername()
            if not unix and sslmode not in ('disable', 'allow'):
                # pg8000's optional SSL accepts *any* non-S reply as plaintext.
                # Only an explicit N may fall back, and only for prefer.
                sock.sendall(struct.pack('!ii', 8, SSL_REQUEST_CODE))
                answer = sock.recv(1)
                if answer == b'S':
                    context = ssl.create_default_context()
                    context.check_hostname = sslmode == 'verify-full'
                    if sslmode in ('prefer', 'require'):
                        context.verify_mode = ssl.CERT_NONE
                    sock = context.wrap_socket(sock, server_hostname=host)
                elif answer != b'N':
                    raise PgConnectError(f'{label} gave an unexpected answer to the SSL request')
                elif sslmode != 'prefer':
                    raise PgConnectError(f'{label} does not support SSL, but sslmode is {sslmode}')
            super().__init__(user, database=database, password=password, sock=sock, ssl_context=False,
                             application_name=application_name, startup_params={'client_encoding': 'UTF8'})
            sock.settimeout(None)
        except BaseException as error:
            if sock is not None:
                sock.close()
            if isinstance(error, PgError) or not isinstance(error, Exception):
                raise
            if isinstance(error, ssl.SSLError):
                raise PgConnectError(f'SSL with {label} failed: {error}') from error
            if not isinstance(error, (OSError, core.InterfaceError, scramp.ScramException)):
                raise PgConnectError(f'could not connect to {label}: invalid server response') from error
            reason = {ConnectionRefusedError: 'connection refused', FileNotFoundError: 'no server socket there',
                      socket.gaierror: 'unknown host', TimeoutError: 'timed out'}.get(type(error), str(error))
            raise PgConnectError(f'could not connect to {label}: {reason}') from error
        finally:
            # pg8000 otherwise retains the password and SCRAM client until close.
            self.password = self.auth = None
        self.pg_types.clear()  # Fall back to text for every OID, including JSON and arrays.
        self.server_version = self.parameter_statuses.get('server_version', '')
        self.backend_pid = core.i_unpack(self._backend_key_data)[0] if self._backend_key_data else None

    def handle_AUTHENTICATION_REQUEST(self, data, context):
        code = core.i_unpack(data)[0]
        if code in (3, 5, 10) and not self.password:
            raise PgConnectError('the server needs a password', needs_password=True)
        if code in AUTH_METHODS:
            raise PgConnectError(f'the server asked for {AUTH_METHODS[code]} authentication, which Orc does not support')
        if code == 10:
            if isinstance(self._usock, ssl.SSLSocket):
                self.channel_binding = 'tls-server-end-point', self._usock
            # PostgreSQL uses the original UTF-8 bytes when SASLprep rejects
            # a password or maps it to nothing. scramp only needs the password
            # for the next challenge, after it sends the client-first message.
            try:
                prepared = scramp.saslprep(self.password.decode('utf8'))
            except scramp.ScramException:
                prepared = ''
            if not prepared:
                raw, self.password = self.password, b''
                super().handle_AUTHENTICATION_REQUEST(data, context)
                self.auth.password = raw
                return
        super().handle_AUTHENTICATION_REQUEST(data, context)

    def handle_ERROR_RESPONSE(self, data, context):
        super().handle_ERROR_RESPONSE(data, context)
        fields = context.error.args[0]
        error = PgConnectError if context.statement is None else PgError
        context.error = error(fields={ERROR_FIELDS.get(k, k): v for k, v in fields.items()})

    def handle_READY_FOR_QUERY(self, data, context):
        super().handle_READY_FOR_QUERY(data, context)
        # Core resets its internal status after startup. Keep the server's answer.
        self.transaction_status = data.decode('ascii')

    def handle_DATA_ROW(self, data, context):
        if self._limit is not None and len(context.rows) >= self._limit:
            self._truncated = True
        else:
            super().handle_DATA_ROW(data, context)

    def handle_COMMAND_COMPLETE(self, data, context):
        # A simple query can return several independent result sets. Drain
        # excess rows but keep the full count from each server command tag.
        columns = [Column(c['name'], c['type_oid'], TYPE_NAMES.get(c['type_oid']),
                          c['table_oid'], c['column_attrnum']) for c in context.columns or ()]
        tag = data[:-1].decode('utf8', 'replace')
        last = tag.rsplit(' ', 1)[-1]
        self._results.append(Result(columns, context.rows or [], tag, int(last) if last.isdigit() else None,
                                    self._truncated))
        context.columns = context.rows = None
        self._truncated = False

    def handle_COPY_IN_RESPONSE(self, data, context):
        self._send_message(b'f', b'COPY FROM STDIN is not supported here\0')
        self._sock.flush()

    def handle_COPY_OUT_RESPONSE(self, data, context):
        # The SQL screen shows only the COPY tag, never file contents.
        context.stream_write = lambda chunk: None

    def query(self, sql, *, max_rows=None, timeout=None):
        return self._run(self.execute_simple, sql, max_rows, timeout)

    def execute(self, sql, *, max_rows=None, timeout=None):
        """Always Parse, even without parameters. PostgreSQL rejects multiple statements."""
        results = self._run(self.execute_unnamed, sql, max_rows, timeout)
        return results[0] if results else Result()

    def _run(self, execute, sql, limit, timeout):
        if '\0' in sql:
            raise PgError('SQL cannot contain a NUL character')
        with self._lock:
            if self.closed:
                raise PgError('the connection is closed')
            self._results, self._limit, self._truncated = [], limit, False
            timer = None
            try:
                if timeout is not None:
                    # Timing out a buffered socket read poisons pg8000's stream.
                    # Cancel first and allow time to receive ReadyForQuery.
                    self._usock.settimeout(timeout + max(5, timeout))
                    timer = threading.Timer(timeout, self._expire)
                    timer.start()
                execute(sql)
                return self._results
            except PgError:
                raise  # pg8000 has drained the server error through ReadyForQuery.
            except BaseException as error:
                self.close()  # Never reuse a partly read response.
                if not isinstance(error, Exception):
                    raise
                raise PgError(f'lost the connection to the server: {error}') from error
            finally:
                self._results = None
                if timer is not None:
                    timer.cancel()
                    timer.join()  # A late timeout must never cancel the next query.
                    if not self.closed:
                        self._usock.settimeout(None)

    def _expire(self):
        with suppress(PgError):
            self.cancel()

    def cancel(self):
        """pg8000 has no cancel API. Send its backend key to the original peer."""
        if self.closed or not self._backend_key_data:
            return
        family, address = self._cancel_target
        packet = struct.pack('!ii', 8 + len(self._backend_key_data), CANCEL_REQUEST_CODE) + self._backend_key_data
        try:
            with socket.socket(family, socket.SOCK_STREAM) as sock:
                sock.settimeout(self._timeout)
                sock.connect(address)
                sock.sendall(packet)
                with suppress(OSError):
                    sock.recv(1)
        except OSError as error:
            raise PgError(f'could not send the cancel request: {error}') from error

    def close(self):
        if not self.closed:
            self.closed = True
            with suppress(OSError, core.InterfaceError):
                super().close()
