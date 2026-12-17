import { cardPreference, flipCardPreference } from './chat-card.js';
import { isQuestionRun, keepRecent, runs, setRuns } from './core.js';

export const LATEST_STEPS_MAX = 64;
export const STARTED_HERE_MAX = 128;
export const manualStepSaving = new Map();
export const inFlight = new Map();
export const heldCounts = new Map();
export const latestSteps = new Map();
export const manualStepErrors = new Map();
// Runs started from a follow-up here, so its step links to them at once,
// before the next poll brings the step back with them noted on it.
export const startedHere = new Map();

export const stepsFoldKey = runId => `orc-manual-steps:${runId}`;
let nextHoldToken = 0;

// A step with no known state still holds the run, as the host counts it.
export const isOpen = step => step.state !== 'done' && step.state !== 'skipped';
export const isSkipped = step => step.state === 'skipped';
export const openSteps = steps => (steps || []).filter(isOpen).length;

export function noteFollowUpStarted(runId, stepId, childId) {
  const key = `${runId}:${stepId}`;
  keepRecent(startedHere, key, [...new Set([...(startedHere.get(key) || []), childId])], STARTED_HERE_MAX);
}

export function effectiveSteps(runId, steps = []) {
  return (steps || []).map(step => {
    const started = (startedHere.get(`${runId}:${step.id}`) || [])
      .filter(id => !(step.runs || []).some(run => run.id === id));
    if (started.length) step = { ...step, runs: [...(step.runs || []), ...started.map(id => ({ id, title: '' }))] };
    const pending = manualStepSaving.get(`${runId}:${step.id}`);
    if (pending === undefined) return step;
    if (pending === 'open' && step.autoLinked) {
      return { ...step, state: pending, saving: true, autoLinked: false, doneBy: null, runs: [], waiting: [] };
    }
    return { ...step, state: pending, saving: true };
  });
}

export const effectiveOpenSteps = (runId, steps) => openSteps(effectiveSteps(runId, steps));

function withManualSteps(run, open) {
  const meta = { ...(run.meta || {}) };
  if (open > 0 && meta.status !== 'cancelled' && !isQuestionRun(run)) {
    meta.manualSteps = open;
  } else {
    delete meta.manualSteps;
  }
  return { ...run, meta };
}

// A 3s /api/runs poll already in flight before the tick saved would put the old
// count back; hold the optimistic count until a post-save refresh finishes.
export function applyManualStepsCount(runId, open) {
  const token = ++nextHoldToken;
  heldCounts.set(runId, { open, token });
  if (runs.some(run => run.id === runId)) {
    setRuns(runs.map(run => run.id === runId ? withManualSteps(run, open) : run));
  }
  return token;
}

export function holdManualSteps(list) {
  if (!heldCounts.size) return list;
  return list.map(run => {
    const held = heldCounts.get(run.id);
    return held ? withManualSteps(run, held.open) : run;
  });
}

export function releaseManualStepsHold(runId, token) {
  if (heldCounts.get(runId)?.token === token) heldCounts.delete(runId);
}

// Sidebar Settle unlocks as soon as the last box is ticked, while /api/sidebar-settled
// checks manual-steps.json on disk.
export async function flushManualSteps(runId) {
  while (inFlight.get(runId)?.size) {
    await Promise.allSettled([...inFlight.get(runId)]);
  }
}

export const stepPrefField = (open, beforeDelivery) => (!open ? 'shownWhenDone' : beforeDelivery ? 'shownAtShip' : 'minimized');
export const stepCardOpen = (open, beforeDelivery, preference) => (!open ? preference.shownWhenDone : beforeDelivery ? preference.shownAtShip : !preference.minimized);

// Whether the steps card stands open as the reader left it, and `fold()` to
// fold it for a card that takes its place.
export function manualStepsCard(runId, steps, { beforeDelivery = false } = {}) {
  const view = effectiveSteps(runId, steps);
  const preference = cardPreference(stepsFoldKey(runId));
  const open = openSteps(view);
  const field = stepPrefField(open, beforeDelivery);
  const shown = view.length > 0 && stepCardOpen(open, beforeDelivery, preference);
  return { open: shown, fold() { if (shown) flipCardPreference(stepsFoldKey(runId), field); } };
}
