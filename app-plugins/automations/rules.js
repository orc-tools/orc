import { FIGMA_MARK_SVG, LINEAR_MARK_SVG, NOTION_MARK_SVG, SLACK_MARK_SVG } from '/js/agent-marks.js';
import { github, runEvents } from '/js/automation-words.js';
import { esc } from '/js/core.js';
import { PLUG_SHAPES, RUN_SHAPES, VAULT_SHAPES } from '/js/post-card.js';
import { GITHUB_MARK_SVG } from '/js/pr-badge.js';

export const e = value => esc(String(value ?? ''));
export const days = 'mon tue wed thu fri sat sun'.split(' ');
export { github, runEvents, watched, when } from '/js/automation-words.js';
export const triggers = { lifecycle: 'A plan or run changes', days: 'On selected days', once: 'Once', every: 'At an interval', meeting: 'Before a calendar meeting',
  slack: 'A message arrives in Slack', mention: 'Somebody tags me in Slack', issue: 'A Linear issue changes', watch: 'Watch until something happens', ...github };
// These start when something arrives in a service, which Orc finds by looking there.
export const ARRIVES = new Set(['slack', 'mention', 'issue']);
// The ones a message in Slack starts, so they can answer in its thread.
export const HEARD = new Set(['slack', 'mention']);
export const actions = { page: 'Update a vault page', proposal: 'Propose a note', run: 'Start an Orc run',
  prompt: 'Prepare a draft', remind: 'Send a notification', release: 'Check Codex releases', models: 'Check new models',
  channel: 'Collect what was said in a Slack channel', linear: 'Collect Linear updates', pulls: 'Collect the pull requests that involve you',
  meetings: 'Collect today’s meetings', runs: 'Collect your Orc runs', figma: 'Collect new comments on a Figma file', rota: 'Look for a name on a rota', lookup: 'Read something with an MCP tool',
  banner: 'Show a banner over the prompt', board: 'Keep a vault’s live page up to date', note: 'Leave a note', script: 'Run a script',
  slack: 'Post a message to Slack', change: 'Create or change something in Linear', notion: 'Create a Notion page', act: 'Do something with an MCP tool' };
// Blocks that write where other people see it, or may change something there. Each one waits for its own press.
export const POSTS = new Set(['slack', 'change', 'notion', 'act']);
// Where a Slack message goes, once a message in Slack is what starts the automation.
export const GOES = {new: 'A new message', thread: 'A reply in the thread'};
// A reply belongs in the thread it answers, which is in the channel that started this.
export const channelOf = (action, rule) => action.goes === 'thread' ? rule.trigger.channel : action.channel;
// What can happen to a Linear issue that starts an automation, what a Linear change does, and how a project can be doing.
export const ISSUE_EVENTS = {created: 'It is created', status: 'Its status changes', assigned: 'It is assigned to me', comment: 'Somebody comments on it'};
export const CHANGES = {create: 'Create an issue', comment: 'Comment on an issue', status: 'Change an issue’s status', update: 'Post a project update'};
export const HEALTH = {onTrack: 'On track', atRisk: 'At risk', offTrack: 'Off track'};
// A field has no words before a run gives it some, so it shows as its name in brackets.
export const unfilled = text => String(text || '').replace(/{{\s*([^{}]+?)\s*}}/g, '[$1]').trim();
// The tool of a server in MCP client that a block uses, or what is still to choose.
export const toolAt = ({server, serverName, tool, toolName}) => tool ? `${serverName}: ${toolName}` : server ? 'Choose a tool' : 'Choose a server and a tool';
// The name in a link, as words. notices.py reads the links below the same way.
const slugWords = slug => { try { return decodeURIComponent(slug || '').replace(/[-\s]+/g, ' ').trim(); } catch { return ''; } };
// What the file in Figma that a link leads to is called there, or null for any other link.
const FILE = /^https:\/\/(?:www\.)?figma\.com\/(?:design|file|proto|board|slides|deck|make)\/[0-9a-z]{22,128}(?:\/branch\/[0-9a-z]{22,128})?(?:\/([^/?#]*))?(?:[/?#].*)?$/i;
export function fileName(link) {
  const found = String(link || '').trim().match(FILE);
  return found && (slugWords(found[1]) || 'A Figma file');
}
// The same for a page in Notion. A link to a database there leads to no page.
const PAGE_ID = '[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}';
const PAGE = new RegExp(`^https://(?:[\\w-]+\\.)*notion\\.(?:so|site|com)/(?:[^?#]*/)?([^/?#]*?)-?${PAGE_ID}/?(?:\\?([^#]*))?(?:#.*)?$`, 'i');
const BESIDE = new RegExp(`(?:^|&)p=${PAGE_ID}(?:&|$)`, 'i');
export function pageName(link) {
  const [found, slug, query = ''] = String(link || '').trim().match(PAGE) || [];
  if (!found || !BESIDE.test(query) && /(?:^|&)v=/.test(query)) return null;
  return !BESIDE.test(query) && slugWords(slug) || 'Notion';
}
// What a Linear change is set to do, or what is still to choose.
export function changeTo({does, issue, status, team, teamName, project, projectName}) {
  if (does === 'create') return team ? `Create an issue in ${teamName || team}` : 'Choose a team';
  if (does === 'update') return project ? `Post an update on ${projectName || project}` : 'Choose a project';
  const on = unfilled(issue);
  if (!on) return 'Say which issue';
  return does === 'comment' ? `Comment on ${on}` : status ? `Move ${on} to ${status}` : 'Choose a status';
}
export const languages = {bash: 'Bash', python: 'Python', typescript: 'TypeScript'};
export const access = {sandbox: 'Sandboxed', full: 'Full access'};
export const newScript = () => ({language: 'bash', access: 'sandbox', sites: []});
// A watch only starts plan runs, leaves notes, reminds and writes what waits for a press: never ships, pushes or merges.
export const watchActions = ['run', 'note', 'remind', ...POSTS];
export const watchChecks = {pr: 'A pull request merges', command: 'A command succeeds'};
export const special = {ci: 'Recover failing CI', main: 'Check my merges', review: 'Verify my comments', feedback: 'Address review feedback'};
export const templates = {blank: 'Custom instructions', webhook: 'Run webhook', prep: '1:1 prep', meeting: 'Meeting notes', goals: 'Goal evidence',
  release: 'Codex releases', linear: 'Linear updates', remind: 'Reminder', models: 'New models', watch: 'Watch a pull request', ...special};
// What a notification's button can do, and how long Reminds me later waits.
export const DOES = {result: 'Opens this result', link: 'Opens a link', terminal: 'Opens a terminal with a command', run: 'Starts an Orc run', compose: 'Fills in a prompt', automation: 'Runs an automation',
  on: 'Turns automations on for today', header: 'Sets a Slack header', later: 'Reminds me later', copy: 'Copies the text'};
// The line a Set header button writes until somebody changes it, and the hours of a working day.
export const HEADER_LINE = '{me} {from} - {to} {zone}', DAY = {from: '09:00', to: '18:00'};
// Which messages of a channel and which issues of a team a Collect block reads.
export const READING = {new: 'What is new since it last ran', day: 'All of today, with who has replied'};
export const STAGES = {'': 'Any that changed', triage: 'Waiting in triage', backlog: 'Waiting in the backlog', unstarted: 'Not started', started: 'In progress'};
export const ART = {'': 'None', ring: 'Lifebuoy'};
export const WAITS = {'1h': 'In an hour', '3h': 'In three hours', tomorrow: 'Tomorrow at 09:00'};
export const status = {ran: 'Ran', failed: 'Failed', skipped: 'Skipped', running: 'Running', waiting: 'Waiting', held: 'Waiting for you'};
// How a run is doing. The alert for what one look left waits for a press, as a post does.
export const stateOf = row => row.left && row.needs ? 'held' : row.status;
export const isVault = rule => Boolean(rule.id?.startsWith('vault:'));
// Orc's own automations, and a project's, are changed where they were made.
export const isFixed = rule => rule.trigger.type === 'builtin' || Boolean(rule.id?.startsWith('campaign:'));
const paths = {
  webhook: '<circle cx="6" cy="12" r="3"/><circle cx="18" cy="6" r="3"/><circle cx="18" cy="18" r="3"/><path d="m9 11 6-4M9 13l6 4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  meeting: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4m8-4v4M8 14h2m4 0h2m-8 3h2"/>',
  filter: '<path d="M3 5h18l-7 8v5l-4 2v-7L3 5Z"/>',
  page: VAULT_SHAPES,
  ci: '<circle cx="6" cy="5" r="2.5"/><circle cx="6" cy="19" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M6 7.5v9M18 16.5V9q0-3-3-3h-3m3-3-3 3 3 3"/>',
  review: '<path d="M9 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3"/><rect x="9" y="3" width="6" height="4" rx="1.5"/><path d="m8 14 2.5 2.5L16 11"/>',
  feedback: '<path d="M6 18H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-8l-5 3zm2-9h8m-8 4h5"/>',
  release: '<path d="M3 3h9l9 9-9 9-9-9z"/><circle cx="8" cy="8" r="1.5"/>',
  main: '<path d="M3 12h5m8 0h5"/><circle cx="12" cy="12" r="4"/>',
  remind: '<path d="M5 17h14l-2-3V9a5 5 0 0 0-10 0v5l-2 3zm5 3h4"/>',
  watch: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  note: '<path d="M5 4h14v11l-5 5H5zM14 20v-5h5"/>',
  script: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7 9 3 3-3 3m6 0h4"/>',
  prompt: '<path d="M4 20h4L19.5 8.5l-4-4L4 16v4Zm9.5-13.5 4 4"/>',
  models: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Zm0 9 8-4.5M12 12v9m0-9L4 7.5"/>',
  run: RUN_SHAPES,
  lookup: PLUG_SHAPES,
  rota: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4m8-4v4m-7 9 2.2 2.2L15.5 13.5"/>',
  banner: '<rect x="3" y="4" width="18" height="7" rx="2"/><path d="M3 16h18M3 20h11"/>',
  board: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4M7 12h2l2-4 2.5 5 1.5-3h2"/>',
  runs: '<path d="M4 6h10M4 12h7M4 18h7"/><path d="m15 12 5 3-5 3z"/>',
  plus: '<path d="M5 12h14M12 5v14"/>', down: '<path d="m6 9 6 6 6-6"/>',
  back: '<path d="M20 12H4m7-7-7 7 7 7"/>', ran: '<path d="m5 12 4 4L19 6"/>',
  failed: '<path d="m6 6 12 12M18 6 6 18"/>', skipped: '<path d="M5 12h14"/>',
  more: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.8"/><path d="m16 16 4.5 4.5"/>',
};
// A service's own mark, in its own colours.
const marks = {slack: SLACK_MARK_SVG, mention: SLACK_MARK_SVG, channel: SLACK_MARK_SVG, linear: LINEAR_MARK_SVG, change: LINEAR_MARK_SVG, issue: LINEAR_MARK_SVG, notion: NOTION_MARK_SVG, pulls: GITHUB_MARK_SVG,
  figma: FIGMA_MARK_SVG};
const drawnAs = {meetings: 'meeting', act: 'lookup'};
export const icon = key => marks[key]?.replace('<svg ', '<svg data-solid ') || `<svg viewBox="0 0 24 24" aria-hidden="true">${paths[drawnAs[key] || key] || paths.clock}</svg>`;
// The triggers with a mark of their own. The others are a time, or a run of Orc's.
export const hasMark = type => type in github || ARRIVES.has(type) || ['meeting', 'watch'].includes(type);
export const fold = `<span class="fold">${icon('down')}</span>`;
export const back = `<a class="back" href="#automations">${icon('back')} Automations</a>`;
export const options = (choices, selected) => Object.entries(choices).map(([value, label]) =>
  `<option value="${e(value)}" ${selected === value ? 'selected' : ''}>${e(label)}</option>`).join('');
export const checked = value => value ? 'checked' : '';
export const select = (label, key, choices, selected, locked = false, extra = '') =>
  `<label>${e(label)}<orc-select aria-label="${e(label)}" data-field="${key}" ${locked ? 'disabled' : ''} ${extra}>${options(choices, selected)}</orc-select></label>`;
// A long list, with its own search.
export const picker = (label, key, choices, selected, extra = '') =>
  `<label>${e(label)}<orc-select searchable ${extra} aria-label="${e(label)}" data-field="${key}">${options(choices, selected)}</orc-select></label>`;
// Slack has more channels than the page is sent, so what is typed here is looked up there.
export const channelPicker = (key, data, selected, locked = false) => {
  const names = new Set([selected, ...data.slack?.channels || []].filter(Boolean));
  return picker('Channel', key, {'': 'Choose a channel', ...Object.fromEntries([...names].map(name => [name, '#' + name]))}, selected, `data-channels ${locked ? 'disabled' : ''}`);
};
export const input = (label, key, value, type = 'text', hint = '') =>
  `<label>${e(label)}<input type="${type}" data-field="${key}" value="${e(value)}" ${hint && `placeholder="${e(hint)}"`}></label>`;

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
    case 'linear': return {...rule, title: 'Prepare a Linear update', actions: [{type: 'linear', name: 'Linear issues', scope: 'team', value: ''},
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
  if (rule.campaignName) return rule.campaignName + ' vault';
  const first = rule.actions[0];
  if (first.type === 'webhook') return 'Webhook · ' + (rule.trigger.repos.join(', ') || 'All repositories');
  if (first.vault) return (data.vaults[first.vault] || first.vault) + ' vault';
  if (rule.project) return rule.project.split('/').pop();
  if (ARRIVES.has(rule.trigger.type)) return rule.trigger.type === 'issue' ? 'Linear' : 'Slack';
  if (first.type === 'linear') return `Linear · ${first.valueName || first.value}`;
  if (first.channel) return `Slack · #${first.channel}`;
  if (first.type === 'figma') return `Figma · ${fileName(first.file)}`;
  if ('server' in first) return first.serverName || 'MCP client';
  return ({change: 'Linear', notion: 'Notion', pulls: 'GitHub', meetings: 'Calendar', runs: 'Orc runs', rota: 'Rota', banner: 'Prompt screen', release: 'Codex CLI', prompt: 'Scheduled prompt', remind: 'Reminder', script: 'Script',
    builtin: 'Assistant'})[first.type] || actions[first.type];
};
