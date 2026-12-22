"""ElevenLabs credits read with the API key saved in the Keychain."""
import hashlib
import json
import re
import threading
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone

SECRET = 'ELEVENLABS_API_KEY'
URL = 'https://api.elevenlabs.io/v1/user/subscription'
CACHE_SECONDS = 60
PROBE_SECONDS = 20

_LOCK = threading.Lock()
# (checked at, row, key hash) for the last check, and (key hash, row) for the
# last one that read credits.
_CACHE = {}
_LAST_GOOD = {}


class CheckError(Exception):
    pass


class Refused(CheckError):
    pass


def _whole(value):
    return type(value) is int and value >= 0


def _reset(value):
    try:
        return datetime.fromtimestamp(value, timezone.utc).isoformat() if _whole(value) and value else None
    except (OverflowError, OSError, ValueError):
        return None


def monthly(data):
    """The month's credits from ElevenLabs' subscription reply. ElevenLabs
    calls them characters; one credit is one character of speech."""
    used, limit = data.get('character_count'), data.get('character_limit')
    if not _whole(used) or not _whole(limit) or limit == 0:
        return None
    window = {'label': 'Monthly', 'remainingPercent': max(0, min(100, 100 - used * 100 / limit)),
              'resetsAt': _reset(data.get('next_character_count_reset_unix'))}
    return {'window': window, 'credits': {'used': used, 'limit': limit, 'remaining': max(0, limit - used)}}


def _refusal(error):
    """A key made for one feature, such as the radio's music, can lack the
    permission to read the account's subscription."""
    try:
        detail = json.loads(error.read(64 * 1024)).get('detail')
    except (OSError, ValueError, AttributeError):
        detail = None
    if isinstance(detail, dict) and detail.get('status') == 'missing_permissions':
        return ('Your ElevenLabs API key cannot read credits. In ElevenLabs, open Developers → API keys '
                'and give the key User read access.')
    return 'ElevenLabs refused the ELEVENLABS_API_KEY in your saved secrets. Save a new key under Settings → Account → Secrets.'


def fetch(key):
    request = urllib.request.Request(URL, headers={'xi-api-key': key, 'Accept': 'application/json'})
    try:
        with urllib.request.urlopen(request, timeout=PROBE_SECONDS) as response:
            data = json.loads(response.read(1024 * 1024))
    except urllib.error.HTTPError as error:
        with error:
            if error.code in (401, 403):
                raise Refused(_refusal(error)) from None
        raise CheckError(f'ElevenLabs answered HTTP {error.code}. Try again shortly.') from None
    except (urllib.error.URLError, OSError) as error:
        raise CheckError('Could not reach ElevenLabs. Try again shortly.') from error
    if not isinstance(data, dict):
        raise ValueError('ElevenLabs sent an unexpected reply')
    return data


def read(read_secret, refresh=False):
    """Keep a saved key visible even if it cannot read a balance."""
    with _LOCK:
        try:
            key = read_secret(SECRET)
        except Exception:  # A locked credential store cannot confirm a saved key.
            return None
        if not key:
            _LAST_GOOD.clear()
            _CACHE.clear()
            return None
        started = time.monotonic()
        signed_in = hashlib.sha256(key.encode()).hexdigest()
        cached = _CACHE.get('row')
        if (not refresh and cached and cached[2] == signed_in
                and started - cached[0] < CACHE_SECONDS):
            return cached[1]
        row = {'provider': 'elevenlabs', 'label': 'ElevenLabs', 'status': 'unavailable', 'windows': [],
               'credits': None, 'plan': None, 'checkedAt': datetime.now(timezone.utc).isoformat()}
        if _LAST_GOOD.get('row', (None,))[0] != signed_in:
            _LAST_GOOD.clear()
        failure = None
        try:
            data = fetch(key)
            read_credits = monthly(data)
            if read_credits:
                row.update(status='available', windows=[read_credits['window']], credits=read_credits['credits'])
            else:
                row['message'] = 'This ElevenLabs plan does not report a monthly credit limit.'
            # ElevenLabs names its plans in lower case: "creator".
            tier = data.get('tier')
            if isinstance(tier, str) and re.fullmatch(r'[\w .-]{1,40}', tier):
                row['plan'] = tier[:1].upper() + tier[1:]
        except Refused as error:
            _LAST_GOOD.clear()
            row.update(message=str(error), creditAction='fix')
        except CheckError as error:
            failure = str(error)
        except (ValueError, TypeError):
            failure = 'Could not read ElevenLabs credits: the reply was not in a known shape.'
        if row['status'] == 'available':
            _LAST_GOOD['row'] = (signed_in, row)
        elif failure:
            last = _LAST_GOOD.get('row')
            if last:
                row = {**last[1], 'stale': True, 'message': failure}
            else:
                row.update(message=failure, creditAction='retry')
        _CACHE['row'] = (started, row, signed_in)
        return row
