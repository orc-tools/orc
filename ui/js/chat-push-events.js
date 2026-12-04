import { esc } from './core.js';
import { reviewRequestName } from './run-presentation.js';

// A review round's push, as Chat keeps it. The push endpoint leaves a card in
// the run's pr-updates.json (ui/pr_updates.py, PUSH_KINDS): what went to the
// PR, how many replies posted, whether the review bot was asked, or why the
// push failed. Chat draws it as Orc's own line, not an agent message, so it
// reads the same after a reload.
//
// Under the newest push Chat follows the review bot's re-review (Zerohands):
// queued, reviewing with the reviewers running, then its verdict. It shows
// only when the push asked for the review, or a review of the PR started
// after the push. It reads the Pull request panel's own detail, which holds
// the review for 30 seconds (ui/zerohands_review.py), so it checks at that
// pace and stops at a verdict.

export const PUSH_KINDS = new Set(['pushed', 'replies-posted', 'push-failed']);
const VERDICTS = new Set(['passed', 'commented', 'failed', 'done']);
const RECHECK_MS = 30_000;
// A push that asked no one only looks for a review that started on its own
// this long; one that asked keeps looking until a verdict, up to the second.
const UNASKED_WATCH_MS = 15 * 60_000;
const ASKED_WATCH_MS = 2 * 60 * 60_000;
const TIME = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

const follows = new Map();

function clock(at) {
  const date = new Date(at || '');
  return Number.isNaN(date.getTime()) ? '' : TIME.format(date);
}

function plural(count, one, many = `${one}s`) {
  return `${count} ${count === 1 ? one : many}`;
}

// The push a re-review would follow: the newest one that sent new commits.
function followedPush(prUpdates) {
  return prUpdates.findLast(item => item.kind === 'pushed' && !item.push?.already) || null;
}

function reviewAfter(review, card) {
  const started = Date.parse(review?.startedAt || '');
  return !Number.isNaN(started) && started >= Date.parse(card.at) - 60_000;
}

// The re-review to draw under `card`, or null when there is none to show:
// { state, url, running, startedAt, finishedAt, comments } as zerohands_review
// gives it, or { state: 'asked' } while an asked review has not started.
function shownReview(card, follow) {
  const review = follow?.cardId === card.id ? follow.review : null;
  if (review && reviewAfter(review, card)) return review;
  return card.push?.reviewer && !card.push.reviewError ? { state: 'asked' } : null;
}

// Starts or keeps up the 30-second check of the newest push's re-review, and
// returns what Chat draws for it now. `repaint` runs when a check brings news.
export function followReview(runId, prUpdates, repaint) {
  const card = followedPush(prUpdates);
  let follow = follows.get(runId);
  if (!card || !/^https:\/\//.test(card.url || '')) {
    if (follow) clearTimeout(follow.timer);
    follows.delete(runId);
    return null;
  }
  if (follow?.cardId !== card.id) {
    if (follow) clearTimeout(follow.timer);
    follow = { cardId: card.id, review: null, checkedAt: 0, timer: 0, loading: false };
    follows.set(runId, follow);
  }
  follow.repaint = repaint;
  const shown = shownReview(card, follow);
  const watchFor = card.push?.reviewer && !card.push.reviewError ? ASKED_WATCH_MS : UNASKED_WATCH_MS;
  const watching = !VERDICTS.has(shown?.state) && Date.now() - Date.parse(card.at) < watchFor;
  // A reload checks once even past the watch, so a verdict that came in
  // meanwhile still shows.
  if (!follow.loading && !follow.timer && (!follow.checkedAt || watching)) {
    const wait = Math.max(0, follow.checkedAt + RECHECK_MS - Date.now());
    follow.timer = setTimeout(() => check(runId, card, follow), wait);
  }
  return { cardId: card.id, review: shown };
}

async function check(runId, card, follow) {
  follow.timer = 0;
  if (follows.get(runId) !== follow) return;
  follow.loading = true;
  const response = await fetch(`/api/runs/${encodeURIComponent(runId)}/pull-request?${new URLSearchParams({ url: card.url })}`,
    { cache: 'no-store' }).catch(() => null);
  const detail = response?.ok ? await response.json().catch(() => null) : null;
  follow.loading = false;
  follow.checkedAt = Date.now();
  if (follows.get(runId) !== follow) return;
  follow.review = detail?.zerohands || null;
  // The repaint calls followReview again, which books the next check; a Chat
  // no longer showing this run repaints nothing, so the checks stop there.
  follow.repaint?.();
}

function eventHtml(tone, mark, body, extra = '', at = null) {
  const time = at ? `<time class="chat-push-time" datetime="${esc(at)}">${esc(clock(at))}</time>` : '';
  return `<div class="chat-push-event" data-tone="${tone}" role="status"><span class="chat-push-mark">${mark}</span>${body}${extra}${time}</div>`;
}

function detailHtml(parts) {
  const shown = parts.filter(Boolean);
  return shown.length ? `<span class="chat-push-sep" aria-hidden="true">·</span><span class="chat-push-detail">${shown.join(', ')}</span>` : '';
}

function linkHtml(url, label) {
  return /^https:\/\//.test(url || '')
    ? `<a class="chat-push-link" href="${esc(url)}" target="_blank" rel="noopener">${label}</a>` : '';
}

function pushedHtml(item) {
  const push = item.push || {};
  const pr = item.number ? `PR #${item.number}` : 'the PR';
  const commit = push.commit ? `<code>${esc(push.commit)}</code>` : 'The fixes';
  if (item.kind === 'push-failed') {
    return eventHtml('error', '✕ Push failed', `<strong>${commit} to ${esc(pr)}</strong>`,
      detailHtml([esc(push.error || 'Nothing was pushed.')]), item.at);
  }
  const replies = push.replies ? `${plural(push.replies, 'reply', 'replies')} posted` : '';
  if (item.kind === 'replies-posted') {
    return eventHtml('ok', push.already ? '✓ Already posted' : '✓ Posted',
      `<strong>${push.replies ? esc(plural(push.replies, 'reply', 'replies')) : 'Replies'} on ${esc(pr)}</strong>`, '', item.at);
  }
  const left = push.repliesLeft ? `${push.repliesLeft === 1 ? 'the reply waits' : 'the replies wait'} for Push comments` : '';
  const asked = push.reviewer && !push.reviewError ? `${esc(push.reviewer)} asked to review` : '';
  const line = eventHtml('ok', push.already ? '✓ Already pushed' : '✓ Pushed', `<strong>${commit} to ${esc(pr)}</strong>`,
    detailHtml([esc(replies), esc(left), asked]), item.at);
  // The push landed; only asking the review bot failed, which says so here.
  const notAsked = push.reviewError
    ? eventHtml('error', `✕ ${esc(push.reviewer || 'The reviewer')} not asked`, '', detailHtml([esc(push.reviewError)]))
    : '';
  return line + notAsked;
}

function reviewHtml(review, item) {
  const name = esc(item.push?.reviewer || reviewRequestName() || 'Zerohands');
  const pulse = '<span class="chat-push-pulse" aria-hidden="true"></span>';
  const openRun = linkHtml(review.url, 'Open run');
  const openReview = linkHtml(item.url, 'Open review');
  const finished = review.finishedAt ? `finished ${esc(clock(review.finishedAt))}` : '';
  switch (review.state) {
    case 'asked':
      return eventHtml('info', `${pulse}${name} asked`, '', detailHtml([`waiting for the review to start`]));
    case 'queued':
      return eventHtml('info', `${pulse}${name} queued`, '', detailHtml(['waiting for a runner']) + openRun);
    case 'reviewing': {
      const running = (review.running || []).filter(Boolean).map(esc);
      const who = running.length ? `${running.length > 1 ? `${running.slice(0, -1).join(', ')} and ${running.at(-1)}` : running[0]} running` : '';
      const since = review.startedAt ? `started ${esc(clock(review.startedAt))}` : '';
      return eventHtml('info', `${pulse}${name} reviewing`, '', detailHtml([who, since]) + openRun);
    }
    case 'passed':
      return eventHtml('ok', `✓ ${name}: looks good to merge`, '', detailHtml([finished]) + openReview);
    case 'commented':
      return eventHtml('warn', `${name} left ${review.comments ? esc(plural(review.comments, 'comment')) : 'a review'}`, '',
        detailHtml([finished]) + openReview);
    case 'failed':
      return eventHtml('error', `✕ ${name}'s review failed`, '', detailHtml([finished]) + openRun);
    case 'done':
      return eventHtml('info', `${name} finished`, '', detailHtml(['no review posted', finished]) + openRun);
    default:
      return '';
  }
}

// One push card's row: the push, then the re-review under the newest push.
export function pushRowHtml(item, followed) {
  const review = followed?.cardId === item.id && followed.review ? reviewHtml(followed.review, item) : '';
  return `<div class="chat-row chat-row-push" data-kind="${esc(item.kind)}">${pushedHtml(item)}${review}</div>`;
}
