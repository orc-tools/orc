// Focus mode: a quiet view of a run's chat and pull request. It paints Basics
// in the saved Basics accent, folds the sidebar to its strip and trims the run
// header (run-header.css). It belongs to this browser, as the sidebar's fold
// does, and saves neither the theme nor the fold, so leaving it brings both
// back. The boot script in index.html paints it before first paint.

import { announce } from './dom-text.js';
import { holdFunMode, previewBasicsAccent, savedBasicsAccent } from './fun-modes.js';

const FOCUS_KEY = 'orcFocusMode';
const FOCUS_THEME = 'basics';
const root = document.documentElement;

export const focusModeOn = () => root.hasAttribute('data-focus-mode');

function paintFocusMode(on) {
  root.toggleAttribute('data-focus-mode', on);
  if (on) previewBasicsAccent(savedBasicsAccent());
  holdFunMode('focus', on ? FOCUS_THEME : null);
  document.dispatchEvent(new CustomEvent('orc:focus-mode', { detail: { on } }));
}

export function setFocusMode(on) {
  on = Boolean(on);
  try {
    if (on) localStorage.setItem(FOCUS_KEY, '1');
    else localStorage.removeItem(FOCUS_KEY);
  } catch {}
  if (on === focusModeOn()) return;
  paintFocusMode(on);
  announce(on ? 'Focus mode on' : 'Focus mode off');
}

// The boot script set the attribute; hold the theme so nothing repaints over it.
if (focusModeOn()) holdFunMode('focus', FOCUS_THEME);
document.getElementById('focus-mode-exit')?.addEventListener('click', () => setFocusMode(false));
window.addEventListener('storage', event => {
  if (event.key === FOCUS_KEY) {
    const on = event.newValue === '1';
    if (on !== focusModeOn()) paintFocusMode(on);
  }
});
