// The side panel loads on demand. A package can register before it does.
const contributions = new Map();
const changed = () => window.dispatchEvent(new Event('orc-run-tabs-changed'));

export function registerRunTab(plugin, { id, label, icon, when, mount }, signal) {
  if (signal.aborted) return;
  const view = `plugin-${plugin}_${id}`;
  if (typeof id !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(id) || contributions.has(view)
      || typeof label !== 'string' || !label.trim() || typeof mount !== 'function'
      || (when != null && typeof when !== 'function')) throw new Error('Invalid or duplicate run tab');
  contributions.set(view, { view, label, icon, when, mount });
  signal.addEventListener('abort', () => { contributions.delete(view); changed(); }, { once: true });
  changed();
}

function available(tab, run) {
  try { return !!run && (!tab.when || !!tab.when(run)); }
  catch (error) { console.warn('Could not check run tab', tab.view, error); return false; }
}

function elements(tab, before) {
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'run-panel-tab-' + tab.view;
  button.dataset.view = tab.view;
  button.setAttribute('role', 'tab');
  button.setAttribute('aria-selected', 'false');
  button.tabIndex = -1;
  if (tab.icon instanceof SVGElement) {
    const icon = tab.icon.cloneNode(true);
    icon.setAttribute('aria-hidden', 'true');
    button.append(icon);
  }
  button.append(tab.label);
  const panel = document.createElement('div');
  panel.id = 'run-panel-' + tab.view;
  panel.className = 'run-panel-view plugin-run-panel';
  panel.hidden = true;
  panel.tabIndex = 0;
  panel.setAttribute('role', 'tabpanel');
  panel.setAttribute('aria-labelledby', button.id);
  button.setAttribute('aria-controls', panel.id);
  before.before(button);
  document.getElementById('run-panel-pr').after(panel);
  return { button, panel, tab };
}

export function pluginRunPanels(draft) {
  const rows = new Map();
  let mounted = null;
  function sync(run) {
    for (const [view, row] of rows) {
      if (contributions.get(view) === row.tab) continue;
      row.button.remove();
      row.panel.remove();
      rows.delete(view);
    }
    return [...contributions.values()].map(tab => {
      if (!rows.has(tab.view)) rows.set(tab.view, elements(tab, document.getElementById('run-panel-tab-answer')));
      return { view: tab.view, label: tab.label, shown: available(tab, run) };
    });
  }

  function show(run, view) {
    const row = rows.get(view);
    if (!mounted && !row) return false;
    if (row && mounted?.row === row && mounted.runId === run.id) return true;
    if (mounted) {
      const old = mounted;
      mounted = null;
      old.controller.abort();
      old.row.panel.hidden = true;
      old.row.panel.replaceChildren();
    }
    if (!row) return false;
    const { panel, tab } = row;
    const controller = new AbortController();
    const { signal } = controller;
    mounted = { row, controller, runId: run.id };
    // A late response may only write into this mount's detached slot.
    const slot = document.createElement('div');
    panel.replaceChildren(slot);
    panel.hidden = false;
    panel.scrollTop = 0;
    const draftChat = text => !signal.aborted && draft(run.id, text);
    Promise.resolve().then(() => {
      if (!signal.aborted) return tab.mount({ run, slot, signal, draftChat });
    }).then(dispose => {
      if (typeof dispose !== 'function') return;
      if (signal.aborted) dispose();
      else signal.addEventListener('abort', dispose, { once: true });
    }).catch(error => {
      if (signal.aborted) return;
      console.warn('Could not open run tab', view, error);
      slot.setAttribute('role', 'alert');
      slot.textContent = `Could not open ${tab.label}. Switch tabs and try again.`;
    });
    return true;
  }
  return { sync, show };
}
