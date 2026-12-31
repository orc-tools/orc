// Run display policy. No DOM, transport calls, or persisted state.
// Views call presentRun with the server payload and optionally a clock. Labels
// and membership are intentionally view-specific; none grant action authority.
// Existing core helpers remain exported for shell callers during migration.

const QUESTION_FORBIDDEN_META = [
  'mainRepoPath', 'repoPath', 'repository', 'branch', 'baseBranch', 'defaultBranch',
  'worktree', 'buildBaseCommit',
  'repositoriesVersion', 'primaryRepositoryId', 'repositories',
  'qaEmbeddedInRecap', 'grillingCompletionVersion', 'grillingApproval', 'grillingCompletion',
  'lifecycleVersion', 'verifyRepairHeads',
  'planContractVersion', 'conditional', 'phaseDispatch', 'gatedPhases', 'mvpCheckpointVersion',
  'reviewEvidenceVersion', 'reviewAutoRepairHeads', 'revalidationRequired', 'cancelReason',
  'techDocUrl', 'techDocPublic', 'delivery', 'prUrl', 'prUrls', 'prState', 'prFeedback', 'notionUrl',
  'forks', 'forkLaunches', 'parentRunId', 'forkFile', 'contextBrief', 'contextPackage',
  'relationshipLaunchToken', 'gitProvenance', 'mergedIntoRunId', 'mergedIntoBranch', 'mergeCommit', 'mergedAt',
  'mergeConflict', 'deliveryHistory', 'reopenedAt',
];
const QUESTION_FORBIDDEN_ARTIFACTS = [
  'inputs/grilling-brief.md', 'inputs/clarification-brief.md',
  'clarification/', 'clarification-questions.json', 'clarification-review/',
  'grilling-questions.json', 'grilling-review/', 'plan.mdx', 'plan.html',
  'plan-questions.json', 'build-summary.md', 'build-progress.md', 'diff.patch', 'inputs/build-spec/',
  'phase-dispatch/', 'evidence/', 'mvp/', 'review.html', 'review-questions.json', 'ponytail.md',
  'review-report.md', 'a11y-report.md', 'analytics-report.md', 'review-liveness.json',
  'review-degradation.json', 'review-spec-drift.json', 'review-evidence-admission.json',
  'review-provenance-summary.json', 'qa-report.md', 'qa-review.html', 'qa-review-questions.json',
  'audit.html', 'build-review.html', 'audit-questions.json', 'shots/', 'adrs/', 'docs/', 'pr-body.md',
  'pr-comments.mdx', 'pr-comments.html', 'notion-comments.mdx', 'notion-comments-questions.json',
  'notion-comments.html', 'recap/', 'present/', 'delivery-authority.json',
  'verification-receipt.json', 'ship/', 'decisions.md',
  'decisions.jsonl',
];
const metaFor = value => value && value.meta && typeof value.meta === 'object' ? value.meta : value;
const artifactsFor = (value, files = []) =>
  value && value.meta && Array.isArray(value.files) ? value.files : Array.isArray(files) ? files : [];
// scan() adds external relationship lineage after validating the saved answer.
const isProjectedQuestionParent = meta => typeof meta?.parentRunId === 'string'
  && !!meta.parentRunId && meta.contextLineage?.sourceRunId === meta.parentRunId;
export function isQuestionRun(value, files = []) {
  const meta = metaFor(value);
  // The list asks this of every run on each refresh, and most are not questions.
  if (!meta || meta.outcome !== 'question' || meta.phase !== 'done' || meta.status !== 'complete') return false;
  const artifacts = artifactsFor(value, files);
  const answer = artifacts.find(item => item && item.path === 'answer.md');
  const forbiddenArtifact = artifacts.some(item => {
    const path = item && item.path;
    return typeof path === 'string' && QUESTION_FORBIDDEN_ARTIFACTS.some(blocked =>
      blocked.endsWith('/') ? path.startsWith(blocked) : path === blocked);
  });
  const nonemptyGrilling = artifacts.some(item => item && item.path === 'grilling.mdx' && item.size !== 0);
  return !!answer && typeof answer.size === 'number' && answer.size > 0
    && !QUESTION_FORBIDDEN_META.some(key => Object.prototype.hasOwnProperty.call(meta, key)
      && !(key === 'parentRunId' && isProjectedQuestionParent(meta)))
    && !forbiddenArtifact && !nonemptyGrilling;
}
export const isMergedToParent = meta => meta.status === 'merged-to-parent';
// Merged into main or into a parent run: both read Merged, in purple.
export const isMerged = meta => meta?.status === 'merged' || isMergedToParent(meta || {});

// BEGIN TESTABLE: flashcard runs
// Calendar's Generate flashcard starts these (ui/meeting_prep.py). Their
// output is the card in answer.md, shown where a code run shows its PR.
export const isFlashcardRun = value => {
  const meta = metaFor(value);
  return meta?.route === 'meeting-prep' && meta.source === 'calendar' && typeof meta.sourceRef === 'string';
};

// The meeting a flashcard run is for, from what the run keeps: its key is the
// meeting's iCal UID and start (`uid|2026-11-24T10:30:00.000Z`, or a date for
// an all-day meeting), and its title is `Prep: <meeting>`.
export function flashcardMeeting(value) {
  const meta = metaFor(value);
  if (!isFlashcardRun(meta)) return null;
  const key = meta.sourceRef;
  const when = key.slice(key.lastIndexOf('|') + 1);
  const allDay = /^\d{4}-\d{2}-\d{2}$/.test(when);
  const start = allDay ? new Date(`${when}T00:00:00`) : new Date(when);
  const title = String(meta.title || '').replace(/^Prep: /, '').trim() || 'Meeting';
  return { key, title, allDay, start: Number.isNaN(start.getTime()) ? null : start };
}

// `Tue 24 Nov, 10:30`, or the day alone for an all-day meeting; `short`
// drops the date: `Tue 10:30`.
export function flashcardWhen(meeting, { short = false, locale = undefined } = {}) {
  if (!meeting?.start) return '';
  const day = new Intl.DateTimeFormat(locale, short ? { weekday: 'short' } : { weekday: 'short', day: 'numeric', month: 'short' }).format(meeting.start);
  if (short && !meeting.allDay) {
    return `${day} ${new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(meeting.start)}`;
  }
  if (meeting.allDay) return day;
  const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(meeting.start);
  return `${day}, ${time}`;
}

// The meeting Calendar hands New conversation (its meetingPrep fields), as its
// badge names it: `Prep: Squads catch-up · Tue 24 Nov, 15:30`, the way the run
// it starts is titled.
export function meetingBadgeLabel(record, { locale = undefined } = {}) {
  const allDay = record?.allDay === true;
  const start = new Date(allDay ? `${record?.start}T00:00:00` : record?.start);
  const when = flashcardWhen({ allDay, start: Number.isNaN(start.getTime()) ? null : start }, { locale });
  return [`Prep: ${String(record?.title || 'Meeting')}`, when].filter(Boolean).join(' · ');
}

// A flashcard run's first message as ui/meeting_prep.py words it: the ask,
// `Label: value` rows for the meeting, then what you added in New
// conversation quoted under `From you:` and the invite quoted under
// `From the invite:`. Anything else is null and shows as typed.
export const FLASHCARD_ASK = 'Make me a flashcard to prep for this meeting.';
const FLASHCARD_FIELDS = ['Meeting', 'When', 'Organizer', 'Guests'];
const FLASHCARD_BLOCKS = { 'From you:': 'note', 'From the invite:': 'invite' };
export function parseFlashcardPrompt(text) {
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').trim().split('\n');
  if (lines[0] !== FLASHCARD_ASK || lines[1] !== '') return null;
  const rows = [];
  let index = 2;
  for (; index < lines.length && lines[index] !== ''; index++) {
    const match = /^([A-Za-z]+): (.*)$/.exec(lines[index]);
    if (!match || !FLASHCARD_FIELDS.includes(match[1])) return null;
    rows.push([match[1], match[2]]);
  }
  if (!rows.length || rows[0][0] !== 'Meeting') return null;
  const blocks = { note: '', invite: '' };
  // Each block is a blank line, its label, then quoted lines, in this order.
  const order = Object.values(FLASHCARD_BLOCKS);
  while (index < lines.length) {
    const name = FLASHCARD_BLOCKS[lines[index + 1]];
    if (lines[index] !== '' || !name || order.indexOf(name) < 0) return null;
    order.splice(0, order.indexOf(name) + 1);
    let end = index + 2;
    while (end < lines.length && (lines[end] === '>' || lines[end].startsWith('> '))) end++;
    if (end === index + 2) return null;
    blocks[name] = lines.slice(index + 2, end).map(line => line.slice(2)).join('\n').trim();
    index = end;
  }
  return { rows, ...blocks };
}
// END TESTABLE: flashcard runs

// Delegated tasks out of an idle run send their results as its next turn.
export const tasksRunning = meta => Number.isInteger(meta?.tasksRunning) && meta.tasksRunning > 0
  ? meta.tasksRunning : 0;
export const tasksWaitingText = meta => {
  const count = tasksRunning(meta);
  return `Waiting on ${count} task${count === 1 ? '' : 's'}. Orc continues when ${count === 1 ? 'it reports' : 'they report'}.`;
};
// Automatic conflict resolution parks the run at status=escalated until the
// active merge finishes and dispatch_merge_queues sends the resolution turn.
export const isConflictResolutionPending = meta => meta?.status === 'escalated'
  && meta.mergeConflict?.target === 'main' && meta.mergeConflict?.resolutionPending === true;
// The reason and the time come from the conflict marker ui/serve.py keeps:
// resolutionLostAt for a send Orc lost to its own restart, which goes again at
// once, and resolutionRetryAt for a session that took the steps and stopped.
export const conflictResolutionWaitingText = (meta, locale) => {
  const title = typeof meta?.mergeWaitingOn?.title === 'string' ? meta.mergeWaitingOn.title.trim() : '';
  if (title) return `Waiting on "${title}" to finish merging. Orc resolves merge conflicts automatically once it lands.`;
  const conflict = meta?.mergeConflict || {};
  if (conflict.resolutionLostAt) return 'Orc restarted while sending this. Sending again now.';
  const retryAt = typeof conflict.resolutionRetryAt === 'string' ? new Date(conflict.resolutionRetryAt) : null;
  if (retryAt && !Number.isNaN(retryAt.getTime())) {
    const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(retryAt);
    return `The conflict fix stopped early. Sending again at ${time}.`;
  }
  return 'Waiting to resolve merge conflicts. Orc continues automatically when ready.';
};
// A live headless turn waiting on background commands it started to wake
// Claude back up inside the same turn (leftover tasks after a gate,
// question, or finished reply carry replied: true).
export const waitingOnBackgroundTasks = meta => isHeadlessRun(meta)
  && meta.headlessTurn?.state === 'running'
  && !meta.headlessTurn.replied
  && Array.isArray(meta.headlessTurn.backgroundTasks)
  && meta.headlessTurn.backgroundTasks.length > 0;
// A run that waits mid-run for other runs to merge (orc-escalate
// --until-merged, ui/run_wait.py): Orc resumes it, so nobody needs to reply.
export const runWait = meta => (meta?.status === 'running' && Array.isArray(meta.waitFor?.runs)
  && meta.waitFor.runs.length ? meta.waitFor : null);
// A build that Queue run put behind its project's builds: one in its plan's
// own run holds its next message, one in a run of its own its first turn
// (release_queued_builds in ui/serve.py).
export const queuedForProject = meta => ['running', 'awaiting-gate', 'escalated'].includes(meta?.status)
  && (meta.runPause === 'queued' || (meta.startAfter?.queue === true && meta.startAfter.waiting === true));
const QUEUED_FOR_PROJECT = 'Starts once this project’s builds are done.';
// A run held for another run: to start (Start after) or to merge.
export const waitsOnRun = meta => meta?.startAfter?.waiting === true || !!runWait(meta);
// The runs a wait names, for a sentence: "A", "A or B", "A, B or C".
export const waitRunNames = (wait, name = run => run.title || run.runId) => {
  const names = wait.runs.map(name);
  const last = names.pop();
  return names.length ? `${names.join(', ')} ${wait.need === 'all' ? 'and' : 'or'} ${last}` : last;
};
// Work the user could take on now, though runs it should follow have not landed
// (`mergeFirst`, ui/run_order.py): "Should go after “A”, which is still being built".
// A warning only: Start work and Ship still work. `name` draws each run.
export const orderWarning = (meta, name = run => `“${run.title}”`) => (meta?.status === 'awaiting-gate'
  && meta.phase !== 'clarification' && meta.mergeFirst?.length
  ? `Should go after ${meta.mergeFirst.map(run => `${name(run)}, which ${run.says}`).join(', and after ')}` : '');
// A v4 run that built a branch and went idle short of Ship has no delivery
// path: the Yeet and Merge buttons render only at phase=ship,status=awaiting-gate.
// Background work that resumes the run by itself is not that stop, and nor is
// a run Orc or the person is holding: paused, queued or waiting to branch.
export const shipGateMissing = (meta, working) => !!meta && !working
  && meta.lifecycleVersion === 4 && !!meta.branch && meta.status === 'running'
  && meta.phase !== 'ship' && !meta.pendingQuestion && !tasksRunning(meta)
  && !waitingOnBackgroundTasks(meta)
  && !meta.runPause && !meta.focusQueue?.paused && !waitsOnRun(meta);

// Routes that build nothing, as ui/run_relationships.py names them
// (tests/test-run-presentation.js compares the two).
const NON_BUILD_ROUTES = ['planning-session', 'local-review', 'evals', 'meeting-prep', 'qa', 'project-chat'];
export const isBuildRun = meta => !!meta && meta.outcome !== 'question' && !NON_BUILD_ROUTES.includes(meta.route);
// Planning sessions (skills/_shared/planning-session.md) are keyed on their
// route stamp, never on lifecycleVersion: they have no Plan, Build or Ship.
export const isPlanningRun = meta => !!meta && meta.route === 'planning-session';
// A planning session started in Design mode: its labels say Design where a
// plan run says Plan.
export const isDesignRun = meta => isPlanningRun(meta) && meta.designMode === true;
export const isLocalReviewRun = meta => !!meta && meta.route === 'local-review';
export const isOrchestrationWorker = meta => !!meta && meta.route === 'orchestration-worker';
// The user asked for this worker in chat, so its row is theirs to watch.
export const isRequestedWorker = meta => isOrchestrationWorker(meta) && meta.orchestrationWorker?.requestedByUser === true;
// A follow-up or context fork started from another run carries the original
// conversation as reference context, not as work that belongs to that run.
// Plan steps, siblings, workers, reviews, eval candidates, delegated tasks,
// and split children stay tied to the run they help complete.
export function isSeparateFollowUp(parent, child) {
  const pMeta = parent?.meta || {};
  const cMeta = child?.meta || {};
  if (!parent?.id || !child?.id || child.id === parent.id) return false;
  if (isOrchestrationWorker(cMeta) || cMeta.orchestrationWorker || isLocalReviewRun(cMeta)) return false;
  if (pMeta.route === 'evals') return false;
  if (cMeta.splitFrom?.runId === parent.id) return false;
  if (groupStepOf(pMeta, child.id) !== null || cMeta.planRunId === parent.id) return false;
  const rows = Array.isArray(pMeta.relationshipChildren) ? pMeta.relationshipChildren : [];
  const row = rows.find(item => item && item.childRunId === child.id);
  if (!row || row.legacy === true) return false;
  if (row.route === 'orchestration-worker' || row.route === 'local-review' || row.taskId) return false;
  if (row.planStart === true || row.planWhole === true || row.planGroup === true
      || row.planNested === true || row.planHandoff === true || Number.isInteger(row.planStep)
      || row.sibling === true || row.taskSelection || row.openedBy) return false;
  if (row.mode === 'orc-plan-session') return true;
  if (isPlanningRun(pMeta) && typeof row.text === 'string'
      && row.text.startsWith(`Build what the planning session settled in planning/planning.mdx (run ${parent.id}).`)) {
    return false;
  }
  return Boolean(row.contextPackage && (row.mode === 'orc' || !row.mode));
}
// A QA run walks one pull request (QA_ROUTE in ui/serve.py): its app starts,
// a child run reviews the code and its own agent writes the QA steps.
export const isQaRun = meta => !!meta && meta.route === 'qa';
// A chat on a project's board (skills/_shared/project-chat.md). It stays open.
export const isProjectChat = meta => !!meta && meta.route === 'project-chat';
// A read-only review of a pull request (always mode=flag; older runs on disk
// may carry mode=repair).
export const isExternalReview = meta => isLocalReviewRun(meta) && meta.review?.mode === 'flag';
// Reviews started before prAuthor was recorded name the author only in modeReason.
export const externalReviewAuthor = meta => !isExternalReview(meta) ? ''
  : typeof meta.review.prAuthor === 'string' && meta.review.prAuthor.trim()
  || /^PR #\d+ is by (\S+)\.$/.exec(meta.review.modeReason || '')?.[1] || '';
// The model the run recorded for its own orchestrator, newest first.
export function recordedModel(meta) {
  const launch = typeof meta.launchModel === 'string' ? meta.launchModel.trim() : '';
  if (launch && !['unknown', '<synthetic>', 'claude-code', 'inherited'].includes(launch)) return launch;
  const recorded = meta.subagentModels && typeof meta.subagentModels === 'object' ? Object.values(meta.subagentModels) : [];
  for (const entries of recorded.reverse()) {
    const list = Array.isArray(entries) ? entries : [entries];
    const own = list.findLast(entry => entry?.role === 'orchestrator' && entry.model && entry.model !== 'unknown');
    if (own) return own.model;
  }
  return meta.launchModel || meta.orchestratorModel || meta.model || '';
}
// A readable name for a model id, such as "Claude Opus 5.5" for
// claude-opus-5-5. Unrecognised ids come back as they are.
export function modelLabel(model) {
  if (typeof model !== 'string') return '';
  const slug = model.trim().replace(/^(?:anthropic|openai)\//, '');
  if (!slug || slug === 'unknown' || slug === '<synthetic>') return '';
  if (slug === 'claude-code') return 'Claude Opus 5.5';
  const gpt = slug.match(/^gpt-(\d+(?:\.\d+)?)-(astra|sol|luna|terra)$/);
  if (gpt) return `GPT ${gpt[1]} ${gpt[2][0].toUpperCase()}${gpt[2].slice(1)}`;
  const claude = slug.match(/^claude-(opus|sonnet|haiku|fable)-(\d+)-(\d+)(?:-\d{8})?$/);
  if (claude) return `Claude ${claude[1][0].toUpperCase()}${claude[1].slice(1)} ${claude[2]}.${claude[3]}`;
  const alias = slug.match(/^(opus|sonnet|haiku|fable)$/);
  if (alias) return `Claude ${alias[1][0].toUpperCase()}${alias[1].slice(1)}`;
  const gemini = slug.match(/^gemini-(\d+(?:\.\d+)?)-([a-z]+)$/);
  if (gemini) return `Gemini ${gemini[1]} ${gemini[2][0].toUpperCase()}${gemini[2].slice(1)}`;
  if (slug === 'gemini-pro-orchestrator') return 'Orchestrator (Carbon)';
  const orchestrator = slug.match(/^gemini-pro-orchestrator-([a-z0-9-]+)$/);
  if (orchestrator) return `Orchestrator (${orchestrator[1][0].toUpperCase()}${orchestrator[1].slice(1)})`;
  return slug.replace(/^gpt-/, 'GPT ');
}
// The sidebar, plan links and refresh comparisons share one read-only index
// per list. A previous snapshot and a linked computer each keep their own.
const runIndexes = new WeakMap();
export function invalidateRunListIndex(list) {
  runIndexes.delete(list);
}
export function runListIndex(list) {
  const len = list.length;
  const first = list[0], last = list[len - 1];
  const cached = runIndexes.get(list);
  if (cached && cached.len === len && cached.first === first && cached.last === last) return cached;
  const byId = new Map();
  const reviewsByParent = new Map();
  const reviews = [];
  for (const run of list) {
    if (!run?.id) continue;
    byId.set(run.id, run);
    if (!isLocalReviewRun(run.meta)) continue;
    const parent = run.meta.parentRunId;
    if (!parent || parent === run.id) continue;
    reviews.push(run);
    if (!reviewsByParent.has(parent)) reviewsByParent.set(parent, []);
    reviewsByParent.get(parent).push(run);
  }
  const index = { len, first, last, byId, reviews, reviewsByParent };
  runIndexes.set(list, index);
  return index;
}

// A plan and the build its Start work launched show as one run. They stay two
// runs underneath, each with its own agent, model and account, and the host
// pairs them (pair_plan_builds in ui/serve.py): the run that builds the whole
// plan, or the first step started. The build is the run Orc shows: one
// sidebar row and one page, whose Chat opens with the plan's conversation and
// whose Plan tab reads the plan. `list` is the run list both are in.
function findInRunList(list, id) {
  if (!Array.isArray(list) || !id) return null;
  if (list.length <= 16) return list.find(candidate => candidate.id === id) || null;
  return runListIndex(list).byId.get(id) || null;
}

export function pairedPlanOf(run, list) {
  const meta = run?.meta || {};
  if (meta.planMerged !== true || !meta.planRunId) return null;
  return findInRunList(list, meta.planRunId);
}
// The plan a run came from, while Orc still lists it: the build Start work
// launched, a step started from the plan, and runs nested under them such as
// split children, which inherit `planRunId` (inherit_plan_source in
// ui/serve.py). Each shows it in a Plan tab. A planning run has its own plan,
// so it never reads another one there.
export function planOf(run, list) {
  const id = run?.meta?.planRunId;
  if (!id || id === run.id || isPlanningRun(run.meta)) return null;
  return findInRunList(list, id);
}
export function pairedBuildOf(run, list, byId = null) {
  const id = run?.meta?.planBuildRunId;
  const build = id ? (byId ? byId.get(id) : findInRunList(list, id)) : null;
  return build?.meta?.planMerged === true && build.meta.planRunId === run.id ? build : null;
}
export const isLocalReviewClosed = meta => isLocalReviewRun(meta) && meta.outcome === 'review'
  && meta.phase === 'done' && meta.status === 'complete';
const reviewHasResult = meta => ['clean', 'flagged'].includes(meta.review?.state);
// A published review of a pull request keeps its Chat: a message asks the
// agent about it, or starts another round against the PR's new commits.
export const takesReviewRound = meta => isLocalReviewRun(meta) && meta.remote !== true
  && Boolean(meta.review?.prUrl) && reviewHasResult(meta)
  && (isLocalReviewClosed(meta) || meta.status === 'awaiting-gate');
// A pull request review with nothing left to post: its verdict is on GitHub,
// or the PR was approved, merged or closed there. Names what ended it, or ''.
export const reviewOver = meta => {
  if (!takesReviewRound(meta)) return '';
  if (['merged', 'closed'].includes(meta.reviewOutcome)) return meta.reviewOutcome;
  return meta.review.posted ? 'posted' : meta.reviewOutcome === 'approved' ? 'approved' : '';
};
// A review waiting at its gate with a result has only the reading left.
const isLocalReviewResultIn = meta => isLocalReviewRun(meta) && meta.status === 'awaiting-gate' && reviewHasResult(meta);
const planningState = meta => (meta && meta.planning && typeof meta.planning === 'object') ? meta.planning : {};
export const isPlanningComplete = meta => isPlanningRun(meta) && planningState(meta).state === 'complete';
// Why a build stopped with this plan (`asked`, `look`, `runs` or `undo`,
// PLAN_STOPS in ui/run_relationships.py), or ''. That plan waits for Start work
// even when Ship when done is on.
export const planStopReason = meta => (isPlanningRun(meta) && planningState(meta).stopReason) || '';
// Orc has taken notes on the finished plan and not answered them yet
// (`planRevising` from the host, scan() in ui/serve.py).
export const isPlanRevising = meta => isPlanningComplete(meta) && meta.planRevising === true
  && !isPlanningClosed(meta) && meta.status !== 'cancelled';
const PLAN_REVISING_LABEL = 'Revising plan';
// A plan run that Start work carried on into its build, in place
// (continue_plan in ui/run_relationships.py): a change run now, which keeps
// its own plan in a Plan tab.
export const isPlanBuiltInRun = meta => !!meta?.planBuildAt && !isPlanningRun(meta)
  && planningState(meta).state === 'complete';
// A run launched from the plan: the build Start work launched, or a step.
const planLaunchedWork = meta => Array.isArray(meta.relationshipChildren)
  && meta.relationshipChildren.some(child => child?.state === 'launched'
    && child.mode !== 'orc-plan-session' && !!child.childRunId);
const addedPlanWork = meta => isPlanningComplete(meta) && meta.planProgress?.addedWork === true && !isPlanRevising(meta);
export const planningWorkStarted = meta => isPlanningComplete(meta) && !addedPlanWork(meta)
  && meta.status === 'awaiting-gate' && !meta.pendingQuestion && !meta.questionCount && !meta.waitingOnYou
  && (!!meta.linkedPlanBuild || planLaunchedWork(meta));
// When Start work on a plan went out and its build run is not listed yet: a
// launch row the host is still launching (ui/serve.py), or the one Start work
// holds in the meantime (ui/js/plan-starts.js). The newest one's time, in ms.
// A launch takes seconds, so a row left launching longer was cut short and
// leaves the plan ready again.
const PLAN_LAUNCH_STALE_MS = 5 * 60 * 1000;
export const planStartingSince = (meta, now = Date.now()) => {
  if (!isPlanningComplete(meta) || meta.status === 'cancelled' || !Array.isArray(meta.relationshipChildren)) return null;
  const times = meta.relationshipChildren
    .filter(child => child?.state === 'launching' && child.mode !== 'orc-plan-session')
    .map(child => Date.parse(child.requestedAt))
    .filter(at => now - at < PLAN_LAUNCH_STALE_MS);
  return times.length ? Math.max(...times) : null;
};
const planWorkUnderWay = (meta, now) => planningWorkStarted(meta) || planStartingSince(meta, now) !== null;
// The host counts the steps that have a run (planning_progress in
// ui/serve.py), since only it knows which runs are gone.
export const planStepsUnstarted = meta => {
  const { steps, started, waiting = 0, skipped = 0 } = (isPlanningComplete(meta) && meta.planProgress) || {};
  // A waiting step starts by itself and a skipped one never does, so neither
  // is left for the reader to start.
  return Number.isInteger(steps) && Number.isInteger(started) ? Math.max(0, steps - started - waiting - skipped) : 0;
};
// A plan's steps and the numbers of those the reader can still start, or null
// for a run with no finished plan or one nothing has started. None are left
// while one launches: which one is known seconds later. `startedBefore` says
// that every step was taken before `since`, when a reply was written.
export const planStepsLeft = (meta, since, now = Date.now()) => {
  if (!isPlanningComplete(meta)) return null;
  if (planStartingSince(meta, now) !== null) return { steps: Infinity, left: [] };
  const { steps, left } = meta.planProgress || {};
  if (!Number.isInteger(steps)) return null;
  const all = Array.from({ length: steps }, (_, index) => index + 1);
  if (Array.isArray(left) || planStepsUnstarted(meta)) return { steps, left: left || all };
  const takenBefore = step => {
    const times = (meta.relationshipChildren || [])
      .filter(child => child?.planWhole === true || (child?.planCovers || [child?.planStep]).includes(step))
      .map(child => Date.parse(child.skippedAt || child.requestedAt));
    return times.length > 0 && times.every(at => at < Date.parse(since));
  };
  return { steps, left: [], startedBefore: all.every(takenBefore) };
};
// A plan's runs across repositories, or a run and the siblings it opened in
// other repositories: `runGroup` from the host (group_view in
// ui/run_relationships.py), on the group's root and on every member.
export const runGroupOf = meta => (meta?.runGroup && Array.isArray(meta.runGroup.members) ? meta.runGroup : null);
// The plan heads a group, and its runs list beneath it: one run per step,
// in one repository or across several (plans_nesting_steps in
// ui/run_relationships.py).
export const isPlanGroupRoot = (meta, id) => {
  const group = runGroupOf(meta);
  return !!group && group.plan && group.root === id;
};
// The step a run builds in the plan group it lists in, or null.
export const groupStepOf = (meta, id) => {
  const group = runGroupOf(meta);
  const step = group?.plan ? group.members.find(member => member.runId === id)?.step : null;
  return Number.isInteger(step) ? step : null;
};
const GROUP_SHIP_STATUSES = ['merging', 'merged', 'merged-to-parent', 'complete'];
export const groupMemberAtShip = member => member.state === 'launched'
  && (['ship', 'ship-review', 'done'].includes(member.phase) || GROUP_SHIP_STATUSES.includes(member.status));
const GROUP_DONE_STATUSES = ['merged', 'merged-to-parent', 'complete'];
export function groupCounts(group) {
  const counts = { working: 0, waiting: 0, skipped: 0, ship: 0, done: 0, total: group.members.length };
  for (const member of group.members) {
    if (member.state === 'waiting') counts.waiting += 1;
    else if (member.state === 'skipped') counts.skipped += 1;
    else if (member.state === 'launched' && GROUP_DONE_STATUSES.includes(member.status)) counts.done += 1;
    else if (groupMemberAtShip(member)) counts.ship += 1;
    else counts.working += 1;
  }
  return counts;
}
// "2 working · 1 waiting", as the plan's row and steps say it.
export function groupCountsLabel(group) {
  const { working, waiting, skipped, ship, done } = groupCounts(group);
  return [working && `${working} working`, ship && `${ship} at Ship`, waiting && `${waiting} waiting`, done && `${done} done`,
    skipped && `${skipped} skipped`].filter(Boolean).join(' · ');
}
const andList = items => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);
// The plan's page names every step a waiting step waits on.
export const planStepWaitLabel = step => `Waiting on ${andList((step.waitsOn || []).map(number => `step ${number}`))}`;
// The sidebar counts the runs still holding a waiting step back. A step stops
// holding it once any of its runs reaches Ship, as the server starts it, and
// one run building several steps counts once.
export function groupWait(group, member) {
  const others = group.members.filter(other => other !== member);
  const buildersOf = step => others.filter(other => (other.steps || [other.step]).includes(step));
  const steps = (member.waitsOn || []).filter(step => !buildersOf(step).some(groupMemberAtShip));
  if (!steps.length) return { label: 'Starting', title: 'Every step it waited on has reached Ship' };
  const runs = new Set(steps.map(step => buildersOf(step)[0] || step)).size;
  return { label: `Waiting on ${runs} run${runs === 1 ? '' : 's'}`,
    title: `Starts by itself when step${steps.length === 1 ? '' : 's'} ${andList(steps)} reach${steps.length === 1 ? 'es' : ''} Ship` };
}
// Sidebar labels track questions between runs.
export function runNoteLabel(note) {
  if (!note?.peerLabel || note.kind !== 'ask') return '';
  const peer = note.peerLabel;
  if (note.direction === 'out') return `asked ${peer} · ${note.answered ? 'answered' : 'waiting'}`;
  return note.answered ? `answered ${peer}` : `${peer} asked`;
}
// Sessions launched since the plan reveal carry `planReveal`, and opening the
// plan records `planReveal.revealedAt`; older sessions count as seen.
const planRevealState = meta => isPlanningRun(meta) && meta.planReveal && typeof meta.planReveal === 'object'
  ? meta.planReveal : null;
export const isPlanUnseen = meta => !!planRevealState(meta) && !planRevealState(meta).revealedAt;
export const isPlanRevealPending = meta => isPlanUnseen(meta) && isPlanningComplete(meta)
  && meta.status !== 'cancelled';
// The Planning tab waits while the plan is written and its questions are
// open, and stays away from a cancelled one. A ready plan shows it unseen.
export const isPlanTabHidden = meta => isPlanUnseen(meta) && !isPlanRevealPending(meta);
// Done wrote the terminal triple; the record is read-only from here.
export const isPlanningClosed = meta => isPlanningRun(meta) && meta.outcome === 'planning'
  && meta.phase === 'done' && meta.status === 'complete';
// The plan is not written yet: from the launch, through any question rounds,
// until it is ready to read. A run that turns out to answer a question is one
// too, until publishing its answer takes the route away.
export const isDraftingPlan = meta => isPlanningRun(meta) && !isPlanningComplete(meta)
  && !isPlanningClosed(meta) && meta.status !== 'cancelled';
// What a run is doing until its plan is ready. A package's start choice brings
// its own word (`startChoice` in its manifest, kept in the run's meta).
export const draftingWord = meta => (typeof meta?.startChoice?.busy === 'string' && meta.startChoice.busy)
  || (isDesignRun(meta) ? 'Designing' : 'Planning');
// What a busy run is doing, as its row, its lamp and Chat say it.
export const busyLabel = meta => (isDraftingPlan(meta) ? draftingWord(meta) : RUN_STATE_LABELS.working);
const planningLabel = meta => {
  const state = planningState(meta);
  const design = isDesignRun(meta);
  if (isPlanningClosed(meta)) return design ? 'Design closed' : 'Plan closed';
  if (isPlanRevising(meta)) return PLAN_REVISING_LABEL;
  if (state.state === 'complete') return design ? 'Design ready' : 'Plan ready';
  if (!state.round || meta.startChoice) return draftingWord(meta);
  return design ? `Design round ${state.round}` : `Planning round ${state.round}`;
};
export const canonicalPhase = (phase, lifecycleVersion) =>
  phase === 'ship' && ![3, 4].includes(lifecycleVersion) ? 'recap' : phase;
// A local review never delivers, though older ones were stamped phase=recap.
const isRecapReady = meta => meta.status === 'awaiting-gate' && !isLocalReviewRun(meta)
  && !isOrchestrationWorker(meta)
  && canonicalPhase(meta.phase, meta.lifecycleVersion) === 'recap';
export const isPresentReady = meta => meta.status === 'awaiting-gate'
  && !isOrchestrationWorker(meta)
  && canonicalPhase(meta.phase, meta.lifecycleVersion) === 'present';
export const isShipReady = meta => [3, 4].includes(meta.lifecycleVersion)
  && !isOrchestrationWorker(meta)
  && meta.status === 'awaiting-gate' && meta.phase === 'ship';
export const isFinalReady = meta => isShipReady(meta) || isPresentReady(meta) || isRecapReady(meta);
// Chat shows a failed-checks card only once a run reaches Ship (or its legacy
// final gate) and from there onward, never during Build, Verify, or a Ship
// hold while the agent may still solve the failure itself.
export const chatChecksReady = (meta, files = []) => !!meta
  && !isQuestionRun(meta, files)
  && !isOrchestrationWorker(meta)
  && meta.status !== 'cancelled'
  && !meta.shipHold
  && (meta.phase === 'ship' || isFinalReady(meta) || isDone(meta, files));
// The steps a run leaves for the user (a deploy, a token, a setting) are for
// after the work lands, so Chat and the sidebar show them once the run reaches
// Ship, or is done. A finished plan and an answered question never reach Ship,
// and an open step keeps them from settling all the same, so theirs show too.
export const manualStepsDue = (meta, files = []) => chatChecksReady(meta, files)
  || (!!meta && meta.status !== 'cancelled' && !isOrchestrationWorker(meta)
    && (isQuestionRun(meta, files) || (isPlanningComplete(meta) && !isPlanRevising(meta))));
// membership comes from the queue file via the payload — a recap-ready run is
// only "in merge queue" once someone actually queued it.
export const isMergeQueued = meta => meta.mergeQueued === true;
function ordinal(n) {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
}
// merge-to-main off (offerMergeToMain === false) -> the delivery path is a PR,
// so the mergeable label would mislead. Queue membership still wins.
export const finalReadyLabel = meta => isMergeQueued(meta)
  ? (meta.mergeCheckoutWait ? 'Waiting for checkout'
    : Number.isInteger(meta.mergeQueuePosition) && meta.mergeQueuePosition >= 2
      ? `${ordinal(meta.mergeQueuePosition)} in line to merge` : 'In merge queue')
  : (meta.offerMergeToMain === false ? 'Ready for PR' : 'Ready to merge');
export const isReadOnlyRun = meta => isMergedToParent(meta) || meta.remote === true
  || Boolean(meta.continuation || meta.continuationImport || meta.continuationStart)
  || Object.prototype.hasOwnProperty.call(meta || {}, 'outcome')
  || (![3, 4].includes(meta.lifecycleVersion) && ['complete', 'merged', 'merged-to-parent'].includes(meta.status));
// An `outcome` key alone makes isReadOnlyRun true, but only a run that also
// passes the strict predicate is a well-formed answer. Anything in between —
// meta written by hand instead of through orc-publish-question — kept the
// stub's repository keys, so it is read-only everywhere AND recognised
// nowhere. Return the offending keys so the UI can say which, and repair
// them, instead of showing controls disabled for no stated reason.
export function strandedQuestionKeys(value, files = []) {
  const meta = metaFor(value);
  if (!meta || !Object.prototype.hasOwnProperty.call(meta, 'outcome')) return [];
  if (isQuestionRun(value, files) || isPlanningClosed(meta) || isLocalReviewClosed(meta)) return [];
  return QUESTION_FORBIDDEN_META.filter(key =>
    Object.prototype.hasOwnProperty.call(meta, key)
    && !(key === 'parentRunId' && isProjectedQuestionParent(meta)));
}
// A well-formed answer, or any run whose own state is terminal. The strict
// answer predicate used to be the only route for a run carrying `outcome`, so
// a hand-published answer that kept a repository key was neither done nor
// running, and the sidebar labelled a finished run stale.
export const isDone = (meta, files = []) => isQuestionRun(meta, files)
  || meta.status === 'complete' || meta.status === 'merged' || isMergedToParent(meta) || meta.phase === 'done';
// The second line under the side panel's "No changes yet": why the run has no
// diff, and when one will show.
export function emptyDiffReason(meta = {}, files = []) {
  if (meta.status === 'cancelled') return 'This run was cancelled before it changed any code.';
  if (isDone(meta, files)) return 'This run finished without changing any code.';
  if (isPlanningRun(meta)) return 'This run is writing a plan. Its edits show here once the build starts.';
  if (canonicalPhase(meta.phase, meta.lifecycleVersion) === 'clarification') {
    return 'This run is still at Questions. Its edits show here once it starts building.';
  }
  return 'Its edits show here as the agent makes them.';
}
// Opening a PR records the run as complete, but review follow-ups still happen
// in its chat, so it stays listed until the PR poller sees it merge or close.
const hasPrLink = meta => typeof meta.prUrl === 'string' || (Array.isArray(meta.prUrls) && meta.prUrls.length > 0);
export const hasOpenPullRequest = meta => meta.status === 'complete' && meta.prState !== 'closed' && hasPrLink(meta);
// Whether Orc will see this run's open PR merge, so Chat waits for that before
// it offers Settle. The server only polls a run whose links are all on GitHub
// (pr_poll_urls in ui/serve.py); any other keeps its Settle.
export const awaitsPrMerge = meta => hasOpenPullRequest(meta)
  && (Array.isArray(meta.prUrls) ? meta.prUrls : [meta.prUrl]).every(url => typeof url === 'string' && url.includes('github.com'));
// Commits the open PR doesn't have yet: a feedback round waiting on its push,
// or work committed from chat after the PR opened, such as a merge-conflict
// fix. deliveryStatus is the server's check of the branch against the remote.
// A Deploy after merge still holding its run open: queued, running, or failed
// and not dismissed from its card (ui/deploys.py `blocking`).
export function deployHoldsRun(deploy) {
  const state = deploy?.state;
  return state === 'queued' || state === 'running' || (state === 'failed' && !deploy.dismissedAt);
}

export const prHasUnpushedCommits = meta => prPushPending(meta)
  || (hasOpenPullRequest(meta) && meta.deliveryStatus?.pushed === false);
// The open PR lacks the run's current pr-body.md or screenshots
// (ui/pr_body_sync.py): Update PR body puts them on it.
export const prBodyPending = meta => hasOpenPullRequest(meta) && meta.prBody?.pending === true
  && typeof meta.prBody.digest === 'string';
// The open PR has every commit on the branch, or Orc is still checking.
const prHasEveryCommit = meta => hasOpenPullRequest(meta) && !prPushPending(meta) && !prRepliesPending(meta)
  && (meta.deliveryStatus?.pushed === true || meta.deliveryStatus?.checking === true);
// What of a reply's offers, made at `since`, has been done, named as in
// CONTROLS (reply-offers.js). An agent also offers to write a PR body that
// already matches, so only an update after the reply counts.
export const doneSinceReply = (meta, since) => [
  prHasEveryCommit(meta) && 'push',
  hasOpenPullRequest(meta) && meta.prBody?.pending === false && Date.parse(meta.prBody.at) > Date.parse(since) && 'body',
].filter(Boolean);
// The open PR's screenshots predate UI commits on its branch
// (ui/shots_freshness.py), as a part of the PR card's Pushed row.
// The server sets it only for an open PR, a round waiting on its push included.
export function shotsStaleNote(meta) {
  const commits = meta.prState !== 'closed' && hasPrLink(meta) ? meta.shotsStale?.commits : 0;
  if (!Number.isInteger(commits) || commits < 1) return '';
  return `screenshots predate ${commits} UI commit${commits === 1 ? '' : 's'}`;
}
// The same as a sentence, for the round card and the done bar.
export function shotsStaleText(meta) {
  const note = shotsStaleNote(meta);
  return note && `${note[0].toUpperCase()}${note.slice(1)}.`;
}
// The host marks a finished run's result, or its reply to a follow-up, as
// unread (ui/run_unread.py); the run stays listed until someone reads it.
export const resultUnread = meta => meta?.unread === true
  && String(meta.unreadVersion || '').split(',').some(key => key.startsWith('result:'));
export const isOpenConversation = (meta, files = []) => isQuestionRun(meta, files)
  || resultUnread(meta)
  || hasOpenPullRequest(meta)
  || (meta.status === 'complete' && meta.parentCompletion?.schemaVersion === 1
    && meta.parentCompletion.manuallyClosed !== true)
  || (isPlanningRun(meta) && !isPlanningClosed(meta) && meta.status !== 'cancelled');
export const canCancelRun = meta => !isReadOnlyRun(meta) && !isDone(meta) && meta.status !== 'cancelled';
export const isSidebarDone = (meta, files = []) => !isOpenConversation(meta, files) && isDone(meta, files);
export const isRunning = meta => ['running', 'merging', 'merging-to-parent'].includes(meta.status) && !isDone(meta);
// session activity when the heartbeat gives no signal — derive from run status
// so the chip and its SR announcements always read Running or Idle
export const statusActivity = meta => isRunning(meta) ? 'running' : 'idle';
export const sessionActivity = meta => meta.sessionActivity;
export const sessionBackend = meta => meta?.sessionBackend === 'headless' ? 'headless' : null;
export const hasOwnedLivePane = () => false;
export const isHeadlessRun = meta => meta?.sessionBackend === 'headless';
export const sessionStatus = meta => meta.sessionAlive === true
  ? ((sessionActivity(meta) || statusActivity(meta)) === 'running' ? 'running' : 'idle')
  : 'offline';
export const sessionStatusLabel = meta => sessionStatus(meta) === 'running' ? busyLabel(meta) : '';
// The run's agent reports a turn in progress. A run resting at a gate or a
// finished plan reads Working while this holds (see runState). Unlike
// sessionStatus it never guesses from the run's own status: a run waiting to
// start has a live session and no turn yet.
export const agentWorking = meta => (meta.sessionAlive === true && sessionActivity(meta) === 'running')
  || (isHeadlessRun(meta) && meta.headlessTurn?.state === 'running' && !meta.headlessTurn.replied);
// Pushing can outlast the merge.
export const MERGE_WRAP_UP_MS = 900000;
// A server merge can land while Chat is idle. Only a new user message ends
// the report early, since Orc can start its own reporting turn after merging.
const reportingSinceMerge = meta => {
  const mergedAt = Date.parse(meta.mergedAt);
  const started = meta.headlessTurn?.userTurnAt;
  if (!Number.isFinite(mergedAt) || Date.parse(meta.sessionIdleAt) >= mergedAt) return false;
  return !Number.isFinite(started) || started * 1000 <= mergedAt;
};
export const mergeWrappingUpUntil = meta => (meta.status === 'merged' && !!meta.mergedAt
  && (meta.postMergePending === true || (meta.sessionAlive === true
    && sessionActivity(meta) === 'running' && reportingSinceMerge(meta))))
  ? Date.parse(meta.mergedAt) + MERGE_WRAP_UP_MS : null;
export const mergeWrappingUp = (meta, now = Date.now()) => {
  const until = mergeWrappingUpUntil(meta);
  return until !== null && now < until;
};
// While a shipped run merges, and while its session wraps up after the merge,
// the Ship slot keeps a disabled button saying so where Merge or Open PR sat.
// The label, or '' when the run is not merging.
export const shipMergingLabel = (meta, now = Date.now()) => {
  if (meta?.lifecycleVersion !== 4 || isOrchestrationWorker(meta)) return '';
  if (meta.status === 'merging-to-parent') return 'Merging to parent…';
  return meta.status === 'merging' || mergeWrappingUp(meta, now) ? 'Merging…' : '';
};
export const shipMergingButtonHtml = label => `<orc-button class="ship-merging" variant="primary" size="compact" disabled>${label}</orc-button>`;
export const showsMergedTerminalLabel = (meta, now = Date.now()) => meta.status === 'merged'
  && meta.sessionAlive === true && !mergeWrappingUp(meta, now);
export const doneSettled = (meta, now = Date.now()) => meta.status === 'merged' && !mergeWrappingUp(meta, now);
export const isForking = (meta, now = Date.now()) => (Array.isArray(meta.relationshipLaunches)
  && meta.relationshipLaunches.some(item => ['requested', 'launching'].includes(item?.state)))
  || (!!meta.forkingSince && (now / 1000 - meta.forkingSince) < 900)
  && !isDone(meta) && meta.status !== 'cancelled' && !isReadOnlyRun(meta);
// A reminder provider can quiet the exact request it saved, never answer it,
// pause the agent or grant permission to ship. With no provider all steps count.
export let runReminders = null;
export function extendRunReminders(provider) {
  runReminders = provider;
  return () => { if (runReminders === provider) runReminders = null; };
}
export const attentionDeferred = meta => !!(meta?.attentionVersion && runReminders?.deferred(meta));
// Optimistic counts in Chat already exclude the steps set aside.
export const openManualSteps = meta => Number.isInteger(meta?.manualSteps) && meta.manualSteps > 0
  ? meta.manualSteps - (meta.manualStepIds && runReminders?.savedSteps(meta) || 0) : 0;
// The open steps the sidebar shows: none until they are due.
export const shownManualSteps = (meta, files = []) => manualStepsDue(meta, files) ? openManualSteps(meta) : 0;
const manualStepsText = count => `${count} step${count === 1 ? '' : 's'} left for you. `
  + `Tick, skip or close ${count === 1 ? 'it' : 'them'} in Chat.`;
// An agent that owns its run and stays in conversation: it takes messages while
// it works and between turns, where other such agents only take answers.
export const isExternalConversation = meta => meta?.route === 'external' && meta.externalRun?.conversation === true;
export const showsWaitingOnYou = meta => meta.route === 'external'
  ? meta.status === 'running' && meta.externalRun?.status === 'needs-you'
  : meta.waitingOnYou === true && meta.status !== 'awaiting-gate';
const shipHoldWorking = meta => !!meta?.shipHold && sessionStatus(meta) === 'running';
// `underWay` says whether a plan's work has started, so a gate can be asked
// about with or without a Start work still on its way.
// When Orc will continue a run that waits out a usage limit: the time alone
// today, with the weekday on another day.
export function limitResumeText(iso, now = new Date()) {
  const when = new Date(iso || '');
  if (Number.isNaN(when.getTime())) return '';
  const time = when.toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true })
    .replace(/\s/g, '').toLowerCase();
  return when.toDateString() === now.toDateString() ? time
    : `${when.toLocaleDateString('en-GB', { weekday: 'short' })} ${time}`;
}
// The same, short enough for a run row.
export function limitWaitWant(limit, now = new Date()) {
  const time = limit?.state === 'scheduled' ? limitResumeText(limit.resumeAt, now) : '';
  return time ? `continues ${time}` : 'when usage frees up';
}
export const stalledRun = meta => (meta?.stalledRun && typeof meta.stalledRun === 'object' && !meta.stalledRun.recovering ? meta.stalledRun : null);
const attentionWhile = (meta, underWay) => (meta.status === 'escalated'
    && !shipHoldWorking(meta)
    && !(isConflictResolutionPending(meta) && !meta.pendingQuestion))
  || (meta.status === 'awaiting-gate' && !isShipReady(meta) && !underWay)
  || showsWaitingOnYou(meta)
  || meta.prReview?.attention === true
  || !!stalledRun(meta);
export const attentionActive = (meta, now = Date.now()) => !attentionDeferred(meta) && attentionWhile(meta, planWorkUnderWay(meta, now));
// The project's Deploy after merge (ui/deploys.py) failed and nobody dismissed it.
const deployFailed = meta => meta.status === 'merged' && meta.deploy?.state === 'failed' && !meta.deploy.dismissedAt;
// The Needs attention filter: the attention tag's and sound's rule, plus the
// Ship gates and failed deploys that have their own sound or label. A Ship
// gate already in the merge queue waits on Orc (even if a trial merge predicts
// a conflict, since Orc resolves it at the front) until a real escalation stops it.
export const needsAttention = (meta, now = Date.now()) => !attentionDeferred(meta)
  && (attentionWhile(meta, planWorkUnderWay(meta, now)) || (isShipReady(meta) && !isMergeQueued(meta)) || deployFailed(meta));
// A finished planning session, or a run stopped at its Plan gate, that no run
// builds yet. While Start work is on its way the gate stays open, so a launch
// that fails does not sound it a second time.
const planGateOpen = meta => meta.status === 'awaiting-gate' && !planningWorkStarted(meta)
  && (isPlanningComplete(meta)
    || (!isPlanningRun(meta) && canonicalPhase(meta.phase, meta.lifecycleVersion) === 'plan'));
// A plan waiting to be read. It is also attentionActive, so the plan edge is
// asked first.
export const isPlanReady = (meta, now = Date.now()) => planGateOpen(meta) && planStartingSince(meta, now) === null;
// A finished plan opens on its plan rather than Chat until work from it has
// started, whatever the session is doing: while it takes notes, waits on you,
// or after Done. One starting work opens there too, as its page is where Start
// was pressed. Once a run builds from it, Chat is where that work shows.
export const opensOnPlan = meta => (isPlanningComplete(meta) || meta?.planning?.designStage === 'preview')
  && meta.status !== 'cancelled'
  && (!planLaunchedWork(meta) || addedPlanWork(meta));
// Persist settled states so an early gate publication cannot consume the sound edge.
export const soundStateOf = (value, now = Date.now(), files = []) => {
  const meta = metaFor(value) || {};
  const artifacts = artifactsFor(value, files);
  const alive = meta.sessionAlive;
  const settled = (alive === false || (meta.sessionActivity !== 'running'
    && (alive !== true || meta.sessionActivity === 'idle')))
    && !agentWorking(meta)
    && meta.postMergePending !== true && !isMergeQueued(meta) && !isForking(meta, now);
  const asking = settled && !attentionDeferred(meta);
  const plan = asking && isPlanReady(meta, now);
  const activity = alive === false ? 'offline'
    : ['running', 'idle'].includes(meta.sessionActivity) ? meta.sessionActivity : null;
  const turn = meta.headlessTurn?.userTurn ?? meta.headlessTurn?.turn ?? null;
  // A question run answers with its own sound, and a worker reports to its run.
  const finishesWork = meta.outcome !== 'question' && !isQuestionRun(meta, artifacts)
    && meta.route !== 'orchestration-worker';
  return {
    ship: asking && isShipReady(meta),
    // Merged, or finished without merging; carrySoundState holds the user's
    // turn it finished on, so a later one is a reply to a follow-up.
    finishedRun: (meta.status === 'complete' || meta.status === 'merged' || isMergedToParent(meta)) && finishesWork,
    finished: settled && meta.status === 'complete' && finishesWork,
    turn,
    settled,
    attention: asking && (attentionActive(meta, now) || isQuestionRun(meta, artifacts)),
    plan,
    ...(plan && addedPlanWork(meta) ? { notifiedSteps: meta.planProgress.steps } : {}),
    merged: settled && (meta.status === 'merged' || isMergedToParent(meta)),
    activity,
    observed: typeof meta.status === 'string',
    // Which gates are open, settled or not: a gate that already sounded keeps
    // its sound while it stays open (carrySoundState). Only a gate: a run that
    // asks again, or a question run that finishes a follow-up, sounds again.
    open: { ship: isShipReady(meta), plan: planGateOpen(meta),
      attention: meta.status === 'awaiting-gate' && attentionWhile(meta, planningWorkStarted(meta)) },
  };
};
const GATE_SOUNDS = ['ship', 'attention', 'plan'];
// A poll that cannot see the session keeps the last known state. A gate that
// sounded stays sounded while it is open, so its agent answering a message
// and stopping there again plays nothing: each gate sounds once.
export const carrySoundState = (prev, next) => {
  if (prev?.activity && (!next.observed || next.activity === null)) return prev;
  const held = GATE_SOUNDS.filter(kind => prev?.[kind] && next.open?.[kind] && !next[kind]);
  next = held.length ? { ...next, ...Object.fromEntries(held.map(kind => [kind, true])) } : next;
  if (prev?.notifiedSteps && !next.notifiedSteps) next = { ...next, notifiedSteps: prev.notifiedSteps };
  if (!next.finishedRun) return next;
  // The user's turn the run finished on. A settled later one answered a
  // follow-up: it asks for the reply sound, not Merged or Finished again.
  const doneTurn = prev?.finishedRun ? (prev.doneTurn !== undefined ? prev.doneTurn : prev.turn) : next.turn;
  if (!next.settled && prev?.finishedRun) {
    return { ...next, doneTurn, reply: prev.reply, replyTurn: prev.replyTurn, merged: prev.merged, finished: prev.finished };
  }
  const reply = !!next.settled && next.turn !== doneTurn;
  return { ...next, doneTurn, reply, replyTurn: reply ? next.turn : null, merged: next.merged && !reply, finished: next.finished && !reply };
};
export const soundKindForStates = (prev, next) => {
  if (!prev || !next) return null;
  if (next.reply && (!prev.reply || next.replyTurn !== prev.replyTurn)) return 'attention';
  if (next.merged && !prev.merged) return 'merged';
  if (next.finished && !prev.finished) return 'finished';
  if (next.ship && !prev.ship) return 'ship';
  if (next.plan && next.notifiedSteps) return next.notifiedSteps !== prev.notifiedSteps ? 'plan' : null;
  if (next.plan && !prev.plan) return 'plan';
  if (next.attention && !prev.attention) return 'attention';
  return null;
};

const ACTIVE_PHASE_LABELS = {
  clarification: 'Clarifying', verify: 'Verifying', ship: 'Shipping', planning: 'Planning',
  launching: 'Starting', grilling: 'Starting', plan: 'Planning', build: 'Building', ponytail: 'Simplifying', review: 'Reviewing',
  a11y: 'Checking a11y', analytics: 'Checking analytics', audit: 'Auditing',
  mvp: 'Preparing MVP', qa: 'Running QA', recap: 'Recapping', docs: 'Writing docs', present: 'Shipping', pr: 'Opening PR', done: 'Done',
};

// post-gate refinement: a form-gate phase whose gate was already opened is no
// longer "Reviewing" — the answers are being applied. gatedPhases is written
// by bin/orc-ui + the gate-link hook at every awaiting-gate flip.
const GATED_ACTIVE_LABELS = {
  plan: PLAN_REVISING_LABEL,
  mvp: 'Applying MVP feedback', review: 'Applying review fixes',
  qa: 'Applying QA picks',
};
export const runningLabel = meta => {
  if (isLocalReviewRun(meta)) return isLocalReviewClosed(meta) ? 'Review closed'
    : meta.review?.verdict === 'ship' ? 'Safe to ship'
    : meta.review?.verdict === 'hold' ? 'Not safe to ship'
    : meta.review?.state === 'clean' ? 'Clean review'
    : 'Reviewing';
  if (meta.route === 'evals') return meta.evals?.reportRequestedAt ? 'Comparing' : 'Running candidates';
  const phase = canonicalPhase(meta.phase, meta.lifecycleVersion);
  if (isFinalReady(meta)) return finalReadyLabel(meta);
  if (isPlanningRun(meta)) return planningLabel(meta);
  const gated = (meta.gatedPhases || []).map(p => canonicalPhase(p, meta.lifecycleVersion));
  return (gated.includes(phase) && GATED_ACTIVE_LABELS[phase])
    || ACTIVE_PHASE_LABELS[phase] || phase || '';
};
// The PR feedback round is a phase-less gate: it parks a finished run on
// pr-comments.html with fixes committed and unpushed, and the push waits for the
// user's click (skills/orc-pr, "Push comments & commits"). Read from meta on disk —
// prFeedback.state IS the authority, so no payload-only flag is needed.
export const prPushPending = meta => meta.prFeedback?.state === 'awaiting-push';
// The round's replies still to post. One click pushes and then posts them.
export const prRoundHasReplies = meta => meta.prFeedback?.repliesFile === 'pr-replies.json'
  && !meta.prFeedback?.repliesPostedAt;
// A pushed round whose replies did not all post waits for the Push comments click.
export const prRepliesPending = meta => meta.prFeedback?.state === 'pushed' && prRoundHasReplies(meta);
// What the run's branch has that its PR lacks, such as "1 fix" or "2 commits",
// or '' when it lacks nothing.
export function prUnpushedText(meta) {
  if (!prHasUnpushedCommits(meta)) return '';
  const count = meta.deliveryStatus?.ahead;
  const [one, many] = prPushPending(meta) ? ['fix', 'fixes'] : ['commit', 'commits'];
  return count > 1 ? `${count} ${many}` : `1 ${one}`;
}
// Why a PR card's Address feedback is off right now, or '' when it can start
// a review round: never over a turn in progress, or a round that waits for
// your answers. A round that waits for its push takes the new comments along.
export function prAddressBlocker(meta, sending = false) {
  if (sending || agentWorking(meta)) return 'Orc is working on this run. Try again when it stops.';
  if (meta.prFeedback?.state === 'awaiting-answers') return 'A review round is waiting for your answers.';
  return '';
}
// Why nothing but Address feedback can start: also a round still to finish.
export function prRoundBlocker(meta, sending = false) {
  const blocker = prAddressBlocker(meta, sending);
  if (blocker) return blocker;
  if (prPushPending(meta)) return 'The last review round is waiting for you to push it.';
  if (prRepliesPending(meta)) return 'The last review round’s replies are waiting to be posted.';
  return '';
}
// What an open review round is waiting for, which the Review row says of a
// review the round already took, in place of the button that would start it.
export function prRoundText(meta) {
  if (!meta) return '';
  if (meta.prFeedback?.state === 'awaiting-answers') return agentWorking(meta) ? 'Orc is fixing them' : 'the plan is waiting for your answers';
  if (prPushPending(meta)) return 'answered, ready to push';
  return prRepliesPending(meta) ? 'the replies are ready to post' : '';
}
// Address feedback's two ways, which its split button offers
// (chat-pr-card.js): the round that plans each comment with the user, the
// default, or one that takes Orc's recommendation for every comment without
// asking. Both end at the round's push card, so neither writes to GitHub.
export const PR_ADDRESS_FIX_ALL = 'fix-everything';
export const PR_ADDRESS_CHOICES = [
  { value: 'ask', label: 'Address feedback', line: 'Plan each comment with you, then fix what you pick' },
  { value: PR_ADDRESS_FIX_ALL, label: 'Fix everything', line: 'Fix every comment Orc’s way, no questions. Nothing pushes until you press Push' },
];
// The choice `value` names, or the default for anything else.
export const prAddressChoice = value => PR_ADDRESS_CHOICES.find(choice => choice.value === value) || PR_ADDRESS_CHOICES[0];
// The message Address feedback sends: the same review round as asking in
// Chat, taking only the card's reviewer. Fix everything adds the sentence
// the review round reads as the answers given ahead of time
// (skills/orc-pr/references/pr-feedback-and-ci.md, step 6).
// People's open comments are named by their links instead, whoever left them.
export const prAddressRequest = (item, choice) => `Address the review ${item.links ? 'comments' : `feedback from ${item.who}`} on PR #${item.number}`
  + `${/^https:\/\//.test(item.url || '') ? ` (${item.url})` : ''}. Take only ${item.links ? `these comments: ${item.links.join(' ')}` : `${item.who}’s comments`}.`
  + (choice === PR_ADDRESS_FIX_ALL ? ' Fix everything: take your recommendation for every comment without asking me, make the fixes, and stop at the push card.' : '');
// The message Address suggestions sends: the same review round, taking
// only the comments a passing review marked optional, which the round may
// still leave alone. `links` are those comments' GitHub links.
export const prSuggestionsRequest = ({ who, number, prUrl, links = [] }) => `Address the optional suggestions ${who || 'the reviewer'} left on ${number ? `PR #${number}` : 'the pull request'}`
  + `${/^https:\/\//.test(prUrl || '') ? ` (${prUrl})` : ''}, which do not block the merge. Take only these comments`
  + `${links.length ? `: ${links.join(' ')}` : ''}. Plan each one with me, then fix what I pick.`;
// Settings > Projects > Ship action > Push to a PR (serve.py pr_push_action):
// one click pushes the commits, answers the review comments and asks the PR's
// review bot for a fresh review; pushes and answers; or pushes the commits
// alone and leaves the replies for Push comments. The setting is the default;
// the push button's menu picks any choice for its next press (serve.py
// pr_push_choices says the same). The first needs a review bot that takes a
// request comment: index.html's ORC_REVIEW_REQUEST holds its name and that
// comment, and it leads when there is one. `{reviewer}` in a line is its name.
export const PR_PUSH_REREVIEW = 'everything-and-rereview';
export const PR_PUSH_ACTIONS = [
  { value: PR_PUSH_REREVIEW, label: 'Push everything & re-review', line: 'Push, reply, resolve fixed threads, then ask {reviewer} to review again' },
  { value: 'comments-and-commits', label: 'Push comments & commits', line: 'Push, reply and resolve fixed threads' },
  { value: 'commits', label: 'Push commits', line: 'Push only; replies wait for Push comments' },
];
// The default without a review bot to ask.
export const DEFAULT_PR_PUSH_ACTION = 'comments-and-commits';
export const reviewRequestName = () => globalThis.ORC_REVIEW_REQUEST?.name || null;
// The push choices on offer, the default first, each line naming the reviewer.
export const prPushActions = (reviewer = reviewRequestName()) => PR_PUSH_ACTIONS
  .filter(action => reviewer || action.value !== PR_PUSH_REREVIEW)
  .map(action => ({ ...action, line: action.line.replace('{reviewer}', reviewer || 'the reviewer') }));
export const defaultPrPushAction = () => prPushActions()[0].value;
export const knownPrPushAction = value => (prPushActions().some(action => action.value === value) ? value : defaultPrPushAction());
export const prPushActionLabel = value => PR_PUSH_ACTIONS.find(action => action.value === knownPrPushAction(value)).label;
// Every push choice on offer for the push button's menu, the Settings default ticked.
export const prPushChoices = (choice = globalThis.ORC_PR_PUSH_ACTION) => prPushActions().map(action =>
  ({ ...action, isDefault: action.value === knownPrPushAction(choice) }));
// The button that pushes this run's unpushed commits, for `choice` (the
// Settings default unless a menu pick names another): what it says, whether
// it also posts the round's unposted replies, whether it then asks the review
// bot for a fresh review, and whether its menu offers every choice. A review
// round with no replies left pushes the same either way unless there is a
// review bot to ask, so it stays a plain Push to PR.
export function prPushButton(meta, choice = globalThis.ORC_PR_PUSH_ACTION) {
  const value = knownPrPushAction(choice);
  const hasReplies = prRoundHasReplies(meta);
  if (prPushPending(meta) && !hasReplies && !reviewRequestName()) {
    return { value, choosable: false, postReplies: false, requestReview: false, label: 'Push to PR' };
  }
  return { value, choosable: true, postReplies: hasReplies && value !== 'commits',
    requestReview: value === PR_PUSH_REREVIEW, label: prPushActionLabel(value) };
}
// What the push button asks the session when Orc cannot push the round itself.
// With no round on record, Push comments & commits still means answering the
// review comments the commits fix. Push commits says so outright, since the
// session's own hint follows the Settings default.
export function prPushRequest(runId, meta, choice = globalThis.ORC_PR_PUSH_ACTION) {
  const { value, postReplies, requestReview } = prPushButton(meta, choice);
  // serve.py pr_push_review_text says the same.
  const review = requestReview
    ? `, then ask ${reviewRequestName()} for a fresh review by posting \`${globalThis.ORC_REVIEW_REQUEST.comment}\` on the PR` : '';
  if (prPushPending(meta)) {
    return `PR action (${runId}): push feedback fixes${postReplies ? ' and post replies' : ''}${review}`;
  }
  const pr = meta.prUrl || meta.prUrls?.[0];
  const push = `Push ${meta.branch || 'this run\'s branch'} to its PR${pr ? ` (${pr})` : ''}`;
  if (postReplies) return `${push}, then post the review round's replies${review}.`;
  if (value === 'commits') return `${push}: commits only, leave the review comments for Push comments.`;
  return `${push}, then reply to and react 👍 on the review comments those commits fix and resolve their threads${review} (${prPushActionLabel(value)}).`;
}
export const isProjectRedirect = meta => meta?.status === 'cancelled'
  && /^redirected to standalone orc-init: \/\S/.test(meta.cancelReason || '');
export function runPauseActions(meta) {
  if (isReadOnlyRun(meta) || meta.route === 'orchestration-worker' || waitsOnRun(meta)
      || meta.phase === 'done' || meta.mergeQueued || !['running', 'awaiting-gate', 'escalated'].includes(meta.status)) return [];
  return [
    ...(meta.runPause ? [{ key: 'resume', label: meta.runPause === 'queued' ? 'Start now' : 'Resume run' }] : []),
    ...(meta.runPause !== 'manual' ? [{ key: 'pause', label: 'Pause run' }] : []),
    ...(meta.runPause !== 'until-idle' ? [{ key: 'pause-until-idle', label: 'Pause until other runs are idle' }] : []),
  ];
}

export function runPauseDetail(mode) {
  if (mode === 'queued') return QUEUED_FOR_PROJECT;
  return mode === 'until-idle' ? 'Orc resumes this run when other runs are idle.' : 'Resume this run when you’re ready.';
}

export const RUN_STATE_LABELS = {
  working: 'Working', queued: 'Queued', paused: 'Paused', idle: 'Your turn', blocked: 'Needs you', ready: 'Ready', started: 'Started',
  done: 'Done', cancelled: 'Cancelled', superseded: 'Superseded',
};
// The kind of work a run's agent has under way, as its waterfall names it
// (run_waterfall.NOW_KIND, plus `think`).
export const RUN_WORK_LABELS = {
  think: 'Thinking', read: 'Reading files', search: 'Searching', edit: 'Editing', command: 'Running commands',
  tool: 'Using tools', agent: 'Starting a subagent', question: 'Asking you',
};
export const STATE_COLORS = {
  working: 'var(--state-working, var(--accent))', queued: 'var(--muted)', paused: 'var(--muted)', idle: 'var(--yellow)', blocked: 'var(--orange)', ready: 'var(--green)', started: 'var(--orange)',
  done: 'var(--purple)', cancelled: 'var(--red)', superseded: 'var(--purple)',
};
const state = (key, detail = '', label = RUN_STATE_LABELS[key], want = '', { join = ' · ' } = {}) => ({
  key, label, detail, color: STATE_COLORS[key],
  ...(want ? { want } : {}),
  ...(want && join !== ' · ' ? { wantJoin: join } : {}),
});
export const stateWantText = s => (s?.want ? `${s.wantJoin ?? ' · '}${s.want}` : '');
export const stateText = s => `${s?.label || ''}${stateWantText(s)}`;
// The detail adds to the label, so it is left out when it only repeats it.
const busy = (meta, detail) => {
  const label = busyLabel(meta);
  return state('working', detail === label ? '' : detail, label);
};
// An accepted merge, from the queue taking it until it lands.
const merging = (detail, want = '') => ({ ...state('working', detail, 'Merging', want), merging: true });
// What a run rests at between turns. While its agent works the run reads
// Working instead, and goes back to this label when the turn ends.
const RESTING_KEYS = ['ready', 'started', 'blocked', 'idle'];
// A run that rests at Needs you says nothing of it while it works: the ask may
// be gone by the time the turn ends.
const restingDetail = own => own.key === 'blocked' ? ''
  : (own.label === RUN_STATE_LABELS[own.key] && !own.want && own.detail) || stateText(own);
// How long the run list trusts a queued Needs you check (ui/needs_you_check.py)
// to start and answer before it shows the old ask again.
const NEEDS_YOU_CHECK_MS = 30 * 60 * 1000;
// Orc asked this run's agent whether its old Needs you still stands, and it
// has not answered yet.
export function needsYouCheckPending(meta, now = Date.now()) {
  const check = meta?.needsYouCheck;
  if (meta?.status !== 'escalated' || !check || typeof check !== 'object' || check.checkedAt) return false;
  if ((check.escalatedAt ?? null) !== (meta.escalation?.escalatedAt ?? null)) return false;
  const queued = Date.parse(check.queuedAt);
  return Number.isFinite(queued) && now - queued < NEEDS_YOU_CHECK_MS;
}
// The host's read of the reviews on a run's open PR (ui/pr_updates.py).
export const prReview = meta => meta?.prReview || null;
export const prNeedsAttention = meta => prReview(meta)?.attention === true;
// News on the PR outranks a run that is only waiting for you; anything the
// run itself is doing or blocked on still reads first.
export function runState(meta, files = [], now = Date.now(), options = {}) {
  if (attentionDeferred(meta)) {
    // A new step on the same finished run still needs the reader.
    const steps = shownManualSteps(meta, files);
    if (steps) return { ...state('blocked', manualStepsText(steps), 'Needs you', `${steps} step${steps === 1 ? '' : 's'}`), countsSteps: true };
    return state('paused', 'Saved for later. The original request is still open.', 'Later');
  }
  if (meta?.continuation?.state === 'continued') return state('done', '', 'Continued on ' + meta.continuation.name);
  if (meta?.continuation) return state('paused', '', 'Check transfer to ' + meta.continuation.name);
  if (meta?.continuationImport) return meta.status === 'failed' ? state('done', '', 'Transfer failed') : state('paused', '', 'Receiving build');
  if (meta?.continuationStart) return state('blocked', 'Start the local agent in Chat.', 'Ready to continue');
  if (meta?.route === 'external' && meta.status !== 'cancelled') {
    switch (meta.externalRun?.status) {
      case 'needs-you': return state('blocked', 'Answer in Chat.', 'Needs you', 'answer questions');
      case 'ready': return state('ready', 'Open Chat for the result.');
      case 'failed': return state('blocked', 'Open Chat for details.', 'Failed');
      case 'working': return state('working');
      case 'idle': return state('idle');
    }
  }
  const own = ownRunState(meta, files, now, options);
  // A queued merge keeps its own label (Merging outranks Working), and a
  // review's gate stays put so its parent row is not handed the review's state.
  if (RESTING_KEYS.includes(own.key) && agentWorking(meta || {}) && !isMergeQueued(meta || {})
      && !isLocalReviewRun(meta)) {
    return { ...busy(meta, restingDetail(own)), resting: own };
  }
  const review = prReview(meta);
  if (!review) return own;
  const reviewing = review.reviewing && now < Date.parse(review.reviewingUntil) && !own.merged
    && !meta.broughtToMainAt && !review.attention ? `${review.reviewing} reviewing` : '';
  if (own.countsSteps && reviewing) return { ...own, label: reviewing };
  if (!['done', 'idle', 'ready'].includes(own.key)) return own;
  if (review.attention) return state('blocked', 'Something happened on the pull request. Open Chat to read it.', 'Needs you', 'PR update');
  // While the review bot has the PR there is nothing for you to do yet, so it
  // stands in for Done and PR approved.
  if (reviewing && (own.key === 'done' || review.state === 'approved')) {
    return state('paused', `${review.reviewing} is reviewing the pull request. Nothing for you to do yet.`, reviewing);
  }
  if (review.state === 'approved') return state('ready', 'The pull request is approved and not merged yet.', 'Ready', 'PR approved');
  // Posted in Slack for review (review_ask_state in ui/run_pull_request.py):
  // the run is still done, and its label says who has the PR now.
  if (review.posted && review.state !== 'changes_requested' && own.key === 'done' && !own.merged && !meta.broughtToMainAt) {
    return review.posted === 'waiting' && review.state !== 'picked-up'
      ? state('done', 'Posted in Slack for review. No one has picked it up yet.', 'Up for review')
      : state('done', 'Someone has picked up the review.', 'In review');
  }
  return own;
}
// What a theme draws a run as. A merged run with steps left reads as needing
// you, so Merged is asked first; a run you settled asks for nothing.
export function themeRunState(meta, files = [], settled = false) {
  if (isMerged(meta)) return 'merged';
  if (settled) return 'other';
  return { working: 'working', blocked: 'waiting', ready: 'waiting' }[runState(meta, files).key] || 'other';
}
function ownRunState(meta, files = [], now = Date.now(), { pending = false } = {}) {
  meta = meta || {};
  if (isProjectRedirect(meta)) return state('superseded', meta.cancelReason.trim());
  if (meta.status === 'cancelled') return state('cancelled', String(meta.cancelReason || '').trim());
  if (!isMergeQueued(meta)) {
    if (queuedForProject(meta)) return state('queued', QUEUED_FOR_PROJECT);
    if (meta.runPause && ['running', 'awaiting-gate', 'escalated'].includes(meta.status)) {
      return state('paused', runPauseDetail(meta.runPause));
    }
    // At a gate only a message waiting for the run's turn puts it in the queue.
    if (meta.status === 'running' && meta.focusQueue?.paused) {
      return state('queued', 'Orc resumes this run when its turn comes.');
    }
    if (['awaiting-gate', 'escalated'].includes(meta.status) && meta.focusQueue?.paused) {
      return state('idle', 'Orc sends your message when this run’s turn comes.', 'Message held');
    }
  }
  if (pending) return busy(meta, 'Starting');
  if (isLocalReviewRun(meta)) {
    // ui/serve.py sets reviewOutcome from GitHub: "approved" once you approve
    // the PR there, which settles the review whatever its verdict said, else
    // "merged" or "closed" once the PR leaves the open state.
    const settled = reviewHasResult(meta) && (meta.status === 'awaiting-gate' || isLocalReviewClosed(meta));
    if (meta.reviewOutcome === 'approved' && settled) {
      return state('done', 'You approved this pull request on GitHub.', 'Done', 'approved');
    }
    // bin/orc-pr-review records the review you posted from Chat's Your review card.
    const postedWant = { APPROVE: 'approved', REQUEST_CHANGES: 'changes requested', COMMENT: 'commented' }[meta.review?.posted?.event];
    if (postedWant && settled) {
      return state('done', 'You posted your review on GitHub.', 'Done', postedWant);
    }
    if (meta.status === 'awaiting-gate' && reviewHasResult(meta)) {
      if (meta.reviewOutcome === 'merged') return state('done', 'The pull request merged on GitHub.', 'Done', 'PR merged');
      if (meta.reviewOutcome === 'closed') return state('done', 'The pull request closed without merging.', 'Done', 'PR closed');
    }
    if (isLocalReviewClosed(meta)) {
      if (!reviewHasResult(meta)) {
        return state('cancelled', 'Review stopped', 'Cancelled', 'review stopped');
      }
      if (meta.review?.verdict === 'ship') return state('done', 'Nothing in this PR should stop the merge.', 'Done', 'safe to ship');
      if (meta.review?.verdict === 'hold') return state('done', 'Pass the blocking findings to the PR author.', 'Done', 'not safe to ship');
      return state('done', 'Reviewed', 'Done', 'reviewed');
    }
    if (meta.status === 'escalated') return state('blocked', 'Open the review to resolve the blocker.', 'Needs you', 'resolve blocker');
    if (meta.status === 'awaiting-gate') {
      if (reviewHasResult(meta) && meta.review?.verdict === 'ship') {
        return state('ready', 'Nothing in this PR should stop the merge.', 'Ready', 'safe to ship');
      }
      if (reviewHasResult(meta) && meta.review?.verdict === 'hold') {
        return state('blocked', 'Pass the blocking findings to the PR author.', 'Needs you', 'not safe to ship');
      }
      // Read-only fallback for historical local-review runs already on disk.
      const fallback = {
        clean: ['ready', 'no findings', 'Review finished with no open findings.', 'Ready'],
        flagged: ['blocked', 'findings flagged', 'Pass the findings to the PR author.', 'Needs you'],
      }[meta.review?.state] || ['blocked', 'review record', 'Historical review record.', 'Needs you'];
      return state(fallback[0], fallback[2], fallback[3], fallback[1]);
    }
    if (meta.sessionAlive === false) {
      return state('blocked', 'Open the review and resume its agent session.', 'Needs you', 'resume review');
    }
    if (showsWaitingOnYou(meta)) return state('blocked', 'Open the review conversation to respond.', 'Needs you', 'reply');
    if (meta.sessionActivity === 'idle') return state('blocked', 'Open the review conversation to continue.', 'Needs you', 'continue review');
    return state('working', 'Review in progress. Wait for the result.', 'Reviewing');
  }
  if (isQaRun(meta)) {
    if (meta.status === 'complete') return state('done', 'QA finished');
    if (meta.status === 'awaiting-gate') {
      if (meta.source === 'reproduction') return state('blocked', 'Open QA to view the saved result.', 'Needs you', 'view the saved result');
      return state('blocked', 'The QA steps are ready. Press QA to walk through them.', 'Needs you', 'walk through QA');
    }
    if (meta.status === 'running') {
      return state('working', 'Starting the app and writing the QA steps.', 'Writing QA steps');
    }
  }
  if (isQuestionRun(meta, files)) return state(meta.sessionActivity === 'running' ? 'working' : 'idle', 'Answered');
  if (meta.parentCompletion && isOpenConversation(meta, files)) return state('idle', 'Child work completed');
  if (isPlanningComplete(meta) && meta.linkedPlanBuild) {
    const { name, runId } = meta.linkedPlanBuild;
    return runId ? state('started', 'Started on ' + name) : state('blocked', 'Check the start on ' + name);
  }
  if (isPlanningClosed(meta)) return state('done', 'Planned');
  // The plan's own row stands in for its build until that run is listed.
  if (planStartingSince(meta, now) !== null) return state('working', 'Orc is launching a run to build this plan.', 'Starting');
  if (planningWorkStarted(meta)) {
    const unstarted = planStepsUnstarted(meta);
    // A plan that lists its runs beneath it reads as their group: Plan,
    // then how many work and wait beside it.
    if (isPlanGroupRoot(meta, meta.runId || meta.runGroup?.root)) {
      return state('started', `This plan's runs: ${groupCountsLabel(meta.runGroup)}.`, 'Started', 'plan');
    }
    return unstarted
      ? state('started', `${unstarted} of this plan's steps ${unstarted === 1 ? 'has' : 'have'} no run yet. Open the plan to start one.`,
        'Started', `${meta.planProgress.started} of ${meta.planProgress.steps - (meta.planProgress.skipped || 0)} steps`)
      : state('started', 'Work started');
  }
  if (isPlanRevising(meta)) return state('working', 'Orc is revising the plan from your notes.', PLAN_REVISING_LABEL);
  if (isPlanningComplete(meta)) return state('ready', '', isDesignRun(meta) ? 'Design ready' : 'Plan ready');
  if (Object.prototype.hasOwnProperty.call(meta, 'outcome')) return state('done');
  // A live headless turn is still reporting the result, so the run is not done yet.
  // A merged run keeps reading Merging through that report, so it goes straight to Done
  // (a run merged to its parent is read-only, so its only live turn is that report).
  const steps = openManualSteps(meta);
  // A merged run says Merged; with steps left it still sorts as needing you,
  // and reads Merged · 2 steps for you.
  const merged = isMerged(meta);
  const stepsWant = `${steps === 1 ? '1 step' : `${steps} steps`}${merged ? ' for you' : ''}`;
  const finished = (detail, reporting = state('working', 'Finishing up')) => isHeadlessRun(meta) && sessionStatus(meta) === 'running'
    ? reporting
    : steps ? { ...state('blocked', manualStepsText(steps), merged ? 'Merged' : 'Needs you', stepsWant), countsSteps: true, ...(merged ? { merged } : {}) }
      : merged ? { ...state('done', detail, 'Merged'), merged } : state('done', detail);
  if (isMergedToParent(meta)) return finished('Merged to parent', merging('Finishing up'));
  if (isForking(meta, now)) return state('working', 'Forking');
  if (meta.status === 'merging-to-parent') return merging('Merging to parent');
  if (meta.status === 'merging') return merging('Merging');
  if (meta.status === 'awaiting-gate' && !isFinalReady(meta)) {
    return state('blocked', canonicalPhase(meta.phase, meta.lifecycleVersion) === 'mvp' ? 'MVP ready' : gateNoun(meta), 'Needs you', gateWant(meta));
  }
  if (meta.broughtToMainAt) return finished('On main');
  if (meta.status === 'complete') {
    const summary = typeof meta.noDiffCompletion?.summary === 'string' ? meta.noDiffCompletion.summary.trim() : '';
    return finished(summary || 'Complete');
  }
  if (meta.status === 'merged') {
    // orc-merge-main still pushes after the merge commit, and Chat keeps its
    // Merging… button and holds Settle until it ends, so the row waits too.
    if (meta.postMergePending === true && mergeWrappingUp(meta, now)) return merging('Merging');
    // The project's Deploy after merge (ui/deploys.py) runs once the merge reaches origin.
    const deploy = meta.deploy?.state;
    if (deployFailed(meta)) return state('blocked', 'The deploy after this merge failed. Open Chat to retry it.', 'Needs you', 'retry deploy');
    if (deploy === 'queued' || deploy === 'running') return state('working', 'Deploying', 'Deploying');
    return finished('Merged', reportingSinceMerge(meta) ? merging('Finishing up') : state('working'));
  }
  if (isMergeQueued(meta) && (isFinalReady(meta) || meta.status === 'running')) {
    // The default branch and origin conflict: no merge here lands until a
    // session merges them, and a fix that stopped needs a person.
    const origin = meta.mergeOriginSync;
    if (origin?.state === 'origin-sync-stopped') return state('blocked', origin.detail || 'Main and origin conflict.', 'Needs you', 'merge with origin');
    if (origin?.state === 'waiting-origin-sync') return merging(origin.detail || 'Waiting for main to be merged with origin', 'waiting on origin');
    const pos = Number.isInteger(meta.mergeQueuePosition) && meta.mergeQueuePosition >= 2 ? meta.mergeQueuePosition : null;
    const want = meta.mergeCheckoutWait ? 'waiting for checkout' : pos ? `${ordinal(pos)} in line` : '';
    const files = Array.isArray(meta.mergeQueueConflict?.files) ? meta.mergeQueueConflict.files : [];
    const detail = meta.mergeQueueConflict
      ? (files.length
        ? `Will conflict with main in ${files.slice(0, 3).join(', ')}. Fixed before merging.`
        : 'Will conflict with main. Fixed before merging.')
      : finalReadyLabel(meta);
    return merging(detail, want);
  }
  if (isFinalReady(meta)) return state('ready', finalReadyLabel(meta), 'Ready', meta.offerMergeToMain === false ? 'open PR' : 'merge');
  if (meta.startAfter?.waiting === true && meta.status === 'running') {
    const targetTitle = meta.startAfter.title || meta.startAfter.runId || 'earlier run';
    return state('paused', `Starts after ${targetTitle}`, 'Waits for', targetTitle, { join: ' ' });
  }
  const wait = runWait(meta);
  if (wait) {
    const want = wait.runs.length === 1 ? (wait.runs[0].title || wait.runs[0].runId) : `${wait.runs.length} runs`;
    return state('paused', `Waiting for ${waitRunNames(wait)} to merge. Orc continues it then.`, 'Waits for', want, { join: ' ' });
  }
  // orc-ship-hold: a reopened decision took the branch off Ship until it is ready again.
  // While the run is still building or working it is not waiting on you, so it reads like any other working run.
  if (meta.status === 'escalated' && meta.shipHold) {
    const reason = String(meta.shipHold.reason || '');
    if (sessionStatus(meta) === 'running') return state('working', reason);
    return state('blocked', reason, 'Needs you', 'not ready');
  }
  if (isConflictResolutionPending(meta) && !meta.pendingQuestion && !showsWaitingOnYou(meta)) {
    return merging(conflictResolutionWaitingText(meta), meta.mergeWaitingOn?.title ? 'waiting' : 'resolving conflict');
  }
  if (needsYouCheckPending(meta, now)) {
    return state('working', 'Orc is checking this still needs you before showing it again.', 'Checking', 'still needed?');
  }
  if (meta.status === 'escalated') {
    // bin/orc-escalate records what the run is waiting on.
    const reason = String(meta.escalation?.reason || '').trim();
    const detail = reason || (meta.mergeConflict ? 'Resolve the merge conflict in Chat to continue.' : 'Read the latest reply in Chat, then respond to continue.');
    if (meta.pendingQuestion || showsWaitingOnYou(meta)) return waitingState(meta, detail);
    return state('blocked', detail, 'Needs you', meta.mergeConflict ? 'merge conflict' : 'reply');
  }
  if (meta.phase === 'done') return finished();
  if (showsWaitingOnYou(meta)) return waitingState(meta, 'Waiting on you');
  if (isHeadlessRun(meta) && meta.sessionActivity === 'idle') {
    if (tasksRunning(meta)) return busy(meta, tasksWaitingText(meta));
    if (meta.messageHeld === true) return state('idle', 'Your message is held. Open Chat to send or edit it.', 'Message held');
    const stalled = stalledRun(meta);
    const limit = stalled?.kind === 'limit_reached' && stalled.autoSafe && !stalled.autoAttempted ? stalled.limit : null;
    if (limit) {
      return state('paused', stalled.summary, 'Waiting for limit', limitWaitWant(limit));
    }
    if (stalled) {
      const want = stalled.action === 'fresh_session' ? 'unstick session'
        : stalled.dirty ? 'stalled · dirty branch' : 'stalled';
      return state('blocked', stalled.summary || 'Run stalled mid-work. Open Chat to continue.', 'Needs you', want);
    }
    return state('idle', 'Reply in Chat to continue.');
  }
  return busy(meta, meta.status === 'running' && meta.phase ? runningLabel(meta) : '');
}
const GATE_NOUNS = {
  plan: 'plan gate', mvp: 'MVP checkpoint',
  review: 'review gate', qa: 'QA gate', recap: 'recap decision',
  present: 'ship decision',
  ship: 'ship decision', clarification: 'clarification decision',
  planning: 'planning questions',
};
export const gateNoun = meta => {
  if (isLocalReviewRun(meta)) return 'review recap';
  if (isPlanningComplete(meta)) return 'next steps';
  if (prPushPending(meta)) {
    const label = prPushButton(meta).label;
    return `PR comments — ${label[0].toLowerCase()}${label.slice(1)}`;
  }
  if (prRepliesPending(meta)) return 'PR comments — push comments';
  const phase = canonicalPhase(meta.phase, meta.lifecycleVersion);
  return GATE_NOUNS[phase] || (phase ? `${phase} gate` : 'gate');
};
// What a run waiting on you needs, as its sidebar row says it. A wait is not a
// fault, so none of these reads Blocked.
const GATE_WANTS = {
  clarification: 'answer questions', planning: 'answer questions',
  plan: 'approve plan', mvp: 'check MVP', review: 'read review', qa: 'walk through QA',
  recap: 'read recap', present: 'approve ship', ship: 'approve ship',
};
const gateWant = meta => {
  if (prPushPending(meta) || prRepliesPending(meta)) return 'push PR comments';
  return GATE_WANTS[canonicalPhase(meta.phase, meta.lifecycleVersion)] || 'reply';
};
// The label already counts the questions, including on an escalation.
function waitingState(meta, detail) {
  const asked = meta.questionCount > 0 ? meta.questionCount : meta.pendingQuestion?.questions?.length || 0;
  const waiting = state('blocked', detail, 'Needs you', waitingWant(meta, asked));
  return asked ? { ...waiting, countsQuestions: true } : waiting;
}
const waitingWant = (meta, asked) => {
  if (asked > 1) return `${asked} questions`;
  if (asked === 1 || meta.pendingQuestion) return 'question';
  if (meta.secretRequests > 0) return meta.secretRequests > 1 ? `${meta.secretRequests} secrets` : 'add secret';
  return 'reply';
};
function headerSession(meta, { merging }) {
  if (!isHeadlessRun(meta)) return null;
  const turn = meta.headlessTurn;
  // The agent has replied; only background tasks it started keep its turn.
  if (turn?.state === 'running' && turn.replied) {
    return { activity: 'idle', backgroundTasks: turn.backgroundTasks || [] };
  }
  if (sessionActivity(meta) === 'running' || turn?.state === 'running') {
    return { activity: merging ? 'merging' : 'running', backgroundTasks: [] };
  }
  const labels = { failed: 'Turn failed',
    interrupted: 'Turn interrupted', unknown: 'Turn outcome unknown' };
  if (!labels[turn?.outcome]) return null;
  // A pause interrupts the turn on purpose; the Chat's Paused card says so.
  if (turn.outcome === 'interrupted' && (meta.runPause || meta.focusQueue?.paused)) return null;
  return { outcome: turn.outcome, label: labels[turn.outcome],
    cause: turn.cause, continuation: turn.continuation,
    exitCode: turn.exitCode, providerOutcome: turn.providerOutcome, backgroundTasks: [] };
}

// One payload in, view-ready decisions out. "now" is epoch milliseconds so
// timers and tests share the same decision.
export function presentRun(run, { now = Date.now() } = {}) {
  const meta = run?.meta || {};
  const files = run?.files || [];
  const answered = isQuestionRun(meta, files);
  const done = isDone(meta, files);
  const runStateNow = runState(meta, files, now, { pending: !!run?.pending });
  const status = sessionStatus(meta);
  const session = headerSession(meta, { merging: runStateNow.merging === true });
  const deferred = attentionDeferred(meta);
  const badges = {
    answered, attention: !deferred && showsWaitingOnYou(meta),
    // Older hosts mark every stopped turn. Only their actionable states qualify.
    unread: !deferred && meta.unread === true && (['blocked', 'ready'].includes(runStateNow.key)
      || !!meta.unreadVersion && (runStateNow.key === 'idle' || !!meta.pendingQuestion || showsWaitingOnYou(meta)))
      // The host shows a result only once the run's turn has ended.
      || resultUnread(meta),
    questions: !deferred && meta.questionCount > 0 ? meta.questionCount : 0,
  };
  return {
    badges,
    state: runStateNow,
    // Your turn on a done run is a finished conversation kept open for
    // follow-ups, and a cancelled or superseded run will not go on, so none needs asking.
    unfinished: !['done', 'cancelled', 'superseded'].includes(runStateNow.key) && !(runStateNow.key === 'idle' && done)
      && !isLocalReviewResultIn(meta),
    sidebar: {
      stale: !done && !run?.pending && !isRunning(meta)
        && !['awaiting-gate', 'escalated', 'cancelled'].includes(meta.status),
      session: { status, label: sessionStatusLabel(meta) },
    },
    header: {
      session,
    },
    sound: soundStateOf(meta, now, files),
    mergeWrapUpUntil: mergeWrappingUpUntil(meta),
  };
}
