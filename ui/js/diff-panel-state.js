import { $, afterFirstPaint, isQuestionRun, runById } from './core.js';
import { hasAssets } from './assets-state.js';
import { chatTabAvailable } from './chat-timeline.js';
import { bindSidePanelNavigation, revealDiffPanel } from './panel-navigation.js';
import { isFlashcardRun, isPlanningComplete } from './run-presentation.js';
import { shortcutMatches, shortcutsShareKey } from './shortcuts.js';

export { revealDiffPanel };

// panel-right, stroked like the other Run tools chips beside it. Its right
// half fills in while the panel is open.
export const DIFF_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="side-panel-fill" d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4z" fill="currentColor" stroke="none"/><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M15 3v18"/></svg>';

// An answered question's reply is the Chat's last message, so the panel only
// shows the answer when the Chat cannot: a flashcard's card, an interactive
// view only the panel draws, or a run with no conversation to read.
export function answerTabShown(run) {
  if (!isQuestionRun(run)) return false;
  return isFlashcardRun(run) || run.files.some(file => file.path === 'answer.ui.json') || !chatTabAvailable(run);
}

export function sidePanelAvailable(run) {
  return !!run && (!isPlanningComplete(run.meta) || hasAssets(run, { playableOnly: true }));
}

const OPEN_KEY = 'orcDiffPanelOpen:';

let diffPanelImpl = null;
let diffPanelLoading = null;
let diffPanelBootAfterPaint = false;

export const diffPanelBootHandled = true;

export function registerDiffPanel(impl) {
  diffPanelImpl = impl;
}

function loadDiffPanel() {
  return diffPanelImpl ? Promise.resolve(diffPanelImpl) : (diffPanelLoading ??= import('./diff-panel.js').then(
    () => diffPanelImpl,
    err => { diffPanelLoading = null; throw err; },
  ));
}

function activeRun() {
  const id = decodeURIComponent(location.hash.slice(1).split('/')[0] || '');
  return id && !$('head')?.hidden ? runById(id) : null;
}

export function isDiffPanelOpen() {
  return diffPanelImpl ? diffPanelImpl.isOpen() : false;
}

export function diffHiddenFindCounts(root, pattern) {
  return diffPanelImpl ? diffPanelImpl.hiddenFindCounts(root, pattern) : new Map();
}

export function syncDiffPanel() {
  if (diffPanelImpl) {
    diffPanelImpl.sync();
    return;
  }
  const run = activeRun();
  if (!run || !sidePanelAvailable(run)) return;
  let storedOpen = false;
  try { storedOpen = localStorage.getItem(OPEN_KEY + run.id) === '1'; } catch {}
  if (storedOpen) {
    loadDiffPanel().then(impl => impl?.sync()).catch(() => {});
    return;
  }
  if (!diffPanelBootAfterPaint) {
    diffPanelBootAfterPaint = true;
    afterFirstPaint(() => {
      if (diffPanelImpl || !activeRun()) return;
      loadDiffPanel().then(impl => impl?.sync()).catch(() => {});
    });
  }
}

export function toggleDiffPanel() {
  if (diffPanelImpl) {
    diffPanelImpl.toggle();
    return;
  }
  loadDiffPanel().then(impl => impl?.toggle()).catch(() => {});
}

bindSidePanelNavigation((view, options) => {
  loadDiffPanel().then(() => revealDiffPanel(view, options)).catch(() => {});
});

window.orcToggleDiff = ({ sidePanelOnly = false } = {}) => {
  if (!sidePanelOnly && !activeRun() && shortcutsShareKey('side-panel', 'build-mode') && window.orcToggleBuildMode?.()) {
    return;
  }
  toggleDiffPanel();
};

const macBoot = /mac|iphone|ipad/i.test(navigator.userAgentData?.platform || navigator.platform || '');
document.addEventListener('keydown', event => {
  if (event.defaultPrevented || event.isComposing || !shortcutMatches('side-panel', event)) return;
  if (!activeRun()) return;
  if (!macBoot && event.ctrlKey && $('run-terminal')?.contains(document.activeElement)) return;
  event.preventDefault();
  event.stopPropagation();
  if (!event.repeat) toggleDiffPanel();
}, true);

document.addEventListener('click', event => {
  if (event.target.closest?.('#links .side-panel-chip')) toggleDiffPanel();
});
