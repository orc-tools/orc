"""Local CLI harnesses with Messages-style JSONL and UUID sessions."""
import json
from pathlib import Path
import re

import chat_skills
import harness_context
import headless_session
import headless_transcript
import model_catalog

SESSION = re.compile(r'[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}')


class StreamJsonHarness:
    REVIEWS = False
    EFFORT_LEVELS = ()

    def __init__(self, module):
        manifest = json.loads(Path(module).with_name('orc-plugin.json').read_text())
        self.MANIFEST = manifest['contributes']['harness']
        self.agent = self.MANIFEST['id']
        self.label = self.MANIFEST['label']

    def discover_models(self):
        output = model_catalog._run([headless_session.agent_binary(self.agent), 'models'], payload='')
        rows = []
        for line in output.splitlines():
            match = self.MODEL_ROW.fullmatch(line.strip())
            if match and match[1] != 'default' and model_catalog.MODEL_ID.fullmatch(match[1]):
                rows.append({'id': match[1], 'label': match[2] or match[1], 'effortLevels': []})
        if rows:
            rows.append({'id': 'default', 'label': self.MANIFEST['modes'][0]['label'], 'effortLevels': []})
        return rows

    def takes_effort(self, model):
        return False

    def check_launch(self, model, effort):
        if effort is not None:
            raise ValueError(f'{self.label} sets its own effort.')
        if model not in (None, 'default') and model not in [row['id'] for row in model_catalog.models_for(self.agent)]:
            raise ValueError(f'Unknown {self.label} model. Check {self.BINARY} models on the host.')

    def task_selection(self, model, effort):
        self.check_launch(model, effort)
        return {'agent': self.agent, 'model': model or 'default', 'effort': None}

    def turn_argv(self, binary, *, session_id=None, resume=False, extra_args=()):
        # Replaying a saved selection must not depend on a fresh network lookup.
        argv = [binary, *self.PRINT_ARGS]
        args = list(extra_args)
        for flags in self.PERMISSION_MODES.values():
            if flags and args[:len(flags)] == flags:
                argv.extend(flags)
                args = args[len(flags):]
                break
        if args:
            if (len(args) != 2 or args[0] != '--model' or not isinstance(args[1], str)
                    or not model_catalog.MODEL_ID.fullmatch(args[1])):
                raise ValueError(f'Unsupported {self.label} launch option')
            if args[1] != 'default':
                argv.extend(args)
        if resume:
            if not isinstance(session_id, str) or not SESSION.fullmatch(session_id):
                raise headless_session.HeadlessError(f'Cannot resume {self.label} without a session ID.', 'no_session')
            argv.extend(['--resume', session_id])
        return argv

    def skill_catalog(self, cwd):
        return chat_skills.orc_skills(self.agent)

    def launch_prompt(self, meta, run_dir, entry, arguments, **kwargs):
        return harness_context.launch_prompt(meta, run_dir, entry, arguments, embed_skill=True, **kwargs)

    def turn_prompt(self, meta, text, **kwargs):
        return harness_context.turn_prompt(meta, text, embed_skill=True, **kwargs)

    def sync_transcript(self, run_dir, final=False, strict=False):
        return headless_transcript.sync(run_dir, self.agent, final, strict, normalize=self.normalize)

    def before_turn(self, run_dir):
        self.sync_transcript(run_dir, final=True, strict=True)

    def session_id(self, run_dir):
        path = self.sync_transcript(run_dir, final=True)
        try:
            with headless_session._locked(run_dir, '.transcript.lock'), open(path) as records:
                for line in records:
                    event = json.loads(line)
                    if event.get('type') != 'system' or event.get('subtype') != 'init':
                        continue
                    session = event.get('session_id')
                    if isinstance(session, str) and SESSION.fullmatch(session):
                        return session
        except FileNotFoundError:
            pass
        return None
