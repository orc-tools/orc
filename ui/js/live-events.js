// Live UI push channel over Server-Sent Events (GET /api/live-events).
// Falls back cleanly to polling when EventSource is unavailable, when viewing
// an offline/linked laptop copy, or when a fixture server returns 404.

const BACKOFF_MS = [3000, 6000, 12000, 30000];
const RUN_SWITCH_DEBOUNCE_MS = 100;
const STABLE_OPEN_MS = 10000;
const MAX_QUICK_DROPS = 4;

const listeners = new Map();
let source = null;
let started = false;
let connected = false;
let backoffIndex = 0;
let reconnectTimer = 0;
let switchTimer = 0;
let revisionTimer = 0;
let revision = null;
let stableTimer = 0;
let openedAt = 0;
let quickDrops = 0;
let pausedForFlapping = false;
let watchedRunId = null;
let connectedRunId = null;
let hadError = false;
// Set once a stream has opened: each later open is a reconnection.
let everConnected = false;

function notify(type, payload) {
  const handlers = listeners.get(type);
  if (!handlers) return;
  for (const handler of [...handlers]) {
    try { handler(payload); } catch {}
  }
}

// After a gap, re-read state unless the server confirmed no global event
// since the previous subscription. A changed Chat always catches up.
function setConnected(next, resumed = false) {
  if (connected === next) return;
  connected = next;
  const reopened = next && everConnected && !resumed;
  if (next) everConnected = true;
  notify('state', { connected, reopened, resumed });
}

function canConnect() {
  return started
    && !pausedForFlapping
    && typeof EventSource === 'function'
    && !document.hidden
    && globalThis.ORC_DISABLE_LIVE_EVENTS !== true
    && globalThis.ORC_LINK_VIEW !== true;
}

function resetFlapState() {
  backoffIndex = 0;
  quickDrops = 0;
  pausedForFlapping = false;
}

function closeSource() {
  clearTimeout(revisionTimer);
  revision = null;
  clearTimeout(switchTimer);
  switchTimer = 0;
  clearTimeout(stableTimer);
  stableTimer = 0;
  openedAt = 0;
  if (source) {
    source.close();
    source = null;
  }
  connectedRunId = null;
  setConnected(false);
}

function scheduleReconnect() {
  clearTimeout(reconnectTimer);
  if (!canConnect()) return;
  const delay = BACKOFF_MS[Math.min(backoffIndex, BACKOFF_MS.length - 1)];
  backoffIndex = Math.min(backoffIndex + 1, BACKOFF_MS.length - 1);
  reconnectTimer = setTimeout(() => {
    reconnectTimer = 0;
    connect();
  }, delay);
}

function connect() {
  clearTimeout(reconnectTimer);
  reconnectTimer = 0;
  if (!canConnect()) {
    closeSource();
    return;
  }
  if (source && connectedRunId === watchedRunId) return;
  const previous = connected ? revision : null;
  closeSource();
  const targetRun = watchedRunId;
  const url = targetRun
    ? `/api/live-events?run=${encodeURIComponent(targetRun)}&revision=1`
    : '/api/live-events?revision=1';
  let es;
  try {
    es = new EventSource(url);
  } catch {
    scheduleReconnect();
    return;
  }
  source = es;
  connectedRunId = targetRun;
  es.addEventListener('open', () => {
    if (source !== es) return;
    openedAt = Date.now();
    const recovered = hadError;
    hadError = false;
    // A server from before the revision event still gets the full refresh.
    if (previous) revisionTimer = setTimeout(() => {
      if (source === es) setConnected(true);
    }, 1000);
    else setConnected(true);
    if (recovered && quickDrops === 0 && typeof CustomEvent === 'function' && typeof document.dispatchEvent === 'function') {
      document.dispatchEvent(new CustomEvent('orc-viewer-reconnected'));
    }
    clearTimeout(stableTimer);
    stableTimer = setTimeout(() => {
      stableTimer = 0;
      if (source !== es) return;
      backoffIndex = 0;
      const hadFlaps = quickDrops > 0;
      quickDrops = 0;
      if (recovered && hadFlaps && typeof CustomEvent === 'function' && typeof document.dispatchEvent === 'function') {
        document.dispatchEvent(new CustomEvent('orc-viewer-reconnected'));
      }
    }, STABLE_OPEN_MS);
  });
  es.addEventListener('revision', event => {
    if (source !== es) return;
    clearTimeout(revisionTimer);
    revision = event.data;
    setConnected(true, Boolean(previous && previous === revision));
  });
  es.addEventListener('message', event => {
    if (source !== es) return;
    let msg;
    try { msg = JSON.parse(event.data); } catch { return; }
    if (msg && typeof msg.type === 'string') notify(msg.type, msg);
  });
  es.addEventListener('error', () => {
    if (source !== es) return;
    const wasShort = openedAt === 0 || (Date.now() - openedAt) < STABLE_OPEN_MS;
    if (wasShort) quickDrops += 1;
    hadError = true;
    closeSource();
    if (quickDrops >= MAX_QUICK_DROPS) {
      // Yield to the viewer's polling fallback instead of hammering a flapping proxy.
      pausedForFlapping = true;
      return;
    }
    scheduleReconnect();
  });
}

export function liveEventsConnected() {
  return connected;
}

// Whether the open stream watches this run's Chat. The server pushes a run's
// chat changes only to a stream opened for it, and Chat opens one only for a
// live run, so a merged or completed run's Chat polls at its own pace.
export function liveEventsWatchRun(runId) {
  return connected && !!runId && connectedRunId === runId;
}

export function onLiveEvent(type, handler) {
  let set = listeners.get(type);
  if (!set) {
    set = new Set();
    listeners.set(type, set);
  }
  set.add(handler);
  return () => {
    set.delete(handler);
    if (!set.size) listeners.delete(type);
  };
}

export function setLiveChatRun(runId, { live = true } = {}) {
  const next = live && runId ? runId : null;
  if (watchedRunId === next) return;
  watchedRunId = next;
  if (!canConnect()) return;
  if (!source && !reconnectTimer) {
    connect();
    return;
  }
  if (!source) return;
  clearTimeout(switchTimer);
  switchTimer = setTimeout(() => {
    switchTimer = 0;
    if (canConnect() && connectedRunId !== watchedRunId) connect();
  }, RUN_SWITCH_DEBOUNCE_MS);
}

export function startLiveEvents() {
  if (started) return;
  started = true;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      clearTimeout(reconnectTimer);
      reconnectTimer = 0;
      closeSource();
    } else {
      resetFlapState();
      connect();
    }
  });
  window.addEventListener('focus', () => {
    if (!document.hidden && !source && canConnect() && quickDrops === 0) {
      backoffIndex = 0;
      connect();
    }
  });
  window.addEventListener('pagehide', () => {
    clearTimeout(reconnectTimer);
    reconnectTimer = 0;
    closeSource();
  });
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    resetFlapState();
    connect();
  });
  connect();
}
