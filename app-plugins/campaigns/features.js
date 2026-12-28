// What the Projects screen, a project's page and a feature's page say the same way:
// a deadline, a count of runs, a count of things.
import { esc } from '/js/core.js';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SOON_DAYS = 7;

const VIEW_KEY = 'orc.projects.view';
// Folders or a list: one choice for the Projects screen and every project's page.
export function chosenView() {
  try { return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'folders'; } catch { return 'folders'; }
}
export function chooseView(view) {
  try { localStorage.setItem(VIEW_KEY, view === 'list' ? 'list' : 'folders'); } catch {}
}

// A project goes by its path, which no feature's id can look like. `tab` is one
// of its own screens: page, features or sprint.
export const projectHref = (path, tab = '') => '#campaigns/' + encodeURIComponent(path) + (tab && '/' + tab);

export const plural = (count, one, many = one + 's') => `${count} ${count === 1 ? one : many}`;

// A YYYY-MM-DD as a local day, so "today" does not shift with the time zone.
function localDay(text) {
  const [year, month, day] = String(text).slice(0, 10).split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function dayLabel(text) {
  const date = localDay(text);
  return Number.isNaN(date.getTime()) ? '' : `${DAYS[date.getDay()]} ${date.getDate()} ${MONTHS[date.getMonth()]}`;
}

// A deadline as words and a tone: overdue, due within a week, or later.
export function due(date, now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((localDay(date) - today) / 86400000);
  if (days < 0) return { tone: 'bad', text: `Overdue by ${plural(-days, 'day')}` };
  const when = `Due ${dayLabel(date)}`;
  if (days === 0) return { tone: 'warn', text: `${when} · today` };
  if (days <= SOON_DAYS) return { tone: 'warn', text: `${when} · in ${plural(days, 'day')}` };
  return { tone: '', text: when };
}

export function dueHtml(deadline, now) {
  if (!deadline?.date) return '<span class="pf-quiet">No date</span>';
  const { tone, text } = due(deadline.date, now);
  return tone ? `<span class="pf-tag pf-${tone}">${esc(text)}</span>` : `<span class="pf-num">${esc(text)}</span>`;
}

// Runs still moving: the ones working and the ones waiting on you.
export function runsHtml(working, needsYou, none = 'None') {
  const parts = [
    working ? `<span class="pf-state pf-work"><i class="pf-dot"></i>${working} working</span>` : '',
    needsYou ? `<span class="pf-state pf-gate"><i class="pf-dot"></i>${plural(needsYou, 'needs you', 'need you')}</span>` : '',
  ].join('');
  return parts || `<span class="pf-quiet">${esc(none)}</span>`;
}

export function progressText(feature) {
  const linear = feature.linear;
  if (linear?.issuesTotal) return `${linear.issuesDone || 0} of ${plural(linear.issuesTotal, 'issue')}`;
  const { total, merged } = feature.runCounts || {};
  return total ? `${merged || 0} of ${plural(total, 'run')} merged` : 'No runs yet';
}

// macOS reaches /tmp and /var through /private, so a path saved either way is the same folder.
const folder = path => String(path || '').replace(/^\/private(?=\/(tmp|var)\/)/, '').replace(/\/+$/, '');
export const sameFolder = (a, b) => Boolean(a && b) && folder(a) === folder(b);
// The project a page's address names.
export const projectAt = (data, address) => (data?.overview || []).find(row => row.path === address || row.real === address);

// A date input reports a change as soon as every part holds a digit, so a year
// still being typed arrives as 0002 or 0202. Only a whole year is a date to keep.
export const wholeDate = value => /^[2-9]\d{3}-\d{2}-\d{2}$/.test(value || '');

// The features of one project row. `path` is the project's folder as Settings
// files it (~/code/app) and `real` its full path, as a feature stores it.
export function featuresOf(features, { path, real }) {
  const wanted = new Set([path, real].filter(Boolean).map(folder));
  return (features || []).filter(feature => (feature.realRepos || feature.repos || []).some(repo => wanted.has(folder(repo))));
}
