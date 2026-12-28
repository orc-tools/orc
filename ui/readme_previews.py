"""Local Changes pictures. Only the server chooses repositories, trees and paths."""

import hashlib
import json
import os
import re
import signal
import subprocess
import threading
from collections import OrderedDict
from pathlib import Path

import readme_sources

Unavailable = readme_sources.Unavailable
_RENDERER = Path(__file__).with_name("readme_render.cjs")
_PICTURE = re.compile(r"([0-9a-f]{64})/(375|1280)/(before|after)\.png")
_MAX_BYTES = 48 * 1024 * 1024
_lock = threading.Lock()
_documents = OrderedDict()
_pictures = OrderedDict()
_slots = threading.BoundedSemaphore(2)


def _sources(run_dir, meta):
    result = []
    sources = {}
    for doc in readme_sources.documents(run_dir, meta):
        identity = {k: v for k, v in doc.items() if k != "snapshot"}
        key = hashlib.sha256(json.dumps(identity, sort_keys=True).encode()).hexdigest()
        sources[key] = doc
        result.append(dict(id=key, name=doc["name"], before=bool(doc["before"]),
                           after=bool(doc["after"]), isNew=doc["isNew"]))
        if doc.get("unavailable"):
            result[-1]["unavailable"] = True
    return result, sources


def listing(run_dir, meta):
    result, sources = _sources(run_dir, meta)
    # Evict entire runs, never part of the listing we are about to return.
    with _lock:
        # Keep the previous comparison during a refresh in another window.
        previous = _documents.pop(run_dir, ())
        retired = [previous]
        if sources or previous:
            prior = previous[1:] if previous and previous[0].keys() == sources.keys() else previous[:1]
            _documents[run_dir] = (sources, *prior)
        if len(_documents) > 32:
            retired.append(_documents.popitem(last=False))
    del retired  # Temporary object cleanup can block on disk.
    return result


def _render(source):
    modules = Path(os.getenv("ORC_HOME", "~/.orc")).expanduser() / "playwright/node_modules"
    env = dict(os.environ, NODE_PATH=os.pathsep.join(filter(None, [str(modules), os.getenv("NODE_PATH")])))
    with subprocess.Popen(["node", str(_RENDERER)], cwd=_RENDERER.parent, env=env,
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                          start_new_session=True) as process:
        try:
            png, _ = process.communicate(json.dumps(source).encode(), timeout=25)
        except subprocess.TimeoutExpired:
            if os.name == "posix":
                try:
                    os.killpg(process.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
            else:
                process.kill()
            return None
    if not process.returncode and png.startswith(b"\x89PNG\r\n\x1a\n") and len(png) <= _MAX_BYTES:
        return png


def picture(run_dir, relative, *, metadata=None):
    match = _PICTURE.fullmatch(relative)
    if not match:
        return None
    key, width, side = match.groups()
    cache_key = run_dir, relative
    with _lock:
        if cache_key in _pictures:
            _pictures.move_to_end(cache_key)
            return _pictures[cache_key]
        doc = next((batch[key] for batch in _documents.get(run_dir, ()) if key in batch), None)
        if doc:
            _documents.move_to_end(run_dir)
    if not doc and metadata:
        # A settled tab can outlive the LRU. Rebuild from trusted run data,
        # and serve only an exact match, never a newer tree under an old URL.
        try:
            _, sources = _sources(run_dir, metadata())
        except Unavailable:
            return None
        doc = sources.get(key)
    if not doc or not doc[side]:
        return None
    if not _slots.acquire(timeout=25):
        return None
    try:
        with _lock:
            if cache_key in _pictures:
                return _pictures[cache_key]
        source = dict(repo=doc["repo"], width=int(width), **doc[side])
        if snapshot := doc.get("snapshot"):
            source["objects"] = snapshot.objects
        png = _render(source)
        if png:
            with _lock:
                _pictures[cache_key] = png
                while len(_pictures) > 64 or sum(map(len, _pictures.values())) > _MAX_BYTES:
                    _pictures.popitem(last=False)
        return png
    except OSError:
        return None
    finally:
        _slots.release()
