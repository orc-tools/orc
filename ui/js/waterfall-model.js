// orc-ui: the figures behind Run Control's waterfall, from
// GET /api/runs/<id>/waterfall. No DOM, so tests load it as it is.

import { formatDuration } from './chat-timeline.js';
import { formatCostNow } from './currency.js';

// Run settings starts the first read alongside the chart's code and styles.
// Subsequent reads come from the live chart itself.
export async function readWaterfall(runId) {
  try {
    const response = await fetch(`/api/runs/${encodeURIComponent(runId)}/waterfall`, { cache: 'no-store' });
    if (response.ok) {
      const data = await response.json();
      if (data?.unavailable || Array.isArray(data?.turns)) return data;
    }
  } catch {}
  return null;
}

// In the order the legend lists them.
export const ACTIVITIES = [
  { key: 'think', label: 'Thinking' },
  { key: 'explore', label: 'Reading' },
  { key: 'edit', label: 'Editing' },
  { key: 'run', label: 'Running' },
  { key: 'agent', label: 'Subagents' },
  { key: 'ask', label: 'Waiting on you' },
];
// The wait between two turns is left off the axis; this share of the run's
// working time stands in for each one, so turns read as separate.
const GAP_SHARE = 0.018;
const TICK_STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 14400, 28800, 43200, 86400];
const MOST_TICKS = 8;
// Two tick labels closer than this share of the axis would collide.
const TICK_ROOM = 0.07;
// A wait shorter than this before a turn is not worth naming on its card.
const IDLE_NOTE_SECONDS = 60;

function costTokens(n) {
  n = Number(n) || 0;
  if (n >= 999500) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(Math.round(n));
}

// A cost in dollars, shown in the currency Settings picks (currency.js):
// "<$0.01" for a fraction of a cent, "Unknown" for tokens of a model without
// a price, never a guess at a near model's rate. The name is older than pounds.
const costUsd = (cost, unpriced) => formatCostNow(cost, unpriced);
export { costTokens, costUsd };

// Whole seconds at the least: a waterfall has no use for milliseconds.
export const spanText = seconds => !(seconds > 0) ? '0s' : seconds < 1 ? '<1s'
  : seconds < 59.5 ? `${Math.round(seconds)}s` : formatDuration(Math.round(seconds) * 1000);
export const tokenTotal = tokens => ['input', 'output', 'cacheRead', 'cache5m', 'cache1h']
  .reduce((sum, field) => sum + (Number(tokens?.[field]) || 0), 0);

export function shareText(part, whole) {
  if (!(whole > 0) || !(part > 0)) return '0%';
  const percent = part / whole * 100;
  return percent < 1 ? '<1%' : `${Math.round(percent)}%`;
}

// Where each working second sits on the axis, as a share from 0 to 1. A turn
// index says which side of a wait a second on the boundary belongs to.
export function layout(data) {
  const turns = data.turns || [];
  const seconds = Math.max(data.seconds || 0, 0.001);
  const gap = turns.length > 1 ? seconds * GAP_SHARE : 0;
  const units = seconds + gap * (turns.length - 1);
  const at = (offset, turn) => (offset + gap * turn) / units;
  const turnOf = (offset, side) => {
    let found = 0;
    turns.forEach((turn, index) => {
      if (side === 'end' ? turn.start < offset : turn.start <= offset) found = index;
    });
    return found;
  };
  const step = TICK_STEPS.find(size => seconds / size <= MOST_TICKS) || TICK_STEPS.at(-1) * Math.ceil(seconds / TICK_STEPS.at(-1) / MOST_TICKS);
  const ticks = [];
  for (let second = 0; second < seconds; second += step) {
    const position = at(second, turnOf(second, 'start'));
    if (ticks.length && position - ticks.at(-1).position < TICK_ROOM) continue;
    if (position > 1 - TICK_ROOM / 2) break;
    ticks.push({ position, label: second ? spanText(second) : '0' });
  }
  return {
    at,
    position: (offset, side = 'start') => at(offset, turnOf(offset, side)),
    ticks,
    waits: turns.slice(1).map((turn, index) => ({ from: at(turn.start, index), to: at(turn.start, index + 1), idle: turn.idleBefore || 0 })),
  };
}

const children = turn => (turn.steps.length > 1 ? turn.steps.length : 0) + turn.agents.length;

// The turns drawn with their steps showing: the newest while the run works,
// and any the reader opened. `picked` is what they chose, turn by turn, and
// always wins, so a turn they folded stays folded.
export function openTurns(turns, live, picked = new Map()) {
  const newest = turns.at(-1);
  return new Set(turns.filter(turn => children(turn) && (picked.get(turn.index) ?? (Boolean(live) && turn === newest))).map(turn => turn.index));
}

// The run's own agent ran on more than one model, so each turn says which.
const mixedMain = data => (data.crew || []).filter(entry => entry.kind === 'main').length > 1;

// The chart's rows, top to bottom. A turn with a single step is its own
// row: the step would only repeat it. `model` is the one a row names beside
// its label: a helper's always, a turn's when the run's agent changed model,
// and a step's when it differs from its turn's.
export function rows(data, expanded) {
  const out = [];
  const mixed = mixedMain(data);
  for (const turn of data.turns || []) {
    const expandable = children(turn) > 0;
    const open = expandable && expanded.has(turn.index);
    out.push({ kind: 'turn', key: `t${turn.index}`, turn, expandable, open, item: turn, model: mixed ? turn.model : null,
      segments: turn.steps.flatMap(step => step.segments) });
    if (!open) continue;
    const inside = [
      ...(turn.steps.length > 1 ? turn.steps.map((step, index) => ({ kind: 'step', key: `t${turn.index}s${index + 1}`, turn, item: step, number: index + 1,
        model: step.model && step.model !== turn.model ? step.model : null, segments: step.segments })) : []),
      ...turn.agents.map((agent, index) => ({ kind: 'agent', key: `t${turn.index}a${index + 1}`, turn, item: agent, model: agent.model || null, segments: [] })),
    ];
    // A subagent sits under the step that started it.
    inside.sort((a, b) => a.item.start - b.item.start || (a.kind === 'agent') - (b.kind === 'agent'));
    out.push(...inside);
  }
  return out;
}

const seconds = row => row.kind === 'agent' ? row.item.seconds : row.item.end - row.item.start;

export const isWorker = item => item?.kind === 'worker';
const capital = text => text ? text[0].toUpperCase() + text.slice(1) : text;

function crewTitle(entry) {
  if (entry.kind === 'main') return 'Main agent';
  if (entry.kind === 'swarm') {
    const noun = entry.role && entry.role !== 'worker' ? `${entry.role} swarm worker` : 'swarm worker';
    const label = entry.count === 1 ? noun : `${noun}s`;
    return entry.count === 1 ? capital(label) : `${entry.count} ${label}`;
  }
  if (entry.kind === 'workflow') {
    const noun = entry.count === 1 ? 'workflow' : 'workflows';
    const named = [entry.role && entry.role !== 'Workflow' ? entry.role : '', noun].filter(Boolean).join(' ');
    return entry.count === 1 ? capital(named) : `${entry.count} ${named}`;
  }
  const noun = entry.kind === 'worker' ? 'worker' : 'subagent';
  const named = [entry.role, entry.count === 1 ? noun : `${noun}s`].filter(Boolean).join(' ');
  return entry.count === 1 ? capital(named) : `${entry.count} ${named}`;
}

// Who did the run's work: the run's own agent by model, then its subagents and
// its Orchestrate workers.
export function crewRows(data) {
  return (data.crew || []).map(entry => ({
    key: entry.key,
    kind: entry.kind,
    title: crewTitle(entry),
    model: entry.model && entry.model !== 'unknown' ? entry.model : '',
    effort: entry.effort || '',
    seconds: entry.seconds || 0,
    tokens: tokenTotal(entry.tokens),
    cost: entry.cost,
    unpriced: entry.unpriced || [],
  }));
}

const HELPERS = [['subagent', 'subagent'], ['swarm', 'swarm worker'], ['workflow', 'workflow'], ['worker', 'worker']];
const HELPER_LIST = new Intl.ListFormat('en-GB');

// The helpers in one line, such as "1 subagent and 2 workers helped". Empty
// when the run's own agent did all of it.
export function helpersText(data) {
  const parts = HELPERS.map(([kind, noun]) => {
    const count = (data.crew || []).filter(entry => entry.kind === kind).reduce((sum, entry) => sum + entry.count, 0);
    return count ? `${count} ${noun}${count === 1 ? '' : 's'}` : '';
  }).filter(Boolean);
  return parts.length ? `${HELPER_LIST.format(parts)} helped` : '';
}

// Whether a row is part of one crew entry's work. A turn is when anything
// inside it is, so the steps it filters down to keep their turn.
export function rowInCrew(row, key) {
  if (row.kind !== 'turn') return row.item.crew === key;
  return row.turn.steps.some(step => step.crew === key) || row.turn.agents.some(agent => agent.crew === key);
}

// The Orchestrate workers a run started, with what they cost between them:
// each is a run of its own, so the run's totals leave them out.
export function workerTotals(data) {
  const workers = (data.crew || []).filter(entry => entry.kind === 'worker');
  return { count: workers.reduce((sum, entry) => sum + entry.count, 0), cost: pricedCost(workers) };
}

// What crew entries cost between them, or null when none of them has a price.
function pricedCost(entries) {
  const priced = entries.filter(entry => entry.cost !== null && entry.cost !== undefined);
  return priced.length ? priced.reduce((sum, entry) => sum + entry.cost, 0) : null;
}

// The whole run so far, for the Factory's tally: the crew is the main agent,
// its subagents and its workers, each counted once (a message a subagent
// shares with its parent is billed to one of them). Unlike the payload's own
// figures it takes in the workers, and its seconds are every agent's working
// time added up. Cost is null when nothing is priced and leaves out the models
// in `unpriced` otherwise. Null when the run has nothing to count.
export function runTally(data) {
  const crew = Array.isArray(data?.crew) ? data.crew : [];
  if (data?.unavailable || !crew.length) return null;
  return {
    tokens: crew.reduce((sum, entry) => sum + tokenTotal(entry.tokens), 0),
    seconds: crew.reduce((sum, entry) => sum + (Number(entry.seconds) || 0), 0),
    cost: pricedCost(crew),
    unpriced: [...new Set(crew.flatMap(entry => (tokenTotal(entry.tokens) ? entry.unpriced || [] : [])))],
  };
}

// What the card shows for one row, as plain values.
export function rowDetail(row, data) {
  const item = row.item;
  const spent = ACTIVITIES.map(activity => ({ ...activity, seconds: item.spent?.[activity.key] || 0 }))
    .filter(activity => activity.seconds > 0).sort((a, b) => b.seconds - a.seconds);
  const tokens = item.tokens || {};
  const kindLabel = isWorker(item) ? 'Orchestrate worker'
    : item.kind === 'swarm' ? 'swarm worker'
    : item.kind === 'workflow' ? 'workflow'
    : 'subagent';
  const roleSuffix = item.role && !(item.kind === 'swarm' && item.role === 'worker')
    && !(item.kind === 'workflow' && item.role === 'Workflow') ? ` · ${item.role}` : '';
  const kicker = row.kind === 'turn' ? `Turn ${row.turn.index} of ${data.turns.length}`
    : row.kind === 'step' ? `Turn ${row.turn.index} · step ${row.number} of ${row.turn.steps.length}`
    : `Turn ${row.turn.index} · ${kindLabel}${roleSuffix}`;
  return {
    kicker,
    title: row.kind === 'agent' ? item.name : item.label,
    startedAt: item.startedAt,
    seconds: seconds(row),
    timeShare: row.kind === 'agent' ? '' : shareText(seconds(row), data.seconds),
    idleBefore: row.kind === 'turn' && item.idleBefore >= IDLE_NOTE_SECONDS ? item.idleBefore : 0,
    tokens: tokenTotal(tokens),
    input: tokens.input || 0,
    output: tokens.output || 0,
    cacheRead: tokens.cacheRead || 0,
    cacheWrite: (tokens.cache5m || 0) + (tokens.cache1h || 0),
    cost: item.cost,
    costShare: item.cost > 0 && data.cost > 0 ? shareText(item.cost, data.cost) : '',
    spent,
    highlights: item.highlights || [],
    failed: item.failed || 0,
    models: row.kind === 'agent' ? [item.model].filter(Boolean) : item.models || [],
    effort: row.kind === 'agent' ? item.effort || '' : '',
    unpriced: item.unpriced || [],
    status: row.kind === 'agent' ? item.status : '',
    error: row.kind === 'agent' ? item.error || '' : '',
  };
}

export const rowSeconds = seconds;
