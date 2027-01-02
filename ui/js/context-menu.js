// orc-ui: what Orc's right-click menus share: top-layer promotion, where one
// opens, its arrow keys, and what dismisses it.
import { autoUpdate } from '../vendor/orc-ds.min.js';
import { placeFixed, safePadding } from './floating.js';

const menuUpdates = new WeakMap();

export function showContextMenu(menu) {
  menuUpdates.get(menu)?.();
  menu.hidden = false;
  if (typeof menu.showPopover !== 'function') return;
  if (!menu.hasAttribute('popover')) menu.setAttribute('popover', 'manual');
  if (menu.matches?.(':popover-open')) {
    try { menu.hidePopover(); } catch {}
  }
  try { menu.showPopover(); } catch {}
}

export function hideContextMenu(menu) {
  if (!menu) return;
  menuUpdates.get(menu)?.();
  menuUpdates.delete(menu);
  if (typeof menu.hidePopover === 'function' && menu.matches?.(':popover-open')) {
    try { menu.hidePopover(); } catch {}
  }
  menu.hidden = true;
}

// A keyboard-opened menu has no pointer position, so it opens under `anchor`.
export function placeContextMenu(menu, anchor, x, y) {
  showContextMenu(menu);
  // Stay at the point of invocation, even if a live list redraws the row.
  const under = anchor.getBoundingClientRect();
  const point = new DOMRect(x || under.left + 16, y || under.bottom);
  const reference = { getBoundingClientRect: () => point };
  menu.scrollTop = 0;
  menuUpdates.set(menu, autoUpdate(reference, menu, () => {
    placeFixed(reference, menu, {
      padding: safePadding(4),
      apply({ availableHeight }) {
        // Even after shifting, a zoomed window can be shorter than the menu.
        menu.style.maxHeight = `min(var(--phone-space, 100vh), ${Math.floor(availableHeight)}px)`;
        menu.style.overflowY = 'auto';
      },
    });
  }));
  menu.querySelector('[role^="menuitem"]').focus({ preventScroll: true });
}

// `close({ refocus })` hides the menu. Escape asks it to hand focus back to
// whatever the menu opened from. A package's menu passes the `signal` it is
// disposed with, which takes the page-wide listeners down with it.
export function bindContextMenu(menu, close, { signal } = {}) {
  signal?.addEventListener('abort', () => hideContextMenu(menu), { once: true });
  menu.addEventListener('keydown', event => {
    const choices = [...menu.querySelectorAll('[role^="menuitem"]')];
    const index = choices.indexOf(document.activeElement);
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step) choices[(index + step + choices.length) % choices.length].focus();
    else if (event.key === 'Home') choices[0].focus();
    else if (event.key === 'End') choices[choices.length - 1].focus();
    else if (event.key === 'Escape') close({ refocus: true });
    else if (event.key === 'Tab') close();
    else return;
    event.preventDefault();
    event.stopPropagation();
  });
  document.addEventListener('pointerdown', event => {
    if (!menu.hidden && !menu.contains(event.target)) close();
  }, { capture: true, signal });
  window.addEventListener('blur', () => close(), { signal });
  window.addEventListener('resize', () => close(), { signal });
}
