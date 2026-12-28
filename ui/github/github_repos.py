"""GitHub repos for Add project and Set up GitHub: search the repos the gh
CLI's account can reach, clone one beside the user's other projects, and create
one for a project that has none. Every call goes through gh, so Orc holds no
GitHub token of its own."""
import collections
import json
import os
import re
import signal
import subprocess
import threading
import time

import integrations
from github_cli import is_auth_error
from settings_backup import gh_path

ACCOUNT_TTL = 300
SIGNED_OUT_TTL = 20
REPOS_TTL = 300
ORIGIN_TTL = 60
LIST_TIMEOUT = 60
CLONE_TIMEOUT = 900
SEARCH_LIMIT = 20
# Fewer projects than this under one folder says too little about where the
# user keeps them, so Add project asks instead.
SHARED_PARENT_MIN = 2

_REPO = re.compile(
    r'(?:(?:https?://|ssh://git@)github\.com/|git@github\.com:)?'
    r'([A-Za-z0-9][A-Za-z0-9-]*)/([A-Za-z0-9_.][A-Za-z0-9_.-]*?)(?:\.git)?/?',
    re.IGNORECASE)
_LOCK = threading.Lock()
_ACCOUNT = (0.0, None)
_ACCOUNT_GEN = 0
# True only while gh's last answer said it has no sign-in. A timeout or a
# network error leaves it False: Orc does not know, so it warns of nothing.
_SIGNED_OUT = False
_REPOS = (0.0, None)
_ORIGINS = {}


class GithubError(RuntimeError):
    pass


class NotFound(GithubError):
    pass


def repo_name(text):
    """owner/name from that form or from a GitHub URL, else None."""
    match = _REPO.fullmatch(text.strip()) if isinstance(text, str) else None
    if not match or match.group(2) in ('.', '..'):
        return None
    return '%s/%s' % match.groups()


# Only pass numeric Git status lines to the UI. Other messages can contain
# credential-bearing URLs, headers, local paths or arbitrary remote output.
_PROGRESS = re.compile(
    r'(?:remote: )?(?P<step>Enumerating objects|Counting objects|Compressing objects|'
    r'Receiving objects|Resolving deltas|Updating files|Checking out files|Filtering content):\s*'
    r'(?:(?P<percent>\d{1,3})%\s*\(\d+/\d+\)|\d+)'
    r'(?:,\s*(?P<received>[\d.]+ (?:bytes|[KMGT]iB))(?: \| [\d.]+ (?:bytes|[KMGT]iB)/s)?)?'
    r'(?:, done\.)?')
_CLONE_ERRORS = {
    'repository not found': 'Repository not found. Check the name and your GitHub access.',
    'authentication failed': 'GitHub authentication failed. Check your sign-in.',
    'permission denied': 'Permission denied. Check your GitHub access and destination folder.',
    'could not resolve host': 'Could not reach GitHub. Check your network connection.',
    'no space left': 'There is no space left on this device.',
}


def _clone_with_progress(command, env, timeout, progress):
    env.update(LC_ALL='C', GIT_PROGRESS_DELAY='0')
    with subprocess.Popen([*command, '--', '--progress'], env=env, start_new_session=True,
                          stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                          text=True, errors='replace') as process:
        expired = False

        def expire():
            nonlocal expired
            expired = True
            # gh runs git as a child, which also holds the output pipe.
            try:
                os.killpg(process.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass

        timer = threading.Timer(timeout, expire)
        timer.start()
        failure = 'Git could not clone the repository. Check your connection and access.'
        try:
            for raw in process.stdout:
                line = raw.strip()
                match = _PROGRESS.fullmatch(line)
                if match:
                    progress(dict(line=line, **match.groupdict()))
                else:
                    for reason, message in _CLONE_ERRORS.items():
                        if reason in line.lower():
                            failure = message
                            break
            code = process.wait()
            if expired:
                raise subprocess.TimeoutExpired(command, timeout)
            if code:
                raise GithubError(failure)
        finally:
            timer.cancel()


def _gh(*args, timeout=LIST_TIMEOUT, job='repos', progress=None):
    gh = gh_path()
    if not gh:
        raise GithubError('The gh CLI is not installed. Install it from https://cli.github.com.')
    env = dict(os.environ, GH_PROMPT_DISABLED='1', GH_NO_UPDATE_NOTIFIER='1', GIT_TERMINAL_PROMPT='0')
    integrations.note(job)
    try:
        if progress is not None:
            return _clone_with_progress([gh, *args], env, timeout, progress)
        result = subprocess.run([gh, *args], capture_output=True, text=True, env=env,
                                stdin=subprocess.DEVNULL, timeout=timeout)
    except subprocess.TimeoutExpired as error:
        raise GithubError('GitHub did not answer within %d seconds' % timeout) from error
    except OSError as error:
        raise GithubError('could not run gh: %s' % error) from error
    if result.returncode:
        detail = (result.stderr.strip() or result.stdout.strip()).splitlines()
        message = detail[-1] if detail else 'gh exited with %d' % result.returncode
        raise (NotFound if 'HTTP 404' in result.stderr else GithubError)(message)
    return result.stdout


def cached_account_state():
    """Return ``(checked, login, generation)`` without spawning ``gh``."""
    with _LOCK:
        checked, login = _ACCOUNT
        return bool(checked), login, _ACCOUNT_GEN


def _record_account(login, checked, signed_out):
    global _ACCOUNT, _ACCOUNT_GEN, _SIGNED_OUT, _REPOS
    with _LOCK:
        if not login or login != _ACCOUNT[1]:
            _REPOS = (0.0, None)
        _ACCOUNT = (checked, login)
        _ACCOUNT_GEN += 1
        _SIGNED_OUT = signed_out
        return login


def set_account(login):
    """Record a known GitHub login (or None) and advance the generation."""
    normalized = login.strip() if isinstance(login, str) and login.strip() else None
    return _record_account(normalized, time.monotonic(), normalized is None)


def clear_account_cache():
    """Forget any cached GitHub login so the next check asks gh again."""
    _record_account(None, 0.0, False)


def account(refresh=False):
    """The GitHub login gh is signed in as, or None. A sign-in made after the
    last look shows up within SIGNED_OUT_TTL seconds. When GitHub cannot be
    asked (a timeout, a network error) the last known login stands, and
    signed_out() stays False."""
    with _LOCK:
        checked, login = _ACCOUNT
        if not refresh and checked and time.monotonic() - checked < (ACCOUNT_TTL if login else SIGNED_OUT_TTL):
            return login
    signed_out = False
    try:
        login = _gh('api', 'user', '--jq', '.login', timeout=15).strip() or None
    except GithubError as error:
        signed_out = is_auth_error(str(error)) or 'HTTP 401' in str(error)
        if signed_out:
            login = None
        else:
            with _LOCK:
                login = _ACCOUNT[1]
    return _record_account(login, time.monotonic(), signed_out)


def signed_out(refresh=False):
    """True only when gh itself says it has no GitHub sign-in. A check that
    could not reach GitHub is not a sign-out."""
    login = account(refresh=refresh)
    with _LOCK:
        return login is None and _SIGNED_OUT


def _row(line):
    name, description, private, size = json.loads(line)
    repo = {'name': name, 'description': description or '', 'private': bool(private)}
    if isinstance(size, int) and size > 0:
        repo['sizeKiB'] = size
    return repo


_ROW_JQ = '[.full_name, .description, .private, .size] | @json'


def _all_repos():
    """Every repo the account owns, collaborates on or reaches through an
    organisation, most recently pushed first."""
    global _REPOS
    with _LOCK:
        fetched, repos = _REPOS
        if repos is None or time.monotonic() - fetched >= REPOS_TTL:
            out = _gh('api', '--paginate', 'user/repos?per_page=100&sort=pushed', '--jq', '.[] | ' + _ROW_JQ)
            repos = [_row(line) for line in out.splitlines() if line.strip()]
            _REPOS = (time.monotonic(), repos)
        return repos


def warm():
    """Fetch the repo list in the background, so opening Add project does not
    wait on it and the first search finds it ready."""
    def fetch():
        try:
            _all_repos()
        except GithubError:
            pass
    threading.Thread(target=fetch, name='github-repos-warm', daemon=True).start()


def search(query, limit=SEARCH_LIMIT):
    """The account's repos whose name holds every word of query, best match
    first. A full owner/name or GitHub URL also finds a repo outside them."""
    words = query.lower().split()
    named = repo_name(query)
    if named:
        words = [named.lower()]
    found = []
    for index, repo in enumerate(_all_repos()):
        full = repo['name'].lower()
        if all(word in full for word in words):
            short = full.partition('/')[2]
            first = words[0] if words else ''
            rank = 0 if full == first or short == first else 1 if short.startswith(first) else 2
            found.append((rank, index, repo))
    found.sort(key=lambda item: item[:2])
    repos = [dict(repo) for _rank, _index, repo in found[:limit]]
    if named and not any(repo['name'].lower() == named.lower() for repo in repos):
        try:
            repos.insert(0, _row(_gh('api', 'repos/' + named, '--jq', _ROW_JQ, timeout=15)))
        except GithubError:
            pass
    return repos


def clone_dir(projects, saved=None):
    """The ~-form folder new clones go in: the one the user chose before, else
    the folder that holds more of their projects than any other. None when
    neither says, so the caller asks."""
    if isinstance(saved, str) and saved.strip() and os.path.isdir(os.path.expanduser(saved)):
        return saved
    parents = collections.Counter(
        os.path.dirname(project.rstrip('/')) for project in projects
        if os.path.isdir(os.path.expanduser(project)))
    ranked = parents.most_common(2)
    if not ranked or ranked[0][1] < SHARED_PARENT_MIN or not ranked[0][0]:
        return None
    if len(ranked) > 1 and ranked[1][1] == ranked[0][1]:
        return None
    return ranked[0][0]


def origin(path):
    """The lowercased owner/name a folder's origin remote points at on GitHub,
    or None."""
    now = time.monotonic()
    hit = _ORIGINS.get(path)
    if hit and now - hit[0] < ORIGIN_TTL:
        return hit[1]
    try:
        url = subprocess.run(['git', '-C', path, 'config', '--get', 'remote.origin.url'],
                             capture_output=True, text=True, timeout=10).stdout.strip()
    except (OSError, subprocess.SubprocessError):
        url = ''
    name = repo_name(url) if 'github.com' in url.lower() else None
    name = name.lower() if name else None
    _ORIGINS[path] = (now, name)
    return name


def local_projects(catalog):
    """Group usable launch checkouts by GitHub repo, including hidden copies."""
    local = {}
    for path, row in catalog:
        name = row["githubRepo"]
        if name:
            local.setdefault(name.lower(), []).append(path)
    return local


def clone(name, directory, progress=None):
    """Clones owner/name into its own folder under directory. Returns (path,
    cloned); cloned is False when that folder already held a clone of it."""
    path = os.path.join(directory, name.partition('/')[2])
    if os.path.lexists(path):
        _ORIGINS.pop(path, None)
        if os.path.exists(os.path.join(path, '.git')) and origin(path) == name.lower():
            return path, False
        raise GithubError('%s already exists and is not a clone of %s' % (path, name))
    _gh('repo', 'clone', name, path, timeout=CLONE_TIMEOUT, job='actions', progress=progress)
    return path, True


def owners(login):
    """Who a new repository can belong to: the account, then its organisations.
    An account whose organisations cannot be read still has its own name."""
    try:
        orgs = _gh('api', '--paginate', 'user/orgs?per_page=100', '--jq', '.[].login', timeout=15).split()
    except GithubError:
        orgs = []
    return [login, *orgs]


def commit_identity():
    """The current sign-in, never a cached login or the profile's email."""
    # remote_url always publishes to github.com, never a different gh host.
    if (os.environ.get('GH_HOST') or 'github.com').lower() != 'github.com':
        raise GithubError('Check your github.com sign-in.')
    user = json.loads(_gh('api', 'user', '--jq', '{id, login}', timeout=15))
    login = user.get('login') if isinstance(user, dict) else None
    if (not isinstance(login, str) or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9-]{0,38}', login)
            or type(user.get('id')) is not int or user['id'] <= 0):
        raise GithubError('Could not verify the signed-in GitHub account.')
    return login, f"{user['id']}+{login}@users.noreply.github.com"


def suggested_name(folder):
    """A folder's name as GitHub would store it: anything else becomes a dash."""
    name = re.sub(r'[^A-Za-z0-9_.-]+', '-', folder).strip('-')
    name = re.sub(r'(?:\.git)+$', '', name, flags=re.IGNORECASE)[:100]
    return name if repo_name('owner/' + name) == 'owner/' + name else 'project'


def availability(name):
    """Whether owner/name can be this project's repository: ``free``,
    ``taken``, or ``empty`` for one the account runs that has no commits yet,
    which is what a setup that stopped halfway leaves behind."""
    try:
        info = json.loads(_gh('api', 'repos/' + name, timeout=15))
    except NotFound:
        return {'state': 'free'}
    # GitHub answers a renamed repository's old name with the new one.
    if not isinstance(info, dict) or not isinstance(info.get('full_name'), str):
        raise GithubError('Could not verify this GitHub repository.')
    if info['full_name'].lower() != name.lower():
        return {'state': 'free'}
    permissions, private = info.get('permissions'), info.get('private')
    visibility = 'private' if private else 'public'
    if (isinstance(permissions, dict) and permissions.get('admin') is True
            and isinstance(private, bool) and info.get('visibility', visibility) == visibility
            and json.loads(_gh('api', 'repos/%s/branches?per_page=1' % name, timeout=15)) == []):
        return {'state': 'empty', 'private': private}
    return {'state': 'taken'}


def create(name, private):
    """Create an empty owner/name on GitHub."""
    global _REPOS
    try:
        _gh('repo', 'create', name, '--private' if private else '--public', job='actions')
    except GithubError as error:
        # An organisation's private repository the account cannot see looks
        # free until GitHub refuses the name.
        if 'already exists' in str(error).lower():
            raise GithubError('%s is taken. Choose another name.' % name) from error
        raise
    with _LOCK:
        _REPOS = (0.0, None)


def remote_url(name):
    """owner/name's address in the protocol gh uses for Git."""
    if _gh('config', 'get', 'git_protocol', '--host', 'github.com', timeout=15).strip() == 'ssh':
        return 'git@github.com:%s.git' % name
    return 'https://github.com/%s.git' % name


def empty_remote(name, private, wanted=lambda: True):
    """Create an empty repository or resume an interrupted setup. The caller
    holds the GitHub setup lock through the push. None means it was cancelled."""
    found = availability(name)
    if found['state'] == 'taken':
        raise GithubError('%s is taken. Choose another name.' % name)
    if found['state'] == 'empty' and found['private'] != private:
        raise GithubError('%s already exists and is %s.' % (name, 'private' if found['private'] else 'public'))
    url = remote_url(name)
    if not wanted():
        return None
    if found['state'] == 'free':
        create(name, private)
    return url


def forget_origin(path):
    """A folder's origin just changed, so the next look reads it again."""
    _ORIGINS.pop(path, None)
