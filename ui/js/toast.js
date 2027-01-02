// Orc's notifications: compact cards stacked in the top-right corner, after
// Emil Kowalski's Sonner. The newest sits in front with older ones tucked
// behind it. Sonner fans its stack out under the pointer; Orc's cards can be
// tall, so this one opens only on a press: "Show 2 more" below it, or the edges
// behind the front card. It then lists every card, scrolls once that is too
// tall, and closes on Show less, Escape or a press elsewhere. A toast closes
// from its close button, a swipe to the right, or its own timer, which waits
// while the stack is hovered, focused or open, or the page is hidden.
// `onDismiss` hears which: 'user' (the button, a swipe or an action),
// 'timeout', or 'code' when whoever showed it took it back. The stack never
// covers Chat's message box or a full-screen player's controls. It sits
// beside the box when there is room, otherwise clears it vertically.

import { failureText } from './dom-text.js';
import { PHONE_MEDIA } from './layout-media.js';
import { floatRect, overBrowser } from './over-browser.js';
import { lostRelease } from './press-hold.js';

export const TOAST_MS = 10000;
const DURATION = { error: TOAST_MS, success: 6000, info: 6000, loading: Infinity };
const VISIBLE = 3;
const GAP = 8;
const PEEK = 10;
const MARGIN = 16;
const BOX_GAP = 12;
const MIN_ALERT_WIDTH = 220;
// Room to scroll a full touch target into view, even below two tucked edges.
const MIN_SCROLL = 44 + 2 * PEEK + GAP;
// How much of the window's height an open stack may take before it scrolls.
const OPEN_SHARE = 0.6;
const EXIT_MS = 200;
// How long a card that has just moved ignores the pointer on its buttons, so a
// second press meant for the one that left never lands on the next.
const MOVED_MS = 500;
const SWIPE_START_PX = 4;
const FLICK_PX = 10;
const FLICK_VELOCITY = 0.11;
const SWIPE_PX = 24;
// A trackpad's first events wander. Wait for this much before taking the gesture.
const WHEEL_START_PX = 8;
// Wheel events have no finger-up, so a pause this long is the end of a gesture.
const WHEEL_QUIET_MS = 90;
const CARD_RADIUS = 10;

const ICONS = {
  success: '<svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm3.86-9.81a.75.75 0 0 0-1.22-.88l-3.24 4.48-1.6-1.6a.75.75 0 0 0-1.06 1.06l2.22 2.22a.75.75 0 0 0 1.14-.09l3.76-5.19Z" clip-rule="evenodd"/></svg>',
  error: '<svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-8-5a.75.75 0 0 1 .75.75v4.5a.75.75 0 0 1-1.5 0v-4.5A.75.75 0 0 1 10 5Zm0 10a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z" clip-rule="evenodd"/></svg>',
  info: '<svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-7-4a1 1 0 1 1-2 0 1 1 0 0 1 2 0ZM9 9a.75.75 0 0 0 0 1.5h.25v2.75a.75.75 0 0 0 1.5 0V9.75A.75.75 0 0 0 10 9H9Z" clip-rule="evenodd"/></svg>',
  loading: '<span class="status-spinner" aria-hidden="true"></span>',
};
const CHEVRON = '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg>';
export const CLOSE_ICON = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M4.5 4.5l7 7m0-7l-7 7"/></svg>';

// The mark a notification of this tone carries, wherever it is drawn.
export const toneIcon = tone => ICONS[tone] || ICONS.info;

const toasts = [];
// An alert already on a card still goes to the bell.
export const toastCovers = event => toasts.some(item => item.options.covers?.(event));
let region = null;
// Inside it: the button that opens the stack, and the list in its scroller.
let stackButton = null;
let scroller = null;
let list = null;
let hovered = false;
// What the stack keeps clear of: Chat's message box on the page, the
// controls of a player that covers it, and the notification bell at the top.
const keepClear = { page: null, player: null, top: null };
// What is typed in one makes it taller, and the ones below it move down.
let resized = null;

function regionEl() {
  const el = document.getElementById('toast-region');
  resized ||= new ResizeObserver(() => { toasts.forEach(measure); layout(); });
  if (el && el !== region) {
    region = el;
    el.innerHTML = `<div class="toast-scroll"><ol id="toast-list" class="toast-list"></ol></div>
      <button type="button" class="toast-stack" aria-expanded="false" aria-controls="toast-list" hidden><span></span>${CHEVRON}</button>`;
    [scroller, stackButton] = el.children;
    list = scroller.firstChild;
    // Touch browsers can snap a press in a gap to a nearby button, even
    // changing the click coordinates. Require the same, stationary target
    // under the finger at the start of the tap and when the click arrives.
    const target = 'button, a, input, [contenteditable], .toast-icon, .toast-lead';
    let touched;
    el.addEventListener('pointerdown', event => {
      touched = undefined;
      if (event.pointerType !== 'touch') return;
      const hit = document.elementFromPoint(event.clientX, event.clientY);
      touched = hit?.closest('.toast[data-moved]') ? null : hit?.closest(target);
    }, true);
    el.addEventListener('click', event => {
      if (!event.detail || touched === undefined) return;
      if (event.target.closest('.toast[data-moved]') || touched !== event.target.closest(target)) {
        event.preventDefault();
        event.stopPropagation();
      }
    }, true);
    stackButton.addEventListener('click', () => fan(!isOpen()));
    // The cards tucked behind the front one are inert, so a press on an edge
    // of theirs lands on the list.
    list.addEventListener('click', event => { if (event.target === list) fan(true); });
    scroller.addEventListener('scroll', () => { showMoreBelow(); cardsMoved(); });
    el.addEventListener('pointerenter', () => { hovered = true; syncTimers(); });
    el.addEventListener('pointerleave', () => { hovered = false; syncTimers(); });
    el.addEventListener('focusin', syncTimers);
    el.addEventListener('focusout', () => setTimeout(syncTimers)); // Once the focus has moved.
    el.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || event.defaultPrevented || !isOpen()) return;
      event.preventDefault();
      event.stopPropagation();
      stackButton.focus();
      fan(false);
    });
    document.addEventListener('pointerdown', event => { if (!el.contains(event.target)) fan(false); }, true);
    document.addEventListener('visibilitychange', syncTimers);
    window.addEventListener('resize', layout);
    window.visualViewport?.addEventListener('resize', layout);
    window.visualViewport?.addEventListener('scroll', layout);
  }
  return el;
}

const isOpen = () => region.hasAttribute('data-expanded');

// The list fades out at the bottom while there is more of it to scroll down to.
function showMoreBelow() {
  const below = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop;
  region.toggleAttribute('data-more-below', region.hasAttribute('data-scrolls') && below > 1);
}

// Opens the stack into a list, or tucks it back behind the front card.
function fan(open) {
  if (open === isOpen() || (open && toasts.length < 2)) return;
  const scrolled = scroller.scrollTop;
  region.toggleAttribute('data-expanded', open);
  stackButton.setAttribute('aria-expanded', String(open));
  toasts.forEach(justMoved);
  layout();
  // Start at the newest again, even if the front card alone needs to scroll.
  if (scrolled) {
    scroller.scrollTop = 0;
    Object.assign(list.style, { transition: 'none', transform: `translateY(${-scrolled}px)` });
    list.getBoundingClientRect();
    Object.assign(list.style, { transition: '', transform: '' });
  }
  syncTimers();
}

// A card that has just moved ignores presses on its buttons for a moment.
function justMoved(item) {
  item.el.dataset.moved = '';
  clearTimeout(item.moved);
  item.moved = setTimeout(() => { delete item.el.dataset.moved; }, MOVED_MS);
}

// Timers wait while somebody is at the stack. A button that a mouse pressed
// keeps the focus after the pointer has left, and that alone holds nothing.
const held = () => document.hidden || hovered || isOpen() || Boolean(region.querySelector(':focus-visible'));
const syncTimers = () => pauseAll(held());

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
    dismiss() { remove(item, { reason: 'code' }); },
  };
  item.handle = handle;
  if (!host) return handle;
  const el = document.createElement('li');
  el.className = 'toast';
  el.innerHTML = `<span class="toast-icon"></span>
    <div class="toast-body"><div class="toast-lead"><p class="toast-title"></p><p class="toast-description"></p><div class="toast-content"></div><p class="toast-detail"></p></div><div class="toast-field"></div><div class="toast-actions"></div></div>
    <button type="button" class="toast-close" aria-label="Dismiss">${CLOSE_ICON}</button>`;
  el.querySelector('.toast-close').addEventListener('click', () => remove(item));
  item.el = handle.element = el;
  swipeable(item);
  openable(item);
  // Never over a card somebody is typing in, or at with the keyboard: that one
  // stays in front, and this waits behind it.
  const front = toasts[0]?.el;
  const behind = front?.querySelector(':focus-visible');
  toasts.splice(behind ? 1 : 0, 0, item);
  if (behind) front.after(el);
  else list.prepend(el);
  resized.observe(el.querySelector('.toast-body'));
  render(item, { title, ...options });
  requestAnimationFrame(() => requestAnimationFrame(() => { el.dataset.mounted = ''; layout(); }));
  layout();
  return handle;
}

/**
 * Shows a failure that has no place on the page: a command's from ⌘K, a menu's,
 * or one that comes back after its own page has gone. It is also spoken.
 */
export function showToast(message) {
  return toast(failureText(message), { tone: 'error' });
}

/**
 * Copies `text` and says so, or says it did not. Call it inside the press:
 * WebKit refuses a clipboard write that starts any later.
 */
export function copyWithToast(text, title, description = text) {
  // A page opened over plain http has no clipboard at all, which throws here.
  return new Promise(resolve => resolve(navigator.clipboard.writeText(text))).then(
    () => toast(title, { tone: 'success', description }),
    () => toast('Copy failed', { tone: 'error' }));
}

// What an action on several runs could not do: `kept` holds each run it left
// alone, as { title, reason }.
export function toastKept(done, kept) {
  if (!kept.length) return;
  toast(`${kept.length} run${kept.length === 1 ? ' was' : 's were'} not ${done}`, {
    tone: 'error', duration: Infinity,
    description: kept.map(({ title, reason }) => `${title}: ${reason}`).join('\n\n'),
  });
}

function render(item, next) {
  const before = item.options;
  item.options = { ...before, ...next };
  const { title, description = '', content = null, detail = '', field = null, tone = 'info', actions = [], toggle = null, open = null, kind = '' } = item.options;
  const el = item.el;
  el.dataset.tone = tone;
  if (kind) el.dataset.kind = kind;
  else delete el.dataset.kind;
  el.setAttribute('role', tone === 'error' ? 'alert' : 'status');
  const icon = el.querySelector('.toast-icon');
  if (item.options.icon) icon.replaceChildren(item.options.icon);
  else icon.innerHTML = ICONS[tone] || ICONS.info;
  // With `open`, an action without its label, the title is that action's button
  // and a press on the icon or anywhere in the words does the same (openable).
  const heading = el.querySelector('.toast-title');
  if (open) {
    const old = heading.querySelector('.toast-open');
    const button = actionButton(item, { ...open, label: title }, old, 'toast-open');
    button.draggable = false; // A link's own drag would stop the swipe.
    if (button !== old) heading.replaceChildren(button);
  } else heading.textContent = title;
  if (item.options.openOnCard) el.dataset.opens = 'card';
  else if (open) el.dataset.opens = content?.classList.contains('toast-pair') ? 'card' : 'lead';
  else delete el.dataset.opens;
  const desc = el.querySelector('.toast-description');
  desc.replaceChildren(...textNodes(description));
  desc.hidden = !desc.textContent;
  // Elements of the caller's own: `content`, such as pictures, and `field`, a
  // box to type in under the detail. Each is placed once and left alone, so an
  // update never disturbs what is typed in it.
  for (const [selector, node] of [['.toast-content', content], ['.toast-field', field]]) {
    const own = el.querySelector(selector);
    if (own.firstChild !== node) own.replaceChildren(...(node ? [node] : []));
    own.hidden = !node;
  }
  // A longer quote, such as the start of a comment, under the description.
  const quote = el.querySelector('.toast-detail');
  quote.replaceChildren(...textNodes(detail));
  quote.hidden = !quote.textContent;
  const row = el.querySelector('.toast-body > .toast-actions');
  const { parts = [] } = item.options;
  if (next.parts) {
    if (!el.querySelector('.toast-parts')) row.before(Object.assign(document.createElement('div'), { className: 'toast-parts' }));
    drawParts(el.querySelector('.toast-parts'), parts, (part, old) => actionButton(item, part, old));
  }
  if (next.actions) {
    // An update that only changes what the buttons say keeps them, and with
    // them the keyboard's focus.
    const old = row.querySelectorAll('.toast-action');
    const buttons = actions.map((action, index) => actionButton(item, action, old[index]));
    if (toggle) buttons.push(toggleButton(toggle, row.querySelector('.toast-toggle')));
    if (buttons.length !== row.children.length || buttons.some(button => button.parentNode !== row)) row.replaceChildren(...buttons);
  }
  row.hidden = !actions.length;
  el.toggleAttribute('data-inline-action', desc.hidden && actions.length === 1);
  // Turning to work on what it already says is not news.
  const said = [title, desc.textContent, ...parts.filter(part => part.type !== 'button').map(part => part.text)].filter(Boolean).join('. ');
  // An error is its own alert, unless it waits behind another card.
  const news = next.announcement || title !== before.title || (tone !== before.tone && tone !== 'loading');
  if (news && (tone !== 'error' || toasts[0] !== item)) speak(next.announcement || said);
  clearTimeout(item.timer);
  // A toast with a button stays long enough to reach for it.
  item.remaining = item.options.duration ?? ((actions.length || parts.length) && tone !== 'loading' ? TOAST_MS : DURATION[tone] ?? DURATION.info);
  if (held()) item.started = 0;
  else startTimer(item);
  measure(item);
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
export function actionButton(item, action, old, className = 'toast-action') {
  const tag = action.href?.startsWith('https://') ? 'a' : 'button';
  const button = old?.localName === tag ? old : document.createElement(tag);
  if (tag === 'a') {
    button.href = action.href;
    button.target = '_blank';
    button.rel = 'noopener noreferrer';
  } else button.type = 'button';
  button.className = className;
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

// A switch at the end of the buttons, `{ label, on, disabled, onFlip }`. It is
// a button, so a press on it never starts a swipe.
function toggleButton({ label, on, disabled, onFlip }, old) {
  const button = old || document.createElement('button');
  if (!old) {
    button.type = 'button';
    button.className = 'toast-toggle';
    button.setAttribute('role', 'switch');
    button.append(Object.assign(document.createElement('span'), { className: 'toast-switch' }), document.createElement('span'));
  }
  button.lastChild.textContent = label;
  button.setAttribute('aria-checked', String(!!on));
  if (disabled) button.setAttribute('aria-disabled', 'true');
  else button.removeAttribute('aria-disabled');
  button.onclick = () => { if (!disabled) onFlip(!on); };
  return button;
}

// A line is text, or a list of text, `{ text, tone }` parts coloured as added
// or removed, and `{ key }` parts, each key drawn as a keycap:
// ['Press ', { key: '⌘[' }, ' to lower it.'].
function textNodes(line) {
  const parts = Array.isArray(line) ? line : [line];
  return parts.filter(part => part || part === 0).map(part => {
    if (typeof part !== 'object') return document.createTextNode(String(part));
    if (part.tone) return Object.assign(document.createElement('span'), { className: `toast-${part.tone}`, textContent: part.text });
    const kbd = document.createElement('kbd');
    kbd.textContent = part.key;
    return kbd;
  });
}

// A single navigation action can cover its card without a second Tab stop.
// Multi-action cards and comparisons still leave gaps beside buttons inactive on touch.
function openable(item) {
  const { el } = item;
  const control = 'button, a, input, [contenteditable]';
  // Releasing outside a button can send the click to its enclosing card.
  let pressedControl = false;
  el.addEventListener('pointerdown', event => {
    pressedControl = Boolean(event.target.closest(control));
  }, true);
  el.addEventListener('click', event => {
    const { open, openOnCard } = item.options;
    const target = open ? el.querySelector('.toast-open') : openOnCard ? el.querySelector('.toast-action') : null;
    // `detail` is 0 for the keyboard's press, and for the one made here.
    if (!target || !event.detail) return;
    const wholeCard = (openOnCard && !open) || (el.dataset.opens === 'card' && !matchMedia(PHONE_MEDIA).matches && event.pointerType !== 'touch');
    if (!wholeCard && !event.target.closest('.toast-icon, .toast-lead')) return;
    const own = target.contains(event.target);
    if (!own && (pressedControl || event.target.closest(control))) return;
    if ('moved' in el.dataset) {
      event.preventDefault();
      event.stopPropagation();
    } else if (!own) target.click();
  }, true);
}

function startTimer(item) {
  if (item.gone || !Number.isFinite(item.remaining)) return;
  clearTimeout(item.timer);
  item.started = performance.now();
  item.timer = setTimeout(() => remove(item, { reason: 'timeout' }), item.remaining);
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

function remove(item, { swiped = false, reason = 'user' } = {}) {
  if (item.gone) return;
  item.gone = true;
  item.cancelSwipe?.();
  clearTimeout(item.timer);
  clearTimeout(item.moved);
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
  item.options.onDismiss?.(reason);
}

const px = (style, names) => names.reduce((sum, name) => sum + (parseFloat(style[name]) || 0), 0);

// The height a card's own words need, whatever height it is drawn at now, so
// it can glide from one to the other.
function measure(item) {
  const parts = [...item.el.children].map(part => px(getComputedStyle(part), ['height', 'marginTop', 'marginBottom']));
  item.height = Math.max(...parts)
    + px(getComputedStyle(item.el), ['paddingTop', 'paddingBottom', 'borderTopWidth', 'borderBottomWidth']);
}

// The front toast sets the tucked height, so a taller one behind it never
// peeks out; in an open stack each toast sits below the ones newer than it.
function layout() {
  if (!region) return;
  if (toasts.length < 2 && isOpen()) { fan(false); return; }
  const open = isOpen();
  const frontHeight = toasts[0]?.height || 0;
  let offset = 0;
  toasts.forEach((item, index) => {
    const el = item.el;
    if (item.index !== index) {
      item.index = index;
      justMoved(item);
    }
    const tucked = index > 0 && !open;
    el.style.setProperty('--index', index);
    el.style.setProperty('--offset', `${offset}px`);
    el.style.setProperty('--height', `${item.height}px`);
    el.style.setProperty('--front-height', `${frontHeight}px`);
    el.toggleAttribute('data-front', index === 0);
    el.toggleAttribute('data-hidden', tucked && index >= VISIBLE);
    el.inert = tucked;
    el.style.zIndex = String(toasts.length - index);
    offset += item.height + GAP;
  });
  const more = toasts.length - 1;
  stackButton.hidden = more < 1;
  if (more > 0) stackButton.firstChild.textContent = open ? 'Show less' : `Show ${more} more`;
  let button = more > 0 ? stackButton.offsetHeight + GAP : 0;
  const stacked = toasts.length ? frontHeight + PEEK * (Math.min(toasts.length, VISIBLE) - 1) : 0;
  const { top, room, height } = place(stacked, button);
  // Beside the list on a short phone with the keyboard up: below it, the
  // button alone could leave too little space for even one action.
  const beside = more > 0 && room < button + MIN_SCROLL && matchMedia(PHONE_MEDIA).matches;
  region.toggleAttribute('data-beside', beside);
  if (beside) button = 0;
  const all = open ? offset - GAP : stacked;
  // The keyboard can leave less room than even the front card needs. Keep
  // Show more/less outside the scroller and let either state scroll.
  const shown = Math.min(all, Math.max(0, room - button), Math.max(stacked, Math.floor(height * OPEN_SHARE) - button));
  region.toggleAttribute('data-scrolls', all > shown);
  list.style.height = `${all}px`;
  scroller.style.height = `${shown}px`;
  showMoreBelow();
  region.style.top = `${top}px`;
  cardsMoved();
}

// Every card in view, the ones on their way out included.
const cardsMoved = overBrowser(() => {
  if (!region) return [];
  const clip = region.hasAttribute('data-scrolls') ? scroller.getBoundingClientRect() : null;
  return [...[...list.querySelectorAll('.toast:not([data-hidden])')].flatMap(card => floatRect(card, CARD_RADIUS, clip)),
    ...floatRect(stackButton, stackButton.offsetHeight / 2)];
});

// phone-shell fits the body to the keyboard, including a pan by WebKit. Its
// padding accounts for the status bar and home indicator, including in Orc.app.
function place(stacked, button) {
  const frame = document.body.getBoundingClientRect();
  const style = getComputedStyle(document.body);
  let top = frame.top + Math.max(MARGIN, parseFloat(style.paddingTop));
  const baseTop = top;
  let floor = frame.bottom - Math.max(MARGIN, parseFloat(style.paddingBottom));
  const { el, overhang } = keepClear.player || keepClear.page || {};
  const box = stacked && el?.isConnected ? el.getBoundingClientRect() : null;
  // Plain alerts can wrap beside Chat. Keep the full width for stacks with
  // richer cards, such as picture comparisons or a message to edit.
  const beside = box?.height && !keepClear.player && toasts.every(item => item.options.kind === 'notification')
    ? Math.floor(region.getBoundingClientRect().right - box.right - BOX_GAP) : 0;
  if (stacked) region.style.maxWidth = beside >= MIN_ALERT_WIDTH ? `${beside}px` : '';
  const topBar = !keepClear.player && keepClear.top?.el?.isConnected
    ? keepClear.top.el.getBoundingClientRect() : null;
  if (stacked && topBar?.height && topBar.right > region.getBoundingClientRect().left && topBar.bottom + GAP + MIN_SCROLL <= floor) {
    top = Math.max(top, topBar.bottom + GAP);
  }
  if (box?.height && box.right > region.getBoundingClientRect().left && box.top - overhang < floor) {
    if (box.top - overhang - top < stacked + button + BOX_GAP && box.bottom + BOX_GAP + stacked + button <= floor) {
      top = Math.max(top, box.bottom + BOX_GAP);
    } else {
      floor = Math.min(floor, Math.max(top + MIN_SCROLL, box.top - overhang - BOX_GAP));
    }
  }
  // Don't slide an arriving toast through a top box either.
  region.style.setProperty('--toast-enter', top > baseTop ? `-${BOX_GAP}px` : '-100%');
  const origin = document.documentElement.hasAttribute('data-phone-keyboard') ? 0 : frame.top;
  return { top: top - origin, room: floor - top, height: frame.height };
}

// Chat names its message box and how far Ship floats above it whenever the
// layout changes; `null` once it has gone. The full-screen player's controls
// take priority while it is open.
export function keepToastsClearOf(el, where = 'page', overhang = 0) {
  keepClear[where] = el && { el, overhang };
  layout();
  // A player that comes or goes also hides or brings back the QA browser.
  if (where === 'player') cardsMoved();
}

function swipeable(item) {
  const el = item.el;
  let start = null;
  let swiped = false;
  let drag = null;
  const finish = () => {
    start = null;
    drag?.abort();
    drag = null;
    delete el.dataset.swiping;
  };
  const reset = () => {
    if (!start) return;
    finish();
    if (swiped) el.style.setProperty('--swipe', '0px');
    cardsMoved();
  };
  const cancel = event => {
    if (!start || (event.type !== 'blur' && event.pointerId !== start.id)) return;
    reset();
  };
  const end = event => {
    if (!start || event.pointerId !== start.id) return;
    if (!swiped) return finish();
    const dx = event.clientX - start.x;
    const velocity = dx / Math.max(1, event.timeStamp - start.time);
    const flick = dx >= FLICK_PX && velocity > FLICK_VELOCITY;
    if (!('swiping' in el.dataset) || (dx < SWIPE_PX && !flick)) return reset();
    finish();
    remove(item, { swiped: true });
  };
  item.cancelSwipe = reset;
  el.addEventListener('pointerdown', event => {
    swiped = false;
    // A picture or a title that opens something still swipes: only a press that stays put opens it.
    if (event.button !== 0 || event.target.closest('button:not(.toast-shot, .toast-open), a:not(.toast-open), input, [contenteditable]')) return;
    finish();
    start = { x: event.clientX, y: event.clientY, id: event.pointerId };
    drag = new AbortController();
    // Let go where no pointerup reached the page. The mouse says nothing about a finger.
    if (event.pointerType !== 'touch') window.addEventListener('mousemove', move => {
      if (lostRelease(move)) reset();
    }, { capture: true, signal: drag.signal });
    window.addEventListener('pointerup', end, { capture: true, signal: drag.signal });
    window.addEventListener('pointercancel', cancel, { capture: true, signal: drag.signal });
    window.addEventListener('blur', cancel, { signal: drag.signal });
  });
  el.addEventListener('pointermove', event => {
    if (!start || event.pointerId !== start.id) return;
    const dx = event.clientX - start.x;
    if (!('swiping' in el.dataset)) {
      if (Math.abs(dx) < SWIPE_START_PX) return;
      swiped = true;
      // A swipe can set off at a slant. It counts once it is mostly sideways.
      if (Math.abs(dx) <= Math.abs(event.clientY - start.y)) return;
      // Holding the card still before a flick does not slow the flick down.
      start.time = event.timeStamp;
      try { el.setPointerCapture(event.pointerId); } catch {}
      el.dataset.swiping = '';
    }
    // Rightward follows the finger; leftward resists, since nothing is there.
    el.style.setProperty('--swipe', `${dx > 0 ? dx : dx / 6}px`);
    cardsMoved();
  });
  el.addEventListener('lostpointercapture', event => {
    // On touch the title or picture loses capture when the card takes it.
    if (event.target === el) cancel(event);
  });
  // `detail` is 0 for a press from the keyboard, which never follows a swipe.
  el.addEventListener('click', event => {
    if (!swiped || !event.detail) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  wheelSwipeable(item);
}

const fingersRight = event => (event.webkitDirectionInvertedFromDevice ?? true) ? -event.deltaX : event.deltaX;

// Two fingers moving right on a trackpad, which arrive as wheel events.
function wheelSwipeable(item) {
  const { el } = item;
  let pull = null;
  el.addEventListener('wheel', event => {
    if (event.ctrlKey || event.shiftKey || event.altKey || event.metaKey || event.deltaMode !== 0) return;
    if (!pull || event.timeStamp - pull.last > WHEEL_QUIET_MS) pull = { x: 0, y: 0, ignored: false };
    pull.last = event.timeStamp;
    if (pull.ignored) return;
    pull.x += fingersRight(event);
    pull.y += event.deltaY;
    const sideways = pull.x > Math.abs(pull.y);
    // Browsers let a page keep the gesture from going Back only from its first event.
    if (sideways && event.cancelable) event.preventDefault();
    if (Math.abs(pull.x) + Math.abs(pull.y) < WHEEL_START_PX) return;
    if (sideways) {
      followWheel(item, pull.x, event);
      pull = null;
    } else pull.ignored = true;
  }, { passive: false });
}

// Takes every wheel event until the gesture ends, wherever the card has gone,
// so its momentum never closes the next card or sends the page Back.
function followWheel(item, x, first) {
  const { el } = item;
  const gesture = new AbortController();
  let quiet = 0;
  let peak = 0;
  let low = 0;
  const finish = () => {
    clearTimeout(quiet);
    gesture.abort();
    if (item.gone) return;
    delete el.dataset.swiping;
    el.style.setProperty('--swipe', '0px');
    cardsMoved();
  };
  const move = event => {
    const speed = Math.abs(event.deltaX);
    // Momentum only slows down, so picking up speed again is the next flick.
    if (item.gone && low <= peak / 2 && speed > 2 * low + 4) return finish();
    if (speed > peak) peak = low = speed;
    else if (speed) low = Math.min(low, speed);
    if (event.cancelable) event.preventDefault();
    event.stopImmediatePropagation();
    clearTimeout(quiet);
    quiet = setTimeout(finish, WHEEL_QUIET_MS);
    if (item.gone) return;
    if (event !== first) x += fingersRight(event);
    el.dataset.swiping = '';
    el.style.setProperty('--swipe', `${x > 0 ? x : x / 6}px`);
    cardsMoved();
    if (x < SWIPE_PX) return;
    delete el.dataset.swiping;
    remove(item, { swiped: true });
  };
  window.addEventListener('wheel', move, { capture: true, passive: false, signal: gesture.signal });
  move(first);
}
