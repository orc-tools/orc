// What a jump does once it lands: the outline that names its target and fades
// (`[data-settings-spotlight]` in ui/settings.css), and keeping the target in
// view while the page around it is still filling in. Settings and Run settings
// both jump this way.

const SPOTLIGHT_MS = 1800;
const HOLD_MS = 3000;
let spotlight = null;
let spotlightTimer = 0;
let hold = null;

export const spotlitNode = () => spotlight;

export function clearSpotlight() {
  clearTimeout(spotlightTimer);
  spotlight?.removeAttribute('data-settings-spotlight');
  spotlight = null;
}

// `stay` keeps the outline until clearSpotlight.
export function showSpotlight(target, { stay = false } = {}) {
  if (!target) return;
  clearSpotlight();
  target.setAttribute('data-settings-spotlight', stay ? 'stay' : '');
  spotlight = target;
  if (!stay) spotlightTimer = setTimeout(clearSpotlight, SPOTLIGHT_MS);
}

export const isHeld = target => !!hold && hold.target === target;

export function releaseHold() {
  if (!hold) return;
  hold.observer.disconnect();
  hold.listeners.abort();
  clearTimeout(hold.timer);
  hold = null;
}

// Puts `target` back with `place` when content arriving in `watch` moves it,
// for a few seconds or until the reader uses the page.
export function holdInView(target, { scroller, watch, place }) {
  releaseHold();
  if (typeof ResizeObserver !== 'function' || !scroller) return;
  let lastTop = target.getBoundingClientRect().top;
  const listeners = new AbortController();
  const observer = new ResizeObserver(() => {
    if (!target.isConnected || scroller.hidden) return releaseHold();
    const view = scroller.getBoundingClientRect();
    const rect = target.getBoundingClientRect();
    if (rect.top < view.top + 16
      || (rect.height <= view.height - 32 && rect.bottom > view.bottom - 16)
      || Math.abs(rect.top - lastTop) > 48) {
      place(target);
      lastTop = target.getBoundingClientRect().top;
    }
  });
  for (const node of watch) observer.observe(node);
  for (const type of ['wheel', 'touchmove', 'pointerdown', 'keydown']) {
    scroller.addEventListener(type, releaseHold, { signal: listeners.signal, passive: true });
  }
  hold = { target, observer, listeners, timer: setTimeout(releaseHold, HOLD_MS) };
}
