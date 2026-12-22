// orc-ui: What can be done to one run, shared by the sidebar's right-click
// menu (#run-menu) and the command palette's Current run group, so the two
// offer the same actions and never drift apart.

import { refresh } from './panel-navigation.js';
import { announce, isReadOnlyRun, queueRunsAtOnce, runs, toast } from './core.js';
import { openRunRename } from './run-rename.js';
import { canCancelRun, isOrchestrationWorker, runPauseActions, stalledRun } from './run-presentation.js';
import { changeRunPause, deleteRun, openCancel } from './dialogs.js';
import {
  clearPriorityRoot, clearRunWarning, isSettledByHand, movePriorityRoot, priorityPosition, renderList, setRunWarning, toggleSettle,
} from './filters.js';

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

function canDetachFromParent(id) {
  const run = runs.find(r => r.id === id);
  const meta = run?.meta || {};
  const parentId = meta.parentRunId;
  if (typeof parentId !== 'string' || !parentId || parentId === id) return false;
  if (isOrchestrationWorker(meta) || meta.orchestrationWorker) return false;
  const parent = runs.find(r => r.id === parentId);
  if (parent?.meta?.route === 'evals') return false;
  if (meta.route === 'local-review' && parent?.meta?.route === 'qa') return false;
  return true;
}

async function detachFromParent(id) {
  clearRunWarning(id, { kind: 'action', render: true });
  const data = await postJson(`/runs/${encodeURIComponent(id)}/detach-parent`, {});
  if (data.error) {
    setRunWarning(id, `Could not detach from parent: ${data.error}`);
    toast('Could not detach from parent', { tone: 'error', description: data.error });
    return;
  }
  clearRunWarning(id);
  const title = runTitle(id);
  announce(`Detached ${title} from parent`);
  toast('Detached from parent', { tone: 'success', description: title });
  try { await refresh({ force: true }); } catch {}
  renderList();
}

async function unstickRun(id) {
  clearRunWarning(id, { kind: 'action', render: true });
  const data = await postJson(`/runs/${encodeURIComponent(id)}/chat-unstick`, { mode: 'auto' });
  if (data.error) {
    setRunWarning(id, `Could not continue: ${data.error}`);
    toast('Could not continue', { tone: 'error', description: data.error });
    return;
  }
  clearRunWarning(id);
  const title = runTitle(id);
  const verb = data.mode === 'fresh_session' ? 'Started a fresh session for' : 'Continued';
  announce(`${verb} ${title}`);
  toast(data.mode === 'fresh_session' ? 'Fresh session started' : 'Run continued', { tone: 'success', description: title });
  try { await refresh({ force: true }); } catch {}
  renderList();
}

// The run's actions in menu order, with `{ separator: true }` between groups.
// `paletteLabel` is the name a row needs out of the menu's context, where
// "Rename…" alone would not say what it renames.
export function runActionItems(id) {
  const meta = runs.find(run => run.id === id)?.meta || {};
  const readOnly = isReadOnlyRun(meta);
  const settled = isSettledByHand(id);
  const stalled = stalledRun(meta);
  const items = [
    ...(stalled && !readOnly ? [{
      key: 'unstick',
      label: stalled.action === 'fresh_session' ? 'Unstick session' : 'Continue run',
      paletteLabel: stalled.action === 'fresh_session' ? 'Unstick stalled session' : 'Continue stalled run',
      sub: stalled.dirty ? `${stalled.dirtyFiles} uncommitted edit${stalled.dirtyFiles === 1 ? '' : 's'}` : 'Resume mid-work',
    }] : []),
    { key: 'rename', label: 'Rename…', paletteLabel: 'Rename run…', disabled: readOnly, sub: readOnly ? 'read-only run' : '' },
    settled
      ? { key: 'unsettle', label: 'Unsettle run', sub: 'Put it back in the list' }
      : { key: 'settle', label: 'Settle run', sub: 'Move it to the settled shelf' },
    ...(canDetachFromParent(id) ? [{
      key: 'detach-parent',
      label: 'Detach from parent',
      sub: meta.remote ? 'remote run' : 'Move it to the top level',
      disabled: meta.remote === true,
    }] : []),
  ];
  const pauseActions = runPauseActions(meta);
  const focus = meta.focusQueue;
  if (focus) {
    items.push({ separator: true },
      { key: 'prioritise', label: 'Prioritise', paletteLabel: 'Prioritise run', sub: focus.position === 1 ? 'Already number 1' : focus.position ? `Number ${focus.position} → 1` : 'Move to the front', disabled: focus.position === 1 });
    if (focus.paused && !meta.runPause) items.push({ key: 'start', label: 'Start', paletteLabel: 'Start run now', sub: focus.scope === 'project' ? 'Run now, beside the project’s active runs' : queueRunsAtOnce > 1 ? 'Run now, beside the active runs' : 'Run now, beside the active run' });
  }
  if (pauseActions.length) items.push({ separator: true }, ...pauseActions);
  const priority = priorityPosition(id);
  if (priority) {
    items.push({ separator: true },
      { key: 'priority-top', label: 'Move to top', paletteLabel: 'Move run to top', disabled: !priority.index },
      { key: 'priority-up', label: 'Move up', paletteLabel: 'Move run up', disabled: !priority.index },
      { key: 'priority-down', label: 'Move down', paletteLabel: 'Move run down', disabled: priority.index === priority.count - 1 });
    if (priority.placed) items.push({ key: 'priority-clear', label: 'Remove from priority order' });
  }
  const branch = meta.branch;
  items.push({ separator: true },
    { key: 'copy-id', label: 'Copy run id' },
    { key: 'copy-branch', label: 'Copy branch', sub: branch ? '' : 'no branch yet', disabled: !branch },
    { separator: true },
    { key: 'cancel', label: 'Cancel run…', disabled: !canCancelRun(meta), danger: true },
    { key: 'delete', label: 'Delete run…', sub: readOnly ? 'read-only run' : '', disabled: readOnly, danger: true });
  return items;
}

// What copying `key` puts on the clipboard, as [what it is, value], or null.
// The write itself stays with the caller: WebKit only allows one that starts
// inside the click.
export function runActionCopy(id, key) {
  if (key === 'copy-id') return ['run id', id];
  if (key === 'copy-branch') return ['branch', runs.find(run => run.id === id)?.meta?.branch];
  return null;
}

// Does every non-copy action. Returns false for a key it does not know.
export function runAction(id, key) {
  if (key === 'unstick') unstickRun(id);
  else if (key === 'rename') openRunRename(id);
  else if (key === 'settle' || key === 'unsettle') toggleSettle(id, { unsettle: key === 'unsettle' });
  else if (key === 'detach-parent') detachFromParent(id);
  else if (key === 'cancel') openCancel(id);
  else if (key === 'delete') deleteRun(id);
  else if (['pause', 'pause-until-idle', 'resume'].includes(key)) changeRunPause(id, key);
  else if (key === 'prioritise' || key === 'start') focusRun(id, key);
  else if (key === 'priority-clear') clearPriorityRoot(id);
  else if (key.startsWith('priority-')) {
    const at = priorityPosition(id);
    if (at) movePriorityRoot(id, { 'priority-top': 0, 'priority-up': at.index - 1, 'priority-down': at.index + 1 }[key]);
  } else return false;
  return true;
}
