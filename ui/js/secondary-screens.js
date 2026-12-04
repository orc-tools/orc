import { $, showToast } from './core.js';
import { settingsViewActive } from './settings-state.js';
import { shortcutMatches } from './shortcuts.js';

// Phosphor terminal-window, light weight — the header chip's glyph.
export const TERMINAL_ICON = '<svg width="16" height="16" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M126,128a6,6,0,0,1-2.25,4.69l-40,32a6,6,0,0,1-7.5-9.38L110.4,128,76.25,100.69a6,6,0,1,1,7.5-9.38l40,32A6,6,0,0,1,126,128Zm50,26H136a6,6,0,0,0,0,12h40a6,6,0,0,0,0-12Zm54-98V200a14,14,0,0,1-14,14H40a14,14,0,0,1-14-14V56A14,14,0,0,1,40,42H216A14,14,0,0,1,230,56Zm-12,0a2,2,0,0,0-2-2H40a2,2,0,0,0-2,2V200a2,2,0,0,0,2,2H216a2,2,0,0,0,2-2Z"/></svg>';

let terminalMod = null;
let terminalLoading = null;

export function isTerminalOpen() {
  return terminalMod ? terminalMod.isTerminalOpen() : false;
}

function loadTerminal() {
  return terminalMod ? Promise.resolve(terminalMod) : (terminalLoading ??= import('./terminal.js').then(mod => {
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
  loadTerminal().then(mod => mod.toggleTerminal()).catch(error => showToast(error.message));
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
  if (!head || ['new', 'settings', 'changelog', 'servers', 'welcome', 'stats', 'gallery', 'tickets', 'timings', 'instructions'].includes(head)) return '';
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
    if (terminalMod) return;
    if (event.target.closest?.('#links .terminal-chip')) toggleTerminal();
  });

  document.addEventListener('keydown', event => {
    if (terminalMod || event.defaultPrevented || event.isComposing) return;
    if (!shortcutMatches('terminal', event)) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) toggleTerminal();
  }, true);
}

export function bindCommandPalette() {
  let paletteMod = false;
  let paletteLoading = null;
  const loadPalette = () => (paletteMod ? Promise.resolve() : (paletteLoading ??= import('./palette.js').then(() => {
    paletteMod = true;
  }, err => {
    paletteLoading = null;
    throw err;
  })));
  const openDeferred = (invoke) => {
    const dialog = $('cmdk');
    const combo = $('cmdk-combobox');
    if (dialog?.dataset?.loadingPalette === '1') {
      delete dialog.dataset.loadingPalette;
      dialog.close();
      return;
    }
    if (dialog && !dialog.open) {
      if (combo) combo.value = '';
      if (dialog.dataset) dialog.dataset.loadingPalette = '1';
      dialog.show();
      combo?.focus();
    }
    loadPalette().then(() => {
      if (dialog && dialog.dataset?.loadingPalette !== '1' && !dialog.open) return;
      invoke();
    }).catch(error => {
      if (dialog?.dataset?.loadingPalette === '1') {
        delete dialog.dataset.loadingPalette;
        dialog.close();
      }
      showToast(error.message);
    });
  };

  if (!window.orcOpenCommandPalette) {
    window.orcOpenCommandPalette = () => openDeferred(() => window.orcOpenCommandPalette());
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
export const loadFactory = async () => (factory ??= await import('./factory.js'));
export const factoryShowing = () => factory?.factoryShowing();
export const factoryMounted = id => factory?.factoryMounted(id);
export const updateFactoryRun = run => factory?.updateFactoryRun(run);
export const unmountFactory = () => factory?.unmountFactory();

export function openYearInReview(kind) {
  return import('./year-in-review.js').then(module => module.openYearInReview(kind))
    .catch(error => showToast(error.message));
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
    }).catch(error => showToast(error.message));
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
