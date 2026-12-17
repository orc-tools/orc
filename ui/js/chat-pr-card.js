import { esc } from './core.js';
import { clock, prStatus, prNeedsWatch } from './pr-status.js';
import { choiceItemHtml } from './push-split.js';
import { PR_ADDRESS_CHOICES, prAddressChoice } from './run-presentation.js';

// The PR card at the foot of Chat: one card per pull request the run has,
// saying where it stands now in four rows (Pushed, Checks, Review, Deploy;
// pr-status.js works them out), with everything that happened on it behind
// a History fold. It replaces the stack of one card per PR event and build.
//
// Chat reads each PR's detail from the Pull request panel's own endpoint,
// which holds it for 30 seconds (ui/run_pull_request.py), so the card checks
// at that pace while a check runs or a review is still to come, once when
// Chat opens the run, and again when a new PR event comes in.

const RECHECK_MS = 30_000;
const follows = new Map();

// Reads and keeps up each card's PR detail. Returns a Map of PR URL to the
// detail Chat has now (or null). `repaint` runs when a read brings news;
// `active` is false once the run's PR work is over (merged or cancelled), so
// each PR is read once and no more.
export function followPullRequests(runId, cards, { active = true, repaint } = {}) {
  let byUrl = follows.get(runId);
  if (!byUrl) follows.set(runId, byUrl = new Map());
  const urls = new Set(cards.map(card => card.url).filter(url => /^https:\/\//.test(url || '')));
  for (const [url, follow] of byUrl) {
    if (urls.has(url)) continue;
    clearTimeout(follow.timer);
    byUrl.delete(url);
  }
  const details = new Map();
  for (const card of cards) {
    if (!urls.has(card.url)) continue;
    let follow = byUrl.get(card.url);
    if (!follow) byUrl.set(card.url, follow = { detail: null, checkedAt: 0, timer: 0, loading: false, newest: null });
    follow.repaint = repaint;
    const newest = card.items.at(-1)?.id ?? null;
    const news = follow.checkedAt && follow.newest !== newest;
    follow.newest = newest;
    const wanted = !follow.checkedAt || (active && (news || prNeedsWatch(card, follow.detail)));
    // News during a read is read again as soon as that one lands.
    if (news && follow.loading) follow.again = true;
    if (news && follow.timer) { clearTimeout(follow.timer); follow.timer = 0; }
    if (!follow.loading && !follow.timer && wanted) {
      const wait = news ? 0 : Math.max(0, follow.checkedAt + RECHECK_MS - Date.now());
      follow.timer = setTimeout(() => check(runId, card.url, follow), wait);
    }
    details.set(card.url, follow.detail);
  }
  return details;
}

async function check(runId, url, follow) {
  follow.timer = 0;
  if (follows.get(runId)?.get(url) !== follow) return;
  follow.loading = true;
  const response = await fetch(`/api/runs/${encodeURIComponent(runId)}/pull-request?${new URLSearchParams({ url })}`,
    { cache: 'no-store' }).catch(() => null);
  const detail = response?.ok ? await response.json().catch(() => null) : null;
  follow.loading = false;
  follow.checkedAt = Date.now();
  if (follows.get(runId)?.get(url) !== follow) return;
  if (follow.again) {
    follow.again = false;
    follow.timer = setTimeout(() => check(runId, url, follow), 0);
  }
  // A failed read keeps what the card last knew.
  if (detail) follow.detail = detail;
  // The repaint calls followPullRequests again, which books the next read; a
  // Chat no longer showing this run repaints nothing, so the reads stop there.
  follow.repaint?.();
}

// The statuses of a run's PR cards, with the details Chat has read.
export function prStatuses(cards, details, reviewerName) {
  return cards.map(card => prStatus(card, { detail: details.get(card.url) || null, reviewerName }));
}

// Which way Address feedback answers a review: the one last picked or used,
// on this device and for every run, else the default round that asks first.
const ADDRESS_CHOICE_KEY = 'orc.chat.addressChoice';
export function addressChoice() {
  try { return prAddressChoice(localStorage.getItem(ADDRESS_CHOICE_KEY)).value; } catch { return prAddressChoice().value; }
}
export function setAddressChoice(value) {
  try { localStorage.setItem(ADDRESS_CHOICE_KEY, prAddressChoice(value).value); } catch {}
}

// A review card's Address feedback, which starts the round that answers it
// (chat.js, addressFeedback), as a split button: the main half starts the
// remembered way, and the arrow's menu picks the other (`address-pick`).
// `blocker` says why a round cannot start now; aria-disabled keeps the main
// half pressable so a press can say so.
export function addressButtonHtml(item, focusKey, blocker) {
  const choice = prAddressChoice(addressChoice());
  const main = `<button type="button" class="chat-pr-address" data-chat-action="address-feedback" data-card="${esc(item.id)}" data-address-choice="${esc(choice.value)}" data-focus-key="${esc(focusKey)}"${blocker ? ` aria-disabled="true" title="${esc(blocker)}"` : ''}>${esc(choice.label)}${blocker ? `<span class="sr-only">: ${esc(blocker)}</span>` : ''}</button>`;
  const items = PR_ADDRESS_CHOICES.map(option => choiceItemHtml({ ...option, action: 'address-pick', dataKey: 'address-choice', checked: option.value === choice.value })).join('');
  return `<orc-split-button class="address-split" size="compact" label="Ways to answer the review" menu-label="More review choices">${main}${items}</orc-split-button>`;
}

// `focusKey` keeps keyboard focus on the link when Chat redraws its row.
function linkHtml(link, focusKey, cls = 'chat-pr-link') {
  return link?.url ? `<a class="${cls}" href="${esc(link.url)}" target="_blank" rel="noopener" data-focus-key="${esc(focusKey)}">${esc(link.label)}</a>` : '';
}

function detailHtml(parts) {
  const shown = (parts || []).filter(Boolean);
  return shown.length ? `<span class="chat-pr-detail"> · ${shown.map(esc).join(', ')}</span>` : '';
}

const stateHtml = (commit, state) => [commit ? `<code>${esc(commit)}</code>` : '', state ? esc(state) : ''].filter(Boolean).join(' ');

function rowHtml(row, status, actions) {
  const address = row.address && actions.canAddress
    ? addressButtonHtml(row.address, `pr:${status.key}:address`, actions.blocker) : '';
  const dismiss = row.dismiss
    ? `<button type="button" class="chat-pr-dismiss" data-chat-action="dismiss-push" data-card="${esc(row.dismiss.id)}" data-focus-key="pr:${esc(status.key)}:dismiss" aria-label="Dismiss this failed push">Dismiss</button>` : '';
  const after = [linkHtml(row.link, `pr:${status.key}:${row.name.toLowerCase()}:link`), address, dismiss].filter(Boolean).join('');
  const extra = row.error ? `<p class="chat-pr-error">${esc(row.error)}</p>`
    : row.lines ? `<pre class="chat-pr-lines chat-mono">${esc(row.lines.join('\n'))}</pre>` : '';
  return `<div class="chat-pr-facet" data-facet="${esc(row.name.toLowerCase())}" data-tone="${esc(row.tone)}">
      <dt>${esc(row.name)}</dt>
      <dd class="chat-pr-now"><span class="chat-pr-dot${row.tone === 'live' ? ' is-live' : ''}" aria-hidden="true"></span><span class="chat-pr-state" role="status">${stateHtml(row.commit, row.state)}</span>${detailHtml(row.detail)}</dd>
      <dd class="chat-pr-actions">${after}</dd>${extra ? `
      <dd class="chat-pr-more">${extra}</dd>` : ''}
    </div>`;
}

function historyHtml(status, actions) {
  return `<ol class="chat-pr-log">${status.history.map(entry => {
    const address = entry.address && actions.canAddress
      ? addressButtonHtml(entry.address, `pr:${status.key}:address:${entry.id}`, actions.blocker) : '';
    const link = entry.link ? linkHtml({ url: entry.link, label: 'Open' }, `pr:${status.key}:history:${entry.id}`) : '';
    return `<li data-tone="${esc(entry.tone)}"><time datetime="${esc(entry.at)}">${esc(clock(entry.at))}</time><span class="chat-pr-what">${stateHtml('', entry.text)}${entry.commit ? ` <code>${esc(entry.commit)}</code>` : ''}${detailHtml(entry.detail)}</span><span class="chat-pr-actions">${link}${address}</span></li>`;
  }).join('')}</ol>`;
}

const CHEVRON = '<svg class="chat-pr-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
const DOWN = '<svg class="chat-pr-min-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';

// A minimized card's head keeps one dot per row, in the row's colour, and the
// most urgent state in words.
function summaryHtml(status) {
  const dots = status.rows.map(row => `<span class="chat-pr-dot" data-tone="${esc(row.tone)}"></span>`).join('');
  return `<span class="chat-pr-summary">${dots}${status.headline ? `<span class="chat-pr-headline" data-tone="${esc(status.headline.tone)}">${esc(status.headline.text)}</span>` : ''}</span>`;
}

// One PR's card. `actions.canAddress` offers Address feedback, with
// `actions.blocker` saying why it is off; `expanded` holds the open folds,
// and `pr-min:<key>` in it minimizes the card to its head. The arrow is the
// keyboard's toggle; the rest of the head toggles too, for the pointer.
export function prCardHtml(status, { expanded = new Set(), canAddress = false, blocker = '' } = {}) {
  const actions = { canAddress, blocker };
  const title = status.number ? `PR #${status.number}` : 'Pull request';
  const fold = `pr-history:${status.key}`;
  const open = expanded.has(fold);
  const minKey = `pr-min:${status.key}`;
  const minimized = expanded.has(minKey);
  const head = `<span class="chat-pr-title">${esc(title)}</span>${status.repo ? `<span class="chat-pr-repo">${esc(status.repo)}</span>` : ''}${minimized ? summaryHtml(status) : ''}`;
  return `<div class="chat-row chat-row-pr-card" data-pr="${esc(status.key)}">
  <section class="chat-pr-card${minimized ? ' is-minimized' : ''}" aria-label="${esc(title)}">
    <div class="chat-pr-head"><button type="button" class="chat-pr-head-toggle" data-toggle="${esc(minKey)}" tabindex="-1" aria-hidden="true">${head}</button>${linkHtml(status.url ? { url: status.url, label: 'Open PR' } : null, `pr:${status.key}:open`, 'chat-pr-open')}<button type="button" class="chat-pr-min" data-toggle="${esc(minKey)}" data-focus-key="toggle:${esc(minKey)}" aria-expanded="${!minimized}" aria-label="${minimized ? 'Show' : 'Minimize'} ${esc(title)}">${DOWN}</button></div>${minimized ? '' : `
    <dl class="chat-pr-facets">${status.rows.map(row => rowHtml(row, status, actions)).join('')}</dl>${status.historyLabel ? `
    <button type="button" class="chat-pr-fold chat-toggle" data-toggle="${esc(fold)}" data-focus-key="toggle:${esc(fold)}" aria-expanded="${open}">${CHEVRON}<span>${esc(status.historyLabel)}</span></button>${open ? historyHtml(status, actions) : ''}` : ''}`}
  </section>
</div>`;
}
