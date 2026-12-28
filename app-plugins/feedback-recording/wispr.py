"""Direct Wispr Flow OAuth 2.1 and Streamable HTTP MCP client for Feedback recording.

Feedback recording owns this connection directly: no separate plugin and no
Claude Code session runs. Orc registers dynamically with Wispr Flow's OAuth
server (RFC 7591 + PKCE S256), keeps secrets in macOS Keychain under a
config-scoped prefix, syncs lightweight meeting and Scratchpad note titles on
demand, and fetches full transcripts lazily into local feedback sessions.
"""
from __future__ import annotations

import datetime
import hashlib
import json
import os
import pwd
import re
import secrets
import tempfile
import threading
import time
from pathlib import Path

import keychain_secrets
import mcp_client
import mcp_oauth

DEFAULT_MCP_URL = "https://api.wisprflow.ai/connect/mcp"
SECRET_PREFIX = "orc-feedback-wispr."
REAL_CONFIG_DIR = os.path.join(pwd.getpwuid(os.getuid()).pw_dir, ".orc")
STATE_FILE = "wispr.json"
CLIENT_INFO = {"name": "orc", "title": "Orc", "version": "1.0"}
CALL_TIMEOUT = 30.0
INDEX_TTL = 300.0
MAX_ITEMS_PER_KIND = 25
MAX_TITLE = 80
LINE_LIMIT = 4000
WISPR_KEY_RE = re.compile(r"^wispr-[0-9a-f]{12}$")

NOT_CONNECTED = "Orc is not connected to Wispr Flow."
SIGN_IN_AGAIN = "Reconnect Wispr Flow in Feedback recordings."

_LINE_RE = re.compile(r"^(?:\[(\d{1,2}):(\d{2})(?::(\d{2}))?\]\s*)?(?:([^:\n]{1,40}):\s+)?(.+)$")


class WisprError(Exception):
    """A Wispr Flow step failed; str(exc) is a sentence for the user."""


class NotSignedIn(WisprError):
    def __init__(self, message=NOT_CONNECTED):
        super().__init__(message)


def item_key(kind: str, external_id: str) -> str:
    digest = hashlib.sha256(f"{kind}:{external_id}".encode("utf-8")).hexdigest()[:12]
    return f"wispr-{digest}"


def secret_prefix(path: str | Path) -> str:
    """``orc-feedback-wispr.`` for Orc's real settings folder, else a scoped
    prefix so tests and fixture homes never touch real Keychain items."""
    folder = os.path.realpath(os.path.dirname(os.path.dirname(str(path))))
    if folder == os.path.realpath(REAL_CONFIG_DIR):
        return SECRET_PREFIX
    digest = hashlib.sha256(folder.encode("utf-8")).hexdigest()[:10]
    return f"orc-feedback-wispr-{digest}."


def _utc_now(now: float | None = None) -> str:
    ts = time.time() if now is None else now
    return datetime.datetime.fromtimestamp(ts, datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _iso_time(value, fallback: str | None = None) -> str | None:
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        ts = float(value) / 1000.0 if value > 1e12 else float(value)
        return datetime.datetime.fromtimestamp(ts, datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    if not isinstance(value, str) or not value.strip():
        return fallback
    raw = value.strip()
    try:
        parsed = datetime.datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return fallback
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=datetime.timezone.utc)
    return parsed.astimezone(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


utc_iso = _iso_time


def _number(value) -> float | None:
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return float(value)
    if isinstance(value, str):
        raw = value.strip()
        parts = raw.split(":")
        if len(parts) in (2, 3) and all(p.isdigit() for p in parts):
            nums = [int(p) for p in parts]
            if len(nums) == 2:
                return float(nums[0] * 60 + nums[1])
            return float(nums[0] * 3600 + nums[1] * 60 + nums[2])
        try:
            return float(raw)
        except ValueError:
            return None
    return None


def _clean_title(value, fallback: str) -> str:
    if isinstance(value, str):
        compact = " ".join(value.split())
        if compact:
            return compact[:MAX_TITLE]
    return fallback


def _extract_payload(result: object):
    """Extract structured JSON from an MCP tools/call result."""
    if not isinstance(result, dict):
        return None
    if result.get("isError"):
        texts = [
            item.get("text", "").strip()
            for item in result.get("content") or []
            if isinstance(item, dict) and item.get("type") == "text"
        ]
        detail = next((t for t in texts if t), "Wispr Flow rejected the request.")
        raise WisprError(detail[:200])
    structured = result.get("structuredContent")
    if structured is not None:
        return structured
    texts = [
        item.get("text", "")
        for item in result.get("content") or []
        if isinstance(item, dict) and item.get("type") == "text" and isinstance(item.get("text"), str)
    ]
    for raw in texts:
        stripped = raw.strip()
        if not stripped:
            continue
        try:
            return json.loads(stripped)
        except ValueError:
            continue
    return "\n".join(texts).strip() if texts else None


def _unwrap_items(payload: object, kind: str) -> list:
    if isinstance(payload, list):
        return payload
    if isinstance(payload, dict):
        keys = ("meetings", "items", "results", "data", "events") if kind == "meeting" \
            else ("notes", "scratchpad_notes", "scratchpads", "items", "results", "data")
        for key in keys:
            val = payload.get(key)
            if isinstance(val, list):
                return val
        for val in payload.values():
            if isinstance(val, list):
                return val
    return []


def parse_index_items(result: object, kind: str, *, for_matching=False) -> list[dict]:
    """Normalize lightweight list entries from a Wispr MCP list/search response."""
    payload = _extract_payload(result)
    rows = _unwrap_items(payload, kind)
    fallback_title = "Untitled meeting" if kind == "meeting" else "Untitled note"
    normalized = []
    seen = set()
    for row in rows:
        if not isinstance(row, dict):
            continue
        ext_id = None
        for field in ("id", "meeting_id", "meetingId", "note_id", "noteId", "scratchpad_note_id", "uuid"):
            candidate = row.get(field)
            if isinstance(candidate, (str, int)) and str(candidate).strip():
                ext_id = str(candidate).strip()
                break
        if not ext_id:
            continue
        key = item_key(kind, ext_id)
        if key in seen:
            continue
        seen.add(key)
        raw_title = None
        for field in ("title", "name", "subject", "heading"):
            if isinstance(row.get(field), str) and row[field].strip():
                raw_title = row[field]
                break
        if raw_title is None:
            for field in ("summary", "preview", "snippet", "content", "text", "body"):
                if isinstance(row.get(field), str) and row[field].strip():
                    first_line = row[field].strip().splitlines()[0]
                    raw_title = first_line[:60]
                    break
        started = None
        # Wispr Flow's MCP sends meetings' times as `start` and `end`, and
        # Scratchpad notes only as `modified_at`.
        start_fields = ("started_at", "startedAt", "start_time", "startTime", "start")
        if not for_matching:
            start_fields += ("created_at", "createdAt", "date", "updated_at", "updatedAt", "modified_at", "modifiedAt")
        for field in start_fields:
            started = _iso_time(row.get(field))
            if started:
                break
        if for_matching and not started:
            continue
        updated = None
        for field in ("updated_at", "updatedAt", "modified_at", "modifiedAt", "edited_at", "editedAt"):
            updated = _iso_time(row.get(field))
            if updated:
                break
        duration = next((_number(row[key]) for key in ("duration_seconds", "durationSeconds", "duration")
                         if row.get(key) is not None), None)
        if for_matching and duration is None:
            end = _iso_time(row.get("ended_at") or row.get("endedAt") or row.get("end_time") or row.get("endTime") or row.get("end"))
            if end:
                duration = _seconds(end) - _seconds(started)
        if for_matching and duration is not None and duration <= 0:
            continue
        normalized.append({
            "key": key,
            "externalId": ext_id,
            "kind": kind,
            "title": _clean_title(raw_title, fallback_title),
            "startedAt": started or updated or "",
            "updatedAt": updated or started or "",
            "durationSeconds": int(duration) if duration is not None and duration >= 0 else None,
        })
    return normalized[:MAX_ITEMS_PER_KIND]


def _unwrap_detail_dict(payload: object, kind: str) -> dict:
    if not isinstance(payload, dict):
        return {"text": str(payload or "")}
    nested_key = "meeting" if kind == "meeting" else "note"
    for key in (nested_key, "scratchpad_note", "data", "item"):
        if isinstance(payload.get(key), dict):
            return payload[key]
    return payload


def parse_item_detail(result: object, kind: str, fallback: dict | None = None, *, transcript_only=False) -> dict:
    """Normalize a single Wispr meeting or Scratchpad note into session metadata and lines."""
    fallback = fallback or {}
    payload = _extract_payload(result)
    detail = _unwrap_detail_dict(payload, kind)
    fallback_title = fallback.get("title") or ("Untitled meeting" if kind == "meeting" else "Untitled note")
    title = _clean_title(
        detail.get("title") or detail.get("name") or detail.get("subject"),
        fallback_title,
    )
    started_at = (
        _iso_time(detail.get("started_at") or detail.get("startedAt") or detail.get("start_time") or detail.get("start")
                  or detail.get("created_at") or detail.get("createdAt") or detail.get("date")
                  or detail.get("modified_at") or detail.get("modifiedAt"))
        or fallback.get("startedAt")
        or _utc_now()
    )
    ended_at = _iso_time(detail.get("ended_at") or detail.get("endedAt") or detail.get("end_time") or detail.get("end")
                         or detail.get("updated_at") or detail.get("updatedAt"))

    lines = []
    speakers: dict[str, dict] = {}
    speaker_map: dict[str, str] = {}

    def register_speaker(name: str | None) -> tuple[str, str | None]:
        if not name or not name.strip():
            return "you", None
        cleaned = " ".join(name.split())[:80]
        if cleaned.lower() in ("you", "me"):
            return "you", "You"
        norm = cleaned.lower()
        if norm not in speaker_map:
            idx = len(speaker_map) + 1
            key = f"speaker-{idx}"
            speaker_map[norm] = key
            speakers[key] = {
                "key": key,
                "number": idx,
                "label": cleaned,
                "source": "manual",
                "voiceId": None,
                "voiceConsent": False,
            }
        key = speaker_map[norm]
        return key, speakers[key]["label"]

    raw_transcript = None
    for field in ("transcript", "utterances", "segments", "lines"):
        if detail.get(field) is not None:
            raw_transcript = detail[field]
            break

    if kind == "meeting" and isinstance(raw_transcript, list):
        cursor = 0.0
        for idx, row in enumerate(raw_transcript):
            if isinstance(row, str):
                text = row.strip()
                if not text:
                    continue
                lines.append({
                    "id": f"w-{idx + 1}",
                    "start": cursor,
                    "end": cursor + 2.0,
                    "text": text[:LINE_LIMIT],
                    "speaker": "you",
                })
                cursor += 2.0
                continue
            if not isinstance(row, dict):
                continue
            text = (row.get("text") or row.get("content") or row.get("utterance") or "").strip()
            if not text:
                continue
            start = _number(row.get("start") if row.get("start") is not None else row.get("start_time") or row.get("offset") or row.get("timestamp"))
            if start is None or start < 0:
                start = cursor
            end = _number(row.get("end") if row.get("end") is not None else row.get("end_time"))
            if end is None or end < start:
                end = start + 2.0
            cursor = max(cursor, end)
            raw_speaker = row.get("speaker_name") or row.get("speakerName") or row.get("speaker")
            if isinstance(raw_speaker, dict):
                raw_speaker = raw_speaker.get("name") or raw_speaker.get("label")
            speaker_key, speaker_label = register_speaker(raw_speaker if isinstance(raw_speaker, str) else None)
            entry = {
                "id": str(row.get("id") or f"w-{idx + 1}")[:40],
                "start": float(start),
                "end": float(end),
                "text": text[:LINE_LIMIT],
                "speaker": speaker_key,
            }
            if speaker_label:
                entry["speakerLabel"] = speaker_label
            lines.append(entry)

    if not lines and kind == "meeting" and isinstance(raw_transcript, str) and raw_transcript.strip():
        cursor = 0.0
        for idx, raw_row in enumerate(raw_transcript.splitlines()):
            stripped = raw_row.strip()
            if not stripped:
                continue
            match = _LINE_RE.match(stripped)
            if match:
                hh, mm, ss, spk, body = match.groups()
                if hh is not None and mm is not None:
                    if ss is not None:
                        start = float(int(hh) * 3600 + int(mm) * 60 + int(ss))
                    else:
                        start = float(int(hh) * 60 + int(mm))
                else:
                    start = cursor
                text = body.strip()
                speaker_key, speaker_label = register_speaker(spk)
            else:
                start = cursor
                text = stripped
                speaker_key, speaker_label = "you", None
            end = start + 2.0
            cursor = end
            entry = {
                "id": f"w-{idx + 1}",
                "start": start,
                "end": end,
                "text": text[:LINE_LIMIT],
                "speaker": speaker_key,
            }
            if speaker_label:
                entry["speakerLabel"] = speaker_label
            lines.append(entry)

    if not lines and not transcript_only:
        text_parts = []
        for field in ("content", "text", "body", "markdown", "note", "summary", "notes"):
            val = detail.get(field)
            if isinstance(val, str) and val.strip():
                text_parts.append(val.strip())
                break
        if kind == "meeting":
            actions = detail.get("action_items") or detail.get("actionItems")
            if isinstance(actions, list):
                for act in actions:
                    if isinstance(act, str) and act.strip():
                        text_parts.append(act.strip())
                    elif isinstance(act, dict) and isinstance(act.get("text") or act.get("title"), str):
                        text_parts.append((act.get("text") or act.get("title")).strip())
        combined = "\n".join(part for part in text_parts if part)
        cursor = 0.0
        for idx, raw_row in enumerate(combined.splitlines()):
            stripped = raw_row.strip()
            if not stripped:
                continue
            lines.append({
                "id": f"w-{idx + 1}",
                "start": cursor,
                "end": cursor + 2.0,
                "text": stripped[:LINE_LIMIT],
                "speaker": "you",
            })
            cursor += 2.0

    return {
        "title": title,
        "startedAt": started_at,
        "endedAt": ended_at,
        "lines": lines,
        "speakers": speakers,
    }


def _pick_tool(tools: dict[str, dict], preferred: tuple[str, ...], tokens: tuple[str, ...]) -> dict | None:
    for name in preferred:
        if name in tools:
            return tools[name]
    for name, tool in tools.items():
        lowered = name.lower()
        if all(tok in lowered for tok in tokens):
            return tool
    return None


def _build_list_args(tool: dict, limit: int = MAX_ITEMS_PER_KIND) -> dict:
    schema = tool.get("inputSchema") if isinstance(tool.get("inputSchema"), dict) else {}
    props = schema.get("properties") if isinstance(schema.get("properties"), dict) else {}
    required = set(schema.get("required") or []) if isinstance(schema.get("required"), list) else set()
    args: dict = {}
    for key in ("limit", "max_results", "maxResults", "page_size", "pageSize"):
        if key in props:
            args[key] = limit
            break
    for key in ("query", "search", "q"):
        if key in required and key not in args:
            args[key] = ""
    return args


def _build_get_args(tool: dict, external_id: str, kind: str) -> dict:
    schema = tool.get("inputSchema") if isinstance(tool.get("inputSchema"), dict) else {}
    props = schema.get("properties") if isinstance(schema.get("properties"), dict) else {}
    preferred = ("meeting_id", "meetingId", "id") if kind == "meeting" \
        else ("note_id", "noteId", "scratchpad_note_id", "scratchpadNoteId", "id")
    for key in preferred:
        if key in props:
            return {key: external_id}
    required = schema.get("required") if isinstance(schema.get("required"), list) else []
    if required:
        return {str(required[0]): external_id}
    if props:
        first = next(iter(props))
        return {first: external_id}
    return {"id": external_id}


def _seconds(iso: str) -> float:
    return datetime.datetime.fromisoformat(iso.replace("Z", "+00:00")).timestamp()


def _matches_recording(entry, start, end):
    # Allow time to switch apps. Use both boundaries when Wispr reports a duration.
    meeting_start = _seconds(entry["startedAt"])
    if abs(meeting_start - start) > 90 or meeting_start >= end:
        return False
    duration = entry["durationSeconds"]
    if duration is None:
        return True
    meeting_end = meeting_start + duration
    overlap = min(end, meeting_end) - max(start, meeting_start)
    return abs(meeting_end - end) <= 90 and overlap >= 0.75 * max(duration, end - start)


def _matching_passages(transcript, lines):
    """Keep only speech that also occurs in the local mic transcript."""
    def words(text):
        return re.findall(r"\w+", text.casefold())

    local = words(" ".join(row["text"] for row in transcript if not row.get("edited")))
    # Overlap windows so a passage can straddle a boundary, but unrelated
    # phrases from opposite ends of a recording cannot corroborate each other.
    windows = {}
    for i, pair in enumerate(zip(local, local[1:])):
        windows.setdefault(pair, set()).add(i // 32)
    passages = []
    remaining = 16000
    for line in lines:
        # Wispr may return one paragraph for the whole meeting. Check small
        # passages independently so a match cannot pull in the rest of a call.
        parts = line["text"].split()
        for offset in range(0, len(parts), 32):
            passage = " ".join(parts[offset:offset + 32])
            tokens = words(passage)
            matches = {}
            for pair in set(zip(tokens, tokens[1:])):
                for index in windows.get(pair, ()):
                    for window in (index, index + 1):
                        matches.setdefault(window, set()).update(pair)
            if not any(len(shared) >= max(4, len(tokens) / 2) for shared in matches.values()):
                continue
            remaining -= len(passage) + 1
            if remaining < 0:
                return passages
            passages.append(passage)
    return passages


class WisprLink:
    """One Orc home's Wispr Flow OAuth sign-in, cached index, and MCP caller."""

    WisprError = WisprError
    NotSignedIn = NotSignedIn

    def __init__(
        self,
        path: str | Path,
        *,
        mcp_url: str = DEFAULT_MCP_URL,
        read_secret=None,
        save_secret=None,
        delete_secret=None,
        opener=None,
        connection=None,
        clock=time.time,
    ):
        self.path = str(path)
        self.mcp_url = mcp_url
        self.prefix = secret_prefix(self.path)
        self.read_secret = read_secret or keychain_secrets.read
        self.save_secret = save_secret or keychain_secrets.save
        self.delete_secret = delete_secret or keychain_secrets.delete
        self.opener = opener
        self.connection_factory = connection or mcp_client.Connection
        self.clock = clock
        self._lock = threading.RLock()
        self._refresh_lock = threading.Lock()
        self._sync_lock = threading.Lock()
        self._auth_generation = 0
        self._secrets: dict[str, str | None] = {}
        self._pending: dict[str, dict] = {}
        self._connection = None
        self._tools: dict[str, dict] | None = None

    # -- persistence --

    def _meta(self) -> dict:
        try:
            with open(self.path, encoding="utf-8") as handle:
                data = json.load(handle)
        except (OSError, ValueError):
            return {}
        return data if isinstance(data, dict) else {}

    def _write(self, data: dict) -> None:
        directory = os.path.dirname(self.path)
        os.makedirs(directory, exist_ok=True)
        fd, tmp = tempfile.mkstemp(dir=directory, prefix=".wispr.")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as handle:
                json.dump(data, handle, indent=2)
            os.chmod(tmp, 0o600)
            os.replace(tmp, self.path)
        finally:
            if os.path.exists(tmp):
                os.unlink(tmp)

    def _secret(self, field: str) -> str | None:
        if field not in self._secrets:
            try:
                self._secrets[field] = self.read_secret(self.prefix + field)
            except keychain_secrets.SecretError:
                self._secrets[field] = None
        return self._secrets[field]

    def _set_secret(self, field: str, value: str | None) -> None:
        name = self.prefix + field
        if value:
            self.save_secret(name, value)
        else:
            try:
                self.delete_secret(name)
            except keychain_secrets.SecretError:
                pass
        self._secrets[field] = value or None

    def _drop_connection(self) -> None:
        connection, self._connection, self._tools = self._connection, None, None
        if connection is not None:
            connection.close()

    def close(self) -> None:
        with self._lock:
            self._drop_connection()

    def _forget_tokens(self, meta: dict) -> None:
        self._auth_generation += 1
        meta.pop("signIn", None)
        meta.pop("index", None)
        meta.pop("lastSyncAt", None)
        meta.pop("lastSyncEpoch", None)
        self._set_secret("access", None)
        self._set_secret("refresh", None)
        self._set_secret("client-secret", None)
        self._drop_connection()

    # -- status --

    def _connected_unlocked(self, meta: dict) -> bool:
        sign_in = meta.get("signIn")
        return bool(
            isinstance(sign_in, dict)
            and sign_in.get("mcpUrl") == self.mcp_url
            and (self._secret("access") or self._secret("refresh"))
        )

    def _sync_due_unlocked(self, meta: dict, *, allow_network: bool = True) -> bool:
        if not allow_network or not self._connected_unlocked(meta):
            return False
        last_epoch = meta.get("lastSyncEpoch")
        now = self.clock()
        return not (isinstance(last_epoch, (int, float)) and (now - float(last_epoch)) < INDEX_TTL)

    def connected(self) -> bool:
        with self._lock:
            return self._connected_unlocked(self._meta())

    def works(self) -> bool:
        """Whether the sign-in works now. One that ran out is renewed first,
        so this can wait on Wispr Flow."""
        try:
            return bool(self._token())
        except WisprError:
            return False

    def status(self, *, can_manage: bool = True, allow_network: bool = True, redirect_uri: str | None = None) -> dict:
        with self._lock:
            meta = self._meta()
            sign_in = meta.get("signIn") if isinstance(meta.get("signIn"), dict) else None
            hidden = meta.get("hidden") if isinstance(meta.get("hidden"), dict) else {}
            is_connected = self._connected_unlocked(meta)
            syncing = self._sync_lock.locked()
            return {
                "connected": is_connected,
                "signedInAt": (sign_in or {}).get("at") if is_connected else None,
                "lastSyncAt": meta.get("lastSyncAt") if is_connected else None,
                "syncing": syncing,
                "syncDue": self._sync_due_unlocked(meta, allow_network=allow_network) and not syncing,
                "notice": meta.get("notice"),
                "error": meta.get("lastError") if is_connected else None,
                "hiddenCount": len(hidden),
                "canManage": bool(can_manage),
                "allowNetwork": bool(allow_network),
                "redirectUri": redirect_uri,
            }

    def hidden_keys(self) -> set[str]:
        with self._lock:
            hidden = self._meta().get("hidden")
            return set(hidden.keys()) if isinstance(hidden, dict) else set()

    def hidden_items(self) -> list[dict]:
        with self._lock:
            hidden = self._meta().get("hidden")
            if not isinstance(hidden, dict):
                return []
            rows = [dict(v) for v in hidden.values() if isinstance(v, dict) and isinstance(v.get("key"), str)]
            rows.sort(key=lambda item: (item.get("startedAt") or "", item.get("hiddenAt") or ""), reverse=True)
            return rows

    # -- OAuth --

    def start(self, redirect_uri: str) -> str:
        with self._lock:
            meta = self._meta()
            prev = meta.get("signIn") if isinstance(meta.get("signIn"), dict) else {}
            saved_client = prev.get("client") if isinstance(prev.get("client"), dict) else None
            saved_disc = prev.get("discovery") if isinstance(prev.get("discovery"), dict) else None
        try:
            discovery = mcp_oauth.discover(self.mcp_url, opener=self.opener)
            client = None
            if saved_client and saved_client.get("client_id") and saved_client.get("redirect_uri") == redirect_uri \
                    and (saved_disc or {}).get("authorizationServer") == discovery.get("authorizationServer"):
                client = dict(saved_client)
                secret = self._secret("client-secret")
                if secret:
                    client["client_secret"] = secret
            if client is None:
                client = mcp_oauth.register(discovery, redirect_uri=redirect_uri, client_name="Orc", opener=self.opener)
            url, pending = mcp_oauth.start(discovery, client, redirect_uri=redirect_uri, now=self.clock())
        except mcp_oauth.OAuthError as error:
            raise WisprError(str(error)) from None
        now = self.clock()
        with self._lock:
            self._pending = {
                state: login for state, login in self._pending.items()
                if now - login["at"] < mcp_oauth.PENDING_TTL
            }
            self._pending[pending["state"]] = {
                "pending": pending,
                "discovery": discovery,
                "client": client,
                "mcpUrl": self.mcp_url,
                "at": now,
            }
        return url

    def finish(self, query: dict) -> dict | None:
        state = (query.get("state") or [""])[0]
        with self._lock:
            login = self._pending.pop(state, None)
        if login is None:
            return None
        error = (query.get("error") or [""])[0]
        if error:
            notice = {
                "ok": False,
                "text": "You did not let Orc connect to Wispr Flow." if error == "access_denied"
                else f"Wispr Flow did not sign you in ({error[:80]}).",
            }
        else:
            try:
                tokens = mcp_oauth.finish(
                    login["discovery"],
                    login["client"],
                    login["pending"],
                    code=(query.get("code") or [""])[0],
                    state=state,
                    iss=(query.get("iss") or [None])[0],
                    opener=self.opener,
                    now=self.clock(),
                )
                with self._lock:
                    meta = self._meta()
                    self._save_tokens(meta, login["discovery"], login["client"], login["mcpUrl"], tokens, fresh=True)
                notice = {"ok": True, "text": "Connected to Wispr Flow."}
            except (mcp_oauth.OAuthError, WisprError) as exc:
                notice = {"ok": False, "text": str(exc)}
            except (keychain_secrets.SecretError, OSError):
                notice = {"ok": False, "text": "Orc could not save the Wispr Flow sign-in. Try again."}
        with self._lock:
            meta = self._meta()
            meta["notice"] = notice
            self._write(meta)
        return notice

    def disconnect(self) -> None:
        with self._lock:
            meta = self._meta()
            self._forget_tokens(meta)
            meta.pop("notice", None)
            meta.pop("lastError", None)
            self._write(meta)

    def _save_tokens(self, meta: dict, discovery: dict, client: dict, mcp_url: str, tokens: dict, *, fresh: bool = False) -> None:
        previous = meta.get("signIn") if isinstance(meta.get("signIn"), dict) else {}
        if fresh:
            self._auth_generation += 1
        self._set_secret("access", tokens.get("access_token"))
        self._set_secret("refresh", tokens.get("refresh_token"))
        self._set_secret("client-secret", client.get("client_secret"))
        stored_client = {k: v for k, v in client.items() if k != "client_secret"}
        meta["signIn"] = {
            "mcpUrl": mcp_url,
            "discovery": discovery,
            "client": stored_client,
            "expiresAt": tokens.get("expires_at"),
            "scope": tokens.get("scope"),
            "at": _utc_now(self.clock()) if fresh else previous.get("at"),
        }
        meta.pop("notice", None)
        meta.pop("lastError", None)
        if fresh:
            meta.pop("lastSyncAt", None)
            meta.pop("lastSyncEpoch", None)
        self._write(meta)
        self._drop_connection()

    # -- MCP transport --

    def _token(self, rejected: str | None = None) -> str:
        with self._lock:
            meta = self._meta()
            sign_in = meta.get("signIn")
            if not isinstance(sign_in, dict) or sign_in.get("mcpUrl") != self.mcp_url:
                raise NotSignedIn()
            access, refresh = self._secret("access"), self._secret("refresh")
            tokens = {
                "access_token": access,
                "refresh_token": refresh,
                "expires_at": sign_in.get("expiresAt"),
                "scope": sign_in.get("scope"),
            }
            if access and access != rejected and not mcp_oauth.expired(tokens, now=self.clock()):
                return access
            if not refresh:
                self._forget_tokens(meta)
                self._write(meta)
                raise NotSignedIn("Your Wispr Flow sign-in has expired. " + SIGN_IN_AGAIN)
            generation = self._auth_generation
            signed_in_at = sign_in.get("at")

        # Release self._lock during network OAuth renewal so status() and
        # cached session reads stay responsive, while serializing refreshes.
        with self._refresh_lock:
            with self._lock:
                if self._auth_generation != generation:
                    raise NotSignedIn()
                meta = self._meta()
                sign_in = meta.get("signIn")
                if (not isinstance(sign_in, dict) or sign_in.get("mcpUrl") != self.mcp_url
                        or sign_in.get("at") != signed_in_at):
                    raise NotSignedIn()
                access, refresh = self._secret("access"), self._secret("refresh")
                tokens = {
                    "access_token": access,
                    "refresh_token": refresh,
                    "expires_at": sign_in.get("expiresAt"),
                    "scope": sign_in.get("scope"),
                }
                if access and access != rejected and not mcp_oauth.expired(tokens, now=self.clock()):
                    return access
                if not refresh:
                    self._forget_tokens(meta)
                    self._write(meta)
                    raise NotSignedIn("Your Wispr Flow sign-in has expired. " + SIGN_IN_AGAIN)
                discovery = sign_in["discovery"]
                client = dict(sign_in.get("client") or {})
                client_secret = self._secret("client-secret")
                if client_secret:
                    client["client_secret"] = client_secret
                now = self.clock()

            try:
                fresh = mcp_oauth.refresh(discovery, client, tokens, opener=self.opener, now=now)
            except mcp_oauth.OAuthError as error:
                with self._lock:
                    if self._auth_generation != generation:
                        raise NotSignedIn() from None
                    meta = self._meta()
                    sign_in = meta.get("signIn")
                    if (not isinstance(sign_in, dict) or sign_in.get("mcpUrl") != self.mcp_url
                            or sign_in.get("at") != signed_in_at):
                        raise NotSignedIn() from None
                    if error.sign_in:
                        self._forget_tokens(meta)
                        self._write(meta)
                        raise NotSignedIn(f"Wispr Flow ended Orc's sign-in ({str(error).rstrip('.')}). {SIGN_IN_AGAIN}") from None
                raise WisprError(str(error)) from None

            with self._lock:
                if self._auth_generation != generation:
                    raise NotSignedIn()
                meta = self._meta()
                sign_in = meta.get("signIn")
                if (not isinstance(sign_in, dict) or sign_in.get("mcpUrl") != self.mcp_url
                        or sign_in.get("at") != signed_in_at):
                    raise NotSignedIn()
                self._save_tokens(meta, discovery, client, self.mcp_url, fresh)
                return fresh["access_token"]

    def _connect(self, token: str):
        with self._lock:
            connection = self._connection
            if connection is None or connection.closed or connection.url != self.mcp_url \
                    or connection.headers.get("Authorization") != "Bearer " + token:
                self._drop_connection()
                connection = self.connection_factory(
                    self.mcp_url,
                    {"Authorization": "Bearer " + token},
                    client_info=CLIENT_INFO,
                    timeout=CALL_TIMEOUT,
                )
                self._connection = connection
            return connection

    def _request(self, method: str, params: dict | None = None):
        rejected = None
        for attempt in (0, 1):
            token = self._token(rejected)
            connection = self._connect(token)
            try:
                if method == "tools/list":
                    return connection.list_all("tools/list", "tools")["items"]
                return connection.request(method, params)["result"]
            except mcp_client.TransportError as error:
                with self._lock:
                    if self._connection is connection:
                        self._drop_connection()
                if error.auth and attempt == 0:
                    rejected = token
                    continue
                if error.auth:
                    raise NotSignedIn("Wispr Flow turned Orc's sign-in away. " + SIGN_IN_AGAIN) from None
                raise WisprError(f"Wispr Flow could not be reached: {str(error).rstrip('.')}.") from None
            except mcp_client.McpError as error:
                raise WisprError(f"Wispr Flow answered with an error: {error.message.strip()[:200]}") from None
        raise AssertionError("unreachable")

    def tools(self) -> dict[str, dict]:
        with self._lock:
            if self._tools is not None and self._connection is not None and not self._connection.closed:
                return self._tools
        found = {
            tool["name"]: tool
            for tool in self._request("tools/list")
            if isinstance(tool, dict) and isinstance(tool.get("name"), str)
        }
        with self._lock:
            self._tools = found
        return found

    def _call_tool(self, name: str, arguments: dict):
        return self._request("tools/call", {"name": name, "arguments": arguments})

    # -- Index sync, hiding & lazy session materialization --

    def _meetings(self, tools, *, for_matching=False):
        names = ("list_meetings", "search_meetings", "list_recent_meetings")
        tool = _pick_tool(tools, names, ("meeting",))
        if not tool or "get" in tool["name"].lower():
            return []
        if for_matching and tool["name"] not in names:
            return []
        result = self._call_tool(tool["name"], _build_list_args(tool))
        return parse_index_items(result, "meeting", for_matching=for_matching)

    def _read_item(self, tools, entry, kind, *, transcript_only=False):
        external_id = str(entry["externalId"])
        if kind == "meeting":
            names = ("get_meeting", "fetch_meeting", "get_meeting_transcript")
            get_tool = _pick_tool(tools, names, ("get", "meeting"))
            if transcript_only and get_tool and get_tool["name"] not in names:
                raise WisprError("Wispr Flow did not expose a meeting transcript reader.")
        else:
            get_tool = _pick_tool(tools, ("get_scratchpad_note", "get_note", "fetch_note"), ("get", "scratchpad"))
        if get_tool is None:
            raise WisprError(f"Wispr Flow did not expose a tool to read this {kind}.")

        args = _build_get_args(get_tool, external_id, kind)
        if kind == "meeting":
            props = (get_tool.get("inputSchema") or {}).get("properties") or {}
            for name in ("include_transcript", "includeTranscript"):
                if name in props:
                    args[name] = True
                    break
        result = self._call_tool(get_tool["name"], args)
        return parse_item_detail(result, kind, entry, transcript_only=transcript_only)

    def match_status(self, summary):
        """Check whether one recent Wispr meeting matches this recording without fetching its transcript."""
        if not self.connected():
            return {"status": "disconnected"}
        start = _iso_time(summary.get("startedAt"))
        end = _iso_time(summary.get("endedAt"))
        if not start or not end or start >= end:
            return {"status": "none"}
        tools = self.tools()
        meetings = self._meetings(tools, for_matching=True)
        hidden = self.hidden_keys()
        start_seconds, end_seconds = _seconds(start), _seconds(end)
        candidates = [row for row in meetings if row["key"] not in hidden
                      and _matches_recording(row, start_seconds, end_seconds)]
        if not candidates:
            return {"status": "none"}
        if len(candidates) > 1:
            return {"status": "ambiguous", "count": len(candidates)}
        entry = candidates[0]
        return {
            "status": "matched",
            "meeting": {
                "title": entry.get("title") or "Untitled meeting",
                "startedAt": entry.get("startedAt"),
                "durationSeconds": entry.get("durationSeconds"),
            },
        }

    def feedback_passages(self, summary, transcript):
        """Read fresh evidence without importing a meeting or caching a pending transcript."""
        start = _iso_time(summary.get("startedAt"))
        end = _iso_time(summary.get("endedAt"))
        if not start or not end or start >= end or not self.connected():
            return []
        tools = self.tools()
        meetings = self._meetings(tools, for_matching=True)
        hidden = self.hidden_keys()
        start_seconds, end_seconds = _seconds(start), _seconds(end)
        candidates = [row for row in meetings if row["key"] not in hidden
                      and _matches_recording(row, start_seconds, end_seconds)]
        if len(candidates) != 1:
            return []
        entry = candidates[0]
        detail = self._read_item(tools, entry, "meeting", transcript_only=True)
        if entry["key"] in self.hidden_keys() or not self.connected():
            return []
        return _matching_passages(transcript, detail["lines"])

    def sync_index(self, *, force: bool = False, allow_network: bool = True) -> list[dict]:
        """Refresh lightweight titles and timestamps for meetings and Scratchpad notes."""
        with self._lock:
            meta = self._meta()
            if not self._connected_unlocked(meta):
                return []
            cached = meta.get("index") if isinstance(meta.get("index"), list) else []
            if not allow_network:
                return list(cached)
            if not force and not self._sync_due_unlocked(meta, allow_network=True):
                return list(cached)

        # Deduplicate simultaneous automatic refreshes without blocking callers.
        if not self._sync_lock.acquire(blocking=force):
            with self._lock:
                meta = self._meta()
                if not self._connected_unlocked(meta):
                    return []
                cached = meta.get("index") if isinstance(meta.get("index"), list) else []
                return list(cached)

        try:
            with self._lock:
                meta = self._meta()
                if not self._connected_unlocked(meta):
                    return []
                cached = meta.get("index") if isinstance(meta.get("index"), list) else []
                if not force and not self._sync_due_unlocked(meta, allow_network=True):
                    return list(cached)
                generation = self._auth_generation
                signed_in_at = (meta.get("signIn") or {}).get("at")
            try:
                tools = self.tools()
                items = self._meetings(tools)

                note_tool = _pick_tool(
                    tools,
                    ("list_scratchpad_notes", "search_scratchpad_notes", "list_notes", "search_notes"),
                    ("scratchpad",),
                )
                if note_tool is not None and "get" not in note_tool["name"].lower():
                    res = self._call_tool(note_tool["name"], _build_list_args(note_tool))
                    items.extend(parse_index_items(res, "note"))
                elif "search_scratchpad_notes" in tools:
                    res = self._call_tool("search_scratchpad_notes", _build_list_args(tools["search_scratchpad_notes"]))
                    items.extend(parse_index_items(res, "note"))

                items.sort(key=lambda item: (item.get("startedAt") or "", item["key"]), reverse=True)
                sync_at = _utc_now(self.clock())
                with self._lock:
                    meta = self._meta()
                    if (self._auth_generation != generation or not self._connected_unlocked(meta)
                            or (meta.get("signIn") or {}).get("at") != signed_in_at):
                        return []
                    meta["index"] = items
                    meta["lastSyncAt"] = sync_at
                    meta["lastSyncEpoch"] = self.clock()
                    meta.pop("lastError", None)
                    self._write(meta)
                return items
            except WisprError as exc:
                with self._lock:
                    meta = self._meta()
                    stale_auth = (
                        self._auth_generation != generation
                        or not self._connected_unlocked(meta)
                        or (meta.get("signIn") or {}).get("at") != signed_in_at
                    )
                    if not stale_auth:
                        meta["lastError"] = str(exc)
                        self._write(meta)
                if force:
                    raise
                return [] if stale_auth else list(cached)
        finally:
            self._sync_lock.release()

    def visible_index_items(self, existing_session_ids: set[str]) -> list[dict]:
        """Cached lightweight items that are not hidden and not yet saved locally."""
        with self._lock:
            if not self.connected():
                return []
            meta = self._meta()
            index = meta.get("index") if isinstance(meta.get("index"), list) else []
            hidden = meta.get("hidden") if isinstance(meta.get("hidden"), dict) else {}
            session_map = meta.get("sessionMap") if isinstance(meta.get("sessionMap"), dict) else {}
            visible = []
            for entry in index:
                if not isinstance(entry, dict) or not isinstance(entry.get("key"), str):
                    continue
                key = entry["key"]
                if key in hidden:
                    continue
                mapped = session_map.get(key)
                if isinstance(mapped, str) and mapped in existing_session_ids:
                    continue
                visible.append(entry)
            return visible

    def set_hidden(self, key: str, hidden: bool) -> None:
        if not WISPR_KEY_RE.fullmatch(key or ""):
            raise WisprError("Invalid Wispr Flow item key.")
        with self._lock:
            meta = self._meta()
            hidden_map = dict(meta.get("hidden") or {})
            if hidden:
                if key not in hidden_map:
                    index = meta.get("index") if isinstance(meta.get("index"), list) else []
                    found = next((row for row in index if isinstance(row, dict) and row.get("key") == key), None)
                    hidden_map[key] = {
                        "key": key,
                        "externalId": (found or {}).get("externalId") or "",
                        "kind": (found or {}).get("kind") or "meeting",
                        "title": (found or {}).get("title") or "Wispr Flow item",
                        "startedAt": (found or {}).get("startedAt") or "",
                        "hiddenAt": _utc_now(self.clock()),
                    }
            else:
                hidden_map.pop(key, None)
            meta["hidden"] = hidden_map
            self._write(meta)

    def remember_hidden_metadata(self, key: str, *, kind: str, title: str, started_at: str | None) -> None:
        """Ensure an already-materialized local Wispr session keeps its title when hidden."""
        with self._lock:
            meta = self._meta()
            hidden_map = dict(meta.get("hidden") or {})
            if key in hidden_map:
                entry = dict(hidden_map[key])
                if not entry.get("title") or entry.get("title") == "Wispr Flow item":
                    entry["title"] = title
                if not entry.get("startedAt") and started_at:
                    entry["startedAt"] = started_at
                entry["kind"] = kind
                hidden_map[key] = entry
                meta["hidden"] = hidden_map
                self._write(meta)

    def restore_all(self) -> None:
        with self._lock:
            meta = self._meta()
            meta["hidden"] = {}
            self._write(meta)

    def materialize_item(self, key: str, sessions_dir: Path, *, allow_network: bool = True) -> str:
        """Fetch full transcript/note text on demand and store as a local feedback session."""
        if not WISPR_KEY_RE.fullmatch(key or ""):
            raise WisprError("No such Wispr Flow item.")
        with self._lock:
            meta = self._meta()
            session_map = dict(meta.get("sessionMap") or {})
            existing_id = session_map.get(key)
            if isinstance(existing_id, str) and (sessions_dir / existing_id / "session.json").is_file():
                return existing_id
            index = meta.get("index") if isinstance(meta.get("index"), list) else []
            hidden = meta.get("hidden") if isinstance(meta.get("hidden"), dict) else {}
            entry = next((row for row in index if isinstance(row, dict) and row.get("key") == key), None)
            if entry is None and isinstance(hidden.get(key), dict) and hidden[key].get("externalId"):
                entry = hidden[key]
        if entry is None:
            raise WisprError("That Wispr Flow item is no longer in your recent list. Refresh Wispr Flow to check again.")
        if not allow_network:
            raise WisprError("Connect to the network in Orc to load this item from Wispr Flow.")
        if not self.connected():
            raise NotSignedIn()

        kind = "note" if entry.get("kind") == "note" else "meeting"
        parsed = self._read_item(self.tools(), entry, kind)

        session_id = time.strftime("%Y%m%d-%H%M%S", time.gmtime(self.clock())) + "-" + secrets.token_hex(3)
        folder = sessions_dir / session_id
        folder.mkdir(parents=True, exist_ok=True)
        transcript_payload = "".join(json.dumps(line) + "\n" for line in parsed["lines"])
        tmp_transcript = folder / "transcript.jsonl.tmp"
        tmp_transcript.write_text(transcript_payload, encoding="utf-8")
        tmp_transcript.replace(folder / "transcript.jsonl")

        session_meta = {
            "id": session_id,
            "app": "Wispr Flow",
            "title": parsed["title"],
            "windowTitle": None,
            "startedAt": parsed["startedAt"],
            "endedAt": parsed["endedAt"],
            "sources": {"video": False, "appAudio": False, "mic": True},
            "state": "saved",
            "stopReason": "stopped",
            "origin": "wispr",
            "kind": "wispr-note" if kind == "note" else "wispr-meeting",
            "wispr": {
                "key": key,
                "kind": kind,
                "externalId": str(entry["externalId"]),
                "fetchedAt": _utc_now(self.clock()),
            },
            "speakers": parsed["speakers"],
        }
        tmp_meta = folder / "session.json.tmp"
        tmp_meta.write_text(json.dumps(session_meta, indent=2), encoding="utf-8")
        tmp_meta.replace(folder / "session.json")

        with self._lock:
            meta = self._meta()
            session_map = dict(meta.get("sessionMap") or {})
            session_map[key] = session_id
            meta["sessionMap"] = session_map
            self._write(meta)
        return session_id
