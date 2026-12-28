// orc-ui: this laptop's desktop install (/api/desktop-update). A pending,
// blocked or failed install joins the sidebar's top-left warning; a current
// one shows nothing. A public install also hears of a newer release on
// GitHub here, and offers it in the #release-update banner above the page.

import { $, esc } from './core.js';
import { cachedConfigData } from './config-data.js';
import { CLOSE_ICON } from './toast.js';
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

// TESTABLE: release banner model

function releaseStatus(offer, posting, postError) {
  const install = offer.install || {};
  return {
    running: posting || install.state === 'running',
    reason: postError || (install.state === 'failed' ? install.reason || 'The update did not finish.' : ''),
  };
}

const ignoredReleaseKey = version => `${version}:ignored`;

// What the banner shows for /api/desktop-update's `release` offer, or with no
// offer, for `updated`: the release Orc last installed by itself. `dismissed`
// is the key the reader last closed: a failed update has a key of its own, so
// closing the offer never hides the failure that follows it.
export function releaseBannerModel(offer, dismissed, posting = false, postError = '', updated = null) {
  if (!offer?.version) {
    const key = updated?.version ? `${updated.version}:updated` : '';
    if (!key || dismissed === key) return null;
    return { key, text: `Orc updated itself to ${updated.version}.`, action: null, notes: updated.url || '', dismissible: true };
  }
  const { running, reason } = releaseStatus(offer, posting, postError);
  const key = reason ? `${offer.version}:failed` : offer.version;
  if (!running && (dismissed === key || dismissed === ignoredReleaseKey(offer.version))) return null;
  if (running) {
    return { key, text: `Updating Orc to ${offer.version}. Orc restarts by itself when it is done.`,
      action: { label: 'Updating…', busy: true }, notes: offer.url, dismissible: false };
  }
  if (!offer.canInstall) {
    return { key, text: `Orc ${offer.version} is out. You have ${offer.installed}. This copy can't update itself, so download the new installer.`,
      action: { label: 'Download', href: offer.url }, notes: '', dismissible: true };
  }
  if (reason) {
    return { key, tone: 'bad', text: `Orc couldn't update to ${offer.version}. ${reason}`,
      action: { label: 'Try again' }, notes: offer.url, dismissible: true };
  }
  // Automatic updates install it by themselves once no run is working.
  if (offer.auto) {
    return { key, text: `Orc ${offer.version} is out. It updates by itself once no run is working.`,
      action: null, notes: offer.url, dismissible: true };
  }
  return { key, text: `Orc ${offer.version} is out. You have ${offer.installed}.`,
    action: { label: 'Update' }, notes: offer.url, dismissible: true };
}

export function releaseBannerHtml(model) {
  const { action } = model;
  const button = !action ? ''
    : action.href
      ? `<orc-button data-release-open="${esc(action.href)}" variant="primary" size="compact">${esc(action.label)}</orc-button>`
      : `<orc-button data-release-install variant="primary" size="compact"${action.busy ? ' disabled' : ''}>${esc(action.label)}</orc-button>`;
  const notes = model.notes ? `<a class="release-update-notes" href="${esc(model.notes)}" target="_blank" rel="noopener">What's new</a>` : '';
  const close = model.dismissible
    ? `<orc-icon-button data-release-dismiss variant="ghost" size="compact" label="Dismiss">${CLOSE_ICON}</orc-icon-button>` : '';
  return `<span class="release-update-text">${esc(model.text)}</span><span class="release-update-actions">${notes}${button}${close}</span>`;
}
// END TESTABLE: release banner model

const DISMISSED_KEY = 'orc.releaseUpdate.dismissed';
let release = null;
let updated = null;
let posting = false;
let postError = '';
let installAttempt = 0;
let shownBanner = '';
let dismissed = '';
try { dismissed = localStorage.getItem(DISMISSED_KEY) || ''; } catch { /* closes for this page only */ }

export function releaseUpdateBadgeHtml() {
  return `<button type="button" class="settings-update" data-release-badge aria-haspopup="dialog"${release?.version ? '' : ' hidden'}>New version ready</button>`;
}

const dialog = $('release-update-dialog');
const apply = $('release-update-apply');
const cancel = $('release-update-cancel');
const ignore = $('release-update-ignore');
const progress = $('release-update-progress');
const autoChoice = $('release-update-auto');
const autoRow = $('release-update-auto-row');
let opener = null;

function renderReleaseDialog() {
  if (!release?.version) {
    dialog.close();
    return;
  }
  const { running, reason } = releaseStatus(release, posting, postError);
  const downloads = !release.canInstall;
  const title = `${downloads ? 'Download' : 'Update Orc to'} ${release.version}`;
  const nextAction = running ? 'Updating…' : downloads ? 'Download' : reason ? 'Try again' : 'Update';
  const notes = $('release-update-notes');
  const error = $('release-update-error');
  const hadProgress = !progress.hidden;
  const focusWasOnProgress = document.activeElement === progress;
  const failure = !running && reason ? `Orc couldn't update to ${release.version}. ${reason}` : '';
  dialog.setAttribute('heading', title);
  dialog.toggleAttribute('no-close', running);
  $('release-update-installed').textContent = release.installed;
  $('release-update-instructions').textContent = downloads
    ? "This copy can't update itself. Download the new installer to update Orc."
    : 'Orc downloads the new version and restarts by itself when it is done.';
  notes.href = release.url;
  notes.textContent = `What's new in ${release.version}`;
  $('release-update-description').hidden = running;
  $('release-update-hint').hidden = running;
  // Offered only where this copy can update itself and the choice isn't made yet.
  autoRow.hidden = running || downloads || Boolean(release.auto);
  progress.hidden = !running;
  if (error.textContent !== failure) error.textContent = failure;
  cancel.hidden = ignore.hidden = running;
  apply.toggleAttribute('disabled', running);
  apply.textContent = nextAction;
  if (dialog.open && running && !hadProgress) progress.focus();
  if (dialog.open && !running && focusWasOnProgress) apply.button?.focus();
}

function openReleaseDialog(trigger) {
  if (!release?.version || dialog.open) return;
  opener = trigger;
  renderReleaseDialog();
  dialog.show();
  if (progress.hidden) cancel.button?.focus();
  else progress.focus();
}

function renderRelease() {
  renderReleaseBanner();
  document.querySelectorAll('[data-release-badge]').forEach(badge => { badge.hidden = !release?.version; });
  if (dialog.open) renderReleaseDialog();
}

function renderReleaseBanner() {
  const banner = $('release-update');
  if (!banner) return;
  const model = releaseBannerModel(release, dismissed, posting, postError, updated);
  const html = model ? releaseBannerHtml(model) : '';
  if (html !== shownBanner) {
    shownBanner = html;
    banner.innerHTML = html;
    banner.classList.toggle('is-bad', model?.tone === 'bad');
  }
  banner.dataset.key = model?.key || '';
  banner.hidden = !model;
}

async function installRelease() {
  if (!release?.canInstall || releaseStatus(release, posting, postError).running) return;
  const version = release.version;
  // Read before the render below hides the choice for the Updating state.
  const autoUpdate = !autoRow.hidden && autoChoice.checked;
  installAttempt += 1;
  posting = true;
  postError = '';
  renderRelease();
  try {
    const response = await fetch('/api/desktop-update/install-release', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(autoUpdate ? { version, autoUpdate } : { version }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) postError = body.error || 'Orc couldn\'t start the update.';
    else if (Object.hasOwn(body, 'release')) release = body.release;
  } catch {
    postError = 'Orc couldn\'t reach its server to start the update.';
  }
  posting = false;
  renderRelease();
  if (postError) refreshDesktopUpdate();
}

function dismissRelease(key) {
  dismissed = key;
  try { localStorage.setItem(DISMISSED_KEY, dismissed); } catch { /* closes for this page only */ }
  renderReleaseBanner();
}

document.addEventListener('click', event => {
  const badge = event.target.closest('[data-release-badge]');
  if (badge) openReleaseDialog(badge);
});

cancel.addEventListener('click', () => dialog.close());
ignore.addEventListener('click', () => {
  dismissRelease(ignoredReleaseKey(release.version));
  dialog.close();
});
apply.addEventListener('click', () => {
  if (release?.canInstall) installRelease();
  else if (release?.url) window.open(release.url, '_blank', 'noopener');
});
dialog.addEventListener('cancel', event => {
  if (release && releaseStatus(release, posting, postError).running) event.preventDefault();
});
dialog.addEventListener('close', () => {
  let restore = opener;
  if (!restore?.getClientRects().length) {
    if (opener?.matches('[data-release-badge]')) {
      const settings = document.querySelector('#settings-view:not([hidden])');
      restore = settings?.querySelector('[data-release-badge]:not([hidden])')
        || settings?.querySelector('#settings-version:not([hidden])');
    } else {
      restore = document.querySelector('#release-update:not([hidden]) [data-release-install]:not([disabled])');
    }
  }
  (restore?.button || restore)?.focus();
  opener = null;
});

$('release-update')?.addEventListener('click', event => {
  const banner = event.currentTarget;
  const open = event.target.closest('[data-release-open]');
  // Orc.app hands a script-opened window to the default browser.
  if (open) window.open(open.dataset.releaseOpen, '_blank', 'noopener');
  const confirm = event.target.closest('[data-release-install]:not([disabled])');
  if (confirm) openReleaseDialog(confirm);
  if (event.target.closest('[data-release-dismiss]')) dismissRelease(banner.dataset.key);
});

export function openReleaseDialogFromAbout(trigger) {
  openReleaseDialog(trigger);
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
  latestUpdate = update;
  latestUpdateJson = rawJson;
  if (!startedWhilePosting && attempt === installAttempt && JSON.stringify(update.release ?? null) !== JSON.stringify(release)) {
    release = update.release ?? null;
    postError = '';
  }
  updated = update.releaseUpdated ?? null;
  renderRelease();
  const row = desktopUpdateModel(update);
  const next = row ? { ...row, html: desktopUpdateRowHtml(row) } : null;
  const rowChanged = JSON.stringify(next) !== JSON.stringify(current);
  current = next;
  if (rowChanged || rawChanged) window.dispatchEvent(new Event('orc-desktop-update'));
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
// and when it loses it.
const PRESENCE_BEAT_MS = 15000;
const windowFocused = () => !document.hidden && document.hasFocus();
function sendPresence(focused) {
  fetch('/api/presence', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ focused }), keepalive: true,
  }).catch(() => { /* the next beat says it again */ });
}
const presenceBeat = () => { if (windowFocused()) sendPresence(true); };
// Focus moving into an embedded frame blurs the window but leaves it in use.
const presenceLeft = () => setTimeout(() => { if (!windowFocused()) sendPresence(false); }, 100);
setInterval(presenceBeat, PRESENCE_BEAT_MS);
window.addEventListener('focus', presenceBeat);
window.addEventListener('blur', presenceLeft);
document.addEventListener('visibilitychange', () => (document.hidden ? presenceLeft() : presenceBeat()));
presenceBeat();

setInterval(refreshDesktopUpdate, DESKTOP_UPDATE_POLL_MS);
window.addEventListener('focus', refreshDesktopUpdate);
const initialDesktopUpdate = cachedConfigData()?.desktopUpdate;
if (initialDesktopUpdate) applyDesktopUpdate(initialDesktopUpdate);
else refreshDesktopUpdate();
