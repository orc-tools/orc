import { announce } from '/js/core.js';
import { bindReorder } from '/js/reorder.js';

// Count only movable rows. The editor panel, picker, trigger, filters, pinned
// actions, watch ending and notification header never take a slot.
export function bindBlocks(root, options) {
  bindReorder(root, {
    ...options, touch: '.grip',
    start(row, ghost) {
      root.dataset.dragging = '';
      row.closest('orc-menu')?.close();
      ghost.classList.add('automations-held');
    },
    finish(cancelled) {
      delete root.dataset.dragging;
      if (cancelled) announce('Put back');
    },
  });
}
