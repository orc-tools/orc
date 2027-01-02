import { EDIT_ICON, EXTERNAL_ICON, announce, esc } from './core.js';
import { failureText } from './dom-text.js';
import { replyEditorHtml, wireReplyEditor } from './pr-review-card.js';
import { PR_COMMENTS_TAB, rememberReviewCard, roundCards, prRoundCardPending, registerPrRoundPush } from './pr-review-state.js';
export { prRoundCardPending, repaintPrRoundCard } from './pr-review-state.js';
import { agentWorking, prPushButton, prPushPending, reviewRequestName, shotsStaleText } from './run-presentation.js';
import { pushPick, pushSplitHtml } from './push-split.js';
import { cardOpen, flipCardPreference, foldButtonHtml, slideAttrs, wireCardFold } from './chat-card.js';
import { commentBodyHtml, commentHunkHtml, commentPlace } from './review-comment.js';

// A PR feedback round finishes in Chat. Once the agent has acted on the
// user's answers (skills/orc-pr, "PR feedback round"), this card counts the
// round's outcomes, keeps one row per comment that opens in place to the
// comment, its code and the reply (with Edit and Skip, until it posts), and
// holds the round's one GitHub write: Push comments & commits (or
// Push commits, when Settings say so), with every choice in its arrow's menu
// to pick before pressing it. Once the push lands the card goes, and the conversation keeps what
// went as Orc's own line (chat-pr-card.js). With another run open, a pop-up
// brings the same button there (review-prompts.js).
// The PR comments tab shows the same threads, and posts one reply alone.
// The card shares the chat's question slot (#answer-card) with Answer mode's
// invitation, which never shows at the same time: a round asks first, then
// acts, then waits here.

const REPLIES_FILE = 'pr-replies.json';
const STATUS = {
  fixed: { label: 'Fixed', tone: 'ok' },
  left: { label: 'Left as is', tone: 'warn' },
  'follow-up': { label: 'Follow-up run', tone: 'info' },
  decision: { label: 'Needs your decision', tone: 'warn' },
};

// Chat sends the click's request (chat.js, sendRound) and reports it here, so
// the button reads Pushing… (dimmed, ignoring clicks) while it is out, and the
// card goes once it lands. `state` is 'sending', then 'done', 'asked' when the
// agent has been asked to push it, or 'failed' with `error`, which the card
// shows; `postReplies` and `requestReview` say what the click asked for when a
// menu pick overrode Settings.
export function notePrRoundPush(run, state, { postReplies: picked, requestReview, error = '' } = {}) {
  const entry = roundCards.get(run.id) || roundEntry(run);
  entry.sent = state === 'sending' || state === 'asked';
  entry.refused = error;
  if (state === 'sending') {
    const { action, postReplies: byDefault, requestReview: reviewByDefault } = actionFor(run);
    const postReplies = picked ?? byDefault;
    entry.pushing = { action, postReplies, requestReview: requestReview ?? reviewByDefault,
      commit: run.meta.prFeedback?.commit ?? null,
      short: shortCommit(run, entry), replies: postReplies ? unposted(entry) : 0, skipped: skippedReplies(entry) };
  } else {
    // Push commits leaves the replies for Push comments, so that card comes back.
    if (state === 'done' && entry.pushing?.postReplies) entry.landed = entry.pushing.commit;
    entry.pushing = null;
    // Why it was refused is under the heading, so a minimized card opens to say it.
    if (error && !cardOpen(foldKey(run))) flipCardPreference(foldKey(run), 'minimized');
  }
  entry.repaint?.();
}
registerPrRoundPush(notePrRoundPush, saveEdits);

function roundKey(run) {
  const feedback = run.meta.prFeedback || {};
  const file = (run.files || []).find(item => item.path === REPLIES_FILE);
  return JSON.stringify([run.id, feedback.round ?? null, feedback.commit ?? null, feedback.state,
    feedback.repliesPostedAt ?? null, file?.size ?? null, file?.mtime ?? null,
    // A reply posted from the tab leaves one fewer waiting here. Its record
    // can take the place of an earlier round's with the same card number.
    Object.values(feedback.replies || {}).map(reply => reply?.id ?? null)]);
}

async function fetchRound(runId) {
  const response = await fetch(`/api/runs/${encodeURIComponent(runId)}/pr-round`, { cache: 'no-store' });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'Could not load the review round.');
  return body;
}

// The round as the card and its pop-up both know it: what the agent did and
// how the last press went. Read again when it changed; `read` settles once
// that is in. A changed round shows its last read until then, and `fresh` says
// the new read landed, so the card paints again.
export function roundEntry(run) {
  const key = roundKey(run);
  let entry = roundCards.get(run.id);
  if (!entry || entry.key !== key) {
    const previous = entry;
    // A refetch of the same round (a status flip, a saved reply) keeps the
    // click already sent, and why it was refused until there are new fixes.
    const [, round, commit] = previous ? JSON.parse(previous.key) : [];
    const same = previous && round === (run.meta.prFeedback?.round ?? null);
    const next = entry = { key, round: same ? previous.round : null, error: '', sent: same && previous.sent,
      pushing: same ? previous.pushing : null, landed: same ? previous.landed : null,
      // What the reader opened and is writing outlives each new read of the round.
      view: same ? previous.view : { open: null, edits: new Map(), saves: new Map(), errors: new Map(), focus: null },
      refused: same && commit === (run.meta.prFeedback?.commit ?? null) ? previous.refused : '' };
    next.read = fetchRound(run.id).then(round => { next.round = round; next.fresh = true; next.error = ''; }, error => { if (!next.round) next.error = failureText(error.message); })
      .then(() => { if (roundCards.get(run.id) === next) next.repaint?.(); });
  }
  rememberReviewCard(roundCards, run.id, entry);
  return entry;
}

// Paints the card into `host`. `isCurrent` says whether the host still belongs
// to this run by the time the round has been read.
export function syncPrRoundCard(host, run, isCurrent) {
  const entry = roundEntry(run);
  entry.repaint = () => { if (isCurrent() && roundCards.get(run.id) === entry) paint(host, run, entry); };
  paint(host, run, entry);
}

// What the card's button does for `run`, following the choice picked from
// its arrow's menu (push-split.js) or else the Settings default.
function actionFor(run) {
  const meta = run.meta;
  if (prPushPending(meta)) {
    const choice = pushPick(run);
    const { label, postReplies, requestReview, choosable } = prPushButton(meta, choice);
    return { action: 'push', label, postReplies, requestReview, choosable, choice };
  }
  return { action: 'post-replies', label: 'Push comments', postReplies: true };
}

// `skipped` replies stay behind, so the others are not "both" or "all" of them.
function repliesText(count, skipped = 0) {
  if (count === 1) return skipped ? '1 reply' : 'the reply';
  return skipped ? `${count} replies` : `${count === 2 ? 'both' : `all ${count}`} replies`;
}

const repliesWhere = (entry, test) => (entry.round?.threads || []).filter(thread => thread.reply && test(thread.reply)).length;
const unposted = entry => repliesWhere(entry, reply => !reply.posted && !reply.skipped);
const skippedReplies = entry => repliesWhere(entry, reply => reply.skipped);
const shortCommit = (run, entry) => entry.round?.commit || String(run.meta.prFeedback?.commit || '').slice(0, 7);

const skippedText = count => (count ? `; ${count} skipped` : '');

// What pressing Push does, before it is pressed: "Pushes 5f1e0c9, posts both
// replies and asks Zerohands".
export function pushText(run, entry) {
  const { postReplies, requestReview } = actionFor(run);
  const replies = unposted(entry), skipped = skippedReplies(entry);
  const parts = [`Pushes ${shortCommit(run, entry) || 'the fixes'}`,
    replies && postReplies ? `posts ${repliesText(replies, skipped)}` : '',
    requestReview ? `asks ${reviewRequestName()}` : ''].filter(Boolean);
  const said = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0];
  return `${said}${replies && !postReplies ? `; ${replies === 1 ? 'the reply waits' : 'the replies wait'} for Push comments` : ''}${skippedText(skipped)}`;
}

// What the round did with its comments: "1 fixed, 1 left as is".
export const outcomesText = threads => outcomes(threads).map(({ count, label }) => `${count} ${label.toLowerCase()}`).join(', ');

// The foot while the click's request is out, and once it has landed.
function progressFoot(entry) {
  const { action, short, replies, skipped, requestReview } = entry.pushing;
  const commit = short ? `<code>${esc(short)}</code>` : 'the fixes';
  const say = action === 'push'
    ? `Pushing ${commit}${replies ? ` and posting ${repliesText(replies, skipped)}` : ''}${requestReview ? `, then asking ${esc(reviewRequestName())}` : ''}`
    : `Posting ${repliesText(replies, skipped)}`;
  return `<orc-button variant="primary" size="compact" disabled><span class="status-spinner" aria-hidden="true"></span>${action === 'push' ? 'Pushing…' : 'Posting…'}</orc-button><span role="status">${say}</span>`;
}

function authorsText(threads) {
  const names = [...new Set(threads.map(thread => thread.author).filter(Boolean))];
  if (!names.length) return '';
  return `from ${names.length > 2 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : names.join(' and ')}`;
}

// How many comments ended each way, in STATUS order.
const outcomes = threads => Object.entries(STATUS)
  .map(([key, status]) => ({ ...status, count: threads.filter(thread => thread.status === key).length }))
  .filter(({ count }) => count);

// One chip per outcome: "5 fixed", "2 left as is".
const outcomeChips = threads => outcomes(threads)
  .map(({ count, label, tone }) => `<span class="prr-chip" data-tone="${tone}">${count} ${label.toLowerCase()}</span>`).join('');

function commentsText(count) {
  return count === 1 ? '1 review comment' : `${count} review comments`;
}

// Pushes what follows it to the right while the row fits on one line. When it
// does not, the gap stays at the end of the first line and what follows wraps
// to the start of the next, instead of a stray right-aligned line of its own.
const WRAP_GAP = '<span class="prr-wrap-gap" aria-hidden="true"></span>';

// The card folds to its heading, kept across a reload. A new round opens again.
const foldKey = run => `orc-round-card:${run.id}:${run.meta.prFeedback?.round ?? ''}`;

// The comments the reader has open, kept across a reload. A round starts with
// its first one open.
const openKey = run => `orc-round-comments:${run.id}:${run.meta.prFeedback?.round ?? ''}`;
function openComments(run, entry) {
  if (!entry.view.open) {
    let saved;
    try { saved = JSON.parse(localStorage.getItem(openKey(run))); } catch { /* the default stands */ }
    entry.view.open = new Set(Array.isArray(saved) ? saved : entry.round.threads.slice(0, 1).map(thread => thread.card));
  }
  return entry.view.open;
}
function keepOpen(run, entry, card, open) {
  const cards = openComments(run, entry);
  if (open) cards.add(card);
  else cards.delete(card);
  try { localStorage.setItem(openKey(run), JSON.stringify([...cards])); } catch { /* private mode: until a reload */ }
}

// Saves one reply's words or its skip, as the PR comments tab does. The round
// can be read again meanwhile, so the answer goes onto whichever read is
// current. Resolves to why it was refused, or ''.
async function sendReply(run, change) {
  try {
    const response = await fetch(`/runs/${encodeURIComponent(run.id)}/pr-replies`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(change),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) return body.error || 'Could not save the reply.';
    const thread = roundCards.get(run.id)?.round?.threads.find(item => item.card === change.card);
    if (thread && body.reply) thread.reply = body.reply;
    return '';
  } catch {
    return 'Orc did not answer. Try again.';
  }
}

// One save per reply at a time: `change` waits for the one before it.
function saveReply(run, view, change) {
  const { card } = change;
  const save = (view.saves.get(card) || Promise.resolve()).then(() => sendReply(run, change))
    .finally(() => { if (view.saves.get(card) === save) view.saves.delete(card); });
  view.saves.set(card, save);
  roundCards.get(run.id)?.repaint?.();
  return save;
}

// Closes the box once its words are saved; refused, it stays with the reason.
// `focusAfter` is what takes the focus from the closed box.
async function saveEdit(run, view, thread, focusAfter = null) {
  const edit = view.edits.get(thread.card);
  edit.error = '';
  const text = edit.text;
  const error = text.trim() === thread.reply.body ? '' : await saveReply(run, view, { card: thread.card, body: text });
  edit.error = error;
  if (!error && edit.text === text) {
    view.edits.delete(thread.card);
    if (focusAfter) view.focus = focusAfter;
  }
  roundCards.get(run.id)?.repaint?.();
  return error;
}

async function toggleSkip(run, view, thread) {
  const { card } = thread;
  const skipped = !thread.reply.skipped;
  view.errors.delete(card);
  const error = await saveReply(run, view, { card, skipped });
  if (error) view.errors.set(card, error);
  else announce(skipped ? 'Reply skipped. It won’t post.' : 'The reply will post.');
  roundCards.get(run.id)?.repaint?.();
}

async function saveEdits(run) {
  const entry = roundCards.get(run.id);
  if (!entry?.round) return '';
  const { view } = entry;
  // A save already on its way counts too: a skip that fails would post its
  // reply. Words that failed are still in their box, and are tried again below.
  const refused = await Promise.all([...view.saves].map(async ([card, save]) => {
    const error = await save;
    return view.edits.has(card) ? '' : error;
  }));
  const unsaved = refused.find(Boolean);
  if (unsaved) return `Nothing was sent, because a change to a reply did not save: ${unsaved}`;
  const errors = await Promise.all(entry.round.threads
    .filter(thread => view.edits.has(thread.card) && thread.reply?.editable)
    .map(thread => saveEdit(run, view, thread)));
  const error = errors.find(Boolean);
  return error ? `Nothing was sent, because a reply you were editing did not save: ${error}` : '';
}

const githubLink = (url, label) => (url
  ? `<a class="prr-link prr-github" href="${esc(url)}" target="_blank" rel="noopener noreferrer" aria-label="${label}">GitHub${EXTERNAL_ICON}</a>` : '');

function replyHtml(thread, entry, locked) {
  const { card, reply } = thread;
  if (!reply) return '';
  const { view } = entry;
  const saving = view.saves.has(card);
  const edit = view.edits.get(card);
  const name = `<span class="prr-reply-name">Your reply</span>`;
  if (edit && reply.editable && !locked) {
    return replyEditorHtml(card, 'Your reply', edit.text, { saving, saveError: edit.error }, 'Save', null, `prr-edit-${card}`);
  }
  const press = (action, label, icon = '') => `<button type="button" class="prr-reply-press" data-round-${action} data-round-key="${action}:${esc(card)}"${saving ? ' disabled' : ''}>${icon}${label}</button>`;
  const presses = reply.posted ? githubLink(reply.postedUrl, 'View your reply on GitHub')
    : !reply.editable || locked ? ''
      : press('edit', 'Edit', EDIT_ICON) + (reply.skippable ? press('skip', reply.skipped ? 'Undo skip' : 'Skip') : '');
  const state = reply.posted ? '<span class="prr-chip" data-tone="ok">Posted</span>' : reply.skipped ? '<span class="prr-chip">Skipped</span>' : '';
  const error = view.errors.get(card);
  return `<div class="prr-answer${reply.skipped ? ' is-skipped' : ''}"><div class="prr-answer-head">${name}${state}<span class="prr-answer-presses">${presses}</span></div>
      <div class="chat-pr-comment-body">${commentBodyHtml(reply.body)}</div>
      ${error ? `<p class="prr-save-error" role="alert">${esc(error)}</p>` : ''}</div>`;
}

// A comment's words on one line, for its closed row.
function oneLine(markdown) {
  const box = document.createElement('template');
  box.innerHTML = commentBodyHtml(markdown);
  return box.content.textContent.replace(/\s+/g, ' ').trim();
}

function commentHtml(thread, entry, open, locked) {
  const { card, header, author, comment, status, verdict, reply } = thread;
  const place = commentPlace(thread);
  const said = `<span class="prr-comment-start">${header ? ' · ' : ''}${esc(oneLine(comment))}</span>`;
  const { label, tone } = STATUS[status] || {};
  const hunk = commentHunkHtml(String(thread.diffHunk || '').replace(/^@@.*(?:\n|$)/, ''), 'chat-pr-hunk');
  // The reply already says what was done, unless there is none or it is not settled.
  const did = verdict && (!reply || ['follow-up', 'decision'].includes(status));
  return `<li><orc-accordion class="prr-comment${header ? ' has-title' : ''}" data-card="${esc(card)}" data-round-key="row:${esc(card)}"${open ? ' open' : ''}>
      <span class="prr-comment-row" slot="summary"><span class="prr-comment-status">${label ? `<span class="prr-chip" data-tone="${tone}">${label}</span>` : ''}</span><span class="prr-comment-text">${header ? `<strong>${esc(header)}</strong>` : ''}${said}</span>${place ? `<code class="prr-at" title="${esc(thread.path)}">${esc(place)}</code>` : ''}</span>
      <div class="prr-comment-open">
        <div class="prr-comment-said"><div class="prr-comment-by"><strong>${esc(author || 'Reviewer')}</strong>${githubLink(thread.url, 'View the comment on GitHub')}</div>
          <div class="chat-pr-comment-body">${commentBodyHtml(comment)}</div></div>
        ${hunk ? `<div><p class="prr-comment-cap">The code they commented on</p>${hunk}</div>` : ''}
        ${did ? `<div class="chat-pr-comment-body">${commentBodyHtml(verdict)}</div>` : ''}
        ${replyHtml(thread, entry, locked)}
      </div>
    </orc-accordion></li>`;
}

function commentsHtml(run, entry, locked) {
  const threads = entry.round?.threads || [];
  if (!threads.length) return '';
  const open = openComments(run, entry);
  return `<ul class="prr-comments" aria-label="Comments">${threads.map(thread => commentHtml(thread, entry, open.has(thread.card), locked)).join('')}</ul>`;
}

function wireComments(host, run, entry) {
  const { view } = entry;
  const repaint = () => roundCards.get(run.id)?.repaint?.();
  for (const row of host.querySelectorAll('.prr-comment')) {
    const { card } = row.dataset;
    const thread = entry.round.threads.find(item => item.card === card);
    row.addEventListener('toggle', () => keepOpen(run, entry, card, row.open));
    row.querySelector('[data-round-edit]')?.addEventListener('click', () => {
      view.edits.set(card, { text: thread.reply.body, error: '' });
      view.errors.delete(card);
      view.focus = `box:${card}`;
      repaint();
    });
    row.querySelector('[data-round-skip]')?.addEventListener('click', () => {
      view.focus = `skip:${card}`;
      toggleSkip(run, view, thread);
    });
    const box = row.querySelector('textarea');
    if (!box) continue;
    const edit = view.edits.get(card);
    const close = () => {
      view.edits.delete(card);
      view.focus = `edit:${card}`;
      repaint();
    };
    box.dataset.roundKey = `box:${card}`;
    box.readOnly = view.saves.has(card);
    box.addEventListener('input', () => { edit.text = box.value; });
    box.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return;
      event.preventDefault();
      event.stopPropagation();
      close();
    });
    row.querySelector('[data-prr-cancel]').onclick = close;
    wireReplyEditor(row, () => {
      if (view.saves.has(card)) return;
      view.focus = `box:${card}`;
      saveEdit(run, view, thread, `edit:${card}`);
    });
  }
}

// What holds the focus on the card, by its data-round-key, and the caret in a
// reply's box, to put back once the card is drawn again.
function focusIn(host) {
  const active = document.activeElement;
  if (!active?.dataset?.roundKey || !host.contains(active)) return null;
  return { key: active.dataset.roundKey, caret: active.matches('textarea') ? [active.selectionStart, active.selectionEnd] : null };
}
function putFocusBack(host, view, held) {
  // The reader has moved on, to the message box say, so the focus stays there.
  const active = document.activeElement;
  if (active && !active.contains(host) && !host.contains(active)) {
    view.focus = null;
    return;
  }
  const key = view.focus || held?.key;
  const target = key && host.querySelector(`[data-round-key="${CSS.escape(key)}"]`);
  if (!target || target.disabled) return;
  view.focus = null;
  target.focus({ preventScroll: true });
  if (!target.matches('textarea')) return;
  const end = target.value.length;
  target.setSelectionRange(...(held?.caret && held.key === key ? held.caret : [end, end]));
}

function threadsLink(run, label) {
  return `<a class="prr-link prr-threads" href="#${esc(run.id)}/${PR_COMMENTS_TAB}">${label}</a>`;
}

// The agent was asked to push this round and is at work on it.
const pushAsked = (run, entry) => entry.sent && (run.meta.status === 'running' || agentWorking(run.meta));

function cardHtml(run, entry) {
  const meta = run.meta;
  const round = entry.round;
  const threads = round?.threads || [];
  const count = threads.length;
  const { action, label, choosable, choice } = actionFor(run);
  const pushing = pushAsked(run, entry);
  const replies = unposted(entry), skipped = skippedReplies(entry);
  const heading = count ? `${commentsText(count)} ready to ${action === 'push' ? 'push' : 'answer'}` : 'Review fixes ready to push';
  const commit = esc(shortCommit(run, entry));
  const push = esc(pushText(run, entry));
  const detail = action !== 'push' ? `Posts ${replies === 1 ? 'the reply' : `${replies} replies`} still waiting${skippedText(skipped)}`
    : commit ? push.replace(commit, `<code>${commit}</code>`) : push;
  const who = authorsText(threads);
  // The round should have retaken them; a capture that failed says so here.
  const stale = shotsStaleText(meta);
  const open = cardOpen(foldKey(run));
  return `<div class="prr${open ? '' : ' is-minimized'}" role="region" aria-label="Review comments">
    <div class="prr-top"><span class="prr-dot" aria-hidden="true"></span><div class="prr-head"><strong>${heading}</strong>${outcomeChips(threads)}${who ? `${WRAP_GAP}<span class="prr-who">${esc(who)}</span>` : ''}</div>${foldButtonHtml(open, ' data-round-key="fold"')}</div>
    <div class="chat-pr-slide"${slideAttrs(open)}><div class="chat-pr-slide-in">
    ${commentsHtml(run, entry, pushing || !!entry.pushing)}
    ${!count && entry.error ? `<p class="prr-note">${esc(entry.error)} The PR comments tab has the details.</p>` : ''}
    ${stale ? `<p class="prr-note">${esc(stale)} The push keeps the PR's old ones until they are retaken.</p>` : ''}
    ${entry.refused ? `<p class="prr-post-error" role="alert">${esc(entry.refused)}</p>` : ''}
    <div class="prr-foot">${entry.pushing ? progressFoot(entry)
      : `${action === 'push' && choosable && !pushing ? pushSplitHtml({ label, choice })
        : `<orc-button variant="primary" size="compact" data-chat-action="${action}"${pushing ? ' disabled' : ''}>${pushing ? (action === 'push' ? 'Pushing…' : 'Posting…') : label}</orc-button>`}<span>${detail}</span>`}${action !== 'push' && replies > 1 ? WRAP_GAP + threadsLink(run, 'Post them one at a time in PR comments')
        : count ? '' : WRAP_GAP + threadsLink(run, 'Read the threads in PR comments')}</div>
    </div></div>
  </div>`;
}

function paint(host, run, entry) {
  const signature = JSON.stringify([entry.key, !!entry.round, !!entry.fresh, entry.error, globalThis.ORC_PR_PUSH_ACTION ?? null,
    pushPick(run) ?? null, run.meta.status, pushAsked(run, entry), entry.pushing, entry.landed, entry.refused, shotsStaleText(run.meta),
    entry.round?.threads.map(({ card, reply }) => [reply, entry.view.edits.get(card)?.error, entry.view.saves.has(card), entry.view.errors.get(card)])]);
  if (host.dataset.signature === signature && !host.hidden) return;
  host.dataset.signature = signature;
  const scroller = host.closest('.chat-scroll');
  const following = scroller && !scroller._chatFollowEnd && scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 80;
  host.hidden = (!entry.round && !entry.error) || !prRoundCardPending(run);
  const held = focusIn(host);
  host.innerHTML = host.hidden ? '' : cardHtml(run, entry);
  if (!host.hidden) wireCardFold(host.querySelector('.prr'), foldKey(run));
  if (!host.hidden && entry.round) {
    wireComments(host, run, entry);
    putFocusBack(host, entry.view, held);
  }
  if (scroller?._chatFollowEnd) scroller._chatFollowEnd();
  else if (following) scroller.scrollTop = scroller.scrollHeight;
}
