// Vaults in the sidebar: the button of each vault and plugin the user pinned,
// and the menu that opens beside the Vaults button.
import { hideContextMenu, showContextMenu } from '/js/context-menu.js';
import { $, esc } from '/js/core.js';
import { PHONE_MEDIA } from '/js/layout-media.js';
import { pinnedPluginIds, pluginButtonId } from '/js/sidebar-nav-prefs.js';
import { pinHtml, statusHtml } from './library.js';
import { icon } from './parts.js';
import { listed, things, vaultButtonId } from './things.js';

// Long enough that a pointer on its way past opens nothing, and that one on
// its way to the menu may cross the gap.
const OPEN_MS = 160, CLOSE_MS = 260;
const GAP = 8, EDGE = 8;

/**
 * Follows the Vaults button. `data()` is /api/vaults as last read, `read()`
 * reads it again and `act(name, thing)` does what the menu's buttons ask.
 */
export function openNav({ button, signal, data, read, act }) {
  // ---- The pinned ones ----

  const pins = new Map(); // button id -> its button
  function drawPins(all) {
    const kept = new Set(pinnedPluginIds()), wanted = new Set();
    for (const thing of all) {
      // A plugin with a button of its own keeps that one.
      const id = thing.kind === 'vault' ? thing.vault.work?.sidebar && vaultButtonId(thing.key)
        : !thing.plugin.buttonId && kept.has(thing.plugin.id) && pluginButtonId(thing.plugin.id);
      if (!id) continue;
      wanted.add(id);
      let pin = pins.get(id);
      if (!pin) {
        pin = document.createElement('orc-icon-button');
        pin.id = id;
        pin.setAttribute('size', 'compact');
        pin.setAttribute('data-keep', '');
        pins.set(id, pin);
      }
      for (const [name, value] of [['href', thing.href], ['label', thing.name], ['data-caption', thing.name]]) {
        if (pin.getAttribute(name) !== value) pin.setAttribute(name, value);
      }
      const drawn = thing.icon(20);
      if (pin.drawn !== drawn) {
        pin.drawn = drawn;
        pin.innerHTML = drawn;
      }
      if (!pin.isConnected) $('sidebar-more')?.before(pin);
    }
    for (const [id, pin] of pins) {
      if (wanted.has(id)) continue;
      pin.remove();
      pins.delete(id);
    }
  }

  // ---- The menu ----

  const menu = document.createElement('div');
  menu.className = 'vault-menu';
  menu.setAttribute('role', 'dialog');
  menu.setAttribute('aria-label', 'Your vaults');
  menu.hidden = true;
  menu.innerHTML = `<div class="vault-menu-head"><b>Vaults</b><a href="#vaults">See all</a></div>
    <ul role="list"></ul><p hidden></p>
    <button type="button" class="vault-menu-new" data-menu-new>${icon('plus')}New vault</button>`;
  document.body.append(menu);
  const [, list, empty] = menu.children;
  let shown = [], timer = 0, order = [], from = button, pressed = false;
  const isOpen = () => !menu.hidden;

  function drawMenu(all) {
    // What needs the user leads, and the rows then hold still while it is open.
    if (!order.length) {
      const pressing = thing => (thing.status.tone === 'gate' ? 0 : thing.status.tone === 'work' ? 1 : 2);
      order = [...all].sort((a, b) => pressing(a) - pressing(b) || String(b.updatedAt).localeCompare(String(a.updatedAt)) || a.name.localeCompare(b.name)).map(thing => thing.key);
    }
    const rank = key => order.indexOf(key) + 1 || order.length + 1;
    shown = all.filter(thing => !thing.done).sort((a, b) => rank(a.key) - rank(b.key));
    const html = shown.map(thing => `<li data-thing="${esc(thing.key)}"><a href="${esc(thing.href)}">${thing.icon(24)}<span>${esc(thing.name)}</span>${
      thing.status.tone ? statusHtml(thing.status) : ''}</a>${pinHtml(thing)}</li>`).join('');
    if (list.drawn !== html) {
      const held = list.contains(document.activeElement) ? document.activeElement : null;
      const back = held && `[data-thing="${CSS.escape(held.closest('li').dataset.thing)}"] ${held.matches('.vault-pin') ? '.vault-pin' : 'a'}`;
      list.drawn = html;
      list.innerHTML = html;
      if (back) list.querySelector(back)?.focus({ preventScroll: true });
    }
    empty.hidden = Boolean(shown.length);
    empty.textContent = data() ? 'No vaults yet.' : 'Reading your vaults…';
  }
  function place() {
    const at = from.getBoundingClientRect(), box = menu.getBoundingClientRect();
    const height = window.visualViewport?.height || innerHeight, phone = window.matchMedia(PHONE_MEDIA).matches;
    const left = phone ? at.left + at.width / 2 - box.width / 2 : at.right + GAP, top = phone ? at.top - box.height - GAP : at.top - EDGE;
    menu.style.left = `${Math.max(EDGE, Math.min(left, innerWidth - box.width - EDGE))}px`;
    menu.style.top = `${Math.max(EDGE, Math.min(top, height - box.height - EDGE))}px`;
  }
  function open({ anchor = button, focus = false } = {}) {
    clearTimeout(timer);
    if (!isOpen()) {
      order = [];
      from = anchor;
      showContextMenu(menu);
      button.setAttribute('data-menu-open', '');
      drawMenu(listed(data()));
      place();
      read();
    }
    if (focus) (list.querySelector('a') || menu.querySelector('a')).focus();
  }
  function close({ refocus = false } = {}) {
    clearTimeout(timer);
    if (!isOpen()) return;
    const held = menu.contains(document.activeElement);
    hideContextMenu(menu);
    button.removeAttribute('data-menu-open');
    if (refocus && held) button.focus();
  }
  const soon = (then, wait) => {
    clearTimeout(timer);
    timer = setTimeout(then, wait);
  };
  const dragging = () => document.documentElement.hasAttribute('data-footer-dragging');

  const on = (target, type, heard, options) => target.addEventListener(type, heard, { signal, ...options });
  on(button, 'pointerenter', event => { if (event.pointerType === 'mouse' && !event.buttons && !pressed) soon(() => { if (!dragging()) open(); }, OPEN_MS); });
  // A finger leaves the button as it lets go, which is when a hold opens the menu.
  on(button, 'pointerleave', event => { if (event.pointerType === 'mouse') soon(close, CLOSE_MS); });
  on(menu, 'pointerenter', () => clearTimeout(timer));
  on(menu, 'pointerleave', event => { if (event.pointerType === 'mouse' && !menu.querySelector(':focus-visible')) soon(close, CLOSE_MS); });
  // A press on the button is still a press on the button. The menu then stays
  // shut until the pointer has been elsewhere: WebKit enters the button again
  // when the page under a pointer at rest is redrawn.
  on(button, 'pointerdown', () => {
    pressed = true;
    close();
  });
  on(document, 'pointermove', event => { if (pressed && !button.contains(event.target)) pressed = false; });
  on(button, 'keydown', event => {
    if (event.key !== 'ArrowRight' || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    open({ focus: true });
  });
  // On a touch screen: held, and let go where it was.
  on(button, 'orc:nav-held', event => open({ anchor: event.detail?.anchor }));
  on(document, 'pointerdown', event => { if (isOpen() && !menu.contains(event.target)) close(); }, { capture: true });
  for (const type of ['blur', 'resize', 'hashchange']) on(window, type, () => close());
  on(menu, 'focusout', event => { if (event.relatedTarget && !menu.contains(event.relatedTarget)) close(); });
  on(menu, 'keydown', event => {
    const row = event.target.closest('li'), rows = [...list.children], step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (event.key === 'Escape' || (event.key === 'ArrowLeft' && event.target.matches('li a'))) close({ refocus: true });
    else if (row && event.key === 'ArrowLeft') row.querySelector('a').focus();
    else if (row && event.key === 'ArrowRight') row.querySelector('.vault-pin')?.focus();
    else if (step && rows.length) rows[(rows.indexOf(row) + (row ? step : step < 0 ? 0 : 1) + rows.length) % rows.length].querySelector('a').focus();
    else return;
    event.preventDefault();
    event.stopPropagation();
  });
  on(menu, 'click', event => {
    const chosen = event.target.closest('a, button');
    if (!chosen) return;
    if (chosen.dataset.thingAct) act(chosen.dataset.thingAct, shown.find(thing => thing.key === chosen.closest('li').dataset.thing));
    else {
      close();
      if ('menuNew' in chosen.dataset) act('new');
    }
  });

  signal.addEventListener('abort', () => {
    clearTimeout(timer);
    menu.remove();
    pins.forEach(pin => pin.remove());
  }, { once: true });

  return {
    /** The vaults, the plugins or the pins changed. */
    draw() {
      if (data()) drawPins(things(data()));
      if (!isOpen()) return;
      drawMenu(listed(data()));
      place();
    },
  };
}
