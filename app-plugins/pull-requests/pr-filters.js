// What the Filters menu and Advanced search keep, and which pull requests
// they let through. No DOM here: the page draws the menu, the dialog and the
// chips from these, and tests import this file on its own.

export const FILTERS_KEY = 'orc.prManager.filters';
const DAY_MS = 86400000;

export const STATUS_OPTIONS = [
  { id: 'checks', label: 'Checks failing', test: row => row.checkStatus === 'failure' },
  { id: 'changes', label: 'Changes requested', test: row => row.reviewStatus === 'changes_requested' },
  { id: 'conflict', label: 'Conflicts', test: row => row.mergeable === 'CONFLICTING' },
  { id: 'approved', label: 'Approved', test: row => row.reviewStatus === 'approved' },
  { id: 'draft', label: 'Draft', test: row => !!row.isDraft },
];

export const UPDATED_OPTIONS = [
  { id: 'any', label: 'Any time' },
  { id: 'day', label: 'Last 24 hours', test: age => age <= DAY_MS },
  { id: 'week', label: 'Last 7 days', test: age => age <= 7 * DAY_MS },
  { id: 'quiet', label: 'Quiet for 7 days or more', test: age => age >= 7 * DAY_MS },
];

// The Advanced search fields, in the dialog's order.
export const ADVANCED_FIELDS = [
  { id: 'words', label: 'Title has the words', chip: 'Title has', placeholder: 'Words in the title' },
  { id: 'without', label: 'Title has none of', chip: 'Title has none of', placeholder: 'Words to leave out' },
  { id: 'repo', label: 'Repository', chip: 'Repository', placeholder: 'owner/repo' },
  { id: 'author', label: 'Author', chip: 'Author', placeholder: 'A GitHub name, or you' },
  { id: 'reviewer', label: 'Reviewer', chip: 'Reviewer', placeholder: 'Someone asked to review' },
  { id: 'ref', label: 'Ticket or branch', chip: 'Ticket or branch', placeholder: 'ABC-12 or a branch' },
];

export const MENU_GROUPS = [
  { id: 'repo', label: 'Repository' },
  { id: 'author', label: 'Author' },
  { id: 'status', label: 'Status' },
  { id: 'tag', label: 'Slack tag' },
  { id: 'channel', label: 'Slack channel' },
];

const emptyAdvanced = () => ({ words: '', without: '', repo: '', author: '', reviewer: '', ref: '', from: '', to: '' });

export function emptyFilters() {
  return { repo: [], author: [], status: [], tag: [], channel: [], updated: 'any', advanced: emptyAdvanced() };
}

const strings = value => (Array.isArray(value) ? value.filter(item => typeof item === 'string' && item) : []);
const DATE = /^\d{4}-\d{2}-\d{2}$/;

// Whatever was stored, as a whole filter state: an old or hand-edited value
// never breaks the page, it just loses what it cannot read.
export function normalizeFilters(value) {
  const base = emptyFilters();
  if (!value || typeof value !== 'object') return base;
  const advanced = value.advanced && typeof value.advanced === 'object' ? value.advanced : {};
  for (const key of Object.keys(base.advanced)) {
    const text = typeof advanced[key] === 'string' ? advanced[key].trim() : '';
    base.advanced[key] = (key === 'from' || key === 'to') && !DATE.test(text) ? '' : text;
  }
  const statuses = new Set(STATUS_OPTIONS.map(option => option.id));
  return {
    repo: strings(value.repo),
    author: strings(value.author).map(login => login.toLowerCase()),
    status: strings(value.status).filter(id => statuses.has(id)),
    tag: strings(value.tag),
    channel: [...new Set(strings(value.channel).map(channelName).filter(Boolean))],
    updated: UPDATED_OPTIONS.some(option => option.id === value.updated) ? value.updated : 'any',
    advanced: base.advanced,
  };
}

export function readFilters(storage) {
  try { return normalizeFilters(JSON.parse(storage?.getItem(FILTERS_KEY) || 'null')); } catch { return emptyFilters(); }
}

export function writeFilters(storage, filters) {
  try {
    if (activeCount(filters)) storage?.setItem(FILTERS_KEY, JSON.stringify(filters));
    else storage?.removeItem(FILTERS_KEY);
  } catch { /* private mode: the filters last until reload */ }
}

const words = text => String(text || '').toLowerCase().split(/\s+/).filter(Boolean);
const lower = text => String(text || '').toLowerCase();
// "you" and "me" in a name field mean whoever is signed in to GitHub.
const person = (text, viewer) => (['you', 'me'].includes(lower(text).trim()) && viewer ? lower(viewer) : lower(text).trim());

// Day bounds in local time, so 27 Nov means all of 27 Nov where you are.
function dayStart(date) {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day).getTime();
}

function inRange(at, { from, to }) {
  if (!from && !to) return true;
  const time = Date.parse(at || '');
  if (!Number.isFinite(time)) return false;
  if (from && time < dayStart(from)) return false;
  if (to && time >= dayStart(to) + DAY_MS) return false;
  return true;
}

function updatedMatches(at, updated, now) {
  const option = UPDATED_OPTIONS.find(item => item.id === updated);
  if (!option?.test) return true;
  const time = Date.parse(at || '');
  return Number.isFinite(time) && option.test(now - time);
}

const repoName = repo => lower(repo).split('/').pop();

// The tags a pull request was posted under in Slack, such as Payments or All.
export function slackTags(row) {
  return row?.slack?.tags || (row?.slack?.tag ? [row.slack.tag] : []);
}

export const hasTag = (row, tag) => slackTags(row).some(own => lower(own) === lower(tag));

// Whether a list asks for your own pull requests: You ticked under Author,
// or you, me or your GitHub name typed in Advanced search's Author.
export function picksViewer(filters, viewer = '') {
  const me = lower(viewer);
  if (!me) return false;
  return filters.author.includes(me) || (!!filters.advanced.author && person(filters.advanced.author, viewer) === me);
}

// A list that follows a Slack tag or channel lists review requests, as the
// team list does: others' pull requests, drafts only on request. A list that
// asks for your own pull requests is a list of yours however it is filtered.
export function listsReviewRequests(filters, viewer = '') {
  return (filters.tag.length > 0 || filters.channel.length > 0) && !picksViewer(filters, viewer);
}

// A Slack channel's name as Slack allows it, without its #; pr_manager.py's SLACK_CHANNEL_NAME_RE.
export const CHANNEL_NAME_RE = /^[a-z0-9][a-z0-9._-]{0,79}$/;

// A Slack channel's name as Orc keeps it: lower case, without its #.
export const channelName = name => lower(name).trim().replace(/^#/, '');

// The Slack channels a pull request was posted in.
export function slackChannels(row) {
  return row?.slack?.channels || (row?.slack?.channel ? [row.slack.channel] : []);
}

export const inChannel = (row, channel) => slackChannels(row).some(own => channelName(own) === channelName(channel));

// A whole `owner/repo` name, as GitHub allows it.
export const REPO_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/;

// Whether the board loads pull requests from `repo`: every repository when
// its scope is All, otherwise one of its organizations or repositories.
export function repoInScope(scope, repo) {
  if (!scope || scope.mode !== 'selected') return true;
  const [owner] = lower(repo).split('/');
  return (scope.orgs || []).some(org => lower(org) === owner) || (scope.repos || []).some(name => lower(name) === lower(repo));
}

function reviewers(row, viewer) {
  const names = [...(row.requestedReviewers || []), ...(row.approvedBy || []), ...(row.changesRequestedBy || [])]
    .map(name => lower(name).replace(/^team:/, ''));
  if (row.reviewRequestedFromYou && viewer) names.push(lower(viewer));
  return names;
}

// Every filter you set must hold. Within a menu group any ticked option will
// do. `now` is passed in so a test can pin the clock.
export function matchesFilters(row, filters, { viewer = '', now = Date.now() } = {}) {
  const { advanced } = filters;
  if (filters.repo.length && !filters.repo.some(repo => lower(repo) === lower(row.repo))) return false;
  if (filters.author.length && !filters.author.includes(lower(row.author))) return false;
  if (filters.tag.length && !filters.tag.some(tag => hasTag(row, tag))) return false;
  if (filters.channel.length && !filters.channel.some(channel => inChannel(row, channel))) return false;
  if (filters.status.length && !STATUS_OPTIONS.some(option => filters.status.includes(option.id) && option.test(row))) return false;
  if (!updatedMatches(row.updatedAt, filters.updated, now)) return false;
  const title = lower(row.title);
  if (!words(advanced.words).every(word => title.includes(word))) return false;
  if (words(advanced.without).some(word => title.includes(word))) return false;
  if (advanced.repo && !lower(row.repo).includes(lower(advanced.repo))) return false;
  if (advanced.author && !lower(row.author).includes(person(advanced.author, viewer))) return false;
  if (advanced.reviewer) {
    const wanted = person(advanced.reviewer, viewer);
    if (!reviewers(row, viewer).some(name => name.includes(wanted))) return false;
  }
  if (advanced.ref && ![row.ticket?.ref, row.headRef].some(ref => lower(ref).includes(lower(advanced.ref)))) return false;
  return inRange(row.updatedAt, advanced);
}

// A run waiting to open its PR has no PR yet: no author, reviews or checks to
// look at. It matches on its repository and when it last changed, and any
// other filter leaves it out.
export function matchesRunFilters(run, filters, { now = Date.now() } = {}) {
  const { advanced } = filters;
  const prOnly = filters.author.length || filters.status.length || filters.tag.length || filters.channel.length
    || ['words', 'without', 'author', 'reviewer', 'ref'].some(key => advanced[key]);
  if (prOnly) return false;
  const project = lower(run.project);
  if (filters.repo.length && !filters.repo.some(repo => repoName(repo) === project)) return false;
  if (advanced.repo && !project.includes(repoName(advanced.repo))) return false;
  if (!updatedMatches(run.updatedAt, filters.updated, now)) return false;
  return inRange(run.updatedAt, advanced);
}

export function activeCount(filters) {
  return chips(filters).length;
}

// Each pull request once, however many lists it sits in.
export function uniqueRows(lists) {
  const seen = new Map();
  for (const row of lists.flat()) if (row?.url && !seen.has(row.url)) seen.set(row.url, row);
  return [...seen.values()];
}

const MENU_LIMIT = 8;

// The menu's options, each with how many pull requests on the page have it.
// The most common come first, You leads the authors, and a ticked option
// stays listed even when nothing on the page has it any more, so it can be
// unticked. Each long group shows its eight most common.
export function menuOptions(rows, filters, viewer = '') {
  const tally = (pick, ticked) => {
    const counts = new Map();
    for (const row of rows) {
      for (const key of [pick(row)].flat()) if (key) counts.set(key, (counts.get(key) || 0) + 1);
    }
    for (const key of ticked) if (!counts.has(key)) counts.set(key, 0);
    const sorted = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const shown = sorted.slice(0, MENU_LIMIT);
    for (const entry of sorted.slice(MENU_LIMIT)) if (ticked.includes(entry[0])) shown.push(entry);
    return shown.map(([value, count]) => ({ value, count, on: ticked.includes(value) }));
  };
  const me = lower(viewer);
  const author = tally(row => lower(row.author), filters.author)
    .map(option => ({ ...option, label: option.value === me ? 'You' : option.value }));
  const mine = author.findIndex(option => option.value === me);
  if (mine > 0) author.unshift(...author.splice(mine, 1));
  return {
    repo: tally(row => row.repo, filters.repo).map(option => ({ ...option, label: option.value })),
    author,
    tag: tally(slackTags, filters.tag).map(option => ({ ...option, label: option.value })),
    channel: tally(row => slackChannels(row).map(channelName), filters.channel).map(option => ({ ...option, label: `#${option.value}` })),
    status: STATUS_OPTIONS.map(option => ({
      value: option.id, label: option.label, on: filters.status.includes(option.id),
      count: rows.filter(option.test).length,
    })),
    updated: UPDATED_OPTIONS.map(option => ({ value: option.id, label: option.label, on: filters.updated === option.id })),
  };
}

const DATE_LABEL = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
export const dateLabel = date => DATE_LABEL.format(new Date(dayStart(date)));

function rangeText({ from, to }) {
  if (from && to) return `${dateLabel(from)} to ${dateLabel(to)}`;
  return from ? `from ${dateLabel(from)}` : `up to ${dateLabel(to)}`;
}

// What is applied, one chip each, in the order the menu and dialog list them.
// `remove` names what taking the chip off clears.
export function chips(filters, viewer = '') {
  const me = lower(viewer);
  const list = [];
  for (const repo of filters.repo) list.push({ group: 'Repository', label: repo, remove: { key: 'repo', value: repo } });
  for (const login of filters.author) list.push({ group: 'Author', label: login === me ? 'You' : login, remove: { key: 'author', value: login } });
  for (const id of filters.status) {
    list.push({ group: 'Status', label: STATUS_OPTIONS.find(option => option.id === id).label, remove: { key: 'status', value: id } });
  }
  for (const tag of filters.tag) list.push({ group: 'Slack tag', label: tag, remove: { key: 'tag', value: tag } });
  for (const channel of filters.channel) list.push({ group: 'Slack channel', label: `#${channel}`, remove: { key: 'channel', value: channel } });
  if (filters.updated !== 'any') {
    list.push({ group: 'Last updated', label: UPDATED_OPTIONS.find(option => option.id === filters.updated).label, remove: { key: 'updated' } });
  }
  for (const field of ADVANCED_FIELDS) {
    const value = filters.advanced[field.id];
    if (value) list.push({ group: field.chip, label: value, remove: { key: 'advanced', value: field.id } });
  }
  const { from, to } = filters.advanced;
  if (from || to) list.push({ group: 'Updated', label: rangeText({ from, to }), remove: { key: 'advanced', value: 'dates' } });
  return list;
}

// The state with one chip taken off, or one menu option flipped.
export function without(filters, { key, value }) {
  const next = normalizeFilters(filters);
  if (key === 'updated') next.updated = 'any';
  else if (key === 'advanced' && value === 'dates') Object.assign(next.advanced, { from: '', to: '' });
  else if (key === 'advanced') next.advanced[value] = '';
  else next[key] = next[key].filter(item => item !== value);
  return next;
}

export function toggled(filters, key, value) {
  const next = normalizeFilters(filters);
  if (key === 'updated') next.updated = value;
  else next[key] = next[key].includes(value) ? next[key].filter(item => item !== value) : [...next[key], value];
  return next;
}
