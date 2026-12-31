// The fields of a step: boxes that take what an earlier step made, and the parts
// a notification, a banner or a message is laid out from. A button, and the looks
// of a notification, are one line that says how it is set and opens to change it.
import { allSounds } from '/js/sound.js';
import { fields, ink, missing } from './output.js';
import { ARRIVES, ART, DAY, DOES, HEADER_LINE, POSTS, WAITS, channelPicker, checked, e, fold, github, icon, input, isFixed, isVault, options, select, unfilled } from './rules.js';

// Nothing outside Orc can press an Orc button, so in a message there is a link instead.
const PARTS = {text: 'Text', quote: 'Quote', button: 'Button'}, POST_PARTS = {...PARTS, button: 'Link'};
const TONES = {info: 'Info', success: 'Good news', error: 'Problem'}, STAYS = {'': '10 seconds', close: 'Until I close it'};
export const MOST_PARTS = 12;
export const GRIP = '<span class="grip" title="Drag to move"><svg class="solid" viewBox="0 0 16 16" aria-hidden="true"><circle cx="5.5" cy="3.5" r="1.3"/><circle cx="10.5" cy="3.5" r="1.3"/><circle cx="5.5" cy="8" r="1.3"/><circle cx="10.5" cy="8" r="1.3"/><circle cx="5.5" cy="12.5" r="1.3"/><circle cx="10.5" cy="12.5" r="1.3"/></svg></span>';

// `known` is what an earlier step can put in it.
export const words = (path, value, known, label, lost, hint = '') => `<span class="fill"><span class="ink" aria-hidden="true">${ink(value, known, lost)}</span><textarea
  rows="1" data-field="${path}" data-fill ${known.length ? 'data-takes' : ''} aria-label="${e(label)}" placeholder="${e(hint)}">${e(value)}</textarea></span>`;
export const pick = (label, path, choices, value) =>
  `<orc-select aria-label="${e(label)}" data-field="${path}">${options(choices, value)}</orc-select>`;
export const projects = (data, first, own = () => true) => ({'': first, ...Object.fromEntries(Object.entries(data.projects)
  .filter(([, slug]) => own(slug)).map(([path, slug]) => [path, slug || path]))});
// Shown under the box being typed in (frontend.js moves it there).
export const insert = known => `<div class="give" data-insert role="group" aria-label="Insert from an earlier step" hidden><small>Insert</small>${known.map(item =>
  `<button type="button" data-token="${e(item.key)}" title="${e(item.value)}">${e(item.key)}</button>`).join('')}</div>`;

// What a button may run itself, as engine.py's startable() has it.
const startable = rule => !isFixed(rule) && !['lifecycle', ...ARRIVES, ...Object.keys(github)].includes(rule.trigger.type);
// What a button may turn on until the end of the day: anything that starts by itself.
const turnsOn = rule => !isVault(rule) && !isFixed(rule) && !['watch', 'once'].includes(rule.trigger.type);

const leadsTo = url => { try { return new URL(url).host || unfilled(url); } catch { return unfilled(url); } };
// What a button does, to read after its name, or what it still needs before it can.
function doesWhat({does = 'result', ...row}, data) {
  const project = data.projects[row.project] || row.project?.split('/').pop(), count = row.automations?.length;
  const said = {
    run: () => project ? `starts an Orc run in ${project}` : 'choose a project',
    compose: () => project && `fills in a prompt in ${project}`,
    link: () => row.url?.trim() ? `opens ${leadsTo(row.url)}` : 'add its link',
    automation: () => row.automation ? `runs ${data.rules.find(rule => rule.id === row.automation)?.title || 'an automation'}` : 'choose an automation',
    on: () => count ? `turns on ${count} automation${count > 1 ? 's' : ''} until ${row.until || DAY.to}` : 'choose what it turns on',
    header: () => row.channel ? `sets the header of #${row.channel}` : 'choose a channel',
    terminal: () => row.command?.trim() ? `types ${row.command.trim()} into a terminal` : 'add its command',
    later: () => `reminds me ${lower(WAITS[row.wait || '1h'])}`,
  }[does]?.();
  return said || lower(DOES[does]);
}
const lower = text => text[0].toLowerCase() + text.slice(1);

function looksLine(action) {
  if (action.type === 'banner') return `Shows ${action.from} to ${action.to}, ${action.art ? `${ART[action.art].toLowerCase()} picture` : 'no picture'}`;
  const sound = allSounds().find(row => row.id === action.sound)?.label;
  return `${TONES[action.tone || 'info']} icon, ${sound ? `${sound} sound` : 'no sound'}, ${action.stays === 'close' ? 'stays until I close it' : 'closes after 10 seconds'}`;
}

// The line of what is at `path`: a button or a link of a step, or the step's own looks.
export function lineAt(rule, data, path, row) {
  const [, index, , at] = path.split('.'), action = rule.actions[index], part = action.parts[at];
  if (!part) return `<b>${e(looksLine(action))}</b>`;
  const label = part.label?.trim() ? ink(part.label, fields(rule, Number(index), row), missing(rule, Number(index))) : 'No words yet';
  return `<b>${label}</b><span>${e(doesWhat(POSTS.has(action.type) ? {...part, does: 'link'} : part, data))}</span>`;
}
// `state.open` holds the parts and steps whose line is open, so one stays open when it moves or the page is drawn again.
const opens = (rule, data, state, path, row, inner) => `<details class="opens" data-opens="${path}" ${
  state.open.has(path.split('.').reduce((at, key) => at[key], rule)) ? 'open' : ''}><summary><span class="said">${lineAt(rule, data, path, row)}</span>${fold}</summary><div class="opened">${inner}</div></details>`;

function part(rule, data, state, index, i, row, known, lost) {
  const action = rule.actions[index], at = `actions.${index}.parts.${i}`, its = action.parts[i], {does = 'result'} = its, isPost = POSTS.has(action.type);
  const name = (isPost ? POST_PARTS : PARTS)[its.type], line = (key, label, hint) => words(`${at}.${key}`, its[key], known, label, lost, hint);
  const more = {
    run: () => line('text', 'What the run should do', 'What the run should do') + pick('Project', at + '.project', projects(data, 'Choose a project'), its.project),
    compose: () => line('text', 'What the prompt says', 'What the prompt says') + pick('Project', at + '.project', projects(data, 'The project I’m in'), its.project),
    link: () => line('url', 'Link', 'https://'),
    copy: () => line('text', 'What it copies', 'What it copies'),
    terminal: () => words(at + '.command', its.command, [], 'Command', [], 'npm run dev')
      + '<small>It opens in the run or project you’re looking at. The command waits there until you press Enter.</small>',
    automation: () => pick('Automation', at + '.automation', {'': 'Choose an automation', ...Object.fromEntries(data.rules
      .filter(other => other.id !== rule.id && startable(other)).map(other => [other.id, other.title]))}, its.automation),
    on: () => `<fieldset class="run-events"><legend>Turns on</legend>${data.rules.filter(other => other.id !== rule.id && turnsOn(other)).map(other =>
      `<label class="check"><input type="checkbox" data-picks="${at}.automations" value="${e(other.id)}" ${checked(its.automations?.includes(other.id))}>${e(other.title)}</label>`).join('') || '<small>There is no other automation to turn on.</small>'}</fieldset>${input('Until', at + '.until', its.until || DAY.to, 'time')}`,
    header: () => channelPicker(at + '.channel', data, its.channel) + input('First line of the header', at + '.pattern', its.pattern, 'text', HEADER_LINE)
      + '<small>{me}, {from}, {to} and {zone} are filled in. Pressing it shows the header before and after, and changes nothing until you press Set header.</small>',
    later: () => pick('When', at + '.wait', WAITS, its.wait || '1h'),
  }[does];
  const inner = its.type !== 'button' ? line('text', name) : opens(rule, data, state, at, row, isPost ? line('label', 'Link words', 'Link words') + line('url', 'Address', 'https://')
    : line('label', 'Button words', 'Button words') + pick('What the button does', at + '.does', DOES, does) + (more ? more() : ''));
  return `<li class="part"><div class="part-row" data-lift>${GRIP}<span class="part-name">${name}</span></div>
    <div class="part-body">${inner}</div><button type="button" class="part-off" data-part-off="${i}" aria-label="Remove ${name.toLowerCase()}">${icon('failed')}</button></li>`;
}

// The parts of the step at `index`, under its header. `holds` names what they make up.
export function partList(rule, data, state, index, row, holds) {
  const action = rule.actions[index], known = fields(rule, index, row), lost = missing(rule, index);
  return `<ul class="parts" aria-label="What the ${holds} holds">
      <li class="part first"><div class="part-row"><span class="part-name">Header</span></div><div class="part-body">${words(`actions.${index}.title`, action.title, known, 'Header', lost)}</div></li>
      ${action.parts.map((_, i) => part(rule, data, state, index, i, row, known, lost)).join('')}</ul>
    ${action.parts.length >= MOST_PARTS ? `<small class="add-part">A ${holds} holds up to ${MOST_PARTS} parts.</small>`
    : `<orc-menu class="add-part" size="compact" no-chevron label="Add to the ${holds}" trigger-label="Add to the ${holds}"><span slot="trigger">${icon('plus')}Add</span>${
      Object.entries(POSTS.has(action.type) ? POST_PARTS : PARTS).map(([type, label]) => `<button type="button" role="menuitem" data-new-part="${type}">${label}</button>`).join('')}</orc-menu>`}
    ${insert(known)}`;
}

// How a notification looks, sounds and leaves, or when a banner shows and with which picture.
export function looks(rule, data, state, index) {
  const action = rule.actions[index], path = 'actions.' + index;
  return opens(rule, data, state, path, null, `<div class="looks">${action.type === 'banner'
    ? input('Shows from', path + '.from', action.from, 'time') + input('Until', path + '.to', action.to, 'time') + select('Picture', path + '.art', ART, action.art || '')
    : select('Icon', path + '.tone', TONES, action.tone || 'info') + select('Sound', path + '.sound', {'': 'None', ...Object.fromEntries(allSounds().map(sound => [sound.id, sound.label]))}, action.sound || '')
      + select('Stays', path + '.stays', STAYS, action.stays || '')}</div>`);
}
