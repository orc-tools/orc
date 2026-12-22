// Orc's notifications: compact cards stacked in the bottom-right corner, after
// Emil Kowalski's Sonner. The newest sits in front with older ones tucked
// behind it; hovering or focusing the stack fans it out. A toast closes from
// its close button, a swipe to the right, or its own timer, which waits while
// the stack is hovered, focused, or the page is hidden. The stack never covers
// Chat's message box: it sits just above it instead.

export const TOAST_MS = 10000;
const DURATION = { error: TOAST_MS, success: 6000, info: 6000, loading: Infinity };
const VISIBLE = 3;
const GAP = 8;
const PEEK = 10;
const MARGIN = 16;
const BOX_GAP = 12;
const EXIT_MS = 200;
const SWIPE_PX = 48;
const SWIPE_VELOCITY = 0.11;

const ICONS = {
  success: '<svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm3.86-9.81a.75.75 0 0 0-1.22-.88l-3.24 4.48-1.6-1.6a.75.75 0 0 0-1.06 1.06l2.22 2.22a.75.75 0 0 0 1.14-.09l3.76-5.19Z" clip-rule="evenodd"/></svg>',
  error: '<svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-8-5a.75.75 0 0 1 .75.75v4.5a.75.75 0 0 1-1.5 0v-4.5A.75.75 0 0 1 10 5Zm0 10a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z" clip-rule="evenodd"/></svg>',
  info: '<svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-7-4a1 1 0 1 1-2 0 1 1 0 0 1 2 0ZM9 9a.75.75 0 0 0 0 1.5h.25v2.75a.75.75 0 0 0 1.5 0V9.75A.75.75 0 0 0 10 9H9Z" clip-rule="evenodd"/></svg>',
  loading: '<span class="toast-spinner" aria-hidden="true"></span>',
};
export const CLOSE_ICON = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M4.5 4.5l7 7m0-7l-7 7"/></svg>';

// The mark a notification of this tone carries, wherever it is drawn.
export const toneIcon = tone => ICONS[tone] || ICONS.info;

const toasts = [];
let region = null;
let messageBox = null;
// What is typed in one makes it taller, and the ones above it move up.
let resized = null;

function regionEl() {
  const el = document.getElementById('toast-region');
  resized ||= new ResizeObserver(() => layout());
  if (el && el !== region) {
    region = el;
    const fan = open => { el.toggleAttribute('data-expanded', open); layout(); pauseAll(open); };
    el.addEventListener('pointerenter', () => fan(true));
    el.addEventListener('pointerleave', () => { if (!el.contains(document.activeElement)) fan(false); });
    el.addEventListener('focusin', () => fan(true));
    el.addEventListener('focusout', event => { if (!el.contains(event.relatedTarget) && !el.matches(':hover')) fan(false); });
    document.addEventListener('visibilitychange', () => pauseAll(document.hidden || el.hasAttribute('data-expanded')));
  }
  return el;
}

// Same clear-then-set as core.js announce(): an error toast is its own alert,
// anything calmer is read out politely.
export function speak(text) {
  const el = document.getElementById('announcer');
  if (!el) return;
  el.textContent = '';
  requestAnimationFrame(() => { el.textContent = text; });
}

export function toast(title, options = {}) {
  const host = regionEl();
  const item = { title, options: {}, timer: 0, remaining: 0, started: 0, gone: false };
  const handle = {
    element: null,
    update(next) { if (!item.gone) render(item, typeof next === 'string' ? { title: next } : next); return handle; },
    dismiss() { remove(item); },
  };
  item.handle = handle;
  if (!host) return handle;
  const el = document.createElement('li');
  el.className = 'toast';
  el.innerHTML = `<span class="toast-icon"></span>
    <div class="toast-body"><p class="toast-title"></p><p class="toast-description"></p><div class="toast-content"></div><p class="toast-detail"></p><div class="toast-actions"></div></div>
    <button type="button" class="toast-close" aria-label="Dismiss">${CLOSE_ICON}</button>`;
  el.querySelector('.toast-close').addEventListener('click', () => remove(item));
  item.el = handle.element = el;
  swipeable(item);
  toasts.unshift(item);
  host.prepend(el);
  resized.observe(el.querySelector('.toast-body'));
  render(item, { title, ...options });
  requestAnimationFrame(() => requestAnimationFrame(() => { el.dataset.mounted = ''; layout(); }));
  layout();
  return handle;
}

// A failure reported after its own page has gone: work that was shown as done
// straight away and then turned out not to be.
export function showToast(message) {
  return toast(message, { tone: 'error' });
}

function render(item, next) {
  const before = item.options;
  item.options = { ...before, ...next };
  const { title, description = '', content = null, detail = '', tone = 'info', actions = [], kind = '' } = item.options;
  const el = item.el;
  el.dataset.tone = tone;
  if (kind) el.dataset.kind = kind;
  else delete el.dataset.kind;
  el.setAttribute('role', tone === 'error' ? 'alert' : 'status');
  const icon = el.querySelector('.toast-icon');
  if (item.options.icon) icon.replaceChildren(item.options.icon);
  else icon.innerHTML = ICONS[tone] || ICONS.info;
  el.querySelector('.toast-title').textContent = title;
  const desc = el.querySelector('.toast-description');
  desc.replaceChildren(...descriptionNodes(description));
  desc.hidden = !desc.textContent;
  // An element of the caller's own, such as a message to edit. It is placed
  // once and left alone, so an update never disturbs what is typed in it.
  const own = el.querySelector('.toast-content');
  if (own.firstChild !== content) own.replaceChildren(...(content ? [content] : []));
  own.hidden = !content;
  // A longer quote, such as the start of a comment, under the description.
  const quote = el.querySelector('.toast-detail');
  quote.textContent = detail;
  quote.hidden = !detail;
  const row = el.querySelector('.toast-body > .toast-actions');
  const { parts = [] } = item.options;
  if (next.parts) {
    if (!el.querySelector('.toast-parts')) row.before(Object.assign(document.createElement('div'), { className: 'toast-parts' }));
    drawParts(el.querySelector('.toast-parts'), parts, (part, old) => actionButton(item, part, old));
  }
  if (next.actions) {
    // An update that only changes what the buttons say keeps them, and with
    // them the keyboard's focus.
    const buttons = actions.map((action, index) => actionButton(item, action, row.children[index]));
    if (buttons.length !== row.children.length || buttons.some(button => button.parentNode !== row)) row.replaceChildren(...buttons);
  }
  row.hidden = !actions.length;
  el.toggleAttribute('data-inline-action', desc.hidden && actions.length === 1);
  // Turning to work on what it already says is not news.
  const said = [title, desc.textContent, ...parts.filter(part => part.type !== 'button').map(part => part.text)].filter(Boolean).join('. ');
  if (tone !== 'error' && (title !== before.title || (tone !== before.tone && tone !== 'loading'))) speak(said);
  clearTimeout(item.timer);
  // A toast with a button stays long enough to reach for it.
  item.remaining = item.options.duration ?? ((actions.length || parts.length) && tone !== 'loading' ? TOAST_MS : DURATION[tone] ?? DURATION.info);
  if (!region?.hasAttribute('data-expanded') && !document.hidden) startTimer(item);
  layout();
}

// What somebody put in a notification of their own, in their order: lines,
// quotes, and buttons, which share a row while they are side by side. `button`
// makes one from its part, on the old one when that still fits. An update that
// keeps the same parts keeps their elements, and with them the keyboard's focus.
export function drawParts(host, parts, button) {
  const old = [...host.querySelectorAll('[data-part]')];
  const same = old.length === parts.length && parts.every((part, index) => old[index].dataset.part === part.type);
  const made = parts.map((part, index) => {
    const line = part.type !== 'button';
    const el = line ? (same && old[index]) || document.createElement('p') : button(part, same ? old[index] : undefined);
    if (line) {
      el.className = part.type === 'quote' ? 'toast-detail' : 'toast-description';
      el.textContent = part.text;
    }
    el.dataset.part = part.type;
    return el;
  });
  if (same && made.every((el, index) => el === old[index])) return;
  const rows = [];
  made.forEach((el, index) => {
    if (parts[index].type !== 'button') { rows.push(el); return; }
    if (parts[index - 1]?.type !== 'button') {
      rows.push(document.createElement('div'));
      rows.at(-1).className = 'toast-actions';
    }
    rows.at(-1).append(el);
  });
  host.replaceChildren(...rows);
}

// One action's button, redrawn on `old` when that is the same kind. A
// `disabled` one waits: it keeps its place and its focus, and ignores presses.
export function actionButton(item, action, old) {
  const tag = action.href?.startsWith('https://') ? 'a' : 'button';
  const button = old?.localName === tag ? old : document.createElement(tag);
  if (tag === 'a') {
    button.href = action.href;
    button.target = '_blank';
    button.rel = 'noopener noreferrer';
  } else button.type = 'button';
  button.className = 'toast-action';
  // Its words can change while it waits; its width stays, so nothing beside it moves.
  button.style.minWidth = action.disabled && button === old ? getComputedStyle(button).width : '';
  button.textContent = action.label;
  button.title = action.title || '';
  if (action.disabled) button.setAttribute('aria-disabled', 'true');
  else button.removeAttribute('aria-disabled');
  button.onclick = event => {
    if (action.disabled) { event.preventDefault(); return; }
    action.onClick?.(item.handle, event);
    if (action.dismiss !== false) remove(item);
  };
  return button;
}

// A description is text, or a list of text and `{ key }` parts, each key
// drawn as a keycap: ['Press ', { key: '⌘[' }, ' to lower it.'].
function descriptionNodes(description) {
  const parts = Array.isArray(description) ? description : [description];
  return parts.filter(part => part || part === 0).map(part => {
    if (typeof part !== 'object') return document.createTextNode(String(part));
    const kbd = document.createElement('kbd');
    kbd.textContent = part.key;
    return kbd;
  });
}

function startTimer(item) {
  if (item.gone || !Number.isFinite(item.remaining)) return;
  clearTimeout(item.timer);
  item.started = performance.now();
  item.timer = setTimeout(() => remove(item), item.remaining);
}

function pauseAll(paused) {
  for (const item of toasts) {
    if (paused) {
      if (item.started && Number.isFinite(item.remaining)) {
        clearTimeout(item.timer);
        item.remaining = Math.max(1000, item.remaining - (performance.now() - item.started));
        item.started = 0;
      }
    } else if (!item.started) startTimer(item);
  }
}

function remove(item, { swiped = false } = {}) {
  if (item.gone) return;
  item.gone = true;
  clearTimeout(item.timer);
  const index = toasts.indexOf(item);
  if (index >= 0) toasts.splice(index, 1);
  const { el } = item;
  if (!el) return;
  const hadFocus = el.contains(document.activeElement);
  el.dataset.removed = swiped ? 'swipe' : '';
  el.inert = true;
  layout();
  if (hadFocus) (region?.querySelector('.toast:not([data-removed]) .toast-close') || document.body).focus?.();
  setTimeout(() => { resized.unobserve(el.querySelector('.toast-body')); el.remove(); layout(); }, EXIT_MS);
  item.options.onDismiss?.();
}

// The front toast sets the collapsed height, so a taller one behind it never
// peeks out; fanned out, each toast sits above the ones newer than it.
function layout() {
  if (!region) return;
  const front = toasts[0]?.el;
  const frontHeight = front ? front.getBoundingClientRect().height || front.offsetHeight : 0;
  let offset = 0;
  toasts.forEach((item, index) => {
    const el = item.el;
    el.style.setProperty('--index', index);
    el.style.setProperty('--offset', `${offset}px`);
    el.style.setProperty('--front-height', `${frontHeight}px`);
    el.toggleAttribute('data-front', index === 0);
    el.toggleAttribute('data-hidden', index >= VISIBLE);
    el.style.zIndex = String(toasts.length - index);
    offset += (el.scrollHeight || 0) + GAP;
  });
  const expanded = region.hasAttribute('data-expanded');
  const visible = toasts.slice(0, VISIBLE);
  const height = !visible.length ? 0
    : expanded ? visible.reduce((sum, item) => sum + item.el.scrollHeight, 0) + GAP * (visible.length - 1)
      : frontHeight + PEEK * (visible.length - 1);
  region.style.height = `${height}px`;
  region.style.bottom = `${clearOfMessageBox(height)}px`;
}

// How far up the stack sits: in the corner, or above the message box when it
// would cover it, as far as the window has room.
function clearOfMessageBox(height) {
  const box = height && messageBox?.isConnected ? messageBox.getBoundingClientRect() : null;
  if (!box?.height || box.right <= region.getBoundingClientRect().left) return MARGIN;
  const top = innerHeight - MARGIN - height;
  if (box.bottom <= top || box.top >= innerHeight - MARGIN) return MARGIN;
  return Math.max(MARGIN, Math.min(innerHeight - box.top + BOX_GAP, innerHeight - height - MARGIN));
}

// Chat names its message box while it is on screen, and again whenever that
// moves or grows; `null` once it has gone.
export function keepToastsClearOf(box) {
  messageBox = box;
  layout();
}

function swipeable(item) {
  const el = item.el;
  let start = null;
  el.addEventListener('pointerdown', event => {
    if (event.button !== 0 || event.target.closest('button, a, input, [contenteditable]')) return;
    start = { x: event.clientX, y: event.clientY, time: performance.now(), id: event.pointerId };
    el.setPointerCapture(event.pointerId);
    el.dataset.swiping = '';
  });
  el.addEventListener('pointermove', event => {
    if (!start || event.pointerId !== start.id) return;
    const dx = event.clientX - start.x;
    // Rightward follows the finger; leftward resists, since nothing is there.
    el.style.setProperty('--swipe', `${dx > 0 ? dx : dx / 6}px`);
  });
  const end = event => {
    if (!start || event.pointerId !== start.id) return;
    const dx = event.clientX - start.x;
    const velocity = Math.abs(dx) / Math.max(1, performance.now() - start.time);
    start = null;
    delete el.dataset.swiping;
    if (dx > SWIPE_PX || (dx > 0 && velocity > SWIPE_VELOCITY)) remove(item, { swiped: true });
    else el.style.setProperty('--swipe', '0px');
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}
