"""Local evidence. A repeat is another run, never another copy of a turn."""
from collections import Counter
from contextlib import suppress
from heapq import nlargest
import os
from pathlib import Path
import re

from iso_time import iso_epoch
import orc_context
import run_chat
from run_relationships import valid_run_id
from safe_files import read_bytes

DAY = 86400
MONTH = 30 * DAY
RUN_LIMIT = 300
CORRECTION = re.compile(
    r"^(?:no\b|actually\b|wrong\b|(?:please )?don['’]t\b)|\b(?:instead|i meant|i asked (?:you )?for|"
    r"you (?:forgot|missed)|should have|not what i|rather than|try again)\b", re.I)
# Leave command lines, pasted data and anything that looks like a credential out
# of the words used to describe a recurring request.
# Match inside identifiers too, including dbPassword and AWSAccessKeyId.
CREDENTIAL = re.compile(
    r'pass[_ -]?(?:word|phrase|code|wd)|pwd|secret|token|credential|bearer|authori[sz]ation|oauth|'
    r'(?:api|private|access|auth|client|signing|encryption)[_ -]?key|connection[_ -]?string|'
    r'mnemonic|(?:recovery|seed|backup|restore|wallet)[_ -]?(?:phrase|word|code|key|seed)|'
    r'(?:seed|recovery)\s*[:=]|'
    r'(?:\b|_)(?:sign in|log in|ssh)(?:\b|_)', re.I)
PASTED_DATA = re.compile(r'[<>{}=`@/\\]|\w{25}|\d{6}|\S{36}', re.I)
FILLER = set('''a an the this that it its to of in on at by as is be with into for and can could would
    will should you we me my our i please just want need like lets let now again also still then actually
    no wrong meant instead rather than forgot missed asked have do did all every each across these those
    orc help here us from your how about there automatically manually always keep asking having'''.split())
ALIASES = {'display': 'show', 'see': 'show', 'screenshots': 'screenshot', 'themes': 'theme',
           'comparison': 'compare', 'comparing': 'compare',
           'exports': 'export', 'exporting': 'export', 'download': 'export', 'generate': 'create',
           'rerun': 'run', 'relaunch': 'restart', 'development': 'dev'}


def words(text, aliases=ALIASES):
    return [aliases.get(word, word) for word in re.findall(r'\b[a-z]{2,18}\b', text.lower()) if word not in FILLER]


# The composer adds these lines after the user's own words. A summary
# must never become evidence for another copy of that summary.
HOME_CONTEXT = re.compile(r'(?m)^(?:Past requests in this project \(context only\)|Use these images as visual context only\.)\s*$')
SUGGESTIONS = {
    'Give me one idea for what to build next in this project.', 'Suggest an idea only.',
    'Suggest one new idea inspired by the references I added.', 'Give me ideas only.',
    'Suggest one idea based on my past requests.', 'Don’t make changes.',
}


def lines(text):
    """The first few requests or corrections in a message, without credentials or pasted data."""
    # Start work can appear as a saved launch or as a turn in the plan's
    # conversation. Ignore that message, keeping subsequent user requests.
    if text.startswith(('<orc-context>', '[orc hook]')) or (
            text.startswith('Build ') and 'the planning session settled in planning/planning.mdx' in text):
        return
    text = HOME_CONTEXT.split(text.partition('```')[0][:1200], maxsplit=1)[0]
    for line in re.split(r'\n|(?<=[.!?;])\s+', text)[:5]:
        line = ' '.join(line.split()).strip(' -•')
        # A credential label can introduce several lines without a delimiter.
        if CREDENTIAL.search(line):
            break
        if PASTED_DATA.search(line):
            if line.endswith((':', '=', '|', '>')):
                break
            continue
        if not line or line in SUGGESTIONS or line.startswith(('$', '#', '[')):
            continue
        yield 'correction' if CORRECTION.search(line) else 'request', line


def signals(text):
    # Short, ordered action phrases keep e.g. “export invoices” separate from
    # “delete invoices”. Ignore changing arguments after the first three words.
    for _, line in lines(text):
        # “No screenshots” is a prohibition. “No, I meant screenshots” is a correction.
        negative = re.search(r"\b(?:don['’]t|do not|never|no(?=\s+\w)(?!\s+i meant\b))\b", line, re.I)
        terms = words(line)
        if negative:
            terms = ['prevent', *[word for word in terms if word not in ('don', 'not', 'never')]]
        if 'theme' in terms and {'show', 'screenshot', 'compare', 'preview', 'render', 'view'} & set(terms) and re.search(
                r'\b(?:all|every|each|across|themes)\b', line, re.I):
            if {'prevent', 'avoid', 'skip', 'stop', 'without', 'exclude', 'not'} & set(terms):
                key = 'skip-theme-screenshots' if 'screenshot' in terms else 'skip-theme-comparison'
            else:
                key = 'compare-theme'
        elif len(terms) >= 2 and terms[0] not in {'yes', 'thanks', 'great', 'ok', 'okay', 'what', 'why'}:
            key = '-'.join(terms[:3])
        else:
            continue
        yield key


def saved_message(folder, relative):
    # Read a complete prompt or skip it. A prefix can end inside the context
    # block, before Chat sees its closing tag and the actual request.
    raw = read_bytes(folder, relative, run_chat.PROMPT_FILE_LIMIT)
    if not raw:
        return ''
    decoded = raw.decode('utf-8-sig', 'replace').replace('\r\n', '\n').replace('\r', '\n')
    prompt = orc_context.strip(run_chat.unwrap_pasted_content(decoded.strip())).strip()
    if prompt.startswith('<orc-context>'):
        return ''
    text, _ = run_chat.chat_submission(run_chat.prompt_message(prompt, resolve_prompt_file=False))
    if run_chat.note_view(text) or run_chat.unwrap_forwarded(text)[1] or run_chat.gate_answers(text):
        return ''
    return text


def messages(folder, meta, end, *, budget=run_chat.READ_BUDGET):
    yield saved_message(folder, 'inputs/start-prompt.txt')

    # Chat knows which sessions a harness switch superseded, and how to read
    # archived transcripts. Bound work on long sessions; fall back to Orc's
    # small saved turn prompts when the transcript is missing or incomplete.
    sessions = run_chat.search_transcripts(meta, folder)
    fallback = not sessions
    for _, harness, path in sessions[-3:]:
        transcript = Path(path)
        if transcript.is_symlink() or transcript.parent.is_symlink() or not transcript.is_file():
            fallback = True
            continue
        reader = run_chat.Reader(harness, path, text_only=True, resolve_prompt_file=False)
        if not reader.poll(budget=budget) or reader.behind:
            fallback = True
        for item in reader.items:
            if (item.get('kind') == 'user' and not any(item.get(k) for k in (
                    'source', 'note', 'forwardedFrom', 'gateAnswers', 'command'))
                    and (iso_epoch(item.get('at')) or 0) < end):
                yield item.get('text') or ''
    saved = folder / '.headless'
    if fallback and not saved.is_symlink():
        for path in reversed(nlargest(32, saved.glob('turn-*.prompt'))):
            if path.is_symlink() or not path.is_file() or path.stat().st_mtime >= end:
                continue
            yield saved_message(folder, path.relative_to(folder))


def recent_runs(rows, end):
    """Apply caller-specific scope before selecting the latest month of runs."""
    candidates = {}
    for row in rows:
        run, meta = row.get('id'), row.get('meta') or {}
        # Count the original request, not each model's copy in an eval or
        # the briefs that a parent sends to its workers.
        if (not valid_run_id(run) or meta.get('route') == 'orchestration-worker'
                or meta.get('source') == 'automation' or any(meta.get(k) for k in (
                    'parentRunId', 'planRunId', 'openedByRun', 'evalsBenchmark', 'orchestrationWorker',
                    'automationId', 'worker', 'continuationImport'))):
            continue
        at = iso_epoch(meta.get('launchedAt')) or row.get('mtime') or 0
        if isinstance(at, (int, float)) and end - MONTH <= at < end:
            candidates[run] = (at, meta)

    recent = nlargest(RUN_LIMIT, candidates, key=lambda run: candidates[run][0])
    return [(run, *candidates[run]) for run in recent], len(candidates) > RUN_LIMIT


def _canonical(path):
    if not isinstance(path, (str, Path)) or not path:
        return None
    try:
        path = os.path.expanduser(path)
        return os.path.realpath(path) if os.path.isabs(path) else None
    except (OSError, ValueError):
        return None


def _project_rows(rows, project, machine):
    for row in rows:
        meta = row.get('meta') if isinstance(row, dict) else None
        if (not isinstance(meta, dict) or row.get('owner') or row.get('remote') or meta.get('remote')
                or meta.get('machineId') not in (None, machine)
                or meta.get('noProject') or meta.get('mode') == 'worker'
                or meta.get('runId', row.get('id')) != row.get('id')):
            continue
        # The sidebar supplies projectContext for questions. A worktree's
        # repoPath is never a second project when it has a main checkout.
        repo = meta.get('mainRepoPath') or meta.get('repoPath') or meta.get('projectContext')
        if _canonical(repo) == project:
            yield row


def _session_meta(folder, meta):
    # Let Chat locate native sessions by id. A retained copy named explicitly
    # in history must still be in this run, including after resolving links.
    history = meta.get('sessionHistory')
    if not isinstance(history, list):
        return meta
    recent = []
    for entry in history[-3:]:
        if not isinstance(entry, dict) or entry.get('state') != 'superseded':
            continue
        entry = entry.copy()
        path = entry.pop('retainedTranscript', None)
        if isinstance(path, str) and path:
            with suppress(OSError, RuntimeError, ValueError):
                if Path(path).resolve(strict=True).is_relative_to(folder.resolve()):
                    entry['retainedTranscript'] = path
        recent.append(entry)
    return dict(meta, sessionHistory=recent)


def label(key):
    if key == 'compare-theme':
        return 'Compare themes'
    title = ' '.join(t.upper() if t in ('csv', 'pdf', 'json', 'pr', 'ci', 'ui', 'api') else t
                     for t in key.split('-'))
    return title[0].upper() + title[1:]


def project_summary(root, rows, project, end, *, machine=None):
    """Up to five recurring requests, with one vote per local project run."""
    project = _canonical(project)
    root = Path(root)
    if not project or root.is_symlink():
        return []
    recent, _ = recent_runs(_project_rows(rows, project, machine), end)
    counts = Counter()
    for run, _, meta in recent:
        folder = root / run
        if folder.is_symlink() or not folder.is_dir():
            continue
        # Keep only normalised keys. Neither chat examples nor run ids
        # belong in the context a person can choose to send.
        seen = {}
        try:
            for text in messages(folder, _session_meta(folder, meta), end, budget=256 * 1024):
                for key in signals(text):
                    seen[key] = None
        except (OSError, ValueError, TypeError):
            continue
        counts.update(seen.keys())
    return [f'{label(key)} ({count} requests)' for key, count in counts.most_common(5) if count > 1]
