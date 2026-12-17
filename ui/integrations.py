"""Settings' Integrations: what Orc does on its own with Slack, GitHub and
Notion, and how often.

Each service has one switch in ``config.json``'s ``integrations`` object,
on until set to false. Off stops the background checks only: a page on
screen, Ship and anything the user clicks still reach the service.

GitHub is reached through the gh CLI, so every place the server runs gh
names the job it does here with ``note``. The counts live in this process
and reset when Orc restarts. An agent's own gh calls inside a run are the
agent's, not Orc's, and are not counted.

stdlib only, so the server and its tests import it without the plugins.
"""
from __future__ import annotations

import collections
import json
import os
import re
import shutil
import subprocess
import threading
import time
from datetime import datetime, timedelta, timezone

SERVICES = ("slack", "github", "notion")
HOUR = 3600
DAY = 24 * HOUR
NOTION_TOOL_RE = re.compile(r"notion", re.I)

# Every job the server runs gh for, in the order the card lists them.
# ``switch`` marks the jobs the GitHub switch stops; ``background`` is the
# pace with no page open, when it differs.
GITHUB_JOBS = (
    {"id": "run-prs", "switch": True, "every": "60 s",
     "title": "Checks each run's pull request, deployments and whether it has merged",
     "detail": "At once when an agent's turn ends."},
    {"id": "pr-queue", "switch": True, "every": "60 s", "background": "3 to 5 min in the background",
     "title": "Refreshes your pull requests and review queue",
     "detail": "For the Pull requests screen and the sidebar."},
    {"id": "pr-alerts", "switch": True, "every": "60 s",
     "title": "Checks your open pull requests for comments, reviews and failed checks",
     "detail": "When alerts are on. Also refreshes your pull requests for the board and sidebar."},
    {"id": "review-cards", "switch": True, "every": "60 s",
     "title": "Checks the pull requests behind review cards waiting on you",
     "detail": "One request for all of them, until you approve each or it merges or closes."},
    {"id": "run-pr-panel", "every": "30 s",
     "title": "Reads the open run's pull request for its panel",
     "detail": "Only while that run is on screen."},
    {"id": "repos", "every": "5 min",
     "title": "Lists your repositories and account",
     "detail": "For Add project and this page."},
    {"id": "backup", "every": "5 min",
     "title": "Backs up your settings to GitHub",
     "detail": "Only once backup is set up in Account & devices."},
    {"id": "actions", "every": "When you click",
     "title": "Does what you ask: posts reviews, merges and clones",
     "detail": "Ship pushes through the agent, not here."},
)
GITHUB_JOB_IDS = frozenset(job["id"] for job in GITHUB_JOBS)

_LOCK = threading.Lock()
_CALLS: dict[str, collections.deque] = collections.defaultdict(collections.deque)
_LAST: dict[str, float] = {}

# When GitHub refuses a call for its rate limit, background checks wait until
# the limit resets, so what is left of the hour goes to what the user clicks.
RATE_LIMITED_RE = re.compile(r"rate limit", re.I)
RATE_LIMIT_FALLBACK_PAUSE = 15 * 60
RATE_LIMIT_MAX_PAUSE = HOUR + 60
# Background GraphQL reads also stop once fewer than this many points of the
# hour are left, so a push, a merge or a reply the user clicks never finds it
# spent. Only GraphQL waits: REST reads, relays and deployments carry on.
GITHUB_RESERVE = 1000
_GITHUB_PAUSED_UNTIL = 0.0
_GRAPHQL_RESERVED_UNTIL = 0.0


def rate_limit_reset(now: float) -> float:
    """When the first exhausted GitHub limit resets, from `gh api rate_limit`,
    which GitHub does not count against any limit. A refusal with every limit
    left (a secondary limit) or an unreadable answer waits a fixed while."""
    fallback = now + RATE_LIMIT_FALLBACK_PAUSE
    executable = shutil.which("gh")
    if not executable:
        return fallback
    try:
        result = subprocess.run([executable, "api", "rate_limit"], capture_output=True,
                                text=True, timeout=10,
                                env=dict(os.environ, GH_PROMPT_DISABLED="1"))
        resources = json.loads(result.stdout).get("resources") if result.returncode == 0 else None
    except (OSError, subprocess.SubprocessError, ValueError, AttributeError):
        return fallback
    resets = [float(limit["reset"]) for limit in (resources or {}).values()
              if isinstance(limit, dict) and limit.get("remaining") == 0
              and isinstance(limit.get("reset"), (int, float))]
    return min(resets) if resets else fallback


def github_refused(message, now: float | None = None, reset=None) -> float | None:
    """Read a failed gh call's message. A rate-limit refusal pauses GitHub
    background checks until the limit resets and returns that epoch;
    anything else returns None and changes nothing."""
    if not isinstance(message, str) or not RATE_LIMITED_RE.search(message):
        return None
    now = time.time() if now is None else now
    with _LOCK:
        if _GITHUB_PAUSED_UNTIL > now:
            return _GITHUB_PAUSED_UNTIL
    return _pause_github((reset or rate_limit_reset)(now), now)


def _pause_github(until: float, now: float) -> float:
    global _GITHUB_PAUSED_UNTIL
    until = min(max(until, now + 60), now + RATE_LIMIT_MAX_PAUSE)
    with _LOCK:
        _GITHUB_PAUSED_UNTIL = max(_GITHUB_PAUSED_UNTIL, until)
        return _GITHUB_PAUSED_UNTIL


def github_budget(remaining, reset, now: float | None = None) -> float | None:
    """Read the limit headers of a successful GraphQL call. Under
    GITHUB_RESERVE points left, background GraphQL reads wait until `reset`
    (an epoch) and this returns it; otherwise it returns None and changes
    nothing. It never pauses what `enabled` allows."""
    global _GRAPHQL_RESERVED_UNTIL
    try:
        remaining, reset = int(remaining), float(reset)
    except (TypeError, ValueError):
        return None
    if remaining >= GITHUB_RESERVE:
        return None
    now = time.time() if now is None else now
    until = min(max(reset, now + 60), now + RATE_LIMIT_MAX_PAUSE)
    with _LOCK:
        _GRAPHQL_RESERVED_UNTIL = max(_GRAPHQL_RESERVED_UNTIL, until)
        return _GRAPHQL_RESERVED_UNTIL


def graphql_waits(now: float | None = None) -> bool:
    """Whether background GraphQL reads wait: GitHub refused for its rate
    limit, or the hour is down to its reserve."""
    now = time.time() if now is None else now
    with _LOCK:
        return max(_GITHUB_PAUSED_UNTIL, _GRAPHQL_RESERVED_UNTIL) > now


def github_paused_until(now: float | None = None) -> float | None:
    """The epoch GitHub background checks wait for, or None when they run."""
    now = time.time() if now is None else now
    with _LOCK:
        return _GITHUB_PAUSED_UNTIL if _GITHUB_PAUSED_UNTIL > now else None


def note(job: str, count: int = 1, now: float | None = None) -> None:
    """Count ``count`` gh calls for ``job``, one of GITHUB_JOB_IDS."""
    if job not in GITHUB_JOB_IDS:
        raise ValueError("unknown GitHub job %r" % job)
    now = time.time() if now is None else now
    with _LOCK:
        calls = _CALLS[job]
        calls.extend([now] * count)
        while calls and calls[0] <= now - HOUR:
            calls.popleft()
        _LAST[job] = now


def activity(now: float | None = None) -> dict:
    """``{job: {"lastRan": epoch or None, "pastHour": n}}`` for every job."""
    now = time.time() if now is None else now
    with _LOCK:
        found = {}
        for job in GITHUB_JOB_IDS:
            calls = _CALLS.get(job) or ()
            found[job] = {"lastRan": _LAST.get(job),
                          "pastHour": sum(1 for at in calls if at > now - HOUR)}
        return found


def reset() -> None:
    """Forget every count and any rate-limit pause. For tests."""
    global _GITHUB_PAUSED_UNTIL, _GRAPHQL_RESERVED_UNTIL
    with _LOCK:
        _CALLS.clear()
        _LAST.clear()
        _GITHUB_PAUSED_UNTIL = _GRAPHQL_RESERVED_UNTIL = 0.0


def switched_on(config, service: str) -> bool:
    """Whether ``service``'s switch is on. Missing means on."""
    if service not in SERVICES:
        raise ValueError("unknown integration %r" % service)
    chosen = config.get("integrations") if isinstance(config, dict) else None
    return not (isinstance(chosen, dict) and chosen.get(service) is False)


def enabled(config, service: str, now: float | None = None) -> bool:
    """Whether ``service``'s background checks may run now: its switch is on
    and, for GitHub, no rate-limit pause is waiting to reset."""
    if not switched_on(config, service):
        return False
    if service == "github":
        from github_provider import enabled as plugin_enabled
        return plugin_enabled() and github_paused_until(now) is None
    return True


def iso(epoch: float | None) -> str | None:
    if epoch is None:
        return None
    return datetime.fromtimestamp(float(epoch), timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def github_status(config, login, gh_installed, now=None, *, signing_in=False, install=None) -> dict:
    """The GitHub card: who gh is signed in as and every job's calls."""
    counts = activity(now)
    jobs = [{**job, "lastRan": iso(counts[job["id"]]["lastRan"]), "pastHour": counts[job["id"]]["pastHour"]}
            for job in GITHUB_JOBS]
    ui = config.get("ui") if isinstance(config, dict) else None
    installed = bool(gh_installed)
    return {"enabled": switched_on(config, "github"), "installed": installed, "login": login,
            "signingIn": bool(signing_in) if installed and not login else False,
            "install": dict(install) if not installed and isinstance(install, dict) else None,
            # The older ui.prPoll switch still stops the merge check alone.
            "mergePollOff": isinstance(ui, dict) and ui.get("prPoll") is False,
            "jobs": jobs, "pastHour": sum(job["pastHour"] for job in jobs)}


def slack_status(config, plugin_status) -> dict:
    """The Slack card: the Slack plugin's own status (None while it is off)
    with the switch. Signing in happens on the plugin's settings screen;
    nothing here reads Slack."""
    found = {"enabled": enabled(config, "slack"), "pluginOn": plugin_status is not None}
    if plugin_status is None:
        return {**found, "state": "plugin-off"}
    return {**plugin_status, **found}


def notion_tools(tools) -> list[str]:
    return [tool for tool in tools or () if isinstance(tool, str) and NOTION_TOOL_RE.search(tool)]


def _moment(value):
    if not isinstance(value, str):
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None


def notion_status(config, vaults, now=None) -> dict:
    """The Notion card from each vault's settings and build history.

    ``vaults`` is ``[{"slug", "name", "settings", "history"}]``,
    or None while the Vaults plugin is off. A vault reads Notion when it is
    allowed a Notion tool, so each of its automations is listed."""
    found = {"enabled": enabled(config, "notion"), "pluginOn": vaults is not None, "automations": []}
    if vaults is None:
        return found
    now = datetime.now(timezone.utc) if now is None else datetime.fromtimestamp(now, timezone.utc)
    for vault in vaults:
        if not notion_tools((vault.get("settings") or {}).get("tools")):
            continue
        history = vault.get("history") or []
        for automation in (vault.get("settings") or {}).get("automations") or []:
            runs = sum(1 for entry in history
                       if entry.get("source") == "automation" and entry.get("title") == automation.get("title")
                       and (_moment(entry.get("at")) or now - timedelta(days=2)) > now - timedelta(days=1))
            found["automations"].append({
                "vault": vault["name"], "slug": vault["slug"], "title": automation.get("title"),
                "when": automation.get("label"), "enabled": automation.get("enabled") is not False,
                "lastRan": automation.get("lastRun"), "pastDay": runs})
    found["vaults"] = sum(1 for vault in vaults if notion_tools((vault.get("settings") or {}).get("tools")))
    return found


# Notion's MCP servers as Claude Code names them: the claude.ai connector,
# and the name its own docs give a server the user adds.
NOTION_SERVERS = ("mcp__claude_ai_Notion", "mcp__notion")


def notion_denied(tools, source, config) -> list[str]:
    """Permission rules that refuse every Notion tool to an automation's
    build while the Notion switch is off. A build runs with the user's own
    settings, which may allow a Notion tool the vault never listed, so
    leaving the vault's own out of --allowedTools is not enough."""
    if source != "automation" or enabled(config, "notion"):
        return []
    servers = {"__".join(tool.split("__")[:2]) for tool in notion_tools(tools)
               if tool.startswith("mcp__") and tool.count("__") >= 2}
    return sorted(servers | set(NOTION_SERVERS))


def tools_for_build(tools, source, config) -> list[str]:
    """The tools a vault build may use: an automation's build leaves out
    Notion's while the Notion switch is off. One the user starts keeps them."""
    if source == "automation" and not enabled(config, "notion"):
        return [tool for tool in tools if not NOTION_TOOL_RE.search(tool)]
    return list(tools)
