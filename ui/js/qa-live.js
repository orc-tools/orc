// The Live test tab (ui/qa_live.py): the page Orc is testing, as it happens.
// It is a picture with Orc's cursor drawn over it, so a press on it reaches
// nothing. Take control makes the same picture the page itself: what the person
// does there is sent to it, until Resume gives it back to Orc.
import { testing } from './qa-tester.js';
import { SHORTCUT_IS_MAC } from './shortcuts.js';

const NAMED_KEYS = new Set(['Enter', 'Escape', 'Tab', 'Backspace', 'Delete', 'Home', 'End', 'PageUp', 'PageDown',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
// Shortcuts that edit what is typed. Any other one stays Orc's own.
const EDIT_KEYS = new Set(['a', 'c', 'x', 'z']);
const SEND_EVERY = 30;
const LONGEST_TEXT = 4000;
const svg = (path, size = 16) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
const nav = (kind, name, path) => `<button type="button" class="qa-nav" data-live="${kind}" aria-label="${name}" title="${name}">${svg(path)}</button>`;

const BUTTON = { yours: 'Resume', pausing: 'Pausing…', returning: 'Resuming…' };
const SAID = { yours: 'You have control. Orc is paused.', returning: 'Orc is putting the page back.' };

export function createLive({ runId, announce, changed }) {
  const element = document.createElement('section');
  element.className = 'qa-view qa-live';
  element.setAttribute('aria-label', 'Live test');
  element.innerHTML = `<div class="qa-toolbar">
      <span class="qa-live-nav" hidden>${nav('back', 'Back', 'M14 5l-7 7 7 7')}${nav('forward', 'Forward', 'M10 5l7 7-7 7')}${nav('reload', 'Reload', 'M20 5v6h-6m6 0a8 8 0 1 0-1 5')}</span>
      <span class="qa-url mono"><span class="qa-path"></span></span>
      <button type="button" class="qa-nav qa-live-keyboard" data-live="keyboard" aria-label="Show keyboard" title="Show keyboard" hidden>${svg('M3 6h18v12H3zM7 10h.01M11 10h.01M15 10h.01M8 14h8')}</button>
      <span class="qa-live-state"><b></b><span></span></span>
      <button type="button" class="qa-btn primary" data-live="control" disabled>Take control</button>
    </div>
    <p class="qa-error qa-page-error" role="alert" hidden></p>
    <div class="qa-live-stage">
      <p class="qa-live-wait"><span class="status-spinner" aria-hidden="true"></span><span></span></p>
      <div class="qa-live-page" hidden>
        <canvas role="img" aria-label="The page Orc is testing"></canvas>
        <textarea class="qa-live-keys" aria-label="The page Orc was testing. What you type goes to it. Shift Escape goes to Resume." autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false" hidden></textarea>
        <div class="qa-live-cursor" aria-hidden="true" hidden><svg width="22" height="26" viewBox="0 0 22 26"><path d="M2 2v18.5l4.9-4.4 3.2 7.4 3.7-1.6-3.2-7.2 6.6-.5z"/></svg></div>
        <div class="qa-live-select" role="listbox" aria-label="Options" hidden></div>
      </div>
    </div>`;
  const $ = selector => element.querySelector(selector);
  const stage = $('.qa-live-stage');
  const page = $('.qa-live-page');
  const canvas = $('canvas');
  const keys = $('.qa-live-keys');
  const cursor = $('.qa-live-cursor');
  const list = $('.qa-live-select');
  const control = $('[data-live="control"]');
  const problem = $('.qa-error');

  let live = { tester: null, page: null, size: null, cursor: null };
  let whose = null;          // as qa_live.Controls: null, pausing, yours, returning
  let socket = null;
  let retry = null;
  let shown = false;         // the tab is in front, in a window someone can see
  let gone = false;
  let scale = 1;
  let next = null;           // the newest picture, while the one before is drawn
  let drawing = false;

  // ---------- the picture ----------

  async function draw(data) {
    next = data;
    if (drawing) return;
    drawing = true;
    while (next) {
      const bytes = next;
      next = null;
      const image = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' })).catch(() => null);
      if (!image) continue;
      if (canvas.width !== image.width || canvas.height !== image.height) Object.assign(canvas, { width: image.width, height: image.height });
      canvas.getContext('2d').drawImage(image, 0, 0);
      image.close();
      if (page.hidden) {
        page.hidden = false;
        render();
      }
    }
    drawing = false;
  }

  // The page as large as it fits, and never larger than it is.
  function fit() {
    if (!live.size || !stage.clientWidth) return;
    const [width, height] = live.size;
    const style = getComputedStyle(stage);
    const room = [stage.clientWidth - parseFloat(style.paddingLeft) * 2, stage.clientHeight - parseFloat(style.paddingTop) * 2];
    scale = Math.min(1, room[0] / width, room[1] / height);
    Object.assign(page.style, { width: `${width * scale}px`, height: `${height * scale}px` });
    placeCursor(false);
    closeList();
  }

  function placeCursor(moving) {
    if (!live.cursor) return;
    cursor.toggleAttribute('data-moving', moving);
    cursor.style.transform = `translate(${live.cursor.x * scale}px, ${live.cursor.y * scale}px)`;
  }

  function press() {
    const ring = document.createElement('i');
    cursor.querySelector('i')?.remove();
    cursor.append(ring);
  }

  // ---------- what is said ----------

  function render() {
    const { tester } = live;
    const yours = whose === 'yours';
    const ending = tester?.state === 'ending';
    element.dataset.control = whose || 'orc';
    $('.qa-live-nav').hidden = keys.hidden = !yours;
    $('.qa-live-keyboard').hidden = !yours;
    $('.qa-path').textContent = live.page || '';
    $('.qa-live-state b').textContent = yours ? 'You have control' : 'Read-only';
    $('.qa-live-state span').textContent = '· ' + (yours ? 'Orc is paused' : whose === 'returning' ? 'Putting the page back' : tester?.doing || 'Starting');
    control.textContent = BUTTON[whose] || 'Take control';
    control.disabled = page.hidden || ending || ['pausing', 'returning'].includes(whose);
    control.title = yours ? 'Orc puts the page back where it was and does this step again' : 'Pause Orc and use the page yourself';
    $('.qa-live-wait').hidden = !page.hidden;
    $('.qa-live-wait span:last-child').textContent = tester?.doing || 'Starting the test';
    cursor.hidden = whose !== null || !live.cursor;
    if (!yours) closeList();
  }

  function take(state) {
    const before = live;
    const was = whose;
    live = state;
    whose = state.tester?.control || null;
    if (String(before.size) !== String(state.size)) fit();
    const from = before.cursor;
    if (state.cursor && (from?.x !== state.cursor.x || from?.y !== state.cursor.y)) placeCursor(Boolean(from));
    if (from && state.cursor?.presses > from.presses) press();
    render();
    if (was === whose) return;
    problem.hidden = true;
    if (SAID[whose]) announce(SAID[whose]);
    else if (was === 'returning') announce('Orc is testing again.');
    // The keyboard goes with the control that was pressed.
    if (whose === 'yours' && (document.activeElement === control || document.activeElement === document.body)
        && matchMedia('(pointer: fine)').matches) keys.focus({ preventScroll: true });
    changed();
  }

  // ---------- the socket ----------

  function connect() {
    clearTimeout(retry);
    if (gone || !shown || socket) return;
    const ws = socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/runs/${encodeURIComponent(runId)}/qa/live`);
    ws.binaryType = 'arraybuffer';
    ws.onmessage = event => {
      if (socket !== ws) return;
      if (typeof event.data !== 'string') return void draw(event.data);
      const message = JSON.parse(event.data);
      if (message.type === 'state') take(message);
      if (message.type === 'select') openList(message);
      if (message.type === 'problem') {
        problem.textContent = message.text;
        problem.hidden = false;
      }
    };
    ws.onclose = () => {
      if (socket !== ws) return;
      socket = null;
      // The test ended, which the window hears next, or the connection dropped.
      changed();
      retry = setTimeout(connect, 1000);
    };
  }

  function disconnect() {
    clearTimeout(retry);
    const ws = socket;
    socket = null;
    ws?.close();
  }

  const send = message => { if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message)); };

  // ---------- what the person does ----------

  // Moves and scrolls are sent a few times a second, and always before what
  // comes after them.
  let waiting = null;
  let flushing = null;
  function flush() {
    clearTimeout(flushing);
    flushing = null;
    if (waiting) send({ type: 'hand', ...waiting });
    waiting = null;
  }
  function later(message) {
    if (waiting && waiting.kind !== message.kind) flush();
    if (message.kind === 'wheel' && waiting) message = { ...message, dx: waiting.dx + message.dx, dy: waiting.dy + message.dy };
    waiting = message;
    flushing ||= setTimeout(flush, SEND_EVERY);
  }
  function hand(message) {
    flush();
    send({ type: 'hand', ...message });
  }

  function at(event) {
    const box = canvas.getBoundingClientRect();
    const inside = (value, most) => Math.max(0, Math.min(value / scale, most - 1));
    return { x: inside(event.clientX - box.left, live.size[0]), y: inside(event.clientY - box.top, live.size[1]) };
  }

  const mine = () => whose === 'yours';
  let clicks = { count: 0, time: 0, x: 0, y: 0 };
  let held = null;           // the pointer that is down: { id, x, y, touch, scrolled }

  function countClick(event) {
    const again = event.timeStamp - clicks.time < 400 && Math.hypot(event.clientX - clicks.x, event.clientY - clicks.y) < 5;
    clicks = { count: again ? Math.min(clicks.count + 1, 3) : 1, time: event.timeStamp, x: event.clientX, y: event.clientY };
    return clicks.count;
  }

  canvas.addEventListener('pointerdown', event => {
    if (!mine() || event.button || held) return;
    event.preventDefault();
    closeList();
    canvas.setPointerCapture(event.pointerId);
    held = { id: event.pointerId, x: event.clientX, y: event.clientY, touch: event.pointerType === 'touch', scrolled: false };
    if (held.touch) return;
    keys.focus({ preventScroll: true });
    hand({ kind: 'down', ...at(event), clicks: countClick(event) });
  });
  canvas.addEventListener('pointermove', event => {
    if (!mine()) return;
    if (!held?.touch) return later({ kind: 'move', ...at(event) });
    if (held.id !== event.pointerId) return;
    const [dx, dy] = [held.x - event.clientX, held.y - event.clientY];
    if (!held.scrolled && Math.hypot(dx, dy) < 8) return;
    later({ kind: 'wheel', ...at(event), dx: dx / scale, dy: dy / scale });
    Object.assign(held, { x: event.clientX, y: event.clientY, scrolled: true });
  });
  canvas.addEventListener('pointerup', event => {
    if (held?.id !== event.pointerId) return;
    const { touch, scrolled } = held;
    held = null;
    if (!mine() || scrolled) return;
    if (touch) hand({ kind: 'down', ...at(event), clicks: countClick(event) });
    hand({ kind: 'up', ...at(event), clicks: clicks.count });
  });
  canvas.addEventListener('pointercancel', event => {
    if (held?.id !== event.pointerId) return;
    if (!held.touch && mine()) hand({ kind: 'up', ...at(event), clicks: clicks.count });
    held = null;
  });
  canvas.addEventListener('wheel', event => {
    if (!mine()) return;
    event.preventDefault();
    closeList();
    const unit = [1, 16, live.size[1]][event.deltaMode];
    later({ kind: 'wheel', ...at(event), dx: event.deltaX * unit, dy: event.deltaY * unit });
  }, { passive: false });

  keys.addEventListener('keydown', event => {
    if (!mine() || event.isComposing) return;
    if (event.key === 'Escape' && event.shiftKey) {
      event.preventDefault();
      event.stopPropagation();
      return control.focus();
    }
    const command = SHORTCUT_IS_MAC ? event.metaKey : event.ctrlKey;
    const named = NAMED_KEYS.has(event.key);
    const letter = event.key.toLowerCase();
    if (!named && !(command && !event.altKey && EDIT_KEYS.has(letter))) {
      // A plain character arrives as input. Nothing around the page hears it.
      if (!event.metaKey && !event.ctrlKey) event.stopPropagation();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const held = [command && 'ControlOrMeta', event.altKey && 'Alt', event.shiftKey && 'Shift'].filter(Boolean).slice(0, 2);
    hand({ kind: 'key', key: [...held, named ? event.key : letter].join('+') });
  });
  function sendTyped() {
    const text = keys.value;
    keys.value = '';
    if (!mine()) return;
    for (let from = 0; from < text.length; from += LONGEST_TEXT) hand({ kind: 'text', text: text.slice(from, from + LONGEST_TEXT) });
  }
  keys.addEventListener('input', event => { if (!event.isComposing) sendTyped(); });
  keys.addEventListener('compositionend', sendTyped);

  // ---------- a dropdown's list ----------

  function openList({ x, y, width, height, picked, options }) {
    if (!mine()) return;
    list.replaceChildren(...options.map(({ label, disabled }, index) => {
      const option = document.createElement('button');
      option.type = 'button';
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', String(index === picked));
      Object.assign(option, { textContent: label || ' ', disabled, tabIndex: -1 });
      option.onclick = () => {
        hand({ kind: 'choose', index });
        closeList();
        keys.focus({ preventScroll: true });
      };
      return option;
    }));
    list.hidden = false;
    const [below, above] = [live.size[1] - y - height, y].map(space => space * scale - 12);
    const up = below < Math.min(list.scrollHeight, 160) && above > below;
    Object.assign(list.style, { minWidth: `${width * scale}px`, maxHeight: `${Math.max(80, up ? above : below)}px`,
      left: `${Math.max(0, Math.min(x * scale, page.clientWidth - list.offsetWidth))}px`,
      top: up ? '' : `${(y + height) * scale + 4}px`, bottom: up ? `${(live.size[1] - y) * scale + 4}px` : '' });
    (list.children[picked] || list.querySelector(':enabled'))?.focus();
  }
  function closeList() {
    if (list.hidden) return;
    const focused = list.contains(document.activeElement);
    list.hidden = true;
    if (focused && mine()) keys.focus({ preventScroll: true });
  }
  list.addEventListener('keydown', event => {
    event.stopPropagation();
    const options = [...list.querySelectorAll(':enabled')];
    const now = options.indexOf(document.activeElement);
    const to = { ArrowDown: now + 1, ArrowUp: now - 1, Home: 0, End: options.length - 1 }[event.key];
    if (event.key === 'Escape' || event.key === 'Tab') closeList();
    else if (to !== undefined) options[Math.max(0, Math.min(to, options.length - 1))]?.focus();
    else return;
    event.preventDefault();
  });

  element.addEventListener('click', event => {
    const act = event.target.closest('[data-live]')?.dataset.live;
    if (!act) return;
    if (act === 'keyboard') return keys.focus({ preventScroll: true });
    if (act !== 'control') return hand({ kind: act });
    flush();
    send({ type: mine() ? 'resume' : 'take' });
    // Said at once: Orc may be part way through a move.
    whose = mine() ? 'returning' : 'pausing';
    render();
  });

  const watcher = new ResizeObserver(fit);
  watcher.observe(stage);

  return {
    element,
    // `now` is what the window last heard, which this tab says until its own
    // connection says more.
    sync(visible, now) {
      if (!live.tester && testing(now)) {
        live = { ...live, tester: now };
        render();
      }
      if (visible === shown) return;
      shown = visible;
      if (shown) connect();
      else disconnect();
    },
    dispose() {
      gone = true;
      disconnect();
      clearTimeout(flushing);
      watcher.disconnect();
    },
  };
}
