import { esc } from './core.js';
import { fileActionPresets, requestFileActions } from './files-panel.js';
import { setSettingsFoldValue } from './settings-sections.js';

export function mountSettings(slot, { signal: pluginSignal, read, save, presets }) {
  const controller = new AbortController();
  const { signal } = controller;
  pluginSignal.addEventListener('abort', () => controller.abort(), { once: true, signal });
  let value = null;
  let dirty = false;
  let busy = false;
  const notice = (text, state = '') => {
    const status = slot.querySelector('[data-files-status]');
    status.textContent = text;
    status.dataset.state = state;
  };
  const changed = () => {
    dirty = true;
    slot.querySelector('.files-settings-footer').toggleAttribute('data-dirty', true);
    for (const button of slot.querySelectorAll('[data-save], [data-reset]')) button.hidden = false;
    notice('Unsaved changes.');
  };
  const keepChanges = () => !dirty || window.confirm('Discard unsaved file actions?');
  const beforeLeave = event => { if (dirty) { event.preventDefault(); event.returnValue = ''; } };
  window.addEventListener('beforeunload', beforeLeave, { signal });
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href]');
    if (!link || slot.contains(link)) return;
    if (!keepChanges()) { event.preventDefault(); event.stopImmediatePropagation(); }
    else dirty = false;
  }, { capture: true, signal });
  let previousHash = location.hash;
  window.addEventListener('hashchange', event => {
    if (!keepChanges()) { history.replaceState(null, '', previousHash); event.stopImmediatePropagation(); return; }
    dirty = false;
    previousHash = location.hash;
  }, { capture: true, signal });

  let adding = false;
  const defaultName = () => value.actions.find(action => action.id === value.defaultAction)?.name || 'None';
  // Where an action opens, in a sentence. Neovim and scripts run in a terminal.
  const kind = action => {
    if (action.type === 'custom') return 'Runs a script in a terminal tab.';
    if (action.type === 'neovim') return 'Opens in a terminal tab.';
    return `Opens in ${presets().find(preset => preset.type === action.type)?.name || action.type}.`;
  };
  const actionHtml = (action, index) => {
    const id = esc(action.id), name = esc(action.name);
    const isDefault = value.defaultAction === action.id;
    return `<section class="files-action" aria-label="${name} action">
      <div class="files-action-text">
        <label class="sr-only" for="files-name-${id}">Action name</label>
        <input id="files-name-${id}" class="files-action-name" data-name="${index}" value="${name}" maxlength="80" required placeholder="Action name">
        <span class="files-action-kind">${esc(kind(action))}${isDefault ? ' Your default.' : ''}</span>
      </div>
      ${isDefault ? '' : `<button type="button" class="settings-link" data-default="${id}" data-track="Set default file action" aria-label="Make ${name} the default">Make default</button>`}
      <button type="button" class="settings-link files-remove" data-remove="${index}" data-track="Remove file action" aria-label="Remove ${name}">Remove</button>
      ${action.type === 'custom' ? `<div class="files-action-script"><label for="files-command-${id}">Shell script</label><textarea id="files-command-${id}" data-command="${index}" rows="2" maxlength="16384" required spellcheck="false" aria-describedby="files-placeholders-${id}" placeholder="my-script &lt;filepath&gt; &lt;filename&gt;">${esc(action.command || '')}</textarea>
        <p class="settings-hint files-placeholders" id="files-placeholders-${id}">Runs from the checkout folder. <code>&lt;filepath&gt;</code> is the file’s full path, <code>&lt;filename&gt;</code> its name and <code>&lt;fileext&gt;</code> its extension. With no file selected, they mean the folder.</p></div>` : ''}
    </section>`;
  };
  const addHtml = () => adding
    ? `<div class="files-add" role="group" aria-label="Add an app or a script">${[...presets(), { type: 'custom', name: 'Custom script' }].map(preset => `<button type="button" class="settings-btn-inline" data-preset="${esc(preset.type)}" data-track="Add ${esc(preset.type === 'custom' ? 'custom' : preset.name)} file action" aria-label="Add ${esc(preset.type === 'custom' ? 'custom script' : preset.name)}">${esc(preset.name)}</button>`).join('')}</div>`
    : '<div class="settings-tail"><orc-button variant="ghost" size="compact" data-add>Add an app or a script</orc-button></div>';

  function render(focus = null) {
    // The row names the default in force, so not one still to be saved.
    if (!dirty) setSettingsFoldValue('file-actions', esc(defaultName()));
    slot.innerHTML = `<div class="files-settings" role="group" aria-label="File action settings">
      <div class="files-action-list">${value.actions.length ? value.actions.map(actionHtml).join('') : '<p class="files-action-empty">No file actions, so Open is turned off.</p>'}</div>
      ${addHtml()}
      <div class="files-settings-footer"${dirty ? ' data-dirty' : ''}><button type="button" class="settings-btn-inline" data-save data-track="Save file actions"${dirty ? '' : ' hidden'}>Save actions</button><button type="button" class="settings-btn-inline" data-reset data-track="Discard file action changes"${dirty ? '' : ' hidden'}>Discard changes</button><span data-files-status role="status" aria-live="polite">${dirty ? 'Unsaved changes.' : ''}</span></div>
      </div>`;
    if (focus) slot.querySelector(focus)?.focus();
  }

  async function load() {
    slot.innerHTML = '<p class="settings-hint is-waiting" role="status">Loading file actions…</p>';
    try {
      value = await read();
      if (signal.aborted) return;
      dirty = adding = false;
      render();
    } catch (error) {
      if (signal.aborted) return;
      setSettingsFoldValue('file-actions', 'Unavailable');
      slot.innerHTML = `<p role="status">${esc(error.message)}</p><button type="button" class="settings-btn-inline" data-reset>Retry</button>`;
    }
  }

  slot.addEventListener('input', event => {
    const { name, command } = event.target.dataset;
    if (name !== undefined) value.actions[Number(name)].name = event.target.value;
    else if (command !== undefined) value.actions[Number(command)].command = event.target.value;
    else return;
    changed();
  }, { signal });
  slot.addEventListener('click', event => {
    if (busy) return;
    const button = event.target.closest('button, orc-button');
    if (!button) return;
    if (button.hasAttribute('data-add')) {
      adding = true;
      render('[data-preset]');
      return;
    }
    if (button.dataset.default) {
      value.defaultAction = button.dataset.default;
      dirty = true;
      render('[data-save]');
      return;
    }
    if (button.hasAttribute('data-save')) { persist(); return; }
    if (button.hasAttribute('data-reset')) { if (keepChanges()) load(); return; }
    if (button.dataset.preset) {
      if (value.actions.length >= 24) { notice('Use up to 24 file actions.'); return; }
      const preset = presets().find(item => item.type === button.dataset.preset) || { type: 'custom', name: 'Custom script', command: '' };
      const id = `${preset.type}-${crypto.randomUUID().slice(0, 8)}`;
      value.actions.push({ ...preset, id });
      if (!value.defaultAction) value.defaultAction = id;
      dirty = true;
      adding = false;
      render(`#files-name-${id}`);
    } else if (button.dataset.remove !== undefined) {
      const [removed] = value.actions.splice(Number(button.dataset.remove), 1);
      if (value.defaultAction === removed.id) value.defaultAction = value.actions[0]?.id || '';
      dirty = true;
      render('[data-save]');
    }
  }, { signal });
  const persist = async () => {
    if (busy || ![...slot.querySelectorAll('input, textarea')].every(control => control.reportValidity())) return;
    busy = true;
    slot.querySelectorAll('button, input, textarea').forEach(control => { control.disabled = true; });
    notice('Saving actions…');
    try {
      value = await save(value);
      if (signal.aborted) return;
      dirty = false;
      render('[data-add], [data-preset]');
      notice('File actions saved.');
    } catch (error) {
      if (!signal.aborted) notice(`${error.message} Your changes are kept here; retry Save actions.`, 'error');
    } finally {
      busy = false;
      if (!signal.aborted) slot.querySelectorAll('button, input, textarea').forEach(control => { control.disabled = false; });
    }
  };
  slot.addEventListener('keydown', event => {
    if (event.key === 'Enter' && event.target.dataset.name !== undefined) { event.preventDefault(); persist(); }
  }, { signal });
  load();
  return () => controller.abort();
}

let unmountCurrent = null;

export function unmountFileActionsSettings() {
  unmountCurrent?.();
  unmountCurrent = null;
}

export function mountFileActionsSettings() {
  unmountFileActionsSettings();
  const slot = document.getElementById('file-actions-card');
  if (!slot) return;
  const controller = new AbortController();
  const cleanup = mountSettings(slot, {
    signal: controller.signal,
    read: () => requestFileActions({ signal: controller.signal }),
    save: data => requestFileActions({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
      signal: controller.signal,
    }),
    presets: fileActionPresets,
  });
  unmountCurrent = () => {
    cleanup();
    controller.abort();
  };
}
