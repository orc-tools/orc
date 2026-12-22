import { announce, esc, submitChord } from './core.js';
import { autoGrow, composerText, promptComposerHtml } from './prompt-composer.js';
import { REVIEW_ASK } from './pr-review-state.js';
import { outsideMarkdownHtml } from './user-markdown.js';

// orc-ui: the chat box along the foot of Your review (pr-review-tab.js), so a
// review can be talked over where it is read. A message goes to the run's
// conversation as Chat's box sends it, and Orc answers there
// (skills/orc-review, "Talking over the review"). The box shows the latest
// exchanges asked from here; Chat keeps all of them. Ask on a drafted comment,
// or on a finding in the side panel's recap, puts it in the box as a chip so
// the message is about it. Nothing here reaches GitHub.

const POLL_MS = 2500;
const SHOWN = 2;
const PLACEHOLDER = 'Ask about the review, or say what to change…';
// The box grows to this much before it scrolls, so the review keeps the window.
const FIELD_MAX = 120;

// BEGIN TESTABLE: review chat
// The message an ask sends. `quote` is the chip: a drafted comment or a
// finding, with where it is; none means the review as a whole.
export function reviewAskText(quote, text) {
  const title = String(quote?.title || '').replace(/"/g, '\u201d').replace(/\s+/g, ' ').trim();
  const about = !quote ? 'your review'
    : quote.kind === 'finding' ? `Orc's finding "${title}"` : `your comment "${title}"`;
  const where = quote?.where ? ` (${String(quote.where).replace(/[()\n]/g, '')})` : '';
  return `About ${about}${where}: ${text}`;
}

// The latest asks sent from Your review, oldest first, each with what it was
// about, its words, and Orc's last reply after it ('' while none has come).
export function reviewExchanges(items, limit = SHOWN) {
  const out = [];
  let open = null;
  for (const item of items || []) {
    if (item.kind === 'user') {
      const text = String(item.text || '').trim();
      const match = REVIEW_ASK.exec(text);
      open = match ? { text, about: match[1], ask: text.slice(match[0].length), reply: '' } : null;
      if (open) out.push(open);
    } else if (open && item.kind === 'assistant' && String(item.text || '').trim()) {
      open.reply = String(item.text).trim();
    }
  }
  return out.slice(-limit);
}

// Sent asks the conversation does not show yet: one already counted `seen`
// times before it went stays until one more copy of it arrives.
export function unseenAsks(pending, items) {
  const counts = new Map();
  for (const item of items || []) {
    if (item.kind !== 'user') continue;
    const text = String(item.text || '').trim();
    counts.set(text, (counts.get(text) || 0) + 1);
  }
  return pending.filter(ask => (counts.get(ask.text) || 0) <= ask.seen);
}
// END TESTABLE: review chat

const states = new Map();
let view = null;

function stateFor(runId) {
  let state = states.get(runId);
  if (!state) {
    state = { quote: null, draft: '', pending: [], items: null, error: '' };
    states.set(runId, state);
    if (states.size > 24) states.delete(states.keys().next().value);
  }
  return state;
}

// The chip's wording for what a sent ask was about: `your comment "X"` reads About “X”.
const aboutLabel = about => about === 'your review' ? 'About the review'
  : `About ${about.replace(/^(?:your comment|Orc's finding) /, '').replace(/"([^"]*)"$/, '\u201c$1\u201d')}`;

function exchangeHtml(exchange) {
  const reply = exchange.reply
    ? `<div class="review-chat-msg is-orc">${outsideMarkdownHtml(exchange.reply, { newTab: true }) ?? `<p>${esc(exchange.reply)}</p>`}</div>`
    : '';
  return `<div class="review-chat-msg is-you"><span class="review-chat-about">${esc(aboutLabel(exchange.about))}</span><p>${esc(exchange.ask)}</p></div>${reply}`;
}

function laneHtml(state) {
  const shown = reviewExchanges(state.items || []);
  const waiting = unseenAsks(state.pending, state.items || []);
  const asks = [...shown, ...waiting.map(ask => ({ ...ask, reply: '' }))].slice(-SHOWN);
  const last = asks[asks.length - 1];
  const thinking = last && !last.reply ? '<p class="review-chat-wait" role="status">Orc is answering…</p>' : '';
  const error = state.error ? `<p class="review-chat-error" role="alert">${esc(state.error)}</p>` : '';
  return asks.map(exchangeHtml).join('') + thinking + error;
}

function chipHtml(quote) {
  if (!quote) return '';
  return `<span class="review-chat-chip-text">About \u201c${esc(quote.title)}\u201d</span>`
    + `<button type="button" class="review-chat-chip-clear" data-review-chat-clear aria-label="Ask about the whole review instead">×</button>`;
}

export const reviewChatMounted = runId => !!view && view.runId === runId && view.root.isConnected;

// Puts the box under `root`, for this run. The box keeps its words and chip
// per run while Orc is open, so leaving the tab loses nothing.
export function mountReviewChat(root, run) {
  if (reviewChatMounted(run.id) && view.root === root) { updateReviewChat(run); return; }
  unmountReviewChat();
  const state = stateFor(run.id);
  root.className = 'review-chat';
  root.setAttribute('role', 'region');
  root.setAttribute('aria-label', 'Ask Orc about your review');
  root.innerHTML = `<div class="review-chat-lane" aria-live="polite"></div>${promptComposerHtml({
    id: 'review-chat-text', label: 'Message about your review', rows: 2, placeholder: PLACEHOLDER, footer: `
      <span class="chat-composer-info review-chat-info">Answers here and in Chat · nothing goes to GitHub</span>
      <span class="chat-actions"><orc-button variant="primary" size="compact" data-review-chat-send disabled>Send</orc-button></span>` })}`;
  const composer = root.querySelector('.newconv-prompt');
  const chip = document.createElement('div');
  chip.className = 'review-chat-chip';
  composer.prepend(chip);
  const field = composer.querySelector('textarea');
  const send = composer.querySelector('[data-review-chat-send]');
  view = { runId: run.id, run, root, lane: root.querySelector('.review-chat-lane'), chip, field, send, timer: 0, loading: false };
  field.value = state.draft;
  field.addEventListener('input', () => {
    state.draft = field.value;
    autoGrow(field, { maxHeight: FIELD_MAX });
    paintSend();
  });
  submitChord(field, () => send, true);
  send.addEventListener('click', () => sendAsk(run.id));
  chip.addEventListener('click', event => {
    if (!event.target.closest('[data-review-chat-clear]')) return;
    state.quote = null;
    paintChip();
    field.focus({ preventScroll: true });
  });
  paintChip();
  paintSend();
  paintLane();
  autoGrow(field, { maxHeight: FIELD_MAX });
  if (state.focus) {
    state.focus = false;
    field.focus({ preventScroll: true });
  }
  load();
}

export function unmountReviewChat() {
  if (view) clearTimeout(view.timer);
  view = null;
}

// A run update: Orc may have answered, or finished its turn.
export function updateReviewChat(run) {
  if (!reviewChatMounted(run.id)) return;
  const was = view.run?.meta?.status;
  view.run = run;
  if (was !== run.meta?.status) load();
}

// Ask on a comment or a finding: the box asks about it next. The box takes
// it at once when it is on screen, and on its next mount otherwise.
export function askAboutInReview(runId, quote) {
  const state = stateFor(runId);
  state.quote = quote;
  if (!reviewChatMounted(runId)) { state.focus = true; return; }
  paintChip();
  view.field.focus({ preventScroll: true });
  view.root.scrollIntoView?.({ block: 'nearest' });
}

function paintChip() {
  const state = stateFor(view.runId);
  view.chip.hidden = !state.quote;
  view.chip.innerHTML = chipHtml(state.quote);
}

function paintSend() {
  const state = stateFor(view.runId);
  view.send.disabled = !!state.sending || !view.field.value.trim();
  view.send.textContent = state.sending ? 'Sending…' : 'Send';
}

function paintLane() {
  const html = laneHtml(stateFor(view.runId));
  if (view.lane.dataset.html === html) return;
  view.lane.dataset.html = html;
  view.lane.innerHTML = html;
  view.lane.hidden = !html;
  view.lane.scrollTop = view.lane.scrollHeight;
}

// Reads the conversation, and reads it again while an ask waits for its
// answer or Orc's turn is still going.
async function load() {
  if (!view) return;
  // A load asked for while one is out runs after it, so a status change that
  // lands mid-fetch still reads the finished turn.
  if (view.loading) { view.again = true; return; }
  const runId = view.runId;
  const state = stateFor(runId);
  view.loading = true;
  clearTimeout(view.timer);
  try {
    const response = await fetch(`/api/runs/${encodeURIComponent(runId)}/chat`, { cache: 'no-store' });
    if (response.ok) state.items = (await response.json()).items || [];
  } catch { /* The lane keeps what it showed; the next poll tries again. */ }
  if (!reviewChatMounted(runId)) return;
  view.loading = false;
  state.pending = unseenAsks(state.pending, state.items || []);
  paintLane();
  if (view.again) { view.again = false; load(); return; }
  const last = reviewExchanges(state.items || []).pop();
  // While Orc's turn runs on after an ask from here, its reply can still grow;
  // a turn nobody asked from here is Chat's to follow, not the box's.
  const running = view.run?.meta?.status === 'running';
  if (!running) state.asked = false;
  const waiting = state.pending.length || (last && !last.reply) || (running && state.asked);
  if (waiting) view.timer = setTimeout(load, POLL_MS);
}

async function sendAsk(runId) {
  if (!reviewChatMounted(runId)) return;
  const state = stateFor(runId);
  const typed = composerText(view.field.value).trim();
  if (!typed || state.sending) return;
  const text = reviewAskText(state.quote, typed);
  const seen = (state.items || []).filter(item => item.kind === 'user' && String(item.text || '').trim() === text).length
    + state.pending.filter(item => item.text === text).length;
  const sentQuote = state.quote;
  const ask = { text, about: REVIEW_ASK.exec(text)[1], ask: typed, seen };
  state.sending = true;
  state.error = '';
  state.pending.push(ask);
  paintSend();
  paintLane();
  let failure = '';
  try {
    const response = await fetch(`/runs/${encodeURIComponent(runId)}/chat-send`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) failure = body.error || 'Message not sent. Try again.';
  } catch { failure = 'Orc could not be reached. Try again.'; }
  state.sending = false;
  if (failure) {
    state.pending = state.pending.filter(item => item !== ask);
    state.error = failure;
  } else {
    state.asked = true;
    // Words typed or an Ask pressed while it went stay for the next message.
    if (composerText(state.draft).trim() === typed) state.draft = '';
    if (state.quote === sentQuote) state.quote = null;
  }
  if (!reviewChatMounted(runId)) return;
  if (!failure) {
    view.field.value = state.draft;
    autoGrow(view.field, { maxHeight: FIELD_MAX });
    paintChip();
  }
  announce(failure ? `Message not sent: ${failure}` : 'Message sent to Orc');
  paintSend();
  paintLane();
  load();
}
