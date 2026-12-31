import base64
import binascii
from dataclasses import dataclass, field
from http.client import HTTPException
import io
import json
import math
from pathlib import Path
import re
from urllib.parse import quote, urlencode

import peer_link


LINKED_OPERATION_PATH = '/api/mcp/linked-operation'
COMPUTER_ID = {'type': 'string', 'pattern': r'^(self|[0-9a-f]{%d})$' % peer_link.ID_LENGTH,
               'description': 'ID from computers.list. Omit to use the connected computer.'}
SCOPES = ('orc:read', 'orc:write', 'orc:deliver', 'orc:admin')
MAX_RESULT_BYTES = 15 * 1024 * 1024
MAX_BINARY_BYTES = 10 * 1024 * 1024
STRING = {'type': 'string', 'maxLength': 262144}
NULLABLE_STRING = {'type': ['string', 'null'], 'maxLength': 262144}
BOOLEAN = {'type': 'boolean'}
OBJECT = {'type': 'object'}
IDENTITY = {'type': 'string', 'pattern': r'^[A-Za-z0-9][A-Za-z0-9_.-]{0,255}$'}


def enum(*values):
    return {'type': 'string', 'enum': list(values)}


def array(items=STRING, maximum=1000):
    return {'type': 'array', 'items': items, 'maxItems': maximum}


def schema(properties=None, required=()):
    return {'type': 'object', 'properties': properties or {},
            'required': list(required), 'additionalProperties': False}


class OperationError(ValueError):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


@dataclass
class OperationResult:
    data: object
    status: int = 200
    content_type: str = 'application/json'
    headers: dict = field(default_factory=dict)

    def envelope(self):
        return {'status': self.status, 'data': self.data, 'contentType': self.content_type}


def validate(value, spec, path='arguments'):
    kind = spec.get('type')
    types = kind if isinstance(kind, list) else [kind] if kind else []
    matches = {
        'object': isinstance(value, dict), 'array': isinstance(value, list),
        'string': isinstance(value, str), 'boolean': type(value) is bool,
        'integer': type(value) is int, 'null': value is None,
        'number': type(value) in (int, float) and math.isfinite(value),
    }
    if types and not any(matches.get(t, False) for t in types):
        raise OperationError(400, path + ': invalid type')
    if 'enum' in spec and value not in spec['enum']:
        raise OperationError(400, path + ': unknown value')
    if type(value) in (int, float):
        if value < spec.get('minimum', -math.inf) or value > spec.get('maximum', math.inf):
            raise OperationError(400, path + ': outside allowed range')
    if isinstance(value, dict):
        properties = spec.get('properties', {})
        for key in spec.get('required', []):
            if key not in value:
                raise OperationError(400, path + ': missing ' + key)
        if spec.get('additionalProperties') is False and value.keys() - properties.keys():
            raise OperationError(400, path + ': unknown fields')
        for key, item in value.items():
            if key in properties:
                validate(item, properties[key], path + '.' + key)
    if isinstance(value, list):
        if len(value) > spec.get('maxItems', 10000):
            raise OperationError(400, path + ': too many items')
        for item in value:
            validate(item, spec.get('items', {}), path + '[]')
    if isinstance(value, str):
        if len(value) > spec.get('maxLength', 262144) or len(value) < spec.get('minLength', 0):
            raise OperationError(400, path + ': invalid length')
        if 'pattern' in spec and not re.fullmatch(spec['pattern'], value):
            raise OperationError(400, path + ': invalid identity or path')


@dataclass(frozen=True)
class OperationSpec:
    name: str
    description: str
    method: str
    route: str
    input_schema: dict
    scope: str = 'orc:read'
    native: bool = False
    binary: bool = False
    fixed: dict = field(default_factory=dict)
    plugin: str = None

    def descriptor(self, *, linked_only=False):
        read = self.scope == 'orc:read'
        description = self.description
        conditional = []
        if self.name == 'runs.start':
            conditional = [{'argument': 'launchAction', 'equals': 'ship', 'scopes': ['orc:deliver']}]
        if self.native:
            description += ' Requires the connected Orc desktop app.'
        inputs = self.input_schema
        if self.name != 'computers.list':
            inputs = {**inputs, 'properties': {**inputs['properties'], 'computerId': COMPUTER_ID}}
        if linked_only:
            description += f' Requires a linked computer with the {self.plugin} plugin enabled.'
            inputs['required'] = [*inputs['required'], 'computerId']
            inputs['properties']['computerId'] = {'type': 'string', 'pattern': r'^[0-9a-f]{%d}$' % peer_link.ID_LENGTH,
                                                 'description': 'Linked computer ID from computers.list.'}
        return {'name': self.name, 'description': description,
                'inputSchema': inputs, 'requiredScopes': [self.scope],
                'conditionalScopes': conditional,
                'annotations': {'readOnlyHint': read, 'destructiveHint': not read,
                                'idempotentHint': self.method == 'GET',
                                'openWorldHint': True},
                'nativeRequired': self.native}


# Operations served by an app plugin, by name prefix: each answers 404 and
# stays out of the catalog while its plugin is absent or disabled.
PLUGIN_OPERATIONS = {'prs.': 'pull-requests'}


def build_catalog(runtime):
    import app_plugins
    plugin_ops = dict(PLUGIN_OPERATIONS)
    policy = app_plugins.catalog_policy()
    if policy is not None and hasattr(policy, 'plugin_operation_prefixes'):
        plugin_ops.update(policy.plugin_operation_prefixes())
    specs = []
    seen_names = set()

    def add(name, method, route, props=None, required=(), scope='orc:read',
            description=None, native=False, binary=False, fixed=None):
        if name in seen_names:
            raise ValueError('duplicate operation name: ' + name)
        seen_names.add(name)
        properties = dict(props or {})
        path_keys = re.findall(r'{(\w+)}', route)
        for key in path_keys:
            properties.setdefault(key, IDENTITY)
        specs.append(OperationSpec(name, description or name.replace('.', ' ').replace('_', ' ').capitalize() +
                                   '. Uses the same validation and run-state guards as the Orc app.',
                                   method, route, schema(properties, (*path_keys, *required)),
                                   scope, native, binary, fixed or {},
                                   next((plugin for prefix, plugin in plugin_ops.items()
                                         if name.startswith(prefix)), None)))

    launch = dict(agent=enum(*runtime['NEW_CONV_AGENTS']), mode=enum(*runtime['NEW_CONV_MODES']),
                  prompt=STRING, repo=STRING, launchAction=enum('start', 'ship'), transport=NULLABLE_STRING,
                  permissionMode=NULLABLE_STRING, model=NULLABLE_STRING, effort=NULLABLE_STRING,
                  fast={'type': ['boolean', 'string']}, now=BOOLEAN,
                  design={'type': ['boolean', 'object', 'null']},
                  evals={'type': ['array', 'object', 'null']},
                  meetingPrep={'type': ['object', 'null']},
                  prReview={'type': ['boolean', 'null']},
                  requestId=NULLABLE_STRING,
                  orchestration=BOOLEAN, orchestrationPreset=NULLABLE_STRING,
                  plannerLaunch={'type': ['object', 'null']},
                  tickets=array(IDENTITY, 20), account=NULLABLE_STRING, claudeAccount=NULLABLE_STRING,
                  startAfter=NULLABLE_STRING, buildOn=NULLABLE_STRING)
    add('computers.list', 'GET', '/api/link', description='List this computer and its direct links, with MCP '
        'availability. Pass an id as computerId to another tool to work on that computer only.')
    add('runs.list', 'GET', '/api/runs', description='List Orc runs and their current app state.')
    add('agents.compatibility', 'GET', '/api/harness-compat',
        description='Read the last check that each installed agent CLI still works with '
                    'Orc: each installed and newest release, the releases not checked and why, and the '
                    'warnings that need the user. Read-only.')
    add('runs.get', 'GET', '/api/runs/{runId}', description='Read one existing Orc run, using a validated run identity.')
    add('runs.start', 'POST', '/api/new-conversation', launch, ('agent', 'mode', 'prompt', 'repo'), 'orc:write',
        'Start an Orc conversation in a configured project. Returns launchId and reserved run identity. '
        'With orchestration enabled, agent and model must match the lead of orchestrationPreset, '
        'or of the first preset when omitted; a preset with only lead and no task roles skips '
        'Orchestrate for change runs. A plan (orc-plan or orc-plan-session) naming orchestrationPreset '
        'also sends the lead, and launches on the preset\'s planner when it has one that can run here; '
        'its build then starts on that lead. Ship additionally requires orc:deliver.')
    add('launches.get', 'GET', '/api/new-conversation/{launchId}')
    add('runs.update', 'PATCH', '/api/runs/{runId}',
        dict(title={'type': 'string', 'minLength': 1, 'maxLength': 60},
             status=enum(*sorted(runtime['EDITABLE_STATUSES'])), prUrl=STRING), scope='orc:write')
    add('runs.delete', 'DELETE', '/api/runs/{runId}', scope='orc:write')
    for suffix, props in {
        'merge-queue': {}, 'tasks': {}, 'follow-ups': {}, 'skills': {},
        'chat': {'since': STRING}, 'activity': {'gatePage': STRING},
        'cost': {}, 'waterfall': {}, 'merge-blocker': {}, 'files': {'path': STRING, 'q': STRING},
        'file': {'path': STRING}, 'pull-request': {'url': STRING}, 'terminal/tabs': {},
        'chat-image': {'path': STRING, 'image': STRING},
        'checks': {}, 'branch-changes': {}, 'earlier-deliveries': {},
        'pr-review': {}, 'pr-round': {}, 'factory': {}, 'mcp': {},
    }.items():
        name = {
            'merge-queue': 'merge_queue_status',
            'pr-review': 'pr_review_card',
            'mcp': 'mcp_servers',
        }.get(suffix, suffix.replace('-', '_').replace('/', '_'))
        add('runs.' + name, 'GET', '/api/runs/{runId}/' + suffix,
            props, binary=suffix == 'chat-image')
    add('runs.earlier_delivery_pr', 'GET', '/api/runs/{runId}/earlier-deliveries/{number}/pr',
        {'number': {'type': 'string', 'pattern': r'^[1-9][0-9]{0,8}$'}})
    add('runs.artifact_read', 'GET', '/api/runs/{runId}/artifact', {'path': STRING}, ('path',),
        description='Read at most 256 KiB of a text artifact inside the run directory; rejects traversal and symlink escapes.')
    add('runs.artifact_feedback', 'GET', '/runs/{runId}/artifact-feedback')
    add('runs.landing_actions', 'GET', '/runs/{runId}/landing-actions',
        {'page': enum(runtime['RECAP_TAB'], runtime['PRESENT_TAB'], runtime['SHIP_TAB'])}, ('page',), fixed={'action': 'push-main'})

    review = dict(schemaVersion={'type': 'integer', 'enum': [1]}, idempotencyKey=STRING,
                  sourceDigest=STRING, generation=STRING, answers=OBJECT, text=STRING,
                  selectedFeedbackDraftIds=array(STRING, 500), feedbackBatchId={'type': ['string', 'null']},
                  delivery=enum('send', 'copy'), intent=enum('approve', 'revise', 'confirm-decisions', 'answer'))
    actions = {
        'chat-send': (dict(text=STRING), ('text',)),
        'chat-stop': (dict(backgroundOnly=BOOLEAN), ()), 'chat-resume-queue': ({}, ()),
        'chat-send-now': (dict(id=STRING), ('id',)),
        'chat-retry': (dict(turn=STRING), ('turn',)),
        'chat-unstick': (dict(mode=enum('auto', 'continue', 'fresh_session')), ()),
        'answer-question': (dict(text=STRING, action=enum('dismiss'), questionId=STRING,
                                 requestId=STRING, turnId=STRING, threadId=STRING, version=STRING, answers=OBJECT), ()),
        'send-answers': (dict(text=STRING, action=enum('pr', 'pr-push', 'pr-replies', 'feedback', 'bring-to-main',
                             'resolve-conflicts'),
                             authorityDigest=STRING, receiptDigest=STRING, gateGeneration=STRING, gatePage=STRING), ('text',)),
        'send-failed': (dict(deliveryIdentity=OBJECT), ('deliveryIdentity',)),
        'plan-review-submit': (review, ('schemaVersion', 'idempotencyKey', 'sourceDigest', 'generation', 'answers', 'text', 'intent')),
        'clarification-review-submit': (review, ('schemaVersion', 'idempotencyKey', 'sourceDigest', 'generation', 'answers', 'text', 'intent')),
        'question-set-submit': (dict(kind=STRING, generation=STRING, answers=OBJECT, notes=STRING, chatSubmission=STRING,
                                     delivery=enum('send', 'copy')), ('kind', 'generation', 'answers')),
        'send-review': (dict(body=STRING, comments=array(OBJECT, 100)), ()),
        'open-session': ({}, ()), 'reopen-session': (dict(focus=BOOLEAN), ()),
        'open-terminal': (dict(type=STRING), ()),
        'terminal-tab': (dict(action=enum('focus', 'create', 'rename', 'close'), tabId=STRING, label=STRING), ('action',)),
        'run-script': (dict(id=STRING), ('id',)),
        'worktree-launch': (dict(command=STRING), ('command',)),
        'open-in': (dict(editor=STRING, action=STRING, path=STRING), ()),
        'needs-you-run': (dict(artifact=STRING, command=STRING), ('command',)),
        'needs-you-open': (dict(command=STRING), ('command',)),
        'session': (dict(action=enum('close', 'kill')), ('action',)),
        'rescue': (dict(agent=enum(*runtime['NEW_CONV_AGENTS']), model=STRING, effort=STRING,
                        fast={'type': ['boolean', 'string']}, account=STRING, claudeAccount=STRING,
                        expectedOwner=STRING, expectedGeneration=STRING, prompt=STRING,
                        recoveryNotes=schema({key: {'type': 'string', 'maxLength': 4000}
                            for key in ('outcome', 'decisions', 'checks', 'failedHypotheses', 'nextStep')})),
                   ('agent', 'expectedOwner')),
        'fork': (dict(project=STRING, text=STRING, agent=STRING, model=STRING, effort=STRING, allowDuplicate=BOOLEAN,
                      account=STRING, claudeAccount=STRING, orchestration=BOOLEAN, token=STRING, launchToken=STRING,
                      mode=enum(*runtime['CONTEXT_CHILD_MODES'])), ()),
        'follow-up': (dict(text=STRING, agent=enum(*runtime['NEW_CONV_AGENTS']), account=STRING, claudeAccount=STRING,
                           model=STRING, effort=STRING, orchestration=BOOLEAN, childRunId=IDENTITY,
                           takeOver=BOOLEAN, newRun=BOOLEAN, task=STRING, project=STRING, allowDuplicate=BOOLEAN,
                           mode=enum(*runtime['CONTEXT_CHILD_MODES'])), ()),
        'cancel': (dict(reason=STRING, evalsParentId=IDENTITY, evalsWinnerId=IDENTITY), ()), 'restore': ({}, ()), 'push-main': ({}, ()), 'deploy-retry': ({}, ()),
        'deploy-dismiss': (dict(undo=BOOLEAN), ()), 'deploy-setup-dismiss': ({}, ()),
        'planning-start': (dict(step={'type': 'integer', 'minimum': 1}, each=BOOLEAN, now=BOOLEAN, queue=BOOLEAN, evals={'type': 'object'},
                                agent=enum(*runtime['NEW_CONV_AGENTS']), model=STRING, effort=STRING,
                                fast={'type': ['boolean', 'string']}, permissionMode=STRING,
                                account=STRING, claudeAccount=STRING, orchestration=BOOLEAN, orchestrationPreset=STRING,
                                timeLimitHours={'type': ['number', 'null']}), ()),
        'planning-pick': (dict(designRound={'type': 'integer', 'minimum': 1},
                               round={'type': 'integer', 'minimum': 1}, option=enum(*'ABCDEF')),
                          ('designRound', 'round', 'option')),
        'planning-skip': (dict(step={'type': 'integer', 'minimum': 1}, group=BOOLEAN, undo=BOOLEAN), ('step',)),
        'plan-reveal': ({}, ()),
        'sibling': (dict(repo=STRING, task=STRING, agent=enum(*runtime['NEW_CONV_AGENTS']), model=STRING,
                         effort=STRING, fast={'type': ['boolean', 'string']}, permissionMode=STRING,
                         account=STRING, claudeAccount=STRING, orchestration=BOOLEAN, orchestrationPreset=STRING),
                    ('repo', 'task')),
        'review-action': (dict(reviewAction=enum('close'), resultDigest=STRING), ()),
        'link': (dict(op=enum('add', 'remove'), targetRunId=IDENTITY, type=STRING), ('op', 'targetRunId')),
        'pr-body': (dict(path=STRING, text=STRING), ('path', 'text')),
        'pr-body-update': (dict(digest={'type': 'string', 'pattern': '^[0-9a-f]{64}$'}), ('digest',)),
        'update-from-base': ({}, ()),
        'pr-replies': (dict(card=STRING, body=STRING, skipped=BOOLEAN), ('card',)),
        'pr-reply-post': (dict(card=STRING, round={'type': 'integer', 'minimum': 1}, body=STRING),
                          ('card', 'round', 'body')),
        'pr-review': (dict(target=STRING, body=STRING, kept=BOOLEAN, digest=STRING), ('target',)),
        'pr-review-post': (dict(event=enum('REQUEST_CHANGES', 'COMMENT', 'APPROVE'),
                                digest={'type': 'string', 'pattern': '^[0-9a-f]{64}$'},
                                commit={'type': 'string', 'pattern': '^[0-9a-f]{40}$'}), ('event', 'digest')),
        'reviewer-request': ({}, ()),
        'focus': (dict(action=enum('prioritise', 'start', 'pause', 'pause-until-idle', 'resume')), ('action',)),
        'start-now': ({}, ()),
        'merge-queue': (dict(receiptDigest=STRING, authorityDigest=STRING, action=enum('enqueue-merge'), pushAfterMerge=BOOLEAN, closePaneAfterMerge=BOOLEAN, skipDeploy=BOOLEAN, shipAction=enum('merge', 'merge-and-push', 'yeet')), ()),
        'merge-queue-retry': ({}, ()),
        'merge-queue-resolve': ({}, ()),
        'merge-queue-repair': ({}, ()),
        'merge-participant': (dict(participantId=STRING, receiptDigest=STRING, authorityDigest=STRING), ('participantId',)),
        'evals-judge': ({}, ()),
        'evals-pick': (dict(childRunId=STRING), ('childRunId',)),
        'delivery-groups': (dict(sourceDigest=STRING, tickets=array(schema(dict(ticketId=STRING, groupId=STRING, branch=STRING, baseBranch=STRING), ('ticketId', 'groupId', 'branch', 'baseBranch')))), ('sourceDigest', 'tickets')),
        'artifact-feedback-draft': (dict(action=enum('create', 'delete', 'clear', 'restore'), draft=OBJECT, draftId=STRING, id=STRING, artifactKey=STRING,
                                         draftIds=array(STRING)), ()),
        'artifact-feedback-submit': (dict(batchId=STRING, draftIds=array(STRING), overallNote=STRING), ()),
        'worktree-app': (dict(action=enum('start', 'stop', 'restart', 'cleanup'), serverId=STRING), ('action',)),
        'child-runs': (dict(list=BOOLEAN, items=array(STRING, 50), kind=enum('plan', 'build', 'review', 'question'),
                            project=STRING, plan=OBJECT, build=OBJECT,
                            persistentMinutes={'type': ['integer', 'null'], 'minimum': 1, 'maximum': 1440},
                            shipWhenDone=BOOLEAN, images=array(STRING, 12), allowDuplicate=BOOLEAN,
                            after=array(IDENTITY, 8), order=IDENTITY), ()),
        'detach-parent': (dict(undo=BOOLEAN), ()),
        'merge-branch': (dict(branch=STRING, pin=BOOLEAN), ()),
        'run-wait': (dict(action=enum('continue', 'stop')), ('action',)),
        'ship-reverify': ({}, ()),
        'ship-reverify-fix': ({}, ()),
        'manual-step': (dict(id=STRING, state=enum('open', 'done', 'skipped'), done=BOOLEAN), ('id',)),
        'check-fix': (dict(links=array(schema(dict(checkId=STRING, fixRunId=IDENTITY), ('checkId', 'fixRunId')), 100)), ('links',)),
        'pr-updates-seen': ({}, ()),
        'pr-update-addressed': (dict(id=STRING), ('id',)),
        'pr-update-dismissed': (dict(id=STRING, undo=BOOLEAN), ('id',)),
        'read': ({}, ()),
    }
    action_descriptions = {
        'planning-pick': 'Select a published design for Start run without sending feedback or starting work.',
        'pr-replies': 'Save one drafted review reply: its text, or skipped true to leave it off the PR when the others post.',
        'pr-reply-post': 'Post one drafted review reply to GitHub, after the round\'s commits are pushed.',
        'restore': 'Undo Cancel: put a cancelled run back at the status it had, off the Settled shelf. '
                   'Its agent starts again on the next message.',
        'update-from-base': 'Update from main on the PR card: merge the PR\'s base into its branch and push, or hand '
                            'a conflict to the run\'s agent, which stops before pushing.',
        'focus': 'Schedule or pause a run: prioritise or start in the priority queue, or pause, pause-until-idle, or resume.',
    }
    action_names = {'read': 'mark_read'}
    delivery = {'send-answers', 'push-main', 'deploy-retry', 'merge-queue', 'merge-queue-retry', 'merge-queue-resolve', 'merge-queue-repair', 'merge-participant', 'evals-pick',
                'delivery-groups', 'send-review', 'pr-review-post', 'pr-reply-post', 'pr-body-update', 'update-from-base', 'reviewer-request'}
    admin = {'run-script', 'needs-you-run', 'worktree-app', 'worktree-launch'}
    native = {'open-session', 'open-terminal', 'open-in', 'needs-you-open'}
    for action, (props, required) in actions.items():
        scope = 'orc:deliver' if action in delivery else 'orc:admin' if action in admin else 'orc:write'
        op_name = 'runs.' + action_names.get(action, action.replace('-', '_'))
        add(op_name, 'POST', '/runs/{runId}/' + action,
            props, required, scope, description=action_descriptions.get(action), native=action in native)
    for action, props, required in (
        ('cancel', dict(taskId=IDENTITY), ('taskId',)),
        ('configure', dict(enabled=BOOLEAN), ('enabled',)),
        ('delegate', dict(text=STRING, kind=enum('research', 'review'), project=STRING,
                          agent=STRING, model=STRING, effort=STRING, requestId=STRING), ('text', 'requestId')),
    ):
        add('tasks.' + action, 'POST', '/runs/{runId}/tasks', props, required, 'orc:write', fixed={'action': action})
    add('gates.save_answers', 'POST', '/runs/{runId}/{answerFile}',
        dict(answerFile=STRING, answers=OBJECT, generation={'type': 'string', 'pattern': r'\d{8}-\d{6}(?:-\d+)?'}), ('answers',), 'orc:write')
    specs[-1].input_schema['properties']['answerFile'] = enum(*sorted(runtime['ANSWER_FILES']))
    add('runs.follow_up_delete', 'DELETE', '/runs/{runId}/follow-ups/{itemId}', scope='orc:write')
    add('runs.terminal_close', 'DELETE', '/runs/{runId}/terminal', {'tab': {'type': 'integer'}}, scope='orc:write')
    add('runs.merge_queue_remove', 'DELETE', '/runs/{runId}/merge-queue', scope='orc:deliver')
    add('runs.merge_queue_clear', 'POST', '/api/runs/{runId}/merge-queue/clear', scope='orc:deliver',
        description='Remove every removable run from the merge queue for this run\'s project.')

    note = schema({key: {'type': 'number'} for key in ('x', 'y', 'w', 'h', 'z')}, ('x', 'y', 'w', 'h', 'z'))
    note['type'] = ['object', 'null']
    # Tickets carry no project or composer settings. Both are still accepted so
    # an older caller's ticket is not refused; the server ignores them.
    ticket = dict(project=dict(STRING, description='Ignored: tickets carry no project.'), status=STRING, body=STRING, rank={'type': ['number', 'null']},
                  note=note, launch={'description': 'Ignored: tickets carry no composer settings.'},
                  runId=IDENTITY, unlinkRunId=IDENTITY, clientRequestId=STRING)
    add('tickets.list', 'GET', '/api/tickets', dict(full=BOOLEAN))
    add('tickets.get', 'GET', '/api/tickets/{ticketId}')
    ticket_images_max = runtime.get('TICKET_IMAGES_MAX') or runtime['tickets_api'].TICKET_IMAGES_MAX
    add('tickets.create', 'POST', '/api/tickets', dict(ticket, images=array(STRING, ticket_images_max)),
        scope='orc:write', description='Create a ticket. images takes the references attachments_upload returned.')
    add('tickets.update', 'POST', '/api/tickets/{ticketId}',
        dict(ticket, addImages=array(STRING, ticket_images_max),
             removeImages=array(STRING, ticket_images_max)),
        scope='orc:write',
        description='Update a ticket. addImages takes references attachments_upload returned; removeImages takes stored image filenames.')
    add('tickets.delete', 'POST', '/api/tickets/{ticketId}/delete', scope='orc:write')
    add('tickets.image_read', 'GET', '/api/ticket-images/{filename}', binary=True)
    add('tickets.run', 'POST', '/api/tickets/{ticketId}/run',
        dict(project=STRING, **{key: launch[key] for key in
                                ('agent', 'mode', 'transport', 'permissionMode', 'effort', 'account', 'claudeAccount')}),
        ('project', 'agent', 'mode'), scope='orc:write',
        description='Start a run from a ticket in project, a configured project path. Tickets name no project.')
    for name, route, props, scope, required in (
        ('projects.status', '/api/repo-status', dict(project=array(STRING), commits=BOOLEAN), 'orc:read', ()),
        ('projects.delete_preview', '/api/project-delete', dict(project=STRING), 'orc:admin', ()),
        ('projects.worktree_server', '/api/worktree-server', dict(project=STRING), 'orc:read', ()),
        ('projects.check_path', '/api/check-path', dict(path=STRING), 'orc:admin', ()),
        ('projects.path_complete', '/api/path-complete', dict(prefix=STRING), 'orc:admin', ()),
        ('projects.github_repos', '/api/github-repos', dict(q=STRING), 'orc:admin', ()),
        ('config.get', '/api/config', {}, 'orc:read', ()),
        ('priority_runs.get', '/api/priority-runs', {}, 'orc:read', ()),
        ('settings.list', '/api/chat-settings', {}, 'orc:read', ()),
        ('settings.state', '/api/chat-settings/state', {}, 'orc:read', ()),
        ('theme.get', '/api/theme', {}, 'orc:read', ()),
        ('models.list', '/api/model-catalog', {}, 'orc:read', ()),
        ('runs.search', '/api/run-search',
         dict(q=STRING, limit={'type': 'integer', 'minimum': 1, 'maximum': 200},
              offset={'type': 'integer', 'minimum': 0}), 'orc:read', ()),
        ('servers.list', '/api/servers', {}, 'orc:read', ()),
        ('servers.dev_list', '/api/dev-servers', {}, 'orc:read', ()),
        ('servers.log', '/api/servers/log', dict(source=STRING, offset={'type': 'integer', 'minimum': 0}),
         'orc:read', ('source',)),
        ('sessions.restore_candidates', '/api/restore-candidates', dict(ids=STRING), 'orc:read', ()),
        ('skills.list', '/api/skills', dict(repo=STRING, agent=STRING), 'orc:read', ()),
        ('app.status', '/api/app', {}, 'orc:read', ()),
        ('app.changelog', '/api/changelog', {}, 'orc:read', ()),
        ('runs.needs_you', '/api/needs-you/{runId}', {}, 'orc:read', ()),
        ('usage.get', '/api/usage', dict(range=STRING), 'orc:read', ()),
        ('activity.costs', '/api/costs', {}, 'orc:read', ()),
        ('activity.timings', '/api/timings', {}, 'orc:read', ()),
        ('activity.checks', '/api/check-timings', {}, 'orc:read', ()),
        ('activity.year_in_review', '/api/year-in-review/usage',
         dict(year={'type': 'string', 'pattern': r'^\d{4}$'}), 'orc:read', ('year',)),
        ('providers.usage', '/api/provider-usage', dict(refresh=BOOLEAN), 'orc:read', ()),
        ('prs.list', '/api/prs', dict(refresh=BOOLEAN), 'orc:read', ()),
        ('prs.get', '/api/prs/pr', dict(url=STRING), 'orc:read', ()),
        ('prs.repos', '/api/prs/repos', dict(q=STRING, refresh=BOOLEAN), 'orc:read', ()),
        ('prs.run_repos', '/api/prs/run-repos', {}, 'orc:read', ()),
        ('desktop.update_status', '/api/desktop-update', {}, 'orc:read', ()),
        ('sidebar.get', '/api/sidebar-settled', {}, 'orc:read', ()),
        ('storage.get', '/api/storage', {}, 'orc:read', ()),
        ('merge.candidates', '/api/merge-candidates', dict(run=array(IDENTITY)), 'orc:read', ()),
        ('orchestrate.rules_get', '/api/orchestrate/rules', {}, 'orc:read', ()),
        ('instructions.get', '/api/instructions', {}, 'orc:read', ()),
        ('instructions.target', '/api/instructions/target', dict(id=STRING), 'orc:read', ('id',)),
        ('skills_manager.list', '/api/skills-manager', {}, 'orc:read', ()),
        ('skills_manager.get', '/api/skills-manager/skills/{slug}', {}, 'orc:read', ()),
        ('skills_manager.file', '/api/skills-manager/skills/{slug}/files/{path}', dict(path=STRING), 'orc:read', ()),
        ('plugins.list', '/api/app-plugins', {}, 'orc:read', ()),
    ):
        add(name, 'GET', route, props, required, scope=scope)
    for name, route, props, scope, required, description in (
        ('projects.rename', '/api/chat-settings/rename-project', dict(project=STRING, name=STRING),
         'orc:write', ('project', 'name'),
         'Rename an Orc project by configured folder. Changes only its display name, leaving files and GitHub alone.'),
        ('projects.add', '/api/project-add', dict(path=STRING), 'orc:admin', (), None),
        ('projects.clone', '/api/project-clone', dict(repo=STRING, dir=STRING), 'orc:admin', (), None),
        ('projects.delete', '/api/project-delete', dict(project=STRING, confirmationToken=STRING), 'orc:admin', (), None),
        ('config.update', '/api/config', dict(config=OBJECT, baseMtime={'type': ['number', 'null']}), 'orc:admin', (),
         'Save config.json. Send the whole config from config.get with only your change, keep each webhook\'s '
         'hasSecret to keep its saved secret, and pass config.get\'s configMtime as baseMtime. '
         '409 means it changed on disk: get it again. 422 names what the save would drop.'),
        ('power_mode.set', '/api/power-mode',
         dict(mode=enum('standard', 'low'), scope=enum('all', 'new-only'),
              runsAtOnce={'type': ['integer', 'null'], 'minimum': 1, 'maximum': 9}),
         'orc:write', ('mode',),
         'Turn Queue mode on (mode="low", with optional scope="new-only" or "all" and runsAtOnce 1..9) or off (mode="standard").'),
        ('priority_runs.set', '/api/priority-runs', dict(runs=array(IDENTITY, 500)), 'orc:write', ('runs',), None),
        ('settings.set', '/api/chat-settings/change',
         dict(setting=STRING, value={'type': ['string', 'boolean', 'integer']}, source=OBJECT),
         'orc:write', ('setting', 'value'),
         'Change an everyday Orc setting (listed by settings.list) and log an Undo entry.'),
        ('settings.undo', '/api/chat-settings/undo', dict(id=STRING), 'orc:write', ('id',), None),
        ('settings.prefs', '/api/chat-settings/prefs',
         dict(animations=BOOLEAN, sendOffs=BOOLEAN, homeSuggestedActions=BOOLEAN,
              homeRecentlyMerged=BOOLEAN, homeStickyNotes=BOOLEAN, homeReminders=BOOLEAN),
         'orc:write', (), None),
        ('theme.set', '/api/theme',
         dict(mode=enum('system', 'light', 'dark'), funMode=NULLABLE_STRING, basicsAccent=STRING),
         'orc:write', ('mode', 'funMode'), None),
        ('models.visibility', '/api/model-visibility',
         dict(agent=STRING, model=STRING, hidden=BOOLEAN), 'orc:write', ('agent', 'model', 'hidden'), None),
        ('models.pin', '/api/model-pin',
         dict(agent=STRING, model=STRING, pinned=BOOLEAN), 'orc:write', ('agent', 'model', 'pinned'), None),
        ('agents.compatibility_check', '/api/harness-compat/check', {}, 'orc:admin', (), None),
        ('storage.measure', '/api/storage/measure', {}, 'orc:admin', (), None),
        ('storage.ack', '/api/storage/ack', dict(id=STRING), 'orc:write', ('id',), None),
        ('storage.audit', '/api/storage/audit', {}, 'orc:admin', (),
         'List what Auto clean can move to the Bin, by kind, with counts and bytes. Moves nothing.'),
        ('storage.clean', '/api/storage/clean', dict(items=array(enum('scratch', 'runs', 'versions'), 3)), 'orc:admin', ('items',),
         'Move the chosen kinds from storage.audit to the Bin, then measure again.'),
        ('servers.main', '/api/servers/main', dict(project=STRING, action=enum('start', 'stop', 'restart')), 'orc:admin', (), None),
        ('servers.visibility', '/api/servers/visibility', dict(project=STRING, hidden=BOOLEAN), 'orc:write', (), None),
        ('servers.pin', '/api/servers/pin', dict(project=STRING, pinned=BOOLEAN), 'orc:write', (), None),
        ('servers.agent', '/api/servers/agent', dict(kind=enum('setup', 'fix'), project=STRING, path=STRING, agent=STRING, account=STRING, claudeAccount=STRING), 'orc:admin', (), None),
        ('app.navigate', '/api/navigate', dict(fragment=STRING, auto=BOOLEAN, force=BOOLEAN, foreground=BOOLEAN), 'orc:write', (), None),
        ('sidebar.update', '/api/sidebar-settled', {'runId': IDENTITY, 'settled': BOOLEAN, 'import': OBJECT}, 'orc:write', (), None),
        ('usage.record', '/api/usage/events', dict(events=array(OBJECT)), 'orc:write', (), None),
        ('providers.renewal_day', '/api/provider-usage/renewal-day',
         dict(account=STRING, day={'type': ['integer', 'null'], 'minimum': 1, 'maximum': 31}), 'orc:write', (), None),
        ('providers.manual_resets', '/api/provider-usage/manual-resets',
         dict(account=STRING, count={'type': 'integer', 'minimum': 0, 'maximum': 99}, expiresOn=NULLABLE_STRING,
              remindDays={'type': ['integer', 'null'], 'enum': [0, 1, 3, 7, None]}),
         'orc:write', ('account', 'count', 'expiresOn', 'remindDays'),
         'Set how many usage resets a Claude login has, counted by hand, when they expire and when to be reminded.'),
        ('providers.excluded_window', '/api/provider-usage/excluded-window',
         dict(account=STRING, label=STRING, excluded=BOOLEAN), 'orc:write', (), None),
        ('prs.refresh', '/api/prs/refresh', {}, 'orc:write', (), None),
        ('prs.onboarding', '/api/prs/onboarding',
         dict(mode=enum('all', 'selected'), orgs=array(STRING, 200), repos=array(STRING, 1000)), 'orc:write', (), None),
        ('prs.lists', '/api/prs/lists', dict(boardLists=array(OBJECT, 50)), 'orc:write', ('boardLists',), None),
        ('prs.archive', '/api/prs/archive',
         dict(url=STRING, archived=BOOLEAN, seen=STRING, **{'from': STRING}), 'orc:write', ('url', 'archived'), None),
        ('prs.request_reviewer', '/api/prs/reviewer', dict(url=STRING), 'orc:deliver', ('url',), None),
        ('prs.slack_eyes', '/api/prs/eyes', dict(url=STRING), 'orc:deliver', ('url',), None),
        ('prs.slack_done', '/api/prs/done', dict(url=STRING), 'orc:deliver', ('url',), None),
        ('prs.slack_nudge', '/api/prs/nudge', dict(url=STRING), 'orc:deliver', ('url',), None),
        ('prs.resolve_conflict', '/api/prs/resolve-conflict',
         dict(url=STRING, agent=enum(*runtime['NEW_CONV_AGENTS']), model=STRING, effort=STRING),
         'orc:write', ('url',), None),
        ('prs.review', '/api/prs/review',
         dict(url=STRING, agent=enum(*runtime['NEW_CONV_AGENTS']), orchestration=BOOLEAN,
              model=NULLABLE_STRING, effort=NULLABLE_STRING, orchestrationPreset=NULLABLE_STRING,
              linked=array(STRING, 20)),
         'orc:write', (), None),
        # Your eyes in Slack and a reviewer request go out from it, as prs.slack_eyes' do.
        ('prs.review_batch', '/api/prs/review-batch',
         dict(urls=array(STRING, 20), agent=enum(*runtime['NEW_CONV_AGENTS']), orchestration=BOOLEAN,
              model=NULLABLE_STRING, effort=NULLABLE_STRING, orchestrationPreset=NULLABLE_STRING,
              eyes=BOOLEAN, reviewer=BOOLEAN),
         'orc:deliver', ('urls',), None),
        ('prs.merge', '/api/prs/merge', dict(url=STRING, headOid=STRING, method=STRING, base=STRING), 'orc:deliver', (), None),
        ('merge.batch', '/api/merge-batch', dict(runs=array(OBJECT)), 'orc:deliver', (), None),
        ('gallery.create', '/api/gallery-gif', dict(frames=array({'type': 'string', 'maxLength': runtime['GALLERY_GIF_MAX_FRAME_BYTES'] * 2}, runtime['GALLERY_MP4_MAX_FRAMES']), title=STRING, delayCs={'type': 'integer'}, format=enum('gif', 'mp4'), deliver=enum('link', 'download', 'copy'), fps={'type': 'number'}), 'orc:write', (), None),
        ('orchestrate.rules_update', '/api/orchestrate/rules',
         dict(presets=array(OBJECT, 50), routes=OBJECT, preset=STRING), 'orc:admin', (), None),
        ('instructions.save_main', '/api/instructions/main',
         dict(text=STRING, baseDigest=NULLABLE_STRING, revision={'type': ['integer', 'null']}),
         'orc:admin', ('text', 'baseDigest'), None),
        ('instructions.adopt', '/api/instructions/adopt',
         dict(target=STRING, revision={'type': ['integer', 'null']}), 'orc:admin', ('target',), None),
        ('instructions.sync', '/api/instructions/sync',
         dict(targets=array(STRING, 100), overwrite=BOOLEAN, revision={'type': ['integer', 'null']}, expect=OBJECT),
         'orc:admin', (), None),
        ('instructions.exclude', '/api/instructions/exclude',
         dict(target=STRING, excluded=BOOLEAN, revision={'type': ['integer', 'null']}),
         'orc:admin', ('target', 'excluded'), None),
        ('skills_manager.install', '/api/skills-manager/install',
         dict(source=STRING, selectedSubdirs=array(STRING, 100), slug=STRING, scope=STRING,
              targets=array(STRING, 100), projects=array(STRING, 100), overwrite=BOOLEAN,
              revision={'type': ['integer', 'null']}), 'orc:admin', ('source',), None),
        ('skills_manager.create', '/api/skills-manager/create',
         dict(name=STRING, description=STRING, body=STRING, scope=STRING,
              targets=array(STRING, 100), projects=array(STRING, 100),
              revision={'type': ['integer', 'null']}), 'orc:admin', ('name',), None),
        ('skills_manager.sync_all', '/api/skills-manager/sync-all',
         dict(strategy=STRING, revision={'type': ['integer', 'null']}), 'orc:admin', (), None),
        ('skills_manager.undo', '/api/skills-manager/undo',
         dict(token=STRING, revision={'type': ['integer', 'null']}), 'orc:admin', ('token',), None),
        ('skills_manager.check_updates', '/api/skills-manager/check-updates',
         dict(slug=NULLABLE_STRING), 'orc:admin', (), None),
        ('skills_manager.update_all', '/api/skills-manager/update-all', {}, 'orc:admin', (), None),
        ('skills_manager.settings', '/api/skills-manager/settings',
         dict(defaultTargets=array(STRING, 100), caredTargets=array(STRING, 100),
              autoSyncNewAccounts=BOOLEAN, updateCheckInterval=STRING, applyToGlobalSkills=BOOLEAN,
              revision={'type': ['integer', 'null']}), 'orc:admin', (), None),
        ('skills_manager.sync', '/api/skills-manager/skills/{slug}/sync',
         dict(preferredSource=NULLABLE_STRING, revision={'type': ['integer', 'null']}), 'orc:admin', (), None),
        ('skills_manager.update', '/api/skills-manager/skills/{slug}/update',
         dict(revision={'type': ['integer', 'null']}), 'orc:admin', (), None),
        ('skills_manager.configure', '/api/skills-manager/skills/{slug}/configure',
         dict(enabled=BOOLEAN, scope=STRING, targetMode=STRING, targets=array(STRING, 100),
              excludedTargets=array(STRING, 100), projects=array(STRING, 100), sourceUrl=NULLABLE_STRING,
              revision={'type': ['integer', 'null']}), 'orc:admin', (), None),
        ('skills_manager.markdown', '/api/skills-manager/skills/{slug}/markdown',
         dict(text=STRING, baseDigest=NULLABLE_STRING, revision={'type': ['integer', 'null']}),
         'orc:admin', ('text',), None),
        ('skills_manager.delete', '/api/skills-manager/skills/{slug}/delete',
         dict(confirm=BOOLEAN, revision={'type': ['integer', 'null']}), 'orc:admin', (), None),
        ('skills_manager.ignore', '/api/skills-manager/skills/{slug}/ignore',
         dict(ignored=BOOLEAN, revision={'type': ['integer', 'null']}), 'orc:admin', ('ignored',), None),
        ('skills_manager.tidy', '/api/skills-manager/skills/{slug}/tidy',
         dict(kind=STRING, revision={'type': ['integer', 'null']}), 'orc:admin', (), None),
        ('skills_manager.keep', '/api/skills-manager/skills/{slug}/keep',
         dict(digest=STRING, everywhere=BOOLEAN, revision={'type': ['integer', 'null']}),
         'orc:admin', ('digest',), None),
        ('skills_manager.answer', '/api/skills-manager/skills/{slug}/answer',
         dict(answer=enum('copy', 'update', 'keep'), digest=STRING, revision={'type': ['integer', 'null']}),
         'orc:admin', ('answer',), None),
        ('skills_manager.restore', '/api/skills-manager/skills/{slug}/restore',
         dict(token=STRING, revision={'type': ['integer', 'null']}), 'orc:admin', ('token',), None),
        ('plugins.toggle', '/api/app-plugins',
         dict(action=enum('add', 'enable', 'disable'), id=IDENTITY, revision={'type': 'integer'}),
         'orc:admin', ('action', 'id', 'revision'),
         'Add, enable, or disable a bundled Orc app plugin.'),
    ):
        add(name, 'POST', route, props, required, scope=scope, description=description, native=name == 'app.navigate')
    upload = dict(base64={'type': 'string', 'maxLength': 4 * ((MAX_BINARY_BYTES + 2) // 3)},
                  mimeType=enum(*runtime['ATTACHMENT_TYPES']), filename={'type': 'string', 'maxLength': 255})
    for prefix, route in (('attachments', '/api/attachments'), ('runs.attachments', '/runs/{runId}/attachments')):
        add(prefix + '_upload', 'POST', route, upload, ('base64', 'mimeType'), 'orc:write', binary=True)
        add(prefix + '_read', 'GET', route + '/{filename}', binary=True)
        add(prefix + '_delete', 'DELETE', route + '/{filename}', scope='orc:write')
    add('projects.icon', 'GET', '/api/project-icon', dict(project=STRING), ('project',), binary=True)
    add('gallery.read', 'GET', '/api/gallery-gif/{token}', binary=True)
    if policy is not None and hasattr(policy, 'add_plugin_operations'):
        policy.add_plugin_operations(add, runtime['app_plugin_service'])
    return {spec.name: spec for spec in specs}


class ApplicationRequest:
    def __init__(self, method, path, body=b'', headers=None, scopes=()):
        self.command, self.path = method, path
        self.headers = {'Content-Length': str(len(body)), 'Content-Type': 'application/json', **(headers or {})}
        self.rfile = io.BytesIO(body)
        self.scopes = frozenset(scopes)
        self.result = None

    def _lan_gate(self):
        return True

    def _on_lan(self):
        return False

    def _respond(self, status, body=b'', ctype=None, extra_headers=None):
        if len(body) > MAX_RESULT_BYTES:
            raise OperationError(413, 'operation result exceeds the MCP size limit')
        ctype = ctype or 'application/json'
        if ctype.startswith('application/json'):
            data = json.loads(body) if body else None
        else:
            if len(body) > MAX_BINARY_BYTES:
                raise OperationError(413, 'binary result exceeds 10 MB; use the app download')
            data = {'base64': base64.b64encode(body).decode('ascii'), 'mimeType': ctype, 'size': len(body)}
        self.result = OperationResult(data, status, ctype, extra_headers or {})

    def send_error(self, code, message=None, explain=None):
        return self.json_error(code, message or {400: 'bad request', 403: 'forbidden', 404: 'not found'}.get(code, 'request failed'), False)

    def send_file(self, full, as_is=False):
        with open(full, 'rb') as source:
            body = source.read(MAX_BINARY_BYTES + 1)
        if len(body) > MAX_BINARY_BYTES:
            raise OperationError(413, 'binary result exceeds 10 MB; use the app download')
        import mimetypes
        return self._respond(200, body, mimetypes.guess_type(str(full))[0] or 'application/octet-stream')


def application_request(runtime, method, path, body=b'', headers=None, scopes=()):
    # Both transports inherit these methods so lifecycle checks keep their original lock boundaries.
    cls = type('LocalApplicationRequest', (ApplicationRequest, runtime['ApplicationHandler']), {})
    return cls(method, path, body, headers, scopes=scopes)


def runs_list(runtime):
    return runtime['runs_payload_bytes']()


def run_directory(runtime, run_id):
    validate(run_id, IDENTITY, 'runId')
    root = Path(runtime['RUNS']).resolve()
    path = root / run_id
    if path.is_symlink():
        raise OperationError(400, 'invalid run identity')
    resolved = path.resolve()
    if resolved.parent != root or resolved != root / run_id:
        raise OperationError(400, 'invalid run identity')
    if not resolved.is_dir():
        raise OperationError(404, 'run not found')
    return resolved


def runs_get(runtime, arguments):
    run_directory(runtime, arguments['runId'])
    return OperationResult(runtime['run_meta'](arguments['runId']))


def runs_start(runtime, arguments, *, scopes=(), **options):
    if len(json.dumps(arguments, allow_nan=False).encode()) > 256 * 1024:
        raise OperationError(400, 'empty or oversized body')
    request = application_request(runtime, 'POST', '/api/new-conversation', scopes=scopes)
    request.start_run(arguments, **options)
    return request.result


class OperationService:
    def __init__(self, runtime):
        self.runtime = runtime
        self.operations = build_catalog(runtime)

    def catalog(self, *, include_linked=False):
        """A plugin disabled here can still serve a call addressed to a direct link."""
        tools = []
        for spec in self.operations.values():
            local = spec.plugin is None or self.runtime['app_plugin_service'](spec.plugin) is not None
            if local or include_linked:
                tools.append(spec.descriptor(linked_only=not local))
        return tools

    def call(self, name, arguments, scopes=(), *, linked=False):
        try:
            spec = self.operations.get(name) if isinstance(name, str) else None
            if spec is None:
                raise OperationError(404, 'unknown operation')
            if not isinstance(scopes, (list, tuple, set)) or any(s not in SCOPES for s in scopes):
                raise OperationError(403, 'invalid operation scopes')
            if spec.scope not in scopes:
                raise OperationError(403, 'operation requires ' + spec.scope)
            if linked and name == 'computers.list':
                raise OperationError(403, 'Linked operations cannot discover another computer')
            target = 'self'
            if isinstance(arguments, dict) and 'computerId' in arguments and name != 'computers.list':
                if linked:
                    raise OperationError(403, 'Linked operations cannot select another computer')
                arguments = dict(arguments)
                target = arguments.pop('computerId')
                validate(target, COMPUTER_ID, 'computerId')
            validate(arguments, spec.input_schema)
            if arguments.get('launchAction') == 'ship' and 'orc:deliver' not in scopes:
                raise OperationError(403, 'Ship launch requires orc:deliver')
            if target != 'self':
                return self.forward(target, name, arguments, scopes)
            if name == 'computers.list':
                result = self.computers()
            elif name == 'runs.list':
                body, etag = runs_list(self.runtime)
                result = OperationResult(json.loads(body), headers={'ETag': etag})
            elif name == 'runs.get':
                result = runs_get(self.runtime, arguments)
            elif name == 'runs.start':
                result = runs_start(self.runtime, arguments, scopes=scopes, linked_start=linked)
            elif name == 'runs.artifact_read':
                result = self.read_artifact(arguments)
            elif name == 'runs.merge_queue_clear':
                result = self.clear_merge_queue(arguments, scopes=scopes)
            else:
                result = self.dispatch(spec, arguments, scopes=scopes)
            if result is None:
                raise OperationError(500, 'operation returned no result')
            if len(json.dumps(result.envelope()).encode()) > MAX_RESULT_BYTES:
                raise OperationError(413, 'operation result exceeds the MCP size limit')
            return result
        except OperationError as error:
            return OperationResult({'error': str(error), 'retryable': False}, error.status)
        except (ValueError, TypeError, OSError) as error:
            return OperationResult({'error': 'operation failed: ' + str(error), 'retryable': False}, 400)

    @staticmethod
    def mcp_unavailable(link, peer):
        fp = peer['fingerprint']
        label = peer.get('alias') or peer['name']
        if not link.is_online(fp):
            return f'{label} is unavailable. Check that it is awake and connected.'
        if (link.hello_of(fp) or {}).get('mcpOperations') is not True:
            return f'MCP is unavailable on {label}. Check the Orc version and MCP server plugin.'
        return None

    def computers(self):
        link = self.runtime['LINK']
        state = link.state()
        rows = [{'id': 'self', 'name': state.get('alias') or link.self_name(), 'available': True}]
        if link.enabled():
            for peer in state['peers']:
                rows.append({'id': peer_link.peer_id(peer['fingerprint']), 'name': peer.get('alias') or peer['name'],
                             'available': self.mcp_unavailable(link, peer) is None})
        return OperationResult({'computers': rows})

    def forward(self, target, name, arguments, scopes):
        link = self.runtime['LINK']
        peer = link.find(target) if link.enabled() else None
        if not peer:
            raise OperationError(404, 'Computer is not linked. Check computers.list.')
        reason = self.mcp_unavailable(link, peer)
        if reason:
            raise OperationError(503, reason)
        label = peer.get('alias') or peer['name']
        payload = {'operation': name, 'arguments': arguments, 'scopes': list(scopes)}
        try:
            with link.orc_response('POST', LINKED_OPERATION_PATH, payload, timeout=45,
                                   fingerprint=peer['fingerprint']) as response:
                if response.status != 200:
                    raise OperationError(503, f'MCP is unavailable on {label}. Check the link and MCP server plugin.')
                raw = response.read(MAX_RESULT_BYTES + 1)
        except (peer_link.LinkError, OSError, HTTPException):
            raise OperationError(503, f'{label} is unavailable. Check its state before repeating the operation.') from None
        if len(raw) > MAX_RESULT_BYTES:
            raise OperationError(413, 'operation result exceeds the MCP size limit')
        try:
            result = json.loads(raw)
            if (type(result['status']) is not int or not 100 <= result['status'] <= 599
                    or not isinstance(result['contentType'], str)):
                raise ValueError()
            return OperationResult(result['data'], result['status'], result['contentType'])
        except (KeyError, TypeError, ValueError):
            raise OperationError(502, f'{label} returned an invalid MCP response.') from None

    def dispatch(self, spec, arguments, scopes=()):
        route = spec.route
        args = dict(arguments)
        for key in re.findall(r'{(\w+)}', route):
            route = route.replace('{' + key + '}', quote(args.pop(key), safe=''))
        if '{runId}' in spec.route:
            run_directory(self.runtime, arguments['runId'])
        args.update(spec.fixed)
        headers = {}
        if spec.name == 'gates.save_answers':
            if args.get('generation'):
                route = route[:-5] + '.' + args['generation'] + '.json'
            args = args['answers']
        if spec.binary and spec.method == 'POST':
            try:
                body = base64.b64decode(args['base64'], validate=True)
            except (ValueError, binascii.Error):
                raise OperationError(400, 'invalid base64 image') from None
            if not 0 < len(body) <= MAX_BINARY_BYTES:
                raise OperationError(413, 'image must be between 1 byte and 10 MB')
            headers = {'Content-Type': args['mimeType'], 'X-Orc-Filename': args.get('filename', 'image')}
        elif spec.method in ('GET', 'DELETE'):
            query = {key: ('1' if value else '0') if type(value) is bool else value for key, value in args.items()}
            if query:
                route += '?' + urlencode(query, doseq=True)
            body = b''
        else:
            body = json.dumps(args, allow_nan=False).encode()
        request = application_request(self.runtime, spec.method, route, body, headers, scopes=scopes)
        getattr(request, 'do_' + spec.method)()
        return request.result

    def clear_merge_queue(self, arguments, scopes=()):
        run_id = arguments['runId']
        run_directory(self.runtime, run_id)
        list_req = application_request(
            self.runtime, 'GET', '/api/runs/%s/merge-queue' % quote(run_id, safe=''), scopes=scopes)
        list_req.do_GET()
        list_result = list_req.result
        if list_result is None:
            raise OperationError(500, 'operation returned no result')
        if list_result.status != 200:
            return list_result
        data = list_result.data if isinstance(list_result.data, dict) else {}
        if data.get('state') == 'unavailable':
            return OperationResult({'error': 'Could not load the merge queue', 'retryable': False}, 409)
        removable = [entry for entry in (data.get('entries') or [])
                     if isinstance(entry, dict) and entry.get('removable') and isinstance(entry.get('runId'), str)]
        removed, failed = [], []
        for entry in removable:
            target_id = entry['runId']
            del_req = application_request(
                self.runtime, 'DELETE', '/runs/%s/merge-queue' % quote(target_id, safe=''), scopes=scopes)
            del_req.do_DELETE()
            del_res = del_req.result
            if del_res is not None and 200 <= del_res.status < 300:
                removed.append(target_id)
            else:
                detail = del_res.data.get('error') if del_res and isinstance(del_res.data, dict) else None
                failed.append({'runId': target_id, 'status': del_res.status if del_res else 500,
                               'error': detail or 'failed to remove run from merge queue'})
        return OperationResult({'ok': not failed, 'removed': removed, 'failed': failed, 'total': len(removable)})

    def read_artifact(self, arguments):
        root = run_directory(self.runtime, arguments['runId'])
        relative = Path(arguments['path'])
        if relative.is_absolute() or '..' in relative.parts or any(p.startswith('.') for p in relative.parts):
            raise OperationError(400, 'artifact must be a relative run path')
        path = (root / relative).resolve()
        if not path.is_relative_to(root):
            raise OperationError(400, 'artifact escapes run directory')
        if any(part.startswith('.') for part in path.relative_to(root).parts):
            raise OperationError(400, 'artifact resolves to private run state')
        if path.suffix not in ('.md', '.mdx', '.txt', '.log', '.json', '.jsonl', '.patch', '.diff'):
            raise OperationError(415, 'artifact is not a supported text type')
        if not path.is_file():
            raise OperationError(404, 'artifact not found')
        with path.open('rb') as source:
            raw = source.read(256 * 1024 + 1)
        return OperationResult({'path': str(relative), 'text': raw[:256 * 1024].decode('utf-8', 'replace'),
                                'truncated': len(raw) > 256 * 1024})
