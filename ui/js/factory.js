// orc-ui: the Factory tab (#<run>/__factory__), beside Chat. It draws the
// run's agents as a delegation chart in Basics. On the factory floor, drawn
// flat in each theme's own world, the run's own agent is the hall and
// every subagent and Orchestrate worker it starts gets a station. What moves
// between them is what the feed says was handed over: instructions go out
// from the hall, a finished job's result is carried back once the main agent
// has it, and a closed agent's station is decommissioned: it stands empty and
// dark on the floor until a newer station needs its place. Picking
// one, on the floor or in the roster, zooms the floor in on it and lays its
// job ticket over the floor.
// Dragging the floor with the mouse pans it; the wheel, a trackpad pinch and
// the corner buttons zoom it.
// Each run's floor is a town on one map: swapping run from here keeps the
// floor and travels over the ground to that run's town. An evals run's agent
// is the judge, and each of its candidates' runs stands round its hall as an
// island, a small town of its own, that travels to that candidate's Factory.
// The scene wears the painted theme's skin (app-plugins/<id>/factory.js).
// The roster beside it carries the same facts as text.
import { bindModelIcons, harnessMark, modelAgent, modelGlyph, modelIconHtml } from './agent-marks.js';
import { announce, esc, runCreated, runs } from './core.js';
import { knownHarness } from './harnesses.js';
import { effortLabel, timeLimitDeadline, timeLimitName } from './launch-options.js';
import { modelLabel, runState, stateText } from './run-presentation.js';
import { evalsParentOf } from './evals-family.js';
import { formatElapsed } from './chat-timeline.js';
import { costTokens, costUsd, runTally } from './waterfall-model.js';
import { availableThemes, paintedFunMode } from './fun-modes.js';
import { onReducedMotionChange, reducedMotion } from './motion.js';
import { themeAllowsCharacterMotion } from './character-motion.js';
import { preloadScenes } from './theme-scenes.js';
import { factoryFrames } from './factory-frames.js';
import { factoryLabelArea, factoryLabelSlots, factoryNameplateSlots } from './factory-labels.js';
import { createFactoryChart } from './factory-chart.js';
import { mountSwarmPanel } from './swarm-panel.js';
import { isSwarmRun } from './swarm-summary.js';

import { FACTORY_KEY } from './secondary-screens.js';

const FACTORY_POLL_MS = 2000;
// An evals judge's floor reads each candidate's own feed for its island's
// stations: less often than its own while the candidate works, and seldom
// once it waits or is done, since an answered candidate can go back to work.
const FACTORY_CANDIDATE_POLL_MS = 6000;
const FACTORY_CANDIDATE_RESTING_MS = 30000;
// The tally reads Run Control's waterfall, which costs more to build than the
// floor's feed, so it is asked for as Control asks: soon while it is still
// being read, every few seconds while anything is working, then not again.
const FACTORY_TALLY_LIVE_MS = 5000;
const FACTORY_TALLY_MORE_MS = 400;
const FACTORY_TALLY_RETRY_MS = 15000;
const FACTORY_TALLY_ROLL_MS = 420;
const FACTORY_CATCH_UP_MS = 400;
const FACTORY_PAN_SLOP = 4;
// One press of a zoom button, and how much one wheel pixel zooms. A trackpad
// pinch arrives as a wheel with ctrlKey and far smaller deltas.
const FACTORY_ZOOM_STEP = 1.3;
const FACTORY_WHEEL_ZOOM = 0.0015;
const FACTORY_PINCH_ZOOM = 0.01;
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
const FACTORY_CLOSED = new Set(['done', 'stopped']);
const FACTORY_STATE_LABELS = {
  queued: 'Queued', running: 'Working', ready: 'Result ready', done: 'Delivered', failed: 'Failed', stopped: 'Stopped',
  unknown: 'Status unavailable',
};
const FACTORY_MAIN_LABELS = { working: 'Working', idle: 'Idle', waiting: 'Waiting on you', done: 'Finished', stopped: 'Stopped' };
// The kind of work the main agent has under way, as its waterfall names it
// (run_waterfall.NOW_KIND, plus `think`).
const FACTORY_WORK_LABELS = {
  think: 'Thinking', read: 'Reading files', search: 'Searching', edit: 'Editing', command: 'Running commands',
  tool: 'Using tools', agent: 'Starting a subagent', question: 'Asking you',
};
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
// The advisor a run's agent asks stands beside the hall while it reads.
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

// ---------- what the floor shows (pure, so tests/test-factory.js runs it) ----------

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
// run_waterfall._work): what it is doing now (a FACTORY_WORK_LABELS key, null
// while it does nothing) and since when, the run's counts, and the pile its
// finished tool calls build. Null when the waterfall has none.
export function factoryWork(data) {
  const work = data?.work;
  if (!work || typeof work !== 'object') return null;
  const count = value => (Number.isFinite(value) && value >= 0 ? value : 0);
  const now = work.now && FACTORY_WORK_LABELS[work.now.kind] ? work.now.kind : null;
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

// What the main agent's label says: the work under way while it works.
export function factoryMainStatusText(main) {
  const doing = main?.state === 'working' && main.work?.now ? FACTORY_WORK_LABELS[main.work.now] : '';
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
// The roster and the floor labels are narrow, so the long levels are cut to fit them.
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

// Every run's town has a fixed place on the map, worked out from its id, so
// the trip between two runs always heads the same way and the way back is its
// reverse. The map is wider than it is deep: most trips cross the screen.
export function factoryTownSpot(runId) {
  let hash = 2166136261;
  for (const char of String(runId)) hash = Math.imul(hash ^ char.codePointAt(0), 16777619);
  return { x: (hash & 0xffff) / 0xffff * 2 - 1, z: ((hash >>> 16) / 0xffff - 0.5) * 0.8 };
}

export function factoryTownBearing(fromId, toId) {
  const from = factoryTownSpot(fromId);
  const to = factoryTownSpot(toId);
  return { x: to.x - from.x, z: to.z - from.z };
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

// An evals judge's candidates in the order it launched them, each with the
// stations its own feed (`feeds`, by run id) shows, or none before it is read.
export function factoryCandidates(run, allRuns = [], feeds = new Map()) {
  const evals = run?.meta?.route === 'evals' ? run.meta.evals || {} : null;
  if (!evals) return [];
  const children = new Map((evals.children || []).map(child => [child.index, child]));
  return (Array.isArray(evals.candidates) ? evals.candidates : []).map((candidate, order) => {
    const child = children.get(candidate.index) || {};
    const childRun = child.childRunId ? allRuns.find(entry => entry.id === child.childRunId) || null : null;
    const meta = childRun?.meta || {};
    const { state, status, where } = factoryCandidateStatus(child, childRun);
    const feed = childRun ? feeds.get(childRun.id) : null;
    const created = childRun ? runCreated(childRun) : NaN;
    const settledAt = factoryTime(child.settledAt);
    return {
      id: `island:${child.childRunId || `#${candidate.index ?? order}`}`, kind: 'candidate', runId: childRun?.id || null,
      name: factoryText(candidate.label) || factoryText(child.label) || meta.title || 'Candidate',
      model: candidate.model || meta.launchModel || meta.model || '', effort: candidate.effort || meta.launchEffort || '',
      agent: candidate.agent || meta.harness || '', state, status, where,
      settled: settledAt !== null || child.state === 'failed',
      startedAt: Number.isFinite(created) ? created * 1000 : null, endedAt: settledAt,
      stations: feed ? factoryCrew(childRun, feed, allRuns).agents.map(agent => ({ id: agent.id, kind: agent.kind, state: agent.state })) : [],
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

// A candidate's island label: its name, and its state with what it wants of you.
export function factoryIslandLabelHtml(candidate) {
  const head = `<span class="factory-label-head"><span class="factory-label-name">${esc(candidate.name)}</span>${candidate.runId ? FACTORY_OPEN_ARROW : ''}</span>`;
  return `${head}<span class="factory-label-meta">${esc(stateText(candidate.status))}</span>`;
}

// What the judge's hall label counts: the candidates it judged once its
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
export function factoryCrew(run, payload, allRuns = [], feeds = new Map(), work = null) {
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
    candidates: factoryCandidates(run, allRuns, feeds),
    evals,
    // The judge is writing its report: each settled candidate's result rides in.
    judging: !!(evals?.reportRequestedAt && !evals.reportPublishedAt),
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

function factorySummaryHtml(agents, waiting = 0, candidates = []) {
  const candidateCounts = FACTORY_CANDIDATE_SUMMARY.map(([state, word]) => [state, candidates.filter(entry => entry.state === state).length, word])
    .filter(([, n]) => n);
  const items = [...candidateCounts, ...factorySummaryCounts(agents)].map(([state, n, word]) =>
    `<span class="factory-stat" data-state="${state}">${n} ${word}</span>`);
  if (waiting) items.push(`<span class="factory-stat" data-state="queued">${esc(`${waiting} waiting for a free station`)}</span>`);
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
  else {
    factoryPaintTally(state);
    if (state.chart && state.crew) {
      state.chart.update(state.crew);
      factoryTick(state);
    }
  }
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

function factoryPersistentTagHtml(status, { badgeText = 'Persistent', live = false } = {}) {
  const attrs = `class="factory-persistent-tag" data-tone="${esc(status.tone)}"${live ? ' data-factory-persistent-badge' : ''}`;
  return `<span ${attrs}>${FACTORY_PERSISTENT_ICON}<span>${esc(badgeText)}</span></span>`;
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

// `retired` holds the ids of the agents whose stations the floor has taken
// down; they are listed last, under their own heading.
export function factoryRosterHtml(crew, {
  parent = null, now = Date.now(), waiting = 0, retired = null, chart = false, error = '', groups = null,
} = {}) {
  const render = (key, parts) => {
    if (!groups) return factoryJoinParts(parts);
    groups.set(key, parts);
    return '';
  };
  const gone = agent => !!retired?.has(agent.id) && FACTORY_CLOSED.has(agent.state);
  const standing = crew.agents.filter(agent => !gone(agent));
  const orchestrator = standing.filter(agent => agent.kind === 'orchestrator');
  const workers = standing.filter(agent => agent.kind === 'worker');
  const swarm = standing.filter(agent => agent.kind === 'swarm');
  const workflows = standing.filter(agent => agent.kind === 'workflow');
  const helpers = standing.filter(agent => !['worker', 'orchestrator', 'swarm', 'workflow'].includes(agent.kind));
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
    { key: 'summary', html: factorySummaryHtml(crew.agents, waiting, candidates) },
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
    group('factory-retired-h', 'Decommissioned', crew.agents.filter(gone)),
    { key: 'empty', html: crew.agents.length || candidates.length ? '' : `<p class="factory-empty">${FACTORY_ENDED.has(crew.main.state)
      ? 'No subagents or Orchestrate workers in this run.'
      : `No subagents or Orchestrate workers yet.${chart ? '' : ' Each one gets a station on the floor when the agent starts it.'}`}</p>` },
    { key: 'error', html: error ? `<p class="factory-error" role="status">${esc(error)}</p>` : '' },
  ].filter(part => part?.html));
}

// "Main agent's work": what it is doing now and for how long, and what the
// whole run has done, counts of none left out. Nothing until the waterfall
// has something to say.
export function factoryWorkHtml(main) {
  const work = main?.work;
  if (!work) return '';
  const doing = main.state === 'working' && work.now ? FACTORY_WORK_LABELS[work.now] : '';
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

export function factoryAdvisorLabelHtml(advisor) {
  const since = advisor.current?.startedAt;
  const meta = [factoryModelText(advisor.model), FACTORY_ADVISOR_LABELS[advisor.state]].filter(Boolean).map(esc);
  if (advisor.current && since !== null) meta.push(`<span data-factory-since="${since}"></span>`);
  return `${factoryLabelHead('Advisor', '')}<span class="factory-label-meta">${meta.join(' · ')}</span>`;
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
export function factoryTicketHtml(crew, id, { run = null, now = Date.now(), delivered = 0 } = {}) {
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
    if (delivered) fact('Back at the hall', esc(factoryDeliveredText(delivered)));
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
    state: agent.state, stateText: factoryStatusText(agent.state, isMain),
  });
  return `${head}
    ${brief ? `<p class="factory-ticket-brief">${esc(brief)}</p>` : ''}
    ${agent.error ? `<p class="factory-ticket-error">${esc(agent.error)}</p>` : ''}
    ${facts.length ? `<dl class="factory-ticket-facts">${facts.join('')}</dl>` : ''}
    ${actionsHtml}`;
}

// A floor label's first line: the name with the effort (or Persistent badge)
// and cloud badge after it, where they stay when a crowded floor drops the
// line under it.
function factoryLabelHead(name, effort, entry = null, now = Date.now()) {
  const persistentStatus = entry?.persistent ? factoryPersistentStatus(entry, now) : null;
  const level = effortLabel(effort);
  const info = entry ? factoryCloudInfo(entry) : null;
  const cloud = info?.cloud
    ? `<span class="factory-label-cloud" title="${esc(`${info.cloudLabel} cloud agent`)}">${FACTORY_CLOUD_ICON}<span>${esc(info.cloudLabel)}</span></span>`
    : '';
  const effortBadge = persistentStatus
    ? `<span class="factory-label-persistent" data-tone="${esc(persistentStatus.tone)}" data-factory-persistent-badge title="${esc(
      persistentStatus.limited
        ? `Persistent effort · ${persistentStatus.summaryText}${persistentStatus.deadlineNote ? ` · ${persistentStatus.deadlineNote}` : ''}`
        : 'Persistent effort · No time limit'
    )}">${FACTORY_PERSISTENT_ICON}<span>${esc(persistentStatus.badgeText)}</span></span>`
    : (level ? `<span class="factory-label-effort" title="${esc(level)} effort">${esc(factoryEffortText(effort))}</span>` : '');
  return `<span class="factory-label-head"><span class="factory-label-name">${esc(name)}</span>${effortBadge}${cloud}</span>`;
}

// `retired` when the agent's station stands decommissioned.
export function factoryLabelHtml(agent, retired = false, nameplate = false) {
  const status = retired && FACTORY_CLOSED.has(agent.state) ? 'Decommissioned' : FACTORY_STATE_LABELS[agent.state] || '';
  const meta = (nameplate ? [status, factoryEffortText(agent.effort)] : [factoryModelText(agent.model), status])
    .filter(Boolean).join(' · ');
  return `${factoryLabelHead(agent.name, nameplate ? '' : agent.effort, agent)}${meta ? `<span class="factory-label-meta">${esc(meta)}</span>` : ''}`;
}

// `judged` is the judge's own count (factoryJudgedText); a hall that is no
// judge's counts its deliveries there as they land.
// Short of room, the model gives way before what the agent is doing.
export function factoryMainLabelHtml(main, judged = '') {
  const meta = [[factoryModelText(main.model), 'model'], [factoryMainStatusText(main), 'doing']]
    .filter(([text]) => text)
    .map(([text, part], index) => `<span class="factory-label-${part}">${index ? ' · ' : ''}${esc(text)}</span>`).join('');
  return `${factoryLabelHead(factoryMainName(main), main.effort, main)}${meta ? `<span class="factory-label-meta is-split">${meta}</span>` : ''}<span class="factory-label-count"${judged ? '' : ' hidden'}>${esc(judged)}</span>`;
}

// The chart node's third line: what an agent has used so far, with its
// estimated cost at the right edge. The main agent's node gives the whole
// run's tally. A figure Orc does not have is left out, and with none the line
// is too. A working agent's clock ticks in place (factoryTick).
export function factoryChartFiguresHtml(agent, main, tally = null) {
  const figures = [];
  let cost = null;
  if (main) {
    if (!tally) return '';
    if (tally.tokens > 0) figures.push(esc(`${factoryTokensText(tally.tokens)} tokens`));
    if (tally.seconds > 0) figures.push(esc(formatElapsed(tally.seconds * 1000)));
    if (!figures.length) return '';
    figures.unshift('Whole run');
    cost = tally.cost;
  } else if (agent.kind === 'advisor') {
    if (agent.total > 0) figures.push(esc(agent.total === 1 ? 'Asked once' : `Asked ${agent.total} times`));
  } else {
    if (agent.tokens > 0) figures.push(esc(`${factoryTokensText(agent.tokens)} tokens`));
    if (agent.state === 'running' && agent.startedAt !== null) figures.push(`<span data-factory-since="${agent.startedAt}"></span>`);
    else {
      const time = factoryElapsed(agent, Date.now());
      if (time) figures.push(esc(time));
    }
    cost = agent.cost;
  }
  // A main node's cost that leaves models out says which.
  const note = main ? factoryUnpricedNote(tally.unpriced || [], true) : '';
  const costHtml = cost > 0
    ? `<span class="factory-chart-cost"${note ? ` title="${esc(note)}"` : ''}>${esc(costUsd(cost))}</span>` : '';
  if (!figures.length && !costHtml) return '';
  return `<span class="factory-chart-figures"><span>${figures.join(' · ')}</span>${costHtml}</span>`;
}

function factoryChartNodeHtml(agent, main, tally = null, now = Date.now()) {
  if (agent.kind === 'candidate') {
    // A candidate's label already names its model, so the node says where it has got to.
    const where = esc(agent.where);
    return `<span class="factory-chart-name">${esc(agent.name)}</span>
    <span class="factory-chart-meta"><span class="factory-chart-engine" title="${where}">${where}</span>
    <span class="factory-stat" data-state="${esc(agent.state)}">${esc(stateText(agent.status))}</span></span>`;
  }
  const advisor = agent.kind === 'advisor';
  const persistentStatus = main ? factoryPersistentStatus(agent, now) : null;
  // The chart's advisor node is narrow: the roster beside it counts the asks.
  const engine = esc(advisor ? factoryModelText(agent.model)
    : persistentStatus ? [factoryModelText(agent.model), persistentStatus.limited ? persistentStatus.deadlineNote : 'No time limit'].filter(Boolean).join(' · ')
      : factoryEngineText(agent, ' · '));
  const status = advisor ? FACTORY_ADVISOR_LABELS[agent.state] : main ? factoryMainStatusText(agent) : factoryStatusText(agent.state);
  const titleHtml = persistentStatus
    ? `<span class="factory-chart-head"><span class="factory-chart-name">${esc(factoryMainName(agent))}</span>${factoryPersistentTagHtml(persistentStatus, { badgeText: persistentStatus.badgeText, live: true })}</span>`
    : `<span class="factory-chart-name">${esc(main ? factoryMainName(agent) : agent.name)}</span>`;
  const limitBar = persistentStatus?.limited
    ? `<span class="factory-limit-track factory-chart-limit" data-factory-limit data-tone="${esc(persistentStatus.tone)}" role="progressbar" aria-label="Time limit elapsed" aria-valuenow="${persistentStatus.percent}" aria-valuemin="0" aria-valuemax="100"><span class="factory-limit-fill" style="width: ${persistentStatus.percent}%"></span></span>`
    : '';
  return `${titleHtml}
    <span class="factory-chart-meta"><span class="factory-chart-engine" title="${engine}">${engine}</span>
    <span class="factory-stat" data-state="${esc(agent.state)}">${status}</span></span>${factoryChartFiguresHtml(agent, main, tally)}${limitBar}`;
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

// A candidate's island, label or roster row travels to that candidate's Factory.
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
  container.innerHTML = `<section class="factory" data-run-id="${esc(run.id)}" aria-label="Swarm">
    <div class="factory-stage" data-part="factory-stage" data-state="loading">
      <div class="factory-labels" aria-hidden="true"></div>
      <section class="factory-ticket" aria-live="polite" hidden></section>
      <div class="factory-view-controls">
        <button type="button" class="factory-recenter" hidden>Reset view</button>
        <div class="factory-zoom" role="group" aria-label="Zoom" hidden>
          <button type="button" data-factory-zoom="out" aria-label="Zoom out" title="Zoom out"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6h7" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></button>
          <button type="button" data-factory-zoom="in" aria-label="Zoom in" title="Zoom in"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6h7M6 2.5v7" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></button>
        </div>
        <button type="button" class="factory-roster-toggle" aria-controls="factory-roster"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/></svg></button>
      </div>
      <p class="factory-stage-note" aria-hidden="true">Opening the Swarm map…</p>
    </div>
    <div class="factory-roster" id="factory-roster" data-part="factory-roster" role="complementary" aria-label="Swarm board and members"></div>
    <div class="swarm-side-host" id="swarm-side-host" data-swarm-side-host hidden></div>
  </section>`;
  const root = container.querySelector('.factory');
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const state = {
    runId: run.id, run, root,
    stage: root.querySelector('.factory-stage'),
    labels: root.querySelector('.factory-labels'),
    labelNodes: new Map(), area: null,
    ticket: root.querySelector('.factory-ticket'),
    controls: root.querySelector('.factory-view-controls'),
    recenter: root.querySelector('.factory-recenter'),
    zoom: root.querySelector('.factory-zoom'),
    rosterToggle: root.querySelector('.factory-roster-toggle'),
    roster: root.querySelector('.factory-roster'),
    payload: null, crew: null, scene: null, chart: null, sceneToken: 0, hot: null, selected: null,
    candidateFeeds: new Map(), candidateFeedAt: new Map(),
    frames: factoryFrames(now => factoryFrame(state, now)),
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
  window.addEventListener('orc-theme-painted', () => {
    if (themeAllowsCharacterMotion()) restyle();
    else {
      clearTimeout(state.restyleTimer);
      factoryStartScene(state);
    }
  }, { signal });
  onReducedMotionChange(restyle, { signal });
  dark.addEventListener('change', restyle, { signal });
  state.themeObserver = new MutationObserver(restyle);
  state.themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  state.resizeObserver = new ResizeObserver(entries => {
    let resized = false;
    for (const { target } of entries) {
      if (target === state.stage || target === state.controls) resized = true;
      else target._size = null;
    }
    if (resized) {
      factoryResize(state);
      factoryVisibility(state);
    }
    if (state.scene && state.area.width && state.area.height) {
      state.labelsDirty = true;
      state.frames.request();
    }
  });
  state.resizeObserver.observe(state.stage);
  state.resizeObserver.observe(state.controls);
  state.rosterObserver = new ResizeObserver(() => {
    if (state.roster.querySelector('.factory-tally')?.clientWidth !== state.tallyFitWidth) factoryFitTally(state);
  });
  state.rosterObserver.observe(state.roster);
  document.addEventListener('visibilitychange', () => factoryVisibility(state), { signal });
  state.syncIcons = bindModelIcons(state.roster, { signal });
  state.syncTicketIcons = bindModelIcons(state.ticket, { signal });
  factoryBindPointer(state);
  factoryShowRoster(state, !factoryRosterHidden());
  factoryStartScene(state);
  factoryPoll(state);
  factoryLoadTally(state);
  factoryPaint(state);
}

// The Swarm panel takes the roster's place once the run's coordinator has
// started a worker, and hands it back when the floor travels to a run that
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

function factorySyncSwarm(state) {
  const host = state.root.querySelector('[data-swarm-side-host]');
  if (!host) return;
  const show = isSwarmRun({ meta: state.run?.meta, tasks: state.payload?.tasks });
  if (state.swarmPanel && (!show || state.swarmPanel.runId !== state.runId)) {
    state.swarmPanel.controller.abort();
    state.swarmPanel = null;
    state.root.removeAttribute('data-swarm-expanded');
    state.root.style.removeProperty('--swarm-side-width');
    state.root.classList.remove('is-swarm-resizing');
    host.replaceChildren();
  }
  host.hidden = !show;
  state.roster.hidden = show;
  if (show) state.root.dataset.swarmLayout = 'true';
  else delete state.root.dataset.swarmLayout;
  if (!show || state.swarmPanel) return;
  const controller = new AbortController();
  state.controller.signal.addEventListener('abort', () => controller.abort(), { once: true, signal: controller.signal });
  let resizer = null;
  const panel = mountSwarmPanel(host, {
    runId: state.runId,
    signal: controller.signal,
    onSelectMember: handle => {
      if (!state.crew) return;
      if (handle === 'coordinator') {
        factorySelect(state, 'main');
        return;
      }
      const match = (state.crew.agents || []).find(agent => {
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
      factoryResize(state);
      factoryVisibility(state);
      if (state.scene && state.area?.width && state.area?.height) {
        state.labelsDirty = true;
        state.frames.request();
      }
    },
  });
  resizer = mountSwarmSideResizer(state, host, controller.signal);
  state.swarmPanel = { ...panel, runId: state.runId, controller };
}

function factoryRosterHidden() {
  try {
    return localStorage.getItem(FACTORY_ROSTER_HIDDEN_KEY) === '1';
  } catch (e) {
    return false;
  }
}

function factoryShowRoster(state, shown, { persist = false } = {}) {
  const label = shown ? 'Hide agents' : 'Show agents';
  state.root.toggleAttribute('data-roster-hidden', !shown);
  state.rosterToggle.setAttribute('aria-expanded', String(shown));
  state.rosterToggle.setAttribute('aria-label', label);
  state.rosterToggle.title = label;
  if (!persist) return;
  try {
    if (shown) localStorage.removeItem(FACTORY_ROSTER_HIDDEN_KEY);
    else localStorage.setItem(FACTORY_ROSTER_HIDDEN_KEY, '1');
  } catch (e) {}
}

// Keep input listeners for the lifetime of the tab. Network reads and timers
// only belong to one visit, even if we switch from A to B and back to A.
function factoryStopReads(state) {
  state.requests.abort();
  clearTimeout(state.pollTimer);
  clearTimeout(state.tallyTimer);
  clearTimeout(state.clockTimer);
  state.tallyTimer = 0;
  state.candidatesLoading = state.tallyLoading = false;
}

function factoryVisibility(state) {
  if (factoryState !== state) return;
  const hidden = document.hidden || !state.root.getClientRects().length;
  if (hidden === !!state.paused) return;
  state.paused = hidden;
  if (hidden) {
    state.frames.cancel();
    factoryStopReads(state);
    return;
  }
  state.requests = new AbortController();
  if (state.scene) state.frames.request();
  state.candidateFeedAt.clear();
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
  state.frames.cancel();
  factoryStopReads(state);
  clearTimeout(state.restyleTimer);
  state.themeObserver.disconnect();
  state.resizeObserver.disconnect();
  state.rosterObserver.disconnect();
  state.chart?.dispose();
  state.scene?.dispose();
  state.scene = null;
}

// Another run's Factory opened over this one: the floor stays up and the view
// travels to that run's town, which fills in when its feed lands.
function factoryTravel(state, run) {
  factoryStopReads(state);
  state.requests = new AbortController();
  const bearing = factoryTownBearing(state.runId, run.id);
  state.runId = run.id;
  state.run = run;
  state.root.dataset.runId = run.id;
  state.payloadText = null;
  state.payload = state.crew = state.selected = state.shownRetired = state.shownDelivered = state.tally = state.work = null;
  state.candidateFeeds = new Map();
  state.candidateFeedAt = new Map();
  state.tallyRead = false;
  state.announced = false;
  state.error = '';
  factoryMarkHot(state, null);
  state.chart?.recenter();
  state.scene?.travel(bearing);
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

// Orc's own themes ship the SVG skin separately, so opening the floor can
// skip the 3D send-offs. A theme without a scene borrows the default floor.
// Installed and linked scene modules keep their own Factory constructor.
async function factoryLoadFloor(theme, source) {
  const plugin = window.ORC_APP_PLUGINS?.plugins?.find(item => item.base === source?.base);
  if (source && (plugin?.bundled || plugin?.private) && !plugin.linked && plugin.build?.scene) {
    const [{ createFactory }, { default: skin }] = await Promise.all([
      import(`/theme-kit/${plugin.apiVersion}/factory.js`), import(source.base + 'factory.js'),
    ]);
    return (container, options) => createFactory(container, skin, options);
  }
  const scenes = await preloadScenes(theme);
  return (container, options) => scenes.createScene('factory', scenes.selected, container, options);
}

async function factoryStartScene(state) {
  const theme = paintedFunMode();
  if (theme === 'basics' && state.chart) return;
  const themes = availableThemes();
  const selected = themes.find(item => item.id === theme);
  const source = selected?.scene ? selected : themes.find(item => item.required);
  const mode = factoryMode();
  const still = reducedMotion() || !themeAllowsCharacterMotion(theme);
  // Plugin refreshes repaint even an unchanged theme. Keep the floor, its
  // zoom and the crates in flight. Asset URLs include the package revision.
  const look = JSON.stringify([theme, selected?.base, source?.base, mode, still, document.documentElement.dataset.basicsAccent]);
  if (state.scene && state.floorLook === look) return;
  const token = ++state.sceneToken;
  state.frames.cancel();
  state.scene?.dispose();
  state.scene = null;
  state.chart?.dispose();
  state.chart = null;
  for (const label of state.labelNodes.values()) state.resizeObserver.unobserve(label);
  state.labelNodes.clear();
  state.labels.replaceChildren();
  state.shownRetired = state.shownDelivered = null;
  state.stage.classList.remove('is-panning', 'is-travelling');
  state.stage.style.cursor = '';
  if (theme === 'basics') {
    state.stage.dataset.view = 'chart';
    // The main agent's node gives the run's tally once its first read settles.
    state.chart = createFactoryChart(state.stage, (agent, main) => factoryChartNodeHtml(agent, main, state.tallyRead ? state.tally : null),
      () => factoryViewControls(state),
      candidate => (candidate.runId ? factoryRunHref(candidate.runId) : ''));
    state.stage.dataset.state = 'ready';
    factoryViewControls(state);
    if (state.crew) factoryPaint(state);
    return;
  }
  state.stage.dataset.view = 'floor';
  state.stage.dataset.state = 'loading';
  factoryViewControls(state);
  let scene = null;
  try {
    const create = await factoryLoadFloor(theme, source);
    if (token !== state.sceneToken || factoryState !== state) return;
    scene = create(state.stage, { mode, reducedMotion: still, requestFrame: state.frames.request });
  } catch {
    if (token !== state.sceneToken || factoryState !== state) return;
    state.stage.style.removeProperty('--factory-dim');
    state.stage.dataset.state = 'failed';
    state.stage.querySelector('.factory-stage-note').textContent = 'The floor could not start here. The list beside it still follows every agent.';
    return;
  }
  if (token !== state.sceneToken || factoryState !== state) {
    scene.dispose();
    return;
  }
  state.scene = scene;
  state.floorLook = look;
  if (scene.canvas.parentNode !== state.stage) state.stage.prepend(scene.canvas);
  factoryResize(state);
  factoryPaint(state);
  scene.highlight(state.hot);
  scene.focus(state.selected);
  state.stage.dataset.state = 'ready';
  state.frames.request();
}

function factoryResize(state) {
  state.area = factoryLabelArea(state.stage, state.controls);
  state.scene?.resize();
  if (!state.area.width || !state.area.height) state.frames.cancel();
}

async function factoryPoll(state) {
  clearTimeout(state.pollTimer);
  if (factoryState !== state || state.paused) return;
  if (!state.root.isConnected) {
    unmountFactory();
    return;
  }
  // A feed still on its way when the floor travels belongs to the town left.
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
      // The candidates' feeds come in beside the judge's own, never holding it up.
      factoryPollCandidates(state, signal);
    } catch (error) {
      if (signal.aborted || error?.name === 'AbortError') return;
      state.error = error?.message === 'pending' ? '' : 'Could not refresh the factory. Retrying.';
    }
    if (changed || previousError !== state.error) factoryPaint(state);
  }
  if (factoryState === state) state.pollTimer = setTimeout(() => factoryPoll(state), delay);
}

// An evals judge's candidates' own feeds, for the stations on their islands:
// each read every few seconds while its candidate works and every half
// minute once it rests, and the floor repaints when they land. A read that
// fails is tried again at the working pace; meanwhile the island keeps what
// it had, or its hall alone.
async function factoryPollCandidates(state, signal) {
  if (state.candidatesLoading) return;
  const now = Date.now();
  const due = state.crew.candidates.filter(candidate => {
    if (!candidate.runId) return false;
    const at = state.candidateFeedAt.get(candidate.runId);
    const every = candidate.state === 'running' || candidate.state === 'queued' ? FACTORY_CANDIDATE_POLL_MS : FACTORY_CANDIDATE_RESTING_MS;
    return at === undefined || now - at >= every;
  });
  if (!due.length) return;
  state.candidatesLoading = true;
  let read = false;
  await Promise.all(due.map(async candidate => {
    // A failed read comes due again at the working pace.
    state.candidateFeedAt.set(candidate.runId, now - FACTORY_CANDIDATE_RESTING_MS + FACTORY_CANDIDATE_POLL_MS);
    try {
      const response = await fetch(`/api/runs/${encodeURIComponent(candidate.runId)}/factory`, { cache: 'no-store', signal });
      if (!response.ok) return;
      const data = await response.json();
      if (signal.aborted || !data || typeof data !== 'object') return;
      state.candidateFeeds.set(candidate.runId, data);
      state.candidateFeedAt.set(candidate.runId, now);
      read = true;
    } catch {
      // Left due again, as above.
    }
  }));
  if (signal.aborted) return;
  state.candidatesLoading = false;
  if (read) factoryPaint(state, true);
}

function factoryUpdateScene(state) {
  if (!state.scene || !state.crew) return;
  if (state.payload) state.scene.update(state.crew);
  else state.scene.setMain?.(state.crew.main);
}

function factorySyncDim(state) {
  if (state.scene?.travelling) {
    const dim = String(state.scene.dim);
    if (state.stageDim !== dim) {
      state.stageDim = dim;
      state.stage.style.setProperty('--factory-dim', dim);
    }
  } else if (state.stageDim !== undefined) {
    state.stageDim = undefined;
    state.stage.style.removeProperty('--factory-dim');
  }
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
  const { roster, scene } = state;
  const groups = new Map();
  factoryRosterHtml(crew, { parent, waiting: scene?.waiting || 0, retired: scene?.retired, chart: !!state.chart, error: state.error, groups });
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
  factorySyncSwarm(state);
  const crew = factoryCrew(state.run, state.payload, runs, state.candidateFeeds, state.work);
  const parent = factoryParent(state.run);
  // Run-list and candidate polls can change independently of the main feed.
  // Compare the facts the floor uses, including a parent rename. A worker's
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
  // A candidate that needs you keeps a finished judge's floor lit.
  state.stage.toggleAttribute('data-needs-you', crew.candidates.some(candidate => candidate.state === 'waiting'));
  factoryUpdateScene(state);
  state.shownRetired = state.scene?.retired.size;
  factorySyncDim(state);
  factoryPaintRoster(state, crew, parent);
  state.swarmPanel?.setCrewMembers(crew.agents || []);
  factoryPaintTally(state);
  // A finished run that picks up again starts the tally ticking once more.
  if (crew.main.state === 'working' && !state.tallyTimer && !state.tallyLoading) factoryLoadTally(state);
  if (state.chart) state.chart.update(crew);
  else if (state.scene) {
    factoryPaintLabels(state);
    factorySyncDelivered(state);
  }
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
  const html = id ? factoryTicketHtml(state.crew, id, { run, now: id === 'main' ? Date.now() : null, delivered: state.scene?.delivered || 0 }) : '';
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

function factorySelect(state, id, fromChart = false) {
  if (state.selected === id) return;
  state.selected = id;
  state.pickedFromChart = fromChart;
  if (id && state.chart && !fromChart) state.chart.buttonFor(id)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  state.scene?.focus(id);
  factoryPaintTicket(state);
  factoryTick(state);
}

function factoryPaintLabels(state) {
  const crew = state.crew;
  const wanted = new Map();
  wanted.set('main', { node: crew.main, html: factoryMainLabelHtml(crew.main, factoryJudgedText(crew)) });
  for (const agent of crew.agents) {
    // The roster holds the entire history. Only agents with a place on
    // the floor need a label and a size observer.
    if (state.scene.hasStation?.(agent.id) === false) continue;
    const retired = state.scene.retired.has(agent.id) && FACTORY_CLOSED.has(agent.state);
    wanted.set(agent.id, { node: agent, html: factoryLabelHtml(agent, retired, state.scene.nameplates), retired });
  }
  if (crew.advisor) wanted.set('advisor', { node: crew.advisor, html: factoryAdvisorLabelHtml(crew.advisor) });
  for (const candidate of crew.candidates) {
    wanted.set(candidate.id, { node: candidate, html: factoryIslandLabelHtml(candidate) });
  }
  for (const [id, label] of state.labelNodes) {
    if (wanted.has(id)) continue;
    state.resizeObserver.unobserve(label);
    state.labelNodes.delete(id);
    label.remove();
  }
  for (const [id, { node, html, retired }] of wanted) {
    let label = state.labelNodes.get(id);
    if (!label) {
      label = document.createElement('div');
      label.className = `factory-label${id === 'main' ? ' is-main' : id === 'advisor' ? ' is-advisor' : id.startsWith('island:') ? ' is-island' : ''}`;
      label.dataset.agentId = id;
      label.hidden = true;
      state.labels.append(label);
      state.labelNodes.set(id, label);
      state.resizeObserver.observe(label);
    }
    if (label.dataset.state !== node.state) label.dataset.state = node.state;
    if (node.kind && label.dataset.kind !== node.kind) label.dataset.kind = node.kind;
    label.toggleAttribute('data-retired', !!retired);
    if (!node.cloud) delete label.dataset.cloud;
    else if (!label.dataset.cloud) label.dataset.cloud = 'true';
    if (!node.persistent) delete label.dataset.persistent;
    else if (!label.dataset.persistent) label.dataset.persistent = 'true';
    if (label._html !== html) {
      label.innerHTML = html;
      label._html = html;
      label._size = null;
      if (id === 'main') state.shownDelivered = null;
    }
  }
}

function factoryViewControls(state) {
  const view = state.chart || state.scene;
  state.zoom.toggleAttribute('hidden', !view);
  state.recenter.toggleAttribute('hidden', !view?.moved || !!view.recentering || !!view.travelling);
  // Keep keyboard focus on the zoom button when it reaches its limit.
  for (const button of state.controls.querySelectorAll('[data-factory-zoom]')) {
    const disabled = String(button.dataset.factoryZoom === view?.zoomLimit);
    if (button.getAttribute('aria-disabled') !== disabled) button.setAttribute('aria-disabled', disabled);
  }
}

function factoryFrame(state, now) {
  if (factoryState !== state) return Infinity;
  if (!state.root.isConnected) {
    unmountFactory();
    return Infinity;
  }
  if (!state.scene || !state.area.width || !state.area.height) return Infinity;
  const frame = state.scene.render(now);
  // An outside scene without frame hints keeps the original continuous clock.
  if (frame?.layout !== false) {
    factorySyncDim(state);
    state.stage.classList.toggle('is-travelling', state.scene.travelling);
    factoryViewControls(state);
    state.labelsDirty = true;
  }
  // A station taken down moves its agent to the roster's last group.
  if (state.scene.retired.size !== state.shownRetired) {
    factoryPaint(state);
  }
  if (factorySyncDelivered(state) && state.selected === 'main') factoryPaintTicket(state);
  if (state.labelsDirty) state.labelsDirty = factoryPlaceLabels(state, state.scene.moved);
  return state.labelsDirty ? 0 : frame?.next ?? 0;
}

// Count a crate when it lands, during the feed update itself with reduced
// motion. A judge's hall counts the candidates it judged instead.
function factorySyncDelivered(state) {
  const delivered = state.scene.delivered;
  if (delivered === state.shownDelivered || state.crew.main.judge) return false;
  const label = state.labelNodes.get('main');
  const count = label.querySelector('.factory-label-count');
  count.toggleAttribute('hidden', !delivered);
  setText(count, factoryDeliveredText(delivered));
  state.shownDelivered = delivered;
  label._size = null;
  state.labelsDirty = true;
  return true;
}

function factoryPlaceLabels(state, moved) {
  const { width, height, place } = state.area;
  const { crew } = state;
  const compact = width < 600;
  // A phone's floor has room for a few full labels; past that, names only.
  state.labels.classList.toggle('is-crowded', !state.scene.nameplates && crew.agents.length + crew.candidates.length > (compact ? 3 : 8));
  const now = performance.now();
  const ease = compact || reducedMotion() ? 1 : 1 - Math.exp(-Math.min(now - (state.labelsAt ?? now), 100) / 70);
  state.labelsAt = now;
  const anchors = state.scene.anchors();
  // An agent with no station has no place on the floor to label.
  const stationed = new Set(anchors.map(anchor => anchor.id));
  for (const [id, label] of state.labelNodes) {
    if (!stationed.has(id) && !label.hidden) label.hidden = true;
  }
  const visible = [];
  anchors.forEach((anchor, index) => {
    const label = state.labelNodes.get(anchor.id);
    if (!label) return;
    // Close in on one station, panned aside or zoomed, the rest of the floor
    // is out of frame: their labels go with them instead of stacking up along the edge.
    const offstage = (!!state.selected || moved) && anchor.id !== state.selected
      && (anchor.x < 0 || anchor.x > width || anchor.y < 0 || anchor.y > height);
    const wasHidden = label.hidden;
    if (label.toggleAttribute('hidden', anchor.hidden || offstage)) return;
    if (wasHidden) label._lift = null;
    visible.push({ id: anchor.id, label, anchor, index });
  });
  // Pills are measured, not guessed, so wide names and cloud badges are
  // kept apart too; a size is read again only when what sets it changes.
  for (const { label } of visible) {
    label._size ??= { w: label.offsetWidth, h: label.offsetHeight };
  }
  const rank = item => {
    if (state.scene.nameplates) {
      if (item.id === state.selected || item.id === 'main') return 0;
      if (item.label.dataset.state === 'failed') return 1;
      return item.id === state.hot ? 2 : 3;
    }
    return item.id === state.hot ? 0 : item.id === state.selected ? 1 : item.id === 'main' ? 2 : 3;
  };
  visible.sort((a, b) => rank(a) - rank(b) || a.index - b.index);
  if (state.scene.nameplates) {
    const slots = factoryNameplateSlots(visible.map(({ label, anchor }) => ({ ...anchor, ...label._size })),
      state.area, state.scene.keepClear());
    visible.forEach(({ label }, index) => {
      const slot = slots[index];
      label.toggleAttribute('data-occluded', !slot);
      if (!slot) return;
      label.toggleAttribute('data-below', slot.below);
      factoryPositionLabel(label, slot.x, slot.y);
    });
    return false;
  }
  const items = visible.map(({ id, label, anchor }) => {
    const spread = compact && id !== 'main' ? (anchor.x < width / 2 ? -10 : 10) : 0;
    return { ...place(anchor.x + spread, anchor.y, label._size, label._slot), compact, free: id === 'main' };
  });
  // No other pill hides the main agent's pile.
  const slots = factoryLabelSlots(items, height, state.scene.keepClear?.() || []);
  let easing = false;
  visible.forEach(({ label, anchor }, index) => {
    label.toggleAttribute('data-occluded', !slots[index]);
    if (!slots[index]) return;
    const { slot, y } = slots[index];
    label._slot = slot;
    // The pill glides to a new slot rather than jumping, and keeps up with its
    // station in the meantime because only the nudge eases.
    const lift = y - anchor.y;
    label._lift = label._lift == null ? lift : label._lift + (lift - label._lift) * ease;
    if (Math.abs(lift - label._lift) < 0.5) label._lift = lift;
    else easing = true;
    factoryPositionLabel(label, items[index].x, anchor.y + label._lift);
  });
  return easing;
}

function factoryPositionLabel(label, x, y) {
  const transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`;
  if (label._transform !== transform) {
    label._transform = transform;
    label.style.transform = transform;
  }
}

function factoryTick(state) {
  clearTimeout(state.clockTimer);
  if (factoryState !== state || state.paused || document.hidden) return;
  const clocks = [state.roster, state.ticket, state.chart?.viewport || state.labels]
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
      for (const badge of state.root.querySelectorAll('[data-factory-persistent-badge]')) {
        if (badge.dataset.tone !== status.tone) badge.dataset.tone = status.tone;
        const textNode = badge.querySelector('span');
        if (textNode && textNode.textContent !== status.badgeText) {
          textNode.textContent = status.badgeText;
          const label = badge.closest('.factory-label');
          if (label) {
            label._size = null;
            state.labelsDirty = true;
            state.frames.request();
          }
        }
      }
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

// The SVG can contain thousands of parts. Picks only mark the roster, the
// corresponding label and the Basics chart node.
function factoryAgentElements(state, id) {
  return [state.roster.querySelector(`[data-agent-id="${CSS.escape(id)}"]`),
    state.labelNodes.get(id), state.chart?.buttonFor(id)].filter(Boolean);
}

function factoryMarkHot(state, id) {
  const previous = state.hot;
  state.hot = id;
  state.scene?.highlight(id);
  if (previous && previous !== id) {
    for (const element of factoryAgentElements(state, previous)) element.classList.remove('is-hot');
  }
  if (id) {
    for (const element of factoryAgentElements(state, id)) element.classList.add('is-hot');
  }
}

function factoryBindPointer(state) {
  const { signal } = state.controller;
  const rowId = event => event.target.closest?.('[data-agent-id]')?.dataset.agentId || null;
  // A mouse or pen press that travels becomes a pan; one that stays put is
  // still a pick. Touch is left to scroll the page.
  let press = null;
  let panned = false;
  state.stage.addEventListener('pointerdown', event => {
    panned = false;
    press = state.scene && event.button === 0 && event.pointerType !== 'touch' && !overChrome(event)
      ? { pointer: event.pointerId, x: event.clientX, y: event.clientY, panning: false } : null;
  }, { signal });
  state.stage.addEventListener('pointermove', event => {
    if (press?.pointer === event.pointerId && !press.panning
      && Math.hypot(event.clientX - press.x, event.clientY - press.y) >= FACTORY_PAN_SLOP) {
      if (state.scene?.grab(press.x, press.y)) {
        press.panning = true;
        state.stage.setPointerCapture(event.pointerId);
        state.stage.classList.add('is-panning');
        state.stage.style.cursor = '';
        factoryMarkHot(state, null);
      } else {
        press = null;
      }
    }
    if (press?.panning) {
      state.scene?.drag(event.clientX, event.clientY);
      return;
    }
    const id = overChrome(event) ? null : islandLabel(event) || pick(event);
    if (id !== state.hot) factoryMarkHot(state, id);
    state.stage.style.cursor = id ? 'var(--orc-cursor-pointer, pointer)' : '';
  }, { signal });
  const endPress = event => {
    if (press?.pointer !== event.pointerId) return;
    if (press.panning) {
      state.scene?.release();
      state.stage.classList.remove('is-panning');
      // The click that follows a drag is not a pick.
      panned = event.type === 'pointerup';
    }
    press = null;
  };
  state.stage.addEventListener('pointerup', endPress, { signal });
  state.stage.addEventListener('pointercancel', endPress, { signal });
  state.stage.addEventListener('pointerleave', () => factoryMarkHot(state, null), { signal });
  const overTicket = event => state.ticket.contains(event.target);
  const islandLabel = event => event.target.closest?.('.factory-label.is-island')?.dataset.agentId || null;
  const overChrome = event => overTicket(event) || state.controls.contains(event.target);
  const pick = event => state.chart ? rowId(event) : state.scene?.pick(event.clientX, event.clientY) || null;
  // The chart scrolls natively. A trackpad pinch zooms either view at the pointer.
  state.stage.addEventListener('wheel', event => {
    const view = state.chart || state.scene;
    if (!view || overTicket(event) || (state.chart && !event.ctrlKey)) return;
    event.preventDefault();
    const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? state.stage.clientHeight : 1);
    view.zoom(Math.exp(-pixels * (event.ctrlKey ? FACTORY_PINCH_ZOOM : FACTORY_WHEEL_ZOOM)), event.clientX, event.clientY);
  }, { signal, passive: false });
  // A pick toggles: the same station again, or the bare floor, puts the
  // ticket away.
  const toggle = (id, fromChart = false) => factorySelect(state, id && id !== state.selected ? id : null, fromChart);
  const close = restoreFocus => {
    const id = state.selected;
    const chartPick = state.chart && (state.pickedFromChart || state.root.hasAttribute('data-roster-hidden'));
    const button = chartPick ? state.chart.buttonFor(id)
      : state.roster.querySelector(`[data-agent-id="${CSS.escape(id)}"] [data-factory-select]`);
    factorySelect(state, null);
    if (restoreFocus) button?.focus({ preventScroll: true });
  };
  state.stage.addEventListener('click', event => {
    if (panned) {
      panned = false;
      return;
    }
    if (state.controls.contains(event.target)) {
      const zoom = event.target.closest('[data-factory-zoom]');
      const view = state.chart || state.scene;
      if (zoom?.getAttribute('aria-disabled') !== 'true') {
        if (zoom) view?.zoom(zoom.dataset.factoryZoom === 'in' ? FACTORY_ZOOM_STEP : 1 / FACTORY_ZOOM_STEP);
        else if (state.recenter.contains(event.target)) view?.recenter();
        else if (state.rosterToggle.contains(event.target)) factoryShowRoster(state, state.root.hasAttribute('data-roster-hidden'), { persist: true });
      }
      return;
    }
    if (overTicket(event)) {
      if (event.target.closest('[data-factory-close]')) close(true);
      return;
    }
    // A link (a candidate's chart node) goes where it says.
    if (event.target.closest('a[href]')) return;
    const id = islandLabel(event) || pick(event);
    if (id?.startsWith('island:')) {
      factoryVisitCandidate(state, id);
      return;
    }
    toggle(id, !!state.chart);
    if (!id) return;
    const row = state.roster.querySelector(`[data-agent-id="${CSS.escape(id)}"]`);
    row?.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
    factoryMarkHot(state, id);
  }, { signal });
  state.roster.addEventListener('click', event => {
    if (event.target.closest('a')) return;
    const id = rowId(event);
    if (id?.startsWith('island:')) factoryVisitCandidate(state, id);
    else if (id) toggle(id);
  }, { signal });
  // A pick on the floor leaves focus on the page, so Escape is heard there.
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !state.selected || event.defaultPrevented) return;
    if (event.target !== document.body && !state.root.contains(event.target)) return;
    if (!state.root.getClientRects().length) return;
    event.preventDefault();
    event.stopPropagation();
    close(overTicket(event));
  }, { signal });
  // The arrow keys step the pick through the roster, top to bottom, from the
  // focused row or else the current pick, so they work after a pick on the floor too.
  document.addEventListener('keydown', event => {
    const step = FACTORY_ROSTER_KEYS[event.key];
    if (!step || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const fromChart = state.chart && (state.chart.viewport.contains(event.target)
      || (event.target === document.body && state.root.hasAttribute('data-roster-hidden')));
    if (!fromChart && event.target !== document.body && !state.roster.contains(event.target)) return;
    if (!state.root.getClientRects().length) return;
    const picks = [...(fromChart ? state.chart.viewport : state.roster).querySelectorAll('[data-factory-select]')];
    if (!picks.length) return;
    const ids = picks.map(button => button.closest('[data-agent-id]').dataset.agentId);
    const current = ids.indexOf(rowId(event) ?? state.selected);
    const index = step(current, ids.length);
    event.preventDefault();
    picks[index].focus({ preventScroll: true });
    picks[index].scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
    factorySelect(state, ids[index], !!fromChart);
  }, { signal });
  state.roster.addEventListener('pointerover', event => factoryMarkHot(state, rowId(event)), { signal });
  state.roster.addEventListener('pointerleave', () => factoryMarkHot(state, null), { signal });
  state.roster.addEventListener('focusin', event => factoryMarkHot(state, rowId(event)), { signal });
  state.roster.addEventListener('focusout', () => factoryMarkHot(state, null), { signal });
}
