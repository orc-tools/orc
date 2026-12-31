// The next press on another run that has stopped for one: a plan to start, a
// build to ship, a review to read. review-prompts.js brings each over whichever
// run is open, in one queue with what its pull requests wait for; this file
// says when a run has one, what it says and what its buttons send.
//
// Each is for one version of what it shows: a plan and a build by the digest
// the host lists on the run's row (gate_digest in ui/serve.py), a review by its
// result. A press sends that digest, and the host refuses it once it is stale.
import { CHAT_KEY, fileUrl, pushedMerge, runById, startWorkLabel, submitKey, toast } from './core.js';
import { mountPlanBuilds } from './plan-builds.js';
import { clearPlanStart, sendPlanStart } from './plan-launch.js';
import {
  PLAN_SOURCE, planBuildsDraftKey, planDraftJoin, planDraftKey, planFirstChange, planFirstStart, planModel, planPictures, planPlain, planProjectName,
  planShipOn,
} from './plan-model.js';
import { revisePlan } from './plan-revise.js';
import { holdPlanStart } from './plan-starts.js';
import { loadStyle } from './lazy-css.js';
import { PR_PANEL, prPanelAvailable } from './pr-panel-state.js';
import { loadPrReview, prDraftFile, reviewTabHref } from './pr-review-state.js';
import { agentWorking, finalReadyLabel, isDesignRun, isMergeQueued, isPlanningComplete, isPlanReady, isPlanRevising, planStopReason, prPushPending } from './run-presentation.js';
import { afterGoingTo } from './screen-change.js';
import { readSessionDraft, saveSessionDraft } from './session-draft.js';
import { proof, readOffer, runTitle as titleOf, sayShipping, ship } from './ship-offer.js';
import { destinationNeeded, loadShipWhenDone, savePlansShip } from './ship-when-done.js';
import { trackUsage } from './usage-tracking.js';

const BUILDS_WAIT_MS = 5000;
const runHash = (run, page) => `#${encodeURIComponent(run.id)}${page ? `/${page}` : ''}`;

// What `run` waits at its gate with, if a pop-up can bring it. `slot` stays
// the same from one version to the next, and `key` does not.
export function gateOf(run) {
  const meta = run.meta || {};
  if (meta.remote === true || meta.status !== 'awaiting-gate' || meta.pendingQuestion || meta.questionCount) return [];
  const gate = (kind, version) => [{ gate: kind, slot: `${kind}:${run.id}`, key: `${kind}:${run.id}:${version}`, version, run }];
  const { review } = meta;
  if (review?.mode === 'flag') return review.resultDigest && !review.posted ? gate('verdict', review.resultDigest) : [];
  // Work under way could still change what is there to start or ship.
  if (!meta.gateDigest || agentWorking(meta)) return [];
  if (isPlanningComplete(meta)) return isPlanReady(meta) && !isPlanRevising(meta) ? gate('plan', meta.gateDigest) : [];
  return prPushPending(meta) || isMergeQueued(meta) ? [] : gate('ship', meta.gateDigest);
}

// ---------- what each one needs to know ----------
// Read once for each version of the run, and again when a setting changes.
// Until then the pop-up waits, so nothing in it moves once it shows.
const known = new Map(); // slot -> { stamp, key, facts }
let settingsRead = 0;
export const rereadGates = () => { settingsRead += 1; };
const reread = slot => { const entry = known.get(slot); if (entry) entry.stamp = ''; };

export function forgetGates(slots) {
  for (const slot of known.keys()) if (!slots.has(slot)) known.delete(slot);
}

// What the pop-up for `prompt` says, or null while it is read and for one that
// should not come. `changed` runs when that is known.
export function gateFacts({ gate, slot, key, run }, changed) {
  if (gate === 'verdict') return verdictFacts(run, changed);
  const entry = known.get(slot) || {};
  known.set(slot, entry);
  const stamp = JSON.stringify([key, run.mtime, settingsRead]);
  if (entry.stamp !== stamp) {
    entry.stamp = stamp;
    const before = entry.key === key ? entry.facts : null;
    (gate === 'plan' ? planFacts : shipFacts)(run, before).then(facts => {
      if (entry.stamp !== stamp) return;
      Object.assign(entry, { key, facts });
      changed();
    }, () => { if (entry.stamp === stamp) entry.stamp = ''; }); // Asked again with the next run list.
  }
  return entry.key === key ? entry.facts : null;
}

async function answered(response) {
  if (!response.ok) throw new Error(`the server answered ${response.status}`);
  return response;
}

// Opens `run` with its picture viewer on the picture that was pressed.
function openPicture(run, items, at) {
  afterGoingTo(run.id, () => window.postMessage({ type: 'orc-lightbox', items, i: at }, location.origin));
}

// With several builds ready, their pop-ups lead to Waiting on you, where they
// can all be looked through. review-prompts.js counts the ones on screen.
let readyCount = 0;
export const countReady = count => { readyCount = count; };
const severalReady = () => readyCount > 1;

function pictureButton(image, onPress) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'toast-shot';
  button.setAttribute('aria-label', `Open ${image.alt || 'picture'}`);
  button.append(image);
  button.addEventListener('click', () => {
    trackUsage('run.popup-picture', 'Pop-up › Open picture');
    onPress();
  });
  return button;
}

// Only a plan's mockup has its own viewer. Build previews open with the card.
async function drawn(shots, before, open, items) {
  await loadStyle('/run-prompts.css');
  const pictures = JSON.stringify([shots, items]);
  if (before?.pictures === pictures) return { pictures, content: before.content };
  const images = await Promise.all(shots.map(async ({ src, alt }) => {
    const image = Object.assign(new Image(), { src, alt, className: 'toast-picture', draggable: false });
    try { await image.decode(); } catch { return null; }
    return open ? pictureButton(image, () => open(src)) : image;
  }));
  let content = images.at(-1) || null;
  if (images.length === 2 && images.every(Boolean)) {
    content = document.createElement('div');
    content.className = 'toast-pair';
    content.append(...images.map((image, at) => {
      const figure = document.createElement('figure');
      figure.append(Object.assign(document.createElement('figcaption'), { textContent: shots[at].caption }), image);
      return figure;
    }));
  }
  return { pictures, content };
}

async function planFacts(run, before) {
  const [source, ship] = await Promise.all([
    fetch(fileUrl(run.id, PLAN_SOURCE), { cache: 'no-store' }).then(answered).then(response => response.text()),
    loadShipWhenDone(run.id),
  ]);
  if (!ship) throw new Error('Orc did not answer');
  // It starts itself, unless a build stopped with it for you to read.
  if (ship.enabled && !ship.error && !planStopReason(run.meta)) return null;
  const model = planModel(source);
  const progress = run.meta.planProgress || {};
  const pictures = planPictures(model, new URL(fileUrl(run.id, PLAN_SOURCE), location.href));
  const items = pictures.map(({ src, alt }) => ({ src, alt, label: alt, set: -1 }));
  return { source, ship, first: planFirstChange(model), start: planFirstStart(model, run.meta), whole: model.steps.length > 1,
    // Each of these is settled on the plan's own page.
    readOnly: isDesignRun(run.meta) || destinationNeeded(ship.destination) || Boolean(progress.started || progress.addedWork),
    ...await drawn(pictures.slice(1, 2), before, src => openPicture(run, items, items.findIndex(item => item.src === src)), items) };
}

function summaryLine(text) {
  return Object.assign(document.createElement('p'), { className: 'toast-summary', textContent: text });
}

async function shipFacts(run, before) {
  const offer = await readOffer(run);
  // Its row says when a newer build is there; this one waits for it.
  if (!offer) return null;
  const { before: was, after } = offer.pictures || {};
  const shots = [was && { src: fileUrl(run.id, was), alt: `${titleOf(run)}, before`, caption: 'Before' },
    after && { src: fileUrl(run.id, after), alt: `${titleOf(run)}${was ? ', after' : ''}`, caption: 'After' }].filter(Boolean);
  const facts = { offer, ...await drawn(shots, before) };
  const said = planPlain(offer.summary);
  if (!facts.content && said) facts.content = summaryLine(said);
  return facts;
}

function verdictFacts(run, changed) {
  if (!prDraftFile(run)) return null;
  const entry = loadPrReview(run, changed);
  // Kept while the pop-up shows it, like a round's (rememberReviewCard).
  entry.prompted = true;
  return ['drafting', 'ready'].includes(entry.model?.state) ? entry.model : null;
}

// ---------- what each one says ----------
// The box for what should change. Its words outlive a redraw, a newer version
// of the run and a reload, and are never part of a start: while there are any,
// the first button sends them instead.
const noteKey = slot => `orc-popup-note:${slot}`;
export const forgetNote = slot => saveSessionDraft(noteKey(slot), null);
// Opening the plan takes the words along, into its own message box.
export function carryNote({ gate, slot, run }) {
  const text = gate === 'plan' && readSessionDraft(noteKey(slot))?.text;
  if (!text) return;
  const draft = readSessionDraft(planDraftKey(run.id));
  saveSessionDraft(planDraftKey(run.id), { ...draft, message: planDraftJoin(draft?.message, text) });
  forgetNote(slot);
}
export const noteWords = ({ note }) => (note?.isConnected ? note.innerText : note?.textContent || '').trim();

export function noteBox(shown, redraw, submit) {
  if (shown.note) return shown.note;
  const placeholder = 'What should change?';
  const box = shown.note = document.createElement('div');
  box.className = 'toast-message toast-note';
  box.contentEditable = 'plaintext-only';
  box.dataset.placeholder = placeholder;
  box.setAttribute('role', 'textbox');
  box.setAttribute('aria-multiline', 'true');
  box.setAttribute('aria-label', placeholder);
  box.textContent = readSessionDraft(noteKey(shown.slot))?.text || '';
  box.addEventListener('input', () => {
    const text = noteWords(shown);
    // An emptied box keeps a line break, which would hide its placeholder.
    if (!text) box.replaceChildren();
    saveSessionDraft(noteKey(shown.slot), text ? { text } : null);
    redraw(shown);
  });
  box.addEventListener('keydown', event => {
    if (!submitKey(event) || event.shiftKey) return;
    event.preventDefault();
    if (!event.repeat && noteWords(shown)) submit(box);
  });
  return box;
}

function planPopup(shown, redraw) {
  const { run, facts } = shown;
  const read = { label: 'Read it', open: runHash(run) };
  const says = { title: `Plan ready: ${titleOf(run)}`, content: facts.content, detail: facts.first };
  if (facts.readOnly) return { ...says, actions: [read] };
  const field = noteBox(shown, redraw, box => box.closest('.toast').querySelector('.toast-action').click());
  const words = noteWords(shown);
  // A flip here shows until the facts are read again, which includes it.
  const on = facts.flipped ?? planShipOn({ found: facts.ship });
  const canShip = facts.ship.available !== false;
  const openPlan = { label: 'Open the plan', onClick: () => { location.hash = runHash(run); } };
  const lead = words
    ? { label: 'Revise plan', words: true, busy: 'Sending…', send: () => revise(run, facts.source, noteWords(shown)),
      done: ({ delivery }) => (delivery === 'send'
        ? toast(`Orc is revising the plan for ${titleOf(run)}`, { tone: 'success' })
        : toast('Your note is saved, but the plan’s session could not be reached', { tone: 'error', actions: [openPlan] })) }
    : { label: startWorkLabel(facts.start.count), busy: 'Starting…', send: () => start(run, facts, shown.version, canShip ? { autoMerge: on } : {}),
      done: () => toast(`Started ${titleOf(run)}`, { tone: 'success' }) };
  return { ...says, field, actions: [lead, read],
    // A revision starts nothing, so it has no use for the switch.
    toggle: canShip && !words ? { label: 'Ship when done', on, onFlip: next => flipShip(shown, next, redraw) } : null };
}

async function revise(run, source, words) {
  trackUsage('plan.revise', 'Pop-up › Revise plan');
  const reply = await revisePlan(run.id, source, words);
  if (!reply.error) forgetNote(`plan:${run.id}`);
  return reply;
}

async function flipShip(shown, on, redraw) {
  const { run, facts } = shown;
  shown.error = '';
  facts.flipped = on;
  const saving = savePlansShip(run.id, on, 'popup');
  redraw(shown);
  if (await saving) return;
  shown.error = 'Orc could not save this choice for the project’s next plans.';
  redraw(shown);
}

// The launch choices the plan's own page would send with nothing on it changed.
async function buildChoices(run) {
  const host = document.createElement('div');
  const builds = mountPlanBuilds(host, { meta: run.meta, labelId: 'run-prompt-builds', labelHidden: true, unifiedSwarm: true,
    draft: readSessionDraft(planBuildsDraftKey(run.id)), onPick: () => {} });
  if (!builds.ready) {
    await new Promise(resolve => {
      host.addEventListener('plan-builds-ready', resolve, { once: true });
      setTimeout(resolve, BUILDS_WAIT_MS);
    });
  }
  const error = builds.ready ? builds.blocker : 'Orc could not read this build’s settings. Try again.';
  const choices = builds.choices();
  builds.destroy();
  return { choices, error };
}

// Sends the plan page's own Start, for the plan that was shown and no other.
async function start(run, facts, digest, ship) {
  const { choices, error } = await buildChoices(run);
  if (error) return { error };
  const request = { ...facts.start.request, ...choices, ...ship, planDigest: digest };
  const current = () => {
    const meta = runById(run.id)?.meta;
    return meta?.gateDigest === digest && isPlanReady(meta) && !isPlanRevising(meta);
  };
  if (!await clearPlanStart(run, request, current)) return { cancelled: true };
  trackUsage('plan.start', 'Pop-up › Start run');
  const hold = holdPlanStart(run, { step: request.step || 0, whole: facts.whole });
  return { error: await sendPlanStart(run, request, hold) };
}

function shipPopup({ run, facts: { offer, content } }) {
  const { button } = offer;
  const more = severalReady() ? [{ label: 'Review all', open: `#ready/${encodeURIComponent(run.id)}` }]
    : prPanelAvailable(run) ? [{ label: 'Show PR', open: runHash(run, PR_PANEL) }] : [];
  const request = button?.request;
  const pushes = request?.action === 'enqueue-merge' && (request.shipAction === 'merge-and-push'
    || (!request.shipAction && request.pushAfterMerge));
  const accepted = pushes ? { follow: card => followPush(card, run, more) } : { done: () => sayShipping(titleOf(run)) };
  const lead = button
    ? { label: button.label, busy: button.busy, send: () => send(run, button), ...accepted }
    : { label: 'Open run', open: runHash(run) };
  return { title: `${offer.blocked ? 'Can’t ship yet' : 'Ready to ship'}: ${titleOf(run)}`, tone: offer.blocked ? 'info' : 'success', content, opens: severalReady() ? more[0].open : undefined,
    kind: pushes ? 'merge-push' : 'prose',
    detail: offer.blocked || [...proof(offer), ...(button?.note ? [' · ', button.note] : [])],
    actions: [lead, ...more] };
}

function pushProgress(meta) {
  if (meta.status === 'merged') {
    if (meta.postMergePending) return { label: 'Pushing…' };
    if (!meta.deliveryStatus || meta.deliveryStatus.checking) return { label: 'Checking push…', checking: true };
    if (pushedMerge(meta)) return { label: 'Merged and pushed', tone: 'success' };
    return { label: 'Merged locally', tone: 'info' };
  }
  if (meta.status === 'merging') return { label: 'Merging…' };
  if (isMergeQueued(meta)) return { label: finalReadyLabel(meta) };
  return { label: 'Merge stopped', tone: 'error' };
}

// Accepting the press only queues the merge. Keep its card and follow the same
// run list as Chat, even when several merges share one later push.
function followPush(card, run, more) {
  const link = runHash(run);
  const open = { onClick: () => { location.hash = link; } };
  const links = more.map(action => ({ label: action.label, onClick: () => { location.hash = action.open; } }));
  const stop = () => document.removeEventListener('orc:runs', update);
  let last;
  function update() {
    const meta = runById(run.id)?.meta;
    if (!meta || (meta.gateDigest && meta.gateDigest !== run.meta.gateDigest)) {
      stop();
      card.dismiss();
      return;
    }
    const { label, tone = 'loading', checking } = pushProgress(meta);
    if (label === last) return;
    last = label;
    const next = tone === 'error' || tone === 'info' ? [{ label: 'Open run', ...open }] : links;
    card.update({
      title: titleOf(run), open, tone,
      announcement: `${titleOf(run)}. ${label}`,
      actions: [{ label, disabled: true }, ...next],
      duration: checking ? 30000 : undefined,
      covers: event => !event.design && event.url === link && event.message === 'Merged',
      onDismiss: stop,
    });
    if (tone === 'success' || tone === 'error') stop();
    if (tone === 'success') celebratePush(card.element.querySelector('.toast-action'));
  }
  document.addEventListener('orc:runs', update);
  update();
}

function celebratePush(button) {
  button.classList.add('toast-pushed');
  const burst = document.createElement('span');
  burst.className = 'toast-confetti';
  burst.setAttribute('aria-hidden', 'true');
  for (const [x, y] of [[-36, -4], [-25, -26], [-14, -42], [2, -31], [15, -48], [27, -23],
    [41, -38], [57, -22], [-22, 12], [-8, 18], [9, -18], [-9, -16], [-37, -19]]) {
    const piece = document.createElement('i');
    piece.style.setProperty('--x', `${x}px`);
    piece.style.setProperty('--y', `${y}px`);
    piece.style.setProperty('--spin', `${x * 5}deg`);
    burst.append(piece);
  }
  button.prepend(burst);
}

async function send(run, button) {
  const reply = await ship(run.id, button, 'Pop-up');
  // Refused, so the build may have changed since the pop-up read it.
  if (reply.error) reread(`ship:${run.id}`);
  return reply;
}

// A review with comments still to go through is read in Chat, where Orc asks
// about each. Your review holds it once that is done.
function verdictPopup({ run, facts: { number, verdict, comments, state } }) {
  const drafting = state === 'drafting';
  const count = drafting ? comments.length : comments.filter(comment => comment.kept).length;
  const said = verdict && verdict[0].toUpperCase() + verdict.slice(1).replace(/[.\s]*$/, '.');
  const review = drafting ? runHash(run, CHAT_KEY) : reviewTabHref(run.id);
  return { title: `Your review of #${number} is ready`, description: titleOf(run), opens: review,
    detail: [said, count === 1 ? '1 comment.' : `${count || 'No'} comments.`].filter(Boolean).join(' '),
    actions: [{ label: 'Read review', open: review }] };
}

const POPUPS = { plan: planPopup, ship: shipPopup, verdict: verdictPopup };
// `redraw` draws `shown` again, after a word typed or a switch flipped.
export const gatePopup = (shown, redraw) => ({ description: planProjectName(shown.run.meta) || titleOf(shown.run), ...POPUPS[shown.gate](shown, redraw) });
