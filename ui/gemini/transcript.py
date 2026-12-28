import collections
from datetime import datetime, timezone
import json
import os
import re
from pathlib import Path
import sqlite3
import tempfile
import threading

import headless_session
import headless_transcript
import model_defaults
import model_prices
import sqlite_cache
import swarm_board
import token_usage

# Antigravity's own record of each conversation. It keeps growing while the
# agent works even after the stream-json output Orc reads has gone quiet.
BRAIN = Path.home() / '.gemini' / 'antigravity-cli' / 'brain'
CONVERSATION = re.compile(r'[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}\Z')
EFFORT_SUFFIX = re.compile(r'^(gemini-[a-z0-9._-]+|claude-[a-z0-9._-]+)-(low|medium|high|xhigh|max|ultra)\Z')
ORCHESTRATOR_MODELS = {
    'gemini-pro-orchestrator-neon': ('gemini-4-neon', 'gemini-4-hydrogen'),
    'gemini-pro-orchestrator': ('gemini-4-carbon', 'gemini-4-hydrogen'),
    'gemini-pro-orchestrator-argon': ('gemini-4-argon', 'gemini-4-hydrogen'),
}
_USAGE_FIELDS = (
    'input_tokens',
    'output_tokens',
    'cache_read_tokens',
    'cache_read_input_tokens',
    'cache_creation_input_tokens',
)
SUBAGENT_CONVERSATION = re.compile(r'"conversationId"\s*:\s*"([0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12})"')
SYSTEM_SENDER = re.compile(r'\[Message\][^\n]*?\bsender=([0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12})\b')
TASK_STARTED = re.compile(r'running as a background task with task id: (\S+)')
TASK_ENDED = re.compile(r'Task id "([^"]+)" (?:finished|was canceled) with result')
# Tools that leave the agent waiting on something besides a background task.
WAITING_TOOLS = frozenset({'schedule', 'invoke_subagent', 'manage_subagents', 'send_message', 'swarm_wait'})
ROLE_WORKER_NAME = re.compile(r'^(narrator|monitor)(?:-\d+)?$')
BOARD_MENTION = re.compile(r'(?<![A-Za-z0-9_])@([A-Za-z0-9_-]+)')
WORKFLOW_PHASE = re.compile(r'^- \[phase\]\s+(.+)$')
WORKFLOW_AGENT = re.compile(
    r'^- \[agent:([^\]]+)\]\s+(.+?):\s+(done|failed|error|running|cancelled|interrupted)\s+'
    r'\(([0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12})\)(?::\s*(.*))?$'
)
WORKFLOW_CREATED = re.compile(r'^Created At:\s*(\S+)', re.MULTILINE)
WORKFLOW_COMPLETED = re.compile(r'^Completed At:\s*(\S+)', re.MULTILINE)
WORKFLOW_FAILED = re.compile(r'^Workflow\s+"[^"]*"\s+failed\b', re.MULTILINE)
USER_REQUEST_BLOCK = re.compile(r'<USER_REQUEST>\s*(.*?)\s*</USER_REQUEST>', re.DOTALL)
SETTLED = 'orc_settled'
# The marker run_chat reads as a stopped turn.
INTERRUPTED = '[Request interrupted by user]'
BRIEF_LIMIT = 240
_BRAIN_CACHE_MAX = 64
_BRAIN_CACHE = collections.OrderedDict()
_BRAIN_LOCK = threading.Lock()
_RAW_CACHE_MAX = 64
_BOARD_CACHE_MAX = 64
_ROSTER_CACHE_MAX = 64
_ROSTER_CACHE = collections.OrderedDict()
_ROSTER_LOCK = threading.Lock()
_BRAIN_STEP_CACHE_MAX = 64
_BRAIN_STEP_CACHE = collections.OrderedDict()
_BRAIN_STEP_LOCK = threading.Lock()
_CHILD_STATS_CACHE_MAX = 128
_CHILD_STATS_CACHE = collections.OrderedDict()
_CHILD_STATS_LOCK = threading.Lock()
_SYNC_CACHE_MAX = 64
_SYNC_CACHE = collections.OrderedDict()
_SYNC_LOCK = threading.Lock()
_SYNC_STATE_MAX = 64
_SYNC_STATE = collections.OrderedDict()
_SYNC_STATE_LOCK = threading.Lock()


class _JsonlTailCache:
    """Thread-safe LRU cache that tails append-only JSONL files by byte offset."""

    def __init__(self, max_entries, cache=None, lock=None):
        self._max = max_entries
        self._cache = cache if cache is not None else collections.OrderedDict()
        self._lock = lock if lock is not None else threading.Lock()

    def read(self, path):
        if path is None:
            return []
        key = str(path)
        try:
            st = os.stat(path)
        except OSError:
            with self._lock:
                self._cache.pop(key, None)
            return []
        sig = (st.st_dev, st.st_ino, st.st_mtime_ns, st.st_size)
        with self._lock:
            cached = self._cache.get(key)
            if cached is not None and cached[0] == sig:
                self._cache.move_to_end(key)
                return cached[1]
        base_records = None
        start_offset = 0
        prev_anchors = None
        if cached is not None and len(cached) == 5:
            prev_sig, _, prev_offset, prev_complete, anchors = cached
            if (prev_sig[0], prev_sig[1]) == (st.st_dev, st.st_ino) and st.st_size >= prev_offset:
                base_records = prev_complete
                start_offset = prev_offset
                prev_anchors = anchors
        new_complete = []
        trailing = []
        complete_offset = start_offset
        head_anchor = prev_anchors[0] if prev_anchors is not None else b''
        tail_anchor = prev_anchors[1] if prev_anchors is not None else b''
        try:
            with open(path, 'rb') as handle:
                fst = os.fstat(handle.fileno())
                sig = (fst.st_dev, fst.st_ino, fst.st_mtime_ns, fst.st_size)
                if base_records is not None:
                    same_file = (fst.st_dev, fst.st_ino) == (st.st_dev, st.st_ino) and fst.st_size >= start_offset
                    if same_file and start_offset > 0 and prev_anchors is not None:
                        head_len = min(start_offset, 64)
                        handle.seek(0)
                        if handle.read(head_len) != prev_anchors[0]:
                            same_file = False
                        else:
                            tail_start = max(0, start_offset - 64)
                            handle.seek(tail_start)
                            if handle.read(start_offset - tail_start) != prev_anchors[1]:
                                same_file = False
                    if not same_file:
                        base_records = None
                        start_offset = 0
                        complete_offset = 0
                        head_anchor = b''
                        tail_anchor = b''
                if start_offset:
                    handle.seek(start_offset)
                else:
                    handle.seek(0)
                while True:
                    raw_line = handle.readline()
                    if not raw_line:
                        break
                    terminated = raw_line.endswith(b'\n')
                    if terminated:
                        complete_offset = handle.tell()
                    line = raw_line.decode('utf-8', errors='replace').strip()
                    if not line:
                        continue
                    try:
                        record = json.loads(line)
                    except ValueError:
                        continue
                    if isinstance(record, dict):
                        if terminated:
                            new_complete.append(record)
                        else:
                            trailing.append(record)
                if complete_offset > 0 and (base_records is None or complete_offset != start_offset):
                    head_len = min(complete_offset, 64)
                    handle.seek(0)
                    head_anchor = handle.read(head_len)
                    tail_start = max(0, complete_offset - 64)
                    handle.seek(tail_start)
                    tail_anchor = handle.read(complete_offset - tail_start)
        except OSError:
            return []
        if base_records is None:
            complete_records = new_complete
        elif new_complete:
            complete_records = base_records + new_complete
        else:
            complete_records = base_records
        records = complete_records + trailing if trailing else complete_records
        with self._lock:
            self._cache[key] = (sig, records, complete_offset, complete_records, (head_anchor, tail_anchor))
            self._cache.move_to_end(key)
            while len(self._cache) > self._max:
                self._cache.popitem(last=False)
        return records


_BRAIN_TAILER = _JsonlTailCache(_BRAIN_CACHE_MAX, cache=_BRAIN_CACHE, lock=_BRAIN_LOCK)
_RAW_TAILER = _JsonlTailCache(_RAW_CACHE_MAX)
_BOARD_TAILER = _JsonlTailCache(_BOARD_CACHE_MAX)


_CHILDREN_DB = sqlite_cache.ReadCache()


def split_model(raw):
    """Split a model id like ``gemini-4-neon-high`` into ``(model, effort)``."""
    if not isinstance(raw, str) or not raw.strip():
        return None, None
    slug = raw.strip()
    match = EFFORT_SUFFIX.fullmatch(slug)
    if match:
        return match.group(1), match.group(2)
    return slug, None


def orchestrator_model(wrapper, phase='planner'):
    """The real underlying model an Orchestrator wrapper bills a phase under."""
    pair = ORCHESTRATOR_MODELS.get(wrapper)
    if pair is None:
        return None
    return pair[1] if phase == 'executor' else pair[0]


def _usage_counts(usage):
    if not isinstance(usage, dict):
        return None
    counts = {}
    has_positive = False
    for key in _USAGE_FIELDS:
        value = usage.get(key)
        if isinstance(value, (int, float)) and not isinstance(value, bool) and value >= 0:
            ival = int(value)
            counts[key] = ival
            if ival > 0:
                has_positive = True
    return counts if has_positive else None


def _brain_step_map(conversation_id):
    path = brain_log(conversation_id)
    records = _read_brain_records(path)
    if not records:
        return {}
    key = str(path)
    with _BRAIN_STEP_LOCK:
        cached = _BRAIN_STEP_CACHE.get(key)
        if cached is not None and cached[0] is records:
            _BRAIN_STEP_CACHE.move_to_end(key)
            return cached[2]
    start = 0
    steps = {}
    last_model = None
    if cached is not None:
        prev_records, prev_last_model, prev_steps = cached
        prev_len = len(prev_records)
        if (prev_len > 0 and len(records) >= prev_len
                and records[0] is prev_records[0] and records[prev_len - 1] is prev_records[-1]):
            start = prev_len
            last_model = prev_last_model
            steps = dict(prev_steps)
    for record in records[start:]:
        rtype = record.get('type')
        if rtype not in ('PLANNER_RESPONSE', 'CHECKPOINT'):
            continue
        parsed_model, _ = split_model(record.get('model'))
        if parsed_model:
            last_model = parsed_model
        step_idx = record.get('step_index')
        if isinstance(step_idx, int):
            steps[step_idx] = {
                'model': parsed_model or last_model,
                'usage': _usage_counts(record),
                'at': _iso_stamp(record.get('created_at')),
            }
    with _BRAIN_STEP_LOCK:
        _BRAIN_STEP_CACHE[key] = (records, last_model, steps)
        _BRAIN_STEP_CACHE.move_to_end(key)
        while len(_BRAIN_STEP_CACHE) > _BRAIN_STEP_CACHE_MAX:
            _BRAIN_STEP_CACHE.popitem(last=False)
    return steps


def _resolve_step_model(step_index, init_model, phase, brain_steps):
    if step_index is not None:
        brain_model = (brain_steps.get(step_index) or {}).get('model')
        if brain_model:
            return brain_model
    orch = orchestrator_model(init_model, phase)
    if orch:
        return orch
    if isinstance(init_model, str) and init_model and init_model != 'default':
        return split_model(init_model)[0]
    return None


def _size(text):
    return len(text.encode('utf-8', 'replace')) if isinstance(text, str) else None


def _brief(text):
    if not isinstance(text, str):
        return None
    cleaned = ' '.join(text.split())
    return cleaned[:BRIEF_LIMIT] if cleaned else None


def _iso_stamp(value):
    if not isinstance(value, str) or not value.strip():
        return None
    text = value.strip()
    try:
        parsed = datetime.fromisoformat(text.replace('Z', '+00:00'))
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc).isoformat().replace('+00:00', 'Z')


def _epoch(value):
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        parsed = datetime.fromisoformat(value.strip().replace('Z', '+00:00'))
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.timestamp()


def raw_transcript(run_dir, final=False, strict=False):
    return headless_transcript.sync(run_dir, 'gemini-raw', final=final, strict=strict)


def _object(value):
    return value if isinstance(value, dict) else {}


def empty_reply_permission_error(result):
    result = _object(result)
    response = result.get('response')
    denied = result.get('denied_actions')
    if result.get('status') != 'SUCCESS' or not isinstance(denied, list) or not denied:
        return None
    if isinstance(response, str) and response.strip():
        return None
    actions = ', '.join(dict.fromkeys(str(_object(item).get('action') or 'unknown tool') for item in denied))
    return 'Headless permission denied for %s. Gemini ended without a reply.' % actions


def _message(kind, uid, stamp, blocks, **extra):
    return dict(type=kind, uuid=uid, timestamp=stamp, message={'content': blocks}, **extra)


def _prompt_stamp(run_dir, turn, stamp):
    """When the turn started. Every event Orc reads in one pass carries that
    read's time, so a short turn's prompt would otherwise share its last
    step's time and the turn read as taking no time at all. Once the prompt
    file is pruned, ``stamp`` is the start the transcript already kept."""
    try:
        started = os.stat(headless_session._path(run_dir, headless_session._turn_name(turn, 'prompt'))).st_mtime
    except OSError:
        return stamp
    started = datetime.fromtimestamp(started, timezone.utc).isoformat().replace('+00:00', 'Z')
    return started if started < stamp else stamp


def _seconds(stamp):
    try:
        return datetime.strptime(stamp, '%Y-%m-%dT%H:%M:%SZ').replace(tzinfo=timezone.utc).timestamp()
    except (TypeError, ValueError):
        return None


def _turn_conversation(log):
    try:
        with open(log) as handle:
            event = json.loads(handle.readline())
    except (OSError, ValueError):
        return None
    conversation = _object(event).get('conversation_id')
    return conversation if isinstance(conversation, str) and CONVERSATION.fullmatch(conversation) else None


def _turn_pending_work(turn, allow_send_message=False):
    waiting = WAITING_TOOLS - {'send_message'} if allow_send_message else WAITING_TOOLS
    tasks = set()
    pending_calls = []
    pending_workflows = 0
    for record in turn:
        rtype = record.get('type')
        content = record.get('content') if isinstance(record.get('content'), str) else ''
        tasks.update(TASK_STARTED.findall(content))
        if rtype == 'SYSTEM_MESSAGE':
            tasks.difference_update(TASK_ENDED.findall(content))
        if rtype == 'PLANNER_RESPONSE':
            calls = record.get('tool_calls') or []
            if not isinstance(calls, list) or any(
                    not isinstance(call, dict) or call.get('name') in waiting for call in calls):
                return True
            for call in calls:
                cname = call.get('name')
                pending_calls.append(cname)
                if cname == 'run_workflow':
                    pending_workflows += 1
        elif rtype == 'GENERIC' and pending_calls:
            cname = pending_calls.pop(0)
            if cname == 'run_workflow' and (record.get('status') in ('DONE', 'ERROR') or TASK_STARTED.search(content)):
                pending_workflows = max(0, pending_workflows - 1)
    return bool(tasks) or pending_workflows > 0


def _brain_turn_open(records, allow_send_message=False):
    if not records:
        return True
    start = max((index for index, record in enumerate(records)
                 if record.get('type') == 'USER_INPUT'), default=-1)
    turn = records[start + 1:]
    reply = turn[-1] if turn else {}
    text = reply.get('content')
    if (reply.get('type') != 'PLANNER_RESPONSE' or reply.get('status') != 'DONE'
            or reply.get('tool_calls') or not isinstance(text, str) or not text.strip()):
        return True
    return _turn_pending_work(turn, allow_send_message=allow_send_message)


def brain_log(conversation_id):
    if not isinstance(conversation_id, str) or not CONVERSATION.fullmatch(conversation_id):
        return None
    try:
        root = BRAIN.resolve()
        logs = (BRAIN / conversation_id / '.system_generated' / 'logs').resolve()
    except OSError:
        return None
    if not logs.is_relative_to(root):
        return None
    for name in ('transcript_full.jsonl', 'transcript.jsonl'):
        path = logs / name
        if path.is_file():
            return path
    return None


def _brain_swarm_dir(conversation_id):
    if not isinstance(conversation_id, str) or not CONVERSATION.fullmatch(conversation_id):
        return None
    try:
        root = BRAIN.resolve()
        path = (BRAIN / conversation_id / '.system_generated' / 'swarm').resolve()
    except OSError:
        return None
    return path if path.is_relative_to(root) and path.is_dir() else None


def _board_time_iso(value):
    if not isinstance(value, str) or not value.strip():
        return None
    text = value.strip()
    try:
        parsed = datetime.fromisoformat(text.replace('Z', '+00:00'))
    except ValueError:
        return None
    parsed = parsed.astimezone(timezone.utc)
    return parsed.isoformat().replace('+00:00', 'Z')


def _read_swarm_roster(swarm_dir):
    if swarm_dir is None:
        return None
    path = swarm_dir / 'members.json'
    key = str(path)
    try:
        st = os.stat(path)
    except OSError:
        with _ROSTER_LOCK:
            _ROSTER_CACHE.pop(key, None)
        return None
    sig = (st.st_dev, st.st_ino, st.st_mtime_ns, st.st_size)
    with _ROSTER_LOCK:
        cached = _ROSTER_CACHE.get(key)
        if cached is not None and cached[0] == sig:
            _ROSTER_CACHE.move_to_end(key)
            return cached[1]
    try:
        data = json.loads(path.read_text(encoding='utf-8', errors='replace'))
    except (OSError, ValueError):
        return None
    if not isinstance(data, dict):
        return None
    members = _object(data.get('members'))
    result = {'title': data.get('title') if isinstance(data.get('title'), str) else '', 'members': members}
    with _ROSTER_LOCK:
        _ROSTER_CACHE[key] = (sig, result)
        _ROSTER_CACHE.move_to_end(key)
        while len(_ROSTER_CACHE) > _ROSTER_CACHE_MAX:
            _ROSTER_CACHE.popitem(last=False)
    return result


def _read_swarm_board(swarm_dir):
    if swarm_dir is None:
        return []
    return _BOARD_TAILER.read(swarm_dir / 'board.jsonl')


def _read_swarm_plan(swarm_dir):
    if swarm_dir is None:
        return None
    path = swarm_dir / 'plan.json'
    try:
        data = json.loads(path.read_text(encoding='utf-8', errors='replace'))
    except (OSError, ValueError):
        return None
    return data if isinstance(data, dict) else None


def _read_narrator_view(members):
    if not isinstance(members, dict):
        return None
    for name, member in members.items():
        if not isinstance(member, dict):
            continue
        if _swarm_role(name, member) != 'narrator' and not str(name).startswith('narrator'):
            continue
        cid = member.get('conversation_id')
        if not (isinstance(cid, str) and CONVERSATION.fullmatch(cid)):
            continue
        try:
            root = BRAIN.resolve()
            path = (BRAIN / cid / 'swarm_view' / 'view.json').resolve()
            if not path.is_relative_to(root) or not path.is_file():
                continue
            data = json.loads(path.read_text(encoding='utf-8', errors='replace'))
            if isinstance(data, dict):
                return data
        except (OSError, ValueError):
            continue
    return None


def _run_conversation_id(run_dir):
    path = raw_transcript(run_dir)
    try:
        records = [json.loads(line) for line in Path(path).read_text(encoding='utf-8', errors='replace').splitlines() if line.strip()]
    except (OSError, ValueError):
        records = []
    cid = _conversation_id(records)
    if cid:
        return cid
    headless_dir = Path(run_dir) / '.headless'
    if headless_dir.is_dir():
        for turn_log in sorted(headless_dir.glob('turn-*.jsonl'), reverse=True):
            cid = _turn_conversation(str(turn_log))
            if cid:
                return cid
    return None


def native_swarm_media_roots(run_dir):
    """Allowed brain roots for flagged screenshots from a native Gemini swarm."""
    cid = _run_conversation_id(run_dir)
    if not cid:
        return []
    roots = []
    try:
        brain_root = BRAIN.resolve()
    except OSError:
        return []
    parent_dir = (BRAIN / cid).resolve()
    if parent_dir.is_relative_to(brain_root) and parent_dir.is_dir():
        roots.append(parent_dir)
    roster = _read_swarm_roster(_brain_swarm_dir(cid))
    for member in (roster or {}).get('members', {}).values():
        if not isinstance(member, dict):
            continue
        mcid = member.get('conversation_id')
        if isinstance(mcid, str) and CONVERSATION.fullmatch(mcid):
            mdir = (BRAIN / mcid).resolve()
            if mdir.is_relative_to(brain_root) and mdir.is_dir() and mdir not in roots:
                roots.append(mdir)
    return roots


def native_swarm_snapshot(run_dir, coordinator_meta=None, *, now=None):
    """Build an Orc Swarm board + Overview snapshot from Antigravity's native swarm files."""
    cid = _run_conversation_id(run_dir)
    if not cid:
        return None
    swarm_dir = _brain_swarm_dir(cid)
    roster = _read_swarm_roster(swarm_dir)
    if not roster or not roster.get('members'):
        return None

    meta = coordinator_meta if isinstance(coordinator_meta, dict) else {}
    board_raw = _read_swarm_board(swarm_dir)
    raw_members = roster['members']
    db_rows = {row['id']: row for row in conversation_children(cid)}

    coord_state = 'working' if meta.get('status') == 'running' else (
        'done' if meta.get('status') in ('complete', 'settled', 'merged') else 'waiting'
    )
    members = [{
        'id': 'coordinator',
        'handle': 'coordinator',
        'name': 'Coordinator',
        'role': 'coordinator',
        'isCoordinator': True,
        'agent': 'gemini',
        'model': model_defaults.recorded(meta),
        'effort': meta.get('launchEffort'),
        'state': coord_state,
        'runId': meta.get('runId'),
        'task': roster.get('title') or meta.get('title') or '',
        'files': [],
    }]
    counts = {'working': 0, 'waiting': 0, 'done': 0, 'failed': 0}

    for name, m in raw_members.items():
        if not isinstance(m, dict) or name == 'coordinator' or _swarm_role(name, m) == 'coordinator' or m.get('conversation_id') == cid:
            continue
        mcid = m.get('conversation_id')
        mcid = mcid if isinstance(mcid, str) and CONVERSATION.fullmatch(mcid) else None
        db_row = db_rows.get(mcid) if mcid else None
        records = _read_brain_records(brain_log(mcid)) if mcid else []
        is_killed = bool(m.get('killed') or (db_row and db_row.get('killed')))
        turn_state = _swarm_turn_ended(records) if records else None
        if is_killed:
            bucket, raw_state = 'failed', 'interrupted'
        elif turn_state == 'error':
            bucket, raw_state = 'failed', 'error'
        elif turn_state == 'idle':
            bucket, raw_state = 'done', 'completed'
        elif not records and (m.get('wake_mode') in ('mentions', 'anything') or (db_row and db_row.get('status') == 'CASCADE_RUN_STATUS_IDLE' and not db_row.get('notFullyIdle'))):
            bucket, raw_state = 'waiting', 'waiting'
        else:
            bucket, raw_state = 'working', 'running'
        counts[bucket] += 1
        model_id, effort = split_model(m.get('model'))
        handle = swarm_board.normalize_handle(name) or name
        members.append({
            'id': mcid or ('swarm:' + handle),
            'handle': handle,
            'name': '@' + handle,
            'role': _swarm_role(name, m),
            'isCoordinator': False,
            'agent': 'gemini',
            'model': model_id or '',
            'effort': effort,
            'state': bucket,
            'rawState': raw_state,
            'title': '',
            'task': '',
            'files': [],
            **({'conversationId': mcid} if mcid else {}),
            **({'updatedAt': db_row.get('updatedAt')} if db_row and db_row.get('updatedAt') else {}),
        })

    member_by_handle = {m['handle']: m for m in members if not m['isCoordinator']}
    posts = []
    for idx, msg in enumerate(board_raw, 1):
        if not isinstance(msg, dict) or msg.get('control'):
            continue
        text = msg.get('text')
        if not isinstance(text, str) or not text.strip():
            continue
        author = swarm_board.normalize_handle(str(msg.get('agent') or '')) or 'coordinator'
        seq = msg.get('seq') if type(msg.get('seq')) is int else idx
        created_at = _board_time_iso(msg.get('time'))
        mentions = swarm_board.extract_mentions(text)
        kind = 'blocker' if '[stall]' in text.lower() or '[blocked]' in text.lower() else (
            'handoff' if '[done]' in text.lower() else 'message'
        )
        post = {
            'id': f'native-{seq}',
            'seq': seq,
            'author': author,
            'kind': kind,
            'text': text.strip(),
            'mentions': mentions,
            **({'createdAt': created_at} if created_at else {}),
        }
        posts.append(post)
        for target in mentions:
            if target in member_by_handle and not member_by_handle[target]['task'] and author == 'coordinator':
                member_by_handle[target]['task'] = swarm_board.fit_text(_strip_mention_prefix(text), 240)

    plan_raw = _read_swarm_plan(swarm_dir)
    view_raw = _read_narrator_view(raw_members)
    plan_for_overview = None
    native_attention = None
    if view_raw or plan_raw:
        src = view_raw or plan_raw
        goal = src.get('goal') if isinstance(src.get('goal'), dict) else None
        if not goal and isinstance((view_raw or {}).get('headline'), str):
            goal = {'title': roster.get('title') or meta.get('title') or 'Swarm', 'line': view_raw['headline']}
        if not goal and roster.get('title'):
            goal = {'title': roster['title'], 'line': ''}
        phase_obj = (view_raw or {}).get('phase')
        phase_label = phase_obj.get('label') if isinstance(phase_obj, dict) else (phase_obj if isinstance(phase_obj, str) else None)
        threads_in = (view_raw or {}).get('threads') or (plan_raw or {}).get('threads') or ()
        workstreams = {w.get('id'): w for w in ((view_raw or {}).get('workstreams') or ()) if isinstance(w, dict) and w.get('id')}
        mapped_threads = []
        for t in threads_in:
            if not isinstance(t, dict) or not t.get('title'):
                continue
            owners = []
            steps_done = 0
            steps_total = 0
            for ws_id in t.get('workstreams') or ():
                ws = workstreams.get(ws_id) or {}
                for o in ws.get('owners') or ():
                    h = swarm_board.normalize_handle(str(o))
                    if h and h not in owners:
                        owners.append(h)
                prog = ws.get('progress')
                if isinstance(prog, dict) and type(prog.get('total')) is int and prog['total'] > 0:
                    steps_done += int(prog.get('done') or 0)
                    steps_total += int(prog['total'])
            for o in t.get('tasks') or t.get('owners') or ():
                h = swarm_board.normalize_handle(str(o))
                if h and h not in owners:
                    owners.append(h)
            mapped_threads.append({
                'id': t.get('id') or t['title'],
                'title': t['title'],
                'goal': t.get('goal') or '',
                'now': t.get('now') or '',
                'owners': owners,
                **({'stepsDone': steps_done, 'stepsTotal': steps_total} if steps_total > 0 else {}),
            })
        plan_for_overview = {
            'goal': goal,
            'phase': phase_label,
            'threads': mapped_threads,
            **({'reel': view_raw['reel']} if isinstance((view_raw or {}).get('reel'), dict) else {}),
        }
        if isinstance((view_raw or {}).get('attention'), list):
            native_attention = view_raw['attention']

    overview = swarm_board.build_overview(
        run_dir,
        members,
        posts,
        [],
        coordinator_meta=meta,
        plan=plan_for_overview,
        now=now,
        native_attention=native_attention,
    )
    latest = ''
    if posts:
        last = posts[-1]
        prefix = 'Coordinator' if last['author'] == 'coordinator' else '@' + last['author']
        latest = swarm_board.fit_text(f"{prefix}: {last['text']}", 160)
    return {
        'profile': 'Antigravity Swarm',
        'nativeSwarm': True,
        'title': roster.get('title') or meta.get('title') or '',
        'progress': counts,
        'members': members,
        'posts': posts,
        'blockers': [],
        'handoffs': [],
        'latest': latest,
        'overview': overview,
    }


def _swarm_role(name, member):
    raw = _object(member).get('role')
    if isinstance(raw, str) and raw.strip() and raw.strip() != 'worker':
        return raw.strip()
    match = ROLE_WORKER_NAME.fullmatch(str(name or ''))
    if match:
        return match.group(1)
    return raw.strip() if isinstance(raw, str) and raw.strip() else 'worker'


def _swarm_turn_ended(records):
    """Mirror swarm_board's turnEnded(): 'idle', 'error', or 'working'."""
    results = []
    saw_last = False
    for record in reversed(records):
        if not isinstance(record, dict):
            continue
        rtype = record.get('type')
        if not saw_last:
            saw_last = True
            if rtype == 'ERROR_MESSAGE':
                return 'error'
        if rtype == 'GENERIC':
            results.insert(0, record)
            continue
        if rtype != 'PLANNER_RESPONSE':
            return 'working'
        calls = record.get('tool_calls') or []
        if not calls:
            return 'idle' if not results and record.get('status') == 'DONE' else 'working'
        wait_idx = next((idx for idx, call in enumerate(calls)
                         if isinstance(call, dict) and call.get('name') == 'swarm_wait'), -1)
        if wait_idx >= 0 and len(results) >= len(calls) and results[wait_idx].get('status') == 'DONE':
            return 'idle'
        return 'working'
    return 'working'


def _has_active_swarm(conversation_id):
    roster = _read_swarm_roster(_brain_swarm_dir(conversation_id))
    if not roster:
        return False
    for name, member in roster['members'].items():
        if not isinstance(member, dict):
            continue
        if name == 'coordinator' or _swarm_role(name, member) == 'coordinator':
            continue
        cid = member.get('conversation_id')
        if cid == conversation_id or member.get('killed'):
            continue
        records = _read_brain_records(brain_log(cid)) if isinstance(cid, str) else []
        if records:
            if _swarm_turn_ended(records) == 'working':
                return True
        elif member.get('wake_mode') not in ('mentions', 'anything'):
            return True
    return False


def _has_active_children(conversation_id):
    for row in conversation_children(conversation_id):
        if row.get('killed'):
            continue
        if row.get('notFullyIdle') or row.get('status') not in ('', 'CASCADE_RUN_STATUS_IDLE'):
            return True
    return False


def _read_brain_records(path):
    return _BRAIN_TAILER.read(path)


def conversation_children(parent_id):
    if not isinstance(parent_id, str) or not CONVERSATION.fullmatch(parent_id):
        return []
    db = BRAIN.parent / 'conversation_summaries.db'
    try:
        rows = _CHILDREN_DB.read(db, parent_id, lambda conn: _read_children(conn, parent_id))
        return [dict(row) for row in rows]
    except (OSError, sqlite3.Error):
        return []


def _read_children(conn, parent_id):
    tables = {row[0] for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    if 'conversation_summaries' not in tables:
        return []
    # Older databases record a single parent in the summary itself.
    other_parents = 'conversation_parents' in tables
    direct = 'UNION SELECT conversation_id FROM conversation_parents WHERE parent_id = :parent' if other_parents else ''
    nested = ('UNION SELECT p.conversation_id FROM conversation_parents p JOIN children c ON p.parent_id = c.id'
              if other_parents else '')
    rows = conn.execute(f"""
        WITH RECURSIVE children(id) AS (
            SELECT conversation_id FROM conversation_summaries WHERE parent_conversation_id = :parent
            {direct}
            UNION
            SELECT s.conversation_id FROM conversation_summaries s JOIN children c ON s.parent_conversation_id = c.id
            {nested}
            LIMIT 128
        )
        SELECT s.conversation_id, s.agent_name, s.title, s.status, s.not_fully_idle, s.killed, s.last_modified_time
        FROM conversation_summaries s JOIN children c ON s.conversation_id = c.id
        WHERE s.conversation_id != :parent
    """, {"parent": parent_id})
    return [{
        'id': row[0],
        'agentName': row[1] or '',
        'title': row[2] or '',
        'status': row[3] or '',
        'notFullyIdle': bool(row[4]),
        'killed': bool(row[5]),
        'updatedAt': _iso_stamp(row[6]),
    } for row in rows if isinstance(row[0], str) and CONVERSATION.fullmatch(row[0])]


def _planner_tokens(record):
    total = 0
    found = False
    for key in ('input_tokens', 'cache_read_tokens', 'output_tokens'):
        value = record.get(key)
        if isinstance(value, (int, float)) and not isinstance(value, bool) and value >= 0:
            total += int(value)
            found = True
    return total if found else None


def _extract_user_prompt(content):
    if not isinstance(content, str) or not content.strip():
        return None
    match = USER_REQUEST_BLOCK.search(content)
    text = match.group(1) if match else content
    suffix = '\n\nWhen you are done, call the finish tool with your result.'
    if text.endswith(suffix):
        text = text[:-len(suffix)]
    return text.strip() or None


def _child_brain_summary(conversation_id, records):
    if not records:
        return (None, None, None, None, None, None, None, None, (), True)
    with _CHILD_STATS_LOCK:
        cached = _CHILD_STATS_CACHE.get(conversation_id)
        if cached is not None and cached[0] is records:
            _CHILD_STATS_CACHE.move_to_end(conversation_id)
            return cached[1]
    model = None
    effort = None
    started = None
    updated = None
    tokens = None
    last_text = None
    finish_text = None
    first_prompt = None
    calls = []
    last_raw_model = None
    for idx, record in enumerate(records):
        at = _iso_stamp(record.get('created_at'))
        if at:
            started = started or at
            updated = at
        if first_prompt is None and record.get('type') in ('USER_INPUT', 'SYSTEM_MESSAGE'):
            first_prompt = _extract_user_prompt(record.get('content'))
        rtype = record.get('type')
        if rtype not in ('PLANNER_RESPONSE', 'CHECKPOINT'):
            continue
        raw_model = record.get('model') or last_raw_model
        if record.get('model'):
            last_raw_model = record.get('model')
        parsed_model, parsed_effort = split_model(raw_model)
        model = parsed_model or model
        effort = parsed_effort or effort
        step_tokens = _planner_tokens(record)
        if step_tokens is not None:
            tokens = (tokens or 0) + step_tokens
            if raw_model:
                usage = {
                    'input_tokens': record.get('input_tokens') or 0,
                    'cache_read_tokens': record.get('cache_read_tokens') or 0,
                    'output_tokens': record.get('output_tokens') or 0,
                }
                clean_model = parsed_model or raw_model
                calls.append(('gemini:%s:%s' % (conversation_id, record.get('step_index', idx)),
                              {'at': at, 'model': clean_model, 'tokens': model_prices.claude_tokens(clean_model, usage)}))
        content = record.get('content')
        if isinstance(content, str) and content.strip():
            last_text = content
        for call in (record.get('tool_calls') or ()):
            if isinstance(call, dict) and call.get('name') == 'finish':
                res = _object(call.get('args') or call.get('arguments')).get('result')
                if isinstance(res, str) and res.strip():
                    finish_text = res
                elif res is not None:
                    finish_text = json.dumps(res)
    turn_open = _brain_turn_open(records, allow_send_message=True)
    summary = (model, effort, started, updated, tokens, last_text, finish_text, first_prompt, tuple(calls), turn_open)
    with _CHILD_STATS_LOCK:
        _CHILD_STATS_CACHE[conversation_id] = (records, summary)
        _CHILD_STATS_CACHE.move_to_end(conversation_id)
        while len(_CHILD_STATS_CACHE) > _CHILD_STATS_CACHE_MAX:
            _CHILD_STATS_CACHE.popitem(last=False)
    return summary


def _child_brain_stats(conversation_id, active, db_row=None, billed=None):
    records = _read_brain_records(brain_log(conversation_id))
    model, effort, started, updated, tokens, last_text, finish_text, first_prompt, calls, turn_open = \
        _child_brain_summary(conversation_id, records)
    if billed is not None and calls:
        billed[conversation_id] = list(calls)
    updated = updated or (db_row or {}).get('updatedAt')
    if db_row and db_row.get('killed'):
        status, ended = 'interrupted', updated
    elif db_row and db_row.get('status') == 'CASCADE_RUN_STATUS_IDLE' and not db_row.get('notFullyIdle'):
        status, ended = 'done', updated
    elif records and not turn_open and not (db_row and db_row.get('notFullyIdle')):
        status, ended = 'done', updated
    else:
        status, ended = ('running' if active else 'unknown'), None
    result_text = last_text or finish_text
    return {
        'model': model,
        'effort': effort,
        'startedAt': started,
        'updatedAt': updated,
        'endedAt': ended,
        'status': status,
        'tokens': tokens,
        'brief': _brief(first_prompt),
        'briefBytes': _size(first_prompt),
        'resultBytes': _size(result_text) if status in ('done', 'interrupted') and result_text else None,
    }


def _apply_plan_handoff(planner, executor, kind, text, at):
    if kind == 'exit_plan_mode':
        planner['endedAt'] = at
        if text:
            planner['resultBytes'] = _size(text)
        executor['seen'] = True
        executor['startedAt'] = executor.get('startedAt') or at
        executor['updatedAt'] = at
        executor['endedAt'] = None
        if executor.get('briefBytes') is None:
            if text:
                executor['brief'] = _brief(text)
                executor['briefBytes'] = _size(text)
        else:
            executor['messages'] = executor.get('messages', 0) + 1
            executor['messageBytes'] = executor.get('messageBytes', 0) + (_size(text) or 0)
            executor['messagedAt'] = at
            if text:
                executor['brief'] = _brief(text)
        return 'executor'
    if kind == 'enter_plan_mode':
        executor['endedAt'] = at
        if text:
            executor['resultBytes'] = _size(text)
        planner['seen'] = True
        planner['messages'] = planner.get('messages', 0) + 1
        if text:
            planner['messageBytes'] = planner.get('messageBytes', 0) + _size(text)
        planner['messagedAt'] = at
        planner['endedAt'] = None
        planner['updatedAt'] = at
        return 'planner'
    return None


def _orchestrator_rows(summary, parent_records, active):
    orchestrator_model = isinstance(summary.model, str) and summary.model.startswith('gemini-pro-orchestrator')
    has_brain_handoff = any(
        isinstance(call, dict) and call.get('name') in ('exit_plan_mode', 'enter_plan_mode')
        for record in parent_records
        if record.get('type') == 'PLANNER_RESPONSE'
        for call in (record.get('tool_calls') or ())
    )
    if not orchestrator_model and not summary.plan_handoffs and not has_brain_handoff:
        return []
    planner = {'id': 'orchestrator:planner', 'kind': 'orchestrator', 'name': 'Planner', 'role': 'Orchestrator',
               'status': 'unknown', 'seen': False}
    executor = {'id': 'orchestrator:executor', 'kind': 'orchestrator', 'name': 'Executor', 'role': 'Orchestrator',
                'status': 'unknown', 'seen': False}
    if parent_records:
        phase = 'planner'
        saw_user = False
        latest_brain_epoch = None
        last_raw_model = None
        model_tokens = {'planner': {}, 'executor': {}}
        for record in parent_records:
            rtype = record.get('type')
            at = _iso_stamp(record.get('created_at'))
            at_epoch = _epoch(at)
            if at_epoch is not None:
                latest_brain_epoch = max(latest_brain_epoch or at_epoch, at_epoch)
            if rtype == 'USER_INPUT':
                phase = 'planner'
                if executor['seen'] and executor.get('endedAt') is None:
                    executor['endedAt'] = executor.get('updatedAt') or at
                prompt = record.get('content')
                if isinstance(prompt, str):
                    if not saw_user:
                        planner['startedAt'] = planner.get('startedAt') or at
                        planner['updatedAt'] = at
                        if prompt.strip():
                            planner['brief'] = _brief(prompt)
                            planner['briefBytes'] = _size(prompt)
                    else:
                        planner['messages'] = planner.get('messages', 0) + 1
                        planner['messageBytes'] = planner.get('messageBytes', 0) + (_size(prompt) or 0)
                        planner['messagedAt'] = at
                        planner['endedAt'] = None
                        planner['updatedAt'] = at
                saw_user = True
            elif rtype in ('PLANNER_RESPONSE', 'CHECKPOINT'):
                target = planner if phase == 'planner' else executor
                target['seen'] = True
                raw_model = record.get('model') or last_raw_model
                if record.get('model'):
                    last_raw_model = record.get('model')
                model, effort = split_model(raw_model)
                target['model'] = model or target.get('model')
                target['effort'] = effort or target.get('effort')
                target['startedAt'] = target.get('startedAt') or at
                target['updatedAt'] = at
                step_tokens = _planner_tokens(record)
                if step_tokens is not None:
                    target['tokens'] = (target.get('tokens') or 0) + step_tokens
                    bill_model = model or target.get('model')
                    if bill_model:
                        usage = {
                            'input_tokens': record.get('input_tokens') or 0,
                            'cache_read_tokens': record.get('cache_read_tokens') or 0,
                            'output_tokens': record.get('output_tokens') or 0,
                        }
                        bucket = model_tokens[phase].setdefault(bill_model, token_usage.blank())
                        token_usage.add(bucket, model_prices.claude_tokens(bill_model, usage))
                for call in (record.get('tool_calls') or ()):
                    if not isinstance(call, dict):
                        continue
                    cname = call.get('name')
                    args = _object(call.get('args') or call.get('arguments') or call.get('parameters'))
                    text = args.get('plan') if cname == 'exit_plan_mode' else args.get('reason')
                    next_phase = _apply_plan_handoff(
                        planner, executor, cname, text if isinstance(text, str) else '', at)
                    if next_phase:
                        phase = next_phase
        turn_open = _brain_turn_open(parent_records)
        result_epoch = _epoch(summary.last_result_at)
        newer_after_result = (latest_brain_epoch is not None and result_epoch is not None
                              and latest_brain_epoch > result_epoch)
        turn_in_progress = turn_open and (summary.turn_active is not False or newer_after_result)
        live_turn = active and turn_in_progress
        if not turn_open:
            last_rec = parent_records[-1]
            final_text = last_rec.get('content')
            if isinstance(final_text, str) and final_text.strip():
                active_row = planner if phase == 'planner' else executor
                active_row['resultBytes'] = _size(final_text)
        out = []
        for role_name, row in (('planner', planner), ('executor', executor)):
            if not row.pop('seen', False):
                continue
            cost, priced = 0.0, False
            for m, toks in model_tokens[role_name].items():
                amount = model_prices.model_cost(m, toks)
                if amount is not None:
                    priced = True
                    cost += amount
            if priced:
                row['cost'] = cost
            if live_turn and phase == role_name:
                row['status'] = 'running'
                row['endedAt'] = None
            elif not active and turn_in_progress and phase == role_name:
                row['status'] = 'unknown'
                row['endedAt'] = None
            else:
                row['status'] = 'done'
                row['endedAt'] = row.get('endedAt') or row.get('updatedAt')
            out.append(row)
        return out
    # Fallback when no Antigravity brain log exists on disk: reconstruct from stream-json handoffs.
    phase = 'planner'
    planner['seen'] = True
    planner['startedAt'] = summary.started
    planner['updatedAt'] = summary.updated
    for handoff in summary.plan_handoffs.values():
        next_phase = _apply_plan_handoff(
            planner, executor, handoff.get('kind'), handoff.get('text') or '', handoff.get('at'))
        if next_phase:
            phase = next_phase
    live_turn = active and summary.turn_active is True
    out = []
    for role_name, row in (('planner', planner), ('executor', executor)):
        if not row.pop('seen', False):
            continue
        if live_turn and phase == role_name:
            row['status'] = 'running'
            row['endedAt'] = None
        elif not active and summary.turn_active is True and phase == role_name:
            row['status'] = 'unknown'
            row['endedAt'] = None
        else:
            row['status'] = 'done'
            row['endedAt'] = row.get('endedAt') or row.get('updatedAt') or summary.updated
        out.append(row)
    return out


def _apply_brain_subagent_history(rows, parent_records):
    by_id = {row['id']: row for row in rows.values() if isinstance(row.get('id'), str)}
    pending_invokes = []
    sends_by_id = {}
    kills_by_id = {}
    results_by_id = {}
    for record in parent_records:
        rtype = record.get('type')
        at = _iso_stamp(record.get('created_at'))
        if rtype == 'PLANNER_RESPONSE':
            for call in (record.get('tool_calls') or ()):
                if not isinstance(call, dict):
                    continue
                cname = call.get('name')
                args = _object(call.get('args') or call.get('arguments') or call.get('parameters'))
                if cname == 'invoke_subagent':
                    pending_invokes.append((at, args))
                elif cname == 'send_message':
                    recipient = args.get('Recipient') or args.get('recipient')
                    msg = args.get('Message') or args.get('message')
                    if isinstance(recipient, str) and CONVERSATION.fullmatch(recipient) and isinstance(msg, str):
                        entry = sends_by_id.setdefault(recipient, {'messages': 0, 'messageBytes': 0, 'messagedAt': None})
                        entry['messages'] += 1
                        entry['messageBytes'] += _size(msg) or 0
                        entry['messagedAt'] = at
                elif cname == 'manage_subagents':
                    action = args.get('Action')
                    if action == 'kill':
                        for cid in (args.get('ConversationIds') or ()):
                            if isinstance(cid, str) and CONVERSATION.fullmatch(cid):
                                kills_by_id[cid] = at
                    elif action == 'kill_all':
                        for cid in list(by_id):
                            kills_by_id.setdefault(cid, at)
        elif rtype == 'GENERIC':
            content = record.get('content')
            if isinstance(content, str) and 'Created the following subagent' in content:
                match = SUBAGENT_CONVERSATION.search(content)
                if match:
                    cid = match.group(1)
                    started_at, args = pending_invokes.pop(0) if pending_invokes else (at, {})
                    row = by_id.get(cid)
                    if row is None:
                        row = {'id': cid, 'kind': 'subagent', 'status': 'running'}
                        rows[cid] = row
                        by_id[cid] = row
                    row['name'] = row.get('name') or args.get('Role') or args.get('TypeName') or ('Subagent ' + cid[:8])
                    row['role'] = row.get('role') or args.get('TypeName')
                    model_arg = args.get('Model')
                    if isinstance(model_arg, str) and model_arg and model_arg != 'inherit' and not row.get('model'):
                        row['model'] = model_arg
                    row['startedAt'] = row.get('startedAt') or started_at or at
                    prompt = args.get('Prompt')
                    if isinstance(prompt, str) and prompt.strip() and not row.get('briefBytes'):
                        row['brief'] = _brief(prompt)
                        row['briefBytes'] = _size(prompt)
        elif rtype == 'SYSTEM_MESSAGE':
            content = record.get('content')
            if isinstance(content, str):
                match = SYSTEM_SENDER.search(content)
                if match:
                    cid = match.group(1)
                    body = content.split('content=', 1)[1] if 'content=' in content else content
                    results_by_id[cid] = _size(body)
    for cid, send in sends_by_id.items():
        row = by_id.get(cid)
        if row is not None:
            row.update(send)
    for cid, killed_at in kills_by_id.items():
        row = by_id.get(cid)
        if row is not None:
            row['status'] = 'interrupted'
            row['endedAt'] = killed_at
    for cid, rbytes in results_by_id.items():
        row = by_id.get(cid)
        if row is not None and rbytes:
            row['resultBytes'] = rbytes


def _max_iso(*stamps):
    valid = [( _epoch(s), s ) for s in stamps if isinstance(s, str) and _epoch(s) is not None]
    return max(valid, key=lambda pair: pair[0])[1] if valid else None


def _board_targets(text, names):
    if not isinstance(text, str) or not names:
        return []
    name_set = set(names)
    targets = []
    seen = set()
    for token in BOARD_MENTION.findall(text):
        if token == 'all':
            matched = names
        elif token in name_set:
            matched = (token,)
        else:
            prefix = token + '-'
            matched = [n for n in names if n.startswith(prefix) and n[len(prefix):].isdigit()]
        for n in matched:
            if n not in seen:
                seen.add(n)
                targets.append(n)
    return targets


def _strip_mention_prefix(text):
    return re.sub(r'^@[A-Za-z0-9_-]+\s*', '', text.lstrip(), count=1)


def _swarm_tool_history(summary, parent_records):
    calls = []
    if parent_records:
        for record in parent_records:
            if record.get('type') != 'PLANNER_RESPONSE':
                continue
            at = _iso_stamp(record.get('created_at'))
            for call in (record.get('tool_calls') or ()):
                if not isinstance(call, dict):
                    continue
                cname = call.get('name')
                if cname in ('swarm', 'post_message'):
                    args = _object(call.get('args') or call.get('arguments') or call.get('parameters'))
                    calls.append((at, {'_tool': cname, **args}, at))
    else:
        calls = list(getattr(summary, 'swarm_calls', ()) or ())

    added = {}
    killed = {}
    models = {}
    posts = []
    for call_at, args, done_at in calls:
        tool = args.get('_tool')
        if tool == 'swarm':
            action = args.get('action')
            raw_name = args.get('name')
            if action == 'add' and isinstance(raw_name, str) and raw_name.strip():
                base = raw_name.strip()
                tasks = args.get('tasks')
                count = args.get('n')
                shared_brief = args.get('brief') if isinstance(args.get('brief'), str) else ''
                model_arg = args.get('model') if isinstance(args.get('model'), str) and args.get('model').strip() else None
                if isinstance(tasks, list) and tasks:
                    names = [('%s-%d' % (base, i + 1), '%s\n%s' % (shared_brief, t) if shared_brief else str(t))
                             for i, t in enumerate(tasks)]
                elif isinstance(count, int) and not isinstance(count, bool) and count > 1:
                    names = [('%s-%d' % (base, i + 1), shared_brief) for i in range(count)]
                else:
                    names = [(base, shared_brief)]
                for mname, mbrief in names:
                    added.setdefault(mname, {
                        'name': mname,
                        'startedAt': call_at or done_at,
                        'brief': _brief(mbrief),
                        'briefBytes': _size(mbrief) if mbrief.strip() else None,
                        'model': model_arg,
                    })
            elif action == 'kill' and isinstance(raw_name, str) and raw_name.strip():
                target = raw_name.strip()
                killed[target] = done_at or call_at
                for known in list(added):
                    if known.startswith(target + '-') and known[len(target) + 1:].isdigit():
                        killed[known] = done_at or call_at
            elif action == 'model' and isinstance(raw_name, str) and raw_name.strip():
                model_arg = args.get('model')
                if isinstance(model_arg, str) and model_arg.strip():
                    models[raw_name.strip()] = model_arg.strip()
        elif tool == 'post_message':
            text = args.get('text')
            if isinstance(text, str) and text.strip():
                posts.append((done_at or call_at, text))
    return added, killed, models, posts


def _swarm_rows(summary, parent_records, db_rows, claimed_ids, active, billed, billed_seen):
    added, killed_at, model_overrides, fallback_posts = _swarm_tool_history(summary, parent_records)
    swarm_dir = _brain_swarm_dir(summary.id)
    roster = _read_swarm_roster(swarm_dir)
    if roster and roster['members']:
        board = _read_swarm_board(swarm_dir)
        members = roster['members']
        member_names = [
            n for n, m in members.items()
            if isinstance(m, dict) and n != 'coordinator'
            and _swarm_role(n, m) != 'coordinator'
            and m.get('conversation_id') != summary.id
        ]
        inbound_by = {n: {'brief': None, 'briefBytes': None, 'startedAt': None,
                          'messages': 0, 'messageBytes': 0, 'messagedAt': None} for n in member_names}
        posts_by = {n: {'bytes': 0, 'at': None} for n in member_names}
        for msg in board:
            if msg.get('control'):
                continue
            sender = str(msg.get('agent') or '')
            text = msg.get('text')
            if not isinstance(text, str):
                continue
            at = _board_time_iso(msg.get('time'))
            bsize = _size(text) or 0
            if sender in posts_by:
                posts_by[sender]['bytes'] += bsize
                if at:
                    posts_by[sender]['at'] = _max_iso(posts_by[sender]['at'], at)
            for target in _board_targets(text, member_names):
                if target == sender:
                    continue
                entry = inbound_by[target]
                if entry['brief'] is None:
                    stripped = _strip_mention_prefix(text)
                    entry['brief'] = _brief(stripped) or _brief(text)
                    entry['briefBytes'] = bsize
                    entry['startedAt'] = entry['startedAt'] or at
                else:
                    entry['messages'] += 1
                    entry['messageBytes'] += bsize
                    if at:
                        entry['messagedAt'] = _max_iso(entry['messagedAt'], at)

        out = []
        for name in member_names:
            m = members[name]
            cid = m.get('conversation_id')
            cid = cid if isinstance(cid, str) and CONVERSATION.fullmatch(cid) else None
            db_row = db_rows.get(cid) if cid else None
            if cid:
                claimed_ids.add(cid)
            records = _read_brain_records(brain_log(cid)) if cid else []
            bill_target = billed if (billed is not None and cid and cid not in billed_seen) else None
            stats = _child_brain_stats(cid, active=active, db_row=db_row, billed=bill_target) if cid else {}
            if cid and billed is not None:
                billed_seen.add(cid)

            inbound = inbound_by[name]
            outbound = posts_by[name]
            add_info = added.get(name, {})
            raw_model = model_overrides.get(name) or m.get('model')
            fallback_model, fallback_effort = split_model(raw_model)
            model = stats.get('model') or fallback_model
            effort = stats.get('effort') or fallback_effort
            started_at = stats.get('startedAt') or inbound['startedAt'] or add_info.get('startedAt')
            updated_at = _max_iso(stats.get('updatedAt'), outbound['at'], inbound['messagedAt'],
                                  inbound['startedAt'], (db_row or {}).get('updatedAt'), started_at)
            is_killed = bool(m.get('killed') or (db_row and db_row.get('killed')) or name in killed_at)
            turn_state = _swarm_turn_ended(records) if records else None
            if is_killed:
                status = 'interrupted'
                ended_at = killed_at.get(name) or updated_at
            elif turn_state == 'error':
                status = 'error'
                ended_at = updated_at
            elif turn_state == 'idle':
                status = 'done'
                ended_at = updated_at
            elif not records:
                if db_row and db_row.get('status') == 'CASCADE_RUN_STATUS_IDLE' and not db_row.get('notFullyIdle'):
                    status, ended_at = 'done', updated_at
                elif m.get('wake_mode') in ('mentions', 'anything'):
                    status, ended_at = 'done', updated_at
                else:
                    status, ended_at = ('running' if active else 'unknown'), None
            else:
                status, ended_at = ('running' if active else 'unknown'), None

            brief = inbound['brief'] or add_info.get('brief') or stats.get('brief')
            brief_bytes = inbound['briefBytes'] if inbound['briefBytes'] is not None else (
                add_info.get('briefBytes') if add_info.get('briefBytes') is not None else stats.get('briefBytes'))
            result_bytes = outbound['bytes'] if outbound['bytes'] > 0 else stats.get('resultBytes')
            row = {
                'id': cid or ('swarm:' + name),
                'kind': 'swarm',
                'name': name,
                'role': _swarm_role(name, m),
                'status': status,
            }
            if model:
                row['model'] = model
            if effort:
                row['effort'] = effort
            if started_at:
                row['startedAt'] = started_at
            if updated_at:
                row['updatedAt'] = updated_at
            if ended_at:
                row['endedAt'] = ended_at
            if stats.get('tokens') is not None:
                row['tokens'] = stats['tokens']
            if brief:
                row['brief'] = brief
            if brief_bytes is not None:
                row['briefBytes'] = brief_bytes
            if inbound['messages']:
                row['messages'] = inbound['messages']
                row['messageBytes'] = inbound['messageBytes']
                if inbound['messagedAt']:
                    row['messagedAt'] = inbound['messagedAt']
            if result_bytes:
                row['resultBytes'] = result_bytes
            out.append(row)
        return out

    if not added:
        return []
    member_names = list(added)
    inbound_by = {n: {'messages': 0, 'messageBytes': 0, 'messagedAt': None} for n in member_names}
    for at, text in fallback_posts:
        bsize = _size(text) or 0
        for target in _board_targets(text, member_names):
            entry = inbound_by[target]
            entry['messages'] += 1
            entry['messageBytes'] += bsize
            if at:
                entry['messagedAt'] = _max_iso(entry['messagedAt'], at)
    out = []
    for name, info in added.items():
        raw_model = model_overrides.get(name) or info.get('model')
        model, effort = split_model(raw_model)
        is_killed = name in killed_at
        status = 'interrupted' if is_killed else ('running' if active else 'unknown')
        row = {
            'id': 'swarm:' + name,
            'kind': 'swarm',
            'name': name,
            'role': _swarm_role(name, {}),
            'status': status,
            'startedAt': info.get('startedAt'),
            'updatedAt': _max_iso(info.get('startedAt'), inbound_by[name]['messagedAt'], killed_at.get(name)),
        }
        if is_killed and killed_at.get(name):
            row['endedAt'] = killed_at[name]
        if model:
            row['model'] = model
        if effort:
            row['effort'] = effort
        if info.get('brief'):
            row['brief'] = info['brief']
        if info.get('briefBytes') is not None:
            row['briefBytes'] = info['briefBytes']
        if inbound_by[name]['messages']:
            row['messages'] = inbound_by[name]['messages']
            row['messageBytes'] = inbound_by[name]['messageBytes']
            if inbound_by[name]['messagedAt']:
                row['messagedAt'] = inbound_by[name]['messagedAt']
        out.append(row)
    return out


def _parse_workflow_output(output):
    if not isinstance(output, str) or not output.strip():
        return None, None, None, []
    created = WORKFLOW_CREATED.search(output)
    completed = WORKFLOW_COMPLETED.search(output)
    created_iso = _iso_stamp(created.group(1)) if created else None
    completed_iso = _iso_stamp(completed.group(1)) if completed else None
    current_phase = None
    agents = []
    for line in output.splitlines():
        stripped = line.strip()
        pm = WORKFLOW_PHASE.match(stripped)
        if pm:
            current_phase = pm.group(1).strip()
            continue
        am = WORKFLOW_AGENT.match(stripped)
        if am:
            agents.append((current_phase, am.group(1).strip(), am.group(2).strip(),
                           am.group(3).strip(), am.group(4), am.group(5) or ''))
    return created_iso, completed_iso, current_phase, agents


def _workflow_rows(summary, parent_records, db_rows, claimed_ids, active, billed, billed_seen):
    workflows = []
    if parent_records:
        pending_calls = []
        by_task = {}
        for idx, record in enumerate(parent_records):
            rtype = record.get('type')
            at = _iso_stamp(record.get('created_at'))
            if rtype == 'PLANNER_RESPONSE':
                for cidx, call in enumerate(record.get('tool_calls') or ()):
                    if not isinstance(call, dict):
                        continue
                    cname = call.get('name')
                    wf = None
                    if cname == 'run_workflow':
                        args = _object(call.get('args') or call.get('arguments') or call.get('parameters'))
                        desc = args.get('Description')
                        script = args.get('Script') or args.get('ScriptPath')
                        desc_clean = _brief(desc) if isinstance(desc, str) else None
                        brief = _brief(script) if isinstance(script, str) and script.strip() else desc_clean
                        brief_bytes = _size(script) if isinstance(script, str) and script.strip() else (
                            _size(desc) if isinstance(desc, str) and desc.strip() else None)
                        wf = {
                            'id': 'wf-%s-%s' % (record.get('step_index', idx), cidx),
                            'description': desc_clean,
                            'brief': brief,
                            'briefBytes': brief_bytes,
                            'startedAt': at,
                            'updatedAt': at,
                            'endedAt': None,
                            'status': 'running',
                            'output': None,
                        }
                        workflows.append(wf)
                    pending_calls.append(wf)
            elif rtype == 'GENERIC' and pending_calls:
                wf = pending_calls.pop(0)
                if wf is not None:
                    content = record.get('content') if isinstance(record.get('content'), str) else ''
                    wf['updatedAt'] = at or wf.get('updatedAt')
                    task_match = TASK_STARTED.search(content)
                    if task_match:
                        by_task[task_match.group(1)] = wf
                    elif record.get('status') == 'ERROR':
                        wf['output'] = content
                        wf['endedAt'] = at
                        wf['status'] = 'error'
                    elif record.get('status') == 'DONE':
                        wf['output'] = content
                        wf['endedAt'] = at
                        wf['status'] = 'error' if WORKFLOW_FAILED.search(content) else 'done'
            elif rtype == 'SYSTEM_MESSAGE':
                content = record.get('content') if isinstance(record.get('content'), str) else ''
                for tid in TASK_ENDED.findall(content):
                    wf = by_task.pop(tid, None)
                    if wf is not None:
                        wf['output'] = content
                        wf['updatedAt'] = at or wf.get('updatedAt')
                        wf['endedAt'] = at
                        wf['status'] = 'error' if ('was canceled' in content or WORKFLOW_FAILED.search(content)) else 'done'
    else:
        for wf in getattr(summary, 'workflows', {}).values():
            copy = dict(wf)
            copy.setdefault('status', 'running')
            workflows.append(copy)

    out = []
    for wf in workflows:
        created_iso, completed_iso, last_phase, agents = _parse_workflow_output(wf.get('output'))
        if agents:
            for phase, type_name, agent_role, agent_status, cid, snippet in agents:
                claimed_ids.add(cid)
                db_row = db_rows.get(cid)
                bill_target = billed if (billed is not None and cid not in billed_seen) else None
                stats = _child_brain_stats(cid, active=active, db_row=db_row, billed=bill_target)
                if billed is not None:
                    billed_seen.add(cid)
                if agent_status in ('failed', 'error'):
                    status = 'error'
                elif agent_status in ('cancelled', 'interrupted'):
                    status = 'interrupted'
                elif agent_status == 'done' and stats['status'] in ('running', 'unknown'):
                    status = 'done'
                else:
                    status = stats['status']
                role_label = phase or (type_name if type_name and type_name != 'self' else 'Workflow')
                name = agent_role or (db_row or {}).get('title') or stats.get('brief') or 'Workflow agent'
                ended_at = stats.get('endedAt') or completed_iso or wf.get('endedAt') if status in ('done', 'error', 'interrupted') else None
                result_bytes = stats.get('resultBytes')
                if not result_bytes and snippet.strip():
                    raw_snip = snippet.strip()
                    if raw_snip.startswith('"') and raw_snip.endswith('"'):
                        try:
                            raw_snip = str(json.loads(raw_snip))
                        except ValueError:
                            pass
                    result_bytes = _size(raw_snip)
                row = {
                    'id': cid,
                    'kind': 'workflow',
                    'name': name,
                    'role': role_label,
                    'status': status,
                    'startedAt': stats.get('startedAt') or created_iso or wf.get('startedAt'),
                    'updatedAt': stats.get('updatedAt') or completed_iso or wf.get('updatedAt'),
                }
                if phase:
                    row['phase'] = phase
                if ended_at:
                    row['endedAt'] = ended_at
                if stats.get('model'):
                    row['model'] = stats['model']
                if stats.get('effort'):
                    row['effort'] = stats['effort']
                if stats.get('tokens') is not None:
                    row['tokens'] = stats['tokens']
                brief = stats.get('brief') or wf.get('brief')
                brief_bytes = stats.get('briefBytes') if stats.get('briefBytes') is not None else wf.get('briefBytes')
                if brief:
                    row['brief'] = brief
                if brief_bytes is not None:
                    row['briefBytes'] = brief_bytes
                if result_bytes:
                    row['resultBytes'] = result_bytes
                out.append(row)
        else:
            status = wf.get('status') or 'running'
            if status == 'running' and not active:
                status = 'unknown'
            elif status == 'done' and WORKFLOW_FAILED.search(wf.get('output') or ''):
                status = 'error'
            started_at = created_iso or wf.get('startedAt')
            updated_at = completed_iso or wf.get('updatedAt') or started_at
            ended_at = (completed_iso or wf.get('endedAt') or updated_at) if status in ('done', 'error', 'interrupted') else None
            row = {
                'id': 'workflow:' + str(wf['id']),
                'kind': 'workflow',
                'name': wf.get('description') or 'Workflow',
                'role': last_phase or 'Workflow',
                'status': status,
            }
            if last_phase:
                row['phase'] = last_phase
            if started_at:
                row['startedAt'] = started_at
            if updated_at:
                row['updatedAt'] = updated_at
            if ended_at:
                row['endedAt'] = ended_at
            brief = wf.get('brief') or wf.get('description')
            if brief:
                row['brief'] = brief
            if wf.get('briefBytes') is not None:
                row['briefBytes'] = wf['briefBytes']
            if status in ('done', 'error', 'interrupted') and wf.get('output'):
                row['resultBytes'] = _size(wf['output'])
            elif wf.get('resultBytes'):
                row['resultBytes'] = wf['resultBytes']
            out.append(row)
    return out


def subagents_snapshot(summary, active=True, billed=None):
    """Orchestrator roles, swarm workers, workflows and native Gemini subagents for ``summary``."""
    parent_records = _read_brain_records(brain_log(summary.id))
    db_rows = {row['id']: row for row in conversation_children(summary.id)}
    claimed_ids = set()
    billed_seen = set()
    out = _orchestrator_rows(summary, parent_records, active)
    out.extend(_swarm_rows(summary, parent_records, db_rows, claimed_ids, active, billed, billed_seen))
    out.extend(_workflow_rows(summary, parent_records, db_rows, claimed_ids, active, billed, billed_seen))
    rows = {}
    for call in summary.calls.values():
        copy = dict(call)
        copy.setdefault('kind', 'subagent')
        if copy.get('id') not in claimed_ids:
            rows[copy['id']] = copy
    if parent_records:
        _apply_brain_subagent_history(rows, parent_records)
    for cid in list(rows):
        if cid in claimed_ids:
            rows.pop(cid, None)
    for cid, db_row in db_rows.items():
        if cid not in rows and cid not in claimed_ids:
            rows[cid] = {
                'id': cid,
                'kind': 'subagent',
                'name': db_row.get('title') or db_row.get('agentName') or ('Subagent ' + cid[:8]),
                'role': db_row.get('agentName') or None,
                'status': 'running',
            }
    for row in list(rows.values()):
        cid = row.get('id')
        if not (isinstance(cid, str) and CONVERSATION.fullmatch(cid)):
            continue
        bill_target = billed if (billed is not None and cid not in billed_seen) else None
        stats = _child_brain_stats(cid, active=active, db_row=db_rows.get(cid), billed=bill_target)
        if billed is not None:
            billed_seen.add(cid)
        row['model'] = stats['model'] or row.get('model')
        row['effort'] = stats['effort'] or row.get('effort')
        row['startedAt'] = stats['startedAt'] or row.get('startedAt')
        row['updatedAt'] = stats['updatedAt'] or row.get('updatedAt')
        if stats['tokens'] is not None:
            row['tokens'] = stats['tokens']
        if row.get('status') != 'interrupted':
            row['status'] = stats['status']
            row['endedAt'] = stats['endedAt']
        else:
            row['endedAt'] = row.get('endedAt') or row.get('updatedAt')
        if stats['resultBytes'] and not row.get('resultBytes'):
            row['resultBytes'] = stats['resultBytes']
        out.append(row)
    for row in rows.values():
        if row not in out:
            out.append(row)
    return out


def finished_turn(run_dir, state, quiet_since):
    """The final reply of the running turn when Antigravity's own record says
    the agent finished it and nothing has been written since ``quiet_since``,
    else None. Anything unexpected reads as still working.

    agy can stop writing its stream-json output partway through a turn and
    then never send the result that ends the process, though the agent keeps
    working to the end. Returns {'at': epoch, 'response': text}."""
    log = headless_session._path(run_dir, headless_session._turn_name(state['turn'], 'jsonl'))
    conversation = _turn_conversation(log)
    if conversation is None:
        return None
    path = BRAIN / conversation / '.system_generated' / 'logs' / 'transcript_full.jsonl'
    try:
        written = max(os.stat(path).st_mtime, os.stat(log).st_mtime)
        if written > quiet_since:
            return None
        records = [json.loads(line) for line in path.read_text().splitlines()]
    except (OSError, ValueError):
        return None
    if not records or not all(isinstance(record, dict) for record in records):
        return None
    start = max((index for index, record in enumerate(records)
                 if record.get('type') == 'USER_INPUT'), default=None)
    asked = None if start is None else _seconds(records[start].get('created_at'))
    # The prompt agy recorded must be this turn's, not one a resumed turn's
    # process has yet to record.
    if asked is None or asked < state['spawnedAt'] - headless_session.START_SLACK_SECONDS:
        return None
    turn = records[start + 1:]
    reply = turn[-1] if turn else {}
    text = reply.get('content')
    if (reply.get('type') != 'PLANNER_RESPONSE' or reply.get('status') != 'DONE'
            or reply.get('tool_calls') or not isinstance(text, str) or not text.strip()):
        return None
    if _turn_pending_work(turn) or _has_active_swarm(conversation) or _has_active_children(conversation):
        return None
    at = _seconds(reply.get('created_at'))
    return None if at is None else {'at': max(at, written), 'response': text}


def _conversation_id(records):
    for event in records:
        cid = event.get('conversation_id') or _object(event.get('result')).get('conversation_id')
        if isinstance(cid, str) and CONVERSATION.fullmatch(cid):
            return cid
    return None


def _emit_step_usage(out, uuid, stamp, msg_id, model, usage):
    rec = _message('assistant', uuid, stamp, [])
    rec['message']['usage'] = usage
    rec['message']['id'] = msg_id
    if model:
        rec['message']['model'] = model
    out.append(rec)


def _normalise(records, run_dir, previous):
    settled, ended = {}, set()
    for event in records:
        identity = re.fullmatch(r'gemini-raw-(\d+)-(\d+)', str(event.get('uuid')))
        if identity and event.get('event') == SETTLED:
            settled[int(identity[1])] = event
        elif identity and event.get('event') == 'result':
            ended.add(int(identity[1]))
    conv_id = _conversation_id(records)
    brain_steps = _brain_step_map(conv_id)
    brain_has_usage = any(info.get('usage') for info in brain_steps.values())
    out = []
    steps = {}
    current_turn = None
    responded = False
    finished_response = False
    error_slot = None
    init_model = None
    phase = 'planner'
    seen_handoff_steps = set()
    seen_usage_steps = set()
    billed_totals = {}
    turn_had_step_usage = False
    last_stamp = None
    for event in records:
        uid = event['uuid']
        identity = re.fullmatch(r'gemini-raw-(\d+)-(\d+)', str(uid))
        if not identity:
            continue
        turn = int(identity[1])
        stamp = event['timestamp']
        last_stamp = stamp
        if turn != current_turn:
            current_turn, responded, finished_response, steps, error_slot = turn, False, False, {}, None
            last_reply = None
            phase = 'planner'
            turn_had_step_usage = False
            earlier = previous.get('gemini-user-%d' % turn) or {}
            prompt = headless_session.turn_prompt(run_dir, turn) or earlier.get('text')
            if prompt:
                out.append(_message('user', 'gemini-user-%d' % turn,
                                    _prompt_stamp(run_dir, turn, earlier.get('timestamp') or stamp),
                                    [{'type': 'text', 'text': prompt}]))
        if event.get('event') == 'init':
            init = _object(event.get('init'))
            model = init.get('model')
            if isinstance(model, str) and model.strip():
                init_model = model.strip()
            out.append(dict(type='system', subtype='init', uuid=uid, timestamp=stamp,
                            session_id=event.get('conversation_id'), cwd=init.get('cwd'),
                            **({'model': model.strip()} if isinstance(model, str) and model.strip() else {})))
        elif event.get('event') == 'step_update':
            step = _object(event.get('step_update'))
            key = step.get('step_index')
            if not isinstance(key, int):
                continue
            finished_response = False
            identity = 'gemini-%d-step-%d' % (turn, key)
            if step.get('step_type') == 'agent_response':
                text = step.get('text_delta')
                if isinstance(text, str):
                    steps[key] = steps.get(key, '') + text
                if step.get('state') == 'DONE' and steps.get(key):
                    last_reply = steps.pop(key)
                    out.append(_message('assistant', identity, stamp, [{'type': 'text', 'text': last_reply}]))
                    responded = True
                    finished_response = True
            elif step.get('step_type') == 'tool':
                info = _object(step.get('tool_info'))
                name = info.get('name') or step.get('tool_name') or 'tool'
                if name in ('exit_plan_mode', 'enter_plan_mode') and key not in seen_handoff_steps:
                    seen_handoff_steps.add(key)
                    phase = 'executor' if name == 'exit_plan_mode' else 'planner'
                out.append(_message('assistant', uid + '-call', stamp,
                                    [{'type': 'tool_use', 'id': identity, 'name': name, 'input': _object(info.get('parameters'))}]))
                if step.get('state') == 'DONE':
                    error = info.get('error')
                    output = info.get('output', '')
                    out.append(_message('user', uid + '-result', stamp,
                                        [{'type': 'tool_result', 'tool_use_id': identity,
                                          'content': json.dumps(error) if error else str(output), 'is_error': bool(error)}]))
            elif step.get('step_type') == 'subagent':
                info = _object(step.get('subagent_info'))
                entries = [entry for entry in (info.get('subagents') or []) if isinstance(entry, dict)]
                if not entries:
                    entries = [{}]
                name = step.get('tool_name') or 'invoke_subagent'
                for index, entry in enumerate(entries):
                    suffix = '' if index == 0 else '-%d' % index
                    call_id = identity + suffix
                    cid = entry.get('conversation_id')
                    params = {}
                    for source, dest in (('type_name', 'TypeName'), ('role', 'Role'),
                                         ('initial_prompt', 'Prompt'), ('conversation_id', 'conversationId')):
                        if isinstance(entry.get(source), str) and entry[source]:
                            params[dest] = entry[source]
                    out.append(_message('assistant', uid + '-call' + suffix, stamp,
                                        [{'type': 'tool_use', 'id': call_id, 'name': name, 'input': params}]))
                    if step.get('state') == 'DONE':
                        has_cid = isinstance(cid, str) and bool(cid)
                        extra = {'toolUseResult': {'agentId': cid, 'isAsync': True, 'status': 'async_launched'}} if has_cid else {}
                        out.append(_message('user', uid + '-result' + suffix, stamp,
                                            [{'type': 'tool_result', 'tool_use_id': call_id,
                                              'content': json.dumps({'conversationId': cid}) if has_cid else '',
                                              'is_error': False}], **extra))
            elif step.get('step_type') == 'error_message' and step.get('state') == 'DONE':
                # Antigravity emits error text only on the turn's result event;
                # reserve the step's slot so in-turn recovery stays ordered.
                error_slot = (len(out), stamp)
                out.append(None)
            if step.get('state') == 'DONE' and key not in seen_usage_steps:
                step_usage = _usage_counts(step.get('usage')) or (brain_steps.get(key) or {}).get('usage')
                if step_usage:
                    step_model = _resolve_step_model(key, init_model, phase, brain_steps)
                    msg_id = 'gemini:%s:%d' % (conv_id, key) if conv_id else identity
                    _emit_step_usage(out, identity + '-usage', stamp, msg_id, step_model, step_usage)
                    seen_usage_steps.add(key)
                    turn_had_step_usage = True
                    for field, value in step_usage.items():
                        billed_totals[field] = billed_totals.get(field, 0) + value
        elif event.get('event') == 'result' or (event.get('event') == SETTLED and turn not in ended):
            # A settled turn whose process was killed before agy wrote its
            # result ends at Orc's own record instead.
            result = _object(event.get('result'))
            response = result.get('response')
            show = not responded
            if turn in settled:
                # Orc ended a turn agy had stopped reporting on, so agy's own
                # error here only says the turn was stopped. The final reply
                # shows unless the stream already ended on it, and a reply the
                # stream cut off is dropped.
                response, error_slot, steps = settled[turn].get('response'), None, {}
                show = not (finished_response and isinstance(response, str)
                            and isinstance(last_reply, str) and response.strip() == last_reply.strip())
                if show:
                    out.append(dict(type='system', subtype='informational', level='warning',
                                    uuid=uid + '-settled', timestamp=stamp,
                                    content='Antigravity stopped reporting this turn partway through, so some '
                                            'of its steps are missing here. Orc ended the turn after the agent '
                                            'finished.'))
            if show and isinstance(response, str) and response:
                out.append(_message('assistant', uid + '-response', stamp,
                                    [{'type': 'text', 'text': response}]))
            status = result.get('status')
            # Antigravity repeats any earlier conversation ERROR_MESSAGE on
            # later turns' result events even when the new turn finished cleanly.
            settled_cleanly = turn in settled or (finished_response and result.get('error') != 'interrupted')
            # agy's "interrupted" is Orc or the person stopping the turn, not
            # a failure: it reads as a stop, as Claude's own marker does.
            interrupted = turn not in settled and status != 'SUCCESS' and result.get('error') == 'interrupted'
            permission_error = None if settled_cleanly else empty_reply_permission_error(result)
            turn_failed = bool(permission_error) or (status != 'SUCCESS' and not settled_cleanly and not interrupted)
            if interrupted:
                if error_slot is not None:
                    out[error_slot[0]] = None
                    error_slot = None
                out.append(_message('user', uid + '-interrupted', stamp,
                                    [{'type': 'text', 'text': INTERRUPTED}]))
            elif permission_error or (status != 'SUCCESS' and (error_slot is not None or not settled_cleanly)):
                text = permission_error or str(result.get('error') or 'Antigravity ended with status %s' % status)
                if error_slot is not None:
                    out[error_slot[0]] = _message('assistant', uid + '-error', error_slot[1],
                                                  [{'type': 'text', 'text': text}], isApiErrorMessage=True)
                    error_slot = None
                else:
                    out.append(_message('assistant', uid + '-error', stamp,
                                        [{'type': 'text', 'text': text}], isApiErrorMessage=True))
            usage = _object(result.get('usage'))
            if not turn_had_step_usage and not brain_has_usage:
                raw_counts = _usage_counts(usage)
                if raw_counts:
                    # agy's result.usage is cumulative across turns, so bill only growth.
                    delta = {}
                    for field, value in raw_counts.items():
                        prev = billed_totals.get(field, 0)
                        if value > prev:
                            delta[field] = value - prev
                        billed_totals[field] = max(prev, value)
                    if delta:
                        step_model = _resolve_step_model(None, init_model, phase, brain_steps)
                        _emit_step_usage(out, uid + '-usage', stamp, uid, step_model, delta)
            out.append(dict(type='result', uuid=uid, timestamp=stamp, is_error=turn_failed,
                            result=permission_error or (response if isinstance(response, str) else ''),
                            usage=result.get('usage') or {}))
    if brain_has_usage:
        for step_idx in sorted(brain_steps):
            if step_idx in seen_usage_steps:
                continue
            info = brain_steps[step_idx]
            b_usage = info.get('usage')
            if not b_usage:
                continue
            step_model = info.get('model') or _resolve_step_model(step_idx, init_model, phase, brain_steps)
            msg_id = 'gemini:%s:%d' % (conv_id, step_idx) if conv_id else 'gemini-brain-step-%d' % step_idx
            _emit_step_usage(out, 'gemini-brain-step-%d-usage' % step_idx,
                             info.get('at') or last_stamp, msg_id, step_model, b_usage)
    for key, text in steps.items():
        if text:
            out.append(_message('assistant', 'gemini-%d-step-%d' % (current_turn, key), stamp,
                                [{'type': 'text', 'text': text}]))
    return [record for record in out if record is not None]


def _sync_signature(run_dir, conv_id=None):
    headless_dir = headless_session._dir(run_dir)
    entries = []
    try:
        with os.scandir(headless_dir) as scan:
            for entry in scan:
                name = entry.name
                if not name.endswith(('.jsonl', '.json', '.txt')):
                    continue
                try:
                    st = entry.stat()
                    entries.append((name, st.st_mtime_ns, st.st_size))
                except OSError:
                    continue
    except OSError:
        return None
    entries.sort()
    try:
        meta_st = os.stat(os.path.join(run_dir, 'meta.json'))
        meta_sig = (meta_st.st_mtime_ns, meta_st.st_size)
    except OSError:
        meta_sig = None
    brain_sig = None
    if conv_id:
        blog = brain_log(conv_id)
        if blog is not None:
            try:
                bst = os.stat(blog)
                brain_sig = (str(blog), bst.st_mtime_ns, bst.st_size)
            except OSError:
                brain_sig = None
    return (tuple(entries), meta_sig, brain_sig)


def _target_stat_sig(path):
    try:
        st = os.stat(path)
    except OSError:
        return None
    return (st.st_dev, st.st_ino, st.st_mtime_ns, st.st_size)


def _extract_previous_users(normalised):
    previous = {}
    for record in normalised:
        uid = record.get('uuid', '')
        if isinstance(uid, str) and uid.startswith('gemini-user-'):
            previous[uid] = {
                'text': record['message']['content'][0]['text'],
                'timestamp': record.get('timestamp'),
            }
    return previous


def _load_existing_sync_state(target):
    key = str(target)
    sig = _target_stat_sig(target)
    if sig is None:
        with _SYNC_STATE_LOCK:
            _SYNC_STATE.pop(key, None)
        return None, {}
    with _SYNC_STATE_LOCK:
        cached = _SYNC_STATE.get(key)
        if cached is not None and cached[0] == sig:
            _SYNC_STATE.move_to_end(key)
            return cached[1], cached[2]
    try:
        existing_text = target.read_text()
    except OSError:
        return None, {}
    previous = {}
    for line in existing_text.splitlines():
        record = json.loads(line)
        if record.get('uuid', '').startswith('gemini-user-'):
            previous[record['uuid']] = {
                'text': record['message']['content'][0]['text'],
                'timestamp': record.get('timestamp'),
            }
    with _SYNC_STATE_LOCK:
        _SYNC_STATE[key] = (sig, existing_text, previous)
        _SYNC_STATE.move_to_end(key)
        while len(_SYNC_STATE) > _SYNC_STATE_MAX:
            _SYNC_STATE.popitem(last=False)
    return existing_text, previous


def _store_sync_state(target, data, previous):
    sig = _target_stat_sig(target)
    if sig is None:
        return
    key = str(target)
    with _SYNC_STATE_LOCK:
        _SYNC_STATE[key] = (sig, data, previous)
        _SYNC_STATE.move_to_end(key)
        while len(_SYNC_STATE) > _SYNC_STATE_MAX:
            _SYNC_STATE.popitem(last=False)


def sync(run_dir, final=False, strict=False):
    target = Path(headless_session.harness_transcript(run_dir, 'gemini'))
    cache_key = str(run_dir)
    if not final and not strict and target.is_file():
        with _SYNC_LOCK:
            cached = _SYNC_CACHE.get(cache_key)
        if cached is not None:
            cached_sig, conv_id = cached
            if cached_sig == _sync_signature(run_dir, conv_id):
                return str(target)
    raw = raw_transcript(run_dir, final=final, strict=strict)
    conv_id = None
    with headless_session._locked(run_dir, '.gemini-transcript.lock'):
        raw_path = Path(raw)
        with headless_session._locked(run_dir, '.transcript.lock'):
            if not raw_path.exists():
                if target.exists():
                    target.unlink()
                with _SYNC_LOCK:
                    _SYNC_CACHE.pop(cache_key, None)
                with _SYNC_STATE_LOCK:
                    _SYNC_STATE.pop(str(target), None)
                return str(target)
            records = _RAW_TAILER.read(raw_path)
        conv_id = _conversation_id(records)
        existing_text, previous = _load_existing_sync_state(target)
        normalised = _normalise(records, run_dir, previous)
        data = ''.join(json.dumps(record) + '\n' for record in normalised)
        next_previous = _extract_previous_users(normalised)
        if existing_text == data:
            if not final and not strict:
                sig = _sync_signature(run_dir, conv_id)
                if sig is not None:
                    with _SYNC_LOCK:
                        _SYNC_CACHE[cache_key] = (sig, conv_id)
                        _SYNC_CACHE.move_to_end(cache_key)
                        while len(_SYNC_CACHE) > _SYNC_CACHE_MAX:
                            _SYNC_CACHE.popitem(last=False)
            return str(target)
        if existing_text and data.startswith(existing_text):
            with open(target, 'a') as handle:
                handle.write(data[len(existing_text):])
                handle.flush()
                if final:
                    os.fsync(handle.fileno())
        else:
            fd, temporary = tempfile.mkstemp(dir=target.parent, prefix='.gemini-')
            try:
                with os.fdopen(fd, 'w') as handle:
                    handle.write(data)
                    handle.flush()
                    if final:
                        os.fsync(handle.fileno())
                os.replace(temporary, target)
            finally:
                if os.path.exists(temporary):
                    os.unlink(temporary)
        _store_sync_state(target, data, next_previous)
    if not final and not strict and target.is_file():
        sig = _sync_signature(run_dir, conv_id)
        if sig is not None:
            with _SYNC_LOCK:
                _SYNC_CACHE[cache_key] = (sig, conv_id)
                _SYNC_CACHE.move_to_end(cache_key)
                while len(_SYNC_CACHE) > _SYNC_CACHE_MAX:
                    _SYNC_CACHE.popitem(last=False)
    return str(target)


def cost_usage(run_dir):
    """Per-model token totals, signature paths, and child transcript count for
    a Gemini run's Cost card and Year in review."""
    import run_chat

    run_path = Path(run_dir)
    headless_dir = run_path / headless_session.STATE_DIR
    if not headless_dir.is_dir():
        return {'unavailable': 'No Gemini session was recorded for this run.'}
    raw_path = headless_dir / 'gemini-raw-transcript.jsonl'
    turn_paths = sorted(headless_dir.glob('turn-*.jsonl'))
    has_raw = raw_path.is_file() or bool(turn_paths)
    target = Path(headless_session.harness_transcript(str(run_path), 'gemini'))
    if has_raw:
        sync(str(run_path))
    if not target.is_file() or not target.stat().st_size:
        if (headless_dir / 'launch.json').is_file():
            return {'unavailable': "This run's session transcript is no longer on disk."}
        return {'unavailable': 'No Gemini session was recorded for this run.'}

    reader = run_chat.summary_reader('gemini', target)
    with reader.lock:
        reader.poll()
        billed = {}
        rows = subagents_snapshot(reader.summary, active=False, billed=billed)
        parent_calls = reader.summary.calls_billed()
        parent_id = reader.summary.id

    child_brain_paths = sorted({
        str(p) for row in rows
        if row.get('kind') != 'orchestrator' and isinstance(row.get('id'), str)
        for p in (brain_log(row['id']),) if p is not None and p.is_file()
    })
    sig_paths = [str(target)]
    for extra in (headless_dir, raw_path, *turn_paths, headless_dir / 'state.json', brain_log(parent_id)):
        if extra is not None and extra.exists():
            sig_paths.append(str(extra))
    sig_paths.extend(child_brain_paths)

    models, seen = {}, set()
    for key, entry in [*parent_calls, *(call for calls in billed.values() for call in calls)]:
        if key in seen:
            continue
        seen.add(key)
        model = entry.get('model') or 'unknown'
        token_usage.add(models.setdefault(model, token_usage.blank()), entry['tokens'])
    return {'models': models, 'paths': sig_paths, 'subagents': len(child_brain_paths)}
