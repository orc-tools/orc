// Server logs: every dev server Orc knows about on the left, grouped by
// project, and the picked one's output on the right, following new lines as
// they arrive. A server's logs come from /api/servers; the text from
// /api/servers/log, which takes only the source's id.
import { $, announce, copyWithToast, esc, showMainView } from './core.js';
import { revealInFinder, revealInFileManagerLabel } from './finder.js';

const LIST_POLL_MS = 5000;
const LOG_POLL_MS = 1000;
// The pane keeps at most this many lines while it follows; older ones drop
// off the top. A reader scrolled up keeps everything until they come back.
const KEEP_LINES = 5000;
const BOTTOM_SLACK = 24;

// BEGIN TESTABLE: server log sources
const STATE_WORDS = { running: 'Running', failed: 'Failed to start', stopped: 'Stopped' };
// orc-devd's process names, as people call them. The main MCP server's one
// process is `http`.
const PROCESS_NAMES = { web: 'rails', mcp: 'MCP', http: 'MCP', hmr: 'hot reload' };
const processName = label => PROCESS_NAMES[label] || label;

// The old dashboard's hidden projects still have reachable logs.
export function serverLogSources(snapshot) {
  const sources = [];
  for (const project of snapshot?.projects || []) {
    const { main } = project;
    const mainLogs = Array.isArray(main?.logs) ? main.logs : [];
    for (const log of mainLogs) {
      const own = log.id.startsWith('main:');
      const state = own ? (main.server ? 'running' : main.error ? 'failed' : 'stopped') : log.state;
      sources.push({
        id: log.id, group: project.name, runId: null, state,
        title: own ? 'Main checkout' : `Main ${processName(log.label)}`,
        sub: own ? (main.branch || '') : (main.branch ? `${main.branch} · Rails helpers` : 'Rails helpers'),
        port: own ? main.server?.port ?? null : null,
      });
    }
    for (const row of project.worktrees || []) {
      const logs = Array.isArray(row.logs) ? row.logs : [];
      const name = row.run?.title || row.branch;
      for (const log of logs) {
        const own = log.id.startsWith('run:');
        const state = own ? (row.server ? 'running' : row.controls?.error ? 'failed' : 'stopped') : log.state;
        sources.push({
          id: log.id, group: project.name, runId: row.run?.id || null, state,
          title: own ? name : `${name} · ${processName(log.label)}`,
          sub: row.branch || '',
          port: own ? row.server?.port ?? null : null,
        });
      }
    }
  }
  return sources;
}

// The source a route names: `run/<run id>` is that run's first log, a
// running one first; anything else is a source id. With none, or one that is
// gone, the first running server, else the first.
export function pickSource(sources, wanted) {
  const firstOf = list => list.find(source => source.state === 'running') || list[0] || null;
  if (wanted?.startsWith('run/')) {
    const runId = wanted.slice(4);
    const mine = sources.filter(source => source.runId === runId);
    if (mine.length) return firstOf(mine);
  } else if (wanted) {
    const exact = sources.find(source => source.id === wanted);
    if (exact) return exact;
  }
  return firstOf(sources);
}

export function logsSummary(sources) {
  const running = sources.filter(source => source.state === 'running').length;
  const failed = sources.filter(source => source.state === 'failed').length;
  // With no logs the page's empty card says so, and the line under the heading stays blank.
  if (!sources.length) return '';
  return [`${running} running`, failed ? `${failed} failed` : '', 'live'].filter(Boolean).join(' · ');
}
// END TESTABLE: server log sources

const serverLogsHref = id => `#servers/logs/${encodeURIComponent(id)}`;

let active = false;
// True once the first snapshot has arrived, so the page does not call
// itself empty while it is still loading.
let loaded = false;
let sources = [];
let wanted = null;
let current = null;
let offset = null;
let lineCount = 0;
let pausedAt = 0;
let following = true;
let query = '';
let listTimer = 0;
let logTimer = 0;
let listRequest = null;
// Bumped whenever the pane changes source, so a read that answers late for
// the previous one is dropped.
let readToken = 0;

function dotFor(state) {
  const tone = state === 'running' ? 'green' : state === 'failed' ? 'red' : 'muted';
  return `<orc-status-dot tone="${tone}"></orc-status-dot>`;
}

function sourceRow(source) {
  const picked = source.id === current?.id;
  const port = source.port ? `<span class="server-logs-port">:${esc(String(source.port))}</span>` : '<span class="server-logs-port"></span>';
  const sub = source.state === 'running' ? source.sub : [STATE_WORDS[source.state], source.sub].filter(Boolean).join(' · ');
  return `<a class="server-logs-source" href="${esc(serverLogsHref(source.id))}" data-source="${esc(source.id)}"${picked ? ' aria-current="true"' : ''}>
    ${dotFor(source.state)}<span class="server-logs-name" title="${esc(source.title)}">${esc(source.title)}</span>${port}
    <span class="server-logs-sub" data-state="${esc(source.state)}">${esc(sub)}</span></a>`;
}

function renderList() {
  const list = $('server-logs-list');
  if (!list) return;
  const shown = query ? sources.filter(source =>
    `${source.group} ${source.title} ${source.sub} ${source.port || ''}`.toLowerCase().includes(query)) : sources;
  const groups = new Map();
  for (const source of shown) {
    if (!groups.has(source.group)) groups.set(source.group, []);
    groups.get(source.group).push(source);
  }
  list.innerHTML = groups.size
    ? [...groups].map(([group, rows]) => `<div class="server-logs-group" role="group" aria-label="${esc(group)}">
        <div class="server-logs-group-name">${esc(group)}</div>${rows.map(sourceRow).join('')}</div>`).join('')
    : sources.length ? '<p class="server-logs-empty">No server matches.</p>' : '';
  $('server-logs-summary').textContent = logsSummary(sources);
  // No server has written a log yet: one card in place of the two empty panes and the search.
  const none = loaded && !sources.length;
  $('server-logs-none').hidden = !none;
  showPanes(!none);
}

function showPanes(shown) {
  $('server-logs-grid').hidden = !shown;
  $('server-logs-search').closest('.servers-search').hidden = !shown;
}

function paneHead() {
  const head = $('server-logs-head');
  if (!head) return;
  if (!current) {
    head.hidden = true;
    return;
  }
  head.hidden = false;
  $('server-logs-title').textContent = current.title;
  const kind = current.id.startsWith('devd:') ? `${current.title.split(' · ').pop()} · Rails helpers` : 'dev server';
  $('server-logs-meta').textContent = [kind, current.port ? `localhost:${current.port}` : STATE_WORDS[current.state]]
    .filter(Boolean).join(' · ');
}

function setStatus() {
  const status = $('server-logs-status');
  if (!status) return;
  const footer = status.parentElement;
  footer.hidden = !current || !!$('server-logs-text').dataset.message;
  if (footer.hidden) return;
  footer.querySelector('orc-status-dot').setAttribute('tone', following && current.state === 'running' ? 'green' : 'muted');
  $('server-logs-latest').hidden = following || offset === null;
  const lines = `${lineCount.toLocaleString()} line${lineCount === 1 ? '' : 's'}`;
  const added = lineCount - pausedAt;
  const words = offset === null ? 'Reading…'
    : following ? `Following new output · ${lines}`
    : added ? `Paused · ${added.toLocaleString()} new line${added === 1 ? '' : 's'} · ${lineCount.toLocaleString()} total`
    : `Paused while you read · ${lines}`;
  if (status.textContent !== words) status.textContent = words;
}

const atBottom = pre => pre.scrollHeight - pre.scrollTop - pre.clientHeight <= BOTTOM_SLACK;

function setFollowing(on) {
  if (following && !on) pausedAt = lineCount;
  following = on;
  const toggle = $('server-logs-follow');
  if (toggle && toggle.checked !== on) toggle.checked = on;
  setStatus();
  if (on) $('server-logs-text').scrollTop = $('server-logs-text').scrollHeight;
}

function countLines(text) {
  let count = text && !text.endsWith('\n') ? 1 : 0;
  for (let index = text.indexOf('\n'); index !== -1; index = text.indexOf('\n', index + 1)) count++;
  return count;
}

// New text goes on the end; the rest of the pane is left alone, so a reader
// scrolled up keeps their place (WebKit has no scroll anchoring).
function showText(text, reset) {
  const pre = $('server-logs-text');
  if (reset) {
    pre.textContent = text;
    lineCount = countLines(text);
    pausedAt = lineCount;
  } else if (text) {
    // A line split across polls already counted when its first part arrived.
    if (pre.lastChild && !pre.lastChild.data.endsWith('\n')) lineCount--;
    pre.append(text);
    lineCount += countLines(text);
  }
  if (following && lineCount > KEEP_LINES) {
    const all = pre.textContent.split('\n');
    pre.textContent = all.slice(lineCount - KEEP_LINES).join('\n');
    lineCount = KEEP_LINES;
  }
  if (!pre.textContent) pre.dataset.empty = 'true'; else delete pre.dataset.empty;
  if (following) pre.scrollTop = pre.scrollHeight;
  setStatus();
}

async function readLog() {
  clearTimeout(logTimer);
  if (!active || !current || document.hidden) return;
  const token = readToken;
  const source = current.id;
  const params = new URLSearchParams({ source });
  if (offset !== null) params.set('offset', String(offset));
  try {
    const response = await fetch(`/api/servers/log?${params}`, { cache: 'no-store' });
    const body = await response.json().catch(() => ({}));
    if (token !== readToken) return;
    if (!response.ok) {
      $('server-logs-text').textContent = '';
      $('server-logs-text').dataset.empty = 'true';
      $('server-logs-text').dataset.message = body.error || 'Could not read this log.';
      offset = null;
      setStatus();
    } else {
      delete $('server-logs-text').dataset.message;
      offset = body.offset;
      showText(body.text, body.reset);
      $('server-logs-reveal').dataset.path = body.path || '';
    }
  } catch {
    if (token !== readToken) return;
  }
  if (active && token === readToken) logTimer = setTimeout(readLog, LOG_POLL_MS);
}

function pick(source) {
  const changed = source?.id !== current?.id;
  current = source;
  if (source) {
    const hash = serverLogsHref(source.id);
    if (location.hash !== hash) history.replaceState(history.state, '', hash);
  }
  renderList();
  paneHead();
  if (!changed) return;
  readToken++;
  offset = null;
  lineCount = 0;
  const pre = $('server-logs-text');
  pre.textContent = '';
  delete pre.dataset.message;
  pre.dataset.empty = 'true';
  setFollowing(true);
  if (source) readLog();
  else setStatus();
}

async function refreshList() {
  clearTimeout(listTimer);
  if (!active || document.hidden) return;
  listRequest?.abort();
  const request = new AbortController();
  listRequest = request;
  try {
    const response = await fetch('/api/servers', { signal: request.signal, cache: 'no-store' });
    if (!response.ok) throw new Error('Servers request failed');
    const snapshot = await response.json();
    if (listRequest !== request || !active) return;
    sources = serverLogSources(snapshot);
    loaded = true;
    const kept = current && sources.find(source => source.id === current.id);
    pick(kept || pickSource(sources, wanted));
    $('server-logs-error').textContent = '';
  } catch (error) {
    if (listRequest === request && error.name !== 'AbortError') {
      $('server-logs-error').textContent = loaded ? 'Could not refresh the servers. The list is from the last update.'
        : 'Could not load the servers. Orc keeps trying.';
      // Two empty panes and a search would read as servers with nothing to say.
      if (!loaded) showPanes(false);
    }
  } finally {
    if (listRequest === request) {
      listRequest = null;
      if (active) listTimer = setTimeout(refreshList, LIST_POLL_MS);
    }
  }
}

function build(view) {
  const section = document.createElement('div');
  section.id = 'server-logs';
  section.innerHTML = `<header class="servers-header"><div>
      <h2 id="server-logs-heading" tabindex="-1">Server logs</h2><p id="server-logs-summary" class="servers-note"></p></div>
    <label class="servers-search"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg><input id="server-logs-search" type="search" placeholder="Search servers…" aria-label="Search servers" autocomplete="off" spellcheck="false"></label></header>
    <p id="server-logs-error" class="servers-note" role="status"></p>
    <section id="server-logs-none" aria-labelledby="server-logs-none-title" hidden>
      <h3 id="server-logs-none-title">No server logs yet</h3>
      <p>Start a dev server from a run or <a href="#settings/projects">project settings</a>. Orc keeps its output here so you can still read it after it stops.</p>
    </section>
    <div id="server-logs-grid" class="server-logs-grid">
      <nav id="server-logs-list" class="server-logs-list" aria-label="Servers with logs"></nav>
      <section class="server-logs-pane" aria-labelledby="server-logs-title">
        <div id="server-logs-head" class="server-logs-head" hidden><div class="server-logs-head-text"><h3 id="server-logs-title"></h3><p id="server-logs-meta"></p></div>
          <div class="server-logs-tools"><orc-switch id="server-logs-follow" label="Follow" checked></orc-switch>
            <button type="button" id="server-logs-copy" class="settings-btn-inline">Copy</button>
            <button type="button" id="server-logs-reveal" class="settings-btn-inline">${esc(revealInFileManagerLabel())}</button></div></div>
        <pre id="server-logs-text" class="server-logs-text" tabindex="0" aria-label="Server output" data-empty="true"></pre>
        <div class="server-logs-status" hidden>
          <orc-status-dot tone="muted"></orc-status-dot><span id="server-logs-status" role="status"></span>
          <button type="button" id="server-logs-latest" class="settings-btn-inline" hidden>Jump to latest</button>
        </div>
      </section></div>`;
  view.append(section);
  $('server-logs-list').addEventListener('click', event => {
    const link = event.target.closest('[data-source]');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.button) return;
    event.preventDefault();
    const source = sources.find(item => item.id === link.dataset.source);
    if (source) {
      wanted = source.id;
      pick(source);
    }
  });
  $('server-logs-search').addEventListener('input', event => {
    query = event.target.value.trim().toLowerCase();
    renderList();
  });
  $('server-logs-follow').addEventListener('change', event => {
    setFollowing(!!event.detail?.checked);
  });
  $('server-logs-latest').addEventListener('click', () => {
    setFollowing(true);
    $('server-logs-text').focus({ preventScroll: true });
  });
  $('server-logs-text').addEventListener('scroll', event => {
    const bottom = atBottom(event.target);
    if (following && !bottom) setFollowing(false);
    else if (!following && bottom) setFollowing(true);
  }, { passive: true });
  $('server-logs-copy').addEventListener('click', () => {
    copyWithToast($('server-logs-text').textContent, 'Copied the log', `${lineCount.toLocaleString()} lines`);
  });
  $('server-logs-reveal').addEventListener('click', event => {
    const path = event.currentTarget.dataset.path;
    if (path) revealInFinder(path);
  });
}

export function showServerLogs(hash) {
  showMainView('servers-view');
  const view = $('servers-view');
  if (!$('server-logs')) build(view);
  // A source id, `run/<run id>`, or nothing.
  const rest = hash.slice('servers/logs/'.length);
  try {
    wanted = rest ? decodeURIComponent(rest) : null;
  } catch {
    wanted = null;
  }
  const first = !active;
  active = true;
  if (sources.length) {
    const target = pickSource(sources, wanted);
    if (target?.id !== current?.id) pick(target);
  }
  if (first) {
    $('server-logs-heading').focus();
    announce('Server logs');
    refreshList();
  }
}

export function hideServerLogs() {
  if (!active) return;
  active = false;
  clearTimeout(listTimer);
  clearTimeout(logTimer);
  listRequest?.abort();
  listRequest = null;
  $('servers-view').hidden = true;
  // A server started since this visit won't be in the old list. Let the
  // fresh snapshot resolve the next link before falling back to another log.
  sources = [];
  loaded = false;
  query = $('server-logs-search').value = '';
  pick(null);
}

window.addEventListener('pagehide', hideServerLogs);
window.addEventListener('pageshow', event => {
  if (event.persisted && location.hash.startsWith('#servers/logs')) showServerLogs(location.hash.slice(1));
});
document.addEventListener('visibilitychange', () => {
  if (!active) return;
  clearTimeout(listTimer);
  clearTimeout(logTimer);
  if (!document.hidden) {
    refreshList();
    readLog();
  }
});
