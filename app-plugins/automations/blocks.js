// Picking a block up and putting it down: from the tray into the stack, or to
// another place in a list. One helper drags the automation's blocks and the
// parts of a notification, so both feel the same.
import { announce } from '/js/core.js';
import { glideAll, placesOf } from '/js/motion.js';

const SLOP = 5;
const EDGE = 48;

// `list` holds `item`s to sort; `tray` holds things to copy in. A press on
// `grip` (or on a tray entry) lifts it, a gap opens where it would land, and
// `drop({from, add, to})` gets the index it moved from, or the entry it added.
export function bindBlocks(root, {list, item, grip, tray, fixed = () => 0, scroller, drop, signal}) {
  let held = null;

  const items = () => [...(root.querySelector(list)?.querySelectorAll(item) || [])].filter(el => el !== held?.gap);
  function place(event) {
    const box = root.querySelector(list);
    const area = box?.getBoundingClientRect();
    const inside = area && event.clientX > area.left - 24 && event.clientX < area.right + 24;
    const rows = items().filter(el => el !== held.el);
    const sortable = rows.slice(fixed());
    const next = sortable.find(el => { const r = el.getBoundingClientRect(); return r.top + r.height / 2 > event.clientY; });
    if (!inside) return held.el ? undefined : null;
    return next || 'end';
  }
  function open(event) {
    const next = place(event);
    if (next === held.next || next === undefined) return;
    held.next = next;
    const box = root.querySelector(list);
    const before = placesOf(box.children);
    if (next === null) held.gap.remove();
    else if (next === 'end') { const last = items().filter(el => el !== held.el).at(-1); last ? last.after(held.gap) : box.append(held.gap); }
    else next.before(held.gap);
    glideAll(before, held.gap);
  }
  function lift(event) {
    held.on = true;
    const rect = held.source.getBoundingClientRect();
    // A menu would cover the place its entry goes.
    held.source.closest('orc-menu')?.close();
    held.dx = event.clientX - rect.left;
    held.dy = event.clientY - rect.top;
    const ghost = held.ghost = document.createElement('div');
    ghost.className = 'automations-held';
    ghost.append((held.source.querySelector('[data-lift]') || held.source).cloneNode(true));
    ghost.style.width = rect.width + 'px';
    // On the body, so the page's own scrolling and clipping never touch it.
    document.body.append(ghost);
    held.gap = document.createElement(root.querySelector(list).tagName === 'OL' ? 'li' : 'div');
    held.gap.className = 'landing';
    held.gap.style.height = Math.min(64, Math.max(34, ghost.getBoundingClientRect().height)) + 'px';
    if (held.el) { held.el.before(held.gap); held.el.dataset.held = ''; }
    root.dataset.dragging = '';
  }
  function move(event) {
    if (!held || event.pointerId !== held.pointer) return;
    if (!held.on) {
      if (Math.hypot(event.clientX - held.x, event.clientY - held.y) < SLOP) return;
      lift(event);
    }
    event.preventDefault();
    held.ghost.style.transform = `translate(${event.clientX - held.dx}px, ${event.clientY - held.dy}px)`;
    const area = scroller?.getBoundingClientRect();
    if (area && event.clientY > area.bottom - EDGE) scroller.scrollBy(0, 8);
    else if (area && event.clientY < area.top + EDGE) scroller.scrollBy(0, -8);
    open(event);
  }
  function end(event, cancelled) {
    if (!held || (event.pointerId !== undefined && event.pointerId !== held.pointer)) return;
    const was = held;
    held = null;
    window.removeEventListener('pointermove', move, true);
    window.removeEventListener('pointerup', up, true);
    window.removeEventListener('pointercancel', cancel, true);
    window.removeEventListener('keydown', escape, true);
    if (!was.on) return;
    const box = root.querySelector(list);
    const order = [...box.querySelectorAll(`${item}, .landing`)].filter(el => el !== was.el);
    const to = order.indexOf(was.gap), rect = was.ghost.getBoundingClientRect();
    was.ghost.remove();
    was.gap.remove();
    if (was.el) delete was.el.dataset.held;
    delete root.dataset.dragging;
    // The click that ends a drag is not a press on what was dragged.
    const swallow = click => { click.stopPropagation(); click.preventDefault(); };
    root.addEventListener('click', swallow, {capture: true, once: true});
    setTimeout(() => root.removeEventListener('click', swallow, {capture: true}), 0);
    if (cancelled || to < 0) { if (cancelled) announce('Put back'); return; }
    drop(was.el ? {from: was.from, to, rect} : {add: was.source, to, rect});
  }
  const up = event => end(event, false);
  const cancel = event => end(event, true);
  const escape = event => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    end({}, true);
  };
  root.addEventListener('pointerdown', event => {
    if (held || event.button !== 0 || !event.isPrimary) return;
    // A finger lifts by the dots only, so the rest of a block still scrolls the page.
    const finger = event.pointerType === 'touch';
    const add = tray && !finger && event.target.closest(tray);
    const handle = add ? null : event.target.closest(finger ? '.grip' : grip);
    const el = handle?.closest(item);
    if (!add && (!el || items().indexOf(el) < fixed())) return;
    held = {pointer: event.pointerId, x: event.clientX, y: event.clientY, el, source: add || el, from: el ? items().indexOf(el) : -1, next: undefined};
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', cancel, true);
    window.addEventListener('keydown', escape, true);
  }, {signal});
}
