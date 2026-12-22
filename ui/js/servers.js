import { $, CHAT_KEY, announce, esc, externalAppHref } from './core.js';
import { cachedConfigData, fetchConfigData } from './config-data.js';
import { focusControl } from './filters.js';
import { agentAccountsMap, ncSavedAgent, ncSavedAgentAccount } from './launch-options.js';
import { saveProjectDevServer } from './qa-dev-server.js';
import { requestDevServerSetup } from './settings-state.js';
import { hideServerLogs, serverLogsHref, showServerLogs } from './server-logs.js';
import { floorMarkup, floorMemory, floorMotion, starIcon, tagText as labelText } from './servers-floor.js';
import { shortcutMatches } from './shortcuts.js';

const ICON_ATTRS = 'width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
const EYE_ICON = `<svg ${ICON_ATTRS}><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/></svg>`;
const EYE_OFF_ICON = `<svg ${ICON_ATTRS}><path d="M3 3l18 18"/><path d="M10.6 5.6A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16.4 16.4 0 0 1-2.9 3.8M6.5 6.9C3.9 8.6 2.5 12 2.5 12S6 18.5 12 18.5a9 9 0 0 0 4.7-1.3"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>`;
const OPEN_ICON = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg>';
const SEARCH_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>';
const ACTION_LABELS = { start: 'Start', stop: 'Stop', restart: 'Restart' };
const PENDING_LABELS = { start: 'Starting…', stop: 'Stopping…', restart: 'Restarting…' };
const FINISHED_RUN_LABELS = { merged: 'Run merged', 'merged-to-parent': 'Run merged', complete: 'Run finished', cancelled: 'Run finished' };
const AGENT_LABELS = { setup: 'Your agent is setting it up', fix: 'Your agent is fixing it' };
const IDLE_POLL_MS = 15000;
const PENDING_POLL_MS = 1500;

let serversActive = false;
let serversTimer = 0;
let serversRequest = null;
let serversSnapshot = null;
let showHidden = false;
let query = '';
let queryText = '';
const rowErrors = new Map();
const openIdle = new Set();
// The folded projects with no start command: null until the user opens or
// closes the fold, which then stays as they left it.
let unsetOpen = null;
let foldRendered = null;
// Needs you buttons waiting on Orc: `use:<key>`, `setup:<key>`, `fix:<path>`.
const busy = new Set();
// Agent runs started from here, until the snapshot lists them.
const startedAgents = new Map();
// The stack whose servers show beside the floor, what the floor last drew
// (so a block moves only when its state changes) and the stacks drawn now.
let picked = null;
// The stack the user last picked, kept while a search or Show hidden takes it
// off the floor, so it comes back when they do.
let userPick = null;
let floorBefore = null;
let floorStacks = [];
let floorWidth = 0;
// Each label's measured width, by what it says in which theme. Widths
// measured before the web fonts load are dropped once they have.
const tagWidths = new Map();
const tagText = stack => `${document.documentElement.dataset.theme || ''}|${labelText(stack)}`;
const measuredWidth = stack => tagWidths.get(tagText(stack));
document.fonts?.ready?.then(() => {
  tagWidths.clear();
  if (serversActive) redrawFloorNow({ force: true });
});

function plural(count, word) {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

// A pending row stays put until its action settles, so a restart does not
// bounce its row out of the running ones while the server is briefly down.
function inRunning(server, pending) {
  return pending ? pending !== 'start' : !!server;
}

function formatMemory(bytes) {
  const mb = bytes / (1024 * 1024);
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.max(1, Math.round(mb))} MB`;
}

function serverMemory(server) {
  const bytes = server?.memoryBytes;
  return Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
}

// The floor draws memory as a block's height; the row says the figure.
function memoryCell(server) {
  const bytes = serverMemory(server);
  if (!bytes) return '<span class="servers-memory"></span>';
  return `<span class="servers-memory" title="Memory used by this server and the processes it started"><span class="sr-only">Memory </span>${formatMemory(bytes)}</span>`;
}

function serverAddress(server) {
  if (!server.url) return server.port ? `Port ${server.port}` : 'App running';
  try {
    const url = new URL(server.url);
    return url.host + url.pathname.replace(/\/$/, '');
  } catch {
    return server.url;
  }
}

function addressCell(server, pending, runId, title, focusKey) {
  if (pending) return `<span class="servers-state">${PENDING_LABELS[pending]}</span>`;
  const address = esc(serverAddress(server));
  if (!server.url) return `<span class="servers-state">${address}</span>`;
  const href = externalAppHref(server.url, runId) || server.url;
  return `<a class="servers-address" href="${esc(href)}" target="_blank" rel="noopener"${runId ? ` data-run="${esc(runId)}"` : ''} data-title="${esc(title)}" data-focus-key="${esc(focusKey)}" data-row-primary><span><bdi>${address}</bdi></span>${OPEN_ICON}</a>`;
}

const LOGS_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h10M4 18h13"/></svg>';

// Logs for a server that has written one, opening Servers › Logs on it. A
// server row has an icon, so its address keeps the room it had; the wider
// Needs you entry says "Logs".
function logsLink(logs, name, { icon = true } = {}) {
  const first = Array.isArray(logs) ? logs[0] : null;
  if (!first) return '';
  const label = `Logs for ${esc(name)}`;
  return `<a class="settings-btn-inline${icon ? ' servers-logs-icon' : ''}" href="${esc(serverLogsHref(first.id))}" aria-label="${label}"${icon ? ` title="${label}">${LOGS_ICON}` : '>Logs'}</a>`;
}

function errorLine(message) {
  return message ? `<p class="servers-row-error">${esc(message)}</p>` : '';
}

// `variant` is true for the row's one filled button, or 'quiet' for a text
// button in a long list.
function actionButton(attrs, label, enabled, text, variant = false) {
  const kind = variant === 'quiet' ? 'servers-quiet' : `settings-btn-inline${variant ? ' servers-primary' : ''}`;
  return `<button type="button" class="${kind}" ${attrs} aria-label="${label}"${enabled ? '' : ' aria-disabled="true"'}>${text}</button>`;
}

// Retry is Start under the name a failed server's row gives it.
function mainButton(project, action, primary = false, text = ACTION_LABELS[action]) {
  const { key, name, main } = project;
  return actionButton(
    `data-main-action="${action}" data-project="${esc(key)}" data-focus-key="${action}:${esc(key)}"${primary ? ' data-row-primary' : ''}`,
    `${text} the main dev server for ${esc(name)}`, !main.pending, text);
}

function worktreeButton(row, projectKey, action, primary = false, text = ACTION_LABELS[action]) {
  return actionButton(
    `data-worktree-action="${action}" data-run="${esc(row.run.id)}" data-project="${esc(projectKey)}" data-path="${esc(row.path)}" data-focus-key="${action}:${esc(row.path)}"${primary ? ' data-row-primary' : ''}`,
    `${text} the dev server for ${esc(row.branch)}`, !row.controls.pending, text);
}

// Rows that print their state leave the dot unlabelled, so it is read once.
function statusDot(tone, label = '', isPending = false) {
  return `<orc-status-dot tone="${tone}"${label ? ` label="${esc(label)}"` : ''}${isPending ? ' pulse' : ''}></orc-status-dot>`;
}

function runLink(row) {
  return `<a href="#${esc(encodeURIComponent(row.run.id))}" data-focus-key="run:${esc(row.path)}">${esc(row.run.title)}</a>`;
}

function branchLabel(branch) {
  return branch ? `<span class="servers-branch">${esc(branch)}</span>` : '';
}

function visibilityToggle({ key, name, hidden }) {
  return hidden
    ? `<orc-icon-button class="servers-visibility" size="compact" label="Show ${esc(name)} again" data-show-project="${esc(key)}" data-focus-key="visibility:${esc(key)}">${EYE_ICON}</orc-icon-button>`
    : `<orc-icon-button class="servers-visibility" size="compact" label="Hide ${esc(name)}" data-hide-project="${esc(key)}" data-focus-key="visibility:${esc(key)}">${EYE_OFF_ICON}</orc-icon-button>`;
}

const hiddenChip = project => project.hidden ? ' <span class="servers-chip">Hidden</span>' : '';

// ---- What needs you -------------------------------------------------------

function agentLink(agent) {
  return `<p class="servers-agent" role="status">${AGENT_LABELS[agent.kind]} · <a href="#${esc(encodeURIComponent(agent.id))}" data-focus-key="agent:${esc(agent.id)}" data-row-primary>${esc(agent.title)}</a></p>`;
}

const agentFor = (key, kind, path = '') => startedAgents.get(`${kind}:${key}:${path}`) || null;

// A server that failed to start, with what went wrong, Fix with my agent and
// Retry. `row` is a worktree row, or null for the main checkout.
function failedEntry(project, row) {
  const { key, name } = project;
  const path = row ? row.path : project.main.path;
  const error = row ? row.controls.error : project.main.error;
  const refusal = rowErrors.get(row ? row.path : key);
  const agent = (row ? row.agent : project.main.agent) || agentFor(key, 'fix', path);
  const title = row ? (row.run ? runLink(row) : esc(row.branch)) : `${esc(name)} main checkout`;
  const branch = row ? row.branch : project.main.branch;
  const retry = row ? worktreeButton(row, key, 'start', false, 'Retry') : mainButton(project, 'start', false, 'Retry');
  const fix = actionButton(`data-agent="fix" data-project="${esc(key)}" data-path="${esc(path)}" data-focus-key="fix:${esc(path)}" data-row-primary`,
    `Fix the dev server for ${esc(row ? row.branch : name)} with my agent`, !busy.has(`fix:${path}`), 'Fix with my agent', true);
  return `<li class="servers-need" data-row-key="${row ? `worktree:${esc(row.path)}` : `main:${esc(key)}`}">
    ${statusDot('red', 'Failed')}
    <div class="servers-row-body"><span class="servers-row-title">${title}</span>
      <span class="servers-row-meta">${esc(name)}${branch ? ` · ${branchLabel(branch)}` : ''} · Failed to start</span>
      ${error ? `<code class="servers-need-error" title="${esc(error)}">${esc(error)}</code>` : ''}
      ${errorLine(refusal)}
      ${agent ? agentLink(agent) : ''}</div>
    <div class="servers-actions" role="group" aria-label="Failed dev server for ${esc(row ? row.branch : name)}">${agent ? '' : fix}${retry}${logsLink(row ? row.logs : project.main.logs, row ? row.branch : `${name} main checkout`, { icon: false })}</div></li>`;
}

// Opens the project's settings at its dev server, or at its worktree switch
// while managed worktrees are off.
function setupLink({ key, name }, label, { quiet = false, primary = false, aria = `${label} for ${esc(name)}'s dev server` } = {}) {
  return `<a class="${quiet ? 'servers-quiet' : 'settings-btn-inline'}" href="#settings/project/${esc(encodeURIComponent(key))}" aria-label="${aria}" data-setup-project="${esc(key)}" data-focus-key="edit:${esc(key)}"${primary ? ' data-row-primary' : ''}>${label}</a>`;
}

const useButton = ({ key, name, setup }, variant) => actionButton(
  `data-use-suggestion data-project="${esc(key)}" data-focus-key="use:${esc(key)}" data-row-primary`,
  `Use ${esc(setup.suggestion.command)} as ${esc(name)}'s dev server`, !busy.has(`use:${key}`), 'Use this', variant);

const askButton = ({ key, name }, variant, rowPrimary) => actionButton(
  `data-agent="setup" data-project="${esc(key)}" data-focus-key="setup:${esc(key)}"${rowPrimary ? ' data-row-primary' : ''}`,
  `Set up ${esc(name)}'s dev server with my agent`, !busy.has(`setup:${key}`), 'Set up with my agent', variant);

const setupAgent = ({ key, setup }) => setup.agent || agentFor(key, 'setup');

// Nothing set up anywhere: a project that could have a dev server, with the
// command its files suggest and Use this, or Set up with my agent.
function emptyEntry(project, shared) {
  const { key, name, setup } = project;
  const { suggestion } = setup;
  const agent = setupAgent(project);
  const canUse = suggestion && !setup.worktreesOff;
  const found = suggestion
    ? `<span class="servers-found">Found in ${esc(suggestion.source)} <code>${esc(suggestion.command)}</code></span>`
    : '<span class="servers-found">Nothing in its files names a start command.</span>';
  const off = setup.worktreesOff ? '<span class="servers-row-meta">Managed worktrees are off for this project. Turn them on in its settings first.</span>' : '';
  return `<li class="servers-need" data-row-key="setup:${esc(key)}">
    ${statusDot('muted')}
    <div class="servers-row-body"><span class="servers-row-title">${esc(name)}${hiddenChip(project)}</span>
      ${shared ? `<span class="servers-path">${esc(key)}</span>` : ''}${found}${off}${errorLine(rowErrors.get(`setup:${key}`))}
      ${agent ? agentLink(agent) : ''}</div>
    <div class="servers-actions" role="group" aria-label="Dev server setup for ${esc(name)}">${canUse ? useButton(project, false) : ''}${agent ? '' : askButton(project, false, !canUse)}${setupLink(project, suggestion ? 'Edit' : 'Enter a command')}</div></li>`;
}

// A project with no dev server, in the list under the floor. One whose files
// name a start command offers Use this, or Turn on worktrees while managed
// worktrees are off; one with none is a quiet line with two text actions.
function unsetEntry(project, shared) {
  const { key, name, setup } = project;
  const { suggestion, worktreesOff } = setup;
  const agent = setupAgent(project);
  const actions = !suggestion
    ? `${agent ? '' : askButton(project, 'quiet', true)}${setupLink(project, 'Enter a command', { quiet: true })}`
    : worktreesOff
      ? setupLink(project, 'Turn on worktrees', { aria: `Turn on managed worktrees for ${esc(name)}`, primary: true })
      : `${useButton(project, true)}${setupLink(project, 'Edit')}`;
  return `<li class="servers-need${suggestion ? '' : ' is-quiet'}" data-row-key="setup:${esc(key)}">
    <div class="servers-row-body"><span class="servers-row-title">${esc(name)}${hiddenChip(project)}</span>
      ${shared ? `<span class="servers-path">${esc(key)}</span>` : ''}${suggestion ? `<span class="servers-found"><code>${esc(suggestion.command)}</code> <span>from ${esc(suggestion.source)}</span></span>` : ''}${worktreesOff ? '<span class="servers-chip">Worktrees off</span>' : ''}${errorLine(rowErrors.get(`setup:${key}`))}
      ${agent ? agentLink(agent) : ''}</div>
    <div class="servers-actions" role="group" aria-label="Dev server setup for ${esc(name)}">${actions}</div>
    ${visibilityToggle(project)}</li>`;
}

// Every project with no dev server, under the floor. Those with a start
// command come first, the ones Use this can save before the ones waiting on
// managed worktrees; the rest fold into one line, open when there are three
// or fewer, with Hide all beside it.
function unsetSection(projects, sharedNames) {
  const found = projects.filter(project => project.setup.suggestion)
    .sort((p, q) => Number(!!p.setup.worktreesOff) - Number(!!q.setup.worktreesOff));
  const bare = projects.filter(project => !project.setup.suggestion);
  const entry = project => unsetEntry(project, sharedNames.has(project.name));
  const hideable = bare.filter(project => !project.hidden).map(project => project.key);
  const open = !!query || (unsetOpen ?? bare.length <= 3);
  foldRendered = open;
  // Hide all comes first in the markup so Tab reaches it before the folded
  // rows; the stylesheet draws it on the summary line.
  const more = bare.length ? `<div class="servers-more">
      ${hideable.length > 1 ? `<button type="button" class="servers-quiet servers-hide-all" data-hide-all="${esc(JSON.stringify(hideable))}" data-focus-key="hide-all" aria-label="Hide all ${hideable.length} projects with no start command">Hide all ${hideable.length}</button>` : ''}
      <orc-accordion class="servers-more-fold" data-focus-key="more-unset"${open ? ' open' : ''}><span slot="summary">${bare.length} ${found.length ? 'more ' : ''}with no start command</span>
        <ul class="servers-rows">${bare.map(entry).join('')}</ul></orc-accordion></div>` : '';
  return `<section class="servers-section servers-unset" aria-labelledby="servers-unset-title">
      <div class="servers-section-head"><h3 id="servers-unset-title">No dev server <span class="servers-count">${projects.length}</span>${found.length ? ` <small class="servers-total">${found.length} ${found.length === 1 ? 'has a start command in its files' : 'have a start command in their files'}</small>` : ''}</h3></div>
      ${found.length ? `<ul class="servers-rows">${found.map(entry).join('')}</ul>` : ''}${more}</section>`;
}

function failedRows(project) {
  const rows = [];
  const { main } = project;
  if (main.configured && main.error && !main.pending && !main.server) rows.push(null);
  for (const row of project.worktrees) {
    if (row.run && row.controls?.error && !row.controls.pending && !row.server) rows.push(row);
  }
  return rows;
}

// ---- One block per project -------------------------------------------------

function runningMainRow(project) {
  const { key, name, main } = project;
  const actions = main.configured ? ['restart', 'stop'] : ['stop'];
  const buttons = actions.map(action => mainButton(project, action, !main.server?.url && action === 'stop')).join('');
  return `<li class="servers-row" data-row-key="main:${esc(key)}">
    ${main.pending ? statusDot('yellow', '', true) : statusDot('green', 'Running')}
    <div class="servers-row-body"><span class="servers-row-title">Main checkout</span>
      <span class="servers-row-meta">${branchLabel(main.branch)}</span></div>
    ${memoryCell(main.server)}
    <div class="servers-open">${addressCell(main.server, main.pending, null, `${name} main`, `open:${key}`)}</div>
    <div class="servers-actions" role="group" aria-label="Main dev server for ${esc(name)}">${logsLink(main.logs, `${name} main checkout`)}${buttons}</div>
    ${errorLine(rowErrors.get(key))}</li>`;
}

function runningWorktreeRow(row, project) {
  const { controls } = row;
  const pending = controls?.pending;
  const finished = FINISHED_RUN_LABELS[row.run?.status];
  const actions = !controls ? [] : controls.canStart ? ['restart', 'stop'] : ['stop'];
  const buttons = actions.map(action => worktreeButton(row, project.key, action, !row.server?.url && action === 'stop')).join('');
  return `<li class="servers-row" data-row-key="worktree:${esc(row.path)}">
    ${pending ? statusDot('yellow', '', true) : statusDot('green', 'Running')}
    <div class="servers-row-body"><span class="servers-row-title">${row.run ? runLink(row) : esc(row.branch)}${finished ? ` <span class="servers-chip" data-tone="warn">${finished}</span>` : ''}</span>
      <span class="servers-row-meta">${branchLabel(row.branch)}</span></div>
    ${memoryCell(row.server)}
    <div class="servers-open">${addressCell(row.server, pending, row.run?.id, row.run?.title || row.branch, `open:${row.path}`)}</div>
    <div class="servers-actions" role="group" aria-label="Dev server for ${esc(row.branch)}">${logsLink(row.logs, row.branch)}${buttons}</div>
    ${errorLine(rowErrors.get(row.path))}</li>`;
}

function stoppedMainRow(project) {
  const { key, name, main } = project;
  return `<li class="servers-row is-idle" data-row-key="main:${esc(key)}">
    ${statusDot(main.pending ? 'yellow' : 'muted', '', !!main.pending)}
    <div class="servers-row-body"><span class="servers-row-title">Main checkout</span>
      <span class="servers-row-meta">${branchLabel(main.branch)}</span></div>
    <span class="servers-memory"></span>
    <span class="servers-state">${main.pending ? PENDING_LABELS[main.pending] : 'Stopped'}</span>
    <div class="servers-actions" role="group" aria-label="Main dev server for ${esc(name)}">${logsLink(main.logs, `${name} main checkout`)}${mainButton(project, 'start', true)}</div>
    ${errorLine(rowErrors.get(key))}</li>`;
}

function stoppedWorktreeRow(row, project) {
  const pending = row.controls.pending;
  return `<li class="servers-row is-idle" data-row-key="worktree:${esc(row.path)}">
    ${statusDot(pending ? 'yellow' : 'muted', '', !!pending)}
    <div class="servers-row-body"><span class="servers-row-title">${runLink(row)}</span>
      <span class="servers-row-meta">${branchLabel(row.branch)}</span></div>
    <span class="servers-memory"></span>
    <span class="servers-state">${pending ? PENDING_LABELS[pending] : 'Stopped'}</span>
    <div class="servers-actions" role="group" aria-label="Dev server for ${esc(row.branch)}">${logsLink(row.logs, row.branch)}${worktreeButton(row, project.key, 'start', true)}</div>
    ${errorLine(rowErrors.get(row.path))}</li>`;
}

// A worktree Servers cannot start: no run, a run whose server Orc does not
// manage, or a folder that is gone.
function otherWorktreeRow(row) {
  const state = !row.exists ? 'Directory missing' : row.run ? 'No server' : 'No run';
  return `<li class="servers-row" data-row-key="worktree:${esc(row.path)}">
    ${statusDot('muted')}
    <div class="servers-row-body"><span class="servers-row-title" title="${esc(row.path)}">${esc(row.branch)}</span>
      <span class="servers-row-meta">${row.run ? `${runLink(row)} · ` : ''}${state}</span></div></li>`;
}

// Something on this project can be started, stopped or retried from here.
function canControl(project) {
  const { main } = project;
  return main.configured || !!main.error || inRunning(main.server, main.pending)
    || project.worktrees.some(row => inRunning(row.server, row.controls?.pending)
      || row.controls?.canStart || row.controls?.error);
}

function pinButton({ key, name, pinned }) {
  return `<button type="button" class="settings-btn-inline servers-pin" data-pin-project="${esc(key)}" aria-pressed="${pinned ? 'true' : 'false'}" aria-label="Pin ${esc(name)}" data-focus-key="pin:${esc(key)}">${starIcon()}${pinned ? 'Pinned' : 'Pin'}</button>`;
}

// The picked stack's servers, beside the floor: running rows first, then
// stopped ones with Start, then the worktrees Servers cannot start.
function projectDetail(project, { failed, sharedNames, matches }) {
  const { key, name, main } = project;
  const live = [], stopped = [], others = [];
  let memory = 0, running = 0;
  const show = row => matches(row);
  if (inRunning(main.server, main.pending)) {
    if (show(null)) live.push(runningMainRow(project));
    memory += serverMemory(main.server);
    running++;
  } else if (main.configured && !failed.includes(null) && show(null)) stopped.push(stoppedMainRow(project));
  for (const row of project.worktrees) {
    if (inRunning(row.server, row.controls?.pending)) {
      if (show(row)) live.push(runningWorktreeRow(row, project));
      memory += serverMemory(row.server);
      running++;
    } else if (failed.includes(row)) continue;
    else if (row.run && row.exists && (row.controls?.canStart || row.controls?.pending)) {
      if (show(row)) stopped.push(stoppedWorktreeRow(row, project));
    } else if (show(row)) others.push(otherWorktreeRow(row));
  }
  const empty = !live.length && !stopped.length && !others.length;
  const summary = running ? `${running} running${memory ? ` · ${formatMemory(memory)}` : ''}` : 'Nothing running';
  const noRun = project.worktrees.filter(row => !row.run).length;
  const moreLabel = others.length === noRun ? `${plural(others.length, 'worktree')} with no run` : `${plural(others.length, 'other worktree')}`;
  const html = `<section id="servers-detail" class="servers-section servers-project${project.hidden ? ' is-hidden' : ''}" aria-labelledby="servers-detail-title">
    <div class="servers-section-head"><h3 id="servers-detail-title" title="${esc(key)}"><span class="servers-project-line"><span class="servers-project-name">${esc(name)}</span>${hiddenChip(project)}</span> <small class="servers-total">${summary}</small></h3>
      ${sharedNames.has(name) ? `<span class="servers-path">${esc(key)}</span>` : ''}
      <div class="servers-detail-actions">${pinButton(project)}${visibilityToggle(project)}</div></div>
    ${live.length || stopped.length ? `<ul class="servers-rows">${live.join('')}${stopped.join('')}</ul>` : ''}
    ${others.length ? `<orc-accordion class="servers-idle" data-idle="${esc(key)}" data-focus-key="idle:${esc(key)}"${openIdle.has(key) || query ? ' open' : ''}>
      <span slot="summary">${moreLabel}</span>
      <ul class="servers-rows">${others.join('')}</ul></orc-accordion>` : ''}
  </section>`;
  return { html, empty };
}

// ---- The floor ------------------------------------------------------------

// A project's stack, bottom to top: stopped servers, running ones, then any
// that failed. A pending server stays where it was until its action settles.
function stackOf(project, failed, sharedNames) {
  const { key, name, main } = project;
  const groups = { off: [], on: [], fail: [] };
  let running = 0, memory = 0;
  const place = (id, server, pending, isFailed, startable) => {
    if (inRunning(server, pending)) {
      running++;
      memory += serverMemory(server);
      groups.on.push({ id, state: pending ? 'wait' : 'on', bytes: serverMemory(server), port: server?.port ?? null });
    } else if (isFailed) groups.fail.push({ id, state: 'fail', bytes: 0, port: null });
    else if (startable) groups.off.push({ id, state: pending ? 'wait' : 'off', bytes: 0, port: null });
  };
  place(`main:${key}`, main.server, main.pending, failed.includes(null), main.configured);
  for (const row of project.worktrees) {
    place(`worktree:${row.path}`, row.server, row.controls?.pending, failed.includes(row),
      row.run && row.exists && (row.controls?.canStart || row.controls?.pending));
  }
  const parts = [];
  if (running) parts.push(`${running} running`);
  if (groups.fail.length) parts.push(`${groups.fail.length} failed`);
  else if (running && memory) parts.push(formatMemory(memory));
  if (!parts.length) parts.push('Stopped');
  if (project.hidden) parts.push('Hidden');
  return {
    key, name, pinned: !!project.pinned, hidden: !!project.hidden, picked: key === picked,
    path: sharedNames.has(name) ? key : null,
    sub: parts.join(' · '), blocks: [...groups.off, ...groups.on, ...groups.fail],
  };
}

const pinRank = project => (project.pinned ? (Number.isInteger(project.pinOrder) ? project.pinOrder : 1e6) : Infinity);

// The stack shown beside the floor: the one the user picked while it is on
// the floor, else the first pinned one, else the first listed.
function pickedOn(projects) {
  if (projects.some(project => project.key === userPick)) return userPick;
  return [...projects].sort((p, q) => pinRank(p) - pinRank(q))[0]?.key ?? null;
}

// Draw the stacks into the floor at its current width. A redraw for a new
// width moves nothing.
// Under 900px the picked stack's servers move under the floor.
const SIDE_BY_SIDE = 900;

function drawFloor(motion = new Map()) {
  const scene = $('servers-floor-scene');
  if (!scene || !$('servers-data').clientWidth) return;
  scene.closest('.servers-split').classList.toggle('is-narrow', $('servers-data').clientWidth < SIDE_BY_SIDE);
  floorWidth = scene.clientWidth;
  scene.innerHTML = floorMarkup(floorStacks, floorWidth, motion, measuredWidth);
  // Labels are laid out from guessed widths until they have been measured;
  // the first drawing of a new label measures it and lays the floor out again.
  if (!floorStacks.every(stack => tagWidths.has(tagText(stack)))) {
    const tags = scene.querySelectorAll('.servers-tag');
    if (tagWidths.size > 400) tagWidths.clear();
    floorStacks.forEach(stack => {
      const tag = [...tags].find(el => el.dataset.pick === stack.key);
      if (tag?.offsetWidth) tagWidths.set(tagText(stack), tag.offsetWidth);
    });
    scene.innerHTML = floorMarkup(floorStacks, floorWidth, motion, measuredWidth);
  }
  scene.style.minHeight = '';
}

let resizeFrame = 0;

// A width change redraws the floor in the next frame, so the redraw's own
// change of height is not reported back inside the same observation.
function redrawFloorOnResize() {
  cancelAnimationFrame(resizeFrame);
  resizeFrame = requestAnimationFrame(redrawFloorNow);
}

function redrawFloorNow({ force = false } = {}) {
  const scene = $('servers-floor-scene');
  if (!scene || !floorStacks.length || !serversActive) return;
  const narrow = $('servers-data').clientWidth < SIDE_BY_SIDE;
  if (!force && scene.clientWidth === floorWidth && narrow === scene.closest('.servers-split').classList.contains('is-narrow')) return;
  const focused = scene.contains(document.activeElement) ? document.activeElement.dataset.focusKey : null;
  drawFloor();
  if (focused) restoreServersFocus(scene, focused, null);
}

// ---- Search ---------------------------------------------------------------

const has = text => typeof text === 'string' && text.toLowerCase().includes(query);
const serverMatches = server => !!server && (has(String(server.port ?? '')) || has(server.url));

function rowMatches(project, row) {
  if (!query) return true;
  if (row === null) {
    const { main } = project;
    const shown = main.configured || inRunning(main.server, main.pending);
    return shown && (has('main checkout') || has(main.branch) || serverMatches(main.server));
  }
  return has(row.branch) || has(row.run?.title) || has(row.run?.id) || serverMatches(row.server);
}

function projectMatches(project) {
  return !query || has(project.name) || has(project.key) || rowMatches(project, null)
    || project.worktrees.some(row => rowMatches(project, row));
}

// ---- The page -------------------------------------------------------------

function sharedNamesOf(projects) {
  const counts = new Map();
  for (const project of projects) counts.set(project.name, (counts.get(project.name) || 0) + 1);
  return new Set([...counts].filter(([, count]) => count > 1).map(([name]) => name));
}

// Nothing set up anywhere: what a dev server is, every project that could
// have one, and one button for the agent to set them all up.
function emptyBody(candidates) {
  const shared = sharedNamesOf(candidates);
  const waiting = candidates.filter(project => !project.setup.agent && !agentFor(project.key, 'setup'));
  const all = waiting.length > 1 ? actionButton('data-agent-all data-focus-key="setup-all"',
    `Set up all ${waiting.length} with my agent`, !busy.has('setup-all'), `Set up all ${waiting.length} with my agent`, true) : '';
  return `<section class="servers-section servers-empty-state" aria-labelledby="servers-empty-title">
      <div class="servers-empty-lead"><div><h3 id="servers-empty-title">No dev servers yet</h3>
        <p>A dev server runs each run's branch on localhost, so you can try a change before it ships. Set one up per project, or let your agent read the projects and do ${candidates.length === 2 ? 'both' : candidates.length > 2 ? `all ${candidates.length}` : 'it'}.</p></div>
        ${all}</div>
      <ul class="servers-rows">${candidates.map(project => emptyEntry(project, shared.has(project.name))).join('')}</ul>
    </section>
    <p class="servers-note servers-foot">Servers you start appear here with their address, memory and Stop.</p>`;
}

function serversBody(projects) {
  const sharedNames = sharedNamesOf(projects);
  const shown = projects.filter(projectMatches);
  const failures = [], unset = [];
  const floor = [];
  shown.forEach(project => {
    const nameHit = !query || has(project.name) || has(project.key);
    const matches = row => nameHit || rowMatches(project, row);
    const failed = failedRows(project);
    for (const row of failed) if (matches(row)) failures.push(failedEntry(project, row));
    if (project.setup && nameHit) unset.push(project);
    // Only a project with something to start stands on the floor.
    if (!canControl(project)) return;
    const detail = () => projectDetail(project, { failed, sharedNames, matches });
    // A search that leaves a project nothing to show beside the floor (its
    // match is in Needs you) leaves its stack off the floor too.
    if (query && detail().empty) return;
    floor.push({ project, failed, detail });
  });
  if (!query && !failures.length && !unset.length && !floor.length) return '<p class="servers-empty">None of these projects can run a dev server. A project needs to be a Git checkout first.</p>';
  if (query && !failures.length && !unset.length && !floor.length) return `<p class="servers-empty">No servers match “${esc(queryText)}”.</p>`;
  picked = pickedOn(floor.map(entry => entry.project));
  // Pinned towers in the order they were pinned, then the rest as listed.
  const ordered = [...floor].sort((p, q) => {
    const rank = pinRank(p.project) - pinRank(q.project);
    return Number.isNaN(rank) ? 0 : rank;
  });
  floorStacks = ordered.map(({ project, failed }) => stackOf(project, failed, sharedNames));
  const current = floor.find(entry => entry.project.key === picked);
  return `${failures.length ? `<section class="servers-section servers-needs" aria-labelledby="servers-needs-title">
      <div class="servers-section-head"><h3 id="servers-needs-title">Needs you <span class="servers-count">${failures.length}</span></h3></div>
      <ul class="servers-rows">${failures.join('')}</ul></section>` : ''}
    ${floor.length ? `<div class="servers-split">
      <section class="servers-floor" aria-label="Server floor"><div id="servers-floor-scene" class="servers-floor-scene"></div>
        <p class="servers-key">A block is a server. Lit means running, and a taller block uses more memory.</p></section>
      ${current ? current.detail().html : ''}</div>` : ''}
    ${unset.length ? unsetSection(unset, sharedNames) : ''}`;
}

function summaryLine(projects) {
  let running = 0, memory = 0, needs = 0;
  for (const project of projects) {
    if (inRunning(project.main.server, project.main.pending)) { running++; memory += serverMemory(project.main.server); }
    for (const row of project.worktrees) {
      if (inRunning(row.server, row.controls?.pending)) { running++; memory += serverMemory(row.server); }
    }
    needs += failedRows(project).length;
  }
  const parts = [running ? `${running} running` : 'Nothing running'];
  if (memory) parts.push(`${formatMemory(memory)} in use`);
  parts.push(`Updated ${new Date(serversSnapshot.sampledAt).toLocaleTimeString()}`);
  return `${needs ? `<b>${needs} need${needs === 1 ? 's' : ''} you</b> · ` : ''}${esc(parts.join(' · '))}`;
}

// A settled action moves its row (out of Needs you, or between running and
// stopped) and swaps its buttons; without the row fallback, keyboard focus
// would drop to the page body.
function restoreServersFocus(data, focusKey, rowKey) {
  const exact = focusKey && [...data.querySelectorAll('[data-focus-key]')].find(el => el.dataset.focusKey === focusKey);
  const target = exact || (rowKey && [...data.querySelectorAll('[data-row-key]')]
    .filter(el => el.dataset.rowKey === rowKey)
    .map(el => el.querySelector('[data-row-primary]'))
    .find(Boolean));
  if (!target) return;
  for (let list = target.parentElement.closest('orc-accordion'); list; list = list.parentElement.closest('orc-accordion')) {
    if (list.open) continue;
    list.open = true;
    if (list.dataset.idle !== undefined) openIdle.add(list.dataset.idle);
    if (list.classList.contains('servers-more-fold') && !query) unsetOpen = true;
  }
  focusControl(target);
}

let nextFocus = null;

function renderServers() {
  const data = $('servers-data');
  if (!data || !serversSnapshot) return;
  const activeControl = data.contains(document.activeElement) ? document.activeElement : null;
  const focusKey = nextFocus?.focusKey || activeControl?.closest('[data-focus-key]')?.dataset.focusKey;
  const rowKey = nextFocus?.rowKey || activeControl?.closest('[data-row-key]')?.dataset.rowKey;
  const projects = serversSnapshot.projects;
  const hiddenCount = projects.filter(project => project.hidden).length;
  if (!hiddenCount) showHidden = false;
  const visible = projects.filter(project => showHidden || !project.hidden);
  const toggle = $('servers-show-hidden');
  toggle.hidden = !hiddenCount;
  toggle.setAttribute('label', `Show hidden (${hiddenCount})`);
  toggle.checked = showHidden;
  const candidates = visible.filter(project => project.setup);
  const nothingSetUp = visible.length && candidates.length && !visible.some(canControl);
  $('servers-summary').innerHTML = summaryLine(visible);
  $('servers-search-wrap').hidden = !projects.length || (nothingSetUp && !query);
  // The new floor is drawn into an empty scene once the page is in place.
  // Hold the old floor's height and the scroll until then: measuring a
  // shorter page would clamp the scroll back up on every poll.
  const view = $('servers-view');
  const scrollTop = view.scrollTop;
  const held = $('servers-floor-scene')?.offsetHeight || 0;
  floorStacks = [];
  data.innerHTML = !projects.length
    ? '<p class="servers-empty">No projects yet. Add one from Settings to see its servers here.</p>'
    : !visible.length
      ? `<p class="servers-empty">${projects.length === 1 ? 'Your one project is hidden. Turn on Show hidden to bring it back.' : `All ${projects.length} projects are hidden. Turn on Show hidden to bring them back.`}</p>`
      : nothingSetUp && !query ? emptyBody(candidates) : serversBody(visible);
  if (floorStacks.length) {
    if (held) $('servers-floor-scene').style.minHeight = `${held}px`;
    drawFloor(floorMotion(floorStacks, floorBefore));
    floorBefore = floorMemory(floorStacks);
  }
  view.scrollTop = scrollTop;
  if (focusKey || rowKey) restoreServersFocus(data, focusKey, rowKey);
  if (nextFocus && data.contains(document.activeElement)) nextFocus = null;
}

function schedule() {
  clearTimeout(serversTimer);
  if (!serversActive || document.hidden) return;
  const pending = serversSnapshot?.projects.some(project => project.main.pending
    || project.worktrees.some(row => row.controls?.pending));
  serversTimer = setTimeout(refreshServers, pending ? PENDING_POLL_MS : IDLE_POLL_MS);
}

async function refreshServers() {
  if (!serversActive || document.hidden || serversRequest) return;
  clearTimeout(serversTimer);
  const controller = new AbortController();
  serversRequest = controller;
  const deadline = setTimeout(() => controller.abort(), 12000);
  $('servers-refresh').disabled = true;
  try {
    const response = await fetch('/api/servers', { signal: controller.signal, cache: 'no-store' });
    if (!response.ok) throw new Error('Servers request failed');
    const snapshot = await response.json();
    if (serversRequest === controller && serversActive) {
      announceFinished(serversSnapshot, snapshot);
      const first = !serversSnapshot;
      serversSnapshot = snapshot;
      forgetListedAgents(snapshot);
      renderServers();
      if (first || $('servers-status').dataset.error === 'true') {
        $('servers-status').textContent = '';
        $('servers-status').dataset.error = 'false';
      }
    }
  } catch {
    if (serversRequest === controller && serversActive) {
      $('servers-status').textContent = 'Could not refresh servers. What you see is from the last update. Try Refresh.';
      $('servers-status').dataset.error = 'true';
    }
  } finally {
    clearTimeout(deadline);
    if (serversRequest === controller) {
      serversRequest = null;
      $('servers-refresh').disabled = false;
      schedule();
    }
  }
}

// Orc lists an agent run on its row once the run is under way; until then the
// page remembers the one it started.
function forgetListedAgents(snapshot) {
  for (const project of snapshot.projects) {
    if (project.setup?.agent || project.setup === null) startedAgents.delete(`setup:${project.key}:`);
    if (project.main.agent || !project.main.error) startedAgents.delete(`fix:${project.key}:${project.main.path}`);
    for (const row of project.worktrees) {
      if (row.agent || !row.controls?.error) startedAgents.delete(`fix:${project.key}:${row.path}`);
    }
  }
}

function announceFinished(before, after) {
  for (const project of after.projects) {
    const previous = before?.projects.find(row => row.key === project.key);
    const pending = previous?.main.pending;
    if (pending && !project.main.pending) {
      const server = project.main.server;
      announce(project.main.error ? `Could not ${pending} ${project.name}: ${project.main.error}`
        : server ? `${project.name} main dev server is running on port ${server.port}.`
          : `${project.name} main dev server stopped.`);
    }
    for (const row of project.worktrees) {
      const was = previous?.worktrees.find(old => old.path === row.path)?.controls?.pending;
      if (!was || row.controls?.pending) continue;
      announce(row.controls?.error ? `Could not ${was} the dev server for ${row.branch}: ${row.controls.error}`
        : row.server ? `The dev server for ${row.branch} is running.`
          : `The dev server for ${row.branch} stopped.`);
    }
  }
}

async function postJson(url, body) {
  const response = await fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Request failed. Try again.');
  return result;
}

function findProject(key) {
  return serversSnapshot?.projects.find(project => project.key === key);
}

// Drop a poll on its way, whose answer an action has made stale. Its own
// finish no longer counts once it is dropped, so Refresh is given back here.
function dropPoll() {
  serversRequest?.abort();
  serversRequest = null;
  const refresh = $('servers-refresh');
  if (refresh) refresh.disabled = false;
}

function refreshNow() {
  dropPoll();
  refreshServers();
}

async function runMainAction(button) {
  const { mainAction: action, project: key } = button.dataset;
  const project = findProject(key);
  if (!project) return;
  rowErrors.delete(key);
  userPick = key;
  const failure = project.main.error;
  project.main.pending = action;
  project.main.error = null;
  renderServers();
  try {
    await postJson('/api/servers/main', { project: key, action });
  } catch (error) {
    project.main.pending = null;
    project.main.error = failure;
    rowErrors.set(key, error.message);
    renderServers();
    announce(`Could not ${action} ${project.name}: ${error.message}`);
    return;
  }
  dropPoll();
  schedule();
}

// Hide and Pin save at once and show the change before Orc answers. A poll
// already on its way would bring back the old flag, so it is dropped; a
// refused save puts the flag back on the project as the page now holds it.
async function saveProjectFlag(key, change, url, body, verb) {
  const project = findProject(key);
  if (!project) return null;
  const before = Object.fromEntries(Object.keys(change).map(name => [name, project[name]]));
  dropPoll();
  Object.assign(project, change);
  renderServers();
  try {
    await postJson(url, body);
    return project;
  } catch (error) {
    const current = findProject(key);
    if (current) Object.assign(current, before);
    renderServers();
    $('servers-status').textContent = `Could not ${verb} ${project.name}: ${error.message}`;
    $('servers-status').dataset.error = 'true';
    return null;
  } finally {
    schedule();
  }
}

async function setHidden(key, hidden) {
  const project = findProject(key);
  if (!project) return;
  const saving = saveProjectFlag(key, { hidden }, '/api/servers/visibility', { project: key, hidden }, hidden ? 'hide' : 'show');
  if (hidden && !showHidden) {
    focusControl($('servers-show-hidden'));
    $('servers-status').textContent = `Hid ${project.name}. Turn on Show hidden to bring it back.`;
  }
  await saving;
}

// Hide all: every project folded away with no start command, at once. The
// page changes in one render; the saves go together and report once, and
// any Orc refused come back.
async function hideProjects(keys) {
  const projects = keys.map(findProject).filter(Boolean);
  if (!projects.length) return;
  dropPoll();
  for (const project of projects) project.hidden = true;
  // With Show hidden on the rows stay and Hide all goes: focus the fold.
  if (showHidden) nextFocus = { focusKey: 'more-unset' };
  renderServers();
  if (!showHidden) focusControl($('servers-show-hidden'));
  const status = $('servers-status');
  status.textContent = showHidden
    ? `Hid ${plural(projects.length, 'project')}.`
    : `Hid ${plural(projects.length, 'project')}. Turn on Show hidden to bring them back.`;
  delete status.dataset.error;
  const results = await Promise.allSettled(projects.map(project =>
    postJson('/api/servers/visibility', { project: project.key, hidden: true })));
  const refused = projects.filter((project, index) => results[index].status === 'rejected');
  if (refused.length) {
    for (const project of refused) {
      const current = findProject(project.key);
      if (current) current.hidden = false;
    }
    renderServers();
    // Show hidden goes when nothing is left hidden: land on the fold.
    const fold = $('servers-data').querySelector('.servers-more-fold');
    if (fold && (showHidden || $('servers-show-hidden').hidden)) focusControl(fold);
    const reason = results.find(result => result.status === 'rejected').reason;
    status.textContent = `Could not hide ${refused.length} of ${projects.length} projects: ${reason?.message || reason}`;
    status.dataset.error = 'true';
  }
  schedule();
}

// A pinned project stands in the front row as a tower in its own colour,
// saved like Hidden is; the newest pin stands last.
async function setPinned(key, pinned) {
  const project = findProject(key);
  if (!project) return;
  const last = Math.max(-1, ...serversSnapshot.projects.map(entry => (entry.pinned && Number.isInteger(entry.pinOrder) ? entry.pinOrder : -1)));
  const saving = saveProjectFlag(key, { pinned, pinOrder: pinned ? last + 1 : null }, '/api/servers/pin', { project: key, pinned }, pinned ? 'pin' : 'unpin');
  announce(pinned ? `Pinned ${project.name}. It stands at the front of the floor.` : `Unpinned ${project.name}.`);
  await saving;
}

function pick(key) {
  if (!key) return;
  userPick = key;
  if (key !== picked) renderServers();
}

async function runWorktreeAction(button) {
  const { worktreeAction: action, run, project: key, path } = button.dataset;
  const row = findProject(key)?.worktrees.find(entry => entry.path === path);
  if (!row?.controls) return;
  if (action === 'stop') {
    const where = row.server?.port ? `on port ${row.server.port}` : `for ${row.branch}`;
    if (!window.confirm(`Stop the dev server ${where}? Pages using it will go offline. Run files will be kept.`)) return;
  }
  rowErrors.delete(path);
  userPick = key;
  const failure = row.controls.error;
  row.controls.pending = action;
  row.controls.error = null;
  renderServers();
  try {
    await postJson(`/runs/${encodeURIComponent(run)}/worktree-app`, { action });
  } catch (error) {
    row.controls.pending = null;
    row.controls.error = failure;
    rowErrors.set(path, error.message);
    renderServers();
    announce(`Could not ${action} the dev server for ${row.branch}: ${error.message}`);
    return;
  }
  dropPoll();
  schedule();
}

// Use this: save the command the project's files suggest, as Settings would.
// The project then lists under its own block with Start.
async function useSuggestion(key) {
  const project = findProject(key);
  const suggestion = project?.setup?.suggestion;
  if (!suggestion || busy.has(`use:${key}`)) return;
  busy.add(`use:${key}`);
  rowErrors.delete(`setup:${key}`);
  renderServers();
  try {
    // The full detection also names the gitignored env files a fresh
    // worktree needs copied, which the page's poll leaves out.
    const detected = await fetch(`/api/worktree-server?project=${encodeURIComponent(key)}`, { cache: 'no-store' })
      .then(response => response.ok ? response.json() : null).then(body => body?.detected || null).catch(() => null);
    const chosen = detected?.command === suggestion.command ? detected : suggestion;
    await saveProjectDevServer(key, { enabled: true, command: chosen.command, install: chosen.install || '',
      copy: (chosen.copy || []).join('\n') });
    announce(`Saved ${suggestion.command} as ${project.name}'s dev server.`);
    nextFocus = { focusKey: `start:${key}`, rowKey: `main:${key}` };
    userPick = key;
    fetchConfigData({ fresh: true }).catch(() => {});
  } catch (error) {
    rowErrors.set(`setup:${key}`, error.message);
  } finally {
    busy.delete(`use:${key}`);
  }
  renderServers();
  refreshNow();
}

// The composer's last agent and account: this page has no picker of its own.
async function launchChoice() {
  const config = cachedConfigData() || await fetchConfigData().catch(() => null);
  const agent = ncSavedAgent();
  const accounts = agentAccountsMap(config)[agent] || [];
  const account = accounts.length > 1 ? ncSavedAgentAccount(agent, accounts) : null;
  return {
    ...agent && { agent },
    ...(agent === 'claude' && account ? { claudeAccount: account } : account ? { account } : {}),
  };
}

// Set up with my agent stays on Servers, and the row links to the run. Fix
// with my agent opens the run's Chat, where its agent works on the failure.
async function startAgent(kind, key, path = '', { open = kind === 'fix', quiet = false } = {}) {
  const project = findProject(key);
  const busyKey = kind === 'fix' ? `fix:${path}` : `setup:${key}`;
  if (!project || busy.has(busyKey)) return null;
  busy.add(busyKey);
  const errorKey = kind === 'fix' ? (path === project.main.path ? key : path) : `setup:${key}`;
  rowErrors.delete(errorKey);
  if (!quiet) renderServers();
  let result = null;
  try {
    result = await postJson('/api/servers/agent', { kind, project: key, ...path && { path }, ...await launchChoice() });
  } catch (error) {
    rowErrors.set(errorKey, `Could not start your agent: ${error.message}`);
    announce(`Could not start your agent for ${project.name}: ${error.message}`);
  } finally {
    busy.delete(busyKey);
  }
  if (result?.runId) {
    const title = result.run?.meta?.title || result.run?.title || (kind === 'fix' ? 'Fixing dev server' : 'Setting up dev server');
    startedAgents.set(`${kind}:${key}:${kind === 'fix' ? path : ''}`, { id: result.runId, title, kind });
    if (open) {
      const fragment = `${encodeURIComponent(result.runId)}/${CHAT_KEY}`;
      if (window.orcRefreshBeforeRoute) window.orcRefreshBeforeRoute(fragment);
      else location.hash = fragment;
      return result;
    }
    if (!quiet) announce(`Your agent is setting up ${project.name}'s dev server.`);
    nextFocus = { focusKey: `agent:${result.runId}` };
  }
  if (!quiet) renderServers();
  return result;
}

async function startAgentForAll() {
  if (busy.has('setup-all')) return;
  const waiting = serversSnapshot.projects.filter(project => project.setup && (showHidden || !project.hidden)
    && !project.setup.agent && !agentFor(project.key, 'setup'));
  busy.add('setup-all');
  renderServers();
  let started = 0;
  for (const project of waiting) {
    if (await startAgent('setup', project.key, '', { open: false, quiet: true })) started++;
  }
  busy.delete('setup-all');
  announce(started ? `Your agent is setting up ${plural(started, 'project')}.` : 'Could not start your agent.');
  renderServers();
  refreshNow();
}

function onServersClick(event) {
  const target = event.target;
  const disabled = el => el.getAttribute('aria-disabled') === 'true';
  const main = target.closest('[data-main-action]');
  if (main) return disabled(main) ? undefined : runMainAction(main);
  const pin = target.closest('[data-pin-project]');
  if (pin) return setPinned(pin.dataset.pinProject, pin.getAttribute('aria-pressed') !== 'true');
  const stack = target.closest('[data-pick]');
  if (stack) return pick(stack.dataset.pick);
  const hideAll = target.closest('[data-hide-all]');
  if (hideAll) return hideProjects(JSON.parse(hideAll.dataset.hideAll));
  const hide = target.closest('[data-hide-project]');
  if (hide) return setHidden(hide.dataset.hideProject, true);
  const show = target.closest('[data-show-project]');
  if (show) return setHidden(show.dataset.showProject, false);
  const use = target.closest('[data-use-suggestion]');
  if (use) return disabled(use) ? undefined : useSuggestion(use.dataset.project);
  const all = target.closest('[data-agent-all]');
  if (all) return disabled(all) ? undefined : startAgentForAll();
  const agent = target.closest('[data-agent]');
  if (agent) return disabled(agent) ? undefined : startAgent(agent.dataset.agent, agent.dataset.project, agent.dataset.path || '');
  const setup = target.closest('[data-setup-project]');
  // A modified click opens another tab or window and leaves this one as it is.
  if (setup && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) return requestDevServerSetup(setup.dataset.setupProject);
  const worktree = target.closest('[data-worktree-action]');
  if (worktree && !disabled(worktree)) runWorktreeAction(worktree);
}

// `/` searches this page while it is open, and the run list everywhere else.
document.addEventListener('keydown', event => {
  if (!serversActive || !shortcutMatches('search', event)) return;
  const search = $('servers-search');
  if (!search || $('servers-search-wrap').hidden) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  search.focus();
  search.select();
}, true);

export const isServersHash = hash => hash === 'servers' || (hash || '').startsWith('servers/');

// `hash` is `servers`, or `servers/logs[/<source>]` for Servers › Logs.
export function showServers(hash = 'servers') {
  window.orcCloseContentFind?.();
  document.querySelectorAll('.run').forEach(el => el.classList.remove('active'));
  for (const id of ['empty', 'head', 'tabs', 'version-banner', 'content', 'settings-view', 'changelog-view', 'new-view', 'stats-view', 'gallery-view', 'bots-view', 'welcome-view', 'run-times']) {
    if ($(id)) $(id).hidden = true;
  }
  const view = $('servers-view');
  view.hidden = false;
  const logs = hash.match(/^servers\/logs(?:\/(.*))?$/);
  if (logs) {
    stopServers();
    view.querySelector('#servers-main')?.setAttribute('hidden', '');
    showServerLogs(view, logs[1] || '');
    return;
  }
  hideServerLogs();
  view.querySelector('#servers-main')?.removeAttribute('hidden');
  if (!view.querySelector('#servers-main')) {
    view.insertAdjacentHTML('afterbegin', `<div id="servers-main" class="servers-wrap"><header class="servers-header"><div><h2 id="servers-title" tabindex="-1">Servers</h2><p id="servers-summary" class="servers-note"></p></div>
      <div class="servers-header-actions"><orc-switch id="servers-show-hidden" label="Show hidden" hidden></orc-switch>
        <label id="servers-search-wrap" class="servers-search" hidden>${SEARCH_ICON}<input id="servers-search" type="search" placeholder="Search projects, branches, ports…" aria-label="Search servers" autocomplete="off" spellcheck="false"><kbd aria-hidden="true">/</kbd></label>
        <a id="servers-logs" class="settings-btn-inline" href="#servers/logs">Logs</a>
        <button type="button" id="servers-refresh" class="settings-btn-inline">Refresh</button></div></header>
      <p id="servers-status" class="servers-note" role="status">Reading servers…</p><div id="servers-data"></div></div>`);
    $('servers-refresh').addEventListener('click', refreshServers);
    $('servers-show-hidden').addEventListener('change', event => {
      showHidden = !!event.detail?.checked;
      renderServers();
    });
    $('servers-search').addEventListener('input', event => {
      queryText = event.target.value.trim();
      query = queryText.toLowerCase();
      renderServers();
    });
    $('servers-search').addEventListener('keydown', event => {
      if (event.key !== 'Escape' || !event.target.value) return;
      event.stopPropagation();
      event.target.value = '';
      query = queryText = '';
      renderServers();
    });
    $('servers-data').addEventListener('click', onServersClick);
    // The floor is laid out for its width, so a narrower window lays it out
    // again rather than squeezing it.
    if (typeof ResizeObserver === 'function') {
      new ResizeObserver(redrawFloorOnResize).observe($('servers-data'));
    }
    $('servers-data').addEventListener('toggle', event => {
      if (event.target.classList?.contains('servers-more-fold')) {
        // A fold that arrives open may announce it; only a change from how
        // it was drawn is the user's choice.
        if (!query && event.target.open !== foldRendered) unsetOpen = event.target.open;
        foldRendered = event.target.open;
        return;
      }
      const key = event.target.dataset?.idle;
      if (key === undefined || query) return;
      if (event.target.open) openIdle.add(key); else openIdle.delete(key);
    }, true);
  }
  serversActive = true;
  $('servers-title').focus();
  refreshServers();
}

function stopServers() {
  serversActive = false;
  floorBefore = null;
  clearTimeout(serversTimer);
  dropPoll();
}

export function hideServers() {
  stopServers();
  hideServerLogs();
  $('servers-view').hidden = true;
}

document.addEventListener('visibilitychange', () => {
  clearTimeout(serversTimer);
  if (serversActive && !document.hidden) refreshServers();
});
window.addEventListener('pagehide', hideServers);
// Only a back/forward-cache restore: on first load route() already showed it,
// and a second show would pull focus back to the heading.
window.addEventListener('pageshow', event => {
  if (event.persisted && isServersHash(location.hash.slice(1))) showServers(location.hash.slice(1));
});
