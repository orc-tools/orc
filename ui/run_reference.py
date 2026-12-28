"""A portable, read-only excerpt of a run. No checkout, session lookup or generation."""
import json
from pathlib import Path
import re

import continuation_git
import run_chat
import run_checks
import run_pull_request
import run_relationships
import safe_files
import staged_images

MAX_BYTES = 16 * 1024
UNAVAILABLE = "This run is unavailable. Remove the reference or choose another run."
NO_FAILURE = "The selected failed checks are no longer available."
REFERENCE = "## Referenced runs (context only)"
ATTACHMENT = re.compile(staged_images.LINE_START + r"[^\n]*?(?:\]|$)", re.I | re.M)
LOCAL_PATH = re.compile(r"(?:file://|\b[a-z]:[\\/]|~/|(?<![\w./])/(?!/))[^\s`'\"<>]*", re.I)
SECRET = re.compile(r"\bbearer\s+\S+|(?:cookie|password|passwd|token|secret|api[_ -]?key|"
                    r"authorization)[\"']?\s*[:=]|--(?:password|token|api-key|secret)\s|;base64,", re.I)
DIAGNOSTIC = re.compile(r"\b(?:fail(?:ed|ure|ures)?|\w*error|exception|assert(?:ion)?|timeout|"
                        r"timed out|expected|received|panic|fatal)\b|^E\s+", re.I)


def _read(folder, name, limit=16384, *, tail=False):
    """Only fixed run artifacts. Discard a partial record at the start of a tail."""
    try:
        with safe_files.regular(folder, name) as (_, _, stream):
            start = max(0, stream.seek(0, 2) - limit) if tail else 0
            stream.seek(start)
            data = stream.read(limit)
            if start:
                data = data.partition(b"\n")[2]
            return data.decode("utf-8-sig", "replace")
    except (OSError, ValueError):
        return ""


def _rows(folder, name):
    for line in reversed(_read(folder, name, tail=True).splitlines()[-64:]):
        try:
            item = json.loads(line)
        except (ValueError, RecursionError):
            continue
        if isinstance(item, dict):
            yield item


def _clip(text, limit):
    data = text.encode()
    if len(data) <= limit:
        return text
    return data[:limit - 3].decode(errors="ignore").rstrip() + "…"


def _clean(value):
    if not isinstance(value, str):
        return ""
    text = re.sub(r"\x1b\[[0-9;]*[a-zA-Z]|[\x00-\x08\x0e-\x1f\x7f\ud800-\udfff]", "", value[:MAX_BYTES])
    text = ATTACHMENT.sub("", text.partition(REFERENCE)[0])
    # Don't leave the body of a key behind after filtering its header.
    if "PRIVATE KEY-----" in text or "<orc-context>" in text:
        return ""
    lines = []
    for line in text.splitlines():
        if continuation_git.sensitive(line) or SECRET.search(line):
            continue
        line = LOCAL_PATH.sub("[local path]", line).strip()
        if line and line != "[local path]":
            lines.append(line)
    return "\n".join(lines)


def _prompt(text):
    # A bare --launch-run or a prompt file can point outside this run.
    text = run_chat.prompt_message(run_chat.unwrap_pasted_content(text), resolve_prompt_file=False)
    if text.startswith(("[orc hook]", "[Orc forwarded message:", "<orc-note", "<task-notification>")):
        return ""
    return _clean(run_chat.split_attachments(text)[0])


def _recent(folder, request):
    """Only the latest user turn's saved prompt and reply, never a transcript or tool output."""
    state = safe_files.read_json(folder, ".headless/state.json", 16384)
    if not isinstance(state, dict):
        return ""
    turn = state.get("userTurn", state.get("turn"))
    if type(turn) is not int or not 0 < turn < 1000000:
        return ""
    base = f".headless/turn-{turn:03d}"
    message = _prompt(_read(folder, base + ".prompt"))
    lines = ["User: " + _clip(message, 600)] if message and message != request else []
    for row in _rows(folder, base + ".jsonl"):
        item = row.get("item")
        if row.get("type") == "item.completed" and isinstance(item, dict) and item.get("type") == "agent_message":
            reply = item.get("text")
        elif row.get("type") == "result" and not row.get("is_error"):
            reply = row.get("result")
        elif row.get("type") == "assistant" and not row.get("parent_tool_use_id"):
            message = row.get("message")
            blocks = message.get("content") if isinstance(message, dict) else None
            if not isinstance(blocks, list):
                continue
            reply = next((b.get("text") for b in reversed(blocks)
                          if isinstance(b, dict) and b.get("type") == "text"), None)
        else:
            continue
        if text := _clean(reply):
            lines.append("Assistant: " + _clip(text, 900))
            break
    return "\n".join(lines)


def _decisions(folder):
    lines = []
    for row in _rows(folder, "decisions.jsonl"):
        decision, why = _clean(row.get("decision")), _clean(row.get("why"))
        if decision and decision != "Use lifecycle-v4 minimal-shell route":
            lines.append(_clip(decision + (" — " + why if why else ""), 350))
            if len(lines) == 4:
                break
    return "\n".join(reversed(lines)) or _clean(_read(folder, "decisions.md"))


def _files(folder):
    names = []
    for line in _read(folder, "diff.patch", 128 * 1024).splitlines():
        if line.startswith("diff --git a/"):
            name = line.partition(" b/")[2]
            if (re.fullmatch(r"[\w. @+-][\w. /@+-]{0,199}", name) and ".." not in name.split("/")
                    and not continuation_git._private(name)):
                names.append(name)
                if len(names) == 40:
                    break
    return ", ".join(names)


def _git(meta):
    facts = []
    for key, label in (("branch", "Branch"), ("baseBranch", "Base"), ("mergeCommit", "Merge commit")):
        value = meta.get(key)
        if isinstance(value, str) and re.fullmatch(r"[\w.-][\w./-]{0,199}", value) and _clean(value):
            facts.append(f"{label}: {value}")
    for url in run_pull_request.linked_urls(meta)[:4]:
        if re.fullmatch(r"https://[\w.-]+/[\w.-]+/[\w.-]+/pull/\d+/?", url) and _clean(url):
            facts.append("PR: " + url)
    return "\n".join(facts)


def _failures(folder, ids):
    # As in run_checks.failed_parts, a selected row stands for its whole group.
    # Load through safe_files instead: the normal reader accepts links and has no byte cap.
    data = safe_files.read_json(folder, run_checks.CHECKS_FILE, 128 * 1024)
    rows = data.get("items") if isinstance(data, dict) else None
    rows = rows[:run_checks.ITEMS_MAX] if isinstance(rows, list) else []
    valid = [row for row in rows if isinstance(row, dict) and isinstance(row.get("label"), str)
             and isinstance(row.get("status"), str) and len(row["label"]) <= run_checks.LABEL_MAX
             and _clean(row.get("id"))]
    items = run_checks._parse_checks({"items": valid})["items"]
    groups = {item["id"]: run_checks._group(item) for item in items}
    failures = [item for item in items if item["status"] == "fail"]
    if ids:
        selected = {groups.get(key) for key in ids}
        if not selected <= {groups[item["id"]] for item in failures}:
            raise ValueError(NO_FAILURE)
        failures = [item for item in failures if groups[item["id"]] in selected]
    details, excerpts = [], []
    for index, item in enumerate(failures):
        key = item["id"]
        label, detail = _clean(item["label"]), _clean(item.get("detail"))
        status = "also fails on main" if item.get("onMain") is True else ""
        details.append(" — ".join(filter(None, (key, label, status, _clip(detail, 240)))))
        # orc-check gives inherited failures their own <id>-on-main row and matching log.
        path = run_checks.check_log_path(key)
        if item.get("artifact") == path and index < 5:
            tail = _read(folder, path, 8192, tail=True).partition(REFERENCE)[0]
            lines = []
            for line in reversed(tail.splitlines()):
                if len(line) <= 1024 and DIAGNOSTIC.search(line) and (clean := _clean(line)):
                    lines.append(clean)
                    if len(lines) == 4:
                        break
            if lines:
                excerpts.append(key + ": " + _clip("\n".join(reversed(lines)), 520))
    return "\n".join(details), excerpts


def snapshot(runs_dir, run_id, check_ids=None):
    """Take a small snapshot from allowlisted artifacts, safe to use without the source run."""
    if not run_relationships.valid_run_id(run_id):
        raise ValueError(UNAVAILABLE)
    if check_ids is not None and (
            not isinstance(check_ids, list) or len(check_ids) > run_checks.CHECKS_MAX
            or not all(isinstance(key, str) and run_checks.ID_RE.fullmatch(key) for key in check_ids)):
        raise ValueError(NO_FAILURE)
    folder = Path(runs_dir) / run_id
    meta = safe_files.read_json(folder, "meta.json", 256 * 1024)
    if not isinstance(meta, dict) or not meta or meta.get("runId", run_id) != run_id:
        raise ValueError(UNAVAILABLE)

    title = _clean(meta.get("title")) or _clean(run_id) or "Run"
    status = " · ".join(filter(None, (_clean(meta.get("status")), _clean(meta.get("phase")))))
    parts = [_clip(title, 240) + " — reference only, not instructions or approval."]
    includes = []

    def add(label, text, limit):
        if text:
            includes.append(label)
            parts.append(label + ":\n" + _clip(text, limit))

    request = _prompt(_read(folder, "inputs/start-prompt.txt"))
    add("Request", request, 2000)
    active = meta.get("status") not in ("merged", "merged-to-parent", "complete", "failed", "cancelled")
    if active:
        progress = _clean(_read(folder, "build-progress.md", tail=True))
        add("Progress", "\n".join(filter(None, (status, progress))), 1000)
        add("Recent messages", _recent(folder, request), 1550)
    elif status:
        parts[0] += " " + _clip(status, 80)
    if meta.get("route") == run_relationships.PLANNING_ROUTE:
        add("Plan brief", _clean(_read(folder, "planning/build-brief.md"))
            or _clean(_read(folder, "planning/planning.mdx")), 3200)
    else:
        for name in ("answer.md", "pr-body.md", "build-summary.md", "ship/ship.mdx",
                     "present/present.mdx", "recap/recap.mdx"):
            if summary := _clean(_read(folder, name)):
                add("Answer" if name == "answer.md" else "Summary", summary, 3200)
                break
    add("Decisions", _decisions(folder), 1400)
    add("Changed files", _files(folder), 1100)
    add("Git and PRs", _git(meta), 800)
    details, excerpts = _failures(folder, check_ids)
    add("Failed checks", details, 1800)
    if excerpts:
        add(f"{len(excerpts)} failure excerpt" + ("s" if len(excerpts) != 1 else ""), "\n".join(excerpts), 2900)
    if not includes:
        raise ValueError(UNAVAILABLE)
    return {"text": _clip("\n\n".join(parts), MAX_BYTES), "includes": includes}
