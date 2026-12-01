// orc-ui: Sidebar run context menu (#run-menu).

import { refresh } from './panel-navigation.js';
import { bindContextMenu, hideContextMenu, placeContextMenu } from './context-menu.js';
import { $, announce, esc, isReadOnlyRun, runs, toast } from './core.js';
import { openRunRename } from './run-rename.js';
import { runPauseActions } from './run-presentation.js';
import { changeRunPause, deleteRun } from './dialogs.js';
import { clearPriorityRoot, clearRunWarning, movePriorityRoot, priorityPosition, renderList, setRunWarning } from './filters.js';

async function postJson(url, body) {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok ? data : { error: data.error || `request failed (${res.status})` };
  } catch {
    return { error: 'Orc is not answering' };
  }
}

function runTitle(id) {
  const run = runs.find(r => r.id === id);
  return (run && run.meta && (run.meta.title || run.meta.sourceRef)) || id;
}

const runMenu = $('run-menu');
let runMenuTarget = null;

function renderRunMenu() {
  const id = runMenuTarget;
  const meta = runs.find(run => run.id === id)?.meta || {};
  const readOnly = isReadOnlyRun(meta);
  const items = [
    { key: 'rename', label: 'Rename…', disabled: readOnly },
  ];
  const pauseActions = runPauseActions(meta);
  const focus = meta.focusQueue;
  if (focus) {
    items.push({ separator: true },
      { key: 'prioritise', label: 'Prioritise', sub: focus.position === 1 ? 'Already number 1' : focus.position ? `Number ${focus.position} → 1` : 'Move to the front', disabled: focus.position === 1 });
    if (focus.paused && !meta.runPause) items.push({ key: 'start', label: 'Start', sub: focus.scope === 'project' ? 'Run now, beside the project’s active runs' : 'Run now, beside the active run' });
  }
  if (pauseActions.length) items.push({ separator: true }, ...pauseActions);
  const priority = priorityPosition(id);
  if (priority) {
    items.push({ separator: true },
      { key: 'priority-top', label: 'Move to top', disabled: !priority.index },
      { key: 'priority-up', label: 'Move up', disabled: !priority.index },
      { key: 'priority-down', label: 'Move down', disabled: priority.index === priority.count - 1 });
    if (priority.placed) items.push({ key: 'priority-clear', label: 'Remove from priority order' });
  }
  const branch = meta.branch;
  items.push({ separator: true },
    { key: 'copy-id', label: 'Copy run id' },
    { key: 'copy-branch', label: 'Copy branch', sub: branch ? '' : 'no branch yet', disabled: !branch },
    { separator: true },
    { key: 'delete', label: 'Delete run…', sub: readOnly ? 'read-only run' : '', disabled: readOnly, danger: true });
  runMenu.innerHTML = items.map(item => item.separator ? '<div role="separator"></div>' : `<button type="button" role="menuitem" data-key="${item.key}" tabindex="-1"${item.danger ? ' class="is-danger"' : ''}${
    item.disabled ? ' aria-disabled="true"' : ''}>
      <span class="run-menu-label">${esc(item.label)}</span>${item.sub ? `<span class="run-menu-sub">${esc(item.sub)}</span>` : ''}
    </button>`).join('');
}

function openRunMenu(row, x, y) {
  runMenuTarget = row.dataset.id;
  renderRunMenu();
  placeContextMenu(runMenu, row, x, y);
}

function closeRunMenu({ refocus = false } = {}) {
  if (runMenu.hidden) return;
  hideContextMenu(runMenu);
  const row = [...document.querySelectorAll('#list .run')].find(el => el.dataset.id === runMenuTarget);
  if (refocus) row?.querySelector('.run-link')?.focus();
  runMenuTarget = null;
}

async function focusRun(id, action) {
  clearRunWarning(id, { kind: 'action', render: true });
  const data = await postJson(`/runs/${encodeURIComponent(id)}/focus`, { action });
  if (data.error) {
    setRunWarning(id, `Could not ${action === 'start' ? 'start' : 'prioritise'}: ${data.error}`);
    return;
  }
  clearRunWarning(id);
  announce(action === 'start' ? `Started ${runTitle(id)} beside the active run` : `${runTitle(id)} is number 1`);
  try { await refresh({ force: true }); } catch {}
  renderList();
}

$('list').addEventListener('contextmenu', event => {
  const row = event.target.closest('.run:not(.run-waiting-step)');
  if (!row) return;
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
  const copy = { 'copy-id': ['run id', id], 'copy-branch': ['branch', runs.find(run => run.id === id)?.meta?.branch] }[item.dataset.key];
  // WebKit only allows a clipboard write that starts inside the click itself
  const copied = copy && navigator.clipboard.writeText(copy[1]);
  closeRunMenu({ refocus: true });
  if (copied) copied.then(() => toast(`Copied ${copy[0]}`, { tone: 'success', description: copy[1] }),
    () => toast('Copy failed', { tone: 'error' }));
  else if (item.dataset.key === 'rename') openRunRename(id);
  else if (item.dataset.key === 'delete') deleteRun(id);
  else if (['pause', 'pause-until-idle', 'resume'].includes(item.dataset.key)) changeRunPause(id, item.dataset.key);
  else if (item.dataset.key === 'prioritise' || item.dataset.key === 'start') focusRun(id, item.dataset.key);
  else if (item.dataset.key === 'priority-clear') clearPriorityRoot(id);
  else if (item.dataset.key.startsWith('priority-')) {
    const at = priorityPosition(id);
    if (at) movePriorityRoot(id, { 'priority-top': 0, 'priority-up': at.index - 1, 'priority-down': at.index + 1 }[item.dataset.key]);
  }
});

bindContextMenu(runMenu, closeRunMenu);
$('list').addEventListener('scroll', () => closeRunMenu());
