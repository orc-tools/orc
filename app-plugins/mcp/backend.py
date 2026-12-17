"""MCP server plugin backend: manages local client setup and LAN / Tailnet HTTP access."""
import http.client
from ipaddress import ip_address
import json
import os
from pathlib import Path
import re
import socket
import subprocess
import sys
import tempfile
import threading
import time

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
        saved = self._read_network()
        if saved.get('mode') == 'lan' and saved.get('enabled'):
            threading.Thread(target=self._restore_lan, name='mcp-lan-restore', daemon=True).start()

    def state_dir(self):
        config = self.context.get('config_dir')
        base = Path(config()) if callable(config) else Path(self.context['home']) / '.orc'
        return base / 'mcp'

    def _read_network(self):
        try:
            data = json.loads(self.network_path.read_text())
            if isinstance(data, dict):
                return data
        except (OSError, ValueError):
            pass
        return {'mode': 'lan', 'enabled': False}

    def _save_network(self, mode, enabled):
        self.network_path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        fd, tmp = tempfile.mkstemp(dir=str(self.network_path.parent), prefix='.network-', suffix='.tmp')
        try:
            with os.fdopen(fd, 'w') as handle:
                json.dump({'mode': mode, 'enabled': bool(enabled)}, handle, indent=2)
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

    def _tailscale_service(self):
        getter = self.context.get('tailscale_service')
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
        saved = self._read_network()
        lan_running = self._lan_running()
        lan_host = self.lan_host
        if not lan_host:
            try:
                lan_host = _detect_lan_ip()
            except ValueError:
                lan_host = None
        lan_url = ('http://%s:%d/mcp' % (lan_host, LAN_PORT)) if lan_host else None
        lan_enabled = bool(saved.get('enabled') and saved.get('mode') == 'lan')

        ts = self._tailscale_service()
        ts_status = ts.status() if ts and hasattr(ts, 'status') else None
        if isinstance(ts_status, dict):
            ts_mcp = ts_status.get('mcp') or {}
            tailnet = {
                'available': bool(ts_status.get('eligible')),
                'connected': bool(ts_status.get('eligible') and ts_status.get('connected')),
                'host': ts_status.get('host'),
                'error': ts_status.get('error') if not ts_status.get('connected') else ts_mcp.get('error'),
                'enabled': bool(ts_mcp.get('enabled')),
                'owned': bool(ts_mcp.get('owned')),
                'running': bool(ts_mcp.get('running')),
                'url': ts_mcp.get('url'),
            }
        else:
            tailnet = {
                'available': False, 'connected': False, 'host': None,
                'error': 'Turn on the Tailscale plugin in Settings → Plugins.',
                'enabled': False, 'owned': False, 'running': False, 'url': None,
            }

        mode = saved.get('mode') if saved.get('mode') in ('lan', 'tailnet') else 'lan'
        if tailnet['enabled'] and not lan_enabled:
            mode = 'tailnet'
        return {
            'eligible': True,
            'mode': mode,
            'lan': {
                'enabled': lan_enabled,
                'running': lan_running,
                'host': lan_host,
                'port': LAN_PORT,
                'url': lan_url,
                'error': self.lan_error,
            },
            'tailnet': tailnet,
        }

    def enable(self, mode='lan'):
        if mode not in ('lan', 'tailnet'):
            raise ValueError('Choose LAN only or Tailnet only.')
        ts = self._tailscale_service()
        if mode == 'lan':
            if ts and hasattr(ts, 'mcp_disable'):
                try:
                    status = ts.status()
                    if status.get('mcp', {}).get('enabled') or status.get('mcp', {}).get('owned'):
                        ts.mcp_disable()
                except ValueError:
                    pass
            self._save_network('lan', True)
            try:
                self._start_lan()
            except ValueError as exc:
                self.lan_error = str(exc)
                raise
            return self.status()

        # Tailnet only
        if ts is None or not hasattr(ts, 'mcp_enable'):
            raise ValueError('Tailnet access needs the Tailscale plugin. Turn it on in Settings → Plugins.')
        self._stop_lan()
        self.lan_error = None
        self._save_network('tailnet', True)
        ts.mcp_enable()
        return self.status()

    def disable(self):
        saved = self._read_network()
        mode = saved.get('mode') if saved.get('mode') in ('lan', 'tailnet') else 'lan'
        self._stop_lan()
        self.lan_error = None
        ts = self._tailscale_service()
        if ts and hasattr(ts, 'mcp_disable'):
            try:
                status = ts.status()
                if status.get('mcp', {}).get('enabled') or status.get('mcp', {}).get('owned'):
                    ts.mcp_disable()
            except ValueError as exc:
                self._save_network(mode, False)
                raise exc
        self._save_network(mode, False)
        return self.status()

    def owner_code(self):
        current = self.status()
        if current['mode'] == 'tailnet' and current['tailnet']['running']:
            ts = self._tailscale_service()
            if ts is None or not hasattr(ts, 'mcp_owner_code'):
                raise ValueError('Tailnet access needs the Tailscale plugin.')
            return ts.mcp_owner_code()
        if current['lan']['running']:
            return self._lan_owner_code()
        raise ValueError('Turn on Network access first to create an owner code.')

    def accepts_bridge(self):
        return True

    def tailscale_bot_provider(self):
        command = self.context.get('plugin_command')
        cli = command('orc-mcp') if callable(command) else None
        return {
            'id': 'mcp',
            'name': 'MCP server',
            'command': str(cli) if cli else None,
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
                if action == '':
                    handler.send_body(json.dumps(self.status()).encode(), 'application/json')
                    return True
                handler.send_error(404)
                return True
            if method != 'POST':
                handler.send_error(405)
                return True
            if action == 'enable':
                body = handler.read_json_object(4096) or {}
                result = self.enable(body.get('mode') or 'lan')
                handler.send_body(json.dumps(result).encode(), 'application/json')
                return True
            if action == 'disable':
                handler.send_body(json.dumps(self.disable()).encode(), 'application/json')
                return True
            if action == 'owner-code':
                handler.send_body(json.dumps({'code': self.owner_code()}).encode(), 'application/json')
                return True
            handler.send_error(404)
            return True
        except (ValueError, OSError) as exc:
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
