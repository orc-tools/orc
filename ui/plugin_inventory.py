"""Local plugin choices. Only the opaque keys and states leave this machine."""
import hashlib
import json
from pathlib import PureWindowsPath

from app_plugins import PluginError, digest, manifest, matches_legacy_package, parse_git_link


def edits(registry):
    """Last explicit choice per id, including removals, at its registry revision."""
    return {name: list(edit) for name, edit in registry._state_readonly().get('pluginEdits', {}).items()}


def supplied(registry, name, edit, seen):
    return registry._state_readonly().get('pluginInstallEdits', {}).get(name) == [edit[0], seen]


def _origin(registry, name, entry, record):
    # The installed source takes precedence if a new catalog claims its id.
    if record:
        git = record.get('gitSource')
        if git:
            if git['url'].lower().startswith(('/', 'file:')) or PureWindowsPath(git['url']).is_absolute():
                return ('git', 'local', *record.get('gitIdentity', [record.get('sourceRevision'), record['digest']]),
                        git.get('subdir', ''), git['branch'])
            slug = registry._github_slug(git['url'])
            repo = ('github', slug.lower()) if slug else ('url', git['url'])
            link = parse_git_link(git['url'])
            if link and not link['rest'] and link['host'] in ('gitlab.com', 'bitbucket.org'):
                repo = (link['host'], link['path'])
            return ('git', *repo, git.get('subdir', ''), git['branch'])
        if record.get('linked'):
            return ('linked', record['digest'])
        if record.get('catalogOrigin'):
            return (record['catalogOrigin'],)
        # Older bundled installs have no provenance field or pinned copy.
        if not entry or record.get('sourceRevision') or registry._root(record, pinned=True).exists():
            return ('local', record.get('sourceRevision'), record['digest'])
        if not matches_legacy_package(entry[0], record):
            return ('unverified', record['digest'])
    return (entry[0].parent.name,)


def _entries(registry, user_id, state, catalog):
    installed = state['installed']
    removed = state.get('removedGit', {})
    for name in installed.keys() | catalog.keys() | removed.keys():
        record = installed.get(name) or removed.get(name)
        entry = catalog.get(name)
        origin = _origin(registry, name, entry, record)
        key = identity(user_id, name, origin)
        yield key, name, origin, entry, record
        if name not in installed and entry and origin != (entry[0].parent.name,):
            bundled = (entry[0].parent.name,)
            yield identity(user_id, name, bundled), name, bundled, entry, None


def identity(user_id, name, origin):
    def part(*values):
        text = json.dumps(['orc-plugin-v1', user_id, name, *values], separators=(',', ':'))
        return hashlib.sha256(text.encode()).hexdigest()[:32]
    # Compare names within this account without treating another source as trusted.
    return part() + part(*origin)


def health(registry, user_id):
    state = registry._state_readonly()
    catalog = registry.catalog()
    issues = {}
    for name, record in state.get('retired', {}).items():
        if name not in state['installed'] and registry.external_service_pending(record):
            origin = _origin(registry, name, catalog.get(name), record)
            issues[identity(user_id, name, origin)] = 'blocked'
    for key, name, origin, entry, record in _entries(registry, user_id, state, catalog):
        if name not in state['installed']:
            continue
        try:
            root = registry._root(record, catalog=catalog)
            if (registry._blocked_by_policy(name, catalog)
                    or not record['enabled'] and registry.external_service_pending(record)):
                issues[key] = 'blocked'
            elif not root.is_dir():
                issues[key] = 'missing'
            elif origin[0] in ('git', 'linked', 'local') and (
                    root.is_symlink() or digest(root) != record['digest']
                    or record.get('gitSource', {}).get('approved', record.get('sourceRevision')) != record.get('sourceRevision')):
                issues[key] = 'approval'
            elif origin[0] == 'unverified':
                issues[key] = 'approval'
            elif entry and origin != (entry[0].parent.name,):
                issues[key] = 'blocked'
            else:
                data = registry._manifest(root)
                if data['id'] != name:
                    issues[key] = 'blocked'
                elif not registry.platform_supported(data):
                    issues[key] = 'unsupported'
                elif record['enabled'] and not registry._enabled_package(name, state['installed'], catalog):
                    issues[key] = 'blocked'
        except (OSError, PluginError, ValueError):
            issues[key] = 'blocked'
    return issues


def origin_fingerprint(registry, name, record, origin=None):
    origin = origin or _origin(registry, name, None, record)
    return hashlib.sha256(json.dumps(origin).encode()).hexdigest()


def source_history(registry, user_id):
    state = registry._state_readonly()
    return {key: origin_fingerprint(registry, name, record, origin)
            for key, name, origin, entry, record in _entries(registry, user_id, state, registry.catalog())
            if record and name in state['installed']}


def previously_removed(registry, name, fingerprint, seen):
    revision = registry._state_readonly().get('pluginRemovalEdits', {}).get(name, {}).get(fingerprint, 0)
    return revision > (seen[0] if seen else 0)


def verified_sources(registry, user_id, actual):
    """Bind older installations to the exact catalog content last observed."""
    known = {}
    for name, record in registry._state_readonly()["installed"].items():
        if record.get("catalogOrigin") or record.get("sourceRevision") or record.get("linked"):
            continue
        for folder in ("app-plugins", "private"):
            key = identity(user_id, name, (folder,))
            if key in actual:
                known[key] = record["digest"]
    return known


def removed_identity(registry, user_id, name, known=None):
    record = registry._state_readonly().get('removedGit', {}).get(name)
    if record:
        origin = _origin(registry, name, None, record)
        if origin[0] == 'local' and not record.get('sourceRevision') and not registry._root(record, pinned=True).exists():
            for source in (('app-plugins',), ('private',)):
                previous = identity(user_id, name, source)
                if known and known.get(previous) == record["digest"]:
                    return previous
            return identity(user_id, name, ("unverified", record["digest"]))
        return identity(user_id, name, origin)
    return None


def snapshot(registry, user_id):
    state = registry._state_readonly()
    actual, names = {}, {}
    for key, name, origin, entry, record in _entries(registry, user_id, state, registry.catalog()):
        names[key] = name
        # A pre-provenance record with neither code nor catalog has no known
        # source. Health still reports it missing. Never seed a digest guess.
        if (not entry and origin[0] == 'local' and not record.get('sourceRevision')
                and not registry._root(record, pinned=True).is_dir()):
            continue
        if name in state['installed']:
            actual[key] = 'on' if record['enabled'] else 'off'
    return actual, names


def apply(registry, user_id, key, state, *, expected_edits=None):
    """Resolve only local identities. A concurrent registry edit invalidates the write."""
    if state not in ('on', 'off', 'removed'):
        return 'unsupported'
    try:
        before = registry._state_readonly()
        if expected_edits is not None and before.get('pluginEdits', {}) != expected_edits:
            return 'blocked'
        catalog = registry.catalog()
        for candidate, name, origin, entry, record in _entries(registry, user_id, before, catalog):
            if key == candidate:
                break
        else:
            return 'missing'
        installed = name in before['installed']
        if not installed and state == 'removed':
            return None
        if entry and not installed and not registry.platform_supported(entry[1]):
            return 'unsupported'
        if registry._blocked_by_policy(name, catalog) or registry._always_on(name, catalog):
            return 'blocked'
        options = {'expected_revision': before['revision'], 'explicit': False}
        if installed and state == 'removed':
            if record.get('linked'):
                root = registry._root(record, pinned=True)
                if root.is_symlink() or not root.is_dir() or digest(root) != record['digest']:
                    return 'approval'
            registry.uninstall(name, expected_revision=before['revision'], explicit=False)
            return None
        if installed and state == 'off':
            registry.set_enabled(name, False, before['revision'], explicit=False)
            return None
        if entry:
            root, data = entry
            if (origin not in (('app-plugins',), ('private',))
                    or root.resolve().parent != registry.root / origin[0]
                    or root.parent.name != origin[0] or root.is_symlink()):
                return 'blocked'
            if data.get('required'):
                return 'blocked'
            if manifest(root) != data:
                return 'blocked'
            options['bundled'] = True
        elif origin[0] == 'git' or (origin[0] in ('local', 'linked') and installed) or record.get('sourceRevision'):
            # Only restore the locally installed revision, never clone from a
            # remote choice or resolve a branch that may have moved.
            source = record.get('gitSource') or {}
            if 'approved' in source and not installed:
                return 'approval'
            revision = record.get('sourceRevision')
            if ((source or revision) and not registry.COMMIT.fullmatch(revision or '')
                    or source.get('approved', revision) != revision):
                return 'approval'
            root = registry._root(record, pinned=True)
            if not root.is_dir():
                return 'missing'
            data = manifest(root)
            if root.is_symlink() or digest(root) != record['digest']:
                return 'approval'
            options.update(git_source=source or None, source_revision=revision, expected_digest=record['digest'])
        else:
            return 'missing'
        if data['id'] != name:
            return 'blocked'
        enable = state == 'on'
        if installed and record['enabled'] == enable:
            return None
        if (enable or not installed) and not registry.platform_supported(data):
            return 'unsupported'
        if enable and data.get('pairedSwitch') is False:
            return 'approval'
        if not installed:
            defaults = {'manifest': data}
            registry._initial_projects(defaults)
            if defaults.get('initialProjects'):
                return 'approval'
        if installed:
            registry.set_enabled(name, enable, before['revision'], explicit=False, expected_manifest=data,
                                 expected_digest=options.get('expected_digest'))
        else:
            registry.install(root, enable=enable, expected_manifest=data, **options)
        return None
    except (PluginError, OSError, KeyError, TypeError, ValueError):
        return 'blocked'
