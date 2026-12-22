"""A project's saved settings in ~/.orc/config.json, for the hook and helpers
that run outside serve.py.

stdlib-only, like the rest of ui/.
"""
import json
import math
import os
from urllib.parse import urlsplit

SHIP_ACTIONS = ("merge-and-push", "yeet", "merge", "pr")
# The Ship actions that merge to main, in the order the Ship menu lists them.
MERGE_SHIP_ACTIONS = ("merge-and-push", "yeet", "merge")
# The Ship actions that push the default branch once the merge lands.
PUSH_SHIP_ACTIONS = ("merge-and-push", "yeet")
# Yeet it merges and pushes like Merge and push, then settles the run once the
# push lands, so a finished run leaves the list in one click.
SETTLE_SHIP_ACTIONS = ("yeet",)
# What a fresh install's Ship gate leads with: a pull request asks nothing of
# a project's history that its maintainers have not reviewed.
DEFAULT_SHIP_ACTION = "pr"
# Installs that predate Open PR as everyone's default were pinned to Merge and
# push. The first start of this version moves them to Open PR once, and the
# config's `SHIP_ACTION_SWITCHED` key keeps a later choice from moving again.
LEGACY_SHIP_ACTION = "merge-and-push"
SHIP_ACTION_SWITCHED = "shipActionSwitchedToPr"
# What the push button does on a run's open PR: push the fixes, post the
# replies and ask the PR's review bot for a fresh review; push the fixes and
# post the replies; or push only the fixes and leave the replies for their
# own Push comments click. The first needs an enabled reviewer that takes a
# request comment (zerohands_review.request_name), and leads when there is one.
PR_PUSH_REREVIEW = "everything-and-rereview"
PR_PUSH_ACTIONS = (PR_PUSH_REREVIEW, "comments-and-commits", "commits")
DEFAULT_PR_PUSH_ACTION = "comments-and-commits"
# Each push choice's label and one line on what it does, for the push
# button's menu (ui/js/run-presentation.js PR_PUSH_ACTIONS says the same).
# `{reviewer}` is the review bot's name.
PR_PUSH_CHOICES = {
    PR_PUSH_REREVIEW: ("Push everything & re-review", "Push, reply, resolve fixed threads, then ask {reviewer} to review again"),
    "comments-and-commits": ("Push comments & commits", "Push, reply and resolve fixed threads"),
    "commits": ("Push commits", "Push only; replies wait for Push comments"),
}
MAX_RUNS_AT_ONCE = 9
MAX_GENERATED_RULES = 50
MAX_GENERATED_RULE_TIMEOUT = 600
MIN_GENERATED_RULE_TIMEOUT = 5
MAX_SEED_PATHS = 64
REPO_MERGE_CONFIG_FILE = ".orc-merge.json"
REPO_CONFIG_FILE = ".orc.json"
REPO_CHECKS_CONFIG_FILE = ".orc-checks.json"
MAX_REPO_CONFIG_BYTES = 256 * 1024
SKIPPABLE_CHECKS = frozenset({"deployment", "database-review"})
OPT_IN_CHECKS = frozenset({"database-review"})
_SKIP_CHECK_ALIASES = {
    "deployment": "deployment",
    "deployment-simulation": "deployment",
    "deployment-comparison": "deployment",
    "database-review": "database-review",
    "database": "database-review",
    "database_review": "database-review",
    "database-performance": "database-review",
}

MAX_CONTEXT_WORDS = 30
MIN_QA_STEPS = 2
MAX_QA_STEPS = 4
MAX_BODY_LINES = 6

# Said once so the default instructions and orc-pr-body-lint agree on its words.
CODE_REVIEW_ONLY = "Code review only: there is nothing to test by hand"

DEFAULT_PR_BODY_INSTRUCTIONS = f"""Start with a ## headline naming the outcome a reader cares about, in plain words, not the parts that changed. Explain why it was needed in one sentence of up to {MAX_CONTEXT_WORDS} words.
Under ### QA, give reviewers {MIN_QA_STEPS}–{MAX_QA_STEPS} short steps to try the happy path on their own development host. When there is nothing to test by hand, write the single line "{CODE_REVIEW_ONLY}" instead. When a step needs data that's hard to get, give the seed command or file in a collapsed <details> block right where the step needs it. Use <details> nowhere else: what changed, checks and notes stay visible.
Aim for a body of about {MAX_BODY_LINES} lines, excluding headings, template scaffolding, checklists, screenshots and that QA seed data. Omit file-by-file descriptions, implementation history, and the file names, function names and mechanisms the diff already shows.
When needed, give follow-ups, scope exclusions, risks or related fixes one visible line each. Separate distinct follow-up tasks with a semicolon."""


def repo_merge_config(repo):
    """Read committed `.orc-merge.json` at the root of `repo`, or `{}`."""
    if not isinstance(repo, (str, os.PathLike)):
        return {}
    repo_str = os.fspath(repo).strip()
    if not repo_str:
        return {}
    path = os.path.join(repo_str, REPO_MERGE_CONFIG_FILE)
    try:
        if not os.path.isfile(path):
            return {}
        with open(path, encoding="utf-8") as handle:
            data = json.load(handle)
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def _normalize_generated_pattern(raw_pattern):
    if not isinstance(raw_pattern, str):
        return ""
    pattern = raw_pattern.strip().replace("\\", "/")
    while pattern.startswith("./"):
        pattern = pattern[2:]
    if (not pattern or "\0" in pattern or len(pattern) > 240
            or pattern.startswith(("/", "~"))
            or any(part in ("", ".", "..") for part in pattern.split("/"))):
        return ""
    return pattern


def _normalize_generated_timeout(raw_timeout):
    if isinstance(raw_timeout, bool) or not isinstance(raw_timeout, (int, float)):
        return None
    if not math.isfinite(raw_timeout) or raw_timeout <= 0:
        return None
    return max(MIN_GENERATED_RULE_TIMEOUT, min(MAX_GENERATED_RULE_TIMEOUT, raw_timeout))


def generated_files(project):
    """Per-project rules for generated files: [{"pattern": str, "command": str, ...}].

    When a merge touches or conflicts on a matching file, Orc runs `command` in
    the checkout instead of merging the file by hand. Invalid or unsafe rules
    are skipped so a hand-edited config never breaks merges or settings."""
    raw = project.get("generatedFiles") if isinstance(project, dict) else None
    if not isinstance(raw, list):
        return []
    rules = []
    seen = set()
    for item in raw:
        if not isinstance(item, dict):
            continue
        command = item.get("command")
        if not isinstance(command, str):
            continue
        command = command.strip()
        if not command or "\0" in command or len(command) > 1000:
            continue
        raw_patterns = None
        for key in ("patterns", "files"):
            if isinstance(item.get(key), list):
                raw_patterns = item[key]
                break
        if raw_patterns is None:
            single = item.get("pattern") if isinstance(item.get("pattern"), str) else item.get("files")
            raw_patterns = [single] if isinstance(single, str) else []
        timeout = _normalize_generated_timeout(item.get("timeout"))
        for raw_pattern in raw_patterns:
            pattern = _normalize_generated_pattern(raw_pattern)
            if not pattern:
                continue
            key = (pattern, command)
            if key in seen:
                continue
            seen.add(key)
            rule = {"pattern": pattern, "command": command}
            if timeout is not None:
                rule["timeout"] = timeout
            rules.append(rule)
            if len(rules) >= MAX_GENERATED_RULES:
                return rules
    return rules


MAX_DEPLOY_COMMAND = 1000
MAX_LIVE_URL = 1000
MAX_DEPLOY_ENVIRONMENT = 200


def deploy_command(project):
    """The project's Deploy after merge command, or '' for none. Orc runs it
    in the project's checkout once a run's merge reaches origin (ui/deploys.py)."""
    raw = project.get("deployCommand") if isinstance(project, dict) else None
    if not isinstance(raw, str):
        return ""
    command = raw.strip()
    return command if len(command) <= MAX_DEPLOY_COMMAND and "\0" not in command else ""


def live_url(project):
    """The project's custom production URL, or '' for none. When set, the live
    badge and Deployed card link here instead of a per-deployment host URL."""
    raw = project.get("liveUrl") if isinstance(project, dict) else None
    if not isinstance(raw, str):
        return ""
    value = raw.strip()
    if not value or len(value) > MAX_LIVE_URL or any(ord(c) < 32 for c in value):
        return ""
    try:
        parsed = urlsplit(value)
    except ValueError:
        return ""
    if parsed.scheme in ("https", "http") and parsed.hostname and not parsed.username and not parsed.password:
        return value
    return ""


def deploy_environment(project):
    """The GitHub deployment environment name that represents this project's
    primary production deployment, or '' to follow Orc's default selection."""
    raw = project.get("deployEnvironment") if isinstance(project, dict) else None
    if not isinstance(raw, str):
        return ""
    value = raw.strip()
    if not value or len(value) > MAX_DEPLOY_ENVIRONMENT or any(c in value for c in ("\n", "\r", "\0")):
        return ""
    return value


def read_config(config_dir=None):
    """~/.orc/config.json as a dict; {} when it is missing or unreadable."""
    path = os.path.join(config_dir or os.path.join(os.path.expanduser("~"), ".orc"), "config.json")
    try:
        with open(path) as handle:
            config = json.load(handle)
    except (OSError, ValueError):
        return {}
    return config if isinstance(config, dict) else {}


def entries(main_repos, config_dir=None):
    """Each named project's settings, from one read of the config, merged
    across the keys that name it: Settings saves the ~ form, and older entries
    hold absolute paths. A missing or unreadable config, or an unregistered
    project, is an empty entry.

    A caller with many projects asks once: resolving every saved key again for
    each project made that lookup half of a run-list scan."""
    found = {repo: {} for repo in main_repos if isinstance(repo, str) and repo}
    repos = read_config(config_dir).get("repos") if found else None
    if not isinstance(repos, dict):
        return found
    by_target = {}
    for repo in found:
        try:
            by_target.setdefault(os.path.realpath(os.path.expanduser(repo)), []).append(repo)
        except (OSError, ValueError):
            continue
    try:
        for key, value in repos.items():
            if isinstance(value, dict):
                for repo in by_target.get(os.path.realpath(os.path.expanduser(key)), ()):
                    found[repo].update(value)
    except (OSError, ValueError):
        return {repo: {} for repo in found}
    return found


def entry(main_repo, config_dir=None):
    """One project's settings; see entries()."""
    if not isinstance(main_repo, str) or not main_repo:
        return {}
    return entries((main_repo,), config_dir)[main_repo]


def runs_at_once(project):
    """How many of the project's runs may work at the same time, or None for
    no limit. The rest wait in the project's queue."""
    value = project.get("runsAtOnce") if isinstance(project, dict) else None
    if isinstance(value, bool) or not isinstance(value, int) or not 1 <= value <= MAX_RUNS_AT_ONCE:
        return None
    return value


MAX_MACHINE_ID = 128
MAX_MACHINE_NAME = 120


def _clean_machine_token(value, limit):
    if not isinstance(value, str):
        return ""
    text = value.strip()
    if not text or len(text) > limit or any(ord(ch) < 32 for ch in text):
        return ""
    return text


def default_machine(project):
    """The project's saved default machine destination, or None to ask each time.

    Synced across linked computers. Two shapes are supported:
    - {"kind": "computer", "id": "<peer-id>", "name": "<display-name>"}
    - {"kind": "cloud", "harness": "<harness-id>", "label": "<display-label>",
       "hostId": "<peer-id>", "hostName": "<host-display-name>"}
    """
    raw = project.get("defaultMachine") if isinstance(project, dict) else None
    if not isinstance(raw, dict):
        return None
    kind = raw.get("kind")
    if kind == "computer":
        machine_id = _clean_machine_token(raw.get("id"), MAX_MACHINE_ID)
        if not machine_id:
            return None
        name = _clean_machine_token(raw.get("name"), MAX_MACHINE_NAME) or machine_id
        return {"kind": "computer", "id": machine_id, "name": name}
    if kind == "cloud":
        harness_id = _clean_machine_token(raw.get("harness"), MAX_MACHINE_ID)
        if not harness_id:
            return None
        label = _clean_machine_token(raw.get("label"), MAX_MACHINE_NAME) or harness_id
        host_id = _clean_machine_token(raw.get("hostId"), MAX_MACHINE_ID)
        host_name = _clean_machine_token(raw.get("hostName"), MAX_MACHINE_NAME)
        out = {"kind": "cloud", "harness": harness_id, "label": label}
        if host_id:
            out["hostId"] = host_id
        if host_name:
            out["hostName"] = host_name
        return out
    return None


def default_machine_label(choice):
    """Short label for Switch project and notices."""
    if not isinstance(choice, dict):
        return ""
    if choice.get("kind") == "cloud":
        return choice.get("label") or choice.get("harness") or ""
    if choice.get("kind") == "computer":
        return choice.get("name") or choice.get("id") or ""
    return ""


def default_machine_target_id(choice):
    """Peer ID of the computer that executes `choice`, or '' when local/unset."""
    if not isinstance(choice, dict):
        return ""
    if choice.get("kind") == "cloud":
        return choice.get("hostId") or ""
    if choice.get("kind") == "computer":
        return choice.get("id") or ""
    return ""


def default_machine_is_local(choice, self_id=None):
    """True when `choice` executes on this computer."""
    target = default_machine_target_id(choice)
    if not target or target == "self":
        return True
    return bool(self_id and target == self_id)


def known_ship_action(value):
    """`value` as a current Ship action, or None."""
    return value if isinstance(value, str) and value in SHIP_ACTIONS else None


def default_ship_action(config):
    """The Ship action every project without its own uses: the config's
    top-level `shipAction`, else Open PR."""
    value = config.get("shipAction") if isinstance(config, dict) else None
    return known_ship_action(value) or DEFAULT_SHIP_ACTION


def pr_push_actions(reviewer=None):
    """The push choices on offer, first the default: Push everything &
    re-review only with a reviewer (its name) to ask."""
    return PR_PUSH_ACTIONS if reviewer else PR_PUSH_ACTIONS[1:]


def pr_push_action(config, reviewer=None):
    """The config's top-level `prPushAction` while it is on offer, else the
    first choice: Push everything & re-review with a reviewer to ask, Push
    comments & commits without one."""
    value = config.get("prPushAction") if isinstance(config, dict) else None
    offered = pr_push_actions(reviewer)
    return value if value in offered else offered[0]


def pr_push_choice(value, reviewer=None):
    """A push choice's label and line, naming the reviewer."""
    label, line = PR_PUSH_CHOICES[value]
    return label, line.format(reviewer=reviewer or "the reviewer")


PR_PUSH_HINTS = {
    PR_PUSH_REREVIEW: (
        "Push to a PR (Settings) is Push everything & re-review. When the user asks in this chat to push this "
        "run's open PR (\"push\", \"push it\"), do what that button does: push the commits, answer the PR's "
        "review comments those commits fix as Push comments & commits does, then ask {reviewer} for a fresh "
        "review by posting `{comment}` on the PR (\"Ask for the re-review\" in orc-pr's references/pr-feedback-and-ci.md). With a review "
        "round waiting (`prFeedback`), push it with `--post-replies` first; with none, follow \"Push with no "
        "review round\" in orc-pr's references/pr-feedback-and-ci.md. Ask only once the push is on GitHub."),
    "comments-and-commits": (
        "Push to a PR (Settings) is Push comments & commits. When the user asks in this chat to push this "
        "run's open PR (\"push\", \"push it\"), do what that button does: push the commits, then answer the "
        "PR's review comments those commits fix, each with a reply checked through talk-like-rick and a "
        "\U0001f44d reaction, and resolve the thread of each comment the commits fix; a comment the push "
        "leaves unchanged gets a reply only and its thread stays open. With a review round "
        "waiting (`prFeedback`), push it with `--post-replies`; with none, follow \"Push with no review "
        "round\" in orc-pr's references/pr-feedback-and-ci.md. A PR with no review comments just gets the push."),
    "commits": (
        "Push to a PR (Settings) is Push commits. When the user asks in this chat to push this run's open "
        "PR, push the commits only: replies to people wait for the user's Push comments, and Zerohands "
        "replies go out as they do today."),
}


PR_ROUND_HINT = (
    " A chat request to fix, address or answer this PR's review comments, Zerohands' included, runs "
    "orc-pr's review round (`/orc-pr feedback <run-id>`, references/pr-feedback-and-ci.md), never a "
    "loose edit, so its replies are recorded for the push.")


def has_open_pr(meta):
    """Whether a run is linked to a pull request it can push to."""
    if not isinstance(meta, dict):
        return False
    urls = meta.get("prUrls") if isinstance(meta.get("prUrls"), list) else [meta.get("prUrl")]
    if meta.get("source") == "pr":
        urls = [*urls, meta.get("sourceUrl")]
    return any(isinstance(url, str) and "/pull/" in url for url in urls)


def deploy_advice(meta, config_dir=None):
    """Return safe Cloudflare guidance or the ordinary project's merge command."""
    repo = meta.get("mainRepoPath") or meta.get("repoPath")
    if not isinstance(repo, str) or not repo.strip():
        return "", ""
    import deploys  # deploys itself imports project_settings
    if not meta.get("mainRepoPath"):
        meta = dict(meta, mainRepoPath=repo)
    try:
        guidance = deploys.cloudflare_guidance(meta, config_dir=config_dir)
    except (OSError, ValueError):
        return "Orc could not verify deploy coverage. Check the deploy owner before proceeding.", ""
    if guidance:
        return guidance, ""
    command = deploy_command(entry(repo, config_dir))
    if "wrangler" in command.lower() or "cloudflare" in command.lower():
        return "Check the Cloudflare plugin to confirm which steps the saved deploy command covers.", ""
    return "", command


def deploy_command_hook_context(meta, config_dir=None):
    """Tell the agent which deploy steps to leave out of the manual checklist."""
    if (not isinstance(meta, dict) or meta.get("noProject") is True
            or meta.get("route") == "orchestration-worker"):
        return ""
    guidance, command = deploy_advice(meta, config_dir)
    if guidance:
        return (guidance + " Do not add a second deploy command or an `orc-manual-step` for work "
                "already covered on this branch. Keep uncovered operator steps. A site match or "
                "an on-request deploy alone does not mean a merge deploys it.")
    if not command:
        return ""
    return (
        "Deploy after merge is set for this project: `%s`. Orc runs it automatically "
        "in the project's checkout once a merge reaches origin (Merge and push, Yeet it, "
        "or a merged PR). Do not add an `orc-manual-step` for a deploy or migration "
        "that this command already runs; record manual steps only for actions it does "
        "not cover." % command
    )


def pr_push_hook_context(meta, config_dir=None):
    """The turn context that tells a run with an open PR what a chat "push"
    does, so it matches the Push button and Settings > Push to a PR."""
    if not has_open_pr(meta) or meta.get("route") == "orchestration-worker":
        return ""
    # Imported here: it loads the package registry, which the bin scripts
    # that import this module never need.
    import zerohands_review
    reviewer = zerohands_review.request_name()
    hint = PR_PUSH_HINTS[pr_push_action(read_config(config_dir), reviewer)]
    if reviewer:
        hint = hint.format(reviewer=reviewer, comment=zerohands_review.request_comment())
    return hint + PR_ROUND_HINT


def project_override(project):
    """The project's own Ship action, or None when it uses the default.
    `orc-init` used to write `offerMergeToMain: false` with no `shipAction`,
    which reads as `pr`."""
    project = project if isinstance(project, dict) else {}
    action = known_ship_action(project.get("shipAction"))
    if action:
        return action
    return "pr" if project.get("offerMergeToMain") is False else None


def ship_action(project, default=DEFAULT_SHIP_ACTION):
    """What the project's Ship gate leads with: its own choice, else `default`
    (the global one from `default_ship_action`)."""
    return project_override(project) or default


def project_ship_action(main_repo, config_dir=None):
    """`ship_action` for a project path, read from the config on disk."""
    return ship_action(entry(main_repo, config_dir),
                       default_ship_action(read_config(config_dir)))


def pin_default_ship_action(config):
    """Settle the config's global Ship action once, and say whether it changed.

    Run when Orc starts and before a project is first added. A config with no
    `shipAction`, or the Merge and push an older Orc pinned for existing
    installs, gets Open PR. Yeet it and Merge to main stay. Either way the
    config is marked, so a Ship action picked after this one stays. The old
    `newProjectShipAction` goes too: new projects use the global one."""
    if not isinstance(config, dict) or config.get(SHIP_ACTION_SWITCHED) is True:
        return False
    action = known_ship_action(config.get("shipAction"))
    config["shipAction"] = DEFAULT_SHIP_ACTION if action in (None, LEGACY_SHIP_ACTION) else action
    config.pop("newProjectShipAction", None)
    config[SHIP_ACTION_SWITCHED] = True
    return True


def sanitize_seed_paths(raw_paths):
    """Validate relative gitignored paths configured for CoW worktree seeding."""
    if not isinstance(raw_paths, list):
        return []
    cleaned = []
    seen = set()
    for item in raw_paths:
        if not isinstance(item, str):
            continue
        value = item.strip().replace("\\", "/")
        while value.startswith("./"):
            value = value[2:]
        value = value.rstrip("/")
        if (not value or "\0" in value or len(value) > 240
                or value.startswith(("/", "~"))):
            continue
        parts = value.split("/")
        if any(part in ("", ".", "..", ".git") for part in parts):
            continue
        if value in seen:
            continue
        seen.add(value)
        cleaned.append(value)
        if len(cleaned) >= MAX_SEED_PATHS:
            break
    return cleaned


def worktree_seed_paths(project):
    """Per-project `worktreeSeedPaths` from config.json, validated."""
    raw = project.get("worktreeSeedPaths") if isinstance(project, dict) else None
    return sanitize_seed_paths(raw)


def _read_repo_json(repo, filename):
    """Read a small regular JSON object from `repo/filename`, or `{}`."""
    if not isinstance(repo, (str, os.PathLike)):
        return {}
    repo_str = os.fspath(repo).strip()
    if not repo_str:
        return {}
    path = os.path.join(repo_str, filename)
    try:
        if os.path.islink(path) or not os.path.isfile(path):
            return {}
        if os.path.getsize(path) > MAX_REPO_CONFIG_BYTES:
            return {}
        with open(path, encoding="utf-8") as handle:
            data = json.load(handle)
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def _merge_config_dicts(base, overlay):
    merged = dict(base)
    for key, value in overlay.items():
        if isinstance(value, dict) and isinstance(merged.get(key), dict):
            merged[key] = {**merged[key], **value}
        else:
            merged[key] = value
    return merged


def repo_config(repo):
    """Read committed `.orc.json` and `.orc-checks.json` from `repo`, with `.orc.json` winning."""
    checks_cfg = _read_repo_json(repo, REPO_CHECKS_CONFIG_FILE)
    main_cfg = _read_repo_json(repo, REPO_CONFIG_FILE)
    if not checks_cfg:
        return main_cfg
    if not main_cfg:
        return checks_cfg
    return _merge_config_dicts(checks_cfg, main_cfg)


def effective_repo_config(repo, *, main_repo=None, config_dir=None):
    """Committed repo config overlaid with per-repo `~/.orc/config.json` overrides."""
    committed, user_entry = _repo_check_layers(repo, main_repo=main_repo, config_dir=config_dir)
    if not user_entry:
        return committed
    return _merge_config_dicts(committed, user_entry)


def normalize_skip_check(name):
    """Normalize a check skip identifier to a canonical skippable name, or None."""
    if not isinstance(name, str):
        return None
    normalized = name.strip().lower()
    canonical = _SKIP_CHECK_ALIASES.get(normalized)
    return canonical if canonical in SKIPPABLE_CHECKS else None


def _extract_skip_list(cfg):
    if not isinstance(cfg, dict):
        return None
    items = []
    found = False
    if isinstance(cfg.get("skipChecks"), list):
        found = True
        items.extend(cfg["skipChecks"])
    checks = cfg.get("checks")
    if isinstance(checks, dict) and isinstance(checks.get("skip"), list):
        found = True
        items.extend(checks["skip"])
    return items if found else None


def _extract_include_list(cfg):
    if not isinstance(cfg, dict):
        return None
    checks = cfg.get("checks")
    if isinstance(checks, dict) and isinstance(checks.get("include"), list):
        return list(checks["include"])
    return None


def _repo_check_layers(repo, *, main_repo=None, config_dir=None):
    committed = repo_config(repo)
    if not committed and main_repo and main_repo != repo:
        committed = repo_config(main_repo)
    target = main_repo if main_repo is not None else repo
    cfg_dir = config_dir or os.environ.get("ORC_CONFIG_DIR") or None
    user_entry = entry(os.fspath(target) if target is not None else "", config_dir=cfg_dir)
    return committed, user_entry


def _explicit_skip_checks(committed, user_entry):
    user_skip = _extract_skip_list(user_entry)
    raw_skip = user_skip if user_skip is not None else (_extract_skip_list(committed) or [])
    skipped = set()
    for item in raw_skip:
        canonical = normalize_skip_check(item)
        if canonical:
            skipped.add(canonical)
    return skipped, user_skip


def skipped_checks(repo, *, main_repo=None, config_dir=None):
    """Frozenset of canonical check names skipped for `repo`.

    Opt-in checks (`OPT_IN_CHECKS`, such as `database-review`) are skipped by
    default until enabled via `checks.include` in `.orc.json`, `.orc-checks.json`,
    or `~/.orc/config.json`.
    """
    committed, user_entry = _repo_check_layers(repo, main_repo=main_repo, config_dir=config_dir)
    explicit_skipped, user_skip = _explicit_skip_checks(committed, user_entry)
    skipped = set(OPT_IN_CHECKS) | explicit_skipped
    for item in _extract_include_list(committed) or []:
        canonical = normalize_skip_check(item)
        if canonical:
            skipped.discard(canonical)
    if user_skip is not None:
        for item in user_skip:
            canonical = normalize_skip_check(item)
            if canonical:
                skipped.add(canonical)
    for item in _extract_include_list(user_entry) or []:
        canonical = normalize_skip_check(item)
        if canonical:
            skipped.discard(canonical)
    return frozenset(skipped)


def is_check_skipped(repo, check_name, *, main_repo=None, config_dir=None):
    canonical = normalize_skip_check(check_name)
    if not canonical:
        return False
    return canonical in skipped_checks(repo, main_repo=main_repo, config_dir=config_dir)


def is_check_enabled(repo, check_name, *, main_repo=None, config_dir=None):
    """True when `check_name` is enabled for `repo` (opted in if opt-in, and not skipped)."""
    canonical = normalize_skip_check(check_name)
    if not canonical:
        return False
    return canonical not in skipped_checks(repo, main_repo=main_repo, config_dir=config_dir)


def repo_check_skip_hook_context(meta, config_dir=None):
    """Tell active Build runs which checks repo config explicitly skips or enables."""
    if (not isinstance(meta, dict)
            or meta.get("noProject") is True
            or meta.get("route") == "orchestration-worker"
            or meta.get("status") not in ("running", "awaiting-gate", "escalated")
            or meta.get("outcome")
            or meta.get("phase") == "done"):
        return ""
    repo = meta.get("repoPath") or meta.get("mainRepoPath")
    main_repo = meta.get("mainRepoPath")
    committed, user_entry = _repo_check_layers(repo, main_repo=main_repo, config_dir=config_dir)
    skipped = skipped_checks(repo, main_repo=main_repo, config_dir=config_dir)
    explicit_skipped, _ = _explicit_skip_checks(committed, user_entry)
    shown_skipped = sorted(explicit_skipped & skipped)
    enabled_opt_ins = sorted(OPT_IN_CHECKS - skipped)
    parts = []
    if shown_skipped:
        cmds = []
        if "deployment" in shown_skipped:
            cmds.append("`orc-check deployment`")
        if "database-review" in shown_skipped:
            cmds.append("`orc-check database` / `database-review.md`")
        parts.append(
            f"Repository check config skips {', '.join(shown_skipped)} for this project: "
            f"do not run {' or '.join(cmds)} on this run."
        )
    if "database-review" in enabled_opt_ins:
        parts.append(
            "Repository check config enables database-review for this project: "
            "follow `database-review.md` and record it with `orc-check database`."
        )
    return " ".join(parts)
