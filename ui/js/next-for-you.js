// The next run that needs you: the one that has waited longest, and from a run
// that is itself waiting, the one after it, so pressing again goes round them all.
import { announce } from './core.js';
import { runsWaitingOnYou } from './filters.js';
import { isPlanReady, isShipReady, runState } from './run-presentation.js';
import { shortcutMatches } from './shortcuts.js';

export { runsWaitingOnYou };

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

export function openNextForYou(notify = announce) {
  const next = nextForYou(decodeURIComponent(location.hash.slice(1).split('/')[0] || ''));
  if (next) location.hash = encodeURIComponent(next.id);
  else notify('No other run needs you');
  return Boolean(next);
}

document.addEventListener('keydown', event => {
  if (!shortcutMatches('next-needs-you', event)) return;
  event.preventDefault();
  openNextForYou();
});
