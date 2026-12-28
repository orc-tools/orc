// Content search: runs found by what is inside them (their first prompt,
// answer, plan, PR description, evals report, changed file paths and the
// messages in their chat), from
// the index orc-ui keeps on its own machine (ui/run_search.py). Sidebar search
// and the palette's Search runs both read it here, below their own instant
// title matches.
import { linkedId } from './linked-runs.js';
import { esc } from './core.js';
import { prQuery } from './pr-badge.js';

// Content matches word starts, so two letters would match half the index.
export const CONTENT_MIN_CHARS = 3;
// Each list shows the best few and counts the rest.
export const SIDEBAR_INSIDE_ROWS = 4;
export const PALETTE_INSIDE_ROWS = 5;
const FETCH_LIMIT = 50;
// A result stays good this long; an older one still draws while a fresh one loads.
const FRESH_MS = 10000;
// While the first build runs, a shown result is asked for again this often so
// its count moves.
const INDEXING_POLL_MS = 1000;
const CACHE_LIMIT = 40;

const cache = new Map();
const listeners = new Set();
const inflight = new Map();
let pollTimer;

export function contentQuery(q) {
  const term = String(q || '').trim().toLowerCase();
  // The word index strips '#' and prefix-matches 5300 for #530.
  return term.length >= CONTENT_MIN_CHARS && !prQuery(term) ? term : '';
}

export function onContentResults(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notify(term) {
  for (const listener of listeners) {
    try { listener(term); } catch (e) { console.error(e); }
  }
}

// Each computer has its own result. Keep all indexes in the open Gallery
// search, even when there are more computers than cached past searches.
const retained = new Set();
function trimCache() {
  for (const key of cache.keys()) {
    if (cache.size <= CACHE_LIMIT + retained.size) break;
    if (!retained.has(key)) cache.delete(key);
  }
}

export function retainContentResults(q, scopes) {
  retained.clear();
  const term = contentQuery(q);
  if (term) for (const scope of scopes) retained.add(searchScope(term, scope).key);
  trimCache();
}

function remember(key, entry) {
  cache.delete(key);
  cache.set(key, entry);
  trimCache();
}

async function fetchPage(term, offset, owner) {
  const params = new URLSearchParams({ q: term, limit: String(FETCH_LIMIT), offset: String(offset) });
  const endpoint = owner ? '/api/link/sidebar/' + encodeURIComponent(owner) + '/search' : '/api/run-search';
  const response = await fetch(`${endpoint}?${params}`, { cache: 'no-store' });
  if (!response.ok) throw new Error(`run search ${response.status}`);
  const page = await response.json();
  if (owner && page.hits) page.hits = page.hits.map(hit => ({ ...hit, id: linkedId(owner, hit.id) }));
  return page;
}

function requestPages(key, read) {
  if (!inflight.has(key)) {
    inflight.set(key, read().finally(() => inflight.delete(key)));
  }
  return inflight.get(key);
}

// A query can stay in the field while Run on changes the list. Give each
// set of computers its own results and in-flight read, even for the same text.
// The palette and a plain local sidebar search this window's index only.
function searchScope(term, computers = []) {
  const owners = !computers.length || computers.some(item => item.current && !item.hidden) ? [null] : [];
  for (const item of computers) {
    if (!item.current && !item.hidden && item.href) owners.push(item.id);
  }
  return { term, owners, key: JSON.stringify([term, owners]) };
}

async function readPage({ term, owners }, previous) {
  const offset = previous?.depth || 0;
  // Advance every index by one page, even when another has already run out.
  const pages = (await Promise.all(owners.map(owner =>
    fetchPage(term, offset, owner).catch(() => null)))).filter(page => page && page.available !== false);
  if (!pages.length) throw new Error('Run search unavailable');
  const additions = pages.flatMap(page => page.hits || []);
  const hits = new Map((previous?.hits || []).map(hit => [hit.id, hit]));
  additions.forEach(hit => hits.set(hit.id, hit));
  const depth = offset + Math.max(...pages.map(page => page.hits?.length || 0));
  const remaining = pages.reduce((count, page) => count + (page.hits?.length ? Math.max(0, page.total - depth) : 0), 0);
  return { status: 'done', hits: [...hits.values()], total: hits.size + remaining, depth,
    indexing: pages.find(page => page.indexing)?.indexing || null, at: Date.now() };
}

async function refreshPages(scope, previous, active) {
  const { term, key } = scope;
  let entry;
  try {
    entry = await readPage(scope);
    // Keep expanded results in place across the viewer's periodic refresh.
    while (entry.depth < previous?.depth && entry.hits.length < entry.total && (!active || active())) {
      entry = await readPage(scope, entry);
    }
  } catch {
    entry = previous ? { ...previous, at: Date.now() }
      : { status: 'unavailable', hits: [], total: 0, indexing: null, at: Date.now() };
  }
  remember(key, entry);
  if (entry.indexing) {
    clearTimeout(pollTimer);
    pollTimer = setTimeout(() => { if (cache.get(key) === entry) entry.at = 0; notify(term); }, INDEXING_POLL_MS);
  }
  notify(term);
  return entry;
}

export function retryContentSearch(q, computers) {
  cache.delete(searchScope(contentQuery(q), computers).key);
  return contentResult(q, computers);
}

// The content result for a query as it stands, starting a load when there is
// none or it has gone stale. `status` is idle (query too short), loading,
// done or unavailable.
export function contentResult(q, computers, active) {
  const term = contentQuery(q);
  if (!term) return { status: 'idle', hits: [], total: 0, indexing: null };
  const scope = searchScope(term, computers);
  const entry = cache.get(scope.key);
  if (!entry || Date.now() - entry.at > FRESH_MS) {
    requestPages(scope.key, () => refreshPages(scope, entry, active));
  }
  return entry || { status: 'loading', hits: [], total: 0, indexing: null };
}

// The best `limit` hits a list draws, and how many runs matched in all: runs
// it already shows by title are left out, and a hit on a run this viewer does
// not list is dropped.
export function insideHits(result, { known, exclude, limit }) {
  const hits = result.hits.filter(hit => known.has(hit.id) && !exclude.has(hit.id));
  const dropped = result.hits.length - hits.length;
  return { hits: hits.slice(0, limit), count: Math.max(hits.length, result.total - dropped) };
}

function nextPage(scope, result) {
  return requestPages(scope.key, async () => {
    const page = await readPage(scope, result);
    remember(scope.key, page);
    notify(scope.term);
    return page;
  });
}

// Gallery wants every match, including those beyond a page of hidden runs.
// Leave a shared request in flight, but stop before requesting another page.
export async function readAllContent(q, computers, active) {
  const scope = searchScope(contentQuery(q), computers);
  let result = cache.get(scope.key);
  while (active() && result && result.hits.length < result.total) {
    result = await nextPage(scope, result);
  }
}

// Reveal a page of eligible hits. A server page can contain only title matches
// or runs outside this viewer, so keep looking until a new row can be shown.
export async function nextInsideHits(q, options, shown) {
  const scope = searchScope(contentQuery(q), options.computers);
  let result = cache.get(scope.key);
  if (!result) return [];
  const seen = new Set(shown.map(hit => hit.id));
  for (;;) {
    const eligible = insideHits(result, { ...options, limit: Infinity }).hits;
    const fresh = eligible.filter(hit => !seen.has(hit.id));
    if (fresh.length >= FETCH_LIMIT || result.hits.length >= result.total) return fresh.slice(0, FETCH_LIMIT);
    result = await nextPage(scope, result);
  }
}

const WHERE_TEXT = {
  'pr-body': 'in pr-body.md',
  answer: 'in answer.md',
  plan: 'in the plan',
  prompt: 'in the first prompt',
  'evals-report': 'in evals-report.md',
  chat: 'in the chat',
};

// The one-line label that says where a run matched.
export function whereText(hit) {
  if (hit.where === 'changed') return `changed ${hit.path || 'a file'}`;
  return WHERE_TEXT[hit.where] || 'inside the run';
}

// The same label for a row, with a changed path set as code and the query's
// word starts marked in it.
export function whereHtml(hit, q) {
  if (hit.where !== 'changed' || !hit.path) return esc(whereText(hit));
  return `changed <code>${markWordStarts(hit.path, q)}</code>`;
}

function markWordStarts(text, q) {
  const tokens = String(q || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (!tokens.length) return esc(text);
  const lower = text.toLowerCase();
  const marks = [];
  const wordStart = /[\p{L}\p{N}]+/gu;
  for (let m = wordStart.exec(lower); m; m = wordStart.exec(lower)) {
    const token = tokens.find(t => m[0].startsWith(t));
    if (token) marks.push([m.index, m.index + token.length]);
  }
  let html = '';
  let at = 0;
  for (const [start, end] of marks) {
    html += `${esc(text.slice(at, start))}<mark class="search-match">${esc(text.slice(start, end))}</mark>`;
    at = end;
  }
  return html + esc(text.slice(at));
}

// The group's heading: progress while it loads or the index is first built,
// else how many runs matched inside.
export function insideHeading(result, count) {
  if (result.indexing) {
    const fmt = n => Number(n).toLocaleString('en-GB');
    return `Indexing runs, ${fmt(result.indexing.done)} of ${fmt(result.indexing.total)}`;
  }
  if (result.status === 'loading') return 'Searching inside runs…';
  return `Found inside ${count} ${count === 1 ? 'run' : 'runs'}`;
}

export function moreText(remaining) {
  const more = Math.min(remaining, FETCH_LIMIT);
  return `Show ${more} more ${more === 1 ? 'run' : 'runs'}`;
}
