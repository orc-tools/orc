"""Track and retry primary-checkout desktop promotions independently of Git."""

import argparse
import contextlib
import datetime
import fcntl
import hashlib
import json
import math
import os
from pathlib import Path
import re
import shlex
import subprocess
import sys
import tempfile
import threading
import time


INSTALL_INPUTS = (
    'install.sh', 'bin', 'app', 'app-plugins', 'private', 'hooks', 'ui', 'skills', 'agents',
    'codex/agents', 'assets',
    'config.template.json', '.gitattributes',
)
# The background retry waits RETRY_SECONDS after a failed install, doubling
# with each failure of the same commit up to RETRY_MAX_SECONDS. Every attempt
# restarts the viewer and a failed one restarts it again on the old release,
# so a failure that repeats must not keep doing that every few minutes. A new
# commit starts the count over.
RETRY_SECONDS = 300
RETRY_MAX_SECONDS = 3600
FETCH_SECONDS = 20
# How often a running public install asks its source for a new release.
RELEASE_CHECK_SECONDS = 3600
LOCK_WAIT_SECONDS = 300
# A checkout install installs a new commit only once no window has had focus
# for this long, so an update never restarts Orc under the person using it.
QUIET_SECONDS = 60
# Gather a burst of merges, but don't let a busy branch put off an install
# indefinitely. Focus and machine load still take precedence at the deadline.
BATCH_QUIET_SECONDS = 10 * 60
BATCH_MAX_SECONDS = 30 * 60
LOAD_PER_CPU = 1.25
# How often a checkout install asks GitHub whether main moved, and the
# longest it backs off to after failed asks.
REMOTE_CHECK_SECONDS = 60
REMOTE_CHECK_MAX_SECONDS = 1800
BLOCK_RECHECK_SECONDS = 300
INSTALL_TRAILER = re.compile(r'ERROR: \S+ failed at line \d+')


def git_env():
    env = dict(os.environ)
    for key in ('GIT_DIR', 'GIT_COMMON_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE',
                'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES'):
        env.pop(key, None)
    return env


def _repo_path(repo):
    return Path(repo).expanduser()


def git(repo, *args):
    result = subprocess.run(['git', '-C', str(_repo_path(repo)), *args], env=git_env(),
                            capture_output=True, text=True, timeout=10)
    return result.stdout.strip() if result.returncode == 0 else ''


def runtime_home():
    return Path(os.environ.get('ORC_HOME', Path.home() / '.orc')) / 'runtime'


def prepare_ui(root, tools=None):
    """Build only in a fresh staging tree. Signed releases and cached installs
    already carry the bundle, so they never need a JavaScript toolchain."""
    ui = Path(root) / 'ui'
    dist = ui / 'dist'
    if not (ui / 'index.html').is_file() or not (ui / 'index.html').stat().st_size:
        raise ValueError('UI is missing its index.html')
    if tools is not None:
        try:
            subprocess.run(['node', 'ui/build.mjs', '--tools', str(tools)], cwd=root,
                           env=git_env(), stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                           check=True, timeout=120)
        except (OSError, subprocess.SubprocessError) as error:
            raise ValueError('UI build failed. Check Node and run pnpm install --frozen-lockfile '
                             f'in {tools}. See the build log for details: {error}') from error

    # The builder hashes every emitted file, including chunks imported only
    # by another chunk. Checking just the boot files misses interrupted copies.
    manifest = json.loads((dist / 'manifest.json').read_bytes())
    digest = hashlib.sha256()
    assets = set()
    for path in sorted(dist.iterdir()):
        if path.is_symlink() or not path.is_file() or not path.stat().st_size:
            raise ValueError(f'Invalid UI asset: {path.name}')
        if path.name == 'manifest.json':
            continue
        if path.suffix not in ('.css', '.js'):
            raise ValueError(f'Unexpected UI asset: {path.name}')
        assets.add(path.name)
        digest.update(path.name.encode())
        digest.update(path.read_bytes())
    if (not {'core.css', 'main.js'} <= assets or not isinstance(manifest, dict)
            or manifest.get('js') != '/dist/main.js' or manifest.get('css') != '/dist/core.css'
            or manifest.get('version') != digest.hexdigest()[:12]):
        raise ValueError('UI bundle is incomplete or does not match its manifest')
    return assets | {'manifest.json'}


def read_state():
    try:
        value = json.loads((runtime_home() / 'update.json').read_text())
        return value if isinstance(value, dict) else {}
    except (OSError, ValueError):
        return {}


def write_state(value):
    write_json(runtime_home() / 'update.json', value)
    clear_status_cache()


def installed_commit():
    current = runtime_home() / 'current'
    return current.resolve().name if current.is_symlink() and current.exists() else ''


def iso_utc(timestamp):
    """Format an epoch timestamp as an ISO-8601 UTC string, or None."""
    if not isinstance(timestamp, (int, float)) or isinstance(timestamp, bool) or not math.isfinite(timestamp) or timestamp <= 0:
        return None
    try:
        return datetime.datetime.fromtimestamp(timestamp, tz=datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    except (OSError, OverflowError, ValueError):
        return None


def last_updated_at(repo=None):
    """ISO-8601 UTC timestamp of when the running Orc was last updated."""
    home = runtime_home()
    current = home / 'current'
    try:
        st = os.lstat(current)
        if st.st_mtime > 0:
            formatted = iso_utc(st.st_mtime)
            if formatted:
                return formatted
    except OSError:
        pass
    version_file = home / 'version.json'
    try:
        st = os.stat(version_file)
        if st.st_mtime > 0:
            formatted = iso_utc(st.st_mtime)
            if formatted:
                return formatted
    except OSError:
        pass
    if repo:
        try:
            target = Path(repo).expanduser().resolve()
            raw = git(target, 'log', '-1', '--format=%ct', 'HEAD')
            if raw:
                return iso_utc(int(raw))
        except (OSError, ValueError, subprocess.SubprocessError):
            pass
    return None


def runtime_ref(repo):
    return os.environ.get('ORC_RUNTIME_REF') or git(repo, 'config', '--get', 'orc.runtimeRef') or 'refs/heads/main'


def is_ancestor(repo, old, new):
    return subprocess.run(['git', '-C', str(_repo_path(repo)), 'merge-base', '--is-ancestor', old, new],
                          env=git_env(), capture_output=True).returncode == 0


def has_commit(repo, commit):
    return bool(commit and git(repo, 'rev-parse', '--verify', commit + '^{commit}'))


def peer_version_status(repo, ours, theirs):
    if not ours or not theirs:
        return 'unknown'
    if ours == theirs:
        return 'current'
    if has_commit(repo, ours) and has_commit(repo, theirs):
        # A laptop that pulled a release commit (VERSION, CHANGELOG.md) keeps
        # running the commit before it, since nothing it installs changed.
        # Both laptops run the same Orc, and no sync can make them closer.
        if same_install(repo, ours, theirs):
            return 'current'
        if is_ancestor(repo, ours, theirs):
            return 'behind'
        if is_ancestor(repo, theirs, ours):
            return 'ahead'
    return 'different'


# (repo, old, new) -> answer. Two commits' trees never change, and each open
# viewer asks orc-ui for the same pair every 15s: four git processes a time.
_INPUTS_DIFFER = {}


def inputs_differ(repo, old, new):
    repo = _repo_path(repo)
    key = (str(repo), old, new)
    known = _INPUTS_DIFFER.get(key)  # one lookup: another thread may clear()
    if known is not None:
        return known
    if not has_commit(repo, old) or not has_commit(repo, new):
        return True
    before = git(repo, 'ls-tree', old, '--', *INSTALL_INPUTS)
    after = git(repo, 'ls-tree', new, '--', *INSTALL_INPUTS)
    # git() reads a failure as empty output, which must not be remembered
    if before and after:
        if len(_INPUTS_DIFFER) >= 64:
            _INPUTS_DIFFER.clear()
        _INPUTS_DIFFER[key] = before != after
    return before != after


def same_install(repo, old, new):
    """Whether two commits install the same files. Only trees that were both
    read count: an unreadable one never makes two commits the same."""
    repo = _repo_path(repo)
    return not inputs_differ(repo, old, new) and _INPUTS_DIFFER.get((str(repo), old, new)) is False


_ORIG_GIT = git
_ORIG_INSTALLED_COMMIT = installed_commit
_ORIG_READ_STATE = read_state
_STATUS_CACHE = {}
_STATUS_CACHE_LOCK = threading.Lock()
STATUS_CACHE_SECONDS = 10
# Everything a finished install's status is read from is in _status_stamp. The
# other states also follow GitHub's branch, which is not.
CURRENT_CACHE_SECONDS = 10 * 60


def clear_status_cache():
    with _STATUS_CACHE_LOCK:
        _STATUS_CACHE.clear()


def _optional_stat_key(path, *, follow_symlinks=True):
    try:
        st = os.stat(path) if follow_symlinks else os.lstat(path)
    except OSError:
        return None
    return (st.st_ino, st.st_size, st.st_mtime_ns)


def _git_dir_fast(repo):
    dot_git = repo / '.git'
    if dot_git.is_dir():
        return dot_git
    try:
        text = dot_git.read_text(encoding='utf-8').strip()
    except OSError:
        return None
    if text.startswith('gitdir:'):
        target = Path(text[len('gitdir:'):].strip())
        if not target.is_absolute():
            target = (repo / target).resolve()
        return target
    return None


def _status_stamp(git_dir, ref):
    rhome = runtime_home()
    names = ('HEAD', 'config', 'packed-refs', 'reftable', *([ref] if ref.startswith('refs/') else []))
    return (
        *(_optional_stat_key(git_dir / name) for name in names if git_dir),
        _optional_stat_key(rhome / 'current', follow_symlinks=False),
        installed_commit(),
        _optional_stat_key(rhome / 'update.json'),
    )


def status(repo):
    repo = Path(repo).expanduser().resolve()
    if git is not _ORIG_GIT or installed_commit is not _ORIG_INSTALLED_COMMIT or read_state is not _ORIG_READ_STATE:
        return _read_status(repo, runtime_ref(repo))
    key = (str(repo), os.environ.get('ORC_RUNTIME_REF', ''), str(runtime_home()))
    git_dir = _git_dir_fast(repo)
    with _STATUS_CACHE_LOCK:
        kept = _STATUS_CACHE.get(key)
    if kept is not None:
        until, ref, stamp, result = kept
        if time.monotonic() < until and _status_stamp(git_dir, ref) == stamp:
            return dict(result)
    ref = runtime_ref(repo)
    # Before the reads, so a commit that lands during them is seen next time.
    stamp = _status_stamp(git_dir, ref)
    result = _read_status(repo, ref)
    hold = CURRENT_CACHE_SECONDS if result['state'] == 'current' else STATUS_CACHE_SECONDS
    with _STATUS_CACHE_LOCK:
        if len(_STATUS_CACHE) >= 16:
            _STATUS_CACHE.clear()
        _STATUS_CACHE[key] = (time.monotonic() + hold, ref, stamp, dict(result))
    return result


def _read_status(repo, ref):
    common = git(repo, 'rev-parse', '--path-format=absolute', '--git-common-dir')
    primary = Path(common).parent.resolve() if common else None
    desired = git(repo, 'rev-parse', '--verify', ref + '^{commit}') if primary else ''
    installed = installed_commit()
    prior = read_state()
    if prior.get('repo') != str(repo):
        prior = {}
    result = {'repo': str(repo), 'desiredCommit': desired,
              'installedCommit': installed, 'state': 'unknown', 'reason': '',
              'recovery': shlex.join([str(repo / 'install.sh'), '--skip-health-checks'])}
    if not primary or primary != repo or not desired:
        result['reason'] = 'Updates require the primary checkout and its configured runtime ref.'
        return result
    # A failed installer may already have switched current before rolling back.
    # Only its final success marker settles that attempt, not the pointer alone.
    branch = ref[len('refs/heads/'):] if ref.startswith('refs/heads/') else ''
    upstream = git(repo, 'rev-parse', '--verify', f'{branch}@{{upstream}}') if branch else ''
    if (prior.get('state') == 'refused'
            and prior.get('desiredCommit') in (desired, upstream)
            and prior.get('desiredCommit') != installed):
        result.update(
            state='refused',
            desiredCommit=prior['desiredCommit'],
            reason=prior.get('reason') or 'Update refused: commit signature could not be verified.',
            recovery='',
        )
        if 'attemptedAt' in prior:
            result['attemptedAt'] = prior['attemptedAt']
        return result
    outstanding = prior.get('state') in ('pending', 'installing', 'failed', 'blocked')
    if installed and not inputs_differ(repo, installed, desired) and not outstanding:
        result['state'] = 'current'
    elif installed or outstanding:
        result['state'] = 'pending'
        result['reason'] = 'Committed updates have not finished installing.'
        if prior.get('desiredCommit') == desired and outstanding:
            result.update({key: prior[key] for key in ('state', 'reason', 'attemptedAt', 'failures', 'waitingFor', 'waitingSince')
                           if key in prior})
    else:
        result['reason'] = 'No managed desktop release is installed.'
    return result


def ignore_local_clutter(repo):
    """Python's __pycache__ and Finder's .DS_Store are not edits (local_clutter.py)."""
    import local_clutter
    local_clutter.ignore(_repo_path(repo))


def uncommitted(repo):
    """The paths ``git status`` lists, untracked folders as one entry."""
    # git() strips the output, and with it the first line's blank status column
    listed = git(repo, 'status', '--porcelain', '--untracked-files=normal')
    return [line.split(None, 1)[1] for line in listed.splitlines() if len(line.split(None, 1)) == 2]


def take_lock(lock, wait):
    """The holder installs only the head it read before taking the lock, so a
    hook that skipped while it ran would leave its own newer head uninstalled
    with nothing left to retry. Hooks wait and then re-read status; the
    background retry still yields to whoever holds the lock."""
    deadline = time.monotonic() + (LOCK_WAIT_SECONDS if wait else 0)
    announced = False
    while True:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            return True
        except BlockingIOError:
            if time.monotonic() >= deadline:
                return False
            if not announced:
                print('orc: waiting for another desktop update to finish', flush=True)
                announced = True
            time.sleep(0.2)


def overloaded():
    """Use the one-minute average so a brief spike doesn't stall updates."""
    try:
        cpus = os.cpu_count()
        return bool(cpus) and os.getloadavg()[0] > cpus * LOAD_PER_CPU
    except (AttributeError, OSError):
        return False


def batch_times(repo, current, prior, now):
    """Keep the first observation and the last change to installable files
    across Git hooks and minute ticks. Never use a commit's author date."""
    first, last = prior.get('batchStartedAt'), prior.get('lastChangeAt')
    if (prior.get('state') != 'pending' or prior.get('repo') != str(repo)
            or prior.get('installedCommit') != current['installedCommit']
            or not isinstance(first, (int, float)) or not isinstance(last, (int, float))
            or not 0 < first <= last <= now):
        return now, now
    previous = prior.get('desiredCommit')
    desired = current['desiredCommit']
    if previous != desired and not (isinstance(previous, str) and same_install(repo, previous, desired)):
        last = now
    return first, last


def defer_automatic(repo, current, now):
    """Called under update.lock. Leave the next check to the existing viewer
    tick, without sleeping in a hook or counting a wait as a failed attempt."""
    focused = not focus_quiet(now)
    busy = bool(current['installedCommit']) and overloaded()
    # An existing failure has its own retry clock and diagnostic. Neither
    # should be replaced by a new batch when the machine is still busy.
    if current['state'] == 'failed' and not retry_due(current, now):
        return True
    if current['state'] in ('failed', 'installing', 'blocked'):
        return focused or busy

    prior = read_state()
    pending = dict(current, state='pending')
    batching = False
    if current['installedCommit']:
        first, last = batch_times(repo, current, prior, now)
        pending.update(batchStartedAt=first, lastChangeAt=last)
        batching = now < min(first + BATCH_MAX_SECONDS, last + BATCH_QUIET_SECONDS)

    # desktop-update.js uses waitingSince for the day-long focus warning.
    if focused:
        since = current.get('waitingSince')
        pending['waitingSince'] = since if isinstance(since, (int, float)) and since <= now else now
        waiting_for, reason = 'focus', 'until no Orc window has had focus for a minute'
    else:
        pending.pop('waitingSince', None)
        if busy:
            waiting_for, reason = 'load', 'for system load to drop'
        elif batching:
            waiting_for, reason = 'batch', 'to group recent changes into one install'
        else:
            return False
    pending.update(waitingFor=waiting_for, reason=f'Waiting {reason}.')
    if prior != pending:
        write_state(pending)
    print(f'orc: desktop update waits {reason}', flush=True)
    return True


def check(repo, old='', retry=False, explicit=False, foreground=False):
    """Install the runtime branch's head when it differs from the installed
    release. Only `explicit` installs (orc-ui open, Sync, a public release
    the reader chose, Update now) go ahead while someone is using Orc.
    `foreground` brings Orc.app back in front if the install reopens it."""
    repo = Path(repo).expanduser().resolve()
    common = git(repo, 'rev-parse', '--path-format=absolute', '--git-common-dir')
    if not common:
        return 0
    if Path(common).parent.resolve() != repo:
        print('orc: install-relevant worktree changes detected — default runtime unchanged')
        print(f'orc: preview with: orc-ui preview "{repo}"')
        return 0
    home = runtime_home()
    home.mkdir(parents=True, exist_ok=True)
    with (home / 'update.lock').open('a') as lock:
        if not take_lock(lock, wait=not retry):
            if retry:
                return 0
            print(f'orc: another desktop update is still running after {LOCK_WAIT_SECONDS}s; '
                  'retry with: ' + status(repo)['recovery'], file=sys.stderr)
            return 1
        reason = distribution_source_error(repo)
        if reason:
            print('orc: ' + reason, file=sys.stderr)
            return 1
        current = status(repo)
        if current['state'] == 'refused':
            print('orc: ' + current['reason'], file=sys.stderr)
            return 1
        desired = current['desiredCommit']
        if not desired:
            return 0
        sig_error = release_signature_error(repo, desired)
        if sig_error:
            record_refused(repo, desired, sig_error)
            print('orc: ' + sig_error, file=sys.stderr)
            return 1
        if current['state'] == 'current':
            return 0
        needs_update = current['state'] in ('pending', 'installing', 'failed', 'blocked')
        if not needs_update and (retry or not inputs_differ(repo, old, desired)):
            return 0
        if current['state'] == 'pending' and same_install(repo, current['installedCommit'], desired):
            # A revert can cancel the entire batch before it ever runs.
            installed(repo, current['installedCommit'])
            return 0
        if not explicit and follows_main(repo) and defer_automatic(repo, current, time.time()):
            return 0
        current.pop('waitingFor', None)
        current.pop('waitingSince', None)
        drift = installer_drift(repo, desired)
        if drift:
            # The installer runs from the checkout, so it must be main's own.
            reason = (f'The Orc checkout’s own {", ".join(drift)} differs from {desired[:12]}, so Orc won’t run it '
                      'unattended. Commit, stash or switch back to main, and Orc updates by itself.')
            current.update(state='blocked', reason=reason, recovery='')
            write_state(current)
            print('orc: desktop update pending: ' + reason, file=sys.stderr)
            return 1
        if retry and not retry_due(current, time.time()):
            return 0
        current.update(state='installing', reason='Installing the committed update.', attemptedAt=time.time())
        write_state(current)
        print('orc: install-relevant primary changes detected — promoting desktop runtime', flush=True)
        # The daemon can restart during installation. A detached retry process
        # and a file-backed log survive its parent server exiting.
        with (home / 'update.log').open('w+b') as log:
            try:
                # A hook's GIT_INDEX_FILE would otherwise reach the restarted daemon.
                # ORC_INSTALL_AUTOMATIC keeps Orc.app running unless its binary changed;
                # `foreground` reopens a changed one in front.
                # ORC_INSTALL_COMMIT installs that commit as committed, so
                # uncommitted files or another branch in the checkout never
                # hold the update back.
                result = subprocess.run([str(repo / 'install.sh'), '--skip-health-checks'],
                                        cwd=repo, env={**git_env(), 'ORC_INSTALL_AUTOMATIC': 'foreground' if foreground else '1',
                                                       'ORC_INSTALL_COMMIT': desired},
                                        stdout=log, stderr=subprocess.STDOUT)
                code = result.returncode
            except OSError as error:
                log.write(str(error).encode())
                code = 1
            log.seek(0, os.SEEK_END)
            log.seek(max(0, log.tell() - 8192))
            detail = log.read().decode('utf-8', errors='replace').strip()
        current['installedCommit'] = installed_commit()
        if not code and current['installedCommit'] != desired:
            code = 1
            detail = 'Installer exited successfully without selecting the desired desktop release.'
        if code:
            # install.sh's ERR trap ends every failure with a generic "failed at
            # line" ERROR; the line before it says what actually went wrong.
            errors = [line.strip() for line in detail.splitlines() if 'ERROR:' in line]
            errors = [line for line in errors if not INSTALL_TRAILER.search(line)] or errors
            current.update(state='failed', reason=(errors[-1] if errors else detail[-1200:]) or f'Installer exited {code}.',
                           failures=failures(current) + 1)
            print('orc: merge/commit succeeded, but the desktop update failed: ' + current['reason'], file=sys.stderr)
            print('orc: retry with: ' + current['recovery'], file=sys.stderr)
        else:
            current.update(state='current', reason='')
            current.pop('failures', None)
        write_state(current)
        return code


# The files of the checkout that run during an install, rather than being
# copied from the commit into the release.
INSTALLER_FILES = ('install.sh', 'ui/runtime_updates.py', 'ui/native_app_update.py', 'ui/local_clutter.py',
                   'ui/release_version.py', 'bin/orc-prune-releases', 'bin/orc-version-json')


def installer_drift(repo, commit):
    """The installer files whose working-tree copy differs from `commit`'s:
    install.sh runs from the checkout, so an older branch's or a half-edited
    installer would otherwise run unattended."""
    listed = subprocess.run(['git', '-C', str(_repo_path(repo)), 'diff', '--name-only', commit, '--', *INSTALLER_FILES],
                            env=git_env(), capture_output=True, text=True)
    if listed.returncode:
        return list(INSTALLER_FILES[:1])
    return listed.stdout.split()


def failures(state):
    count = state.get('failures')
    return count if type(count) is int and count > 0 else 0


def retry_due(state, now):
    """Whether the background retry may install again, given the status
    of the commit it would install."""
    wait = RETRY_SECONDS
    if state.get('state') == 'failed':
        wait = min(RETRY_SECONDS * 2 ** max(failures(state) - 1, 0), RETRY_MAX_SECONDS)
    return now - state.get('attemptedAt', 0) >= wait


def bare_url(url):
    return url.rstrip('/').removesuffix('.git')


def is_public_distribution(repo):
    return (runtime_home() / 'current/distribution.json').exists() or (_repo_path(repo) / 'distribution.json').exists()


def record_refused(repo, target_commit, reason):
    write_state({
        'repo': str(Path(repo).expanduser().resolve()),
        'desiredCommit': target_commit,
        'installedCommit': installed_commit(),
        'state': 'refused',
        'reason': reason,
        'attemptedAt': time.time(),
        'recovery': '',
    })


def release_signature_error(repo, commit=None):
    """Verify ``commit`` against pinned SSH release keys for public installs.

    Returns '' for private development checkouts or valid signed public
    releases, else a plain-language reason why the update was refused.
    """
    repo = Path(repo).expanduser().resolve()
    if not is_public_distribution(repo):
        return ''
    ui_dir = str(Path(__file__).resolve().parent)
    if ui_dir not in sys.path:
        sys.path.insert(0, ui_dir)
    import release_signing
    target = commit or runtime_ref(repo)
    sha = git(repo, 'rev-parse', '--verify', str(target) + '^{commit}')
    if not sha:
        return 'Refused update: candidate commit could not be resolved.'
    installed_manifest = runtime_home() / 'current/distribution.json'
    try:
        candidate = release_signing.read_committed_manifest(repo, sha)
        if candidate.get('audience') != 'public':
            raise ValueError('candidate is not a public distribution')
        release_signing.manifest_signing_keys(candidate, required=True)
        if installed_manifest.exists():
            installed = json.loads(installed_manifest.read_text())
            if candidate.get('source') != installed.get('source'):
                return 'Candidate differs from the installed public distribution; refusing updates.'
        trusted_keys = release_signing.trusted_keys_for_public_repo(
            repo, installed_manifest if installed_manifest.exists() else None, sha)
    except (OSError, ValueError, KeyError, TypeError) as error:
        return f'Refused update {sha[:12]}: {error}.'
    verify_error = release_signing.verify_commit(repo, sha, trusted_keys)
    if verify_error:
        return f'Refused update {sha[:12]}: {verify_error}.'
    return ''


def distribution_source_error(repo, remote=None):
    repo = _repo_path(repo)
    installed_manifest = runtime_home() / 'current/distribution.json'
    manifest = repo / 'distribution.json'
    if not installed_manifest.exists() and not manifest.exists():
        return ''
    try:
        installed_source = json.loads(installed_manifest.read_text())['source'] if installed_manifest.exists() else None
        source = json.loads(manifest.read_text())['source']
        if not isinstance(source, str) or not source:
            raise ValueError('empty source')
        if installed_manifest.exists():
            if not isinstance(installed_source, str) or not installed_source:
                raise ValueError('empty installed source')
            committed = json.loads(git(repo, 'show', runtime_ref(repo) + ':distribution.json'))
            if source != installed_source or committed['source'] != installed_source:
                return 'Candidate differs from the installed public distribution; refusing updates.'
    except (OSError, ValueError, KeyError, TypeError):
        return 'Public distribution source is missing or invalid; refusing updates.'
    if remote is None:
        ref = runtime_ref(repo)
        remote = git(repo, 'config', '--get', f'branch.{ref.removeprefix("refs/heads/")}.remote')
    urls = git(repo, 'remote', 'get-url', '--all', remote).splitlines()
    push_urls = git(repo, 'remote', 'get-url', '--push', '--all', remote).splitlines()
    # GitHub serves the address with and without .git, and its page shows the latter.
    if [bare_url(url) for url in urls + push_urls] != [bare_url(source)] * 2:
        return 'Public distribution remote differs from its approved source; refusing network access.'
    return ''


def runtime_branch(repo):
    """The runtime branch and the GitHub branch it follows, as (ref, branch,
    remote, merge), or None when it follows none."""
    ref = runtime_ref(repo)
    if not ref.startswith('refs/heads/'):
        return None
    branch = ref[len('refs/heads/'):]
    remote = git(repo, 'config', '--get', f'branch.{branch}.remote')
    merge = git(repo, 'config', '--get', f'branch.{branch}.merge')
    return (ref, branch, remote, merge) if remote and merge else None


def pull(repo, fetch=True):
    """Bring the runtime branch level with its upstream when no work can be
    lost: a fast-forward, or for a checkout install a clean merge of GitHub's
    commits into its own. Returns why the branch stayed behind, or '' when
    nothing is left to pull."""
    repo = _repo_path(repo).resolve()
    followed = runtime_branch(repo)
    if not followed:
        return ''
    ref, branch, remote, merge = followed
    source_error = distribution_source_error(repo, remote)
    if source_error:
        return source_error
    # orc-merge-main reads main's head, merges onto it and commits under this
    # lock. A fast-forward slipped in between once and wedged a merge with
    # main half-rolled back, so the fetch and the fast-forward wait for it.
    lock = merge_lock(repo)
    if not lock:
        return f'a merge to {branch} is running; the update waits for it'
    with lock:
        return _pull_locked(repo, ref, branch, remote, merge, fetch)


def network_env():
    """A Git environment that never waits for a password or passphrase: a
    background check has no terminal to ask on, so it fails instead."""
    env = {**git_env(), 'GIT_TERMINAL_PROMPT': '0'}
    if 'GIT_SSH_COMMAND' not in env and 'GIT_SSH' not in env:
        env['GIT_SSH_COMMAND'] = 'ssh -o BatchMode=yes'
    return env


def _pull_locked(repo, ref, branch, remote, merge, fetch=True):
    repo = Path(repo).expanduser().resolve()
    if fetch:
        try:
            fetched = subprocess.run(['git', '-C', str(repo), 'fetch', '--quiet', remote, merge],
                                     env=network_env(), stdin=subprocess.DEVNULL, capture_output=True,
                                     text=True, timeout=FETCH_SECONDS, start_new_session=True)
        except subprocess.TimeoutExpired:
            return f'fetching {remote} took longer than {FETCH_SECONDS}s'
        if fetched.returncode:
            detail = fetched.stderr.strip().splitlines()
            return f'could not fetch {remote}' + (f' ({detail[-1]})' if detail else '')
    local = git(repo, 'rev-parse', '--verify', ref)
    upstream = git(repo, 'rev-parse', '--verify', f'{branch}@{{upstream}}')
    if not local or not upstream or local == upstream or is_ancestor(repo, upstream, local):
        set_pull_block(None)
        prior = read_state()
        if (prior.get('state') == 'refused' and prior.get('repo') == str(repo)
                and local and installed_commit() == local):
            write_state({
                'repo': str(repo),
                'desiredCommit': local,
                'installedCommit': local,
                'state': 'current',
                'reason': '',
            })
        return ''
    name = git(repo, 'rev-parse', '--abbrev-ref', f'{branch}@{{upstream}}') or upstream
    public = is_public_distribution(repo)
    behind = is_ancestor(repo, local, upstream)
    if public and not behind:
        return f'{branch} has diverged from {name}'
    # Checked before the merge, which can run GitHub's own build of a generated file.
    sig_error = release_signature_error(repo, upstream)
    if sig_error:
        record_refused(repo, upstream, sig_error)
        return sig_error
    target = upstream
    if not behind:
        # A merge that only uncommitted edits held back is not built again.
        held = pull_block() or {}
        kept = held.get('commit') if (held.get('local'), held.get('upstream')) == (local, upstream) else ''
        if kept and git(repo, 'rev-parse', '-q', '--verify', f'{kept}^{{commit}}'):
            target, reason, conflict = kept, '', None
        else:
            target, reason, conflict = merge_commit(repo, local, upstream, name)
        if reason:
            set_pull_block({'kind': 'merge', 'local': local, 'upstream': upstream, **(conflict or {}), 'reason': reason})
            return reason
    if public:
        # A public copy keeps its checkout exactly as released.
        if git(repo, 'symbolic-ref', '-q', 'HEAD') != ref:
            return f'{name} has new commits, but {repo} is not on {branch}'
        ignore_local_clutter(repo)
        if uncommitted(repo):
            return f'{name} has new commits, but {repo} has uncommitted changes'
    reason = move_branch(repo, ref, local, target, name)
    if reason:
        if not public:
            set_pull_block({'kind': 'checkout', 'reason': reason, 'local': local, 'upstream': upstream,
                            **({} if behind else {'commit': target})})
        return reason
    set_pull_block(None)
    return ''


def conflict_summary(files):
    shown = ', '.join(files[:3]) + (f' and {len(files) - 3} more' if len(files) > 3 else '')
    return shown or 'some files'


CONFLICT_COMMITS = 10


def conflict_details(repo, local, upstream, files):
    """What New conversation needs to fix a conflict: the files, both heads
    and the commits on each side that touched them."""
    repo = _repo_path(repo)
    def commits(since, until):
        return git(repo, 'log', '--no-merges', f'--max-count={CONFLICT_COMMITS}', '--format=%h %s',
                   f'{since}..{until}', '--', *files).splitlines()
    return {'kind': 'conflict', 'repo': str(repo), 'files': files, 'local': local, 'upstream': upstream,
            'localCommits': commits(upstream, local), 'upstreamCommits': commits(local, upstream)}


def conflict_joined(repo, conflict):
    """True once the runtime branch holds the GitHub commit a stored conflict
    was about, however it was resolved."""
    upstream = conflict.get('upstream') if isinstance(conflict, dict) else None
    return isinstance(upstream, str) and bool(upstream) and is_ancestor(repo, upstream, runtime_ref(repo))


def merge_tree(repo, local, upstream):
    """Merge two commits in memory. Returns (tree, conflicted files, error)."""
    merged = subprocess.run(['git', '-C', str(_repo_path(repo)), 'merge-tree', '--write-tree', '--name-only',
                             '--no-messages', local, upstream],
                            env=git_env(), stdin=subprocess.DEVNULL, capture_output=True, text=True)
    lines = merged.stdout.strip().splitlines()
    if merged.returncode == 1:
        return '', lines[1:], ''
    if merged.returncode or not lines:
        return '', [], _last_line(merged)
    return lines[0], [], ''


def rebuilt_merge(repo, local, upstream, name):
    """Merge `upstream` into `local` where both changed files the repository
    generates (.orc-merge.json), building those again as the merge queue does.
    It works in a scratch worktree, so a failure leaves the checkout alone.
    Returns (commit, conflicted files, error). All three are empty when no
    generated file is involved and a plain merge will do; the files leave out
    the generated ones."""
    repo = _repo_path(repo)
    here = str(Path(__file__).resolve().parent)
    if here not in sys.path:
        sys.path.insert(0, here)
    try:
        import collision_radar as radar
        import distribution_policy
        import release_version
    except ImportError:
        return '', [], ''  # a copy without the merge queue
    rules = radar.repo_generated_rules(repo, config_dir=str(config_path().parent))
    both = radar.both_sides_changed_files(repo, local, upstream) if rules else []
    generated, _, matched = radar.partition_generated_paths(both, rules)
    if not matched:
        return '', [], ''
    _, conflicts, error = merge_tree(repo, local, upstream)
    if error:
        return '', [], error
    _, by_hand, _ = radar.partition_generated_paths(conflicts, rules)
    if by_hand:
        return '', by_hand, ''
    with tempfile.TemporaryDirectory(prefix='orc-sync-') as folder:
        scratch = Path(folder) / 'orc'
        try:
            added = _quiet(repo, 'worktree', 'add', '--quiet', '--detach', str(scratch), local, timeout=600)
            if added.returncode:
                return '', [], _last_line(added)
            merged = _quiet(scratch, 'merge', '--no-ff', '--no-commit', upstream, timeout=600)
            unmerged = radar.unmerged_paths(scratch)
            if merged.returncode and not unmerged:
                return '', [], _last_line(merged)
            built, _, error = radar.regenerate_in_checkout(scratch, matched, unmerged, matched_paths=generated,
                                                           env={**radar.git_env(), 'GIT_TERMINAL_PROMPT': '0'})
            if not built:
                return '', [], error
            # Main's hooks do these two only on main, and this checkout is detached.
            try:
                release_version.release_merge(str(scratch))
                distribution_policy.check_merge_index(scratch)
            except (distribution_policy.PolicyError, OSError, subprocess.SubprocessError) as refused:
                return '', [], str(refused)
            made = _quiet(scratch, 'commit', '--quiet', '--no-gpg-sign', '-m',
                          f"Merge remote-tracking branch '{name}'", timeout=600)
            if made.returncode:
                return '', [], _last_line(made)
            return git(scratch, 'rev-parse', 'HEAD'), [], ''
        finally:
            _quiet(repo, 'worktree', 'remove', '--force', str(scratch))


def merge_commit(repo, local, upstream, name):
    """Merge `upstream` into `local` without touching the checkout.
    Returns (commit, '', None), or ('', why it could not merge, the
    conflict_details when files conflict)."""
    repo = _repo_path(repo)
    branch = name.split('/', 1)[-1]
    commit, conflicts, error = rebuilt_merge(repo, local, upstream, name)
    if commit:
        return commit, '', None
    tree = ''
    if not conflicts and not error:
        tree, conflicts, error = merge_tree(repo, local, upstream)
    if conflicts:
        return '', (f'Merging GitHub’s {branch} into this computer’s hit conflicts in '
                    f'{conflict_summary(conflicts)}.'), conflict_details(repo, local, upstream, conflicts)
    if error:
        return '', f'Could not merge GitHub’s {branch}: {error}', None
    made = subprocess.run(['git', '-C', str(repo), 'commit-tree', tree, '-p', local, '-p', upstream,
                           '-m', f"Merge remote-tracking branch '{name}'"],
                          env=git_env(), stdin=subprocess.DEVNULL, capture_output=True, text=True)
    if made.returncode or not made.stdout.strip():
        return '', f'Could not record the merge of GitHub’s {branch}: {_last_line(made)}', None
    return made.stdout.strip(), '', None


def checked_out_at(repo, ref):
    """The worktree that has `ref` checked out, or None."""
    path = None
    for line in git(repo, 'worktree', 'list', '--porcelain').splitlines():
        if line.startswith('worktree '):
            path = line[len('worktree '):]
        elif line == f'branch {ref}' and path:
            return path
    return None


def busy_with(repo, ref):
    """The worktree where a rebase or bisect is under way on `ref`, which
    shows as a detached HEAD and must not have the branch moved under it."""
    paths = [line[len('worktree '):] for line in git(repo, 'worktree', 'list', '--porcelain').splitlines()
             if line.startswith('worktree ')]
    for path in paths:
        gitdir = git(path, 'rev-parse', '--absolute-git-dir')
        if not gitdir:
            continue
        for name in ('rebase-merge/head-name', 'rebase-apply/head-name', 'BISECT_START'):
            try:
                text = (Path(gitdir) / name).read_text().strip()
            except OSError:
                continue
            if text in (ref, ref.removeprefix('refs/heads/')):
                return path
    return None


def move_branch(repo, ref, local, target, name):
    """Move `ref` from `local` to `target`, a commit that contains it. Where
    the branch is checked out, a fast-forward updates its files and keeps any
    uncommitted edit Git can keep; elsewhere only the ref moves."""
    repo = _repo_path(repo)
    busy = busy_with(repo, ref)
    if busy:
        return f'{name} has new commits, but a rebase or bisect of {ref.removeprefix("refs/heads/")} is under way in {busy}.'
    checkout = checked_out_at(repo, ref)
    if checkout:
        # The reinstall hook waits: it would install while holding the merge
        # lock. Every caller of pull() runs check() next, which installs it.
        moved = subprocess.run(['git', '-C', checkout, 'merge', '--ff-only', '--quiet', target],
                               env={**git_env(), 'ORC_DEFER_RUNTIME_CHECK': '1'},
                               stdin=subprocess.DEVNULL, capture_output=True, text=True)
        if moved.returncode:
            if 'overwritten' in (moved.stderr or ''):
                return (f'{name} has new commits, but uncommitted changes in {checkout} touch the same files. '
                        'Commit or stash them, and Orc updates by itself.')
            return f'could not fast-forward {ref.removeprefix("refs/heads/")} in {checkout}: {_last_line(moved)}'
        return ''
    moved = subprocess.run(['git', '-C', str(repo), 'update-ref', '-m', f'orc: follow {name}', ref, target, local],
                           env=git_env(), stdin=subprocess.DEVNULL, capture_output=True, text=True)
    return f'could not move {ref} to {name}: {_last_line(moved)}' if moved.returncode else ''


def pull_state_path():
    return runtime_home() / 'pull.json'


def set_pull_block(block):
    """Remember, or clear with None, why GitHub's commits could not join the
    runtime branch. The sidebar warns about it until a pull gets through."""
    state = read_json(pull_state_path())
    known = {key: value for key, value in (state.get('block') or {}).items() if key != 'at'}
    # Any repeated block but a conflict refreshes its time: follow_remote looks
    # again BLOCK_RECHECK_SECONDS after it.
    if (block is None and 'block' not in state) or (
            block is not None and known == block and block.get('kind') == 'conflict'):
        return
    if block is None:
        state.pop('block', None)
    else:
        state['block'] = {**block, 'at': time.time()}
    write_json(pull_state_path(), state)


def pull_block():
    block = read_json(pull_state_path()).get('block')
    return block if isinstance(block, dict) and isinstance(block.get('reason'), str) else None


def config_path():
    return runtime_home().parent / 'config.json'


def follows_main(repo):
    """Whether this install keeps itself level with GitHub by itself: every
    checkout install, unless this computer turned Automatic updates off.
    A public install keeps its hourly release check instead."""
    if is_public_distribution(repo):
        return False
    ui = read_json(config_path()).get('ui')
    return not (isinstance(ui, dict) and ui.get('autoUpdate') is False)


def presence_path():
    return runtime_home() / 'presence.json'


def note_focus(now):
    """A window of this Orc had focus at `now` (orc-ui records it)."""
    write_json(presence_path(), {'focusSeenAt': now})


def focus_quiet(now):
    """True once no Orc window has had focus for QUIET_SECONDS. A time from
    the future (a clock moved back) never holds an update for good."""
    seen = read_json(presence_path()).get('focusSeenAt')
    if not isinstance(seen, (int, float)) or seen > now + QUIET_SECONDS:
        return True
    return now - seen >= QUIET_SECONDS


def remote_head(repo, remote, merge):
    """GitHub's head of `merge`, read without fetching: one short git
    request, not a call to GitHub's API. None when GitHub can't be reached."""
    try:
        listed = subprocess.run(['git', '-C', str(_repo_path(repo)), 'ls-remote', '--quiet', remote, merge],
                                env=network_env(), stdin=subprocess.DEVNULL, capture_output=True,
                                text=True, timeout=FETCH_SECONDS, start_new_session=True)
    except subprocess.TimeoutExpired:
        return None
    if listed.returncode:
        return None
    for line in listed.stdout.splitlines():
        sha, _, name = line.partition('\t')
        if name == merge and re.fullmatch(r'[0-9a-f]{40,64}', sha):
            return sha
    return ''


def follow_remote(repo, now):
    """The checkout install's once-a-minute look at GitHub. It fetches only
    when GitHub's branch moved, and backs off after failed looks."""
    repo = _repo_path(repo)
    state = read_json(pull_state_path())
    due = state.get('nextAt')
    if isinstance(due, (int, float)) and now < due <= now + REMOTE_CHECK_MAX_SECONDS:
        return ''
    followed = runtime_branch(repo)
    if not followed:
        return ''
    ref, branch, remote, merge = followed
    head = remote_head(repo, remote, merge)
    failures = state.get('failures') if type(state.get('failures')) is int else 0
    failures = failures + 1 if head is None else 0
    wait = min(REMOTE_CHECK_SECONDS * 2 ** failures, REMOTE_CHECK_MAX_SECONDS)
    state = {**read_json(pull_state_path()), 'checkedAt': now, 'nextAt': now + wait, 'failures': failures}
    write_json(pull_state_path(), state)
    if not head:
        return ''
    tracking = git(repo, 'rev-parse', '--verify', f'{branch}@{{upstream}}')
    local = git(repo, 'rev-parse', '--verify', ref)
    if head == tracking and local and is_ancestor(repo, tracking, local):
        set_pull_block(None)
        return ''
    block = pull_block()
    if block and head == tracking and block.get('local') == local and block.get('upstream') == tracking:
        at = block.get('at') if isinstance(block.get('at'), (int, float)) else 0
        # A conflict waits for new commits on either side. Uncommitted edits in
        # the way, or a rebuild that failed, are looked at again every few
        # minutes, not every minute.
        if block.get('kind') == 'conflict' or now - at < BLOCK_RECHECK_SECONDS:
            return ''
    reason = pull(repo, fetch=head != tracking)
    if reason and not pull_block():
        # A failed fetch or move backs off like a failed look.
        failures += 1
        state = {**read_json(pull_state_path()), 'failures': failures,
                 'nextAt': now + min(REMOTE_CHECK_SECONDS * 2 ** failures, REMOTE_CHECK_MAX_SECONDS)}
        write_json(pull_state_path(), state)
    return reason


def check_remote_now(repo, now=None):
    """Force an immediate upstream check for a checkout install, bypassing
    nextAt backoff. Returns an error string, or '' when the check succeeded."""
    now = time.time() if now is None else now
    repo = Path(repo).expanduser().resolve()
    followed = runtime_branch(repo)
    if not followed:
        clear_status_cache()
        return ''
    ref, branch, remote, merge = followed
    head = remote_head(repo, remote, merge)
    state = read_json(pull_state_path())
    if head is None:
        failures = state.get('failures') if type(state.get('failures')) is int else 0
        failures += 1
        wait = min(REMOTE_CHECK_SECONDS * 2 ** failures, REMOTE_CHECK_MAX_SECONDS)
        write_json(pull_state_path(), {**state, 'checkedAt': now, 'nextAt': now + wait, 'failures': failures})
        clear_status_cache()
        return f'Could not reach {remote}.'
    wait = REMOTE_CHECK_SECONDS
    write_json(pull_state_path(), {**state, 'checkedAt': now, 'nextAt': now + wait, 'failures': 0})
    if not head:
        clear_status_cache()
        return ''
    tracking = git(repo, 'rev-parse', '--verify', f'{branch}@{{upstream}}')
    local = git(repo, 'rev-parse', '--verify', ref)
    if head == tracking and local and is_ancestor(repo, tracking, local):
        set_pull_block(None)
        clear_status_cache()
        return ''
    reason = pull(repo, fetch=head != tracking)
    if reason and not pull_block():
        state = read_json(pull_state_path())
        failures = (state.get('failures') if type(state.get('failures')) is int else 0) + 1
        write_json(pull_state_path(), {
            **state,
            'failures': failures,
            'nextAt': now + min(REMOTE_CHECK_SECONDS * 2 ** failures, REMOTE_CHECK_MAX_SECONDS),
        })
    clear_status_cache()
    return reason


def release_check_due(repo, now):
    """Whether a public install should look for a release again. Opening
    Orc.app only starts the viewer, so a copy nobody opens from a terminal
    would otherwise never hear of one. A development checkout pulls by hand."""
    if not (_repo_path(repo) / 'distribution.json').is_file():
        return False
    marker = runtime_home() / 'release-check'
    try:
        if 0 <= now - marker.stat().st_mtime < RELEASE_CHECK_SECONDS:
            return False
    except OSError:
        pass
    marker.parent.mkdir(parents=True, exist_ok=True)
    marker.touch()
    return True


# The public repository's GitHub release listing, which the update banner
# offers. Only the helper's minute tick asks for it, at most once an hour; the
# viewer reads the answer from release.json and never waits on the network.
GITHUB_SOURCE = re.compile(r'^https://github\.com/([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+?)(?:\.git)?/?$')
RELEASE_TAG = re.compile(r'^v(\d+)\.(\d+)\.(\d+)$')
RELEASE_LISTING_SECONDS = 3600
RELEASE_FETCH_SECONDS = 10
# Orc's update service sits in front of GitHub's listing; the public README
# says so.
UPDATE_SERVICE = 'https://updates.orc.tools'
UPDATE_SERVICE_FETCH_SECONDS = 5
# An install the banner started that has not answered in this long has died.
RELEASE_INSTALL_SECONDS = 1800
# Automatic updates try a failed release again once its failure is this old,
# so a broken install is not retried every minute.
AUTO_RETRY_SECONDS = 3600


def installed_source():
    """The installed public release's approved source, or '' for a private
    development install."""
    try:
        source = json.loads((runtime_home() / 'current/distribution.json').read_text()).get('source')
    except (OSError, ValueError, AttributeError):
        return ''
    return source if isinstance(source, str) else ''


def github_slug(source):
    match = GITHUB_SOURCE.match(source or '')
    return f'{match[1]}/{match[2]}' if match else ''


def release_tuple(tag):
    match = RELEASE_TAG.match(str(tag or '').strip())
    return tuple(int(part) for part in match.groups()) if match else None


def installed_version():
    try:
        return release_tuple('v' + (runtime_home() / 'current/VERSION').read_text().strip().removeprefix('v'))
    except OSError:
        return None


def user_agent():
    """The update check's user agent. It names the installed version and
    nothing else, so the counts Orc's update service keeps can say which
    versions are running."""
    version = installed_version()
    return 'Orc/%d.%d.%d' % version if version else 'Orc'


def fetch_tag(url, timeout):
    import urllib.request
    request = urllib.request.Request(url, headers={
        'Accept': 'application/vnd.github+json', 'User-Agent': user_agent()})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        tag = json.loads(response.read(1_000_000)).get('tag_name')
    if not release_tuple(tag):
        raise ValueError('no release tag in the answer')
    return tag


def fetch_latest_tag(slug, fetch=fetch_tag):
    """Ask Orc's update service, which answers from GitHub's listing and
    counts roughly how many installs ask each day. Anything but a release
    from it (down, not deployed yet, a page instead of JSON) goes to GitHub
    directly, so the update check never depends on it."""
    try:
        return fetch(f'{UPDATE_SERVICE}/repos/{slug}/releases/latest', UPDATE_SERVICE_FETCH_SECONDS)
    except Exception:  # noqa: BLE001 - any failure falls back to GitHub
        return fetch(f'https://api.github.com/repos/{slug}/releases/latest', RELEASE_FETCH_SECONDS)


def read_json(path):
    try:
        value = json.loads(Path(path).read_text())
        return value if isinstance(value, dict) else {}
    except (OSError, ValueError):
        return {}


def write_json(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, temporary = tempfile.mkstemp(prefix='.' + path.stem + '-', dir=path.parent)
    try:
        with os.fdopen(fd, 'w') as handle:
            json.dump(value, handle, indent=2)
            handle.write('\n')
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, path)
    finally:
        Path(temporary).unlink(missing_ok=True)


def release_listing_path():
    return runtime_home() / 'release.json'


def release_install_path():
    return runtime_home() / 'release-install.json'


def release_auto_path():
    """The release Orc last started installing by itself."""
    return runtime_home() / 'release-auto.json'


def check_release_listing(now, fetch=fetch_latest_tag, force=False):
    """Ask for the public repository's latest release when the last answer
    is an hour old (or immediately when force=True). A failed ask keeps the
    release it knew. Returns the resulting listing dict, or None if not a
    GitHub-hosted public install."""
    slug = github_slug(installed_source())
    if not slug:
        return None
    prior = read_json(release_listing_path())
    checked = prior.get('checkedAt')
    if not force and prior.get('slug') == slug and isinstance(checked, (int, float)) and 0 <= now - checked < RELEASE_LISTING_SECONDS:
        return prior
    listing = {'slug': slug, 'checkedAt': now}
    try:
        tag = fetch(slug)
        listing['latest'] = tag if release_tuple(tag) else ''
    except Exception as error:  # offline, rate limited, or GitHub answered nonsense
        listing['error'] = str(error) or type(error).__name__
        if prior.get('slug') == slug and release_tuple(prior.get('latest')):
            listing['latest'] = prior['latest']
    write_json(release_listing_path(), listing)
    return listing


def release_offer(now=None):
    """What the update banner shows: a release on GitHub newer than the one
    installed, or None. `canInstall` is false for a copy unpacked from an
    archive, which can only be replaced from the release page. The link is
    built from the approved source and a checked tag, never taken from GitHub."""
    slug = github_slug(installed_source())
    listing = read_json(release_listing_path())
    latest = release_tuple(listing.get('latest'))
    ours = installed_version()
    if not slug or listing.get('slug') != slug or not latest or not ours or latest <= ours:
        return None
    tag = 'v%d.%d.%d' % latest
    install = read_json(release_install_path())
    install = install if install.get('version') == tag else {}
    started = install.get('at')
    if install.get('state') == 'running' and (
            not isinstance(started, (int, float)) or (now or time.time()) - started > RELEASE_INSTALL_SECONDS):
        install = {'state': 'failed', 'reason': 'The update stopped before it finished. Try again.'}
    return {'version': tag, 'installed': 'v%d.%d.%d' % ours,
            'url': f'https://github.com/{slug}/releases/tag/{tag}',
            'canInstall': bool(read_state().get('repo')),
            'install': {key: install[key] for key in ('state', 'reason') if isinstance(install.get(key), str)}}


def auto_install_due(now=None):
    """The release automatic updates should install now, or None: nothing
    newer, a copy that can't update itself, an install already running, or
    one that failed within the last AUTO_RETRY_SECONDS."""
    now = time.time() if now is None else now
    offer = release_offer(now)
    if not offer or not offer['canInstall']:
        return None
    state = offer['install'].get('state')
    if state == 'running':
        return None
    started = read_json(release_install_path()).get('at')
    if state == 'failed' and isinstance(started, (int, float)) and 0 <= now - started < AUTO_RETRY_SECONDS:
        return None
    return offer['version']


def release_updated():
    """The release Orc installed by itself while it is still the one
    installed, for the banner's "Orc updated itself", or None."""
    slug = github_slug(installed_source())
    version = release_tuple(read_json(release_auto_path()).get('version'))
    if not slug or not version or version != installed_version():
        return None
    tag = 'v%d.%d.%d' % version
    return {'version': tag, 'url': f'https://github.com/{slug}/releases/tag/{tag}'}


def install_release(repo, version):
    """Fetch and install the public release the banner offered, through the
    same signed fast-forward the hourly check uses. Returns {state, reason}:
    `installed`, or `failed` with why it did not."""
    repo = Path(repo).expanduser().resolve()
    source_error = distribution_source_error(repo)
    if source_error:
        return {'state': 'failed', 'reason': source_error}
    reason = pull(repo)
    code = check(repo, explicit=True)
    target, ours = release_tuple(version), installed_version()
    if target and ours and ours >= target:
        return {'state': 'installed', 'reason': ''}
    if code:
        reason = read_state().get('reason') or reason
    if not reason:
        return {'state': 'failed', 'reason': 'The release has not reached this install’s update branch yet. '
                                             'Try again in a few minutes.'}
    return {'state': 'failed', 'reason': reason[:1].upper() + reason[1:]}


def background(repo):
    """The viewer's once-a-minute tick: look for a release now and then, or
    for a checkout install at GitHub's branch, and install what has not gone
    through once nobody is using Orc."""
    repo = Path(repo).expanduser().resolve()
    check_release_listing(time.time())
    reason = ''
    if release_check_due(repo, time.time()):
        reason = pull(repo)
    elif follows_main(repo):
        reason = follow_remote(repo, time.time())
    if reason:
        print(f'orc: {reason}', file=sys.stderr)
    return check(repo, retry=True)


def refresh(repo, foreground=False):
    """Pull, then promote, so `orc-ui open` and Update now bring in a PR merged
    on GitHub without a manual pull first. Offline fetch failures may still promote an approved
    local revision; source boundary violations block both steps."""
    repo = Path(repo).expanduser().resolve()
    source_error = distribution_source_error(repo)
    if source_error:
        print('orc: ' + source_error, file=sys.stderr)
        return 1
    reason = pull(repo)
    if reason:
        print(f'orc: {reason}; opening the installed release', file=sys.stderr)
    return check(repo, explicit=True, foreground=foreground)


def catch_up(repo, target, peer='The linked laptop'):
    """Update to a linked laptop's newer Orc. Returns {state, reason}: `newer`
    or `current` when nothing is needed, `updated` after a pull and install,
    `skipped` with why this checkout stayed where it is."""
    repo = Path(repo).expanduser().resolve()
    ours = installed_commit()
    if not target or target == ours:
        return {'state': 'current', 'reason': ''}
    if ours and has_commit(repo, target) and is_ancestor(repo, target, ours):
        return {'state': 'newer', 'reason': ''}
    source_error = distribution_source_error(repo)
    if source_error:
        return {'state': 'skipped', 'reason': source_error}
    reason = pull(repo)
    # pull() moves the runtime branch even where another branch is checked out.
    head = git(repo, 'rev-parse', '--verify', runtime_ref(repo))
    if not has_commit(repo, target):
        return {'state': 'skipped', 'reason': f"{peer}'s Orc is on a commit GitHub doesn't have yet."}
    if is_ancestor(repo, target, head):
        code = check(repo, ours)
        state = read_state()
        if code:
            return {'state': 'skipped', 'reason': state.get('reason') or 'The install failed.'}
        if state.get('repo') == str(repo):
            if state.get('state') in ('pending', 'installing'):
                return {'state': 'waiting', 'reason': state.get('reason', '')}
            if state.get('state') in ('failed', 'blocked'):
                return {'state': 'skipped', 'reason': state.get('reason', '')}
        return {'state': 'updated', 'reason': ''}
    if reason:
        # The pull says exactly what held it, such as a conflict and its fix.
        return {'state': 'skipped', 'reason': reason[:1].upper() + reason[1:].rstrip('.') + '.'}
    branch = runtime_ref(repo).removeprefix('refs/heads/')
    own = git(repo, 'rev-list', '--count', f'{branch}@{{upstream}}..{branch}')
    if own and own != '0':
        return {'state': 'skipped', 'reason': (
            f"This laptop's Orc checkout has {own} commit{'s' if own != '1' else ''} of its own, "
            f"so it didn't update to match {peer}.")}
    return {'state': 'skipped', 'reason': f"This laptop's Orc checkout couldn't fast-forward to {peer}'s version."}


def checkout_state(repo):
    """What the per-laptop version badges show: where the primary checkout
    stands against GitHub as of its last fetch, and what is installed."""
    import repo_state  # only the server asks this; an install must not need it
    repo = Path(repo).expanduser().resolve()
    branches = repo_state.known(repo).ask('branch standing', lambda: branch_standing(repo))
    update = status(repo)
    git_dir = _git_dir_fast(repo)
    return {**branches,
            'dirty': bool(git(repo, 'status', '--porcelain', '--untracked-files=normal')),
            'merging': bool(git_dir and (git_dir / 'MERGE_HEAD').exists()),
            'installed': installed_commit(), 'update': update['state'], 'updateReason': update['reason'],
            'waitingSince': update.get('waitingSince')}


def branch_standing(repo):
    """The part of checkout_state that holds until a branch moves."""
    ref = runtime_ref(repo)
    branch = ref[len('refs/heads/'):] if ref.startswith('refs/heads/') else ''
    upstream = git(repo, 'rev-parse', '--abbrev-ref', f'{branch}@{{upstream}}') if branch else ''
    counts = git(repo, 'rev-list', '--left-right', '--count', f'{ref}...{upstream}').split() if upstream else []
    ahead, behind = (int(counts[0]), int(counts[1])) if len(counts) == 2 else (None, None)
    return {'branch': branch, 'head': git(repo, 'rev-parse', '--verify', ref + '^{commit}'),
            'onBranch': bool(branch) and git(repo, 'symbolic-ref', '-q', 'HEAD') == ref,
            'upstream': upstream, 'ahead': ahead, 'behind': behind}


MERGE_LOCK_WAIT_SECONDS = 30
PUSH_SECONDS = 60


def merge_lock(repo):
    """The lock orc-merge-main holds, so a sync never merges into main while
    the merge queue lands a run there."""
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    try:
        import merge_queue
    except ImportError:
        # A copy without the merge queue has no orc-merge-main to wait for.
        return contextlib.nullcontext()
    runs = Path(os.environ.get('ORC_RUNS_DIR', '~/.orc/runs')).expanduser()
    path = merge_queue.lock_path(runs, _repo_path(repo).resolve())
    path.parent.mkdir(parents=True, exist_ok=True)
    handle = path.open('a+')
    deadline = time.monotonic() + MERGE_LOCK_WAIT_SECONDS
    while True:
        try:
            fcntl.flock(handle.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
            return handle
        except BlockingIOError:
            if time.monotonic() >= deadline:
                handle.close()
                return None
            time.sleep(0.1)


def _quiet(repo, *args, timeout=FETCH_SECONDS):
    # Hooks still run: post-merge reconciles VERSION and pre-push guards it.
    # The runtime check is deferred until the merge lock is released.
    try:
        return subprocess.run(['git', '-C', str(_repo_path(repo)), *args],
                              env={**git_env(), 'GIT_TERMINAL_PROMPT': '0', 'ORC_DEFER_RUNTIME_CHECK': '1'},
                              stdin=subprocess.DEVNULL, capture_output=True, text=True,
                              timeout=timeout, start_new_session=True)
    except subprocess.TimeoutExpired:
        return subprocess.CompletedProcess(args, 124, '', f'took longer than {timeout}s')


def _last_line(result):
    lines = (result.stderr or result.stdout or '').strip().splitlines()
    return lines[-1] if lines else f'exit {result.returncode}'


def sync(repo):
    """Bring the runtime branch level with GitHub by the push-and-pull skill's
    rules: merge, never rebase; push without force; when GitHub moved during
    the push, integrate and push once more. Generated files that conflict are
    built again; any other conflict aborts the merge. Returns {state, reason,
    received, pushed}: `synced`, `current`, `skipped` (nothing changed) or
    `failed`, and with a conflict its conflict_details as `conflict`."""
    repo = Path(repo).expanduser().resolve()
    result = {'state': 'skipped', 'reason': '', 'received': 0, 'pushed': 0}
    ref = runtime_ref(repo)
    branch = ref[len('refs/heads/'):] if ref.startswith('refs/heads/') else ''
    remote = git(repo, 'config', '--get', f'branch.{branch}.remote') if branch else ''
    merge = git(repo, 'config', '--get', f'branch.{branch}.merge') if branch else ''
    common = git(repo, 'rev-parse', '--path-format=absolute', '--git-common-dir')
    if not remote or not merge or not common:
        return {**result, 'reason': f'{branch or ref} has no GitHub branch to sync with.'}
    source_error = distribution_source_error(repo, remote)
    if source_error:
        return {**result, 'reason': source_error}
    if Path(common).parent.resolve() != repo:
        return {**result, 'reason': 'Only the primary Orc checkout can sync.'}
    if git(repo, 'symbolic-ref', '-q', 'HEAD') != ref:
        return {**result, 'reason': f'{repo} is not on {branch}. Switch it back to {branch}, then sync.'}
    if git(repo, 'rev-parse', '-q', '--verify', 'MERGE_HEAD'):
        return {**result, 'reason': f'{repo} is in the middle of a merge. Finish or abort it, then sync.'}
    if git(repo, 'status', '--porcelain', '--untracked-files=normal'):
        return {**result, 'reason': f'{repo} has uncommitted changes. Commit or stash them, then sync.'}
    old = installed_commit()
    start = git(repo, 'rev-parse', 'HEAD')
    lock = merge_lock(repo)
    if not lock:
        return {**result, 'reason': 'A merge to main is running. Try again in a minute.'}
    with lock:
        for attempt in (1, 2):
            fetched = _quiet(repo, 'fetch', '--quiet', remote, merge)
            if fetched.returncode:
                return {**result, 'reason': f'Could not fetch {remote}: {_last_line(fetched)}'}
            upstream = git(repo, 'rev-parse', '--verify', f'{branch}@{{upstream}}')
            if not is_ancestor(repo, upstream, 'HEAD'):
                sig_error = release_signature_error(repo, upstream)
                if sig_error:
                    record_refused(repo, upstream, sig_error)
                    return {**result, 'state': 'failed', 'reason': sig_error}
                head = git(repo, 'rev-parse', 'HEAD')
                rebuilt, conflicts, error = rebuilt_merge(repo, head, upstream, f'{remote}/{branch}')
                if git(repo, 'rev-parse', '-q', '--verify', 'MERGE_HEAD'):
                    # Started while the files were being built: not this sync's to abort.
                    return {**result, 'reason': f'{repo} is in the middle of a merge. Finish or abort it, then sync.'}
                if rebuilt:
                    moved = _quiet(repo, 'merge', '--ff-only', rebuilt, timeout=600)
                    error = _last_line(moved) if moved.returncode else ''
                elif not conflicts and not error:
                    merged = _quiet(repo, 'merge', '--no-edit', upstream, timeout=600)
                    if merged.returncode:
                        conflicts = git(repo, 'diff', '--name-only', '--diff-filter=U').splitlines()
                        error = _last_line(merged)
                        _quiet(repo, 'merge', '--abort')
                if conflicts:
                    return {**result, 'conflict': conflict_details(repo, head, upstream, conflicts), 'reason': (
                        f'Merging GitHub’s {branch} hit conflicts in {conflict_summary(conflicts)}. Nothing changed.')}
                if error:
                    return {**result, 'mergeTarget': upstream,
                            'reason': f'Merging GitHub’s {branch} failed: {error}'}
            set_pull_block(None)
            result['received'] = int(git(repo, 'rev-list', '--count', f'{start}..{upstream}') or 0)
            result['pushed'] = int(git(repo, 'rev-list', '--count', '--no-merges', f'{upstream}..HEAD') or 0)
            if is_ancestor(repo, 'HEAD', upstream):
                break
            pushed = _quiet(repo, 'push', remote, f'HEAD:{merge}', timeout=PUSH_SECONDS)
            if not pushed.returncode:
                break
            if attempt == 2 or 'rejected' not in (pushed.stderr or ''):
                return {**result, 'state': 'failed', 'reason': f'Pushing to {remote} failed: {_last_line(pushed)}'}
    if check(repo, old, explicit=True):
        return {**result, 'state': 'failed', 'reason': read_state().get('reason') or 'The install failed.'}
    result['state'] = 'current' if git(repo, 'rev-parse', 'HEAD') == start == upstream else 'synced'
    return result


ARTIFACT_REASON = ('This copy has no Git checkout, so it cannot update itself. Install it once more with '
                   'the latest Orc Installer to get automatic updates.')


def installed(repo, commit, artifact=False):
    """Publish provenance before a reconciled viewer can schedule a retry."""
    write_state({'repo': '' if artifact else str(_repo_path(repo).resolve()),
                 'desiredCommit': '' if artifact else commit, 'installedCommit': commit,
                 'state': 'current', 'reason': ARTIFACT_REASON if artifact else ''})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['check', 'retry', 'refresh', 'status', 'installed', 'prepare-ui', 'catch-up', 'sync',
                                           'install-release'])
    parser.add_argument('--version', default='')
    parser.add_argument('--repo', required=True)
    parser.add_argument('--old', default='')
    parser.add_argument('--commit', default='')
    parser.add_argument('--artifact', action='store_true')
    parser.add_argument('--foreground', action='store_true')
    parser.add_argument('--peer', default='The linked laptop')
    parser.add_argument('--result', default='')
    args = parser.parse_args()
    if args.action == 'prepare-ui':
        try:
            prepare_ui(Path(__file__).resolve().parents[1], None if args.artifact else args.repo)
        except (OSError, ValueError) as error:
            print(f'ERROR: {error}', file=sys.stderr)
            return 1
        return 0
    if args.action == 'catch-up':
        result = {**catch_up(args.repo, args.commit, args.peer), 'peerCommit': args.commit, 'at': time.time()}
        if args.result:
            Path(args.result).parent.mkdir(parents=True, exist_ok=True)
            Path(args.result).write_text(json.dumps(result) + '\n')
        print(json.dumps(result))
        return 0
    if args.action == 'sync':
        try:
            result = sync(args.repo)
        except Exception as error:  # the result file must never stay at running
            result = {'state': 'failed', 'reason': str(error) or type(error).__name__}
        result['at'] = time.time()
        if args.result:
            Path(args.result).parent.mkdir(parents=True, exist_ok=True)
            Path(args.result).write_text(json.dumps(result) + '\n')
        print(json.dumps(result))
        return 0 if result['state'] in ('synced', 'current') else 1
    if args.action == 'install-release':
        try:
            result = install_release(args.repo, args.version)
        except Exception as error:  # the result file must never stay at running
            result = {'state': 'failed', 'reason': str(error) or type(error).__name__}
        result.update(version=args.version, at=time.time())
        if args.result:
            write_json(args.result, result)
        print(json.dumps(result))
        return 0 if result['state'] == 'installed' else 1
    if args.action == 'status':
        print(json.dumps(status(args.repo)))
        return 0
    if args.action == 'installed':
        installed(args.repo, args.commit, artifact=args.artifact)
        return 0
    if args.action == 'refresh':
        return refresh(args.repo, foreground=args.foreground)
    if args.action == 'retry':
        return background(args.repo)
    return check(args.repo, args.old)


if __name__ == '__main__':
    sys.exit(main())
