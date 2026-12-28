"""Bounded reads of local evidence. Never follow links, including directory links."""
from contextlib import contextmanager, ExitStack
import json
import os
from pathlib import Path
import stat


@contextmanager
def regular(root, relative):
    path = Path(relative)
    if path.is_absolute() or not path.parts or ".." in path.parts:
        raise ValueError("expected a relative file path")
    with ExitStack() as stack:
        parent = None
        for part in (root, *path.parts[:-1]):
            parent = os.open(part, os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=parent)
            stack.callback(os.close, parent)
        fd = os.open(path.name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=parent)
        handle = stack.enter_context(os.fdopen(fd, "rb"))
        info = os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
            raise ValueError("expected a regular file with no links")
        yield parent, path.name, handle


def read_bytes(root, relative, limit):
    try:
        with regular(root, relative) as (_, _, source):
            if os.fstat(source.fileno()).st_size <= limit:
                data = source.read(limit + 1)
                if len(data) <= limit:
                    return data
    except (ValueError, OSError):
        pass
    return None


def read_json(root, relative, limit=8 * 1024 * 1024):
    data = read_bytes(root, relative, limit)
    try:
        return json.loads(data) if data else None
    except (ValueError, RecursionError):
        return None
