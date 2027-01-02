"""The signed-in account's Amp threads. The normal list excludes archives."""
import hashlib
import json
import os
import re
import secrets
import subprocess
import tempfile
import threading
import urllib.parse
from datetime import datetime, timezone
from pathlib import Path

import staged_images
from project_setup import canonical_repo

from . import amp_report

TIMEOUT_SECONDS = 15
LIMIT = 100
THREAD_URL = "https://ampcode.com/threads/"
RUNNING = ("working", "merging", "deploying")
NEWS_LENGTH = 200
# Where Amp's cloud sandboxes keep a thread's checkout.
ORB_ROOT = "/home/user/workspace"
_SCOPE_LOCK = threading.Lock()


class Throttled(ValueError):
    """A bounded export hit Amp's rate limit."""


class ThreadsError(Exception):
    """The command did not answer. Its message is safe to show."""


class NotListed(ThreadsError):
    """A complete list did not include this ID. This alone says nothing about access."""


def thread_url(thread):
    return THREAD_URL + urllib.parse.quote(thread, safe="")


def scope_key(config_dir):
    """This computer's own secret for naming an account to a page. It is saved,
    so an open page and its draft outlive a restart of Orc."""
    path = Path(config_dir) / "amp-launches" / ".scope-key"
    # A deep link and the sidebar can both be the first read on this Mac.
    with _SCOPE_LOCK:
        try:
            return path.read_bytes()
        except FileNotFoundError:
            path.parent.mkdir(mode=0o700, exist_ok=True)
        fresh = path.with_name(".scope-key-" + secrets.token_hex(8))
        with open(os.open(fresh, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb") as handle:
            handle.write(secrets.token_bytes(32))
        os.replace(fresh, path)
        return path.read_bytes()


def _place(tree, home):
    """``(place, project)``: where a thread works, as a person would say it,
    and the project that folder belongs to while it is still on this machine. A
    worktree belongs to its main checkout, as an Orc run's does."""
    url = urllib.parse.urlsplit(tree) if isinstance(tree, str) else None
    if url is None or url.scheme != "file" or not url.path:
        return "", ""
    folder = Path(urllib.parse.unquote(url.path))
    if folder.is_relative_to(ORB_ROOT) and not Path(home).is_relative_to("/home/user"):
        return "Amp orb", ""
    return folder.name, str(canonical_repo(folder)) if folder.is_dir() else ""


def _started_at(thread):
    """A thread's ID is a UUIDv7, which opens with the time it was made. Amp
    lists no start time of its own."""
    try:
        made = int(thread.removeprefix("T-").replace("-", "")[:12], 16) / 1000
        return datetime.fromtimestamp(made, timezone.utc).isoformat()
    except (ValueError, OverflowError, OSError):
        return ""


def list_threads(binary, offset=0, *, run=subprocess.run, include_archived=False, strict=False):
    """One page, advancing by Amp's raw count even if rows overlap or are hidden."""
    argv = [binary, "threads", "list", "--json", "--limit", str(LIMIT)]
    if include_archived:
        argv.append("--include-archived")
    if offset:
        argv.extend(["--offset", str(offset)])
    try:
        # A signed-out Amp waits for a browser sign-in, hence no stdin and a timeout.
        done = run(argv, capture_output=True, text=True, timeout=TIMEOUT_SECONDS, stdin=subprocess.DEVNULL)
        if include_archived and done.returncode and re.search(
                r"(unknown|unrecognized|unexpected|invalid).+include-archived", done.stderr or "", re.I):
            raise NotListed("This version of Amp cannot check archives.")
        rows = json.loads(done.stdout) if done.returncode == 0 else None
    except subprocess.TimeoutExpired:
        raise ThreadsError("Amp timed out listing threads. Try again.") from None
    except (OSError, subprocess.SubprocessError):
        raise ThreadsError("Could not reach Amp. Check your connection.") from None
    except (ValueError, RecursionError):
        raise ThreadsError("Amp returned an unreadable thread list. Try again.") from None
    if not isinstance(rows, list):
        raise ThreadsError("Amp did not list your threads. Check your connection. Orc will try again.")
    unique = {}
    for row in rows:
        if not isinstance(row, dict) or not isinstance(row.get("id"), str) or not row["id"].strip():
            if strict:
                raise ThreadsError("Amp returned an unreadable thread list. Try again.")
            continue
        unique.setdefault(row["id"], row)
    if rows and not unique:
        raise ThreadsError("Amp returned an unreadable thread list. Try again.")
    return unique, offset + len(rows) if len(rows) >= LIMIT else None


def running(binary, popen):
    """One snapshot, not a background monitor. `top` starts with an empty
    frame and can include idle executors. Older CLIs may not have it at all."""
    try:
        with popen([binary, "top", "--stream-jsonl"], stdin=subprocess.DEVNULL,
                   stdout=subprocess.PIPE, stderr=subprocess.DEVNULL) as proc:
            timer = threading.Timer(3, proc.kill)
            timer.start()
            try:
                while line := proc.stdout.readline(1024 * 1024):
                    frame = json.loads(line)
                    if not isinstance(frame, dict) or frame.get("reconnecting"):
                        continue
                    rows = frame.get("threads")
                    if isinstance(rows, list) and rows and all(
                            isinstance(row, dict) and isinstance(row.get("id"), str)
                            and isinstance(row.get("working"), bool) for row in rows):
                        return {row["id"] for row in rows if row["working"] and row.get("executorConnected") is not False}
            finally:
                timer.cancel()
                if proc.poll() is None:
                    proc.kill()
    except (OSError, ValueError, subprocess.SubprocessError, RecursionError):
        pass
    return None


def cards(rows, home):
    """Resolve projects only for visible rows, never during a membership check."""
    # Many threads share a folder, and naming its project asks Git.
    places = {tree: _place(tree, home) for tree in {row.get("tree") for row in rows if isinstance(row.get("tree"), str)}}
    threads = []
    for row in rows:
        tree = row.get("tree")
        place, project = places.get(tree, ("", "")) if isinstance(tree, str) else ("", "")
        threads.append({"id": row["id"], "url": thread_url(row["id"]), "title": str(row.get("title") or "Untitled thread"),
                        "place": place, "project": project, "messages": row.get("messageCount"),
                        "startedAt": _started_at(row["id"]), "updatedAt": row.get("updated")})
    return threads


def bounded_command(argv, *, prompt=None, limit=16 * 1024 * 1024):
    """Read an export in memory. Stop a signed-out CLI or an oversized response."""
    with tempfile.TemporaryFile() as errors, subprocess.Popen(
            argv, stdin=subprocess.PIPE if prompt else subprocess.DEVNULL,
            stdout=subprocess.PIPE, stderr=errors) as proc:
        timer = threading.Timer(TIMEOUT_SECONDS, proc.kill)
        timer.start()
        try:
            if prompt:
                with proc.stdin:
                    proc.stdin.write(prompt.encode())
            data = proc.stdout.read(limit + 1)
            if len(data) > limit or proc.wait() != 0:
                errors.seek(0)
                detail = errors.read(4096)
                if re.search(rb"429|rate limit|per hour", detail, re.I):
                    raise Throttled()
                if argv[1:3] == ["threads", "export"] and (proc.returncode == -9 or re.search(
                        rb"offline|network|timed? ?out|failed to fetch|fetch failed|ECONN|ENOTFOUND|EAI_AGAIN", detail, re.I)):
                    raise ConnectionError()
                raise ValueError("Amp command failed")
            return data.decode()
        finally:
            timer.cancel()
            if proc.poll() is None:
                proc.kill()


def _export(binary, thread, command):
    try:
        data = json.loads(command([binary, "threads", "export", thread]))
        if not isinstance(data, dict) or data.get("id") != thread or not isinstance(data.get("messages"), list):
            raise ValueError()
    except (OSError, subprocess.SubprocessError):
        raise ThreadsError("Could not reach Amp. Check your connection.") from None
    except (ValueError, RecursionError):
        raise ThreadsError("Amp could not open this conversation. Check access in Amp.") from None
    return data


_REPLIES = re.compile(r"^<suggested-replies>[ \t]*\r?\n((?:[^\n]*\n){1,5})</suggested-replies>\Z", re.M)


def _blocks(message):
    content = message.get("content")
    return [b for b in content if isinstance(b, dict)] if isinstance(content, list) else []


def _shown(message):
    text = "\n\n".join(b["text"] for b in _blocks(message) if b.get("type") == "text" and isinstance(b.get("text"), str))
    text = amp_report.shown(message["role"], text)
    replies = message["role"] == "assistant" and _REPLIES.search(text)
    if not replies:
        return text, []
    options = [re.sub(r"^\*\*(.+?)\*\*", r"\1", line.strip()) for line in replies[1].splitlines() if line.strip()]
    return text[:replies.start()].rstrip(), options


def _controls(messages):
    """Read only Amp's two presentation tools from the current turn. A tool
    result belongs to the user role but is neither a reply nor a new turn."""
    answered = set()
    status = None
    for message in reversed(messages):
        if not isinstance(message, dict):
            continue
        blocks = _blocks(message)
        if message.get("role") == "user":
            if any(b.get("type") != "tool_result" for b in blocks):
                break
            for block in blocks:
                run = block.get("run")
                if isinstance(run, dict) and run.get("status") in ("running", "pending"):
                    continue
                if isinstance(block.get("toolUseID"), str):
                    answered.add(block["toolUseID"])
        elif message.get("role") == "assistant":
            for block in reversed(blocks):
                args = block.get("input")
                if block.get("type") != "tool_use" or not isinstance(args, dict):
                    continue
                if block.get("name") == "set_thread_status" and status is None:
                    status = args
                if (block.get("name") == "ask_user_choice" and isinstance(block.get("id"), str)
                        and block["id"] not in answered and block.get("complete") is not False):
                    if args.get("secret") or args.get("requiresHuman"):
                        return {"state": "approval"}, None
                    question, options = args.get("question"), args.get("options")
                    if (isinstance(question, str) and question.strip() and isinstance(options, list)
                            and 2 <= len(options) <= 5 and all(isinstance(s, str) and s.strip() for s in options)):
                        return {"state": "waiting", "confirmed": True,
                                "prompt": {"id": block["id"], "question": question, "options": options}}, None
    return None, status or {}


def _line(text):
    """The start of what Amp said, as one plain line for a card or pop-up."""
    text = re.sub(r"```.*?(?:```|\Z)|!\[[^\]\n]*\]\([^)\n]*\)", " ", text, flags=re.S)
    text = re.sub(r"\*\*|`", "", text)
    text = re.sub(r"^[ \t]*(?:#+[ \t]|[-*>][ \t]|:::.*$)", " ", text, flags=re.M)
    text = " ".join(re.sub(r"\[([^\]\n]+)\]\([^)\n]*\)", r"\1", text).split())
    return text if len(text) <= NEWS_LENGTH else text[:NEWS_LENGTH - 1].rstrip() + "…"


def _turn(thread, data):
    """How the thread stands, and how far it had got by then. Amp can ask for
    approval or fail twice in the same words, but never without a new message."""
    turn = sum(isinstance(m, dict) and m.get("role") in ("user", "assistant") for m in data["messages"])
    work = {**_standing(data), "turn": turn}
    if work["state"] in ("replied", "ready") and _remote(data):
        # Bind both the list and chat to the actual answer, including a hidden report.
        answer = [thread, data["meta"]["executorType"], len(data["messages"]), data["messages"][-1]]
        work["finishId"] = hashlib.sha256(json.dumps(answer, sort_keys=True).encode()).hexdigest()
    return work


def _standing(data):
    messages = data["messages"]
    meta = data.get("meta") if isinstance(data.get("meta"), dict) else {}
    agent = meta.get("lastKnownAgentState")
    state = agent.get("state") if isinstance(agent, dict) else None
    last = messages[-1] if messages and isinstance(messages[-1], dict) else {}
    end = last.get("state") if isinstance(last.get("state"), dict) else {}
    if state in ("awaiting-approval", "awaiting_approval"):
        return {"state": "approval"}
    if state == "error" or end.get("type") == "error":
        return {"state": "error"}
    if state in ("stopped", "cancelled") or end.get("type") in ("stopped", "cancelled", "aborted"):
        return {"state": "stopped"}
    choice, tool = _controls(messages)
    if choice:
        return choice
    status = meta.get("statusMessage") if isinstance(meta.get("statusMessage"), dict) else {}
    if str(status.get("updatedAt", "")) < str(meta.get("lastUserMessageAt", "")):
        status = {}
    label = status.get("text") or tool.get("status")
    label = label.strip() if isinstance(label, str) else ""
    waiting = status.get("waitingOnInput", tool.get("waiting_on_input")) is True
    work = amp_report.work(messages)
    if waiting:
        work = {"state": "waiting"}
    if not waiting and (state in ("working", "running", "tool_use", "running_tools", "streaming", "thinking")
                        or not state and work["state"] == "working"):
        phase = re.match(r"(merging|deploying)\b", label, re.I)
        return {"state": phase[1].lower() if phase else "working", "news": _line(label)}
    if work["state"] == "working":
        work = {"state": "idle"}
    text, options = _shown(last) if last.get("role") == "assistant" else ("", [])
    work["news"] = _line(work.get("problem") or text)
    # A finished reply can suggest another task without asking for an answer.
    if work["state"] != "ready" and (waiting or text.endswith("?")):
        work["state"] = "waiting"
    question = label if waiting and not text.endswith("?") and label not in text else ""
    if waiting and work["state"] == "waiting":
        # Status text can change without adding a message. Bind free-form
        # answers to this question, just as choices bind to a tool ID.
        question = question or text.rsplit("\n\n", 1)[-1] or label
        identity = [last.get("messageId") or len(messages), question, options]
        work["confirmed"] = True
        work["prompt"] = {"id": hashlib.sha256(json.dumps(identity).encode()).hexdigest(),
                          "question": question, "options": options}
    elif options:
        work["prompt"] = {"id": str(last.get("messageId") or len(messages)), "question": question, "options": options}
    return work


def _remote(data):
    meta = data.get("meta")
    return (isinstance(meta, dict) and meta.get("executorType") in ("sandbox", "runner")
            and not any(meta.get(key) for key in ("deleted", "archived", "readOnly")))


def summary(work, remote, capable):
    """What the run list and pop-ups say of a thread. Only a confirmed request
    counts as a question, never an inferred one."""
    result = {"state": work["state"], "turn": work["turn"]}
    if work.get("finishId") and capable():
        result["finishId"] = work["finishId"]
    if work.get("news") and not work.get("confirmed"):
        result["news"] = work["news"]
    if report := work.get("report"):
        result["done"] = {"commits": report["commits"], "tests": report["tests"], "checks": len(report["commands"])}
    if work["state"] == "approval":
        result["attention"] = {"id": "approval", "question": "", "canReply": False}
    elif work.get("confirmed"):
        prompt = work["prompt"]
        result["attention"] = {"id": prompt["id"], "question": " ".join(prompt["question"].split())[:240],
                               "canReply": remote and capable()}
    return result


def state(binary, thread, command, capable):
    data = _export(binary, thread, command)
    work = _turn(thread, data)
    detail = summary(work, _remote(data), capable)
    # The sidebar already has this export. Look only at visible assistant
    # replies, newest first, and keep one result without reading any bytes.
    for message in reversed(data["messages"]):
        if not isinstance(message, dict) or message.get("role") != "assistant":
            continue
        if not any(b.get("type") == "image" or
                   (b.get("type") == "text" and isinstance(b.get("text"), str) and "attachments/" in b["text"])
                   for b in _blocks(message)):
            continue
        text, _ = _shown(message)
        cover = result_image(_media(message, text))
        if cover:
            detail["cover"] = cover
            break
    return detail


def result_image(message):
    return next((url for url, kind in message.get("media", {}).items() if kind == "image"), None)


_ATTACHMENT = re.compile(r"https://ampcode\.com/user-content/attachments/[A-Za-z0-9][A-Za-z0-9._-]{0,254}")
_PICTURE = re.compile(r"!\[(?:[^\[\]\\\n]|\\.)*\]\((" + _ATTACHMENT.pattern + r")(?:#[^\s)]*)?\)")


def _media(message, text):
    """Index only visible attachments. A fragment can include the original
    machine's file path. Neither that path nor a URL from a client is a download."""
    images = []
    for block in _blocks(message):
        source = block.get("source")
        if block.get("type") != "image" or not isinstance(source, dict) or source.get("type") != "url":
            continue
        url = source.get("url")
        if isinstance(url, str):
            url = url.partition("#")[0]
            if _ATTACHMENT.fullmatch(url) and staged_images.media_type_for(url) in staged_images.TYPES:
                images.append(url)
    inline = _PICTURE.findall(text) if message["role"] == "assistant" else []
    media = {url: mime.split("/")[0] for url in images + inline if (mime := staged_images.media_type_for(url))}
    if not media:
        return {}
    return {"media": media, "images": images} if images else {"media": media}


def return_status(binary, thread, command, origin):
    """An assistant's PR link is a lookup hint only. Never follow a supplied URL."""
    data = _export(binary, thread, command)
    meta = data.get("meta")
    last = data["messages"][-1] if data["messages"] else None
    number = None
    if origin and isinstance(last, dict) and last.get("role") == "assistant":
        numbers = set(re.findall(re.escape(origin) + r"/pull/([1-9][0-9]{0,9})\b", _shown(last)[0], re.I))
        if len(numbers) == 1:
            number = int(numbers.pop())
    archived = meta.get("archived") if isinstance(meta, dict) else None
    return {"remote": _remote(data), "work": _turn(thread, data), "number": number,
            "archived": archived if isinstance(archived, bool) else None}


def conversation(binary, thread, command, *, history=True):
    """Only top-level text and media, the current question and its choices reach the viewer."""
    data = _export(binary, thread, command)
    messages = []
    # Actions validate the current turn against the full export, but never
    # render the transcript or look up attachments from previous turns.
    for index, message in enumerate(data["messages"] if history else ()):
        if not isinstance(message, dict) or message.get("role") not in ("user", "assistant"):
            continue
        text, _ = _shown(message)
        media = _media(message, text)
        if text or media:
            messages.append({"id": str(message.get("messageId") or index), "role": message["role"], "text": text, **media})
    meta = data.get("meta") or {}
    executor = meta.get("executorType") if isinstance(meta, dict) else None
    work = _turn(thread, data)
    return {"messages": messages, "remote": _remote(data), "orb": executor == "sandbox", "work": work}


def download(binary, url, folder, run):
    """Use the CLI's own login and a private, fixed output path. Only serve
    formats Chat already knows, checked against the bytes Amp returned."""
    kind = staged_images.media_type_for(url)
    target = Path(staged_images.jail(folder)) / ("attachment" + Path(url).suffix)
    try:
        target.parent.mkdir(mode=0o700)
        run([binary, "files", "get", url, "--output", str(target)], check=True,
            timeout=60, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        actual, reason = staged_images.attachable(folder, str(target))
        if reason or actual != kind:
            raise ValueError()
    except (OSError, ValueError, subprocess.SubprocessError):
        raise ThreadsError("Attachment unavailable. Open this thread in Amp.") from None
    return target, kind


def send_remote(binary, thread, text, command):
    # No local execution or implicit new thread. A lost acknowledgement can still mean delivery.
    try:
        result = command([binary, "threads", "continue", thread, "-ox"], prompt=text, limit=4096)
    except (OSError, ValueError, subprocess.SubprocessError):
        return False
    return result.strip() == thread_url(thread)
