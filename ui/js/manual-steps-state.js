import { CARD_CHEVRON, cardPreference, flipCardPreference } from './chat-card.js';
import { keepRecent, runs, setRuns } from './core.js';
import { runReminders } from './run-presentation.js';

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
const due = step => isOpen(step) && !step.deferred;
export const openSteps = steps => (steps || []).filter(due).length;

// What Fix here sends this run's agent. It says to stay in this run, so the
// agent does not ask whether a run of its own would suit the work better.
export const fixHereRequest = step => `Fix this follow-up here, in this run, not in a new one: ${step.task || step.title}`;

// The open steps the run's agent can take on. A follow-up has Fix here and Start
// run, and a key or a sign-in is the user's to give.
export const stepsForAgent = steps => (steps || []).filter(step => due(step)
  && step.kind !== 'follow-up' && !step.secret && !step.connection);

// What Do these for me sends. The press is the user's go-ahead for the steps it
// names, so it names each one. The agent reads their details from the run.
const DO_STEPS_ASK = 'Do these steps you left for me:';
export const doStepsRequest = steps => [
  DO_STEPS_ASK,
  steps.map((step, index) => `${index + 1}. ${step.title} (\`${step.id}\`)`).join('\n'),
  'Read their details with `orc-manual-step list`, then do them yourself in this chat, in order, with the tools and sign-ins on this computer. '
    + 'This is my go-ahead for what these steps say, and nothing beyond it. Make the checks they ask for before moving on, '
    + 'and run `orc-manual-step done <id>` once each one has worked.',
  'If part of one truly needs me, such as a sign-in, a password or a payment, do everything else first. '
    + 'Then ask me for only that, with the exact link to open, and leave that step unticked.',
].join('\n\n');
export const isDoStepsRequest = text => typeof text === 'string' && text.startsWith(DO_STEPS_ASK);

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
    if (pending === undefined) {
      return isOpen(step) && runReminders?.stepSaved(runId, step.id) ? { ...step, deferred: true } : step;
    }
    if (pending.state === 'open' && step.autoLinked) {
      return { ...step, ...pending, saving: true, autoLinked: false, doneBy: null, runs: [], waiting: [] };
    }
    return { ...step, ...pending, saving: true };
  });
}

export const effectiveOpenSteps = (runId, steps) => openSteps(effectiveSteps(runId, steps));

function withManualSteps(run, open) {
  const meta = { ...(run.meta || {}) };
  delete meta.manualStepIds;
  if (open > 0 && meta.status !== 'cancelled') {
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

// Keep previously dismissed steps hidden when a run is reopened.
export const listedSteps = (runId, steps) => effectiveSteps(runId, steps).filter(step => !isSkipped(step) || step.keepVisible);

// The card folds to one line at Ship, where its steps are for later, and once
// no steps are open. Steps due now start open and fold when the reader asks.
export const stepPrefField = (open, beforeDelivery) => (!open ? 'shownWhenDone' : beforeDelivery ? 'shownAtShip' : 'minimized');
export const stepCardOpen = (open, beforeDelivery, preference) => {
  const field = stepPrefField(open, beforeDelivery);
  return field === 'minimized' ? !preference.minimized : preference[field];
};

// A refused settle asks for the steps, so a folded card opens for it.
export function openStepsDue(runId) {
  if (cardPreference(stepsFoldKey(runId)).minimized) flipCardPreference(stepsFoldKey(runId), 'minimized');
}

// Whether the steps card stands open as the reader left it, and `fold()` to
// fold it for a card that takes its place.
export function manualStepsCard(runId, steps, { beforeDelivery = false, covered = false } = {}) {
  const view = listedSteps(runId, steps);
  const preference = cardPreference(stepsFoldKey(runId));
  const open = openSteps(view);
  const field = stepPrefField(open, beforeDelivery);
  const shown = view.length > 0 && stepCardOpen(open, beforeDelivery, preference);
  const listed = shown && !covered;

  // The folded header's width decides whether Files wraps at Ship. Reserve its
  // actual space while the list loads, without exposing an unwired toggle.
  function html({ action = '', body = '' } = {}) {
    if (!view.length || (!body && (!beforeDelivery || listed))) return '';
    const plural = count => `${count} step${count === 1 ? '' : 's'}`;
    const skipped = view.filter(isSkipped).length;
    const saved = view.filter(step => step.deferred).length;
    const done = view.length - open - skipped - saved;
    const progress = skipped || saved
      ? [done && `${done} done`, skipped && `${skipped} skipped`, saved && `${saved} for later`].filter(Boolean).join(', ')
      : done ? `${done} of ${view.length} done` : '';
    let heading;
    if (open) heading = `${plural(open)} ${beforeDelivery ? 'after shipping' : 'left for you'}`;
    else if (saved) heading = `${plural(saved)} saved for later`;
    else if (skipped) heading = done ? progress : `${plural(skipped)} skipped`;
    else heading = view.length === 1 ? 'Your step is done' : `All ${view.length} steps are done`;
    return `<section class="chat-card chat-steps-card" data-state="${open ? 'open' : saved ? 'later' : 'done'}" ${listed ? '' : 'data-folded'} aria-labelledby="chat-steps-title" ${body ? '' : 'style="visibility:hidden"'}>
      <div class="chat-card-head chat-steps-head">
        <span class="chat-card-dot" aria-hidden="true"></span>
        <h2 id="chat-steps-title">${heading}</h2>
        ${open ? `${progress ? `<span class="chat-card-count">${progress}</span>` : ''}
          ${action}
          <button type="button" class="chat-card-toggle chat-card-fold chat-steps-toggle" aria-expanded="${listed}" aria-controls="chat-steps-list" aria-label="${listed ? 'Minimize steps' : 'Show steps'}" data-focus-key="toggle">${CARD_CHEVRON}</button>`
          : `<button type="button" class="chat-card-toggle chat-steps-toggle" aria-expanded="${listed}" aria-controls="chat-steps-list" data-focus-key="toggle">${listed ? 'Hide' : 'Show'}</button>`}
      </div>
      ${body}
    </section>`;
  }

  return {
    view, preference, count: open, open: shown, listed, html,
    fold() { if (shown) flipCardPreference(stepsFoldKey(runId), field); },
  };
}
