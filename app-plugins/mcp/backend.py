"""MCP server plugin backend: local client setup, the LAN listener and what Settings shows of both networks."""
import http.client
from ipaddress import ip_address
import json
import os
from pathlib import Path
import re
import socket
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time

from . import mcp_grants

LAN_PORT = 4174
HOST_ONLY = 'Manage MCP server in Orc on the host machine.'


def _detect_lan_ip():
    """Return this Mac's active private IPv4 LAN address, or raise ValueError."""
    for target in (('10.255.255.255', 1), ('192.0.2.1', 1)):
        try:
            with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
                probe.connect(target)
                candidate = probe.getsockname()[0]
            addr = ip_address(candidate)
            if addr.version == 4 and addr.is_private and not addr.is_loopback and not addr.is_link_local:
                return candidate
        except OSError:
            pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            candidate = info[4][0]
            addr = ip_address(candidate)
            if addr.version == 4 and addr.is_private and not addr.is_loopback and not addr.is_link_local:
                return candidate
    except OSError:
        pass
    raise ValueError('Connect to a local network (Wi-Fi or Ethernet) first, then retry.')


class Service:
    def __init__(self, context):
        self.context = context
        self.lock = threading.RLock()
        self.process = None
        self.lan_process = None
        self.lan_host = None
        self.lan_error = None
        self.closed = False
        state = self.state_dir()
        self.network_path = state / 'network.json'
        if context.get('owns_native_app') is not True or not context.get('allow_network'):
            return
        if callable(context.get('is_enabled')) and not context['is_enabled']():
            return
        state.mkdir(mode=0o700, parents=True, exist_ok=True)
        if not (state / 'venv/bin/python').is_file():
            descriptor = os.open(state / 'setup.log', os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
            with os.fdopen(descriptor, 'w') as log:
                self.process = subprocess.Popen(
                    [str(Path(context['root']) / 'orc-mcp'), 'setup', '--clients', 'auto'],
                    stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
        if self._lan_enabled():
            threading.Thread(target=self._restore_lan, name='mcp-lan-restore', daemon=True).start()

    def state_dir(self):
        config = self.context.get('config_dir')
        base = Path(config()) if callable(config) else Path(self.context['home']) / '.orc'
        return base / 'mcp'

    def _lan_enabled(self):
        try:
            data = json.loads(self.network_path.read_text())
        except (OSError, ValueError):
            return False
        # An older Orc could save Connect here as the one network in use.
        return isinstance(data, dict) and data.get('mode') == 'lan' and data.get('enabled') is True

    def _save_lan(self, enabled):
        self.network_path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        fd, tmp = tempfile.mkstemp(dir=str(self.network_path.parent), prefix='.network-', suffix='.tmp')
        try:
            with os.fdopen(fd, 'w') as handle:
                json.dump({'mode': 'lan', 'enabled': enabled}, handle, indent=2)
                handle.write('\n')
            os.chmod(tmp, 0o600)
            os.replace(tmp, self.network_path)
        finally:
            if os.path.exists(tmp):
                os.unlink(tmp)

    def _restore_lan(self):
        try:
            self._start_lan()
        except ValueError as exc:
            self.lan_error = str(exc)

    def _cli_command(self, *args, state_dir=None):
        command = self.context.get('plugin_command')
        cli = command('orc-mcp') if callable(command) else None
        if cli is None:
            cli = Path(self.context['root']) / 'orc-mcp'
        state = self.state_dir()
        python = state / 'venv/bin/python'
        exe = str(python) if python.is_file() else sys.executable
        target_state = state_dir or (state / 'lan')
        return [exe, str(cli), *args, '--state-dir', str(target_state)]

    def _lan_running(self):
        return self.lan_process is not None and self.lan_process.poll() is None

    def _start_lan(self):
        with self.lock:
            if self.closed:
                raise ValueError('MCP server is turning off; turn the plugin on again to retry.')
            if self._lan_running():
                return
            lan_ip = _detect_lan_ip()
            with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
                try:
                    probe.bind((lan_ip, LAN_PORT))
                except OSError as exc:
                    raise ValueError('Could not start LAN MCP server on port %d: %s' % (LAN_PORT, exc)) from exc
            orc_port = self.context.get('orc_port', 4173)
            state = self.state_dir()
            origin = 'http://%s:%d' % (lan_ip, LAN_PORT)
            with tempfile.TemporaryFile() as errors:
                self.lan_process = subprocess.Popen(
                    self._cli_command(
                        'http', '--lan', '--host', lan_ip, '--port', str(LAN_PORT),
                        '--public-url', origin, '--managed',
                        '--orc-port', str(orc_port),
                        '--bridge-token-file', str(state / 'bridge-token'),
                        state_dir=state / 'lan',
                    ),
                    stdin=subprocess.PIPE, stdout=errors, stderr=errors)
                self.lan_host = lan_ip
                for _ in range(50):
                    if self.lan_process.poll() is not None:
                        break
                    connection = http.client.HTTPConnection(lan_ip, LAN_PORT, timeout=0.2)
                    try:
                        connection.request('GET', '/.well-known/oauth-authorization-server',
                                           headers={'Host': '%s:%d' % (lan_ip, LAN_PORT)})
                        response = connection.getresponse()
                        data = json.loads(response.read(65536))
                        if response.status == 200 and data.get('issuer') == origin + '/':
                            time.sleep(0.1)
                            if self.lan_process.poll() is None:
                                self.lan_error = None
                                return
                    except (OSError, ValueError, http.client.HTTPException):
                        pass
                    finally:
                        connection.close()
                    time.sleep(0.1)
                self._stop_lan()
                errors.seek(0)
                detail = errors.read().decode('utf-8', 'replace')[-1800:].strip()
                raise ValueError('LAN MCP server could not start. Run orc-mcp setup if dependencies are missing.'
                                 + (' ' + detail if detail else ''))

    def _stop_lan(self):
        with self.lock:
            proc, self.lan_process = self.lan_process, None
            self.lan_host = None
            if proc:
                try:
                    if proc.stdin:
                        proc.stdin.close()
                except OSError:
                    pass
                try:
                    proc.wait(timeout=3)
                except subprocess.TimeoutExpired:
                    proc.terminate()
                    try:
                        proc.wait(timeout=3)
                    except subprocess.TimeoutExpired:
                        proc.kill()
                        proc.wait()

    def _connect_service(self):
        getter = self.context.get('connect_service')
        return getter() if callable(getter) else None

    def _lan_owner_code(self):
        state = self.state_dir()
        try:
            result = subprocess.run(
                self._cli_command('auth', 'code', state_dir=state / 'lan'),
                capture_output=True, text=True, stdin=subprocess.DEVNULL, timeout=20)
        except (OSError, subprocess.TimeoutExpired) as exc:
            raise ValueError('Could not create an owner code: ' + str(exc)) from exc
        code = result.stdout.strip()
        if result.returncode or not re.fullmatch(r'[A-Za-z0-9_-]+', code):
            raise ValueError((result.stderr.strip() or 'Could not create an owner code.')[-1800:])
        return code

    def status(self):
        lan_host = self.lan_host
        if not lan_host:
            try:
                lan_host = _detect_lan_ip()
            except ValueError:
                lan_host = None
        service = self._connect_service()
        connect = service.status() if service else {}
        mcp = connect.get('mcp') or {}
        return {
            'eligible': True,
            'lan': {
                'enabled': self._lan_enabled(),
                'running': self._lan_running(),
                'available': bool(lan_host),
                'url': 'http://%s:%d/mcp' % (lan_host, LAN_PORT) if lan_host else None,
                'error': self.lan_error,
            },
            'connect': {
                'enabled': bool(mcp.get('enabled')),
                'running': bool(mcp.get('running')),
                'available': bool(connect.get('connected')),
                'installing': self._installing(),
                'url': mcp.get('url'),
                'error': mcp.get('error'),
            },
        }

    def set_lan(self, enabled):
        self._save_lan(enabled)
        self.lan_error = None
        if not enabled:
            self._stop_lan()
            return
        try:
            self._start_lan()
        except ValueError as exc:
            self.lan_error = str(exc)
            raise

    def set_connect(self, enabled):
        service = self._connect_service()
        if service is None:
            raise ValueError('Connect this computer in Account & devices first.')
        if enabled:
            service.mcp_enable()
        else:
            service.mcp_disable()

    def _installing(self):
        return self.process is not None and self.process.poll() is None

    def clients(self, action='', body=None):
        service = self._connect_service()
        status = service.status() if service else {}
        host = status.get('host') or ''
        if not re.fullmatch(r'mcp-[a-z0-9-]+[.]orc[.]tools', host):
            raise ValueError('Connect this computer first.')
        if action == 'pair':
            if not status.get('connected'):
                raise ValueError('Reconnect this computer first.')
            if self._installing():
                return {'installing': True}
            if not status['mcp']['running']:
                self.set_connect(True)
                status = service.status()
        running = status['mcp']['running']
        path = self._grants(host)
        if action and action != 'revoke' and not running:
            raise ValueError('Turn on Private MCP first.')
        if not path.is_file() and not action:
            return {'pending': [], 'clients': [], 'until': 0}
        result = mcp_grants.manage(path, 'https://' + host + '/mcp', action, body)
        if not running:
            result.update(pending=[], until=0)
        else:
            result['url'] = status['mcp']['url']
        return result

    def _grants(self, host=None):
        """The OAuth store of one network: a Connect host's, or the LAN's."""
        return self.state_dir() / ('connect/' + host if host else 'lan') / 'oauth.sqlite3'

    def owner_code(self, channel=None):
        service = self._connect_service()
        connect = service.status() if service else {}
        running = {}
        if (connect.get('mcp') or {}).get('running'):
            running['connect'] = self._grants(connect['host'])
        if self._lan_running():
            running['lan'] = self._grants()
        if channel is None and running:
            # A code works on one network, so follow the consent page opened last.
            channel = max(running, key=lambda name: mcp_grants.consent_opened(running[name]))
        if channel not in running:
            raise ValueError('Turn on Orc Connect or Local network in MCP server settings first.')
        return service.mcp_owner_code() if channel == 'connect' else self._lan_owner_code()

    def connect_bot_provider(self):
        command = self.context.get('plugin_command')
        cli = command('orc-mcp') if callable(command) else None
        return {
            'id': 'mcp',
            'name': 'MCP server',
            'command': str(cli) if cli else None,
            'installing': self._installing(),
            'setupHint': 'Run orc-mcp setup if dependencies are missing.',
        }

    def handle(self, handler, method, path):
        if path != '/api/mcp-server' and not path.startswith('/api/mcp-server/'):
            return False
        action = path[len('/api/mcp-server/'):] if path.startswith('/api/mcp-server/') else ''
        if not handler._host_owner():
            if method == 'GET' and action == '':
                handler.send_body(json.dumps({'eligible': False, 'error': HOST_ONLY}).encode(), 'application/json')
            else:
                handler.json_error(403, 'manage MCP server in Orc on the host machine', False)
            return True
        try:
            if method == 'GET':
                if action in ('', 'clients'):
                    result = self.clients() if action else self.status()
                    handler.send_body(json.dumps(result).encode(), 'application/json')
                    return True
                handler.send_error(404)
                return True
            if method != 'POST':
                handler.send_error(405)
                return True
            if action in ('pair', 'approve', 'deny', 'revoke'):
                body = handler.read_json_object(4096) or {}
                result = self.clients(action, body)
                handler.send_body(json.dumps(result).encode(), 'application/json')
                return True
            if action in ('connect', 'lan'):
                body = handler.read_json_object(4096) or {}
                if type(body.get('enabled')) is not bool:
                    handler.json_error(400, 'enabled must be true or false', False)
                    return True
                (self.set_connect if action == 'connect' else self.set_lan)(body['enabled'])
                handler.send_body(json.dumps(self.status()).encode(), 'application/json')
                return True
            if action == 'owner-code':
                body = handler.read_json_object(4096) or {}
                handler.send_body(json.dumps({'code': self.owner_code(body.get('channel'))}).encode(), 'application/json')
                return True
            handler.send_error(404)
            return True
        except (ValueError, OSError, sqlite3.Error) as exc:
            handler.json_error(409, str(exc), False)
            return True

    def close(self):
        with self.lock:
            self.closed = True
        self._stop_lan()
        return True

    def deactivate(self):
        with self.lock:
            self.closed = True
        self._stop_lan()
        return self.process is None or self.process.poll() is not None


def activate(context):
    return Service(context)
