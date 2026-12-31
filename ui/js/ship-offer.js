// What a build waiting at Ship offers from outside its own page: its first Ship
// button and the proof beside it (ui/ship_offer.py). A pop-up (run-prompts.js),
// Waiting on you (ready-page.js), the runs a conversation opened
// (opened-runs.js) and the full-screen pair (pair-viewer.js) all read and press
// it here, so they cannot offer different things.
import { esc, fileUrl, versionedFileUrl, toast } from './core.js';
import { agentWorking, orderWarning } from './run-presentation.js';
import { shortcutKeyLabel } from './shortcuts.js';
import { trackUsage } from './usage-tracking.js';

export const runTitle = run => run.meta.title || run.id;

// The offer for the build `run` waits with, or null when it has none: it is not
// at Ship, it ships itself, or a newer build took its place.
export async function readOffer(run) {
  if (!run?.meta.gateDigest || agentWorking(run.meta)) return null;
  const response = await fetch(`/runs/${encodeURIComponent(run.id)}/ship-offer`, { cache: 'no-store' });
  if (!response.ok) throw new Error(`the server answered ${response.status}`);
  const { offer } = await response.json();
  return offer?.digest === run.meta.gateDigest ? { ...offer, order: orderWarning(run.meta) } : null;
}

// An offer's screens, with their pictures as addresses. A newer build saves over
// the same files, so each address names its build.
export function offerScreens(id, offer) {
  const address = path => path && (offer.digest ? `${fileUrl(id, path)}?v=${offer.digest}` : versionedFileUrl(id, path));
  return (offer?.screens || []).map(screen => ({ ...screen, before: address(screen.before), after: address(screen.after) }));
}

// A finished run can keep its pictures long after the authority to ship expires.
export async function readEvidence(id, signal, { denied = null } = {}) {
  const response = await fetch(`/runs/${encodeURIComponent(id)}/evidence`, { signal, cache: 'no-store' });
  if (response.status === 401 || response.status === 403) return denied;
  if (!response.ok) return null;
  const evidence = await response.json();
  return { ...evidence, screens: offerScreens(id, evidence) };
}

// "3 checks passed · 3 files +15 −3", as text and { text, tone } parts, after
// any run this one should follow.
export function proof({ order, checks, files, additions, deletions }) {
  const passed = /^(\d+) passed$/.exec(checks || '')?.[1];
  const said = passed ? `${passed} ${passed === '1' ? 'check' : 'checks'} passed` : checks && `Checks: ${checks}`;
  const size = files ? [`${files} ${files === 1 ? 'file' : 'files'} `, { text: `+${additions}`, tone: 'add' }, ' ', { text: `−${deletions}`, tone: 'cut' }] : [];
  return [order && { text: order + '.', tone: 'order' }, order && ' ', said, said && files ? ' · ' : '', ...size].filter(Boolean);
}
export const proofHtml = offer => proof(offer)
  .map(part => (part.tone ? `<span class="proof-${part.tone}">${esc(part.text)}</span>` : esc(part))).join('');

// A reply that never came may still have started work, so that press is not
// offered twice. Feedback names the same build as the Ship bar's first button.
async function post(id, endpoint, request) {
  let response = null;
  try {
    response = await fetch(`/runs/${encodeURIComponent(id)}/${endpoint}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request),
    });
  } catch { /* No answer. */ }
  const reply = await response?.json().catch(() => null) || {};
  if (response?.ok) {
    if (endpoint === 'merge-queue') window.orcMergeQueueChanged?.(id, reply);
    if (request.action === 'enqueue-merge') window.orcMergeRequested?.(id);
    return {};
  }
  const feedback = request.action === 'feedback';
  if (!response || response.status >= 500 || reply.code === 'uncertain') {
    const what = feedback ? 'your note may have been sent' : 'this may have shipped';
    return { unsure: true, error: reply.error || `Orc did not answer, so ${what}. Open the run to check.` };
  }
  return { error: reply.error || `Orc could not ${feedback ? 'send your note' : 'ship this'}: the server answered ${response.status}.` };
}

export function ship(id, { endpoint, request }, place) {
  trackUsage('chat.ship', `${place} › Ship`, { action: request.action });
  return post(id, endpoint, request);
}
export const requestChanges = (id, digest, text) => post(id, 'send-answers', { action: 'feedback', authorityDigest: digest, text });
export const sayShipping = title => toast(`Orc is shipping ${title}`, { tone: 'success' });

// One press on the button of a run that is on screen. The run keeps where the
// press stands (`busy`, `error`, `unsure`, `done`), and `changed` draws it.
export async function shipShown(shown, place, changed) {
  const button = shown.offer?.button;
  if (!button || shown.busy || shown.done || shown.unsure) return false;
  Object.assign(shown, { busy: true, error: '' });
  changed();
  const reply = await ship(shown.id, button, place);
  Object.assign(shown, { busy: false, error: reply.error || '', unsure: Boolean(reply.unsure), done: !reply.error });
  if (shown.done) sayShipping(shown.title);
  changed();
  return shown.done;
}

// Merges several runs that are on screen, in the order given. Each goes with the
// digest of the build that was shown, and a run the queue refuses says why on
// itself without holding up the others.
export async function mergeShown(all, place, changed) {
  const going = all.filter(shown => !shown.busy && !shown.done && !shown.unsure
    && shown.offer?.button?.request.action === 'enqueue-merge');
  if (!going.length) return;
  for (const shown of going) Object.assign(shown, { busy: true, error: '' });
  changed();
  trackUsage('chat.ship', `${place} › Merge all`, { action: 'enqueue-merge' });
  let response = null;
  try {
    response = await fetch('/api/merge-batch', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ runs: going.map(({ id, offer }) => ({ runId: id, digest: offer.digest })) }),
    });
  } catch { /* No answer. */ }
  const reply = await response?.json().catch(() => null) || {};
  const refused = Boolean(response) && response.status < 500 && !response.ok;
  const queued = [];
  for (const shown of going) {
    const result = reply.results?.find(({ runId }) => runId === shown.id);
    const done = result?.queued === true;
    const unsure = !done && !result && !refused;
    const error = done ? '' : unsure ? 'Orc did not answer, so this may have shipped. Open the run to check.'
      : result?.error || reply.error || 'Orc could not merge this.';
    Object.assign(shown, { busy: false, done, unsure, error });
    if (!done) continue;
    queued.push(shown);
    window.orcMergeQueueChanged?.(shown.id, result);
    window.orcMergeRequested?.(shown.id);
  }
  if (queued.length === 1) sayShipping(queued[0].title);
  else if (queued.length) toast(`Orc is merging ${queued.length} runs`, { tone: 'success' });
  changed();
}

// What a run says once its button has been pressed.
export const shipState = ({ request, label }) => {
  if (request.action === 'enqueue-merge') return label.startsWith('Merge to ') ? `Merging to ${label.slice('Merge to '.length)}` : 'Merging';
  return request.action === 'pr' ? 'Opening the pull request' : 'Pushing';
};

// What the keys do, beside them.
export const SHIP_KEY = shortcutKeyLabel('Mod+Enter');
export const shipSays = ({ request }) => ({ 'enqueue-merge': 'merges', pr: 'opens the PR', 'pr-push': 'pushes' })[request.action] || 'ships';

// A press this soon after another run or build came under it was meant for the
// one before.
export const SHIP_SETTLE_MS = 500;
// An offer that could not be read is asked for again.
export const READ_AGAIN_MS = 5000;
