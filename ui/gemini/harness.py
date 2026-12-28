import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time

import chat_skills
import headless_session
import harness_context
import run_chat
import model_catalog

from . import transcript

BINARY = 'agy'
MANIFEST = json.loads((Path(__file__).resolve().parent / 'harness.json').read_text())
# `agy models` ids; `default` leaves the model saved in agy's settings.
MODELS = tuple(mode['model'] for mode in MANIFEST['modes'])
MODEL_ALIASES = {alias: mode['model'] for mode in MANIFEST['modes'] for alias in mode.get('aliases', ())}
DEFAULT_MODEL = MODELS[0]
EFFORT_MODES = tuple(MANIFEST['effortModes'])
EFFORT_LEVELS = tuple(MANIFEST['effortLevels'])
MODE_EFFORT_LEVELS = {
    mode['model']: tuple(mode.get('effortLevels') or EFFORT_LEVELS)
    for mode in MANIFEST['modes']
    if mode['model'] in EFFORT_MODES
}
ALL_EFFORT_LEVELS = tuple(dict.fromkeys(
    effort for model in EFFORT_MODES for effort in MODE_EFFORT_LEVELS[model]
))
# Runs started before effort modes were collapsed stored suffixed ids in .headless/launch.json.
LEGACY_MODELS = tuple(
    '%s-%s' % (model, effort)
    for model in EFFORT_MODES
    for effort in MODE_EFFORT_LEVELS[model]
)
LAUNCH_ALIASES = {**MODEL_ALIASES, **{
    '%s-%s' % (alias, level): '%s-%s' % (target, level)
    for alias, target in MODEL_ALIASES.items()
    for level in MODE_EFFORT_LEVELS.get(target, ())
}}
PERMISSION_MODES = {'default': [], 'bypass': ['--dangerously-skip-permissions']}
REVIEWS = False
EFFORT_REFUSAL = 'This Gemini model sets its own effort.'
CONVERSATION = transcript.CONVERSATION
NATIVE_SWARM_RE = re.compile(r'^\s*/swarm(?:\s|$)', re.I)
# How long Antigravity's record of a turn must sit finished while its process
# stays alive before Orc ends the turn. In 179 recorded conversations a
# finished reply was always followed by more work within 10 seconds, or had
# a background task, subagent or schedule still pending.
SETTLE_SECONDS = 300


# Where an agy without `login --status` keeps its Google sign-in on a Mac: the
# system keyring item it logs as "authenticated via keyring", saved for the
# account "antigravity" by older agy and "antigravity-unified" by newer agy.
# `security` exits 44 when there is no such item.
KEYCHAIN_SERVICE = 'gemini'
KEYCHAIN_ACCOUNTS = ('antigravity-unified', 'antigravity')
KEYCHAIN_MISSING = 44
# When agy cannot save a refreshed token to the keyring it logs "falling back
# to file" and keeps the token here instead, and the keyring item can be gone.
TOKEN_FILE = Path('.gemini', 'antigravity-cli', 'antigravity-oauth-token')
SIGN_IN = 'Sign in to Gemini first: select Sign in on its card in Settings → Account.'


def signed_in():
    """Whether agy is installed and signed in to Google: True, False, or
    None when the check could not tell. agy answers itself through
    `agy login --status` wherever it has that flag. An older agy is judged by
    whether its token file or Keychain item exists on a Mac, never by the
    token, and by its folder elsewhere. ORC_GEMINI_SIGNED_IN=1 or 0 answers
    for fixture servers."""
    forced = os.environ.get('ORC_GEMINI_SIGNED_IN')
    if forced in ('0', '1'):
        return forced == '1'
    binary = shutil.which(BINARY)
    if not binary or not (Path.home() / '.gemini').is_dir():
        return False
    try:
        # Read agy's help here rather than through harness_compat: importing
        # that from a background check can deadlock with harnesses' lock.
        help_text = subprocess.run([binary, 'login', '--help'], stdin=subprocess.DEVNULL, capture_output=True,
                                   text=True, timeout=5)
        if help_text.returncode:
            return None
        if '--status' in (help_text.stdout or '') + (help_text.stderr or ''):
            answer = _login_status(binary)
            if answer is False:
                # A temporarily inaccessible Keychain gives the same reply as logout.
                time.sleep(0.25)
                answer = _login_status(binary)
                if answer is True:
                    print('Gemini sign-in recovered on retry', file=sys.stderr)
            return answer
    except (OSError, subprocess.SubprocessError):
        return None
    if sys.platform != 'darwin':
        # The folder survives logout, but is all an old agy leaves to read.
        return True
    return _saved_sign_in()


def _login_status(binary):
    result = subprocess.run([binary, 'login', '--status'], stdin=subprocess.DEVNULL,
                            capture_output=True, text=True, errors='replace', timeout=5)
    if result.returncode == 0:
        return True
    # A shim or the CLI itself can exit 1 before reaching the account check.
    if result.returncode == 1 and any(
        re.fullmatch(r"(?:error: )?not signed in(?:; run 'agy login' to sign in)?[.]?", line.strip(), re.I)
        for line in (result.stdout + '\n' + result.stderr).splitlines()
    ):
        return False
    return None


def _saved_sign_in():
    """Whether an old agy left a token file or Keychain item on this Mac."""
    try:
        if (Path.home() / TOKEN_FILE).stat().st_size > 0:
            return True
    except OSError:
        pass
    unclear = False
    for account in KEYCHAIN_ACCOUNTS:
        try:
            result = subprocess.run(['security', 'find-generic-password', '-s', KEYCHAIN_SERVICE, '-a', account],
                                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=5)
        except (OSError, subprocess.SubprocessError):
            unclear = True
            continue
        if result.returncode == 0:
            return True
        unclear = unclear or result.returncode != KEYCHAIN_MISSING
    return None if unclear else False


def catalog():
    return [row for row in model_catalog.models_for('gemini', discover=False)
            if row['id'] not in MODEL_ALIASES] or [
        {'id': model, 'effortLevels': list(MODE_EFFORT_LEVELS.get(model, ()))} for model in MODELS]


def takes_effort(model):
    return bool(effort_levels(model))


def effort_levels(model=None):
    model = MODEL_ALIASES.get(model, model) or DEFAULT_MODEL
    return tuple(next((row.get('effortLevels', []) for row in catalog()
                       if row['id'] == model), ()))


def check_launch(model, effort):
    model = MODEL_ALIASES.get(model, model)
    if model is not None and model not in {row['id'] for row in catalog()}:
        model_catalog.models_for('gemini')
    if model is not None and model not in {row['id'] for row in catalog()}:
        raise ValueError('unknown Gemini model')
    if effort is not None and not takes_effort(model):
        raise ValueError(EFFORT_REFUSAL)
    if effort is not None and effort not in effort_levels(model):
        raise ValueError('invalid effort level')


def turn_argv(binary, *, session_id=None, resume=False, extra_args=()):
    args = list(extra_args)
    bypass = False
    selected = None
    model = []
    effort = []
    while args:
        flag = args.pop(0)
        if flag == '--model' and args:
            args[0] = LAUNCH_ALIASES.get(args[0], args[0])
            if args[0] not in LEGACY_MODELS:
                check_launch(args[0], None)
            selected = args.pop(0)
            model = [] if selected == 'default' else ['--model', selected]
            continue
        if flag == '--effort' and args and args[0] in ('low', 'medium', 'high', 'xhigh', 'max', 'ultra'):
            effort = ['--effort', args.pop(0)]
            continue
        if flag == '--dangerously-skip-permissions':
            bypass = True
            continue
        raise ValueError('unsupported Gemini launch option')
    if effort and not takes_effort(selected):
        raise ValueError(EFFORT_REFUSAL)
    if effort and effort[1] not in effort_levels(selected):
        raise ValueError('unsupported Gemini launch option')
    argv = [binary, '--input-format', 'stream-json', '--output-format', 'stream-json',
            '--disable-slash-commands', *model, *effort]
    if bypass:
        argv.append('--dangerously-skip-permissions')
    if resume:
        if not isinstance(session_id, str) or not CONVERSATION.fullmatch(session_id):
            raise headless_session.HeadlessError('a resumed Gemini turn needs a conversation id', 'no_session')
        argv += ['--conversation', session_id]
    return argv


# A tool-free turn runs as this agent, which has no tools. Every action is denied
# too, in case an agy release reads the agent file differently.
# Pictures would need `read_file`. Its allow rules do not limit it to one folder,
# and a hook that should do so lets the call through when it breaks.
TOOL_FREE_AGENT = 'orc-tool-free'
TOOL_FREE_FILE = """---
name: %s
description: Answers from the message alone.
tools: []
excludeDefaultComponents: true
subagent: false
---
Answer the message. You have no tools.
""" % TOOL_FREE_AGENT
TOOL_FREE_ARGS = ('--sandbox', '--agent', TOOL_FREE_AGENT, '--settings', json.dumps({
    'toolPermission': 'strict',
    'permissions': {'deny': [action + '(*)' for action in (
        'read_file', 'write_file', 'read_url', 'execute_url', 'command', 'mcp')]}}))


def tool_free_argv(binary, cwd, model):
    """argv for one question answered from its text alone, run in the empty folder ``cwd``."""
    chosen = MODEL_ALIASES.get(model, model) or DEFAULT_MODEL
    check_launch(chosen, None)
    folder = Path(cwd, '.agents', 'agents')
    folder.mkdir(parents=True)
    (folder / (TOOL_FREE_AGENT + '.md')).write_text(TOOL_FREE_FILE)
    return [*turn_argv(binary, extra_args=['--model', chosen]), *TOOL_FREE_ARGS]


def compat_probe(binary):
    """What changed in agy's command line that Orc relies on. agy's model
    service cannot be scripted, so this checks only the flags and commands
    Orc passes, not a real turn."""
    import harness_compat
    import provider_usage

    conversation = '00000000-0000-0000-0000-000000000000'
    turns = [*turn_argv(binary, extra_args=['--dangerously-skip-permissions']),
             *turn_argv(binary, session_id=conversation, resume=True), '--model', '--effort', *TOOL_FREE_ARGS]
    failures = harness_compat.flag_failures(binary, (), [*turns, *provider_usage.AGY_USAGE_ARGS])
    try:
        listed = harness_compat.help_text(binary, 'models')
    except (OSError, harness_compat.subprocess.SubprocessError) as error:
        return failures + ['`agy models --help` did not run: %s' % error]
    if not re.search(r'Usage: agy models\b', listed):
        failures.append('agy has no `agy models` command, which Orc lists models with')
    return failures


def native_swarm_skill_path():
    path = Path.home() / '.gemini' / 'antigravity-cli' / 'builtin' / 'skills' / 'native_swarm' / 'SKILL.md'
    return path if path.is_file() else None


def is_native_swarm_command(text):
    return isinstance(text, str) and bool(NATIVE_SWARM_RE.match(text))


def skill_catalog(cwd):
    # agy runs with slash commands off, so Orc points the agent at skill files
    # explicitly: `/orc:<name>` for Orc's skills and `/swarm` for Antigravity's
    # built-in native Swarm coordinator skill when installed.
    skills = chat_skills.orc_skills('gemini')
    swarm_skill = native_swarm_skill_path()
    if swarm_skill is not None:
        skills.append({
            'name': 'swarm',
            'description': "Run Antigravity's native Swarm of parallel workers on a shared board",
            'invocation': '/swarm',
            'path': str(swarm_skill),
        })
    return skills


def encode_prompt(text):
    return json.dumps({'event': 'user', 'message': {'content': text}}) + '\n'


def launch_prompt(meta, run_dir, entry, arguments, **kwargs):
    return harness_context.launch_prompt(meta, run_dir, entry, arguments, embed_skill=True, **kwargs)


def turn_prompt(meta, text, **kwargs):
    return harness_context.turn_prompt(meta, text, embed_skill=True, **kwargs)


def turn_event_outcome(event):
    if event.get('event') == transcript.SETTLED:
        return False, None
    if event.get('event') != 'result':
        return None
    result = transcript._object(event.get('result'))
    error = transcript.empty_reply_permission_error(result)
    if error:
        return True, error
    status = result.get('status')
    if status == 'SUCCESS':
        return False, None
    if status is not None:
        response = result.get('response')
        # Antigravity repeats an earlier turn's error on a clean reply's result event.
        if isinstance(response, str) and response.strip() and result.get('error') != 'interrupted':
            return False, None
        return True, str(result.get('error') or 'Antigravity ended with status %s' % status)
    return None


def task_selection(model, effort):
    chosen = MODEL_ALIASES.get(model, model) or DEFAULT_MODEL
    check_launch(chosen, effort)
    return {
        'agent': 'gemini',
        'model': chosen,
        'effort': ('medium' if effort is None else effort) if takes_effort(chosen) else None,
    }


def orchestration_provider():
    # Gemini is not a Run Control task agent, so a Gemini coordinator runs
    # workers on its own Antigravity subscription models.
    return {
        'providerInstanceId': 'gemini',
        'provider': 'gemini',
        'runtimeModes': ['inherit', 'default'],
        'options': {'effort': list(ALL_EFFORT_LEVELS), 'effortModels': list(EFFORT_MODES), 'fast': False},
        'models': [{
            'id': mode['id'],
            'name': mode['label'],
            'takesEffort': takes_effort(mode['model']),
            **({'effortLevels': list(effort_levels(mode['model']))} if takes_effort(mode['model']) else {}),
        } for mode in MANIFEST['modes']],
    }


def orchestration_args(server):
    # Antigravity CLI configures MCP globally in ~/.gemini/config/mcp_config.json
    # rather than per session, so Gemini turns call the run-scoped orc-orchestrator
    # bridge injected into <orc-context> instead of mutating shared MCP config.
    return []


def sync_transcript(run_dir, final=False, strict=False):
    return transcript.sync(run_dir, final=final, strict=strict)


def before_turn(run_dir):
    sync_transcript(run_dir, final=True, strict=True)


def settle_turn(run_dir, state, now):
    """End a running turn the agent finished but agy never exited, keeping
    the agent's final reply. Returns True when it stopped the turn."""
    finished = transcript.finished_turn(run_dir, state, now - SETTLE_SECONDS)
    if finished is None or finished['at'] > now - SETTLE_SECONDS:
        return False
    closing = {'event': transcript.SETTLED, 'response': finished['response']}
    return headless_session.interrupt(run_dir, expect=(state['turn'], state['pid']),
                                      settled=closing) == 'stopped'


def session_id(run_dir):
    sync_transcript(run_dir)
    path = transcript.raw_transcript(run_dir)
    try:
        with headless_session._locked(run_dir, '.transcript.lock'):
            records = Path(path).read_text().splitlines()
    except OSError:
        return None
    for line in records:
        event = json.loads(line)
        conversation = event.get('conversation_id') or transcript._object(event.get('result')).get('conversation_id')
        if isinstance(conversation, str) and CONVERSATION.fullmatch(conversation):
            return conversation
    return None


_STEP_STATUS = {
    'done': 'completed',
    'completed': 'completed',
    'in_progress': 'in_progress',
}


def _is_line(value):
    return isinstance(value, int) and not isinstance(value, bool)


def _command(data, cwd):
    command = str(data.get('CommandLine') or '')
    summary = data.get('toolSummary')
    return run_chat.describe_command(command, summary if isinstance(summary, str) else None)


def _read(data, cwd):
    path = data.get('Path') or data.get('AbsolutePath') or data.get('FilePath') or ''
    title = run_chat.display_path(path, cwd)
    start, end = data.get('StartLine'), data.get('EndLine')
    if title and _is_line(start) and _is_line(end):
        title += ':%d-%d' % (start, end)
    elif title and _is_line(start):
        title += ':%d' % start
    return 'read', title, None, {}


def _edit(data, cwd):
    path = data.get('Path') or data.get('TargetFile') or data.get('AbsolutePath') or data.get('FilePath') or ''
    extra = {'fullPath': path} if isinstance(path, str) and os.path.isabs(path) else {}
    return 'edit', run_chat.display_path(path, cwd), None, extra


def _web(data, cwd):
    query = data.get('query')
    return 'web', run_chat.clip(str(query or ''), 400), None, {}


def _subagent(data, cwd):
    role = data.get('Role')
    type_name = data.get('TypeName')
    title = run_chat.clip(str(role or type_name or 'Agent'), 240)
    extra = {'agentType': run_chat.clip(type_name, 80)} if isinstance(type_name, str) and type_name else {}
    prompt = data.get('Prompt')
    detail = run_chat.clip(prompt, run_chat.DETAIL_LIMIT) or None if isinstance(prompt, str) else None
    return 'agent', title, detail, extra


def _steps(data, cwd):
    todos = []
    for step in data.get('steps') or []:
        if isinstance(step, dict):
            todos.append({
                'text': run_chat.clip(str(step.get('title') or ''), 300),
                'status': _STEP_STATUS.get(step.get('status'), 'pending'),
            })
    return 'todo', 'Updated the task list', None, {'todos': todos[:50]}


def _question(data, cwd):
    questions = [q.get('question').strip() for q in data.get('questions') or []
                 if isinstance(q, dict) and isinstance(q.get('question'), str) and q.get('question').strip()]
    title = run_chat.clip(questions[0], 400) if questions else 'Asked a question'
    detail = run_chat.clip('\n'.join(questions[1:]), run_chat.DETAIL_LIMIT) if len(questions) > 1 else None
    return 'question', title, detail, {}


def _plan(data, cwd):
    plan = data.get('plan')
    detail = run_chat.clip(plan, run_chat.PLAN_LIMIT) or None if isinstance(plan, str) else None
    return 'plan', 'Proposed a plan', detail, {}


def _swarm(data, cwd):
    action = str(data.get('action') or '').strip()
    name = str(data.get('name') or '').strip()
    title_arg = str(data.get('title') or '').strip()
    model_arg = str(data.get('model') or '').strip()
    if action == 'add' and name:
        title = f'Added @{name} to swarm'
    elif action == 'kill' and name:
        title = f'Removed @{name} from swarm'
    elif action == 'model' and name:
        title = f'Switched @{name} model' + (f' to {model_arg}' if model_arg else '')
    elif action == 'title' and title_arg:
        title = f'Named swarm "{run_chat.clip(title_arg, 120)}"'
    elif action == 'status':
        title = 'Checked swarm status'
    elif action == 'models':
        title = 'Listed swarm models'
    else:
        title = f'Swarm ({action})' if action else 'Swarm'
    brief = data.get('brief')
    detail = run_chat.clip(brief, run_chat.DETAIL_LIMIT) or None if isinstance(brief, str) and brief.strip() else None
    return 'agent', run_chat.clip(title, 240), detail, {'agentType': 'swarm'}


def _swarm_post(data, cwd):
    text = str(data.get('text') or '').strip()
    mentions = re.findall(r'@[a-zA-Z][a-zA-Z0-9_-]{0,23}', text)
    target = mentions[0] if mentions else 'board'
    title = f'Posted to {target}'
    detail = run_chat.clip(text, run_chat.DETAIL_LIMIT) or None if text else None
    return 'agent', title, detail, {'agentType': 'swarm'}


def _swarm_read(data, cwd):
    since = data.get('since')
    title = f'Read swarm board since #{since}' if isinstance(since, int) else 'Read swarm board'
    return 'read', title, None, {}


def _swarm_wait(data, cwd):
    since = data.get('since')
    title = f'Waiting on swarm board (since #{since})' if isinstance(since, int) else 'Waiting on swarm board'
    return 'agent', title, None, {'agentType': 'swarm'}


CHAT_TOOLS = {
    'run_command': _command,
    'read_file': _read,
    'edit_file': _edit,
    'write_file': _edit,
    'write_to_file': _edit,
    'replace_file_content': _edit,
    'multi_replace_file_content': _edit,
    'search_web': _web,
    'invoke_subagent': _subagent,
    'update_steps': _steps,
    'ask_question': _question,
    'exit_plan_mode': _plan,
    'swarm': _swarm,
    'post_message': _swarm_post,
    'read_board': _swarm_read,
    'swarm_wait': _swarm_wait,
}
