from contextlib import ExitStack, contextmanager
import json
import os
from pathlib import Path
import stat
import tempfile
import threading
import time
import zipfile


COPY_BUFFER_SIZE = 256 * 1024
MAX_ARCHIVE_BYTES = 2 * 1024 ** 3
MAX_TOTAL_BYTES = 4 * 1024 ** 3
MAX_ARCHIVES = 8


class ExportError(ValueError):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


class _LimitedFile:
    def __init__(self, spool, limit):
        self.spool = spool
        self.limit = limit

    def write(self, data):
        if self.spool.tell() + len(data) > self.limit:
            raise ExportError(413, 'archive storage limit exceeded')
        return self.spool.write(data)

    def __getattr__(self, name):
        return getattr(self.spool, name)


def _open_at(directory, name, *, folder=False):
    flags = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK
    if folder:
        flags |= os.O_DIRECTORY
    return os.open(name, flags, dir_fd=directory)


def _project(directory):
    try:
        descriptor = _open_at(directory, 'meta.json')
    except OSError:
        return None
    with os.fdopen(descriptor, 'rb') as source:
        if not stat.S_ISREG(os.fstat(source.fileno()).st_mode):
            return None
        try:
            meta = json.load(source)
        except (OSError, ValueError):
            return None
    return meta.get('mainRepoPath') if isinstance(meta, dict) else None


def _zip_run(archive, directory, name):
    for root, directories, files, descriptor in os.fwalk('.', dir_fd=directory):
        directories.sort()
        for filename in sorted(files):
            try:
                source_fd = _open_at(descriptor, filename)
            except OSError:
                continue
            with os.fdopen(source_fd, 'rb') as source:
                info = os.fstat(source.fileno())
                if not stat.S_ISREG(info.st_mode):
                    continue
                member = '/'.join((name, *Path(root).parts, filename))
                stamp = time.localtime(info.st_mtime)[:6]
                stamp = max((1980, 1, 1, 0, 0, 0), min(stamp, (2107, 12, 31, 23, 59, 58)))
                entry = zipfile.ZipInfo(member, stamp)
                entry.compress_type = zipfile.ZIP_DEFLATED
                entry.external_attr = info.st_mode << 16
                with archive.open(entry, 'w', force_zip64=True) as target:
                    remaining = info.st_size
                    while remaining:
                        try:
                            data = source.read(min(COPY_BUFFER_SIZE, remaining))
                        except OSError:
                            break
                        if not data:
                            break
                        target.write(data)
                        remaining -= len(data)


def _build(runtime, projects, spool, limit):
    keys = None
    if projects is not None:
        if (not isinstance(projects, list) or len(projects) > 1000
                or any(not isinstance(key, str) or len(key) > 262144 for key in projects)):
            raise ExportError(400, 'invalid projects')
        keys = {runtime['canonical_path'](key.strip()) for key in projects if key.strip()}
        if not keys:
            raise ExportError(400, 'missing projects')
    root = Path(runtime['RUNS']).resolve()
    matched = 0
    try:
        root_fd = os.open(root, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    except (FileNotFoundError, NotADirectoryError):
        root_fd = None
    try:
        with zipfile.ZipFile(_LimitedFile(spool, limit), 'w', zipfile.ZIP_DEFLATED) as archive:
            for name in sorted(os.listdir(root_fd)) if root_fd is not None else []:
                if name.startswith('.'):
                    continue
                try:
                    directory = _open_at(root_fd, name, folder=True)
                except OSError:
                    continue
                try:
                    if keys is not None:
                        project = _project(directory)
                        if (not isinstance(project, str) or not project
                                or runtime['canonical_path'](project) not in keys):
                            continue
                    matched += 1
                    _zip_run(archive, directory, name)
                finally:
                    os.close(directory)
    finally:
        if root_fd is not None:
            os.close(root_fd)
    if not matched:
        raise ExportError(404, 'no runs to back up' if projects is None
                          else 'no runs for selected projects')


_build_lock = threading.Lock()
_active_count = 0
_active_bytes = 0


@contextmanager
def open_archive(runtime, projects=None):
    """Keep the temporary zip and its share of the disk budget for one response."""
    global _active_count, _active_bytes
    with ExitStack() as storage:
        with _build_lock:
            if _active_count >= MAX_ARCHIVES:
                raise ExportError(429, 'too many archives; wait for a download to finish')
            try:
                spool = storage.enter_context(tempfile.TemporaryFile(prefix='orc-archive-'))
                limit = min(MAX_ARCHIVE_BYTES, MAX_TOTAL_BYTES - _active_bytes)
                _build(runtime, projects, spool, limit)
                size = spool.seek(0, os.SEEK_END)
                spool.seek(0)
            except ExportError:
                raise
            except (OSError, ValueError, zipfile.BadZipFile):
                raise ExportError(500, 'could not create run archive') from None
            _active_count += 1
            _active_bytes += size
        try:
            prefix = 'orc-runs-backup' if projects is None else 'orc-export'
            yield spool, prefix + time.strftime('-%Y%m%d-%H%M.zip'), size
        finally:
            try:
                storage.close()
            finally:
                with _build_lock:
                    _active_count -= 1
                    _active_bytes -= size
