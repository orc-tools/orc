// The builder: a tray of blocks, the automation as a stack you can reorder,
// and the picked block's settings beside what it puts out.
import { allSounds } from '/js/sound.js';
import { toneIcon } from '/js/toast.js';
import { usesModel } from './describe.js';
import { history, scriptFields, timing, webhookFields } from './editor.js';
import { NAMES, ENDED, fields, ink, made, missing, nameFor, notice, output, preview, runTab } from './output.js';
import { DOES, WAITS, access, actions, back, checked, dateText, e, fold, github, icon, input, languages, newScript, options, runKey, select, shortDay,
  special, status, triggers, watchActions, when } from './rules.js';

const TRAY = {Collect: ['linear', 'release', 'models'], Make: ['prompt', 'script'], Send: ['remind', 'note', 'page', 'proposal', 'run', 'webhook']};
const PARTS = {text: 'Text', quote: 'Quote', button: 'Button'};
const VIEWS = {popup: 'Pop-up', phone: 'Phone', bell: 'Bell'};
const TONES = {info: 'Info', success: 'Good news', error: 'Problem'};
const GRIP = '<span class="grip" title="Drag to move"><svg class="solid" viewBox="0 0 16 16" aria-hidden="true"><circle cx="5.5" cy="3.5" r="1.3"/><circle cx="10.5" cy="3.5" r="1.3"/><circle cx="5.5" cy="8" r="1.3"/><circle cx="10.5" cy="8" r="1.3"/><circle cx="5.5" cy="12.5" r="1.3"/><circle cx="10.5" cy="12.5" r="1.3"/></svg></span>';
export const MOST_BLOCKS = 8;
export const MOST_PARTS = 12;

const isVault = rule => rule.id?.startsWith('vault:');
const isWatch = rule => rule.trigger.type === 'watch';
// Orc's own automations, and a project's, are changed where they were made.
export const isFixed = rule => rule.trigger.type === 'builtin' || Boolean(rule.id?.startsWith('campaign:'));
// The first block may not move when it is the trigger's own, a vault's page or a webhook.
export const pinned = rule => rule.trigger.type in github || isVault(rule) || isFixed(rule) || rule.actions[0]?.type === 'webhook' ? 1 : 0;
export const lead = rule => 1 + rule.filters.length;
// The runs worth going back to. A watch logs every check, and most saw nothing.
const ran = rule => (rule.history || []).filter(row => row.status !== 'waiting');
export const shownRow = (rule, state) => ran(rule).find(row => runKey(row) === state.show)
  || ran(rule).find(row => row.status !== 'skipped') || ran(rule)[0];
const may = (rule, type) => type === 'webhook' ? rule.trigger.type === 'lifecycle' && !rule.id && rule.actions[0]?.type !== 'webhook'
  : isWatch(rule) ? watchActions.includes(type) : rule.trigger.type !== 'lifecycle' || type !== 'run';
// What a button may run itself, as engine.py's startable() has it.
const startable = rule => !rule.id.startsWith('campaign:') && !['lifecycle', 'builtin', ...Object.keys(github)].includes(rule.trigger.type);

export const newNotice = text => ({title: '{{Automation}}', tone: 'info', parts: [{type: 'text', text}, {type: 'button', label: 'Open', does: 'result'}]});
// What a notification at `index` says until somebody changes it: how the last block above went.
export function lastWords(rule, index) {
  const last = fields(rule, index).filter(item => item.from).at(-2);
  return last ? `{{${last.key}}}` : isWatch(rule) ? '{{What it saw}}' : '';
}

export function addBlock(rule, state, type, at = rule.actions.length) {
  const to = type === 'webhook' ? 0 : Math.max(pinned(rule), at);
  const block = {type, name: nameFor(type, rule.actions), text: ''};
  if (type === 'linear') Object.assign(block, {scope: 'team', value: ''});
  if (type === 'script') Object.assign(block, newScript());
  if (type === 'webhook') Object.assign(block, {url: '', auth: 'none'});
  if (['page', 'proposal'].includes(type)) block.vault = '';
  rule.actions.splice(to, 0, block);
  if (type === 'remind') Object.assign(block, newNotice(lastWords(rule, to)));
  state.at = 'actions.' + to;
  return block;
}

export function moveBlock(rule, state, from, to) {
  const open = state.at.startsWith('actions.') ? rule.actions[state.at.split('.')[1]] : null;
  const [block] = rule.actions.splice(from, 1);
  rule.actions.splice(Math.max(pinned(rule), Math.min(to, rule.actions.length)), 0, block);
  if (open) state.at = 'actions.' + rule.actions.indexOf(open);
  return block;
}

const words = (path, value, known, label, lost, hint = '') => `<span class="fill"><span class="ink" aria-hidden="true">${ink(value, known, lost)}</span><textarea
  rows="1" data-field="${path}" data-fill aria-label="${e(label)}" placeholder="${e(hint)}">${e(value)}</textarea></span>`;
const plain = (label, path, value) => `<label>${e(label)}<textarea rows="4" data-field="${path}">${e(value)}</textarea></label>`;
const pick = (label, path, choices, value) =>
  `<orc-select aria-label="${e(label)}" data-field="${path}">${options(choices, value)}</orc-select>`;
const link = (label, act, extra = '') => `<button class="link" data-act="${act}" ${extra}>${label}</button>`;
const tick = (label, path, value) => `<label class="check"><input type="checkbox" data-field="${path}" ${checked(value)}>${label}</label>`;
const projects = (data, first, own = () => true) => ({'': first, ...Object.fromEntries(Object.entries(data.projects)
  .filter(([, slug]) => own(slug)).map(([path, slug]) => [path, slug || path]))});

function tray(rule) {
  const full = rule.actions.length >= MOST_BLOCKS;
  return `<div class="shelf" role="group" aria-label="Blocks to add">${Object.entries(TRAY).map(([name, group]) => {
    const rows = group.filter(type => may(rule, type));
    return rows.length ? `<section><h3>${name}</h3>${rows.map(type =>
      `<button data-new="${type}" title="${e(actions[type] || 'Send a webhook')}" ${full ? 'disabled' : ''}><span class="cell">${icon(type === 'proposal' ? 'page' : type)}</span>${NAMES[type]}</button>`).join('')}</section>` : '';
  }).join('')}<small>${full ? 'An automation holds up to eight blocks.' : 'Drag one into place, or press it to add it at the end.'}</small></div>`;
}

function about(rule, action, data) {
  const {type} = action;
  if (type === 'remind') {
    const count = (action.parts || []).filter(part => part.type === 'button').length;
    return `${action.phone ?? data.phone ? 'Pop-up and phone' : 'Pop-up'}${count ? `, ${count} button${count > 1 ? 's' : ''}` : ''}`;
  }
  if (type === 'linear') return action.value ? `${action.scope === 'project' ? 'Project' : 'Team'} ${action.value}` : 'Choose a team or project';
  if (type === 'run' || type in special) return data.projects[rule.project] || rule.project?.split('/').pop() || 'Choose a project';
  if (type === 'script') return `${languages[action.language]}, ${access[action.access].toLowerCase()}`;
  if (type === 'webhook') return action.url || 'Add its address';
  return data.vaults[action.vault] || action.text || actions[type] || '';
}

// Why some of a block's words can't be filled: what they come from sits below it, or is gone.
export function lostWhy(rule, index) {
  const names = [...new Set(missing(rule, index).map(key => key.split(':')[0]))], list = found => found.map(name => `“${e(name)}”`).join(' and ');
  const below = names.filter(name => rule.actions.some(action => action.name === name)), gone = names.filter(name => !below.includes(name));
  return [below.length && `Move this below ${list(below)}, which it uses.`,
    gone.length && `It uses ${list(gone)}, which this automation doesn’t have.`].filter(Boolean).join(' ');
}

const matches = rule => ({lifecycle: {title: 'Run title', repo: 'Repository', phase: 'Phase'},
  meeting: {title: 'Meeting title', guest: 'Guest', calendar: 'Calendar'}})[rule.trigger.type] || {title: 'Title', author: 'Author', branch: 'Branch'};
const filterable = rule => ['meeting', 'lifecycle', ...Object.keys(github)].includes(rule.trigger.type);

// What a watch leaves when it ends without the thing happening.
const ending = rule => (rule.otherwise || []).map(step => step.text).join('\n\n') || `The watch “${rule.title}” ended without starting anything.`;

// What a block is set to, in a few words under its name.
export function setTo(rule, data, key) {
  const [group, at] = key.split('.'), filter = rule.filters[at];
  if (group === 'actions') return about(rule, rule.actions[at], data);
  if (group === 'otherwise') return 'Leaves a note';
  return group === 'filters' ? `${matches(rule)[filter.field]} ${filter.exclude ? 'excludes' : 'contains'} “${filter.value}”` : when(rule);
}

function block(rule, data, state, key, index, row) {
  const [group, at] = key.split('.'), t = rule.trigger.type;
  const action = rule.actions[index], filter = group === 'filters' ? rule.filters[at] : null, ends = group === 'otherwise';
  const lost = action ? lostWhy(rule, index) : '';
  const title = action ? action.name : filter ? 'Only if' : ends ? 'If it ends' : 'When';
  const mark = action ? action.type === 'proposal' ? 'page' : action.type : filter ? 'filter' : ends ? 'note'
    : t === 'meeting' || t === 'watch' || t in github ? t : t === 'lifecycle' ? 'review' : 'clock';
  const open = state.at === key, moves = action && index >= pinned(rule);
  // The picked notification is drawn full size in the panel, so the stack doesn't repeat it.
  const shown = filter || ends || (open && action?.type === 'remind') ? '' : output(rule, index, row);
  return `<li class="block ${open ? 'picked' : ''} ${ends ? 'last' : ''}" data-block="${key}" data-name="${e(action?.name || key)}">
    <div class="block-head" data-lift><button class="pick-block" data-pick="${key}" aria-expanded="${open}"><span class="cell">${icon(mark)}</span>
      <span class="block-copy"><strong>${e(title)}</strong><small>${e(setTo(rule, data, key))}</small></span></button>${moves ? GRIP : ''}</div>
    <div class="made" data-made="${action ? index : ''}">${shown}</div>
    <p class="lost-line" ${lost ? '' : 'hidden'}>${lost}</p></li>`;
}

const insert = known => `<div class="give" role="group" aria-label="Insert from an earlier block"><small>Insert</small>${known.map(item =>
  `<button data-token="${e(item.key)}" title="${e(item.value)}">${e(item.key)}</button>`).join('')}</div>`;

// A block that writes has always been handed the last thing made above it. What
// only sends or starts something makes nothing, so it is looked past.
function reads(rule, index) {
  const above = rule.actions.slice(0, index).findLast(action => !['remind', 'note', 'webhook', 'run'].includes(action.type));
  return above ? `<small>It also reads everything “${e(above.name)}” made.</small>` : '';
}

function part(rule, data, row, i, path, known, lost) {
  const at = `${path}.parts.${i}`, name = PARTS[row.type], {does = 'result'} = row;
  const line = (key, label, hint) => words(`${at}.${key}`, row[key], known, label, lost, hint);
  const more = {
    run: () => line('text', 'What the run should do', 'What the run should do') + pick('Project', at + '.project', projects(data, 'Choose a project'), row.project),
    link: () => line('url', 'Link', 'https://'),
    copy: () => line('text', 'What it copies', 'What it copies'),
    automation: () => pick('Automation', at + '.automation', {'': 'Choose an automation', ...Object.fromEntries(data.rules
      .filter(other => other.id !== rule.id && startable(other)).map(other => [other.id, other.title]))}, row.automation),
    later: () => pick('When', at + '.wait', WAITS, row.wait || '1h'),
  }[does];
  const inner = row.type === 'button'
    ? `<div class="pair">${line('label', 'Button words')}${pick('What the button does', at + '.does', DOES, does)}</div>${more ? more() : ''}`
    : line('text', name);
  return `<li class="part"><div class="part-row" data-lift>${GRIP}<span class="part-name">${name}</span></div>
    <div class="part-body">${inner}</div><button class="part-off" data-part-off="${i}" aria-label="Remove ${name.toLowerCase()}">${icon('failed')}</button></li>`;
}

export function stage(rule, index, state, row) {
  const action = rule.actions[index], day = row && shortDay(row.at);
  const hint = !row ? 'The words in brackets are filled in when it runs.' : made(row, action, index) ? ''
    : row.status === 'running' ? 'It fills in as the run goes.'
      : row.status === 'ran' && !ENDED(row) ? `Filled in from ${day}. It has not been sent yet.` : `The ${day} run stopped before this block, so it sent nothing.`;
  return preview(state.view, notice(action, rule, index, row)) + (hint ? `<small class="stage-hint">${hint}</small>` : '');
}

function notification(rule, data, state, index, row) {
  const action = rule.actions[index], path = 'actions.' + index, known = fields(rule, index, row), lost = missing(rule, index);
  const sounds = Object.fromEntries(allSounds().map(sound => [sound.id, sound.label]));
  const full = action.parts.length >= MOST_PARTS;
  return `<div class="stage-box"><div class="stage-top"><div class="views" role="group" aria-label="Where it shows">${Object.entries(VIEWS).map(([key, label]) =>
        `<button data-view="${key}" aria-pressed="${state.view === key}">${label}</button>`).join('')}</div>
      <button data-act="send-test">Send me a test</button></div>
      <div class="stage-view" data-stage>${stage(rule, index, state, row)}</div></div>
    <ul class="parts" aria-label="What the notification holds">
      <li class="part first"><div class="part-row"><span class="part-name">Header</span></div><div class="part-body">${words(path + '.title', action.title, known, 'Header', lost)}</div></li>
      ${action.parts.map((row, i) => part(rule, data, row, i, path, known, lost)).join('')}</ul>
    <div class="add-parts">${full ? '<small>A notification holds up to 12 parts.</small>' : Object.entries(PARTS).map(([type, label]) =>
      `<button data-new-part="${type}">${icon('plus')}${label}</button>`).join('')}</div>
    ${insert(known)}
    <div class="looks"><fieldset><legend>Icon</legend>${Object.entries(TONES).map(([key, label]) =>
      `<label class="tone ${key}" title="${label}"><input type="radio" name="tone" data-field="${path}.tone" value="${key}" aria-label="${label}" ${checked((action.tone || 'info') === key)}><span>${toneIcon(key)}</span></label>`).join('')}</fieldset>
      ${select('Sound', path + '.sound', {'': 'None', ...sounds}, action.sound || '')}
      ${select('Stays', path + '.stays', {'': '10 seconds', close: 'Until I close it'}, action.stays || '')}</div>
    ${tick('Send it to my phone too', path + '.phone', action.phone ?? data.phone)}`;
}

// The one block of an automation that is changed somewhere else.
function fixed(rule, state) {
  const project = rule.campaign ? `<p>It belongs to the ${e(rule.campaignName)} project. <a href="#campaigns/${e(rule.campaign)}/automations">Change it there</a></p>` : '';
  return state.at === 'trigger' ? `<p>${e(when(rule))}</p>${project}` : `<div class="output-text">${e(rule.actions[0].text)}</div>${project}`;
}

export const result = (rule, index, row) => {
  const step = made(row, rule.actions[index], index);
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
    + select('Starts', 'trigger.type', triggers, t, rule.id?.startsWith('webhook:')) + timing(rule.trigger)
    + (gh ? select('Project', 'project', projects(data, 'Choose a project', Boolean), rule.project)
      + '<small>Only this project. Orc reads GitHub through Pull requests. Pushes and replies need your permission.</small>' : '')
    + `<div class="try"><button data-act="preview">Preview</button><small>Finds ${t === 'lifecycle' ? 'a sample run' : 'the next match'} without running anything.</small>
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
  const head = top(action.name, kept ? '' : link('Remove', 'remove', `data-path="${path}"`));
  if (type === 'remind') return head + notification(rule, data, state, index, row);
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
    : type === 'linear' ? `<div class="pair">${select('Filter by', path + '.scope', {team: 'Team', project: 'Project'}, action.scope)}${input(action.scope === 'project' ? 'Project name' : 'Team key', path + '.value', action.value)}</div>
      <small>Reads what changed since it last ran, starting with seven days. Save LINEAR_API_KEY in Orc’s Secrets.</small>`
    : type === 'release' || type === 'models' ? `<small>Lists the ${type === 'release' ? 'Codex releases' : 'models'} that are new since it last ran.</small>`
    : (['page', 'proposal'].includes(type) ? vault() : type === 'run' && !gh ? select('Project', 'project', projects(data, 'Choose a project'), rule.project) : '') + instructions();
  const note = ['page', 'proposal'].includes(type) ? '<small>Page updates use the vault’s model and permissions. Saved notes need your approval.</small>' : '';
  return head + `<div class="made-here" data-result>${result(rule, index, row)}</div>` + own + note + drafts;
}

// The runs you can go back to, and the one that fills the blocks.
export function strip(rule, state) {
  const rows = ran(rule), row = shownRow(rule, state), tabs = rows.slice(0, 5), last = rule.history?.[0];
  if (row && !tabs.includes(row)) tabs.push(row);
  const dates = tabs.map(item => shortDay(item.at)), timed = new Set(dates).size < dates.length;
  const all = last ? `<button class="all-runs" data-pick="runs" aria-expanded="${state.at === 'runs'}">All runs</button>` : '';
  return (tabs.length ? `<small>Showing what it made on</small>${tabs.map(item => runTab(item, item === row, timed)).join('')}`
    : `<small>${last ? `${status[last.status]} since ${e(dateText(last.at))}: ${e(last.result)}` : 'It has not run yet. Each block shows what it made once it has.'}</small>`) + all;
}

export function builder(rule, data, state, start = '') {
  const isNew = !rule.id, still = isFixed(rule), row = shownRow(rule, state), next = rule.nextEvent;
  const toggle = `<label class="on"><input type="checkbox" role="switch" ${still ? `data-toggle="${e(rule.id)}"` : 'data-field="enabled"'} aria-label="Enabled" ${checked(rule.enabled)}><span class="active">On</span><span class="paused">Paused</span></label>`;
  const keys = [['trigger', -1], ...rule.filters.map((f, i) => ['filters.' + i, -1]), ...rule.actions.map((a, i) => ['actions.' + i, i]),
    ...isWatch(rule) ? [['otherwise', -1]] : []];
  const panel = `<li class="panel" aria-label="Settings">${settings(rule, data, state, row)}</li>`;
  const runs = !isNew && !['lifecycle', 'builtin'].includes(rule.trigger.type);
  return `<div class="stage editor builder">${back}<header><div class="top"><div class="name"><h1>${isNew ? 'New automation' : e(rule.title)}</h1>${isNew || still ? '' : link('Rename', 'rename')}</div>
      <div class="buttons">${toggle}${runs ? '<button data-act="run">Run now</button>' : ''}${still ? '' : `<button class="primary" data-act="save">${isNew ? 'Create automation' : 'Save changes'}</button>`}</div></div>
      ${isNew || still ? '' : `<div class="rename" hidden>${input('Name', 'title', rule.title)}</div>`}
      <p class="next">${icon('clock')}<span class="scheduled">${next ? `${isWatch(rule) ? 'Next check' : 'Next run'} <strong>${e(dateText(next.at))}</strong>${next.start ? ` for <strong>${e(next.title)}</strong>` : ''}` : e(when(rule))}</span><span class="pause-text">Paused</span></p></header>
    ${isNew ? `<div class="fields identity">${start}${input('Name', 'title', rule.title)}</div>` : ''}
    <div class="runs" role="group" aria-label="Runs">${strip(rule, state)}</div>
    <div class="bench ${still ? 'still-bench' : ''}">${still ? '' : tray(rule)}<ol class="flow" style="--rows:${keys.length + 1}">${keys.map(([key, index]) =>
      block(rule, data, state, key, index, row) + (key === state.at ? panel : '')).join('')}${state.at === 'runs' ? panel : ''}</ol></div>
    ${isNew || still ? '' : `<details class="manage"><summary>${fold}Delete automation</summary><p>This removes the automation and its runs. ${link('Delete it', 'delete')}</p></details>`}</div>`;
}
