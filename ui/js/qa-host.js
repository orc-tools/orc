// In-place QA browser host for the Orc shell (ui/index.html).
// Keeps one retained QA session alive beside the run workspace so Back to run
// and Resume QA preserve the live page, history, tool tabs, and note drafts.
// Neither the Orc shell nor the privileged QA document is ever framed.

import { loadStyles } from './lazy-css.js';

const QA_STYLES = ['/qa-window.css', '/qa-director.css', '/qa-inspector.css'];

let session = null;     // { runId, node, controller, info }
let returnPoint = null; // { hash, backLabel, scrolls, sidebarCollapsed, activeEl, title }
let openingSeq = 0;

const hostEl = () => document.getElementById('qa-shell-host');
const mainEl = () => document.querySelector('main');

export const isQaHostOpen = () => document.documentElement.hasAttribute('data-qa-open');
export const activeQaSession = () => (session ? { ...(session.info || { runId: session.runId }), runId: session.runId } : null);

function emitSessionChange() {
  const detail = activeQaSession();
  try {
    document.dispatchEvent(new CustomEvent('orc:qa-session-change', { detail }));
  } catch {}
}

function labelForHash(hash) {
  const clean = String(hash || '').replace(/^#/, '');
  if (!clean) return 'Back to Runs';
  if (clean === 'settings' || clean.startsWith('settings/') || clean === 'changelog' || clean === 'instructions') {
    return 'Back to Settings';
  }
  if (clean === 'stats' || clean.startsWith('stats/') || clean === 'timings') return 'Back to Activity';
  if (clean === 'servers' || clean.startsWith('servers/')) return 'Back to Servers';
  if (clean === 'qa' || clean.startsWith('qa/')) return 'Back to QA';
  if (clean === 'new' || clean.startsWith('new/')) return 'Back to home';
  return 'Back to run';
}

function captureReturnPoint() {
  const scrolls = new Map();
  for (const selector of ['#content-shell', '#content', '#list', '#settings-view', '#stats-view', '#servers-view']) {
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

function enterShellUi(host) {
  const main = mainEl();
  document.documentElement.setAttribute('data-qa-open', '');
  host.hidden = false;
  host.removeAttribute('inert');
  if (main) main.setAttribute('inert', '');
  window.dispatchEvent(new CustomEvent('orc:qa-visibility', { detail: { open: true } }));
}

function leaveShellUi(host) {
  const main = mainEl();
  document.documentElement.removeAttribute('data-qa-open');
  if (host) {
    host.hidden = true;
    host.setAttribute('inert', '');
  }
  if (main) main.removeAttribute('inert');
  window.dispatchEvent(new CustomEvent('orc:qa-visibility', { detail: { open: false } }));
}

function createSessionDOM(runId) {
  const node = document.createElement('div');
  node.className = 'qa qa-embedded';
  node.dataset.qaRun = runId;
  node.dataset.state = 'loading';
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

function disposeSessionNow() {
  if (!session) return;
  const current = session;
  session = null;
  try { current.controller.dispose(); } catch {}
  current.node.remove();
  emitSessionChange();
}

// `beside` puts one page of the app beside something else in the steps' place,
// as the Design tab does with Figma (setBeside in qa-window.js). An ordinary
// opening has none and brings the steps back.
export async function openEmbeddedQa(runId, { step = null, tool = null, preserveReturn = false, beside = null } = {}) {
  const host = hostEl();
  if (!host || !runId) return false;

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
  const backLabel = returnPoint?.backLabel || 'Back to run';

  // Resume existing session for this run without discarding state.
  if (session && session.runId === runId) {
    enterShellUi(host);
    session.controller.show({ step, tool, backLabel, beside });
    emitSessionChange();
    return true;
  }

  await loadStyles(QA_STYLES).catch(() => {});
  const { mountQaWindow } = await import('./qa-window.js');
  if (mine !== openingSeq) return false;
  enterShellUi(host);

  const dom = createSessionDOM(runId);
  host.replaceChildren(dom.node);

  const entry = { runId, node: dom.node, controller: null, info: { runId } };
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
      emitSessionChange();
    },
    onTitleChange: title => {
      if (isQaHostOpen() && session === entry) document.title = title;
    },
  });
  emitSessionChange();
  requestAnimationFrame(() => {
    if (isQaHostOpen() && session === entry) {
      dom.head.querySelector('.qa-shell-back')?.focus({ preventScroll: true });
    }
  });
  return true;
}

export function hideEmbeddedQa({ restoreFocus = true, restoreHash = true, refreshRun = true } = {}) {
  const host = hostEl();
  openingSeq++;
  if (!isQaHostOpen()) return;
  session?.controller?.hide?.();
  leaveShellUi(host);
  const saved = returnPoint;
  returnPoint = null;
  if (restoreHash || restoreFocus) {
    restoreReturnPoint(saved, { restoreFocus, restoreHash });
  }
  emitSessionChange();
  if (refreshRun && session?.runId) {
    try {
      document.dispatchEvent(new CustomEvent('orc:qa-refresh', { detail: { runId: session.runId } }));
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
