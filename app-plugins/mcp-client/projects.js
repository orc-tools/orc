// What the MCP client shows of a project's or environment's servers, as
// markup: the table with each server's status and agents, and the prompt of a
// project that has none. client-view.js owns the state and the clicks.
import { esc } from '/js/core.js';
import { harnessMark } from '/js/agent-marks.js';
import { andList, ICON_ATTRS, MCP_CLIENT_ICON } from './agent-servers.js';
import { GLOBAL, PLUS_ICON, placeHash } from './places.js';

const TRASH_ICON = `<svg ${ICON_ATTRS}><path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v6M14 11v6"/></svg>`;
const GEMINI_MARK = ['Gemini', '<svg viewBox="0 0 24 24" fill="#6b9eff"><path d="M12 2c.7 5.2 4.8 9.3 10 10-5.2.7-9.3 4.8-10 10-.7-5.2-4.8-9.3-10-10 5.2-.7 9.3-4.8 10-10Z"/></svg>'];

function markFor(id) {
  const base = String(id || '').split(':')[0];
  return harnessMark(base) || (base === 'gemini' ? GEMINI_MARK : null);
}

const serverCount = count => (count === 1 ? '1 server' : `${count} servers`);

// A folder's name is its last part, until Orc has said what it is called.
export const projectName = key => (key === GLOBAL ? 'Global' : key.split('/').filter(Boolean).pop() || key);

// Where a project is: its folder, or what Global is for.
export function projectWhere(project) {
  if (project.kind === GLOBAL) return 'Every project gets these';
  return `${project.path || ''}${project.missing ? ' (folder not found)' : ''}`;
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
// The tools a status names before it says how many more there are.
const TOOLS_NAMED = 3;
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

// Each state as its dot and its name, the same in the table and the list.
const STATES = { connected: ['ok', 'Connected'], 'sign-in': ['off', 'Not signed in'], failed: ['fail', 'Not answering'] };

const dotHtml = (tone, extra = '') => `<i class="mcpc-dot" data-dot="${tone}"${extra}></i>`;

// An open server's dot, which has only a title to name its state in.
export function statusDotHtml(status) {
  const [tone, word] = status?.state === 'checking' ? ['none', 'Checking…'] : STATES[status?.state] || ['none', 'Not checked yet'];
  const said = esc(status?.label || word);
  return dotHtml(tone, ` role="img" aria-label="${said}" title="${said}"`);
}

// What a status cell says: the state with its dot, one line under it, and
// Sign in where the server asks for one. A server Orc cannot connect to says
// so instead of a state. `project` is whose server it is.
function statusHtml(server, status, canManage, project) {
  const named = `<span class="sr-only"> ${esc(server.name)}</span>`;
  const [tone, word] = STATES[status?.state] || ['none', ''];
  let state = `${dotHtml(tone)}${esc(status?.label || word)}`;
  let detail;
  let tip = '';
  let action = '';
  if (server.transport === 'command') [state, detail] = [`${dotHtml('none')}Local command`, 'Not checked: Orc connects to URLs only'];
  else if (!checkable(server)) [state, detail] = [`${dotHtml('none')}SSE server`, 'Not checked: Orc connects to Streamable HTTP only'];
  else if (!status || status.state === 'checking') [state, detail] = ['<span class="status-spinner" aria-hidden="true"></span>Checking…', ''];
  else if (status.state === 'connected') {
    const count = status.tools.length;
    const shown = status.tools.slice(0, TOOLS_NAMED).join(', ') + (count > TOOLS_NAMED ? `, and ${count - TOOLS_NAMED} more` : '');
    const said = count === 1 ? '1 tool' : `${count} tools`;
    detail = count ? `${said}: <code>${esc(shown)}</code>` : 'No tools';
    tip = count ? `${said}: ${shown}` : '';
  } else if (status.state === 'sign-in') {
    detail = canManage ? 'Sign in to see its tools' : 'Sign in from Orc on this computer';
    if (canManage) action = `<orc-button variant="ghost" size="compact" data-mcpc="sign-in" data-server="${esc(server.id)}" data-project="${esc(project)}">Sign in${named}</orc-button>`;
  } else {
    tip = status.error || 'The server did not say why.';
    detail = esc(tip);
  }
  return `<div class="mcpc-server-status" role="cell" data-state="${esc(status?.state || (checkable(server) ? 'checking' : 'none'))}">
    <span class="mcpc-state">${state}</span>${detail ? `<span class="mcpc-state-detail" title="${esc(tip || detail)}">${detail}</span>` : ''}${action}
  </div>`;
}

// Where a column's agent stands with a server: a tick when it has it, a
// dashed hole that adds it when it can be added here, and an empty cell when not.
// The agent's mark sits in the cell too, for a phone, which has no headings.
function agentCellHtml(server, agent, canManage) {
  const member = (server.agents || []).find(item => item.agent === agent.id);
  const mark = `<span class="mcpc-cell-agent" aria-hidden="true">${agentMark(agent.id)}</span>`;
  if (member) {
    const as = member.name === server.name ? '' : ` as ${member.name}`;
    const said = `${agent.label} has it${as}`;
    return `<div class="mcpc-agent-cell" role="cell">${mark}<span class="mcpc-cell" data-cell="has" title="${esc(FROM[member.scope] ? `${said}. ${FROM[member.scope]}` : said)}">${CHECK_ICON}<span class="sr-only">${esc(said)}</span></span></div>`;
  }
  if (canManage && lackingIds(server).includes(agent.id)) {
    const said = `Add ${server.name} to ${agent.label}`;
    return `<div class="mcpc-agent-cell" role="cell">${mark}<button type="button" class="mcpc-cell" data-cell="lacks" data-mcpc="sync-to" data-server="${esc(server.id)}" data-agent="${esc(agent.id)}" aria-label="${esc(said)}" title="${esc(said)}">${PLUS_ICON}</button></div>`;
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

// A row of the table. `project` is whose server it is: a project's table
// borrows Global's rows, which open under Global and are changed only there.
function serverHtml(server, { project, borrowed = false, agents, canManage, statusOf }) {
  const name = checkable(server)
    ? `<a class="mcpc-server-name" href="${esc(placeHash({ project, server: server.id }))}" data-mcpc-server="${esc(server.id)}">${esc(server.name)}</a>`
    : `<span class="mcpc-server-name">${esc(server.name)}</span>`;
  return `<div class="mcpc-row ${borrowed ? 'mcpc-borrowed' : 'mcpc-server'}" role="row" data-transport="${esc(server.transport)}">
    <div class="mcpc-server-main" role="cell">
      <div class="mcpc-server-line">${name}${tagsHtml(server)}</div>
      <code class="mcpc-server-address">${esc(server.transport === 'command' && server.command ? server.command : server.url)}</code>
    </div>
    ${statusHtml(server, statusOf(server), canManage, project)}
    ${agents.map(agent => agentCellHtml(server, agent, canManage && !borrowed)).join('')}
    <div class="mcpc-server-actions" role="cell">${canManage && !borrowed ? serverActions(server) : ''}</div>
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

// Under a folder's own servers: Global's, which its agents load as well.
function fromGlobalHtml(view, options) {
  const servers = view.inherited || [];
  if (!servers.length) return '';
  return `<div class="mcpc-group" role="row"><div role="cell">
      <h3>From Global</h3><p>${serverCount(servers.length)} every project gets</p>
      <a class="mcpc-link" href="${esc(placeHash({ project: GLOBAL }))}">Open Global</a>
    </div></div>
    ${servers.map(server => serverHtml(server, { ...options, project: GLOBAL, borrowed: true })).join('')}`;
}

// A place's servers as a table: each one's status from `check` (its
// statusOf(server) and when it last ran), and, for a project, a column per
// agent. `environment` is true for a throwaway environment, whose servers
// were pasted or picked for it and go to no agent. A project with none of its
// own shows Global's alone, under the prompt for its first.
export function serversHtml(view, environment = false, check = { at: 0, statusOf: () => null }) {
  if (view.error) return `<orc-callout variant="red">${esc(view.error)}</orc-callout>`;
  if (!view.loaded) return '<p class="mcpc-note">Looking for MCP servers…</p>';
  const own = view.servers.length > 0;
  if (!own && environment) return '<p class="mcpc-note">No MCP servers yet.</p>';
  if (!own && !view.inherited?.length) return '';
  const agents = environment ? [] : view.agents || [];
  const options = { project: view.project?.key || '', agents, canManage: view.canManage, statusOf: check.statusOf };
  const hint = !own ? '' : environment ? 'A chat\'s agent loads only these. Pick one to sign in and try its tools yourself.'
    : (view.canManage ? `Paste a server's URL anywhere on this page to add it to ${esc(view.project?.name || 'this project')}.` : '');
  return `${own ? summaryHtml(view.servers, check) : ''}
    <div class="mcpc-servers" role="table" aria-label="MCP servers"${agents.length ? ` data-agents style="--mcpc-agents: ${agents.length}"` : ''}>
      <div class="mcpc-row mcpc-servers-head" role="row">
        <div role="columnheader">Server</div><div role="columnheader">${agents.length ? "Orc's connection" : 'Status'}</div>
        ${agents.map(agent => agentHeadingHtml(agent, view.servers, view.canManage)).join('')}
        <div role="columnheader"><span class="sr-only">Actions</span></div>
      </div>
      ${view.servers.map(server => serverHtml(server, options)).join('')}
      ${fromGlobalHtml(view, options)}
    </div>
    ${hint ? `<p class="mcpc-list-hint">${hint}</p>` : ''}`;
}

// A project before it has a server: a URL to add, or a local command. Global
// says where its servers go instead. A paired device, which cannot add one,
// sees the heading only.
export function projectEmptyHtml(view) {
  const { project } = view;
  const global = project.kind === GLOBAL;
  const heading = global ? 'No global MCP servers yet' : `No MCP servers in ${esc(project.name)} yet`;
  return `<div class="mcpc-empty-card">
    <span class="mcpc-empty-icon">${MCP_CLIENT_ICON}</span>
    <h2>${heading}</h2>
    ${view.canManage ? `<p>${global ? "Paste a server's URL and choose which agents get it in every project."
    : "Paste a server's URL and choose which agents get it."} Orc copies each config file before it changes it.</p>
    <div class="mcpc-quick-add">
      <input type="url" id="mcpc-project-url" placeholder="https://example.com/mcp" aria-label="URL of the MCP server to add" autocomplete="off" spellcheck="false">
      <orc-button data-mcpc="prompt-add">Add server</orc-button>
    </div>
    <p class="mcpc-field-error" data-mcpc-error="prompt" hidden></p>
    <orc-button variant="ghost" size="compact" data-mcpc="prompt-add-command">Or add a local command</orc-button>` : ''}
  </div>`;
}

// How the open server's card names Orc's own connection when agents have the
// server too: each of those has its own sign-in, which this says nothing about.
export const ORC_STATES = { idle: 'Orc is not connected', connecting: 'Orc is connecting…', connected: 'Orc is connected',
  failed: 'Orc could not connect', disconnected: 'Orc is disconnected' };

const SIGN_INS = { connected: 'Connected', 'signed-in': 'Signed in', token: 'Signed in with a token', headers: 'Sends its own headers',
  open: 'No sign-in needed', 'signed-out': 'Not signed in', failed: 'Not answering' };

// One card row per agent that has the server: whether that agent is signed in,
// and the command to run when it is not. `agents` is what Orc last answered,
// and `asking` is set while it checks.
export function signInFacts(server, { agents, asking }) {
  return (server.agents || []).map(member => {
    const its = agents?.find(row => row.agent === member.agent);
    const said = !its && (asking || !agents) ? 'Checking…' : SIGN_INS[its?.state] || 'Could not check';
    const text = member.name === server.name ? said : `${said} (as ${member.name})`;
    return [member.label, its?.command ? { text: `${text}. To sign in, run:`, code: its.command } : text];
  });
}

export function membersText(server) {
  return (server.agents || []).map(member => (member.name === server.name ? member.label : `${member.label} (as ${member.name})`)).join(', ');
}
