import { $, canSwipeSettle, finishSettleSwipe, showSettleSwipe } from './core.js';
import { canDragPriority, dropPriorityDrag, endPriorityDrag, markPriorityDrop, startPriorityDrag } from './filters.js';
import { PHONE_MEDIA } from './layout-media.js';
import { lostRelease } from './press-hold.js';

// A press on a run row can turn into two things: a pull to the left settles the
// run, and in Priority sort a pull up or down moves it. This module owns the
// press from start to end, so the browser's own link and row drags, which can
// start after 3px, never get to pick first. Phones keep the touch swipe in
// core.js.

// How far the pointer moves before its direction counts. Less than this is the
// shake of a hand on a mouse button.
const AXIS_PX = 8;
const DIAGONAL_PX = 24;
const SCROLL_EDGE_PX = 36;
const list = $('list');
let press = null;
let touched = false;

// The run a left swipe starting on this element would settle.
export function settleRowAt(target) {
  if (target.closest('input, textarea, select, [contenteditable], .menu-open')) return null;
  const row = target.closest('.run');
  return canSwipeSettle(row) ? row : null;
}
export const rowPressed = () => press !== null;

// A run that can also be moved asks for a clearer sideways pull, and a diagonal
// has to go on for a while before it counts as a move.
function modeFor({ settles, sorts }, dx, dy) {
  const travel = Math.hypot(dx, dy);
  if (travel < AXIS_PX) return null;
  const down = Math.abs(dy);
  if (settles && -dx >= down * (sorts ? 1.5 : 1)) return 'settle';
  const upright = down > Math.abs(dx) * 1.5;
  return sorts && (upright || (travel >= DIAGONAL_PX && down * 1.5 > Math.abs(dx))) ? 'sort' : null;
}

const under = ({ x, y }) => document.elementFromPoint(x, y);

function followSort() {
  const { row, y, at, scrollTop } = press;
  row.style.setProperty('--drag-y', `${at.y - y + list.scrollTop - scrollTop}px`);
  markPriorityDrop(under(at), at.y);
}

// The browser scrolls the list under its own drags. Do the same for this one,
// but never past the end the list had before the lifted row made it longer.
function scrollNearEdge() {
  if (press?.mode !== 'sort') return;
  const { top, bottom } = list.getBoundingClientRect();
  const over = Math.min(0, press.at.y - top - SCROLL_EDGE_PX) || Math.max(0, press.at.y - bottom + SCROLL_EDGE_PX);
  const next = Math.max(0, Math.min(press.maxScroll, list.scrollTop + Math.max(-12, Math.min(12, over / 4))));
  if (over && next !== list.scrollTop) {
    list.scrollTop = next;
    followSort();
  }
  requestAnimationFrame(scrollNearEdge);
}

function begin(mode) {
  press.mode = mode;
  press.row.setPointerCapture(press.id);
  if (mode !== 'sort') return;
  Object.assign(press, { scrollTop: list.scrollTop, maxScroll: list.scrollHeight - list.clientHeight });
  startPriorityDrag(press.row);
  press.row.dataset.lifted = '';
  requestAnimationFrame(scrollNearEdge);
}

// Ends what the press was doing. `at` is where it was let go, or null when it
// was called off.
function finish({ mode, row, x }, at) {
  if (mode === 'settle') finishSettleSwipe(row, at ? x - at.x : 0);
  if (mode !== 'sort') return;
  const target = at && under(at);
  delete row.dataset.lifted;
  row.style.removeProperty('--drag-y');
  if (at) dropPriorityDrag(target, at.y);
  else endPriorityDrag();
}

list.addEventListener('pointerdown', event => {
  touched = event.pointerType === 'touch';
  if (!event.isPrimary || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  const row = event.target.closest('.run');
  if (!row) return;
  // A finger moves a run with the system's own press and hold.
  const settles = !(touched && window.matchMedia(PHONE_MEDIA).matches) && settleRowAt(event.target) === row;
  const sorts = !touched && canDragPriority(row);
  if (settles || sorts) press = { row, settles, sorts, id: event.pointerId, x: event.clientX, y: event.clientY, mode: null };
});

function cancel(event) {
  if (!press || (event.pointerId !== undefined && event.pointerId !== press.id)) return;
  const ended = press;
  press = null;
  finish(ended, null);
}

window.addEventListener('mousemove', event => {
  // Let go where no pointerup reached the page, such as over another window.
  // A finger's press is its own, whatever the mouse does meanwhile.
  if (press && !touched && lostRelease(event)) cancel(event);
});

window.addEventListener('pointermove', event => {
  if (press?.id !== event.pointerId) return;
  press.at = { x: event.clientX, y: event.clientY };
  if (!press.mode) {
    const mode = modeFor(press, press.at.x - press.x, press.at.y - press.y);
    if (!mode) return;
    begin(mode);
  }
  // Once it has a direction the press keeps it, however the hand drifts.
  if (press.mode === 'settle') showSettleSwipe(press.row, Math.max(0, press.x - press.at.x));
  else if (press.mode === 'sort') followSort();
});

window.addEventListener('pointerup', event => {
  if (press?.id !== event.pointerId) return;
  const ended = press;
  press = null;
  if (!ended.mode) return;
  // The browser clicks after pointerup, even for a withdrawn swipe.
  const cancelClick = click => {
    click.preventDefault();
    click.stopImmediatePropagation();
  };
  list.addEventListener('click', cancelClick, true);
  setTimeout(() => list.removeEventListener('click', cancelClick, true), 0);
  finish(ended, { x: event.clientX, y: event.clientY });
});
window.addEventListener('pointercancel', cancel);
window.addEventListener('blur', cancel);
window.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !press?.mode || press.mode === 'off') return;
  event.preventDefault();
  event.stopImmediatePropagation();
  const ended = { ...press };
  // Hold on to the press, so letting go does not open the run.
  press.mode = 'off';
  finish(ended, null);
}, true);

list.addEventListener('dragstart', event => {
  if (!event.target.closest?.('.run') || (touched && !press?.mode)) return;
  event.preventDefault();
  event.stopImmediatePropagation();
}, true);
