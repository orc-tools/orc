// The MCP client screen (#mcp-client). One list down the side holds every
// place: Global, the projects an agent keeps MCP servers for, and the
// throwaway environments open now, with the servers open in each under it. The
// address names the place beside it (places.js), so Back, a reload and a link
// all land there.
//
// A project shows its servers with the agents that have each one, then the
// servers it gets from Global. Opening a server with a URL shows the same
// inspector as a run's MCP tab (ui/js/mcp-tab.js). The plugin's backend.py
// reads the agents' config, holds Orc's own sign-in and forwards each
// inspector action. agent-servers.js adds a server to the agents, edits or
// removes it on them, and syncs it to the ones that lack it.
//
// A throwaway environment holds the servers pasted into it or picked for it,
// with an agent chat beside them (env-chat.js) that loads only those. Orc
// holds the environments, and closing one deletes all of it.
//
// Each open server is an inspector scope with its own typed arguments and
// results. This browser remembers the open servers and their names, and every
// Orc window lists the same ones, each with its own one showing.
import { $, SIGN_IN_WAIT_MS, announce, esc, openSignIn, watchSignIn } from '/js/core.js';
import { bindContextMenu, hideContextMenu, placeContextMenu } from '/js/context-menu.js';
import { keepProjectIcons } from '/js/filters.js';
import { loadStyle } from '/js/lazy-css.js';
import { toast } from '/js/toast.js';
import {
  copyMcpScope, forgetMcpScope, mcpFetchJson, mcpMounted, mcpScopeUsed, mountMcpInspector, reloadMcp, repaintMcpServers, unmountMcp,
} from '/js/mcp-tab.js';
import { CLOSE_ICON, ICON_ATTRS, MCP_CLIENT_ICON, andList, changeNotice, openAgentEditor, pastedUrl, removeFromAgents, syncServers } from './agent-servers.js';
import { openSyncPreview } from './sync-preview.js';
import { forgetEnvChat, mountEnvChat, unmountEnvChat } from './env-chat.js';
import {
  closeDialogHtml, closingLoses, environmentActionsHtml, environmentFactsHtml, environmentLabel, environmentsHtml, pickerHtml,
} from './environment.js';
import { CHEVRON_ICON, GLOBAL, HASH, NAME_LIMIT, environmentId, isEnvironment, parsePlace, placeHash, projectsHtml, renameHtml } from './places.js';
import {
  ORC_STATES, candidatesHtml, checkStatus, checkable, membersText, projectEmptyHtml, projectName, projectWhere, serversHtml, signInFacts,
  statusDotHtml, statusKey,
} from './projects.js';
import { secretStoreName } from '/js/platform.js';

const SCOPE = ':mcp-client';
const API = '/api/mcp-client';
const BACK_ICON = `<svg ${ICON_ATTRS}><path d="M15 6l-6 6 6 6"/></svg>`;
const MORE_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>';
const SAVED_KEY = 'orcMcpClientTabs';
// What is saved. Version 2 saved tabs: a project or an environment each, with
// the server it had open.
const SAVED_VERSION = 3;
const OPEN_ID = /^[a-z0-9]{8}$/;
const MAX_OPEN = 12;
const CLOSED_KEPT = 50;
const LONG_PRESS_MS = 500;
// Orc keys each connection to a server by a tab id. Global and the projects
// share this one, so a server opened from a table is already connected.
const LIST_TAB = 'list';
// Under NARROW the list and the place take turns, and under ROOMY an
// environment, which has a chat beside it, takes turns with the list too.
const NARROW = 860;
const ROOMY = 1180;

const NO_VIEW = { servers: [], agents: [], project: null, canManage: false, redirectUri: '', loaded: false, error: '',
  environment: null, chatAgents: [], inherited: [] };

let section = null;
let active = false;
let lifetime = null;
let signInWatch = 0;
// What shows beside the list, as {project, server, own}, or null while a
// narrow screen shows the list alone.
let place = null;
// Where a bare #mcp-client goes, and where leaving an environment does.
let lastPlace = null;
let lastProject = GLOBAL;
// Each open server is {id, name, label, server, project, own}: `name` is ''
// until someone renames it, `label` is the server's own name, and `own` marks
// a duplicate, which has its own connection.
let opened = [];
// The id of the server that was opened and not yet used. Only this window
// lists it, and the next one opened takes its place.
let lookedAt = '';
// What Orc last answered for each project and environment.
const views = new Map();
// Each one's status check of its servers: when it last finished, a count that
// tells a newer check from an older one, and each server's status by statusKey.
const checks = new Map();
// The projects and environments as Orc last answered them, and their names.
let listing = null;
let listingError = '';
let listingRead = 0;
const names = new Map();
let hiddenOpen = false;
// The saved servers as this window last read or wrote them, and when a window
// last changed the projects or environments themselves.
let stored = null;
let changedAt = 0;
// The servers any window closed lately, as [id, time], so a window that has
// not heard yet cannot bring one back.
let closedLately = [];
let width = 'wide';
let renaming = '';
let pressTimer = 0;
let longPressed = false;
let menu = null;
// The row the menu is about, and what it opened from.
let menuFor = { key: '', anchor: null };
// An address goTo has shown already, whose hashchange is still to come.
let routed = '';
// How far down the list of places was when a phone left it for one.
let listTop = 0;
const sources = new Map();
// Each read of a view is numbered as it starts, and each change as it lands,
// so an answer older than what shows is left out.
let readCount = 0;
const adoptedRead = new Map();

const json = body => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) });

function errorOf(response, reply, fallback) {
  if (!response) return 'Orc did not answer. Check that it is still running, then try again.';
  return typeof reply.error === 'string' ? reply.error : fallback;
}

const viewOf = project => views.get(project) || NO_VIEW;
const placeName = project => names.get(project) || (isEnvironment(project) ? 'New environment' : projectName(project));
// The tab id a place's own table connects through.
const listTab = project => (isEnvironment(project) ? environmentId(project) : LIST_TAB);
const tabOf = item => (item.own ? item.id : listTab(item.project));
const addressOf = item => ({ project: item.project, server: item.server, own: item.own ? item.id : '' });
const isAt = (item, at) => Boolean(at?.server) && placeHash(addressOf(item)) === placeHash(at);
const currentOpen = () => opened.find(item => isAt(item, place));
// The key of the list's row for what shows now.
const currentKey = () => currentOpen()?.id || place?.project || '';
// A server is one scope however often it is opened and closed, and in
// whichever window. A duplicate is another.
const scopeOf = item => `${SCOPE}:${item.own ? item.id : `${item.project}:${item.server}`}`;

const act = (project, tab, body) => mcpFetchJson(`${API}/act`, json({ ...body, tab, project }));

// What an open server's inspector reads and sends through.
function sourceFor(item) {
  const scope = scopeOf(item);
  if (!sources.has(scope)) {
    const { project, server: serverId, own } = item;
    const tab = tabOf(item);
    const source = {
      id: scope,
      keep: true,
      pending: new Set(),
      // A duplicate's own state. Any other server's is its table's.
      status: null,
      loadError: 'Could not read the MCP servers.',
      // Whether each agent that has the server is signed in to it: what Orc
      // last answered, when, the check under way, the agents it was for, and
      // whether to ask again once it ends.
      signIns: { agents: null, at: 0, asking: null, members: '', owed: false },
      stateWord: (server, status) => (asksAgents(project, server) ? ORC_STATES[status] : ''),
      pick: () => serverId,
      // The inspector is told of its one server. Once the agents no longer
      // have it that is none, so it does not open another.
      async load(options) {
        const result = await loadView(project, tab, options);
        const servers = (result.data.servers || []).filter(server => server.id === serverId);
        if (servers.some(server => asksAgents(project, server))) {
          // An agent given the server since the last check has no answer yet.
          const members = servers[0].agents.map(member => member.agent).join(' ');
          const { signIns } = source;
          const again = members !== signIns.members;
          signIns.owed ||= again && Boolean(signIns.asking);
          signIns.members = members;
          checkSignIns(item, { again });
        }
        return result.response?.ok ? { ...result, data: { ...result.data, servers } } : result;
      },
      post(body) {
        if (body.action === 'connect') {
          hear({ state: 'checking' });
          if (asksAgents(project, viewOf(project).servers.find(server => server.id === serverId))) checkSignIns(item, { again: true });
        }
        const sent = act(project, tab, body);
        const settled = () => source.pending.delete(sent);
        source.pending.add(sent);
        sent.then(settled, settled);
        sent.then(({ response, data }) => {
          if (body.action === 'disconnect') hear(null);
          else if (body.action === 'list' && body.what === 'tools') hear(checkStatus(response, data));
          else if (body.action === 'connect') hear(response?.ok ? { state: 'connected', tools: [] } : checkStatus(response, data));
        }, () => hear(null));
        return sent;
      },
      facts(server) {
        const sign = server.signIn || {};
        let host = '';
        try { host = sign.signedIn && sign.issuer ? new URL(sign.issuer).host : ''; } catch { host = ''; }
        const headers = [...new Set([...(server.agentHeaders || []), ...(server.headers || [])])];
        const rows = [];
        if (asksAgents(project, server)) {
          rows.push(['Orc', sign.signedIn ? (host ? `Signed in at ${host}` : 'Signed in') : 'No sign-in']);
          if (headers.length) rows.push(['Headers', headers.join(', ')]);
          return [...rows, ...signInFacts(server, source.signIns)];
        }
        if (server.agents?.length) rows.push(['On', membersText(server)]);
        if (sign.signedIn) rows.push(['Sign-in', host || 'Signed in']);
        if (headers.length) rows.push(['Headers', headers.join(', ')]);
        return sign.signedIn || headers.length ? rows : [...rows, ['Sign-in', 'None']];
      },
      serverActions(server, state) {
        if (!viewOf(project).canManage) return [];
        const signedIn = server.signIn?.signedIn;
        const wantsSignIn = state.status === 'failed' && state.auth;
        return [
          wantsSignIn || !signedIn ? { action: 'sign-in', label: 'Sign in', lead: wantsSignIn, primary: wantsSignIn } : null,
          signedIn ? { action: 'sign-out', label: 'Sign out' } : null,
          ...signInCommands(server, source).map(({ agent, label }) => (
            { action: `${COPY_COMMAND}${agent}`, label: `Copy ${label}'s command`, lead: true })),
          { action: 'edit', label: server.source === 'agents' ? 'Sign-in settings…' : 'Edit server…' },
          // A server an environment picked is changed from its project.
          server.source === 'agents' && !server.readOnly && !server.picked ? { action: 'edit-on-agents', label: 'Edit server…' } : null,
          server.lacks?.length ? { action: 'sync', label: `Sync to ${andList(server.lacks)}` } : null,
          server.picked ? { action: 'unpick', label: 'Remove from environment' } : null,
        ].filter(Boolean);
      },
      onAction(action) {
        if (action.startsWith(COPY_COMMAND)) copyCommand(item, action.slice(COPY_COMMAND.length));
        else if (action === 'sign-in') signIn(project, serverId);
        else if (action === 'sign-out') signOut(project, serverId);
        else if (action === 'edit') openEditor(project, serverId);
        else if (action === 'edit-on-agents') editOnAgents(project, serverId);
        else if (action === 'sync') sync(project, serverId);
        else if (action === 'unpick') trash(project, serverId);
      },
    };
    // The inspector's requests say how the server is, so its row in the list
    // and its line in the table agree with what is on screen.
    const hear = status => {
      if (sources.get(scope) !== source) return;
      if (own) source.status = status;
      else setStatus(project, viewOf(project).servers.find(server => server.id === serverId), status);
      repaintSoon();
    };
    sources.set(scope, source);
  }
  return sources.get(scope);
}

// ---------- the agents' own sign-ins ----------

const COPY_COMMAND = 'copy-command:';
// How long an answer stands before opening the server asks again.
const SIGN_INS_FRESH_MS = 30_000;

// An environment's chat gets Orc's own sign-in, so only a project's server has
// agents whose sign-ins matter.
const asksAgents = (project, server) => !isEnvironment(project) && Boolean(server?.agents?.length);

// The agents Orc has a sign-in command for, by the names the card gives them.
const signInCommands = (server, source) => (server.agents || []).flatMap(({ agent, label }) => {
  const command = source.signIns.agents?.find(row => row.agent === agent)?.command;
  return command ? [{ agent, label, command }] : [];
});

// Asks each agent whether it is signed in to an open server, and keeps what
// shows until it has answered. `again` asks however fresh the last answer is.
function checkSignIns(item, { again = false } = {}) {
  const scope = scopeOf(item);
  const source = sources.get(scope);
  if (!source) return;
  const { signIns } = source;
  if (signIns.asking || (!again && Date.now() - signIns.at < SIGN_INS_FRESH_MS)) return;
  signIns.asking = mcpFetchJson(`${API}/servers/${item.server}/agent-sign-ins?project=${encodeURIComponent(item.project)}`)
    .then(({ response, data }) => {
      signIns.agents = response?.ok ? rows(data.agents, Boolean) : signIns.agents || [];
      signIns.at = Date.now();
    }).finally(() => {
      signIns.asking = null;
      if (sources.get(scope) !== source) return;
      if (signIns.owed) {
        signIns.owed = false;
        checkSignIns(item, { again: true });
      }
      repaintMcpServers(scope);
    });
}

// Coming back from the terminal the command ran in shows what it changed. A
// check already under way may have asked before that, so another follows it.
function recheckSignIns() {
  const item = active ? currentOpen() : null;
  const signIns = item && sources.get(scopeOf(item))?.signIns;
  if (!signIns?.agents?.some(row => row.state === 'signed-out')) return;
  signIns.owed = Boolean(signIns.asking);
  checkSignIns(item, { again: true });
}

async function copyCommand(item, agent) {
  const server = viewOf(item.project).servers.find(row => row.id === item.server);
  const found = server && signInCommands(server, sourceFor(item)).find(row => row.agent === agent);
  if (!found) return;
  try {
    await navigator.clipboard.writeText(found.command);
    setNotice(`Copied. Run it in a terminal to sign ${found.label} in.`);
  } catch {
    setNotice(`Orc could not copy the command. It is ${found.command}`, true);
  }
}

// Reads a project's or an environment's servers. `tab` says whose
// connections the answer speaks of: the inspector reads those from the reply
// itself, so the kept view never needs them.
async function loadView(project, tab = listTab(project), options) {
  const read = ++readCount;
  const result = await mcpFetchJson(`${API}?tab=${tab}&project=${encodeURIComponent(project)}`, options);
  if (result.response?.ok) {
    if (read > (adoptedRead.get(project) || 0)) adopt(project, result.data, read);
  }
  else if (result.response?.status === 400 && project !== GLOBAL) {
    // The environment was closed in another window or sat unused for 7 days,
    // or no agent has anything in the folder any more.
    const name = placeName(project);
    for (const key of ['projects', 'environments']) if (listing) listing[key] = listing[key].filter(row => row.key !== project);
    if (forgetPlace(project)) setNotice(isEnvironment(project) ? `${name} was closed.` : `Orc no longer lists ${name}.`);
  } else {
    views.set(project, { ...viewOf(project), loaded: true, error: `Could not read the MCP servers. ${errorOf(result.response, result.data, '')}`.trim() });
    repaint();
  }
  return result;
}

const rows = (value, wanted) => (Array.isArray(value) ? value.filter(wanted) : []);

function adopt(project, reply, read = ++readCount) {
  adoptedRead.set(project, read);
  const view = { servers: rows(reply.servers, Boolean), canManage: reply.canManage === true,
    agents: rows(reply.agents, Boolean), project: reply.project || null,
    redirectUri: typeof reply.redirectUri === 'string' ? reply.redirectUri : '', loaded: true, error: '',
    environment: reply.environment || null, chatAgents: rows(reply.chatAgents, Boolean),
    inherited: rows(reply.inherited, server => typeof server?.id === 'string') };
  views.set(project, view);
  if (typeof reply.project?.name === 'string') names.set(project, reply.project.name);
  updateListing(project, view);
  for (const server of view.servers) {
    if (server.notice?.text) setNotice(`${server.name}: ${server.notice.text}`, !server.notice.ok);
  }
  const gone = [];
  let relabelled = false;
  for (const item of opened) {
    if (item.project !== project) continue;
    const server = view.servers.find(row => row.id === item.server);
    if (!server || !checkable(server)) gone.push(item);
    else if (server.name !== item.label) {
      item.label = server.name;
      relabelled = true;
    }
  }
  if (gone.length) {
    if (gone.includes(currentOpen())) announce(`${labelOf(currentOpen())} is no longer in ${placeName(project)}`);
    dropOpened(gone);
  } else if (relabelled) save();
  repaint();
  if (active && place?.project === project && !place.server) checkServers(project);
}

// The list's counts follow each view as it is read, without asking for the
// whole listing again.
function updateListing(project, view) {
  if (!listing) return;
  const count = (key, servers) => {
    const row = listing.projects.find(item => item.key === key);
    if (row) row.servers = servers;
  };
  if (view.environment) {
    listing.environments = listing.environments.map(item => (item.key === project ? view.environment : item));
    names.set(project, environmentLabel(view.environment));
  } else {
    count(project, view.servers.length);
    if (project !== GLOBAL) count(GLOBAL, view.inherited.length);
  }
}

// ---------- status checks ----------

// How many servers one table checks at once.
const CHECKS_AT_ONCE = 3;

function checkFor(project) {
  if (!checks.has(project)) checks.set(project, { at: 0, run: 0, byKey: new Map() });
  return checks.get(project);
}

function setStatus(project, server, status) {
  if (!server) return;
  if (status) checkFor(project).byKey.set(statusKey(server), status);
  else checkFor(project).byKey.delete(statusKey(server));
}

// What a table shows of its check: each server's status, a project's own or
// one it gets from Global, and when the check last finished.
function checkOf(project) {
  return { at: checks.get(project)?.at || 0,
    statusOf: server => checks.get(project)?.byKey.get(statusKey(server)) || checks.get(GLOBAL)?.byKey.get(statusKey(server)) || null };
}

function statusOf(item) {
  if (item.own) return sources.get(scopeOf(item))?.status || null;
  const server = viewOf(item.project).servers.find(row => row.id === item.server);
  return server ? checkOf(item.project).statusOf(server) : null;
}

// Checks each server of a table that has no status yet, through the table's
// own connection, so opening a server afterwards finds it connected. Global's
// rows under a project share Global's own check. `again` (Check again)
// forgets every status and reconnects first.
async function checkServers(project, { again = false } = {}) {
  const view = viewOf(project);
  if (!view.loaded || view.error) return;
  const groups = [[project, view.servers], [GLOBAL, view.inherited]].filter(([, servers]) => servers.length)
    .map(([key, servers]) => ({ key, servers, check: checkFor(key) }));
  if (again) {
    for (const { check } of groups) {
      check.run += 1;
      check.byKey = new Map();
    }
  }
  const queue = groups.flatMap(({ key, servers, check }) => {
    const { run } = check;
    return servers.filter(server => checkable(server) && !check.byKey.has(statusKey(server)))
      .map(server => ({ key, server, check, current: () => checks.get(key) === check && check.run === run }));
  });
  if (!queue.length) return;
  const due = [...queue];
  for (const { check, server } of due) check.byKey.set(statusKey(server), { state: 'checking' });
  repaintSoon();
  // A few at a time: the browser opens only six connections to Orc, and a
  // server that does not answer holds one for up to a minute.
  const worker = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const { key, server, check, current } = job;
      // `check` marks the post as a status check for the browser spec; the
      // backend reads it as an ordinary list.
      const send = body => act(key, listTab(key), { ...body, server: server.id, check: true });
      let result = again && current() ? await send({ action: 'connect', fresh: true }) : null;
      if (!current()) continue;
      if (!result || result.response?.ok) result = await send({ action: 'list', what: 'tools' });
      if (!current()) continue;
      check.byKey.set(statusKey(server), checkStatus(result.response, result.data || {}));
      repaintSoon();
    }
  };
  await Promise.all(Array.from({ length: Math.min(CHECKS_AT_ONCE, due.length) }, worker));
  for (const { check, current } of due) if (current()) check.at = Date.now();
  repaintSoon();
}

// Takes up the projects and environments as they are now. Answers the name of
// the place that was showing when that is gone or hidden, and '' otherwise.
function adoptListing(reply) {
  listingRead += 1;
  const keyed = key => rows(reply[key], row => typeof row?.key === 'string');
  listing = { projects: keyed('projects'), hidden: keyed('hidden'), candidates: keyed('candidates'),
    agents: rows(reply.agents, Boolean), canManage: reply.canManage === true, environments: keyed('environments') };
  listingError = '';
  for (const project of [...listing.projects, ...listing.hidden, ...listing.candidates]) names.set(project.key, project.name);
  for (const environment of listing.environments) names.set(environment.key, environmentLabel(environment));
  const environments = new Set(listing.environments.map(environment => environment.key));
  const hidden = new Set(listing.hidden.map(project => project.key));
  const left = place ? placeName(place.project) : '';
  let gone = false;
  for (const key of new Set([place?.project, ...opened.map(item => item.project), ...views.keys()])) {
    if (key && (isEnvironment(key) ? !environments.has(key) : hidden.has(key))) gone = forgetPlace(key) || gone;
  }
  repaint();
  return gone ? left : '';
}

const hiddenNotice = name => `${name} is hidden. Show it again under Hidden.`;

async function loadListing() {
  const read = ++listingRead;
  const { response, data: reply } = await mcpFetchJson(`${API}/projects`);
  // A change made meanwhile has answered with a newer listing than this one.
  if (read !== listingRead) return;
  if (response?.ok) {
    const was = place?.project;
    const left = adoptListing(reply);
    if (left) setNotice(isEnvironment(was) ? `${left} was closed.` : hiddenNotice(left));
  } else {
    listingError = `Could not read your projects. ${errorOf(response, reply, '')}`.trim();
    repaint();
  }
}

// ---------- the screen ----------

function shellHtml() {
  return `<nav class="mcpc-places" aria-label="MCP client">
      <h1 id="mcp-client-title" class="mcpc-places-title">MCP client</h1>
      <div class="mcpc-places-projects"></div>
      <section class="mcpc-throwaway" aria-labelledby="mcpc-throwaway-title" hidden>
        <h2 id="mcpc-throwaway-title">Throwaway environments</h2>
        <div class="mcpc-try">
          <input type="url" id="mcpc-start-url" placeholder="Paste a URL to try" aria-label="URL of the MCP server to try" autocomplete="off" spellcheck="false">
          <orc-button variant="ghost" size="compact" data-mcpc="try-server">Try</orc-button>
        </div>
        <p class="mcpc-field-error" data-mcpc-error="start" hidden></p>
        <div class="mcpc-places-environments"></div>
      </section>
    </nav>
    <div class="mcpc-main">
      <header class="mcpc-head">
        <div class="mcpc-head-name">
          <orc-icon-button class="mcpc-back" size="compact" label="Back to the list" data-mcpc="back" hidden>${BACK_ICON}</orc-icon-button>
          <span class="mcpc-crumb"></span>
          <h2 id="mcpc-title" class="mcpc-title" tabindex="-1"></h2>
          <span class="mcpc-title-edit"></span>
          <span class="mcpc-where"></span>
        </div>
        <div class="mcpc-head-actions"></div>
        <div class="mcpc-head-facts" hidden></div>
      </header>
      <div class="mcpc-panel">
        <div class="mcpc-list" hidden>
          <div class="mcpc-project-empty"></div>
          <div class="mcpc-table"></div>
        </div>
        <div class="mcpc-empty" hidden>
          <div class="mcpc-empty-card">
            <span class="mcpc-empty-icon">${MCP_CLIENT_ICON}</span>
            <h2>Add a server to try</h2>
            <p>Paste the server's Streamable HTTP address. Orc connects from this computer, and offers Sign in when the server asks for one. A pasted server lives only in this environment.</p>
            <div class="mcpc-quick-add">
              <input type="url" id="mcpc-quick-url" placeholder="https://example.com/mcp" aria-label="MCP server URL" autocomplete="off" spellcheck="false">
              <orc-button data-mcpc="quick-add">Add server</orc-button>
            </div>
            <p class="mcpc-field-error" data-mcpc-error="quick" hidden></p>
            <orc-button variant="ghost" size="compact" data-mcpc="pick-servers">Or pick one from your projects</orc-button>
          </div>
        </div>
        <div class="mcpc-inspector" hidden></div>
        <div class="mcpc-env-chat" hidden></div>
      </div>
    </div>
    <dialog class="mcpc-dialog" id="mcpc-editor" aria-labelledby="mcpc-editor-title"></dialog>
    <dialog class="mcpc-dialog" id="mcpc-agent-editor" aria-labelledby="mcpc-agent-editor-title"></dialog>
    <dialog class="mcpc-dialog" id="mcpc-add-project" aria-labelledby="mcpc-add-project-title"></dialog>
    <dialog class="mcpc-dialog" id="mcpc-picker" aria-labelledby="mcpc-picker-title"></dialog>
    <dialog class="mcpc-dialog" id="mcpc-close" aria-labelledby="mcpc-close-title"></dialog>
    <dialog class="mcpc-dialog" id="mcpc-sync-preview" aria-labelledby="mcpc-sync-preview-title"></dialog>`;
}

// Each pane's markup as it was last written, so a repaint that changes
// nothing keeps the focus and scroll the pane has.
const written = new WeakMap();

// The attributes that tell one control of a pane from the others, so focus
// finds the same one after a repaint: a table's cell names its server and agent.
const FOCUS_KEYS = ['data-mcpc-place', 'data-mcpc-server', 'data-key', 'data-mcpc', 'data-server', 'data-agent'];

function setHtml(node, html) {
  if (written.get(node) === html) return;
  const focused = node.contains(document.activeElement) ? document.activeElement : null;
  const again = focused ? FOCUS_KEYS.filter(name => focused.hasAttribute(name))
    .map(name => `[${name}="${CSS.escape(focused.getAttribute(name))}"]`).join('') : '';
  written.set(node, html);
  node.innerHTML = html;
  if (again) focusOn(node.querySelector(again));
}

// Focuses a control. An Orc button's own button is inside it.
function focusOn(node) {
  (node?.shadowRoot?.querySelector('button') || node)?.focus({ preventScroll: true });
}

const pane = name => section.querySelector(`.mcpc-${name}`);

// Whether the list and the place take turns, and whether the list is in view.
const takesTurns = () => width === 'narrow' || (width === 'compact' && isEnvironment(place?.project));
const listShows = () => !place || !takesTurns();

function repaint() {
  if (active) paint();
}

let frame = 0;
function repaintSoon() {
  if (!frame) frame = requestAnimationFrame(() => {
    frame = 0;
    repaint();
  });
}

function paint() {
  if (!section) return;
  section.dataset.width = width;
  section.dataset.shows = listShows() ? (place && !takesTurns() ? 'both' : 'list') : 'place';
  paintPlaces();
  if (!place) return unmountEnvChat();
  const { project } = place;
  const view = viewOf(project);
  const environment = isEnvironment(project);
  const item = currentOpen();
  const empty = !item && view.loaded && !view.error && !view.servers.length;
  const prompt = empty && environment && view.canManage;
  const projectPrompt = empty && !environment && Boolean(view.project);
  paintHead(item, view, projectPrompt);
  pane('panel').dataset.kind = environment ? 'environment' : 'project';
  pane('list').hidden = Boolean(item) || prompt;
  pane('empty').hidden = !prompt;
  pane('inspector').hidden = !item;
  pane('env-chat').hidden = !view.environment;
  if (!item) {
    setHtml(pane('project-empty'), projectPrompt ? projectEmptyHtml(view) : '');
    setHtml(pane('table'), prompt ? '' : serversHtml(view, environment, checkOf(project)));
  }
  if (view.environment) {
    mountEnvChat(pane('env-chat'), { api: API, environment: view.environment, agents: view.chatAgents,
      onChange: reply => chatStarted(project, reply) });
  } else unmountEnvChat();
}

// The place's name and what can be done there. An open server has its place
// as a link before its name.
function paintHead(item, view, projectPrompt) {
  const { project } = place;
  const environment = isEnvironment(project);
  const title = item ? labelOf(item) : placeName(project);
  const edit = pane('title-edit');
  if (!renaming || !edit.querySelector('.mcpc-rename')) setHtml(edit, renaming && !listShows() ? renameHtml(title) : '');
  pane('title').textContent = title;
  pane('title').hidden = Boolean(edit.firstChild);
  setHtml(pane('crumb'), item ? `<a href="${esc(placeHash({ project }))}">${esc(placeName(project))}</a>${CHEVRON_ICON}` : '');
  pane('where').textContent = item ? '' : environment ? 'Throwaway environment' : view.project ? projectWhere(view.project) : '';
  const back = pane('back');
  back.hidden = !takesTurns();
  back.setAttribute('label', width === 'narrow' ? 'Back to the list' : `Back to ${placeName(lastProject)}`);
  const buttons = [];
  if (!item && view.canManage && view.project) {
    if (environment) buttons.push(environmentActionsHtml());
    // An empty project's prompt has its own Add server, and Sync lives in the
    // table's agent columns.
    else if (!projectPrompt) {
      if (project === GLOBAL) buttons.push('<orc-button variant="ghost" size="compact" data-mcpc="preview-orc-sync">Preview sync</orc-button>');
      buttons.push('<orc-button size="compact" data-mcpc="add-agent-server">Add server</orc-button>');
    }
  }
  if (menuItems(currentKey()).length) {
    buttons.push(`<orc-icon-button size="compact" class="mcpc-more" label="Actions for ${esc(title)}" data-mcpc="place-menu">${MORE_ICON}</orc-icon-button>`);
  }
  setHtml(pane('head-actions'), buttons.join(''));
  const facts = !item && view.environment ? environmentFactsHtml(view.environment) : '';
  setHtml(pane('head-facts'), facts);
  pane('head-facts').hidden = !facts;
}

// A rename under way keeps its input: a repaint would throw away what was
// typed. The list catches up when the rename ends.
function paintPlaces() {
  if (renaming && pane('places').querySelector('.mcpc-rename')) return;
  const draw = { current: currentKey(), renaming: listShows() ? renaming : '',
    opened: project => opened.filter(item => item.project === project)
      .map(item => ({ id: item.id, name: labelOf(item), hash: placeHash(addressOf(item)), dot: statusDotHtml(statusOf(item)) })) };
  const hidden = listing?.hidden || [];
  const listed = (listing?.projects || []).filter(project => project.key !== GLOBAL);
  // A folder can show without being listed: one named by a link, or one whose
  // last server was just removed.
  const known = new Set([GLOBAL, ...listed, ...hidden].map(project => project.key || project));
  const others = [...new Set([place?.project, ...opened.map(item => item.project)])]
    .filter(key => key && !isEnvironment(key) && !known.has(key))
    .map(key => viewOf(key).project || { key, name: placeName(key), servers: null });
  const projects = [...listed, ...others];
  const note = listingError || projects.length ? '' : !listing ? 'Looking for your projects…'
    : hidden.length ? 'Every project is hidden.' : 'Add a project to see the servers Claude and Codex have there.';
  const global = listing?.projects.find(project => project.key === GLOBAL)?.servers ?? null;
  const canManage = listing?.canManage === true;
  keepProjectIcons('#mcp-client-view .mcpc-places', () => {
    setHtml(pane('places-projects'), projectsHtml({ global, projects, hidden, hiddenOpen, note, error: listingError }, draw));
    setHtml(pane('places-environments'), environmentsHtml(listing?.environments, { canManage }, draw));
  });
  // Only this Mac can open an environment, so a paired device is not offered one.
  pane('try').hidden = !canManage;
  pane('throwaway').hidden = !canManage && !listing?.environments.length;
}

// An empty project's prompt: the URL typed there opens Add server on it.
function addFromPrompt() {
  const input = section.querySelector('#mcpc-project-url');
  const url = pastedUrl(input?.value);
  if (!url) return showError('prompt', "Paste the server's URL, starting with https:// or http://.");
  showError('prompt', '');
  input.value = '';
  addToAgents(url);
}

// A chat that starts adds to what its environment holds.
function chatStarted(project, reply) {
  if (!reply.environment || !views.has(project)) return;
  views.set(project, { ...viewOf(project), environment: reply.environment });
  updateListing(project, viewOf(project));
  repaint();
}

// What just happened, as an Orc toast in the corner. A `waiting` one stays
// up while Orc or the user is still at it, and the next notice takes its
// place. It returns what endNotice needs to take a waiting toast down when
// nothing follows it.
let waitingToast = null;

function setNotice(text, failed = false, { waiting = false } = {}) {
  if (!text) return null;
  const held = waitingToast;
  waitingToast = null;
  const options = { tone: waiting ? 'loading' : failed ? 'error' : 'success' };
  // A failure is a new toast, so a screen reader hears it as an alert.
  if (held && failed) held.handle.dismiss();
  const mine = { handle: held && !failed ? held.handle.update({ title: text, ...options })
    : toast(text, { ...options, onDismiss: () => { if (waitingToast?.handle === mine.handle) waitingToast = null; } }) };
  if (waiting) waitingToast = mine;
  return mine;
}

function endNotice(notice) {
  if (notice && waitingToast === notice) notice.handle.dismiss();
}

// ---------- moving about ----------

// Shows a place and names it in the address, or the list alone for null.
// `replace` leaves no step in the history: for a place that is gone, whose
// address should not come back. Settles once the place is read.
function goTo(target, { replace = false } = {}) {
  const hash = target ? placeHash(target) : `#${HASH}`;
  if (location.hash !== hash) {
    if (replace) history.replaceState(history.state, '', hash);
    else {
      routed = hash;
      location.hash = hash;
    }
  }
  return arrive(hash);
}

// Where the screen goes when what showed is gone and has no parent: the list
// on a narrow screen, else the project that showed last.
const homePlace = () => (width === 'narrow' ? null : { project: lastProject });
const goHome = () => goTo(homePlace(), { replace: true });

function setPlace(target) {
  place = target;
  if (!place) return;
  lastPlace = place;
  if (!isEnvironment(place.project)) lastProject = place.project;
}

const openServer = (project, serverId) => (
  place?.project === project && place.server === serverId ? show() : goTo({ project, server: serverId }));

// Shows what an address names. A bare one is the last place, or the list on a
// narrow screen, and a server that cannot open falls back to its project.
function arrive(hash) {
  const opening = !active;
  active = true;
  section.hidden = false;
  measure();
  pullSaved({ moving: true });
  keepIfUsed();
  const was = place;
  let target = parsePlace(hash) || (width === 'narrow' ? null : lastPlace || { project: GLOBAL });
  if (target && listing?.hidden.some(project => project.key === target.project)) {
    // Back can name a project from before it was hidden.
    setNotice(hiddenNotice(placeName(target.project)));
    target = homePlace();
  }
  if (target?.server && !openAt(target)) target = { project: target.project };
  const settled = target ? placeHash(target) : `#${HASH}`;
  if (location.hash !== settled) history.replaceState(history.state, '', settled);
  const moved = !target || !was || placeHash(target) !== placeHash(was);
  if (moved) {
    closeMenu();
    endRename(true);
    if (!was) listTop = section.scrollTop;
  }
  setPlace(target);
  save();
  const read = show();
  if (moved) {
    pane('list').scrollTo(0, 0);
    // On a phone the whole screen scrolls, the list of places included.
    section.scrollTo(0, place ? 0 : listTop);
  }
  if (opening) {
    loadListing();
    nameOldTabs();
  }
  settleFocus(was, opening);
  return read;
}

// Shows the place and reads what it shows again: its servers, or the open
// server in the inspector. Settles once read.
function show() {
  if (!section || !active) return Promise.resolve();
  const item = currentOpen();
  if (!item) {
    unmountMcp();
    pane('inspector').replaceChildren();
  }
  paint();
  if (!place) return Promise.resolve();
  if (!item) return loadView(place.project);
  const scope = scopeOf(item);
  return mcpMounted(scope) ? reloadMcp(scope) : mountMcpInspector(pane('inspector'), sourceFor(item));
}

// Opening the screen puts focus on the place's name. After that focus moves
// only when what had it is gone: back to the row or the line it came from.
function settleFocus(was, opening) {
  if (document.querySelector('dialog[open]')) return;
  const held = document.activeElement;
  if (!opening && held && held !== document.body && held.getClientRects().length) return;
  if (!place) return focusPlace(was?.project || GLOBAL);
  const from = was?.server && !place.server
    ? section.querySelector(`.mcpc-table [data-mcpc-server="${CSS.escape(was.server)}"]`) : null;
  focusOn(from || pane('title'));
}

function focusPlace(key) {
  const row = section?.querySelector(`[data-mcpc-place="${CSS.escape(key)}"]`);
  row?.focus({ preventScroll: true });
  row?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

// How wide the screen is. The app's sidebar and window both change it, so it
// is measured rather than asked of the window.
function measure() {
  const box = section.getBoundingClientRect().width;
  if (box) width = box < NARROW ? 'narrow' : box < ROOMY ? 'compact' : 'wide';
}

function onResize() {
  const was = width;
  measure();
  if (!active || width === was) return;
  if (!place && width !== 'narrow') goTo(lastPlace || { project: GLOBAL }, { replace: true });
  else paint();
}

export function showMcpClient(hash = HASH) {
  if (!section) return;
  const wanted = `#${String(hash || '').replace(/^#/, '')}`;
  const seen = active && routed === wanted;
  routed = '';
  if (!seen) arrive(wanted);
}

export function hideMcpClient() {
  if (!active) return;
  keepIfUsed();
  for (const dialog of section?.querySelectorAll('dialog') || []) dialog.close?.();
  closeMenu();
  endRename(false);
  active = false;
  unmountMcp();
  unmountEnvChat();
  pane('inspector')?.replaceChildren();
  if (section) section.hidden = true;
}

// ---------- add, edit, remove ----------

function headerRowHtml(header = {}, index) {
  const saved = header.saved === true;
  return `<div class="mcpc-header-row" data-index="${index}">
    <input type="text" class="mcpc-header-name" value="${esc(header.name || '')}" placeholder="Authorization" aria-label="Header name" autocomplete="off" spellcheck="false"${saved ? ' data-saved="true"' : ''}>
    <input type="password" class="mcpc-header-value" placeholder="${saved ? 'Saved. Leave blank to keep it' : 'Bearer …'}" aria-label="Header value" autocomplete="off" spellcheck="false">
    <orc-icon-button size="compact" label="Remove header" data-mcpc="remove-header">${CLOSE_ICON}</orc-icon-button>
  </div>`;
}

// The form for a saved server, or for what Orc itself sends a server an
// agent has: that server's address and name stay as the agents have them.
function openEditor(project, serverId = null, url = '') {
  const dialog = section.querySelector('#mcpc-editor');
  const view = viewOf(project);
  const server = serverId ? view.servers.find(item => item.id === serverId) : null;
  const linked = server?.source === 'agents';
  dialog.dataset.serverId = server?.id || '';
  dialog.dataset.project = project;
  dialog.innerHTML = `<form method="dialog" class="mcpc-editor" novalidate>
    <h2 id="mcpc-editor-title">${linked ? `Orc's sign-in for ${esc(server.name)}` : server ? `Edit ${esc(server.name)}` : 'Add an MCP server'}</h2>
    ${linked ? '' : `<label class="mcpc-field"><span>URL</span>
      <input type="url" name="url" required value="${esc(server?.url || url)}" placeholder="https://example.com/mcp" autocomplete="off" spellcheck="false"></label>
    <label class="mcpc-field"><span>Name <em>optional</em></span>
      <input type="text" name="name" value="${esc(server?.name || '')}" placeholder="Its host name" autocomplete="off"></label>`}
    <fieldset class="mcpc-headers">
      <legend>Headers <em>optional</em></legend>
      <p class="mcpc-hint">${linked ? 'Orc sends these with the headers the agents have for this server, when it calls the server itself. Values are kept in your ' + secretStoreName() + ', and nothing changes for the agents.'
    : 'For a server that takes an API key. Values are kept in your ' + secretStoreName() + '. Servers that use OAuth need none: save, then Sign in.'}</p>
      <div class="mcpc-header-rows">${(server?.headers || []).map((name, index) => headerRowHtml({ name, saved: true }, index)).join('')}</div>
      <orc-button variant="ghost" size="compact" data-mcpc="add-header">Add header</orc-button>
    </fieldset>
    <details class="mcpc-client"${server?.clientId ? ' open' : ''}>
      <summary>OAuth client <em>only when sign-in asks for one</em></summary>
      <p class="mcpc-hint">Orc registers itself with most servers. For one that does not allow that, create an OAuth app with the redirect URL below and enter its client ID.</p>
      <code class="mcpc-redirect">${esc(view.redirectUri || '')}</code>
      <label class="mcpc-field"><span>Client ID</span>
        <input type="text" name="clientId" value="${esc(server?.clientId || '')}" autocomplete="off" spellcheck="false"></label>
      <label class="mcpc-field"><span>Client secret <em>optional</em></span>
        <input type="password" name="clientSecret" placeholder="${server?.clientId ? 'Leave blank to keep the saved one' : ''}" autocomplete="off" spellcheck="false"></label>
    </details>
    <p class="mcpc-field-error" data-mcpc-error="editor" hidden></p>
    <div class="mcpc-editor-actions">
      ${server && !linked ? '<orc-button variant="ghost" size="compact" class="mcpc-remove danger" data-mcpc="remove">Remove server</orc-button>' : ''}
      <orc-button variant="ghost" size="compact" data-mcpc="cancel">Cancel</orc-button>
      <orc-button size="compact" data-mcpc="save">${server ? 'Save' : 'Add server'}</orc-button>
    </div>
  </form>`;
  dialog.showModal();
  (dialog.querySelector('input[name="url"]') || dialog.querySelector('[data-mcpc="add-header"]')).focus();
}

function editorHeaders(dialog) {
  return [...dialog.querySelectorAll('.mcpc-header-row')].map(row => {
    const name = row.querySelector('.mcpc-header-name').value.trim();
    const value = row.querySelector('.mcpc-header-value').value;
    const saved = row.querySelector('.mcpc-header-name').dataset.saved === 'true';
    return value || !saved ? { name, value } : { name };
  }).filter(header => header.name || header.value);
}

function showError(where, text) {
  const node = section.querySelector(`[data-mcpc-error="${where}"]`);
  if (!node) return;
  node.textContent = text || '';
  node.hidden = !text;
}

// A change to a server of a project or environment. Orc answers with the
// servers as they are afterwards.
function change(project, path, body) {
  return mcpFetchJson(`${API}/servers${path}?tab=${listTab(project)}&project=${encodeURIComponent(project)}`, json(body));
}

async function saveEditor(dialog) {
  const { serverId: id, project } = dialog.dataset;
  const form = dialog.querySelector('form');
  const body = { headers: editorHeaders(dialog), clientId: form.clientId.value };
  if (form.url) Object.assign(body, { url: form.url.value, name: form.name.value });
  if (form.clientSecret.value) body.clientSecret = form.clientSecret.value;
  const { response, data: reply } = await change(project, id ? `/${id}` : '', body);
  if (!response?.ok) return showError('editor', errorOf(response, reply, 'Orc could not save the server.'));
  dialog.close();
  afterChange(project, reply, id ? 'Saved.' : 'Added.', reply.saved);
}

async function quickAdd() {
  const input = section.querySelector('#mcpc-quick-url');
  const { project } = place;
  const { response, data: reply } = await change(project, '', { url: input.value });
  if (!response?.ok) return showError('quick', errorOf(response, reply, 'Orc could not save the server.'));
  input.value = '';
  showError('quick', '');
  afterChange(project, reply, 'Added.', reply.saved);
}

async function remove(dialog) {
  const { serverId, project } = dialog.dataset;
  const { response, data: reply } = await change(project, `/${serverId}/remove`);
  if (!response?.ok) return showError('editor', errorOf(response, reply, 'Orc could not remove the server.'));
  dialog.close();
  afterChange(project, reply, 'Removed.');
}

// `project` is whose server it is: a project's table offers Sign in for the
// servers it gets from Global too.
async function signIn(project, serverId) {
  const from = place && placeHash(place);
  const opening = setNotice('Opening the sign-in…', false, { waiting: true });
  const { response, data: reply } = await change(project, `/${serverId}/sign-in`);
  if (!response?.ok || typeof reply.url !== 'string') {
    return setNotice(errorOf(response, reply, 'Orc could not start the sign-in.'), true);
  }
  if (!openSignIn(reply.url)) return endNotice(opening);
  // The toast waits as long as Orc watches for the sign-in to land.
  const waiting = setNotice('Finish signing in in your browser.', false, { waiting: true });
  setTimeout(() => endNotice(waiting), SIGN_IN_WAIT_MS);
  const watch = ++signInWatch;
  const live = () => {
    const still = watch === signInWatch && active && !lifetime?.aborted
      && (!isEnvironment(project) || !listing || listing.environments.some(environment => environment.key === project));
    if (!still) endNotice(waiting);
    return still;
  };
  watchSignIn(async () => {
    await loadView(project);
    if (!live()) return true;
    const server = viewOf(project).servers.find(row => row.id === serverId);
    if (!server) {
      endNotice(waiting);
      return true;
    }
    if (!server.signIn?.signedIn && !server.notice?.text) return false;
    if (!server.notice?.text) setNotice(`${server.name}: Signed in.`);
    if (place && placeHash(place) === from) openServer(project, serverId);
    return true;
  }, live);
}

async function signOut(project, serverId) {
  const { response, data: reply } = await change(project, `/${serverId}/sign-out`);
  if (!response?.ok) return setNotice(errorOf(response, reply, 'Orc could not sign out.'), true);
  afterChange(project, reply, 'Signed out.', serverId);
}

// Takes up what Orc answered a change with, and opens the server it was
// about. One that is gone has already sent its place back to the table.
function afterChange(project, reply, text, serverId = '') {
  adopt(project, reply);
  shareChange();
  setNotice(text);
  if (serverId && place?.project === project) openServer(project, serverId);
}

// ---------- the servers agents have ----------

const agentDialog = () => section.querySelector('#mcpc-agent-editor');

// Every name an agent uses in the project, so a new server gets a free one.
const takenNames = view => view.servers.flatMap(server => [server.name, ...(server.agents || []).map(member => member.name)]);

// Takes up a project's view after its agents changed. An edit can give a
// server a new id, which the places that have it open follow.
function agentsChanged(project, reply, verb, was = '', unchanged) {
  const notice = changeNotice(verb, reply.result, unchanged);
  const now = typeof reply.saved === 'string' ? reply.saved : '';
  const moved = was && now && now !== was && rows(reply.servers, Boolean).some(server => server.id === now);
  const showing = moved && place?.project === project && place.server === was;
  if (moved) {
    for (const item of opened.filter(row => row.project === project && row.server === was)) {
      endSession({ ...item });
      item.server = now;
    }
    if (showing) place = { ...place, server: now };
    save();
  }
  adopt(project, reply);
  shareChange();
  setNotice(notice.text, notice.failed);
  if (showing) goTo(place, { replace: true });
  // The inspector reads its server again: its address or headers may be new.
  else if (was && place?.project === project && place.server === was) show();
}

// The open project's add form, with `url` already in it, or on Command.
function addToAgents(url = '', kind = 'url') {
  const project = place?.project;
  const view = viewOf(project);
  if (!view.project || !view.canManage) return;
  openAgentEditor(agentDialog(), { project: view.project, agents: view.agents, url, kind, taken: takenNames(view),
    done: (reply, verb) => agentsChanged(project, reply, verb) });
}

function editOnAgents(project, serverId) {
  const view = viewOf(project);
  const server = view.servers.find(item => item.id === serverId);
  if (!server || !view.project || !view.canManage) return;
  openAgentEditor(agentDialog(), { project: view.project, agents: view.agents, server,
    done: (reply, verb) => agentsChanged(project, reply, verb, serverId) });
}

// The row's trash button: takes the server off every agent that holds it, or
// out of the throwaway environment it was pasted or picked in, without asking.
// Orc copies each config file first, and Edit still removes it from some
// agents only.
async function trash(project, serverId) {
  const view = viewOf(project);
  const server = view.servers.find(item => item.id === serverId);
  if (!server || !view.canManage) return;
  if (server.source === 'agents' && !server.picked) {
    if (!view.project) return;
    const { reply, error } = await removeFromAgents(view.project, server);
    if (error) return setNotice(error, true);
    return agentsChanged(project, reply, 'Removed from', serverId);
  }
  const { response, data: reply } = await change(project, `/${serverId}/remove`);
  if (!response?.ok) return setNotice(errorOf(response, reply, 'Orc could not remove the server.'), true);
  afterChange(project, reply, server.picked ? 'Removed from the environment. It is still in its project.' : `Removed ${server.name}.`);
}

// One server, or every server of a project, to the agents that lack it, or
// only to `agents` when it names any: an agent column's empty cell and its
// Add N.
async function sync(project, serverId = '', agents = []) {
  const view = viewOf(project);
  if (!view.project) return;
  setNotice('Syncing…', false, { waiting: true });
  const from = document.activeElement?.closest?.('[data-mcpc="sync-to"], [data-mcpc="sync-agent"]');
  const { reply, error } = await syncServers(view.project, serverId, agents);
  if (error) return setNotice(error, true);
  agentsChanged(project, reply, 'Synced to', serverId, 'Every agent already has these.');
  if (from && !from.isConnected) keepFocusAfterSync(serverId, agents[0]);
}

// The control that was pressed is gone once its agent has the server, so
// the focus moves on: to the next server that agent lacks, else the row.
function keepFocusAfterSync(serverId, agentId) {
  const list = document.querySelector('#mcp-client-view .mcpc-servers');
  if (!list || list.contains(document.activeElement)) return;
  const agent = agentId ? `[data-agent="${CSS.escape(agentId)}"]` : '';
  focusOn(list.querySelector(`[data-mcpc="sync-to"]${agent}`)
    || (serverId && list.querySelector(`[data-mcpc-server="${CSS.escape(serverId)}"]`))
    || list.querySelector('button, orc-button'));
}

// ---------- throwaway environments ----------

const environmentOf = project => listing?.environments.find(environment => environment.key === project);

// Opens a new throwaway environment. With a `url`, from Try, the server is
// added to it too and opens; when that fails the environment's own form keeps
// the URL and says why.
async function openEnvironment(url = '') {
  const { response, data: reply } = await mcpFetchJson(`${API}/environments`, json());
  if (!response?.ok) {
    const failed = errorOf(response, reply, 'Orc could not open a throwaway environment.');
    return url ? showError('start', failed) : setNotice(failed, true);
  }
  adoptListing(reply);
  shareChange();
  if (!environmentOf(reply.created)) return;
  setNotice('Opened a throwaway environment. Closing it deletes it.');
  if (url) section.querySelector('#mcpc-start-url').value = '';
  await goTo({ project: reply.created });
  if (!active || place?.project !== reply.created) return;
  const input = section.querySelector('#mcpc-quick-url');
  if (!url) return input.focus();
  input.value = url;
  await quickAdd();
}

// Try: a pasted URL, in an environment of its own.
let trying = false;
async function tryServer() {
  const value = section.querySelector('#mcpc-start-url').value;
  const url = pastedUrl(value);
  if (!url) return showError('start', "Paste the server's URL, starting with https:// or http://.");
  if (trying) return;
  trying = true;
  showError('start', '');
  try { await openEnvironment(url); } finally { trying = false; }
}

// Closing an environment deletes it, so one that holds something asks first.
function askCloseEnvironment(project) {
  const environment = viewOf(project).environment || environmentOf(project);
  const loses = environment ? closingLoses(environment) : '';
  if (!loses) return void closeEnvironment(project);
  const dialog = section.querySelector('#mcpc-close');
  dialog.dataset.project = project;
  dialog.innerHTML = closeDialogHtml(placeName(project), loses);
  dialog.showModal();
  dialog.querySelector('[data-mcpc="cancel"]').focus();
}

async function closeEnvironment(project, dialog = null) {
  const label = placeName(project);
  const { response, data: reply } = await mcpFetchJson(`${API}/environments/${environmentId(project)}/close`, json());
  if (!response?.ok) {
    const failed = errorOf(response, reply, 'Orc could not close the environment.');
    return dialog ? showError('close', failed) : setNotice(failed, true);
  }
  dialog?.close();
  adoptListing(reply);
  shareChange();
  setNotice(`Closed ${label} and deleted what it held.`);
  focusPlace(currentKey());
}

async function renameEnvironment(project, name) {
  const { response, data: reply } = await mcpFetchJson(`${API}/environments/${environmentId(project)}`, json({ name }));
  if (!response?.ok) return setNotice(errorOf(response, reply, 'Orc could not rename the environment.'), true);
  adoptListing(reply);
  shareChange();
  announce(name ? `Renamed the environment to ${name}` : 'Cleared the environment name');
}

// The projects' servers that the open environment can pick.
async function openPicker() {
  const { project } = place;
  const dialog = section.querySelector('#mcpc-picker');
  dialog.dataset.project = project;
  dialog.innerHTML = pickerHtml(placeName(project), null);
  dialog.showModal();
  await loadCandidates(dialog, project);
}

async function loadCandidates(dialog, project) {
  const { response, data: reply } = await mcpFetchJson(`${API}/environments/${environmentId(project)}/candidates`);
  if (!dialog.open || dialog.dataset.project !== project) return;
  dialog.innerHTML = pickerHtml(placeName(project), response?.ok && Array.isArray(reply.candidates) ? reply.candidates : [],
    response?.ok ? '' : errorOf(response, reply, 'Orc could not read the servers to pick.'));
  (dialog.querySelector('[data-mcpc-pick]') || dialog.querySelector('[data-mcpc="cancel"]')).focus();
}

async function pickServer(dialog, button) {
  const { project } = dialog.dataset;
  const name = button.querySelector('.mcpc-project-name')?.textContent || 'the server';
  const { response, data: reply } = await mcpFetchJson(`${API}/environments/${environmentId(project)}/picks`,
    json({ project: button.dataset.project, id: button.dataset.mcpcPick }));
  if (!response?.ok) return showError('picker', errorOf(response, reply, 'Orc could not pick the server.'));
  adoptListing(reply);
  shareChange();
  announce(`Picked ${name}`);
  await Promise.all([loadView(project), loadCandidates(dialog, project)]);
}

async function copyFolder() {
  const folder = viewOf(place?.project).environment?.folder;
  if (!folder) return;
  try {
    await navigator.clipboard.writeText(folder);
    setNotice("Copied the folder's path.");
  } catch {
    setNotice(`Orc could not copy the path. It is ${folder}`, true);
  }
}

// A URL pasted on the page, outside any field, starts adding that server to
// the project or environment that shows. A narrow screen's list has none, so
// the URL goes into Try, which says what trying it does.
function onPaste(event) {
  if (!active || document.querySelector('dialog[open]')) return;
  const origin = event.composedPath?.()[0];
  if (origin instanceof Element && origin.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;
  const url = pastedUrl(event.clipboardData?.getData('text/plain'));
  if (!url || place?.server) return;
  event.preventDefault();
  if (!place) {
    const input = section.querySelector('#mcpc-start-url');
    if (input.closest('[hidden]')) return;
    input.value = url;
    showError('start', '');
    input.focus();
  } else if (isEnvironment(place.project)) {
    if (viewOf(place.project).canManage) openEditor(place.project, null, url);
  } else addToAgents(url);
}

// ---------- projects ----------

async function changeProjects(body, text) {
  const { response, data: reply } = await mcpFetchJson(`${API}/projects`, json(body));
  if (!response?.ok) return { failed: errorOf(response, reply, 'Orc could not change your projects.') };
  adoptListing(reply);
  shareChange();
  setNotice(text(reply));
  return { reply };
}

async function hideProject(key) {
  const name = placeName(key);
  const open = opened.filter(item => item.project === key).length;
  const { failed } = await changeProjects({ action: 'archive', key }, () => `Hid ${name}${
    open ? ` and closed its ${open === 1 ? 'open server' : `${open} open servers`}` : ''}. It is under Hidden.`);
  if (failed) return setNotice(failed, true);
  // The hidden row is gone, so focus moves to where it went.
  section?.querySelector('[data-mcpc="toggle-hidden"]')?.focus({ preventScroll: true });
}

async function restoreProject(key) {
  const { failed } = await changeProjects({ action: 'restore', key }, () => `${placeName(key)} shows again.`);
  if (failed) return setNotice(failed, true);
  focusPlace(key);
}

function openAddProject() {
  const dialog = section.querySelector('#mcpc-add-project');
  dialog.innerHTML = `<form method="dialog" class="mcpc-editor" novalidate>
    <h2 id="mcpc-add-project-title">Add a project</h2>
    <label class="mcpc-field"><span>Folder</span>
      <input type="text" name="path" placeholder="~/Projects/my-app" autocomplete="off" spellcheck="false"></label>
    <p class="mcpc-hint">Type a folder's path, or pick one below. Folders an agent already has servers for come first.</p>
    <ul class="mcpc-candidates" aria-label="Folders to add">${candidatesHtml(listing?.candidates || [], '')}</ul>
    <p class="mcpc-field-error" data-mcpc-error="project" hidden></p>
    <div class="mcpc-editor-actions">
      <orc-button variant="ghost" size="compact" data-mcpc="cancel">Cancel</orc-button>
      <orc-button size="compact" data-mcpc="save-project">Add project</orc-button>
    </div>
  </form>`;
  dialog.showModal();
  dialog.querySelector('input[name="path"]').focus();
}

// Someone adds a project to see its servers, so it shows once it is listed.
async function addProject(dialog, path) {
  const { failed, reply } = await changeProjects({ action: 'add', path },
    answer => `Added ${placeName(answer.added || path)}.`);
  if (failed) return showError('project', failed);
  dialog.close();
  if (reply.added) goTo({ project: reply.added });
}

// ---------- open servers ----------

const cleanName = value => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, NAME_LIMIT);
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), byte => (byte % 36).toString(36)).join('');

// An open server nobody named goes by its server's name, numbered when
// another in its project does too.
function labelOf(item) {
  if (item.name) return item.name;
  const base = row => row.label || 'MCP server';
  const alike = opened.filter(row => row.project === item.project && !row.name && base(row) === base(item));
  const count = alike.indexOf(item) + 1;
  return count > 1 ? `${base(item)} ${count}` : base(item);
}

// A server is listed from when it opens, and kept once someone uses it.
function keepIfUsed() {
  const item = opened.find(row => row.id === lookedAt);
  if (!item || !mcpScopeUsed(scopeOf(item))) return;
  pullSaved({ moving: true });
  lookedAt = '';
  save();
}

// Lists the server an address names, if it is not already. One only looked
// at makes room for it. False when it cannot open: a duplicate that was
// closed, or one server too many.
function openAt(target) {
  const open = opened.find(item => isAt(item, target));
  if (open?.id === lookedAt) return true;
  if (!open && target.own) return false;
  const passing = opened.filter(item => item.id === lookedAt);
  for (const item of passing) endSession(item);
  opened = opened.filter(item => !passing.includes(item));
  lookedAt = '';
  if (open) return true;
  if (opened.length >= MAX_OPEN) {
    setNotice(`The MCP client keeps at most ${MAX_OPEN} servers open. Close one first.`, true);
    return false;
  }
  const label = viewOf(target.project).servers.find(server => server.id === target.server)?.name || '';
  const item = { id: newId(), name: '', label, server: target.server, project: target.project, own: false };
  opened.push(item);
  lookedAt = item.id;
  return true;
}

// Drops a server's session in this window. Closing a duplicate ends its
// connections in Orc, once what it sent has answered: a connect still under
// way would open its connection after the close and keep it until idle. A
// window that did not close the duplicate still ends what it had under way.
// Any other server's connection is its table's, and stays for it.
function endSession(item, close = false) {
  const scope = scopeOf(item);
  const pending = [...(sources.get(scope)?.pending || [])];
  // What it was finding out is lost with it, so the table checks again.
  if (!item.own && pending.length) setStatus(item.project, viewOf(item.project).servers.find(server => server.id === item.server), null);
  forgetMcpScope(scope);
  sources.delete(scope);
  if (item.own && (close || pending.length)) {
    Promise.allSettled(pending).then(() => mcpFetchJson(`${API}/tabs/${item.id}/close`, json()));
  }
}

// Takes servers out of the list. What showed one of them goes back to its
// project.
function dropOpened(gone) {
  if (gone.some(item => item.id === renaming)) endRename(false);
  opened = opened.filter(item => !gone.includes(item));
  for (const item of gone) endSession(item, true);
  if (gone.some(item => item.id === lookedAt)) lookedAt = '';
  closedLately = mergeClosed(closedLately, gone.map(item => [item.id, Date.now()]));
  save();
  leaveClosed();
}

// Back to the project when the server that showed is no longer open. The
// screen may be hidden, or show the list alone, and come back to it later.
function leaveClosed() {
  if (lastPlace?.server && !opened.some(item => isAt(item, lastPlace))) {
    lastPlace = { project: lastPlace.project };
    save();
  }
  if (!place?.server || currentOpen()) return repaint();
  const parent = { project: place.project };
  if (active) goTo(parent, { replace: true });
  else setPlace(parent);
}

// Forgets a project that is hidden or an environment that is gone, with the
// servers open in it. True when it was showing.
function forgetPlace(project) {
  const showed = active && place?.project === project;
  if (lastProject === project) lastProject = GLOBAL;
  if (lastPlace?.project === project) lastPlace = null;
  if (place?.project === project) place = null;
  const gone = opened.filter(item => item.project === project);
  if (gone.length) dropOpened(gone);
  views.delete(project);
  checks.delete(project);
  if (isEnvironment(project)) forgetEnvChat(environmentId(project));
  if (showed) goHome();
  return showed;
}

function closeOpened(ids) {
  pullSaved();
  const closing = opened.filter(item => ids.includes(item.id));
  if (!closing.length) return;
  const label = closing.length === 1 ? labelOf(closing[0]) : `${closing.length} servers`;
  dropOpened(closing);
  if (listShows()) focusPlace(currentKey());
  announce(`Closed ${label}`);
}

// The copy opens beside its server, with the same tool picked and the same
// arguments typed, and connects for itself.
function duplicate(id) {
  pullSaved();
  const from = opened.find(item => item.id === id);
  if (!from || opened.length >= MAX_OPEN) return;
  const label = labelOf(from);
  const copy = { ...from, id: newId(), own: true, name: from.name ? cleanName(`${from.name} copy`) : '' };
  if (lookedAt === id) lookedAt = '';
  copyMcpScope(scopeOf(from), scopeOf(copy));
  opened.splice(opened.indexOf(from) + 1, 0, copy);
  goTo(addressOf(copy));
  announce(`Duplicated ${label}`);
}

// ---------- what this browser remembers ----------

function savedNow() {
  try { return localStorage.getItem(SAVED_KEY); } catch { return null; }
}

// Every window orders and trims the closed servers the same way, so two
// windows merging the same lists save the same one and stop.
function mergeClosed(...lists) {
  const newest = new Map();
  for (const [id, time] of lists.flat()) if (!(newest.get(id) >= time)) newest.set(id, time);
  return [...newest].sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1)).slice(-CLOSED_KEPT);
}

// Two windows can each open the same server before they hear of it, so the
// list keeps the first of any that are not duplicates.
const withoutRepeats = list => list.filter((item, index) => item.own
  || list.findIndex(other => !other.own && other.project === item.project && other.server === item.server) === index);

function parseSaved(raw) {
  let saved = null;
  try { saved = JSON.parse(raw || 'null'); } catch { saved = null; }
  const closed = mergeClosed(rows(saved?.closed, entry => Array.isArray(entry) && OPEN_ID.test(entry[0]) && Number.isFinite(entry[1])));
  if (saved?.version === 2) return { ...fromTabs(saved), changed: 0, closed };
  if (saved?.version !== SAVED_VERSION) return { servers: [], last: null, changed: 0, closed };
  const seen = new Set();
  const servers = rows(saved.servers, item => OPEN_ID.test(item?.id) && item.server && typeof item.server === 'string'
    && item.project && typeof item.project === 'string' && !seen.has(item.id) && seen.add(item.id))
    .map(item => ({ id: item.id, name: cleanName(item.name), label: String(item.label || ''), server: item.server,
      project: item.project, own: item.own === true }));
  return { servers: withoutRepeats(servers), last: parsePlace(saved.last), changed: Number(saved.changed) || 0, closed };
}

// What a version 2 save's tabs are now. A tab with a server is that server,
// open, and a second tab on the same one is its duplicate. An environment's
// tab had the environment's own id, so its server gets a new one. A tab on a
// list is only an address, and the one that was open is where the screen opens.
function fromTabs(saved) {
  const tabs = rows(saved.tabs, tab => OPEN_ID.test(tab?.id) && tab.project && typeof tab.project === 'string' && tab.project !== 'saved');
  const servers = [];
  let last = null;
  for (const tab of tabs) {
    const { project } = tab;
    const server = typeof tab.server === 'string' ? tab.server : '';
    const own = servers.some(item => item.project === project && item.server === server);
    const item = { id: isEnvironment(project) ? newId() : tab.id, name: isEnvironment(project) ? '' : cleanName(tab.name),
      label: '', server, project, own };
    if (server) servers.push(item);
    if (tab.id === saved.active) last = server ? addressOf(item) : { project, server: '', own: '' };
  }
  return { servers, last };
}

function readSaved() {
  stored = savedNow();
  const saved = parseSaved(stored);
  opened = saved.servers;
  lastPlace = saved.last;
  lastProject = lastPlace && !isEnvironment(lastPlace.project) ? lastPlace.project : GLOBAL;
  closedLately = saved.closed;
  changedAt = saved.changed;
}

const toSave = () => opened.filter(item => item.id !== lookedAt);

// The place showing here is saved too, for a reload. Another window does not
// follow it: each window keeps its own.
function save() {
  const raw = JSON.stringify({ version: SAVED_VERSION, servers: toSave(), last: lastPlace ? placeHash(lastPlace) : '',
    changed: changedAt, closed: closedLately });
  if (raw === stored) return;
  try {
    localStorage.setItem(SAVED_KEY, raw);
    stored = raw;
  } catch { /* private mode: the open servers last until reload */ }
}

// Has every other window read the projects and environments again.
function shareChange() {
  changedAt = Math.max(Date.now(), changedAt + 1);
  save();
}

function refreshListingIfNewer(changed) {
  if (changed <= changedAt) return;
  changedAt = changed;
  if (active) loadListing();
}

// Takes up the servers another Orc window saved since this one last read or
// wrote them. Each change here pulls first, so its save cannot write back a
// list that has lost the other window's change. A server this window has that
// the saved list lacks stays unless a window closed it: a window can save
// before another's new one reaches it, so a missing server is not a closed
// one. The merge is saved when it adds to what was read. `moving` is for a
// caller that is about to show another place, so this need not.
function pullSaved({ moving = false } = {}) {
  const raw = savedNow();
  if (raw === null || raw === stored) return;
  stored = raw;
  const theirs = parseSaved(raw);
  const focused = document.activeElement;
  const inMenu = Boolean(menu?.contains(focused));
  const was = opened.map(item => ({ ...item }));
  const showed = currentOpen();
  const label = showed ? labelOf(showed) : '';
  closedLately = mergeClosed(closedLately, theirs.closed);
  const closed = new Set(closedLately.map(([id]) => id));
  const listed = new Set(theirs.servers.map(item => item.id));
  const mine = new Map(opened.map(item => [item.id, item]));
  opened = withoutRepeats([...theirs.servers, ...opened.filter(item => !listed.has(item.id))]
    .filter(item => !closed.has(item.id)).slice(0, MAX_OPEN)
    .map(saved => (mine.has(saved.id) ? Object.assign(mine.get(saved.id), saved) : saved)));
  if (listed.has(lookedAt) || !opened.some(item => item.id === lookedAt)) lookedAt = '';
  const kept = new Set(opened.map(scopeOf));
  for (const item of was) if (!kept.has(scopeOf(item))) endSession(item);
  const known = key => !key || opened.some(item => item.id === key) || !was.some(item => item.id === key);
  if (!known(menuFor.key)) closeMenu();
  if (!known(renaming)) renaming = '';
  refreshListingIfNewer(theirs.changed);
  const moved = showed && opened.find(item => item.id === showed.id);
  if (moving) repaint();
  else if (moved && !isAt(moved, place)) {
    // An edit in another window gave the server a new id.
    setPlace(addressOf(moved));
    if (active) goTo(place, { replace: true });
  } else {
    if (label && !currentOpen()) announce(`${label} was closed in another window`);
    leaveClosed();
  }
  if (JSON.stringify(toSave()) !== JSON.stringify(theirs.servers) || JSON.stringify(closedLately) !== JSON.stringify(theirs.closed)) save();
  if (active && ((inMenu && menu.hidden) || (focused && !focused.isConnected))) focusPlace(currentKey());
}

// A server that came from a version 2 save has no name until its project is
// read. An environment is not read for one: that would count as using it.
function nameOldTabs() {
  const unnamed = new Set(opened.filter(item => !item.label && !isEnvironment(item.project)).map(item => item.project));
  for (const project of unnamed) if (project !== place?.project) loadView(project);
}

// ---------- renaming, and each row's menu ----------

function startRename(key) {
  if (isEnvironment(key) ? !listing?.canManage : !opened.some(item => item.id === key)) return;
  endRename(true);
  renaming = key;
  paint();
  const input = section.querySelector('.mcpc-rename');
  input?.focus();
  input?.select();
}

// An emptied name hands an open server back its server's own name.
function endRename(keep, { focus = false } = {}) {
  if (!renaming) return;
  if (keep) pullSaved();
  const key = renaming;
  const input = section?.querySelector('.mcpc-rename');
  renaming = '';
  if (keep && input && input.value !== input.dataset.was) {
    const name = cleanName(input.value);
    const item = opened.find(row => row.id === key);
    // An environment's name is Orc's, so every window shows it.
    if (isEnvironment(key)) renameEnvironment(key, name);
    else if (item) {
      item.name = name;
      if (lookedAt === key) lookedAt = '';
      save();
      announce(name ? `Renamed it to ${name}` : 'Cleared its name');
    }
  }
  input?.remove();
  repaint();
  if (focus) (listShows() ? focusPlace(key) : focusOn(pane('title')));
}

// What can be done with a row, as [key, label, off?], with null for a rule.
// Close others leaves every environment open: closing one deletes it.
function menuItems(key) {
  if (opened.some(item => item.id === key)) {
    return [['rename', 'Rename…'], ['duplicate', 'Duplicate', opened.length >= MAX_OPEN], null,
      ['close', 'Close'], ['close-others', 'Close others', opened.length < 2]];
  }
  if (isEnvironment(key)) return listing?.canManage ? [['rename', 'Rename…'], null, ['close', 'Close environment…']] : [];
  return listing?.projects.some(project => project.key === key && key !== GLOBAL) ? [['hide', 'Hide project']] : [];
}

function openMenu(key, anchor, x, y) {
  const items = menuItems(key);
  if (!items.length || !anchor) return false;
  menuFor = { key, anchor };
  menu.setAttribute('aria-label', `Actions for ${opened.some(item => item.id === key) ? labelOf(opened.find(item => item.id === key)) : placeName(key)}`);
  menu.innerHTML = items.map(item => (item
    ? `<button type="button" role="menuitem" data-key="${item[0]}" tabindex="-1"${item[2] ? ' aria-disabled="true"' : ''}>${item[1]}</button>`
    : '<div role="separator"></div>')).join('');
  placeContextMenu(menu, anchor, x, y);
  return true;
}

function closeMenu({ refocus = false } = {}) {
  if (!menu || menu.hidden) return;
  hideContextMenu(menu);
  if (refocus) (menuFor.anchor.isConnected && !menuFor.anchor.dataset.place ? focusOn(menuFor.anchor) : focusPlace(menuFor.key));
  menuFor = { key: '', anchor: null };
}

function onMenuClick(event) {
  const item = event.target instanceof Element ? event.target.closest('[data-key]') : null;
  if (!item || item.getAttribute('aria-disabled') === 'true') return;
  const { key } = menuFor;
  closeMenu();
  const action = item.dataset.key;
  if (action === 'rename') startRename(key);
  else if (action === 'duplicate') duplicate(key);
  else if (action === 'hide') hideProject(key);
  else if (action === 'close') closeRow(key);
  else if (action === 'close-others') {
    const keep = opened.find(row => row.id === key);
    closeOpened(opened.filter(row => row.id !== key).map(row => row.id));
    if (keep && !isAt(keep, place)) goTo(addressOf(keep));
    if (listShows()) focusPlace(key);
  }
}

// Closing an environment is Orc's to do, and may ask first.
function closeRow(key) {
  if (isEnvironment(key)) {
    if (listing?.canManage) askCloseEnvironment(key);
  } else closeOpened([key]);
}

const rowOf = target => (target instanceof Element ? target.closest('.mcpc-place[data-place]') : null);

function onContextMenu(event) {
  const row = rowOf(event.target);
  if (!row || event.target.closest('.mcpc-rename')) return;
  if (openMenu(row.dataset.place, row, event.clientX, event.clientY)) event.preventDefault();
}

function onRowKeydown(event) {
  const key = event.target.closest('[data-mcpc-place]')?.dataset.mcpcPlace;
  if (!key) return;
  if (event.key === 'F2') startRename(key);
  else if (event.key === 'Delete') closeRow(key);
  else if (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) openMenu(key, rowOf(event.target), 0, 0);
  else return;
  event.preventDefault();
}

function onClick(event) {
  const element = event.target instanceof Element ? event.target : null;
  const closing = element?.closest('[data-mcpc-close]');
  if (closing) {
    // The next row's close button slides under the pointer, so the second
    // click of a double click would close that one too.
    if (event.detail < 2) closeOpened([closing.dataset.mcpcClose]);
    return;
  }
  const row = element?.closest('[data-mcpc-place]');
  if (row) {
    // The click that ends a long press is the menu's, not the link's.
    if (longPressed) event.preventDefault();
    // Safari leaves focus where it was when a link is clicked.
    else row.focus({ preventScroll: true });
    longPressed = false;
    return;
  }
  const candidate = element?.closest('[data-mcpc-candidate]');
  if (candidate) return void addProject(candidate.closest('dialog'), candidate.dataset.mcpcCandidate);
  const pick = element?.closest('[data-mcpc-pick]');
  if (pick) return void pickServer(pick.closest('dialog'), pick);
  const target = element?.closest('[data-mcpc]');
  if (!target) return;
  const dialog = target.closest('dialog');
  const action = target.dataset.mcpc;
  const project = place?.project;
  if (action === 'add') openEditor(project);
  else if (action === 'quick-add') quickAdd();
  else if (action === 'try-server') tryServer();
  else if (action === 'back') goTo(width === 'narrow' ? null : { project: lastProject });
  else if (action === 'place-menu') openMenu(currentKey(), target, 0, 0);
  else if (action === 'toggle-hidden') {
    hiddenOpen = !hiddenOpen;
    paintPlaces();
  }
  else if (action === 'add-project') openAddProject();
  else if (action === 'add-agent-server') addToAgents();
  else if (action === 'preview-orc-sync') {
    openSyncPreview(section.querySelector('#mcpc-sync-preview'), {
      onApplied: () => {
        if (place) loadView(place.project);
        loadListing();
        shareChange();
      },
    });
  }
  else if (action === 'prompt-add') addFromPrompt();
  else if (action === 'prompt-add-command') addToAgents('', 'command');
  else if (action === 'edit-agent-server') editOnAgents(project, target.dataset.server);
  else if (action === 'sync-to') sync(project, target.dataset.server, [target.dataset.agent]);
  else if (action === 'sync-agent') sync(project, '', [target.dataset.agent]);
  else if (action === 'sign-in') signIn(target.dataset.project, target.dataset.server);
  else if (action === 'check-again') {
    if (target.getAttribute('aria-disabled') !== 'true') checkServers(project, { again: true });
  }
  else if (action === 'trash') trash(project, target.dataset.server);
  else if (action === 'new-environment') openEnvironment();
  else if (action === 'pick-servers') openPicker();
  else if (action === 'copy-folder') copyFolder();
  else if (action === 'close-environment') askCloseEnvironment(project);
  else if (action === 'confirm-close') closeEnvironment(dialog.dataset.project, dialog);
  else if (action === 'save-project') addProject(dialog, dialog.querySelector('input[name="path"]').value);
  else if (action === 'restore') restoreProject(target.dataset.key);
  else if (action === 'cancel') dialog?.close();
  else if (action === 'save') saveEditor(dialog);
  else if (action === 'remove') remove(dialog);
  else if (action === 'add-header') {
    const list = dialog.querySelector('.mcpc-header-rows');
    list.insertAdjacentHTML('beforeend', headerRowHtml({}, list.children.length));
    list.lastElementChild.querySelector('input').focus();
  } else if (action === 'remove-header') target.closest('.mcpc-header-row')?.remove();
}

function onKeydown(event) {
  const { target } = event;
  if (!(target instanceof Element)) return;
  if (target.matches('.mcpc-rename')) {
    if (event.isComposing || (event.key !== 'Enter' && event.key !== 'Escape')) return;
    event.preventDefault();
    event.stopPropagation();
    return endRename(event.key === 'Enter', { focus: true });
  }
  if (!(target instanceof HTMLInputElement)) return onRowKeydown(event);
  if (event.key !== 'Enter' || event.isComposing) return;
  const submit = {
    'mcpc-quick-url': quickAdd, 'mcpc-project-url': addFromPrompt, 'mcpc-start-url': tryServer,
  }[target.id] || (target.closest('#mcpc-add-project') ? () => addProject(target.closest('dialog'), target.value)
    : target.closest('.mcpc-editor') ? () => saveEditor(target.closest('dialog')) : null);
  if (!submit) return;
  event.preventDefault();
  submit();
}

// Typing a new URL clears Try's complaint, and typing a path narrows the
// folders the Add project dialog offers.
function onInput(event) {
  if (event.target.id === 'mcpc-start-url') return showError('start', '');
  const dialog = event.target instanceof HTMLInputElement ? event.target.closest('#mcpc-add-project') : null;
  if (!dialog) return;
  dialog.querySelector('.mcpc-candidates').innerHTML = candidatesHtml(listing?.candidates || [], event.target.value);
  showError('project', '');
}

function bindPlaces(list, signal) {
  list.addEventListener('contextmenu', onContextMenu, { signal });
  // The first click of the two repaints the list, which can leave the event
  // on the list itself, so the row is found under the pointer.
  list.addEventListener('dblclick', event => {
    const row = rowOf(document.elementFromPoint(event.clientX, event.clientY));
    if (row && list.contains(row) && !event.target.closest('[data-mcpc-close]')) startRename(row.dataset.place);
  }, { signal });
  // A middle click closes a row, and never opens its link in a new page.
  list.addEventListener('auxclick', event => {
    const row = event.button === 1 ? rowOf(event.target) : null;
    if (!row) return;
    event.preventDefault();
    closeRow(row.dataset.place);
  }, { signal });
  // A touch screen has no right click, and iOS sends no contextmenu for a
  // long press, so holding a row opens its menu.
  list.addEventListener('pointerdown', event => {
    clearTimeout(pressTimer);
    longPressed = false;
    const row = event.pointerType === 'touch' && !event.target.closest('.mcpc-rename, .mcpc-place-close') ? rowOf(event.target) : null;
    if (!row) return;
    const { clientX, clientY } = event;
    pressTimer = setTimeout(() => { longPressed = openMenu(row.dataset.place, row, clientX, clientY); }, LONG_PRESS_MS);
  }, { signal });
  for (const lifted of ['pointerup', 'pointercancel']) list.addEventListener(lifted, () => clearTimeout(pressTimer), { signal });
  list.addEventListener('scroll', () => closeMenu(), { capture: true, signal });
}

export async function mountMcpClientView({ signal, base }) {
  await loadStyle('/mcp-tab.css');
  lifetime = signal;
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = base + 'mcp-client.css';
  style.dataset.mcpClientStyle = '';
  document.head.append(style);

  section = document.createElement('section');
  section.id = 'mcp-client-view';
  section.setAttribute('aria-labelledby', 'mcp-client-title');
  section.hidden = true;
  section.innerHTML = shellHtml();
  $('settings-view').before(section);
  section.addEventListener('click', onClick, { signal });
  section.addEventListener('keydown', onKeydown, { signal });
  section.addEventListener('input', onInput, { signal });
  // Waits for focus to land: repainting now would remove the element it is
  // moving to, and drop it on the page.
  section.addEventListener('focusout', event => {
    if (!event.target.matches?.('.mcpc-rename')) return;
    setTimeout(() => {
      if (section && !section.querySelector('.mcpc-rename:focus')) endRename(true);
    }, 0);
  }, { signal });
  bindPlaces(pane('places'), signal);
  document.addEventListener('paste', onPaste, { signal });

  readSaved();
  window.addEventListener('storage', event => {
    if (event.key !== SAVED_KEY) return;
    pullSaved();
    // Saving our place after a close can overwrite a project change before
    // its event arrives. Use the event's revision, never its stale server list.
    if (event.newValue !== stored) refreshListingIfNewer(parseSaved(event.newValue).changed);
  }, { signal });
  window.addEventListener('pagehide', keepIfUsed, { signal });
  window.addEventListener('focus', recheckSignIns, { signal });
  const resizes = new ResizeObserver(onResize);
  resizes.observe(section);
  menu = document.createElement('div');
  menu.className = 'orc-menu';
  menu.id = 'mcpc-place-menu';
  menu.setAttribute('role', 'menu');
  menu.setAttribute('popover', 'manual');
  menu.hidden = true;
  document.body.append(menu);
  menu.addEventListener('click', onMenuClick, { signal });
  bindContextMenu(menu, closeMenu, { signal });

  return {
    show: showMcpClient,
    hide: hideMcpClient,
    openEnvironment: () => { if (!lifetime?.aborted && active) openEnvironment(); },
    dispose: () => {
      if (active) {
        hideMcpClient();
        if (location.hash === `#${HASH}` || location.hash.startsWith(`#${HASH}/`)) location.hash = '';
      }
      resizes.disconnect();
      cancelAnimationFrame(frame);
      frame = 0;
      for (const item of opened) forgetMcpScope(scopeOf(item));
      sources.clear();
      views.clear();
      checks.clear();
      adoptedRead.clear();
      names.clear();
      listing = place = null;
      clearTimeout(pressTimer);
      renaming = '';
      menu.remove();
      section.remove();
      style.remove();
      section = menu = null;
    },
  };
}
