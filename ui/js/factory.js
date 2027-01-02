// The Agents tab combines the live run feed with a Townlet map and a
// selectable roster. A plot and its roster row open the same ticket.
import { bindModelIcons, harnessMark, modelAgent, modelGlyph, modelIconHtml } from './agent-marks.js';
import { announce, esc, runCreated, runs } from './core.js';
import { knownHarness } from './harnesses.js';
import { effortLabel, timeLimitDeadline, timeLimitName } from './launch-options.js';
import { modelLabel, RUN_WORK_LABELS, runState } from './run-presentation.js';
import { evalsParentOf } from './evals-family.js';
import { formatElapsed } from './chat-timeline.js';
import { costTokens, costUsd, runTally } from './waterfall-model.js';
import { availableThemes, paintedFunMode } from './fun-modes.js';
import { onReducedMotionChange, reducedMotion } from './motion.js';
import { mountSwarmPanel } from './swarm-panel.js';
import { isSwarmRun } from './swarm-summary.js';

import { FACTORY_KEY } from './secondary-screens.js';

const FACTORY_POLL_MS = 2000;
// The tally reads Run Control's waterfall, which costs more to build than the
// agent feed, so it is asked for as Control asks: soon while it is still
// being read, every few seconds while anything is working, then not again.
const FACTORY_TALLY_LIVE_MS = 5000;
const FACTORY_TALLY_MORE_MS = 400;
const FACTORY_TALLY_RETRY_MS = 15000;
const FACTORY_TALLY_ROLL_MS = 420;
const FACTORY_CATCH_UP_MS = 400;
const FACTORY_ROSTER_HIDDEN_KEY = 'orcFactoryRosterHidden';
const SWARM_PANEL_WIDTH_KEY = 'orcSwarmPanelWidth';
const SWARM_PANEL_STACKED_MEDIA = '(max-width: 900px)';
const SWARM_PANEL_MIN_WIDTH = 360;
const SWARM_STAGE_MIN_WIDTH = 260;
const SWARM_PANEL_RESIZE_STEP = 20;
const SWARM_PANEL_RESIZE_BIG_STEP = 80;
// Where each key moves the roster pick from row `at` of `count` (-1: none yet).
// The ends wrap.
const FACTORY_ROSTER_KEYS = {
  ArrowDown: (at, count) => (at + 1) % count,
  ArrowUp: (at, count) => (at <= 0 ? count : at) - 1,
  Home: () => 0,
  End: (at, count) => count - 1,
};
const FACTORY_SUBAGENT_STATES = { running: 'running', done: 'done', error: 'failed', interrupted: 'stopped' };
const FACTORY_TASK_STATES = {
  queued: 'queued', launching: 'queued', running: 'running', waiting: 'running',
  completed: 'done', failed: 'failed', cancelled: 'stopped', interrupted: 'stopped',
};
const FACTORY_RUN_STATES = { complete: 'done', merged: 'done', 'merged-to-parent': 'done', cancelled: 'stopped', escalated: 'failed' };
// A worker's result reaches the main agent in a hand-off of its own; until it
// is acknowledged the job is `ready`, not `done`.
const FACTORY_UNCOLLECTED = new Set(['pending', 'sending', 'unread']);
const FACTORY_STATE_LABELS = {
  queued: 'Queued', running: 'Working', ready: 'Result ready', done: 'Delivered', failed: 'Failed', stopped: 'Stopped',
  unknown: 'Status unavailable',
};
const FACTORY_MAIN_LABELS = { working: 'Working', idle: 'Idle', waiting: 'Waiting on you', done: 'Finished', stopped: 'Stopped' };
// The run's counts under "Main agent's work", in this order; a count of none is left out.
const FACTORY_WORK_COUNTS = [['command', 'Commands run'], ['read', 'Files read'], ['edit', 'Files edited'], ['search', 'Searches']];
const factoryStatusText = (state, main = false) => main ? FACTORY_MAIN_LABELS[state] || 'Idle'
  : FACTORY_STATE_LABELS[state] || FACTORY_STATE_LABELS.unknown;
const FACTORY_SUMMARY_STATES = [
  ['running', 'working'], ['queued', 'queued'], ['ready', 'ready to collect'], ['done', 'delivered'], ['failed', 'failed'],
  ['stopped', 'stopped'],
];
const FACTORY_OPEN_ARROW = '<svg class="factory-agent-arrow" viewBox="0 0 12 12" aria-hidden="true"><path d="M4 2.5h5.5V8M9.2 2.8 2.8 9.2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const FACTORY_CLOSE_ICON = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="m3 3 6 6M9 3 3 9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
const FACTORY_ADVISOR_LABELS = { reading: 'Reading', idle: 'Idle' };
// How many of the advisor's asks its ticket lists.
const FACTORY_ADVISOR_ASKS_SHOWN = 4;
const FACTORY_ADVISOR_ICON = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 3.5c2-.9 3.8-.7 5.5.6 1.7-1.3 3.5-1.5 5.5-.6v9c-2-.9-3.8-.7-5.5.6-1.7-1.3-3.5-1.5-5.5-.6Z"/><path d="M8 4.1v9"/></svg>';
const FACTORY_KIND_LABELS = {
  worker: 'Orchestrate worker',
  orchestrator: 'CLI orchestrator',
  swarm: 'Swarm worker',
  workflow: 'Workflow',
  subagent: 'Subagent',
};
const FACTORY_SUBAGENT_KINDS = new Set(['orchestrator', 'swarm', 'workflow', 'subagent']);
const FACTORY_TIME_LABELS = { queued: 'Queued for', running: 'Working for', ready: 'Took', done: 'Took', failed: 'Ran for', stopped: 'Ran for', unknown: 'Ran for' };
const FACTORY_STATION_ICON = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 1.8 13.5 5v6L8 14.2 2.5 11V5Z"/><path d="M2.5 5 8 8.2 13.5 5M8 8.2v6"/></svg>';
const FACTORY_CLOUD_ICON = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.6 12.4h6.9a2.8 2.8 0 0 0 .4-5.57A4.1 4.1 0 0 0 4 5.8a3.1 3.1 0 0 0 .6 6.6Z"/></svg>';
const FACTORY_PERSISTENT_ICON = '<svg viewBox="0 0 16 10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M5.2 8C3.1 8 1.5 6.7 1.5 5s1.6-3 3.7-3c1.6 0 2.5 1.3 2.8 3 .3 1.7 1.2 3 2.8 3 2.1 0 3.7-1.3 3.7-3s-1.6-3-3.7-3c-1.6 0-2.5 1.3-2.8 3-.3 1.7-1.2 3-2.8 3Z"/></svg>';

// ---------- what the map shows (pure, so tests/test-factory.js runs it) ----------

// Bounds for the resizable Swarm side panel inside the Factory grid.
// Keeps 360px for the panel when space permits while reserving room for the
// map controls on the stage.
export function swarmPanelWidthBounds(containerWidth, min = SWARM_PANEL_MIN_WIDTH, minStage = SWARM_STAGE_MIN_WIDTH) {
  const room = Number.isFinite(containerWidth) ? Math.floor(containerWidth) : 0;
  const max = Math.max(0, room - minStage);
  return { min: Math.min(min, max), max };
}

export function swarmPanelClampWidth(width, containerWidth, min = SWARM_PANEL_MIN_WIDTH, minStage = SWARM_STAGE_MIN_WIDTH) {
  const bounds = swarmPanelWidthBounds(containerWidth, min, minStage);
  return Math.round(Math.min(bounds.max, Math.max(bounds.min, width)));
}

export function parseSwarmPanelWidth(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? Math.round(value) : null;
}

function readSwarmPanelWidth() {
  try { return parseSwarmPanelWidth(localStorage.getItem(SWARM_PANEL_WIDTH_KEY)); } catch { return null; }
}

function writeSwarmPanelWidth(width) {
  try { localStorage.setItem(SWARM_PANEL_WIDTH_KEY, String(width)); } catch {}
}

function clearSwarmPanelWidth() {
  try { localStorage.removeItem(SWARM_PANEL_WIDTH_KEY); } catch {}
}

// The main agent's own work from Run Control's waterfall (`work`, from
// run_waterfall._work): what it is doing now (a RUN_WORK_LABELS key, null
// while it does nothing) and since when, the run's counts, and the pile its
// finished tool calls build. Null when the waterfall has none.
export function factoryWork(data) {
  const work = data?.work;
  if (!work || typeof work !== 'object') return null;
  const count = value => (Number.isFinite(value) && value >= 0 ? value : 0);
  const now = work.now && RUN_WORK_LABELS[work.now.kind] ? work.now.kind : null;
  return {
    now, since: now ? factoryTime(work.now.since) : null,
    counts: Object.fromEntries(FACTORY_WORK_COUNTS.map(([key]) => [key, count(work.counts?.[key])])),
    failed: count(work.failed?.command),
    batches: count(work.batches),
    pile: Array.isArray(work.pile) ? work.pile.map(Boolean) : [],
    lastFailed: !!work.lastFailed,
    compactions: count(work.compactions),
  };
}

// Include live work in the main agent’s ticket.
export function factoryMainStatusText(main) {
  const doing = main?.state === 'working' && main.work?.now ? RUN_WORK_LABELS[main.work.now] : '';
  return doing || FACTORY_MAIN_LABELS[main?.state] || 'Idle';
}

export function factoryMainState(meta = {}) {
  if (['complete', 'merged', 'merged-to-parent'].includes(meta.status)) return 'done';
  if (meta.status === 'cancelled') return 'stopped';
  if (meta.status === 'awaiting-gate' || meta.status === 'escalated' || meta.pendingQuestion) return 'waiting';
  const live = meta.sessionAlive === true || meta.sessionBackend === 'headless';
  return live && meta.sessionActivity === 'running' ? 'working' : 'idle';
}
// The main agent's states once its run is over.
const FACTORY_ENDED = new Set(['done', 'stopped']);

const factoryTime = value => {
  const at = typeof value === 'number' ? value : Date.parse(value);
  return Number.isFinite(at) ? at : null;
};
const factoryFirstLine = text => (typeof text === 'string' ? text.trim().split('\n')[0].slice(0, 80) : '');
const factoryText = value => (typeof value === 'string' ? value.trim() : '');
const factoryCount = value => (Number.isFinite(value) && value >= 0 ? value : null);

export const factoryModelText = model => modelLabel(model).replace(/^Claude /, '');
// The run's own agent: an evals run's is its judge.
const factoryMainName = main => main?.name || 'Main agent';
// Where a worker's or a candidate's run belongs, as the roster's way back says it.
const factoryParentText = parent => (parent.meta?.route === 'evals'
  ? `Part of Evals: ${String(parent.meta?.title || parent.id).replace(/^Evals:\s*/i, '')}`
  : `Part of ${parent.meta?.title || parent.id}`);
// The roster and the map labels are narrow, so the long levels are cut to fit them.
const FACTORY_EFFORT_SHORT = { medium: 'Med', xhigh: 'xhigh' };
export const factoryEffortText = effort => (Object.hasOwn(FACTORY_EFFORT_SHORT, effort) ? FACTORY_EFFORT_SHORT[effort] : effortLabel(effort));
// An agent's model with the effort it works at, as Chat's session badge writes them.
export const factoryEngineText = (agent, separator = ' ') => [factoryModelText(agent.model), factoryEffortText(agent.effort)].filter(Boolean).join(separator);

// What passed between the main agent and one of its agents: `sent` is every
// set of instructions it was handed (its brief, then each message after) and
// `returned` the result that came back. Sizes are null when the feed has none.
function factoryTraffic(row) {
  const messages = factoryCount(row.messages) || 0;
  const brief = factoryCount(row.briefBytes);
  return {
    sent: { packets: 1 + messages, bytes: brief === null ? null : brief + (factoryCount(row.messageBytes) || 0), messages },
    returned: { bytes: factoryCount(row.resultBytes) },
  };
}

function factoryCloudInfo(entry = {}, fallbackHarness = '') {
  const harness = factoryText(entry?.harness || entry?.agent || fallbackHarness);
  const known = harness ? knownHarness(harness) : null;
  if (!entry?.cloud && !known?.cloud) return { harness, cloud: false, cloudLabel: '' };
  const label = factoryText(entry?.cloudLabel) || known?.label || harnessMark(harness)?.[0]
    || (harness ? harness.charAt(0).toUpperCase() + harness.slice(1) : 'Cloud');
  return { harness, cloud: true, cloudLabel: label };
}

function factoryCloudAttrs(entry) {
  const info = factoryCloudInfo(entry);
  if (!info.cloud) return '';
  return ` data-cloud="true"${info.harness ? ` data-harness="${esc(info.harness)}"` : ''}`;
}

function factoryCloudTagHtml(entry) {
  const info = factoryCloudInfo(entry);
  if (!info.cloud) return '';
  const mark = harnessMark(info.harness)?.[1] || FACTORY_CLOUD_ICON;
  return `<span class="factory-cloud-tag" title="${esc(`${info.cloudLabel} cloud agent`)}"><span class="factory-cloud-tag-icon" aria-hidden="true">${mark}</span>${esc(info.cloudLabel)}</span>`;
}

// The advisor the run's agent has asked, from the feed's record of its asks
// (oldest first), or null when it never has. It is reading while the newest
// ask is open and the agent is still there to hear the answer.
export function factoryAdvisor(data, meta = {}) {
  const asks = (Array.isArray(data?.asks) ? data.asks : []).filter(ask => ask && typeof ask.id === 'string').map(ask => ({
    id: ask.id, status: ['reading', 'answered', 'failed', 'dropped'].includes(ask.status) ? ask.status : 'dropped',
    model: factoryText(ask.model), startedAt: factoryTime(ask.startedAt), endedAt: factoryTime(ask.endedAt),
    durationMs: factoryCount(ask.durationMs), readTokens: factoryCount(ask.readTokens), wroteTokens: factoryCount(ask.wroteTokens),
    before: factoryText(ask.before), after: factoryText(ask.after), errorText: factoryText(ask.errorText),
  }));
  if (!asks.length) return null;
  const latest = asks.at(-1);
  if (latest.status === 'reading' && meta.sessionAlive === false) latest.status = 'dropped';
  const reading = latest.status === 'reading';
  return {
    id: 'advisor', kind: 'advisor', name: 'Advisor', state: reading ? 'reading' : 'idle',
    model: latest.model || [...asks].reverse().find(ask => ask.model)?.model || '',
    total: Math.max(asks.length, factoryCount(data.total) || 0), asks, current: reading ? latest : null,
  };
}

// ---------- an evals judge's candidates ----------

// Where a candidate has got to, for its island and its roster row, from the
// run state Orc shows everywhere else: `waiting` when it needs you.
const FACTORY_CANDIDATE_STATES = {
  working: 'running', started: 'running', queued: 'queued', paused: 'queued', idle: 'waiting', blocked: 'waiting',
  ready: 'ready', done: 'done', cancelled: 'stopped', superseded: 'stopped',
};
// What needs you leads the roster; each group keeps the candidates' own order.
const FACTORY_CANDIDATE_ORDER = ['waiting', 'ready', 'failed', 'running', 'queued', 'done', 'stopped'];
const FACTORY_CANDIDATE_SUMMARY = [['waiting', 'needs you'], ['ready', 'ready'], ['failed', 'failed'], ['running', 'working'], ['queued', 'starting']];

// One evals candidate: its run state as Orc words it (`status`), its island's
// state and where its run has got to.
function factoryCandidateStatus(child, run) {
  if (child?.state === 'failed') return { state: 'failed', status: { label: 'Launch failed' }, where: factoryText(child.error) };
  if (!run) return { state: 'queued', status: { label: 'Starting' }, where: '' };
  const meta = run.meta || {};
  const status = runState(meta, run.files || []);
  const state = FACTORY_CANDIDATE_STATES[status.key] || 'running';
  const phase = factoryPhaseText(meta.phase);
  const where = !phase ? ''
    : state === 'waiting' && meta.status === 'escalated' ? `Escalated at ${phase}`
      : meta.status === 'awaiting-gate' ? `${phase} gate` : phase;
  return { state, status, where };
}

// A judge's candidate plots come from the run list. Open a candidate to
// load its individual agents.
export function factoryCandidates(run, allRuns = []) {
  const evals = run?.meta?.route === 'evals' ? run.meta.evals || {} : null;
  if (!evals) return [];
  const children = new Map((evals.children || []).map(child => [child.index, child]));
  return (Array.isArray(evals.candidates) ? evals.candidates : []).map((candidate, order) => {
    const child = children.get(candidate.index) || {};
    const childRun = child.childRunId ? allRuns.find(entry => entry.id === child.childRunId) || null : null;
    const meta = childRun?.meta || {};
    const { state, status, where } = factoryCandidateStatus(child, childRun);
    const created = childRun ? runCreated(childRun) : NaN;
    const settledAt = factoryTime(child.settledAt);
    return {
      id: `island:${child.childRunId || `#${candidate.index ?? order}`}`, kind: 'candidate', runId: childRun?.id || null,
      name: factoryText(candidate.label) || factoryText(child.label) || meta.title || 'Candidate',
      model: candidate.model || meta.launchModel || meta.model || '', effort: candidate.effort || meta.launchEffort || '',
      agent: candidate.agent || meta.harness || '', state, status, where,
      settled: settledAt !== null || child.state === 'failed',
      startedAt: Number.isFinite(created) ? created * 1000 : null, endedAt: settledAt,
    };
  });
}

// The roster lists candidates by what needs you first.
export const factoryCandidateRoster = candidates => [...candidates]
  .sort((a, b) => FACTORY_CANDIDATE_ORDER.indexOf(a.state) - FACTORY_CANDIDATE_ORDER.indexOf(b.state));

const factoryCandidateLink = (candidate, inner, className) => (candidate.runId
  ? `<a class="${className}" href="${factoryRunHref(candidate.runId)}" title="${esc(`Open ${candidate.name}'s Factory`)}">${inner}</a>`
  : `<span class="${className}">${inner}</span>`);

// A candidate's roster row: its name travels to its own Factory.
export function factoryCandidateHtml(candidate, now = Date.now()) {
  const name = factoryCandidateLink(candidate, `<span>${esc(candidate.name)}</span>${candidate.runId ? FACTORY_OPEN_ARROW : ''}`, 'factory-agent-name');
  const details = [candidate.where ? esc(candidate.where) : ''];
  if (!candidate.settled && candidate.state !== 'failed' && candidate.startedAt !== null) details.push(`<span data-factory-since="${candidate.startedAt}"></span>`);
  else if (candidate.startedAt !== null && candidate.endedAt !== null) details.push(esc(formatElapsed(candidate.endedAt - candidate.startedAt)));
  const meta = details.filter(Boolean);
  return `<li class="factory-agent factory-candidate" data-agent-id="${esc(candidate.id)}" data-state="${esc(candidate.state)}">
    ${factoryAvatarHtml(candidate)}
    <div class="factory-agent-body">
      <div class="factory-agent-head">${name}<span class="factory-state is-${esc(candidate.state)}">${esc(candidate.status.label)}</span></div>
      ${meta.length ? `<div class="factory-agent-meta">${meta.join(' · ')}</div>` : ''}
    </div>
  </li>`;
}

// What the judge's ticket counts: the candidates it judged once its
// report is out, or those it is judging while it writes.
export function factoryJudgedText(crew) {
  if (!crew.main.judge || !crew.candidates.length) return '';
  const evals = crew.evals || {};
  const leftOut = Array.isArray(evals.judgedEarly?.leftOut) ? evals.judgedEarly.leftOut.length : 0;
  const count = Math.max(0, crew.candidates.filter(candidate => candidate.state !== 'failed').length - leftOut);
  if (evals.reportPublishedAt) return `${count} judged`;
  return evals.reportRequestedAt ? `Judging ${count}` : '';
}

// The run's own agent and everyone it started, oldest first: subagents from
// its transcript, Orchestrate tasks from the task store, and worker runs the
// run list nests under it that no task row names.
export function factoryCrew(run, payload, allRuns = [], work = null) {
  const meta = run?.meta || {};
  const data = payload || {};
  const mainHarness = factoryText(data.harness || meta.harness);
  const mainCloud = factoryCloudInfo(data, mainHarness);
  const mainModel = data.model || meta.launchModel || meta.model || '';
  const mainAgent = modelAgent(mainModel, mainHarness);
  const agents = [];
  for (const agent of Array.isArray(data.subagents) ? data.subagents : []) {
    if (!agent || typeof agent.id !== 'string') continue;
    let state = FACTORY_SUBAGENT_STATES[agent.status] || 'unknown';
    if (state === 'running' && meta.sessionAlive === false) state = 'unknown';
    const model = agent.model || '';
    const subHarness = factoryText(agent.harness || agent.agent || mainHarness);
    const subCloud = factoryCloudInfo(agent, subHarness);
    agents.push({
      id: `subagent:${agent.id}`, kind: FACTORY_SUBAGENT_KINDS.has(agent.kind) ? agent.kind : 'subagent',
      name: agent.name || 'Subagent', role: agent.role || '', phase: factoryText(agent.phase),
      agent: modelAgent(model, subHarness || mainAgent), model, effort: agent.effort || '', state,
      harness: subCloud.harness, cloud: subCloud.cloud, cloudLabel: subCloud.cloudLabel,
      startedAt: factoryTime(agent.startedAt), endedAt: factoryTime(agent.endedAt),
      durationMs: Number.isFinite(agent.durationMs) ? agent.durationMs : null,
      brief: factoryText(agent.brief), tokens: factoryCount(agent.tokens), updatedAt: factoryTime(agent.updatedAt),
      cost: factoryCount(agent.cost), ...factoryTraffic(agent),
    });
  }
  const children = new Map(allRuns
    .filter(child => child && child.id !== run?.id && child.meta?.parentRunId === run?.id
      && child.meta.route === 'orchestration-worker')
    .map(child => [child.id, child]));
  for (const task of Array.isArray(data.tasks) ? data.tasks : []) {
    if (!task || typeof task.taskId !== 'string') continue;
    const child = task.childRunId ? children.get(task.childRunId) : null;
    if (child) children.delete(child.id);
    const childMeta = child?.meta || {};
    const finished = FACTORY_TASK_STATES[task.state] || 'unknown';
    const state = finished === 'done' && FACTORY_UNCOLLECTED.has(task.delivery) ? 'ready' : finished;
    const model = task.model || childMeta.launchModel || childMeta.model || '';
    const taskHarness = factoryText(task.harness || task.agent || childMeta.harness || mainHarness);
    const taskCloud = factoryCloudInfo(task, taskHarness);
    agents.push({
      id: `task:${task.taskId}`, kind: 'worker',
      name: childMeta.title || task.title || factoryFirstLine(task.text) || 'Orchestrate worker',
      role: task.role || '', agent: modelAgent(model, taskHarness || mainAgent), model,
      harness: taskCloud.harness, cloud: taskCloud.cloud, cloudLabel: taskCloud.cloudLabel,
      effort: task.effort || childMeta.launchEffort || '', state,
      startedAt: factoryTime(task.createdAt),
      endedAt: ['ready', 'done', 'failed', 'stopped'].includes(state) ? factoryTime(task.updatedAt) : null,
      runId: task.childRunId || null, error: typeof task.error === 'string' ? task.error : '',
      brief: factoryText(task.text), updatedAt: factoryTime(task.updatedAt),
      tokens: factoryCount(task.tokens), cost: factoryCount(task.cost), ...factoryTraffic(task),
    });
  }
  for (const child of children.values()) {
    const model = child.meta.launchModel || child.meta.model || '';
    const childHarness = factoryText(child.meta.harness || mainHarness);
    const childCloud = factoryCloudInfo(child.meta, childHarness);
    const state = FACTORY_RUN_STATES[child.meta.status] || 'running';
    agents.push({
      id: `run:${child.id}`, kind: 'worker', name: child.meta.title || child.id, role: '',
      agent: modelAgent(model, childHarness || mainAgent), model, effort: child.meta.launchEffort || '',
      harness: childCloud.harness, cloud: childCloud.cloud, cloudLabel: childCloud.cloudLabel,
      state, startedAt: factoryTime(runCreated(child) * 1000),
      // A worker run's metadata keeps no finish time; its last write is the nearest to one.
      endedAt: state === 'running' || !Number.isFinite(child.mtime) ? null : child.mtime * 1000, runId: child.id,
    });
  }
  const order = agent => agent.startedAt ?? Number.MAX_SAFE_INTEGER;
  agents.sort((a, b) => order(a) - order(b) || a.id.localeCompare(b.id));
  const judge = meta.route === 'evals';
  const evals = judge ? meta.evals || {} : null;
  const mainState = factoryMainState(meta);
  const mainEffort = data.effort?.level || meta.launchEffort || '';
  let persistent = null;
  if (mainEffort === 'persistent') {
    const limitHours = Number.isFinite(meta.launchTimeLimit?.hours) && meta.launchTimeLimit.hours > 0
      ? meta.launchTimeLimit.hours : null;
    const waiting = limitHours !== null && (meta.startAfter?.waiting === true || meta.launchTimeLimit?.deadline == null);
    const deadlineAt = limitHours !== null && !waiting ? factoryTime(meta.launchTimeLimit?.deadline) : null;
    const limited = limitHours !== null && (waiting || deadlineAt !== null);
    const pausedAt = limited && !waiting ? factoryTime(meta.launchTimeLimit?.pausedAt) : null;
    const created = run ? runCreated(run) : NaN;
    const startedAt = deadlineAt !== null
      ? deadlineAt - limitHours * 3_600_000
      : (waiting ? null : (Number.isFinite(created) ? created * 1000 : null));
    const endedAt = FACTORY_ENDED.has(mainState)
      ? (factoryTime(meta.completedAt) ?? factoryTime(meta.finishedAt)
        ?? (Number.isFinite(run?.mtime) ? run.mtime * 1000 : null))
      : null;
    persistent = {
      limited,
      waiting,
      pausedAt,
      limitHours,
      deadlineAt,
      deadlineText: limited && !waiting && pausedAt === null ? timeLimitDeadline(meta) : '',
      totalMs: limited ? limitHours * 3_600_000 : null,
      startedAt,
      endedAt,
    };
  }
  return {
    main: {
      state: mainState, model: mainModel, effort: mainEffort,
      agent: mainAgent, harness: mainCloud.harness, cloud: mainCloud.cloud, cloudLabel: mainCloud.cloudLabel,
      name: judge ? 'Judge' : 'Main agent', judge, work, persistent,
    },
    agents,
    advisor: factoryAdvisor(data.advisor, meta),
    candidates: factoryCandidates(run, allRuns),
    evals,
  };
}

function factoryElapsed(agent, now) {
  if (agent.state === 'running' && agent.startedAt !== null) return formatElapsed(now - agent.startedAt);
  if (Number.isFinite(agent.durationMs)) return formatElapsed(agent.durationMs);
  if (agent.startedAt !== null && agent.endedAt !== null) return formatElapsed(agent.endedAt - agent.startedAt);
  return '';
}

const factoryRunHref = runId => `#${encodeURIComponent(runId)}/${FACTORY_KEY}`;

export function factoryAvatarHtml(entry = {}) {
  const info = factoryCloudInfo(entry);
  const glyph = modelGlyph(entry.model);
  const agent = modelAgent(entry.model, entry.agent || info.harness);
  const icon = glyph || harnessMark(agent)
    ? modelIconHtml(glyph, agent)
    : `<span class="mark" aria-hidden="true">${info.cloud ? FACTORY_CLOUD_ICON : FACTORY_STATION_ICON}</span>`;
  const primaryUsesHarnessMark = !glyph && Boolean(info.harness && agent === info.harness && harnessMark(agent));
  const badgeSvg = primaryUsesHarnessMark ? FACTORY_CLOUD_ICON : (harnessMark(info.harness)?.[1] || FACTORY_CLOUD_ICON);
  const badge = info.cloud ? `<span class="factory-cloud-badge" aria-hidden="true">${badgeSvg}</span>` : '';
  return `<span class="factory-avatar" aria-hidden="true">${icon}${badge}<span class="factory-presence"></span></span>`;
}

export function factoryAgentHtml(agent, now = Date.now()) {
  const name = `<button type="button" class="factory-agent-name" data-factory-select aria-pressed="false" title="${esc(agent.name)}">${esc(agent.name)}</button>${
    agent.runId ? `<a class="factory-agent-open" href="${factoryRunHref(agent.runId)}" aria-label="${esc(`Open ${agent.name}`)}" title="Open this run">${FACTORY_OPEN_ARROW}</a>` : ''}`;
  const details = [];
  const cloudTag = factoryCloudTagHtml(agent);
  if (cloudTag) details.push(cloudTag);
  details.push(...[agent.role, factoryEngineText(agent)].filter(Boolean).map(esc));
  // A working agent's clock ticks in place (factoryTick), so the roster's
  // markup only changes when an agent does.
  if (agent.state === 'running' && agent.startedAt !== null) details.push(`<span data-factory-since="${agent.startedAt}"></span>`);
  else {
    const time = factoryElapsed(agent, now);
    if (time) details.push(esc(time));
  }
  return `<li class="factory-agent" data-agent-id="${esc(agent.id)}" data-state="${esc(agent.state)}"${factoryCloudAttrs(agent)}>
    ${factoryAvatarHtml(agent)}
    <div class="factory-agent-body">
      <div class="factory-agent-head">${name}<span class="factory-state is-${esc(agent.state)}">${factoryStatusText(agent.state)}</span></div>
      ${details.length ? `<div class="factory-agent-meta">${details.join(' · ')}</div>` : ''}
      ${agent.error ? `<div class="factory-agent-error">${esc(agent.error)}</div>` : ''}
    </div>
  </li>`;
}

function factorySummaryCounts(agents) {
  const count = state => agents.filter(agent => agent.state === state).length;
  return FACTORY_SUMMARY_STATES.map(([state, word]) => [state, count(state), word]).filter(([, n]) => n);
}

export function factorySummary(agents) {
  return factorySummaryCounts(agents).map(([, n, word]) => `${n} ${word}`).join(' · ');
}

function factorySummaryHtml(agents, candidates = []) {
  const candidateCounts = FACTORY_CANDIDATE_SUMMARY.map(([state, word]) => [state, candidates.filter(entry => entry.state === state).length, word])
    .filter(([, n]) => n);
  const items = [...candidateCounts, ...factorySummaryCounts(agents)].map(([state, n, word]) =>
    `<span class="factory-stat" data-state="${state}">${n} ${word}</span>`);
  return items.length ? `<p class="factory-summary">${items.join('<span class="factory-stat-sep"> · </span>')}</p>` : '';
}

// ---------- the run's tally: tokens, agent time and cost ----------

const FACTORY_TALLY_COUNTERS = [['tokens', 'Tokens'], ['time', 'Agent time'], ['cost', 'Cost']];
const FACTORY_TALLY_WORDS = { M: 'million', k: 'thousand', h: 'hour', m: 'minute', s: 'second' };
const factoryTallyWords = text => text.replace(/(\d+(?:\.\d+)?)([Mkhms])\b/g, (_, number, unit) =>
  `${number} ${FACTORY_TALLY_WORDS[unit]}${number === '1' || 'Mk'.includes(unit) ? '' : 's'}`);
const factoryModelList = models => models.map(factoryModelText).join(', ');
// Why a tally's cost is partial (`priced`) or missing: the models it has no price for.
const factoryUnpricedNote = (unpriced, priced) => (!unpriced.length ? ''
  : priced ? `Leaves out ${factoryModelList(unpriced)}, which ${unpriced.length === 1 ? 'has' : 'have'} no price`
    : `No price for ${factoryModelList(unpriced)}`);

// What each counter shows for a run tally (waterfall-model.js runTally), or
// dashes for none: `text` on its plate, `words` for a screen reader, the
// counter's `label`, and a `note` when the cost leaves models out.
export function factoryTallyFigures(tally) {
  const unknown = { text: '—', words: 'Not known' };
  if (!tally) return FACTORY_TALLY_COUNTERS.map(([key, label]) => ({ key, label, ...unknown, note: '' }));
  const tokens = costTokens(tally.tokens);
  const time = formatElapsed(tally.seconds * 1000);
  const unpriced = tally.unpriced || [];
  const priced = tally.cost !== null && tally.cost !== undefined;
  const cost = priced ? costUsd(tally.cost) : '';
  const note = factoryUnpricedNote(unpriced, priced);
  return [
    { key: 'tokens', label: 'Tokens', text: tokens, words: factoryTallyWords(tokens), note: '' },
    { key: 'time', label: 'Agent time', text: time, words: factoryTallyWords(time), note: '' },
    { key: 'cost', label: priced && unpriced.length ? 'Cost, partial' : 'Cost', note,
      ...(priced ? { text: cost, words: note ? `${cost}. ${note}` : cost } : unknown) },
  ];
}

// The counters' frame. Their figures are filled in place (factoryPaintTally),
// so a ticking figure never rebuilds the roster and its digits can roll.
const FACTORY_TALLY_HTML = `<dl class="factory-tally" aria-label="This run so far">${FACTORY_TALLY_COUNTERS.map(([key, label]) =>
  `<div class="factory-counter" data-factory-tally="${key}"><dt>${label}</dt><dd><span class="factory-tally-words"></span><span class="factory-plate" aria-hidden="true"></span></dd></div>`).join('')}</dl>`;

// One plate's figure as cells: a digit in a reel it can roll in, a unit
// letter or currency sign, a point, and a thin gap for a space.
function factoryPlateCellHtml(char) {
  if (/\d/.test(char)) return `<span class="factory-digit"><span class="factory-reel"><span>${char}</span></span></span>`;
  if (char === ' ') return '<s></s>';
  if (/[.,—]/.test(char)) return `<span>${esc(char)}</span>`;
  return `<i>${esc(char)}</i>`;
}

// Whether `from` can roll to `to`: the same cells, only digits differing.
export function factoryTallyRolls(from, to) {
  if (!from || from.length !== to.length || from === to) return false;
  return [...from].every((char, index) => (/\d/.test(char) && /\d/.test(to[index])) || char === to[index]);
}

function factoryRollDigit(cell, digit) {
  const reel = cell.firstElementChild;
  const shown = reel.lastElementChild.textContent;
  cell._roll?.cancel();
  reel.innerHTML = `<span>${shown}</span><span>${digit}</span>`;
  const roll = reel.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-50%)' }],
    { duration: FACTORY_TALLY_ROLL_MS, easing: 'cubic-bezier(.16, 1, .3, 1)' });
  cell._roll = roll;
  roll.finished.then(() => {
    if (cell._roll !== roll) return;
    cell._roll = null;
    reel.innerHTML = `<span>${digit}</span>`;
  }, () => {});
}

function factorySetPlate(plate, text) {
  const from = plate.dataset.text;
  if (from === text) return;
  plate.dataset.text = text;
  if (factoryTallyRolls(from, text) && !reducedMotion()) {
    const cells = plate.children;
    [...text].forEach((char, index) => { if (char !== from[index]) factoryRollDigit(cells[index], char); });
    return;
  }
  plate.innerHTML = [...text].map(factoryPlateCellHtml).join('');
}

function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

// Until the run's first read settles the plates stand empty: "—" says Orc
// cannot work a figure out, which a long transcript still being read is not.
function factoryPaintTally(state) {
  const tally = state.roster.querySelector('.factory-tally');
  if (!tally) return;
  if (!state.tallyRead) {
    for (const plate of tally.querySelectorAll('.factory-plate[data-text]')) {
      plate.replaceChildren();
      delete plate.dataset.text;
    }
    for (const words of tally.querySelectorAll('.factory-tally-words')) setText(words, '');
    return;
  }
  let reshaped = false;
  for (const figure of factoryTallyFigures(state.tally)) {
    const counter = tally.querySelector(`[data-factory-tally="${figure.key}"]`);
    const plate = counter.querySelector('.factory-plate');
    reshaped ||= plate.dataset.text?.length !== figure.text.length;
    setText(counter.querySelector('dt'), figure.label);
    setText(counter.querySelector('.factory-tally-words'), figure.words);
    if (!figure.note) counter.removeAttribute('title');
    else if (counter.title !== figure.note) counter.title = figure.note;
    factorySetPlate(plate, figure.text);
  }
  if (reshaped) factoryFitTally(state);
}

// Long figures step the numerals down a size so they still fit the plates. A
// hidden roster has no width to measure, so it is measured again once shown.
function factoryFitTally(state) {
  const tally = state.roster.querySelector('.factory-tally');
  if (!tally) return;
  state.tallyFitWidth = tally.clientWidth;
  if (!tally.clientWidth) return;
  tally.removeAttribute('data-fit');
  if ([...tally.querySelectorAll('.factory-plate')].some(factoryPlateOverflows)) tally.dataset.fit = 'tight';
}

// A centred figure spills over both edges, which scrollWidth only half counts,
// so the cells' own span is measured against the room inside the padding.
function factoryPlateOverflows(plate) {
  const first = plate.firstElementChild;
  if (!first) return false;
  const style = getComputedStyle(plate);
  const room = plate.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  return plate.lastElementChild.getBoundingClientRect().right - first.getBoundingClientRect().left > room + 0.5;
}

async function factoryLoadTally(state) {
  clearTimeout(state.tallyTimer);
  state.tallyTimer = 0;
  if (factoryState !== state || state.paused || state.tallyLoading) return;
  const { signal } = state.requests;
  const { runId } = state;
  let wait = FACTORY_TALLY_LIVE_MS;
  if (!document.hidden && state.root.getClientRects().length) {
    state.tallyLoading = true;
    try {
      const response = await fetch(`/api/runs/${encodeURIComponent(runId)}/waterfall`, { cache: 'no-store', signal });
      if (!response.ok) throw new Error(String(response.status));
      const data = await response.json();
      if (signal.aborted) return;
      state.tally = runTally(data);
      state.tallyRead ||= Boolean(state.tally) || !data?.more;
      const work = factoryWork(data);
      // A waterfall still being read keeps what the last one said.
      if (work || !data?.more) state.work = work;
      wait = data?.more ? FACTORY_TALLY_MORE_MS
        : data?.live || data?.watching || state.crew?.main.state === 'working' ? FACTORY_TALLY_LIVE_MS : 0;
    } catch (error) {
      if (signal.aborted || error?.name === 'AbortError') return;
      state.tallyRead = true;
      wait = FACTORY_TALLY_RETRY_MS;
    } finally {
      if (!signal.aborted) state.tallyLoading = false;
    }
  }
  // A finished run's figures stand; the roster wakes the tally again if it resumes.
  if (wait && factoryState === state) state.tallyTimer = setTimeout(() => factoryLoadTally(state), wait);
  if (signal.aborted) return;
  // The work under way repaints the hall, its label and the roster.
  if (state.crew && JSON.stringify(state.work) !== JSON.stringify(state.crew.main.work ?? null)) factoryPaint(state);
  else factoryPaintTally(state);
}

// Live status for a Persistent run's time limit (or elapsed wall time when
// unlimited). Turns `warn` at <=15% (or 15m) remaining and past the deadline.
export function factoryPersistentStatus(main, now = Date.now()) {
  const info = main?.persistent;
  if (!info) return null;
  const ended = FACTORY_ENDED.has(main.state);
  if (info.limited && info.waiting) {
    const compact = timeLimitName(info.limitHours, { compact: true });
    return {
      limited: true,
      waiting: true,
      paused: true,
      limitHours: info.limitHours,
      ended,
      overtime: false,
      progress: 0,
      percent: 0,
      tone: ended ? 'done' : 'active',
      badgeText: ended ? 'Persistent' : `${compact} limit`,
      summaryText: ended ? 'Did not start' : `${compact} limit`,
      deadlineNote: ended ? '' : 'starts when run begins',
      ticketRemainingLabel: 'Remaining',
      ticketRemainingText: timeLimitName(info.limitHours),
      elapsedText: '0m',
    };
  }
  const paused = !ended && info.pausedAt !== null && info.pausedAt !== undefined;
  const refNow = ended && info.endedAt !== null ? info.endedAt : (paused ? info.pausedAt : now);
  if (info.limited && info.totalMs > 0 && info.deadlineAt !== null) {
    const elapsedMs = Math.max(0, refNow - info.startedAt);
    const remainingMs = info.deadlineAt - refNow;
    const overtime = remainingMs < 0;
    const progress = Math.max(0, Math.min(1, elapsedMs / info.totalMs));
    const percent = Math.round(progress * 100);
    const warnThreshold = Math.max(info.totalMs * 0.15, 15 * 60_000);
    const tone = ended && !overtime ? 'done' : (overtime || remainingMs <= warnThreshold) ? 'warn' : 'active';
    const overText = overtime ? `Over by ${formatElapsed(-remainingMs)}` : '';
    const leftText = overtime ? overText : `${formatElapsed(remainingMs)} left`;
    const badgeText = ended ? (overtime ? overText : 'Persistent') : leftText;
    const summaryText = ended ? (overtime ? overText : `Finished in ${formatElapsed(elapsedMs)}`) : leftText;
    const deadlineNote = paused ? 'paused' : (info.deadlineText ? (overtime ? `was ${info.deadlineText}` : `until ${info.deadlineText}`) : '');
    return {
      limited: true,
      waiting: false,
      paused,
      limitHours: info.limitHours,
      ended,
      overtime,
      progress,
      percent,
      tone,
      badgeText,
      summaryText,
      deadlineNote,
      ticketRemainingLabel: overtime ? 'Overtime' : 'Remaining',
      ticketRemainingText: formatElapsed(overtime ? -remainingMs : remainingMs),
      elapsedText: formatElapsed(elapsedMs),
    };
  }
  const elapsedMs = info.startedAt !== null ? Math.max(0, refNow - info.startedAt) : null;
  const elapsedText = elapsedMs !== null ? formatElapsed(elapsedMs) : '';
  return {
    limited: false,
    limitHours: null,
    ended,
    overtime: false,
    progress: null,
    percent: null,
    tone: ended ? 'done' : 'active',
    badgeText: 'Persistent',
    summaryText: elapsedText ? `${ended ? 'Ran' : 'Running'} ${elapsedText}` : 'No time limit',
    deadlineNote: '',
    ticketRemainingLabel: '',
    ticketRemainingText: '',
    elapsedText,
  };
}

function factoryPersistentTagHtml(status) {
  return `<span class="factory-persistent-tag" data-tone="${esc(status.tone)}">${FACTORY_PERSISTENT_ICON}<span>Persistent</span></span>`;
}

export function factoryPersistentLimitHtml(main, now = Date.now()) {
  const status = factoryPersistentStatus(main, now);
  if (!status) return '';
  if (status.limited) {
    return `<div class="factory-limit" data-factory-limit data-tone="${esc(status.tone)}">
        <div class="factory-limit-head">
          <span class="factory-limit-label">Time limit</span>
          <span class="factory-limit-value"><span data-factory-limit-text>${esc(status.summaryText)}</span>${
            status.deadlineNote ? `<span class="factory-limit-until"> · ${esc(status.deadlineNote)}</span>` : ''}</span>
        </div>
        <div class="factory-limit-track" role="progressbar" aria-label="Time limit elapsed" aria-valuenow="${status.percent}" aria-valuemin="0" aria-valuemax="100">
          <div class="factory-limit-fill" style="width: ${status.percent}%"></div>
        </div>
      </div>`;
  }
  return `<div class="factory-limit" data-factory-limit data-tone="${esc(status.tone)}">
      <div class="factory-limit-head">
        <span class="factory-limit-label">No time limit</span>
        ${status.elapsedText ? `<span class="factory-limit-value">${status.ended ? 'Ran' : 'Running'} <span data-factory-limit-text>${esc(status.elapsedText)}</span></span>` : ''}
      </div>
    </div>`;
}

// Static output joins the parts. The live view keeps them keyed so only
// changed rows need parsing and an updated count leaves its list attached.
function factoryJoinParts(parts) {
  return parts.map(part => part.html).join('');
}

export function factoryRosterHtml(crew, {
  parent = null, now = Date.now(), error = '', groups = null,
} = {}) {
  const render = (key, parts) => {
    if (!groups) return factoryJoinParts(parts);
    groups.set(key, parts);
    return '';
  };
  const orchestrator = crew.agents.filter(agent => agent.kind === 'orchestrator');
  const workers = crew.agents.filter(agent => agent.kind === 'worker');
  const swarm = crew.agents.filter(agent => agent.kind === 'swarm');
  const workflows = crew.agents.filter(agent => agent.kind === 'workflow');
  const helpers = crew.agents.filter(agent => !['worker', 'orchestrator', 'swarm', 'workflow'].includes(agent.kind));
  const group = (id, title, list, row = factoryAgentHtml) => {
    if (!list.length) return null;
    const rows = list.map(agent => ({ key: agent.id, html: row(agent, now) }));
    const items = render(id, rows);
    return { key: id, html: `<section class="factory-group" aria-labelledby="${id}">
      <h3 id="${id}">${title} <span class="factory-count">${groups ? '' : rows.length}</span></h3>
      <ul class="factory-agents">${items}</ul>
    </section>` };
  };
  const candidates = crew.candidates || [];
  const persistentStatus = factoryPersistentStatus(crew.main, now);
  const engine = persistentStatus ? factoryModelText(crew.main.model) : factoryEngineText(crew.main);
  const mainDetails = [
    factoryCloudTagHtml(crew.main),
    persistentStatus ? factoryPersistentTagHtml(persistentStatus) : '',
    engine ? esc(engine) : '',
  ].filter(Boolean);
  const header = render('head', [
    { key: 'parent', html: parent ? `<a class="factory-parent" href="${factoryRunHref(parent.id)}">${esc(factoryParentText(parent))}</a>` : '' },
    { key: 'main', html: `<div class="factory-main" data-agent-id="main" data-state="${esc(crew.main.state)}"${factoryCloudAttrs(crew.main)}>
        ${factoryAvatarHtml(crew.main)}
        <div class="factory-agent-body">
          <div class="factory-agent-head"><button type="button" class="factory-agent-name" data-factory-select aria-pressed="false">${esc(factoryMainName(crew.main))}</button>
            <span class="factory-state is-${esc(crew.main.state)}">${factoryStatusText(crew.main.state, true)}</span></div>
          ${mainDetails.length ? `<div class="factory-agent-meta">${mainDetails.join(' · ')}</div>` : ''}
        </div>
      </div>` },
    { key: 'tally', html: FACTORY_TALLY_HTML },
    { key: 'limit', html: factoryPersistentLimitHtml(crew.main, now) },
    { key: 'advisor', html: crew.advisor ? factoryAdvisorRowHtml(crew.advisor) : '' },
    { key: 'summary', html: factorySummaryHtml(crew.agents, candidates) },
  ].filter(part => part.html));
  return render('roster', [
    { key: 'head', html: `<div class="factory-head">${header}</div>` },
    { key: 'work', html: factoryWorkHtml(crew.main) },
    group('factory-candidates-h', 'Candidates', factoryCandidateRoster(candidates), factoryCandidateHtml),
    group('factory-orchestrator-h', 'CLI orchestrator', orchestrator),
    group('factory-workers-h', 'Orchestrate workers', workers),
    group('factory-swarm-h', 'Swarm', swarm),
    group('factory-workflows-h', 'Workflows', workflows),
    group('factory-helpers-h', 'Subagents', helpers),
    { key: 'empty', html: crew.agents.length || candidates.length ? '' : `<p class="factory-empty">${FACTORY_ENDED.has(crew.main.state)
      ? 'No subagents or Orchestrate workers in this run.'
      : 'No subagents or Orchestrate workers yet.'}</p>` },
    { key: 'error', html: error ? `<p class="factory-error" role="status">${esc(error)}</p>` : '' },
  ].filter(part => part?.html));
}

// "Main agent's work": what it is doing now and for how long, and what the
// whole run has done, counts of none left out. Nothing until the waterfall
// has something to say.
export function factoryWorkHtml(main) {
  const work = main?.work;
  if (!work) return '';
  const doing = main.state === 'working' && work.now ? RUN_WORK_LABELS[work.now] : '';
  const rows = FACTORY_WORK_COUNTS.filter(([key]) => work.counts[key] > 0).map(([key, label]) => {
    const failed = key === 'command' && work.failed ? `<em>${work.failed} failed</em>` : '';
    return `<dt>${label}</dt><dd>${failed}${work.counts[key]}</dd>`;
  });
  if (work.compactions > 0) rows.push(`<dt>Context compactions</dt><dd>${work.compactions}</dd>`);
  if (!doing && !rows.length) return '';
  const since = doing && work.since !== null ? `<time data-factory-since="${work.since}"></time>` : '';
  return `<section class="factory-group factory-work" aria-labelledby="factory-work-h">
      <h3 id="factory-work-h">${esc(factoryMainName(main))}'s work <span class="factory-count">this run</span></h3>
      ${doing ? `<p class="factory-work-now"><span class="factory-work-dot" aria-hidden="true"></span><strong>${doing}</strong>${since}</p>` : ''}
      ${rows.length ? `<dl class="factory-work-counts">${rows.join('')}</dl>` : ''}
    </section>`;
}

const factoryAskCount = count => (count === 1 ? 'asked once' : `asked ${count} times`);
const factoryAdvisorAvatarHtml = advisor => (advisor.model ? factoryAvatarHtml(advisor)
  : `<span class="factory-avatar" aria-hidden="true"><span class="mark">${FACTORY_ADVISOR_ICON}</span><span class="factory-presence"></span></span>`);

export function factoryAdvisorRowHtml(advisor) {
  const details = [factoryModelText(advisor.model), factoryAskCount(advisor.total)].filter(Boolean).map(esc);
  return `<div class="factory-main factory-advisor" data-agent-id="advisor" data-state="${esc(advisor.state)}">
        ${factoryAdvisorAvatarHtml(advisor)}
        <div class="factory-agent-body">
          <div class="factory-agent-head"><button type="button" class="factory-agent-name" data-factory-select aria-pressed="false">Advisor</button>
            <span class="factory-state is-${esc(advisor.state)}">${FACTORY_ADVISOR_LABELS[advisor.state]}</span></div>
          <div class="factory-agent-meta">${details.join(' · ')}</div>
        </div>
      </div>`;
}

// "184.2k", "3.3M": a capital M, so a million never reads as minutes.
const factoryTokensText = count => new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(count).replace('K', 'k');
const factoryQuote = text => `“${esc(text)}”`;

// Mounted tickets tick in place. A poll must not replace the focused control
// or repeat an announcement just because another second has elapsed.
function factorySinceHtml(at, now) {
  return `<span data-factory-since="${at}">${now === null ? '' : esc(formatElapsed(now - at))}</span>`;
}

// One finished ask, as the advisor's ticket lists it: when, what came of it,
// and what the agent said next.
function factoryAskHtml(ask, now) {
  const when = ask.startedAt !== null ? `${factorySinceHtml(ask.startedAt, now)} ago` : 'Earlier';
  const read = [ask.readTokens ? `read ${factoryTokensText(ask.readTokens)}` : '', ask.wroteTokens ? `wrote ${factoryTokensText(ask.wroteTokens)}` : '']
    .filter(Boolean).join(', ');
  const outcome = ask.status === 'answered'
    ? [`Advised${ask.durationMs !== null ? ` in ${formatElapsed(ask.durationMs)}` : ''}`, read].filter(Boolean).join(' · ')
    : ['No answer', ask.errorText].filter(Boolean).join(' · ');
  const then = ask.status === 'answered' && ask.after ? `<span class="factory-ask-then">Then: ${factoryQuote(ask.after)}</span>` : '';
  return `<div class="factory-ask" data-status="${esc(ask.status)}"><dt>${when}</dt><dd>${esc(outcome)}${then}</dd></div>`;
}

// The advisor's ticket: what the agent said as it asked, how long the
// advisor has been reading, and its earlier asks, newest first.
export function factoryAdvisorTicketHtml(crew, { now = Date.now() } = {}) {
  const advisor = crew.advisor;
  if (!advisor) return '';
  const { current } = advisor;
  const asked = current || advisor.asks.at(-1);
  const facts = [];
  const fact = (term, html) => { if (html) facts.push(`<div><dt>${term}</dt><dd>${html}</dd></div>`); };
  if (current && current.startedAt !== null) {
    fact('Reading for', factorySinceHtml(current.startedAt, now));
  }
  fact('Asked by', esc([factoryMainName(crew.main), factoryModelText(crew.main.model)].filter(Boolean).join(' · ')));
  if (!current) fact('Asks', esc(String(advisor.total)));
  const earlier = advisor.asks.filter(ask => ask !== current).reverse().slice(0, FACTORY_ADVISOR_ASKS_SHOWN);
  const name = factoryModelText(advisor.model) || 'Advisor';
  return `${factoryTicketHeadHtml({ avatar: factoryAdvisorAvatarHtml(advisor), name, kind: 'Advisor',
    state: advisor.state, stateText: FACTORY_ADVISOR_LABELS[advisor.state] })}
    ${asked?.before ? `<p class="factory-ticket-brief">Asked after: ${factoryQuote(asked.before)}</p>` : ''}
    <dl class="factory-ticket-facts">${facts.join('')}${earlier.map(ask => factoryAskHtml(ask, now)).join('')}</dl>`;
}

const factoryPhaseText = phase => (typeof phase === 'string' && phase ? phase.charAt(0).toUpperCase() + phase.slice(1) : '');

// A ticket's head: the avatar, the name with the kind of agent tagged under
// it (and its agent type beside the tag), its state and the close button.
function factoryTicketHeadHtml({ avatar, name, kind, type = '', cloud = '', state, stateText }) {
  return `<header class="factory-ticket-head">
      ${avatar}
      <strong class="factory-ticket-name">${esc(name)}</strong>
      <span class="factory-state is-${esc(state)}">${stateText}</span>
      <button type="button" class="factory-ticket-close" data-factory-close aria-label="Close details" title="Close (Esc)">${FACTORY_CLOSE_ICON}</button>
      <span class="factory-ticket-type"><span class="factory-kind-tag">${esc(kind)}</span>${cloud}${type ? `<span class="factory-ticket-role">${esc(type)}</span>` : ''}</span>
    </header>`;
}

// The job ticket for one pick: the hall's (`main`) or a station's. `run` is
// the run that agent works in, when the run list has it: this run for the
// hall, a worker's own run for its station. Null when the agent is gone.
// A station's ticket keeps to one row of facts: the model at its effort, the
// time, the tokens and the estimated cost, plus anything that needs you and,
// for a worker, where its own run has got to.
export function factoryTicketHtml(crew, id, { run = null, now = Date.now() } = {}) {
  if (id === 'advisor') return factoryAdvisorTicketHtml(crew, { now });
  const isMain = id === 'main';
  const agent = isMain ? crew.main : crew.agents.find(entry => entry.id === id);
  if (!agent) return '';
  const meta = run?.meta || {};
  const cloud = factoryCloudInfo(agent, meta.harness);
  const facts = [];
  const fact = (term, html) => { if (html) facts.push(`<div><dt>${term}</dt><dd>${html}</dd></div>`); };
  const since = at => factorySinceHtml(at, now);
  fact('Model', esc([factoryModelText(agent.model), effortLabel(agent.effort)].filter(Boolean).join(' · ')));
  if (isMain) {
    if (cloud.cloud) fact('Cloud', esc(cloud.cloudLabel));
    const persistentStatus = factoryPersistentStatus(agent, now);
    if (persistentStatus) {
      fact('Time limit', esc(persistentStatus.limited
        ? [timeLimitName(persistentStatus.limitHours), persistentStatus.deadlineNote ? `(${persistentStatus.deadlineNote})` : ''].filter(Boolean).join(' ')
        : 'No limit'));
      if (persistentStatus.limited && !persistentStatus.ended) {
        fact(persistentStatus.ticketRemainingLabel, `<span data-factory-ticket-limit>${esc(persistentStatus.ticketRemainingText)}</span>`);
      }
    }
    if (agent.work?.compactions > 0) fact('Context compactions', esc(String(agent.work.compactions)));
    fact('Crew', esc(factorySummary(crew.agents)));
    const delivered = crew.agents.filter(entry => entry.state === 'done').length;
    if (delivered) fact('Results received', esc(factoryDeliveredText(delivered)));
    if (crew.main.judge) fact('Candidates', esc(factoryJudgedText(crew)));
  } else {
    const ticking = agent.state === 'running' || agent.state === 'queued' ? agent.startedAt : null;
    fact(FACTORY_TIME_LABELS[agent.state] || FACTORY_TIME_LABELS.unknown,
      ticking !== null ? since(ticking) : esc(factoryElapsed(agent, now)));
    if (agent.tokens !== null && agent.tokens !== undefined) fact('Tokens', esc(factoryTokensText(agent.tokens)));
    if (agent.cost !== null && agent.cost !== undefined) fact('Cost', esc(costUsd(agent.cost)));
    // A task row's time is its last change of state, not the worker's last word.
    if (agent.kind !== 'worker' && agent.state === 'running' && agent.updatedAt !== null && agent.updatedAt !== undefined) {
      fact('Last heard from', `${since(agent.updatedAt)} ago`);
    }
    // A worker's own run says more than its task row: whether it has stopped to ask.
    if (run && factoryMainState(meta) === 'waiting') fact('Its run', 'Waiting on you');
    // The tag row names an agent's role, or its phase when it has no role.
    if (agent.phase && agent.role && agent.role !== agent.phase) fact('Phase', esc(agent.phase));
  }
  // Where the hall's run, or a worker's own run, has got to.
  if (isMain || !agent.phase) fact('Phase', esc(factoryPhaseText(meta.phase)));
  fact('Branch', meta.branch ? `<code>${esc(meta.branch)}</code>` : '');
  const brief = !isMain && agent.brief && agent.brief !== agent.name ? agent.brief : '';
  const threadLink = meta.threadLink?.url ? meta.threadLink : null;
  const threadBrand = threadLink ? (harnessMark(threadLink.agent || cloud.harness)?.[0] || cloud.cloudLabel || 'Cloud') : '';
  const links = [
    !isMain && agent.runId ? `<a class="factory-ticket-open" href="${factoryRunHref(agent.runId)}">Open this run${FACTORY_OPEN_ARROW}</a>` : '',
    threadLink ? `<a class="factory-ticket-open" href="${esc(threadLink.url)}" target="_blank" rel="noopener">Open ${esc(threadBrand)} thread${FACTORY_OPEN_ARROW}</a>` : '',
  ].filter(Boolean);
  const actionsHtml = links.length > 1 ? `<div class="factory-ticket-links">${links.join('')}</div>` : (links[0] || '');
  const head = factoryTicketHeadHtml({
    avatar: factoryAvatarHtml(agent), name: isMain ? factoryMainName(agent) : agent.name,
    kind: isMain ? 'This run' : FACTORY_KIND_LABELS[agent.kind] || 'Agent',
    type: isMain ? '' : agent.role || factoryPhaseText(agent.phase), cloud: factoryCloudTagHtml(cloud),
    state: agent.state, stateText: isMain ? factoryMainStatusText(agent) : factoryStatusText(agent.state),
  });
  return `${head}
    ${brief ? `<p class="factory-ticket-brief">${esc(brief)}</p>` : ''}
    ${agent.error ? `<p class="factory-ticket-error">${esc(agent.error)}</p>` : ''}
    ${facts.length ? `<dl class="factory-ticket-facts">${facts.join('')}</dl>` : ''}
    ${actionsHtml}`;
}

export const factoryDeliveredText = count => (count === 1 ? '1 delivery' : `${count} deliveries`);

export function factoryAnnouncements(before, after) {
  if (!before) return [];
  const previous = new Map(before.agents.map(agent => [agent.id, agent.state]));
  const main = after.main?.judge ? 'judge' : 'main agent';
  const lines = [];
  for (const agent of after.agents) {
    const was = previous.get(agent.id);
    if (agent.state === was) continue;
    if (agent.state === 'done' && was !== 'failed' && was !== 'stopped') lines.push(`${agent.name} finished and its work is back with the ${main}.`);
    else if (agent.state === 'ready') lines.push(`${agent.name} finished. Its result is waiting for the ${main}.`);
    else if (agent.state === 'failed') lines.push(`${agent.name} failed.`);
  }
  const candidatesWere = new Map((before.candidates || []).map(candidate => [candidate.id, candidate.state]));
  for (const candidate of after.candidates || []) {
    if (!candidatesWere.has(candidate.id) || candidatesWere.get(candidate.id) === candidate.state) continue;
    if (candidate.state === 'waiting') lines.push(`${candidate.name} needs you.`);
    else if (candidate.state === 'ready') lines.push(`${candidate.name} is ready.`);
  }
  return lines;
}

// ---------- the mounted tab ----------

let factoryState = null;

export const factoryMounted = id => !!factoryState && factoryState.runId === id && factoryState.root.isConnected;
// The run whose Factory is on screen, or null.
export const factoryShowing = () => (factoryState?.root.getClientRects().length ? factoryState.runId : null);

function factoryMode() {
  const chosen = document.documentElement.dataset.theme;
  return chosen === 'light' || chosen === 'dark' ? chosen
    : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

// The run this one works for: a worker's parent, or a candidate's judge.
function factoryParent(run) {
  const parentId = run.meta?.route === 'orchestration-worker' ? run.meta.parentRunId : null;
  if (parentId) return runs.find(other => other.id === parentId) || null;
  return evalsParentOf(run.id, runs);
}

// A candidate's plot or roster row opens its own Agents tab.
function factoryVisitCandidate(state, id) {
  const candidate = state.crew?.candidates.find(entry => entry.id === id);
  if (!candidate?.runId) return false;
  location.hash = factoryRunHref(candidate.runId);
  return true;
}

export function mountFactory(run, container) {
  if (factoryMounted(run.id) && factoryState.root.parentElement === container) {
    updateFactoryRun(run);
    return;
  }
  if (factoryState?.root.parentElement === container) {
    factoryTravel(factoryState, run);
    return;
  }
  unmountFactory();
  container.innerHTML = `<section class="factory" data-run-id="${esc(run.id)}" aria-label="Agents">
    <div class="factory-stage" data-part="factory-stage" data-state="loading">
      <section class="factory-ticket" aria-live="polite" hidden></section>
      <div class="factory-view-controls">
        <button type="button" class="factory-roster-toggle" aria-controls="factory-roster"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/></svg></button>
      </div>
      <div class="factory-fallback" hidden>
        <p role="status">The 3D map couldn’t open. <button type="button" data-factory-retry>Retry map</button></p>
        <div class="factory-list" role="group" aria-label="Agent list"></div>
      </div>
      <p class="factory-stage-note late-wait" aria-hidden="true"><span class="status-spinner"></span>Opening the agents map…</p>
    </div>
    <div class="factory-roster" id="factory-roster" data-part="factory-roster" role="complementary" aria-label="Agents in this run"></div>
    <div class="swarm-side-host" id="swarm-side-host" data-swarm-side-host hidden></div>
  </section>`;
  const root = container.querySelector('.factory');
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const state = {
    runId: run.id, run, root,
    stage: root.querySelector('.factory-stage'),
    ticket: root.querySelector('.factory-ticket'),
    fallback: root.querySelector('.factory-fallback'),
    town: null, sceneToken: 0,
    rosterToggle: root.querySelector('.factory-roster-toggle'),
    roster: root.querySelector('.factory-roster'),
    payload: null, crew: null, hot: null, selected: null,
    requests: new AbortController(),
    pollTimer: 0, clockTimer: 0, dark, tally: null, work: null, tallyTimer: 0, tallyLoading: false, tallyRead: false, tallyFitWidth: 0,
    controller: new AbortController(),
  };
  factoryState = state;
  const { signal } = state.controller;
  const restyle = () => {
    clearTimeout(state.restyleTimer);
    state.restyleTimer = setTimeout(() => factoryStartScene(state), 50);
  };
  window.addEventListener('orc-theme-painted', restyle, { signal });
  onReducedMotionChange(restyle, { signal });
  dark.addEventListener('change', restyle, { signal });
  state.themeObserver = new MutationObserver(restyle);
  state.themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-basics-accent'] });
  state.resizeObserver = new ResizeObserver(() => factoryVisibility(state));
  state.resizeObserver.observe(state.stage);
  state.rosterObserver = new ResizeObserver(() => {
    if (state.roster.querySelector('.factory-tally')?.clientWidth !== state.tallyFitWidth) factoryFitTally(state);
  });
  state.rosterObserver.observe(state.roster);
  document.addEventListener('visibilitychange', () => factoryVisibility(state), { signal });
  state.syncIcons = bindModelIcons(state.roster, { signal });
  state.syncTicketIcons = bindModelIcons(state.ticket, { signal });
  factoryBindPointer(state);
  factoryShowRoster(state, !factoryPreference(FACTORY_ROSTER_HIDDEN_KEY));
  factoryStartScene(state);
  factoryPoll(state);
  factoryLoadTally(state);
  factoryPaint(state);
}

// The Swarm panel takes the roster's place once the run's coordinator has
// started a worker, and hands it back when the map travels to a run that
// has none.
function mountSwarmSideResizer(state, host, signal) {
  const handle = document.createElement('div');
  handle.className = 'swarm-side-resize';
  handle.setAttribute('role', 'separator');
  handle.tabIndex = 0;
  handle.setAttribute('aria-orientation', 'vertical');
  handle.setAttribute('aria-controls', host.id || 'swarm-side-host');
  handle.setAttribute('aria-label', 'Resize Swarm panel');
  host.prepend(handle);

  const stackedQuery = matchMedia(SWARM_PANEL_STACKED_MEDIA);
  let preferred = readSwarmPanelWidth();
  let drag = null;

  const isResizable = () => !host.hidden && !stackedQuery.matches && !state.root.hasAttribute('data-swarm-expanded');
  const containerWidth = () => state.root.getBoundingClientRect().width;

  const applyBounds = widthNow => {
    const room = containerWidth();
    if (!room) return null;
    const bounds = swarmPanelWidthBounds(room);
    handle.setAttribute('aria-valuemin', String(bounds.min));
    handle.setAttribute('aria-valuemax', String(bounds.max));
    if (widthNow !== null && widthNow !== undefined) {
      handle.setAttribute('aria-valuenow', String(Math.round(widthNow)));
    }
    return bounds;
  };

  const syncWidth = () => {
    if (!isResizable()) return;
    const room = containerWidth();
    if (!room) return;
    const bounds = swarmPanelWidthBounds(room);
    let shown;
    if (preferred === null) {
      state.root.style.removeProperty('--swarm-side-width');
      shown = Math.round(host.getBoundingClientRect().width);
    } else {
      shown = swarmPanelClampWidth(preferred, room);
      state.root.style.setProperty('--swarm-side-width', `${shown}px`);
    }
    handle.setAttribute('aria-valuemin', String(bounds.min));
    handle.setAttribute('aria-valuemax', String(bounds.max));
    handle.setAttribute('aria-valuenow', String(shown));
  };

  const commitWidth = width => {
    const room = containerWidth();
    if (!room) return;
    const clamped = swarmPanelClampWidth(width, room);
    preferred = clamped;
    state.root.style.setProperty('--swarm-side-width', `${clamped}px`);
    applyBounds(clamped);
    writeSwarmPanelWidth(clamped);
  };

  const resetWidth = () => {
    preferred = null;
    clearSwarmPanelWidth();
    state.root.style.removeProperty('--swarm-side-width');
    syncWidth();
  };

  const endDrag = () => {
    if (!drag) return;
    const active = drag;
    drag = null;
    state.root.classList.remove('is-swarm-resizing');
    try {
      if (handle.hasPointerCapture?.(active.pointerId)) {
        handle.releasePointerCapture(active.pointerId);
      }
    } catch {}
  };

  handle.addEventListener('pointerdown', event => {
    if (event.button !== 0 || event.isPrimary === false || !isResizable()) return;
    event.preventDefault();
    endDrag();
    drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startWidth: host.getBoundingClientRect().width,
      moved: false,
      lastSaved: null,
    };
    state.root.classList.add('is-swarm-resizing');
    try { handle.setPointerCapture(event.pointerId); } catch {}
  }, { signal });

  handle.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (!drag.moved && event.clientX === drag.startX) return;
    drag.moved = true;
    const room = containerWidth();
    if (!room) return;
    const clamped = swarmPanelClampWidth(drag.startWidth + (drag.startX - event.clientX), room);
    preferred = clamped;
    state.root.style.setProperty('--swarm-side-width', `${clamped}px`);
    applyBounds(clamped);
    if (clamped !== drag.lastSaved) {
      drag.lastSaved = clamped;
      writeSwarmPanelWidth(clamped);
    }
  }, { signal });

  const finishPointer = event => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    endDrag();
  };
  handle.addEventListener('pointerup', finishPointer, { signal });
  handle.addEventListener('pointercancel', finishPointer, { signal });
  handle.addEventListener('lostpointercapture', finishPointer, { signal });

  handle.addEventListener('dblclick', () => {
    if (!isResizable()) return;
    resetWidth();
  }, { signal });

  handle.addEventListener('keydown', event => {
    if (!isResizable() || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      resetWidth();
      return;
    }
    const room = containerWidth();
    if (!room) return;
    const bounds = swarmPanelWidthBounds(room);
    const step = event.shiftKey ? SWARM_PANEL_RESIZE_BIG_STEP : SWARM_PANEL_RESIZE_STEP;
    const current = host.getBoundingClientRect().width;
    let next = null;
    if (event.key === 'ArrowLeft') next = current + step;
    else if (event.key === 'ArrowRight') next = current - step;
    else if (event.key === 'Home') next = bounds.min;
    else if (event.key === 'End') next = bounds.max;
    else return;
    event.preventDefault();
    commitWidth(next);
  }, { signal });

  const observer = new ResizeObserver(() => syncWidth());
  observer.observe(state.root);
  observer.observe(host);
  stackedQuery.addEventListener('change', () => {
    endDrag();
    syncWidth();
  }, { signal });
  signal.addEventListener('abort', () => {
    endDrag();
    observer.disconnect();
    handle.remove();
  }, { once: true });

  syncWidth();
  return { syncWidth, endDrag };
}

function factorySyncSwarm(state, crew) {
  const host = state.root.querySelector('[data-swarm-side-host]');
  if (!host) return;
  const show = isSwarmRun({ meta: state.run?.meta, tasks: state.payload?.tasks });
  // A worker already in the run list lets the map start at its final size.
  // Keep the roster and its retry message until the feed confirms the Board.
  const reserve = !state.payload && state.run.meta?.outcome !== 'question'
    && crew.agents.some(agent => agent.kind === 'worker');
  if (state.swarmPanel && (!show || state.swarmPanel.runId !== state.runId)) {
    state.swarmPanel.controller.abort();
    state.swarmPanel = null;
    state.root.removeAttribute('data-swarm-expanded');
    state.root.style.removeProperty('--swarm-side-width');
    state.root.classList.remove('is-swarm-resizing');
    host.replaceChildren();
  }
  // Keep the board mounted while collapsed so its tab and draft survive.
  const collapsed = state.root.hasAttribute('data-roster-hidden');
  host.hidden = !show || collapsed;
  state.roster.hidden = show;
  state.rosterToggle.setAttribute('aria-controls', show ? host.id : state.roster.id);
  if (!collapsed && (show || reserve)) state.root.dataset.swarmLayout = 'true';
  else delete state.root.dataset.swarmLayout;
  if (!show || state.swarmPanel) return;
  const controller = new AbortController();
  state.controller.signal.addEventListener('abort', () => controller.abort(), { once: true, signal: controller.signal });
  let resizer = null;
  const panel = mountSwarmPanel(host, {
    runId: state.runId,
    title: state.run?.meta?.title || state.run?.title,
    signal: controller.signal,
    onSelectMember: (handle, member) => {
      if (!state.crew) return;
      if (handle === 'coordinator') {
        factorySelect(state, 'main');
        return;
      }
      const agents = state.crew.agents || [];
      const match = agents.find(agent => agent.id === member?.id
        || (member?.taskId && agent.id === `task:${member.taskId}`)
        || (member?.runId && agent.runId === member.runId)) || agents.find(agent => {
        const id = String(agent.id || '').toLowerCase();
        const name = String(agent.name || agent.title || '').toLowerCase();
        return id === handle || name.startsWith(handle);
      });
      if (match) factorySelect(state, match.id);
    },
    onToggleExpand: expanded => {
      state.root.toggleAttribute('data-swarm-expanded', expanded);
      if (expanded) {
        resizer?.endDrag();
        return;
      }
      resizer?.syncWidth();
      factoryVisibility(state);
    },
  });
  resizer = mountSwarmSideResizer(state, host, controller.signal);
  state.swarmPanel = { ...panel, runId: state.runId, controller };
}

function factoryPreference(key) {
  try { return localStorage.getItem(key) === '1'; } catch { return false; }
}

function factoryRemember(key, enabled) {
  try {
    if (enabled) localStorage.setItem(key, '1');
    else localStorage.removeItem(key);
  } catch {}
}

function factoryShowRoster(state, shown, { persist = false } = {}) {
  const label = shown ? 'Hide agents' : 'Show agents';
  state.root.toggleAttribute('data-roster-hidden', !shown);
  state.rosterToggle.setAttribute('aria-expanded', String(shown));
  state.rosterToggle.setAttribute('aria-label', label);
  state.rosterToggle.title = label;
  if (persist) factoryRemember(FACTORY_ROSTER_HIDDEN_KEY, !shown);
}

// Keep input listeners for the lifetime of the tab. Network reads and timers
// only belong to one visit, even if we switch from A to B and back to A.
function factoryStopReads(state) {
  state.requests.abort();
  clearTimeout(state.pollTimer);
  clearTimeout(state.tallyTimer);
  clearTimeout(state.clockTimer);
  state.tallyTimer = 0;
  state.tallyLoading = false;
}

function factoryVisibility(state) {
  if (factoryState !== state) return;
  const hidden = document.hidden || !state.root.getClientRects().length;
  if (hidden === !!state.paused) return;
  state.paused = hidden;
  if (hidden) {
    factoryStopReads(state);
    return;
  }
  state.requests = new AbortController();
  factoryPoll(state);
  factoryLoadTally(state);
  factoryPaint(state, true);
  factoryTick(state);
}

export function unmountFactory() {
  const state = factoryState;
  if (!state) return;
  factoryState = null;
  state.sceneToken += 1;
  state.swarmController?.abort();
  state.swarmPanel?.destroy?.();
  state.controller.abort();
  factoryStopReads(state);
  clearTimeout(state.restyleTimer);
  state.themeObserver.disconnect();
  state.resizeObserver.disconnect();
  state.rosterObserver.disconnect();
  state.town?.dispose();
}

// Discard the previous run's plots and any pending feed before opening the next run.
function factoryTravel(state, run) {
  factoryStopReads(state);
  state.requests = new AbortController();
  state.runId = run.id;
  state.run = run;
  state.root.dataset.runId = run.id;
  state.payloadText = null;
  state.pickedFrom = null;
  state.payload = state.crew = state.selected = state.tally = state.work = null;
  state.tallyRead = false;
  state.announced = false;
  state.error = '';
  factoryMarkHot(state, null);
  state.town?.dispose();
  state.town = null;
  factoryStartScene(state);
  factoryPoll(state);
  factoryLoadTally(state);
  factoryPaint(state);
}

// A runs-list poll: the main agent's state and the worker runs come from it.
export function updateFactoryRun(run) {
  if (!factoryMounted(run.id)) return;
  const state = factoryState;
  state.run = run;
  if (state.paused || document.hidden) return;
  factoryPaint(state, true);
}

// A slow world import must never replace a newer theme or attach a canvas
// after the user has switched runs or left Agents.
async function factoryStartScene(state) {
  const token = ++state.sceneToken;
  const theme = paintedFunMode();
  const mode = factoryMode() === 'dark' ? 'night' : 'day';
  const still = reducedMotion();
  const source = availableThemes().find(item => item.id === theme);
  const look = JSON.stringify([theme, source?.base, mode, document.documentElement.dataset.basicsAccent]);
  if (state.town && state.look === look) {
    state.town.motion(still);
    return;
  }
  if (!state.town) {
    state.stage.dataset.state = 'loading';
    state.fallback.hidden = true;
  }
  const current = () => factoryState === state && token === state.sceneToken;
  const unavailable = () => {
    if (factoryState !== state) return;
    state.sceneToken++;
    state.town?.dispose();
    state.town = null;
    state.stage.dataset.state = 'unavailable';
    state.fallback.hidden = false;
    factoryPaintMap(state);
    factoryPaintTicket(state);
  };
  try {
    const { createFactoryTown, agentWorld, themeColor } = await import('./factory-town.js');
    if (!current()) return;
    const draw = await agentWorld(theme);
    if (!current()) return;
    const world = draw(themeColor);
    if (state.town) state.town.restyle(world, mode, still);
    else {
      state.town = createFactoryTown(state.stage, {
        world, mode, still, labels: MAP_LABELS, pick: id => factoryPick(state, id), unavailable,
      });
      factoryPaintMap(state);
      if (state.selected) state.town.focus(state.selected);
    }
    state.look = look;
    state.stage.dataset.world = theme;
    state.stage.dataset.state = 'ready';
  } catch (error) {
    if (!current()) return;
    console.warn('The agents map could not start.', error);
    unavailable();
  }
}

const MAP_LABELS = {
  ...FACTORY_MAIN_LABELS, ...FACTORY_STATE_LABELS, ...FACTORY_ADVISOR_LABELS, finished: FACTORY_MAIN_LABELS.done,
  ...Object.fromEntries(Object.entries(RUN_WORK_LABELS).map(([key, label]) => [`work-${key}`, label])),
};

function factoryPaintMap(state) {
  if (!state.crew || (!state.town && state.fallback.hidden)) return;
  const { main, agents, advisor, candidates } = state.crew;
  const activity = main.state === 'working' && main.work?.now ? `work-${main.work.now}` : main.state;
  const places = [{ ...main, id: 'main', state: main.state === 'done' ? 'finished' : activity },
    ...agents, ...(advisor ? [advisor] : []), ...candidates];
  if (state.town) {
    state.town.update(places);
    return;
  }
  // Swarm and a hidden roster both leave the map as the only way to pick an agent.
  const parts = places.map(({ id, name, state: status }) => ({
    key: id, html: `<button type="button" data-factory-select data-agent-id="${esc(id)}" aria-pressed="false">${esc(name)} · ${esc(MAP_LABELS[status])}</button>`,
  }));
  factorySyncParts(state.fallback.querySelector('.factory-list'), parts, () => {});
}

async function factoryPoll(state) {
  clearTimeout(state.pollTimer);
  if (factoryState !== state || state.paused) return;
  if (!state.root.isConnected) {
    unmountFactory();
    return;
  }
  // A feed still on its way when the map travels belongs to the town left.
  const { signal } = state.requests;
  let delay = FACTORY_POLL_MS;
  // Another screen (Settings, Activity) can cover a mounted Factory.
  if (!document.hidden && state.root.getClientRects().length) {
    const previousError = state.error;
    let changed = false;
    try {
      const response = await fetch(`/api/runs/${encodeURIComponent(state.runId)}/factory`, { cache: 'no-store', signal });
      if (response.status === 404 && state.run.pending) throw new Error('pending');
      if (!response.ok) throw new Error(String(response.status));
      const text = await response.text();
      if (signal.aborted) return;
      // A steady feed can be a long transcript's worth of agents. Keep
      // polling for hand-offs without rebuilding the same crew and roster.
      if (text !== state.payloadText) {
        const data = JSON.parse(text);
        state.payload = data && typeof data === 'object' ? data : {};
        state.payloadText = text;
        changed = true;
      }
      state.error = '';
      if (state.payload.more) delay = FACTORY_CATCH_UP_MS;
    } catch (error) {
      if (signal.aborted || error?.name === 'AbortError') return;
      state.error = error?.message === 'pending' ? '' : 'Could not refresh the agents. Retrying.';
    }
    if (changed || previousError !== state.error) factoryPaint(state);
  }
  if (factoryState === state) state.pollTimer = setTimeout(() => factoryPoll(state), delay);
}

// Match siblings before moving any of them. Removing a row near the top
// must not detach (and blur) every button below it.
function factorySyncParts(parent, parts, syncIcons) {
  const next = new Map(parts.map(part => [part.key, part]));
  if (!parent._parts) {
    parent.innerHTML = factoryJoinParts(parts);
    parts.forEach((part, i) => { part.node = parent.children[i]; });
    parent._parts = next;
    syncIcons(parent);
    return;
  }
  const previous = parent._parts;
  for (const [key, old] of previous) {
    if (next.get(key)?.html === old.html) next.get(key).node = old.node;
    else old.node.remove();
  }
  let cursor = parent.firstElementChild;
  for (const part of parts) {
    if (!part.node) {
      if (cursor) cursor.insertAdjacentHTML('beforebegin', part.html);
      else parent.insertAdjacentHTML('beforeend', part.html);
      part.node = cursor ? cursor.previousElementSibling : parent.lastElementChild;
      syncIcons(part.node);
    } else if (part.node !== cursor) parent.insertBefore(part.node, cursor);
    cursor = part.node.nextElementSibling;
  }
  parent._parts = next;
}

// The header, activity and each group change independently. Compare the
// source markup, never the live clocks, selected states or rolling digits.
function factoryPaintRoster(state, crew, parent) {
  const { roster } = state;
  const groups = new Map();
  factoryRosterHtml(crew, { parent, error: state.error, groups });
  const active = roster.contains(document.activeElement) ? document.activeElement : null;
  const focused = active?.closest('[data-agent-id]')?.dataset.agentId;
  const control = active?.matches('a') ? 'a' : 'button';
  factorySyncParts(roster, groups.get('roster'), state.syncIcons);
  for (const [key, rows] of groups) {
    if (key === 'roster') continue;
    const section = roster._parts.get(key).node;
    const header = key === 'head';
    if (!header) setText(section.querySelector('.factory-count'), String(rows.length));
    factorySyncParts(header ? section : section.querySelector('ul'), rows, state.syncIcons);
  }
  if (focused && document.activeElement !== active) {
    roster.querySelector(`[data-agent-id="${CSS.escape(focused)}"] ${control}`)?.focus({ preventScroll: true });
  }
}

function factoryPaint(state, refresh = false) {
  const crew = factoryCrew(state.run, state.payload, runs, state.work);
  factorySyncSwarm(state, crew);
  const parent = factoryParent(state.run);
  // Run-list updates can change independently of the main feed.
  // Compare the facts the map uses, including a parent rename. A worker's
  // branch and thread link come straight from the run list into its ticket.
  const snapshot = JSON.stringify([crew, parent?.id, parent && factoryParentText(parent)]);
  if (refresh && snapshot === state.snapshot) {
    if (state.selected && factoryPaintTicket(state)) factoryTick(state);
    return;
  }
  state.snapshot = snapshot;
  if (state.payload) {
    // One message per poll: the announcer keeps only its latest text.
    const news = factoryAnnouncements(state.crew && state.announced ? state.crew : null, crew);
    if (news.length) announce(news.join(' '));
    state.announced = true;
  }
  state.crew = crew;
  if (state.stage.dataset.mainState !== crew.main.state) state.stage.dataset.mainState = crew.main.state;
  // An individual candidate can need attention after the judge finishes.
  state.stage.toggleAttribute('data-needs-you', crew.candidates.some(candidate => candidate.state === 'waiting'));
  factoryPaintRoster(state, crew, parent);
  state.swarmPanel?.setCrewMembers(crew.agents || []);
  factoryPaintTally(state);
  // A finished run that picks up again starts the tally ticking once more.
  if (crew.main.state === 'working' && !state.tallyTimer && !state.tallyLoading) factoryLoadTally(state);
  factoryPaintMap(state);
  if (state.hot) factoryMarkHot(state, state.hot);
  factoryPaintTicket(state);
  factoryTick(state);
}

// The picked agent's ticket, and the mark on its row and label. An agent that
// has left the feed takes its ticket with it.
function factoryPaintTicket(state) {
  const id = state.selected;
  const agent = id === 'advisor' ? state.crew.advisor
    : id && id !== 'main' ? state.crew.agents.find(entry => entry.id === id) : null;
  const run = id === 'main' ? state.run : agent?.runId ? runs.find(other => other.id === agent.runId) || null : null;
  const html = id ? factoryTicketHtml(state.crew, id, { run, now: id === 'main' ? Date.now() : null }) : '';
  if (id && !html) {
    factorySelect(state, null);
    return;
  }
  const changed = state.ticketHtml !== html;
  if (changed) {
    const active = state.ticket.contains(document.activeElement) ? document.activeElement : null;
    const control = active?.matches('a') ? 'a' : active ? 'button' : '';
    state.ticket.innerHTML = html;
    state.ticketHtml = html;
    state.ticket.hidden = !html;
    if (html) {
      const picked = id === 'main' ? state.crew.main : agent;
      state.ticket.dataset.state = picked.state;
      if (picked.cloud) state.ticket.dataset.cloud = 'true';
      else delete state.ticket.dataset.cloud;
      state.ticket.setAttribute('aria-label', `Details for ${id === 'main' ? `the ${factoryMainName(state.crew.main).toLowerCase()}` : id === 'advisor' ? 'the advisor' : agent.name}`);
      state.syncTicketIcons?.();
      if (control) (state.ticket.querySelector(control) || state.ticket.querySelector('button')).focus({ preventScroll: true });
    }
    else delete state.ticket.dataset.cloud;
  }
  if (!id && !state.marked) return;
  const mark = (key, selected) => {
    for (const element of factoryAgentElements(state, key)) {
      element.classList.toggle('is-selected', selected);
      const button = element.matches('[data-factory-select]') ? element : element.querySelector('[data-factory-select]');
      if (button && button.getAttribute('aria-pressed') !== String(selected)) button.setAttribute('aria-pressed', String(selected));
    }
  };
  if (state.marked && state.marked !== id) mark(state.marked, false);
  if (id) mark(id, true);
  state.marked = id;
  return changed;
}

function factorySelect(state, id) {
  if (state.selected === id) return;
  if (id) {
    const active = document.activeElement;
    state.pickedFrom = active?.shadowRoot?.activeElement || (state.root.contains(active) ? active : null);
  }
  state.selected = id;
  state.town?.focus(id);
  factoryPaintTicket(state);
  factoryTick(state);
}

function factoryTick(state) {
  clearTimeout(state.clockTimer);
  if (factoryState !== state || state.paused || document.hidden) return;
  const clocks = [state.roster, state.ticket]
    .flatMap(scope => [...scope.querySelectorAll('[data-factory-since]')]);
  const persistent = state.crew?.main?.persistent;
  const activePersistent = Boolean(
    persistent && !FACTORY_ENDED.has(state.crew.main.state)
    && !persistent.waiting && persistent.pausedAt == null
  );
  if (!clocks.length && !activePersistent) return;
  const now = Date.now();
  for (const time of clocks) {
    setText(time, formatElapsed(now - Number(time.dataset.factorySince)));
  }
  if (activePersistent) {
    const status = factoryPersistentStatus(state.crew.main, now);
    if (status) {
      for (const tag of state.roster.querySelectorAll('.factory-persistent-tag')) {
        if (tag.dataset.tone !== status.tone) tag.dataset.tone = status.tone;
      }
      for (const block of state.root.querySelectorAll('[data-factory-limit]')) {
        if (block.dataset.tone !== status.tone) block.dataset.tone = status.tone;
        const textNode = block.querySelector('[data-factory-limit-text]');
        if (textNode) setText(textNode, status.limited ? status.summaryText : status.elapsedText);
        if (status.limited) {
          const untilNode = block.querySelector('.factory-limit-until');
          if (untilNode && status.deadlineNote) setText(untilNode, ` · ${status.deadlineNote}`);
          const bar = block.matches('[role="progressbar"]') ? block : block.querySelector('[role="progressbar"]');
          if (bar && bar.getAttribute('aria-valuenow') !== String(status.percent)) bar.setAttribute('aria-valuenow', String(status.percent));
          const fill = block.querySelector('.factory-limit-fill');
          if (fill && fill.style.width !== `${status.percent}%`) fill.style.width = `${status.percent}%`;
        }
      }
      const ticketLimit = state.ticket.querySelector('[data-factory-ticket-limit]');
      if (ticketLimit && status.limited) {
        setText(ticketLimit, status.ticketRemainingText);
        const dt = ticketLimit.closest('div')?.querySelector('dt');
        if (dt) setText(dt, status.ticketRemainingLabel);
      }
    }
  }
  state.clockTimer = setTimeout(() => factoryTick(state), 1000);
}

function factoryAgentElements(state, id) {
  const selector = `[data-agent-id="${CSS.escape(id)}"]`;
  return [state.roster.querySelector(selector), state.fallback.querySelector(selector), state.town?.buttonFor(id)].filter(Boolean);
}

function factoryMarkHot(state, id) {
  const previous = state.hot;
  state.hot = id;
  if (previous && previous !== id) {
    for (const element of factoryAgentElements(state, previous)) element.classList.remove('is-hot');
  }
  if (id) {
    for (const element of factoryAgentElements(state, id)) element.classList.add('is-hot');
  }
}

function factoryPick(state, id) {
  if (id?.startsWith('island:')) {
    factoryVisitCandidate(state, id);
    return;
  }
  factorySelect(state, id && id !== state.selected ? id : null);
  if (!id) return;
  const row = state.roster.querySelector(`[data-agent-id="${CSS.escape(id)}"]`);
  row?.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
  factoryMarkHot(state, id);
}

function factoryBindPointer(state) {
  const { signal } = state.controller;
  const rowId = event => event.target.closest?.('[data-agent-id]')?.dataset.agentId || null;
  const overTicket = event => state.ticket.contains(event.target);
  const close = restore => {
    const id = state.selected;
    factorySelect(state, null);
    if (!restore || !id) return;
    const from = state.pickedFrom;
    const target = from?.isConnected && from.getClientRects().length ? from
      : factoryAgentElements(state, id).find(el => el.getClientRects().length);
    (target?.querySelector('[data-factory-select]') || target)?.focus({ preventScroll: true });
  };
  state.rosterToggle.addEventListener('click', () => {
    factoryShowRoster(state, state.root.hasAttribute('data-roster-hidden'), { persist: true });
    factorySyncSwarm(state, state.crew);
  }, { signal });
  state.ticket.addEventListener('click', event => {
    if (event.target.closest('[data-factory-close]')) close(true);
  }, { signal });
  state.fallback.addEventListener('click', event => {
    if (event.target.closest('[data-factory-retry]')) factoryStartScene(state);
    else if (rowId(event)) factoryPick(state, rowId(event));
  }, { signal });
  state.roster.addEventListener('click', event => {
    if (event.target.closest('a')) return;
    const id = rowId(event);
    if (id?.startsWith('island:')) factoryVisitCandidate(state, id);
    else if (id) factorySelect(state, id === state.selected ? null : id);
  }, { signal });
  // A pick on the map leaves focus on the page, so Escape is heard there.
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !state.selected || event.defaultPrevented) return;
    if (event.target !== document.body && !state.root.contains(event.target)) return;
    if (!state.root.getClientRects().length) return;
    event.preventDefault();
    event.stopPropagation();
    close(overTicket(event));
  }, { signal });
  // The arrow keys step the pick through the roster, top to bottom, from the
  // focused row or else the current pick, so they work after a pick on the map too.
  document.addEventListener('keydown', event => {
    const step = FACTORY_ROSTER_KEYS[event.key];
    if (!step || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const plot = event.composedPath().find(element => element.dataset?.id && element.classList?.contains('label'));
    if (!plot && event.target !== document.body && !state.roster.contains(event.target) && !state.fallback.contains(event.target)) return;
    if (!state.root.getClientRects().length) return;
    const list = state.fallback.contains(event.target) ? state.fallback : state.roster;
    const picks = [...list.querySelectorAll('[data-factory-select]')];
    if (!picks.length) return;
    const ids = picks.map(button => button.closest('[data-agent-id]').dataset.agentId);
    const current = ids.indexOf(plot?.dataset.id ?? rowId(event) ?? state.selected);
    const index = step(current, ids.length);
    event.preventDefault();
    const button = plot || !picks[index].getClientRects().length ? state.town?.buttonFor(ids[index]) : picks[index];
    button?.focus({ preventScroll: true });
    if (!plot) button?.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
    factorySelect(state, ids[index]);
  }, { signal });
  state.roster.addEventListener('pointerover', event => factoryMarkHot(state, rowId(event)), { signal });
  state.roster.addEventListener('pointerleave', () => factoryMarkHot(state, null), { signal });
  state.roster.addEventListener('focusin', event => factoryMarkHot(state, rowId(event)), { signal });
  state.roster.addEventListener('focusout', () => factoryMarkHot(state, null), { signal });
}
