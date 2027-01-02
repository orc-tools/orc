// In-place QA browser host for the Orc shell (ui/index.html).
// Keeps one retained QA session alive beside the run workspace so Back to run
// and Resume QA preserve the live page, history, tool tabs, and note drafts.
// Neither the Orc shell nor the privileged QA document is ever framed.

import { DESIGN_TAB } from './design-window.js';
import { QA_ROOM_MEDIA } from './layout-media.js';
import { loadStyles } from './lazy-css.js';

const QA_STYLES = ['/qa-window.css', '/qa-director.css', '/qa-inspector.css', '/command-palette.css'];

let session = null;     // { runId, node, controller, info }
let returnPoint = null; // { hash, backLabel, scrolls, sidebarCollapsed, activeEl, title }
let openingSeq = 0;
let guide = null;
let guideSize = null;
let stepsInList = false;
const roomy = matchMedia(QA_ROOM_MEDIA);

const hostEl = () => document.getElementById('qa-shell-host');
const mainEl = () => document.querySelector('main');

export const isQaHostOpen = () => !!guide || document.documentElement.hasAttribute('data-qa-open');
export const activeQaSession = () => (session ? { ...(session.info || { runId: session.runId }), runId: session.runId, stepsOpened: session.stepsOpened } : null);

function labelForHash(hash) {
  const clean = String(hash || '').replace(/^#/, '');
  if (!clean) return 'Back to Runs';
  if (clean === 'settings' || clean.startsWith('settings/') || clean === 'changelog' || clean === 'instructions') {
    return 'Back to Settings';
  }
  if (clean === 'stats' || clean.startsWith('stats/') || clean === 'timings') return 'Back to Activity';
  if (clean === 'ready' || clean.startsWith('ready/')) return 'Back to Waiting on you';
  if (clean === 'run-gallery' || clean.startsWith('run-gallery/')) return 'Back to Gallery';
  if (clean === 'servers' || clean.startsWith('servers/')) return 'Back to server logs';
  if (clean === 'qa' || clean.startsWith('qa/')) return 'Back to QA';
  if (clean === 'new' || clean.startsWith('new/')) return 'Back to home';
  if (clean.split('/')[1] === DESIGN_TAB) return 'Back to Design';
  return 'Back to run';
}

function captureReturnPoint() {
  const scrolls = new Map();
  for (const selector of ['#content-shell', '#content', '#list', '#settings-view', '#stats-view', '#ready-view', '#run-gallery-view .rg-body', '#servers-view']) {
    const el = document.querySelector(selector);
    if (el) scrolls.set(selector, el.scrollTop);
  }
  scrolls.set('__doc__', document.scrollingElement?.scrollTop || 0);
  return {
    hash: location.hash || '',
    backLabel: labelForHash(location.hash),
    scrolls,
    sidebarCollapsed: document.documentElement.hasAttribute('data-sidebar-collapsed'),
    activeEl: document.activeElement,
    title: document.title,
  };
}

function restoreReturnPoint(saved, { restoreFocus = true, restoreHash = true } = {}) {
  if (!saved) return;
  if (saved.title) document.title = saved.title;
  if (restoreHash && saved.hash && location.hash !== saved.hash) {
    // Only navigate back if the saved route wasn't replaced externally.
    location.hash = saved.hash;
  }
  requestAnimationFrame(() => {
    for (const [selector, top] of saved.scrolls || []) {
      if (selector === '__doc__') {
        if (document.scrollingElement) document.scrollingElement.scrollTop = top;
      } else {
        const el = document.querySelector(selector);
        if (el) el.scrollTop = top;
      }
    }
    if (restoreFocus && saved.activeEl?.isConnected && typeof saved.activeEl.focus === 'function') {
      try { saved.activeEl.focus({ preventScroll: true }); } catch {}
    }
  });
}

function confirmDiscard(title, message, confirmLabel) {
  return new Promise(resolve => {
    const dialog = document.createElement('dialog');
    dialog.className = 'qa-confirm-dialog';
    dialog.setAttribute('aria-label', title);
    dialog.innerHTML = `<h2>${title}</h2><p>${message}</p>
      <div class="qa-confirm-actions">
        <button type="button" class="qa-btn" data-confirm="cancel">Cancel</button>
        <button type="button" class="qa-btn primary" data-confirm="ok">${confirmLabel}</button>
      </div>`;
    let settled = false;
    const finish = ok => {
      if (settled) return;
      settled = true;
      if (dialog.open) dialog.close();
      dialog.remove();
      resolve(ok);
    };
    dialog.addEventListener('click', event => {
      const btn = event.target.closest('[data-confirm]');
      if (btn) finish(btn.dataset.confirm === 'ok');
    });
    dialog.addEventListener('cancel', event => { event.preventDefault(); finish(false); });
    dialog.addEventListener('pointerdown', event => { if (event.target === dialog) finish(false); });
    document.body.append(dialog);
    dialog.showModal();
    dialog.querySelector('[data-confirm="cancel"]')?.focus();
  });
}

// A session in the QA tab folds the run header, and its steps can take the run
// list's place (qa-window.css). Every way out goes through leaveShellUi, which
// puts both back. core.js keeps the list's own fold through the swap.
const setHeaderFolded = folded => document.documentElement.toggleAttribute('data-qa-tab', folded);
// The list's column: the sidebar inside its edge, less the icon rail when that
// is on its left. A theme can set either width.
function placeSteps() {
  const sidebar = document.getElementById('run-sidebar');
  if (!stepsInList || !sidebar) return;
  const box = sidebar.getBoundingClientRect();
  const icons = document.getElementById('sidebar-footer')?.getBoundingClientRect();
  const beside = icons && icons.height > box.height / 2 && !document.documentElement.hasAttribute('data-focus-mode');
  const left = beside ? icons.right : box.left;
  const right = box.right - parseFloat(getComputedStyle(sidebar).borderRightWidth);
  hostEl().style.setProperty('--qa-steps-left', `${left}px`);
  hostEl().style.setProperty('--qa-steps-width', `${right - left}px`);
}
function setStepsInList(shown) {
  if (shown === stepsInList) return;
  stepsInList = shown;
  document.documentElement.toggleAttribute('data-qa-steps', shown);
  document.dispatchEvent(new CustomEvent('orc:qa-steps', { detail: { shown } }));
  placeSteps();
}
/** Swaps the steps for the run list. False when the list was already there. */
export function showRunList() {
  if (!stepsInList) return false;
  session.controller.hideSteps();
  return true;
}
roomy.addEventListener('change', () => { if (guide) setHeaderFolded(roomy.matches); });
// The open QA tab, pressed again, goes back to how to test the run.
document.addEventListener('click', event => {
  const tab = event.target.closest?.('#tabs :is(button.active, button[aria-current])');
  if (tab && guide && roomy.matches) hideEmbeddedQa();
});

// Moving the host into a tab would reload its iframe whenever Orc changes
// tabs. Fit it over just the guide instead. The rest of the run stays usable.
function enterShellUi(host, tab) {
  host.hidden = false;
  host.removeAttribute('inert');
  if (tab) {
    guide = tab;
    guide.setAttribute('inert', '');
    host.setAttribute('data-in-guide', '');
    setHeaderFolded(roomy.matches);
    const fit = () => {
      if (tab !== guide) return;
      const { left, top, width, height } = tab.getBoundingClientRect();
      if (!width || !height) return hideEmbeddedQa({ restoreFocus: false, restoreHash: false });
      Object.assign(host.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
      placeSteps();
      session?.controller?.syncViewport();
    };
    guideSize = new ResizeObserver(fit);
    guideSize.observe(tab);
    fit();
    return;
  }
  document.documentElement.setAttribute('data-qa-open', '');
  mainEl()?.setAttribute('inert', '');
  window.dispatchEvent(new CustomEvent('orc:qa-visibility', { detail: { open: true } }));
}

function leaveShellUi(host) {
  if (host) {
    host.hidden = true;
    host.setAttribute('inert', '');
  }
  if (guide) {
    guideSize.disconnect();
    guide.removeAttribute('inert');
    guide = guideSize = null;
    setStepsInList(false);
    setHeaderFolded(false);
    host.removeAttribute('data-in-guide');
    host.removeAttribute('style');
    return;
  }
  document.documentElement.removeAttribute('data-qa-open');
  mainEl()?.removeAttribute('inert');
  window.dispatchEvent(new CustomEvent('orc:qa-visibility', { detail: { open: false } }));
}

function createSessionDOM(runId) {
  const node = document.createElement('div');
  node.className = 'qa qa-embedded';
  node.dataset.qaRun = runId;
  node.dataset.state = 'loading';
  node.tabIndex = -1;
  const head = document.createElement('header');
  head.className = 'qa-shell-head';
  const work = document.createElement('div');
  work.className = 'qa-shell-work';
  const rail = document.createElement('aside');
  rail.className = 'qa-rail';
  rail.id = `qa-rail-${runId.replace(/[^A-Za-z0-9_-]/g, '_')}`;
  rail.setAttribute('aria-label', 'QA steps');
  const pane = document.createElement('div');
  pane.className = 'qa-pane';
  const live = document.createElement('div');
  live.className = 'qa-visually-hidden';
  live.setAttribute('role', 'status');
  live.setAttribute('aria-live', 'polite');
  work.append(rail, pane);
  node.append(head, work, live);
  return { node, head, rail, pane, live };
}

// Back is first where the session has a header of its own. In the folded header
// it has none, so the session takes the keyboard and its P and F keys work.
function focusSession(node) {
  const back = node.querySelector('.qa-shell-back');
  (back?.getClientRects().length ? back : node).focus({ preventScroll: true });
}

function disposeSessionNow() {
  if (!session) return;
  const current = session;
  session = null;
  try { current.controller.dispose(); } catch {}
  current.node.remove();
}

// `beside` puts one page of the app beside something else in the steps' place,
// as the Design tab does with Figma (setBeside in qa-window.js). An ordinary
// opening has none and brings the steps back. `page` is the path of the app the
// browser tool opens at. `rail` shows or folds the steps
// ('shown' or 'folded') for this opening. `guide` is the run's QA tab, which the
// session covers, and `guideLabel` what going back to it is called.
export async function openEmbeddedQa(runId, { step = null, tool = null, page = null, rail = null, preserveReturn = false, beside = null,
  guide: tab = null, guideLabel = 'Back to guide' } = {}) {
  const host = hostEl();
  if (!host || !runId) return false;
  if (guide) hideEmbeddedQa({ restoreFocus: false, restoreHash: false });

  if (!preserveReturn && !isQaHostOpen()) {
    returnPoint = captureReturnPoint();
  }

  // Replacing a different active session warns before discarding temporary work.
  if (session && session.runId !== runId) {
    if (session.controller.hasTemporaryWork?.()) {
      session.controller.hide?.();
      const isTemp = session.info?.temporary;
      const ok = await confirmDiscard(
        'Switch QA session?',
        isTemp
          ? 'Closing this temporary session will discard its notes and screenshots.'
          : 'You have an unfinished note draft. Switching environments will discard it.',
        'Switch environment',
      );
      if (!ok) {
        if (isQaHostOpen()) session.controller.show?.();
        return false;
      }
    }
    disposeSessionNow();
  }

  const mine = ++openingSeq;
  const backLabel = tab ? guideLabel : returnPoint?.backLabel || 'Back to run';
  if (tab && !tab.getClientRects().length) return false;

  // Resume existing session for this run without discarding state.
  if (session && session.runId === runId) {
    if (tab && step === session.info.stepId) step = null;
    if (rail === 'shown') session.stepsOpened = true;
    enterShellUi(host, tab);
    session.controller.show({ step, tool, page, rail, backLabel, beside });
    if (tab) focusSession(session.node);
    return true;
  }

  await loadStyles(QA_STYLES).catch(() => {});
  const { mountQaWindow } = await import('./qa-window.js');
  if (mine !== openingSeq || (tab && !tab.getClientRects().length)) return false;
  enterShellUi(host, tab);

  const dom = createSessionDOM(runId);
  host.replaceChildren(dom.node);

  const entry = { runId, node: dom.node, controller: null, info: { runId }, stepsOpened: !tool };
  session = entry;
  entry.controller = mountQaWindow({
    runId,
    root: dom.node,
    head: dom.head,
    rail: dom.rail,
    pane: dom.pane,
    live: dom.live,
    embedded: true,
    backLabel,
    initialStep: step,
    initialTool: tool,
    initialPage: page,
    initialRail: rail,
    beside,
    onBack: () => hideEmbeddedQa(),
    onClose: () => requestCloseEmbeddedQa(),
    onOpenRun: hash => {
      hideEmbeddedQa({ restoreFocus: false, restoreHash: false, refreshRun: false });
      location.hash = hash.startsWith('#') ? hash : '#' + hash;
    },
    onSwap: nextRunId => openEmbeddedQa(nextRunId, { preserveReturn: true }),
    onStateChange: info => {
      if (session !== entry) return;
      entry.info = info;
      guide?.onLiveStep(info.stepId);
    },
    onStepsInList: shown => { if (session === entry && guide) setStepsInList(shown); },
    onTitleChange: title => {
      if (!guide && isQaHostOpen() && session === entry) document.title = title;
    },
  });
  requestAnimationFrame(() => {
    if (isQaHostOpen() && session === entry) {
      focusSession(dom.node);
    }
  });
  return true;
}

export function hideEmbeddedQa({ restoreFocus = true, restoreHash = true, refreshRun = true } = {}) {
  const host = hostEl();
  openingSeq++;
  if (!isQaHostOpen()) return;
  const tab = guide;
  session?.controller?.hide?.();
  leaveShellUi(host);
  const saved = returnPoint;
  returnPoint = null;
  if (tab) {
    if (restoreFocus) tab.onLiveClosed();
  } else if (restoreHash || restoreFocus) {
    restoreReturnPoint(saved, { restoreFocus, restoreHash });
  }
  if (refreshRun && (session?.runId || tab)) {
    try {
      document.dispatchEvent(new CustomEvent('orc:qa-refresh', { detail: { runId: session?.runId } }));
    } catch {}
  }
}

export async function requestCloseEmbeddedQa() {
  if (!session) {
    hideEmbeddedQa();
    return;
  }
  if (session.controller.hasTemporaryWork?.()) {
    session.controller.hide?.();
    const isTemp = session.info?.temporary;
    const ok = await confirmDiscard(
      'Close QA session?',
      isTemp
        ? 'Closing this temporary session will discard its notes and screenshots.'
        : 'You have an unfinished note draft. Closing QA will discard it.',
      'Close QA',
    );
    if (!ok) {
      if (isQaHostOpen()) session.controller.show?.();
      return;
    }
  }
  disposeSessionNow();
  hideEmbeddedQa();
}

export function installQaHost() {
  if (window.orcQaHost) return window.orcQaHost;
  const api = {
    open: openEmbeddedQa,
    hide: hideEmbeddedQa,
    close: requestCloseEmbeddedQa,
    isOpen: isQaHostOpen,
    session: activeQaSession,
  };
  window.orcQaHost = api;
  // Cleanly dispose any retained session on real tab close / reload.
  window.addEventListener('pagehide', event => {
    if (!event.persisted && session) disposeSessionNow();
  });
  return api;
}
