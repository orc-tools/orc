// The runs a conversation opened, in the order to handle them. Chat draws them
// as rows under its newest reply (opened-runs.js).
import { runCreated } from './core.js';
import { isLocalReviewRun, isMerged, isOrchestrationWorker, isShipReady, presentRun, runWait } from './run-presentation.js';

// A run opened from a conversation names it as its parent. One opened with
// orc-start-run stands on its own in the sidebar and names its opener instead.
// Swarm workers have their banner, a run's own review lives in its Chat, and
// eval candidates have their page.
export function openedRunsOf(id, list, linked = []) {
  if (list.find(run => run.id === id)?.meta?.route === 'evals') return [];
  const local = list.filter(({ meta }) => meta && (meta.parentRunId === id || meta.openedByRun === id));
  const runs = local.concat(linked).filter(({ id: own, meta, thread }) => !thread && own !== id
    && !isOrchestrationWorker(meta) && !(isLocalReviewRun(meta) && meta.parentRunId === id)
    && !['cancelled', 'superseded'].includes(meta.status));
  const held = new Set(local.map(run => run.meta.ampThread?.id));
  const threads = list.find(run => run.id === id)?.meta?.openedAmp || [];
  return runs.concat(threads.filter(item => !held.has(item.threadId)).map(item => ({
    id: 'amp:' + item.threadId, amp: item, meta: { title: item.title, mainRepoPath: item.project, ampSentAt: item.sentAt },
  })));
}

// The runs `meta` is held for. `all` says it needs every one of them, and
// `begun` that it has already done some work.
function waitOf(meta) {
  if (meta.startAfter?.waiting === true && meta.startAfter.queue !== true) {
    return { runs: [{ runId: meta.startAfter.runId, title: meta.startAfter.title }], all: true, begun: false };
  }
  const wait = runWait(meta);
  return wait && { runs: wait.runs, all: wait.need === 'all', begun: meta.phase !== 'launching' };
}

const RANK = { ready: 1, ask: 2, working: 3 };

// `rows` are unfinished, each with its `kind`, `number`, `state` and `wait`;
// `finished` are the rest. A ready run others wait for comes first, then the
// other ready ones, what asks something, what is working, and what waits.
export function orderOpenedRuns(opened, { settled = () => false, now = Date.now() } = {}) {
  const finished = [], rows = [];
  const sent = run => run.meta.ampSentAt ?? runCreated(run);
  for (const run of [...opened].sort((a, b) => sent(a) - sent(b) || a.id.localeCompare(b.id))) {
    if (run.amp) {
      const { stage, refreshDelayed, outcome, pending } = run.amp;
      if (['merged', 'closed', 'archived'].includes(outcome)) { finished.push(run); continue; }
      if (pending) {
        const state = { key: 'paused', label: stage, detail: 'Orc will check again.' };
        rows.push({ id: run.id, run, state, kind: 'waiting' });
        continue;
      }
      const working = refreshDelayed || stage === 'Amp is working';
      const label = refreshDelayed ? 'Refresh delayed' : working ? stage : 'Needs you';
      const state = { key: working ? 'running' : 'blocked', label, detail: stage };
      rows.push({ id: run.id, run, state, kind: working ? 'working' : 'ask' });
      continue;
    }
    const { state, unfinished } = presentRun(run, { now });
    if (!unfinished || (run.owner ? run.settled : settled(run.id))) { finished.push(run); continue; }
    const wait = state.key === 'paused' ? waitOf(run.meta) : null;
    const kind = isShipReady(run.meta) && state.key === 'ready' ? 'ready'
      : ['blocked', 'ready', 'idle'].includes(state.key) ? 'ask' : state.key === 'paused' ? 'waiting' : 'working';
    rows.push({ id: run.id, run, state, kind, wait });
  }
  const merged = new Set(finished.filter(run => isMerged(run.meta)).map(run => run.id));
  for (const { wait } of rows) if (wait) wait.runs = wait.runs.filter(({ runId }) => !merged.has(runId));
  const needs = (row, id) => Boolean(row.wait?.runs.some(({ runId }) => runId === id));
  const rank = row => (row.kind === 'ready' && rows.some(other => needs(other, row.id)) ? 0 : RANK[row.kind]);
  const ordered = rows.filter(row => row.kind !== 'waiting').sort((a, b) => rank(a) - rank(b));
  // Each waiting run follows the ones it waits for. Two that wait for each
  // other keep the order they were opened in.
  const held = rows.filter(row => row.kind === 'waiting');
  while (held.length) {
    const free = held.findIndex(row => !held.some(other => other !== row && needs(row, other.id)));
    ordered.push(...held.splice(Math.max(free, 0), 1));
  }
  ordered.forEach((row, at) => { row.number = at + 1; });
  return { rows: ordered, finished };
}

const listed = (names, word) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} ${word} ${names.at(-1)}` : names[0]);

// "Starts after 1", or the run's name when it is not among the rows.
export function waitText({ wait, state }, rows) {
  if (!wait) return state.label;
  const verb = wait.begun ? 'Continues' : 'Starts';
  if (!wait.runs.length) return `${verb} soon`;
  const numbers = wait.runs.map(({ runId }) => rows.find(row => row.id === runId)?.number);
  const names = numbers.every(Boolean) ? numbers.sort((a, b) => a - b) : wait.runs.map(run => run.title || run.runId);
  return `${verb} after ${listed(names, wait.all ? 'and' : 'or')}`;
}

// What shipping `row` does for the runs behind it.
export function unblocksText(row, rows, merges) {
  const behind = rows.filter(({ wait }) => wait?.runs.some(({ runId }) => runId === row.id));
  if (!behind.length) return '';
  const numbers = `number${behind.length > 1 ? 's' : ''} ${listed(behind.map(({ number }) => number), 'and')}`;
  if (merges && behind.every(({ wait }) => !wait.all || wait.runs.length === 1)) {
    return `Merging ${behind.some(({ wait }) => wait.begun) ? 'continues' : 'starts'} ${numbers}`;
  }
  return `${numbers[0].toUpperCase()}${numbers.slice(1)} wait${behind.length > 1 ? '' : 's'} for this`;
}
