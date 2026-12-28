import { glideAll, glideFrom, placesOf } from './motion.js';
import { numberPickLabel } from './shortcuts.js';

const HOLD_MS = 350;
const HOLD_SLOP = 8;
export const REORDER_HINT = 'Drag to reorder. Alt+Up or Alt+Down to move with the keyboard.';

// Only the numbered rows in this list move. Side buttons and other groups
// keep their own click and keyboard handling.
export function startRowDrag(event, held, { scroller, onStart, onEnd }) {
  const list = held.parentElement;
  const rows = () => [...list.children];
  const originalNext = held.nextElementSibling;
  const { pointerId, clientX, clientY } = event;
  const touch = event.pointerType === 'touch';
  const grabY = clientY - held.getBoundingClientRect().top;
  const controller = new AbortController();
  const { signal } = controller;
  let active = false;
  let timer;

  function syncKeys() {
    rows().forEach((row, index) => {
      const button = row.querySelector('button');
      let key = button.querySelector('kbd');
      const label = numberPickLabel(index);
      if (!label) return key?.remove();
      if (!key) {
        key = document.createElement('kbd');
        key.setAttribute('aria-hidden', 'true');
        button.append(key);
      }
      key.textContent = label;
    });
  }

  function begin() {
    if (!held.isConnected) return cancel();
    active = true;
    onStart();
    try { list.setPointerCapture(pointerId); } catch {}
    list.classList.add('reordering');
    held.classList.add('dragging');
  }

  function move(e) {
    if (e.pointerId !== pointerId) return;
    if (!active) {
      const distance = Math.hypot(e.clientX - clientX, e.clientY - clientY);
      if (touch) {
        if (distance > HOLD_SLOP) cancel();
        return;
      }
      if (distance < 5) return;
      begin();
      if (!active) return;
    }
    const y = e.clientY;
    if (scroller && scroller.scrollHeight > scroller.clientHeight) {
      const bounds = scroller.getBoundingClientRect();
      if (y < bounds.top + 28) scroller.scrollTop -= Math.min(12, bounds.top + 28 - y);
      else if (y > bounds.bottom - 28) scroller.scrollTop += Math.min(12, y - (bounds.bottom - 28));
    }
    const bounds = list.getBoundingClientRect();
    const others = rows().filter(row => row !== held);
    // offsetTop ignores the glide still playing on a neighbour.
    const anchor = others.find(row => {
      const middle = bounds.top - list.scrollTop + row.offsetTop + row.offsetHeight / 2;
      return y < middle + (row.offsetTop < held.offsetTop ? 1 : -1);
    }) || null;
    if (anchor !== held.nextElementSibling) {
      const before = placesOf(others);
      list.insertBefore(held, anchor);
      syncKeys();
      glideAll(before);
    }
    held.style.transform = '';
    const at = held.getBoundingClientRect();
    const top = Math.max(bounds.top, Math.min(y - grabY, bounds.bottom - at.height));
    held.style.transform = `translateY(${top - at.top}px)`;
  }

  function finish(e) {
    if (e && e.pointerId !== pointerId) return;
    clearTimeout(timer);
    controller.abort();
    if (list.hasPointerCapture(pointerId)) list.releasePointerCapture(pointerId);
    if (!active) return onEnd(null);
    const from = held.getBoundingClientRect();
    held.style.transform = '';
    held.classList.remove('dragging');
    list.classList.remove('reordering');
    const changed = e?.type === 'pointerup' && held.nextElementSibling !== originalNext;
    if (!changed && held.nextElementSibling !== originalNext) {
      list.insertBefore(held, originalNext);
      syncKeys();
    }
    const settled = onEnd(changed, rows()) || held;
    if (settled.isConnected) glideFrom(settled, from);
  }

  function cancel() { finish(); }
  if (touch) {
    timer = setTimeout(begin, HOLD_MS);
    window.addEventListener('touchmove', e => { if (active) e.preventDefault(); }, { passive: false, signal });
    held.addEventListener('contextmenu', e => e.preventDefault(), { signal });
  }
  window.addEventListener('pointermove', move, { signal });
  window.addEventListener('pointerup', finish, { signal });
  window.addEventListener('pointercancel', finish, { signal });
  list.addEventListener('lostpointercapture', e => {
    // Touch can transfer implicit capture from the pressed button to the list.
    if (e.target === list) finish(e);
  }, { signal });
  window.addEventListener('blur', cancel, { signal });
  window.addEventListener('keydown', e => {
    if (!active || e.key !== 'Escape') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    cancel();
  }, { capture: true, signal });
  return cancel;
}
