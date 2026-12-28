// orc-ui: Rail brand "About Orc" console readout popover (#rail-about).
// Opens from #rail-brand in the left navigation rail, shows version, commit,
// last updated timestamp, automatic updates state, and lets the reader check
// for updates or trigger an available update.

import { $, esc } from './core.js';
import { saveUiSetting } from './ui-setting.js';
import { showToast } from './toast.js';
import { loadStyle } from './lazy-css.js';
import { DESKTOP_MEDIA } from './layout-media.js';
import { orcRegisterOverlayCloser } from './panel-navigation.js';
import {
  checkForUpdates,
  desktopUpdateSnapshot,
  installUpdateNow,
  openReleaseDialogFromAbout,
  setDesktopAutoUpdate,
} from './desktop-update.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const CHECK_ICON = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>';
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

  let tone = 'ok';
  let statusLabel = 'Up to date';
  let busy = false;
  let note = '';
  let action = { kind: 'check', label: 'Check for updates', disabled: checkDisabled, spinner: false };

  if (uiState.restartReady) {
    statusLabel = 'Updated';
    note = 'Restart to use the new version.';
    action = { kind: 'restart', label: 'Restart', disabled: false, spinner: false };
  } else if (checking) {
    tone = 'busy';
    statusLabel = 'Checking…';
    busy = true;
    action = { kind: 'check', label: 'Checking…', disabled: true, spinner: true };
  } else if (installing) {
    tone = 'busy';
    statusLabel = 'Updating…';
    busy = true;
    note = release?.version
      ? `Installing ${release.version}. Orc restarts by itself when it is done.`
      : (update?.reason || 'Installing the update. Orc restarts by itself when it is done.');
    action = { kind: 'updating', label: 'Updating…', disabled: true, spinner: true };
  } else if (!update) {
    tone = 'muted';
    statusLabel = 'Loading…';
    action = { kind: 'check', label: 'Check for updates', disabled: true, spinner: false };
  } else if (update?.canInstallNow) {
    const failed = state === 'failed' || Boolean(installError);
    tone = failed ? 'bad' : 'warn';
    statusLabel = failed ? 'Update failed' : 'Update ready';
    note = installError || update?.reason || (failed ? 'The last update failed.' : 'An update is ready to install.');
    action = { kind: 'install-now', label: 'Update now', disabled: false, spinner: false };
  } else if (release) {
    const failed = releaseInstall.state === 'failed' || Boolean(installError);
    tone = failed ? 'bad' : 'warn';
    statusLabel = failed ? 'Update failed' : 'Update ready';
    note = failed
      ? (installError || releaseInstall.reason || `Couldn't update to ${release.version}.`)
      : `Orc ${release.version} is available.`;
    action = { kind: 'release', label: release.canInstall ? 'Update' : 'Download', disabled: false, spinner: false };
  } else if (checkError) {
    tone = 'bad';
    statusLabel = 'Check failed';
    note = checkError;
    action = { kind: 'check', label: 'Check for updates', disabled: checkDisabled, spinner: false };
  } else if (state === 'failed' || state === 'refused') {
    tone = 'bad';
    statusLabel = 'Update failed';
    note = installError || update?.reason || 'The last update failed.';
    action = { kind: 'check', label: 'Check for updates', disabled: checkDisabled, spinner: false };
  } else if (state === 'blocked' || state === 'pending') {
    tone = 'warn';
    statusLabel = 'Update ready';
    note = update?.reason || 'An update is waiting to install.';
    action = { kind: 'check', label: 'Check for updates', disabled: checkDisabled, spinner: false };
  } else if (state === 'unknown') {
    tone = 'warn';
    statusLabel = 'Status unavailable';
    note = update?.reason || '';
    action = { kind: 'check', label: 'Check for updates', disabled: checkDisabled, spinner: false };
  } else if (installError) {
    tone = 'bad';
    statusLabel = 'Update failed';
    note = installError;
  }

  return {
    tone,
    statusLabel,
    busy,
    version,
    commit,
    updated,
    note,
    autoUpdate: update?.autoUpdate,
    action,
  };
}

export function railAboutHtml(model) {
  const commitHtml = model.commit ? `<span class="rail-about-val-dim mono" translate="no">${esc(model.commit)}</span>` : '';
  const ageHtml = model.updated.age ? `<span class="rail-about-val-dim">${esc(model.updated.age)}</span>` : '';
  const noteHtml = model.note ? `<p class="rail-about-note" role="status">${esc(model.note)}</p>` : '';
  const leadIcon = model.action.spinner
    ? '<span class="status-spinner" aria-hidden="true"></span>'
    : model.action.kind === 'check' ? CHECK_ICON : '';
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
        <button type="button" class="rail-about-btn rail-about-btn-primary" data-rail-about-action="${esc(model.action.kind)}"${model.action.disabled ? ' disabled' : ''}>${leadIcon}${esc(model.action.label)}</button>
        <a href="#changelog" class="rail-about-btn rail-about-btn-secondary" data-rail-about-close>Patch notes${CHEVRON_ICON}</a>
      </div>
      <div class="rail-about-sublink">
        <orc-switch label="Automatic updates"${model.autoUpdate ? ' checked' : ''}${model.autoUpdate == null ? ' disabled' : ''}></orc-switch>
        <a href="#settings/general" data-rail-about-close>Settings</a>
      </div>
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

function renderRailAbout() {
  const panel = $('rail-about');
  if (!panel) return;
  const model = railAboutModel(desktopUpdateSnapshot(), {
    ...uiState, restartReady: !$('ui-stale').hidden,
  });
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

function setRailAboutVisible(panel, brand, visible) {
  panel.hidden = !visible;
  brand?.setAttribute('aria-expanded', String(visible));
  $('ui-stale').toggleAttribute('data-in-about', visible);
}

export function closeRailAbout(restoreFocus = false) {
  const panel = $('rail-about');
  const brand = $('rail-brand');
  wantOpen = false;
  uiState.checkError = '';
  uiState.installError = '';
  if (!panel || panel.hidden) {
    brand?.setAttribute('aria-expanded', 'false');
    return;
  }
  setRailAboutVisible(panel, brand, false);
  if (restoreFocus && brand?.getClientRects().length) brand.focus();
}

async function openRailAbout() {
  const panel = $('rail-about');
  const brand = $('rail-brand');
  if (!panel || !brand) return;
  wantOpen = true;
  window.dispatchEvent(new Event('orc-rail-about-open'));
  await loadStyle('/rail-about.css');
  if (!wantOpen) return;
  panel.tabIndex = -1;
  renderRailAbout();
  setRailAboutVisible(panel, brand, true);
  const primary = panel.querySelector('[data-rail-about-action]:not([disabled])');
  if (primary) primary.focus({ preventScroll: true });
  else panel.focus({ preventScroll: true });
}

async function handleAction(kind) {
  if (kind === 'restart') {
    $('ui-stale-reload').click();
    return;
  }
  if (kind === 'check') {
    if (uiState.checking) return;
    uiState.checking = true;
    uiState.checkError = '';
    uiState.installError = '';
    renderRailAbout();
    const result = await checkForUpdates();
    uiState.checking = false;
    uiState.checkError = result.ok ? (result.checkError || '') : (result.error || "Orc couldn't check for updates.");
    renderRailAbout();
    return;
  }
  if (kind === 'install-now') {
    if (uiState.installing) return;
    uiState.installing = true;
    uiState.installError = '';
    renderRailAbout();
    const error = await installUpdateNow();
    uiState.installing = false;
    if (error) uiState.installError = error;
    renderRailAbout();
    return;
  }
  if (kind === 'release') {
    const brand = $('rail-brand');
    closeRailAbout(false);
    openReleaseDialogFromAbout(brand);
  }
}

export function startRailAbout() {
  if (initialized) return;
  const brand = $('rail-brand');
  const panel = $('rail-about');
  if (!brand || !panel) return;
  initialized = true;

  brand.addEventListener('click', () => {
    if (panel.hidden && !wantOpen) openRailAbout();
    else closeRailAbout(false);
  });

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
    if (!panel.contains(event.target) && !brand.contains(event.target)) {
      closeRailAbout(false);
    }
  });

  new MutationObserver(() => {
    if (!panel.hidden) renderRailAbout();
  }).observe($('ui-stale'), { attributes: true, attributeFilter: ['hidden'] });

  window.addEventListener('orc-desktop-update', () => {
    const snap = desktopUpdateSnapshot();
    if (snap?.state === 'current' || snap?.state === 'installing') uiState.installError = '';
    if (!panel.hidden) renderRailAbout();
  });
  window.addEventListener('orc-versions-open', () => closeRailAbout(false));

  const desktop = window.matchMedia(DESKTOP_MEDIA);
  desktop.addEventListener('change', () => {
    if (!desktop.matches) closeRailAbout(false);
  });
  new MutationObserver(() => {
    if (document.documentElement.hasAttribute('data-focus-mode')) closeRailAbout(false);
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-focus-mode'] });

  orcRegisterOverlayCloser('rail-about', () => closeRailAbout(false));
}
