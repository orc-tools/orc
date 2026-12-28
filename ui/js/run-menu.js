// orc-ui: Sidebar context menu (#run-menu), for a run and for a group of them.

import { bindContextMenu, hideContextMenu, placeContextMenu } from './context-menu.js';
import { $, esc, toast } from './core.js';
import { cancelRevealAlign } from './filters.js';
import { groupAction, groupActionItems, runAction, runActionCopy, runActionItems } from './run-actions.js';

const runMenu = $('run-menu');
let target = null;

const runTarget = id => ({
  label: 'Run actions', items: () => runActionItems(id),
  copy: key => runActionCopy(id, key), act: key => runAction(id, key),
});

// A redraw can replace the control, so `focus()` looks it up again.
function actionTarget(element) {
  const row = element.closest('.batch-line, .run:not(.run-waiting-step, .run-thread)');
  if (!row) return;
  if (row.matches('.batch-line')) {
    const options = row.querySelector('.batch-options');
    const { batch } = options.dataset;
    const { key } = (element.matches('.batch-toggle') ? element : options).dataset;
    const focus = () => $('list').querySelector(`[data-key="${CSS.escape(key)}"]`);
    return {
      row, head: row.closest('.batch-head'), label: 'Group actions', items: () => groupActionItems(batch),
      copy: () => null, act: action => groupAction(batch, action, focus), focus,
    };
  }
  const { id } = row.dataset;
  const trigger = element.closest('.run-options') ? '.run-options' : '.run-link';
  return {
    row, ...runTarget(id),
    focus() {
      return $('list').querySelector(`.run[data-id="${CSS.escape(id)}"] ${trigger}`);
    },
  };
}

function openMenu(next, anchor, x, y) {
  closeRunMenu();
  cancelRevealAlign();
  const scroller = next.row?.closest('#settled-body') || $('list');
  target = { ...next, scroller, scrollTop: scroller.scrollTop };
  (target.head || target.row)?.classList.add('menu-open');
  runMenu.setAttribute('aria-label', target.label);
  runMenu.innerHTML = target.items().map(item => item.separator ? '<div role="separator"></div>' : `<button type="button" role="menuitem" data-key="${item.key}" tabindex="-1"${item.danger ? ' class="is-danger"' : ''}${
    item.disabled ? ' aria-disabled="true"' : ''}>
      <span class="run-menu-label">${esc(item.label)}</span>${item.sub ? `<span class="run-menu-sub">${esc(item.sub)}</span>` : ''}
    </button>`).join('');
  placeContextMenu(runMenu, anchor, x, y);
}

// The same menu for a run listed on a page of its own, whose `focus` finds the
// row again.
export const openRunMenu = (id, anchor, x, y, focus) => openMenu({ ...runTarget(id), focus }, anchor, x, y);

function closeRunMenu({ refocus = false } = {}) {
  if (runMenu.hidden) return;
  hideContextMenu(runMenu);
  (target.head || target.row)?.classList.remove('menu-open');
  if (refocus) target.focus()?.focus({ preventScroll: true });
  target = null;
}

$('list').addEventListener('click', event => {
  const button = event.target.closest('.run-options, .batch-options');
  if (!button) return;
  const box = button.getBoundingClientRect();
  const next = actionTarget(button);
  if (next) openMenu(next, button, next.head ? box.left : box.right, box.bottom);
});

$('list').addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const menu = event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10');
  if (!menu && (event.key !== 'F2' || event.shiftKey)) return;
  if (!event.target.matches('.run-link, .batch-toggle')) return;
  const next = actionTarget(event.target);
  if (!next || (!menu && next.row.dataset.owner)) return;
  event.preventDefault();
  if (menu) openMenu(next, next.row, next.row.getBoundingClientRect().right);
  else next.act('rename');
});

$('list').addEventListener('contextmenu', event => {
  const next = actionTarget(event.target);
  if (!next) return;
  event.preventDefault();
  // WebKit selects the word under a right-click before this event fires
  const selection = getSelection();
  if (selection?.containsNode(next.row, true)) selection.removeAllRanges();
  openMenu(next, next.row, event.clientX, event.clientY);
});

runMenu.addEventListener('click', event => {
  const item = event.target.closest('[data-key]');
  if (!item || item.getAttribute('aria-disabled') === 'true') return;
  const { copy: copyOf, act } = target;
  const copy = copyOf(item.dataset.key);
  // WebKit only allows a clipboard write that starts inside the click itself
  const copied = copy && navigator.clipboard.writeText(copy[1]);
  closeRunMenu({ refocus: true });
  if (copied) copied.then(() => toast(`Copied ${copy[0]}`, { tone: 'success', description: copy[1] }),
    () => toast('Copy failed', { tone: 'error' }));
  else act(item.dataset.key);
});

bindContextMenu(runMenu, closeRunMenu);
$('list').addEventListener('scroll', event => {
  if (event.target === target?.scroller && Math.abs(event.target.scrollTop - target.scrollTop) >= 1) closeRunMenu();
}, true);
