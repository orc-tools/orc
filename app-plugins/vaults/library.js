// The Vaults page: every vault, and every plugin that brought a folder, as
// folders of clear plastic or a list.
import { announce, esc } from '/js/core.js';
import { chooseView, chosenView } from './features.js';
import { vaultIcon, vaultIconHue, vaultMark } from './icons.js';
import { icon, moreMenu, motif, printIndex, searchBox } from './parts.js';
import { listed } from './things.js';
import { vaultPageUrl } from './vault-helpers.js';

const SORTS = { recent: 'Recent', name: 'Name' };
const PREFERENCES = 'orc.projects.library';
// A page is drawn this wide and shrunk to its folder.
const PAGE_WIDTH = 860;

// Where a folder's tab comes down to its edge.
const SHOULDER = `<svg class="vf-shoulder" viewBox="0 0 34 28" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0C11 0 13.5 4.5 17 12.5L19.5 18C23 26 26 28 34 28H0Z"/></svg>`;
const printHtml = key => `<svg class="vf-print" viewBox="-88 -58 176 116" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <g fill="none" stroke="currentColor" stroke-width=".9">${motif(printIndex(key))}</g></svg>`;

/** What a thing says of itself, with a dot when something is going on. */
export const statusHtml = ({ tone, text }) => `<span class="vf-status${tone ? ` pf-${tone}` : ''}">${tone ? '<i class="pf-dot"></i>' : ''}${esc(text)}</span>`;

/** The button that puts a thing in the sidebar, pressed while it is there. */
export const pinHtml = thing => (thing.pinned === null ? '' : `<button type="button" class="vault-pin" data-thing-act="pin" aria-pressed="${thing.pinned}"
  aria-label="Show ${esc(thing.name)} in the sidebar" title="${thing.pinned ? 'Take out of the sidebar' : 'Show in the sidebar'}">${icon('pin')}</button>`);

function menuHtml(thing) {
  const act = name => `data-thing-act="${name}"`;
  if (thing.kind === 'plugin') {
    const rows = [...(thing.settings ? [[act('settings'), 'Plugin settings', 'settings']] : []),
      ...(thing.removable ? [[act('remove'), 'Remove from Vaults', 'close']] : [])];
    return rows.length ? moreMenu(`Actions for ${thing.name}`, rows) : '';
  }
  return moreMenu(`Actions for ${thing.name}`, [
    ...(thing.vault.work ? [[act('look'), 'Name and icon', 'edit'], [act('done'), thing.done ? 'Bring back' : 'Mark done', 'check']] : []),
    [act('settings'), 'Settings', 'settings'], [act('delete'), 'Delete vault', 'trash']]);
}

const nameHtml = thing => (thing.href ? `<a class="vf-name" href="${esc(thing.href)}">${esc(thing.name)}</a>` : `<span class="vf-name">${esc(thing.name)}</span>`);

const pageMode = () => document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';

// Folders and the command palette show the page without running its scripts
// or letting it take focus. A hidden preview pane need not load the page.
export function vaultPreviewHtml({ page, slug }, mode = pageMode()) {
  if (!page?.exists || !slug) return '';
  return `<iframe class="vf-preview" tabindex="-1" inert aria-hidden="true" sandbox="" referrerpolicy="no-referrer"
    loading="lazy" src="${esc(vaultPageUrl(slug, page.version, mode))}"></iframe>`;
}
function drawPrint(sheet, key) {
  sheet.classList.add('is-print');
  sheet.innerHTML = printHtml(key);
}
async function drawPlugin(sheet, { folder, id }, mode, signal) {
  const host = document.createElement('div');
  host.className = 'vf-host';
  host.inert = true;
  host.setAttribute('aria-hidden', 'true');
  // Its print is behind it, for as long as it draws nothing.
  drawPrint(sheet, `plugin:${id}`);
  sheet.append(host);
  try {
    await folder.draw(host, { mode, signal });
  } catch (error) {
    if (signal.aborted) return;
    console.warn('Could not draw the folder of', id, error);
    host.replaceChildren();
  }
}

// What sits in a folder: the top of a vault's page, its print until it has
// one, and what a plugin draws. `key` changes when it has to be drawn again.
function sheetOf(thing) {
  const mode = pageMode();
  if (thing.kind === 'plugin') return { key: `${thing.plugin.folder.made}:${mode}`, draw: (sheet, signal) => drawPlugin(sheet, thing.plugin, mode, signal) };
  const { page, slug } = thing.vault;
  if (!page?.exists || !slug) return { key: 'print', draw: sheet => drawPrint(sheet, thing.key) };
  return { key: `${page.version}:${mode}`, draw: sheet => { sheet.innerHTML = vaultPreviewHtml(thing.vault, mode); } };
}

// A project that a preview of Orc has not brought in shows, and opens nothing.
const waitingThing = ({ name }) => ({ key: `waiting:${name}`, kind: 'waiting', vault: {}, name, href: '', tag: '', words: '', updatedAt: '', done: false, pinned: null,
  icon: size => vaultIcon({ name }, size), mark: () => vaultMark({ name }), hue: vaultIconHue({ name }), chroma: .03, status: { tone: '', text: 'Not a vault here yet' } });

// The link covers the folder, and what else can be pressed sits over it.
function folderNode() {
  const item = document.createElement('li');
  item.className = 'vf';
  item.innerHTML = `<a class="vf-open"></a><div class="vf-top"><span class="vf-tab"><span></span>${SHOULDER}</span><span class="vf-acts"></span></div>
    <div class="vf-art"><i class="vf-paper is-far"></i><i class="vf-paper"></i><div class="vf-sheet"></div><div class="vf-pocket"></div></div>`;
  return item;
}

const EMPTY = `<section class="pf-empty"><h2>Make your first vault</h2>
  <p>A page of your own for anything you keep coming back to. Say what it is for, and its chat builds it, changes it and starts runs for it.</p></section>`;

/**
 * Builds the page in `host`. `act(name, thing)` does what a button asks: 'new'
 * and 'retry', or a thing's 'pin', 'look', 'done', 'settings', 'remove' and 'delete'.
 */
export function openLibrary({ host, signal, act }) {
  const state = { search: '', sort: 'recent', doneOpen: false };
  try {
    const kept = JSON.parse(localStorage.getItem(PREFERENCES)) || {};
    if (kept.sort === 'name') state.sort = 'name';
    state.doneOpen = Boolean(kept.doneOpen);
  } catch {}
  const keep = () => { try { localStorage.setItem(PREFERENCES, JSON.stringify({ sort: state.sort, doneOpen: state.doneOpen })); } catch {} };
  let data = null, problem = '', all = [], scroll = 0;

  const node = document.createElement('div');
  node.className = 'pj-scroll vault-library';
  node.innerHTML = `<div class="pf-page pf-library"><header class="pf-head"><h1 id="vaults-title" tabindex="-1">Vaults</h1>
      ${searchBox('vault-search', 'Search vaults')}
      <div class="pf-tools">
        <orc-select size="compact" id="vault-sort" aria-label="Sort vaults">${Object.entries(SORTS).map(([key, label]) =>
    `<option value="${key}"${state.sort === key ? ' selected' : ''}>${label}</option>`).join('')}</orc-select>
        <div class="pf-view" role="group" aria-label="View">${[['folders', 'folder', 'Folders'], ['list', 'list', 'List']].map(([view, mark, label]) =>
    `<button type="button" data-view="${view}" aria-label="${label}" title="${label}">${icon(mark)}</button>`).join('')}</div>
        <button type="button" class="cmp-btn cmp-btn-primary" id="vault-new-open" data-library-act="new">${icon('plus')}<span>New vault</span></button>
      </div></header>
    <div class="pf-results"><div class="vault-library-said" role="status"></div>
      <ul class="vf-grid" role="list"></ul>
      <ul class="pf-list vault-rows" role="list"></ul>
      <details class="pf-block pf-done"><summary>${icon('right')}<b>Done</b><span class="pf-num"></span></summary><ul class="pf-list vault-rows" role="list"></ul></details>
    </div></div>`;
  const [said, grid, list, doneBlock] = node.querySelector('.pf-results').children;
  const doneList = doneBlock.querySelector('ul'), search = node.querySelector('#vault-search');

  // ---- A page in its folder ----

  // Each is drawn as its folder comes near, and stays drawn.
  const near = new IntersectionObserver(entries => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      near.unobserve(target);
      target.classList.remove('is-print');
      target.drawing = new AbortController();
      target.draw(target, target.drawing.signal);
    }
  }, { rootMargin: '300px' });
  function clear(sheet) {
    near.unobserve(sheet);
    sheet.drawing?.abort();
  }
  const sized = new ResizeObserver(() => {
    const width = grid.querySelector('.vf-sheet')?.clientWidth;
    if (width) grid.style.setProperty('--vf-scale', width / PAGE_WIDTH);
  });
  sized.observe(grid);
  signal.addEventListener('abort', () => {
    near.disconnect();
    sized.disconnect();
    grid.querySelectorAll('.vf-sheet').forEach(clear);
  }, { once: true });

  // ---- Drawing ----

  // Only what changed is drawn again, so a page never loads twice and an open
  // menu, a press and the focus stay where they are.
  function fill(part, html) {
    if (part.drawn === html || part.querySelector('orc-menu[open]')) return;
    const at = part.contains(document.activeElement) && document.activeElement;
    const held = at && (at.dataset.thingAct ? `[data-thing-act="${at.dataset.thingAct}"]` : at.matches('.vf-name') ? '.vf-name' : '.pf-more');
    part.drawn = html;
    part.innerHTML = html;
    if (held) part.querySelector(held)?.focus({ preventScroll: true });
  }
  function drawFolder(item, thing) {
    const [link, top, art] = item.children, [tab, acts] = top.children, sheet = art.children[2], wanted = sheetOf(thing);
    item.style.setProperty('--vf-hue', thing.hue);
    item.style.setProperty('--vf-chroma', thing.chroma);
    item.classList.toggle('is-gate', thing.status.tone === 'gate');
    link.hidden = !thing.href;
    if (link.getAttribute('href') !== thing.href) link.setAttribute('href', thing.href);
    link.setAttribute('aria-label', thing.name);
    if (sheet.shows !== wanted.key) {
      clear(sheet);
      sheet.shows = wanted.key;
      sheet.draw = wanted.draw;
      near.observe(sheet);
    }
    fill(tab.firstElementChild, statusHtml(thing.status));
    fill(acts, `${pinHtml(thing)}${thing.href ? menuHtml(thing) : ''}`);
    fill(art.lastElementChild, `${thing.mark()}<b class="vf-name"${thing.href ? ' aria-hidden="true"' : ''}>${esc(thing.name)}</b>${thing.tag ? `<span class="vf-tag">${esc(thing.tag)}</span>` : ''}`);
  }
  const drawRow = (item, thing) => fill(item, `${thing.icon(28)}${nameHtml(thing)}<span class="pf-path">${esc(thing.tag)}</span>${statusHtml(thing.status)}${pinHtml(thing)}${thing.href ? menuHtml(thing) : ''}`);

  function drawAll(host, wanted, make, draw) {
    const had = new Map([...host.children].map(item => [item.dataset.thing, item]));
    let after = null;
    for (const thing of [...wanted].reverse()) {
      const item = had.get(thing.key) || make(thing);
      item.dataset.thing = thing.key;
      had.delete(thing.key);
      if (item.parentElement !== host || item.nextElementSibling !== after) host.insertBefore(item, after);
      draw(item, thing);
      after = item;
    }
    for (const gone of had.values()) {
      gone.querySelectorAll('.vf-sheet').forEach(clear);
      gone.remove();
    }
  }

  function draw() {
    all = data ? [...listed(data), ...(data.waiting || []).map(waitingThing)] : [];
    const query = state.search.trim().toLowerCase(), folders = chosenView() === 'folders', row = () => document.createElement('li');
    const found = all.filter(thing => `${thing.name} ${thing.words}`.toLowerCase().includes(query));
    found.sort((a, b) => (state.sort === 'name' ? 0 : String(b.updatedAt).localeCompare(String(a.updatedAt))) || a.name.localeCompare(b.name));
    const open = found.filter(thing => !thing.done), done = found.filter(thing => thing.done);
    fill(said, !data ? (problem ? `<p class="pj-empty">${esc(problem)} <button type="button" class="pf-link" data-library-act="retry">Try again</button></p>` : '<p class="pj-empty is-waiting">Loading…</p>')
      : query && !found.length ? '<p class="pj-empty">Nothing matches.</p>'
        : !query && all.every(thing => thing.kind === 'plugin') ? EMPTY : '');
    for (const button of node.querySelectorAll('[data-view]')) button.setAttribute('aria-pressed', String(button.dataset.view === (folders ? 'folders' : 'list')));
    grid.hidden = !folders;
    list.hidden = folders || !open.length;
    drawAll(grid, folders ? open : [], folderNode, drawFolder);
    drawAll(list, folders ? [] : open, row, drawRow);
    drawAll(doneList, done, row, drawRow);
    doneBlock.hidden = !done.length;
    doneBlock.open = Boolean(query) || state.doneOpen;
    doneBlock.querySelector('.pf-num').textContent = done.length;
  }

  node.addEventListener('click', event => {
    const pressed = event.target.closest('[data-thing-act], [data-library-act], [data-view]');
    if (!pressed) return;
    const { thingAct, libraryAct, view } = pressed.dataset;
    if (view) {
      chooseView(view);
      draw();
      announce(view === 'list' ? 'Showing a list.' : 'Showing folders.');
    } else if (libraryAct) act(libraryAct);
    else act(thingAct, all.find(thing => thing.key === pressed.closest('[data-thing]').dataset.thing));
  });
  node.addEventListener('change', ({ target }) => {
    if (target.id !== 'vault-sort') return;
    state.sort = target.value;
    keep();
    draw();
  });
  search.addEventListener('input', () => {
    state.search = search.value;
    draw();
  });
  search.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.isComposing || !search.value) return;
    event.preventDefault();
    search.value = state.search = '';
    draw();
  });
  // A search opens the block itself, which is not how the user left it.
  doneBlock.addEventListener('toggle', () => {
    if (state.search.trim() || state.doneOpen === doneBlock.open) return;
    state.doneOpen = doneBlock.open;
    keep();
  });

  return {
    /** Shows the page with `next`, /api/vaults as last read, or why there is none. */
    show(next, error = '') {
      [data, problem] = [next, error];
      const arriving = !node.isConnected;
      if (arriving) host.append(node);
      draw();
      if (arriving) node.scrollTop = scroll;
    },
    /** A pin, a plugin or Orc's mode changed. */
    refresh() { if (node.isConnected) draw(); },
    /** The sheet of the folder at `key`, for the screen it opens to grow from. */
    sheet: key => (node.isConnected && !grid.hidden ? grid.querySelector(`[data-thing="${CSS.escape(key)}"] .vf-sheet`) : null),
    hide() {
      if (!node.isConnected) return;
      scroll = node.scrollTop;
      node.remove();
    },
  };
}
