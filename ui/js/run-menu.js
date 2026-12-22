// orc-ui: Sidebar run context menu (#run-menu).

import { bindContextMenu, hideContextMenu, placeContextMenu } from './context-menu.js';
import { $, esc, toast } from './core.js';
import { cancelRevealAlign } from './filters.js';
import { runAction, runActionCopy, runActionItems } from './run-actions.js';

const runMenu = $('run-menu');
let runMenuTarget = null;
let menuOpenScrollTop = 0;

function renderRunMenu() {
  const items = runActionItems(runMenuTarget);
  runMenu.innerHTML = items.map(item => item.separator ? '<div role="separator"></div>' : `<button type="button" role="menuitem" data-key="${item.key}" tabindex="-1"${item.danger ? ' class="is-danger"' : ''}${
    item.disabled ? ' aria-disabled="true"' : ''}>
      <span class="run-menu-label">${esc(item.label)}</span>${item.sub ? `<span class="run-menu-sub">${esc(item.sub)}</span>` : ''}
    </button>`).join('');
}

function openRunMenu(row, x, y) {
  cancelRevealAlign();
  menuOpenScrollTop = $('list').scrollTop;
  runMenuTarget = row.dataset.id;
  renderRunMenu();
  placeContextMenu(runMenu, row, x, y);
}

function closeRunMenu({ refocus = false } = {}) {
  if (runMenu.hidden) return;
  hideContextMenu(runMenu);
  const row = [...document.querySelectorAll('#list .run')].find(el => el.dataset.id === runMenuTarget);
  if (refocus && row) {
    const options = row.querySelector('.run-options');
    (options?.offsetWidth ? options : row.querySelector('.run-link'))?.focus({ preventScroll: true });
  }
  runMenuTarget = null;
}

$('list').addEventListener('click', event => {
  const button = event.target.closest('.run-options');
  if (!button) return;
  const box = button.getBoundingClientRect();
  openRunMenu(button.closest('.run'), box.right, box.bottom);
});

$('list').addEventListener('contextmenu', event => {
  const row = event.target.closest('.run:not(.run-waiting-step)');
  if (!row || row.dataset.owner) return;
  event.preventDefault();
  // WebKit selects the word under a right-click before this event fires
  const selection = getSelection();
  if (selection?.containsNode(row, true)) selection.removeAllRanges();
  openRunMenu(row, event.clientX, event.clientY);
});

runMenu.addEventListener('click', event => {
  const item = event.target.closest('[data-key]');
  if (!item || item.getAttribute('aria-disabled') === 'true') return;
  const id = runMenuTarget;
  const copy = runActionCopy(id, item.dataset.key);
  // WebKit only allows a clipboard write that starts inside the click itself
  const copied = copy && navigator.clipboard.writeText(copy[1]);
  closeRunMenu({ refocus: true });
  if (copied) copied.then(() => toast(`Copied ${copy[0]}`, { tone: 'success', description: copy[1] }),
    () => toast('Copy failed', { tone: 'error' }));
  else runAction(id, item.dataset.key);
});

bindContextMenu(runMenu, closeRunMenu);
$('list').addEventListener('scroll', () => {
  if (Math.abs($('list').scrollTop - menuOpenScrollTop) >= 1) closeRunMenu();
});
