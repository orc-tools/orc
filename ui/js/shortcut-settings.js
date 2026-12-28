// The Keyboard shortcuts row in Settings. Clicking a shortcut records the
// next key combination pressed; the registry in shortcuts.js decides what is
// allowed.
import { esc } from './core.js';
import {
  SHORTCUT_COMMANDS, SHORTCUT_GROUPS, resetShortcuts, setShortcutOverride, setShortcutRecording, shortcutCommand,
  shortcutFromEvent, shortcutIsCustom, shortcutKeyLabel, shortcutProblem, platformKeys, shownShortcutKeys,
} from './shortcuts.js';
import { setSettingsFoldValue, settingsFoldHtml } from './settings-sections.js';

let shortcutRecorder = null; // { id, button } while a row waits for keys
let shortcutSettingsChanged = () => {};

function shortcutKeysHtml(id) {
  const keys = shownShortcutKeys(id);
  if (!keys.length) return '<span class="shortcut-none">None</span>';
  return keys.map(text => `<kbd>${esc(shortcutKeyLabel(text))}</kbd>`).join('<span class="shortcut-or">or</span>');
}

const shortcutKeysText = keys => keys.map(shortcutKeyLabel).join(' or ') || 'no shortcut';

// The whole row is the button. A command's note is its tooltip, and is read
// out with its keys.
function shortcutRowHtml(command) {
  const id = esc(command.id), label = esc(command.label), note = esc(command.note || '');
  const description = `shortcut-keys-${id}` + (note ? ` shortcut-note-${id}` : '');
  return `<li class="shortcut-row" data-shortcut-id="${id}" data-settings-anchor="shortcut-${id}">
    <button type="button" class="shortcut-change" data-shortcut-change aria-pressed="false" aria-label="Change shortcut for ${label}" aria-describedby="${description}"${note ? ` title="${note}"` : ''}><span class="shortcut-name">${label}</span><orc-chip class="shortcut-custom" id="shortcut-custom-${id}" variant="accent" hidden>Custom</orc-chip><span class="shortcut-keys" id="shortcut-keys-${id}"></span></button>
    ${note ? `<span class="sr-only" id="shortcut-note-${id}">${note}</span>` : ''}
  </li>`;
}

function shortcutGroupHtml([name, commands], index) {
  return `<div class="shortcut-group">
    <h3 class="settings-subblock-title" id="shortcut-group-${index}">${esc(name)}</h3>
    <ul class="shortcut-list" role="list" aria-labelledby="shortcut-group-${index}">${commands.map(shortcutRowHtml).join('')}</ul>
  </div>`;
}

// Two columns that each keep their own groups, filled so they end close
// together: CSS columns report wrong positions in WebKit.
function shortcutColumns() {
  const columns = [{ size: 0, groups: [] }, { size: 0, groups: [] }];
  Object.entries(SHORTCUT_GROUPS).forEach((group, index) => {
    const column = columns[1].size < columns[0].size ? columns[1] : columns[0];
    column.size += group[1].length + 1;
    column.groups.push(shortcutGroupHtml(group, index));
  });
  return columns.map(column => `<div class="shortcut-column">${column.groups.join('')}</div>`).join('');
}

function shortcutValue() {
  const changed = SHORTCUT_COMMANDS.filter(command => shortcutIsCustom(command.id)).length;
  return `${SHORTCUT_COMMANDS.length} shortcuts${changed ? `, ${changed} changed` : ''}`;
}

export function shortcutSettingsHtml({ tipsOn = true } = {}) {
  return settingsFoldHtml('shortcuts', 'Keyboard shortcuts', shortcutValue(), `
      <p class="settings-hint">Select a shortcut, then press the new keys.</p>
      <div class="shortcut-groups">${shortcutColumns()}</div>
      <orc-switch class="settings-check shortcut-tips-switch" id="set-shortcut-tips" name="set-shortcut-tips" label="Suggest a shortcut now and then" aria-describedby="hint-shortcut-tips" ${tipsOn ? 'checked' : ''}></orc-switch>
      <p class="settings-hint" id="hint-shortcut-tips">At most one a day.</p>
      <div class="settings-tail shortcut-actions">
        <orc-button id="shortcuts-reset-all" variant="ghost" size="compact">Reset all</orc-button>
        <p id="shortcuts-status" class="settings-note" role="status" aria-live="polite"></p>
      </div>`, { attrs: ' id="shortcuts-card"' });
}

function shortcutRow(id) {
  return document.querySelector(`#shortcuts-card .shortcut-row[data-shortcut-id="${id}"]`);
}

function renderShortcutRow(id) {
  const row = shortcutRow(id);
  if (!row) return;
  const recording = shortcutRecorder?.id === id;
  row.querySelector('.shortcut-keys').innerHTML = recording ? 'Press keys…' : shortcutKeysHtml(id);
  const custom = shortcutIsCustom(id);
  const button = row.querySelector('[data-shortcut-change]');
  button.setAttribute('aria-pressed', String(recording));
  // A description is read even from a hidden element, so the chip joins it
  // only while it shows.
  const described = button.getAttribute('aria-describedby').split(' ').filter(ref => ref !== `shortcut-custom-${id}`);
  if (custom) described.push(`shortcut-custom-${id}`);
  button.setAttribute('aria-describedby', described.join(' '));
  row.querySelector('.shortcut-custom').hidden = !custom;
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
  setSettingsFoldValue('shortcuts', shortcutValue());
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
    if (shortcutRecorder && event.button === 0 && event.target.closest('button, orc-button, orc-switch')) event.preventDefault();
  });
  card.addEventListener('click', event => {
    const button = event.target.closest('button, orc-button');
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
      setSettingsFoldValue('shortcuts', shortcutValue());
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
