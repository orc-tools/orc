// The Linear sprint of the team the user is in: what to pick up next, then the
// sprint itself, by state or by project.
import { esc } from '/js/core.js';
import { plural } from './features.js';
import { icon } from './library.js';

const VIEW_KEY = 'orc.projects.sprint';
const PRIORITIES = ['No priority', 'Urgent', 'High priority', 'Medium priority', 'Low priority'];
const DAY_MS = 86400000;
// A longer column folds the rest away, so what is done never buries what is not.
const COLUMN_SHOWS = 8;

export function sprintView() {
  try { return localStorage.getItem(VIEW_KEY) === 'projects' ? 'projects' : 'columns'; } catch { return 'columns'; }
}
export function keepSprintView(view) {
  try { localStorage.setItem(VIEW_KEY, view); } catch {}
}

// Linear's own marks: three bars, filled to the priority, and a square for urgent.
function priorityMark(level) {
  const shape = level === 1
    ? '<path fill-rule="evenodd" d="M3 1.5h10A1.5 1.5 0 0 1 14.5 3v10a1.5 1.5 0 0 1-1.5 1.5H3A1.5 1.5 0 0 1 1.5 13V3A1.5 1.5 0 0 1 3 1.5Zm4.2 3 .2 4.7h1.2l.2-4.7Zm.8 6a.9.9 0 1 0 0 1.8.9.9 0 0 0 0-1.8Z"/>'
    : [[2, 9.5, 4.5], [6.5, 6.5, 7.5], [11, 3, 11]].map(([x, y, tall], index) =>
      `<rect x="${x}" y="${y}" width="3" height="${tall}" rx="1"${level && index < 5 - level ? '' : ' opacity=".3"'}/>`).join('');
  return `<svg class="sp-priority${level === 1 ? ' is-urgent' : ''}" width="14" height="14" viewBox="0 0 16 16" fill="currentColor" role="img" aria-label="${PRIORITIES[level] || PRIORITIES[0]}">${shape}</svg>`;
}

const initials = name => name.split(/\s+/).filter(Boolean).map(word => [...word][0]).filter((_, index, all) => !index || index === all.length - 1).join('').toUpperCase();
const assignee = issue => issue.assignee
  ? `<span class="sp-who${issue.mine ? ' is-mine' : ''}" title="${esc(issue.assignee)}" role="img" aria-label="${issue.mine ? 'Yours' : esc(issue.assignee)}">${esc(initials(issue.assignee))}</span>`
  : '<span class="sp-who is-nobody" title="Nobody has it" role="img" aria-label="Nobody has it"></span>';
const start = issue => `<button type="button" class="cmp-btn cmp-btn-compact" data-start-issue="${esc(issue.id)}" aria-label="Start a run on ${esc(issue.id)}">Start</button>`;
const link = issue => `<a class="sp-title" href="${esc(issue.url)}" target="_blank" rel="noopener noreferrer">${esc(issue.title)}</a>`;

function issueRow(issue, { state = false } = {}) {
  const facts = [issue.id, issue.blockedBy.length ? `Blocked by ${issue.blockedBy.join(', ')}` : '', state ? issue.state : issue.project].filter(Boolean);
  return `<li class="sp-issue${issue.mine ? ' is-mine' : ''}">${link(issue)}
    <span class="sp-facts">${priorityMark(issue.priority)}<span>${facts.map(esc).join(' · ')}</span></span>
    ${start(issue)}${assignee(issue)}</li>`;
}

function column(name, issues, row, count = String(issues.length)) {
  const rows = issues.map(row);
  return `<section class="sp-column"><h3>${esc(name)}<span class="pf-num">${count}</span></h3>
    ${rows.length ? `<ul role="list">${rows.slice(0, COLUMN_SHOWS).join('')}</ul>` : '<p class="pf-quiet">Nothing here</p>'}
    ${rows.length > COLUMN_SHOWS ? `<details><summary>${rows.length - COLUMN_SHOWS} more</summary><ul role="list">${rows.slice(COLUMN_SHOWS).join('')}</ul></details>` : ''}</section>`;
}

const byState = sprint => sprint.columns.map(({ name, issues }) => column(name, issues, issue => issueRow(issue)));

// Each project with what is still open first, the one with most of it leading.
function byProject(sprint) {
  const groups = new Map();
  for (const { type, issues } of sprint.columns) {
    for (const issue of issues) {
      const name = issue.project || 'No project';
      if (!groups.has(name)) groups.set(name, { open: [], done: [] });
      groups.get(name)[type === 'completed' ? 'done' : 'open'].push(issue);
    }
  }
  return [...groups].sort(([, a], [, b]) => b.open.length - a.open.length).map(([name, { open, done }]) =>
    column(name, [...open.reverse(), ...done], issue => issueRow(issue, { state: true }), `${done.length} of ${open.length + done.length}`));
}

const day = at => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
function timeLeft({ startsAt, endsAt }, now = Date.now()) {
  if (!startsAt || !endsAt) return '';
  const left = Math.ceil((new Date(endsAt) - now) / DAY_MS);
  return `${day(startsAt)} to ${day(endsAt)} · ${left > 1 ? `${left} days left` : left === 1 ? 'last day' : 'over'}`;
}

// The sprint as one bar: a piece for each state, as wide as what it holds.
function progressBar({ columns, done, total }) {
  const pieces = [...columns].reverse().filter(row => row.issues.length)
    .map(row => `<i class="is-${row.type}" style="flex-grow:${row.issues.length}" title="${esc(row.name)}: ${row.issues.length}"></i>`).join('');
  return `<div class="sp-progress" role="img" aria-label="${done} of ${plural(total, 'issue')} done">${pieces}</div>`;
}

export function sprintHtml(sprint) {
  const { team, teams, columns, next, done, total, name } = sprint;
  const view = sprintView();
  const pick = `<orc-select size="compact" data-sprint-team aria-label="Team">${(teams.some(row => row.key === team.key) ? teams : [team, ...teams])
    .map(row => `<option value="${esc(row.key)}"${row.key === team.key ? ' selected' : ''}>${esc(row.name)}</option>`).join('')}</orc-select>`;
  if (!columns.length) {
    return `<div class="pf-page sp-page"><header class="sp-head">${pick}</header>
      <p class="pj-empty">${esc(team.name)} has no sprint running in Linear. Its next one shows here once it starts.</p></div>`;
  }
  const [first, ...rest] = next;
  const upNext = first ? `<ol class="sp-next" role="list">
      <li class="sp-first">${link(first)}<span class="sp-facts">${priorityMark(first.priority)}<span>${[first.id, first.why, first.project].filter(Boolean).map(esc).join(' · ')}</span></span>
        <button type="button" class="cmp-btn cmp-btn-primary" data-start-issue="${esc(first.id)}">${icon('plus')}Start a run</button></li>
      ${rest.map(issue => `<li>${link(issue)}<span class="sp-facts">${priorityMark(issue.priority)}<span>${esc(issue.id)} · ${esc(issue.why)}</span></span>${start(issue)}</li>`).join('')}</ol>`
    : '<p class="pf-quiet">Nothing is waiting for you in this sprint.</p>';
  return `<div class="pf-page sp-page">
    <header class="sp-head">${pick}<h2>${esc(name)}</h2><p>${esc(timeLeft(sprint))}</p>
      <span class="sp-done"><b>${done}</b> of ${total} done</span>${progressBar(sprint)}</header>
    <section aria-labelledby="sp-next-title"><h2 id="sp-next-title">Pick up next</h2>${upNext}</section>
    <section aria-labelledby="sp-board-title"><div class="pf-section-head"><h2 id="sp-board-title">The sprint</h2>
      <div class="pf-view" role="group" aria-label="Group by">${[['columns', 'States'], ['projects', 'Projects']].map(([value, label]) =>
    `<button type="button" data-sprint-view="${value}" aria-pressed="${view === value}">${label}</button>`).join('')}</div></div>
      <div class="sp-board is-${view}">${(view === 'projects' ? byProject(sprint) : byState(sprint)).join('')}</div></section>
  </div>`;
}

export function sprintProblem(error) {
  return `<div class="pf-page"><div class="sp-problem" role="alert">${error.code === 'linear_key_missing'
    ? `<h2>Your team’s sprint goes here</h2><p>Connect Linear and Orc finds your team by itself. You see what to pick up next, then the whole sprint.</p>
      <a class="cmp-btn cmp-btn-primary" href="#settings/account/secrets">Add your Linear key</a>`
    : `<h2>Linear did not answer</h2><p>${esc(error.message)}</p><button type="button" class="cmp-btn" data-sprint-retry>Try again</button>`}</div></div>`;
}

/** The issue `id` names in this sprint, as the start of a new conversation. */
export function issuePrompt(sprint, id) {
  const issue = [...sprint.next, ...sprint.columns.flatMap(row => row.issues)].find(row => row.id === id);
  return `${issue.id}: ${issue.title}\n${issue.url}`;
}
