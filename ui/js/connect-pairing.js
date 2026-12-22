// The prompt that opens on this Mac when a phone asks to connect, whatever
// screen Orc is on. It shows the number the phone shows and waits for a press.
// The page behind is dimmed and takes no clicks, and a click there answers nothing.
// It never takes the keyboard, so nothing typed can approve a phone, and its
// buttons wait a moment after they appear, so neither can a click already on
// its way. Settings → Account & devices answers the same requests.
import { announce, esc } from './dom-text.js';
import { PRESS_AFTER_MS } from './connect-controls.js';
import { cloudAccountStatus, connectApi, loadCloud, publishCloud } from './connect-status.js';
import { loadStyle } from './lazy-css.js';
import { liveEventsConnected, onLiveEvent } from './live-events.js';
import { CLOSE_ICON, toast } from './toast.js';

const LATER_KEY = 'orc.connect.pairingLater';
const POLL_MS = 30_000;
const PHONE_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="3" width="10" height="18" rx="2.2"/><path d="M10.8 18h2.4"/></svg>';

const answered = new Set();
let started = false;
let host = null;
let showing = null;
let answering = false;
let ticking = 0;
let arming = 0;
let returnFocus = null;

// Requests put off with Not now, by when they expire, shared by Orc's windows.
function later() {
  try {
    const saved = Object.entries(JSON.parse(localStorage.getItem(LATER_KEY)) || {});
    return Object.fromEntries(saved.filter(([, expiresAt]) => expiresAt * 1000 > Date.now()));
  } catch { return {}; }
}

function waiting() {
  const { signedIn, remote, pairings = [] } = cloudAccountStatus() || {};
  if (!signedIn || !remote) return [];
  const put = later();
  return pairings.filter(row => row.expiresAt * 1000 > Date.now() && !answered.has(row.id) && !Object.hasOwn(put, row.id));
}

function timeLeft(expiresAt) {
  const seconds = Math.max(0, Math.round(expiresAt - Date.now() / 1000));
  return `Expires in ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

// Everything outside an open modal dialog is inert, so the prompt moves into it.
function place() {
  const modals = [...document.querySelectorAll('dialog[open], orc-dialog[open]')]
    .filter(dialog => dialog.localName !== 'dialog' || dialog.matches(':modal'));
  const parent = modals.at(-1) || document.body;
  if (host.parentNode !== parent) parent.prepend(host);
  // The top layer keeps it above menus. Where there are no popovers its z-index does.
  if (host.showPopover && !host.matches(':popover-open')) host.showPopover();
}

function draw(row) {
  const mac = cloudAccountStatus().hostName;
  host.innerHTML = `<header>${PHONE_ICON}<h2 id="pairing-title">Approve this phone?</h2>
      <button type="button" class="pairing-close" data-pairing="later" aria-label="Not now" title="Not now">${CLOSE_ICON}</button></header>
    <p id="pairing-what"><strong>${esc(row.name)}</strong> wants to open Orc on ${esc(mac || 'this machine')}. It could read runs, send messages and start work on all your connected computers.</p>
    <div class="pairing-check"><strong class="connect-number">${esc(String(row.code))}</strong><span>Approve only if the phone shows this number.</span></div>
    <p class="settings-note error" data-pairing-error hidden></p>
    <div class="pairing-actions"><button type="button" class="settings-btn-inline" data-pairing="deny" disabled>Deny</button>
      <button type="button" class="settings-btn-inline connect-primary" data-pairing="approve" disabled>Approve</button></div>
    <p class="pairing-foot"><span data-pairing-time></span><span data-pairing-more></span></p>`;
  clearTimeout(arming);
  arming = setTimeout(() => { if (!answering) lock(false); }, PRESS_AFTER_MS);
  announce(`${row.name} wants to connect to this machine and shows the number ${String(row.code)}. Approve or deny it in the prompt.`);
}

const lock = on => host.querySelectorAll('.pairing-actions button').forEach(button => { button.disabled = on; });

function hide() {
  clearTimeout(arming);
  clearInterval(ticking);
  ticking = 0;
  const focused = host?.contains(document.activeElement);
  host?.remove();
  host = null;
  showing = null;
  if (focused && returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
  returnFocus = null;
}

// A request on screen stays until it is answered, put off or gone, so a second
// phone never takes the place of the one being read.
function sync() {
  if (answering) return;
  const rows = waiting();
  const row = rows.find(entry => entry.id === showing) || rows[0];
  if (!row) {
    if (host) hide();
    return;
  }
  if (!host) {
    host = document.createElement('div');
    host.id = 'pairing-prompt';
    host.setAttribute('role', 'dialog');
    host.setAttribute('aria-labelledby', 'pairing-title');
    host.setAttribute('aria-describedby', 'pairing-what');
    host.setAttribute('popover', 'manual');
    host.addEventListener('click', press);
    host.addEventListener('focusin', event => {
      if (event.relatedTarget && !host.contains(event.relatedTarget)) returnFocus = event.relatedTarget;
    });
    host.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      putOff();
    });
    ticking = setInterval(sync, 1000);
  }
  if (row.id !== showing) {
    const focused = host.contains(document.activeElement);
    showing = row.id;
    draw(row);
    if (focused) host.querySelector('.pairing-close').focus({ preventScroll: true });
  }
  place();
  host.querySelector('[data-pairing-time]').textContent = timeLeft(row.expiresAt);
  host.querySelector('[data-pairing-more]').textContent = rows.length > 1 ? `${rows.length - 1} more waiting` : '';
}

function putOff() {
  const row = waiting().find(entry => entry.id === showing);
  if (row) {
    try { localStorage.setItem(LATER_KEY, JSON.stringify({ ...later(), [row.id]: row.expiresAt })); } catch { answered.add(row.id); }
    // The request is already in view there, in its own row.
    if (!location.hash.startsWith('#settings/account')) toast('Phone still waiting', {
      description: `Answer ${row.name} in Account & devices before it expires.`,
      actions: [{ label: 'Open', onClick() { location.hash = 'settings/account/connect-phone'; } }],
    });
  }
  sync();
}

async function answer(action) {
  const id = showing;
  const { name } = waiting().find(row => row.id === id) || {};
  if (!name) return sync();
  answering = true;
  lock(true);
  const button = host.querySelector(`[data-pairing="${action}"]`);
  const label = button.textContent;
  button.textContent = action === 'approve' ? 'Approving…' : 'Denying…';
  try {
    const status = await connectApi('/' + action, { id });
    answered.add(id);
    publishCloud(status);
    if (action === 'approve') {
      toast(`${name} approved`, { tone: 'success', description: 'It opens Orc by itself. Revoke it any time in Account & devices.' });
    } else toast(`${name} denied`, { description: 'It cannot open Orc on this machine.' });
  } catch (error) {
    if (error.status === 409) {
      // Expired, withdrawn or answered in another window. The list says which are left.
      toast(error.message);
      await loadCloud();
    }
    const line = host?.querySelector('[data-pairing-error]');
    if (line) {
      line.textContent = error.message;
      line.hidden = false;
      announce(error.message);
    }
  } finally {
    answering = false;
    if (host) {
      button.textContent = label;
      lock(false);
    }
    sync();
  }
}

function press(event) {
  event.stopPropagation();
  const action = event.target.closest('[data-pairing]')?.dataset.pairing;
  if (action === 'later') putOff();
  else if (action) answer(action);
}

export async function startPairingPrompt() {
  if (started) return;
  started = true;
  await loadStyle('/connect-pairing.css');
  const refresh = () => { if (!document.hidden) loadCloud(); };
  document.addEventListener('orc:cloud-account', sync);
  window.addEventListener('storage', event => { if (event.key === LATER_KEY) sync(); });
  onLiveEvent('connect-pairings', refresh);
  // An event sent while the stream was down is gone, so read once on the way back.
  onLiveEvent('state', ({ reopened }) => { if (reopened) refresh(); });
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('online', refresh);
  setInterval(() => {
    const s = cloudAccountStatus();
    if (!liveEventsConnected() && !s?.hostOnly && (!s || s.remote || s.unavailable)) refresh();
  }, POLL_MS);
  sync();
  // A phone may have asked while this was loading, before anything was listening.
  refresh();
}
