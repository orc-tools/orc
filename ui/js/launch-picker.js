import { $, esc } from './core.js';
import { lastChosenComputer, latestProjectCopy } from './default-machine.js';
import { computerIcon, computerNoteHtml, launchLaptops, readLaunchProjects } from './linked-runs.js';
import { githubRepoName } from './project-repos.js';

const catalogs = new Map();
const RUN_ON_KEY = 'orcRunOnComputer';
let chosenComputer;

export function rememberLaunchComputer({ id, name, headless }) {
  chosenComputer = { id, name, headless };
  try { localStorage.setItem(RUN_ON_KEY, JSON.stringify(chosenComputer)); } catch {}
}

// Snapshot the initial catalogs once. A poll can change availability, never the pick.
export function launchComputer(local) {
  if (chosenComputer) return chosenComputer;
  try {
    const saved = JSON.parse(localStorage.getItem(RUN_ON_KEY));
    if (typeof saved?.id === 'string' && saved.id && typeof saved.name === 'string') {
      chosenComputer = { id: saved.id, name: saved.name, headless: saved.headless };
      return chosenComputer;
    }
  } catch {}
  const current = launchLaptops.find(item => item.current);
  if (!current || current.connect) return null;
  const sources = [{ computer: current, projects: local }];
  for (const computer of launchLaptops) {
    if (computer.current || computer.asleep || computer.connect || !computer.href) continue;
    const catalog = catalogs.get(computer.id);
    if (!catalog || (catalog.pending && !catalog.rows)) return null;
    if (!catalog.offline) sources.push({ computer, projects: catalog.rows });
  }
  const previous = lastChosenComputer(sources);
  if (previous) rememberLaunchComputer(previous);
  else chosenComputer = current;
  return chosenComputer;
}

export function hasLinkedLaunchLaptops() {
  return Boolean(launchLaptops.find(item => item.current) && launchLaptops.length >= 2);
}

export function launchCatalogState(id) {
  return catalogs.get(id) || null;
}

export function launchProjectGroups(local, current) {
  if (!current) return [];
  const groups = new Map();
  const add = (computer, project, unavailable) => {
    const key = project.launchKey
      ? `launch:${project.launchKey}`
      : `${computer.id}:${project.checkoutKey || project.path || project.name}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ computer, project, unavailable });
  };
  for (const project of local) add(current, project, Boolean(current.asleep));
  for (const computer of launchLaptops) {
    if (computer.current) continue;
    const catalog = catalogs.get(computer.id);
    if (!catalog?.rows) continue;
    const unavailable = Boolean(computer.asleep || catalog.offline || !computer.href);
    for (const row of catalog.rows) {
      // Older computers only return unique origins. They can still receive a shared project.
      if (catalog.legacy && typeof row === 'string') {
        const match = local.find(p => p.launchKey === row);
        if (match) add(computer, { name: match.name, launchKey: row }, unavailable);
      } else if (row?.name && (row.checkoutKey || row.launchKey)) add(computer, row, unavailable);
    }
  }
  return [...groups.entries()]
    .map(([key, copies]) => {
      const repo = copies.find(copy => copy.project.githubRepo)?.project.githubRepo;
      return { key, name: copies[0].project.name, copies, repo };
    });
}

// A renamed or hidden checkout still counts. Never infer a GitHub repo from a folder name.
export function localCloneRepo(repo, launchKey, copies, local) {
  if (typeof repo !== 'string' || !repo || githubRepoName(repo) !== repo) return null;
  const slug = repo.toLowerCase();
  if (copies.some(({ computer, project }) => computer.current
    || (project.githubRepo && project.githubRepo.toLowerCase() !== slug))) return null;
  if (local.some(project => (launchKey && project.launchKey === launchKey)
    || project.githubRepo?.toLowerCase() === slug)) return null;
  return repo;
}

// Every computer's copy of one local or linked project.
export function launchProjectCopies(local, current, { path = '', launchKey = '' }) {
  const same = ({ computer, project }) => path ? computer.current && project.path === path
    : Boolean(launchKey) && project.launchKey === launchKey;
  return launchProjectGroups(local, current).find(group => group.copies.some(same))?.copies || [];
}

// One copy for each computer. Multiple checkouts can share an origin on one
// computer, so this uses the history rule that picks the default across them.
export const computerCopies = copies => launchLaptops
  .map(item => latestProjectCopy(copies.filter(copy => copy.computer.id === item.id))).filter(Boolean);

export function refreshLaunchCatalogs() {
  for (const id of catalogs.keys()) {
    if (!launchLaptops.some(item => item.id === id && item.href && !item.current)) catalogs.delete(id);
  }
  for (const computer of launchLaptops) {
    if (computer.current || computer.connect || !computer.href) continue;
    const id = computer.id;
    const previous = catalogs.get(id);
    if (previous?.pending || (computer.asleep && previous?.offline)) continue;
    const state = { ...previous, pending: true };
    catalogs.set(id, state);
    readLaunchProjects(id, previous).catch(() => ({ ...previous, offline: true })).then(result => {
      if (catalogs.get(id) !== state) return;
      catalogs.set(id, result);
      document.dispatchEvent(new CustomEvent('orc:launch-catalogs', { detail: { id, result } }));
    });
  }
}

// The Run on menu, whose parts take their ids from `id`.
export const runOnMenuHtml = id => `<orc-menu id="${id}" class="run-on-menu" label="Run on" hidden>
    <span slot="trigger"><span id="${id}-icon" class="run-on-icon"></span><span id="${id}-verb">Run on</span><strong id="${id}-name" class="run-on-name" translate="no"></strong></span>
    <div id="${id}-items" class="run-on-items"></div>
  </orc-menu>`;

// Draw a computer menu without deciding which projects or machines to offer.
export function mountComputerMenu({ id, choose, signal }) {
  const menu = $(id);
  const items = $(id + '-items');
  const name = $(id + '-name');
  const icon = $(id + '-icon');
  let markup;
  const align = () => {
    if (!menu.open) return;
    const { left, width } = menu.getBoundingClientRect();
    const size = menu.shadowRoot.querySelector('[part="menu"]').offsetWidth;
    menu.style.setProperty('--picker-left', Math.max(8, Math.min(innerWidth - size - 8, left + (width - size) / 2)) + 'px');
  };
  window.addEventListener('resize', align, { signal });
  menu.addEventListener('open', align);
  menu.addEventListener('click', event => {
    const button = event.target.closest('button:enabled[data-target]');
    if (!button) return;
    choose(button.dataset.target);
  });
  return ({ rows, destination, verb = 'Run on', hidden = false }) => {
    name.textContent = destination?.name || '';
    menu.hidden = hidden;
    if (hidden) {
      menu.close();
      items.replaceChildren();
      markup = '';
      return;
    }
    $(id + '-verb').textContent = verb;
    icon.innerHTML = computerIcon(destination?.headless);
    menu.setAttribute('trigger-label', [verb, destination?.name].filter(Boolean).join(' '));
    const html = rows.map(({ item, note, detail, disabled, absent, action }) => {
      const label = [item.name, note, item.headless && 'Headless', detail, action].filter(Boolean).join(' ');
      return `<button type="button" role="menuitemradio" aria-checked="${item.id === destination?.id}" aria-label="${esc(label)}"
        data-target="${esc(item.id)}" ${detail ? 'class="has-detail"' : ''} ${disabled ? 'disabled' : ''} ${absent ? 'data-missing' : ''} ${action ? 'aria-haspopup="dialog"' : ''}>
        <span class="link-menu-name" translate="no">${esc(item.name)}</span>
        ${computerNoteHtml(note, item.headless)}
        ${detail ? `<span class="link-menu-detail">${esc(detail)}</span>` : ''}
      </button>`;
    }).join('');
    if (html === markup) return;
    const focused = items.contains(document.activeElement) && document.activeElement.dataset.target;
    items.innerHTML = markup = html;
    menu.syncItems();
    align();
    if (focused) {
      const enabled = [...items.querySelectorAll('button:enabled')];
      (enabled.find(button => button.dataset.target === focused) || enabled[0])?.focus();
    }
  };
}

// Other launchers offer only matching copies. The composer can also resolve
// the project after a machine is picked. `extra` is a row that takes whole runs, and
// `whole` that row while it is picked. The menu keeps still while `showing` says
// it is off the screen, and lets go of the page when `signal` aborts.
export function mountLaunchPicker({ id, choose, selected, copies, includeAll = false, extra = () => null, whole = () => null, showing = () => true, signal }) {
  let rows = [];
  const draw = mountComputerMenu({ id, signal, choose(target) {
    const computer = rows.find(item => item.id === target);
    if (computer) choose(computer);
  } });

  function paint() {
    const option = extra();
    const computer = selected() || launchLaptops.find(item => item.current)
      || { id: 'self', name: 'This computer', current: true };
    const matches = copies();
    const current = launchLaptops.find(item => item.current) || matches.find(copy => copy.computer.current)?.computer;
    const missing = includeAll && matches.length && !matches[0].noProject;
    rows = current ? [current] : [];
    if (computer.id !== current?.id) rows.push(launchLaptops.find(item => item.id === computer.id) || computer);
    const candidates = includeAll ? launchLaptops.filter(item => !item.connect) : matches.map(copy => copy.computer);
    for (const candidate of candidates) {
      if (!rows.some(item => item.id === candidate.id)) rows.push(candidate);
    }
    if (option) rows.push(option);
    const choices = rows.map(item => {
      const unavailable = item !== option && !item.current && (!item.href || catalogs.get(item.id)?.offline);
      const absent = missing && item !== option && (item.current || catalogs.get(item.id)?.rows)
        && !matches.some(copy => copy.computer.id === item.id);
      const status = item.asleep ? 'Asleep' : unavailable ? 'Unavailable' : absent ? 'Not on this machine' : '';
      const disabled = item.asleep || unavailable;
      const note = status || (item === option ? 'Whole run' : item.thisDevice ? 'This device' : '');
      return { item, note, disabled, absent };
    });
    draw({ rows: choices, destination: whole() || computer, hidden: rows.length < 2 });
  }

  function refresh({ local = false } = {}) {
    if (!showing()) return;
    if (!local) refreshLaunchCatalogs();
    paint();
  }

  document.addEventListener('orc:launch-laptops', refresh, { signal });
  document.addEventListener('orc:launch-catalogs', paint, { signal });
  $(id).addEventListener('open', () => refresh());
  return refresh;
}
