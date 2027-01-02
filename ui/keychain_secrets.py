"""Credentials stored with Windows DPAPI, the macOS Keychain or, on other
Linux, private files, plus per-run secret requests shown in Chat.

Outside those Linux files, only credential names and request metadata belong on
disk; secret values stay in the OS credential store.
"""
from __future__ import annotations

import contextlib
import fcntl
import getpass
import hashlib
import hmac
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import tempfile

from datetime import datetime, timedelta, timezone

import windows_host

INDEX_FILE = "secrets.json"
REQUESTS_FILE = "secret-requests.json"
NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,127}")
VALUE_MAX = 4096
REASON_MAX = 300
KEEP_MINUTES_MAX = 30 * 24 * 60
# `security find-generic-password -w` prints any other password as hex, so a
# command reading it back would get the wrong value.
PRINTABLE_ASCII = re.compile(r"[\x20-\x7e]+")
NOT_FOUND = 44
DUPLICATE = 45
# A Linux keyring unlocks with a desktop login, which a computer reached over
# SSH never has, so secrets go in files only this user can read.
PRIVATE_FILES = sys.platform == "linux" and not windows_host.WSL and not shutil.which("security")
# What a message calls the place secrets go on this computer.
STORE = ("Windows credential store" if windows_host.WSL
         else "credential store" if PRIVATE_FILES else "Keychain")


class SecretError(ValueError):
    pass


class SecretExists(SecretError):
    """A save that may not replace found the name taken."""


def current_account():
    return getpass.getuser()


def validate_name(name):
    if not isinstance(name, str) or not NAME.fullmatch(name):
        raise SecretError("Use 1–128 letters, numbers, dots, dashes or underscores, "
                          "starting with a letter or number.")
    return name


def validate_value(value):
    if not isinstance(value, str) or not value:
        raise SecretError("Enter the secret.")
    if len(value) > VALUE_MAX:
        raise SecretError("The secret is longer than %d characters." % VALUE_MAX)
    if not PRINTABLE_ASCII.fullmatch(value):
        raise SecretError("Use printable ASCII only, on one line.")
    return value


def _now(minutes=0):
    return (datetime.now(timezone.utc) + timedelta(minutes=minutes)).isoformat(timespec="seconds").replace("+00:00", "Z")


def _quoted(text):
    return '"%s"' % text.replace("\\", "\\\\").replace('"', '\\"')


def _security_error(result, action):
    lines = (result.stderr or b"").decode("utf-8", "replace").strip().splitlines()
    return SecretError("The Keychain could not %s the secret%s" % (
        action, ": " + lines[-1] if lines else "."))


def _security(run, action, argv, **kwargs):
    """run() for the security CLI; a locked Keychain that never answers is a
    SecretError like any other refusal."""
    try:
        return run(argv, capture_output=True, timeout=30, **kwargs)
    except subprocess.SubprocessError as exc:
        raise SecretError("The Keychain did not answer when asked to %s the secret." % action) from exc


def save(name, value, *, replace=True, account=None, run=subprocess.run):
    """`security -i` takes the add command on stdin, so the value never
    appears in another process's view of this one's arguments. Without
    `replace` the store itself refuses a taken name, as SecretExists."""
    taken = SecretExists("%s is already in Secrets." % name)
    validate_name(name)
    validate_value(value)
    if windows_host.WSL:
        path = windows_host.credential_file(name, account or current_account())
        try:
            windows_host.save_credential(path, value, replace=replace, run=run)
        except FileExistsError:
            raise taken from None
        except (OSError, ValueError, subprocess.SubprocessError) as exc:
            raise SecretError("Windows could not save the secret.") from exc
        return
    if PRIVATE_FILES:
        try:
            windows_host.write_credential(
                windows_host.credential_file(name, account or current_account()), value.encode(), replace=replace)
        except FileExistsError:
            raise taken from None
        except OSError as exc:
            raise SecretError("This computer could not save the secret: %s" % exc.strerror) from exc
        return
    command = "add-generic-password %s-a %s -s %s -w %s\n" % (
        "-U " if replace else "", _quoted(account or current_account()), _quoted(name), _quoted(value))
    result = _security(run, "save", ["security", "-i"], input=command.encode())
    if result.returncode == DUPLICATE and not replace:
        raise taken
    if result.returncode != 0:
        raise _security_error(result, "save")


def exists(name, *, account=None, timeout=30, run=subprocess.run):
    validate_name(name)
    if windows_host.WSL or PRIVATE_FILES:
        return windows_host.credential_file(name, account or current_account()).is_file()
    result = run(["security", "find-generic-password", "-a", account or current_account(),
                  "-s", name], capture_output=True, timeout=timeout)
    return result.returncode == 0


def read(name, *, account=None, run=subprocess.run):
    """Read a credential for a local consumer, or return None when absent."""
    validate_name(name)
    if windows_host.WSL:
        path = windows_host.credential_file(name, account or current_account())
        try:
            return windows_host.protect(path.read_bytes(), decrypt=True, run=run).decode()
        except FileNotFoundError:
            if not path.exists():
                return None
            raise SecretError("Windows credential storage is unavailable.")
        except (OSError, ValueError, subprocess.SubprocessError) as exc:
            raise SecretError("Windows could not read the secret.") from exc
    if PRIVATE_FILES:
        try:
            return windows_host.credential_file(name, account or current_account()).read_text()
        except FileNotFoundError:
            return None
        except (OSError, ValueError) as exc:
            raise SecretError("This computer could not read the secret.") from exc
    result = _security(run, "read", ["security", "find-generic-password", "-a", account or current_account(),
                                     "-s", name, "-w"])
    if result.returncode == NOT_FOUND:
        return None
    if result.returncode != 0:
        raise _security_error(result, "read")
    return (result.stdout or b"").decode("utf-8", "replace").rstrip("\n") or None


def delete(name, *, account=None, run=subprocess.run):
    validate_name(name)
    if windows_host.WSL or PRIVATE_FILES:
        windows_host.credential_file(name, account or current_account()).unlink(missing_ok=True)
        return
    result = _security(run, "delete", ["security", "delete-generic-password", "-a", account or current_account(),
                                       "-s", name])
    if result.returncode not in (0, NOT_FOUND):
        raise _security_error(result, "delete")


def _read_json(path, key):
    try:
        with open(path) as handle:
            data = json.load(handle)
    except (OSError, ValueError):
        return []
    items = data.get(key) if isinstance(data, dict) else None
    return [item for item in items or [] if isinstance(item, dict)
            and isinstance(item.get("name"), str)]


def _write_json(path, data):
    fd, temporary = tempfile.mkstemp(prefix=".%s." % os.path.basename(path),
                                     suffix=".tmp", dir=os.path.dirname(path))
    try:
        with os.fdopen(fd, "w") as handle:
            json.dump(data, handle, indent=2)
            handle.write("\n")
        os.replace(temporary, path)
    except BaseException:
        with contextlib.suppress(OSError):
            os.unlink(temporary)
        raise


@contextlib.contextmanager
def _locked(folder, name):
    with open(os.path.join(folder, name), "a+") as handle:
        fcntl.flock(handle.fileno(), fcntl.LOCK_EX)
        try:
            yield
        finally:
            fcntl.flock(handle.fileno(), fcntl.LOCK_UN)


def saved(config_dir):
    return sorted(_read_json(os.path.join(config_dir, INDEX_FILE), "secrets"),
                  key=lambda entry: entry["name"].lower())


def _check(value, salt):
    return salt + ":" + hashlib.sha256((salt + value).encode()).hexdigest()


def expiry(value, minutes):
    """What `remember` records for a secret Orc deletes after `minutes`. The
    salted check lets `expire` tell that secret from a later one of its name."""
    if type(minutes) is not int or not 0 < minutes <= KEEP_MINUTES_MAX:
        raise SecretError("Keep a secret for 1 minute to 30 days.")
    return {"expiresAt": _now(minutes), "check": _check(value, secrets.token_hex(16))}


def expire(config_dir):
    """Delete the secrets whose time is up and return their names. One replaced
    since, in Orc or by hand, is kept and no longer expires."""
    gone = []
    now = _now()
    for entry in saved(config_dir):
        if not (isinstance(entry.get("expiresAt"), str) and entry["expiresAt"] <= now):
            continue
        name = entry["name"]
        try:
            value = read(name)
            check = str(entry.get("check"))
            ours = value is not None and hmac.compare_digest(check, _check(value, check.split(":")[0]))
            if ours:
                delete(name)
        except (SecretError, OSError, subprocess.SubprocessError):
            continue  # A locked store is asked again next time.
        keep = value is not None and not ours
        with _locked(config_dir, ".secrets.lock"):
            path = os.path.join(config_dir, INDEX_FILE)
            kept = []
            for other in _read_json(path, "secrets"):
                if other != entry:
                    kept.append(other)
                elif keep:
                    kept.append({key: other[key] for key in other if key not in ("expiresAt", "check")})
            _write_json(path, {"secrets": kept})
        if not keep:
            gone.append(name)
    return gone


def remember(config_dir, name, *, run_id=None, expires=None):
    os.makedirs(config_dir, exist_ok=True)
    with _locked(config_dir, ".secrets.lock"):
        path = os.path.join(config_dir, INDEX_FILE)
        entries = [entry for entry in _read_json(path, "secrets") if entry["name"] != name]
        entry = {"name": name, "savedAt": _now()}
        if run_id:
            entry["runId"] = run_id
        entry.update(expires or {})
        _write_json(path, {"secrets": entries + [entry]})


def forget(config_dir, name):
    path = os.path.join(config_dir, INDEX_FILE)
    if not os.path.exists(path):
        return
    with _locked(config_dir, ".secrets.lock"):
        _write_json(path, {"secrets": [entry for entry in _read_json(path, "secrets")
                                       if entry["name"] != name]})


def requests(run_dir):
    return _read_json(os.path.join(run_dir, REQUESTS_FILE), "items")


def pending(run_dir):
    if not os.path.exists(os.path.join(run_dir, REQUESTS_FILE)):
        return []
    return [item for item in requests(run_dir) if item.get("state") == "pending"]


def request(run_dir, name, reason, *, replaces):
    validate_name(name)
    if not isinstance(reason, str) or len(reason) > REASON_MAX:
        raise SecretError("Keep the reason under %d characters." % REASON_MAX)
    with _locked(run_dir, ".secret-requests.lock"):
        items = requests(run_dir)
        for item in items:
            if item["name"] == name and item.get("state") == "pending":
                return item
        item = {
            "id": secrets.token_hex(6),
            "name": name,
            "reason": reason.strip(),
            "replaces": bool(replaces),
            "state": "pending",
            "requestedAt": _now(),
        }
        _write_json(os.path.join(run_dir, REQUESTS_FILE), {"items": items + [item]})
        return item


def resolve(run_dir, request_id, state):
    with _locked(run_dir, ".secret-requests.lock"):
        items = requests(run_dir)
        item = next((entry for entry in items if entry.get("id") == request_id), None)
        if item is None or item.get("state") != "pending":
            raise SecretError("That secret request is no longer open.")
        item.update(state=state, resolvedAt=_now())
        _write_json(os.path.join(run_dir, REQUESTS_FILE), {"items": items})
        return item


def read_command(name):
    if windows_host.WSL or PRIVATE_FILES:
        return "orc-secret read " + validate_name(name)
    return 'security find-generic-password -a "$USER" -s %s -w' % validate_name(name)


def reference(name, expires_at=None):
    """What a message says in place of a key the user pasted and saved."""
    until = ""
    if expires_at:
        at = datetime.fromisoformat(expires_at.replace("Z", "+00:00")).astimezone()
        until = " until %s on %d %s" % (at.strftime("%H:%M"), at.day, at.strftime("%b"))
    return ("%s (saved in the %s%s; use $(%s) inside the command that needs it, never print it)"
            % (name, STORE, until, read_command(name)))


def saved_notice(name):
    if windows_host.WSL:
        return ("The user saved %s with Windows data protection. Use $(%s) inside the "
                "command that needs it. Never print, echo or log its value." % (name, read_command(name)))
    if PRIVATE_FILES:
        return ("The user saved %s on this computer. Use $(%s) inside the command that "
                "needs it. Never print, echo or log its value." % (name, read_command(name)))
    return ("The user saved secret %s in the macOS Keychain. Read it inside the command "
            "that needs it, for example `TOKEN=\"$(security find-generic-password -a "
            "\"$USER\" -s %s -w)\"`. Never print, echo or log its value." % (name, name))


def dismissed_notice(name):
    return ("The user dismissed the request for secret %s. Continue without it, or say "
            "in your reply why the work needs it." % name)
