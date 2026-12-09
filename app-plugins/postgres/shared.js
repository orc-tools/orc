// What the Postgres boot shell and its screen share, and the pure helpers the
// screen draws with (tests/test-postgres-view.js covers them).
export const HASH = 'postgres';

const ICON_ATTRS = 'width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
export const DATABASE_ICON = `<svg ${ICON_ATTRS}><ellipse cx="9" cy="4.5" rx="5.5" ry="2.2"/><path d="M3.5 4.5v9c0 1.2 2.5 2.2 5.5 2.2s5.5-1 5.5-2.2v-9"/><path d="M3.5 9c0 1.2 2.5 2.2 5.5 2.2s5.5-1 5.5-2.2"/></svg>`;

export const KINDS = [['local', 'Local'], ['staging', 'Staging'], ['production', 'Production']];
export const kindLabel = kind => (KINDS.find(([id]) => id === kind) || KINDS[0])[1];

const NUMERIC = /^(smallint|integer|bigint|real|double precision|numeric|decimal|money|oid)\b/;
export const isNumeric = type => NUMERIC.test(String(type || ''));

const GROUP = new Intl.NumberFormat('en-GB');
export const count = value => (value === null || value === undefined ? '—' : GROUP.format(value));

// Where a connection's server is, as the screen shows it: a socket folder is this Mac.
export function address(connection) {
  const host = !connection.host || connection.host.startsWith('/') ? 'localhost' : connection.host;
  return `${host.includes(':') ? `[${host}]` : host}:${connection.port}`;
}

// The grid's text for a value: tabs and newlines on one line, cut at a length the cell shows.
export function cellText(value, limit = 200) {
  if (value === null || value === undefined) return null;
  const flat = String(value).replace(/\r?\n/g, '↵').replace(/\t/g, ' ');
  return flat.length > limit ? `${flat.slice(0, limit)}…` : flat;
}

function csvCell(value) {
  if (value === null || value === undefined) return '';
  const text = String(value);
  return /[",\r\n]/.test(text) || /^\s|\s$/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(columns, rows) {
  return [columns.map(column => csvCell(column.name)), ...rows.map(row => row.map(csvCell))]
    .map(line => line.join(',')).join('\r\n');
}

// The words of a result's summary: "4 rows", "UPDATE 3", "1,000 rows shown of more".
export function resultSummary(result) {
  if (!result) return '';
  if (result.columns.length) {
    const rows = `${count(result.rows.length)} ${result.rows.length === 1 ? 'row' : 'rows'}`;
    return result.truncated ? `First ${rows}` : rows;
  }
  return result.command || 'Done';
}

const KEYWORDS = new Set(`select from where and or not null is in as on join left right inner outer full cross group
by order having limit offset insert into values update set delete returning create table index view drop alter add
column primary key references distinct union all case when then else end with asc desc like ilike between exists
true false begin commit rollback count sum avg min max coalesce cast interval default unique constraint foreign
truncate grant revoke explain analyze over partition window filter lateral using natural`.split(/\s+/));

const TOKEN = /(--[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|('(?:[^']|'')*'?)|("(?:[^"]|"")*"?)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][A-Za-z0-9_$]*)/g;

const escapeHtml = text => text.replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]);

// SQL as highlighted HTML for the layer under the editor: keywords, text, numbers and comments.
export function highlightSql(sql) {
  let out = '';
  let last = 0;
  for (const match of sql.matchAll(TOKEN)) {
    out += escapeHtml(sql.slice(last, match.index));
    const [token, comment, literal, , number, word] = match;
    const cls = comment ? 'c' : literal ? 's' : number ? 'n' : word && KEYWORDS.has(word.toLowerCase()) ? 'k' : '';
    out += cls ? `<span class="pg-hl-${cls}">${escapeHtml(token)}</span>` : escapeHtml(token);
    last = match.index + token.length;
  }
  return `${out + escapeHtml(sql.slice(last))}\n`;
}

// The route a hash names: quick start, a connection, or the last one opened.
export function routeOf(hash) {
  const path = String(hash || '').replace(/^#/, '');
  if (path === `${HASH}/connections`) return { page: 'home' };
  const match = path.match(/^postgres\/([a-z0-9]{10})$/);
  if (match) return { page: 'connection', id: match[1] };
  return { page: 'default' };
}
