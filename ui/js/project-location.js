import { $, isOtherComputerWindow, nativeInput } from './core.js';
import { attachPathComplete } from './path-complete.js';
import { loadStyle } from './lazy-css.js';

export async function projectRequest(action, values = {}) {
  const response = await fetch('/api/project-create', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...values }),
  });
  const body = await response.json();
  if (!response.ok) throw Object.assign(new Error(body.error || 'Check your project folder and retry.'), { body });
  return body;
}

// Both dialogs share the native app's single folder-picker callback.
export const folderPicker = () => window.orcWindowsPickFolder || window.webkit?.messageHandlers?.orcPickFolder;
let picking = null;
export function pickFolder(button, accept) {
  if (picking || !folderPicker()) return;
  picking = { button, accept };
  button.disabled = true;
  try {
    folderPicker().postMessage({ action: 'pick' });
  } catch {
    window.orcFolderPicked(null);
  }
}
export function cancelPick(button) {
  if (picking?.button === button) {
    picking = null;
    button.disabled = false;
  }
}
window.orcFolderPicked = path => {
  if (!picking) return;
  const { button, accept } = picking;
  cancelPick(button);
  if (typeof path === 'string' && path) accept(path);
};

let completion;
let locationRevision = 0;
function displayLocation(row, result) {
  row.querySelector('code').textContent = result.directory + (window.ORC_INSTANCE?.windows ? ' in Ubuntu' : '');
}

export async function editProjectLocation(onSaved) {
  const dialog = $('project-location-dialog');
  if (dialog.open) return;
  await loadStyle('/settings.css');
  if (dialog.open) return;
  const field = $('project-location-input');
  const browse = $('project-location-browse');
  const reset = $('project-location-reset');
  const save = $('project-location-save');
  const cancel = $('project-location-cancel');
  const error = $('project-location-error');
  const events = new AbortController();
  const { signal } = events;
  let recommended = '', useDefault = false, edited = false;
  nativeInput(field, { autocomplete: 'off', spellcheck: 'false' });
  completion ??= attachPathComplete(field, { after: field.parentElement, onPath: () => field.dispatchEvent(new Event('input')) });
  $('project-location-help').textContent = window.ORC_INSTANCE?.windows
    ? 'Choose a folder in Ubuntu for new projects. Use Settings → Projects to manage the Ubuntu drive. Existing projects stay where they are.'
    : 'Pick the folder where Orc will create new projects. Existing projects stay where they are.';
  function busy(value) {
    save.disabled = cancel.disabled = field.disabled = reset.disabled = value;
    dialog.toggleAttribute('no-close', value);
    browse.disabled = value;
  }
  function showError(message) {
    error.hidden = !message;
    error.textContent = message;
  }
  function choose(path, automatic = false) {
    completion?.close();
    edited = true;
    field.value = path;
    useDefault = automatic;
    showError('');
    field.focus();
  }
  field.value = '';
  field.setAttribute('placeholder', window.ORC_INSTANCE?.windows ? '/Projects' : '~/Projects');
  field.addEventListener('input', () => { edited = true; useDefault = false; showError(''); }, { signal });
  browse.hidden = !folderPicker();
  browse.onclick = () => pickFolder(browse, path => choose(path));
  reset.onclick = () => choose(recommended, true);
  cancel.onclick = () => dialog.close();
  dialog.addEventListener('cancel', event => { if (cancel.disabled) event.preventDefault(); }, { signal });
  dialog.addEventListener('close', () => {
    events.abort();
    completion?.close();
    cancelPick(browse);
  }, { once: true });
  field.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); save.click(); }
  }, { signal });
  save.onclick = async () => {
    if (save.disabled) return;
    const directory = useDefault ? '' : field.value.trim();
    if (!directory && !useDefault) {
      showError('Choose a folder or use the recommended folder.');
      field.focus();
      return;
    }
    busy(true);
    try {
      const result = await projectRequest('save', { directory });
      locationRevision++;
      document.querySelectorAll('.project-default').forEach(row => displayLocation(row, result));
      dialog.close();
      onSaved?.();
    } catch (failure) {
      showError(failure.message);
      busy(false);
      field.focus();
    }
  };
  showError('');
  busy(false);
  save.disabled = reset.disabled = true;
  dialog.show();
  field.focus();
  try {
    const result = await projectRequest('location');
    if (signal.aborted) return;
    recommended = result.recommended;
    if (!edited) field.value = result.directory;
  } catch (failure) {
    recommended = failure.body?.recommended;
    if (!signal.aborted && !edited) showError(failure.message);
  } finally {
    if (!signal.aborted) {
      save.disabled = false;
      reset.disabled = !recommended;
    }
  }
}

export function locationRow(id) {
  if (isOtherComputerWindow()) return '';
  return `<div id="${id}" class="project-default">
    <p class="settings-hint" role="status">Default project location <code>…</code></p>
    <orc-button variant="ghost" size="compact">Change folder</orc-button>
  </div>`;
}

export function mountProjectLocation(id, onSaved) {
  const row = $(id);
  if (!row) return;
  const revision = locationRevision;
  row.querySelector('orc-button').onclick = () => editProjectLocation(onSaved);
  projectRequest('location').then(result => {
    if (revision === locationRevision) displayLocation(row, result);
  }, () => {
    if (revision === locationRevision) row.querySelector('code').textContent = 'Check folder';
  });
}
