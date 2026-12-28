import { esc } from './core.js';
import { clock, landedBase, mergeUnsettled, plural, prApproved, prStatus, prNeedsWatch } from './pr-status.js';
import { onLiveEvent } from './live-events.js';
import { mergedHere, mergeLineHtml } from './chat-pr-merge.js';
import { choiceItemHtml } from './push-split.js';
import { PR_ADDRESS_CHOICES, agentWorking, hasOpenPullRequest, prAddressChoice, prPushPending, prRepliesPending, prRoundBlocker, prRoundText } from './run-presentation.js';
import { commentBodyHtml, commentHunkHtml, commentPlace } from './review-comment.js';
import { slackAskHtml, slackRowHtml } from './chat-slack-ask.js';

// The PR card at the foot of Chat: one card per pull request the run has,
// saying where it stands now in four rows (Pushed, Checks, Review, Deploy;
// pr-status.js works them out), Main while the branch is behind main, and
// Base while a stacked PR waits for Point at main, with everything that
// happened on it behind a History fold. It replaces the stack of one card
// per PR event and build.
//
// Chat reads each PR's detail from the Pull request panel's own endpoint,
// which holds it for 30 seconds (ui/run_pull_request.py), so the card checks
// at that pace while a check runs or a review is still to come, once when
// Chat opens the run, and again when a new PR event comes in. While it could
// offer a merge or an update from main it keeps a slower watch, and reads at once after a relay's
// `pr-changed`, a refused merge or the run's PR work ending. A `pr-changed`
// with `base` is git's news alone (the PR's base moved), so that read leaves
// the server's copy of the PR in place and answers at once.

const RECHECK_MS = 30_000;
const MERGE_WATCH_MS = 2 * 60_000;
// How many reads in a row wait for GitHub to say whether a PR can merge.
const UNSETTLED_READS = 10;
const follows = new Map();

// The next look at this PR asks GitHub again, past every cache. `known` is
// what a press already settled, shown until that read lands.
export function rereadPullRequest(url, known = {}) {
  for (const byUrl of follows.values()) {
    const follow = byUrl.get(url);
    if (!follow) continue;
    follow.stale = true;
    if (follow.detail) follow.detail = { ...follow.detail, ...known };
  }
}

onLiveEvent('pr-changed', event => {
  for (const runId of event.runs || []) {
    for (const follow of follows.get(runId)?.values() || []) {
      if (event.base) follow.moved = true;
      else follow.stale = true;
      follow.repaint?.();
    }
  }
});

// Cards can keep showing the last read during an outage. Only a confirmed
// read can guide the next action. `repaint` runs when a read brings news.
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
  const details = new Map(), confirmed = new Map();
  for (const card of cards) {
    if (!urls.has(card.url)) continue;
    let follow = byUrl.get(card.url);
    if (!follow) byUrl.set(card.url, follow = { detail: null, checkedAt: 0, timer: 0, loading: false, newest: null, unsettled: 0 });
    follow.repaint = repaint;
    const newest = card.items.at(-1)?.id ?? null;
    const news = follow.checkedAt && follow.newest !== newest;
    follow.newest = newest;
    if (news) follow.unsettled = 0;
    const waiting = follow.unsettled > 0 && follow.unsettled < UNSETTLED_READS;
    if (follow.active !== undefined && follow.active !== active) follow.stale = true;
    follow.active = active;
    const soon = waiting || prNeedsWatch(card, follow.detail);
    const slow = Boolean(follow.detail?.base) || (follow.detail?.state === 'open' && prApproved(follow.detail));
    const now = news || follow.stale || follow.moved;
    if (now) follow.confirmed = false;
    const wanted = !follow.checkedAt || now || (active && (soon || slow));
    // News during a read is read again as soon as that one lands.
    if (now && follow.loading) follow.again = true;
    if (now && follow.timer) { clearTimeout(follow.timer); follow.timer = 0; }
    if (!follow.loading && !follow.timer && wanted) {
      const wait = now ? 0 : Math.max(0, follow.checkedAt + (soon ? RECHECK_MS : MERGE_WATCH_MS) - Date.now());
      follow.timer = setTimeout(() => check(runId, card.url, follow), wait);
    }
    // A merge made from this card shows before the next read says so.
    const shown = follow.detail?.zerohands?.state === 'reviewing' && follow.early
      ? { ...follow.detail, zerohands: { ...follow.detail.zerohands, findings: follow.early } } : follow.detail;
    details.set(card.url, shown && mergedHere(card.url) ? { ...shown, state: 'merged' } : shown);
    if (follow.confirmed) confirmed.set(card.url, details.get(card.url));
  }
  return { details, confirmed };
}

async function check(runId, url, follow) {
  follow.timer = 0;
  if (follows.get(runId)?.get(url) !== follow) return;
  follow.loading = true;
  const query = new URLSearchParams(follow.stale ? { url, fresh: '1' } : { url });
  follow.stale = false;
  follow.moved = false;
  const response = await fetch(`/api/runs/${encodeURIComponent(runId)}/pull-request?${query}`,
    { cache: 'no-store' }).catch(() => null);
  const detail = response?.ok ? await response.json().catch(() => null) : null;
  follow.loading = false;
  follow.checkedAt = Date.now();
  if (follows.get(runId)?.get(url) !== follow) return;
  follow.confirmed = Boolean(detail?.state && !follow.again);
  if (follow.again) {
    follow.again = false;
    follow.timer = setTimeout(() => check(runId, url, follow), 0);
  }
  // A failed read keeps what the card last knew.
  if (detail) {
    follow.detail = detail;
    follow.unsettled = mergeUnsettled(detail) ? follow.unsettled + 1 : 0;
  }
  // The repaint calls followPullRequests again, which books the next read; a
  // Chat no longer showing this run repaints nothing, so the reads stop there.
  follow.repaint?.();
  if (detail) readEarlyFindings(runId, url, follow);
}

// While a review runs, what each reviewer that has finished already found:
// asked for only when a reviewer has finished that the card has no findings
// for yet. A voice the server could not read is asked for again next read.
async function readEarlyFindings(runId, url, follow) {
  const review = follow.detail?.zerohands;
  const finished = review?.state === 'reviewing' ? (review.steps || []).filter(step => step.voice && step.state === 'done').length : 0;
  if (!finished) { follow.early = null; return; }
  if (follow.early && Object.keys(follow.early).length >= finished) return;
  const response = await fetch(`/api/runs/${encodeURIComponent(runId)}/pull-request/review?${new URLSearchParams({ url })}`,
    { cache: 'no-store' }).catch(() => null);
  const data = response?.ok ? await response.json().catch(() => null) : null;
  if (follows.get(runId)?.get(url) !== follow || !data?.voices) return;
  const changed = JSON.stringify(data.voices) !== JSON.stringify(follow.early);
  follow.early = data.voices;
  if (changed) follow.repaint?.();
}

// Update from main as the Main row draws it: why it cannot start right now,
// and how its last press went (`last`: { pending } or { error }). `fixing` is
// how many conflicting files the run's agent was handed by a press
// (ui/pr_base.py KEY), while it works or `sending` says a message is on its
// way to it. null for a run with no open PR of its own.
export function updatePress(meta, { unpushed = false, sending = false, last = null } = {}) {
  if (!meta || !hasOpenPullRequest(meta)) return null;
  return { ...last, fixing: !last && (sending || agentWorking(meta)) ? meta.baseUpdate?.files || 0 : 0,
    blocker: prRoundBlocker(meta, sending) || (unpushed ? 'Push this branch’s commits to the PR first.' : '') };
}

// The statuses of a run's PR cards, with the details Chat has read. `meta` is
// the run's record, `move` how its last Point at main went and `update` its
// Update from main (updatePress). `shotsStale` (shotsStaleNote) is about the
// run, not one PR, so it goes on the run's own PR's card alone.
export function prStatuses(cards, details, reviewerName, { unpushed = '', meta = null, move = null, update = null, shotsStale = '' } = {}) {
  const own = cards.find(card => card.url && card.url === meta?.prUrl) || cards[0];
  // What a press of Address feedback adds its fixes to, when a round still waits.
  const joins = !meta ? '' : prPushPending(meta) ? 'the fix waiting to be pushed' : prRepliesPending(meta) ? 'the replies waiting to be posted' : '';
  return cards.map(card => {
    const detail = details.get(card.url) || null;
    return { ...prStatus(card, { detail, reviewerName, unpushed, landed: landedBase(meta, card.url, detail), move, update,
      round: prRoundText(meta), shotsStale: card === own ? shotsStale : '' }), joins };
  });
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
// half pressable so a press can say so. `starting` is from the press until
// Orc has it.
export function addressButtonHtml(item, focusKey, { blocker = '', starting = false } = {}) {
  const choice = prAddressChoice(addressChoice());
  const main = roundButtonHtml(choice.label, `data-chat-action="address-feedback" data-card="${esc(item.id)}" data-address-choice="${esc(choice.value)}" data-focus-key="${esc(focusKey)}"`, { blocker, starting });
  const items = PR_ADDRESS_CHOICES.map(option => choiceItemHtml({ ...option, action: 'address-pick', dataKey: 'address-choice', checked: option.value === choice.value })).join('');
  return `<orc-split-button class="address-split" size="compact" label="Ways to answer the review" menu-label="More review choices"${starting ? ' disabled' : ''}>${main}${items}</orc-split-button>`;
}

// How the last press on a round button of this card went, by the id it was
// pressed with (chat.js, startReviewRound): `starting`, then why Orc refused.
function pressOf(id, { blocker, answering }) {
  const mine = answering?.id === id ? answering : null;
  const starting = Boolean(mine && !mine.error);
  return { starting, blocker: starting ? '' : blocker,
    refusal: mine?.error ? `<p class="chat-pr-error" role="alert">${esc(mine.error)}</p>` : '' };
}

// A row's button, such as the one that starts a review round. `attrs` are its escaped data
// attributes; `blocker` says why it is off, in its title and to a screen
// reader, while aria-disabled keeps it pressable so a press can say so.
function roundButtonHtml(label, attrs, { blocker = '', starting = false, busyLabel = 'Starting…' } = {}) {
  if (starting) return `<button type="button" class="chat-pr-address" ${attrs} aria-disabled="true">${esc(busyLabel)}</button>`;
  return `<button type="button" class="chat-pr-address" ${attrs}${blocker ? ` aria-disabled="true" title="${esc(blocker)}"` : ''}>${esc(label)}${blocker ? `<span class="sr-only">: ${esc(blocker)}</span>` : ''}</button>`;
}

// Which of a passing review's suggestions Address suggestions has sent, and
// which ones the person has unticked, each by suggestionsKey and the
// suggestion's place in the list. A sent one is not offered again; an
// unticked one stays out of the next round. Both last until a reload.
const suggestionsSent = new Map();
const suggestionsSkipped = new Map();
export const suggestionsKey = suggestions => `${suggestions.url}|${suggestions.items.map(item => item.url).join(' ')}`;
const indexSet = (map, key) => map.get(key) || map.set(key, new Set()).get(key);
export const markSuggestionsSent = (key, indexes) => indexes.forEach(index => indexSet(suggestionsSent, key).add(index));
export const pickSuggestion = (key, index, picked) => indexSet(suggestionsSkipped, key)[picked ? 'delete' : 'add'](index);

// `focusKey` keeps keyboard focus on the link when Chat redraws its row.
function linkHtml(link, focusKey, cls = 'chat-pr-link') {
  return link?.url ? `<a class="${cls}" href="${esc(link.url)}" target="_blank" rel="noopener" data-focus-key="${esc(focusKey)}">${esc(link.label)}</a>` : '';
}

function detailHtml(parts) {
  const shown = (parts || []).filter(Boolean);
  return shown.length ? `<span class="chat-pr-detail"> · ${shown.map(esc).join(', ')}</span>` : '';
}

const stateHtml = (commit, state) => [commit ? `<code>${esc(commit)}</code>` : '', state ? esc(state) : ''].filter(Boolean).join(' ');

// The Review row's fold: each step of Zerohands' run with its time, and what a
// finished reviewer has already found, marked early because Zerohands may
// still drop it before it posts.
function reviewFoldHtml(row, status, open) {
  const review = row.review;
  const steps = review.steps.map(step => {
    const where = item => (item.path ? `${item.path.split('/').pop()}${item.line ? `:${item.line}` : ''}` : '');
    const early = step.early.map(item => `<div class="chat-pr-early"><span class="chat-pr-early-what">${esc(item.headline)}</span>${where(item) ? `<code class="chat-pr-where">${esc(where(item))}</code>` : ''}${item.why ? `<span class="chat-pr-early-why">${esc(item.why)}</span>` : ''}</div>`).join('');
    const more = step.moreEarly ? `<p class="chat-pr-early-more">and ${step.moreEarly} more once the review posts</p>` : '';
    const detail = step.detail ? `<span class="chat-pr-detail"> · ${esc(step.detail)}</span>` : '';
    return `<li data-tone="${esc(step.tone)}"><span class="chat-pr-step"><span class="chat-pr-dot" aria-hidden="true"></span><span class="chat-pr-step-name">${esc(step.name)}</span>${detail}</span>${step.elapsed ? `<time>${esc(step.elapsed)}</time>` : ''}${early}${more}</li>`;
  }).join('');
  const foot = `${review.early ? `<span>${esc(row.reviewerName || 'Zerohands')} may drop an early finding before it posts.</span>` : ''}${linkHtml(review.url ? { url: review.url, label: 'View on GitHub' } : null, `pr:${status.key}:review:run`)}`;
  return `<div class="chat-pr-slide chat-pr-steps-slide"${slideAttrs(open)}><div class="chat-pr-slide-in"><ol class="chat-pr-steps">${steps}</ol>${foot ? `<p class="chat-pr-steps-foot">${foot}</p>` : ''}</div></div>`;
}

// What the closed row shows of the steps: a dot each, in the step's colour.
const marksHtml = (review, key) => `<span class="chat-pr-marks" data-toggle="${esc(key)}" aria-hidden="true">${review.steps.map(step => `<span class="chat-pr-dot" data-tone="${esc(step.tone)}"></span>`).join('')}</span>`;

// A fold that slides open: `data-open` sizes it, `data-settled` lets what it
// holds spill out (a menu) once it has stopped moving. togglePrFold moves both
// in place, so only the person's own click animates, never a repaint.
const slideAttrs = open => (open ? ' data-open data-settled' : '');

function rowHtml(row, status, actions) {
  const reviewKey = `pr-review:${status.key}`;
  const reviewOpen = Boolean(row.review) && actions.expanded.has(reviewKey);
  const press = pressOf(row.address?.id, { ...actions, blocker: actions.roundBlocker });
  const address = row.address && actions.canAddress
    ? addressButtonHtml(row.address, `pr:${status.key}:address`, press) : '';
  const dismiss = row.dismiss
    ? `<button type="button" class="chat-pr-dismiss" data-chat-action="dismiss-push" data-card="${esc(row.dismiss.id)}" data-focus-key="pr:${esc(status.key)}:dismiss" aria-label="Dismiss this failed push">Dismiss</button>` : '';
  const move = row.move ? roundButtonHtml(`Point at ${row.move.to}`,
    `data-chat-action="point-at-main" data-pr-url="${esc(status.url)}" data-focus-key="pr:${esc(status.key)}:move"`,
    { starting: row.move.pending, busyLabel: 'Moving…' }) : '';
  const update = row.update && actions.canAddress ? roundButtonHtml(row.update.label,
    `data-chat-action="update-from-base" data-pr-url="${esc(status.url)}" data-focus-key="pr:${esc(status.key)}:update"`,
    { starting: row.update.pending, busyLabel: 'Updating…', blocker: row.update.blocker }) : '';
  const toggle = row.review ? `<button type="button" class="chat-pr-min" data-toggle="${esc(reviewKey)}" data-focus-key="toggle:${esc(reviewKey)}" aria-expanded="${reviewOpen}" aria-label="${reviewOpen ? 'Hide' : 'Show'} the review's steps">${DOWN}</button>` : '';
  const after = [linkHtml(row.link, `pr:${status.key}:${row.name.toLowerCase()}:link`), address, dismiss, move, update,
    row.review ? marksHtml(row.review, reviewKey) : '', toggle].filter(Boolean).join('');
  const detail = detailHtml(row.detail);
  const extra = press.refusal + (row.review ? reviewFoldHtml(row, status, reviewOpen) : row.error ? `<p class="chat-pr-error">${esc(row.error)}</p>`
    : row.lines ? `<pre class="chat-pr-lines chat-mono">${esc(row.lines.join('\n'))}</pre>` : '');
  const mark = row.approved ? TICK : `<span class="chat-pr-dot${row.tone === 'live' ? ' is-live' : ''}" aria-hidden="true"></span>`;
  return `<div class="chat-pr-facet${row.review ? ' has-steps' : ''}" data-facet="${esc(row.name.toLowerCase())}" data-tone="${esc(row.tone)}">
      <dt>${esc(row.name)}</dt>
      <dd class="chat-pr-now"${row.review ? ` data-toggle="${esc(reviewKey)}"` : ''}>${mark}<span class="chat-pr-state" role="status">${stateHtml(row.commit, row.state)}</span>${detailHtml([row.risk])}${detail}${row.optional ? `<span class="chat-pr-detail"> · </span><span class="chat-pr-optional">${esc(plural(row.optional, 'optional suggestion'))}</span>` : ''}</dd>
      <dd class="chat-pr-actions">${after}</dd>${extra ? `
      <dd class="chat-pr-more">${extra}</dd>` : ''}
    </div>`;
}

function historyHtml(status, actions) {
  return `<ol class="chat-pr-log">${status.history.map(entry => {
    const press = pressOf(entry.address?.id, { ...actions, blocker: actions.roundBlocker });
    const address = entry.address && actions.canAddress
      ? addressButtonHtml(entry.address, `pr:${status.key}:address:${entry.id}`, press) : '';
    const link = entry.link ? linkHtml({ url: entry.link, label: 'Open' }, `pr:${status.key}:history:${entry.id}`) : '';
    return `<li data-tone="${esc(entry.tone)}"><time datetime="${esc(entry.at)}">${esc(clock(entry.at))}</time><span class="chat-pr-what">${stateHtml('', entry.text)}${entry.commit ? ` <code>${esc(entry.commit)}</code>` : ''}${detailHtml(entry.detail)}</span><span class="chat-pr-actions">${link}${address}</span>${press.refusal}</li>`;
  }).join('')}</ol>`;
}

// Every fold on the card opens from the same down chevron at its right edge,
// lined up under the card head's own; a closed fold turns it to point right.
const DOWN = '<svg class="chat-pr-min-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
export { DOWN as MIN_CHEVRON };
const TICK = '<span class="chat-pr-tick" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg></span>';

// What the head says of the whole PR, folded or open: Merged, Approved or nothing.
const verdict = status => (status.state === 'merged' ? 'Merged' : status.approved && status.state !== 'closed' ? 'Approved' : '');
const SHOWN = 3;

// People's comments no one has answered (ui/pr_comments.py), each in full as
// GitHub shows it: who, where, the code and their words. One button under them
// answers them all; past the first three the rest wait behind a fold.
function commentsHtml(status, item, actions) {
  const fold = `pr-comments:${status.key}`;
  const open = actions.expanded.has(fold);
  const { comments } = item;
  const shown = open ? comments : comments.slice(0, SHOWN);
  const each = shown.map(comment => {
    const link = /^https:\/\//.test(comment.url || '') ? { url: comment.url, label: 'View on GitHub' } : null;
    const place = commentPlace(comment);
    return `
      <li class="chat-pr-comment"><p class="chat-pr-comment-by"><span class="chat-pr-avatar" aria-hidden="true">${esc(comment.author.charAt(0).toUpperCase())}</span><strong>${esc(comment.author)}</strong>${place ? `<span class="chat-pr-detail">on</span><code title="${esc(comment.path)}">${esc(place)}</code>` : ''}${linkHtml(link, `pr:${status.key}:comment:${comment.id}`)}</p>${commentHunkHtml(comment.diffHunk, 'chat-pr-hunk')}<div class="chat-pr-comment-body">${commentBodyHtml(comment.body)}</div></li>`;
  }).join('');
  const rest = comments.length - SHOWN;
  const more = rest > 0 ? `<button type="button" class="chat-pr-comments-more chat-toggle" data-toggle="${esc(fold)}" data-focus-key="toggle:${esc(fold)}" aria-expanded="${open}">${open ? 'Show fewer' : `Show ${plural(rest, 'more comment')}`}</button>` : '';
  const press = pressOf(item.id, actions);
  const joins = status.joins ? `Joins ${status.joins}, so one push sends both` : '';
  const foot = actions.canAddress ? `
      <div class="chat-pr-comment-foot">${addressButtonHtml(item, `pr:${status.key}:address:comments`, press)}${joins ? `<span class="chat-pr-detail">${esc(joins)}</span>` : ''}</div>${press.refusal}` : '';
  return `
    <section class="chat-pr-comments" aria-label="Comments to answer">
      <span class="chat-pr-comments-title">${esc(status.asked)}</span>
      <ol class="chat-pr-comment-list">${each}
      </ol>${more}${foot}
    </section>`;
}

// A passing review's optional suggestions (pr-status.js): a line with their
// count, Address suggestions, which starts a review round on just these
// (chat.js), and a fold listing them, the first three in full. Each listed
// one has a tick box at its right, so a round can take only some of them;
// the button then says how many. Ones past the first three always go.
function suggestionsHtml(status, suggestions, actions, expanded) {
  const fold = `pr-suggest:${status.key}`;
  const open = expanded.has(fold);
  const count = suggestions.items.length;
  const key = suggestionsKey(suggestions);
  const sent = suggestionsSent.get(key) || new Set();
  const skipped = suggestionsSkipped.get(key) || new Set();
  const unsent = suggestions.items.map((item, index) => index).filter(index => !sent.has(index));
  const picked = unsent.filter(index => !skipped.has(index));
  const links = [...new Set(picked.map(index => suggestions.items[index].url).filter(Boolean))];
  const label = picked.length === unsent.length ? 'Address suggestions' : `Address suggestions (${picked.length} of ${unsent.length})`;
  const { refusal, starting, blocker } = pressOf(key, { ...actions, blocker: actions.roundBlocker });
  const address = actions.canAddress && unsent.length
    ? roundButtonHtml(label, `data-chat-action="address-suggestions" data-suggestions="${esc(key)}" data-picked="${picked.join(' ')}" data-who="${esc(String(suggestions.reviewer || ''))}" data-number="${esc(String(suggestions.number || ''))}" data-pr-url="${esc(String(suggestions.prUrl || ''))}" data-links="${esc(links.join(' '))}" data-focus-key="pr:${esc(status.key)}:suggestions"`,
    { starting, blocker: blocker || (picked.length ? '' : 'Tick a suggestion to address it') }) : '';
  const toggle = `<button type="button" class="chat-pr-min" data-toggle="${esc(fold)}" data-focus-key="toggle:${esc(fold)}" aria-expanded="${open}" aria-label="${open ? 'Hide' : 'Show'} the optional suggestions">${DOWN}</button>`;
  const where = item => (item.path ? `${item.path.split('/').pop()}${item.line ? `:${item.line}` : ''}` : 'Open');
  const pick = (item, index) => (sent.has(index)
    ? '<span class="chat-pr-suggest-sent">Sent</span>'
    : actions.canAddress
      ? `<orc-checkbox class="chat-pr-suggest-pick" data-suggest-pick="${esc(key)}" data-index="${index}" data-focus-key="pr:${esc(status.key)}:pick:${index}" aria-label="Address: ${esc(item.headline)}"${skipped.has(index) ? '' : ' checked'}></orc-checkbox>`
      : '');
  const list = open ? `
      <ol class="chat-pr-suggest-list">${suggestions.items.slice(0, SHOWN).map((item, index) => `<li><span class="chat-pr-suggest-what">${esc(item.headline)}</span>${linkHtml(/^https:\/\//.test(item.url || '') ? { url: item.url, label: where(item) } : null, `pr:${status.key}:suggestion:${index}`, 'chat-pr-link chat-pr-suggest-where')}${pick(item, index)}${item.why ? `<span class="chat-pr-suggest-why">${esc(item.why)}</span>` : ''}</li>`).join('')}</ol>${count > SHOWN ? `
      <p class="chat-pr-suggest-more">${linkHtml(suggestions.url ? { url: suggestions.url, label: `and ${count - SHOWN} more` } : null, `pr:${status.key}:suggestions:more`) || esc(`and ${count - SHOWN} more`)}</p>` : ''}` : '';
  return `
    <section class="chat-pr-suggest" aria-label="Optional suggestions">
      <div class="chat-pr-suggest-head"><span class="chat-pr-suggest-title">Optional suggestions<span class="chat-pr-detail"> · ${count} · none block the merge</span></span>${address}${toggle}</div>${refusal}${list}
    </section>`;
}

// A minimized card's head keeps one dot per row, in the row's colour, and the
// most urgent state in words.
function summaryHtml(status) {
  const dots = status.rows.map(row => `<span class="chat-pr-dot" data-tone="${esc(row.tone)}"></span>`).join('');
  return `<span class="chat-pr-summary" aria-hidden="true">${dots}${status.headline ? `<span class="chat-pr-headline" data-tone="${esc(status.headline.tone)}">${esc(status.headline.text)}</span>` : ''}${status.progress ? `<span class="chat-pr-detail">${esc(status.progress)}</span>` : ''}</span>`;
}

// Minimizing the card and opening the Review row's steps slide in place from
// Chat's click handler (chat.js), after it has flipped the key in `expanded`:
// repainting would swap the HTML under the animation. Returns whether the
// toggle was one of these folds.
export function togglePrFold(toggle, expanded) {
  const key = toggle.dataset.toggle || '';
  const card = toggle.closest('.chat-row-pr-card');
  if (!card || !/^pr-(min|review):/.test(key)) return false;
  const open = key.startsWith('pr-review:') ? expanded.has(key) : !expanded.has(key);
  if (key.startsWith('pr-review:')) {
    for (const button of card.querySelectorAll(`.chat-pr-min[data-toggle="${CSS.escape(key)}"]`)) {
      button.setAttribute('aria-expanded', String(open));
      button.setAttribute('aria-label', `${open ? 'Hide' : 'Show'} the review's steps`);
    }
    slide(toggle.closest('.chat-pr-facet')?.querySelector('.chat-pr-steps-slide'), open);
    return true;
  }
  const title = card.querySelector('.chat-pr-title')?.textContent || 'the pull request';
  card.querySelector('.chat-pr-card')?.classList.toggle('is-minimized', !open);
  for (const button of card.querySelectorAll(`.chat-pr-head .chat-pr-min[data-toggle="${CSS.escape(key)}"]`)) {
    button.setAttribute('aria-expanded', String(open));
    button.setAttribute('aria-label', `${open ? 'Minimize' : 'Show'} ${title}`);
  }
  slide(card.querySelector('.chat-pr-body'), open);
  return true;
}

const SLIDE_MS = 360;
function slide(fold, open) {
  if (!fold) return;
  fold.removeAttribute('data-settled');
  fold.toggleAttribute('data-open', open);
  if (!open) return;
  // Settled once it has stopped moving; a person who asked for less motion
  // has no transition to wait for, and a timer covers the missed event.
  const settle = () => { if (fold.hasAttribute('data-open')) fold.setAttribute('data-settled', ''); };
  const timer = setTimeout(settle, SLIDE_MS);
  fold.addEventListener('transitionend', event => {
    if (event.target === fold && event.propertyName === 'grid-template-rows') { clearTimeout(timer); settle(); }
  }, { once: true });
}

// One PR's card. `canAddress` offers Address feedback, with `blocker` saying
// why it is off for people's comments and `roundBlocker` for every other
// round, and `answering` how its last press went; `expanded` holds the open
// folds, and `pr-min:<key>` in it minimizes the card to its head. The arrow is
// the keyboard's toggle; the rest of the head toggles too, for the pointer.
// `slack` ({ post, offer, draft, canAsk }) adds the Slack row and, while
// Ask for review is open, its form (chat-slack-ask.js).
export function prCardHtml(status, { expanded = new Set(), canAddress = false, blocker = '', roundBlocker = blocker, answering = null, slack = null } = {}) {
  const actions = { canAddress, blocker, roundBlocker, answering, expanded };
  const title = status.number ? `PR #${status.number}` : 'Pull request';
  const fold = `pr-history:${status.key}`;
  const open = expanded.has(fold);
  const minKey = `pr-min:${status.key}`;
  const minimized = expanded.has(minKey);
  const asking = slack?.draft && slack.offer?.state === 'ready' && !slack.post && slack.canAsk
    ? slackAskHtml(status, slack.offer, slack.draft) : '';
  const slackRow = slack ? slackRowHtml(status, { ...slack, open: Boolean(asking) }) : '';
  const said = verdict(status);
  const mark = said ? `<span class="chat-pr-verdict" data-verdict="${said.toLowerCase()}">${TICK}${said}</span>` : '';
  const label = said ? `${title}, ${said.toLowerCase()}` : title;
  const head = `<span class="chat-pr-title">${esc(title)}</span>${status.repo ? `<span class="chat-pr-repo">${esc(status.repo)}</span>` : ''}${mark}${summaryHtml(status)}`;
  return `<div class="chat-row chat-row-pr-card" data-pr="${esc(status.key)}">
  <section class="chat-pr-card${minimized ? ' is-minimized' : ''}" aria-label="${esc(label)}">
    <div class="chat-pr-head"><button type="button" class="chat-pr-head-toggle" data-toggle="${esc(minKey)}" tabindex="-1" aria-hidden="true">${head}</button>${linkHtml(status.url ? { url: status.url, label: 'View PR' } : null, `pr:${status.key}:open`, 'chat-pr-open')}<button type="button" class="chat-pr-min" data-toggle="${esc(minKey)}" data-focus-key="toggle:${esc(minKey)}" aria-expanded="${!minimized}" aria-label="${minimized ? 'Show' : 'Minimize'} ${esc(title)}">${DOWN}</button></div>
    <div class="chat-pr-slide chat-pr-body"${slideAttrs(!minimized)}><div class="chat-pr-slide-in">
    <dl class="chat-pr-facets">${status.rows.map(row => rowHtml(row, status, actions)).join('')}${slackRow}</dl>${asking}${status.comments ? commentsHtml(status, status.comments, actions) : ''}${mergeLineHtml(status)}${status.suggestions ? suggestionsHtml(status, status.suggestions, actions, expanded) : ''}${status.historyLabel ? `
    <button type="button" class="chat-pr-fold chat-toggle" data-toggle="${esc(fold)}" data-focus-key="toggle:${esc(fold)}" aria-expanded="${open}"><span class="chat-pr-fold-label">${esc(status.historyLabel)}</span><span class="chat-pr-fold-chevron" aria-hidden="true">${DOWN}</span></button>${open ? historyHtml(status, actions) : ''}` : ''}
    </div></div>
  </section>
</div>`;
}
