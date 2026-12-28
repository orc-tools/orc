// The next run that needs you: the one that has waited longest, and from a run
// that is itself waiting, the one after it, so pressing again goes round them all.
import { announce, runs } from './core.js';
import { settledByHand } from './filters.js';
import { isOrchestrationWorker, isPlanReady, isShipReady, needsAttention, runState } from './run-presentation.js';
import { shortcutMatches } from './shortcuts.js';

const ASKING = ['blocked', 'ready'];

export function runsWaitingOnYou(all = runs, settled = settledByHand(), now = Date.now()) {
  return all.filter(({ id, meta }) => !(id in settled) && !isOrchestrationWorker(meta || {})
    && needsAttention(meta || {}, now) && ASKING.includes(runState(meta, [], now).key))
    .sort((a, b) => (a.mtime || 0) - (b.mtime || 0));
}

export function nextForYou(from, waiting = runsWaitingOnYou()) {
  const next = waiting[(waiting.findIndex(run => run.id === from) + 1) % waiting.length];
  return next && next.id !== from ? next : null;
}

// What it waits for, after its title: “Show pending conversions” needs a reply.
export function waitWords({ meta }) {
  if (isPlanReady(meta)) return 'has a plan to read';
  if (isShipReady(meta)) return 'is ready to ship';
  const state = runState(meta);
  if (meta.pendingQuestion || state.want === 'answer questions') return 'needs a reply';
  return state.key === 'ready' ? 'is ready for you' : 'needs you';
}

export function openNextForYou() {
  const next = nextForYou(decodeURIComponent(location.hash.slice(1).split('/')[0] || ''));
  if (next) location.hash = encodeURIComponent(next.id);
  else announce('No other run needs you');
  return Boolean(next);
}

document.addEventListener('keydown', event => {
  if (!shortcutMatches('next-needs-you', event)) return;
  event.preventDefault();
  openNextForYou();
});
