// Home screen section visibility toggles. Defaults match the clean home
// layout: Suggested actions and Recently merged start on; Sticky notes and
// Reminders start off (upgrading users with those plugins enabled keep them
// on via ui-prefs.json).

export const HOME_PREF_SPECS = {
  homeSuggestedActions: { storageKey: 'orcHomeSuggestedActions', defaultValue: true },
  homeRecentlyMerged: { storageKey: 'orcHomeRecentlyMerged', defaultValue: true },
  homeStickyNotes: { storageKey: 'orcHomeStickyNotes', defaultValue: false },
  homeReminders: { storageKey: 'orcHomeReminders', defaultValue: false },
};

const STORAGE_TO_KEY = new Map(
  Object.entries(HOME_PREF_SPECS).map(([key, spec]) => [spec.storageKey, key]),
);
const HOME_PREFS_CHANGED = 'orc-home-prefs-changed';

export function homePref(key) {
  const spec = HOME_PREF_SPECS[key];
  if (!spec) return false;
  try {
    const raw = localStorage.getItem(spec.storageKey);
    if (raw === '1') return true;
    if (raw === '0') return false;
  } catch {}
  return spec.defaultValue;
}

export function setHomePref(key, enabled) {
  const spec = HOME_PREF_SPECS[key];
  if (!spec) return;
  const on = Boolean(enabled);
  const was = homePref(key);
  try {
    localStorage.setItem(spec.storageKey, on ? '1' : '0');
  } catch {}
  if (on !== was && typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(HOME_PREFS_CHANGED, { detail: { key, value: on } }));
  }
}

export function onHomePrefsChange(listener, { signal } = {}) {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
  window.addEventListener(HOME_PREFS_CHANGED, event => listener(event.detail?.key || null), { signal });
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('storage', event => {
    const key = STORAGE_TO_KEY.get(event.key);
    if (!key) return;
    window.dispatchEvent(new CustomEvent(HOME_PREFS_CHANGED, { detail: { key, value: homePref(key) } }));
  });
}
