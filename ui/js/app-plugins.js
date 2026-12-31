import { mountPluginPreference } from './connect-status.js';
import { registerMainTab } from './plugin-main-tabs.js';
import { registerRunTab } from './plugin-run-tabs.js';
import { clearPluginThreads, setPluginThreads } from './plugin-threads.js';
import { clearPluginViewGroups, pluginViewGroup, registerViewGroup, syncPluginViewGroups, viewGroupFamily } from './plugin-view-groups.js';
import { afterFirstPaint, foldSidebarForPage, setSidebarView, showMainView } from './core.js';
import { availableThemes, defaultTheme, chooseFunMode, paintedFunMode, pendingFunMode, previewFunMode, savedFunMode, setThemeLoader } from './fun-modes.js';
import { clearThemeComponents, registerThemeComponents, unregisterThemeComponents } from './theme-components.js';
import { setBuiltinSignedIn, setClaudeSignedIn, setCodexSignedIn } from './harnesses.js';
import { liveEventsConnected, onLiveEvent } from './live-events.js';
import { DEFAULT_NAV_ORDER, pluginButtonId } from './sidebar-nav-prefs.js';

const active = new Map();
const destinations = new Map();
export const launchDestination = id => destinations.get(id);
const commands = new Map();
const statuses = new Map();
const accountCards = new Map();
const accountSlots = new Set();
const settingsCards = new Map();
// Packages whose settings a signed-in paired browser may edit; the host saves them.
const pairedSettings = new Set();
const settingsSlots = new Map();
const wideSettings = new Set();
const views = new Map();
// What each package shows as its folder on the Vaults page.
const folders = new Map();
let foldersMade = 0;
export const PLUGIN_FOLDERS_CHANGED = 'orc-plugin-folders';
const foldersChanged = () => window.dispatchEvent(new Event(PLUGIN_FOLDERS_CHANGED));
const assetsExplorers = new Map();
const feedbackNotes = new Map();
const planToolRenderers = new Set();
const planToolListeners = new Set();
export const pluginCommands = () => [...commands.values()].flatMap(read => read());
// The note box a package puts on Give Orc feedback, or undefined for the form.
export const pluginFeedbackNote = () => [...feedbackNotes.values()][0];
// The same once the page's packages have started, for a press that beats them.
// One that is slow to start holds the press up only this long.
const FEEDBACK_NOTE_WAIT_MS = 3000;
export const startedFeedbackNote = () => Promise.race([
  startup, new Promise(resolve => { setTimeout(resolve, FEEDBACK_NOTE_WAIT_MS); }),
]).then(pluginFeedbackNote);
export const pluginStatuses = () => [...statuses.values()];
export const planToolExtensions = () => planToolRenderers;
export function onPlanToolsChanged(fn) {
  planToolListeners.add(fn);
  return () => planToolListeners.delete(fn);
}
export function extendPlanTools(id, render) {
  planToolRenderers.add(render);
  for (const listener of planToolListeners) {
    try { listener(); } catch {}
  }
  return () => {
    planToolRenderers.delete(render);
    document.querySelectorAll(`[data-plan-extension="${CSS.escape(id)}"]`).forEach(node => node.remove());
  };
}
// A package whose settings are an editor, not a form, asks for the page's full width.
export const pluginSettingsWide = id => wideSettings.has(id);
// This Mac opens every package's settings; a paired browser only those a
// package opens to it.
function settingsMount(id, state = globalThis.ORC_APP_PLUGINS) {
  return state?.canManage || (state?.canSwitch && pairedSettings.has(id)) ? settingsCards.get(id)?.mount : undefined;
}
// Hidden packages and required packages that are not themes (Skills) are part
// of Orc: Settings lists no row or switch for either. Required themes stay
// listed in Appearance, which filters by theme itself.
export const listedPlugin = plugin => !plugin.hidden && !(plugin.required && !plugin.contributes?.theme);
// A theme's own frontend script is part of the theme. A plugin that adds
// anything else (a backend, skills, commands) is a tool as well, so the Plugin
// hub lists it beside its card in Appearance.
const THEME_PARTS = new Set(['theme', 'frontend']);
export const themeOnlyPlugin = plugin => Boolean(plugin?.contributes?.theme)
  && Object.keys(plugin.contributes).every(key => THEME_PARTS.has(key));
export const hubPlugin = plugin => listedPlugin(plugin) && !themeOnlyPlugin(plugin);

export const canOpenPluginSettings = (plugin, state = globalThis.ORC_APP_PLUGINS) =>
  Boolean(plugin && (plugin.enabled && plugin.state === 'enabled')
    && settingsMount(plugin.id, state));
// Setup stays reachable from the hub even before a tool is ready for the palette.
export const pluginSetup = id => settingsCards.get(id)?.setup;
export const pluginSignIn = id => settingsCards.get(id)?.signedIn;
export const configurablePlugins = (state = globalThis.ORC_APP_PLUGINS) =>
  (state?.plugins || []).filter(plugin => canOpenPluginSettings(plugin, state) && !pluginSetup(plugin.id)?.needed)
    .map(plugin => {
      // Packages built into Orc have no Plugin hub row to lead to their settings.
      const tab = plugin.hidden && settingsCards.get(plugin.id)?.tab;
      return tab ? { ...plugin, settingsTab: tab } : plugin;
    });

// A package's picture as a sidebar button draws it. The sidebar's menus copy an
// icon's <svg> and nothing else, so the picture goes inside one.
export const pictureIcon = src => `<svg class="footer-picture" width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><image href="${src}" width="24" height="24"/></svg>`;
const ownIcon = plugin => (plugin.icon ? plugin.base + plugin.icon : '');

/**
 * The running packages with something of their own to open that is not one of
 * Orc's tools (DEFAULT_NAV_ORDER), for the Vaults page and the sidebar to
 * list: a screen, or the settings of one the user installed. `buttonId` is the
 * sidebar button it brings, or '' when it brings none. `folder` is what it
 * shows on the Vaults page, or null.
 */
export function pluginScreens(state = globalThis.ORC_APP_PLUGINS) {
  const tools = new Set(DEFAULT_NAV_ORDER), taken = new Set();
  return (state?.plugins || []).flatMap(plugin => {
    if (!active.has(plugin.id) || !hubPlugin(plugin)) return [];
    const view = views.get(plugin.id);
    const folder = folders.get(plugin.id) || null;
    const group = pluginViewGroup(plugin.id);
    // The one Vaults draws for a pinned plugin is not the plugin's own.
    const button = !group && view && [...document.querySelectorAll('#sidebar-footer > [href]')]
      .find(item => item.id && item.id !== pluginButtonId(plugin.id) && item.getAttribute('href') === `#${view.hash}`);
    const buttonId = group?.buttonId || button?.id || '';
    if (tools.has(buttonId) || taken.has(buttonId) || (!buttonId && plugin.bundled && !folder)) return [];
    if (buttonId) taken.add(buttonId);
    const href = group?.href || (view ? `#${view.hash}` : canOpenPluginSettings(plugin, state) ? `#settings/plugin/${encodeURIComponent(plugin.id)}` : '');
    return href ? [{ id: plugin.id, name: plugin.name, icon: ownIcon(plugin), href, buttonId, folder, badge: group?.badge || 0, updateReady: Boolean(plugin.git?.latest) }] : [];
  });
}

const matchesView = (view, hash) => view.hash === hash || Boolean(view.subroutes && String(hash || '').startsWith(view.hash + '/'));
const resolveSidebar = view => (typeof view?.sidebar === 'function' ? view.sidebar() : view?.sidebar) || null;
let activeSidebarPluginId = null;

function applySidebarView(ownerId, view) {
  const spec = resolveSidebar(view);
  if (spec) {
    activeSidebarPluginId = ownerId;
    setSidebarView(spec);
  } else {
    activeSidebarPluginId = null;
    setSidebarView(null);
  }
}

export function pluginViewHasSidebar(hash) {
  const view = [...views.values()].find(item => matchesView(item, hash));
  return Boolean(resolveSidebar(view));
}

export function hidePluginViews(hash) {
  let matching = null;
  for (const [id, view] of views) {
    if (matchesView(view, hash)) matching = [id, view];
    else view.hide();
  }
  applySidebarView(matching?.[0] || null, matching?.[1] || null);
  syncPluginViewGroups(hash);
  // Welcome is for a computer with no runs, so its empty list folds away too.
  // Ready to ship and the gallery need the width for their pictures.
  // Keep the initial fold until the plugin can register its view or fail to start.
  foldSidebarForPage(hash === 'welcome' || /^(ready|run-gallery)(\/|$)/.test(hash)
    || (!startupSettled && hash === window.ORC_WIDE_START)
    || [...views.values()].some(view => matchesView(view, hash) && (typeof view.wide === 'function' ? view.wide(hash) : view.wide)));
}

export function showPluginView(hash) {
  const view = [...views.values()].find(item => matchesView(item, hash));
  if (!view) return false;
  // The router has already hidden every other plugin's.
  showMainView();
  view.show(hash);
  return true;
}

export function pluginViewFamily(hash) {
  return viewGroupFamily(hash) || [...views.values()].find(item => matchesView(item, hash))?.hash;
}

export function runAssetsExplorer(run) {
  if (!run) return null;
  for (const entry of assetsExplorers.values()) {
    try {
      if (!entry.when || entry.when(run)) return entry;
    } catch (error) {
      console.warn('Could not check assets explorer', entry.pluginId, error);
    }
  }
  return null;
}

// A view being left may hold the move (unsaved edits) through `leave`, and
// the view being opened may redirect it through `intercept`.
export function beforePluginRoute(hash, event, fromHash = null) {
  const leaving = fromHash === null ? null
    : [...views.values()].find(item => matchesView(item, fromHash) && !matchesView(item, hash));
  const held = leaving?.leave?.(hash, event);
  if (held?.stop) return held;
  const view = [...views.values()].find(item => matchesView(item, hash));
  return view?.intercept?.(hash, event) || null;
}

export function isPluginOverlayRoute(hash) {
  const view = [...views.values()].find(item => matchesView(item, hash));
  return Boolean(view?.isOverlay?.(hash));
}

export function mountPluginSettingsCards(root) {
  for (const [slot, mounted] of settingsSlots) {
    if (root?.contains(slot) && slot.isConnected && settingsMount(slot.dataset.pluginSettings) === mounted.mount) continue;
    mounted.cleanup?.();
    slot.replaceChildren();
    settingsSlots.delete(slot);
  }
  for (const slot of root?.querySelectorAll('[data-plugin-settings]') || []) {
    const mount = settingsMount(slot.dataset.pluginSettings);
    if (!mount || settingsSlots.has(slot)) continue;
    settingsSlots.set(slot, { mount, cleanup: mount(slot) });
  }
}

// Settings → Account keeps two slots, and each enabled package that
// registered an Accounts card gets its own settings card in one of them, in
// plugin order: a package that adds an agent among the agents'
// logins (data-plugin-accounts="agents"), any other beside GitHub. A card is
// mounted again whenever Settings redraws its slot, and its cleanup runs when
// the package is disabled or the slot leaves the page.
const addsAgent = id => (globalThis.ORC_APP_PLUGINS?.plugins || []).some(plugin => plugin.id === id && plugin.contributes?.harness);

export function mountPluginAccounts(slot) {
  if (!slot) return;
  accountSlots.add(slot);
  syncAccountSlots();
}

function syncAccountSlots() {
  for (const slot of [...accountSlots]) {
    if (!slot.isConnected) {
      for (const card of slot.children) card.orcCleanup?.();
      accountSlots.delete(slot);
      continue;
    }
    for (const card of [...slot.children]) {
      if (accountCards.get(card.dataset.pluginAccount) === card.orcMount) continue;
      card.orcCleanup?.();
      card.remove();
    }
    const agents = slot.dataset.pluginAccounts === 'agents';
    for (const [id, mount] of accountCards) {
      if (addsAgent(id) !== agents || slot.querySelector(`[data-plugin-account="${CSS.escape(id)}"]`)) continue;
      const card = document.createElement('div');
      card.className = agents ? 'settings-card login-module' : 'settings-card';
      card.dataset.pluginAccount = id;
      card.dataset.settingsAnchor = id;
      card.orcMount = mount;
      slot.append(card);
      try {
        card.orcCleanup = mount(card) || null;
      } catch (error) {
        card.remove();
      }
    }
  }
  // An agent's card gets its CLI check drawn into its heading (account-logins.js).
  document.dispatchEvent(new CustomEvent('orc:plugin-accounts'));
}
let applying = Promise.resolve();

const pluginSkills = state => (state?.plugins || [])
  .filter(plugin => plugin.enabled && plugin.contributes?.skills?.length)
  .map(plugin => `${plugin.id} ${plugin.digest}`).sort().join('\n');

// Each package after the packages it requires; a cycle keeps list order.
function startOrder(wanted) {
  const order = [];
  const seen = new Set();
  const visit = (plugin, path) => {
    if (!plugin || seen.has(plugin.id) || path.has(plugin.id)) return;
    path.add(plugin.id);
    for (const need of plugin.requires || []) visit(wanted.get(need), path);
    seen.add(plugin.id);
    order.push(plugin);
  };
  for (const plugin of wanted.values()) visit(plugin, new Set());
  return order;
}

// A package's hooks into the shell, which `activate` receives.
function pluginContext(plugin, running) {
  const { controller, requires } = running;
  return {
    signal: controller.signal, base: plugin.base,
    requires: Object.fromEntries(requires.map(need => [need, active.get(need)?.module])),
    runTab: spec => registerRunTab(plugin.id, spec, controller.signal),
    mainTab: spec => registerMainTab(plugin.id, spec, controller.signal),
    async setupMcp(options) {
      const client = active.get('mcp-client');
      if (!client?.module?.setupMcp) return { status: 'disabled' };
      return client.module.setupMcp(options, client.plugin.base, client.controller.signal);
    },
    commands: read => commands.set(plugin.id, read),
    rememberPreference: mountPluginPreference,
    accounts(mount) {
      if (controller.signal.aborted) return;
      if (mount) accountCards.set(plugin.id, mount);
      else accountCards.delete(plugin.id);
      if (active.has(plugin.id)) syncAccountSlots();
    },
    settings: (mount, { wide = false, paired = false, setup, signedIn, tab } = {}) => {
      if (controller.signal.aborted) return;
      settingsCards.set(plugin.id, { mount, setup, signedIn, tab });
      if (paired) pairedSettings.add(plugin.id);
      if (wide) wideSettings.add(plugin.id);
    },
    view(value) {
      if (controller.signal.aborted) return;
      if (value) views.set(plugin.id, value);
      else {
        views.delete(plugin.id);
        if (activeSidebarPluginId === plugin.id) applySidebarView(null, null);
      }
    },
    // Its folder on the Vaults page: see app-plugins/README.md.
    folder({ hue, chroma, draw } = {}) {
      if (!Number.isFinite(hue) || typeof draw !== 'function') throw new Error('Invalid folder');
      const folder = { made: ++foldersMade, hue, chroma: Number.isFinite(chroma) ? chroma : null, draw, status: null, count: '', updatedAt: '' };
      if (!controller.signal.aborted) {
        folders.set(plugin.id, folder);
        foldersChanged();
      }
      return {
        update({ status = folder.status, count = folder.count, updatedAt = folder.updatedAt } = {}) {
          Object.assign(folder, { status, count, updatedAt });
          if (folders.get(plugin.id) === folder) foldersChanged();
        },
      };
    },
    // Keep the sidebar drawing. The package picture is a fallback for plugins without one.
    viewGroup: spec => registerViewGroup(plugin.id, !spec?.icon && plugin.icon && !DEFAULT_NAV_ORDER.includes(spec?.buttonId)
      ? { ...spec, icon: pictureIcon(ownIcon(plugin)) } : spec, controller.signal),
    assetsExplorer: spec => {
      if (controller.signal.aborted) return;
      if (!spec) {
        assetsExplorers.delete(plugin.id);
        return;
      }
      if (typeof spec !== 'object') throw new Error('Invalid assets explorer');
      const rawHash = typeof spec.hash === 'string' ? spec.hash.trim().replace(/^#/, '') : '';
      const action = typeof spec.action === 'function' ? spec.action : null;
      if ((!rawHash && !action) || (spec.when != null && typeof spec.when !== 'function')) {
        throw new Error('Invalid assets explorer');
      }
      assetsExplorers.set(plugin.id, {
        pluginId: plugin.id,
        label: typeof spec.label === 'string' && spec.label.trim() ? spec.label.trim() : 'Assets Explorer',
        title: typeof spec.title === 'string' && spec.title.trim() ? spec.title.trim() : '',
        itemsLabel: typeof spec.itemsLabel === 'string' && spec.itemsLabel.trim() ? spec.itemsLabel.trim() : 'checkout targets',
        hash: rawHash || null,
        action,
        when: spec.when || null,
      });
    },
    // `spec` is { sub, mount(host, point) }: see js/feedback-point.js.
    feedbackNote: spec => {
      if (typeof spec?.mount !== 'function') throw new Error('Invalid feedback note');
      if (!controller.signal.aborted) feedbackNotes.set(plugin.id, spec);
    },
    destination(spec, lifetime = controller.signal) {
      if (controller.signal.aborted || lifetime.aborted) return;
      const item = { ...spec, id: 'plugin:' + plugin.id, name: plugin.name };
      const changed = () => document.dispatchEvent(new CustomEvent('orc:destinations'));
      destinations.set(plugin.id, item);
      lifetime.addEventListener('abort', () => {
        if (destinations.get(plugin.id) !== item) return;
        destinations.delete(plugin.id);
        changed();
      }, { once: true });
      changed();
    },
    threads: (agent, list, { openInView = false, source } = {}) => {
      const view = openInView && views.get(plugin.id);
      if (!controller.signal.aborted) setPluginThreads(plugin.id, agent, list, view?.subroutes ? view.hash : '', source);
    },
    status: value => {
      if (controller.signal.aborted) return;
      if (value) statuses.set(plugin.id, value); else statuses.delete(plugin.id);
      window.dispatchEvent(new Event('orc-plugin-status'));
    },
  };
}

// Everything a package registered goes with it.
async function stopPlugin(id, running) {
  running.controller.abort();
  await running.dispose?.();
  running.style?.remove();
  if (running.theme) unregisterThemeComponents(running.theme);
  commands.delete(id);
  statuses.delete(id);
  accountCards.delete(id);
  settingsCards.delete(id);
  pairedSettings.delete(id);
  wideSettings.delete(id);
  views.delete(id);
  folders.delete(id);
  if (activeSidebarPluginId === id) applySidebarView(null, null);
  assetsExplorers.delete(id);
  feedbackNotes.delete(id);
  setPluginThreads(id, '', []);
}

async function activateFrontend(running, module) {
  if (running.controller.signal.aborted) return;
  running.module = module;
  const dispose = await module.activate(pluginContext(running.plugin, running));
  // A stop during activation found nothing to dispose of.
  if (running.controller.signal.aborted) await dispose?.();
  else running.dispose = dispose;
}

const themeRunning = themeId => [...active.values()].find(running => running.theme === themeId) || null;

function loadTheme(running) {
  if (!running.ready) {
    const ready = activateTheme(running);
    running.ready = ready;
    ready.then(() => { running.loaded = true; }, () => { if (running.ready === ready) running.ready = null; });
  }
  return running.ready;
}

async function activateTheme(running) {
  const { plugin, controller } = running;
  const theme = plugin.contributes.theme;
  const current = () => !controller.signal.aborted && active.get(plugin.id) === running;
  try {
    for (const need of running.requires) {
      const required = active.get(need);
      if (required?.theme) await loadTheme(required);
    }
    if (!current()) return;
    const frontend = themeOnlyPlugin(plugin) && plugin.contributes.frontend ? import(plugin.base + plugin.contributes.frontend) : null;
    const components = theme.components ? import(plugin.base + theme.components) : null;
    frontend?.catch(() => {});
    components?.catch(() => {});
    // The startup script wrote the painted theme's link, and a page back from
    // the cache keeps the links it loaded.
    const existing = document.querySelector(`link[data-app-plugin-style="${CSS.escape(plugin.id)}"]`);
    const style = existing || document.createElement('link');
    style.rel = 'stylesheet';
    if (!existing) style.href = plugin.base + theme.css;
    style.dataset.appPluginStyle = plugin.id;
    running.style = style;
    if (!existing) {
      const loaded = new Promise((resolve, reject) => {
        style.onload = resolve;
        style.onerror = () => reject(new Error(`${plugin.name || plugin.id}: ${theme.css} did not load.`));
      });
      document.head.append(style);
      await loaded;
    }
    if (!current()) return;
    if (components) {
      try {
        const compModule = await components;
        if (!current()) return;
        registerThemeComponents(theme.id, compModule?.default || compModule);
      } catch (compError) {
        console.warn(`[orc-theme] ${theme.id} components: ${compError?.message || compError}`);
      }
    }
    if (frontend) await activateFrontend(running, await frontend);
  } catch (error) {
    if (!current()) return;
    active.delete(plugin.id);
    await stopPlugin(plugin.id, running);
    plugin.error = String(error);
    plugin.state = 'error';
    // Its package is sound as far as the server knows, so it can be tried again.
    plugin.loadFailed = true;
    window.dispatchEvent(new Event('orc-plugins-changed'));
    throw error;
  }
}

let startupThemesReady = false;
let startupSettled = false;
let resolveStartup;
const startup = new Promise(resolve => { resolveStartup = resolve; });

function finishStartup() {
  if (startupSettled) return;
  startupThemesReady = true;
  startupSettled = true;
  document.documentElement.dataset.pluginsReady = '';
  resolveStartup();
}

// previewFunMode asks before it paints: null paints at once, a promise once
// the theme has loaded. A theme asked for before the plugins first start
// waits for them.
function themeLoader(themeId) {
  const running = themeRunning(themeId);
  if (!running && !startupSettled) return startup.then(() => themeLoader(themeId));
  if (!running || running.loaded) return null;
  return loadTheme(running);
}
setThemeLoader(themeLoader);

// Core routes handled by the shell itself without waiting for non-theme plugins.
// Any other hash (such as #prs, #vaults, #mcp-client, #calendar, #radio) may
// belong to a plugin view, so non-theme plugins activate immediately for it.
const CORE_BOOT_ROUTES = new Set([
  '', 'new', 'new-theme', 'themes', 'settings', 'stats', 'activity', 'servers', 'changelog',
  'gallery', 'run-gallery', 'welcome', 'bots', 'skills',
]);
function isCoreBootHash(rawHash = typeof location === 'object' ? location.hash : '') {
  const hash = String(rawHash || '').replace(/^#/, '');
  if (!hash) return true;
  const head = hash.split('/', 1)[0];
  if (CORE_BOOT_ROUTES.has(head)) return true;
  // A plugin's own address can go deeper than its view (#mcp-client/global).
  if (window.ORC_APP_PLUGINS?.plugins?.some(plugin => plugin.id === head)) return false;
  if (hash.includes('/') || /-\d{8}-\d{4}$/.test(head)) return true;
  return false;
}

export function applyAppPlugins(state, { deferNonThemes = null, settleStartup = false } = {}) {
  applying = applying.catch(() => {}).then(async () => {
    const paintedAtStart = document.documentElement.dataset.funMode;
    const before = paintedFunMode();
    const saved = savedFunMode();
    const skillsBefore = pluginSkills(window.ORC_APP_PLUGINS);
    window.ORC_APP_PLUGINS = state;
    const wanted = new Map(state.plugins.filter(plugin => plugin.enabled && plugin.state === 'enabled' && !plugin.error).map(plugin => [plugin.id, plugin]));
    // A package stops with anything it requires, and starts again after it.
    const stopping = new Set([...active].filter(([id, running]) => wanted.get(id)?.digest !== running.digest).map(([id]) => id));
    for (let grew = true; grew;) {
      grew = false;
      for (const [id, running] of active) {
        if (stopping.has(id) || !running.requires.some(need => stopping.has(need))) continue;
        stopping.add(id);
        grew = true;
      }
    }
    for (const [id, running] of [...active].reverse()) {
      if (!stopping.has(id)) continue;
      // A theme that never loaded has nothing registered and no stylesheet.
      active.delete(id);
      await stopPlugin(id, running);
      if (running.theme) document.documentElement.removeAttribute('data-' + running.theme);
    }
    const starting = startOrder(wanted).filter(plugin => !active.has(plugin.id));
    // A mixed package shares one lifetime across the two loading paths.
    const startingPlugins = starting.map(plugin => ({
      controller: new AbortController(), digest: plugin.digest, requires: plugin.requires || [],
      plugin, theme: plugin.contributes?.theme?.id,
    }));
    for (const running of startingPlugins) {
      if (running.theme) active.set(running.plugin.id, running);
    }
    const appPlugins = startingPlugins.filter(({ plugin, theme }) =>
      !theme || (plugin.contributes.frontend && !themeOnlyPlugin(plugin)));
    let wantedSaved = saved;
    try { wantedSaved = localStorage.getItem('orcFunMode') || saved; } catch {}
    // A pick still loading is what the page is about to paint.
    const wantedPainted = pendingFunMode() || (document.documentElement.dataset.funMode !== paintedAtStart
      ? document.documentElement.dataset.funMode
      : before);
    const listed = id => availableThemes().some(theme => theme.id === id);
    // The base, the saved and the painted theme load before anything paints;
    // a theme that fails to load leaves the list, so ask again until none do.
    for (let failed = true; failed;) {
      failed = false;
      const needed = new Set(availableThemes().filter(theme => theme.required).map(theme => theme.id));
      for (const id of [wantedSaved, wantedPainted]) needed.add(listed(id) ? id : defaultTheme());
      await Promise.all([...needed].map(id => {
        const running = themeRunning(id);
        return running && loadTheme(running).catch(() => { failed = true; });
      }));
    }
    if (!listed(wantedSaved)) chooseFunMode(defaultTheme(), wantedSaved);
    previewFunMode(listed(wantedPainted) ? wantedPainted : defaultTheme());
    startupThemesReady = true;
    if (appPlugins.length && deferNonThemes) {
      await deferNonThemes;
    }
    // Download together, then activate in dependency order.
    const modules = new Map(appPlugins.filter(({ plugin }) => plugin.contributes?.frontend)
      .map(({ plugin }) => [plugin.id, import(plugin.base + plugin.contributes.frontend)]));
    for (const loading of modules.values()) loading.catch(() => {});
    for (const running of appPlugins) {
      const { plugin, requires, controller } = running;
      if (controller.signal.aborted) continue;
      try {
        const missing = requires.find(need => !active.has(need));
        if (missing) throw new Error(plugin.name + ' needs the ' + (state.plugins.find(other => other.id === missing)?.name || missing) + ' plugin.');
        for (const need of requires) if (active.get(need).theme) await loadTheme(active.get(need));
        if (modules.has(plugin.id)) await activateFrontend(running, await modules.get(plugin.id));
        if (!controller.signal.aborted) active.set(plugin.id, running);
      } catch (error) {
        active.delete(plugin.id);
        await stopPlugin(plugin.id, running);
        plugin.error = String(error);
        plugin.state = 'error';
      }
    }
    syncAccountSlots();
    mountPluginSettingsCards(document.querySelector('#settings-view:not([hidden]) > .settings-tab-view:not([hidden])')
      || document.getElementById('settings-body'));
    if (settleStartup) finishStartup();
    window.dispatchEvent(new Event('orc-plugin-status'));
    window.dispatchEvent(new Event('orc-plugins-changed'));
    if (pluginSkills(state) !== skillsBefore) window.dispatchEvent(new Event('orc-skills-changed'));
  });
  return applying;
}

// Loads a listed theme's files without painting it. One that failed to load
// before starts again from a fresh read of the plugins.
export async function loadAppTheme(themeId) {
  if (window.ORC_APP_PLUGINS.plugins.some(plugin => plugin.loadFailed && plugin.contributes.theme.id === themeId)) {
    await refreshAppPlugins({ force: true });
  }
  await themeLoader(themeId);
}

// Opening Settings asks from several cards at once. Callers that ask while a
// read is in flight share it, unless a change was posted after it started.
const POLL_VISIBLE_MS = 5000;
const POLL_SSE_MS = 15000;
const POLL_HIDDEN_MS = 60000;

let refreshing = null;
let pluginChanges = 0;
let lastPluginsEtag = null;
let pluginsPushedByServer = false;
let lastPollAt = 0;
export const notePluginChange = () => { pluginChanges++; lastPluginsEtag = null; };

export function refreshAppPlugins({ force = false } = {}) {
  if (!force && refreshing?.changes === pluginChanges) return refreshing.promise;
  const entry = { changes: pluginChanges, harnesses: window.ORC_BUILTIN_HARNESSES };
  entry.promise = (async () => {
    lastPollAt = Date.now();
    const headers = (!force && lastPluginsEtag) ? { 'If-None-Match': lastPluginsEtag } : undefined;
    const response = await fetch('/api/app-plugins', { cache: 'no-store', ...(headers ? { headers } : {}) });
    if (response.status === 304) {
      await applying;
      return window.ORC_APP_PLUGINS;
    }
    if (!response.ok) throw new Error('Could not read application plugins');
    const etag = response.headers?.get?.('ETag') || null;
    if (etag) lastPluginsEtag = etag;
    pluginsPushedByServer = response.headers?.get?.('X-Orc-Live-Events') === '1';
    const { builtinHarnesses = [], claudeSignedIn: claudeReady, codexSignedIn: codexReady, ...state } = await response.json();
    // An account action or newer poll may have replaced the sign-in state mid-request.
    if (refreshing === entry && entry.harnesses === window.ORC_BUILTIN_HARNESSES) {
      for (const harness of builtinHarnesses) setBuiltinSignedIn(harness.id, harness.signedIn);
    } else lastPluginsEtag = null;
    if (typeof claudeReady === 'boolean') setClaudeSignedIn(claudeReady);
    if (typeof codexReady === 'boolean') setCodexSignedIn(codexReady);
    if (JSON.stringify(state) !== JSON.stringify(window.ORC_APP_PLUGINS)) await applyAppPlugins(state);
    else await applying;
    return state;
  })().finally(() => { if (refreshing === entry) refreshing = null; });
  refreshing = entry;
  return entry.promise;
}

export const appThemeReady = () => startupThemesReady;
export const appPluginsSettled = () => startupSettled;
export const whenAppPluginsReady = () => startup;

export async function mutatePlugins(state, action, extra = {}) {
  notePluginChange();
  const response = await fetch('/api/app-plugins', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, revision: state.revision, ...extra }),
  });
  const result = await response.json();
  // `code` names a Git failure (auth, missing, branch) so a form can offer a retry.
  if (!response.ok) throw Object.assign(new Error(result.error || `Plugin action failed (${response.status})`), { code: result.code, status: response.status });
  await applyAppPlugins(result);
  return result;
}

// A window on another computer's Orc still lists this computer's themes, so a
// change to one carries this computer's revision.
export const mutateTheme = (state, action, id) => mutatePlugins(
  typeof state.hostRevision === 'number' ? { ...state, revision: state.hostRevision } : state, action, { id });

// A plugin is on once it is installed and enabled. Everything else, a bundled
// plugin never installed included, is off.
export const pluginOn = plugin => Boolean(plugin.installed && plugin.enabled);
export const isPrivatePlugin = plugin => Boolean(plugin.private || !plugin.bundled);
// This Mac switches any package; a signed-in paired browser switches only
// the ones that ship with Orc, which are reviewed with Orc.
export const canSwitchPlugin = (plugin, state) => Boolean(!plugin.required && !plugin.setupPlugin
  && (state.canManage ? plugin.installed || plugin.bundled : state.canSwitch && plugin.bundled && !plugin.linked));
// A switch's action: off keeps the package and its data.
export const switchAction = (plugin, on) => (!on ? 'disable' : plugin?.installed ? 'enable' : 'add');
export async function startAppPlugins({ deferNonThemes } = {}) {
  // Run pictures can paint before deferred frontends start. Each media
  // filter removes its own guard once it has applied the user's settings.
  for (const plugin of window.ORC_APP_PLUGINS.plugins) {
    if (plugin.holdMedia !== true || !plugin.enabled || plugin.state !== 'enabled' || plugin.error || !plugin.contributes?.frontend) continue;
    const guard = document.createElement('style');
    guard.dataset.mediaGuard = plugin.id;
    guard.textContent = 'img, video, iframe, .cv-frame { visibility: hidden !important; }';
    document.head.append(guard);
  }
  const defer = deferNonThemes !== undefined
    ? (isCoreBootHash() ? deferNonThemes : null)
    : (isCoreBootHash() ? new Promise(resolve => afterFirstPaint(resolve, { timeout: 600 })) : null);
  await applyAppPlugins(window.ORC_APP_PLUGINS, { deferNonThemes: defer, settleStartup: true }).finally(finishStartup);
  lastPollAt = Date.now();
  window.addEventListener('focus', () => refreshAppPlugins().catch(() => {}));
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshAppPlugins().catch(() => {});
  });
  onLiveEvent('plugins', () => refreshAppPlugins({ force: true }).catch(() => {}));
  const pollTick = () => {
    const interval = document.hidden
      ? POLL_HIDDEN_MS
      : (liveEventsConnected() && pluginsPushedByServer ? POLL_SSE_MS : POLL_VISIBLE_MS);
    if (Date.now() - lastPollAt < interval) return;
    refreshAppPlugins().catch(() => {});
  };
  const poll = () => setInterval(pollTick, POLL_VISIBLE_MS);
  let timer = poll();
  window.addEventListener('pagehide', () => {
    const theme = paintedFunMode();
    clearInterval(timer);
    for (const running of active.values()) { running.controller.abort(); running.dispose?.(); }
    if (activeSidebarPluginId) applySidebarView(null, null);
    clearThemeComponents();
    clearPluginViewGroups();
    clearPluginThreads();
    for (const registry of [active, commands, statuses, accountCards, settingsCards, pairedSettings, wideSettings, views, folders, assetsExplorers, feedbackNotes]) registry.clear();
    // A reloading webview can keep drawing this document until the next one paints.
    previewFunMode(theme);
  });
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    clearInterval(timer);
    timer = poll();
    applyAppPlugins(window.ORC_APP_PLUGINS);
  });
}
