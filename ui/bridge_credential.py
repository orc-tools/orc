"""The credential an MCP plugin process presents to the operation bridge.
Core checks it on ``/api/mcp/operations``; the MCP package creates and sends it."""
import hmac
import os
from pathlib import Path
import secrets
import stat


class BridgeError(ValueError):
    pass


def private_directory(path):
    path = Path(path).expanduser()
    path.mkdir(mode=0o700, parents=True, exist_ok=True)
    info = path.lstat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077:
        raise BridgeError("MCP state directory must be owned by you with mode 0700")
    return path


def local_token(path, *, create=False):
    path = Path(path).expanduser()
    if create:
        private_directory(path.parent)
        try:
            fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
        except FileExistsError:
            pass
        else:
            with os.fdopen(fd, "w") as target:
                target.write(secrets.token_urlsafe(48) + "\n")
                target.flush()
                os.fsync(target.fileno())
    try:
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
        with os.fdopen(fd, "rb") as source:
            info = os.fstat(source.fileno())
            if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077:
                raise BridgeError("MCP bridge credential must be owned by you with mode 0600")
            raw = source.read(257)
        token = raw.decode("ascii").strip()
        if not 32 <= len(token) <= 256 or any(c not in "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_" for c in token):
            raise ValueError()
        return token
    except (OSError, UnicodeError, ValueError) as exc:
        if isinstance(exc, BridgeError):
            raise
        raise BridgeError("Bridge credential is unavailable; start the bridge process as the Orc owner") from None


def authorized(headers, token_path):
    value = headers.get("Authorization", "")
    if not isinstance(value, str) or not value.startswith("Bearer "):
        return False
    try:
        token = local_token(token_path)
        return hmac.compare_digest(value[7:].encode(), token.encode())
    except BridgeError:
        return False
