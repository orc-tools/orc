// Switch environments from the header or folded strip. A poll replaces
// the header buttons, so their clicks are handled on the document.
// Orc.app's browser is a native view above the page: the menu lives in the
// pane and is cut out of it (`data-qa-cutout`), so it shows over the page.

import { BROWSER_ICON, fetchQaBrowser, openQaPicker, stepsWord } from './qa-picker.js';

const FOLD_KEY = 'orcQaRailFolded';
const svg = (paths, width = 1.6, size = 16) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const SIDEBAR_ICON = svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>');
const SWITCH_ICON = svg('<path d="M4 8h14l-3.5-3.5"/><path d="M20 16H6l3.5 3.5"/>');
const CHECK_ICON = svg('<path d="m5 12 5 5 9-10"/>', 2.2);

function stored(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

export function createQaSwitcher({ root, pane, runId, escapeHtml, native, post, openRun, onLayout = () => {}, onSwap = null, isActive = () => true, embedded = false, savesFold = () => true, railId = 'qa-rail' }) {
  let menu = null;
  const ac = new AbortController();
  const { signal } = ac;

  const strip = document.createElement('nav');
  strip.className = 'qa-fold-strip';
  strip.setAttribute('aria-label', 'QA');
  strip.innerHTML = `<button type="button" class="qa-icon-btn" data-qa-fold aria-label="Show sidebar" title="Show sidebar" aria-controls="${railId}" aria-expanded="false">${SIDEBAR_ICON}</button>
    <button type="button" class="qa-icon-btn" data-qa-switch aria-label="Switch QA environment" title="Switch QA environment" aria-haspopup="menu" aria-expanded="false">${SWITCH_ICON}</button>
    <button type="button" class="qa-icon-btn" data-qa-another aria-label="Open another" title="Open another">${BROWSER_ICON}</button>`;
  if (!embedded) root.prepend(strip);

  const folded = () => root.hasAttribute('data-rail-folded');
  function setFolded(fold, { save = true } = {}) {
    closeMenu();
    root.toggleAttribute('data-rail-folded', fold);
    if (save) {
      try { localStorage.setItem(FOLD_KEY, fold ? '1' : '0'); } catch { /* this window only */ }
    }
    onLayout();
  }
  if (stored(FOLD_KEY) === '1') root.setAttribute('data-rail-folded', '');

  // Another window swaps this one for the run: Orc.app keeps the window and
  // its place, and a browser loads the run's page in this tab.
  function swap(id) {
    if (!id || id === runId) return;
    if (onSwap) return onSwap(id);
    if (native()) post({ action: 'swap', runId: id });
    else location.assign('/qa/' + encodeURIComponent(id));
  }

  function openAnother() {
    closeMenu();
    // Inside Orc the QA page is the place to choose; a window of its own has no page.
    if (embedded) return openRun('qa');
    openQaPicker({
      onToggle: onLayout,
      onPick: pick => (pick.kind === 'review' ? openRun(pick.hash) : swap(pick.runId)),
    });
  }

  function rowsHtml(running) {
    return running.map(item => {
      const now = item.id === runId;
      const meta = [item.fresh ? 'Fresh session' : item.project, item.url ? `<span class="mono">${escapeHtml(item.url.replace(/^https?:\/\//, ''))}</span>` : '', item.steps ? escapeHtml(stepsWord(item.steps)) : '']
        .filter(Boolean).map(part => (part.startsWith('<span') ? part : escapeHtml(part))).join(' · ');
      return `<button type="button" role="menuitemradio" aria-checked="${now}" class="qa-switch-row${now ? ' is-now' : ''}" data-run="${escapeHtml(item.id)}">
        <span class="qa-switch-t">${escapeHtml(item.title || item.id)}</span><span class="qa-switch-m">${meta}</span>${now ? CHECK_ICON : ''}</button>`;
    }).join('');
  }

  function fill(body, current) {
    const running = [...(body?.running || [])];
    if (current && !running.some(item => item.id === runId)) running.unshift({ ...current, id: runId });
    menu.querySelector('.qa-switch-list').innerHTML = running.length
      ? rowsHtml(running)
      : '<p class="qa-switch-note">No other QA environment is up.</p>';
    place();
    onLayout();
  }

  // The rail can be redrawn while the menu is open. Find the visible
  // button again, including when a folded rail stacks above the pane.
  function switchButton() {
    if (embedded) return root.querySelector('[data-qa-switch]');
    return strip.getClientRects().length ? strip.querySelector('[data-qa-switch]') : root.querySelector('.qa-rail [data-qa-switch]');
  }

  function place() {
    if (!menu) return;
    const button = switchButton();
    if (!button) return;
    const box = button.getBoundingClientRect();
    const inStrip = strip.contains(button);
    const left = inStrip ? box.right + 8 : box.right + 6 - menu.offsetWidth;
    const top = inStrip ? box.top : box.bottom + 6;
    menu.style.left = Math.max(8, Math.min(left, innerWidth - menu.offsetWidth - 8)) + 'px';
    menu.style.top = Math.max(8, Math.min(top, innerHeight - menu.offsetHeight - 8)) + 'px';
  }

  function openMenu(current) {
    if (menu) return closeMenu();
    menu = document.createElement('div');
    menu.className = 'qa-switch-menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', 'Switch QA environment');
    menu.dataset.qaCutout = '';
    menu.innerHTML = `<div class="qa-switch-group" aria-hidden="true">Running now</div>
      <div class="qa-switch-list"><p class="qa-switch-note">Loading…</p></div>
      <hr>
      <button type="button" role="menuitem" class="qa-switch-more" data-qa-another>${BROWSER_ICON}Open another<span>Run, pull request or fresh</span></button>`;
    pane.append(menu);
    place();
    root.querySelectorAll('[data-qa-switch]').forEach(node => node.setAttribute('aria-expanded', 'true'));
    onLayout();
    menu.querySelector('[role^="menuitem"]')?.focus();
    fetchQaBrowser()
      .then(body => { if (menu) fill(body, current()); })
      .catch(failure => {
        if (!menu) return;
        menu.querySelector('.qa-switch-list').innerHTML = `<p class="qa-switch-note">${escapeHtml(failure.message)}</p>`;
        place();
        onLayout();
      });
  }

  function closeMenu({ focus = false } = {}) {
    if (!menu) return;
    menu.remove();
    menu = null;
    root.querySelectorAll('[data-qa-switch]').forEach(node => node.setAttribute('aria-expanded', 'false'));
    if (focus) switchButton()?.focus();
    onLayout();
  }

  let currentRun = () => null;
  document.addEventListener('click', event => {
    if (!isActive()) return;
    const target = event.target.closest?.('[data-qa-fold], [data-qa-switch], [data-qa-another], .qa-switch-row');
    if (target && !root.contains(target)) return;
    if (!target) {
      if (menu && !menu.contains(event.target)) closeMenu();
      return;
    }
    if (target.matches('[data-qa-fold]')) {
      const focused = target === document.activeElement;
      setFolded(!folded(), { save: savesFold() });
      // The pressed button hides. Its partner takes the keyboard, so P and F still work.
      if (focused) [...root.querySelectorAll('[data-qa-fold]')].find(button => button.getClientRects().length)?.focus();
    }
    else if (target.matches('[data-qa-switch]')) openMenu(currentRun);
    else if (target.matches('[data-qa-another]')) openAnother();
    else {
      closeMenu();
      swap(target.dataset.run);
    }
  }, { signal });
  document.addEventListener('keydown', event => {
    if (!menu || !isActive()) return;
    const items = [...menu.querySelectorAll('[role^="menuitem"]')];
    const at = items.indexOf(document.activeElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      closeMenu({ focus: true });
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = (at + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items[next]?.focus();
    } else if (event.key === 'Tab') closeMenu();
  }, { signal });
  window.addEventListener('resize', () => { if (isActive()) place(); }, { signal });

  return {
    button() {
      const chevron = embedded ? '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>' : '';
      const icon = embedded ? `<span class="qa-switch-icon">${SWITCH_ICON}</span>` : '';
      return `<button type="button" class="qa-switch" data-qa-switch data-act="switch-environment" aria-label="Switch environment" aria-haspopup="menu" aria-expanded="${Boolean(menu)}">${icon}<span class="qa-switch-label">Switch environment</span>${chevron}</button>`;
    },
    place,
    foldButton() {
      const label = embedded ? 'Hide steps' : 'Hide sidebar';
      return `<button type="button" class="qa-icon-btn qa-fold-btn" data-qa-fold aria-label="${label}" title="${label}" aria-controls="${railId}" aria-expanded="true">${SIDEBAR_ICON}</button>`;
    },
    closeMenu,
    // Shows or folds the steps for this opening, leaving the saved choice alone.
    showRail(shown) { setFolded(!shown, { save: false }); },
    dispose() {
      closeMenu();
      ac.abort();
      strip.remove();
    },
    // What the menu says about this window while its app is not up.
    current(fn) { currentRun = fn; },
    get folded() { return folded(); },
  };
}
