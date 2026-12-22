import { $, afterFirstPaint, isQuestionRun, runById } from './core.js';
import { SHEET_MEDIA } from './layout-media.js';
import { hasAssets } from './assets-state.js';
import { bindSidePanelNavigation, revealDiffPanel } from './panel-navigation.js';
import { isFinalReady, isLocalReviewRun, isPlanningComplete } from './run-presentation.js';
import { prBodyPaths } from './pr-panel-state.js';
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

export const resultReady = run => isFinalReady(run.meta)
  || ['complete', 'merged', 'merged-to-parent'].includes(run.meta.status);

// Names the PR bodies as they stand, so a rewrite reads as a new body.
export function prBodySignature(run, ready) {
  // A review's result is its published recap: a new round reads as new.
  if (isLocalReviewRun(run.meta)) return run.meta.review?.resultDigest ? `review:${run.meta.review.resultDigest}` : '';
  const paths = prBodyPaths(run);
  if (!paths.length) return ready && run.meta.prUrl ? `pr:${run.meta.prUrl}` : '';
  return paths.map(path => {
    const file = run.files.find(entry => entry.path === path);
    return `${path}:${file?.mtime ?? ''}:${file?.size ?? ''}`;
  }).join('|');
}

// BEGIN TESTABLE: PR body reveal
// Whether the panel opens on Pull request by itself. `body` names the PR
// bodies as they stand ('' before one is written); `seen` is the body this
// browser last showed, `live` while the turn that showed it still runs. A body
// opens the panel as soon as it exists. A sheet never opens by itself, since
// it would cover Chat: a phone lands on Chat and the PR body stays a tap away,
// and the body still counts as unseen for when the window widens. Revisions
// within that turn update in place, and only a later turn's new or changed
// body opens a closed panel again.
function prBodyReveal(seen, { body, running, sheet, showing }) {
  if (!body) return { open: false, seen };
  if (showing || seen?.live) return { open: false, seen: { body, live: running } };
  if (seen?.body === body || sheet) return { open: false, seen };
  return { open: true, seen: { body, live: running } };
}
// The PR body this browser last showed, from the run's stored marker. '1' is
// an answer read in the Chat, or a result shown at Ship before the body itself
// was remembered. On a run that holds an answer it is the answer, so a
// follow-up build's PR body still counts as new.
function prBodySeen(stored, body, answered) {
  if (stored === '1') return answered ? null : { body, live: false };
  if (!stored) return null;
  try { return JSON.parse(stored); } catch { return null; }
}
// END TESTABLE: PR body reveal
export { prBodyReveal, prBodySeen };

// Whether opening this run would open its panel on a PR body it has not
// shown yet, as diff-panel.js decides once it loads.
function prBodyOpensPanel(run) {
  if (isQuestionRun(run)) return false;
  const body = prBodySignature(run, resultReady(run));
  if (!body) return false;
  let stored = null;
  try { stored = localStorage.getItem(SIDE_PANEL_RESULT_SEEN_KEY + run.id); } catch {}
  const answered = run.files.some(file => file.path === 'answer.md');
  return prBodyReveal(prBodySeen(stored, body, answered),
    { body, running: isLiveRun(run), sheet: matchMedia(SHEET_MEDIA).matches, showing: false }).open;
}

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

// A run whose panel was left open draws with it from the first frame. The
// panel's module and stylesheet arrive a moment later, so until then the
// panel stands empty at its width and the chat lays out beside it once,
// instead of drawing full width and jumping left when the panel opens. A
// sheet covers the run instead of standing beside it, so it holds nothing.
function holdSidePanelSpace() {
  const panel = $('run-diff');
  if (!panel?.hidden || matchMedia(SHEET_MEDIA).matches) return;
  const width = diffPanelClampWidth(storedSidePanelWidth(), window.innerWidth, sidePanelSidebarWidth());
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
  if (storedOpen || prBodyOpensPanel(run)) {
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
  loadDiffPanel().then(impl => impl?.toggle(branch)).catch(() => {});
}

bindSidePanelNavigation((view, options) => {
  loadDiffPanel().then(() => revealDiffPanel(view, options)).catch(() => {});
});

window.orcToggleDiff = ({ sidePanelOnly = false } = {}) => {
  if (boldInMessageBox()) return;
  if (!sidePanelOnly && !activeRun() && shortcutsShareKey('side-panel', 'build-mode') && window.orcToggleBuildMode?.()) {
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
