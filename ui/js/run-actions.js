// orc-ui: What can be done to one run, shared by the sidebar's right-click
// menu (#run-menu) and the command palette's Current run group, so the two
// offer the same actions and never drift apart.

import { refresh } from './panel-navigation.js';
import { canSetUpDeploys, setUpDeploys } from './chat.js';
import { announce, isReadOnlyRun, queueRunsAtOnce, runs, toast } from './core.js';
import { batchActions, batchByKey, editBatch, releaseRun, renameBatch } from './sidebar-batches.js';
import { openRename, openRunRename } from './run-rename.js';
import { canContinueBuild, previewContinuation } from './build-continuation.js';
import { hasDesktopWindows, openInNewWindow, watchRun } from './desktop-windows.js';
import { canCancelRun, isOrchestrationWorker, runPauseActions, stalledRun } from './run-presentation.js';
import { changeRunPause, deleteRun, deleteRuns, openCancel, openCancelRuns } from './dialogs.js';
import {
  actOnLinkedRun, clearPriorityRoot, clearRunWarning, linkedRunRow, movePriorityRoot, priorityPosition, renderList, runSettleAction, setRunWarning, settleGroup, toggleSettle,
} from './filters.js';
import { sidebarLaptops } from './linked-runs.js';
import { offerUndo, refusedForGood } from './undo-history.js';

const findRun = id => runs.find(run => run.id === id) || linkedRunRow(id);
// Where the run opens in a window of its own, or null while its computer has no address.
function windowHref(id) {
  const linked = linkedRunRow(id);
  if (!linked) return `#${encodeURIComponent(id)}`;
  const href = sidebarLaptops().find(item => item.id === linked.owner)?.href;
  return href ? new URL(`#${encodeURIComponent(linked.originalId)}`, href).href : null;
}

async function postJson(url, body) {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok ? data : { status: res.status, error: data.error || `request failed (${res.status})` };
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
  const meta = findRun(id)?.meta || {};
  const parentId = meta.parentRunId;
  if (typeof parentId !== 'string' || !parentId || parentId === id) return false;
  if (isOrchestrationWorker(meta) || meta.orchestrationWorker) return false;
  const parent = findRun(parentId);
  if (parent?.meta?.route === 'evals') return false;
  if (meta.route === 'local-review' && parent?.meta?.route === 'qa') return false;
  return true;
}

async function changeParent(id, undo = false) {
  const failed = undo ? 'Could not put it back under its parent' : 'Could not detach from parent';
  clearRunWarning(id, { kind: 'action', render: true });
  const data = await postJson(`/runs/${encodeURIComponent(id)}/detach-parent`, undo ? { undo } : {});
  if (data.error) {
    setRunWarning(id, `${failed}: ${data.error}`);
    toast(failed, { tone: 'error', description: data.error });
    return refusedForGood(data.status) ? 'gone' : false;
  }
  clearRunWarning(id);
  try { await refresh({ force: true }); } catch {}
  renderList();
  return true;
}

async function detachFromParent(id) {
  const parentOf = () => runs.find(run => run.id === id)?.meta?.parentRunId;
  const parent = parentOf();
  if (await changeParent(id) !== true) return;
  offerUndo({ key: `detach:${id}`, title: 'Detached from parent', back: 'Back under its parent', look: { tone: 'success', description: runTitle(id) },
    stands: () => runs.some(run => run.id === id) && !parentOf(), undo: () => changeParent(id, true),
    canRedo: () => parentOf() === parent, redo: () => changeParent(id) });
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
  const settleAction = runSettleAction(id);
  const settleItem = settleAction === 'unsettle'
    ? { key: 'unsettle', label: 'Unsettle run', sub: 'Put it back in the list' }
    : settleAction === 'settle'
      ? { key: 'settle', label: 'Settle run', sub: 'Move it to the settled shelf' }
      : null;
  const watch = { key: 'watch', label: 'Watch', paletteLabel: 'Watch run' };
  const run = findRun(id);
  const meta = run?.meta || {};
  const readOnly = isReadOnlyRun(meta);
  const stalled = stalledRun(meta);
  const items = [
    ...(settleItem ? [settleItem, { separator: true }] : []),
    ...(hasDesktopWindows() && windowHref(id) ? [{ key: 'new-window', label: 'Open in new window', paletteLabel: 'Open run in new window' }] : []),
    watch, { separator: true },
    ...(stalled && !readOnly ? [{
      key: 'unstick',
      label: stalled.action === 'fresh_session' ? 'Unstick session' : 'Continue run',
      paletteLabel: stalled.action === 'fresh_session' ? 'Unstick stalled session' : 'Continue stalled run',
      sub: stalled.dirty ? `${stalled.dirtyFiles} uncommitted edit${stalled.dirtyFiles === 1 ? '' : 's'}` : 'Resume mid-work',
    }] : []),
    { key: 'rename', label: 'Rename…', paletteLabel: 'Rename run…', disabled: readOnly, sub: readOnly ? 'read-only run' : '' },
    ...(canSetUpDeploys(id) ? [{ key: 'deploy-setup', label: 'Set up deploys…' }] : []),
    ...(!readOnly && canContinueBuild(id, meta) ? [{
      key: 'continue-build', label: 'Move to another machine…',
      sub: meta.sessionActivity === 'running' ? 'Pause and review changes first' : '',
    }] : []),
    ...batchActions(run),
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
  if (key === 'copy-id') return ['run id', linkedRunRow(id)?.originalId || id];
  if (key === 'copy-branch') return ['branch', findRun(id)?.meta?.branch];
  return null;
}

// Does every non-copy action. Returns false for a key it does not know. Windows
// and the priority order belong to this page. Anything that changes a linked
// run happens on its own computer.
export function runAction(id, key) {
  if (key === 'new-window') openInNewWindow(windowHref(id));
  else if (key === 'watch') watchRun(id);
  else if (key === 'priority-clear') clearPriorityRoot(id);
  else if (key.startsWith('priority-')) {
    const at = priorityPosition(id);
    if (at) movePriorityRoot(id, { 'priority-top': 0, 'priority-up': at.index - 1, 'priority-down': at.index + 1 }[key]);
  } else if (id.startsWith('@')) {
    actOnLinkedRun(id, key === 'settle' ? { settle: 'settle' } : key === 'unsettle' ? { settle: 'undo' } : { action: key });
  }
  else if (key === 'unstick') unstickRun(id);
  else if (key === 'rename') openRunRename(id);
  else if (key === 'deploy-setup') setUpDeploys(id);
  else if (key === 'continue-build') previewContinuation(id, runTitle(id));
  else if (key === 'group-runs') editBatch(id);
  else if (key === 'release-run') releaseRun(id, renderList);
  else if (key === 'settle' || key === 'unsettle') toggleSettle(id, { unsettle: key === 'unsettle' });
  else if (key === 'detach-parent') detachFromParent(id);
  else if (key === 'cancel') openCancel(id);
  else if (key === 'delete') deleteRun(id);
  else if (['pause', 'pause-until-idle', 'resume'].includes(key)) changeRunPause(id, key);
  else if (key === 'prioritise' || key === 'start') focusRun(id, key);
  else return false;
  return true;
}

// An action picked from this run's row on another computer. The run can have
// moved on since that row was drawn, so only what its menu offers here goes ahead.
document.addEventListener('orc:arriving-action', ({ detail: { id, action: key } }) => {
  if (runActionItems(id).some(item => item.key === key && !item.disabled)) runAction(id, key);
  else toast('That action is no longer available for this run.', { tone: 'error' });
});

// The same for a group the user made in the sidebar: each action takes every
// run in it that can still take it, and its label says how many that is.
export function groupActionItems(key) {
  const members = batchByKey(key)?.runs || [];
  const count = (label, list) => (list.length ? `${label} ${list.length} run${list.length === 1 ? '' : 's'}…` : `${label} runs…`);
  const open = members.filter(run => canCancelRun(run.meta || {}));
  const deletable = members.filter(run => !isReadOnlyRun(run.meta));
  return [
    { key: 'rename', label: 'Rename…' },
    { key: 'choose', label: 'Choose runs…' },
    { key: 'settle', label: 'Settle group', disabled: !members.length,
      sub: `Move its ${members.length === 1 ? 'run' : `${members.length} runs`} to the shelf` },
    { separator: true },
    { key: 'cancel', label: count('Cancel', open), sub: open.length ? '' : 'None are unfinished', disabled: !open.length, danger: true },
    { key: 'delete', label: count('Delete', deletable), sub: deletable.length ? '' : 'All are read-only', disabled: !deletable.length, danger: true },
  ];
}

export function groupAction(key, action, focus) {
  const group = batchByKey(key);
  if (!group) return;
  if (action === 'rename') {
    openRename({ heading: 'Rename group', label: 'Group name', value: group.title, save: title => renameBatch(key, title), focus });
  } else if (action === 'choose') editBatch(group.runs[0]?.id);
  else if (action === 'settle') settleGroup(group);
  else if (action === 'cancel') openCancelRuns(group.runs);
  else if (action === 'delete') deleteRuns(group.runs);
}
