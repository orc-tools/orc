// The Postgres screen (#postgres). Its first tab, Connections, is quick start:
// the databases Orc found on this Mac (backend discovery.py), grouped by
// where they were found, and a connection string to paste for anything
// else. Opening one saves it as a tab of its own, tagged Local, Staging or
// Production. A connection's tab lists its tables on the left, and shows a
// table's rows, its structure, or SQL to run on the right.
//
// The first visit shows quick start. Later visits reopen the connection
// opened last. Everything the screen shows comes from /api/postgres, which
// answers only Orc on this Mac.
import { $, esc } from '/js/core.js';
import { toast } from '/js/toast.js';
import {
  DATABASE_ICON, HASH, KINDS, address, cellText, count, highlightSql, isNumeric, kindLabel, resultSummary, routeOf,
  toCsv,
} from './shared.js';
import { secretStoreName } from '/js/platform.js';
import { SUBMIT_KEY, SUBMIT_KEY_NAME } from '/js/shortcuts.js';

const API = '/api/postgres';
const SIBLING_VIEWS = [
  'empty', 'head', 'tabs', 'version-banner', 'content', 'settings-view', 'changelog-view', 'new-view',
  'stats-view', 'gallery-view', 'servers-view', 'bots-view', 'welcome-view', 'run-times',
];
const GROUP_ORDER = ['plugin', 'local', 'project'];
const STATUS = {
  ready: ['Ready', 'ok'], 'needs-password': ['Needs a password', 'warn'], 'not-tested': ['Not tested', ''],
  failed: ['Could not connect', 'bad'],
};

let section = null;
let lifetime = null;
let active = false;
let state = { connections: [], recent: {}, last: '', started: false };
let loaded = false;
let found = null;
let scanning = false;
let scanError = '';
let foundNotes = {};
let pasteNote = null;
const opened = new Set();
const FOLDED_ROWS = 6;
let current = 'home';
const views = new Map();

// ---------- requests ----------

async function api(path, body) {
  const options = body === undefined ? { cache: 'no-store' }
    : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
  let response;
  try {
    response = await fetch(API + path, { ...options, signal: lifetime });
  } catch (error) {
    if (lifetime?.aborted) throw error;
    return { ok: false, data: { error: 'Orc did not answer. Check that it is still running, then try again.' } };
  }
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, data };
}

function takeState(data) {
  if (Array.isArray(data?.connections)) {
    state = { connections: data.connections, recent: data.recent || {}, last: data.last || '', started: !!data.started };
  }
}

const connectionOf = id => state.connections.find(item => item.id === id);

function viewOf(id) {
  if (!views.has(id)) {
    views.set(id, {
      tables: null, tablesError: '', filter: '', table: null, tab: 'rows', rows: null, rowsError: '', where: '',
      order: null, descending: false, page: 0, structure: null, structureError: '', sql: '', result: null,
      sqlError: null, running: false, confirm: false, status: null, loading: false,
    });
  }
  return views.get(id);
}

// ---------- shell ----------

function shellHtml() {
  return `<header class="pg-head">
      <h1 id="postgres-title" tabindex="-1">Postgres</h1>
      <p>Browse a database and run SQL.</p>
    </header>
    <nav class="pg-tabs" aria-label="Connections"></nav>
    <div class="pg-body"></div>
    <dialog class="pg-dialog" id="pg-editor" aria-labelledby="pg-editor-title"></dialog>`;
}

function paint() {
  if (!section) return;
  paintTabs();
  const body = section.querySelector('.pg-body');
  if (current === 'home') {
    body.innerHTML = homeHtml();
  } else {
    const connection = connectionOf(current);
    body.innerHTML = connection ? connectionHtml(connection) : '';
    paintGrid();
  }
}

function paintTabs() {
  const tabs = state.connections.map(item => `<button type="button" class="pg-tab" role="tab" data-pg-open="${esc(item.id)}"
      aria-selected="${current === item.id}">${esc(item.name)} <span class="pg-tag ${item.kind === 'production' ? 'warn' : ''}">${esc(kindLabel(item.kind))}</span></button>`);
  section.querySelector('.pg-tabs').innerHTML = `<div class="pg-tablist" role="tablist">
      <button type="button" class="pg-tab" role="tab" data-pg-open="home" aria-selected="${current === 'home'}">Connections</button>
      ${tabs.join('')}
    </div>
    <orc-button size="compact" variant="ghost" data-pg="new">New connection</orc-button>`;
}

// ---------- quick start ----------

function foundRowHtml(entry, index) {
  const note = foundNotes[entry.id];
  const status = note?.status || entry.status;
  const [label, tone] = STATUS[status] || STATUS['not-tested'];
  const message = note?.message ?? entry.message;
  let action;
  if (status === 'needs-password') action = `<orc-button size="compact" variant="ghost" data-pg="found-password" data-id="${esc(entry.id)}">Add password</orc-button>`;
  else if (status === 'not-tested' || status === 'failed') action = `<orc-button size="compact" variant="ghost" data-pg="found-test" data-id="${esc(entry.id)}"${note?.busy ? ' disabled' : ''}>${status === 'failed' ? 'Try again' : 'Test'}</orc-button>`;
  else action = `<orc-button size="compact" variant="${index === 0 ? 'primary' : 'ghost'}" data-pg="found-open" data-id="${esc(entry.id)}">Open</orc-button>`;
  return `<li>
      ${DATABASE_ICON}
      <span class="pg-what"><span class="pg-name">${esc(entry.name)}</span>
        <span class="pg-where">${esc(entry.address)}${entry.detail ? ` · ${esc(entry.detail)}` : ''}</span>
        ${message && status !== 'ready' ? `<span class="pg-why">${esc(message)}</span>` : ''}</span>
      <span class="pg-tag ${tone}">${esc(label)}</span>
      ${action}
    </li>`;
}

function foundHtml() {
  if (scanning && !found) return '<p class="pg-lead" role="status">Looking for databases on this computer…</p>';
  if (scanError) return `<p class="pg-error" role="alert">${esc(scanError)}</p>`;
  if (!found) return '';
  const groups = [];
  for (const kind of GROUP_ORDER) {
    const entries = found.filter(entry => entry.group === kind);
    const labels = [...new Set(entries.map(entry => entry.groupLabel))];
    for (const label of labels) {
      const rows = entries.filter(entry => entry.groupLabel === label);
      const source = rows[0].groupSource ? ` <span>${esc(rows[0].groupSource)}</span>` : '';
      const key = `${kind}:${label}`;
      const shown = opened.has(key) ? rows : rows.slice(0, FOLDED_ROWS);
      const more = rows.length - shown.length
        ? `<li class="pg-more"><orc-button size="compact" variant="ghost" data-pg="more" data-group="${esc(key)}">Show ${count(rows.length - shown.length)} more</orc-button></li>` : '';
      groups.push(`<h3>${esc(label)}${source}</h3><ul class="pg-found">${shown.map((entry, index) =>
        foundRowHtml(entry, groups.length === 0 && index === 0 ? 0 : 1)).join('')}${more}</ul>`);
    }
  }
  if (!groups.length) {
    return `<div class="pg-nothing">Orc found no Postgres here: no server answering on this computer, no Docker container
      running Postgres, and no <code>DATABASE_URL</code> in your projects' <code>.env</code> files. Paste a connection string below.</div>`;
  }
  return groups.join('');
}

function homeHtml() {
  const total = found ? found.length : 0;
  const lead = found
    ? `Orc looked on this computer and found ${total === 1 ? '1 database' : `${count(total)} databases`}. Nothing is saved until you open one.`
    : 'Orc looks on this computer for Postgres servers, Docker containers and the databases your projects name.';
  return `<div class="pg-home"><div class="pg-qs">
      <div class="pg-qs-top">
        <div><h2>Pick a database to start</h2><p class="pg-lead">${esc(lead)}</p></div>
        <orc-button size="compact" variant="ghost" data-pg="scan"${scanning ? ' disabled' : ''}>Scan again</orc-button>
      </div>
      ${foundHtml()}
      <h3>Somewhere else</h3>
      <div class="pg-paste">
        <input type="text" class="pg-field pg-mono" id="pg-paste" placeholder="postgres://user@host:5432/database"
          aria-label="Connection string" autocomplete="off" spellcheck="false">
        <orc-button size="compact" variant="ghost" data-pg="paste-test">Test</orc-button>
        <orc-button size="compact" variant="ghost" data-pg="paste-save">Save</orc-button>
      </div>
      ${pasteNote ? `<p class="${pasteNote.ok ? 'pg-ok' : 'pg-error'}" role="status">${esc(pasteNote.text)}</p>` : ''}
      <p class="pg-hint">Paste a connection string, or <button type="button" class="pg-link" data-pg="new">fill in the fields</button>. Orc keeps passwords in the ${secretStoreName()}.</p>
    </div></div>`;
}

async function scan() {
  if (scanning) return;
  scanning = true;
  scanError = '';
  if (current === 'home') paint();
  const { ok, data } = await api('/scan', {});
  scanning = false;
  foundNotes = {};
  if (ok) found = data.found || [];
  else scanError = data.error || 'Orc could not look for databases.';
  if (current === 'home') paint();
}

async function testFound(id) {
  foundNotes[id] = { ...foundNotes[id], busy: true };
  paint();
  const { data } = await api('/found/test', { id });
  foundNotes[id] = data.ok
    ? { status: 'ready', message: '' }
    : { status: data.needsPassword ? 'needs-password' : 'failed', message: data.error || 'Could not connect.' };
  paint();
}

async function openFound(id, password) {
  const { ok, data } = await api('/found/open', password ? { id, password } : { id });
  if (!ok) return data;
  takeState(data);
  openConnection(data.connection.id);
  return null;
}

// ---------- a connection ----------

function statusHtml(connection, view) {
  const status = view.status;
  let lamp = 'pending';
  let words = 'Connecting…';
  if (status?.ok) {
    lamp = 'ok';
    words = 'Connected';
  } else if (status) {
    lamp = 'bad';
    words = status.needsPassword ? 'Needs a password' : 'Could not connect';
  }
  const meta = status?.ok ? `PostgreSQL ${esc(status.serverVersion)} · ${status.ms} ms` : esc(status?.error || '');
  return `<div class="pg-bar">
      <span class="pg-state"><span class="pg-dot ${lamp}"></span>${words}</span>
      <span class="pg-addr pg-mono">${esc(address(connection))}/${esc(connection.database)}</span>
      <span class="pg-meta">${meta}</span>
      <span class="pg-right">
        ${status && !status.ok && status.needsPassword ? '<orc-button size="compact" variant="primary" data-pg="edit">Enter password</orc-button>' : ''}
        <orc-button size="compact" variant="ghost" data-pg="test-connection">Test</orc-button>
        <orc-button size="compact" variant="ghost" data-pg="edit">Edit connection</orc-button>
      </span>
    </div>`;
}

function sideHtml(connection, view) {
  let list = '';
  if (view.tablesError) list = `<p class="pg-error pg-side-note">${esc(view.tablesError)}</p>`;
  else if (!view.tables) list = '<p class="pg-lead pg-side-note">Reading tables…</p>';
  else {
    const needle = view.filter.trim().toLowerCase();
    const shown = view.tables.filter(table => !needle || table.name.toLowerCase().includes(needle));
    const schemas = [...new Set(view.tables.map(table => table.schema))];
    for (const schema of schemas) {
      const all = view.tables.filter(table => table.schema === schema);
      const tables = shown.filter(table => table.schema === schema);
      if (!tables.length) continue;
      list += `<h2>${esc(schema)} <span>${all.length === 1 ? '1 table' : `${count(all.length)} tables`} · rows are estimates</span></h2>
        <ul>${tables.map(table => {
          const picked = view.table && view.table.schema === table.schema && view.table.name === table.name;
          return `<li><button type="button" class="pg-table pg-mono" data-pg="table" data-schema="${esc(table.schema)}" data-name="${esc(table.name)}"
            aria-current="${picked}"><span>${esc(table.name)}</span><span class="pg-n">${table.kind === 'table' ? count(table.estimate) : esc(table.kind)}</span></button></li>`;
        }).join('')}</ul>`;
    }
    if (!view.tables.length) list = '<p class="pg-lead pg-side-note">This database has no tables yet.</p>';
    else if (!list) list = '<p class="pg-lead pg-side-note">No table matches.</p>';
  }
  const recent = state.recent[connection.id] || [];
  const recentHtml = recent.length ? `<h2>Recent queries</h2><ul>${recent.slice(0, 8).map((sql, index) =>
    `<li><button type="button" class="pg-recent pg-mono" data-pg="recent" data-index="${index}" title="${esc(sql)}">${esc(sql.replace(/\s+/g, ' '))}</button></li>`).join('')}</ul>` : '';
  return `<div class="pg-side" role="complementary" aria-label="Tables">
      <input type="search" class="pg-field" id="pg-table-filter" placeholder="Filter tables" aria-label="Filter tables" value="${esc(view.filter)}" autocomplete="off" spellcheck="false">
      <div class="pg-side-list">${list}</div>
      ${recentHtml}
    </div>`;
}

function subTabsHtml(view) {
  const tabs = [['rows', 'Rows'], ['structure', 'Structure'], ['sql', 'SQL']];
  return `<div class="pg-sub" role="tablist">
      ${view.table ? `<span class="pg-sub-name pg-mono">${esc(view.table.name)}</span>` : ''}
      ${tabs.map(([id, label]) => `<button type="button" class="pg-tab" role="tab" data-pg="tab" data-tab="${id}" aria-selected="${view.tab === id}"
        ${id !== 'sql' && !view.table ? 'disabled' : ''}>${label}</button>`).join('')}
    </div>`;
}

function gridHtml(columns, rows, { sortable = false, view = null } = {}) {
  const head = columns.map(column => {
    const numeric = isNumeric(column.type) ? ' pg-num' : '';
    const sorted = sortable && view.rows?.sortedBy?.length === 1 && view.rows.sortedBy[0] === column.name;
    const arrow = sorted ? (view.descending ? ' ↓' : ' ↑') : '';
    const name = sortable
      ? `<button type="button" class="pg-sort" data-pg="sort" data-column="${esc(column.name)}"${sorted ? ` aria-sort="${view.descending ? 'descending' : 'ascending'}"` : ''}>${esc(column.name)}${arrow}</button>`
      : esc(column.name);
    return `<th class="${numeric.trim()}" scope="col">${name}<small>${esc(column.type || '')}</small></th>`;
  }).join('');
  const numeric = columns.map(column => isNumeric(column.type));
  const body = rows.map(row => `<tr>${row.map((value, index) => {
    const text = cellText(value);
    if (text === null) return '<td class="pg-null">NULL</td>';
    const full = String(value);
    const title = full.length > 60 || text !== full ? ` title="${esc(full.slice(0, 2000))}"` : '';
    return `<td class="${numeric[index] ? 'pg-num' : ''}"${title}>${esc(text)}</td>`;
  }).join('')}</tr>`).join('');
  return `<div class="pg-grid-wrap"><table class="pg-grid"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

function rowsHtml(view) {
  const rows = view.rows;
  const sorted = rows?.sortedBy?.length ? `Sorted by ${rows.sortedBy.join(', ')}${view.descending ? ', descending' : ''}` : 'Not sorted';
  let main = '<p class="pg-lead pg-pad">Reading rows…</p>';
  if (view.rowsError) main = `<p class="pg-error pg-pad" role="alert">${esc(view.rowsError)}</p>`;
  else if (rows && !rows.rows.length) main = `<p class="pg-lead pg-pad">${view.where ? 'No row matches that filter.' : 'This table has no rows.'}</p>`;
  else if (rows) main = '<div class="pg-grid-slot"></div>';
  let foot = '';
  if (rows) {
    const first = rows.page * rows.pageRows + 1;
    const last = rows.page * rows.pageRows + rows.rows.length;
    const total = rows.estimate !== null && !view.where ? ` of about ${count(Math.max(rows.estimate, last))}` : '';
    foot = `<div class="pg-foot">
        <span>${rows.rows.length ? `Rows ${count(first)} to ${count(last)}${total}` : ''}</span>
        <span class="pg-right">
          <orc-button size="compact" variant="ghost" data-pg="page" data-step="-1"${rows.page === 0 ? ' disabled' : ''}>Previous</orc-button>
          <orc-button size="compact" variant="ghost" data-pg="page" data-step="1"${rows.more ? '' : ' disabled'}>Next</orc-button>
        </span>
      </div>`;
  }
  return `<div class="pg-rowbar">
      <input type="text" class="pg-field pg-mono" id="pg-where" placeholder="Filter rows, such as plan = 'enterprise'"
        aria-label="Filter rows with a SQL condition" value="${esc(view.where)}" autocomplete="off" spellcheck="false">
      <span class="pg-count">${esc(sorted)}</span>
    </div>
    <div class="pg-main-scroll">${main}</div>
    ${foot}`;
}

function structureHtml(view) {
  const data = view.structure;
  if (view.structureError) return `<p class="pg-error pg-pad" role="alert">${esc(view.structureError)}</p>`;
  if (!data) return '<p class="pg-lead pg-pad">Reading structure…</p>';
  const columns = data.columns.map(column => [
    column.name, column.type, column.nullable ? 'yes' : 'no', column.default ?? '', column.primaryKey ? 'primary key' : '',
  ]);
  const list = (title, items) => `<h3>${title}</h3>${items.length
    ? `<ul class="pg-defs">${items.map(item => `<li><span class="pg-mono pg-def-name">${esc(item.name)}</span><code>${esc(item.definition)}</code></li>`).join('')}</ul>`
    : `<p class="pg-lead">None.</p>`}`;
  const grid = gridHtml(['column', 'type', 'nullable', 'default', 'key'].map(name => ({ name, type: '' })), columns);
  return `<div class="pg-main-scroll">${grid}<div class="pg-pad">${list('Indexes', data.indexes)}${list('Constraints', data.constraints)}</div></div>`;
}

function sqlHtml(connection, view) {
  const result = view.result;
  let status = '';
  if (view.running) status = '<span class="pg-meta" role="status">Running…</span>';
  else if (view.sqlError) status = '<span class="pg-tag bad">Failed</span>';
  else if (result) status = `<span class="pg-tag ok">${result.columns.length ? 'Returned' : 'Done'}</span><span class="pg-meta">${esc(resultSummary(result))} · ${view.ms} ms${view.inTransaction ? ' · transaction open' : ''}</span>`;
  const confirm = view.confirm ? `<div class="pg-confirm" role="alert">
      <p><strong>${esc(connection.name)} is marked Production.</strong> This statement may change data there. Run it anyway?</p>
      <orc-button size="compact" variant="red" data-pg="confirm-run">Run on Production</orc-button>
      <orc-button size="compact" variant="ghost" data-pg="confirm-cancel">Cancel</orc-button>
    </div>` : '';
  let output = '';
  if (view.sqlError) {
    const extra = [view.sqlError.detail, view.sqlError.hint && `Hint: ${view.sqlError.hint}`].filter(Boolean);
    output = `<div class="pg-pad"><p class="pg-error" role="alert">${esc(view.sqlError.error)}</p>${extra.map(line => `<p class="pg-lead">${esc(line)}</p>`).join('')}</div>`;
  } else if (result?.columns.length) {
    output = '<div class="pg-grid-slot"></div>';
    if (result.truncated) output += `<p class="pg-lead pg-pad">Orc shows the first ${count(result.limit)} rows. Add a limit to see others.</p>`;
  } else if (result) {
    output = `<p class="pg-lead pg-pad">${esc(result.command || 'Done')}</p>`;
  }
  const where = connection.kind === 'production'
    ? `Runs against ${esc(connection.name)}, marked Production: Orc asks before a statement that changes data.`
    : `Runs against ${esc(connection.name)}. A connection marked Production asks before a statement that changes data.`;
  return `<div class="pg-editor">
      <pre class="pg-editor-paint pg-mono" aria-hidden="true">${highlightSql(view.sql)}</pre>
      <textarea class="pg-editor-input pg-mono" id="pg-sql" aria-label="SQL to run" spellcheck="false" autocomplete="off"
        placeholder="select * from …">${esc(view.sql)}</textarea>
    </div>
    <div class="pg-runbar">
      ${view.running
        ? '<orc-button size="compact" variant="ghost" data-pg="stop">Stop</orc-button>'
        : '<orc-button size="compact" variant="primary" data-pg="run">Run</orc-button>'}
      <span class="pg-kbd" aria-label="${SUBMIT_KEY_NAME}">${SUBMIT_KEY}</span>
      ${status}
      <span class="pg-right">${result?.columns.length && !view.running ? '<orc-button size="compact" variant="ghost" data-pg="csv">Copy as CSV</orc-button>' : ''}</span>
    </div>
    ${confirm}
    <div class="pg-main-scroll pg-sql-out">${output}</div>
    <p class="pg-foot pg-foot-note">${where}</p>`;
}

function connectionHtml(connection) {
  const view = viewOf(connection.id);
  let main;
  if (view.tab === 'sql') main = sqlHtml(connection, view);
  else if (!view.table) main = `<p class="pg-lead pg-pad">${view.tables?.length ? 'Pick a table on the left, or write SQL.' : ''}</p>`;
  else if (view.tab === 'structure') main = structureHtml(view);
  else main = rowsHtml(view);
  return `${statusHtml(connection, view)}
    <div class="pg-split">
      ${sideHtml(connection, view)}
      <div class="pg-main">${subTabsHtml(view)}${main}</div>
    </div>`;
}

// The grid is drawn on its own, so typing in the filter or editor keeps focus.
function paintGrid() {
  const connection = connectionOf(current);
  const slot = section?.querySelector('.pg-grid-slot');
  if (!connection || !slot) return;
  const view = viewOf(connection.id);
  if (view.tab === 'sql' && view.result) slot.outerHTML = gridHtml(view.result.columns, view.result.rows);
  else if (view.tab === 'rows' && view.rows) slot.outerHTML = gridHtml(view.rows.columns, view.rows.rows, { sortable: true, view });
}

function repaintMain() {
  if (!section || current === 'home') return;
  const connection = connectionOf(current);
  if (!connection) return;
  const focused = document.activeElement?.id;
  const selection = focused && ['pg-sql', 'pg-where', 'pg-table-filter'].includes(focused)
    ? [document.activeElement.selectionStart, document.activeElement.selectionEnd] : null;
  section.querySelector('.pg-body').innerHTML = connectionHtml(connection);
  paintGrid();
  if (selection) {
    const field = $(focused);
    field?.focus({ preventScroll: true });
    field?.setSelectionRange(...selection);
  }
}

function failureText(data, fallback) {
  return data?.error || fallback;
}

async function connect(id, { reconnect = false } = {}) {
  const view = viewOf(id);
  const { data } = await api(`/connections/${id}/status`, { reconnect });
  view.status = data;
  if (current === id) repaintMain();
  if (data.ok) loadTables(id);
}

async function loadTables(id) {
  const view = viewOf(id);
  const { ok, data } = await api(`/connections/${id}/tables`, {});
  view.tablesError = ok ? '' : failureText(data, 'Orc could not read the tables.');
  if (ok) {
    view.tables = data.tables;
    state.recent[id] = data.recent || [];
    if (view.table && !view.tables.some(table => table.schema === view.table.schema && table.name === view.table.name)) view.table = null;
  }
  if (current === id) repaintMain();
}

async function loadRows(id) {
  const view = viewOf(id);
  if (!view.table) return;
  const asked = { schema: view.table.schema, table: view.table.name, where: view.where, order: view.order, descending: view.descending, page: view.page };
  const { ok, data } = await api(`/connections/${id}/rows`, asked);
  if (!view.table || view.table.name !== asked.table || view.table.schema !== asked.schema) return;
  view.rows = ok ? data : null;
  view.rowsError = ok ? '' : failureText(data, 'Orc could not read the rows.');
  if (current === id) repaintMain();
}

async function loadStructure(id) {
  const view = viewOf(id);
  if (!view.table) return;
  const { ok, data } = await api(`/connections/${id}/structure`, { schema: view.table.schema, table: view.table.name });
  view.structure = ok ? data : null;
  view.structureError = ok ? '' : failureText(data, 'Orc could not read the structure.');
  if (current === id) repaintMain();
}

function pickTable(schema, name) {
  const view = viewOf(current);
  view.table = { schema, name };
  view.rows = null;
  view.structure = null;
  view.where = '';
  view.order = null;
  view.descending = false;
  view.page = 0;
  if (view.tab === 'sql' && !view.sql.trim()) view.sql = `select * from ${schema === 'public' ? '' : `${schema}.`}${name} limit 100;`;
  if (view.tab === 'sql') view.tab = 'rows';
  repaintMain();
  if (view.tab === 'structure') loadStructure(current);
  else loadRows(current);
}

async function runSql({ confirm = false } = {}) {
  const id = current;
  const view = viewOf(id);
  const sql = view.sql.trim();
  if (!sql || view.running) return;
  // Only the exact text Orc checked may run unguarded on Production.
  if (confirm && view.confirm !== sql) confirm = false;
  view.running = true;
  view.confirm = false;
  repaintMain();
  const started = performance.now();
  const { ok, data } = await api(`/connections/${id}/sql`, { sql, confirm });
  view.running = false;
  if (Array.isArray(data.recent)) state.recent[id] = data.recent;
  if (ok && data.needsConfirm) {
    view.confirm = sql;
  } else if (ok) {
    const results = data.results || [];
    view.result = [...results].reverse().find(result => result.columns.length) || results[results.length - 1]
      || { columns: [], rows: [], command: 'Nothing to run' };
    view.ms = data.ms ?? Math.round(performance.now() - started);
    view.sqlError = null;
    view.inTransaction = data.inTransaction === true;
    if (/\b(create|drop|alter)\b/i.test(sql)) loadTables(id);
  } else {
    view.sqlError = { error: failureText(data, 'Orc could not run that.'), detail: data.detail, hint: data.hint };
    view.result = null;
  }
  if (current === id) repaintMain();
}

// ---------- the editor dialog ----------

function editorHtml(connection, { foundId = '', passwordOnly = false, note = null } = {}) {
  const value = key => esc(String(connection?.[key] ?? ''));
  const kinds = KINDS.map(([id, label]) => `<option value="${id}"${(connection?.kind || 'local') === id ? ' selected' : ''}>${label}</option>`).join('');
  const sslmodes = [['prefer', 'Prefer'], ['require', 'Require'], ['verify-full', 'Verify the certificate'], ['disable', 'Off']]
    .map(([id, label]) => `<option value="${id}"${(connection?.sslmode || 'prefer') === id ? ' selected' : ''}>${label}</option>`).join('');
  const saved = connection?.password === 'keychain';
  const from = { project: 'the project\'s .env', docker: 'the Docker container', plugin: 'the plugin that offered it' }[connection?.password];
  const passwordPlaceholder = saved ? `Saved in the ${secretStoreName()}. Leave blank to keep it` : from ? `Read from ${from}. Type one to use it instead` : '';
  const title = passwordOnly ? `Password for ${esc(connection.name)}` : connection?.id ? `Edit ${esc(connection.name)}` : 'New connection';
  const fields = passwordOnly ? '' : `
      <label class="pg-label">Connection string
        <input type="text" class="pg-field pg-mono" name="dsn" placeholder="postgres://user@host:5432/database" autocomplete="off" spellcheck="false">
      </label>
      <p class="pg-hint">Or fill in the fields. A pasted string fills them in.</p>
      <div class="pg-fields">
        <label class="pg-label pg-wide">Name<input type="text" class="pg-field" name="name" value="${value('name')}" placeholder="Shown on the tab" autocomplete="off"></label>
        <label class="pg-label pg-wide">Host<input type="text" class="pg-field pg-mono" name="host" value="${value('host')}" placeholder="localhost" autocomplete="off" spellcheck="false"></label>
        <label class="pg-label">Port<input type="text" inputmode="numeric" class="pg-field pg-mono" name="port" value="${value('port') || 5432}" autocomplete="off"></label>
        <label class="pg-label">Database<input type="text" class="pg-field pg-mono" name="database" value="${value('database')}" autocomplete="off" spellcheck="false"></label>
        <label class="pg-label">User<input type="text" class="pg-field pg-mono" name="user" value="${value('user')}" autocomplete="off" spellcheck="false"></label>
        <label class="pg-label">SSL<orc-select name="sslmode" aria-label="SSL">${sslmodes}</orc-select></label>
        <label class="pg-label pg-wide">Marked as<orc-select name="kind" aria-label="Marked as">${kinds}</orc-select></label>
      </div>`;
  return `<form method="dialog" class="pg-dialog-form" data-found="${esc(foundId)}" data-id="${esc(connection?.id || '')}" data-password-only="${passwordOnly}">
      <h2 id="pg-editor-title">${title}</h2>
      ${passwordOnly ? `<p class="pg-lead">${esc(address(connection))}/${esc(connection.database)} as ${esc(connection.user)}. Orc keeps it in the ${secretStoreName()}.</p>` : ''}
      ${fields}
      <label class="pg-label">Password<input type="password" class="pg-field" name="password" placeholder="${esc(passwordPlaceholder)}" autocomplete="off"></label>
      ${saved && !passwordOnly ? '<label class="pg-check"><input type="checkbox" name="forget"> Forget the saved password</label>' : ''}
      <p class="pg-dialog-note ${note?.ok ? 'pg-ok' : 'pg-error'}" role="status">${note ? esc(note.text) : ''}</p>
      <div class="pg-dialog-actions">
        ${connection?.id && !passwordOnly ? '<orc-button size="compact" variant="ghost" data-pg="remove">Remove</orc-button>' : ''}
        <span class="pg-right">
          <orc-button size="compact" variant="ghost" data-pg="editor-cancel">Cancel</orc-button>
          ${passwordOnly ? '' : '<orc-button size="compact" variant="ghost" data-pg="editor-test">Test</orc-button>'}
          <orc-button size="compact" variant="primary" data-pg="editor-save">${passwordOnly ? 'Open' : 'Save'}</orc-button>
        </span>
      </div>
    </form>`;
}

function openEditor(connection = null, options = {}) {
  const dialog = section.querySelector('#pg-editor');
  dialog.innerHTML = editorHtml(connection, options);
  if (!dialog.open) dialog.showModal();
  const first = dialog.querySelector(options.passwordOnly ? '[name="password"]' : connection ? '[name="name"]' : '[name="dsn"]');
  first?.focus();
}

function editorNote(text, ok = false) {
  const note = section.querySelector('#pg-editor .pg-dialog-note');
  if (!note) return;
  note.textContent = text;
  note.className = `pg-dialog-note ${ok ? 'pg-ok' : 'pg-error'}`;
}

function editorBody() {
  const form = section.querySelector('#pg-editor form');
  const read = name => form.elements[name]?.value ?? '';
  const body = { id: form.dataset.id || undefined };
  if (read('dsn').trim()) {
    body.dsn = read('dsn').trim();
    if (read('name').trim()) body.name = read('name').trim();
    body.kind = read('kind');
  } else {
    Object.assign(body, {
      name: read('name').trim(), host: read('host').trim(), port: read('port').trim(), database: read('database').trim(),
      user: read('user').trim(), sslmode: read('sslmode'), kind: read('kind'),
    });
  }
  if (read('password')) body.password = read('password');
  if (form.elements.forget?.checked) body.forgetPassword = true;
  return body;
}

async function editorTest() {
  editorNote('Testing…', true);
  const { ok, data } = await api('/test', editorBody());
  if (!ok) editorNote(failureText(data, 'Orc could not test that.'));
  else if (data.ok) editorNote(`Connected to ${data.address}: PostgreSQL ${data.serverVersion}, ${data.ms} ms.`, true);
  else editorNote(data.error || 'Could not connect.');
}

async function editorSave() {
  const dialog = section.querySelector('#pg-editor');
  const form = dialog.querySelector('form');
  if (form.dataset.found) {
    const password = form.elements.password.value;
    if (!password) return editorNote('Enter the password.');
    editorNote('Connecting…', true);
    const failed = await openFound(form.dataset.found, password);
    if (failed) return editorNote(failureText(failed, 'Orc could not open that database.'));
    dialog.close();
    return undefined;
  }
  const { ok, data } = await api('/connections', editorBody());
  if (!ok) return editorNote(failureText(data, 'Orc could not save that connection.'));
  takeState(data);
  dialog.close();
  views.delete(data.connection.id);
  openConnection(data.connection.id);
  return undefined;
}

async function removeConnection() {
  const form = section.querySelector('#pg-editor form');
  const connection = connectionOf(form.dataset.id);
  if (!connection) return;
  const { ok, data } = await api(`/connections/${connection.id}/remove`, {});
  if (!ok) return editorNote(failureText(data, 'Orc could not remove that connection.'));
  takeState(data);
  views.delete(connection.id);
  section.querySelector('#pg-editor').close();
  toast(`Removed ${connection.name}`);
  go('home');
  return undefined;
}

// ---------- moving about ----------

function go(target) {
  const hash = target === 'home' ? `#${HASH}/connections` : `#${HASH}/${target}`;
  if (location.hash !== hash) location.hash = hash;
  else showPage(target);
}

function openConnection(id) {
  go(id);
}

function showPage(target) {
  current = target;
  if (target !== 'home' && !connectionOf(target)) current = 'home';
  if (current === 'home') {
    paint();
    if (!found && !scanning) scan();
    return;
  }
  api('/mark', { last: current, started: true }).then(({ ok, data }) => { if (ok) takeState(data); });
  const view = viewOf(current);
  paint();
  if (!view.status) connect(current);
}

async function route(hash) {
  if (!loaded) {
    const { ok, data } = await api('/state');
    if (ok) takeState(data);
    loaded = ok;
  }
  if (!active) return;
  const wanted = routeOf(hash);
  if (wanted.page === 'connection') return showPage(wanted.id);
  if (wanted.page === 'home') return showPage('home');
  if (state.started && state.last && connectionOf(state.last)) {
    history.replaceState(history.state, '', `#${HASH}/${state.last}`);
    return showPage(state.last);
  }
  return showPage('home');
}

// ---------- events ----------

async function onClick(event) {
  const target = event.target instanceof Element ? event.target : null;
  const opener = target?.closest('[data-pg-open]');
  if (opener) return go(opener.dataset.pgOpen);
  const control = target?.closest('[data-pg]');
  if (!control || control.hasAttribute('disabled')) return undefined;
  const action = control.dataset.pg;
  const view = current === 'home' ? null : viewOf(current);
  if (action === 'scan') return scan();
  if (action === 'more') {
    opened.add(control.dataset.group);
    return paint();
  }
  if (action === 'new') return openEditor();
  if (action === 'found-test') return testFound(control.dataset.id);
  if (action === 'found-open') {
    const failed = await openFound(control.dataset.id);
    if (failed) toast(failureText(failed, 'Orc could not open that database.'));
    return undefined;
  }
  if (action === 'found-password') {
    const entry = found?.find(item => item.id === control.dataset.id);
    if (entry) openEditor(entry, { foundId: entry.id, passwordOnly: true });
    return undefined;
  }
  if (action === 'paste-test' || action === 'paste-save') return pasted(action === 'paste-save');
  if (action === 'editor-cancel') return section.querySelector('#pg-editor').close();
  if (action === 'editor-test') return editorTest();
  if (action === 'editor-save') return editorSave();
  if (action === 'remove') return removeConnection();
  if (!view) return undefined;
  const connection = connectionOf(current);
  if (action === 'edit') return openEditor(connection);
  if (action === 'test-connection') {
    view.status = null;
    repaintMain();
    return connect(current, { reconnect: true });
  }
  if (action === 'table') return pickTable(control.dataset.schema, control.dataset.name);
  if (action === 'tab') {
    view.tab = control.dataset.tab;
    repaintMain();
    if (view.tab === 'rows' && !view.rows) loadRows(current);
    if (view.tab === 'structure' && !view.structure) loadStructure(current);
    if (view.tab === 'sql') $('pg-sql')?.focus();
    return undefined;
  }
  if (action === 'sort') {
    const column = control.dataset.column;
    view.descending = view.order === column ? !view.descending : false;
    view.order = column;
    view.page = 0;
    return loadRows(current);
  }
  if (action === 'page') {
    view.page = Math.max(0, view.page + Number(control.dataset.step));
    return loadRows(current);
  }
  if (action === 'recent') {
    view.sql = (state.recent[current] || [])[Number(control.dataset.index)] || '';
    view.tab = 'sql';
    repaintMain();
    $('pg-sql')?.focus();
    return undefined;
  }
  if (action === 'run') return runSql();
  if (action === 'confirm-run') return runSql({ confirm: true });
  if (action === 'confirm-cancel') {
    view.confirm = false;
    return repaintMain();
  }
  if (action === 'stop') return api(`/connections/${current}/cancel`, {});
  if (action === 'csv' && view.result) {
    try {
      await navigator.clipboard.writeText(toCsv(view.result.columns, view.result.rows));
      toast(`Copied ${resultSummary(view.result).toLowerCase()} as CSV`);
    } catch {
      toast('Orc could not reach the clipboard.');
    }
  }
  return undefined;
}

async function pasted(save) {
  const field = $('pg-paste');
  const dsn = field?.value.trim();
  if (!dsn) {
    pasteNote = { ok: false, text: 'Paste a connection string first.' };
    return paint();
  }
  if (save) {
    const { ok, data } = await api('/connections', { dsn });
    if (!ok) {
      pasteNote = { ok: false, text: failureText(data, 'Orc could not save that connection.') };
      paint();
      $('pg-paste').value = dsn;
      return undefined;
    }
    pasteNote = null;
    takeState(data);
    return openConnection(data.connection.id);
  }
  pasteNote = { ok: true, text: 'Testing…' };
  paint();
  $('pg-paste').value = dsn;
  const { ok, data } = await api('/test', { dsn });
  pasteNote = !ok ? { ok: false, text: failureText(data, 'Orc could not test that.') }
    : data.ok ? { ok: true, text: `Connected to ${data.address}: PostgreSQL ${data.serverVersion}, ${data.ms} ms.` }
      : { ok: false, text: data.error || 'Could not connect.' };
  paint();
  $('pg-paste').value = dsn;
  return undefined;
}

function onInput(event) {
  const target = event.target;
  if (!(target instanceof HTMLElement) || current === 'home') return;
  const view = viewOf(current);
  if (target.id === 'pg-sql') {
    view.sql = target.value;
    if (view.confirm) {
      view.confirm = false;
      section.querySelector('.pg-confirm')?.remove();
    }
    const paint = target.previousElementSibling;
    paint.innerHTML = highlightSql(view.sql);
    paint.scrollTop = target.scrollTop;
  } else if (target.id === 'pg-table-filter') {
    view.filter = target.value;
    const list = section.querySelector('.pg-side-list');
    const side = document.createElement('div');
    side.innerHTML = sideHtml(connectionOf(current), view);
    list.replaceWith(side.querySelector('.pg-side-list'));
  } else if (target.id === 'pg-where') {
    view.where = target.value;
  }
}

function onKeydown(event) {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  if (target.id === 'pg-sql' && event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
    event.preventDefault();
    runSql();
  } else if (target.id === 'pg-sql' && event.key === 'Tab' && !event.shiftKey) {
    event.preventDefault();
    target.setRangeText('  ', target.selectionStart, target.selectionEnd, 'end');
    target.dispatchEvent(new Event('input', { bubbles: true }));
  } else if (target.id === 'pg-where' && event.key === 'Enter') {
    event.preventDefault();
    const view = viewOf(current);
    view.page = 0;
    loadRows(current);
  } else if (target.id === 'pg-paste' && event.key === 'Enter') {
    event.preventDefault();
    pasted(false);
  } else if (target.closest('#pg-editor') && event.key === 'Enter' && target.tagName === 'INPUT' && target.type !== 'checkbox') {
    event.preventDefault();
    editorSave();
  }
}

function onScroll(event) {
  if (event.target instanceof HTMLTextAreaElement && event.target.id === 'pg-sql') {
    const paint = event.target.previousElementSibling;
    paint.scrollTop = event.target.scrollTop;
    paint.scrollLeft = event.target.scrollLeft;
  }
}

// ---------- show, hide, mount ----------

function show(hash) {
  window.orcCloseContentFind?.();
  document.querySelectorAll('.run').forEach(el => el.classList.remove('active'));
  for (const id of SIBLING_VIEWS) {
    const el = $(id);
    if (el) el.hidden = true;
  }
  if (!section) return;
  const opening = !active;
  section.hidden = false;
  active = true;
  route(hash);
  if (opening) $('postgres-title')?.focus({ preventScroll: true });
}

function hide() {
  if (!active) return;
  active = false;
  section?.querySelector('#pg-editor')?.close?.();
  if (section) section.hidden = true;
}

export async function mountPostgresView({ signal, base }) {
  lifetime = signal;
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = `${base}postgres.css`;
  document.head.append(style);
  section = document.createElement('section');
  section.id = 'postgres-view';
  section.setAttribute('aria-labelledby', 'postgres-title');
  section.hidden = true;
  section.innerHTML = shellHtml();
  $('settings-view').before(section);
  section.addEventListener('click', onClick, { signal });
  section.addEventListener('input', onInput, { signal });
  section.addEventListener('keydown', onKeydown, { signal });
  section.addEventListener('scroll', onScroll, { capture: true, signal });
  return {
    show,
    hide,
    dispose: () => {
      if (active) {
        hide();
        if (location.hash === `#${HASH}` || location.hash.startsWith(`#${HASH}/`)) location.hash = '';
      }
      section.remove();
      style.remove();
      section = null;
      views.clear();
      found = null;
      loaded = false;
    },
  };
}
