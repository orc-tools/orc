import { $, isOtherComputerWindow, nativeInput } from './core.js';
import { loadStyle } from './lazy-css.js';

async function identity(target, values) {
  const response = await fetch('/api/git-identity', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...target, values }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !Array.isArray(body?.missing) || (values && body.missing.length)) {
    throw new Error(body?.error || 'Could not verify Git settings. Try again.');
  }
  return body.missing;
}

// Keep the original Start pending. Personal values go only to Git, never
// into the launch request or the composer's recoverable draft.
export async function ensureGitIdentity(target, current) {
  if (isOtherComputerWindow() || window.ORC_INSTANCE?.preview || window.ORC_INSTANCE?.kind === 'demo') return true;
  const missing = await identity(target);
  if (!missing.length) return current();
  await loadStyle('/settings.css');
  if (!current()) return false;
  const dialog = $('git-identity-dialog');
  if (dialog.open) return false;
  const save = $('git-identity-save');
  const cancel = $('git-identity-cancel');
  const error = $('git-identity-error');
  const fields = missing.map(key => $(`git-identity-${key}`));
  for (const key of ['name', 'email']) {
    const field = $(`git-identity-${key}`);
    field.closest('label').hidden = !missing.includes(key);
    field.value = '';
    nativeInput(field, { autocomplete: key, required: '', 'aria-invalid': null });
  }
  const where = window.ORC_INSTANCE?.windows ? 'in Ubuntu on this computer' : 'on this computer';
  const what = missing.length === 2 ? 'these as your Git defaults' : `this as your default Git ${missing[0]}`;
  $('git-identity-defaults').textContent = `Save ${what} ${where}. Projects with their own settings will keep them.`;
  error.hidden = true;
  let saved = false;
  const events = new AbortController();
  const options = { signal: events.signal };
  function busy(value) {
    save.disabled = cancel.disabled = value;
    for (const field of fields) field.disabled = value;
    dialog.toggleAttribute('no-close', value);
    save.textContent = value ? 'Saving…' : 'Save and continue';
  }
  async function submit() {
    if (save.disabled || saved) return;
    if (!current()) return dialog.close();
    const invalid = fields.find(field => !field.value.trim() || !field.input.validity.valid);
    for (const field of fields) nativeInput(field, { 'aria-invalid': field === invalid ? 'true' : null });
    if (invalid) {
      error.textContent = invalid === $('git-identity-email') ? 'Enter an email address like alex@example.com.' : 'Enter your name.';
      error.hidden = false;
      invalid.focus();
      return;
    }
    const values = Object.fromEntries(missing.map((key, i) => [key, fields[i].value.trim()]));
    error.hidden = true;
    busy(true);
    try {
      await identity(target, values);
      saved = true;
      dialog.close();
    } catch (failure) {
      error.textContent = failure.message || 'Could not save Git settings. Try again.';
      error.hidden = false;
      busy(false);
      save.focus();
    }
  }
  return new Promise(resolve => {
    busy(false);
    save.addEventListener('click', submit, options);
    cancel.addEventListener('click', () => dialog.close(), options);
    dialog.addEventListener('cancel', event => { if (save.disabled) event.preventDefault(); }, options);
    dialog.addEventListener('keydown', event => {
      if (event.key === 'Enter' && !event.isComposing && fields.includes(event.target)) {
        event.preventDefault();
        void submit();
      }
    }, options);
    dialog.addEventListener('close', () => {
      events.abort();
      for (const field of fields) field.value = '';
      resolve(saved && current());
    }, options);
    dialog.show();
    fields[0].focus();
  });
}
