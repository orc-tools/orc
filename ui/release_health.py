"""Prove a just-promoted desktop release serves before the installer keeps it.

install.sh runs this file from the new release twice. Before switching
runtime/current, ``--release`` boots it, so a release that cannot serve
fails the install with nothing changed and the viewer left alone. After
restarting the default viewer onto it, ``--viewer`` checks that viewer; a
failure there rolls back to the release that was current before and
restarts the viewer on it. Automatic updates read the ``ERROR:`` line as
the reason the update failed.

The release starts its own server in an empty home on a spare port, so the
check needs no running viewer and touches none of the user's runs. That
server must answer the page and the APIs every screen loads first, and
still answer a moment later, so a release that crashes on start or soon
after never stays installed. When the installer restarted the default
viewer onto the release, check the slim config and live list a window loads
at startup. Its run list may still be loading.

Python 3.9 runs this on a Mac with only Apple's Command Line Tools.
"""

import argparse
import errno
from http.server import ThreadingHTTPServer
import os
from pathlib import Path
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request

# Ask for config before the first list can start a full scan. Require an
# answer from the app endpoint even after a slow list, to catch a hung viewer.
PATHS = ('', 'api/config', 'api/runs', 'api/app')
VIEWER_HEADERS = {
    'api/config': {'X-Orc-Config-Scope': 'slim'},
    'api/runs': {'X-Orc-Runs-Part': 'live'},
}
BOOT_SECONDS = 30
SETTLE_SECONDS = 2
REQUEST_SECONDS = 5
LOG_TAIL = 1200


def launch_probe(serve, **options):
    """Give the release the bound socket so another process cannot take its port."""
    with socket.socket() as listener:
        listener.bind(('127.0.0.1', 0))
        port = listener.getsockname()[1]
        fd = listener.fileno()
        process = subprocess.Popen([sys.executable, str(serve), str(port), '--listen-fd', str(fd)],
                                   pass_fds=(fd,), stdin=subprocess.DEVNULL,
                                   start_new_session=True, **options)
    return process, 'http://127.0.0.1:%d/' % port


def server_from_fd(fd, handler, server_class=ThreadingHTTPServer):
    """Start the HTTP server on the loopback socket supplied by launch_probe."""
    listener = socket.socket(fileno=fd)
    listener.set_inheritable(False)
    address = listener.getsockname()
    server = server_class(address, handler, bind_and_activate=False)
    server.socket.close()
    server.socket = listener
    server.server_name, server.server_port = address[:2]
    server.server_activate()
    return server


def timed_out(error):
    # socket.timeout is TimeoutError from 3.10; on 3.9 it is its own class.
    return isinstance(error, socket.timeout) or isinstance(getattr(error, 'reason', None), socket.timeout)


def unanswered(url, viewer=False, request=REQUEST_SECONDS):
    """Require 200 on every path except a restarted viewer's still-loading list."""
    for path in PATHS:
        headers = VIEWER_HEADERS.get(path, {}) if viewer else {}
        # Even slim config counts runs per project. Give that first scan
        # time to finish instead of starting another copy every five seconds.
        timeout = 2 * request if viewer and path == 'api/config' else request
        try:
            probe = urllib.request.Request(url + path, headers=headers)
            with urllib.request.urlopen(probe, timeout=timeout) as response:
                response.read()
                code = response.status
        except urllib.error.HTTPError as error:
            code = error.code
            error.close()
        except (OSError, ValueError) as error:
            if viewer and path == 'api/runs' and timed_out(error):
                continue
            return '/%s did not answer: %s' % (path, getattr(error, 'reason', error))
        if code != 200:
            return '/%s answered HTTP %d' % (path, code)
    return ''


def serving(url, alive=lambda: True, boot=BOOT_SECONDS, settle=SETTLE_SECONDS, viewer=False,
            request=REQUEST_SECONDS):
    """'' once url answers PATHS and still does settle seconds later, else
    the reason it does not. alive says whether the server is still running;
    viewer and request are as for unanswered()."""
    deadline = time.monotonic() + boot
    while True:
        if not alive():
            return 'the server exited while starting'
        reason = unanswered(url, viewer, request)
        if not reason:
            break
        if time.monotonic() >= deadline:
            return 'no answer within %ds: %s' % (boot, reason)
        time.sleep(0.2)
    time.sleep(settle)
    if not alive():
        return 'the server exited %ds after it started answering' % settle
    reason = unanswered(url, viewer, request)
    return reason and 'stopped answering %ds after it started: %s' % (settle, reason)


def stop(process):
    """Stop the server and anything it started."""
    for sig in (signal.SIGTERM, signal.SIGKILL):
        try:
            os.killpg(process.pid, sig)
        except OSError:
            return
        try:
            process.wait(timeout=5)
            return
        except subprocess.TimeoutExpired:
            continue


class ProbeHome(tempfile.TemporaryDirectory):
    def cleanup(self):
        try:
            super().cleanup()
        except OSError as error:
            # A file can appear between scanning .orc and removing it. The
            # server has stopped, so rescan once and surface any further error.
            if error.errno != errno.ENOTEMPTY:
                raise
            shutil.rmtree(self.name)


def boot_problem(release, **timing):
    """'' when the release's own server boots and serves in an empty home,
    else why not, with the end of its log."""
    # The child runs in the empty home, even for a relative --release path.
    serve = Path(release).absolute() / 'ui' / 'serve.py'
    if not serve.is_file():
        return 'the release has no ui/serve.py'
    with ProbeHome(prefix='orc-release-health-') as home:
        log_path = Path(home) / 'serve.log'
        env = {'PATH': os.environ.get('PATH', '/usr/bin:/bin'), 'HOME': home,
               'LANG': os.environ.get('LANG', 'en_US.UTF-8'),
               # An empty home would start a real rate fetch on every install.
               # Use the same loopback endpoint as the test server.
               'ORC_EXCHANGE_RATE_URL': 'http://127.0.0.1:9/rate',
               # The release is immutable and shared; bytecode beside it
               # would change its bytes.
               'PYTHONDONTWRITEBYTECODE': '1'}
        with log_path.open('wb') as log:
            process, url = launch_probe(serve, cwd=home, env=env, stdout=log, stderr=subprocess.STDOUT)
        try:
            reason = serving(url, lambda: process.poll() is None, **timing)
        finally:
            stop(process)
        if not reason:
            return ''
        tail = log_path.read_text(encoding='utf-8', errors='replace').strip()[-LOG_TAIL:]
        return reason + (' — server log: ' + ' | '.join(tail.splitlines()) if tail else '')


def check(release=None, viewer=None, **timing):
    reason = release and boot_problem(release, **timing)
    if reason:
        return 'the new release does not serve: ' + reason
    if viewer:
        reason = serving(viewer, viewer=True, **timing)
        if reason:
            return 'the restarted viewer at %s does not serve: %s' % (viewer, reason)
    return ''


def main():
    parser = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    parser.add_argument('--release', help='boot this release folder in an empty home')
    parser.add_argument('--viewer', help='the default viewer URL the installer restarted')
    args = parser.parse_args()
    if not args.release and not args.viewer:
        parser.error('give --release, --viewer or both')
    reason = check(args.release, args.viewer)
    if reason:
        print('ERROR: release health check failed: ' + reason, file=sys.stderr)
        return 1
    print('the restarted viewer answers' if not args.release else
          'the new release serves' + (' and the restarted viewer answers' if args.viewer else ''))
    return 0


if __name__ == '__main__':
    sys.exit(main())
