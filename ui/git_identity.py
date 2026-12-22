"""Commit identity for interactive local builds. Never return personal values to the UI."""
import os
import re
import subprocess
import threading

FIELDS = ("name", "email")
_ROLES = ("author", "committer")
_save_lock = threading.Lock()
_DOMAIN_LABEL = r"[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?"
_EMAIL = re.compile(rf"[^\s@.]+(?:\.[^\s@.]+)*@(?:{_DOMAIN_LABEL}\.)+{_DOMAIN_LABEL}")


class IdentityError(Exception):
    pass


def _git(directory, *args):
    try:
        return subprocess.run(["git", "config", *args], cwd=directory,
                              capture_output=True, timeout=3, check=False)
    except FileNotFoundError:
        raise IdentityError("Git or the project folder is missing. Check both and retry.") from None
    except subprocess.TimeoutExpired:
        raise IdentityError("Git took too long to respond. Try again.") from None
    except OSError:
        raise IdentityError("Could not run Git. Check your Git installation and retry.") from None


def _missing(directory):
    # New projects have no checkout yet. Read system and user settings away
    # from Orc's own repository, which may have a different identity.
    result = _git(directory or os.path.abspath(os.sep), "--null", "--show-scope", "--get-regexp",
                  r"^((user|author|committer)\.(name|email)|user\.useconfigonly)$")
    if result.returncode == 1 and not result.stderr:
        config = {}
    elif result.returncode == 0:
        parts = result.stdout.decode(errors="replace").rstrip("\0").split("\0")
        config = {}
        for scope, entry in zip(parts[::2], parts[1::2]):
            key, _, value = entry.partition("\n")
            config[key] = (scope, value.strip())
    else:
        raise IdentityError("Could not read your Git settings. Check your Git configuration and retry.")

    missing = set()
    for field in FIELDS:
        for role in _ROLES:
            env = os.environ.get(f"GIT_{role.upper()}_{field.upper()}")
            override = config.get(f"{role}.{field}")
            if env is not None or override:
                if not (env if env is not None else override[1]).strip():
                    raise IdentityError(f"Git has an empty {role} {field}. Fix that override and retry.")
                continue
            scope, value = config.get(f"user.{field}", (None, ""))
            if value:
                continue
            if scope in ("local", "worktree", "command"):
                raise IdentityError(f"Remove the empty user.{field} override in this project and retry.")
            if (field == "email" and scope is None and os.environ.get("EMAIL", "").strip()
                    and config.get("user.useconfigonly", (None, "false"))[1].lower() in ("false", "no", "off", "0")):
                continue
            missing.add(field)
    return missing


def missing_fields(targets):
    missing = set()
    for directory in dict.fromkeys(targets):
        missing.update(_missing(directory))
    return [key for key in FIELDS if key in missing]


def _validate(values):
    if not isinstance(values, dict) or not values or values.keys() - set(FIELDS):
        raise IdentityError("Enter the missing Git details and retry.")
    cleaned = {}
    for field, raw in values.items():
        if (not isinstance(raw, str) or len(raw) > 320 or not raw.strip()
                or re.search(r"[<>\x00-\x1f\x7f-\x9f\ud800-\udfff]", raw)):
            raise IdentityError(f"Enter a valid {field} without angle brackets or control characters.")
        value = raw.strip()
        if field == "email" and not _EMAIL.fullmatch(value):
            raise IdentityError("Enter an email address like alex@example.com.")
        cleaned[field] = value
    return cleaned


def save(targets, values):
    cleaned = _validate(values)
    with _save_lock:
        missing = missing_fields(targets)
        if any(key not in cleaned for key in missing):
            raise IdentityError("Git settings changed. Cancel and start again to check them.")
        for index, key in enumerate(missing):
            if index and key not in missing_fields(targets):
                continue
            result = _git(os.path.abspath(os.sep), "--global", f"user.{key}", cleaned[key])
            if result.returncode:
                raise IdentityError(f"Could not save your {key}. Check that Git can write your settings and retry.")
        if missing_fields(targets):
            raise IdentityError("Git still needs details. Check for conflicting project settings and retry.")
