"""Feedback recording routes: saved settings, call consent, local voice profiles, and sessions.

Orc.app writes each session into `<orc home>/feedback/<id>/` (README.md,
"Sessions on disk"); this module reads them, streams video/audio with byte
ranges, manages local speaker labels and opt-in voice profiles, and deletes a
session when asked. Settings live in config.json under `feedbackRecording` and
`feedbackRecordingCall`.
"""
import datetime
import difflib
import json
import math
import os
import re
import secrets
import shutil
import subprocess
import threading
import time
import urllib.parse
from pathlib import Path

import model_upgrades
import windows_host

from . import review
from . import wispr as wispr_module

ROUTE = '/api/feedback-recording'
SESSION_ID = re.compile(r'^[0-9]{8}-[0-9]{6}-[0-9a-f]{6}$')
SPEAKER_KEY = re.compile(r'^[a-zA-Z0-9_-]{1,40}$')
VOICE_ID_RE = re.compile(r'^[a-zA-Z0-9_-]{1,40}$')
SOURCES = ('video', 'appAudio', 'mic')
CALL_APPS = ('zoom', 'slack')
DEFAULTS = {
    'sources': {'video': True, 'appAudio': True, 'mic': True},
    'micDeviceId': None,
    'suggestOnStop': False,
    'askModel': review.DEFAULT_ASK_MODEL,
}
BADGE_FILES = {
    'badge.html': 'text/html; charset=utf-8',
    'badge.js': 'text/javascript; charset=utf-8',
    'badge.css': 'text/css; charset=utf-8',
    'clock.js': 'text/javascript; charset=utf-8',
}
CHUNK = 1 << 20
# A voice session recorded in a browser (a phone, say) sends its audio when it
# stops. Half an hour of compressed speech is tens of megabytes.
VOICE_TYPES = {'audio/mp4': 'm4a', 'audio/aac': 'm4a', 'audio/webm': 'webm', 'audio/ogg': 'ogg'}
VOICE_LIMIT = 300 << 20
LINE_LIMIT = 4000
MAX_TITLE = 80
# A browser session nobody has touched for this long was closed mid-recording.
STALE_SECONDS = 15 * 60
ACTIVE_STATES = ('recording', 'call-stopped', 'paused')
TEMP_SUFFIXES = ('.tmp', '.part', '.partial')
TEMP_STALE_SECONDS = 5 * 60

VOICE_PROFILES_FILE = 'voice-profiles.json'
CLEAR_MATCH_THRESHOLD = 0.78
CLEAR_MATCH_MARGIN = 0.08
EMBEDDING_MIN_DIM = 16
EMBEDDING_MAX_DIM = 1024


def read_settings(config):
    saved = config.get('feedbackRecording') if isinstance(config.get('feedbackRecording'), dict) else {}
    sources = saved.get('sources') if isinstance(saved.get('sources'), dict) else {}
    merged = {name: sources[name] if isinstance(sources.get(name), bool) else DEFAULTS['sources'][name]
              for name in SOURCES}
    if not any(merged.values()):
        merged = dict(DEFAULTS['sources'])
    mic = saved.get('micDeviceId')
    ask_model = saved.get('askModel')
    return {
        'sources': merged,
        'micDeviceId': mic if isinstance(mic, str) and mic else None,
        'suggestOnStop': saved['suggestOnStop'] if isinstance(saved.get('suggestOnStop'), bool) else DEFAULTS['suggestOnStop'],
        'askModel': ask_model if isinstance(ask_model, str) and review.MODEL_ID.fullmatch(ask_model) else DEFAULTS['askModel'],
    }


def read_call_settings(config):
    saved = config.get('feedbackRecordingCall') if isinstance(config.get('feedbackRecordingCall'), dict) else {}
    acknowledged = saved.get('acknowledged') is True
    acknowledged_at = saved.get('acknowledgedAt') if acknowledged and isinstance(saved.get('acknowledgedAt'), str) else None
    return {'acknowledged': acknowledged, 'acknowledgedAt': acknowledged_at}


def read_analysis_settings(config):
    saved = config.get('feedbackRecordingAnalysis') if isinstance(config.get('feedbackRecordingAnalysis'), dict) else {}
    return review.normalize_analysis_launch(saved, review.DEFAULT_ANALYSIS_LAUNCH)


def analysis_settings_error(data):
    """Why `data` cannot be saved as the analysis model/effort settings, or '' when it can."""
    if not isinstance(data, dict):
        return 'expected a JSON object'
    model = data.get('model')
    if model is not None and (not isinstance(model, str) or not review.MODEL_ID.fullmatch(model.strip())):
        return 'model must be a valid model id'
    agent = data.get('agent')
    if agent is not None and agent not in review.AGENTS:
        return 'agent must be claude or codex'
    effort = data.get('effort')
    if effort is not None and effort not in review.ANALYSIS_EFFORTS:
        return 'effort must be low, medium, high, xhigh or max'
    return ''


def settings_error(data):
    """Why `data` cannot be saved as the settings, or '' when it can."""
    sources = data.get('sources')
    if not isinstance(sources, dict) or any(not isinstance(sources.get(name), bool) for name in SOURCES):
        return 'sources needs video, appAudio and mic as true or false'
    if not any(sources[name] for name in SOURCES):
        return 'Choose at least one source to record.'
    mic = data.get('micDeviceId')
    if mic is not None and (not isinstance(mic, str) or len(mic) > 512):
        return 'micDeviceId must be a string or null'
    if 'suggestOnStop' in data and not isinstance(data.get('suggestOnStop'), bool):
        return 'suggestOnStop must be true or false'
    if 'askModel' in data:
        ask_model = data.get('askModel')
        if not isinstance(ask_model, str) or not review.MODEL_ID.fullmatch(ask_model):
            return 'askModel must be a valid model id'
    return ''


def read_json(path):
    try:
        value = json.loads(path.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return None
    return value if isinstance(value, dict) else None


def write_json(path, value, mode=None):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix('.tmp')
    try:
        temporary.write_text(json.dumps(value, indent=2), encoding='utf-8')
        if mode is not None:
            os.chmod(temporary, mode)
        temporary.replace(path)
    except Exception:
        try:
            temporary.unlink(missing_ok=True)
        except OSError:
            pass
        raise


def read_transcript(path):
    lines = []
    try:
        handle = path.open(encoding='utf-8')
    except OSError:
        return lines
    with handle:
        for row in handle:
            try:
                line = json.loads(row)
            except ValueError:
                continue
            if not isinstance(line, dict) or not isinstance(line.get('text'), str):
                continue
            start = line.get('start')
            end = line.get('end')
            if not isinstance(start, (int, float)) or isinstance(start, bool):
                continue
            entry = {
                'id': str(line.get('id') or len(lines)),
                'start': float(start),
                'end': float(end) if isinstance(end, (int, float)) and not isinstance(end, bool) else float(start),
                'text': line['text'],
                'speaker': line.get('speaker') if isinstance(line.get('speaker'), str) else 'you',
            }
            if isinstance(line.get('speakerLabel'), str) and line['speakerLabel']:
                entry['speakerLabel'] = line['speakerLabel']
            if line.get('matchStatus') in ('matched', 'uncertain', 'manual', 'numbered'):
                entry['matchStatus'] = line['matchStatus']
            if isinstance(line.get('edited'), bool):
                entry['edited'] = line['edited']
            if line.get('channel') in ('app', 'call', 'mic'):
                entry['channel'] = line['channel']
            lines.append(entry)
    return sorted(lines, key=lambda line: line['start'])


APP_TRANSCRIPT_FILE = 'app-transcript.jsonl'
APP_TRANSCRIPT_META_FILE = 'app-transcript.meta.json'
AUDIO_TRACKS_DIR = '.audio-tracks'
AUDIO_TRACK_NAMES = ('mic', 'app')
_ECHO_PRE_PAD = 1.5
_ECHO_POST_PAD = 4.0
_ECHO_TIGHT_PRE = 1.0
_ECHO_TIGHT_POST = 2.5
_backfill_lock = threading.Lock()
_backfill_active = set()
_probe_lock = threading.Lock()
_probe_cache = {}
_track_locks_guard = threading.Lock()
_track_locks = {}


def is_computer_line(line):
    return isinstance(line, dict) and (line.get('channel') == 'app' or line.get('speaker') == 'computer')


def _is_split_window_meta(meta):
    if not isinstance(meta, dict):
        return False
    if meta.get('origin') in ('browser', 'wispr'):
        return False
    kind = meta.get('kind')
    if kind in ('call', 'voice', 'wispr-meeting', 'wispr-note'):
        return False
    sources = meta.get('sources') if isinstance(meta.get('sources'), dict) else {}
    return sources.get('appAudio') is True and sources.get('mic') is True


def _normalize_for_echo(text):
    cleaned = str(text or '').lower().replace('\u2019', "'").replace('\u2018', "'")
    cleaned = re.sub(r"[^a-z0-9'\s]+", ' ', cleaned)
    return re.sub(r'\s+', ' ', cleaned).strip()


def _tokenize_for_echo(text):
    norm = _normalize_for_echo(text)
    if not norm:
        return [], ''
    tokens = [tok.strip("'") for tok in norm.split() if tok.strip("'")]
    return tokens, ' '.join(tokens)


def _time_window_overlaps(mic_line, app_line, pre_pad=_ECHO_PRE_PAD, post_pad=_ECHO_POST_PAD):
    mic_start = float(mic_line.get('start') or 0.0)
    mic_end = max(mic_start, float(mic_line.get('end') if mic_line.get('end') is not None else mic_start))
    app_start = float(app_line.get('start') or 0.0)
    app_end = max(app_start, float(app_line.get('end') if app_line.get('end') is not None else app_start))
    return mic_start <= app_end + post_pad and mic_end >= app_start - pre_pad


def _classify_mic_against_app(mic_line, app_lines):
    """Return 'echo', 'uncertain', or 'mic' for a microphone line against app audio lines."""
    if mic_line.get('speaker') == 'unclear':
        return 'uncertain'
    mic_tokens, mic_norm = _tokenize_for_echo(mic_line.get('text'))
    if not mic_tokens:
        return 'mic'
    mic_set = set(mic_tokens)
    best = 'mic'
    for app_line in app_lines:
        if not _time_window_overlaps(mic_line, app_line):
            continue
        app_tokens, app_norm = _tokenize_for_echo(app_line.get('text'))
        if not app_tokens:
            continue
        app_set = set(app_tokens)
        shared = mic_set & app_set
        if not shared:
            continue
        overlap = len(shared) / len(mic_set)
        app_coverage = len(shared) / len(app_set)
        seq = difflib.SequenceMatcher(None, mic_norm, app_norm).ratio()
        tight = _time_window_overlaps(mic_line, app_line, _ECHO_TIGHT_PRE, _ECHO_TIGHT_POST)

        # Single-word echo: require an exact match overlapping closely in time.
        if len(mic_tokens) == 1:
            word = mic_tokens[0]
            if len(word) >= 5 and word == app_norm and tight:
                return 'echo'
            if len(word) >= 5 and word in app_set and tight and len(app_tokens) <= 2:
                best = 'uncertain'
            continue

        # Clear echo: strong wording match or near-complete containment with matching length.
        if seq >= 0.80:
            return 'echo'
        if overlap >= 0.85 and app_coverage >= 0.60:
            return 'echo'
        if len(mic_tokens) >= 3 and mic_norm in app_norm and overlap >= 0.85:
            return 'echo'

        # User talking *about* a short line from the app: keep as You.
        if len(mic_tokens) > len(app_tokens) + 3 and app_coverage < 0.5:
            continue

        # Ambiguous partial bleed: keep visible without guessing who said it.
        meaningful_shared = [tok for tok in shared if len(tok) >= 4]
        if (seq >= 0.45 and (len(shared) >= 2 or len(meaningful_shared) >= 1)) or (
            overlap >= 0.50 and len(shared) >= 2 and tight
        ):
            best = 'uncertain'
    return best


def merge_window_transcript(mic_lines, app_lines):
    """Merge mic and app-audio lines in time order, suppressing clear speaker echoes."""
    normalized_app = []
    for line in app_lines or ():
        entry = dict(line)
        entry['speaker'] = 'computer'
        entry['speakerLabel'] = 'Computer'
        entry['channel'] = 'app'
        normalized_app.append(entry)

    merged = list(normalized_app)
    for line in mic_lines or ():
        entry = dict(line)
        if is_computer_line(entry):
            entry['speaker'] = 'computer'
            entry['speakerLabel'] = 'Computer'
            entry['channel'] = 'app'
            merged.append(entry)
            continue
        verdict = _classify_mic_against_app(entry, normalized_app)
        if verdict == 'echo':
            continue
        if verdict == 'uncertain':
            entry['speaker'] = 'unclear'
            entry['speakerLabel'] = 'Unclear'
        else:
            entry['speaker'] = 'you'
            entry['speakerLabel'] = 'You'
            entry.setdefault('channel', 'mic')
        merged.append(entry)

    merged.sort(key=lambda row: (
        float(row.get('start') or 0.0),
        0 if is_computer_line(row) else 1,
        float(row.get('end') or row.get('start') or 0.0),
        str(row.get('id') or ''),
    ))
    return merged


def _parse_start_time(value):
    try:
        parsed = float(value)
    except (TypeError, ValueError):
        return 0.0
    return parsed if math.isfinite(parsed) else 0.0


def probe_media_streams(media_path):
    """Return {'videoStart': float|None, 'audio': [stream dicts]} from ffprobe."""
    empty = {'videoStart': None, 'audio': []}
    if not media_path or not Path(media_path).is_file() or not shutil.which('ffprobe'):
        return empty
    try:
        proc = subprocess.run(
            ['ffprobe', '-v', 'error',
             '-show_entries', 'stream=index,codec_type,channels,sample_rate,start_time',
             '-of', 'json', str(media_path)],
            capture_output=True, text=True, timeout=10, check=False,
        )
        if proc.returncode != 0:
            return empty
        payload = json.loads(proc.stdout or '{}')
        streams = payload.get('streams')
        if not isinstance(streams, list):
            return empty
        video_start = None
        audio = []
        for stream in streams:
            if not isinstance(stream, dict):
                continue
            codec_type = stream.get('codec_type')
            if codec_type == 'video' and video_start is None:
                if stream.get('start_time') is not None:
                    video_start = _parse_start_time(stream.get('start_time'))
            elif codec_type == 'audio':
                audio.append(stream)
        return {'videoStart': video_start, 'audio': audio}
    except (OSError, ValueError, subprocess.SubprocessError):
        return empty


def probe_audio_tracks(media_path):
    """Return audio stream dicts from ffprobe, or [] when unavailable."""
    return probe_media_streams(media_path)['audio']


def select_app_audio_track_index(streams):
    """Return the relative audio track index for app audio when separate tracks exist, else None."""
    if not isinstance(streams, list) or len(streams) < 2:
        return None
    # Orc writes app audio as stereo (2 ch) and mic as mono (1 ch).
    for idx, stream in enumerate(streams):
        if isinstance(stream, dict) and stream.get('channels') == 2:
            return idx
    # Fall back to track 0 when both tracks have the same channel count.
    return 0


def split_audio_track_indices(streams):
    """Return {'app': idx, 'mic': idx} when separate app and mic tracks exist, else None."""
    app_idx = select_app_audio_track_index(streams)
    if app_idx is None:
        return None
    mic_idx = next(
        (idx for idx, stream in enumerate(streams)
         if idx != app_idx and isinstance(stream, dict) and stream.get('channels') == 1),
        None,
    )
    if mic_idx is None:
        mic_idx = next((idx for idx in range(len(streams)) if idx != app_idx), None)
    if mic_idx is None:
        return None
    return {'app': app_idx, 'mic': mic_idx}


def _track_lock(folder):
    key = str(folder)
    with _track_locks_guard:
        lock = _track_locks.get(key)
        if lock is None:
            lock = threading.Lock()
            _track_locks[key] = lock
        return lock


def _extract_single_audio_track(ffmpeg, media_path, stream_idx, channels, offset, out_path):
    """Extract one audio stream to an AAC/m4a file aligned to the video timeline."""
    out_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = out_path.with_name(out_path.name + '.tmp.m4a')
    tmp_path.unlink(missing_ok=True)
    bitrate = '96k' if channels == 1 else '128k'
    cmd = [ffmpeg, '-hide_banner', '-loglevel', 'error', '-y']
    if offset <= -0.02:
        cmd += ['-ss', f'{-offset:.4f}', '-i', str(media_path), '-map', f'0:a:{stream_idx}',
                '-vn', '-af', 'aresample=async=1:first_pts=0',
                '-c:a', 'aac', '-b:a', bitrate, '-movflags', '+faststart', str(tmp_path)]
    elif offset >= 0.02:
        delay_ms = int(round(offset * 1000))
        cmd += ['-i', str(media_path), '-map', f'0:a:{stream_idx}',
                '-vn', '-af', f'asetpts=PTS-STARTPTS,adelay={delay_ms}:all=1,aresample=async=1:first_pts=0',
                '-c:a', 'aac', '-b:a', bitrate, '-movflags', '+faststart', str(tmp_path)]
    else:
        cmd += ['-i', str(media_path), '-map', f'0:a:{stream_idx}',
                '-vn', '-c:a', 'copy', '-movflags', '+faststart', str(tmp_path)]
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=180, check=False)
        if proc.returncode != 0 or not tmp_path.is_file() or tmp_path.stat().st_size == 0:
            tmp_path.unlink(missing_ok=True)
            return False
        tmp_path.replace(out_path)
        return True
    except (OSError, subprocess.SubprocessError):
        tmp_path.unlink(missing_ok=True)
        return False


def _local_transcribe_cli_path():
    """Return Orc.app's executable only when Info.plist confirms --transcribe-audio support."""
    import plistlib
    candidates = []
    override = os.environ.get('ORC_APP_BINARY')
    if override:
        candidates.append(Path(override))
    candidates.append(Path.home() / 'Applications' / 'Orc.app' / 'Contents' / 'MacOS' / 'Orc')
    for binary in candidates:
        if not binary.is_file() or not os.access(binary, os.X_OK):
            continue
        info_plist = binary.parent.parent / 'Info.plist'
        try:
            with info_plist.open('rb') as handle:
                info = plistlib.load(handle)
            if info.get('OrcAudioTranscribeCLI') is True:
                return binary
        except (OSError, ValueError, plistlib.InvalidFileException):
            continue
    return None


def _run_local_app_audio_transcription(folder, media_path, audio_track_index):
    """Transcribe an app audio track into app-transcript.jsonl using Orc.app's on-device CLI."""
    cli = _local_transcribe_cli_path()
    if cli is None:
        return 'unavailable', 'on-device transcriber unavailable'
    output_path = folder / APP_TRANSCRIPT_FILE
    tmp_path = folder / (APP_TRANSCRIPT_FILE + '.tmp')
    try:
        proc = subprocess.run(
            [str(cli), '--transcribe-audio', str(media_path), str(tmp_path), str(audio_track_index)],
            capture_output=True, text=True, timeout=180, check=False,
        )
        if proc.returncode != 0:
            tmp_path.unlink(missing_ok=True)
            detail = (proc.stderr or proc.stdout or '').strip()[:240]
            return 'failed', detail or f'exited {proc.returncode}'
        if tmp_path.is_file():
            tmp_path.replace(output_path)
        else:
            write_transcript(output_path, [])
        return 'ready', None
    except (OSError, subprocess.SubprocessError) as exc:
        tmp_path.unlink(missing_ok=True)
        return 'failed', str(exc)[:240]


def _matches_dialogue(tokens, words, text):
    spoken, phrase = _tokenize_for_echo(text)
    if words == phrase:
        return True
    # Speech can split a clip into several rows. Only match whole words,
    # and don't assign a whole multi-voice row to one shorter clip.
    if len(tokens) > len(spoken):
        return False
    if len(tokens) >= 3 and f' {words} ' in f' {phrase} ':
        return True
    return len(tokens) >= 4 and difflib.SequenceMatcher(None, tokens, spoken).ratio() >= 0.8


def _label_rapids_dialogue(folder, meta, lines):
    """Decorate saved app rows only. The recorder already scoped events to the game PID."""
    if (not _is_split_window_meta(meta) or meta.get('kind') != 'window'
            or meta.get('state') not in ('saved', 'interrupted')):
        return
    debug_game = (str(meta.get('app')).startswith('Godot')
                  and meta.get('windowTitle') in ('Orc Rapids', 'Orc Rapids (DEBUG)'))
    if not (meta.get('bundleId') == 'tools.orc.rapids' or meta.get('app') == 'Orc Rapids' or debug_game):
        return
    try:
        events = read_transcript(folder / 'rapids-dialogue.jsonl')
    except (UnicodeError, OverflowError, RecursionError):
        return
    if not events:
        return

    # Both streams are sorted. Allow a little slack for speech boundaries,
    # but never infer a name from time alone or choose between two speakers.
    slack = 0.35
    first = 0
    for line in lines:
        if not is_computer_line(line):
            continue
        tokens, words = _tokenize_for_echo(line['text'])
        if not tokens:
            continue
        earliest, latest = line['start'] - slack, line['end'] + slack
        while first < len(events) and events[first]['end'] < earliest:
            first += 1
        names = set()
        for index in range(first, len(events)):
            event = events[index]
            if event['start'] > latest:
                break
            name = event.get('speakerLabel', '').strip()
            if (not name or len(name) > 80 or not name.isprintable()
                    or not 0 < event['end'] - event['start'] <= 300 or event['end'] < earliest):
                continue
            if _matches_dialogue(tokens, words, event['text']):
                names.add(name)
        if len(names) == 1:
            line['speakerLabel'] = names.pop()


def read_display_transcript(folder, meta=None):
    """Return transcript lines for display, merging app audio and suppressing clear echoes."""
    mic_raw = read_transcript(folder / 'transcript.jsonl')
    app_raw = read_transcript(folder / APP_TRANSCRIPT_FILE)
    if meta is None:
        meta = read_json(folder / 'session.json') or {}
    if not _is_split_window_meta(meta) and not app_raw and not any(is_computer_line(row) for row in mic_raw):
        return mic_raw
    split_mic = []
    split_app = list(app_raw)
    for row in mic_raw:
        if is_computer_line(row):
            split_app.append(row)
        else:
            split_mic.append(row)
    lines = merge_window_transcript(split_mic, split_app)
    if split_app:
        _label_rapids_dialogue(folder, meta, lines)
    return lines


def write_transcript(path, lines):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix('.tmp')
    payload = ''.join(json.dumps(line) + '\n' for line in lines)
    try:
        temporary.write_text(payload, encoding='utf-8')
        temporary.replace(path)
    except Exception:
        try:
            temporary.unlink(missing_ok=True)
        except OSError:
            pass
        raise


def is_temp_file(path, now=None):
    name = path.name.lower()
    if any(name.endswith(suffix) for suffix in TEMP_SUFFIXES):
        return True
    if name.startswith('.wispr.'):
        try:
            return (now or time.time()) - path.stat().st_mtime > TEMP_STALE_SECONDS
        except OSError:
            return False
    return False


def cleanup_temp_files(folder, *, now=None):
    """Remove disposable temp files inside `folder`, keeping all recoverable recording files."""
    removed = 0
    if not folder.is_dir():
        return removed
    try:
        entries = list(folder.iterdir())
    except OSError:
        return removed
    for entry in entries:
        try:
            if not entry.is_file() or not is_temp_file(entry, now=now):
                continue
            entry.unlink(missing_ok=True)
            removed += 1
        except OSError:
            continue
    return removed


def cleanup_abandoned_temp_files(root, *, now=None):
    """Clear abandoned temp files across feedback storage without touching recoverable recordings."""
    removed = 0
    if not root.is_dir():
        return removed
    removed += cleanup_temp_files(root, now=now)
    try:
        folders = list(root.iterdir())
    except OSError:
        return removed
    for folder in folders:
        if not folder.is_dir() or not SESSION_ID.match(folder.name):
            continue
        meta = read_json(folder / 'session.json')
        if meta and meta.get('origin') == 'browser' and meta.get('state') == 'recording' and not stale(folder / 'session.json', now=now):
            continue
        removed += cleanup_temp_files(folder, now=now)
    return removed


def remove_session_folder(folder):
    """Remove a session folder completely, keeping session.json last so failures stay visible."""
    failed = []
    session_meta = folder / 'session.json'
    dirs = []
    try:
        for current, subdirs, files in os.walk(folder, topdown=False):
            current_path = Path(current)
            for name in files:
                file_path = current_path / name
                if file_path == session_meta:
                    continue
                try:
                    file_path.unlink()
                except OSError as error:
                    failed.append({'path': str(file_path.relative_to(folder)), 'error': error.strerror or str(error)})
            if current_path != folder:
                dirs.append(current_path)
    except OSError as error:
        failed.append({'path': folder.name, 'error': error.strerror or str(error)})
    for sub in dirs:
        try:
            sub.rmdir()
        except OSError as error:
            failed.append({'path': str(sub.relative_to(folder)), 'error': error.strerror or str(error)})
    if not failed:
        if session_meta.exists():
            try:
                session_meta.unlink()
            except OSError as error:
                failed.append({'path': 'session.json', 'error': error.strerror or str(error)})
        if not failed:
            try:
                folder.rmdir()
            except OSError as error:
                failed.append({'path': folder.name, 'error': error.strerror or str(error)})
    return failed


def sanitize_consent(raw):
    if not isinstance(raw, dict):
        return None
    text = lambda key: raw.get(key) if isinstance(raw.get(key), str) else None
    return {
        'recordingAgreed': raw.get('recordingAgreed') is True,
        'sharingAgreed': raw.get('sharingAgreed') is True,
        'suggestOnStop': raw.get('suggestOnStop') is True,
        'askAgreed': raw.get('askAgreed') is True,
        'agreedAt': text('agreedAt'),
        'stoppedCallAudioAt': text('stoppedCallAudioAt'),
        'continuedMicOnly': raw.get('continuedMicOnly') is True,
    }


def default_speaker_label(key, number=None):
    if key == 'you':
        return 'You'
    if isinstance(number, int) and number > 0:
        return f'Speaker {number}'
    match = re.fullmatch(r'speaker-(\d+)', str(key or ''))
    if match:
        return f'Speaker {int(match.group(1))}'
    return str(key or 'Speaker')


def sanitize_speakers(raw):
    if not isinstance(raw, dict):
        return {}
    clean = {}
    for key, entry in raw.items():
        if not isinstance(key, str) or not SPEAKER_KEY.match(key) or not isinstance(entry, dict):
            continue
        number = entry.get('number')
        if not isinstance(number, int) or isinstance(number, bool):
            match = re.fullmatch(r'speaker-(\d+)', key)
            number = int(match.group(1)) if match else None
        label = entry.get('label')
        label = label.strip()[:80] if isinstance(label, str) and label.strip() else default_speaker_label(key, number)
        source = entry.get('source') if entry.get('source') in ('numbered', 'manual', 'matched', 'you') else 'numbered'
        voice_id = entry.get('voiceId') if isinstance(entry.get('voiceId'), str) and entry['voiceId'] else None
        clean[key] = {
            'key': key,
            'number': number,
            'label': label,
            'source': source,
            'voiceId': voice_id,
            'voiceConsent': entry.get('voiceConsent') is True,
        }
    return clean


def has_transcript(path):
    try:
        handle = path.open(encoding='utf-8')
    except OSError:
        return False
    with handle:
        for row in handle:
            try:
                line = json.loads(row)
            except ValueError:
                continue
            if not isinstance(line, dict) or not isinstance(line.get('text'), str) or not line['text'].strip():
                continue
            start = line.get('start')
            if isinstance(start, (int, float)) and not isinstance(start, bool):
                return True
    return False


def session_media_path(folder, meta):
    for media in (folder / 'call.m4a', review.video_path(folder)):
        if media.is_file():
            return media
    voice = meta.get('voice') if meta.get('voice') in {f'voice.{ext}' for ext in VOICE_TYPES.values()} else None
    if voice and (folder / voice).is_file():
        return folder / voice
    return None


def session_summary(folder):
    meta = read_json(folder / 'session.json')
    if meta is None or meta.get('id') != folder.name:
        return None
    recording = review.video_path(folder)
    call_audio = folder / 'call.m4a'
    sources = meta.get('sources') if isinstance(meta.get('sources'), dict) else {}
    state = meta.get('state') if meta.get('state') in ('recording', 'call-stopped', 'paused', 'saved', 'interrupted') else 'interrupted'
    if state == 'recording' and meta.get('origin') == 'browser' and stale(folder / 'session.json'):
        state = 'interrupted'
    voice = meta.get('voice') if meta.get('voice') in {f'voice.{ext}' for ext in VOICE_TYPES.values()} else None
    voice = voice if voice and (folder / voice).is_file() else None
    raw_kind = meta.get('kind')
    raw_origin = meta.get('origin')
    if raw_origin == 'wispr' or raw_kind in ('wispr-meeting', 'wispr-note'):
        kind = raw_kind if raw_kind in ('wispr-meeting', 'wispr-note') else 'wispr-meeting'
        origin = 'wispr'
    elif raw_kind == 'replay' and raw_origin != 'browser':
        kind, origin = 'replay', 'app'
    else:
        kind = 'call' if raw_kind == 'call' else ('voice' if raw_origin == 'browser' else 'window')
        origin = 'browser' if raw_origin == 'browser' else 'app'
    call_app = meta.get('callApp') if meta.get('callApp') in CALL_APPS else None
    has_video = recording.is_file() if kind not in ('call', 'wispr-meeting', 'wispr-note') else False
    has_call_audio = call_audio.is_file() or (kind == 'call' and recording.is_file())
    size = 0
    if recording.is_file():
        size = recording.stat().st_size
    elif call_audio.is_file():
        size = call_audio.stat().st_size
    text = lambda key: meta.get(key) if isinstance(meta.get(key), str) else None
    raw_title = meta.get('title')
    title = raw_title.strip()[:MAX_TITLE] or None if isinstance(raw_title, str) else None
    saved_review = review.read_review(folder)
    wispr_meta = meta.get('wispr') if isinstance(meta.get('wispr'), dict) else None
    summary = {
        'id': folder.name,
        'app': text('app') or 'Unknown app',
        'title': title,
        'windowTitle': text('windowTitle'),
        'startedAt': text('startedAt'),
        'endedAt': text('endedAt'),
        'state': state,
        'stopReason': text('stopReason'),
        'sources': {name: sources.get(name) is True for name in SOURCES},
        'origin': origin,
        'kind': kind,
        'callApp': call_app,
        'hasVideo': has_video,
        'hasVoice': bool(voice),
        'hasAudio': has_call_audio,
        'hasTranscript': has_transcript(folder / 'transcript.jsonl'),
        'reviewState': saved_review.get('state') if isinstance(saved_review, dict) else None,
        'runs': review.run_counts(saved_review),
        'hasReviewWork': bool(saved_review and (saved_review.get('launches') or saved_review.get('notes') or saved_review.get('revisions'))),
        'bytes': size,
        'consent': sanitize_consent(meta.get('consent')),
        'speakers': sanitize_speakers(meta.get('speakers')),
    }
    if kind == 'replay':
        summary['fps'] = meta['fps'] if type(meta.get('fps')) is int and 1 <= meta['fps'] <= 60 else 20
    if isinstance(meta.get('pausedAt'), str):
        summary['pausedAt'] = meta['pausedAt']
    if isinstance(meta.get('pauseReason'), str):
        summary['pauseReason'] = meta['pauseReason']
    if isinstance(meta.get('pausedSeconds'), (int, float)) and not isinstance(meta.get('pausedSeconds'), bool):
        summary['pausedSeconds'] = float(meta['pausedSeconds'])
    if isinstance(meta.get('elapsedSeconds'), (int, float)) and not isinstance(meta.get('elapsedSeconds'), bool):
        summary['elapsedSeconds'] = float(meta['elapsedSeconds'])
    if origin == 'wispr' and wispr_meta and isinstance(wispr_meta.get('key'), str):
        summary['wisprKey'] = wispr_meta['key']
        summary['wisprFetched'] = True
    return summary


def stale(path, now=None):
    try:
        return (now or time.time()) - path.stat().st_mtime > STALE_SECONDS
    except OSError:
        return True


def utc_now():
    return datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')


def new_session_id():
    return time.strftime('%Y%m%d-%H%M%S', time.gmtime()) + '-' + secrets.token_hex(3)


def normalize_embedding(vector):
    """Validate and unit-normalize a speaker embedding vector, or return None."""
    if not isinstance(vector, list) or not (EMBEDDING_MIN_DIM <= len(vector) <= EMBEDDING_MAX_DIM):
        return None
    cleaned = []
    norm_sq = 0.0
    for value in vector:
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            return None
        num = float(value)
        if not math.isfinite(num):
            return None
        cleaned.append(num)
        norm_sq += num * num
    if norm_sq <= 1e-12:
        return None
    norm = math.sqrt(norm_sq)
    return [value / norm for value in cleaned]


def cosine_similarity(a, b):
    if not a or not b or len(a) != len(b):
        return 0.0
    return sum(x * y for x, y in zip(a, b))


def match_voice_embedding(profiles, embedding, threshold=CLEAR_MATCH_THRESHOLD, margin=CLEAR_MATCH_MARGIN):
    """Return a clear voice match only when best similarity clears threshold and margin."""
    normalized = normalize_embedding(embedding)
    if normalized is None:
        return None
    scored = []
    for profile in profiles:
        vec = normalize_embedding(profile.get('embedding'))
        if vec is None or len(vec) != len(normalized):
            continue
        scored.append((cosine_similarity(normalized, vec), profile))
    if not scored:
        return {'matched': False, 'voiceId': None, 'label': None, 'score': 0.0, 'status': 'uncertain'}
    scored.sort(key=lambda item: item[0], reverse=True)
    best_score, best_profile = scored[0]
    second_score = scored[1][0] if len(scored) > 1 else -1.0
    clear = best_score >= threshold and (len(scored) == 1 or (best_score - second_score) >= margin)
    if clear:
        return {
            'matched': True,
            'voiceId': best_profile['id'],
            'label': best_profile['label'],
            'score': round(best_score, 4),
            'status': 'matched',
        }
    return {
        'matched': False,
        'voiceId': None,
        'label': None,
        'score': round(best_score, 4),
        'status': 'uncertain',
    }


def public_voice_profile(profile):
    return {
        'id': profile['id'],
        'label': profile['label'],
        'createdAt': profile.get('createdAt'),
        'updatedAt': profile.get('updatedAt'),
        'sampleCount': profile.get('sampleCount', 1),
        'backend': profile.get('backend') or 'local',
    }


class Service:
    def __init__(self, context):
        self.context = context
        self.here = Path(__file__).resolve().parent
        self._wispr_lock = threading.Lock()
        self._wispr = None
        cleanup_abandoned_temp_files(self.sessions_dir())

    def model_places(self, config):
        """The two default models a model upgrade can move."""
        settings = read_settings(config)
        analysis = read_analysis_settings(config)
        return [
            model_upgrades.place('ask-orc', 'Ask Orc', 'claude' if settings['askModel'].startswith('claude-') else 'codex',
                                 ('feedbackRecording',), settings, 'askModel'),
            model_upgrades.place('recording-analysis', 'Recording analysis', analysis['agent'],
                                 ('feedbackRecordingAnalysis',), analysis),
        ]

    def sessions_dir(self):
        return Path(self.context['config_dir']()) / 'feedback'

    def wispr(self):
        path = self.sessions_dir() / wispr_module.STATE_FILE
        with self._wispr_lock:
            if self._wispr is None or self._wispr.path != str(path):
                if self._wispr is not None:
                    self._wispr.close()
                self._wispr = wispr_module.WisprLink(
                    path,
                    read_secret=self.context.get('wispr_read_secret'),
                    save_secret=self.context.get('wispr_save_secret'),
                    delete_secret=self.context.get('wispr_delete_secret'),
                    opener=self.context.get('wispr_opener'),
                    connection=self.context.get('wispr_connection'),
                )
            return self._wispr

    def sign_ins(self):
        """What a run's step can wait for here (app-plugins/README.md)."""
        return [{'connection': 'wispr-flow', 'name': 'Wispr Flow', 'pages': ('Feedback recording', 'Plugins', 'Recordings'),
                 'signed_in': lambda: self.wispr().works()}]

    def allow_network(self):
        val = self.context.get('allow_network', False)
        return bool(val() if callable(val) else val)

    def is_preview(self):
        return bool(
            (self.context.get('is_preview') and self.context['is_preview']())
            or (self.context.get('is_demo') and self.context['is_demo']())
        )

    @staticmethod
    def wispr_redirect_uri(handler):
        return f'http://127.0.0.1:{handler.server.server_address[1]}{ROUTE}/wispr/callback'

    def wispr_status_dict(self, handler):
        can_manage = handler._secret_entry_local() if hasattr(handler, '_secret_entry_local') else False
        return self.wispr().status(
            can_manage=can_manage,
            allow_network=self.allow_network(),
            redirect_uri=self.wispr_redirect_uri(handler),
        )

    def profiles_path(self):
        return self.sessions_dir() / VOICE_PROFILES_FILE

    def load_profiles(self):
        raw = read_json(self.profiles_path()) or {}
        items = raw.get('profiles') if isinstance(raw.get('profiles'), list) else []
        cleaned = []
        for entry in items:
            if not isinstance(entry, dict):
                continue
            vid = entry.get('id')
            label = entry.get('label')
            vec = normalize_embedding(entry.get('embedding'))
            if not isinstance(vid, str) or not VOICE_ID_RE.match(vid) or not isinstance(label, str) or not label.strip() or vec is None:
                continue
            cleaned.append({
                'id': vid,
                'label': label.strip()[:80],
                'embedding': vec,
                'createdAt': entry.get('createdAt') if isinstance(entry.get('createdAt'), str) else None,
                'updatedAt': entry.get('updatedAt') if isinstance(entry.get('updatedAt'), str) else None,
                'sampleCount': int(entry.get('sampleCount')) if isinstance(entry.get('sampleCount'), int) and entry['sampleCount'] > 0 else 1,
                'backend': entry.get('backend') if entry.get('backend') in ('fluidaudio', 'local') else 'local',
            })
        return cleaned

    def save_profiles(self, profiles):
        write_json(self.profiles_path(), {'version': 1, 'profiles': profiles}, mode=0o600)

    def load_session_transcript(self, folder, summary):
        meta = read_json(folder / 'session.json') or {}
        app_path = folder / APP_TRANSCRIPT_FILE
        meta_path = folder / APP_TRANSCRIPT_META_FILE
        app_state = None
        if _is_split_window_meta(meta) and summary.get('state') in ('saved', 'interrupted'):
            if app_path.is_file():
                app_state = 'ready'
            else:
                saved_meta = read_json(meta_path)
                if isinstance(saved_meta, dict) and saved_meta.get('status') in ('ready', 'unavailable', 'failed'):
                    app_state = saved_meta['status']
                else:
                    app_state = self._maybe_start_app_backfill(folder, meta)
        return read_display_transcript(folder, meta), app_state

    def _maybe_start_app_backfill(self, folder, meta):
        media = review.video_path(folder)
        if not media.is_file():
            return 'unavailable'
        custom = self.context.get('feedback_transcribe_app_audio')
        key = str(folder)
        with _backfill_lock:
            if key in _backfill_active:
                return 'transcribing'
            _backfill_active.add(key)

        def worker():
            try:
                streams = probe_audio_tracks(media)
                track_index = select_app_audio_track_index(streams)
                if track_index is None:
                    write_json(folder / APP_TRANSCRIPT_META_FILE, {
                        'status': 'unavailable',
                        'reason': 'mixed-or-single-track',
                        'checkedAt': utc_now(),
                    })
                    return
                if callable(custom):
                    try:
                        rows = custom(folder=folder, media_path=media, track_index=track_index, meta=meta)
                        clean_rows = []
                        for idx, row in enumerate(rows or ()):
                            if not isinstance(row, dict) or not isinstance(row.get('text'), str) or not row['text'].strip():
                                continue
                            start = row.get('start')
                            if not isinstance(start, (int, float)) or isinstance(start, bool):
                                continue
                            end = row.get('end')
                            end_val = float(end) if isinstance(end, (int, float)) and not isinstance(end, bool) else float(start)
                            clean_rows.append({
                                'id': str(row.get('id') or f'app-{idx + 1}'),
                                'start': max(0.0, float(start)),
                                'end': max(float(start), end_val),
                                'text': row['text'].strip()[:LINE_LIMIT],
                                'speaker': 'computer',
                                'speakerLabel': 'Computer',
                                'matchStatus': 'manual',
                                'channel': 'app',
                            })
                        write_transcript(folder / APP_TRANSCRIPT_FILE, clean_rows)
                        write_json(folder / APP_TRANSCRIPT_META_FILE, {
                            'status': 'ready',
                            'trackIndex': track_index,
                            'checkedAt': utc_now(),
                        })
                    except Exception as exc:
                        write_json(folder / APP_TRANSCRIPT_META_FILE, {
                            'status': 'failed',
                            'reason': str(exc)[:240],
                            'checkedAt': utc_now(),
                        })
                    return
                status, reason = _run_local_app_audio_transcription(folder, media, track_index)
                payload = {'status': status, 'trackIndex': track_index, 'checkedAt': utc_now()}
                if reason:
                    payload['reason'] = reason
                write_json(folder / APP_TRANSCRIPT_META_FILE, payload)
            finally:
                with _backfill_lock:
                    _backfill_active.discard(key)

        thread = threading.Thread(target=worker, daemon=True)
        thread.start()
        return 'transcribing'

    def _cached_media_streams(self, media_path):
        if not media_path or not media_path.is_file():
            return {'videoStart': None, 'audio': []}
        try:
            stat = media_path.stat()
        except OSError:
            return {'videoStart': None, 'audio': []}
        key = (str(media_path), stat.st_mtime_ns, stat.st_size)
        with _probe_lock:
            cached = _probe_cache.get(key)
        if cached is not None:
            return cached
        probed = probe_media_streams(media_path)
        with _probe_lock:
            if len(_probe_cache) > 128:
                _probe_cache.clear()
            _probe_cache[key] = probed
        return probed

    def has_separate_audio(self, folder, meta, summary):
        if not _is_split_window_meta(meta):
            return False
        if not summary.get('hasVideo') or summary.get('state') not in ('saved', 'interrupted'):
            return False
        if not shutil.which('ffmpeg'):
            return False
        media = review.video_path(folder)
        probed = self._cached_media_streams(media)
        return split_audio_track_indices(probed['audio']) is not None

    def ensure_audio_tracks(self, folder):
        meta = read_json(folder / 'session.json') or {}
        summary = session_summary(folder)
        if not summary or not _is_split_window_meta(meta):
            return None
        if not summary.get('hasVideo') or summary.get('state') not in ('saved', 'interrupted'):
            return None
        ffmpeg = shutil.which('ffmpeg')
        if not ffmpeg:
            return None
        media = review.video_path(folder)
        if not media.is_file():
            return None
        try:
            stat = media.stat()
        except OSError:
            return None
        cache_dir = folder / AUDIO_TRACKS_DIR
        meta_path = cache_dir / 'meta.json'
        mic_path = cache_dir / 'mic.m4a'
        app_path = cache_dir / 'app.m4a'
        with _track_lock(folder):
            cached = read_json(meta_path)
            if (cached and cached.get('mtimeNs') == stat.st_mtime_ns and cached.get('size') == stat.st_size
                    and mic_path.is_file() and app_path.is_file()):
                return {'mic': mic_path, 'app': app_path}
            probed = probe_media_streams(media)
            indices = split_audio_track_indices(probed['audio'])
            if indices is None:
                return None
            video_start = probed.get('videoStart')
            audio_streams = probed['audio']
            if video_start is None:
                starts = [_parse_start_time(s.get('start_time')) for s in audio_streams]
                ref_start = min(starts) if starts else 0.0
            else:
                ref_start = video_start
            app_stream = audio_streams[indices['app']]
            mic_stream = audio_streams[indices['mic']]
            app_offset = _parse_start_time(app_stream.get('start_time')) - ref_start
            mic_offset = _parse_start_time(mic_stream.get('start_time')) - ref_start
            app_ok = _extract_single_audio_track(
                ffmpeg, media, indices['app'], app_stream.get('channels'), app_offset, app_path)
            mic_ok = app_ok and _extract_single_audio_track(
                ffmpeg, media, indices['mic'], mic_stream.get('channels'), mic_offset, mic_path)
            if not (app_ok and mic_ok):
                app_path.unlink(missing_ok=True)
                mic_path.unlink(missing_ok=True)
                meta_path.unlink(missing_ok=True)
                return None
            write_json(meta_path, {
                'mtimeNs': stat.st_mtime_ns,
                'size': stat.st_size,
                'appIndex': indices['app'],
                'micIndex': indices['mic'],
                'appOffset': round(app_offset, 4),
                'micOffset': round(mic_offset, 4),
            })
            return {'mic': mic_path, 'app': app_path}

    def session_folder(self, session_id):
        if not SESSION_ID.match(session_id or ''):
            return None
        folder = self.sessions_dir() / session_id
        return folder if folder.is_dir() else None

    def list_sessions(self, *, refresh_wispr=True):
        root = self.sessions_dir()
        local = []
        if root.is_dir():
            for folder in root.iterdir():
                if folder.is_dir() and SESSION_ID.match(folder.name):
                    summary = session_summary(folder)
                    if summary is not None:
                        local.append(summary)
        wispr_client = self.wispr()
        hidden_keys = wispr_client.hidden_keys()
        visible_local = [
            item for item in local
            if not (item.get('origin') == 'wispr' and item.get('wisprKey') in hidden_keys)
        ]
        existing_ids = {item['id'] for item in local}
        combined = list(visible_local)
        if wispr_client.connected():
            if refresh_wispr:
                try:
                    wispr_client.sync_index(force=False, allow_network=self.allow_network())
                except wispr_module.WisprError:
                    pass
            for entry in wispr_client.visible_index_items(existing_ids):
                combined.append({
                    'id': entry['key'],
                    'app': 'Wispr Flow',
                    'title': entry.get('title') or ('Untitled note' if entry.get('kind') == 'note' else 'Untitled meeting'),
                    'windowTitle': None,
                    'startedAt': entry.get('startedAt') or None,
                    'endedAt': None,
                    'state': 'saved',
                    'stopReason': 'stopped',
                    'sources': {'video': False, 'appAudio': False, 'mic': True},
                    'origin': 'wispr',
                    'kind': 'wispr-note' if entry.get('kind') == 'note' else 'wispr-meeting',
                    'wisprKey': entry['key'],
                    'wisprFetched': False,
                    'hasVideo': False,
                    'hasVoice': False,
                    'hasAudio': False,
                    'hasTranscript': True,
                    'reviewState': None,
                    'hasReviewWork': False,
                    'bytes': 0,
                    'consent': None,
                    'speakers': {},
                })
        # Newest first, compared in UTC since local recordings keep their
        # offset. Anything without a start time goes last.
        def newest_first(item):
            started = wispr_module.utc_iso(item.get('startedAt')) or ''
            return (bool(started), started, item['id'])
        return sorted(combined, key=newest_first, reverse=True)

    def handle(self, handler, method, path):
        if path != ROUTE and not path.startswith(ROUTE + '/'):
            return False
        rest = path[len(ROUTE):].strip('/')
        parts = rest.split('/') if rest else []
        if parts == ['settings']:
            return self.settings(handler, method)
        if parts == ['call-settings']:
            return self.call_settings(handler, method)
        if parts == ['analysis-settings']:
            return self.analysis_settings(handler, method)
        if parts == ['voices']:
            return self.voices(handler, method)
        if parts == ['voices', 'match'] and method == 'POST':
            return self.match_voice(handler)
        if len(parts) == 3 and parts[0] == 'voices' and parts[2] == 'forget' and method == 'POST':
            return self.forget_voice(handler, parts[1])
        if parts == ['options'] and method == 'GET':
            return self.options(handler)
        if parts == ['ask'] and method == 'POST':
            return self.ask(handler)
        if len(parts) == 1 and parts[0] in BADGE_FILES and method == 'GET':
            return self.badge_file(handler, parts[0])
        if parts == ['wispr'] and method == 'GET':
            return self.respond(handler, {'wispr': self.wispr_status_dict(handler)})
        if parts == ['wispr', 'connect'] and method == 'POST':
            return self.wispr_connect(handler)
        if parts == ['wispr', 'callback'] and method == 'GET':
            return self.wispr_callback(handler)
        if parts == ['wispr', 'disconnect'] and method == 'POST':
            return self.wispr_disconnect(handler)
        if parts == ['wispr', 'refresh'] and method == 'POST':
            return self.wispr_refresh(handler)
        if parts == ['wispr', 'hidden'] and method == 'GET':
            return self.respond(handler, {'items': self.wispr().hidden_items(), 'wispr': self.wispr_status_dict(handler)})
        if parts == ['wispr', 'hide'] and method == 'POST':
            return self.wispr_hide(handler)
        if parts == ['sessions'] and method == 'GET':
            return self.respond(handler, {
                'sessions': self.list_sessions(refresh_wispr=False),
                'wispr': self.wispr_status_dict(handler),
            })
        if parts == ['voice'] and method == 'POST':
            return self.start_voice(handler)
        if len(parts) >= 2 and parts[0] == 'sessions':
            session_key = parts[1]
            if len(parts) == 2 and method == 'GET' and wispr_module.WISPR_KEY_RE.fullmatch(session_key):
                try:
                    resolved_id = self.wispr().materialize_item(
                        session_key, self.sessions_dir(), allow_network=self.allow_network())
                except wispr_module.NotSignedIn as error:
                    handler.json_error(401, str(error))
                    return True
                except wispr_module.WisprError as error:
                    code = 404 if 'no longer' in str(error).lower() or 'no such' in str(error).lower() else 502
                    handler.json_error(code, str(error))
                    return True
                session_key = resolved_id
            folder = self.session_folder(session_key)
            if folder is None:
                handler.json_error(404, 'No such recording')
                return True
            if len(parts) == 2 and method == 'GET':
                summary = session_summary(folder)
                if summary is None:
                    handler.json_error(404, 'No such recording')
                    return True
                saved_review = review.read_review(folder)
                if saved_review:
                    saved_review = review.enrich_launches(saved_review, self.context)
                transcript_lines, app_state = self.load_session_transcript(folder, summary)
                meta = read_json(folder / 'session.json') or {}
                payload = {
                    **summary,
                    'hasSeparateAudio': self.has_separate_audio(folder, meta, summary),
                    'transcript': transcript_lines,
                    'review': saved_review,
                }
                if app_state:
                    payload['appTranscriptState'] = app_state
                return self.respond(handler, payload)
            if parts[2:] == ['review'] and method == 'GET':
                return self.respond(handler, {'review': review.enrich_launches(review.read_review(folder), self.context)})
            if parts[2:] == ['wispr-match'] and method == 'GET':
                return self.wispr_match(handler, folder)
            actions = {'summarize': self.summarize, 'review': self.update_review_route,
                       'start': self.start_runs_route, 'start-group': self.start_group_route,
                       'queue': self.queue_runs_route, 'queue-group': self.queue_group_route,
                       'comments': self.replay_comment,
                       'revise': self.revise, 'plan-chat': self.plan_chat, 'delete': self.delete,
                       'rename': self.rename, 'open': self.open_media, 'reveal': self.reveal_media}
            if len(parts) == 3 and parts[2] in actions and method == 'POST':
                lock = review.review_lock(folder)
                if not lock.acquire(timeout=review.LOCK_WAIT_SECONDS):
                    handler.json_error(409, 'Orc is updating this recording. Try again shortly.')
                    return True
                try:
                    return actions[parts[2]](handler, folder)
                finally:
                    lock.release()
            if parts[2:] == ['recording.mp4'] and method == 'GET':
                return self.stream(handler, folder / 'recording.mp4', 'video/mp4')
            if parts[2:] == ['recording.mov'] and method == 'GET':
                path = review.video_path(folder)
                return self.stream(handler, path, 'video/mp4' if path.suffix == '.mp4' else 'video/quicktime')
            if len(parts) == 4 and parts[2] == 'audio-track' and parts[3] in AUDIO_TRACK_NAMES and method == 'GET':
                return self.stream_audio_track(handler, folder, parts[3])
            if parts[2:] == ['call-audio'] and method == 'GET':
                return self.stream_call_audio(handler, folder)
            if parts[2:] == ['voice'] and method == 'GET':
                return self.stream_voice(handler, folder)
            if len(parts) == 4 and parts[2] == 'voice' and method == 'POST':
                return self.voice_step(handler, folder, parts[3])
            if parts[2:] == ['speakers'] and method == 'POST':
                return self.update_speaker(handler, folder)
            if len(parts) == 4 and parts[2] == 'transcript' and method == 'POST':
                return self.edit_transcript_line(handler, folder, parts[3])
            if parts[2:] == ['consent'] and method == 'POST':
                return self.update_consent(handler, folder)
            if parts[2:] == ['excerpts'] and method == 'GET':
                return self.excerpts(handler, folder)
        handler.json_error(404, 'Unknown feedback recording route')
        return True

    def settings(self, handler, method):
        if method == 'GET':
            return self.respond(handler, {'settings': read_settings(self.context['read_config']()[0])})
        if method != 'POST':
            handler.json_error(405, 'GET or POST')
            return True
        data = handler.read_json_object(4096)
        if data is None:
            handler.json_error(400, 'expected a JSON object')
            return True
        problem = settings_error(data)
        if problem:
            handler.json_error(400, problem)
            return True
        if self.context['read_config']()[1]:
            handler.json_error(409, 'config.json has a syntax error on disk — refusing to overwrite; fix it by hand and retry')
            return True
        current = read_settings(self.context['read_config']()[0])
        saved = {
            'sources': {name: data['sources'][name] for name in SOURCES},
            'micDeviceId': data.get('micDeviceId'),
            'suggestOnStop': data['suggestOnStop'] if 'suggestOnStop' in data else current['suggestOnStop'],
            'askModel': data['askModel'] if 'askModel' in data else current['askModel'],
        }

        def write(config):
            config['feedbackRecording'] = saved
            return config

        try:
            self.context['update_config'](write)
        except OSError as error:
            handler.json_error(409 if 'syntax error' in str(error) else 500, str(error))
            return True
        return self.respond(handler, {'settings': read_settings(self.context['read_config']()[0])})

    def call_settings(self, handler, method):
        if method == 'GET':
            return self.respond(handler, {'callSettings': read_call_settings(self.context['read_config']()[0])})
        if method != 'POST':
            handler.json_error(405, 'GET or POST')
            return True
        data = handler.read_json_object(2048)
        if data is None or not isinstance(data.get('acknowledged'), bool):
            handler.json_error(400, 'acknowledged must be true or false')
            return True
        if self.context['read_config']()[1]:
            handler.json_error(409, 'config.json has a syntax error on disk — refusing to overwrite; fix it by hand and retry')
            return True
        acknowledged = data['acknowledged']
        saved = {
            'acknowledged': acknowledged,
            'acknowledgedAt': utc_now() if acknowledged else None,
        }

        def write(config):
            config['feedbackRecordingCall'] = saved
            return config

        try:
            self.context['update_config'](write)
        except OSError as error:
            handler.json_error(409 if 'syntax error' in str(error) else 500, str(error))
            return True
        return self.respond(handler, {'callSettings': read_call_settings(self.context['read_config']()[0])})

    def analysis_settings(self, handler, method):
        if method == 'GET':
            return self.respond(handler, {'analysisSettings': read_analysis_settings(self.context['read_config']()[0])})
        if method != 'POST':
            handler.json_error(405, 'GET or POST')
            return True
        data = handler.read_json_object(2048)
        if data is None:
            handler.json_error(400, 'expected a JSON object')
            return True
        problem = analysis_settings_error(data)
        if problem:
            handler.json_error(400, problem)
            return True
        if self.context['read_config']()[1]:
            handler.json_error(409, 'config.json has a syntax error on disk — refusing to overwrite; fix it by hand and retry')
            return True
        current = read_analysis_settings(self.context['read_config']()[0])
        saved = review.normalize_analysis_launch(data, current)

        def write(config):
            config['feedbackRecordingAnalysis'] = saved
            return config

        try:
            self.context['update_config'](write)
        except OSError as error:
            handler.json_error(409 if 'syntax error' in str(error) else 500, str(error))
            return True
        return self.respond(handler, {'analysisSettings': read_analysis_settings(self.context['read_config']()[0])})

    def voices(self, handler, method):
        if method == 'GET':
            profiles = self.load_profiles()
            return self.respond(handler, {'voices': [public_voice_profile(p) for p in profiles]})
        if method != 'POST':
            handler.json_error(405, 'GET or POST')
            return True
        data = handler.read_json_object(128 * 1024)
        if data is None:
            handler.json_error(400, 'expected a JSON object')
            return True
        if data.get('consentConfirmed') is not True:
            handler.json_error(400, 'Saving a voice profile requires that speaker’s permission.')
            return True
        label = data.get('label')
        if not isinstance(label, str) or not label.strip():
            handler.json_error(400, 'label is required')
            return True
        label = label.strip()[:80]
        session_id = data.get('sessionId')
        speaker_key = data.get('speakerKey')
        embedding = data.get('embedding')
        session_folder = self.session_folder(session_id) if isinstance(session_id, str) else None
        if embedding is None and session_folder and isinstance(speaker_key, str) and SPEAKER_KEY.match(speaker_key):
            emb_map = read_json(session_folder / 'speaker-embeddings.json') or {}
            embedding = emb_map.get(speaker_key)
        normalized = normalize_embedding(embedding)
        if normalized is None:
            handler.json_error(400, 'valid voice embedding is required')
            return True

        backend = data.get('backend') if data.get('backend') in ('fluidaudio', 'local') else 'local'
        profiles = self.load_profiles()
        now = utc_now()
        target_id = data.get('voiceId') if isinstance(data.get('voiceId'), str) and VOICE_ID_RE.match(data['voiceId']) else None
        existing = next((p for p in profiles if (target_id and p['id'] == target_id) or p['label'].lower() == label.lower()), None)
        if existing is not None:
            count = existing['sampleCount']
            if len(existing['embedding']) == len(normalized):
                blended = [((a * count) + b) for a, b in zip(existing['embedding'], normalized)]
                normalized = normalize_embedding(blended) or normalized
            existing.update({
                'label': label,
                'embedding': normalized,
                'updatedAt': now,
                'sampleCount': count + 1,
                'backend': backend,
            })
            saved_profile = existing
        else:
            saved_profile = {
                'id': target_id or ('voice-' + secrets.token_hex(4)),
                'label': label,
                'embedding': normalized,
                'createdAt': now,
                'updatedAt': now,
                'sampleCount': 1,
                'backend': backend,
            }
            profiles.append(saved_profile)
        self.save_profiles(profiles)

        if session_folder and isinstance(speaker_key, str) and SPEAKER_KEY.match(speaker_key):
            meta = read_json(session_folder / 'session.json')
            if meta is not None:
                speakers = meta.get('speakers') if isinstance(meta.get('speakers'), dict) else {}
                entry = speakers.get(speaker_key) if isinstance(speakers.get(speaker_key), dict) else {}
                speakers[speaker_key] = {
                    **entry,
                    'key': speaker_key,
                    'label': label,
                    'source': entry.get('source') or 'manual',
                    'voiceId': saved_profile['id'],
                    'voiceConsent': True,
                }
                meta['speakers'] = speakers
                write_json(session_folder / 'session.json', meta)

        return self.respond(handler, {'voice': public_voice_profile(saved_profile)})

    def match_voice(self, handler):
        data = handler.read_json_object(64 * 1024)
        if data is None:
            handler.json_error(400, 'expected a JSON object')
            return True
        threshold = data.get('threshold')
        if threshold is not None and (isinstance(threshold, bool) or not isinstance(threshold, (int, float))):
            handler.json_error(400, 'threshold must be a number')
            return True
        result = match_voice_embedding(
            self.load_profiles(),
            data.get('embedding'),
            threshold=float(threshold) if threshold is not None else CLEAR_MATCH_THRESHOLD,
        )
        if result is None:
            handler.json_error(400, 'valid voice embedding is required')
            return True
        return self.respond(handler, result)

    def forget_voice(self, handler, voice_id):
        if not VOICE_ID_RE.match(voice_id or ''):
            handler.json_error(404, 'No such voice profile')
            return True
        profiles = self.load_profiles()
        target = next((p for p in profiles if p['id'] == voice_id), None)
        if target is None:
            handler.json_error(404, 'No such voice profile')
            return True
        remaining = [p for p in profiles if p['id'] != voice_id]
        self.save_profiles(remaining)
        # Never touch any saved session folder or transcript.jsonl: past labels stay intact.
        return self.respond(handler, {'forgotten': voice_id, 'label': target['label']})

    def update_speaker(self, handler, folder):
        data = handler.read_json_object(128 * 1024)
        if data is None:
            handler.json_error(400, 'expected a JSON object')
            return True
        speaker_key = data.get('speakerKey')
        if not isinstance(speaker_key, str) or not SPEAKER_KEY.match(speaker_key):
            handler.json_error(400, 'valid speakerKey is required')
            return True
        meta = read_json(folder / 'session.json')
        if meta is None:
            handler.json_error(404, 'No such recording')
            return True
        speakers = meta.get('speakers') if isinstance(meta.get('speakers'), dict) else {}
        existing = speakers.get(speaker_key) if isinstance(speakers.get(speaker_key), dict) else {}
        match_num = re.fullmatch(r'speaker-(\d+)', speaker_key)
        number = existing.get('number') if isinstance(existing.get('number'), int) else (int(match_num.group(1)) if match_num else None)

        raw_label = data.get('label')
        if raw_label is None or (isinstance(raw_label, str) and not raw_label.strip()):
            label = default_speaker_label(speaker_key, number)
            source = 'you' if speaker_key == 'you' else 'numbered'
        elif isinstance(raw_label, str):
            label = raw_label.strip()[:80]
            source = 'you' if speaker_key == 'you' and label.lower() == 'you' else 'manual'
        else:
            handler.json_error(400, 'label must be a string or null')
            return True

        voice_consent = data.get('voiceConsent')
        if voice_consent is not None and not isinstance(voice_consent, bool):
            handler.json_error(400, 'voiceConsent must be true or false')
            return True
        save_profile = data.get('saveVoiceProfile') is True
        if save_profile and voice_consent is not True:
            handler.json_error(400, 'Saving a voice profile requires that speaker’s permission.')
            return True

        voice_id = existing.get('voiceId') if isinstance(existing.get('voiceId'), str) else None
        saved_voice = None
        if save_profile:
            embedding = data.get('embedding')
            if embedding is None:
                emb_map = read_json(folder / 'speaker-embeddings.json') or {}
                embedding = emb_map.get(speaker_key)
            normalized = normalize_embedding(embedding)
            if normalized is None:
                handler.json_error(400, 'No voice sample is available for this speaker yet.')
                return True
            backend = data.get('backend') if data.get('backend') in ('fluidaudio', 'local') else 'local'
            profiles = self.load_profiles()
            now = utc_now()
            profile = next((p for p in profiles if (voice_id and p['id'] == voice_id) or p['label'].lower() == label.lower()), None)
            if profile is not None:
                count = profile['sampleCount']
                if len(profile['embedding']) == len(normalized):
                    blended = [((a * count) + b) for a, b in zip(profile['embedding'], normalized)]
                    normalized = normalize_embedding(blended) or normalized
                profile.update({'label': label, 'embedding': normalized, 'updatedAt': now, 'sampleCount': count + 1, 'backend': backend})
            else:
                profile = {
                    'id': 'voice-' + secrets.token_hex(4),
                    'label': label,
                    'embedding': normalized,
                    'createdAt': now,
                    'updatedAt': now,
                    'sampleCount': 1,
                    'backend': backend,
                }
                profiles.append(profile)
            self.save_profiles(profiles)
            voice_id = profile['id']
            saved_voice = public_voice_profile(profile)

        updated_speaker = {
            'key': speaker_key,
            'number': number,
            'label': label,
            'source': source,
            'voiceId': voice_id,
            'voiceConsent': voice_consent if isinstance(voice_consent, bool) else (existing.get('voiceConsent') is True),
        }
        speakers[speaker_key] = updated_speaker
        meta['speakers'] = speakers
        write_json(folder / 'session.json', meta)
        payload = {'speaker': updated_speaker, 'speakers': sanitize_speakers(speakers)}
        if saved_voice is not None:
            payload['voice'] = saved_voice
        return self.respond(handler, payload)

    def replay_comment(self, handler, folder):
        summary = session_summary(folder)
        if not summary or summary['kind'] != 'replay' or summary['state'] != 'saved':
            handler.json_error(409, 'Choose a saved replay first.')
            return True
        data = handler.read_json_object(32 * 1024) or {}
        path = folder / 'transcript.jsonl'
        lines = read_transcript(path)
        if data.get('remove') is True:
            kept = [line for line in lines if line['id'] != data.get('id')]
            if len(kept) == len(lines):
                handler.json_error(404, 'No such comment.')
                return True
            lines = kept
        else:
            start, text = data.get('start'), data.get('text')
            if (type(start) not in (int, float) or not 0 <= start < summary.get('elapsedSeconds', 0)
                    or not isinstance(text, str) or not 0 < len(text.strip()) <= LINE_LIMIT):
                handler.json_error(400, 'Choose a frame and enter a comment of up to 4,000 characters.')
                return True
            lines.append({'id': secrets.token_hex(8), 'start': start, 'end': start, 'speaker': 'you', 'text': text.strip()})
            lines.sort(key=lambda line: line['start'])
        write_transcript(path, lines)
        return self.respond(handler, {'transcript': lines})

    def edit_transcript_line(self, handler, folder, line_id):
        data = handler.read_json_object(16 * 1024)
        if data is None:
            handler.json_error(400, 'expected a JSON object')
            return True
        if 'text' not in data and 'speaker' not in data:
            handler.json_error(400, 'text or speaker is required')
            return True
        if 'text' in data and (not isinstance(data['text'], str) or not data['text'].strip()):
            handler.json_error(400, 'text must be a non-empty string')
            return True
        if 'speaker' in data and (not isinstance(data['speaker'], str) or not SPEAKER_KEY.match(data['speaker'])):
            handler.json_error(400, 'valid speaker is required')
            return True

        transcript_path = folder / 'transcript.jsonl'
        lines = read_transcript(transcript_path)
        target = next((line for line in lines if line['id'] == str(line_id)), None)
        if target is None:
            handler.json_error(404, 'No such transcript line')
            return True
        if 'text' in data:
            target['text'] = data['text'].strip()[:LINE_LIMIT]
        if 'speaker' in data:
            target['speaker'] = data['speaker']
            meta = read_json(folder / 'session.json') or {}
            speakers = sanitize_speakers(meta.get('speakers'))
            if target['speaker'] in speakers:
                target['speakerLabel'] = speakers[target['speaker']]['label']
            else:
                target.pop('speakerLabel', None)
            target['matchStatus'] = 'manual'
        target['edited'] = True
        write_transcript(transcript_path, lines)
        return self.respond(handler, {'line': target, 'transcript': lines})

    def update_consent(self, handler, folder):
        data = handler.read_json_object(4096)
        if data is None:
            handler.json_error(400, 'expected a JSON object')
            return True
        meta = read_json(folder / 'session.json')
        if meta is None:
            handler.json_error(404, 'No such recording')
            return True
        consent = sanitize_consent(meta.get('consent')) or {
            'recordingAgreed': False,
            'sharingAgreed': False,
            'suggestOnStop': False,
            'askAgreed': False,
            'agreedAt': None,
            'stoppedCallAudioAt': None,
            'continuedMicOnly': False,
        }
        if data.get('stopCallAudio') is True:
            consent['stoppedCallAudioAt'] = utc_now()
            consent['suggestOnStop'] = False
            consent['sharingAgreed'] = False
            consent['askAgreed'] = False
        if 'askAgreed' in data:
            if not isinstance(data['askAgreed'], bool):
                handler.json_error(400, 'askAgreed must be true or false')
                return True
            if data['askAgreed'] is True and consent.get('stoppedCallAudioAt') and data.get('freshAgreement') is not True:
                handler.json_error(409, 'Call audio was stopped. Confirm fresh agreement to share lines.')
                return True
            consent['askAgreed'] = data['askAgreed']
        if 'suggestOnStop' in data:
            if not isinstance(data['suggestOnStop'], bool):
                handler.json_error(400, 'suggestOnStop must be true or false')
                return True
            if data['suggestOnStop'] is True and consent.get('stoppedCallAudioAt'):
                handler.json_error(409, 'Call audio was stopped; automatic sharing stays off.')
                return True
            consent['suggestOnStop'] = data['suggestOnStop']
        if data.get('continuedMicOnly') is True:
            consent['continuedMicOnly'] = True
        meta['consent'] = consent
        write_json(folder / 'session.json', meta)
        return self.respond(handler, {'consent': consent})

    def excerpts(self, handler, folder):
        query = urllib.parse.parse_qs(urllib.parse.urlparse(handler.path).query)
        purpose = (query.get('purpose') or [''])[0]
        if purpose not in ('finish', 'ask'):
            handler.json_error(400, 'purpose must be finish or ask')
            return True
        meta = read_json(folder / 'session.json')
        if meta is None:
            handler.json_error(404, 'No such recording')
            return True
        consent = sanitize_consent(meta.get('consent')) or {}
        if purpose == 'finish' and (not consent.get('sharingAgreed') or consent.get('stoppedCallAudioAt')):
            handler.json_error(403, 'Everyone on the call must agree before sharing excerpts.')
            return True
        if purpose == 'ask' and not consent.get('askAgreed'):
            handler.json_error(403, 'Everyone on the call must agree to share lines with Ask.')
            return True
        lines = [line for line in read_transcript(folder / 'transcript.jsonl') if not is_computer_line(line)]
        # Speaker labels, voice IDs, and match statuses never leave this Mac.
        stripped = [{'id': line['id'], 'start': line['start'], 'end': line['end'], 'text': line['text']} for line in lines]
        return self.respond(handler, {'excerpts': stripped})

    def options(self, handler):
        config = self.context['read_config']()[0]
        return self.respond(handler, {
            'projects': review.configured_projects(config, self.context),
            'askModels': review.offered_models(self.context),
            'computers': review.linked_computers(self.context),
        })

    def wispr_match(self, handler, folder):
        summary = session_summary(folder)
        if summary is None:
            handler.json_error(404, 'No such recording')
            return True
        if (summary['state'] != 'saved' or summary['kind'] not in ('window', 'voice')
                or not summary['sources']['mic']):
            return self.respond(handler, {'status': 'none'})
        if not handler._secret_entry_local():
            return self.respond(handler, {'status': 'unavailable'})
        if not self.wispr().connected():
            return self.respond(handler, {'status': 'disconnected'})
        if self.is_preview() or not self.allow_network():
            return self.respond(handler, {'status': 'unavailable'})
        try:
            return self.respond(handler, self.wispr().match_status(summary))
        except (wispr_module.WisprError, OSError, ValueError, TypeError, KeyError, AttributeError, OverflowError):
            return self.respond(handler, {'status': 'unavailable'})

    def wispr_passages(self, summary, transcript):
        if (summary['state'] != 'saved' or summary['kind'] not in ('window', 'voice')
                or not summary['sources']['mic'] or self.is_preview() or not self.allow_network()):
            return []
        try:
            return self.wispr().feedback_passages(summary, transcript)
        except (wispr_module.WisprError, OSError, ValueError, TypeError, KeyError, AttributeError, OverflowError):
            # A failed lookup or malformed remote response must not block local review.
            return []

    def summarize(self, handler, folder):
        summary = session_summary(folder)
        if summary is None:
            handler.json_error(404, 'No such recording')
            return True
        data = handler.read_json_object(8192) or {}
        transcript = [line for line in read_transcript(folder / 'transcript.jsonl') if not is_computer_line(line)]
        if summary['kind'] == 'replay' and (data.get('automatic') or data.get('shareReplay') is not True):
            handler.json_error(403, 'Choose Analyze feedback to share replay comments and frames.')
            return True
        if summary.get('kind') == 'call':
            consent = summary.get('consent') or {}
            if data.get('automatic') is True and (consent.get('stoppedCallAudioAt') or not consent.get('sharingAgreed')):
                handler.json_error(403, 'Automatic sharing is off for this call.')
                return True
            # Speaker labels stay strictly local on this computer.
            transcript = [
                {'id': row['id'], 'start': row['start'], 'end': row['end'], 'text': row['text']}
                for row in transcript
            ]
        analysis_launch = data.get('analysisLaunch')
        if analysis_launch is not None and not isinstance(analysis_launch, dict):
            handler.json_error(400, 'analysisLaunch must be an object')
            return True
        result, error = review.summarize_session(
            folder, summary, transcript, self.context,
            project=data.get('project'),
            default_launch=data.get('defaultLaunch'),
            default_computer=data.get('defaultComputer'),
            analysis_launch=analysis_launch,
            wispr_lookup=self.wispr_passages if handler._secret_entry_local() else None,
        )
        if error:
            handler.json_error(error[0], error[1])
            return True
        return self.respond(handler, {'review': review.enrich_launches(result, self.context)})

    def update_review_route(self, handler, folder):
        data = handler.read_json_object(256 * 1024)
        if data is None:
            handler.json_error(400, 'expected a JSON object')
            return True
        return self.review_response(handler, review.update_review(folder, data, self.context))

    def plan_chat(self, handler, folder):
        data = handler.read_json_object(32 * 1024) or {}
        return self.review_response(handler, review.plan_chat(folder, data.get('message'), self.context))

    # A message sent with queued notes goes to plan chat once the notes are in.
    # If that reply fails the revision stays, and the message comes back as an error.
    def revise(self, handler, folder):
        data = handler.read_json_object(32 * 1024) or {}
        message = data.get('message')
        revised, error = review.revise_review(folder, self.context)
        if error or not isinstance(message, str) or not message.strip():
            return self.review_response(handler, (revised, error))
        chatted, chat_error = review.plan_chat(folder, message, self.context)
        body = {'review': review.enrich_launches(chatted or revised, self.context)}
        if chat_error:
            body['chatError'] = chat_error[1]
        return self.respond(handler, body)

    def review_response(self, handler, outcome):
        result, error = outcome
        if error:
            handler.json_error(*error)
            return True
        return self.respond(handler, {'review': review.enrich_launches(result, self.context)})

    # Older servers ignore the body of /start and launch every selection.
    # A separate endpoint makes a single-group request safe across upgrades.
    def start_group_route(self, handler, folder):
        data = handler.read_json_object(8192)
        key = data.get('groupKey') if data else None
        if not isinstance(key, str) or not key:
            handler.json_error(400, 'Choose one group to start.')
            return True
        return self.start_runs_route(handler, folder, key)

    def start_runs_route(self, handler, folder, group_key=None):
        summary = session_summary(folder)
        if summary is None:
            handler.json_error(404, 'No such recording')
            return True
        result, error = review.start_runs(folder, summary, self.context, group_key)
        if error:
            handler.json_error(error[0], error[1])
            return True
        return self.respond(handler, {'review': review.enrich_launches(result, self.context)})

    def queue_group_route(self, handler, folder):
        data = handler.read_json_object(8192)
        key = data.get('groupKey') if data else None
        if not isinstance(key, str) or not key:
            handler.json_error(400, 'Choose one group to queue.')
            return True
        return self.queue_runs_route(handler, folder, key)

    def queue_runs_route(self, handler, folder, group_key=None):
        summary = session_summary(folder)
        if summary is None:
            handler.json_error(404, 'No such recording')
            return True
        result, error = review.queue_runs(folder, summary, self.context, group_key)
        if error:
            handler.json_error(error[0], error[1])
            return True
        return self.respond(handler, {'review': review.enrich_launches(result, self.context)})

    def ask(self, handler):
        data = handler.read_json_object(2 * 1024 * 1024)
        if data is None:
            handler.json_error(400, 'expected a JSON object')
            return True
        session_id = data.get('sessionId')
        summary = None
        if isinstance(session_id, str) and SESSION_ID.match(session_id):
            folder = self.session_folder(session_id)
            if folder is not None:
                summary = session_summary(folder)
                if summary and summary.get('kind') == 'call':
                    consent = summary.get('consent') or {}
                    if not consent.get('askAgreed'):
                        handler.json_error(403, 'Everyone on the call must agree before sharing lines with Ask.')
                        return True
        if 'frame' in data or (summary and summary['kind'] == 'replay'):
            if (not summary or summary['kind'] != 'replay' or summary['state'] != 'saved' or not summary['hasVideo']
                    or data.get('shareReplay') is not True or not isinstance(data.get('frame'), str)
                    or type(data.get('at')) not in (int, float) or not 0 <= data['at'] < summary.get('elapsedSeconds', 0)):
                handler.json_error(403, 'Choose a frame from a saved replay to share with Ask Orc.')
                return True
        current = read_settings(self.context['read_config']()[0])
        try:
            result, error = review.ask_recording(data, current, self.context)
        except (OSError, subprocess.SubprocessError, RuntimeError):
            handler.json_error(502, 'Ask Orc couldn’t get an answer. Check the selected agent and try again.')
            return True
        if error:
            handler.json_error(error[0], error[1])
            return True
        return self.respond(handler, result)

    def sweep_waiting_runs(self):
        return review.sweep_waiting_runs(self.sessions_dir(), self.context)

    def desktop_open(self, target, *, select=False):
        runner = self.context.get('desktop_open') or windows_host.desktop_open
        return runner(target, select=select)

    def rename(self, handler, folder):
        meta = read_json(folder / 'session.json')
        if meta is None:
            handler.json_error(404, 'No such recording')
            return True
        summary = session_summary(folder)
        if summary and summary['state'] in ACTIVE_STATES:
            handler.json_error(409, 'Stop the recording before renaming it.')
            return True
        data = handler.read_json_object(2048)
        if data is None or 'title' not in data:
            handler.json_error(400, 'expected {title}')
            return True
        raw = data.get('title')
        if raw is not None and not isinstance(raw, str):
            handler.json_error(400, 'title must be a string or null')
            return True
        cleaned = raw.strip() if isinstance(raw, str) else ''
        if len(cleaned) > MAX_TITLE:
            handler.json_error(400, f'Keep the name under {MAX_TITLE} characters.')
            return True
        if cleaned:
            meta['title'] = cleaned
        else:
            meta.pop('title', None)
        write_json(folder / 'session.json', meta)
        return self.respond(handler, {'session': session_summary(folder)})

    def open_media(self, handler, folder):
        if not handler._secret_entry_local():
            handler.json_error(403, 'Open recordings from Orc on this computer.')
            return True
        meta = read_json(folder / 'session.json')
        summary = session_summary(folder)
        if meta is None or summary is None:
            handler.json_error(404, 'No such recording')
            return True
        if summary['state'] in ACTIVE_STATES:
            handler.json_error(409, 'Stop the recording before opening it.')
            return True
        target = session_media_path(folder, meta)
        if target is None:
            handler.json_error(404, 'This recording has no media file to open.')
            return True
        try:
            opened = self.desktop_open(str(target), select=False)
        except (OSError, subprocess.TimeoutExpired) as error:
            handler.json_error(500, f'Could not open recording: {error}')
            return True
        if opened.returncode != 0:
            detail = (opened.stderr or '').strip()
            handler.json_error(500, f'Could not open recording: {detail}' if detail else 'Could not open recording.')
            return True
        return self.respond(handler, {'ok': True})

    def reveal_media(self, handler, folder):
        if not handler._secret_entry_local():
            handler.json_error(403, 'Reveal recordings from Orc on this computer.')
            return True
        meta = read_json(folder / 'session.json')
        if meta is None:
            handler.json_error(404, 'No such recording')
            return True
        target = session_media_path(folder, meta)
        try:
            if target is not None:
                opened = self.desktop_open(str(target), select=True)
            else:
                opened = self.desktop_open(str(folder), select=False)
        except (OSError, subprocess.TimeoutExpired) as error:
            handler.json_error(500, f'Could not reveal recording: {error}')
            return True
        if opened.returncode != 0:
            detail = (opened.stderr or '').strip()
            handler.json_error(500, f'Could not reveal recording: {detail}' if detail else 'Could not reveal recording.')
            return True
        return self.respond(handler, {'ok': True})

    def delete(self, handler, folder):
        summary = session_summary(folder)
        if summary and summary['state'] in ACTIVE_STATES:
            handler.json_error(409, 'Stop the recording before deleting it.')
            return True
        failed = remove_session_folder(folder)
        if failed:
            shown = [f"{item['path']} ({item['error']})" for item in failed[:5]]
            extra = len(failed) - len(shown)
            detail = ', '.join(shown) + (f', and {extra} more' if extra > 0 else '')
            handler._respond(500, json.dumps({
                'error': f'Could not delete all files in this recording: {detail}.',
                'failedFiles': failed,
            }).encode(), 'application/json', {'Cache-Control': 'no-store'})
            return True
        return self.respond(handler, {'deleted': folder.name})

    def badge_file(self, handler, name):
        body = (self.here / name).read_bytes()
        handler._respond(200, body, BADGE_FILES[name], {'Cache-Control': 'no-store'})
        return True

    def stream_audio_track(self, handler, folder, track):
        tracks = self.ensure_audio_tracks(folder)
        if not tracks or track not in tracks:
            handler.json_error(404, 'This recording does not have separate audio tracks')
            return True
        return self.stream(handler, tracks[track], 'audio/mp4')

    def stream_call_audio(self, handler, folder):
        if (folder / 'call.m4a').is_file():
            return self.stream(handler, folder / 'call.m4a', 'audio/mp4')
        if (folder / 'recording.mov').is_file():
            return self.stream(handler, folder / 'recording.mov', 'video/quicktime')
        handler.json_error(404, 'This recording has no call audio')
        return True

    def stream(self, handler, path, content_type):
        try:
            handle = path.open('rb')
        except OSError:
            handler.json_error(404, 'This recording has no video')
            return True
        with handle:
            total = path.stat().st_size
            parsed = byte_range(handler.headers.get('Range') or '', total)
            if parsed == 'invalid':
                handler._respond(416, extra_headers={'Content-Range': f'bytes */{total}'})
                return True
            start, end = parsed or (0, total - 1)
            remaining = max(end - start + 1, 0)
            try:
                handler.send_response(206 if parsed else 200)
                handler.send_header('Content-Type', content_type)
                handler.send_header('Content-Length', str(remaining))
                handler.send_header('Accept-Ranges', 'bytes')
                if parsed:
                    handler.send_header('Content-Range', f'bytes {start}-{end}/{total}')
                handler.send_header('X-Content-Type-Options', 'nosniff')
                handler.send_header('Cache-Control', 'no-store')
                handler.end_headers()
                handle.seek(start)
                while remaining > 0:
                    chunk = handle.read(min(CHUNK, remaining))
                    if not chunk:
                        break
                    handler.wfile.write(chunk)
                    remaining -= len(chunk)
            except (BrokenPipeError, ConnectionResetError):
                pass
        return True

    # Voice sessions: started, fed lines and finished by a browser.
    def start_voice(self, handler):
        data = handler.read_json_object(1024)
        if data is None:
            handler.json_error(400, 'expected a JSON object')
            return True
        label = data.get('app')
        label = label.strip()[:80] if isinstance(label, str) and label.strip() else 'Voice note'
        session_id = new_session_id()
        folder = self.sessions_dir() / session_id
        folder.mkdir(parents=True)
        write_json(folder / 'session.json', {
            'id': session_id, 'app': label, 'windowTitle': None, 'startedAt': utc_now(), 'endedAt': None,
            'sources': {'video': False, 'appAudio': False, 'mic': True}, 'state': 'recording',
            'stopReason': None, 'origin': 'browser'})
        return self.respond(handler, session_summary(folder))

    def voice_step(self, handler, folder, step):
        meta = read_json(folder / 'session.json') or {}
        if meta.get('origin') != 'browser':
            handler.json_error(409, 'Only a voice session recorded in a browser takes this')
            return True
        if meta.get('state') != 'recording':
            handler.json_error(409, 'This recording has already finished')
            return True
        if step == 'lines':
            data = handler.read_json_object(256 * 1024)
            lines = data.get('lines') if isinstance(data, dict) else None
            if not isinstance(lines, list) or len(lines) > 200:
                handler.json_error(400, 'expected {lines: [...]}')
                return True
            rows = []
            for line in lines:
                if (not isinstance(line, dict) or not isinstance(line.get('text'), str) or not line['text'].strip()
                        or not isinstance(line.get('start'), (int, float)) or isinstance(line.get('start'), bool)):
                    handler.json_error(400, 'each line needs text and start')
                    return True
                start = max(0.0, float(line['start']))
                end = line.get('end')
                end = float(end) if isinstance(end, (int, float)) and not isinstance(end, bool) else start
                rows.append({'id': str(line.get('id') or secrets.token_hex(4))[:40], 'start': start,
                             'end': max(start, end), 'text': line['text'].strip()[:LINE_LIMIT], 'speaker': 'you'})
            with (folder / 'transcript.jsonl').open('a', encoding='utf-8') as handle:
                for row in rows:
                    handle.write(json.dumps(row) + '\n')
            write_json(folder / 'session.json', meta)
            return self.respond(handler, {'saved': len(rows)})
        if step == 'audio':
            kind = (handler.headers.get('Content-Type') or '').split(';')[0].strip().lower()
            if kind not in VOICE_TYPES:
                handler.json_error(415, 'Send the recording as audio/mp4, audio/webm or audio/ogg')
                return True
            try:
                length = int(handler.headers.get('Content-Length') or '')
            except ValueError:
                handler.json_error(411, 'Content-Length is required')
                return True
            if length <= 0 or length > VOICE_LIMIT:
                handler.json_error(413, 'The recording is empty or larger than 300 MB')
                return True
            name = f'voice.{VOICE_TYPES[kind]}'
            remaining = length
            target = folder / name
            try:
                with target.open('wb') as handle:
                    while remaining > 0:
                        chunk = handler.rfile.read(min(CHUNK, remaining))
                        if not chunk:
                            break
                        handle.write(chunk)
                        remaining -= len(chunk)
            except Exception:
                target.unlink(missing_ok=True)
                raise
            if remaining:
                target.unlink(missing_ok=True)
                handler.json_error(400, 'The recording stopped arriving part way through')
                return True
            meta['voice'] = name
            write_json(folder / 'session.json', meta)
            return self.respond(handler, {'voice': name})
        if step == 'finish':
            data = handler.read_json_object(1024) or {}
            meta.update(state='saved', endedAt=utc_now(),
                        stopReason='error' if data.get('error') else 'stopped')
            write_json(folder / 'session.json', meta)
            cleanup_temp_files(folder)
            return self.respond(handler, session_summary(folder))
        handler.json_error(404, 'Unknown voice step')
        return True

    def stream_voice(self, handler, folder):
        summary = session_summary(folder)
        meta = read_json(folder / 'session.json') or {}
        if not summary or not summary['hasVoice']:
            handler.json_error(404, 'This recording has no voice track')
            return True
        name = meta['voice']
        kind = next(kind for kind, ext in VOICE_TYPES.items() if name.endswith('.' + ext))
        return self.stream(handler, folder / name, kind)

    def wispr_connect(self, handler):
        if self.is_preview():
            handler.json_error(409, 'Connect Wispr Flow from Orc itself, not from a preview.')
            return True
        if not handler._secret_entry_local():
            handler.json_error(403, 'Connect Wispr Flow from Orc on this computer.')
            return True
        if not self.allow_network():
            handler.json_error(403, 'Wispr Flow sign-in is unavailable in this preview.')
            return True
        try:
            url = self.wispr().start(self.wispr_redirect_uri(handler))
        except wispr_module.WisprError as error:
            handler.json_error(502, str(error))
            return True
        return self.respond(handler, {'url': url, 'wispr': self.wispr_status_dict(handler)})

    def wispr_callback(self, handler):
        if not handler._secret_entry_local():
            handler.json_error(403, 'Connect Wispr Flow from Orc on this computer.')
            return True
        query = urllib.parse.parse_qs(urllib.parse.urlsplit(handler.path).query)
        try:
            notice = self.wispr().finish(query)
        except OSError:
            notice = None
        if notice and notice.get('ok') and self.allow_network():
            self.context.get('sign_in_finished', lambda: None)()
            try:
                self.wispr().sync_index(force=True, allow_network=True)
            except wispr_module.WisprError:
                pass
        port = handler.server.server_address[1]
        handler._respond(302, b'', None, {
            'Location': f'http://127.0.0.1:{port}/#recordings',
            'Cache-Control': 'no-store',
        })
        return True

    def wispr_disconnect(self, handler):
        if not handler._secret_entry_local():
            handler.json_error(403, 'Disconnect Wispr Flow from Orc on this computer.')
            return True
        self.wispr().disconnect()
        return self.respond(handler, {
            'wispr': self.wispr_status_dict(handler),
            'sessions': self.list_sessions(refresh_wispr=False),
        })

    def wispr_refresh(self, handler):
        data = handler.read_json_object(1024)
        if data is None:
            data = {}
        if 'force' in data and not isinstance(data.get('force'), bool):
            handler.json_error(400, 'force must be true or false')
            return True
        force = data.get('force', True)
        if not self.allow_network():
            handler.json_error(403, 'Wispr Flow refresh is unavailable in this preview.')
            return True
        try:
            self.wispr().sync_index(force=force, allow_network=True)
        except wispr_module.NotSignedIn as error:
            handler.json_error(401, str(error))
            return True
        except wispr_module.WisprError as error:
            handler.json_error(502, str(error))
            return True
        return self.respond(handler, {
            'wispr': self.wispr_status_dict(handler),
            'sessions': self.list_sessions(refresh_wispr=False),
        })

    def wispr_hide(self, handler):
        data = handler.read_json_object(4096)
        if data is None:
            handler.json_error(400, 'expected a JSON object')
            return True
        wispr_client = self.wispr()
        if data.get('restoreAll') is True:
            wispr_client.restore_all()
        else:
            key = data.get('key')
            hidden = data.get('hidden')
            if not isinstance(key, str) or not isinstance(hidden, bool):
                handler.json_error(400, 'expected {key, hidden} or {restoreAll: true}')
                return True
            target_key = key
            local_meta = None
            if SESSION_ID.match(key):
                folder = self.session_folder(key)
                if folder is not None:
                    local_meta = read_json(folder / 'session.json')
                    wmeta = (local_meta or {}).get('wispr')
                    if isinstance(wmeta, dict) and isinstance(wmeta.get('key'), str):
                        target_key = wmeta['key']
            try:
                wispr_client.set_hidden(target_key, hidden)
            except wispr_module.WisprError as error:
                handler.json_error(400, str(error))
                return True
            if hidden:
                if local_meta is None:
                    root = self.sessions_dir()
                    if root.is_dir():
                        for folder in root.iterdir():
                            if folder.is_dir() and SESSION_ID.match(folder.name):
                                cand = read_json(folder / 'session.json')
                                if isinstance(cand, dict) and (cand.get('wispr') or {}).get('key') == target_key:
                                    local_meta = cand
                                    break
                if isinstance(local_meta, dict):
                    wispr_client.remember_hidden_metadata(
                        target_key,
                        kind='note' if local_meta.get('kind') == 'wispr-note' else 'meeting',
                        title=str(local_meta.get('title') or 'Wispr Flow item'),
                        started_at=local_meta.get('startedAt') if isinstance(local_meta.get('startedAt'), str) else None,
                    )
        return self.respond(handler, {
            'wispr': self.wispr_status_dict(handler),
            'sessions': self.list_sessions(refresh_wispr=False),
            'hiddenItems': wispr_client.hidden_items(),
        })

    def deactivate(self):
        with self._wispr_lock:
            if self._wispr is not None:
                self._wispr.close()
        return True

    def respond(self, handler, payload):
        handler._respond(200, json.dumps(payload).encode(), 'application/json', {'Cache-Control': 'no-store'})
        return True


def byte_range(header, total):
    """(start, end) for a single `bytes=` range, 'invalid' past the end, None for the whole file."""
    match = re.fullmatch(r'bytes=(\d*)-(\d*)', header.strip())
    if not match or (not match.group(1) and not match.group(2)):
        return None
    first, last = match.groups()
    if not first:
        start, end = max(total - int(last), 0), total - 1
    else:
        start = int(first)
        end = min(int(last), total - 1) if last else total - 1
    if start >= total or start > end:
        return 'invalid'
    return start, end


def activate(context):
    return Service(context)
