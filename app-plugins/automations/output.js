// What each block hands on, and how it looks: the words an earlier block puts
// into a later one, and the notification, draft or list a block produced.
// notices.py fills and sends what this draws. Both are checked against
// tests/fixtures/automation-notices.json, so the preview is what arrives.
import { safeLink, willDo } from '/js/laid-out-notice.js';
import { drawParts, toneIcon } from '/js/toast.js';
import { dateText, dayText, e, icon, runKey, shortDay, special, status, timeText } from './rules.js';

// A block's name is its title in the stack and its name in a field, such as
// {{Draft: first line}}. It is given when the block is added and never
// changes, so moving blocks keeps every field.
export const NAMES = {linear: 'Linear', release: 'Codex releases', models: 'New models', prompt: 'Draft', script: 'Script',
  remind: 'Notification', note: 'Note', page: 'Vault page', proposal: 'Vault proposal', run: 'Orc run', webhook: 'Webhook', ...special};
export const GIVES_NOTHING = new Set(['remind', 'note', 'webhook']);
// Written blocks are quoted by their first line; the others say what they did.
const WRITTEN = new Set(['prompt', 'script']);
const TOKEN = /{{\s*([^{}]+?)\s*}}/g;
// The most of one line a notification carries.
const LINE = 1000;

export function nameFor(type, actions) {
  const base = NAMES[type] || 'Block', taken = new Set(actions.map(a => a.name));
  let name = base;
  for (let i = 2; taken.has(name); i++) name = `${base} ${i}`;
  return name;
}

// Rules saved before blocks had names get them in the order they run.
export function named(actions) {
  const rows = actions.map(action => ({...action}));
  for (const row of rows) row.name ||= nameFor(row.type, rows);
  return rows;
}

const pull = {'Pull request': ev => ev.title, Number: ev => ev.number && '#' + ev.number, Author: ev => ev.author};
const TRIGGER = {
  meeting: {Meeting: ev => ev.title, Starts: ev => dateText(ev.start), Calendar: ev => ev.calendar},
  lifecycle: {Run: ev => ev.title, Repository: ev => ev.repo, Summary: ev => ev.summary},
  watch: {'What it saw': ev => ev.detail},
  ci: pull, main: pull, review: pull, feedback: pull,
};
const firstLine = text => text.split('\n').map(line => line.trim()).find(Boolean) || '';

// What `action` made in `row`. Rows from before blocks had names match by position.
export function made(row, action, index) {
  const steps = row?.steps || [], step = steps.find(item => item.name === action.name);
  if (step) return step;
  return steps[index] && !steps[index].name && steps[index].type === action.type ? steps[index] : undefined;
}

// Every field the block at `index` can use, with the words it stands for in
// `row`. With no run to read, a field stands for its own name in brackets.
export function fields(rule, index, row) {
  const blank = key => row ? '' : `[${key}]`, event = row?.event || {};
  const found = Object.entries(TRIGGER[rule.trigger.type] || {}).map(([key, read]) => ({key, value: String(read(event) || blank(key))}));
  found.push({key: 'Date', value: dayText(row?.at)}, {key: 'Automation', value: rule.title || blank('Automation')});
  named(rule.actions).slice(0, index).forEach((action, at) => {
    if (GIVES_NOTHING.has(action.type)) return;
    const {name} = action, step = made(row, action, at);
    // A block the run never got to, or that failed, gave no words of its own.
    const lost = !step || step.failed, whole = lost ? `[${name}]` : String(step.output || step.result || '');
    found.push(WRITTEN.has(action.type) ? {key: `${name}: first line`, from: name, value: firstLine(whole)}
      : {key: `${name}: result`, from: name, value: lost ? whole : String(step.result || firstLine(whole))}, {key: name, from: name, value: whole});
  });
  return found;
}

const fill = (text, known) => String(text || '').replace(TOKEN, (token, key) => known.find(item => item.key === key)?.value ?? token);
const words = action => action.type === 'script' ? []
  : [action.title, action.text, ...(action.parts || []).flatMap(part => [part.text, part.label, part.url])];

// The fields a block uses that no block above it gives: it was moved too early,
// or the other is gone. Any other words in brackets are only words.
const FIELD_NAMES = new Set([...Object.values(NAMES), ...Object.values(TRIGGER).flatMap(Object.keys)]);
export function missing(rule, index) {
  const known = fields(rule, index), own = rule.actions[index].name, names = rule.actions.map(a => a.name);
  const used = words(rule.actions[index]).flatMap(text => [...String(text || '').matchAll(TOKEN)].map(found => found[1]));
  return [...new Set(used)].filter(key => {
    const name = key.split(':')[0];
    return name !== own && !known.some(item => item.key === key) && (names.includes(name) || FIELD_NAMES.has(name.replace(/ \d+$/, '')));
  });
}

// A text box drawn over the same words, so a field reads as a chip while the box stays a plain one.
export const ink = (text, known, lost = []) => e(text).replace(TOKEN, (token, key) => {
  const gone = lost.some(item => e(item) === key), at = token.indexOf(key);
  return gone || known.some(item => e(item.key) === key)
    ? `<mark class="${gone ? 'lost' : ''}"><i>${token.slice(0, at)}</i>${key}<i>${token.slice(at + key.length)}</i></mark>` : token;
}) + '&#8203;';

// The notification in full: its header, then its parts in the order they were
// put. A line or button that comes out empty is left out, as it is when sent.
export function notice(step, rule, index, row) {
  const known = fields(rule, index, row);
  const line = text => {
    const all = [...fill(text, known).trim()];
    return all.length <= LINE ? all.join('') : all.slice(0, LINE - 1).join('').trimEnd() + '…';
  };
  const parts = (step.parts || [{type: 'text', text: step.text}, {type: 'button', label: 'Open', does: 'result'}]).map((part, at) => {
    if (part.type !== 'button') return {type: part.type, text: line(part.text), at};
    const {does = 'result'} = part, button = {type: 'button', label: line(part.label), does, at};
    if (does === 'copy') button.text = fill(part.text, known).trim();
    if (does === 'link') button.url = fill(part.url, known).trim();
    return button;
  }).filter(part => part.type !== 'button' ? part.text : part.label && (part.does !== 'link' || safeLink(part.url)));
  return {title: line(step.title) || rule.title || 'New automation', tone: step.tone || 'info', sound: step.sound || '', stays: step.stays || '', parts};
}

// The parts as the pop-up draws them. `button` makes what each button is here.
function body(parts, button) {
  const host = document.createElement('div');
  drawParts(host, parts, button);
  [...host.querySelectorAll('[data-part]')].forEach((el, i) => { if (parts[i].at !== undefined) el.dataset.partAt = parts[i].at; });
  return `<div class="toast-parts">${host.innerHTML}</div>`;
}
const still = part => Object.assign(document.createElement('span'), {className: 'toast-action', textContent: part.label, title: willDo(part)});

const card = (note, parts) => `<div class="toast still" data-front data-kind="prose" data-tone="${e(note.tone)}"><span class="toast-icon">${toneIcon(note.tone)}</span>
  <div class="toast-body"><p class="toast-title" data-part-at="title">${e(note.title)}</p>${parts}</div>
  <span class="toast-close">${icon('failed')}</span></div>`;
const PREVIEWS = {
  popup: note => card(note, body(note.parts, still)),
  phone: note => `<div class="phone-note"><img src="/pwa/icon-180.png" alt=""><div><div class="space"><strong data-part-at="title">${e(note.title)}</strong><small>now</small></div>
    <p>${e(note.parts.filter(part => part.type !== 'button').map(part => part.text).join('\n'))}</p></div></div>
    <small class="stage-hint">A phone shows the words. Tapping it opens the result, with its buttons.</small>`,
  bell: note => `<div class="bell-note"><div class="space"><small data-part-at="title">${e(note.title)}</small><small>Unread · Now</small></div>
    ${body(note.parts, still)}</div>`,
};
export const preview = (kind, note) => PREVIEWS[kind](note);

// A notification as it was sent. With `where`, its run and its block, its
// buttons still work, except the one that opens the page it is on.
export const sentNotice = (sent, where) => card(sent, body(sent.parts, part => {
  if (!where || part.does === 'result') return still(part);
  const button = Object.assign(document.createElement('button'), {type: 'button', className: 'toast-action', textContent: part.label, title: willDo(part)});
  button.dataset.pressPart = `${where}/${sent.parts.indexOf(part)}`;
  return button;
}));

const lines = (text, max) => {
  const rows = (text || '').split('\n').filter(line => line.trim());
  return rows.slice(0, max).map(line => `<li>${e(line)}</li>`).join('') + (rows.length > max ? `<li class="rest">${rows.length - max} more</li>` : '');
};

// A watch that ended without the thing happening ran only its "If it ends" block.
export const ENDED = row => Boolean(row.steps?.some(step => step.name === 'If it ends'));

// What a block made in the run being shown, drawn inside the block itself.
export function output(rule, index, row) {
  const action = rule.actions[index];
  if (!action) {
    // It failed before any block ran, so this is where to say why.
    if (row?.status === 'failed' && !row.steps?.some(step => step.failed)) return `<p class="line bad">${icon('failed')}<span>${e(row.result)}</span></p>`;
    return row ? `<p class="line">${icon('ran')}<span>${e(row.event?.title && row.event.title !== rule.title ? row.event.title : dateText(row.at))}</span></p>` : '';
  }
  const step = made(row, action, index), reminds = action.type === 'remind';
  if (step?.failed) return `<p class="line bad">${icon('failed')}<span>${e(step.result)}</span></p>`;
  // A run that stopped early sent nothing, so its notification isn't drawn as if it had.
  if (row && !step && !(reminds && row.status === 'ran' && !ENDED(row))) {
    return `<p class="line quiet">${row.status === 'running' ? 'Not there yet' : reminds ? 'This run sent nothing' : row.status === 'ran' && !ENDED(row) ? 'Not run yet' : 'Nothing from this run'}</p>`;
  }
  if (reminds) return preview('popup', notice(action, rule, index, row));
  if (!step) return '';
  const head = `<p class="line">${icon('ran')}<span>${e(step.result)}</span></p>`;
  if (!step.output) return head;
  if (action.type === 'script') return `${head}<pre>${e(step.output.split('\n').slice(0, 5).join('\n'))}</pre>`;
  return (action.type === 'prompt' ? '' : head) + `<ul>${lines(step.output, 3)}</ul>`;
}

export const runTab = (row, on, timed) => `<button data-show="${e(runKey(row))}" aria-pressed="${on}" class="${e(row.status)}" title="${e(status[row.status])}: ${e(row.result)}">
  ${icon(row.status)}<span>${e(shortDay(row.at) + (timed ? ', ' + timeText(row.at) : ''))}</span></button>`;
