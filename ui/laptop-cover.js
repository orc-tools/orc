// orc-ui: the laptop switch's cover, before first paint. A page that arrives
// from another laptop carries a ticket in its address; this paints the cover
// from it until ui/js/laptop-switch.js takes over. It is a classic script
// because modules run after first paint, and a file because index.html holds
// no application code.

window.orcLaptopCover = (() => {
  const root = document.documentElement;
  const cover = document.getElementById('laptop-switch');
  const cancelButton = document.getElementById('laptop-switch-cancel');
  const colour = /^#[0-9a-f]{6}$/i;
  const looks = { bg: colour, text: colour, muted: colour, accent: colour, font: /^[\w\s,"'.-]{1,200}$/ };
  // From the click, on either laptop, so a switch that spent a while leaving
  // does not make the arriving page wait as long again before offering it.
  const SLOW_MS = 4000;
  let escape = null;
  let slow = null;
  // Typing must not reach a page nobody can see. Shortcuts with ⌘ or Ctrl
  // stay with the browser, so the window can still be reloaded or closed.
  // Tab only reaches Cancel, and Enter or Space on it presses it.
  const keys = event => {
    if (event.metaKey || event.ctrlKey) return;
    if (event.target === cancelButton && (event.key === 'Enter' || event.key === ' ')) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.key === 'Escape' && escape) escape();
    if (event.key === 'Tab' && cover.classList.contains('is-slow')) cancelButton.focus();
  };
  return {
    // `onEscape` runs on Escape and `onCancel` on the Cancel button, which
    // shows once the switch has taken a while since `since` (the click).
    // `sweptMs` is how far into its loop the loading sweep already is.
    paint(ticket, { onEscape, onCancel, sweptMs, since } = {}) {
      const name = ticket && typeof ticket.to === 'string' ? ticket.to.trim().slice(0, 80) : '';
      if (!name) return false;
      const look = ticket.look && typeof ticket.look === 'object' ? ticket.look : {};
      for (const [key, valid] of Object.entries(looks)) {
        if (typeof look[key] === 'string' && valid.test(look[key])) root.style.setProperty('--laptop-switch-' + key, look[key]);
      }
      root.style.setProperty('--laptop-switch-phase', -(sweptMs || 0) + 'ms');
      document.getElementById('laptop-switch-name').textContent = name;
      document.getElementById('laptop-switch-note').textContent = ticket.asleep === true
        ? 'Asleep. Opening what it last sent…' : 'Opening…';
      cover.setAttribute('aria-label', 'Opening ' + name);
      cover.hidden = false;
      escape = onEscape || null;
      cancelButton.onclick = onCancel || null;
      clearTimeout(slow);
      slow = onCancel ? setTimeout(() => cover.classList.add('is-slow'), Math.max(0, SLOW_MS - (Date.now() - (since || Date.now())))) : null;
      window.addEventListener('keydown', keys, true);
      return true;
    },
    clear() {
      cover.hidden = true;
      cover.className = '';
      for (const key of [...Object.keys(looks), 'phase']) root.style.removeProperty('--laptop-switch-' + key);
      delete root.dataset.laptopSwitch;
      escape = null;
      cancelButton.onclick = null;
      clearTimeout(slow);
      slow = null;
      window.removeEventListener('keydown', keys, true);
    },
  };
})();
(() => {
  const params = new URLSearchParams(location.search);
  const raw = params.get('orc-switch');
  // Start the destination reads while the module graph is still loading.
  // Consume each response once, and never reuse it for a later run change.
  if ((params.get('orc-transfer') || raw) && performance.getEntriesByType('navigation')[0]?.type !== 'reload') {
    const reads = new Map();
    const start = (path, headers = {}, signal) => {
      reads.set(path, fetch(path, {
        cache: 'no-store', signal, headers: { 'X-Orc-Link-Arrival': '1', ...headers },
      }).catch(() => null));
    };
    start('/api/runs', { 'X-Orc-Runs-Part': 'live' });
    const run = /^#([A-Za-z0-9][A-Za-z0-9_.-]{0,127})(?:\/__chat__)?$/.exec(location.hash);
    const chat = run && run[1] !== 'new' ? '/api/runs/' + run[1] + '/chat' : null;
    const controller = chat && new AbortController();
    if (chat) {
      start(chat, {}, controller.signal);
      window.addEventListener('hashchange', () => {
        if (reads.delete(chat)) controller.abort();
      }, { once: true });
    }
    start('/api/link');
    window.orcTakeLaptopRead = (path, signal) => {
      const read = reads.get(path);
      reads.delete(path);
      if (read && path === chat) signal?.addEventListener('abort', () => controller.abort(), { once: true });
      return read;
    };
  }
  if (raw === null) return;
  // One use: a reload or a bookmark of this address must load as usual.
  params.delete('orc-switch');
  const query = params.toString();
  history.replaceState(history.state, '', location.pathname + (query ? '?' + query : '') + location.hash);
  let ticket = null;
  try { ticket = JSON.parse(raw); } catch (error) {}
  const started = Date.now();
  const arrival = {
    from: ticket?.from,
    at: ticket && Number.isFinite(ticket.at) && ticket.at <= started && started - ticket.at < 60000 ? ticket.at : started,
    done() {
      if (window.orcLaptopArrival !== arrival) return;
      delete window.orcLaptopArrival;
      window.orcLaptopCover.clear();
    },
  };
  // The page that was left stopped drawing when this one's first bytes
  // arrived, so the sweep picks up from where it froze rather than jumping.
  const answered = performance.getEntriesByType('navigation')[0];
  const frozenAt = performance.timeOrigin + (answered ? answered.responseStart : 0);
  // Cancel goes back to the laptop the switch came from. A window that opened
  // here has nowhere to go back to, so Cancel shows the page as Escape does.
  const goBack = () => {
    if (history.length > 1) history.back();
    else arrival.done();
  };
  if (!window.orcLaptopCover.paint(ticket, {
    onEscape: arrival.done, onCancel: goBack, since: arrival.at,
    sweptMs: Math.max(0, frozenAt - arrival.at) % 1600,
  })) return;
  arrival.to = document.getElementById('laptop-switch-name').textContent;
  window.orcLaptopArrival = arrival;
  document.documentElement.dataset.laptopSwitch = 'wait';
  // A page whose scripts never load still has to show. Once they do load,
  // laptop-switch.js takes over and stops this: a slow boot that is still
  // making progress keeps its cover rather than showing half built. A page
  // standing in for an asleep laptop (marked by ui/peer_view.py) loads from
  // this laptop alone, so a few seconds without that hand-over means it failed
  // to start, and a note says so.
  if (window.ORC_LINK_VIEW_ASLEEP === true) {
    arrival.unattended = setTimeout(() => {
      if (window.orcLaptopArrival !== arrival) return;
      arrival.done();
      const note = document.getElementById('laptop-switch-failed');
      note.textContent = 'Couldn’t open what ' + arrival.to + ' last sent.';
      note.hidden = false;
      note.onclick = () => { note.hidden = true; };
      setTimeout(() => { note.hidden = true; }, 10000);
    }, 5000);
  } else {
    arrival.unattended = setTimeout(arrival.done, 30000);
  }
})();
