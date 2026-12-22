// The next press on another run's pull request, brought to whichever run is
// open. When a review is planned, a pop-up offers Fix everything and Address
// feedback; when that round's fixes are ready, one offers their push. Then one
// for each step ui/pr_next.py finds waiting: asking for a review, nudging a
// post no one has picked up, and merging. Nothing here starts by itself: each
// button is the person's own press, sent the way the run's own Chat sends it.
//
// A pop-up stays until it is pressed or closed, its run is opened, or the work
// is done somewhere else. What was closed is kept in this browser, and every
// open window follows it. What was already waiting the first time a browser
// opens Orc stays quiet. Settings > Sounds > Alerts turns the pop-ups off.
import { pullRequestKey, runs, runsLoaded, stampInSentence, toast } from './core.js';
import { answerReview, isReadOnlyChat, pushToPr } from './chat.js';
import { mergeChoice, mergeOffer, mergeWarning, mergedHere, sendMerge } from './chat-pr-merge.js';
import { postNudge, postReviewAsk, slackMarkdown, slackMessageBox, slackPostFor } from './chat-slack-ask.js';
import { isSettledByHand, syncSettledRuns } from './filters.js';
import { proactivePlanning } from './launch-options.js';
import { peopleText } from './pr-badge.js';
import { PR_COMMENTS_TAB } from './pr-review-state.js';
import { outcomesText, pushText, roundEntry } from './pr-round-card.js';
import { pushPick } from './push-split.js';
import { PR_ADDRESS_CHOICES, PR_ADDRESS_FIX_ALL, agentWorking, prAddressBlocker, prHasUnpushedCommits, prPushButton, prPushPending, proactivePlanText, shotsStaleText } from './run-presentation.js';
import { trackUsage } from './usage-tracking.js';

// A plan takes a minute or so. Past this the buttons come without it.
export const PLAN_WAIT_MS = 2 * 60_000;
// Zerohands' own review waits this long for Orc to read whether it was a pass,
// which asks for nothing.
const VERDICT_WAIT_MS = 60_000;
// A double press on Merge must not also press the confirmation that takes its place.
const CONFIRM_SETTLE_MS = 500;
const CLOSED_MAX = 200;
const CLOSED_STORE = `orcReviewPrompts:${window.ORC_INSTANCE?.runsDir || ''}`;

const showing = new Map();   // key -> the pop-up on screen
const firstSeen = new Map(); // review key -> when this page first saw it
const due = new Set();       // reviews whose wait is over, whatever their plan does next
const roundsRead = new WeakSet();
let closed = savedClosed();  // null until this browser has a record
let settledKnown = false;
let waitTimer = 0;

function savedClosed() {
  try {
    const saved = JSON.parse(localStorage.getItem(CLOSED_STORE));
    return Array.isArray(saved?.closed) ? new Set(saved.closed) : null;
  } catch { return null; }
}

function remember(keys) {
  closed = new Set([...(closed || []), ...(savedClosed() || []), ...keys].slice(-CLOSED_MAX));
  try { localStorage.setItem(CLOSED_STORE, JSON.stringify({ closed: [...closed] })); } catch { /* This page still knows. */ }
}

const prName = number => (number ? `#${number}` : 'the PR');
const pushNumber = run => pullRequestKey(run.meta.prUrl || run.meta.prUrls?.[0]).split('#')[1];
const runHash = (run, page) => `#${encodeURIComponent(run.id)}${page ? `/${page}` : ''}`;
function openRunId() {
  const id = location.hash.slice(1).split('/')[0];
  try { return decodeURIComponent(id); } catch { return id; }
}

// What a review round on `run` has waiting for a press: its fixes to push, or
// else each review no round has answered, the newest first.
function roundOf(run) {
  const meta = run.meta || {};
  if (isReadOnlyChat(run)) return [];
  if (prPushPending(meta)) {
    return agentWorking(meta) ? [] : [{ key: `push:${run.id}:${meta.prFeedback.commit || meta.prFeedback.round || ''}`, run }];
  }
  if (prAddressBlocker(meta)) return [];
  return (meta.prReview?.waiting || []).map(review => ({ key: `review:${run.id}:${review.id}`, run, review }));
}

// The next step of each of the run's PRs, which its agent has no part in.
function nextOf(run) {
  const meta = run.meta || {};
  if (meta.remote === true) return [];
  // Work under way, or not on the PR yet, would change what is asked about or merged.
  const moving = agentWorking(meta) || prHasUnpushedCommits(meta);
  const done = ({ kind, url }) => (kind === 'ask' ? slackPostFor(url, meta.slackReviewPosts) : mergedHere(url));
  return (meta.prReview?.next || []).filter(next => !done(next) && (!moving || next.kind === 'nudge'))
    .map(next => ({ key: `${next.kind}:${run.id}:${next.kind === 'nudge' ? next.since : next.head}`, run, next }));
}

// The ones to show: a run's round alone, until it is dealt with.
function stillOpen(run) {
  const open = prompts => prompts.filter(({ key }) => !closed.has(key));
  const round = open(roundOf(run));
  return round.length ? round : open(nextOf(run));
}

// When a pop-up is due. Most are at once; a review waits for its plan, so its
// buttons act straight away, and Zerohands' own for its verdict, but only for
// so long.
function dueAt({ key, review }, now) {
  if (!review || due.has(key)) return now;
  if (!firstSeen.has(key)) firstSeen.set(key, now);
  const { state, startedAt } = review.plan || {};
  const planning = proactivePlanning().on && state !== 'ready' && state !== 'failed';
  const at = Math.max(now, planning ? (Date.parse(startedAt) || firstSeen.get(key)) + PLAN_WAIT_MS : 0,
    review.verdictPending ? firstSeen.get(key) + VERDICT_WAIT_MS : 0);
  if (at <= now) due.add(key);
  return at;
}

// Whether the round a push pop-up sums up has been read. The pop-up follows
// each read, so a reply edited meanwhile is counted too.
function roundRead(run) {
  const entry = roundEntry(run);
  entry.prompted = true;
  if (!roundsRead.has(entry)) {
    roundsRead.add(entry);
    entry.read.then(sync);
  }
  return Boolean(entry.round || entry.error);
}

// The plugin's terms for merging `next`, or null until they say it can be
// merged at the commit that was approved.
function mergeTerms(next) {
  const offer = mergeOffer(next.url, next.head, sync);
  return offer?.available && offer.headOid === next.head && mergeChoice(next.url, offer) ? offer : null;
}

// Whether a pop-up has all it says.
function readyToShow({ run, review, next }) {
  if (next) return next.kind !== 'merge' || Boolean(mergeTerms(next));
  return Boolean(review) || roundRead(run);
}

// ---------- what a pop-up says ----------
function reviewPopup(shown) {
  const { run, review } = shown;
  const pr = prName(review.number);
  const did = review.kind === 'changes' ? 'requested changes' : `left a ${review.bot ? 'review' : 'comment'}`;
  const plan = review.plan?.state === 'planning' ? 'Orc is still planning the answers' : proactivePlanText(review.plan);
  const fixAll = PR_ADDRESS_CHOICES.find(choice => choice.value === PR_ADDRESS_FIX_ALL);
  const ask = PR_ADDRESS_CHOICES.find(choice => choice !== fixAll);
  const answer = choice => ({ label: choice.label, busy: 'Starting…', send: () => answerReview(shown.run, shown.review, choice, 'Pop-up'),
    done: ({ page, error }) => {
      if (error) {
        toast(`Orc planned the answers on ${pr} but could not send them`, { tone: 'error', kind: 'prose', detail: error,
          actions: [{ label: 'Open the plan', onClick: () => { location.hash = runHash(run, page); } }] });
      } else if (page) location.hash = runHash(run, page);
      else toast(choice === fixAll ? `Orc is fixing the review on ${pr}` : `Orc is planning the answers on ${pr}`, { tone: 'success' });
    } });
  return { title: `${review.who} ${did} on ${pr}`, detail: plan && `${plan[0].toUpperCase()}${plan.slice(1)}.`,
    actions: [answer(fixAll), answer(ask)] };
}

function pushPopup(shown) {
  const { run } = shown;
  const pr = prName(pushNumber(run));
  const entry = roundEntry(run);
  const did = outcomesText(entry.round?.threads || []);
  return { title: `Fixes ready to push to ${pr}`,
    detail: [did && `${did}.`, `${pushText(run, entry)}.`, shotsStaleText(run.meta)].filter(Boolean).join(' '),
    actions: [
      { label: prPushButton(run.meta, pushPick(run.id)).label, busy: 'Pushing…',
        send: () => pushToPr(shown.run, pushPick(run.id), 'Pop-up'),
        done: ({ asked, notice }) => toast(asked ? `Orc is pushing to ${pr}` : `Pushed to ${pr}`,
          { tone: notice ? 'error' : 'success', kind: 'prose', detail: notice }) },
      { label: 'See fixes', open: runHash(run, PR_COMMENTS_TAB) },
    ] };
}

const seePr = next => ({ label: 'See PR', href: next.url });

function askPopup(shown) {
  const { next } = shown;
  const pr = prName(next.number);
  shown.message ??= slackMessageBox(next);
  return { title: `${pr} passed Zerohands`, tone: 'success', content: shown.message, detail: `Posts to #${next.channel} as you.`,
    actions: [
      { label: 'Ask for review', busy: 'Posting…',
        send: async () => {
          const text = slackMarkdown(shown.message);
          if (!text) return { error: 'Write a message to post.' };
          trackUsage('chat.slack-ask-post', 'Pop-up › Post review ask to Slack');
          return postReviewAsk(next.url, next.channel, text);
        },
        done: () => toast(`Asked for review of ${pr} in #${next.channel}`, { tone: 'success' }) },
      seePr(next),
    ] };
}

function nudgePopup({ next }) {
  const pr = prName(next.number);
  const asked = `Asked in #${next.channel} ${stampInSentence(new Date(next.postedAt))}`;
  const nudged = next.nudgedAt ? `, nudged ${stampInSentence(new Date(next.nudgedAt))}` : '';
  return { title: `No one has picked up ${pr}`, detail: `${asked}${nudged}. Nudge posts ${next.text} in that thread.`,
    actions: [
      { label: 'Nudge', busy: 'Posting…',
        send: () => {
          trackUsage('chat.slack-nudge', 'Pop-up › Nudge review post in Slack');
          return postNudge(next.url);
        },
        done: () => toast(`Nudged ${pr} in #${next.channel}`, { tone: 'success' }) },
      ...(next.permalink ? [{ label: 'Open in Slack', href: next.permalink }] : []),
    ] };
}

// "It's stacked on #497, which still has checks running."
function holdText({ how, repo, number, why }, next) {
  const [ownRepo] = pullRequestKey(next.url).split('#');
  const name = repo.toLowerCase() === ownRepo ? `#${number}` : `${repo.split('/').pop()}#${number}`;
  return `It's ${how === 'stacked' ? 'stacked on' : 'linked with'} ${name}, which ${why}.`;
}

// Merge turns the pop-up into its own confirmation, and only that one merges.
function mergePopup(shown) {
  const { next } = shown;
  const offer = shown.offer = mergeTerms(next) || shown.offer;
  const { method, label } = mergeChoice(next.url, offer);
  const pr = prName(next.number);
  const base = offer.into || next.base;
  if (shown.confirming) {
    return { title: `${label} ${pr}?`, detail: mergeWarning(base, base === next.base ? '' : next.base),
      actions: [
        { label, busy: 'Merging…',
          send: async () => {
            trackUsage('chat.merge-pr', 'Pop-up › Merge pull request', { method });
            return { error: await sendMerge(next.url, { head: next.head, method, base }) };
          },
          done: () => toast(`Merged ${pr} into ${base}`, { tone: 'success' }) },
        { label: 'Cancel', confirm: false },
      ] };
  }
  const checks = offer.checksPassed;
  const passed = !checks ? '' : checks === 1 ? ', and its check passed' : `, and all ${checks} checks passed`;
  return { title: `${pr} is approved`, tone: 'success',
    detail: [`${peopleText(next.by)} approved it${next.beforeLastCommit ? ' before its last commit' : ''}${passed}.`, ...next.notReady.map(other => holdText(other, next))].join(' '),
    actions: [{ label, confirm: true }, seePr(next)] };
}

const NEXT_POPUPS = { ask: askPopup, nudge: nudgePopup, merge: mergePopup };
const popupFor = shown => (shown.next ? NEXT_POPUPS[shown.next.kind] : shown.review ? reviewPopup : pushPopup)(shown);

// ---------- on screen ----------
function draw(shown) {
  const { title, tone = 'info', content = null, detail, actions: presses } = popupFor(shown);
  // Once the work has gone, only why Orc refused is left, with nothing to press again.
  const actions = shown.gone ? [{ label: 'Open run', open: runHash(shown.run) }] : presses;
  const options = {
    description: shown.run.meta.title || shown.run.id, content: shown.gone ? null : content, detail: shown.error || detail,
    tone: shown.error ? 'error' : shown.pressed ? 'loading' : tone, kind: 'prose', duration: Infinity,
    actions: actions.map(action => ({
      label: shown.pressed === action.label ? action.busy : action.label, disabled: Boolean(shown.pressed),
      href: action.href, dismiss: Boolean(action.open), onClick: (_toast, event) => act(shown, action, event),
    })),
  };
  if (content) content.contentEditable = String(!shown.pressed);
  const signature = JSON.stringify([title, options, shown.pressed]);
  if (shown.toast && shown.signature === signature) return;
  shown.signature = signature;
  if (shown.toast) shown.toast.update({ title, ...options });
  else shown.toast = toast(title, { ...options, onDismiss: () => closedByHand(shown) });
}

function act(shown, action, event) {
  const now = Date.now();
  const settling = now - (shown.turnedAt || 0) < CONFIRM_SETTLE_MS;
  const turns = 'confirm' in action;
  if (settling || turns) shown.turnedAt = now;
  // See PR takes Cancel's place, and is a link.
  if (settling) event.preventDefault();
  if (settling || action.href) return;
  if (action.open) { location.hash = action.open; return; }
  if (!turns) { press(shown, action); return; }
  shown.confirming = action.confirm;
  shown.error = '';
  draw(shown);
}

// Closing it counts as an answer, unless a press is out, whose result decides.
function closedByHand(shown) {
  shown.toast = null;
  if (shown.pressed || showing.get(shown.key) !== shown) return;
  showing.delete(shown.key);
  remember([shown.key]);
  // What this one was holding back comes now.
  sync();
}

function leave(shown) {
  showing.delete(shown.key);
  shown.toast?.dismiss();
}

// Sends one press. Its button says so at once, and the others stop until Orc
// answers. Refused, the pop-up says why and gives them back.
async function press(shown, action) {
  shown.pressed = action.label;
  shown.error = '';
  draw(shown);
  const result = await action.send();
  shown.pressed = '';
  if (result.error && !result.page) {
    shown.error = result.error;
    shown.confirming = false;
    // The run may have moved on while the press was out.
    sync();
    return;
  }
  leave(shown);
  remember([shown.key]);
  action.done(result);
}

function sync() {
  if (!runsLoaded || !settledKnown) return;
  const on = window.ORC_REVIEW_PROMPTS !== false;
  if (!closed) remember(runs.flatMap(run => [...roundOf(run), ...nextOf(run)]).map(({ key }) => key));
  const waiting = on ? runs.flatMap(stillOpen) : [];
  const now = Date.now();
  const wanted = new Map();
  let next = Infinity;
  // The newest run is first in the list and last to pop up, which puts it in front.
  for (const prompt of waiting.reverse()) {
    if (isSettledByHand(prompt.run.id)) continue;
    const at = dueAt(prompt, now);
    if (at > now) next = Math.min(next, at);
    else if (prompt.run.id !== openRunId()) {
      if (readyToShow(prompt)) wanted.set(prompt.key, prompt);
    } else if (document.hasFocus()) remember([prompt.key]);
  }
  for (const [key, shown] of showing) {
    if (wanted.has(key) || shown.pressed) continue;
    // Why Orc refused stays to be read, though the work may since have gone.
    const { id } = shown.run;
    if (!on || !shown.error || closed.has(key) || id === openRunId() || isSettledByHand(id)) leave(shown);
    else {
      shown.gone = true;
      draw(shown);
    }
  }
  for (const [key, prompt] of wanted) {
    const shown = showing.get(key) || { pressed: '', error: '', toast: null };
    showing.set(key, Object.assign(shown, prompt, { gone: false }));
    if (!shown.pressed) draw(shown);
  }
  clearTimeout(waitTimer);
  if (next !== Infinity) waitTimer = setTimeout(sync, next - now);
}

export function startReviewPrompts() {
  for (const name of ['orc:runs', 'orc:settled-changed']) document.addEventListener(name, sync);
  for (const name of ['hashchange', 'focus', 'orc-config-changed']) window.addEventListener(name, sync);
  window.addEventListener('storage', event => {
    if (event.key !== CLOSED_STORE) return;
    closed = savedClosed() || closed;
    sync();
  });
  // A run settled from another device must not pop up before its mark is read.
  syncSettledRuns().then(() => { settledKnown = true; sync(); });
}
