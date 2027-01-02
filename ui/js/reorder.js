import Sortable from '/vendor/orc-sortable.min.js';
import { GLIDE, reducedMotion } from './motion.js';

// Lists (and picker contents) can be replaced on every draw. Attach to the
// current nodes during capture, before Sortable handles the press in bubble.
export function bindReorder(root, { list, item, handle, touch, tray, start, finish, drop, signal }) {
  // WebKit can send mousedown without pointerdown after a native drop.
  // Let the mouse event start native drags and use pointers for touch and
  // the builder, whose picker can close as its drag starts.
  if (!tray) root.addEventListener('mousedown', press, { capture: true, signal });
  root.addEventListener('pointerdown', event => {
    if (event.isPrimary && (tray || event.pointerType !== 'mouse')) press(event);
  }, { capture: true, signal });

  function press(event) {
    if (!event.cancelable || event.button || Sortable.dragged) return;
    const pointer = event.type === 'pointerdown';
    const finger = event.pointerType === 'touch';
    const add = tray && !finger && event.target.closest(tray);
    const row = add || event.target.closest(finger ? touch : handle)?.closest(item);
    if (!row || row.animated) return;
    const target = root.querySelector(list);
    if (!target || (!add && row.parentNode !== target)) return;

    const source = row.parentNode, next = row.nextSibling;
    const options = {
      draggable: item,
      // Sortable refuses presses on animating rows. Lists that write through
      // to the server must accept a retry as soon as a failed move rolls back.
      ...(tray && { direction: 'vertical', ghostClass: 'landing',
        animation: reducedMotion() ? 0 : GLIDE.duration, easing: GLIDE.easing }),
      forceFallback: pointer, supportPointer: pointer, fallbackTolerance: 5,
      setData: null, // Never offer a project path or board item to a text drop target.
      scrollSensitivity: 48, bubbleScroll: false,
    };
    // Picker buttons stay available for another copy, even after a cancel.
    const receiver = add && new Sortable(target, { ...options, group: list });
    const cancel = () => {
      if (pointer) document.dispatchEvent(new PointerEvent('pointercancel', { pointerId: event.pointerId }));
      else row.dispatchEvent(new Event('dragend'));
    };
    const escape = key => {
      if (key.key !== 'Escape') return;
      key.preventDefault();
      key.stopPropagation();
      cancel();
    };
    const sortable = new Sortable(source, {
      ...options,
      ...(add && { group: { name: list, pull: 'clone', put: false }, draggable: `${item}, ${tray}`, sort: false, fallbackOnBody: true }),
      onStart() {
        window.addEventListener('keydown', escape, true);
        start?.(row, Sortable.ghost);
      },
      onUnchoose() {
        window.removeEventListener('keydown', escape, true);
        window.removeEventListener('blur', cancel);
        signal?.removeEventListener('abort', cancel);
        // Destroy only after Sortable has dispatched end and released the drag.
        queueMicrotask(() => { sortable.destroy(); receiver?.destroy(); });
      },
      onEnd({ oldDraggableIndex: from, newDraggableIndex: to, originalEvent: up, clone }) {
        const inside = (up.type === 'pointerup' || up.type === 'drop') && target.contains(document.elementFromPoint(up.clientX, up.clientY));
        const moved = row.parentNode === target && (add || from !== to);
        // Sortable moves real nodes for the preview. The model owns the final
        // order, including while a write is pending or if the server refuses it.
        if (add) clone.remove();
        // A row can pass a fixed panel without changing its draggable index.
        if (row.parentNode === target && (add || row.nextSibling !== next) && (!next || next.parentNode === source)) {
          source.insertBefore(row, next);
        }
        if (inside && moved) drop({ row, from, to, add });
        finish?.(!inside);
      },
    });
    window.addEventListener('blur', cancel);
    signal?.addEventListener('abort', cancel, { once: true });
  }
}
