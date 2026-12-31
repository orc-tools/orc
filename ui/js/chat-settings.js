// Settings a chat changed (ui/chat_settings.py), followed by every open page.
// A run's Chat changes a setting the user plainly asked for; the host bumps a
// revision, and this page polls it. On a new revision it applies the browser
// settings the host holds (animations, send-offs), pulls the host theme and
// re-reads config.json. A flip of one of those browser settings in this page's
// own Settings goes up to the host, so every other browser and device follows
// it too.

import { applyUiConfig } from './panel-navigation.js';
import { afterFirstPaint, esc } from './core.js';
import { fetchConfigData } from './config-data.js';
import { isStyleLoaded } from './lazy-css.js';
import { pullHostTheme } from './host-theme.js';
import { animationsOff, onReducedMotionChange, setAnimationsOff } from './motion.js';
import { HOME_PREF_SPECS, homePref, onHomePrefsChange, setHomePref } from './home-prefs.js';
import { onSendOffsChange, sendOffsEnabled, setSendOffsEnabled } from './send-offs-state.js';
import { liveEventsConnected, onLiveEvent } from './live-events.js';

const POLL_MS = 4000;
const POLL_SSE_MS = 30000;
const BROWSER = {
  animations: { read: () => !animationsOff(), write: on => setAnimationsOff(!on), fallback: () => window.ORC_HOST_ANIMATIONS_OFF !== true },
  sendOffs: { read: sendOffsEnabled, write: setSendOffsEnabled, fallback: () => false },
  ...Object.fromEntries(Object.entries(HOME_PREF_SPECS).map(([key, spec]) => [
    key,
    { read: () => homePref(key), write: on => setHomePref(key, on), fallback: () => spec.defaultValue },
  ])),
};

let rev = null;
let following = false;
let polling = false;
let lastEtag = null;
let settingsPushedByServer = false;
let lastPollAt = 0;
const sent = {};

function followPrefs(prefs) {
  following = true;
  try {
    for (const [key, setting] of Object.entries(BROWSER)) {
      if (typeof prefs[key] !== 'boolean') continue;
      sent[key] = prefs[key];
      if (setting.read() !== prefs[key]) setting.write(prefs[key]);
    }
  } finally {
    following = false;
  }
}

async function followConfig() {
  const data = await fetchConfigData({ fresh: true });
  applyUiConfig(data.config);
  // The usage rows stay hidden until provider-usage.css has loaded, so they
  // never draw unstyled; startProviderUsage shows them once it has.
  const panel = document.getElementById('sidebar-usage');
  if (panel) panel.hidden = globalThis.ORC_SHOW_USAGE === false || !isStyleLoaded('/provider-usage.css');
}

// Applies whatever moved since the last revision this page saw. The first
// answer only records the revision, since index.html already painted from the
// host, and hands the host this browser's own choice of any setting it does
// not hold yet, as host-theme.js does with the theme: a browser left at the
// default sends nothing, so it cannot overwrite another's choice.
export function followChatSettings(state) {
  if (!state || typeof state.rev !== 'number') return;
  const first = rev === null;
  const moved = rev !== state.rev;
  const prefs = state.prefs || {};
  rev = state.rev;
  followPrefs(prefs);
  if (first) {
    for (const [key, setting] of Object.entries(BROWSER)) {
      if (typeof prefs[key] === 'boolean' || setting.read() === setting.fallback()) continue;
      delete sent[key];
      pushLocal(key);
    }
  }
  if (first || !moved) return;
  pullHostTheme();
  followConfig().catch(() => {});
}

async function poll({ force = false } = {}) {
  if (polling || (document.hidden && !force)) return;
  polling = true;
  lastPollAt = Date.now();
  try {
    const headers = (!force && lastEtag) ? { 'If-None-Match': lastEtag } : undefined;
    const res = await fetch('/api/chat-settings/state', { cache: 'no-store', ...(headers ? { headers } : {}) });
    if (res.status === 304) return;
    if (res.ok) {
      const etag = res.headers?.get?.('ETag') || null;
      if (etag) lastEtag = etag;
      settingsPushedByServer = res.headers?.get?.('X-Orc-Live-Events') === '1';
      followChatSettings(await res.json());
    }
  } catch {
    // Unreachable host: keep what is on screen until the next poll.
  } finally {
    polling = false;
  }
}

function pushLocal(key) {
  if (following || rev === null) return;
  const value = BROWSER[key].read();
  if (sent[key] === value) return;
  sent[key] = value;
  lastEtag = null;
  fetch('/api/chat-settings/prefs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ [key]: value }),
  }).then(res => res.ok ? res.json() : null).then(state => { if (state) rev = state.rev; }).catch(() => {});
}

// Puts back the value a chat's change replaced. Answers the change, or throws
// the host's reason.
export async function undoSettingChange(id) {
  const res = await fetch('/api/chat-settings/undo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(body.error || 'Could not undo that change.'), { status: res.status });
  lastEtag = null;
  poll({ force: true });
  return body.change;
}

export function startChatSettings() {
  if (!['default', 'demo'].includes(window.ORC_INSTANCE?.kind)) return;
  for (const key of Object.keys(BROWSER)) sent[key] = BROWSER[key].read();
  onReducedMotionChange(() => pushLocal('animations'));
  onSendOffsChange(() => pushLocal('sendOffs'));
  onHomePrefsChange(key => { if (key && key in BROWSER) pushLocal(key); });
  onLiveEvent('chat-settings', () => poll({ force: true }));
  if (typeof afterFirstPaint === 'function') afterFirstPaint(() => poll());
  else poll();
  setInterval(() => {
    if (document.hidden) return;
    const interval = liveEventsConnected() && settingsPushedByServer ? POLL_SSE_MS : POLL_MS;
    if (Date.now() - lastPollAt < interval) return;
    poll();
  }, POLL_MS);
  window.addEventListener('focus', () => poll());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
}

export function deployOfferText(offer) {
  return `Earlier merges may still be unpublished. Deploy <bdi>${esc(offer.branch)}@${esc(offer.commit.slice(0, 7))}</bdi> now? Skipping keeps future deploys on.`;
}

export async function decideDeployOffer(offer, button) {
  const buttons = button.parentElement.querySelectorAll('button, orc-button');
  buttons.forEach(el => { el.disabled = true; });
  try {
    const res = await fetch('/api/deploy-offer', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project: offer.project, token: offer.token, decision: button.dataset.decision }),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || 'Could not save the deployment choice.');
    if (body.runId) location.hash = encodeURIComponent(body.runId);
  } catch (error) {
    buttons.forEach(el => { el.disabled = false; });
    throw error;
  }
}
