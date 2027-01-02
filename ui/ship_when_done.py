"""Ship when done: a run whose Chat turned it on starts its build automatically
once its plan completes (carrying Ship when done onto the launched build run),
and takes its project's Ship action the moment it reaches its Ship stop. Core's
watch loop calls `watch_tick`; `start_plan_at_plan_stop` and
`ship_at_landing_stop` do the work, so this service keeps each run's choice,
the outcome of the last attempt, and each time the choice was turned on or off,
which Chat shows as badges. It also keeps two choices for each project, so
every window and device agrees: one for the builds a prompt box starts, one for
its plans. Delivery consent is
stored outside run folders so agents cannot grant themselves automatic
delivery."""
import contextlib
import copy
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

import ship_destination
import stat_cache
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
_CHAT_CHANGES = stat_cache.FileCache(stat_cache.read_json, limit=128)
CHANGE_ID = re.compile(r'[a-f0-9]{32}\Z')
ROUTE = re.compile(r'^/api/(?:ship-when-done|auto-merge)/runs/([A-Za-z0-9][A-Za-z0-9._-]{0,199})$')
PROJECT_ROUTE = re.compile(r'^/api/ship-when-done/project$')
# A sentence, blank line or new list item ends a rule. A soft wrap doesn't.
INSTRUCTION = re.compile(r'\S.*?(?:[.!?](?=\s)|\n(?=[ \t]*(?:\n|[-*+]\s|\d+[.)]\s))|\Z)', re.S)
CURRENT_MESSAGE = re.compile(r'\b(?:current|this|same)\s+(?:message|request|turn)\b', re.I)
DELIVERY_OR_CONSENT = re.compile(
    r'\b(?:push\w*|merg(?:e\w*|ing)|ship\w*|deliver\w*|publish\w*|prs?|pull\s+requests?|'
    r'consent|permission|approv\w*|authori[sz]\w*|explicit\w*|(?:ask|asked|told|instructed)\s+in)\b', re.I)
# Where a project's choice was made, as its page says it. `copy` is one an older
# Orc kept in a browser, handed up without a press.
PLACES = ('composer', 'plan', 'popup')
COPY = 'copy'


def _now():
    return time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())


def _moment():
    """Now, to the millisecond: Chat places a change between transcript items by it."""
    return datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')


def _seconds(moment):
    """A saved time as seconds, 0 for one that is missing or unreadable."""
    try:
        return datetime.fromisoformat(str(moment).replace('Z', '+00:00')).timestamp()
    except ValueError:
        return 0


def _device(headers):
    """What the request came from: a phone or tablet, Orc's app or a browser.
    Orc on an iPhone names both, and the phone says more."""
    agent = headers.get('User-Agent') or ''
    for name, device in (('iPhone', 'iPhone'), ('iPad', 'iPad'), ('Android', 'Android'), ('OrcApp', 'app')):
        if name in agent:
            return device
    return 'browser' if agent else None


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
    destinations = raw.get('destinations')
    projects = raw.get('projects')
    return {
        'schemaVersion': 1,
        'shipWhenDone': dict(ship_when_done) if isinstance(ship_when_done, dict) else {},
        'launchDelivery': dict(launch_delivery) if isinstance(launch_delivery, dict) else {},
        'destinations': dict(destinations) if isinstance(destinations, dict) else {},
        'projects': dict(projects) if isinstance(projects, dict) else {},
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


def destination(project, runs_dir, *, config_dir=None):
    """Where the person said this project ships while it had no remote
    (ship_destination.py), or None."""
    store = _read_store(consent_store_path(runs_dir, config_dir=config_dir))
    return ship_destination.clean(store['destinations'].get(ship_destination.project_key(project)))


def save_destinations(entries, runs_dir, *, config_dir=None):
    store_path = consent_store_path(runs_dir, config_dir=config_dir)
    with _consent_lock(store_path):
        store = _read_store(store_path)
        store['destinations'].update(entries)
        _write_store(store_path, store)


def _choice(entry):
    return entry if isinstance(entry, dict) and isinstance(entry.get('enabled'), bool) else None


def _plans_choice(entry):
    """The plans' own choice in a project's saved `entry`. An older Orc kept one
    choice for plans and prompt boxes, which stands for plans unless the new-run
    box made it."""
    if not isinstance(entry, dict):
        return None
    if 'plans' in entry:
        return _choice(entry['plans'])
    return _choice(entry) if entry.get('place') != 'composer' else None


def project_choice(project, runs_dir, *, plans=False, config_dir=None):
    """The saved `{enabled, updatedAt, place, device}` that says whether the
    builds a prompt box starts in this project ship when done, or with `plans`
    the builds of its plans. None when nobody has said."""
    store = _read_store(consent_store_path(runs_dir, config_dir=config_dir))
    entry = store['projects'].get(ship_destination.project_key(project))
    return (_plans_choice if plans else _choice)(entry)


def save_project_choices(projects, enabled, runs_dir, *, plans=False, if_unset=False, place=None, device=None,
                         config_dir=None):
    """Save the choice for `projects`, with where it was made, for their `plans`
    or for the builds a prompt box starts. Neither changes the other. With
    `if_unset`, a project that holds either stays as it is."""
    store_path = consent_store_path(runs_dir, config_dir=config_dir)
    with _consent_lock(store_path):
        store = _read_store(store_path)
        for key in map(ship_destination.project_key, projects):
            saved = store['projects'].get(key)
            choice = {'enabled': enabled, 'updatedAt': _moment(),
                      **({'place': place} if place else {}), **({'device': device} if device else {})}
            if if_unset:
                # An older Orc's copy, from when both were one choice.
                if not _choice(saved) and not _plans_choice(saved):
                    store['projects'][key] = choice
            elif plans:
                store['projects'][key] = {**(saved if isinstance(saved, dict) else {}), 'plans': choice}
            else:
                store['projects'][key] = {**choice, 'plans': _plans_choice(saved)}
        _write_store(store_path, store)


def review_intent(run_dir, meta, authority, config_dir=None):
    """Describe the live choice. A matching request selects a watcher, never grants consent."""
    import project_settings
    import run_relationships
    from linked_pr import github_repo, linked_pr_url

    root = Path(run_dir)
    project = meta.get('mainRepoPath')
    from linked_pr import amp_manual
    if amp_manual(meta):
        return {'reason': 'Review the Amp return and choose how to deliver it at manual Ship.'}
    if meta.get('continuedFrom') or meta.get('continuation') or meta.get('continuationImport'):
        return {'reason': 'Linked continuations require manual Ship.'}
    if (not project or meta.get('runId') != root.name or meta.get('orchestrationWorker')
            or meta.get('route') not in (None, 'minimal-shell')):
        return {'reason': 'Cannot verify the run and project. Use manual Ship.'}
    project_path = os.path.expanduser(project)
    repo_path = os.path.expanduser(meta.get('repoPath') or project)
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
        origin = subprocess.run(['git', '-C', project_path, 'remote', 'get-url', '--push', '--all', 'origin'],
                                capture_output=True, timeout=5)
        missing = origin.returncode == 2
        url = None if missing else origin.stdout.decode().strip()
        # A repository the person chose and Orc has yet to create counts as the
        # push destination already.
        chosen = destination(project, root.parent, config_dir=config_dir) if source == 'toggle' else None
        info['action'] = action = ship_destination.landing(chosen, url, action)
        if not ship_destination.applies(chosen, url):
            chosen = None
        if origin.returncode and not chosen:
            if source == 'composer' or not missing:
                return dict(info, reason='Cannot verify origin. Check the destination before Ship.')
            info['action'] = action = 'merge'
        if action != 'merge':
            if not (chosen and missing) and len(origin.stdout.splitlines()) != 1:
                return dict(info, reason='Check the push destinations before manual Ship.')
            info['destination'] = (ship_destination.full_name(chosen) if chosen else github_repo(url)) or 'origin'
            info['originDigest'] = (ship_destination.digest(chosen) if chosen
                                    else hashlib.sha256(origin.stdout).hexdigest())
        if action == 'pr' and linked_pr_url(meta):
            info.update(action='pr-push', pr=linked_pr_url(meta))
        # A current-message requirement rules out any advance choice. The
        # agent must also apply all other project instructions before requesting Ship.
        policy = hashlib.sha256()
        for directory in sorted({project_path, repo_path}):
            for name in ('AGENTS.md', 'CLAUDE.md'):
                try:
                    rules = (Path(directory) / name).read_text()
                except FileNotFoundError:
                    continue
                policy.update(hashlib.sha256(rules.encode()).digest())
                # Unrelated instructions like "summarize this turn" don't veto delivery.
                for rule in INSTRUCTION.finditer(rules):
                    match = CURRENT_MESSAGE.search(rules, *rule.span())
                    if not match or not DELIVERY_OR_CONSENT.search(rules, *rule.span()):
                        continue
                    line = rules.count('\n', 0, match.start()) + 1
                    location = 'project' if directory == project_path else 'worktree'
                    request = {'pr': 'open the PR', 'pr-push': 'push to the linked PR',
                               'merge': 'merge', 'merge-and-push': 'merge and push',
                               'yeet': 'merge, push and settle'}.get(info['action'], 'ship')
                    return dict(info, reason=f'Check {name}:{line} in the {location}. Ask in Chat to {request}.')
        info['policyDigest'] = policy.hexdigest()
    except (OSError, UnicodeError, subprocess.TimeoutExpired):
        return dict(info, reason='Cannot verify project instructions or destination. Use manual Ship.')
    if not source:
        return dict(info, reason='No active server choice. Ask for this action at manual Ship.')
    info['intent'] = hashlib.sha256(json.dumps(info, sort_keys=True).encode()).hexdigest()
    return info


def review_eligibility(run_dir, meta, authority, source, action, config_dir):
    if meta.get('phase') != SHIP_REVIEW:
        return {'ok': True}
    if not authority:
        return {'ok': False, 'reason': 'Delivery authority is missing. Ship manually.'}
    intent = review_intent(run_dir, meta, authority, config_dir)
    if intent.get('intent'):
        if intent.get('choice') == source and intent.get('action') == action:
            return {'ok': True}
        if intent.get('choice') != source:
            return {'ok': False, 'otherSource': True}
    return {'ok': False, 'reason': intent.get('reason') or 'Ship when done could not verify this run. Ship manually.'}


def handoff_matches(run_dir, meta, authority, source, action, config_dir):
    return bool(review_eligibility(run_dir, meta, authority, source, action, config_dir)['ok'])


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


@contextlib.contextmanager
def watch_run(run_id):
    """One broken run must not abort every subsequent delivery on every tick."""
    try:
        yield
    except Exception as error:
        print('Ship when done %s: %r' % (run_id, error), file=sys.stderr)


class Service:
    def __init__(self, context):
        self.context = context
        self.destinations = ship_destination.Service({
            **(context.get('ship_destination') or {}),
            'read': lambda project: destination(project, self._runs(), config_dir=self._config_dir()),
            'save': self.save_destinations,
            'waiting': self.waiting_at_ship,
            'enabled': self.enabled,
            'record_attempt': self.record_attempt,
            'ship': lambda run_id: self.watch_tick([run_id]),
            'origin_may_mutate': context.get('origin_may_mutate'),
            'is_app_request': context.get('is_app_request'),
        })

    def _runs(self):
        return str(self.context['runs_dir']())

    def _config_dir(self):
        getter = self.context.get('config_dir')
        return getter() if callable(getter) else None

    def _run_dir(self, run_id):
        return os.path.join(self._runs(), run_id)

    def enabled(self, run_id):
        # An older Chat could turn this on even for a No project plan. Its
        # watcher must not start a build, nor may Start pass the choice on.
        return (choice_enabled(self._run_dir(run_id), config_dir=self._config_dir())
                and not (self.context['run_meta'](run_id) or {}).get('noProject'))

    def changes(self, run_id, *, for_chat=False):
        """Each time this run's Ship when done was turned on or off, oldest
        first: `{id, at, enabled}`. Chat receives them as `autoMergeChanges`."""
        path = os.path.join(self._run_dir(run_id), CHANGES_FILE)
        data = _CHAT_CHANGES.get(path) if for_chat else _read(path)
        saved = data.get('changes') if isinstance(data, dict) else None
        rows = [entry for entry in saved if isinstance(entry, dict)] if isinstance(saved, list) else []
        return copy.deepcopy(rows) if for_chat else rows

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

    def _turned_off_since(self, run_id, choices):
        """Whether the person turned this run off after the last of its
        projects' `choices` was saved. The latest one wins."""
        changes = self.changes(run_id)
        return (bool(changes) and changes[-1].get('enabled') is False
                and _seconds(changes[-1].get('at')) >= max(_seconds((row.get('changed') or {}).get('at')) for row in choices))

    def _projects(self, run_id=None, repo=None):
        find = (self.context.get('ship_destination') or {}).get('projects')
        return find(run_id, repo) if find else None

    def project_choices(self, projects, *, plans=False):
        """`{project, saved, changed}` for each, as pages read what Orc holds for
        prompt boxes or for `plans`. `changed` is when and where a saved one was
        made: `{at, place, device}`. `saved` is None only while Orc holds neither
        choice, which is when a page hands up an older copy."""
        rows = []
        for project in projects:
            find = lambda plans: project_choice(project, self._runs(), plans=plans, config_dir=self._config_dir())
            entry = find(plans)
            rows.append({'project': project, 'saved': entry['enabled'], 'changed': {
                'at': entry.get('updatedAt'), 'place': entry.get('place'), 'device': entry.get('device')}}
                if entry else {'project': project, 'saved': False if find(not plans) else None})
        return rows

    def ships_when_started(self, run_id):
        """Whether a build started from this plan ships when done: the plan's own
        choice, else its projects' for plans when they all agree and have somewhere
        to go."""
        if self.enabled(run_id):
            return True
        projects = self._projects(run_id)
        return bool(projects) and self._saved_on(run_id, self.project_choices(projects, plans=True), self.destinations.view(projects))

    def _saved_on(self, run_id, choices, destinations):
        return (all(row['saved'] for row in choices) and not destinations['needed']
                and not self._turned_off_since(run_id, choices))

    def _turn_off_waiting_plans(self, projects):
        """Turn off each plan nobody has started that Chat had set to build and
        ship in one of `projects`. Turning their plans off is the later choice."""
        keys = set(map(ship_destination.project_key, projects))
        waiting = lambda run_id: ((self.context['run_meta'](run_id) or {}).get('route') == 'planning-session'
                                  and self.context['run_is_live'](run_id) and self.enabled(run_id))
        for run_id in enabled_run_ids(self._runs(), config_dir=self._config_dir()):
            if not waiting(run_id) or keys.isdisjoint(map(ship_destination.project_key, self._projects(run_id) or [])):
                continue
            with self.context['run_mutation_lock'](run_id):
                if waiting(run_id):
                    self.change(run_id, False)

    def waiting_at_ship(self, projects):
        """The enabled runs of `projects` waiting at Ship review with delivery authority."""
        keys = set(projects)
        waiting = []
        for run_id in enabled_run_ids(self._runs(), config_dir=self._config_dir()):
            meta = self.context['run_meta'](run_id) or {}
            project = meta.get('mainRepoPath')
            if (meta.get('phase') == SHIP_REVIEW and project
                    and ship_destination.project_key(project) in keys
                    and self.context['authority_digest'](run_id)):
                waiting.append(run_id)
        return waiting

    def save_destinations(self, entries, waiting=None):
        """Save where projects ship and clear stopped attempts for runs waiting
        at Ship review, so choosing again lets them try once more."""
        if waiting is None:
            waiting = self.waiting_at_ship(entries)
        save_destinations(entries, self._runs(), config_dir=self._config_dir())
        for run_id in waiting:
            with self.context['run_mutation_lock'](run_id):
                meta = self.context['run_meta'](run_id) or {}
                if meta.get('phase') != SHIP_REVIEW or not self.context['authority_digest'](run_id):
                    continue
                _remove(os.path.join(self._run_dir(run_id), ATTEMPT_FILE))

    def refusal(self, meta):
        """Why this run cannot offer or turn on Ship when done."""
        if meta.get('noProject'):
            return 'Ship when done needs a project'
        if any(meta.get(key) for key in ('continuation', 'continuedFrom', 'continuationImport')):
            return 'Linked continuations require manual Ship.'
        if meta.get('route') == 'external' or self.context['is_review_run'](meta):
            return 'A review run never ships, so it has no Ship when done.'
        return None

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
        available = (not self.refusal(meta)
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
        projects = self._projects(run_id) if available else None
        saved_on = False
        if projects:
            destination_view = self.destinations.view(projects)
            if destination_view['projects']:
                result['destination'] = destination_view
            result['projectChoices'] = self.project_choices(projects, plans=True)
            saved_on = self._saved_on(run_id, result['projectChoices'], destination_view)
        if available and not enabled and saved_on:
            result['projectSaved'] = True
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
            with watch_run(run_id):
                attempt_path = os.path.join(self._run_dir(run_id), ATTEMPT_FILE)
                skip_digest = _read(attempt_path).get('digest')
                wanted = lambda run_id=run_id: self.enabled(run_id)
                result = self.context['ship_at_landing_stop'](
                    run_id, skip_digest=skip_digest, wanted=wanted)
                if result is None and self.context.get('start_plan_at_plan_stop'):
                    result = self.context['start_plan_at_plan_stop'](
                        run_id, skip_digest=skip_digest, wanted=wanted)
                if result is not None:
                    self.record_attempt(run_id, result)

    def record_attempt(self, run_id, result):
        """Keep how the last try ended: Chat shows its error, and the same
        review is not tried twice."""
        try:
            _write(os.path.join(self._run_dir(run_id), ATTEMPT_FILE), {**result, 'updatedAt': _now()})
        except OSError as error:
            print('Ship when done %s: could not record the attempt: %s' % (run_id, error), file=sys.stderr)
        if result.get('error'):
            print('Ship when done %s: %s' % (run_id, result['error']), file=sys.stderr)

    def _save_project(self, handler):
        """Save a prompt box's choice for `repo`, or a plan's for the plans of
        every project `run` builds in."""
        if (not self.context['origin_may_mutate'](handler.headers)
                or self.context['is_app_request'](handler)):
            handler.json_error(403, 'Turn Ship when done on or off from its page in Orc.', False)
            return True
        options = handler.read_json_object(4096)
        if (options is None or not isinstance(options.get('enabled'), bool)
                or not isinstance(options.get('ifUnset', False), bool)):
            handler.json_error(400, 'expected {repo or run, enabled: true|false}', False)
            return True
        if_unset, place = options.get('ifUnset', False), options.get('place')
        plans = options.get('repo') is None
        projects = self._projects(options.get('run'), options.get('repo'))
        if not projects:
            handler.json_error(404, 'unknown project', False)
            return True
        try:
            # First, so the plans' choice is the later of the two.
            if plans and not options['enabled'] and not if_unset:
                self._turn_off_waiting_plans(projects)
            save_project_choices(projects, options['enabled'], self._runs(), plans=plans, if_unset=if_unset,
                                 place=COPY if if_unset else place if place in PLACES else None,
                                 device=_device(handler.headers), config_dir=self._config_dir())
        except OSError:
            handler.json_error(500, 'could not save Ship when done')
            return True
        changed = self.context.get('project_choice_changed')
        if changed:
            changed()
        handler._respond(200, json.dumps({'projectChoices': self.project_choices(projects, plans=plans)}).encode(),
                         'application/json', {'Cache-Control': 'no-store'})
        return True

    def handle(self, handler, method, path):
        raw_path, _, query = path.partition('?')
        if not query:
            handler_path = getattr(handler, 'path', '')
            if isinstance(handler_path, str) and '?' in handler_path:
                query = handler_path.partition('?')[2]
        if raw_path == ship_destination.ROUTE:
            return self.destinations.handle(handler, method, raw_path, parse_qs(query))
        if PROJECT_ROUTE.match(raw_path):
            if method == 'POST':
                return self._save_project(handler)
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
                if options['enabled'] and (reason := self.refusal(meta)):
                    handler.json_error(400, reason, False)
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
