import { esc } from './core.js';
import { choiceItemHtml } from './push-split.js';
import { confirmChange } from './confirm-change.js';
import { isStyleLoaded, loadStyle } from './lazy-css.js';

// Merging from a run's PR card (chat-pr-card.js). pr-status.js says whether
// an approved PR is ready; the Pull requests plugin says whether it is yours,
// which ways the repository merges, and does the merge. Only a press on the
// button, confirmed, ever merges.

// Each method's button words, menu name and what it does to `base`.
const METHODS = {
  SQUASH: ['Squash and merge', 'Squash and merge', base => `Puts every commit into one on ${base}`],
  MERGE: ['Merge', 'Create a merge commit', base => `Keeps every commit and adds a merge commit to ${base}`],
  REBASE: ['Rebase and merge', 'Rebase and merge', base => `Replays each commit onto ${base}`],
};
const STYLES = '/chat-pr-merge.css';
const OFFER_TTL_MS = 5 * 60_000;
const RETRY_MS = 30_000;
const offers = new Map();
// By PR URL, until a reload: the picked method, a merge under way or refused,
// and the PRs merged from here.
const picks = new Map();
const tries = new Map();
const merged = new Set();

export const mergedHere = url => merged.has(url);

// The plugin's `merge` for your own PR at `head`, or null while it loads, for
// someone else's, or with the plugin off. `repaint` runs once it has loaded.
export function mergeOffer(url, head, repaint) {
  const known = offers.get(url);
  if (known?.head === head && (known.loading || Date.now() < known.until)) return known.merge;
  const entry = { head, loading: true, until: 0, merge: known?.merge || null };
  offers.set(url, entry);
  const read = fetch(`/api/prs/pr?${new URLSearchParams({ url })}`, { cache: 'no-store' })
    .then(response => (response.ok ? response.json() : null))
    .catch(() => null);
  // The line is only drawn with an offer, so its styles come with the first one.
  Promise.all([read, loadStyle(STYLES)])
    .then(([pr]) => {
      if (offers.get(url) !== entry) return;
      entry.loading = false;
      entry.until = Date.now() + (pr ? OFFER_TTL_MS : RETRY_MS);
      const viewer = pr?.viewer?.login?.toLowerCase();
      // A failed reload keeps the last offer, so a refusal stays on screen.
      if (pr) {
        entry.merge = viewer && pr.author?.toLowerCase() === viewer && pr.merge
          ? { ...pr.merge, checksPassed: (pr.checks || []).filter(check => check.state === 'SUCCESS').length } : null;
      }
      repaint?.();
    });
  return entry.merge;
}

// The comments to answer share the merge line's stylesheet, as few cards have
// either. `repaint` runs once it is in.
export function commentStylesReady(repaint) {
  if (isStyleLoaded(STYLES)) return true;
  loadStyle(STYLES).then(repaint);
  return false;
}

export const mergeButtonShown = status => status.merge?.state === 'ready' && Boolean(status.mergeOffer?.available);

// The picked method, else the viewer's default, else the first one allowed.
function methodFor(url, offer) {
  const allowed = (offer.methods || []).filter(item => item.allowed).map(item => item.method);
  return [picks.get(url), offer.method].find(method => allowed.includes(method)) || allowed[0];
}

// The way a press of Merge would merge `url`, as {method, label}, or null when
// the repository allows none.
export function mergeChoice(url, offer) {
  const method = methodFor(url, offer);
  return method ? { method, label: METHODS[method][0] } : null;
}

function splitHtml(status, pending) {
  const { url, mergeOffer: offer, merge } = status;
  const method = methodFor(url, offer);
  if (!method) return '';
  const data = `data-pr-url="${esc(url)}"`;
  const items = Object.entries(METHODS).map(([value, [, name, line]]) => {
    const allowed = offer.methods.some(item => item.method === value && item.allowed);
    return choiceItemHtml({ action: 'merge-pick', dataKey: 'merge-method', value, label: name,
      line: allowed ? line(merge.base) : 'Turned off for this repository', checked: value === method, disabled: !allowed })
      .replace('<button ', `<button ${data} `);
  }).join('');
  // With comments still to answer, answering them is the card's main button.
  return `<orc-split-button class="merge-split${merge.asked ? ' is-quiet' : ''}" size="compact" label="Ways to merge" menu-label="More ways to merge"${pending ? ' disabled' : ''}>`
    + `<button type="button" class="chat-pr-merge-go" data-chat-action="merge-pr" ${data} data-merge-method="${method}" data-head="${esc(merge.head)}" data-base="${esc(merge.base)}" data-from="${esc(merge.from || '')}" data-number="${esc(String(status.number || ''))}" data-asked="${esc(merge.asked || '')}" data-focus-key="pr:${esc(status.key)}:merge"${pending ? ' aria-disabled="true"' : ''}>${METHODS[method][0]}</button>`
    + `${items}</orc-split-button>`;
}

// The card's merge line, or '' when this PR has none.
export function mergeLineHtml(status) {
  const { merge, mergeOffer: offer } = status;
  if (!merge || !offer) return '';
  const { pending, error } = tries.get(status.url) || {};
  const ready = mergeButtonShown(status);
  const say = pending ? 'Merging…' : ready && !merge.asked ? 'Ready to merge' : 'Approved, not ready to merge';
  const why = pending ? '' : ready && !merge.asked ? `into ${merge.base}` : merge.reason || offer.reason || '';
  const button = ready ? splitHtml(status, pending) : '';
  return `
    <div class="chat-pr-merge"><span class="chat-pr-merge-say" role="status">${say}${why ? `<span class="chat-pr-detail"> · ${esc(why)}</span>` : ''}</span>
      ${button}
      ${error ? `<p class="chat-pr-error" role="alert">${esc(error)}</p>` : ''}</div>`;
}

// A menu pick only renames the button. Returns the new words, or '' for a
// method the repository has off.
export function pickMergeMethod(item) {
  if (item.getAttribute('aria-disabled') === 'true') return '';
  picks.set(item.dataset.prUrl, item.dataset.mergeMethod);
  return METHODS[item.dataset.mergeMethod][0];
}

// What someone agrees to before a merge. Orc moves a stacked PR whose parent
// landed (`from`) to `base` before it merges.
export const mergeWarning = (base, from) => `${from ? `${from} is already on ${base}, so this points the PR at ${base} first. ` : ''}This merges it into ${base} on GitHub and can't be undone.`;

// Merges the PR, once its press is confirmed, only while it is still at `head`
// and still goes into `base`. Returns why not, or ''. A refusal has the offer
// read again: what was on screen is stale.
export async function sendMerge(url, { head, method, base }) {
  try {
    const response = await fetch('/api/prs/merge', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, headOid: head, method, base }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || 'Could not merge the pull request. Try again.');
    merged.add(url);
    return '';
  } catch (error) {
    const held = offers.get(url);
    if (held) held.until = 0;
    return error.message;
  }
}

export async function mergePullRequest(button, repaint, reread) {
  const { prUrl: url, mergeMethod: method, head, base, from, number, asked } = button.dataset;
  if (tries.get(url)?.pending) return;
  const label = METHODS[method][0];
  const confirmed = await confirmChange({ heading: `${label} PR #${number}?`,
    text: `${asked ? `This PR still has ${asked}. ` : ''}${mergeWarning(base, from)}`, ok: label, danger: false });
  if (!confirmed) return;
  tries.set(url, { pending: true });
  repaint();
  const error = await sendMerge(url, { head, method, base });
  if (error) {
    tries.set(url, { error });
    reread(url);
  } else tries.delete(url);
  repaint();
}
