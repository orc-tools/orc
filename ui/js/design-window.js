// The Design tab takes the whole window, as the QA browser does. Orc's icon rail
// stays, and the rest of the run waits under it until you go back: qa-window.css
// and design-tab.css do that by `data-design-open`. Loaded with Orc, so it knows
// which tab Design was opened from.
export const DESIGN_TAB = '__figma-design__';

const root = document.documentElement;
const partsOf = url => new URL(url).hash.slice(1).split('/');
let openedFrom = '';

window.addEventListener('hashchange', ({ oldURL, newURL }) => {
  const [old, now] = [oldURL, newURL].map(partsOf);
  if (now[1] === DESIGN_TAB && old[1] !== DESIGN_TAB) openedFrom = old[0] === now[0] && old[1] ? old.join('/') : '';
});

export const coverRun = on => root.toggleAttribute('data-design-open', on);

// Back to the run, on the tab it was on, with the keyboard on Design's own.
// False when Design does not cover the run.
export function leaveDesign() {
  if (!root.hasAttribute('data-design-open')) return false;
  window.addEventListener('hashchange', () => requestAnimationFrame(() =>
    document.querySelector(`#tabs [data-key="${DESIGN_TAB}"]`)?.focus({ preventScroll: true })), { once: true });
  location.hash = openedFrom || partsOf(location.href)[0];
  return true;
}
