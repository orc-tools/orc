// A package's tab for a run: in the run's own row, or with `beside` in the side
// panel next to Chat. The side panel loads on demand, so a package can register
// before it does.
import { draftInChat } from './panel-navigation.js';
import { registerMainTab } from './plugin-main-tabs.js';

const besides = new Map();
const changed = () => window.dispatchEvent(new Event('orc-run-tabs-changed'));

export function registerRunTab(plugin, { id, label, icon, when, mount, beside = false }, signal) {
  if (typeof mount !== 'function') throw new Error('Invalid run tab');
  if (beside) {
    registerBeside(plugin, { id, label, icon, when, mount }, signal);
    return;
  }
  registerMainTab(`panel-${plugin}`, { id, label, icon, when, async mount({ run, slot, signal }) {
    if (signal.aborted) return;
    slot.classList.add('plugin-run-panel');
    const draftChat = text => !signal.aborted && draftInChat(run, text);
    const dispose = await mount({ run, slot, signal, draftChat });
    if (typeof dispose !== 'function') return;
    if (signal.aborted) dispose();
    else signal.addEventListener('abort', dispose, { once: true });
  } }, signal);
}

function registerBeside(plugin, tab, signal) {
  if (signal.aborted) return;
  const view = `plugin-${plugin}_${tab.id}`;
  if (typeof tab.id !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(tab.id) || besides.has(view)
      || typeof tab.label !== 'string' || !tab.label.trim()
      || (tab.when != null && typeof tab.when !== 'function')) throw new Error('Invalid or duplicate run tab');
  besides.set(view, { ...tab, view });
  signal.addEventListener('abort', () => { besides.delete(view); changed(); }, { once: true });
  changed();
}

function available(tab, run) {
  try { return !!run && (!tab.when || !!tab.when(run)); }
  catch (error) { console.warn('Could not check run tab', tab.view, error); return false; }
}

function elements(tab) {
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'run-panel-tab-' + tab.view;
  button.dataset.view = tab.view;
  button.dataset.plugin = '';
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
  panel.setAttribute('role', 'tabpanel');
  panel.setAttribute('aria-labelledby', button.id);
  button.setAttribute('aria-controls', panel.id);
  document.getElementById('run-panel-tabs').append(button);
  document.getElementById('run-diff').append(panel);
  return { button, panel, tab };
}

/** The side panel's half: `sync` lists the tabs for a run, `show` mounts the one on screen. */
export function pluginSidePanels(draft) {
  const rows = new Map();
  let mounted = null;

  function sync(run) {
    for (const [view, row] of rows) {
      if (besides.get(view) === row.tab) continue;
      row.button.remove();
      row.panel.remove();
      rows.delete(view);
    }
    return [...besides.values()].flatMap(tab => {
      const shown = available(tab, run);
      if (shown && !rows.has(tab.view)) rows.set(tab.view, elements(tab));
      return rows.has(tab.view) ? [{ view: tab.view, label: tab.label, shown }] : [];
    });
  }

  function show(run, view) {
    const row = rows.get(view);
    if (row && mounted?.row === row && mounted.runId === run.id) return true;
    if (mounted) {
      mounted.controller.abort();
      mounted.row.panel.hidden = true;
      mounted.row.panel.replaceChildren();
      mounted = null;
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
    const draftChat = text => !signal.aborted && draft(run, text);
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
