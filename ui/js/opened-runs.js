// The runs a conversation opened, as numbered rows under Chat's newest reply:
// where each one stands and its next action. The first that needs you is open,
// with its proof and pictures, and it ships or goes back from here.
import { announce, esc, stampInSentence } from './core.js';
import { countedRing } from './counted-ring.js';
import { compactAge, isSettledByHand, projectIconHtml } from './filters.js';
import { loadStyles } from './lazy-css.js';
import { reducedMotion } from './motion.js';
import { orderOpenedRuns, unblocksText, waitText } from './opened-runs-model.js';
import { openPairs, pairsChanged, sideLabels } from './picture-pairs.js';
import { planPlain, planProjectName, planProjectPath } from './plan-model.js';
import { ampReturnHtml, ampThreadLink, competingAmpPr } from './plugin-threads.js';
import { markSeen, promptsFor } from './review-prompts.js';
import { nextAction, openQuestions } from './run-next-action.js';
import { isBuildRun, isMerged } from './run-presentation.js';
import { forgetNote, noteBox, noteWords } from './run-prompts.js';
import { mergeShown, offerScreens, proofHtml, READ_AGAIN_MS, readOffer, requestChanges, runTitle, SHIP_SETTLE_MS, shipShown, shipState } from './ship-offer.js';

const PLACE = 'Opened runs';
const icon = (path, name = '') => `<svg class="${name}" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
const CHEVRON = icon('m5 9 7 7 7-7', 'opened-chevron');
const CHECK = icon('m5 12.5 4.5 4.5L19 7.5');
const LEADS_TO = icon('M6 4v10a4 4 0 0 0 4 4h8m-4-4 4 4-4 4');
// A closed row has room for the action alone. The open one says all of it.
const SHORT = { 'enqueue-merge': 'Merge', pr: 'Open PR', 'pr-push': 'Push to PR' };
const RING = { done: 'ready', asks: 'ask', waiting: 'waiting' };

// A run's orb: three rings that turn while it works, at angles and speeds drawn
// from its id, so each run keeps a shape of its own. The rings lean a third of a
// turn apart and start a third of a lap apart, so they never fold into one.
function orbRings(id) {
  let seed = 0;
  for (const ch of id) seed = (seed * 33 + ch.codePointAt(0)) % 9973;
  return [0, 1, 2].map(at => {
    const lap = 6 + (seed * (at + 3)) % 40 / 10;
    return `<i style="--lean:${at * 120 + seed % 120}deg;--lap:${lap}s;--from:${(-lap * (at / 3 + seed % 100 / 100)).toFixed(2)}s"></i>`;
  }).join('');
}
const ORB_SETTLE = { duration: 900, easing: 'cubic-bezier(.22, 1, .36, 1)' };

export const openedStylesReady = () => loadStyles(['/opened-runs.css', '/run-prompts.css']);

// Which row the reader opened or closed, for this window and past a reload.
const pickKey = id => `orcOpenedRun:${id}`;
function readPick(id) {
  try { return JSON.parse(sessionStorage.getItem(pickKey(id))); } catch { return null; }
}
function savePick(id, pick) {
  try {
    if (pick) sessionStorage.setItem(pickKey(id), JSON.stringify(pick)); else sessionStorage.removeItem(pickKey(id));
  } catch { /* The choice still holds while this Chat is open. */ }
}

function write(element, html) {
  if (element.drawnHtml === html) return;
  element.drawnHtml = html;
  const focused = element.contains(document.activeElement) ? document.activeElement.dataset.focusKey : null;
  element.innerHTML = html;
  if (focused) element.querySelector(`[data-focus-key="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
}

const look = ({ lead, quiet }) => `opened-button${lead ? ' is-lead' : ''}${quiet ? ' is-quiet' : ''}`;
const named = ({ name }) => (name ? ` aria-label="${esc(name)}" title="${esc(name)}"` : '');
const button = (act, label, how = {}) => `<button type="button" class="${look(how)}" data-act="${act}" data-focus-key="${act}"${how.disabled ? ' disabled' : ''}${named(how)}>${esc(label)}</button>`;
const link = (id, label, how = {}) => `<a class="${look(how)}" data-focus-key="${esc(label)}" href="#${encodeURIComponent(id)}${how.page ? `/${how.page}` : ''}"${named(how)}>${esc(label)}</a>`;

// `onDraw` follows a change this view made by itself, such as an offer that
// came back, and `onToggle` a press that grows or shrinks a row.
export function createOpenedRuns(runId, children, { onDraw = () => {}, onToggle = () => {} } = {}) {
  const element = document.createElement('div');
  element.className = 'chat-row chat-row-opened';
  element.innerHTML = `<section class="opened-runs" aria-label="Runs opened here">
    <div class="opened-head"></div>
    <div class="opened-panel"><ol class="opened-list"></ol><div class="opened-finished"></div></div></section>`;
  const [head, panel] = element.firstElementChild.children;
  const [list, finishedHost] = panel.children;
  const entries = new Map();
  let shown = [], finished = [];
  let pick = readPick(runId);
  let showFinished = false, merging = false, alive = true;
  let turnedAt = 0;             // When a press could last have met another run or build than it was meant for.
  let openedId = '';

  const wordsOf = entry => (entry.note ? noteWords(entry) : '');
  const canMerge = entry => !entry.run.owner && entry.kind === 'ready' && !entry.busy && !entry.done && !entry.unsure && !wordsOf(entry)
    && entry.shipButton?.request.action === 'enqueue-merge';

  // ---------- reading ----------
  // A new build gets its own offer and draft.
  const fresh = digest => ({ digest, read: false, reading: false, offer: null, shipButton: null, screens: [], slot: '',
    note: null, noting: false, busy: false, done: false, unsure: false, error: '', feedback: false });

  async function read(entry) {
    const { digest } = entry;
    const reading = {};
    entry.reading = reading;
    let offer = null, failed = false;
    try { offer = await readOffer(entry.run); } catch { failed = true; }
    if (!alive || entries.get(entry.id) !== entry || entry.digest !== digest || entry.reading !== reading) return;
    if (failed) {
      setTimeout(() => {
        if (entry.reading !== reading) return;
        entry.reading = false;
        if (alive) update();
      }, READ_AGAIN_MS);
      return;
    }
    const amp = entry.run.meta.ampThread;
    if (offer && (amp?.blocked || competingAmpPr(entry.run.meta))) offer.button = null;
    Object.assign(entry, { reading: false, read: true, offer, shipButton: offer?.button, screens: offerScreens(entry.id, offer) });
    if (offer) {
      entry.slot = `ready:${entry.id}:${offer.digest}`;
      noteBox(entry, () => draw(), () => sendNote(entry));
      entry.noting = Boolean(wordsOf(entry));
    }
    redraw();
  }

  function sync() {
    const before = shown.map(entry => entry.id).join();
    const ordered = orderOpenedRuns(children, { settled: isSettledByHand });
    finished = ordered.finished;
    shown = ordered.rows.map(row => {
      const { run, kind } = row;
      const previous = !run.owner && entries.get('amp:' + run.meta.ampThread?.id);
      if (previous) {
        if (pick?.id === previous.id) savePick(runId, pick = { ...pick, id: row.id });
        if (previous.row?.contains(document.activeElement)) {
          queueMicrotask(() => entries.get(row.id)?.row?.querySelector('.opened-fold')?.focus({ preventScroll: true }));
        }
      }
      const digest = run.meta.gateDigest;
      const entry = entries.get(row.id) || { ...fresh(digest), row: null };
      entries.set(row.id, entry);
      const ampState = ampReturnHtml(run.meta);
      if (!entry.busy && (entry.ampState !== ampState || entry.digest !== digest || (entry.done && kind !== 'ready'))) {
        Object.assign(entry, fresh(digest), { ampState });
        turnedAt = Date.now();
      }
      // Ship offers and feedback require a local gate digest. A linked
      // command also needs a live agent turn, which a click cannot prove.
      if (run.owner) return Object.assign(entry, row, { title: runTitle(run), read: true });
      const prompts = promptsFor(run);
      return Object.assign(entry, row, { title: runTitle(run), prompts,
        action: !run.amp && kind === 'ask' ? nextAction(run, prompts, openQuestions(run.meta)) : null });
    });
    if (shown.map(entry => entry.id).join() !== before) turnedAt = Date.now();
    const kept = new Set(shown.map(entry => entry.id));
    for (const [id, entry] of entries) {
      if (kept.has(id)) continue;
      if (entry.run.amp && entry.row?.contains(document.activeElement) && finished.some(run => run.id === id)) {
        queueMicrotask(() => finishedHost.querySelector('button')?.focus({ preventScroll: true }));
      }
      entry.row?.remove();
      entries.delete(id);
    }
    if (pick && !kept.has(pick.id)) {
      pick = null;
      savePick(runId, null);
    }
    for (const entry of shown) if (entry.kind === 'ready' && !entry.read && !entry.reading) read(entry);
  }

  const openEntry = () => (pick ? shown.find(entry => entry.id === pick.id && pick.open)
    : shown.find(entry => ['ready', 'ask'].includes(entry.kind) && !entry.done));

  // ---------- drawing ----------
  function statusOf(entry) {
    const { kind, state, run } = entry;
    if (entry.done) return { tone: 'working', text: entry.feedback ? 'Changes requested' : shipState(entry.shipButton) };
    if (entry.error) return { tone: 'ask', text: entry.unsure ? 'Check this one' : 'Not sent' };
    if (run.meta.ampThread?.blocked) return { tone: 'ask', text: 'Check Amp' };
    if (competingAmpPr(run.meta)) return { tone: 'ask', text: 'Choose delivery' };
    if (kind === 'ready') return { tone: 'ready', text: run.meta.offerMergeToMain === false ? 'Ready for PR' : 'Ready to merge' };
    if (kind === 'waiting') return { tone: run.amp ? 'pending' : 'waiting', text: waitText(entry, shown) };
    if (kind === 'ask') return { tone: state.key === 'ready' ? 'ready' : 'ask', text: state.label };
    return { tone: 'working', text: state.label === 'Working' && isBuildRun(run.meta) ? 'Building' : state.label };
  }

  const startedAt = ({ run }) => Date.parse(run.meta.launchedAt) || 0;
  const startedText = entry => (startedAt(entry) ? `Started ${stampInSentence(new Date(startedAt(entry)))}` : '');

  // The one thing to do from a closed row.
  function shortAct(entry, open) {
    const { id, kind, action, shipButton, title } = entry;
    if (entry.run.amp) return threadLink(entry.run);
    if (kind === 'working' || kind === 'waiting' || open || entry.done || entry.ampState) return '';
    if (entry.run.owner) return link(id, 'Open run', { name: `Open ${title} on ${entry.run.computer}` });
    if (kind === 'ask') return link(id, action?.label || 'Open run', { page: action?.page, name: `${action?.label || 'Open run'}: ${title}` });
    if (kind !== 'ready' || !entry.read) return '';
    if (wordsOf(entry)) return button('fold', 'Finish note', { name: `Finish note: ${title}` });
    if (!shipButton || entry.unsure) return link(id, 'Open run', { name: `Open run: ${title}` });
    return button('ship', entry.busy ? shipButton.busy : SHORT[shipButton.request.action], { disabled: entry.busy, name: `${shipButton.label}: ${title}` });
  }

  function saysHtml(entry) {
    const { kind, offer, shipButton, action, state, error } = entry;
    const line = (name, html) => (html ? `<p class="opened-${name}">${html}</p>` : '');
    const failed = error ? `<p class="opened-error" role="alert">${esc(error)}</p>` : '';
    if (entry.run.owner) {
      const then = unblocksText(entry, shown, kind === 'ready' && entry.run.meta.offerMergeToMain !== false);
      return line('summary', esc(state.detail || startedText(entry))) + line('then', then && LEADS_TO + esc(then));
    }
    if (kind === 'ask') return line('summary', esc(action?.why || state.detail || state.label));
    if (kind !== 'ready') return line('summary', esc(state.detail || startedText(entry)));
    if (!entry.read) return '<p class="opened-proof is-waiting">Reading the build…</p>';
    if (!offer) return failed;
    const unblocks = unblocksText(entry, shown, shipButton?.request.action === 'enqueue-merge');
    const why = competingAmpPr(entry.run.meta) || entry.run.meta.ampThread?.blocked ? '' : offer.blocked ? `Can’t ship yet: ${offer.blocked}` : shipButton ? '' : 'This one ships from its own page.';
    return line('summary', esc(planPlain(offer.summary))) + line('proof', proofHtml(offer)) + line('proof', esc(shipButton?.note || ''))
      + line('then', unblocks && LEADS_TO + esc(unblocks)) + line('why', esc(why)) + failed;
  }

  const threadLink = run => ampThreadLink(run.amp?.threadId || run.meta.ampThread?.id,
    { opened: true, external: run.amp?.external });

  function actsHtml(entry) {
    if (entry.run.amp) return '';
    const { id, kind, action, shipButton, busy, unsure, noting } = entry;
    if (entry.run.owner) return link(id, 'Open run', { lead: kind === 'ready' || kind === 'ask' });
    const go = link(id, 'Open run', { quiet: true });
    if (entry.done) return go;
    if (kind === 'ask') return (action && action.label !== 'Open run' ? link(id, action.label, { page: action.page, lead: true }) : '') + go;
    if (kind !== 'ready' || !entry.offer || unsure) return go;
    if (noting) {
      return button('send', busy ? 'Sending…' : 'Request changes', { lead: true, disabled: busy || !wordsOf(entry) })
        + button('cancel', 'Cancel', { quiet: true, disabled: busy }) + go;
    }
    return (shipButton ? button('ship', busy ? shipButton.busy : shipButton.label, { lead: true, disabled: busy }) : '')
      + button('note', 'Request changes', { disabled: busy }) + go;
  }

  function picturesHtml({ screens, title }) {
    const [screen] = screens;
    if (!screen) return '';
    const [was, now] = sideLabels(screen);
    const figure = (side, label) => `<figure><button type="button" class="opened-picture" data-side="${side}" data-focus-key="${side}" aria-label="${esc(`Open ${title}, ${label.toLowerCase()}, full screen`)}"><img src="${esc(screen[side])}" alt="" draggable="false"></button><figcaption>${esc(label)}</figcaption></figure>`;
    return (screen.before ? figure('before', was) : '') + figure('after', screen.label || (screen.isNew ? 'New' : now));
  }

  function makeRow(entry) {
    const row = document.createElement('li');
    const more = `opened-${esc(entry.id)}`;
    row.className = 'opened-row';
    row.dataset.id = entry.id;
    row.innerHTML = `<div class="opened-line"><span class="opened-orb">${orbRings(entry.id)}<span class="opened-number"></span></span><button type="button" class="opened-fold" data-act="fold" data-focus-key="fold" aria-controls="${more}"></button><span class="opened-meta">
        <span class="opened-computer" id="${more}-computer" translate="no"></span><span class="opened-project"></span><span class="opened-status"></span><span class="opened-age"></span>
      </span><span class="opened-do"></span>${CHEVRON}</div>
      <div class="opened-more" id="${more}"><div class="opened-words"><div class="opened-says"></div><div class="opened-acts"></div></div><div class="opened-pictures"></div></div>`;
    return row;
  }

  const computerText = run => run.owner ? `${run.lastSeen ? '<span class="opened-seen">Last seen · </span>' : ''}${esc(run.computer)}` : '';

  function drawRow(entry, open) {
    const row = entry.row ||= makeRow(entry);
    const { run, note } = entry;
    const [line, more] = row.children;
    const [orb, fold, meta, act] = line.children;
    const [computer, project, status, age] = meta.children;
    const rings = [...orb.querySelectorAll('i')];
    const { tone, text } = statusOf(entry);
    const path = planProjectPath(run.meta), name = planProjectName(run.meta);
    // A change of state carries the rings from where they are to where they go.
    const was = row.dataset.tone && row.dataset.tone !== tone && !reducedMotion()
      ? rings.map(ring => getComputedStyle(ring).transform) : [];
    row.dataset.tone = tone;
    was.forEach((transform, at) => rings[at].animate([{ transform, offset: 0 }], ORB_SETTLE));
    row.toggleAttribute('data-open', open);
    write(orb.lastElementChild, String(entry.number));
    write(fold, esc(entry.title));
    if (run.owner) fold.setAttribute('aria-describedby', computer.id);
    else fold.removeAttribute('aria-describedby');
    fold.title = entry.title;
    fold.setAttribute('aria-expanded', String(open));
    write(computer, computerText(run));
    write(project, name ? `${path ? projectIconHtml(path, name) : ''}<span title="${esc(name)}">${esc(name)}</span>` : '');
    status.toggleAttribute('data-building', text === 'Building');
    write(status, text ? `<span title="${esc(text)}">${esc(text)}</span>` : '');
    const start = entry.kind === 'working' && !run.amp && startedAt(entry);
    age.title = start ? startedText(entry) : '';
    write(age, start ? esc(compactAge(new Date(start))) : '');
    write(act, shortAct(entry, open));
    more.hidden = !open;
    if (!open) return;
    const [words, pictures] = more.children;
    const acts = words.lastElementChild;
    const amp = entry.ampState;
    write(words.firstElementChild, saysHtml(entry) + (amp ? '<p class="opened-summary">' + amp + '</p>' : ''));
    const old = words.querySelector('.toast-note');
    if (old !== note) old?.remove();
    if (note) {
      if (old !== note) acts.before(note);
      note.hidden = !entry.noting || entry.done;
      note.contentEditable = entry.busy || entry.unsure ? 'false' : 'plaintext-only';
    }
    write(acts, actsHtml(entry) + (run.amp || run.owner ? '' : threadLink(run)));
    write(pictures, entry.done ? '' : picturesHtml(entry));
    pictures.hidden = !pictures.firstChild;
  }

  function drawHead() {
    const count = kind => shown.filter(entry => entry.kind === kind && !entry.done).length;
    const needs = count('ready') + count('ask'), waiting = count('waiting');
    const working = shown.filter(entry => entry.kind === 'working' || entry.done);
    const verb = working.every(entry => statusOf(entry).text === 'Building') ? 'building' : 'working';
    const counts = [needs && `${needs} need${needs === 1 ? 's' : ''} you`, working.length && `${working.length} ${verb}`,
      waiting && `${waiting} waiting`].filter(Boolean);
    const ready = shown.filter(entry => entry.kind === 'ready');
    const going = ready.filter(canMerge);
    const mergeLabel = ready.some(entry => entry.run.owner) ? `Merge ${going.length} local`
      : going.length === 2 ? 'Merge both' : `Merge all ${going.length}`;
    // It waits for every offer, so its count never changes under a press.
    const all = merging ? button('merge-all', 'Merging…', { disabled: true })
      : going.length > 1 && ready.every(entry => entry.read)
        ? button('merge-all', mergeLabel,
          { name: `Merge ${going.map(entry => entry.title).join(', then ')}` }) : '';
    const ring = countedRing(state => (state === 'working' ? working.length : RING[state] ? count(RING[state]) : 0));
    head.hidden = !counts.length;
    write(head, `${ring}<strong>${counts[0] || ''}</strong><span class="opened-counts">${counts.slice(1).join(', ')}</span>${all}`);
  }

  function drawFinished() {
    const counts = { merged: 0, closed: 0, archived: 0, done: 0 };
    for (const run of finished) counts[run.amp?.outcome || (isMerged(run.meta) ? 'merged' : 'done')]++;
    const says = Object.entries(counts).filter(([, count]) => count).map(([label, count]) => `${count} ${label}`).join(', ');
    const rows = finished.map(run => {
      const title = esc(runTitle(run)), project = esc(planProjectName(run.meta));
      if (run.amp) return `<li class="opened-amp"><div>${title}<span>${project}</span></div><span>${esc(run.amp.stage)}</span>${threadLink(run)}</li>`;
      const amp = ampReturnHtml(run.meta);
      if (amp) return `<li><div><a href="#${encodeURIComponent(run.id)}">${title}</a><span>${amp}</span></div></li>`;
      return `<li><a data-focus-key="finished-${esc(run.id)}" href="#${encodeURIComponent(run.id)}"><span title="${title}">${title}</span>${run.owner ? `<span class="opened-computer" translate="no">${computerText(run)}</span>` : ''}</a><span class="opened-project" title="${project}">${project}</span></li>`;
    });
    finishedHost.hidden = !finished.length;
    write(finishedHost, `<button type="button" data-act="finished" data-focus-key="finished" aria-expanded="${showFinished}"><span class="opened-orb">${CHECK}</span>${says}${CHEVRON}</button>${showFinished ? `<ul>${rows.join('')}</ul>` : ''}`);
  }

  function draw() {
    // A draft never ships: not from its row, Merge all or full screen.
    for (const entry of shown) if (entry.offer) entry.offer.button = wordsOf(entry) ? null : entry.shipButton;
    const open = openEntry();
    if ((open?.id || '') !== openedId) {
      openedId = open?.id || '';
      turnedAt = Date.now();
    }
    const focused = list.contains(document.activeElement) ? document.activeElement : null;
    drawHead();
    let next = list.firstElementChild;
    for (const entry of shown) {
      drawRow(entry, entry === open);
      if (entry.row === next) next = next.nextElementSibling;
      else list.insertBefore(entry.row, next);
    }
    // Moving a row takes the focus off what is inside it.
    if (focused?.isConnected && document.activeElement !== focused) focused.focus({ preventScroll: true });
    drawFinished();
    for (const { alone } of shown) if (alone) pairsChanged(alone);
  }

  function redraw() {
    if (!alive) return;
    draw();
    onDraw();
  }
  function update(next = children) {
    children = next;
    sync();
    draw();
  }

  // ---------- presses ----------
  function choose(next) {
    pick = next;
    savePick(runId, next);
  }

  function toggle(entry) {
    choose({ id: entry.id, open: openEntry() !== entry });
    // The reader moved these rows, so the next press is meant for what it meets.
    openedId = pick.open ? entry.id : '';
    onToggle();
    draw();
  }

  function decided(entry) {
    turnedAt = Date.now();
    markSeen(entry.prompts);
    if (pick?.id === entry.id) choose(null);
  }

  async function sendNote(entry) {
    const text = wordsOf(entry);
    if (!text || entry.busy || entry.done || entry.unsure) return;
    Object.assign(entry, { busy: true, error: '' });
    redraw();
    const { error = '', unsure = false } = await requestChanges(entry.id, entry.offer.digest, text);
    Object.assign(entry, { busy: false, error, unsure, done: !error, feedback: !error });
    if (!error) {
      forgetNote(entry.slot);
      decided(entry);
      announce(`Changes requested for ${entry.title}`);
    }
    redraw();
  }

  async function shipOne(entry) {
    if (wordsOf(entry) || !await shipShown(entry, PLACE, redraw)) return;
    decided(entry);
    redraw();
  }

  async function mergeAll() {
    const going = shown.filter(canMerge);
    if (merging || going.length < 2) return;
    merging = true;
    await mergeShown(going, PLACE, redraw);
    merging = false;
    going.filter(entry => entry.done).forEach(decided);
    const refused = going.find(entry => entry.error);
    if (refused) choose({ id: refused.id, open: true });
    redraw();
  }

  function openNote(entry, open) {
    entry.noting = open;
    if (!open) {
      forgetNote(entry.slot);
      entry.note.replaceChildren();
    }
    onToggle();
    draw();
    (open ? entry.note : entry.row.querySelector('[data-act="note"]'))?.focus({ preventScroll: true });
  }

  function showPictures(entry, side) {
    entry.alone = [entry];
    openPairs({ runs: entry.alone, run: entry.id, screen: 0, side, onChange: () => {
      if (entry.done) decided(entry);
      redraw();
    } });
  }

  element.addEventListener('click', event => {
    const act = event.target.closest('[data-act]')?.dataset.act;
    const entry = entries.get(event.target.closest('.opened-row')?.dataset.id);
    const side = event.target.closest('.opened-picture')?.dataset.side;
    if (entry?.run.owner && act !== 'fold') return;
    if (side) showPictures(entry, side);
    else if (act === 'fold') toggle(entry);
    else if (act === 'note' || act === 'cancel') openNote(entry, act === 'note');
    else if (act === 'finished') {
      showFinished = !showFinished;
      onToggle();
      draw();
    }
    // The rows can have moved under the pointer since it was aimed.
    if (Date.now() - turnedAt < SHIP_SETTLE_MS) return;
    if (act === 'merge-all') mergeAll();
    else if (act === 'send') sendNote(entry);
    else if (act === 'ship') shipOne(entry);
  });

  update();
  return { element, update, dispose() { alive = false; } };
}
