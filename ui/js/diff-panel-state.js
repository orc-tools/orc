import { $, afterFirstPaint, isQuestionRun, runById } from './core.js';
import { SHEET_MEDIA } from './layout-media.js';
import { hasAssets } from './assets-state.js';
import { bindSidePanelNavigation, revealDiffPanel } from './panel-navigation.js';
import { isPlanningComplete } from './run-presentation.js';
import { shortcutMatches, shortcutsShareKey } from './shortcuts.js';

export { revealDiffPanel };

// panel-right, stroked like the other Run tools chips beside it. Its right
// half fills in while the panel is open.
export const DIFF_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="side-panel-fill" d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4z" fill="currentColor" stroke="none"/><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M15 3v18"/></svg>';

// Every answered question keeps its Answer tab. The Chat's last reply is not
// always the answer: a follow-up that adds pictures updates answer.md and
// replies with a summary and a link, and that link must have somewhere to go.
export function answerTabShown(run) {
  return isQuestionRun(run);
}

export function sidePanelAvailable(run) {
  return !!run && (!isPlanningComplete(run.meta) || hasAssets(run, { playableOnly: true }));
}

const OPEN_KEY = 'orcDiffPanelOpen:';
export const SIDE_PANEL_WIDTH_KEY = 'orcDiffPanelWidth';
export const SIDE_PANEL_RESULT_SEEN_KEY = 'orcSidePanelResultSeen:';

export const isLiveRun = run => !!run && (run.meta?.status === 'running' || run.activity === 'running');

// BEGIN TESTABLE: diff panel width
// The panel never takes more than 70% of the window, and always leaves the
// run column `minRun` pixels beside the sidebar. A window too small for both
// still gets a usable panel.
function diffPanelMaxWidth(windowWidth, sidebar, min = 360, minRun = 360) {
  return Math.max(min, Math.min(Math.round(windowWidth * 0.7), windowWidth - sidebar - minRun));
}
// With no width dragged, the panel takes what the window can spare beside
// the chat's full reading column (832px and its gutters), and 540px at least.
const CHAT_COLUMN_ROOM = 896;
function diffPanelDefaultWidth(windowWidth, sidebar) {
  return Math.max(540, windowWidth - sidebar - CHAT_COLUMN_ROOM);
}
function diffPanelClampWidth(width, windowWidth, sidebar, min = 360, minRun = 360) {
  const value = typeof width === 'number' && !Number.isNaN(width) ? width : diffPanelDefaultWidth(windowWidth, sidebar);
  return Math.round(Math.min(diffPanelMaxWidth(windowWidth, sidebar, min, minRun), Math.max(min, value)));
}
// END TESTABLE: diff panel width

export { diffPanelClampWidth, diffPanelMaxWidth };

export function storedSidePanelWidth() {
  let value = NaN;
  try { value = Number(localStorage.getItem(SIDE_PANEL_WIDTH_KEY)); } catch {}
  return value || NaN;
}

export function sidePanelSidebarWidth() {
  // the sidebar is an overlay on narrow screens, where the panel is too
  const sidebar = $('run-sidebar');
  return !sidebar || getComputedStyle(sidebar).position === 'fixed' ? 0 : sidebar.getBoundingClientRect().width;
}

// Not innerWidth: on a touch screen that also counts what sticks out past the
// page, as this panel does while it slides in.
export const sidePanelWindowWidth = () => document.documentElement.clientWidth;

// A run whose panel was left open draws with it from the first frame. The
// panel's module and stylesheet arrive a moment later, so until then the
// panel stands empty at its width and the chat lays out beside it once,
// instead of drawing full width and jumping left when the panel opens. A
// sheet covers the run instead of standing beside it, so it holds nothing.
function holdSidePanelSpace() {
  const panel = $('run-diff');
  if (!panel?.hidden || matchMedia(SHEET_MEDIA).matches) return;
  const width = diffPanelClampWidth(storedSidePanelWidth(), sidePanelWindowWidth(), sidePanelSidebarWidth());
  panel.style.setProperty('--run-diff-width', `${width}px`);
  panel.setAttribute('data-holding', '');
  panel.hidden = false;
}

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

export async function openBranchFile(runId, row, signal) {
  const panel = await loadDiffPanel();
  if (!signal.aborted) return panel.openBranchFile(runId, row, signal);
}

function activeRun() {
  const id = decodeURIComponent(location.hash.slice(1).split('/')[0] || '');
  return id && !$('head')?.hidden ? runById(id) : null;
}

// QA wants the run's whole width. Opening its tab folds the panel away without
// closing it for the run, so it is back on the next tab. Opening it by hand
// while in QA keeps it until QA is opened again.
let sidePanelTab = null;
let sidePanelTucked = false;
export const isSidePanelTucked = () => sidePanelTucked;
export function untuckSidePanel() { sidePanelTucked = false; }

export function isDiffPanelOpen() {
  return diffPanelImpl ? diffPanelImpl.isOpen() : false;
}

// Whether the panel is open on Pull request, the view Chat's PR description
// button opens and shuts.
export const descriptionOpen = () => isDiffPanelOpen()
  && $('run-panel-tab-pr')?.getAttribute('aria-selected') === 'true';

export function diffHiddenFindCounts(root, pattern) {
  return diffPanelImpl ? diffPanelImpl.hiddenFindCounts(root, pattern) : new Map();
}

// `tab` is the run's tab on screen, and `tuck` whether it folds the panel.
export function syncDiffPanel(tab = sidePanelTab, tuck = false) {
  if (tab !== sidePanelTab) {
    sidePanelTab = tab;
    sidePanelTucked = tuck;
  }
  if (diffPanelImpl) {
    diffPanelImpl.sync();
    return;
  }
  const run = activeRun();
  if (!run || !sidePanelAvailable(run)) return;
  let storedOpen = false;
  try { storedOpen = localStorage.getItem(OPEN_KEY + run.id) === '1'; } catch {}
  if (storedOpen && !sidePanelTucked) {
    holdSidePanelSpace();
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

// Chat's Slack message box (chat-slack-ask.js) formats with ⌘B, which is also
// this panel's key: while the box has focus, the key bolds instead.
export function boldInMessageBox(target = document.activeElement) {
  const box = target?.closest?.('[data-slack-editor]');
  if (!box) return false;
  // The box's own keydown already bolded for this press.
  if (Date.now() - Number(box.dataset.boldKeyAt || 0) > 500) document.execCommand('bold');
  return true;
}

export function toggleDiffPanel(branch = false) {
  if (diffPanelImpl) {
    diffPanelImpl.toggle(branch);
    return;
  }
  // The press is for the run on screen now, not one opened while the code loads.
  const pressedOn = activeRun()?.id;
  loadDiffPanel().then(impl => { if (activeRun()?.id === pressedOn) impl?.toggle(branch); }).catch(() => {});
}

bindSidePanelNavigation((view, options) => {
  loadDiffPanel().then(() => revealDiffPanel(view, options)).catch(() => {});
});

window.orcToggleDiff = ({ sidePanelOnly = false } = {}) => {
  if (boldInMessageBox()) return;
  if (!sidePanelOnly && !activeRun() && shortcutsShareKey('side-panel', 'build-mode') && window.orcToggleStartMenu?.()) {
    return;
  }
  toggleDiffPanel();
};

const macBoot = /mac|iphone|ipad/i.test(navigator.userAgentData?.platform || navigator.platform || '');
document.addEventListener('keydown', event => {
  if (event.defaultPrevented || event.isComposing || !shortcutMatches('side-panel', event)) return;
  if (!activeRun() || event.target?.closest?.('[data-slack-editor]')) return;
  if (!macBoot && event.ctrlKey && $('run-terminal')?.contains(document.activeElement)) return;
  event.preventDefault();
  event.stopPropagation();
  if (!event.repeat) toggleDiffPanel();
}, true);

document.addEventListener('click', event => {
  const chip = event.target.closest?.('#links .side-panel-chip');
  if (chip) toggleDiffPanel(!!chip.querySelector('.side-panel-chip-count'));
});
