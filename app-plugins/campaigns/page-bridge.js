// What a project's page and Orc say to each other. An agent wrote the page, so
// it runs in a sandbox that reaches nothing, and asks through the orcProject
// bridge Orc puts in it (ui/page-script.js). Nothing it asks for happens
// without a press of the user's in the page.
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
 * Listens to the pages in `frames()`. `live()` is the data the page draws from,
 * `ask(text)` changes the page, `compose(text)` opens a new conversation and
 * `save(changes)` keeps what the page saved about itself. `ask` and `compose`
 * answer with an error, or '' once Orc has taken it.
 */
export function pageBridge({ signal, frames, live, mode, ask, compose, save }) {
  let orcInputAt = -Infinity;
  const shownAt = new WeakMap();
  const inner = frame => { try { return frame.contentWindow?.[0]; } catch { return null; } };
  const send = (target, message) => { try { target.postMessage(message, '*'); } catch {} };
  const pages = () => frames().map(inner).filter(Boolean);

  const fresh = () => Boolean(navigator.userActivation?.isActive);
  // A press that opens or composes leaves the user to decide, so one in the page
  // is enough. A build does not, so it may not borrow the press that opened the page.
  const pressedIn = frame => fresh() && document.activeElement === frame;
  const pressedLongAfter = source => fresh() && performance.now() - orcInputAt > FRESH_MS
    && performance.now() - (shownAt.get(source) ?? Infinity) > FRESH_MS;

  function follow(href, frame) {
    let url;
    try { url = new URL(String(href)); } catch { return; }
    if (!pressedIn(frame) || !['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.href.length > 2000) return;
    const { runs = [], features = [], sprint } = live() || {};
    if (url.origin === location.origin) {
      const own = [...runs, ...features].find(item => decodeURIComponent(item.href) === decodeURIComponent(url.hash));
      if (own) location.hash = own.href;
      return;
    }
    const issues = [...(sprint?.next || []), ...(sprint?.columns || []).flatMap(column => column.issues)];
    openSite(url, [...runs.map(run => run.pr?.url), ...issues.map(issue => issue.url)].filter(Boolean));
  }

  async function answer(source, frame, data) {
    const id = data.orcProjectAskId;
    const reply = error => { if (Number.isInteger(id)) send(source, { orcProjectAnswer: { id, ok: !error, error: error || '' } }); };
    const composing = typeof data.orcProjectCompose === 'string';
    const text = String(composing ? data.orcProjectCompose : data.orcProjectAsk).trim();
    if (!text) return reply('There is nothing to send.');
    if (text.length > ASK_MAX) return reply(`Keep it to ${ASK_MAX.toLocaleString('en-GB')} characters.`);
    if (!(composing ? pressedIn(frame) : pressedLongAfter(source))) return reply(PRESS);
    return reply(await (composing ? compose : ask)(text));
  }

  window.addEventListener('message', event => {
    const frame = frames().find(each => inner(each) === event.source), { data } = event;
    if (!frame || !data || typeof data !== 'object') return;
    if (data.orcProjectReady) {
      shownAt.set(event.source, performance.now());
      send(event.source, { orcProjectMode: mode() });
      send(event.source, { orcProjectLive: live() });
    } else if (data.orcProjectStore && typeof data.orcProjectStore === 'object') save(data.orcProjectStore);
    else if (typeof data.orcProjectAsk === 'string' || typeof data.orcProjectCompose === 'string') answer(event.source, frame, data);
    else if (data.orcProjectLink) follow(data.orcProjectLink, frame);
  }, { signal });
  const orcInput = () => { orcInputAt = performance.now(); };
  for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, orcInput, { capture: true, signal });

  return {
    tellLive: () => pages().forEach(page => send(page, { orcProjectLive: live() })),
    tellMode: () => pages().forEach(page => send(page, { orcProjectMode: mode() })),
  };
}
