// Settings -> Appearance -> Sidebar navigation card and ribbon editor.
// Controls Position (Left | Bottom), Show text labels, and per-item
// ordering/visibility synced live with #sidebar-footer.

import { $ } from './core.js';
import { settingsRowHtml } from './settings-sections.js';
import { announce, esc } from './dom-text.js';
import { glideAll, placesOf } from './motion.js';
import { navItemsSnapshot, reorderNavItems, resetNavDefaults } from './sidebar-footer.js';
import {
  hideNavItem, navLabelsOn, navPosition, onNavPrefsChange,
  setNavLabelsOn, setNavPosition, showNavItem,
} from './sidebar-nav-prefs.js';

const POSITION_HINT = 'Put app and plugin shortcuts in a left rail or along the bottom of the sidebar.';
const LABELS_HINT = 'Keep names beside each icon; also controlled by the expand button above Settings.';
const GRIP_SVG = '<svg class="ribbon-grip" width="10" height="14" viewBox="0 0 10 14" fill="currentColor" aria-hidden="true"><circle cx="3" cy="3" r="1"/><circle cx="7" cy="3" r="1"/><circle cx="3" cy="7" r="1"/><circle cx="7" cy="7" r="1"/><circle cx="3" cy="11" r="1"/><circle cx="7" cy="11" r="1"/></svg>';
const DRAG_SLOP = 4;

let activeMountAbort = null;

export function sidebarNavCardHtml() {
  const position = navPosition();
  const isBottom = position === 'bottom';
  const labels = navLabelsOn();
  return `<div class="settings-card" id="sidebar-nav-settings" data-settings-anchor="sidebar-navigation" data-section-icon="sidebar">
    <fieldset class="settings-fieldset">
      <legend class="settings-label">Sidebar navigation</legend>
      ${settingsRowHtml('Position', `<orc-segmented id="nav-position-picker" label="Position" aria-describedby="hint-nav-position" value="${position}"><button type="button" value="left">Left</button><button type="button" value="bottom">Bottom</button></orc-segmented>`,
        { hint: POSITION_HINT, hintId: 'hint-nav-position', controlClass: 'theme-scheme nav-position-scheme' })}
      <orc-switch class="settings-check" id="nav-labels-toggle" name="nav-labels-toggle" label="Show text labels" description="${LABELS_HINT}"${labels ? ' checked' : ''}></orc-switch>
      <p class="settings-hint" id="hint-nav-labels">${LABELS_HINT}</p>
      <div class="nav-ribbon-section">
        <div class="nav-ribbon-head">
          <div class="nav-ribbon-title-row">
            <span class="ribbon-title" id="nav-ribbon-heading">${isBottom ? 'Shown in bar' : 'Shown in rail'}</span>
            <span class="settings-hint">Drag to reorder. Right-click any icon in Orc to hide it.</span>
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

function decoratePositionPicker(control, signal) {
  if (!control?.shadowRoot) return;
  control.addEventListener('keydown', event => {
    if (event.key.startsWith('Arrow') || event.key === 'Home' || event.key === 'End') control.dataset.keyboard = '';
  }, { signal });
  const clearKeyboard = () => { delete control.dataset.keyboard; };
  control.addEventListener('pointerdown', clearKeyboard, { signal });
  control.addEventListener('blur', clearKeyboard, { signal });

  const previews = {
    left: `<rect width="48" height="30" fill="var(--panel)"/>
      <rect width="7" height="30" fill="var(--accent)" opacity=".28"/>
      <rect x="2" y="3" width="3" height="3" rx="1" fill="var(--accent)"/>
      <rect x="2" y="9" width="3" height="2" rx="1" fill="var(--heading)" opacity=".7"/>
      <rect x="2" y="13" width="3" height="2" rx="1" fill="var(--heading)" opacity=".45"/>
      <rect x="2" y="24" width="3" height="3" rx="1" fill="var(--heading)" opacity=".6"/>
      <rect x="7" width="1" height="30" fill="var(--heading)" opacity=".24"/>
      <rect x="8" width="12" height="30" fill="var(--heading)" opacity=".06"/>
      <rect x="10" y="5" width="7" height="2" rx="1" fill="var(--heading)" opacity=".5"/>
      <rect x="10" y="10" width="8" height="2" rx="1" fill="var(--heading)" opacity=".25"/>
      <rect x="10" y="14" width="6" height="2" rx="1" fill="var(--heading)" opacity=".25"/>
      <rect x="20" width="1" height="30" fill="var(--heading)" opacity=".24"/>
      <rect x="24" y="6" width="16" height="2" rx="1" fill="var(--heading)" opacity=".65"/>
      <rect x="24" y="11" width="20" height="2" rx="1" fill="var(--heading)" opacity=".3"/>`,
    bottom: `<rect width="48" height="30" fill="var(--panel)"/>
      <rect width="20" height="30" fill="var(--heading)" opacity=".06"/>
      <rect x="20" width="1" height="30" fill="var(--heading)" opacity=".24"/>
      <rect x="3" y="5" width="11" height="2" rx="1" fill="var(--heading)" opacity=".5"/>
      <rect x="3" y="10" width="14" height="2" rx="1" fill="var(--heading)" opacity=".25"/>
      <rect x="3" y="14" width="12" height="2" rx="1" fill="var(--heading)" opacity=".25"/>
      <rect y="23" width="20" height="1" fill="var(--heading)" opacity=".24"/>
      <rect y="24" width="20" height="6" fill="var(--accent)" opacity=".28"/>
      <rect x="3" y="26" width="3" height="2" rx="1" fill="var(--accent)"/>
      <rect x="8.5" y="26" width="3" height="2" rx="1" fill="var(--heading)" opacity=".6"/>
      <rect x="14" y="26" width="3" height="2" rx="1" fill="var(--heading)" opacity=".6"/>
      <rect x="24" y="6" width="16" height="2" rx="1" fill="var(--heading)" opacity=".65"/>
      <rect x="24" y="11" width="20" height="2" rx="1" fill="var(--heading)" opacity=".3"/>`,
  };
  for (const option of control.shadowRoot.querySelectorAll('[part~="option"]')) {
    if (option.querySelector('[part~="preview"]')) continue;
    const inner = previews[option.value];
    if (!inner) continue;
    option.insertAdjacentHTML('afterbegin', `<svg part="preview" aria-hidden="true" width="48" height="30" viewBox="0 0 48 30">
      ${inner}
      <rect x=".5" y=".5" width="47" height="29" rx="3.5" fill="none" stroke="var(--heading)" opacity=".38"/>
    </svg>`);
  }
}

function ribbonPillHtml(item, isBottom) {
  const movable = isBottom ? !item.pinned : (!item.pinned && !item.utility);
  const canHide = !item.pinned;
  const label = esc(item.label);
  const id = esc(item.id);
  const icon = item.iconHtml ? `<span class="ribbon-icon" aria-hidden="true">${item.iconHtml}</span>` : '';
  return `<div class="ribbon-item" role="listitem" data-nav-id="${id}"${movable ? ' tabindex="0" data-movable' : ''}${item.pinned ? ' data-pinned' : ''}${item.utility ? ' data-utility' : ''}>
    ${movable ? GRIP_SVG : ''}${icon}<span class="ribbon-label">${label}</span>${canHide ? `<button type="button" class="ribbon-hide" data-hide-id="${id}" aria-label="Hide ${label}" title="Hide ${label}">×</button>` : ''}
  </div>`;
}

function hiddenPillHtml(item) {
  const label = esc(item.label);
  const id = esc(item.id);
  const icon = item.iconHtml ? `<span class="ribbon-icon" aria-hidden="true">${item.iconHtml}</span>` : '';
  return `<button type="button" class="ribbon-available" data-show-id="${id}">
    <span class="ribbon-add-plus" aria-hidden="true">+</span>${icon}<span>${label}</span>
  </button>`;
}

export function mountSidebarNavSettings() {
  activeMountAbort?.abort();
  const root = $('sidebar-nav-settings');
  if (!root) return;

  const controller = new AbortController();
  const { signal } = controller;
  activeMountAbort = controller;

  const positionControl = $('nav-position-picker');
  const labelsSwitch = $('nav-labels-toggle');
  const ribbonHeading = $('nav-ribbon-heading');
  const track = $('nav-ribbon-track');
  const tray = $('nav-ribbon-tray');
  const resetBtn = $('nav-ribbon-reset');

  decoratePositionPicker(positionControl, signal);

  const syncControls = () => {
    const position = navPosition();
    const isBottom = position === 'bottom';
    if (positionControl && positionControl.value !== position) positionControl.value = position;
    if (labelsSwitch) labelsSwitch.checked = navLabelsOn();
    if (ribbonHeading) ribbonHeading.textContent = isBottom ? 'Shown in bar' : 'Shown in rail';
  };

  let ribbonDrag = null;
  const paintRibbon = () => {
    if (!track || !tray || ribbonDrag?.active) return;
    const isBottom = navPosition() === 'bottom';
    const { shown, hidden } = navItemsSnapshot();
    const main = isBottom ? shown : shown.filter(item => !item.utility);
    const utils = isBottom ? [] : shown.filter(item => item.utility);
    const parts = main.map(item => ribbonPillHtml(item, isBottom));
    if (!isBottom && main.length && utils.length) {
      parts.push('<span class="ribbon-divider" aria-hidden="true"></span>');
    }
    parts.push(...utils.map(item => ribbonPillHtml(item, isBottom)));
    track.innerHTML = parts.join('');
    tray.innerHTML = hidden.length
      ? hidden.map(hiddenPillHtml).join('')
      : '<span class="settings-hint">All installed navigation items are shown.</span>';
  };

  const syncAll = () => {
    if (!root.isConnected) { controller.abort(); return; }
    syncControls();
    paintRibbon();
  };

  syncAll();

  root.addEventListener('change', event => {
    event.stopPropagation();
    if (event.target === positionControl) {
      setNavPosition(positionControl.value);
      announce(`Sidebar navigation moved to ${positionControl.value}`);
    } else if (event.target === labelsSwitch) {
      setNavLabelsOn(labelsSwitch.checked);
    }
  }, { signal });

  resetBtn?.addEventListener('click', () => {
    resetNavDefaults();
    paintRibbon();
    announce('Sidebar navigation restored to defaults');
  }, { signal });

  track?.addEventListener('click', event => {
    const hideBtn = event.target.closest('[data-hide-id]');
    if (!hideBtn) return;
    const id = hideBtn.dataset.hideId;
    const label = hideBtn.closest('.ribbon-item')?.querySelector('.ribbon-label')?.textContent || id;
    if (hideNavItem(id)) announce(`Hid ${label} from navigation`);
  }, { signal });

  tray?.addEventListener('click', event => {
    const showBtn = event.target.closest('[data-show-id]');
    if (!showBtn) return;
    const id = showBtn.dataset.showId;
    const label = showBtn.querySelector('span:last-child')?.textContent || id;
    if (showNavItem(id)) announce(`Shown ${label} in navigation`);
  }, { signal });

  // Keyboard Alt+Arrow reordering on movable pills inside the ribbon
  track?.addEventListener('keydown', event => {
    if (!event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 }[event.key];
    const pill = step && event.target.closest('.ribbon-item[data-movable]');
    if (!pill) return;
    const movables = [...track.querySelectorAll('.ribbon-item[data-movable]')];
    const target = movables[movables.indexOf(pill) + step];
    if (!target) return;
    event.preventDefault();
    const before = placesOf(movables);
    if (step < 0) target.before(pill);
    else target.after(pill);
    glideAll(before, pill);
    pill.focus();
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
    if (!state.active) return;
    delete state.pill.dataset.dragging;
    if (commit) {
      const orderedIds = [...track.querySelectorAll('.ribbon-item')].map(el => el.dataset.navId).filter(Boolean);
      reorderNavItems(orderedIds);
      const label = state.pill.querySelector('.ribbon-label')?.textContent || '';
      announce(`${label} reordered`);
    } else {
      paintRibbon();
    }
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

  track?.addEventListener('pointerdown', event => {
    if (ribbonDrag || event.button !== 0 || !event.isPrimary) return;
    if (event.target.closest('.ribbon-hide')) return;
    const pill = event.target.closest('.ribbon-item[data-movable]');
    if (!pill) return;
    ribbonDrag = {
      pill, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, active: false,
    };
    window.addEventListener('pointermove', onDragMove, true);
    window.addEventListener('pointerup', onDragEnd, true);
    window.addEventListener('pointercancel', onDragCancel, true);
  }, { signal });

  onNavPrefsChange(syncAll, { signal });

  const footer = $('sidebar-footer');
  if (footer) {
    const observer = new MutationObserver(() => {
      if (!root.isConnected) { controller.abort(); observer.disconnect(); return; }
      paintRibbon();
    });
    observer.observe(footer, { childList: true, attributeFilter: ['data-nav-hidden', 'label', 'data-caption'] });
    signal.addEventListener('abort', () => observer.disconnect(), { once: true });
  }
}
