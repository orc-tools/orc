"""Off-queue fast conflict resolution in an isolated scratch worktree.

Runs outside the repository merge lock and main checkout:
1. Opens a detached scratch worktree at the queued `source_head` and merges
   `target_head` there.
2. Resolves generated-file-only conflicts automatically with zero LLM calls.
3. For code conflicts, runs a fresh, fast session containing only conflicted
   hunks, concise branch/counterpart intent summaries, and checks scoped
   strictly to the conflicted files.
4. Verifies clean two-parent merge commit and absence of new conflict markers,
   then saves `refs/orc/early-resolution/<run-id>` for `orc-merge-main` to
   land at the front.
"""

from __future__ import annotations

import contextlib
import json
import os
from pathlib import Path
import re
import shutil
import signal
import subprocess
import sys

import claude_permissions
import collision_radar
import early_resolution
import harness_accounts
import headless_session
import merge_queue
import model_defaults


FAST_TIMEOUT_SECONDS = 300
MAX_CONFLICT_CHARS = 24_000
MAX_SUMMARY_CHARS = 3_000
MAX_LOG_CHARS = 2_000
MAX_FAST_ATTEMPTS = 2
HUNK_CONTEXT_LINES = 15

CANNOT_RESOLVE_RE = re.compile(r"^CANNOT_RESOLVE:\s*(.+)$", re.M)
_CONFLICT_MARKER_RE = re.compile(r"^(?:<{7} |={7}$|>{7} )", re.M)
_HUNK_START_RE = re.compile(r"^<{7}(?: |\Z)")
_HUNK_END_RE = re.compile(r"^>{7}(?: |\Z)")

_CANDIDATE_AGENTS = ("claude", "codex", "gemini")
_BROWSER_TEST_PREFIX = "tests/e2e/"


def _fast_timeout() -> float:
    raw = os.environ.get("ORC_FAST_CONFLICT_TIMEOUT", "").strip()
    if raw:
        with contextlib.suppress(ValueError):
            value = float(raw)
            if value > 0:
                return value
    return float(FAST_TIMEOUT_SECONDS)


def _git_env() -> dict[str, str]:
    return collision_radar.git_env()


def _run_git(repo: str | Path, *args: str, check: bool = True, timeout: float = 30):
    res = subprocess.run(
        ["git", "-C", str(repo), *args],
        capture_output=True,
        text=True,
        errors="replace",
        timeout=timeout,
        env=_git_env(),
        check=False,
    )
    if check and res.returncode != 0:
        detail = (res.stderr or res.stdout).strip()
        raise RuntimeError(f"git {' '.join(args)} failed" + (f": {detail}" if detail else ""))
    return res


def _git_value(repo: str | Path, *args: str) -> str:
    return _run_git(repo, *args).stdout.strip()


def _fast_model_for(agent: str) -> tuple[str, str]:
    override = os.environ.get("ORC_FAST_CONFLICT_MODEL", "").strip()
    if override:
        return override, "low"
    if agent == "claude":
        return model_defaults.default("claude", model_defaults.SONNET), "low"
    if agent == "codex":
        return model_defaults.default("codex", model_defaults.SOL), "low"
    if agent == "gemini":
        return model_defaults.default("gemini", model_defaults.HYDROGEN), "low"
    return "", "low"


def select_fast_agent(meta: dict | None) -> dict | None:
    """Pick an installed fast model/agent for off-queue resolution, or None."""
    if os.environ.get("ORC_FAST_CONFLICT_DISABLED") == "1":
        return None
    preferred = (meta or {}).get("harness")
    order = []
    if preferred in _CANDIDATE_AGENTS:
        order.append(preferred)
    for candidate in _CANDIDATE_AGENTS:
        if candidate not in order:
            order.append(candidate)
    for agent in order:
        binary = headless_session.agent_binary(agent)
        if shutil.which(binary):
            model, effort = _fast_model_for(agent)
            return {
                "agent": agent,
                "binary": binary,
                "model": model,
                "effort": effort,
            }
    return None


def resolver_argv_and_input(
    selection: dict,
    prompt: str,
    checkout: str | Path,
    *,
    claude_config_dir: str | None = None,
) -> tuple[list[str], str]:
    """Build non-interactive, fresh-session argv + stdin payload for one turn."""
    agent = selection["agent"]
    binary = selection["binary"]
    model = selection["model"]
    effort = selection["effort"]
    if agent == "claude":
        perm_args, _ = claude_permissions.effective_args(
            ["--permission-mode", "bypassPermissions"], str(checkout), claude_config_dir
        )
        argv = [
            binary, "-p",
            "--model", model,
            "--effort", effort,
            "--output-format", "text",
            "--permission-prompts", "none",
            "--disallowedTools", "AskUserQuestion,Agent",
            "--tools", "Bash,Read,Edit,Write,Grep,Glob",
            "--strict-mcp-config",
            "--mcp-config", '{"mcpServers":{}}',
            "--setting-sources", "",
            "--no-session-persistence",
            *perm_args,
        ]
        return argv, prompt
    if agent == "codex":
        argv = [
            binary, "exec",
            "--skip-git-repo-check",
            "--cd", str(checkout),
            "--dangerously-bypass-approvals-and-sandbox",
            "-m", model,
            "-c", f'model_reasoning_effort="{effort}"',
            "-",
        ]
        return argv, prompt
    if agent == "gemini":
        argv = [
            binary,
            "--input-format", "stream-json",
            "--output-format", "stream-json",
            "--disable-slash-commands",
            "--model", model,
            "--effort", effort,
            "--dangerously-skip-permissions",
        ]
        payload = json.dumps({"event": "user", "message": {"content": prompt}}) + "\n"
        return argv, payload
    raise ValueError(f"unsupported fast conflict agent: {agent}")


def extract_conflict_hunks(path: str | Path, *, context: int = HUNK_CONTEXT_LINES, max_chars: int = 6000) -> str:
    """Return only conflict marker blocks +/- context lines with line numbers."""
    file_path = Path(path)
    if not file_path.exists():
        return "(file deleted on one side; inspect with git status / git show)"
    try:
        raw = file_path.read_bytes()
    except OSError as exc:
        return f"(could not read file: {exc})"
    if b"\x00" in raw:
        return f"(binary file, {len(raw)} bytes)"
    text = raw.decode("utf-8", errors="replace")
    lines = text.splitlines()
    if not lines:
        return "(empty file)"

    ranges: list[tuple[int, int]] = []
    start_idx: int | None = None
    for idx, line in enumerate(lines):
        if _HUNK_START_RE.match(line):
            start_idx = idx
        elif _HUNK_END_RE.match(line) and start_idx is not None:
            ranges.append((max(0, start_idx - context), min(len(lines), idx + context + 1)))
            start_idx = None
    if start_idx is not None:
        ranges.append((max(0, start_idx - context), min(len(lines), start_idx + context + 1)))
    if not ranges:
        return "(no inline conflict markers; likely delete/modify or mode conflict)"

    merged: list[list[int]] = []
    for begin, end in ranges:
        if merged and begin <= merged[-1][1]:
            merged[-1][1] = max(merged[-1][1], end)
        else:
            merged.append([begin, end])

    parts: list[str] = []
    used = 0
    for begin, end in merged:
        header = f"@@ lines {begin + 1}-{end} @@\n"
        chunk_lines = [f"{ln + 1}: {lines[ln]}" for ln in range(begin, end)]
        block = header + "\n".join(chunk_lines) + "\n"
        if used + len(block) > max_chars:
            remaining = max(0, max_chars - used - 24)
            if remaining > 0:
                parts.append(block[:remaining] + "\n... (truncated)\n")
            else:
                parts.append("... (truncated)\n")
            break
        parts.append(block)
        used += len(block)
    return "".join(parts).rstrip()


def _clip_text(text: str, limit: int) -> str:
    text = text.strip()
    if len(text) <= limit:
        return text
    return text[: max(0, limit - 16)].rstrip() + "\n... (truncated)"


def branch_summary(
    run_dir: str | Path,
    meta: dict,
    checkout: str | Path,
    merge_base: str | None,
    source_head: str,
) -> str:
    """Concise summary of the run branch's intent and commits."""
    lines: list[str] = []
    title = meta.get("title")
    branch = meta.get("branch")
    if title:
        lines.append(f"Title: {title}")
    if branch:
        lines.append(f"Branch: {branch}")

    span = f"{merge_base}..{source_head}" if merge_base else source_head
    log_res = _run_git(checkout, "log", "--oneline", "--stat", "-n", "15", span, check=False)
    if log_res.returncode == 0 and log_res.stdout.strip():
        lines.append("Branch commits:\n" + _clip_text(log_res.stdout, MAX_LOG_CHARS))

    run_path = Path(run_dir)
    for name in ("pr-body.md", "build-summary.md", "plan.mdx"):
        candidate = run_path / name
        if candidate.is_file():
            with contextlib.suppress(OSError):
                content = candidate.read_text(encoding="utf-8", errors="replace").strip()
                if content:
                    lines.append(f"Summary ({name}):\n" + _clip_text(content, MAX_SUMMARY_CHARS))
                    break
    return "\n\n".join(lines) or "(no branch summary available)"


def counterpart_summary(
    checkout: str | Path,
    merge_base: str | None,
    target_head: str,
    conflicted_files: list[str],
) -> str:
    """Concise log of target-branch commits that touched the conflicted files."""
    if not merge_base or not conflicted_files:
        return "(no counterpart commit history available)"
    res = _run_git(
        checkout, "log", "--no-merges", "--format=%h %s%n%b", "-n", "10",
        f"{merge_base}..{target_head}", "--", *conflicted_files,
        check=False,
    )
    if res.returncode != 0 or not res.stdout.strip():
        return "(no counterpart commits touched the conflicted files directly)"
    return _clip_text(res.stdout, MAX_LOG_CHARS)


def _matching_stem_tests(checkout: Path, conflicted_files: list[str]) -> list[str]:
    """Find unit tests whose filename matches a conflicted file stem."""
    stems = []
    for rel in conflicted_files:
        stem = Path(rel).stem
        if stem and stem not in ("__init__", "index", "main"):
            stems.append(stem)
    if not stems:
        return []
    candidates: list[str] = []
    for stem in stems:
        norm = stem.replace("-", "_")
        dash = stem.replace("_", "-")
        for rel in (
            f"tests/test_{norm}.py",
            f"tests/test-{dash}.js",
            f"tests/test-{dash}.mjs",
        ):
            if (checkout / rel).is_file() and rel not in candidates:
                candidates.append(rel)
    if not candidates:
        for test_root in (checkout / "tests", checkout / "test", checkout / "src"):
            if not test_root.is_dir():
                continue
            for stem in stems:
                for pattern in (f"*{stem}*.test.*", f"*{stem}*.spec.*", f"test_{stem}*.py"):
                    for hit in sorted(test_root.rglob(pattern)):
                        rel = hit.relative_to(checkout).as_posix()
                        if _BROWSER_TEST_PREFIX not in rel and "e2e" not in rel and rel not in candidates:
                            candidates.append(rel)
                        if len(candidates) >= 10:
                            return candidates
    return candidates[:10]


def scoped_check_plan(checkout: str | Path, conflicted_files: list[str]) -> str:
    """Determine checks scoped strictly to the conflicted files."""
    root = Path(checkout)
    selector = root / "bin" / "orc-test-select"
    runner = root / "bin" / "test"
    if selector.is_file() and runner.is_file() and conflicted_files:
        try:
            proc = subprocess.run(
                [sys.executable, str(selector), "--", *conflicted_files],
                cwd=str(root),
                capture_output=True,
                text=True,
                errors="replace",
                timeout=10,
                env=_git_env(),
                check=False,
            )
        except (OSError, subprocess.TimeoutExpired):
            proc = None
        if proc is not None and proc.returncode == 0:
            selected = [
                line.strip() for line in proc.stdout.splitlines()
                if line.strip() and not line.strip().startswith(_BROWSER_TEST_PREFIX)
            ]
            if selected:
                capped = selected[:10]
                return (
                    "Run ONLY these targeted tests for the conflicted files:\n"
                    f"  bin/test {' '.join(capped)}\n"
                    "Do NOT run `bin/test --full` or browser E2E specs (`tests/e2e/`)."
                )
        stem_tests = _matching_stem_tests(root, conflicted_files)
        cmds: list[str] = []
        if stem_tests:
            cmds.append(f"  bin/test {' '.join(stem_tests)}")
        py_files = [f for f in conflicted_files if f.endswith(".py") and (root / f).is_file()]
        js_files = [f for f in conflicted_files if f.endswith((".js", ".mjs", ".cjs")) and (root / f).is_file()]
        if py_files:
            cmds.append(f"  python3 -m py_compile {' '.join(py_files)}")
        if js_files:
            cmds.append(f"  node --check {' '.join(js_files)}")
        detail = "\n".join(cmds) if cmds else "  Inspect and syntax-check only the conflicted files."
        return (
            "Run ONLY checks scoped to the conflicted files (selection fell back, so skip the full suite):\n"
            f"{detail}\n"
            "Do NOT run `bin/test --full` or browser E2E specs (`tests/e2e/`)."
        )

    pkg = root / "package.json"
    if pkg.is_file():
        scripts: dict = {}
        with contextlib.suppress(OSError, ValueError):
            data = json.loads(pkg.read_text(encoding="utf-8", errors="replace"))
            if isinstance(data, dict) and isinstance(data.get("scripts"), dict):
                scripts = data["scripts"]
        stem_tests = _matching_stem_tests(root, conflicted_files)
        steps: list[str] = []
        if "typecheck" in scripts:
            steps.append("  npm run typecheck (or targeted tsc check)")
        if stem_tests and "test" in scripts:
            steps.append(f"  Run only targeted tests matching conflicted files: {' '.join(stem_tests)}")
        elif "lint" in scripts and conflicted_files:
            steps.append(f"  Lint only conflicted files: {' '.join(conflicted_files[:8])}")
        if not steps:
            steps.append("  Syntax/type check only the conflicted files.")
        return (
            "Run ONLY checks scoped to the conflicted files:\n"
            + "\n".join(steps)
            + "\nDo NOT run full test suites or E2E browser specs."
        )

    stem_tests = _matching_stem_tests(root, conflicted_files)
    py_files = [f for f in conflicted_files if f.endswith(".py") and (root / f).is_file()]
    js_files = [f for f in conflicted_files if f.endswith((".js", ".mjs", ".cjs")) and (root / f).is_file()]
    cmds = []
    if py_files:
        cmds.append(f"  python3 -m py_compile {' '.join(py_files)}")
    if js_files:
        cmds.append(f"  node --check {' '.join(js_files)}")
    if stem_tests:
        cmds.append(f"  Run only directly matching unit tests: {' '.join(stem_tests)}")
    if not cmds:
        cmds.append("  Verify syntax/semantics of the conflicted files only.")
    return "Run ONLY checks scoped to the conflicted files:\n" + "\n".join(cmds)


def build_conflict_prompt(
    checkout: str | Path,
    target_branch: str,
    conflicted_files: list[str],
    branch_intent: str,
    counterpart_intent: str,
    checks_text: str,
    *,
    regen_commands: list[tuple[str, str]] = (),
) -> str:
    """Build a compact conflict-resolution prompt with only conflicted hunks and intent."""
    root = Path(checkout)
    per_file_cap = max(1200, MAX_CONFLICT_CHARS // max(1, len(conflicted_files)))
    hunk_sections: list[str] = []
    remaining_budget = MAX_CONFLICT_CHARS
    for rel in conflicted_files:
        if remaining_budget <= 0:
            hunk_sections.append(f"### {rel}\n(omitted: prompt conflict budget reached; inspect in checkout)")
            continue
        section_cap = min(per_file_cap, remaining_budget)
        hunks = extract_conflict_hunks(root / rel, context=HUNK_CONTEXT_LINES, max_chars=section_cap)
        section = f"### {rel}\n{hunks}"
        hunk_sections.append(section)
        remaining_budget -= len(section)

    regen_block = ""
    if regen_commands:
        lines = [f"- `{pattern}`: `{cmd}`" for pattern, cmd in regen_commands]
        regen_block = (
            "\n## Generated files also conflicted\n"
            "Resolve code files first, stage them, then regenerate generated files using:\n"
            + "\n".join(lines)
            + "\n"
        )

    return (
        f"Resolve the git merge conflict merging `{target_branch}` into this scratch checkout.\n"
        f"Scratch checkout: {checkout}\n"
        f"Conflicted files ({len(conflicted_files)}): {', '.join(conflicted_files)}\n\n"
        "## Branch intent\n"
        f"{branch_intent}\n\n"
        f"## Target branch (`{target_branch}`) changes on conflicted files\n"
        f"{counterpart_intent}\n\n"
        "## Conflicted hunks\n"
        + "\n\n".join(hunk_sections)
        + regen_block
        + "\n\n## Scoped verification\n"
        "This branch already passed full Ship verification.\n"
        f"{checks_text}\n\n"
        "## Rules (strict)\n"
        "1. Preserve both intents where compatible; if incompatible, follow the branch's stated goal without inventing new behavior.\n"
        "2. Edit only what is needed to resolve the conflict and fix issues caused by the merge.\n"
        "3. Stage all resolved files and finish with ONE normal merge commit: `git commit --no-edit`.\n"
        "   Never `--amend`, never make extra commits, never push, and never touch `meta.json`, the main checkout, or the run branch.\n"
        "4. If intent is genuinely ambiguous/incompatible OR the scoped checks fail after resolving, run `git merge --abort` and output a single line:\n"
        "   CANNOT_RESOLVE: <one-sentence reason>\n"
    )


def _extract_agent_reply(agent: str, stdout: str) -> str:
    if agent != "gemini":
        return stdout or ""
    texts: list[str] = []
    for line in (stdout or "").splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            event = json.loads(line)
        except ValueError:
            texts.append(line)
            continue
        if not isinstance(event, dict):
            continue
        if event.get("event") == "result":
            res = event.get("result")
            if isinstance(res, dict) and isinstance(res.get("response"), str):
                texts.append(res["response"])
        elif isinstance(event.get("message"), dict):
            content = event["message"].get("content")
            if isinstance(content, str):
                texts.append(content)
    return "\n".join(texts) if texts else (stdout or "")


def _invoke_agent(
    selection: dict,
    prompt: str,
    checkout: Path,
    *,
    account_env: dict[str, str],
    account: str | None,
    timeout: float,
) -> tuple[int, str, str]:
    argv, payload = resolver_argv_and_input(
        selection, prompt, checkout, claude_config_dir=account_env.get("CLAUDE_CONFIG_DIR")
    )
    env = headless_session.standalone_env(extra=account_env)
    with harness_accounts.prepare_launch(selection["agent"], account):
        proc = subprocess.Popen(
            argv,
            cwd=str(checkout),
            env=env,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            errors="replace",
            start_new_session=True,
        )
        try:
            stdout, stderr = proc.communicate(payload, timeout=timeout)
        except subprocess.TimeoutExpired:
            with contextlib.suppress(OSError):
                os.killpg(proc.pid, signal.SIGKILL)
            proc.communicate()
            raise
    return proc.returncode, stdout or "", stderr or ""


def _marker_count(repo: str | Path, rev: str, rel: str) -> int:
    res = subprocess.run(
        ["git", "-C", str(repo), "show", f"{rev}:{rel}"],
        capture_output=True,
        env=_git_env(),
        check=False,
    )
    if res.returncode != 0 or b"\x00" in res.stdout:
        return 0
    return len(_CONFLICT_MARKER_RE.findall(res.stdout.decode("utf-8", errors="replace")))


def _has_new_conflict_markers(
    repo: str | Path,
    commit: str,
    source_head: str,
    target_head: str,
    paths: list[str],
) -> list[str]:
    """Return any path whose resolved commit introduced more markers than either parent."""
    bad: list[str] = []
    for rel in paths:
        count = _marker_count(repo, commit, rel)
        if count == 0:
            continue
        allowed = max(_marker_count(repo, source_head, rel), _marker_count(repo, target_head, rel))
        if count > allowed:
            bad.append(rel)
    return bad


def _remove_scratch(primary: str | Path, checkout: str | Path) -> None:
    if Path(checkout).exists():
        _run_git(primary, "worktree", "remove", "--force", str(checkout), check=False)
    _run_git(primary, "worktree", "prune", check=False)


def _dirty_paths(checkout: str | Path) -> list[str]:
    res = _run_git(checkout, "status", "--porcelain", check=False)
    return [line for line in res.stdout.splitlines() if line.strip()] if res.returncode == 0 else []


def _git_op_in_progress(checkout: str | Path) -> bool:
    git_dir_str, _ = collision_radar.git_dirs(checkout)
    git_dir = Path(git_dir_str) if git_dir_str else Path(_git_value(checkout, "rev-parse", "--absolute-git-dir"))
    return any(
        (git_dir / name).exists()
        for name in ("MERGE_HEAD", "rebase-merge", "rebase-apply", "CHERRY_PICK_HEAD", "REVERT_HEAD")
    )


def resolve_in_scratch(
    runs_dir: str | Path,
    run_id: str,
    *,
    source_head: str,
    target_branch: str,
    target_head: str,
    config_dir: str | None = None,
    for_conflict: bool = False,
    run_agent=None,
) -> tuple[bool, str | None, str | None]:
    """Resolve conflicts for `run_id` in a scratch worktree off the merge lock.

    Returns `(ok, commit_sha, failure_reason)`.
    """
    run_dir = Path(runs_dir) / run_id
    try:
        meta = merge_queue.read_json(run_dir / "meta.json")
    except merge_queue.ProtocolError as exc:
        return False, None, str(exc)

    primary = collision_radar.canonical_repo(meta.get("mainRepoPath") or meta.get("repoPath"))
    if not primary:
        reason = "run has no repository checkout"
        early_resolution.write_state(
            run_dir, "failed", source_head, targetHead=target_head,
            detail=reason, resolver="fast", forConflict=for_conflict,
        )
        return False, None, reason

    checkout: Path | None = None
    try:
        checkout = early_resolution.scratch_checkout(primary, run_id)
        _remove_scratch(primary, checkout)
        checkout.parent.mkdir(parents=True, exist_ok=True)
        _run_git(primary, "worktree", "add", "--quiet", "--detach", str(checkout), source_head)

        rules = collision_radar.repo_generated_rules(primary, config_dir=config_dir)
        both_changed = collision_radar.both_sides_changed_files(checkout, source_head, target_head) if rules else []
        both_gen, _both_code, both_rules = collision_radar.partition_generated_paths(both_changed, rules)

        merge_args = ["merge", "--no-ff"]
        if both_rules:
            merge_args.append("--no-commit")
        else:
            merge_args.extend(["--no-edit", "-m", f"Merge {target_branch} into {run_id} ahead of the merge queue"])
        merge_args.append(target_head)
        merged = _run_git(checkout, *merge_args, check=False)

        conflicts = collision_radar.unmerged_paths(checkout) if merged.returncode != 0 else []
        if merged.returncode != 0 and not conflicts:
            detail = (merged.stderr or merged.stdout).strip().splitlines()
            raise RuntimeError(detail[-1] if detail else "git merge failed without conflicted paths")

        unmerged_gen, unmerged_code, unmerged_rules = collision_radar.partition_generated_paths(conflicts, rules)
        triggered_rules = list(unmerged_rules)
        for rule in both_rules:
            if rule not in triggered_rules:
                triggered_rules.append(rule)

        if not conflicts:
            if both_rules:
                ok, _regen, err = collision_radar.regenerate_in_checkout(
                    checkout, both_rules, [], env=_git_env(), matched_paths=both_gen,
                )
                if not ok:
                    raise RuntimeError(err or "generated file regeneration failed")
                _run_git(checkout, "commit", "--no-edit")
        elif not unmerged_code and unmerged_rules:
            ok, _regen, err = collision_radar.regenerate_in_checkout(
                checkout, triggered_rules, unmerged_gen, env=_git_env(),
                matched_paths=both_gen + unmerged_gen,
            )
            if not ok:
                raise RuntimeError(err or "generated file regeneration failed")
            _run_git(checkout, "commit", "--no-edit")
        else:
            selection = select_fast_agent(meta)
            if selection is None:
                raise RuntimeError("no fast agent CLI is installed for off-queue resolution")

            mb_res = _run_git(checkout, "merge-base", source_head, target_head, check=False)
            merge_base = mb_res.stdout.strip() if mb_res.returncode == 0 and mb_res.stdout.strip() else None
            branch_intent = branch_summary(run_dir, meta, checkout, merge_base, source_head)
            counterpart_intent = counterpart_summary(checkout, merge_base, target_head, conflicts)
            checks_text = scoped_check_plan(checkout, conflicts)
            regen_commands: list[tuple[str, str]] = []
            if unmerged_gen:
                by_cmd: dict[str, list[str]] = {}
                for rule in triggered_rules:
                    by_cmd.setdefault(rule["command"], []).append(rule["pattern"])
                regen_commands = [(", ".join(patterns), cmd) for cmd, patterns in by_cmd.items()]
            prompt = build_conflict_prompt(
                checkout, target_branch, conflicts, branch_intent, counterpart_intent, checks_text,
                regen_commands=regen_commands,
            )

            account = harness_accounts.account_from_meta(meta)
            account_env = harness_accounts.launch_env(selection["agent"], account) if account else {}
            timeout = _fast_timeout()
            try:
                if run_agent is not None:
                    rc, stdout, stderr = run_agent(selection, prompt, checkout)
                else:
                    rc, stdout, stderr = _invoke_agent(
                        selection, prompt, checkout,
                        account_env=account_env, account=account, timeout=timeout,
                    )
            except subprocess.TimeoutExpired:
                raise RuntimeError(f"fast conflict resolution timed out after {int(timeout)}s") from None
            except OSError as exc:
                raise RuntimeError(f"could not start {selection['agent']}: {exc}") from None

            reply = _extract_agent_reply(selection["agent"], stdout)
            match = CANNOT_RESOLVE_RE.search(reply)
            if match:
                raise RuntimeError(match.group(1).strip())
            if rc != 0:
                lines = [ln.strip() for ln in (stderr or reply).splitlines() if ln.strip()]
                raise RuntimeError(lines[-1] if lines else f"{selection['agent']} exited {rc}")

            remaining = collision_radar.unmerged_paths(checkout)
            if remaining:
                raise RuntimeError(f"conflicted files remain unmerged: {', '.join(remaining[:5])}")
            if _git_op_in_progress(checkout):
                raise RuntimeError("fast resolver left merge uncommitted")
            if _dirty_paths(checkout):
                raise RuntimeError("fast resolver left uncommitted changes in scratch checkout")

            commit = _git_value(checkout, "rev-parse", "HEAD")
            parent_err = early_resolution.prepared_parents_error(primary, commit, source_head, target_head)
            if parent_err:
                raise RuntimeError(parent_err)
            marked = _has_new_conflict_markers(primary, commit, source_head, target_head, conflicts)
            if marked:
                raise RuntimeError(f"conflict markers remain in {', '.join(marked[:5])}")

        commit = _git_value(checkout, "rev-parse", "HEAD")
        parent_err = early_resolution.prepared_parents_error(primary, commit, source_head, target_head)
        if parent_err:
            raise RuntimeError(parent_err)
        _run_git(primary, "update-ref", early_resolution.ref_name(run_id), commit)
        second_parent = _git_value(primary, "rev-parse", f"{commit}^2")
        early_resolution.write_state(
            run_dir, "ready", source_head, commit=commit, targetHead=second_parent,
            resolver="fast", forConflict=for_conflict,
        )
        return True, commit, None
    except Exception as exc:  # noqa: BLE001 - normalize any resolver failure to state=failed
        reason = " ".join(str(exc or "fast conflict resolution failed").split())[:240]
        early_resolution.write_state(
            run_dir, "failed", source_head, targetHead=target_head,
            detail=reason, resolver="fast", forConflict=for_conflict,
        )
        return False, None, reason
    finally:
        if checkout is not None:
            _remove_scratch(primary, checkout)
