"""Load Orc's pinned, zip-safe Python packages on first use, without pip."""
from functools import cache
from graphlib import TopologicalSorter
from hashlib import sha256
from importlib import import_module
import json
from pathlib import Path
import re
import sys
import threading


DIRECTORY = Path(__file__).resolve().parent / 'vendor/python'
_lock = threading.RLock()


def _verified(directory, root):
    if not root.isidentifier() or root in sys.stdlib_module_names:
        raise ValueError(f'Invalid bundled module: {root}')
    record = json.loads((directory / f'{root}.json').read_bytes())
    if (not isinstance(record, dict) or not isinstance(record.get('requires'), list)
            or not all(isinstance(dep, str) and dep.isidentifier() for dep in record['requires'])
            or str(record.get('module', '')).partition('.')[0] != root
            or not re.fullmatch(r'[\w.]+-[\w.]+-py(?:2\.py)?3-none-any\.whl', str(record.get('wheel')))
            or not re.fullmatch('[0-9a-f]{64}', str(record.get('wheelSha256')))):
        raise ValueError(f'Invalid Python package pin: {root}')
    for suffix, field in (('zip', 'sha256'), ('LICENSE', 'licenseSha256')):
        path = directory / f'{root}.{suffix}'
        if sha256(path.read_bytes()).hexdigest() != record.get(field):
            raise ValueError(f'Wrong checksum for {path.name}')
    if (directory / f'{root}.zip').stat().st_size != record.get('bytes'):
        raise ValueError(f'Wrong size for {root}.zip')
    return record


def verify_bundles(directory):
    """Check the exported files without executing third-party code."""
    roots = {path.stem for path in directory.glob('*.json')}
    expected = {f'{root}.{suffix}' for root in roots for suffix in ('json', 'LICENSE', 'zip')}
    if {path.name for path in directory.glob('*')} != expected:
        raise ValueError('Incomplete Python bundle inventory')
    graph = TopologicalSorter()
    for root in sorted(roots):
        record = _verified(directory, root)
        missing = set(record['requires']) - roots
        if missing:
            raise ValueError(f'Missing dependencies of {root}: {sorted(missing)}')
        graph.add(root, *record['requires'])
    graph.prepare()


@cache
def _activate(root):
    archive = DIRECTORY / f'{root}.zip'
    if root in sys.modules:
        raise ImportError(f'{root} was already loaded outside Orc')
    try:
        record = _verified(DIRECTORY, root)
    except (OSError, ValueError, KeyError) as error:
        raise ImportError(f'Cannot verify bundled {root}: {error}') from error
    for dependency in record['requires']:
        _activate(dependency)
    # Each verified archive exposes only its own top-level name. Keep it
    # available for imports deferred by the package itself.
    sys.path.insert(0, str(archive))


def load(name):
    """Import a package or submodule from the release, never a local fallback."""
    root = name.partition('.')[0]
    with _lock:
        _activate(root)
    module = import_module(name)
    if DIRECTORY / f'{root}.zip' not in Path(module.__file__ or '').parents:
        raise ImportError(f'Expected bundled {name}')
    return module
