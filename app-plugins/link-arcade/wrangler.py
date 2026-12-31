"""Optional bucket setup with an existing local Wrangler login. No sync keys here."""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile

from .library import ArcadeError
from .r2 import account_id, destination


# Same Wrangler release as Orc Connect. Invoke the bundled CLI directly, never
# npx, a project shim or a package manager that could install or run scripts.
VERSION = '4.176.0'
CLI_SHA256 = 'a07580aa0b9423c42c433f0fcfa84a1c5f7399bbc496f35afe6056f33f6075cc'
UNAVAILABLE = 'Cannot confirm Wrangler access. Use the Cloudflare dashboard for this bucket.'


def _executable():
    home = Path.home()
    prefixes = [Path('/opt/homebrew'), Path('/usr/local'), Path('/usr')]
    for installs in (home / '.local/share/mise/installs/node', home / '.nvm/versions/node'):
        prefixes.extend(sorted((p for p in installs.glob('*.*.*') if re.fullmatch(r'v?\d+\.\d+\.\d+', p.name)),
                               reverse=True))
    node = None
    for prefix in prefixes:
        candidate = (prefix / 'bin/node').resolve()
        if (candidate.is_relative_to(prefix) and candidate.is_file() and os.access(candidate, os.X_OK)
                and not candidate.stat().st_mode & 0o022):
            node = candidate
            break
    if not node:
        return None
    roots = [p / 'lib/node_modules/wrangler' for p in prefixes]
    roots.extend((home / '.npm/_npx').glob('*/node_modules/wrangler'))
    for root in roots:
        cli = root / 'wrangler-dist/cli.js'
        try:
            if root.resolve() != root or cli.resolve() != cli:
                continue
            package = json.loads((root / 'package.json').read_text())
            if package.get('name') != 'wrangler' or package.get('version') != VERSION:
                continue
            if hashlib.sha256(cli.read_bytes()).hexdigest() == CLI_SHA256:
                return [str(node), '--no-warnings', str(cli)]
        except (OSError, ValueError, AttributeError, RuntimeError):
            continue
    return None


def _run(command, account, *args):
    try:
        with tempfile.TemporaryDirectory(dir='/tmp') as directory:
            # Explicit config prevents Wrangler searching ancestor directories.
            config = Path(directory) / 'wrangler.json'
            config.write_text(json.dumps({'account_id': account, 'send_metrics': False}))
            env = {'HOME': str(Path.home()), 'PATH': '/usr/bin:/bin', 'CI': 'true', 'NO_COLOR': '1',
                   'CLOUDFLARE_ACCOUNT_ID': account, 'WRANGLER_SEND_METRICS': 'false',
                   'WRANGLER_WRITE_LOGS': 'false', 'WRANGLER_NO_SKILLS_UPDATE_PROMPTS': 'true'}
            result = subprocess.run([*command, *args, '--config', str(config)], cwd=directory, env=env,
                                    stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                    timeout=30, check=True)
            if len(result.stdout) <= 1024**2:
                return result.stdout.decode().strip()
    except (OSError, ValueError, subprocess.SubprocessError):
        pass
    return None


def _identity(account, *, write):
    if not account_id(account):
        return None
    try:
        command = _executable()
        if not command:
            return None
        identity = json.loads(_run(command, account, 'whoami', '--json') or '{}')
        scopes = identity.get('tokenPermissions')
        accounts = identity.get('accounts')
        if (identity.get('loggedIn') is not True or identity.get('authType') != 'OAuth Token'
                or not isinstance(accounts, list) or account not in [item['id'] for item in accounts]
                or not isinstance(scopes, list) or not all(isinstance(s, str) for s in scopes)):
            return None
        # Legacy Wrangler logins use the broader Workers scope. Check actual
        # R2 access on the pinned account before offering creation.
        allowed = {'workers:write', 'workers-r2.write'}
        if not write:
            allowed.add('workers-r2.read')
        if allowed.intersection(scopes):
            return command
    except (OSError, ValueError, TypeError, KeyError, AttributeError, RuntimeError):
        pass
    return None


def _buckets(account):
    command = _identity(account, write=True)
    if not command:
        return None, None
    output = _run(command, account, 'r2', 'bucket', 'list')
    if not output or 'Listing buckets...' not in output.splitlines():
        return None, None
    rows = output.split('Listing buckets...', 1)[1].strip()
    names = set()
    for row in rows.split('\n\n') if rows else []:
        match = re.fullmatch(r'name:[ \t]+([a-z0-9-]+)\ncreation_date:[ \t]+\S+', row)
        if not match:
            return None, None
        names.add(match[1])
    return command, names


def available(account):
    command, _ = _buckets(account)
    return command is not None


def create(account, bucket):
    destination(account, bucket)
    command, existing = _buckets(account)
    if not command:
        raise ArcadeError(403, UNAVAILABLE)
    if bucket in existing:
        raise ArcadeError(409, 'That bucket already exists. Check it in the Cloudflare dashboard.')
    output = _run(command, account, 'r2', 'bucket', 'create', bucket,
                  '--storage-class', 'Standard', '--no-update-config')
    if not output or f"✅ Created bucket '{bucket}' with default storage class of Standard." not in output.splitlines():
        # The request may have committed. Never replay it or adopt an existing
        # bucket on an ambiguous result. A later attempt checks the list again.
        raise ArcadeError(502, 'Check whether Cloudflare created the bucket before trying again.')


def private(account, bucket):
    """Only two confirmed negative checks prove private access."""
    destination(account, bucket)
    command = _identity(account, write=False)
    if not command:
        return None
    dev = _run(command, account, 'r2', 'bucket', 'dev-url', 'get', bucket) or ''
    if 'Public access is enabled at ' in dev:
        return False
    domains = _run(command, account, 'r2', 'bucket', 'domain', 'list', bucket) or ''
    if re.search(r'(?m)^enabled:[ \t]+Yes$', domains):
        return False
    if 'Public access via the r2.dev URL is disabled.' not in dev.splitlines():
        return None
    marker = f"Listing custom domains connected to bucket '{bucket}'..."
    if marker not in domains.splitlines():
        return None
    rows = domains.split(marker, 1)[1].strip()
    if rows == 'There are no custom domains connected to this bucket.':
        return True
    # This pinned version prints one labelled block per connected domain.
    labels = ['domain', 'enabled', 'ownership_status', 'ssl_status', 'min_tls_version', 'zone_id', 'zone_name']
    for row in rows.split('\n\n'):
        fields = [line.partition(':') for line in row.splitlines()]
        if ([key for key, _, _ in fields] != labels or any(not value.strip() for _, _, value in fields)
                or fields[1][2].strip() != 'No'):
            return None
    return True
