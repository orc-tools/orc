// Greg in the QA window. He floats in a corner of the tested app's area;
// clicking him opens a small card beside him with the conversation in it
// (qa-greg-chat.js).
//
// In Orc.app the tested page is a native browser laid over the QA page, so
// Greg and his card would sit underneath it. `syncCutouts` tells the app
// which rectangles to cut out of that browser so they show through, and
// where to draw Greg's face over it, so the tested page shows around him.

import { createGregChat, store, stored } from './qa-greg-chat.js';
import { escapeHtml } from './qa-step-text.js';
import { rectsOverBrowser } from './over-browser.js';

const CORNERS = ['br', 'bl', 'tr', 'tl'];
const CORNER_KEY = 'orcQaGregCorner';
// Where he was dropped, as fractions of the room he can move in.
const SPOT_KEY = 'orcQaGregSpot';
const DRAG_START = 6;

// A CSS colour as `#rrggbb`, as Orc.app reads colours, or null when it is
// not one or not opaque.
let colorCanvas = null;
function hexColor(css) {
  colorCanvas ??= document.createElement('canvas').getContext('2d');
  if (!colorCanvas) return null;
  colorCanvas.fillStyle = '#000000';
  colorCanvas.fillStyle = css.trim();
  const value = colorCanvas.fillStyle;
  return /^#[0-9a-f]{6}$/i.test(value) ? value : null;
}

// The corner of `box` nearest to the point, as 'br', 'bl', 'tr' or 'tl'.
export function nearestCorner(box, x, y) {
  const vertical = y < box.top + box.height / 2 ? 't' : 'b';
  const horizontal = x < box.left + box.width / 2 ? 'l' : 'r';
  return vertical + horizontal;
}

// A stored drop spot, or null when there is none or it is not one.
export function parseSpot(text) {
  try {
    const spot = JSON.parse(text);
    const ok = value => typeof value === 'number' && value >= 0 && value <= 1;
    return spot && ok(spot.x) && ok(spot.y) ? { x: spot.x, y: spot.y } : null;
  } catch { return null; }
}

// The corner an arrow key moves Greg to from `corner`.
export function cornerAfterKey(corner, key) {
  const [vertical, horizontal] = corner;
  if (key === 'ArrowLeft') return vertical + 'l';
  if (key === 'ArrowRight') return vertical + 'r';
  if (key === 'ArrowUp') return 't' + horizontal;
  if (key === 'ArrowDown') return 'b' + horizontal;
  return corner;
}

// What Greg starts with, as the chips under his name.
export function knownThings({ pr, review, steps, page, diff }) {
  const things = [pr?.number ? `PR #${pr.number}` : review ? 'this pull request' : 'this run'];
  if (diff) things.push('its diff');
  if (steps) things.push(`${steps} QA step${steps === 1 ? '' : 's'}`);
  if (page) things.push('this page');
  return things;
}

// `where()` is the QA window's own state: {ready, review, pr, steps, step,
// page}. `post(message)` reaches Orc.app; `native()` says whether it is there.
export function mountGreg({ runId, root, pane, where, native, post, announce, perform, stepsChanged, isActive = () => true, embedded = false }) {
  const ac = new AbortController();
  const { signal } = ac;
  const openKey = 'orc-qa-chat-open:' + runId;
  const talk = createGregChat({
    runId, where, announce, perform, stepsChanged, isActive, onPaint: () => paint(), onEscape: event => { event.preventDefault(); setOpen(false); },
    placeholder: 'Ask, or tell Greg what to set up…',
    hello: `Ask me what this ${where().review ? 'pull request' : 'run'} changes, or tell me what to set up: steps to add or reword, pages or tabs to open, or test data such as a team or an API key.`,
  });
  const { face, messages, form, input } = talk;
  const faceUrl = new URL(face, location.href).href;

  const chat = {
    open: stored(sessionStorage, openKey) === '1',
    corner: CORNERS.includes(stored(localStorage, CORNER_KEY)) ? stored(localStorage, CORNER_KEY) : 'br',
    // Where he was dropped; null keeps him at his corner.
    spot: parseSpot(stored(localStorage, SPOT_KEY)),
  };
  let drag = null;
  let dragged = false;
  let lastCutouts = null;

  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'qa-greg';
  button.className = 'qa-greg';
  button.setAttribute('aria-label', 'Ask Greg about this change');
  button.setAttribute('aria-controls', 'qa-chat');
  button.setAttribute('aria-describedby', 'qa-greg-hint');
  button.innerHTML = `<img src="${escapeHtml(face)}" alt="" draggable="false">`;

  const hint = document.createElement('span');
  hint.id = 'qa-greg-hint';
  hint.hidden = true;
  hint.textContent = 'Drag him anywhere, or use the arrow keys to send him to a corner.';

  const card = document.createElement('section');
  card.id = 'qa-chat';
  card.className = 'qa-chat';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', 'Chat with Greg');
  card.hidden = true;
  card.innerHTML = `<header class="qa-chat-head">
      <img src="${escapeHtml(face)}" alt="">
      <div><h2>Greg</h2><p></p></div>
      <button type="button" class="qa-chat-close" data-chat="close" aria-label="Close the chat">×</button>
    </header>
    <div class="qa-chat-knows"></div>
`;
  const knows = card.querySelector('.qa-chat-knows');
  const lasts = card.querySelector('.qa-chat-head p');
  card.append(messages, form);
  pane.append(button, hint, card);

  function paint() {
    const at = where();
    const shown = Boolean(at.ready);
    button.hidden = !shown;
    card.hidden = !shown || !chat.open;
    button.dataset.corner = card.dataset.corner = chat.corner;
    if (!drag?.moved) place();
    button.setAttribute('aria-expanded', String(chat.open));
    button.classList.toggle('is-working', talk.working());
    if (shown && chat.open) {
      knows.innerHTML = 'Has read ' + knownThings({
        pr: at.pr, review: at.review, steps: at.steps, page: at.page, diff: talk.knowsDiff(),
      }).map(thing => `<span>${escapeHtml(thing)}</span>`).join('');
      lasts.textContent = talk.kept() ? 'The same chat as in the QA tab. Closing Orc ends it.'
        : `A fresh chat. Closing ${embedded ? 'this QA session' : 'the QA window'} deletes it.`;
      talk.paint();
    }
    syncCutouts();
  }

  // ---------- open, close, corners ----------

  function setOpen(open, { focus = true } = {}) {
    chat.open = open;
    talk.closeMenu();
    store(sessionStorage, openKey, open ? '1' : '');
    paint();
    if (open) {
      talk.scrollToEnd();
      if (!talk.loaded()) talk.load();
      if (focus) input.focus();
    } else if (focus) button.focus();
  }

  // An arrow key sends him to a corner; a drop leaves him at `spot`, and the
  // corner is then the nearest one, which says where his card opens.
  function setCorner(corner, spot = null) {
    chat.corner = corner;
    chat.spot = spot;
    store(localStorage, CORNER_KEY, corner);
    store(localStorage, SPOT_KEY, spot ? JSON.stringify(spot) : '');
    paint();
  }

  // The room he moves in, in the coordinates his left and top are set in:
  // the pane, or the window when the narrow layout fixes him to it. A page
  // step's toolbar stays clear, as his top corners keep it clear.
  function room() {
    if (getComputedStyle(button).position === 'fixed') {
      return { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight, floor: 0, inset: 0 };
    }
    const box = pane.getBoundingClientRect();
    const toolbar = pane.querySelector('.qa-toolbar');
    // A panel docked along the pane's foot (the inspector's) is floor too.
    const floor = parseFloat(pane.style.getPropertyValue('--qa-floor')) || 0;
    return { left: box.left, top: box.top, width: box.width, height: Math.max(0, box.height - floor), floor, inset: toolbar ? toolbar.offsetHeight : 0 };
  }

  const clamp = (value, low, high) => Math.min(Math.max(value, low), Math.max(low, high));

  // Puts him at his drop spot and his card beside him. Without a spot both
  // keep to their corner's stylesheet place.
  function place() {
    const sides = ['left', 'top', 'right', 'bottom'];
    if (!chat.spot || button.hidden) {
      for (const side of sides) button.style[side] = card.style[side] = '';
      card.style.height = '';
      return;
    }
    const area = room();
    const size = button.offsetWidth;
    const left = clamp(chat.spot.x * (area.width - size), 0, area.width - size);
    const top = clamp(chat.spot.y * (area.height - size), area.inset, area.height - size);
    Object.assign(button.style, { left: `${left}px`, top: `${top}px`, right: 'auto', bottom: 'auto' });
    if (card.hidden) return;
    // The card opens above him in the bottom half and below him in the top,
    // lined up with his outer side, as it does at a corner.
    const [vertical, horizontal] = chat.corner;
    const width = Math.min(392, area.width - 32);
    const margin = 16;
    if (horizontal === 'r') {
      Object.assign(card.style, { left: 'auto', right: `${clamp(area.width - left - size - 6, margin, area.width - width - margin)}px` });
    } else {
      Object.assign(card.style, { right: 'auto', left: `${clamp(left - 6, margin, area.width - width - margin)}px` });
    }
    if (vertical === 'b') {
      const bottom = area.height - top + 12;
      Object.assign(card.style, { top: 'auto', bottom: `${bottom + area.floor}px`, height: `${Math.max(200, Math.min(570, area.height - bottom - Math.max(area.inset, margin)))}px` });
    } else {
      const from = top + size + 12;
      Object.assign(card.style, { bottom: 'auto', top: `${from}px`, height: `${Math.max(200, Math.min(570, area.height - from - margin))}px` });
    }
  }

  // The rectangles Orc.app cuts out of its browser so his card shows. Greg's
  // own does not paint: it only lets presses through to him here, and the
  // app draws his face (`greg`) over its browser, so the tested page shows
  // around him. An older app ignores both and cuts him a hole.
  function syncCutouts() {
    if (!native() || !isActive()) return;
    const rects = [];
    let greg = null;
    for (const [node, radius] of [[button, null], [card, 12], ...Array.from(root.querySelectorAll(':is(.qa-pane *, .qa-shell-status-pop)[data-qa-cutout]:not([hidden])'), node => [node, Number(node.dataset.qaCutoutRadius) || 5])]) {
      if (node.hidden) continue;
      const box = node.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      const rect = { x: box.x, y: box.y, width: box.width, height: box.height };
      if (node === button) {
        rects.push({ ...rect, radius: box.width / 2, paint: false });
        greg = { ...rect, face: faceUrl };
        // His working dot, which the browser covers along with the rest of him.
        if (button.classList.contains('is-working') && !chat.open) {
          const style = getComputedStyle(button);
          greg.dot = hexColor(style.getPropertyValue('--accent'));
          greg.dotRing = hexColor(style.getPropertyValue('--bg'));
        }
      } else if (node.dataset?.qaCutout === 'show') rects.push({ ...rect, radius, hit: false });
      else rects.push({ ...rect, radius });
    }
    // First, as the app takes only so many and a page can carry many pins.
    rects.unshift(...rectsOverBrowser());
    const message = greg ? { action: 'cutouts', rects, greg } : { action: 'cutouts', rects };
    const key = JSON.stringify(message);
    if (key === lastCutouts) return;
    lastCutouts = key;
    post(message);
  }

  button.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    // The hover lift changes the painted rectangle, not the drop coordinates.
    const area = room();
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false,
      dx: event.clientX - area.left - button.offsetLeft, dy: event.clientY - area.top - button.offsetTop };
    button.setPointerCapture?.(event.pointerId);
  });
  button.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.id) return;
    if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < DRAG_START) return;
    if (!drag.moved) {
      drag.moved = true;
      // The card would trail behind him; it comes back at the new corner.
      drag.wasOpen = chat.open;
      if (chat.open) setOpen(false, { focus: false });
      button.classList.add('is-dragging');
    }
    const area = room();
    const size = button.offsetWidth;
    drag.left = clamp(event.clientX - drag.dx - area.left, 0, area.width - size);
    drag.top = clamp(event.clientY - drag.dy - area.top, area.inset, area.height - size);
    Object.assign(button.style, { left: `${drag.left}px`, top: `${drag.top}px`, right: 'auto', bottom: 'auto' });
    syncCutouts();
  });
  const endDrag = event => {
    if (!drag || event.pointerId !== drag.id) return;
    const ended = drag;
    drag = null;
    if (!ended.moved) return;
    button.classList.remove('is-dragging');
    // A mouse drag ends in a click, which must not also open the chat.
    dragged = event.type === 'pointerup' && event.pointerType === 'mouse';
    // He stays where he was let go, and the next window opens him there.
    const area = room();
    const size = button.offsetWidth;
    const spot = {
      x: area.width > size ? ended.left / (area.width - size) : 0,
      y: area.height > size ? ended.top / (area.height - size) : 0,
    };
    setCorner(nearestCorner({ left: 0, top: 0, width: area.width, height: area.height }, ended.left + size / 2, ended.top + size / 2), spot);
    if (ended.wasOpen) setOpen(true, { focus: false });
  };
  button.addEventListener('pointerup', endDrag);
  button.addEventListener('pointercancel', endDrag);
  button.addEventListener('click', () => {
    if (dragged) { dragged = false; return; }
    setOpen(!chat.open);
  });
  button.addEventListener('keydown', event => {
    if (!event.key.startsWith('Arrow') || event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    const corner = cornerAfterKey(chat.corner, event.key);
    if (corner !== chat.corner) setCorner(corner);
  });

  card.querySelector('.qa-chat-close').addEventListener('click', () => setOpen(false));
  // Its keys are the chat's too, not the window's step shortcuts.
  card.addEventListener('keydown', event => {
    event.stopPropagation();
    if (event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); setOpen(false); }
  });

  let disposed = false;
  // Put away inside Orc's shell, he still tells the server the chat is open.
  const keepaliveTimer = embedded ? setInterval(() => {
    if (!disposed && !isActive() && !talk.working()) talk.load();
  }, 30000) : null;
  // A resized window keeps him at the same share of the room, inside it.
  const resized = () => { if (!disposed && isActive()) { if (!drag?.moved) place(); syncCutouts(); } };
  const resizeObserver = window.ResizeObserver ? new ResizeObserver(resized) : null;
  resizeObserver?.observe(pane);
  window.addEventListener('resize', resized, { signal });

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (keepaliveTimer) clearInterval(keepaliveTimer);
    resizeObserver?.disconnect();
    ac.abort();
    talk.dispose();
    button.remove();
    hint.remove();
    card.remove();
  }

  root.classList.toggle('qa-native', Boolean(native()));
  paint();
  talk.load();
  return { sync: paint, syncCutouts, dispose };
}
