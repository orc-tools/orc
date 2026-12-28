"""Acceptance only confirms process start;
it does not confirm that the agent read or processed the prompt.
"""
import contextlib
from dataclasses import dataclass
import json
import os
from pathlib import Path
import re
import signal
import subprocess
from typing import Literal

import claude_warm_worker
import compaction_handoff
import harness_accounts
import harness_context
import harnesses
import headless_session
import permission_modes
import phase_routing
import power_mode
import run_chat
import run_diff
import run_lifecycle
import run_rescue
import run_session
import session_identity


# Matches the chat's "Shell command" bubble: `!!` and a lone `!` stay prose.
SHELL_COMMAND = re.compile(r"!(?!!)\s*(\S[\s\S]*)")
SHELL_TIMEOUT_SECONDS = 120
SHELL_OUTPUT_LIMIT = 30000
# The release this daemon runs from: this file sits in its ui/.
RUNTIME_ROOT = os.path.dirname(os.path.dirname(os.path.realpath(__file__)))


def current_release_args(extra_args):
    """A saved launch embeds the release it started from, such as the
    orc-orchestrator path in an MCP config, and every later turn reuses it.
    Pointing those at the running release means an old run never needs an old
    release kept around, so installs can prune them.

    A preview or dev viewer runs from a checkout whose code is unreviewed and
    whose worktree can be torn down under the run, so it points them at the
    release runtime/current names instead, and leaves them as saved when there
    is none. A checkout path is never written in."""
    runtime = os.path.join(os.path.expanduser("~"), ".orc", "runtime")
    releases = os.path.join(runtime, "releases")
    root = RUNTIME_ROOT
    if os.path.dirname(root) != os.path.realpath(releases):
        root = os.path.realpath(os.path.join(runtime, "current"))
        if os.path.dirname(root) != os.path.realpath(releases) or not os.path.isdir(root):
            return list(extra_args)
    prefix = re.compile(re.escape(releases) + r"/[^/\s\"']+/")
    root = root.rstrip("/") + "/"
    return [prefix.sub(lambda _match: root, arg) for arg in extra_args]


@dataclass(frozen=True)
class Delivery:
    certainty: Literal["accepted", "definitely_unsent", "uncertain"]
    error: tuple[int, str] | None = None
    busy: bool = False


def submit(run_dir: str | os.PathLike[str], text: str, *, on_exit=None) -> Delivery:
    """Start the run's next turn with the user's ``text``."""
    with headless_session.control_lock(os.fspath(run_dir)):
        return _submit(run_dir, text, user_turn=True, on_exit=on_exit)


def submit_from_orc(run_dir: str | os.PathLike[str], text: str, *, on_exit=None, phase: str | None = None) -> Delivery:
    """Start the run's next turn with text Orc wrote on its own, such as a
    Ship gate reminder. It carries on the user's last turn, so "Since last
    turn" keeps that turn's baseline."""
    with headless_session.control_lock(os.fspath(run_dir)):
        return _submit(run_dir, text, user_turn=False, on_exit=on_exit, phase=phase)


def _stale_handoff_codex_thread(run_dir: str, meta: dict, launch: dict) -> bool:
    """Whether ``meta['codexThreadId']`` came from before an active compaction handoff."""
    thread_id = meta.get("codexThreadId")
    handoff = meta.get("compactionHandoff")
    if not isinstance(thread_id, str) or not thread_id:
        return False
    if not isinstance(handoff, dict) or not handoff.get("pending"):
        return False
    first_turn = session_identity.codex_first_turn(meta, run_dir, launch=launch)
    if first_turn <= 1:
        return False
    if headless_session.codex_thread_id(run_dir, first_turn=first_turn) is not None:
        return False
    launch_identity_path = os.path.join(run_dir, ".session-launch.json")
    try:
        identity = json.loads(Path(launch_identity_path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        identity = None
    if isinstance(identity, dict) and identity.get("codexThreadId") == thread_id:
        return False
    return True


def _clear_stale_handoff_codex_thread(run_dir: str, launch: dict) -> None:
    meta_path = Path(run_dir) / "meta.json"
    try:
        disk_meta = run_lifecycle.Snapshot(json.loads(meta_path.read_text(encoding="utf-8")))
    except (OSError, ValueError):
        return
    changed = disk_meta.pop("codexThreadId", None) is not None
    handoff = disk_meta.get("compactionHandoff")
    first_turn = session_identity.codex_first_turn(disk_meta, run_dir, launch=launch)
    if isinstance(handoff, dict) and first_turn > 1 and handoff.get("firstTurn") != first_turn:
        disk_meta["compactionHandoff"] = {**handoff, "firstTurn": first_turn}
        changed = True
    if not changed:
        return
    with contextlib.suppress(OSError, ValueError):
        run_lifecycle.write_meta(meta_path, disk_meta, caller="compaction handoff recovery")
        session_identity.remember_launch_identity(disk_meta, run_dir)


def _rescue_checkpoint_superseded(rescue: dict, handoff: dict | None, last: dict | None = None) -> bool:
    """Prefer recorded order when a rescue and a rotation share a first turn."""
    if not isinstance(handoff, dict) or not handoff.get("path"):
        return False
    if isinstance(last, dict) and last.get("token"):
        if (last.get("state") == "handoff" and last["token"] == handoff.get("token")
                and last.get("handoff") == handoff["path"]):
            return True
        if last.get("state") == "superseded" and last["token"] == rescue.get("token"):
            return False
    # Older runs may lack a matching history entry.
    rescue_turn = rescue.get("firstTurn")
    handoff_turn = handoff.get("firstTurn")
    if (isinstance(handoff_turn, int) and not isinstance(handoff_turn, bool)
            and isinstance(rescue_turn, int) and not isinstance(rescue_turn, bool)):
        return handoff_turn > rescue_turn
    rescue_at = compaction_handoff._parse_ts(rescue.get("startedAt"))
    handoff_at = compaction_handoff._parse_ts(handoff.get("createdAt"))
    return bool(rescue_at is not None and handoff_at is not None and handoff_at > rescue_at)


def _fresh_checkpoints(root: Path, meta: dict):
    """Validate the newest checkpoint before running a shell command."""
    rescue = meta.get("sessionRescue") or {}
    checkpoint = rescue.get("checkpoint")
    handoff = meta.get("compactionHandoff")
    history = meta.get("sessionHistory")
    last = history[-1] if isinstance(history, list) and history else None
    rotated = _rescue_checkpoint_superseded(rescue, handoff, last)
    if checkpoint and not rotated:
        candidate = (root / str(checkpoint)).resolve()
        if not candidate.is_relative_to(root / "rescues") or not candidate.is_file():
            raise run_rescue.RescueError("The rescue checkpoint is unavailable.")
        run_rescue.validate_checkpoint(candidate)
        return candidate, None
    if isinstance(handoff, dict) and handoff.get("path"):
        candidate = (root / str(handoff["path"])).resolve()
        if candidate.is_relative_to(root / compaction_handoff.HANDOFFS_DIR) and candidate.is_file():
            try:
                record = compaction_handoff.validate_handoff(candidate)
            except compaction_handoff.HandoffError:
                pass
            else:
                if record.get("runId") == root.name and record.get("token") == handoff.get("token"):
                    return None, candidate
    if rotated:
        raise run_rescue.RescueError("The latest handoff checkpoint is missing or invalid.")
    return None, None


def _submit(run_dir: str | os.PathLike[str], text: str, *, user_turn: bool, on_exit=None,
            phase: str | None = None) -> Delivery:
    run_dir = os.path.normpath(os.fspath(run_dir))
    run_id = os.path.basename(run_dir)
    meta = run_session.RunSessions(os.path.dirname(run_dir)).read(run_id).meta
    launch = headless_session.read_launch(run_dir)
    rescue = meta.get("sessionRescue") or {}
    if rescue.get("state") in ("stopping", "preparing", "failed"):
        return Delivery("definitely_unsent", (409, "session rescue needs attention in Run settings before sending"))
    if not headless_session.is_headless(meta) or not launch:
        return Delivery("definitely_unsent", (500, "this run has no headless session to send to"))
    cwd = next((os.path.expanduser(path)
                for path in (meta.get("repoPath"), meta.get("mainRepoPath"), launch.get("cwd"))
                if isinstance(path, str) and os.path.isdir(os.path.expanduser(path))), None)
    if cwd is None:
        return Delivery("definitely_unsent", (500, "the run's checkout directory is unavailable"))
    if "turnStart" in meta:
        import turn_versions
        try:
            turn_versions.validate_checkout(meta, cwd)
        except turn_versions.Unavailable as exc:
            return Delivery("definitely_unsent", (409, str(exc)))
    agent = launch["agent"]
    module = harnesses.get(agent)
    if agent not in harnesses.CORE_AGENTS and module is None:
        if harnesses.takes_whole_runs(agent):
            return Delivery("definitely_unsent", (409, "Orc no longer runs turns on %s. Pick Claude or Codex in "
                                                       "this chat’s model menu to carry on." % harnesses.label(agent)))
        return Delivery("definitely_unsent", (409, harnesses.refusal(agent)))
    shell_started = starting_agent = False
    try:
        if agent == "claude":
            session_id = meta.get("sessionId")
            resume = bool(session_id and run_chat.claude_transcript(session_id))
        elif module is not None:
            session_id = module.session_id(run_dir)
            resume = bool(session_id)
        else:
            if _stale_handoff_codex_thread(run_dir, meta, launch):
                _clear_stale_handoff_codex_thread(run_dir, launch)
                meta = {key: value for key, value in meta.items() if key != "codexThreadId"}
            session_id = meta.get("codexThreadId")
            resume = bool(session_id)
        launch_account = harness_accounts.account_from_launch(launch)
        account = launch_account or harness_accounts.account_from_meta(meta)
        raw_extra = list(launch.get("extraArgs") or [])
        recovered_extra, recovered_mode = permission_modes.recover_auto_args(
            agent, meta, raw_extra
        )
        if recovered_mode is not None:
            raw_extra = recovered_extra
        if (account and not launch_account) or recovered_mode is not None:
            with contextlib.suppress(OSError):
                headless_session.save_launch(
                    run_dir,
                    agent=launch["agent"],
                    cwd=launch["cwd"],
                    extra_args=raw_extra,
                    claude_account=account if launch["agent"] == "claude" else None,
                    account=account,
                    first_turn=launch.get("firstTurn") or 1,
                )
        if recovered_mode is not None and meta.get("launchPermissionMode") != recovered_mode:
            meta_path = Path(run_dir) / "meta.json"
            with contextlib.suppress(OSError, ValueError):
                disk_meta = run_lifecycle.Snapshot(json.loads(meta_path.read_text(encoding="utf-8")))
                if disk_meta.get("launchPermissionMode") in permission_modes.AUTO_PERMISSION_MODES:
                    disk_meta["launchPermissionMode"] = recovered_mode
                    run_lifecycle.write_meta(meta_path, disk_meta, caller="permission mode recovery")
                    meta = dict(meta, launchPermissionMode=recovered_mode)
        account_env = harness_accounts.launch_env(agent, account) if account else {}
        extra_args = current_release_args(raw_extra)
        if phase is not None and agent in ("codex", "claude"):
            route = phase_routing.resolve(
                agent,
                phase,
                repo=meta.get("repoPath"),
                main_repo=meta.get("mainRepoPath"),
                config_dir=harness_context._config_dir(run_dir=run_dir),
            )
            if route is not None:
                extra_args = phase_routing.apply_turn_args(agent, extra_args, route)
        fork_from = meta.get("forkSessionFrom") if agent == "claude" and not resume else None
        if isinstance(fork_from, str):
            extra_args += ["--resume", fork_from, "--fork-session"]
        argv = headless_session.turn_argv(
            agent, session_id=session_id, resume=resume, cwd=cwd,
            extra_args=extra_args, claude_config_dir=account_env.get("CLAUDE_CONFIG_DIR"),
            run_dir=run_dir)
        env = headless_session.child_env(os.environ, {"ORC_RUN_ID": run_id, **account_env,
                                                      **power_mode.turn_env(run_id)})
        # Validate the saved checkout before a shell command can change it.
        rescue_checkpoint = handoff_checkpoint = None
        if not resume:
            rescue_checkpoint, handoff_checkpoint = _fresh_checkpoints(Path(run_dir).resolve(), meta)
        interrupted = interrupted_messages(run_dir)
        carried = {"interrupted": interrupted} if interrupted else {}
        shell = SHELL_COMMAND.fullmatch(text.strip())
        turn_base = None
        if shell:
            # Print mode has no `!` shell, so run it here and hand the agent
            # the result the way an interactive session would.
            state = headless_session.turn_state(run_dir)
            if state and state["state"] == "running":
                raise headless_session.HeadlessBusy()
            if user_turn:
                turn_base = run_diff.capture_turn_base(run_dir, meta)
            shell_started = True
            text = run_shell(shell.group(1), cwd, env)
        if module is not None:
            text = module.turn_prompt(meta, text, rescue_checkpoint=rescue_checkpoint, run_dir=run_dir, **carried)
        else:
            text = harness_context.turn_prompt(meta, text, rescue_checkpoint=rescue_checkpoint,
                                               handoff_checkpoint=handoff_checkpoint,
                                               run_dir=run_dir, fresh_session=not resume, **carried)
        warm = (agent == "claude" and claude_warm_worker.eligible_meta(meta, fork_from=fork_from))
        starting_agent = True
        harness_context.start_project_turn(meta, run_dir, agent=agent, argv=argv, prompt=text, cwd=cwd, env=env,
                                           turn_base=turn_base, user_turn=user_turn, on_exit=on_exit,
                                           warm=warm, session_id=session_id, account=account)
    except headless_session.HeadlessBusy:
        if shell_started:
            # The command already ran; a busy retry would run it again.
            return Delivery("uncertain", (409, "the command ran, but the agent started working before it could see the output"))
        return Delivery("definitely_unsent", (409, "the agent is still working, so the text was not sent"), busy=True)
    except run_rescue.RescueError as exc:
        return Delivery("uncertain" if shell_started or starting_agent else "definitely_unsent", (409, str(exc)))
    except (headless_session.HeadlessError, OSError, ValueError) as exc:
        # A spawned process may read its prompt before state recording fails,
        # so only the runner's pre-spawn error codes allow a safe retry, and
        # never once a command has run.
        pre_spawn = (not starting_agent or isinstance(exc, headless_session.HeadlessError)
                     and exc.code in ("no_cwd", "spawn_failed", "state_failed"))
        certainty = "definitely_unsent" if pre_spawn and not shell_started else "uncertain"
        return Delivery(certainty, (500, "could not start the agent's next turn: " + str(exc)))
    return Delivery("accepted")


def interrupted_messages(run_dir):
    """The user's messages that newer ones interrupted before a reply, oldest first."""
    messages = (run_chat.prompt_message(headless_session.turn_prompt(run_dir, turn))
                for turn in headless_session.unanswered_turns(run_dir))
    return [message for message in messages if message]


def run_shell(command, cwd, env):
    """The prompt that hands `command`'s result to the agent, in the format
    Claude Code records for its own `!` shell mode."""
    shell = env.get("SHELL") or "/bin/sh"
    try:
        with subprocess.Popen([shell, "-c", command], cwd=cwd, env=env, stdin=subprocess.DEVNULL,
                              stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
                              errors="replace", start_new_session=True) as process:
            try:
                stdout, stderr = process.communicate(timeout=SHELL_TIMEOUT_SECONDS)
            except subprocess.TimeoutExpired:
                os.killpg(process.pid, signal.SIGKILL)
                stdout, stderr = process.communicate()
                stderr += "\nTimed out after %d seconds" % SHELL_TIMEOUT_SECONDS
            else:
                if process.returncode:
                    stderr += "\nExit code %d" % process.returncode
    except OSError as exc:
        stdout, stderr = "", "could not run %s: %s" % (shell, exc)
    return ("<bash-input>%s</bash-input>\n<bash-stdout>%s</bash-stdout><bash-stderr>%s</bash-stderr>"
            % (command, stdout[-SHELL_OUTPUT_LIMIT:], stderr[-SHELL_OUTPUT_LIMIT:]))
