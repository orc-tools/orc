// orc-ui: Settings screen state and persistence.

import { revealCreditSetup } from './secrets.js';
import { normPath } from './config-data.js';
import { SHORTCUT_IS_MAC } from './shortcuts.js';
import { defaultCostCurrency, exchangeRate, validCostCurrency } from './currency.js';
import { $, absoluteStamp, announce, esc, focusTemporarily, revealRailKey, showMainView } from './core.js';
import { compactAge, focusControl, projectIconHtml } from './filters.js';
import { releaseUpdateBadgeHtml } from './desktop-update.js';
import { paintedFunMode, pickableFunModes } from './fun-modes.js';
import { enabledHarnesses } from './harnesses.js';
import { defaultPrPushAction, knownPrPushAction, prPushActions, reviewRequestName } from './run-presentation.js';
import { activateInstructions, deactivateInstructions } from './instructions.js';
import { activateOrchestrate, deactivateOrchestrate } from './orchestrate.js';
import { ORCHESTRATE_MARK_PATHS } from './agent-marks.js';
import { activateIntegrations, deactivateIntegrations } from './integrations.js';
import { configurablePlugins, mountPluginSettingsCards } from './app-plugins.js';
import { hideSkills, showSkills } from './secondary-screens.js';
import { forgetSettingsFolds, sectionTop, settingsFoldClosed } from './settings-sections.js';
import { clearSpotlight, holdInView, releaseHold, showSpotlight, spotlitNode } from './spotlight.js';
import {
  MERGE_BRANCH_MODES, PROJECT_SHIP_ACTIONS, SHIP_ACTIONS, defaultShipAction, knownShipAction,
  keepPendingConfig, mergedRepoEntry, pendingSpotlightKey, prPushActionOf, projectMergeBranchMode, projectName,
  projectSettingsHash, projectShipOverride,
  registerProjectSpotlightHandler,
  setPendingSpotlightKey, setSettingsDirty,
  setSettingsRenderedHash, setSettingsViewActive, settingsData, settingsDeferredData,
  settingsDirty, settingsRenderedHash, settingsViewActive, shipActionLabel,
} from './settings-state.js';
export {
  DEFAULT_SHIP_ACTION, MERGE_INTO_CHOICES, PROJECT_SHIP_ACTIONS, SHIP_ACTIONS, SHIP_ACTION_SETTINGS_HASH,
  defaultShipAction, mergedRepoEntry, projectMergeBranchMode,
  prPushActionOf, projectName, projectOrderFromConfigPayload,
  projectSettingsTargetHash, projectShipAction, projectShipOverride, requestDeployCommandEdit,
  requestDevServerSetup, requestSettingsSpotlight, setSettingsData, setSettingsDeferredData,
  setSettingsDirty, setSettingsRenderedHash, settingsData, settingsDeferredData, settingsDirty,
  settingsPendingConfig, settingsRenderedHash, settingsViewActive, shipActionLabel,
} from './settings-state.js';
let buildConfigFromForm;
let loadSettings;
let renderSettingsForm;
let saveSettings;
let unmountPluginSettingsDetail;
let unmountFileActionsSettings;
export function bindSettingsForm(handlers) {
  ({ buildConfigFromForm, loadSettings, renderSettingsForm, saveSettings, unmountPluginSettingsDetail, unmountFileActionsSettings } = handlers);
}

// ---------- Settings ----------
export function projectKeyFromSettingsHash(hash = location.hash.slice(1)) {
  const prefix = 'settings/project/';
  if (!hash.startsWith(prefix)) return null;
  try { return decodeURIComponent(hash.slice(prefix.length)); }
  catch { return ''; }
}
const PLUGIN_PREFIX = 'settings/plugin/';
export function pluginIdFromSettingsHash(hash = location.hash.slice(1)) {
  if (!hash.startsWith(PLUGIN_PREFIX)) return null;
  try { return decodeURIComponent(hash.slice(PLUGIN_PREFIX.length).split('/', 1)[0]); }
  catch { return ''; }
}
// `#settings/plugin/<id>/<key>` opens that plugin's page on one of its cards.
function pluginAnchorFromHash(hash) {
  try { return decodeURIComponent(hash.slice(PLUGIN_PREFIX.length).split('/').slice(1).join('/')) || null; }
  catch { return null; }
}
// Keys that older links and saved pages still use, by tab.
const SETTINGS_ANCHOR_ALIASES = {
  account: { 'connected-devices': 'connect' },
  general: { performance: 'run-mode', storage: 'storage-usage' },
};
// General keeps the bare #settings hash, so older links still land on it.
// `icon` is the inside of a 24px stroked SVG.
export const SETTINGS_TABS = [
  { id: 'general', label: 'General', icon: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>' },
  { id: 'plugins', label: 'Plugins', icon: '<path d="M9 3v4M15 3v4M6 7h12v4a6 6 0 0 1-12 0Z"/><path d="M12 17v4"/>' },
  { id: 'orchestrate', label: 'Swarm', icon: ORCHESTRATE_MARK_PATHS },
  { id: 'projects', label: 'Projects', icon: '<path d="M3.5 7.5a2 2 0 0 1 2-2h3.6l2 2.2h7.4a2 2 0 0 1 2 2v7.8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z"/>' },
  { id: 'appearance', label: 'Appearance', icon: '<path d="M12 3a9 9 0 1 0 0 18h1.5a2.5 2.5 0 0 0 0-5H12a2 2 0 0 1 0-4h4a5 5 0 0 0 5-5c0-2.2-4-4-9-4Z"/><circle cx="7.5" cy="10.5" r="1"/><circle cx="10.5" cy="7.5" r="1"/><circle cx="15" cy="7.5" r="1"/>' },
  { id: 'sounds', label: 'Sounds', icon: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5Z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/>' },
  { id: 'skills', label: 'Skills', icon: '<path d="M12 3 4 7.5v9L12 21l8-4.5v-9Z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/>' },
  { id: 'integrations', label: 'Integrations', icon: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>' },
  { id: 'account', label: 'Account & devices', icon: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>' },
  { id: 'instructions', label: 'Instructions', icon: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/>' },
];
// Tabs whose whole panel is a screen of its own (Skills) rather than cards of
// config: Orc's skills module registers a view for `settings/<tab>`, with
// subroutes, and draws it into the panel's host. The panel sits after
// Settings' form, not in it, because that screen has forms and dialogs of
// its own that a parent form would swallow, and none of it is config.
// Connect Admin works the same way, for the owner of a Connect service alone.
const SETTINGS_TAB_VIEWS = new Set(['skills', 'connect-admin']);
export const CONNECT_ADMIN_TAB = { id: 'connect-admin', label: 'Connect Admin', icon: '<path d="M12 3.5 5 6v5.5c0 4.3 2.9 7.3 7 9 4.1-1.7 7-4.7 7-9V6Z"/><circle cx="12" cy="10.3" r="2"/><path d="M8.8 16a3.3 3.3 0 0 1 6.4 0"/>' };
let connectAdmin = false;
const SETTINGS_TAB_ALIASES = {
  swarm: 'orchestrate',
  themes: 'appearance',
  visuals: 'appearance',
  devices: 'account',
  // Only for someone who has no such tab.
  'connect-admin': 'account',
};
const packageTabs = new Map();
const settingsTabs = () => SETTINGS_TABS.flatMap(tab => {
  if (tab.id === 'projects') return [tab, ...packageTabs.values()];
  if (tab.id === 'account' && connectAdmin) return [tab, CONNECT_ADMIN_TAB];
  return tab;
});
const TAB_ICON_ATTRS = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
const settingsTabHash = id => id === 'general' ? '#settings' : `#settings/${id}`;
// Detail routes must bypass tab-only navigation; unknown tabs fall back to General.
export function settingsTabFromHash(hash = location.hash.slice(1)) {
  if (hash !== 'settings' && !hash.startsWith('settings/')) return null;
  if (projectKeyFromSettingsHash(hash) !== null || pluginIdFromSettingsHash(hash) !== null) return null;
  const tab = settingsTabs().find(candidate => hash === `settings/${candidate.id}` || hash.startsWith(`settings/${candidate.id}/`));
  if (tab) return tab.id;
  const alias = Object.keys(SETTINGS_TAB_ALIASES).find(old => hash === `settings/${old}` || hash.startsWith(`settings/${old}/`));
  return alias ? SETTINGS_TAB_ALIASES[alias] : 'general';
}
// `#settings/<tab>/<key>` opens the tab on the element that carries
// data-settings-anchor="<key>", such as one account's row.
export function settingsAnchorFromHash(hash = location.hash.slice(1)) {
  if (pluginIdFromSettingsHash(hash)) return pluginAnchorFromHash(hash);
  const tab = settingsTabFromHash(hash);
  // `#settings/skills/<slug>` names a skill's page, not an element to find.
  if (!tab || SETTINGS_TAB_VIEWS.has(tab)) return null;
  if (hash.startsWith('settings/connect-admin')) return 'connect';
  const prefixes = [
    `settings/${tab}/`,
    ...Object.entries(SETTINGS_TAB_ALIASES).filter(([, target]) => target === tab).map(([old]) => `settings/${old}/`),
  ];
  const prefix = prefixes.find(candidate => hash.startsWith(candidate));
  if (!prefix) return null;
  try {
    const key = decodeURIComponent(hash.slice(prefix.length));
    return SETTINGS_ANCHOR_ALIASES[tab]?.[key] || key || null;
  }
  catch { return null; }
}
const ANCHOR_WAIT_MS = 10000;
let anchorWatch = null;
function stopAnchorWatch() {
  releaseHold();
  anchorWatch?.disconnect();
  clearTimeout(anchorWatch?.timer);
  anchorWatch = null;
}
// Chat's Edit links: the project's page rings the
// matching subblock until you use something on the page or leave it. The
// request outlives a redraw, which replaces the ringed block, and is dropped
// once the page is used or left.
let projectSpotlight = null; // { key, section, listeners, used, fromWorktree }
function requestProjectSpotlight(projectKey, section) {
  endProjectSpotlight();
  projectSpotlight = { key: normPath(projectKey), section, listeners: null, used: false, fromWorktree: false };
}
registerProjectSpotlightHandler(requestProjectSpotlight);
function endProjectSpotlight() {
  if (!projectSpotlight) return;
  projectSpotlight.listeners?.abort();
  projectSpotlight = null;
  clearSpotlight();
}
// Focus the ring took by itself is no edit for a refreshed page to protect.
export const devServerSetupUnused = () => Boolean(projectSpotlight?.listeners && !projectSpotlight.used
  && spotlitNode()?.contains(document.activeElement));
// The commands a project's files suggest arrive after the page and can push
// the ring out of view.
export function keepDevServerSetupInView() {
  if (devServerSetupUnused()) spotlitNode().scrollIntoView({ block: 'nearest' });
}
function ringProjectSpotlight() {
  if (!projectSpotlight) return null;
  const isDevServer = projectSpotlight.section === 'dev-server';
  const selector = isDevServer
    ? '[data-proj-dev-server]'
    : (projectSpotlight.section === 'live-deployment' ? '[data-proj-live-deployment]' : '[data-proj-deploy]');
  const block = $('settings-view').querySelector(selector);
  if (!block) return null;
  if (!isDevServer) {
    const details = block.matches?.('details') ? block : block.closest?.('details');
    if (details && !details.open) details.open = true;
  }
  const target = isDevServer && block.hidden ? $('proj-wt').closest('.proj-wt-wrap, .settings-field') : block;
  if (isDevServer && block.hidden) projectSpotlight.fromWorktree = true;
  if (target !== spotlitNode()) {
    showSpotlight(target, { stay: true });
    target.scrollIntoView({ block: 'nearest' });
  }
  return target;
}
// Live dev server hides while managed worktrees are Off, so the ring waits on
// the select that brings it back.
export function ringDevServerSetup() {
  return projectSpotlight?.section === 'dev-server' ? ringProjectSpotlight() : null;
}
function noteProjectSpotlightUse(event) {
  const path = event.composedPath();
  const inside = path.slice(0, path.indexOf(event.currentTarget));
  if (!inside.some(node => node.localName?.startsWith('orc-') || node.matches?.('a, button, input, textarea, select, summary, label'))) return;
  projectSpotlight.used = true;
  // The ring started on this select, whose own change moves it (wireProjectDevServer).
  if (projectSpotlight.fromWorktree && inside.includes($('proj-wt'))) return;
  endProjectSpotlight();
}
function revealProjectSpotlight() {
  const key = projectKeyFromSettingsHash();
  if (key === null || normPath(key) !== projectSpotlight.key) return endProjectSpotlight();
  const target = ringProjectSpotlight();
  if (!target) return; // not drawn yet, or the project is gone
  if (!projectSpotlight.listeners) {
    projectSpotlight.listeners = new AbortController();
    const { signal } = projectSpotlight.listeners;
    for (const type of ['click', 'input', 'change']) $('settings-view').addEventListener(type, noteProjectSpotlightUse, { signal });
  }
  if (projectSpotlight.section === 'deploy-command') {
    $('proj-deploy-command')?.focus();
  } else if (projectSpotlight.section === 'live-deployment') {
    $('proj-live-url')?.focus();
  } else {
    focusControl(target.querySelector('orc-switch, orc-select'));
  }
}
// A section of a page split into sections rests at the top, where its entry in
// the list would put it. Anything smaller is centred, its section around it.
function scrollAnchorIntoView(target) {
  const view = $('settings-view');
  const fits = !view || target.getBoundingClientRect().height <= view.clientHeight - 48;
  if (target.matches('.settings-sections .settings-card')) sectionTop(target).scrollIntoView({ block: 'start' });
  else target.scrollIntoView({ block: fits ? 'center' : 'start' });
}
// A link into a folding row opens it. It lands at once, so what follows can
// measure where the target came to rest. A row closed since stays closed,
// unless someone just asked for it.
function openSettingsFold(target, asked) {
  const fold = target.closest('.settings-fold');
  if (!fold || fold.open || (!asked && settingsFoldClosed(fold.dataset.fold))) return;
  fold.setAttribute('no-motion', '');
  fold.open = true;
  fold.removeAttribute('no-motion');
}
// Account rows and plugin cards are drawn after their own fetch, so the
// target may arrive after the tab does.
export function revealSettingsAnchor() {
  stopAnchorWatch();
  if (projectSpotlight) revealProjectSpotlight();
  const key = settingsAnchorFromHash();
  const panel = key && $(pluginIdFromSettingsHash() ? 'app-plugin-detail' : `settings-panel-${settingsTabFromHash()}`);
  if (!panel) return;
  const reveal = () => {
    let target = [...panel.querySelectorAll('[data-settings-anchor]')].find(node => node.dataset.settingsAnchor === key);
    if (!target) return false;
    stopAnchorWatch();
    // If an in-tab filter or inactive plugin tab hides the target, reveal it so the jump lands visibly.
    if (target.hidden) {
      const search = panel.querySelector('#proj-search, [data-plugin-search]');
      if (search && search.value) {
        search.value = '';
        search.dispatchEvent(new Event('input', { bubbles: true }));
      }
      target.hidden = false;
    }
    const hiddenPluginPanel = target.closest('[data-plugin-panel][hidden]');
    if (hiddenPluginPanel) {
      panel.querySelector(`[data-plugin-tab="${hiddenPluginPanel.dataset.pluginPanel}"]`)?.click();
    }
    openSettingsFold(target, pendingSpotlightKey === key);
    if (key === 'secrets') revealCreditSetup();
    scrollAnchorIntoView(target);
    holdInView(target, { scroller: $('settings-view'), watch: [panel, ...panel.querySelectorAll('.settings-card')], place: scrollAnchorIntoView });
    // The list beside the page lights the section this landed in.
    target.dispatchEvent(new CustomEvent('orc:settings-anchor', { bubbles: true }));
    const shouldSpotlight = pendingSpotlightKey === key;
    if (shouldSpotlight) {
      setPendingSpotlightKey(null);
      showSpotlight(target);
      const focusable = target.matches('a[href], button, input, select, textarea, orc-switch, orc-select, orc-input, orc-segmented')
        ? target
        : target.matches('[data-account-row]')
          ? null
          : target.querySelector('orc-switch, orc-select, orc-input, orc-segmented, button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), a[href]');
      if (focusable) focusControl(focusable, { preventScroll: true });
      else if (target.tabIndex < 0 && !target.hasAttribute('tabindex')) focusTemporarily(target, { preventScroll: true });
      else target.focus({ preventScroll: true });
      return true;
    }
    if (target.tabIndex < 0 && !target.hasAttribute('tabindex')) focusTemporarily(target, { preventScroll: true });
    else target.focus({ preventScroll: true });
    return true;
  };
  if (reveal()) return;
  anchorWatch = new MutationObserver(reveal);
  anchorWatch.observe(panel, { childList: true, subtree: true });
  anchorWatch.timer = setTimeout(stopAnchorWatch, ANCHOR_WAIT_MS);
}
const sectionLabel = tab => `<svg ${TAB_ICON_ATTRS}>${tab.icon}</svg><span>${tab.label}</span>`;
const sectionsSummary = tab => `${sectionLabel(tab)}<small>All sections</small><svg ${TAB_ICON_ATTRS}>${CHEVRON_PATH}</svg>`;

export function settingsTabsHtml(active) {
  const arrow = direction => {
    const label = `Show more tabs to the ${direction}`;
    return `<button type="button" class="settings-tab-arrow" data-direction="${direction}" aria-label="${label}" title="${label}" aria-controls="settings-tabs" hidden><svg ${TAB_ICON_ATTRS}>${CHEVRON_PATH}</svg></button>`;
  };
  const current = settingsTabs().find(tab => tab.id === active);
  return `<details id="settings-sections">
    <summary>${sectionsSummary(current)}</summary>
    <nav aria-label="Other settings sections">${settingsTabs().map(tab =>
      `<a href="${settingsTabHash(tab.id)}"${tab === current ? ' hidden' : ''}>${sectionLabel(tab)}</a>`).join('')}</nav>
  </details>
  <orc-settings-rail class="cp-rail">${arrow('left')}<div id="settings-tabs" role="tablist" aria-label="Settings sections">${settingsTabs().map(tab => {
    const selected = tab.id === active;
    return `<a class="cp-key" role="tab" id="settings-tab-${tab.id}" href="${settingsTabHash(tab.id)}" aria-controls="settings-panel-${tab.id}" aria-selected="${selected}" tabindex="${selected ? 0 : -1}">${sectionLabel(tab)}</a>`;
  }).join('')}</div>${arrow('right')}</orc-settings-rail>`;
}
// Draws each tab-view panel (see SETTINGS_TAB_VIEWS) with its host.
const settingsTabViewPanelHtml = (id, active) => settingsPanelHtml(id, active,
  `<div data-settings-tab-host="${id}"${packageTabs.has(id) ? ` data-plugin-settings="${esc(packageTabs.get(id).plugin)}"` : ''}><p class="settings-note" role="status">Loading…</p></div>`,
  `settings-panel-single settings-panel-wide settings-tab-view settings-${id}-panel`);
export function settingsTabViewPanelsHtml(active) {
  return settingsTabs().filter(tab => SETTINGS_TAB_VIEWS.has(tab.id)).map(tab => settingsTabViewPanelHtml(tab.id, active)).join('');
}
// Adds the owner's tab, or takes it away, without redrawing the form beside it.
export function setConnectAdmin(on) {
  if (connectAdmin === on) return;
  const before = settingsTabFromHash();
  connectAdmin = on;
  refreshSettingsTab(CONNECT_ADMIN_TAB.id, on, before);
}
function refreshSettingsTab(id, on, before) {
  const rail = $('settings-tabs')?.parentElement;
  if (!rail) return;
  const tab = settingsTabFromHash() || 'general';
  const focused = document.activeElement?.closest('#settings-tabs, #settings-sections') && document.activeElement.id;
  $('settings-sections').remove();
  rail.outerHTML = settingsTabsHtml(tab);
  if (on) $('settings-body').insertAdjacentHTML('afterend', settingsTabViewPanelHtml(id, tab));
  else $(`settings-panel-${id}`)?.remove();
  wireSettingsTabs();
  if (focused) $(focused)?.focus({ preventScroll: true });
  if (tab === before) return;
  selectSettingsTab(tab);
  syncSettingsTabView();
  revealSettingsAnchor();
}
// Draws the open tab's view into its host. Settings calls this after every
// redraw and tab switch; route() hides the view whenever the hash leaves it.
export function syncSettingsTabView(hash = location.hash.slice(1)) {
  const tab = settingsTabFromHash(hash);
  if (tab) mountPluginSettingsCards($(`settings-panel-${tab}`));
  if (!SETTINGS_TAB_VIEWS.has(tab) || packageTabs.has(tab)) return;
  if (tab === CONNECT_ADMIN_TAB.id) {
    import('./connect-admin.js').then(mod => {
      const host = document.querySelector(`[data-settings-tab-host="${tab}"]`);
      if (host && settingsTabFromHash() === tab) mod.showConnectAdmin(host, location.hash.slice(1));
    }).catch(() => {});
    return;
  }
  const own = hash === `settings/${tab}` || hash.startsWith(`settings/${tab}/`);
  showSkills(own ? hash : `settings/${tab}`);
}
export function settingsPanelHtml(id, active, inner, className = '') {
  return `<div role="tabpanel" id="settings-panel-${id}" class="settings-panel ${className}" aria-labelledby="settings-tab-${id}"${id === active ? '' : ' hidden'}>${inner}</div>`;
}
// Every panel stays in the form so buildConfigFromForm() and the autosave
// keep seeing every control; switching only changes which one shows.
export function selectSettingsTab(id) {
  for (const tab of document.querySelectorAll('#settings-tabs [role="tab"]')) {
    const selected = tab.id === `settings-tab-${id}`;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    const panel = $(tab.getAttribute('aria-controls'));
    if (panel) panel.hidden = !selected;
    if (selected) tab.closest('orc-settings-rail').reveal(tab);
  }
  const sections = $('settings-sections');
  sections.querySelector('summary').innerHTML = sectionsSummary(settingsTabs().find(tab => tab.id === id));
  for (const link of sections.querySelectorAll('a')) link.hidden = link.hash === settingsTabHash(id);
  sections.open = false;
  syncSettingsActions(id);
  if (id === 'instructions') activateInstructions();
  else deactivateInstructions();
  if (id === 'orchestrate') activateOrchestrate();
  else deactivateOrchestrate();
  if (id === 'integrations' || id === 'account') activateIntegrations(id);
  else deactivateIntegrations();
  if (id !== 'skills') hideSkills();
}
export function wireSettingsTabs() {
  const sections = $('settings-sections');
  const close = () => {
    sections.open = false;
    sections.querySelector('summary').focus({ preventScroll: true });
  };
  sections.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !sections.open) return;
    event.preventDefault();
    event.stopPropagation();
    close();
  });
  sections.addEventListener('click', event => {
    if (event.target.closest('a') && !event.metaKey && !event.ctrlKey && !event.shiftKey) close();
  });
  const list = $('settings-tabs');
  if (list) list.parentElement.reveal(list.querySelector('[aria-selected="true"]'));
  list?.addEventListener('keydown', event => {
    const tabs = [...list.querySelectorAll('[role="tab"]')];
    const at = tabs.indexOf(event.target);
    if (at < 0) return;
    if (event.key === ' ') {
      event.preventDefault();
      event.target.click();
      return;
    }
    const next = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const tab = tabs[(next + tabs.length) % tabs.length];
    tab.focus();
    location.hash = tab.hash;
  });
}
customElements.define('orc-settings-rail', class extends HTMLElement {
  connectedCallback() {
    this.list = this.querySelector('[role="tablist"]');
    this.left = this.list.previousElementSibling;
    this.right = this.list.nextElementSibling;
    this.addEventListener('click', this);
    this.list.addEventListener('scroll', this);
    this.sizes = new ResizeObserver(() => this.syncArrows());
    this.sizes.observe(this);
    for (const tab of this.list.children) this.sizes.observe(tab);
  }

  disconnectedCallback() {
    this.sizes.disconnect();
    this.removeEventListener('click', this);
    this.list.removeEventListener('scroll', this);
  }

  handleEvent(event) {
    if (event.type === 'click') {
      const arrow = event.target.closest('.settings-tab-arrow');
      if (!arrow) return;
      this.list.scrollLeft += (arrow === this.left ? -1 : 1) * this.list.clientWidth;
    }
    this.syncArrows();
  }

  syncArrows() {
    const { list, left, right } = this;
    const style = getComputedStyle(this);
    const fullWidth = this.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const overflow = list.scrollWidth > fullWidth + 1;
    const focused = document.activeElement;
    const atEnd = list.scrollWidth - list.clientWidth - list.scrollLeft <= 1;
    left.hidden = !overflow || list.scrollLeft <= 1;
    right.hidden = !overflow || atEnd;
    if ((focused === left || focused === right) && focused.hidden) {
      const other = focused === left ? right : left;
      (other.hidden ? list.querySelector('[aria-selected="true"]') : other)?.focus({ preventScroll: true });
    }
  }

  reveal(tab) {
    this.syncArrows();
    revealRailKey(tab);
    // Revealing a distant tab can make room for an arrow at the opposite edge.
    this.syncArrows();
    revealRailKey(tab);
  }
});

const CHEVRON_PATH = '<path d="m9 6 6 6-6 6"/>';
const PROJECT_CHEVRON = `<svg class="proj-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${CHEVRON_PATH}</svg>`;
const SETTINGS_BACK_ICON = '<svg class="settings-back-icon" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.75 3.75 5.5 8l4.25 4.25"/><path d="M6 8h6.25"/></svg>';
const SETTINGS_SKIN_ICON = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2 4.4 6.6a4.5 4.5 0 1 0 7.2 0Z"/></svg>';
const SETTINGS_SEARCH_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';
// lastRun is in seconds: when the project's newest run started.
function projectLastRunHtml(lastRun, now) {
  const date = new Date(Number(lastRun) * 1000);
  if (!lastRun || Number.isNaN(date.getTime())) return '';
  const age = compactAge(date, new Date(now));
  return `<time class="proj-last-run" datetime="${date.toISOString()}" title="${esc(absoluteStamp(date))}">Last run ${age === 'now' ? 'just now' : `${age} ago`}</time>`;
}
// Without `busiest`, the largest run count in the list, a row has nothing to
// compare its own count with and draws no meter.
export function projectIndexRowHtml(p, now = Date.now(), busiest = 0, hidden = false) {
  const key = p.key || p.path;
  const name = projectName(p);
  const runs = Number(p.runCount) || 0;
  const runCount = runs ? `${new Intl.NumberFormat().format(runs)} run${runs === 1 ? '' : 's'}` : 'No runs yet';
  const meter = busiest > 0 ? `<span class="proj-meter" style="--cp-share: ${Math.min(1, runs / busiest).toFixed(3)}" aria-hidden="true"></span>` : '';
  return `<li class="proj-row" data-project-key="${esc(key)}">
    <a class="proj-link" href="${projectSettingsHash(key)}">
      ${projectIconHtml(p.path, name)}
      <span class="proj-name"><strong>${esc(name)}${hidden ? '<span class="proj-hidden">Hidden</span>' : ''}</strong><code class="proj-path" translate="no">${esc(p.path)}</code></span>
      <span class="proj-meta"><span class="proj-runs">${runCount}</span>${runs ? projectLastRunHtml(p.lastRun, now) : ''}${meter}</span>
      ${PROJECT_CHEVRON}
    </a>
  </li>`;
}

// Search narrows the rendered rows in place; it never rebuilds the list.
export const busiestProjectRuns = projects => Math.max(0, ...(projects || []).map(project => Number(project.runCount) || 0));

function projectSortName(project) {
  return projectName(project);
}

function projectSortPath(project) {
  return normPath(String((project && (project.path || project.key)) || ''));
}

// Settings lists projects by activity: projects with runs first (most runs,
// then most recent run), then zero-run projects by most recent repository edit,
// breaking remaining ties alphabetically.
export function compareSettingsProjects(a, b) {
  const runsA = Number(a && a.runCount) || 0;
  const runsB = Number(b && b.runCount) || 0;
  if (runsA !== runsB) return runsB - runsA;
  if (runsA > 0) {
    const lastRunA = Number(a && a.lastRun) || 0;
    const lastRunB = Number(b && b.lastRun) || 0;
    if (lastRunA !== lastRunB) return lastRunB - lastRunA;
  } else {
    const editedA = Number(a && a.lastEdited) || 0;
    const editedB = Number(b && b.lastEdited) || 0;
    if (editedA !== editedB) return editedB - editedA;
  }
  const nameA = projectSortName(a);
  const nameB = projectSortName(b);
  const byName = nameA.localeCompare(nameB, undefined, { sensitivity: 'base' });
  if (byName !== 0) return byName;
  const byExactName = nameA.localeCompare(nameB);
  if (byExactName !== 0) return byExactName;
  return projectSortPath(a).localeCompare(projectSortPath(b), undefined, { sensitivity: 'base' });
}

export function sortSettingsProjects(projects) {
  return [...(projects || [])].sort(compareSettingsProjects);
}

export function projectSearchMatches(rows, query) {
  const needle = String(query || '').trim().toLocaleLowerCase();
  const matches = (rows || []).map(row => !needle || [row?.path || row?.key, row?.displayName]
    .some(value => String(value || '').toLocaleLowerCase().includes(needle)));
  return { query: needle, matches, visible: matches.filter(Boolean).length };
}

function projectDeleteLabel(key) {
  return String(key || '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' ')
    .replace(/^./, char => char.toUpperCase());
}
export function projectDeleteCountsHtml(counts = {}) {
  const entries = Object.entries(counts || {}).filter(([, value]) => Number.isFinite(Number(value)));
  if (!entries.length) return '<p class="settings-note">No Orc-owned records were found in the preview.</p>';
  return `<ul class="project-delete-scope">${entries.map(([key, value]) => {
    const count = Number(value);
    let label = projectDeleteLabel(key).toLocaleLowerCase();
    if (count === 1 && label.endsWith('s')) label = label.slice(0, -1);
    else if (count !== 1 && !label.endsWith('s')) label += 's';
    return `<li><strong>${new Intl.NumberFormat().format(count)}</strong> ${esc(label)}</li>`;
  }).join('')}</ul>`;
}
export function projectDeleteBlockersHtml(blockers = []) {
  if (!Array.isArray(blockers) || !blockers.length) return '';
  return `<p class="settings-note error">Finish or cancel every blocked run before deleting this project.</p><ul class="project-delete-blockers">${blockers.map(blocker => {
    const item = typeof blocker === 'string' ? { label: blocker } : (blocker || {});
    const label = item.label || item.name || item.runName || item.title || item.runId || item.id || 'Blocked item';
    const name = item.href ? `<a href="${esc(item.href)}">${esc(label)}</a>` : `<span>${esc(label)}</span>`;
    const status = item.status ? ` <span class="settings-note">— ${esc(item.status)}</span>` : '';
    const affected = Array.isArray(item.projects) && item.projects.length
      ? ` Projects: ${item.projects.map(project => esc(project)).join(', ')}.` : '';
    const detail = item.detail || affected ? `<div class="settings-note">${esc(item.detail || '')}${affected}</div>` : '';
    return `<li>${name}${status}${detail}</li>`;
  }).join('')}</ul>`;
}
export function wireProjectDeleteRunLinks(root) {
  root?.querySelectorAll('.project-delete-blockers a').forEach(link => {
    link.addEventListener('click', () => {
      const dialog = $('project-delete-dialog');
      if (dialog?.open) dialog.close();
      flushSettingsSave();
    });
  });
}
const CORE_PROJ_BOOL_FIELDS = [
  // project file — saving this one rewrites .claude/settings.local.json too.
  // gitignoreAgentFiles is deliberately absent: it only makes sense at first
  // setup, so it stays an orc-init question.
  { key: 'attribution', label: 'Agent attributions', group: 'agent' },
];
// Core's toggles, then each enabled harness's under a card of its own. A
// disabled harness's keys are left as saved, since saving only rewrites the
// fields listed here.
export const projBoolFields = () => [...CORE_PROJ_BOOL_FIELDS, ...enabledHarnesses()
  .flatMap(harness => (harness.projectSettings?.fields || []).map(field => ({ ...field, group: harness.id })))];

// What the Ship gate leads with -- mirrors project_settings.py. The config's
// top-level `shipAction` is the default; a project's own key overrides it,
// and a project saved before this setting with `offerMergeToMain: false`
// keeps delivering through a PR.
// The Ship action, and Merge into's `mergeInto` ("fixed", "ask", or '' for
// the default branch) as `mergeBranchMode`.
export function writeProjectShipAction(base, value, mergeInto = '') {
  delete base.shipAction;
  delete base.offerMergeToMain;
  delete base.mergeBranchMode;
  if (knownShipAction(value)) base.shipAction = knownShipAction(value);
  if (value !== 'pr' && MERGE_BRANCH_MODES.includes(mergeInto)) base.mergeBranchMode = mergeInto;
}
// Merge into as the project's switch shows it: its mode, or A set branch for
// a branch pinned before Merge into existed, else the default branch.
export const projectMergeInto = entry => projectMergeBranchMode(entry) || (projectMergeBranch(entry) ? 'fixed' : '');
// What a project's own Ship action says in a list: where it merges too.
export function projectShipSummary(entry, fallback) {
  const action = projectShipOverride(entry) || (fallback !== 'pr' && projectMergeInto(entry) && fallback);
  if (!action) return '';
  const label = PROJECT_SHIP_ACTIONS.find(known => known.value === action)?.label || shipActionLabel(action);
  if (action === 'pr') return label;
  const into = projectMergeInto(entry);
  const short = label.replace(/ \(.*\)$/, '');
  if (into === 'ask') return `${short} to branch…`;
  if (into === 'fixed' && projectMergeBranch(entry)) return `${short} to ${projectMergeBranch(entry)}`;
  return action === 'merge' ? shipActionLabel(action) : label;
}
export function writeDefaultShipAction(config, key, value) {
  const action = knownShipAction(value);
  if (action) config[key] = action;
}
export function writePrPushAction(config, value) {
  if (knownPrPushAction(value) === defaultPrPushAction()) delete config.prPushAction;
  else config.prPushAction = knownPrPushAction(value);
}
// Settings > Projects: the one Ship action every project uses, and the
// projects that chose their own on their own page.
// The Ship bar's Configure item opens it through #settings/projects/ship-action.
// Projects listed before the rest fold behind a "more" button.
export const SHIP_OVERRIDES_SHOWN = 4;
// What a run branch is named under a prefix: <prefix>/<ticket>/<slug>.
export const branchExample = prefix => `${String(prefix || '').trim() || 'orc'}/noticket/fix-login-redirect`;
export function shipDefaultCardHtml(config, projects) {
  const fallback = defaultShipAction(config);
  const repos = config?.repos || {};
  const overrides = projects
    .map(project => ({ project, action: projectShipSummary(mergedRepoEntry(repos, project.configKey || project.key || project.path), fallback) }))
    .filter(({ action }) => action);
  const chip = ({ project, action }, index) =>
    `<a class="ship-override" href="${projectSettingsHash(project.key || project.path)}"${index >= SHIP_OVERRIDES_SHOWN ? ' hidden' : ''}>${esc(projectName(project))} <span>${esc(action)}</span></a>`;
  const more = overrides.length - SHIP_OVERRIDES_SHOWN;
  const overridesHtml = overrides.length
    ? `<div class="ship-overrides" id="ship-overrides"><span id="ship-overrides-title">Have their own:</span>${overrides.map(chip).join('')}${more > 0
      ? `<button type="button" class="ship-overrides-more" data-ship-overrides-more>${more} more</button>` : ''}</div>`
    : '';
  return `<div class="settings-card" data-settings-anchor="ship-action">
    <fieldset class="settings-fieldset ship-settings">
      <legend class="settings-label">Git &amp; delivery defaults</legend>
      <section class="ship-settings-group" aria-label="Ship action">
        <orc-select id="set-ship-action" name="set-ship-action" label="Ship action" aria-describedby="hint-ship-action">
          ${SHIP_ACTIONS.map(action => `<option value="${action.value}" ${action.value === fallback ? 'selected' : ''}>${esc(action.label)}</option>`).join('')}
        </orc-select>
        <p class="settings-hint" id="hint-ship-action">Every project uses this, new ones too, unless it has its own.</p>
        ${overridesHtml}
      </section>
      <section class="ship-settings-group" aria-labelledby="title-pr-push-action">
        <p class="ship-settings-title" id="title-pr-push-action">Push to a PR</p>
        <div class="settings-field">
          <orc-segmented id="set-pr-push-action" label="Push to a PR" value="${prPushActionOf(config)}">${prPushActions().map(action =>
            `<button type="button" value="${action.value}">${esc(action.label)}</button>`).join('')}</orc-segmented>
        </div>
        <p class="settings-hint" id="hint-pr-push-action">${reviewRequestName() ? `Push everything &amp; re-review also asks ${esc(reviewRequestName())} to review again. ` : ''}Push commits sends the fixes, but not your replies to review comments.</p>
      </section>
      <section class="ship-settings-group" data-settings-anchor="branch" aria-labelledby="title-branch-prefix">
        <p class="ship-settings-title" id="title-branch-prefix">Branch prefix</p>
        <div class="ship-branch-row">
          <orc-input type="text" id="set-branch-prefix" name="set-branch-prefix" placeholder="orc" aria-label="Branch prefix" description="Run branches are named prefix slash ticket slash slug"></orc-input>
          <code id="branch-example" translate="no" title="Run branches are named &lt;prefix&gt;/&lt;ticket&gt;/&lt;slug&gt;">${branchExample()}</code>
        </div>
      </section>
    </fieldset>
  </div>`;
}

// Mirrors runs_at_once in project_settings.py.
export const RUNS_AT_ONCE_OPTIONS = [
  { value: '', label: 'No limit' },
  ...[1, 2, 3, 4, 5, 6].map(count => ({ value: String(count), label: count === 1 ? 'One at a time' : `${count} at a time` })),
];
export const QUEUE_RUNS_AT_ONCE_OPTIONS = [1, 2, 3, 4, 5, 6].map(count => ({
  value: String(count),
  label: count === 1 ? 'One at a time' : `${count} at a time`,
}));
export function projectRunsAtOnce(entry) {
  const value = entry.runsAtOnce;
  return Number.isInteger(value) && value >= 1 && value <= 9 ? String(value) : '';
}
export function writeProjectRunsAtOnce(base, value) {
  delete base.runsAtOnce;
  const count = Number(value);
  if (Number.isInteger(count) && count >= 1 && count <= 9) base.runsAtOnce = count;
}

export function validGeneratedPattern(raw) {
  let pattern = String(raw || '').trim().replaceAll('\\', '/');
  while (pattern.startsWith('./')) pattern = pattern.slice(2);
  if (!pattern || pattern.length > 240 || pattern.startsWith('/') || pattern.startsWith('~')) return '';
  if (pattern.split('/').some(part => !part || part === '.' || part === '..')) return '';
  return pattern;
}

export function projectGeneratedFiles(entry) {
  const raw = Array.isArray(entry?.generatedFiles) ? entry.generatedFiles : [];
  const seen = new Set();
  const rules = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const pattern = validGeneratedPattern(typeof item.pattern === 'string' ? item.pattern : item.files);
    const command = String(item.command || '').trim();
    if (!pattern || !command || command.length > 1000) continue;
    const key = `${pattern}\0${command}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rules.push({ pattern, command });
    if (rules.length >= 50) break;
  }
  return rules;
}

export function writeProjectGeneratedFiles(base, rows) {
  delete base.generatedFiles;
  const cleaned = projectGeneratedFiles({ generatedFiles: rows });
  if (cleaned.length) base.generatedFiles = cleaned;
}

export function generatedFileRuleRowHtml(rule = { pattern: '', command: '' }) {
  return `<div class="gen-rule-row" data-gen-rule>
    <input type="text" class="gen-rule-pattern" data-gen-pattern aria-label="Generated file path or glob" autocomplete="off" spellcheck="false" placeholder="manifest.json or **/render.json" value="${esc(rule.pattern || '')}">
    <input type="text" class="gen-rule-command" data-gen-command aria-label="Regeneration command" autocomplete="off" spellcheck="false" placeholder="python3 scripts/refresh-manifest.py" value="${esc(rule.command || '')}">
    <orc-button type="button" variant="ghost" size="compact" data-gen-remove>Remove<span class="sr-only"> generated file rule</span></orc-button>
  </div>`;
}

// Mirrors deploy_command in project_settings.py: the command Orc runs once a
// run's merge reaches origin (ui/deploys.py). Empty means deploy by hand.
export function projectDeployCommand(entry) {
  const command = typeof entry?.deployCommand === 'string' ? entry.deployCommand.trim() : '';
  return command.length <= 1000 && !command.includes('\0') ? command : '';
}

export function writeProjectDeployCommand(base, value) {
  delete base.deployCommand;
  const command = projectDeployCommand({ deployCommand: value });
  if (command) base.deployCommand = command;
}

// Mirrors live_url in project_settings.py: optional custom production URL that
// the live badge and Deployed card link to instead of a per-deployment host.
export function projectLiveUrl(entry) {
  const raw = typeof entry?.liveUrl === 'string' ? entry.liveUrl.trim() : '';
  if (!raw || raw.length > 1000 || /[\x00-\x1f]/.test(raw)) return '';
  try {
    const parsed = new URL(raw);
    if (['https:', 'http:'].includes(parsed.protocol) && parsed.hostname && !parsed.username && !parsed.password) return raw;
  } catch (_) { /* invalid URL */ }
  return '';
}

export function writeProjectLiveUrl(base, value) {
  delete base.liveUrl;
  const url = projectLiveUrl({ liveUrl: value });
  if (url) base.liveUrl = url;
}

// Mirrors deploy_environment in project_settings.py: optional GitHub
// deployment environment name to pin as this project's primary production deploy.
export function projectDeployEnvironment(entry) {
  const env = typeof entry?.deployEnvironment === 'string' ? entry.deployEnvironment.trim() : '';
  return env.length <= 200 && !/[\r\n\0]/.test(env) ? env : '';
}

export function writeProjectDeployEnvironment(base, value) {
  delete base.deployEnvironment;
  const env = projectDeployEnvironment({ deployEnvironment: value });
  if (env) base.deployEnvironment = env;
}

// Mirrors clean_branch in merge_target.py: the branch every run in the
// project merges into, starts from and opens its PR against. Empty means the
// repository's default branch.
export function projectMergeBranch(entry) {
  const name = typeof entry?.mergeBranch === 'string' ? entry.mergeBranch.trim() : '';
  if (!name || name.length > 200 || !/^[A-Za-z0-9._/+-]+$/.test(name)) return '';
  if (/^[-/.]/.test(name) || /(\/|\.|\.lock)$/.test(name) || /\.\.|\/\/|\/\./.test(name) || name === 'HEAD') return '';
  return name;
}

// Mirrors merge_target.recent and MAX_RECENT: the project's branches picked
// most recently, newest first.
export const MERGE_BRANCH_RECENT_MAX = 5;
export function projectMergeBranchRecent(entry) {
  const names = [];
  for (const value of Array.isArray(entry?.mergeBranchRecent) ? entry.mergeBranchRecent : []) {
    const name = projectMergeBranch({ mergeBranch: value });
    if (name && !names.includes(name)) names.push(name);
  }
  return names.slice(0, MERGE_BRANCH_RECENT_MAX);
}

// A branch saved here joins the project's recent ones, first.
export function writeProjectMergeBranch(base, value) {
  const before = projectMergeBranch(base);
  delete base.mergeBranch;
  const name = projectMergeBranch({ mergeBranch: value });
  if (!name) return;
  base.mergeBranch = name;
  if (name !== before || !projectMergeBranchRecent(base).includes(name)) {
    base.mergeBranchRecent = [name, ...projectMergeBranchRecent(base).filter(other => other !== name)]
      .slice(0, MERGE_BRANCH_RECENT_MAX);
  }
}

// Toggles that no longer exist. Saving a project drops them.
export const RETIRED_PROJECT_KEYS = ['offerPr', 'notion', 'offerBringToMain', 'prBody', 'codeGraph', 'orbBuild', 'ticketPrefix', 'a11y'];

export function projectFieldChecked(entry, field) {
  return field.default === false ? entry[field.key] === true : entry[field.key] !== false;
}

export function writeProjectBoolean(base, field, checked) {
  delete base[field.key];
  const defaultValue = field.default !== false;
  if (checked !== defaultValue) base[field.key] = checked;
}

export const SETTINGS_TABS_WITHOUT_CONFIG = new Set(['appearance', 'instructions', 'skills', 'orchestrate', 'connect-admin']);
// Tabs that save each change themselves, so Settings' Save bar stays hidden.
export const SETTINGS_TABS_SAVING_THEMSELVES = new Set(['instructions', 'orchestrate', 'connect-admin']);
// A package may start after Settings has drawn, or leave on sign-out.
function syncPackageTabs() {
  const next = new Map();
  for (const { id: plugin, settingsTab } of configurablePlugins()) {
    const id = settingsTab?.id;
    if (!id || !/^[a-z][a-z0-9-]*$/.test(id) || SETTINGS_TABS.some(t => t.id === id)
        || id in SETTINGS_TAB_ALIASES || id === 'project' || id === 'plugin') continue;
    next.set(id, { ...settingsTab, plugin });
  }
  for (const id of new Set([...packageTabs.keys(), ...next.keys()])) {
    const on = next.has(id);
    if (on === packageTabs.has(id)) continue;
    const before = settingsTabFromHash();
    if (on) packageTabs.set(id, next.get(id));
    else packageTabs.delete(id);
    for (const set of [SETTINGS_TAB_VIEWS, SETTINGS_TABS_WITHOUT_CONFIG, SETTINGS_TABS_SAVING_THEMSELVES]) {
      if (on) set.add(id);
      else set.delete(id);
    }
    refreshSettingsTab(id, on, before);
  }
}
window.addEventListener('orc-plugins-changed', syncPackageTabs);
syncPackageTabs();
// A fresh /api/config that landed while such a tab showed. The form keeps the
// data it was built from until the next tab or detail rebuilds it.
let settingsInited = false;
export let settingsReturnFocusProject = null;
export const setSettingsReturnFocusProject = value => { settingsReturnFocusProject = value; };
export let settingsReturnAnnouncement = '';
export const setSettingsReturnAnnouncement = value => { settingsReturnAnnouncement = value; };
export let settingsSaving = false;
export const setSettingsSaving = value => { settingsSaving = value; };
export let settingsSaveQueued = false;
export const setSettingsSaveQueued = value => { settingsSaveQueued = value; };
let saveStatus = null;
export const setSettingsPendingConfig = value => {
  keepPendingConfig(value);
  if (!value) saveStatus = null;
};
export let settingsSaveTimer = null;
export const setSettingsSaveTimer = value => { settingsSaveTimer = value; };
export let settingsRevision = 0;
const SETTINGS_INPUT_DEBOUNCE_MS = 500;
export const SETTINGS_IDLE_STATUS = '';

// The save status sits outside every panel, so it shows from each tab. Its
// text stays empty while idle; the status bar draws the resting words itself.
export const settingsStatusBarHtml = () => `<div id="settings-actions">
      <span id="settings-status" class="settings-note" role="status" aria-live="polite" data-state="idle">${SETTINGS_IDLE_STATUS}</span>
      <orc-button id="settings-retry-save" hidden variant="ghost" size="compact">Retry save</orc-button>
    </div>`;

// data-state lights the status bar's lamp and the header's beacon: idle,
// busy, saved, warn or error. The element is looked up afresh, since a save
// can outlive the form it started in.
export function paintSettingsStatus(text, tone = '', state = tone || (text ? 'busy' : 'idle')) {
  saveStatus = { text, tone, state };
  syncSettingsActions();
  // A multiline failure can grow over the field. Leave focus alone and
  // don't pull someone back to an edit they've already scrolled past.
  if (state !== 'error') return;
  const view = $('settings-view');
  const actions = $('settings-actions');
  const active = document.activeElement;
  if (!actions || !view?.contains(active) || active === view || actions.contains(active)) return;
  const field = active.getBoundingClientRect();
  const bounds = view.getBoundingClientRect();
  const overlap = field.bottom - actions.getBoundingClientRect().top;
  if (overlap > 0 && field.top >= bounds.top && field.bottom <= bounds.bottom) {
    view.scrollTop += overlap + 8;
  }
}

export function syncSettingsActions(tab = settingsTabFromHash()) {
  const status = $('settings-status');
  if (!status) return;
  const { text, tone, state } = saveStatus || { text: '', tone: '', state: 'idle' };
  $('settings-actions').hidden = SETTINGS_TABS_SAVING_THEMSELVES.has(tab) && !text;
  $('settings-retry-save').hidden = state !== 'error';
  status.className = tone ? `settings-note ${tone}` : 'settings-note';
  // Writing the same words again would have a screen reader repeat them on
  // every key typed.
  if (status.textContent !== text) status.textContent = text;
  status.dataset.state = state;
}

export function paintSettingsSaved() {
  paintSettingsStatus(SETTINGS_IDLE_STATUS, '', 'saved');
}

export function settingsControlNeedsDebounce(control) {
  const tag = String(control?.tagName || '').toLowerCase();
  if (tag === 'textarea' || tag === 'orc-input') return true;
  if (tag !== 'input') return false;
  return !['checkbox', 'radio', 'button', 'submit'].includes(String(control.type || 'text').toLowerCase());
}

export function scheduleSettingsSave({ debounce = false } = {}) {
  setSettingsDirty(true);
  settingsRevision += 1;
  keepPendingConfig(buildConfigFromForm());
  clearTimeout(settingsSaveTimer);
  settingsSaveTimer = null;
  if (debounce) {
    paintSettingsStatus('Waiting to save…');
    settingsSaveTimer = setTimeout(() => {
      settingsSaveTimer = null;
      saveSettings();
    }, SETTINGS_INPUT_DEBOUNCE_MS);
    return;
  }
  saveSettings();
}

export function flushSettingsSave() {
  clearTimeout(settingsSaveTimer);
  settingsSaveTimer = null;
  if (settingsDirty) saveSettings();
}

// Empty until the themes have loaded.
export function settingsSkinLabel() {
  const painted = paintedFunMode();
  return pickableFunModes().find(theme => theme.name === painted)?.label || '';
}
function paintSettingsSkin() {
  const chip = $('settings-skin');
  if (!chip) return;
  const label = settingsSkinLabel();
  chip.closest('[data-skin-readout]').hidden = !label;
  chip.setAttribute('aria-label', `Theme: ${label}. Open Themes`);
  chip.querySelector('[data-skin-label]').textContent = label;
}
window.addEventListener('orc-theme-painted', paintSettingsSkin);
window.addEventListener('orc-plugins-changed', paintSettingsSkin);

export function settingsHeaderHtml({ version = settingsData?.version || '', breadcrumb = false, backHref = breadcrumb ? '#settings' : '', backLabel = 'Back to settings', headerId = '', skin = settingsSkinLabel(), projectHeaderHtml = '' } = {}) {
  const versionBadge = breadcrumb
    ? `<span id="changelog-version" class="settings-version"${version ? ` aria-label="Version ${esc(version)}"` : ' hidden'}>${esc(version)}</span>`
    : `<a id="settings-version" class="settings-version" href="#changelog"${version ? ` aria-label="View changelog for version ${esc(version)}"` : ' hidden'}>${esc(version)}</a>`;
  const versionRow = `<span class="cp-version-row">${versionBadge}${breadcrumb ? '' : releaseUpdateBadgeHtml()}</span>`;
  // <orc-theme-toggle> draws its own monitor, sun and moon icons and writes its
  // own "Theme: <mode> — switch to <next>" name from the document's controller.
  const themeButton = breadcrumb ? '' : '<orc-theme-toggle id="theme-btn"></orc-theme-toggle>';
  const isMac = typeof navigator === 'undefined' || SHORTCUT_IS_MAC;
  const searchKey = isMac ? '⌘F' : 'Ctrl+F';
  const searchButton = breadcrumb ? '' : `<button type="button" id="settings-search-btn" class="settings-search-trigger" aria-label="Search settings (${searchKey})" aria-haspopup="dialog" aria-keyshortcuts="${isMac ? 'Meta+F' : 'Control+F'}">${SETTINGS_SEARCH_ICON}<span class="settings-search-trigger-label">Search settings…</span><kbd class="settings-search-trigger-kbd" aria-hidden="true">${searchKey}</kbd></button>`;
  const id = headerId || (breadcrumb ? 'changelog-head' : 'settings-head');
  if (backHref) {
    return `<header id="${id}" class="settings-head settings-head-sub${projectHeaderHtml ? ' settings-head-project' : ''}"><nav class="settings-breadcrumb" aria-label="Breadcrumb"><a class="settings-back" href="${esc(backHref)}">${SETTINGS_BACK_ICON}<span data-back-label>${esc(backLabel)}</span></a></nav>${projectHeaderHtml}<div class="settings-head-actions"><h2 class="settings-sub-label" tabindex="-1">Settings</h2>${versionRow}${searchButton}${themeButton}</div></header>`;
  }
  const readout = (name, value, extra = '') => `<div class="cp-readout"${extra}><span class="cp-readout-name">${name}</span>${value}</div>`;
  const skinChip = `<a id="settings-skin" class="cp-skin" href="#themes" aria-label="Theme: ${esc(skin)}. Open Themes">${SETTINGS_SKIN_ICON}<span data-skin-label>${esc(skin)}</span></a>`;
  return `<header id="${id}" class="settings-head"><span class="cp-beacon" aria-hidden="true"></span><div class="settings-head-main"><h2 tabindex="-1">Settings</h2></div><div class="cp-readouts">${readout('Version', versionRow, ' data-version-readout')}${readout('Theme', skinChip, skin ? ' data-skin-readout' : ' data-skin-readout hidden')}</div><div class="settings-head-actions">${searchButton}${themeButton}</div></header>`;
}

export function settingsSkeletonHtml(inner, activeProjectKey = null, backOptions = null) {
  const view = $('settings-view');
  const focusedBadge = view?.querySelector('[data-release-badge]:focus');
  if (focusedBadge) {
    // The caller replaces the header immediately. On a cold load it can also
    // focus the new heading before the replacement badge can take focus.
    queueMicrotask(() => {
      if (focusedBadge.isConnected || view.hidden) return;
      const active = document.activeElement;
      if (active === document.body || active === view.querySelector('#settings-head h2')) {
        view.querySelector('[data-release-badge]:not([hidden])')?.focus({ preventScroll: true });
      }
    });
  }
  const headerOptions = backOptions || (activeProjectKey === null ? undefined : { backHref: '#settings/projects', backLabel: 'Back to projects' });
  return `${settingsHeaderHtml(headerOptions)}<form id="settings-body">${inner}</form>`;
}

export function focusSettingsHeading() {
  const projectTitle = document.querySelector('#project-settings-title');
  if (projectTitle) {
    if (document.activeElement !== projectTitle) {
      projectTitle.focus();
      announce(projectTitle.textContent || 'Settings');
    }
    return;
  }
  const h = document.querySelector('#plugin-settings-title') || document.querySelector('#settings-head h2');
  if (h) h.focus();
  announce(h?.textContent || 'Settings');
}

const settingsView = $('settings-view');

// The phone shell fits the view to the keyboard, but WebKit can leave the
// field behind the sticky save bar. Watch the pane only while editing: a pan
// or a deliberate scroll doesn't resize it. Never scroll the document.
const keyboardLayout = new ResizeObserver(() => {
  if (!document.documentElement.hasAttribute('data-phone-keyboard')) return;
  const field = document.activeElement;
  if (!settingsView.contains(field)) return;
  const bounds = settingsView.getBoundingClientRect();
  const menu = field.closest('.settings-sections')?.querySelector('.settings-jump-menu');
  const menuHeight = menu?.offsetHeight || 0;
  const barHeight = $('settings-actions')?.offsetHeight || 0;
  // A landscape keyboard can leave only one row. If a 48px control and
  // its two 8px gaps won't fit, let the menu and Save scroll with the form.
  const unpin = bounds.height - menuHeight - barHeight < 64;
  settingsView.toggleAttribute('data-unpin', unpin);
  const top = bounds.top + (unpin ? 4 : menuHeight + 8);
  const bottom = bounds.bottom - (unpin ? 4 : barHeight + 8);
  if (field.localName === 'textarea') {
    field.style.setProperty('--settings-editor-room', `${bottom - top}px`);
    // Shrinking a textarea clips its last visible lines. Measure up to the
    // caret with the same wrapping, without moving the selection or focus.
    if (field.scrollHeight > field.clientHeight) {
      const caret = field.selectionDirection === 'backward' ? field.selectionStart : field.selectionEnd;
      const mirror = field.cloneNode(false);
      mirror.removeAttribute('id');
      mirror.removeAttribute('name');
      mirror.style.cssText = `position: fixed; visibility: hidden; box-sizing: border-box; width: ${field.offsetWidth}px; height: 0; min-height: 0`;
      mirror.value = field.value.slice(0, caret);
      field.after(mirror);
      const end = mirror.scrollHeight;
      mirror.remove();
      if (end > field.scrollTop + field.clientHeight) field.scrollTop = end - field.clientHeight;
    }
  }
  const box = field.getBoundingClientRect();
  // Leave room below Skills search for the first match or the empty state,
  // even when the keyboard opens before the first keystroke.
  if (field.id === 'skills-search-input') settingsView.scrollTop += box.top - top;
  else if (box.bottom > bottom) settingsView.scrollTop += box.bottom - bottom;
  else if (box.top < top) settingsView.scrollTop += box.top - top;
});
settingsView.addEventListener('focusin', ({ target }) => {
  if (target.matches('input:read-write, orc-input, textarea:read-write, [contenteditable="true"]')
    && !target.closest('dialog, orc-dialog')) keyboardLayout.observe(settingsView);
});
// CSS pins the bar again when the keyboard closes. Doing it on blur would
// move the bar under a finger between pressing and releasing a result.
settingsView.addEventListener('focusout', () => keyboardLayout.disconnect());

// The initial catalog already knows which built-in handles the version link.
// Its view may still be loading when someone first opens Settings.
settingsView.addEventListener('click', event => {
  if (!event.target.closest?.('a#settings-version')) return;
  if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const target = window.ORC_APP_PLUGINS?.plugins?.find(plugin =>
    plugin.hidden && plugin.enabled && plugin.state === 'enabled' && !plugin.error && plugin.settingsVersionAction === true);
  if (!target) return;
  event.preventDefault();
  location.hash = target.id;
}, { capture: true });

// A link to the anchor already in the address bar fires no hashchange. The
// reveal waits a tick for the click's other listeners: on a phone the link's
// own sidebar is still open and keeps focus out of Settings until one closes it.
document.addEventListener('click', event => {
  if (event.defaultPrevented) return;
  const link = event.target.closest?.('a[href^="#settings/"]');
  if (link && settingsViewActive && link.hash === location.hash) setTimeout(revealSettingsAnchor);
});

// Returns the load when the form has to be fetched first, and nothing when it
// is already rendered, so a view transition can wait for it.
export function showSettings() {
  const entering = !settingsViewActive;
  showMainView('settings-view');
  setSettingsViewActive(true);
  $('settings-btn').setAttribute('label', 'Close settings');
  if (['#settings/plugin/cloudflare', '#settings/plugins/plugin-cloudflare'].includes(location.hash)) {
    history.replaceState(history.state, '', '#settings/account/cloudflare');
  }
  if (['#settings/plugin/figma', '#settings/integrations/figma', '#settings/plugins/plugin-figma'].includes(location.hash)) {
    history.replaceState(history.state, '', '#settings/account/figma');
  }
  if (['#settings/plugin/github', '#settings/integrations/github', '#settings/plugins/plugin-github'].includes(location.hash)) {
    history.replaceState(history.state, '', '#settings/account/github');
  }
  const requestedHash = location.hash.slice(1);
  if (!settingsInited || !settingsData) {
    settingsInited = true;
    const loading = loadSettings({ useCache: true });
    if (settingsData && !settingsData.configError) {
      focusSettingsHeading();
      syncSettingsTabView(requestedHash);
      revealSettingsAnchor();
      return;
    }
    return loading;
  } else if (settingsRenderedHash !== requestedHash) {
    const previousHash = settingsRenderedHash || '';
    const tab = settingsTabFromHash(requestedHash);
    setSettingsRenderedHash(requestedHash);
    if (tab && settingsTabFromHash(previousHash) && $('settings-tabs') && !settingsDeferredData) {
      selectSettingsTab(tab);
      syncSettingsTabView(requestedHash);
      revealSettingsAnchor();
      return;
    }
    renderSettingsForm({ focusPlugin: ['plugins', 'appearance'].includes(tab) ? pluginIdFromSettingsHash(previousHash) : null });
    revealSettingsAnchor();
    const focusKey = settingsReturnFocusProject ?? projectKeyFromSettingsHash(previousHash);
    settingsReturnFocusProject = null;
    if (focusKey && tab === 'projects') {
      const link = [...document.querySelectorAll('.proj-link')]
        .find(candidate => projectKeyFromSettingsHash(candidate.hash.split('#')[1] || '') === focusKey);
      (link || document.querySelector('#settings-head h2'))?.focus?.();
      if (settingsReturnAnnouncement) announce(settingsReturnAnnouncement);
      settingsReturnAnnouncement = '';
    }
  } else {
    // A late first run list or plugin can route this tab again after the
    // reader has focused a control in Settings or the sidebar.
    syncSettingsTabView(requestedHash);
    if (settingsAnchorFromHash() || projectSpotlight) revealSettingsAnchor();
    else if (entering || document.activeElement === document.body) focusSettingsHeading();
  }
}
export function hideSettings() {
  const keepPendingForm = settingsDirty || settingsSaving || settingsSaveTimer !== null;
  $('settings-sections')?.removeAttribute('open');
  window.orcCloseSettingsSearch?.();
  endProjectSpotlight();
  clearSpotlight();
  deactivateInstructions();
  deactivateOrchestrate();
  deactivateIntegrations();
  hideSkills();
  unmountPluginSettingsDetail();
  unmountFileActionsSettings?.();
  forgetSettingsFolds();
  stopAnchorWatch();
  settingsView.hidden = true;
  if (!keepPendingForm) settingsInited = false;
  setSettingsViewActive(false);
  $('settings-btn').setAttribute('label', 'Settings');
}

function focusChangelogHeading() {
  const h = document.querySelector('#changelog-title');
  if (h && $('content-find').hidden) h.focus();
  announce('Settings, changelog');
}

// One changelog bullet: align a conventional-commit type as quiet metadata
// (feat/fix/…) so releases scan at a glance; plain text when there's none.
export function changeLineHtml(line) {
  const m = /^(\w+)(\([^)]*\))?!?:\s*(.+)$/.exec(line);
  if (!m) return `<li><span class="rel-msg">${esc(line)}</span></li>`;
  const type = m[1].toLowerCase();
  return `<li class="rel-change-typed"><span class="rel-type" translate="no">${esc(type)}</span><span class="rel-msg">${esc(m[3])}</span></li>`;
}

export function changelogSubtitle(isPublic = false) {
  return isPublic
    ? 'What changed in each Orc release.'
    : 'Orc automatically creates a release when a fresh run merges to main.';
}

export function changelogHtml(changelog, { isPublic = false } = {}) {
  const empty = isPublic
    ? 'No release notes yet.'
    : 'No releases yet. Orc automatically creates the first release when a fresh run merges to main.';
  return changelog.length ? changelog.map(rel => `
    <section class="rel">
      <div class="rel-head"><h4 class="rel-ver">${rel.runId ? `<a class="settings-version" href="#${encodeURIComponent(rel.runId)}" aria-label="Open run for release ${esc(rel.version)}">${esc(rel.version)}</a>` : esc(rel.version)}</h4>${rel.date ? `<span class="rel-date" aria-label="Released ${esc(rel.date)}">${esc(rel.date)}</span>` : ''}</div>
      ${(Array.isArray(rel.changes) && rel.changes.length) ? `<ul class="rel-changes">${rel.changes.map(changeLineHtml).join('')}</ul>` : ''}
    </section>`).join('') : `<p class="settings-hint">${empty}</p>`;
}

let changelogData = null;
let changelogEtag = null;

function renderChangelog() {
  const view = $('changelog-view');
  const version = settingsData?.version || changelogData?.version || '';
  const changelog = Array.isArray(changelogData?.changelog)
    ? changelogData.changelog
    : (Array.isArray(settingsData?.changelog) ? settingsData.changelog : []);
  const isPublic = Boolean(changelogData?.public ?? settingsData?.public);
  view.innerHTML = `${settingsHeaderHtml({ version, breadcrumb: true })}<section class="changelog-body cp-module" aria-labelledby="changelog-title"><h3 id="changelog-title" tabindex="-1">Changelog</h3><p class="settings-hint">${changelogSubtitle(isPublic)}</p><div id="settings-changelog">${changelogHtml(changelog, { isPublic })}</div></section>`;
  view.removeAttribute('aria-busy');
  focusChangelogHeading();
}

async function loadChangelog() {
  const view = $('changelog-view');
  view.setAttribute('aria-busy', 'true');
  view.innerHTML = `${settingsHeaderHtml({ breadcrumb: true })}<section class="changelog-body cp-module" aria-labelledby="changelog-title"><h3 id="changelog-title" tabindex="-1">Changelog</h3><p class="settings-note" role="status">Loading…</p></section>`;
  try {
    const headers = changelogData && changelogEtag ? { 'If-None-Match': changelogEtag } : {};
    const res = await fetch('/api/changelog', { cache: 'no-store', headers });
    if (res.status !== 304) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      changelogData = await res.json();
      changelogEtag = res.headers?.get?.('ETag') || null;
    }
    renderChangelog();
  } catch (e) {
    view.innerHTML = `${settingsHeaderHtml({ breadcrumb: true })}<section class="changelog-body cp-module" aria-labelledby="changelog-title"><h3 id="changelog-title" tabindex="-1">Changelog</h3><p class="settings-note error" role="alert">Couldn't load changelog: ${esc(e.message)}</p><orc-button id="changelog-retry" variant="ghost" size="compact">Retry</orc-button></section>`;
    view.removeAttribute('aria-busy');
    $('changelog-retry').onclick = loadChangelog;
    focusChangelogHeading();
  }
}

export function showChangelog() {
  showMainView('changelog-view');
  if (changelogData || Array.isArray(settingsData?.changelog)) renderChangelog(); else loadChangelog();
}

export function hideChangelog() { $('changelog-view').hidden = true; }

export const STARTED_RUN_OPTIONS = [
  { value: 'open', label: 'Open it', hint: 'Go straight to the new run’s Chat.' },
  { value: 'background', label: 'Send to background', hint: 'Stay in the composer while the run continues in the sidebar.' },
];
export const startedRunOption = ui => STARTED_RUN_OPTIONS.find(option => option.value === ui.startedRun) || STARTED_RUN_OPTIONS[0];
export const STARTED_RUN_KEY = SHORTCUT_IS_MAC ? '⌘Enter' : 'Ctrl+Enter';

export const PERMISSION_OPTIONS = [
  { value: 'bypass', label: 'Skip checks', hint: 'The agent runs every action without asking.' },
  { value: 'auto', label: 'Auto', hint: 'The agent’s own checks approve or refuse each action. Agents other than Claude Code and Codex have none, and skip them.' },
];

// "Show costs in" dollars or pounds (ui.costCurrency). Unchosen, it shows what
// this device starts on: pounds in the UK.
export const costCurrencyValue = ui => validCostCurrency(ui?.costCurrency) || defaultCostCurrency();
export function costCurrencyOptions() {
  const rate = exchangeRate();
  return [
    { value: 'usd', label: 'Dollars ($)', hint: 'At API prices.' },
    { value: 'gbp', label: 'Pounds (£)', hint: rate
      ? `$1 is £${rate.usdToGbp.toFixed(4)} today.`
      : 'Orc has no rate yet, so costs stay in dollars until it fetches one.' },
  ];
}

// Saves the choice once it was made or differs from this device's start, so
// an unrelated save never pins the region's answer.
export function writeCostCurrency(cfg, value) {
  const chosen = validCostCurrency(value);
  if (!chosen) return;
  if (validCostCurrency(cfg.ui.costCurrency) || chosen !== defaultCostCurrency()) cfg.ui.costCurrency = chosen;
  else delete cfg.ui.costCurrency;
}
