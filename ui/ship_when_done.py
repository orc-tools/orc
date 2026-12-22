"""Ship when done: a run whose Chat turned it on starts its build automatically
once its plan completes (carrying Ship when done onto the launched build run),
and takes its project's Ship action the moment it reaches its Ship stop. Core's
watch loop calls `watch_tick`; `start_plan_at_plan_stop` and
`ship_at_landing_stop` do the work, so this service keeps each run's choice,
the outcome of the last attempt, and each time the choice was turned on or off,
which Chat shows as badges. Delivery consent is stored outside run folders so
agents cannot grant themselves automatic delivery."""
import contextlib
import fcntl
import hashlib
import subprocess
import json
import os
from pathlib import Path
import re
import sys
import tempfile
import time
from urllib.parse import parse_qs
import uuid

from run_lifecycle import SHIP_REVIEW
from datetime import datetime, timezone

# Kept names on purpose so in-flight runs keep their attempt and flip history
# across the move from the Auto merge plugin; legacy `auto-merge.json` and
# run-local `auto-merge-choice.json` never grant delivery consent.
CHOICE_FILE = 'auto-merge-choice.json'
ATTEMPT_FILE = 'auto-merge-attempt.json'
CHANGES_FILE = 'auto-merge-changes.json'
CONSENT_FILE = 'ship-consent.json'
ISOLATED_CONSENT_FILE = '.ship-consent.json'
CHANGES_MAX = 200
CHANGE_ID = re.compile(r'[a-f0-9]{32}\Z')
ROUTE = re.compile(r'^/api/(?:ship-when-done|auto-merge)/runs/([A-Za-z0-9][A-Za-z0-9._-]{0,199})$')
PROJECT_ROUTE = re.compile(r'^/api/ship-when-done/project$')


def _now():
    return time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())


def _moment():
    """Now, to the millisecond: Chat places a change between transcript items by it."""
    return datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')


def _read(path):
    try:
        with open(path) as handle:
            data = json.load(handle)
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def _split_run_dir(run_dir):
    norm = os.path.normpath(os.fspath(run_dir))
    return os.path.dirname(norm), os.path.basename(norm)


def consent_store_path(runs_dir, config_dir=None):
    """Return the server-owned consent store path outside individual run folders."""
    runs_path = Path(runs_dir).resolve()
    raw_cfg = config_dir if config_dir is not None else os.environ.get('ORC_CONFIG_DIR')
    cfg = Path(raw_cfg).resolve() if raw_cfg is not None and str(raw_cfg) else None
    if cfg is not None and runs_path == (cfg / 'runs').resolve():
        return cfg / CONSENT_FILE
    if runs_path.name == 'runs' and (runs_path.parent.name == '.orc' or (runs_path.parent / 'config.json').exists()):
        return runs_path.parent / CONSENT_FILE
    return runs_path / ISOLATED_CONSENT_FILE


@contextlib.contextmanager
def _consent_lock(store_path):
    store = Path(store_path)
    store.parent.mkdir(parents=True, exist_ok=True)
    lock_path = str(store) + '.lock'
    with open(lock_path, 'a+') as handle:
        fcntl.flock(handle.fileno(), fcntl.LOCK_EX)
        try:
            yield
        finally:
            fcntl.flock(handle.fileno(), fcntl.LOCK_UN)


def _read_store(store_path):
    raw = _read(store_path)
    ship_when_done = raw.get('shipWhenDone')
    launch_delivery = raw.get('launchDelivery')
    return {
        'schemaVersion': 1,
        'shipWhenDone': dict(ship_when_done) if isinstance(ship_when_done, dict) else {},
        'launchDelivery': dict(launch_delivery) if isinstance(launch_delivery, dict) else {},
    }


def _write_store(store_path, data):
    store = Path(store_path)
    store.parent.mkdir(parents=True, exist_ok=True)
    descriptor, temporary = tempfile.mkstemp(dir=str(store.parent), prefix='.ship-consent-')
    try:
        os.chmod(temporary, 0o600)
        with os.fdopen(descriptor, 'w') as handle:
            json.dump(data, handle)
        os.replace(temporary, store)
    except OSError:
        try:
            os.unlink(temporary)
        except OSError:
            pass
        raise


def set_choice(run_dir, enabled, *, config_dir=None):
    runs_dir, run_id = _split_run_dir(run_dir)
    store_path = consent_store_path(runs_dir, config_dir=config_dir)
    with _consent_lock(store_path):
        store = _read_store(store_path)
        if enabled:
            store['shipWhenDone'][run_id] = {
                'schemaVersion': 1, 'runId': run_id, 'enabled': True, 'updatedAt': _now(),
            }
        else:
            store['shipWhenDone'].pop(run_id, None)
        _write_store(store_path, store)


def choice_enabled(run_dir, *, config_dir=None):
    runs_dir, run_id = _split_run_dir(run_dir)
    store = _read_store(consent_store_path(runs_dir, config_dir=config_dir))
    entry = store['shipWhenDone'].get(run_id)
    return (isinstance(entry, dict)
            and entry.get('runId') == run_id
            and entry.get('enabled') is True)


def review_intent(run_dir, meta, authority, config_dir=None):
    """Describe the live choice. A matching request selects a watcher, never grants consent."""
    import project_settings
    import run_relationships
    from linked_pr import github_repo, linked_pr_url

    root = Path(run_dir)
    project = meta.get('mainRepoPath')
    if (not project or meta.get('runId') != root.name or meta.get('orchestrationWorker')
            or meta.get('route') not in (None, 'minimal-shell')):
        return {'reason': 'Cannot verify the run and project. Use manual Ship.'}
    source = None
    if run_relationships.has_launch_delivery(root, meta, config_dir=config_dir):
        source = 'composer'
    elif choice_enabled(root, config_dir=config_dir):
        source = 'toggle'
    action = ('merge-and-push' if source == 'composer'
              else project_settings.project_ship_action(project, config_dir))
    info = dict(runId=root.name, project=project, branch=meta.get('branch'),
                choice=source, authority=authority, action=action)
    try:
        origin = subprocess.run(['git', '-C', project, 'remote', 'get-url', '--push', '--all', 'origin'],
                                capture_output=True, timeout=5)
        if origin.returncode:
            if source == 'composer' or origin.returncode != 2:
                return dict(info, reason='Cannot verify origin. Check the destination before Ship.')
            info['action'] = action = 'merge'
        if action != 'merge':
            if len(origin.stdout.splitlines()) != 1:
                return dict(info, reason='Check the push destinations before manual Ship.')
            info['destination'] = github_repo(origin.stdout.decode().strip()) or 'origin'
            info['originDigest'] = hashlib.sha256(origin.stdout).hexdigest()
        if action == 'pr' and linked_pr_url(meta):
            info.update(action='pr-push', pr=linked_pr_url(meta))
        # A current-message requirement rules out any advance choice. The
        # agent must also apply all other project instructions before requesting Ship.
        policy = hashlib.sha256()
        for directory in sorted({project, meta.get('repoPath') or project}):
            for name in ('AGENTS.md', 'CLAUDE.md'):
                try:
                    rules = (Path(directory) / name).read_text()
                except FileNotFoundError:
                    continue
                policy.update(hashlib.sha256(rules.encode()).digest())
                if re.search(r'(?:current|this|same)\s+(?:message|request|turn)', rules, re.I):
                    return dict(info, reason='Ask in Chat for a specific current request for this action.')
        info['policyDigest'] = policy.hexdigest()
    except (OSError, UnicodeError, subprocess.TimeoutExpired):
        return dict(info, reason='Cannot verify project instructions or destination. Use manual Ship.')
    if not source:
        return dict(info, reason='No active server choice. Ask for this action at manual Ship.')
    info['intent'] = hashlib.sha256(json.dumps(info, sort_keys=True).encode()).hexdigest()
    return info


def handoff_matches(run_dir, meta, authority, source, action, config_dir):
    if meta.get('phase') != SHIP_REVIEW:
        return True
    request = meta.get('shipHandoff')
    if not request or not authority:
        return False
    intent = review_intent(run_dir, meta, authority, config_dir)
    return (intent.get('choice') == source and intent.get('action') == action
            and request == intent.get('intent'))


def enabled_run_ids(runs_dir, *, config_dir=None):
    store = _read_store(consent_store_path(runs_dir, config_dir=config_dir))
    return [
        run_id for run_id, entry in store['shipWhenDone'].items()
        if isinstance(entry, dict) and entry.get('runId') == run_id and entry.get('enabled') is True
    ]


def record_launch_delivery(run_dir, consent, *, config_dir=None):
    runs_dir, run_id = _split_run_dir(run_dir)
    store_path = consent_store_path(runs_dir, config_dir=config_dir)
    with _consent_lock(store_path):
        store = _read_store(store_path)
        store['launchDelivery'][run_id] = dict(consent)
        _write_store(store_path, store)


def clear_launch_delivery(run_dir, *, config_dir=None):
    runs_dir, run_id = _split_run_dir(run_dir)
    store_path = consent_store_path(runs_dir, config_dir=config_dir)
    if not os.path.exists(store_path):
        return
    with _consent_lock(store_path):
        store = _read_store(store_path)
        if run_id in store['launchDelivery']:
            store['launchDelivery'].pop(run_id, None)
            _write_store(store_path, store)


def launch_delivery_record(run_dir, *, config_dir=None):
    runs_dir, run_id = _split_run_dir(run_dir)
    store = _read_store(consent_store_path(runs_dir, config_dir=config_dir))
    entry = store['launchDelivery'].get(run_id)
    return dict(entry) if isinstance(entry, dict) else None


def launch_delivery_run_ids(runs_dir, *, config_dir=None):
    store = _read_store(consent_store_path(runs_dir, config_dir=config_dir))
    return [
        run_id for run_id, entry in store['launchDelivery'].items()
        if isinstance(entry, dict)
    ]


def _write(path, data):
    descriptor, temporary = tempfile.mkstemp(dir=os.path.dirname(path), prefix='.ship-when-done-')
    try:
        with os.fdopen(descriptor, 'w') as handle:
            json.dump(data, handle)
        os.replace(temporary, path)
    except OSError:
        try:
            os.unlink(temporary)
        except OSError:
            pass
        raise


def _remove(path):
    try:
        os.remove(path)
    except FileNotFoundError:
        pass


class Service:
    def __init__(self, context):
        self.context = context

    def _runs(self):
        return str(self.context['runs_dir']())

    def _config_dir(self):
        getter = self.context.get('config_dir')
        return getter() if callable(getter) else None

    def _run_dir(self, run_id):
        return os.path.join(self._runs(), run_id)

    def enabled(self, run_id):
        return choice_enabled(self._run_dir(run_id), config_dir=self._config_dir())

    def changes(self, run_id):
        """Each time this run's Ship when done was turned on or off, oldest
        first: `{id, at, enabled}`. Chat receives them as `autoMergeChanges`."""
        saved = _read(os.path.join(self._run_dir(run_id), CHANGES_FILE)).get('changes')
        return [entry for entry in saved if isinstance(entry, dict)] if isinstance(saved, list) else []

    def _record_change(self, run_id, enabled, change_id):
        """Keep one flip. The choice is already saved, so a failure here is
        only printed."""
        changes = self.changes(run_id)
        if not change_id or any(entry.get('id') == change_id for entry in changes):
            change_id = uuid.uuid4().hex
        change = {'id': change_id, 'at': _moment(), 'enabled': enabled}
        try:
            _write(os.path.join(self._run_dir(run_id), CHANGES_FILE),
                   {'schemaVersion': 1, 'changes': [*changes, change][-CHANGES_MAX:]})
        except OSError as error:
            print('Ship when done %s: could not record the change: %s' % (run_id, error), file=sys.stderr)
            return None
        return change

    def set_enabled(self, run_id, enabled):
        """Turning it on again clears a stopped attempt, so the next tick
        tries the Ship action once more."""
        self.change(run_id, enabled)
        return True

    def change(self, run_id, enabled, change_id=None):
        """Save the choice and return the flip it recorded for Chat, under the
        id the page drew its badge with, or None when nothing changed."""
        run_dir = self._run_dir(run_id)
        changed = self.enabled(run_id) is not enabled
        _remove(os.path.join(run_dir, ATTEMPT_FILE))
        set_choice(run_dir, enabled, config_dir=self._config_dir())
        _remove(os.path.join(run_dir, CHOICE_FILE))
        return self._record_change(run_id, enabled, change_id) if changed else None

    def available(self, meta):
        """A review run never reaches Ship, so its Chat offers no Ship when done."""
        return meta.get('route') != 'external' and not self.context['is_review_run'](meta)

    def view(self, run_id):
        """What Chat's button shows: whether it is offered and on, which Ship
        action it will take, and why the last attempt stopped."""
        attempt = _read(os.path.join(self._run_dir(run_id), ATTEMPT_FILE))
        meta = self.context['run_meta'](run_id) or {}
        is_queued = self.context.get('run_is_merge_queued')
        queued = bool(is_queued(run_id, meta)) if is_queued else False
        error = attempt.get('error') if attempt.get('state') == 'blocked' else None
        if queued or error == 'run is already queued':
            error = None
        at_manual_review = meta.get('phase') == SHIP_REVIEW and meta.get('status') == 'awaiting-gate'
        enabled = self.enabled(run_id)
        available = (self.available(meta)
                     and self.context['run_is_live'](run_id)
                     and (not at_manual_review or enabled))
        preview_fn = self.context.get('ship_preview')
        preview = preview_fn(meta) if callable(preview_fn) else None
        action = (preview.get('action') if isinstance(preview, dict) and preview.get('action')
                  else self.context['ship_action'](meta))
        result = {'available': available, 'enabled': available and enabled,
                  'action': action,
                  'error': error if available else None}
        if isinstance(preview, dict):
            for key in ('target', 'targetSource', 'noRemote', 'prUrl', 'blocker', 'deploy'):
                if preview.get(key) not in (None, False, ''):
                    result[key] = preview[key]
        if available and not enabled:
            changes = self.changes(run_id)
            if changes and changes[-1].get('enabled') is False:
                result['explicitOff'] = True
        return result

    def watch_tick(self, names=None):
        """Start the build for any completed plan that has Ship when done on, and
        ship every run waiting at its Ship stop, once per digest."""
        root = self._runs()
        active = enabled_run_ids(root, config_dir=self._config_dir())
        if names is None:
            choices = iter(active)
        else:
            allowed = set(names)
            choices = (name for name in active if name in allowed)
        for run_id in choices:
            attempt_path = os.path.join(self._run_dir(run_id), ATTEMPT_FILE)
            skip_digest = _read(attempt_path).get('digest')
            wanted = lambda run_id=run_id: self.enabled(run_id)
            result = self.context['ship_at_landing_stop'](
                run_id, skip_digest=skip_digest, wanted=wanted)
            if result is None and self.context.get('start_plan_at_plan_stop'):
                result = self.context['start_plan_at_plan_stop'](
                    run_id, skip_digest=skip_digest, wanted=wanted)
            if result is None:
                continue
            try:
                _write(attempt_path, {**result, 'updatedAt': _now()})
            except OSError as error:
                print('Ship when done %s: could not record the attempt: %s' % (run_id, error), file=sys.stderr)
            if result.get('error'):
                print('Ship when done %s: %s' % (run_id, result['error']), file=sys.stderr)

    def handle(self, handler, method, path):
        raw_path, _, query = path.partition('?')
        if not query:
            handler_path = getattr(handler, 'path', '')
            if isinstance(handler_path, str) and '?' in handler_path:
                query = handler_path.partition('?')[2]
        if PROJECT_ROUTE.match(raw_path):
            if method != 'GET':
                return False
            preview_fn = self.context.get('project_ship_preview')
            if not callable(preview_fn):
                return False
            repo = (parse_qs(query).get('repo') or [''])[0].strip()
            if not repo:
                handler.json_error(400, 'missing repo', False)
                return True
            preview = preview_fn(repo)
            if preview is None:
                handler.json_error(404, 'unknown project', False)
                return True
            handler._respond(200, json.dumps(preview).encode(), 'application/json',
                             {'Cache-Control': 'no-store'})
            return True
        match = ROUTE.match(raw_path)
        if not match or method not in ('GET', 'POST'):
            return False
        run_id = match.group(1)
        answer = {}
        if not os.path.isdir(self._run_dir(run_id)):
            handler.json_error(404, 'no such run', False)
            return True
        if method == 'POST':
            # Turning it on consents to delivery, so only Orc's own pages may,
            # never a cross-site page or an MCP/bot request.
            if (not self.context['origin_may_mutate'](handler.headers)
                    or self.context['is_app_request'](handler)):
                handler.json_error(403, 'Turn Ship when done on or off from the run’s Chat in Orc.', False)
                return True
            options = handler.read_json_object(4096)
            if options is None or not isinstance(options.get('enabled'), bool):
                handler.json_error(400, 'expected {enabled: true|false}', False)
                return True
            change_id = options.get('changeId')
            if change_id is not None and not (isinstance(change_id, str) and CHANGE_ID.match(change_id)):
                handler.json_error(400, 'changeId must be 32 hex characters', False)
                return True
            with self.context['run_mutation_lock'](run_id):
                if not self.context['run_is_live'](run_id):
                    handler.json_error(409, 'this run has already finished', False)
                    return True
                meta = self.context['run_meta'](run_id) or {}
                if options['enabled'] and not self.enabled(run_id) and meta.get('phase') == SHIP_REVIEW and meta.get('status') == 'awaiting-gate':
                    handler.json_error(409, 'Choose a Ship action in the local review to deliver this build.', False)
                    return True
                if options['enabled'] and not self.available(meta):
                    handler.json_error(400, 'A review run never ships, so it has no Ship when done.', False)
                    return True
                try:
                    recorded = self.change(run_id, options['enabled'], change_id)
                except OSError:
                    handler.json_error(500, 'could not save Ship when done')
                    return True
            answer['change'] = recorded
        handler._respond(200, json.dumps({**self.view(run_id), **answer}).encode(), 'application/json',
                         {'Cache-Control': 'no-store'})
        return True
