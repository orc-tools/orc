import { $, esc } from './core.js';
import { launchLaptops, readLaunchProjects } from './linked-runs.js';

const catalogs = new Map();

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
      if (catalog.legacy) {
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

// Every computer's copy of one local or linked project.
export function launchProjectCopies(local, current, { path = '', launchKey = '' }) {
  const same = ({ computer, project }) => path ? computer.current && project.path === path
    : Boolean(launchKey) && project.launchKey === launchKey;
  return launchProjectGroups(local, current).find(group => group.copies.some(same))?.copies || [];
}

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
    readLaunchProjects(id).catch(() => ({ rows: state.rows, offline: true })).then(result => {
      if (catalogs.get(id) !== state) return;
      catalogs.set(id, result);
      document.dispatchEvent(new CustomEvent('orc:launch-catalogs', { detail: { id, result } }));
    });
  }
}

export function mountLaunchPicker(choose, selected = () => null, asking = () => false) {
  const menu = $('nc-laptop');
  const items = $('nc-laptop-items');
  let markup;
  function paint() {
    const current = launchLaptops.find(item => item.current);
    const destination = selected() || current;
    menu.hidden = !destination || (!selected() && launchLaptops.length < 2);
    if (menu.hidden) {
      menu.close();
      return;
    }
    const unpicked = asking();
    const shown = unpicked ? 'Choose computer' : destination.name;
    $('nc-laptop-name').textContent = shown;
    menu.setAttribute('trigger-label', unpicked ? shown : 'Run on ' + shown);
    const rows = [...launchLaptops].sort((a, b) => Number(b.current) - Number(a.current));
    const html = rows.map(item => {
      const unavailable = !item.current && (!item.href || catalogs.get(item.id)?.offline);
      const status = item.asleep ? 'Asleep' : unavailable ? 'Unavailable' : '';
      const label = status ? `${item.name} ${status}` : item.name;
      return `<button type="button" role="menuitemradio" aria-checked="${!unpicked && item.id === destination.id}" aria-label="${esc(label)}"
        data-target="${esc(item.id)}" ${status ? 'disabled' : ''}>
        <span class="link-menu-name" translate="no">${esc(item.name)}</span>${status ? `<span class="link-menu-note">${status}</span>` : ''}
      </button>`;
    }).join('');
    if (html === markup) return;
    const focused = items.contains(document.activeElement) && document.activeElement.dataset.target;
    items.innerHTML = markup = html;
    menu.syncItems();
    if (focused) {
      const enabled = [...items.querySelectorAll('button:enabled')];
      (enabled.find(button => button.dataset.target === focused) || enabled[0])?.focus();
    }
  }

  function refresh() {
    if ($('new-view').hidden) return;
    refreshLaunchCatalogs();
    paint();
  }

  document.addEventListener('orc:launch-laptops', refresh);
  document.addEventListener('orc:launch-catalogs', paint);
  const align = () => {
    if (!menu.open) return;
    const { left, width } = menu.getBoundingClientRect();
    const size = menu.shadowRoot.querySelector('[part="menu"]').offsetWidth;
    menu.style.setProperty('--picker-left', Math.max(8, Math.min(innerWidth - size - 8, left + (width - size) / 2)) + 'px');
  };
  window.addEventListener('resize', align);
  menu.addEventListener('open', () => {
    refresh();
    align();
  });
  menu.addEventListener('click', event => {
    const button = event.target.closest('button:enabled[data-target]');
    if (!button) return;
    const computer = launchLaptops.find(item => item.id === button.dataset.target);
    if (computer) choose(computer);
  });
  return refresh;
}
