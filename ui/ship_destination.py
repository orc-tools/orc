"""Where Ship when done takes a project that has no remote yet: a new GitHub
repository, that and a first Cloudflare deploy, or this computer only.

The choice is saved per project beside the runs' own delivery consent
(ship_when_done.py), so an agent cannot write one. Nothing is created when it is
saved: the first run that reaches Ship with it creates the repository, and the
merge that follows pushes and deploys as it does for any other project."""
import hashlib
import json
import os
import re
import sys
import threading
import time

from project_settings import PUSH_SHIP_ACTIONS

ROUTE = '/api/ship-when-done/destination'
CHOICES = ('github', 'device')
REPO = re.compile(r'[A-Za-z0-9][A-Za-z0-9-]*/(?!\.{1,2}\Z)[A-Za-z0-9_.][A-Za-z0-9_.-]{0,99}(?<!\.git)\Z', re.IGNORECASE)
ELSEWHERE = 'Open Orc on the computer that holds this project to put it on GitHub.'
STALE = 'The projects this ships changed. Close this and choose again.'
BUSY = 'Orc is creating the repository now. Choose again once it has finished, or turn Ship when done off to stop it.'


class DestinationError(Exception):
    """A choice Orc cannot save or follow, in words for the person."""


def project_key(project):
    return os.path.realpath(os.path.expanduser(project))


def clean(entry):
    """A saved choice with only the fields this module knows, or None."""
    if not isinstance(entry, dict) or 'github' not in entry:
        return None
    github, cloudflare, left = _repository(entry['github']), entry.get('cloudflare'), _repository(entry.get('left'))
    if entry['github'] is not None and not github:
        return None
    if not (github and isinstance(cloudflare, dict) and isinstance(cloudflare.get('id'), str) and cloudflare['id']):
        cloudflare = None
    else:
        cloudflare = {'id': cloudflare['id'], 'name': str(cloudflare.get('name') or 'Cloudflare')}
    return {'github': github, 'cloudflare': cloudflare, **({'left': left} if left and not github else {}),
            **{key: entry[key] for key in ('chosenAt', 'connectedAt') if isinstance(entry.get(key), str)}}


def _repository(saved):
    if not isinstance(saved, dict) or not repo_full_name(saved.get('owner'), saved.get('name')):
        return None
    return {'owner': saved['owner'], 'name': saved['name'], 'private': saved.get('private') is not False}


def repo_full_name(owner, name):
    """owner/name when GitHub would take it, else None."""
    full = '%s/%s' % (owner, name) if isinstance(owner, str) and isinstance(name, str) else ''
    return full if REPO.match(full) else None


def full_name(entry):
    return '%(owner)s/%(name)s' % entry['github']


def _is_remote(repository, origin):
    from linked_pr import github_repo
    return bool(repository and origin) and (github_repo(origin) or '').lower() == (
        '%(owner)s/%(name)s' % repository).lower()


def unfinished(entry, origin):
    """The repository that became this project's remote before a build could
    ship to it, or None. Its name is settled; the rest can still change."""
    if not entry or entry.get('connectedAt'):
        return None
    repository = entry['github'] or entry.get('left')
    return repository if _is_remote(repository, origin) else None


def applies(entry, origin):
    """Whether a saved choice still says where this project ships. `origin` is
    the project's remote URL, None while it has none. A project whose remote
    points somewhere else, or was removed after Orc connected it, follows its
    own Ship settings."""
    if not entry or not entry['github']:
        return False
    if origin is None:
        return not entry.get('connectedAt')
    return _is_remote(entry['github'], origin)


def pending(entry, origin):
    """Whether Orc has yet to create, push or connect the chosen repository."""
    return applies(entry, origin) and not entry.get('connectedAt')


def stays(entry, origin):
    """Whether the person kept the project on this device after its repository
    was made, so nothing may push to the remote it left behind."""
    return bool(unfinished(entry, origin)) and not entry['github']


def landing(entry, origin, action):
    """How Ship when done lands a build whose project's own action is `action`:
    a chosen repository needs one that pushes, a project that stays never does."""
    if stays(entry, origin):
        return 'merge'
    return 'merge-and-push' if pending(entry, origin) and action not in PUSH_SHIP_ACTIONS else action


def digest(entry):
    """What a run was reviewed against. It is the same before and after the
    repository exists, so creating it never voids the review."""
    return hashlib.sha256(json.dumps(
        {'github': entry['github'], 'cloudflare': entry['cloudflare']}, sort_keys=True).encode()).hexdigest()


def public(entry):
    """The choice as pages and agents see it."""
    if not entry:
        return None
    return {'github': full_name(entry) if entry['github'] else None,
            'private': entry['github']['private'] if entry['github'] else None,
            'cloudflare': bool(entry['cloudflare'])}


def _now():
    return time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())


class Service:
    """The dialog's route, and the step that creates the repository at Ship."""

    def __init__(self, context):
        self.context = context
        self._lock = threading.Lock()
        self._busy = set()

    def spawn(self, work):
        threading.Thread(target=work, name='ship-destination', daemon=True).start()

    # -- what the pages show --

    def view(self, projects):
        """The projects no build has shipped anywhere yet, and what was chosen
        for each. One whose repository is already there names it."""
        rows = []
        for project in projects:
            entry = self.context['read'](project)
            origin = self.context['origin'](project)
            made = unfinished(entry, origin)
            if origin is not None and not made:
                continue
            if entry and entry['github'] and not pending(entry, origin):
                entry = None
            folder = os.path.basename(project.rstrip('/')) or project
            rows.append({'key': project_key(project), 'name': folder,
                         'suggestedName': self.context['suggested_name'](folder), 'chosen': public(entry),
                         **({'repository': '%(owner)s/%(name)s' % made, 'private': made['private']} if made else {})})
        return {'needed': any(row['chosen'] is None for row in rows), 'projects': rows}

    # -- saving a choice --

    def choose(self, projects, data):
        """Save the dialog's answer for `projects`, the ones the server found."""
        choice, rows = data.get('choice'), data.get('projects')
        if choice not in CHOICES or not isinstance(rows, list) or not all(isinstance(row, dict) for row in rows):
            raise DestinationError('Choose what Ship when done should do.')
        shown = {row['key']: project for project in projects for row in self.view([project])['projects']}
        if not shown or sorted(str(row.get('key')) for row in rows) != sorted(shown):
            raise DestinationError(STALE)
        if not self._take(shown):
            raise DestinationError(BUSY)
        try:
            self._save(choice, rows, data, shown)
        finally:
            self._release(shown)

    def _save(self, choice, rows, data, shown):
        before = {key: self.context['read'](project) for key, project in shown.items()}
        made = {key: unfinished(before[key], self.context['origin'](project)) for key, project in shown.items()}
        github, cloudflare = {}, None
        if choice == 'github':
            new = [row for row in rows if not made[row['key']]]
            for row in new:
                if not repo_full_name(data.get('owner'), row.get('name')):
                    raise DestinationError('Use letters, numbers, dots, dashes and underscores.')
                github[row['key']] = {'owner': data['owner'], 'name': row['name'],
                                      'private': data.get('private') is not False}
            if len({entry['name'].lower() for entry in github.values()}) != len(new):
                raise DestinationError('Give each repository its own name.')
            github.update({key: repository for key, repository in made.items() if repository})
            if data.get('cloudflare') is True:
                cloudflare = self._account()
                if not cloudflare:
                    raise DestinationError('Connect Cloudflare first, then choose again.')
        if not cloudflare:
            for key, project in shown.items():
                if made[key] and before[key]['cloudflare']:
                    self.context['deploy_first'](project, None)
        self.context['save']({key: {'github': github.get(key), 'cloudflare': cloudflare, 'chosenAt': _now(),
                                    **({'left': made[key]} if made[key] and choice == 'device' else {})}
                              for key in shown})

    def _take(self, keys):
        """Claim these projects, so a choice never changes under the step that
        is following it. False while another step holds one."""
        with self._lock:
            if self._busy.intersection(keys):
                return False
            self._busy.update(keys)
            return True

    def _release(self, keys):
        with self._lock:
            self._busy.difference_update(keys)

    def _account(self):
        """The Cloudflare account a deploy would go to, ``{"id", "name"}``."""
        found = self.context['cloudflare']()
        return found.get('account') if found.get('state') == 'ready' else None

    # -- creating it, at Ship --

    def publish(self, run_id, project, attempt):
        """Create the project's repository on a thread, then ship the run. A
        first push can take minutes, so neither the watch loop nor the run's
        lock waits for it. `attempt` is recorded with the error when it fails."""
        keys = [project_key(project)]
        if not self._take(keys):
            return

        def work():
            try:
                error = self._create(run_id, project)
            except Exception as failure:  # noqa: BLE001 - Chat must hear of it
                print('Ship when done %s: %r' % (run_id, failure), file=sys.stderr)
                error = str(failure) or 'Orc could not create the repository.'
            finally:
                self._release(keys)
            if error:
                self.context['record_attempt'](run_id, {**attempt, 'state': 'blocked', 'error': error})
            else:
                self.context['ship'](run_id)
        self.spawn(work)

    def _create(self, run_id, project):
        """Returns why it stopped, or None. Every step is skipped once done."""
        entry = self.context['read'](project)
        if not self.context['enabled'](run_id) or not pending(entry, self.context['origin'](project)):
            return None
        if not self.context['may_create']():
            return 'Open the local Orc app to put this project on GitHub.'
        if entry['cloudflare'] and (self._account() or {}).get('id') != entry['cloudflare']['id']:
            return ('Cloudflare is not connected to the %s account any more. Connect it and try again, or change where this ships.'
                    % entry['cloudflare']['name'])
        wanted = lambda: self.context['enabled'](run_id)
        body, _status = self.context['create'](project, full_name(entry), entry['github']['private'], wanted)
        if body.get('error') or not wanted():
            return body.get('error')
        return self.connect(project, entry)

    def connect(self, project, entry):
        """What a project's later merges need once its repository exists: Merge
        and push as its Ship action, and Cloudflare told to deploy it."""
        if entry['cloudflare']:
            error = self.context['deploy_first'](project, entry['cloudflare']['id'])
            if error:
                return error
        self.context['save_ship_action'](project)
        self.context['save']({project_key(project): {**entry, 'connectedAt': _now()}})
        return None

    def create_by_hand(self, project, owner, name, private):
        """Set up GitHub on the Ship bar. The repository it makes is the chosen
        one from here on, whatever name it was given. Nothing is deployed for
        it: that waits for a build that ships with Ship when done on."""
        keys = [project_key(project)]
        if not self._take(keys):
            return {'error': BUSY}, 409
        try:
            entry = self.context['read'](project)
            follows = pending(entry, self.context['origin'](project))
            # Read before the remote exists: these runs were reviewed without it.
            waiting = self.context['waiting'](keys) if follows else []
            body, status = self.context['create'](project, '%s/%s' % (owner, name), private)
            if follows and (status == 200 or body.get('created')):
                self.context['save']({keys[0]: {**entry, 'github': {'owner': owner, 'name': name, 'private': private}}},
                                     waiting)
            return body, status
        finally:
            self._release(keys)

    # -- HTTP --

    def handle(self, handler, method, path, query):
        if path != ROUTE or method not in ('GET', 'POST'):
            return False
        local = self.context['is_local'](handler)
        github_desktop = self.context['github_desktop'](handler)
        data = {key: values[0] for key, values in query.items()} if method == 'GET' else None
        if method == 'POST':
            # It decides what gets published, so only Orc's own pages may choose.
            if not self.context['origin_may_mutate'](handler.headers) or self.context['is_app_request'](handler):
                handler.json_error(403, 'Choose where this ships from its page in Orc.', False)
                return True
            data = handler.read_json_object(16 * 1024)
            if data is None:
                handler.json_error(400, 'Choose what Ship when done should do.', False)
                return True
        projects = self.context['projects'](data.get('run'), data.get('repo'))
        if projects is None:
            handler.json_error(404, 'Orc could not find that project. Refresh and try again.', False)
            return True
        if method == 'POST':
            if data.get('choice') == 'github':
                if not (github_desktop and handler.headers.get('Origin') and self.context['may_create']()):
                    handler.json_error(403, ELSEWHERE, False)
                    return True
                if data.get('cloudflare') is True and not local:
                    handler.json_error(403, 'Choose Cloudflare on the computer that holds this project.', False)
                    return True
            try:
                self.choose(projects, data)
            except DestinationError as error:
                handler.json_error(409, str(error), False)
                return True
            except OSError:
                handler.json_error(500, 'Orc could not save that. Try again.')
                return True
        # Which account is connected is for the person at this computer.
        cloudflare = self.context['cloudflare']() if local else {'state': 'off'}
        body = {**self.view(projects), 'local': local,
                'linkedComputer': self.context['computer']() if github_desktop and not local else None,
                'cloudflare': {'state': cloudflare['state'], 'account': (cloudflare.get('account') or {}).get('name')}}
        handler._respond(200, json.dumps(body).encode(), 'application/json', {'Cache-Control': 'no-store'})
        return True
