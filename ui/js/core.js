// orc-ui: Shell primitives: DOM helpers, formatting, routing, and the run fetch loop.

import { createThemeController } from '../vendor/orc-ds.min.js';
import { availableThemes, paintedFunMode, wireFunModeHost } from './fun-modes.js';
import { renderThemeHtmlSlot } from './theme-components.js';
import { esc, announce } from './dom-text.js';
import { PANE_MOTION, reducedMotion } from './motion.js';
import { applyNavAttrs } from './sidebar-nav-prefs.js';
export { PANE_MOTION };
import { PHONE_MEDIA } from './layout-media.js';
import { shortcutHint } from './shortcuts.js';
import { showToast } from './toast.js';
import { resolvePrUrls } from './pr-badge.js';

// Check the address before the first poll and before any sidebar, tab or
// router listener reads it. A broken escape is a link error, not a lost server.
// Run artifact paths are literal filenames and can contain a bare percent sign.
function checkRouteEncoding() {
  const hash = window.location?.hash?.slice(1);
  if (!hash?.includes('%')) return;
  const head = hash.split('/', 1)[0];
  try {
    decodeURIComponent(/^(new|ready|run-gallery|themes|tickets|qa|factory-atlas)$/.test(head) ? hash : head);
  } catch {
    history.replaceState(history.state, '', '#new');
    showToast('Couldn’t read this link. Check the address and try again.');
  }
}
checkRouteEncoding();
window.addEventListener('popstate', checkRouteEncoding, true);
window.addEventListener('hashchange', checkRouteEncoding, true);

export function $(id) { return document.getElementById(id); }

export function keepRecent(map, key, value, max) {
  map.delete(key);
  map.set(key, value);
  while (map.size > max) map.delete(map.keys().next().value);
  return value;
}
export const syncArtifactTheme = frame => {
  if (!frame || !frame.contentWindow) return;
  frame.contentWindow.postMessage({
    type: 'orc-theme',
    theme: document.documentElement.dataset.theme || null,
    funMode: paintedFunMode(),
    basicsAccent: document.documentElement.dataset.basicsAccent,
    themes: availableThemes().map(({ id, required, base, css }) => ({ id, required, base, css })),
  }, location.origin);
};
// Theme control — the design system's controller owns mode, persistence and
// the resolved data-theme; <orc-theme-toggle> reads it off the document and
// renders its own icon and label. Its default storage key is already orcTheme,
// the one the head preflight reads before first paint, and it cycles
// system -> light -> dark in the order this shell always used.
const themeController = createThemeController({ document });
export let themeMode = themeController.mode;
// setThemeMode stays the shell's entry point: the command palette's theme tier
// jumps straight to a mode rather than cycling.
export function setThemeMode(mode) {
  if (['system', 'light', 'dark'].includes(mode)) themeController.setMode(mode);
}
// Paints a mode without saving it, so the palette can show one before it is
// picked. With no argument it puts the saved mode back.
export function previewThemeMode(mode = themeMode) {
  const resolved = mode === 'system'
    ? (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : mode;
  document.documentElement.dataset.theme = resolved;
  document.documentElement.style.setProperty('color-scheme', resolved);
  syncOpenArtifactThemes();
}
// Target the frame actually on screen — a double-buffered swap keeps its
// incoming frame hidden as a sibling until it is ready.
export function syncOpenArtifactThemes() {
  syncArtifactTheme($('content')?.querySelector(':scope > iframe:not([hidden])'));
  syncArtifactTheme($('run-review-report')?.querySelector('iframe'));
}
window.addEventListener('orc-theme-painted', syncOpenArtifactThemes);
let themeModeChanged = () => {};
export function onThemeModeChange(listener) { themeModeChanged = listener; }
// subscribe() calls back immediately with the current mode; that first call is
// the page loading, not a change, so it announces nothing.
let themeSettled = false;
themeController.subscribe(mode => {
  themeMode = mode;
  if (themeSettled) {
    // Renaming a focused control isn't reliably re-announced — say the new mode.
    announce(`Theme: ${mode}`);
    syncOpenArtifactThemes();
    themeModeChanged();
    window.dispatchEvent(new CustomEvent('orc:theme-mode', { detail: mode }));
  }
  themeSettled = true;
});
// no prefers-color-scheme listener needed: the controller watches the media
// query itself and repaints both documents through the subscription above.
export function moveTabIndicator(button, instant = false) {
  const tabList = $('tabs');
  const indicator = tabList && tabList.querySelector('.tab-indicator');
  if (!indicator || !button) return;
  indicator.classList.toggle('instant', instant);
  indicator.style.setProperty('--tab-indicator-x', `${button.offsetLeft}px`);
  indicator.style.setProperty('--tab-indicator-width', `${button.offsetWidth}px`);
  indicator.classList.add('visible');
  if (instant) requestAnimationFrame(() => indicator.classList.remove('instant'));
}
export function restoreTabIndicator(instant = false) {
  const tabList = $('tabs');
  if (!tabList) return;
  const target = tabList.querySelector('button:focus-visible') || tabList.querySelector('button.active');
  moveTabIndicator(target, instant);
}
function placeTabHoverIndicator(hover, button) {
  hover.style.setProperty('--tab-hover-x', `${button.offsetLeft}px`);
  hover.style.setProperty('--tab-hover-width', `${button.offsetWidth}px`);
}
export function moveTabHoverIndicator(button, instant = false) {
  const tabList = $('tabs');
  const hover = tabList && tabList.querySelector('.tab-hover-indicator');
  if (!hover || !button) return;
  if (button.classList.contains('active')) {
    hideTabHoverIndicator(instant);
    return;
  }
  const snap = instant || reducedMotion();
  if (snap) {
    hover.classList.add('instant');
    placeTabHoverIndicator(hover, button);
    hover.classList.add('visible');
    requestAnimationFrame(() => hover.classList.remove('instant'));
    return;
  }
  // When emerging from rest, start parked behind the active pill so the hover
  // pill glides out from it; when mid-tuck (opacity > 0), redirect smoothly.
  if (!hover.classList.contains('visible') && parseFloat(getComputedStyle(hover).opacity) === 0) {
    const active = tabList.querySelector('button.active');
    if (active) {
      hover.classList.add('instant');
      placeTabHoverIndicator(hover, active);
      void hover.offsetWidth;
      hover.classList.remove('instant');
    }
  }
  placeTabHoverIndicator(hover, button);
  hover.classList.add('visible');
}
export function hideTabHoverIndicator(instant = false) {
  const tabList = $('tabs');
  const hover = tabList && tabList.querySelector('.tab-hover-indicator');
  if (!hover) return;
  const active = tabList.querySelector('button.active');
  const snap = instant || reducedMotion();
  if (snap) {
    hover.classList.add('instant');
    hover.classList.remove('visible');
    if (active) placeTabHoverIndicator(hover, active);
    requestAnimationFrame(() => hover.classList.remove('instant'));
    return;
  }
  hover.classList.remove('visible');
  if (active) placeTabHoverIndicator(hover, active);
}
window.addEventListener('resize', () => {
  restoreTabIndicator(true);
  const tabList = $('tabs');
  const hover = tabList && tabList.querySelector('.tab-hover-indicator');
  if (!hover) return;
  const hovered = tabList.querySelector('button:not(.active):hover');
  if (hovered && hover.classList.contains('visible')) moveTabHoverIndicator(hovered, true);
  else if (!hover.classList.contains('visible')) hideTabHoverIndicator(true);
});
// One tab per pipeline step. The gate pages ARE their step's page: serve.py
// composes review.html from build-summary + ponytail + review + a11y +
// analytics, and qa-review.html from qa-review.mdx + qa-report — digest on
// top, each report collapsed below. So those sources get no tab of their own;
// they'd only duplicate what the step page already shows.
// ORDER is this object's key order — keep it pipeline order.
// review.html is the current name for the gate page; audit.html and
// build-review.html are its pre-rename names — kept so runs already on
// disk keep their tab. Only one of the three ever resolves per run.
export const LABELS = {
  'answer.md': 'Answer',
  'evals-report.md': 'Evals report',
  'clarification/clarification.html': 'Clarification',
  'plan.html': 'Plan',
  // A planning session's one page: rounds of questions, then Next steps
  // (skills/_shared/planning-session.md).
  'planning/planning.html': 'Planning',
  'review/recap.html': 'Review recap',
  'mvp/mvp.html': 'MVP',
  'review.html': 'Review', 'audit.html': 'Audit', 'build-review.html': 'Build',
  'build-summary.md': 'Build',
  'qa-review.html': 'QA',
  'recap/recap.html': 'Recap', 'present/present.html': 'Ship',
  'delivery-authority.json': 'Build proof',
  'verification-receipt.json': 'Verify', 'ship/ship.html': 'Ship',
  'docs/feature.md': 'Doc', 'pr-body.md': 'PR body',
  // The PR feedback round, after delivery: what each review comment asked for,
  // what changed, and the reply the user posts (skills/orc-pr).
  'pr-comments.html': 'PR comments',
};
export const TAB_LABELS = { ...LABELS };
// Decisions has no tab: it is an append-only audit trail, never gated and
// never versioned, so it is the Decisions row of Run settings.
// This list is both the loader's lookup order (decisions.jsonl first, then the
// markdown and pipe-delimited formats runs used to write) and the redirect
// list for links minted while it still had a tab. First match wins: a run
// writes exactly one of these.
export const DECISION_FILES = ['decisions.jsonl', 'decisions.md', 'decisions.log'];
export const ADR_RE = /^adrs\/([^/]+)\.md$/;
export function adrLabel(path) {
  const match = path.match(ADR_RE);
  if (!match) return 'ADR';
  const stem = match[1];
  const number = stem.match(/^(\d+)(?:[-_]|$)/);
  if (number) return `ADR ${number[1]}`;
  const words = stem.replace(/[-_]+/g, ' ').trim();
  return words ? `ADR · ${words}` : 'ADR';
}
// Tabs are a whitelist: fixed artifacts need a LABELS entry; patterned artifact
// families need an explicit allowlist regex (ADR_RE / PR_BODY_RE). Working files
// phases leave behind (plan.mdx, build-progress.md, templates, …) never appear.
export const ORDER = Object.keys(LABELS);
export const CONTROL_KEY = '__control__';
// The Chat tab has no file behind it: it reads the run's agent transcript
// (ui/js/chat.js). It leads every run's strip that has a conversation.
export const CHAT_KEY = '__chat__';
export const CLARIFICATION_PAGE = 'clarification/clarification.html';
export const PLANNING_PAGE = 'planning/planning.html';
// Where focus goes when nothing in the run list can take it: the search field
// while it is open, else the button that opens it, so a fallback never throws
// search open.
export const searchControl = () => $($('search-wrap').hasAttribute('data-search-open') ? 'search' : 'search-open');
// Phosphor "gear" (regular weight) — the same markup the header's settings-btn
// carries, kept inline so the Run Control chip needs no DOM read at import.
// <orc-button> keeps its real <button> in a shadow root, and the host has
// neither tabindex nor delegatesFocus — so `autofocus` is skipped by the
// dialog's focusing steps and a plain host.focus() does nothing. Focus the
// inner control instead.
export function focusControl(el, options) {
  (el?.shadowRoot?.querySelector('[role="radio"][aria-checked="true"]')
    || el?.shadowRoot?.querySelector('button')
    || el)?.focus(options);
}

// A pencil, for buttons that edit something in place.
// A link that leaves Orc for another site, such as a pull request on GitHub.
export const EXTERNAL_ICON = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7"/><path d="M8 7h9v9"/></svg>';
export const MORE_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';
export const EDIT_ICON = '<svg width="13" height="13" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M227.31,73.37,182.63,28.68a16,16,0,0,0-22.63,0L36.69,152A15.86,15.86,0,0,0,32,163.31V208a16,16,0,0,0,16,16H92.69a15.86,15.86,0,0,0,11.31-4.69L227.31,96A16,16,0,0,0,227.31,73.37ZM92.69,208H48V163.31l88-88L180.69,120ZM192,108.68,147.31,64l24-24L216,84.68Z"/></svg>';
export const GEAR_ICON = '<svg width="16" height="16" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M128,82a46,46,0,1,0,46,46A46.06,46.06,0,0,0,128,82Zm0,80a34,34,0,1,1,34-34A34,34,0,0,1,128,162ZM214,130.84c.06-1.89.06-3.79,0-5.68L229.33,106a6,6,0,0,0,1.11-5.29A105.34,105.34,0,0,0,219.76,74.9a6,6,0,0,0-4.53-3l-24.45-2.71q-1.93-2.07-4-4l-2.72-24.46a6,6,0,0,0-3-4.53,105.65,105.65,0,0,0-25.77-10.66A6,6,0,0,0,150,26.68l-19.2,15.37c-1.89-.06-3.79-.06-5.68,0L106,26.67a6,6,0,0,0-5.29-1.11A105.34,105.34,0,0,0,74.9,36.24a6,6,0,0,0-3,4.53L69.23,65.22q-2.07,1.94-4,4L40.76,72a6,6,0,0,0-4.53,3,105.65,105.65,0,0,0-10.66,25.77A6,6,0,0,0,26.68,106l15.37,19.2c-.06,1.89-.06,3.79,0,5.68L26.67,150.05a6,6,0,0,0-1.11,5.29A105.34,105.34,0,0,0,36.24,181.1a6,6,0,0,0,4.53,3l24.45,2.71q1.94,2.07,4,4L72,215.24a6,6,0,0,0,3,4.53,105.65,105.65,0,0,0,25.77,10.66,6,6,0,0,0,5.29-1.11L125.16,214c1.89.06,3.79-.06,5.68,0l19.21,15.38a6,6,0,0,0,3.75,1.31,6.2,6.2,0,0,0,1.54-.2,105.34,105.34,0,0,0,25.76-10.68,6,6,0,0,0,3-4.53l2.71-24.45q2.07-1.93,4-4l24.46-2.72a6,6,0,0,0,4.53-3,105.49,105.49,0,0,0,10.66-25.77,6,6,0,0,0-1.11-5.29Zm-3.1,41.63-23.64,2.63a6,6,0,0,0-3.82,2,75.14,75.14,0,0,1-6.31,6.31,6,6,0,0,0-2,3.82l-2.63,23.63A94.28,94.28,0,0,1,155.14,218l-18.57-14.86a6,6,0,0,0-3.75-1.31h-.36a78.07,78.07,0,0,1-8.92,0,6,6,0,0,0-4.11,1.3L100.87,218a94.13,94.13,0,0,1-17.34-7.17L80.9,187.21a6,6,0,0,0-2-3.82,75.14,75.14,0,0,1-6.31-6.31,6,6,0,0,0-3.82-2l-23.63-2.63A94.28,94.28,0,0,1,38,155.14l14.86-18.57a6,6,0,0,0,1.3-4.11,78.07,78.07,0,0,1,0,8.92,6,6,0,0,0-1.3-4.11L38,100.87a94.13,94.13,0,0,1,7.17-17.34L68.79,80.9a6,6,0,0,0,3.82-2,75.14,75.14,0,0,1,6.31-6.31,6,6,0,0,0,2-3.82l2.63-23.63A94.28,94.28,0,0,1,100.86,38l18.57,14.86a6,6,0,0,0,4.11,1.3,78.07,78.07,0,0,1,8.92,0,6,6,0,0,0,4.11-1.3L155.13,38a94.13,94.13,0,0,1,17.34,7.17l2.63,23.64a6,6,0,0,0,2,3.82,75.14,75.14,0,0,1,6.31,6.31,6,6,0,0,0,3.82,2l23.63,2.63A94.28,94.28,0,0,1,218,100.86l-14.86,18.57a6,6,0,0,0-1.3,4.11,78.07,78.07,0,0,1,0,8.92,6,6,0,0,0,1.3,4.11L218,155.13A94.13,94.13,0,0,1,210.85,172.47Z"/></svg>';
export const SOURCE_LABELS = { linear: 'Linear', sentry: 'Sentry', notion: 'Notion', fork: 'Parent run', pr: 'PR', calendar: 'Calendar' };
// Phosphor "link" (regular weight, matches the GEAR_ICON convention
// of a single fill path) — the one visual cue that a header badge is a run
// link, not another kind of chip. The type label text (not color) is what
// distinguishes related/blocked-by/superseded-by.
const LINK_ICON = '<svg width="12" height="12" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M137.54,186.36a8,8,0,0,1,0,11.31l-9.94,10A56,56,0,0,1,48.38,128.4L72.5,104.28A56,56,0,0,1,149.31,102a8,8,0,1,1-10.64,12,40,40,0,0,0-54.85,1.63L59.7,139.72a40,40,0,0,0,56.58,56.58l9.94-9.95A8,8,0,0,1,137.54,186.36Zm70.08-138a56.08,56.08,0,0,0-79.22,0l-9.94,9.95a8,8,0,0,0,11.32,11.31l9.94-9.94a40,40,0,0,1,56.58,56.58L172.18,140.4A40,40,0,0,1,117.33,142,8,8,0,1,0,106.69,154a56,56,0,0,0,76.81-2.29l24.12-24.12A56.08,56.08,0,0,0,207.62,48.38Z"/></svg>';
// Stored type keys are kebab-case (persisted contract); UI labels render the
// spaced/human form. "Own" links use the label the linking run chose;
// "linkedBy" (derived inverse, computed server-side) reads from the other
// run's point of view.
export const LINK_TYPE_LABELS = { related: 'Related', 'blocked-by': 'Blocked by', 'superseded-by': 'Superseded' };
export const LINK_TYPE_INVERSE_LABELS = { related: 'Related', 'blocked-by': 'Blocks', 'superseded-by': 'Supersedes' };
// One badge per own link + one per derived inverse link. A target missing from
// the local `runs` list (deleted run) degrades to an inert muted <span> —
// the header must never break on a dangling link.
function linkBadgeHtml(type, targetId, labelMap) {
  const label = labelMap[type] || type;
  const target = runById(targetId);
  if (!target) {
    // Not focusable (nothing to navigate to) — the reason still needs to reach
    // screen-reader users, not just mouse hover, so it's sr-only text, not
    // only the title attribute.
    // the dead-link state is the static chip; the live one below is its link
    // form, so both badges come from the same component
    return `<orc-chip class="link-badge link-badge-muted" title="${esc(label)} — this run is no longer available">${LINK_ICON}${esc(label)}<span class="sr-only"> (run no longer available)</span></orc-chip>`;
  }
  const title = (target.meta || {}).title || target.id;
  // The accessible name is the slotted text, not an aria-label: the label would
  // sit on the host and never reach the <a> inside the shadow root, so the run
  // title rides along as sr-only text instead — the same announcement, on the
  // element that actually takes focus.
  return `<orc-chip class="link-badge" href="#${encodeURIComponent(targetId)}" title="${esc(label)}: ${esc(title)}">${LINK_ICON}${esc(label)}<span class="sr-only">: ${esc(title)}</span></orc-chip>`;
}
export function runLinkBadges(run) {
  const meta = run.meta || {};
  const own = Array.isArray(meta.links) ? meta.links : [];
  const inverse = Array.isArray(meta.linkedBy) ? meta.linkedBy : [];
  // A multi-repository run that split at Ship delivers through one child per
  // repository, so each child is one badge away.
  const split = Array.isArray(meta.splitChildren) ? meta.splitChildren : [];
  return [
    ...split.filter(c => c && c.runId && c.participantId).map(c => linkBadgeHtml(
      c.participantId, c.runId, { [c.participantId]: `${c.participantId} run` })),
    ...own.filter(l => l && l.runId && l.type).map(l => linkBadgeHtml(l.type, l.runId, LINK_TYPE_LABELS)),
    ...inverse.filter(l => l && l.runId && l.type).map(l => linkBadgeHtml(l.type, l.runId, LINK_TYPE_INVERSE_LABELS)),
  ];
}
export const IMG = /\.(png|jpe?g|gif|webp|svg)$/i;
export const VID = /\.webm$/i;
export let runs = [];

// The first part of a hash that names one of Orc's own pages. Any other is a
// run's id, or a page that belongs to a plugin.
export const PAGE_ROUTES = new Set([
  'new', 'new-theme', 'themes', 'qa', 'settings', 'changelog', 'servers', 'welcome', 'stats', 'gallery', 'tickets',
  'timings', 'instructions', 'ready', 'run-gallery',
]);
export function runById(id, list = runs) {
  if (!id) return null;
  if (list === runs) return runListIndex(list).byId.get(id) || null;
  return Array.isArray(list) ? list.find(run => run.id === id) || null : null;
}
// Until the first list arrives, an empty `runs` means "not loaded", not "none".
export let runsLoaded = false;
// Plugins read `runs` and redraw on `orc:runs`, which follows every change to it.
export const setRuns = value => {
  runs = value;
  invalidateRunListIndex(value);
  runsLoaded = true;
  globalThis.document?.dispatchEvent(new CustomEvent('orc:runs'));
};
export const RUN_MODE_LABEL = 'Run mode';
const QUEUE_MODE_LABEL = 'Queue mode';
export const POWER_MODES = [
  { value: 'standard', label: 'Standard', hint: 'Runs work side by side, up to each project’s limit.' },
  { value: 'low', label: QUEUE_MODE_LABEL, hint: 'Orc caps how many runs work at once, and takes them in sidebar order.' },
];
// Matches ui/power_mode.py: legacy `focused` reads as `low`, while legacy
// `high` or `highPower: true` migrates to `standard`.
export function powerModeOf(ui) {
  if (POWER_MODES.some(mode => mode.value === ui?.powerMode)) return ui.powerMode;
  return ui?.powerMode === 'focused' ? 'low' : 'standard';
}
// ui.powerMode as the last /api/runs reply named it.
export let powerMode = 'standard';
export const MAX_QUEUE_RUNS_AT_ONCE = 9;
export function queueRunsAtOnceOf(ui) {
  const value = ui?.queueRunsAtOnce;
  return Number.isInteger(value) && value >= 1 && value <= MAX_QUEUE_RUNS_AT_ONCE ? value : 1;
}
export let queueRunsAtOnce = 1;
const changeQueueWith = () => {
  const key = shortcutHint('command-palette');
  return `Change it in Settings${key ? ` or with ${key}` : ''}.`;
};
function syncFocusIndicator() {
  const indicator = $('focus-indicator');
  if (!indicator) return;
  indicator.hidden = powerMode !== 'low';
  if (powerMode !== 'low') return;
  if (queueRunsAtOnce > 1) {
    indicator.textContent = `Queue · ${queueRunsAtOnce}`;
    indicator.title = `Queue mode runs up to ${queueRunsAtOnce} runs at a time in sidebar priority order. ${changeQueueWith()}`;
  } else {
    indicator.textContent = 'Queue mode';
    indicator.title = 'Queue mode runs one run at a time in sidebar priority order. ' + changeQueueWith();
  }
}
export function setPowerMode(value) {
  const before = powerMode;
  powerMode = powerModeOf({ powerMode: value });
  // A 304 run list brings no `orc:runs`, yet its header can name a new mode.
  if (powerMode !== before) globalThis.document?.dispatchEvent(new CustomEvent('orc:power-mode'));
  syncFocusIndicator();
}
export function setQueueRunsAtOnce(value) {
  const count = Number(value);
  const next = Number.isInteger(count) && count >= 1 && count <= MAX_QUEUE_RUNS_AT_ONCE ? count : 1;
  const before = queueRunsAtOnce;
  queueRunsAtOnce = next;
  if (queueRunsAtOnce !== before) globalThis.document?.dispatchEvent(new CustomEvent('orc:power-mode'));
  syncFocusIndicator();
}
// ui.queueBuildsOnly: whether Queue mode queues only builds. On unless saved off.
export const queueBuildsOnlyOf = ui => ui?.queueBuildsOnly !== false;
export let queueBuildsOnly = true;
export function setQueueBuildsOnly(value) {
  const before = queueBuildsOnly;
  queueBuildsOnly = value;
  if (queueBuildsOnly !== before) globalThis.document?.dispatchEvent(new CustomEvent('orc:power-mode'));
}
// Whether Queue mode is on, so a build waits for its turn.
export const queueMode = () => powerMode === 'low';
// What the button that builds a plan says: what it opens, one run or one per
// step, each with its PR. `queue` is whether they wait for their turn, which
// Queue mode asks for unless the plan page's menu says otherwise.
export const startWorkLabel = (count = 1, queue = queueMode()) => {
  const verb = queue ? 'Queue' : 'Start';
  return count > 1 ? `${verb} ${count} runs · ${count} PRs` : `${verb} run`;
};
// Requested and rendered ownership deliberately differ while an async artifact
// is loading. Shell scroll events always belong to rendered content; the load
// identity prevents superseded work from painting or saving against a new route.
export let requestedArtifactKey = null;
export const setRequestedArtifactKey = value => { requestedArtifactKey = value; };
export let renderedArtifactKey = null;
export const setRenderedArtifactKey = value => { renderedArtifactKey = value; };
export let currentArtifactLoad = null;
export const setCurrentArtifactLoad = value => { currentArtifactLoad = value; };
export let artifactPageUnloading = false;
window.addEventListener('pagehide', () => { artifactPageUnloading = true; });
window.addEventListener('pageshow', () => { artifactPageUnloading = false; });
export let pendingArtifactFocus = null;
export const setPendingArtifactFocus = value => { pendingArtifactFocus = value; };
export let sidebarProjectOrder = [];
export const setSidebarProjectOrder = value => { sidebarProjectOrder = value; };
export let sidebarGroupBy = 'none';
export const setSidebarGroupByState = value => { sidebarGroupBy = value; };
export let lastSearchSignature = null;
export const setLastSearchSignature = value => { lastSearchSignature = value; };
export let lastActiveRunId = null;
export const setLastActiveRunId = value => { lastActiveRunId = value; };
export let focusRunDestination = false;
export const setFocusRunDestination = value => { focusRunDestination = value; };
export let collapsedGroups = {};
try {
  const saved = localStorage.getItem('orcSidebarGroupBy');
  if (['none', 'project', 'laptop'].includes(saved)) sidebarGroupBy = saved;
  const collapsed = JSON.parse(localStorage.getItem('orcSidebarCollapsedGroups') || '{}');
  if (collapsed && typeof collapsed === 'object' && !Array.isArray(collapsed)) collapsedGroups = collapsed;
} catch (e) {}

export { esc, announce } from './dom-text.js';

const SUBDOMAIN_LOCALHOST = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.localhost$/;

const HTML_ENTITIES = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&#x27;': "'",
};

function unescapeHtmlEntities(text) {
  return String(text ?? '').replace(/&[a-z0-9#]+;/gi, match => HTML_ENTITIES[match.toLowerCase()] ?? match);
}

function sameRawUrl(rawText, href) {
  const a = String(rawText || '').replace(/[ \t]*\r?\n[ \t]*/g, '').trim();
  const b = String(href || '').trim();
  if (!a || !b) return false;
  if (a === b) return true;
  try {
    return new URL(a).href === new URL(b).href;
  } catch {
    return false;
  }
}

function isLinkedView() {
  return Boolean(globalThis.ORC_LINK_VIEW || globalThis.ORC_INSTANCE?.linkView);
}

function remoteOrcOrigin() {
  const remote = Boolean(globalThis.ORC_INSTANCE?.remote);
  const linked = isLinkedView();
  if (!remote && !linked) return null;
  let tsOrigin = null;
  const httpsUrl = globalThis.ORC_INSTANCE?.httpsUrl;
  if (typeof httpsUrl === 'string' && /^https:\/\//i.test(httpsUrl)) {
    try { tsOrigin = new URL(httpsUrl).origin; } catch {}
  }
  const pageOrigin = typeof location !== 'undefined' ? (location.origin || null) : null;
  if (remote) {
    if (pageOrigin && /^https:\/\//i.test(pageOrigin)) return pageOrigin;
    return tsOrigin || pageOrigin;
  }
  return tsOrigin || pageOrigin;
}

export function isLoopbackHostname(hostname) {
  const host = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  return host === 'localhost' || host === '127.0.0.1' || host === '::1' || SUBDOMAIN_LOCALHOST.test(host);
}

function isLocalAddress(url) {
  if (!url || url.protocol !== 'http:') return false;
  const host = String(url.hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  return ['localhost', '127.0.0.1', '::1'].includes(host);
}

export function isLocalOrcUrl(url) {
  if (!isLocalAddress(url)) return false;
  const orcPort = Number(globalThis.ORC_INSTANCE?.port);
  if (!Number.isInteger(orcPort) || orcPort <= 0) return false;
  return Number(url.port || 80) === orcPort;
}

export function remoteLocalDisplayUrl(href) {
  const origin = remoteOrcOrigin();
  if (!origin || typeof href !== 'string' || !/^https?:\/\//i.test(href)) return null;
  try {
    const url = new URL(href);
    if (url.origin === origin || !isLocalOrcUrl(url)) return null;
    return new URL(url.pathname + url.search + url.hash, origin).href;
  } catch {
    return null;
  }
}

function rewriteLocalLinkLabel(href, text) {
  const displayUrl = remoteLocalDisplayUrl(href);
  if (!displayUrl) return text;
  const codeMatch = /^<code>([\s\S]*)<\/code>$/.exec(text);
  if (codeMatch) {
    if (!codeMatch[1].includes('<') && sameRawUrl(unescapeHtmlEntities(codeMatch[1]), href)) {
      return `<code>${esc(displayUrl)}</code>`;
    }
    return text;
  }
  if (!String(text).includes('<') && sameRawUrl(unescapeHtmlEntities(text), href)) {
    return esc(displayUrl);
  }
  return text;
}

function rewriteAnchorDisplayUrl(a, rawHref, displayUrl) {
  if (!displayUrl || !a || typeof a.textContent !== 'string') return;
  if (a.childNodes && a.childNodes.length === 1 && a.childNodes[0].nodeType === 1 && a.childNodes[0].tagName === 'CODE') {
    if (sameRawUrl(a.childNodes[0].textContent, rawHref)) a.childNodes[0].textContent = displayUrl;
    return;
  }
  if (!a.childNodes || [...a.childNodes].every(node => node.nodeType === 3)) {
    if (sameRawUrl(a.textContent, rawHref)) a.textContent = displayUrl;
  }
}

export function remoteLocalHref(href) {
  const orcOrigin = remoteOrcOrigin();
  if (!orcOrigin) return href;
  if (typeof href !== 'string' || !/^https?:\/\//i.test(href)) return href;
  try {
    const url = new URL(href);
    if (url.origin === location.origin || !isLoopbackHostname(url.hostname)) return href;
    if (isLocalOrcUrl(url)) {
      return url.pathname === '/' && url.hash ? url.hash : new URL(url.pathname + url.search + url.hash, orcOrigin).href;
    }
    if (!globalThis.ORC_INSTANCE?.remote || isLinkedView()) return href;
    const base = `${url.origin}${url.pathname}${url.search}`;
    return `/connect/open?url=${encodeURIComponent(base)}${url.hash}`;
  } catch {
    return href;
  }
}

// The shell supplies plugin routes without loading the plugin registry in core.
let pluginLink = () => false;
export function bindPluginLinks(matches) { pluginLink = matches; }

// Match run_relationships.valid_run_id. A valid id can lack a timestamp.
export function plainRunId(hash) {
  let id;
  try { id = decodeURIComponent(hash.slice(1).split('/')[0]); } catch { return null; }
  if (!/^[a-zA-Z0-9][\w.-]{0,120}$/.test(id)) return null;
  if (PAGE_ROUTES.has(id) || id === 'skills' || id === 'factory-atlas') return null;
  return id;
}

// Both the launcher and encoded sidebar links can name a computer. Decode
// only the run id, leaving the artifact path and its query untouched.
export function connectedRunRoute(hash) {
  const [head, ...rest] = hash.slice(1).split('/');
  let id;
  try { id = decodeURIComponent(head); } catch { return null; }
  const match = /^@([0-9a-f]{16}):([a-zA-Z0-9][\w.-]*)$/.exec(id);
  return match && { owner: match[1], hash: '#' + [match[2], ...rest].join('/') };
}

// A link back into this Orc (agents print "Open in Orc.app" links for external
// terminals) navigates in place rather than opening a second copy of the app.
export function inAppHash(href, { clicked = false } = {}) {
  try {
    const url = new URL(href);
    if (url.pathname !== '/' || !url.hash) return null;
    if (url.origin === location.origin || (remoteOrcOrigin() && isLocalOrcUrl(url))) return url.hash;
    if (url.search || url.username || url.password) return null;
    const local = isLocalAddress(url);
    const connect = /^https:\/\/mac-[a-f0-9]{32}\.orc\.tools$/.test(url.origin);
    if ((local || connect) && connectedRunRoute(url.hash)) return url.hash;
    if (!local || !plainRunId(url.hash)) return null;
    const here = isLocalOrcUrl(url);
    if (pluginLink(url.hash.slice(1), here, clicked)) return null;
    if (here) return url.hash;
    const owner = globalThis.ORC_INSTANCE?.linkedRunPorts?.[url.port];
    return owner ? '#@' + owner + ':' + url.hash.slice(1) : null;
  } catch (error) { return null; }
}
export function inAppLinkLabel(hash, text) {
  if (!hash) return text;
  const stripped = text.replace(/\s+in\s+Orc(?:\.app)?\s*$/i, '').trim();
  if (!stripped) return text;
  if (!/^Open$/i.test(stripped)) return stripped;
  return hash.endsWith('/answer.md') ? 'View answer' : 'Open run';
}
// `text` is HTML the caller has already escaped. Chat marks run destinations
// for a live preview only after the usual in-app URL and label rewrites.
export function linkHtml(href, text, { runLink } = {}) {
  const hash = inAppHash(href);
  const label = rewriteLocalLinkLabel(href, text);
  if (hash) {
    const ref = runLink && (connectedRunRoute(hash) || plainRunId(hash)) ? ` data-run-link="${esc(runLink)}"` : '';
    return `<a href="${esc(hash)}"${ref}>${inAppLinkLabel(hash, label)}</a>`;
  }
  const resolved = remoteLocalHref(href);
  if (resolved !== href) {
    return `<a href="${esc(resolved)}" target="_blank" rel="noopener">${label}</a>`;
  }
  return `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${text}</a>`;
}

// A bare host counts only with a path after it, so `schema.sql` stays text.
const URL_IN_TEXT = /\bhttps?:\/\/[^\s<>"']+|(?<![\w@/.~-])(?:[a-z0-9-]+\.)+[a-z]{2,}\/[^\s<>"']*/gi;
export function linkedText(text) {
  let html = '';
  let at = 0;
  for (const match of text.matchAll(URL_IN_TEXT)) {
    const url = match[0].replace(/[.,;:!?)\]]+$/, '');
    html += esc(text.slice(at, match.index)) + linkHtml(/^https?:/i.test(url) ? url : `https://${url}`, esc(url));
    at = match.index + url.length;
  }
  return html + esc(text.slice(at));
}

// <orc-input> forwards a fixed attribute set (label, type, placeholder,
// description, disabled). Anything else the shell needs on the real field —
// maxlength, autocomplete, spellcheck, aria-invalid — goes on the element's own
// `.input` node, which the component exposes for exactly this. aria-describedby
// is deliberately absent: an id reference cannot cross a shadow boundary, so a
// hint that has to be announced is passed as the element's `description`.
export function nativeInput(el, attrs) {
  const field = el?.input;
  if (!field) return null;
  for (const [name, value] of Object.entries(attrs)) {
    if (value === null) field.removeAttribute(name);
    else field.setAttribute(name, value);
  }
  return field;
}

// Cmd/Ctrl+Enter submits the textarea's form, everywhere. `plainEnter` adds
// bare Enter for a message or comment. A touch keyboard has no Shift+Enter
// chord for a line break, so Return keeps typing there.
export const TOUCH_KEYBOARD = '(hover: none) and (pointer: coarse)';
export const touchKeyboard = () => Boolean(window.matchMedia?.(TOUCH_KEYBOARD).matches);

export function submitKey(event, plainEnter = true) {
  return event.key === 'Enter' && !event.defaultPrevented && !event.isComposing
    && (event.metaKey || event.ctrlKey || (plainEnter && !event.shiftKey && !touchKeyboard()));
}

export function submitChord(textarea, pick, plainEnter = false) {
  const shortcuts = () => textarea.setAttribute('aria-keyshortcuts',
    plainEnter && !touchKeyboard() ? 'Enter Meta+Enter Control+Enter' : 'Meta+Enter Control+Enter');
  shortcuts();
  if (plainEnter) textarea.addEventListener('focus', shortcuts);
  textarea.addEventListener('keydown', e => {
    if (!submitKey(e, plainEnter)) return;
    if (textarea.disabled || textarea.readOnly) return;
    // Swallowed even while Send is greyed out (empty box, already sending), so
    // Enter never falls through as a blank line, and bare Enter in an empty box
    // does nothing rather than send and complain (the diff's comment boxes).
    e.preventDefault();
    if (!(e.metaKey || e.ctrlKey) && !textarea.value.trim()) return;
    const btn = pick();
    if (btn && !btn.disabled) btn.click();
  });
}

// A different action can move under a double press. WebKit reports two
// taps as clicks with detail 1, so compare where and when each touch began.
// Keyboard activations have no click count and always stand on their own.
export function repeatPressGuard(root, signal) {
  let touch, lastTap;
  root.addEventListener('pointerdown', ({ pointerType, clientX, clientY, timeStamp }) => {
    touch = pointerType === 'touch' ? { x: clientX, y: clientY, timeStamp } : null;
  }, { signal });
  return event => {
    const tap = event.detail ? touch : null;
    touch = null;
    const repeated = tap && lastTap && tap.timeStamp - lastTap.timeStamp < 500
      && Math.hypot(tap.x - lastTap.x, tap.y - lastTap.y) < 30;
    lastTap = tap;
    return event.detail > 1 || repeated;
  };
}

// Scroll only the strip that holds the selected item. scrollIntoView can
// also move the document when the phone keyboard is open.
export function revealRailKey(key) {
  const rail = key?.closest('[role="tablist"], #tabs');
  if (!rail || !rail.clientWidth || rail.scrollWidth <= rail.clientWidth) return;
  // Inside the rail's border, which would otherwise cover the key's edge.
  const left = rail.getBoundingClientRect().left + rail.clientLeft;
  const box = key.getBoundingClientRect();
  // Rounded outwards: scrollLeft drops a fraction, which would clip the key's
  // last half pixel.
  rail.scrollLeft += Math.floor(Math.min(0, box.left - left)) + Math.ceil(Math.max(0, box.right - left - rail.clientWidth));
}


wireFunModeHost({ onAnnounce: announce, onSyncArtifacts: syncOpenArtifactThemes });

export { TOAST_MS, showToast, toast, toastKept } from './toast.js';

// Names an <orc-menu>'s trigger for screen readers and as its hover tooltip.
// The tooltip goes on the trigger button: a title on the menu element itself
// also shows over every item inside the open menu.
export function labelMenuTrigger(menu, label) {
  menu.setAttribute('trigger-label', label);
  menu.removeAttribute('title');
  menu.trigger?.setAttribute('title', label);
}

// Focuses an element that is no tab stop, such as a row a link points at.
// The tabindex goes when focus does: left on, it would let a click focus the row.
export function focusTemporarily(element, options) {
  element.tabIndex = -1;
  element.focus(options);
  element.addEventListener('blur', () => element.removeAttribute('tabindex'), { once: true });
}

// Overlays that make the rest of the page inert (the Runs drawer, Answer mode,
// the maximised terminal) can open and close in any order, so each holds the
// elements it covers and an element stays inert while anyone still holds it.
// An element already inert for another reason is left alone.
const inertHolders = new Map();
const inertHeld = new Map();
export function holdInert(owner, elements = []) {
  for (const element of inertHeld.get(owner) || []) {
    const holders = inertHolders.get(element);
    holders?.delete(owner);
    if (holders?.size) continue;
    inertHolders.delete(element);
    element.inert = false;
  }
  const held = [];
  for (const element of elements) {
    if (!element || (element.inert && !inertHolders.has(element))) continue;
    if (!inertHolders.has(element)) inertHolders.set(element, new Set());
    inertHolders.get(element).add(owner);
    element.inert = true;
    held.push(element);
  }
  inertHeld.set(owner, held);
}

export function setSidebarOpen(open, { restoreFocus = false } = {}) {
  resetSidebarSwipe();
  const sidebar = $('run-sidebar');
  const toggle = $('sidebar-toggle');
  const backdrop = $('sidebar-backdrop');
  const narrow = getComputedStyle(toggle).display !== 'none';
  open = narrow && open;
  document.body.classList.toggle('sidebar-open', open);
  toggle.setAttribute('aria-expanded', String(open));
  backdrop.hidden = !open;
  sidebar.inert = narrow && !open;
  holdInert('runs-drawer', open ? [document.querySelector('main'), $('run-diff')] : []);
  if (open) $('sidebar-close').focus();
  else if (restoreFocus) toggle.focus();
}

// The run list folds to its rail by itself wherever it would crowd the run:
// in a window too narrow to dock the side panel, and beside an open side
// panel in a window narrower than Orc's default one. A fold or show the
// person picks wins and is kept ('1' folded, '0' shown); with neither saved,
// the window decides.
const SIDEBAR_FOLD_KEY = 'orcSidebarCollapsed';
// A page that takes the full width (`view` in app-plugins.js) folds it over any
// saved choice. Reopening the list there lasts until the page is left. Null on every other page.
let pageFold = window.ORC_WIDE_START ? true : null;
const narrowWindow = window.matchMedia('(max-width: 900px)');
const panelSqueezesRun = window.matchMedia('(max-width: 1279px)');
let sidePanelOpen = false;
// QA's steps are in the run list's place (qa-host.js), so its column stays open
// whatever the fold. Nothing is saved: the list comes back as it was.
let qaStepsShown = false;
const sidebarFoldChoice = () => { try { return localStorage.getItem(SIDEBAR_FOLD_KEY); } catch { return null; } };
const windowFoldsSidebar = () => narrowWindow.matches || (sidePanelOpen && panelSqueezesRun.matches);

// The run list's box goes when the sidebar folds, and its scroll position
// with it, so a fold keeps the position for the next show.
let foldedListScroll = 0;
function setSidebarCollapsed(collapsed) {
  const runsBtn = $('runs-btn');
  const list = $('list');
  const changed = document.documentElement.hasAttribute('data-sidebar-collapsed') !== collapsed;
  runsBtn?.setAttribute('aria-expanded', String(!collapsed && !qaStepsShown));
  if (changed && collapsed) foldedListScroll = list.scrollTop;
  document.documentElement.toggleAttribute('data-sidebar-collapsed', collapsed);
  if (changed && !collapsed) list.scrollTop = foldedListScroll;
  if (changed) document.dispatchEvent(new CustomEvent('orc:sidebar-fold', { detail: { collapsed } }));
}

export function setSidebarView(spec) {
  const sidebar = $('run-sidebar');
  const slot = $('sidebar-view-slot');
  const heading = $('sidebar-runs-heading');
  const close = $('sidebar-close');
  if (!sidebar || !slot) return;
  if (spec) {
    const title = String(spec.title || '').trim();
    const label = title || 'Runs';
    sidebar.setAttribute('data-sidebar-view', spec.id || 'custom');
    if (heading) heading.textContent = label;
    sidebar.setAttribute('aria-label', label);
    if (close) close.setAttribute('aria-label', spec.closeLabel || (title ? `Close ${title.toLowerCase()}` : 'Close runs'));
    if (!spec.element) {
      if (slot.childNodes.length) slot.replaceChildren();
    } else if (spec.element.parentElement !== slot || slot.childNodes.length !== 1) {
      slot.replaceChildren(spec.element);
    }
    slot.hidden = false;
  } else {
    sidebar.removeAttribute('data-sidebar-view');
    if (heading) heading.textContent = 'Runs';
    sidebar.setAttribute('aria-label', 'Runs');
    if (close) close.setAttribute('aria-label', 'Close runs');
    slot.hidden = true;
    if (slot.childNodes.length) slot.replaceChildren();
  }
}

// Folding the sidebar moves the divider in one quick motion, beside the rail,
// which stays put. While it moves the sidebar keeps its open layout
// (run-sidebar.css), each row held at its open width and clipped by the moving
// edge, so the names fade in place instead of squeezing. A second press starts
// from wherever the first one got to.
// Only the button and a change of screen move it: startup, the window and
// Focus mode fold at once.
const RUN_COLUMN = '#run-sidebar > :not(#sidebar-footer, #logo-warning, #orc-versions, #rail-about)';
let sidebarMotion = null;
let settledWidth = 0;
let runColumnWidth = 0;
function stopSidebarMotion() {
  sidebarMotion?.forEach(animation => animation.cancel());
  sidebarMotion = null;
  document.documentElement.removeAttribute('data-sidebar-motion');
}
/** The width the page beside the sidebar still gains, or loses, before a fold comes to rest. */
export const sidebarFoldLeft = () => (sidebarMotion ? $('run-sidebar').getBoundingClientRect().width - settledWidth : 0);
export function foldSidebar(collapse, { save = false } = {}) {
  if (pageFold !== null) pageFold = collapse;
  if (save) {
    try {
      if (collapse === windowFoldsSidebar()) localStorage.removeItem(SIDEBAR_FOLD_KEY);
      else localStorage.setItem(SIDEBAR_FOLD_KEY, collapse ? '1' : '0');
    } catch (e) {}
  }
  const root = document.documentElement;
  const sidebar = $('run-sidebar');
  const drawer = getComputedStyle($('sidebar-toggle')).display !== 'none';
  if (reducedMotion() || drawer) {
    stopSidebarMotion();
    setSidebarCollapsed(collapse);
    return;
  }
  const wasFolded = root.hasAttribute('data-sidebar-collapsed');
  const moving = !!sidebarMotion;
  const rows = [...sidebar.querySelectorAll(RUN_COLUMN)];
  const besideRail = width => Math.max(0, width - $('sidebar-footer').getBoundingClientRect().width);
  const fromWidth = sidebar.getBoundingClientRect().width;
  if (!moving && !wasFolded) runColumnWidth = besideRail(fromWidth);
  const fromOpacity = rows.map(el => (moving ? Number(getComputedStyle(el).opacity) : wasFolded ? 0 : 1));
  const list = $('list');
  const scroll = moving || !wasFolded ? list.scrollTop : null;
  stopSidebarMotion();
  setSidebarCollapsed(collapse);
  const toWidth = settledWidth = sidebar.getBoundingClientRect().width;
  if (!collapse) runColumnWidth = besideRail(toWidth);
  root.setAttribute('data-sidebar-motion', '');
  if (scroll !== null) list.scrollTop = scroll;
  const inner = (runColumnWidth || 300) - parseFloat(getComputedStyle(sidebar).borderRightWidth);
  const rowWidths = rows.map(row => {
    const margins = getComputedStyle(row);
    return `${inner - parseFloat(margins.marginLeft) - parseFloat(margins.marginRight)}px`;
  });
  const timing = { ...PANE_MOTION, fill: 'both' };
  const held = { duration: PANE_MOTION.duration, fill: 'both' };
  const animations = rows.map((row, i) => row.animate({ width: [rowWidths[i], rowWidths[i]] }, held));
  const divider = sidebar.animate({ width: [`${fromWidth}px`, `${toWidth}px`] }, timing);
  animations.push(divider);
  rows.forEach((el, i) => animations.push(el.animate({ opacity: [fromOpacity[i], collapse ? 0 : 1] }, timing)));
  sidebarMotion = animations;
  divider.finished.then(() => {
    if (sidebarMotion === animations) stopSidebarMotion();
  }, () => {});
}
// Focus mode folds it too, over any saved choice, and saves nothing.
function sidebarFolds() {
  if (qaStepsShown) return false;
  if (document.documentElement.hasAttribute('data-focus-mode')) return true;
  const choice = sidebarFoldChoice();
  return pageFold ?? (choice === '1' || (choice !== '0' && windowFoldsSidebar()));
}
function syncSidebarFold() {
  const collapse = sidebarFolds();
  if (collapse !== document.documentElement.hasAttribute('data-sidebar-collapsed')) stopSidebarMotion();
  setSidebarCollapsed(collapse);
}
// What can fill the main area, beside a plugin's own screens.
const MAIN_VIEWS = ['empty', 'head', 'tabs', 'version-banner', 'content', 'settings-view', 'changelog-view', 'new-view',
  'stats-view', 'ready-view', 'run-gallery-view', 'gallery-view', 'servers-view', 'bots-view', 'welcome-view', 'run-times'];

/** Clears the main area for `id`, one of its views, or for a screen that shows itself later. */
export function showMainView(id = null) {
  window.orcCloseContentFind?.();
  document.querySelectorAll('.run.active').forEach(el => el.classList.remove('active'));
  for (const view of MAIN_VIEWS) if ($(view)) $(view).hidden = view !== id;
}

/** Every route says whether its page takes the full width. The list slides with a change of screen. */
export function foldSidebarForPage(wide) {
  if (wide === (pageFold !== null)) return;
  pageFold = wide || null;
  const root = document.documentElement;
  const collapse = sidebarFolds();
  if (root.dataset.viewTransition && collapse !== root.hasAttribute('data-sidebar-collapsed')) foldSidebar(collapse);
  else syncSidebarFold();
}
applyNavAttrs();
narrowWindow.addEventListener('change', syncSidebarFold);
panelSqueezesRun.addEventListener('change', syncSidebarFold);
document.addEventListener('orc:side-panel', event => { sidePanelOpen = !!event.detail?.open; syncSidebarFold(); });
document.addEventListener('orc:focus-mode', syncSidebarFold);
document.addEventListener('orc:qa-steps', event => { qaStepsShown = event.detail.shown; syncSidebarFold(); });
window.addEventListener('orc:nav-prefs-change', () => {
  stopSidebarMotion();
  setSidebarCollapsed(document.documentElement.hasAttribute('data-sidebar-collapsed'));
});
syncSidebarFold();

const SWIPE_EDGE_PX = 24;
const phoneLayout = window.matchMedia(PHONE_MEDIA);
const settleDistance = () => phoneLayout.matches ? 80 : 56;
let sidebarSwipe = null;
function swipeTravel(swipe, point) {
  const dx = point.clientX - swipe.x;
  const dy = Math.abs(point.clientY - swipe.y);
  return { dx, dy, sideways: Math.abs(dx) > dy * 1.5 };
}
export function canSwipeSettle(row) {
  return row?.dataset.settleAction === 'settle' && !row.dataset.owner && !('settleAway' in row.dataset);
}
// The list holds its redraws from orc:settle-swipe-start until orc:settle-swipe
// is dealt with, so an update cannot replace the row in hand.
export function showSettleSwipe(row, distance) {
  if (!row.dataset.settleSwipe) {
    delete row.dataset.settleReturn;
    $('list').dispatchEvent(new CustomEvent('orc:settle-swipe-start'));
  }
  // Track the hand exactly up to the check, then ease into at most another
  // 18px. A long trackpad tail can otherwise carry the whole title away.
  const threshold = settleDistance();
  const extra = Math.max(0, distance - threshold);
  const pull = Math.min(distance, threshold) + 18 * extra / (18 + extra);
  row.style.setProperty('--settle-pull', `${pull}px`);
  row.style.setProperty('--settle-progress', String(Math.min(1, distance / threshold)));
  const state = distance >= threshold ? 'ready' : 'pulling';
  if (row.dataset.settleSwipe !== state) row.dataset.settleSwipe = state;
}
// The preview can glide home before a wheel gesture is over. Keep it clipped
// until it lands, and let a fresh pull interrupt the transition immediately.
export async function returnSettleSwipe(row) {
  if (!reducedMotion()) row.dataset.settleReturn = row.dataset.settleSwipe;
  delete row.dataset.settleSwipe;
  row.style.removeProperty('--settle-pull');
  row.style.removeProperty('--settle-progress');
  if (!row.dataset.settleReturn) return;
  const glide = row.querySelector('.run-link')?.getAnimations().find(a => a.transitionProperty === 'transform');
  if (glide) await glide.finished.catch(() => {});
  delete row.dataset.settleReturn;
}
export async function finishSettleSwipe(row, distance = 0, glide) {
  if (!row?.dataset.settleSwipe && !glide) return;
  const settles = distance >= settleDistance() && $('list').contains(row) && canSwipeSettle(row);
  if (!settles) await (glide || returnSettleSwipe(row));
  $('list').dispatchEvent(new CustomEvent('orc:settle-swipe', { detail: { id: settles ? row.dataset.id : null, row } }));
}
// A settled row carries on to the left from where the hand let go of it, and
// `back` brings it in again. It leaves fast and slows down, as a flick does.
function slideRow(row, back) {
  if (reducedMotion() || document.hidden) return null;
  const across = row.getBoundingClientRect().right - $('list').getBoundingClientRect().left;
  return row.animate([{ transform: 'none', opacity: 1 }, { opacity: 1, offset: .4 }, { transform: `translateX(${-across}px)`, opacity: 0 }],
    { duration: 180, easing: 'cubic-bezier(.25, .5, .7, .9)', fill: back ? 'none' : 'forwards', direction: back ? 'reverse' : 'normal' });
}
export const slideRowBack = row => slideRow(row, true);
// Resolves once the row is out of sight, with what makes it an ordinary row
// again. It stays out of sight until then, however long the list holds.
export async function slideRowAway(row) {
  row.dataset.settleAway = '';
  const slide = slideRow(row);
  await slide?.finished.catch(() => {});
  return () => {
    slide?.cancel();
    delete row.dataset.settleAway;
    delete row.dataset.settleSwipe;
    row.style.removeProperty('--settle-pull');
    row.style.removeProperty('--settle-progress');
  };
}
function resetSidebarSwipe() {
  finishSettleSwipe(sidebarSwipe?.row);
  sidebarSwipe = null;
}
document.addEventListener('touchstart', event => {
  resetSidebarSwipe();
  if (event.touches.length !== 1 || !phoneLayout.matches || event.defaultPrevented) return;
  const path = event.composedPath();
  const closing = document.body.classList.contains('sidebar-open');
  // Inside Runs or a sidebar view only the list owns the gesture. Search,
  // the footer and open menus keep their own touches, as do sheets covering the page.
  const inDrawerList = path.includes($('list')) || path.includes($('sidebar-view-slot'));
  if (closing ? !inDrawerList : document.querySelector('main')?.inert) return;
  for (const element of path) {
    if (!(element instanceof Element)) continue;
    if (closing && (element.matches('a.run-link') || (element.matches('a') && element.closest('#sidebar-view-slot')))) continue;
    if (element.matches('input, textarea, select, button, a, [contenteditable], [role="slider"], pre, table, img, video, canvas, [role="menu"], #st-inbox, #toast-region, #side-chat, dialog, [role="dialog"], .xterm')) return;
    const style = getComputedStyle(element);
    if (element.scrollWidth > element.clientWidth + 1 && /auto|scroll/.test(style.overflowX)) return;
  }
  const touch = event.touches[0];
  const rightEdge = touch.clientX >= window.innerWidth - SWIPE_EDGE_PX;
  sidebarSwipe = { x: touch.clientX, y: touch.clientY, horizontal: false, closing, rightEdge };
  // iOS claims history navigation at touchstart, before direction can be measured.
  if (!closing && (touch.clientX <= SWIPE_EDGE_PX || rightEdge)) event.preventDefault();
}, { passive: false });
document.addEventListener('touchmove', event => {
  const swipe = sidebarSwipe;
  if (!swipe) return;
  if (event.touches.length !== 1 || !event.cancelable) return resetSidebarSwipe();
  const { dx, dy, sideways } = swipeTravel(swipe, event.touches[0]);
  if (!swipe.horizontal) {
    if (dy > 10 && dy >= Math.abs(dx)) return resetSidebarSwipe();
    if (Math.abs(dx) <= 10 || !sideways) return;
    if (swipe.closing && dx > 0) return resetSidebarSwipe();
    swipe.horizontal = true;
    // A left swipe from the right edge or between rows still closes Runs.
    const row = swipe.closing && !swipe.rightEdge && event.target.closest('.run');
    if (row) {
      if (!canSwipeSettle(row)) return resetSidebarSwipe();
      swipe.row = row;
    }
  }
  event.preventDefault();
  if (swipe.row) {
    if (!sideways || dx >= 0) return resetSidebarSwipe();
    showSettleSwipe(swipe.row, -dx);
  } else if (swipe.closing ? dx <= -60 : Math.abs(dx) >= 60) {
    setSidebarOpen(!swipe.closing, { restoreFocus: swipe.closing });
  }
}, { passive: false });
document.addEventListener('touchend', event => {
  const swipe = sidebarSwipe;
  sidebarSwipe = null;
  if (!swipe?.row) return;
  event.preventDefault();
  const { dx, sideways } = swipeTravel(swipe, event.changedTouches[0]);
  finishSettleSwipe(swipe.row, sideways ? -dx : 0);
}, { passive: false });
document.addEventListener('touchcancel', resetSidebarSwipe);
window.addEventListener('blur', resetSidebarSwipe);

// Reuse the drawer's temporary Back entry for its destination. Leaving it
// behind would need an extra, asynchronous Back that can undo a quick Forward.
export function followSidebarHash(hash, event) {
  if (history.state?.orcLayer && hash !== location.hash) {
    event.preventDefault();
    // WebKit keeps the layer state across a same-document location.replace.
    history.replaceState(null, '');
    location.replace(hash);
  } else location.hash = hash;
}

$('sidebar-toggle').onclick = () => setSidebarOpen($('sidebar-toggle').getAttribute('aria-expanded') !== 'true');
$('sidebar-close').onclick = () => setSidebarOpen(false, { restoreFocus: true });
$('sidebar-backdrop').onclick = () => setSidebarOpen(false, { restoreFocus: true });
// Every in-app link in the drawer opens a view the drawer would cover on a
// phone: New, the footer's destinations and their More rows, the usage
// tooltip's Settings link. Run rows close it themselves before moving focus.
$('run-sidebar').addEventListener('click', event => {
  if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.composedPath().find(node => node instanceof Element && node.matches('[href^="#"]'));
  if (!link) return;
  setSidebarOpen(false);
  if (history.state?.orcLayer && !link.hasAttribute('target')) followSidebarHash(link.getAttribute('href'), event);
});
document.addEventListener('keydown', event => {
  if (!event.defaultPrevented && event.key === 'Escape' && document.body.classList.contains('sidebar-open')) {
    event.preventDefault();
    setSidebarOpen(false, { restoreFocus: true });
  }
});
phoneLayout.addEventListener('change', event => {
  const active = document.activeElement;
  const focusSearch = !event.matches && document.body.classList.contains('sidebar-open')
    && (active === $('sidebar-close') || active === document.body);
  setSidebarOpen(false, { restoreFocus: event.matches && $('run-sidebar').contains(active) });
  if (focusSearch) searchControl().focus();
});
function takeSidebarSwitch() {
  if (!location.search) return false;
  const url = new URL(location.href);
  if (url.searchParams.get('orc-sidebar') !== 'open') return false;
  url.searchParams.delete('orc-sidebar');
  history.replaceState(history.state, '', url);
  return true;
}
setSidebarOpen(takeSidebarSwitch());

// The 3s poll rebuilds #list/#tabs via innerHTML, which would otherwise drop
// keyboard focus mid-interaction. Capture the focused element's identifying
// attr before the rebuild, restore it after.
export function captureFocus() {
  const el = document.activeElement;
  if (!el || !el.dataset) return null;
  if (el.dataset.group !== undefined) return { attr: 'data-group', value: el.dataset.group, isGroup: true };
  if (el.dataset.id !== undefined) return { attr: 'data-id', value: el.dataset.id };
  if (el.dataset.key !== undefined) return { attr: 'data-key', value: el.dataset.key };
  return null;
}
export function restoreFocus(saved) {
  if (!saved) return null;
  const value = saved.value.replace(/"/g, '\\"');
  // data-id lives on the row div too; target the focusable elements.
  const prefix = saved.isGroup ? '.run-group-head' : saved.attr === 'data-id' ? 'a.run-link' : '';
  const sel = prefix + `[${saved.attr}="${value}"]`;
  const el = document.querySelector(sel);
  if (el) {
    if (typeof document !== 'undefined' && document.activeElement === el) return el;
    el.focus({ preventScroll: true });
    return el;
  }
  return null;
}

// red/amber/green pill on severity-like table columns (a11y, qa reports)
const SEV_TONE = {
  critical: 'red', blocker: 'red', major: 'red', serious: 'red', high: 'red',
  moderate: 'amber', medium: 'amber',
  minor: 'green', low: 'green', trivial: 'green', info: 'green', none: 'green',
};
export function highlightSeverity(root) {
  root.querySelectorAll('table').forEach(table => {
    [...table.querySelectorAll('thead th')].forEach((th, i) => {
      if (!/severity|priority|risk|impact/i.test(th.textContent)) return;
      table.querySelectorAll('tbody tr').forEach(tr => {
        const td = tr.children[i];
        const text = td ? td.textContent.trim() : '';
        const m = text.match(/^([a-z]+)\b/i);
        const tone = m && SEV_TONE[m[1].toLowerCase()];
        if (!tone) return;
        const rest = text.slice(m[1].length).trim();
        td.innerHTML = `<span class="sev sev-${tone}">${esc(m[1])}</span>${rest ? ` ${esc(rest)}` : ''}`;
      });
    });
  });
}
// Style leading/heading-anchored `TL;DR:` paragraphs as an accent callout, the
// same treatment serve.py gives them on gate pages (its #tldr hoist). Groups
// consecutive TL;DR paragraphs into one box, drops the redundant prefix, and
// prepends a "TL;DR" label chip.
export function styleTldrs(root) {
  const md = root.querySelector('.md');
  if (!md) return;
  const kids = [...md.children];
  const isTldr = el => el.tagName === 'P' && /^\s*TL;DR:/.test(el.textContent);
  for (let i = 0; i < kids.length; ) {
    if (!isTldr(kids[i])) { i++; continue; }
    const group = [];
    let j = i;
    while (j < kids.length && isTldr(kids[j])) group.push(kids[j++]);
    const box = document.createElement('div');
    box.className = 'tldr-callout';
    const label = document.createElement('span');
    label.className = 'tldr-label';
    label.textContent = 'TL;DR';
    box.appendChild(label);
    md.insertBefore(box, group[0]);
    group.forEach(p => {
      const t = p.firstChild;
      if (t && t.nodeType === 3) t.nodeValue = t.nodeValue.replace(/^\s*TL;DR:\s*/, '');
      box.appendChild(p);
    });
    i = j;
  }
}
export const fileUrl = (id, path) => '/runs/' + encodeURIComponent(id) + '/' + path.split('/').map(encodeURIComponent).join('/');
export function downloadFile(href, filename) {
  const link = Object.assign(document.createElement('a'), { href, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  announce(`Downloading ${filename}`);
}


// orc-docs writes pr-body.md screenshots as absolute paths under the runs dir
// so orc-pr can hand them to `gh pr create --attach`. The browser can't fetch
// a filesystem path, so point it at the /runs/ route serving the same file.
export function runsDirUrl(raw) {
  const root = window.ORC_INSTANCE?.runsDir;
  if (!root || typeof raw !== 'string') return raw;
  let path = raw;
  try { path = decodeURI(raw); } catch {}
  if (!path.startsWith(root + '/')) return raw;
  const [id, ...rest] = path.slice(root.length + 1).split('/');
  return id && rest.length ? fileUrl(id, rest.join('/')) : raw;
}

// A per-repository PR body lives at orc-docs' frozen-delivery
// `delivery/<group-id>/pr-body.md`; the group id names it in the Pull request
// view. A root `pr-body-<anything>.md` is not a body: it is a stray draft.
export const PR_BODY_RE = /^delivery\/([^/]+)\/pr-body\.md$/;
export const prBodySlug = path => path.match(PR_BODY_RE)?.[1] ?? null;

export function linkedMarkdownTab(run, path) {
  if (!path || !/\.mdx?$/i.test(path) || ORDER.includes(path) || PR_BODY_RE.test(path)
    || path.split('/').some(part => !part || part.startsWith('.'))
    || !run.files.some(file => file.path === path)) return null;
  return { key: path, label: path.split('/').pop() };
}

export function tabsFor(run) {
  const paths = run.files.map(f => f.path);
  // Delivery authority is internal proof; the PR body is the result to read.
  const minimalShell = (run.meta || {}).route === 'minimal-shell';
  // PR bodies live in the side panel's Pull request view (pr-panel.js).
  const hidden = p => (minimalShell && p === 'delivery-authority.json')
    || p === 'pr-body.md'
    || p === 'clarification/clarification.html';
  const tabs = ORDER.filter(p => paths.includes(p) && !hidden(p))
    .map(p => ({ key: p, label: LABELS[p] }));
  const adrTabs = paths.filter(p => ADR_RE.test(p)).sort()
    .map(p => ({ key: p, label: adrLabel(p) }));
  const recapIdx = tabs.findIndex(t => t.key === 'recap/recap.html');
  tabs.splice(recapIdx === -1 ? tabs.length : recapIdx + 1, 0, ...adrTabs);
  if (paths.some(p => (IMG.test(p) || VID.test(p)) && !p.includes('test-results/'))) tabs.push({ key: '__shots__', label: 'Shots' });
  return tabs;
}

export function artifactRoute(href) {
  try {
    const url = new URL(href, document.baseURI);
    if (url.origin !== location.origin) return null;
    const match = url.pathname.match(/^\/runs\/([^/]+)\/(.+)$/);
    if (!match) return null;
    return {
      id: decodeURIComponent(match[1]),
      path: match[2].split('/').map(decodeURIComponent).join('/'),
    };
  } catch { return null; }
}

// Recognises any Orc-hosted media link: run-folder file (/runs/<id>/<path>),
// checkout file (/runs/<id>/checkout/<path>), API media (/api/runs/<id>/media?path=...),
// or hash link (/#<id>/<path>).
export function mediaRoute(href) {
  try {
    const url = new URL(href, document.baseURI);
    const sameOrc = url.origin === location.origin || isLocalOrcUrl(url);
    if (!sameOrc) return null;
    const invalidPath = value => !value || value.split('/').some(part => part === '..' || part === '.git');
    if (url.pathname === '/' && url.hash.length > 1) {
      const [rawId, ...rest] = url.hash.slice(1).split('?')[0].split('/');
      if (!rawId || !rest.length) return null;
      const path = rest.map(decodeURIComponent).join('/');
      if (invalidPath(path)) return null;
      return { id: decodeURIComponent(rawId), path, source: 'hash' };
    }
    const mediaMatch = url.pathname.match(/^\/api\/runs\/([^/]+)\/media$/);
    if (mediaMatch) {
      const rawPath = url.searchParams.get('path');
      if (!rawPath) return null;
      const path = rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
      if (invalidPath(path)) return null;
      const blob = url.searchParams.get('blob') || null;
      return { id: decodeURIComponent(mediaMatch[1]), path, source: 'media', blob };
    }
    const checkoutMatch = url.pathname.match(/^\/runs\/([^/]+)\/checkout\/(.+)$/);
    if (checkoutMatch) {
      const path = checkoutMatch[2].split('/').map(decodeURIComponent).join('/');
      if (invalidPath(path)) return null;
      return { id: decodeURIComponent(checkoutMatch[1]), path, source: 'checkout' };
    }
    const runMatch = url.pathname.match(/^\/runs\/([^/]+)\/(.+)$/);
    if (runMatch) {
      const path = runMatch[2].split('/').map(decodeURIComponent).join('/');
      if (invalidPath(path)) return null;
      return { id: decodeURIComponent(runMatch[1]), path, source: 'run' };
    }
    return null;
  } catch { return null; }
}

export function selectArtifact(artifact) {
  const run = runById(artifact.id);
  if (!run || (!tabsFor(run).some(tab => tab.key === artifact.path)
    && !linkedMarkdownTab(run, artifact.path))) return false;
  pendingArtifactFocus = artifact;
  location.hash = encodeURIComponent(artifact.id) + '/' + artifact.path;
  return true;
}

window.addEventListener('message', e => {
  if (e.origin !== location.origin || !e.data || e.data.type !== 'orc-artifact-link') return;
  selectArtifact({ id: e.data.runId, path: e.data.path });
});

// Markdown rendered with marked lives at the viewer's origin root, so relative
// image/link paths in the source (e.g. recap.mdx's ../shots/x.png) would
// resolve against "/" instead of the artifact's directory under /runs/<id>/.
// Rewrite them against where the artifact really lives — for a .versions/
// snapshot, that's the snapshotted artifact's own directory.
export function artifactUrl(raw, id, key) {
  const served = runsDirUrl(raw);
  if (served !== raw) return versionedRunUrl(served);
  if (!raw || /^(?:[a-z][a-z0-9+.-]*:|\/|#)/i.test(raw)) return versionedRunUrl(raw);
  const owner = key.startsWith('.versions/')
    ? key.slice('.versions/'.length).replace(/\/[^/]+$/, '') : key;
  const dir = owner.includes('/') ? owner.replace(/\/[^/]*$/, '') : '';
  const base = location.origin + fileUrl(id, dir ? dir + '/' : '');
  try { return versionedRunUrl(new URL(raw, base).pathname); } catch { return raw; }
}

// A browser keeps one decoded image per URL for as long as the page lives,
// whatever the response's cache headers say, so a shot a run rewrites under
// the same name needs a new URL to show its new picture.
export function fileVersion(id, path) {
  const run = typeof runById === 'function' ? runById(id) : runs.find(entry => entry.id === id);
  const file = run?.files?.find(entry => entry.path === path);
  return file && Number.isFinite(file.mtime) ? `${file.mtime.toString(36)}-${file.size.toString(36)}` : '';
}

// Changes whenever any of the run's media files is replaced, so a view that
// embeds shots can repaint even when its own bytes did not change. A JSON file
// has a time for the card that reads it, and nothing embeds it.
export function mediaSignature(run) {
  return (run?.files || []).filter(file => Number.isFinite(file.mtime) && file.path !== 'diff.patch' && !file.path.endsWith('.json'))
    .map(file => `${file.path}:${file.mtime}:${file.size}`).join('|');
}

export function versionedFileUrl(id, path) {
  const version = fileVersion(id, path);
  return fileUrl(id, path) + (version ? `?v=${version}` : '');
}

function versionedRunUrl(url) {
  const match = typeof url === 'string' && url.match(/^\/runs\/([^/?#]+)\/([^?#]+)$/);
  if (!match) return url;
  try {
    return versionedFileUrl(decodeURIComponent(match[1]), match[2].split('/').map(decodeURIComponent).join('/'));
  } catch { return url; }
}

// A plan's mockups/<label>.html or an answer's media/<label>-mockup.html link reads
// "Open in browser" with an arrow, whatever its text; run it before
// resolveRelativeUrls, which rewrites the href.
export function markMockupLinks(links, folder, { suffix = '' } = {}) {
  const mockup = new RegExp(`^(?:\\./)?${folder}/[^?#/]+${suffix}\\.html(?:[?#]|$)`, 'i');
  links.forEach(link => {
    if (!mockup.test(link.getAttribute('href'))) return;
    link.classList.add('mockup-link');
    link.innerHTML = 'Open in browser<svg aria-hidden="true" width="13" height="13" viewBox="0 0 16 16" '
      + 'fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'
      + '<path d="M4 12l8-8M5 4h7v7"/></svg>';
  });
}

export function resolveRelativeUrls(container, id, key) {
  container.querySelectorAll('img[src], video[src], source[src], a[href]').forEach(el => {
    const attr = el.hasAttribute('src') ? 'src' : 'href';
    const raw = el.getAttribute(attr);
    const resolved = artifactUrl(raw, id, key);
    if (resolved !== raw) el.setAttribute(attr, resolved);
  });
}

function isStandaloneHtmlPath(pathname) {
  const path = decodeURIComponent(pathname).toLowerCase();
  if (!path.endsWith('.html')) return false;
  const match = path.match(/^\/runs\/[^/]+\/(.+)$/);
  if (!match) return true;
  return ![
    'clarification/clarification.html', 'plan.html',
    'planning/planning.html', 'mvp/mvp.html',
    'review.html', 'audit.html', 'build-review.html', 'qa-review.html',
    'recap/recap.html', 'review/recap.html', 'present/present.html', 'ship/ship.html',
    'pr-comments.html',
  ].includes(match[1]);
}

// True when running inside Orc.app's default desktop window rather than a browser tab.
export function isOrcApp() {
  return !window.ORC_INSTANCE?.browserOnly && navigator.userAgent.includes('OrcApp');
}

// True when this window shows another computer's Orc (a linked laptop or a
// remote browser over Orc Connect/LAN).
export function isOtherComputerWindow() {
  return Boolean(globalThis.ORC_LINK_VIEW || globalThis.ORC_INSTANCE?.remote);
}

// As long as a sign-in Orc starts stays open on the server.
export const SIGN_IN_WAIT_MS = 10 * 60 * 1000;
const SIGN_IN_POLL_MS = 2000;

// Opens a sign-in page. Orc.app's web view keeps its own cookies, so a sign-in
// loaded there ignores the account the person's browser is signed in to; the
// app hands a script-opened window to the default browser instead. Returns
// true when the sign-in left the app, so the caller watches for its end.
export function openSignIn(url) {
  if (!isOrcApp()) {
    location.assign(url);
    return false;
  }
  window.open(url, '_blank', 'noopener');
  return true;
}

// A sign-in in the browser ends on Orc's server, so the app asks until it
// lands: `check` resolves true once it has, and `live` false to give up.
export function watchSignIn(check, live = () => true) {
  const deadline = Date.now() + SIGN_IN_WAIT_MS;
  const tick = async () => {
    if (!live() || Date.now() > deadline) return;
    if (await check()) return;
    setTimeout(tick, SIGN_IN_POLL_MS);
  };
  setTimeout(tick, SIGN_IN_POLL_MS);
}

// The switched window shows the linked laptop's Orc, whose worktree apps
// listen on that laptop's loopback; the preview route tunnels to them.
export function linkedWorktreePreviewUrl(runId, path) {
  if (!window.ORC_LINK_VIEW) return null;
  const base = `/runs/${encodeURIComponent(runId)}/preview`;
  return path ? `${base}?path=${encodeURIComponent(path)}` : base;
}

// Resolves a dev server URL for opening in an external browser, tunneling
// through /runs/<id>/preview when viewed from a linked laptop.
// Calendar opens on a meeting when it hears this before #calendar shows.
export function showInCalendar(key) {
  document.dispatchEvent(new CustomEvent('orc:calendar-meeting', { detail: { key } }));
  if (location.hash !== '#calendar') location.hash = 'calendar';
}

export function calendarAvailable() {
  const calendar = globalThis.ORC_APP_PLUGINS?.plugins?.find(plugin => plugin.id === 'calendar');
  return Boolean(calendar && calendar.installed && calendar.enabled && calendar.state === 'enabled');
}

export function externalAppHref(url, runId) {
  if (typeof url !== 'string' || !/^https?:\/\//.test(url)) return '';
  if (runId) {
    try {
      const destination = new URL(url);
      const preview = linkedWorktreePreviewUrl(runId, destination.pathname + destination.search + destination.hash);
      if (preview && ['localhost', '127.0.0.1', '[::1]'].includes(destination.hostname) && destination.origin !== location.origin) {
        return new URL(preview, location.origin).href;
      }
    } catch {}
  }
  return remoteLocalHref(url);
}

// A link to another site, or to a run's own HTML output, opens outside the
// shell page instead of navigating it.
export function leavesOrcShell(url) {
  return url.origin !== location.origin || isStandaloneHtmlPath(url.pathname) || url.pathname === '/connect/open';
}

// _blank leaves Orc.app through its WKUIDelegate. The Orc-owned HTML names
// mirror LABELS; keep this copy aligned with serve.py's PAGE_TMPL.
export function externalizeLinks(container) {
  container.querySelectorAll('a[href]').forEach(a => {
    try {
      const rawHref = a.getAttribute('href');
      const displayUrl = typeof remoteLocalDisplayUrl === 'function' ? remoteLocalDisplayUrl(rawHref) : null;
      if (typeof a.setAttribute === 'function') {
        const hash = typeof inAppHash === 'function' ? inAppHash(rawHref) : null;
        if (hash) {
          a.setAttribute('href', hash);
          if (typeof rewriteAnchorDisplayUrl === 'function') rewriteAnchorDisplayUrl(a, rawHref, displayUrl);
          return;
        }
        const rewritten = typeof remoteLocalHref === 'function' ? remoteLocalHref(rawHref) : rawHref;
        if (rewritten && rewritten !== rawHref) {
          a.setAttribute('href', rewritten);
          if (typeof rewriteAnchorDisplayUrl === 'function') rewriteAnchorDisplayUrl(a, rawHref, displayUrl);
        }
      }
      const url = new URL(a.getAttribute('href'), document.baseURI);
      if (!a.querySelector?.('img') && url.origin === location.origin
        && /^\/runs\/[^/]+\/.+\.(?:mp3|wav|ogg|oga|opus|m4a|aac|flac|orcclip|mp4|m4v|webm|mov|ogv|png|jpe?g|webp|gif|bmp|avif)$/i.test(url.pathname)) {
        if (!a.title) a.title = 'Open in Assets';
        return;
      }
      if (leavesOrcShell(url)) {
        a.target = '_blank';
        a.rel = 'noopener';
        const hint = document.createElement('span');
        hint.className = 'sr-only';
        hint.textContent = ' (opens in new tab)';
        a.appendChild(hint);
      }
    } catch {}
  });
}

// a Date -> human-relative label ("Just now", "10 minutes ago",
// "Yesterday at 15:35", "Tuesday at 09:12", then an absolute date for older).
export function relativeStamp(date, now = new Date()) {
  const time = stampTime(date);
  const absolute = dateStamp(date, { withYear: date.getFullYear() !== now.getFullYear() });
  const elapsed = now.getTime() - date.getTime();
  if (elapsed < 0) return absolute;

  // Compare local calendar days rather than elapsed 24-hour periods so these
  // labels remain correct across daylight-saving transitions.
  const dayNumber = value => Date.UTC(value.getFullYear(), value.getMonth(), value.getDate()) / 86400000;
  const daysAgo = dayNumber(now) - dayNumber(date);
  if (daysAgo === 0) {
    const minutesAgo = Math.floor(elapsed / 60000);
    if (minutesAgo < 1) return 'Just now';
    if (minutesAgo < 60) return `${minutesAgo} minute${minutesAgo === 1 ? '' : 's'} ago`;
    const hoursAgo = Math.floor(elapsed / 3600000);
    return `${hoursAgo} hour${hoursAgo === 1 ? '' : 's'} ago`;
  }
  if (daysAgo === 1) return `Yesterday at ${time}`;
  if (daysAgo < 7) {
    const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    return `${weekdays[date.getDay()]} at ${time}`;
  }
  return absolute;
}

// relativeStamp for the middle of a sentence: "checked yesterday at 10:00",
// but a weekday keeps its capital ("edited Tuesday at 10:00").
export const stampInSentence = (date, now) => relativeStamp(date, now).replace(/^(Just now|Yesterday)/, word => word.toLowerCase());

const stampTime = date => `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
const STAMP_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// a Date -> "4 Dec 2026 at 14:32"; withYear: false drops the year.
export function dateStamp(date, { withYear = true } = {}) {
  return `${date.getDate()} ${STAMP_MONTHS[date.getMonth()]}${withYear ? ` ${date.getFullYear()}` : ''} at ${stampTime(date)}`;
}

// snapshot timestamp (YYYYMMDD-HHMM[SS], from .versions/ filenames) -> label
export function versionLabel(ts, now = new Date()) {
  const m = String(ts).match(/^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})?$/);
  if (!m) return ts;

  const parts = m.slice(1).map(Number);
  const [year, month, day, hour, minute, second = 0] = parts;
  const date = new Date(year, month - 1, day, hour, minute, second);
  // Date normalises impossible values (for example, 31 February), so compare
  // the parsed parts before treating the timestamp as valid.
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 ||
      date.getDate() !== day || date.getHours() !== hour ||
      date.getMinutes() !== minute || date.getSeconds() !== second) return ts;

  return relativeStamp(date, now);
}

// Marks the query where it appears whole, else each of its words: a search
// matches a run's words in any order.
export function highlightSearchMatch(text, query) {
  const value = String(text || '');
  if (!query) return esc(value);
  const lower = value.toLowerCase();
  const spans = [];
  const find = term => {
    for (let index = lower.indexOf(term); index !== -1; index = lower.indexOf(term, index + term.length)) {
      spans.push([index, index + term.length]);
    }
  };
  find(query);
  if (!spans.length) query.split(/\s+/).filter(Boolean).forEach(find);
  spans.sort((a, b) => a[0] - b[0]);
  let html = '', from = 0;
  for (const [start, end] of spans) {
    if (end <= from) continue;
    const at = Math.max(start, from);
    html += esc(value.slice(from, at)) + `<mark class="search-match">${esc(value.slice(at, end))}</mark>`;
    from = end;
  }
  return html + esc(value.slice(from));
}
export function reviewParent(run, allRuns = runs, byId) {
  if (run?.meta?.route !== 'local-review') return null;
  const parentId = run.meta.parentRunId;
  // Only a QA run (Review in Orc) nests its code review child.
  if (!parentId || parentId === run.id) return null;
  const parent = byId ? byId.get(parentId)
    : (typeof runById === 'function' ? runById(parentId, allRuns) : allRuns.find(r => r.id === parentId));
  return parent?.meta?.route === 'qa' ? parent : null;
}

export function reviewsForRun(runId, allRuns = runs, byId, reviewsByParent) {
  if (!runId) return [];
  const parent = byId ? byId.get(runId)
    : (typeof runById === 'function' ? runById(runId, allRuns) : allRuns.find(r => r.id === runId));
  if (parent && parent.meta?.route !== 'qa') return [];
  let reviews;
  if (reviewsByParent) {
    reviews = [...(reviewsByParent.get(runId) || [])];
  } else if (allRuns === runs) {
    reviews = [...(runListIndex(allRuns).reviewsByParent.get(runId) || [])];
  } else {
    reviews = allRuns.filter(run => run.meta?.route === 'local-review'
      && run.meta.parentRunId === runId && run.id !== runId);
  }
  return reviews.sort((a, b) => runCreated(a) - runCreated(b) || a.id.localeCompare(b.id));
}

// File activity must not reorder runs that already have a creation timestamp.
export function runCreated(run) {
  const id = run.id;
  const cache = runCreated._idCache || (runCreated._idCache = new Map());
  let cached = cache.get(id);
  if (cached !== undefined) return cached === null ? run.mtime : cached;
  const m = id.match(/(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})?/);
  cached = m ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)).getTime() / 1000 : null;
  cache.set(id, cached);
  return cached === null ? run.mtime : cached;
}
// A build that Start work launched from a plan started when the plan did:
// that is when the request was first sent, and the sidebar keeps the row
// where the plan first appeared. Activity and timings keep runCreated.
export function runStarted(run, allRuns = runs, byId = null) {
  const planId = run.meta?.planRunId;
  const plan = planId && planId !== run.id
    ? (byId ? byId.get(planId)
      : (typeof runById === 'function' ? runById(planId, allRuns) : allRuns.find(candidate => candidate.id === planId)))
    : null;
  return plan ? Math.min(runCreated(run), runCreated(plan)) : runCreated(run);
}
export function absoluteStamp(date) {
  const pad = value => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
// run.mtime moves only when something in the run dir changes (artifacts,
// meta, the hook heartbeat), and a long stretch of worktree edits writes
// none of those — so a session whose own heartbeat says it is mid-turn is
// active now.
export function runTimesHtml(run, now = new Date()) {
  const meta = run.meta || {};
  const lastActivity = (meta.sessionAlive === true || meta.sessionBackend === 'headless') && sessionActivity(meta) === 'running'
    ? now : new Date(run.mtime * 1000);
  return [['Started', new Date(runStarted(run) * 1000)], ['Last activity', lastActivity]]
    .filter(([, date]) => !Number.isNaN(date.getTime()))
    // The separator belongs to the time before it, so the two leave the row
    // together when the tab bar has no room for both times.
    .map(([label, date], index, all) => `<span class="run-time">${label} <time datetime="${date.toISOString()}" title="${absoluteStamp(date)}">${esc(stampInSentence(date, now))}</time>${index < all.length - 1 ? '<span class="run-time-sep" aria-hidden="true">·</span>' : ''}</span>`)
    .join('');
}
import { invalidateRunListIndex, runListIndex, isOpenConversation, isSidebarDone, isQuestionRun, isMerged, isMergedToParent, isFlashcardRun, flashcardMeeting, flashcardWhen, meetingBadgeLabel, parseFlashcardPrompt, FLASHCARD_ASK, isPlanningRun, isPlanBuiltInRun, isLocalReviewRun, isLocalReviewClosed, takesReviewRound, isPlanningComplete, isPlanningClosed, canonicalPhase, isBuildRun, isPresentReady, isShipReady, isFinalReady, isMergeQueued, isConflictResolutionPending, conflictResolutionWaitingText, finalReadyLabel, isReadOnlyRun, strandedQuestionKeys, isDone, isRunning, statusActivity, sessionActivity, sessionBackend, hasOwnedLivePane, isHeadlessRun, sessionStatus, sessionStatusLabel, MERGE_WRAP_UP_MS, mergeWrappingUpUntil, mergeWrappingUp, showsMergedTerminalLabel, doneSettled, isForking, showsWaitingOnYou, waitsOnRun, attentionActive, needsAttention, soundStateOf, carrySoundState, soundKindForStates, busyLabel, runningLabel, prPushPending, prRepliesPending, gateNoun, runState, stateWantText, stateText, RUN_STATE_LABELS, STATE_COLORS, presentRun, stalledRun } from './run-presentation.js';
export { isOpenConversation, isSidebarDone, isQuestionRun, isMerged, isMergedToParent, isFlashcardRun, flashcardMeeting, flashcardWhen, meetingBadgeLabel, parseFlashcardPrompt, FLASHCARD_ASK, isPlanningRun, isPlanBuiltInRun, isLocalReviewRun, isLocalReviewClosed, takesReviewRound, isPlanningComplete, isPlanningClosed, canonicalPhase, isBuildRun, isPresentReady, isShipReady, isFinalReady, isMergeQueued, isConflictResolutionPending, conflictResolutionWaitingText, finalReadyLabel, isReadOnlyRun, strandedQuestionKeys, isDone, isRunning, statusActivity, sessionActivity, sessionBackend, hasOwnedLivePane, isHeadlessRun, sessionStatus, sessionStatusLabel, MERGE_WRAP_UP_MS, mergeWrappingUpUntil, mergeWrappingUp, showsMergedTerminalLabel, doneSettled, isForking, showsWaitingOnYou, waitsOnRun, attentionActive, needsAttention, soundStateOf, carrySoundState, soundKindForStates, busyLabel, runningLabel, prPushPending, prRepliesPending, gateNoun, runState, stateWantText, stateText, RUN_STATE_LABELS, STATE_COLORS, presentRun, stalledRun };

// pushed, merged and live happen in that order. The header shows Merged in
// place of pushed, with live beside it once the run stops working, and leaves
// pushed out when the run has a PR, whose chip already says it is upstream; a
// sidebar row leaves both pushed and Merged out, as its state tag already says Merged.
// Text rather than color alone, so a screen reader reads the place out with the row.
export function focusTagHtml(meta) {
  const focus = meta?.focusQueue;
  if (!focus?.position) return '';
  const scope = focus.scope === 'project' ? 'Project queue' : QUEUE_MODE_LABEL;
  if (focus.focused) return `<span class="focus-tag is-focused" aria-label="${scope}: number ${focus.position}, active">#${focus.position} active</span>`;
  if (focus.beside) return `<span class="focus-tag" aria-label="${scope}: number ${focus.position}, started beside active run">#${focus.position} started</span>`;
  if (focus.paused) return `<span class="focus-tag is-paused" aria-label="${scope}: number ${focus.position}, paused">#${focus.position}</span>`;
  return `<span class="focus-tag" aria-label="${scope}: number ${focus.position} in the queue">#${focus.position}</span>`;
}

// A run started from Servers' Set up with my agent or Fix with my agent.
const SERVERS_TASK_LABELS = { setup: 'Setting up dev server', fix: 'Fixing dev server' };
export function serversTaskTagHtml(meta) {
  const label = SERVERS_TASK_LABELS[meta?.serversTask?.kind];
  return label ? `<span class="servers-task-tag">${label}</span>` : '';
}

// owner/repo#number for a GitHub pull request URL, including links to one of
// its reviews, comments, files or commits; '' for anything else.
export function pullRequestKey(url) {
  const match = String(url || '').match(/^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)(?:[/?#]|$)/i);
  return match ? `${match[1]}/${match[2]}#${match[3]}`.toLowerCase() : '';
}

const githubCommit = url => String(url || '').match(/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/commit\/([0-9a-f]{40,64})$/)?.[1];

export function pushedMerge(meta) {
  const status = meta.deliveryStatus;
  if (!isMerged(meta) || status?.pushed !== true) return null;
  const commit = githubCommit(status.commitUrl);
  if (commit && meta.mergeCommit && !commit.startsWith(meta.mergeCommit)) return null;
  return { commit, url: commit ? status.commitUrl : '' };
}

function pushedTagHtml({ commit, url }, merged = false) {
  const label = merged ? 'Merged and pushed' : 'pushed';
  const cls = merged ? 'merged-tag' : 'pushed-tag';
  const title = 'This run’s changes are upstream';
  const name = merged ? 'Merged and pushed. Open merge' : 'Open pushed';
  return commit
    ? `<a class="${cls}" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${title}" aria-label="${name} commit ${commit.slice(0, 7)} on GitHub">${label} ↗</a>`
    : `<span class="${cls}" title="${title}">${label}</span>`;
}

export function deliveryTagHtml(meta, { linkLive = true, withPushed = true, files = [], working = runState(meta, files).key === 'working' } = {}) {
  const status = meta.deliveryStatus && typeof meta.deliveryStatus === 'object' ? meta.deliveryStatus : {};
  const upstream = withPushed && pushedMerge(meta);
  const merged = upstream ? pushedTagHtml(upstream, true)
    : withPushed && isMerged(meta) ? '<span class="merged-tag" title="This run’s changes are merged">Merged</span>' : '';
  const pushed = withPushed && !merged && !resolvePrUrls(meta).urls.length;
  return merged + liveOrPushedTagHtml(status, { linkLive, withPushed: pushed, working });
}
function liveOrPushedTagHtml(status, { linkLive, withPushed, working }) {
  if (!working && status.live && typeof status.live === 'object') {
    const label = typeof status.live.label === 'string' ? status.live.label : 'deployment';
    let liveHref = '';
    let liveHost = '';
    try {
      const parsed = new URL(status.live.url);
      if (['https:', 'http:'].includes(parsed.protocol) && !parsed.username && !parsed.password) {
        liveHref = parsed.href;
        liveHost = parsed.host;
      }
    } catch (_) { /* A running desktop app has no deployment URL, so it links the run's commit. */ }
    const title = esc(liveHost ? `Live in ${label} (${liveHost})` : `Live in ${label}`);
    if (!linkLive) return `<span class="live-tag" title="${title}">live</span>`;
    const link = (href, name) => `<a class="live-tag" href="${esc(href)}" target="_blank" rel="noopener noreferrer" title="${title}" aria-label="${esc(name)}">live ↗</a>`;
    if (liveHref) return link(liveHref, `Open live ${label} deployment`);
    const commit = githubCommit(status.live.commitUrl);
    return commit
      ? link(status.live.commitUrl, `Open live commit ${commit.slice(0, 7)} on GitHub`)
      : `<span class="live-tag" title="${title}">live</span>`;
  }
  if (!withPushed || status.pushed !== true) return '';
  return pushedTagHtml({ commit: githubCommit(status.commitUrl), url: status.commitUrl });
}
// Manual status set is locked only while the run's live session is actually
// working. Idle sessions are safe to override; unknown activity stays locked —
// the heartbeat may not have a signal, and claiming idle while the agent may
// still be working is the worse failure.
export const statusSetLocked = meta =>
  (meta.sessionAlive === true && sessionActivity(meta) !== 'idle')
  || meta.headlessTurn?.state === 'running';
export function applyStatusPatch(meta, status) {
  if (!meta || !status) return;
  if (meta.lifecycleVersion == null && status !== 'cancelled' && !meta.outcome) {
    meta.lifecycleVersion = 4;
    if (!meta.route) meta.route = 'minimal-shell';
    if (!meta.gatedPhases && meta.mode === 'gated') meta.mode = 'quick';
  }
  meta.status = status;
  if (['complete', 'merged', 'merged-to-parent'].includes(status)) meta.phase = 'done';
  else if (['running', 'escalated'].includes(status) && meta.phase === 'done') {
    meta.phase = meta.branch ? 'ship' : 'plan';
    if (status === 'running') delete meta.noDiffCompletion;
  }
  if (isHeadlessRun(meta) && ['complete', 'merged', 'merged-to-parent', 'cancelled'].includes(status)
      && meta.headlessTurn?.state !== 'running') {
    meta.sessionAlive = false;
    delete meta.sessionActivity;
  }
}
export const stateWantHtml = state => (state?.want ? `<span class="state-want">${esc(state.wantJoin ?? ' · ')}${esc(state.want)}</span>` : '');
// A merged run with steps left keeps the orange of needing you for its steps,
// and says Merged in purple before them.
const mergedStepsHtml = state => `<span class="merged-word">${esc(state.label)}</span>`
  + `<span class="state-want">${esc(state.wantJoin ?? ' · ')}</span>${esc(state.want)}`;
export const runStateTagHtml = (state, standaloneLabel = '') => {
  const label = standaloneLabel ? esc(standaloneLabel)
    : state.merged && state.key === 'blocked' && state.want ? mergedStepsHtml(state)
      : esc(state.label) + stateWantHtml(state);
  const title = state.detail ? ` title="${esc(state.detail)}"` : '';
  const detail = state.detail && state.detail !== (standaloneLabel || state.label) ? `<span class="sr-only">: ${esc(state.detail)}</span>` : '';
  return `<span class="state-tag state-${state.key}" data-part="state-tag" data-state="${esc(state.key)}"${title}>${label}${detail}</span>`;
};
export const dotHtml = meta => {
  const state = runState(meta);
  const pulse = ['working', 'blocked', 'ready'].includes(state.key);
  const stock = `<span class="dot${pulse ? ' pulse' : ''}" data-part="status-lamp" data-state="${esc(state.key)}" style="background:${state.color}" aria-hidden="true"></span>`;
  return typeof renderThemeHtmlSlot === 'function'
    ? renderThemeHtmlSlot('statusLamp', { state: state.key, running: state.key === 'working', pulse, color: state.color, label: state.label }, stock, { part: 'status-lamp', state: state.key })
    : stock;
};
// A dot while the agent works, and nothing otherwise: between turns a message
// simply starts the next one, so there is no session state worth showing.
export const sessionStatusHtml = meta => {
  if (sessionStatus(meta) !== 'running') return '';
  const label = busyLabel(meta);
  const stock = `<span class="session-status running" title="${esc(label)}" data-part="status-lamp" data-state="working"><span class="dot pulse" aria-hidden="true"></span><span class="sr-only">${esc(label)}</span></span>`;
  return typeof renderThemeHtmlSlot === 'function'
    ? renderThemeHtmlSlot('statusLamp', { state: 'working', running: true, pulse: true, color: 'var(--green)', label }, stock, { part: 'status-lamp', state: 'working', srLabel: label })
    : stock;
};
// The lamp before a run's Needs you: Gate Orange, pulsing as Working's does,
// so a run waiting on the reader stands out in the list.
export const needsYouLampHtml = state => {
  const stock = '<span class="dot pulse needs-you-lamp" data-part="status-lamp" data-state="blocked" aria-hidden="true"></span>';
  return typeof renderThemeHtmlSlot === 'function'
    ? renderThemeHtmlSlot('statusLamp', { state: 'blocked', running: false, pulse: true, color: 'var(--orange)', label: state.label }, stock, { part: 'status-lamp', state: 'blocked' })
    : stock;
};

let firstPaintReady = false;
const firstPaintQueue = [];
function scheduleIdleTask(fn) {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(() => fn(), { timeout: 500 });
  else setTimeout(fn, 0);
}
export function markFirstPaintReady() {
  if (firstPaintReady) return;
  firstPaintReady = true;
  const flush = () => {
    while (firstPaintQueue.length) {
      const fn = firstPaintQueue.shift();
      scheduleIdleTask(fn);
    }
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(flush);
  else flush();
}
export function afterFirstPaint(fn, { timeout = 1500 } = {}) {
  if (typeof fn !== 'function') return;
  if (firstPaintReady) {
    scheduleIdleTask(fn);
    return;
  }
  let ran = false;
  let timer = 0;
  const run = () => {
    if (ran) return;
    ran = true;
    if (timer) clearTimeout(timer);
    try { fn(); } catch {}
  };
  firstPaintQueue.push(run);
  if (timeout > 0) timer = setTimeout(run, timeout);
}
