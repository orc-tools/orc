// Tabs beside Chat and QA. Built-in tabs live for the page's lifetime. A
// package can add or remove a tab after a run is drawn, so draw it again.
import { reflectRunChange } from './panel-navigation.js';

const contributions = new Map();
let mounted = null;

const changed = () => window.dispatchEvent(new Event('orc-main-tabs-changed'));

export function registerMainTab(plugin, { id, label, icon, when, opens, mount }, signal) {
  if (signal?.aborted) return;
  const key = `__${plugin}-${id}__`;
  if (typeof id !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(id) || contributions.has(key)
      || typeof label !== 'string' || !label.trim() || typeof mount !== 'function'
      || [when, opens].some(check => check != null && typeof check !== 'function')) throw new Error('Invalid or duplicate main tab');
  contributions.set(key, { key, label, icon, when, opens, mount });
  signal?.addEventListener('abort', () => {
    if (mounted?.key === key) unmountMainTab();
    contributions.delete(key);
    changed();
  }, { once: true });
  changed();
}

function available(tab, run) {
  try { return !tab.when || Boolean(tab.when(run)); }
  catch (error) { console.warn('Could not check main tab', tab.key, error); return false; }
}

export const mainTabsFor = run => [...contributions.values()].filter(tab => available(tab, run))
  .map(({ key, label, icon }) => ({ key, label, icon, plugin: true }));

// The tab a run opens on in place of Chat or its plan, for a package that
// says one of its runs does.
export function openingMainTab(run) {
  if (!run) return null;
  for (const tab of contributions.values()) {
    try { if (tab.opens?.(run) && available(tab, run)) return tab.key; }
    catch (error) { console.warn('Could not check main tab', tab.key, error); }
  }
  return null;
}

export const isMainTab = key => contributions.has(key);

export function unmountMainTab() {
  const old = mounted;
  mounted = null;
  old?.controller.abort();
}

export function mountMainTab(run, key, container, tab = contributions.get(key)) {
  unmountMainTab();
  const controller = new AbortController();
  const slot = document.createElement('div');
  slot.className = tab.className || 'plugin-main-tab';
  const mine = mounted = { key, runId: run.id, controller, slot, run, update: null };
  container.replaceChildren(slot);
  Promise.resolve().then(() => {
    if (!controller.signal.aborted) return tab.mount({ run, slot, signal: controller.signal });
  }).then(view => {
    if (controller.signal.aborted) return;
    mine.update = view?.update || null;
    // The run may have moved on while the package loaded.
    if (mine.run !== run) mine.update?.(mine.run);
  }).catch(error => {
    if (controller.signal.aborted) return;
    console.warn('Could not open main tab', key, error);
    slot.setAttribute('role', 'alert');
    slot.textContent = `Could not open ${tab.label}. Switch tabs and try again.`;
  });
}

// Whether the tab was already up for this run, and so took the change in place.
export function updateMainTab(run, key) {
  if (mounted?.key !== key || mounted.runId !== run.id || !mounted.slot.isConnected) return false;
  mounted.run = run;
  mounted.update?.(run);
  return true;
}

// `open` gives the run on screen and the tabs drawn for it.
export function watchMainTabs(open) {
  window.addEventListener('orc-main-tabs-changed', () => {
    const { run, tabs } = open() || {};
    if (!run) return;
    const drawn = tabs.filter(tab => tab.plugin).map(tab => tab.key);
    if (String(drawn) !== String(mainTabsFor(run).map(tab => tab.key))) reflectRunChange(run.id);
  });
}
