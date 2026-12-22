"""What quick start finds: the Postgres databases this Mac can reach without
being told where they are.

Four places are looked at, at the same time and each with a short timeout:
databases other plugins offer (a company plugin can offer its app's local
databases), Postgres servers listening on this Mac (a Unix socket in /tmp or a
port from 5432 to 5439), Docker containers running a Postgres image, and each
`DATABASE_URL` in the `.env` files of Orc's projects.

A found database keeps where its password lives, never the password itself
in what the browser sees. A server on this Mac and a Docker container are
tried at once, with the password Docker was given. A project's `.env`
password is read only when someone tests or opens that database, so a scan
never sends it anywhere.
"""
import concurrent.futures
import getpass
import glob
import hashlib
import json
import os
import re
import shutil
import socket
import subprocess

from . import pg_wire

SOCKET_DIRS = ('/tmp', '/var/run/postgresql')
PORTS = range(5432, 5440)
ENV_FILES = ('.env', '.env.local', '.env.development', '.env.development.local')
ENV_KEY = re.compile(r'^\s*(?:export\s+)?((?:[A-Z][A-Z0-9_]*_)?DATABASE_URL)\s*=\s*(.*?)\s*$')
SCAN_TIMEOUT = 2.5
DOCKER_TIMEOUT = 4
LOCAL_HOSTS = ('localhost', '127.0.0.1', '::1', '')
GROUPS = {'local': 'Running on this computer', 'project': 'Named in your projects'}


def address(host, port):
    """How a connection's server reads on screen: a socket directory is this Mac."""
    shown = 'localhost' if not host or host.startswith('/') else host
    if ':' in shown and not shown.startswith('['):
        shown = '[%s]' % shown
    return '%s:%s' % (shown, port)


def is_local(host):
    return not host or host.startswith('/') or host in LOCAL_HOSTS


def _id(*parts):
    return hashlib.sha256('\0'.join(str(part) for part in parts).encode()).hexdigest()[:16]


def server_label(version_text, server_version):
    major = (server_version or '').split('.')[0].split(' ')[0]
    if 'Homebrew' in (version_text or ''):
        return 'Homebrew PostgreSQL %s' % major
    if 'Postgres.app' in (version_text or ''):
        return 'Postgres.app %s' % major
    return 'PostgreSQL %s' % (server_version or '').split(' ')[0]


def read_env(path):
    """{key: value} for the DATABASE_URL lines of one .env file."""
    found = {}
    try:
        with open(path, encoding='utf-8', errors='replace') as handle:
            lines = handle.read(256 * 1024).splitlines()
    except OSError:
        return found
    for line in lines:
        match = ENV_KEY.match(line)
        if not match:
            continue
        value = match.group(2)
        if value[:1] in ('"', "'") and value[-1:] == value[:1] and len(value) > 1:
            value = value[1:-1]
        else:
            value = value.split(' #', 1)[0].strip()
        if value.startswith(('postgres://', 'postgresql://')):
            found[match.group(1)] = value
    return found


def env_password(path, key):
    url = read_env(path).get(key)
    if not url:
        return None
    try:
        return pg_wire.parse_dsn(url).get('password')
    except ValueError:
        return None


class Scanner:
    def __init__(self, *, connect=None, run=None, sockets=None, port_open=None, projects=None, offers=None,
                 user=None, which=None):
        self.connect = connect or pg_wire.connect
        self.run = run or subprocess.run
        self.sockets = sockets or self._sockets
        self.port_open = port_open or self._port_open
        self.projects = projects or (lambda: [])
        self.offers = offers or (lambda: [])
        self.user = user or getpass.getuser()
        self.which = which or shutil.which

    # -- where to look --

    @staticmethod
    def _sockets():
        found = []
        for folder in SOCKET_DIRS:
            for path in sorted(glob.glob(os.path.join(folder, '.s.PGSQL.*'))):
                suffix = path.rsplit('.', 1)[-1]
                if suffix.isdigit():
                    found.append((folder, int(suffix)))
        return found

    @staticmethod
    def _port_open(port):
        try:
            with socket.create_connection(('127.0.0.1', port), timeout=0.4):
                return True
        except OSError:
            return False

    # -- trying a database --

    def attempt(self, params, password=None):
        """('ready', facts) or (a status, the reason) for one database."""
        try:
            with self.connect(host=params['host'], port=params['port'], user=params['user'], password=password,
                              database=params['database'], sslmode=params.get('sslmode') or 'prefer',
                              timeout=SCAN_TIMEOUT):
                return 'ready', ''
        except pg_wire.PgError as error:
            if getattr(error, 'needs_password', False) or error.code == '28P01':
                return 'needs-password', str(error)
            return 'failed', str(error)
        except OSError as error:
            return 'failed', str(error) or 'Could not connect.'

    def _server(self, host, port):
        """Every database on one server this Mac runs, signed in as this Mac's user."""
        base = {'group': 'local', 'host': host, 'port': port, 'user': self.user, 'sslmode': 'prefer', 'kind': 'local'}
        try:
            with self.connect(host=host, port=port, user=self.user, password=None, database='postgres',
                              timeout=SCAN_TIMEOUT) as connection:
                version = connection.query('select version()')[0].rows[0][0]
                names = [row[0] for row in connection.query(
                    'select datname from pg_database where not datistemplate and datallowconn order by 1')[0].rows]
                label = server_label(version, connection.server_version)
        except pg_wire.PgError as error:
            needs = getattr(error, 'needs_password', False) or error.code == '28P01'
            if error.code == '3D000':
                return []
            return [{**base, 'id': _id('server', host, port), 'database': 'postgres', 'name': 'postgres',
                     'detail': 'A Postgres server', 'status': 'needs-password' if needs else 'failed',
                     'message': str(error)}]
        except OSError:
            return []
        if len(names) > 1:
            names = [name for name in names if name != 'postgres']
        return [{**base, 'id': _id('server', host, port, name), 'database': name, 'name': name,
                 'detail': label, 'status': 'ready', 'message': ''} for name in names]

    def local_servers(self, taken_ports):
        jobs = []
        seen = set()
        for folder, port in self.sockets():
            if port not in seen:
                seen.add(port)
                jobs.append((folder, port))
        for port in PORTS:
            if port not in seen and port not in taken_ports and self.port_open(port):
                seen.add(port)
                jobs.append(('127.0.0.1', port))
        return jobs

    def docker(self):
        """Running containers with a Postgres image, and what each was given."""
        if not self.which('docker'):
            return []
        try:
            listed = self.run(['docker', 'ps', '--format', '{{.ID}}'], capture_output=True, text=True,
                              timeout=DOCKER_TIMEOUT)
        except (OSError, subprocess.SubprocessError):
            return []
        ids = [line.strip() for line in (listed.stdout or '').splitlines() if line.strip()]
        if listed.returncode != 0 or not ids:
            return []
        try:
            inspected = self.run(['docker', 'inspect', *ids], capture_output=True, text=True, timeout=DOCKER_TIMEOUT)
            containers = json.loads(inspected.stdout or '[]')
        except (OSError, subprocess.SubprocessError, ValueError):
            return []
        found = []
        for container in containers if isinstance(containers, list) else []:
            config = container.get('Config') or {}
            image = str(config.get('Image') or '')
            ports = ((container.get('NetworkSettings') or {}).get('Ports') or {}).get('5432/tcp') or []
            if not ports or not any(word in image.lower() for word in ('postgres', 'postgis', 'timescale', 'pgvector')):
                continue
            host_port = next((item.get('HostPort') for item in ports if item.get('HostPort')), None)
            if not host_port or not str(host_port).isdigit():
                continue
            env = dict(item.split('=', 1) for item in config.get('Env') or [] if '=' in item)
            name = str(container.get('Name') or '').lstrip('/') or container.get('Id', '')[:12]
            user = env.get('POSTGRES_USER') or 'postgres'
            found.append({'container': name, 'image': image, 'port': int(host_port), 'user': user,
                          'database': env.get('POSTGRES_DB') or user, 'password': env.get('POSTGRES_PASSWORD') or None})
        return found

    def docker_password(self, container):
        return next((item['password'] for item in self.docker() if item['container'] == container), None)

    def _docker_entry(self, item):
        params = {'host': '127.0.0.1', 'port': item['port'], 'user': item['user'], 'database': item['database'],
                  'sslmode': 'prefer'}
        status, result = self.attempt(params, item['password'])
        return {**params, 'group': 'local', 'kind': 'local', 'id': _id('docker', item['container']),
                'name': item['database'], 'detail': 'Docker container %s' % item['container'],
                'status': status, 'message': '' if status == 'ready' else result,
                'passwordFrom': {'type': 'docker', 'container': item['container']} if item['password'] else None}

    def project_databases(self):
        found = []
        for root in self.projects():
            for name in ENV_FILES:
                path = os.path.join(root, name)
                for key, url in read_env(path).items():
                    try:
                        params = pg_wire.parse_dsn(url)
                    except ValueError:
                        continue
                    if not params.get('database') or not params.get('host'):
                        continue
                    shown = path.replace(os.path.expanduser('~'), '~', 1)
                    found.append({
                        'group': 'project', 'kind': 'local' if is_local(params['host']) else 'production',
                        'id': _id('env', path, key), 'host': params['host'], 'port': params.get('port') or 5432,
                        'user': params.get('user') or self.user, 'database': params['database'],
                        'sslmode': params.get('sslmode') or 'prefer', 'name': params['database'],
                        'detail': '%s in %s' % (key, shown), 'status': 'not-tested', 'message': '',
                        'passwordFrom': {'type': 'env', 'path': path, 'key': key} if params.get('password') else None,
                    })
        return found

    def _offer_entry(self, offer):
        params = {'host': offer['host'], 'port': offer['port'], 'user': offer['user'], 'database': offer['database'],
                  'sslmode': offer.get('sslmode') or 'prefer'}
        status, result = self.attempt(params, offer.get('password'))
        return {**params, 'group': 'plugin', 'groupLabel': offer['group'], 'groupSource': offer['source'],
                'kind': offer.get('kind') or 'local', 'id': offer['id'], 'name': offer.get('name') or offer['database'],
                'detail': offer.get('detail') or '', 'status': status, 'message': '' if status == 'ready' else result,
                'passwordFrom': {'type': 'plugin', 'offer': offer['id']} if offer.get('password') else None}

    # -- the whole scan --

    def scan(self):
        offers = [offer for offer in self.offers() if isinstance(offer, dict)]
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
            docker_job = pool.submit(self.docker)
            offer_jobs = [pool.submit(self._offer_entry, offer) for offer in offers]
            project_job = pool.submit(self.project_databases)
            containers = docker_job.result()
            docker_jobs = [pool.submit(self._docker_entry, item) for item in containers]
            server_jobs = [pool.submit(self._server, host, port)
                           for host, port in self.local_servers({item['port'] for item in containers})]
            offered = [job.result() for job in offer_jobs]
            local = [entry for job in server_jobs for entry in job.result()]
            local += [job.result() for job in docker_jobs]
            projects = project_job.result()
        claimed = {(entry['port'], entry['database']) for entry in offered if is_local(entry['host'])}
        local = [entry for entry in local if (entry['port'], entry['database']) not in claimed]
        return offered + local + projects


def public(entry):
    """A found database as the browser sees it: where its password is, never the password."""
    shown = {key: value for key, value in entry.items() if key != 'passwordFrom'}
    shown['address'] = address(entry['host'], entry['port'])
    shown['groupLabel'] = entry.get('groupLabel') or GROUPS.get(entry['group'], '')
    shown['hasFoundPassword'] = bool(entry.get('passwordFrom'))
    return shown
