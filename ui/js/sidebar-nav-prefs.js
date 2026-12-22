// Browser-local preferences for the sidebar navigation rail/footer:
// position ('left' default | 'bottom'), text labels ('0' default | '1'),
// and hidden destination IDs.

export const NAV_POSITION_KEY = 'orcSidebarNavPosition';
export const NAV_LABELS_KEY = 'orcSidebarNavLabels';
export const NAV_HIDDEN_KEY = 'orcSidebarNavHidden';
export const NAV_PREFS_CHANGED = 'orc:nav-prefs-change';

export const PINNED_NAV_IDS = new Set(['runs-btn', 'settings-btn']);
export const UTILITY_NAV_IDS = new Set(['stay-awake', 'settings-btn']);

const readStorage = key => {
  try { return localStorage.getItem(key); } catch { return null; }
};

const writeStorage = (key, value) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {}
};

export function navPosition() {
  return readStorage(NAV_POSITION_KEY) === 'bottom' ? 'bottom' : 'left';
}

export function navLabelsOn() {
  return readStorage(NAV_LABELS_KEY) === '1';
}

export function hiddenNavIds() {
  const raw = readStorage(NAV_HIDDEN_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.filter(id => typeof id === 'string' && id && !PINNED_NAV_IDS.has(id)))];
  } catch {
    return [];
  }
}

export function applyNavAttrs() {
  if (typeof document === 'undefined' || !document.documentElement) return;
  const root = document.documentElement;
  root.setAttribute('data-nav-position', navPosition());
  root.setAttribute('data-nav-labels', navLabelsOn() ? 'on' : 'off');
}

function notifyNavPrefsChanged(detail = {}) {
  applyNavAttrs();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(NAV_PREFS_CHANGED, { detail }));
  }
}

export function setNavPosition(position) {
  const next = position === 'bottom' ? 'bottom' : 'left';
  if (next === 'left') writeStorage(NAV_POSITION_KEY, null);
  else writeStorage(NAV_POSITION_KEY, 'bottom');
  notifyNavPrefsChanged({ position: next });
  return next;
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

export function resetNavHidden() {
  setHiddenNavIds([]);
}

export function onNavPrefsChange(listener, { signal } = {}) {
  if (typeof window === 'undefined') return;
  window.addEventListener(NAV_PREFS_CHANGED, listener, { signal });
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', event => {
    if ([NAV_POSITION_KEY, NAV_LABELS_KEY, NAV_HIDDEN_KEY, null].includes(event.key)) {
      notifyNavPrefsChanged({ external: true });
    }
  });
}

applyNavAttrs();
