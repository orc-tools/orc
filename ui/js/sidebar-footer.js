// orc-ui: Sidebar navigation: the left rail, and the bar at the foot of the
// drawer on a phone.
// Plugins add their buttons here, items that do not fit move into More,
// buttons can be reordered by drag (or Settings ribbon), and non-pinned items
// can be hidden via right-click or Settings.

import { leaveDesign } from './design-window.js';
import { hideEmbeddedQa, showRunList } from './qa-host.js';
import { isQaPageHash } from './qa-launch.js';
import { bindContextMenu, hideContextMenu, placeContextMenu } from './context-menu.js';
import { orcRegisterOverlayCloser } from './panel-navigation.js';
import { $, foldSidebar, PANE_MOTION, runById, runs } from './core.js';
import { pictureIcon, pluginScreens, pluginViewHasSidebar } from './app-plugins.js';
import { announce, esc } from './dom-text.js';
import { DESKTOP_MEDIA, PHONE_MEDIA } from './layout-media.js';
import { reducedMotion } from './motion.js';
import { offerUndo } from './undo-history.js';
import {
  DEFAULT_NAV_ORDER, hiddenNavIds, hideNavItem, navLabelsOn, onNavPrefsChange,
  pinnedPluginIds, PINNED_NAV_IDS, pluginButtonId, setHiddenNavIds, setNavLabelsOn, showNavItem, UTILITY_NAV_IDS,
} from './sidebar-nav-prefs.js';

const footer = $('sidebar-footer');
const more = $('sidebar-more');
const expandBtn = $('rail-expand-btn');
const runsBtn = $('runs-btn');
const navMenu = $('nav-item-menu');

// One order for all of Orc in this browser, kept by each button's id and
// optional left-rail separator tokens.
const FOOTER_ORDER_KEY = 'orcSidebarFooterOrder';
const RAIL_SEPS_KEY = 'orcSidebarRailSeps';
const RAIL_SEP_PREFIX = '__rail_sep__:';
// A new sidebar starts in DEFAULT_NAV_ORDER. The left rail pins Settings and
// Stay awake with CSS, and ranked() brings Gallery up beside Activity.
const defaultRank = new Map(DEFAULT_NAV_ORDER.map((id, index) => [id, index]));
const arrivalOrder = new Map();
// The left rail groups its destinations: core views, then workspace tools
// with what the user pinned under Vaults, then integrations.
const RAIL_GROUPS = [
  ['runs-btn', 'qa-browser-btn', 'stats-btn', 'run-gallery-btn', 'evals-btn'],
  ['calendar-btn', 'vaults-btn', 'prs-btn', 'postgres-btn'],
];
const railGroupOf = new Map(RAIL_GROUPS.flatMap((ids, group) => ids.map(id => [id, group])));
// A vault, or a plugin with no button of its own, that the user put in the sidebar.
const isPin = item => /^(?:vault|plugin)-btn-/.test(buttonKey(item));
const railGroup = item => (isPin(item) ? railGroupOf.get('vaults-btn') : railGroupOf.get(item.id) ?? RAIL_GROUPS.length);
const DRAG_SLOP = 4;
const HOLD_MS = 350;
const HOLD_SLOP = 8;

const isPhone = () => window.matchMedia(PHONE_MEDIA).matches;
const isLeftRail = () => !isPhone();

const buttons = () => [...footer.children].filter(item => {
  if (item === more || item.hasAttribute('data-rail-chrome')) return false;
  if (!isLeftRail() && item === runsBtn) return false;
  return true;
});

const buttonKey = item => item.id || item.getAttribute('label') || '';
const isSepKey = key => typeof key === 'string' && key.startsWith(RAIL_SEP_PREFIX);
const isGroupSep = item => Boolean(item?.classList?.contains('rail-group-sep'));
const movableSeps = () => [...footer.querySelectorAll(':scope > .rail-group-sep')];
const nodeKey = item => (isGroupSep(item) ? item.dataset.sepId || '' : buttonKey(item));
const isMainButton = item => Boolean(item && !isGroupSep(item) && item !== runsBtn && !UTILITY_NAV_IDS.has(item.id));
const shown = item => !('overflowed' in item.dataset) && !('navHidden' in item.dataset) && item.getClientRects().length > 0;
const sepShown = sep => !('sepHidden' in sep.dataset) && sep.getClientRects().length > 0;
const collapsed = () => Boolean(footer.closest('[data-sidebar-collapsed]'));

const orderNodes = () => [...footer.children].filter(item => {
  if (isGroupSep(item)) return true;
  if (item === more || item.hasAttribute('data-rail-chrome')) return false;
  if (!isLeftRail() && item === runsBtn) return false;
  return true;
});

function savedOrder() {
  try {
    const order = JSON.parse(localStorage.getItem(FOOTER_ORDER_KEY) || '[]');
    return Array.isArray(order) ? order.filter(key => typeof key === 'string') : [];
  } catch { return []; }
}

// Unlike a disabled plugin's, these buttons will never come back. Drop just
// their ids from the saved order and hidden list, keeping separators.
const isRetired = key => key === 'servers-btn' || key === 'campaigns-btn' || key.startsWith('project-btn-');
const previousOrder = savedOrder();
if (previousOrder.some(isRetired)) {
  const kept = previousOrder.filter(key => !isRetired(key));
  try {
    if (kept.length) localStorage.setItem(FOOTER_ORDER_KEY, JSON.stringify(kept));
    else localStorage.removeItem(FOOTER_ORDER_KEY);
  } catch {}
}
hiddenNavIds().filter(isRetired).forEach(showNavItem);

function hasCustomSeps() {
  try {
    if (localStorage.getItem(RAIL_SEPS_KEY) === '1') return true;
  } catch {}
  return savedOrder().some(isSepKey);
}

function markSepsCustom() {
  try { localStorage.setItem(RAIL_SEPS_KEY, '1'); } catch {}
}

function nextSepId() {
  let max = 0;
  for (const key of [...savedOrder(), ...movableSeps().map(sep => sep.dataset.sepId || '')]) {
    if (!isSepKey(key)) continue;
    const num = Number(key.slice(RAIL_SEP_PREFIX.length));
    if (Number.isFinite(num) && num > max) max = num;
  }
  return `${RAIL_SEP_PREFIX}${max + 1}`;
}

function createRailSep(id) {
  const sep = document.createElement('div');
  sep.className = 'rail-sep rail-group-sep';
  sep.setAttribute('role', 'separator');
  sep.setAttribute('aria-orientation', 'horizontal');
  sep.setAttribute('aria-label', 'Navigation separator');
  sep.tabIndex = 0;
  sep.toggleAttribute('data-rail-chrome', true);
  sep.dataset.sepId = id;
  return sep;
}

// A plugin that is switched off keeps its place for when it comes back.
function saveOrder({ includeSeps = isLeftRail() && hasCustomSeps() } = {}) {
  if (includeSeps) {
    const keys = orderNodes().map(nodeKey).filter(Boolean);
    const absent = savedOrder().filter(key => !isSepKey(key) && !keys.includes(key));
    try { localStorage.setItem(FOOTER_ORDER_KEY, JSON.stringify([...keys, ...absent])); } catch {}
    return;
  }
  const keys = buttons().map(buttonKey).filter(Boolean);
  if (hasCustomSeps()) {
    const keySet = new Set(keys);
    let idx = 0;
    const merged = [];
    for (const key of savedOrder()) {
      if (isSepKey(key)) merged.push(key);
      else if (keySet.has(key)) merged.push(keys[idx++]);
      else merged.push(key);
    }
    while (idx < keys.length) merged.push(keys[idx++]);
    try { localStorage.setItem(FOOTER_ORDER_KEY, JSON.stringify(merged)); } catch {}
    return;
  }
  const absent = savedOrder().filter(key => !isSepKey(key) && !keys.includes(key));
  try { localStorage.setItem(FOOTER_ORDER_KEY, JSON.stringify([...keys, ...absent])); } catch {}
}

const nextButton = item => {
  let next = item.nextElementSibling;
  while (isGroupSep(next)) next = next.nextElementSibling;
  return next;
};

// Moves only the buttons out of place, ahead of More. A group divider
// between two buttons leaves them in place; syncGroupSeps moves it.
function arrange(wanted) {
  let cursor = more;
  for (let i = wanted.length - 1; i >= 0; i--) {
    const item = wanted[i];
    if (!item || item.parentElement !== footer || item === more) continue;
    if (nextButton(item) !== cursor) cursor.before(item);
    cursor = item;
  }
}

// Moves buttons and custom separators together ahead of More.
function arrangeNodes(wanted) {
  let cursor = more;
  for (let i = wanted.length - 1; i >= 0; i--) {
    const item = wanted[i];
    if (!item || item.parentElement !== footer || item === more) continue;
    if (item.nextElementSibling !== cursor) cursor.before(item);
    cursor = item;
  }
}

// Keeps left-rail separators synced: default group hairlines until edited,
// or user-placed separators with redundant edge/adjacent ones auto-hidden.
function syncGroupSeps() {
  if (drag?.active) return;
  if (!isLeftRail()) {
    if (!hasCustomSeps()) {
      for (const sep of movableSeps()) sep.remove();
    }
    return;
  }
  if (hasCustomSeps()) {
    const mainNodes = [...footer.children].filter(el => isGroupSep(el) || isMainButton(el));
    let seenVisibleButton = Boolean(runsBtn && shown(runsBtn));
    let prevVisibleWasSep = false;
    for (let i = 0; i < mainNodes.length; i++) {
      const el = mainNodes[i];
      if (isMainButton(el)) {
        if (shown(el)) {
          seenVisibleButton = true;
          prevVisibleWasSep = false;
        }
        continue;
      }
      const trailingButtons = mainNodes.slice(i + 1).filter(isMainButton);
      const hasVisibleAfter = trailingButtons.some(shown);
      const orphanedTrailing = trailingButtons.length > 0 && !hasVisibleAfter;
      const isDragged = Boolean(drag?.active && drag.item === el);
      const hide = !isDragged && (!seenVisibleButton || prevVisibleWasSep || orphanedTrailing);
      if (hide) el.dataset.sepHidden = '';
      else delete el.dataset.sepHidden;
      if (!hide) prevVisibleWasSep = true;
    }
    return;
  }
  const items = buttons().filter(item => !UTILITY_NAV_IDS.has(item.id) && shown(item));
  // runs-btn leads by its CSS order, wherever it sits among the others.
  items.sort((a, b) => (b === runsBtn) - (a === runsBtn));
  const starts = [];
  for (let i = 1; i < items.length; i++) {
    const group = railGroup(items[i]);
    const prev = railGroup(items[i - 1]);
    if (group < prev) { starts.length = 0; break; }
    if (group > prev) starts.push(items[i]);
  }
  const seps = movableSeps();
  starts.forEach((item, i) => {
    const wantedId = `${RAIL_SEP_PREFIX}${i + 1}`;
    let sep = seps[i];
    if (!sep) sep = createRailSep(wantedId);
    else if (sep.dataset.sepId !== wantedId) sep.dataset.sepId = wantedId;
    delete sep.dataset.sepHidden;
    if (sep.nextElementSibling !== item) item.before(sep);
  });
  for (const sep of seps.slice(starts.length)) sep.remove();
}

// Plugins put their buttons straight after Activity, and an order can have been
// saved before Gallery existed. Until it is moved, Gallery follows Activity on
// the rail. A phone's short row keeps its room for what is already there. What
// the user pins follows Vaults until they move it, in the order it was pinned.
function ranked(nodes, rank = new Map()) {
  const entries = nodes.map((item, index) => ({ item, index, rank: rank.get(nodeKey(item)) ?? Infinity }));
  const entry = id => entries.find(({ item }) => item.id === id);
  const vaults = entry('vaults-btn');
  if (vaults) {
    const pins = entries.filter(({ item, rank: at }) => at === Infinity && isPin(item));
    pins.forEach((pin, at) => Object.assign(pin, { rank: vaults.rank, index: vaults.index + (at + 1) / (pins.length + 1) }));
  }
  const gallery = entry('run-gallery-btn'), activity = entry('stats-btn');
  if (isLeftRail() && gallery?.rank === Infinity && activity) Object.assign(gallery, { rank: activity.rank, index: activity.index + .5 });
  return entries.sort((a, b) => (a.rank === b.rank ? 0 : a.rank - b.rank) || a.index - b.index).map(({ item }) => item);
}

// Buttons and separators the saved order names take their places; new plugin
// buttons join at the end. More stays last before the rail utility separator.
function applyOrder() {
  for (const item of buttons()) {
    const key = buttonKey(item);
    if (key && !arrivalOrder.has(key)) arrivalOrder.set(key, arrivalOrder.size);
  }
  const saved = savedOrder();
  const rank = new Map(saved.map((key, index) => [key, index]));
  if (hasCustomSeps()) {
    const savedSepIds = new Set(saved.filter(isSepKey));
    const existing = new Map(movableSeps().map(sep => [sep.dataset.sepId, sep]));
    for (const sepId of savedSepIds) {
      if (!existing.has(sepId)) {
        const sep = createRailSep(sepId);
        more.before(sep);
        existing.set(sepId, sep);
      }
    }
    for (const [sepId, sep] of existing) {
      if (!savedSepIds.has(sepId)) sep.remove();
    }
    arrangeNodes(ranked(orderNodes(), rank));
    return;
  }
  arrange(ranked(buttons(), rank));
}

function applyHidden() {
  const hidden = new Set(hiddenNavIds());
  for (const item of buttons()) {
    const key = buttonKey(item);
    const isHidden = Boolean(key && !PINNED_NAV_IDS.has(key) && hidden.has(key));
    if (isHidden) item.dataset.navHidden = '';
    else delete item.dataset.navHidden;
  }
}

// Themes hang decoration off the bar's edge, which scrollWidth counts, so
// each item's own rect decides whether the bar or rail fits.
function fits(includeMore = true) {
  if (isLeftRail()) {
    const padBottom = parseFloat(getComputedStyle(footer).paddingBottom) || 0;
    const edge = footer.getBoundingClientRect().bottom - padBottom;
    const visible = [...footer.children].filter(item => (includeMore || item !== more) && item.getClientRects().length > 0);
    return !visible.length || Math.max(...visible.map(item => item.getBoundingClientRect().bottom)) <= edge + 0.5;
  }
  const candidates = includeMore ? [...footer.children] : buttons();
  const visible = candidates.filter(item => !item.hasAttribute('data-rail-chrome') && item.getClientRects().length);
  const edge = footer.getBoundingClientRect().right - (parseFloat(getComputedStyle(footer).paddingRight) || 0);
  return !visible.length || visible.at(-1).getBoundingClientRect().right <= edge + 0.5;
}

const overflowed = () => [...footer.querySelectorAll(':scope > [data-overflowed]')];

// Each button names itself for captions and tooltips.
const captionText = item => {
  if (item.id === 'stay-awake') return isLeftRail() ? (item.getAttribute('aria-label') || 'Stay awake') : (item.dataset.caption || 'Awake');
  return item.dataset.caption || item.getAttribute('label') || item.getAttribute('aria-label') || '';
};
// A toggle's title says its state ("Stay awake: off"); its name alone does not.
const menuText = item => item.getAttribute('label') || item.title || item.getAttribute('aria-label') || '';

function caption(item) {
  const text = captionText(item);
  let span = item.querySelector(':scope > .footer-caption');
  if (!text) { span?.remove(); return; }
  if (!span) {
    span = document.createElement('span');
    span.className = 'footer-caption';
    span.setAttribute('aria-hidden', 'true');
    item.append(span);
  }
  if (span.textContent !== text) span.textContent = text;
}

const rowButtons = new WeakMap();

function menuRow(item, row) {
  const href = item.getAttribute('href');
  if (!row || row.matches('a') !== Boolean(href)) {
    row = document.createElement(href ? 'a' : 'button');
    if (!href) {
      row.type = 'button';
      row.addEventListener('click', () => item.click());
    }
    // Swipes scroll More. A held row owns the gesture even after it leaves the menu.
    row.addEventListener('touchmove', event => {
      if (drag?.active && event.cancelable) event.preventDefault();
    }, { passive: false });
    row.setAttribute('role', 'menuitem');
    row.append(document.createElement('span'));
    rowButtons.set(row, item);
  }
  if (href && row.getAttribute('href') !== href) row.href = href;
  const icon = item.querySelector('svg');
  const oldIcon = row.querySelector('svg');
  if (!icon) oldIcon?.remove();
  else if (!icon.isEqualNode(oldIcon)) {
    oldIcon?.remove();
    row.prepend(icon.cloneNode(true));
  }
  const label = menuText(item);
  if (row.lastElementChild.textContent !== label) row.lastElementChild.textContent = label;
  return row;
}

const menuRows = () => [...more.querySelectorAll('[role="menuitem"]')];
let startupItems = null;

function fillMenu() {
  for (const row of menuRows()) row.remove();
  more.append(...(startupItems || overflowed()).map(item => menuRow(item)));
}

function syncOpenMenu(items) {
  const rows = menuRows();
  const focused = rows.find(row => row === document.activeElement);
  const byButton = new Map(rows.map(row => [rowButtons.get(row), row]));
  const wanted = items.map(item => menuRow(item, byButton.get(item)));
  if (wanted.length === rows.length && wanted.every((row, index) => row === rows[index])) return;

  for (const row of rows) if (!wanted.includes(row)) row.remove();
  let next = null;
  for (let index = wanted.length - 1; index >= 0; index--) {
    const row = wanted[index];
    if (row.parentElement !== more || row.nextElementSibling !== next) more.insertBefore(row, next);
    next = row;
  }

  if (!focused) return;
  const focus = wanted.includes(focused) ? focused : wanted[0];
  queueMicrotask(() => {
    if (!more.open || focus.parentElement !== more) return;
    if (document.activeElement === document.body) focus.focus({ preventScroll: true });
    if (document.activeElement === focus) {
      for (const row of menuRows()) row.tabIndex = row === focus ? 0 : -1;
    }
  });
}

let drag = null;
let pinned = null;

const isLink = item => item.matches('orc-icon-button[href]');
const OWN_LINKS = new Set(['settings-btn', 'stats-btn']);

function leavingFirst(items) {
  const candidates = items.filter(item => {
    if (item === pinned || 'navHidden' in item.dataset || !item.getClientRects().length) return false;
    if (isLeftRail() && PINNED_NAV_IDS.has(item.id)) return false;
    return true;
  }).reverse();
  if (isLeftRail()) {
    const main = candidates.filter(item => !UTILITY_NAV_IDS.has(item.id));
    const utils = candidates.filter(item => UTILITY_NAV_IDS.has(item.id));
    if (savedOrder().length) return [...main, ...utils];
    const links = main.filter(isLink);
    const kept = links.filter(item => 'keep' in item.dataset);
    const own = links.filter(item => OWN_LINKS.has(item.id) && !kept.includes(item));
    const plugins = links.filter(item => !own.includes(item) && !kept.includes(item));
    return [...plugins, ...own, ...kept, ...main.filter(item => !isLink(item)), ...utils];
  }
  if (savedOrder().length) return candidates;
  const movable = candidates.filter(item => item !== items[0]);
  const links = movable.filter(isLink);
  const kept = links.filter(item => 'keep' in item.dataset);
  const own = links.filter(item => OWN_LINKS.has(item.id) && !kept.includes(item));
  const plugins = links.filter(item => !own.includes(item) && !kept.includes(item));
  return [...plugins, ...own, ...kept, ...movable.filter(item => !isLink(item))];
}

function syncExpandButton() {
  if (!expandBtn) return;
  const expanded = navLabelsOn();
  const label = expanded ? 'Minimize navigation' : 'Expand navigation';
  const expStr = String(expanded);
  if (expandBtn.getAttribute('aria-expanded') !== expStr) expandBtn.setAttribute('aria-expanded', expStr);
  if (expandBtn.getAttribute('aria-label') !== label) expandBtn.setAttribute('aria-label', label);
  if (expandBtn.title !== label) expandBtn.title = label;
  const span = expandBtn.querySelector('.footer-caption');
  const shortLabel = expanded ? 'Minimize' : 'Expand';
  if (span && span.textContent !== shortLabel) span.textContent = shortLabel;
}

// Logs still open outside the workspace, but no rail button represents them.
const isServerLogsHash = hash => hash === 'servers' || hash.startsWith('servers/');

function syncActiveDestination() {
  const hash = (typeof location !== 'undefined' ? location.hash.slice(1) : '') || '';
  const items = buttons().filter(item => !('navHidden' in item.dataset));
  let matched = null;
  if (document.documentElement.hasAttribute('data-qa-open') || isQaPageHash(hash)) {
    matched = $('qa-browser-btn');
  } else if (hash === 'settings' || hash.startsWith('settings/') || hash === 'changelog' || hash === 'instructions') {
    matched = $('settings-btn');
  } else if (hash === 'stats' || hash === 'timings' || hash.startsWith('stats/')) {
    matched = $('stats-btn');
  } else {
    // The longest address wins: a project with its own button is also under Projects.
    let longest = 0;
    for (const item of items) {
      const at = (item.getAttribute('href') || '').replace(/^#/, '');
      if (at.length > longest && (hash === at || hash.startsWith(`${at}/`))) [matched, longest] = [item, at.length];
    }
  }
  // A plugin that is only on the Vaults page is part of it.
  matched ||= pluginScreens().some(({ folder, href }) => folder && `#${hash}/`.startsWith(`${href}/`)) && $('vaults-btn');
  if (!matched && isLeftRail() && !isServerLogsHash(hash) && !document.documentElement.hasAttribute('data-qa-steps')) matched = runsBtn;
  for (const item of items) {
    const active = item === matched;
    if (active) {
      if (!item.hasAttribute('data-nav-active')) item.setAttribute('data-nav-active', '');
      if (item.getAttribute('aria-current') !== 'page') item.setAttribute('aria-current', 'page');
    } else {
      if (item.hasAttribute('data-nav-active')) item.removeAttribute('data-nav-active');
      if (item.hasAttribute('aria-current')) item.removeAttribute('aria-current');
    }
  }
}

let layoutQueued = false;
function layout() {
  const before = startupItems || overflowed();
  applyHidden();
  const items = buttons();
  for (const item of items) {
    caption(item);
    delete item.dataset.overflowed;
  }
  syncExpandButton();
  syncActiveDestination();
  syncGroupSeps();

  // A slow plugin must not strand the destinations that already work. Offer
  // them in More until the rail settles, without replacing a menu in use.
  const root = document.documentElement;
  const rail = isLeftRail() && !root.hasAttribute('data-focus-mode');
  if (rail && !root.hasAttribute('data-plugins-ready')) {
    startupItems = items.filter(item => !PINNED_NAV_IDS.has(item.id) && !item.hidden && !('navHidden' in item.dataset));
  } else if (startupItems && (!rail || (!more.open && !more.matches(':hover, :focus-within')))) {
    startupItems = null;
    more.hidden = true;
  }
  footer.toggleAttribute('data-startup-menu', Boolean(startupItems));
  more.hidden = startupItems ? !startupItems.length : fits(false);
  if (!more.hidden && !fits()) {
    for (const item of leavingFirst(items)) {
      item.dataset.overflowed = '';
      syncGroupSeps();
      if (fits()) break;
    }
  }
  if (!savedOrder().length && !hasCustomSeps() && !drag?.active) {
    const out = item => 'overflowed' in item.dataset;
    // On the rail a button in More keeps its place, so one that comes back is
    // still among its own group and the dividers hold. A phone's row moves
    // them to the end for dragging.
    const order = rail ? defaultButtons(items) : [...items.filter(item => !out(item)), ...items.filter(out)];
    // The same rule applyOrder() uses: two answers would move Gallery for ever.
    arrange(ranked(order));
  }
  // A group the More menu took leaves no divider of its own behind.
  syncGroupSeps();
  const after = startupItems || overflowed();
  if (more.open && after.length) {
    if (!startupItems) syncOpenMenu(after);
    return;
  }
  more.close('programmatic', false);
  if (after.length === before.length && after.every(item => before.includes(item))) return;
  fillMenu();
}

for (const type of ['pointerdown', 'keydown']) {
  more.addEventListener(type, () => { if (!more.open) fillMenu(); }, true);
}
for (const type of ['close', 'pointerleave', 'focusout']) {
  more.addEventListener(type, () => {
    if (startupItems && document.documentElement.hasAttribute('data-plugins-ready')) queueMicrotask(layout);
  });
}
orcRegisterOverlayCloser('sidebar-more', () => more.close?.('programmatic', false));

// ---- Expand / Minimize left rail motion ------------------------------------

let navMotion = null;
function stopNavMotion() {
  navMotion?.forEach(animation => animation.cancel());
  navMotion = null;
  document.documentElement.removeAttribute('data-nav-motion');
}

export function toggleNavLabelsAnimated() {
  const want = !navLabelsOn();
  if (!isLeftRail() || reducedMotion()) {
    stopNavMotion();
    setNavLabelsOn(want);
    return;
  }
  const root = document.documentElement;
  const sidebar = $('run-sidebar');
  const moving = !!navMotion;
  const captions = [...footer.querySelectorAll('.rail-brand-word, .footer-caption, .rail-count')];
  const fromWidth = footer.getBoundingClientRect().width;
  const fromSidebarWidth = sidebar.getBoundingClientRect().width;
  const fromOpacity = captions.map(el => (moving ? Number(getComputedStyle(el).opacity) : want ? 0 : 1));
  stopNavMotion();
  setNavLabelsOn(want);
  const toWidth = footer.getBoundingClientRect().width;
  const toSidebarWidth = sidebar.getBoundingClientRect().width;
  root.setAttribute('data-nav-motion', '');
  const timing = { ...PANE_MOTION, fill: 'both' };
  const animations = [
    footer.animate({ width: [`${fromWidth}px`, `${toWidth}px`] }, timing),
    sidebar.animate({ width: [`${fromSidebarWidth}px`, `${toSidebarWidth}px`] }, timing),
    ...captions.map((el, index) => el.animate({ opacity: [fromOpacity[index], want ? 1 : 0] }, timing)),
  ];
  navMotion = animations;
  animations[0].finished.then(() => {
    if (navMotion === animations) {
      stopNavMotion();
      layout();
    }
  }, () => {});
}

footer?.addEventListener('click', event => {
  const link = event.target?.closest?.('a[href], orc-icon-button[href]');
  if (!link) return;
  const target = (link.getAttribute('href') || '').replace(/^#/, '');
  if (isLeftRail() && target && pluginViewHasSidebar(target)
    && document.documentElement.hasAttribute('data-sidebar-collapsed')) {
    foldSidebar(false, { save: true });
  }
  if (!document.documentElement.hasAttribute('data-qa-open') || link.id === 'qa-browser-btn') return;
  hideEmbeddedQa({ restoreFocus: false, restoreHash: false });
});
window.addEventListener('orc:qa-visibility', () => syncActiveDestination());
document.addEventListener('orc:qa-steps', () => syncActiveDestination());

expandBtn?.addEventListener('click', toggleNavLabelsAnimated);

// Tapping an icon leaves both :hover and :focus-within over the run list.
// Keyboard focus lives on the button inside the icon's shadow root.
footer.addEventListener('pointerover', event => {
  footer.toggleAttribute('data-touch', event.pointerType === 'touch');
});
footer.addEventListener('focusin', event => {
  if (event.composedPath()[0].matches(':focus-visible')) footer.removeAttribute('data-touch');
});

// A list refresh records the current page (even a plugin) as lastActiveRunId.
// Remember the run we left independently of redraws and visits to other tools.
let returnRunId = null;
window.addEventListener('hashchange', event => {
  syncActiveDestination();
  if (!event.oldURL) return;
  const previous = new URL(event.oldURL).hash.slice(1).split('/')[0];
  let id;
  try { id = decodeURIComponent(previous); } catch { return; }
  if (runById(id)) returnRunId = id;
});

runsBtn?.addEventListener('click', () => {
  if (document.documentElement.hasAttribute('data-qa-open')) {
    hideEmbeddedQa();
    // A session opened from the QA page returns there; Runs goes on to a run.
    if (!isQaPageHash(location.hash.slice(1))) return;
  }
  if (leaveDesign()) return;
  const swapped = showRunList();
  if (document.documentElement.hasAttribute('data-sidebar-collapsed')) {
    foldSidebar(false, { save: !swapped });
  }
  const hash = location.hash.slice(1);
  const onNonRun = isQaPageHash(hash) || hash === 'settings' || hash.startsWith('settings/') || hash === 'stats' || hash.startsWith('stats/')
    || isServerLogsHash(hash) || hash === 'changelog' || hash === 'instructions'
    || buttons().some(item => {
      const target = (item.getAttribute('href') || '').replace(/^#/, '');
      return target && !['settings', 'stats'].includes(target)
        && (hash === target || hash.startsWith(`${target}/`));
    });
  if (onNonRun) {
    const run = runById(returnRunId) || runs[0];
    location.hash = run ? encodeURIComponent(run.id) : 'new';
  }
});

// ---- Moving buttons and separators ------------------------------------------

function buttonAt(target) {
  let node = target;
  while (node && node.parentElement !== footer) node = node.parentElement;
  if (!node || node === more || node.hasAttribute('data-rail-chrome')) return null;
  return node;
}

function sepAt(target) {
  let node = target;
  while (node && node.parentElement !== footer) node = node.parentElement;
  return isGroupSep(node) ? node : null;
}

function announcePlace(item) {
  if (isGroupSep(item)) {
    announce('Separator moved');
    return;
  }
  const items = buttons();
  announce(`${captionText(item) || menuText(item)} moved to ${items.indexOf(item) + 1} of ${items.length}`);
}

function place(element, axis) {
  const rect = element.getBoundingClientRect();
  const shift = new DOMMatrixReadOnly(getComputedStyle(element).transform);
  return axis === 'x'
    ? { start: rect.left - shift.m41, size: rect.width }
    : { start: rect.top - shift.m42, size: rect.height };
}

const edge = (element, axis) => element.getBoundingClientRect()[axis === 'x' ? 'left' : 'top'];

function slide(elements, axis, change) {
  const first = new Map(elements.map(element => [element, edge(element, axis)]));
  change();
  if (reducedMotion()) return;
  for (const element of elements) {
    for (const animation of element.getAnimations()) animation.cancel();
    const delta = first.get(element) - edge(element, axis);
    if (Math.abs(delta) < 0.5) continue;
    const from = axis === 'x' ? `translateX(${delta}px)` : `translateY(${delta}px)`;
    element.animate([{ transform: from }, { transform: 'none' }], { duration: 160, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  }
}

function landingBefore(others, axis, pointer) {
  return others.find(element => {
    const { start, size } = place(element, axis);
    return pointer < start + size / 2;
  }) || null;
}

function land(moving, before, last) {
  if (before ? moving.nextElementSibling === before : !last || moving.previousElementSibling === last) return false;
  if (before) before.before(moving);
  else last.after(moving);
  return true;
}

function liftedCopy(item) {
  const ghost = document.createElement('div');
  ghost.className = 'footer-drag-ghost';
  if (isGroupSep(item)) {
    ghost.classList.add('is-rail-sep');
    if (navLabelsOn()) ghost.classList.add('is-rail-expanded');
    ghost.setAttribute('aria-hidden', 'true');
    const line = document.createElement('span');
    line.className = 'footer-drag-ghost-line';
    ghost.append(line);
    document.body.append(ghost);
    return ghost;
  }
  if (isLeftRail() && navLabelsOn()) ghost.classList.add('is-rail-expanded');
  ghost.setAttribute('aria-hidden', 'true');
  const icon = item.querySelector('svg')?.cloneNode(true);
  const label = document.createElement('span');
  label.className = 'footer-caption';
  label.textContent = captionText(item);
  ghost.append(...[icon, label].filter(Boolean));
  document.body.append(ghost);
  return ghost;
}

function moveGhost() {
  drag.ghost.style.transform = `translate(${drag.x - drag.grabX}px, ${drag.y - drag.grabY}px)`;
}

function beginDrag() {
  clearTimeout(drag.timer);
  drag.active = true;
  drag.order = orderNodes();
  (drag.row || drag.item).dataset.dragSlot = '';
  if (!drag.row && !drag.isSep) pinned = drag.item;
  drag.ghost = liftedCopy(drag.item);
  const ghostRect = drag.ghost.getBoundingClientRect();
  const itemRect = drag.item.getBoundingClientRect();
  drag.grabX = (drag.row || drag.isSep) ? ghostRect.width / 2 : drag.startX - itemRect.left;
  drag.grabY = (drag.row || drag.isSep) ? ghostRect.height / 2 : (drag.startY - itemRect.top) + 10;
  document.documentElement.toggleAttribute('data-footer-dragging', true);
  moveGhost();
}

function overRow() {
  const rect = footer.getBoundingClientRect();
  return drag.x >= rect.left - 6 && drag.x <= rect.right + 6 && drag.y >= rect.top - 6 && drag.y <= rect.bottom + 6;
}

function sepSlots(movingSep) {
  const mainNodes = [...footer.children].filter(el => {
    if (el === movingSep) return false;
    if (isGroupSep(el)) return sepShown(el);
    return isMainButton(el) && shown(el);
  });
  const mainButtons = mainNodes.filter(isMainButton);
  if (!mainButtons.length) return [];
  const slots = [];
  for (let i = 0; i <= mainButtons.length; i++) {
    const prevBtn = i > 0 ? mainButtons[i - 1] : null;
    const nextBtn = i < mainButtons.length ? mainButtons[i] : null;
    const startIdx = prevBtn ? mainNodes.indexOf(prevBtn) + 1 : 0;
    const endIdx = nextBtn ? mainNodes.indexOf(nextBtn) : mainNodes.length;
    if (mainNodes.slice(startIdx, endIdx).some(isGroupSep)) continue;
    let y;
    if (!prevBtn) {
      y = place(nextBtn, 'y').start;
    } else if (!nextBtn) {
      const prevRect = place(prevBtn, 'y');
      y = prevRect.start + prevRect.size;
    } else {
      const prevRect = place(prevBtn, 'y');
      const nextRect = place(nextBtn, 'y');
      y = (prevRect.start + prevRect.size + nextRect.start) / 2;
    }
    slots.push({ before: nextBtn, last: prevBtn, y });
  }
  return slots;
}

function trackSep() {
  const slots = sepSlots(drag.item);
  if (!slots.length) return;
  let best = slots[0];
  let bestDist = Math.abs(best.y - drag.y);
  for (let i = 1; i < slots.length; i++) {
    const dist = Math.abs(slots[i].y - drag.y);
    if (dist < bestDist) { best = slots[i]; bestDist = dist; }
  }
  const sliding = [...footer.children].filter(el => el !== drag.item
    && (el === more || (isGroupSep(el) && sepShown(el)) || (isMainButton(el) && shown(el)))
    && el.getClientRects().length);
  slide(sliding, 'y', () => land(drag.item, best.before, best.last));
}

function trackRow() {
  const left = isLeftRail();
  const axis = left ? 'y' : 'x';
  const pointer = left ? drag.y : drag.x;
  const others = left
    ? [...footer.children].filter(other => {
        if (other === drag.item) return false;
        if (isGroupSep(other)) return sepShown(other);
        return isMainButton(other) && shown(other);
      })
    : buttons().filter(other => other !== drag.item && shown(other));
  const before = landingBefore(others, axis, pointer);
  const sliding = [...others, more].filter(element => element.getClientRects().length);
  slide(sliding, axis, () => land(drag.item, before, others.at(-1)));
}

function trackMenu() {
  const others = menuRows().filter(row => row !== drag.row);
  const before = landingBefore(others, 'y', drag.y);
  const last = others.at(-1);
  slide(others, 'y', () => {
    if (land(drag.row, before, last)) land(drag.item, before && rowButtons.get(before), last && rowButtons.get(last));
  });
}

function bringOutOfMenu() {
  delete drag.row.dataset.dragSlot;
  drag.row = null;
  more.close('programmatic', false);
  pinned = drag.item;
  drag.item.dataset.dragSlot = '';
  const left = isLeftRail();
  const axis = left ? 'y' : 'x';
  const others = left
    ? [...footer.children].filter(other => other !== drag.item && (isGroupSep(other) ? sepShown(other) : (isMainButton(other) && shown(other))))
    : buttons().filter(other => other !== drag.item && shown(other));
  land(drag.item, landingBefore(others, axis, left ? drag.y : drag.x), others.at(-1));
  layout();
}

function track() {
  moveGhost();
  if (drag.isSep) trackSep();
  else if (drag.row && overRow()) bringOutOfMenu();
  else if (drag.row) trackMenu();
  else trackRow();
}

const DRAG_EVENTS = ['pointermove', 'pointerup', 'pointercancel', 'keydown'];

function endDrag(keep) {
  const { item, row, ghost, active, timer, order } = drag;
  clearTimeout(timer);
  drag = null;
  pinned = null;
  for (const type of DRAG_EVENTS) window.removeEventListener(type, dragListeners[type], true);
  if (!active) return;
  ghost.remove();
  delete item.dataset.dragSlot;
  if (row) delete row.dataset.dragSlot;
  document.documentElement.removeAttribute('data-footer-dragging');
  if (!keep) {
    arrangeNodes(order);
    layout();
    return;
  }
  if (isLeftRail()) markSepsCustom();
  saveOrder();
  layout();
  announcePlace(item);
}

function swallowClick() {
  const swallow = event => { event.preventDefault(); event.stopImmediatePropagation(); };
  window.addEventListener('click', swallow, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', swallow, true), 0);
}

const dragListeners = {
  pointermove(event) {
    if (event.pointerId !== drag.pointerId) return;
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (!drag.active) {
      const moved = Math.hypot(drag.x - drag.startX, drag.y - drag.startY);
      if (drag.touch) { if (moved > HOLD_SLOP) endDrag(false); return; }
      if (moved < DRAG_SLOP) return;
      beginDrag();
    }
    event.preventDefault();
    track();
  },
  pointerup(event) {
    if (event.pointerId !== drag.pointerId) return;
    const { active, touch, item, row, startX, startY, x, y } = drag;
    // Held and let go where it was, a button stays put and may have more to show.
    const held = active && touch && Math.hypot(x - startX, y - startY) < HOLD_SLOP;
    if (active) swallowClick();
    endDrag(!held);
    if (held) item.dispatchEvent(new CustomEvent('orc:nav-held', { detail: { anchor: row?.isConnected ? row : item } }));
  },
  pointercancel(event) {
    if (event.pointerId === drag.pointerId) endDrag(false);
  },
  keydown(event) {
    if (event.key !== 'Escape' || !drag.active) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    swallowClick();
    endDrag(false);
  },
};

footer.addEventListener('pointerdown', event => {
  if (drag || event.button !== 0 || !event.isPrimary) return;
  if (!isLeftRail() && collapsed()) return;
  const sep = isLeftRail() ? sepAt(event.target) : null;
  if (sep) {
    drag = {
      item: sep, isSep: true, row: null, pointerId: event.pointerId,
      startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY,
      touch: event.pointerType === 'touch', active: false, timer: 0,
    };
    if (drag.touch) drag.timer = setTimeout(() => { if (drag && !drag.active) beginDrag(); }, HOLD_MS);
    for (const type of DRAG_EVENTS) window.addEventListener(type, dragListeners[type], true);
    return;
  }
  const row = event.target.closest?.('[role="menuitem"]');
  const fromMenu = Boolean(row && rowButtons.has(row));
  if (fromMenu && startupItems) return;
  const item = fromMenu ? rowButtons.get(row) : buttonAt(event.target);
  if (!item) return;
  if (!fromMenu && isLeftRail() && (PINNED_NAV_IDS.has(item.id) || UTILITY_NAV_IDS.has(item.id))) return;
  drag = {
    item, isSep: false, row: fromMenu ? row : null, pointerId: event.pointerId,
    startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY,
    touch: event.pointerType === 'touch', active: false, timer: 0,
  };
  if (drag.touch) drag.timer = setTimeout(() => { if (drag && !drag.active) beginDrag(); }, HOLD_MS);
  for (const type of DRAG_EVENTS) window.addEventListener(type, dragListeners[type], true);
});

footer.addEventListener('dragstart', event => event.preventDefault(), true);
footer.addEventListener('contextmenu', event => {
  if (drag?.touch) { event.preventDefault(); return; }
  if (isLeftRail()) {
    const sep = sepAt(event.target);
    if (sep) {
      event.preventDefault();
      openSepMenu(sep, event.clientX, event.clientY);
      return;
    }
    if (event.target === footer) {
      event.preventDefault();
      openEmptyRailMenu(event.clientX, event.clientY);
      return;
    }
  }
  const item = buttonAt(event.target);
  if (!item) return;
  event.preventDefault();
  openNavMenu(item, event.clientX, event.clientY);
});

footer.addEventListener('keydown', event => {
  if (!event.altKey || event.metaKey || event.ctrlKey || event.shiftKey || drag) return;
  if (!isLeftRail() && collapsed()) return;
  const left = isLeftRail();
  const step = (left ? { ArrowUp: -1, ArrowDown: 1 } : { ArrowLeft: -1, ArrowRight: 1 })[event.key];
  if (!step) return;
  const sep = left ? sepAt(event.target) : null;
  if (sep) {
    event.preventDefault();
    const slots = sepSlots(sep);
    if (!slots.length) return;
    const nextVisBtn = (() => {
      let cur = sep.nextElementSibling;
      while (cur) {
        if (isMainButton(cur) && shown(cur)) return cur;
        cur = cur.nextElementSibling;
      }
      return null;
    })();
    const curIdx = slots.findIndex(slot => slot.before === nextVisBtn);
    const target = curIdx >= 0 ? slots[curIdx + step] : null;
    if (!target) return;
    land(sep, target.before, target.last);
    markSepsCustom();
    saveOrder();
    layout();
    sep.focus();
    announcePlace(sep);
    return;
  }
  const item = buttonAt(event.target);
  if (!item) return;
  if (left && (PINNED_NAV_IDS.has(item.id) || UTILITY_NAV_IDS.has(item.id))) return;
  event.preventDefault();
  const items = left
    ? [...footer.children].filter(el => (isGroupSep(el) && sepShown(el)) || (isMainButton(el) && shown(el)))
    : buttons();
  const neighbour = items[items.indexOf(item) + step];
  if (!neighbour) return;
  if (step < 0) item.after(neighbour);
  else item.before(neighbour);
  if (left) markSepsCustom();
  saveOrder();
  layout();
  if ('overflowed' in item.dataset) more.focus();
  announcePlace(item);
});

// ---- Right-click navigation & separator menu (#nav-item-menu) ---------------

let navMenuState = null;

function visibleMainNodes() {
  return [...footer.children].filter(el => (isGroupSep(el) && sepShown(el)) || (isMainButton(el) && shown(el)));
}

function hasVisibleSepBelow(item) {
  const nodes = visibleMainNodes();
  if (item === runsBtn) return isGroupSep(nodes[0]);
  const index = nodes.indexOf(item);
  return index >= 0 && isGroupSep(nodes[index + 1]);
}

function hasVisibleSepAtEnd() {
  const nodes = visibleMainNodes();
  return nodes.length > 0 && isGroupSep(nodes.at(-1));
}

function addSeparatorAfter(item) {
  markSepsCustom();
  const sep = createRailSep(nextSepId());
  if (item === runsBtn) {
    const firstMain = [...footer.children].find(el => isGroupSep(el) || isMainButton(el));
    if (firstMain) firstMain.before(sep);
    else more.before(sep);
  } else if (item) {
    item.after(sep);
  } else {
    const lastMain = [...footer.children].filter(el => isGroupSep(el) || isMainButton(el)).at(-1);
    if (lastMain) lastMain.after(sep);
    else more.before(sep);
  }
  saveOrder();
  layout();
  announce('Added separator');
}

function removeSeparator(sep) {
  if (!sep || !sep.isConnected) return;
  markSepsCustom();
  const sepId = sep.dataset.sepId || nextSepId();
  const nodes = orderNodes();
  const index = nodes.indexOf(sep);
  const nextKeys = nodes.slice(index + 1).map(nodeKey).filter(Boolean);
  const prevKeys = nodes.slice(0, Math.max(0, index)).reverse().map(nodeKey).filter(Boolean);
  const placed = () => movableSeps().find(el => el.dataset.sepId === sepId);
  const save = () => {
    saveOrder();
    layout();
  };
  sep.remove();
  save();
  offerUndo({ key: `separator:${sepId}`, title: 'Removed separator', back: 'The separator is back', stands: () => !placed(),
    undo: () => {
      markSepsCustom();
      const restored = createRailSep(sepId);
      const byKey = new Map(orderNodes().map(el => [nodeKey(el), el]));
      const nextAnchor = nextKeys.map(k => byKey.get(k)).find(Boolean);
      const prevAnchor = prevKeys.map(k => byKey.get(k)).find(Boolean);
      if (nextAnchor) nextAnchor.before(restored);
      else if (prevAnchor) prevAnchor.after(restored);
      else more.before(restored);
      save();
    },
    canRedo: placed,
    redo: () => {
      placed().remove();
      save();
    } });
}

// Hides a rail button, from its own menu or from Settings.
export function hideNavButton(id, name) {
  if (!hideNavItem(id)) return;
  const hidden = () => hiddenNavIds().includes(id);
  offerUndo({ key: `nav:${id}`, title: `Hid ${name} from navigation`, back: `${name} is back in navigation`,
    stands: hidden, undo: () => showNavItem(id), canRedo: () => !hidden(), redo: () => hideNavItem(id) });
}

function closeNavMenu({ refocus = false } = {}) {
  if (!navMenu || navMenu.hidden) return;
  hideContextMenu(navMenu);
  if (navMenuState?.kind === 'sep' && navMenuState.sep) {
    delete navMenuState.sep.dataset.sepMenuOpen;
  }
  const target = navMenuState?.item || navMenuState?.sep || null;
  if (refocus && target?.isConnected && !('navHidden' in target.dataset) && !('sepHidden' in target.dataset)) {
    target.focus?.();
  }
  navMenuState = null;
}

function navMenuItem(action, label, disabled = false) {
  return `<button type="button" role="menuitem" data-nav-action="${action}"${disabled ? ' aria-disabled="true"' : ''} tabindex="-1"><span class="run-menu-label">${esc(label)}</span></button>`;
}

function navMenuHtml(...actions) {
  const items = actions.filter(Boolean);
  return [
    ...items,
    items.length ? '<div role="separator"></div>' : '',
    navMenuItem('customize', 'Customize navigation…'),
    navMenuItem('reset', 'Reset icons and order', !hasCustomNavigation()),
  ].join('');
}

function openSepMenu(sep, x, y) {
  if (!navMenu) return;
  closeNavMenu();
  navMenuState = { kind: 'sep', sep };
  sep.dataset.sepMenuOpen = '';
  navMenu.innerHTML = navMenuHtml(navMenuItem('remove-sep', 'Remove separator'));
  placeContextMenu(navMenu, sep, x, y);
}

function openEmptyRailMenu(x, y) {
  if (!navMenu) return;
  closeNavMenu();
  navMenuState = { kind: 'empty' };
  const disabled = hasVisibleSepAtEnd() || !visibleMainNodes().some(isMainButton);
  navMenu.innerHTML = navMenuHtml(navMenuItem('add-sep-end', 'Add separator', disabled));
  placeContextMenu(navMenu, footer, x, y);
}

function openNavMenu(item, x, y) {
  if (!navMenu) return;
  closeNavMenu();
  navMenuState = { kind: 'button', item };
  const id = buttonKey(item);
  const label = captionText(item) || menuText(item) || 'item';
  const canHide = Boolean(id && !PINNED_NAV_IDS.has(id));
  const canAddSep = isLeftRail() && !UTILITY_NAV_IDS.has(id);
  const sepBelow = canAddSep && hasVisibleSepBelow(item);
  navMenu.innerHTML = navMenuHtml(
    canAddSep && navMenuItem('add-sep-below', 'Add separator below', sepBelow),
    canHide && navMenuItem('hide', `Hide ${label}`),
  );
  placeContextMenu(navMenu, item, x, y);
}

if (navMenu) {
  navMenu.addEventListener('click', event => {
    const actionBtn = event.target.closest('[data-nav-action]');
    if (!actionBtn || actionBtn.getAttribute('aria-disabled') === 'true') return;
    const state = navMenuState;
    const action = actionBtn.dataset.navAction;
    closeNavMenu({ refocus: action === 'hide' || action === 'add-sep-below' });
    if (action === 'add-sep-below' && state?.item) {
      addSeparatorAfter(state.item);
    } else if (action === 'add-sep-end') {
      addSeparatorAfter(null);
    } else if (action === 'remove-sep' && state?.sep) {
      removeSeparator(state.sep);
    } else if (action === 'hide' && state?.item) {
      hideNavButton(buttonKey(state.item), captionText(state.item) || menuText(state.item) || 'Item');
    } else if (action === 'reset') {
      resetNavDefaults();
      const target = state?.item || runsBtn;
      if ('overflowed' in target.dataset) more.focus();
      else target.focus();
    } else if (action === 'customize') {
      location.hash = 'settings/appearance/sidebar-navigation';
    }
  });
  bindContextMenu(navMenu, closeNavMenu);
  orcRegisterOverlayCloser('nav-item-menu', () => closeNavMenu());
}

// ---- Public helpers for Settings ribbon editor ------------------------------

function visualButtonOrder(items) {
  if (!isLeftRail()) return items;
  const top = items.filter(item => item.id === 'runs-btn');
  const main = items.filter(item => item.id !== 'runs-btn' && !UTILITY_NAV_IDS.has(item.id));
  const utilities = [
    ...items.filter(item => item.id === 'stay-awake'),
    ...items.filter(item => item.id === 'settings-btn'),
    ...items.filter(item => UTILITY_NAV_IDS.has(item.id) && item.id !== 'stay-awake' && item.id !== 'settings-btn'),
  ];
  return [...top, ...main, ...utilities];
}

// Plugins with something to open and no button, for the user to pin.
function pluginsToPin() {
  const kept = new Set(pinnedPluginIds());
  return pluginScreens().filter(plugin => !plugin.buttonId && !kept.has(plugin.id)).map(({ id, name, icon }) => ({
    id: pluginButtonId(id), pluginId: id, label: name, pinned: false, utility: false, iconHtml: icon ? pictureIcon(esc(icon)) : '',
  }));
}

export function navItemsSnapshot() {
  const hiddenSet = new Set(hiddenNavIds());
  const all = visualButtonOrder(buttons());
  const describe = item => {
    const id = buttonKey(item);
    return {
      id,
      label: id === 'stay-awake' ? (item.getAttribute('aria-label') || 'Stay awake') : (captionText(item) || menuText(item) || id),
      pinned: PINNED_NAV_IDS.has(id),
      utility: UTILITY_NAV_IDS.has(id),
      iconHtml: item.querySelector('svg')?.outerHTML || '',
    };
  };
  return {
    shown: all.filter(item => !hiddenSet.has(buttonKey(item))).map(describe),
    hidden: [...all.filter(item => hiddenSet.has(buttonKey(item)) && !PINNED_NAV_IDS.has(buttonKey(item))).map(describe), ...pluginsToPin()],
  };
}

export function reorderNavItems(orderedIds) {
  const byId = new Map(buttons().map(item => [buttonKey(item), item]));
  const seen = new Set();
  const ordered = [];
  for (const id of orderedIds || []) {
    const item = byId.get(id);
    if (item && !seen.has(id)) {
      seen.add(id);
      ordered.push(item);
    }
  }
  for (const item of buttons()) {
    const id = buttonKey(item);
    if (!seen.has(id)) ordered.push(item);
  }
  if (isLeftRail()) {
    markSepsCustom();
    const runs = ordered.filter(el => el === runsBtn);
    const mainOrdered = ordered.filter(isMainButton);
    const utils = ordered.filter(el => UTILITY_NAV_IDS.has(el.id));
    let idx = 0;
    const mergedMain = [...footer.children]
      .filter(node => isGroupSep(node) || isMainButton(node))
      .map(node => (isGroupSep(node) ? node : mainOrdered[idx++]));
    while (idx < mainOrdered.length) mergedMain.push(mainOrdered[idx++]);
    arrangeNodes([...runs, ...mergedMain, ...utils]);
  } else {
    arrange(ordered);
  }
  saveOrder();
  layout();
}

function hasCustomNavigation() {
  return Boolean(savedOrder().length || hasCustomSeps() || hiddenNavIds().length);
}

function defaultButtons(items) {
  return items.map((item, index) => {
    const key = buttonKey(item);
    const canon = defaultRank.get(key);
    const arrival = arrivalOrder.get(key) ?? index;
    return { item, canon: canon ?? (isPin(item) ? defaultRank.get('vaults-btn') + .5 : DEFAULT_NAV_ORDER.length), arrival };
  }).sort((a, b) => a.canon - b.canon || a.arrival - b.arrival).map(({ item }) => item);
}

function arrangeDefaultNavigation() {
  for (const sep of movableSeps()) sep.remove();
  arrange(defaultButtons(buttons()));
}

function restoreDefaultNavigation() {
  try {
    localStorage.removeItem(FOOTER_ORDER_KEY);
    localStorage.removeItem(RAIL_SEPS_KEY);
  } catch {}
  arrangeDefaultNavigation();
  setHiddenNavIds([]);
}

export function resetNavDefaults() {
  if (!hasCustomNavigation()) return;
  const order = savedOrder();
  const customSeps = hasCustomSeps();
  const hidden = hiddenNavIds();
  restoreDefaultNavigation();
  offerUndo({
    key: 'nav:reset',
    title: 'Sidebar navigation restored to defaults',
    back: 'Previous navigation restored',
    stands: () => !hasCustomNavigation(),
    undo: () => {
      try {
        if (order.length) localStorage.setItem(FOOTER_ORDER_KEY, JSON.stringify(order));
      } catch { return false; }
      if (customSeps) markSepsCustom();
      setHiddenNavIds(hidden);
    },
    canRedo: () => hasCustomSeps() === customSeps
      && JSON.stringify(savedOrder()) === JSON.stringify(order)
      && JSON.stringify(hiddenNavIds()) === JSON.stringify(hidden),
    redo: restoreDefaultNavigation,
  });
}

// Gary lives in the rail while it shows, so his warnings go with him: the
// logo's holder and the versions card move beside the rail and back into the
// header's title row for Focus mode and the phone.
const logoWarning = $('logo-warning');
const versionPanel = $('orc-versions');
const aboutPanel = $('rail-about');
const runsHeading = $('sidebar-runs-heading');
const desktop = window.matchMedia(DESKTOP_MEDIA);
function placeLogoWarning() {
  if (!logoWarning || !versionPanel || !runsHeading) return;
  const inRail = desktop.matches && !document.documentElement.hasAttribute('data-focus-mode');
  const panels = aboutPanel ? [logoWarning, versionPanel, aboutPanel] : [logoWarning, versionPanel];
  if (inRail && logoWarning.parentElement !== footer.parentElement) footer.before(...panels);
  else if (!inRail && logoWarning.previousElementSibling !== runsHeading) runsHeading.after(...panels);
}
placeLogoWarning();
desktop.addEventListener('change', placeLogoWarning);
new MutationObserver(placeLogoWarning)
  .observe(document.documentElement, { attributes: true, attributeFilter: ['data-focus-mode'] });

applyOrder();
layout();
new ResizeObserver(layout).observe(footer);
window.addEventListener('orc-plugins-changed', () => queueMicrotask(layout));
onNavPrefsChange(() => {
  applyOrder();
  layout();
});
window.addEventListener('storage', event => {
  if ([FOOTER_ORDER_KEY, RAIL_SEPS_KEY, null].includes(event.key)) {
    if (!savedOrder().length && !hasCustomSeps()) arrangeDefaultNavigation();
    applyOrder();
    layout();
  }
});
new MutationObserver(records => {
  const relevant = records.some(record => {
    if (more.contains(record.target)
      || expandBtn?.contains(record.target)
      || record.target.classList?.contains('rail-count')
      || record.target.classList?.contains('footer-caption')
      || isGroupSep(record.target)) return false;
    // layout() adds and removes group dividers itself, so a record that only
    // moves dividers is its own work: laying out again for it never stops.
    if (record.type === 'childList') {
      const changed = [...record.addedNodes, ...record.removedNodes];
      if (changed.length && changed.every(isGroupSep)) return false;
    }
    return true;
  });
  if (!relevant) return;
  if (drag?.active) return;
  applyOrder();
  if (!layoutQueued) {
    layoutQueued = true;
    queueMicrotask(() => {
      layoutQueued = false;
      layout();
    });
  }
}).observe(footer, { childList: true, subtree: true, attributeFilter: ['label', 'aria-label', 'data-caption', 'href', 'title', 'data-keep'] });
