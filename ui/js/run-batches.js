// Sidebar batches are a view over independent runs. Membership never gives
// one run authority over another, or changes the run's links or queue order.
import { isOrchestrationWorker, isShipReady, needsAttention, presentRun } from './run-presentation.js';

export function independentRun(run) {
  const meta = run?.meta;
  return !!meta && !run.pending && !run.thread && !meta.parentRunId
    && (!meta.planRunId || meta.planMerged === true)
    && !meta.planBuildRunId && !meta.runGroup && !meta.orchestrationWorker
    && !isOrchestrationWorker(meta);
}

// A whole-plan build takes the plan's single row, including any choice
// made on it before Start work. Separate steps have no such pairing.
export function memberId(run) {
  return run.meta.planMerged === true && run.meta.planRunId ? run.meta.planRunId : run.id;
}

export function relatedIds(meta) {
  const related = new Set();
  for (const links of [meta.links, meta.linkedBy]) {
    if (!Array.isArray(links)) continue;
    for (const link of links) if (link?.type === 'related') related.add(link.runId);
  }
  return related;
}

// Only runs the user put together share a group. A null member was released,
// and 'opened:' keys are left over from groups Orc once made on its own.
export function indexBatches(rows, { members, titles }, created) {
  const groups = new Map();
  const byRun = new Map();
  for (const run of rows.values()) {
    if (!independentRun(run)) continue;
    const id = memberId(run);
    const key = !run.owner && Object.hasOwn(members, id) ? members[id] : null;
    if (typeof key !== 'string' || !key || key.startsWith('opened:')) continue;
    if (!groups.has(key)) {
      const title = typeof titles[key] === 'string' && titles[key] || 'Related runs';
      groups.set(key, { key, title, runs: [] });
    }
    groups.get(key).runs.push(run);
  }
  for (const group of groups.values()) {
    if (group.runs.length < 2) continue;
    // A launch timestamp distinguishes runs opened in the same minute. Never
    // break ties with mtime, which moves with every message.
    const starts = new Map(group.runs.map(run => {
      const source = rows.get(memberId(run)) || run;
      const stamp = Date.parse(source.meta.launchedAt)
        || (/\d{8}-\d{4}/.test(source.id) ? created(source) * 1000 : 0);
      return [run, stamp];
    }));
    group.runs.sort((a, b) => starts.get(a) - starts.get(b) || memberId(a).localeCompare(memberId(b)));
    for (const run of group.runs) byRun.set(run.id, group);
  }
  return byRun;
}

export function batchStatus(runs, now, activeId) {
  let working = 0, done = 0, waiting = 0;
  const decisions = [];
  const current = runs.findIndex(run => run.id === activeId);
  for (const [index, run] of runs.entries()) {
    const { state, unfinished } = presentRun(run, { now });
    const { meta } = run;
    if (state.key === 'working') working++;
    // A stopped origin sync and outstanding manual steps are actionable
    // even outside the attention filter. An ordinary queued merge is not.
    else if (state.key === 'blocked' || (state.key === 'ready' && needsAttention(meta, now))) {
      const explain = state.want === 'not ready' || (state.want === 'reply' && meta.escalation?.reason);
      const reason = isShipReady(meta) && state.key === 'ready' ? 'Ship'
        : (explain && state.detail) || state.want || state.detail || state.label;
      decisions.push({ run, index, reason: reason.charAt(0).toUpperCase() + reason.slice(1) });
    } else if (!unfinished) done++;
    else waiting++;
  }
  const counts = [decisions.length && `${decisions.length} need${decisions.length === 1 ? 's' : ''} you`,
    working && `${working} working`, waiting && `${waiting} waiting`, done && `${done} done`].filter(Boolean);
  // When the current question clears, keep going from its place in the
  // batch instead of jumping back to the first unresolved item.
  const next = decisions.find(item => item.index > current) || decisions[0];
  return { decisions, summary: counts.join(' · '), next: next?.run.id === activeId ? null : next };
}
