import { esc } from '/js/core.js';

export const e = value => esc(String(value ?? ''));
export const days = 'mon tue wed thu fri sat sun'.split(' ');
export const github = { ci: 'A GitHub Actions check fails', review: 'The author pushes commits',
  feedback: 'New review comments', main: 'CI fails after I merge' };
export const runEvents = {plan: 'Plan ready', completed: 'Run completed', failed: 'Run failed', merged: 'Run merged', attention: 'Needs input'};
export const triggers = { lifecycle: 'A plan or run changes', days: 'On selected days', once: 'Once', every: 'At an interval', meeting: 'Before a calendar meeting', watch: 'Watch until something happens', ...github };
export const actions = { page: 'Update a vault page', proposal: 'Propose a note', run: 'Start an Orc run',
  prompt: 'Prepare a draft', remind: 'Send a notification', release: 'Check Codex releases', models: 'Check new models',
  linear: 'Collect Linear updates', note: 'Leave a note', script: 'Run a script' };
export const languages = {bash: 'Bash', python: 'Python', typescript: 'TypeScript'};
export const access = {sandbox: 'Sandboxed', full: 'Full access'};
export const newScript = () => ({language: 'bash', access: 'sandbox', sites: []});
// A watch only starts plan runs, leaves notes and reminds: never ships, pushes or merges.
export const watchActions = ['run', 'note', 'remind'];
export const watchChecks = {pr: 'A pull request merges', command: 'A command succeeds'};
export const special = {ci: 'Recover failing CI', main: 'Check my merges', review: 'Verify my comments', feedback: 'Address review feedback'};
export const templates = {blank: 'Custom instructions', webhook: 'Run webhook', prep: '1:1 prep', meeting: 'Meeting notes', goals: 'Goal evidence',
  release: 'Codex releases', linear: 'Linear updates', remind: 'Reminder', models: 'New models', watch: 'Watch a pull request', ...special};
// What a notification's button can do, and how long Reminds me later waits.
export const DOES = {result: 'Opens this result', link: 'Opens a link', run: 'Starts an Orc run', automation: 'Runs an automation',
  later: 'Reminds me later', copy: 'Copies the text'};
export const WAITS = {'1h': 'In an hour', '3h': 'In three hours', tomorrow: 'Tomorrow at 09:00'};
export const status = {ran: 'Ran', failed: 'Failed', skipped: 'Skipped', running: 'Running', waiting: 'Waiting'};
const paths = {
  webhook: '<circle cx="6" cy="12" r="3"/><circle cx="18" cy="6" r="3"/><circle cx="18" cy="18" r="3"/><path d="m9 11 6-4M9 13l6 4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  meeting: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4m8-4v4M8 14h2m4 0h2m-8 3h2"/>',
  filter: '<path d="M3 5h18l-7 8v5l-4 2v-7L3 5Z"/>',
  page: '<rect x="3.5" y="4" width="17" height="15" rx="2"/><circle cx="12" cy="11.5" r="3.5"/><path d="M12 8v1.2M12 13.8V15M8.5 11.5h1.2M14.3 11.5h1.2M7 19v1.5M17 19v1.5"/>',
  ci: '<circle cx="6" cy="5" r="2.5"/><circle cx="6" cy="19" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M6 7.5v9M18 16.5V9q0-3-3-3h-3m3-3-3 3 3 3"/>',
  review: '<path d="M9 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3"/><rect x="9" y="3" width="6" height="4" rx="1.5"/><path d="m8 14 2.5 2.5L16 11"/>',
  feedback: '<path d="M6 18H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-8l-5 3zm2-9h8m-8 4h5"/>',
  release: '<path d="M3 3h9l9 9-9 9-9-9z"/><circle cx="8" cy="8" r="1.5"/>',
  main: '<path d="M3 12h5m8 0h5"/><circle cx="12" cy="12" r="4"/>',
  remind: '<path d="M5 17h14l-2-3V9a5 5 0 0 0-10 0v5l-2 3zm5 3h4"/>',
  watch: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  note: '<path d="M5 4h14v11l-5 5H5zM14 20v-5h5"/>',
  script: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7 9 3 3-3 3m6 0h4"/>',
  linear: '<circle cx="12" cy="12" r="9"/><path d="m5 7 12 12M4 12l8 8"/>',
  prompt: '<path d="M4 20h4L19.5 8.5l-4-4L4 16v4Zm9.5-13.5 4 4"/>',
  models: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Zm0 9 8-4.5M12 12v9m0-9L4 7.5"/>',
  run: '<path d="M7 4.5v15L19 12 7 4.5Z"/>',
  plus: '<path d="M5 12h14M12 5v14"/>', down: '<path d="m6 9 6 6 6-6"/>',
  back: '<path d="M20 12H4m7-7-7 7 7 7"/>', ran: '<path d="m5 12 4 4L19 6"/>',
  failed: '<path d="m6 6 12 12M18 6 6 18"/>', skipped: '<path d="M5 12h14"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.8"/><path d="m16 16 4.5 4.5"/>',
};
export const icon = key => `<svg viewBox="0 0 24 24" aria-hidden="true">${paths[key] || paths.clock}</svg>`;
export const fold = `<span class="fold">${icon('down')}</span>`;
export const back = `<a class="back" href="#automations">${icon('back')} Automations</a>`;
export const options = (choices, selected) => Object.entries(choices).map(([value, label]) =>
  `<option value="${e(value)}" ${selected === value ? 'selected' : ''}>${e(label)}</option>`).join('');
export const checked = value => value ? 'checked' : '';
export const select = (label, key, choices, selected, locked = false) =>
  `<label>${e(label)}<orc-select aria-label="${e(label)}" data-field="${key}" ${locked ? 'disabled' : ''}>${options(choices, selected)}</orc-select></label>`;
export const input = (label, key, value, type = 'text') =>
  `<label>${e(label)}<input type="${type}" data-field="${key}" value="${e(value)}"></label>`;

export function template(id, data) {
  const vault = Object.keys(data.vaults)[0] || '';
  const page = text => ({type: 'page', vault, text});
  const rule = {title: templates[id] || '', enabled: true, filters: [], project: '', history: [],
    trigger: {type: 'days', days: ['mon'], times: ['09:00']}, actions: [{type: 'prompt', text: ''}]};
  if (id in special) return {...rule, trigger: {type: id}, actions: [{type: id, text: ''}]};
  switch (id) {
    case 'webhook': return {...rule, trigger: {type: 'lifecycle', events: Object.keys(runEvents), repos: []},
      actions: [{type: 'webhook', url: '', auth: 'none'}]};
    case 'prep': return {...rule, title: 'Prepare my 1:1', trigger: {type: 'meeting', minutes: 15},
      filters: [{field: 'title', value: '1:1'}],
      actions: [page('Bring forward open actions from our last 1:1. Add what I shipped since then, link the PRs and suggest three talking points. Flag goals that need a decision.')]};
    case 'meeting': return {...rule, title: 'Prepare meeting notes', trigger: {type: 'meeting', minutes: 15},
      actions: [page('Prepare an agenda, open questions and follow-ups from our last meeting.') ]};
    case 'goals': return {...rule, title: 'Collect evidence for goals', trigger: {type: 'days', days: ['fri'], times: ['10:00']},
      actions: [{type: 'proposal', vault, text: 'Connect shipped work to my goals. Include evidence and source links.'}]};
    case 'linear': return {...rule, title: 'Prepare a Linear update', actions: [{type: 'linear', scope: 'team', value: ''},
      {type: 'prompt', text: 'Draft a concise Linear update with progress, blockers and next steps. Link each issue.'}]};
    case 'release': return {...rule, title: 'Check for Codex updates', actions: [{type: 'release'}], notify: true};
    case 'models': return {...rule, trigger: {type: 'every', minutes: 360}, actions: [{type: 'models'}], notify: true};
    case 'remind': return {...rule, title: '', actions: [{type: 'remind', text: ''}]};
    case 'watch': return {...rule, title: 'Watch a pull request', trigger: watchTrigger(),
      actions: [{type: 'run', text: 'Plan the follow-up now that this pull request has merged.'}], otherwise: []};
    default: return {...rule, title: ''};
  }
}

export const watchTrigger = () => ({type: 'watch', minutes: 120, check: {type: 'pr', url: ''}});

const every = minutes => minutes % 1440 === 0 ? (minutes === 1440 ? 'day' : `${minutes / 1440} days`)
  : minutes % 60 === 0 ? (minutes === 60 ? 'hour' : `${minutes / 60} hours`) : `${minutes} minutes`;

export function watched(check = {}) {
  if (check.type === 'command') return 'the command succeeds';
  const pull = check.repo ? `${check.repo}#${check.number}`
    : (check.url || '').replace(/^https:\/\/github\.com\//, '').replace('/pull/', '#');
  return `${pull || 'a pull request'} merges`;
}

export function when(rule) {
  const t = rule.trigger;
  if (t.type === 'watch') return `Every ${every(t.minutes)} until ${watched(t.check)}`;
  if (t.type === 'lifecycle') return t.events.length === Object.keys(runEvents).length
    ? 'All run events' : t.events.map(key => runEvents[key]).join(', ') || 'Choose an event';
  if (t.type === 'meeting') return `${t.minutes} min before ${rule.filters[0]?.value === '1:1' ? 'a 1:1' : 'a meeting'}`;
  if (t.type === 'days') return `${t.days.length === 7 ? 'Daily' : t.days.join() === 'mon,tue,wed,thu,fri' ? 'Weekdays' : t.days.map(d => d[0].toUpperCase() + d.slice(1)).join(', ')} at ${t.times.join(', ')}`;
  if (t.type === 'every') return `Every ${t.minutes} minutes`;
  if (t.type === 'once') return 'Once';
  return github[t.type] || t.label;
}

// Built from their parts, as notices.py builds them: each browser engine
// punctuates its own dates differently, and a preview has to match what is sent.
const DAYS = 'Monday Tuesday Wednesday Thursday Friday Saturday Sunday'.split(' ');
const MONTHS = 'January February March April May June July August September October November December'.split(' ');
const weekday = date => DAYS[(date.getDay() + 6) % 7], month = date => MONTHS[date.getMonth()];
export const timeText = at => { const date = new Date(at); return [date.getHours(), date.getMinutes()].map(n => String(n).padStart(2, '0')).join(':'); };
export const shortDay = at => { const date = new Date(at); return `${date.getDate()} ${month(date).slice(0, 3)}`; };
export const dayText = at => { const date = at ? new Date(at) : new Date(); return `${weekday(date)} ${date.getDate()} ${month(date)}`; };
export const dateText = at => at ? `${weekday(new Date(at)).slice(0, 3)} ${shortDay(at)}, ${timeText(at)}` : '';
// A run's own key. The ones a vault keeps have no id.
export const runKey = row => row?.id || row?.at || '';
export const relative = at => {
  const minutes = Math.floor((Date.now() - new Date(at)) / 60000);
  return minutes < 1 ? 'Just now' : minutes < 60 ? `${minutes} min ago` : minutes < 1440 ? `${Math.floor(minutes / 60)}h ago` : dateText(at);
};
export const scope = (rule, data) => {
  if (rule.campaignName) return rule.campaignName + ' project';
  const first = rule.actions[0];
  if (first.type === 'webhook') return 'Webhook · ' + (rule.trigger.repos.join(', ') || 'All repositories');
  if (first.vault) return (data.vaults[first.vault] || first.vault) + ' vault';
  if (rule.project) return rule.project.split('/').pop();
  if (first.type === 'linear') return `Linear · ${first.value}`;
  return ({release: 'Codex CLI', prompt: 'Scheduled prompt', remind: 'Reminder', script: 'Script', builtin: 'Assistant'})[first.type] || actions[first.type];
};
