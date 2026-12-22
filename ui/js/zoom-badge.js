// The badge Orc.app shows for a moment when you zoom: the size, − and +, and
// Reset. The app owns the size. It fires `orc-zoom` on the window in front
// after each change, and the buttons ask it for the next one, so the badge
// never shows in a browser, which has its own. The QA window shows it too.

import { speak } from './toast.js';

// Fires when the badge comes or goes, so the QA pane can make room for it.
export const ZOOM_BADGE_EVENT = 'orc:zoom-badge';
const ZOOM_BADGE_MS = 3000;
const ZOOM_BADGE_FADE_MS = 150;
const ZOOM_BADGE_RADIUS = 6;

// Its own styles, so it can move into an open dialog's shadow root. The page
// around it is scaled by --level, which the badge undoes to keep its size and
// place on screen: its buttons stay under the pointer while you press them.
const ZOOM_BADGE_HTML = `<style>
  :host { position: fixed; z-index: 1100; inset: calc(60px / var(--level)) calc(16px / var(--level)) auto auto;
    display: flex; box-sizing: border-box; height: 32px; margin: 0; padding: 0; overflow: hidden;
    transform: scale(calc(1 / var(--level))); transform-origin: top right; transition: opacity ${ZOOM_BADGE_FADE_MS}ms ease-out;
    border: 1px solid var(--control-border, var(--border)); border-radius: ${ZOOM_BADGE_RADIUS}px;
    background: var(--panel); box-shadow: var(--float-shadow); color: var(--text);
    font-family: var(--orc-font-sans, system-ui, sans-serif); user-select: none; -webkit-user-select: none; }
  :host([hidden]) { display: none; }
  :host([data-leaving]) { opacity: 0; pointer-events: none; }
  button, span { display: grid; place-items: center; box-sizing: border-box; min-width: 32px; margin: 0; padding: 0 10px;
    border: 0; background: none; color: inherit; font: inherit; font-size: 15px; line-height: 1; }
  span { min-width: 56px; border-inline: 1px solid var(--border); color: var(--heading);
    font-size: 12px; font-weight: 600; font-variant-numeric: tabular-nums; }
  button { cursor: var(--orc-cursor-pointer, pointer); }
  [data-zoom="reset"] { border-left: 1px solid var(--border); font-size: 12px; }
  button:hover:not(:disabled) { background: var(--button-hover); color: var(--heading); }
  button:disabled { opacity: .45; cursor: default; }
  button:focus-visible { outline: 2px solid var(--focus); outline-offset: -2px; }
</style><button type="button" data-zoom="out" aria-label="Zoom out">−</button><span></span><button
  type="button" data-zoom="in" aria-label="Zoom in">+</button><button type="button" data-zoom="reset">Reset</button>`;

let zoomBadge = null;
let zoomBadgeTimer = 0;

const zoomBadgeHeld = () => zoomBadge.matches(':hover, :focus-within');

function createZoomBadge() {
  const badge = document.createElement('div');
  badge.id = 'zoom-badge';
  badge.hidden = true;
  // The top layer puts it above menus and dialogs, where WebKit has popovers.
  badge.setAttribute('popover', 'manual');
  badge.setAttribute('role', 'group');
  badge.setAttribute('aria-label', 'Zoom');
  badge.attachShadow({ mode: 'open' }).innerHTML = ZOOM_BADGE_HTML;
  badge.shadowRoot.addEventListener('click', event => {
    const action = event.target.closest('button')?.dataset.zoom;
    if (action) window.webkit?.messageHandlers?.orcZoom?.postMessage({ action });
  });
  badge.addEventListener('pointerleave', waitToHideZoomBadge);
  badge.addEventListener('focusout', waitToHideZoomBadge);
  return badge;
}

// A modal dialog turns off everything outside it, so the badge joins the one
// that holds the keyboard. An <orc-dialog> slots its contents into its dialog.
function zoomBadgeHome() {
  let node = document.activeElement;
  while (node?.shadowRoot?.activeElement) node = node.shadowRoot.activeElement;
  for (; node; node = node.assignedSlot || node.parentNode || node.host) {
    if (node !== zoomBadge && node.matches?.('dialog[open]')) return node;
  }
  return document.body;
}

function showZoomBadge({ level, canZoomIn, canZoomOut }) {
  zoomBadge ||= createZoomBadge();
  const home = zoomBadgeHome();
  if (zoomBadge.parentNode !== home) home.append(zoomBadge);
  zoomBadge.style.setProperty('--level', level);
  delete zoomBadge.dataset.leaving;
  zoomBadge.hidden = false;
  if (zoomBadge.showPopover && !zoomBadge.matches(':popover-open')) zoomBadge.showPopover();
  const percent = `${Math.round(level * 100)}%`;
  const root = zoomBadge.shadowRoot;
  root.querySelector('span').textContent = percent;
  const usable = { out: canZoomOut, in: canZoomIn, reset: level !== 1 };
  const focused = root.activeElement;
  for (const button of root.querySelectorAll('button')) button.disabled = !usable[button.dataset.zoom];
  // The keyboard keeps its place when the button it pressed runs out.
  if (focused?.disabled) root.querySelector('button:enabled')?.focus();
  speak(`Zoom ${percent}`);
  window.dispatchEvent(new Event(ZOOM_BADGE_EVENT));
  waitToHideZoomBadge();
}

function waitToHideZoomBadge() {
  clearTimeout(zoomBadgeTimer);
  zoomBadgeTimer = setTimeout(() => {
    if (zoomBadgeHeld()) return;
    zoomBadge.dataset.leaving = '';
    const still = document.documentElement.hasAttribute('data-animations-off') || matchMedia('(prefers-reduced-motion: reduce)').matches;
    zoomBadgeTimer = setTimeout(hideZoomBadge, still ? 0 : ZOOM_BADGE_FADE_MS);
  }, ZOOM_BADGE_MS);
}

function hideZoomBadge() {
  if (zoomBadge.hidePopover && zoomBadge.matches(':popover-open')) zoomBadge.hidePopover();
  zoomBadge.hidden = true;
  window.dispatchEvent(new Event(ZOOM_BADGE_EVENT));
}

// Where the badge is, in the page's CSS px, or null while it is hidden.
export function zoomBadgeCutout() {
  if (!zoomBadge?.isConnected || zoomBadge.hidden) return null;
  const { x, y, width, height } = zoomBadge.getBoundingClientRect();
  if (!width || !height) return null;
  return { x, y, width, height, radius: ZOOM_BADGE_RADIUS * height / zoomBadge.offsetHeight };
}

window.addEventListener('orc-zoom', event => {
  if (event.detail?.level > 0) showZoomBadge(event.detail);
});
