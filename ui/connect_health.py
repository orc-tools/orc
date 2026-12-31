"""Local protection is tied to an installation. It never grants remote access."""
import hashlib
import json
import os
import random
import stat
import sys
import time
from pathlib import Path

import cloud_worker


def binding(state):
    registration = state.get("registration") or {}
    if not state.get("confirmed") or not isinstance(registration, dict):
        return None
    # A fresh sign-in after expiry rotates the session, not the enrollment.
    fields = [state.get("machine"), state.get("userId"), registration.get("firstBinding", state.get("binding"))]
    fields.extend(registration.get(k) for k in ("host", "keyRef"))
    if not all(isinstance(value, str) and value for value in fields):
        return None
    if registration in state.get("cleanup", []):
        return None
    return hashlib.sha256(json.dumps(fields).encode()).hexdigest()


def installation(machine):
    # Orc's Mac ID already includes the hardware UUID. WSL's local-id alone
    # would follow a home directory restored into a different distribution.
    if sys.platform == "linux":
        instance = Path("/etc/machine-id").read_text().strip()
        if not instance:
            raise ValueError("Missing machine identity.")
        return hashlib.sha256((machine + instance).encode()).hexdigest()
    return machine


def policy_path(root):
    return Path(root) / "connect/keep-online.json"


def read_policy(root):
    path = policy_path(root)
    try:
        info = path.lstat()
        if (path.parent.is_symlink() or not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid()
                or info.st_mode & 0o077 or info.st_size > 4096):
            raise ValueError("Check the permissions on keep-online.json.")
        data = json.loads(path.read_text())
        if isinstance(data, dict) and all(isinstance(data.get(k), str) and data[k]
                                         for k in ("installation", "registration")):
            return data
        raise ValueError("Check the local connection setup.")
    except FileNotFoundError:
        return {}


def enroll(root, state, machine):
    registration = binding(state)
    if not registration or state.get("machine") != machine:
        raise ValueError("Choose Connect this computer in Account & devices first.")
    path = policy_path(root)
    if path.parent.is_symlink():
        raise ValueError("Check the local Connect folder.")
    data = dict(installation=installation(machine), registration=registration)
    old = read_policy(root)
    if old:
        if any(old[k] != value for k, value in data.items()):
            raise ValueError("Enrollment changed. Undo the old protection before replacing it.")
        # A concurrent undo must win. Leave matching legacy files untouched.
        return
    cloud_worker.write_json(path, data)


class Incident:
    def __init__(self, name, notify):
        self.name, self.notify = name, notify
        self.reset()

    def reset(self):
        self.attempts = self.retry_at = 0
        self.warned = self.interrupted = False

    def failed(self, message, *, immediate=False):
        self.attempts += 1
        delay = min(120, 5 * 2 ** min(self.attempts - 1, 5))
        self.retry_at = time.monotonic() + random.uniform(.8, 1) * delay
        if not self.warned and (immediate or self.attempts >= 3):
            self.warned = True
            self.notify(self.name, message, False)

    def recovered(self, repaired=False):
        if self.attempts or self.interrupted or repaired:
            self.reset()
            self.notify(self.name, "Connection restored.", True)


class Protection:
    def __init__(self, root, machine, notify):
        self.root, self.machine = root, machine
        self.local_id = None
        self.policy = {}
        self.tunnel = Incident("Orc Connect", notify)
        self.setup = Incident("Connection setup", notify)

    def refresh(self):
        try:
            policy = read_policy(self.root)
            if policy:
                if self.local_id is None:
                    self.local_id = installation(self.machine())
                if policy["installation"] != self.local_id:
                    raise ValueError("Different installation.")
        except (ValueError, OSError):
            self.setup.failed("Check this computer’s local connection setup.", immediate=True)
            policy = {}
        else:
            self.setup.reset()
        if self.policy != policy:
            self.policy = policy
            self.tunnel.reset()

    def protects(self, state):
        return bool(self.policy and self.policy["registration"] == binding(state))
