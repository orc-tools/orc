// orc-ui: this laptop's desktop install (/api/desktop-update). A pending,
// blocked or failed install joins the sidebar's top-left warning; a current
// one shows nothing. A public install also hears of a newer release on
// GitHub here. rail-about.js tells the reader, with a badge on the Orc icon.

import { esc } from './core.js';
import { cachedConfigData } from './config-data.js';
import { syncConflictOf, syncConflictText } from './sync-conflict.js';

const DESKTOP_UPDATE_POLL_MS = 15000;

// TESTABLE: desktop update model
// Only an update that is stuck warns. A pending one is Orc waiting for a
// minute nobody uses it, and installs by itself (runtime_updates.py), unless
// a window has kept focus for a whole day.
const LONG_WAIT_SECONDS = 24 * 60 * 60;
export const updateWaitedTooLong = (since, now = Date.now()) => typeof since === 'number' && now / 1000 - since >= LONG_WAIT_SECONDS;
export function desktopUpdateModel(update, now = Date.now()) {
  const state = update?.state;
  const conflict = state === 'blocked' ? syncConflictOf(update.conflict) : null;
  if (state === 'pending' && updateWaitedTooLong(update.waitingSince, now)) {
    return {
      tone: 'warn', badge: 'Waiting to install',
      todo: 'An Orc window has had focus all day, so the update is still waiting. Leave Orc alone for a minute and it installs.',
      installNow: update.canInstallNow === true,
      commits: `Installed ${String(update.installedCommit || 'none').slice(0, 12)} · Desired ${String(update.desiredCommit || 'unknown').slice(0, 12)}`,
      recovery: '', needsAction: true, busy: false, sameAsNotInstalled: true, attention: false,
      summary: "This laptop hasn't installed the latest Orc yet.",
    };
  }
  if (!['blocked', 'failed', 'refused'].includes(state)) return null;
  const refused = state === 'refused';
  const failed = state === 'failed';
  const installed = String(update.installedCommit || 'none').slice(0, 12);
  const desired = String(update.desiredCommit || 'unknown').slice(0, 12);
  return {
    tone: failed || refused ? 'bad' : 'warn',
    badge: refused ? 'Update refused' : failed ? 'Install failed' : 'Update blocked',
    todo: refused
      ? (update.reason || 'An update could not be verified and was not installed.')
      : failed
        ? `${update.reason || 'The install did not finish.'} Orc tries again by itself.`
        : conflict ? syncConflictText(conflict)
          : (update.reason || "GitHub's latest Orc could not join this computer's checkout."),
    conflict,
    commits: `Installed ${installed} · ${refused ? 'Refused' : 'Desired'} ${desired}`,
    recovery: refused ? '' : (update.recovery || ''),
    needsAction: true,
    busy: false,
    // linkWarningModel drops this row when the linked-laptop row already says the same.
    sameAsNotInstalled: !refused,
    attention: refused,
    summary: refused
      ? 'This laptop refused an unverified Orc update.'
      : failed ? "This laptop's last desktop update failed." : "This laptop can't take GitHub's latest Orc.",
  };
}

export function desktopUpdateRowHtml(row) {
  const retry = row.recovery ? `<orc-accordion label="Retry manually"><code>${esc(row.recovery)}</code></orc-accordion>` : '';
  return `<li class="orc-machine is-${row.tone}" data-desktop-update-row>
      <div class="orc-machine-head"><span class="orc-machine-name">Desktop update</span><span class="orc-machine-badge">${esc(row.badge)}</span></div>
      <p class="orc-machine-todo">${esc(row.todo)}</p>
      <p class="orc-machine-commits" translate="no">${esc(row.commits)}</p>
      ${row.installNow ? '<button type="button" class="settings-btn-inline" data-update-now>Update now</button>' : ''}
      ${row.conflict ? '<button type="button" class="settings-btn-inline" data-sync-fix="update">Fix with Orc</button>' : ''}
      ${retry}</li>`;
}
// END TESTABLE: desktop update model

// A press of Update in the About panel. The server's own answer for the
// release wins over polls that started before the press.
let release = null;
let posting = false;
let postError = '';
let installAttempt = 0;

export const releaseInstallState = () => ({ posting, error: postError });

const announceUpdate = () => window.dispatchEvent(new Event('orc-desktop-update'));

export async function installRelease() {
  if (!release?.canInstall || posting || release.install?.state === 'running') return;
  const version = release.version;
  installAttempt += 1;
  posting = true;
  postError = '';
  announceUpdate();
  try {
    const response = await fetch('/api/desktop-update/install-release', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ version }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) postError = body.error || 'Orc couldn\'t start the update.';
    else if (Object.hasOwn(body, 'release')) {
      release = body.release;
      latestUpdate = { ...latestUpdate, release };
    }
  } catch {
    postError = 'Orc couldn\'t reach its server to start the update.';
  }
  posting = false;
  announceUpdate();
  if (postError) refreshDesktopUpdate();
}

let current = null;
let latestUpdate = null;
let latestUpdateJson = '';
export const desktopUpdateStatuses = () => current ? [current] : [];
export const desktopUpdateSnapshot = () => latestUpdate;

export function setDesktopAutoUpdate(autoUpdate) {
  if (!latestUpdate) return;
  const release = latestUpdate.release;
  applyDesktopUpdate({ ...latestUpdate, autoUpdate, release: release && { ...release, auto: autoUpdate } });
}

function applyDesktopUpdate(update, { startedWhilePosting = false, attempt = installAttempt } = {}) {
  if (!update || typeof update !== 'object') return;
  const rawJson = JSON.stringify(update);
  const rawChanged = rawJson !== latestUpdateJson;
  latestUpdateJson = rawJson;
  // A poll can repeat the answer from before a press, so compare the release too.
  const releaseChanged = !startedWhilePosting && attempt === installAttempt
    && JSON.stringify(update.release ?? null) !== JSON.stringify(release);
  if (releaseChanged) {
    release = update.release ?? null;
    postError = '';
  }
  latestUpdate = { ...update, release };
  const row = desktopUpdateModel(update);
  const next = row ? { ...row, html: desktopUpdateRowHtml(row) } : null;
  const rowChanged = JSON.stringify(next) !== JSON.stringify(current);
  current = next;
  if (rowChanged || rawChanged || releaseChanged) announceUpdate();
}

// Check for updates immediately (manual button inside #rail-about).
// Returns { ok, checkError, error, status }.
export async function checkForUpdates() {
  try {
    const response = await fetch('/api/desktop-update/check', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) return { ok: false, error: body.error || "Orc couldn't check for updates." };
    applyDesktopUpdate(body);
    return { ok: true, checkError: body.checkError || '', status: body };
  } catch {
    return { ok: false, error: "Orc couldn't reach its server to check for updates." };
  }
}

// Update now, in Chat and in the sidebar's warning: install the waiting update
// without its quiet minute. Returns why it could not start, or ''.
export async function installUpdateNow() {
  try {
    const response = await fetch('/api/desktop-update/install-now', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) return body.error || "Orc couldn't start the update.";
    applyDesktopUpdate(body);
    return '';
  } catch {
    return "Orc couldn't reach its server to start the update.";
  }
}

async function refreshDesktopUpdate() {
  const attempt = installAttempt;
  const startedWhilePosting = posting;
  let update;
  try {
    const response = await fetch('/api/desktop-update', { cache: 'no-store' });
    if (!response.ok) return;
    update = await response.json();
  } catch {
    // Keep the last known state through the daemon restart that an install causes.
    return;
  }
  applyDesktopUpdate(update, { startedWhilePosting, attempt });
}

// Orc installs an update only once no window has had focus for a minute
// (runtime_updates.focus_quiet), so each window says while it has focus,
// and when it loses it. The same beat carries the run on screen and how long
// ago this window was last used, which hold a finished run's phone alert while
// someone is at the computer (event_alerts.py).
const PRESENCE_BEAT_MS = 15000;
const windowFocused = () => !document.hidden && document.hasFocus();
let lastInput = null;
let pointerAt = '';
const shownRun = hash => {
  const id = hash.slice(1).split('/')[0];
  try { return decodeURIComponent(id); } catch { return ''; }
};
function sendPresence(focused, hash = location.hash) {
  fetch('/api/presence', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ focused, run: shownRun(hash), idle: lastInput && Math.max(0, Date.now() - lastInput) / 1000 }), keepalive: true,
  }).catch(() => { /* the next beat says it again */ });
}
const presenceBeat = () => { if (windowFocused()) sendPresence(true); };
function noteInput(event) {
  if (!event.isTrusted) return;
  if (event.type === 'pointermove') {
    // WebKit also sends moves while the pointer is still, as the page changes under it.
    const at = `${event.clientX},${event.clientY}`;
    const moved = pointerAt && at !== pointerAt;
    pointerAt = at;
    if (!moved) return;
  }
  const back = lastInput === null || Date.now() - lastInput > PRESENCE_BEAT_MS;
  lastInput = Date.now();
  if (back) presenceBeat();
}
// A same-origin frame keeps its input to itself, so its owner calls this too.
export function watchInput(target, signal) {
  for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchmove']) {
    target.addEventListener(type, noteInput, { capture: true, passive: true, signal });
  }
}
watchInput(window);
// Focus moving into an embedded frame blurs the window but leaves it in use.
const presenceLeft = () => setTimeout(() => { if (!windowFocused()) sendPresence(false); }, 100);
setInterval(presenceBeat, PRESENCE_BEAT_MS);
window.addEventListener('focus', presenceBeat);
window.addEventListener('blur', presenceLeft);
window.addEventListener('hashchange', event => {
  if (!windowFocused()) return;
  // The run being left was on screen until this press.
  sendPresence(true, new URL(event.oldURL).hash);
  sendPresence(true);
});
document.addEventListener('visibilitychange', () => (document.hidden ? presenceLeft() : presenceBeat()));
presenceBeat();

setInterval(refreshDesktopUpdate, DESKTOP_UPDATE_POLL_MS);
window.addEventListener('focus', refreshDesktopUpdate);
const initialDesktopUpdate = cachedConfigData()?.desktopUpdate;
if (initialDesktopUpdate) applyDesktopUpdate(initialDesktopUpdate);
else refreshDesktopUpdate();
