// What each block hands on, and how it looks: the words an earlier block puts
// into a later one, and the notification, post, draft or list a block produced.
// notices.py fills and sends what this draws. Both are checked against
// tests/fixtures/automation-notices.json, so the preview is what arrives.
import { safeLink, willDo } from '/js/laid-out-notice.js';
import { bannerHtml } from './banner-html.js';
import { answersHtml, askWords, boxHtml, dataHtml, messageHtml, openIn, postKey, serviceMark, spokenWords } from '/js/post-card.js';
import { drawParts, toneIcon } from '/js/toast.js';
import { ARRIVES, HEALTH, POSTS, channelOf, dateText, dayText, e, icon, pageName, special, timeText } from './rules.js';

// A block's name is its title in the stack and its name in a field, such as
// {{Draft: first line}}. It is given when the block is added and never
// changes, so moving blocks keeps every field.
export const NAMES = {channel: 'Slack channel', linear: 'Linear issues', pulls: 'Pull requests', meetings: 'Meetings', runs: 'Orc runs', figma: 'Figma comments', lookup: 'MCP lookup', rota: 'Rota',
  release: 'Codex releases', models: 'New models',
  prompt: 'Draft', script: 'Script', slack: 'Slack message', change: 'Linear change', notion: 'Notion page', act: 'MCP action', remind: 'Notification', banner: 'Banner', note: 'Note', page: 'Vault page', board: 'Vault board', proposal: 'Vault proposal',
  run: 'Orc run', webhook: 'Webhook', ...special};
// What a Linear block was called when blocks had no names of their own, so its runs and the words that use it still find it.
const OLD_NAMES = {...NAMES, linear: 'Linear'};
export const GIVES_NOTHING = new Set(['remind', 'banner', 'note', 'webhook']);
// Blocks that gather something to write from, and the ones among them that hold what other people wrote.
export const COLLECTS = ['channel', 'linear', 'pulls', 'meetings', 'runs', 'figma', 'lookup', 'rota', 'release', 'models'];
const OTHERS = new Set(['channel', 'linear', 'figma', 'lookup', 'rota']);
// Blocks that start an agent with tools of its own.
const AGENTS = new Set(['run', 'page']);
// Written blocks are quoted by their first line; the others say what they did.
const WRITTEN = new Set(['prompt', 'script']);
const TOKEN = /{{\s*([^{}]+?)\s*}}/g;
// The most of one line a notification carries, of one part of a post, and of the title of an issue or a page.
const LINE = 1000, PART = 20000, TITLE = 250;

export function nameFor(type, actions, names = NAMES) {
  const base = names[type] || 'Block', taken = new Set(actions.map(a => a.name));
  let name = base;
  for (let i = 2; taken.has(name); i++) name = `${base} ${i}`;
  return name;
}

// Rules saved before blocks had names get them in the order they run.
export function named(actions) {
  const rows = actions.map(action => ({...action}));
  for (const row of rows) row.name ||= nameFor(row.type, rows, OLD_NAMES);
  return rows;
}

const pull = {'Pull request': ev => ev.title, Number: ev => ev.number && '#' + ev.number, Author: ev => ev.author};
const heardIn = {Message: ev => ev.text, From: ev => ev.from, Channel: ev => ev.channel && '#' + ev.channel, Link: ev => ev.url};
const TRIGGER = {
  meeting: {Meeting: ev => ev.title, Starts: ev => dateText(ev.start), Calendar: ev => ev.calendar},
  lifecycle: {Run: ev => ev.title, Repository: ev => ev.repo, Summary: ev => ev.summary},
  slack: heardIn, mention: heardIn,
  issue: {Issue: ev => ev.issue, 'Issue title': ev => ev.name, 'What changed': ev => ev.changed, 'Changed by': ev => ev.from, Details: ev => ev.text, Link: ev => ev.url},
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
    if (POSTS.has(action.type)) {
      // What was sent gives its own link once it has been, and a change to an issue that issue's number.
      const about = action.type === 'change' && action.does !== 'update' ? {issue: step?.issue} : {};
      for (const [key, value] of Object.entries({...about, link: step?.url})) found.push({key: `${name}: ${key}`, from: name, sent: true, value: value || `[${name}: ${key}]`});
      return;
    }
    // A block the run never got to, or that failed, gave no words of its own.
    const lost = !step || step.failed, whole = lost ? `[${name}]` : String(step.output || step.result || '');
    found.push(WRITTEN.has(action.type) ? {key: `${name}: first line`, from: name, value: firstLine(whole)}
      : {key: `${name}: result`, from: name, value: lost ? whole : String(step.result || firstLine(whole))}, {key: name, from: name, value: whole});
    // Where the rota is. It is the same whether or not anybody was found on it.
    if (action.type === 'rota') found.push({key: `${name}: link`, from: name, sent: true, value: action.link || ''});
  });
  return found;
}

const fill = (text, known) => String(text || '').replace(TOKEN, (token, key) => known.find(item => item.key === key)?.value ?? token);
// The words that each job of a Linear change takes. The page keeps the others, for when their job is picked again.
const TAKES = {create: ['title', 'parts'], comment: ['issue', 'parts'], status: ['issue'], update: ['parts']};
const taken = action => action.type === 'change' ? {...action, title: '', issue: '', parts: [], ...Object.fromEntries(TAKES[action.does].map(key => [key, action[key]]))} : action;
const words = action => action.type === 'script' ? []
  : [action.title, action.text, action.issue, ...(action.parts || []).flatMap(part => [part.text, part.label, part.url]), ...(action.inputs || []).map(one => one.text)];

// The fields a block uses that no block above it gives: it was moved too early,
// or the other is gone. Any other words in brackets are only words.
const FIELD_NAMES = new Set([...Object.values(NAMES), OLD_NAMES.linear, ...Object.values(TRIGGER).flatMap(Object.keys)]);
export function missing(rule, index) {
  const known = fields(rule, index), own = rule.actions[index].name, names = rule.actions.map(a => a.name);
  const used = words(taken(rule.actions[index])).flatMap(text => [...String(text || '').matchAll(TOKEN)].map(found => found[1]));
  return [...new Set(used)].filter(key => {
    const name = key.split(':')[0];
    return name !== own && !known.some(item => item.key === key) && (names.includes(name) || FIELD_NAMES.has(name.replace(/ \d+$/, '')));
  });
}

// The blocks whose words the one at `index` is handed: every Collect block right
// above it, or the last that made something. What only sends or starts something is looked past.
export function handed(rule, index) {
  const above = rule.actions.slice(0, index).filter(a => !GIVES_NOTHING.has(a.type) && !POSTS.has(a.type) && a.type !== 'run');
  const last = above.findLastIndex(a => !COLLECTS.includes(a.type));
  return above.slice(last === above.length - 1 ? -1 : last + 1);
}

// An agent asks before it starts when it reads words other people wrote. One that started
// by itself on such words before Orc asked still does, until it is given them from anywhere
// else. The server decides that as it saves (engine.py's ask_first), and this says so before.
const othersWords = (rule, index) => [rule.trigger, ...rule.actions.slice(0, index)].map(row => row.type).filter(type => ARRIVES.has(type) || OTHERS.has(type));
export function asksFirst(rule, index, data) {
  if (!AGENTS.has(rule.actions[index].type)) return false;
  const saved = data.rules?.find(item => item.id === rule.id), was = named(saved?.actions || []);
  const at = was.findIndex(a => a.name === rule.actions[index].name), before = at < 0 || was[at].asks ? [] : othersWords(saved, at);
  return othersWords(rule, index).some(type => !before.includes(type));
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
    if (does === 'terminal') button.command = (part.command || '').trim();
    if (does === 'link') button.url = fill(part.url, known).trim();
    return button;
  }).filter(part => part.type !== 'button' ? part.text : part.label && (part.does !== 'link' || safeLink(part.url)));
  return {title: line(step.title) || rule.title || 'New automation', tone: step.tone || 'info', sound: step.sound || '', stays: step.stays || '', parts};
}

// What a banner has beside its words: its hours, its picture, and the rota it was found on.
export const overPrompt = ({type, art, from, to}, rule, index) => type !== 'banner' ? {} : {rule: rule.id || 'new', done: {}, art, from, to,
  rota: rule.actions.slice(0, index).find(above => above.type === 'rota')?.link ?? null};

// Slack's marks for calling a whole channel, a group or one person. Somebody
// else's words never carry one into a post.
const CALL = /<(?:!(here|channel|everyone|subteam\^\w+)|@(\w+))(?:\|@?([^<>]*))?>/g, CALL_ALL = /@(?=(?:here|channel|everyone)\b)/gi;
// Linear calls the person whose page an address leads to, with or without words of its own.
const PROFILE = '(?:https?://)?(?:www\\.)?linear\\.app/[^\\s/()<>]+/profiles/';
const PERSON = new RegExp(`\\[([^\\]\\n]*)\\]\\(<?${PROFILE}[^\\s()]*\\)|<?${PROFILE}([\\w.%-]+)[^\\s()<>\\]]*>?`, 'gi');
// An address goes first: what it leaves could read as one of Slack's marks.
const plain = text => text.replace(PERSON, (link, label, who) => '@' + (label || who || ''))
  .replace(CALL, (mark, all, who, name) => '@' + (name || all || who)).replace(CALL_ALL, '@\u200b');

// What Markdown adds to a line's words, for what shows words alone, such as an issue's title.
const STARTS = /^\s*(?:#{1,6}|>|[-*+]|\d+[.)])\s+/, MARKS = /\[([^\]]*)\]\([^)]*\)|\*\*|~~|`/g;
const bare = text => text.replace(STARTS, '').replace(MARKS, (mark, label) => label || '').trim().replace(/\s+/g, ' ');
// An issue's number, by itself, at the start of a title or in an issue's address.
const NUMBER = /(?:^|\s|\/issue\/)([A-Za-z]\w*-\d+)\b/;

// What a post with one text says: that text, and over it the one plain line that names something new.
const worded = ({title, parts = []}, line, titled) => [...titled ? [{type: 'head', text: [...bare(firstLine(line(title)))].slice(0, TITLE).join('')}] : [],
  ...parts.map(part => ({type: 'text', text: line(part.text)}))].filter(part => part.text);

// What a Linear change would do: the words it takes, and beside them what else somebody chose for it.
function changeOf({does, title, parts, ...chosen}, line) {
  const number = line(chosen.issue).match(NUMBER)?.[1].toUpperCase();
  const [at, data] = {
    create: () => [chosen.teamName || chosen.team || 'a team', {Status: chosen.status, Assignee: chosen.assigneeName || chosen.assignee}],
    comment: () => [number || 'an issue', {}],
    status: () => [number || 'an issue', {'New status': chosen.status}],
    update: () => [chosen.projectName || chosen.project || 'a project', {Health: HEALTH[chosen.health || 'onTrack']}],
  }[does]();
  return {service: 'linear', does, at, status: does === 'status' ? chosen.status || 'another status' : chosen.status, parts: worded({title, parts}, line, does === 'create'),
    data: Object.entries(data).filter(([, text]) => text).map(([name, text]) => ({name, text}))};
}

// What a posting block would send, its words filled from `row`. A line or link that comes out empty is left out.
export function postOf(action, rule, index, row) {
  const known = fields(rule, index, row).map(item => ({...item, value: plain(item.value)}));
  const line = text => [...fill(text, known).trim()].slice(0, PART).join('');
  if (action.type === 'change') return changeOf(taken(action), line);
  if (action.type === 'notion') return {service: 'notion', does: 'page', at: pageName(action.under) || 'Notion', parts: worded(action, line, true)};
  if (action.type === 'act') return {service: 'mcp', does: 'act', at: action.serverName || 'a server', tool: action.toolName || 'a tool', parts: [],
    data: action.inputs.map(({key, label, text}) => ({name: label, text: line(text), key})).filter(row => row.text)};
  const parts = [{type: 'head', text: line(action.title).replace(/\s+/g, ' ')}, ...(action.parts || []).map(part => part.type === 'button'
    ? {type: 'link', label: line(part.label), url: line(part.url)} : {type: part.type, text: line(part.text)})];
  const channel = channelOf(action, rule);
  return {service: 'slack', does: action.goes === 'thread' ? 'reply' : 'post', at: channel ? '#' + channel : 'a channel',
    parts: parts.filter(part => part.type === 'link' ? part.label && part.url.startsWith('https://') && safeLink(part.url) : part.text)};
}

// A message as Slack shows it: `html` is what it says.
const initials = name => name.split(/\s+/).filter(Boolean).slice(0, 2).map(word => [...word][0]).join('');
const slackNote = (who, at, html) => `<div class="slack-note"><span class="face" aria-hidden="true">${e(initials(who))}</span><div>
  <p class="who"><strong>${e(who)}</strong><small>${e(at)}</small></p>${html}</div></div>`;
// What somebody said there, which started a run.
export const heard = ({from, at, text}) => slackNote(from, timeText(at), messageHtml([{type: 'text', text: text || 'A message with no words'}]));
// Anything in another app, under where it is there.
const ticket = (at, html) => `<div class="in-app"><small class="room">${e(at)}</small><div class="ticket">${html}</div></div>`;
const heading = text => `<div class="post-words"><p><strong>${e(text)}</strong></p></div>`;
// What happened to an issue, which started a run.
export const happened = ({issue, name, changed, from, at, url, text}) => ticket(issue, `${heading(name)}
  <small>${e([changed, from, timeText(at)].filter(Boolean).join(' · '))}</small>${text ? messageHtml([{type: 'text', text}]) : ''}<a href="${e(url)}" target="_blank" rel="noopener">${openIn('linear')}</a>`);
const inApp = (post, who, at, html) => ticket(post.at, html + dataHtml(post));
// Where each kind of post is read, around what it says. A reply is under the message it answers.
const PLACES = {
  slack: (post, who, at, html, event) => {
    const replies = post.does === 'reply', above = replies && event?.from ? `${heard(event)}<small class="replies">1 reply</small>` : '';
    return `<div class="in-slack"><small class="room">${e(post.at)}${replies ? ', in a thread' : ''}</small>${above}${slackNote(who, at, html)}</div>`;
  },
  linear: inApp, notion: inApp,
  mcp: post => ticket(post.at, heading(post.tool) + dataHtml(post)),
};
// What a phone's alert opens, after "this".
const CALLED = {slack: 'message', linear: 'change', notion: 'page', mcp: 'request'};

// Whether an agent that a press started is still at work on a vault's page. A run answers for itself.
const going = (row, step) => row?.status === 'running' && step.post?.does === 'build' && step.output === undefined;
// How a block went, with the way to what it sent. What it started in Orc opens on this page.
const wentLine = (row, step) => `<p class="line ${step.failed ? 'bad' : going(row, step) ? 'quiet' : ''}">${icon(step.failed ? 'failed' : step.skipped ? 'skipped' : going(row, step) ? 'running' : 'ran')}<span>${e(step.result)}${
  step.url && step.post ? ` <a href="${e(step.url)}" ${step.url.startsWith('#') ? '' : 'target="_blank" rel="noopener"'}>${openIn(step.post.service)}</a>` : ''}</span></p>`;
export const waitingLine = row => `<p class="line held"><i class="dot"></i><span>Waiting for you since ${e(timeText(row.at))}</span></p>`;

// A post of the run in `row`: while it waits, its words to change and its two
// buttons, and after that how it went, with what an agent answered. `placed` puts the words where they are read.
export function postCard(row, step, {post = step.post, placed} = {}) {
  if (!step.held) return `<div class="post-card">${wentLine(row, step)}${step.output ? `<div class="output-text">${e(step.output)}</div>` : ''}${
    placed ? placed(messageHtml(post.parts)) : boxHtml(post) + dataHtml(post)}</div>`;
  const key = postKey({event: row.id, step: row.steps.indexOf(step)}), box = boxHtml(post, key);
  return `<div class="post-card" data-waits="${e(key)}">${waitingLine(row)}${placed ? placed(box) : box + dataHtml(post)}${answersHtml(post)}</div>`;
}

const POST_PREVIEWS = {
  there: (post, {row, step, me}) => {
    const placed = html => PLACES[post.service](post, me || 'You', row ? timeText(row.at) : '09:00', html, row?.event);
    return step ? postCard(row, step, {post, placed}) : placed(messageHtml(post.parts));
  },
  popup: (post, {from}) => {
    const {title, note, button} = askWords(post);
    return still({icon: serviceMark(post.service), title, body: `<p class="toast-description">${e(from)}</p>${boxHtml(post)}${dataHtml(post)}<p class="toast-detail">${e(note)}</p>
      <div class="toast-actions"><span class="toast-action">${e(button)}</span><span class="toast-action">Skip</span></div>`});
  },
  phone: post => phoneNote(askWords(post).title, spokenWords(post), `Tapping it opens this ${CALLED[post.service]}, with ${e(askWords(post).button)} and Skip.`),
};
export const previewPost = (kind, post, shown) => POST_PREVIEWS[kind](post, shown);

// The parts as the pop-up draws them. `button` makes what each button is here.
function body(parts, button) {
  const host = document.createElement('div');
  drawParts(host, parts, button);
  [...host.querySelectorAll('[data-part]')].forEach((el, i) => { if (parts[i].at !== undefined) el.dataset.partAt = parts[i].at; });
  return `<div class="toast-parts">${host.innerHTML}</div>`;
}
const stillButton = part => Object.assign(document.createElement('span'), {className: 'toast-action', textContent: part.label, title: willDo(part)});

// A pop-up and a phone's alert, drawn still. `opens` marks a title whose own words can be changed.
const OPENS_TITLE = 'data-part-at="title"';
const still = ({tone = 'info', icon: mark = toneIcon(tone), title, body: inner}, opens = '') => `<div class="toast still" data-front data-kind="prose" data-tone="${e(tone)}"><span class="toast-icon">${mark}</span>
  <div class="toast-body"><p class="toast-title" ${opens}>${e(title)}</p>${inner}</div>
  <span class="toast-close">${icon('failed')}</span></div>`;
const phoneNote = (title, text, hint, opens = '') => `<div class="phone-note"><img src="/pwa/icon-180.png" alt=""><div><div class="space"><strong ${opens}>${e(title)}</strong><small>now</small></div>
    <p>${e(text)}</p></div></div><small class="stage-hint">${hint}</small>`;
const PREVIEWS = {
  prompt: note => `<div class="nc-banner-still" inert>${bannerHtml(note)}</div>`,
  popup: note => still({...note, body: body(note.parts, stillButton)}, OPENS_TITLE),
  phone: note => phoneNote(note.title, note.parts.filter(part => part.type !== 'button').map(part => part.text).join('\n'),
    'A phone shows the words. Tapping it opens the result, with its buttons.', OPENS_TITLE),
  bell: note => `<div class="bell-note"><div class="space"><small ${OPENS_TITLE}>${e(note.title)}</small><small>Unread · Now</small></div>
    ${body(note.parts, stillButton)}</div>`,
};
export const preview = (kind, note) => PREVIEWS[kind](note);

// A notification as it was sent. With `where`, its run and its block, its
// buttons still work, except the one that opens the page it is on.
export const sentNotice = (sent, where) => still({...sent, body: body(sent.parts, part => {
  if (!where || part.does === 'result') return stillButton(part);
  const button = Object.assign(document.createElement('button'), {type: 'button', className: 'toast-action', textContent: part.label, title: willDo(part)});
  button.dataset.pressPart = `${where}/${sent.parts.indexOf(part)}`;
  return button;
})});

// A watch that ended without the thing happening ran only its "If it ends" block.
export const ENDED = row => Boolean(row.steps?.some(step => step.name === 'If it ends'));

// The first line of what a block made in the run being shown, inside the block itself.
export function output(rule, index, row) {
  const action = rule.actions[index];
  if (!action) {
    // It failed before any block ran, so this is where to say why.
    if (row?.status === 'failed' && !row.steps?.some(step => step.failed)) return `<p class="line bad">${icon('failed')}<span>${e(row.result)}</span></p>`;
    return row ? `<p class="line">${icon('ran')}<span>${e(row.event?.title && row.event.title !== rule.title ? row.event.title : dateText(row.at))}</span></p>` : '';
  }
  const step = made(row, action, index), reminds = action.type === 'remind';
  if (step?.failed) return `<p class="line bad">${icon('failed')}<span>${e(step.result)}</span></p>`;
  if (row && !step) {
    return `<p class="line quiet">${row.status === 'held' ? 'Runs once you’ve answered the one above' : row.status === 'running' ? 'Not there yet' : row.status === 'ran' && !ENDED(row) ? 'Not run yet' : reminds ? 'This run sent nothing' : 'Nothing from this run'}</p>`;
  }
  if (!step) return '';
  if (action.type !== 'prompt' || !step.output) return wentLine(row, step);
  const more = step.output.split('\n').filter(line => line.trim()).length - 1;
  return `<p class="line"><span>${e(firstLine(step.output))}${more > 0 ? `, and ${more} more line${more > 1 ? 's' : ''}` : ''}</span></p>`;
}
