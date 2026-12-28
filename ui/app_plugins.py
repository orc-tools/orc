"""Trusted application packages, distinct from Claude/Codex harness plugins."""

from concurrent.futures import ThreadPoolExecutor
import contextlib
from datetime import date
import fcntl
import hashlib
import importlib.util
import base64
import json
import os
from pathlib import Path, PurePosixPath
import re
import shlex
import shutil
import stat
import subprocess
import tarfile
import tempfile
import threading
import time
import sys
import zipfile
from urllib.parse import unquote, urlsplit

import windows_host
from install_home import configured_target
from review_context import github_origin


ROOT = Path(__file__).resolve().parents[1]
IDENTIFIER = re.compile(r'[a-z][a-z0-9-]{0,63}\Z')
# A file that a stylesheet names beside itself: no path from the root, no scheme, no part of an SVG.
RELATIVE_CSS_URL = re.compile(r'''url\((['"]?)(?![/#'"]|%23|[a-zA-Z][a-zA-Z0-9+.-]*:)''')
# Lower case, as github_origin() reports a checkout's origin.
GITHUB_REPOSITORY = re.compile(r'[a-z0-9-]+/[a-z0-9_.-]+\Z')
# worktreeServers is still accepted so a package an older Orc installed keeps
# loading, but core runs its own dev servers and never loads one from a package.
KINDS = {'theme', 'frontend', 'backend', 'commands', 'railsHelpers', 'skills', 'externalService', 'harness', 'worktreeServers', 'sendOffs', 'repositoryRules',
         'githubDeploymentWorkflows', 'buildGuides', 'verificationGuides', 'projectChecks', 'reviewProvider',
         'qaGregGuides', 'qaReproduction', 'qaAccess', 'qaBrowser', 'qaWindow', 'qaSetupFixes', 'pullRequestReviewer', 'pullRequestRelay', 'terminal', 'turnPolicy', 'startChoice'}
# The one-line texts a start choice gives the composer and its runs, and how
# long each may be.
START_CHOICE_TEXTS = {'name': 24, 'line': 60, 'verb': 40, 'busy': 24}
# A check a plugin names for a repository runs before every push, or once
# before a branch's first push.
PROJECT_CHECK_KEYS = {'id', 'label', 'command', 'args', 'when', 'timeoutMinutes'}
# What a project check's arguments may name; `orc-check project` fills them in.
PROJECT_CHECK_TOKENS = ('{runDir}', '{checkout}')
PROJECT_CHECK_TIMEOUT_MINUTES = 10
PROJECT_CHECK_TIMEOUT_MAX = 120
# A QA browser host pattern: host labels, where `*` stands for one or more
# characters of a single label (ui/js/qa-plugins.js matches them).
QA_HOST = re.compile(r'(?:[a-z0-9*](?:[a-z0-9*-]{0,61}[a-z0-9*])?\.)+[a-z0-9*](?:[a-z0-9*-]{0,61}[a-z0-9*])?\Z')
# Agents core launches itself; a harness package adds others beside them.
CORE_AGENTS = ('claude', 'codex')
# Agents built into core (ui/<agent>/) that it offers only while their CLI is
# signed in. No package may claim their ids.
BUILTIN_AGENTS = ('gemini',)
HOST_THEME_IDS = {'theme', 'fun-mode', 'orc-embedded', 'orc-questions-only', 'orc-actions-loading', 'pwa-offline'}
# The package contract's version. It is also the theme surface's
# (app-plugins/theme-surface.json, which must match it) and rises when that
# surface drops a promise. Older packages still load, marked as made for an
# older Orc.
API_VERSION = 4
PLATFORMS = ('darwin', 'linux', 'win32')
_PLATFORM_NAMES = {'darwin': 'macOS', 'linux': 'Linux', 'win32': 'Windows'}
# Bundled packages retired or moved by a release, by their old manifest names.
RETIRED_THEMES = {'forest': 'Forest', 'hive': 'Hive', 'comic-strip': 'Comic Strip', 'grand-theft-orc': 'Grand Theft Orc', 'ninetyseven': 'Orcsoft 97', 'pocket': 'Pocket', 'silent-night': 'Silent Night',
                  'lantern': 'Lantern Festival', 'sporelight': 'Sporelight'}
RETIRED_BUNDLED = {
    'msn': 'MSN Messenger',
    'usage': 'Subscription usage',
    'christmas': 'Christmas',
    'rapids': 'Rapids',
    'spooky': 'Spooky',
    'sprinkles': 'Sprinkles',
    'uwu': 'Uwu',
    'gemini': 'Gemini',
    'worktree-servers': 'Worktree servers',
    'instructions': 'Instructions',
    'sticky-notes': 'Sticky notes',
    'reminders': 'Reminders',
}
# Bundled packages renamed in a later release: old id -> new id.
RENAMED_BUNDLED = {
    'hawkins': 'upside-down',
    'ocean': 'jellyfish',
    'leonida': 'grand-theft-orc',
}


def saved_theme(theme):
    """Resolve a theme saved by an earlier release, preserving its colour scheme."""
    name = theme["funMode"]
    resolved = RENAMED_BUNDLED.get(name, name)
    return {**theme, "funMode": "swamp" if resolved in RETIRED_THEMES else resolved}


# Packages whose core support was removed: a pinned or linked copy could no
# longer run, so its record goes on upgrade too. Its files stay on disk.
REMOVED_PACKAGES = {
    "tailscale": "Tailscale",
    'github': 'GitHub',
    'cloudflare': 'Cloudflare',
    'figma': 'Figma',
    **RETIRED_THEMES,
    'leonida': 'Grand Theft Orc',
    'memory-bank': 'Memory bank',
    'project-memory': 'Project Memory',
    'radio': 'Radio',
    # Part of core now: a pinned or linked copy would offer a second set of
    # presets and its orc-routes would shadow core's bin/orc-routes.
    'orchestrate': 'Orchestrate',
    # Built into Orc again (ui/js/send-offs.js, Settings -> Appearance): a
    # private copy would sit in the Plugins list switching nothing.
    'send-offs': 'Send-offs',
    # Built into Orc again (ui/js/secrets.js, bin/orc-secret, Settings -> Account):
    # a pinned or linked copy would shadow core's bin/orc-secret and duplicate cards.
    'secrets': 'Secrets',
    # Built into core (ui/ship_when_done.py, ui/js/ship-when-done.js, Settings -> Projects):
    # a pinned or linked copy would run a second watch loop and show a duplicate toggle.
    'auto-merge': 'Auto merge',
    # Built into core (ui/skills_api.py, ui/skills_store.py, bin/orc-skills, Settings -> Skills):
    # a pinned or linked copy would keep plugin-owned orc-skills links over core's bin/orc-skills.
    'skills-manager': 'Skills',
    # Built into core (ui/files_browser_api.py, ui/file_actions.py, ui/js/files-panel.js, Settings -> General):
    # a pinned or linked copy would duplicate file-action settings under Plugins.
    'files-browser': 'Files browser',
    'qa-director': 'QA Director',
}
# Optional packages an older Orc switched on only for being new to the
# catalog. Each is switched off once where that is how it came on (it is in
# upgradeAdopted without an adoption flag); switching it back on sticks.
UNASKED_ADOPTIONS = ('rex',)
UNASKED_ADOPTIONS_UNDONE = 'unaskedAdoptionsUndone'
# What a linked package may contribute: the browser reloads these from the
# folder as it changes, while code core imports would keep a stale copy.
LINKABLE = {'theme', 'frontend'}


class PluginError(ValueError):
    pass


class Conflict(PluginError):
    pass


class GitFailure(PluginError):
    """Git refused a source. ``kind`` says why, for the Install from Git
    form: ``auth`` (sign-in turned down), ``missing`` (no such repository),
    ``branch`` (no such branch) or ``other``; ``stderr`` is Git's own text.
    ``kinds`` holds the reason each address tried gave."""
    def __init__(self, message, kind='other', stderr='', transport=None):
        super().__init__(message)
        self.kind = kind
        self.kinds = {kind}
        self.stderr = stderr
        self.transport = transport


# Page links Install from Git reads, as (host, the repository path, the rest
# after the branch marker). GitLab nests groups, so its path runs to "/-/".
_GIT_PAGE_LINKS = (
    re.compile(r'https?://(?:www\.)?(github\.com)/([\w.-]+/[\w.-]+?)(?:\.git)?(?:/(?:tree|blob)/(.+?))?/?'),
    re.compile(r'https?://(gitlab\.com)/([\w.-]+(?:/[\w.-]+)+?)(?:\.git)?(?:/-/(?:tree|blob)/(.+?))?/?'),
    re.compile(r'https?://(bitbucket\.org)/([\w.-]+/[\w.-]+?)(?:\.git)?(?:/src/(.+?))?/?'),
)
_GIT_HTTPS = re.compile(r'https://([\w.-]+(?::\d+)?)/([\w./~-]+?)(?:\.git)?/?')
_GIT_SSH = re.compile(r'(?:ssh://)?git@([\w.-]+)[:/]([\w./~-]+?)(?:\.git)?/?')


def parse_git_link(text):
    """What a pasted repository address or page link names: ``host``,
    ``path`` (owner/repo), ``rest`` (the branch and folder after a page
    link's tree marker, still joined, since a branch may hold slashes) and
    the ``https`` and ``ssh`` clone addresses. None for anything else, such
    as a local folder, which is used as typed."""
    raw = re.split(r'[?#]', str(text or '').strip(), maxsplit=1)[0]
    for pattern in _GIT_PAGE_LINKS:
        match = pattern.fullmatch(raw)
        if match:
            host, path, rest = match.groups()
            if host == 'gitlab.com' and path.endswith('.git') and not rest:
                path = path[:-4]
            break
    else:
        match = _GIT_HTTPS.fullmatch(raw) or _GIT_SSH.fullmatch(raw)
        if not match:
            return None
        (host, path), rest = match.groups(), None
    rest = unquote((rest or '').strip('/'))
    return {'host': host.lower(), 'path': path, 'rest': rest,
            'https': 'https://%s/%s.git' % (host.lower(), path),
            'ssh': 'git@%s:%s.git' % (host.lower().split(':')[0], path)}


def split_branch_path(rest, branches):
    """Splits a page link's ``rest`` into (branch, folder) using the
    repository's real branch names: the longest branch the path starts with
    wins, so ``release/3.0/allsafe`` is branch ``release/3.0`` when that
    branch exists. With no match the first part is taken as the branch."""
    parts = [part for part in rest.split('/') if part]
    for size in range(len(parts), 0, -1):
        if '/'.join(parts[:size]) in branches:
            return '/'.join(parts[:size]), '/'.join(parts[size:])
    return (parts[0], '/'.join(parts[1:])) if parts else ('', '')


def git_failure(stderr, source, branch=None):
    """A GitFailure naming what went wrong, in words, from Git's output."""
    text = stderr if isinstance(stderr, str) else (stderr or b'').decode(errors='replace')
    low = text.lower()
    link = parse_git_link(source)
    host = {'github.com': 'GitHub', 'gitlab.com': 'GitLab', 'bitbucket.org': 'Bitbucket'}.get(
        link['host'], link['host']) if link else 'The server'
    name = link['path'] if link else source
    transport = 'ssh' if link and _GIT_SSH.fullmatch(source) else 'https' if link else None
    if branch and ('remote branch' in low and 'not found' in low or "couldn't find remote ref" in low):
        return GitFailure('%s has no branch %s.' % (name, branch), 'branch', text, transport)
    if any(sign in low for sign in ('could not read username', 'terminal prompts disabled', 'authentication failed',
                                     'permission denied', 'host key verification failed',
                                     'invalid username or password', 'returned error: 403', 'returned error: 401')):
        if transport == 'ssh':
            return GitFailure("%s turned down this device's SSH key for %s. HTTPS sign-in may still work." % (host, name),
                              'auth', text, transport)
        return GitFailure("%s turned down this device's HTTPS sign-in for %s. An SSH key may still work." % (host, name),
                          'auth', text, transport)
    if any(sign in low for sign in ('repository not found', 'not found', 'does not appear to be a git repository',
                                     'does not exist', 'no such file')):
        return GitFailure("Orc could not find the repository %s. Check the address, or that this device's Git sign-in "
                          "can see it." % name, 'missing', text, transport)
    return GitFailure('Git could not read the source/revision; check access with your existing credentials',
                      'other', text, transport)


_IMPORT_LOCK = threading.Lock()
_import_depth = 0
_saved_dont_write_bytecode = False


@contextlib.contextmanager
def no_bytecode():
    """Keep bytecode off across overlapping plugin imports on request threads."""
    global _import_depth, _saved_dont_write_bytecode
    with _IMPORT_LOCK:
        if _import_depth == 0:
            _saved_dont_write_bytecode = sys.dont_write_bytecode
            sys.dont_write_bytecode = True
        _import_depth += 1
    try:
        yield
    finally:
        with _IMPORT_LOCK:
            _import_depth -= 1
            if _import_depth == 0:
                sys.dont_write_bytecode = _saved_dont_write_bytecode


def load_package_module(name, root, entry):
    root = Path(root).resolve()
    spec = importlib.util.spec_from_file_location(name, root / entry, submodule_search_locations=[str(root)])
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    try:
        with no_bytecode():
            spec.loader.exec_module(module)
    except BaseException:
        sys.modules.pop(name, None)
        raise
    return module


_CACHED_LOCK = threading.RLock()
_cached = {}


def cached_module(prefix, root, entry):
    """``root/entry`` imported once per package directory, which differs for
    every revision. It is a package rooted at ``root``, so it imports its
    siblings relatively."""
    root = Path(root).resolve()
    name = prefix + hashlib.sha256(str(root).encode()).hexdigest()[:24]
    with _CACHED_LOCK:
        if name not in _cached:
            _cached[name] = load_package_module(name, root, entry)
        return _cached[name]


def enabled_module(registry, identifier, entry):
    """``entry`` of package ``identifier`` while that package is enabled, else
    None. Core reads a package this way outside the server's plugin runtime,
    such as the Vaults store from the run hook."""
    root = registry.enabled_root(identifier)
    return cached_module('orc_%s_' % identifier.replace('-', '_'), root, entry) if root else None


def _validate_catalog_shortcuts(shortcuts):
    """A global shortcut a package lists in Settings before it is turned on."""
    if not isinstance(shortcuts, list):
        raise PluginError('catalogShortcuts must be a list')
    for entry in shortcuts:
        if (not isinstance(entry, dict) or entry.get('scope') != 'global'
                or not all(isinstance(entry.get(key), str) and entry[key].strip() for key in ('id', 'label'))
                or not IDENTIFIER.fullmatch(entry['id'])
                or not isinstance(entry.get('note', ''), str)
                or not isinstance(entry.get('keys'), list) or not entry['keys']
                or not all(isinstance(key, str) and key for key in entry['keys'])):
            raise PluginError('Each catalog shortcut needs an id, a label, keys and the global scope')


def _validate_qa_browser(root, spec, *, _resolved_root=None, _regular_files=None):
    """Toolbar buttons and a page script for the QA window's browser, on the
    hosts the plugin names."""
    if not isinstance(spec, dict) or spec.keys() != {'hosts', 'script', 'buttons'}:
        raise PluginError('QA browser requires hosts, script and buttons')
    hosts = spec['hosts']
    if not isinstance(hosts, list) or not hosts or not all(isinstance(host, str) and QA_HOST.fullmatch(host) for host in hosts):
        raise PluginError('QA browser hosts must be host names, where * stands for part of one label')
    if not str(spec['script']).endswith('.js'):
        raise PluginError('QA browser script must be a .js file')
    package_file(root, spec['script'], _resolved_root=_resolved_root, _regular_files=_regular_files)
    buttons = spec['buttons']
    if not isinstance(buttons, list) or not buttons or not all(
            isinstance(button, dict) and button.keys() == {'id', 'label'}
            and isinstance(button['id'], str) and IDENTIFIER.fullmatch(button['id'])
            and isinstance(button['label'], str) and button['label'].strip() and len(button['label']) <= 40
            for button in buttons):
        raise PluginError('QA browser buttons need an id and a label of at most 40 characters')
    if len({button['id'] for button in buttons}) != len(buttons):
        raise PluginError('QA browser button ids must be unique')


QA_FIX_KEYS = {'id', 'match', 'reason', 'explain', 'command'}


def _validate_qa_setup_fixes(spec):
    """Known app-setup failures the QA window explains: a pattern over the
    end of a stopped process's log, the reason in words, and the one command
    that fixes it, which runs only when the person presses Run it."""
    if not isinstance(spec, list) or not spec:
        raise PluginError('QA setup fixes must be a non-empty list')
    for fix in spec:
        if not isinstance(fix, dict) or fix.keys() != QA_FIX_KEYS:
            raise PluginError('Each QA setup fix needs id, match, reason, explain and command')
        if not isinstance(fix['id'], str) or not IDENTIFIER.fullmatch(fix['id']):
            raise PluginError('QA setup fix ids must be lowercase identifiers')
        for key, limit in (('match', 400), ('reason', 120), ('explain', 400), ('command', 200)):
            if not isinstance(fix[key], str) or not fix[key].strip() or len(fix[key]) > limit:
                raise PluginError('QA setup fix %s must be text of at most %d characters' % (key, limit))
        if '\n' in fix['command']:
            raise PluginError('A QA setup fix command must be one line')
        try:
            re.compile(fix['match'])
        except re.error as error:
            raise PluginError('QA setup fix %s has a bad pattern: %s' % (fix['id'], error)) from None
    if len({fix['id'] for fix in spec}) != len(spec):
        raise PluginError('QA setup fix ids must be unique')


def _validate_start_choice(spec):
    """A way to start a run, which the composer lists after Build and Build &
    ship. Its run plans, so Start work can build what it settles."""
    if not isinstance(spec, dict) or not START_CHOICE_TEXTS.keys() <= spec.keys() <= START_CHOICE_TEXTS.keys() | {'design'}:
        raise PluginError('A start choice needs name, line, verb and busy, and may add design')
    for key, limit in START_CHOICE_TEXTS.items():
        text = spec[key]
        if not isinstance(text, str) or not text.strip() or len(text) > limit or len(text.splitlines()) != 1:
            raise PluginError('Start choice %s must be one line of at most %d characters' % (key, limit))
    if not isinstance(spec.get('design', False), bool):
        raise PluginError('Start choice design must be a boolean')


def relative_path(value):
    if not isinstance(value, str) or not value or '\\' in value:
        raise PluginError('Package paths must be relative POSIX paths')
    path = PurePosixPath(value)
    if path.is_absolute() or any(part in ('', '.', '..') for part in value.split('/')):
        raise PluginError('Package path escapes its root: ' + value)
    return path


def package_file(root, value, *, _resolved_root=None, _regular_files=None):
    rel = relative_path(value)
    path = root / rel
    if _regular_files is not None:
        if rel.as_posix() not in _regular_files:
            raise PluginError('Missing or unsafe package file: ' + value)
        return path
    resolved_root = _resolved_root if _resolved_root is not None else root.resolve()
    if not path.is_file() or path.is_symlink() or not path.resolve().is_relative_to(resolved_root):
        raise PluginError('Missing or unsafe package file: ' + value)
    return path


def _validate_theme_declarative(root, theme, *, _resolved_root=None, _regular_files=None):
    if 'favicon' in theme:
        fav = theme['favicon']
        if not isinstance(fav, str) or not fav.strip():
            raise PluginError('Theme favicon must be a package image path or data:image/ URL')
        if fav.startswith('data:'):
            if not fav.startswith('data:image/'):
                raise PluginError('Inline theme favicon must be a data:image/ URL')
        else:
            if Path(fav).suffix.lower() not in ('.svg', '.png', '.ico'):
                raise PluginError('Theme favicon file must be .svg, .png or .ico')
            package_file(root, fav, _resolved_root=_resolved_root, _regular_files=_regular_files)
    if 'announce' in theme:
        ann = theme['announce']
        if isinstance(ann, str):
            if not ann.strip():
                raise PluginError('Theme announce must not be empty')
        elif isinstance(ann, dict):
            if not ann or set(ann) - {'on', 'off'} or 'on' not in ann or not all(
                    isinstance(val, str) and val.strip() for val in ann.values()):
                raise PluginError('Theme announce object requires non-empty "on" (and optional "off") strings')
        else:
            raise PluginError('Theme announce must be a string or {"on", "off"}')
    if 'backdrop' in theme:
        backdrop = theme['backdrop']
        if not isinstance(backdrop, dict) or set(backdrop) - {'id', 'className', 'count'}:
            raise PluginError('Theme backdrop accepts only id, className and count')
        cls = backdrop.get('className')
        count = backdrop.get('count')
        if not isinstance(cls, str) or not re.fullmatch(r'[A-Za-z_][A-Za-z0-9_ -]*', cls.strip()):
            raise PluginError('Theme backdrop requires a valid CSS className')
        if type(count) is not int or not (1 <= count <= 64):
            raise PluginError('Theme backdrop count must be an integer between 1 and 64')
        if 'id' in backdrop and (not isinstance(backdrop['id'], str) or not IDENTIFIER.fullmatch(backdrop['id'])):
            raise PluginError('Theme backdrop id must be a valid identifier')


def trust(data):
    """'no-code' when a package adds only styles and pictures, 'runs-code'
    when any part of it runs as a program with the person's permissions."""
    contributes = data.get('contributes', {})
    theme = contributes.get('theme') or {}
    if set(contributes) - {'theme'} or any(key in theme for key in ('scene', 'components', 'townlet')):
        return 'runs-code'
    return 'no-code'


_FORBIDDEN_PACKAGE_NAMES = frozenset({'.git', '.env', 'node_modules', '__pycache__'})
_CATALOG_POLICY_LOCK = threading.RLock()
_CATALOG_POLICY_CACHE = {}
_CATALOG_POLICY_FIND_CACHE = {}
_SHARED_CACHE_LOCK = threading.RLock()
_SHARED_MANIFEST_CACHE = {}
_SHARED_SCAN_CACHE = {}
_SHARED_DIGEST_CACHE = {}
_UNSET = object()
_REAL_THREAD = threading.Thread


def _map_io(fn, items):
    """Run read-only package I/O in parallel unless threading.Thread is patched."""
    if len(items) <= 1 or threading.Thread is not _REAL_THREAD:
        return [fn(item) for item in items]
    with ThreadPoolExecutor(max_workers=min(8, len(items))) as pool:
        return list(pool.map(fn, items))


def _find_catalog_policy(base):
    base_str = str(base)
    try:
        base_st = os.stat(base_str)
    except OSError:
        return None
    dir_stamp = (base_st.st_mtime_ns, base_st.st_ino)
    with _CATALOG_POLICY_LOCK:
        cached = _CATALOG_POLICY_FIND_CACHE.get(base_str)
    if cached is not None and cached[0] == dir_stamp:
        parent_dir = cached[1]
        if parent_dir is None:
            return None
        try:
            st = os.stat(os.path.join(parent_dir, 'catalog_policy.py'))
        except OSError:
            st = None
        if st is not None and stat.S_ISREG(st.st_mode):
            return parent_dir, (st.st_ino, st.st_size, st.st_mtime_ns)
    candidates = []
    try:
        with os.scandir(base_str) as entries:
            for entry in entries:
                if not entry.is_dir(follow_symlinks=True):
                    continue
                candidate = os.path.join(entry.path, 'catalog_policy.py')
                try:
                    st = os.stat(candidate)
                except OSError:
                    continue
                if stat.S_ISREG(st.st_mode):
                    candidates.append((entry.name, entry.path, (st.st_ino, st.st_size, st.st_mtime_ns)))
    except OSError:
        return None
    if not candidates:
        if base_str == str(ROOT):
            with _CATALOG_POLICY_LOCK:
                _CATALOG_POLICY_FIND_CACHE[base_str] = (dir_stamp, None)
        return None
    candidates.sort(key=lambda item: item[0])
    _, parent_dir, stamp = candidates[0]
    with _CATALOG_POLICY_LOCK:
        _CATALOG_POLICY_FIND_CACHE[base_str] = (dir_stamp, parent_dir)
    return parent_dir, stamp


def catalog_policy(root=ROOT):
    """Optional checkout-local catalog policy module, if one is present."""
    resolved_root = Path(root).resolve()
    bases = (resolved_root,) if resolved_root == ROOT else (resolved_root, ROOT)
    found = None
    for base in bases:
        found = _find_catalog_policy(base)
        if found is not None:
            break
    if found is None:
        return None
    parent_dir, stamp = found
    with _CATALOG_POLICY_LOCK:
        cached = _CATALOG_POLICY_CACHE.get(parent_dir)
        if cached is not None and cached[0] == stamp:
            return cached[1]
        module = cached_module('orc_catalog_policy_', parent_dir, 'catalog_policy.py')
        _CATALOG_POLICY_CACHE[parent_dir] = (stamp, module)
        return module


def _validate_deployment_workflows(workflows):
    if not isinstance(workflows, dict):
        raise PluginError('Deployment workflows must map GitHub repositories to triggers')
    for slug, triggers in workflows.items():
        if not GITHUB_REPOSITORY.fullmatch(slug) or not isinstance(triggers, dict) or not triggers:
            raise PluginError('Invalid repository or triggers for deployment workflows')
        for trigger, rule in triggers.items():
            required = {'workflow', 'environment', 'deployJob'}
            if (trigger not in {'defaultBranch', 'otherBranch', 'dispatch'} or not isinstance(rule, dict)
                    or not required <= rule.keys() <= required | {'supersededStep', 'skippedJob'}):
                raise PluginError('Invalid deployment workflow trigger or fields')
            if any(not isinstance(v, str) or not v.strip() or not v.isprintable() or len(v) > 256
                   for v in rule.values()):
                raise PluginError('Deployment workflow fields must be short, printable strings')
            if not re.fullmatch(r'[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.ya?ml', rule['workflow']):
                raise PluginError('Deployment workflow must be a YAML filename')


def _validate_walked_tree(root, key):
    """Derive regular-file set and tree validation error from a ``tree_key`` tuple."""
    top, entries = key
    if stat.S_ISLNK(top) or not stat.S_ISDIR(top):
        return None, 'Package must be a real directory'
    root_prefix = str(root).rstrip(os.sep) + os.sep
    regular_files = set()
    for entry_path, mode, _, _, _ in entries:
        if stat.S_ISLNK(mode) or not (stat.S_ISDIR(mode) or stat.S_ISREG(mode)):
            return None, 'Packages cannot contain symlinks or special files: ' + entry_path
        if os.path.basename(entry_path) in _FORBIDDEN_PACKAGE_NAMES:
            return None, 'Package contains local state: ' + entry_path
        if stat.S_ISREG(mode):
            rel = entry_path[len(root_prefix):] if entry_path.startswith(root_prefix) else os.path.relpath(entry_path, str(root))
            regular_files.add(rel.replace(os.sep, '/'))
    return frozenset(regular_files), None


def _walk_package_tree(root):
    """Walk ``root`` once with lstat/scandir for both cache keying and validation."""
    root_str = str(root)
    try:
        top = os.lstat(root_str).st_mode
    except OSError:
        return None, None, 'Package must be a real directory'
    if stat.S_ISLNK(top) or not stat.S_ISDIR(top):
        return None, None, 'Package must be a real directory'
    entries = []
    regular_files = set()
    walk_error = None
    pending = [(root_str, '')]
    while pending:
        folder, prefix = pending.pop()
        try:
            with os.scandir(folder) as found:
                for entry in found:
                    try:
                        info = entry.stat(follow_symlinks=False)
                    except OSError:
                        return None, None, walk_error or ('Packages cannot contain symlinks or special files: ' + entry.path)
                    mode = info.st_mode
                    entries.append((entry.path, mode, info.st_size, info.st_mtime_ns, info.st_ctime_ns))
                    if stat.S_ISLNK(mode) or not (stat.S_ISDIR(mode) or stat.S_ISREG(mode)):
                        if walk_error is None:
                            walk_error = 'Packages cannot contain symlinks or special files: ' + entry.path
                        continue
                    if entry.name in _FORBIDDEN_PACKAGE_NAMES and walk_error is None:
                        walk_error = 'Package contains local state: ' + entry.path
                    rel = entry.name if not prefix else prefix + '/' + entry.name
                    if stat.S_ISDIR(mode):
                        pending.append((entry.path, rel))
                    else:
                        regular_files.add(rel)
        except OSError:
            return None, None, walk_error or 'Package must be a real directory'
    key = (top, tuple(sorted(entries)))
    return key, (frozenset(regular_files) if walk_error is None else None), walk_error


def manifest(root, *, _policy=_UNSET, _tree_key=None):
    root = Path(root)
    if _tree_key is not None:
        regular_files, walk_error = _validate_walked_tree(root, _tree_key)
    else:
        _, regular_files, walk_error = _walk_package_tree(root)
    if walk_error is not None:
        raise PluginError(walk_error)
    try:
        value = json.loads(package_file(root, 'orc-plugin.json', _regular_files=regular_files).read_text())
    except (OSError, ValueError) as error:
        raise PluginError('Invalid orc-plugin.json: ' + str(error)) from error
    if not isinstance(value, dict) or type(value.get('apiVersion')) is not int or value['apiVersion'] < 1:
        raise PluginError('Unsupported application plugin API version')
    if value['apiVersion'] > API_VERSION:
        raise PluginError('This package needs a newer Orc (plugin API %d; this Orc has %d)'
                          % (value['apiVersion'], API_VERSION))
    if not isinstance(value.get('id'), str) or not IDENTIFIER.fullmatch(value['id']):
        raise PluginError('Invalid plugin id')
    if not all(isinstance(value.get(key), str) and value[key].strip() for key in ('name', 'description', 'version')):
        raise PluginError('Plugin requires name, description and version')
    for key in ('required', 'adoptOnUpgrade', 'onByDefault', 'pairedSwitch', 'wideView', 'retiredStartChoice'):
        if key in value and not isinstance(value[key], bool):
            raise PluginError(key + ' must be a boolean')
    if 'keywords' in value and not (isinstance(value['keywords'], list) and all(
            isinstance(item, str) and item.strip() for item in value['keywords'])):
        raise PluginError('keywords must be a list of words people search for')
    if 'platforms' in value:
        platforms = value['platforms']
        if (not isinstance(platforms, list) or not platforms
                or not all(isinstance(item, str) and item in PLATFORMS for item in platforms)):
            raise PluginError('platforms must be a nonempty list of platform names: ' + ', '.join(PLATFORMS))
    if value.get('onByDefault') and value.get('required'):
        raise PluginError('onByDefault is for an optional plugin; a required one is always on')
    policy = catalog_policy() if _policy is _UNSET else _policy
    if policy is not None and hasattr(policy, 'validate_manifest'):
        policy.validate_manifest(value, PluginError)
    if 'catalogShortcuts' in value:
        _validate_catalog_shortcuts(value['catalogShortcuts'])
    if 'postInstall' in value:
        post = value['postInstall']
        if not isinstance(post, list) or not post or not all(isinstance(item, str) and item for item in post):
            raise PluginError('postInstall must be a nonempty list of command arguments')
    if 'adoptOnUpgradeIf' in value:
        if value.get('adoptOnUpgrade'):
            raise PluginError('adoptOnUpgradeIf replaces adoptOnUpgrade; set one')
        marker = relative_path(value['adoptOnUpgradeIf'])
        if marker.parts[0] != '.orc':
            raise PluginError('adoptOnUpgradeIf must name a file under .orc/')
    requires = value.get('requires', [])
    if (not isinstance(requires, list) or not all(isinstance(item, str) and IDENTIFIER.fullmatch(item) for item in requires)
            or value['id'] in requires or len(set(requires)) != len(requires)):
        raise PluginError('requires must list other plugin ids')
    if 'icon' in value:
        if not isinstance(value['icon'], str) or not value['icon'].lower().endswith('.png'):
            raise PluginError('Plugin icon must be a PNG')
        package_file(root, value['icon'], _regular_files=regular_files)
    contributions = value.get('contributes', {})
    if not isinstance(contributions, dict) or contributions.keys() - KINDS:
        raise PluginError('Unknown contribution kind')
    for key in ('frontend', 'backend', 'qaWindow', 'railsHelpers', 'worktreeServers', 'sendOffs', 'terminal',
                'turnPolicy', 'reviewProvider'):
        if key in contributions:
            path = package_file(root, contributions[key], _regular_files=regular_files)
            if key == 'qaWindow' and path.suffix != '.js':
                raise PluginError('qaWindow entrypoint must be a .js file')
            if key in ('turnPolicy', 'reviewProvider') and path.suffix != '.py':
                raise PluginError(key + ' entrypoint must be a .py file')
    commands = contributions.get('commands', {})
    if not isinstance(commands, dict):
        raise PluginError('Commands must map names to package paths')
    for name, target in commands.items():
        if not IDENTIFIER.fullmatch(name):
            raise PluginError('Invalid command name')
        if not os.access(package_file(root, target, _regular_files=regular_files), os.X_OK):
            raise PluginError('Command must be executable: ' + name)
    rules = contributions.get('repositoryRules', {})
    if not isinstance(rules, dict):
        raise PluginError('Repository rules must map GitHub owners to package paths')
    for owner, target in rules.items():
        if not IDENTIFIER.fullmatch(owner):
            raise PluginError('Invalid GitHub owner for repository rules: ' + owner)
        package_file(root, target, _regular_files=regular_files)
    for key, label in (('buildGuides', 'build guide'), ('verificationGuides', 'verification guide'),
                       ('qaGregGuides', 'QA setup guide'), ('qaReproduction', 'QA reproduction provider'),
                       ('qaAccess', 'QA access module')):
        guides = contributions.get(key, {})
        if not isinstance(guides, dict):
            raise PluginError('%ss must map GitHub owner/repo names to package paths' % label.capitalize())
        for slug, target in guides.items():
            if not isinstance(slug, str) or not GITHUB_REPOSITORY.fullmatch(slug):
                raise PluginError('Invalid GitHub owner/repo for a %s: %s' % (label, slug))
            entry = package_file(root, target, _regular_files=regular_files)
            if key == 'qaReproduction' and not target.endswith('.py'):
                raise PluginError('A QA reproduction provider must be a Python module')
            if key == 'qaAccess' and entry.suffix != '.mjs':
                raise PluginError('QA access modules must be .mjs files')
    if 'projectChecks' in contributions:
        _validate_project_checks(contributions['projectChecks'], commands)
    if 'githubDeploymentWorkflows' in contributions:
        _validate_deployment_workflows(contributions['githubDeploymentWorkflows'])
    if 'pullRequestReviewer' in contributions:
        _validate_pull_request_reviewer(contributions['pullRequestReviewer'])
    if 'pullRequestRelay' in contributions:
        _validate_pull_request_relay(contributions['pullRequestRelay'])
    skills = contributions.get('skills', [])
    if not isinstance(skills, list):
        raise PluginError('Skills must be a list of package directories')
    for target in skills:
        package_file(root, str(relative_path(target) / 'SKILL.md'), _regular_files=regular_files)
    external = contributions.get('externalService')
    if external is not None:
        required = {'files', 'pidFiles', 'stopCommand'}
        if not isinstance(external, dict) or not required <= external.keys() <= required | {'startCommand'}:
            raise PluginError('External service requires files, pidFiles and stopCommand, and may add startCommand')
        for key in ('files', 'pidFiles'):
            if not isinstance(external[key], list):
                raise PluginError('External service markers must be lists')
            for path in external[key]:
                relative_path(path)
        # startCommand is optional: an upgrade that stopped the service runs it to start the new copy.
        for key in ('stopCommand', 'startCommand'):
            if key not in external:
                continue
            command = external[key]
            if not isinstance(command, list) or not command or not all(isinstance(arg, str) and arg for arg in command):
                raise PluginError('External service requires an explicit ' + ('stop' if key == 'stopCommand' else 'start')
                                  + ' command')
            package_file(root, command[0], _regular_files=regular_files)
    if 'qaBrowser' in contributions:
        _validate_qa_browser(root, contributions['qaBrowser'], _regular_files=regular_files)
    if 'qaSetupFixes' in contributions:
        _validate_qa_setup_fixes(contributions['qaSetupFixes'])
    if 'startChoice' in contributions:
        if value.get('retiredStartChoice'):
            raise PluginError('A retired start choice cannot also be offered')
        _validate_start_choice(contributions['startChoice'])
    harness = contributions.get('harness')
    if harness is not None:
        if (not isinstance(harness, dict) or not isinstance(harness.get('id'), str)
                or not IDENTIFIER.fullmatch(harness['id']) or harness['id'] in (*CORE_AGENTS, *BUILTIN_AGENTS)):
            raise PluginError('Harness requires an id that is not a built-in agent')
        if not isinstance(harness.get('label'), str) or not harness['label'].strip():
            raise PluginError('Harness requires a label')
        package_file(root, harness.get('module'), _regular_files=regular_files)
        if 'externalRun' in harness:
            _validate_external_run(harness)
    theme = contributions.get('theme')
    if theme is not None:
        if not isinstance(theme, dict) or not isinstance(theme.get('id'), str) or not IDENTIFIER.fullmatch(theme['id']):
            raise PluginError('Theme requires an id')
        if theme['id'] in HOST_THEME_IDS:
            raise PluginError('Theme id is reserved by the host: ' + theme['id'])
        if not isinstance(theme.get('label'), str):
            raise PluginError('Theme requires a label')
        # `terminal` named a stage scene module, which Orc no longer loads;
        # packages made for it still install.
        for key in ('css', 'icon', 'gary', 'sheila', 'scene', 'townlet', 'terminal', 'components', 'tokens'):
            if key in theme:
                package_file(root, theme[key], _regular_files=regular_files)
        # The assistant's in-app faces: character cutouts, unlike icon.png,
        # which keeps its tile for the Dock.
        for key in ('gary', 'sheila'):
            if key in theme and not theme[key].lower().endswith('.png'):
                raise PluginError('Theme %s must be a PNG' % key)
        if 'css' not in theme:
            raise PluginError('Theme requires CSS')
        # The day the theme first shipped. The Themes page marks a recent one
        # as new and never shows the date itself.
        if 'added' in theme:
            try:
                readable = date.fromisoformat(theme['added']).isoformat() == theme['added']
            except (TypeError, ValueError):
                readable = False
            # Python reads spellings such as 20261219 that a browser does not.
            if not readable:
                raise PluginError('Theme added must be a date such as 2026-12-19')
        _validate_theme_declarative(root, theme, _regular_files=regular_files)
    return value


# The PR comment that asks the reviewer for a fresh review, such as
# "/zerohands review": one short line, posted as the person.
REVIEW_REQUEST_MAX = 200


def valid_review_request(text):
    """True for a request comment Orc may post: one non-blank line of at most
    REVIEW_REQUEST_MAX characters."""
    return (isinstance(text, str) and bool(text.strip()) and '\n' not in text
            and len(text) <= REVIEW_REQUEST_MAX)


def _validate_external_run(harness):
    spec = harness['externalRun']
    modes = harness.get('modes')
    if (not isinstance(spec, dict) or harness.get('cloud') or not isinstance(modes, list)
            or len(modes) != 1 or not isinstance(modes[0], dict)
            or not all(isinstance(modes[0].get(k), str) and modes[0][k].strip() for k in ('id', 'label'))):
        raise PluginError('An external agent needs one fixed model and its own execution settings')
    if not isinstance(spec.get('actions'), list) or not spec['actions']:
        raise PluginError('An external agent needs start actions')
    seen = set()
    for action in spec['actions']:
        if (not isinstance(action, dict)
                or not all(isinstance(action.get(k), str) and action[k].strip() for k in ('id', 'label', 'description'))
                or not IDENTIFIER.fullmatch(action['id']) or action['id'] in seen
                or any(type(action.get(k, False)) is not bool for k in ('cloudRequiresPr', 'conversation', 'defaultCloud'))
                or not isinstance(action.get('cloudHint', ''), str)):
            raise PluginError('Each start action needs a unique id, label and description')
        seen.add(action['id'])
    if (not isinstance(spec.get('attachmentHint'), str) or not spec['attachmentHint'].strip()
            or type(spec.get('defaultCloud', False)) is not bool
            or not all(isinstance(spec.get(key, ''), str) for key in ('cloudLabel', 'caption', 'placeholder'))
            or (not spec.get('cloudLabel') and any(entry.get('defaultCloud') for entry in (spec, *spec['actions'])))):
        raise PluginError('Check the external agent’s attachment hint and cloud settings')


def _validate_project_checks(value, commands):
    # Loaded here, since the installer reads packages without the checks code.
    import run_checks
    whens = (run_checks.EVERY_PUSH, run_checks.FIRST_PUSH)
    if not isinstance(value, dict):
        raise PluginError('Project checks must map GitHub owner/repo names to lists of checks')
    for slug, checks in value.items():
        if not isinstance(slug, str) or not GITHUB_REPOSITORY.fullmatch(slug):
            raise PluginError('Invalid GitHub owner/repo for project checks: ' + str(slug))
        if not isinstance(checks, list) or not checks:
            raise PluginError('Project checks for %s must be a nonempty list' % slug)
        seen = set()
        for check in checks:
            if not isinstance(check, dict) or not {'id', 'label', 'command', 'when'} <= check.keys() <= PROJECT_CHECK_KEYS:
                raise PluginError('A project check has an id, label, command and when, and may add args and timeoutMinutes')
            identifier, label = check['id'], check['label']
            # The id and label become the check's row, so they follow orc-check's limits.
            if not isinstance(identifier, str) or not run_checks.ID_RE.fullmatch(identifier) or identifier in seen:
                raise PluginError('Each project check for %s needs its own id of up to 40 lowercase letters, '
                                  'digits and hyphens' % slug)
            seen.add(identifier)
            if not isinstance(label, str) or not label.strip() or len(label) > run_checks.LABEL_MAX:
                raise PluginError('Project check %s needs a label of at most %d characters'
                                  % (identifier, run_checks.LABEL_MAX))
            if not isinstance(check['command'], str) or check['command'] not in commands:
                raise PluginError('Project check %s must run a command this package contributes' % identifier)
            if check['when'] not in whens:
                raise PluginError('Project check %s runs on %s' % (identifier, ' or '.join(whens)))
            args = check.get('args', [])
            if not isinstance(args, list) or not all(isinstance(arg, str) for arg in args):
                raise PluginError('Project check %s args must be a list of strings' % identifier)
            unknown = [token for arg in args for token in re.findall(r'\{\w+\}', arg) if token not in PROJECT_CHECK_TOKENS]
            if unknown:
                raise PluginError('Project check %s args can name %s, not %s'
                                  % (identifier, ' and '.join(PROJECT_CHECK_TOKENS), unknown[0]))
            minutes = check.get('timeoutMinutes', PROJECT_CHECK_TIMEOUT_MINUTES)
            if type(minutes) is not int or not 1 <= minutes <= PROJECT_CHECK_TIMEOUT_MAX:
                raise PluginError('Project check %s timeoutMinutes must be a whole number from 1 to %d'
                                  % (identifier, PROJECT_CHECK_TIMEOUT_MAX))


def _validate_pull_request_reviewer(value):
    required = {'repository', 'workflow', 'login'}
    if (not isinstance(value, dict) or not required <= value.keys() <= required | {'requestComment'}
            or not isinstance(value['repository'], str) or not GITHUB_REPOSITORY.fullmatch(value['repository'])
            or not all(isinstance(value[key], str) and value[key].strip() for key in ('workflow', 'login'))):
        raise PluginError('Pull request reviewer requires a GitHub owner/repo, a workflow and a reviewer login')
    request = value.get('requestComment')
    if request is not None and not valid_review_request(request):
        raise PluginError('Pull request reviewer requestComment must be one line of at most %d characters'
                          % REVIEW_REQUEST_MAX)


# Plain ws:// reaches only this machine, for a relay under test; a real one is wss://.
RELAY_LOCAL_HOSTS = ('127.0.0.1', 'localhost', '::1')


def relay_url_ok(url):
    """Whether ``url`` may name a pull request relay: wss:// with a host and
    no credentials, query or fragment, or ws:// to this machine."""
    if not isinstance(url, str) or len(url) > 512 or any(ch.isspace() for ch in url):
        return False
    try:
        parts = urlsplit(url)
        parts.port
    except ValueError:
        return False
    if parts.username or parts.password or parts.query or parts.fragment or not parts.hostname:
        return False
    return parts.scheme == 'wss' or (parts.scheme == 'ws' and parts.hostname in RELAY_LOCAL_HOSTS)


def _validate_pull_request_relay(value):
    if not isinstance(value, dict) or set(value) != {'url'} or not relay_url_ok(value['url']):
        raise PluginError('Pull request relay requires a wss:// url with no credentials, query or fragment')


# A plugin zip dropped on Orc. The cap on the zip is the one
# the hub promises; the others stop a small zip unpacking into a huge tree.
ZIP_MAX_BYTES = 50 * 1024 * 1024
ZIP_MAX_UNPACKED = 200 * 1024 * 1024
ZIP_MAX_ENTRIES = 5000
ZIP_ICON_MAX_BYTES = 512 * 1024


def _zip_junk(name):
    """Finder's resource forks and folder settings, which a zip made with
    Compress carries and no package means."""
    parts = name.rstrip('/').split('/')
    return parts[0] == '__MACOSX' or parts[-1] == '.DS_Store'


def zip_holds(archive, name):
    """Whether a zip has a file called ``name`` at its top or in its one folder."""
    try:
        with zipfile.ZipFile(archive) as handle:
            return any(path == name or path.count('/') == 1 and path.endswith('/' + name) and not _zip_junk(path)
                       for path in handle.namelist())
    except (OSError, zipfile.BadZipFile):
        return False


def unpack_zip(archive, destination):
    """Unpacks a plugin zip into ``destination`` and returns the package
    folder: the zip's top level, or the one folder it holds, as each plugin's
    download button writes it. Member by member, refusing links, special
    files and any path that would land outside ``destination``. A file keeps
    only whether it runs: 0o755 or 0o644."""
    destination = Path(destination)
    try:
        if os.path.getsize(archive) > ZIP_MAX_BYTES:
            raise PluginError('the zip is over 50 MB')
        handle = zipfile.ZipFile(archive)
    except (OSError, zipfile.BadZipFile) as error:
        raise PluginError('this is not a zip file') from error
    with handle:
        members = [member for member in handle.infolist() if not _zip_junk(member.filename)]
        if len(members) > ZIP_MAX_ENTRIES:
            raise PluginError('the zip holds more than %d files' % ZIP_MAX_ENTRIES)
        total = 0
        for member in members:
            kind = stat.S_IFMT(member.external_attr >> 16)
            if kind not in (0, stat.S_IFREG, stat.S_IFDIR):
                raise PluginError('the zip contains a link or special file: ' + member.filename)
            if member.flag_bits & 0x1:
                raise PluginError('the zip is encrypted')
            try:
                relative_path(member.filename.rstrip('/'))
            except PluginError:
                raise PluginError('the zip has a path that points outside it: ' + member.filename) from None
            total += member.file_size
            if total > ZIP_MAX_UNPACKED:
                raise PluginError('the zip unpacks to more than 200 MB')
        try:
            for member in members:
                target = destination / relative_path(member.filename.rstrip('/'))
                if member.is_dir():
                    target.mkdir(parents=True, exist_ok=True)
                    continue
                target.parent.mkdir(parents=True, exist_ok=True)
                with handle.open(member) as source, target.open('xb') as copy:
                    shutil.copyfileobj(source, copy)
                target.chmod(0o755 if (member.external_attr >> 16) & 0o111 else 0o644)
        except (OSError, zipfile.BadZipFile, EOFError) as error:
            raise PluginError('the zip could not be unpacked: ' + str(error)) from error
    if (destination / 'orc-plugin.json').is_file():
        return destination
    top = list(destination.iterdir())
    if len(top) == 1 and top[0].is_dir() and (top[0] / 'orc-plugin.json').is_file():
        return top[0]
    raise PluginError('the zip has no orc-plugin.json, at its top or in its one folder')


_PLAIN_OPENERS = {'This', 'The', 'Only', 'Package', 'Packages', 'Plugin', 'Invalid', 'Unknown', 'Unsupported',
                  'Missing', 'External', 'Command', 'Commands', 'Theme', 'Harness', 'Disable', 'Stop', 'Skills',
                  'Repository', 'Verification', 'Refusing', 'Owned', 'Required', 'Cannot'}


def _zip_refusal(error):
    """The confirm screen's one sentence for a zip Orc will not install."""
    text = str(error)
    # Lower-case a sentence the registry starts with a plain word, never one
    # that starts with a plugin's name.
    if text.split(' ', 1)[0] in _PLAIN_OPENERS:
        text = text[0].lower() + text[1:]
    sentence = "This zip can't be installed: " + text.rstrip('.') + '.'
    if 'needs a newer Orc' in text:
        sentence += ' Update Orc, then drop it again.'
    return sentence


# What `orc-shot theme-pictures` puts in a theme's package for the Themes page:
# the prompt screen and a chat, by day and by night, and a small icon.
THEME_PICTURES = {mode: tuple('pictures/%s-%s.webp' % (screen, mode) for screen in ('home', 'chat'))
                  for mode in ('light', 'dark')}
THEME_MOTION = {mode: tuple(name.removesuffix('.webp') + '-motion.webp' for name in names)
                for mode, names in THEME_PICTURES.items()}
THEME_SMALL_ICON = 'pictures/icon.webp'
# The colours that page wears for a theme, and each theme's look by its folder
# and revision (_theme_look).
THEME_LOOK_TOKENS = ('--bg', '--panel', '--border', '--text', '--heading', '--muted', '--accent', '--accent-soft',
                     '--focus', '--red', '--orc-button-text')
_THEME_LOOKS = {}


def _zip_theme_colours(root, theme):
    """Give the preview literal colours only. Never serve a dropped stylesheet."""
    from theme_surface import theme_palettes, parse_colour

    path = package_file(root, theme['css'])
    if path.stat().st_size > 128 * 1024:
        return {}
    css = path.read_text(encoding='utf-8', errors='replace')
    # The theme checker expects authored CSS. Bound nesting before parsing
    # an unknown archive, and leave unsupported values to Orc's base theme.
    if css.count('{') > 1024:
        return {}
    names = ('--bg', '--panel', '--heading', '--text', '--border', '--accent', '--accent-soft',
             '--chip', '--sidebar-surface', '--run-row-active-bg', '--composer-bg', '--green',
             '--yellow', '--purple', '--orange', '--orc-green', '--orc-button-text')
    result = {}
    for mode, palette in zip(('light', 'dark'), theme_palettes(css, theme['id'])):
        colours = {}
        for name in names:
            value = palette.get(name, '')
            if len(value) <= 64 and (rgb := parse_colour(value)):
                colours[name] = '#%02x%02x%02x' % rgb
        if colours:
            result[mode] = colours
    return result


def zip_adds(data):
    """What a package adds, in the words the confirm screen lists. Each row
    is ``{'text', 'code'}``; ``code`` names commands or skills to show as code."""
    contributes = data.get('contributes', {})
    rows = []
    theme = contributes.get('theme')
    if isinstance(theme, dict):
        extra = ' with its own scene' if theme.get('scene') else ''
        rows.append({'text': 'A theme%s: %s, under Appearance' % (extra, theme.get('label') or theme.get('id')), 'code': []})
    if contributes.get('frontend'):
        rows.append({'text': "Code that runs in Orc's window", 'code': []})
    if contributes.get('backend'):
        rows.append({'text': 'A background service on this device', 'code': []})
    if contributes.get('turnPolicy'):
        rows.append({'text': 'Instructions for agents when a turn starts', 'code': []})
    if contributes.get('startChoice'):
        rows.append({'text': 'A way to start a run: ' + contributes['startChoice']['name'], 'code': []})
    if contributes.get('externalService'):
        rows.append({'text': 'A service that keeps running outside Orc', 'code': []})
    harness = contributes.get('harness')
    if isinstance(harness, dict):
        rows.append({'text': 'An agent to start runs with: ' + str(harness.get('label') or harness.get('id')), 'code': []})
    commands = sorted(contributes.get('commands') or {})
    if commands:
        rows.append({'text': 'Commands for agents:', 'code': commands})
    skills = [PurePosixPath(str(item)).name for item in contributes.get('skills') or []]
    if skills:
        rows.append({'text': 'One skill:' if len(skills) == 1 else '%d skills:' % len(skills), 'code': skills})
    if contributes.get('railsHelpers'):
        rows.append({'text': 'Rails helpers for worktrees', 'code': []})
    if contributes.get('terminal'):
        rows.append({'text': "Runs Orc's terminals in place of herdr", 'code': []})
    if contributes.get('repositoryRules'):
        rows.append({'text': 'Review rules for repositories owned by:', 'code': sorted(contributes['repositoryRules'])})
    if contributes.get('buildGuides'):
        rows.append({'text': 'Build advice for:', 'code': sorted(contributes['buildGuides'])})
    if contributes.get('verificationGuides'):
        rows.append({'text': 'Verification guides for:', 'code': sorted(contributes['verificationGuides'])})
    if contributes.get('projectChecks'):
        rows.append({'text': 'Checks before each push for:', 'code': sorted(contributes['projectChecks'])})
    if contributes.get('reviewProvider'):
        rows.append({'text': 'Reviews local changes, pull requests and builds across projects', 'code': []})
    if contributes.get('qaGregGuides'):
        rows.append({'text': 'QA setup guides for Greg in:', 'code': sorted(contributes['qaGregGuides'])})
    if contributes.get('qaReproduction'):
        rows.append({'text': 'Prepares disposable reproductions for:', 'code': sorted(contributes['qaReproduction'])})
    if contributes.get('qaAccess'):
        rows.append({'text': 'Automatic local access checks and test sign-in for:', 'code': sorted(contributes['qaAccess'])})
    if contributes.get('qaBrowser'):
        rows.append({'text': 'Browser settings for QA runs', 'code': []})
    if contributes.get('qaWindow'):
        rows.append({'text': 'Tools inside the QA window', 'code': []})
    if contributes.get('qaSetupFixes'):
        rows.append({'text': 'Fixes for app setup failures in QA:', 'code': [fix['id'] for fix in contributes['qaSetupFixes']]})
    if contributes.get('pullRequestReviewer'):
        rows.append({'text': 'Pull request reviews from:', 'code': [contributes['pullRequestReviewer']['repository']]})
    if contributes.get('pullRequestRelay'):
        rows.append({'text': 'Live pull request updates through:',
                     'code': [urlsplit(contributes['pullRequestRelay']['url']).hostname]})
    if contributes.get('githubDeploymentWorkflows'):
        rows.append({'text': 'Track deployment workflows for:', 'code': sorted(contributes['githubDeploymentWorkflows'])})
    if contributes.get('sendOffs'):
        rows.append({'text': 'Send-off scenes', 'code': []})
    return rows


def tree_key(root):
    """File metadata for package scans, or None when the tree cannot be walked."""
    key, _, _ = _walk_package_tree(root)
    return key


def _digest_files(root, files):
    files.sort(key=lambda item: item[0])
    result = hashlib.sha256()
    for path, mode in files:
        result.update(str(path.relative_to(root)).encode() + b'\0')
        result.update(str(mode).encode() + b'\0')
        result.update(path.read_bytes())
    return result.hexdigest()


def matches_legacy_package(root, record):
    """Unreadable legacy content cannot establish catalog ownership."""
    try:
        return digest(root) == record['digest']
    except (OSError, PluginError):
        return False


def digest(root):
    root = Path(root)
    files = []
    pending = [str(root)]
    while pending:
        with os.scandir(pending.pop()) as found:
            for entry in found:
                try:
                    info = entry.stat(follow_symlinks=True)
                except OSError:
                    continue
                mode = info.st_mode
                if stat.S_ISDIR(mode):
                    pending.append(entry.path)
                elif stat.S_ISREG(mode):
                    files.append((Path(entry.path), mode & 0o777))
    return _digest_files(root, files)


def _digest_from_tree_key(root, key):
    root = Path(root)
    files = [(Path(entry_path), mode & 0o777) for entry_path, mode, _, _, _ in key[1] if stat.S_ISREG(mode)]
    return _digest_files(root, files)


def atomic_json(path, value):
    fd, name = tempfile.mkstemp(prefix='.' + path.name, dir=path.parent)
    try:
        with os.fdopen(fd, 'w') as handle:
            json.dump(value, handle, indent=2)
            handle.write('\n')
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(name, path)
    finally:
        Path(name).unlink(missing_ok=True)


_TEST_HOME = []


def default_home():
    """The home a Registry made without one reads: the user's, except under
    bin/test (ORC_TEST_REAL_HOME). There it is an empty home of this test
    process, so a plugin the user turned off cannot fail tests that never
    asked for it, and an install never lands in their ~/.orc or ~/.local/bin.
    A test that wants plugins brings its own home."""
    home = Path.home()
    real = os.environ.get('ORC_TEST_REAL_HOME')
    if not real or home.resolve() != Path(real).resolve():
        return home
    if not _TEST_HOME:
        # Inside ORC_RUNS_DIR, which bin/test removes when it ends.
        runs = os.environ.get('ORC_RUNS_DIR')
        if runs:
            os.makedirs(runs, exist_ok=True)
        _TEST_HOME.append(Path(tempfile.mkdtemp(prefix='orc-test-plugin-home.', dir=runs or None)))
    return _TEST_HOME[0]


def platform_supported(data, current=None):
    platforms = data.get('platforms') if isinstance(data, dict) else None
    if not platforms:
        return True
    # Fixtures name one platform. On a real WSL install plugins can use both
    # the Linux runtime and the Windows desktop.
    override = current or os.environ.get('ORC_PLUGIN_PLATFORM')
    if override:
        return override in platforms
    return sys.platform in platforms or (windows_host.WSL and 'win32' in platforms)


def _unsupported_platform_error(data):
    names = [_PLATFORM_NAMES.get(name, name) for name in data.get('platforms', ())]
    listed = names[0] if len(names) == 1 else ', '.join(names[:-1]) + ' and ' + names[-1]
    return '%s is only available on %s' % (data.get('name') or data['id'], listed)


class Registry:
    def __init__(self, home=None, root=ROOT, *, platform=None):
        self.home = Path(home or default_home()).resolve()
        try:
            self.data_boundary = configured_target(self.home) or self.home
        except ValueError:
            self.data_boundary = self.home
        self.root = Path(root).resolve()
        self.platform = platform
        self.store = self.home / '.orc/app-plugins'
        self.state_path = self.home / '.orc/app-plugins.json'
        self.bin = self.home / '.local/bin'
        self._scans = {}
        self._catalog_cache = None
        self._state_cache = None
        self._digests = {}
        self._manifests = {}
        self._policy = catalog_policy(self.root)

    @staticmethod
    def _unvalidated_manifest(path):
        """The manifest of a package that failed validation, when it still
        names a valid id; None otherwise."""
        try:
            value = json.loads(path.read_text())
        except (OSError, ValueError):
            return None
        if isinstance(value, dict) and isinstance(value.get('id'), str) and IDENTIFIER.fullmatch(value['id']):
            return value
        return None

    def _folder_scan_stamp(self, folder_path):
        """Lightweight stamp of a bundled plugin folder's children and orc-plugin.json stats."""
        try:
            with os.scandir(folder_path) as entries:
                items = []
                for entry in entries:
                    if not entry.is_dir(follow_symlinks=True):
                        continue
                    manifest_path = os.path.join(entry.path, 'orc-plugin.json')
                    try:
                        st = os.stat(manifest_path)
                    except OSError:
                        continue
                    if stat.S_ISREG(st.st_mode):
                        items.append((entry.name, st.st_ino, st.st_size, st.st_mtime_ns))
        except OSError:
            return None
        items.sort(key=lambda item: item[0])
        return tuple(items)

    def _scan_single(self, folder, identifier):
        """Inspect a single bundled folder ``<root>/<folder>/<identifier>`` without scanning siblings."""
        if folder in self._scans:
            return self._scans[folder].get(identifier)
        candidate = self.root / folder / identifier
        manifest_path = candidate / 'orc-plugin.json'
        try:
            st = os.stat(manifest_path)
        except OSError:
            return None
        if not stat.S_ISREG(st.st_mode):
            return None
        try:
            value = self._manifest(candidate)
        except PluginError:
            value = self._unvalidated_manifest(manifest_path)
            if value is None:
                return None
        if value.get('id') != identifier:
            return None
        return candidate, value

    def _scan(self, folder):
        if folder not in self._scans:
            folder_path = self.root / folder
            stamp = self._folder_scan_stamp(folder_path)
            if stamp is None:
                self._scans[folder] = {}
                return self._scans[folder]
            shared_key = (str(self.root), folder, id(self._policy))
            with _SHARED_CACHE_LOCK:
                cached = _SHARED_SCAN_CACHE.get(shared_key)
            if cached is not None and cached[0] == stamp:
                self._scans[folder] = dict(cached[1])
                return self._scans[folder]
            def _load_one(name):
                pkg_dir = folder_path / name
                path = pkg_dir / 'orc-plugin.json'
                try:
                    value = self._manifest(pkg_dir)
                except PluginError:
                    # A package that fails validation (a stray __pycache__
                    # from running its tests, say) stays in the catalog:
                    # list() validates it again and reports the error on its
                    # own row, instead of one bad package taking down every
                    # caller of the registry.
                    value = self._unvalidated_manifest(path)
                return pkg_dir, value

            names = [name for name, _, _, _ in stamp]
            loaded = _map_io(_load_one, names)
            found = {}
            for pkg_dir, value in loaded:
                if value is None:
                    continue
                if value['id'] in found:
                    raise PluginError('Duplicate bundled plugin id')
                found[value['id']] = (pkg_dir, value)
            with _SHARED_CACHE_LOCK:
                _SHARED_SCAN_CACHE[shared_key] = (stamp, dict(found))
            self._scans[folder] = found
        return self._scans[folder]

    def has(self, identifier):
        """Whether this package is here, on or off: installed, part of Orc,
        or removed with its service still stopping."""
        state = self._state_readonly()
        return (identifier in state['installed'] or identifier in self.catalog()
                or bool(self._retired_row(identifier, state)))

    def git_source(self, identifier):
        """The Git source a package was installed from, or {}."""
        return (self._state_readonly()['installed'].get(identifier) or {}).get('gitSource') or {}

    def platform_supported(self, data):
        return platform_supported(data, self.platform)

    def allows_feature(self, feature):
        """Whether an optional catalog policy enables a checkout-local feature."""
        return bool(self._policy and hasattr(self._policy, 'allows_feature')
                    and self._policy.allows_feature(self, feature))

    def _always_on(self, identifier, catalog):
        return bool(self._policy and hasattr(self._policy, 'is_always_on')
                    and self._policy.is_always_on(self, identifier, catalog))

    def _blocked_by_policy(self, identifier, catalog, *, single=False):
        if single and self._policy and hasattr(self._policy, 'is_blocked_single'):
            return bool(self._policy.is_blocked_single(self, identifier, catalog))
        return bool(self._policy and hasattr(self._policy, 'is_blocked')
                    and self._policy.is_blocked(self, identifier, catalog))

    def catalog(self):
        """Packages that ship with Orc in ``app-plugins/``, plus any entries
        an optional catalog policy supplies."""
        key = self.catalog_key()
        if self._catalog_cache is not None and self._catalog_cache[0] == key:
            return self._catalog_cache[1]
        catalog = dict(self._scan('app-plugins'))
        try:
            installed = self._state_readonly()['installed']
        except PluginError:
            installed = {}
        if self._policy and hasattr(self._policy, 'extra_catalog'):
            catalog.update(self._policy.extra_catalog(self, catalog, installed, PluginError))
        self._catalog_cache = (key, catalog)
        return catalog

    def _manifest(self, root, *, _reuse_cached=False):
        """manifest(root), validated again only when an entry under it
        changed: every listing and plugin asset request reads it again."""
        root_str = str(root)
        if _reuse_cached:
            cached = self._manifests.get(root_str)
            if cached is not None:
                if isinstance(cached[1], PluginError):
                    raise PluginError(str(cached[1]))
                return cached[1]
        key = tree_key(root)
        shared_key = (root_str, id(self._policy))
        cached = self._manifests.get(root_str)
        if key is not None and (cached is None or cached[0] != key):
            with _SHARED_CACHE_LOCK:
                shared = _SHARED_MANIFEST_CACHE.get(shared_key)
            if shared is not None and shared[0] == key:
                cached = shared
                self._manifests[root_str] = cached
        if key is None or cached is None or cached[0] != key:
            try:
                result = manifest(root, _policy=self._policy, _tree_key=key)
            except PluginError as error:
                result = error
            cached = (key, result)
            if key is not None:
                self._manifests[root_str] = cached
                with _SHARED_CACHE_LOCK:
                    _SHARED_MANIFEST_CACHE[shared_key] = cached
        if isinstance(cached[1], PluginError):
            raise PluginError(str(cached[1]))
        return cached[1]

    def state_key(self):
        """Changes whenever the registry state is replaced, in this process
        or another."""
        try:
            info = self.state_path.stat()
        except OSError:
            return None
        return info.st_mtime_ns, info.st_size, info.st_ino

    def catalog_key(self):
        """Changes with the registry state, and with what the catalog policy
        reads, such as who is signed in to GitHub."""
        policy_key = (self._policy.catalog_key(self)
                      if self._policy and hasattr(self._policy, 'catalog_key') else None)
        return policy_key, self.state_key()

    def _state(self):
        if not self.state_path.exists():
            return {'revision': 0, 'setupComplete': False, 'installed': {}}
        try:
            value = json.loads(self.state_path.read_text())
            if not isinstance(value['revision'], int) or not isinstance(value['installed'], dict):
                raise ValueError('Invalid registry state')
            return value
        except (OSError, ValueError, KeyError) as error:
            raise PluginError('Cannot read application plugin state: ' + str(error)) from error

    def _state_readonly(self):
        """Read-only registry state reused while state_path's stat key matches."""
        key = self.state_key()
        if key is not None and self._state_cache is not None and self._state_cache[0] == key:
            return self._state_cache[1]
        value = self._state()
        if key is not None:
            self._state_cache = (key, value)
        return value

    @contextlib.contextmanager
    def _lock(self, expected_revision):
        for path in (self.state_path, self.store, self.bin, self.state_path.parent / 'app-plugins.lock'):
            boundary = self.home if path == self.bin else self.data_boundary
            if path.is_symlink() or not path.resolve().is_relative_to(boundary):
                raise PluginError('Plugin state cannot escape its home: ' + str(path))
        self.state_path.parent.mkdir(parents=True, exist_ok=True)
        with (self.state_path.parent / 'app-plugins.lock').open('a') as handle:
            fcntl.flock(handle, fcntl.LOCK_EX)
            state = self._state()
            if expected_revision is not None and state['revision'] != expected_revision:
                raise Conflict('Plugins changed elsewhere; reload and try again')
            yield state

    def _root(self, record, *, pinned=False, catalog=None):
        if record.get('linked'):
            return Path(record['linked'])
        if not pinned:
            catalog = self.catalog() if catalog is None else catalog
            if record['id'] in catalog:
                return catalog[record['id']][0]
        path = self.store / record['id'] / record['digest']
        if not path.resolve().is_relative_to(self.store.resolve()):
            raise PluginError('Invalid installed package path')
        return path

    def _with_catalog_metadata(self, identifier, data):
        has_icon = data.get('icon') or data.get('contributes', {}).get('theme', {}).get('icon')
        if has_icon and not data.get('contributes', {}).get('startChoice'):
            return data
        scanned = self._scan('private').get(identifier) or self._scan('app-plugins').get(identifier)
        if not scanned:
            return data
        _, catalog_data = scanned
        # A pinned copy can still be active before the installer refreshes it.
        # Apply the release's retirement to both menus and launch resolution
        # without changing the stored manifest or the policy for existing runs.
        if catalog_data.get('retiredStartChoice') and 'startChoice' in data.get('contributes', {}):
            contributions = dict(data['contributes'])
            del contributions['startChoice']
            data = {**data, 'retiredStartChoice': True, 'contributes': contributions}
        if has_icon:
            return data
        if catalog_data.get('icon'):
            return {**data, 'icon': catalog_data['icon']}
        theme_icon = catalog_data.get('contributes', {}).get('theme', {}).get('icon')
        if theme_icon and isinstance(data.get('contributes', {}).get('theme'), dict):
            return {**data, 'contributes': {
                **data['contributes'],
                'theme': {**data['contributes']['theme'], 'icon': theme_icon},
            }}
        return data

    def list(self):
        state = self._state_readonly()
        cached_roots = set(self._manifests)
        catalog = self.catalog()
        # A shared catalog scan need not have read this registry's manifests.
        # Prefetch digests only for trees just read by _scan. For older entries,
        # _row checks the metadata inline, cheaper than starting a thread pool.
        fresh_roots = self._manifests.keys() - cached_roots
        installed = state['installed']
        if fresh_roots:
            missing_digests = [root for identifier, (root, _) in catalog.items()
                               if str(root) in fresh_roots and str(root) not in self._digests
                               and not (installed.get(identifier) or {}).get('linked')]
            if len(missing_digests) > 1:
                _map_io(self._bundled_digest, missing_digests)
        rows = [row for identifier in sorted(catalog.keys() | installed.keys())
                if (row := self._row(identifier, state, catalog, _fresh_roots=fresh_roots))]
        by_id = {row['id']: row for row in rows}
        for identifier in state.get('retired', {}):
            row = self._retired_row(identifier, state)
            if not row:
                continue
            # A removed copy of a catalog package shows on that package's own
            # card, so Settings has one card per id.
            if identifier in by_id:
                by_id[identifier].update(state='stopping', message=row['message'])
            else:
                rows.append(row)
        return {'revision': state['revision'], 'setupComplete': state.get('setupComplete', False), 'plugins': rows}

    def _row_extras(self, identifier, data, always_on):
        if self._policy and hasattr(self._policy, 'row_extras'):
            return self._policy.row_extras(self, identifier, data, always_on)
        return {'private': False, 'hidden': False}

    def _row(self, identifier, state, catalog, *, _fresh_roots=()):
        """list()'s row for a catalog or installed package, reading only that
        package's files. None when ``identifier`` is neither."""
        record = state['installed'].get(identifier)
        bundled = catalog.get(identifier)
        always_on = self._always_on(identifier, catalog)
        if always_on:
            record = None
        elif self._blocked_by_policy(identifier, catalog):
            return None
        if (identifier in ("github", "cloudflare", "figma") and record and not bundled
                and record["manifest"].get("name") == REMOVED_PACKAGES[identifier]):
            # Requests can reach the runtime before deferred upgrade cleanup.
            return None
        if not record and not bundled:
            return None
        required = bool(bundled and bundled[1].get('required'))
        root = self._root(record, catalog=catalog) if record else bundled[0]
        if (record and not bundled
                and not root.exists() and not record.get('linked') and not record.get('gitSource')
                and (identifier in state.get('catalogSeen', ()) or identifier in state.get('upgradeAdopted', ()))
                and identifier not in self._retired_bundled(state, catalog)):
            # Keep the choice for a package this edition omits without retiring.
            return None
        error = None
        linked = bool(record and record.get('linked'))
        revision = 'missing'
        try:
            if linked:
                data, revision = self._linked_package(root)
            else:
                data = self._manifest(root, _reuse_cached=str(root) in _fresh_roots)
        except PluginError as exc:
            error = str(exc)
            data = record['manifest'] if record else bundled[1]
        data = self._with_catalog_metadata(identifier, data)
        if not self.platform_supported(data):
            return None
        # A required package is part of Orc: a record left disabled by an
        # older Orc, when it was still a plugin you could switch off, does not
        # turn it off.
        enabled = bool(required or always_on or (record and record['enabled']))
        if not linked:
            revision = record['digest'] if record and not bundled else self._bundled_digest(root)
        row = {**data, 'installed': bool(record) or required or always_on,
               'enabled': enabled, 'required': required, 'bundled': bool(bundled),
               **self._row_extras(identifier, data, always_on),
               'digest': revision, 'root': str(root), 'error': error,
               **({} if error else self._theme_look(root, data, revision)),
               'trust': trust(data), 'linked': str(root) if linked else None,
               'olderApi': type(data.get('apiVersion')) is int and data['apiVersion'] < API_VERSION,
               'state': 'error' if error else 'enabled' if enabled else 'disabled' if record else 'available'}
        if record and 'initialProjects' in record:
            row['initialProjects'] = record['initialProjects']
        elif required and not record:
            self._initial_projects(row)
        if record and record.get('gitSource'):
            row['gitSource'] = self._git_row(identifier, record)
        if record and not enabled and self.external_service_pending(record):
            row.update(state='stopping', message=self.recovery_message(record))
        return row

    def _theme_look(self, root, data, revision):
        """What the Themes page paints before a theme's own files load: its
        colours by day and night, which of those it has pictures for, and
        whether it has a small icon."""
        theme = data.get('contributes', {}).get('theme')
        if not theme:
            return {}
        read = _THEME_LOOKS.get(str(root))
        if not read or read[0] != revision:
            from theme_surface import resolve, theme_palettes
            try:
                css = package_file(root, theme['css']).read_text(encoding='utf-8', errors='replace')
            except (OSError, PluginError):
                # One theme's missing stylesheet never takes the list with it.
                return {}
            palettes = theme_palettes(css, theme['id'], bool(data.get('required')))
            colours = {}
            for mode, sky, palette in zip(('light', 'dark'), ('day', 'night'), palettes):
                found = {name: resolve(palette, palette.get(name), mode=sky) for name in THEME_LOOK_TOKENS}
                colours[mode] = {name: '#%02x%02x%02x' % rgb for name, rgb in found.items() if rgb}

            def pairs(files):
                return [mode for mode, names in files.items() if all((root / name).is_file() for name in names)]

            read = _THEME_LOOKS[str(root)] = (revision, {
                'colours': colours, 'icon': (root / THEME_SMALL_ICON).is_file(),
                'pictures': pairs(THEME_PICTURES), 'motion': pairs(THEME_MOTION)})
        return {'look': read[1]}

    def _retired_row(self, identifier, state):
        """list()'s row for a removed package whose external service is still
        stopping, else None."""
        record = state.get('retired', {}).get(identifier)
        if not record or identifier in state['installed'] or not self.external_service_pending(record):
            return None
        retired_data = self._with_catalog_metadata(identifier, record['manifest'])
        return {**retired_data, 'installed': False, 'enabled': False, 'required': False,
                'bundled': False, **self._row_extras(identifier, retired_data, False),
                'digest': record['digest'], 'root': str(self._root(record, pinned=True)),
                'error': None, 'state': 'stopping', 'message': self.recovery_message(record)}

    def _bundled_digest(self, root):
        root_str = str(root)
        cached = self._digests.get(root_str)
        if cached is not None:
            return cached
        manifest_cached = self._manifests.get(root_str)
        key = manifest_cached[0] if manifest_cached is not None else tree_key(root)
        if key is not None:
            with _SHARED_CACHE_LOCK:
                shared = _SHARED_DIGEST_CACHE.get(root_str)
            if shared is not None and shared[0] == key:
                self._digests[root_str] = shared[1]
                return shared[1]
        if key is not None and manifest_cached is not None and not isinstance(manifest_cached[1], PluginError):
            value = _digest_from_tree_key(root, key)
        else:
            value = digest(root)
        self._digests[root_str] = value
        if key is not None:
            with _SHARED_CACHE_LOCK:
                _SHARED_DIGEST_CACHE[root_str] = (key, value)
        return value

    def _linked_package(self, root):
        # Same-size saves can share both mtime and ctime. Validate the current
        # manifest and hash the files from that walk on every linked refresh.
        key = tree_key(root)
        if key is None:
            raise PluginError('Cannot read linked package')
        data = manifest(root, _policy=self._policy, _tree_key=key)
        try:
            return data, _digest_from_tree_key(root, key)
        except OSError as exc:
            raise PluginError('Cannot read linked package: ' + str(exc)) from exc

    def enabled_root(self, identifier):
        """Where package ``identifier`` runs from while it is enabled and sound,
        else None. Unlike list(), it reads no other package."""
        if not isinstance(identifier, str) or not IDENTIFIER.fullmatch(identifier):
            return None
        installed = self._state_readonly()['installed']
        cache_key = self.catalog_key()
        if self._catalog_cache is not None and self._catalog_cache[0] == cache_key:
            package = self._enabled_package(identifier, installed, self._catalog_cache[1])
            return package[0] if package else None
        can_single = (
            self._policy is None
            or (hasattr(self._policy, 'single_extra_catalog')
                and hasattr(self._policy, 'is_blocked_single'))
        )
        if can_single:
            bundled = self._scan_single('app-plugins', identifier)
            extra = (self._policy.single_extra_catalog(self, identifier, installed, PluginError)
                     if self._policy else None)
            if bundled is not None and extra is not None:
                raise PluginError('Duplicate bundled plugin id')
            single_catalog = {}
            if bundled is not None:
                single_catalog[identifier] = bundled
            elif extra is not None:
                single_catalog[identifier] = extra
            if single_catalog or self._blocked_by_policy(identifier, single_catalog, single=True):
                package = self._enabled_package(identifier, installed, single_catalog, single=True)
                return package[0] if package else None
        catalog = self.catalog()
        package = self._enabled_package(identifier, installed, catalog)
        return package[0] if package else None

    def _enabled_package(self, identifier, installed, catalog, *, single=False):
        record = installed.get(identifier)
        if identifier in ("cloudflare", "figma") and identifier not in catalog:
            return None
        if self._always_on(identifier, catalog):
            root = catalog[identifier][0]
        elif self._blocked_by_policy(identifier, catalog, single=single):
            root = None
        elif record is None:
            bundled = catalog.get(identifier)
            root = bundled[0] if bundled and bundled[1].get('required') else None
        else:
            required = identifier in catalog and catalog[identifier][1].get('required')
            root = self._root(record, catalog=catalog) if record.get('enabled') or required else None
        if root is None:
            return None
        try:
            data = manifest(root, _policy=self._policy) if record and record.get('linked') else self._manifest(root)
            return (root, data) if self.platform_supported(data) else None
        except PluginError:
            return None

    def external_service_pending(self, record):
        external = record['manifest'].get('contributes', {}).get('externalService', {})
        if any((self.home / name).exists() or (self.home / name).is_symlink() for name in external.get('files', [])):
            return True
        for name in external.get('pidFiles', []):
            try:
                pid = json.loads((self.home / name).read_text())['pid']
                if type(pid) is not int or pid <= 0:
                    return True
                os.kill(pid, 0)
                return True
            except (FileNotFoundError, ProcessLookupError):
                continue
            except (OSError, ValueError, KeyError, TypeError):
                return True
        return False

    def recovery_message(self, record):
        command = record['manifest']['contributes']['externalService']['stopCommand']
        stop = shlex.join([str(self._root(record, pinned=True) / command[0]), *command[1:]])
        return ('New Orc requests are blocked. Close existing browser panes. Stop the independently started service with '
                + stop + ', or exit its terminal if started manually. Then choose Apply again. Data and worktrees remain.')

    def contributions(self, kind):
        installed = self._state_readonly()['installed']
        catalog = self.catalog()
        providers = []
        for identifier in sorted(catalog.keys() | installed.keys()):
            record = installed.get(identifier)
            if not (record and record.get('linked')):
                bundled = catalog.get(identifier)
                candidate = bundled[1] if bundled else (record.get('manifest') if record else None)
                if not isinstance(candidate, dict) or kind not in candidate.get('contributes', {}):
                    continue
            package = self._enabled_package(identifier, installed, catalog)
            if package is None:
                continue
            root, data = package
            data = self._with_catalog_metadata(identifier, data)
            if kind in data.get('contributes', {}):
                providers.append((root, data['contributes'][kind]))
        return providers

    def start_choice(self, identifier):
        """What enabled package ``identifier`` adds to the composer's start menu, or None."""
        return next((spec for root, spec in self.contributions('startChoice')
                     if self._manifest(root)['id'] == identifier), None)

    def check_plan(self, identifier, plan, brief):
        """Only the enabled package that opened this plan can check its brief."""
        root = self.enabled_root(identifier)
        if not root:
            return None
        data = self._manifest(root)
        contributions = data.get('contributes', {})
        if not contributions.get('turnPolicy') or not (contributions.get('startChoice') or data.get('retiredStartChoice')):
            return None
        policy = cached_module('orc_turn_policy_', root, contributions['turnPolicy'])
        check = getattr(policy, 'check_plan', None)
        return check(plan, brief) if check else None

    def deployment_workflows(self, slug):
        claims = [(self._manifest(root)['id'], rules[slug.lower()])
                  for root, rules in self.contributions('githubDeploymentWorkflows') if slug.lower() in rules]
        return claims[0] if len(claims) == 1 else (None, {})

    def repository_rules(self, repo):
        slug = github_origin(repo)
        if slug is None:
            return []
        owner = slug.split('/', 1)[0]
        return [package_file(root, rules[owner])
                for root, rules in self.contributions('repositoryRules') if owner in rules]

    def _repository_entries(self, kind, repo):
        rows = [row for row in self.list()['plugins'] if row['enabled'] and not row['error']
                and row.get('contributes', {}).get(kind)]
        slug = github_origin(repo) if rows and repo else None
        for row in rows:
            entries = row['contributes'][kind]
            if slug in entries:
                yield row, package_file(Path(row['root']), entries[slug])

    def _repository_guides(self, kind, repo):
        return [{'plugin': row['name'], 'path': path} for row, path in self._repository_entries(kind, repo)]

    def qa_access(self, repo):
        return [{'id': row['id'], 'name': row['name'], 'digest': row['digest'], 'path': str(path)}
                for row, path in self._repository_entries('qaAccess', repo)]

    def build_guides(self, repo):
        return self._repository_guides('buildGuides', repo)

    def verification_guides(self, repo):
        """The enabled packages' guides to verifying changes in this checkout,
        matched on its GitHub origin, as ``{'plugin', 'path'}`` rows."""
        return self._repository_guides('verificationGuides', repo)

    def review_provider(self):
        """One reviewer across all projects, including checkouts without an origin."""
        import run_checks
        providers = self.contributions('reviewProvider')
        if not providers:
            return None
        root, entry = providers[0]
        data = self._manifest(root)
        revision = self._bundled_digest(root)
        return {'id': data['id'], 'name': data['name'], 'root': root, 'entry': entry,
                'checkId': run_checks.fitted_id('review-%s-%s' % (data['id'], revision[:10]))}

    def project_checks(self, repo):
        """The checks enabled packages name for this checkout's GitHub origin,
        in package order: each as ``{'plugin', 'id', 'label', 'when', 'args',
        'timeoutMinutes', 'command', 'path'}``, where ``path`` is the
        command's file."""
        import run_checks
        providers = self.contributions('projectChecks')
        slug = github_origin(repo) if providers else None
        rows, taken = [], set()
        reviewer = self.review_provider()
        if reviewer:
            # A different reviewer or package revision must earn its own result at this head.
            identifier = reviewer['checkId']
            taken.add(identifier)
            rows.append({'id': identifier, 'plugin': reviewer['name'],
                         'label': ' '.join(reviewer['name'].split())[:run_checks.LABEL_MAX],
                         'command': 'orc-local-review', 'path': self.root / 'bin' / 'orc-local-review',
                         'args': ['evaluate', '--run-dir', '{runDir}', '--build', '--provider', identifier],
                         'when': run_checks.EVERY_PUSH, 'timeoutMinutes': 5, 'reviewProvider': identifier})
        for root, checks in providers:
            data = self._manifest(root) if checks.get(slug) else None
            for check in checks.get(slug) or []:
                # Two packages may pick the same id: the later one's row keeps its package's name.
                identifier = check['id'] if check['id'] not in taken else run_checks.fitted_id('%s-%s' % (data['id'], check['id']))
                taken.add(identifier)
                path = self._command_path(root, check['command'], data['contributes']['commands'][check['command']])
                rows.append({'plugin': data['name'], 'args': [], 'timeoutMinutes': PROJECT_CHECK_TIMEOUT_MINUTES,
                             **check, 'id': identifier, 'path': path})
        return rows

    def qa_greg_guides(self, repo):
        """The enabled packages' guides that teach Greg, the QA window's
        chat, to set up test data in this checkout, matched on its GitHub
        origin, as ``{'plugin', 'path'}`` rows."""
        return self._repository_guides('qaGregGuides', repo)

    def pull_request_reviewer(self):
        """The first enabled package's reviewer that reviews pull requests in a
        GitHub Actions workflow, as ``{'repository', 'workflow', 'login'}``
        plus the optional ``'requestComment'`` that asks it for a review, or
        None while no enabled package provides one."""
        providers = self.contributions('pullRequestReviewer')
        return dict(providers[0][1]) if providers else None

    def pull_request_relay(self):
        """The first enabled package's relay that nudges Orc when a pull
        request changes, as ``{'url'}``, or None while no enabled package
        names one."""
        providers = self.contributions('pullRequestRelay')
        return dict(providers[0][1]) if providers else None

    def qa_reproduction(self, repo):
        """A project can have just one enabled provider. Never import from its checkout."""
        slug = github_origin(repo)
        providers = [(root, mapping[slug]) for root, mapping in self.contributions('qaReproduction')
                     if slug in mapping]
        if len(providers) != 1:
            return None
        root, entry = providers[0]
        package_file(root, entry)
        prefix = 'orc_reproduce_' + hashlib.sha256(entry.encode()).hexdigest()[:16] + '_'
        return cached_module(prefix, root, entry)

    def qa_setup_fixes(self):
        """Every enabled package's known setup failures, in package order, as
        ``{'plugin', 'id', 'match', 'reason', 'explain', 'command'}`` rows."""
        return [{'plugin': row['id'], **fix} for row in self.list()['plugins']
                if row['enabled'] and not row['error']
                for fix in row.get('contributes', {}).get('qaSetupFixes') or []]

    def command(self, name):
        """Where an enabled package's command runs from, or None while no
        enabled package provides it. The owned link in ``~/.local/bin`` comes
        first: it survives upgrades, so a client that saves the path keeps working."""
        for root, commands in self.contributions('commands'):
            if name in commands:
                return self._command_path(root, name, commands[name])
        return None

    def _command_path(self, root, name, target):
        target = package_file(root, target)
        link = self.bin / name
        return link if link.is_symlink() and link.resolve() == target.resolve() else target

    def post_install_commands(self):
        """Resolved argv lists for enabled packages declaring ``postInstall``."""
        found = []
        for row in self.list()['plugins']:
            if not row['enabled'] or row['error']:
                continue
            spec = row.get('postInstall')
            if not isinstance(spec, list) or not spec:
                continue
            cmd = self.command(spec[0])
            if cmd is not None:
                found.append([str(cmd), *spec[1:]])
        return found

    def bridge_enabled(self):
        """Whether the MCP server package provides the local operation bridge."""
        return self.command('orc-mcp') is not None

    def syncable_tool(self, identifier):
        """Only tools in the release itself, even when policy extends the catalog."""
        catalog = self.catalog()
        installed = self._state_readonly()
        row = self._row(identifier, installed, catalog)
        shipped = self._scan('app-plugins').get(identifier)
        if (not row or not shipped or catalog.get(identifier) != shipped
                or not row['bundled'] or row.get('error') or row.get('gitSource')
                or any(row.get(k) for k in ('private', 'hidden', 'linked', 'required', 'setupPlugin'))
                or self._always_on(identifier, catalog)):
            raise PluginError('This plugin cannot sync on this computer.')
        return row, installed['revision']

    def browser_state(self):
        state = self.list()
        for row in state['plugins']:
            # Only a package the release bundles can supply UI before it is
            # turned on. An installed package cannot.
            shortcuts = row.pop('catalogShortcuts', None)
            if shortcuts and row['bundled'] and not row['error']:
                row['catalogShortcuts'] = shortcuts
            row.pop('root')
            row['base'] = '/app-plugin-assets/' + row['id'] + '/' + row['digest'] + '/'
        # The required theme paints first, then the packages that are part
        # of Orc (Skills), then private and public plugins.
        state['plugins'].sort(key=lambda row: (
            not (row['required'] and row.get('contributes', {}).get('theme')),
            not row['required'],
            not (row.get('private') or not row['bundled']),
            row['name'].lower(),
        ))
        return state

    def asset(self, path):
        parts = path.split('/', 2)
        if len(parts) != 3:
            raise PluginError('Invalid plugin asset')
        identifier, revision, name = parts
        if Path(name).suffix not in ('.js', '.css', '.svg', '.png', '.ico', '.mp3', '.wav', '.webp', '.jpg', '.woff2', '.bin'):
            raise PluginError('Not a browser asset')
        # Only this package's row: listing every package walks every tree,
        # and a theme gallery asks for dozens of files at once.
        state = self._state_readonly()
        rows = (self._row(identifier, state, self.catalog()),
                self._retired_row(identifier, state))
        row = next((item for item in rows if item and item['digest'] == revision
                    and not item['error']
                    and (item['enabled'] or self._hub_icon(item, name) or self._theme_preview(item, name))), None)
        if not row:
            raise PluginError('Plugin is not enabled')
        root = Path(row['root'])
        if self._hub_icon(row, name) and not (root / name).is_file():
            extra_root = (self._policy.extra_asset_root(self, identifier)
                          if self._policy and hasattr(self._policy, 'extra_asset_root') else None)
            if extra_root:
                root = extra_root
            else:
                scanned = self._scan('app-plugins').get(identifier)
                if scanned:
                    root = scanned[0]
        return package_file(root, name)

    # The plugin hub shows a listed package's icon while it is available,
    # disabled or stopping; its other files stay closed until it is enabled.
    @staticmethod
    def _hub_icon(row, name):
        return name in (row.get('icon'), row.get('contributes', {}).get('theme', {}).get('icon'))

    # Settings paints a model of Orc with each of Orc's own themes before it
    # is installed. That takes the theme's styles and pictures, never its code.
    @staticmethod
    def _theme_preview(row, name):
        return bool(row['bundled'] and row.get('contributes', {}).get('theme')) and Path(name).suffix != '.js'

    def theme_css(self, *, served=False):
        # Served as one sheet, away from the package, a theme's own fonts and
        # pictures need their full address.
        def styles(row):
            name = row['contributes']['theme']['css']
            css = package_file(Path(row['root']), name).read_text()
            folder = PurePosixPath('/app-plugin-assets', row['id'], row['digest'], name).parent
            return RELATIVE_CSS_URL.sub(rf'url(\1{folder}/', css) if served else css
        rows = sorted(self.list()['plugins'], key=lambda row: not row['required'])
        return '\n'.join(styles(row) for row in rows if row['enabled'] and not row['error'] and row.get('contributes', {}).get('theme'))

    def _skill_homes(self):
        homes = [self.home / '.agents', self.home / '.claude']
        homes.extend(path for path in sorted(self.home.glob('.claude-*')) if (path / '.claude.json').is_file())
        configured = os.environ.get('CLAUDE_CONFIG_DIR')
        if configured:
            homes.append(self.home / configured[2:] if configured.startswith('~/') else Path(configured))
        # Owned links refuse a symlinked parent, so each home is linked at its
        # real place: a config dir under macOS's /var, or a ~/.claude kept in dotfiles.
        return list(dict.fromkeys(str(path.resolve()) for path in homes))

    def _links(self, state, *, legacy=False):
        links = {}
        for record in state['installed'].values():
            if not record['enabled']:
                continue
            root = self._root(record, pinned=legacy)
            if not legacy and not root.is_dir():
                continue
            data = manifest(root) if not legacy and record['id'] in self.catalog() else record['manifest']
            if not legacy and not self.platform_supported(data):
                continue
            for name, target in data.get('contributes', {}).get('commands', {}).items():
                path = self.bin / name
                if path in links:
                    raise PluginError('Command collision: ' + name)
                links[path] = root / target
            for target in data.get('contributes', {}).get('skills', []):
                for host in record.get('skillHomes', [str(self.home / name) for name in ('.agents', '.claude')]):
                    path = Path(host) / 'skills' / Path(target).name
                    if path in links:
                        raise PluginError('Skill collision: ' + str(path))
                    links[path] = root / target
        return links

    def _validate_links(self, before, after, adopted=None):
        old = ({Path(name): Path(target) for name, target in before['ownedLinks'].items()}
               if 'ownedLinks' in before else self._links(before, legacy=True))
        new = self._links(after)
        old.update(adopted or {})
        changed = {name for name in old.keys() | new.keys() if old.get(name) != new.get(name)}
        for name in changed:
            path = name
            if path.parent.resolve() != path.parent:
                raise PluginError('Owned links cannot traverse symlinks: ' + str(path))
            if path.exists() or path.is_symlink():
                if not path.is_symlink() or name not in old or os.readlink(path) != str(old[name]):
                    kind = 'command' if path.parent == self.bin else 'skill'
                    raise PluginError(f'You already have a {kind} named {path.name}, which this plugin did not add: '
                                      f'{path}. Orc left it alone. Rename or remove it, then try again.')
        return old, new, changed

    def _commit_choices(self, before, after, identifiers, adopted=None, *, installing=False):
        # Store each explicit choice in the same atomic write as its effect.
        # Maintenance and sync keep the previous choice and its revision.
        for identifier in sorted(identifiers):
            record = after['installed'].get(identifier)
            choice = ('on' if record['enabled'] else 'off') if record else 'removed'
            after.setdefault('pluginEdits', {})[identifier] = [before['revision'] + 1, choice]
            if record and (installing or identifier not in before['installed']):
                removals = after.get('pluginRemovalEdits', {}).get(identifier)
                if removals:
                    import plugin_inventory
                    removals.pop(plugin_inventory.origin_fingerprint(self, identifier, record), None)
                prior = before.get('pluginEdits', {}).get(identifier)
                after.setdefault('pluginInstallEdits', {})[identifier] = [before['revision'] + 1, prior]
        self._commit(before, after, adopted)

    def _commit(self, before, after, adopted=None):
        old, new, changed = self._validate_links(before, after, adopted)
        self.bin.mkdir(parents=True, exist_ok=True)
        rollback = {}
        try:
            for name in changed:
                path = name
                path.parent.mkdir(parents=True, exist_ok=True)
                rollback[name] = os.readlink(path) if path.is_symlink() else None
                path.unlink(missing_ok=True)
                if name in new:
                    path.symlink_to(new[name])
            after['revision'] = before['revision'] + 1
            after['ownedLinks'] = {str(path): str(target) for path, target in new.items()}
            atomic_json(self.state_path, after)
        except BaseException:
            for name, target in rollback.items():
                path = name
                path.unlink(missing_ok=True)
                if target is not None:
                    path.symlink_to(target)
            raise

    def reconcile_links(self):
        with self._lock(None) as before:
            rows = self.list()['plugins']
            for row in rows:
                if row['enabled']:
                    self._validate_collisions(row['id'], row, before, rows)
            _, _, changed = self._validate_links(before, before)
            if changed:
                self._commit(before, json.loads(json.dumps(before)))

    def _validate_collisions(self, identifier, data, state, rows=None):
        for name in data.get('contributes', {}).get('commands', {}):
            if (self.root / 'bin' / name).exists():
                raise PluginError('Command shadows a core command: ' + name)
        theme = data.get('contributes', {}).get('theme', {}).get('id')
        if theme and any(row['id'] != identifier and row.get('contributes', {}).get('theme', {}).get('id') == theme
                         for row in rows or self.list()['plugins']):
            raise PluginError('Theme id collision: ' + theme)
        harness = data.get('contributes', {}).get('harness', {}).get('id')
        if harness and any(key != identifier and item['manifest'].get('contributes', {}).get('harness', {}).get('id') == harness
                           for key, item in state['installed'].items()):
            raise PluginError('Harness id collision: ' + harness)
        helpers = data.get('contributes', {}).get('railsHelpers')
        if helpers and any(key != identifier and item['enabled'] and
                           item['manifest'].get('contributes', {}).get('railsHelpers')
                           for key, item in state['installed'].items()):
            raise PluginError('Only one Rails helper provider can be enabled')
        # The terminal slot holds one multiplexer (ui/terminal_provider.py).
        if data.get('contributes', {}).get('terminal') and any(
                key != identifier and item['enabled'] and item['manifest'].get('contributes', {}).get('terminal')
                for key, item in state['installed'].items()):
            raise PluginError("Only one plugin can run Orc's terminals")

    def _requirements_met(self, state, changed):
        """Every enabled package's ``requires`` are installed and enabled, so a
        package never activates without what it builds on. The refusal names
        the step that fixes it from the side of the package being changed."""
        def data(identifier):
            record = state['installed'].get(identifier)
            if record and identifier in self.catalog():
                return self.catalog()[identifier][1]
            if record:
                return record['manifest']
            return self.catalog().get(identifier, (None, {'name': identifier}))[1]
        for identifier, record in state['installed'].items():
            if not record['enabled']:
                continue
            for need in data(identifier).get('requires', []):
                other = state['installed'].get(need)
                if other and other['enabled']:
                    continue
                name, needed = data(identifier).get('name', identifier), data(need).get('name', need)
                if changed == need:
                    raise PluginError('%s needs the %s plugin. Disable %s first.' % (name, needed, name))
                raise PluginError('%s needs the %s plugin. %s %s first.' % (
                    name, needed, 'Enable' if other else 'Add', needed))

    def _install_source(self, source, data, bundled):
        """Whether ``source`` is the bundled copy of its id, refusing a package
        that would stand in for one of Orc's own."""
        identifier = data['id']
        if self._policy and hasattr(self._policy, 'allow_install'):
            self._policy.allow_install(self, identifier, data, PluginError)
        catalog = self.catalog()
        if identifier in catalog and source.resolve() == catalog[identifier][0].resolve():
            bundled = True
        elif identifier in catalog:
            raise PluginError('External packages cannot shadow bundled ids; run orc-app-plugin add ' + identifier)
        if bundled and identifier not in catalog:
            raise PluginError('Unknown bundled package')
        return bundled

    def _install_plan(self, source, data, before, *, enable, bundled, adopt_legacy=None, source_revision=None,
                      replace_running=False, git_source=None, service_stops=False):
        """(record, state after, adopted links) for installing ``source``, or
        the refusal. It writes nothing, so checking a zip runs exactly what
        installing it would. ``replace_running`` replaces an enabled package
        that runs code in place: the runtime stops the old revision and starts
        the new one, as it does for a bundled package Orc updates.
        ``service_stops`` checks a plan whose caller stops an enabled copy's
        running external service first (install_over)."""
        identifier = data['id']
        if not self.platform_supported(data):
            raise PluginError(_unsupported_platform_error(data))
        if data.get('required') and not bundled:
            raise PluginError('Only bundled policy can require a package')
        self._validate_collisions(identifier, data, before)
        adopted = self._adopt(source, data, adopt_legacy) if adopt_legacy else {}
        content_digest = digest(source)
        previous = before['installed'].get(identifier)
        retained = previous or before.get('retired', {}).get(identifier)
        stopped_first = service_stops and previous and previous['enabled'] and not previous.get('linked')
        if (retained and retained['digest'] != content_digest and not stopped_first
                and self.external_service_pending(retained)):
            raise PluginError('Stop the previous external service before replacing its package. ' + self.recovery_message(retained))
        if (not bundled and not replace_running and previous and previous['enabled'] and not previous.get('linked')
                and previous['digest'] != content_digest
                and any(key in value.get('contributes', {})
                        for value in (previous['manifest'], data) for key in ('backend', 'frontend'))):
            raise PluginError('Disable this executable package before updating it; the working revision was retained')
        record = {'id': identifier, 'digest': content_digest, 'enabled': bool(enable or data.get('required')),
                  'manifest': data, 'sourceRevision': source_revision, 'skillHomes': self._skill_homes()}
        if previous and 'initialProjects' in previous:
            record['initialProjects'] = previous['initialProjects']
        elif not retained and not adopt_legacy:
            self._initial_projects(record)
        if bundled:
            record['catalogOrigin'] = self.catalog()[identifier][0].parent.name
        if git_source:
            record['gitSource'] = git_source
        if adopted:
            record['adoptedCommands'] = {str(path): str(target) for path, target in adopted.items()}
        after = json.loads(json.dumps(before))
        after['installed'][identifier] = record
        if bundled:
            self._settle_adoption(after, identifier, data)
        after.get('removedGit', {}).pop(identifier, None)
        after.get('retired', {}).pop(identifier, None)
        self._requirements_met(after, identifier)
        self._validate_links(before, after, adopted)
        return record, after, adopted

    def install_over(self, source, *, expected_revision=None, run=subprocess.run, sleep=time.sleep, **kwargs):
        """A manual install (a path, a zip or Install from Git) of ``source``.
        It replaces the copy of its id you have in place, even while it runs:
        a running external service is stopped with the old copy's stopCommand
        and started again with the new copy's, so installing a newer copy
        never needs a manual stop. What install() would refuse is refused
        before the service stops. A copy being turned off or removed is left
        alone: install() refuses it with the manual step. The result carries
        ``message`` when the service restarted or stayed stopped."""
        source = Path(source).absolute()
        data = manifest(source)
        bundled = self._install_source(source, data, False)
        with self._lock(expected_revision) as before:
            record, _after, _adopted = self._install_plan(
                source, data, before, enable=kwargs.get('enable', True), bundled=bundled,
                adopt_legacy=kwargs.get('adopt_legacy'), source_revision=kwargs.get('source_revision'),
                replace_running=True, git_source=kwargs.get('git_source'), service_stops=True)
            previous = before['installed'].get(data['id'])
        results = []

        def install():
            results.append(self.install(source, expected_revision=expected_revision, replace_running=True, **kwargs))
        done = ''
        if previous and not previous.get('linked') and previous['digest'] != record['digest']:
            done = self._replace_running(previous, install, run, sleep)
        if not results:
            install()
        if not done:
            return results[0]
        return {**results[0], 'message': '%s installed%s.' % (data.get('name') or data['id'], done)}

    def install(self, source, enable=True, expected_revision=None, *, bundled=False, adopt_legacy=None, source_revision=None,
                replace_running=False, git_source=None, explicit=True, expected_manifest=None, expected_digest=None):
        source = Path(source).absolute()
        data = manifest(source)
        identifier = data['id']
        if expected_manifest is not None and data != expected_manifest:
            raise Conflict('Plugin changed before install')
        bundled = self._install_source(source, data, bundled)
        with self._lock(expected_revision) as before:
            record, after, adopted = self._install_plan(
                source, data, before, enable=enable, bundled=bundled, adopt_legacy=adopt_legacy,
                source_revision=source_revision, replace_running=replace_running, git_source=git_source)
            if git_source and not explicit:
                prior = before['installed'].get(identifier) or before.get('removedGit', {}).get(identifier)
                if prior and prior.get('gitSource') == git_source:
                    record['gitIdentity'] = prior.get('gitIdentity', [prior.get('sourceRevision'), prior['digest']])
            content_digest = record['digest']
            destination = self._root(record)
            if expected_digest is not None and (content_digest != expected_digest or destination.is_symlink()
                                                or digest(destination) != expected_digest):
                raise Conflict('Approved plugin changed before restore')
            created = not bundled and not destination.exists()
            if created:
                destination.parent.mkdir(parents=True, exist_ok=True)
                with tempfile.TemporaryDirectory(prefix='.stage-', dir=destination.parent) as staging:
                    staged = Path(staging) / 'package'
                    shutil.copytree(source, staged)
                    manifest(staged)
                    if digest(staged) != content_digest:
                        raise PluginError('Package changed while installing')
                    # Moving a directory between parents requires write access on
                    # the directory itself; immutable runtime packages lack it.
                    staged.chmod(staged.stat().st_mode | 0o200)
                    staged.rename(destination)
            try:
                self._commit_choices(before, after, (identifier,) if explicit else (), adopted, installing=True)
            except BaseException:
                if created:
                    shutil.rmtree(destination)
                raise
        return {**self.list(), 'installedId': identifier}

    def _refuse_zip(self, root, data, state):
        """Refusals for a zip that installing would otherwise accept or word
        for the terminal: one of Orc's own packages, or this very version."""
        identifier = data['id']
        if not self.platform_supported(data):
            raise PluginError(_unsupported_platform_error(data))
        if identifier in self.catalog():
            raise PluginError('this Orc already ships %s. Turn it on in the plugin list instead' % data['name'])
        record = state['installed'].get(identifier)
        if record and record['enabled'] and not record.get('linked') and record['digest'] == digest(root):
            raise PluginError('this version of %s is already installed and on' % data['name'])

    def exportable(self, identifier):
        """Whether ``identifier`` runs from Orc's own copy of a package installed
        by hand or from Git: not one Orc ships, nor a linked folder."""
        record = self._state_readonly()['installed'].get(identifier)
        return bool(record) and not record.get('linked') and identifier not in self.catalog()

    def export_zip(self, identifier, destination):
        """Zips the installed copy of ``identifier`` to ``destination`` in one
        folder named for its id, which unpack_zip() takes back. A failure
        leaves no partial file."""
        if not self.exportable(identifier):
            raise PluginError('Only an installed package that Orc does not ship can be exported')
        root = self._root(self._state_readonly()['installed'][identifier], pinned=True)
        name = manifest(root)['name']
        destination = Path(destination)
        destination.parent.mkdir(parents=True, exist_ok=True)
        fd, temporary = tempfile.mkstemp(prefix='.plugin-export-', suffix='.zip', dir=destination.parent)
        try:
            with os.fdopen(fd, 'wb') as handle, zipfile.ZipFile(
                    handle, 'w', zipfile.ZIP_DEFLATED, strict_timestamps=False) as archive:
                for path in sorted(root.rglob('*')):
                    relative = path.relative_to(root).as_posix()
                    if path.is_file() and not _zip_junk(relative):
                        archive.write(path, identifier + '/' + relative)
            os.chmod(temporary, 0o644)
            os.replace(temporary, destination)
        except BaseException:
            Path(temporary).unlink(missing_ok=True)
            raise
        return {'path': str(destination), 'name': destination.name, 'size': destination.stat().st_size,
                'plugin': {'id': identifier, 'name': name}}

    def check_zip(self, archive, filename=None):
        """What the confirm screen shows for a dropped plugin zip, installing
        nothing: its name, version, what it adds and needs, whether it runs
        code, the version it replaces, and ``error`` when installing it would
        be refused. ``canInstall`` is true only without one."""
        result = {'filename': filename or 'plugin.zip', 'size': os.path.getsize(archive), 'canInstall': False}
        with tempfile.TemporaryDirectory(prefix='orc-plugin-zip-') as tmp:
            try:
                root = unpack_zip(archive, Path(tmp) / 'zip')
            except PluginError as error:
                return {**result, 'error': _zip_refusal(error)}
            try:
                raw = json.loads((root / 'orc-plugin.json').read_text())
            except (OSError, ValueError):
                raw = {}
            raw = raw if isinstance(raw, dict) else {}
            for key in ('id', 'name', 'version', 'description'):
                if isinstance(raw.get(key), str) and raw[key].strip():
                    result[key] = raw[key].strip()
            icon = raw.get('icon')
            contributions = raw.get('contributes')
            theme = contributions.get('theme') if isinstance(contributions, dict) else None
            if not icon and isinstance(theme, dict):
                icon = theme.get('icon')
            try:
                path = package_file(root, icon) if isinstance(icon, str) and icon.lower().endswith('.png') else None
                if path and path.stat().st_size <= ZIP_ICON_MAX_BYTES:
                    result['icon'] = 'data:image/png;base64,' + base64.b64encode(path.read_bytes()).decode()
            except (PluginError, OSError):
                pass
            try:
                state = self._state()
                previous = state['installed'].get(result.get('id'))
                if previous and not previous.get('linked'):
                    result['previousVersion'] = previous['manifest'].get('version')
                data = manifest(root)
                result.update(adds=zip_adds(data), trust=trust(data), theme=bool(data.get('contributes', {}).get('theme')),
                              requires=[self._requirement_row(need, state) for need in data.get('requires', [])])
                self._refuse_zip(root, data, state)
                self._install_source(root, data, False)
                if result['theme'] and set(data['contributes']) <= LINKABLE:
                    result['themeOnly'] = True
                    result['colours'] = _zip_theme_colours(root, data['contributes']['theme'])
                with self._lock(None) as before:
                    result['revision'] = before['revision']
                    self._install_plan(root, data, before, enable=True, bundled=False, replace_running=True,
                                       service_stops=True)
            except PluginError as error:
                result['error'] = _zip_refusal(error)
                return result
        result['canInstall'] = True
        return result

    def _requirement_row(self, identifier, state):
        catalog = self.catalog()
        record = state['installed'].get(identifier)
        name = (record['manifest'].get('name') if record else None) or (
            catalog[identifier][1].get('name') if identifier in catalog else identifier)
        return {'id': identifier, 'name': name, 'on': bool(record and record['enabled']), 'installed': bool(record)}

    def install_zip(self, archive, expected_revision=None):
        """Installs a dropped plugin zip, turned on. A newer version of an
        installed package replaces it in place, even while it runs: the
        runtime stops the old revision and starts the new one."""
        with tempfile.TemporaryDirectory(prefix='orc-plugin-zip-') as tmp:
            try:
                root = unpack_zip(archive, Path(tmp) / 'zip')
                data = manifest(root)
                self._refuse_zip(root, data, self._state())
                return self.install_over(root, enable=True, expected_revision=expected_revision)
            except Conflict:
                raise
            except PluginError as error:
                raise PluginError(_zip_refusal(error)) from error

    def link(self, source, enable=True, expected_revision=None):
        """Use a theme folder in place, for working on it: Orc reads the
        folder itself, and an edit reaches open windows on their next
        plugin refresh (within a few seconds). ``install`` pins a copy instead."""
        source = Path(source).absolute()
        data = manifest(source)
        identifier = data['id']
        if not self.platform_supported(data):
            raise PluginError(_unsupported_platform_error(data))
        if set(data.get('contributes', {})) - LINKABLE:
            raise PluginError('Only themes, with an optional frontend, can be linked; install this package instead')
        if identifier in self.catalog():
            raise PluginError('External packages cannot shadow bundled ids; pick another id')
        if data.get('required'):
            raise PluginError('Only bundled policy can require a package')
        if self._policy and hasattr(self._policy, 'allow_link'):
            self._policy.allow_link(self, identifier, data, PluginError)
        with self._lock(expected_revision) as before:
            self._validate_collisions(identifier, data, before)
            previous = before['installed'].get(identifier)
            if (previous and previous['enabled'] and not previous.get('linked')
                    and 'frontend' in previous['manifest'].get('contributes', {})):
                raise PluginError('Disable this executable package before linking over it; the working revision was retained')
            after = json.loads(json.dumps(before))
            after['installed'][identifier] = {
                'id': identifier, 'digest': digest(source), 'enabled': bool(enable), 'manifest': data,
                'linked': str(source.resolve()), 'skillHomes': self._skill_homes()}
            after.get('removedGit', {}).pop(identifier, None)
            after.get('retired', {}).pop(identifier, None)
            self._requirements_met(after, identifier)
            self._validate_links(before, after)
            self._commit_choices(before, after, (identifier,))
        return {**self.list(), 'installedId': identifier}

    def _adopt(self, source, data, legacy):
        legacy = Path(legacy).absolute()
        if legacy.is_symlink() or legacy.resolve() != legacy:
            raise PluginError('Legacy source cannot contain symlinks')
        commands = data.get('contributes', {}).get('commands', {})
        checkout = all((legacy / item).is_file() for item in ('install.sh', 'bin/orc-ui', 'ui/serve.py'))
        if not checkout:
            if legacy != (self.home / '.orc/plugins' / data['id']).resolve():
                raise PluginError('Adoption requires an old checkout or the installed package directory')
            if not legacy.is_dir() or legacy.is_symlink():
                raise PluginError('Missing legacy package')
            for name, target in commands.items():
                if os.path.lexists(self.bin / name) and not (legacy / target).is_file():
                    raise PluginError('Incomplete legacy package: ' + name)
        adopted = {}
        for name, target in commands.items():
            expected = legacy / ('bin/' + name if checkout else target)
            path = self.bin / name
            if not os.path.lexists(path):
                continue
            if not path.is_symlink() or Path(os.path.abspath(path.parent / os.readlink(path))) != expected:
                raise PluginError('Legacy command ownership could not be verified: ' + name)
            adopted[path] = Path(os.readlink(path))
        if commands and not adopted:
            raise PluginError('Legacy command ownership could not be verified: ' + next(iter(commands)))
        return adopted

    def set_enabled(self, identifier, enabled, expected_revision=None, *, explicit=True, expected_manifest=None, expected_digest=None):
        if not isinstance(enabled, bool):
            raise PluginError('Enabled must be a boolean')
        with self._lock(expected_revision) as before:
            catalog = self.catalog()
            if self._policy and hasattr(self._policy, 'allow_switch'):
                self._policy.allow_switch(self, identifier, PluginError)
            if identifier in catalog and catalog[identifier][1].get('required') and not enabled:
                raise PluginError('Required package cannot be disabled')
            if identifier not in before['installed']:
                raise PluginError('Install the package first')
            after = json.loads(json.dumps(before))
            record = after['installed'][identifier]
            data = manifest(self._root(record))
            if expected_manifest is not None and data != expected_manifest:
                raise Conflict('Plugin changed before switching')
            if enabled and not self.platform_supported(data):
                raise PluginError(_unsupported_platform_error(data))
            if enabled:
                self._validate_collisions(identifier, data, before)
                record['skillHomes'] = list(dict.fromkeys([*record.get('skillHomes', []), *self._skill_homes()]))
            record['enabled'] = enabled
            self._requirements_met(after, identifier)
            if expected_digest is not None:
                root = self._root(record)
                if root.is_symlink() or digest(root) != expected_digest:
                    raise Conflict('Approved plugin changed before switching')
            self._commit_choices(before, after, (identifier,) if explicit else ())
        return self.list()

    def uninstall(self, identifier, expected_revision=None, *, explicit=True):
        with self._lock(expected_revision) as before:
            catalog = self.catalog()
            if self._policy and hasattr(self._policy, 'allow_uninstall'):
                self._policy.allow_uninstall(self, identifier, PluginError)
            if identifier in catalog and catalog[identifier][1].get('required'):
                raise PluginError('Required package cannot be removed')
            if identifier not in before['installed']:
                raise PluginError('Package is not installed')
            after = json.loads(json.dumps(before))
            if after['installed'][identifier]['manifest'].get('contributes', {}).get('externalService'):
                after.setdefault('retired', {})[identifier] = after['installed'][identifier]
            record = after['installed'][identifier]
            # Preserve the source even if it leaves the catalog before the next check-in.
            removed = {k: record[k] for k in ('id', 'digest', 'gitSource', 'gitIdentity', 'sourceRevision', 'linked', 'catalogOrigin')
                       if k in record}
            if (identifier in catalog and not record.get('linked') and not record.get('sourceRevision')
                    and not self._root(record, pinned=True).exists()
                    and (record.get("catalogOrigin") or matches_legacy_package(catalog[identifier][0], record))):
                removed.setdefault('catalogOrigin', catalog[identifier][0].parent.name)
            if explicit:
                # Keep the revision of each distinct removed source, even when
                # another install under the same ID supersedes removedGit.
                import plugin_inventory
                origin = plugin_inventory.origin_fingerprint(self, identifier, removed)
                after.setdefault('pluginRemovalEdits', {}).setdefault(identifier, {})[origin] = before['revision'] + 1
            after.setdefault('removedGit', {})[identifier] = removed
            del after['installed'][identifier]
            if identifier in catalog and 'catalogSeen' in after:
                # Removed before the next start recorded it: still not new.
                after['catalogSeen'] = sorted({*after['catalogSeen'], identifier})
            self._requirements_met(after, identifier)
            self._commit_choices(before, after, (identifier,) if explicit else ())
        # In-flight requests can still own code from this revision; data and pinned
        # revisions survive removal rather than invalidating those requests.
        return self.list()

    def _public_themes(self, catalog):
        return {identifier for identifier, (source, data) in catalog.items()
                if source.parent == self.root / 'app-plugins' and data.get('contributes', {}).get('theme')
                and self.platform_supported(data)}

    def _on_when_new(self, catalog):
        """Packages that come on once when they are new to this home: public
        themes, and what the catalog policy adds. catalogSeen remembers them,
        so a later disable or removal sticks."""
        ids = self._public_themes(catalog)
        if self._policy and hasattr(self._policy, 'on_by_default'):
            ids |= {identifier for identifier, (_, data) in catalog.items()
                    if self.platform_supported(data) and self._policy.on_by_default(self, identifier, data)}
        return ids

    def _new_arrivals(self, state, catalog):
        seen = set(state.get('catalogSeen', catalog))
        seen.update(new for old, new in RENAMED_BUNDLED.items() if old in seen)
        return self._on_when_new(catalog) - seen

    def _pending_adoptions(self, state, catalog):
        excluded = (self._policy.exclude_from_adoptions
                    if self._policy and hasattr(self._policy, 'exclude_from_adoptions') else lambda _r, _d: False)
        tools = {identifier: data for identifier, (_, data) in catalog.items()
                 if 'theme' not in data.get('contributes', {}) and not excluded(self, data)
                 and self.platform_supported(data)}
        # Tools opt in to adoption. What is on when new uses catalog history so
        # a removal sticks even when there is no installed record left to migrate.
        upgrade = {identifier for identifier, data in tools.items()
                   if data.get('adoptOnUpgrade') or self._adopt_marker(data)}
        return sorted(self._new_arrivals(state, catalog) | (upgrade - set(state.get('upgradeAdopted', []))))

    @staticmethod
    def _unasked_adoptions(state, catalog):
        """UNASKED_ADOPTIONS still installed from the time being new to the
        catalog switched them on, and not yet switched off for that."""
        done = set(state.get(UNASKED_ADOPTIONS_UNDONE, []))
        adopted = set(state.get('upgradeAdopted', []))
        return [identifier for identifier in UNASKED_ADOPTIONS
                if identifier not in done and identifier in adopted and identifier in state.get('installed', {})
                and identifier in catalog and not catalog[identifier][1].get('adoptOnUpgrade')
                and 'adoptOnUpgradeIf' not in catalog[identifier][1]]

    @staticmethod
    def _settle_adoption(state, identifier, data):
        """Once a package that adopts by marker is installed, by hand or by
        adoption, its marker no longer decides: removing it later must stick
        though the marker file remains."""
        if 'adoptOnUpgradeIf' in data and identifier not in state.setdefault('upgradeAdopted', []):
            state['upgradeAdopted'].append(identifier)

    def _adopt_marker(self, data):
        """Whether ``adoptOnUpgradeIf`` names a file this home has: core used
        to keep that state, so this machine already uses what the package now
        holds."""
        marker = data.get('adoptOnUpgradeIf')
        if not marker:
            return False
        try:
            return (self.home / marker).stat().st_size > 2
        except OSError:
            return False

    def _bundled_requirements(self, choices, catalog):
        choices = list(choices)
        for identifier in choices:
            choices.extend(need for need in catalog[identifier][1].get('requires', [])
                           if need in catalog and need not in choices)
        return choices

    def setup(self, choices, expected_revision=None, *, include_themes=False, explicit=True):
        catalog = self.catalog()
        if not isinstance(choices, list) or any(not isinstance(item, str) or item not in catalog for item in choices):
            raise PluginError('Setup accepts bundled plugin ids only')
        if self._policy and hasattr(self._policy, 'filter_setup_choices'):
            choices = self._policy.filter_setup_choices(self, choices, catalog)
        for item in choices:
            if not self.platform_supported(catalog[item][1]):
                raise PluginError(_unsupported_platform_error(catalog[item][1]))
        requested = set(choices) if explicit else set()
        adoptable = sorted(identifier for identifier, (_, data) in catalog.items()
                           if (data.get('adoptOnUpgrade') or 'adoptOnUpgradeIf' in data)
                           and self.platform_supported(data))
        with self._lock(expected_revision) as before:
            if include_themes and not before.get('setupComplete'):
                choices = [*choices, *sorted(self._on_when_new(catalog) - set(choices))]
            choices = self._bundled_requirements(choices, catalog)
            if before.get('setupComplete'):
                # An explicit rerun selects tools by name but still picks up what is on when new.
                arrivals = self._new_arrivals(before, catalog)
                pending = self._pending_adoptions(before, catalog)
                unseen = catalog.keys() - set(before.get('catalogSeen', catalog))
                selected = [identifier for identifier in choices if identifier in pending or identifier in unseen]
                if not pending and not selected and 'catalogSeen' in before:
                    return self.list()
                after = json.loads(json.dumps(before))
                for identifier in pending:
                    if identifier not in selected and identifier in arrivals:
                        selected.append(identifier)
                    if identifier not in after.setdefault('upgradeAdopted', []):
                        after['upgradeAdopted'].append(identifier)
                for identifier in self._bundled_requirements(selected, catalog):
                    if identifier not in after['installed']:
                        self._add_bundled(after, identifier, chosen=identifier in choices)
                self._requirements_met(after, None)
                after['catalogSeen'] = sorted(set(before.get('catalogSeen', [])) | catalog.keys())
                self._commit_choices(before, after, requested.intersection(after['installed']) - before['installed'].keys())
                return self.list()
            after = json.loads(json.dumps(before))
            for identifier, (source, data) in catalog.items():
                if identifier in after['installed'] or not (data.get('required') or identifier in choices):
                    continue
                self._add_bundled(after, identifier, chosen=identifier in choices)
            after['catalogSeen'] = sorted(catalog)
            after['upgradeAdopted'] = adoptable
            after['setupComplete'] = True
            self._commit_choices(before, after, requested.intersection(after['installed']) - before['installed'].keys())
        return self.list()

    def setup_defaults(self, expected_revision=None):
        """Enable what is on when new alongside required and default packages."""
        choices = [identifier for identifier, (_, data) in self.catalog().items()
                   if data.get('onByDefault') and self.platform_supported(data)]
        return self.setup(choices, expected_revision, include_themes=True, explicit=False)

    @staticmethod
    def _initial_projects(record):
        # New installs of built-ins and explicitly chosen tools inherit the default. Older installs
        # and automatic adoptions may have saved None by omitting the scope.
        cloud = record.get('manifest', record).get('contributes', {}).get('harness', {}).get('cloud')
        if isinstance(cloud, dict) and cloud.get('initialProjects') == 'all':
            record['initialProjects'] = 'all'

    def _add_bundled(self, state, identifier, *, chosen=False):
        source, data = self.catalog()[identifier]
        self._validate_collisions(identifier, data, state)
        self._settle_adoption(state, identifier, data)
        state.get('removedGit', {}).pop(identifier, None)
        state['installed'][identifier] = {'id': identifier, 'digest': digest(source), 'enabled': True,
                                          'catalogOrigin': source.parent.name,
                                          'manifest': data, 'skillHomes': self._skill_homes()}
        if chosen or data.get('required'):
            self._initial_projects(state['installed'][identifier])

    def _retired_bundled(self, state, catalog):
        """Installed records of RETIRED_BUNDLED packages that came from an old
        release. A pinned or linked copy still has its files and stays,
        except for REMOVED_PACKAGES, which nothing could run any more."""
        retired = []
        extra_retired = (self._policy.retired_bundled()
                         if self._policy and hasattr(self._policy, 'retired_bundled') else {})
        extra_removed = (self._policy.removed_packages()
                         if self._policy and hasattr(self._policy, 'removed_packages') else {})
        removed = {**REMOVED_PACKAGES, **extra_removed}
        for identifier, name in {**RETIRED_BUNDLED, **extra_retired, **removed}.items():
            record = state['installed'].get(identifier)
            if not record or identifier in catalog or record['manifest'].get('name') != name:
                continue
            if identifier in removed or (
                    not record.get('linked') and not self._root(record, pinned=True).exists()):
                retired.append(identifier)
        return retired

    @staticmethod
    def _without_replaced_links(state):
        """state without the owned links something else has since replaced,
        such as install.sh linking a command that moved into core's bin/
        over a retired package's link. Orc no longer owns those, so retiring
        the package leaves them be instead of refusing them."""
        owned = state.get('ownedLinks')
        if not owned:
            return state
        kept = {path: target for path, target in owned.items()
                if not os.path.lexists(path) or (os.path.islink(path) and os.readlink(path) == target)}
        return state if len(kept) == len(owned) else {**state, 'ownedLinks': kept}

    def _required_missing(self, state, catalog):
        """Required packages this home has no enabled record for: a package
        that became part of Orc after setup, or one an older Orc let you
        switch off. Its commands and agent skills are linked only from an
        enabled record."""
        return sorted(identifier for identifier, (_, data) in catalog.items()
                      if data.get('required') and self.platform_supported(data)
                      and not (state['installed'].get(identifier) or {}).get('enabled'))

    def ensure_required(self):
        """Install or switch on every required package, so its commands and
        skills are linked on a home whose setup came before it was required."""
        catalog = self.catalog()
        state = self._state()
        if not state.get('setupComplete') or not self._required_missing(state, catalog):
            return
        with self._lock(None) as before:
            missing = self._required_missing(before, catalog)
            if not missing:
                return
            after = json.loads(json.dumps(before))
            for identifier in missing:
                if identifier in after['installed']:
                    after['installed'][identifier]['enabled'] = True
                else:
                    self._add_bundled(after, identifier)
            self._requirements_met(after, None)
            self._commit(before, after)

    def _renamed_bundled(self, state, catalog):
        """Installed records of RENAMED_BUNDLED packages whose new id is in the
        catalog, skipping linked or pinned copies whose files still exist."""
        renamed = []
        for old_id, new_id in RENAMED_BUNDLED.items():
            record = state['installed'].get(old_id)
            if not record or old_id in catalog or new_id not in catalog:
                continue
            if not record.get('linked') and not self._root(record, pinned=True).exists():
                renamed.append((old_id, new_id))
        return renamed

    def adopt_upgrades(self):
        """Remember old catalogs without overriding their optional choices."""
        catalog = self.catalog()
        state = self._state()
        if self._renamed_bundled(state, catalog):
            with self._lock(None) as before:
                renamed = self._renamed_bundled(before, self.catalog())
                if renamed:
                    after = json.loads(json.dumps(before))
                    for old_id, new_id in renamed:
                        old_record = after['installed'].pop(old_id)
                        target = after['installed'].get(new_id)
                        if not target:
                            self._add_bundled(after, new_id)
                            after['installed'][new_id]['enabled'] = bool(old_record.get('enabled'))
                        elif old_record.get('enabled') and not target.get('linked'):
                            target['enabled'] = True
                        for key in ('catalogSeen', 'upgradeAdopted'):
                            if key in after and old_id in after[key]:
                                after[key] = sorted({new_id if item == old_id else item for item in after[key]})
                    self._commit(self._without_replaced_links(before), after)
            state = self._state()
        if self._retired_bundled(state, catalog):
            with self._lock(None) as before:
                retired = self._retired_bundled(before, self.catalog())
                if retired:
                    after = json.loads(json.dumps(before))
                    if "cloudflare" in retired:
                        from cloudflare_account.cloudflare_link import Link
                        Link(self.state_path.parent).remember_activation(before["installed"]["cloudflare"]["enabled"])
                    migrated_home = {}
                    if "sticky-notes" in retired and before["installed"]["sticky-notes"].get("enabled"):
                        migrated_home["homeStickyNotes"] = True
                    if "reminders" in retired and before["installed"]["reminders"].get("enabled"):
                        migrated_home["homeReminders"] = True
                    if migrated_home:
                        import chat_settings
                        chat_settings.seed_prefs(str(self.state_path.parent), migrated_home)
                    for identifier in retired:
                        after['installed'].pop(identifier)
                    self._commit(self._without_replaced_links(before), after)
            state = self._state()
        if not state.get('setupComplete'):
            return self.list()
        try:
            self.ensure_required()
        except PluginError as error:
            # A collision on one required package must not hold back the
            # optional adoptions below; list() still shows it enabled.
            print('application plugins: required package: %s' % error, file=sys.stderr)
        state = self._state()
        if self._unasked_adoptions(state, catalog):
            with self._lock(None) as before:
                unasked = self._unasked_adoptions(before, catalog)
                if unasked:
                    after = json.loads(json.dumps(before))
                    for identifier in unasked:
                        if after['installed'][identifier].get('enabled'):
                            after['installed'][identifier]['enabled'] = False
                        undone = after.setdefault(UNASKED_ADOPTIONS_UNDONE, [])
                        undone.append(identifier)
                    self._requirements_met(after, None)
                    self._commit(before, after)
            state = self._state()
        if 'catalogSeen' in state and not self._pending_adoptions(state, catalog):
            return self.list()
        with self._lock(None) as before:
            pending = self._pending_adoptions(before, catalog)
            if 'catalogSeen' in before and not pending:
                return self.list()
            after = json.loads(json.dumps(before))
            adopted = after.setdefault('upgradeAdopted', [])
            retired = {}
            for identifier in self._bundled_requirements(pending, catalog):
                if identifier not in adopted:
                    adopted.append(identifier)
                if identifier not in after['installed']:
                    self._add_bundled(after, identifier)
                    retired.update(self._retired_core_links(self.catalog()[identifier][1]))
            self._requirements_met(after, None)
            after['catalogSeen'] = sorted(set(before.get('catalogSeen', [])) | catalog.keys())
            self._commit(before, after, retired)
        return self.list()

    def _retired_core_links(self, data):
        """Links an older Orc made for the package's commands while core still
        had them, as install.sh does: ``~/.local/bin/<name>`` to some
        ``bin/<name>``. Adoption replaces them; any other file stays refused."""
        found = {}
        for name in data.get('contributes', {}).get('commands', {}):
            path = self.bin / name
            if path.is_symlink() and PurePosixPath(os.readlink(path)).parts[-2:] == ('bin', name):
                found[path] = Path(os.readlink(path))
        return found

    SERVICE_STOP_SECONDS = 30

    def refresh_from_release(self, run=subprocess.run, sleep=time.sleep):
        """Updates each pinned package the catalog policy says follows this
        release to the release's own copy, so upgrading Orc carries its fixes.
        A running external service is stopped with the old copy's stopCommand
        and started again with the new copy's startCommand. Git and linked
        installs keep their source. Returns one line per package it touched."""
        sources = self._policy.release_sources(self) if self._policy and hasattr(self._policy, 'release_sources') else {}
        lines = []
        for identifier, source in sorted(sources.items()):
            try:
                line = self._refresh_package(identifier, Path(source), run, sleep)
            except (PluginError, OSError, subprocess.SubprocessError) as error:
                line = '%s did not update: %s' % (identifier, error)
            if line:
                lines.append(line)
        return lines

    def _refresh_package(self, identifier, source, run, sleep):
        record = self._state()['installed'].get(identifier)
        if not record or record.get('linked') or record.get('sourceRevision') or digest(source) == record['digest']:
            return None
        name = manifest(source).get('name') or identifier
        done = self._replace_running(record, lambda: self.install(
            source, enable=record['enabled'], replace_running=True, explicit=False), run, sleep)
        return None if done is None else name + ' updated to this release' + done

    def _replace_running(self, record, install, run, sleep):
        """Runs ``install`` in place of ``record``'s copy. A running external
        service is stopped with the old copy's stopCommand and started again
        with the new copy's. Returns what happened to the service, appended to
        the line that names the update ('' when none ran), or None when the
        package is mid-disable and nothing was replaced."""
        identifier = record['id']
        running = self.external_service_pending(record)
        if running and not record['enabled']:
            return None  # Mid-disable: Settings is waiting on the user to stop it.
        if running:
            self._service_command(record, 'stopCommand', run)
            deadline = time.monotonic() + self.SERVICE_STOP_SECONDS
            while self.external_service_pending(record):
                if time.monotonic() >= deadline:
                    raise PluginError('its service did not stop. ' + self.recovery_message(record))
                sleep(0.25)
        try:
            install()
        except BaseException:
            if running:  # The old copy is still installed: start its service again.
                try:
                    self._service_command(record, 'startCommand', run)
                except (PluginError, OSError, subprocess.SubprocessError):
                    pass
            raise
        if not running:
            return ''
        if self._service_command(self._state()['installed'][identifier], 'startCommand', run):
            return '; its service restarted'
        return '; its service is stopped, so start it again'

    def _service_command(self, record, key, run):
        """Runs the record's externalService ``key`` command from its pinned copy;
        False when the package declares none."""
        command = record['manifest'].get('contributes', {}).get('externalService', {}).get(key)
        if not command:
            return False
        root = self._root(record, pinned=True)
        done = run([str(root / command[0]), *command[1:]], cwd=root, capture_output=True, text=True, timeout=120)
        if done.returncode:
            last = [line for line in (done.stderr or done.stdout or '').splitlines() if line.strip()][-1:]
            raise PluginError('%s exited %d%s' % (shlex.join(command), done.returncode, ': ' + last[0] if last else ''))
        return True

    @staticmethod
    def _validate_git_source(source):
        parsed = urlsplit(source)
        if source.startswith('-') or '\n' in source or '\r' in source or parsed.query or parsed.fragment:
            raise PluginError('Invalid Git source')
        if parsed.scheme and parsed.scheme not in ('https', 'ssh', 'file'):
            raise PluginError('Use HTTPS, SSH or a local Git source')
        if parsed.password or (parsed.scheme == 'https' and parsed.username):
            raise PluginError('Credential-bearing Git URLs are not accepted; use your Git credential helper')
        if not parsed.scheme and not (source.startswith('/') or re.fullmatch(r'[\w.-]+@[\w.-]+:[\w./-]+', source)):
            raise PluginError('Use an explicit Git URL or absolute local path')

    @staticmethod
    def _validate_branch(branch):
        if (not isinstance(branch, str) or not branch or branch.startswith('-') or '..' in branch
                or not re.fullmatch(r'[\w./-]+', branch) or branch.endswith(('/', '.lock')) or '//' in branch):
            raise PluginError('Invalid Git branch name')

    @staticmethod
    def _git(*args, check=True, timeout=300):
        """Git with the machine's own sign-in, never a prompt, hooks or the
        ext transport. The system config stays on: Homebrew's and Apple's Git
        keep the keychain sign-in for HTTPS there."""
        env = {**os.environ, 'GIT_TERMINAL_PROMPT': '0'}
        env.pop('GIT_CONFIG_NOSYSTEM', None)
        try:
            result = subprocess.run(['git', '-c', 'core.hooksPath=/dev/null', '-c', 'protocol.ext.allow=never', *args],
                                    env=env, capture_output=True, timeout=timeout, stdin=subprocess.DEVNULL)
        except subprocess.TimeoutExpired:
            raise GitFailure('Git took too long to reach the repository; try again', 'other') from None
        if result.returncode and check:
            raise GitFailure('Git could not read the source/revision; check access with your existing credentials',
                             'other', result.stderr.decode(errors='replace'))
        return result

    def remote_branches(self, source, timeout=30):
        """(default branch, branch names) of a repository, read with
        ``git ls-remote`` and this Mac's sign-in. Raises a GitFailure that
        says why when Git cannot read it."""
        self._validate_git_source(source)
        result = self._git('ls-remote', '--symref', '--', source, 'HEAD', 'refs/heads/*', check=False, timeout=timeout)
        if result.returncode:
            raise git_failure(result.stderr, source)
        default, branches = None, set()
        for line in result.stdout.decode(errors='replace').splitlines():
            target, _, ref = line.partition('\t')
            if target.startswith('ref: refs/heads/') and ref == 'HEAD':
                default = target[len('ref: refs/heads/'):]
            elif ref.startswith('refs/heads/'):
                branches.add(ref[len('refs/heads/'):])
        return default or ('main' if 'main' in branches else 'master' if 'master' in branches else None), branches

    def resolve_git(self, text):
        """What Install from Git fills in from one pasted address or page
        link: the clone ``url``, ``transport`` (https or ssh, the first that
        works, HTTPS first), ``branch`` (the link's, else the repository's
        default) and ``subdir``. A local folder or other address is looked up
        as typed. A lookup that fails on every transport raises the HTTPS
        failure, or the SSH one when that got further."""
        raw = str(text or '').strip()
        if not raw:
            raise PluginError('Enter the repository to install from.')
        link = parse_git_link(raw)
        url, transport, default, branches = self._first_readable(raw, link)
        branch, subdir = split_branch_path(link['rest'], branches) if link and link['rest'] else (default or '', '')
        result = {'url': url, 'transport': transport, 'branch': branch, 'subdir': subdir,
                  'defaultBranch': default, 'fromLink': bool(link and link['rest'])}
        if branch and branch not in branches:
            result['error'] = {'kind': 'branch', 'message': '%s has no branch %s.' % (link['path'] if link else url, branch)}
        return result

    def readable_git(self, source):
        """The address of ``source`` that this machine's sign-in can read:
        HTTPS, else SSH. Raises the GitFailure resolve_git would."""
        return self._first_readable(source, parse_git_link(source))[0]

    def _first_readable(self, raw, link):
        """(url, transport, default branch, branch names) over the first
        transport that can read the repository."""
        failures = []
        for transport, url in [('https', link['https']), ('ssh', link['ssh'])] if link else [(None, raw)]:
            try:
                return (url, transport, *self.remote_branches(url))
            except GitFailure as failure:
                failures.append(failure)
        # SSH reaching the server but finding nothing says more than HTTPS
        # being turned down, since GitHub hides private repositories.
        worst = next((failure for failure in failures if failure.kind != 'auth'), failures[0])
        if len(failures) > 1 and all(failure.kind == 'auth' for failure in failures):
            raise GitFailure("This device's Git sign-in was turned down over HTTPS and SSH for %s." % link['path'], 'auth')
        worst.kinds = {failure.kind for failure in failures}
        raise worst

    def _clone(self, source, tmp, branch=None):
        clone = Path(tmp) / 'source'
        narrow = ['--single-branch', '--branch', branch] if branch else []
        self._git('clone', '--no-checkout', '--no-local', *narrow, '--', source, str(clone))
        return clone

    def _package_at(self, clone, commit, subdir, tmp):
        """The package folder ``subdir`` at ``commit``, without .git or the
        rest of the repository. An empty ``subdir`` is the repository root."""
        archive = Path(tmp) / 'package.tar'
        archive.write_bytes(self._git('-C', str(clone), 'archive', commit + (':' + subdir if subdir else '')).stdout)
        package = Path(tmp) / 'package'
        package.mkdir()
        with tarfile.open(archive) as handle:
            for member in handle.getmembers():
                if member.name.rstrip('/') in ('', '.'):
                    continue
                target = package / relative_path(member.name.rstrip('/'))
                if member.isdir():
                    target.mkdir(parents=True, exist_ok=True)
                elif member.isfile():
                    target.parent.mkdir(parents=True, exist_ok=True)
                    target.write_bytes(handle.extractfile(member).read())
                    target.chmod(member.mode & 0o777)
                else:
                    raise PluginError('Git package contains links or special files')
        return package

    def install_git(self, source, subdir='', ref=None, *, branch=None, follow=False, expected_id=None, approved=None, **kwargs):
        """Installs the package at ``subdir`` of a Git repository. With
        ``branch`` it installs that branch's current commit and remembers the
        branch: pinned there, or following it when ``follow`` is true. Without
        one it installs ``ref`` (HEAD by default) and remembers nothing.
        ``expected_id`` refuses any other package before it installs.
        ``approved`` locks the package to that full commit of the branch: it
        installs that one, and only approve_git moves it to another."""
        self._validate_git_source(source)
        subdir = (subdir or '').strip('/')
        if subdir:
            relative_path(subdir)
        if branch is not None:
            self._validate_branch(branch)
            if ref is not None:
                raise PluginError('Choose a branch or a revision, not both')
        if approved is not None and (not branch or not self.COMMIT.fullmatch(approved)):
            raise PluginError('An approved version is a branch and a full commit ID')
        ref = ref or 'HEAD'
        if ref.startswith('-') or any(c.isspace() for c in ref):
            raise PluginError('Invalid Git revision')
        with tempfile.TemporaryDirectory(prefix='orc-app-plugin-') as tmp:
            try:
                clone = self._clone(source, tmp, branch)
            except GitFailure as failure:
                raise git_failure(failure.stderr, source, branch) from None
            commit = self._branch_target(clone, branch, approved) if branch else self._git(
                '-C', str(clone), 'rev-parse', '--verify', ref + '^{commit}').stdout.decode().strip()
            package = self._package_at(clone, commit, subdir, tmp)
            if expected_id is not None and (found := manifest(package)['id']) != expected_id:
                raise PluginError('The repository holds the plugin %s, not %s' % (found, expected_id))
            git_source = {'url': source, 'subdir': subdir, 'branch': branch, 'follow': bool(follow),
                          **({'approved': approved} if approved else {})} if branch else None
            commits = self._branch_commits(clone, commit, subdir) if branch else []
            result = self.install_over(package, source_revision=commit, git_source=git_source, **kwargs)
        if branch:
            self._note_git_check(result['installedId'], latest=commit, behind=0, commits=commits, updates=[])
            result = {**self.list(), **{key: result[key] for key in ('installedId', 'message') if key in result}}
        result['sourceRevision'] = commit
        return result

    COMMIT = re.compile(r'[0-9a-f]{40}|[0-9a-f]{64}')

    def _branch_target(self, clone, branch, approved=None):
        """The commit a Git package should be at: its branch's tip or, when
        locked, the approved commit, whatever else was pushed."""
        if not approved:
            return self._git('-C', str(clone), 'rev-parse', '--verify',
                             'refs/heads/%s^{commit}' % branch).stdout.decode().strip()
        if self._git('-C', str(clone), 'merge-base', '--is-ancestor', approved, 'refs/heads/' + branch, check=False).returncode:
            raise PluginError('the approved version %s is not on the branch %s' % (approved[:7], branch))
        return approved

    def approve_git(self, identifier, commit, run=subprocess.run, sleep=time.sleep):
        """Moves a locked package's lock to another commit, and the package
        with it unless it is pinned. Says whether the lock moved."""
        if not self.COMMIT.fullmatch(commit):
            raise PluginError('An approved version is a full commit ID')
        with self._lock(None) as before:
            source = (before['installed'].get(identifier) or {}).get('gitSource') or {}
            if source.get('approved') in (None, commit):
                return False
            after = json.loads(json.dumps(before))
            after['installed'][identifier]['gitSource']['approved'] = commit
            self._commit(before, after)
        self.check_git(identifier, run=run, sleep=sleep)
        return True

    # Results of the last check of each Git package's branch. They change on
    # every check, so they live beside the registry state, not in it: a check
    # must not move the revision a Settings page holds.
    GIT_CHECK_LOCK = threading.Lock()

    @property
    def git_checks_path(self):
        return self.home / '.orc/app-plugins-git.json'

    def _git_checks(self):
        try:
            value = json.loads(self.git_checks_path.read_text())
        except (OSError, ValueError):
            return {}
        return value if isinstance(value, dict) else {}

    def _note_git_check(self, identifier, **fields):
        path = self.git_checks_path
        if path.is_symlink() or not path.parent.resolve().is_relative_to(self.data_boundary):
            raise PluginError('Plugin state cannot escape its home: ' + str(path))
        with self.GIT_CHECK_LOCK:
            checks = self._git_checks()
            previous = checks.get(identifier) or {}
            # The branch's recent commits and the update log outlive each check.
            checks[identifier] = {'checkedAt': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
                                  'latest': None, 'behind': None, 'error': None,
                                  'commits': previous.get('commits', []), 'updates': previous.get('updates', []), **fields}
            path.parent.mkdir(parents=True, exist_ok=True)
            atomic_json(path, checks)

    # How many of the branch's newest commits a check keeps, and how many
    # updates the log keeps, per package.
    GIT_COMMITS_KEPT = 30
    GIT_UPDATES_KEPT = 20

    def _branch_commits(self, clone, tip, subdir):
        """The newest commits up to ``tip`` that touch the package's folder,
        newest first: full SHA, commit date and the message's first line."""
        listed = self._git('-C', str(clone), 'log', '-n', str(self.GIT_COMMITS_KEPT), '--format=%H%x1f%cI%x1f%s',
                           tip, '--', subdir or '.').stdout.decode(errors='replace')
        return [dict(zip(('sha', 'date', 'subject'), line.split('\x1f', 2)))
                for line in listed.splitlines() if line.count('\x1f') >= 2]

    @staticmethod
    def _compare_url(slug, older, newer):
        return ('https://github.com/%s/compare/%s...%s' % (slug, older[:12], newer[:12])
                if slug and older and newer and older != newer else None)

    @staticmethod
    def _github_slug(url):
        match = re.fullmatch(r'(?:https://github\.com/|ssh://git@github\.com/|git@github\.com:)'
                             r'([A-Za-z0-9-]+/[A-Za-z0-9_.-]+?)(?:\.git)?/?', url)
        return match[1] if match else None

    def _git_row(self, identifier, record):
        """What Settings shows of a Git package's source: its branch, the
        commit installed, and what the last check of the branch found."""
        source = record['gitSource']
        commit = record.get('sourceRevision')
        check = self._git_checks().get(identifier) or {}
        latest = check.get('latest')
        slug = self._github_slug(source['url'])
        behind = check.get('behind')
        commits = check.get('commits') or []
        where = {item.get('sha'): index for index, item in enumerate(commits)}

        def between(newer, older):
            # The kept commits from ``newer`` back to, not including, ``older``.
            start = where.get(newer)
            return [] if start is None else commits[start:where.get(older, len(commits))]

        updates = [{**update, 'commits': between(update.get('to'), update.get('from')),
                    'compareUrl': self._compare_url(slug, update.get('from'), update.get('to'))}
                   for update in check.get('updates') or []]
        return {**source, 'repo': slug, 'commit': commit,
                'checkedAt': check.get('checkedAt'), 'latest': latest, 'behind': behind,
                'error': check.get('error'),
                'compareUrl': self._compare_url(slug, commit, latest),
                # Commits on the branch not installed yet, the log of updates
                # installed (newest first) and, before the first update, the
                # commits that led to the installed one.
                'pending': between(latest, commit) if latest != commit else [],
                'updates': updates, 'recent': [] if updates else between(commit, None)[:5]}

    def _git_record(self, identifier):
        record = self._state()['installed'].get(identifier)
        if not record or not record.get('gitSource'):
            raise PluginError('This plugin was not installed from a Git branch')
        return record

    def set_git_follow(self, identifier, follow, expected_revision=None, run=subprocess.run, sleep=time.sleep):
        """Pins a Git package at the commit it has, or makes it follow its
        branch; following updates to the branch's tip at once."""
        self._git_record(identifier)
        with self._lock(expected_revision) as before:
            after = json.loads(json.dumps(before))
            after['installed'][identifier]['gitSource']['follow'] = bool(follow)
            self._commit(before, after)
        if follow:
            self.check_git(identifier, run=run, sleep=sleep)
        return self.list()

    def update_git(self, identifier, expected_revision=None, run=subprocess.run, sleep=time.sleep):
        """Installs the newest commit on a Git package's branch (the approved
        one when it is locked), whether it follows the branch or is pinned. A
        failure keeps the working copy."""
        record = self._git_record(identifier)
        if expected_revision is not None and self._state()['revision'] != expected_revision:
            raise Conflict('Plugins changed elsewhere; reload and try again')
        line = self._check_one(identifier, record, run, sleep, update=True)
        error = (self._git_checks().get(identifier) or {}).get('error')
        if error:
            raise PluginError(error)
        return {**self.list(), 'message': line}

    def check_git(self, identifier=None, run=subprocess.run, sleep=time.sleep):
        """Checks each Git package's branch (or only ``identifier``'s): a
        following package updates to a newer commit; a pinned one notes how
        many commits it is behind. For a locked package the approved commit
        stands in for the branch's newest. Returns one line per package checked. A
        failure keeps the working copy and is shown on its card."""
        installed = self._state()['installed']
        lines = []
        for name, record in sorted(installed.items()):
            if record.get('gitSource') and identifier in (None, name):
                lines.append(self._check_one(name, record, run, sleep, update=record['gitSource'].get('follow')))
        if identifier is not None and not lines:
            raise PluginError('This plugin was not installed from a Git branch')
        return lines

    def _check_one(self, identifier, record, run, sleep, *, update):
        source = record['gitSource']
        commit = record.get('sourceRevision')
        name = record['manifest'].get('name') or identifier
        try:
            with tempfile.TemporaryDirectory(prefix='orc-app-plugin-') as tmp:
                clone = self._clone(source['url'], tmp, source['branch'])
                latest = self._branch_target(clone, source['branch'], source.get('approved'))
                counted = self._git('-C', str(clone), 'rev-list', '--count', '%s..%s' % (commit, latest), check=False)
                behind = int(counted.stdout) if not counted.returncode else None
                commits = self._branch_commits(clone, latest, source['subdir'])
                if latest == commit or not update:
                    self._note_git_check(identifier, latest=latest, behind=0 if latest == commit else behind, commits=commits)
                    return '%s is at %s' % (name, commit[:7]) if latest == commit else (
                        '%s is pinned at %s; the branch is at %s' % (name, commit[:7], latest[:7]))
                package = self._package_at(clone, latest, source['subdir'], tmp)
                current = self._state()['installed'].get(identifier)
                if not current or current.get('sourceRevision') != commit:
                    raise PluginError('the plugin changed while Orc checked its branch')
                done = self._replace_running(current, lambda: self.install(
                    package, enable=current['enabled'], source_revision=latest, git_source=current['gitSource'],
                    replace_running=True, explicit=False), run, sleep)
                if done is None:
                    raise PluginError('turn it on again first: it is being turned off')
            installed = self._state()['installed'].get(identifier) or {}
            logged = {'at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()), 'from': commit, 'to': latest,
                      'fromVersion': current['manifest'].get('version'),
                      'toVersion': (installed.get('manifest') or {}).get('version')}
            earlier = (self._git_checks().get(identifier) or {}).get('updates') or []
            self._note_git_check(identifier, latest=latest, behind=0, commits=commits,
                                 updates=[logged, *earlier][:self.GIT_UPDATES_KEPT])
            return '%s updated to %s%s' % (name, latest[:7], done)
        except (PluginError, OSError, subprocess.SubprocessError, ValueError) as error:
            previous = self._git_checks().get(identifier) or {}
            self._note_git_check(identifier, latest=previous.get('latest'), behind=previous.get('behind'),
                                 error='%s did not update: %s' % (name, error) if update
                                 else 'Orc could not check the branch: %s' % error)
            return '%s did not update: %s' % (name, error)


class Runtime:
    # How long requests route from the last sync before the packages on disk
    # are read again. A registry change is seen by the next request.
    RESYNC_SECONDS = 1.0
    clock = staticmethod(time.monotonic)

    def __init__(self, registry, context, *, services=None):
        # Built-in services share dispatch and event hooks, but have no package
        # lifecycle. Give them priority over old or conflicting installations.
        self.services = services or {}
        self.registry = registry
        self.context = context
        self.active = {}
        self.stopping = {}
        self.errors = {}
        self.inflight = {}
        self.routes = {}
        self.synced = None
        self.lock = threading.RLock()

    def shutdown(self):
        """The server is closing: let each running backend end processes that would outlive it."""
        for identifier, (_revision, service) in list(self.active.items()):
            try:
                getattr(service, 'shutdown', lambda: None)()
            except Exception as error:
                print('%s did not shut down cleanly: %s' % (identifier, error), file=sys.stderr)

    def sync(self):
        with self.lock:
            # Read before the listing: a change during it must sync again.
            key = self.registry.catalog_key()
            state = self.registry.list()
            desired = {row['id']: row for row in state['plugins']
                       if row['enabled'] and not row['error'] and row['id'] not in self.services}
            for identifier, (revision, _) in list(self.errors.items()):
                if identifier not in desired or desired[identifier]['digest'] != revision:
                    del self.errors[identifier]
            for identifier, (revision, service) in list(self.active.items()):
                if (identifier in self.stopping and identifier in desired and desired[identifier]['digest'] == revision
                        and getattr(service, 'resume', lambda: False)()):
                    del self.stopping[identifier]
                if identifier in self.stopping or identifier not in desired or desired[identifier]['digest'] != revision:
                    if identifier not in self.stopping:
                        self.stopping[identifier] = next((row for row in state['plugins'] if row['id'] == identifier),
                            {'id': identifier, 'name': identifier, 'description': '', 'enabled': False, 'installed': False,
                             'contributes': {}, 'digest': revision, 'required': False, 'bundled': False, 'error': None})
                    # A backend with nothing to stop may leave deactivate() out.
                    stop = getattr(service, 'deactivate', None)
                    if not self.inflight.get(identifier) and (stop is None or stop()):
                        del self.active[identifier]
                        del self.stopping[identifier]
            for identifier, row in desired.items():
                entry = row.get('contributes', {}).get('backend')
                if not entry or identifier in self.active or identifier in self.errors:
                    continue
                try:
                    root = Path(row['root'])
                    with no_bytecode():
                        module = load_package_module('orc_app_' + row['digest'], root, entry)
                        service = module.activate({**self.context, 'root': root,
                            'initial_projects': row.get('initialProjects'),
                            'external_service_pending': lambda record={'id': identifier, 'digest': row['digest'], 'manifest': row}:
                                self._service_pending(record),
                            'recovery_message': self.registry.recovery_message({'id': identifier, 'digest': row['digest'], 'manifest': row})
                                if row['contributes'].get('externalService') else '',
                            'themes': lambda: [theme['id'] for _root, theme in self.registry.contributions('theme')],
                            'theme_manifests': lambda: [theme for _root, theme in self.registry.contributions('theme')],
                            'is_enabled': lambda key=identifier, revision=row['digest']: self._enabled_copy(key, revision)})
                    self.active[identifier] = (row['digest'], service)
                    self.errors.pop(identifier, None)
                except Exception as error:
                    self.errors[identifier] = (row['digest'], str(error))
            for identifier, row in self.stopping.items():
                if not any(item['id'] == identifier for item in state['plugins']):
                    state['plugins'].append({**row, 'installed': False, 'enabled': False})
            for row in state['plugins']:
                row['active'] = row['id'] in self.active
                if row['id'] in self.errors:
                    row.update(state='error', error=self.errors[row['id']][1])
                elif row['id'] in self.stopping:
                    service = self.active[row['id']][1]
                    row.update(state='stopping', message=getattr(service, 'message',
                        'Finishing existing work. New requests are blocked; retry Apply when it finishes.'))
            self.routes = dict(self.services)
            self.routes.update({row['id']: self.active[row['id']][1] for row in state['plugins']
                                if row['active'] and row['enabled'] and row['state'] == 'enabled'})
            self.synced = (key, self.clock(), {(identifier, row['digest']) for identifier, row in desired.items()})
            return state

    def _sync_is_fresh(self, synced):
        return (synced is not None and synced[0] == self.registry.catalog_key()
                and self.clock() - synced[1] < self.RESYNC_SECONDS)

    def _enabled_copy(self, identifier, revision):
        """Whether this copy of a package is the enabled one. Backends ask
        from their own loops, several times a second between them, so the last
        sync answers while it is fresh. Takes no lock: a backend may ask while
        a sync waits for that backend to stop."""
        synced = self.synced
        if self._sync_is_fresh(synced):
            return (identifier, revision) in synced[2]
        return any(row['id'] == identifier and row['digest'] == revision and row['enabled'] and not row['error']
                   for row in self.registry.list()['plugins'])

    def _service_pending(self, record):
        """Whether the external service of this running copy is still up.
        An update stops the old copy's service before it installs the new copy
        and starts it again from there (Registry._replace_running), so once
        another copy of the id is enabled, the service running now is that
        copy's and this one counts as stopped."""
        if any(row['id'] == record['id'] and row['enabled'] and not row['error'] and row['digest'] != record['digest']
               for row in self.registry.list()['plugins']):
            return False
        return self.registry.external_service_pending(record)

    def apply(self, expected_revision):
        with self.lock, self.registry._lock(expected_revision):
            self.errors.clear()
            return self.sync()

    def _routes(self):
        """{id: service} for the services taking requests. Every request to
        the server asks, so this syncs only when it has to: the registry or the
        GitHub sign-in changed, a service is still stopping, or the last sync
        is old."""
        with self.lock:
            if self.stopping or not self._sync_is_fresh(self.synced):
                self.sync()
            return self.routes

    def invoke(self, identifier, operation, *args):
        return self._invoke(identifier, lambda service: getattr(service, operation)(*args))

    def _invoke(self, identifier, call):
        with self.lock:
            service = self._routes().get(identifier)
            if service is None:
                return False
            self.inflight[identifier] = self.inflight.get(identifier, 0) + 1
        try:
            return call(service)
        finally:
            with self.lock:
                self.inflight[identifier] -= 1

    def broadcast(self, operation, *args):
        """Call `operation` on every service taking requests that has it, such
        as `watch_tick` on the server's watch loop. One package's failure is
        printed and never stops the others or the caller."""
        self.collect(operation, *args)

    def collect(self, operation, *args):
        """What `operation` returns from every service taking requests that
        has it, such as `usage` for Subscription usage. A failing package is
        printed and left out."""
        return [result for _identifier, result in self.collect_by_package(operation, *args)]

    def collect_by_package(self, operation, *args):
        """collect(), with the id of the package each answer came from, such as
        the databases a plugin offers the Postgres plugin."""
        results = []
        for identifier, service in list(self._routes().items()):
            if not callable(getattr(service, operation, None)):
                continue
            try:
                results.append((identifier, self._invoke(identifier, lambda service: getattr(service, operation)(*args))))
            except Exception as error:
                print('Plugin %s %s: %s' % (identifier, operation, error), file=sys.stderr)
        return results

    def dispatch(self, handler, method, path):
        for identifier in list(self._routes()):
            if self._invoke(identifier, lambda service: service.handle(handler, method, path)):
                return True
        return False
