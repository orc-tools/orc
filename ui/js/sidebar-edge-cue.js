// A run that needs you while its row is scrolled out of the run list: the
// list's top or bottom edge fades into that run's state colour, and a chip on
// the edge scrolls the row into view. The events are the ones Orc can play a
// sound for (activity.js), whether or not a sound is set for them.
import { $, runs, runState, isSidebarDone } from './core.js';
import { closedGroupHeadFor, revealSidebarRow, sidebarRunTitle } from './filters.js';

// runId -> the event kind, the last edge the row sat past and when it happened
const pending = new Map();
// The run a chip last scrolled to. Until the reader scrolls on, no chip sits
// over its row: the chip is where its top line and Settle take the click.
let arrivedId = null;
const EDGES = ['top', 'bottom'];
const CUE_CLEARANCE_GAP = 8;
// The fade at the list's foot (run-sidebar.css).
const FADE_HEIGHT = 12;
const ARROWS = {
  top: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  bottom: '<path d="M12 5v14M6 13l6 6 6-6"/>',
};

// One run's event, from the poll that saw it happen.
export function noteSidebarEvent(id, kind) {
  if (!id || !kind) return;
  pending.set(id, { kind, at: Date.now() });
  scheduleEdgeCues();
}
// The poll's latest states: a cue goes once its run has left the state it
// was raised for, such as a gate answered from somewhere else.
export function pruneSidebarEvents(stateOf) {
  if (!pending.size) return;
  for (const [id, cue] of pending) {
    const state = stateOf(id);
    // A reply to a follow-up sounds as attention while the run stays finished.
    if (state?.[cue.kind] || (cue.kind === 'attention' && state?.reply)) continue;
    pending.delete(id);
  }
  // A title can change inside a closed group without any row redrawing.
  scheduleEdgeCues();
}
// Opening a run is seeing it.
export function dismissSidebarEvent(id) {
  if (pending.delete(id)) scheduleEdgeCues();
}

// Where a run's row sits against the part of the list a reader can see:
// 'top', 'bottom', 'seen', or null when the list cannot show it at all.
export function rowEdge(box, view, covered = null) {
  if (box.bottom <= view.top + 1) return 'top';
  if (box.top >= view.bottom - 1) return 'bottom';
  // Mostly out of view still counts as out: only a glimpse of the row shows.
  const half = Math.min(box.height, view.bottom - view.top) / 2;
  const shown = Math.min(box.bottom, view.bottom) - Math.max(box.top, view.top);
  if (shown < half) return box.top < view.top ? 'top' : 'bottom';
  // A row clipped past an edge whose cue chip is still up stays cued until the
  // whole row clears that edge or at least half of it clears the chip.
  if (covered?.top > view.top && box.top < view.top - 1) {
    if (Math.min(box.bottom, view.bottom) - Math.max(box.top, covered.top) < half) return 'top';
  }
  if (covered?.bottom < view.bottom && box.bottom > view.bottom + 1) {
    if (Math.min(box.bottom, covered.bottom) - Math.max(box.top, view.top) < half) return 'bottom';
  }
  return 'seen';
}

function visibleBox(list) {
  const frame = list.getBoundingClientRect();
  const top = frame.top + list.clientTop;
  // A pinned group header covers the top of the list.
  const pinned = [...list.querySelectorAll(':scope .run-group > .run-group-head')]
    .map(head => head.getBoundingClientRect())
    .filter(rect => rect.height && rect.top <= top + 1 && rect.bottom > top);
  const covered = pinned.length ? Math.max(...pinned.map(rect => rect.bottom)) - top : 0;
  return { top: top + covered, bottom: top + list.clientHeight };
}

// What a cue points at: the run's row, else the closed group that holds it. A
// run the list leaves out (a filter or search) has none.
function targetFor(id, list) {
  const rows = [...list.querySelectorAll('.run')].filter(el => el.dataset.id === id && !el.closest('#settled-body'));
  const row = rows.find(el => el.getClientRects().length);
  if (row) return { kind: 'row', el: row };
  const hidden = rows.find(el => el.closest('.run-group-body[hidden]'));
  const head = hidden?.closest('.run-group')?.querySelector(':scope > .run-group-head') || closedGroupHeadFor(id);
  if (head?.getClientRects().length) return { kind: 'group', el: head };
  return null;
}

function cueChipRect(frame, edge) {
  const chip = frame?.querySelector(`:scope > .edge-cue[data-edge="${edge}"]:not([hidden]):not([data-yield]) > .edge-cue-chip`);
  if (!chip) return null;
  const rect = chip.getBoundingClientRect();
  return rect.height > 0 ? rect : null;
}

function cueInset(list, frame, edge) {
  const chipRect = cueChipRect(frame, edge);
  if (!chipRect) return 0;
  const listRect = list.getBoundingClientRect();
  const listTop = listRect.top + list.clientTop;
  const listBottom = listTop + list.clientHeight;
  if (edge === 'top') return Math.max(0, Math.ceil(chipRect.bottom - listTop) + CUE_CLEARANCE_GAP);
  return Math.max(0, Math.ceil(listBottom - chipRect.top) + CUE_CLEARANCE_GAP);
}

// Scrolls a run's row into view, clear of the chips and the fade, and opens
// nothing: not the run, not a closed group it is in, and not a folded list.
export function showSidebarRow(id) {
  const list = $('list');
  const frame = $('list-frame');
  if (!frame || !list?.getClientRects().length) return;
  revealSidebarRow(id, { topInset: cueInset(list, frame, 'top'), bottomInset: Math.max(FADE_HEIGHT, cueInset(list, frame, 'bottom')) });
}

function hasOtherPendingBeyond(id, rowBox, edge, list) {
  for (const otherId of pending.keys()) {
    if (otherId === id) continue;
    const otherTarget = targetFor(otherId, list);
    if (!otherTarget) continue;
    const otherBox = otherTarget.el.getBoundingClientRect();
    if (edge === 'top' && otherBox.top < rowBox.top - 1) return true;
    if (edge === 'bottom' && otherBox.bottom > rowBox.bottom + 1) return true;
  }
  return false;
}

function cueElement(frame, edge) {
  let cue = frame.querySelector(`:scope > .edge-cue[data-edge="${edge}"]`);
  if (cue) return cue;
  cue = document.createElement('div');
  cue.className = 'edge-cue';
  cue.dataset.edge = edge;
  cue.dataset.part = 'run-list-edge-cue';
  cue.hidden = true;
  cue.innerHTML = `<button type="button" class="edge-cue-chip"><svg viewBox="0 0 24 24" aria-hidden="true">${ARROWS[edge]}</svg><span class="edge-cue-state"></span><span class="edge-cue-title"></span><span class="edge-cue-more"></span></button>`;
  cue.querySelector('button').addEventListener('click', () =>
    goTo(cue.dataset.runId, cue.style.getPropertyValue('--edge-cue-color'), edge));
  frame.appendChild(cue);
  return cue;
}

function paint() {
  const list = $('list');
  const frame = $('list-frame');
  if (!list || !frame) return;
  const found = { top: [], bottom: [] };
  // A hidden sidebar, an open Settled drawer or a list with no height shows no cue.
  const drawerOpen = Boolean(list.querySelector(':scope > .settled-drawer'));
  if (pending.size && !drawerOpen && list.getClientRects().length && list.clientHeight) {
    const view = visibleBox(list);
    const topChip = cueChipRect(frame, 'top');
    const bottomChip = cueChipRect(frame, 'bottom');
    const covered = {
      top: topChip ? topChip.bottom : view.top,
      bottom: bottomChip ? bottomChip.top : view.bottom,
    };
    for (const id of pending.keys()) {
      const run = runs.find(r => r.id === id);
      const target = targetFor(id, list);
      if (!target) {
        // A finished run on the Settled shelf needs nobody: its cue goes.
        if (run && isSidebarDone(run.meta || {}, run.files || [])) pending.delete(id);
        continue;
      }
      const box = target.el.getBoundingClientRect();
      let edge = rowEdge(box, view, covered);
      if (edge === 'seen') {
        // A row in view has been seen. A closed group in view opens downwards.
        if (target.kind === 'row') { pending.delete(id); continue; }
        edge = 'bottom';
      }
      const state = runState(run?.meta || {}, run?.files || []);
      const distance = edge === 'top' ? view.top - box.bottom : box.top - view.bottom;
      found[edge].push({ id, distance, state, title: run ? sidebarRunTitle(run) : id });
    }
  }
  const listTop = list.offsetTop;
  const listBottom = frame.clientHeight - (list.offsetTop + list.offsetHeight);
  for (const edge of EDGES) {
    const cue = cueElement(frame, edge);
    const shown = found[edge].sort((a, b) => a.distance - b.distance);
    if (!shown.length) {
      if (!cue.hidden) cue.hidden = true;
      continue;
    }
    const [nearest] = shown;
    const label = nearest.state.label || 'Needs you';
    const title = String(nearest.title).trim();
    cue.dataset.runId = nearest.id;
    cue.style.setProperty('--edge-cue-color', nearest.state.color || 'var(--orange)');
    if (edge === 'top') cue.style.top = `${listTop}px`;
    else cue.style.bottom = `${Math.max(0, listBottom)}px`;
    cue.querySelector('.edge-cue-state').textContent = label;
    cue.querySelector('.edge-cue-title').textContent = ` · ${title}`;
    const more = shown.length - 1;
    cue.querySelector('.edge-cue-more').textContent = more ? `+${more}` : '';
    cue.querySelector('button').setAttribute('aria-label',
      `${edge === 'top' ? 'Scroll up' : 'Scroll down'} to ${title}: ${label}${more ? `, and ${more} more` : ''}`);
    cue.hidden = false;
    // The chip steps aside, leaving the fade, while it would cover the row a
    // jump just reached, as when the list cannot scroll any further.
    const yieldTo = arrivedId && [...list.querySelectorAll('.run')]
      .find(el => el.dataset.id === arrivedId && el.getClientRects().length);
    if (arrivedId && !yieldTo) arrivedId = null;
    const chip = yieldTo && cue.querySelector('.edge-cue-chip').getBoundingClientRect();
    const row = yieldTo?.getBoundingClientRect();
    const covers = Boolean(chip && chip.top < row.bottom && chip.bottom > row.top);
    if (covers !== cue.hasAttribute('data-yield')) cue.toggleAttribute('data-yield', covers);
  }
  paintFade(list, frame, drawerOpen, listBottom);
}

// Rows scrolled below the list's foot taper into the sidebar rather than
// clipping mid-line: a fade sits on the list's own bottom edge, so it clears
// the closed Settled shelf, and leaves the scrollbar alone. It goes once the
// list reaches its end, while the drawer is open, and while the bottom cue,
// with its own fade, is up.
function paintFade(list, frame, drawerOpen, listBottom) {
  const below = list.scrollHeight - list.scrollTop - list.clientHeight > 1;
  const cueUp = !frame.querySelector(':scope > .edge-cue[data-edge="bottom"]').hidden;
  const show = below && !drawerOpen && !cueUp && list.clientHeight > 0;
  if (show !== frame.hasAttribute('data-fade-below')) frame.toggleAttribute('data-fade-below', show);
  if (!show) return;
  const bottom = `${Math.max(0, listBottom)}px`;
  const right = `${Math.max(0, list.offsetWidth - list.clientWidth)}px`;
  if (frame.style.getPropertyValue('--list-fade-bottom') !== bottom) frame.style.setProperty('--list-fade-bottom', bottom);
  if (frame.style.getPropertyValue('--list-fade-right') !== right) frame.style.setProperty('--list-fade-right', right);
}

function goTo(id, color, edge) {
  const list = $('list');
  if (!id || !list) return;
  const target = targetFor(id, list);
  // A closed group opens first, then its row scrolls into view.
  if (target?.kind === 'group') {
    target.el.click();
    // Opening a project or computer may reveal a folded batch.
    const inner = targetFor(id, list);
    if (inner?.kind === 'group' && inner.el !== target.el) inner.el.click();
  }
  requestAnimationFrame(() => {
    const row = [...document.querySelectorAll('#list .run')]
      .find(el => el.dataset.id === id && el.getClientRects().length);
    if (!row) return;
    const frame = $('list-frame');
    const moreOnEdge = Boolean(edge && hasOtherPendingBeyond(id, row.getBoundingClientRect(), edge, list));
    const inset = moreOnEdge && frame ? cueInset(list, frame, edge) : 0;
    revealSidebarRow(id, inset ? (edge === 'top' ? { topInset: inset } : { bottomInset: inset }) : null);
    arrivedId = id;
    scheduleEdgeCues();
    if (color) row.style.setProperty('--edge-cue-color', color);
    row.classList.remove('edge-cue-arrived');
    void row.offsetWidth;
    row.classList.add('edge-cue-arrived');
    row.addEventListener('animationend', () => row.classList.remove('edge-cue-arrived'), { once: true });
  });
}

let frameRequest = 0;
export function scheduleEdgeCues() {
  if (frameRequest || typeof requestAnimationFrame !== 'function') return;
  frameRequest = requestAnimationFrame(() => {
    frameRequest = 0;
    paint();
  });
}

const list = $('list');
if (list && typeof MutationObserver === 'function') {
  list.addEventListener('scroll', scheduleEdgeCues, { passive: true });
  // The reader scrolling on lets every chip back. A press is not one: a chip
  // returning between a press and its release would take the click.
  const movedOn = () => {
    if (!arrivedId) return;
    arrivedId = null;
    scheduleEdgeCues();
  };
  for (const moved of ['wheel', 'touchmove', 'keydown']) list.addEventListener(moved, movedOn, { passive: true });
  // A redraw or a group opening or closing moves rows without a scroll.
  new MutationObserver(scheduleEdgeCues).observe(list, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'aria-expanded'] });
  if (typeof ResizeObserver === 'function') new ResizeObserver(scheduleEdgeCues).observe(list);
}
