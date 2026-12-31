// The run header's Servers chip: one chip for the apps a run's worktree
// serves (rails, or a project's saved Live dev server) and its MCP server,
// with a dot for each saying whether it is up. Pressing it opens a menu to
// open each app, start or stop an app, open the MCP inspector, or read
// the run's server logs. The MCP server follows the first app, which serves
// the run's MCP.
import { refresh } from './panel-navigation.js';
import { announce, esc, toast, externalAppHref, isDone } from './core.js';
import { hasOpenPullRequest } from './run-presentation.js';
import { bindContextMenu, hideContextMenu, placeContextMenu } from './context-menu.js';
import { requestWorktreeApp, worktreeAppHealth } from './control.js';
import { MCP_KEY, mcpTabAvailable } from './mcp-state.js';

const runLogsHref = runId => `#servers/logs/run/${encodeURIComponent(runId)}`;

const ICON = 'width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
const OPEN_APP_MARK = `<svg ${ICON}><path d="M7 17 17 7M8 7h9v9"/></svg>`;
const PLUG_MARK = `<svg ${ICON}><path d="M12 22v-5"/><path d="M9 8V2"/><path d="M15 8V2"/><path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z"/></svg>`;
const PLAY_MARK = '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5Z"/></svg>';
const STOP_MARK = `<svg ${ICON}><rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor" stroke="none"/></svg>`;
const LOGS_MARK = `<svg ${ICON}><path d="M4 6h16M4 12h10M4 18h13"/></svg>`;
const CHEVRON = '<svg class="servers-chip-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
const STARTING_ACTIONS = new Set(['start', 'restart', 'recreate']);
const STATE_WORDS = { online: 'Online', offline: 'Offline', starting: 'Starting…' };

const pending = new Map();

export function appChipStates(meta) {
  const wt = meta?.worktree || {};
  const servers = Array.isArray(meta?.appServers) ? meta.appServers : [];
  if (!wt.enabled || !servers.length) return [];
  const operation = pending.get(meta.runId) || wt.operation || {};
  const busy = ['requested', 'running'].includes(operation.state);
  const starting = busy && STARTING_ACTIONS.has(operation.action);
  const failed = operation.state === 'failed' && STARTING_ACTIONS.has(operation.action) && operation.error;
  return servers.map((server, index) => {
    const running = server.running ?? worktreeAppHealth(wt) === 'up';
    const href = running ? externalAppHref(server.url || wt.url, meta.runId) : '';
    const label = server.label || 'app';
    if (running) {
      const target = operation.serverId ? server.id === operation.serverId : index === 0;
      const why = target && operation.action === 'stop' && operation.state === 'failed'
        ? `Stop failed: ${operation.error || 'Try again.'}` : '';
      return { label, state: 'online', href, stop: !busy, serverId: server.id, why };
    }
    if (starting && index === 0) return { label, state: 'starting', href: '', play: false, why: '' };
    const why = server.problem || (index === 0 && failed ? `Start failed: ${operation.error}` : '');
    return { label, state: 'offline', href: '', play: index === 0 && !busy, why };
  });
}

// The chip's state: starting while any app starts, online when every app is
// up, offline when one is down, and none for an MCP server with no app.
export function serversChipState(chips) {
  if (!chips.length) return '';
  if (chips.some(chip => chip.state === 'starting')) return 'starting';
  return chips.every(chip => chip.state === 'online') ? 'online' : 'offline';
}

// Each server's dot: the apps, then MCP, which follows the first app.
function dotsHtml(chips, mcp) {
  const states = [...chips.map(chip => chip.state), ...(mcp && chips.length ? [chips[0].state] : [])];
  const dots = states.map(state => state === 'starting'
    ? '<span class="status-spinner" aria-hidden="true"></span>'
    : `<span class="app-dot" data-app-state="${state}" aria-hidden="true"></span>`).join('');
  return dots ? `<span class="servers-chip-dots">${dots}</span>` : '';
}

function chipLabel(chips, mcp) {
  const parts = chips.map(chip => `${chip.label} ${STATE_WORDS[chip.state].replace('…', '').toLowerCase()}`);
  if (mcp) parts.push(chips.length ? `MCP ${STATE_WORDS[chips[0].state].replace('…', '').toLowerCase()}` : 'MCP');
  return `Servers: ${parts.join(', ')}`;
}

// The latest chips for each run with a Servers chip, so an open menu can be
// redrawn when the run changes under it.
const latest = new Map();

// The chip's markup for the header's link row, or [] for a finished run or
// one with no server. Opening a PR records the run complete, but review rounds
// still run its servers, so a run keeps the chip until its PR merges or closes.
export function appChipsHtml(run) {
  const meta = run?.meta || {};
  const finished = meta.status === 'cancelled' || (isDone(meta) && !hasOpenPullRequest(meta));
  const chips = appChipStates({ ...meta, runId: run.id });
  const mcp = mcpTabAvailable(run);
  if (finished || (!chips.length && !mcp)) {
    latest.delete(run.id);
    if (menuRun === run.id) closeMenu();
    return [];
  }
  latest.set(run.id, { chips, mcp });
  if (menuRun === run.id) queueMicrotask(redrawMenu);
  const state = serversChipState(chips);
  const why = chips.map(chip => chip.why).filter(Boolean).join(' · ');
  return [`<button type="button" class="worktree-app-chip servers-chip-button"${state ? ` data-app-state="${state}"` : ''} data-servers-menu="${esc(run.id)}" aria-haspopup="menu" aria-expanded="${menuRun === run.id}" aria-label="${esc(chipLabel(chips, mcp))}"${why ? ` title="${esc(why)}"` : ''}>${dotsHtml(chips, mcp)}Servers${CHEVRON}</button>`];
}

// ---- The menu ---------------------------------------------------------------

let menu = null;
let menuRun = null;
let menuAnchor = null;
// A pointer press on the chip of the open menu closes it (outside the menu),
// so the click that follows must not open it again.
let pressedOpenChip = null;

function menuStatus(state) {
  if (!state) return { dot: '', word: '' };
  const dot = state === 'starting' ? '<span class="status-spinner" aria-hidden="true"></span>'
    : `<span class="app-dot" data-app-state="${state}" aria-hidden="true"></span>`;
  const word = state === 'online' ? '' : `<span class="servers-menu-state" data-app-state="${state}">${STATE_WORDS[state]}</span>`;
  return { dot, word };
}

function menuRows(runId, { chips, mcp }) {
  const rows = chips.map(chip => {
    const { dot, word } = menuStatus(chip.state);
    const label = esc(chip.label);
    const title = chip.why ? ` title="${esc(chip.why)}"` : '';
    if (chip.href || chip.stop) {
      const name = `${dot}<span class="servers-menu-label">${label}</span>`;
      const open = chip.href ? `<a role="menuitem" tabindex="-1" aria-label="Open ${label}" href="${esc(chip.href)}" target="_blank" rel="noopener">${name}${OPEN_APP_MARK}</a>` : '';
      const stop = chip.stop ? `<button type="button" role="menuitem" tabindex="-1" aria-label="Stop ${label}" title="Stop ${label}${chip.why ? ` — ${esc(chip.why)}` : ''}" data-app-stop="${esc(runId)}" data-server-id="${esc(chip.serverId || '')}">${open ? '' : name}${STOP_MARK}</button>` : '';
      return `<div role="none" class="servers-menu-app">${open}${stop}</div>`;
    }
    if (chip.play) {
      return `<button type="button" role="menuitem" tabindex="-1" data-app-start="${esc(runId)}"${title}>${dot}<span class="servers-menu-label">Start ${label}</span>${word}${PLAY_MARK}</button>`;
    }
    return `<button type="button" role="menuitem" tabindex="-1" aria-disabled="true"${title}>${dot}<span class="servers-menu-label">${label}</span>${word}</button>`;
  });
  if (mcp) {
    const follows = chips[0]?.state;
    const { dot, word } = menuStatus(follows);
    const title = follows === 'offline' ? ` title="MCP is offline until ${esc(chips[0].label)} starts"` : '';
    rows.push(`<a role="menuitem" tabindex="-1" href="#${encodeURIComponent(runId)}/${encodeURIComponent(MCP_KEY)}"${title}>${dot}<span class="servers-menu-label">MCP inspector</span>${word}${PLUG_MARK}</a>`);
  }
  rows.push('<div role="separator"></div>');
  rows.push(`<a role="menuitem" tabindex="-1" href="${esc(runLogsHref(runId))}">${LOGS_MARK}<span class="servers-menu-label">View server logs</span></a>`);
  return rows.join('');
}

function ensureMenu() {
  if (menu) return menu;
  menu = document.createElement('div');
  menu.id = 'servers-chip-menu';
  menu.className = 'orc-menu';
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', 'Servers');
  menu.hidden = true;
  document.body.append(menu);
  bindContextMenu(menu, closeMenu);
  menu.addEventListener('click', async event => {
    const item = event.target.closest('[role="menuitem"]');
    if (!item) return;
    if (item.getAttribute('aria-disabled') === 'true') {
      event.preventDefault();
      return;
    }
    const { appStart, appStop, serverId } = item.dataset;
    closeMenu({ refocus: !!(appStart || appStop) });
    if (appStart || appStop) await changeApp(appStart || appStop, appStop ? 'stop' : 'start', serverId || undefined);
  });
  return menu;
}

function chipFor(runId) {
  return [...document.querySelectorAll('#links [data-servers-menu]')].find(chip => chip.dataset.serversMenu === runId) || null;
}

function closeMenu({ refocus = false } = {}) {
  if (!menu || menuRun === null) return;
  const chip = chipFor(menuRun);
  menuRun = null;
  menuAnchor = null;
  hideContextMenu(menu);
  chip?.setAttribute('aria-expanded', 'false');
  if (refocus) chip?.focus();
}

function openMenu(chip) {
  const runId = chip.dataset.serversMenu;
  const data = latest.get(runId);
  if (!data) return;
  const html = menuRows(runId, data);
  ensureMenu().innerHTML = html;
  menu.dataset.html = html;
  menuRun = runId;
  menuAnchor = chip;
  const box = chip.getBoundingClientRect();
  placeContextMenu(menu, chip, box.left, box.bottom + 6);
  chip.setAttribute('aria-expanded', 'true');
}

// The header was drawn again while the menu was open: draw its rows from the
// run's new state, keeping the focused row.
function redrawMenu() {
  if (!menu || menuRun === null) return;
  const data = latest.get(menuRun);
  if (!data) return closeMenu();
  const html = menuRows(menuRun, data);
  if (menu.dataset.html === html) return;
  const focused = menu.contains(document.activeElement) ? document.activeElement : null;
  menu.innerHTML = html;
  menu.dataset.html = html;
  if (focused) {
    const items = [...menu.querySelectorAll('[role="menuitem"]')];
    const same = items.find(item => item.outerHTML === focused.outerHTML);
    if (!same) return closeMenu({ refocus: true });
    same.focus();
  }
  const chip = chipFor(menuRun);
  if (chip && chip !== menuAnchor) {
    menuAnchor = chip;
    chip.setAttribute('aria-expanded', 'true');
  }
}

async function changeApp(id, action, serverId) {
  if (pending.has(id)) return;
  pending.set(id, { action, serverId, state: 'requested' });
  announce(action === 'stop' ? 'Stopping the app…' : 'Starting the app…');
  try {
    await refresh({ force: true });
    const result = await requestWorktreeApp(id, action, serverId);
    if (!result.ok) toast(result.error);
  } finally {
    pending.delete(id);
    await refresh({ force: true });
  }
}

// Registered before the menu's own outside-press listener, so it sees the
// menu still open.
document.addEventListener('pointerdown', event => {
  const chip = event.target.closest?.('#links [data-servers-menu]');
  pressedOpenChip = chip && chip.dataset.serversMenu === menuRun ? menuRun : null;
}, true);

document.addEventListener('pointercancel', () => { pressedOpenChip = null; }, true);
document.addEventListener('keydown', () => { pressedOpenChip = null; }, true);

document.addEventListener('click', event => {
  const chip = event.target.closest?.('#links [data-servers-menu]');
  if (!chip) return;
  const runId = chip.dataset.serversMenu;
  if (event.detail !== 0 && pressedOpenChip === runId) {
    pressedOpenChip = null;
    return;
  }
  pressedOpenChip = null;
  if (menuRun === runId) return closeMenu({ refocus: true });
  openMenu(chip);
});

// A route away from the run takes its header, and so the menu, with it.
window.addEventListener('hashchange', () => closeMenu());
