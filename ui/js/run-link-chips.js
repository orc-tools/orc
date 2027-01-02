// The run header's linked runs: one chip for each kind of link. A single link
// names its run and opens it. Several share a chip that counts them, and
// pressing it opens a menu of those runs by title and state.
import { LINK_TYPE_INVERSE_LABELS, LINK_TYPE_LABELS, dotHtml, esc, runById } from './core.js';
import { presentRun } from './run-presentation.js';
import { bindContextMenu, hideContextMenu, placeContextMenu } from './context-menu.js';

// Phosphor "link" (regular weight, matches the GEAR_ICON convention
// of a single fill path) — the one visual cue that a header badge is a run
// link, not another kind of chip. The type label text (not color) is what
// distinguishes related/blocked-by/superseded-by.
const LINK_ICON = '<svg width="12" height="12" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M137.54,186.36a8,8,0,0,1,0,11.31l-9.94,10A56,56,0,0,1,48.38,128.4L72.5,104.28A56,56,0,0,1,149.31,102a8,8,0,1,1-10.64,12,40,40,0,0,0-54.85,1.63L59.7,139.72a40,40,0,0,0,56.58,56.58l9.94-9.95A8,8,0,0,1,137.54,186.36Zm70.08-138a56.08,56.08,0,0,0-79.22,0l-9.94,9.95a8,8,0,0,0,11.32,11.31l9.94-9.94a40,40,0,0,1,56.58,56.58L172.18,140.4A40,40,0,0,1,117.33,142,8,8,0,1,0,106.69,154a56,56,0,0,0,76.81-2.29l24.12-24.12A56.08,56.08,0,0,0,207.62,48.38Z"/></svg>';
const CHEVRON = '<svg class="run-links-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

const titleOf = run => run.meta?.title || run.id;

// A target missing from the local `runs` list (deleted run) degrades to an
// inert muted chip — the header must never break on a dangling link.
// `titleClass` is sr-only where the label already tells the run apart.
function linkBadgeHtml(label, targetId, titleClass = '') {
  const target = runById(targetId);
  if (!target) {
    // Not focusable (nothing to navigate to) — the reason still needs to reach
    // screen-reader users, not just mouse hover, so it's sr-only text, not
    // only the title attribute.
    return `<orc-chip class="link-badge link-badge-muted" title="${esc(label)} — this run is no longer available">${LINK_ICON}${esc(label)}<span class="sr-only"> (run no longer available)</span></orc-chip>`;
  }
  const title = titleOf(target);
  // The accessible name is the slotted text, not an aria-label: the label would
  // sit on the host and never reach the <a> inside the shadow root.
  return `<orc-chip class="link-badge" href="#${encodeURIComponent(targetId)}" title="${esc(label)}: ${esc(title)}">${LINK_ICON}<span class="link-badge-name">${esc(label)}<span class="${titleClass}">: ${esc(title)}</span></span></orc-chip>`;
}

// The linked run ids under each label. Two runs that each link the other as
// related are one link to the reader.
function linkGroups(meta) {
  const groups = new Map();
  for (const [links, labels] of [[meta.links, LINK_TYPE_LABELS], [meta.linkedBy, LINK_TYPE_INVERSE_LABELS]]) {
    for (const link of Array.isArray(links) ? links : []) {
      if (!link?.runId || !link.type) continue;
      const label = labels[link.type] || link.type;
      if (!groups.has(label)) groups.set(label, new Set());
      groups.get(label).add(link.runId);
    }
  }
  return groups;
}

export function runLinkBadges(run) {
  const meta = run.meta || {};
  // A multi-repository run that split at Ship delivers through one child per
  // repository, so each child is one badge away.
  const split = Array.isArray(meta.splitChildren) ? meta.splitChildren : [];
  return [
    ...split.filter(c => c && c.runId && c.participantId)
      .map(c => linkBadgeHtml(`${c.participantId} run`, c.runId, 'sr-only')),
    ...[...linkGroups(meta)].map(([label, ids]) => ids.size === 1
      ? linkBadgeHtml(label, [...ids][0])
      : `<button type="button" class="run-links-chip" data-run-links="${esc(label)}" data-run-id="${esc(run.id)}" aria-haspopup="menu" aria-expanded="${openLabel === label}">${LINK_ICON}${esc(label)}: ${ids.size} runs${CHEVRON}</button>`),
  ];
}

// ---- The menu ---------------------------------------------------------------

let menu = null;
let openLabel = null;
// A pointer press on the chip of the open menu closes it (outside the menu),
// so the click that follows must not open it again.
let pressedOpenChip = false;

const chipFor = label => [...document.querySelectorAll('#links [data-run-links]')].find(chip => chip.dataset.runLinks === label);

// Runs still going come first; the rest keep the order they were linked in.
function menuRows(ids) {
  const found = ids.map(id => runById(id)).filter(Boolean).map(run => ({ run, ...presentRun(run) }));
  const rows = [...found.filter(row => row.unfinished), ...found.filter(row => !row.unfinished)].map(({ run, state }) =>
    `<a role="menuitem" tabindex="-1" href="#${encodeURIComponent(run.id)}" title="${esc(titleOf(run))}">${dotHtml(run.meta || {})}<span class="run-links-title">${esc(titleOf(run))}</span><span class="run-links-state">${esc(state.label)}</span></a>`);
  const gone = ids.length - found.length;
  if (gone) rows.push(`<button type="button" role="menuitem" tabindex="-1" aria-disabled="true">${gone} deleted run${gone === 1 ? '' : 's'}</button>`);
  return rows.join('');
}

function closeMenu({ refocus = false } = {}) {
  if (openLabel === null) return;
  const chip = chipFor(openLabel);
  openLabel = null;
  hideContextMenu(menu);
  chip?.setAttribute('aria-expanded', 'false');
  if (refocus) chip?.focus();
}

function openMenu(chip) {
  const label = chip.dataset.runLinks;
  const ids = linkGroups(runById(chip.dataset.runId)?.meta || {}).get(label);
  if (!ids) return;
  if (!menu) {
    menu = document.createElement('div');
    menu.id = 'run-links-menu';
    menu.className = 'orc-menu';
    menu.setAttribute('role', 'menu');
    menu.hidden = true;
    document.body.append(menu);
    bindContextMenu(menu, closeMenu);
    menu.addEventListener('click', event => { if (event.target.closest('a')) closeMenu(); });
  }
  menu.setAttribute('aria-label', `${label} runs`);
  menu.innerHTML = menuRows([...ids]);
  openLabel = label;
  const box = chip.getBoundingClientRect();
  placeContextMenu(menu, chip, box.left, box.bottom + 6);
  chip.setAttribute('aria-expanded', 'true');
}

// Registered before the menu's own outside-press listener, so it sees the
// menu still open.
document.addEventListener('pointerdown', event => {
  const chip = event.target.closest?.('#links [data-run-links]');
  pressedOpenChip = !!chip && chip.dataset.runLinks === openLabel;
}, true);

document.addEventListener('click', event => {
  const chip = event.target.closest?.('#links [data-run-links]');
  if (!chip) return;
  // A keyboard press has no pointer press before it.
  const closed = pressedOpenChip && event.detail !== 0;
  pressedOpenChip = false;
  if (closed) return;
  if (chip.dataset.runLinks === openLabel) closeMenu({ refocus: true });
  else openMenu(chip);
});

// A route away from the run takes its header, and so the menu, with it.
window.addEventListener('hashchange', () => closeMenu());
