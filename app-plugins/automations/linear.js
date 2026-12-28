// What there is in Linear to pick from, for the blocks and the trigger that name something there.
import { e, options, picker } from './rules.js';

// Nothing, until Orc has asked Linear. What a picker saved shows meanwhile.
export const NO_LISTS = {teams: {}, statuses: {}, projects: {}, people: {}};

const same = (one, other) => one.toLowerCase() === other.toLowerCase();
// A name somebody gave Claude stands for the same thing as the key or ID that a picker saves.
const found = (rows, saved) => saved && Object.entries(rows).find(([value, label]) => same(value, saved) || same(label, saved))?.[0];
const byName = names => Object.fromEntries([...new Set(names)].map(name => [name, name]));
const inTeam = ({teams, statuses}, team) => byName(statuses[found(teams, team)] || []);
// The statuses an issue can have: its own team's when its number says which that is, or every team's.
function forIssue(lists, {issue = ''}) {
  const own = inTeam(lists, issue.match(/(?:^|\s|\/issue\/)([a-z]\w*)-\d+\b/i)?.[1]);
  return Object.keys(own).length ? own : byName(Object.values(lists.statuses).flat());
}

// Each picker: its label, what it says while nothing is picked, the key it saves under, where it keeps the name that goes with that, and its rows.
const PICKERS = {
  team: ['Team', 'Choose a team', 'team', 'teamName', ({teams}) => teams],
  project: ['Project', 'Choose a project', 'project', 'projectName', ({projects}) => projects],
  first: ['Status', 'The team’s first status', 'status', '', (lists, {team}) => inTeam(lists, team)],
  status: ['New status', 'Choose a status', 'status', '', forIssue],
  person: ['Assignee', 'Nobody', 'assignee', 'assigneeName', ({people}) => ({me: 'Me', ...people})],
  // Linear issues reads a project by its name.
  readTeam: ['Team', 'Choose a team', 'value', 'valueName', ({teams}) => teams],
  readProject: ['Project', 'Choose a project', 'value', '', ({projects}) => byName(Object.values(projects))],
};

function shown(kind, row, lists) {
  const [, none, key, name, read] = PICKERS[kind], rows = read(lists, row), saved = row[key] || '', at = found(rows, saved);
  return [{'': none, ...(saved && !at ? {[saved]: row[name] || saved} : {}), ...rows}, at || saved];
}

// `row` is the block or the trigger it belongs to, which `path` leads to.
export const linearPicker = (kind, path, row, lists) => {
  const [label, , key] = PICKERS[kind];
  return picker(label, `${path}.${key}`, ...shown(kind, row, lists), `data-linear="${e(kind)}"`);
};

// Its rows again, once Linear has said what there is.
export const relist = (el, row, lists) => { el.innerHTML = options(...shown(el.dataset.linear, row, lists)); };

// What else a pick changes: the name kept beside it, and a status that the new team doesn't have.
export function picked(el, row, lists) {
  const {linear: kind} = el.dataset, [, , , name] = PICKERS[kind];
  if (name) row[name] = el.value && el.selectedOptions[0].textContent.trim();
  if (kind === 'team' && row.status && lists.statuses[row.team] && !found(inTeam(lists, row.team), row.status)) row.status = '';
}
