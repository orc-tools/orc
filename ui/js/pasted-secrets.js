// An API key pasted into New run or Chat waits in a dialog, outside the draft.
// Saving it puts a reference in the message; the value goes only to Orc's
// secret store (ui/keychain_secrets.py).
import { $, toast } from './core.js';
import { pastedSecrets, withoutSecrets } from './pasted-secret-shapes.js';
import { secretStoreName } from './platform.js';
import { replacePromptRange } from './prompt-composer.js';
import { writable } from './trace-sift.js';

// Pastes the user has already decided about.
const decided = new WeakSet();

// Bind before the composer's other paste handlers: they must see only the
// text the user chose.
export function bindPastedSecrets(prompt, destination) {
  prompt.closest('.newconv-prompt').addEventListener('paste', event => {
    if (event.target !== prompt || decided.has(event) || event.defaultPrevented || !event.cancelable || !writable(prompt)) return;
    const text = event.clipboardData?.getData('text/plain');
    const secrets = text ? pastedSecrets(text) : [];
    if (!secrets.length) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    openPastedSecrets(prompt, destination, { text, secrets, files: [...event.clipboardData.files] });
  }, true);
}

// The chosen text goes through the composer's own paste handlers, so a log is
// still reviewed, links still become badges and files still attach.
function paste(prompt, { start, end, text, files }) {
  const clipboardData = new DataTransfer();
  clipboardData.setData('text/plain', text);
  for (const file of files) clipboardData.items.add(file);
  prompt.focus({ preventScroll: true });
  prompt.setSelectionRange(start, end);
  const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true, composed: true, clipboardData });
  decided.add(event);
  if (prompt.dispatchEvent(event)) replacePromptRange(prompt, start, end, text);
}

async function saveSecret(name, value, replace, minutes) {
  const response = await fetch('/api/secrets', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, value, replace, minutes }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(body.error || 'Not saved. Try again.'), { taken: response.status === 409 });
  return { reference: body.reference, expiresAt: body.expiresAt };
}

function openPastedSecrets(prompt, destination, { text, secrets, files }) {
  if ($('pasted-secret-dialog')) return;
  const { value: draft, selectionStart: start, selectionEnd: end } = prompt;
  const route = location.hash;
  const { key, elsewhere } = destination();
  const target = JSON.stringify(key);
  const stillHere = () => location.hash === route && writable(prompt) && prompt.value === draft
    && JSON.stringify(destination().key) === target;
  const store = secretStoreName();
  const many = secrets.length > 1, them = many ? 'them' : 'it';
  const blocked = window.ORC_INSTANCE?.remote ? `To save ${them}, paste in Orc on the computer that runs it.`
    : elsewhere ? `Orc can’t save ${them} for this agent. It runs on ${elsewhere}, which can’t read keys saved on this computer.` : '';
  const dialog = document.createElement('orc-dialog');
  dialog.id = 'pasted-secret-dialog';
  dialog.dataset.trackArea = 'Pasted key';
  dialog.dataset.track = 'Close';
  dialog.setAttribute('heading', blocked ? many ? 'These look like API keys' : 'This looks like an API key'
    : many ? `Save ${secrets.length} keys securely?` : 'Save this key securely?');
  dialog.innerHTML = `
    <div slot="description" tabindex="-1"></div>
    <div class="ps-keys"></div>
    <orc-select class="ps-keep" data-track="Keep key">
      <option value="" selected>Until I delete it</option>
      <option value="30">For 30 minutes</option>
      <option value="1440">For 24 hours</option>
      <option value="10080">For 7 days</option>
    </orc-select>
    <div class="ts-footer" slot="footer">
      <orc-button variant="ghost" size="compact" data-cancel>Cancel</orc-button>
      <orc-button variant="ghost" size="compact" data-plain>Paste as is</orc-button>
      <orc-button size="compact" data-save>Save to ${store}</orc-button>
    </div>`;
  const find = selector => dialog.querySelector(selector);
  const save = find('[data-save]'), plain = find('[data-plain]'), keep = find('.ps-keep');
  keep.setAttribute('label', `Keep ${them}`);
  find('[slot=description]').textContent = (blocked || `The message gets only the name. The agent reads the key from your ${store} when a command needs it.`)
    + ` Pasting as is puts the full ${many ? 'keys' : 'key'} in your draft and chat history.`;
  save.hidden = keep.hidden = find('.ps-keys').hidden = Boolean(blocked);
  const rows = secrets.map(secret => {
    const row = document.createElement('div');
    row.innerHTML = `<orc-input label="Name" autocomplete="off" data-track="Key name"></orc-input><code></code>
      <p role="alert"></p><orc-checkbox label="Replace the saved key" data-track="Replace saved key" hidden></orc-checkbox>`;
    row.querySelector('code').textContent = `•••• ${secret.value.slice(-4)}`;
    find('.ps-keys').append(row);
    return { secret, name: row.querySelector('orc-input'), problem: row.querySelector('p'), replace: row.querySelector('orc-checkbox') };
  });
  document.body.append(dialog);
  for (const { secret, name, problem, replace } of rows) {
    name.value = secret.name;
    name.input.spellcheck = false;
    name.input.maxLength = 128;
    name.oninput = () => {
      problem.textContent = '';
      replace.hidden = true;
      replace.checked = false;
    };
  }
  const finish = chosen => {
    dialog.close();
    const here = stillHere();
    if (here) paste(prompt, { start, end, text: chosen, files });
    return here;
  };
  async function saveAll() {
    if (save.disabled) return;
    const controls = [save, plain, keep, ...rows.flatMap(({ name, replace }) => [name, replace])];
    controls.forEach(control => { control.disabled = true; });
    const minutes = Number(keep.value) || null;
    const saved = [];
    let failed;
    for (const row of rows) {
      const name = row.name.value.trim();
      row.problem.textContent = '';
      try {
        if (saved.some(other => other.name === name)) throw new Error('Give each key its own name.');
        // The name goes in the message, so it can't be a key itself.
        if (pastedSecrets(name).length) throw new Error('Enter a name, not the key.');
        saved.push({ ...row.secret, name, ...await saveSecret(name, row.secret.value, row.replace.checked, minutes) });
      } catch (error) {
        row.problem.textContent = error.message;
        row.replace.hidden = !error.taken;
        failed ||= row;
      }
    }
    if (saved.length) window.dispatchEvent(new Event('orc:secret-changed'));
    controls.forEach(control => { control.disabled = false; });
    if (failed && dialog.open) return (failed.replace.hidden ? failed.name : failed.replace).focus();
    if (failed) return;
    const names = saved.map(({ name }) => name).join(', ');
    const added = dialog.open && finish(withoutSecrets(text, saved));
    // A key saved before, with longer to go, keeps its time: something may be using it.
    const lasting = minutes ? saved.filter(({ expiresAt }) => !expiresAt).map(({ name }) => name).join(', ') : '';
    toast(`Saved ${names} to your ${store}`, { description: [
      lasting && `${lasting} was already saved, so it stays until you delete it.`,
      !added && 'The draft or destination changed. Paste again to add it.',
    ].filter(Boolean).join(' ') });
  }
  save.onclick = saveAll;
  plain.onclick = () => { if (!finish(text)) toast('Draft or destination changed. Paste again.'); };
  find('[data-cancel]').onclick = () => dialog.close();
  dialog.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing || !event.target.closest('orc-input')) return;
    event.preventDefault();
    saveAll();
  });
  // A paste into a name must not reach Orc's page-wide attachment handler.
  dialog.addEventListener('paste', event => event.stopPropagation());
  const close = () => dialog.close();
  window.addEventListener('hashchange', close);
  dialog.addEventListener('close', () => {
    window.removeEventListener('hashchange', close);
    dialog.remove();
  });
  dialog.show();
  // No button has focus, so an Enter meant to send the message can't save a key.
  find('[slot=description]').focus();
}
