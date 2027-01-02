"""Sync the main instructions independently of the local agent files."""
import hashlib
import json
import os
import secrets
import threading

import cloud_worker
import instructions_store as files
import orc_crypto


PATH = "/v1/instructions"
STALE = "Instructions changed. Sync again to review the latest copies."


class InstructionSync:
    def __init__(self, account, home, changed):
        self.changed = changed
        self.account = account
        self.home = home
        self.lock = account.sync.account_lock
        self.transfer = threading.Lock()
        self.reset()

    def reset(self):
        self.generation = object()
        self.pending = None
        self.error = None

    @property
    def scope(self):
        user = self.account.state.get("userId") if self.account.token else None
        return hashlib.sha256(user.encode()).hexdigest() if user else "local"

    def store(self):
        # Leave the first user's path in place, including existing links to
        # main. Later identities get independent files, backups and revisions.
        root = self.account.root
        folder = self.scope
        marker = root / "connect" / "instructions-owner.json"
        try:
            owner = json.loads(marker.read_text())
        except ValueError as exc:
            raise OSError("Cannot verify the local instructions owner.") from exc
        except FileNotFoundError:
            if folder == "local":
                return files.Store(self.home, root)
            histories = marker.parent.glob("settings-*.json")
            other = any(path.stem != "settings-" + folder for path in histories)
            owner = "local" if other else folder
            cloud_worker.write_json(marker, owner)
        return files.Store(self.home, root, folder=None if owner == folder else folder)

    @property
    def state_file(self):
        return self.account.root / "connect" / ("instructions-" + self.scope + ".json")

    def state(self):
        try:
            value = json.loads(self.state_file.read_text())
        except FileNotFoundError:
            return {}
        if (not isinstance(value, dict) or type(value.get("enabled", True)) is not bool
                or type(value.get("revision", 0)) is not int):
            raise ValueError("Could not read instruction sync preferences.")
        return value

    def status(self):
        if not self.account.sync.account():
            return {}
        try:
            enabled = self.state().get("enabled", True)
        except (ValueError, OSError):
            return {"enabled": False, "error": "Could not read instruction sync preferences."}
        pending = self.pending
        return {"enabled": enabled, "review": pending and pending["id"], "error": self.error}

    def switch(self, user, enabled):
        with self.lock:
            if not self.account.sync.account() or user != self.account.state.get("userId") or type(enabled) is not bool:
                raise ValueError("Check the signed-in account and enable Settings sync first.")
            cloud_worker.write_json(self.state_file, dict(self.state(), enabled=enabled))
            self.reset()

    def review(self, identifier):
        with self.lock:
            if not self.pending or self.pending["id"] != identifier or not self.status().get("enabled"):
                raise ValueError(STALE)
            return self.pending

    def sync(self, choice=None, identifier=None):
        # Release the sync and file locks during network I/O. A switch
        # or sign-out invalidates the response even if the user rejoins.
        with self.transfer:
            with self.lock:
                if not self.status().get("enabled"):
                    if choice:
                        raise ValueError(STALE)
                    return
                generation = self.generation
                token = self.account.token
                pending = self.review(identifier) if choice else None
                previous = self.pending
            try:
                for attempt in range(2):
                    try:
                        self.exchange(generation, token, pending, choice)
                        return
                    except ValueError as exc:
                        if getattr(exc, "status", None) != 409 or choice or attempt:
                            raise
            except (OSError, ValueError, files.InstructionsError) as exc:
                with self.lock:
                    if generation is self.generation:
                        self.pending = None
                        self.error = "Instructions could not sync. Check the main copy and try Sync now."
                if choice:
                    raise ValueError(STALE) from exc
            finally:
                if previous is not self.pending:
                    self.changed()

    def exchange(self, generation, token, pending, choice):
        def current():
            return (generation is self.generation and token == self.account.token
                    and self.account.sync.account() and not self.account.stopped)

        with self.lock:
            if not current():
                return
        remote = self.account.call(token, "GET", PATH, None)
        with self.lock:
            if not current():
                return
            if not isinstance(remote, dict) or type(remote.get("revision")) is not int or "body" not in remote:
                raise ValueError(STALE)
            revision, raw_body = remote["revision"], remote["body"]
            enc_key = self.account.encryption_key(strict=True)
            remote_was_plain = False
            if orc_crypto.is_envelope(raw_body):
                expected_kid = raw_body.get("kid")
                if (enc_key is None or (orc_crypto.key_id(enc_key) != expected_kid
                                        and getattr(self.account, "_key_auto_created", False))) \
                        and hasattr(self.account, "try_copy_peer_key"):
                    copied = self.account.try_copy_peer_key(expected_kid=expected_kid)
                    if copied is not None:
                        enc_key = copied
                        self.account._key_auto_created = False
                try:
                    decrypted = orc_crypto.decrypt_json(raw_body, enc_key, "connect:instructions")
                except (orc_crypto.KeyMissingError, orc_crypto.KeyMismatchError) as exc:
                    if hasattr(self.account, "note_key_mismatch") and exc.expected_kid:
                        self.account.note_key_mismatch(exc.expected_kid)
                    raise ValueError(str(exc)) from exc
                if not isinstance(decrypted, dict) or not isinstance(decrypted.get("text"), str):
                    raise ValueError(STALE)
                text = decrypted["text"]
            else:
                text = raw_body
                remote_was_plain = text is not None
            if not (revision == 0 and text is None or revision > 0 and isinstance(text, str)
                    and len(text.encode()) <= files.MAX_BYTES):
                raise ValueError(STALE)
            state = self.state()
            store = self.store()
            if os.path.realpath(store.main_path) != str(store.main_path):
                raise ValueError("Check the link to the main copy.")
            info = store.main_info()
            if info["broken"] or info["exists"] and not info["readable"]:
                raise ValueError("Check the local instructions file.")
            local = info["digest"]
            shared = files.digest_of(text.encode()) if text is not None else None
            base = state.get("digest") if revision >= state.get("revision", 0) else None
            self.error = None
            push = False
            if pending and (pending["revision"] != revision or pending["remote"] != text or
                            pending["digest"] != local):
                raise ValueError(STALE)
            if local != shared:
                linked = any(os.path.realpath(t["path"]) == str(store.main_path) for t in store.discover())
                conflict = local is not None and shared is not None and base not in (local, shared)
                pull = choice == "remote" or (not choice and (local is None or local == base) and shared is not None)
                if pending and pending["linked"] != linked:
                    raise ValueError(STALE)
                if not choice and (conflict or pull and linked):
                    copies = dict(digest=local, revision=revision, local=info["text"], remote=text, linked=linked)
                    if not self.pending or any(self.pending[k] != v for k, v in copies.items()):
                        self.pending = dict(copies, id=secrets.token_hex(16))
                    return
                if pull:
                    store.save_main(text, local, downloaded=True)
                    if not self.pending:
                        self.changed()
                elif local is not None:
                    push = True
                    shared = local
                else:
                    raise ValueError(STALE)
            elif remote_was_plain and enc_key is not None and local is not None:
                # Re-encrypt legacy plaintext instructions once an encryption key is active.
                push = True
            self.pending = None
            file = self.state_file
        if push:
            with self.lock:
                if (not current() or os.path.realpath(store.main_path) != str(store.main_path)
                        or store.main_info()["digest"] != local):
                    raise ValueError(STALE)
            if enc_key is None:
                raise ValueError("Unlock settings sync before sharing instructions.")
            wire_body = orc_crypto.encrypt_json({"text": info["text"]}, enc_key, "connect:instructions")
            saved = self.account.call(token, "PUT", PATH, {"revision": revision, "body": wire_body})
            if not isinstance(saved, dict) or saved.get("revision") != revision + 1:
                raise ValueError(STALE)
            revision += 1
        with self.lock:
            if current() and (state.get("digest"), state.get("revision")) != (shared, revision):
                cloud_worker.write_json(file, dict(state, digest=shared, revision=revision))
