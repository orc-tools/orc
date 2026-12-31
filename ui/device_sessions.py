"""Signed-in phones: one revocable session per device.

Each phone holds 32 random bytes as its cookie. ~/.orc/connect/devices.json
(0600) keeps only their SHA-256, with the phone's name, the Connect account it
belongs to and where to send its notifications.

stdlib-only, like the rest of ui/.
"""
import contextlib
import hashlib
import hmac
import json
import os
import re
import secrets
import tempfile
import threading
import time


_lock = threading.Lock()
# Device id -> close callbacks of its open WebSockets, which outlive the
# request that checked the cookie.
_sockets = {}


def token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def _read(path):
    try:
        with open(path) as stream:
            data = json.load(stream)
    except (OSError, ValueError):
        return []
    devices = data.get("devices") if isinstance(data, dict) else None
    return [item for item in devices if isinstance(item, dict)] if isinstance(devices, list) else []


def _write(path, devices):
    folder = os.path.dirname(path)
    os.makedirs(folder, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=folder, prefix=".devices.", suffix=".tmp")
    try:
        os.fchmod(fd, 0o600)
        with os.fdopen(fd, "w") as stream:
            json.dump({"devices": devices}, stream, indent=2)
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)


def find(path, token):
    if not token:
        return None
    digest = token_hash(token)
    for device in _read(path):
        if hmac.compare_digest(str(device.get("tokenHash") or ""), digest):
            return device
    return None


PUSH_TOKEN = re.compile(r"[0-9a-f]{64,200}")
PUSH_TOPIC = re.compile(r"[A-Za-z0-9][A-Za-z0-9.-]{0,154}")
PUSH_ENVIRONMENTS = ("development", "production")


def set_push(path, device_id, token, environment, topic):
    """Keeps the address Apple gave this device's Orc app with its session,
    so signing the device out also stops its notifications. Any other session
    holding the same address loses it: a phone that signed in again has one."""
    if not (isinstance(token, str) and PUSH_TOKEN.fullmatch(token)):
        raise ValueError("token must be the device's push token in lowercase hex")
    if environment not in PUSH_ENVIRONMENTS:
        raise ValueError("environment must be development or production")
    if not (isinstance(topic, str) and PUSH_TOPIC.fullmatch(topic)):
        raise ValueError("topic must be the app's bundle identifier")
    push = {"token": token, "environment": environment, "topic": topic}
    with _lock:
        devices = _read(path)
        if not any(item.get("id") == device_id for item in devices):
            return False
        changed = False
        for item in devices:
            wanted = push if item.get("id") == device_id else (
                None if (item.get("push") or {}).get("token") == token else item.get("push"))
            if item.get("push") != wanted:
                changed = True
                if wanted is None:
                    item.pop("push", None)
                else:
                    item["push"] = wanted
        if changed:
            _write(path, devices)
    return True


def clear_push(path, token):
    """Forgets an address Apple says no longer exists."""
    with _lock:
        devices = _read(path)
        stale = [item for item in devices if (item.get("push") or {}).get("token") == token]
        for item in stale:
            del item["push"]
        if stale:
            _write(path, devices)
    return bool(stale)


def push_targets(path):
    return [dict(device["push"], device=device.get("id")) for device in _read(path)
            if isinstance(device.get("push"), dict)]


@contextlib.contextmanager
def holding(path, device_id, close):
    """Registers close() to end a long-lived connection when device_id is
    signed out. A device already signed out is closed at once: the check and
    the registration share revoke's lock, so neither order of the two is
    missed."""
    with _lock:
        registered = any(device.get("id") == device_id for device in _read(path))
        if registered:
            _sockets.setdefault(device_id, set()).add(close)
    if not registered:
        _close([close])
    try:
        yield
    finally:
        if registered:
            with _lock:
                _sockets.get(device_id, set()).discard(close)
                if not _sockets.get(device_id):
                    _sockets.pop(device_id, None)


def _close(callbacks):
    for close in callbacks:
        with contextlib.suppress(OSError):
            close()


def revoke(path, device_id):
    with _lock:
        devices = _read(path)
        kept = [device for device in devices if device.get("id") != device_id]
        if len(kept) == len(devices):
            return False
        _write(path, kept)
        callbacks = _sockets.pop(device_id, set())
    _close(callbacks)
    return True


def revoke_all(path):
    with _lock:
        ids = [device.get("id") for device in _read(path)]
        _write(path, [])
        callbacks = set().union(*(_sockets.pop(key, set()) for key in ids))
    _close(callbacks)


def wifi_devices(path):
    return [device for device in _read(path) if device.get("method") == "wifi"]


def approve_wifi(path, device):
    with _lock:
        _write(path, [*wifi_devices(path), dict(device, method="wifi")])


def connect(path, device, sid, host, account):
    """Rotate the cookie on each key proof. Keep push registration for this device only."""
    token = secrets.token_urlsafe(32)
    with _lock:
        devices = _read(path)
        old = next((item for item in devices if item["id"] == device["id"]), {})
        record = dict(device, method="connect", host=host, account=account, sid=sid,
                      createdAt=time.time(), lastSeenAt=time.time(), tokenHash=token_hash(token))
        if old.get("push") and old.get("fingerprint") == device["fingerprint"]:
            record["push"] = old["push"]
        _write(path, [item for item in devices if item["id"] != device["id"]] + [record])
        callbacks = _sockets.pop(device["id"], set())
    _close(callbacks)
    return token
