// The Pull requests board's lists: the six Orc ships, and lists of your own.
// No DOM here: the board's tabs and the Layout step draw from these, and
// tests import this file on its own.
//
// A saved board is an ordered array. A default list is `{ id }` with an
// optional `name`, `description` and `filters` that narrow it. A list of your
// own has a `list-` id, a name, an optional description and the filters that
// pick its pull requests from every one Orc follows, and may say how its rows
// are grouped (`group`), ordered (`sort`) and which mark its tab wears (`icon`). A default missing from
// the array is deleted, and one click adds it back as Orc ships it.

import { activeCount, normalizeFilters } from './pr-filters.js';

export const DEFAULT_LISTS = {
  now: { label: 'Do next', hint: 'Merges, fixes and follow-ups', shape: 'burst', icon: 'bolt', tone: 'fail' },
  stale: { label: 'Stale in Slack', hint: 'Posts waiting four days or longer', shape: 'hexagon', icon: 'active', tone: 'warn', slack: true },
  'team-reviews': { label: 'Team reviews', hint: 'Posts tagged for your team', shape: 'shield', icon: 'team', tone: 'gate', slack: true },
  waiting: { label: 'Reviews to pick up', hint: 'Requests for you and open reviews', shape: 'bubble', icon: 'megaphone', tone: 'active' },
  reviewed: { label: 'Your reviews', hint: 'Every open PR you reviewed or are reviewing', shape: 'ticket', icon: 'eye', tone: 'active' },
  own: { label: 'Your pull requests', hint: 'Your open PRs and drafts', shape: 'squircle', icon: 'pr', tone: 'neutral' },
};
export const DEFAULT_ORDER = Object.keys(DEFAULT_LISTS);
export const NAME_MAX = 80;
// The most lists a board holds; pr_manager.py's BOARD_LISTS_MAX.
export const LISTS_MAX = 40;
export const DESCRIPTION_MAX = 240;

// How a list of your own groups its rows: by the author's team, or by
// whether someone picked the Slack post up.
export const GROUP_OPTIONS = [
  { id: '', label: 'No groups' },
  { id: 'team', label: 'By team' },
  { id: 'pickup', label: 'Needs picking up, then picked up' },
];
// Recently updated first unless a list asks for the Slack post's age.
export const SORT_OPTIONS = [
  { id: '', label: 'Recently updated first' },
  { id: 'newest', label: 'Newest post first' },
  { id: 'oldest', label: 'Oldest post first' },
];
// The marks a list of your own can wear on its tab, each with its outline and colour.
export const LIST_ICONS = {
  funnel: { label: 'Funnel', shape: 'squircle', icon: 'funnel', tone: 'active' },
  bolt: { label: 'Bolt', shape: 'burst', icon: 'bolt', tone: 'fail' },
  team: { label: 'Team', shape: 'seal', icon: 'team', tone: 'gate' },
  tree: { label: 'Tree', shape: 'shield', icon: 'tree', tone: 'ok' },
  eye: { label: 'Eye', shape: 'ticket', icon: 'eye', tone: 'active' },
  star: { label: 'Star', shape: 'hexagon', icon: 'star', tone: 'warn' },
};

const CUSTOM_ID = /^list-[a-z0-9]{1,32}$/;
const pick = (value, options) => (options.some(option => option.id && option.id === value) ? value : '');
const ALARM_STATUSES = ['checks', 'changes', 'conflict'];

export const isDefault = id => Object.hasOwn(DEFAULT_LISTS, id);
const tidy = (text, max) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

// The board before you saved one: the lists ticked in the Layout step in
// Orc's order. When your configured sections give Do next none of your pull
// requests, your own list leads instead.
function legacyLists(visible, customSections) {
  const ticked = Array.isArray(visible) ? visible : DEFAULT_ORDER;
  const order = customSections ? ['own', ...DEFAULT_ORDER.filter(id => id !== 'own')] : DEFAULT_ORDER;
  return order.filter(id => ticked.includes(id)).map(id => ({ id }));
}

// One saved entry, cleaned. Returns null for anything the board cannot draw.
function normalizeEntry(entry) {
  if (!entry || typeof entry !== 'object' || typeof entry.id !== 'string') return null;
  const custom = !isDefault(entry.id);
  if (custom && !CUSTOM_ID.test(entry.id)) return null;
  const clean = { id: entry.id };
  const name = tidy(entry.name, NAME_MAX);
  if (custom && !name) return null;
  if (name) clean.name = name;
  if (typeof entry.description === 'string') clean.description = tidy(entry.description, DESCRIPTION_MAX);
  if (entry.filters && typeof entry.filters === 'object') {
    const filters = normalizeFilters(entry.filters);
    if (activeCount(filters)) clean.filters = filters;
  }
  if (custom) {
    const group = pick(entry.group, GROUP_OPTIONS);
    const sort = pick(entry.sort, SORT_OPTIONS);
    if (group) clean.group = group;
    if (sort) clean.sort = sort;
    if (Object.hasOwn(LIST_ICONS, entry.icon) && entry.icon !== 'funnel') clean.icon = entry.icon;
    if (entry.drafts === true) clean.drafts = true;
  }
  return clean;
}

export function normalizeLists(value) {
  const seen = new Set();
  const lists = [];
  for (const entry of Array.isArray(value) ? value : []) {
    const clean = normalizeEntry(entry);
    if (clean && !seen.has(clean.id)) {
      seen.add(clean.id);
      lists.push(clean);
    }
  }
  return lists;
}

// The board's lists from a snapshot: what you saved, else today's ticks.
export function boardLists(snapshot) {
  if (Array.isArray(snapshot?.boardLists)) return normalizeLists(snapshot.boardLists);
  return legacyLists(snapshot?.visibleLists, !!snapshot?.customSections);
}

export function listName(entry) {
  return entry.name || DEFAULT_LISTS[entry.id]?.label || 'Untitled list';
}

export function listFilters(entry) {
  return normalizeFilters(entry?.filters);
}

// A list of your own wears the mark you picked, or a funnel that turns red
// when it lists what is failing or blocked, as Do next does.
export function listLook(entry) {
  const look = DEFAULT_LISTS[entry.id] || LIST_ICONS[entry.icon];
  if (look) return look;
  const alarm = (entry.filters?.status || []).some(id => ALARM_STATUSES.includes(id));
  return { shape: 'squircle', icon: 'funnel', tone: alarm ? 'fail' : 'active' };
}

export function deletedDefaults(lists) {
  const kept = new Set(lists.map(entry => entry.id));
  return DEFAULT_ORDER.filter(id => !kept.has(id));
}

export function newListId(taken = [], random = Math.random) {
  const used = new Set(taken);
  for (;;) {
    const id = `list-${random().toString(36).slice(2, 10) || '0'}`;
    if (!used.has(id)) return id;
  }
}

function replaceEntry(lists, id, change) {
  return lists.map(entry => (entry.id === id ? normalizeEntry(change(entry)) || entry : entry));
}

// A blank name puts a default's own name back. A list of your own keeps its name.
export function renameList(lists, id, name) {
  return replaceEntry(lists, id, entry => {
    const next = { ...entry, name: tidy(name, NAME_MAX) };
    if (!next.name && isDefault(id)) delete next.name;
    return next;
  });
}

// Left empty, no line shows under the tabs.
export function describeList(lists, id, description) {
  return replaceEntry(lists, id, entry => ({ ...entry, description: tidy(description, DESCRIPTION_MAX) }));
}

export function filterList(lists, id, filters) {
  return replaceEntry(lists, id, entry => ({ ...entry, filters }));
}

// A list's grouping, order, mark and whether it shows drafts. Left out,
// drafts keeps what the list had. A default list keeps its own.
export function arrangeList(lists, id, { group = '', sort = '', icon = '', drafts } = {}) {
  return replaceEntry(lists, id, entry => {
    const { drafts: was, ...rest } = entry;
    return (drafts ?? was) === true ? { ...rest, group, sort, icon, drafts: true } : { ...rest, group, sort, icon };
  });
}

// Moves a list to `to`, counted in the array after it leaves its place.
export function moveList(lists, id, to) {
  const from = lists.findIndex(entry => entry.id === id);
  if (from === -1) return lists;
  const next = lists.filter(entry => entry.id !== id);
  next.splice(Math.max(0, Math.min(to, next.length)), 0, lists[from]);
  return next;
}

// Where a dragged list lands: in front of `before`, or last when it is null.
export function placeBefore(lists, id, before) {
  if (id === before) return lists;
  const rest = lists.filter(entry => entry.id !== id);
  const at = rest.findIndex(entry => entry.id === before);
  return moveList(lists, id, at === -1 ? rest.length : at);
}

// One place left (-1) or right (1) among the lists `shown`, which a hidden
// list (a Slack list with Slack off) does not count in.
export function stepList(lists, id, step, shown = lists.map(entry => entry.id)) {
  const order = shown.filter(other => lists.some(entry => entry.id === other));
  const at = order.indexOf(id);
  const target = order[at + step];
  if (at === -1 || !target) return lists;
  return step < 0 ? placeBefore(lists, id, target) : placeBefore(lists, id, order[at + 2] ?? null);
}

// Undo of a delete: the list back where it was, among whatever has changed since.
export function restoreList(lists, entry, at) {
  if (!entry || lists.some(item => item.id === entry.id)) return lists;
  const next = [...lists];
  next.splice(Math.max(0, Math.min(at, next.length)), 0, entry);
  return next;
}

export function deleteList(lists, id) {
  return lists.filter(entry => entry.id !== id);
}

// A deleted default comes back as Orc ships it, at the end.
export function addBackDefault(lists, id) {
  if (!isDefault(id) || lists.some(entry => entry.id === id)) return lists;
  return [...lists, { id }];
}

// A new list of your own, added after `after` (else at the end).
export function addList(lists, { name, description = '', filters, group, sort, icon, drafts }, { after, random } = {}) {
  if (lists.length >= LISTS_MAX) return { lists, id: null };
  const entry = normalizeEntry({ id: newListId(lists.map(item => item.id), random), name, description, filters, group, sort, icon, drafts });
  if (!entry) return { lists, id: null };
  const at = lists.findIndex(item => item.id === after);
  const next = [...lists];
  next.splice(at === -1 ? next.length : at + 1, 0, entry);
  return { lists: next, id: entry.id };
}

// A copy of any list as a list of your own, beside it. It keeps the filters,
// grouping, order, mark and drafts choice but not a default's built-in rule, so it draws
// from every pull request.
export function duplicateList(lists, id, { random } = {}) {
  const entry = lists.find(item => item.id === id);
  if (!entry) return { lists, id: null };
  const name = tidy(`${listName(entry)} copy`, NAME_MAX);
  return addList(lists, { name, description: entry.description || '', filters: entry.filters, group: entry.group, sort: entry.sort, icon: entry.icon, drafts: entry.drafts }, { after: id, random });
}

// Teams typed one a line, as `Payments: ada-lovelace, grace-hopper`.
export function parseTeams(text) {
  return String(text || '').split('\n').map(line => line.trim()).filter(Boolean).map(line => {
    const at = line.indexOf(':');
    const name = (at === -1 ? line : line.slice(0, at)).trim();
    const members = at === -1 ? [] : line.slice(at + 1).split(/[\s,]+/).map(login => login.replace(/^@/, '')).filter(Boolean);
    return { name, members };
  });
}

export function teamsText(teams = []) {
  return teams.map(team => `${team.name}: ${team.members.join(', ')}`).join('\n');
}

// What a board's rows can show besides their reason, in the order it shows.
// None is on until you tick it: a pull request's own page has them all.
export const BOARD_COLUMNS = { repo: 'Full repository name', author: 'Author', size: 'Change size', ticket: 'Ticket', checks: 'Checks' };
// pr_manager.py's TEAMS_MAX, TEAM_MEMBERS_MAX and TEAM_NAME_MAX.
export const TEAMS_MAX = 20;
const TEAM_MEMBERS_MAX = 100;
const TEAM_NAME_MAX = 40;
const GITHUB_LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;

// Teams as the host saves them: named, in order, each login in the first
// team that names it. A team or login the host would refuse is left out.
export function normalizeTeams(value) {
  const teams = [], names = new Set(), placed = new Set();
  for (const item of Array.isArray(value) ? value : []) {
    if (teams.length >= TEAMS_MAX) break;
    const name = tidy(item?.name, TEAM_NAME_MAX);
    if (!name || names.has(name.toLowerCase())) continue;
    names.add(name.toLowerCase());
    const members = [];
    for (const raw of Array.isArray(item.members) ? item.members : []) {
      const login = typeof raw === 'string' ? raw.trim().replace(/^@/, '') : '';
      if (!GITHUB_LOGIN.test(login) || placed.has(login.toLowerCase()) || members.length >= TEAM_MEMBERS_MAX) continue;
      placed.add(login.toLowerCase());
      members.push(login);
    }
    teams.push({ name, members });
  }
  return teams;
}

export function normalizeColumns(value) {
  const picked = new Set(Array.isArray(value) ? value : []);
  return Object.keys(BOARD_COLUMNS).filter(id => picked.has(id));
}

// Boards shared while all five columns were the default carry them all without
// `columnsPicked`, which means nobody chose them (settings in pr_manager.py).
function sharedColumns(value) {
  const columns = normalizeColumns(value.columns);
  return columns.length === Object.keys(BOARD_COLUMNS).length && value.columnsPicked !== true ? [] : columns;
}

// A board shared through the clipboard is JSON tagged with BOARD_SHARE_TAG,
// as Orchestrate shares a preset, so it can go through a chat message and be
// pasted into another Orc. It carries the lists, teams and columns, not the
// repositories or Slack channels, which belong to whoever follows them.
export const BOARD_SHARE_TAG = 'orcPrBoard';
const BOARD_SHARE_VERSION = 1;
const NOT_SHARED = 'That is not a shared board. Copy one with Export, then Import it';

export function boardShareText({ lists = [], teams = [], columns = [] } = {}) {
  return JSON.stringify({ [BOARD_SHARE_TAG]: BOARD_SHARE_VERSION, lists: normalizeLists(lists), teams: normalizeTeams(teams), columns: normalizeColumns(columns), columnsPicked: true });
}

// The lists, teams and columns a shared board's text carries. Text around
// the JSON, such as a chat message's code fence, is ignored, and anything the
// board cannot draw is left out. Throws with a message to show when the text
// holds no shared board.
export function sharedBoard(text) {
  const raw = String(text ?? '');
  const start = raw.indexOf('{'), end = raw.lastIndexOf('}');
  let value = null;
  try { value = start >= 0 && end > start ? JSON.parse(raw.slice(start, end + 1)) : null; } catch {}
  const version = value?.[BOARD_SHARE_TAG];
  if (!Number.isInteger(version) || version < 1 || !Array.isArray(value.lists)) throw new Error(NOT_SHARED);
  if (version > BOARD_SHARE_VERSION) throw new Error('That board was shared from a newer Orc. Update Orc to import it');
  const lists = normalizeLists(value.lists).slice(0, LISTS_MAX);
  if (!lists.length) throw new Error('That shared board has no lists');
  return { lists, teams: normalizeTeams(value.teams), columns: sharedColumns(value) };
}

// `name`, or "name 2" and onwards when a list already has it.
function unusedListName(name, lists) {
  const taken = new Set(lists.map(entry => listName(entry).toLowerCase()));
  if (!taken.has(name.toLowerCase())) return name;
  for (let number = 2; ; number += 1) {
    const suffix = ` ${number}`;
    const candidate = name.slice(0, NAME_MAX - suffix.length).trimEnd() + suffix;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}

// A shared board on top of yours. Replace takes it whole. Add keeps your
// board and puts the shared one after it: each list of theirs joins as a new
// list of your own, a default you deleted comes back as they have it, and a
// default you both have stays yours. Their teams join yours (a team you both
// name gains their members) and their columns are added to yours. `skipped`
// counts the lists that did not fit.
export function mergeBoard(current, shared, mode, { random } = {}) {
  if (mode === 'replace') return { lists: shared.lists, teams: shared.teams, columns: shared.columns, added: shared.lists.length, skipped: 0 };
  let lists = [...current.lists];
  let added = 0, skipped = 0;
  for (const entry of shared.lists) {
    if (isDefault(entry.id)) {
      if (lists.some(item => item.id === entry.id)) continue;
      if (lists.length >= LISTS_MAX) { skipped += 1; continue; }
      lists = [...lists, entry];
      added += 1;
      continue;
    }
    const next = addList(lists, { ...entry, name: unusedListName(entry.name, lists) }, { random });
    if (!next.id) { skipped += 1; continue; }
    lists = next.lists;
    added += 1;
  }
  const teams = current.teams.map(team => ({ ...team, members: [...team.members] }));
  // Someone already in one of your teams stays there.
  const placed = new Set(teams.flatMap(team => team.members.map(login => login.toLowerCase())));
  for (const team of shared.teams) {
    const members = team.members.filter(login => !placed.has(login.toLowerCase()));
    const mine = teams.find(item => item.name.toLowerCase() === team.name.toLowerCase());
    if (mine) mine.members.push(...members);
    else teams.push({ name: team.name, members });
  }
  return { lists, teams: normalizeTeams(teams), columns: normalizeColumns([...current.columns, ...shared.columns]), added, skipped };
}
