// The builder: the automation as a stack you can add to and reorder, and the
// picked block's settings beside what it puts out.
import { usesModel } from './describe.js';
import { history, scriptFields, timing, webhookFields } from './editor.js';
import { linearPicker } from './linear.js';
import { GRIP, insert, looks, partList, pick, projects, words } from './parts.js';
import { addAbove, addLast, listAbove } from './steps.js';
import { toolNote, toolOf, toolPickers } from './tools.js';
import { ENDED, asksFirst, fields, handed, happened, heard, made, missing, nameFor, notice, output, overPrompt, postCard, postOf, preview, previewPost, waitingLine } from './output.js';
import { ARRIVES, CHANGES, DAY, GOES, HEALTH, HEARD, ISSUE_EVENTS, POSTS, READING, STAGES, access, actions, back, changeTo, channelOf, channelPicker, checked, dateText, e, fileName, fold, github, hasMark, icon, input, isFixed, isVault, languages,
  newScript, pageName, runKey, select, shortDay, special, status, timeText, toolAt, triggers, when } from './rules.js';

// Where a notification shows, and a post: first where it will be read, then as you get it before it goes.
const VIEWS = {popup: 'Pop-up', phone: 'Phone', bell: 'Bell'}, THERE = {slack: 'In Slack', change: 'In Linear', notion: 'In Notion', act: 'Request'};
const viewsOf = action => action.type === 'banner' ? {prompt: 'Prompt screen'} : POSTS.has(action.type) ? {there: THERE[action.type], popup: 'Pop-up', phone: 'Phone'} : VIEWS;
// The place picked last, while this block shows there too.
const viewed = (action, state) => state.view in viewsOf(action) ? state.view : Object.keys(viewsOf(action))[0];
const isWatch = rule => rule.trigger.type === 'watch';
// The first block may not move when it is the trigger's own, a vault's page or a webhook.
export const pinned = rule => rule.trigger.type in github || isVault(rule) || isFixed(rule) || rule.actions[0]?.type === 'webhook' ? 1 : 0;
export const lead = rule => 1 + rule.filters.length;
// The runs worth going back to. A watch logs every check, and most saw nothing. The alert for what one look left is no run.
const ran = rule => (rule.history || []).filter(row => row.status !== 'waiting' && !row.left);
// The one shown until another is picked: the last that made something, whether or not what it wrote was sent.
export const shownRow = (rule, state) => ran(rule).find(row => runKey(row) === state.show)
  || ran(rule).find(row => row.status !== 'skipped' || row.steps?.some(step => step.skipped)) || ran(rule)[0];
export const newNotice = text => ({title: '{{Automation}}', tone: 'info', parts: [{type: 'text', text}, {type: 'button', label: 'Open', does: 'result'}]});
// What a notification at `index` says until somebody changes it: how the last block above went.
export function lastWords(rule, index) {
  const last = fields(rule, index).filter(item => item.from && !item.sent).at(-2);
  return last ? `{{${last.key}}}` : isWatch(rule) ? '{{What it saw}}' : '';
}

// What a post says until somebody changes it: everything the last block above made.
function allWords(rule, index) {
  const last = fields(rule, index).findLast(item => item.from && item.key === item.from);
  return last ? `{{${last.key}}}` : '';
}

export function addBlock(rule, state, type, at = rule.actions.length) {
  const to = type === 'webhook' ? 0 : Math.max(pinned(rule), at);
  const block = {type, name: nameFor(type, rule.actions), text: ''};
  if (type === 'linear') Object.assign(block, {scope: 'team', value: ''});
  if (type === 'script') Object.assign(block, newScript());
  if (type === 'webhook') Object.assign(block, {url: '', auth: 'none'});
  if (['page', 'proposal'].includes(type)) block.vault = '';
  if (type === 'channel') Object.assign(block, {channel: '', apps: true});
  if (type === 'figma') block.file = '';
  // What a message in Slack starts most often answers it.
  if (type === 'slack') Object.assign(block, HEARD.has(rule.trigger.type) ? {channel: rule.trigger.channel, goes: 'thread'} : {channel: ''},
    {title: '', parts: [{type: 'text', text: allWords(rule, to)}]});
  // An issue that starts it is most often the one to answer, and a message is what a new issue is about.
  if (type === 'change') Object.assign(block, rule.trigger.type === 'issue' ? {does: 'comment', issue: '{{Issue}}'} : {does: 'create', issue: ''},
    {title: HEARD.has(rule.trigger.type) ? '{{Message}}' : '{{Automation}}', parts: [{type: 'text', text: allWords(rule, to)}]});
  // One a week, say, each with a name of its own.
  if (type === 'notion') Object.assign(block, {under: '', title: '{{Automation}}, {{Date}}', parts: [{type: 'text', text: allWords(rule, to)}]});
  if (type === 'rota') Object.assign(block, {from: 'notion', link: '', who: ''});
  if (type === 'board') Object.assign(block, {vault: '', project: '', compose: '', alert: true});
  if (type === 'banner') Object.assign(block, {title: '{{Automation}}', ...DAY, art: rule.actions.slice(0, to).some(a => a.type === 'rota') ? 'ring' : '', parts: [{type: 'text', text: ''}]});
  if (['lookup', 'act'].includes(type)) Object.assign(block, {server: '', serverName: '', tool: '', toolName: '', inputs: []});
  rule.actions.splice(to, 0, block);
  if (type === 'remind') Object.assign(block, newNotice(lastWords(rule, to)));
  state.at = 'actions.' + to;
  state.adding = null;
  return block;
}

export function moveBlock(rule, state, from, to) {
  const open = state.at.startsWith('actions.') ? rule.actions[state.at.split('.')[1]] : null;
  const [block] = rule.actions.splice(from, 1);
  rule.actions.splice(Math.max(pinned(rule), Math.min(to, rule.actions.length)), 0, block);
  if (open) state.at = 'actions.' + rule.actions.indexOf(open);
  state.adding = null;
  return block;
}

const plain = (label, path, value) => `<label>${e(label)}<textarea rows="4" data-field="${path}">${e(value)}</textarea></label>`;
const link = (label, act, extra = '') => `<button class="link" data-act="${act}" ${extra}>${label}</button>`;
const tick = (label, path, value) => `<label class="check"><input type="checkbox" data-field="${path}" ${checked(value)}>${label}</label>`;
const tells = (path, action) => tick('Tell my phone when it’s ready', path + '.phone', action.phone);
function about(rule, action, data) {
  const {type} = action, channel = channelOf(action, rule);
  if (type === 'remind') {
    const count = (action.parts || []).filter(part => part.type === 'button').length;
    return `${action.phone ?? data.phone ? 'Pop-up and phone' : 'Pop-up'}${count ? `, ${count} button${count > 1 ? 's' : ''}` : ''}`;
  }
  if (type === 'banner') return `Over the prompt, ${action.from} to ${action.to}`;
  if (type === 'rota') return action.who ? `Looks for ${action.who} ${action.from === 'calendar' ? 'in my calendar' : 'in Notion'}` : 'Enter a name';
  if (type === 'board') return data.vaults[action.vault] || 'Choose a vault';
  if (type === 'slack') return channel ? `${action.goes === 'thread' ? 'Reply in' : 'To'} #${channel}, as you` : 'Choose a channel';
  if (type === 'channel') return channel ? '#' + channel : 'Choose a channel';
  if (type === 'figma') return fileName(action.file) || 'Choose a file';
  if (type === 'change') return changeTo(action);
  if (type === 'notion') return pageName(action.under) ? `New page in ${pageName(action.under)}` : 'Choose where it goes';
  if ('server' in action) return toolAt(action);
  if (type === 'linear') return action.value ? `${action.scope === 'project' ? 'Project' : 'Team'} ${action.valueName || action.value}` : 'Choose a team or project';
  const asks = asksFirst(rule, rule.actions.indexOf(action), data) ? ', asks first' : '';
  if (type === 'run' || type in special) return (data.projects[rule.project] || rule.project?.split('/').pop() || 'Choose a project') + asks;
  if (type === 'script') return `${languages[action.language]}, ${access[action.access].toLowerCase()}`;
  if (type === 'webhook') return action.url || 'Add its address';
  return (data.vaults[action.vault] || action.text || actions[type] || '') + asks;
}

const list = names => new Intl.ListFormat('en-GB').format(names.map(name => `“${e(name)}”`));

// Why some of a block's words can't be filled: what they come from sits below it, or is gone.
export function lostWhy(rule, index) {
  const names = [...new Set(missing(rule, index).map(key => key.split(':')[0]))];
  const below = names.filter(name => rule.actions.some(action => action.name === name)), gone = names.filter(name => !below.includes(name));
  return [below.length && `Move this below ${list(below)}, which it uses.`,
    gone.length && `It uses ${list(gone)}, which this automation doesn’t have.`].filter(Boolean).join(' ');
}

export const matches = rule => ({lifecycle: {title: 'Run title', repo: 'Repository', phase: 'Phase'}, slack: {text: 'Message', from: 'From'}, issue: {title: 'Title', status: 'Status', assignee: 'Assignee'},
  mention: {text: 'Message', from: 'From'}, meeting: {title: 'Meeting title', guest: 'Guest', calendar: 'Calendar'}})[rule.trigger.type] || {title: 'Title', author: 'Author', branch: 'Branch'};
const filterable = rule => ['meeting', 'lifecycle', ...ARRIVES, ...Object.keys(github)].includes(rule.trigger.type);

// What a watch leaves when it ends without the thing happening.
const ending = rule => (rule.otherwise || []).map(step => step.text).join('\n\n') || `The watch “${rule.title}” ended without starting anything.`;

// What a block is set to, in a few words under its name.
export function setTo(rule, data, key) {
  const [group, at] = key.split('.'), filter = rule.filters[at];
  if (group === 'actions') return about(rule, rule.actions[at], data);
  if (group === 'otherwise') return 'Leaves a note';
  return group === 'filters' ? `${matches(rule)[filter.field]} ${filter.exclude ? 'excludes' : 'contains'} “${filter.value}”` : when(rule);
}

// What a block shows in the stack: a line. The panel beside it draws the picked
// notification or post, and a post that waits is answered there.
export function inStack(rule, index, state, row) {
  const action = rule.actions[index], step = made(row, action, index);
  if (step?.held) return waitingLine(row);
  return state.at === 'actions.' + index && (action.type === 'remind' || POSTS.has(action.type) || step?.post) ? '' : output(rule, index, row);
}

const titleOf = (rule, key) => {
  const [group, at] = key.split('.');
  return group === 'actions' ? rule.actions[at].name : {filters: 'Only if', otherwise: 'If it ends'}[group] || 'When';
};

function block(rule, data, state, key, index, row, after) {
  const [group, at] = key.split('.'), t = rule.trigger.type;
  const action = rule.actions[index], filter = group === 'filters' ? rule.filters[at] : null, ends = group === 'otherwise';
  const lost = action ? lostWhy(rule, index) : '';
  const title = titleOf(rule, key);
  const mark = action ? action.type === 'proposal' ? 'page' : action.type : filter ? 'filter' : ends ? 'note'
    : hasMark(t) ? t : t === 'lifecycle' ? 'review' : 'clock';
  const open = state.at === key, moves = action && index >= pinned(rule);
  const shown = filter || ends ? '' : action ? inStack(rule, index, state, row) : output(rule, index, row);
  return `<li class="block ${open ? 'picked' : ''} ${ends ? 'last' : ''}" data-block="${key}" data-name="${e(action?.name || key)}">${moves ? addAbove(rule, state, index, after) : ''}
    <div class="block-head" data-lift><button class="pick-block" data-pick="${key}" aria-expanded="${open}"><span class="cell">${icon(mark)}</span>
      <span class="block-copy"><strong>${e(title)}</strong><small>${e(setTo(rule, data, key))}</small></span></button>${moves ? GRIP : ''}</div>
    <div class="made" data-made="${action ? index : ''}">${shown}</div>
    <p class="lost-line" ${lost ? '' : 'hidden'}>${lost}</p></li>`;
}

function reads(rule, index) {
  const above = handed(rule, index);
  return above.length ? `<small>It also reads everything ${list(above.map(action => action.name))} made.</small>` : '';
}

export function stage(rule, index, state, row) {
  const action = rule.actions[index], step = made(row, action, index), day = row && shortDay(row.at), view = viewed(action, state);
  const hint = !row ? 'The words in brackets are filled in when it runs.' : step ? ''
    : row.status === 'running' ? 'It fills in as the run goes.'
      : row.status === 'held' ? `Filled in from ${day}. It waits for the one above.`
        : row.status === 'ran' && !ENDED(row) ? `Filled in from ${day}. It has not been sent yet.` : `The ${day} run stopped before this step, so it sent nothing.`;
  const picture = POSTS.has(action.type) ? previewPost(view, step?.post || postOf(action, rule, index, row), {row, step, me: state.me, from: rule.title || 'New automation'})
    : preview(view, {...notice(action, rule, index, row), ...overPrompt(action, rule, index)});
  return picture + (hint ? `<small class="stage-hint">${hint}</small>` : '');
}

// What a block sends, as it looks in each place it shows. `extra` goes at the end of the row that picks the place.
const staged = (rule, state, index, row, extra = '') => `<div class="stage-box ${rule.actions[index].type}"><div class="stage-top"><div class="views" role="group" aria-label="Where it shows">${
  Object.entries(viewsOf(rule.actions[index])).map(([key, label]) => `<button data-view="${key}" aria-pressed="${viewed(rule.actions[index], state) === key}">${label}</button>`).join('')}</div>${extra}</div>
  <div class="stage-view" data-stage>${stage(rule, index, state, row)}</div></div>`;

// That, and the parts it is made of. `holds` names it.
const laidOut = (rule, data, state, index, row, holds, tip = '') => staged(rule, state, index, row,
  holds === 'banner' ? '' : `<button data-act="send-test" title="${tip}">Send me a test</button>`) + partList(rule, data, state, index, row, holds);

function notification(rule, data, state, index, row) {
  const path = 'actions.' + index;
  return `${laidOut(rule, data, state, index, row, 'notification')}
    <div class="last-part">${looks(rule, data, state, index)}${tick('Send it to my phone too', path + '.phone', rule.actions[index].phone ?? data.phone)}</div>`;
}

// A banner: how it reads over the prompt, its words and buttons, the hours it shows and its picture.
const bannerFields = (rule, data, state, index, row) => `${laidOut(rule, data, state, index, row, 'banner')}
    <div class="last-part">${looks(rule, data, state, index)}
    <small>It shows on the day it runs, on every Orc window of this computer. Hide today puts it away until the next time.</small></div>`;

// Where a rota is and whose name to look for. When the name isn't on it today, the blocks below don't run.
function rotaFields(action, path) {
  const notion = action.from !== 'calendar';
  return `<div class="pair">${select('Where the rota is', path + '.from', {notion: 'Notion', calendar: 'My calendar'}, action.from || 'notion')}${input('Name to look for', path + '.who', action.who)}</div>
    ${input(notion ? 'Rota' : 'Link to the rota (optional)', path + '.link', action.link, 'url', notion ? 'The link of its calendar view in Notion' : 'https://')}
    <small>The steps below only run on days that name is on the rota. ${notion ? 'Orc only reads the rota.' : 'Orc looks for the name in today’s events, including all-day ones.'}</small>`;
}

// A vault's live page: which vault, what counts as needing a look, and what Investigate fills in.
function boardFields(rule, data, index, path, known) {
  const action = rule.actions[index], lost = missing(rule, index);
  return `${select('Vault', path + '.vault', {'': 'Choose a vault', ...data.vaults}, action.vault)}
    <div class="labelled"><span>What needs a look?</span>${words(path + '.text', action.text, known, 'What needs a look?', lost, 'A question nobody has answered')}</div>
    <div class="labelled"><span>What Investigate fills in</span>${words(path + '.compose', action.compose, [], 'What Investigate fills in', [], 'Look into this and tell me what’s going on.')}</div>
    ${select('Project it fills in', path + '.project', projects(data, 'The project I’m in'), action.project)}
    ${tick('Notify me about anything new that needs a look', path + '.alert', action.alert !== false)}${reads(rule, index)}
    <small>The page updates itself, so it can stay open in another window. Investigate fills in a prompt and starts nothing.</small>`;
}

// A message to Slack: the channel it goes to, how it reads there and while it waits, then its words.
// One that answers a message can only go where that one is.
function message(rule, data, state, index, row) {
  const action = rule.actions[index], path = 'actions.' + index, replies = action.goes === 'thread';
  const posts = HEARD.has(rule.trigger.type) ? select('Posts', path + '.goes', GOES, action.goes || 'new') : '';
  const tip = viewed(action, state) === 'there' ? 'Sends it to you alone, in Slack' : 'Shows it here and posts nothing';
  return `<div class="pair">${channelPicker(path + '.channel', data, channelOf(action, rule), replies)}${posts}</div>
    ${laidOut(rule, data, state, index, row, 'message', tip)}
    ${tells(path, action)}`;
}

// The words of a post with one text: that text, and over it the line that names something new.
function wording(path, action, known, lost, label, titled) {
  const box = (name, key, value, tall = '') => `<li class="part first"><div class="part-row"><span class="part-name">${name}</span></div><div class="part-body ${tall}">${words(`${path}.${key}`, value, known, name, lost)}</div></li>`;
  return `<ul class="parts set" aria-label="What it says">${titled ? box('Title', 'title', action.title) : ''}${box(label, 'parts.0.text', action.parts[0]?.text, 'tall')}</ul>`;
}

// A new page in Notion: the page it goes under, how it reads there and while it waits, then its words.
function newPage(rule, state, index, row) {
  const action = rule.actions[index], path = 'actions.' + index, known = fields(rule, index, row);
  return `${input('Goes under', path + '.under', action.under, 'url', 'A Notion page’s link')}
    ${staged(rule, state, index, row)}${wording(path, action, known, missing(rule, index), 'Text', true)}${insert(known)}${tells(path, action)}`;
}

// A change in Linear: what it does and to what, how that reads there and while it waits, then its words and what else it sets.
function change(rule, state, index, row) {
  const action = rule.actions[index], path = 'actions.' + index, {does} = action, known = fields(rule, index, row), lost = missing(rule, index);
  const pickOne = kind => linearPicker(kind, path, action, state.lists);
  const about = {create: () => pickOne('team'), update: () => pickOne('project')}[does]
    || (() => `<div class="labelled small"><span>Issue</span>${words(path + '.issue', action.issue, known, 'Issue', lost, 'PAY-214')}</div>`);
  const said = does === 'status' ? '' : wording(path, action, known, lost, does === 'create' ? 'Details' : 'Text', does === 'create');
  const sets = {create: () => `<div class="pair">${pickOne('first')}${pickOne('person')}</div>`, update: () => select('Health', path + '.health', HEALTH, action.health || 'onTrack')}[does];
  return `<div class="pair">${select('What it does', path + '.does', CHANGES, does)}${about()}</div>${does === 'status' ? pickOne('status') : ''}
    ${staged(rule, state, index, row)}${said}${insert(known)}${sets ? sets() : ''}${tells(path, action)}`;
}

// What goes into a block's tool: each input it has, or those that hold something until Orc knows. Most
// tools take more than anybody fills in, so only what one needs shows, or its first few.
const MOST_INPUTS = 5, FIRST_INPUTS = 3;
export function toolInputs(rule, index, state, row) {
  const action = rule.actions[index], tool = toolOf(action, state.tools), known = fields(rule, index, row), lost = missing(rule, index);
  const all = action.inputs.map(({key, label, text}, i) => {
    const {hint = '', required, choices = []} = tool?.inputs.find(one => one.key === key) || {}, path = `actions.${index}.inputs.${i}.text`, said = [label, hint].filter(Boolean).join('. ');
    const box = choices.length ? pick(said, path, {'': required ? 'Choose one' : 'Not set', ...Object.fromEntries([...choices, text].filter(Boolean).map(one => [one, one]))}, text)
      : words(path, text, known, said, lost);
    return {text, required, html: `<div class="labelled small"><span>${e(label)}${hint ? ` <small>${e(hint)}</small>` : ''}</span>${box}</div>`};
  });
  const needed = all.filter(one => one.required), first = all.length <= MOST_INPUTS ? all : needed.length ? needed : all.slice(0, FIRST_INPUTS);
  const more = all.filter(one => !first.includes(one)), boxes = some => some.map(one => one.html).join('');
  return boxes(first) + (more.length ? `<details class="more" ${more.some(one => one.text) ? 'open' : ''}><summary>${fold}More options</summary>${boxes(more)}</details>` : '')
    + (all.length ? insert(known) : '');
}

// A tool of a server in MCP client: which one, what the server says of it, and what goes into it.
// One that can change something shows first what it would be given, as every post does.
function toolFields(rule, data, state, index, row) {
  const action = rule.actions[index], path = 'actions.' + index, waits = POSTS.has(action.type);
  return `${toolPickers(path, action, state.tools)}<div data-tool-note>${data.mcp?.missing ? '' : toolNote(action, state.tools)}</div>${waits ? staged(rule, state, index, row) : ''}
    <div data-inputs>${toolInputs(rule, index, state, row)}</div><small>Tools come from the servers in <a href="#mcp-client">MCP client</a>.</small>
    ${waits ? tells(path, action) : ''}`;
}

// What to do first when a block, or what starts the automation, can't reach its service. `posts` is one that writes there.
const NO_CLIENT = ['MCP client is off.', 'Turn it on', '#settings/plugins/plugin-mcp-client'];
const CONNECT = {slack: {'sign-in': ['Slack isn’t connected yet.', 'Sign in to Slack', '#settings/plugin/slack'], post: ['Orc can read Slack but can’t post to it.', 'Sign in again', '#settings/plugin/slack']},
  linear: {key: ['Linear needs a key.', 'Add LINEAR_API_KEY', '#settings/secrets']},
  pulls: {off: ['Pull requests is off.', 'Turn it on', '#settings/plugins/plugin-pull-requests'], setup: ['Pull requests isn’t set up yet.', 'Set it up', '#prs']},
  meetings: {off: ['Calendar is off.', 'Turn it on', '#settings/plugins/plugin-calendar'], setup: ['No calendar is connected yet.', 'Connect a calendar', '#settings/plugin/calendar']},
  notion: {off: NO_CLIENT, setup: ['Notion isn’t connected yet.', 'Connect it in MCP client', '#mcp-client']},
  mcp: {off: NO_CLIENT, setup: ['MCP client has no servers yet.', 'Add one', '#mcp-client']}};
const SERVICE = {channel: 'slack', mention: 'slack', change: 'linear', issue: 'linear', lookup: 'mcp', act: 'mcp'};
export function connect(type, data, posts = false) {
  const service = SERVICE[type] || type, needs = data[service]?.missing, [why, link, to] = needs !== 'post' || posts ? CONNECT[service]?.[needs] || [] : [];
  return why ? `<div class="connect"><span>${why}</span><a href="${to}">${link}</a></div>` : '';
}

// Where something arrives that starts an automation, and which of it counts.
const SOURCES = {
  mention: ({channel}, data) => `${channelPicker('trigger.channel', data, channel)}
    <small>Orc looks about every two minutes, in the channel and in its threads. It never reads your direct messages.</small>`,
  slack: ({channel, apps}, data) => `${channelPicker('trigger.channel', data, channel)}${tick('Include messages from apps', 'trigger.apps', apps !== false)}
    <small>Orc looks about every two minutes. Replies in threads don’t start it, and neither do its own messages.</small>`,
  issue: (trigger, data, lists) => `${linearPicker('team', 'trigger', trigger, lists)}<fieldset class="run-events"><legend>Run when</legend>${Object.entries(ISSUE_EVENTS).map(([key, name]) =>
    `<label class="check"><input type="checkbox" data-run-event="${key}" ${checked(trigger.events.includes(key))}>${name}</label>`).join('')}</fieldset>
    <small>Orc looks about every five minutes. What it changes in Linear itself doesn’t start it.</small>`,
};
const inSlack = event => `<div class="in-slack">${heard(event)}</div>`;
const STARTED = {slack: inSlack, mention: inSlack, issue: happened};
// That, and what started the run being shown.
function arrives(rule, data, state, row) {
  const {type} = rule.trigger, event = row?.event?.from ? row.event : null;
  return `${connect(type, data)}${SOURCES[type](rule.trigger, data, state.lists)}
    ${event ? `<div class="stage-box"><div class="stage-top"><small>What started it on ${e(dateText(event.at))}</small></div><div class="stage-view">${STARTED[type](event)}</div></div>` : ''}`;
}

// What a Collect block with nothing to choose reads.
const READS = {
  pulls: 'Lists the open pull requests you opened or were asked to review, each with where it stands.',
  meetings: 'Lists today’s meetings, with who is in each one.',
  runs: 'Lists your runs that finished since it last ran, starting with seven days, and the ones that wait for you.',
  release: 'Lists the Codex releases that are new since it last ran.',
  models: 'Lists the models that are new since it last ran.',
};

// The file whose comments a block reads. Claude reads them, so whether it can is known once somebody asks.
const figmaFile = (path, file) => `${input('File', path + '.file', file, 'url', 'A Figma file’s link')}
  <small>Reads the comments and replies written since it last ran, starting with seven days. Resolved threads are left out.
    Figma counts each read, and a View or Collab seat gets 20 a month.</small>
  <div class="try"><button data-act="check-file">Check the link</button><small>Has Claude read the file now. Nothing is sent.</small><div class="preview-result" role="status"></div></div>`;
export const checkedFile = ({said, why, connect}) => said ? e(said) : `${e(why)}${connect ? ' <a href="#settings/account/figma">Connect Figma</a>' : ''}`;

// The one block of an automation that is changed somewhere else.
function fixed(rule, state) {
  const project = rule.campaign ? `<p>It belongs to the ${e(rule.campaignName)} project. <a href="#campaigns/${e(rule.campaign)}/automations">Change it there</a></p>` : '';
  return state.at === 'trigger' ? `<p>${e(when(rule))}</p>${project}` : `<div class="output-text">${e(rule.actions[0].text)}</div>${project}`;
}

export const result = (rule, index, row) => {
  const step = made(row, rule.actions[index], index);
  if (step?.post) return `<div class="stage-box"><div class="stage-view">${postCard(row, step)}</div></div>`;
  return step ? `<div class="stage-box"><div class="stage-top"><small>What it made on ${e(dateText(row.at))}</small></div>
    <div class="output-text">${e(step.output || step.result)}</div></div>` : '';
};

function settings(rule, data, state, row) {
  const [group, at] = state.at.split('.'), t = rule.trigger.type, gh = t in github;
  const top = (title, extra = '') => `<div class="panel-top"><h2>${e(title)}</h2>${extra}</div>`;
  if (group === 'runs') return history(rule, state.show);
  if (isFixed(rule)) return top(group === 'trigger' ? 'When' : rule.actions[0].name) + fixed(rule, state);
  if (group === 'otherwise') return top('If it ends') + `<p>If ${rule.trigger.check.type === 'pr' ? 'the pull request closes without merging, or ' : ''}the watch runs out, Orc leaves this note:</p>
    <div class="output-text">${e(ending(rule))}</div>`;
  if (group === 'trigger') return top('When', filterable(rule) ? link('Add filter', 'filter') : '')
    + select('Starts', 'trigger.type', triggers, t, rule.id?.startsWith('webhook:')) + (ARRIVES.has(t) ? arrives(rule, data, state, row) : timing(rule.trigger))
    + (gh ? select('Project', 'project', projects(data, 'Choose a project', Boolean), rule.project)
      + '<small>Only this project. Orc reads GitHub through Pull requests. Pushes and replies need your permission.</small>' : '')
    + `<div class="try"><button data-act="preview">Preview</button><small>Finds ${{lifecycle: 'a sample run', slack: 'the newest message that fits', mention: 'the newest message that tags you', issue: 'the newest change that fits'}[t] || 'the next match'} without running anything.</small>
      <div class="preview-result" role="status"></div></div>`;
  if (group === 'filters') {
    const filter = rule.filters[at];
    return top('Only if', link('Remove', 'remove', `data-path="${state.at}"`)) + `<div class="pair">${select('Match', state.at + '.field',
      matches(rule), filter.field)}${input('Text', state.at + '.value', filter.value)}</div>${tick('Leave these out instead', state.at + '.exclude', filter.exclude)}`;
  }
  const index = Number(at), action = rule.actions[index], {type} = action, known = fields(rule, index, row), path = state.at;
  // A watch always says when it ends, so its last notification stays.
  const kept = index < pinned(rule) && (rule.id || type !== 'webhook') || rule.actions.length === 1
    || isWatch(rule) && type === 'remind' && rule.actions.filter(a => a.type === 'remind').length === 1;
  const head = top(action.name, kept ? '' : link('Remove', 'remove', `data-path="${path}"`)) + connect(type === 'rota' ? action.from === 'calendar' ? 'meetings' : 'notion' : type, data, POSTS.has(type));
  if (type === 'remind') return head + notification(rule, data, state, index, row);
  if (type === 'banner') return head + bannerFields(rule, data, state, index, row);
  if (type === 'slack') return head + message(rule, data, state, index, row);
  if (type === 'change') return head + change(rule, state, index, row);
  if (type === 'notion') return head + newPage(rule, state, index, row);
  if (type === 'act') return head + toolFields(rule, data, state, index, row);
  if (type === 'webhook') return head + webhookFields(action, path);
  const instructions = (label = 'What should Orc do?') => `<div class="labelled"><span>${label}</span>${words(path + '.text', action.text, known, label, missing(rule, index))}</div>`
    + insert(known) + reads(rule, index);
  const drafts = usesModel({actions: [action]}) ? `<details class="more"><summary>${fold}More options</summary><div class="pair">
      <label><span id="automation-model-label">Draft model</span><orc-model-picker data-model floating aria-labelledby="automation-model-label"></orc-model-picker></label>
      ${select('Tool access', 'tools', {default: 'Use existing permissions', none: 'No tools'}, rule.tools || 'default')}</div></details>` : '';
  const vault = locked => select('Vault', path + '.vault', {'': 'Choose a vault', ...data.vaults}, action.vault, locked);
  const own = type in special ? plain('Additional instructions', path + '.text', action.text)
    : isVault(rule) && !index ? vault(true) + plain('What should Orc do?', path + '.text', action.text) + tick('Notify me on success', 'notify', rule.notify)
      + `<div class="pair">${input('Alert condition', 'alert.condition', rule.alert?.condition)}${input('Alert message', 'alert.message', rule.alert?.message)}</div>`
    : type === 'script' ? select('Run in', 'project', projects(data, 'Home folder'), rule.project, gh) + scriptFields(action, path, rule.project) + reads(rule, index)
    : type === 'channel' ? channelPicker(path + '.channel', data, action.channel) + tick('Include messages from apps', path + '.apps', action.apps !== false)
      + select('Reads', path + '.reads', READING, action.reads || 'new')
      + (action.reads === 'day' ? '' : '<small>It starts with seven days. Replies in threads are left out.</small>')
    : type === 'linear' ? `<div class="pair">${select('Filter by', path + '.scope', {team: 'Team', project: 'Project'}, action.scope)}${linearPicker(action.scope === 'project' ? 'readProject' : 'readTeam', path, action, state.lists)}</div>
      ${action.scope === 'project' ? '' : `<div class="pair">${select('Issues', path + '.stage', STAGES, action.stage || '')}${input('Label (optional)', path + '.label', action.label)}</div>`}
      <small>${action.stage ? 'Reads every issue that waits there now.' : 'Reads what changed since it last ran, starting with seven days.'}</small>`
    : type === 'figma' ? figmaFile(path, action.file)
    : type === 'rota' ? rotaFields(action, path)
    : type === 'board' ? boardFields(rule, data, index, path, known)
    : type === 'lookup' ? toolFields(rule, data, state, index, row)
    : READS[type] ? `<small>${READS[type]}</small>`
    : (['page', 'proposal'].includes(type) ? vault() : type === 'run' && !gh ? select('Project', 'project', projects(data, 'Choose a project'), rule.project) : '') + instructions();
  const note = (['page', 'proposal'].includes(type) ? '<small>Page updates use the vault’s model and permissions. Saved notes need your approval.</small>' : '')
    + (asksFirst(rule, index, data) ? '<small>It asks you before it starts, because it reads what other people wrote.</small>' + tells(path, action) : '');
  return head + `<div class="made-here" data-result>${result(rule, index, row)}</div>` + own + note + drafts;
}

// The run that fills the blocks, picked from the last few, and the way to all of them.
export function strip(rule, state) {
  const rows = ran(rule), row = shownRow(rule, state), some = rows.slice(0, 5), last = rule.history?.[0];
  if (!last) return '<small>It has not run yet</small>';
  if (!row) return `<small>${status[last.status]} since ${e(dateText(last.at))}: ${e(last.result)}</small>${link('All runs', 'all-runs')}`;
  if (!some.includes(row)) some.push(row);
  const days = some.map(item => shortDay(item.at)), timed = new Set(days).size < days.length;
  const said = item => [shortDay(item.at), timed && timeText(item.at), item.status !== 'ran' && status[item.status].toLowerCase()].filter(Boolean).join(', ');
  return `<small>Showing</small><orc-select data-show aria-label="Which run to show">${some.map(item =>
    `<option value="${e(runKey(item))}" ${item === row && state.at !== 'runs' ? 'selected' : ''}>${e(said(item))}</option>`).join('')}<option value="runs" ${state.at === 'runs' ? 'selected' : ''}>All runs</option></orc-select>`;
}

export function builder(rule, data, state, start = '') {
  const isNew = !rule.id, still = isFixed(rule), row = shownRow(rule, state), next = rule.nextEvent;
  const toggle = `<label class="on"><input type="checkbox" role="switch" ${still ? `data-toggle="${e(rule.id)}"` : 'data-field="enabled"'} aria-label="Enabled" ${checked(rule.enabled)}><span class="active">On</span><span class="paused">Paused</span></label>`;
  const keys = [['trigger', -1], ...rule.filters.map((f, i) => ['filters.' + i, -1]), ...rule.actions.map((a, i) => ['actions.' + i, i])];
  const panel = `<li class="panel" aria-label="Settings">${settings(rule, data, state, row)}</li>`;
  const place = ([key, index], at) => (index < 0 ? '' : listAbove(rule, state, index)) + block(rule, data, state, key, index, row, at && titleOf(rule, keys[at - 1][0])) + (key === state.at ? panel : '');
  const runs = !isNew && !['lifecycle', 'builtin'].includes(rule.trigger.type);
  const menu = `<orc-menu class="more-menu" size="compact" no-chevron label="More" trigger-label="More"><span slot="trigger">${icon('more')}</span>${rule.id?.includes(':') ? ''
    : '<button type="button" role="menuitem" data-act="export">Export for a colleague…</button>'}<button type="button" role="menuitem" data-act="delete">Delete automation…</button></orc-menu>`;
  return `<div class="stage editor builder">${back}<header><div class="top"><div class="name">${isNew || still ? `<h1>${isNew ? 'New automation' : e(rule.title)}</h1>`
    : `<h1><button data-act="rename" title="Press to rename">${e(rule.title)}</button></h1><input type="text" class="rename" data-field="title" aria-label="Name" value="${e(rule.title)}" hidden>`}</div>
      <div class="buttons">${toggle}${runs ? '<button data-act="run">Run now</button>' : ''}${still ? '' : `<button class="primary" data-act="save">${isNew ? 'Create automation' : 'Save changes'}</button>`}${isNew || still ? '' : menu}</div></div>
      <div class="about"><p class="next">${icon('clock')}<span class="scheduled">${next ? `${isWatch(rule) ? 'Next check' : 'Next run'} <strong>${e(dateText(next.at))}</strong>${next.start ? ` for <strong>${e(next.title)}</strong>` : ''}` : e(when(rule))}</span><span class="pause-text">Paused</span></p>
        ${isNew ? '' : `<div class="runs" role="group" aria-label="Runs">${strip(rule, state)}</div>`}</div></header>
    ${isNew ? `<div class="fields identity">${start}${input('Name', 'title', rule.title)}</div>` : ''}
    <ol class="flow" style="--rows:${keys.length + 4}">${keys.map(place).join('')}${still ? '' : addLast(rule, state)}${isWatch(rule) ? place(['otherwise', -1]) : ''}${state.at === 'runs' ? panel : ''}</ol></div>`;
}
