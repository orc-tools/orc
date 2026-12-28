"""Codex-owned transcripts and cumulative token usage for API estimates."""

from functools import lru_cache
import json
import re
from pathlib import Path

import codex_questions
import run_chat
import run_subagents
import stat_cache
import token_usage


# Skip the large tool records by their header. Let the JSON decoder handle
# other layouts and escapes so we never miss a model, owner or usage change.
_TOOL_RECORD = re.compile(
    r'^\s*\{\s*(?:"timestamp"\s*:\s*"[^"\\]*"\s*,\s*)?"type"\s*:\s*'
    r'(?:"response_item"|"event_msg"\s*,\s*"payload"\s*:\s*\{\s*"type"\s*:\s*"item_(?:started|completed)")')


def transcripts(thread_id):
    if not isinstance(thread_id, str) or not codex_questions.THREAD_ID.fullmatch(thread_id):
        return {}
    main = run_chat.codex_rollout(thread_id)
    if main is None:
        return {}
    homes = codex_questions.homes()
    roots = run_subagents.codex_session_roots(homes)
    candidates = {thread_id: main, **dict(run_subagents.codex_children(thread_id, homes))}
    sources = {}
    pending = list(candidates)
    for ident in pending:
        if len(sources) >= 128:
            break
        candidate = candidates[ident] or run_chat.codex_rollout(ident)
        if candidate is None:
            continue
        path = Path(candidate).resolve()
        if not any(path.is_relative_to(root) for root in roots) or not path.is_file():
            continue
        reader = run_chat.summary_reader("codex", path)
        with reader.lock:
            reader.poll()
            if reader.summary.id != ident:
                continue
            children = list(reader.summary.agents)
        sources[ident] = str(path)
        for child in children:
            if codex_questions.THREAD_ID.fullmatch(child) and child not in candidates:
                candidates[child] = None
                pending.append(child)
    return sources if thread_id in sources else {}


def token_totals(sources):
    models = {}
    seen_paths = set()
    for owner, path in sources.items():
        real = Path(path).resolve()
        if real in seen_paths:
            continue
        seen_paths.add(real)
        try:
            counts = _file_totals(owner, real, stat_cache.file_key(real))
        except OSError:
            continue
        for model, tokens in counts.items():
            _add(models, model, tokens, tokens["reasoning"])
    return models


def _add(models, model, tokens, reasoning):
    bucket = models.setdefault(model, token_usage.blank())
    token_usage.add(bucket, tokens)
    bucket["reasoning"] = bucket.get("reasoning", 0) + reasoning


@lru_cache(maxsize=256)
def _file_totals(owner, path, version):
    """A growing thread changes only its own counts. Include the owner in
    the key because one file can also contain another thread's history."""
    models = {}
    owned, model = False, "unknown"
    meter = token_usage.CodexMeter()
    with open(path, encoding="utf-8", errors="replace") as handle:
        for line in handle:
            if _TOOL_RECORD.match(line):
                continue
            try:
                record = json.loads(line)
            except ValueError:
                continue
            if not isinstance(record, dict) or not isinstance(record.get("payload"), dict):
                continue
            kind, payload = record.get("type"), record["payload"]
            if kind == "session_meta":
                owned = payload.get("id") == owner
            if not owned or payload.get("thread_id", owner) != owner:
                continue
            if kind == "turn_context":
                model = payload.get("model") or "unknown"
                continue
            if kind != "event_msg" or payload.get("type") != "token_count":
                continue
            info = payload.get("info")
            step = meter.step(info.get("total_token_usage") if isinstance(info, dict) else None)
            if step is None:
                continue
            tokens, reasoning, long_context = step
            if long_context:
                tokens["longContext"] = dict(tokens)
            _add(models, str(model), tokens, reasoning)
    return models
