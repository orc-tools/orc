// The Pull requests board's lists: the six Orc ships, and lists of your own.
// No DOM here: the board's tabs and the Layout step draw from these, and
// tests import this file on its own.
//
// A saved board is an ordered array. A default list is `{ id }` with an
// optional `name`, `description` and `filters` that narrow it. A list of your
// own has a `list-` id, a name, an optional description and the filters that
// pick its pull requests from every one Orc follows. A default missing from
// the array is deleted, and one click adds it back as Orc ships it.

import { activeCount, normalizeFilters } from './pr-filters.js';

export const DEFAULT_LISTS = {
  now: { label: 'Do next', hint: 'Merges, fixes and follow-ups', shape: 'burst', icon: 'bolt', tone: 'fail' },
  stale: { label: 'Stale in Slack', hint: 'Posts waiting four days or longer', shape: 'hexagon', icon: 'active', tone: 'warn', slack: true },
  'team-reviews': { label: 'Team reviews', hint: 'Posts tagged for your team', shape: 'shield', icon: 'team', tone: 'gate', slack: true },
  waiting: { label: 'Reviews to pick up', hint: 'Requests for you and open reviews', shape: 'ticket', icon: 'eye', tone: 'active' },
  reviewed: { label: 'Waiting on authors', hint: 'Reviews waiting for a reply', shape: 'blob', icon: 'active', tone: 'neutral' },
  own: { label: 'Your pull requests', hint: 'Your open PRs and drafts', shape: 'squircle', icon: 'pr', tone: 'neutral' },
};
export const DEFAULT_ORDER = Object.keys(DEFAULT_LISTS);
export const NAME_MAX = 80;
// The most lists a board holds; pr_manager.py's BOARD_LISTS_MAX.
export const LISTS_MAX = 40;
export const DESCRIPTION_MAX = 240;

const CUSTOM_ID = /^list-[a-z0-9]{1,32}$/;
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

// A list of your own has a funnel for a mark. It turns red when it lists
// what is failing or blocked, as Do next does.
export function listLook(entry) {
  const look = DEFAULT_LISTS[entry.id];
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
export function addList(lists, { name, description = '', filters }, { after, random } = {}) {
  if (lists.length >= LISTS_MAX) return { lists, id: null };
  const entry = normalizeEntry({ id: newListId(lists.map(item => item.id), random), name, description, filters });
  if (!entry) return { lists, id: null };
  const at = lists.findIndex(item => item.id === after);
  const next = [...lists];
  next.splice(at === -1 ? next.length : at + 1, 0, entry);
  return { lists: next, id: entry.id };
}

// A copy of any list as a list of your own, beside it. It keeps the filters
// but not a default's built-in rule, so it draws from every pull request.
export function duplicateList(lists, id, { random } = {}) {
  const entry = lists.find(item => item.id === id);
  if (!entry) return { lists, id: null };
  const name = tidy(`${listName(entry)} copy`, NAME_MAX);
  return addList(lists, { name, description: entry.description || '', filters: entry.filters }, { after: id, random });
}
