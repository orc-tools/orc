// What the MCP client's Projects page and a tab's server list show, as
// markup. frontend.js owns the state and the clicks.
import { esc } from '/js/core.js';
import { harnessMark } from '/js/agent-marks.js';
import { andList, ICON_ATTRS, MCP_CLIENT_ICON } from './agent-servers.js';

export const HOME = 'home';
const GLOBAL = 'global';

const ARCHIVE_ICON = `<svg ${ICON_ATTRS}><path d="M4 5h16v4H4z"/><path d="M6 9v10h12V9"/><path d="M10 13h4"/></svg>`;
const CHEVRON_ICON = `<svg class="mcpc-chevron" ${ICON_ATTRS}><path d="M9 6l6 6-6 6"/></svg>`;
const TRASH_ICON = `<svg ${ICON_ATTRS}><path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v6M14 11v6"/></svg>`;
const GEMINI_MARK = ['Gemini', '<svg viewBox="0 0 24 24" fill="#6b9eff"><path d="M12 2c.7 5.2 4.8 9.3 10 10-5.2.7-9.3 4.8-10 10-.7-5.2-4.8-9.3-10-10 5.2-.7 9.3-4.8 10-10Z"/></svg>'];

function markFor(id) {
  const base = String(id || '').split(':')[0];
  return harnessMark(base) || (base === 'gemini' ? GEMINI_MARK : null);
}

export const serverCount = count => (count === 1 ? '1 server' : `${count} servers`);

// A folder's name is its last part, for a tab opened before the page read it.
export const projectName = key => (key === GLOBAL ? 'Global' : key.split('/').filter(Boolean).pop() || key);

function projectWhere(project) {
  if (project.kind === GLOBAL) return 'Every project gets these';
  return `${project.path}${project.missing ? ' (folder not found)' : ''}`;
}

// An agent as its brand mark, the way the sidebar marks a run. Its name is
// still read out, and a login called something of its own ("Claude - Work")
// keeps that part beside the mark. An agent with no mark keeps its name.
function agentHtml(id, label) {
  const mark = markFor(id);
  if (!mark) return esc(label);
  const [name, svg] = mark;
  const named = label.toLowerCase().startsWith(name.toLowerCase());
  const own = named ? label.slice(name.length).replace(/^\s*[-:·]\s*/, '').trim() : label;
  const said = named ? label.slice(0, label.length - own.length) : `${name} `;
  return `<span class="mcpc-agent-mark" aria-hidden="true">${svg}</span><span class="sr-only">${esc(said)}</span>${own ? `<span class="mcpc-agent-own">${esc(own)}</span>` : ''}`;
}

// Each agent with how many servers it has, the count in a badge so it does
// not read as part of the agent's name.
const agentChips = project => (project.agents || [])
  .map(agent => `<orc-chip class="mcpc-count-chip" title="${esc(agent.label)}">${agentHtml(agent.id, agent.label)} <b>${agent.servers}</b></orc-chip>`).join('');

// A row of the Projects page: what it is, then its facts, then a chevron.
// Archive sits beside the row's button, not in it.
export function rowHtml({ kind, key, name, where, count, facts, archive = false }) {
  return `<li class="mcpc-project" data-kind="${esc(kind)}">
    <button type="button" class="mcpc-project-open" data-mcpc-project="${esc(key)}">
      <span class="mcpc-project-id">
        <span class="mcpc-project-name">${esc(name)}</span>
        <span class="mcpc-project-where">${esc(where)}</span>
      </span>
      <span class="mcpc-project-count">${count}</span>
      <span class="mcpc-project-agents">${facts}</span>
      ${CHEVRON_ICON}
    </button>
    ${archive ? `<orc-icon-button size="compact" label="Archive ${esc(name)}" data-mcpc="archive" data-key="${esc(key)}">${ARCHIVE_ICON}</orc-icon-button>` : ''}
  </li>`;
}

const projectHtml = project => rowHtml({ kind: project.kind, key: project.key, name: project.name, where: projectWhere(project),
  count: serverCount(project.servers), facts: agentChips(project), archive: project.kind !== GLOBAL });

// A panel of the Projects page: its title and its one button over its rows.
export function panelHtml(id, title, button, body) {
  return `<section class="mcpc-card" aria-labelledby="${id}">
    <div class="mcpc-card-head"><h2 id="${id}">${title}</h2>${button}</div>
    ${body}
  </section>`;
}

function hiddenHtml(hidden) {
  if (!hidden.length) return '';
  return `<details class="mcpc-hidden-projects">
    <summary>${CHEVRON_ICON}Hidden <b>${hidden.length}</b></summary>
    <ul>${hidden.map(project => `<li>
      <span class="mcpc-project-name">${esc(project.name)}</span>
      <span class="mcpc-project-where">${esc(projectWhere(project))}</span>
      <orc-button variant="ghost" size="compact" data-mcpc="restore" data-key="${esc(project.key)}">Show<span class="sr-only"> ${esc(project.name)}</span></orc-button>
    </li>`).join('')}</ul>
  </details>`;
}

function projectsBody(listing, error) {
  if (error) return `<div class="mcpc-card-body"><orc-callout variant="red">${esc(error)}</orc-callout></div>`;
  if (!listing) return '<p class="mcpc-note mcpc-card-body">Looking for your projects…</p>';
  // Global is always listed, so the page is empty until a folder joins it.
  const none = listing.projects.some(project => project.kind !== GLOBAL) ? ''
    : `<p class="mcpc-nothing">${listing.hidden.length ? 'Every project is hidden.'
      : 'No projects yet. Add one to see the servers Claude and Codex have there.'}</p>`;
  return `<ul class="mcpc-projects" aria-label="Projects">${listing.projects.map(projectHtml).join('')}</ul>${none}${hiddenHtml(listing.hidden)}`;
}

export function homeHtml(listing, error) {
  return panelHtml('mcpc-projects-title', 'Projects',
    '<orc-button variant="ghost" size="compact" data-mcpc="add-project">Add project</orc-button>', projectsBody(listing, error));
}

export function candidatesHtml(candidates, filter) {
  const wanted = filter.trim().toLowerCase();
  const found = candidates.filter(project => !wanted
    || `${project.name}\n${project.path || ''}`.toLowerCase().includes(wanted));
  if (!found.length) return candidates.length && wanted ? '<li class="mcpc-note">No folder Orc knows matches. Add project adds the path as typed.</li>' : '';
  return found.map(project => `<li><button type="button" data-mcpc-candidate="${esc(project.key)}">
    <span class="mcpc-project-name">${esc(project.name)}</span>
    <span class="mcpc-project-where">${esc(projectWhere(project))}</span>
    <span class="mcpc-project-count">${project.servers ? serverCount(project.servers) : 'No servers yet'}</span>
  </button></li>`).join('');
}

const CHECK_ICON = `<svg ${ICON_ATTRS} stroke-width="2.2"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;
const PLUS_ICON = `<svg ${ICON_ATTRS}><path d="M12 6v12M6 12h12"/></svg>`;
// The tools a status names before it says how many more there are.
const TOOLS_NAMED = 3;
// Global's servers a project's list names before it says how many more.
const INHERITED_NAMED = 6;
const FROM = { shared: "From the repo's .mcp.json", project: "From the repo's .codex/config.toml" };

// What Orc's own connection to a server answered its status check, from the
// reply to listing its tools: Connected with the tools' names, Not signed in
// when it wants a sign-in, or what went wrong.
export function checkStatus(response, reply = {}) {
  if (!response) return { state: 'failed', error: 'Orc did not answer. Check that it is still running.' };
  if (response.ok && reply.ok) {
    const items = Array.isArray(reply.items) ? reply.items : [];
    return { state: 'connected', tools: items.map(tool => tool?.name).filter(name => typeof name === 'string') };
  }
  if (reply.signIn || reply.auth) return { state: 'sign-in' };
  if (response.ok) return { state: 'failed', label: 'Could not list tools', error: String(reply.error?.message || '') };
  return { state: 'failed', error: typeof reply.error === 'string' ? reply.error : '' };
}

// Only a Streamable HTTP server can be checked: Orc connects to no other kind.
export const checkable = server => server.transport === 'http';

// A status is kept for the server as it was checked, so a changed address,
// header or sign-in checks it again.
export const statusKey = server => [server.id, server.url, server.changed, server.signIn?.signedIn === true].join('\n');

// An agent's brand mark and concise name for a column heading: "Claude - Work"
// shows the Claude mark + "Work" (with the full label for screen readers and
// tooltip) so narrow columns stay crisp and aligned.
function agentHeadHtml(id, label) {
  const mark = markFor(id);
  if (!mark) return `<span>${esc(label)}</span>`;
  const [name, svg] = mark;
  const named = label.toLowerCase().startsWith(name.toLowerCase());
  const own = named ? label.slice(name.length).replace(/^\s*[-:·]\s*/, '').trim() : '';
  const shown = own || label;
  const prefix = own ? `<span class="sr-only">${esc(label.slice(0, label.length - own.length))}</span>` : '';
  return `<span class="mcpc-agent-mark" aria-hidden="true">${svg}</span>${prefix}<span>${esc(shown)}</span>`;
}

const agentMark = id => markFor(id)?.[1] || '';

// The agents a server lacks that Sync can add it to, by id.
const lackingIds = server => server.lacking || [];

// What a status cell says: the state with its dot, one line under it, and
// Sign in where the server asks for one. A server Orc cannot connect to says
// so instead of a state.
function statusHtml(server, status, canManage) {
  const named = `<span class="sr-only"> ${esc(server.name)}</span>`;
  let state;
  let detail;
  let tip = '';
  let action = '';
  if (server.transport === 'command') [state, detail] = ['<i class="mcpc-dot" data-dot="none"></i>Local command', 'Not checked: Orc connects to URLs only'];
  else if (!checkable(server)) [state, detail] = ['<i class="mcpc-dot" data-dot="none"></i>SSE server', 'Not checked: Orc connects to Streamable HTTP only'];
  else if (!status || status.state === 'checking') [state, detail] = ['<span class="status-spinner" aria-hidden="true"></span>Checking…', ''];
  else if (status.state === 'connected') {
    const count = status.tools.length;
    const shown = status.tools.slice(0, TOOLS_NAMED).join(', ') + (count > TOOLS_NAMED ? `, and ${count - TOOLS_NAMED} more` : '');
    state = '<i class="mcpc-dot" data-dot="ok"></i>Connected';
    const said = count === 1 ? '1 tool' : `${count} tools`;
    detail = count ? `${said}: <code>${esc(shown)}</code>` : 'No tools';
    tip = count ? `${said}: ${shown}` : '';
  } else if (status.state === 'sign-in') {
    state = '<i class="mcpc-dot" data-dot="off"></i>Not signed in';
    detail = canManage ? 'Sign in to see its tools' : 'Sign in from Orc on this computer';
    if (canManage) action = `<orc-button variant="ghost" size="compact" data-mcpc="sign-in" data-server="${esc(server.id)}">Sign in${named}</orc-button>`;
  } else {
    state = `<i class="mcpc-dot" data-dot="fail"></i>${esc(status.label || 'Not answering')}`;
    tip = status.error || 'The server did not say why.';
    detail = esc(tip);
  }
  return `<div class="mcpc-server-status" role="cell" data-state="${esc(status?.state || (checkable(server) ? 'checking' : 'none'))}">
    <span class="mcpc-state">${state}</span>${detail ? `<span class="mcpc-state-detail" title="${esc(tip || detail)}">${detail}</span>` : ''}${action}
  </div>`;
}

// Where a column's agent stands with a server: a tick when it has it, a
// dashed hole that adds it when Sync can, and an empty cell when it cannot.
// The agent's mark sits in the cell too, for a phone, which has no headings.
function agentCellHtml(server, agent, canManage) {
  const member = (server.agents || []).find(item => item.agent === agent.id);
  const mark = `<span class="mcpc-cell-agent" aria-hidden="true">${agentMark(agent.id)}</span>`;
  if (member) {
    const as = member.name === server.name ? '' : ` as ${member.name}`;
    const said = `${agent.label} has it${as}`;
    return `<div class="mcpc-agent-cell" role="cell">${mark}<span class="mcpc-cell" data-cell="has" title="${esc(FROM[member.scope] ? `${said}. ${FROM[member.scope]}` : said)}">${CHECK_ICON}<span class="sr-only">${esc(said)}</span></span></div>`;
  }
  if (lackingIds(server).includes(agent.id)) {
    const said = `Add ${server.name} to ${agent.label}`;
    return `<div class="mcpc-agent-cell" role="cell">${mark}${canManage
      ? `<button type="button" class="mcpc-cell" data-cell="lacks" data-mcpc="sync-to" data-server="${esc(server.id)}" data-agent="${esc(agent.id)}" aria-label="${esc(said)}" title="${esc(said)}">${PLUS_ICON}</button>`
      : `<span class="mcpc-cell" data-cell="lacks" title="${esc(`${agent.label} does not have it`)}">${PLUS_ICON}<span class="sr-only">${esc(agent.label)} does not have it</span></span>`}</div>`;
  }
  return `<div class="mcpc-agent-cell" role="cell" data-none>${mark}<span class="mcpc-cell" data-cell="none" title="${esc(`${agent.label} does not have it`)}"><span class="sr-only">${esc(agent.label)} does not have it</span></span></div>`;
}

// Small tags beside a server's name: another name an agent uses for it, and
// where it comes from when that is not the agents' own config.
function tagsHtml(server) {
  const tags = [
    ...(server.agents || []).filter(member => member.name !== server.name).map(member => `${member.name} on ${member.label}`),
    server.readOnly ? 'Shared in .mcp.json' : '',
    server.source === 'saved' ? 'Only in this environment' : '',
    server.picked ? 'Picked from a project' : '',
  ].filter(Boolean);
  return tags.map(tag => `<span class="mcpc-tag">${esc(tag)}</span>`).join('');
}

// Where the trash button takes a server off: every agent that holds it
// itself, or only the throwaway environment it was pasted or picked in (a
// picked one stays in its project). A server a repo shares in .mcp.json is
// not Orc's to remove.
function trashedFrom(server) {
  if (server.picked || server.source !== 'agents') return 'this environment';
  const labels = (server.agents || []).filter(agent => agent.scope !== 'shared').map(agent => agent.label);
  return server.readOnly || !labels.length ? '' : andList(labels);
}

// Edit for a server an agent holds itself (a server an environment picked is
// changed from its project), and a trash button that removes it without
// asking. A screen reader hears which server each button is for.
function serverActions(server) {
  const named = `<span class="sr-only"> ${esc(server.name)}</span>`;
  const id = esc(server.id);
  const from = trashedFrom(server);
  return [
    server.source === 'agents' && !server.readOnly && !server.picked ? `<orc-button variant="ghost" size="compact" data-mcpc="edit-agent-server" data-server="${id}">Edit${named}</orc-button>` : '',
    from ? `<orc-icon-button size="compact" class="mcpc-trash" label="Remove ${esc(server.name)} from ${esc(from)}" data-mcpc="trash" data-server="${id}">${TRASH_ICON}</orc-icon-button>` : '',
  ].join('');
}

function serverHtml(server, { agents, canManage, statusOf }) {
  const name = checkable(server)
    ? `<button type="button" class="mcpc-server-name" data-mcpc-server="${esc(server.id)}">${esc(server.name)}</button>`
    : `<span class="mcpc-server-name">${esc(server.name)}</span>`;
  return `<div class="mcpc-row mcpc-server" role="row" data-transport="${esc(server.transport)}">
    <div class="mcpc-server-main" role="cell">
      <div class="mcpc-server-line">${name}${tagsHtml(server)}</div>
      <code class="mcpc-server-address">${esc(server.transport === 'command' && server.command ? server.command : server.url)}</code>
    </div>
    ${statusHtml(server, statusOf(server), canManage)}
    ${agents.map(agent => agentCellHtml(server, agent, canManage)).join('')}
    <div class="mcpc-server-actions" role="cell">${canManage ? serverActions(server) : ''}</div>
  </div>`;
}

// One heading per agent, with Add N when Sync can add N servers to it.
function agentHeadingHtml(agent, servers, canManage) {
  const lacking = servers.filter(server => lackingIds(server).includes(agent.id)).length;
  const add = canManage && lacking ? `<button type="button" class="mcpc-link" data-mcpc="sync-agent" data-agent="${esc(agent.id)}" title="Add the ${esc(serverCount(lacking))} ${esc(agent.label)} does not have">Add ${lacking}<span class="sr-only"> ${lacking === 1 ? 'server' : 'servers'} to ${esc(agent.label)}</span></button>` : '';
  return `<div class="mcpc-agent-head" role="columnheader" title="${esc(agent.label)}"><span class="mcpc-agent-who">${agentHeadHtml(agent.id, agent.label)}</span>${add}</div>`;
}

// The line over the table: how many servers there are and how many need
// something, then when Orc last checked them and Check again.
function summaryHtml(servers, check) {
  const checked = servers.filter(checkable);
  const states = checked.map(server => check.statusOf(server)?.state || 'checking');
  const count = state => states.filter(item => item === state).length;
  const parts = [
    count('connected') ? `${count('connected')} connected` : '',
    count('sign-in') ? `${count('sign-in')} not signed in` : '',
    count('failed') ? `<span class="mcpc-summary-bad">${count('failed')} not answering</span>` : '',
  ].filter(Boolean);
  const running = states.includes('checking');
  const when = running ? 'Checking…' : (check.at ? `Checked at ${new Date(check.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : '');
  return `<div class="mcpc-summary">
    <p><b>${serverCount(servers.length)}.</b>${parts.length && !running ? ` ${parts.join(', ')}.` : ''}</p>
    ${checked.length ? `<span class="mcpc-summary-when" aria-live="polite">${esc(when)}</span><orc-button variant="ghost" size="compact" data-mcpc="check-again"${running ? ' aria-disabled="true"' : ''}>Check again</orc-button>` : ''}
  </div>`;
}

// Under a folder's table: the Global servers its agents load as well.
function inheritedHtml(view) {
  const names = Array.isArray(view.inherited) ? view.inherited : [];
  if (!names.length || !view.project) return '';
  const shown = names.slice(0, INHERITED_NAMED).map(name => `<code>${esc(name)}</code>`).join(', ');
  const more = names.length > INHERITED_NAMED ? `, and ${names.length - INHERITED_NAMED} more` : '';
  return `<p class="mcpc-inherited">Agents in ${esc(view.project.name)} also load Global's ${serverCount(names.length)}: ${shown}${more}. <button type="button" class="mcpc-link" data-mcpc="open-global">Show Global</button></p>`;
}

// A tab's servers as a table: each one's status from `check` (its
// statusOf(server) and when it last ran), and, for a project, a column per
// agent. `environment` is true for a throwaway environment's tab, whose
// servers were pasted or picked for it and go to no agent.
export function serversHtml(view, environment = false, check = { at: 0, statusOf: () => null }) {
  if (view.error) return `<orc-callout variant="red">${esc(view.error)}</orc-callout>`;
  if (!view.loaded) return '<p class="mcpc-note">Looking for MCP servers…</p>';
  if (!view.servers.length) {
    return `<p class="mcpc-note">${environment ? 'No MCP servers yet.'
      : `Claude and Codex have no MCP servers here.${view.canManage ? ' Add one, or paste its URL anywhere on this page.' : ''}`}</p>`;
  }
  const agents = environment ? [] : view.agents || [];
  const options = { agents, canManage: view.canManage, statusOf: check.statusOf };
  const hint = environment ? 'A chat\'s agent loads only these. Pick one to sign in and try its tools yourself.'
    : (view.canManage ? 'Paste a server\'s URL anywhere on this page to add it.' : '');
  return `${summaryHtml(view.servers, check)}
    <div class="mcpc-servers" role="table" aria-label="MCP servers"${agents.length ? ` data-agents style="--mcpc-agents: ${agents.length}"` : ''}>
      <div class="mcpc-row mcpc-servers-head" role="row">
        <div role="columnheader">Server</div><div role="columnheader">Status</div>
        ${agents.map(agent => agentHeadingHtml(agent, view.servers, view.canManage)).join('')}
        <div role="columnheader"><span class="sr-only">Actions</span></div>
      </div>
      ${view.servers.map(server => serverHtml(server, options)).join('')}
    </div>
    ${environment ? '' : inheritedHtml(view)}
    ${hint ? `<p class="mcpc-list-hint">${hint}</p>` : ''}`;
}

// A project's tab before it has a server: a URL to add, a local command, and
// the servers every project already gets from Global. Global's own tab says
// where its servers go instead. A paired device, which cannot add one, sees
// the heading and the line about Global only.
export function projectEmptyHtml(view, globalServers = 0) {
  const { project } = view;
  const global = project.kind === GLOBAL;
  const heading = global ? 'No global MCP servers yet' : `No MCP servers in ${esc(project.name)} yet`;
  const add = view.canManage ? `<p>${global ? "Paste a server's URL and choose which agents get it in every project."
    : "Paste a server's URL and choose which agents get it."} Orc copies each config file before it changes it.</p>
    <div class="mcpc-quick-add">
      <input type="url" id="mcpc-project-url" placeholder="https://example.com/mcp" aria-label="URL of the MCP server to add" autocomplete="off" spellcheck="false">
      <orc-button data-mcpc="prompt-add">Add server</orc-button>
    </div>
    <p class="mcpc-field-error" data-mcpc-error="project" hidden></p>
    <orc-button variant="ghost" size="compact" data-mcpc="prompt-add-command">Or add a local command</orc-button>` : '';
  const inherited = !global && globalServers > 0
    ? `<p class="mcpc-empty-global">Agents in ${esc(project.name)} already get Global's ${serverCount(globalServers)}. <button type="button" class="mcpc-link" data-mcpc="open-global">Show Global</button></p>` : '';
  return `<div class="mcpc-empty-card">
    <span class="mcpc-empty-icon">${MCP_CLIENT_ICON}</span>
    <h2>${heading}</h2>
    ${add}${inherited}
  </div>`;
}

export function membersText(server) {
  return (server.agents || []).map(member => (member.name === server.name ? member.label : `${member.label} (as ${member.name})`)).join(', ');
}
