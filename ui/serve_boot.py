"""Start ui/serve.py from its cached bytecode. Usage: serve_boot.py <serve.py> [port]

Python never caches the bytecode of a script it is handed, so `python
serve.py` compiled all of serve.py on every start, and that compile left
about 110 MB the server held for its whole life. Here a short-lived child
writes the cache (its memory goes when it exits) and this process runs the
cached code as __main__, exactly as `python serve.py` would. The command line
still carries `<serve.py> <port>`, which is how orc-ui recognises its server.
"""
import builtins
import importlib.machinery
import importlib.util
import os
import subprocess
import sys
import types


def cache_matches(path):
    """Whether the cache holds this source, by the same header check import
    makes: this Python's magic number and the source's mtime and size."""
    try:
        with open(importlib.util.cache_from_source(path), "rb") as cache:
            header = cache.read(16)
        source = os.stat(path)
    except OSError:
        return False
    return (len(header) == 16 and header[:4] == importlib.util.MAGIC_NUMBER
            and header[4:8] == b"\0\0\0\0"
            and int.from_bytes(header[8:12], "little") == int(source.st_mtime) & 0xFFFFFFFF
            and int.from_bytes(header[12:16], "little") == source.st_size & 0xFFFFFFFF)


def cached_code(path):
    """serve.py's code object, compiled in a child process when the cache is
    missing or stale; compiled here only when the cache cannot be written."""
    loader = importlib.machinery.SourceFileLoader("__main__", path)
    if not cache_matches(path) and not sys.dont_write_bytecode:
        subprocess.run([sys.executable, "-m", "py_compile", path],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False)
    # get_code validates the cache against the source and falls back to
    # compiling it here, so a stale or unwritable cache only costs memory.
    return loader.get_code("__main__")


def main(argv):
    if len(argv) < 2:
        sys.exit(__doc__.splitlines()[0])
    path = os.path.abspath(argv[1])
    code = cached_code(path)
    # As for `python serve.py`: argv[0] is the script, sys.path[0] its folder.
    sys.argv = argv[1:]
    sys.path[0] = os.path.dirname(path)
    module = types.ModuleType("__main__")
    module.__file__ = path
    module.__builtins__ = builtins
    sys.modules["__main__"] = module
    exec(code, module.__dict__)


if __name__ == "__main__":
    main(sys.argv)
