// The next press on another run, brought to whichever run is open. A plan to
// start, a build to ship and a review to read come from run-prompts.js. The
// rest are for the run's pull request. When a review lands, or people's
// comments wait, a pop-up offers Fix everything and Address feedback, with the
// comments' words; when that round's fixes are ready, one offers their push.
// Then one for each step ui/pr_next.py finds waiting: asking for a review,
// with a button for each place Pull requests settings has to ask,
// nudging a post no one has picked up, and merging. The alert that Zerohands
// passed your PR brings its ask at once, run or no run. Nothing here starts by
// itself: each button is the person's own press, sent the way the run's own
// page sends it.
//
// A pop-up stays until it is pressed or closed, its run is opened, or the work
// is done somewhere else. What was closed is kept in this browser, and every
// open window follows it. What was already waiting the first time a browser
// opens Orc stays quiet. Settings > Sounds > Alerts turns the pop-ups off.
import { esc, pullRequestKey, runs, runsLoaded, stampInSentence, toast } from './core.js';
import { answerReview, isReadOnlyChat, pushToPr } from './chat.js';
import { mergeChoice, mergeOffer, mergeWarning, mergedHere, sendMerge } from './chat-pr-merge.js';
import { askMessage, postNudge, postReviewAsk, slackMarkdown, slackMessageBox, slackOffer, slackPostFor } from './chat-slack-ask.js';
import { isSettledByHand, syncSettledRuns } from './filters.js';
import { peopleText } from './pr-badge.js';
import { PR_COMMENTS_TAB } from './pr-review-state.js';
import { outcomesText, pushText, roundEntry } from './pr-round-card.js';
import { pushPick } from './push-split.js';
import { commentPlace } from './review-comment.js';
import { PR_ADDRESS_CHOICES, PR_ADDRESS_FIX_ALL, agentWorking, attentionDeferred, prAddressBlocker, prHasUnpushedCommits, prPushButton, prPushPending, prRoundBlocker, shotsStaleText } from './run-presentation.js';
import { carryNote, countReady, forgetGates, forgetNote, gateFacts, gateOf, gatePopup, rereadGates } from './run-prompts.js';
import { trackUsage } from './usage-tracking.js';

// Zerohands' own review waits this long for Orc to read whether it was a pass,
// which asks for nothing.
const VERDICT_WAIT_MS = 60_000;
// A double press on Merge must not also press the confirmation that takes its place.
const CONFIRM_SETTLE_MS = 500;
const CLOSED_MAX = 1000;
const CLOSED_STORE = `orcReviewPrompts:${window.ORC_INSTANCE?.runsDir || ''}`;

// Where the asks that came with alerts stay, so a reload brings them back.
const ASKS_STORE = `orcReviewAsks:${window.ORC_INSTANCE?.runsDir || ''}`;

const showing = new Map();   // key -> the pop-up on screen
const alerted = new Map();   // key -> the ask an alert brought, until its PR moves on
const firstSeen = new Map(); // review key -> when this page first saw it
const due = new Set();       // reviews whose wait is over
const roundsRead = new WeakSet();
let closed = savedClosed();  // null until this browser has a record
let gatesSeen = Boolean(saved()?.gates); // whether it has one of the runs that stopped at a gate
let settledKnown = false;
let waitTimer = 0;

function saved() {
  try { return JSON.parse(localStorage.getItem(CLOSED_STORE)); } catch { return null; }
}

function savedClosed() {
  const list = saved()?.closed;
  return Array.isArray(list) ? new Set(list) : null;
}

function remember(keys) {
  closed = new Set([...(closed || []), ...(savedClosed() || []), ...keys].slice(-CLOSED_MAX));
  try { localStorage.setItem(CLOSED_STORE, JSON.stringify({ closed: [...closed], gates: gatesSeen })); } catch { /* This page still knows. */ }
}

const prName = number => (number ? `#${number}` : 'the PR');
const pushNumber = run => pullRequestKey(run.meta.prUrl || run.meta.prUrls?.[0]).split('#')[1];
const runHash = (run, page) => `#${encodeURIComponent(run.id)}${page ? `/${page}` : ''}`;
function openRunId() {
  const id = location.hash.slice(1).split('/')[0];
  try { return decodeURIComponent(id); } catch { return id; }
}

// What closing a pop-up closes: each comment it brought, so it stays closed
// when one of them is answered elsewhere, and comes back for a new one.
const closes = ({ key, run, review }) => (review?.comments
  ? review.id.slice('open:'.length).split(',').map(id => `review:${run.id}:open:${id}`) : [key]);
// Only dismiss pop-ups for the decisions actually shown on Waiting on you.
export const markSeen = prompts => {
  const keys = prompts.flatMap(closes);
  if (keys.some(key => !closed?.has(key))) remember(keys);
};
const isClosed = prompt => closes(prompt).every(key => closed.has(key));

const reviewPrompt = run => review => ({ key: `review:${run.id}:${review.id}`, run, review });

// People's comments on the run's PRs that wait for an answer. Theirs is the
// one round that can start while fixes wait for their push, and joins them.
function commentsOf(run) {
  const meta = run.meta || {};
  if (isReadOnlyChat(run) || prAddressBlocker(meta)) return [];
  return (meta.prReview?.waiting || []).filter(review => review.comments).map(reviewPrompt(run));
}

// What else a review round on `run` has waiting for a press: its fixes to
// push, or each review no round has answered, the newest first.
function roundOf(run) {
  const meta = run.meta || {};
  if (isReadOnlyChat(run)) return [];
  if (prPushPending(meta)) {
    return agentWorking(meta) ? [] : [{ key: `push:${run.id}:${meta.prFeedback.commit || meta.prFeedback.round || ''}`, run }];
  }
  if (prRoundBlocker(meta)) return [];
  return (meta.prReview?.waiting || []).filter(review => !review.comments).map(reviewPrompt(run));
}

const askKey = ({ url, head }, run) => `ask:${run.id || url}:${head}`;
const nextKey = (next, run) => (next.kind === 'ask' ? askKey(next, run) : `${next.kind}:${run.id}:${next.kind === 'nudge' ? next.since : next.head}`);
// Work under way, or not on the PR yet, would change what is asked about or merged.
const moving = meta => agentWorking(meta) || prHasUnpushedCommits(meta);

// The next step of each of the run's PRs, which its agent has no part in.
function nextOf(run) {
  const meta = run.meta || {};
  if (meta.remote === true) return [];
  const done = ({ kind, url, asks }) => (kind === 'ask' ? !asks?.length || slackPostFor(url, meta.slackReviewPosts) : mergedHere(url));
  return (meta.prReview?.next || []).filter(next => !done(next) && (next.kind === 'nudge' || !moving(meta)))
    .map(next => ({ key: nextKey(next, run), run, next }));
}

function savedAsks() {
  try {
    const asks = JSON.parse(localStorage.getItem(ASKS_STORE));
    return Array.isArray(asks) ? asks.filter(({ next }) => next?.url && next.asks?.length) : [];
  } catch { return []; }
}

function saveAsks() {
  const asks = [...alerted.values()].map(({ run, next, quote }) => ({ runId: run.id, next, quote }));
  try { localStorage.setItem(ASKS_STORE, JSON.stringify(asks)); } catch { /* This page still knows. */ }
}

const runOrNone = id => runs.find(item => item.id === id) || { id: id || '', meta: {} };

// The asks that came with an alert. Each goes once its PR no longer waits to be
// asked about at that commit: it was asked, approved, merged or pushed to.
function alertedAsks() {
  const open = [];
  for (const [key, entry] of alerted) {
    const run = entry.run = runs.find(item => item.id === entry.run.id) || entry.run;
    const meta = run.meta || {};
    const { next } = entry;
    const offer = slackOffer(next.url, sync);
    // The plugin's list can be older than the alert, so it counts once it has caught up.
    const ready = offer?.state === 'ready';
    const waits = ready && offer.waitsAt === next.head;
    if (waits) Object.assign(entry, { listed: true, next: { ...next, asks: offer.asks } });
    if (closed.has(key) || mergedHere(next.url) || slackPostFor(next.url, meta.slackReviewPosts)
      || (waits && !offer.asks?.length)
      || (ready && !waits && (entry.listed || offer.readAt > next.at))) {
      alerted.delete(key);
      saveAsks();
    } else if (!moving(meta) && (ready || !entry.restored)) open.push({ key, run, next: entry.next });
  }
  return open;
}

// An alert that Zerohands passed your PR. Taken here, it needs no pop-up of its
// own, and one whose ask you have seen or closed already stays in the bell.
function takeAlert(event) {
  const { quote, runId, ...next } = event.detail;
  const run = runOrNone(runId);
  const key = askKey(next, run);
  if (window.ORC_REVIEW_PROMPTS === false) return;
  event.preventDefault();
  if (closed?.has(key)) return;
  alerted.set(key, { run, next, quote });
  saveAsks();
  sync();
}

// The ones to show: what people said first, then a run's round, then what it
// stopped for, then what is next, each until it is dealt with. Fixes wait
// behind comments, since one push then sends both.
// Closing a pop-up silences it, but leaves the decision on Waiting on you.
export function promptsFor(run, open = prompts => prompts) {
  const comments = open(commentsOf(run));
  const round = comments.length && prPushPending(run.meta || {}) ? [] : open(roundOf(run));
  if (comments.length || round.length) return [...comments, ...round];
  const gate = open(gateOf(run));
  return gate.length ? gate : open(nextOf(run));
}

// When a pop-up is due. Most are at once; Zerohands' own review waits for its
// verdict, but only for so long.
function dueAt({ key, review }, now) {
  if (!review || due.has(key)) return now;
  if (!firstSeen.has(key)) firstSeen.set(key, now);
  const at = review.verdictPending ? Math.max(now, firstSeen.get(key) + VERDICT_WAIT_MS) : now;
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
function readyToShow(prompt) {
  const { run, review, next } = prompt;
  if (prompt.gate) return Boolean(prompt.facts = gateFacts(prompt, sync));
  if (next) return next.kind !== 'merge' || Boolean(mergeTerms(next));
  return Boolean(review) || roundRead(run);
}

// ---------- what a pop-up says ----------
// The start of each comment, and where it is, for the pop-up that asks about them.
function commentsBox(review) {
  const box = document.createElement('div');
  box.className = 'toast-comments';
  const alone = review.count === 1;
  box.innerHTML = review.comments.map(comment => {
    const by = [alone ? '' : esc(comment.author), comment.path ? `<code>${esc(commentPlace(comment))}</code>` : ''].filter(Boolean).join(' on ');
    return `<p>${by ? `<span class="toast-comment-by">${by}</span>` : ''}${esc(comment.body)}</p>`;
  }).join('') + (review.count > review.comments.length ? `<p class="toast-comment-by">and ${review.count - review.comments.length} more</p>` : '');
  return box;
}

export function reviewTitle(review) {
  const did = review.count > 1 ? `left ${review.count} comments` : review.kind === 'changes' ? 'requested changes' : `left a ${review.bot ? 'review' : 'comment'}`;
  return `${review.who} ${did} on ${prName(review.number)}`;
}

function reviewPopup(shown) {
  const { review } = shown;
  const pr = prName(review.number);
  if (review.comments) shown.said ??= commentsBox(review);
  const fixAll = PR_ADDRESS_CHOICES.find(choice => choice.value === PR_ADDRESS_FIX_ALL);
  const ask = PR_ADDRESS_CHOICES.find(choice => choice !== fixAll);
  const answer = choice => ({ label: choice.label, busy: 'Starting…', send: () => answerReview(shown.run, shown.review, choice, 'Pop-up'),
    done: () => toast(choice === fixAll ? `Orc is fixing the review on ${pr}` : `Orc is planning the answers on ${pr}`, { tone: 'success' }) });
  return { title: reviewTitle(review), content: shown.said,
    actions: [answer(fixAll), answer(ask)] };
}

function pushPopup(shown) {
  const { run } = shown;
  const pr = prName(pushNumber(run));
  const entry = roundEntry(run);
  const did = outcomesText(entry.round?.threads || []);
  const fixes = runHash(run, PR_COMMENTS_TAB);
  return { title: `Fixes ready to push to ${pr}`, opens: fixes,
    detail: [did && `${did}.`, `${pushText(run, entry)}.`, shotsStaleText(run.meta)].filter(Boolean).join(' '),
    actions: [
      { label: prPushButton(run.meta, pushPick(run)).label, busy: 'Pushing…',
        send: () => pushToPr(shown.run, pushPick(run), 'Pop-up'),
        done: ({ asked, notice }) => toast(asked ? `Orc is pushing to ${pr}` : `Pushed to ${pr}`,
          { tone: notice ? 'error' : 'success', kind: 'prose', detail: notice }) },
      { label: 'See fixes', open: fixes },
    ] };
}

const seePr = next => ({ label: 'See PR', href: next.url });

// What a button adds around the words in the box, so nothing posts unseen.
const asksWith = ask => {
  const words = askMessage(ask, '…').replace(/[*_~`]/g, '').replace(/\s+/g, ' ').trim();
  return words === '…' ? '' : `“${words.length > 60 ? `${words.slice(0, 59)}…` : words}” `;
};

// One button for each place to ask, so choosing who is the only press.
function askPopup(shown) {
  const { next, run } = shown;
  const pr = prName(next.number);
  const quote = alerted.get(shown.key)?.quote;
  shown.message ??= slackMessageBox(next);
  const [only, ...others] = next.asks;
  const place = word => ask => `${asksWith(ask)}${word} #${ask.channel}`;
  const detail = only.githubLabel
    ? ['Posts as you and labels the PR on GitHub:', ...next.asks.map(ask => ({
      tone: 'review-route', text: `${asksWith(ask)}#${ask.channel} · ${ask.githubLabel}`,
    }))]
    : others.length ? `Posts as you: ${next.asks.map(place('in')).join(' or ')}.` : `Posts ${place('to')(only)} as you.`;
  return { title: `${run.id ? pr : pullRequestKey(next.url).split('/').pop()} passed Zerohands`, tone: 'success', content: shown.message,
    ...(quote ? { description: quote } : run.id ? {} : { description: pullRequestKey(next.url).split('#')[0] }),
    detail,
    actions: [
      ...next.asks.map(ask => ({ label: ask.label, sends: `${ask.channel} ${ask.message} ${ask.githubLabel || ''}`, busy: 'Posting…',
        send: async () => {
          const words = slackMarkdown(shown.message);
          if (!words) return { error: 'Write a message to post.' };
          trackUsage('chat.slack-ask-post', 'Pop-up › Post review ask to Slack');
          return postReviewAsk(next.url, ask.channel, words, ask, next.head);
        },
        done: () => toast(`Asked for review of ${pr} in #${ask.channel}`, { tone: 'success' }) })),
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
    return { title: `${label} ${pr}?`, opens: null, detail: mergeWarning(base, base === next.base ? '' : next.base),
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
const popupFor = shown => (shown.gate ? gatePopup : shown.next ? NEXT_POPUPS[shown.next.kind] : shown.review ? reviewPopup : pushPopup)(shown, draw);

// What a press on the words opens: `opens`, or the run. The PR itself stands
// in for a run that is not here, or is already open.
function wordsOpen({ run, next }, opens = runHash(run)) {
  if (!opens || (run.id && run.id !== openRunId())) return opens ? { open: opens } : null;
  return next ? { href: next.url } : null;
}

// ---------- on screen ----------
function draw(shown) {
  const { title, tone = 'info', kind = 'prose', content = null, detail, field = null, toggle = null, description = shown.run.meta.title || shown.run.id, opens, actions: presses } = popupFor(shown);
  // Once the work has gone, or may have been done, only why is left, with nothing to press again.
  const over = shown.gone || shown.unsure;
  const actions = shown.actions = over ? [shown.run.id ? { label: 'Open run', open: runHash(shown.run) } : seePr(shown.next)] : presses;
  // A first button that now sends something else ignores a press meant for the
  // last one, and so does any that asks somewhere else. Words just typed turn it on purpose.
  const [lead] = actions;
  const sends = [lead.label, ...actions.filter(action => action.sends).map(action => `${action.label} ${action.sends}`)].join('\n');
  if (shown.sends && shown.sends !== sends && !lead.open && !lead.words) shown.turnedAt = Date.now();
  shown.sends = sends;
  const words = shown.pressed ? null : wordsOpen(shown, over ? undefined : opens);
  // act() closes the card itself, so a press it ignores leaves it up.
  const button = (action, current) => ({ href: action.href, dismiss: false, onClick: (_toast, event) => act(shown, current(), event) });
  const options = {
    description, open: words && button(words, () => words), content: over ? null : content, field: over ? null : field, detail: shown.error || detail,
    toggle: over ? null : toggle && { ...toggle, disabled: Boolean(shown.pressed) },
    tone: shown.error ? 'error' : shown.pressed ? 'loading' : tone, kind, duration: Infinity,
    actions: actions.map((action, index) => ({
      label: shown.pressed === action.label ? action.busy : action.label, disabled: Boolean(shown.pressed),
      ...button(action, () => shown.actions[index]),
    })),
  };
  if (content?.dataset.slackEditor) content.contentEditable = String(!shown.pressed);
  if (field) field.contentEditable = shown.pressed ? 'false' : 'plaintext-only';
  const signature = JSON.stringify([title, options, words, shown.pressed]);
  if (shown.toast && shown.signature === signature && shown.drawn === content) return;
  Object.assign(shown, { signature, drawn: content });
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
  if (action.open) {
    carryNote(shown);
    location.hash = action.open;
    shown.toast.dismiss();
    return;
  }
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
  if (shown.gate) forgetNote(shown.slot);
  remember(closes(shown));
  // What this one was holding back comes now.
  sync();
}

function leave(shown, follow) {
  if (shown.run.id === openRunId()) carryNote(shown);
  showing.delete(shown.key);
  if (!shown.toast) return;
  if (follow) follow(shown.toast);
  else shown.toast.dismiss();
}

// Sends one press. Its button says so at once, and the others stop until Orc
// answers. Refused, the pop-up says why and gives them back.
async function press(shown, action) {
  shown.pressed = action.label;
  shown.error = '';
  draw(shown);
  const result = await action.send().catch(error => ({ error: error.message }));
  shown.pressed = '';
  if (result.cancelled || result.error) {
    shown.error = result.error || '';
    shown.unsure = Boolean(result.unsure);
    shown.confirming = false;
    // The run may have moved on while the press was out.
    sync();
    return;
  }
  leave(shown, action.follow);
  remember(closes(shown));
  action.done?.(result);
  // Two builds ready is one now, and its buttons say so.
  sync();
}

function sync() {
  if (!runsLoaded || !settledKnown) return;
  const on = window.ORC_REVIEW_PROMPTS !== false;
  if (!closed || !gatesSeen) {
    const quiet = [...(closed ? [] : runs.flatMap(run => [...commentsOf(run), ...roundOf(run), ...nextOf(run)])),
      ...(gatesSeen ? [] : runs.filter(run => !isSettledByHand(run.id)).flatMap(gateOf))];
    gatesSeen = true;
    remember(quiet.flatMap(closes));
  }
  // An alert's ask is the newest news. Its run finds the same one a little later.
  const open = prompts => prompts.filter(prompt => !isClosed(prompt));
  const waiting = on ? [...alertedAsks(), ...runs.flatMap(run => promptsFor(run, open))] : [];
  forgetGates(new Set(waiting.map(prompt => prompt.slot)));
  const now = Date.now();
  const wanted = new Map();
  let next = Infinity;
  // The newest run is first in the list and last to pop up, which puts it in front.
  for (const prompt of waiting.reverse()) {
    if (isSettledByHand(prompt.run.id) || attentionDeferred(prompt.run.meta)) continue;
    const at = dueAt(prompt, now);
    // The page lists these itself. An alert may have no run on it yet.
    if (openRunId() === 'ready' && !alerted.has(prompt.key)) continue;
    if (at > now) next = Math.min(next, at);
    else if (prompt.run.id !== openRunId() || alerted.has(prompt.key)) {
      if (readyToShow(prompt)) wanted.set(prompt.key, prompt);
    } else if (document.hasFocus()) remember(closes(prompt));
  }
  countReady([...wanted.values()].filter(({ gate }) => gate === 'ship').length);
  for (const [key, shown] of showing) {
    if (wanted.has(key) || shown.pressed) continue;
    // Refused because the run has something newer, which now takes its place.
    const newer = shown.gate && [...wanted.values()].find(prompt => prompt.slot === shown.slot);
    if (newer) {
      showing.delete(key);
      shown.unsure = false;
      shown.turnedAt = now;
      showing.set(newer.key, shown);
      continue;
    }
    // Why Orc refused stays to be read, though the work may since have gone.
    const { id } = shown.run;
    if (!on || !shown.error || isClosed(shown) || [id, 'ready'].includes(openRunId()) || isSettledByHand(id) || attentionDeferred(shown.run.meta)) leave(shown);
    else {
      shown.gone = true;
      draw(shown);
    }
  }
  // A press still out keeps its card, and what is newer takes it over once Orc answers.
  const pressed = new Map([...showing.values()].filter(shown => shown.gate && shown.pressed).map(shown => [shown.slot, shown.key]));
  for (const [key, prompt] of wanted) {
    if ((pressed.get(prompt.slot) ?? key) !== key) continue;
    const shown = showing.get(key) || { pressed: '', error: '', toast: null };
    showing.set(key, Object.assign(shown, prompt, { gone: false }));
    if (!shown.pressed) draw(shown);
  }
  clearTimeout(waitTimer);
  if (next !== Infinity) waitTimer = setTimeout(sync, next - now);
}

export function startReviewPrompts() {
  // They wait for the plugin's word that their PR still does.
  for (const { runId, next, quote } of savedAsks()) {
    const run = { id: runId || '', meta: {} };
    alerted.set(askKey(next, run), { run, next, quote, restored: true });
  }
  for (const name of ['orc:runs', 'orc:settled-changed', 'orc:run-changed']) document.addEventListener(name, sync);
  document.addEventListener('orc:review-ask', takeAlert);
  for (const name of ['focus', 'orc-config-changed', 'orc-ship-choice-changed']) window.addEventListener(name, rereadGates);
  for (const name of ['hashchange', 'focus', 'orc-config-changed', 'orc-ship-choice-changed']) window.addEventListener(name, sync);
  window.addEventListener('storage', event => {
    if (event.key !== CLOSED_STORE) return;
    closed = savedClosed() || closed;
    gatesSeen ||= Boolean(saved()?.gates);
    sync();
  });
  // A run settled from another device must not pop up before its mark is read.
  syncSettledRuns().then(() => { settledKnown = true; sync(); });
}
