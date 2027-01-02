// A screen's Before and After side by side, filling the window (#pair-viewer).
// It opens from either picture in a pull request, in Assets, in a pop-up and on
// Ready to ship (openPairs in picture-pairs.js). Any arrow key or a scroll goes
// to the next screen, a click zooms both pictures to the same spot, and holding
// Space shows Before in After's place. With more than one run it carries on
// into the next one.
//
// A run is { id, title, offer, screens }, and may hold where its press stands
// (shipShown in ship-offer.js). A run without `offer` has it read here, and one
// with `read`, the build its offer is for, is read again when that changes.
import { $, announce, esc, holdInert, runById } from './core.js';
import { bindZoom, Transform, zoomAround } from './zoom.js';
import { projectIconHtml } from './filters.js';
import { takesMarkup } from './image-feedback.js';
import { isImageMenuOpen, closeImageMenu } from './image-menu.js';
import { orcRegisterOverlayCloser } from './panel-navigation.js';
import { comparePictures } from './picture-changes.js';
import { pairExportMenu, pictureZoom, restorePictureFocus, screenItems, sideLabels, WIDE_RATIO } from './picture-pairs.js';
import { planProjectName, planProjectPath } from './plan-model.js';
import { afterGoingTo } from './screen-change.js';
import { offerScreens, proofHtml, READ_AGAIN_MS, readOffer, SHIP_KEY, shipSays, shipShown, SHIP_SETTLE_MS } from './ship-offer.js';
import { keepToastsClearOf } from './toast.js';

const CAPTION = 28, GAP = 16, STACK_GAP = 20;
const MIN = 1, STEP = 1.25;
const NEAR = 2;               // Screens each way whose pictures are kept ready.
const FLICK_QUIET_MS = 160;   // A trackpad goes on sending wheel events after a flick.
const FLICK_AGAIN_MS = 260;
const STEPS = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
const icon = path => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;

const root = $('pair-viewer');
root.innerHTML = `
  <header class="pv-bar"><span class="pv-project"></span><h2 id="pair-viewer-title"></h2><span class="pv-proof"></span>
    <button type="button" class="pv-button pv-ship" data-pv="ship"></button>
    <div class="pv-zoom" role="group" aria-label="Zoom" title="Click a picture, pinch, or press + and − to zoom · scroll or drag to move · 0 to fit">
      <button type="button" data-pv="out" aria-label="Zoom out">−</button><button type="button" data-pv="fit"></button><button type="button" data-pv="in" aria-label="Zoom in">+</button>
    </div>
    <button type="button" class="pv-button" data-pv="markup">Mark up</button>
    <button type="button" class="pv-button" data-pv="run">Open run</button>
    <button type="button" class="pv-icon" data-pv="close" aria-label="Close">${icon('M6 6l12 12M18 6 6 18')}</button></header>
  <p class="pv-error" role="alert" hidden></p>
  <div class="pv-head"><h3></h3>
    <div class="pv-tools">
      <div class="pv-switch" role="group" aria-label="Show">${[['both', 'Side by side'], ['before', ''], ['after', '']].map(([side, label]) => `<button type="button" data-pv-side="${side}">${label}</button>`).join('')}</div>
      <button type="button" class="pv-button" data-pv="highlight" aria-pressed="false">Highlight changes</button>
      <div class="pv-changes" hidden>
        <button type="button" class="pv-icon" data-pv="earlier" aria-label="Previous change">${icon('m5 15 7-7 7 7')}</button>
        <span role="status"></span>
        <button type="button" class="pv-icon" data-pv="later" aria-label="Next change">${icon('m5 9 7 7 7-7')}</button>
      </div>
    </div>
    <div class="pv-step"><button type="button" class="pv-icon" data-pv="previous" aria-label="Previous screen">${icon('m15 5-7 7 7 7')}</button><span class="pv-count"></span><button type="button" class="pv-icon" data-pv="next" aria-label="Next screen">${icon('m9 5 7 7-7 7')}</button></div></div>
  <div class="pv-stage" tabindex="-1"></div>
  <footer class="pv-strip"><div class="pv-thumbs"></div><p class="pv-keys"></p></footer>`;
const find = selector => root.querySelector(selector);
const stage = find('.pv-stage'), thumbs = find('.pv-thumbs');
const button = name => find(`[data-pv="${name}"]`);
const pairExport = pairExportMenu(button('markup'));

let options = null;           // What opened it: { runs, onScreen, onChange, openRun }.
let runId = '', at = 0;       // The screen in view: a run, and a place among its screens.
let side = 'both', swapped = false;
let highlighting = false, changeAt = 0;
let drawnPair = '';
let comparison = null;
let zoom = MIN, spot = { x: .5, y: .5 };  // The part of each picture in the middle, 0 to 1 each way.
let panes = [];               // The pictures drawn: { crop, img, size, other, otherSize }.
let scale = 1;
let zoomLevels = pictureZoom(0, 0, 0, 0);
let runAt = 0;                // The place of that run among them all.
let drawnBuild = '', turnedAt = 0;  // The build Ship was last drawn for, and when it last changed.
let drawing = 0, lastFocus = null, openedAt = '';

const isOpen = () => !root.hidden;
const shownRuns = () => options.runs.filter(run => run.screens?.length && !run.done);
const current = () => options.runs.find(run => run.id === runId);
const sideShown = screen => (screen.before ? side : 'after');

// ---------- pictures ----------
// Each address keeps one decoded picture for each place it is drawn, so moving
// on and holding Space never flash.
const kept = new Map();       // `place address` -> { img, ready }
function picture(place, src) {
  const key = `${place} ${src}`;
  if (!kept.has(key)) {
    const img = Object.assign(new Image(), { src, draggable: false });
    kept.set(key, { img, ready: img.decode().then(() => ({ w: img.naturalWidth, h: img.naturalHeight }), () => null) });
  }
  return kept.get(key);
}
const placesOf = ({ before, after }) => (before
  ? [['before', before], ['after', after], ['before-swap', before], ['after-swap', after]] : [['after', after]]);

// Every screen the arrows go through, across the runs.
const walk = () => shownRuns().flatMap(run => run.screens.map((screen, index) => ({ run, screen, index })));
const placeIn = list => list.findIndex(({ run, index }) => run.id === runId && index === at);

function keepNear() {
  const list = walk(), here = placeIn(list);
  const near = new Set();
  for (let step = -NEAR; step <= NEAR; step += 1) {
    const { screen } = list[(here + step + list.length * NEAR) % list.length];
    for (const [place, src] of placesOf(screen)) { picture(place, src); near.add(`${place} ${src}`); }
  }
  for (const key of kept.keys()) if (!near.has(key)) kept.delete(key);
}

const pairKey = screen => JSON.stringify([screen.before, screen.after]);
async function drawStage() {
  const turn = ++drawing;
  const screen = current().screens[at];
  const key = pairKey(screen);
  if (drawnPair !== key) {
    drawnPair = key;
    comparison = null;
    changeAt = 0;
    button('highlight').disabled = true;
    drawChanges();
  }
  const showing = sideShown(screen) === 'both' ? ['before', 'after'] : [sideShown(screen)];
  const [was, now] = sideLabels(screen);
  const words = { before: was, after: now };
  const loaded = await Promise.all(showing.map(async place => {
    const other = place === 'before' ? 'after' : 'before';
    // Space lays the other picture over After, or over the only one shown.
    const swap = screen.before && (place === 'after' || showing.length === 1) ? picture(`${other}-swap`, screen[other]) : null;
    const own = picture(place, screen[place]);
    const [size, otherSize] = await Promise.all([own.ready, swap?.ready]);
    return { place, other, img: own.img, size, swap: otherSize && swap.img, otherSize };
  }));
  if (turn !== drawing || !isOpen()) return;
  panes = [];
  stage.replaceChildren(...loaded.map(({ place, other, img, size, swap, otherSize }) => {
    const figure = document.createElement('figure');
    figure.className = 'pv-pic';
    figure.dataset.side = place;
    const caption = !screen.before && !screen.label
      ? (screen.isNew ? ['New screen', 'There was nothing here before'] : ['After', 'No before picture'])
      : [screen.label || words[place], ''];
    figure.innerHTML = `<figcaption><b>${esc(caption[0])}</b>${esc(caption[1])}</figcaption><div class="pv-crop"></div>`;
    const crop = figure.lastElementChild;
    if (!size) {
      crop.classList.add('pv-missing');
      crop.textContent = 'This picture could not be loaded';
    } else {
      img.alt = `${screen.name}, ${(screen.label || words[place]).toLowerCase()}`;
      crop.append(img);
      if (swap) {
        swap.alt = '';
        swap.classList.add('pv-swap');
        crop.append(swap);
      }
    }
    panes.push({ figure, crop, img, size, swap, otherSize, words: caption[0], otherWords: words[other] });
    return figure;
  }));
  if (swapped) setSwapped(true);
  button('highlight').disabled = !panes.some(pane => pane.size && pane.swap);
  drawChanges();
  layout();
}

// ---------- changed areas ----------
// Even with one picture on screen, the other is decoded for the Space key.
function drawChanges() {
  const toggle = button('highlight'), controls = find('.pv-changes');
  toggle.setAttribute('aria-pressed', String(highlighting));
  controls.hidden = !highlighting || toggle.disabled;
  for (const pane of panes) {
    pane.marks?.remove();
    pane.marks = null;
  }
  if (controls.hidden) return;
  if (!comparison) {
    const { img, swap } = panes.find(pane => pane.size && pane.swap);
    comparison = comparePictures(img, swap);
  }
  const { areas, message } = comparison;
  button('earlier').hidden = button('later').hidden = !areas || areas.length < 2;
  controls.querySelector('span').textContent = message || (areas.length === 1 ? '1 change' : `Change ${changeAt + 1} of ${areas.length}`);
  if (message) return;
  for (const pane of panes) {
    const marks = pane.marks = document.createElement('div');
    marks.className = 'pv-marks';
    marks.setAttribute('aria-hidden', 'true');
    areas.forEach(({ left, top, right, bottom }, index) => {
      const mark = document.createElement('div');
      mark.className = 'pv-mark';
      if (index === changeAt) mark.dataset.number = index + 1;
      Object.assign(mark.style, { left: `${left * 100}%`, top: `${top * 100}%`,
        width: `${(right - left) * 100}%`, height: `${(bottom - top) * 100}%` });
      marks.append(mark);
    });
    pane.crop.append(marks);
  }
}

function selectChange(by) {
  if (by) {
    const count = comparison.areas.length;
    changeAt = (changeAt + by + count) % count;
  }
  drawChanges();
  const area = comparison?.areas?.[changeAt];
  if (!highlighting || !area) return;
  spot = { x: (area.left + area.right) / 2, y: (area.top + area.bottom) / 2 };
  // Keep a close look, unless the new outline wouldn't fit in the crop.
  for (const pane of panes) {
    zoom = Math.max(MIN, Math.min(zoom, (pane.w - 8) / (pane.size.w * scale * (area.right - area.left)),
      (pane.h - 8) / (pane.size.h * scale * (area.bottom - area.top))));
  }
  layout();
}

// Both pictures take one scale, never above their own size, with their tops in
// line. They stack when that makes them larger.
function layout() {
  const width = stage.clientWidth, height = stage.clientHeight;
  const sizes = panes.flatMap(({ size, otherSize }) => [size, otherSize]).filter(Boolean);
  if (!width || !height || !panes.length) return;
  const w = Math.max(...sizes.map(size => size.w), 1), h = Math.max(...sizes.map(size => size.h), 1);
  const pair = panes.length === 2;
  const beside = { w: pair ? (width - GAP) / 2 : width, h: height - CAPTION };
  const stacked = { w: width, h: (height - STACK_GAP) / 2 - CAPTION };
  const fit = room => Math.min(1, room.w / w, room.h / h);
  const stacks = pair && sizes.length && fit(stacked) > fit(beside) * 1.02;
  const room = stacks ? stacked : beside;
  scale = sizes.length ? fit(room) : 1;
  zoomLevels = pictureZoom(w, h, w * scale, room.w);
  zoom = Math.min(zoom, zoomLevels.max);
  stage.classList.toggle('pv-stacked', Boolean(stacks));
  stage.classList.toggle('pv-zoomed', zoom > MIN);
  for (const pane of panes) {
    const { crop, size } = pane;
    pane.w = Math.min(room.w, size ? size.w * scale * zoom : 360);
    pane.h = Math.min(room.h, size ? size.h * scale * zoom : 200);
    Object.assign(crop.style, { width: `${pane.w}px`, height: `${pane.h}px` });
  }
  const tallest = Math.max(...panes.map(pane => pane.h));
  for (const { figure } of panes) figure.style.height = stacks ? '' : `${tallest + CAPTION}px`;
  place();
  const percent = `${Math.round(zoom * 100)}%`;
  button('fit').textContent = percent;
  button('fit').setAttribute('aria-label', `Zoom ${percent}. Fit both pictures`);
  button('out').disabled = zoom <= MIN;
  button('in').disabled = zoom >= zoomLevels.max || !sizes.length;
}

// Puts the same part of each picture in the middle of its frame.
function place() {
  // As far as the picture with the most still to show goes.
  for (const [axis, of] of [['x', 'w'], ['y', 'h']]) {
    const reach = Math.max(0, ...panes.filter(pane => pane.size).map(pane => .5 - pane[of] / 2 / (pane.size[of] * scale * zoom)));
    spot[axis] = Math.min(.5 + reach, Math.max(.5 - reach, spot[axis]));
  }
  for (const pane of panes) {
    for (const [img, size] of [[pane.size && pane.img, pane.size], [pane.swap, pane.otherSize]]) {
      if (!img) continue;
      const full = { w: size.w * scale * zoom, h: size.h * scale * zoom };
      const offset = (frame, length, middle) => (length <= frame ? 0 : Math.max(frame - length, Math.min(0, frame / 2 - middle * length)));
      const left = offset(pane.w, full.w, spot.x), top = offset(pane.h, full.h, spot.y);
      const frame = { width: `${full.w}px`, height: `${full.h}px`, left: `${left}px`, top: `${top}px` };
      Object.assign(img.style, frame);
      if (pane.marks && img === (swapped && pane.swap ? pane.swap : pane.img)) {
        Object.assign(pane.marks.style, frame);
        const area = comparison.areas[changeAt];
        const nearLeft = left + area.left * full.w < 22;
        const nearRight = pane.w - left - area.right * full.w < 22;
        pane.marks.classList.toggle('pv-pin-right', nearLeft && !nearRight);
        pane.marks.classList.toggle('pv-pin-inside', nearLeft && nearRight);
      }
    }
  }
}

// ---------- zoom ----------
// Zooms both pictures. What is under the pointer stays under it in the picture
// it is over, and the other shows the same part.
function zoomTo(next, point = null, dx = 0, dy = 0) {
  next = Math.max(MIN, Math.min(zoomLevels.max, next));
  if ((next === zoom && !dx && !dy) || !panes.some(({ size }) => size)) return;
  const pane = point && panes.find(({ crop, size }) => size && crop.contains(point.target));
  const before = pane?.img.getBoundingClientRect();
  const to = pane && zoomAround(new Transform(zoom, before.left, before.top), next, point.clientX, point.clientY, dx, dy);
  zoom = next;
  layout();
  if (!pane || zoom === MIN) return;
  // The crop can grow or move during layout. Share its new centre as a
  // fraction of the picture, since the two originals can differ in size.
  const under = pane.crop.getBoundingClientRect(), box = pane.img.getBoundingClientRect();
  spot.x = (under.left + under.width / 2 - to.x) / box.width;
  spot.y = (under.top + under.height / 2 - to.y) / box.height;
  place();
}
function pan(dx, dy) {
  const { size } = panes.find(pane => pane.size) || {};
  if (!size) return;
  spot.x -= dx / (size.w * scale * zoom);
  spot.y -= dy / (size.h * scale * zoom);
  place();
}

// ---------- around the pictures ----------
function drawBar() {
  const shown = current(), run = runById(runId);
  const offer = shown.offer || null;
  if (offer && offer.digest !== drawnBuild) {
    if (drawnBuild) turnedAt = Date.now();
    drawnBuild = offer.digest;
  }
  runAt = options.runs.indexOf(shown);
  const path = planProjectPath(run?.meta);
  find('.pv-project').innerHTML = path ? projectIconHtml(path, planProjectName(run.meta)) : '';
  const title = find('h2');
  title.textContent = title.title = shown.title;
  find('.pv-proof').innerHTML = !offer ? '' : offer.blocked ? esc(offer.blocked)
    : [proofHtml(offer), esc(offer.button?.note || '')].filter(Boolean).join(' · ');
  button('markup').hidden = !takesMarkup(runId);
  // From a run's own page it would lead nowhere new.
  button('run').hidden = !options.openRun;
  const ship = button('ship');
  ship.hidden = !offer?.button;
  ship.disabled = Boolean(shown.busy);
  ship.textContent = !offer?.button ? '' : shown.unsure ? 'Open run' : shown.busy ? offer.button.busy : offer.button.label;
  const error = find('.pv-error');
  if (error.textContent !== (shown.error || '')) error.textContent = shown.error || '';
  error.hidden = !shown.error;
}

function drawHead() {
  const { screens } = current(), screen = screens[at];
  options.selected = screen;
  const name = find('h3');
  name.textContent = name.title = screen.name;
  pairExport.show(screen, sideShown(screen) === 'both' ? null : screen[sideShown(screen)]);
  find('.pv-tools').hidden = !screen.before;
  const [was, now] = sideLabels(screen);
  for (const choice of root.querySelectorAll('[data-pv-side]')) {
    if (choice.dataset.pvSide !== 'both') choice.textContent = choice.dataset.pvSide === 'before' ? was : now;
    choice.setAttribute('aria-pressed', String(choice.dataset.pvSide === side));
  }
  find('.pv-count').textContent = screens.length > 1 ? `${at + 1} of ${screens.length}` : '';
  find('.pv-step').hidden = walk().length < 2;
}

let stripSays = '';
function drawStrip() {
  const shown = current(), runs = shownRuns();
  const next = runs[runs.findIndex(run => run.id === runId) + 1];
  const all = [...shown.screens.map((screen, index) => ({ screen, run: shown, index, name: screen.name })),
    ...(next ? [{ screen: next.screens[0], run: next, index: 0, name: `Next: ${next.title}` }] : [])];
  const says = JSON.stringify(all.map(({ screen, run, index, name }) => [run.id, index, name, screen.before, screen.after]));
  const focused = says !== stripSays && thumbs.contains(document.activeElement) ? document.activeElement.dataset : null;
  if (says !== stripSays) {
    stripSays = says;
    thumbs.innerHTML = all.map(({ screen, run, index, name }) => `<button type="button" class="pv-thumb${run === shown ? '' : ' pv-following'}" data-pv-run="${esc(run.id)}" data-pv-screen="${index}" title="${esc(name)}">
      <span class="pv-duo">${[screen.before, screen.after].filter(Boolean).map(src => `<img src="${esc(src)}" alt="" loading="lazy" decoding="async" draggable="false">`).join('')}</span><span class="pv-name">${esc(name)}</span></button>`).join('');
  }
  thumbs.hidden = walk().length < 2;
  for (const thumb of thumbs.children) {
    const here = thumb.dataset.pvRun === runId && Number(thumb.dataset.pvScreen) === at;
    if (here) thumb.setAttribute('aria-current', 'true'); else thumb.removeAttribute('aria-current');
    if (focused && thumb.dataset.pvRun === focused.pvRun && thumb.dataset.pvScreen === focused.pvScreen) {
      thumb.focus({ preventScroll: true });
    }
    if (here) thumb.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  const { button: press } = shown.offer || {};
  find('.pv-keys').innerHTML = [
    [walk().length > 1 && '<b>Arrow keys</b> change screen', shown.screens[at].before && 'hold <b>Space</b> to swap them in place'],
    [`<b>Click</b> zooms${sideShown(shown.screens[at]) === 'both' ? ' both' : ''}`, press && !shown.unsure && `<b>${SHIP_KEY}</b> ${shipSays(press)}`, '<b>Esc</b> closes'],
  ].map(line => line.filter(Boolean).join(' · ')).filter(Boolean).join('<br>');
}

const drawWords = () => { drawBar(); drawHead(); drawStrip(); };

// ---------- moving ----------
// A new selection, a reversal or closing the viewer cancels pending steps.
let pendingStep = null;
function show(run, index, { say = true } = {}) {
  pendingStep = null;
  if (runId && run.id !== runId) turnedAt = Date.now();
  runId = run.id;
  at = index;
  zoom = MIN;
  spot = { x: .5, y: .5 };
  keepNear();
  drawWords();
  drawStage();
  const { name } = run.screens[at];
  if (say) announce(run.screens.length > 1 ? `${name}, ${at + 1} of ${run.screens.length}` : name);
  options.onScreen?.(run, at);
  if (run.offer === undefined) readFor(run);
}

async function step(by) {
  if (pendingStep?.by === by) {
    pendingStep.count++;
    return;
  }
  pendingStep = null;
  let count = 1;
  while (count > 0) {
    let list = walk();
    // A gallery can show its first picture before the next one arrives.
    // Keep each press in this direction while we wait to see if we wrap.
    if (options.beforeWrap && !list[placeIn(list) + by]) {
      const request = pendingStep = { by, count };
      await options.beforeWrap(current(), by);
      if (pendingStep !== request) return;
      pendingStep = null;
      count = request.count;
      list = walk();
    }
    if (list.length < 2) return;
    const { run, index } = list[(placeIn(list) + by + list.length) % list.length];
    show(run, index);
    count--;
  }
}

const gateDigest = id => runById(id)?.meta.gateDigest || '';
async function readFor(run) {
  // What its pictures show: Ship is only offered for the same build.
  run.build ??= run.read ?? gateDigest(run.id);
  const digest = run.read = gateDigest(run.id);
  run.offer = null;
  let offer;
  try { offer = await readOffer(runById(run.id)); } catch {
    if (run.read === digest) { run.read = null; setTimeout(follow, READ_AGAIN_MS); }
    return;
  }
  if (run.read !== digest) return;
  if (offer && run.build !== digest) {
    const screens = offerScreens(run.id, offer);
    // A newer build with no pictures of its own has nothing here to ship it by.
    if (!screens.length) return;
    Object.assign(run, { screens, build: digest });
  }
  Object.assign(run, { offer, unsure: false });
  if (isOpen() && current() === run) pairsChanged();
}

// The build in view may ship, or be replaced, from somewhere else. An opener
// that reads its own offers says so itself (pairsChanged).
function follow() {
  const run = isOpen() && current();
  if (run && run.read !== undefined && !run.busy && run.read !== gateDigest(run.id)) readFor(run);
}

// An earlier description can arrive during the import or while a picture
// is open. A replacement build has new pictures, so keep the old position.
function screenPosition(run, selected, fallback) {
  const index = run.screens.indexOf(selected);
  return index < 0 ? Math.min(fallback, run.screens.length - 1) : index;
}

// Draws what the opener changed in its runs. A run that left takes the reader on.
export function pairsChanged(runs = options?.runs) {
  if (!isOpen() || options.runs !== runs) return;
  const run = current();
  if (!run?.screens?.length || run.done) { moveOn(run); return; }
  at = screenPosition(run, options.selected, at);
  keepNear();
  drawWords();
  if (drawnPair !== pairKey(run.screens[at])) drawStage();
}

// On to the run after `gone`, or the first one left; with none left it closes.
function moveOn(gone) {
  const { runs } = options;
  const after = runs.slice(gone ? runs.indexOf(gone) + 1 : runAt).find(run => shownRuns().includes(run)) || shownRuns()[0];
  if (after) show(after, 0);
  else closePairs();
}

async function ship() {
  const run = current();
  if (Date.now() - turnedAt < SHIP_SETTLE_MS) return;
  if (run.unsure) { goTo(`#${encodeURIComponent(run.id)}`); return; }
  await shipShown(run, 'Before and after', () => {
    if (isOpen() && runId === run.id && !run.done) { drawBar(); drawStrip(); }
    options?.onChange?.(run);
  });
  // The opener may already have moved it on.
  if (run.done && isOpen() && runId === run.id) moveOn(run);
  follow();
}

function goTo(hash) {
  closePairs();
  location.hash = hash;
}

// Marks are for the run's own Chat, so its page opens first, with After alone.
function markUp() {
  const id = runId, items = screenItems(current().screens[at]);
  closePairs();
  afterGoingTo(id, () => window.postMessage({ type: 'orc-lightbox', items, i: items.length - 1, feedbackRunId: id, markup: true }, location.origin));
}

function setSwapped(on) {
  swapped = on;
  const pane = panes.find(({ swap }) => swap);
  if (!pane) return;
  pane.figure.classList.toggle('pv-swapped', on);
  pane.figure.querySelector('b').textContent = on ? pane.otherWords : pane.words;
  if (pane.marks) place();
}

function setSide(next) {
  side = next;
  zoom = MIN;
  drawHead();
  drawStrip();
  drawStage();
}

export function showPairs({ runs, run, screen, selected, onScreen, onChange, beforeWrap, focusOnClose, openRun }) {
  // It may have shipped while this file was loading.
  const first = runs.find(({ id }) => id === run);
  if (!first?.screens.length) return;
  if (!isOpen()) {
    lastFocus = document.activeElement;
    root.hidden = false;
    document.documentElement.style.overflow = 'hidden';
    holdInert('pair-viewer', document.querySelectorAll('body > :not(#pair-viewer):not(#image-menu):not(#toast-region)'));
  }
  options = { runs, onScreen, onChange, beforeWrap, focusOnClose, openRun };
  side = 'both';
  swapped = false;
  highlighting = false;
  stripSays = runId = drawnBuild = drawnPair = '';
  openedAt = location.href;
  show(first, screenPosition(first, selected, screen));
  stage.focus({ preventScroll: true });
  keepToastsClearOf(find('.pv-strip'), 'player');
}

export function closePairs() {
  if (!isOpen()) return;
  pendingStep = null;
  pairExport.show(null);
  closeImageMenu();
  drawing += 1;
  root.hidden = true;
  keepToastsClearOf(null, 'player');
  document.documentElement.style.overflow = '';
  holdInert('pair-viewer');
  stage.replaceChildren();
  thumbs.replaceChildren();
  panes = [];
  kept.clear();
  comparison = null;
  swapped = false;
  drag = null;
  const target = options?.focusOnClose?.(at) || lastFocus;
  restorePictureFocus(target, isOpen);
  lastFocus = options = null;
}
orcRegisterOverlayCloser('pair-viewer', closePairs);
// A pop-up over it, or Back, goes to another page.
window.addEventListener('hashchange', () => { if (location.href !== openedAt) closePairs(); });

// ---------- presses ----------
const PRESSES = {
  out: () => zoomTo(zoom / STEP), in: () => zoomTo(zoom * STEP), fit: () => zoomTo(MIN),
  highlight: () => { highlighting = !highlighting; selectChange(0); },
  earlier: () => selectChange(-1), later: () => selectChange(1),
  previous: () => step(-1), next: () => step(1), markup: markUp, ship, close: closePairs,
  run: () => goTo(`#${encodeURIComponent(runId)}`),
};
root.addEventListener('click', event => {
  if (pairExport.menu.contains(event.target)) return;
  const pressed = event.target.closest('button');
  if (!pressed) return;
  const { pv, pvSide, pvRun, pvScreen } = pressed.dataset;
  if (pvSide) setSide(pvSide);
  else if (pvRun) show(options.runs.find(run => run.id === pvRun), Number(pvScreen));
  else PRESSES[pv]();
  // Only the keyboard leaves the focus on a control, so Space and Enter keep
  // their jobs here after a click.
  if (event.detail && isOpen()) stage.focus({ preventScroll: true });
});

// A wide strip is shown whole in its small picture, not cropped to its middle.
thumbs.addEventListener('load', ({ target: img }) => img.classList.toggle('pv-whole', img.naturalWidth > img.naturalHeight * WIDE_RATIO), true);

// Empty space belongs to After, or to the only picture on screen.
function pictureMenu(event) {
  const pane = panes.find(({ figure }) => figure.contains(event.target)) || panes.at(-1);
  if (!pane?.size) return;
  drag = null;
  pairExport.openContext(event, swapped && pane.swap ? pane.swap : pane.img, stage);
}
stage.addEventListener('contextmenu', pictureMenu);

let drag = null;
const pointers = bindZoom(stage, {
  scale: () => zoom,
  zoomBy: (by, point, dx, dy) => zoomTo(zoom * by, point, dx, dy),
  scroll: scrollPictures,
});
// A shorter picture leaves part of its figure empty below the crop.
const onBackdrop = target => target === stage || target?.matches('.pv-pic');
// Check the menu before the document's pointerdown handler dismisses it.
window.addEventListener('pointerdown', event => {
  if (!isOpen() || !stage.contains(event.target) || isImageMenuOpen()) return;
  // Ctrl-click is a Mac's right click, and belongs to the picture's menu.
  if (event.button !== 0 || event.ctrlKey) return;
  if (!event.isPrimary) {
    if (drag) {
      drag.moved = true;
      pointers.down(event);
      stage.setPointerCapture(event.pointerId);
    }
    return;
  }
  const backdrop = onBackdrop(event.target);
  if (!backdrop && !event.target.closest('.pv-crop:not(.pv-missing)')) return;
  drag = { moved: false, target: event.target, backdrop };
  pointers.down(event);
  stage.setPointerCapture(event.pointerId);
}, true);
stage.addEventListener('pointermove', event => {
  if (!drag) return;
  const last = pointers.move(event, drag.moved ? 0 : 4);
  if (!last) return;
  const dx = event.clientX - last.clientX, dy = event.clientY - last.clientY;
  drag.moved = true;
  if (!drag.backdrop && zoom > MIN) { stage.classList.add('pv-panning'); pan(dx, dy); }
});
function lift(event) {
  if (!pointers.up(event) || pointers.count) return;
  stage.classList.remove('pv-panning');
  const press = drag;
  drag = null;
  if (!press || press.moved || event.type !== 'pointerup') return;
  if (press.backdrop) {
    if (onBackdrop(document.elementFromPoint(event.clientX, event.clientY))) closePairs();
    return;
  }
  // A click goes in once, and from any zoom all the way back.
  zoomTo(zoom > MIN ? MIN : zoomLevels.click, { clientX: event.clientX, clientY: event.clientY, target: press.target });
}
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) stage.addEventListener(type, lift);

let flick = { at: 0, turned: 0, size: 0, sum: 0 };
function scrollPictures(event, dx, dy) {
  if (zoom > MIN) { pan(-dx, -dy); return; }
  const by = Math.abs(dy) >= Math.abs(dx) ? dy : dx, size = Math.abs(by), now = event.timeStamp;
  const quiet = now - flick.at > FLICK_QUIET_MS;
  // One flick, one screen: what follows it only counts once it stops, or swells again.
  if (quiet || (flick.turned && now - flick.turned > FLICK_AGAIN_MS && size > flick.size * 1.6 + 8)) flick = { turned: 0, sum: 0 };
  Object.assign(flick, { at: now, size, sum: flick.sum + by });
  if (flick.turned || Math.abs(flick.sum) < 24) return;
  flick.turned = now;
  step(flick.sum > 0 ? 1 : -1);
}

// The keys are taken before anything under the viewer hears them. A pop-up
// over it, which can hold a text box, keeps its own.
window.addEventListener('keydown', event => {
  if (!isOpen() || isImageMenuOpen() || event.isComposing || event.target.closest?.('#toast-region')) return;
  if (pairExport.menu.open && event.key !== 'Tab') return;
  if (event.target === pairExport.menu && ['ArrowDown', 'ArrowUp'].includes(event.key)) return;
  const mod = event.metaKey || event.ctrlKey;
  const take = () => { event.preventDefault(); event.stopPropagation(); };
  if (mod && !event.altKey && !event.shiftKey) {
    const by = { BracketRight: STEP, BracketLeft: 1 / STEP }[event.code] ?? { ']': STEP, '[': 1 / STEP }[event.key];
    if (by) { take(); zoomTo(zoom * by); }
    if (event.key === 'Enter') { take(); if (!event.repeat && current().offer?.button) ship(); }
    return;
  }
  if (mod || event.altKey) return;
  if (event.target === stage && (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) {
    pictureMenu(event);
    return;
  }
  if (event.key === 'Escape') { take(); closePairs(); return; }
  if (STEPS[event.key]) { take(); step(STEPS[event.key]); return; }
  if (event.key === '+' || event.key === '=') { take(); zoomTo(zoom * STEP); return; }
  if (event.key === '-' || event.key === '_') { take(); zoomTo(zoom / STEP); return; }
  if (event.key === '0') { take(); zoomTo(MIN); return; }
  if (event.key === 'Tab') {
    take();
    if (pairExport.menu.open) pairExport.menu.close('programmatic', true);
    const stops = [...root.querySelectorAll('button, orc-menu')].filter(stop => !stop.disabled && stop.getClientRects().length);
    const here = stops.indexOf(document.activeElement);
    // Enter the toolbar at zoom even if Ship has already appeared.
    if (here < 0 && !event.shiftKey) stops.find(stop => stop !== button('ship')).focus();
    else stops[(Math.max(here, 0) + (event.shiftKey ? -1 : 1) + stops.length) % stops.length].focus();
    return;
  }
  if (event.key !== ' ' || (document.activeElement !== stage && root.contains(document.activeElement))) return;
  take();
  if (!event.repeat) setSwapped(true);
}, true);
window.addEventListener('keyup', event => {
  if (event.key === ' ' && swapped) { event.preventDefault(); setSwapped(false); }
}, true);
window.addEventListener('blur', () => { if (swapped) setSwapped(false); });

new ResizeObserver(() => { if (isOpen()) layout(); }).observe(stage);
document.addEventListener('orc:runs', () => {
  follow();
  if (isOpen() && current()) drawBar();
});
