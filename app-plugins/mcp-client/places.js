// The MCP client's places: the address that names each one, and a row of the
// list down the side. A place is Global, a project or a throwaway environment,
// and then perhaps one of its servers. client-view.js owns the state and the
// clicks.
import { esc } from '/js/core.js';
import { projectIconHtml } from '/js/filters.js';
import { CLOSE_ICON, ICON_ATTRS } from './agent-servers.js';

export const HASH = 'mcp-client';
export const GLOBAL = 'global';
export const NAME_LIMIT = 40;

// A place's `project` is Global, a folder's path, or this and an
// environment's id.
const ENVIRONMENT_KEY = 'env:';
export const isEnvironment = key => String(key || '').startsWith(ENVIRONMENT_KEY);
export const environmentId = key => String(key).slice(ENVIRONMENT_KEY.length);

// #mcp-client/global, /project/<path> or /environment/<id>, then the server
// open there, then `own`, the id of a duplicate of that server. backend.py's
// address() writes the same.
export function placeHash({ project, server = '', own = '' }) {
  const at = isEnvironment(project) ? ['environment', environmentId(project)] : project === GLOBAL ? [GLOBAL] : ['project', project];
  return `#${HASH}/${[...at, ...(server ? [server] : []), ...(server && own ? [own] : [])].map(encodeURIComponent).join('/')}`;
}

// The place an address names, or null for one that names none.
export function parsePlace(hash) {
  let parts;
  try { parts = String(hash || '').replace(/^#/, '').split('/').map(decodeURIComponent); } catch { return null; }
  const [root, kind, ...rest] = parts;
  if (root !== HASH) return null;
  const project = kind === GLOBAL ? GLOBAL : kind === 'project' ? rest.shift()
    : kind === 'environment' && rest[0] ? ENVIRONMENT_KEY + rest.shift() : '';
  if (!project) return null;
  const [server = '', own = ''] = rest;
  return { project, server, own };
}

const GLOBE_ICON = `<svg ${ICON_ATTRS}><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18"/><path d="M12 3a14 14 0 0 0 0 18"/></svg>`;
const ENVIRONMENT_ICON = `<svg ${ICON_ATTRS}><rect x="4" y="4" width="16" height="16" rx="4" stroke-dasharray="3.4 3"/></svg>`;
export const PLUS_ICON = `<svg ${ICON_ATTRS}><path d="M12 6v12M6 12h12"/></svg>`;
export const CHEVRON_ICON = `<svg class="mcpc-chevron" ${ICON_ATTRS}><path d="M9 6l6 6-6 6"/></svg>`;

export const renameHtml = (name, className = '') => `<input type="text" class="mcpc-rename ${className}" value="${esc(name)}" data-was="${esc(name)}" maxlength="${NAME_LIMIT}" aria-label="Name" autocomplete="off" spellcheck="false">`;

// A row that goes somewhere. `key` is the place's `project`, or an open
// server's own id. `current` and `renaming` are the keys of those two rows.
// The close button is for a pointer: Delete and the row's menu close it too.
function rowHtml({ key, kind, href, lead, name, where = '', count = null }, { current = '', renaming = '' } = {}) {
  const here = key === current;
  const row = key === renaming ? renameHtml(name)
    : `<a class="mcpc-place-link" href="${esc(href)}" data-mcpc-place="${esc(key)}" draggable="false"${here ? ' aria-current="page"' : ''} title="${esc(where || name)}">${lead}<span class="mcpc-place-name">${esc(name)}</span>${
      count === null ? '' : ` <span class="mcpc-place-count">${count}<span class="sr-only"> ${count === 1 ? 'server' : 'servers'}</span></span>`}</a>${
      kind === 'server' ? `<button type="button" class="mcpc-place-close" data-mcpc-close="${esc(key)}" tabindex="-1" aria-hidden="true" title="Close">${CLOSE_ICON}</button>` : ''}`;
  return `<div class="mcpc-place" data-kind="${kind}" data-place="${esc(key)}"${here ? ' data-current' : ''}>${row}</div>`;
}

// `draw` is what every row is drawn with: {current, renaming, opened}, where
// `opened(project)` lists a place's open servers as {id, name, hash, dot}.
const openedHtml = (project, draw) => draw.opened(project)
  .map(({ id, name, hash, dot }) => `<li>${rowHtml({ key: id, kind: 'server', href: hash, lead: dot, name }, draw)}</li>`).join('');

const nestHtml = (rows, label) => (rows ? `<ul class="mcpc-nest" aria-label="${esc(label)}">${rows}</ul>` : '');

const actionHtml = (action, icon, text, extra = '') => `<button type="button" class="mcpc-place-action" data-mcpc="${action}"${extra}>${icon}<span>${text}</span></button>`;

function hiddenHtml(hidden, open) {
  if (!hidden.length) return '';
  const rows = hidden.map(project => `<li class="mcpc-hidden-project">
      <span class="mcpc-place-name" title="${esc(project.path || project.name)}">${esc(project.name)}</span>
      <button type="button" class="mcpc-link" data-mcpc="restore" data-key="${esc(project.key)}">Show<span class="sr-only"> ${esc(project.name)}</span></button>
    </li>`).join('');
  return `<li>${actionHtml('toggle-hidden', CHEVRON_ICON, `Hidden <b>${hidden.length}</b>`, ` aria-expanded="${open}"`)}${open ? nestHtml(rows, 'Hidden projects') : ''}</li>`;
}

// Global with its open servers, and under it every project with its own:
// what Global has, they all get. `projects` leaves Global out, and `global`
// is null before Orc has said how many servers it has.
export function projectsHtml({ global, projects, hidden, hiddenOpen, note = '', error = '' }, draw) {
  const rows = projects.map(project => `<li>${rowHtml({ key: project.key, kind: 'project', href: placeHash({ project: project.key }),
    lead: projectIconHtml(project.key, project.name), name: project.name, count: project.servers,
    where: `${project.path || project.name}${project.missing ? ' (folder not found)' : ''}` }, draw)}${
    nestHtml(openedHtml(project.key, draw), `Open servers of ${project.name}`)}</li>`).join('');
  return `<ul class="mcpc-tree">
    <li>${rowHtml({ key: GLOBAL, kind: GLOBAL, href: placeHash({ project: GLOBAL }), lead: GLOBE_ICON, name: 'Global',
    count: global, where: 'Every project gets these' }, draw)}
      ${nestHtml(`${openedHtml(GLOBAL, draw)}${rows}${note ? `<li class="mcpc-places-note">${esc(note)}</li>` : ''}
        <li>${actionHtml('add-project', PLUS_ICON, 'Add project')}</li>${hiddenHtml(hidden, hiddenOpen)}`, 'Projects')}
    </li>
  </ul>${error ? `<orc-callout variant="red">${esc(error)}</orc-callout>` : ''}`;
}

// The throwaway environments open now, as {key, name, servers}.
export function environmentRowsHtml(environments, { canManage = false } = {}, draw = {}) {
  const rows = environments.map(({ key, name, servers }) => `<li>${rowHtml({ key, kind: 'environment', href: placeHash({ project: key }),
    lead: ENVIRONMENT_ICON, name, count: servers }, draw)}${nestHtml(openedHtml(key, draw), `Open servers of ${name}`)}</li>`).join('');
  const add = canManage ? `<li>${actionHtml('new-environment', PLUS_ICON, 'New environment')}</li>` : '';
  return `${canManage && !rows ? '<p class="mcpc-places-note">Nothing you try is added to Claude or Codex.</p>' : ''}${
    rows || add ? `<ul class="mcpc-tree">${rows}${add}</ul>` : ''}`;
}
