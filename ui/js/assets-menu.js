// orc-ui: the right-click menu on a row of a run's Assets tab: open the file
// in its app, show it in Finder, copy its path, rename it or delete it. The
// run header's button for one of the run's HTML documents gets the same menu,
// with Save to Downloads, and its rename or delete is committed on the run's
// branch. Finder and the file are on the Mac that runs Orc, so a phone or a
// linked laptop keeps the browser's own menu.

import { $, announce, downloadFile, esc, runById, showToast, toast } from './core.js';
import { bindContextMenu, hideContextMenu, placeContextMenu } from './context-menu.js';
import { checkoutPathOnDisk, revealInFileManagerLabel, revealInFinder } from './finder.js';
import { downloadBlob } from './media-export.js';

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
  if (asset.external) {
    return { runId: run.id, place: 'external', onDisk: asset.diskPath || asset.path };
  }
  if (asset.planRun || asset.sourceRun || asset.runFolder) {
    const owner = asset.planRun || asset.sourceRun || run.id;
    const runsDir = window.ORC_INSTANCE?.runsDir;
    return { runId: owner, place: 'run', onDisk: runsDir ? `${runsDir}/${owner}/${asset.path}` : null };
  }
  return { runId: run.id, place: 'checkout', onDisk: checkoutPathOnDisk(run, asset.path) };
}

// A document's actions are serve.py's `-doc` ones.
async function postAsset(home, path, action, extra = {}, signal) {
  const response = await fetch(`/api/runs/${encodeURIComponent(home.runId)}/asset`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal,
    body: JSON.stringify({ action: home.doc ? `${action}-doc` : action, place: home.place, path, ...extra }),
  });
  if (response.ok && action === 'export-clip') return response.blob();
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Orc is not answering');
  return result;
}

export async function exportVideoClip(runId, asset, version, { start, end }, signal) {
  const home = assetHome({ id: runId }, asset);
  const blob = await postAsset(home, asset.path, 'export-clip', { version, start, end }, signal);
  const name = splitName(asset.path.split('/').pop())[0];
  if (!signal.aborted) downloadBlob(blob, `${name}-${start}-${end}.mp4`);
}

const splitName = name => {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
};

// A removed asset has no file, so it only copies its path. A mockup keeps
// its name, since Orc pairs it with what was built by name.
function assetRows(run, asset, hooks) {
  if (asset.media === 'notion') {
    return [
      { label: 'Open in Notion', run: () => window.open(asset.doc.url, '_blank', 'noopener') },
      { label: 'Copy link', copy: asset.doc.url, copied: 'Copied link' },
    ];
  }
  const home = assetHome(run, asset);
  if (asset.external) {
    return [
      home.onDisk && { label: revealInFileManagerLabel(), run: () => revealInFinder(home.onDisk) },
      { label: 'Copy path', copy: home.onDisk || asset.path, copied: 'Copied path' },
    ].filter(Boolean);
  }
  const present = !asset.removed;
  const changeable = present && !asset.mockup && !asset.prShot;
  return [
    present && { label: 'Open in default app', run: () => postAsset(home, asset.path, 'open') },
    present && { label: revealInFileManagerLabel(), run: () => postAsset(home, asset.path, 'reveal') },
    { label: 'Copy path', copy: home.onDisk || asset.path, copied: 'Copied path' },
    changeable && { separator: true },
    changeable && { label: 'Rename…', dialog: true, run: () => openRename(run, asset, home, hooks) },
    changeable && { label: 'Delete…', dialog: true, danger: true, run: () => openDelete(run, asset, home, hooks) },
  ].filter(Boolean);
}

// A merged run's document is on the main checkout's branch, which Orc never
// commits to, so it is only opened, saved, shown and copied; so is one while
// the run merges, and one the base already had (serve.py's `htmlDocsNew`).
// A plan run's standalone HTML page lives in its run folder
// (`htmlDocsPlace === 'run'`) and can also be renamed or deleted without a
// git branch, while an answered question's documents stay read-only.
function docRows(run, path) {
  const status = run.meta?.status;
  const inRun = run.meta?.htmlDocsPlace === 'run';
  const inPlan = inRun && run.meta?.route === 'planning-session';
  const merged = ['merged', 'merged-to-parent'].includes(status);
  const changeable = inPlan
    || (!inRun && !merged && !['merging', 'merging-to-parent'].includes(status)
      && (run.meta?.htmlDocsNew || []).includes(path));
  const main = run.meta?.mainRepoPath;
  const runsDir = window.ORC_INSTANCE?.runsDir;
  const onDisk = inRun
    ? (runsDir ? `${runsDir.replace(/\/$/, '')}/${run.id}/${path}` : null)
    : (merged && main ? `${main.replace(/\/$/, '')}/${path}` : checkoutPathOnDisk(run, path));
  const home = { runId: run.id, place: inRun ? 'run' : 'checkout', onDisk, doc: true };
  const asset = { path };
  return [
    { label: 'Open in browser', run: () => postAsset(home, path, 'open') },
    { label: 'Save to Downloads', run: async () => {
      const { name } = await postAsset(home, path, 'save');
      toast(`Saved ${name}`, { tone: 'success', description: 'Downloads' });
    } },
    { label: revealInFileManagerLabel(), run: () => postAsset(home, path, 'reveal') },
    { label: 'Copy path', copy: onDisk || path, copied: 'Copied path' },
    changeable && { separator: true },
    changeable && { label: 'Rename…', dialog: true, run: () => openRename(run, asset, home, docHooks) },
    changeable && { label: 'Delete…', dialog: true, danger: true, run: () => openDelete(run, asset, home, docHooks) },
  ].filter(Boolean);
}

// The header redraws from the run list, which reads the branch's new diff:
// activity.js fetches it again on `orc:runs-stale`, then calls `then`.
const refreshRuns = then => document.dispatchEvent(new CustomEvent('orc:runs-stale', { detail: { then } }));
const docHooks = {
  // The renamed button takes focus once the header, redrawn from the
  // refreshed list, names it.
  renamed: (asset, to) => refreshRuns(() => focusDocWhenDrawn(to)),
  deleted: () => refreshRuns(),
  focusAsset: path => {
    // A deleted document has no button left to go back to.
    if (path) document.querySelector(`[data-open-doc="${CSS.escape(path)}"]`)?.focus({ preventScroll: true });
  },
};

// The header draws the renamed button some time after the list refreshes. It
// takes focus then, unless the user has moved focus somewhere meanwhile.
function focusDocWhenDrawn(path) {
  const find = () => document.querySelector(`[data-open-doc="${CSS.escape(path)}"]`);
  const focus = chip => {
    if (document.activeElement === document.body || !document.activeElement) chip.focus({ preventScroll: true });
  };
  const chip = find();
  if (chip) return focus(chip);
  const watch = new MutationObserver(() => {
    const drawn = find();
    if (!drawn) return;
    watch.disconnect();
    focus(drawn);
  });
  watch.observe(document.body, { childList: true, subtree: true });
  setTimeout(() => watch.disconnect(), 5000);
}

function closeAssetMenu({ refocus = false } = {}) {
  const target = assetMenuTarget;
  if (!target) return;
  assetMenuTarget = null;
  hideContextMenu(assetMenu);
  if (assetMenu.parentElement !== document.body) document.body.append(assetMenu);
  if (refocus) target.refocus();
}

// `refocus` hands focus back to the row, which a redraw may have replaced.
export function openAssetMenu(item, run, asset, x, y, hooks) {
  showMenu(item, x, y, assetRows(run, asset, hooks), () => hooks.focusAsset(asset.path), 'Asset actions');
}

// The run header's document button (artifact.js); its click opens the
// document (qa-launch.js).
export function openDocMenu(chip, x, y) {
  const run = chip && assetsMenuAvailable() && runById(chip.dataset.runId);
  if (!run) return false;
  const path = chip.dataset.openDoc;
  showMenu(chip, x, y, docRows(run, path), () => docHooks.focusAsset(path), 'Document actions');
  return true;
}

export function openVideoMenu(video, event, href, filename) {
  // Full screen makes controls outside the player inert.
  const modal = video.closest('#assets-video-modal');
  if (modal) modal.append(assetMenu);
  const toggle = (modal || video.closest('#run-assets-body'))?.querySelector('.assets-toggle');
  showMenu(video, event.clientX, event.clientY, [
    { label: 'Download video', run: () => downloadFile(href, filename) },
  ], () => toggle?.focus(), 'Video actions');
}

function showMenu(item, x, y, rows, refocus, label) {
  assetMenuTarget = { rows, refocus };
  assetMenu.setAttribute('aria-label', label);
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

const committedOn = run => `Committed on ${run.meta?.branch || 'the run’s branch'}`;
const commitsBranch = home => home.doc && home.place === 'checkout';

function showRenameStatus(message, error = false) {
  renameStatus.textContent = message;
  renameStatus.toggleAttribute('data-error', error);
}

function openRename(run, asset, home, hooks) {
  const [stem, extension] = splitName(asset.path.split('/').pop());
  assetDialogTarget = { run, asset, home, hooks, returnPath: asset.path };
  renameDialog.setAttribute('heading', home.doc ? 'Rename document' : 'Rename asset');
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
    if (target.home.doc) {
      toast(`Renamed to ${path.split('/').pop()}`, {
        tone: 'success',
        description: commitsBranch(target.home) ? committedOn(target.run) : undefined,
      });
    }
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
  deleteDialog.setAttribute('heading', home.doc ? 'Delete document?' : 'Delete asset?');
  $('asset-delete-name').textContent = asset.path.split('/').pop();
  $('asset-delete-where').textContent = (toTrash ? ' moves to the Trash' : ' will be permanently deleted')
    + (commitsBranch(home) ? ', and the run’s branch commits its removal.' : '.');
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
    toast(deleted === 'trash' ? `Moved ${name} to the Trash` : `Deleted ${name}`,
      { tone: 'success', description: commitsBranch(target.home) ? committedOn(target.run) : undefined });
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
