// orc-ui: the sidebar's bottom row. Plugins add their buttons to it, the
// ones that do not fit move into the More menu, and the person can drag
// them, in the row or in the menu, into their own order.

import { orcRegisterOverlayCloser } from './panel-navigation.js';
import { $ } from './core.js';
import { announce } from './dom-text.js';
import { reducedMotion } from './motion.js';

const footer = $('sidebar-footer');
const more = $('sidebar-more');

// One order for all of Orc in this browser, kept by each button's id.
const FOOTER_ORDER_KEY = 'orcSidebarFooterOrder';
// A mouse drag starts after this many pixels, so a plain click still opens
// the screen. A finger holds still this long to pick a button up instead.
const DRAG_SLOP = 4;
const HOLD_MS = 350;
const HOLD_SLOP = 8;

const buttons = () => [...footer.children].filter(item => item !== more);
const buttonKey = item => item.id || item.getAttribute('label') || '';
const shown = item => !('overflowed' in item.dataset) && item.getClientRects().length > 0;
const collapsed = () => Boolean(footer.closest('[data-sidebar-collapsed]'));

function savedOrder() {
  try {
    const order = JSON.parse(localStorage.getItem(FOOTER_ORDER_KEY) || '[]');
    return Array.isArray(order) ? order.filter(key => typeof key === 'string') : [];
  } catch { return []; }
}

// A plugin that is switched off keeps its place for when it comes back.
function saveOrder() {
  const keys = buttons().map(buttonKey).filter(Boolean);
  const absent = savedOrder().filter(key => !keys.includes(key));
  try { localStorage.setItem(FOOTER_ORDER_KEY, JSON.stringify([...keys, ...absent])); } catch {}
}

// Moves only the buttons out of place, ahead of More.
function arrange(wanted) {
  wanted.forEach((item, index) => {
    const there = footer.children[index];
    if (there !== item) there.before(item);
  });
}

// Buttons the saved order names take their places; one it does not name,
// such as a newly installed plugin's, joins at the end. More stays last.
function applyOrder() {
  const rank = new Map(savedOrder().map((key, index) => [key, index]));
  arrange(buttons().map((item, index) => ({ item, index, rank: rank.get(buttonKey(item)) ?? Infinity }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(({ item }) => item));
}

// Themes hang decoration off the row's edge, which scrollWidth counts, so
// the last button's own edge is what says whether the row fits.
function fits(includeMore = true) {
  const candidates = includeMore ? [...footer.children] : buttons();
  const visible = candidates.filter(item => item.getClientRects().length);
  const edge = footer.getBoundingClientRect().right - parseFloat(getComputedStyle(footer).paddingRight);
  return !visible.length || visible.at(-1).getBoundingClientRect().right <= edge + 0.5;
}

const overflowed = () => [...footer.querySelectorAll(':scope > [data-overflowed]')];

// Each button names itself under its icon, so the row reads without hovering:
// a plugin's short `data-caption`, else its label. Screen readers already hear
// the label, so the caption stays out of the accessibility tree.
const captionText = item => item.dataset.caption || item.getAttribute('label') || item.getAttribute('aria-label') || '';
// A toggle's title says its state ("Stay awake: off"); its name alone does not.
const menuText = item => item.getAttribute('label') || item.title || item.getAttribute('aria-label') || '';

function caption(item) {
  const text = captionText(item);
  let span = item.querySelector(':scope > .footer-caption');
  if (!text) { span?.remove(); return; }
  if (!span) {
    span = document.createElement('span');
    span.className = 'footer-caption';
    span.setAttribute('aria-hidden', 'true');
    item.append(span);
  }
  if (span.textContent !== text) span.textContent = text;
}

const rowButtons = new WeakMap();

function menuRow(item, row) {
  const href = item.getAttribute('href');
  if (!row || row.matches('a') !== Boolean(href)) {
    row = document.createElement(href ? 'a' : 'button');
    if (!href) {
      row.type = 'button';
      row.addEventListener('click', () => item.click());
    }
    row.setAttribute('role', 'menuitem');
    row.append(document.createElement('span'));
    rowButtons.set(row, item);
  }
  if (href && row.getAttribute('href') !== href) row.href = href;
  const icon = item.querySelector('svg');
  const oldIcon = row.querySelector('svg');
  if (!icon) oldIcon?.remove();
  else if (!icon.isEqualNode(oldIcon)) {
    oldIcon?.remove();
    row.prepend(icon.cloneNode(true));
  }
  const label = menuText(item);
  if (row.lastElementChild.textContent !== label) row.lastElementChild.textContent = label;
  return row;
}

const menuRows = () => [...more.querySelectorAll('[role="menuitem"]')];

// The trigger icon stays in place: a press that starts on a node which then
// leaves the document never becomes a click.
function fillMenu() {
  for (const row of menuRows()) row.remove();
  more.append(...overflowed().map(item => menuRow(item)));
}

function syncOpenMenu(items) {
  const rows = menuRows();
  const focused = rows.find(row => row === document.activeElement);
  const byButton = new Map(rows.map(row => [rowButtons.get(row), row]));
  const wanted = items.map(item => menuRow(item, byButton.get(item)));
  if (wanted.length === rows.length && wanted.every((row, index) => row === rows[index])) return;

  for (const row of rows) if (!wanted.includes(row)) row.remove();
  // Keep surviving rows connected when only membership changes. A press on
  // a detached row would never reach its link.
  let next = null;
  for (let index = wanted.length - 1; index >= 0; index--) {
    const row = wanted[index];
    if (row.parentElement !== more || row.nextElementSibling !== next) more.insertBefore(row, next);
    next = row;
  }

  if (!focused) return;
  const focus = wanted.includes(focused) ? focused : wanted[0];
  // The menu's slotchange resets its tab stops after rows arrive or leave.
  queueMicrotask(() => {
    if (!more.open || focus.parentElement !== more) return;
    if (document.activeElement === document.body) focus.focus({ preventScroll: true });
    if (document.activeElement === focus) {
      for (const row of menuRows()) row.tabIndex = row === focus ? 0 : -1;
    }
  });
}

// The drag under way, if any. The button it drags along the row never
// leaves the row mid-drag.
let drag = null;
let pinned = null;

const isLink = item => item.matches('orc-icon-button[href]');

// Orc's own destinations; a plugin's leave the row before these.
const OWN_LINKS = new Set(['settings-btn', 'stats-btn', 'servers-btn']);

// Which buttons leave the row first. Once the person has an order, its end
// goes first, whatever it is. Until then the row keeps the look it has always
// had: Settings stays, destinations leave from the end, a plugin's before
// Orc's own, then one a plugin marks `data-keep` (the owner's Feedback, which
// counts what is new), and a toggle such as the Stay awake cup, which shows
// its state, leaves last.
function leavingFirst(items) {
  const candidates = items.filter(item => item !== pinned && item.getClientRects().length).reverse();
  if (savedOrder().length) return candidates;
  const movable = candidates.filter(item => item !== items[0]);
  const links = movable.filter(isLink);
  const kept = links.filter(item => 'keep' in item.dataset);
  const own = links.filter(item => OWN_LINKS.has(item.id) && !kept.includes(item));
  const plugins = links.filter(item => !own.includes(item) && !kept.includes(item));
  return [...plugins, ...own, ...kept, ...movable.filter(item => !isLink(item))];
}

function layout() {
  const before = overflowed();
  const items = buttons();
  for (const item of items) {
    caption(item);
    delete item.dataset.overflowed;
  }
  // Measure the buttons without counting More. Hiding a live trigger also
  // hides its focused menu item. The flex row starts at its leading edge
  // when the buttons are too wide, so the last button still tells us if they fit.
  more.hidden = fits(false);
  if (!more.hidden) {
    for (const item of leavingFirst(items)) {
      item.dataset.overflowed = '';
      if (fits()) break;
    }
  }
  // Before any order is saved, the buttons in More go to the end, so the
  // first drag saves the row as it looks.
  if (!savedOrder().length && !drag?.active) {
    const out = item => 'overflowed' in item.dataset;
    arrange([...items.filter(item => !out(item)), ...items.filter(out)]);
  }
  const after = overflowed();
  if (more.open && after.length) {
    syncOpenMenu(after);
    return;
  }
  more.close('programmatic', false);
  if (after.length === before.length && after.every(item => before.includes(item))) return;
  fillMenu();
}

// The rows are rebuilt as the menu opens, so each carries its button's
// current icon and state.
for (const type of ['pointerdown', 'keydown']) {
  more.addEventListener(type, () => { if (!more.open) fillMenu(); }, true);
}
orcRegisterOverlayCloser('sidebar-more', () => more.close?.('programmatic', false));


// ---- Moving buttons ---------------------------------------------------------

function buttonAt(target) {
  let node = target;
  while (node && node.parentElement !== footer) node = node.parentElement;
  return node && node !== more ? node : null;
}

function announcePlace(item) {
  const items = buttons();
  announce(`${captionText(item) || menuText(item)} moved to ${items.indexOf(item) + 1} of ${items.length}`);
}

// Layout position along an axis, leaving out any slide still running.
function place(element, axis) {
  const rect = element.getBoundingClientRect();
  const shift = new DOMMatrixReadOnly(getComputedStyle(element).transform);
  return axis === 'x'
    ? { start: rect.left - shift.m41, size: rect.width }
    : { start: rect.top - shift.m42, size: rect.height };
}

const edge = (element, axis) => element.getBoundingClientRect()[axis === 'x' ? 'left' : 'top'];

// The others slide to their new places rather than jump.
function slide(elements, axis, change) {
  const first = new Map(elements.map(element => [element, edge(element, axis)]));
  change();
  if (reducedMotion()) return;
  for (const element of elements) {
    for (const animation of element.getAnimations()) animation.cancel();
    const delta = first.get(element) - edge(element, axis);
    if (Math.abs(delta) < 0.5) continue;
    const from = axis === 'x' ? `translateX(${delta}px)` : `translateY(${delta}px)`;
    element.animate([{ transform: from }, { transform: 'none' }], { duration: 160, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  }
}

// The first of `others` whose middle lies past the pointer, or null for the end.
function landingBefore(others, axis, pointer) {
  return others.find(element => {
    const { start, size } = place(element, axis);
    return pointer < start + size / 2;
  }) || null;
}

// Moves `moving` to land before `before`, or after `last` at the end. False
// when it is already there.
function land(moving, before, last) {
  if (before ? moving.nextElementSibling === before : !last || moving.previousElementSibling === last) return false;
  if (before) before.before(moving);
  else last.after(moving);
  return true;
}


function liftedCopy(item) {
  const ghost = document.createElement('div');
  ghost.className = 'footer-drag-ghost';
  ghost.setAttribute('aria-hidden', 'true');
  const icon = item.querySelector('svg')?.cloneNode(true);
  const label = document.createElement('span');
  label.className = 'footer-caption';
  label.textContent = captionText(item);
  ghost.append(...[icon, label].filter(Boolean));
  document.body.append(ghost);
  return ghost;
}

function moveGhost() {
  drag.ghost.style.transform = `translate(${drag.x - drag.grabX}px, ${drag.y - drag.grabY}px)`;
}

function beginDrag() {
  clearTimeout(drag.timer);
  drag.active = true;
  drag.order = buttons();
  (drag.row || drag.item).dataset.dragSlot = '';
  if (!drag.row) pinned = drag.item;
  drag.ghost = liftedCopy(drag.item);
  // Held where it was grabbed in the row, by its middle out of the menu, and
  // lifted a little above the pointer either way.
  const ghostRect = drag.ghost.getBoundingClientRect();
  const itemRect = drag.item.getBoundingClientRect();
  drag.grabX = drag.row ? ghostRect.width / 2 : drag.startX - itemRect.left;
  drag.grabY = (drag.row ? ghostRect.height / 2 : drag.startY - itemRect.top) + 10;
  document.documentElement.toggleAttribute('data-footer-dragging', true);
  moveGhost();
}

function overRow() {
  const rect = footer.getBoundingClientRect();
  return drag.x >= rect.left && drag.x <= rect.right && drag.y >= rect.top - 6 && drag.y <= rect.bottom + 6;
}

function trackRow() {
  const others = buttons().filter(other => other !== drag.item && shown(other));
  const before = landingBefore(others, 'x', drag.x);
  const sliding = [...others, more].filter(element => element.getClientRects().length);
  slide(sliding, 'x', () => land(drag.item, before, others.at(-1)));
}

function trackMenu() {
  const others = menuRows().filter(row => row !== drag.row);
  const before = landingBefore(others, 'y', drag.y);
  const last = others.at(-1);
  slide(others, 'y', () => {
    if (land(drag.row, before, last)) land(drag.item, before && rowButtons.get(before), last && rowButtons.get(last));
  });
}

// A row dragged out of the menu over the row becomes a button again: the
// menu closes and the drag carries on along the row.
function bringOutOfMenu() {
  delete drag.row.dataset.dragSlot;
  drag.row = null;
  more.close('programmatic', false);
  pinned = drag.item;
  drag.item.dataset.dragSlot = '';
  const others = buttons().filter(other => other !== drag.item && shown(other));
  land(drag.item, landingBefore(others, 'x', drag.x), others.at(-1));
  layout();
}

function track() {
  moveGhost();
  if (drag.row && overRow()) bringOutOfMenu();
  else if (drag.row) trackMenu();
  else trackRow();
}

const DRAG_EVENTS = ['pointermove', 'pointerup', 'pointercancel', 'keydown'];

function endDrag(keep) {
  const { item, row, ghost, active, timer, order } = drag;
  clearTimeout(timer);
  drag = null;
  pinned = null;
  for (const type of DRAG_EVENTS) window.removeEventListener(type, dragListeners[type], true);
  if (!active) return;
  ghost.remove();
  delete item.dataset.dragSlot;
  if (row) delete row.dataset.dragSlot;
  document.documentElement.removeAttribute('data-footer-dragging');
  if (!keep) {
    arrange(order);
    layout();
    return;
  }
  saveOrder();
  layout();
  announcePlace(item);
}

// The release that ends a drag is not also a click on what it lands on.
function swallowClick() {
  const swallow = event => { event.preventDefault(); event.stopImmediatePropagation(); };
  window.addEventListener('click', swallow, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', swallow, true), 0);
}

const dragListeners = {
  pointermove(event) {
    if (event.pointerId !== drag.pointerId) return;
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (!drag.active) {
      const moved = Math.hypot(drag.x - drag.startX, drag.y - drag.startY);
      // A finger that moves before the hold is up is scrolling or tapping.
      if (drag.touch) { if (moved > HOLD_SLOP) endDrag(false); return; }
      if (moved < DRAG_SLOP) return;
      beginDrag();
    }
    event.preventDefault();
    track();
  },
  pointerup(event) {
    if (event.pointerId !== drag.pointerId) return;
    if (drag.active) swallowClick();
    endDrag(true);
  },
  pointercancel(event) {
    if (event.pointerId === drag.pointerId) endDrag(false);
  },
  // Escape puts everything back where it was.
  keydown(event) {
    if (event.key !== 'Escape' || !drag.active) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    swallowClick();
    endDrag(false);
  },
};

footer.addEventListener('pointerdown', event => {
  if (drag || event.button !== 0 || !event.isPrimary || collapsed()) return;
  const row = event.target.closest?.('[role="menuitem"]');
  const fromMenu = Boolean(row && rowButtons.has(row));
  const item = fromMenu ? rowButtons.get(row) : buttonAt(event.target);
  if (!item) return;
  drag = {
    item, row: fromMenu ? row : null, pointerId: event.pointerId,
    startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY,
    touch: event.pointerType === 'touch', active: false, timer: 0,
  };
  if (drag.touch) drag.timer = setTimeout(() => { if (drag && !drag.active) beginDrag(); }, HOLD_MS);
  for (const type of DRAG_EVENTS) window.addEventListener(type, dragListeners[type], true);
});

// Links would otherwise start the browser's own drag, and a held finger its
// link menu.
footer.addEventListener('dragstart', event => event.preventDefault(), true);
footer.addEventListener('contextmenu', event => { if (drag?.touch) event.preventDefault(); }, true);

// Option with an arrow moves the focused button one place. Its neighbour
// steps around it, so focus never leaves it.
footer.addEventListener('keydown', event => {
  if (!event.altKey || event.metaKey || event.ctrlKey || event.shiftKey || drag || collapsed()) return;
  const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  const item = step && buttonAt(event.target);
  if (!item) return;
  event.preventDefault();
  const items = buttons();
  const neighbour = items[items.indexOf(item) + step];
  if (!neighbour) return;
  if (step < 0) item.after(neighbour);
  else item.before(neighbour);
  saveOrder();
  layout();
  if ('overflowed' in item.dataset) more.focus();
  announcePlace(item);
});

applyOrder();
new ResizeObserver(layout).observe(footer);
// A plugin's new button takes its saved place. A renamed button (Settings
// reads Close settings while open) keeps its caption in step. The More
// menu's own rows are rebuilt as it opens, which must not lay the row out again.
new MutationObserver(records => {
  if (!records.some(record => !more.contains(record.target))) return;
  if (!drag?.active) applyOrder();
  layout();
}).observe(footer, { childList: true, subtree: true, attributeFilter: ['label', 'aria-label', 'data-caption', 'href', 'title', 'data-keep'] });
