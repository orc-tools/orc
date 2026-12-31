// Settings -> Appearance -> Sidebar navigation card and ribbon editor.
// Controls Show text labels and per-item ordering/visibility, synced live
// with #sidebar-footer.

import { appPluginsSettled } from './app-plugins.js';
import { $ } from './core.js';
import { announce, esc } from './dom-text.js';
import { pluginEnabled } from './harnesses.js';
import { glideAll, placesOf } from './motion.js';
import { hideNavButton, navItemsSnapshot, reorderNavItems, resetNavDefaults } from './sidebar-footer.js';
import { hiddenNavIds, navLabelsOn, onNavPrefsChange, setNavLabelsOn, setPluginPinned, showNavItem } from './sidebar-nav-prefs.js';

const LABELS_HINT = 'Keep names beside each icon; also controlled by the expand button above Settings.';
const GRIP_SVG = '<svg class="ribbon-grip" width="10" height="14" viewBox="0 0 10 14" fill="currentColor" aria-hidden="true"><circle cx="3" cy="3" r="1"/><circle cx="7" cy="3" r="1"/><circle cx="3" cy="7" r="1"/><circle cx="7" cy="7" r="1"/><circle cx="3" cy="11" r="1"/><circle cx="7" cy="11" r="1"/></svg>';
const DRAG_SLOP = 4;
const PLUGIN_WAIT_MS = 3000;

let activeMountAbort = null;
let pluginDeadline;

export function sidebarNavCardHtml() {
  const labels = navLabelsOn();
  return `<div class="settings-card" id="sidebar-nav-settings" data-settings-anchor="sidebar-navigation" data-section-icon="sidebar">
    <fieldset class="settings-fieldset">
      <legend class="settings-label">Sidebar navigation</legend>
      <orc-switch class="settings-check" id="nav-labels-toggle" name="nav-labels-toggle" label="Show text labels" description="${LABELS_HINT}"${labels ? ' checked' : ''}></orc-switch>
      <p class="settings-hint" id="hint-nav-labels">${LABELS_HINT}</p>
      <div class="nav-ribbon-section">
        <div class="nav-ribbon-head">
          <div class="nav-ribbon-title-row">
            <span class="ribbon-title" id="nav-ribbon-heading">Shown in rail</span>
            <span class="settings-hint">Drag or use Alt + arrows to reorder. Right-click a rail icon to hide.</span>
          </div>
          <button type="button" class="settings-btn-inline ribbon-reset" id="nav-ribbon-reset">Reset default</button>
        </div>
        <div class="nav-ribbon-track" id="nav-ribbon-track" role="list" aria-labelledby="nav-ribbon-heading"></div>
        <div class="nav-ribbon-hidden" id="nav-ribbon-hidden">
          <span class="field-label">Hidden &amp; available from plugins</span>
          <div class="nav-ribbon-tray" id="nav-ribbon-tray"></div>
        </div>
      </div>
    </fieldset>
  </div>`;
}

// Plugins create buttons in their frontends, not their manifests. Until then
// size the bundled destinations from the enabled packages and their captions.
// These are only spacers: the footer always supplies the editable list.
function loadingNavItems() {
  const { shown, hidden } = navItemsSnapshot();
  const buttons = new Map([...shown, ...hidden].map(item => [item.id, item]));
  const plugin = (key, id = `${key}-btn`, caption) => {
    if (buttons.has(id)) return buttons.get(id);
    if (!pluginEnabled(key)) return null;
    const label = caption || window.ORC_APP_PLUGINS.plugins.find(p => p.id === key).name;
    // The ribbon copies SVGs only. Datadog uses an image.
    return { id, label, utility: id === 'stay-awake', iconHtml: key === 'datadog' ? '' : '<svg></svg>' };
  };
  const runs = buttons.get('runs-btn');
  const feedback = plugin('feedback-recording', 'feedback-btn', 'Feedback');
  const utilities = [plugin('stay-awake', 'stay-awake'), buttons.get('settings-btn')];
  // The phone bar keeps Feedback near the front and Settings before Stay awake.
  if (!runs) utilities.reverse();
  const items = [
    runs, runs && !document.documentElement.hasAttribute('data-focus-mode') && plugin('qa-browser'),
    buttons.get('stats-btn'), buttons.get('run-gallery-btn'), plugin('evals'), !runs && feedback, plugin('calendar'), plugin('vaults'),
    plugin('pull-requests', 'prs-btn', 'PRs'), plugin('postgres'),
    plugin('automations'), plugin('datadog'), runs && feedback, plugin('mcp-client', 'mcp-client-btn', 'MCP'),
    plugin('orc-hive', 'orc-hive-btn', 'Hive'), plugin('link-arcade'),
    ...utilities,
  ].filter(Boolean);
  const hiddenIds = new Set(hiddenNavIds());
  return {
    shown: items.filter(item => !hiddenIds.has(item.id)),
    hidden: items.filter(item => hiddenIds.has(item.id)),
  };
}

function ribbonPillHtml(item, loading) {
  const movable = !item.pinned && !item.utility;
  const canHide = !item.pinned;
  const label = esc(item.label);
  const id = esc(item.id);
  const icon = item.iconHtml ? `<span class="ribbon-icon" aria-hidden="true">${item.iconHtml}</span>` : '';
  const content = `${movable ? GRIP_SVG : ''}${icon}<span class="ribbon-label">${label}</span>`;
  if (loading) return `<span class="ribbon-item ribbon-placeholder" aria-hidden="true">${content}${canHide ? '<span class="ribbon-hide"></span>' : ''}</span>`;
  return `<div class="ribbon-item" role="listitem" id="nav-ribbon-item-${id}" data-nav-id="${id}"${movable ? ' tabindex="0" data-movable' : ''}${item.pinned ? ' data-pinned' : ''}${item.utility ? ' data-utility' : ''}>
    ${content}${canHide ? `<button type="button" class="ribbon-hide" id="nav-ribbon-toggle-${id}" data-hide-id="${id}" aria-label="Hide ${label}" title="Hide ${label}">×</button>` : ''}
  </div>`;
}

function hiddenPillHtml(item, loading) {
  const label = esc(item.label);
  const id = esc(item.id);
  const icon = item.iconHtml ? `<span class="ribbon-icon" aria-hidden="true">${item.iconHtml}</span>` : '';
  const content = `<span class="ribbon-add-plus" aria-hidden="true">+</span>${icon}<span>${label}</span>`;
  if (loading) return `<span class="ribbon-available" aria-hidden="true">${content}</span>`;
  return `<button type="button" class="ribbon-available" id="nav-ribbon-toggle-${id}" data-show-id="${id}"${item.pluginId ? ` data-plugin-id="${esc(item.pluginId)}"` : ''}>${content}</button>`;
}

// The rail often reports the order the editor already has. Leave the live
// controls (and their focus and glides) alone in that case.
function syncPills(container, html) {
  const next = container.cloneNode(false);
  next.innerHTML = html;
  if (!container.isEqualNode(next)) container.replaceChildren(...next.childNodes);
}

export function mountSidebarNavSettings() {
  activeMountAbort?.abort();
  const root = $('sidebar-nav-settings');
  if (!root) return;

  const controller = new AbortController();
  const { signal } = controller;
  activeMountAbort = controller;

  const labelsSwitch = $('nav-labels-toggle');
  const track = $('nav-ribbon-track');
  const tray = $('nav-ribbon-tray');
  const resetBtn = $('nav-ribbon-reset');
  if (!track || !tray) return;

  let ribbonDrag = null;
  // A redraw must never put an already editable ribbon back into loading.
  pluginDeadline ??= performance.now() + PLUGIN_WAIT_MS;
  const remaining = pluginDeadline - performance.now();
  let waiting = remaining > 0 && !appPluginsSettled();
  const paintRibbon = () => {
    if (ribbonDrag || (waiting && track.childElementCount)) return;
    const { shown, hidden } = waiting ? loadingNavItems() : navItemsSnapshot();
    const main = shown.filter(item => !item.utility);
    const utils = shown.filter(item => item.utility);
    const pill = item => ribbonPillHtml(item, waiting);
    const parts = main.map(pill);
    if (main.length && utils.length) parts.push('<span class="ribbon-divider" aria-hidden="true"></span>');
    parts.push(...utils.map(pill));
    const focused = root.contains(document.activeElement) && document.activeElement.id;
    syncPills(track, parts.join(''));
    const available = hidden.map(item => hiddenPillHtml(item, waiting)).join('');
    const status = '<span class="settings-hint" role="status"><span class="status-spinner"></span> Loading navigation…</span>';
    syncPills(tray, waiting ? available + status : available || '<span class="settings-hint">No hidden items to restore.</span>');
    if (focused && document.activeElement === document.body) $(focused)?.focus({ preventScroll: true });
  };

  const syncAll = () => {
    if (!root.isConnected) { controller.abort(); return; }
    if (labelsSwitch) labelsSwitch.checked = navLabelsOn();
    paintRibbon();
  };

  // A stalled plugin must not hold up the rest of Appearance, or keep the
  // partial rail uneditable.
  if (waiting) {
    track.setAttribute('aria-busy', 'true');
    const ready = () => {
      clearTimeout(timeout);
      window.removeEventListener('orc-plugins-changed', onPluginsChanged);
      waiting = false;
      track.removeAttribute('aria-busy');
      syncAll();
    };
    const onPluginsChanged = () => { if (appPluginsSettled()) ready(); };
    const timeout = setTimeout(ready, remaining);
    window.addEventListener('orc-plugins-changed', onPluginsChanged, { signal });
    signal.addEventListener('abort', () => clearTimeout(timeout), { once: true });
  }
  syncAll();

  root.addEventListener('change', event => {
    event.stopPropagation();
    if (event.target === labelsSwitch) setNavLabelsOn(labelsSwitch.checked);
  }, { signal });

  resetBtn?.addEventListener('click', resetNavDefaults, { signal });

  track.addEventListener('click', event => {
    const hideBtn = event.target.closest('[data-hide-id]');
    if (!hideBtn) return;
    const id = hideBtn.dataset.hideId;
    const label = hideBtn.closest('.ribbon-item')?.querySelector('.ribbon-label')?.textContent || id;
    hideNavButton(id, label);
  }, { signal });

  tray.addEventListener('click', event => {
    const showBtn = event.target.closest('[data-show-id]');
    if (!showBtn) return;
    const id = showBtn.dataset.showId;
    const label = showBtn.querySelector('span:last-child')?.textContent || id;
    const { pluginId } = showBtn.dataset;
    if (pluginId) setPluginPinned(pluginId, true);
    if (showNavItem(id) || pluginId) announce(`Shown ${label} in navigation`);
  }, { signal });

  // Keyboard Alt+Arrow reordering on movable pills inside the ribbon
  track.addEventListener('keydown', event => {
    if (!event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 }[event.key];
    const pill = step && event.target.closest('.ribbon-item[data-movable]');
    if (!pill) return;
    event.preventDefault(); // At the ends, don't let Alt+Left/Right navigate away.
    const movables = [...track.querySelectorAll('.ribbon-item[data-movable]')];
    const target = movables[movables.indexOf(pill) + step];
    if (!target) return;
    const before = placesOf(movables);
    // Move the neighbour so the focused pill never leaves the document.
    if (step < 0) pill.after(target);
    else pill.before(target);
    glideAll(before, pill);
    pill.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const orderedIds = [...track.querySelectorAll('.ribbon-item')].map(el => el.dataset.navId).filter(Boolean);
    reorderNavItems(orderedIds);
    const label = pill.querySelector('.ribbon-label')?.textContent || '';
    announce(`${label} moved`);
  }, { signal });

  // Pointer drag reordering for movable pills inside the ribbon
  const findLandingBefore = (others, x, y) => {
    for (const el of others) {
      const rect = el.getBoundingClientRect();
      if (y < rect.top) return el;
      if (y <= rect.bottom && x < rect.left + rect.width / 2) return el;
    }
    return null;
  };

  const stopRibbonDrag = commit => {
    if (!ribbonDrag) return;
    const state = ribbonDrag;
    ribbonDrag = null;
    window.removeEventListener('pointermove', onDragMove, true);
    window.removeEventListener('pointerup', onDragEnd, true);
    window.removeEventListener('pointercancel', onDragCancel, true);
    delete state.pill.dataset.dragging;
    if (state.active && commit) {
      const orderedIds = [...track.querySelectorAll('.ribbon-item')].map(el => el.dataset.navId).filter(Boolean);
      reorderNavItems(orderedIds);
      const label = state.pill.querySelector('.ribbon-label')?.textContent || '';
      announce(`${label} reordered`);
    }
    // Include any plugin changes that arrived while the pointer was down.
    paintRibbon();
  };

  function onDragMove(event) {
    if (!ribbonDrag || event.pointerId !== ribbonDrag.pointerId) return;
    const dx = event.clientX - ribbonDrag.startX;
    const dy = event.clientY - ribbonDrag.startY;
    if (!ribbonDrag.active) {
      if (Math.hypot(dx, dy) < DRAG_SLOP) return;
      ribbonDrag.active = true;
      ribbonDrag.pill.dataset.dragging = '';
    }
    event.preventDefault();
    const movables = [...track.querySelectorAll('.ribbon-item[data-movable]')];
    const others = movables.filter(el => el !== ribbonDrag.pill);
    const nextBefore = findLandingBefore(others, event.clientX, event.clientY);
    const last = others.at(-1);
    const unchanged = nextBefore
      ? ribbonDrag.pill.nextElementSibling === nextBefore
      : (!last || ribbonDrag.pill.previousElementSibling === last);
    if (unchanged) return;
    const before = placesOf(movables);
    if (nextBefore) nextBefore.before(ribbonDrag.pill);
    else last?.after(ribbonDrag.pill);
    glideAll(before, ribbonDrag.pill);
  }

  function onDragEnd(event) {
    if (ribbonDrag && event.pointerId === ribbonDrag.pointerId) stopRibbonDrag(true);
  }

  function onDragCancel(event) {
    if (ribbonDrag && event.pointerId === ribbonDrag.pointerId) stopRibbonDrag(false);
  }

  // A horizontal drag here belongs to the pill, not the Runs drawer swipe.
  track.addEventListener('touchstart', event => {
    if (event.target.closest('[data-movable]')) event.stopPropagation();
  }, { passive: true, signal });

  track.addEventListener('pointerdown', event => {
    if (ribbonDrag || event.button !== 0 || !event.isPrimary) return;
    if (event.target.closest('.ribbon-hide')) return;
    const pill = event.target.closest('.ribbon-item[data-movable]');
    if (!pill) return;
    ribbonDrag = {
      pill, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, active: false,
    };
    window.addEventListener('pointermove', onDragMove, { capture: true, signal });
    window.addEventListener('pointerup', onDragEnd, { capture: true, signal });
    window.addEventListener('pointercancel', onDragCancel, { capture: true, signal });
  }, { signal });

  onNavPrefsChange(syncAll, { signal });
  window.addEventListener('orc-plugins-changed', syncAll, { signal });

  const footer = $('sidebar-footer');
  if (footer) {
    const observer = new MutationObserver(records => {
      if (!root.isConnected) { controller.abort(); return; }
      if (records.some(r => r.target === footer || (r.type === 'attributes' && r.target.parentElement === footer))) paintRibbon();
    });
    observer.observe(footer, { childList: true, subtree: true, attributeFilter: ['data-nav-hidden', 'label', 'aria-label', 'data-caption'] });
    signal.addEventListener('abort', () => observer.disconnect(), { once: true });
  }
}
