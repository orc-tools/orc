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
import secrets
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
        self.unreadable = 0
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
        return None


def sync_json_doc(
    client: NamespaceClient,
    rel_path: str,
    *,
    read_local,
    write_local,
    merge_fn,
    state: dict,
    read_errors=(OSError, ValueError),
) -> bool:
    """Sync one encrypted JSON document with compare-and-set and 3-way merge.
    Return None from read_local only for missing data. Raise on a failed read.
    Returns True if local data changed.
    """
    changed_local = False
    for attempt in range(2):
        remote = client.get_json(rel_path)
        rev = remote["revision"]
        remote_data = remote["data"]
        try:
            local_data = read_local()
        except read_errors:
            client.unreadable += 1
            return changed_local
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


class SyncTrash:
    """Keep each item's files together for one pass, still encrypted on disk."""

    def __init__(self, root):
        self.root = Path(root)
        self.folders = {}

    def move_item(self, rel):
        """Move local extras into the same backup, keeping the manifest until last."""
        folder = (self.root / rel).parent
        for child in list(folder.iterdir()):
            if child.name != Path(rel).name:
                self.move(child.relative_to(self.root).as_posix())
        self.move(rel)

    def move(self, rel, *, owner=None):
        source = self.root / rel
        item, _, path = rel.partition("/")
        suffix = ""
        if owner:
            suffix, item, path = item, owner, source.name
        trash = self.root / ".trash"
        if item not in self.folders:
            if trash.is_symlink():
                raise OSError("The trash folder is a symbolic link.")
            trash.mkdir(mode=0o700, exist_ok=True)
            self.folders[item] = Path(tempfile.mkdtemp(prefix=item + "-", dir=trash))
        folder = self.folders[item]
        if suffix:
            folder = folder.with_name(folder.name + suffix)
        target = folder / (path or item)
        target.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        # A project's remaining diagrams can join files moved earlier.
        if target.is_dir() and not source.is_symlink() and source.is_dir():
            for child in list(source.iterdir()):
                self.move(f"{rel}/{child.name}")
            if not _missing(source):
                source.rmdir()
            return
        source.rename(target)
        folder = source.parent
        while folder != self.root:
            try:
                folder.rmdir()
            except OSError:
                break
            folder = folder.parent


def _missing(path):
    """Only a definite absence counts. Path.exists also hides access errors."""
    try:
        path.lstat()
    except FileNotFoundError:
        return True
    return False


_STORE_ID = ".orc-sync-id"


def _store_id(folder):
    path = folder / _STORE_ID
    if folder.is_symlink() or path.is_symlink():
        raise OSError("Cannot identify a symlinked store.")
    try:
        raw = path.read_bytes()
        if len(raw) == 32 and all(c in b"0123456789abcdef" for c in raw):
            return raw.decode("ascii")
    except FileNotFoundError:
        pass
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    identity = secrets.token_hex(16)
    fd, temp = tempfile.mkstemp(dir=folder, prefix=_STORE_ID)
    try:
        with os.fdopen(fd, "wb") as tmp:
            tmp.write(identity.encode("ascii"))
            tmp.flush()
            os.fsync(tmp.fileno())
        os.replace(temp, path)
    finally:
        Path(temp).unlink(missing_ok=True)
    return identity


def _check_stores(root, nested, state, paths):
    # Keep opaque ids and revisions so we can still match remote tombstones.
    ids = state.setdefault("storeIds", {})
    for prefix in ("", *nested):
        folder = root / prefix
        under = [rel for rel in paths if not prefix or rel.startswith(prefix + "/")]
        if not under:
            continue
        tracked = [state["files"][rel] for rel in under if state["files"].get(rel, {}).get("sha")]
        if tracked and _missing(folder) and (not prefix or prefix not in ids):
            # Save the reset before recreating an absent legacy store. If
            # interrupted, its old state must not adopt a newly made empty one.
            for info in tracked:
                info["sha"] = None
            raise OSError("Store missing. Retry after saving its reset.")
        identity = _store_id(folder)
        if ids.get(prefix, identity) != identity:
            for info in tracked:
                info["sha"] = None
        ids[prefix] = identity


def _absent(root, rel):
    # lstat also finds a case-only rename on macOS. Check the actual spelling.
    path = root / rel
    try:
        return path.name not in os.listdir(path.parent)
    except FileNotFoundError:
        return True


def sync_file_tree(
    client: NamespaceClient,
    *,
    list_local,
    read_local,
    write_local,
    delete_local,
    state: dict,
    base_dir: Path | None = None,
    local_root=None,
    nested=(),
    marker=None,
    dependent_owner=None,
    merge_json=None,
    skip=None,
) -> bool:
    """Sync a tree of small files (Markdown, JSON, small images) via Connect.

    ``list_local()`` returns a sorted list of relative POSIX paths.
    ``dependent_owner(rel)`` identifies settings that follow an item's manifest
    but cannot keep the item alive.
    A listed file must be readable. Writes and deletes can return False to defer.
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

    root = Path(local_root) if local_root is not None else None
    tracked_count = sum(info.get("sha") is not None for info in files_state.values())
    try:
        local_paths = set(list_local())
        # Deleted rows have no body. A local copy can recover one even if
        # its sync state disappeared along with the store.
        for rel in local_paths - files_state.keys():
            row = remote_by_opaque.get(client.opaque(rel))
            if row and row["deleted"]:
                remote_by_rel[rel] = row
        paths = local_paths | remote_by_rel.keys() | files_state.keys()
        paths = {rel for rel in paths if not Path(rel).name.startswith(_STORE_ID)}
        if root is not None:
            _check_stores(root, nested, state, paths)
    except OSError:
        client.unreadable += max(1, tracked_count)
        return False

    dependents = {rel: owner for rel in paths if dependent_owner and (owner := dependent_owner(rel))}
    # Resolve content edits first, then manifests, then dependent settings.
    def order(rel):
        return (rel in dependents, bool(marker and rel.endswith("/" + marker)),
                not remote_by_rel.get(rel, {}).get("deleted"), rel)

    live = {rel.partition("/")[0] for rel, row in remote_by_rel.items()
            if marker and rel not in dependents and not row["deleted"] and not rel.endswith("/" + marker)}
    deferred = set()
    deleted_here = set()

    def check_store(rel):
        if root is None:
            return
        prefix = rel.partition("/")[0]
        prefix = prefix if prefix in nested else ""
        if (root / prefix / _STORE_ID).read_bytes() != state["storeIds"][prefix].encode("ascii"):
            raise OSError("Store changed during sync.")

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

    for rel in sorted(paths, key=order):
        # A local-only file is outside the sync, not a local deletion. Leave
        # even a same-named remote file and its tracked revision untouched.
        if skip and skip(rel):
            continue
        remote_entry = remote_by_rel.get(rel)
        # A namespace can also contain sync_json_doc documents. Even if an
        # older client tracked one here, its absence on disk isn't a deletion.
        if remote_entry and remote_entry.get('kind') == 'json':
            files_state.pop(rel, None)
            continue
        item = dependents.get(rel) or rel.partition("/")[0]
        manifest = f"{item}/{marker}" if marker and not item.startswith(".") else None
        if rel in dependents and item in deferred:
            continue
        tracked = files_state.get(rel) or {}
        try:
            local_bytes = None
            unreadable = False
            if rel in local_paths:
                local_bytes = read_local(rel)
                unreadable = local_bytes is None
            elif root is not None:
                present = not _absent(root, rel)
                # A manifest moved by an earlier pass can hide leftover
                # tracked files from the plugin's normal item listing.
                if manifest and manifest in files_state and files_state[manifest].get("sha") is None:
                    if present:
                        local_bytes = read_local(rel)
                        unreadable = local_bytes is None
                else:
                    unreadable = present or bool(manifest and tracked.get("sha")
                                                and not _missing(root / item) and _missing(root / manifest))
        except (OSError, ValueError):
            unreadable = True
        if unreadable:
            client.unreadable += 1
            deferred.add(item)
            continue
        if local_bytes is not None and len(local_bytes) > MAX_RAW_FILE_BYTES:
            continue
        remote_rev = remote_entry["revision"] if remote_entry else 0
        remote_deleted = bool(remote_entry and remote_entry["deleted"])
        remote_bytes = client.decode_bytes(remote_entry) if remote_entry else None

        tracked_rev = int(tracked.get("revision") or 0)
        tracked_sha = tracked.get("sha")
        local_sha = _sha256(local_bytes) if local_bytes is not None else None
        remote_sha = _sha256(remote_bytes) if remote_bytes is not None else None

        if rel in dependents:
            # Absence alone can mean an interrupted pull. Retire settings only
            # after an explicit deletion and if no content restored the item.
            if not files_state.get(manifest, {}).get("sha"):
                tombstone = remote_by_opaque.get(client.opaque(manifest), {}).get("deleted")
                if item not in deleted_here and (not tombstone or item in live):
                    continue
                try:
                    check_store(manifest)
                    check_store(rel)
                    if root is not None and not _missing(root / item):
                        continue
                    if local_bytes is not None:
                        if delete_local(rel) is False:
                            continue
                        changed_local = True
                except OSError:
                    client.unreadable += 1
                    continue
                if remote_bytes is not None:
                    remote_rev = client.delete_path(rel, remote_rev)
                files_state[rel] = {"opaque": client.opaque(rel), "revision": remote_rev, "sha": None}
                _write_base(rel, None)
                continue
        elif manifest and rel != manifest and manifest in files_state:
            # An edit beats deletion of the item in either direction. Forget
            # the manifest baseline so it will follow the edit, even on retry.
            edited_here = (local_sha is not None and local_sha != tracked_sha
                           and (tracked_sha is not None or local_sha != remote_sha))
            incoming = local_sha is None and remote_sha is not None and (not tracked_sha or tracked_rev != remote_rev)
            if ((edited_here and remote_by_rel.get(manifest, {}).get("deleted"))
                    or (incoming and manifest not in local_paths)):
                files_state[manifest]["sha"] = None

        # Case 1: Both absent / deleted.
        if local_bytes is None and remote_bytes is None:
            if tracked:
                files_state[rel] = {"opaque": client.opaque(rel), "revision": remote_rev, "sha": None}
                _write_base(rel, None)
            continue

        # Case 2: Identical content.
        if local_sha is not None and local_sha == remote_sha:
            if tracked_sha == local_sha and tracked_rev == remote_rev:
                continue
            files_state[rel] = {"opaque": client.opaque(rel), "revision": remote_rev, "sha": local_sha}
            _write_base(rel, local_bytes)
            continue

        # Case 3: Remote exists, local missing.
        if local_bytes is None and remote_bytes is not None:
            if rel == manifest and tracked_sha and item in deferred:
                continue
            if tracked_sha is not None and tracked_rev == remote_rev:
                # Deleted locally since last sync, untouched remotely -> propagate deletion.
                try:
                    check_store(rel)
                    new_rev = client.delete_path(rel, remote_rev)
                    if rel == manifest:
                        deleted_here.add(item)
                    files_state[rel] = {"opaque": client.opaque(rel), "revision": new_rev, "sha": None}
                    _write_base(rel, None)
                except Exception:
                    deferred.add(item)
            else:
                # New remote file or updated remotely after local deletion -> pull.
                if write_local(rel, remote_bytes) is False:
                    deferred.add(item)
                    continue
                files_state[rel] = {"opaque": client.opaque(rel), "revision": remote_rev, "sha": remote_sha}
                _write_base(rel, remote_bytes)
                changed_local = True
            continue

        # Case 4: Local exists, remote missing or deleted.
        if local_bytes is not None and remote_bytes is None:
            if remote_deleted and tracked_sha is not None and local_sha == tracked_sha:
                # Deleted remotely and untouched locally -> delete locally.
                if rel == manifest and (item in deferred or item in live):
                    continue
                try:
                    removed = delete_local(rel)
                except OSError:
                    client.unreadable += 1
                    removed = False
                if removed is False:
                    deferred.add(item)
                    continue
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
            if write_local(rel, remote_bytes) is False:
                deferred.add(item)
                continue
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
            base_bytes = _read_base(rel) if tracked_sha else None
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
                if write_local(rel, merged) is False:
                    deferred.add(item)
                    continue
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
                    count = client.unreadable
                    if count:
                        what = "1 file and left it" if count == 1 else f"{count} files and left them"
                        self.last_error[plugin_id] = f"This computer could not read {what} alone."
                    else:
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
