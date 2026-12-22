"""Recent, account-scoped evidence from Codex. Never retain tool payloads."""
from contextlib import closing
from datetime import datetime, timezone
from functools import lru_cache
import json
from pathlib import Path
import sqlite3

CONNECTOR = 'asdk_app_6a8d784b60cc81919aeafbfaeda5fbcf'
MAX_AGE = 24 * 3600


def _call(event):
    if not isinstance(event, dict) or event.get('type') != 'event_msg':
        return None
    payload = event.get('payload')
    if not isinstance(payload, dict) or payload.get('type') != 'item_completed':
        return None
    item = payload.get('item')
    if (not isinstance(item, dict) or item.get('type') != 'McpToolCall'
            or item.get('server') != 'codex_apps' or item.get('connectorId') != CONNECTOR
            or not str(item.get('tool')).startswith('elevenlabs.')):
        return None
    result = item.get('result')
    success = (item.get('status') == 'completed' and not item.get('error')
               and isinstance(result, dict) and result.get('isError') is False)
    return datetime.fromisoformat(event['timestamp']).timestamp(), success


@lru_cache(maxsize=128)
def _latest(path, mtime, size):
    # Bound cold reads. Unchanged sessions cost only a stat on later polls.
    latest = None
    with path.open('rb') as stream:
        stream.seek(max(0, size - 2 * 1024 * 1024))
        for line in stream.read(2 * 1024 * 1024).splitlines():
            if b'McpToolCall' not in line or b'elevenlabs.' not in line:
                continue
            try:
                call = _call(json.loads(line))
            except (ValueError, TypeError, KeyError, OverflowError):
                continue
            if call and (not latest or call[0] > latest[0]):
                latest = call
    return latest


def verified_at(login, now):
    if not login:
        return None
    home, account, user = login
    root = (home / 'sessions').resolve()
    latest = None
    for db in sorted(home.glob('state_*.sqlite'), reverse=True)[:3]:
        try:
            with closing(sqlite3.connect(db.as_uri() + '?mode=ro', uri=True, timeout=0.1)) as conn:
                rows = conn.execute(
                    'SELECT rollout_path FROM threads WHERE creator_account_id=? AND creator_user_id=? '
                    'AND updated_at>=? ORDER BY updated_at DESC LIMIT 32',
                    (account, user, int(now - MAX_AGE))).fetchall()
        except (sqlite3.Error, OSError, ValueError):
            continue
        for (filename,) in rows:
            try:
                path = Path(filename).resolve()
                if not path.is_relative_to(root) or not path.is_file():
                    continue
                info = path.stat()
                call = _latest(path, info.st_mtime_ns, info.st_size)
            except (OSError, TypeError, ValueError, RuntimeError):
                continue
            if call and 0 <= now - call[0] < MAX_AGE and (not latest or call[0] > latest[0]):
                latest = call
        break
    # A later failure suspends verification. It cannot prove disconnection.
    if latest and latest[1]:
        return datetime.fromtimestamp(latest[0], timezone.utc).isoformat()
    return None
