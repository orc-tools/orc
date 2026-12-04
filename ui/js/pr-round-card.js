import { esc } from './core.js';
import { rememberReviewCard, roundCards } from './pr-review-card.js';
import { prPushButton, prPushPending, prRepliesPending, reviewRequestName, shotsStaleText } from './run-presentation.js';
import { pushPick, pushSplitHtml } from './push-split.js';

// A PR feedback round finishes in Chat. Once the agent has acted on the
// user's answers (skills/orc-pr, "PR feedback round"), this card sums the
// round up in two rows (how many comments, a count per outcome, who left
// them) and holds the round's one GitHub write: Push comments & commits (or
// Push commits, when Settings say so), with every choice in its arrow's menu
// to pick before pressing it. Once the push lands the card goes, and the conversation keeps what
// went as Orc's own line (chat-push-events.js).
// The threads and their replies, editable until they post, live in the PR
// comments tab, which the card links to rather than repeating.
// The card shares the chat's question slot (#answer-card) with Answer mode's
// invitation, which never shows at the same time: a round asks first, then
// acts, then waits here.

const REPLIES_FILE = 'pr-replies.json';
const PR_COMMENTS = 'pr-comments.html';
const STATUS = {
  fixed: { label: 'Fixed', tone: 'ok' },
  left: { label: 'Left as is', tone: 'warn' },
  'follow-up': { label: 'Follow-up run', tone: 'info' },
  decision: { label: 'Needs your decision', tone: 'warn' },
};

// The round waits at its gate for the click. While the agent is still writing
// the round (running before it opens the gate) there is nothing to click yet;
// once the click sent the push, the card stays to show it under way.
export function prRoundCardPending(run) {
  const meta = run?.meta;
  if (!meta || !(run.files || []).some(file => file.path === REPLIES_FILE)) return false;
  const entry = roundCards.get(run.id);
  if (entry?.pushing) return true;
  // Pushed with its replies: Chat's Pushed line takes over at once, before the
  // refreshed run says so.
  if (entry?.landed && entry.landed === (meta.prFeedback?.commit ?? null)) return false;
  return (prPushPending(meta) || prRepliesPending(meta))
    && (meta.status === 'awaiting-gate' || (meta.status === 'running' && !!entry?.sent));
}

// Chat sends the click's request and reports it here, so the button reads
// Pushing… (dimmed, ignoring clicks) while it is out, and the card goes once
// it lands. `state` is 'sending', then 'done' or 'failed'; `postReplies` and
// `requestReview` say what the click asked for when a menu pick overrode
// Settings.
export function notePrRoundPush(run, state, { postReplies: picked, requestReview } = {}) {
  const entry = roundCards.get(run.id);
  if (!entry) return;
  if (state === 'sending') {
    const { action, postReplies: byDefault, requestReview: reviewByDefault } = actionFor(run);
    const postReplies = picked ?? byDefault;
    const threads = entry.round?.threads || [];
    entry.pushing = { action, postReplies, requestReview: requestReview ?? reviewByDefault,
      commit: run.meta.prFeedback?.commit ?? null,
      short: entry.round?.commit || String(run.meta.prFeedback?.commit || '').slice(0, 7),
      replies: postReplies ? threads.filter(thread => thread.reply && !thread.reply.posted).length : 0 };
  } else {
    // Push commits leaves the replies for Push comments, so that card comes back.
    if (state === 'done' && entry.pushing?.postReplies) entry.landed = entry.pushing.commit;
    entry.pushing = null;
  }
  entry.repaint?.();
}

// Redraws `runId`'s card, if it shows, after a pick from its push menu.
export function repaintPrRoundCard(runId) {
  roundCards.get(runId)?.repaint?.();
}

function roundKey(run) {
  const feedback = run.meta.prFeedback || {};
  const file = (run.files || []).find(item => item.path === REPLIES_FILE);
  return JSON.stringify([run.id, feedback.round ?? null, feedback.commit ?? null, feedback.state,
    feedback.repliesPostedAt ?? null, file?.size ?? null, file?.mtime ?? null]);
}

async function fetchRound(runId) {
  const response = await fetch(`/api/runs/${encodeURIComponent(runId)}/pr-round`, { cache: 'no-store' });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'Could not load the review round.');
  return body;
}

// Paints the card into `host`, fetching the round when it changed. `isCurrent`
// says whether the host still belongs to this run once the fetch returns.
export function syncPrRoundCard(host, run, isCurrent) {
  const key = roundKey(run);
  let entry = roundCards.get(run.id);
  if (!entry || entry.key !== key) {
    const previous = entry;
    // A refetch of the same round (a status flip, a saved reply) keeps the
    // click already sent.
    const same = previous && JSON.parse(previous.key)[1] === (run.meta.prFeedback?.round ?? null);
    entry = { key, round: same ? previous.round : null, error: '', sent: same && previous.sent,
      pushing: same ? previous.pushing : null, landed: same ? previous.landed : null };
    fetchRound(run.id).then(round => { entry.round = round; entry.error = ''; }, error => { if (!entry.round) entry.error = error.message; })
      .then(() => { if (entry.isCurrent() && roundCards.get(run.id) === entry) paint(host, run, entry); });
  }
  rememberReviewCard(roundCards, run.id, entry);
  entry.isCurrent = isCurrent;
  entry.repaint = () => { if (entry.isCurrent() && roundCards.get(run.id) === entry) paint(host, run, entry); };
  paint(host, run, entry);
}

// What the card's button does for `run`, following the choice picked from
// its arrow's menu (push-split.js) or else the Settings default.
function actionFor(run) {
  const meta = run.meta;
  if (prPushPending(meta)) {
    const choice = pushPick(run.id);
    const { label, postReplies, requestReview, choosable } = prPushButton(meta, choice);
    return { action: 'push', label, postReplies, requestReview, choosable, choice };
  }
  return { action: 'post-replies', label: 'Push comments', postReplies: true };
}

function repliesText(count) {
  return count === 1 ? 'the reply' : `${count === 2 ? 'both' : `all ${count}`} replies`;
}

// The foot while the click's request is out, and once it has landed.
function progressFoot(entry) {
  const { action, short, replies, requestReview } = entry.pushing;
  const commit = short ? `<code>${esc(short)}</code>` : 'the fixes';
  const say = action === 'push'
    ? `Pushing ${commit}${replies ? ` and posting ${repliesText(replies)}` : ''}${requestReview ? `, then asking ${esc(reviewRequestName())}` : ''}`
    : `Posting ${repliesText(replies)}`;
  return `<orc-button variant="primary" size="compact" disabled><span class="status-spinner" aria-hidden="true"></span>${action === 'push' ? 'Pushing…' : 'Posting…'}</orc-button><span role="status">${say}</span>`;
}

function authorsText(threads) {
  const names = [...new Set(threads.map(thread => thread.author).filter(Boolean))];
  if (!names.length) return '';
  return `from ${names.length > 2 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : names.join(' and ')}`;
}

// One chip per outcome, in STATUS order: "5 fixed", "2 left as is".
function outcomeChips(threads) {
  return Object.entries(STATUS).map(([key, status]) => {
    const count = threads.filter(thread => thread.status === key).length;
    return count ? `<span class="prr-chip" data-tone="${status.tone}">${count} ${status.label.toLowerCase()}</span>` : '';
  }).join('');
}

function commentsText(count) {
  return count === 1 ? '1 review comment' : `${count} review comments`;
}

// Pushes what follows it to the right while the row fits on one line. When it
// does not, the gap stays at the end of the first line and what follows wraps
// to the start of the next, instead of a stray right-aligned line of its own.
const WRAP_GAP = '<span class="prr-wrap-gap" aria-hidden="true"></span>';

function threadsLink(run, label) {
  return `<a class="prr-link prr-threads" href="#${esc(run.id)}/${PR_COMMENTS}">${label}</a>`;
}

function cardHtml(run, entry) {
  const meta = run.meta;
  const round = entry.round;
  const threads = round?.threads || [];
  const count = threads.length;
  const { action, label, postReplies, requestReview, choosable, choice } = actionFor(run);
  const pushing = meta.status === 'running' && entry.sent;
  const replies = threads.filter(thread => thread.reply && !thread.reply.posted).length;
  const heading = count ? `${commentsText(count)} ready to ${action === 'push' ? 'push' : 'answer'}` : 'Review fixes ready to push';
  const commit = round?.commit || String(meta.prFeedback?.commit || '').slice(0, 7);
  const detail = action === 'push'
    ? `Pushes ${commit ? `<code>${esc(commit)}</code>` : 'the fixes'}${replies && postReplies ? `${requestReview ? ',' : ' and'} posts ${repliesText(replies)}` : replies ? `; ${replies === 1 ? 'the reply waits' : 'the replies wait'} for Push comments` : ''}${requestReview ? `${replies && postReplies ? ',' : ' and'} asks ${esc(reviewRequestName())}` : ''}`
    : `Posts ${replies === 1 ? 'the reply' : `${replies} replies`} still waiting`;
  const who = authorsText(threads);
  // The round should have retaken them; a capture that failed says so here.
  const stale = shotsStaleText(meta);
  return `<div class="prr" role="region" aria-label="Review comments">
    <div class="prr-top"><span class="prr-dot" aria-hidden="true"></span><div class="prr-head"><strong>${heading}</strong>${outcomeChips(threads)}${who ? `${WRAP_GAP}<span class="prr-who">${esc(who)}</span>` : ''}</div></div>
    ${!count && entry.error ? `<p class="prr-note">${esc(entry.error)} The PR comments tab has the details.</p>` : ''}
    ${stale ? `<p class="prr-note">${esc(stale)} The push keeps the PR's old ones until they are retaken.</p>` : ''}
    <div class="prr-foot">${entry.pushing ? progressFoot(entry)
      : `${action === 'push' && choosable && !pushing ? pushSplitHtml({ label, choice })
        : `<orc-button variant="primary" size="compact" data-chat-action="${action}"${pushing ? ' disabled' : ''}>${pushing ? (action === 'push' ? 'Pushing…' : 'Posting…') : label}</orc-button>`}<span>${detail}</span>`}${WRAP_GAP}${threadsLink(run, replies ? 'Read or edit replies in PR comments' : 'Read the threads in PR comments')}</div>
  </div>`;
}

function paint(host, run, entry) {
  const signature = JSON.stringify([entry.key, !!entry.round, entry.error, globalThis.ORC_PR_PUSH_ACTION ?? null,
    pushPick(run.id) ?? null, run.meta.status, entry.sent, entry.pushing, entry.landed, shotsStaleText(run.meta)]);
  if (host.dataset.signature === signature && !host.hidden) return;
  host.dataset.signature = signature;
  const scroller = host.closest('.chat-scroll');
  const following = scroller && !scroller._chatFollowEnd && scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 80;
  host.hidden = (!entry.round && !entry.error) || !prRoundCardPending(run);
  host.innerHTML = host.hidden ? '' : cardHtml(run, entry);
  if (scroller?._chatFollowEnd) scroller._chatFollowEnd();
  else if (following) scroller.scrollTop = scroller.scrollHeight;
  host.querySelectorAll('.prr-foot [data-chat-action]:not([data-chat-action^="push-"])').forEach(button => {
    // Chat's own handler sends the push; the card only notes that it went.
    button.addEventListener('click', () => { entry.sent = true; }, { capture: true });
  });
}
