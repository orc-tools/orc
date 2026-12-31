// What floats over the QA browser. Orc.app draws that browser above Orc's page,
// so no z-index lifts anything over it: the app cuts a hole in the browser for
// each rectangle listed here (`syncCutouts` in qa-greg.js). A control that can
// float anywhere in the window lists itself with `overBrowser`.

const floats = new Set();
const CHANGED = 'orc:over-browser';
// Frames a rectangle keeps still before it counts as having arrived, so one
// that starts to glide a frame or two late is still followed.
const STILL_FRAMES = 6;

// `rects` returns the float's rectangles now, in the page's CSS px. Call what
// this returns whenever the float comes, goes or starts to move.
export function overBrowser(rects) {
  floats.add(rects);
  return () => window.dispatchEvent(new Event(CHANGED));
}

export const rectsOverBrowser = () => [...floats].flatMap(rects => rects());

// An element's rectangle for `overBrowser`, inside `clip` when it scrolls in
// one, or none while it is not drawn.
export function floatRect(el, radius, clip = null) {
  const { left, right, top, bottom } = el.getBoundingClientRect();
  const from = Math.max(top, clip?.top ?? top), to = Math.min(bottom, clip?.bottom ?? bottom);
  return right > left && to > from ? [{ x: left, y: from, width: right - left, height: to - from, radius }] : [];
}

// Calls `sync` on each change, then every frame until the floats keep still.
export function watchOverBrowser(sync, { signal }) {
  let frame = 0, last = '', still = 0;
  const follow = () => {
    sync();
    const now = JSON.stringify(rectsOverBrowser());
    still = now === last ? still + 1 : 0;
    last = now;
    frame = still < STILL_FRAMES ? requestAnimationFrame(follow) : 0;
  };
  window.addEventListener(CHANGED, () => {
    still = 0;
    if (!frame) follow();
  }, { signal });
  signal.addEventListener('abort', () => cancelAnimationFrame(frame));
}
