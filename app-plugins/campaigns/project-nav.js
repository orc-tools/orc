// A project's places outside its own screen: its button in the sidebar, and the
// bar over the screens a plugin brings for it (a view group that names the
// project's folder, see app-plugins/README.md).
import { esc } from '/js/core.js';
import { projectIconUrl, projectMonogram, projectMonogramColor, setProjectLogo } from '/js/filters.js';
import { hostViewGroup, projectViewGroups } from '/js/plugin-view-groups.js';
import { projectHref, sameFolder } from './features.js';
import { icon, logoHtml, MORE_ICON } from './library.js';

const isAt = (row, address) => sameFolder(row.path, address) || sameFolder(row.real, address);
// A project nobody has named goes by its folder, or by what the plugin that
// brings its screens calls it.
const nameOf = row => (row.group && row.called === row.real.split('/').at(-1) ? row.group.caption : row.called);

export const loadImage = src => new Promise((resolve, reject) => {
  const picture = new Image();
  picture.onload = () => resolve(picture);
  picture.onerror = reject;
  picture.src = src;
});

// The sidebar's menu, a dragged button and Settings copy a button's <svg> and
// nothing else of it, so a logo is drawn inside one.
async function railIcon(row) {
  const found = await loadImage(projectIconUrl(row.path)).then(() => true, () => false);
  const at = 'class="pp-rail-logo" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"';
  if (found) return `<svg ${at}><image href="${esc(projectIconUrl(row.path))}" width="24" height="24"/></svg>`;
  const [day, night] = projectMonogramColor(row.name);
  return `<svg ${at}><text x="12" y="17" text-anchor="middle" style="fill:light-dark(${day}, ${night})">${esc(projectMonogram(row.name))}</text></svg>`;
}

export const leadHtml = (row, name) => `<a class="pp-back" href="#campaigns" aria-label="All projects" title="All projects">${icon('back')}</a>
  ${logoHtml(row)}${name}`;

export const tailHtml = (row, menu) => `<button type="button" class="cmp-btn cmp-btn-compact" data-project-run aria-label="New run">${icon('plus')}<span>New run</span></button>
  <orc-menu class="pp-more" size="compact" no-chevron label="More for ${esc(row.name)}" trigger-label="More for ${esc(row.name)}">${MORE_ICON}
    ${menu.map(([action, label]) => `<button type="button" role="menuitem" data-project-act="${action}">${label}</button>`).join('')}</orc-menu>`;

/**
 * Follows the projects and the plugins that bring screens for one. `ask` reads
 * the index, `run(row)` starts a run and `act(action, row)` does what a menu
 * entry says. `changed()` hears each new reading.
 */
export function openNav({ signal, ask, run, act, changed }) {
  let rows = [], reading = 0;
  const buttons = new Map(); // project id -> its button in the sidebar
  const hosted = new Map(); // view group id -> what it was given
  const drawn = new Map(); // project id -> its icon for the sidebar, and what that was drawn from

  function railIconOf(row) {
    const key = JSON.stringify([row.path, row.name, row.logo]);
    const kept = drawn.get(row.id);
    if (kept?.key === key) return kept.svg;
    drawn.set(row.id, { key, svg: kept?.svg || '' });
    railIcon(row).then(svg => {
      if (signal.aborted || drawn.get(row.id)?.key !== key) return;
      drawn.set(row.id, { key, svg });
      sync();
    });
    return kept?.svg || '';
  }

  function showButton(row) {
    let button = buttons.get(row.id);
    if (!button) {
      button = document.createElement('orc-icon-button');
      button.id = `project-btn-${row.id}`;
      button.setAttribute('size', 'compact');
      for (const mark of ['data-project', 'data-keep']) button.setAttribute(mark, '');
      buttons.set(row.id, button);
    }
    for (const [name, value] of [['href', projectHref(row.path)], ['label', row.name], ['data-caption', row.name]]) {
      if (button.getAttribute(name) !== value) button.setAttribute(name, value);
    }
    const svg = railIconOf(row);
    if (button.dataset.drawn !== svg) {
      button.dataset.drawn = svg;
      button.innerHTML = svg;
    }
    if (button.isConnected) return;
    const more = document.getElementById('sidebar-more');
    if (more) more.before(button);
    else document.getElementById('sidebar-footer')?.append(button);
  }

  function hostGroup(row) {
    const { id } = row.group;
    let host = hosted.get(id);
    if (!host) {
      const [lead, tail] = ['pp-lead', 'pp-tail'].map(name => Object.assign(document.createElement('div'), { className: name }));
      host = { lead, tail };
      tail.addEventListener('click', event => {
        const entry = event.target.closest('[data-project-run], [data-project-act]');
        if (entry) entry.dataset.projectAct ? act(entry.dataset.projectAct, host.row) : run(host.row);
      });
      hosted.set(id, host);
    }
    host.row = row;
    const lead = leadHtml(row, `<strong class="pp-name">${esc(row.name)}</strong>`);
    if (host.drawn !== lead) {
      host.drawn = lead;
      host.lead.innerHTML = lead;
      host.tail.innerHTML = tailHtml(row, [['features', 'Features'], ['page', row.page ? 'Its page' : 'Build a page'], ['settings', 'Project settings']]);
    }
    const spec = { caption: row.name, icon: row.logo ? railIconOf(row) : '', button: row.inSidebar, address: projectHref(row.path),
      tabs: row.hasSprint ? [{ id: 'project-sprint', label: 'Sprint', hash: projectHref(row.path, 'sprint').slice(1) }] : [] };
    if (host.handle) host.handle.update(spec);
    else host.handle = hostViewGroup(id, { ...spec, lead: host.lead, tail: host.tail });
  }

  function sync() {
    const groups = projectViewGroups();
    for (const row of rows) {
      row.group = groups.find(group => group.folders.some(folder => isAt(row, folder))) || null;
      row.called ??= row.name;
      row.name = nameOf(row);
      // A plugin that brings a project's screens starts it in the sidebar, where
      // its button was before it was a project's.
      row.inSidebar = row.sidebar ?? Boolean(row.group);
      row.hasSprint = row.sprint ?? Boolean(row.group?.sprint);
      setProjectLogo(row.path, row.name, row.logo);
      if (row.group) hostGroup(row);
      if (row.inSidebar && !row.group) showButton(row);
      else {
        buttons.get(row.id)?.remove();
        buttons.delete(row.id);
      }
    }
    for (const [id, button] of buttons) {
      if (rows.some(row => row.id === id)) continue;
      button.remove();
      buttons.delete(id);
    }
    for (const [id, host] of hosted) {
      if (rows.some(row => row.group?.id === id)) continue;
      host.handle?.release();
      hosted.delete(id);
    }
    changed();
  }

  async function reload() {
    const turn = ++reading;
    const { projects } = await ask('index');
    if (turn !== reading || signal.aborted) return;
    rows = projects;
    sync();
  }

  window.addEventListener('orc:project-groups', sync, { signal });
  signal.addEventListener('abort', () => {
    rows = [];
    for (const button of buttons.values()) button.remove();
    for (const host of hosted.values()) host.handle?.release();
  }, { once: true });

  return { reload, rows: () => rows, find: address => rows.find(row => isAt(row, address)) };
}
