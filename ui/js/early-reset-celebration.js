// Early usage reset fullscreen celebration ("Arcade Orc Jackpot").
//
// Detects when a subscription usage window resets meaningfully earlier than its
// previously predicted resetsAt (with a 10-minute drift buffer), queues it
// until the user is actually looking at Orc, and celebrates once with the
// Swamp pixel-art Orc mascot, twin raised fists, lightning bolt, pixel
// fireworks, confetti, and a compact monospace refill HUD.

import { announce } from './dom-text.js';
import { claimScene, playingScene, releaseScene } from './page-scene.js';

export const EARLY_RESET_MARGIN_MS = 10 * 60 * 1000;
export const PENDING_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export const BASELINES_STORAGE_KEY = 'orc-usage-reset-baselines';
export const PENDING_STORAGE_KEY = 'orc-early-reset-pending';
export const SEEN_STORAGE_KEY = 'orc-early-reset-seen';
const MAX_SEEN_IDS = 20;
const MAX_CLAIM_IDS = 32;
// Allow one missed minute between live polls. After sleep, the windows
// may have refilled separately, so acknowledge only the one we show.
const REFILL_INTERVAL_MS = 2 * 60 * 1000;

const DURATION_S = 4.5;
const PEAK_FREEZE_S = 1.6;
const OVERLAY_STYLE_ID = 'orc-early-reset-style';
const OVERLAY_Z_INDEX = 2147483000;

export const SAMPLE_EARLY_RESET = Object.freeze({
  id: 'sample|claude|Weekly|2026-12-31T16:00:00Z',
  accountKey: 'claude',
  accountName: 'Claude',
  windowLabel: 'Weekly',
  prevRemaining: 12,
  nextRemaining: 100,
  predictedResetsAt: '2026-12-31T16:00:00Z',
  nextResetsAt: '2027-01-07T16:00:00Z',
  earlyByMs: (2 * 24 + 14) * 60 * 60 * 1000,
  detectedAt: 0,
});

// Host-supplied reducedMotion() from ./motion.js (wired in main.js) so this
// module stays safely importable in plain Node without matchMedia/customElements.
let hostReducedMotion = null;
export function configureEarlyReset({ reducedMotion } = {}) {
  if (typeof reducedMotion === 'function') hostReducedMotion = reducedMotion;
}

function isReducedMotion() {
  if (hostReducedMotion) return Boolean(hostReducedMotion());
  if (typeof document === 'undefined') return false;
  if (document.documentElement?.hasAttribute('data-animations-off')) return true;
  if (typeof matchMedia === 'function') {
    return Boolean(matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  return false;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function range(t, from, to) {
  return clamp((t - from) / (to - from), 0, 1);
}

function easeOutBack(t) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function bounce(t, start, duration) {
  const x = range(t, start, start + duration);
  return 4 * x * (1 - x);
}

function isWeeklyLabel(label) {
  return typeof label === 'string' &&
    (label === 'Weekly' || label.startsWith('Weekly · ') || label.endsWith(' · Weekly'));
}

function accountKeyOf(provider) {
  return provider.account ? `${provider.provider}:${provider.account}` : provider.provider;
}

function defaultAccountName(provider) {
  if (typeof provider?.name === 'string' && provider.name) return provider.name;
  if (typeof provider?.label === 'string' && provider.label) return provider.label;
  if (provider?.provider === 'claude') return 'Claude';
  if (provider?.provider === 'agy') return 'Gemini';
  if (provider?.provider === 'codex') return 'Codex';
  return String(provider?.provider || 'Usage');
}

function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function parseMs(iso) {
  if (typeof iso !== 'string' || !iso) return NaN;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : NaN;
}

function cloneBaselines(prev) {
  const out = {};
  if (!prev || typeof prev !== 'object') return out;
  for (const [key, entry] of Object.entries(prev)) {
    if (!entry || typeof entry !== 'object') continue;
    const windows = {};
    if (entry.windows && typeof entry.windows === 'object') {
      for (const [label, win] of Object.entries(entry.windows)) {
        if (!win || !Number.isFinite(win.remainingPercent)) continue;
        windows[label] = {
          remainingPercent: win.remainingPercent,
          resetsAt: typeof win.resetsAt === 'string' && win.resetsAt ? win.resetsAt : null,
        };
      }
    }
    out[key] = {
      checkedAt: entry.checkedAt,
      login: entry.login,
      email: typeof entry.email === 'string' ? entry.email : '',
      windows,
    };
  }
  return out;
}

/**
 * Compare live snapshots against the same account and window for both
 * reactions. A bonus reset takes precedence over an empty battery.
 */
export function detectEarlyReset(
  prevBaselines,
  providers,
  nowMs = Date.now(),
  { excludedKeys = new Set(), nameOf, signInOf } = {},
) {
  const nextBaselines = cloneBaselines(prevBaselines);
  const candidates = [];
  const exhausted = [];
  const excluded = excludedKeys instanceof Set
    ? excludedKeys
    : new Set(Array.isArray(excludedKeys) ? excludedKeys : []);

  if (!Array.isArray(providers)) return { nextBaselines, celebration: null, exhausted };

  for (const provider of providers) {
    if (!provider || typeof provider !== 'object') continue;
    // Never inspect readOnly previews, linked computers, unavailable, or stale rows.
    if (provider.readOnly || provider.status !== 'available' || provider.stale) continue;
    if (!Array.isArray(provider.windows)) continue;

    const key = accountKeyOf(provider);
    const email = normalizeEmail(provider.email);
    const signIn = signInOf?.(provider);
    const login = signIn?.login || signIn?.account;
    const identity = login || email;
    const prior = nextBaselines[key];
    const priorEmail = normalizeEmail(prior?.email);
    const switchedAccount = (login && prior?.login && login !== prior.login)
      || (email && priorEmail && email !== priorEmail);
    const priorWindows = !switchedAccount && prior?.windows ? prior.windows : {};
    const nextWindows = {};
    const reported = parseMs(provider.checkedAt);
    const checkedAt = Number.isFinite(reported) ? reported : nowMs;
    const elapsed = checkedAt - prior?.checkedAt;
    const together = elapsed >= 0 && elapsed <= REFILL_INTERVAL_MS ? new Set() : null;
    const accountName = typeof nameOf === 'function' ? nameOf(provider) : defaultAccountName(provider);

    for (const win of provider.windows) {
      if (!win || typeof win.label !== 'string' || !win.label) continue;
      if (!Number.isFinite(win.remainingPercent)) continue;

      const nextRemaining = clamp(win.remainingPercent, 0, 100);
      const nextResetsAt = typeof win.resetsAt === 'string' && win.resetsAt ? win.resetsAt : null;
      nextWindows[win.label] = { remainingPercent: nextRemaining, resetsAt: nextResetsAt };

      if (switchedAccount) continue;
      if (excluded.has(`${key}|${win.label}`)) continue;

      const prevWin = priorWindows[win.label];
      if (!prevWin || !Number.isFinite(prevWin.remainingPercent)) continue;

      if (nextRemaining === 0 && prevWin.remainingPercent > 0 && !(parseMs(nextResetsAt) <= nowMs)) {
        exhausted.push({ provider, win });
      }

      const prevResetMs = parseMs(prevWin.resetsAt);
      if (!Number.isFinite(prevResetMs)) continue;

      const earlyByMs = prevResetMs - nowMs;
      if (earlyByMs < EARLY_RESET_MARGIN_MS) continue;

      const prevRemaining = clamp(prevWin.remainingPercent, 0, 100);
      if (prevRemaining > 90) continue;

      const jumpedToFull = nextRemaining >= 98 && prevRemaining <= 90;
      const jumpedSharply = nextRemaining >= 80 && (nextRemaining - prevRemaining) >= 20;
      if (!jumpedToFull && !jumpedSharply) continue;

      const refill = together || new Set();
      const eventId = at => JSON.stringify([provider.provider, identity, win.label, at]);
      const id = identity ? eventId(prevResetMs) : `${key}|${win.label}|${prevWin.resetsAt}`;
      if (identity) {
        // Keep the exact ID for older claims and overlap adjacent provider seconds.
        const second = Math.floor(prevResetMs / 1000) * 1000;
        refill.add(id);
        refill.add(eventId(second));
        refill.add(eventId(second + 1000));
      }
      candidates.push({
        id, refill,
        shared: Boolean(identity),
        accountKey: key,
        accountName,
        windowLabel: win.label,
        prevRemaining: Math.round(prevRemaining),
        nextRemaining: Math.round(nextRemaining),
        predictedResetsAt: prevWin.resetsAt,
        nextResetsAt,
        earlyByMs,
        detectedAt: nowMs,
      });
    }

    nextBaselines[key] = {
      checkedAt,
      login,
      email: email || (switchedAccount ? '' : priorEmail),
      windows: nextWindows,
    };
  }

  if (!candidates.length) return { nextBaselines, celebration: null, exhausted };

  candidates.sort((a, b) => {
    const aWeekly = isWeeklyLabel(a.windowLabel) ? 1 : 0;
    const bWeekly = isWeeklyLabel(b.windowLabel) ? 1 : 0;
    if (aWeekly !== bWeekly) return bWeekly - aWeekly;
    return b.earlyByMs - a.earlyByMs;
  });

  // Two computers can highlight different windows from the same refill.
  const { refill, ...celebration } = candidates[0];
  if (celebration.shared) {
    refill.delete(celebration.id);
    celebration.related = [...refill].slice(0, MAX_CLAIM_IDS - 1);
  }
  return { nextBaselines, celebration, exhausted: [] };
}

export function formatEarlyDuration(earlyByMs) {
  const totalMinutes = Math.max(1, Math.round((Number(earlyByMs) || 0) / 60000));
  const days = Math.floor(totalMinutes / (24 * 60));
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  if (hours > 0) return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  return `${minutes}m`;
}

export function formatPredictedDate(isoString) {
  const ms = parseMs(isoString);
  if (!Number.isFinite(ms)) return '';
  const formatter = new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
  const parts = formatter.formatToParts(new Date(ms));
  return parts.map((part, index) => {
    if (part.type === 'literal' && parts[index - 1]?.type === 'weekday') {
      return part.value.replace(',', '');
    }
    return part.value;
  }).join('').trim();
}

function safeReadJson(key, fallback) {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key, value) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, JSON.stringify(value));
  } catch { /* private mode / quota exceeded */ }
}

function safeRemove(key) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(key);
  } catch { /* private mode */ }
}

function readSeenIds() {
  const raw = safeReadJson(SEEN_STORAGE_KEY, []);
  return Array.isArray(raw) ? raw.filter(id => typeof id === 'string') : [];
}

function markSeenId(id) {
  if (typeof id !== 'string' || !id) return;
  const next = readSeenIds().filter(item => item !== id);
  next.push(id);
  safeWriteJson(SEEN_STORAGE_KEY, next.slice(-MAX_SEEN_IDS));
}

function isValidPending(item, nowMs = Date.now()) {
  if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !item.id) return false;
  if (!Number.isFinite(item.detectedAt)) return false;
  if (nowMs - item.detectedAt > PENDING_MAX_AGE_MS) return false;
  return true;
}

export function isUserWatching() {
  if (typeof document === 'undefined') return false;
  if (document.visibilityState !== 'visible' || document.hidden) return false;
  return typeof document.hasFocus !== 'function' || document.hasFocus();
}

let waitingForScene = false;
let watcherStarted = false;
let claiming = false;
let claim;
const ATTEMPT_KEY = 'orc-early-reset-attempt';

function clearClaim() {
  claim = null;
  try { sessionStorage.removeItem(ATTEMPT_KEY); } catch { /* storage disabled */ }
}

async function claimPending(pending) {
  claiming = true;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    if (claim?.id !== pending.id) {
      // A reload retries this tab's request. Other tabs must compete independently.
      let saved;
      try { saved = JSON.parse(sessionStorage.getItem(ATTEMPT_KEY)); } catch { /* storage disabled */ }
      if (saved?.id === pending.id && /^[0-9a-f]{32}$/.test(saved.attempt)) {
        claim = saved;
      } else {
        const bytes = crypto.getRandomValues(new Uint8Array(16));
        claim = { id: pending.id, attempt: Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('') };
        try { sessionStorage.setItem(ATTEMPT_KEY, JSON.stringify(claim)); } catch { /* memory only */ }
      }
    }
    const current = claim;
    const response = await fetch('/api/provider-usage/celebration', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: pending.id, related: pending.related, attempt: claim.attempt }),
      signal: controller.signal,
    });
    if (!response.ok) return;
    const result = await response.json();
    if (typeof result?.play !== 'boolean') return;
    current.play = result.play;
  } catch {
    // Keep the same attempt for a retry if the response was lost.
    return;
  } finally {
    clearTimeout(timeout);
    claiming = false;
  }
  tryPlayPendingEarlyReset();
}

export function tryPlayPendingEarlyReset(nowMs = Date.now()) {
  const pending = safeReadJson(PENDING_STORAGE_KEY, null);
  if (!pending) return false;
  if (!isValidPending(pending, nowMs) || readSeenIds().includes(pending.id)) {
    clearClaim();
    safeRemove(PENDING_STORAGE_KEY);
    return false;
  }
  if (!isUserWatching()) return false;

  const active = playingScene();
  if (active) {
    if (!waitingForScene && active.finished && typeof active.finished.then === 'function') {
      waitingForScene = true;
      active.finished.then(() => {
        waitingForScene = false;
        tryPlayPendingEarlyReset();
      }, () => {
        waitingForScene = false;
        tryPlayPendingEarlyReset();
      });
    }
    return false;
  }

  if (pending.shared && (claim?.id !== pending.id || claim.play === undefined)) {
    if (!claiming) claimPending(pending);
    return false;
  }
  const play = !pending.shared || claim.play;
  clearClaim();
  // Mark seen and remove pending BEFORE starting playback so reload / another
  // tab never replays the same reset.
  markSeenId(pending.id);
  safeRemove(PENDING_STORAGE_KEY);
  if (!play) return false;
  playEarlyResetCelebration(pending);
  return true;
}

function isHigherPriorityCelebration(candidate, existing) {
  if (!existing) return true;
  const candWeekly = isWeeklyLabel(candidate.windowLabel) ? 1 : 0;
  const existWeekly = isWeeklyLabel(existing.windowLabel) ? 1 : 0;
  if (candWeekly !== existWeekly) return candWeekly > existWeekly;
  return (candidate.earlyByMs || 0) > (existing.earlyByMs || 0);
}

function isEditableTarget(target) {
  if (!target || typeof target !== 'object') return false;
  const tag = String(target.localName || target.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"], orc-input, orc-textarea, orc-combobox'));
}

export function observeUsageWindows(
  providers,
  { excludedKeys = new Set(), providerName, signInOf, nowMs = Date.now() } = {},
) {
  const prevBaselines = safeReadJson(BASELINES_STORAGE_KEY, {});
  const { nextBaselines, celebration, exhausted } = detectEarlyReset(prevBaselines, providers, nowMs, {
    excludedKeys,
    nameOf: providerName,
    signInOf,
  });
  safeWriteJson(BASELINES_STORAGE_KEY, nextBaselines);
  if (celebration && !readSeenIds().includes(celebration.id)) {
    const existing = safeReadJson(PENDING_STORAGE_KEY, null);
    const keepExisting = isValidPending(existing, nowMs)
      && !readSeenIds().includes(existing.id)
      && !isHigherPriorityCelebration(celebration, existing);
    if (!keepExisting) {
      safeWriteJson(PENDING_STORAGE_KEY, celebration);
    }
  }
  tryPlayPendingEarlyReset(nowMs);
  return exhausted;
}

export function startEarlyResetWatcher() {
  if (watcherStarted || typeof document === 'undefined' || typeof window === 'undefined') return;
  watcherStarted = true;
  const check = () => { tryPlayPendingEarlyReset(); };
  document.addEventListener('visibilitychange', check);
  window.addEventListener('focus', check);
  window.addEventListener('pageshow', check);
  window.addEventListener('pointerdown', () => {
    setTimeout(check, 0);
  }, { passive: true });
  window.addEventListener('keydown', event => {
    if (isEditableTarget(event.target)) return;
    check();
  });
  window.addEventListener('storage', event => {
    if (event.key === PENDING_STORAGE_KEY || event.key === SEEN_STORAGE_KEY) check();
  });
  check();
}

// ---- Pixel-art Swamp Orc mascot, fists, lightning bolt & fireworks ----
// Swamp palette pixel-art sprite colors matching DESIGN.md.
const INK = {
  X: '#16181b', W: '#eceeec', S: '#a8b0aa', D: '#29312c',
  g: '#53743a', G: '#9dc76b', L: '#cbd1cc', T: '#256f72',
  b: '#9a5a25', o: '#e69257', Y: '#d5b05c', r: '#b83f50', R: '#e87878',
  P: '#b497d6', C: '#77b8b1', A: '#78a9c2',
};

const ORC_ROWS = [
  '.............XXXXXXXXXXXXX.............',
  '...........XXLLLLLLGGGGGGGXX...........',
  '.........XXLLGGGGGGGGGGGGGGgXX.........',
  '........XLLGGGGGGGGGGGGGGGGGggX........',
  'XXX....XLLGGGGGGGGGGGGGGGGGGGggX....XXX',
  'XLLXXX.XLGGGGGGGGGGGGGGGGGGGGggX.XXXGGX',
  '.XLGGGXXGGGXXXGGGGGGGGGGGXXXGggXXGGGgX.',
  '.XGGgggXGGGXXXXXGGGGGGGXXXXXGggXgggggX.',
  '..XGgDDXGGGggXXXXXGGGXXXXXggGggXDDggX..',
  '..XGgDgXGGGWWWWgXXGGGXXgWWWWGggXgDggX..',
  '...XGggXGGWWXXWWgGGGGGgWWXXWWGgXgggX...',
  '....XGgXGGWWXXXWGGGLGGGWXXXWWGgXggX....',
  '.....XXXGGGWXXWGGGLGGGGGWXXWGggXXX.....',
  '.....XYXGGGggggGGgGGGgGGggggGggX.......',
  '.....XoXGGoRGGGGgggggggGGGRoGggX.......',
  '......XXGGGGXGGGGGGGGGGGGGXGGggX.......',
  '.......XGGGXWXGXXXXXXXXXGXWXGggX.......',
  '.......XgGGXWWXXXXXXXXXXXWWXGggX.......',
  '........XgGXWWSXXXXXXXXXSWWXggX........',
  '........XggXWSXrrRRRRRrrXSWXggX........',
  '.........XggXXgXRRRRRRRXgXXggX.........',
  '..........XgggGGXXXXXXXGGgggX..........',
  '...........XXgggGGGGGGGgggXX...........',
  '.............XXgggggggggXX.............',
  '...............XXXXXXXXX...............',
];

const FIST_ROWS = [
  '..XXXXXX...',
  '.XLLGGGGX..',
  'XLGGgGgGGX.',
  'XGGGgGgGgX.',
  'XggggggXXgX',
  'XGGGGGXGGgX',
  '.XGGGGgggX.',
  '..XgggggX..',
  '..XYYYYoX..',
  '..XbbbbbbX.',
  '...XXXXXX..',
];

const BOLT_ROWS = [
  '.....XXXX',
  '....XWWYX',
  '...XWWYYX',
  '..XWWYYX.',
  '.XWWYYXX.',
  'XWWYYYYYX',
  'XYYYYYYoX',
  '.XXXXYYoX',
  '....XYYoX',
  '...XYYoX.',
  '..XYYoX..',
  '.XYYoX...',
  '.XooX....',
  '..XX.....',
];

const CONFETTI_COLORS = [INK.G, INK.Y, INK.R, INK.C, INK.P, INK.o, INK.A];

const spriteCache = new Map();
function bakeSprite(key, rows) {
  if (spriteCache.has(key)) return spriteCache.get(key);
  const tile = document.createElement('canvas');
  tile.width = rows[0].length;
  tile.height = rows.length;
  const pen = tile.getContext('2d');
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y];
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.') continue;
      pen.fillStyle = INK[ch];
      pen.fillRect(x, y, 1, 1);
    }
  }
  spriteCache.set(key, tile);
  return tile;
}

function drawSparkle(ctx, x, y, size, color) {
  if (size <= 0.25) return;
  const s = Math.round(size);
  const rx = Math.round(x);
  const ry = Math.round(y);
  ctx.fillStyle = color;
  ctx.fillRect(rx - s, ry, s * 2 + 1, 1);
  ctx.fillRect(rx, ry - s, 1, s * 2 + 1);
  if (s >= 2) ctx.fillRect(rx - 1, ry - 1, 3, 3);
}

// Deterministic pseudo-random generator for repeatable peak-frame & confetti layout.
function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

// 8 staggered radial pixel firework bursts framing the center cluster.
const BURST_SPECS = [
  // First wave (active & crisp at freezeAt = 1.6)
  { fx: 0.19, fy: 0.28, start: 1.05, life: 1.35, radius: 18, spokes: 16, color: INK.Y, phase: 0.15 },
  { fx: 0.83, fy: 0.27, start: 1.02, life: 1.35, radius: 19, spokes: 16, color: INK.G, phase: 0.4 },
  { fx: 0.15, fy: 0.67, start: 1.12, life: 1.3, radius: 14, spokes: 16, color: INK.C, phase: 0.8 },
  { fx: 0.86, fy: 0.64, start: 1.1, life: 1.35, radius: 16, spokes: 16, color: INK.P, phase: 0.2 },
  { fx: 0.31, fy: 0.16, start: 1.16, life: 1.25, radius: 12, spokes: 16, color: INK.o, phase: 0.6 },
  { fx: 0.72, fy: 0.17, start: 1.14, life: 1.25, radius: 12, spokes: 16, color: INK.A, phase: 1.05 },
  // Second celebratory wave (keeps the 4.5s show sparkling)
  { fx: 0.24, fy: 0.44, start: 2.05, life: 1.35, radius: 16, spokes: 16, color: INK.R, phase: 0.35 },
  { fx: 0.78, fy: 0.46, start: 2.25, life: 1.35, radius: 17, spokes: 16, color: INK.Y, phase: 0.75 },
  { fx: 0.16, fy: 0.22, start: 2.65, life: 1.35, radius: 18, spokes: 16, color: INK.G, phase: 1.1 },
  { fx: 0.84, fy: 0.25, start: 2.85, life: 1.35, radius: 17, spokes: 16, color: INK.C, phase: 0.5 },
];

function createConfetti(count = 44) {
  const rand = seeded(20261227);
  return Array.from({ length: count }, (_, i) => {
    const lane = i % 2 === 0 ? 0.06 + rand() * 0.32 : 0.62 + rand() * 0.32;
    const isBand = i >= count - 10;
    return {
      fx: isBand ? 0.14 + rand() * 0.72 : lane,
      fy0: isBand ? (i % 2 === 0 ? 0.12 + rand() * 0.16 : 0.74 + rand() * 0.14) : 0.08 + rand() * 0.82,
      driftX: (rand() - 0.5) * 6,
      fallY: 6 + rand() * 14,
      color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      spin: 2.2 + rand() * 4.5,
      phase: rand() * Math.PI * 2,
      delay: rand() * 0.55,
      w: rand() > 0.5 ? 2 : 1.5,
      h: 1,
    };
  });
}

const LIGHT_BURST_COLORS = {
  [INK.Y]: '#8a6a2f',
  [INK.G]: '#53743a',
  [INK.C]: '#256f72',
  [INK.P]: '#76518f',
  [INK.o]: '#9a5a25',
  [INK.A]: '#2d6983',
  [INK.R]: '#b83f50',
};

function isLightTheme() {
  if (typeof document === 'undefined') return false;
  const attr = document.documentElement?.dataset?.theme;
  if (attr === 'light') return true;
  if (attr === 'dark') return false;
  if (typeof matchMedia === 'function') {
    return Boolean(matchMedia('(prefers-color-scheme: light)').matches);
  }
  return false;
}

function drawFireworks(ctx, t, vw, vh, pxSize, lightMode = false) {
  for (const b of BURST_SPECS) {
    const age = t - b.start;
    if (age < 0 || age > b.life) continue;
    const progress = age / b.life;
    const cx = Math.round((vw * b.fx) / pxSize);
    const cy = Math.round((vh * b.fy) / pxSize);
    const maxR = b.radius * (1 - Math.exp(-3.4 * age));
    const gravity = 4.2 * age * age;
    const fade = 1 - range(progress, 0.58, 1);
    const burstColor = lightMode ? (LIGHT_BURST_COLORS[b.color] || b.color) : b.color;
    const tipColor = lightMode ? INK.X : INK.W;

    for (let j = 0; j < b.spokes; j++) {
      const angle = (j * Math.PI * 2) / b.spokes + b.phase;
      const spokeR = j % 2 === 0 ? maxR : maxR * 0.68;
      // Tip (high-contrast spark) + 2 colored gravity trail pixels.
      for (let k = 0; k < 3; k++) {
        const r = spokeR * (1 - k * 0.16);
        const sx = Math.round(cx + Math.cos(angle) * r);
        const sy = Math.round(cy + Math.sin(angle) * r + gravity * (1 - k * 0.18));
        const alpha = (k === 0 ? (lightMode ? 0.85 : 0.96) : k === 1 ? 0.78 : 0.48) * fade;
        if (alpha <= 0.03) continue;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = k === 0 ? tipColor : burstColor;
        ctx.fillRect(sx, sy, 1, 1);
      }
    }
  }
  ctx.globalAlpha = 1;
}

function drawConfetti(ctx, t, confetti, vw, vh, pxSize, staticMode, lightMode = false) {
  const unitW = vw / pxSize;
  const unitH = vh / pxSize;
  for (const c of confetti) {
    const age = staticMode ? 0.8 : t - c.delay;
    if (age < 0) continue;
    const alpha = staticMode ? 0.88 : Math.min(range(age, 0, 0.25), 1 - range(t, 4.0, 4.48)) * 0.88;
    if (alpha <= 0.03) continue;
    const x = Math.round(c.fx * unitW + (staticMode ? 0 : Math.sin(age * c.spin + c.phase) * 2.2 + c.driftX * age * 0.25));
    const y = Math.round(c.fy0 * unitH + (staticMode ? 0 : (age - 0.8) * c.fallY * 0.35));
    const spinScale = staticMode ? 1 : 0.45 + 0.55 * Math.abs(Math.cos(age * c.spin + c.phase));
    const rw = Math.max(1, Math.round(c.w * spinScale));
    ctx.globalAlpha = alpha;
    ctx.fillStyle = lightMode ? (LIGHT_BURST_COLORS[c.color] || c.color) : c.color;
    ctx.fillRect(x, y, rw, c.h);
  }
  ctx.globalAlpha = 1;
}

function drawMascotCluster(ctx, t, anchorX, anchorY, staticMode, lightMode = false) {
  const orc = bakeSprite('orc', ORC_ROWS);
  const fist = bakeSprite('fist', FIST_ROWS);
  const bolt = bakeSprite('bolt', BOLT_ROWS);
  const sparkColor = lightMode ? INK.Y : INK.W;

  // Entrance & exit curves (at peak freezeAt = 1.6, Orc is centered and beaming).
  const enter = staticMode ? 0 : Math.pow(1 - range(t, 0, 0.36), 2);
  const exit = staticMode ? 0 : Math.pow(range(t, 4.05, 4.5), 2);
  const hop = staticMode ? 0 : (bounce(t, 0.36, 0.34) + bounce(t, 1.85, 0.38) + bounce(t, 3.05, 0.34));
  const yOffset = (enter + exit) * 44 - hop * 3.5;

  const baseX = Math.round(anchorX);
  const baseY = Math.round(anchorY + yOffset);

  // Orc head (39x25) centered horizontally around baseX, vertically around baseY.
  const headX = baseX - 19;
  const headY = baseY - 12;
  ctx.drawImage(orc, headX, headY);

  // Mid-scene cheeky wink + sparkle (live playback only so peak frame matches mockup).
  if (!staticMode && t > 1.92 && t < 2.28) {
    ctx.fillStyle = INK.G;
    ctx.fillRect(headX + 24, headY + 9, 6, 5);
    ctx.fillStyle = INK.X;
    ctx.fillRect(headX + 25, headY + 11, 4, 1);
    ctx.fillRect(headX + 24, headY + 12, 1, 1);
    ctx.fillRect(headX + 29, headY + 12, 1, 1);
    drawSparkle(ctx, headX + 37, headY + 2, 3.5 * bounce(t, 1.88, 0.44), sparkColor);
  }

  // Twin pixel-art raised fists (mirrored left & right) pumping energetically beside Orc.
  const pumpLeft = staticMode ? 0 : Math.sin(t * 10.5) * 1.6 - hop * 1.5;
  const pumpRight = staticMode ? 0 : -Math.sin(t * 10.5) * 1.6 - hop * 1.5;
  // Left fist (mirrored so thumb/knuckles face inward like mockup)
  ctx.save();
  ctx.translate(headX - 3, Math.round(headY + 4 + pumpLeft));
  ctx.scale(-1, 1);
  ctx.drawImage(fist, 0, 0);
  ctx.restore();
  // Right fist (native orientation)
  ctx.drawImage(fist, headX + 39 + 3, Math.round(headY + 4 + pumpRight));

  // Golden pixel-art lightning bolt popping above Orc's head.
  const boltDrop = staticMode ? 1 : easeOutBack(range(t, 0.24, 0.62));
  const boltTargetY = headY - 11;
  const boltY = Math.round(boltTargetY - (1 - boltDrop) * 28 + (staticMode ? 0 : Math.sin(t * 6) * 0.7));
  ctx.save();
  ctx.globalAlpha = staticMode ? 1 : range(t, 0.2, 0.36);
  ctx.drawImage(bolt, baseX - 4, boltY);
  ctx.restore();

  // Bright sparkle beside the bolt.
  const sparkSize = staticMode ? 2 : 2.8 * (0.45 + 0.55 * Math.sin(t * 8));
  if (staticMode || t > 0.45) {
    drawSparkle(ctx, baseX + 8, boltY + 4, sparkSize, sparkColor);
  }
}

function ensureOverlayStyles() {
  if (typeof document === 'undefined' || document.getElementById(OVERLAY_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = OVERLAY_STYLE_ID;
  style.textContent = `
.orc-early-reset-overlay {
  position: fixed;
  inset: 0;
  z-index: ${OVERLAY_Z_INDEX};
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 24px 16px;
  cursor: var(--orc-cursor-pointer, pointer);
  user-select: none;
  -webkit-user-select: none;
  opacity: 1;
  background:
    radial-gradient(ellipse at 50% 42%, color-mix(in srgb, var(--green) 16%, transparent) 0%, transparent 46%),
    color-mix(in srgb, var(--panel) 90%, transparent);
}
.orc-early-reset-canvas {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  display: block;
}
.orc-early-reset-center {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  max-width: min(760px, 100%);
  padding-bottom: 18px;
  pointer-events: none;
}
.orc-early-reset-sprite-slot {
  width: 340px;
  max-width: 100%;
  height: clamp(148px, 24vh, 198px);
  margin-bottom: 10px;
  flex: none;
}
.orc-early-reset-title {
  margin: 0;
  font-family: var(--orc-font-sans, "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
  font-size: clamp(32px, 5vw, 48px);
  font-weight: 700;
  line-height: 1.05;
  letter-spacing: -0.03em;
  color: var(--yellow-text, var(--yellow));
  text-shadow: 0 4px 0 color-mix(in srgb, var(--orange) 36%, var(--panel));
}
:root[data-theme="light"] .orc-early-reset-title {
  text-shadow: 0 3px 0 color-mix(in srgb, var(--border) 62%, transparent);
}
@media (prefers-color-scheme: light) {
  :root:not([data-theme="dark"]) .orc-early-reset-title {
    text-shadow: 0 3px 0 color-mix(in srgb, var(--border) 62%, transparent);
  }
}
.orc-early-reset-hud {
  position: relative;
  margin-top: 20px;
  display: inline-flex;
  align-items: center;
  gap: 16px;
  padding: 12px 20px;
  border-radius: 10px;
  background: var(--panel);
  border: 1px solid color-mix(in srgb, var(--green) 50%, var(--border));
  font-family: var(--orc-font-mono, "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  max-width: 100%;
}
/* Draw blurred shadow on ::before so WebKit keeps the rounded corners sharp while animating transform. */
.orc-early-reset-hud::before {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: inherit;
  box-shadow: var(--float-shadow);
  pointer-events: none;
  z-index: -1;
}
.orc-early-reset-account {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  text-align: left;
  min-width: 0;
}
.orc-early-reset-name {
  font-size: 13px;
  font-weight: 700;
  color: var(--heading);
  line-height: 1.35;
}
.orc-early-reset-early {
  font-size: 12px;
  color: var(--yellow-text, var(--yellow));
  line-height: 1.4;
  white-space: nowrap;
}
.orc-early-reset-divider {
  width: 1px;
  height: 30px;
  background: var(--border);
  flex: none;
}
.orc-early-reset-meter {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
}
.orc-early-reset-bar {
  display: inline-flex;
  gap: 3px;
  padding: 4px;
  border-radius: 6px;
  background: var(--code);
  border: 1px solid color-mix(in srgb, var(--green) 55%, var(--border));
}
.orc-early-reset-cell {
  width: 11px;
  height: 16px;
  border-radius: 0;
  background: color-mix(in srgb, var(--border) 55%, transparent);
  opacity: 0.45;
}
.orc-early-reset-cell.is-filled {
  background: var(--green);
  opacity: 1;
}
.orc-early-reset-pct {
  font-size: 16px;
  font-weight: 700;
  color: var(--green-text, var(--green));
  font-variant-numeric: tabular-nums;
}
.orc-early-reset-was {
  font-size: 12px;
  color: var(--muted-strong);
  font-variant-numeric: tabular-nums;
}
.orc-early-reset-cue {
  position: fixed;
  bottom: 28px;
  left: 0;
  right: 0;
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  font-family: var(--orc-font-sans, "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
  font-size: 12.5px;
  color: var(--muted-strong);
  pointer-events: none;
}
.orc-early-reset-cue kbd {
  display: inline-block;
  padding: 2px 6px;
  border-radius: 4px;
  background: var(--accent-soft);
  border: 1px solid var(--border);
  font-family: var(--orc-font-mono, "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  font-size: 11px;
  color: var(--heading);
}
@media (max-width: 600px) {
  .orc-early-reset-hud {
    flex-direction: column;
    align-items: stretch;
    gap: 12px;
    padding: 12px 16px;
  }
  .orc-early-reset-early {
    white-space: normal;
  }
  .orc-early-reset-divider {
    width: auto;
    height: 1px;
  }
  .orc-early-reset-meter {
    justify-content: space-between;
  }
}
`;
  document.head.append(style);
}

function buildOverlayDom(info) {
  const accountTitle = `${info.accountName || 'Usage'} ${info.windowLabel || 'Weekly'}`.trim();
  const earlyDur = formatEarlyDuration(info.earlyByMs);
  const predicted = formatPredictedDate(info.predictedResetsAt);
  const subline = predicted ? `${earlyDur} early · predicted ${predicted}` : `${earlyDur} early`;
  const prevPct = Math.round(clamp(Number(info.prevRemaining) || 0, 0, 100));
  const nextPct = Math.round(clamp(Number(info.nextRemaining ?? 100), 0, 100));
  const ariaLabel = `Bonus reset: ${accountTitle} reset to ${nextPct}% (was ${prevPct}%), ${subline}. Click anywhere or press Escape to dismiss.`;

  const overlay = document.createElement('div');
  overlay.className = 'orc-early-reset-overlay';
  overlay.setAttribute('role', 'region');
  overlay.setAttribute('aria-label', ariaLabel);
  overlay.tabIndex = -1;

  const canvas = document.createElement('canvas');
  canvas.className = 'orc-early-reset-canvas';
  canvas.setAttribute('aria-hidden', 'true');

  const center = document.createElement('div');
  center.className = 'orc-early-reset-center';

  const spriteSlot = document.createElement('div');
  spriteSlot.className = 'orc-early-reset-sprite-slot';
  spriteSlot.setAttribute('aria-hidden', 'true');

  const title = document.createElement('h2');
  title.className = 'orc-early-reset-title';
  title.textContent = 'BONUS RESET!';

  const hud = document.createElement('div');
  hud.className = 'orc-early-reset-hud';

  const acct = document.createElement('div');
  acct.className = 'orc-early-reset-account';
  const nameEl = document.createElement('span');
  nameEl.className = 'orc-early-reset-name';
  nameEl.textContent = accountTitle;
  const earlyEl = document.createElement('span');
  earlyEl.className = 'orc-early-reset-early';
  earlyEl.textContent = subline;
  acct.append(nameEl, earlyEl);

  const divider = document.createElement('span');
  divider.className = 'orc-early-reset-divider';
  divider.setAttribute('aria-hidden', 'true');

  const meter = document.createElement('div');
  meter.className = 'orc-early-reset-meter';

  const bar = document.createElement('span');
  bar.className = 'orc-early-reset-bar';
  bar.setAttribute('aria-hidden', 'true');
  const cells = [];
  for (let i = 0; i < 10; i++) {
    const cell = document.createElement('span');
    cell.className = 'orc-early-reset-cell';
    bar.append(cell);
    cells.push(cell);
  }

  const pctEl = document.createElement('span');
  pctEl.className = 'orc-early-reset-pct';
  pctEl.textContent = `${nextPct}%`;

  const wasEl = document.createElement('span');
  wasEl.className = 'orc-early-reset-was';
  wasEl.textContent = `(was ${prevPct}%)`;

  meter.append(bar, pctEl, wasEl);
  hud.append(acct, divider, meter);
  center.append(spriteSlot, title, hud);

  const cue = document.createElement('div');
  cue.className = 'orc-early-reset-cue';
  cue.setAttribute('aria-hidden', 'true');
  cue.innerHTML = '<span>Click anywhere or press <kbd>Esc</kbd> to dismiss</span>';

  overlay.append(canvas, center, cue);
  return {
    overlay, canvas, spriteSlot, title, hud, cue, cells, pctEl,
    prevPct, nextPct, announceText: `${accountTitle} reset to ${nextPct}% (was ${prevPct}%), ${subline}.`,
  };
}

/**
 * Plays the fullscreen early usage reset celebration.
 * Options:
 * - `force`: bypass reduced-motion check for explicit previews (e.g. Gallery Play)
 * - `freezeAt`: seconds (e.g. 1.6) to render and hold a deterministic frame
 */
export function playEarlyResetCelebration(info = SAMPLE_EARLY_RESET, { force = false, freezeAt = null } = {}) {
  const data = info || SAMPLE_EARLY_RESET;
  let resolveShown, resolveFinished;
  const shown = new Promise(resolve => { resolveShown = resolve; });
  const finished = new Promise(resolve => { resolveFinished = resolve; });
  const noop = { shown, finished, cancel() { resolveShown(); resolveFinished(); } };

  if (typeof document === 'undefined' || !document.body) {
    resolveShown();
    resolveFinished();
    return noop;
  }

  const reduced = !force && isReducedMotion();
  const frozen = Number.isFinite(freezeAt);
  if (!force && !frozen && document.hidden) {
    resolveShown();
    resolveFinished();
    return noop;
  }
  ensureOverlayStyles();

  const dom = buildOverlayDom(data);
  const { overlay, canvas, spriteSlot, title, hud, cue, cells, pctEl, prevPct, nextPct } = dom;
  const events = new AbortController();
  const signal = events.signal;
  const previousFocus = document.activeElement;
  const mountedAt = performance.now();
  let pointerDownOnOverlay = false;
  let lastShownPct = -1;
  let frame = 0;
  let autoTimer = 0;
  let closed = false;
  const confetti = createConfetti(44);

  function cancel() {
    if (closed) return;
    closed = true;
    if (frame) cancelAnimationFrame(frame);
    if (autoTimer) clearTimeout(autoTimer);
    events.abort();
    const restoreFocus = overlay.contains(document.activeElement);
    overlay.remove();
    if (restoreFocus && previousFocus?.isConnected && typeof previousFocus.focus === 'function') {
      previousFocus.focus({ preventScroll: true });
    }
    releaseScene(finished);
    resolveShown();
    resolveFinished();
  }

  const scene = { cancel, finished, shown };
  claimScene(scene);
  document.body.append(overlay);
  if (!frozen) overlay.focus({ preventScroll: true });
  announce(dom.announceText);
  resolveShown();

  let vw = 0;
  let vh = 0;
  let pxSize = 5;
  let anchorX = 0;
  let anchorY = 0;
  let ctx = null;

  function measure() {
    const rect = overlay.getBoundingClientRect();
    vw = Math.max(1, Math.round(rect.width || window.innerWidth));
    vh = Math.max(1, Math.round(rect.height || window.innerHeight));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(vw * dpr);
    canvas.height = Math.round(vh * dpr);
    ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;
    }
    const slotRect = spriteSlot.getBoundingClientRect();
    pxSize = Math.max(2, Math.min(6, Math.floor(Math.min(slotRect.height / 38, (vw - 24) / 72))));
    anchorX = (slotRect.left + slotRect.width / 2) / pxSize;
    // Leave headroom for the lightning bolt right above Orc's head.
    anchorY = (slotRect.top + slotRect.height * 0.62) / pxSize;
  }

  function paintMeter(shownPct) {
    if (shownPct === lastShownPct) return;
    lastShownPct = shownPct;
    const filledCells = Math.round(shownPct / 10);
    cells.forEach((cell, idx) => cell.classList.toggle('is-filled', idx < filledCells));
    pctEl.textContent = `${shownPct}%`;
  }

  function applyHudState(t, staticMode) {
    if (staticMode) {
      overlay.style.opacity = '1';
      title.style.opacity = '1';
      title.style.transform = 'none';
      hud.style.opacity = '1';
      hud.style.transform = 'none';
      cue.style.opacity = '1';
      paintMeter(nextPct);
      return;
    }

    const fadeIn = range(t, 0, 0.22);
    const fadeOut = 1 - range(t, 4.05, DURATION_S);
    overlay.style.opacity = String(Math.min(fadeIn, fadeOut));

    const titlePop = easeOutBack(range(t, 0.22, 0.56));
    title.style.opacity = String(range(t, 0.2, 0.42));
    title.style.transform = `scale(${0.86 + 0.14 * titlePop})`;

    const hudIn = range(t, 0.42, 0.72);
    const hudEase = 1 - Math.pow(1 - hudIn, 3);
    hud.style.opacity = String(hudIn);
    hud.style.transform = `translateY(${(1 - hudEase) * 14}px)`;

    cue.style.opacity = String(range(t, 0.65, 1.0));

    const fillProgress = range(t, 0.52, 1.28);
    const shownPct = Math.round(prevPct + (nextPct - prevPct) * (1 - Math.pow(1 - fillProgress, 2)));
    paintMeter(shownPct);
  }

  function renderFrame(t, staticMode) {
    applyHudState(t, staticMode);
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, vw, vh);
    ctx.save();
    ctx.scale(pxSize, pxSize);
    ctx.imageSmoothingEnabled = false;
    const lightMode = isLightTheme();
    if (!reduced) {
      drawFireworks(ctx, t, vw, vh, pxSize, lightMode);
      drawConfetti(ctx, t, confetti, vw, vh, pxSize, staticMode, lightMode);
    }
    drawMascotCluster(ctx, t, anchorX, anchorY, staticMode, lightMode);
    ctx.restore();
  }

  measure();

  if (frozen || reduced) {
    const t = frozen ? clamp(freezeAt, 0, DURATION_S) : PEAK_FREEZE_S;
    renderFrame(t, true);
    if (!frozen) {
      autoTimer = setTimeout(cancel, DURATION_S * 1000);
    }
  } else {
    const start = performance.now();
    const tick = now => {
      if (closed) return;
      const t = (now - start) / 1000;
      if (t >= DURATION_S) return cancel();
      renderFrame(t, false);
      frame = requestAnimationFrame(tick);
    };
    renderFrame(0, false);
    frame = requestAnimationFrame(tick);
  }

  // Require pointerdown to begin on the mounted overlay (or past the click-to-focus
  // grace window) so clicking an unfocused Orc window never cancels the celebration
  // on mouseup.
  overlay.addEventListener('pointerdown', () => {
    if (frozen || performance.now() - mountedAt >= 200) pointerDownOnOverlay = true;
  }, { signal });
  overlay.addEventListener('click', event => {
    if (frozen || pointerDownOnOverlay || (event.detail === 0 && performance.now() - mountedAt >= 200)) {
      cancel();
    }
    pointerDownOnOverlay = false;
  }, { signal });
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      cancel();
    }
  }, { capture: true, signal });
  window.addEventListener('pagehide', cancel, { signal });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cancel();
  }, { signal });
  window.addEventListener('resize', () => {
    measure();
    if (frozen || reduced) renderFrame(frozen ? clamp(freezeAt, 0, DURATION_S) : PEAK_FREEZE_S, true);
  }, { signal });

  return scene;
}

/**
 * Draws a crisp static pixel-art preview of the Arcade Orc Jackpot mascot
 * inside the Animations Gallery card stage.
 */
export function renderEarlyResetPreview(canvas) {
  if (!canvas || typeof canvas.getContext !== 'function') return;
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(240, Math.round(rect.width || canvas.clientWidth || 340));
  const height = Math.max(120, Math.round(rect.height || canvas.clientHeight || 172));
  const dpr = Math.min(2, (typeof devicePixelRatio !== 'undefined' && devicePixelRatio) || 1);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = false;

  const pxSize = Math.max(2, Math.min(4, Math.floor(height / 42)));
  ctx.save();
  ctx.scale(pxSize, pxSize);
  const miniConfetti = createConfetti(16);
  const lightMode = isLightTheme();
  drawFireworks(ctx, PEAK_FREEZE_S, width, height, pxSize, lightMode);
  drawConfetti(ctx, PEAK_FREEZE_S, miniConfetti, width, height, pxSize, true, lightMode);
  drawMascotCluster(ctx, PEAK_FREEZE_S, width / (2 * pxSize), (height * 0.62) / pxSize, true, lightMode);
  ctx.restore();
}
