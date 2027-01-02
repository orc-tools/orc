"""Durable local-main merge protocol shared by the viewer and Git helper.

Mutating operations require the repository lock. The viewer supplies its live
metadata adapter and delivery/session probes; the standalone helper uses files
directly and supplies Git facts. Neither caller orders queue/journal writes or
interprets recovery stamps. Queue schema 1 and existing journals stay readable.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import tempfile
import uuid
from typing import Callable

import run_lifecycle
from project_settings import MERGE_SHIP_ACTIONS, PUSH_SHIP_ACTIONS, SETTLE_SHIP_ACTIONS
from state_transitions import RefusedTransition, advance, refuse


def branch_checkout(repo, branch, git):
    result = git(repo, "worktree", "list", "--porcelain", "-z")
    if result.returncode:
        raise ProtocolError("cannot inspect default branch worktrees")
    for record in result.stdout.split("\0\0"):
        fields = dict(field.split(" ", 1) for field in record.split("\0") if " " in field)
        if fields.get("branch") == "refs/heads/" + branch:
            return Path(fields["worktree"]).resolve()
    return None


class ProtocolError(Exception):
    pass


_OPEN_STAGES = {"prepared", "claimed", "resolution-claimed", "git-merged"}
_NO_JOURNAL = "no journal"
MERGE_JOURNAL = {
    _NO_JOURNAL: {"prepare": "prepared"},
    "prepared": {"claim": "claimed", "main-moved": "moved"},
    "claimed": {"record-conflict": "conflicted", "record-git-merge": "git-merged",
                "main-moved": "moved"},
    "conflicted": {
        "adopt-source": "conflicted",
        "claim-resolution": "resolution-claimed",
        "prepare": "prepared",
        "supersede": "superseded",
    },
    "resolution-claimed": {
        "adopt-source": "resolution-claimed",
        "claim-resolution": "resolution-claimed",
        "release-resolution": "conflicted",
        "record-conflict": "conflicted",
        "record-git-merge": "git-merged",
    },
    "git-merged": {"record-git-merge": "git-merged", "finish": "complete"},
    "complete": {},
    # The run branch moved on and took the default branch in: the conflict is
    # gone and its approval with it. Settling archives the journal.
    "superseded": {"supersede": "superseded"},
    # The default branch moved under a merge before anything landed: the claim
    # goes back and the run returns to Ship review. Settling archives it.
    "moved": {"main-moved": "moved"},
}
# Where a superseded conflict journal goes, beside the run's other records.
SUPERSEDED_JOURNALS = "merge-main-superseded"
# {from, to, at, shipAction}: the merge that gave way when the default branch
# moved under it. The Ship bar reads it to offer Retry merge; the next claim
# drops it.
MAIN_MOVED = "mergeMainMoved"
RETRY_SECONDS = 60
# Errors from a merge helper that timed out or failed to run while holding an
# open journal, including the legacy message written before timeouts were split
# out. Until the single automatic recovery retry is spent, these recover on
# their own instead of pinning the queue.
_AUTO_RECOVERABLE_HELPER_ERRORS = (
    "Merge helper did not run",
    "Merge helper timed out",
)
# How long a session may hold a resolution it was sent before it must have
# started working on it. Covers the gap between the paste and its turn starting.
# A resolution whose send never finished skips it: see resolution_send_lost.
RESOLUTION_START_SECONDS = 120
# mergeConflict fields that belong to one claimed resolution turn. The sender
# stamps SENDING before the paste and swaps it for SENT once the session takes
# it, so a stamp left at SENDING by a process that is gone means the steps
# never arrived. LOST marks the resend that follows, for the waiting line.
RESOLUTION_SENDING = "resolutionSendingAt"
RESOLUTION_SENT = "resolutionSentAt"
RESOLUTION_LOST = "resolutionLostAt"
# Why the last resolution gave up (`orc-merge-main --release-resolution`):
# {at, reason, superseded}. The run's Ship bar reads it to offer Close run and
# Remove from queue, and the next claim drops it.
RESOLUTION_RELEASED = "released"
RESOLUTION_TURN_FIELDS = ("resolutionPending", "resolutionRetryAt",
                          RESOLUTION_SENDING, RESOLUTION_SENT, RESOLUTION_LOST,
                          RESOLUTION_RELEASED)


def now():
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def repository_path(repository):
    if not isinstance(repository, (str, Path)) or not str(repository).strip():
        raise ProtocolError("run has no repository identity")
    return Path(repository).expanduser().resolve()


def repository_identity(repository):
    path = str(repository_path(repository))
    home = str(Path.home().resolve())
    if path == home or path.startswith(home + os.sep):
        return "~" + path[len(home):]
    if os.path.exists(path):
        return path
    return re.sub(r"^/(?:Users|home)/[^/]+(?=/|$)", "~",
                  os.path.normpath(os.path.expanduser(str(repository))))


def queue_path(runs, repository):
    digest = hashlib.sha256(str(repository_path(repository)).encode()).hexdigest()[:16]
    return Path(runs) / (".merge-queue-%s.json" % digest)


def lock_path(runs, repository=None):
    valid = isinstance(repository, (str, Path)) and str(repository).strip()
    identity = str(repository_path(repository)) if valid else "unknown"
    digest = hashlib.sha256(identity.encode()).hexdigest()[:16]
    return Path(runs) / (".merge-parent-%s.lock" % digest)


def read_json(path):
    try:
        value = json.loads(Path(path).read_text())
    except (OSError, ValueError) as exc:
        raise ProtocolError("could not read %s: %s" % (path, exc)) from exc
    if not isinstance(value, dict):
        raise ProtocolError("%s must contain a JSON object" % path)
    return value


def write_json(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, temporary = tempfile.mkstemp(prefix=".%s." % path.name, suffix=".tmp",
                                     dir=path.parent)
    try:
        with os.fdopen(fd, "w") as handle:
            json.dump(value, handle, indent=2)
            handle.write("\n")
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, path)
        directory_fd = os.open(path.parent, os.O_RDONLY)
        try:
            os.fsync(directory_fd)
        finally:
            os.close(directory_fd)
    finally:
        try:
            os.unlink(temporary)
        except FileNotFoundError:
            pass


@dataclass(frozen=True)
class Consent:
    push: bool = False
    close: bool = False
    action: str = "merge"
    # Merge and push without the project's Deploy after merge, this once.
    skip_deploy: bool = False

    @property
    def settle(self):
        """Yeet it: settle the run once its push lands."""
        return self.action in SETTLE_SHIP_ACTIONS

    @classmethod
    def from_record(cls, record):
        for field in ("pushAfterMerge", "closePaneAfterMerge", "skipDeploy"):
            if field in record and not isinstance(record[field], bool):
                raise ProtocolError("merge queue delivery consent is invalid")
        action = record.get("shipAction")
        if action is not None and action not in MERGE_SHIP_ACTIONS:
            raise ProtocolError("merge queue delivery consent has an invalid action")
        push = (action in PUSH_SHIP_ACTIONS if action is not None
                else record.get("pushAfterMerge") is True)
        if action is not None and "pushAfterMerge" in record \
                and record["pushAfterMerge"] is not push:
            raise ProtocolError("merge queue delivery consent conflicts with its action")
        close = record.get("closePaneAfterMerge") is True
        if close and not push:
            raise ProtocolError("closing the panel requires merge-and-push consent")
        skip_deploy = record.get("skipDeploy") is True
        if skip_deploy and not push:
            raise ProtocolError("skipping the deploy requires merge-and-push consent")
        return cls(push, close, action or ("merge-and-push" if push else "merge"), skip_deploy)

    @classmethod
    def from_request(cls, payload, project_action=None):
        if "shipAction" in payload and payload["shipAction"] is None:
            raise ProtocolError("invalid merge delivery action; refresh and try again")
        if (payload.get("shipAction") is None
                and payload.get("action") == "enqueue-merge"
                and "pushAfterMerge" not in payload
                and project_action in PUSH_SHIP_ACTIONS):
            raise ProtocolError("merge delivery consent is missing; refresh and confirm the Ship action again")
        try:
            return cls.from_record(payload)
        except ProtocolError as exc:
            raise ProtocolError(str(exc) + "; refresh and try again") from exc

    @classmethod
    def for_enqueue(cls, push=False, close=False, action=None, skip_deploy=False):
        # Preserve the trusted enqueue adapter's historical boolean defaults.
        # Untrusted HTTP requests and durable records use strict parsing above.
        return cls.from_record({"shipAction": action, "pushAfterMerge": push is True,
                                "closePaneAfterMerge": push is True and close is True,
                                "skipDeploy": skip_deploy is True})

    def record(self):
        return {"shipAction": self.action, "pushAfterMerge": self.push,
                "closePaneAfterMerge": self.close,
                **({"skipDeploy": True} if self.skip_deploy else {})}


@dataclass(frozen=True)
class Dispatch:
    state: str
    token: str | None = None
    first_attempt: bool = True


@dataclass(frozen=True)
class DispatchChecks:
    """Live observations. Durable policy and observation order belong here."""
    local_host: str
    final_phase: Callable[[str], bool]
    checkout_wait: Callable[[dict], str | None]
    source_head: Callable[[dict], str | None]
    binding_error: Callable[[str, dict, str | None], str | None]
    blocker: Callable[[str], object]
    session_working: Callable[[str, dict], bool]
    # True while this process is still handing the run its resolution steps.
    resolution_sending: Callable[[str], bool] = lambda run_id: False
    prepared_fix_ready: Callable[[str, dict, dict], bool] = lambda run_id, meta, entry: False


def entry_for(data, run_id):
    for index, entry in enumerate(data["entries"]):
        if entry["runId"] == run_id:
            return index, entry
    return None, None


def _set_error(entry, detail):
    entry["dispatchError"] = detail
    entry["dispatchErrorAt"] = now()


def _clear_error(entry):
    entry.pop("dispatchError", None)
    entry.pop("dispatchErrorAt", None)


def _release(entry):
    entry["claimToken"] = None
    entry["claimedAt"] = None
    entry["recoveryDispatchedAt"] = None


def _claim(entry):
    entry["claimToken"] = uuid.uuid4().hex[:24]
    entry["claimedAt"] = now()
    entry["recoveryDispatchedAt"] = None


def _older_than(stamp, seconds):
    """True once a recorded stamp is that old. Unreadable or future stamps count."""
    if not isinstance(stamp, str):
        return True
    try:
        when = datetime.fromisoformat(stamp.replace("Z", "+00:00"))
    except ValueError:
        return True
    if when.tzinfo is None:
        return True
    age = (datetime.now(timezone.utc) - when).total_seconds()
    return age >= seconds or age < 0


def _error_expired(entry):
    return _older_than(entry.get("dispatchErrorAt"), RETRY_SECONDS)


def _main_conflict(meta):
    return (isinstance(meta.get("mergeConflict"), dict)
            and meta["mergeConflict"].get("target") == "main")


def conflict_resolution_pending(meta):
    return (meta.get("status") == "escalated" and _main_conflict(meta)
            and meta["mergeConflict"].get("resolutionPending") is True)


def resolution_send_lost(meta):
    """The resolution was claimed and its send started, but the session never
    accepted it. Only true once the sending process is known to be gone."""
    return _main_conflict(meta) and isinstance(
        meta["mergeConflict"].get(RESOLUTION_SENDING), str)


def entry_stalled(entry, meta):
    if entry.get("claimToken") or entry.get("checkoutWait"):
        return False
    if entry.get("dispatchError") and not _error_expired(entry):
        return True
    return meta.get("status") == "escalated" and _main_conflict(meta)


def merge_stopped(entry, meta):
    """Whether a merge failed and is not on its way again. Orc resolves a
    conflict it is still working on, and restarts a helper that broke off, by
    itself."""
    if conflict_resolution_pending(meta):
        return False
    error = entry.get("dispatchError")
    if error:
        return not (entry.get("claimToken") and str(error).startswith(_AUTO_RECOVERABLE_HELPER_ERRORS))
    return meta.get("status") == "escalated" and _main_conflict(meta)


class MergeQueue:
    def __init__(self, runs, repository, *, read_run=None, write_run=None):
        self.runs = Path(runs)
        self.repository = repository_path(repository)
        self.identity = repository_identity(repository)
        self.path = queue_path(runs, repository)
        self.read_run = read_run or self._read_run
        self._write_run_adapter = write_run

    def _read_run(self, run_id):
        try:
            return run_lifecycle.Snapshot(read_json(self.runs / run_id / "meta.json"))
        except ProtocolError:
            return {}

    def _write_run(self, run_id, meta):
        if self._write_run_adapter is not None:
            if not self._write_run_adapter(run_id, meta):
                raise ProtocolError("could not save run status")
        else:
            try:
                run_lifecycle.write_meta(self.runs / run_id / "meta.json", meta, caller="merge queue")
            except run_lifecycle.RefusedTransition as exc:
                raise ProtocolError(str(exc)) from exc

    def read(self):
        if not self.path.exists():
            return {"schemaVersion": 1, "repo": self.identity,
                    "nextSequence": 1, "entries": []}
        try:
            data = read_json(self.path)
        except ProtocolError as exc:
            raise ProtocolError("merge queue is malformed") from exc
        return self._validate(data)

    def _validate(self, data):
        entries = data.get("entries")
        if (data.get("schemaVersion") != 1
                or not isinstance(data.get("repo"), str)
                or repository_identity(data["repo"]) != self.identity
                or not isinstance(data.get("nextSequence"), int)
                or data["nextSequence"] < 1 or not isinstance(entries, list)):
            raise ProtocolError("merge queue is malformed")
        seen, sequence = set(), 0
        for entry in entries:
            if (not isinstance(entry, dict)
                    or not isinstance(entry.get("runId"), str)
                    or not isinstance(entry.get("branch"), str) or not entry["branch"]
                    or not isinstance(entry.get("head"), str)
                    or not re.fullmatch(r"[0-9a-fA-F]{40,64}", entry["head"])
                    or not isinstance(entry.get("sequence"), int)
                    or entry["sequence"] <= sequence or entry["runId"] in seen):
                raise ProtocolError("merge queue entries are malformed")
            for field in ("receiptDigest", "authorityDigest"):
                if entry.get(field) is not None and (
                        not isinstance(entry[field], str)
                        or not re.fullmatch(r"[0-9a-f]{64}", entry[field])):
                    raise ProtocolError("merge queue is malformed")
            for field in ("claimToken", "claimedAt", "recoveryDispatchedAt",
                          "dispatchErrorAt", "checkoutWait"):
                if entry.get(field) is not None and not isinstance(entry[field], str):
                    raise ProtocolError("merge queue is malformed")
            # Validate the same frozen consent before either process mutates.
            Consent.from_record(entry)
            seen.add(entry["runId"])
            sequence = entry["sequence"]
        if data["nextSequence"] <= sequence:
            raise ProtocolError("merge queue is malformed")
        return data

    def _save(self, data):
        self._validate(data)
        try:
            write_json(self.path, data)
        except OSError as exc:
            raise ProtocolError("could not save merge queue") from exc

    def consent(self, run_id):
        _, entry = entry_for(self.read(), run_id)
        return Consent.from_record(entry or {})

    def enqueue(self, run_id, branch, head, consent, *, receipt=None, authority=None):
        consent = Consent.from_record(consent.record())
        if not isinstance(branch, str) or not branch.strip():
            raise ProtocolError("run has no branch")
        data = self.read()
        if entry_for(data, run_id)[1] is not None:
            raise ProtocolError("run is already queued")
        data["entries"].append({
            "runId": run_id, "branch": branch.strip(), "head": head,
            "receiptDigest": receipt, "authorityDigest": authority,
            "sequence": data["nextSequence"], "enqueuedAt": now(), "chatConfirmation": True,
            "claimToken": None, "claimedAt": None, "recoveryDispatchedAt": None,
            **consent.record(),
        })
        data["nextSequence"] += 1
        self._save(data)
        return data

    def remove(self, run_id):
        data = self.read()
        index, entry = entry_for(data, run_id)
        if entry is None:
            raise ProtocolError("run is not queued")
        if entry.get("claimToken") or self.read_run(run_id).get("status") == "merging":
            raise ProtocolError("merge has already started")
        del data["entries"][index]
        self._save(data)

    def stalled(self, entry):
        # A claim or a busy checkout always holds FIFO. Only an unclaimed
        # error in cooldown or an escalated main conflict can be passed.
        return entry_stalled(entry, self.read_run(entry["runId"]) or {})

    def _other_active_claim(self, data, run_id):
        # Only one entry may hold a claim. A later entry dispatched past a
        # stalled one keeps its claim until it finishes; a new claim waits for
        # it. A merged entry's claim is spent even before dispatch releases it.
        for entry in data["entries"]:
            if (entry["runId"] != run_id and entry.get("claimToken")
                    and self.read_run(entry["runId"]).get("status") != "merged"):
                return entry["runId"]
        return None

    def _require_free_slot(self, data, run_id):
        blocker = self._other_active_claim(data, run_id)
        if blocker is not None:
            raise ProtocolError("merge blocked by %s" % blocker)

    def _dispatchable(self, data, index):
        if index is None:
            return False
        entry = data["entries"][index]
        if entry.get("claimToken"):
            # An already-claimed entry outranks earlier unclaimed runs (such as
            # one waiting on Git because this claim left a merge open).
            return not any(e.get("claimToken") for e in data["entries"][:index])
        return all(self.stalled(e) for e in data["entries"][:index])

    def _journal(self, run_id):
        path = self.runs / run_id / "merge-main-transaction.json"
        return read_json(path) if path.exists() else None

    def has_unfinished_transaction(self, run_id):
        """Call under the repository lock before replacing run ownership.

        A direct helper has no queue entry. Its journal still owns recovery,
        including the windows before metadata is claimed or after Git applies.
        Unreadable or mismatched journals raise so callers cannot discard them.
        """
        tx = self._journal(run_id)
        if tx is None:
            return False
        meta = self.read_run(run_id)
        if (not tx.get("id") or tx.get("runId") != run_id
                or tx.get("targetPath") != str(self.repository)
                or tx.get("sourceBranch") != meta.get("branch")):
            raise ProtocolError("merge journal no longer matches run metadata")
        stage = tx.get("stage")
        if stage in ("complete", "moved", "superseded"):
            return False
        if stage in _OPEN_STAGES:
            return True
        if stage == "conflicted":
            return not (meta.get("status") == "escalated" and _main_conflict(meta)
                        and not meta.get("mergeMainTransaction"))
        raise ProtocolError("merge journal has an unknown stage")

    def retry(self, run_id):
        data = self.read()
        index, entry = entry_for(data, run_id)
        if not self._dispatchable(data, index) or not entry.get("dispatchError"):
            raise ProtocolError("merge recovery is not retryable")
        if entry.get("claimToken"):
            try:
                tx = self._journal(run_id)
            except ProtocolError as exc:
                raise ProtocolError("merge journal is unavailable") from exc
            # Without a journal under this claim no merge began, and dispatch
            # runs the claim again. Refusing would leave no way out: a claimed
            # run cannot be removed either.
            meta = self.read_run(run_id)
            unstarted = self._claim_unstarted(entry, tx, meta)
            # The claim is saved before the run is marked `merging`.
            if meta.get("status") not in (
                    ("merging", "awaiting-gate") if unstarted else ("merging",)):
                raise ProtocolError("merge recovery is not retryable")
            if not unstarted and (not self._owns_journal(entry, tx) or tx.get("stage") not in _OPEN_STAGES):
                raise ProtocolError("merge journal is not retryable")
            entry["recoveryDispatchedAt"] = None
            if not unstarted and tx["stage"] == "resolution-claimed":
                entry["resolutionRetryApprovedAt"] = now()
        _clear_error(entry)
        self._save(data)
        return data

    @staticmethod
    def _owns_journal(entry, tx):
        return (isinstance(tx, dict) and tx.get("runId") == entry["runId"]
                and tx.get("claimToken") == entry.get("claimToken"))

    def _claim_unstarted(self, entry, tx, meta):
        """True when the merge this claim is for never began: the helper writes
        its journal before it touches Git. A journal that an earlier claim left
        closed says nothing about this one, unless the claim is for resolving
        the conflict in it."""
        return tx is None or (isinstance(tx, dict) and tx.get("runId") == entry["runId"]
                              and isinstance(tx.get("stage"), str) and tx["stage"] not in _OPEN_STAGES
                              and tx.get("claimToken") != entry.get("claimToken")
                              and not self._resolution_unstarted(entry, tx, meta))

    def claim_for_merge(self, run_id, branch, head, token=None, *, reclaim=False):
        data = self.read()
        if not data["entries"]:
            if token is not None:
                raise ProtocolError("claim token supplied for an empty or missing merge queue")
            return None
        index, entry = entry_for(data, run_id)
        if entry is None:
            raise ProtocolError("run is not current merge queue head")
        # The server may have dispatched past stalled entries. Its issued claim
        # remains valid after their cooldown expires; any earlier live claim
        # still prevents a second merge.
        if any(e.get("claimToken") for e in data["entries"][:index]):
            raise ProtocolError("an earlier queued run is already merging")
        if entry["branch"] != branch:
            raise ProtocolError("merge queue branch does not match run metadata")
        if entry["head"] != head:
            raise ProtocolError("merge queue HEAD does not match run checkout")
        if not entry.get("claimToken") and reclaim and token is None:
            self._require_free_slot(data, run_id)
            _claim(entry)
            self._save(data)
        recorded = entry.get("claimToken")
        if not recorded:
            raise ProtocolError("merge queue head has no active claim token")
        if token is not None and token != recorded:
            raise ProtocolError("merge queue claim token does not match")
        return recorded

    def drop_entry(self, run_id):
        """Take a run out of the queue with its consent. A claim it still holds
        is a resolution turn that never started (the run is escalated, so no
        merge of its own runs): it goes with the entry."""
        if not self.path.exists():
            return
        data = self.read()
        index, entry = entry_for(data, run_id)
        if entry is None:
            return
        del data["entries"][index]
        self._save(data)

    def repin_head(self, run_id, old_head, new_head):
        data = self.read()
        _, entry = entry_for(data, run_id)
        if entry is None or entry["head"] == new_head:
            return
        if entry["head"] != old_head:
            raise ProtocolError("merge queue HEAD does not match run checkout")
        entry["head"] = new_head
        self._save(data)

    def _release_owned(self, run_id, token):
        if token is None or not self.path.exists():
            return
        data = self.read()
        _, entry = entry_for(data, run_id)
        if entry is None or entry.get("claimToken") != token:
            raise ProtocolError("merge queue claim changed during conflict release")
        _release(entry)
        self._save(data)

    def request_resolution(self, run_id):
        """Claim the session's resolution turn, before its Git helper runs."""
        meta = self.read_run(run_id)
        if meta.get("status") != "escalated" or not _main_conflict(meta):
            raise ProtocolError("run has no escalated main conflict to resolve")
        data = self.read()
        index, entry = entry_for(data, run_id)
        if data["entries"] and (entry is None or not self._dispatchable(data, index)):
            raise ProtocolError("run is no longer merge queue head")
        claimed = entry is not None and not entry.get("claimToken")
        if claimed:
            self._require_free_slot(data, run_id)
            _claim(entry)
            _clear_error(entry)
            self._save(data)
        for field in RESOLUTION_TURN_FIELDS:
            meta["mergeConflict"].pop(field, None)
        meta["status"] = "merging"
        try:
            self._write_run(run_id, meta)
        except (OSError, ProtocolError):
            if claimed:
                _release(entry)
                self._save(data)
            raise
        return "merging"

    def restore_resolution(self, run_id):
        """Restore a run whose resolution hand-off failed before `--claim-resolution`.

        Escalation first, then release, like `_settle_conflict` and
        `_give_back_resolution`: if saving metadata fails or Orc restarts in
        between, the entry keeps its claim so the unstarted-resolution watchdog
        can still release it instead of stranding the queue in `merging`.
        """
        tx = self._journal(run_id)
        if tx is not None and tx.get("stage") != "conflicted":
            return False
        meta = self.read_run(run_id)
        if meta and (meta.get("status") != "escalated" or "shipClaim" in meta):
            meta["status"] = "escalated"
            meta.pop("shipClaim", None)
            self._write_run(run_id, meta)
        data = self.read()
        _, entry = entry_for(data, run_id)
        if entry and entry.get("claimToken"):
            _release(entry)
            self._save(data)
        return True

    def _wrap_up_owed(self, entry, meta, tx):
        """True when a merged run's helper stopped before the merge was wrapped up.

        A run whose push is only waiting for its batch is on the batch's list,
        and the helper puts it there under the lock the caller holds."""
        if not entry.get("claimToken") or meta.get("status") != "merged":
            return False
        if self._owns_journal(entry, tx) and tx.get("stage") in _OPEN_STAGES:
            return True
        if meta.get("postMergePending") is not True:
            return False
        import origin_sync  # it imports this module
        return not any(item["runId"] == entry["runId"]
                       for batch in origin_sync.all_pending_pushes(self.runs, self.repository)
                       for item in batch["runs"])

    def failed(self, run_id, token, detail, *, recoverable=False):
        data = self.read()
        _, entry = entry_for(data, run_id)
        if entry is None or entry.get("claimToken") != token:
            return
        meta = self.read_run(run_id)
        try:
            tx = self._journal(run_id)
        except ProtocolError:
            tx = {}  # unreadable journal cannot prove that no merge started
        if (recoverable and not entry.get("wrapUpRetriedAt")
                and self._wrap_up_owed(entry, meta, tx)):
            # Landed, but the helper was killed before its push. Dispatch
            # finishes it, once: a push that keeps hanging is the user's.
            _clear_error(entry)
            entry["wrapUpRetriedAt"] = now()
            self._save(data)
            return
        unfinished = (tx is not None and (
            not tx or tx.get("stage") in _OPEN_STAGES
            or (tx.get("stage") == "conflicted" and self._owns_journal(entry, tx))))
        if unfinished:
            # Keep ownership of an interrupted merge. A closed journal from an
            # older claim does not establish that this helper started a merge.
            if (recoverable and tx and tx.get("stage") in _OPEN_STAGES
                    and self._owns_journal(entry, tx)
                    and not entry.get("recoveryDispatchedAt")):
                _clear_error(entry)
                self._save(data)
                return
            _set_error(entry, detail)
            self._save(data)
            return
        # Restore run metadata before releasing the claim: if saving metadata
        # fails or Orc restarts in between, the entry keeps its claim so
        # recovery can finish instead of stranding the queue in `merging`.
        if meta.get("status") == "merging":
            meta["status"] = "escalated" if _main_conflict(meta) else "awaiting-gate"
            self._write_run(run_id, meta)
        _release(entry)
        _set_error(entry, detail)
        self._save(data)

    def dispatch(self, run_id, checks, *, inflight=False):
        data = self.read()
        index, entry = entry_for(data, run_id)
        if not self._dispatchable(data, index):
            return Dispatch("not-head")
        if inflight:
            return Dispatch("dispatched")
        meta = self.read_run(run_id)
        if meta.get("status") == "merged":
            try:
                owed = self._wrap_up_owed(entry, meta, self._journal(run_id))
            except ProtocolError:
                owed = False
            if owed and meta.get("host") == checks.local_host:
                # Its helper died between recording the merge and pushing it.
                # The entry holds the only consent to push, close and settle.
                return Dispatch("dispatched", entry["claimToken"])
            # The selected entry may follow a stalled predecessor.
            del data["entries"][index]
            self._save(data)
            return Dispatch("released")
        try:
            tx = self._journal(run_id)
        except ProtocolError:
            tx = {}  # present but unreadable, never the pre-journal crash window
        if entry.get("claimToken") and self._owns_journal(entry, tx) \
                and tx.get("stage") == "conflicted":
            self._settle_conflict(run_id, meta, tx)
            return Dispatch("pinned")
        if self._owns_journal(entry, tx) and tx.get("stage") == "moved":
            # A crash between the journal and the run left this half settled.
            MergeTransaction(self, run_id).main_moved(meta)
            return Dispatch("released")
        if isinstance(tx, dict) and tx.get("runId") == run_id and tx.get("stage") == "superseded":
            # A crash between writing the superseded journal and archiving it
            # left this half settled: finish retiring it while keeping any
            # fresh queue entry for a newer commit.
            old_head = tx.get("sourceHead")
            old_token = tx.get("claimToken")
            MergeTransaction(self, run_id).supersede(meta, tx.get("supersededBy") or old_head)
            if entry.get("head") == old_head or (
                    old_token is not None and entry.get("claimToken") == old_token):
                return Dispatch("released")
            tx = None
            meta = self.read_run(run_id)
        if self._resolution_unstarted(entry, tx, meta):
            if resolution_send_lost(meta):
                # The steps never reached the session, usually because Orc
                # restarted mid-send. No grace and no spent attempt: once
                # nothing is still sending or working, they go again now.
                if checks.session_working(run_id, meta) or checks.resolution_sending(run_id):
                    return Dispatch("pinned")
                conflict = meta["mergeConflict"]
                conflict.pop(RESOLUTION_SENDING, None)
                conflict.update({"resolutionPending": True, RESOLUTION_LOST: now()})
                self._give_back_resolution(run_id, meta, tx, data, entry, force=True)
                return Dispatch("resolution-unsent")
            if _older_than(entry.get("claimedAt"), RESOLUTION_START_SECONDS) \
                    and not checks.session_working(run_id, meta):
                self._give_back_resolution(run_id, meta, tx, data, entry)
                return Dispatch("resolution-abandoned")
        prepared_conflict = (
            not entry.get("claimToken")
            and meta.get("status") == "escalated"
            and _main_conflict(meta)
            and checks.prepared_fix_ready(run_id, meta, entry)
        )
        if meta.get("status") == "escalated" and isinstance(meta.get("mergeConflict"), dict) and not prepared_conflict:
            return Dispatch("pinned")
        if not entry.get("claimToken") and self._other_active_claim(data, run_id):
            # Another run holds the merge slot, so any Git merge open in the
            # main checkout belongs to it. Never stamp checkoutWait ahead of it.
            if entry.pop("checkoutWait", None):
                self._save(data)
            return Dispatch("pinned")
        ready = (meta.get("host") == checks.local_host
                 and (meta.get("status") == "awaiting-gate" or prepared_conflict)
                 and checks.final_phase(meta.get("phase")))
        if not entry.get("claimToken") and ready:
            wait = checks.checkout_wait(meta)
            if wait:
                if entry.get("checkoutWait") != wait:
                    entry["checkoutWait"] = wait
                    self._save(data)
                return Dispatch("pinned")
            if entry.pop("checkoutWait", None):
                if "default checkout is dirty:" in entry.get("dispatchError", ""):
                    _clear_error(entry)
                self._save(data)
        auto_recover_helper = (
            bool(entry.get("claimToken"))
            and not entry.get("recoveryDispatchedAt")
            and isinstance(entry.get("dispatchError"), str)
            and entry["dispatchError"].startswith(_AUTO_RECOVERABLE_HELPER_ERRORS)
            and isinstance(tx, dict)
            and self._owns_journal(entry, tx)
            and tx.get("stage") in _OPEN_STAGES
        )
        if entry.get("dispatchError") and not auto_recover_helper and (
                entry.get("claimToken") or not _error_expired(entry)):
            return Dispatch("pinned")
        token = entry.get("claimToken")
        resolution = False
        if not token:
            if tx is not None and (not tx or tx.get("stage") in _OPEN_STAGES):
                return Dispatch("pinned")
        else:
            if self._claim_unstarted(entry, tx, meta):
                # The viewer claimed the queue but died before the helper wrote.
                tx = {"stage": "prepared", "runId": run_id, "claimToken": token}
            if (not self._owns_journal(entry, tx) or tx.get("stage") not in _OPEN_STAGES
                    or meta.get("host") != checks.local_host):
                return Dispatch("pinned")
            resolution = tx["stage"] == "resolution-claimed"
            if (resolution and not entry.get("resolutionRetryApprovedAt")
                    and checks.session_working(run_id, meta)):
                return Dispatch("pinned")
            if entry.get("recoveryDispatchedAt"):
                _set_error(entry, "Merge recovery paused after one retry; retry explicitly")
                self._save(data)
                return Dispatch("pinned")
        if checks.blocker(run_id):
            return Dispatch("pinned")
        digest = entry.get("authorityDigest" if meta.get("lifecycleVersion") == 4
                           else "receiptDigest")
        error = checks.binding_error(run_id, meta, digest)
        if error:
            _set_error(entry, error)
            self._save(data)
            return Dispatch("pinned")
        if token:
            # Its session stopped mid-resolution, or its helper died. Nobody
            # else will finish or clear it, so recovery runs without waiting
            # for a person: the helper finishes a committed resolution or
            # clears a partial one. The one automatic try is spent only here,
            # where recovery starts, never on a pass that waited above.
            entry.pop("resolutionRetryApprovedAt", None)
            _clear_error(entry)
            entry["recoveryDispatchedAt"] = now()
            self._save(data)
        if not token:
            if not ready:
                return Dispatch("pinned")
            head = checks.source_head(meta)
            if meta.get("branch") != entry["branch"] or head is None or head != entry["head"]:
                _set_error(entry, "Queued branch or HEAD changed; remove and add again")
                self._save(data)
                return Dispatch("pinned")
            try:
                self._require_free_slot(data, run_id)
            except ProtocolError:
                return Dispatch("pinned")
            _claim(entry)
            token = entry["claimToken"]
            _clear_error(entry)
            self._save(data)
            if prepared_conflict and isinstance(meta.get("mergeConflict"), dict):
                meta["mergeConflict"].pop("resolutionPending", None)
                meta["mergeConflict"].pop("resolutionMode", None)
            meta["status"] = "merging"
            try:
                self._write_run(run_id, meta)
            except (OSError, ProtocolError):
                _release(entry)
                _set_error(entry, "Could not claim run metadata")
                self._save(data)
                return Dispatch("pinned")
        return Dispatch("dispatched", token, not resolution)

    def _give_back_resolution(self, run_id, meta, tx, data, entry, *, force=False):
        """Escalation first, then release, like _settle_conflict: a crash
        between them lands here again on the next tick. The marker is rebuilt
        from the journal because a session that reopened its gate instead of
        resolving has usually deleted it."""
        if force or meta.get("status") != "escalated" or not _main_conflict(meta):
            meta["status"] = "escalated"
            if not _main_conflict(meta):
                meta["mergeConflict"] = {
                    "target": "main",
                    "detail": tx.get("failure") or "merge conflicted"}
            meta.pop("mergeMainTransaction", None)
            self._write_run(run_id, meta)
        _release(entry)
        self._save(data)

    @staticmethod
    def _resolution_unstarted(entry, tx, meta):
        """A session was sent the resolution and holds the merge slot for it,
        but never ran `--claim-resolution`: the journal still shows the
        conflict under the claim that found it.

        The run's own status does not decide this. A session that resolved the
        conflict in its run branch and reopened its gate leaves the run at
        `awaiting-gate` with no conflict marker, and the slot stays claimed.
        Only `merging` without a marker is left alone: that is a fresh merge
        whose helper has not written its journal yet."""
        status = meta.get("status")
        abandoned = (status in ("escalated", "awaiting-gate", "running")
                     or status == "merging" and _main_conflict(meta))
        return (bool(entry.get("claimToken")) and abandoned
                and isinstance(tx, dict) and tx.get("stage") == "conflicted"
                and tx.get("claimToken") != entry.get("claimToken"))

    def _settle_conflict(self, run_id, meta, tx, released=None):
        """Journal first, then escalation, then release. Safe after every write."""
        attempt = MergeTransaction(self, run_id)
        attempt._require_phase(meta)
        if meta.get("status") == "merging":
            attempt._require_claim(meta)
            meta["status"] = "escalated"
            if not _main_conflict(meta):
                meta["mergeConflict"] = {
                    "target": "main", "detail": tx.get("failure") or "merge conflicted"}
            elif released is None and tx.get("failure"):
                meta["mergeConflict"]["detail"] = tx["failure"]
            if released is None and tx.get("claimToken") is not None:
                # The fix is owed from the moment the conflict is recorded,
                # not once orc-ui has read the helper's exit code: an
                # orc-ui that restarts in between still finds it pending.
                # A merge outside the queue has no claim and nobody to send it.
                meta["mergeConflict"].pop("resolutionMode", None)
                meta["mergeConflict"]["resolutionPending"] = True
            if released is not None:
                meta["mergeConflict"][RESOLUTION_RELEASED] = released
            meta.pop("mergeMainTransaction", None)
            self._write_run(run_id, meta)
        if (meta.get("status") != "escalated" or not _main_conflict(meta)
                or meta.get("mergeMainTransaction")):
            raise ProtocolError("conflict journal does not match run metadata")
        self._release_owned(run_id, tx.get("claimToken"))


def _checkpoint(name):
    # Real-process fault injection used by the existing merge-helper tests.
    if os.environ.get("ORC_TEST_MERGE_MAIN_CRASH_AFTER_" + name) == "true":
        raise ProtocolError("injected crash after " + name.lower().replace("_", " "))


class MergeTransaction:
    """The helper's durable attempt. Git facts enter; transitions stay inside."""
    def __init__(self, queue, run_id):
        self.queue = queue
        self.run_id = run_id
        self.path = queue.runs / run_id / "merge-main-transaction.json"
        self._record = queue._journal(run_id)

    @property
    def source_head(self):
        return self._record["sourceHead"]

    @property
    def target_head(self):
        return self._record["targetHead"]

    @property
    def open(self):
        return self._record is not None and self._record.get("stage") in _OPEN_STAGES

    @property
    def resolving(self):
        return self._record is not None and self._record.get("stage") == "resolution-claimed"

    @property
    def stage(self):
        return None if self._record is None else self._record.get("stage")

    @property
    def claim_token(self):
        return None if self._record is None else self._record.get("claimToken")

    @property
    def moved(self):
        return self.stage == "moved"

    def terminal(self, meta):
        return (meta.get("phase") == "done" and meta.get("status") == "merged"
                and (self._record is None or self._record.get("stage") == "complete"))

    def _next_stage(self, event):
        # The caller holds the repository lock across the journal and Git work.
        current = self.queue._journal(self.run_id)
        before = _NO_JOURNAL if current is None else current.get("stage")
        context = dict(machine="merge journal", owner=self.run_id, caller="MergeTransaction")
        try:
            if current != self._record:
                refuse(**context, before=before, event=f"{event} with stale journal")
            if current is not None and before == _NO_JOURNAL:
                refuse(**context, before=before, event=event)
            return advance(MERGE_JOURNAL, before, event, **context)
        except RefusedTransition as exc:
            raise ProtocolError(str(exc)) from exc

    def _save(self, event, **changes):
        stage = self._next_stage(event)
        record = {} if event == "prepare" else self._record.copy()
        record.update(changes, stage=stage)
        write_json(self.path, record)
        self._record = record

    def _marker(self, stage):
        tx = self._record
        return {key: tx.get(key) for key in (
            "id", "runId", "sourceBranch", "sourceHead", "targetBranch", "targetHead",
            "targetPath", "claimToken", "startedAt")} | {"stage": stage}

    def _marker_matches(self, meta, stage):
        marker = meta.get("mergeMainTransaction")
        return (isinstance(marker, dict) and bool(self._record.get("id"))
                and marker.get("id") == self._record.get("id")
                and marker.get("stage") == stage)

    def _completed_metadata(self, meta):
        return (self._record.get("stage") == "git-merged"
                and meta.get("phase") == "done" and meta.get("status") == "merged"
                and self._marker_matches(meta, "complete"))

    def _require_phase(self, meta):
        tx = self._record
        if (tx.get("runId") != self.run_id or meta.get("runId") not in (None, self.run_id)
                or tx.get("sourceBranch") != meta.get("branch")
                or tx.get("targetPath") != str(self.queue.repository)
                or repository_path(meta.get("mainRepoPath")) != self.queue.repository):
            raise ProtocolError("unfinished merge transaction no longer matches run metadata")
        phase = self._record.get("originalMeta", {}).get("phase")
        if (phase not in ("present", "recap", *run_lifecycle.SHIP_GATE_PHASES) or meta.get("phase") != phase) \
                and not self._completed_metadata(meta):
            raise ProtocolError("run phase does not match unfinished merge transaction")

    def _require_claim(self, meta):
        self._require_phase(meta)
        if not (meta.get("status") == "merging" and (
                self._marker_matches(meta, "claimed")
                or self._marker_matches(meta, "resolution-claimed"))) \
                and not self._completed_metadata(meta):
            raise ProtocolError("run metadata does not match active merge transaction")

    def _validate_identity(self, source_branch, source_head, target_branch, *, conflict=False):
        tx = self._record
        label = "conflicted merge journal" if conflict else "unfinished merge transaction"
        if (tx.get("runId") != self.run_id or tx.get("sourceBranch") != source_branch
                or tx.get("targetBranch") != target_branch
                or tx.get("targetPath") != str(self.queue.repository)):
            raise ProtocolError(label + " no longer matches run metadata")
        if tx.get("sourceHead") != source_head:
            raise ProtocolError("source HEAD changed " + (
                "since merge conflict" if conflict else "during unfinished transaction"))

    def begin(self, meta, source_branch, source_head, target_branch, target_head,
              contained, token=None):
        if self.superseded:
            # A crash left a retired conflict's journal behind: archive it.
            self.supersede(meta, source_head)
        if self.open:
            self._require_phase(meta)
        else:
            self._next_stage("prepare")
            if self._record is not None:
                settled_conflict = (
                    self._record.get("stage") == "conflicted"
                    and not meta.get("mergeMainTransaction")
                    and meta.get("status") == "merging"
                    and _main_conflict(meta)
                )
                if settled_conflict:
                    self._require_phase(meta)
                else:
                    self._require_claim(meta)
        direct_resolution = self.resolving and self._record.get("claimToken") is None
        recorded = None if direct_resolution else self.queue.claim_for_merge(
            self.run_id, source_branch, source_head, token,
            reclaim=meta.get("status") == "merging" and _main_conflict(meta))
        if self.open:
            self._validate_identity(source_branch, source_head, target_branch)
            tx = self._record
            if tx.get("claimToken") != recorded:
                raise ProtocolError("unfinished transaction claim token no longer matches queue")
            stage = tx["stage"]
            if stage == "prepared":
                original = tx.get("originalMeta", {})
                original_matches = (meta.get("status") == original.get("status")
                                    and meta.get("phase") == original.get("phase")
                                    and not meta.get("mergeMainTransaction"))
                # A crash can follow the metadata claim but precede its journal
                # stamp, including direct merges whose original status was idle.
                already_claimed = (meta.get("status") == "merging"
                                   and self._marker_matches(meta, "claimed"))
                if not (original_matches or already_claimed):
                    raise ProtocolError("run metadata does not match prepared transaction")
                self._claim_metadata(meta)
            elif stage == "claimed" and (
                    meta.get("status") != "merging" or not self._marker_matches(meta, "claimed")):
                raise ProtocolError("run metadata does not match claimed transaction")
            elif stage == "resolution-claimed" and (
                    meta.get("status") != "merging" or not self._marker_matches(meta, stage)):
                raise ProtocolError("run metadata does not match resolution claim")
            elif stage == "git-merged":
                claimed = (meta.get("status") == "merging" and (
                    self._marker_matches(meta, "claimed")
                    or self._marker_matches(meta, "resolution-claimed")))
                complete = (meta.get("status") == "merged" and meta.get("phase") == "done"
                            and self._marker_matches(meta, "complete"))
                if not (claimed or complete):
                    raise ProtocolError("run metadata does not match git-merged transaction")
            if not contained and target_head != tx.get("targetHead"):
                raise ProtocolError("default HEAD changed during unfinished transaction")
        else:
            if (meta.get("phase") not in ("present", "recap", *run_lifecycle.SHIP_GATE_PHASES)
                    or meta.get("status") not in ("awaiting-gate", "merging")):
                raise ProtocolError("run must be idle at its final gate or claimed for merging")
            self._save(
                "prepare", id=str(uuid.uuid4()), runId=self.run_id,
                sourceBranch=source_branch, sourceHead=source_head,
                targetBranch=target_branch, targetHead=target_head,
                targetPath=str(self.queue.repository), claimToken=recorded, startedAt=now(),
                originalMeta={"status": meta.get("status"), "phase": meta.get("phase")},
            )
            _checkpoint("PREPARE")
            self._claim_metadata(meta)
        _checkpoint("CLAIM")

    def _claim_metadata(self, meta):
        self._next_stage("claim")
        if not isinstance(meta, run_lifecycle.Snapshot):
            meta = run_lifecycle.Snapshot(meta)
        meta.pop(MAIN_MOVED, None)
        meta["status"] = "merging"
        meta["mergeMainTransaction"] = self._marker("claimed")
        self.queue._write_run(self.run_id, meta)
        _checkpoint("METADATA_CLAIM")
        self._save("claim")

    def conflicted(self, detail):
        self._next_stage("record-conflict")
        self._require_claim(self.queue.read_run(self.run_id))
        self._save("record-conflict", failure=detail, finishedAt=now())
        _checkpoint("CONFLICT_JOURNAL")
        self.queue._settle_conflict(self.run_id, self.queue.read_run(self.run_id), self._record)

    def git_merged(self, warning=None):
        changes = {"gitHookStderr": warning[-8192:]} if warning else {}
        self._save("record-git-merge", **changes)
        _checkpoint("GIT")

    def finish(self, merge_head, *, background=False, post_merge=False, desktop_update=None,
               release_version=None):
        self._next_stage("finish")
        meta = self.queue.read_run(self.run_id)
        self._require_claim(meta)
        merged_at = (self._record.get("mergedAt")
                     or (meta.get("mergedAt") if self._completed_metadata(meta) else None)
                     or now())
        marker = self._marker("complete")
        if self._completed_metadata(meta):
            marker = meta["mergeMainTransaction"]
        elif background:
            _, entry = entry_for(self.queue.read(), self.run_id)
            if entry and entry.get("chatConfirmation") is True:
                marker["chatConfirmation"] = True
        meta.update(phase="done", status="merged", mergeCommit=merge_head,
                    mergedAt=merged_at, mergeMainTransaction=marker)
        meta.pop("mergeConflict", None)
        if post_merge:
            meta["postMergePending"] = True
        if desktop_update is not None:
            meta["desktopUpdate"] = desktop_update
        if release_version:
            meta["releaseVersion"] = release_version
        if self._record.get("gitHookStderr"):
            meta["mergeHookWarning"] = self._record["gitHookStderr"]
        self.queue._write_run(self.run_id, meta)
        _checkpoint("COMPLETE_METADATA")
        self._save("finish", mergedAt=merged_at)

    def require_resolution(self, meta):
        if not _main_conflict(meta):
            raise ProtocolError("run has no escalated main conflict to resolve")
        if self._record is None or self._record.get("stage") not in ("conflicted", "resolution-claimed"):
            raise ProtocolError("run has no conflicted merge journal to resolve")
        self._require_phase(meta)
        if meta.get("status") not in ("escalated", "merging"):
            raise ProtocolError("run must hold an escalated main conflict to resolve")
        if self.resolving and meta.get("status") == "merging" \
                and not self._marker_matches(meta, "resolution-claimed"):
            raise ProtocolError("resolution claim does not match run metadata")
        if meta.get("status") == "escalated" and meta.get("mergeMainTransaction"):
            raise ProtocolError("conflict journal does not match run metadata")
        if (not self.resolving and meta.get("mergeMainTransaction")
                and not (self._marker_matches(meta, "claimed")
                         or self._marker_matches(meta, "resolution-claimed"))):
            raise ProtocolError("conflict journal does not match run metadata")

    def adopt_source(self, meta, source_head):
        """Follow a branch that only merged the default branch in to resolve.

        The caller proves that from Git. Queue first, journal second: a crash
        between them leaves a queue entry this method accepts on the rerun."""
        self.require_resolution(meta)
        tx = self._record
        old = tx["sourceHead"]
        if old == source_head:
            return
        self._next_stage("adopt-source")
        self.queue.repin_head(self.run_id, old, source_head)
        self._save("adopt-source", sourceHead=source_head,
                   adoptedSourceHeads=[*tx.get("adoptedSourceHeads", []), old])

    @property
    def superseded(self):
        return self._record is not None and self._record.get("stage") == "superseded"

    def supersede(self, meta, source_head):
        """Retire a conflict the run branch has since moved past.

        The caller proves from Git that the branch contains the default branch
        (or already landed on it). The approval that hit the conflict belonged
        to the old commit, so its queue place goes too, and the run returns to
        its Ship stop for a fresh one. Journal first, then the queue, then the
        run, then the archive: a rerun after a crash at any point finishes it.
        """
        if not self.superseded:
            self.require_resolution(meta)
            if self.resolving or meta.get("status") != "escalated":
                raise ProtocolError("a conflict resolution is under way; "
                                    "finish or release it first")
            if self._record["sourceHead"] == source_head:
                raise ProtocolError("run branch has not moved since the merge conflict")
            # Queue first: a retired journal must never sit beside a held slot.
            self.queue.drop_entry(self.run_id)
            self._next_stage("supersede")
            self._save("supersede", supersededAt=now(), supersededBy=source_head)
        data = self.queue.read()
        _, entry = entry_for(data, self.run_id)
        if entry is not None and (
                entry.get("head") == self._record.get("sourceHead")
                or (self._record.get("claimToken") is not None
                    and entry.get("claimToken") == self._record.get("claimToken"))):
            self.queue.drop_entry(self.run_id)
        if _main_conflict(meta) or meta.get("mergeMainTransaction"):
            if not isinstance(meta, run_lifecycle.Snapshot):
                meta = run_lifecycle.Snapshot(meta)
            for key in ("mergeConflict", "mergeMainTransaction", "escalation"):
                meta.pop(key, None)
            if meta.get("phase") in run_lifecycle.SHIP_GATE_PHASES:
                meta["phase"] = run_lifecycle.SHIP_REVIEW
            meta["status"] = "awaiting-gate"
            self.queue._write_run(self.run_id, meta)
        archive = self.path.parent / SUPERSEDED_JOURNALS
        archive.mkdir(exist_ok=True)
        os.replace(self.path, archive / ("%s.json" % self._record.get("id", "journal")))
        self._record = None

    def main_moved(self, meta, current_head=None):
        """Give way to a default branch that moved before this merge landed.

        The caller holds the repository lock, has put the default checkout
        back on the branch's real head and proves from Git that the run branch
        is not in it. Nothing landed, so the claim goes back, the run returns
        to Ship review with a Retry merge, and the next run in the queue goes.
        Journal first, then the queue, then the run, then the archive: a rerun
        after a crash at any point, by the helper or the queue, finishes it.
        """
        if not self.moved:
            if self.stage not in ("prepared", "claimed"):
                raise ProtocolError("only a merge that has not landed can give way "
                                    "to a moved default branch")
            if not current_head or current_head == self._record.get("targetHead"):
                raise ProtocolError("default HEAD has not moved")
            _, entry = entry_for(self.queue.read(), self.run_id)
            ship_action = entry.get("shipAction") if entry else None
            self._save("main-moved", movedTo=current_head, movedAt=now(),
                       shipAction=ship_action,
                       skipDeploy=bool(entry and entry.get("skipDeploy")))
            _checkpoint("MOVED_JOURNAL")
        tx = self._record
        data = self.queue.read()
        _, entry = entry_for(data, self.run_id)
        if entry is not None and (entry.get("claimToken") is None
                                  or entry.get("claimToken") == tx.get("claimToken")):
            self.queue.drop_entry(self.run_id)
        if not isinstance(meta, run_lifecycle.Snapshot):
            meta = run_lifecycle.Snapshot(meta)
        marker = meta.get("mergeMainTransaction")
        if meta.get("status") == "merging" or (
                isinstance(marker, dict) and marker.get("id") == tx.get("id")):
            meta.pop("mergeMainTransaction", None)
            meta.pop("escalation", None)
            if meta.get("phase") in run_lifecycle.SHIP_GATE_PHASES:
                meta["phase"] = run_lifecycle.SHIP_REVIEW
            meta["status"] = "awaiting-gate"
            meta[MAIN_MOVED] = {"from": tx.get("targetHead"), "to": tx.get("movedTo"),
                                "branch": tx.get("targetBranch"),
                                "at": tx.get("movedAt"), "shipAction": tx.get("shipAction"),
                                **({"skipDeploy": True} if tx.get("skipDeploy") else {})}
            self.queue._write_run(self.run_id, meta)
        archive = self.path.parent / SUPERSEDED_JOURNALS
        archive.mkdir(exist_ok=True)
        os.replace(self.path, archive / ("%s.json" % tx.get("id", "journal")))
        self._record = None

    def resolution(self, meta, source_branch, source_head, target_branch, target_head,
                   *, release=False, target_advanced=False, reason="", superseded=False):
        self.require_resolution(meta)
        tx = self._record
        self._validate_identity(source_branch, source_head, target_branch, conflict=True)
        if release:
            if (not self.resolving or meta.get("status") != "merging"
                    or not self._marker_matches(meta, "resolution-claimed")):
                raise ProtocolError("run has no active conflict-resolution claim")
        elif meta.get("status") not in ("escalated", "merging"):
            raise ProtocolError("run must hold an escalated main conflict to resolve")
        elif (self.resolving and meta.get("status") == "merging"
              and not self._marker_matches(meta, "resolution-claimed")):
            raise ProtocolError("resolution claim does not match run metadata")
        event = "release-resolution" if release else "claim-resolution"
        self._next_stage(event)
        if not isinstance(meta, run_lifecycle.Snapshot):
            meta = run_lifecycle.Snapshot(meta)
        repinned_from = None
        if target_head != tx.get("targetHead"):
            # Later queued runs merge while a conflict waits for its session.
            # The resolution redoes the merge on today's default branch, so a
            # claim follows it forward; a release must restore it exactly.
            if release or not target_advanced:
                raise ProtocolError("default HEAD changed " + (
                    "during conflict resolution" if release else "since merge conflict"))
            repinned_from = tx.get("targetHead")
        recorded = None
        if tx.get("claimToken") is not None:
            recorded = self.queue.claim_for_merge(
                self.run_id, source_branch, source_head,
                tx["claimToken"] if release else None, reclaim=not release)
            if recorded is None:
                raise ProtocolError("queued merge conflict is no longer current queue head")
        if self.resolving and tx.get("claimToken") != recorded:
            raise ProtocolError("resolution claim token no longer matches queue")
        if release:
            released_at = now()
            self._save(event, resolutionReleasedAt=released_at)
            self.queue._settle_conflict(self.run_id, meta, self._record, released={
                "at": released_at, "reason": " ".join(str(reason or "").split())[:500],
                "superseded": superseded is True})
        else:
            changes = {
                "claimToken": recorded,
                "resolutionClaimedAt": tx.get("resolutionClaimedAt") or now(),
            }
            if repinned_from is not None:
                changes.update(targetHead=target_head,
                               repinnedTargetHeads=[*tx.get("repinnedTargetHeads", []), repinned_from])
            self._save(event, **changes)
            meta["status"] = "merging"
            if _main_conflict(meta):
                meta["mergeConflict"].pop(RESOLUTION_RELEASED, None)
            meta["mergeMainTransaction"] = self._marker("resolution-claimed")
            self.queue._write_run(self.run_id, meta)
        return self
