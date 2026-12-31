"""The conversation behind a run, read back from its agent's own transcript.

Claude Code appends ``projects/<slug>/<session>.jsonl`` under the account's
config directory and Codex appends a rollout under ``~/.codex/sessions``. A Reader tails one of those
files from its last offset and keeps the chat items it has already parsed:
messages, tool calls, thinking, notices and turn ends. Every added or changed
item takes the next revision, so a poll naming the last revision it saw gets
only what changed, and a poll from another reader generation (a different
file, a truncated one, a restarted server) gets everything again.

Nothing here writes. The transcript stays the source of truth; an item is a
display projection of it, clipped so a long session stays a small payload.
Claude Code deletes transcripts it has not used for 30 days, so archiving a
settled run keeps the conversation in the run folder (``conversation_copy``):
a hard link to the original, or a gzipped copy where a link cannot be made.
Chat reads it once the original is gone.
"""
from __future__ import annotations

import base64
import binascii
import collections
import gzip
import hashlib
import itertools
import json
import os
import re
import secrets
import shlex
import stat
import sys
import threading
import time
import urllib.parse
from pathlib import Path

import claude_accounts
import codex_questions
import harnesses
import headless_session
import orc_context
import run_lifecycle
import run_notes
import run_subagents
import skill_commands
import staged_images

# A first read of a very long session finishes over the next polls instead of
# holding one request for seconds.
READ_BUDGET = 8 * 1024 * 1024
# A chat whose unread log is longer than one read opens on its last few
# minutes first: a second reader starts this far from the end and answers
# while the first one reads the whole log over the next polls.
TAIL_BYTES = 4 * 1024 * 1024
# Claude writes pasted images inline as base64, so a prompt line can run to
# megabytes. Anything longer than this is skipped rather than buffered.
LINE_LIMIT = 16 * 1024 * 1024
NO_MESSAGE = re.compile(rb'"type":"(?:tool_result|progress)"')
TEXT_LIMIT = 24000
OUTPUT_LIMIT = 4000
DETAIL_LIMIT = 4000
# The MCP tab replays an agent's MCP calls with their exact arguments, which
# the chat items only keep clipped; a call bigger than this is not offered.
MCP_ARGUMENTS_LIMIT = 32 * 1024
DIFF_LIMIT = 12000
PLAN_LIMIT = 24000
READERS_MAX = 96
WATERFALL_READERS_MAX = 96
# A conversation can start dozens of subagents, each with its own transcript.
# Their readers keep only a summary and live in their own cache, so they never
# push the conversation's reader out and force its next poll to start over.
SUMMARY_READERS_MAX = 512
# A session file appears a few seconds after launch; a miss is retried this
# often rather than globbing every project directory on every poll.
LOOKUP_RETRY_SECONDS = 2.0

# Where archiving keeps a run's conversation. Hidden, so the archive sweep
# never sends it to the Bin; named by session or thread id because a rescued
# run moves on to another one.
SAVED_LINK = ".transcript-%s.jsonl"
SAVED_TRANSCRIPT = SAVED_LINK + ".gz"
# Apps whose conversations Orc imports, by the name a session history entry
# records them under, and the divider between that conversation and Orc's.
IMPORT_SOURCES = {"t3code": "t3code"}
IMPORTED_DIVIDER = "Imported from %s. New messages continue in a fresh session"
RUN_ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,200}\Z")
SESSION_ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{7,127}\Z")
COMMAND_NAME = re.compile(r"<command-name>\s*(/?[^<\s]+)\s*</command-name>")
COMMAND_ARGS = re.compile(r"<command-args>(.*?)</command-args>", re.S)
LOCAL_STDOUT = re.compile(r"<local-command-stdout>(.*?)</local-command-stdout>", re.S)
BASH_INPUT = re.compile(r"<bash-input>(.*?)</bash-input>", re.S)
BASH_STDOUT = re.compile(r"<bash-stdout>(.*?)</bash-stdout>", re.S)
BASH_STDERR = re.compile(r"<bash-stderr>(.*?)</bash-stderr>", re.S)
TASK_SUMMARY = re.compile(r"<summary>(.*?)</summary>", re.S)
TASK_STATUS = re.compile(r"<status>(.*?)</status>", re.S)
AGENT_FROM = re.compile(r"<agent-message\s+from=\"([^\"]+)\"")
# The block bin/orc-chat-steer wraps each Chat message in when it hands a busy
# headless turn the message at its next tool call.
CHAT_STEER = re.compile(r"<orc-chat-message>\n(.*?)\n</orc-chat-message>", re.S)
RESCUE_HANDOFF = re.compile(r"^(?:[A-Za-z0-9][A-Za-z0-9._-]{0,120}\s+)?\[Orc rescue\](?:\s|$).*", re.S)
RESCUE_USER_PROMPT = re.compile(r"<orc-user-prompt>\n(.*?)\n</orc-user-prompt>", re.S)
ATTACHMENT_REFERENCE = re.compile("^" + staged_images.LINE_START + r" (/[^\]\r\n]+)\]\s*$", re.M)
LAUNCH = re.compile(
    r"--(?:launch-run|answer-follow-up)\s+[A-Za-z0-9][A-Za-z0-9._-]{0,120}\s+(.+)", re.S)
BARE_LAUNCH = re.compile(r"--launch-run\s+([A-Za-z0-9][A-Za-z0-9._-]{0,120})")
LEADING_COMMAND = re.compile(r"\s*([/$][a-z][a-z0-9:-]*)(?:\s+(.*))?\Z", re.S)
# Maximum size for a historical prompt passed via an orcPrompt: file path.
PROMPT_FILE_LIMIT = 262144
PROMPT_FILE_PATH = re.compile(r"(?:/|~/)[^\n]+\.md\Z")
PROMPT_FILE_MARKER = re.compile(r"^orcPrompt\s*:\s*([^#\r\n]+?)\s*(?:#.*)?$", re.M)
# Claude Code repeats the id on the closing tag; Codex does not.
PASTED_CONTENT = re.compile(
    r'<pasted_content\s+id="([A-Za-z0-9_-]+)"\s*>(.*?)</pasted_content(?:\s+id="\1")?\s*>', re.S)
# The block a gate page's form sends: ui/serve.py's serialize() writes the
# header, one "N. <question>?: <answer>" line per question, then Notes.
GATE_ANSWERS = re.compile(r"([A-Z][A-Za-z]{1,20}) answers \(([A-Za-z0-9][A-Za-z0-9._-]{0,120})\):\n(.*)\Z", re.S)
GATE_ANSWER_LINE = re.compile(r"(\d+)\. (.*?)\?: (.*)\Z", re.S)
# A Clarification answer is sent as a review: its own header and intent line,
# the same numbered lines, then the manifest the server appended.
CLARIFICATION_ANSWERS = re.compile(
    r"Clarification review \(([A-Za-z0-9][A-Za-z0-9._-]{0,120})\):\nIntent: answer clarification\n"
    r"(.*?)(?:\nAnswer manifest: \S+)?\Z", re.S)
# What the agent is sent when a paused run takes its next turn.
RESUME_NOTE = "[Orc] This run has resumed. Continue where you left off."
RESUME_LIMIT_UPDATE = re.compile(r"\nTime limit updated: finish within [^\n]+\.")
CHAT_SUBMISSION = re.compile(r"\nChat submission: ([0-9a-f]{32})"
                            r"(?=\nAnswer manifest: clarification-review/manifests/(clarification-[\w.-]+)\.json\Z)")
EXIT_CODE = re.compile(r"\AExit code (\d+)")
LEGACY_EXEC_CMD = re.compile(r"\"cmd\"\s*:\s*(\"(?:[^\"\\]|\\.)*\")")
LEGACY_EXEC_PREAMBLE = re.compile(r"\AScript completed\nWall time [^\n]*\nOutput:\n")
INTERRUPTED = ("[Request interrupted by user]",
               "[Request interrupted by user for tool use]")
DECLINED = "The user doesn't want to proceed with this tool use"
PLAN_COMMANDS = skill_commands.entry_commands(("orc-plan",))
# Archived transcripts can start with a skill that is no longer installed.
ORC_COMMANDS = skill_commands.ENTRY_COMMANDS | skill_commands.entry_commands(("orc-fork", "orc-ostack"))

_readers = collections.OrderedDict()
_tail_readers = collections.OrderedDict()
_summary_readers = collections.OrderedDict()
_waterfall_readers = collections.OrderedDict()
_readers_lock = threading.Lock()
_paths = {}

TIMESTAMP_BYTES = re.compile(rb'"timestamp"\s*:\s*"([^"\\]+)"')
CODEX_RESPONSE_ITEM = codex_questions.RESPONSE_ITEM
CODEX_SUMMARY_KEEP = re.compile(
    rb'"(?:session_meta|turn_context|task_started|task_complete|turn_aborted|token_count|sub_agent_activity)"')
CODEX_WATERFALL_KEEP = re.compile(
    rb'"(?:session_meta|turn_context|task_started|task_complete|turn_aborted|token_count|'
    rb'sub_agent_activity|user_message|agent_message|patch_apply_end|context_compacted|item_started|item_completed)"')
CLAUDE_SKIP_RECORD = re.compile(
    rb'^\s*\{(?:"(?:parentUuid|isSidechain|userType|cwd|sessionId|version|gitBranch|slug|uuid|'
    rb'timestamp|toolUseID|parentToolUseID)"\s*:\s*(?:"(?:[^"\\]|\\.)*"|true|false|null)\s*,\s*)*'
    rb'"type"\s*:\s*"(progress|file-history-snapshot|last-prompt|pr-link|api-request-blob|api-request)"')
CLAUDE_TOOL_RESULT_BYTES = re.compile(rb'"type"\s*:\s*"tool_result"')
CLAUDE_ASSISTANT_ROLE_BYTES = re.compile(rb'"role"\s*:\s*"assistant"')


def clip(text, limit):
    """At most ``limit`` characters, marking a cut with an ellipsis."""
    if not isinstance(text, str):
        return ""
    return text if len(text) <= limit else text[:limit - 1].rstrip() + "…"


IMAGE_DATA = re.compile(r"data:(image/(?:png|jpeg|webp|gif|bmp|avif));base64,([A-Za-z0-9+/=\s]+)\Z")


def image_blocks(value):
    if isinstance(value, list):
        for child in value:
            yield from image_blocks(child)
    elif isinstance(value, dict):
        if value.get("type") in ("input_image", "image"):
            url = value.get("image_url")
            source = value.get("source") or {}
            if isinstance(source, dict) and source.get("type") == "base64":
                url = "data:%s;base64,%s" % (source.get("media_type"), source.get("data"))
            if value.get("data") and value.get("mimeType"):
                url = "data:%s;base64,%s" % (value["mimeType"], value["data"])
            if isinstance(url, str) and IMAGE_DATA.fullmatch(url):
                yield url
        for key in ("output", "content", "result", "payload", "message", "item"):
            if key in value:
                yield from image_blocks(value[key])


def unwrap_pasted_content(text):
    match = PASTED_CONTENT.fullmatch(text.strip())
    return match.group(2).strip() if match else text


def gate_answers(text):
    """The answers a gate page sent, or None for any other message."""
    match = GATE_ANSWERS.fullmatch(text.strip())
    review = None if match else CLARIFICATION_ANSWERS.fullmatch(text.strip())
    if not match and not review:
        return None
    label, run_id, body = ((match.group(1), match.group(2), match.group(3)) if match
                           else ("Clarification", review.group(1), review.group(2)))
    answers, notes = [], None
    for line in re.split(r"\n(?=\d+\. |Notes: )", body):
        entry = GATE_ANSWER_LINE.fullmatch(line.strip())
        # An answer's images show under the card (the message's attachments),
        # so its words read without their paths.
        if entry and notes is None and int(entry.group(1)) == len(answers) + 1:
            answers.append({"question": clip(entry.group(2).strip() + "?", 2000),
                            "answer": clip(split_attachments(entry.group(3))[0].strip(), 4000)})
        elif line.startswith("Notes: ") and notes is None:
            notes = clip(split_attachments(line[len("Notes: "):])[0].strip(), 4000)
        else:
            return None
    if not answers and notes is None:
        return None
    result = {"label": label, "runId": run_id, "answers": answers}
    if notes:
        result["notes"] = notes
    return result


def unwrap_launch(arg, *, resolve_prompt_file=True):
    """The prompt an Orc launch carried, without its reservation flags.

    Launches carry ``/orc:run --launch-run <id> --quoted-prompt '<prompt>'``
    (or historical ``/orc --launch-run <id>``), and Chat on an answered
    question sends ``/orc:run --answer-follow-up <id> ...``; ``harness_context``
    and Chat unwrap them the same way."""
    bare = BARE_LAUNCH.fullmatch(arg.strip())
    if bare:
        # History scans use only inline text. A bare launch could name another run.
        if not resolve_prompt_file:
            return ""
        return reserved_brief(bare.group(1)) or arg
    match = LAUNCH.fullmatch(arg.strip())
    if not match:
        return arg
    rest = match.group(1).strip()
    if rest.startswith("--quoted-prompt"):
        try:
            parts = shlex.split(rest)
        except ValueError:
            return rest
        if len(parts) == 2 and parts[0] == "--quoted-prompt":
            return parts[1]
    return rest


def unwrap_answer_follow_up(text):
    """The message inside an ``/orc --answer-follow-up`` command, or ``text``
    itself when it is not one."""
    match = isinstance(text, str) and re.fullmatch(
        r"\s*[/$]orc(?::run)?\s+(--answer-follow-up\s.+)", text, re.S)
    return unwrap_launch(match.group(1)) if match else text


def prompt_message(prompt, *, resolve_prompt_file=True):
    """What the person asked for in a turn's saved prompt, without Orc's
    context and wrappers. Empty when the turn carried no message of theirs."""
    text = orc_context.strip(prompt or "").strip()
    match = LEADING_COMMAND.match(text)
    if match and match.group(1) in ORC_COMMANDS and match.group(2):
        message = unwrap_launch(match.group(2), resolve_prompt_file=resolve_prompt_file)
        if message != match.group(2):
            text = message
    text, _ = split_resume_note(text)
    if RESCUE_HANDOFF.match(text):
        draft = RESCUE_USER_PROMPT.search(text)
        text = draft.group(1) if draft else ""
    # A `!` command ran before its turn started, so there is nothing to redo.
    return "" if text.startswith("<bash-input>") else text.strip()


def reserved_brief(run_id):
    """The prompt orc-ui reserved for ``run_id``, or None."""
    runs = os.environ.get("ORC_RUNS_DIR") or os.path.join(os.path.expanduser("~"), ".orc", "runs")
    try:
        with open(os.path.join(runs, run_id, "inputs", "start-prompt.txt")) as handle:
            return handle.read(PROMPT_FILE_LIMIT).strip() or None
    except (OSError, UnicodeDecodeError):
        return None


def unwrap_forwarded(text):
    header, separator, body = text.partition("\n")
    if not separator or not header.startswith("[Orc forwarded message: ") or not header.endswith("]"):
        return text, None
    try:
        source = json.loads(header[len("[Orc forwarded message: "):-1])
    except ValueError:
        return text, None
    if not isinstance(source, dict) or not isinstance(source.get("runId"), str) or not re.fullmatch(
            r"[A-Za-z0-9][A-Za-z0-9._-]{0,120}", source["runId"]):
        return text, None
    message_id = source.get("messageId")
    if message_id is not None and (not isinstance(message_id, str) or len(message_id) > 512):
        return text, None
    return body, {key: source[key] for key in ("runId", "messageId") if source.get(key)}


def forwarded_prompt(run_id, message, items):
    text, attachments = split_attachments(message)
    original = next((item for item in reversed(items) if item.get("kind") == "user"
                     and item.get("text", "").strip() == text.strip()
                     and item.get("attachments", []) == attachments), None)
    source = {"runId": run_id}
    if original:
        source["messageId"] = original["id"]
    return "[Orc forwarded message: %s]\n%s" % (json.dumps(source), message)


def prompt_file_body(text):
    """The body of the marked Orc prompt file ``text`` names, or None.

    A context child launches with only its brief's path. Chat reads the file
    only when the hook would have accepted it as a prompt."""
    text = (text or "").strip()
    if not PROMPT_FILE_PATH.fullmatch(text):
        return None
    try:
        fd = os.open(os.path.expanduser(text), os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0))
    except OSError:
        return None
    with os.fdopen(fd, "rb") as handle:
        if not stat.S_ISREG(os.fstat(fd).st_mode):
            return None
        raw = handle.read(PROMPT_FILE_LIMIT + 1)
    if len(raw) > PROMPT_FILE_LIMIT:
        return None
    try:
        lines = raw.decode("utf-8-sig").splitlines(keepends=True)
    except UnicodeDecodeError:
        return None
    if not lines or lines[0].strip() != "---":
        return None
    closing = next((index for index, line in enumerate(lines[1:], 1)
                    if line.strip() in ("---", "...")), None)
    if closing is None or PROMPT_FILE_MARKER.findall("".join(lines[1:closing])) != ["true"]:
        return None
    return "".join(lines[closing + 1:]).strip() or None


def split_resume_note(text):
    """The message without the note Orc resumes a run with, and the item field
    that says Orc sent it. Queued messages follow the note in the same prompt."""
    if not text.startswith(RESUME_NOTE):
        return text, {}
    rest = text[len(RESUME_NOTE):]
    matched_limit = ""
    if rest.startswith("\nTime limit updated: "):
        match = RESUME_LIMIT_UPDATE.match(rest)
        if not match:
            return text, {}
        matched_limit = match.group(0)
        rest = rest[match.end():]
    if rest and not rest.startswith("\n\n"):
        return text, {}
    resumed = RESUME_NOTE + (" " + matched_limit.lstrip() if matched_limit else "")
    return rest.strip(), {"resumed": resumed}


def chat_submission(text):
    if text.startswith("Clarification review (") and (match := CHAT_SUBMISSION.search(text)):
        return text[:match.start()] + text[match.end():], {
            "chatSubmission": match[1], "chatManifest": match[2]}
    return text, {}


def note_view(text):
    """An ``orc-note`` marker as Chat shows it: the note's own text and who it
    is from, without the markup or the line written for the agent. None for
    any other message."""
    note = run_notes.parse_marker(text)
    if not note:
        return None
    return {"text": clip(note["text"], TEXT_LIMIT),
            "note": {key: clip(str(note.get(key) or ""), 600)
                     for key in ("id", "kind", "from", "label", "question")}}


def queued_view(items):
    """Queued follow-ups as Chat shows them: an answered question's
    ``/orc --answer-follow-up`` wrapper reads as the message it carries, and
    a note from another run reads as the note it carries, as it will once
    delivered. Only the view changes; the agent still receives the markup.
    Artifact-feedback batches stay tracked in the plan tray rather than as
    cancellable Chat queue items."""
    view = []
    for item in items:
        if not isinstance(item, dict) or item.get("source") == "artifact-feedback":
            continue
        note = note_view(item.get("text"))
        if note:
            view.append(dict(item, **note))
            continue
        text = unwrap_answer_follow_up(item.get("text"))
        text, resumed = split_resume_note(text or "")
        text, source = unwrap_forwarded(text)
        text, submission = chat_submission(text)
        view.append(dict(item, text=text, **submission, **resumed,
                         **({"forwardedFrom": source} if source else {})))
    return view


def needs_follow_up_task(text):
    """A fresh session cannot recover the proposal behind a bare confirmation."""
    message, _ = split_attachments(text)
    words = " ".join(re.findall(r"\w+", message.casefold()))
    return not words or message.strip() == "<agreed task>" or bool(re.fullmatch(
        r"(?:(?:yes|yeah|yep|yup|sure|ok|okay|please|great|sounds good|that works|"
        r"go ahead|go for it|do (?:it|that|this)|let s do (?:it|that)|proceed|"
        r"(?:start |open )?(?:a )?(?:separate|new|another) run|separate)(?: |$))+",
        words))


def split_attachments(text):
    """The prompt text and the attachment paths it references."""
    paths = ATTACHMENT_REFERENCE.findall(text or "")
    if not paths:
        return text, []
    return ATTACHMENT_REFERENCE.sub("", text).strip(), paths


def user_message(uid, at, text, *, command=None, steer=False, resolve_prompt_file=True):
    text, submission = (text, {}) if command else chat_submission(text)
    answers = None if command else gate_answers(text)
    text, attachments = split_attachments(text)
    item = {"id": uid, "kind": "user", "at": at, "text": clip(text, TEXT_LIMIT), **submission}
    if steer:
        item["steer"] = True
    elif resolve_prompt_file:
        body = prompt_file_body(text)
        if body:
            item["promptFile"] = {"body": clip(body, TEXT_LIMIT)}
    if command:
        item["command"] = command
    if answers:
        item["gateAnswers"] = answers
    if attachments:
        item["attachments"] = attachments[:12]
    return item


def display_path(path, cwd=None):
    """A path as a person reads it: relative inside the session's checkout,
    ``~``-shortened elsewhere."""
    if not isinstance(path, str) or not path:
        return ""
    if path.startswith("file://"):
        path = path[len("file://"):]
    if not os.path.isabs(path):
        return path
    if cwd:
        root = cwd.rstrip("/") + "/"
        if path.startswith(root):
            return path[len(root):]
    home = str(Path.home()).rstrip("/") + "/"
    if path.startswith(home):
        return "~/" + path[len(home):]
    return path


def diff_counts(lines):
    """Added and removed line counts for unified-diff body lines."""
    added = removed = 0
    for line in lines:
        if line.startswith("+") and not line.startswith("+++"):
            added += 1
        elif line.startswith("-") and not line.startswith("---"):
            removed += 1
    return added, removed


def _flatten(content):
    """Plain text from a Claude content value: a string or a block list."""
    if isinstance(content, str):
        return content
    if not isinstance(content, list):
        return ""
    parts = []
    for block in content:
        if isinstance(block, dict) and block.get("type") == "text":
            parts.append(block.get("text") or "")
    return "\n".join(parts)


def _compact_json(value):
    try:
        return json.dumps(value, ensure_ascii=False, separators=(", ", ": "))
    except (TypeError, ValueError):
        return ""


def mcp_arguments_fit(arguments):
    """Whether an MCP call's arguments are small enough to offer the call
    again: an agent's call, or a setup a run recorded."""
    return len(_compact_json(arguments)) <= MCP_ARGUMENTS_LIMIT


def _first_line(text, limit=240):
    text = (text or "").strip()
    return clip(text.split("\n", 1)[0], limit)


_NOTE_VERBS = {"ask": "Asked", "tell": "Told", "answer": "Answered"}


def sent_note(command):
    """The note an `orc-note ask|tell|answer` command sends, so the sender's
    Chat reads it as a note to that run rather than a shell line."""
    if not command or "orc-note" not in command:
        return None
    try:
        words = shlex.split(command)
    except ValueError:
        return None
    at = next((index for index, word in enumerate(words)
               if os.path.basename(word) == "orc-note"), None)
    if at is None or at + 1 >= len(words) or words[at + 1] not in _NOTE_VERBS:
        return None
    kind, rest, to, loose = words[at + 1], words[at + 2:], "", []
    skip = False
    for index, word in enumerate(rest):
        if skip:
            skip = False
        elif word in ("--to", "--run-dir", "--run-id", "--wait"):
            skip = True
            if word == "--to" and index + 1 < len(rest):
                to = rest[index + 1]
        elif word in ("&&", "||", ";", "|", "2>&1"):
            break
        elif not word.startswith("--"):
            loose.append(word)
    if not loose:
        return None
    if kind == "answer":
        return {"kind": kind, "id": loose[0], "text": " ".join(loose[1:])}
    return {"kind": kind, "to": to, "text": " ".join(loose)}


# Orchestrate's tools, which a coordinator calls to hand work to a worker
# and hear how it went. Chat shows each hand-off as a badge, not a tool line.
ORCHESTRATOR = "orc-orchestrator"
DELEGATE = "delegate_task"


def orchestrator_tool(name):
    """The orc-orchestrator tool a Claude MCP tool name calls, or None."""
    server, _, tool = name[len("mcp__"):].partition("__") if name.startswith("mcp__") else ("", "", "")
    return tool if server == ORCHESTRATOR and tool else None


def handoff_request(arguments):
    """What a delegate_task call asked for: its role, title and any agent or
    model it named. The task Orc starts says who really runs it."""
    data = arguments if isinstance(arguments, dict) else {}
    target = data.get("target") if isinstance(data.get("target"), dict) else {}
    role = data.get("role") if isinstance(data.get("role"), str) and data.get("role") else "general"
    handoff = {"role": clip(role, 40)}
    for key, value in (("title", data.get("title")), ("agent", target.get("providerInstanceId")),
                       ("model", target.get("model"))):
        if isinstance(value, str) and value:
            handoff[key] = clip(value, 200)
    return handoff


def _task_records(text):
    """The task records an orc-orchestrator tool answered with: one, or a list
    under `tasks`."""
    try:
        value = json.loads(text)
    except (TypeError, ValueError):
        return []
    rows = value.get("tasks") if isinstance(value, dict) and isinstance(value.get("tasks"), list) else [value]
    return [row for row in rows if isinstance(row, dict) and isinstance(row.get("taskId"), str)]


def handoff_task(handoff, task):
    """handoff with what Orc's task record says: the agent and model running
    it, its effort, its own run and how far it has got."""
    out = dict(handoff)
    selection = task.get("selection") if isinstance(task.get("selection"), dict) else {}
    request = task.get("request") if isinstance(task.get("request"), dict) else {}
    for key, value in (("taskId", task.get("taskId")), ("agent", selection.get("agent")),
                       ("model", selection.get("model")), ("effort", selection.get("effort")),
                       ("runId", task.get("childRunId")), ("state", task.get("state")),
                       ("startedAt", task.get("createdAt")), ("finishedAt", task.get("finishedAt")),
                       ("role", request.get("kind")), ("title", task.get("title") or request.get("title"))):
        if isinstance(value, str) and value:
            out[key] = clip(value, 200)
    return out


ADVISOR_STATUS = {"reading": "running", "answered": "done", "failed": "error", "dropped": "unanswered"}


def advisor_step(ask):
    """A Chat step's fields for one advisor ask (run_advisor.AdvisorLog.entry)."""
    return {"status": ADVISOR_STATUS.get(ask["status"], "running"), "endedAt": ask["endedAt"],
            "advisor": {key: ask[key] for key in ("model", "durationMs", "errorText") if ask.get(key) is not None}}


def describe_command(command, description=None, light=False):
    """(category, title, detail, extra) for a shell command tool call."""
    command = command or ""
    extra = {}
    if isinstance(description, str) and description.strip():
        extra["description"] = clip(description.strip(), 240)
    note = sent_note(command)
    if note:
        if not light:
            extra["note"] = {key: clip(value, 600) for key, value in note.items()}
        whom = note.get("to") or "note %s" % note.get("id", "")
        return ("command", _first_line("%s %s: %s" % (_NOTE_VERBS[note["kind"]], whom, note["text"]), 400),
                None if light else clip(command, DETAIL_LIMIT), extra)
    return "command", _first_line(command, 400), None if light else clip(command, DETAIL_LIMIT), extra


def describe_claude_tool(name, data, cwd, light=False, harness="claude"):
    """(category, title, detail, extra) for one Claude tool call."""
    data = data if isinstance(data, dict) else {}
    extra = {}
    if name == "Bash":
        return describe_command(data.get("command") or "", data.get("description"), light=light)
    if name in ("BashOutput", "KillShell", "KillBash"):
        return "command", name, None, extra
    if name == "Read":
        title = display_path(data.get("file_path"), cwd)
        offset, limit = data.get("offset"), data.get("limit")
        if isinstance(offset, int) and isinstance(limit, int):
            title += ":%d-%d" % (offset, offset + limit - 1)
        return "read", title, None, extra
    if name in ("Edit", "MultiEdit", "Write", "NotebookEdit"):
        path = data.get("file_path") or data.get("notebook_path")
        if not light and isinstance(path, str) and os.path.isabs(path):
            extra["fullPath"] = path
        return "edit", display_path(path, cwd), None, extra
    if name == "Grep":
        title = data.get("pattern") or ""
        if data.get("path"):
            title += " in " + display_path(data["path"], cwd)
        return "search", clip(title, 400), None, extra
    if name == "Glob":
        return "search", clip(data.get("pattern") or "", 400), None, extra
    if name == "WebFetch":
        return "web", clip(data.get("url") or "", 400), (
            None if light else clip(data.get("prompt") or "", DETAIL_LIMIT) or None), extra
    if name == "WebSearch":
        return "web", clip(data.get("query") or "", 400), None, extra
    if name in ("Agent", "Task"):
        title = data.get("description") or data.get("subagent_type") or "Agent"
        if not light and data.get("subagent_type"):
            extra["agentType"] = clip(data["subagent_type"], 80)
        return "agent", clip(title, 240), (
            None if light else clip(data.get("prompt") or "", DETAIL_LIMIT) or None), extra
    if name == "TodoWrite":
        if not light:
            todos = []
            for todo in data.get("todos") or []:
                if isinstance(todo, dict):
                    todos.append({"text": clip(todo.get("content") or todo.get("activeForm") or "", 300),
                                  "status": todo.get("status") if todo.get("status") in (
                                      "pending", "in_progress", "completed") else "pending"})
            extra["todos"] = todos[:50]
        return "todo", "Updated the task list", None, extra
    if name == "AskUserQuestion":
        questions = [q.get("question") for q in data.get("questions") or []
                     if isinstance(q, dict) and isinstance(q.get("question"), str)]
        title = questions[0] if questions else "Asked a question"
        detail = None if light else ("\n".join(questions[1:]) or None)
        return "question", clip(title, 400), clip(detail, DETAIL_LIMIT) if detail else None, extra
    if name == "advisor":
        return "advisor", "the advisor", None, extra
    if name == "ExitPlanMode":
        return "plan", "Proposed a plan", None if light else (clip(data.get("plan") or "", PLAN_LIMIT) or None), extra
    if name == "Skill":
        return "skill", clip(data.get("skill") or data.get("command") or "skill", 200), None, extra
    # Different agents use the same tool names with different arguments.
    tools = getattr(harnesses.chat_module(harness), "CHAT_TOOLS", {})
    if name in tools:
        return tools[name](data, cwd)
    if orchestrator_tool(name) == DELEGATE:
        handoff = handoff_request(data)
        if not light:
            extra["handoff"] = handoff
        task = data.get("task") if isinstance(data.get("task"), str) else ""
        return "handoff", clip(handoff.get("title") or handoff["role"], 240), (
            None if light else clip(task, DETAIL_LIMIT) or None), extra
    if name.startswith("mcp__"):
        _, _, rest = name.partition("__")
        server, _, tool = rest.partition("__")
        return "mcp", "%s · %s" % (server, tool or "tool"), (
            None if light else clip(_compact_json(data), DETAIL_LIMIT) or None), extra
    detail = None if light else (clip(_compact_json(data), DETAIL_LIMIT) if data else None)
    return "other", name, detail, extra


def _patch_lines(result):
    """Unified-diff body lines from a Claude edit result, if it has any."""
    hunks = result.get("structuredPatch") if isinstance(result, dict) else None
    lines = []
    if isinstance(hunks, list):
        for hunk in hunks:
            if not isinstance(hunk, dict):
                continue
            lines.append("@@ -%s,%s +%s,%s @@" % (
                hunk.get("oldStart", "?"), hunk.get("oldLines", "?"),
                hunk.get("newStart", "?"), hunk.get("newLines", "?")))
            lines.extend(line for line in hunk.get("lines") or [] if isinstance(line, str))
    return lines


class Reader:
    """Incremental chat items for one transcript file. With ``summary_only``
    it keeps the file's Summary and builds no items; with ``text_only`` it
    builds the message items alone, skipping the Summary, tools and thinking;
    with ``waterfall_only`` it builds only the lean items needed for the waterfall."""

    def __init__(self, harness, path, summary_only=False, text_only=False, start=0, waterfall_only=False,
                 *, resolve_prompt_file=True):
        self.resolve_prompt_file = resolve_prompt_file
        self.harness = harness
        self.path = path
        self.summary_only = summary_only
        self.text_only = text_only
        self.waterfall_only = waterfall_only
        # A reader of the log's end starts mid-file, inside some record.
        self.start = start
        self.lock = threading.Lock()
        self._reset(None)

    def _reset(self, identity):
        self.epoch = secrets.token_hex(4)
        self.identity = identity
        self.offset = self.start
        self.rev = 0
        self.items = []
        self._positions = {}
        # One position per revision, including edits to earlier tool calls.
        # Older cursors can always fall back to the items' own revisions.
        self._changes = collections.deque(maxlen=256)
        self.image_records = {}
        self.record_offset = 0
        self.discard_line = self.start > 0
        self.behind = False
        self.cwd = None
        self.last_notice = None
        self.pending_bash = None
        self.last_turn_start = None
        # Messages Claude Code queued, oldest first: [text, waited], where
        # waited means the agent replied while it sat in the queue.
        self.claude_enqueued = []
        self.codex_legacy = False
        self.packed_read = False
        self.read_stamp = None
        self._waterfall_cache = None
        self.summary = run_subagents.Summary()
        self.mcp_calls = {}
        self.handoffs = {}
        self.unreadable = 0
        self._gemini_line_sigs = []
        self._gemini_tail_text = None

    @property
    def cursor(self):
        return "%s:%d" % (self.epoch, self.rev)

    def _item(self, uid):
        position = self._positions.get(uid)
        return self.items[position] if position is not None else None

    def _bump(self, position):
        self._changes.append(position)
        self.rev += 1
        return self.rev

    def _add(self, item):
        # Command output belongs to the notice written just before it.
        self.last_notice = None
        position = self._positions.get(item["id"])
        if position is not None:
            existing = self.items[position]
            # Codex reports a tool call when it starts and again when it
            # ends, and the second report's time replaces the first.
            if item.get("kind") == "tool" and existing.get("at") != item.get("at"):
                item["startedAt"] = existing.get("startedAt") or existing.get("at")
            existing.update(item)
            existing["rev"] = self._bump(position)
            return existing
        position = len(self.items)
        item["rev"] = self._bump(position)
        self.items.append(item)
        self._positions[item["id"]] = position
        return item

    def _touch(self, item, **changes):
        item.update(changes)
        item["rev"] = self._bump(self._positions[item["id"]])

    def since(self, cursor):
        """(reset, items) a client holding ``cursor`` still needs."""
        epoch, _, rev = (cursor or "").partition(":")
        if epoch != self.epoch or not rev.isdigit():
            return True, [dict(item) for item in self.items]
        seen = int(rev)
        count = self.rev - seen
        if count <= 0:
            return False, []
        if count <= len(self._changes):
            # A client needs the latest value of each item in transcript order.
            positions = sorted(set(itertools.islice(reversed(self._changes), count)))
            return False, [dict(self.items[i]) for i in positions]
        return False, [dict(item) for item in self.items if item["rev"] > seen]

    def poll(self, budget=...):
        """Parse whatever the agent appended since the last poll."""
        if budget is ...:
            budget = READ_BUDGET
        packed = str(self.path).endswith(".gz")
        try:
            # A partial final line also waits here until the writer resumes.
            if self.read_stamp is not None and not self.behind:
                if self.read_stamp == self._file_stamp(os.stat(self.path)):
                    return True
            with open(self.path, "rb") as raw:
                stat = os.fstat(raw.fileno())
                identity = self._identity(stat)
                # A gzipped copy never grows and a refresh is a new file, so
                # once read to its end it has nothing more. Seeking a gzip
                # stream decompresses everything before the offset again.
                if packed and identity == self.identity and self.packed_read:
                    return True
                stream = gzip.GzipFile(fileobj=raw, mode="rb") if packed else raw
                # A gzipped copy's size on disk is not the offset's scale.
                size = None if packed else stat.st_size
                if identity != self.identity or (size is not None and size < self.offset):
                    if (self._track_gemini_lines() and self.items
                            and self._poll_gemini_incremental(raw=None if packed else raw,
                                                              identity=identity, budget=budget)):
                        return True
                    self._reset(identity)
                stream.seek(self.offset)
                self._consume_stream_lines(stream, size, packed, budget)
                self.read_stamp = self._file_stamp(stat)
        except (OSError, EOFError):
            return False
        return True

    def _track_gemini_lines(self):
        return (self.harness == "gemini" and not self.summary_only
                and not self.waterfall_only and not self.text_only and self.start == 0)

    @staticmethod
    def _gemini_line_sig(line):
        return len(line), hashlib.blake2b(line, digest_size=16).digest()

    @staticmethod
    def _gemini_simple_text_id(record):
        if not isinstance(record, dict) or record.get("type") != "assistant":
            return None
        if record.get("isApiErrorMessage"):
            return None
        message = record.get("message")
        if not isinstance(message, dict) or message.get("usage"):
            return None
        blocks = message.get("content")
        if not isinstance(blocks, list) or len(blocks) != 1:
            return None
        block = blocks[0]
        if not isinstance(block, dict) or block.get("type") != "text":
            return None
        text = (block.get("text") or "").strip()
        if not text or text == "(no content)":
            return None
        uid = record.get("uuid")
        return ("%s:0" % uid) if isinstance(uid, str) and uid else None

    def _feed_parsed_record(self, record, line):
        if isinstance(record, dict):
            try:
                if not self.text_only:
                    self.summary.feed(self.harness, record)
                if not self.summary_only:
                    if self.harness == "codex":
                        self._codex_record(record)
                    else:
                        self._claude_record(record)
                        self._claude_advisor()
            except Exception:  # noqa: BLE001 - a record shaped in a way the reader does not know
                self._unreadable(record)
        if self._track_gemini_lines():
            self._gemini_line_sigs.append(self._gemini_line_sig(line))
            text_id = self._gemini_simple_text_id(record)
            self._gemini_tail_text = (len(self._gemini_line_sigs) - 1, text_id) if text_id else None

    def _consume_stream_lines(self, stream, size, packed, budget):
        remaining = budget if budget is not None else 0
        last_skipped = None
        pending_response = None
        track_gemini = self._track_gemini_lines()
        while budget is None or remaining > 0:
            # Both streams yield bytes at the reader's (uncompressed) offset.
            self.record_offset = self.offset
            line = stream.readline(LINE_LIMIT)
            if not line:
                break
            if budget is not None:
                remaining -= len(line)
            if not line.endswith(b"\n"):
                if len(line) >= LINE_LIMIT or self.discard_line:
                    self.discard_line = True
                    self.offset += len(line)
                    continue
                break  # the agent is still writing this record
            self.offset += len(line)
            if self.discard_line:
                self.discard_line = False
                continue
            # A tool's result or progress holds no message: skipped
            # unparsed. Quotes inside a string are escaped, so text
            # that only mentions one cannot match; an agent's record is
            # always parsed, since a tool's input there could.
            if (self.text_only and self.harness != "codex" and NO_MESSAGE.search(line)
                    and b'"role":"assistant"' not in line):
                continue
            if self.harness != "codex":
                skip_match = CLAUDE_SKIP_RECORD.match(line)
                if skip_match and (skip_match.group(1) != b"progress" or b'"agent_progress"' not in line):
                    if b'"timestamp"' in line:
                        last_skipped = line
                    if track_gemini:
                        self._gemini_line_sigs.append(self._gemini_line_sig(line))
                        self._gemini_tail_text = None
                    continue
            if self.summary_only:
                if self.harness == "codex":
                    if CODEX_RESPONSE_ITEM.match(line) or not CODEX_SUMMARY_KEEP.search(line):
                        if b'"timestamp"' in line:
                            last_skipped = line
                        continue
                elif (self.harness == "claude" and not self.summary.calls and not self.summary.sends
                      and CLAUDE_TOOL_RESULT_BYTES.search(line)
                      and not CLAUDE_ASSISTANT_ROLE_BYTES.search(line)
                      and b"<task-notification>" not in line and b"Set effort level" not in line):
                    if b'"timestamp"' in line:
                        last_skipped = line
                    continue
            elif self.waterfall_only and self.harness == "codex":
                if not self.codex_legacy and (
                        CODEX_RESPONSE_ITEM.match(line) or not CODEX_WATERFALL_KEEP.search(line)):
                    if b'"timestamp"' in line:
                        last_skipped = line
                    continue
            elif self.harness == "codex" and not self.codex_legacy and CODEX_RESPONSE_ITEM.match(line):
                # Modern rollouts repeat the item events except for hook
                # context, tool images and timestamps. An image needs a third
                # object besides the record and its payload. Extra braces
                # in tool output just send us through the normal decoder.
                if self.text_only and b'"hooks.additional_context"' not in line:
                    continue
                payload_start = line.find(b"{", 1)
                if pending_response is None and line.find(b"{", payload_start + 1) < 0:
                    pending_response = line
                    continue
            try:
                record = json.loads(line)
            except (ValueError, UnicodeDecodeError):
                if track_gemini:
                    self._gemini_line_sigs.append(self._gemini_line_sig(line))
                    self._gemini_tail_text = None
                continue
            if isinstance(record, dict):
                last_skipped = None
                if pending_response and record.get("timestamp"):
                    pending_response = None
            self._feed_parsed_record(record, line)
        # No later timestamp superseded it. Keep the usual JSON validation
        # here too: a malformed final record must not advance the clock.
        if pending_response:
            try:
                self.summary.feed("codex", json.loads(pending_response))
            except ValueError:
                pass
        if last_skipped is not None:
            match = TIMESTAMP_BYTES.search(last_skipped)
            if match:
                try:
                    self.summary.updated = match.group(1).decode("utf-8")
                except UnicodeDecodeError:
                    pass
        # Only a spent budget means more is waiting. A half-written last
        # record is the agent mid-append, or a crash that left it so.
        self.behind = budget is not None and remaining <= 0 and (
            self.offset < size if size is not None else bool(stream.peek(1)))
        self.packed_read = packed and not self.behind

    @staticmethod
    def _file_stamp(stat):
        return stat.st_dev, stat.st_ino, stat.st_size, stat.st_mtime_ns, stat.st_ctime_ns

    def _identity(self, stat):
        """A value that differs once ``path`` holds another file. Orc often writes a Gemini
        transcript anew, and Linux can give the new file the old one's inode, so there
        any change counts."""
        return self._file_stamp(stat) if self.harness == "gemini" else (stat.st_dev, stat.st_ino)

    def _poll_gemini_tail_fast(self, raw, identity, budget):
        old_sigs = self._gemini_line_sigs
        if not old_sigs:
            return False
        raw.seek(0)
        matched = 0
        first_diff = None
        first_diff_start = 0
        while matched < len(old_sigs):
            pos = raw.tell()
            line = raw.readline(LINE_LIMIT)
            if not line or not line.endswith(b"\n"):
                return False
            if self._gemini_line_sig(line) != old_sigs[matched]:
                first_diff = line
                first_diff_start = pos
                break
            matched += 1
        size = os.fstat(raw.fileno()).st_size
        if matched == len(old_sigs):
            self.identity = identity
            self.offset = raw.tell()
            self._consume_stream_lines(raw, size, False, budget)
            return True
        if (matched == len(old_sigs) - 1 and first_diff is not None
                and self._gemini_tail_text is not None
                and self._gemini_tail_text[0] == matched):
            try:
                record = json.loads(first_diff)
            except (ValueError, UnicodeDecodeError):
                return False
            if self._gemini_simple_text_id(record) != self._gemini_tail_text[1]:
                return False
            self.identity = identity
            self.record_offset = first_diff_start
            self.offset = raw.tell()
            self._gemini_line_sigs.pop()
            self._gemini_tail_text = None
            self._feed_parsed_record(record, first_diff)
            self._consume_stream_lines(raw, size, False, budget)
            return True
        return False

    def _poll_gemini_incremental(self, raw=None, identity=None, budget=None):
        """Follow a changed Gemini transcript without dropping ``epoch``
        when the existing item ids still match at the prefix, so active chats
        stream only changed or appended items."""
        if raw is not None and identity is not None and self._poll_gemini_tail_fast(raw, identity, budget):
            self.read_stamp = identity
            return True
        fresh = Reader(self.harness, self.path, resolve_prompt_file=self.resolve_prompt_file)
        if not fresh.poll(budget=None):
            return False
        if len(fresh.items) < len(self.items):
            return False
        if not all(fresh.items[i]["id"] == self.items[i]["id"] for i in range(len(self.items))):
            return False
        for position, item in enumerate(fresh.items):
            if position < len(self.items):
                old = self.items[position]
                old_cmp = {k: v for k, v in old.items() if k != "rev"}
                new_cmp = {k: v for k, v in item.items() if k != "rev"}
                item["rev"] = old["rev"] if old_cmp == new_cmp else self._bump(position)
            else:
                item["rev"] = self._bump(position)
        self.identity = fresh.identity
        self.offset = fresh.offset
        self.behind = fresh.behind
        self.packed_read = fresh.packed_read
        self.cwd = fresh.cwd
        self.last_notice = fresh.last_notice
        self.pending_bash = fresh.pending_bash
        self.last_turn_start = fresh.last_turn_start
        self.claude_enqueued = fresh.claude_enqueued
        self.codex_legacy = fresh.codex_legacy
        self.read_stamp = fresh.read_stamp
        self._waterfall_cache = fresh._waterfall_cache
        self.summary = fresh.summary
        self.mcp_calls = fresh.mcp_calls
        self.handoffs = fresh.handoffs
        self.unreadable = fresh.unreadable
        self.image_records = fresh.image_records
        self.record_offset = fresh.record_offset
        self.discard_line = fresh.discard_line
        self.items = fresh.items
        self._positions = fresh._positions
        self._gemini_line_sigs = fresh._gemini_line_sigs
        self._gemini_tail_text = fresh._gemini_tail_text
        return True

    def _unreadable(self, record):
        """Skip a record this reader cannot parse, which usually means the
        agent CLI changed its transcript format, and say so in one notice
        rather than failing the whole conversation."""
        self.unreadable += 1
        if self.summary_only:
            return
        count = self.unreadable
        text = ("Orc could not read %s of this conversation, so part of it is missing here. %s may have "
                "changed its transcript format; `orc-harness-compat` checks."
                % ("1 entry" if count == 1 else "%d entries" % count,
                   "Codex" if self.harness == "codex" else "Claude Code"))
        found = self._item("unreadable")
        if found is None:
            at = record.get("timestamp") if isinstance(record.get("timestamp"), str) else None
            self._add({"id": "unreadable", "kind": "notice", "tone": "error", "at": at, "text": text})
        else:
            self._touch(found, text=text)

    # ---------- Claude Code ----------

    def _claude_record(self, record):
        if record.get("isSidechain"):
            return
        kind = record.get("type")
        if isinstance(record.get("cwd"), str):
            self.cwd = record["cwd"]
        if kind == "assistant":
            for entry in self.claude_enqueued:
                entry[1] = True
            self._claude_assistant(record)
        elif kind == "queue-operation":
            self._claude_queue_operation(record)
        elif kind == "user":
            self._claude_user(record)
        elif kind == "system":
            self._claude_system(record)
        elif kind == "attachment":
            self._claude_queued(record)
            self._claude_steered(record)

    def _claude_assistant(self, record):
        message = record.get("message")
        if not isinstance(message, dict):
            return
        at = record.get("timestamp")
        uid = record.get("uuid") or secrets.token_hex(6)
        blocks = message.get("content")
        if record.get("isApiErrorMessage"):
            if not self.waterfall_only:
                self._add({"id": uid, "kind": "notice", "tone": "error", "at": at,
                           "text": clip(_flatten(blocks) or "The model request failed", 600)})
            return
        if not isinstance(blocks, list):
            return
        if self.waterfall_only:
            for position, block in enumerate(blocks):
                if not isinstance(block, dict):
                    continue
                block_id = "%s:%d" % (uid, position)
                block_type = block.get("type")
                if block_type == "text":
                    text = (block.get("text") or "").strip()
                    if text and text != "(no content)":
                        self._add({"id": block_id, "kind": "assistant", "at": at})
                elif block_type in ("thinking", "redacted_thinking"):
                    self._add({"id": block_id, "kind": "thinking", "at": at})
                elif block_type in ("tool_use", "server_tool_use") and block.get("id"):
                    name = block.get("name") or "tool"
                    if name == "advisor" and self.summary.advisor.canonical(block["id"]) != block["id"]:
                        # Claude Code dropped an ask and made it again: one step.
                        continue
                    category, title, _detail, extra = describe_claude_tool(
                        name, block.get("input"), self.cwd, light=True, harness=self.harness)
                    item = {"id": "tool:" + block["id"], "kind": "tool", "at": at,
                            "name": name, "category": category, "title": title,
                            "status": "running"}
                    if extra.get("description"):
                        item["description"] = extra["description"]
                    self._add(item)
            return
        for position, block in enumerate(blocks):
            if not isinstance(block, dict):
                continue
            block_id = "%s:%d" % (uid, position)
            block_type = block.get("type")
            if block_type == "text":
                text = (block.get("text") or "").strip()
                if text and text != "(no content)":
                    self._add({"id": block_id, "kind": "assistant", "at": at,
                               "text": clip(text, TEXT_LIMIT)})
            elif self.text_only:
                continue
            elif block_type in ("thinking", "redacted_thinking"):
                item = {"id": block_id, "kind": "thinking", "at": at,
                        "text": clip((block.get("thinking") or "").strip(), DETAIL_LIMIT)}
                if isinstance(record.get("thinkingDurationMs"), (int, float)):
                    item["durationMs"] = int(record["thinkingDurationMs"])
                self._add(item)
            elif block_type in ("tool_use", "server_tool_use") and block.get("id"):
                name = block.get("name") or "tool"
                if name == "advisor" and self.summary.advisor.canonical(block["id"]) != block["id"]:
                    # Claude Code dropped an ask and made it again: one step.
                    continue
                category, title, detail, extra = describe_claude_tool(
                    name, block.get("input"), self.cwd, harness=self.harness)
                item = {"id": "tool:" + block["id"], "kind": "tool", "at": at,
                        "name": name, "category": category, "title": title,
                        "status": "running"}
                if detail:
                    item["detail"] = detail
                item.update(extra)
                self._add(item)
                self._remember_mcp_call(block["id"], name, block.get("input"), at)

    def _claude_advisor(self):
        """Settle each advisor step the last record changed. Its answer
        comes back inside the assistant's own message, not as a tool result."""
        log = self.summary.advisor
        for ask_id in sorted(log.changed):
            item = self._item("tool:" + ask_id)
            if item is not None:
                self._touch(item, **advisor_step(log.entry(ask_id)))
        log.changed.clear()

    def _remember_mcp_call(self, tool_id, name, arguments, at):
        if not name.startswith("mcp__") or not isinstance(arguments, dict):
            return
        server, _, tool = name[len("mcp__"):].partition("__")
        if server and tool and mcp_arguments_fit(arguments):
            self.mcp_calls[tool_id] = {"server": server, "tool": tool, "arguments": arguments, "at": at}

    def _claude_user(self, record):
        message = record.get("message")
        if not isinstance(message, dict):
            return
        content = message.get("content")
        at = record.get("timestamp")
        uid = record.get("uuid") or secrets.token_hex(6)
        origin = (record.get("origin") or {}).get("kind") if isinstance(record.get("origin"), dict) else None
        if isinstance(content, list):
            results = [block for block in content
                       if isinstance(block, dict) and block.get("type") == "tool_result"]
            for block in results if not self.text_only else ():
                self._claude_tool_result(block, record.get("toolUseResult"), at)
            if results:
                return
        if record.get("isCompactSummary"):
            return
        text = unwrap_pasted_content(_flatten(content).strip())
        # A message sent while the agent worked that it answered as a turn of
        # its own once its reply ended: part of the turn it was sent in.
        late = self._claude_dequeued(_flatten(content).strip())
        if origin == "peer":
            sender = AGENT_FROM.search(text)
            self._turn_notice(uid, at, "Message from another agent"
                              + (" (%s)" % sender.group(1) if sender else ""), text)
            return
        if record.get("isMeta"):
            return
        images = sum(1 for block in content if isinstance(block, dict)
                     and block.get("type") == "image") if isinstance(content, list) else 0
        # Every agent turn echoes its whole prompt, Orc's context block included.
        text, setup = orc_context.for_chat(text)
        match = LEADING_COMMAND.match(text)
        if match and match.group(1) in ORC_COMMANDS:
            self._user_prompt(uid, at, match.group(2) or "", match.group(1), images, origin, setup=setup)
            return
        if text in INTERRUPTED:
            self._add({"id": uid, "kind": "interrupt", "at": at,
                       "text": "Interrupted"})
            return
        if text.startswith("<local-command-caveat>"):
            return
        if text.startswith("<local-command-stdout>"):
            output = clip((LOCAL_STDOUT.search(text) or [None, ""])[1].strip(), DETAIL_LIMIT)
            if output and self.last_notice is not None:
                self._touch(self.last_notice, detail=output)
            elif output:
                self._add({"id": uid, "kind": "notice", "tone": "info", "at": at,
                           "text": _first_line(output, 600)})
            return
        if text.startswith("<bash-input>"):
            command = (BASH_INPUT.search(text) or [None, ""])[1].strip()
            self.pending_bash = self._add({
                "id": uid, "kind": "tool", "at": at, "name": "Bash",
                "category": "command", "title": _first_line(command, 400),
                "detail": clip(command, DETAIL_LIMIT), "status": "running",
                "byUser": True})
            # A headless `!` command arrives with its output in one message.
            if not (BASH_STDOUT.search(text) or BASH_STDERR.search(text)):
                return
        if text.startswith(("<bash-input>", "<bash-stdout>", "<bash-stderr>")):
            stdout = (BASH_STDOUT.search(text) or [None, ""])[1]
            stderr = (BASH_STDERR.search(text) or [None, ""])[1]
            if self.pending_bash is not None:
                self._touch(self.pending_bash, status="error" if stderr.strip() and not stdout.strip() else "done",
                            output=clip((stdout + ("\n" if stdout and stderr else "") + stderr).strip(), OUTPUT_LIMIT))
                self.pending_bash = None
            return
        if text.startswith("<task-notification>"):
            summary = (TASK_SUMMARY.search(text) or [None, ""])[1].strip()
            status = (TASK_STATUS.search(text) or [None, ""])[1].strip()
            self._turn_notice(uid, at, summary or "Background task update",
                              ("Status: " + status) if status else None)
            return
        if text.startswith("<agent-message"):
            sender = AGENT_FROM.search(text)
            self._turn_notice(uid, at, "Message from another agent"
                              + (" (%s)" % sender.group(1) if sender else ""), text)
            return
        if text.startswith("<command-message>") or text.startswith("<command-name>"):
            name = COMMAND_NAME.search(text)
            args = COMMAND_ARGS.search(text)
            name = name.group(1) if name else ""
            args = (args.group(1) if args else "").strip()
            if args or name in ORC_COMMANDS:
                self._user_prompt(uid, at, args, name, images, origin, setup=setup)
            else:
                self.last_notice = self._add({"id": uid, "kind": "notice", "tone": "info",
                                              "at": at, "text": "Ran " + (name or "a command")})
            return
        if not text and not images:
            return
        self._user_prompt(uid, at, text, None, images, origin, steer=late, setup=setup)

    def _claude_queue_operation(self, record):
        operation, content = record.get("operation"), record.get("content")
        if operation == "enqueue" and isinstance(content, str) and content.strip():
            self.claude_enqueued = self.claude_enqueued[-49:] + [[content.strip(), False]]
        elif operation == "remove" and isinstance(content, str):
            self._claude_dequeued(content.strip())
        elif operation == "popAll":
            self.claude_enqueued = []

    def _claude_dequeued(self, text):
        """Take ``text`` off the queued messages; whether the agent replied
        while it waited there."""
        for index, (queued, waited) in enumerate(self.claude_enqueued):
            if queued == text:
                del self.claude_enqueued[index]
                return waited
        return False

    def _claude_queued(self, record):
        """A message that reached the agent mid-turn. Claude Code records it
        as a queued_command attachment rather than a user record, and the
        turn it lands in carries on rather than starting over."""
        attachment = record.get("attachment")
        if not isinstance(attachment, dict) or attachment.get("type") != "queued_command":
            return
        prompt = attachment.get("prompt")
        raw = (prompt if isinstance(prompt, str) else _flatten(prompt)).strip()
        self._claude_dequeued(raw)
        text = orc_context.strip(unwrap_pasted_content(raw)).strip()
        if not text:
            return
        at = attachment.get("timestamp") or record.get("timestamp")
        uid = record.get("uuid") or secrets.token_hex(6)
        origin = attachment.get("origin") if isinstance(attachment.get("origin"), dict) else {}
        if attachment.get("commandMode") == "task-notification" or text.startswith("<task-notification>"):
            summary = (TASK_SUMMARY.search(text) or [None, ""])[1].strip()
            self._add({"id": uid, "kind": "notice", "tone": "info", "at": at,
                       "text": clip(summary or "Background task update", 600)})
        elif origin.get("kind") == "peer" or text.startswith("<agent-message"):
            sender = origin.get("from") or (AGENT_FROM.search(text) or [None, None])[1]
            self._add({"id": uid, "kind": "notice", "tone": "info", "at": at,
                       "text": "Message from another agent" + (" (%s)" % sender if sender else ""),
                       "detail": clip(text, DETAIL_LIMIT)})
        else:
            text, resumed = split_resume_note(text)
            note = self._note_item(uid, at, text, steer=True, **resumed)
            if note:
                self._add(note)
                return
            item = user_message(uid, at, text, steer=True)
            item.update(resumed)
            if origin.get("kind") not in (None, "human"):
                item["source"] = origin["kind"]
            self._add(item)

    def _claude_steered(self, record):
        """Chat messages a headless turn took mid-turn through its PostToolUse
        hook. They read as the person's own messages, like a queued_command."""
        attachment = record.get("attachment")
        if not isinstance(attachment, dict) or attachment.get("type") != "hook_additional_context":
            return
        content = attachment.get("content")
        texts = [part for part in (content if isinstance(content, list) else [content])
                 if isinstance(part, str)]
        at = record.get("timestamp")
        uid = record.get("uuid") or secrets.token_hex(6)
        for index, message in enumerate(m for text in texts for m in CHAT_STEER.findall(text)):
            note = self._note_item("%s:%d" % (uid, index), at, message, steer=True)
            if note:
                self._add(note)
                continue
            if message.strip():
                self._add(user_message("%s:%d" % (uid, index), at, message.strip(), steer=True))

    @staticmethod
    def _note_item(uid, at, text, **extra):
        """A note another run in this run's group sent, or the answer to one
        this run asked: Chat shows who it is from, not Orc's markup."""
        view = note_view(text)
        return {"id": uid, "kind": "user", "at": at, **view, **extra} if view else None

    def _user_prompt(self, uid, at, text, command, images, origin, steer=False, setup=None):
        args = text
        if command is not None:
            text = unwrap_launch(args, resolve_prompt_file=self.resolve_prompt_file)
        plan_launch = command in PLAN_COMMANDS and text != args and args.lstrip().startswith("--launch-run")
        text, resumed = split_resume_note(text or "")
        note = self._note_item(uid, at, text, **resumed)
        if note:
            self.last_turn_start = self._add(note)
            return
        if RESCUE_HANDOFF.match(text or ""):
            draft = RESCUE_USER_PROMPT.search(text or "")
            if not draft or not draft.group(1).strip():
                self.last_turn_start = self._add({"id": uid, "kind": "handoff", "at": at})
                return
            text = draft.group(1).strip()
            command = None
        text, forwarded = unwrap_forwarded(text)
        item = user_message(uid, at, text, command=command, resolve_prompt_file=self.resolve_prompt_file)
        item.update(resumed)
        if setup:
            item["projectSetup"] = setup
        if plan_launch:
            item.pop("command", None)
        if forwarded:
            item["forwardedFrom"] = forwarded
        if images:
            item["imageCount"] = images
        if origin not in (None, "human"):
            item["source"] = origin
        if steer:
            item["steer"] = True
            self._add(item)
            return
        self.last_turn_start = self._add(item)

    def _turn_notice(self, uid, at, text, detail=None):
        """A message the agent answers that the person did not type."""
        item = {"id": uid, "kind": "notice", "tone": "info", "at": at,
                "text": clip(text, 600), "turn": True}
        if detail:
            item["detail"] = clip(detail, DETAIL_LIMIT)
        self.last_turn_start = self._add(item)

    def _codex_question_reply(self, uid, at, text):
        """The person's pick lands on the question it answers; the reply itself
        only marks where Codex picks the turn back up."""
        match = re.fullmatch(r"<send_user_message_question_reply>\s*(.*?)\s*</send_user_message_question_reply>",
                             text, re.S)
        try:
            replies = json.loads(match[1]) if match else None
        except ValueError:
            replies = None
        if not isinstance(replies, list):
            self._turn_notice(uid, at, "Answered a question from Codex", text)
            return
        answers = []
        for reply in replies:
            if not isinstance(reply, dict) or not isinstance(reply.get("answer"), str):
                continue
            answers.append(reply["answer"])
            try:
                _, call_id, index = json.loads(reply.get("questionItemId") or "")
                item = self._item("cx:%s" % call_id)
                question = item["questions"][index]
            except (ValueError, TypeError, KeyError, IndexError):
                continue
            question["answer"] = clip(reply["answer"], 2000)
            self._touch(item)
        self._turn_notice(uid, at, "You answered")
        if answers:
            self._touch(self.last_turn_start, answer=clip("\n".join(answers), 2000))

    def _claude_tool_result(self, block, result, at):
        item = self._item("tool:" + str(block.get("tool_use_id")))
        if item is None:
            return
        if self.waterfall_only:
            status = "done"
            if block.get("is_error"):
                text = _flatten(block.get("content")).strip()
                status = "declined" if text.startswith(DECLINED) else "error"
            if isinstance(result, dict) and result.get("interrupted"):
                status = "interrupted"
            self._touch(item, status=status, endedAt=at)
            return
        text = _flatten(block.get("content")).strip()
        changes = {"status": "done", "endedAt": at}
        if block.get("is_error"):
            changes["status"] = "declined" if text.startswith(DECLINED) else "error"
            exit_code = EXIT_CODE.match(text)
            if exit_code:
                changes["exitCode"] = int(exit_code.group(1))
        if isinstance(result, dict) and result.get("interrupted"):
            changes["status"] = "interrupted"
        category = item.get("category")
        if category == "read":
            file_info = result.get("file") if isinstance(result, dict) else None
            if isinstance(file_info, dict) and isinstance(file_info.get("numLines"), int):
                changes["detail"] = "%d lines" % file_info["numLines"]
            if changes["status"] != "done":
                changes["output"] = clip(text, OUTPUT_LIMIT)
        elif category == "edit":
            lines = _patch_lines(result)
            if lines:
                added, removed = diff_counts(lines)
                changes["diff"] = clip("\n".join(lines), DIFF_LIMIT)
            elif isinstance(result, dict) and result.get("type") == "create" and isinstance(result.get("content"), str):
                added, removed = len(result["content"].splitlines()), 0
            else:
                added = removed = None
            if added is not None and changes["status"] == "done":
                changes["files"] = [{"path": item.get("title") or "", "fullPath": item.get("fullPath"),
                                     "additions": added, "deletions": removed}]
            if changes["status"] != "done":
                changes["output"] = clip(text, OUTPUT_LIMIT)
        elif category == "todo":
            if changes["status"] != "done":
                changes["output"] = clip(text, OUTPUT_LIMIT)
        elif category == "handoff":
            task = next(iter(_task_records(text)), None)
            if task:
                changes["handoff"] = handoff_task(item.get("handoff") or {}, task)
                self.handoffs[task["taskId"]] = item
            elif changes["status"] != "done":
                changes["output"] = clip(text, OUTPUT_LIMIT)
        else:
            if isinstance(result, dict) and isinstance(result.get("stdout"), str):
                stdout, stderr = result.get("stdout") or "", result.get("stderr") or ""
                text = (stdout + ("\n" if stdout and stderr else "") + stderr).strip() or text
            changes["output"] = clip(text, OUTPUT_LIMIT)
        images = self._record_images(block)
        if images:
            changes["images"] = images
        self._touch(item, **changes)
        if orchestrator_tool(item.get("name") or "") not in (None, DELEGATE):
            self._follow_handoffs(text)

    def _follow_handoffs(self, text):
        """Move each hand-off badge on to the state a later task_status or
        wait answer reports for its task."""
        for task in _task_records(text):
            item = self.handoffs.get(task["taskId"])
            if item is not None and task.get("state") != item.get("handoff", {}).get("state"):
                self._touch(item, handoff=handoff_task(item.get("handoff") or {}, task))

    def _claude_system(self, record):
        subtype = record.get("subtype")
        at = record.get("timestamp")
        uid = record.get("uuid") or secrets.token_hex(6)
        if self.waterfall_only:
            if subtype == "turn_duration":
                item = {"id": uid, "kind": "turn-end", "at": at}
                if isinstance(record.get("durationMs"), (int, float)):
                    item["durationMs"] = int(record["durationMs"])
                self._add(item)
            elif subtype == "scheduled_task_fire":
                self._turn_notice(uid, at, record.get("content") or "Scheduled task fired")
            elif subtype == "compact_boundary":
                self._add({"id": uid, "kind": "compaction", "at": at})
            return
        if subtype == "turn_duration":
            item = {"id": uid, "kind": "turn-end", "at": at}
            if isinstance(record.get("durationMs"), (int, float)):
                item["durationMs"] = int(record["durationMs"])
            self._add(item)
        elif subtype == "compact_boundary":
            self._add({"id": uid, "kind": "compaction", "at": at,
                       "text": "Conversation compacted"})
        elif subtype == "informational":
            tone = "warning" if record.get("level") == "warning" else "info"
            self._add({"id": uid, "kind": "notice", "tone": tone, "at": at,
                       "text": clip(record.get("content") or "", 600)})
        elif subtype == "local_command":
            name = COMMAND_NAME.search(record.get("content") or "")
            self.last_notice = self._add({"id": uid, "kind": "notice", "tone": "info", "at": at,
                                          "text": "Ran " + (name.group(1) if name else "a command")})
        elif subtype == "scheduled_task_fire":
            self._turn_notice(uid, at, record.get("content") or "Scheduled task fired",
                              record.get("prompt"))
        elif subtype == "api_error":
            self._add({"id": uid, "kind": "notice", "tone": "error", "at": at,
                       "text": clip(record.get("content") or "The model request failed", 600)})

    # ---------- Codex ----------

    def _codex_record(self, record):
        payload = record.get("payload")
        if not isinstance(payload, dict):
            return
        at = record.get("timestamp")
        kind = record.get("type")
        if kind == "turn_context":
            return
        if kind == "session_meta":
            if isinstance(payload.get("cwd"), str):
                self.cwd = payload["cwd"]
            return
        # Current rollouts describe every turn item in item_completed events
        # and repeat the raw model calls as response_items. Older ones (before
        # Codex 0.150) only have the raw calls, announced by legacy
        # user_message events, so those are read only after one of them.
        if kind == "response_item":
            if payload.get("type") == "message" and payload.get("role") == "developer":
                # Codex records PostToolUse context here, without a UserMessage
                # event. Never turn a mention in ordinary prompt text into a note.
                metadata = payload.get("internal_chat_message_metadata_passthrough")
                kinds = metadata.get("content_item_kinds") if isinstance(metadata, dict) else None
                parts = payload.get("content")
                if not isinstance(kinds, list) or not isinstance(parts, list):
                    return
                for index, (source, part) in enumerate(zip(kinds, parts)):
                    text = part.get("text") if isinstance(part, dict) else None
                    if (source != "hooks.additional_context" or not isinstance(text, str)
                            or not text.startswith(run_notes.CODEX_NOTES)):
                        continue
                    try:
                        notes = json.loads(text[len(run_notes.CODEX_NOTES):])
                    except ValueError:
                        continue
                    for number, message in enumerate(notes if isinstance(notes, list) else []):
                        uid = "cx:%s:%d:%d" % (payload.get("id") or at, index, number)
                        if note := self._note_item(uid, at, message, steer=True):
                            self._add(note)
            if not self.waterfall_only and payload.get("type") in ("custom_tool_call_output", "function_call_output") \
                    and not self.text_only:
                images = self._record_images(record)
                if images:
                    self._add({"id": "images:" + str(payload.get("call_id")), "kind": "tool",
                               "at": at, "name": "images", "category": "read",
                               "title": "Tool images", "status": "done", "images": images})
            if self.codex_legacy:
                self._codex_legacy_call(payload, at)
            return
        if kind != "event_msg":
            return
        event = payload.get("type")
        if event == "user_message":
            self.codex_legacy = True
            text, setup = orc_context.for_chat(unwrap_pasted_content((payload.get("message") or "").strip()))
            if text:
                command = None
                match = LEADING_COMMAND.match(text)
                if match and match.group(1) in ORC_COMMANDS:
                    command, text = match.group(1), match.group(2) or ""
                self._user_prompt("cx-user:%s:%d" % (at, self.rev), at, text, command, 0, None, setup=setup)
        elif event == "agent_message":
            self.codex_legacy = True
            text = (payload.get("message") or "").strip()
            if text:
                self._add({"id": "cx-msg:%s:%d" % (at, self.rev), "kind": "assistant",
                           "at": at, "text": clip(text, TEXT_LIMIT)})
        elif event == "patch_apply_end" and payload.get("call_id"):
            self._codex_item({"type": "FileChange", "id": payload["call_id"],
                              "changes": payload.get("changes") or {},
                              "status": "completed" if payload.get("success", True) else "failed",
                              "stdout": payload.get("stdout"), "stderr": payload.get("stderr")}, at, True)
        elif event == "sub_agent_activity":
            self._codex_item({"type": "SubAgentActivity", "id": payload.get("event_id") or at,
                              "agent_thread_id": payload.get("agent_thread_id"),
                              "agent_path": payload.get("agent_path"),
                              "kind": payload.get("kind")}, at, True)
        elif event == "task_complete":
            item = {"id": "turn-end:%s" % payload.get("turn_id"), "kind": "turn-end", "at": at}
            if isinstance(payload.get("duration_ms"), (int, float)):
                item["durationMs"] = int(payload["duration_ms"])
            self._add(item)
        elif event == "turn_aborted":
            self._add({"id": "aborted:%s" % payload.get("turn_id"), "kind": "interrupt",
                       "at": at, "text": "Interrupted"})
            item = {"id": "turn-end:%s" % payload.get("turn_id"), "kind": "turn-end", "at": at}
            if isinstance(payload.get("duration_ms"), (int, float)):
                item["durationMs"] = int(payload["duration_ms"])
            self._add(item)
        elif event == "context_compacted":
            if self.waterfall_only:
                self._add({"id": "compacted:%s:%s" % (at, self.rev), "kind": "compaction", "at": at})
            else:
                self._add({"id": "compacted:%s:%s" % (at, self.rev), "kind": "compaction",
                           "at": at, "text": "Conversation compacted"})
        elif event in ("error", "stream_error"):
            if not self.waterfall_only:
                self._add({"id": "error:%s:%s" % (at, self.rev), "kind": "notice", "tone": "error",
                           "at": at, "text": clip(payload.get("message") or "Codex reported an error", 600)})
        elif event in ("item_started", "item_completed") and isinstance(payload.get("item"), dict):
            self._codex_item(payload["item"], at, event == "item_completed")

    def _codex_item(self, item, at, completed):
        item_type = item.get("type")
        raw_id = item.get("id")
        if not raw_id:
            return
        uid = "cx:%s" % raw_id
        if item_type == "UserMessage":
            text, setup = orc_context.for_chat(unwrap_pasted_content("\n".join(
                part.get("text") or "" for part in item.get("content") or []
                if isinstance(part, dict)).strip()))
            if not text:
                return
            if text.startswith("<send_user_message_question_reply"):
                self._codex_question_reply(uid, at, text)
                return
            command = None
            match = LEADING_COMMAND.match(text)
            if match and match.group(1) in ORC_COMMANDS:
                command, text = match.group(1), match.group(2) or ""
            self._user_prompt(uid, at, text, command, 0, None, setup=setup)
        elif item_type == "AgentMessage":
            if self.waterfall_only:
                has_text = any(isinstance(part, dict) and (part.get("text") or "").strip()
                               for part in item.get("content") or [])
                has_questions = any(isinstance(q, dict) and isinstance(q.get("title"), str)
                                    for q in item.get("questions") or [])
                if has_text or has_questions:
                    self._add({"id": uid, "kind": "assistant", "at": at})
                return
            text = "\n".join(part.get("text") or "" for part in item.get("content") or []
                             if isinstance(part, dict)).strip()
            questions = [{"title": clip(q["title"], 2000),
                          "options": [clip(o, 400) for o in q.get("options") or [] if isinstance(o, str)][:20]}
                         for q in item.get("questions") or []
                         if isinstance(q, dict) and isinstance(q.get("title"), str)]
            if text or questions:
                entry = {"id": uid, "kind": "assistant", "at": at, "text": clip(text, TEXT_LIMIT)}
                if questions:
                    entry["questions"] = questions[:3]
                self._add(entry)
        elif self.text_only:
            return
        elif item_type == "Reasoning":
            if self.waterfall_only:
                self._add({"id": uid, "kind": "thinking", "at": at})
                return
            text = "\n\n".join(part for part in item.get("summary_text") or []
                               if isinstance(part, str)).strip()
            self._add({"id": uid, "kind": "thinking", "at": at, "text": clip(text, DETAIL_LIMIT)})
        elif item_type == "ContextCompaction":
            if self.waterfall_only:
                self._add({"id": uid, "kind": "compaction", "at": at})
                return
            # Codex 0.169 writes this item where older releases wrote a context_compacted event.
            self._add({"id": uid, "kind": "compaction", "at": at, "text": "Conversation compacted"})
        elif item_type == "CommandExecution":
            self._add(self._codex_command(item, uid, at, completed))
        elif item_type == "FileChange":
            if self.waterfall_only:
                changes = item.get("changes") or {}
                if len(changes) == 1:
                    path, change = next(iter(changes.items()))
                    target = (change.get("move_path") if isinstance(change, dict) else None) or path
                    title = display_path(target, self.cwd)
                else:
                    title = "%d files" % len(changes)
                self._add({"id": uid, "kind": "tool", "at": at, "name": "FileChange",
                           "category": "edit", "title": title,
                           "status": self._codex_status(item, completed)})
                return
            files, diffs = [], []
            for path, change in (item.get("changes") or {}).items():
                change = change if isinstance(change, dict) else {}
                diff = change.get("unified_diff") or ""
                added, removed = diff_counts(diff.splitlines())
                target = change.get("move_path") or path
                shown = display_path(target, self.cwd)
                full = os.path.join(self.cwd, target) if self.cwd and isinstance(target, str) else target
                files.append({"path": shown, "fullPath": full if isinstance(full, str) and os.path.isabs(full) else None,
                              "additions": added, "deletions": removed})
                if diff:
                    diffs.append("--- " + shown + "\n" + diff)
            title = files[0]["path"] if len(files) == 1 else "%d files" % len(files)
            entry = {"id": uid, "kind": "tool", "at": at, "name": "FileChange",
                     "category": "edit", "title": title,
                     "status": self._codex_status(item, completed)}
            if entry["status"] == "done":
                entry["files"] = files
            if diffs:
                entry["diff"] = clip("\n".join(diffs), DIFF_LIMIT)
            if entry["status"] != "done":
                entry["output"] = clip(((item.get("stderr") or "") + (item.get("stdout") or "")).strip(), OUTPUT_LIMIT)
            self._add(entry)
        elif item_type == "McpToolCall" and item.get("server") == ORCHESTRATOR and item.get("tool") == DELEGATE:
            if self.waterfall_only:
                handoff = handoff_request(item.get("arguments"))
                self._add({"id": uid, "kind": "tool", "at": at, "name": "mcp", "category": "handoff",
                           "title": clip(handoff.get("title") or handoff["role"], 240),
                           "status": self._codex_status(item, completed)})
                return
            result = item.get("result")
            output = _flatten(result.get("content")) if isinstance(result, dict) else ""
            handoff = handoff_request(item.get("arguments"))
            task = next(iter(_task_records(output)), None)
            entry = {"id": uid, "kind": "tool", "at": at, "name": "mcp", "category": "handoff",
                     "title": clip(handoff.get("title") or handoff["role"], 240),
                     "status": self._codex_status(item, completed),
                     "handoff": handoff_task(handoff, task) if task else handoff}
            arguments = item.get("arguments")
            if isinstance(arguments, dict) and isinstance(arguments.get("task"), str):
                entry["detail"] = clip(arguments["task"], DETAIL_LIMIT)
            if not task and entry["status"] != "done":
                entry["output"] = clip(output, OUTPUT_LIMIT)
            entry = self._add(entry)
            if task:
                self.handoffs[task["taskId"]] = entry
        elif item_type == "McpToolCall":
            if self.waterfall_only:
                self._add({"id": uid, "kind": "tool", "at": at, "name": "mcp", "category": "mcp",
                           "title": "%s · %s" % (item.get("server") or "mcp", item.get("tool") or "tool"),
                           "status": self._codex_status(item, completed)})
                return
            result = item.get("result")
            output = _flatten(result.get("content")) if isinstance(result, dict) else ""
            if item.get("server") == ORCHESTRATOR and output:
                self._follow_handoffs(output)
            entry = {"id": uid, "kind": "tool", "at": at, "name": "mcp",
                     "category": "mcp",
                     "title": "%s · %s" % (item.get("server") or "mcp", item.get("tool") or "tool"),
                     "status": self._codex_status(item, completed),
                     "output": clip(output, OUTPUT_LIMIT)}
            arguments = item.get("arguments")
            if arguments:
                entry["detail"] = clip(_compact_json(arguments), DETAIL_LIMIT)
            images = self._record_images(item)
            if images:
                entry["images"] = images
            self._add(entry)
        elif item_type == "Extension":
            query = item.get("query") or (item.get("action") or {}).get("query") or ""
            self._add({"id": uid, "kind": "tool", "at": at, "name": "web_search",
                       "category": "web" if "search" in (item.get("kind") or "") else "other",
                       "title": clip(query or item.get("kind") or "extension", 400),
                       "status": "done" if completed else "running"})
        elif item_type == "ImageView":
            self._add({"id": uid, "kind": "tool", "at": at, "name": "view_image",
                       "category": "read", "title": display_path(item.get("path"), self.cwd),
                       "status": "done" if completed else "running"})
        elif item_type == "SubAgentActivity":
            thread = item.get("agent_thread_id") or raw_id
            existing = self._item("cx-agent:%s" % thread)
            status = "running" if item.get("kind") in ("started", "spawned") else "done"
            if existing is not None:
                self._touch(existing, status=status)
            else:
                self._add({"id": "cx-agent:%s" % thread, "kind": "tool", "at": at,
                           "name": "agent", "category": "agent",
                           "title": clip(item.get("agent_path") or "Sub-agent", 240),
                           "status": status})
        elif item_type == "CollabAgentToolCall":
            if item.get("tool") == "wait":
                return
            self._add({"id": uid, "kind": "tool", "at": at, "name": "agent",
                       "category": "agent", "title": clip(item.get("tool") or "agent", 240),
                       "status": self._codex_status(item, completed)})
        elif item_type:
            self._add({"id": uid, "kind": "tool", "at": at, "name": item_type,
                       "category": "other", "title": item_type,
                       "status": "done" if completed else "running"})

    def _record_images(self, record):
        images = []
        for index, url in enumerate(image_blocks(record)):
            if index >= 12:
                break
            digest = hashlib.sha256(url.encode()).hexdigest()
            key = "%s:%d:%s" % (self.epoch, self.record_offset, digest)
            self.image_records[key] = (self.record_offset, digest)
            images.append(key)
        return images

    def _codex_legacy_call(self, payload, at):
        """A tool call from a pre-0.150 rollout, which has no item events."""
        call_type = payload.get("type")
        call_id = payload.get("call_id")
        if not call_id:
            return
        uid = "cx:%s" % call_id
        if call_type == "custom_tool_call":
            source = payload.get("input") or ""
            command = LEGACY_EXEC_CMD.search(source) if payload.get("name") == "exec" else None
            if command:
                try:
                    script = json.loads(command.group(1))
                except ValueError:
                    script = source
                self._add({"id": uid, "kind": "tool", "at": at, "name": "exec",
                           "category": "command", "title": _first_line(script, 400),
                           "detail": clip(script, DETAIL_LIMIT), "status": "running"})
            elif uid not in self._positions:
                self._add({"id": uid, "kind": "tool", "at": at,
                           "name": payload.get("name") or "tool", "category": "other",
                           "title": payload.get("name") or "tool",
                           "detail": clip(source, DETAIL_LIMIT), "status": "running"})
        elif call_type == "function_call":
            name = payload.get("name") or "tool"
            self._add({"id": uid, "kind": "tool", "at": at, "name": name,
                       "category": "agent" if "agent" in name else "other", "title": name,
                       "detail": clip(payload.get("arguments") or "", DETAIL_LIMIT),
                       "status": "running"})
        elif call_type in ("custom_tool_call_output", "function_call_output"):
            item = self._item(uid)
            if item is None:
                return
            output = payload.get("output")
            if isinstance(output, list):
                output = "\n".join(part.get("text") or "" for part in output if isinstance(part, dict))
            output = LEGACY_EXEC_PREAMBLE.sub("", output or "", count=1)
            changes = {"status": "done" if item["status"] == "running" else item["status"], "endedAt": at}
            if item.get("category") != "edit":
                changes["output"] = clip(output.strip(), OUTPUT_LIMIT)
            self._touch(item, **changes)

    @staticmethod
    def _codex_status(item, completed):
        status = item.get("status")
        if status in ("failed", "error"):
            return "error"
        if status in ("declined", "rejected"):
            return "declined"
        if status in ("inProgress", "in_progress", "running") or not completed:
            return "running"
        exit_code = item.get("exit_code")
        if isinstance(exit_code, int) and exit_code != 0:
            return "error"
        return "done"

    def _codex_command(self, item, uid, at, completed):
        command = item.get("command")
        if isinstance(command, list):
            script = command[-1] if len(command) >= 3 and command[-2] in ("-lc", "-c") else " ".join(command)
        else:
            script = command or ""
        parsed = [part for part in item.get("parsed_cmd") or [] if isinstance(part, dict)]
        category = "command"
        title = _first_line(script, 400)
        if parsed and all(part.get("type") == "read" for part in parsed):
            category = "read"
            title = ", ".join(display_path(part.get("path") or part.get("name"), self.cwd)
                              for part in parsed)
        elif parsed and all(part.get("type") in ("search", "list_files") for part in parsed):
            category = "search"
        if self.waterfall_only:
            return {"id": uid, "kind": "tool", "at": at, "name": "exec", "category": category,
                    "title": clip(title, 400), "status": self._codex_status(item, completed)}
        output = item.get("aggregated_output")
        if not isinstance(output, str):
            stdout, stderr = item.get("stdout") or "", item.get("stderr") or ""
            output = (stdout + ("\n" if stdout and stderr else "") + stderr)
        entry = {"id": uid, "kind": "tool", "at": at, "name": "exec", "category": category,
                 "title": clip(title, 400), "detail": clip(script, DETAIL_LIMIT),
                 "status": self._codex_status(item, completed)}
        if category != "read" or entry["status"] == "error":
            entry["output"] = clip(output.strip(), OUTPUT_LIMIT)
        if isinstance(item.get("exit_code"), int):
            entry["exitCode"] = item["exit_code"]
        return entry


def _open_transcript(path):
    return gzip.open(path, "rb") if str(path).endswith(".gz") else open(path, "rb")


_CLAUDE_TRANSCRIPT_INDEX = {}
_CLAUDE_TRANSCRIPT_INDEX_LOCK = threading.Lock()
_CLAUDE_INDEX_MISS_TTL = 1.0
_CLAUDE_INDEX_SMALL_DIR_LIMIT = 16
_CLAUDE_INDEX_MAX_ROOTS = 32


def _scan_claude_project_dir(proj_path):
    sids = set()
    try:
        with os.scandir(proj_path) as it:
            for item in it:
                name = item.name
                if name.endswith(".jsonl"):
                    stem = name[:-6]
                    if SESSION_ID.fullmatch(stem):
                        sids.add(stem)
    except OSError:
        return set()
    return sids


def _drop_claude_subdir(entry, proj_path):
    old = entry["subdirs"].pop(proj_path, None)
    if not old:
        return
    by_sid = entry["by_sid"]
    for sid in old[1]:
        projs = by_sid.get(sid)
        if projs is not None:
            projs.discard(proj_path)
            if not projs:
                del by_sid[sid]


def _set_claude_subdir(entry, proj_path, mtime_ns, sids):
    old = entry["subdirs"].get(proj_path)
    by_sid = entry["by_sid"]
    if old is not None:
        for sid in old[1] - sids:
            projs = by_sid.get(sid)
            if projs is not None:
                projs.discard(proj_path)
                if not projs:
                    del by_sid[sid]
        for sid in sids - old[1]:
            by_sid.setdefault(sid, set()).add(proj_path)
    else:
        for sid in sids:
            by_sid.setdefault(sid, set()).add(proj_path)
    entry["subdirs"][proj_path] = (mtime_ns, sids)


def _refresh_claude_root(root, session_id):
    root_key = str(root)
    try:
        root_st = os.stat(root)
    except OSError:
        with _CLAUDE_TRANSCRIPT_INDEX_LOCK:
            _CLAUDE_TRANSCRIPT_INDEX.pop(root_key, None)
        return None
    if not stat.S_ISDIR(root_st.st_mode):
        with _CLAUDE_TRANSCRIPT_INDEX_LOCK:
            _CLAUDE_TRANSCRIPT_INDEX.pop(root_key, None)
        return None

    now = time.monotonic()
    with _CLAUDE_TRANSCRIPT_INDEX_LOCK:
        entry = _CLAUDE_TRANSCRIPT_INDEX.get(root_key)
        root_changed = entry is None or entry["root_mtime_ns"] != root_st.st_mtime_ns
        known_subdirs = dict(entry["subdirs"]) if entry is not None else {}
        last_sweep = entry["last_subdir_sweep"] if entry is not None else 0.0

    current_subdirs = None
    if root_changed:
        current_subdirs = []
        try:
            with os.scandir(root) as it:
                for item in it:
                    try:
                        if item.is_dir(follow_symlinks=True):
                            current_subdirs.append(item.path)
                    except OSError:
                        continue
        except OSError:
            return None

    subdir_paths = current_subdirs if current_subdirs is not None else list(known_subdirs)
    should_sweep = (
        root_changed
        or len(subdir_paths) <= _CLAUDE_INDEX_SMALL_DIR_LIMIT
        or (now - last_sweep) >= _CLAUDE_INDEX_MISS_TTL
    )
    gone_subdirs = []
    updated_subdirs = []
    if should_sweep:
        if current_subdirs is not None:
            current_set = set(current_subdirs)
            gone_subdirs = [p for p in known_subdirs if p not in current_set]
        for proj_path in subdir_paths:
            try:
                st = os.stat(proj_path)
            except OSError:
                gone_subdirs.append(proj_path)
                continue
            if not stat.S_ISDIR(st.st_mode):
                gone_subdirs.append(proj_path)
                continue
            prev = known_subdirs.get(proj_path)
            if prev is None or prev[0] != st.st_mtime_ns:
                updated_subdirs.append((proj_path, st.st_mtime_ns, _scan_claude_project_dir(proj_path)))

    with _CLAUDE_TRANSCRIPT_INDEX_LOCK:
        entry = _CLAUDE_TRANSCRIPT_INDEX.get(root_key)
        if entry is None:
            if len(_CLAUDE_TRANSCRIPT_INDEX) >= _CLAUDE_INDEX_MAX_ROOTS:
                _CLAUDE_TRANSCRIPT_INDEX.pop(next(iter(_CLAUDE_TRANSCRIPT_INDEX)))
            entry = {
                "root_mtime_ns": root_st.st_mtime_ns,
                "last_subdir_sweep": now,
                "subdirs": {},
                "by_sid": {},
            }
            _CLAUDE_TRANSCRIPT_INDEX[root_key] = entry
        else:
            entry["root_mtime_ns"] = root_st.st_mtime_ns
            if should_sweep:
                entry["last_subdir_sweep"] = now
        for proj_path in gone_subdirs:
            _drop_claude_subdir(entry, proj_path)
        for proj_path, mtime_ns, sids in updated_subdirs:
            _set_claude_subdir(entry, proj_path, mtime_ns, sids)
        projs = entry["by_sid"].get(session_id)
        if not projs:
            return None
        chosen = Path(min(projs)) / (session_id + ".jsonl")

    if chosen.is_file():
        return chosen
    with _CLAUDE_TRANSCRIPT_INDEX_LOCK:
        entry = _CLAUDE_TRANSCRIPT_INDEX.get(root_key)
        if entry is not None:
            entry["last_subdir_sweep"] = 0.0
            old = entry["subdirs"].get(str(chosen.parent))
            if old is not None:
                entry["subdirs"][str(chosen.parent)] = (-1, old[1])
    return None


def claude_transcript(session_id):
    """The Claude Code transcript for a session id, or None."""
    if not isinstance(session_id, str) or not SESSION_ID.fullmatch(session_id):
        return None
    for root in claude_accounts.transcript_roots():
        root_key = str(root)
        chosen = None
        with _CLAUDE_TRANSCRIPT_INDEX_LOCK:
            entry = _CLAUDE_TRANSCRIPT_INDEX.get(root_key)
            if entry is not None:
                projs = entry["by_sid"].get(session_id)
                if projs:
                    chosen = Path(min(projs)) / (session_id + ".jsonl")
        if chosen is not None:
            if chosen.is_file():
                return chosen
            with _CLAUDE_TRANSCRIPT_INDEX_LOCK:
                entry = _CLAUDE_TRANSCRIPT_INDEX.get(root_key)
                if entry is not None:
                    entry["last_subdir_sweep"] = 0.0
                    old = entry["subdirs"].get(str(chosen.parent))
                    if old is not None:
                        entry["subdirs"][str(chosen.parent)] = (-1, old[1])
        found = _refresh_claude_root(root, session_id)
        if found is not None:
            return found
    return None


def codex_rollout(thread_id):
    """The Codex rollout for a thread id, or None."""
    # Codex's index keeps a rollout's path after the file is deleted.
    path = codex_questions.rollout_path(thread_id)
    if path is not None and path.is_file():
        return path
    if not isinstance(thread_id, str) or not codex_questions.THREAD_ID.fullmatch(thread_id):
        return None
    for codex_home in codex_questions.homes():
        matches = sorted((codex_home / "sessions").glob("*/*/*/rollout-*-%s.jsonl" % thread_id))
        if matches:
            return matches[-1]
    return None


def locate(harness, owner, retry_seconds=None):
    """A cached transcript path for (harness, owner), re-looked-up on a miss
    at most every ``retry_seconds``, LOOKUP_RETRY_SECONDS unless given."""
    key = (harness, owner, str(Path.home()))
    cached = _paths.get(key)
    now = time.monotonic()
    if cached is not None:
        path, checked = cached
        if path is not None and path.exists():
            return path
        if retry_seconds is None:
            retry_seconds = LOOKUP_RETRY_SECONDS
        if path is None and now - checked < retry_seconds:
            return None
    path = claude_transcript(owner) if harness == "claude" else codex_rollout(owner)
    if len(_paths) >= 1024:
        _paths.clear()
    _paths[key] = (path, now)
    return path


def _cached_reader(cache, limit, harness, path, summary_only=False, waterfall_only=False):
    key = (harness, str(path))
    with _readers_lock:
        reader = cache.get(key)
        if reader is None:
            reader = cache[key] = Reader(harness, path, summary_only, waterfall_only=waterfall_only)
        cache.move_to_end(key)
        while len(cache) > limit:
            cache.popitem(last=False)
        return reader


def _reader(harness, path):
    return _cached_reader(_readers, READERS_MAX, harness, path, False)


def waterfall_reader(harness, path):
    """The reader for a run's waterfall: lean items and its own cache slot so
    reading a long run does not contend with Chat's reader."""
    return _cached_reader(_waterfall_readers, WATERFALL_READERS_MAX, harness, path, waterfall_only=True)


def _unread(reader, path):
    """Bytes of ``path`` that ``reader`` has still to read."""
    try:
        stat = os.stat(path)
    except OSError:
        return 0
    # A reader that has not read yet starts where it was made to.
    same = reader.identity in (None, reader._identity(stat))
    return stat.st_size - (reader.offset if same else 0)


def _tail_reader(harness, path, create):
    """The reader of the end of ``path``'s log, made when ``create``."""
    key = (harness, str(path))
    with _readers_lock:
        tail = _tail_readers.get(key)
        if tail is None and create:
            try:
                size = os.stat(path).st_size
            except OSError:
                return None
            tail = _tail_readers[key] = Reader(harness, path, start=max(0, size - TAIL_BYTES))
        if tail is not None:
            _tail_readers.move_to_end(key)
            while len(_tail_readers) > READERS_MAX:
                _tail_readers.popitem(last=False)
        return tail


def _drop_tail_reader(harness, path):
    with _readers_lock:
        _tail_readers.pop((harness, str(path)), None)


def _session_page(harness, path, cursor, tail_first):
    """(reader, reset, items, tail) a chat request holding ``cursor`` gets from
    one transcript; call with ``reader.lock`` of ``_reader(harness, path)`` held.

    With ``tail_first``, a Claude or Codex log too long to read in one request answers
    from its last few minutes (``tail``) until the whole log is read, so a long
    chat opens at once instead of drawing itself again after every read. Each
    later request reads one more part of the whole log, and the request after
    the last part gets every item at once."""
    reader = _reader(harness, path)
    if (tail_first and harness in harnesses.CORE_AGENTS and not str(path).endswith(".gz")
            and _unread(reader, path) > READ_BUDGET):
        tail = _tail_reader(harness, path, create=True)
        showing_tail = tail is not None and (cursor or "").partition(":")[0] == tail.epoch
        if tail is not None and not showing_tail and _unread(tail, path) > TAIL_BYTES:
            # Left from a visit long ago: its end is no longer the log's end.
            _drop_tail_reader(harness, path)
            tail = _tail_reader(harness, path, create=True)
        if tail is not None:
            # A client already showing the end has the whole log read next;
            # a client opening the chat gets the end before any of it.
            if showing_tail:
                reader.poll()
            if reader.behind or reader.offset == 0:
                with tail.lock:
                    tail.poll()
                    reset, items = tail.since(cursor)
                    return tail, reset, items, True
    reader.poll()
    if not reader.behind:
        _drop_tail_reader(harness, path)
    reset, items = reader.since(cursor)
    return reader, reset, items, False


def summary_reader(harness, path):
    """The reader for a transcript only its Summary is wanted from: a
    subagent's, or any file a cost estimate adds up."""
    return _cached_reader(_summary_readers, SUMMARY_READERS_MAX, harness, path, True)


def harness_of(meta):
    harness = meta.get("harness")
    if harnesses.known(harness):
        return harness
    return "claude" if meta.get("sessionId") else None


def _runs_dir():
    return os.environ.get("ORC_RUNS_DIR") or os.path.join(os.path.expanduser("~"), ".orc", "runs")


def _run_dir(meta):
    run_id = meta.get("runId")
    if not isinstance(run_id, str) or not RUN_ID.fullmatch(run_id) or ".." in run_id:
        return None
    return os.path.join(_runs_dir(), run_id)


def _owner(harness, meta):
    owner = meta.get("sessionId") if harness == "claude" else meta.get("codexThreadId")
    return owner if isinstance(owner, str) and owner else None


def _saved_owner(meta):
    harness = harness_of(meta)
    owner = _owner(harness, meta) if harness in ("claude", "codex") else None
    return owner if owner and SESSION_ID.fullmatch(owner) else None


def conversation_copy(meta, run_dir):
    """(original, link, packed) for a Claude or Codex run's conversation: the
    transcript or rollout on this machine, or None once it is gone, and where
    archiving keeps a hard link to it or a gzipped copy in ``run_dir``. None
    for a run with no such conversation."""
    owner = _saved_owner(meta)
    if owner is None:
        return None
    original = locate(harness_of(meta), owner)
    return (original, Path(run_dir) / (SAVED_LINK % owner),
            Path(run_dir) / (SAVED_TRANSCRIPT % owner))


def kept_conversation(link, packed):
    """Whichever of a saved link and gzipped copy exists, the link first."""
    for path in (link, packed):
        try:
            if stat.S_ISREG(os.lstat(path).st_mode):
                return path
        except OSError:
            continue
    return None


def saved_conversation(meta):
    """The conversation archiving kept in the run folder, or None."""
    owner, run_dir = _saved_owner(meta), _run_dir(meta)
    if owner is None or run_dir is None:
        return None
    return kept_conversation(Path(run_dir) / (SAVED_LINK % owner),
                             Path(run_dir) / (SAVED_TRANSCRIPT % owner))


def _harness_transcript(meta, run_dir=None):
    """A harness package's turns gathered in the run folder, or None before
    its first turn wrote anything. ``run_dir`` names another folder of
    headless turns in place of the run's. With the package off, what it
    already gathered still reads as history."""
    if run_dir is None:
        run_dir = _run_dir(meta)
        if run_dir is None:
            return None
    if not os.path.isdir(os.path.join(run_dir, headless_session.STATE_DIR)):
        return None
    harness = harness_of(meta)
    module = harnesses.reader(harness)
    try:
        path = Path(module.sync_transcript(run_dir) if module is not None
                    else headless_session.harness_transcript(run_dir, harness))
        return path if path.is_file() and path.stat().st_size else None
    except OSError:
        return None


def session_transcript(meta):
    """(harness, transcript path) for a run's own conversation, or
    (harness, None) when it has none on this machine yet."""
    harness = harness_of(meta)
    if harness not in harnesses.CORE_AGENTS:
        return harness, _harness_transcript(meta)
    owner = _owner(harness, meta) if harness else None
    return harness, ((locate(harness, owner) or saved_conversation(meta)) if owner else None)


def session_transcript_path(meta):
    """Read-only counterpart to ``session_transcript``: returns an existing
    non-empty transcript path without triggering harness transcript sync."""
    harness = harness_of(meta)
    if harness not in harnesses.CORE_AGENTS:
        run_dir = _run_dir(meta)
        if run_dir is None or harness is None:
            return harness, None
        path = Path(headless_session.harness_transcript(run_dir, harness))
        try:
            return harness, (path if path.is_file() and path.stat().st_size else None)
        except OSError:
            return harness, None
    owner = _owner(harness, meta) if harness else None
    return harness, ((locate(harness, owner) or saved_conversation(meta)) if owner else None)


def search_transcripts(meta, run_dir):
    """[(key, harness, path)] for every conversation run search indexes for
    the run in ``run_dir``: the sessions a switch superseded, then the
    current one. ``key`` names the session, so its transcript moving to an
    archived copy reads as the same conversation. Unlike
    ``session_transcript`` it never gathers a harness package's turns: the
    index reads what Chat already gathered."""
    found = []

    def add(key, harness, path):
        if path is not None and all(key != k and str(path) != p for k, _, p in found):
            found.append((key, harness, str(path)))

    for entry in _superseded_history(meta):
        harness, path = _history_transcript(entry, run_dir=run_dir)
        owner = entry.get("sessionId") if harness == "claude" else entry.get("codexThreadId")
        add(owner if isinstance(owner, str) and owner else str(path), harness, path)
    harness = harness_of(meta)
    if harness is not None and harness not in harnesses.CORE_AGENTS:
        path = headless_session.harness_transcript(run_dir, harness)
        add(path, harness, path if os.path.isfile(path) else None)
    elif harness is not None:
        owner = _saved_owner(meta)
        if owner is not None:
            add(owner, harness, locate(harness, owner) or kept_conversation(
                Path(run_dir) / (SAVED_LINK % owner), Path(run_dir) / (SAVED_TRANSCRIPT % owner)))
    return found


def message_texts(harness, path, resume=None, *, user_only=False):
    """(texts, resume) for a transcript: the text of each message the user
    and the agent wrote, as Chat shows them, read from ``resume`` (what the
    last call returned) to the end. A different file under the same path
    reads from its start, so a caller compares ``resume[0]`` to tell."""
    reader = Reader(harness, path, text_only=True)
    if resume:
        reader.identity, reader.offset = tuple(resume[0]), int(resume[1])
    while reader.poll() and reader.behind:
        pass
    texts = []
    for item in reader.items:
        if item.get("kind") == "user" or (not user_only and item.get("kind") == "assistant"):
            texts.extend(text for text in (item.get("text"), (item.get("promptFile") or {}).get("body"))
                         if isinstance(text, str) and text.strip())
    return texts, [list(reader.identity or ()), reader.offset]


effort_level = run_subagents.effort_level


def launch_effort(args):
    for index, arg in enumerate(args):
        if arg == "--effort" and index + 1 < len(args):
            return effort_level(args[index + 1])
        if arg.startswith("model_reasoning_effort="):
            return effort_level(arg.split("=", 1)[1].strip('"\''))
    return None


def launch_fast(args):
    if 'service_tier="ultrafast"' in args:
        return "ultrafast"
    return any(flag in args for flag in ('service_tier="fast"', '{"fastMode": true}', '--fast'))


def launch_model(args):
    for index, arg in enumerate(args):
        if arg == "--model" and index + 1 < len(args):
            model = str(args[index + 1]).strip()
            return model if model and model != "default" else None
    return None


def _switch_divider_text(harness, model=None, effort=None, account=None):
    parts = []
    if isinstance(model, str) and model.strip() and model != "default":
        parts.append(model.strip())
    elif harness:
        parts.append(harnesses.label(harness))
    if isinstance(effort, str) and effort.strip():
        parts.append(effort.strip().capitalize())
    label = " ".join(parts) or "new session"
    if account:
        display = "~/%s" % account if account.startswith(".") else account
        label = "%s (%s)" % (label, display)
    return "Switched to " + label


def _history_transcript(entry, run_dir=None):
    prev_harness = entry.get("harness") or ("claude" if entry.get("sessionId") else None)
    if not prev_harness or not harnesses.known(prev_harness):
        return None, None
    retained = entry.get("retainedTranscript")
    if isinstance(retained, str) and retained:
        candidate = Path(retained)
        # A conversation imported from another app is kept in the format
        # of the agent whose reader parses it, which can differ from its own.
        reader_harness = entry.get("transcriptFormat")
        if reader_harness not in ("claude", "codex"):
            reader_harness = prev_harness
        try:
            if candidate.is_file() and candidate.stat().st_size > 0:
                return reader_harness, candidate
        except OSError:
            pass
    if prev_harness in ("claude", "codex"):
        prev_owner = entry.get("sessionId") if prev_harness == "claude" else entry.get("codexThreadId")
        if isinstance(prev_owner, str) and prev_owner:
            found = locate(prev_harness, prev_owner)
            if found is not None:
                return prev_harness, found
            if run_dir and SESSION_ID.fullmatch(prev_owner):
                saved = kept_conversation(Path(run_dir) / (SAVED_LINK % prev_owner),
                                          Path(run_dir) / (SAVED_TRANSCRIPT % prev_owner))
                if saved is not None:
                    return prev_harness, saved
    return prev_harness, None


def _superseded_history(meta):
    history = meta.get("sessionHistory")
    if not isinstance(history, list):
        return []
    return [entry for entry in history if isinstance(entry, dict) and entry.get("state") == "superseded"]


def _history_items(meta, superseded, current_path=None, harness_run_dir=None):
    run_dir = harness_run_dir or _run_dir(meta)
    items = []
    for pos, entry in enumerate(superseded):
        prev_harness, prev_path = _history_transcript(entry, run_dir=run_dir)
        if prev_harness and prev_path is not None and (current_path is None or prev_path != current_path):
            reader = _reader(prev_harness, prev_path)
            with reader.lock:
                reader.poll()
                _, segment = reader.since(None)
            for item in segment:
                copy = dict(item)
                copy["id"] = "h%d:%s" % (pos, item["id"])
                items.append(copy)
        switched = entry.get("switchedTo") if isinstance(entry.get("switchedTo"), dict) else {}
        next_entry = superseded[pos + 1] if pos + 1 < len(superseded) else None
        target_harness = switched.get("harness") or (next_entry.get("harness") if next_entry else harness_of(meta))
        target_model = switched.get("model") or (None if next_entry else meta.get("launchModel"))
        target_effort = switched.get("effort") or (None if next_entry else meta.get("launchEffort"))
        target_account = switched.get("agentAccount") or switched.get("claudeAccount") or (
            (next_entry.get("agentAccount") or next_entry.get("claudeAccount"))
            if next_entry else (meta.get("agentAccount") or meta.get("claudeAccount"))
        )
        prev_account = entry.get("agentAccount") or entry.get("claudeAccount")
        account_changed = (
            bool(target_harness)
            and target_harness == prev_harness
            and bool(target_account)
            and target_account != prev_account
        )
        token = entry.get("token") or str(pos)
        imported_from = entry.get("importedFrom")
        divider = {
            "id": "switch:%s" % token,
            "kind": "model-switch",
            "at": entry.get("supersededAt"),
            "harness": target_harness,
            "text": (IMPORTED_DIVIDER % IMPORT_SOURCES[imported_from]
                     if imported_from in IMPORT_SOURCES else _switch_divider_text(
                         target_harness, target_model, target_effort,
                         target_account if account_changed else None,
                     )),
        }
        if target_model:
            divider["model"] = target_model
        if target_effort:
            divider["effort"] = target_effort
        if target_account:
            divider["account"] = target_account
            if target_harness == "claude":
                divider["claudeAccount"] = target_account
        if account_changed:
            divider["accountChanged"] = True
        items.append(divider)
    return items


def timeline(meta, cursor=None, harness_run_dir=None, tail_first=False):
    """The chat payload for one run's session: the items ``cursor`` lacks.

    ``state`` says why a payload carries no items: ``waiting`` before the
    agent's hook has recorded its session, ``missing`` when the recorded
    session left no transcript on this machine. ``harness_run_dir`` reads a
    harness package's turns from that folder instead of the run's.
    ``tail_first`` lets a long log answer from its end first: see
    ``_session_page``. A payload marked ``tail`` holds only that end."""
    harness = harness_of(meta)
    effort = _effort(meta)
    if harness is None:
        return {"supported": False, "harness": harness, "items": [],
                "cursor": None, "reset": True}
    if harness not in harnesses.CORE_AGENTS:
        # A harness transcript lives in the run folder, so only its first output ends the wait.
        path = _harness_transcript(meta, harness_run_dir)
        waiting = path is None
    else:
        owner = _owner(harness, meta)
        waiting = owner is None
        path = None if waiting else (locate(harness, owner) or saved_conversation(meta))
    superseded = _superseded_history(meta)
    if not superseded:
        if waiting:
            return {"supported": True, "harness": harness, "state": "waiting",
                    "items": [], "cursor": None, "reset": True, "effort": effort}
        if path is None:
            return {"supported": True, "harness": harness, "state": "missing",
                    "items": [], "cursor": None, "reset": True, "effort": effort}
        with _reader(harness, path).lock:
            reader, reset, items, tail = _session_page(harness, path, cursor, tail_first)
            return {"supported": True, "harness": harness, "state": "ready",
                    "items": items, "cursor": reader.cursor, "reset": reset,
                    "more": tail or reader.behind, "tail": tail,
                    "subagents": _subagents(meta, harness, path, reader),
                    "model": _model(meta, reader), "effort": _effort(meta, reader)}
    history_key = "h%d:%s" % (len(superseded), superseded[-1].get("token") or len(superseded))
    if waiting or path is None:
        prior_items = _history_items(meta, superseded, current_path=None, harness_run_dir=harness_run_dir)
        if prior_items:
            wait_cursor = "%s|wait" % history_key
            if cursor == wait_cursor:
                return {"supported": True, "harness": harness, "state": "ready",
                        "items": [], "cursor": wait_cursor, "reset": False, "effort": effort}
            return {"supported": True, "harness": harness, "state": "ready",
                    "items": prior_items, "cursor": wait_cursor, "reset": True, "effort": effort}
        return {"supported": True, "harness": harness, "state": "waiting" if waiting else "missing",
                "items": [], "cursor": None, "reset": True, "effort": effort}
    req_history, sep, req_cursor = (cursor or "").partition("|")
    same_history = bool(sep and req_history == history_key)
    with _reader(harness, path).lock:
        reader, reset, current_items, tail = _session_page(
            harness, path, req_cursor if same_history else None, tail_first)
        combined_cursor = "%s|%s" % (history_key, reader.cursor)
        if tail:
            # The end comes first; the runs before it come with the whole log.
            out_items = current_items
            reset = reset or not same_history
        elif reset or not same_history:
            prior_items = _history_items(meta, superseded, current_path=path, harness_run_dir=harness_run_dir)
            out_items = prior_items + current_items
            reset = True
        else:
            out_items = current_items
        return {"supported": True, "harness": harness, "state": "ready",
                "items": out_items, "cursor": combined_cursor, "reset": reset,
                "more": tail or reader.behind, "tail": tail, "subagents": _subagents(meta, harness, path, reader),
                "model": _model(meta, reader), "effort": _effort(meta, reader)}


def _launch_effort(meta):
    effort = effort_level(meta.get("launchEffort"))
    if effort:
        return effort
    run_dir = _run_dir(meta)
    launch = headless_session.read_launch(run_dir) if run_dir else None
    if launch and launch["agent"] == harness_of(meta):
        return launch_effort(launch["extraArgs"])
    return None


def _model(meta, reader):
    """The model a run's session last reported. Amp's Claude Code mode reports
    only the mode, whichever model it was pinned to, so the launch names it."""
    reported = reader.summary.model
    if reported in run_lifecycle.GENERIC_LAUNCH_MODELS:
        return run_lifecycle.inherited_launch_model(meta) or reported
    return reported


def _effort(meta, reader=None):
    """The effort a run's agent works at: what its session last reported, or
    what it was launched with until the session says."""
    if reader is not None and reader.summary.effort:
        return {"level": reader.summary.effort, "source": "session"}
    return {"level": _launch_effort(meta), "source": "launch"}


def effective_effort(meta):
    """The run's latest session-reported effort, or its launch effort."""
    harness, path = session_transcript(meta)
    if path is not None:
        reader = summary_reader(harness, path)
        with reader.lock:
            reader.poll()
            if reader.summary.effort:
                return reader.summary.effort
    return _launch_effort(meta)


def _active(meta):
    """Whether a run's agent may still be at work: a settled run's is gone."""
    return meta.get("status") not in ("complete", "cancelled", "merged", "merged-to-parent")


def _subagents(meta, harness, path, reader, billed=None):
    """The subagents ``reader``'s transcript started. A settled run's agent is
    gone, so none of them still counts as running. ``billed`` collects each
    one's own model calls by its id, without those its parent bills."""
    rows = run_subagents.snapshot(harness, path, reader.summary, summary_reader, locate,
                                  active=_active(meta), billed=billed)
    if billed is not None:
        seen = {key for key, _ in reader.summary.calls_billed()}
        for ident, calls in billed.items():
            billed[ident] = [(key, entry) for key, entry in calls if key not in seen]
    return rows


def crew(meta, billed=None):
    """The Factory tab's view of a run's own conversation: the model and
    effort it runs on and the subagents it started, read without building
    chat items. ``billed`` collects each subagent's model calls, for its cost."""
    harness, path = session_transcript(meta)
    if path is None:
        return {"harness": harness, "model": None, "effort": _effort(meta), "subagents": [],
                "advisor": None, "more": False}
    reader = summary_reader(harness, path)
    with reader.lock:
        reader.poll()
        advisor = reader.summary.advisor
        return {"harness": harness, "model": _model(meta, reader), "effort": _effort(meta, reader),
                "subagents": _subagents(meta, harness, path, reader, billed),
                "advisor": advisor.snapshot(active=_active(meta)) if advisor else None, "more": reader.behind}


def _waterfall_cache_key(cache_tag, reader, main, live, now, subagents, billed, workers):
    active_worker = any(w.get("state") in ("queued", "launching", "running", "waiting") for w in workers)
    now_bucket = round(now, 1) if (now is not None and (live or active_worker)) else None
    subagents_sig = tuple(
        (
            row.get("id"), row.get("kind"), row.get("name"), row.get("role"),
            row.get("model"), row.get("effort"), row.get("status"),
            row.get("startedAt"), row.get("endedAt"), row.get("updatedAt"),
            row.get("durationMs"), row.get("tokens"),
            len(calls), calls[-1][0] if calls else None,
            calls[-1][1].get("model") if calls else None,
        )
        for row in subagents
        for calls in (billed.get(row.get("id"), ()),)
    )
    workers_sig = tuple(
        (
            w.get("taskId"), w.get("state"), w.get("updatedAt"), w.get("createdAt"),
            w.get("childRunId"), w.get("live"), w.get("title"), w.get("text"),
            w.get("role"), w.get("agent"), w.get("model"), w.get("effort"), w.get("error"),
            (u.get("model"), u.get("effort"), u.get("updatedAt"), u.get("more"),
             len(u.get("calls") or ()), u.get("stamp")) if u else None,
        )
        for w in workers
        for u in (w.get("usage"),)
    )
    return (
        cache_tag,
        reader.epoch, reader.rev, reader.offset, len(reader.summary.ledger), reader.summary.tokens,
        main["model"], main["effort"], bool(live), now_bucket,
        subagents_sig, workers_sig,
    )


def _waterfall_build_tag(build):
    closure = tuple(id(cell.cell_contents) for cell in (getattr(build, "__closure__", None) or ()))
    globs = getattr(build, "__globals__", None) or {}
    rw = globs.get("run_waterfall") or sys.modules.get("run_waterfall")
    mp = globs.get("model_prices") or sys.modules.get("model_prices")
    return (
        getattr(build, "__code__", build),
        closure,
        getattr(rw, "build", None),
        getattr(mp, "model_cost", None),
    )


def waterfall(meta, build, live=False, now=None, workers=()):
    """Run Control's waterfall for a run's own conversation: ``build`` (a
    run_waterfall.build with its price bound) over the chat items and model
    calls already read, or None when there is nothing timed to show.
    ``workers`` are the run's Orchestrate tasks, for build to place.
    Returns (payload, whether more of the transcript is still to read)."""
    harness, path = session_transcript(meta)
    if path is None:
        return None, False
    reader = waterfall_reader(harness, path)
    with reader.lock:
        reader.poll(budget=None)
        billed = {}
        subagents = run_subagents.snapshot(
            harness, path, reader.summary, summary_reader, locate,
            active=live, billed=billed, read_all=True)
        main_model = _model(meta, reader)
        if harness == "gemini":
            gt = run_subagents._gemini_transcript()
            if gt is not None:
                main_model = gt.orchestrator_model(main_model) or main_model
        main = {"model": main_model, "effort": _effort(meta, reader)["level"]}
        cache_key = _waterfall_cache_key(
            _waterfall_build_tag(build), reader, main, live, now, subagents, billed, workers)
        if reader._waterfall_cache is not None and reader._waterfall_cache[0] == cache_key:
            return reader._waterfall_cache[1], reader.behind
        payload = build(reader.items, reader.summary.calls_billed(),
                        subagents, billed, live=live, now=now, workers=workers, main=main)
        reader._waterfall_cache = (cache_key, payload)
        return payload, reader.behind


def worker_usage(meta):
    """What an Orchestrate worker's own conversation adds to its parent's
    waterfall: the model and effort it ran on, when it last wrote, and its
    model calls with its subagents', read without building chat items. None
    when the worker has no transcript on this machine."""
    harness, path = session_transcript(meta)
    if path is None:
        return None
    reader = summary_reader(harness, path)
    with reader.lock:
        reader.poll(budget=None)
        billed = {}
        run_subagents.snapshot(
            harness, path, reader.summary, summary_reader, locate,
            active=False, billed=billed, read_all=True)
        calls, seen = [], set()
        for key, entry in [*reader.summary.calls_billed(), *(call for rows in billed.values() for call in rows)]:
            # A message a subagent shares with its parent is billed once.
            if key not in seen:
                seen.add(key)
                calls.append((key, entry))
        return {"model": _model(meta, reader), "effort": _effort(meta, reader)["level"],
                "updatedAt": reader.summary.updated, "calls": calls, "more": reader.behind,
                "stamp": reader.read_stamp}


def mcp_calls(meta, server):
    """(calls, more): the calls this run's Claude agent made to the MCP server
    it knows as ``server``, oldest first, each with how the call ended for the
    agent. ``more`` says a long session has more to read, as the chat's polls
    do, so the caller asks again for its newer calls."""
    harness, transcript = session_transcript(meta)
    if harness != "claude" or transcript is None:
        return [], False
    names = {server, re.sub(r"[^A-Za-z0-9_-]", "_", server)}
    reader = _reader(harness, transcript)
    with reader.lock:
        reader.poll()
        return ([{**call, "status": (reader._item("tool:" + tool_id) or {}).get("status")}
                 for tool_id, call in reader.mcp_calls.items() if call["server"] in names], reader.behind)


def changed_by_session(meta, path):
    """Whether this run's own agent wrote ``path``, an absolute path. The
    chat's changed-files card can open such a file even outside the
    checkout, a scratchpad note for one, and nothing else outside it."""
    harness, transcript = session_transcript(meta)
    if transcript is None:
        return False
    wanted = os.path.realpath(path)
    reader = _reader(harness, transcript)
    with reader.lock:
        reader.poll()
        return any(isinstance(file, dict) and isinstance(file.get("fullPath"), str)
                   and os.path.realpath(file["fullPath"]) == wanted
                   for item in reader.items for file in item.get("files") or [])


def image_referenced_by_session(meta, path):
    """Temporary previews live outside the checkout; the assistant's exact image
    link is required before chat may serve one."""
    return path_referenced_by_session(meta, path, image=True)


def _named_paths(text, image):
    """Paths an assistant message names. An image needs an image embed or an
    image file in a code span; any file may also be a link or a bare path."""
    if "`/" in text or "`~/" in text:
        for match in re.finditer(r"(?<!`)(`+)((?:/|~/)[^`\r\n]+)\1(?!`)", text):
            if not image or re.search(r"\.(?:png|jpe?g|webp|gif|bmp|avif)$", match[2], re.I):
                yield match[2]
    if "](" in text:
        embed = r"!" if image else r"!?"
        for match in re.finditer(embed + r'\[(?:\\.|[^\]\\])*\]\(\s*(?:<([^>\r\n]+)>|([^\s)]+))(?:\s+"[^"\r\n]*")?\s*\)', text):
            source = match[1] or match[2]
            if source.lower().startswith("file://"):
                url = urllib.parse.urlsplit(source)
                source = urllib.parse.unquote(url.path) if url.netloc in ("", "localhost") else ""
            yield source
    if not image and "/" in text:
        for match in re.finditer(r"(?<![\w`/~:.])((?:~/|/)[^\s`<>()\[\]\"']+)", text):
            yield match[1].rstrip(".,;:!?")


def path_referenced_by_session(meta, path, image=False):
    """A file outside the run's folders is served only when an assistant
    message names its exact path; the user's own messages never count."""
    harness, transcript = session_transcript(meta)
    if transcript is None:
        return False
    reader = _reader(harness, transcript)
    with reader.lock:
        reader.poll()
        for item in reader.items:
            if item.get("kind") != "assistant":
                continue
            for source in _named_paths(item.get("text", ""), image):
                source = os.path.expanduser(source)
                if (os.path.isabs(source) and not source.startswith("//")
                        and not os.path.islink(source) and os.path.realpath(source) == path):
                    return True
    return False


def _read_transcript_image(harness, path, key):
    reader = _reader(harness, path)
    with reader.lock:
        reader.poll()
        position = reader.image_records.get(key)
        if position is None:
            # An image the chat showed while it held only the log's end.
            tail = _tail_reader(harness, path, create=False)
            position = tail.image_records.get(key) if tail is not None else None
            if position is None:
                return None
        offset, wanted = position
        try:
            with _open_transcript(path) as stream:
                info = os.fstat(stream.fileno())
                if reader._identity(info) != reader.identity:
                    return None
                stream.seek(offset)
                record = json.loads(stream.readline(LINE_LIMIT))
            for url in image_blocks(record):
                if hashlib.sha256(url.encode()).hexdigest() == wanted:
                    match = IMAGE_DATA.fullmatch(url)
                    return base64.b64decode(re.sub(r"\s", "", match[2]), validate=True), match[1]
        except (OSError, EOFError, ValueError, binascii.Error):
            return None
    return None


def transcript_image(meta, key):
    harness, path = session_transcript(meta)
    if harness and path is not None:
        found = _read_transcript_image(harness, path, key)
        if found is not None:
            return found
    run_dir = _run_dir(meta)
    for entry in reversed(_superseded_history(meta)):
        prev_harness, prev_path = _history_transcript(entry, run_dir=run_dir)
        if prev_harness and prev_path is not None and prev_path != path:
            found = _read_transcript_image(prev_harness, prev_path, key)
            if found is not None:
                return found
    return None
