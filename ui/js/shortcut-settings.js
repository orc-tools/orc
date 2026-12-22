// The Keyboard shortcuts card in Settings. Clicking a shortcut records the
// next key combination pressed; the registry in shortcuts.js decides what is
// allowed.
import { esc } from './core.js';
import {
  SHORTCUT_COMMANDS, SHORTCUT_GROUPS, resetShortcuts, setShortcutOverride, setShortcutRecording, shortcutCommand,
  shortcutFromEvent, shortcutIsCustom, shortcutKeyLabel, shortcutProblem, platformKeys, shownShortcutKeys,
} from './shortcuts.js';

let shortcutRecorder = null; // { id, button } while a row waits for keys
let shortcutSettingsChanged = () => {};

function shortcutKeysHtml(id) {
  const keys = shownShortcutKeys(id);
  if (!keys.length) return '<span class="shortcut-none">None</span>';
  return keys.map(text => `<kbd>${esc(shortcutKeyLabel(text))}</kbd>`).join('<span class="shortcut-or">or</span>');
}

const shortcutKeysText = keys => keys.map(shortcutKeyLabel).join(' or ') || 'no shortcut';

function shortcutRowHtml(command) {
  const id = esc(command.id), label = esc(command.label);
  const description = `shortcut-keys-${id}` + (command.note ? ` shortcut-note-${id}` : '');
  return `<li class="shortcut-row" data-shortcut-id="${id}" data-settings-anchor="shortcut-${id}">
    <span class="shortcut-text"><span class="shortcut-name">${label}</span>
      <orc-chip class="shortcut-custom" variant="accent" hidden>Custom</orc-chip>
    </span>
    <button type="button" class="settings-btn-inline shortcut-change" data-shortcut-change aria-pressed="false" aria-label="Change shortcut for ${label}" aria-describedby="${description}"><span class="shortcut-keys" id="shortcut-keys-${id}"></span></button>
    ${command.note ? `<span class="settings-hint" id="shortcut-note-${id}">${esc(command.note)}</span>` : ''}
  </li>`;
}

function shortcutGroupHtml([name, commands], index) {
  return `<div class="settings-subblock shortcut-group">
    <h3 class="settings-subblock-title" id="shortcut-group-${index}">${esc(name)}</h3>
    <ul class="shortcut-list" role="list" aria-labelledby="shortcut-group-${index}">${commands.map(shortcutRowHtml).join('')}</ul>
  </div>`;
}

export function shortcutSettingsHtml({ tipsOn = true } = {}) {
  return `<div class="settings-card" id="shortcuts-card" data-settings-anchor="shortcuts" data-section-icon="keyboard">
    <fieldset class="settings-fieldset">
      <legend class="settings-label">Keyboard shortcuts</legend>
      <p class="settings-hint">Select a shortcut, then press the new keys. Changes apply here and in Orc.app straight away.</p>
      <div class="shortcut-groups">${Object.entries(SHORTCUT_GROUPS).map(shortcutGroupHtml).join('')}</div>
      <div class="shortcut-actions">
        <button type="button" id="shortcuts-reset-all" class="settings-btn-inline">Reset all shortcuts</button>
        <p id="shortcuts-status" class="settings-note" role="status" aria-live="polite"></p>
      </div>
      <orc-switch class="settings-check shortcut-tips-switch" id="set-shortcut-tips" name="set-shortcut-tips" label="Show “Did you know” tips" aria-describedby="hint-shortcut-tips" ${tipsOn ? 'checked' : ''}></orc-switch>
      <p class="settings-hint" id="hint-shortcut-tips">Suggests a shortcut when you do something by mouse that has one. At most one a day; a dismissed tip never comes back.</p>
    </fieldset>
  </div>`;
}

function shortcutRow(id) {
  return document.querySelector(`#shortcuts-card .shortcut-row[data-shortcut-id="${id}"]`);
}

function renderShortcutRow(id) {
  const row = shortcutRow(id);
  if (!row) return;
  const recording = shortcutRecorder?.id === id;
  row.querySelector('.shortcut-keys').innerHTML = recording ? 'Press keys…' : shortcutKeysHtml(id);
  row.querySelector('[data-shortcut-change]').setAttribute('aria-pressed', String(recording));
  row.querySelector('.shortcut-custom').hidden = !shortcutIsCustom(id);
}

function shortcutStatus(text, { button, error = false } = {}) {
  const status = document.getElementById('shortcuts-status');
  if (!status) return;
  // The message can sit above the command, in the row that shared it. Keep the
  // command at the same height on screen unless it needs more room below it.
  const row = button?.parentElement || status.parentElement;
  const top = row.getBoundingClientRect().top;
  if (button) row.append(status);
  status.classList.toggle('error', error);
  status.textContent = text;
  const shift = row.getBoundingClientRect().top - top;
  if (shift) document.getElementById('settings-view').scrollTop += shift;
  if (text) row.scrollIntoView({ block: 'nearest' });
}

function stopShortcutRecording() {
  if (!shortcutRecorder) return;
  const { id } = shortcutRecorder;
  shortcutRecorder = null;
  setShortcutRecording(false);
  renderShortcutRow(id);
}

function startShortcutRecording(id, button) {
  stopShortcutRecording();
  shortcutRecorder = { id, button };
  setShortcutRecording(true);
  renderShortcutRow(id);
  // WebKit does not focus a clicked button, and recording ends when focus leaves.
  button.focus();
  const restore = shortcutIsCustom(id) ? ` Press ${shortcutKeysText(platformKeys(shortcutCommand(id).keys))} to restore the default.` : '';
  shortcutStatus(`Press the new keys. Backspace removes the shortcut and Esc cancels.${restore}`, { button });
}

function finishShortcutChange(id, message) {
  stopShortcutRecording();
  shortcutStatus(message);
  shortcutSettingsChanged();
}

// Capture phase on window, so the keys reach the recorder before any shortcut
// or the terminal can act on them.
globalThis.window?.addEventListener?.('keydown', event => {
  if (!shortcutRecorder) return;
  if (!shortcutRecorder.button.isConnected) { stopShortcutRecording(); return; }
  const { id } = shortcutRecorder;
  const label = shortcutCommand(id).label;
  const plain = !(event.ctrlKey || event.altKey || event.metaKey || event.shiftKey);
  if (event.key === 'Tab' && !(event.ctrlKey || event.altKey || event.metaKey)) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (event.repeat) return;
  if (plain && event.key === 'Escape') {
    stopShortcutRecording();
    shortcutStatus(`${label} keeps ${shortcutKeysText(shownShortcutKeys(id))}.`);
    return;
  }
  if (plain && (event.key === 'Backspace' || event.key === 'Delete')) {
    setShortcutOverride(id, false);
    finishShortcutChange(id, `${label} has no shortcut now.`);
    return;
  }
  const text = shortcutFromEvent(event);
  if (!text) return;
  const problem = shortcutProblem(id, text);
  if (problem) {
    shortcutStatus(`${problem} Try other keys, or press Esc.`, { error: true });
    return;
  }
  setShortcutOverride(id, text);
  const keys = shortcutKeysText(shownShortcutKeys(id));
  finishShortcutChange(id, shortcutIsCustom(id) ? `${label} is now ${keys}.` : `${label} is back to ${keys}.`);
}, true);

export function mountShortcutSettings({ onChange = () => {} } = {}) {
  const card = document.getElementById('shortcuts-card');
  if (!card) return;
  shortcutSettingsChanged = onChange;
  stopShortcutRecording();
  for (const command of SHORTCUT_COMMANDS) renderShortcutRow(command.id);
  // Blurring on mouse down would collapse the message and move the next
  // control out from under the pointer before its click arrives.
  card.addEventListener('mousedown', event => {
    if (shortcutRecorder && event.button === 0 && event.target.closest('button, orc-switch')) event.preventDefault();
  });
  card.addEventListener('click', event => {
    const button = event.target.closest('button');
    const id = button?.closest('.shortcut-row')?.dataset.shortcutId;
    if (button?.matches('[data-shortcut-change]')) {
      if (shortcutRecorder?.id === id) {
        stopShortcutRecording();
        shortcutStatus('');
      } else startShortcutRecording(id, button);
    } else if (button?.id === 'shortcuts-reset-all') {
      stopShortcutRecording();
      resetShortcuts();
      for (const command of SHORTCUT_COMMANDS) renderShortcutRow(command.id);
      button.focus();
      shortcutStatus('Every shortcut is back to its default.', { button });
      shortcutSettingsChanged();
    } else shortcutRecorder?.button.blur();
  });
  card.addEventListener('focusout', event => {
    if (shortcutRecorder && event.target === shortcutRecorder.button) {
      stopShortcutRecording();
      shortcutStatus('');
    }
  });
}
