import { registerMainTab } from './plugin-main-tabs.js';
import { registerRunTab } from './plugin-run-tabs.js';
import { clearPluginViewGroups, registerViewGroup, syncPluginViewGroups, viewGroupFamily } from './plugin-view-groups.js';
import { afterFirstPaint, foldSidebarForPage } from './core.js';
import { availableThemes, defaultTheme, chooseFunMode, paintedFunMode, pendingFunMode, previewFunMode, savedFunMode, setThemeLoader } from './fun-modes.js';
import { clearThemeComponents, registerThemeComponents, unregisterThemeComponents } from './theme-components.js';
import { setBuiltinSignedIn, setClaudeSignedIn, setCodexSignedIn } from './harnesses.js';
import { liveEventsConnected, onLiveEvent } from './live-events.js';

const active = new Map();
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
const assetsExplorers = new Map();
const notesProviders = new Map();
const planToolRenderers = new Set();
const planToolListeners = new Set();
let notesHost = null;
let mountedNotes = null;
let pendingRevealNoteId = null;
export const pluginCommands = () => [...commands.values()].flatMap(read => read());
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
export const configurablePlugins = (state = globalThis.ORC_APP_PLUGINS) =>
  (state?.plugins || []).filter(plugin => canOpenPluginSettings(plugin, state) && !pluginSetup(plugin.id)?.needed);

function syncNotesMount() {
  const entry = [...notesProviders.values()][0] || null;
  if (!entry || !notesHost) {
    mountedNotes?.dispose?.();
    mountedNotes = null;
    return;
  }
  if (!mountedNotes) {
    mountedNotes = entry(notesHost);
    if (notesHost.view && !notesHost.view.hidden) mountedNotes?.show?.();
    if (pendingRevealNoteId) {
      const id = pendingRevealNoteId;
      pendingRevealNoteId = null;
      mountedNotes?.reveal?.(id);
    }
  }
}

export function mountNotesHost(host) {
  notesHost = host;
  mountedNotes?.dispose?.();
  mountedNotes = null;
  syncNotesMount();
}

export function showPluginNotes() { mountedNotes?.show?.(); }
export function hidePluginNotes() { mountedNotes?.hide?.(); }
export async function revealPluginNote(id) {
  if (!mountedNotes) {
    pendingRevealNoteId = id;
    return null;
  }
  pendingRevealNoteId = null;
  return mountedNotes.reveal(id);
}
export function flashPluginNote(id) { return mountedNotes ? mountedNotes.flash(id) : false; }
export function pluginNoteTicket(id) { return mountedNotes ? mountedNotes.ticket(id) : null; }
export function holdPluginNotes(ids) { return mountedNotes?.hold?.(ids) || { restore() {} }; }

const matchesView = (view, hash) => view.hash === hash || Boolean(view.subroutes && String(hash || '').startsWith(view.hash + '/'));

export function hidePluginViews(hash) {
  for (const view of views.values()) if (!matchesView(view, hash)) view.hide();
  syncPluginViewGroups(hash);
  foldSidebarForPage([...views.values()].some(view => view.wide && matchesView(view, hash)));
}

export function showPluginView(hash) {
  const view = [...views.values()].find(item => matchesView(item, hash));
  if (!view) return false;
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
    accounts: mount => { if (!controller.signal.aborted) accountCards.set(plugin.id, mount); },
    settings: (mount, { wide = false, paired = false, setup } = {}) => {
      if (controller.signal.aborted) return;
      settingsCards.set(plugin.id, { mount, setup });
      if (paired) pairedSettings.add(plugin.id);
      if (wide) wideSettings.add(plugin.id);
    },
    view: value => { if (!controller.signal.aborted) views.set(plugin.id, value); },
    viewGroup: spec => registerViewGroup(plugin.id, spec, controller.signal),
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
    notes: factory => {
      if (controller.signal.aborted) return;
      notesProviders.set(plugin.id, factory);
      syncNotesMount();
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
  assetsExplorers.delete(id);
  if (notesProviders.delete(id)) syncNotesMount();
}

// A theme's CSS and components load on first use. Only a frontend dedicated
// to that theme waits with them. A mixed package can add tabs in any theme.
function themeOnly(plugin) {
  return plugin.contributes?.theme && Object.keys(plugin.contributes)
    .every(key => key === 'theme' || key === 'frontend');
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
    const frontend = themeOnly(plugin) && plugin.contributes.frontend ? import(plugin.base + plugin.contributes.frontend) : null;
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
    window.dispatchEvent(new Event('orc-plugins-changed'));
    throw error;
  }
}

let startupThemesReady = false;
let startupSettled = false;
let startupDone;
const startup = new Promise(resolve => { startupDone = resolve; });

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
  '', 'new', 'new-theme', 'settings', 'stats', 'activity', 'servers', 'changelog',
  'gallery', 'welcome', 'bots', 'skills',
]);
function isCoreBootHash(rawHash = typeof location === 'object' ? location.hash : '') {
  const hash = String(rawHash || '').replace(/^#/, '');
  if (!hash) return true;
  const head = hash.split('/', 1)[0];
  if (CORE_BOOT_ROUTES.has(head)) return true;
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
      !theme || (plugin.contributes.frontend && !themeOnly(plugin)));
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
    mountPluginSettingsCards(document.getElementById('settings-body'));
    if (settleStartup) {
      startupThemesReady = true;
      startupSettled = true;
      startupDone();
    }
    window.dispatchEvent(new Event('orc-plugin-status'));
    window.dispatchEvent(new Event('orc-plugins-changed'));
    if (pluginSkills(state) !== skillsBefore) window.dispatchEvent(new Event('orc-skills-changed'));
  });
  return applying;
}

// Loads a listed theme's files without painting it.
export function loadAppTheme(themeId) {
  return themeLoader(themeId) || Promise.resolve();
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

// A plugin is on once it is installed and enabled. Everything else, a bundled
// plugin never installed included, is off.
export const pluginOn = plugin => Boolean(plugin.installed && plugin.enabled);
export async function startAppPlugins({ deferNonThemes } = {}) {
  const defer = deferNonThemes !== undefined
    ? (isCoreBootHash() ? deferNonThemes : null)
    : (isCoreBootHash() ? new Promise(resolve => afterFirstPaint(resolve, { timeout: 600 })) : null);
  await applyAppPlugins(window.ORC_APP_PLUGINS, { deferNonThemes: defer, settleStartup: true }).finally(() => {
    startupThemesReady = true;
    startupSettled = true;
    startupDone();
  });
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
    mountedNotes = null;
    clearThemeComponents();
    clearPluginViewGroups();
    for (const registry of [active, commands, statuses, accountCards, settingsCards, pairedSettings, wideSettings, views, assetsExplorers, notesProviders]) registry.clear();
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
