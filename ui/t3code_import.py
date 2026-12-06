"""Bring t3code's conversations into Orc as settled runs.

t3code (pingdotgg/t3code) keeps every conversation in one SQLite database,
``~/.t3/userdata/state.sqlite``: a thread per conversation, its project folder,
the agent session behind it and every message. Orc only reads that file, opened
read-only, and never changes anything under ``~/.t3``.

Each thread becomes a run whose id carries the thread's start time, whose
files carry its last activity, and whose meta names the thread in
``importedFrom``, so a second import skips it. When the agent's own session is
still on this machine (a Claude transcript for the same folder, or a Codex
rollout), the run is that session and carries on in it. Otherwise the run
keeps the messages as a transcript in its folder, shown in Chat as the
conversation before a divider, and its next message starts a fresh session
that is pointed at ``imported/conversation.md``.
"""

from __future__ import annotations

import datetime as dt
import gzip
import json
import os
import re
import shutil
import sqlite3
import tempfile
import uuid
from pathlib import Path

SOURCE = "t3code"
HOME_ENV = "ORC_T3CODE_HOME"
IMPORT_DIR = "imported"
TRANSCRIPT = "t3code-transcript.jsonl.gz"
CONVERSATION = "conversation.md"
HISTORY_TOKEN = "t3code"
# t3code's provider names, as Orc's harness names.
HARNESS = {"claudeAgent": "claude", "codex": "codex"}
SLUG_WORDS = 5
TITLE_LIMIT = 80


class T3codeError(Exception):
    """t3code's data could not be read."""


def home():
    return Path(os.environ.get(HOME_ENV) or os.path.expanduser("~/.t3"))


def database(base=None):
    return Path(base or home()) / "userdata" / "state.sqlite"


def _connect(path):
    try:
        # mode=ro never writes, so t3code can stay open while Orc reads.
        connection = sqlite3.connect("file:%s?mode=ro" % path.as_posix(), uri=True, timeout=5)
        connection.row_factory = sqlite3.Row
        connection.execute("select 1 from projection_threads limit 1")
        return connection
    except sqlite3.Error as error:
        raise T3codeError("could not read t3code's conversations: %s" % error) from error


def _json(text):
    try:
        value = json.loads(text) if text else None
    except ValueError:
        return None
    return value if isinstance(value, dict) else None


def _owner(provider, cursor):
    """The agent's own id for the session: Claude's session id or Codex's thread id."""
    cursor = _json(cursor) or {}
    owner = cursor.get("resume") if provider == "claude" else cursor.get("threadId")
    return owner if isinstance(owner, str) and owner else None


def _threads(connection):
    rows = connection.execute("""
        select t.thread_id, t.title, t.branch, t.worktree_path, t.created_at, t.updated_at,
               t.model_selection_json, p.workspace_root, p.title as project,
               r.provider_name, r.resume_cursor_json, s.provider_name as session_provider,
               (select count(*) from projection_thread_messages m
                 where m.thread_id = t.thread_id and m.role in ('user', 'assistant')) as messages
          from projection_threads t
          join projection_projects p on p.project_id = t.project_id
          left join provider_session_runtime r on r.thread_id = t.thread_id
          left join projection_thread_sessions s on s.thread_id = t.thread_id
         where t.deleted_at is null and t.archived_at is null
         order by t.created_at""").fetchall()
    threads = []
    for row in rows:
        provider = HARNESS.get(row["provider_name"] or row["session_provider"])
        model = (_json(row["model_selection_json"]) or {}).get("model")
        if provider is None:
            provider = "codex" if isinstance(model, str) and model.startswith("gpt") else "claude"
        threads.append({
            "threadId": row["thread_id"],
            "title": (row["title"] or "").strip() or "t3code conversation",
            "branch": row["branch"] or None,
            "worktreePath": row["worktree_path"] or None,
            "createdAt": row["created_at"],
            "updatedAt": row["updated_at"] or row["created_at"],
            "model": model if isinstance(model, str) else None,
            "projectPath": row["workspace_root"],
            "project": row["project"] or os.path.basename(row["workspace_root"] or ""),
            "harness": provider,
            "owner": _owner(provider, row["resume_cursor_json"]),
            "messages": row["messages"],
        })
    return threads


def _messages(connection, thread_id):
    return [dict(row) for row in connection.execute("""
        select message_id, role, text, created_at from projection_thread_messages
         where thread_id = ? and role in ('user', 'assistant', 'reasoning')
           and length(trim(text)) > 0
         order by created_at, message_id""", (thread_id,))]


def imported_threads(runs_dir):
    """{t3code thread id: run id} for every run an earlier import made."""
    found = {}
    try:
        names = os.listdir(runs_dir)
    except OSError:
        return found
    for name in names:
        path = os.path.join(runs_dir, name, "meta.json")
        try:
            with open(path, "rb") as handle:
                raw = handle.read()
        except OSError:
            continue
        if b'"t3code"' not in raw:
            continue
        try:
            origin = json.loads(raw).get("importedFrom")
        except (ValueError, AttributeError):
            continue
        if isinstance(origin, dict) and origin.get("source") == SOURCE and origin.get("threadId"):
            found[origin["threadId"]] = name
    return found


def read(runs_dir, base=None):
    """(threads, imported) or None when t3code has no data on this machine."""
    path = database(base)
    if not path.is_file():
        return None
    connection = _connect(path)
    try:
        threads = _threads(connection)
    finally:
        connection.close()
    return threads, imported_threads(runs_dir)


def summary(runs_dir, base=None):
    """What Settings' card shows: how many conversations, how many are new, and by project."""
    found = read(runs_dir, base)
    if found is None:
        return {"available": False}
    threads, imported = found
    projects = {}
    for thread in threads:
        if thread["threadId"] in imported:
            continue
        entry = projects.setdefault(thread["projectPath"], {
            "name": thread["project"], "path": thread["projectPath"], "count": 0})
        entry["count"] += 1
    fresh = sum(entry["count"] for entry in projects.values())
    return {"available": True, "total": len(threads), "new": fresh,
            "imported": len(threads) - fresh,
            "projects": sorted(projects.values(), key=lambda entry: (-entry["count"], entry["name"]))}


def _time(value):
    try:
        parsed = dt.datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=dt.timezone.utc)


def run_id_for(title, created_at, taken):
    """Orc's ``<slug>-YYYYMMDD-HHMM`` run id, stamped with the thread's own
    local start time so the sidebar dates it from then."""
    slug = "-".join(re.findall(r"[a-z0-9]+", title.lower())[:SLUG_WORDS]) or "conversation"
    stamp = (_time(created_at) or dt.datetime.now(dt.timezone.utc)).astimezone().strftime("%Y%m%d-%H%M")
    base = "%s-%s" % (slug, stamp)
    run_id, suffix = base, 2
    while taken(run_id):
        run_id, suffix = "%s-%d" % (base, suffix), suffix + 1
    return run_id


def _title(title):
    title = " ".join(title.split())
    if len(title) <= TITLE_LIMIT:
        return title
    return title[:TITLE_LIMIT - 1].rsplit(" ", 1)[0].rstrip(" ,.;:-") + "…"


def transcript_records(messages):
    """The messages as Claude Code transcript records, which Orc's Chat reads:
    prompts as user records, replies as text and thinking as thinking blocks."""
    for message in messages:
        text = message["text"].strip()
        role = message["role"]
        record = {"uuid": "t3code-%s" % message["message_id"], "timestamp": message["created_at"]}
        if role == "user":
            yield dict(record, type="user", message={"role": "user", "content": text})
        else:
            block = ({"type": "text", "text": text} if role == "assistant"
                     else {"type": "thinking", "thinking": text})
            yield dict(record, type="assistant", message={"role": "assistant", "content": [block]})


def conversation_markdown(thread, messages):
    """The conversation as plain text for the fresh session that carries it on."""
    lines = ["# %s" % thread["title"], "",
             "Imported from t3code. It started %s in %s%s." % (
                 thread["createdAt"], thread["projectPath"],
                 " on branch %s" % thread["branch"] if thread["branch"] else ""), ""]
    names = {"user": "User", "assistant": "Agent"}
    for message in messages:
        if message["role"] in names:
            lines += ["## %s (%s)" % (names[message["role"]], message["created_at"]), "",
                      message["text"].strip(), ""]
    return "\n".join(lines)


def _session_cwd(thread):
    """The folder the agent ran in, while it still exists."""
    for path in (thread["worktreePath"], thread["projectPath"]):
        if path and os.path.isdir(path):
            return path
    return None


def _live_session(thread, locate):
    """Whether the agent's own session is still here to resume. Claude finds
    a session by the folder it ran in, so that folder must still exist."""
    owner = thread["owner"]
    if not owner:
        return False
    if thread["harness"] == "claude" and thread["worktreePath"] and not os.path.isdir(thread["worktreePath"]):
        return False
    return locate(thread["harness"], owner) is not None


def build_meta(thread, run_id, run_dir, live, now):
    cwd = _session_cwd(thread)
    project = thread["projectPath"] if thread["projectPath"] and os.path.isdir(thread["projectPath"]) else None
    origin = {"source": SOURCE, "threadId": thread["threadId"], "createdAt": thread["createdAt"],
              "updatedAt": thread["updatedAt"], "importedAt": now, "messages": thread["messages"],
              "resumed": live}
    for key in ("branch", "worktreePath", "projectPath"):
        if thread[key]:
            origin[key] = thread[key]
    meta = {"runId": run_id, "source": SOURCE, "sourceRef": thread["threadId"],
            "title": _title(thread["title"]), "phase": "done", "status": "complete",
            "harness": thread["harness"], "sessionBackend": "headless", "importedFrom": origin}
    if project:
        meta["mainRepoPath"] = project
    if cwd:
        meta["repoPath"] = cwd if live else (project or cwd)
    if thread["model"]:
        meta["launchModel"] = thread["model"]
    if live:
        meta["sessionId" if thread["harness"] == "claude" else "codexThreadId"] = thread["owner"]
        return meta
    entry = {"state": "superseded", "harness": thread["harness"], "token": HISTORY_TOKEN,
             "importedFrom": SOURCE, "supersededAt": thread["updatedAt"], "transcriptFormat": "claude",
             "retainedTranscript": os.path.join(run_dir, IMPORT_DIR, TRANSCRIPT)}
    if thread["owner"]:
        entry["sessionId" if thread["harness"] == "claude" else "codexThreadId"] = thread["owner"]
    meta["sessionHistory"] = [entry]
    if thread["harness"] == "claude":
        # A fresh id: the old one names a session Claude Code no longer has.
        meta["sessionId"] = str(uuid.uuid4())
    return meta


def _write(path, data):
    fd, temporary = tempfile.mkstemp(dir=os.path.dirname(path), prefix=".import-")
    with os.fdopen(fd, "wb") as handle:
        handle.write(data)
    os.replace(temporary, path)


def _date_files(run_dir, when):
    """Give the run's files the thread's last activity, which the sidebar shows as its age."""
    stamp = when.timestamp()
    for root, dirs, files in os.walk(run_dir):
        for name in files:
            os.utime(os.path.join(root, name), (stamp, stamp))
        for name in dirs:
            os.utime(os.path.join(root, name), (stamp, stamp))
    os.utime(run_dir, (stamp, stamp))


def write_run(runs_dir, thread, messages, locate, now=None):
    """Make one settled run for ``thread``. Returns its run id."""
    now = now or dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")
    run_id = run_id_for(thread["title"], thread["createdAt"],
                        lambda name: os.path.exists(os.path.join(runs_dir, name)))
    run_dir = os.path.join(runs_dir, run_id)
    folder = os.path.join(run_dir, IMPORT_DIR)
    os.makedirs(folder)
    try:
        live = _live_session(thread, locate)
        lines = "".join(json.dumps(record) + "\n" for record in transcript_records(messages))
        _write(os.path.join(folder, TRANSCRIPT), gzip.compress(lines.encode()))
        _write(os.path.join(folder, CONVERSATION), conversation_markdown(thread, messages).encode())
        meta = build_meta(thread, run_id, run_dir, live, now)
        # meta.json last: a run folder without it is not a run yet.
        _write(os.path.join(run_dir, "meta.json"), (json.dumps(meta, indent=2) + "\n").encode())
    except BaseException:
        shutil.rmtree(run_dir, ignore_errors=True)
        raise
    _date_files(run_dir, _time(thread["updatedAt"]) or dt.datetime.now(dt.timezone.utc))
    return run_id


def import_all(runs_dir, locate, base=None, add_project=None, dry_run=False):
    """Import every t3code conversation not yet in Orc.

    ``locate(harness, owner)`` finds the agent's own session on this machine;
    ``add_project(path)`` registers a folder Orc does not know yet as a project.
    Returns what happened, or what would with ``dry_run``."""
    path = database(base)
    if not path.is_file():
        raise T3codeError("t3code has no conversations on this machine (no %s)" % path)
    connection = _connect(path)
    try:
        threads = _threads(connection)
        imported = imported_threads(runs_dir)
        fresh = [thread for thread in threads if thread["threadId"] not in imported]
        result = {"total": len(threads), "skipped": len(threads) - len(fresh),
                  "imported": 0, "runs": [], "projectsAdded": [], "failed": []}
        if dry_run:
            result["wouldImport"] = len(fresh)
            return result
        projects = sorted({thread["projectPath"] for thread in fresh
                           if thread["projectPath"] and os.path.isdir(thread["projectPath"])})
        for project in projects:
            if add_project is not None and add_project(project):
                result["projectsAdded"].append(project)
        for thread in fresh:
            try:
                run_id = write_run(runs_dir, thread, _messages(connection, thread["threadId"]), locate)
            except (OSError, sqlite3.Error) as error:
                result["failed"].append({"threadId": thread["threadId"], "title": thread["title"],
                                         "error": str(error)})
                continue
            result["runs"].append(run_id)
            result["imported"] += 1
        return result
    finally:
        connection.close()
