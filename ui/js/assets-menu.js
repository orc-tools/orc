// orc-ui: the right-click menu on a row of a run's Assets tab: open the file
// in its app, show it in Finder, copy its path, rename it or delete it.
// Finder and the file are on the Mac that runs Orc, so a phone or a linked
// laptop keeps the browser's own menu.

import { $, announce, esc, showToast, toast } from './core.js';
import { bindContextMenu, hideContextMenu, placeContextMenu } from './context-menu.js';
import { checkoutPathOnDisk, revealInFileManagerLabel } from './finder.js';

const assetMenu = $('assets-menu');
const renameDialog = $('asset-rename-dialog');
const renameForm = $('asset-rename-form');
const renameInput = $('asset-rename-name');
const renameExtension = $('asset-rename-ext');
const renameStatus = $('asset-rename-status');
const renameSave = $('asset-rename-save');
const deleteDialog = $('asset-delete-dialog');
const deleteConfirm = $('asset-delete-confirm');
// { item, rows } while the menu is open; { run, asset, home, hooks } while a
// dialog is.
let assetMenuTarget = null;
let assetDialogTarget = null;

export const assetsMenuAvailable = () => !(window.ORC_INSTANCE?.remote || window.ORC_LINK_VIEW);

// The run whose folder or checkout holds the asset, which of the two
// (serve.py's `place`) and its full path on this Mac. A plan's mockup is a
// file in the plan run's folder.
function assetHome(run, asset) {
  if (asset.planRun || asset.runFolder) {
    const owner = asset.planRun || run.id;
    const runsDir = window.ORC_INSTANCE?.runsDir;
    return { runId: owner, place: 'run', onDisk: runsDir ? `${runsDir}/${owner}/${asset.path}` : null };
  }
  return { runId: run.id, place: 'checkout', onDisk: checkoutPathOnDisk(run, asset.path) };
}

async function postAsset(home, path, action, extra = {}) {
  const response = await fetch(`/api/runs/${encodeURIComponent(home.runId)}/asset`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, place: home.place, path, ...extra }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Orc is not answering');
  return result;
}

const splitName = name => {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
};

// A removed asset has no file, so it only copies its path. A mockup keeps
// its name, since Orc pairs it with what was built by name.
function assetRows(run, asset, hooks) {
  const home = assetHome(run, asset);
  const present = !asset.removed;
  const changeable = present && !asset.mockup;
  return [
    present && { label: 'Open in default app', run: () => postAsset(home, asset.path, 'open') },
    present && { label: revealInFileManagerLabel(), run: () => postAsset(home, asset.path, 'reveal') },
    { label: 'Copy path', copy: home.onDisk || asset.path, copied: 'Copied path' },
    changeable && { separator: true },
    changeable && { label: 'Rename…', dialog: true, run: () => openRename(run, asset, home, hooks) },
    changeable && { label: 'Delete…', dialog: true, danger: true, run: () => openDelete(run, asset, home, hooks) },
  ].filter(Boolean);
}

function closeAssetMenu({ refocus = false } = {}) {
  const target = assetMenuTarget;
  if (!target) return;
  assetMenuTarget = null;
  hideContextMenu(assetMenu);
  if (refocus) target.refocus();
}

// `refocus` hands focus back to the row, which a redraw may have replaced.
export function openAssetMenu(item, run, asset, x, y, hooks) {
  const rows = assetRows(run, asset, hooks);
  assetMenuTarget = { rows, refocus: () => hooks.focusAsset(asset.path) };
  assetMenu.innerHTML = rows.map((row, index) => (row.separator
    ? '<div role="separator"></div>'
    : `<button type="button" role="menuitem" data-row="${index}" tabindex="-1"${row.danger ? ' class="is-danger"' : ''}><span class="run-menu-label">${esc(row.label)}</span></button>`)).join('');
  placeContextMenu(assetMenu, item, x, y);
}

assetMenu.addEventListener('click', event => {
  const index = event.target.closest('[data-row]')?.dataset.row;
  const row = index === undefined ? null : assetMenuTarget?.rows[index];
  if (!row) return;
  // WebKit only allows a clipboard write that starts inside the click itself.
  const copied = row.copy && navigator.clipboard.writeText(row.copy);
  // A dialog takes focus itself; anything else hands it back to the row.
  closeAssetMenu({ refocus: !row.dialog });
  if (copied) copied.then(() => toast(row.copied, { tone: 'success', description: row.copy }),
    () => toast('Copy failed', { tone: 'error' }));
  else new Promise(resolve => resolve(row.run())).catch(error => showToast(error.message));
});

bindContextMenu(assetMenu, closeAssetMenu);
for (const gesture of ['wheel', 'touchmove']) document.addEventListener(gesture, () => closeAssetMenu(), { passive: true });

function showRenameStatus(message, error = false) {
  renameStatus.textContent = message;
  renameStatus.toggleAttribute('data-error', error);
}

function openRename(run, asset, home, hooks) {
  const [stem, extension] = splitName(asset.path.split('/').pop());
  assetDialogTarget = { run, asset, home, hooks, returnPath: asset.path };
  renameInput.value = stem;
  renameInput.disabled = false;
  renameSave.disabled = false;
  renameExtension.textContent = extension;
  renameExtension.hidden = !extension;
  showRenameStatus('');
  renameDialog.show();
  renameInput.focus();
  renameInput.select();
}

$('asset-rename-cancel').onclick = () => renameDialog.close();
renameSave.addEventListener('click', () => renameForm.requestSubmit());

renameForm.addEventListener('submit', async event => {
  event.preventDefault();
  const target = assetDialogTarget;
  if (!target || renameSave.disabled) return;
  const name = renameInput.value.trim();
  if (!name) {
    showRenameStatus('Enter a name.', true);
    renameInput.focus();
    return;
  }
  renameInput.disabled = true;
  renameSave.disabled = true;
  showRenameStatus('Renaming…');
  try {
    const { path } = await postAsset(target.home, target.asset.path, 'rename', { name });
    // The file is renamed even when the dialog closed while it waited.
    target.hooks.renamed(target.asset, path);
    announce(`Renamed to ${path.split('/').pop()}`);
    if (assetDialogTarget !== target) return;
    target.returnPath = path;
    renameDialog.close();
  } catch (error) {
    if (assetDialogTarget !== target) return;
    renameInput.disabled = false;
    renameSave.disabled = false;
    showRenameStatus(error.message, true);
    renameInput.focus();
  }
});

function openDelete(run, asset, home, hooks) {
  assetDialogTarget = { run, asset, home, hooks, returnPath: asset.path };
  const toTrash = !window.ORC_INSTANCE?.windows;
  $('asset-delete-name').textContent = asset.path.split('/').pop();
  $('asset-delete-where').textContent = toTrash ? ' moves to the Trash.' : ' will be permanently deleted.';
  deleteConfirm.textContent = toTrash ? 'Move to Trash' : 'Delete';
  deleteConfirm.disabled = false;
  deleteDialog.show();
}

$('asset-delete-cancel').onclick = () => deleteDialog.close();
deleteConfirm.addEventListener('click', async () => {
  const target = assetDialogTarget;
  if (!target || deleteConfirm.disabled) return;
  deleteConfirm.disabled = true;
  const name = target.asset.path.split('/').pop();
  try {
    const { deleted } = await postAsset(target.home, target.asset.path, 'delete');
    target.returnPath = null;
    target.hooks.deleted(target.asset);
    toast(deleted === 'trash' ? `Moved ${name} to the Trash` : `Deleted ${name}`, { tone: 'success' });
  } catch (error) {
    toast(`Could not delete ${name}`, { tone: 'error', description: error.message });
  }
  if (assetDialogTarget === target) deleteDialog.close();
});

for (const dialog of [renameDialog, deleteDialog]) {
  dialog.addEventListener('close', () => {
    const target = assetDialogTarget;
    assetDialogTarget = null;
    target?.hooks.focusAsset(target.returnPath);
  });
}
