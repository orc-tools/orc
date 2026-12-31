"""Persist and recover agent conversation identifiers."""
import json
import os
import tempfile

import harness_accounts
import headless_session
import run_chat
import run_lifecycle
import stat_cache

_LAUNCH_IDENTITY_KEYS = ("sessionId", "codexThreadId")


def codex_first_turn(meta, run_dir, launch=None):
    """Earliest turn log belonging to the run's current headless epoch."""
    turns = [1]
    if isinstance(meta, dict):
        for key in ("sessionRescue", "compactionHandoff"):
            block = meta.get(key)
            turn = block.get("firstTurn") if isinstance(block, dict) else None
            if isinstance(turn, int) and not isinstance(turn, bool) and turn > 1:
                turns.append(turn)
    if launch is None:
        launch = headless_session.read_launch(run_dir)
    turn = launch.get("firstTurn") if isinstance(launch, dict) else None
    if isinstance(turn, int) and not isinstance(turn, bool) and turn > 1:
        turns.append(turn)
    return max(turns)


def recovery_paused(meta):
    """An unreadable rescue has no safe session to recover, just like a pending one."""
    rescue = meta.get("sessionRescue")
    return rescue is not None and (not isinstance(rescue, dict)
                                   or rescue.get("state") in ("stopping", "preparing", "failed"))


def headless_codex_thread(meta, run_dir):
    """The thread a headless Codex run's own turns started, for a run whose
    launch hook never recorded it, or None. A run queue can interrupt the
    launch turn before that hook runs, and later turns are chat messages it
    ignores. A rescue or compaction handoff's logs count from its first turn,
    and a rescue still swapping sessions has no owner to recover yet."""
    if (meta.get("harness") != "codex" or meta.get("codexThreadId")
            or not headless_session.is_headless(meta)
            or recovery_paused(meta)):
        return None
    return headless_session.codex_thread_id(run_dir, first_turn=codex_first_turn(meta, run_dir))


def _restore_headless_launch(meta, run_dir):
    if recovery_paused(meta):
        return meta
    need_backend = (meta.get("outcome") == "question" and not meta.get("sessionBackend")
                    and not meta.get("herdrPane"))
    need_effort = not meta.get("launchEffort")
    need_model = not meta.get("launchModel")
    harness = meta.get("harness")
    need_account = bool(harness and (not harness_accounts.account_from_meta(meta)
                                     or (harness == "claude" and not meta.get("claudeAccount"))))
    if not (need_backend or need_effort or need_model or need_account):
        return meta
    launch = headless_session.read_launch(run_dir)
    if not launch or launch.get("agent") != meta.get("harness"):
        return meta
    extra_args = launch.get("extraArgs")
    if not isinstance(extra_args, list):
        extra_args = []
    extra = {}
    if need_backend:
        extra["sessionBackend"] = "headless"
    if need_effort:
        effort = run_chat.launch_effort(extra_args)
        if effort:
            extra["launchEffort"] = effort
    if need_model:
        model = run_chat.launch_model(extra_args)
        if model:
            extra["launchModel"] = model
    saved_account = harness_accounts.account_from_launch(launch)
    # Asked last: it lists the login folders, and Amp's answer starts its CLI.
    if need_account and saved_account and harness_accounts.available(harness):
        extra["agentAccount"] = saved_account
        if harness == "claude":
            extra["claudeAccount"] = saved_account
    return {**meta, **extra} if extra else meta


def restore_launch_identity(meta, run_dir):
    """Recover fields lost by a stale metadata writer without replacing ownership."""
    meta = _restore_headless_launch(meta, run_dir)
    meta = _restore_saved_identity(meta, run_dir)
    thread = headless_codex_thread(meta, run_dir)
    return {**meta, "codexThreadId": thread} if thread else meta


def recovered_snapshot(raw, run_dir):
    """``raw`` metadata as every reader sees it, recovered identity included.
    The page and the server's ownership checks share it, so an identity Orc
    recovered from the turn log never reads as a changed session."""
    meta = run_lifecycle.Snapshot(raw)
    meta.update(restore_launch_identity(meta, run_dir))
    return meta


def _restore_saved_identity(meta, run_dir):
    try:
        identity = json.loads(stat_cache.RUN_FILES.read(
            os.path.join(run_dir, ".session-launch.json")))
    except (OSError, ValueError):
        return meta
    if (not isinstance(identity, dict) or identity.get("schemaVersion") != 1
            or identity.get("runId") != os.path.basename(run_dir)
            or identity.get("harness") != meta.get("harness")
            or any(meta.get(key) and identity.get(key)
                   and meta[key] != identity[key]
                   for key in _LAUNCH_IDENTITY_KEYS)):
        return meta
    return {**meta,
            **{key: identity[key] for key in _LAUNCH_IDENTITY_KEYS
               if not meta.get(key) and isinstance(identity.get(key), str)
               and identity[key]}}


def remember_launch_identity(meta, run_dir):
    identity = {"schemaVersion": 1, "runId": os.path.basename(run_dir),
                "harness": meta.get("harness"),
                **{key: meta[key] for key in _LAUNCH_IDENTITY_KEYS if meta.get(key)}}
    temporary = None
    try:
        fd, temporary = tempfile.mkstemp(dir=run_dir, prefix=".session-launch-")
        with os.fdopen(fd, "w") as handle:
            json.dump(identity, handle)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, os.path.join(run_dir, ".session-launch.json"))
        return True
    except OSError:
        return False
    finally:
        if temporary and os.path.exists(temporary):
            os.unlink(temporary)
