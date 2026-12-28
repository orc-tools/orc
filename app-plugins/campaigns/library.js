import { LINEAR_MARK_SVG } from '/js/agent-marks.js';
import { esc } from '/js/core.js';
import { projectIconHtml } from '/js/filters.js';
import { chosenView, dueHtml, featuresOf, plural, projectHref, runsHtml } from './features.js';

const LINEAR_ICON = LINEAR_MARK_SVG.replace('<svg ', '<svg class="pj-linear-mark" ');

const paths = {
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  list: 'M8 6h12M8 12h12M8 18h12M3 6h.9M3 12h.9M3 18h.9',
  book: 'M5 20.5V5a2 2 0 0 1 2-2h12v14H7a2 2 0 0 0 0 4h12m-1-4v4M9 7h6',
  folder: 'M2.5 6a2 2 0 0 1 2-2h5l3 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2Z',
  right: 'm9 6 6 6-6 6',
  settings: 'M10 3h4l.5 2.3 2 .9 2-1.2 2.5 3-1.4 2 .5 2 2 1-.9 3.6-2.2.1-1.5 1.6.2 2.1-3.5 1.6-1.2-1.9h-2L9.6 22l-3.5-1.6.3-2.2-1.5-1.5-2.2-.1L2 13l2-1 .5-2-1.4-2 2.5-3 2 1.2 2-.9zM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0',
  down: 'm6 9 6 6 6-6',
  back: 'M20 12H4m6-6-6 6 6 6',
  up: 'M12 20V4M5 11l7-7 7 7',
  chat: 'M20.5 11.5c0 4.7-3.8 8-8.5 8a10 10 0 0 1-4.3-.9L3 20l1.5-4.4A8 8 0 0 1 3 11.5a8.75 8.25 0 0 1 17.5 0Z',
  file: 'M6 2.5h8l5 5v12A2 2 0 0 1 17 21.5H6a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2ZM13 3v5h5M8 12h7M8 16h5',
  decisions: 'M9 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3M9 3h6v4H9zM8.5 14l2.2 2.2 5-5',
  diagram: 'M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4m-6 4v-4h12v4',
  merge: 'M8 8v8M5.5 5.5a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0Zm0 13a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0ZM17 15a2.5 2.5 0 1 0 0 5 2.5 2.5 0 1 0 0-5ZM8 8c0 4 3 4 5 4s4 1 4 3',
  run: 'M12 3a9 9 0 1 0 9 9M16 4l.45.23M19.63 7.25l.2.38M10 8l6 4-6 4Z',
  ship: 'm12 2 10 10-10 10L2 12ZM12 8v5M12 16h.01',
  link: 'm9.5 14.5 5-5M7 11l-1.5 1.5a4.5 4.5 0 1 0 6.4 6.4l1.5-1.5M17 13l1.5-1.5a4.5 4.5 0 1 0-6.4-6.4l-1.5 1.5',
  edit: 'm4 16 13-13 4 4L8 20l-5 1ZM14 6l4 4',
  calendar: 'M3.5 6.5A1.5 1.5 0 0 1 5 5h14a1.5 1.5 0 0 1 1.5 1.5v13A1.5 1.5 0 0 1 19 21H5a1.5 1.5 0 0 1-1.5-1.5ZM8 3v4m8-4v4M4 10h16M8 14h2m4 0h2m-8 3h2',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  plus: 'M12 5v14M5 12h14',
  check: 'm5 12.5 4.5 4.5L19 7.5',
  close: 'M6 6l12 12M18 6 6 18',
  search: 'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0ZM16 16l4.5 4.5',
  hide: 'M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.500 6.500-9.500 6.500S2.500 12 2.500 12zM12 9.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5M4 4l16 16',
};

export function icon(name) {
  if (name === 'linear') return LINEAR_ICON;
  return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
}

// Until a logo is picked, a project whose screens a plugin brings wears the plugin's icon.
export const logoHtml = row => (row.group && !row.logo
  ? `<span class="project-icon pp-plugin-icon">${row.group.icon}</span>` : projectIconHtml(row.path, row.name));

// The key keeps a folder's print stable when it moves, is sorted or opens.
function printIndex(key) {
  let seed = 0;
  for (const ch of key) seed = (seed * 33 + ch.charCodeAt(0)) >>> 0;
  return (seed + 5) % 12;
}

function motif(index) {
  const repeat = (n, draw) => Array.from({length: n}, (_, i) => draw(i)).join('');
  switch (index) {
    case 0:
      return repeat(64, i => `<ellipse cx="57" rx="72" ry="45" transform="rotate(${i * 5.625 - 28}) translate(${(8 * Math.cos(i * Math.PI / 16)).toFixed(2)} 0) rotate(${(38 + 8 * Math.sin(i * Math.PI / 16)).toFixed(2)})"/>`);
    case 1:
    case 5:
      return repeat(32, i => `<rect x="-50" y="-50" width="100" height="100" rx="9" transform="scale(${(14 + i * 3.25) / 50}) rotate(${i * (index === 1 ? 2.5 : 6)})"/>`);
    case 3:
    case 8:
    case 11:
      return repeat(32, i => `<circle cx="${i * (index - 8) / 9}" r="${12 + i * 3.8}"/>`);
    case 10:
    case 6:
      return repeat(42, i => `<path stroke-width="1.8" d="M${-122 + i * 4} 110 C${-72 + i * 3} 65 ${-90 + i * 3} ${-80 + 3 * i} ${i * 3} ${-78 + i * 3} S135 34 155 -106"/>`);
    default:
      return repeat(40, i => `<ellipse cx="62" rx="65" ry="${18 + index * 3}" transform="rotate(${9 * i})"/>`);
  }
}

// A folder with a print on it. Closed, the print fills the right half and
// leaves the left for a name; open, it fills the folder.
export function cover(key, open = false) {
  const n = printIndex(String(key));
  const transform = open ? 'translate(200 112) scale(1.86)' : 'translate(333 112)';
  const edge = open ? 8 : 211;
  return `<svg class="pj-print pj-tone-${n}" viewBox="8 9 384 173" preserveAspectRatio="none" aria-hidden="true">
    <path d="M8 32V22Q8 9 21 9H98C112 9 111 28 127 28H379Q392 28 392 41V169Q392 182 379 182H21Q8 182 8 169Z" fill="var(--back)"/>
    <path d="M22 52V39 Q22 33 29 33H370Q378 33 378 40V52Z" fill="var(--paper)" opacity=".62"/>
    <path d="M16 52V43Q16 37 23 37H377Q384 37 384 43V52Z" fill="var(--paper)"/>
    <path d="M8 54Q8 42 21 42H379Q392 42 392 54V169Q392 182 379 182H21Q8 182 8 169Z" fill="var(--front)"/>
    <svg x="${edge}" y="42" width="${392 - edge}" height="140" viewBox="${edge} 42 ${392 - edge} 140" overflow="hidden">
      <g fill="none" stroke="var(--print)" stroke-width="1.15" transform="${transform}">${motif(n)}</g>
    </svg>
  </svg>`;
}

// One folder in a grid. `open` is the tag that opens it (a link or a button,
// with its attributes); `name` and `sub` are already safe HTML, and `caption`
// is what sits under the folder.
export function folder({ key, open, name, sub, caption, attrs = '' }) {
  const tag = open.split(' ')[0];
  return `<li class="pj-folder"${attrs}>
    <${open} class="pj-cover"><span class="pj-face">${cover(key)}<strong>${name}</strong><span>${sub}</span></span></${tag}>
    <div class="pj-caption">${caption}</div>
  </li>`;
}

export function searchBox(id, label, value = '') {
  return `<label class="cmp-search-box">${icon('search')}<input id="${id}" type="search" value="${esc(value)}"
    placeholder="${label}…" aria-label="${label}"></label>`;
}

// The switch between folders and a list.
export function viewSwitch(view = chosenView()) {
  const button = (value, mark, label) => `<button type="button" data-view="${value}" aria-pressed="${view === value}" aria-label="${label}" title="${label}">${icon(mark)}</button>`;
  return `<div class="pf-view" role="group" aria-label="View">${button('folders', 'folder', 'Folders')}${button('list', 'list', 'List')}</div>`;
}

export function progress(project) {
  const { total, merged } = project.runCounts || {};
  return total ? `${merged || 0} of ${total} merged` : 'No runs yet';
}

export function repoOptions(paths, selected, label) {
  return paths.map(path => `<option value="${esc(path)}"${path === selected ? ' selected' : ''}>${esc(label(path))}</option>`).join('');
}

export const MORE_ICON = '<svg slot="trigger" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>';
const SORTS = { recent: 'Recent', name: 'Name', deadline: 'Next deadline' };

function lastRun(row) {
  const days = row.lastRunAt ? Math.floor((Date.now() - new Date(row.lastRunAt).getTime()) / 86400000) : null;
  if (days === null || Number.isNaN(days)) return 'No runs yet';
  if (days < 1) return 'Last run today';
  if (days < 14) return `Last run ${plural(days, 'day')} ago`;
  if (days < 60) return `Last run ${plural(Math.floor(days / 7), 'week')} ago`;
  return `Last run ${plural(Math.floor(days / 30), 'month')} ago`;
}

function nextDeadline(row) {
  if (row.nextDeadline) {
    return `<a href="#campaigns/${encodeURIComponent(row.nextDeadline.slug)}">${esc(row.nextDeadline.name)}</a>${dueHtml(row.nextDeadline)}`;
  }
  return row.undated ? `<span>${esc(row.undated)}</span><span class="pf-quiet">No date</span>` : '<span class="pf-quiet">None</span>';
}

function projectRow(row) {
  const name = esc(row.name);
  const path = esc(row.path);
  return `<li data-project="${path}">
    ${logoHtml(row)}
    <a class="pf-title" href="${esc(projectHref(row.path))}" aria-label="${name}" aria-description="${path}">
      <span class="pf-name">${name}</span><span class="pf-path">${path}</span></a>
    <span class="${row.features ? 'pf-num' : 'pf-quiet'}">${row.features ? plural(row.features, 'feature') : 'No features'}</span>
    <div class="pf-next">${nextDeadline(row)}</div>
    <div class="pf-runs">${runsHtml(row.working, row.needsYou, lastRun(row))}</div>
    ${projectMenu(row)}
  </li>`;
}

function projectMenu(row) {
  const name = esc(row.name);
  const path = esc(row.path);
  return `<orc-menu class="pf-more" size="compact" no-chevron label="Actions for ${name}" trigger-label="Actions for ${name}">${MORE_ICON}
      <button type="button" role="menuitem" data-open-project="${path}">New run</button>
      <button type="button" role="menuitem" data-rename-project="${path}">Rename</button>
      <button type="button" role="menuitem" data-hide-project="${path}">${icon('hide')}Hide project</button>
    </orc-menu>`;
}

function projectFolder(row) {
  const path = esc(row.path);
  return folder({
    key: row.path,
    attrs: ` data-project="${path}"`,
    open: `a href="${esc(projectHref(row.path))}" title="${path}"`,
    name: esc(row.name),
    sub: row.features ? plural(row.features, 'feature') : 'No features',
    caption: `<div class="pf-runs">${runsHtml(row.working, row.needsYou, lastRun(row))}</div>${projectMenu(row)}
      ${row.nextDeadline || row.undated ? `<div class="pf-next">${nextDeadline(row)}</div>` : ''}`,
  });
}

function hiddenRow(row) {
  const state = row.working ? `${row.working} working` : row.needsYou ? plural(row.needsYou, 'needs you', 'need you')
    : lastRun(row).toLowerCase();
  return `<li>${logoHtml(row)}
    <div><span class="pf-name">${esc(row.name)}</span> <span class="pf-path">· ${esc(state)}</span></div>
    <button type="button" class="cmp-btn cmp-btn-compact" data-show-project="${esc(row.path)}" aria-label="Show ${esc(row.name)}">Show</button></li>`;
}

// Features whose project is no longer in Orc, or that never had one.
function strays(data, query) {
  const rows = (data.campaigns || []).filter(feature =>
    feature.name.toLowerCase().includes(query) && !(data.overview || []).some(project => featuresOf([feature], project).length));
  if (!rows.length) return '';
  return `<section class="pf-block"><h2>Features without a project</h2>
    <ul class="pf-list pf-strays" role="list">${rows.map(feature => `<li>
      <a class="pf-name" href="#campaigns/${encodeURIComponent(feature.slug)}">${esc(feature.name)}</a>
      <a class="pf-quiet" href="#campaigns/${encodeURIComponent(feature.slug)}/runs">Choose a project</a></li>`).join('')}</ul></section>`;
}

export function libraryResults(data, state) {
  const all = data.overview || [];
  const query = state.projectSearch.trim().toLowerCase();
  const matches = !query ? all : all.filter(row => row.name.toLowerCase().includes(query) || row.path.toLowerCase().includes(query));
  const shown = matches.filter(row => !row.hidden);
  const hidden = matches.filter(row => row.hidden);
  const unassigned = strays(data, query);
  if (query && !matches.length && !unassigned) return '<p class="pj-empty" role="status">No matching projects.</p>';
  if (state.sort === 'name') shown.sort((a, b) => a.name.localeCompare(b.name));
  else if (state.sort === 'deadline') {
    shown.sort((a, b) => (a.nextDeadline?.date || '9').localeCompare(b.nextDeadline?.date || '9'));
  } else shown.sort((a, b) => (b.lastRunAt || '').localeCompare(a.lastRunAt || ''));
  const view = chosenView();
  const list = !shown.length ? '' : view === 'folders' ? `<ul class="pj-grid pf-project-folders" role="list">${shown.map(projectFolder).join('')}</ul>`
    : `<ul class="pf-list pf-projects" role="list">
      <li class="pf-list-head" aria-hidden="true"><span></span><span>Project</span><span>Features</span><span>Next deadline</span><span>Runs</span><span></span></li>
      ${shown.map(projectRow).join('')}</ul>`;
  const body = list || (query ? '' : `<p class="pj-empty">${all.length ? 'Every project is hidden.' : 'No projects yet. Add one to start a run in it.'}</p>`);
  return `${body}
    ${hidden.length ? `<details class="pf-block pf-hidden"${query || state.showHidden ? ' open' : ''}>
      <summary>${icon('right')}<b>Hidden</b><span class="pf-num">${hidden.length}</span></summary>
      <ul class="pf-list" role="list">${hidden.map(hiddenRow).join('')}</ul></details>` : ''}
    ${unassigned}`;
}

// The Projects screen: every repository Orc has run work in, with what is
// due next and what is still moving in each.
export function library(data, state) {
  return `<div class="pf-page pf-library">
    <header class="pf-head"><h1 id="campaigns-title">Projects</h1>
      ${searchBox('pj-search', 'Search projects', state.projectSearch)}
      <div class="pf-tools">
        <orc-select size="compact" id="pj-sort" aria-label="Sort projects">
          ${Object.entries(SORTS).map(([key, label]) => `<option value="${key}"${state.sort === key ? ' selected' : ''}>${label}</option>`).join('')}
        </orc-select>
        ${viewSwitch()}
        <button type="button" class="cmp-btn" data-action="add-project" aria-label="Add project">
          ${icon('plus')}<span>Add<span class="pf-add-noun"> project</span></span></button>
      </div>
    </header>
    <p class="pf-sub">Every repository you have run work in shows up here by itself.</p>
    <div class="pf-results">${libraryResults(data, state)}</div>
  </div>`;
}
