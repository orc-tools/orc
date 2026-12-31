import { $, PAGE_ROUTES, afterFirstPaint, runById, runs } from './core.js';
import { reportChunkLoadError } from './chunk-load.js';
import { fetchConfigData } from './config-data.js';
import { mediaKind } from './chat-timeline.js';
import { unwrapMediaPath } from './assets-state.js';
import { amAskHolds, questionsPending } from './answer-mode-state.js';
import { prDraftFile, prRoundCardPending } from './pr-review-state.js';
import { settingsViewActive } from './settings-state.js';
import { shortcutHint, shortcutMatches } from './shortcuts.js';
import { iconButtonTooltip } from './control-tooltip.js';
import { placeDictationProgress } from './prompt-composer.js';
import { loadStyles } from './lazy-css.js';
import { hasLinkedLaunchLaptops, refreshLaunchCatalogs } from './launch-picker.js';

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
  if (!head || PAGE_ROUTES.has(head)) return '';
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

// <orc-dialog> hears that it closed a frame later, and would then shut a
// search that has been opened again since.
function ignoreStaleClose(dialog) {
  dialog.shadowRoot.addEventListener('close', event => {
    if (event.target.open) event.stopPropagation();
  }, true);
}

export function bindCommandPalette(ncFetchProjects) {
  const dialog = $('cmdk');
  const combo = $('cmdk-combobox');
  let paletteReady = false;
  let paletteLoading = null;
  let entered = false;

  function loadSwitchProjects() {
    refreshLaunchCatalogs();
    return ncFetchProjects().catch(() => null);
  }

  // The same prompts apply while loading, after the results arrive and on rotation.
  const shortPrompt = window.matchMedia?.('(max-width: 480px)');
  function showPaletteSearch(projects) {
    if (projects) {
      $('cmdk-crumb').textContent = 'Switch project';
      combo.setAttribute('placeholder', shortPrompt?.matches || hasLinkedLaunchLaptops() ? 'Search projects…' : 'Search projects to switch to…');
      combo.setAttribute('aria-label', 'Search projects to switch to');
    } else {
      combo.setAttribute('placeholder', shortPrompt?.matches ? 'Command, setting or run…' : 'Find a command, setting or run…');
      combo.setAttribute('aria-label', 'Search runs or commands');
    }
  }
  shortPrompt?.addEventListener('change', () => {
    if (!dialog.open || combo.hidden) return;
    const projects = combo.hasAttribute('switch-project');
    if (projects || $('cmdk-crumb').hidden) showPaletteSearch(projects);
  });

  // One field owns typing from the first frame through the first results.
  // Keep Enter only until the query changes or the dialog closes.
  combo.addEventListener('keydown', event => {
    if (!combo.loading) return;
    entered = event.key === 'Enter' && !event.isComposing;
    if (entered) event.preventDefault();
  }, true);
  combo.addEventListener('input', () => { entered = false; });
  $('cmdk-clear').addEventListener('click', () => {
    combo.input.value = '';
    combo.input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    combo.focus();
  });
  $('cmdk-cancel').onclick = () => dialog.close();
  ignoreStaleClose(dialog);
  const resultsReady = failed => {
    if (!entered) return;
    entered = false;
    if (!failed && dialog.open && combo.activeIndex >= 0) combo.activate(combo.activeIndex);
  };
  const loadPalette = () => {
    if (paletteLoading) return paletteLoading;
    installPaletteField(combo);
    return paletteLoading = Promise.all([
      import('./palette.js'),
      loadStyles(['/settings.css', '/command-palette.css']),
    ]).then(([module]) => {
      module.installCommandPalette({ loadSwitchProjects, showPaletteSearch, resultsReady });
      paletteReady = true;
    }).catch(error => {
      paletteLoading = null;
      throw error;
    });
  };

  // Its code is ready before the first ⌘K or ⌘P, which would wait for it.
  afterFirstPaint(() => loadPalette().catch(() => {}));

  let deferGen = 0;
  const cancelLoading = () => {
    if (dialog.dataset.loadingPalette !== '1') return false;
    delete dialog.dataset.loadingPalette;
    deferGen++;
    dialog.open = false;
    return true;
  };
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    entered = false;
    delete dialog.dataset.loadingPalette;
  });
  dialog.addEventListener('keydown', event => {
    if (event.key === 'Escape' && cancelLoading()) event.preventDefault();
  });
  const openDeferred = (invoke, projects = false) => {
    if (cancelLoading()) return;
    const myGen = ++deferGen;
    const loading = loadPalette();
    const request = projects ? loadSwitchProjects() : null;
    entered = false;
    combo.loading = true;
    combo.value = '';
    combo.toggleAttribute('switch-project', projects);
    dialog.removeAttribute('compact');
    $('cmdk-crumb').hidden = !projects;
    showPaletteSearch(projects);
    dialog.dataset.loadingPalette = '1';
    dialog.show();
    combo.focus();
    loading.then(() => {
      if (myGen !== deferGen || dialog.dataset.loadingPalette !== '1' || !dialog.open) return;
      invoke(request);
    }).catch(error => {
      if (myGen !== deferGen) return;
      cancelLoading();
      reportChunkLoadError(error, { label: 'the command palette' });
    });
  };

  window.orcOpenCommandPalette = () => openDeferred(() => window.orcOpenCommandPalette());
  window.orcShowGameActions = (run, launch) => openDeferred(() => window.orcShowGameActions(run, launch));
  window.orcOpenLinkRunPalette = () => openDeferred(() => window.orcOpenLinkRunPalette());
  window.orcOpenFavouritePalette = picker => openDeferred(() => window.orcOpenFavouritePalette(picker));
  window.orcOpenCheckoutPalette = options => openDeferred(() => window.orcOpenCheckoutPalette(options));
  window.orcOpenSwitchProjectPalette = () => openDeferred(request => window.orcOpenSwitchProjectPalette(request), true);

  document.addEventListener('keydown', event => {
    if (paletteReady) return;
    const palette = shortcutMatches('command-palette', event);
    if (!palette && !shortcutMatches('switch-project', event)) return;
    event.preventDefault();
    if (palette) window.orcOpenCommandPalette();
    else window.orcOpenSwitchProjectPalette();
  });
}

// Does what Give Orc feedback does in the command palette, which closes first.
export function bindFeedbackShortcut() {
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing || !shortcutMatches('give-feedback', event)) return;
    event.preventDefault();
    if (event.repeat) return;
    const palette = $('cmdk');
    if (palette.open) palette.close();
    import('./feedback.js').then(mod => mod.giveFeedback())
      .catch(error => reportChunkLoadError(error, { label: 'feedback' }));
  });
}

function installPaletteField(combo) {
  const root = combo.shadowRoot;
  if (root.querySelector('.palette-loading')) return;
  const style = document.createElement('style');
  style.textContent = `
    .combobox {
      display: flex;
      flex-direction: column;
      gap: 0;
      flex: 1 1 auto;
      min-block-size: 0;
    }
    .palette-field {
      display: flex;
      flex: none;
      align-items: center;
      gap: 12px;
      min-height: 52px;
      padding-inline: var(--cmdk-inset);
      border-block-end: 1px solid var(--border);
      background: linear-gradient(180deg, color-mix(in srgb, var(--accent) 6%, transparent), transparent);
    }
    .palette-field svg { flex: none; color: var(--green); }
    input {
      flex: 1;
      min-inline-size: 0;
      min-block-size: 0;
      text-overflow: ellipsis;
      padding: 0;
      border: 0;
      border-radius: 0;
      background: transparent;
      color: var(--heading);
      caret-color: var(--green);
      font-size: 16px;
      font-weight: 500;
      letter-spacing: -.01em;
      line-height: 22px;
    }
    input::placeholder { font-weight: 400; }
    input:focus-visible { outline: none; }
    .palette-field:focus-within { border-block-end-color: var(--focus, var(--orc-green)); }
    @media (max-width: 720px), (max-height: 500px) and (pointer: coarse) {
      .palette-field { gap: 6px; }
      .palette-field svg { display: none; }
    }
    @media (max-width: 720px), (pointer: coarse) {
      input { min-block-size: 44px; }
    }
    @media (forced-colors: active) {
      .palette-field:focus-within { border-block-end-color: Highlight; }
    }
    :host([loading]) .status, :host(:not([loading])) .palette-loading,
    :host([switch-project]) .loading-commands, :host(:not([switch-project])) .loading-projects {
      display: none;
    }
    .palette-loading {
      padding: 12px 15px;
      color: var(--muted-strong);
      font-size: 12px;
      line-height: 18px;
      overflow: hidden;
    }
    .palette-loading span {
      display: flex;
      align-items: center;
      justify-content: space-between;
      height: 30px;
    }
    .palette-loading span::before, .palette-loading span::after {
      content: "";
      width: 28%;
      height: 10px;
      border-radius: 5px;
      background: var(--chip);
    }
    .palette-loading span::after { width: 19%; }
    .palette-loading span:nth-child(even)::before { width: 17%; }
    .palette-loading span:nth-child(3n)::after { width: 35%; }
  `;
  root.append(style);
  // Keep the combobox's own input, including its keyboard and ARIA bindings.
  const input = combo.input;
  input.setAttribute('autocapitalize', 'off');
  input.setAttribute('autocorrect', 'off');
  const field = document.createElement('div');
  field.className = 'palette-field';
  field.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
    <slot name="meta"></slot>`;
  input.replaceWith(field);
  field.lastElementChild.before(input);
  const loading = document.createElement('div');
  loading.className = 'palette-loading';
  loading.setAttribute('role', 'status');
  loading.innerHTML = `<div class="loading-projects">Loading projects…</div>
    <div class="loading-commands">Loading commands…</div>
    <span></span><span></span><span></span><span></span>`;
  root.querySelector('.combobox').append(loading);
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
  return Promise.all([import('./year-in-review.js'), loadStyles(['/activity.css'], { retryOnError: true })])
    .then(([module]) => module.openYearInReview(kind))
    .catch(error => reportChunkLoadError(error, { label: 'Year in Review' }));
}

export function bindSettingsSearch() {
  const dialog = $('settings-search');
  const input = $('settings-search-input');
  ignoreStaleClose(dialog);
  let search;
  let loading = false;
  let entered = false;
  function open(fromShortcut) {
    if (!settingsViewActive || $('settings-view').hidden) return false;
    if (fromShortcut && document.querySelector('orc-dialog[open]:not(#settings-search), #lightbox.open')) return false;
    entered = false;
    if (dialog.open) {
      input.focus();
      input.select();
      return true;
    }
    // Only the results need the lazy module. Move typing out of the old
    // field now and use the live query if the dialog is still open later.
    input.value = '';
    dialog.show();
    input.focus();
    if (search) search.showSettingsResults();
    else if (!loading) {
      loading = true;
      $('settings-search-count').textContent = 'Loading…';
      import('./settings-search.js').then(module => {
        search = module;
        if (dialog.open) search.showSettingsResults(entered);
      }).catch(error => {
        loading = false;
        if (!dialog.open) return;
        dialog.open = false;
        reportChunkLoadError(error, { label: 'Settings search' });
      });
    }
    return true;
  }
  window.orcOpenSettingsSearch = () => open(true);
  window.orcCloseSettingsSearch = () => { dialog.open = false; };
  $('settings-search-cancel').addEventListener('click', window.orcCloseSettingsSearch);
  input.addEventListener('input', () => { entered = false; });
  input.addEventListener('keydown', event => {
    entered = !search && event.key === 'Enter' && !event.isComposing;
    if (entered) event.preventDefault();
    if (event.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      dialog.open = false;
    } else if (event.ctrlKey && (event.key === 'n' || event.key === 'p')) {
      // These keys belong to the list even while it has no results.
      event.stopPropagation();
      event.preventDefault();
    }
  });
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
export const WELCOME_DONE_KEY = 'orc.welcome.done';
export const WELCOME_PROJECT_KEY = 'orc.welcome.project';

let serversMod = null;
let serversLoading = null;
let serversWantedHash = null;
export function showServers(hash) {
  serversWantedHash = hash;
  if (serversMod) { serversMod.showServerLogs(hash); return; }
  return serversLoading ??= Promise.all([
    import('./server-logs.js'),
    loadStyles(['/dev-servers.css']),
  ]).then(([mod]) => {
    serversMod = mod;
    if (serversWantedHash) mod.showServerLogs(serversWantedHash);
  }).catch(error => {
    serversLoading = null;
    reportChunkLoadError(error, { label: 'Server logs' });
  });
}
export function hideServers() {
  serversWantedHash = null;
  serversMod?.hideServerLogs();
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
      label: 'Add skill from link', searchOnly: true,
      sub: 'Paste a GitHub repo, skills.sh URL, or owner/repo shorthand',
      action: () => runLoaded('Add skill from link'),
    },
  ];
  if (window.ORC_APP_PLUGINS?.canManage ?? true) {
    cmds.push(
      {
        label: 'Fix all my skills', searchOnly: true,
        sub: 'Merv links what is missing, removes duplicates and applies updates, and asks before replacing anything you wrote',
        action: () => runLoaded('Fix all my skills'),
      },
      {
        label: 'Check skill updates', searchOnly: true,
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
    loadStyles(['/evals-panel.css', '/diff-panel.css']),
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
    // The second draws a comment's words and code on the review round's card.
    loadStyles(['/answer-mode.css', '/chat-pr-merge.css']),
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

let welcomeMod = null;
let welcomeLoading = null;
let welcomeShowWanted = false;
function loadWelcome() {
  return welcomeMod ? Promise.resolve(welcomeMod) : (welcomeLoading ??= Promise.all([
    import('./welcome.js'),
    loadStyles(['/settings.css', '/welcome.css']),
  ]).then(([mod]) => {
    welcomeMod = mod;
    return mod;
  }, err => {
    welcomeLoading = null;
    throw err;
  }));
}
export function showWelcome() {
  welcomeShowWanted = true;
  if (welcomeMod) { welcomeMod.showWelcome(); return; }
  loadWelcome().then(mod => {
    if (welcomeShowWanted) mod.showWelcome();
  }).catch(error => reportChunkLoadError(error, { label: 'Welcome' }));
}
export function hideWelcome() {
  welcomeShowWanted = false;
  const view = $('welcome-view');
  if (view) view.hidden = true;
}
/** A folder chosen on Welcome doesn't finish setup if the login is still pending. */
export async function firstPage() {
  if (window.ORC_INSTANCE?.remote) return 'new';
  let pending;
  try {
    if (localStorage.getItem(WELCOME_DONE_KEY)) return 'new';
    pending = localStorage.getItem(WELCOME_PROJECT_KEY);
  } catch {}
  try {
    const data = await fetchConfigData();
    const projects = Object.keys(data?.config?.repos || {});
    return !projects.length || projects.includes(pending) ? 'welcome' : 'new';
  } catch {
    return 'new';
  }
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
  const bridge = window.orcAndroidDictation || window.orcWindowsDictation || window.webkit?.messageHandlers?.orcDictation;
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
        entry.realCleanup = mod.bindDictation(entry.area, { ...entry.options, ui: entry.ui });
      }
    }
    const queued = pendingDictationStart;
    pendingDictationStart = null;
    if (queued && !queued.entry.removed && queued.area.isConnected
      && !queued.area.disabled && !queued.area.readOnly
      && queued.entry.visible() && queued.entry.owner() === queued.owner) {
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
  if (active && !active.disabled && !active.readOnly && pendingDictation.get(active).visible()) return active;
  for (const [area, entry] of pendingDictation) {
    if (entry.visible() && !area.disabled && !area.readOnly) return area;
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

export function bindDictation(area, options = {}) {
  if (dictationMod) return dictationMod.bindDictation(area, options);
  const { owner = () => location.hash, visible = () => area.getClientRects().length } = options;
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
  placeDictationProgress(surface, actions, progress);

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
    visible,
    options,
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
