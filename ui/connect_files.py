"""Encrypted personal plugin files synced through Orc Connect (/v1/plugin-files).

Each plugin registers a sync adapter under its plugin ID. Namespaces and paths
are HMAC-hashed with the local master key before leaving this computer, and
every document body is sealed with AES-256-GCM (orc_crypto) so Cloudflare D1
never sees plaintext personal data, filenames, or private plugin names.

stdlib-only, like the rest of ui/.
"""
from __future__ import annotations

import base64
import contextlib
import hashlib
import json
import os
import subprocess
import tempfile
import threading
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode

import cloud_worker
import orc_crypto

MAX_ENCRYPTED_BYTES = 500 * 1024
# Raw payload limit before base64 + JSON + encryption framing (~33% overhead).
MAX_RAW_FILE_BYTES = 340 * 1024
PUSH_DELAY = 2.0
SYNC_INTERVAL = 60.0
MERGED_EXTS = (".md", ".txt", ".mmd")


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def _sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _json_sha(value) -> str:
    return _sha256(json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))


def merge_text_3way(base: bytes | None, ours: bytes, theirs: bytes) -> bytes:
    """Line-by-line 3-way merge using git merge-file, keeping both sides on overlap."""
    if ours == theirs:
        return ours
    if base is not None and ours == base:
        return theirs
    if base is not None and theirs == base:
        return ours
    with tempfile.TemporaryDirectory(prefix="orc-file-merge-") as folder:
        paths = []
        for name, data in (("here", ours), ("base", base or b""), ("there", theirs)):
            p = os.path.join(folder, name)
            with open(p, "wb") as handle:
                handle.write(data)
            paths.append(p)
        for extra in ([], ["--union"]):
            try:
                done = subprocess.run(["git", "merge-file", "-p", *extra, *paths], capture_output=True, timeout=20)
            except (OSError, subprocess.TimeoutExpired):
                break
            if done.returncode == 0:
                return done.stdout
            if not 0 < done.returncode < 128:
                break
    return theirs + (b"" if not theirs or theirs.endswith(b"\n") else b"\n") + ours


class NamespaceClient:
    """Encrypted client for one plugin namespace on Orc Connect /v1/plugin-files."""

    def __init__(self, account, key: bytes, plugin_id: str):
        self.account = account
        self.key = orc_crypto.validate_key(key)
        self.plugin_id = plugin_id
        self.ns = orc_crypto.opaque_namespace(plugin_id, self.key)

    def opaque(self, rel_path: str) -> str:
        return orc_crypto.opaque_path(self.plugin_id, rel_path, self.key)

    def _domain(self, opaque_id: str) -> str:
        return f"plugin-file:{self.ns}:{opaque_id}"

    def _seal(self, rel_path: str, kind: str, data) -> tuple[str, dict]:
        opaque_id = self.opaque(rel_path)
        payload = {"path": rel_path, "kind": kind, "data": data}
        envelope = orc_crypto.encrypt_json(payload, self.key, self._domain(opaque_id))
        encoded_size = len(json.dumps(envelope, separators=(",", ":")).encode("utf-8"))
        if encoded_size > MAX_ENCRYPTED_BYTES:
            raise ValueError(f"File {rel_path} is too large for Orc Connect sync ({encoded_size} bytes).")
        return opaque_id, envelope

    def _unseal(self, opaque_id: str, envelope: dict) -> dict:
        payload = orc_crypto.decrypt_json(envelope, self.key, self._domain(opaque_id))
        if not isinstance(payload, dict) or not isinstance(payload.get("path"), str):
            raise orc_crypto.CryptoError("Decrypted plugin file payload is invalid.")
        if self.opaque(payload["path"]) != opaque_id:
            raise orc_crypto.CryptoError("Plugin file path did not match its authenticated key.")
        return payload

    def list_remote(self, *, include_body: bool = True) -> dict[str, dict]:
        """Return {opaque_id: {opaque, revision, deleted, updated, path?, kind?, data?}}."""
        query = urlencode({"namespace": self.ns, **({"includeBody": "1"} if include_body else {})})
        res = self.account.api(f"/v1/plugin-files?{query}", method="GET")
        rows = res.get("files") if isinstance(res, dict) else None
        if not isinstance(rows, list):
            raise ValueError("Connect returned an unreadable plugin-files list.")
        out = {}
        for row in rows:
            if not isinstance(row, dict) or not isinstance(row.get("path"), str):
                continue
            opaque_id = row["path"]
            entry = {
                "opaque": opaque_id,
                "revision": int(row.get("revision") or 0),
                "deleted": bool(row.get("deleted")),
                "updated": int(row.get("updated") or 0),
            }
            if include_body and not entry["deleted"] and row.get("body") is not None:
                unsealed = self._unseal(opaque_id, row["body"])
                entry["relPath"] = unsealed["path"]
                entry["kind"] = unsealed.get("kind")
                entry["data"] = unsealed.get("data")
            out[opaque_id] = entry
        return out

    def get_json(self, rel_path: str) -> dict:
        opaque_id = self.opaque(rel_path)
        res = self.account.api(f"/v1/plugin-files/{self.ns}/{opaque_id}", method="GET")
        revision = int(res.get("revision") or 0)
        deleted = bool(res.get("deleted"))
        body = res.get("body")
        if deleted or body is None:
            return {"revision": revision, "deleted": deleted, "data": None}
        unsealed = self._unseal(opaque_id, body)
        return {"revision": revision, "deleted": False, "data": unsealed.get("data")}

    def put_json(self, rel_path: str, value, revision: int) -> int:
        opaque_id, envelope = self._seal(rel_path, "json", value)
        res = self.account.api(
            f"/v1/plugin-files/{self.ns}/{opaque_id}",
            {"revision": revision, "body": envelope, "deleted": False},
            method="PUT",
        )
        return int(res["revision"])

    def put_bytes(self, rel_path: str, raw: bytes, revision: int) -> int:
        if len(raw) > MAX_RAW_FILE_BYTES:
            raise ValueError(f"File {rel_path} exceeds the Connect file limit.")
        try:
            text = raw.decode("utf-8")
            kind, data = "utf8", text
        except UnicodeDecodeError:
            kind, data = "base64", base64.b64encode(raw).decode("ascii")
        opaque_id, envelope = self._seal(rel_path, kind, data)
        res = self.account.api(
            f"/v1/plugin-files/{self.ns}/{opaque_id}",
            {"revision": revision, "body": envelope, "deleted": False},
            method="PUT",
        )
        return int(res["revision"])

    def delete_path(self, rel_path: str, revision: int) -> int:
        opaque_id = self.opaque(rel_path)
        res = self.account.api(
            f"/v1/plugin-files/{self.ns}/{opaque_id}",
            {"revision": revision, "body": None, "deleted": True},
            method="PUT",
        )
        return int(res["revision"])

    @staticmethod
    def decode_bytes(entry: dict) -> bytes | None:
        if entry.get("deleted") or entry.get("data") is None:
            return None
        kind = entry.get("kind")
        data = entry.get("data")
        if kind == "base64":
            return base64.b64decode(data)
        if kind == "utf8":
            return data.encode("utf-8")
        if kind == "json":
            return json.dumps(data, indent=2, ensure_ascii=False).encode("utf-8")
        return None


def sync_json_doc(
    client: NamespaceClient,
    rel_path: str,
    *,
    read_local,
    write_local,
    merge_fn,
    state: dict,
) -> bool:
    """Sync one encrypted JSON document with compare-and-set and 3-way merge.
    Returns True if local data changed.
    """
    changed_local = False
    for attempt in range(2):
        remote = client.get_json(rel_path)
        rev = remote["revision"]
        remote_data = remote["data"]
        local_data = read_local()
        known = rev >= int(state.get("revision") or 0) and "base" in state and rev > 0
        base_data = state.get("base") if known else None

        if remote_data is None:
            if local_data is None:
                return changed_local
            try:
                new_rev = client.put_json(rel_path, local_data, rev)
            except Exception as exc:
                if getattr(exc, "status", None) == 409 and attempt == 0:
                    continue
                raise
            state.update(revision=new_rev, base=local_data, sha=_json_sha(local_data))
            return changed_local

        local_sha = _json_sha(local_data) if local_data is not None else None
        remote_sha = _json_sha(remote_data)
        base_sha = _json_sha(base_data) if base_data is not None else None

        if local_sha == remote_sha:
            state.update(revision=rev, base=remote_data, sha=remote_sha)
            return changed_local

        if local_data is None or (base_sha is not None and local_sha == base_sha):
            write_local(remote_data)
            state.update(revision=rev, base=remote_data, sha=remote_sha)
            return True

        if base_sha is not None and remote_sha == base_sha:
            try:
                new_rev = client.put_json(rel_path, local_data, rev)
            except Exception as exc:
                if getattr(exc, "status", None) == 409 and attempt == 0:
                    continue
                raise
            state.update(revision=new_rev, base=local_data, sha=local_sha)
            return changed_local

        merged = merge_fn(base_data, local_data, remote_data)
        merged_sha = _json_sha(merged)
        if merged_sha != local_sha:
            write_local(merged)
            changed_local = True
        if merged_sha != remote_sha:
            try:
                new_rev = client.put_json(rel_path, merged, rev)
            except Exception as exc:
                if getattr(exc, "status", None) == 409 and attempt == 0:
                    continue
                raise
            state.update(revision=new_rev, base=merged, sha=merged_sha)
        else:
            state.update(revision=rev, base=merged, sha=merged_sha)
        return changed_local
    return changed_local


def sync_file_tree(
    client: NamespaceClient,
    *,
    list_local,
    read_local,
    write_local,
    delete_local,
    state: dict,
    base_dir: Path | None = None,
    merge_json=None,
    skip=None,
) -> bool:
    """Sync a tree of small files (Markdown, JSON, small images) via Connect.

    ``list_local()`` returns a sorted list of relative POSIX paths.
    Returns True if any local file was created, updated, or deleted.
    """
    files_state: dict = state.setdefault("files", {})
    changed_local = False

    remote_by_opaque = client.list_remote(include_body=True)
    # Build relPath <-> entry map for live remote files and known tracked paths.
    opaque_to_rel: dict[str, str] = {}
    for rel, info in files_state.items():
        op = info.get("opaque") or client.opaque(rel)
        opaque_to_rel[op] = rel
    remote_by_rel: dict[str, dict] = {}
    for op, entry in remote_by_opaque.items():
        rel = entry.get("relPath") or opaque_to_rel.get(op)
        if rel:
            remote_by_rel[rel] = entry

    local_paths = set(list_local())
    all_paths = sorted(local_paths | set(remote_by_rel.keys()) | set(files_state.keys()))

    def _base_file(rel: str) -> Path | None:
        if base_dir is None:
            return None
        return base_dir / (_sha256(rel.encode("utf-8")) + ".base")

    def _read_base(rel: str) -> bytes | None:
        bf = _base_file(rel)
        if bf is None or not bf.is_file():
            return None
        try:
            raw, _ = orc_crypto.read_maybe_encrypted_bytes(bf, f"sync-base:{client.plugin_id}:{rel}", client.key)
            return raw
        except (OSError, orc_crypto.CryptoError):
            return None

    def _write_base(rel: str, data: bytes | None) -> None:
        bf = _base_file(rel)
        if bf is None:
            return
        if data is None:
            with contextlib.suppress(OSError):
                bf.unlink()
            return
        orc_crypto.write_maybe_encrypted_bytes(bf, data, f"sync-base:{client.plugin_id}:{rel}", client.key)

    for rel in all_paths:
        # A local-only file is outside the sync, not a local deletion. Leave
        # even a same-named remote file and its tracked revision untouched.
        if skip and skip(rel):
            continue
        local_bytes = read_local(rel) if rel in local_paths else None
        if local_bytes is not None and len(local_bytes) > MAX_RAW_FILE_BYTES:
            continue
        remote_entry = remote_by_rel.get(rel)
        remote_rev = remote_entry["revision"] if remote_entry else 0
        remote_deleted = bool(remote_entry and remote_entry["deleted"])
        remote_bytes = client.decode_bytes(remote_entry) if remote_entry else None

        tracked = files_state.get(rel) or {}
        tracked_rev = int(tracked.get("revision") or 0)
        tracked_sha = tracked.get("sha")
        local_sha = _sha256(local_bytes) if local_bytes is not None else None
        remote_sha = _sha256(remote_bytes) if remote_bytes is not None else None

        # Case 1: Both absent / deleted.
        if local_bytes is None and remote_bytes is None:
            if tracked:
                files_state[rel] = {"opaque": client.opaque(rel), "revision": remote_rev, "sha": None}
                _write_base(rel, None)
            continue

        # Case 2: Identical content.
        if local_sha is not None and local_sha == remote_sha:
            files_state[rel] = {"opaque": client.opaque(rel), "revision": remote_rev, "sha": local_sha}
            _write_base(rel, local_bytes)
            continue

        # Case 3: Remote exists, local missing.
        if local_bytes is None and remote_bytes is not None:
            if tracked_sha is not None and tracked_rev == remote_rev:
                # Deleted locally since last sync, untouched remotely -> propagate deletion.
                try:
                    new_rev = client.delete_path(rel, remote_rev)
                    files_state[rel] = {"opaque": client.opaque(rel), "revision": new_rev, "sha": None}
                    _write_base(rel, None)
                except Exception:
                    pass
            else:
                # New remote file or updated remotely after local deletion -> pull.
                write_local(rel, remote_bytes)
                files_state[rel] = {"opaque": client.opaque(rel), "revision": remote_rev, "sha": remote_sha}
                _write_base(rel, remote_bytes)
                changed_local = True
            continue

        # Case 4: Local exists, remote missing or deleted.
        if local_bytes is not None and remote_bytes is None:
            if remote_deleted and tracked_sha is not None and local_sha == tracked_sha:
                # Deleted remotely and untouched locally -> delete locally.
                delete_local(rel)
                files_state[rel] = {"opaque": client.opaque(rel), "revision": remote_rev, "sha": None}
                _write_base(rel, None)
                changed_local = True
            else:
                # New local file or locally edited -> push.
                try:
                    new_rev = client.put_bytes(rel, local_bytes, remote_rev)
                    files_state[rel] = {"opaque": client.opaque(rel), "revision": new_rev, "sha": local_sha}
                    _write_base(rel, local_bytes)
                except Exception:
                    pass
            continue

        # Case 5: Both exist and differ.
        assert local_bytes is not None and remote_bytes is not None
        if tracked_sha is not None and local_sha == tracked_sha:
            # Only remote changed -> pull.
            write_local(rel, remote_bytes)
            files_state[rel] = {"opaque": client.opaque(rel), "revision": remote_rev, "sha": remote_sha}
            _write_base(rel, remote_bytes)
            changed_local = True
        elif tracked_sha is not None and remote_sha == tracked_sha:
            # Only local changed -> push.
            try:
                new_rev = client.put_bytes(rel, local_bytes, remote_rev)
                files_state[rel] = {"opaque": client.opaque(rel), "revision": new_rev, "sha": local_sha}
                _write_base(rel, local_bytes)
            except Exception:
                pass
        else:
            # Both changed -> merge!
            base_bytes = _read_base(rel)
            if rel.lower().endswith(MERGED_EXTS):
                merged = merge_text_3way(base_bytes, local_bytes, remote_bytes)
            elif rel.lower().endswith(".json") and callable(merge_json):
                try:
                    merged = json.dumps(
                        merge_json(
                            json.loads(base_bytes.decode("utf-8")) if base_bytes else None,
                            json.loads(local_bytes.decode("utf-8")),
                            json.loads(remote_bytes.decode("utf-8")),
                        ),
                        indent=2,
                        ensure_ascii=False,
                    ).encode("utf-8") + b"\n"
                except (ValueError, UnicodeDecodeError):
                    merged = remote_bytes
            else:
                merged = remote_bytes
            merged_sha = _sha256(merged)
            if merged_sha != local_sha:
                write_local(rel, merged)
                changed_local = True
            if merged_sha != remote_sha:
                try:
                    new_rev = client.put_bytes(rel, merged, remote_rev)
                    files_state[rel] = {"opaque": client.opaque(rel), "revision": new_rev, "sha": merged_sha}
                    _write_base(rel, merged)
                except Exception:
                    pass
            else:
                files_state[rel] = {"opaque": client.opaque(rel), "revision": remote_rev, "sha": merged_sha}
                _write_base(rel, merged)

    return changed_local


class PluginFileSync:
    """Coordinator for encrypted personal plugin data sync on one Orc Connect account."""

    def __init__(self, account):
        self.account = account
        self.lock = threading.RLock()
        self.sync_lock = threading.Lock()
        self.adapters: dict[str, object] = {}
        self.timers: dict[str, threading.Timer] = {}
        self.last_error: dict[str, str] = {}
        self.last_sync: str | None = None
        self.unsupported = False

    def _state_dir(self) -> Path:
        user = self.account.state.get("userId") or "local"
        scope = hashlib.sha256(user.encode("utf-8")).hexdigest()[:16]
        return self.account.root / "connect" / f"plugin-files-{scope}"

    def _state_file(self, plugin_id: str) -> Path:
        key = hashlib.sha256(plugin_id.encode("utf-8")).hexdigest()[:16]
        return self._state_dir() / f"{key}.json"

    def _load_state(self, plugin_id: str) -> dict:
        path = self._state_file(plugin_id)
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            return data if isinstance(data, dict) else {}
        except (OSError, ValueError):
            return {}

    def _save_state(self, plugin_id: str, state: dict) -> None:
        cloud_worker.write_json(self._state_file(plugin_id), state)

    def register(self, plugin_id: str, adapter) -> None:
        """Register an object with ``sync(client, state, base_dir)``."""
        with self.lock:
            self.adapters[plugin_id] = adapter
        self.notify_changed(plugin_id, delay=1.0)

    def unregister(self, plugin_id: str) -> None:
        with self.lock:
            self.adapters.pop(plugin_id, None)
            timer = self.timers.pop(plugin_id, None)
            if timer:
                timer.cancel()

    def notify_changed(self, plugin_id: str, *, delay: float = PUSH_DELAY) -> None:
        if self.account.stopped or not self.account.sync.account():
            return
        with self.lock:
            if plugin_id not in self.adapters:
                return
            old = self.timers.pop(plugin_id, None)
            if old:
                old.cancel()
            t = threading.Timer(delay, self.sync_plugin, args=(plugin_id,))
            t.daemon = True
            self.timers[plugin_id] = t
            t.start()

    def start_sync(self, plugin_id: str | None = None) -> None:
        if self.account.stopped or not self.account.sync.account():
            return
        target = self.sync_plugin if plugin_id else self.sync_all
        args = (plugin_id,) if plugin_id else ()
        threading.Thread(target=target, args=args, daemon=True, name="connect-plugin-files").start()

    def _active_key(self) -> bytes | None:
        if not self.account.sync.account():
            return None
        return self.account.encryption_key()

    def sync_plugin(self, plugin_id: str) -> bool:
        with self.lock:
            adapter = self.adapters.get(plugin_id)
        if adapter is None:
            return False
        key = self._active_key()
        if key is None:
            return False
        with self.sync_lock:
            if self.account.stopped or not self.account.sync.account():
                return False
            client = NamespaceClient(self.account, key, plugin_id)
            state = self._load_state(plugin_id)
            base_dir = self._state_dir() / ("base-" + hashlib.sha256(plugin_id.encode("utf-8")).hexdigest()[:16])
            try:
                changed = bool(adapter.sync(client, state, base_dir))
                self._save_state(plugin_id, state)
                with self.lock:
                    self.last_error.pop(plugin_id, None)
                    self.last_sync = _now_iso()
                    self.unsupported = False
                return changed
            except orc_crypto.KeyMismatchError as exc:
                self.account.note_key_mismatch(exc.expected_kid)
                with self.lock:
                    self.last_error[plugin_id] = str(exc)
                return False
            except Exception as exc:
                if getattr(exc, "status", None) == 404:
                    with self.lock:
                        self.unsupported = True
                    return False
                with self.lock:
                    self.last_error[plugin_id] = str(exc)
                return False

    def sync_all(self) -> None:
        if self._active_key() is None:
            return
        with self.lock:
            ids = list(self.adapters.keys())
        for plugin_id in ids:
            if self.account.stopped:
                break
            self.sync_plugin(plugin_id)

    def status(self) -> dict:
        with self.lock:
            return {
                "lastSync": self.last_sync,
                "unsupported": self.unsupported,
                "plugins": sorted(self.adapters.keys()),
                "errors": dict(self.last_error),
            }

    def close(self) -> None:
        with self.lock:
            for timer in self.timers.values():
                timer.cancel()
            self.timers.clear()
