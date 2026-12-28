import { $, announce, isReadOnlyRun, runById, showToast } from './core.js';
import { setRunTitleText } from './artifact.js';
import { patchRunOrError } from './dialogs.js';
import { renderList, sidebarRunTitle } from './filters.js';
import { rememberUndo } from './undo-history.js';

const dialog = $('run-rename-dialog');
const form = $('run-rename-form');
const input = $('run-rename-title');
const status = $('run-rename-status');
const save = $('run-rename-save');
let target = null;

function showStatus(message, error = false) {
  status.textContent = message;
  status.toggleAttribute('data-error', error);
}

export function openRunRename(id) {
  const run = runById(id);
  if (!run || isReadOnlyRun(run.meta)) return;
  openRename({
    heading: 'Rename run', label: 'Run title', value: sidebarRunTitle(run),
    save: title => saveRunTitle(id, title),
    focus: () => $('list').querySelector(`.run[data-id="${CSS.escape(id)}"] .run-link`),
  });
}

// A save can redraw the list, so find the focus target again on close.
export function openRename(next) {
  target = next;
  dialog.setAttribute('heading', next.heading);
  input.setAttribute('aria-label', next.label);
  input.value = next.value;
  input.disabled = false;
  save.disabled = false;
  showStatus('');
  dialog.show();
  input.focus();
  input.select();
}

$('run-rename-cancel').onclick = () => dialog.close();
save.addEventListener('click', () => form.requestSubmit());
dialog.addEventListener('close', () => {
  target?.focus()?.focus();
  target = null;
});

export function syncPrTitleElement(prTitle, title) {
  if (!prTitle || prTitle.classList.contains('is-editing')) return;
  const text = prTitle.querySelector('.pr-title-text');
  if (text) {
    text.textContent = title;
    prTitle.querySelector('.pr-title-trigger')?.setAttribute('aria-label', `Edit title: ${title}`);
  } else {
    prTitle.textContent = title;
  }
}

const titleOf = id => runById(id)?.meta.title;
let renames = 0;

// The row shows the title it goes back to, so no notice repeats it.
function rememberRename(id, before, after) {
  const put = title => async () => {
    const result = await saveRunTitle(id, title, { record: false });
    if (!result.ok) showToast(result.error);
    return result.ok;
  };
  rememberUndo({ key: `rename:${id}:${++renames}`, stands: () => titleOf(id) === after, undo: put(before),
    canRedo: () => titleOf(id) === before, redo: put(after) });
}

async function saveRunTitle(id, title, { record = true } = {}) {
  const before = titleOf(id);
  const result = await patchRunOrError(id, { title });
  if (!result.ok) return result;
  const current = runById(id);
  if (current) current.meta.title = title;
  renderList();
  if (decodeURIComponent(location.hash.slice(1).split('/')[0]) === id) {
    setRunTitleText(title);
    const prBody = $('run-pr-body');
    if (!prBody?.querySelector('.pr-number') && !current?.meta?.review?.prTitle) {
      syncPrTitleElement(prBody?.querySelector('.pr-title'), title);
    }
  }
  // Only offer undo for a title the server can put back.
  if (record && before?.trim() && before !== title && before.length <= input.maxLength) rememberRename(id, before, title);
  announce(`Renamed run to ${title}`);
  return result;
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (!target || save.disabled) return;
  const editing = target;
  const title = input.value.trim();
  if (title === editing.value.trim()) return dialog.close();
  if (!title || title.length > input.maxLength) {
    showStatus(`Enter a title between 1 and ${input.maxLength} characters.`, true);
    input.focus();
    return;
  }
  input.disabled = true;
  save.disabled = true;
  showStatus('Saving…');
  const result = await editing.save(title);
  if (editing !== target) return;
  if (result.ok) dialog.close();
  else {
    input.disabled = false;
    save.disabled = false;
    showStatus(result.error, true);
    input.focus();
  }
});
