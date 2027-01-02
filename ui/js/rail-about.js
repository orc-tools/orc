// orc-ui: the "About Orc" popover (#rail-about) and the badge on the Orc icon,
// the one place Orc says it has a new version. It opens from #rail-brand in
// the left navigation rail, or from the badge on the sidebar's logo where
// there is no rail (phones and Focus mode). With no update news it shows the
// version, commit, last updated time and automatic updates.

import { $, announce, esc } from './core.js';
import { saveUiSetting } from './ui-setting.js';
import { showToast } from './toast.js';
import { loadStyle } from './lazy-css.js';
import { DESKTOP_MEDIA } from './layout-media.js';
import { orcRegisterOverlayCloser } from './panel-navigation.js';
import {
  checkForUpdates,
  desktopUpdateSnapshot,
  installRelease,
  installUpdateNow,
  releaseInstallState,
  setDesktopAutoUpdate,
} from './desktop-update.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const CHECK_ICON = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>';
const badgeIcon = (paths, width = 1.8) => `<svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const BADGE_ICONS = {
  offer: badgeIcon('<path d="M8 3v8.5M4.2 8 8 11.8 11.8 8"/>', 2.2),
  busy: '<span class="status-spinner" aria-hidden="true"></span>',
  reload: badgeIcon('<path d="M13 8a5 5 0 1 1-1.5-3.6M13 2.5V5h-2.5"/>', 2),
  failed: badgeIcon('<path d="M8 3.5v5M8 12v.1"/>', 2.4),
  updated: badgeIcon('<path d="M3.5 8.4 6.6 11.5 12.5 5"/>', 2.2),
};
const SEEN_KEY = 'orc.releaseUpdate.dismissed';
const CHEVRON_ICON = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6"/></svg>';

// TESTABLE: rail about model
const pad2 = n => String(n).padStart(2, '0');

export function shortCommit(commit) {
  if (typeof commit !== 'string') return '';
  const clean = commit.trim().toLowerCase();
  return clean ? clean.slice(0, 7) : '';
}

export function formatUpdatedAt(iso, now = Date.now()) {
  if (!iso || typeof iso !== 'string') return { label: 'Unknown', age: '' };
  const date = new Date(iso);
  const ts = date.getTime();
  if (!Number.isFinite(ts)) return { label: 'Unknown', age: '' };
  const nowDate = new Date(now);
  const hhmm = `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const yesterday = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() - 1);
  let label;
  if (sameDay(date, nowDate)) label = `Today, ${hhmm}`;
  else if (sameDay(date, yesterday)) label = `Yesterday, ${hhmm}`;
  else if (date.getFullYear() === nowDate.getFullYear()) label = `${MONTHS[date.getMonth()]} ${date.getDate()}, ${hhmm}`;
  else label = `${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
  const diffSec = Math.max(0, Math.floor((now - ts) / 1000));
  let age;
  if (diffSec < 60) age = 'just now';
  else if (diffSec < 3600) age = `${Math.floor(diffSec / 60)}m ago`;
  else if (diffSec < 86400) age = `${Math.floor(diffSec / 3600)}h ago`;
  else age = `${Math.floor(diffSec / 86400)}d ago`;
  return { label, age };
}

// The record that the reader has seen "Orc updated itself to <version>".
export const updatedKey = version => `${version}:updated`;

// `news` is what the badge and the panel's headline say: an offer, an install
// under way, a page left behind, a failure, or a release Orc installed by
// itself. It is null when there is nothing to say. `notes` is the release
// notes' address for "What's new", undefined for Orc's own Patch notes, and ''
// for no second button.
export function railAboutModel(update, uiState = {}, now = Date.now()) {
  const checking = Boolean(uiState.checking);
  const checkError = typeof uiState.checkError === 'string' ? uiState.checkError : '';
  const installError = typeof uiState.installError === 'string' ? uiState.installError : '';
  const state = update?.state || 'unknown';
  const release = update?.release?.version ? update.release : null;
  const releaseInstall = release?.install || {};
  const installing = Boolean(uiState.installing) || state === 'installing' || releaseInstall.state === 'running';
  const version = (typeof update?.version === 'string' && update.version.trim()) ? update.version.trim() : 'Unknown';
  const commit = shortCommit(update?.installedCommit);
  const updated = formatUpdatedAt(update?.updatedAt, now);
  const checkDisabled = !update || update?.canCheck === false;
  const check = { kind: 'check', label: 'Check for updates', disabled: checkDisabled, spinner: false };

  let tone = 'ok';
  let statusLabel = 'Up to date';
  let busy = false;
  let note = '';
  let news = null;
  let action = check;
  const failure = (title, detail) => {
    tone = 'bad';
    statusLabel = 'Update failed';
    news = { kind: 'failed', title, detail, notes: '' };
  };
  const offer = (title, detail, notes) => {
    tone = 'warn';
    statusLabel = 'Update ready';
    news = { kind: 'offer', title, detail, notes };
  };

  if (uiState.restartReady) {
    statusLabel = 'Updated';
    news = { kind: 'reload', title: 'Orc has updated',
      detail: version === 'Unknown' ? 'Reload to use the new version.' : `Reload to use ${version}.`, notes: '' };
    action = { kind: 'restart', label: 'Reload', disabled: false, spinner: false };
  } else if (checking) {
    tone = 'busy';
    statusLabel = 'Checking…';
    busy = true;
    action = { kind: 'check', label: 'Checking…', disabled: true, spinner: true };
  } else if (installing) {
    tone = 'busy';
    statusLabel = 'Updating…';
    busy = true;
    news = { kind: 'busy', title: release ? `Updating to ${release.version}` : 'Updating Orc',
      detail: 'Orc restarts by itself when it is done.', notes: '' };
    action = { kind: 'updating', label: 'Updating…', disabled: true, spinner: true };
  } else if (!update) {
    tone = 'muted';
    statusLabel = 'Loading…';
    action = { kind: 'check', label: 'Check for updates', disabled: true, spinner: false };
  } else if (update.canInstallNow) {
    const failed = state === 'failed' || Boolean(installError);
    if (failed) failure("Couldn't update", installError || update.reason || 'The last update failed.');
    else offer('An update is ready', update.reason || 'Orc restarts by itself when it is done.');
    action = { kind: 'install-now', label: failed ? 'Try again' : 'Update now', disabled: false, spinner: false };
  } else if (release) {
    const failed = releaseInstall.state === 'failed' || Boolean(installError);
    const label = !release.canInstall ? 'Download' : failed ? 'Try again' : 'Update';
    action = { kind: 'release', label, disabled: false, spinner: false };
    if (failed) {
      failure(`Couldn't update to ${release.version}`, installError || releaseInstall.reason || 'The update did not finish.');
    } else if (!release.canInstall) {
      offer(`Orc ${release.version} is out`, "This copy can't update itself, so download the new installer.", '');
    } else {
      const then = release.auto ? 'It updates by itself once no run is working.' : 'Orc restarts by itself when it is done.';
      offer(`Orc ${release.version} is out`, release.installed ? `You have ${release.installed}. ${then}` : then, release.url);
    }
    // Only the computer running Orc can install; anywhere else the press would be refused.
    if (release.canInstall && update.canCheck === false) {
      action = null;
      news.detail = 'Update it from the computer that runs Orc.';
    }
  } else if (checkError) {
    tone = 'bad';
    statusLabel = 'Check failed';
    note = checkError;
  } else if (state === 'failed' || state === 'refused') {
    failure("Couldn't update", installError || update.reason || 'The last update failed.');
  } else if (state === 'blocked' || state === 'pending') {
    tone = 'warn';
    statusLabel = 'Update ready';
    note = update.reason || 'An update is waiting to install.';
  } else if (state === 'unknown') {
    tone = 'warn';
    statusLabel = 'Status unavailable';
    note = update.reason || '';
  } else if (installError) {
    failure("Couldn't update", installError);
  }

  const arrived = update?.releaseUpdated;
  if (!news && !checking && !checkError && arrived?.version && uiState.seen !== updatedKey(arrived.version)) {
    news = { kind: 'updated', title: `Updated to ${arrived.version}`, detail: 'Orc updated itself.', notes: arrived.url || '' };
    action = null;
  }

  return {
    tone,
    statusLabel,
    busy,
    version,
    commit,
    updated,
    note,
    news,
    autoUpdate: update?.autoUpdate,
    action,
  };
}

const spinnerOr = (action, icon = '') => (action.spinner ? '<span class="status-spinner" aria-hidden="true"></span>' : icon);

const actionButtonHtml = (action, look, icon = '') => (action
  ? `<button type="button" class="rail-about-btn ${look}" data-rail-about-action="${esc(action.kind)}"${action.disabled ? ' disabled' : ''}>${spinnerOr(action, icon)}${esc(action.label)}</button>`
  : '');

const PATCH_NOTES_HTML = () => `<a href="#changelog" class="rail-about-btn rail-about-btn-secondary" data-rail-about-close>Patch notes${CHEVRON_ICON}</a>`;

const settingsRowHtml = model => `<div class="rail-about-sublink">
        <orc-switch label="Automatic updates"${model.autoUpdate ? ' checked' : ''}${model.autoUpdate == null ? ' disabled' : ''}></orc-switch>
        <a href="#settings/general" data-rail-about-close>Settings</a>
      </div>`;

function newsHtml(model) {
  const { title, detail, notes } = model.news;
  const second = notes === undefined ? PATCH_NOTES_HTML()
    : notes ? `<a href="${esc(notes)}" class="rail-about-btn rail-about-btn-secondary" target="_blank" rel="noopener">What's new</a>` : '';
  const buttons = actionButtonHtml(model.action, 'rail-about-btn-go') + second;
  return `<header class="rail-about-news">
      <h2 id="rail-about-title" class="rail-about-headline">${esc(title)}</h2>
      <p class="rail-about-detail">${esc(detail)}</p>
    </header>
    ${buttons ? `<div class="rail-about-actions rail-about-news-actions">${buttons}</div>` : ''}
    <footer class="rail-about-foot">${settingsRowHtml(model)}</footer>`;
}

export function railAboutHtml(model) {
  if (model.news) return newsHtml(model);
  const commitHtml = model.commit ? `<span class="rail-about-val-dim mono" translate="no">${esc(model.commit)}</span>` : '';
  const ageHtml = model.updated.age ? `<span class="rail-about-val-dim">${esc(model.updated.age)}</span>` : '';
  const noteHtml = model.note ? `<p class="rail-about-note" role="status">${esc(model.note)}</p>` : '';
  return `<header class="rail-about-head">
      <span class="rail-about-lamp" aria-hidden="true"></span>
      <h2 id="rail-about-title" class="rail-about-title">/orc</h2>
      <span class="rail-about-state-tag">${esc(model.statusLabel)}</span>
    </header>
    <div class="rail-about-rows">
      <div class="rail-about-row">
        <span class="rail-about-key">Version</span>
        <span class="rail-about-val">
          <span class="rail-about-val-mono" translate="no">${esc(model.version)}</span>
          ${commitHtml}
        </span>
      </div>
      <div class="rail-about-row">
        <span class="rail-about-key">Last updated</span>
        <span class="rail-about-val">
          <span>${esc(model.updated.label)}</span>
          ${ageHtml}
        </span>
      </div>
      ${noteHtml}
    </div>
    <footer class="rail-about-foot">
      <div class="rail-about-actions">
        ${actionButtonHtml(model.action, 'rail-about-btn-primary', model.action.kind === 'check' ? CHECK_ICON : '')}
        ${PATCH_NOTES_HTML()}
      </div>
      ${settingsRowHtml(model)}
    </footer>`;
}
// END TESTABLE: rail about model

const uiState = {
  checking: false,
  installing: false,
  checkError: '',
  installError: '',
};
let wantOpen = false;
let renderedHtml = '';
let initialized = false;
let opener = null;
let announced = '';
// `seen` hides the badge for a release Orc installed by itself. The open panel
// keeps what it knew when it opened, so reading the news does not erase it.
let seen = '';
let openSeen = '';
try { seen = localStorage.getItem(SEEN_KEY) || ''; } catch { /* remembered for this page only */ }

function currentModel(seenKey) {
  const posted = releaseInstallState();
  return railAboutModel(desktopUpdateSnapshot(), {
    ...uiState,
    installing: uiState.installing || posted.posting,
    installError: uiState.installError || posted.error,
    restartReady: document.documentElement.hasAttribute('data-ui-stale'),
    seen: seenKey,
  });
}

// The badge on the rail's orc, and on the sidebar's logo where there is no rail.
// Its styles load with the panel's, only once there is news.
function renderBadge() {
  const { news } = currentModel(seen);
  const kind = news?.kind || '';
  const label = news ? `About Orc: ${news.title}` : 'About Orc';
  for (const badge of [$('rail-badge'), $('logo-update')]) {
    if (!badge || badge.dataset.kind === kind) continue;
    badge.dataset.kind = kind;
    badge.innerHTML = BADGE_ICONS[kind] || '';
    badge.hidden = true;
    if (news) loadStyle('/rail-about.css').then(() => { badge.hidden = !badge.dataset.kind; });
  }
  for (const trigger of [$('rail-brand'), $('logo-update')]) {
    trigger?.setAttribute('aria-label', label);
    trigger?.setAttribute('title', label);
  }
  const key = news ? `${kind}:${news.title}` : '';
  if (key && key !== announced) announce(news.title);
  announced = key;
}

function markUpdatedSeen() {
  const arrived = desktopUpdateSnapshot()?.releaseUpdated?.version;
  if (!arrived || currentModel(openSeen).news?.kind !== 'updated') return;
  seen = updatedKey(arrived);
  try { localStorage.setItem(SEEN_KEY, seen); } catch { /* remembered for this page only */ }
  renderBadge();
}

function renderRailAbout() {
  const panel = $('rail-about');
  if (!panel) return;
  const model = currentModel(openSeen);
  panel.dataset.tone = model.tone;
  if (model.busy) panel.setAttribute('data-busy', '');
  else panel.removeAttribute('data-busy');
  const html = railAboutHtml(model);
  if (html !== renderedHtml) {
    const focused = panel.contains(document.activeElement) ? document.activeElement : null;
    const focusSelector = focused === panel || focused?.matches('[data-rail-about-action]')
      ? '[data-rail-about-action]'
      : focused?.matches('orc-switch') ? 'orc-switch'
      : focused?.getAttribute('href') ? `a[href="${CSS.escape(focused.getAttribute('href'))}"]` : '';
    renderedHtml = html;
    panel.innerHTML = html;
    if (focusSelector) {
      const next = panel.querySelector(focusSelector);
      if (next && !next.disabled) next.focus({ preventScroll: true });
      else panel.focus({ preventScroll: true });
    }
  }
}

const TRIGGERS = ['rail-brand', 'logo-update'];

function setRailAboutVisible(panel, visible) {
  panel.hidden = !visible;
  for (const id of TRIGGERS) $(id)?.setAttribute('aria-expanded', String(visible && opener?.id === id));
}

export function closeRailAbout(restoreFocus = false) {
  const panel = $('rail-about');
  wantOpen = false;
  uiState.checkError = '';
  uiState.installError = '';
  if (!panel || panel.hidden) return;
  setRailAboutVisible(panel, false);
  renderBadge();
  if (restoreFocus && opener?.getClientRects().length) opener.focus();
}

async function openRailAbout(trigger) {
  const panel = $('rail-about');
  if (!panel) return;
  wantOpen = true;
  opener = trigger;
  openSeen = seen;
  window.dispatchEvent(new Event('orc-rail-about-open'));
  await loadStyle('/rail-about.css');
  if (!wantOpen) return;
  panel.tabIndex = -1;
  renderRailAbout();
  setRailAboutVisible(panel, true);
  // WebKit can drop focus() on a panel it has not laid out since unhiding it.
  panel.getClientRects();
  const primary = panel.querySelector('[data-rail-about-action]:not([disabled])');
  if (primary) primary.focus({ preventScroll: true });
  else panel.focus({ preventScroll: true });
  markUpdatedSeen();
}

function refresh() {
  renderBadge();
  if (!$('rail-about').hidden) renderRailAbout();
}

async function handleAction(kind) {
  if (kind === 'restart') {
    location.reload();
    return;
  }
  if (kind === 'check') {
    if (uiState.checking) return;
    uiState.checking = true;
    uiState.checkError = '';
    uiState.installError = '';
    refresh();
    const result = await checkForUpdates();
    uiState.checking = false;
    uiState.checkError = result.ok ? (result.checkError || '') : (result.error || "Orc couldn't check for updates.");
    refresh();
    return;
  }
  if (kind === 'install-now') {
    if (uiState.installing) return;
    uiState.installing = true;
    uiState.installError = '';
    refresh();
    const error = await installUpdateNow();
    uiState.installing = false;
    if (error) uiState.installError = error;
    refresh();
    return;
  }
  if (kind === 'release') {
    const { release } = desktopUpdateSnapshot() || {};
    // Orc.app hands a script-opened window to the default browser.
    if (release && !release.canInstall) window.open(release.url, '_blank', 'noopener');
    else installRelease();
  }
}

export function startRailAbout() {
  if (initialized) return;
  const brand = $('rail-brand');
  const panel = $('rail-about');
  if (!brand || !panel) return;
  initialized = true;

  for (const id of TRIGGERS) {
    $(id)?.addEventListener('click', event => {
      if (panel.hidden && !wantOpen) openRailAbout(event.currentTarget);
      else closeRailAbout(false);
    });
  }

  panel.addEventListener('change', async event => {
    if (!event.target.matches('orc-switch')) return;
    const on = event.target.checked;
    const fallback = Boolean(globalThis.ORC_INSTANCE?.checkoutUpdates);
    try {
      await saveUiSetting({ autoUpdate: on === fallback ? undefined : on });
      const control = $('set-auto-update');
      if (control) control.checked = on;
      setDesktopAutoUpdate(on);
    } catch {
      panel.querySelector('orc-switch').checked = Boolean(desktopUpdateSnapshot()?.autoUpdate);
      showToast("Orc couldn't save Automatic updates. Try again.");
    }
  });

  panel.addEventListener('click', event => {
    const actionBtn = event.target.closest('[data-rail-about-action]');
    if (actionBtn && !actionBtn.disabled) {
      handleAction(actionBtn.dataset.railAboutAction);
      return;
    }
    if (event.target.closest('[data-rail-about-close]')) {
      closeRailAbout(false);
    }
  });

  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || panel.hidden) return;
    event.stopPropagation();
    closeRailAbout(true);
  }, true);

  document.addEventListener('pointerdown', event => {
    if (panel.hidden) return;
    if (!panel.contains(event.target) && !TRIGGERS.some(id => $(id)?.contains(event.target))) {
      closeRailAbout(false);
    }
  });

  new MutationObserver(refresh)
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-ui-stale'] });

  window.addEventListener('orc-desktop-update', () => {
    const snap = desktopUpdateSnapshot();
    if (snap?.state === 'current' || snap?.state === 'installing') uiState.installError = '';
    refresh();
  });
  window.addEventListener('orc-versions-open', () => closeRailAbout(false));

  window.matchMedia(DESKTOP_MEDIA).addEventListener('change', () => closeRailAbout(false));
  new MutationObserver(() => closeRailAbout(false))
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-focus-mode'] });

  orcRegisterOverlayCloser('rail-about', () => closeRailAbout(false));
  renderBadge();
}
