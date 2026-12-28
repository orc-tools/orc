// A Settings page split into sections: its cards run down one column, and a
// list beside them names each one, lights the one being read and jumps to the
// rest. Under 840px the list folds into a menu pinned over the page.
//
// The list is read from the page, so nothing has to be kept in step by hand.
// Every shown card is an entry, named by its legend, under the heading of the
// group it sits in. A card that comes late (a plugin's login) or only
// sometimes (Phones, once signed in) comes and goes in the list with it. A
// fieldset with no card around it is a section when it has `data-section`.
//
// A card can say more about its entry:
//   data-section-label   the entry's name, when the legend is too long for it
//   data-section-icon    a name from ICONS, or `agent:<id>` for the mark of a
//                        harness or a site, which a plugin's card has by default
//   data-section-need    what this section needs from the user, in a sentence
import { esc } from './core.js';
import { reducedMotion } from './motion.js';
import { harnessMark, SITE_MARKS } from './agent-marks.js';

const ICON_ATTRS = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
const ICONS = {
  sidebar: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9.5 4v16"/>',
  gauge: '<path d="M4.5 18a9 9 0 1 1 15 0"/><path d="m12 14 4-4.5"/>',
  github: '<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="8" r="2.5"/><path d="M6 8.5v7M18 10.5c0 4-6 3-10 5.5"/>',
  key: '<circle cx="8" cy="15" r="4.5"/><path d="m11.2 11.8 8.3-8.3M16 7l3 3"/>',
  connect: '<path d="M7 18a4.5 4.5 0 0 1-.6-9 6 6 0 0 1 11.4 1.3A3.9 3.9 0 0 1 17.5 18Z"/>',
  phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
  laptop: '<rect x="4.5" y="4.5" width="15" height="10.5" rx="1.8"/><path d="M2.5 19h19"/>',
  sync: '<path d="M20 7v5h-5M4 17v-5h5"/><path d="M18.4 9.5A7 7 0 0 0 6 8.2M5.6 14.5A7 7 0 0 0 18 15.8"/>',
  agent: '<rect x="3" y="7" width="18" height="13" rx="3"/><path d="M12 7V3H9M8 13v2m8-2v2"/>',
  motion: '<path d="M4 7h11M4 12h7M4 17h9"/><path d="m16 9 5 3.5-5 3.5Z"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18h1.5a2.5 2.5 0 0 0 0-5H12a2 2 0 0 1 0-4h4a5 5 0 0 0 5-5c0-2.2-4-4-9-4Z"/><path d="M7.5 10.5h.1M10.5 7.5h.1M15 7.5h.1"/>',
  plug: '<path d="M9 3v4M15 3v4M6 7h12v4a6 6 0 0 1-12 0ZM12 17v4"/>',
  merge: '<circle cx="6" cy="6" r="3"/><circle cx="18" cy="18" r="3"/><path d="M6 9v12M6 9a9 9 0 0 0 9 9"/>',
  workspace: '<rect x="2.5" y="4" width="19" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/>',
  deploy: '<path d="M12 16V3m-5 5 5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
  trash: '<path d="M3 6h18M9 6V3h6v3M5 6l1 14a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-14m-9 4v7m4-7v7"/>',
};

function iconHtml(name = '') {
  const id = name.startsWith('agent:') ? name.slice(6) : '';
  const mark = id && (harnessMark(id) || SITE_MARKS[id])?.[1];
  if (mark) return `<span class="settings-jump-mark" aria-hidden="true">${mark}</span>`;
  return `<svg ${ICON_ATTRS}>${ICONS[name] || ICONS.plug}</svg>`;
}

// The page's frame: the list, the menu it folds into, and the sections.
export function settingsSectionsHtml(label, sections) {
  return `<nav class="settings-jump" aria-label="${esc(label)}">
      <p class="settings-jump-title">Jump to</p>
      <div class="settings-jump-links" data-section-links></div>
    </nav>
    <details class="settings-jump-menu">
      <summary><svg ${ICON_ATTRS}><path d="M8 6h13M8 12h13M8 18h13M3 6h.1M3 12h.1M3 18h.1"/></svg><span>Jump to section</span><svg class="settings-jump-chevron" ${ICON_ATTRS}><path d="m6 9 6 6 6-6"/></svg></summary>
      <nav aria-label="${esc(label)}"><div class="settings-jump-links" data-section-links></div></nav>
    </details>
    <div class="settings-sections-main">${sections}</div>`;
}

// A titled run of cards, for a page with too many to list flat.
export function settingsSectionGroupHtml(id, title, cards, { tools = '', lead = '', attrs = '' } = {}) {
  return `<section class="settings-section-group" data-section-group aria-labelledby="${id}-title"${attrs}>
      <div class="settings-group-head"><h2 id="${id}-title">${esc(title)}</h2>${tools}</div>
      ${lead}
      ${cards}
    </section>`;
}

// One setting across a card: what it is on the left, its control on the
// right. The control carries its own name for a screen reader, so the name
// drawn here is for the eye alone.
export function settingsRowHtml(label, control, { hint = '', hintId = '', controlClass = '' } = {}) {
  return `<div class="settings-row">
      <div class="settings-row-text">
        <p class="settings-row-label" aria-hidden="true">${esc(label)}</p>
        ${hint ? `<p class="settings-hint"${hintId ? ` id="${hintId}"` : ''}>${hint}</p>` : ''}
      </div>
      <div class="settings-row-control settings-field${controlClass ? ` ${controlClass}` : ''}">${control}</div>
    </div>`;
}

// Folds left open, by id, so a redraw of the page brings them back as they
// were. Leaving Settings forgets them (hideSettings).
const openFolds = new Set();
// Rows closed by hand since the page was linked to, which a redraw must not
// open again on the strength of the address alone.
const closedFolds = new Set();
export const settingsFoldClosed = id => closedFolds.has(id);
export function forgetSettingsFolds() {
  openFolds.clear();
  closedFolds.clear();
}
globalThis.window?.addEventListener?.('hashchange', () => closedFolds.clear(), true);

// `toggle` does not bubble, so one listener catches it on the way down.
globalThis.document?.addEventListener?.('toggle', event => {
  const fold = event.target;
  if (!fold.matches?.('orc-accordion.settings-fold')) return;
  const id = fold.dataset.fold;
  if (fold.open) {
    openFolds.add(id);
    closedFolds.delete(id);
  } else {
    openFolds.delete(id);
    closedFolds.add(id);
  }
}, true);

// Closing a row near the foot of the page can leave the page too short for
// where it is scrolled, and the browser then moves the row away from the
// pointer. The panel keeps just enough height for that place, and gives it up
// as the page is scrolled back.
let heldHeight = null;
function holdScrollPlace(fold) {
  const view = document.getElementById('settings-view');
  const panel = fold.closest('.settings-panel');
  if (!view || !panel) return;
  heldHeight?.abort();
  heldHeight = new AbortController();
  const { signal } = heldHeight;
  // The height these are measured in is rounded, so a held page needs a little
  // more: a pixel short, the browser would scroll it, and each scroll would
  // give up another pixel.
  const around = view.scrollHeight - panel.offsetHeight - view.clientHeight - 2;
  let place = view.scrollTop;
  const hold = () => { panel.style.minHeight = `${Math.max(0, Math.ceil(place) - around)}px`; };
  hold();
  view.addEventListener('scroll', () => {
    if (view.scrollTop >= place) return;
    place = view.scrollTop;
    hold();
  }, { signal, passive: true });
}
globalThis.document?.addEventListener?.('click', event => {
  const fold = event.target.closest?.('orc-accordion.settings-fold[open]');
  if (fold && event.composedPath().some(node => node.part?.contains('summary'))) holdScrollPlace(fold);
}, true);

// A row that opens in place: its name on the left, what it is set to on the
// right, and the settings it holds under it. Find in page cannot see inside a
// closed one, so the row has to say its value. `id` is also the address a deep
// link uses (revealSettingsAnchor). `value` is HTML; paint a later one with
// setSettingsFoldValue. `hint` is a line under the name, and `open` is for a
// page that keeps its own record of what is open.
export function settingsFoldHtml(id, label, value, body, { attrs = '', hint = '', className = '', open = openFolds.has(id) } = {}) {
  return `<orc-accordion class="settings-fold${className ? ` ${className}` : ''}" data-fold="${esc(id)}" data-settings-anchor="${esc(id)}"${open ? ' open' : ''}${attrs}>
      <span class="settings-fold-summary" slot="summary"><span class="settings-fold-text"><span class="settings-fold-name">${esc(label)}</span>${hint ? ` <span class="settings-fold-hint">${esc(hint)}</span>` : ''}</span> <span class="settings-fold-value">${value}</span></span>
      ${body}
    </orc-accordion>`;
}

export function setSettingsFoldValue(id, html) {
  const host = document.querySelector(`.settings-fold[data-fold="${id}"] .settings-fold-value`);
  if (host && host.innerHTML !== html) host.innerHTML = html;
}

// A choice of two or three on one row, with one hint: the picked option's own,
// or `hint` (HTML) when the same words hold for all of them.
export function settingsChoiceHtml(id, label, value, options, { hint = '' } = {}) {
  const picked = options.find(option => option.value === value) || options[0];
  return settingsRowHtml(label, `<orc-segmented id="set-${id}" label="${esc(label)}" aria-describedby="hint-${id}" value="${esc(value)}">
        ${options.map(option => `<button type="button" value="${esc(option.value)}">${esc(option.label)}</button>`).join('')}
      </orc-segmented>`, { hint: hint || esc(picked.hint), hintId: `hint-${id}` });
}

// Puts that hint on the option in use, for a caller that sets the choice itself.
export function paintSettingsChoice(id, options) {
  const picked = options.find(option => option.value === document.getElementById(`set-${id}`)?.value);
  if (picked) document.getElementById(`hint-${id}`).textContent = picked.hint;
}
export function followSettingsChoice(id, options) {
  document.getElementById(`set-${id}`)?.addEventListener('change', () => paintSettingsChoice(id, options));
}

const shown = node => node.getClientRects().length > 0;

// Only the outermost card is a section: a card inside another belongs to it.
const SECTION = '.settings-card, [data-section]';

// What a jump to a card brings to the top: a group's first card brings its
// group, so the heading stays in view above it.
export function sectionTop(card) {
  const group = card.closest('[data-section-group]');
  return group && [...group.querySelectorAll(SECTION)].find(shown) === card ? group : card;
}

function readSections(main, hrefOf) {
  return [...main.querySelectorAll(SECTION)].filter(card => shown(card) && !card.parentElement.closest(SECTION)).map(card => {
    const legend = card.querySelector('.settings-label');
    const id = card.dataset.section || card.dataset.settingsAnchor || card.id;
    return {
      id, card, legend,
      href: hrefOf(id),
      label: card.dataset.sectionLabel || legend?.textContent.trim() || '',
      icon: card.dataset.sectionIcon || (card.dataset.pluginAccount ? `agent:${card.dataset.pluginAccount}` : ''),
      need: card.dataset.sectionNeed || card.dataset.loginNeed || '',
      group: card.closest('[data-section-group]')?.querySelector('.settings-group-head h2')?.textContent || '',
    };
  }).filter(section => section.id && section.label);
}

function linksHtml(sections) {
  let group = '';
  return sections.map(section => {
    const heading = section.group && section.group !== group ? `<p class="settings-jump-group">${esc(section.group)}</p>` : '';
    group = section.group;
    return `${heading}<a class="cp-key" href="${esc(section.href)}" data-section-link="${esc(section.id)}"${section.need ? ` title="${esc(section.need)}"` : ''}>${iconHtml(section.icon)}<span>${esc(section.label)}</span>${section.need ? '<i class="settings-jump-need" aria-hidden="true"></i><span class="sr-only"> needs you</span>' : ''}</a>`;
  }).join('');
}

// A jump rests a section's top a little under the top of the view; this line
// is far enough below it that the section is the one being read.
const READING_LINE = 88;
const SETTLE_MS = 150;
// How long a jump is kept true while cards above it are still arriving.
const HOLD_MS = 2500;

// Settings draws its pages again without closing the old ones, and theirs
// would go on listening to the view they share.
const mounted = new Set();

// `hrefOf` gives a section's address from its id, for a click that opens it
// somewhere else.
export function mountSettingsSections(root, hrefOf) {
  const main = root?.querySelector('.settings-sections-main');
  const scroller = root?.closest('#settings-view');
  if (!main || !scroller || root.dataset.sections) return;
  root.dataset.sections = '1';
  for (const page of mounted) if (!page.root.isConnected) page.stop();
  const menu = root.querySelector('.settings-jump-menu');
  const nav = menu.querySelector('nav');
  const actions = scroller.querySelector('#settings-actions');
  const lists = [...root.querySelectorAll('[data-section-links]')];
  const gone = new AbortController();
  const { signal } = gone;
  let sections = [];
  let painted = '';
  let lit = null;
  // A picked section outranks the page's position: a short one near the foot
  // cannot reach the reading line. It keeps the light until the page is
  // scrolled by hand.
  let picked = null;
  let settle = 0;
  let held = null;
  let holding = 0;

  const light = id => {
    lit = id;
    for (const link of root.querySelectorAll('[data-section-link]')) {
      if (link.dataset.sectionLink === id) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
  };
  // Over the last screenful the line slides down to the foot of the view, so
  // sections too low to reach the top still light in turn.
  const reading = () => {
    const box = scroller.getBoundingClientRect();
    const end = scroller.scrollHeight - scroller.clientHeight;
    const reach = scroller.clientHeight - READING_LINE;
    const slide = end > 0 ? Math.max(0, 1 - (end - scroller.scrollTop) / Math.min(reach, end)) : 0;
    const line = box.top + READING_LINE + reach * slide;
    let current = sections[0];
    for (const section of sections) if (section.card.getBoundingClientRect().top <= line) current = section;
    return current?.id;
  };
  // The sticky menu can open below the header or at the very top. Keep its
  // own list scrollable down to the last link, clear of a growing save bar.
  const fitMenu = (makeRoom = false) => {
    if (!menu.open || !menu.offsetHeight) return;
    const view = scroller.getBoundingClientRect();
    const bottom = view.bottom - (actions?.offsetHeight || 0);
    const room = bottom - nav.getBoundingClientRect().top - 8;
    // In landscape even one link may not fit. Move up only on open or
    // resize, never against a scroll, and stop when the menu pins.
    const minRoom = 3 * 44;
    const lift = makeRoom && room < minRoom ? Math.min(minRoom - room, menu.getBoundingClientRect().top - view.top) : 0;
    if (lift > 0) scroller.scrollTop += lift;
    nav.style.maxHeight = `${Math.max(0, room + lift)}px`;
  };
  const sync = () => {
    if (!sections.length) return;
    fitMenu();
    const id = picked && sections.some(section => section.id === picked) ? picked : reading();
    if (id !== lit) light(id);
  };
  const draw = () => {
    // Nothing is shown while Settings is behind another page, which would
    // empty the list. Its own size tells when it is back.
    if (!shown(main)) return;
    sections = readSections(main, hrefOf);
    const html = linksHtml(sections);
    if (html !== painted) {
      painted = html;
      const focused = root.contains(document.activeElement) ? document.activeElement.closest('[data-section-link]') : null;
      const list = focused?.closest('[data-section-links]');
      // WebKit resets the list to the top even if just a status dot changed.
      for (const node of lists) {
        const pane = node.parentElement;
        const top = pane.scrollTop;
        const atEnd = top > 0 && pane.scrollHeight - pane.clientHeight - top < 1;
        node.innerHTML = html;
        if (top) pane.scrollTop = atEnd ? pane.scrollHeight : top;
      }
      lit = null;
      if (focused) [...list.children].find(node => node.dataset.sectionLink === focused.dataset.sectionLink)?.focus({ preventScroll: true });
    }
    sync();
  };

  // One frame answers everything asked since the last, so a redraw is not lost
  // to a scroll already waiting. Drawing the list places the light as well.
  let frame = 0;
  let stale = false;
  const schedule = redraw => {
    stale = stale || redraw;
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!root.isConnected) return stop();
      const redrawn = stale;
      stale = false;
      if (redrawn) draw();
      else sync();
    });
  };
  // Cards are added, hidden, named and marked by whoever owns them.
  const watch = new MutationObserver(() => schedule(true));
  watch.observe(root, {
    subtree: true, childList: true, attributes: true,
    attributeFilter: ['hidden', 'data-section-need', 'data-login-need', 'data-section-label'],
  });
  // A jump is kept true while cards are still being drawn above it, since
  // WebKit does not hold the page still. The next press or key ends it.
  const letGo = () => {
    held = null;
    clearTimeout(holding);
  };
  const land = () => sectionTop(held).scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
  const sized = new ResizeObserver(() => {
    if (held) land();
    fitMenu(true);
    schedule(true);
  });
  sized.observe(main);
  const stop = () => {
    gone.abort();
    watch.disconnect();
    sized.disconnect();
    clearTimeout(settle);
    letGo();
    mounted.delete(page);
  };
  const page = { root, stop };
  mounted.add(page);

  const release = () => {
    picked = null;
    letGo();
  };
  const pick = id => {
    picked = id;
    light(id);
  };
  const jumpTo = card => {
    letGo();
    held = card;
    holding = setTimeout(letGo, HOLD_MS);
    land();
  };
  for (const type of ['pointerdown', 'keydown']) root.addEventListener(type, letGo, { passive: true, signal });
  root.addEventListener('click', event => {
    const link = event.target.closest('[data-section-link]');
    // A modified click opens the section's own address, as any link does.
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.button) return;
    event.preventDefault();
    const section = sections.find(item => item.id === link.dataset.sectionLink);
    if (!section) return;
    if (menu.open) menu.open = false;
    pick(section.id);
    jumpTo(section.card);
    const heading = section.legend || section.card;
    if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
    // WebKit can ring a heading focused by a mouse press. Only a key does it.
    heading.toggleAttribute('data-quiet-focus', event.detail > 0);
    heading.focus({ preventScroll: true });
  }, { signal });
  // A deep link lights the section it landed in.
  root.addEventListener('orc:settings-anchor', event => {
    draw();
    const section = sections.find(item => item.card.contains(event.target));
    if (section) pick(section.id);
  }, { signal });
  menu.addEventListener('toggle', () => {
    if (menu.open) {
      sized.observe(scroller);
      if (actions) sized.observe(actions);
    } else {
      sized.unobserve(scroller);
      if (actions) sized.unobserve(actions);
    }
  }, { signal });
  menu.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !menu.open) return;
    event.preventDefault();
    event.stopPropagation();
    menu.open = false;
    menu.querySelector('summary').focus();
  }, { signal });
  document.addEventListener('pointerdown', event => {
    if (menu.open && !menu.contains(event.target)) menu.open = false;
  }, { signal });
  scroller.addEventListener('scroll', () => {
    clearTimeout(settle);
    settle = setTimeout(() => schedule(false), SETTLE_MS);
    schedule(false);
  }, { passive: true, signal });
  for (const type of ['wheel', 'touchmove']) scroller.addEventListener(type, release, { passive: true, signal });
  // The scrollbar, and a middle press on Windows, scroll without a wheel. A
  // press inside a section leaves the light where it is.
  scroller.addEventListener('pointerdown', event => {
    if (event.target === scroller || event.button === 1) release();
  }, { signal });
  scroller.addEventListener('keydown', event => {
    if (/^(?:Arrow(?:Up|Down)|Page(?:Up|Down)|Home|End| )$/.test(event.key)) release();
  }, { signal });
  draw();
}
