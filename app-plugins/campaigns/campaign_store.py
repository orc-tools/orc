"""Standalone file-backed store for the work behind each vault (~/.orc/campaigns/<slug>/).

It keeps the vault's board, runs, linked repos, context and decisions. The
screen it was made for was called Projects, and before that campaigns: the
folder, the addresses and the commands keep those names, since runs and notes
use them. vaults/vault_work.py joins a record to its vault.

Uses only the Python standard library so turn_policy.py and orc-campaign can
import it without server dependencies.
"""
from __future__ import annotations

import contextlib
import functools
import hashlib
import json
import os
import re
import shutil
import stat
import tempfile
import threading
import uuid
from collections.abc import Callable
from copy import copy
from datetime import datetime, timedelta
from pathlib import Path

try:
    import orc_crypto
except ImportError:  # pragma: no cover - standalone fallback
    orc_crypto = None

FILE_DOMAIN = "campaigns:file"


def read_key() -> bytes | None:
    """This computer's key, for a command or a hook that runs outside Orc's server."""
    if os.environ.get("ORC_DISABLE_ENCRYPTION") or orc_crypto is None:
        return None
    try:
        return orc_crypto.read_key()
    except Exception:
        return None


try:
    from . import features
except ImportError:  # orc-campaign imports this file on its own
    import features

SCHEMA_VERSION = 1
CAMPAIGN_JSON = "campaign.json"
CONTEXT_MD = "context.md"
DECISIONS_MD = "decisions.md"
DIAGRAMS_DIR = "diagrams"
AUTOMATIONS_JSON = "automations.json"
CHAT_JSON = "chat.json"
TRASH = ".trash"
# Each project's campaign.json as it was before it became a vault.
BEFORE_VAULTS = ".before-vaults"

SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,63}$")
# The route of a run that is a project's own chat (skills/_shared/project-chat.md).
CHAT_ROUTE = "project-chat"
RUN_ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$")
DIAGRAM_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,63}\.(?:mmd|html)$")
MODEL_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9._:/+\[\]-]{0,199}$")
DECISION_KINDS = ("included", "excluded", "decided")
EFFORTS = ("low", "medium", "high", "xhigh", "max")
DAYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")

DEFAULT_MODEL = "claude-opus-5-6"
DEFAULT_AUTOMATION_MODEL = "claude-sonnet-5-5"
DEFAULT_EFFORT = "high"
DRAFTS_LIMIT = 40
CONTEXT_MAX_BYTES = 256 * 1024
DIAGRAM_MAX_BYTES = 128 * 1024

PRESETS = [
    {
        "id": "weekly-linear-update",
        "title": "Weekly Linear Project Update",
        "description": "Every Monday at 10:00 draft a Linear project update using merged PRs and active runs.",
        "trigger": {"type": "days", "days": ["mon"], "times": ["10:00"], "everyWeeks": 1},
        "action": "linear_update",
        "prompt": "Draft a concise Linear project update summarizing progress, merged PRs, active runs, blockers, and next steps.",
        "model": DEFAULT_AUTOMATION_MODEL,
        "effort": "medium",
        "notify": True,
        "recommended": True,
    },
    {
        "id": "refresh-diagram-on-merge",
        "title": "Refresh architecture diagram after merges",
        "description": "On merge to main, update diagrams/flow.mmd from the merged run summary and context.md.",
        "trigger": {"type": "run_merged"},
        "action": "refresh_diagram",
        "target": "flow.mmd",
        "prompt": "Update the living Mermaid architecture diagram to reflect newly merged changes.",
        "model": DEFAULT_MODEL,
        "effort": "medium",
        "notify": False,
        "recommended": True,
    },
    {
        "id": "log-decisions-on-merge",
        "title": "Log scope decisions from merged PRs",
        "description": "Record INCLUDED / DECIDED scope entries in decisions.md whenever a linked run merges.",
        "trigger": {"type": "run_merged"},
        "action": "log_decisions",
        "prompt": "Extract scope decisions and PR references from newly merged runs into decisions.md.",
        "model": DEFAULT_AUTOMATION_MODEL,
        "effort": "medium",
        "notify": False,
        "recommended": True,
    },
    {
        "id": "notion-release-milestone",
        "title": "Draft Notion release doc at 100% milestone",
        "description": "Prepare a Notion-ready release doc when all linked runs reach merged status.",
        "trigger": {"type": "milestone_complete"},
        "action": "notion_doc",
        "prompt": "Draft a Notion release doc covering architecture, scope decisions, diagrams, and linked PRs.",
        "model": DEFAULT_AUTOMATION_MODEL,
        "effort": "medium",
        "notify": True,
        "recommended": False,
    },
    {
        "id": "alert-unrun-linear-issue",
        "title": "Alert when Linear issue has no active Orc run",
        "description": "Check weekday mornings for Linear issues in the project that have no linked Orc run.",
        "trigger": {"type": "days", "days": ["mon", "tue", "wed", "thu", "fri"], "times": ["09:30"], "everyWeeks": 1},
        "action": "linear_gap_alert",
        "prompt": "Check for unstarted Linear issues missing a linked Orc run.",
        "model": DEFAULT_AUTOMATION_MODEL,
        "effort": "low",
        "notify": True,
        "recommended": False,
    },
]
PRESETS_BY_ID = {item["id"]: item for item in PRESETS}


class CampaignError(Exception):
    def __init__(self, status, message, code="invalid"):
        super().__init__(message)
        self.status = status
        self.message = message
        self.code = code

    def payload(self):
        return {"error": self.message, "code": self.code}


def invalid(message, code="invalid"):
    return CampaignError(400, message, code)


def not_found(message="Project not found.", code="not_found"):
    return CampaignError(404, message, code)


def now_iso():
    return datetime.now().astimezone().isoformat(timespec="seconds")


def parse_iso(value):
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        return datetime.fromisoformat(value.strip().replace("Z", "+00:00")).astimezone()
    except ValueError:
        return None


def slugify(name):
    raw = re.sub(r"[^a-z0-9]+", "-", str(name or "").lower()).strip("-")
    return raw[:60].strip("-") or "campaign"


def _clean_name(name) -> str:
    clean = " ".join(str(name or "").split()).strip()
    if not clean:
        raise invalid("Give the project a name.")
    if len(clean) > 80:
        raise invalid("Keep the name to 80 characters.")
    return clean


def _write_atomic(path: Path, data: bytes, mode=0o600, *, key: bytes | None = None):
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    if key is not None and orc_crypto is not None:
        orc_crypto.write_maybe_encrypted_bytes(path, data, FILE_DOMAIN, key)
        return
    fd, tmp_name = tempfile.mkstemp(prefix=".tmp-", dir=str(path.parent))
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(data)
            handle.flush()
            os.fsync(handle.fileno())
        os.chmod(tmp_path, mode)
        os.replace(tmp_path, path)
    finally:
        if tmp_path.exists():
            with contextlib.suppress(OSError):
                tmp_path.unlink()


def _write_json(path: Path, value, *, key: bytes | None = None):
    if key is not None and orc_crypto is not None:
        orc_crypto.write_maybe_encrypted_json(path, value, FILE_DOMAIN, key)
        return
    _write_atomic(path, (json.dumps(value, indent=2, ensure_ascii=False) + "\n").encode("utf-8"))


def _load_json(path, key):
    with open(path, "rb") as handle:
        raw = handle.read()
    if orc_crypto is not None and orc_crypto.is_encrypted_bytes(raw):
        return json.loads(orc_crypto.decrypt_bytes(raw, orc_crypto.file_read_key(key), FILE_DOMAIN).decode("utf-8"))
    parsed = json.loads(raw.decode("utf-8"))
    if orc_crypto is not None and orc_crypto.is_envelope(parsed):
        return orc_crypto.decrypt_json(parsed, orc_crypto.file_read_key(key), FILE_DOMAIN)
    return parsed


def _read_json(path: Path, default=None, *, key: bytes | Callable[[], bytes | None] | None = None):
    try:
        if path.is_symlink() or not path.is_file():
            return default
        return _load_json(path, key)
    except (OSError, ValueError, UnicodeDecodeError):
        return default


def _read_text(path: Path, default="", *, key: bytes | Callable[[], bytes | None] | None = None):
    try:
        if path.is_symlink() or not path.is_file():
            return default
        if orc_crypto is not None:
            raw, _ = orc_crypto.read_maybe_encrypted_bytes(path, FILE_DOMAIN, key)
            return raw.decode("utf-8", errors="replace")
        return path.read_text(encoding="utf-8", errors="replace")
    except (OSError, ValueError):
        return default


def _repo_label(repo_path: str) -> str:
    text = str(repo_path or "").strip()
    if not text:
        return ""
    p = Path(text)
    parts = p.parts
    if len(parts) >= 2 and parts[-2] not in ("/", "Projects", "repos", "workspace", "Workspaces"):
        return f"{parts[-2]}/{parts[-1]}"
    return p.name or text


def _starter_mermaid(name: str, repos: list[str], linear: dict | None) -> str:
    title_node = re.sub(r'["`\n\r\[\]]', "", name or "Project").strip() or "Project"
    repo_node = re.sub(r'["`\n\r\[\]]', "", _repo_label(repos[0]) if repos else "Target Repo").strip() or "Target Repo"
    linear_node = re.sub(r'["`\n\r\[\]]', "", (linear or {}).get("projectName") or title_node).strip() or title_node
    return (
        "flowchart TD\n"
        f'    L["Linear: {linear_node}"] --> C["Project Context & Decisions"]\n'
        f'    C --> R["Orc Child Runs ({repo_node})"]\n'
        '    R --> P["Merged PRs"]\n'
        '    P --> D["Updated context.md & flow.mmd"]\n'
    )


def _seed_context(
    name: str,
    repos: list[str],
    linear: dict | None,
    seed_from_linear: bool = True,
    brief: str = "",
) -> str:
    lines = [f"# {name}", ""]
    if linear and seed_from_linear:
        team = linear.get("teamName") or ""
        url = linear.get("url") or ""
        lines.append("## Brief")
        if linear.get("description"):
            lines.append(linear["description"].strip())
        else:
            lines.append(f"Coordinating `{linear.get('projectName') or name}` across Orc runs.")
        lines.append("")
        lines.append("## Links")
        if url:
            lines.append(f"- Linear Project: [{linear.get('projectName') or name}]({url})" + (f" ({team})" if team else ""))
        for repo in repos:
            lines.append(f"- Repository: `{repo}`")
        issues = linear.get("issues") or []
        if issues:
            lines.extend(["", "## Key Issues"])
            for issue in issues[:25]:
                ident = issue.get("identifier") or ""
                title = issue.get("title") or ""
                state = issue.get("state") or ""
                issue_url = issue.get("url") or ""
                prefix = f"[{ident}]({issue_url})" if issue_url else ident
                lines.append(f"- {prefix} ({state}): {title}")
    else:
        clean_brief = str(brief or "").strip()
        if clean_brief:
            lines.extend(["## Brief", clean_brief, ""])
        lines.extend([
            "## Architecture & Research",
            "Cached research, key files, PRs, and Linear/Notion links for this project.",
            "",
            "## Key Files",
            "- Add key paths as child runs discover or modify them.",
            "",
            "## Links",
        ])
        for repo in repos:
            lines.append(f"- Repository: `{repo}`")
    lines.append("")
    return "\n".join(lines)


def _seed_decisions(name: str) -> str:
    return f"# Scope & Decisions — {name}\n\n"


DECISION_HEAD_RE = re.compile(
    r"^\s*[-*]\s+\*\*\[(INCLUDED|EXCLUDED|DECIDED)\]\*\*\s+(.+?)\s*$",
    re.IGNORECASE,
)
DECISION_ALT_RE = re.compile(
    r"^\s*[-*]\s+\[(INCLUDED|EXCLUDED|DECIDED)\]\s+(.+?)\s*$",
    re.IGNORECASE,
)


def parse_decisions(text: str) -> list[dict]:
    entries = []
    current = None
    lines = (text or "").splitlines()
    for line in lines:
        m = DECISION_HEAD_RE.match(line) or DECISION_ALT_RE.match(line)
        if m:
            if current:
                entries.append(current)
            kind = m.group(1).lower()
            title = m.group(2).strip()
            digest = hashlib.sha256(f"{kind}:{title}:{len(entries)}".encode("utf-8")).hexdigest()[:12]
            current = {
                "id": digest,
                "kind": kind,
                "title": title,
                "date": "",
                "ref": "",
                "rationale": "",
                "raw": line,
            }
            continue
        if current is None:
            continue
        stripped = line.strip()
        if not stripped:
            continue
        current["raw"] += "\n" + line
        sub = stripped.lstrip("-* ").strip()
        if sub.lower().startswith("date:"):
            parts = [p.strip() for p in sub.split("|")]
            for part in parts:
                low = part.lower()
                if low.startswith("date:"):
                    current["date"] = part.split(":", 1)[1].strip()
                elif low.startswith("ref:"):
                    current["ref"] = part.split(":", 1)[1].strip()
        elif sub.lower().startswith("rationale:"):
            current["rationale"] = sub.split(":", 1)[1].strip()
        elif not current["rationale"]:
            current["rationale"] = sub
        else:
            current["rationale"] += " " + sub
    if current:
        entries.append(current)
    return entries


def format_decision_block(kind: str, title: str, rationale: str = "", ref: str = "", date: str = "") -> str:
    kind_norm = str(kind or "").strip().lower()
    if kind_norm not in DECISION_KINDS:
        raise invalid("Decision kind must be included, excluded, or decided.")
    clean_title = " ".join(str(title or "").split()).strip()
    if not clean_title:
        raise invalid("Decision title is required.")
    when = (date or datetime.now().strftime("%Y-%m-%d")).strip()
    meta_parts = [f"Date: {when}"]
    if ref and str(ref).strip():
        meta_parts.append(f"Ref: {' '.join(str(ref).split())}")
    lines = [
        f"- **[{kind_norm.upper()}]** {clean_title}",
        f"  - {' | '.join(meta_parts)}",
    ]
    if rationale and str(rationale).strip():
        lines.append(f"  - Rationale: {' '.join(str(rationale).split())}")
    return "\n".join(lines)


@functools.lru_cache(maxsize=16384)
def _run_summary(path, stamp):
    """Keep only what the vault list and board display, never the full prompt."""
    meta = _load_json(path, None)
    if not isinstance(meta, dict):
        raise ValueError("Unreadable run")  # Retry on the next scan, even with the same stamp.
    return {key: meta[key] for key in ("runId", "campaign", "route", "status", "phase", "title",
                                       "prUrl", "mainRepoPath", "repoPath", "noProject") if key in meta}


def _classify_run(meta: dict) -> tuple[str, str]:
    status = str(meta.get("status") or "").lower()
    phase = str(meta.get("phase") or "").lower()
    if status == "merged":
        return "merged", "Merged"
    if status in ("complete", "done"):
        return "other", "Done"
    if phase in ("ship", "ship-review") and status == "awaiting-gate":
        return "ship", "At Ship"
    if status in ("failed", "cancelled", "escalated"):
        return "failed", status.capitalize()
    if status == "running" or phase in ("build", "planning", "clarification", "launching"):
        return "running", "Running"
    return "other", (status or phase or "Idle").capitalize()


def _extract_linear_ref(meta: dict) -> str:
    for key in ("linearRef", "sourceRef", "title"):
        val = str(meta.get(key) or "")
        m = re.search(r"\b([A-Z]{2,10}-\d+)\b", val)
        if m:
            return m.group(1)
    return ""


def _normalize_linear_payload(linear: dict | None) -> dict | None:
    if not isinstance(linear, dict):
        return None
    issues = []
    for item in linear.get("issues") or []:
        if not isinstance(item, dict):
            continue
        state_val = item.get("state")
        if isinstance(state_val, dict):
            state_name = str(state_val.get("name") or "")
            state_type = str(state_val.get("type") or "")
        else:
            state_name = str(state_val or "")
            state_type = str(item.get("stateType") or "")
        assignee_val = item.get("assignee")
        assignee_name = assignee_val.get("name") if isinstance(assignee_val, dict) else str(assignee_val or "")
        issues.append({
            "id": str(item.get("id") or ""),
            "identifier": str(item.get("identifier") or ""),
            "title": str(item.get("title") or ""),
            "url": str(item.get("url") or ""),
            "state": state_name,
            "stateType": state_type,
            "assignee": assignee_name,
            "priority": item.get("priority"),
            "updatedAt": str(item.get("updatedAt") or ""),
        })
    done_count = sum(1 for i in issues if i["stateType"].lower() == "completed" or i["state"].lower() in ("done", "completed", "canceled", "cancelled"))
    total_count = len(issues) if issues else int(linear.get("issuesTotal") or 0)
    done_count = done_count if issues else int(linear.get("issuesDone") or 0)
    return {
        "projectId": str(linear.get("projectId") or linear.get("id") or ""),
        "projectName": str(linear.get("projectName") or linear.get("name") or ""),
        "teamName": str(linear.get("teamName") or ""),
        "key": str(linear.get("key") or ""),
        "url": str(linear.get("url") or ""),
        "description": str(linear.get("description") or ""),
        "state": str(linear.get("state") or "started"),
        "targetDate": features.day(linear.get("targetDate")),
        "completedAt": str(linear.get("completedAt") or ""),
        "issuesTotal": total_count,
        "issuesDone": done_count,
        "issues": issues,
        "syncedAt": str(linear.get("syncedAt") or now_iso()),
    }


def normalize_trigger(trigger: dict) -> dict:
    if not isinstance(trigger, dict):
        raise invalid("Trigger must be an object.")
    kind = str(trigger.get("type") or "").strip()
    if kind == "days":
        days = [d for d in (trigger.get("days") or []) if d in DAYS]
        if not days:
            raise invalid("Pick at least one weekday.")
        times = []
        for t in trigger.get("times") or []:
            if isinstance(t, str) and re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d", t.strip()):
                times.append(t.strip())
        if not times:
            raise invalid("Provide a valid HH:MM time.")
        weeks = trigger.get("everyWeeks", 1)
        if not isinstance(weeks, int) or weeks < 1 or weeks > 4:
            weeks = 1
        return {"type": "days", "days": days, "times": sorted(set(times)), "everyWeeks": weeks}
    if kind == "once":
        at = str(trigger.get("at") or "").strip()
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?", at):
            raise invalid("Provide a valid date/time (YYYY-MM-DDTHH:MM).")
        return {"type": "once", "at": at[:16]}
    if kind == "every":
        minutes = trigger.get("minutes")
        if not isinstance(minutes, int) or minutes < 5 or minutes > 10080:
            raise invalid("Interval minutes must be between 5 and 10080.")
        return {"type": "every", "minutes": minutes}
    if kind in ("run_merged", "run_finished", "milestone_complete"):
        return {"type": kind}
    raise invalid("Unsupported trigger type.")


def describe_trigger(trigger: dict) -> str:
    kind = trigger.get("type")
    if kind == "days":
        days = trigger.get("days") or []
        times = ", ".join(trigger.get("times") or [])
        if len(days) == 7:
            return f"Daily at {times}"
        if days == ["mon", "tue", "wed", "thu", "fri"]:
            return f"Weekdays at {times}"
        day_names = {"mon": "Monday", "tue": "Tuesday", "wed": "Wednesday", "thu": "Thursday",
                     "fri": "Friday", "sat": "Saturday", "sun": "Sunday"}
        label = ", ".join(day_names.get(d, d) for d in days)
        return f"Every {label} at {times}"
    if kind == "once":
        dt = parse_iso(trigger.get("at"))
        if dt:
            return "One-off reminder · " + dt.strftime("%a %b %d at %H:%M")
        return f"Once at {trigger.get('at')}"
    if kind == "every":
        return f"Every {trigger.get('minutes')} min"
    if kind == "run_merged":
        return "On merge to main"
    if kind == "run_finished":
        return "When linked run finishes"
    if kind == "milestone_complete":
        return "At 100% milestone"
    return "Custom trigger"


def next_fire_time(item: dict, now: datetime | None = None) -> datetime | None:
    if not item.get("enabled", True):
        return None
    now = now or datetime.now().astimezone()
    trigger = item.get("trigger") or {}
    kind = trigger.get("type")
    if kind == "once":
        dt = parse_iso(trigger.get("at"))
        if dt and not item.get("lastRun"):
            return dt
        return None
    if kind == "every":
        anchor = parse_iso(item.get("lastRun")) or parse_iso(item.get("createdAt")) or now
        return anchor + timedelta(minutes=int(trigger.get("minutes") or 60))
    if kind == "days":
        days = trigger.get("days") or []
        times = trigger.get("times") or []
        last = parse_iso(item.get("lastRun"))
        candidates = []
        for offset in range(0, 14):
            day = now.date() + timedelta(days=offset)
            if DAYS[day.weekday()] not in days:
                continue
            for clock in times:
                dt = parse_iso(f"{day.isoformat()}T{clock}")
                if not dt:
                    continue
                if dt <= now:
                    continue
                if last and dt <= last:
                    continue
                candidates.append(dt)
        return min(candidates) if candidates else None
    return None


def _one_at_a_time(change):
    """Hold the store's lock while ``change`` reads a file and writes it back:
    the scheduler, the page and a model upgrade all do so on their own threads."""
    @functools.wraps(change)
    def locked(self, *args, **kwargs):
        with self.lock:
            # Keep the key that authenticated this edit through nested saves.
            # Concurrent readers still use the original provider.
            if callable(self.encryption_key):
                self = copy(self)
                self.encryption_key = self._key()
            return change(self, *args, **kwargs)
    return locked


class Store:
    def __init__(self, orc_dir: Path | str, own_model=lambda model: model, *, encryption_key=None):
        """``own_model`` gives the release Orc now uses for a model it ships."""
        self.own_model = own_model
        self.encryption_key = encryption_key
        self.lock = threading.RLock()
        self.orc_dir = Path(orc_dir).expanduser()
        self.root = self.orc_dir / "campaigns"

    def _key(self) -> bytes | None:
        if callable(self.encryption_key):
            try:
                return self.encryption_key()
            except (OSError, ValueError) as error:
                raise CampaignError(409, "Cannot read the encryption key.", "unreadable") from error
        return self.encryption_key if isinstance(self.encryption_key, (bytes, bytearray)) else None

    def _rj(self, path: Path, default=None):
        # Board, undo and automation writers build on these reads. Only a
        # missing file can be treated as an empty starting point.
        try:
            if path.is_symlink():
                raise ValueError("symbolic link")
            return _load_json(path, self.encryption_key)
        except FileNotFoundError:
            return default
        except (OSError, ValueError) as error:
            raise CampaignError(409, f"Cannot read {path.name}. Check your encryption key.", "unreadable") from error

    def _wj(self, path: Path, value):
        _write_json(path, value, key=self._key())

    def _rt(self, path: Path, default=""):
        return _read_text(path, default, key=self.encryption_key)

    def _editable_text(self, slug, name):
        path = self._require_dir(slug) / name
        try:
            if path.is_symlink():
                raise ValueError("symbolic link")
            if orc_crypto is None:
                return path.read_text(encoding="utf-8")
            raw, _ = orc_crypto.read_maybe_encrypted_bytes(path, FILE_DOMAIN, self.encryption_key)
            return raw.decode("utf-8")
        except FileNotFoundError:
            return ""
        except (OSError, ValueError) as error:
            raise CampaignError(409, f"Cannot read {name}. Check your encryption key.", "unreadable") from error

    def _wa(self, path: Path, data: bytes):
        _write_atomic(path, data, key=self._key())

    def _ensure_root(self):
        self.root.mkdir(mode=0o700, parents=True, exist_ok=True)

    def _dir(self, slug: str) -> Path:
        if not isinstance(slug, str) or not SLUG_RE.fullmatch(slug):
            raise invalid("Invalid project slug.")
        folder = self.root / slug
        if folder.is_symlink():
            raise invalid("Invalid project path.")
        return folder

    def _require_dir(self, slug: str) -> Path:
        folder = self._dir(slug)
        if not folder.is_dir() or not (folder / CAMPAIGN_JSON).is_file():
            raise not_found(f"There is no vault '{slug}'.")
        return folder

    def slugs(self) -> list[str]:
        if not self.root.is_dir():
            return []
        out = []
        for entry in sorted(self.root.iterdir()):
            if entry.is_symlink() or not entry.is_dir():
                continue
            if SLUG_RE.fullmatch(entry.name) and (entry / CAMPAIGN_JSON).is_file():
                out.append(entry.name)
        return out

    def _readable_records(self):
        for slug in self.slugs():
            try:
                meta = self.load_meta(slug)
            except CampaignError:
                continue
            yield slug, meta

    def resolve(self, name):
        """The record `name` means to a command: its own id first, as every
        run and note from before vaults has it, or its vault's."""
        if name in self.slugs():
            return name
        for slug, meta in self._readable_records():
            if meta.get("vault") == name:
                return slug
        return name

    def load_meta(self, slug: str) -> dict:
        folder = self._require_dir(slug)
        data = self._rj(folder / CAMPAIGN_JSON)
        if not isinstance(data, dict):
            raise not_found(f"The record of '{slug}' cannot be read.")
        return features.public(data)

    @_one_at_a_time
    def save_meta(self, slug: str, meta: dict) -> dict:
        folder = self._require_dir(slug)
        meta["updatedAt"] = now_iso()
        self._wj(folder / CAMPAIGN_JSON, features.stored(meta, meta["updatedAt"]))
        return self.load_meta(slug)

    def saved_models(self, slug: str) -> set[str]:
        """Every model the feature runs on: its chat's and its automations'."""
        used = {item.get("model") for item in self.read_automations(slug)["items"] if item.get("action") != "remind"}
        return {model for model in (self.load_meta(slug).get("defaultModel") or DEFAULT_MODEL, *used) if model}

    @_one_at_a_time
    def move_model(self, slug: str, old: str, new: str):
        """Put ``new`` where the feature still runs on ``old``. The feature
        itself has not changed, so its place in the list stays."""
        meta = self.load_meta(slug)
        if (meta.get("defaultModel") or DEFAULT_MODEL) == old:
            self._wj(self._require_dir(slug) / CAMPAIGN_JSON,
                     features.stored({**meta, "defaultModel": new}, meta.get("updatedAt") or now_iso()))
        state = self.read_automations(slug)
        moved = [item for item in state["items"] if item.get("model") == old]
        for item in moved:
            item["model"] = new
        if moved:
            self.save_automations(slug, state)

    @_one_at_a_time
    def set_linear_projects(self, slug: str, projects: list[dict]) -> dict:
        """Replace the Linear projects a feature links, one entry per project."""
        meta = self.load_meta(slug)
        unique = {}
        for project in projects:
            payload = _normalize_linear_payload(project)
            if payload and payload["projectId"]:
                unique[payload["projectId"]] = payload
        meta["linearProjects"] = list(unique.values())
        return self.save_meta(slug, meta)

    @_one_at_a_time
    def set_done(self, slug: str, done: bool) -> dict:
        meta = self.load_meta(slug)
        features.mark(meta, done, now_iso())
        return self.save_meta(slug, meta)

    @_one_at_a_time
    def set_due(self, slug: str, due) -> dict:
        """Set or clear the deadline kept by hand. Linear owns a linked feature's deadline."""
        meta = self.load_meta(slug)
        if meta["linearProjects"]:
            raise invalid("Linear sets this project's deadline. Change the target date there.")
        if due in (None, ""):
            meta.pop("dueDate", None)
        elif not isinstance(due, str) or features.day(due) != due:
            raise invalid("Give the deadline as a date, such as 2027-01-15.")
        else:
            meta["dueDate"] = due
        return self.save_meta(slug, meta)

    @_one_at_a_time
    def set_notion_url(self, slug: str, url: str) -> dict:
        meta = self.load_meta(slug)
        meta["notionUrl"] = url
        return self.save_meta(slug, meta)

    @_one_at_a_time
    def rename(self, slug: str, name) -> dict:
        meta = self.load_meta(slug)
        meta["name"] = _clean_name(name)
        return self.save_meta(slug, meta)

    @_one_at_a_time
    def remove_repo(self, slug: str, repo: str) -> dict:
        """Unlink a repo. The repo and the project's runs in it stay as they are."""
        meta, wanted = self.load_meta(slug), features.real(repo)
        meta["repos"] = [known for known in meta["repos"] if features.real(known) != wanted]
        meta["repoLabels"] = {known: label for known, label in (meta.get("repoLabels") or {}).items() if known in meta["repos"]}
        return self.save_meta(slug, meta)

    @_one_at_a_time
    def add_repo(self, slug: str, repo: str) -> dict:
        """Link a repo, for the project's chat to read and its runs to work in."""
        meta = self.load_meta(slug)
        if features.real(repo) not in {features.real(known) for known in meta["repos"]}:
            meta["repos"].append(repo)
            meta.setdefault("repoLabels", {})[repo] = _repo_label(repo)
            meta = self.save_meta(slug, meta)
        return meta

    @_one_at_a_time
    def set_links(self, slug: str, links: list[str]) -> dict:
        """The web pages the user gave a vault to draw on."""
        return self.save_meta(slug, {**self.load_meta(slug), "links": list(links)})

    def find_by_linear(self, project_id: str) -> dict | None:
        """The feature that links Linear project `project_id`, open ones first."""
        found = [meta for _, meta in self._readable_records()
                 if any(project["projectId"] == project_id for project in meta["linearProjects"])]
        return min(found, key=lambda meta: meta["done"], default=None)

    def create(
        self,
        name: str,
        *,
        slug: str | None = None,
        repos: list[str] | None = None,
        linear: dict | None = None,
        linear_projects: list[dict] | None = None,
        due_date: str = "",
        seed_context: bool = True,
        brief: str = "",
        enable_presets: bool = False,
        default_model: str = "",
        default_effort: str = DEFAULT_EFFORT,
        vault: str = "",
        personal: bool = False,
        brought_from: str = "",
        dates: tuple[str, str] | None = None,
    ) -> dict:
        clean_name = _clean_name(name)
        if due_date and features.day(due_date) != due_date:
            raise invalid("Give the deadline as a date, such as 2027-01-15.")
        self._ensure_root()
        base_slug = slugify(slug or clean_name)
        candidate = base_slug
        suffix = 2
        while (self.root / candidate).exists():
            candidate = f"{base_slug[:55]}-{suffix}"
            suffix += 1
        folder = self._dir(candidate)
        folder.mkdir(mode=0o700, parents=True, exist_ok=False)
        (folder / DIAGRAMS_DIR).mkdir(mode=0o700, parents=True, exist_ok=True)

        clean_repos = []
        for r in repos or []:
            if isinstance(r, str) and r.strip():
                p = os.path.expanduser(r.strip())
                if p not in clean_repos:
                    clean_repos.append(p)
        repo_labels = {r: _repo_label(r) for r in clean_repos}
        linked = {}
        for payload in map(_normalize_linear_payload, [linear, *(linear_projects or [])]):
            if payload and payload["projectId"]:
                linked[payload["projectId"]] = payload
        norm_linear = features.summary(list(linked.values()))
        stamp = now_iso()
        made, changed = dates or (stamp, stamp)
        meta = {
            "schemaVersion": SCHEMA_VERSION,
            "slug": candidate,
            "name": clean_name,
            "createdAt": made,
            "updatedAt": changed,
            "repos": clean_repos,
            "repoLabels": repo_labels,
            "linear": norm_linear,
            "linearProjects": list(linked.values()),
            **({"dueDate": due_date} if due_date and not linked else {}),
            "linkedRuns": [],
            "defaultModel": default_model if MODEL_RE.fullmatch(str(default_model or "")) else self.own_model(DEFAULT_MODEL),
            "defaultEffort": default_effort if default_effort in EFFORTS else DEFAULT_EFFORT,
            "notionUrl": "",
            **({"vault": vault, "joined": True} if vault else {}),
            **({"broughtFrom": brought_from} if brought_from else {}),
            "contextUpdatedAt": stamp,
            "diagramSyncedAt": stamp,
        }
        clean_brief = str(brief or "").strip()[:4000]
        if personal:
            (folder / '.personal').touch(mode=0o600)
        self._wj(folder / CAMPAIGN_JSON, features.stored(meta, changed))
        if vault:
            # Its vault has the page and the notes: nothing here to begin with.
            self._wj(folder / AUTOMATIONS_JSON, {"items": [], "drafts": [], "firedEvents": {}})
            self._wj(folder / CHAT_JSON, {"turns": []})
            return self.detail(candidate)
        self._wa(folder / CONTEXT_MD, _seed_context(clean_name, clean_repos, norm_linear, seed_context, brief=clean_brief).encode("utf-8"))
        self._wa(folder / DECISIONS_MD, _seed_decisions(clean_name).encode("utf-8"))
        self._wa(folder / DIAGRAMS_DIR / "flow.mmd", _starter_mermaid(clean_name, clean_repos, norm_linear).encode("utf-8"))

        items = []
        if enable_presets:
            for preset in PRESETS:
                if not preset.get("recommended"):
                    continue
                if not norm_linear and preset.get("action") in ("linear_update", "linear_gap_alert"):
                    continue
                items.append(self._preset_item(preset, stamp))
        self._wj(folder / AUTOMATIONS_JSON, {"items": items, "drafts": [], "firedEvents": {}})
        self._wj(folder / CHAT_JSON, {"turns": []})
        return self.detail(candidate)

    def _preset_item(self, preset: dict, stamp: str | None = None) -> dict:
        return {
            "id": preset["id"],
            "presetId": preset["id"],
            "title": preset["title"],
            "trigger": dict(preset["trigger"]),
            "action": preset["action"],
            "target": preset.get("target", ""),
            "prompt": preset["prompt"],
            "model": self.own_model(preset["model"]),
            "effort": preset["effort"],
            "notify": bool(preset.get("notify")),
            "enabled": True,
            "createdAt": stamp or now_iso(),
            "lastRun": None,
            "lastResult": "",
        }

    @_one_at_a_time
    def delete(self, slug: str):
        """Move a project to the records' own .trash/, where it can be fetched back."""
        folder = self._require_dir(slug)
        trash = self.root / TRASH
        trash.mkdir(mode=0o700, exist_ok=True)
        os.replace(folder, trash / ("%s-%s-%s" % (slug, datetime.now().strftime("%Y%m%d-%H%M%S"), uuid.uuid4().hex[:4])))

    @_one_at_a_time
    def set_vault(self, slug: str, vault: str):
        """Name the vault this project is part of, keeping the record as it was
        in .before-vaults/ first. The project itself has not changed, so its
        place in the list stays."""
        meta, path = self.load_meta(slug), self._require_dir(slug) / CAMPAIGN_JSON
        kept = self.root / BEFORE_VAULTS / slug / CAMPAIGN_JSON
        if not kept.exists():
            _write_atomic(kept, path.read_bytes())
        self._wj(path, features.stored({**meta, "vault": vault, "joined": True}, meta.get("updatedAt") or now_iso()))

    def read_context(self, slug: str) -> str:
        folder = self._require_dir(slug)
        return self._rt(folder / CONTEXT_MD)

    @_one_at_a_time
    def save_context(self, slug: str, text: str) -> str:
        folder = self._require_dir(slug)
        if not isinstance(text, str):
            raise invalid("Context must be text.")
        raw = text.encode("utf-8")
        if len(raw) > CONTEXT_MAX_BYTES:
            raise invalid("context.md exceeds 256 KB.")
        meta = self.load_meta(slug)
        self._wa(folder / CONTEXT_MD, raw)
        meta["contextUpdatedAt"] = now_iso()
        self.save_meta(slug, meta)
        return text

    @_one_at_a_time
    def append_context(self, slug: str, addition: str, section: str | None = None) -> str:
        current = self._editable_text(slug, CONTEXT_MD).rstrip()
        add_clean = str(addition or "").strip()
        if not add_clean:
            return current
        if section:
            block = f"\n\n## {section.strip()}\n{add_clean}\n"
        else:
            block = f"\n\n{add_clean}\n"
        return self.save_context(slug, current + block)

    def read_decisions_text(self, slug: str) -> str:
        folder = self._require_dir(slug)
        return self._rt(folder / DECISIONS_MD)

    @_one_at_a_time
    def save_decisions_text(self, slug: str, text: str) -> list[dict]:
        folder = self._require_dir(slug)
        if not isinstance(text, str):
            raise invalid("Decisions must be text.")
        meta = self.load_meta(slug)
        self._wa(folder / DECISIONS_MD, text.encode("utf-8"))
        self.save_meta(slug, meta)
        return parse_decisions(text)

    @_one_at_a_time
    def append_decision(self, slug: str, kind: str, title: str, rationale: str = "", ref: str = "", date: str = "") -> dict:
        block = format_decision_block(kind, title, rationale=rationale, ref=ref, date=date)
        current = self._editable_text(slug, DECISIONS_MD).rstrip()
        if not current:
            meta = self.load_meta(slug)
            current = _seed_decisions(meta["name"]).rstrip()
        updated = current + "\n\n" + block + "\n"
        entries = self.save_decisions_text(slug, updated)
        return entries[-1] if entries else {}

    @_one_at_a_time
    def delete_decision(self, slug: str, decision_id: str) -> list[dict]:
        text = self._editable_text(slug, DECISIONS_MD)
        entries = parse_decisions(text)
        target = next((e for e in entries if e["id"] == decision_id), None)
        if not target:
            raise not_found("Decision entry not found.")
        updated = text.replace(target["raw"], "").strip()
        updated = re.sub(r"\n{3,}", "\n\n", updated) + "\n"
        return self.save_decisions_text(slug, updated)

    def list_diagrams(self, slug: str) -> list[dict]:
        folder = self._require_dir(slug) / DIAGRAMS_DIR
        if not folder.is_dir():
            return []
        rows = []
        for path in sorted(folder.iterdir()):
            if path.is_symlink() or not path.is_file() or not DIAGRAM_RE.fullmatch(path.name):
                continue
            stat = path.stat()
            rows.append({
                "name": path.name,
                "kind": "html" if path.suffix == ".html" else "mermaid",
                "content": self._rt(path),
                "updatedAt": datetime.fromtimestamp(stat.st_mtime).astimezone().isoformat(timespec="seconds"),
            })
        return rows

    def read_diagram(self, slug: str, name: str = "flow.mmd") -> dict:
        if not isinstance(name, str) or not DIAGRAM_RE.fullmatch(name):
            raise invalid("Diagram filename must end in .mmd or .html.")
        folder = self._require_dir(slug) / DIAGRAMS_DIR
        path = folder / name
        if path.is_symlink() or not path.is_file():
            raise not_found(f"Diagram '{name}' not found.")
        return {
            "name": name,
            "kind": "html" if name.endswith(".html") else "mermaid",
            "content": self._rt(path),
        }

    @_one_at_a_time
    def save_diagram(self, slug: str, name: str, content: str) -> dict:
        if not isinstance(name, str) or not DIAGRAM_RE.fullmatch(name):
            raise invalid("Diagram filename must end in .mmd or .html.")
        if not isinstance(content, str) or not content.strip():
            raise invalid("Diagram content cannot be empty.")
        raw = content.encode("utf-8")
        if len(raw) > DIAGRAM_MAX_BYTES:
            raise invalid("Diagram exceeds 128 KB.")
        folder = self._require_dir(slug)
        diag_dir = folder / DIAGRAMS_DIR
        diag_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
        self._wa(diag_dir / name, raw)
        meta = self.load_meta(slug)
        meta["diagramSyncedAt"] = now_iso()
        self.save_meta(slug, meta)
        return self.read_diagram(slug, name)

    def read_automations(self, slug: str) -> dict:
        folder = self._require_dir(slug)
        data = self._rj(folder / AUTOMATIONS_JSON)
        if not isinstance(data, dict):
            return {"items": [], "drafts": [], "firedEvents": {}}
        return {
            "items": list(data.get("items") or []),
            "drafts": list(data.get("drafts") or []),
            "firedEvents": dict(data.get("firedEvents") or {}),
        }

    @_one_at_a_time
    def save_automations(self, slug: str, data: dict) -> dict:
        folder = self._require_dir(slug)
        payload = {
            "items": list(data.get("items") or []),
            "drafts": list(data.get("drafts") or [])[:DRAFTS_LIMIT],
            "firedEvents": dict(data.get("firedEvents") or {}),
        }
        self._wj(folder / AUTOMATIONS_JSON, payload)
        return payload

    @_one_at_a_time
    def enable_preset(self, slug: str, preset_id: str) -> dict:
        preset = PRESETS_BY_ID.get(preset_id)
        if not preset:
            raise not_found("Preset not found.")
        state = self.read_automations(slug)
        existing = next((i for i in state["items"] if i.get("presetId") == preset_id or i.get("id") == preset_id), None)
        if existing:
            existing["enabled"] = True
            item = existing
        else:
            item = self._preset_item(preset)
            state["items"].append(item)
        self.save_automations(slug, state)
        return item

    @_one_at_a_time
    def add_automation(
        self,
        slug: str,
        *,
        title: str,
        trigger: dict,
        action: str,
        prompt: str = "",
        model: str = "",
        effort: str = "medium",
        notify: bool = True,
        target: str = "",
        enabled: bool = True,
    ) -> dict:
        clean_title = " ".join(str(title or "").split()).strip()[:100]
        if not clean_title:
            raise invalid("Automation title is required.")
        norm_trigger = normalize_trigger(trigger)
        valid_actions = {"linear_update", "notion_doc", "refresh_diagram", "refresh_context", "log_decisions", "remind", "linear_gap_alert"}
        if action not in valid_actions:
            raise invalid("Unsupported project automation action.")
        clean_model = str(model or "").strip()
        if not MODEL_RE.fullmatch(clean_model):
            clean_model = self.own_model(DEFAULT_AUTOMATION_MODEL)
        clean_effort = effort if effort in EFFORTS else "medium"
        item = {
            "id": uuid.uuid4().hex[:12],
            "title": clean_title,
            "trigger": norm_trigger,
            "action": action,
            "target": str(target or ""),
            "prompt": str(prompt or "").strip()[:4000],
            "model": clean_model,
            "effort": clean_effort,
            "notify": bool(notify),
            "enabled": bool(enabled),
            "createdAt": now_iso(),
            "lastRun": None,
            "lastResult": "",
        }
        state = self.read_automations(slug)
        state["items"].append(item)
        self.save_automations(slug, state)
        return item

    @_one_at_a_time
    def update_automation(self, slug: str, item_id: str, **changes) -> dict:
        state = self.read_automations(slug)
        item = next((i for i in state["items"] if i.get("id") == item_id), None)
        if not item:
            raise not_found("Automation not found.")
        for key in ("enabled", "notify", "lastRun", "lastResult", "title", "prompt", "model", "effort"):
            if key in changes and changes[key] is not None:
                item[key] = changes[key]
        if "trigger" in changes and changes["trigger"] is not None:
            item["trigger"] = normalize_trigger(changes["trigger"])
        self.save_automations(slug, state)
        return item

    @_one_at_a_time
    def delete_automation(self, slug: str, item_id: str):
        state = self.read_automations(slug)
        before = len(state["items"])
        state["items"] = [i for i in state["items"] if i.get("id") != item_id]
        if len(state["items"]) == before:
            raise not_found("Automation not found.")
        self.save_automations(slug, state)

    @_one_at_a_time
    def add_draft(self, slug: str, kind: str, title: str, body: str, *, automation_id: str = "", summary: str = "") -> dict:
        if kind not in ("linear_update", "notion_doc"):
            raise invalid("Draft kind must be linear_update or notion_doc.")
        draft = {
            "id": uuid.uuid4().hex[:12],
            "kind": kind,
            "title": str(title or "").strip()[:140] or ("Linear update draft" if kind == "linear_update" else "Notion doc draft"),
            "summary": str(summary or "").strip()[:200],
            "body": str(body or ""),
            "status": "ready",
            "automationId": str(automation_id or ""),
            "createdAt": now_iso(),
            "postedAt": None,
            "externalUrl": "",
        }
        state = self.read_automations(slug)
        state["drafts"].insert(0, draft)
        state["drafts"] = state["drafts"][:DRAFTS_LIMIT]
        self.save_automations(slug, state)
        return draft

    @_one_at_a_time
    def update_draft(self, slug: str, draft_id: str, **changes) -> dict:
        state = self.read_automations(slug)
        draft = next((d for d in state["drafts"] if d.get("id") == draft_id), None)
        if not draft:
            raise not_found("Draft not found.")
        for key in ("title", "body", "status", "postedAt", "externalUrl", "summary"):
            if key in changes and changes[key] is not None:
                draft[key] = changes[key]
        self.save_automations(slug, state)
        return draft

    @_one_at_a_time
    def delete_draft(self, slug: str, draft_id: str):
        state = self.read_automations(slug)
        before = len(state["drafts"])
        state["drafts"] = [d for d in state["drafts"] if d.get("id") != draft_id]
        if len(state["drafts"]) == before:
            raise not_found("Draft not found.")
        self.save_automations(slug, state)

    def read_chat(self, slug: str) -> list[dict]:
        """What was said in the chat a feature had before projects' chats were runs."""
        folder = self._require_dir(slug)
        data = self._rj(folder / CHAT_JSON, {})
        if isinstance(data, dict) and isinstance(data.get("turns"), list):
            return list(data["turns"])
        return []

    @_one_at_a_time
    def link_run(self, slug: str, run_id: str, *, link: bool = True) -> dict:
        if not isinstance(run_id, str) or not RUN_ID_RE.fullmatch(run_id):
            raise invalid("Invalid run ID.")
        meta = self.load_meta(slug)
        linked = list(meta.get("linkedRuns") or [])
        if link:
            if run_id not in linked:
                linked.append(run_id)
        else:
            linked = [r for r in linked if r != run_id]
        meta["linkedRuns"] = linked
        return self.save_meta(slug, meta)

    def _run_files(self, runs_dir):
        runs_root = Path(runs_dir).expanduser() if runs_dir else (self.orc_dir / "runs")
        if not runs_root.is_dir():
            return
        with os.scandir(runs_root) as entries:
            for entry in entries:
                if entry.is_dir(follow_symlinks=False):
                    yield entry.name, os.path.join(entry.path, "meta.json")

    def _run_metadata(self, runs_dir):
        for name, path in self._run_files(runs_dir):
            mpath = Path(path)
            meta = _read_json(mpath)
            if isinstance(meta, dict):
                yield meta.get("runId") or name, meta, mpath

    def run_summaries(self, runs_dir):
        """Read-only rows for the vault list and board, with the run's update time."""
        for name, path in self._run_files(runs_dir):
            # One check rejects symlinks and catches replacements even when
            # the new file has the same size and modification time.
            try:
                st = os.lstat(path)
                if not stat.S_ISREG(st.st_mode):
                    continue
                meta = _run_summary(path, (st.st_dev, st.st_ino, st.st_size, st.st_mtime_ns, st.st_ctime_ns))
            except (OSError, ValueError):
                continue
            yield meta.get("runId") or name, meta, st.st_mtime

    @staticmethod
    def _counts(buckets):
        counts = dict.fromkeys(("merged", "running", "ship", "failed", "other"), 0)
        for bucket in buckets:
            counts[bucket] += 1
        return {"total": sum(counts.values()), **counts}

    def resolve_linked_runs(self, slug: str, runs_dir: Path | str | None = None) -> tuple[list[dict], dict, list[dict]]:
        meta = self.load_meta(slug)
        explicit = list(meta.get("linkedRuns") or [])
        repos = {features.real(repo) for repo in meta.get("repos") or []}
        by_id = {}
        available = []
        for rid, rmeta, mpath in self._run_metadata(runs_dir):
            if rmeta.get("route") == CHAT_ROUTE:
                continue
            is_linked = rid in explicit or rmeta.get("campaign") == slug
            bucket, label = _classify_run(rmeta)
            try:
                mtime = mpath.stat().st_mtime
            except OSError:
                mtime = 0
            row = {
                "id": rid,
                "title": str(rmeta.get("title") or rid),
                "status": str(rmeta.get("status") or ""),
                "phase": str(rmeta.get("phase") or ""),
                "bucket": bucket,
                "stateLabel": label,
                "prUrl": str(rmeta.get("prUrl") or ""),
                "repoPath": str(rmeta.get("mainRepoPath") or rmeta.get("repoPath") or ""),
                "linearRef": _extract_linear_ref(rmeta),
                "updatedAt": datetime.fromtimestamp(mtime).astimezone().isoformat(timespec="seconds") if mtime else "",
                "_mtime": mtime,
            }
            if is_linked:
                by_id[rid] = row
            elif (not repos or features.real(row["repoPath"]) in repos) and rmeta.get("route") != "orchestration-worker":
                available.append(row)
        # Include explicit run IDs whose directory may not exist yet or was archived
        for rid in explicit:
            if rid not in by_id:
                by_id[rid] = {
                    "id": rid,
                    "title": rid,
                    "status": "unknown",
                    "phase": "",
                    "bucket": "other",
                    "stateLabel": "Linked",
                    "prUrl": "",
                    "repoPath": "",
                    "linearRef": "",
                    "updatedAt": "",
                    "_mtime": 0,
                }
        linked_rows = sorted(by_id.values(), key=lambda r: r["_mtime"], reverse=True)
        for row in linked_rows:
            row.pop("_mtime", None)
        available = sorted(available, key=lambda r: r["_mtime"], reverse=True)[:40]
        for row in available:
            row.pop("_mtime", None)
        counts = self._counts(r["bucket"] for r in linked_rows)
        return linked_rows, counts, available

    def upcoming_items(self, slug: str, now: datetime | None = None) -> list[dict]:
        now = now or datetime.now().astimezone()
        state = self.read_automations(slug)
        upcoming = []
        for item in state["items"]:
            dt = next_fire_time(item, now)
            if dt:
                upcoming.append({
                    "id": item["id"],
                    "title": item["title"],
                    "action": item["action"],
                    "at": dt.isoformat(timespec="minutes"),
                    "whenLabel": dt.strftime("%a %H:%M") if (dt.date() - now.date()).days < 7 else dt.strftime("%a %b %d"),
                })
        upcoming.sort(key=lambda r: r["at"])
        return upcoming[:8]

    def counted(self, records, runs_dir) -> dict[str, dict]:
        """Add run counts to the requested records without loading their automations."""
        if not records:
            return {}
        runs = {}
        assigned = {}
        waiting, working = set(), set()
        for rid, run, _ in self.run_summaries(runs_dir):
            if run.get("route") == CHAT_ROUTE:
                continue
            runs[rid] = run
            if run.get("status") in ("awaiting-gate", "running"):
                (waiting if run["status"] == "awaiting-gate" else working).add(rid)
            slug = run.get("campaign")
            if isinstance(slug, str) and slug in records:
                assigned.setdefault(slug, set()).add(rid)
        rows = {}
        for slug, meta in records.items():
            linked = assigned.get(slug, set()).union(meta.get("linkedRuns") or [])
            counts = self._counts(_classify_run(runs[rid])[0] if rid in runs else "other" for rid in linked)
            rows[slug] = {**meta, "runCounts": counts, "needsYou": len(linked & waiting), "working": len(linked & working)}
        return rows

    def list(self, runs_dir: Path | str | None = None) -> list[dict]:
        counted = self.counted(dict(self._readable_records()), runs_dir)
        rows = []
        for slug, meta in counted.items():
            counts = meta["runCounts"]
            try:
                auto_state = self.read_automations(slug)
            except CampaignError:
                continue
            rows.append(meta)
            ready_drafts = sum(1 for d in auto_state["drafts"] if d.get("status") == "ready")
            linear = meta.get("linear") or {}
            total_issues = linear.get("issuesTotal") or 0
            done_issues = linear.get("issuesDone") or 0
            if total_issues > 0:
                pct = round((done_issues / total_issues) * 100)
            elif counts["total"] > 0:
                pct = round((counts["merged"] / counts["total"]) * 100)
            else:
                pct = 0
            meta.update({
                "readyDrafts": ready_drafts,
                "automationsCount": sum(1 for i in auto_state["items"] if i.get("enabled", True)),
                "progressPercent": pct,
            })
        rows.sort(key=lambda r: r.get("updatedAt") or "", reverse=True)
        rows.sort(key=features.by_deadline)
        return rows

    def run_facts(self, runs_dir: Path | str | None = None) -> list[dict]:
        """Where each run belongs and whether it is working or waiting on the user."""
        facts = []
        for _, run, path in self._run_metadata(runs_dir):
            repo = run.get("mainRepoPath") or run.get("repoPath")
            if not repo or run.get("noProject") or run.get("route") == "orchestration-worker":
                continue
            try:
                changed = datetime.fromtimestamp(path.stat().st_mtime).astimezone().isoformat(timespec="seconds")
            except OSError:
                changed = ""
            waiting = run.get("status") == "awaiting-gate"
            facts.append({"repo": features.real(repo), "needsYou": waiting, "at": changed,
                          "working": not waiting and _classify_run(run)[0] == "running"})
        return facts

    def detail(self, slug: str, runs_dir: Path | str | None = None) -> dict:
        meta = self.load_meta(slug)
        context_text = self.read_context(slug)
        decisions_text = self.read_decisions_text(slug)
        decisions = parse_decisions(decisions_text)
        diagrams = self.list_diagrams(slug)
        auto_state = self.read_automations(slug)
        runs, counts, available = self.resolve_linked_runs(slug, runs_dir)
        upcoming = self.upcoming_items(slug)
        linear = meta.get("linear") or {}
        total_issues = linear.get("issuesTotal") or 0
        done_issues = linear.get("issuesDone") or 0
        if total_issues > 0:
            pct = round((done_issues / total_issues) * 100)
        elif counts["total"] > 0:
            pct = round((counts["merged"] / counts["total"]) * 100)
        else:
            pct = 0
        items_with_meta = []
        for item in auto_state["items"]:
            items_with_meta.append({
                **item,
                "whenLabel": describe_trigger(item.get("trigger") or {}),
            })
        enabled_preset_ids = {i.get("presetId") or i.get("id") for i in auto_state["items"]}
        return {
            "campaign": {
                **meta,
                "runCounts": counts,
                "progressPercent": pct,
            },
            "context": context_text,
            "decisions": decisions,
            "decisionsText": decisions_text,
            "decisionCounts": {
                "included": sum(1 for d in decisions if d["kind"] == "included"),
                "excluded": sum(1 for d in decisions if d["kind"] == "excluded"),
                "decided": sum(1 for d in decisions if d["kind"] == "decided"),
            },
            "diagrams": diagrams,
            "automations": items_with_meta,
            "drafts": auto_state["drafts"],
            "presets": [p for p in PRESETS if p["id"] not in enabled_preset_ids],
            "upcoming": upcoming,
            "runs": runs,
            "availableRuns": available,
            "chat": self.read_chat(slug),
        }

    def campaign_for_run(self, run_id: str, meta: dict | None = None) -> dict | None:
        explicit_slug = (meta or {}).get("campaign") if isinstance(meta, dict) else None
        if explicit_slug and SLUG_RE.fullmatch(str(explicit_slug)):
            with contextlib.suppress(CampaignError):
                return self.load_meta(explicit_slug)
        if not run_id:
            return None
        for _, cmeta in self._readable_records():
            if run_id in (cmeta.get("linkedRuns") or []):
                return cmeta
        return None
