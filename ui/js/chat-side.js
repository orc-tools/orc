import { esc, holdInert, submitChord } from './core.js';
import { autoGrow, composerText, promptComposerHtml } from './prompt-composer.js';
import { PHONE_MEDIA } from './layout-media.js';
import { isStyleLoaded, loadStyle } from './lazy-css.js';
import { GLIDE, reducedMotion } from './motion.js';
import { newRequestId } from './request-id.js';
import { CLOSE_ICON } from './toast.js';

const POLL_MS = 1300;
const QUOTE_LIMIT = 2000;
const COLUMN_MIN_PANE = 880;
const HEIGHT_KEY = 'orcSideChatHeight';
const AUTO_SHARE = 0.7;
const CHAT_STRIP = 56;
const LOG_MIN = 60;
const CLOSE_PULL = 60;
const STARTERS = {
  run: ['What has changed so far?', 'Are any checks failing?', 'What is left to do?'],
  quote: ['Explain this in plain words', 'Has this been checked?', 'What could go wrong here?'],
};

function sourceLabel({ at, phase, status, messages, checks, diff }) {
  const time = new Date(at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const changes = diff === 'excerpt' ? 'partial diff' : diff ? 'tracked diff' : 'no diff supplied';
  const label = phase === 'build' && status === 'running' ? 'Build in progress' : phase || status;
  const evidence = [`${messages} Chat ${messages === 1 ? 'message' : 'messages'}`,
    changes, checks ? `checks (${checks})` : 'no checks'];
  return [label, time, ...evidence].filter(Boolean).join(' · ');
}

// A selection across blocks carries blank lines, which would use up the fold.
const citeText = quote => quote.replace(/\n\s*\n/g, '\n');
const citeHtml = quote => `<div class="side-chat-cite"><blockquote>${esc(citeText(quote))}</blockquote>
  <button type="button" class="chat-status-action" aria-expanded="false" hidden>Show all</button></div>`;

function openCite(cite, open) {
  const button = cite.querySelector('button');
  cite.classList.toggle('is-open', open);
  button.setAttribute('aria-expanded', String(open));
  button.textContent = open ? 'Show less' : 'Show all';
}

// Only a passage the fold cuts short offers the rest of it.
function foldCites(within) {
  for (const cite of within.querySelectorAll('.side-chat-cite:not(.is-open)')) {
    const passage = cite.querySelector('blockquote');
    cite.querySelector('button').hidden = passage.scrollHeight <= passage.clientHeight + 1;
  }
}

const emptyHtml = () => `<div class="side-chat-empty">${Object.entries(STARTERS).map(([kind, questions]) =>
  `<div class="side-chat-starters" data-side-starters="${kind}" hidden>${questions.map(question =>
    `<orc-button variant="ghost" size="compact" data-side-starter>${esc(question)}</orc-button>`).join('')}</div>`).join('')}
  <p></p></div>`;

function exchangeHtml(row, index) {
  // Plain text only. A side answer cannot create a link, a run action or an offer.
  const source = `<p class="side-chat-source">${esc(sourceLabel(row.source))}</p>`;
  const answer = row.pending ? `<p class="side-chat-wait" role="status">Answering…</p>${source}`
    : row.error ? `<p class="side-chat-error">${esc(row.error)}</p>`
    : `<p class="side-chat-answer">${esc(row.answer)}</p>${source}
       <orc-button variant="ghost" size="compact" data-side-add="${index}">Add to Chat draft</orc-button>`;
  return `<article>
    <div class="side-chat-question">${row.quote ? citeHtml(row.quote) : ''}<p>${esc(row.text)}</p></div>
    ${answer}
  </article>`;
}

function loadDraft(key) {
  try { return JSON.parse(sessionStorage.getItem(key)) || {}; } catch { return {}; }
}

function storedHeight() {
  try { return Number(localStorage.getItem(HEIGHT_KEY)) || null; } catch { return null; }
}

function storeHeight(height) {
  try {
    if (height) localStorage.setItem(HEIGHT_KEY, String(height));
    else localStorage.removeItem(HEIGHT_KEY);
  } catch { /* The open drawer still keeps its height with storage off. */ }
}

// In a pane too narrow for a column, the panel is a drawer over the foot of
// Chat. It fits what it holds until the person drags it to a height, which it
// then keeps in every run. `close` is what dragging it off the bottom does.
function bindDrawer(root, panel, log, close) {
  const grip = panel.querySelector('.side-chat-grip');
  const header = panel.querySelector('header');
  const composer = panel.querySelector('.newconv-prompt');
  const field = composer.querySelector('textarea');
  const feedback = panel.querySelector('.side-chat-feedback');
  const covered = [...root.querySelectorAll('.chat-reviews, .chat-composer')];
  const floating = root.querySelector('.chat-steps-row');
  let chosen = storedHeight();
  let growth, drag, reading;
  // The tallest it has fitted since it opened: it never shrinks under the typing.
  let grown = 0;
  let room, short, sheet;
  let fittedRoom, fittedWidth, fittedTop, fieldHeight, draftScroll = 1;
  const isDrawer = () => !panel.hidden && panel.classList.contains('is-narrow');
  const controls = () => (short ? 0 : grip.offsetHeight) + header.offsetHeight + feedback.offsetHeight
    + composer.offsetHeight + parseFloat(getComputedStyle(composer).marginBottom) + panel.clientTop;

  function bounds() {
    // Chat's own reply box takes no input under the drawer, so none of it shows
    // above the drawer unless its cards are taller than half the pane.
    const top = Math.min(...[...covered, floating].filter(el => el?.offsetHeight).map(el => el.getBoundingClientRect().top));
    const foot = panel.parentElement.getBoundingClientRect().bottom - top;
    const fixed = controls();
    const min = Math.min(room, Math.ceil(Math.max(fixed + LOG_MIN, Math.min(foot, room / 2))));
    const strip = sheet ? parseFloat(getComputedStyle(root.closest('main')).paddingTop) : CHAT_STRIP;
    const max = sheet && document.documentElement.hasAttribute('data-phone-keyboard') ? room : Math.max(min, room - strip);
    let auto = short ? max : Math.max(min, Math.round(room * AUTO_SHARE));
    // Go past the usual cap only if the reply, source and Add button can
    // all fit without taking the strip of Chat or scrolling past the reply.
    const answer = !chosen && !short && log.querySelector('article:last-child > .side-chat-answer');
    if (answer) {
      const padding = getComputedStyle(log);
      const throughAdd = answer.parentElement.getBoundingClientRect().bottom - answer.getBoundingClientRect().top;
      const needed = Math.ceil(fixed + parseFloat(padding.paddingTop) + throughAdd);
      // Don't grow for the loading notice, or give back space while typing.
      if (feedback.hidden && needed <= max) auto = Math.max(auto, needed + parseFloat(padding.paddingBottom));
      if (room === fittedRoom && log.clientWidth === fittedWidth) auto = Math.max(auto, grown);
    }
    return { min, max, auto: Math.min(max, auto) };
  }

  // Start at the reply, not its source and Add button. The empty log has
  // no reply: the first starter stays at the top when they don't all fit.
  function replyTop() {
    const reply = log.querySelector('article:last-child > p');
    return reply && Math.min(log.scrollHeight - log.clientHeight, reply.offsetTop - parseFloat(getComputedStyle(log).paddingTop));
  }

  // A reader who scrolls away keeps the same part of the same paragraph
  // when it rewraps on rotation or a poll replaces the pending answer.
  function track() {
    const top = replyTop();
    if (top === null || log.scrollHeight <= log.clientHeight) return;
    if (Math.abs(log.scrollTop - top) <= 2) reading = null;
    else if (log.scrollHeight - log.clientHeight - log.scrollTop <= 2) reading = { end: true };
    else {
      const parts = [...log.querySelectorAll('article > *')];
      const index = parts.findIndex(el => el.offsetTop + el.offsetHeight > log.scrollTop);
      const part = parts[index];
      if (part) reading = { index, fraction: (log.scrollTop - part.offsetTop) / part.offsetHeight };
    }
  }
  // On rotation the browser can clamp both scrollers before ResizeObserver
  // runs. Neither that scroll nor our own restoration is a change of place.
  log.addEventListener('scroll', () => {
    if (log.clientWidth !== fittedWidth || log.scrollTop === fittedTop) return;
    fittedTop = null;
    track();
  }, { passive: true });
  field.addEventListener('scroll', () => {
    const range = field.scrollHeight - field.clientHeight;
    if (range && log.clientWidth === fittedWidth) draftScroll = field.scrollTop / range;
  }, { passive: true });

  function fit(ease = false) {
    const before = panel.offsetHeight;
    growth?.cancel();
    const drawer = isDrawer();
    if (!drawer) {
      for (const name of ['height', 'min-height', 'max-height']) panel.style.removeProperty(name);
    } else {
      const { min, max, auto } = bounds();
      panel.style.height = chosen ? `${Math.min(max, Math.max(min, chosen))}px` : sheet ? `${max}px` : '';
      panel.style.minHeight = `${chosen ? min : Math.min(auto, Math.max(min, grown))}px`;
      panel.style.maxHeight = `${chosen ? max : auto}px`;
      const now = panel.offsetHeight;
      if (!chosen && feedback.hidden) {
        // Reapplying a fractional minimum can shave a layout unit off the
        // drawer on every fit. Round it up like the other bounds.
        grown = Math.ceil(panel.getBoundingClientRect().height);
        panel.style.minHeight = `${grown}px`;
      }
      grip.setAttribute('aria-valuemin', String(min));
      grip.setAttribute('aria-valuemax', String(max));
      grip.setAttribute('aria-valuenow', String(now));
      if (ease && !drag && before && before !== now && !reducedMotion()) {
        const free = { minHeight: '0px', maxHeight: 'none' };
        growth = panel.animate([{ height: `${before}px`, ...free }, { height: `${now}px`, ...free }], GLIDE);
      }
    }
    fittedRoom = room;
    if (log.clientWidth !== fittedWidth || field.clientHeight !== fieldHeight) {
      fittedWidth = log.clientWidth;
      fieldHeight = field.clientHeight;
      field.scrollTop = Math.round(draftScroll * (field.scrollHeight - fieldHeight));
    }
    if (reading?.end) log.scrollTop = log.scrollHeight;
    else if (reading) {
      const part = log.querySelectorAll('article > *')[reading.index];
      if (part) log.scrollTop = part.offsetTop + part.offsetHeight * reading.fraction;
    } else {
      const top = replyTop();
      if (top !== null) log.scrollTop = top;
    }
    fittedTop = log.scrollTop;
  }

  function choose(height) {
    const { min, max } = bounds();
    chosen = height && Math.round(Math.min(max, Math.max(min, height)));
    fit(!height);
  }

  function setMode() {
    const drawer = !panel.hidden && panel.parentElement?.clientWidth < COLUMN_MIN_PANE;
    panel.classList.toggle('is-narrow', drawer);
    grip.hidden = !drawer;
    if (!panel.hidden) {
      const pane = panel.parentElement.clientHeight;
      const phone = matchMedia(PHONE_MEDIA).matches;
      // When the run heading or keyboard crowds out even a few lines of
      // conversation, use the space up to the phone toolbar.
      sheet = drawer && phone && pane < 300;
      short = pane < 500;
      room = sheet ? document.body.clientHeight - parseFloat(getComputedStyle(document.body).paddingTop) : pane;
      panel.classList.toggle('is-short', short);
      panel.classList.toggle('is-sheet', sheet);
      panel.style.setProperty('--side-room', `${room}px`);
      field.rows = short || phone ? 1 : 2;
    }
    // A drag the pane cut short never reached a height to keep.
    if (!drawer && drag) chosen = endDrag().chosen;
    holdInert('side-chat', drawer ? covered : []);
  }

  function endDrag() {
    const ended = drag;
    drag = null;
    panel.style.removeProperty('transform');
    return ended;
  }

  function startDrag(event) {
    if (event.button !== 0 || !event.isPrimary || !isDrawer() || event.target.closest('orc-icon-button')) return;
    event.preventDefault();
    drag = { id: event.pointerId, y: event.clientY, height: panel.offsetHeight, chosen, moved: false, pull: 0 };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveDrag(event) {
    if (event.pointerId !== drag?.id) return;
    const up = drag.y - event.clientY;
    if (!drag.moved && Math.abs(up) < 3) return;
    drag.moved = true;
    const height = drag.height + up;
    choose(Math.max(1, height));
    // Past its smallest height the drawer slides down with the pointer.
    drag.pull = Math.max(0, bounds().min - height);
    panel.style.transform = drag.pull ? `translateY(${drag.pull}px)` : '';
  }

  function finishDrag(event) {
    if (event.pointerId !== drag?.id) return;
    const { moved, pull, chosen: was } = endDrag();
    if (!moved) return;
    if (event.type === 'pointercancel' || pull > CLOSE_PULL) {
      chosen = was;
      if (event.type === 'pointercancel') fit();
      else close();
      return;
    }
    storeHeight(chosen);
  }

  for (const handle of [grip, header]) {
    handle.addEventListener('pointerdown', startDrag);
    handle.addEventListener('pointermove', moveDrag);
    handle.addEventListener('pointerup', finishDrag);
    handle.addEventListener('pointercancel', finishDrag);
  }
  function reset() {
    grown = 0;
    choose(null);
    storeHeight(null);
  }
  grip.addEventListener('dblclick', reset);
  grip.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const step = event.shiftKey ? 80 : 24;
    const height = panel.offsetHeight;
    const next = { ArrowUp: height + step, ArrowDown: Math.max(1, height - step), Home: 1, End: Infinity }[event.key];
    if (event.key === 'Enter') reset();
    else if (next) {
      choose(next);
      storeHeight(chosen);
    } else return;
    event.preventDefault();
  });

  return {
    setMode,
    fit,
    fieldMax() {
      if (!short && !isDrawer()) return;
      return Math.min(room * 0.4, Math.max(44, room - LOG_MIN - controls() + field.offsetHeight));
    },
    track,
    follow() { reading = null; },
    restore() {
      chosen = storedHeight();
      grown = 0;
    },
    slideIn() {
      if (isDrawer() && !reducedMotion()) {
        panel.animate([{ transform: 'translateY(100%)' }, { transform: 'none' }], GLIDE);
      }
    },
  };
}

function bindSelection(root, panel, toggle, open) {
  const body = root.querySelector('.chat-body');
  const action = document.createElement('orc-button');
  action.className = 'side-chat-selection';
  action.setAttribute('size', 'compact');
  action.textContent = 'Ask in side chat';
  action.hidden = true;
  body.append(action);
  let quote = '';
  function place() {
    const selection = document.getSelection();
    const node = selection?.anchorNode;
    const reply = (node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement)
      ?.closest('.chat-row-assistant > .chat-md');
    if (toggle.hidden || !reply || !body.contains(reply) || !reply.contains(selection.focusNode)
        || selection.isCollapsed || !selection.rangeCount || !selection.toString().trim()) {
      if (!action.hidden) action.hidden = true;
      return;
    }
    if (!isStyleLoaded('/chat-side.css')) {
      loadStyle('/chat-side.css').then(place);
      return;
    }
    const bounds = body.getBoundingClientRect();
    const rect = selection.getRangeAt(0).getBoundingClientRect();
    const drawer = !panel.hidden && panel.classList.contains('is-narrow');
    const floor = (drawer ? Math.min(bounds.bottom, panel.getBoundingClientRect().top) : bounds.bottom) - bounds.top;
    action.hidden = rect.bottom < bounds.top || rect.top - bounds.top > floor;
    if (action.hidden) return;
    quote = Array.from(selection.toString().trim()).slice(0, QUOTE_LIMIT).join('');
    const left = Math.min(rect.left - bounds.left, bounds.width - action.offsetWidth - 8);
    const above = rect.top - bounds.top - action.offsetHeight - 8;
    const below = Math.min(rect.bottom - bounds.top + 8, floor - action.offsetHeight - 8);
    action.style.left = `${Math.max(8, left)}px`;
    action.style.top = `${Math.max(8, above >= 8 ? above : below)}px`;
  }
  // Keep the selection until click. Cancelling pointerdown also cancels the
  // click that WebKit sends for a tap.
  action.addEventListener('mousedown', event => event.preventDefault());
  action.addEventListener('click', () => {
    document.getSelection()?.removeAllRanges();
    action.hidden = true;
    open(quote);
  });
  document.addEventListener('selectionchange', place);
  body.addEventListener('scroll', place, true);
  return () => {
    document.removeEventListener('selectionchange', place);
    body.removeEventListener('scroll', place, true);
  };
}

// The panel belongs to this mount. A late response cannot write another run's
// draft, or a newer mount of this run after a quick round trip.
export function bindSideChat(root, run, addToDraft) {
  const runId = run.id;
  const toggle = root.querySelector('#chat-side-toggle');
  const key = `orcSideDraft:${runId}:${run.meta.launchedAt || ''}`;
  const url = `/api/runs/${encodeURIComponent(runId)}/side-chat`;
  const panel = document.createElement('aside');
  panel.id = 'side-chat';
  panel.hidden = true;
  panel.setAttribute('aria-label', 'Side chat');
  root.after(panel);
  panel.innerHTML = `<div class="side-chat-grip" role="separator" tabindex="0" aria-orientation="horizontal" aria-controls="side-chat" aria-label="Resize side chat" hidden></div>
    <header><h2>Side chat</h2>
      <orc-icon-button label="Close side chat" data-side-close>${CLOSE_ICON}</orc-icon-button></header>
    <div class="side-chat-log" role="log" aria-label="Side questions"></div>
    <div class="side-chat-feedback" role="status" hidden><span></span>
      <orc-button variant="ghost" size="compact" data-side-retry>Retry</orc-button></div>
    ${promptComposerHtml({ id: 'side-chat-text', rows: 2, label: 'Side question',
      placeholder: 'Ask about this run…', footer: `<span id="side-chat-privacy">The main agent won’t see this</span>
        <orc-button variant="primary" size="compact" data-side-send disabled>Ask</orc-button>` })}`;
  const log = panel.querySelector('.side-chat-log');
  const feedback = panel.querySelector('.side-chat-feedback');
  const retry = panel.querySelector('[data-side-retry]');
  const send = panel.querySelector('[data-side-send]');
  const field = panel.querySelector('textarea');
  field.setAttribute('aria-describedby', 'side-chat-privacy');
  field.insertAdjacentHTML('beforebegin', `<div class="side-chat-quote" role="group" aria-label="Quote from Chat" hidden>${citeHtml('')}
    <orc-icon-button label="Remove quote" size="compact" data-side-clear>${CLOSE_ICON}</orc-icon-button></div>`);
  const quoteBox = panel.querySelector('.side-chat-quote');
  const drawer = bindDrawer(root, panel, log, () => { close(); toggle.focus(); });
  const draft = loadDraft(key);
  field.maxLength = 4000;
  field.value = draft.text || '';
  let quote = draft.quote || '';
  let attempt = draft.attempt;
  let exchanges = [];
  let timer, active, ready = false;
  const waiting = () => exchanges.at(-1)?.pending;
  const current = () => ({ text: composerText(field.value).trim(), quote });
  const matches = request => request && request.text === current().text && request.quote === quote;

  function save() {
    try {
      if (field.value || quote || attempt) sessionStorage.setItem(key, JSON.stringify({ text: field.value, quote, attempt }));
      else sessionStorage.removeItem(key);
    } catch { /* The mounted draft still works with storage off. */ }
  }

  function showQuote() {
    const cite = quoteBox.firstElementChild;
    const passage = cite.querySelector('blockquote');
    quoteBox.hidden = !quote;
    if (passage.textContent === citeText(quote)) return;
    passage.textContent = citeText(quote);
    openCite(cite, false);
    foldCites(quoteBox);
  }

  function showStarters() {
    const empty = log.querySelector('.side-chat-empty');
    if (!empty) return;
    const kind = field.value.trim() ? '' : quote ? 'quote' : 'run';
    for (const group of empty.querySelectorAll('[data-side-starters]')) {
      if (group.hidden && group.dataset.sideStarters === kind) log.scrollTop = 0;
      group.hidden = group.dataset.sideStarters !== kind;
    }
    empty.querySelector('p').textContent = 'A read-only look at recent messages, changes and checks.'
      + (quote ? '' : ' Select part of an agent reply to quote it here.');
  }

  function update() {
    showQuote();
    showStarters();
    field.placeholder = quote ? 'Ask about this quote…' : exchanges.length ? 'Ask a follow-up…' : 'Ask about this run…';
    send.disabled = !ready || !!active || !!waiting() || !field.value.trim();
    send.textContent = ready && matches(attempt) && !active ? 'Retry' : 'Ask';
    retry.hidden = feedback.hidden || !feedback.dataset.retry || (ready && matches(attempt));
    autoGrow(field, { maxHeight: drawer.fieldMax() });
    drawer.fit(true);
  }

  function notice(message = '', canRetry = false) {
    feedback.hidden = !message;
    feedback.querySelector('span').textContent = message;
    feedback.dataset.retry = canRetry ? 'yes' : '';
    retry.textContent = attempt ? 'Retry original' : 'Retry';
    retry.hidden = !canRetry;
  }

  function paint(rows) {
    if (attempt && rows.some(row => row.requestId === attempt.requestId)) {
      if (matches(attempt)) {
        field.value = '';
        quote = '';
      }
      attempt = null;
      save();
    }
    if (rows.length !== exchanges.length) drawer.follow();
    const changed = !ready || rows.length !== exchanges.length || !!waiting() !== !!rows.at(-1)?.pending;
    exchanges = rows;
    ready = true;
    if (!changed) return;
    log.innerHTML = rows.map(exchangeHtml).join('') || emptyHtml();
    foldCites(log);
  }

  async function refresh(request) {
    if (panel.hidden || active) return;
    clearTimeout(timer);
    const controller = active = new AbortController();
    let received = false;
    const timeout = setTimeout(() => controller.abort(), 30000);
    notice(request ? 'Sending…' : !ready ? 'Loading side chat…' : '');
    update();
    try {
      const response = await fetch(url, { signal: controller.signal, cache: 'no-store',
        ...(request ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request) } : {}) });
      const data = await response.json();
      if (active !== controller || !root.isConnected) return;
      if (!response.ok && (response.status < 500 || data.retryable === false)) {
        if (request) { attempt = null; save(); }
        notice(data.error || 'Could not open side chat.', !request || response.status === 409);
        return;
      }
      if (!response.ok || !Array.isArray(data.exchanges)) throw new Error();
      paint(data.exchanges);
      received = true;
      notice(attempt ? 'Send unconfirmed. Retry to check the same question.' : '', !!attempt);
    } catch {
      if (active !== controller) return;
      notice(attempt ? 'Send unconfirmed. Retry to check the same question.' : 'Could not load side chat.', true);
    } finally {
      clearTimeout(timeout);
      if (active === controller) {
        active = null;
        update();
        if (received && waiting()) timer = setTimeout(() => refresh(), POLL_MS);
      }
    }
  }

  function ask() {
    if (send.disabled) return;
    // Persist before POST. An identical retry uses the same id even after
    // reload. Editing the question or its quote creates a distinct turn.
    if (!matches(attempt)) attempt = { ...current(), requestId: newRequestId() };
    save();
    refresh(attempt);
  }

  function layout() {
    drawer.setMode();
    if (panel.hidden) return;
    log.style.setProperty('--side-scrollbar', `${log.offsetWidth - log.clientWidth}px`);
    foldCites(panel);
    autoGrow(field, { maxHeight: drawer.fieldMax() });
    drawer.fit();
  }
  const observer = new ResizeObserver(layout);
  observer.observe(root.parentElement);
  observer.observe(root.querySelector('.chat-composer'));

  async function open(passage) {
    await loadStyle('/chat-side.css');
    if (!panel.isConnected) return;
    if (passage) { quote = passage; save(); }
    const wasClosed = panel.hidden;
    panel.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    if (wasClosed) drawer.restore();
    layout();
    if (wasClosed) drawer.slideIn();
    update();
    // Scrolling to a box that is still sliding in would move the whole pane.
    field.focus({ preventScroll: true });
    if (wasClosed) refresh();
  }

  function close() {
    panel.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    drawer.setMode();
    clearTimeout(timer);
    active?.abort();
    active = null;
    ready = false;
  }

  toggle.addEventListener('click', () => panel.hidden ? open() : close());
  const unbind = bindSelection(root, panel, toggle, open);
  // Nobody can type in Chat's box under the drawer, so text arriving there came
  // from a button in Chat. Show where it went.
  root.querySelector('#chat-prompt').addEventListener('input', () => {
    if (panel.classList.contains('is-narrow')) close();
  });
  // The document accepts attachments for Chat even when its field lacks focus.
  // Leave native text paste and drop intact, but keep files out of both drafts.
  function textOnly(event) {
    event.stopPropagation();
    const data = event.clipboardData || event.dataTransfer;
    if (data?.files.length || Array.from(data?.types || []).includes('Files')) event.preventDefault();
  }
  for (const name of ['paste', 'dragover', 'drop']) panel.addEventListener(name, textOnly);
  field.addEventListener('input', () => { save(); update(); });
  submitChord(field, () => send, true);
  send.addEventListener('click', ask);
  retry.addEventListener('click', () => refresh(attempt));
  panel.querySelector('[data-side-clear]').addEventListener('click', () => {
    quote = '';
    save();
    update();
    field.focus();
  });
  panel.querySelector('[data-side-close]').addEventListener('click', () => { close(); toggle.focus(); });
  panel.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    close();
    toggle.focus();
  });
  panel.addEventListener('click', event => {
    const cite = event.target.closest('.side-chat-cite button')?.parentElement;
    if (!cite) return;
    openCite(cite, !cite.classList.contains('is-open'));
    foldCites(cite.parentElement);
    if (log.contains(cite)) drawer.track();
    update();
  });
  log.addEventListener('click', event => {
    const starter = event.target.closest('[data-side-starter]');
    if (starter) {
      field.value = starter.textContent;
      save();
      update();
      field.focus();
      return;
    }
    const button = event.target.closest('[data-side-add]');
    const answer = button && exchanges[Number(button.dataset.sideAdd)]?.answer;
    if (!answer || !root.isConnected) return;
    if (root.querySelector('#chat-prompt').disabled) {
      notice('This run isn’t accepting a draft.');
      return;
    }
    if (panel.classList.contains('is-narrow')) close();
    addToDraft(answer);
  });
  return () => {
    close();
    observer.disconnect();
    unbind();
    panel.remove();
  };
}
