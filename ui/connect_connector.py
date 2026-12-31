"""Orc's private cloudflared, prepared only for a host that opted in."""
import hashlib
import http.client
import os
import platform
import shutil
import socket
import stat
import subprocess
import sys
import tarfile
import tempfile
import threading
import time
import urllib.request
from pathlib import Path
from urllib.parse import urlsplit

from connect_account import Error


VERSION = "2026.12.2"
RELEASE = f"https://github.com/cloudflare/cloudflared/releases/download/{VERSION}/cloudflared-"
# Cloudflare publishes executable hashes in the release notes, including for
# macOS. GitHub's asset digests cover the compressed Mac downloads separately.
BINARIES = {
    "darwin-arm64": "fc141a98e7ea45a691b9c5b72fde614b1e5f17bf4ae3e499084a8da6d6595082",
    "darwin-amd64": "9baf2bba0c2d8e7cf4e78e7a452cd69a045d4c02d4b46e2267d2bb8e5230bbe7",
    "linux-arm64": "4dcab96c353485a9b7f3919c2762f2875560553469460c821a696b6f16e2d947",
    "linux-amd64": "758796d8fdea3c095a6899865e50a7a80b99d12d63a6e0e881ac14dcb1da51c2",
}
ARCHIVES = {
    "darwin-arm64": "9a01239dc2fbdb1af4b7ea7230db612069ae2e6a2ca4466ee70e18b04b7156e3",
    "darwin-amd64": "f64432dc7b116f78f70853900cc2bb2fd8bc2d9b38acd704b23dcdce2cacfa97",
}
LIMIT = 64 * 1024 * 1024
INVALID_DOWNLOAD = "Orc could not verify the connector download. Try again."


def target():
    machine = platform.machine().lower()
    arch = {"x86_64": "amd64", "aarch64": "arm64"}.get(machine, machine)
    name = f"{sys.platform}-{arch}"
    if name not in BINARIES:
        raise Error("Remote access is unavailable on this computer.")
    return name


class ReleaseRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        url = urlsplit(newurl)
        if url.scheme != "https" or url.netloc != "release-assets.githubusercontent.com":
            raise Error(INVALID_DOWNLOAD)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def matches(path, expected):
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_size > LIMIT:
        return False
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(256 * 1024), b""):
            digest.update(block)
    return digest.hexdigest() == expected


def blocks(asset):
    deadline = time.monotonic() + 90
    remaining = LIMIT
    try:
        with urllib.request.build_opener(ReleaseRedirect).open(RELEASE + asset, timeout=15) as response:
            while block := response.read1(256 * 1024):
                remaining -= len(block)
                if remaining < 0 or time.monotonic() > deadline:
                    raise Error("The connector download exceeded its limit. Try again.")
                yield block
    except (OSError, http.client.HTTPException) as exc:
        raise Error("Orc could not download the connector. Check your connection and try again.") from exc


def download(name, directory):
    archive = ARCHIVES.get(name)
    asset = name + (".tgz" if archive else "")
    path = directory / asset
    with path.open("xb") as dest:
        dest.writelines(blocks(asset))
    if archive:
        if not matches(path, archive):
            raise Error(INVALID_DOWNLOAD)
        with tarfile.open(path, "r:gz") as bundle:
            member = bundle.next()
            if not member or member.name != "cloudflared" or not member.isfile() or member.size > LIMIT:
                raise Error(INVALID_DOWNLOAD)
            path = directory / "cloudflared"
            with bundle.extractfile(member) as source, path.open("xb") as dest:
                shutil.copyfileobj(source, dest)
    if not matches(path, BINARIES[name]):
        raise Error(INVALID_DOWNLOAD)
    return path


class Connector:
    def __init__(self, root):
        self.path = root / "connect" / "bin" / "cloudflared"
        self.lock = threading.Lock()

    def ready(self, name):
        if not os.access(self.path, os.X_OK):
            return False
        info = self.path.lstat()
        return (info.st_uid == os.getuid() and stat.S_IMODE(info.st_mode) == 0o700
                and matches(self.path, BINARIES[name]))

    def prepare(self):
        name = target()
        folder = self.path.parent
        with self.lock:
            try:
                if folder.parent.is_symlink() or folder.is_symlink():
                    raise Error("Orc needs a private folder for the connector. Check the Connect folder.")
                folder.mkdir(parents=True, exist_ok=True, mode=0o700)
                info = folder.stat()
                if info.st_uid != os.getuid() or info.st_mode & 0o022:
                    raise Error("Only you should be able to write to the Connect bin folder. Check its permissions.")
                if self.ready(name):
                    return
                with tempfile.TemporaryDirectory(dir=folder) as scratch:
                    binary = download(name, Path(scratch))
                    binary.chmod(0o700)
                    binary.replace(self.path)
            except (OSError, tarfile.TarError, EOFError) as exc:
                raise Error("Orc could not save the connector. Check disk space and permissions, then retry.") from exc

    @staticmethod
    def metrics_port():
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            return probe.getsockname()[1]

    @staticmethod
    def connected(port):
        # A direct loopback request. No proxies, credentials or redirects.
        client = http.client.HTTPConnection("127.0.0.1", port, timeout=2)
        try:
            client.request("GET", "/ready")
            return client.getresponse().status == 200
        except (OSError, http.client.HTTPException):
            return False
        finally:
            client.close()

    def launch(self, token, *, metrics=None):
        # Registration can take time. Recheck locally before handing over
        # the token, without a download while the shutdown lock is held.
        try:
            if not self.ready(target()):
                raise Error("The connector changed during setup. Retry the connection.")
            args = [self.path, "tunnel", "--no-autoupdate"]
            if metrics is not None:
                args.extend(["--metrics", f"127.0.0.1:{metrics}"])
            return subprocess.Popen([*args, "run"],
                env={"PATH": os.defpath, "TUNNEL_TOKEN": token}, stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except OSError as exc:
            raise Error("Orc could not start the connector. Retry the connection.") from exc
