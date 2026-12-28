// Ready to ship (#ready): every build that waits at Ship, a row each, with its
// summary, its checks and its Before and After pictures. The run after the slash
// comes first, then the newest. Pop-ups for several builds open it
// (run-prompts.js), and a picture on it opens the full-screen pair, which
// carries on from one row's run into the next.
import { $, announce, esc, runById, runs, runsLoaded, stampInSentence } from './core.js';
import { isSettledByHand, projectIconHtml, syncSettledRuns } from './filters.js';
import { longPage, openPairs, pairsChanged, sideLabels, WIDE_RATIO } from './picture-pairs.js';
import { SLIDER_BUTTON, chooseSlider, mountSlide, sliderChosen } from './picture-slide.js';
import { planPlain, planProjectName, planProjectPath } from './plan-model.js';
import { markSeen } from './review-prompts.js';
import { openRunMenu } from './run-menu.js';
import { gateOf } from './run-prompts.js';
import { offerScreens, proofHtml, READ_AGAIN_MS, readOffer, runTitle, SHIP_KEY, shipSays, shipShown, SHIP_SETTLE_MS } from './ship-offer.js';

const READ_AT_ONCE = 4;
const SEEN_MS = 1000;
const TALL_RATIO = 1;
const icon = path => `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;

// The rows in order: what the full-screen pair takes as its runs, with
// `digest` for the build each shows, `ready` once it can be drawn, and `row`.
let entries = [];
let host = null, list = null, seenBy = null;
let currentId = '';
let turnedAt = 0;             // When a press could last have met another run or build than it was meant for.
let settledKnown = false;
let reading = 0;

const waits = run => gateOf(run).some(({ gate }) => gate === 'ship') && !isSettledByHand(run.id);
const readyTime = run => Date.parse(run.meta.shipReadyAt || '') || (run.mtime || 0) * 1000;
const newEntry = run => ({ id: run.id, title: runTitle(run), screens: [], at: 0, comparing: sliderChosen() });
const current = () => entries.find(entry => entry.id === currentId);
const drawn = () => entries.filter(entry => entry.row);
const left = () => drawn().filter(entry => !entry.done);

// ---------- reading ----------
// Rows come in order, each once all before it have been read, so none is
// pushed down by a slower one.
function readNext() {
  while (reading < READ_AT_ONCE) {
    const entry = entries.find(item => !item.done && item.digest === undefined);
    if (!entry) break;
    reading += 1;
    read(entry).finally(() => {
      reading -= 1;
      if (!host) return;
      draw();
      readNext();
    });
  }
}

async function read(entry) {
  const run = runById(entry.id);
  entry.digest = run?.meta.gateDigest || '';
  const { digest } = entry;
  let offer = null, failed = false;
  try { offer = await readOffer(run); } catch { failed = true; setTimeout(sync, READ_AGAIN_MS); }
  if (entry.digest !== digest || !host) return;
  // With no answer a row stays as it was, and one not drawn yet waits to be asked again.
  if (failed && entry.row) { entry.digest = null; return; }
  // The list moved on while this was read, so what came back may be for neither.
  if ((runById(entry.id)?.meta.gateDigest || '') !== digest) { entry.digest = undefined; return; }
  const screens = offerScreens(entry.id, offer);
  const at = Math.min(entry.at, Math.max(0, screens.length - 1));
  await sizes(screens[at]);
  if (entry.digest !== digest || !host) return;
  if (entry.row) turnedAt = Date.now();
  // One that ships itself, or that has a newer build, has no row.
  Object.assign(entry, { offer, screens, at, pending: undefined, title: runTitle(run), ready: true, unsure: false });
}

const measured = new Map();   // Address -> how wide each picture is for its height.
async function sizes(screen) {
  await Promise.all([screen?.before, screen?.after].filter(src => src && !measured.has(src)).map(async src => {
    const img = Object.assign(new Image(), { src });
    await img.decode().catch(() => {});
    measured.set(src, { w: img.naturalWidth, h: img.naturalHeight });
  }));
}

// Follows the run list: a build that left goes, one that was replaced is read
// again, and one that became ready joins at the end. Rows never change places.
function sync() {
  if (!host || !runsLoaded || !settledKnown) return;
  const ready = runs.filter(waits).sort((a, b) => readyTime(b) - readyTime(a));
  for (const entry of [...entries]) {
    const run = ready.find(({ id }) => id === entry.id);
    if (entry.done) {
      // Its merge did not go through, so it is back at Ship.
      if (!run) entry.left = true;
      else if (entry.left) Object.assign(entry, { done: false, left: false, digest: undefined, error: '' });
    } else if (!run && !entry.busy) {
      drop(entry);
    } else if (run && entry.ready && !entry.busy && entry.digest !== run.meta.gateDigest) entry.digest = undefined;
  }
  for (const run of ready) if (!entries.some(({ id }) => id === run.id)) entries.push(newEntry(run));
  readNext();
  draw();
}

function drop(entry) {
  entry.slide?.destroy();
  const at = drawn().indexOf(entry);
  if (entry.row) { seenBy.unobserve(entry.row); entry.row.remove(); turnedAt = Date.now(); }
  entries.splice(entries.indexOf(entry), 1);
  if (entry.id === currentId) setCurrent(left()[Math.min(Math.max(at, 0), left().length - 1)]);
}

// ---------- drawing ----------
const shipState = ({ offer: { button: { request, label } } }) => {
  if (request.action === 'enqueue-merge') return label.startsWith('Merge to ') ? `Merging to ${label.slice('Merge to '.length)}` : 'Merging';
  return request.action === 'pr' ? 'Opening the pull request' : 'Pushing';
};

function wordsHtml(entry) {
  const { id, title, offer, busy, error, unsure } = entry;
  const run = runById(id), path = planProjectPath(run?.meta), name = planProjectName(run?.meta);
  const project = `<p class="ready-project">${path ? projectIconHtml(path, name) : ''}${esc(name)}</p>`;
  if (entry.done) return `${project}<h3>${esc(title)}</h3><p class="ready-state">${esc(shipState(entry))}</p>`;
  const button = !unsure && offer.button;
  const at = readyTime(run);
  const why = offer.blocked ? `Can’t ship yet: ${offer.blocked}` : offer.button ? '' : 'This one ships from its own page.';
  return `${project}<h3>${esc(title)}</h3>
    ${offer.summary ? `<p class="ready-summary">${esc(planPlain(offer.summary))}</p>` : ''}
    <p class="ready-proof">${[proofHtml(offer), offer.button?.note && esc(offer.button.note), at && `Ready ${esc(stampInSentence(new Date(at)))}`]
    .filter(Boolean).map(line => `<span>${line}</span>`).join('')}</p>
    ${why ? `<p class="ready-why">${esc(why)}</p>` : ''}
    ${error ? `<p class="ready-error" role="alert">${esc(error)}</p>` : ''}
    <div class="ready-acts">${button ? `<button type="button" class="ready-button ready-ship"${busy ? ' disabled' : ''}>${esc(busy ? button.busy : button.label)}</button>` : ''}
      <a class="ready-button" href="#${encodeURIComponent(id)}">Open run</a></div>`;
}

function pictureHtml(screen, side, label) {
  const src = screen[side];
  const { w, h } = measured.get(src) || {};
  return `<figure><figcaption>${esc(label)}</figcaption>${w
    ? `<button type="button" class="ready-picture" data-side="${side}" style="--w:${w};--h:${h}" aria-label="${esc(`Open ${screen.name}${label ? `, ${label.toLowerCase()}` : ''}, full screen`)}"><img src="${esc(src)}" alt="" draggable="false"></button>`
    : '<div class="ready-none">This picture could not be loaded</div>'}</figure>`;
}

function picturesHtml({ screens, at }) {
  const screen = screens[at];
  if (!screen) return '';
  const [was, now] = sideLabels(screen);
  const { w = 16, h = 10 } = measured.get(screen.after) || {};
  const shape = w / h > WIDE_RATIO ? 'wide' : w / h < TALL_RATIO ? 'tall' : '';
  const step = screens.length > 1 ? `<span class="ready-step"><button type="button" data-step="-1" aria-label="Previous screen">${icon('m15 5-7 7 7 7')}</button>${at + 1} of ${screens.length}<button type="button" data-step="1" aria-label="Next screen">${icon('m9 5 7 7-7 7')}</button></span>` : '';
  const before = screen.before ? pictureHtml(screen, 'before', was)
    : `<figure><figcaption>${was}</figcaption><div class="ready-none" style="--w:${w};--h:${h}">${screen.isNew ? 'This screen is new' : 'No before picture'}</div></figure>`;
  const pair = !screen.label && measured.get(screen.after)?.w && measured.get(screen.before)?.w;
  const tools = pair ? `<button type="button" class="ready-full" hidden aria-label="Full screen" title="Full screen">${icon('M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5')}</button>${SLIDER_BUTTON}` : '';
  return `<header><h4 title="${esc(screen.name)}">${esc(screen.name)}</h4>${tools}${step}</header>
    ${pair ? '<div class="ready-slide" hidden></div>' : ''}
    <div class="ready-pair" data-shape="${shape}">${screen.label ? '' : before}${pictureHtml(screen, 'after', screen.label || now)}</div>`;
}

function write(element, html) {
  if (element.drawnHtml === html) return;
  element.drawnHtml = html;
  element.innerHTML = html;
  return true;
}

function showComparison(entry) {
  const pictures = entry.row.lastElementChild;
  const button = pictures.querySelector('.slide-compare');
  if (!button) return;
  const stage = pictures.querySelector('.ready-slide');
  const { comparing } = entry;
  button.hidden = false;
  button.setAttribute('aria-pressed', String(comparing));
  stage.hidden = pictures.querySelector('.ready-full').hidden = !comparing;
  pictures.querySelector('.ready-pair').hidden = comparing;
  if (!comparing) return;
  if (entry.slide) return entry.slide.layout();
  const { before, after } = entry.screens[entry.at];
  const a = measured.get(before), b = measured.get(after);
  const long = longPage(Math.max(a.w, b.w), Math.max(a.h, b.h));
  stage.classList.toggle('long', long);
  entry.slide = mountSlide(stage, { before, after, room: long ? undefined : () => 420 });
}

// Changing screens replaces the controls, even while the viewer has focus.
function focusedPictureControl(pictures) {
  const focus = document.activeElement;
  return pictures.contains(focus) && [
    '.slide-compare', '.ready-full', '[data-step="-1"]', '[data-step="1"]',
    '[data-side="before"]', '[data-side="after"]', 'input[type="range"]',
  ].find(selector => focus.matches(selector));
}

function pictureFocusTarget(pictures, selector) {
  const control = pictures.querySelector(selector);
  if (control && !control.closest('[hidden]')) return control;
  return pictures.querySelector('.ready-full:not([hidden]), [data-step="1"], .ready-pair:not([hidden]) .ready-picture');
}

function drawRow(entry) {
  if (!entry.row) {
    const row = entry.row = document.createElement('article');
    row.className = 'ready-row';
    row.innerHTML = '<div class="ready-words"></div><div class="ready-pictures"></div>';
    row.dataset.id = entry.id;
    const next = drawn().find(item => entries.indexOf(item) > entries.indexOf(entry));
    list.insertBefore(row, next?.row || list.querySelector('.ready-end'));
    seenBy.observe(row);
  }
  const { row } = entry;
  row.setAttribute('aria-label', entry.title);
  row.toggleAttribute('data-done', Boolean(entry.done));
  if (entry.id === currentId && !entry.done) row.setAttribute('aria-current', 'true'); else row.removeAttribute('aria-current');
  write(row.firstElementChild, wordsHtml(entry));
  const pictures = row.lastElementChild;
  const held = focusedPictureControl(pictures);
  pictures.hidden = entry.done || !entry.screens.length;
  if (write(pictures, entry.done ? '' : picturesHtml(entry))) {
    entry.slide?.destroy();
    entry.slide = null;
    showComparison(entry);
    if (held) pictureFocusTarget(pictures, held)?.focus({ preventScroll: true });
  }
}

function draw() {
  if (!host) return;
  for (const entry of [...entries]) {
    if (!entry.ready) break;
    if (entry.offer) drawRow(entry);
    else drop(entry);
  }
  const reads = !settledKnown || !runsLoaded || entries.some(entry => !entry.ready);
  if (!current()) setCurrent(left()[0], { redraw: true });
  else if (current().done) setCurrent(after(current()), { scroll: 'nearest', redraw: true });
  host.querySelector('.ready-count').textContent = left().length || '';
  const end = host.querySelector('.ready-end');
  const says = left().length ? '' : reads ? 'Reading your finished builds…' : drawn().length ? 'Nothing else is waiting to ship.' : 'Nothing is waiting to ship.';
  if (end.textContent !== says) end.textContent = says;
  end.hidden = !says;
  host.querySelector('.ready-keys').hidden = !left().length;
  sayKey();
  pairsChanged(entries);
}

// ---------- the run the keys act on ----------
function sayKey() {
  const { offer, unsure } = current() || {};
  write(host.querySelector('.ready-ship-key'), offer?.button && !unsure ? ` · <b>${SHIP_KEY}</b> ${shipSays(offer.button)}` : '');
}

function setCurrent(entry, { scroll = false, redraw = false } = {}) {
  const id = entry?.id || '';
  if (id !== currentId) {
    const was = current();
    if (was) turnedAt = Date.now();
    currentId = id;
    if (was?.row && was.ready) drawRow(was);
  }
  sayKey();
  if (!entry) return;
  if (entry.ready && (redraw || entry.row)) drawRow(entry);
  if (scroll) entry.row?.scrollIntoView({ block: entry.row.offsetHeight > list.clientHeight ? 'start' : scroll });
}

// The one below takes over from a run that shipped, or the last one left above it.
function after(entry) {
  const rows = drawn();
  return rows.slice(rows.indexOf(entry) + 1).find(item => !item.done) || left().at(-1);
}

const inView = row => {
  const box = row.getBoundingClientRect(), frame = list.getBoundingClientRect();
  return Math.min(box.bottom, frame.bottom) - Math.max(box.top, frame.top) >= Math.min(120, box.height);
};
// ⌘↵ only ever ships a run that is on screen, so when a scroll takes the
// current one away, the first in view takes over.
let scrolled = 0;
function onScroll() {
  cancelAnimationFrame(scrolled);
  scrolled = requestAnimationFrame(() => {
    if (!host || (current()?.row && inView(current().row))) return;
    const first = left().find(({ row }) => inView(row));
    if (first) setCurrent(first);
  });
}

function moveRun(by) {
  const rows = left();
  const next = rows[rows.indexOf(current()) + by];
  if (!next) return;
  // The focus would otherwise stay on another run's button.
  if (list.contains(document.activeElement)) focusPage();
  setCurrent(next, { scroll: 'nearest' });
  announce(next.title);
}

// Repeated arrows count from the requested screen. The controls still belong
// to the visible pictures until both measurements come back.
async function selectScreen(entry, at) {
  const { screens } = entry;
  entry.pending = at;
  await sizes(screens[at]);
  if (!entry.row?.isConnected || entry.screens !== screens || entry.pending !== at) return false;
  entry.pending = undefined;
  entry.at = at;
  return true;
}

async function moveScreen(entry, by) {
  const { screens } = entry;
  if (screens.length < 2) return;
  const at = ((entry.pending ?? entry.at) + by + screens.length) % screens.length;
  announce(`${screens[at].name}, ${at + 1} of ${screens.length}`);
  if (!await selectScreen(entry, at)) return;
  drawRow(entry);
  sizes(screens[(at + by + screens.length) % screens.length]);
}

async function press(entry) {
  if (Date.now() - turnedAt < SHIP_SETTLE_MS) return;
  await shipShown(entry, 'Ready to ship', draw);
  if (entry.done) onShipped(entry);
}
function onShipped(entry) {
  // Its row has folded, so the ones below it moved up.
  turnedAt = Date.now();
  const run = runById(entry.id);
  if (run) markSeen(run);
}

let viewed = '';               // The run the pair last showed.
function openEntry(entry, side) {
  const opener = focusedPictureControl(entry.row.lastElementChild);
  openPairs({ runs: entries, run: entry.id, screen: entry.at, side,
    focusOnClose: () => {
      if (!opener) return null;
      const shown = left().find(item => item.id === viewed);
      return (shown && pictureFocusTarget(shown.row.lastElementChild, opener)) || $('ready-heading');
    },
    onScreen: async (shown, at) => {
      viewed = shown.id;
      const run = runById(shown.id);
      if (run) markSeen(run);
      if (!await selectScreen(shown, at)) return;
      if (viewed === shown.id) setCurrent(shown, { scroll: 'nearest' });
      drawRow(shown);
    },
    onChange: run => { draw(); if (run.done) onShipped(run); } });
}

// ---------- presses ----------
function onClick(event) {
  const entry = entries.find(({ id }) => id === event.target.closest('.ready-row')?.dataset.id);
  if (!entry || entry.done || event.target.closest('a')) return;
  // The run menu's own right click ends in a click on a Mac.
  if (event.ctrlKey) return;
  const ships = event.target.closest('.ready-ship');
  const step = event.target.closest('[data-step]');
  if (ships) press(entry);
  if (entry.id !== currentId) setCurrent(entry);
  if (event.target.closest('.slide-compare')) {
    entry.comparing = !entry.comparing;
    chooseSlider(entry.comparing);
    showComparison(entry);
    turnedAt = Date.now();
    return;
  }
  if (event.target.closest('.ready-full')) return openEntry(entry);
  const divider = event.target.closest('.picture-slide')?.querySelector('input[type="range"]:enabled');
  if (divider) return divider.focus({ preventScroll: true });
  if (step) moveScreen(entry, Number(step.dataset.step));
  // Only the keyboard leaves the focus on a control, so Enter keeps its job here.
  if (event.detail) focusPage();
  const picture = event.target.closest('.ready-picture');
  if (picture) openEntry(entry, picture.dataset.side);
}

// The keys act on the run the keyboard has moved into.
function onFocusIn({ target }) {
  const entry = target.matches(':focus-visible') && left().find(({ row }) => row.contains(target));
  if (entry) setCurrent(entry);
}

const focusPage = () => $('ready-heading')?.focus({ preventScroll: true });

function onContextMenu(event) {
  const row = event.target.closest('.ready-row');
  if (!row || event.target.closest('a')) return;
  event.preventDefault();
  openRunMenu(row.dataset.id, row, event.clientX, event.clientY, () => $('ready-heading'));
}

const STEPS = { ArrowDown: [moveRun, 1], ArrowUp: [moveRun, -1] };
function onKeydown(event) {
  const focus = document.activeElement;
  // The keys are the page's while nothing else on screen has the focus.
  if (!host || event.defaultPrevented || event.isComposing || (focus !== document.body && !host.contains(focus)) || host.closest('[inert]')) return;
  const entry = current();
  const mod = event.metaKey || event.ctrlKey;
  if (mod && event.key === 'Enter' && !event.altKey && !event.shiftKey) {
    event.preventDefault();
    if (!event.repeat && entry?.row && inView(entry.row)) press(entry);
    return;
  }
  if (mod || event.altKey || event.shiftKey || !entry || focus.matches('input[type="range"]')) return;
  if (STEPS[event.key]) {
    event.preventDefault();
    const [move, by] = STEPS[event.key];
    move(by);
  } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    moveScreen(entry, event.key === 'ArrowRight' ? 1 : -1);
  } else if (event.key === 'Enter' && !focus.closest('button, a') && entry.screens.length) {
    event.preventDefault();
    openEntry(entry);
  }
}

// ---------- seen ----------
// A run counts as looked at once half its row has been on screen for a second.
// The pop-ups of the others come back when the page is left.
const timers = new Map();
function watch(changes) {
  for (const { target, isIntersecting, intersectionRatio, intersectionRect, rootBounds } of changes) {
    clearTimeout(timers.get(target));
    // A row taller than the page counts once it fills half of that.
    const half = isIntersecting && (intersectionRatio >= .5 || intersectionRect.height >= (rootBounds?.height || Infinity) / 2);
    const look = () => {
      const run = runById(target.dataset.id);
      if (!host || !target.isConnected || !run) return;
      if (document.hidden || host.closest('[inert]')) timers.set(target, setTimeout(look, SEEN_MS));
      else markSeen(run);
    };
    if (half) timers.set(target, setTimeout(look, SEEN_MS));
  }
}

// ---------- the page ----------
export function mountReadyPage(view, id) {
  if (host) {
    const entry = entries.find(item => item.id === id);
    if (entry?.row) setCurrent(entry, { scroll: 'start' });
    draw();
    return;
  }
  host = view;
  currentId = id;
  host.innerHTML = `<header class="ready-head"><h2 id="ready-heading" tabindex="-1">Ready to ship</h2><span class="ready-count"></span>
      <p class="ready-keys"><b>↑ ↓</b> run · <b>← →</b> screen · <b>Enter</b> full screen<span class="ready-ship-key"></span></p></header>
    <div class="ready-rows"><p class="ready-end" role="status"></p></div>`;
  list = host.querySelector('.ready-rows');
  list.addEventListener('scroll', onScroll, { passive: true });
  list.addEventListener('click', onClick);
  list.addEventListener('focusin', onFocusIn);
  list.addEventListener('contextmenu', onContextMenu);
  seenBy = new IntersectionObserver(watch, { root: list, threshold: [0, .25, .5, .75, 1] });
  const first = runById(id);
  entries = first && waits(first) ? [newEntry(first)] : [];
  focusPage();
  draw();
  if (settledKnown) sync();
  else syncSettledRuns().finally(() => { settledKnown = true; sync(); });
}

export function unmountReadyPage() {
  if (!host) return;
  seenBy.disconnect();
  for (const entry of entries) entry.slide?.destroy();
  timers.forEach(clearTimeout);
  timers.clear();
  measured.clear();
  host.replaceChildren();
  host = list = seenBy = null;
  entries = [];
  currentId = '';
}

document.addEventListener('keydown', onKeydown);
for (const name of ['orc:runs', 'orc:settled-changed']) document.addEventListener(name, sync);
