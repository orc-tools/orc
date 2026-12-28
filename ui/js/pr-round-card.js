import { esc } from './core.js';
import { PR_COMMENTS_TAB, rememberReviewCard, roundCards, prRoundCardPending, registerPrRoundPush } from './pr-review-state.js';
export { prRoundCardPending, repaintPrRoundCard } from './pr-review-state.js';
import { agentWorking, prPushButton, prPushPending, reviewRequestName, shotsStaleText } from './run-presentation.js';
import { pushPick, pushSplitHtml } from './push-split.js';

// A PR feedback round finishes in Chat. Once the agent has acted on the
// user's answers (skills/orc-pr, "PR feedback round"), this card sums the
// round up in two rows (how many comments, a count per outcome, who left
// them) and holds the round's one GitHub write: Push comments & commits (or
// Push commits, when Settings say so), with every choice in its arrow's menu
// to pick before pressing it. Once the push lands the card goes, and the conversation keeps what
// went as Orc's own line (chat-pr-card.js). With another run open, a pop-up
// brings the same button there (review-prompts.js).
// The threads and their replies, editable until they post, live in the PR
// comments tab, which the card links to rather than repeating.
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
      short: shortCommit(run, entry), replies: postReplies ? unposted(entry) : 0 };
  } else {
    // Push commits leaves the replies for Push comments, so that card comes back.
    if (state === 'done' && entry.pushing?.postReplies) entry.landed = entry.pushing.commit;
    entry.pushing = null;
  }
  entry.repaint?.();
}
registerPrRoundPush(notePrRoundPush);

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
      refused: same && commit === (run.meta.prFeedback?.commit ?? null) ? previous.refused : '' };
    next.read = fetchRound(run.id).then(round => { next.round = round; next.fresh = true; next.error = ''; }, error => { if (!next.round) next.error = error.message; })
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

function repliesText(count) {
  return count === 1 ? 'the reply' : `${count === 2 ? 'both' : `all ${count}`} replies`;
}

const unposted = entry => (entry.round?.threads || []).filter(thread => thread.reply && !thread.reply.posted).length;
const shortCommit = (run, entry) => entry.round?.commit || String(run.meta.prFeedback?.commit || '').slice(0, 7);

// What pressing Push does, before it is pressed: "Pushes 5f1e0c9, posts both
// replies and asks Zerohands".
export function pushText(run, entry) {
  const { postReplies, requestReview } = actionFor(run);
  const replies = unposted(entry);
  const parts = [`Pushes ${shortCommit(run, entry) || 'the fixes'}`,
    replies && postReplies ? `posts ${repliesText(replies)}` : '',
    requestReview ? `asks ${reviewRequestName()}` : ''].filter(Boolean);
  const said = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0];
  return `${said}${replies && !postReplies ? `; ${replies === 1 ? 'the reply waits' : 'the replies wait'} for Push comments` : ''}`;
}

// What the round did with its comments: "1 fixed, 1 left as is".
export const outcomesText = threads => outcomes(threads).map(({ count, label }) => `${count} ${label.toLowerCase()}`).join(', ');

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
  const replies = unposted(entry);
  const heading = count ? `${commentsText(count)} ready to ${action === 'push' ? 'push' : 'answer'}` : 'Review fixes ready to push';
  const commit = esc(shortCommit(run, entry));
  const push = esc(pushText(run, entry));
  const detail = action !== 'push' ? `Posts ${replies === 1 ? 'the reply' : `${replies} replies`} still waiting`
    : commit ? push.replace(commit, `<code>${commit}</code>`) : push;
  const who = authorsText(threads);
  // The round should have retaken them; a capture that failed says so here.
  const stale = shotsStaleText(meta);
  return `<div class="prr" role="region" aria-label="Review comments">
    <div class="prr-top"><span class="prr-dot" aria-hidden="true"></span><div class="prr-head"><strong>${heading}</strong>${outcomeChips(threads)}${who ? `${WRAP_GAP}<span class="prr-who">${esc(who)}</span>` : ''}</div></div>
    ${!count && entry.error ? `<p class="prr-note">${esc(entry.error)} The PR comments tab has the details.</p>` : ''}
    ${stale ? `<p class="prr-note">${esc(stale)} The push keeps the PR's old ones until they are retaken.</p>` : ''}
    ${entry.refused ? `<p class="prr-post-error" role="alert">${esc(entry.refused)}</p>` : ''}
    <div class="prr-foot">${entry.pushing ? progressFoot(entry)
      : `${action === 'push' && choosable && !pushing ? pushSplitHtml({ label, choice })
        : `<orc-button variant="primary" size="compact" data-chat-action="${action}"${pushing ? ' disabled' : ''}>${pushing ? (action === 'push' ? 'Pushing…' : 'Posting…') : label}</orc-button>`}<span>${detail}</span>`}${WRAP_GAP}${threadsLink(run, action !== 'push' && replies > 1 ? 'Post them one at a time in PR comments' : replies ? 'Read or edit replies in PR comments' : 'Read the threads in PR comments')}</div>
  </div>`;
}

function paint(host, run, entry) {
  const signature = JSON.stringify([entry.key, !!entry.round, !!entry.fresh, entry.error, globalThis.ORC_PR_PUSH_ACTION ?? null,
    pushPick(run) ?? null, run.meta.status, pushAsked(run, entry), entry.pushing, entry.landed, entry.refused, shotsStaleText(run.meta)]);
  if (host.dataset.signature === signature && !host.hidden) return;
  host.dataset.signature = signature;
  const scroller = host.closest('.chat-scroll');
  const following = scroller && !scroller._chatFollowEnd && scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 80;
  host.hidden = (!entry.round && !entry.error) || !prRoundCardPending(run);
  host.innerHTML = host.hidden ? '' : cardHtml(run, entry);
  if (scroller?._chatFollowEnd) scroller._chatFollowEnd();
  else if (following) scroller.scrollTop = scroller.scrollHeight;
}
