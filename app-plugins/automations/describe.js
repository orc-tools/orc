import { askWords } from '/js/post-card.js';
import { asksFirst, postOf } from './output.js';
import { ARRIVES, DOES, HEADER_LINE, POSTS, WAITS, access, actions, changeTo, channelOf, dateText, e, fileName, github, icon, languages, pageName, special, unfilled, when } from './rules.js';

// Steps whose drafts use the automation's own model; vault pages use the vault's.
const MODEL_STEPS = new Set(['prompt', 'proposal', ...Object.keys(github)]);
const EXAMPLES = ['Remind me every Friday at 16:00 to write my weekly update',
  'Every weekday at 17:00, draft my standup from what I merged today',
  'When CI fails on my pull requests, find a fix'];
const BOLT = '<path d="M13 2.5 5 13.5h6.5L10.5 21.5 19 10.5h-6.5L13 2.5Z"/>';
let others = [], listed = (agent, model) => model;
import('/js/model-picker.js');
import('/js/launch-options.js').then(mod => { others = mod.ncAgentOptions().map(([id]) => id).filter(id => id !== 'claude'); });
import('/js/launch-selection.js').then(mod => { listed = (agent, model) => mod.launchModelFor(agent, model) || model; });

// Automations draft with Claude Code, so their pickers list only Claude models.
export function claudePicker(picker, model) {
  if (picker) picker.selection = {agent: 'claude', model: model ? listed('claude', model) : undefined, hidden: others};
}

const svg = paths => `<svg viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;

export const usesModel = rule => rule.actions.some(a => MODEL_STEPS.has(a.type));
// Run once now repeats the steps without the trigger, which only makes sense for steps that need no event.
export const runsOnce = rule => !(rule.trigger.type in github) && !ARRIVES.has(rule.trigger.type) && !['lifecycle', 'watch', 'once'].includes(rule.trigger.type);
export const finishesInEditor = rule => rule.actions[0]?.type === 'webhook';

export function localMinute(date = new Date()) {
  const pad = n => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// What the editor needs beyond what the server checked: the webhook's blank fields and an empty history.
export function forEditor(rule) {
  const copy = JSON.parse(JSON.stringify(rule));
  copy.history = [];
  if (finishesInEditor(copy)) copy.actions[0] = {type: 'webhook', url: '', auth: 'none', payload: ''};
  if (copy.trigger.type === 'watch') copy.otherwise ||= [];
  return copy;
}

// A notification or a post line by line, with everything its buttons would do.
function laidOut(a, rule, data) {
  const button = part => {
    const {does = 'result'} = part, project = data.projects[part.project] || part.project?.split('/').pop();
    const more = {link: part.url, copy: part.text, terminal: part.command, later: WAITS[part.wait || '1h'], run: `${project}: ${part.text}`,
      compose: part.text, on: (part.automations || []).map(id => data.rules?.find(r => r.id === id)?.title || id).join(', '), header: `#${part.channel}, ${part.pattern || HEADER_LINE}`,
      automation: data.rules?.find(r => r.id === part.automation)?.title || part.automation}[does];
    return `“${part.label}” ${DOES[does][0].toLowerCase() + DOES[does].slice(1)}${more ? `: ${more}` : ''}`;
  };
  if (POSTS.has(a.type)) {
    const {does, data = []} = postOf(a, rule, rule.actions.indexOf(a)), at = a.type === 'notion' ? pageName(a.under) : '#' + channelOf(a, rule);
    return [a.type === 'change' ? changeTo(a) : `${does === 'reply' ? 'Reply in the thread' : actions[a.type]}, in ${at}`, a.title,
      ...(a.parts || []).map(part => part.type === 'button' ? `${part.label}: ${part.url}` : part.text), ...(does === 'status' ? [] : data).map(({name, text}) => `${name}: ${text}`),
      `It waits for you to press ${askWords({does}).button}`, a.phone && 'Your phone hears when it’s ready'].filter(Boolean).map(unfilled);
  }
  return [`${actions[a.type]}: ${a.title || rule.title}`, ...a.type === 'banner' ? [`It shows from ${a.from} to ${a.to}`] : [], ...a.parts.map(part => part.type === 'button' ? button(part) : part.text),
    ...a.phone ? ['It goes to your phone too'] : []].map(unfilled);
}

// Any other step: what it does, and when an Orc run waits before it starts.
function step(a, rule, data) {
  if (a.type === 'webhook') return ['Send a webhook'];
  if (a.type === 'script') return [`${actions.script}: ${languages[a.language]}, ${access[a.access].toLowerCase()}${a.sites.length ? `, can reach ${a.sites.join(', ')}` : ''}`];
  const label = special[a.type] || actions[a.type] || a.type;
  const text = {linear: a.valueName || a.value, channel: '#' + a.channel, figma: fileName(a.file), rota: `${a.who}, ${a.from === 'calendar' ? 'in your calendar' : a.link}`}[a.type] || a.text;
  // Shown whole: Run once now executes exactly this text.
  return [text ? `${label}: ${text}` : label, ...asksFirst(rule, rule.actions.indexOf(a), data) ? ['It asks you before it starts'] : []];
}

function card(rule, data) {
  const t = rule.trigger;
  const vault = rule.actions.find(a => a.vault)?.vault;
  const where = rule.project ? data.projects[rule.project] || rule.project.split('/').pop() : vault ? data.vaults[vault] || vault : '';
  const command = t.type === 'watch' && t.check.type === 'command' ? t.check.command : '';
  const model = usesModel(rule)
    ? '<orc-model-picker class="draft-model" floating aria-label="Draft model"></orc-model-picker>'
    : rule.actions.some(a => a.type === 'page') ? 'The vault’s own model' : '';
  const editor = finishesInEditor(rule);
  return `<div class="draft">
    <div class="draft-head"><h3>${e(rule.title)}</h3>${editor ? '' : '<button class="link" data-chat="editor">Open in editor</button>'}</div>
    <dl><dt>When</dt><dd>${e(t.type === 'once' ? 'Once, ' + dateText(t.at) : when(rule))}</dd>
      <dt>Do</dt><dd>${rule.actions.map(a => `${(a.parts || POSTS.has(a.type) ? laidOut : step)(a, rule, data).map(line => `<span>${e(line)}</span>`).join('')}${a.type === 'script'
        ? `<pre><code>${e(a.text)}</code></pre><small>Creating this automation approves it.</small>` : ''}`).join('')}</dd>
      ${where ? `<dt>Where</dt><dd>${e(where)}</dd>` : ''}
      ${command ? `<dt>Command</dt><dd><code>${e(command)}</code><small>Orc runs it on its own. Creating this automation approves it.</small></dd>` : ''}
      ${model ? `<dt>Model</dt><dd>${model}</dd>` : ''}</dl>
    <div class="draft-actions">${editor
      ? '<button class="primary" data-chat="editor">Finish in editor</button><small>Add the webhook address there.</small>'
      : `<button class="primary" data-chat="create">Create automation</button>${runsOnce(rule) ? '<button data-chat="once">Run once now</button>' : ''}`}</div>
  </div>`;
}

function message(row, latest, data) {
  if (row.role === 'user') return `<div class="me">${e(row.text)}</div>`;
  // The newest draft keeps its card through later errors and questions.
  const draft = row === latest.draft ? card(row.rule, data) : '';
  const chips = row === latest.reply && row.suggestions?.length
    ? `<div class="chips">${row.suggestions.map(s => `<button data-say="${e(s)}">${e(s)}</button>`).join('')}</div>` : '';
  return `<p class="orc${row.error ? ' error' : ''}">${e(row.text)}</p>${draft}${chips}`;
}

export function chat(talk, data) {
  const replies = [...talk.messages].reverse().filter(row => row.role === 'orc');
  const latest = {draft: replies.find(row => row.rule), reply: replies.find(row => !row.error)};
  const intro = talk.messages.length ? '' : `<p class="orc">Say what Orc should do and when. Nothing runs until you create it.</p>
    <div class="chips">${EXAMPLES.map(s => `<button data-say="${e(s)}">${e(s)}</button>`).join('')}</div>
    <a class="link" href="#automations/templates">Start from a template</a>`;
  return `<header class="chat-head">${svg(BOLT)}<h2 id="automation-chat-title">New automation</h2>
      <button class="close" data-chat="close" aria-label="Close">${icon('failed')}</button></header>
    <div class="thread" role="log" aria-live="polite">${intro}${talk.messages.map(row => message(row, latest, data)).join('')}
      ${talk.busy ? '<p class="pending-status">Setting it up…</p>' : ''}</div>
    <form class="composer">
      <textarea rows="2" aria-label="Describe an automation" placeholder="${talk.messages.length ? 'Change anything, or describe another…' : 'Every Monday at 9, …'}">${e(talk.text)}</textarea>
      <div class="row"><span class="hint" id="automation-setup-label">Setup uses</span>
        <orc-model-picker class="setup-model" floating aria-labelledby="automation-setup-label"></orc-model-picker>
        <button class="send primary" type="submit" aria-label="Send" ${talk.busy ? 'disabled' : ''}>${svg('<path d="M12 19V5m-6 6 6-6 6 6"/>')}</button></div>
    </form>`;
}

// The chat beside the Automations page. It keeps nothing once closed.
export function mountChat({after, api, signal, data, edit}) {
  const el = document.createElement('section');
  el.id = 'automations-chat';
  el.hidden = true;
  el.setAttribute('aria-labelledby', 'automation-chat-title');
  after.after(el);
  let talk, setupModel = 'sonnet';
  const latest = () => [...talk.messages].reverse().find(row => row.role === 'orc' && row.rule)?.rule;

  function draw() {
    const box = el.querySelector('textarea');
    if (box) talk.text = box.value;
    el.innerHTML = chat(talk, data() || {projects: {}, vaults: {}});
    claudePicker(el.querySelector('.setup-model'), setupModel);
    claudePicker(el.querySelector('.draft-model'), latest()?.model);
    const thread = el.querySelector('.thread');
    if (talk.messages.length) thread.scrollTop = thread.scrollHeight;
  }
  function open() {
    if (el.hidden) talk = {messages: [], busy: false, text: ''};
    el.hidden = false;
    draw();
    el.querySelector('textarea').focus();
  }
  function close() {
    el.hidden = true;
    el.replaceChildren();
    talk = null;
  }
  const fail = error => {
    talk.messages.push({role: 'orc', text: error.message, error: true});
  };
  async function say(text) {
    text = text.trim();
    if (!text || talk.busy) return;
    talk.messages.push({role: 'user', text});
    talk.busy = true;
    talk.text = '';
    el.querySelector('textarea').value = '';
    draw();
    const asked = talk;
    try {
      const reply = await api('describe', {model: setupModel, draft: latest() || null,
        messages: talk.messages.filter(row => !row.error).map(({role, text}) => ({role, text}))});
      if (asked !== talk) return;
      talk.messages.push({role: 'orc', text: reply.reply, rule: reply.rule, suggestions: reply.suggestions});
      if (reply.rule) talk.onceId = '';
    } catch (error) {
      if (asked !== talk) return;
      fail(error);
    }
    talk.busy = false;
    draw();
    el.querySelector('textarea').focus();
  }
  async function act(kind) {
    const rule = latest();
    if (kind === 'close') {
      // A quick Escape after a model pick can land before the phone shell
      // retires the picker's history entry. Replace the chat's entry, not that one.
      if (window.history.state?.orcLayer) {
        const closing = talk;
        await new Promise(resolve => window.addEventListener('popstate', resolve, {once:true, signal}));
        if (talk !== closing || location.hash !== '#automations/describe') return;
      }
      close();
      window.history.replaceState(window.history.state, '', '#automations');
      after.querySelector('.links .primary')?.focus();
      return;
    }
    if (kind === 'editor') { edit(forEditor(rule)); close(); return; }
    if (talk.acting) return;
    const asked = talk;
    talk.acting = true;
    el.querySelectorAll('[data-chat=create], [data-chat=once]').forEach(button => { button.disabled = true; });
    try {
      const once = kind === 'once';
      // A run that failed after its save is retried without saving another copy.
      const id = once && talk.onceId || (await api('save', {rule: once
        ? {...rule, trigger: {type: 'once', at: localMinute()}, enabled: false} : {...rule, enabled: true}})).id;
      if (once) {
        asked.onceId = id;
        await api('run', {id});
      }
      if (asked === talk) close();
      location.hash = 'automations/' + id;
    } catch (error) {
      if (asked !== talk) return;
      talk.acting = false;
      fail(error);
      draw();
    }
  }
  el.addEventListener('submit', event => { event.preventDefault(); say(el.querySelector('textarea').value); }, {signal});
  el.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.defaultPrevented && !event.isComposing) {
      event.preventDefault();
      event.stopPropagation();
      act('close');
    } else if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.target.matches('textarea')) {
      event.preventDefault();
      say(event.target.value);
    }
  }, {signal});
  el.addEventListener('click', event => {
    if (event.target.closest('a')) { close(); return; }
    const button = event.target.closest('button');
    if (!button || button.disabled) return;
    if (button.dataset.say) say(button.dataset.say);
    else if (button.dataset.chat) act(button.dataset.chat);
  }, {signal});
  el.addEventListener('change', ({target}) => {
    if (!target.matches?.('orc-model-picker')) return;
    const setup = target.classList.contains('setup-model');
    const {agent, model} = target.choice;
    if (agent && agent !== 'claude') {
      talk.messages.push({role: 'orc', text: 'Automations draft with Claude, so pick a Claude model.', error: true});
      draw();
    } else if (model) {
      if (setup) setupModel = model;
      else { latest().model = model; talk.onceId = ''; }
      claudePicker(target, model);
    }
  }, {signal});
  return {open, close, el};
}
