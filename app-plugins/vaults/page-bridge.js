// What a page on a project's board and Orc say to each other. An agent wrote
// the page, so it runs in a sandbox that reaches nothing, and asks through the
// bridge Orc puts in it (ui/page-script.js): orcProject for a project's own
// page, orcVault for a vault's. Nothing it asks for happens without a press of
// the user's in the page.
import { esc } from '/js/core.js';

const ASK_MAX = 8000;
// How long a browser can go on calling a press fresh.
const FRESH_MS = 5000;
const LINKS_KEY = 'orc.projects.links';
const PRESS = 'Orc does this only straight after you press a button in the page. Press it again.';

function trusted() {
  try { return JSON.parse(localStorage.getItem(LINKS_KEY)) || []; } catch { return []; }
}

// A website the page links to. `sites` are the addresses Orc itself gave the page.
function openSite(url, sites) {
  const open = () => window.open(url.href, '_blank', 'noopener,noreferrer');
  if (sites.includes(url.href) || trusted().includes(url.hostname)) return open();
  const dialog = document.createElement('orc-dialog');
  dialog.id = 'project-link-dialog';
  dialog.setAttribute('heading', `Open ${url.hostname}?`);
  dialog.innerHTML = `<p>This page links to <span class="pp-address">${esc(url.href)}</span></p>
    <orc-checkbox label="Always open links to ${esc(url.hostname)}"></orc-checkbox>
    <div slot="footer" class="pp-dialog-foot"><orc-button variant="ghost" size="compact">Cancel</orc-button><orc-button variant="primary" size="compact">Open</orc-button></div>`;
  document.body.append(dialog);
  const [cancel, go] = dialog.querySelectorAll('orc-button');
  cancel.onclick = () => dialog.close();
  go.onclick = () => {
    if (dialog.querySelector('orc-checkbox').checked) {
      try { localStorage.setItem(LINKS_KEY, JSON.stringify([...trusted(), url.hostname])); } catch {}
    }
    open();
    dialog.close();
  };
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  dialog.show();
  go.focus();
}

/**
 * Listens to the pages `owner(frame)` knows, among the frames in `frames()`.
 * An owner is {name, live, state, sites, ask, compose, stop, save}: `name` is
 * its bridge, `live()` and `state()` what it draws from, `sites()` the websites
 * Orc gave it, and `ask(text)` and `compose(text)` answer with an error, or ''
 * once Orc has taken it. `asksAtOnce` marks one whose ask starts work, rather
 * than leaving it for the user to send.
 */
export function pageBridge({ signal, frames, owner, mode }) {
  let orcInputAt = -Infinity;
  const shownAt = new WeakMap();
  const inner = frame => { try { return frame.contentWindow?.[0]; } catch { return null; } };
  const send = (target, message) => { try { target.postMessage(message, '*'); } catch {} };

  const fresh = () => Boolean(navigator.userActivation?.isActive);
  // A press that opens or drafts something leaves the user to decide, so one in
  // the page is enough. One that starts work may not borrow the press that opened the page.
  const pressedIn = frame => fresh() && document.activeElement === frame;
  const pressedLongAfter = source => fresh() && performance.now() - orcInputAt > FRESH_MS
    && performance.now() - (shownAt.get(source) ?? Infinity) > FRESH_MS;

  function tell(frame, what) {
    const page = owner(frame), target = inner(frame);
    if (!page || !target) return;
    if (what === 'Mode') send(target, { [page.name + 'Mode']: mode() });
    else {
      const value = page[what.toLowerCase()]?.();
      if (value !== undefined) send(target, { [page.name + what]: value });
    }
  }

  function follow(href, frame, page) {
    let url;
    try { url = new URL(String(href)); } catch { return; }
    if (!pressedIn(frame) || !['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.href.length > 2000) return;
    if (url.origin === location.origin) {
      const own = (page.live()?.runs || []).find(run => decodeURIComponent(run.href) === decodeURIComponent(url.hash));
      if (own) location.hash = own.href;
      return;
    }
    openSite(url, page.sites?.() || []);
  }

  async function answer(source, frame, page, data) {
    const { name } = page, id = data[name + 'AskId'];
    const reply = error => { if (Number.isInteger(id)) send(source, { [name + 'Answer']: { id, ok: !error, error: error || '' } }); };
    const composing = typeof data[name + 'Compose'] === 'string';
    const text = String(composing ? data[name + 'Compose'] : data[name + 'Ask']).trim();
    if (!text) return reply('There is nothing to send.');
    if (text.length > ASK_MAX) return reply(`Keep it to ${ASK_MAX.toLocaleString('en-GB')} characters.`);
    if (!(page.asksAtOnce && !composing ? pressedLongAfter(source) : pressedIn(frame))) return reply(PRESS);
    return reply(await (composing ? page.compose : page.ask)(text));
  }

  window.addEventListener('message', event => {
    const { data } = event;
    if (!data || typeof data !== 'object') return;
    const frame = frames().find(each => inner(each) === event.source), page = frame && owner(frame);
    if (!page) return;
    const { name } = page, kept = data[name + 'Store'];
    if (data[name + 'Ready']) {
      shownAt.set(event.source, performance.now());
      for (const what of ['Mode', 'State', 'Live']) tell(frame, what);
    } else if (kept && typeof kept === 'object') page.save(kept);
    else if (typeof data[name + 'Ask'] === 'string' || typeof data[name + 'Compose'] === 'string') answer(event.source, frame, page, data);
    else if (data[name + 'Stop'] === true) page.stop?.();
    else if (data[name + 'Link']) follow(data[name + 'Link'], frame, page);
  }, { signal });
  const orcInput = () => { orcInputAt = performance.now(); };
  for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, orcInput, { capture: true, signal });

  return { tell, tellMode: () => frames().forEach(frame => tell(frame, 'Mode')) };
}
