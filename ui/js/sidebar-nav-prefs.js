// Browser-local preferences for the sidebar navigation rail: text labels
// ('0' default | '1') and hidden destination IDs.

export const NAV_LABELS_KEY = 'orcSidebarNavLabels';
export const NAV_HIDDEN_KEY = 'orcSidebarNavHidden';
export const NAV_PLUGINS_KEY = 'orcSidebarNavPlugins';
export const NAV_PREFS_CHANGED = 'orc:nav-prefs-change';

export const PINNED_NAV_IDS = new Set(['runs-btn', 'settings-btn']);
export const UTILITY_NAV_IDS = new Set(['stay-awake', 'settings-btn']);

// Orc's own destinations, in the order a new sidebar starts with. What the
// user pins follows Vaults, and any other plugin's button joins at the end.
export const DEFAULT_NAV_ORDER = [
  'runs-btn', 'qa-browser-btn', 'settings-btn', 'stats-btn', 'evals-btn', 'calendar-btn', 'vaults-btn',
  'prs-btn', 'postgres-btn', 'run-gallery-btn', 'automations-btn',
  'datadog-btn', 'feedback-btn', 'mcp-client-btn', 'stay-awake',
];

const readStorage = key => {
  try { return localStorage.getItem(key); } catch { return null; }
};

const writeStorage = (key, value) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {}
};

export function navLabelsOn() {
  return readStorage(NAV_LABELS_KEY) === '1';
}

function readIds(key) {
  try {
    const parsed = JSON.parse(readStorage(key) || '[]');
    return Array.isArray(parsed) ? [...new Set(parsed.filter(id => typeof id === 'string' && id))] : [];
  } catch {
    return [];
  }
}

export const hiddenNavIds = () => readIds(NAV_HIDDEN_KEY).filter(id => !PINNED_NAV_IDS.has(id));

/** The sidebar button of a plugin that brings none of its own, while the user keeps it there. */
export const pluginButtonId = id => `plugin-btn-${id}`;

/** The plugins that bring no button of their own and the user put in the sidebar. */
export const pinnedPluginIds = () => readIds(NAV_PLUGINS_KEY);
export function setPluginPinned(id, on) {
  const rest = pinnedPluginIds().filter(other => other !== id);
  const next = on ? [...rest, id] : rest;
  writeStorage(NAV_PLUGINS_KEY, next.length ? JSON.stringify(next) : null);
  notifyNavPrefsChanged({ plugins: next });
}

export function applyNavAttrs() {
  if (typeof document === 'undefined' || !document.documentElement) return;
  const root = document.documentElement;
  // Themes style the rail through this hook.
  root.setAttribute('data-nav-position', 'left');
  root.setAttribute('data-nav-labels', navLabelsOn() ? 'on' : 'off');
}

function notifyNavPrefsChanged(detail = {}) {
  applyNavAttrs();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(NAV_PREFS_CHANGED, { detail }));
  }
}

export function setNavLabelsOn(enabled) {
  const on = Boolean(enabled);
  if (on) writeStorage(NAV_LABELS_KEY, '1');
  else writeStorage(NAV_LABELS_KEY, null);
  notifyNavPrefsChanged({ labels: on });
  return on;
}

export function setHiddenNavIds(ids) {
  const clean = [...new Set((ids || []).filter(id => typeof id === 'string' && id && !PINNED_NAV_IDS.has(id)))];
  if (clean.length) writeStorage(NAV_HIDDEN_KEY, JSON.stringify(clean));
  else writeStorage(NAV_HIDDEN_KEY, null);
  notifyNavPrefsChanged({ hidden: clean });
  return clean;
}

export function hideNavItem(id) {
  if (!id || PINNED_NAV_IDS.has(id)) return false;
  const current = hiddenNavIds();
  if (current.includes(id)) return false;
  setHiddenNavIds([...current, id]);
  return true;
}

export function showNavItem(id) {
  if (!id) return false;
  const current = hiddenNavIds();
  if (!current.includes(id)) return false;
  setHiddenNavIds(current.filter(item => item !== id));
  return true;
}

export function onNavPrefsChange(listener, { signal } = {}) {
  if (typeof window === 'undefined') return;
  window.addEventListener(NAV_PREFS_CHANGED, listener, { signal });
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', event => {
    if ([NAV_LABELS_KEY, NAV_HIDDEN_KEY, NAV_PLUGINS_KEY, null].includes(event.key)) {
      notifyNavPrefsChanged({ external: true });
    }
  });
}

applyNavAttrs();
