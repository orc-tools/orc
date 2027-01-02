"""The iOS simulator beside a run.

serve-sim (Apache-2.0) streams a simulator's screen to a page on this Mac and
passes taps and keys back. Orc installs a pinned copy on first use, runs one
process per simulator while a tab shows it, and never gives it `--allow-exec`,
so the page cannot run commands on the Mac.
"""
from collections import deque
import json
import os
from pathlib import Path
import re
import shutil
import socket
import subprocess
import tempfile
import threading
import time
from urllib.parse import parse_qs, urlsplit

import agent_browser

API = '/api/ios-simulator/'
VERSION = '0.1.51'
NODE = 20
# A hidden window asks about once a minute, so this outlasts a few of those.
UNWATCHED_SECONDS = 180
# The process ends with Orc, even after a crash: its stdin closes when Orc goes.
QUIT_WITH_ORC = 'data:text/javascript,process.stdin.on("end",()=>process.kill(process.pid,"SIGTERM")).resume()'
SKIPPED = {'node_modules', 'Pods', 'build', 'DerivedData', 'vendor'}
DEPTH = 3


class SimulatorError(Exception):
    pass


def command(argv, timeout, env=None):
    try:
        done = subprocess.run(argv, env=env, stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=timeout)
    except subprocess.TimeoutExpired as error:
        raise SimulatorError('%s took longer than %d seconds.' % (Path(argv[0]).name, timeout)) from error
    except OSError as error:
        raise SimulatorError(str(error)) from error
    if done.returncode:
        raise SimulatorError((done.stderr or done.stdout).strip()[-600:] or '%s failed.' % Path(argv[0]).name)
    return done.stdout


def missing():
    """Why this Mac cannot show a simulator, or ''."""
    try:
        if command(['/usr/sbin/sysctl', '-n', 'hw.optional.arm64'], 5).strip() != '1':
            return 'The simulator’s screen needs Apple silicon, and this device has an Intel chip.'
    except SimulatorError:
        return 'The simulator’s screen needs Apple silicon, and this device has an Intel chip.'
    try:
        # xcrun opens an installer window when there are no developer tools; this does not.
        command(['/usr/bin/xcode-select', '-p'], 5)
        command(['/usr/bin/xcrun', '--find', 'simctl'], 20)
    except SimulatorError:
        return 'Install Xcode from the App Store and open it once, then look again.'
    return ''


def devices():
    """The iPhones and iPads Xcode has, newest iOS first."""
    listed = json.loads(command(['/usr/bin/xcrun', 'simctl', 'list', 'devices', 'available', '-j'], 30))['devices']
    found = []
    for runtime, rows in listed.items():
        version = re.search(r'\.iOS-(\d+(?:-\d+)*)$', runtime)
        if version:
            numbers = [int(part) for part in version[1].split('-')]
            found.append((numbers, [{'udid': row['udid'], 'name': row['name'], 'on': row['state'] == 'Booted',
                                     'ios': '.'.join(map(str, numbers))} for row in rows]))
    return [row for _, rows in sorted(found, key=lambda item: item[0], reverse=True) for row in rows]


def has_ios_app(root):
    """Whether a checkout holds an Xcode project, or an Expo app that makes one."""
    for folder, names, files in os.walk(root):
        if any(name.endswith(('.xcodeproj', '.xcworkspace')) for name in names):
            return True
        if 'package.json' in files:
            try:
                package = json.loads((Path(folder) / 'package.json').read_text())
                if 'expo' in (package.get('dependencies') or {}):
                    return True
            except (OSError, ValueError, AttributeError, TypeError):
                pass
        if len(Path(folder).relative_to(root).parts) == DEPTH:
            names.clear()
        names[:] = [name for name in names if name not in SKIPPED and not name.startswith('.')]
    return False


class Stream:
    """One simulator on its way to a page, and the process that serves it."""

    def __init__(self, udid, tools):
        self.udid, self.tools = udid, tools
        self.step, self.error, self.url = 'installing', '', ''
        self.seen = time.monotonic()
        self.process = None
        self.stopped = threading.Event()
        self.lock = threading.Lock()
        self.thread = threading.Thread(target=self.run, name='ios-simulator', daemon=True)
        self.thread.start()

    def state(self):
        return {'step': self.step, 'error': self.error, 'url': self.url}

    def run(self):
        try:
            env = agent_browser.clean_environment(include_node=True)
            cli = self.install(env)
            if self.stopped.is_set():
                return
            self.step = 'booting'
            # Waits until it has started, and starts it if it is off.
            command(['/usr/bin/xcrun', 'simctl', 'bootstatus', self.udid, '-b'], 300)
            self.step = 'connecting'
            self.serve(cli, env)
        except (SimulatorError, OSError) as error:
            self.error = str(error)
        finally:
            self.url, self.step = '', 'failed' if self.error else 'stopped'

    def install(self, env):
        node, npm = (shutil.which(name, path=env.get('PATH')) for name in ('node', 'npm'))
        version = re.match(r'v(\d+)', command([node, '--version'], 10)) if node else None
        if not npm or not version or int(version[1]) < NODE:
            raise SimulatorError('This needs Node.js %d or newer. Install it, then try again.' % NODE)
        home = self.tools / VERSION
        cli = home / 'node_modules/serve-sim/dist/serve-sim.js'
        if not cli.is_file():
            self.tools.mkdir(parents=True, exist_ok=True)
            with tempfile.TemporaryDirectory(dir=self.tools, prefix='.install-') as temporary:
                made = Path(temporary) / 'tool'
                made.mkdir()
                command([npm, 'install', '--prefix', str(made), '--ignore-scripts', '--no-package-lock',
                         '--no-audit', '--no-fund', 'serve-sim@' + VERSION], 180, env)
                try:
                    made.rename(home)
                except OSError:
                    # Another simulator's start can have finished it first.
                    if not cli.is_file():
                        raise
        return cli

    def serve(self, cli, env):
        with socket.socket() as free:
            free.bind(('127.0.0.1', 0))
            port = free.getsockname()[1]
        with self.lock:
            if self.stopped.is_set():
                return
            self.process = subprocess.Popen(
                [shutil.which('node', path=env.get('PATH')), '--import', QUIT_WITH_ORC, str(cli), '--quiet',
                 '--port', str(port), '--panes', 'none', '--fit', self.udid],
                env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                text=True, errors='replace')
        said = deque(maxlen=12)  # Until its page is up: why it did not come.
        with self.process:
            for line in self.process.stdout:
                if self.url:
                    continue
                said.append(line)
                address = re.search(r'Local:\s+http://localhost:(\d+)', line)
                if address:
                    self.url, self.step = 'http://127.0.0.1:%s/' % address[1], 'live'
        if not self.stopped.is_set():
            raise SimulatorError('Its screen stopped unexpectedly.' if self.url else
                                 ''.join(said).strip()[-600:] or 'serve-sim closed without saying why.')

    def stop(self):
        with self.lock:
            self.stopped.set()
            process = self.process
        if process and process.poll() is None:
            process.terminate()
            try:
                process.wait(5)
            except subprocess.TimeoutExpired:
                process.kill()


class Service:
    def __init__(self, context):
        self.context = context
        self.tools = Path(context['home']) / '.orc/tools/serve-sim'
        self.streams = {}
        self.lock = threading.Lock()
        self.ready = False
        self.closed = threading.Event()
        threading.Thread(target=self.watch, name='ios-simulator-watch', daemon=True).start()

    def watch(self):
        while not self.closed.wait(15):
            self.stop_unwatched()

    def stop_unwatched(self):
        for stream in list(self.streams.values()):
            if time.monotonic() - stream.seen > UNWATCHED_SECONDS:
                self.stop(stream.udid)

    def stop(self, udid):
        with self.lock:
            stream = self.streams.pop(udid, None)
        if stream:
            stream.stop()

    def state(self, watching=''):
        problem = '' if self.ready else missing()
        if problem:
            return {'problem': problem, 'devices': []}
        self.ready = True
        stream = self.streams.get(watching)
        if stream:
            stream.seen = time.monotonic()
        found = devices()
        for row in found:
            stream = self.streams.get(row['udid'])
            # Turned off in Xcode or by an agent: serve-sim would go on showing its last picture.
            if stream and stream.step == 'live' and not row['on']:
                self.stop(row['udid'])
                stream = None
            row['stream'] = stream and stream.state()
        return {'problem': '', 'devices': found}

    def act(self, action, udid):
        device = next((row for row in devices() if row['udid'] == udid), None)
        if not device:
            raise SimulatorError('That simulator is no longer in Xcode.')
        if action == 'start':
            with self.lock:
                stream = self.streams.get(udid)
                if not self.closed.is_set() and (not stream or stream.step in ('failed', 'stopped')):
                    self.streams[udid] = Stream(udid, self.tools)
        else:
            self.stop(udid)
            if device['on']:
                command(['/usr/bin/xcrun', 'simctl', 'shutdown', udid], 60)
        return self.state(udid)

    def is_ios(self, run_id):
        meta = self.context['run_meta'](run_id) or {}
        root = (meta.get('worktree') or {}).get('path') or meta.get('repoPath')
        return bool(root) and os.path.isdir(root) and has_ios_app(root)

    def handle(self, handler, method, path):
        if not path.startswith(API):
            return False
        route = path[len(API):]
        # The screen is a page on this Mac, which no other device can open.
        if not handler._secret_entry_local():
            handler.json_error(403, 'Open Orc on the computer that runs the simulator.')
            return True
        query = {key: values[0] for key, values in parse_qs(urlsplit(handler.path).query).items()}
        try:
            if method == 'GET' and route == 'run':
                answer = {'ios': self.is_ios(query.get('id', ''))}
            elif method == 'GET' and route == 'state':
                answer = self.state(query.get('watching', ''))
            elif method == 'POST' and route in ('start', 'shutdown'):
                if not self.context['origin_may_mutate'](handler.headers):
                    handler.json_error(403, 'Open this in Orc.')
                    return True
                answer = self.act(route, (handler.read_json_object(1024) or {}).get('udid'))
            else:
                return False
        except SimulatorError as error:
            handler.json_error(409, str(error))
            return True
        handler._respond(200, json.dumps(answer).encode(), 'application/json', {'Cache-Control': 'no-store'})
        return True

    def deactivate(self):
        self.closed.set()
        for udid in list(self.streams):
            self.stop(udid)
        return True


def activate(context):
    return Service(context)
