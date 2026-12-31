// Tabs beside Chat and QA. Built-in tabs live for the page's lifetime. A
// package can add or remove a tab after a run is drawn, so draw it again.
import { reflectRunChange } from './panel-navigation.js';

const contributions = new Map();
let mounted = null;

// Draws the open run again if a tab was added or removed, and only the badges
// when those are all that changed.
export const mainTabsChanged = () => window.dispatchEvent(new Event('orc-main-tabs-changed'));

export function registerMainTab(plugin, { id, label, icon, badge, when, opens, mount }, signal) {
  if (signal?.aborted) return;
  const key = `__${plugin}-${id}__`;
  if (typeof id !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(id) || contributions.has(key)
      || typeof label !== 'string' || !label.trim() || typeof mount !== 'function'
      || [badge, when, opens].some(check => check != null && typeof check !== 'function')) throw new Error('Invalid or duplicate main tab');
  contributions.set(key, { key, label, icon, badge, when, opens, mount });
  signal?.addEventListener('abort', () => {
    if (mounted?.key === key) unmountMainTab();
    contributions.delete(key);
    mainTabsChanged();
  }, { once: true });
  mainTabsChanged();
}

function available(tab, run) {
  try { return !tab.when || Boolean(tab.when(run)); }
  catch (error) { console.warn('Could not check main tab', tab.key, error); return false; }
}

// A tab's `badge(run)` gives `{ count, says }`, a number after its name and that
// number in words, or null for none.
function badgeOf(tab, run) {
  try { return tab.badge?.(run) || null; }
  catch (error) { console.warn('Could not read main tab badge', tab.key, error); return null; }
}

export const mainTabsFor = run => [...contributions.values()].filter(tab => available(tab, run))
  .map(tab => ({ key: tab.key, label: tab.label, icon: tab.icon, badge: badgeOf(tab, run), plugin: true }));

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

// `open` gives the run on screen and the tabs drawn for it, and `paintBadges`
// takes those tabs with their new badges.
export function watchMainTabs(open, paintBadges) {
  window.addEventListener('orc-main-tabs-changed', () => {
    const { run, tabs } = open() || {};
    if (!run) return;
    const now = mainTabsFor(run);
    const keys = list => list.map(tab => tab.key).join();
    if (keys(tabs.filter(tab => tab.plugin)) !== keys(now)) reflectRunChange(run.id);
    else paintBadges(tabs.map(tab => now.find(({ key }) => key === tab.key) || tab));
  });
}
