import { $, runById, runs } from './core.js';
import { reportChunkLoadError } from './chunk-load.js';
import { fetchConfigData } from './config-data.js';
import { mediaKind } from './chat-timeline.js';
import { unwrapMediaPath } from './assets-state.js';
import { amAskHolds, questionsPending } from './answer-mode-state.js';
import { prDraftFile, prRoundCardPending } from './pr-review-state.js';
import { settingsViewActive } from './settings-state.js';
import { shortcutHint, shortcutMatches } from './shortcuts.js';
import { iconButtonTooltip } from './control-tooltip.js';
import { loadStyles } from './lazy-css.js';

// Phosphor terminal-window, light weight — the header chip's glyph.
export const TERMINAL_ICON = '<svg width="16" height="16" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M126,128a6,6,0,0,1-2.25,4.69l-40,32a6,6,0,0,1-7.5-9.38L110.4,128,76.25,100.69a6,6,0,1,1,7.5-9.38l40,32A6,6,0,0,1,126,128Zm50,26H136a6,6,0,0,0,0,12h40a6,6,0,0,0,0-12Zm54-98V200a14,14,0,0,1-14,14H40a14,14,0,0,1-14-14V56A14,14,0,0,1,40,42H216A14,14,0,0,1,230,56Zm-12,0a2,2,0,0,0-2-2H40a2,2,0,0,0-2,2V200a2,2,0,0,0,2,2H216a2,2,0,0,0,2-2Z"/></svg>';

let terminalMod = null;
let terminalLoading = null;
let terminalImported = false;
let pendingToggle = false;

export function isTerminalOpen() {
  return terminalMod ? terminalMod.isTerminalOpen() : false;
}

function loadTerminal() {
  return terminalMod ? Promise.resolve(terminalMod) : (terminalLoading ??= Promise.all([
    import('./terminal.js').then(mod => {
      terminalImported = true;
      return mod;
    }),
    loadStyles(['/run-terminal.css']),
  ]).then(([mod]) => {
    terminalMod = mod;
    return mod;
  }, err => {
    terminalLoading = null;
    throw err;
  }));
}

export function toggleTerminal() {
  if (terminalMod) {
    terminalMod.toggleTerminal();
    return;
  }
  if (pendingToggle) return;
  pendingToggle = true;
  loadTerminal().then(mod => {
    if (!pendingToggle) return;
    pendingToggle = false;
    if (!mod.isTerminalOpen()) mod.toggleTerminal();
  }, error => {
    pendingToggle = false;
    reportChunkLoadError(error, { label: 'the terminal' });
  });
}

function openTerminalTabDeferred(detail) {
  if (!detail || typeof detail !== 'object') return;
  if (terminalMod) {
    terminalMod.openTerminalTab(detail);
    return;
  }
  loadTerminal()
    .then(mod => mod.openTerminalTab(detail))
    .catch(error => reportChunkLoadError(error, { label: 'the terminal', launched: detail.launchTitle || '' }));
}

function openRunTerminalIds() {
  try {
    const ids = JSON.parse(localStorage.getItem('orcTerminalOpenRuns'));
    return Array.isArray(ids) ? ids : [];
  } catch {
    return [];
  }
}

function currentHashRunId() {
  const head = location.hash.slice(1).split('/')[0] || '';
  if (!head || ['new', 'new-theme', 'settings', 'changelog', 'servers', 'welcome', 'stats', 'gallery', 'tickets', 'timings', 'instructions'].includes(head)) return '';
  try { return decodeURIComponent(head); } catch { return ''; }
}

export function bindTerminal() {
  if (!window.orcToggleTerminal) window.orcToggleTerminal = toggleTerminal;
  if (!window.orcProjectOrTerminalShortcut) window.orcProjectOrTerminalShortcut = toggleTerminal;
  if (!window.orcCloseTerminalTab) window.orcCloseTerminalTab = () => false;

  const maybePreloadOpenRun = () => {
    if (terminalMod) return;
    const runId = currentHashRunId();
    if (runId && openRunTerminalIds().includes(runId)) loadTerminal().catch(() => {});
  };
  maybePreloadOpenRun();
  window.addEventListener('hashchange', maybePreloadOpenRun);

  document.addEventListener('click', event => {
    if (terminalImported) return;
    if (event.target.closest?.('#links .terminal-chip')) toggleTerminal();
  });

  document.addEventListener('keydown', event => {
    if (terminalImported || event.defaultPrevented || event.isComposing) return;
    if (!shortcutMatches('terminal', event)) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) toggleTerminal();
  }, true);

  document.addEventListener('orc-open-terminal-tab', event => {
    if (terminalImported) return;
    openTerminalTabDeferred(event.detail);
  });

  window.addEventListener('message', event => {
    if (terminalImported) return;
    if (event.origin === location.origin && event.data?.type === 'orc-open-terminal-tab') {
      openTerminalTabDeferred(event.data);
    }
  });
}

export function bindCommandPalette() {
  let paletteMod = false;
  let paletteLoading = null;
  const loadPalette = () => (paletteMod ? Promise.resolve() : (paletteLoading ??= Promise.all([
    import('./palette.js'),
    loadStyles(['/command-palette.css']),
  ]).then(() => {
    paletteMod = true;
  }, err => {
    paletteLoading = null;
    throw err;
  })));
  let deferGen = 0;
  const openDeferred = (invoke) => {
    const dialog = $('cmdk');
    const combo = $('cmdk-combobox');
    // Closes a palette shown while its code loads, so the load does not open it.
    const cancelLoading = () => {
      if (dialog?.dataset?.loadingPalette !== '1') return false;
      deferGen++;
      delete dialog.dataset.loadingPalette;
      dialog.close();
      return true;
    };
    if (cancelLoading()) return;
    const myGen = ++deferGen;
    // The palette's own keys arrive with its code. Until then Escape cancels,
    // and Enter is kept for the first row, as long as nothing more is typed.
    let entered = false;
    const onKey = event => {
      if (event.key === 'Escape' && cancelLoading()) event.preventDefault();
      else if (event.key === 'Enter' && !event.isComposing) entered = true;
    };
    const onInput = () => { entered = false; };
    const stopListening = () => {
      dialog?.removeEventListener('keydown', onKey);
      dialog?.removeEventListener('input', onInput);
    };
    if (dialog && !dialog.open) {
      if (combo) combo.value = '';
      if (dialog.dataset) dialog.dataset.loadingPalette = '1';
      dialog.show();
      dialog.addEventListener('keydown', onKey);
      dialog.addEventListener('input', onInput);
      combo?.focus();
    }
    loadPalette().then(() => {
      stopListening();
      if (myGen !== deferGen) return;
      if (dialog && (dialog.dataset?.loadingPalette !== '1' || !dialog.open)) return;
      invoke();
      if (entered) combo?.activate?.(combo.activeIndex);
    }).catch(error => {
      stopListening();
      if (myGen === deferGen) cancelLoading();
      reportChunkLoadError(error, { label: 'the command palette' });
    });
  };

  if (!window.orcOpenCommandPalette) {
    window.orcOpenCommandPalette = () => openDeferred(() => window.orcOpenCommandPalette());
  }
  if (!window.orcShowGameActions) {
    window.orcShowGameActions = (run, launch) => openDeferred(() => window.orcShowGameActions(run, launch));
  }
  if (!window.orcOpenLinkRunPalette) {
    window.orcOpenLinkRunPalette = () => openDeferred(() => window.orcOpenLinkRunPalette());
  }
  if (!window.orcOpenSwitchProjectPalette) {
    window.orcOpenSwitchProjectPalette = () => openDeferred(() => window.orcOpenSwitchProjectPalette());
  }

  document.addEventListener('keydown', event => {
    if (paletteMod) return;
    const palette = shortcutMatches('command-palette', event);
    if (!palette && !shortcutMatches('switch-project', event)) return;
    event.preventDefault();
    if (palette) window.orcOpenCommandPalette();
    else window.orcOpenSwitchProjectPalette();
  });
}

export const FACTORY_KEY = '__factory__';
let factory;
export const loadFactory = async () => (factory ??= (await Promise.all([
  import('./factory.js'),
  loadStyles(['/factory.css']),
]))[0]);
export const factoryShowing = () => factory?.factoryShowing();
export const factoryMounted = id => factory?.factoryMounted(id);
export const updateFactoryRun = run => factory?.updateFactoryRun(run);
export const unmountFactory = () => factory?.unmountFactory();

export function openYearInReview(kind) {
  return Promise.all([import('./year-in-review.js'), loadStyles(['/activity.css'])])
    .then(([module]) => module.openYearInReview(kind))
    .catch(error => reportChunkLoadError(error, { label: 'Year in Review' }));
}

export function bindSettingsSearch() {
  let generation = 0;
  let search;
  function open(fromShortcut) {
    if (!settingsViewActive || $('settings-view').hidden) return false;
    if (fromShortcut && document.querySelector('orc-dialog[open]:not(#settings-search), #lightbox.open')) return false;
    if (search) return search.openSettingsSearch({ fromShortcut });
    const requested = ++generation;
    import('./settings-search.js').then(module => {
      search = module;
      if (requested === generation && settingsViewActive) search.openSettingsSearch({ fromShortcut });
    }).catch(error => reportChunkLoadError(error, { label: 'Settings search' }));
    return true;
  }
  window.orcOpenSettingsSearch = () => open(true);
  window.orcCloseSettingsSearch = () => {
    generation++;
    search?.closeSettingsSearch({ restoreFocus: false });
  };
  $('settings-view')?.addEventListener('click', event => {
    if (event.target.closest?.('#settings-search-btn') && open(false)) event.preventDefault();
  });
  document.addEventListener('keydown', event => {
    if (!event.altKey && !event.shiftKey && (event.metaKey || event.ctrlKey)
        && event.key.toLowerCase() === 'f' && open(true)) event.preventDefault();
  });
}

// ---------- lazy-loaded secondary screens & side-panel tabs ----------

const SKILLS_HASH = 'settings/skills';
const WELCOME_DONE_KEY = 'orc.welcome.done';

let serversMod = null;
let serversLoading = null;
let serversShowWanted = false;
let serversWantedHash = 'servers';
function loadServers() {
  return serversMod ? Promise.resolve(serversMod) : (serversLoading ??= Promise.all([
    import('./servers.js'),
    loadStyles(['/dev-servers.css']),
  ]).then(([mod]) => {
    serversMod = mod;
    return mod;
  }, err => {
    serversLoading = null;
    throw err;
  }));
}
export function showServers(hash = 'servers') {
  serversShowWanted = true;
  serversWantedHash = hash;
  if (serversMod) { serversMod.showServers(hash); return; }
  return loadServers().then(mod => {
    if (serversShowWanted) mod.showServers(serversWantedHash);
  }).catch(error => reportChunkLoadError(error, { label: 'Servers' }));
}
export function hideServers() {
  serversShowWanted = false;
  if (serversMod) { serversMod.hideServers(); return; }
  const view = $('servers-view');
  if (view) view.hidden = true;
}

let skillsMod = null;
let skillsLoading = null;
let skillsShowWanted = false;
let skillsWantedHash = '#' + SKILLS_HASH;
function loadSkills() {
  return skillsMod ? Promise.resolve(skillsMod) : (skillsLoading ??= Promise.all([
    import('./skills-manager.js'),
    loadStyles(['/skills.css', '/markdown-editor.css']),
  ]).then(([mod]) => {
    mod.startSkillsManager();
    skillsMod = mod;
    return mod;
  }, err => {
    skillsLoading = null;
    throw err;
  }));
}
export function showSkills(hash = '#' + SKILLS_HASH) {
  skillsShowWanted = true;
  skillsWantedHash = hash;
  if (skillsMod) { skillsMod.showSkills(hash); return; }
  loadSkills().then(mod => {
    if (skillsShowWanted) mod.showSkills(skillsWantedHash);
  }).catch(error => reportChunkLoadError(error, { label: 'Skills' }));
}
export function hideSkills() {
  skillsShowWanted = false;
  skillsMod?.hideSkills();
}
export function interceptSkillsRoute(nextHash) {
  return skillsMod ? skillsMod.interceptSkillsRoute(nextHash) : null;
}
export function skillsCommands() {
  if (skillsMod) return skillsMod.skillsCommands();
  const runLoaded = label => loadSkills().then(mod => mod.skillsCommands().find(cmd => cmd.label === label)?.action())
    .catch(error => reportChunkLoadError(error, { label: 'Skills' }));
  const cmds = [
    {
      label: 'Open Skills',
      sub: 'Settings → Skills: global and project skills across Carbon, Codex, .agents and Claude',
      action: () => { location.hash = SKILLS_HASH; },
    },
    {
      label: 'Add skill from link',
      sub: 'Paste a GitHub repo, skills.sh URL, or owner/repo shorthand',
      action: () => runLoaded('Add skill from link'),
    },
  ];
  if (window.ORC_APP_PLUGINS?.canManage ?? true) {
    cmds.push(
      {
        label: 'Sync all skills',
        sub: 'Link what is missing, remove duplicates, apply updates and keep the newest of any differing copies',
        action: () => runLoaded('Sync all skills'),
      },
      {
        label: 'Check skill updates',
        sub: 'Probe upstream GitHub repositories and URLs for newer skill versions',
        action: () => runLoaded('Check skill updates'),
      },
    );
  }
  return cmds;
}

let mcpMod = null;
let mcpLoading = null;
let mcpWantedRunId = null;
let mcpPendingRun = null;
let mcpMountGen = 0;
function loadMcp() {
  return mcpMod ? Promise.resolve(mcpMod) : (mcpLoading ??= Promise.all([
    import('./mcp-tab.js'),
    loadStyles(['/mcp-tab.css', '/diff-panel.css']),
  ]).then(([mod]) => {
    mcpMod = mod;
    return mod;
  }, err => {
    mcpLoading = null;
    throw err;
  }));
}
export const mcpMounted = id => !!mcpMod && mcpMod.mcpMounted(id);
export function mountMcp(run, container, options) {
  mcpWantedRunId = run?.id || null;
  mcpPendingRun = run;
  const gen = ++mcpMountGen;
  if (mcpMod) { mcpMod.mountMcp(run, container, options); return; }
  loadMcp().then(mod => {
    if (gen === mcpMountGen && mcpWantedRunId === run?.id && container.isConnected) {
      mod.mountMcp(mcpPendingRun || run, container, options);
    }
  }).catch(error => reportChunkLoadError(error, { label: 'MCP' }));
}
export function unmountMcp() {
  mcpWantedRunId = null;
  mcpPendingRun = null;
  ++mcpMountGen;
  mcpMod?.unmountMcp();
}
export function updateMcpRun(run) {
  if (mcpWantedRunId === run?.id) mcpPendingRun = run;
  mcpMod?.updateMcpRun(run);
}

let evalsMod = null;
let evalsLoading = null;
let evalsMountGen = 0;
function loadEvals() {
  return evalsMod ? Promise.resolve(evalsMod) : (evalsLoading ??= Promise.all([
    import('./evals-panel.js'),
    loadStyles(['/diff-panel.css']),
  ]).then(([mod]) => {
    evalsMod = mod;
    return mod;
  }, err => {
    evalsLoading = null;
    throw err;
  }));
}
export async function mountEvalsPage(run, host, onAction) {
  const gen = ++evalsMountGen;
  const mod = await loadEvals();
  if (gen !== evalsMountGen || !host.isConnected) return;
  return mod.mountEvalsPage(run, host, onAction);
}
export function updateEvalsPage(run, page) {
  return evalsMod ? evalsMod.updateEvalsPage(run, page) : undefined;
}

let planMod = null;
let planLoading = null;
let planWantedId = null;
let planPendingRun = null;
let planMountGen = 0;
function loadPlanPage() {
  return planMod ? Promise.resolve(planMod) : (planLoading ??= Promise.all([
    import('./plan-page.js'),
    ensureLaunchControls(),
    loadStyles(['/plan-page.css', '/diff-panel.css']),
  ]).then(([mod]) => {
    planMod = mod;
    return mod;
  }, err => {
    planLoading = null;
    throw err;
  }));
}
export const planPageMounted = id => !!planMod && planMod.planPageMounted(id);
export function mountPlanPage(run, container, scrollTop = 0) {
  planWantedId = run?.id || null;
  planPendingRun = run;
  const gen = ++planMountGen;
  if (planMod) { planMod.mountPlanPage(run, container, scrollTop); return; }
  loadPlanPage().then(mod => {
    if (gen === planMountGen && planWantedId === run?.id && container.isConnected) {
      mod.mountPlanPage(planPendingRun || run, container, scrollTop);
    }
  }).catch(error => reportChunkLoadError(error, { label: 'the plan' }));
}
export function unmountPlanPage() {
  planWantedId = null;
  planPendingRun = null;
  ++planMountGen;
  planMod?.unmountPlanPage();
}
export function updatePlanPage(run) {
  if (planWantedId === run?.id) planPendingRun = run;
  planMod?.updatePlanPage(run);
}
export function handPlanPageOver(run) {
  return planMod ? planMod.handPlanPageOver(run) : false;
}

let assetsMenuMod = null;
let assetsMenuLoading = null;
let docMenuBound = false;
let docMenuGen = 0;
function loadAssetsMenu() {
  return assetsMenuMod ? Promise.resolve(assetsMenuMod) : (assetsMenuLoading ??= import('./assets-menu.js').then(
    mod => { assetsMenuMod = mod; return mod; },
    err => { assetsMenuLoading = null; throw err; },
  ));
}

export function bindDocChipMenu() {
  if (docMenuBound) return;
  docMenuBound = true;
  document.addEventListener('contextmenu', event => {
    if (window.ORC_INSTANCE?.remote || window.ORC_LINK_VIEW) return;
    const chip = event.target.closest?.('[data-open-doc]');
    if (!chip || !runById(chip.dataset.runId)) return;
    event.preventDefault();
    const gen = ++docMenuGen;
    const x = event.clientX;
    const y = event.clientY;
    if (assetsMenuMod) {
      assetsMenuMod.openDocMenu(chip, x, y);
      return;
    }
    loadAssetsMenu().then(mod => {
      if (gen === docMenuGen && chip.isConnected) mod.openDocMenu(chip, x, y);
    }).catch(error => reportChunkLoadError(error, { label: 'the document menu' }));
  });
}

let assetsMod = null;
let assetsLoading = null;
let assetsWantedRunId = null;
function loadAssets() {
  return assetsMod ? Promise.resolve(assetsMod) : (assetsLoading ??= Promise.all([
    import('./assets-panel.js'),
    loadStyles(['/diff-panel.css']),
  ]).then(([mod]) => {
    assetsMod = mod;
    return mod;
  }, err => {
    assetsLoading = null;
    throw err;
  }));
}
export function hideAssetsPanel() {
  assetsWantedRunId = null;
  assetsMod?.hideAssetsPanel();
}

export function showAssetsPanel(run) {
  assetsWantedRunId = run?.id || null;
  if (assetsMod) { assetsMod.showAssetsPanel(run); return; }
  loadAssets().then(mod => {
    if (assetsWantedRunId === run?.id && !$('run-panel-assets')?.hidden) mod.showAssetsPanel(run);
  }).catch(error => reportChunkLoadError(error, { label: 'Assets' }));
}
export function openAssetClips(run, paths, options) {
  if (assetsMod) { assetsMod.openAssetClips(run, paths, options); return; }
  loadAssets().then(mod => mod.openAssetClips(run, paths, options)).catch(error => reportChunkLoadError(error, { label: 'Assets' }));
}
export function openRunAsset(run, rawPath, options) {
  if (!run?.id) return false;
  const normalized = unwrapMediaPath(rawPath);
  if (!normalized || !mediaKind(normalized)) return false;
  if (assetsMod) return assetsMod.openRunAsset(run, rawPath, options);
  loadAssets().then(mod => mod.openRunAsset(run, rawPath, options)).catch(error => reportChunkLoadError(error, { label: 'Assets' }));
  return true;
}

let answerModeMod = null;
let answerModeLoading = null;
let answerCardSyncGen = 0;
function loadAnswerMode() {
  return answerModeMod ? Promise.resolve(answerModeMod) : (answerModeLoading ??= Promise.all([
    import('./answer-mode.js'),
    loadStyles(['/answer-mode.css']),
  ]).then(([mod]) => {
    answerModeMod = mod;
    return mod;
  }, err => {
    answerModeLoading = null;
    throw err;
  }));
}
export function openAnswerMode(runId, opener = null, answerId = null, options = {}) {
  return loadAnswerMode().then(mod => mod.openAnswerMode(runId, opener, answerId, options));
}
document.addEventListener('click', event => {
  const chip = event.target.closest?.('#links .questions-chip');
  if (chip) {
    const runId = decodeURIComponent(location.hash.slice(1).split('/')[0] || '');
    if (runId) openAnswerMode(runId, chip).catch(error => reportChunkLoadError(error, { label: 'Questions' }));
    return;
  }
  const button = event.target.closest?.('[data-view-questions]');
  if (button) {
    openAnswerMode(button.dataset.questionRun, button, button.dataset.viewQuestions)
      .catch(error => reportChunkLoadError(error, { label: 'Questions' }));
  }
});
export function syncAnswerMode(run) {
  answerModeMod?.syncAnswerMode(run);
}
export function syncAnswerCard(run) {
  const gen = ++answerCardSyncGen;
  if (answerModeMod) { answerModeMod.syncAnswerCard(run); return; }
  const needed = !!run && (prDraftFile(run) || questionsPending(run) || amAskHolds(run) || prRoundCardPending(run));
  if (!needed) {
    const host = $('answer-card');
    if (host) {
      delete host.dataset.card;
      delete host.dataset.signature;
      host.hidden = true;
      host.replaceChildren();
    }
    return;
  }
  loadAnswerMode().then(mod => {
    if (gen === answerCardSyncGen) mod.syncAnswerCard(runs.find(item => item.id === run.id) || run);
  }).catch(error => reportChunkLoadError(error, { label: 'Questions' }));
}

let accountsMod = null;
let accountsLoading = null;
let welcomeShowWanted = false;
function loadAccounts() {
  return accountsMod ? Promise.resolve(accountsMod) : (accountsLoading ??= Promise.all([
    import('./agent-accounts.js'),
    loadStyles(['/settings.css']),
  ]).then(([mod]) => {
    accountsMod = mod;
    return mod;
  }, err => {
    accountsLoading = null;
    throw err;
  }));
}
export function showWelcome() {
  welcomeShowWanted = true;
  if (accountsMod) { accountsMod.showWelcome(); return; }
  loadAccounts().then(mod => {
    if (welcomeShowWanted) mod.showWelcome();
  }).catch(error => reportChunkLoadError(error, { label: 'Welcome' }));
}
export function hideWelcome() {
  welcomeShowWanted = false;
  if (accountsMod) { accountsMod.hideWelcome(); return; }
  const view = $('welcome-view');
  if (view) view.hidden = true;
}
export async function maybeOpenWelcome({ hasRuns }) {
  if (window.ORC_INSTANCE?.remote || hasRuns) return false;
  try { if (localStorage.getItem(WELCOME_DONE_KEY)) return false; } catch {}
  try {
    const data = await fetchConfigData();
    if (Object.keys(data?.config?.repos || {}).length) return false;
  } catch {
    return false;
  }
  if (location.hash === '#new' || !location.hash) location.hash = 'welcome';
  return true;
}

// ---------- deferred interaction & boot helpers ----------

const MERMAID_SELECTOR = ':is(.md, .chat-md) pre > code.language-mermaid';
let mermaidLoaded = false;
export function bindMermaid() {
  if (mermaidLoaded || typeof document === 'undefined' || !document.body) return;
  const trigger = () => {
    if (mermaidLoaded) return;
    mermaidLoaded = true;
    import('./mermaid.js').catch(() => { mermaidLoaded = false; });
  };
  if (document.querySelector(MERMAID_SELECTOR)) {
    trigger();
    return;
  }
  const observer = new MutationObserver(records => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node.nodeType !== Node.ELEMENT_NODE) continue;
        if (node.tagName !== 'CODE' && node.getElementsByTagName('code').length === 0) continue;
        if (node.matches?.(MERMAID_SELECTOR) || node.querySelector?.(MERMAID_SELECTOR)) {
          observer.disconnect();
          trigger();
          return;
        }
      }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
}

export function bindTypingFx() {
  if (typeof document === 'undefined') return;
  let queued = [];
  let loading = false;
  const onInput = event => {
    const path = event.composedPath ? event.composedPath() : [];
    queued.push({
      isTrusted: event.isTrusted,
      inputType: event.inputType,
      data: event.data,
      timeStamp: event.timeStamp,
      target: event.target,
      composedPath: () => path,
    });
    if (loading) return;
    loading = true;
    import('./typing-fx.js').then(mod => {
      document.removeEventListener('input', onInput, { capture: true });
      const pending = queued;
      queued = [];
      mod.startTypingFx();
      for (const item of pending) mod.startTypingFx(item);
    }).catch(() => {
      queued = [];
      loading = false;
    });
  };
  document.addEventListener('input', onInput, { capture: true, passive: true });
}

let launchControlsPromise = null;
export function ensureLaunchControls() {
  return launchControlsPromise ??= Promise.all([
    import('./model-picker.js'),
    import('./effort-slider.js'),
  ]).catch(err => {
    launchControlsPromise = null;
    throw err;
  });
}

let reviewTabMod = null;
let reviewTabLoading = null;
let reviewTabWantedId = null;
let reviewTabPendingRun = null;
let reviewTabMountGen = 0;
function loadReviewTab() {
  return reviewTabMod ? Promise.resolve(reviewTabMod) : (reviewTabLoading ??= import('./pr-review-tab.js').then(mod => {
    reviewTabMod = mod;
    return mod;
  }, err => {
    reviewTabLoading = null;
    throw err;
  }));
}
export const reviewTabMounted = id => !!reviewTabMod && reviewTabMod.reviewTabMounted(id);
export function mountReviewTab(run, container) {
  reviewTabWantedId = run?.id || null;
  reviewTabPendingRun = run;
  const gen = ++reviewTabMountGen;
  if (reviewTabMod) { reviewTabMod.mountReviewTab(run, container); return; }
  loadReviewTab().then(mod => {
    if (gen === reviewTabMountGen && reviewTabWantedId === run?.id && container.isConnected) {
      mod.mountReviewTab(reviewTabPendingRun || run, container);
    }
  }).catch(error => reportChunkLoadError(error, { label: 'the review tab' }));
}
export function unmountReviewTab() {
  reviewTabWantedId = null;
  reviewTabPendingRun = null;
  ++reviewTabMountGen;
  reviewTabMod?.unmountReviewTab();
}
export function updateReviewTab(run) {
  if (reviewTabWantedId === run?.id) reviewTabPendingRun = run;
  reviewTabMod?.updateReviewTab(run);
}

const DICTATION_MIC_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8"/></svg>';
const pendingDictation = new Map();
let dictationMod = null;
let dictationLoading = null;
let pendingDictationStart = null;
let pendingDictationNavBound = false;

function dictationAvailable() {
  const bridge = window.orcWindowsDictation || window.webkit?.messageHandlers?.orcDictation;
  const speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  const needsHttps = !bridge && !window.isSecureContext;
  return Boolean(bridge || speech || needsHttps);
}

function cancelPendingDictation(area) {
  if (pendingDictationStart && (!area || pendingDictationStart.area === area)) {
    pendingDictationStart = null;
  }
}

function loadDictation() {
  if (dictationMod) return Promise.resolve(dictationMod);
  return (dictationLoading ??= import('./dictation.js').then(mod => {
    dictationMod = mod;
    for (const entry of [...pendingDictation.values()]) {
      pendingDictation.delete(entry.area);
      entry.detachPending();
      if (!entry.removed) {
        entry.realCleanup = mod.bindDictation(entry.area, {
          owner: entry.owner,
          changed: entry.changed,
          ui: entry.ui,
        });
      }
    }
    const queued = pendingDictationStart;
    pendingDictationStart = null;
    if (queued && !queued.entry.removed && queued.area.isConnected
      && !queued.area.disabled && !queued.area.readOnly
      && queued.area.getClientRects().length > 0 && queued.entry.owner() === queued.owner) {
      mod.toggleDictationArea(queued.area);
    }
    return mod;
  }, err => {
    dictationLoading = null;
    pendingDictationStart = null;
    throw err;
  }));
}

function queueDictationToggle(area) {
  const entry = pendingDictation.get(area);
  if (!entry || entry.removed || area.disabled || area.readOnly) return false;
  if (pendingDictationStart?.area === area) {
    pendingDictationStart = null;
    return true;
  }
  pendingDictationStart = { area, entry, owner: entry.owner() };
  loadDictation().catch(error => reportChunkLoadError(error, { label: 'dictation' }));
  return true;
}

function findPendingDictationArea() {
  const active = pendingDictation.has(document.activeElement) ? document.activeElement : null;
  if (active && !active.disabled && !active.readOnly && active.getClientRects().length) return active;
  for (const area of pendingDictation.keys()) {
    if (area.getClientRects().length && !area.disabled && !area.readOnly) return area;
  }
  return null;
}

export function bindDictationShortcut() {
  if (typeof window === 'undefined') return;
  if (!pendingDictationNavBound) {
    pendingDictationNavBound = true;
    const cancelOnLeave = () => { if (!dictationMod) cancelPendingDictation(null); };
    window.addEventListener('hashchange', cancelOnLeave);
    window.addEventListener('pagehide', cancelOnLeave);
  }
  if (!window.orcToggleDictation) {
    window.orcToggleDictation = () => {
      const area = findPendingDictationArea();
      if (!area) return false;
      return queueDictationToggle(area);
    };
  }
  window.addEventListener('keydown', event => {
    if (dictationMod || event.isComposing || !shortcutMatches('dictation', event)) return;
    const area = findPendingDictationArea();
    if (!area) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) queueDictationToggle(area);
  }, true);
}

export function bindDictation(area, { owner = () => location.hash, changed = () => {} } = {}) {
  if (dictationMod) return dictationMod.bindDictation(area, { owner, changed });
  if (!dictationAvailable() || pendingDictation.has(area)) return;
  const surface = area.closest('.newconv-prompt');
  const actions = surface?.querySelector('.nc-actions, .chat-actions');
  if (!actions) return;
  const button = document.createElement('orc-icon-button');
  button.setAttribute('size', 'compact');
  button.className = 'prompt-dictate';
  button.innerHTML = DICTATION_MIC_ICON;
  button.setAttribute('label', 'Dictate prompt');
  button.disabled = area.disabled || area.readOnly;
  const onMousedown = event => event.preventDefault();
  button.addEventListener('mousedown', onMousedown);
  const panel = document.createElement('div');
  panel.className = 'prompt-dictation-panel';
  panel.hidden = true;
  panel.innerHTML = '<span role="status" aria-live="polite" aria-atomic="true"></span>';
  const status = panel.querySelector('span');
  status.id = area.id + '-dictation-status';
  const progress = document.createElement('span');
  progress.className = 'prompt-dictation-progress';
  progress.hidden = true;
  progress.innerHTML = '<span class="status-spinner" aria-hidden="true"></span><span role="status" aria-live="polite" aria-atomic="true"></span>';
  const progressText = progress.lastElementChild;
  progressText.id = area.id + '-dictation-progress';
  button.setAttribute('aria-describedby', `${progressText.id} ${status.id}`);
  surface.insertBefore(panel, surface.querySelector('footer'));
  actions.prepend(button);
  iconButtonTooltip(button, { detail: () => shortcutHint('dictation') });
  const info = surface.querySelector('.chat-composer-info');
  const modelLabel = info?.querySelector(':scope > :not(.chat-status)');
  if (modelLabel) modelLabel.after(progress);
  else if (info) info.prepend(progress);
  else actions.prepend(progress);

  const ui = { button, panel, status, progress, progressText };
  const onClick = () => {
    if (!dictationMod) queueDictationToggle(area);
  };
  const onInput = () => cancelPendingDictation(area);
  const warm = () => { if (!dictationMod && !entry.removed) loadDictation().catch(() => {}); };
  button.addEventListener('pointerenter', warm, { once: true });
  button.addEventListener('mousedown', warm, { once: true });
  button.addEventListener('click', onClick);
  area.addEventListener('input', onInput);
  const availability = new MutationObserver(() => {
    if (dictationMod) return;
    if (area.disabled || area.readOnly) cancelPendingDictation(area);
    button.disabled = area.disabled || area.readOnly;
  });
  availability.observe(area, { attributes: true, attributeFilter: ['disabled', 'readonly'] });
  const entry = {
    area,
    owner,
    changed,
    ui,
    removed: false,
    realCleanup: null,
    detachPending() {
      availability.disconnect();
      button.removeEventListener('pointerenter', warm);
      button.removeEventListener('mousedown', warm);
      button.removeEventListener('click', onClick);
      area.removeEventListener('input', onInput);
    },
  };
  pendingDictation.set(area, entry);

  return () => {
    entry.removed = true;
    cancelPendingDictation(area);
    entry.detachPending();
    button.removeEventListener('mousedown', onMousedown);
    pendingDictation.delete(area);
    entry.realCleanup?.();
  };
}

export function cancelDictation(area, message = '') {
  cancelPendingDictation(area);
  dictationMod?.cancelDictation(area, message);
}

export function canFinishDictation(area) {
  return dictationMod ? dictationMod.canFinishDictation(area) : false;
}

export function finishDictation(area) {
  return dictationMod ? dictationMod.finishDictation(area) : Promise.resolve(false);
}
