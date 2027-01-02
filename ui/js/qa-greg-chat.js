// Greg's conversation about a run being tested (ui/qa_chat.py): its messages and
// cards, the box to type in, and the talk with the server. It belongs to this
// window: a reload keeps it, and closing the window deletes it.

import { escapeHtml, inlineMarkdown } from './qa-step-text.js';

// The most a message can be (TEXT_MAX in ui/qa_chat.py).
const TEXT_MAX = 8000;
const POLL_MS = 700;
const CHEVRON = '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.5 5 6.5 8 3.5"/></svg>';
const EFFORT_LABELS = { low: 'Low', medium: 'Medium', high: 'High' };
// `path/to/file.ext` or `path/to/file.ext:41`, as Greg is told to cite code.
const FILE_REF = /<code class="mono">((?:[\w@.-]+\/)*[\w@.-]+\.[A-Za-z0-9]+(?::\d+(?:-\d+)?)?)<\/code>/g;

export function stored(storage, key) {
  try { return storage.getItem(key); } catch { return null; }
}

export function store(storage, key, value) {
  try { storage.setItem(key, value); } catch { /* this window only */ }
}

// The face the active theme draws for Gary, which Greg wears until he has
// one of his own. qa.html has already painted the theme onto <html>.
function gregFace() {
  const themeId = document.documentElement.dataset.funMode;
  const plugin = (window.ORC_APP_PLUGINS?.plugins || [])
    .find(entry => entry.enabled && !entry.error && entry.contributes?.theme?.id === themeId);
  const file = plugin?.contributes.theme.gary;
  return plugin?.base && file ? plugin.base + file : '/assets/persona/gary.png';
}

// Greg's reply as HTML: paragraphs, short lists and fenced code. Every character
// of it is escaped first, because it can quote a pull request someone else wrote.
function gregMarkdown(text) {
  const html = [];
  let paragraph = [];
  let list = null;
  let fence = null;
  const closeParagraph = () => {
    if (paragraph.length) html.push(`<p>${paragraph.map(inlineMarkdown).join('<br>')}</p>`);
    paragraph = [];
  };
  const closeList = () => {
    if (list) html.push(`<${list.tag}>${list.items.map(item => `<li>${inlineMarkdown(item)}</li>`).join('')}</${list.tag}>`);
    list = null;
  };
  for (const line of String(text ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    if (fence) {
      if (/^\s*```/.test(line)) {
        html.push(`<pre class="mono">${escapeHtml(fence.join('\n'))}</pre>`);
        fence = null;
      } else fence.push(line);
      continue;
    }
    if (/^\s*```/.test(line)) {
      closeParagraph();
      closeList();
      fence = [];
      continue;
    }
    const item = line.match(/^\s*(?:([-*+])|(\d+)[.)])\s+(.*)$/);
    if (item) {
      closeParagraph();
      const tag = item[1] ? 'ul' : 'ol';
      if (list && list.tag !== tag) closeList();
      list = list || { tag, items: [] };
      list.items.push(item[3]);
      continue;
    }
    if (!line.trim()) {
      closeParagraph();
      closeList();
      continue;
    }
    // A wrapped line carries on the list item above it.
    if (list && /^\s+\S/.test(line)) {
      list.items[list.items.length - 1] += ' ' + line.trim();
      continue;
    }
    closeList();
    const heading = line.match(/^\s*#{1,6}\s+(.*)$/);
    if (heading) {
      closeParagraph();
      html.push(`<p><b>${inlineMarkdown(heading[1].replace(/\*\*/g, ''))}</b></p>`);
    } else paragraph.push(line.trim());
  }
  if (fence) html.push(`<pre class="mono">${escapeHtml(fence.join('\n'))}</pre>`);
  closeParagraph();
  closeList();
  return html.join('').replace(FILE_REF, '<code class="mono qa-chat-ref">$1</code>');
}

// The small label over a card, by what it does.
const ACTION_KIND = {
  page: 'Page', step: 'Step', 'add-step': 'Step added', 'edit-step': 'Step changed',
  'move-step': 'Step moved', 'remove-step': 'Step removed', setup: 'Set up',
};
const STEP_ACTIONS = ['add-step', 'edit-step', 'move-step', 'remove-step'];
const WINDOW_ACTIONS = ['page', 'step', 'tab'];

// The label of a card's button, and whether it can be pressed. A window card
// that `waits` is still to be opened; elsewhere it was, as the answer landed.
function actionButton(action, { waits }) {
  if (WINDOW_ACTIONS.includes(action.kind)) {
    const label = waits ? 'Open' : action.kind === 'step' ? 'Shown' : 'Opened';
    return { label, act: 'again', press: true };
  }
  if (STEP_ACTIONS.includes(action.kind)) {
    if (action.state === 'done') return { label: 'Undo', act: 'undo', press: true };
    if (action.state === 'undone') return { label: 'Undone', act: null, press: false };
    return { label: 'Not done', act: null, press: false };
  }
  if (action.state === 'running') return { label: 'Running…', act: null, press: false };
  if (action.state === 'done') return { label: 'Done', act: null, press: false };
  if (action.state === 'failed') return { label: 'Try again', act: 'do', press: true };
  return { label: 'Do it', act: 'do', press: true };
}

// The setups in an answer still waiting for Do it, for its Do all button.
function waitingSetups(actions) {
  return (actions || []).filter(action => action.kind === 'setup' && (action.state === 'ready' || action.state === 'failed'));
}

function doAllLabel(count) {
  return count === 2 ? 'Do both' : `Do all ${count}`;
}

const conversations = new Map(); // run id → { session, kept, shown, draft, data }
const chatUrlOf = runId => `/runs/${encodeURIComponent(runId)}/qa/chat`;

function sendLeave(runId) {
  try {
    navigator.sendBeacon(chatUrlOf(runId), JSON.stringify({ action: 'leave', session: conversations.get(runId).session }));
  } catch { /* the server forgets a chat nobody reads */ }
}

// A reload looks like closing from here, so the server waits a moment for this
// window to ask again before it deletes the chat. Orc.app tells the server
// itself when its QA window closes.
window.addEventListener('pagehide', () => {
  for (const [runId, { kept, shown }] of conversations) if (kept || shown) sendLeave(runId);
});

// This window's conversation about a run, which every place that shows it shares.
function conversation(runId) {
  let found = conversations.get(runId);
  if (!found) {
    const key = 'orc-qa-chat-session:' + runId;
    let session = stored(sessionStorage, key);
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(session || '')) {
      session = (crypto.randomUUID?.() || `w-${Date.now()}-${Math.random().toString(36).slice(2)}`).slice(0, 64);
      store(sessionStorage, key, session);
    }
    conversations.set(runId, found = { session, kept: false, shown: 0, draft: '' });
  }
  return found;
}

// Greg's conversation about a run, without a place of its own: his card in the
// QA window (qa-greg.js) and the first screen of the run's QA tab (qa-tab.js)
// each lay out `messages` and `form`, and draw them with `paint`.
//
// `where()` is sent with a message: {step, page, screen}. `perform(action)` does
// a window card, and returns a line to show when it could not. With `inline` the
// chat is part of a page that scrolls (`scroller`), a window card waits for its
// press there, and the conversation outlives the QA session it carries on into.
export function createGregChat({ runId, where, announce, perform = () => null, stepsChanged = () => {}, isActive = () => true,
  onPaint, onInput = () => {}, onEscape = () => {}, submits = event => event.key === 'Enter' && !event.shiftKey && !event.isComposing,
  inline = false, scroller = null, placeholder, hello = '' }) {
  const ac = new AbortController();
  const { signal } = ac;
  const shared = conversation(runId);
  const { session } = shared;
  if (inline) shared.kept = true;
  shared.shown += 1;
  const chatUrl = chatUrlOf(runId);
  const face = gregFace();

  const chat = {
    // The last answer from the server. The page it is part of starts from the
    // one it had, so the messages are there as it opens.
    data: inline && shared.data || null,
    sending: null,       // the message on its way, shown before the server has it
    stopping: false,
    error: null,
    cardErrors: {},      // "message/card" → why a window card could not do its thing
    menu: false,
  };
  let seq = 0;
  let applied = 0;
  let pollTimer = null;
  let disposed = false;
  // What is drawn now, so a repaint with nothing new leaves scroll and focus alone.
  let drawnMessages = null;
  let drawnMenu = null;

  const messages = document.createElement('div');
  messages.className = 'qa-chat-msgs';
  messages.setAttribute('role', 'log');
  messages.setAttribute('aria-live', 'polite');
  messages.setAttribute('aria-label', 'Conversation');
  if (!inline) messages.tabIndex = 0;
  const form = document.createElement('form');
  form.className = 'qa-chat-composer';
  form.innerHTML = `<textarea rows="${inline ? 1 : 2}" maxlength="${TEXT_MAX}" aria-label="Message Greg"></textarea>
    <div class="qa-chat-row">
      <button type="button" class="qa-chat-model" data-chat="menu" aria-haspopup="true" aria-expanded="false"></button>
      ${inline ? '<button type="button" class="qa-chat-clear" data-chat="clear">Clear chat</button>' : ''}
      <button type="submit" class="qa-chat-send"></button>
    </div>
    <div class="qa-chat-menu" hidden></div>
    <p class="qa-error qa-chat-error" role="alert" hidden></p>`;
  const input = form.querySelector('textarea');
  const modelButton = form.querySelector('.qa-chat-model');
  const clearButton = form.querySelector('.qa-chat-clear');
  const sendButton = form.querySelector('.qa-chat-send');
  const menu = form.querySelector('.qa-chat-menu');
  const errorLine = form.querySelector('.qa-chat-error');
  const scrolls = scroller || messages;
  // Words not sent yet are there again when the page is.
  if (inline) input.value = shared.draft;

  const working = () => chat.sending ? { status: 'Thinking', draft: '' } : chat.data?.working || null;
  const talking = () => Boolean(chat.sending || chat.data?.messages.length);

  // ---------- network ----------

  // The chat in a response, or an error when what came back is not one.
  async function chatFrom(response) {
    const data = await response.json();
    if (!Array.isArray(data?.messages)) throw new Error('no chat in the answer');
    return data;
  }

  async function load() {
    if (disposed) return;
    const mine = ++seq;
    try {
      const response = await fetch(`/api${chatUrl}?session=${encodeURIComponent(session)}${shared.kept ? '&kept=1' : ''}`, { cache: 'no-store' });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const data = await chatFrom(response);
      if (mine < applied || disposed) return;
      applied = mine;
      apply(data);
    } catch {
      if (mine < applied) return;
      // A turn in flight is asked about again; anything else waits for the next action.
      schedulePoll();
    }
  }

  function schedulePoll() {
    clearTimeout(pollTimer);
    if (!disposed && (chat.data?.working || chat.data?.running)) pollTimer = setTimeout(load, POLL_MS);
  }

  // Window cards are done as the answer that offered them lands, by the window
  // on screen. One put away leaves them to be pressed.
  function runWindowActions(message, index) {
    if (inline || !isActive()) return;
    for (const action of message.actions || []) {
      if (!WINDOW_ACTIONS.includes(action.kind)) continue;
      const problem = perform(action);
      if (problem) chat.cardErrors[`${index}/${action.id}`] = problem;
    }
  }

  function apply(data) {
    const was = chat.data;
    chat.data = shared.data = data;
    if (was?.working && !data.working) {
      const index = data.messages.length - 1;
      const last = data.messages[index];
      announce(last?.error ? 'Greg could not answer.' : last?.stopped ? 'Greg stopped.' : 'Greg answered.');
      if (last?.actions?.length) {
        runWindowActions(last, index);
        if (last.actions.some(action => STEP_ACTIONS.includes(action.kind) && action.state === 'done')) stepsChanged();
      }
    }
    if (was?.running && !data.running) {
      const failed = data.messages.some(message => (message.actions || []).some(action => action.kind === 'setup' && action.state === 'failed'));
      announce(failed ? 'A setup did not work.' : 'The setup finished.');
    }
    onPaint();
    schedulePoll();
  }

  // True when the server took it, false when it refused, and null when its
  // answer never came back whole, so it may have taken it.
  async function act(body) {
    chat.error = null;
    try {
      const response = await fetch(chatUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body, session }),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        chat.error = payload?.error || `That did not work (HTTP ${response.status}).`;
        return false;
      }
      const data = await chatFrom(response);
      chat.sending = null;
      applied = ++seq;
      apply(data);
      return true;
    } catch {
      chat.error = 'Orc did not answer. Is it still running?';
      return null;
    }
  }

  async function send() {
    const text = input.value.trim();
    if (!text || working()) return;
    const at = where();
    const count = chat.data?.messages.length || 0;
    chat.sending = text;
    setInput('');
    onPaint();
    let sent = await act({ action: 'send', text, step: at.step?.id || null, page: at.page || null,
      ...(at.screen && { screen: at.screen }), ...(shared.kept && { kept: true }) });
    if (sent === null) {
      await load();
      sent = (chat.data?.messages || []).slice(count).some(message => message.role === 'you' && message.text === text);
      if (sent) chat.error = null;
    }
    chat.sending = null;
    // The words go back in the box, unless more were typed while it was away.
    if (!sent && !input.value) setInput(text);
    onPaint();
  }

  function typed() {
    if (inline) shared.draft = input.value;
    onInput(input);
  }

  function setInput(text) {
    input.value = text;
    typed();
  }

  async function stop() {
    chat.stopping = true;
    onPaint();
    await act({ action: 'stop' });
    chat.stopping = false;
    onPaint();
  }

  // The server deletes the conversation at once, and the next message starts
  // another. Its answer is not a chat, so an empty one is read back.
  async function clear() {
    clearButton.disabled = true;
    try {
      const response = await fetch(chatUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'close', session }) });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      chat.error = null;
      chat.cardErrors = {};
      chat.data = shared.data = { ...chat.data, messages: [], working: null, running: false };
      applied = ++seq;
      announce('Chat cleared.');
      await load();
      input.focus({ preventScroll: true });
    } catch {
      chat.error = 'Orc could not clear the chat. Try again.';
    }
    clearButton.disabled = false;
    onPaint();
  }

  async function chooseModel(model, effort) {
    await act({ action: 'model', model, effort });
    onPaint();
  }

  async function pressCard(control) {
    const message = Number(control.dataset.message);
    const id = control.dataset.card || null;
    const what = control.dataset.chat;
    const action = chat.data?.messages?.[message]?.actions?.find(entry => entry.id === id);
    if (what === 'again' && action) {
      const problem = perform(action);
      chat.cardErrors[`${message}/${id}`] = problem || undefined;
      onPaint();
      return;
    }
    control.disabled = true;
    const done = await act({ action: what === 'undo' ? 'undo' : 'do', message, act: what === 'do-all' ? null : id });
    if (done && what === 'undo') {
      stepsChanged();
      announce('Undone.');
    }
    if (!done) drawnMessages = null; // the button it disabled comes back
    onPaint();
  }

  // ---------- drawing ----------

  function him(html, extra = '') {
    return `<div class="qa-chat-him${extra}"><img src="${escapeHtml(face)}" alt=""><div class="qa-chat-said">${html}</div></div>`;
  }

  function actionHtml(action, index) {
    const button = actionButton(action, { waits: inline });
    const kind = action.kind === 'tab' ? action.tab : ACTION_KIND[action.kind] || action.kind;
    const done = WINDOW_ACTIONS.includes(action.kind) ? !inline : action.state === 'done' || action.state === 'undone';
    const problem = chat.cardErrors[`${index}/${action.id}`] || action.error;
    const saved = action.secretSaved ? `<span class="qa-act-note">Saved to Secrets as <code class="mono">${escapeHtml(action.secretSaved)}</code>.</span>` : '';
    const command = action.kind === 'setup'
      ? `<details class="qa-act-more"><summary>${action.output ? 'Command and output' : 'Command'}</summary><pre class="mono">${escapeHtml(action.command)}</pre>${action.output ? `<pre class="mono qa-act-output">${escapeHtml(action.output)}</pre>` : ''}</details>`
      : '';
    const control = button.press
      ? `<button type="button" data-chat="${button.act}" data-message="${index}" data-card="${escapeHtml(action.id)}">${escapeHtml(button.label)}</button>`
      : `<span class="qa-act-state">${escapeHtml(button.label)}</span>`;
    return `<div class="qa-act${done ? ' is-done' : ''}${action.state === 'running' ? ' is-running' : ''}" data-state="${escapeHtml(action.state || '')}">
      <span class="qa-act-kind">${escapeHtml(kind)}</span>
      <span class="qa-act-what">${inlineMarkdown(action.what || '')}</span>
      ${control}
      ${problem ? `<span class="qa-act-note qa-error">${escapeHtml(problem)}</span>` : saved}
      ${command}
    </div>`;
  }

  function actionsHtml(message, index) {
    if (!message.actions?.length) return '';
    const waiting = waitingSetups(message.actions);
    const all = waiting.length > 1 && !message.actions.some(action => action.state === 'running')
      ? `<div class="qa-acts-all"><button type="button" data-chat="do-all" data-message="${index}">${doAllLabel(waiting.length)}</button></div>`
      : '';
    return `<div class="qa-acts">${message.actions.map(action => actionHtml(action, index)).join('')}</div>${all}`;
  }

  function messageHtml(message, index) {
    if (message.role === 'you') return `<div class="qa-chat-me">${escapeHtml(message.text)}</div>`;
    if (message.error) return him(`<p class="qa-error">${escapeHtml(message.error)}</p>`);
    const stopped = message.stopped ? '<p class="qa-chat-stopped">You stopped Greg here.</p>' : '';
    return him((message.text ? gregMarkdown(message.text) : '') + stopped + actionsHtml(message, index));
  }

  function paintMessages() {
    const list = [...(chat.data?.messages || [])];
    if (chat.sending) list.push({ role: 'you', text: chat.sending });
    const busy = working();
    let html = list.map(messageHtml).join('');
    if (!list.length && !busy && !inline) {
      html = him(`<p>${escapeHtml(chat.data?.unavailable || hello)}</p>`, ' qa-chat-hello');
    }
    if (busy?.draft) html += him(gregMarkdown(busy.draft));
    if (busy) {
      html += `<div class="qa-chat-working"><img src="${escapeHtml(face)}" alt=""><span class="qa-chat-dots" aria-hidden="true"><i></i><i></i><i></i></span><span>${escapeHtml(busy.status || 'Thinking')}</span></div>`;
    }
    if (html === drawnMessages) return;
    // A page that opens on a conversation starts at its own top.
    const stick = !(inline && drawnMessages === null) && scrolls.scrollTop + scrolls.clientHeight >= scrolls.scrollHeight - 24;
    // Commands the user opened stay open, and a pressed card keeps the keyboard's place.
    const opened = [...messages.querySelectorAll('details')].map(el => el.open);
    const focused = messages.contains(document.activeElement) ? document.activeElement.closest('[data-card]')?.dataset : null;
    drawnMessages = html;
    messages.innerHTML = html;
    messages.querySelectorAll('details').forEach((el, index) => { el.open = Boolean(opened[index]); });
    if (focused) messages.querySelector(`[data-message="${focused.message}"][data-card="${CSS.escape(focused.card)}"]`)?.focus({ preventScroll: true });
    if (stick || chat.sending) scrollToEnd();
  }

  function scrollToEnd() {
    scrolls.scrollTop = scrolls.scrollHeight;
  }

  function paintMenu() {
    menu.hidden = !chat.menu;
    modelButton.setAttribute('aria-expanded', String(chat.menu));
    if (!chat.menu || !chat.data) return;
    const { models = [], efforts = [], model, effort } = chat.data;
    const html = `<div class="qa-chat-menu-label" id="qa-chat-models-label">Model for this window</div>
      <div class="qa-chat-models" role="radiogroup" aria-labelledby="qa-chat-models-label">${models.map(entry => `<button type="button" role="radio" aria-checked="${entry.id === model}" data-chat="model" data-model="${escapeHtml(entry.id)}">${escapeHtml(entry.label)}</button>`).join('')}</div>
      <div class="qa-chat-menu-label" id="qa-chat-effort-label">Effort</div>
      <div class="qa-chat-efforts" role="radiogroup" aria-labelledby="qa-chat-effort-label">${efforts.map(level => `<button type="button" role="radio" aria-checked="${level === effort}" data-chat="effort" data-effort="${escapeHtml(level)}">${escapeHtml(EFFORT_LABELS[level] || level)}</button>`).join('')}</div>`;
    if (html === drawnMenu) return;
    // The choice just pressed keeps the keyboard's place in the new list.
    const pressed = menu.contains(document.activeElement) ? document.activeElement.dataset : null;
    drawnMenu = html;
    menu.innerHTML = html;
    if (pressed) {
      const again = pressed.chat === 'model' ? `[data-model="${CSS.escape(pressed.model)}"]` : `[data-effort="${CSS.escape(pressed.effort)}"]`;
      menu.querySelector(again)?.focus();
    }
  }

  function paint() {
    const busy = Boolean(working());
    const unavailable = chat.data?.unavailable;
    input.placeholder = inline && unavailable || placeholder;
    input.disabled = Boolean(unavailable);
    sendButton.textContent = busy ? 'Stop' : 'Send';
    sendButton.dataset.chat = busy ? 'stop' : 'send';
    sendButton.disabled = Boolean(unavailable || chat.sending || chat.stopping);
    // On a page the box is all there is until there is a conversation.
    modelButton.hidden = inline && !talking();
    if (clearButton) clearButton.hidden = !talking() || busy;
    const current = (chat.data?.models || []).find(entry => entry.id === chat.data?.model);
    modelButton.innerHTML = chat.data
      ? `${escapeHtml(current?.label || chat.data.model)} · ${escapeHtml(EFFORT_LABELS[chat.data.effort] || chat.data.effort)} ${CHEVRON}`
      : 'Loading…';
    modelButton.disabled = !chat.data;
    errorLine.hidden = !chat.error;
    errorLine.textContent = chat.error || '';
    paintMessages();
    paintMenu();
  }

  function closeMenu() {
    chat.menu = false;
  }

  // Keys typed in his card are the chat's: the QA window's step shortcuts
  // (j, k, p, f) must not hear them.
  function onKey(event) {
    if (!inline) event.stopPropagation();
    if (event.key === 'Escape') {
      if (chat.menu) { event.preventDefault(); chat.menu = false; onPaint(); modelButton.focus(); } else onEscape(event);
    } else if (event.target === input && submits(event)) {
      event.preventDefault();
      send();
    }
  }

  function onClick(event) {
    // The page around the chat has buttons of its own to listen for.
    if (inline) event.stopPropagation();
    const control = event.target.closest('[data-chat]');
    if (!control) return;
    const what = control.dataset.chat;
    if (what === 'menu') { chat.menu = !chat.menu; onPaint(); }
    else if (what === 'model') chooseModel(control.dataset.model, chat.data.effort);
    else if (what === 'effort') chooseModel(chat.data.model, control.dataset.effort);
    else if (what === 'clear') clear();
    else if (['do', 'do-all', 'undo', 'again'].includes(what)) pressCard(control);
  }

  for (const part of [messages, form]) {
    part.addEventListener('keydown', onKey);
    part.addEventListener('click', onClick);
  }
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (inline) event.stopPropagation();
    if (sendButton.dataset.chat === 'stop') stop();
    else send();
  });
  input.addEventListener('input', typed);

  // An idle window still reads its chat now and then, so the server knows it
  // is open, and a page restored from the back-forward cache says it is back.
  const back = () => { if (!disposed && isActive() && document.visibilityState === 'visible' && !working()) load(); };
  document.addEventListener('visibilitychange', back, { signal });
  window.addEventListener('focus', back, { signal });
  window.addEventListener('pageshow', event => { if (event.persisted) back(); }, { signal });
  // A press anywhere else puts the model list away.
  document.addEventListener('pointerdown', event => {
    if (isActive() && chat.menu && !menu.contains(event.target) && !modelButton.contains(event.target)) { chat.menu = false; onPaint(); }
  }, { signal });

  // Taking away the last place that shows a conversation closes it, unless the
  // QA tab holds it for as long as this window is open.
  function dispose() {
    if (disposed) return;
    disposed = true;
    clearTimeout(pollTimer);
    ac.abort();
    shared.shown -= 1;
    if (!shared.kept && !shared.shown) sendLeave(runId);
  }

  return { face, messages, form, input, load, paint, scrollToEnd, closeMenu, dispose,
    working: () => Boolean(working()), talking, kept: () => shared.kept || Boolean(chat.data?.kept), knowsDiff: () => chat.data?.knowsDiff, loaded: () => Boolean(chat.data) };
}
