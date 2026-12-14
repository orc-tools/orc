import { $, announce, isReadOnlyRun, runs } from './core.js';
import { setRunTitleText } from './artifact.js';
import { patchRunOrError } from './dialogs.js';
import { renderList } from './filters.js';

const dialog = $('run-rename-dialog');
const form = $('run-rename-form');
const input = $('run-rename-title');
const status = $('run-rename-status');
const save = $('run-rename-save');
let target = null;
let returnTarget = null;
let generation = 0;

function showStatus(message, error = false) {
  status.textContent = message;
  status.toggleAttribute('data-error', error);
}

export function openRunRename(id, opener = null) {
  const run = runs.find(run => run.id === id);
  if (!run || isReadOnlyRun(run.meta)) return;
  generation++;
  target = run;
  returnTarget = opener;
  input.value = run.meta.title || run.id;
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
  generation++;
  const opener = returnTarget?.isConnected ? returnTarget : null;
  const row = [...document.querySelectorAll('#list .run')].find(row => row.dataset.id === target?.id);
  (opener || row?.querySelector('.run-link'))?.focus();
  returnTarget = null;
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

export async function saveRunTitle(id, rawTitle) {
  const title = String(rawTitle || '').trim();
  if (!title || title.length > 60) {
    return { ok: false, error: 'Enter a title between 1 and 60 characters.' };
  }
  const result = await patchRunOrError(id, { title });
  if (!result.ok) {
    return { ok: false, error: result.error || 'Could not save the title. Try again.' };
  }
  const current = runs.find(item => item.id === id);
  if (current) current.meta.title = title;
  renderList();
  if (decodeURIComponent(location.hash.slice(1).split('/')[0]) === id) {
    setRunTitleText(title);
    const prBody = $('run-pr-body');
    if (!prBody?.querySelector('.pr-number') && !current?.meta?.review?.prTitle) {
      syncPrTitleElement(prBody?.querySelector('.pr-title'), title);
    }
  }
  announce(`Renamed run to ${title}`);
  return { ok: true, title };
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (!target || save.disabled) return;
  const run = target;
  const attempt = generation;
  const title = input.value.trim();
  if (!title || title.length > 60) {
    showStatus('Enter a title between 1 and 60 characters.', true);
    input.focus();
    return;
  }
  input.disabled = true;
  save.disabled = true;
  showStatus('Saving…');
  const result = await saveRunTitle(run.id, title);
  if (attempt !== generation) return;
  if (result.ok) dialog.close();
  else {
    input.disabled = false;
    save.disabled = false;
    showStatus(result.error, true);
    input.focus();
  }
});
