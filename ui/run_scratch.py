"""Registered intermediate copies. Never discover candidates in shared temp."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import stat
from contextlib import contextmanager, ExitStack

import headless_session


def private(path, create=False):
    if create:
        path.mkdir(mode=0o700, exist_ok=True)
    info = path.lstat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077:
        raise ValueError("expected a private Orc scratch directory")
    return path


def folder(runs, name, create=False):
    if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9._-]*", name):
        raise ValueError("invalid run id")
    base = private(runs.parent / "scratch", create)
    return private(base / name, create)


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


def stamp(info):
    return [info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns, info.st_nlink]


def fingerprint(entry):
    parent, name, handle = entry
    before = stamp(os.fstat(handle.fileno()))
    digest = hashlib.sha256()
    for chunk in iter(lambda: handle.read(1024 * 1024), b""):
        digest.update(chunk)
    if before != stamp(os.stat(name, dir_fd=parent, follow_symlinks=False)):
        raise ValueError("file changed while reading")
    return before, digest.hexdigest()


def compare(run, scratch, copy, retained, expected=None):
    if Path(retained).parts[:1] not in (("shots",), ("media",)):
        raise ValueError("keep the original under shots/ or media/")
    with regular(scratch / "files", copy) as source, regular(run, retained) as original:
        identity, digest = fingerprint(source)
        record = dict(run=run.name, copy=copy, retained=retained, identity=identity, sha256=digest)
        if expected is not None and record != expected:
            return
        if fingerprint(original)[1] != digest:
            raise ValueError("contents differ")
        parent, name, _ = source
        if expected is not None and identity == stamp(os.stat(name, dir_fd=parent, follow_symlinks=False)):
            os.unlink(name, dir_fd=parent)
        return record


def metadata(run):
    with regular(run, "meta.json") as (_, _, handle):
        meta = json.load(handle)
    if not isinstance(meta, dict) or meta.get("runId") != run.name:
        raise ValueError("run identity mismatch")
    return meta


def receipt_name(record):
    return hashlib.sha256(json.dumps(record).encode()).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run-id", required=True)
    parser.add_argument("--register", nargs=2, metavar=("SCRATCH_RELATIVE", "RUN_RELATIVE"))
    args = parser.parse_args()
    runs = Path(os.getenv("ORC_RUNS_DIR", Path(os.getenv("ORC_HOME", Path.home() / ".orc")) / "runs"))
    try:
        run = runs / args.run_id
        if run.parent != runs or metadata(run).get("status") == "merged":
            raise ValueError("expected an open run")
        scratch = folder(runs, args.run_id, True)
        files = private(scratch / "files", True)
        if args.register:
            record = compare(run, scratch, *args.register)
            receipts = private(scratch / "receipts", True)
            key = receipt_name(record)
            with (receipts / key).open("x") as handle:
                json.dump(record, handle)
        print(files)
    except (OSError, ValueError) as error:
        parser.error(str(error))


def sweep(runs):
    runs = Path(runs)
    try:
        candidates = list(private(runs.parent / "scratch").iterdir())
    except (OSError, ValueError):
        return
    for candidate in candidates:
        try:
            scratch = folder(runs, candidate.name)
            receipts = private(scratch / "receipts")
            run = runs / candidate.name
            meta = metadata(run)
            if meta.get("status") != "merged" or not headless_session.is_headless(meta):
                continue
            if not stat.S_ISDIR((run / headless_session.STATE_DIR).lstat().st_mode):
                continue
            for receipt in receipts.iterdir():
                if not re.fullmatch("[0-9a-f]{64}", receipt.name):
                    continue
                try:
                    with regular(receipts, receipt.name) as (_, _, handle):
                        record = json.loads(handle.read(32768))
                    if receipt_name(record) != receipt.name:
                        continue
                    with headless_session.after_exit(run) as stopped:
                        current = metadata(run)
                        if not stopped or current != meta or current.get("phase") != "done":
                            break
                        compare(run, scratch, record["copy"], record["retained"], record)
                        receipt.unlink()
                except (OSError, ValueError, TypeError, KeyError):
                    continue
            # Only empty directories can go. An unregistered file keeps its folder.
            receipts.rmdir()
            (scratch / "files").rmdir()
            scratch.rmdir()
        except (OSError, ValueError):
            continue
