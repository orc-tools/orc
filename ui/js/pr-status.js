// Where each of a run's pull requests stands, as the PR card at the foot of
// Chat draws it (chat-pr-card.js). Pure: it reads the run's PR updates
// (ui/pr_updates.py), the builds Orc watched for its pushes
// (ui/build_progress.py) and, when Chat has read it, the PR's own detail from
// the Pull request panel (ui/run_pull_request.py: checks, commits and the
// Zerohands review). It answers four questions, always in this order:
// Pushed, Checks, Review and Deploy, with Main after Pushed while the branch
// is behind its base, and keeps everything else as History.

import { formatElapsed } from './chat-timeline.js';

export const PUSH_KINDS = new Set(['pushed', 'replies-posted', 'push-failed']);
export const LIVE_REVIEWS = new Set(['asked', 'queued', 'reviewing']);
export const REVIEW_VERDICTS = new Set(['passed', 'clear', 'commented', 'failed', 'done']);
// Zerohands says the PR looks good: with its own approval (`passed`), or
// leaving that to a person (`clear`), as it does for anything over low risk.
export const reviewPassed = review => review?.state === 'passed' || review?.state === 'clear';
const REVIEWER_KINDS = new Set(['approved', 'changes', 'comment', 'picked-up', 'slack-picked-up', 'slack-approved', 'github-discussion']);
const PR_URL = /^(https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+)(?=$|[/#?])/;
// A push that asked no one still looks for a review that started on its own
// this long; one that asked keeps looking until a verdict, up to the second.
export const UNASKED_WATCH_MS = 15 * 60_000;
export const ASKED_WATCH_MS = 2 * 60 * 60_000;

const TIME = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const DAY_TIME = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

// "9:58" today, "Dec 15, 9:41" before.
export function clock(at, now = Date.now()) {
  const date = new Date(at || '');
  if (Number.isNaN(date.getTime())) return '';
  return (date.toDateString() === new Date(now).toDateString() ? TIME : DAY_TIME).format(date);
}

export function plural(count, one, many = `${one}s`) {
  return `${count} ${count === 1 ? one : many}`;
}

const https = url => (/^https:\/\//.test(url || '') ? url : '');
const time = at => {
  const ms = Date.parse(at || '');
  return Number.isNaN(ms) ? 0 : ms;
};

export function prUrlOf(item) {
  return PR_URL.exec(item?.prUrl || item?.url || '')?.[1] || null;
}

// ---------- builds ----------
// A watched build's state in words, and the tone its dot takes.
export const BUILD_LIVE = new Set(['waiting', 'queued', 'building', 'deploying']);
export function buildTitle({ provider, state, environment }) {
  const names = {
    waiting: `Waiting for ${provider}`, queued: `${provider} build queued`,
    building: provider === 'GitHub Actions' ? `Building for ${environment}` : `${provider} is building`,
    deploying: `Deploying to ${environment}`, success: 'Build succeeded', ready: 'Deployment ready',
    deployed: `Deployed to ${environment}`, failed: 'Build failed', canceled: 'Build canceled',
    skipped: 'Deployment skipped', superseded: 'Deployment superseded', lost: 'Status unavailable',
    unreported: 'No build reported', unconfirmed: 'Deployment unconfirmed',
  };
  return names[state] || state || 'Build';
}
export function buildTone(state) {
  if (state === 'failed') return 'fail';
  if (['deployed', 'ready', 'success'].includes(state)) return 'ok';
  return BUILD_LIVE.has(state) && state !== 'waiting' ? 'live' : 'quiet';
}
// "2m 10s elapsed", and "about 3m left" while it runs and has an estimate.
export function buildTimes(build, now = Date.now()) {
  const elapsed = Math.max(0, (build.finished || now / 1000) - build.started);
  const remaining = build.estimate - elapsed;
  return { elapsed: `${formatElapsed(elapsed * 1000)} elapsed`,
    left: BUILD_LIVE.has(build.state) && remaining > 0 ? `about ${Math.max(1, Math.round(remaining / 60))}m left` : '' };
}
// What the host last said: the step a build is on, or why it stopped. A build
// that worked only repeats its title.
export function buildLines(build) {
  return buildTone(build.state) !== 'ok' && build.lines?.length ? build.lines : null;
}
export const CLOUDFLARE_DASHBOARD_URL = 'https://dash.cloudflare.com/?to=/:account/workers-and-pages';

export function safeWebUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const parsed = new URL(value.trim());
    if (['https:', 'http:'].includes(parsed.protocol) && parsed.hostname && !parsed.username && !parsed.password) {
      return parsed.href;
    }
  } catch (_) { /* ignore invalid URLs */ }
  return '';
}

export function buildLink(build) {
  const url = safeWebUrl(build?.details);
  const isCloudflare = build?.provider === 'Cloudflare';
  if (url) {
    const waitingCloudflare = isCloudflare
      && (build.state === 'waiting' || build.state === 'unreported')
      && !build.providerId && !build.checkId && !build.context;
    return { url, label: waitingCloudflare ? 'Open in Cloudflare ↗' : 'View deployment' };
  }
  if (isCloudflare) {
    return { url: CLOUDFLARE_DASHBOARD_URL, label: 'Open in Cloudflare ↗' };
  }
  return null;
}

const buildUrl = build => (/^[\w.-]+\/[\w.-]+$/.test(build.slug || '') && build.pr
  ? `https://github.com/${build.slug}/pull/${build.pr}` : null);
const buildAt = build => new Date((Number(build.started) || 0) * 1000).toISOString();

// ---------- grouping ----------
// One card per pull request: its updates oldest first and the builds of its
// pushes. Builds that name no PR the run has are left over, for Chat to draw
// on their own as before.
export function groupPullRequests(prUpdates = [], buildProgress = []) {
  const cards = new Map();
  const byNumber = new Map();
  const cardFor = (url, number) => {
    const key = url || (number ? byNumber.get(number) : null) || (number ? `#${number}` : 'pr');
    let card = cards.get(key);
    if (!card) {
      card = { key, url: url || null, number: number || null, items: [], builds: [] };
      cards.set(key, card);
    }
    if (number && !byNumber.has(number)) byNumber.set(number, key);
    return card;
  };
  // Cards that know their PR's address go first, so one that names only its
  // number joins the right card.
  const sorted = [...prUpdates].sort((a, b) => time(a.at) - time(b.at));
  for (const item of sorted) {
    const url = prUrlOf(item);
    if (url) cardFor(url, item.number);
  }
  for (const item of sorted) {
    const card = cardFor(prUrlOf(item), item.number);
    if (item.kind === 'open-comments') card.comments = item;
    else card.items.push(item);
  }
  const leftover = [];
  for (const build of buildProgress) {
    const url = buildUrl(build);
    const known = url && cards.has(url) ? cards.get(url)
      : !url && build.pr && byNumber.has(build.pr) ? cards.get(byNumber.get(build.pr)) : null;
    if (known) known.builds.push(build);
    else if (url) cardFor(url, build.pr).builds.push(build);
    else leftover.push(build);
  }
  for (const card of cards.values()) {
    card.builds.sort((a, b) => (Number(a.started) || 0) - (Number(b.started) || 0));
    card.repo = /github\.com\/([\w.-]+\/[\w.-]+)\/pull/.exec(card.url || '')?.[1] || card.builds.find(build => build.slug)?.slug || '';
  }
  return { cards: [...cards.values()], leftover };
}

// ---------- the Zerohands re-review ----------
// The push a re-review would follow: the newest one that sent new commits.
export function followedPush(items) {
  return items.findLast(item => item.kind === 'pushed' && !item.push?.already) || null;
}

function reviewAfter(review, push) {
  if (!push) return true;
  const started = Date.parse(review?.startedAt || '');
  return !Number.isNaN(started) && started >= time(push.at) - 60_000;
}

// The Zerohands review to show, or null: the PR detail's own, once it started
// after the newest push, or `asked` while the push asked and none started.
export function shownReview(items, detail) {
  const push = followedPush(items);
  const review = detail?.zerohands;
  if (review?.state && reviewAfter(review, push)) return review;
  return push?.push?.reviewer && !push.push.reviewError ? { state: 'asked' } : null;
}

// A review that is asked, queued or reviewing stops counting as running two
// hours after it started (or was asked for): Zerohands may never pick it up.
function reviewStalled(review, push, now) {
  if (!LIVE_REVIEWS.has(review?.state)) return false;
  const since = time(review.startedAt) || time(push?.at);
  return Boolean(since) && now - since >= ASKED_WATCH_MS;
}

const reviewLive = (review, push, now) => LIVE_REVIEWS.has(review?.state) && !reviewStalled(review, push, now);

function belongsToReview(entry, push, review) {
  if (!['comment', 'changes', 'github-discussion'].includes(entry.kind)) return false;
  const login = name => (name || '').toLowerCase().replace(/\[bot\]$/, '');
  const pr = entry.prUrl || entry.url?.split('#')[0];
  const at = time(entry.at);
  return (!push || pr === push.url) && login(entry.who) === login(review.reviewer)
    && (review.feedbackUrls?.includes(entry.url)
      || (at >= time(review.startedAt) && at <= time(review.finishedAt)));
}

// Whether GitHub counts the PR approved: its own decision, or, on a
// repository with no review rule (no decision), someone's approval with no
// one asking for changes. Zerohands' label alone is never enough.
export function prApproved(detail) {
  if (!detail) return false;
  if (detail.reviewDecision) return detail.reviewDecision === 'APPROVED';
  const outcomes = (detail.reviewers || []).map(reviewer => reviewer?.outcome);
  return outcomes.includes('approved') && !outcomes.includes('changes_requested');
}

// GitHub has not said yet whether an approved PR can merge.
export const mergeUnsettled = detail => detail?.state === 'open' && prApproved(detail)
  && [detail.mergeable, detail.mergeState].includes('UNKNOWN');

// A stacked PR targets its parent's branch until a press points it at main.
// Once the parent has landed, Orc notes main's name on the run
// (`prBaseLanded`), and this says which branch the PR should move from and
// to. null otherwise, as when someone already moved it on GitHub.
export function landedBase(meta, url, detail) {
  return meta?.prBaseLanded && meta.prUrl === url && detail?.state === 'open' && detail.baseBranch === meta.prBase
    ? { from: meta.prBase, to: meta.prBaseLanded } : null;
}

// What the card's merge line says for an approved, open PR: ready, or the
// first thing holding it back. null when there is no line to show. A merge
// goes to main once the PR's own base (`from`) has `landed` there. Comments no
// one has answered (`asked`, their count in words) are part of the reason, but
// do not hold the merge back alone.
function mergeState(detail, checks, review, unpushed, landed, asked) {
  if (detail?.state !== 'open' || !prApproved(detail)) return null;
  const base = detail.baseBranch || 'the base branch';
  const reason = detail.mergeable === 'CONFLICTING' || detail.mergeState === 'DIRTY' || detail.base?.conflicts ? `Conflicts with ${base}`
    : unpushed ? `${unpushed} to push`
      : checks.failed ? `${plural(checks.failed, 'check')} failed`
        : checks.running ? `${plural(checks.running, 'check')} still running`
          : review.live ? `${review.reviewerName} is still reviewing`
            : mergeUnsettled(detail) ? 'GitHub is still checking'
              : detail.mergeState === 'BEHIND' ? `The branch is behind ${base}`
                : detail.mergeState === 'BLOCKED' ? 'GitHub is holding this merge' : '';
  const reasons = [reason, asked].filter(Boolean);
  if (unpushed) reasons.reverse();
  return { state: reason ? 'blocked' : 'ready', reason: reasons.join(' and '), ...(asked && { asked }), base, head: detail.headOid || '',
    ...(landed && { base: landed.to, from: landed.from }) };
}

// Whether Chat should read the PR again in 30 seconds: a review the push
// asked for has no verdict yet, a review might still start after a push, or
// a check is still running.
export function prNeedsWatch(card, detail, now = Date.now()) {
  const push = followedPush(card.items);
  const review = shownReview(card.items, detail);
  const asked = push?.push?.reviewer && !push.push.reviewError;
  const reviewOpen = push && !REVIEW_VERDICTS.has(review?.state)
    && now - time(push.at) < (asked ? ASKED_WATCH_MS : UNASKED_WATCH_MS);
  const checksRunning = (detail?.checks || []).some(check => check?.outcome === 'pending');
  return Boolean(reviewOpen || checksRunning || reviewLive(review, push, now));
}

// ---------- the rows ----------
const shortReview = item => (item.text || '')
  .replace(/ has approved this\b/, ' approved')
  .replace(/ has requested changes\b/, ' requested changes')
  .replace(/ has picked this up\b/, ' picked it up');
const REVIEW_RANK = { changes: 5, comment: 3, 'github-discussion': 2, approved: 4, 'slack-approved': 4, 'picked-up': 1, 'slack-picked-up': 1 };
const reviewTone = item => (item.kind === 'changes' || item.address ? 'warn'
  : item.kind === 'approved' || item.kind === 'slack-approved' ? 'ok' : 'quiet');

// The comments waiting for an answer, in words: "2 comments to answer".
const askedText = comments => (comments ? `${plural(comments.comments.length, 'comment')} to answer` : '');

// Commits the PR lacks lead the row, with when it was last pushed to.
function pushedRow(card, detail, unpushed, now) {
  const row = lastPushRow(card, detail, now);
  if (!unpushed || row?.tone === 'fail') return row;
  return { name: 'Pushed', tone: 'warn', state: `${unpushed} not pushed yet`,
    detail: [row?.at ? `last push ${clock(row.at, now)}` : ''], at: row?.at };
}

function lastPushRow(card, detail, now) {
  const push = card.items.findLast(item => PUSH_KINDS.has(item.kind));
  const body = card.items.findLast(item => item.kind === 'body-updated');
  const bodySince = at => (body && time(body.at) >= time(at) - 60_000 ? 'PR body updated' : '');
  if (push?.kind === 'push-failed') {
    return { name: 'Pushed', tone: 'fail', state: 'Push failed', commit: push.push?.commit || '',
      detail: [push.tries > 1 ? plural(push.tries, 'try', 'tries') : ''],
      error: push.push?.error || 'Nothing was pushed.', dismiss: push.dismiss ? push : null, at: push.at };
  }
  if (push?.kind === 'pushed') {
    const info = push.push || {};
    return { name: 'Pushed', tone: 'ok', commit: info.commit || '',
      state: info.already ? 'already on the PR' : `at ${clock(push.at, now)}`,
      detail: [info.replies ? `${plural(info.replies, 'reply', 'replies')} posted` : '',
        info.repliesLeft ? `${info.repliesLeft === 1 ? 'the reply waits' : 'the replies wait'} for Push comments` : '',
        info.merged ? `merged ${info.merged} in` : '', bodySince(push.at)],
      at: push.at };
  }
  if (push?.kind === 'replies-posted') {
    const count = push.push?.replies;
    return { name: 'Pushed', tone: 'ok',
      state: `${count ? plural(count, 'reply', 'replies') : 'Replies'} ${push.push?.already ? 'already posted' : 'posted'}`,
      detail: [clock(push.at, now), bodySince(push.at)], at: push.at };
  }
  const commit = (detail?.timeline || []).findLast(entry => entry?.kind === 'commit' && entry.oid);
  if (commit) {
    return { name: 'Pushed', tone: 'ok', commit: commit.oid, state: `at ${clock(commit.at, now)}`,
      detail: [bodySince(commit.at)], at: commit.at };
  }
  if (body) return { name: 'Pushed', tone: 'ok', state: 'PR body updated', detail: [clock(body.at, now)], at: body.at };
  return null;
}

// How far the branch is behind the PR's base, and what conflicts with it
// (ui/pr_base.py, which reads git, since GitHub never says "behind" for some
// repositories and says UNKNOWN for a while after a push). No row while it is
// up to date. `update` (updatePress in chat-pr-card.js) adds the button that
// merges the base in; an approved PR gets it only for a conflict, since any
// push withdraws the approval.
function mainRow(detail, approved, update) {
  const { base, behind, conflicts } = detail?.base || {};
  if (!behind) return null;
  const main = base === 'main' || base === 'master';
  const row = { name: main ? 'Main' : 'Base' };
  const far = `${plural(behind, 'commit')} behind${main ? '' : ` ${base}`}`;
  if (update?.fixing) return { ...row, tone: 'live', state: `Fixing conflicts in ${plural(update.fixing, 'file')}`, detail: [far] };
  if (update && (conflicts || !approved)) {
    row.update = { label: main ? `Update from ${base}` : 'Update branch', pending: !!update.pending, blocker: update.blocker || '' };
  }
  return { ...row, error: update?.error,
    ...(conflicts ? { tone: 'fail', state: `Conflicts in ${plural(conflicts, 'file')}`, detail: [far] }
      : { tone: 'quiet', state: far, detail: [] }) };
}

function checksRow(card, detail) {
  const checksUrl = card.url ? `${card.url}/checks` : '';
  if (Array.isArray(detail?.checks)) {
    const checks = detail.checks.filter(Boolean);
    const failed = checks.filter(check => check.outcome === 'fail');
    const passed = checks.filter(check => check.outcome === 'pass').length;
    const pending = checks.filter(check => check.outcome === 'pending').length;
    const counts = [passed ? `${passed} passed` : '', pending ? `${pending} running` : ''];
    if (failed.length) {
      const one = failed.length === 1;
      return { name: 'Checks', tone: 'fail', failed: failed.length,
        state: one ? `${failed[0].name} failed` : `${failed.length} checks failed`,
        detail: [one ? '' : failed.slice(0, 3).map(check => check.name).join(', ') + (failed.length > 3 ? '…' : ''), ...counts],
        link: { url: https(one ? failed[0].url : '') || checksUrl, label: one ? 'Open check' : 'Open checks' } };
    }
    if (pending) {
      return { name: 'Checks', tone: 'live', running: pending, state: `${plural(pending, 'check')} running`,
        detail: [passed ? `${passed} passed` : ''], link: checksUrl ? { url: checksUrl, label: 'Open checks' } : null };
    }
    if (passed) return { name: 'Checks', tone: 'ok', state: passed === 1 ? '1 passed' : `All ${passed} passed`, detail: [] };
    return { name: 'Checks', tone: 'quiet', state: 'None reported', detail: [] };
  }
  // Without the PR's detail, the failures GitHub reported since the last push.
  const push = card.items.findLast(item => item.kind === 'pushed');
  const failed = card.items.filter(item => item.kind === 'github-check' && time(item.at) >= time(push?.at));
  if (!failed.length) return { name: 'Checks', tone: 'quiet', state: 'No failures reported', detail: [] };
  const last = failed.at(-1);
  return { name: 'Checks', tone: 'fail', failed: failed.length,
    state: failed.length === 1 ? last.text || 'A check failed' : `${failed.length} checks failed`,
    detail: [failed.length === 1 ? '' : failed.map(item => (item.text || '').replace(/ failed$/, '')).join(', ')],
    link: { url: https(last.url) || checksUrl, label: failed.length === 1 ? 'Open check' : 'Open checks' } };
}

export const reviewRisk = review => review?.risk ? `${review.risk} risk` : '';

// The review's steps for the Review row's fold (ui/zerohands_review.py
// `steps`), with what each finished reviewer already found (`findings`, by
// voice) shown as early: Zerohands may still drop one before it posts.
const EARLY_SHOWN = 3;
const STEP_TONES = { done: 'ok', running: 'live', waiting: 'quiet', failed: 'fail' };
export function reviewSteps(review, now = Date.now()) {
  if (!Array.isArray(review?.steps) || !review.steps.length) return null;
  const found = review.findings || {};
  const steps = review.steps.map(step => {
    const early = step.voice && step.state === 'done' && Array.isArray(found[step.voice]) ? found[step.voice] : null;
    const started = time(step.startedAt);
    const ended = time(step.completedAt);
    const ms = !started ? 0 : step.state === 'running' ? now - started : ended ? ended - started : 0;
    const detail = early ? (early.length ? plural(early.length, 'early finding') : 'nothing found')
      : step.state === 'running' ? 'running' : step.state === 'waiting' ? 'waiting' : step.state === 'failed' ? 'failed' : '';
    return { name: String(step.name || ''), state: step.state, detail, elapsed: ms >= 1000 ? formatElapsed(ms) : '',
      tone: early?.length ? 'warn' : STEP_TONES[step.state] || 'quiet',
      early: (early || []).slice(0, EARLY_SHOWN).map(item => ({ headline: String(item.headline || ''), why: item.why ? String(item.why) : '',
        path: item.path ? String(item.path) : '', line: Number.isInteger(item.line) ? item.line : null })),
      moreEarly: early ? Math.max(0, early.length - EARLY_SHOWN) : 0 };
  });
  const done = steps.filter(step => step.state === 'done').length;
  const early = steps.reduce((sum, step) => sum + step.early.length + step.moreEarly, 0);
  return { steps, done, total: steps.length, early, url: https(review.url), failed: steps.find(step => step.state === 'failed') || null };
}

function zerohandsRow(review, name, push, now) {
  const run = https(review.url) ? { url: review.url, label: 'Open run' } : null;
  const openReview = https(push?.url) ? { url: push.url, label: 'Open review' } : null;
  const finished = review.finishedAt ? `finished ${clock(review.finishedAt, now)}` : '';
  if (reviewStalled(review, push, now)) {
    const since = clock(review.startedAt || push?.at, now);
    return review.state === 'reviewing'
      ? { tone: 'warn', state: `${name} has not finished`, detail: [`started ${since}`], link: run }
      : { tone: 'warn', state: `${name} has not started`, detail: [`asked ${since}`], link: run };
  }
  const listed = review.state === 'reviewing' || review.state === 'failed' ? reviewSteps(review, now) : null;
  if (listed && review.state === 'reviewing') {
    const since = review.startedAt ? `since ${clock(review.startedAt, now)}` : '';
    return { tone: 'live', state: `${name} reviewing`, link: null, review: listed, progress: `${listed.done} of ${listed.total}`,
      detail: [`${listed.done} of ${plural(listed.total, 'step')}`, listed.early ? plural(listed.early, 'early finding') : '', since] };
  }
  if (listed) {
    return { tone: 'fail', state: `${name}'s review failed`, link: null, review: listed,
      detail: [finished, listed.failed ? `${listed.failed.name} failed` : ''] };
  }
  switch (review.state) {
    case 'asked': return { tone: 'live', state: `${name} asked`, detail: ['waiting for the review to start'] };
    case 'queued': return { tone: 'live', state: `${name} queued`, detail: ['waiting for a runner'], link: run };
    case 'reviewing': {
      const running = (review.running || []).filter(Boolean);
      const who = running.length > 1 ? `${running.slice(0, -1).join(', ')} and ${running.at(-1)}` : running[0] || '';
      const since = review.startedAt ? `since ${clock(review.startedAt, now)}` : '';
      return { tone: 'live', state: `${name} reviewing`, detail: [[who, since].filter(Boolean).join(', ')], link: run };
    }
    case 'passed':
    case 'clear': return { tone: 'ok', state: `${name}: looks good to merge`, detail: [finished], link: openReview,
      optional: suggestionsOf(review).length };
    case 'commented':
      return { tone: 'warn', state: `${name} left ${review.comments ? plural(review.comments, 'comment') : 'a review'}`,
        detail: [finished], link: openReview };
    case 'failed': return { tone: 'fail', state: `${name}'s review failed`, detail: [finished], link: run };
    case 'done': return { tone: 'quiet', state: `${name} finished`, detail: ['no review posted', finished], link: run };
    default: return null;
  }
}

// The suggestions a passing review marks optional (ui/zerohands_review.py).
// Each field is coerced to what the card draws, so a stray type from the
// host cannot break Chat's render.
export const suggestionsOf = review => (reviewPassed(review) && Array.isArray(review.suggestions)
  ? review.suggestions.filter(item => item?.headline).map(item => ({
    headline: String(item.headline), why: item.why ? String(item.why) : '', path: item.path ? String(item.path) : '',
    line: Number.isInteger(item.line) ? item.line : null, url: https(String(item.url || '')) }))
  : []);

function reviewRow(card, detail, reviewerName, round, now) {
  const push = followedPush(card.items);
  const review = shownReview(card.items, detail);
  const name = push?.push?.reviewer || reviewerName || 'Zerohands';
  // The review's own comment cards: the row stands for them, so they leave
  // the Review row's "also" and History's Address feedback.
  // A pass stands for its card only when every comment it left is optional;
  // otherwise the card keeps its own Address feedback for the rest.
  const covered = review?.reviewer && (review.state === 'commented' || (reviewPassed(review) && !review.otherComments))
    ? card.items.filter(item => belongsToReview(item, push, review)) : [];
  const coveredIds = new Set(covered.map(item => item.id));
  // Each reviewer's newest card that the re-review does not already stand for.
  const reviewers = new Map();
  for (const item of card.items) {
    if (!REVIEWER_KINDS.has(item.kind) || coveredIds.has(item.id)) continue;
    // An event without `who` starts its text with the reviewer's name.
    reviewers.set((item.who || item.text?.split(/\s/)[0] || item.id).toLowerCase(), item);
  }
  const people = [...reviewers.values()];
  const headline = review ? null
    : people.reduce((best, item) => (!best || (REVIEW_RANK[item.kind] || 0) + (item.address ? 2 : 0)
      >= (REVIEW_RANK[best.kind] || 0) + (best.address ? 2 : 0) ? item : best), null);
  const others = people.filter(item => item !== headline).map(shortReview);
  const also = others.length ? [`also ${others.slice(-2).join(', ')}${others.length > 2 ? '…' : ''}`] : [];
  let row = null;
  if (review) {
    row = zerohandsRow(review, name, push, now);
    // A pass offers Address suggestions in its own section instead.
    if (row) row.address = review.state === 'commented' ? covered.findLast(item => item.address) || null : null;
  } else if (push?.push?.reviewError) {
    row = { tone: 'fail', state: `${push.push.reviewer || 'The reviewer'} not asked`, detail: [push.push.reviewError] };
  }
  if (!row && headline) {
    const own = https(headline.url) && headline.url !== card.url ? { url: headline.url, label: 'Open review' } : null;
    row = { tone: reviewTone(headline), state: shortReview(headline), detail: [], link: own,
      address: headline.address ? headline : null };
  }
  row ||= { tone: 'quiet', state: 'No review yet', detail: [] };
  // A person's review with feedback to address keeps its button on the row,
  // even while Zerohands' own review takes the headline.
  if (!row.address) {
    const open = people.findLast(item => item.address && time(item.at) >= time(push?.at));
    if (open) {
      row.address = open;
      if (row.tone !== 'fail') row.tone = 'warn';
    }
  }
  const asked = askedText(card.comments);
  if (asked) {
    if (row.tone !== 'fail') row.tone = 'warn';
    if (review || row.tone === 'fail') row.detail = [asked, ...row.detail];
    else if (['approved', 'changes'].includes(headline?.kind)) row.state += `, with ${asked}`;
    else row.state = `${plural(card.comments.comments.length, 'comment')} from ${card.comments.who} to answer`;
  }
  // A review the open round took offers no button: the round's own card has
  // the next press, so the row says what it waits for and stops asking.
  const taken = review?.state === 'commented' ? covered.length > 0 : !review && ['comment', 'changes'].includes(headline?.kind);
  if (round && taken && !row.address) Object.assign(row, { tone: 'quiet', detail: [round] });
  const live = reviewLive(review, push, now);
  return { name: 'Review', live, reviewerName: name, ...row, risk: reviewRisk(review), detail: [...row.detail, ...also],
    covered: coveredIds, suggestions: optionalSuggestions(review, push, card) };
}

// What the card's Optional suggestions section lists and asks about: the
// suggestions, who left them, and the review to open; null without any.
function optionalSuggestions(review, push, card) {
  const items = suggestionsOf(review);
  if (!items.length) return null;
  const url = [...(review.feedbackUrls || []), push?.url, card.url].find(https) || '';
  return { items, reviewer: review.reviewer, url, number: card.number, prUrl: card.url };
}

function deployRow(card, now) {
  const build = card.builds.at(-1);
  if (!build) return null;
  const live = BUILD_LIVE.has(build.state);
  const { elapsed, left } = buildTimes(build, now);
  const sha = String(build.sha || '').slice(0, 7);
  return { name: 'Deploy', tone: buildTone(build.state), state: buildTitle(build), commit: '',
    detail: [sha ? `for ${sha}` : '', live ? elapsed : '', left],
    link: buildLink(build),
    lines: buildLines(build), live };
}

// The row of a stacked PR whose parent has landed, with Point at main. `move`
// is that press while it runs ({ pending }) or why GitHub refused ({ error }).
function baseRow(landed, move) {
  return { name: 'Base', tone: 'warn', state: `${landed.from} landed on ${landed.to}`, detail: ['this PR still points at the old branch'],
    move: { to: landed.to, pending: !!move?.pending }, error: move?.error };
}

// ---------- history ----------
function historyEntry(item, prUrl) {
  // A link that only opens the PR again is left to the card's View PR on GitHub link.
  const own = https(item.url) && item.url !== prUrl ? item.url : '';
  const base = { at: item.at, id: item.id, link: own, tone: 'quiet' };
  const info = item.push || {};
  switch (item.kind) {
    case 'pushed':
      return { ...base, text: info.already ? 'Already pushed' : 'Pushed', commit: info.commit || '',
        detail: [info.replies ? `${plural(info.replies, 'reply', 'replies')} posted` : '',
          info.reviewer && !info.reviewError ? `${info.reviewer} asked to review` : '',
          info.reviewError ? `${info.reviewer || 'the reviewer'} not asked` : '',
          info.merged ? `merged ${info.merged} in` : ''], link: '' };
    case 'push-failed':
      return { ...base, tone: 'fail', text: 'Push failed', commit: info.commit || '', detail: [item.tries > 1 ? plural(item.tries, 'try', 'tries') : ''], link: '' };
    case 'replies-posted':
      return { ...base, text: `${info.replies ? plural(info.replies, 'reply', 'replies') : 'Replies'} posted`, detail: [] };
    case 'body-updated': return { ...base, text: 'PR body updated', detail: [] };
    case 'github-check': return { ...base, tone: 'fail', text: item.text || 'A check failed', detail: [] };
    default:
      return { ...base, tone: REVIEWER_KINDS.has(item.kind) ? reviewTone({ ...item, address: false }) : 'quiet',
        text: shortReview(item) || 'The pull request changed', detail: [], item };
  }
}

function buildEntry(build) {
  // Builds keep their own link: the run that decided them.
  const sha = String(build.sha || '').slice(0, 7);
  const link = buildLink(build);
  return { at: buildAt(build), id: `build-${build.id}`, tone: buildTone(build.state),
    text: buildTitle(build), commit: '', detail: [sha ? `for ${sha}` : ''],
    link: link?.url || '' };
}

// ---------- the card ----------
// Everything the card draws for one PR. `detail` is the PR as the Pull
// request panel last read it, or null; `reviewerName` names the review bot
// a push asks when the push card does not; `unpushed` says what the PR still
// lacks (prUnpushedText), or ''; `landed` (landedBase) and `move`
// draw the Base row, `update` the Main row's button, and `round` (prRoundText)
// what the open review round waits for. `shotsStale` says the PR's screenshots
// are out of date (shotsStaleNote), at the end of the Pushed row.
export function prStatus(card, { detail = null, reviewerName = null, unpushed = '', landed = null, move = null, update = null, round = '', shotsStale = '', now = Date.now() } = {}) {
  const comments = card.comments?.address ? card.comments : null;
  const review = reviewRow({ ...card, comments }, detail, reviewerName, round, now);
  const checks = checksRow(card, detail);
  const approved = prApproved(detail);
  review.approved = approved && review.tone === 'ok';
  const pushed = pushedRow(card, detail, unpushed, now);
  if (pushed && shotsStale) pushed.detail = [...pushed.detail, shotsStale];
  const rows = [pushed, landed ? null : mainRow(detail, approved, update), checks, review,
    deployRow(card, now), landed && baseRow(landed, move)].filter(Boolean);
  const inRow = new Set(rows.map(row => row.address?.id).filter(Boolean));
  const history = [
    ...card.items.map(item => {
      const entry = historyEntry(item, card.url);
      // A review card the Review row does not already answer keeps its own
      // Address feedback here.
      if (item.address && !inRow.has(item.id) && !review.covered.has(item.id)) entry.address = item;
      return entry;
    }),
    ...card.builds.map(buildEntry),
  ].sort((a, b) => time(a.at) - time(b.at));
  const pushes = card.items.filter(item => item.kind === 'pushed').length;
  const earlier = Math.max(0, pushes - 1);
  const updates = history.length - pushes;
  const label = ['History:', [earlier ? plural(earlier, 'earlier push', 'earlier pushes') : '',
    updates > 0 ? plural(updates, 'update') : '', pushes && !earlier && updates <= 0 ? '1 push' : '']
    .filter(Boolean).join(', '), history.length ? `since ${clock(history[0].at, now)}` : ''].filter(Boolean).join(' ');
  return {
    key: card.key, url: card.url, number: card.number, repo: card.repo, rows, history,
    // 'open', 'merged' or 'closed' once Chat has read the PR, else null.
    state: detail?.state || null,
    approved,
    merge: mergeState(detail, checks, review, unpushed, landed, askedText(comments)),
    // People's comments no one has answered: { id, who, comments: [...], plan }.
    comments,
    asked: askedText(comments),
    historyLabel: history.length ? label : '',
    suggestions: review.suggestions,
    headline: prHeadline(rows, askedText(comments)),
    // "3 of 6" after the minimized head's headline while the review runs.
    progress: review.live && review.review ? review.progress : '',
  };
}

// The one state a minimized card names beside its dots: a failure first,
// then something waiting on you, comments to answer (`asked`) before the rest,
// then anything running; null when all is quiet.
export function prHeadline(rows = [], asked = '') {
  for (const tone of ['fail', 'warn', 'live']) {
    if (asked && tone === 'warn') return { text: asked, tone };
    const row = rows.find(entry => entry.tone === tone && entry.state);
    if (row) return { text: row.state, tone };
  }
  return null;
}
