// Settings → Appearance → Motion & visuals. data-animations-off on <html> is
// the whole switch: shell-base.css stills every CSS animation and
// transition from it. Scripted effects that follow both preferences use
// reducedMotion(). The choice is this
// browser's, like the system setting it stands beside; index.html's pre-paint
// script restores the attribute before first paint. A browser that has not
// chosen starts from the installer's Animations answer, ORC_HOST_ANIMATIONS_OFF,
// so turning them back on under that answer saves '0' rather than nothing.

export const ANIMATIONS_OFF_KEY = 'orcAnimationsOff';
const MOTION_CHANGED = 'orc-motion-changed';

const systemReduced = matchMedia('(prefers-reduced-motion: reduce)');
const hostAnimationsOff = () => window.ORC_HOST_ANIMATIONS_OFF === true;

export const animationsOff = () => document.documentElement.hasAttribute('data-animations-off');

// A page without index.html's pre-paint script, such as the Ship page opened on
// its own, still follows this browser's choice.
try {
  if (!animationsOff() && localStorage.getItem(ANIMATIONS_OFF_KEY) === '1') document.documentElement.setAttribute('data-animations-off', '');
} catch {}

export const systemReducedMotion = () => systemReduced.matches;

export const reducedMotion = () => animationsOff() || systemReducedMotion();

// A reorder by drag: where each item stood before a move, and the glide that
// takes each one that moved from there to its new place. Used by Orchestrate's
// preset tabs and the Vaults list, so both feel the same.
export const GLIDE = { duration: 180, easing: 'cubic-bezier(.2, .8, .2, 1)' };
export const placesOf = items => new Map([...items].map(item => [item, item.getBoundingClientRect()]));
export function glideFrom(item, was) {
  if (!was || reducedMotion()) return null;
  const now = item.getBoundingClientRect();
  const dx = was.left - now.left, dy = was.top - now.top;
  if (!dx && !dy) return null;
  item.getAnimations().forEach(animation => animation.cancel());
  return item.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], GLIDE);
}
// The glides it started, by item.
export function glideAll(before, skip = null) {
  const glides = new Map();
  for (const [item, was] of before) {
    const glide = item === skip ? null : glideFrom(item, was);
    if (glide) glides.set(item, glide);
  }
  return glides;
}

// Hide/Show sidebar and Maximize/Restore side panel move a pane edge in one
// quick ease-out, with no bounce, the same in either direction. The curve
// is gentler than the shell's usual quint so the move fills its 140 ms
// instead of landing in the first few frames.
export const PANE_MOTION = { duration: 140, easing: 'cubic-bezier(.3, .7, .4, 1)' };

// The sidebar's rows and headings, and where each stands, so the ones a draw
// moves can glide to their new places. A draw can replace a row, so rows go by
// id. `leaving` holds the ids that go elsewhere, such as to the Settled shelf.
const sidebarParts = () => [...document.querySelectorAll(
  '#run-sidebar .run[data-id], #run-sidebar .run-group-head[data-group], #run-sidebar .batch-head')];
const partKey = node => node.dataset.id || node;
export const sidebarTops = leaving => new Map(sidebarParts()
  .filter(node => !leaving.has(node.dataset.id))
  .map(node => [partKey(node), node.getBoundingClientRect().top]));
// Each glide adds to one still running, so a second row leaving never makes the
// rows below jump.
export const glideSidebar = (tops, timing) => sidebarParts()
  .map(node => [node, tops.get(partKey(node)) - node.getBoundingClientRect().top])
  .filter(([, shift]) => shift)
  .map(([node, shift]) => node.animate([{ transform: `translateY(${shift}px)` }, { transform: 'none' }],
    { easing: 'cubic-bezier(.2,.6,.2,1)', fill: 'backwards', composite: 'add', ...timing }));

export function onReducedMotionChange(listener, { signal } = {}) {
  systemReduced.addEventListener('change', listener, { signal });
  window.addEventListener(MOTION_CHANGED, listener, { signal });
}

function paintAnimationsOff(off) {
  if (off === animationsOff()) return;
  document.documentElement.toggleAttribute('data-animations-off', off);
  window.dispatchEvent(new Event(MOTION_CHANGED));
}

export function setAnimationsOff(off) {
  try {
    if (off) localStorage.setItem(ANIMATIONS_OFF_KEY, '1');
    else if (hostAnimationsOff()) localStorage.setItem(ANIMATIONS_OFF_KEY, '0');
    else localStorage.removeItem(ANIMATIONS_OFF_KEY);
  } catch {}
  paintAnimationsOff(off);
}

window.addEventListener('storage', event => {
  if (event.key === ANIMATIONS_OFF_KEY) paintAnimationsOff(event.newValue === '1' || (event.newValue === null && hostAnimationsOff()));
});

function syncPageHidden() {
  if (document.hidden) document.documentElement.setAttribute('data-page-hidden', '');
  else document.documentElement.removeAttribute('data-page-hidden');
}
syncPageHidden();
document.addEventListener?.('visibilitychange', syncPageHidden);
