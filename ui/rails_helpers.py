"""Resolve the enabled application package's Rails provider."""

import json
import os
import re
import subprocess
import time

from app_plugins import Registry, package_file


def configuration(registry=None):
    registry = Registry() if registry is None else registry
    providers = registry.contributions('railsHelpers')
    if not providers:
        return {}
    root, config = providers[0]
    value = json.loads(package_file(root, config).read_text())
    if 'command' in value:
        value['command'] = str(package_file(root, value['command']))
    return value


def command():
    return configuration().get('command')


DEV_SERVER_KEYS = ('command', 'install', 'copy', 'port', 'readyTimeout', 'linkedAppEnv')
DEV_SERVER_TTL = 30.0
_dev_servers = {}


def dev_server(repo, config=None):
    """The Live dev server the enabled package declares for the project at
    `repo` (its `devServers`, keyed by the same repository names as
    `remotes`), or None. A project's own saved setting wins over it; this is
    only the default. Read at most every DEV_SERVER_TTL seconds per project:
    it asks git for the origin and reads the package."""
    if not isinstance(repo, str) or not repo:
        return None
    key = os.path.realpath(os.path.expanduser(repo))
    cached = _dev_servers.get(key)
    if config is None and cached and cached[0] > time.monotonic():
        return cached[1]
    try:
        config = configuration() if config is None else config
        declared = config.get('devServers') if isinstance(config, dict) else None
        found = None
        if isinstance(declared, dict) and declared:
            origin = subprocess.run(['git', '-C', key, 'remote', 'get-url', 'origin'], capture_output=True,
                                    text=True, timeout=10)
            name = repository(origin.stdout.strip(), config) if origin.returncode == 0 else None
            value = declared.get(name) if name else None
            if isinstance(value, dict) and isinstance(value.get('command'), str) and value['command'].strip():
                found = {field: value[field] for field in DEV_SERVER_KEYS if field in value}
    except Exception:  # a broken package must not stop a project's server
        found = None
    _dev_servers[key] = (time.monotonic() + DEV_SERVER_TTL, found)
    return found


def repository(url, config=None):
    config = configuration() if config is None else config
    for name, remotes in config.get('remotes', {}).items():
        if any(re.search(r'[:/]' + re.escape(remote) + r'(\.git)?/?$', url)
               for remote in remotes):
            return name
    return None
