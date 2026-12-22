import { soundsAreEnabled } from './activity.js';
import { esc, isOtherComputerWindow, toast } from './core.js';
import { downloadByline, onDownload, revealDownload, showDownloadToast } from './download-notice.js';
import { noticeStyle, pressNotice, validDesign, willDo } from './laid-out-notice.js';
import { playChoice } from './sound.js';
import { actionButton, drawParts } from './toast.js';

const BELL = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18.5 9a6.5 6.5 0 1 0-13 0c0 4.7-1.1 6-2.2 7.4a1 1 0 0 0 .8 1.6h15.8a1 1 0 0 0 .8-1.6c-1.1-1.4-2.2-2.7-2.2-7.4Z"/><path d="M9.8 21a3.1 3.1 0 0 0 4.4 0"/></svg>';
const LIMIT = 50;
const svg = paths => `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const READ = svg('<path d="M5 12.5l4.5 4.5L19 7"/>');
const UNREAD = svg('<circle cx="12" cy="12" r="4"/>');
const REMOVE = svg('<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>');
const key = 'orcNotifications:' + (window.ORC_INSTANCE?.runsDir || '');
const githubLink = url => /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/(?:pull|actions|commit)\//.test(url);
const valid = item => typeof item?.title === 'string' && typeof item.message === 'string'
  && (item.detail === undefined || typeof item.detail === 'string')
  && (item.design === undefined || validDesign(item.design))
  && typeof item.url === 'string' && (item.url.startsWith('#') || githubLink(item.url));
// A file Orc.app saved into Downloads, kept beside the alerts.
const savedFile = item => item?.kind === 'download' && typeof item.name === 'string'
  && typeof item.path === 'string' && item.path.startsWith('/');

function recentAlerts() {
  try {
    const rows = JSON.parse(sessionStorage.getItem(key) || '[]');
    return rows.filter(item => (valid(item) || savedFile(item)) && Number.isFinite(item.ts)).slice(0, LIMIT);
  } catch { return []; }
}

export function notificationAge(ts) {
  const minutes = Math.max(0, Math.floor((Date.now() / 1000 - Number(ts)) / 60));
  if (minutes < 1) return 'Now';
  return minutes < 60 ? minutes + 'm' : minutes < 1440 ? Math.floor(minutes / 60) + 'h' : Math.floor(minutes / 1440) + 'd';
}

// Only alerts received by this tab are saved. Plugin rows live with their provider.
const alerts = recentAlerts();
const composer = document.getElementById('new-view');
const header = document.getElementById('head');
const surface = () => !composer.hidden ? composer : !header.hidden ? header : null;
const root = document.createElement('div');
root.id = 'notification-inbox';
root.innerHTML = `<div class="st-menu">
  <button type="button" class="st-bell" aria-expanded="false" aria-controls="st-inbox">${BELL}</button>
  <section hidden id="st-inbox" tabindex="-1" aria-label="Notification inbox"></section>
</div>`;
const bell = root.querySelector('.st-bell');
const inbox = root.querySelector('#st-inbox');
let source = null;

function closeInbox() {
  inbox.hidden = true;
  bell.setAttribute('aria-expanded', 'false');
}

function openAlert(item) {
  closeInbox();
  item.unread = false;
  save();
  if (githubLink(item.url)) window.open(item.url, '_blank', 'noopener,noreferrer');
  else location.hash = item.url;
}

// The buttons of an alert somebody laid out, that are doing what they say now.
const waiting = new WeakMap();

// Its parts as buttons and lines. `redraw` shows a button waiting, and
// `done` closes the pop-up it was pressed in.
function laidOut(item, redraw, done = () => {}) {
  const { parts } = item.design, busy = waiting.get(item) || {};
  return parts.map((part, at) => part.type !== 'button' ? part : {
    type: 'button', label: busy[at] || part.label, title: willDo(part), disabled: Object.values(busy).some(Boolean), dismiss: false,
    href: part.does === 'link' ? part.url : undefined,
    onClick: async () => {
      if (item.unread) { item.unread = false; save(); }
      // Its own address opens it: the button is a link.
      const over = part.does === 'link' && part.url.startsWith('https://') || await pressNotice(item, at, words => {
        waiting.set(item, { [at]: words });
        redraw();
        update();
      });
      if (over) done();
    },
  });
}

function alertRow(item) {
  const tools = {
    ts: item.ts, unread: item.unread,
    setUnread: unread => { item.unread = unread; save(); },
    remove: () => { alerts.splice(alerts.indexOf(item), 1); save(); },
  };
  if (savedFile(item)) {
    return { ...tools, byline: downloadByline(item.size), title: item.name, action: 'Show in Finder',
      open: () => { closeInbox(); item.unread = false; save(); revealDownload(item.path); } };
  }
  if (item.design) return { ...tools, byline: item.title, parts: laidOut(item, () => {}), open: () => openAlert(item) };
  const label = item.url.startsWith('#vaults/') ? 'Vault · '
    : item.url.startsWith('#campaigns/') ? 'Project · '
    : item.url.includes('/') ? '' : 'Run · ';
  return { ...tools, byline: label + item.title, title: item.message, detail: item.detail, open: () => openAlert(item) };
}

const allRows = () => [...alerts.map(alertRow), ...(source?.items || [])].sort((a, b) => b.ts - a.ts);
// The key to focus on the next draw, when the focused button goes away.
let nextFocus = null;

function rowTools(row, key) {
  const read = row.unread ? ['read', 'Mark read', READ] : ['unread', 'Mark unread', UNREAD];
  return `<span class="st-tools">${row.setUnread ? `<button type="button" data-key="${key}:${read[0]}" data-tool="unread" aria-label="${read[1]}" title="${read[1]}">${read[2]}</button>` : ''}${
    row.remove ? `<button type="button" data-key="${key}:remove" data-tool="remove" aria-label="Remove" title="Remove">${REMOVE}</button>` : ''}</span>`;
}

function showInbox(keyboard = true) {
  const items = allRows();
  const active = inbox.contains(document.activeElement) ? document.activeElement.dataset.key : null;
  const parts = new Map([...inbox.querySelectorAll('.st-parts')].map(el => [el.dataset.parts, el]));
  const focused = nextFocus ?? active;
  nextFocus = null;
  const scroll = inbox.hidden ? 0 : inbox.scrollTop;
  const anyUnread = items.some(row => row.unread && row.setUnread);
  inbox.hidden = false;
  bell.setAttribute('aria-expanded', 'true');
  inbox.innerHTML = `<header><h2>Notifications</h2><span class="st-links">${anyUnread ? '<button type="button" data-key="read-all">Mark all read</button>' : ''}${
    source ? `<button data-choice data-key="settings">${esc(source.action)}</button>` : ''}</span></header>
    ${source?.notice ? `<p role="status">${esc(source.notice)}</p>` : ''}
    <ol>${items.map(row => {
      const key = esc(String(row.ts));
      return `<li class="${row.setUnread || row.remove ? 'st-has-tools' : ''}${row.parts ? ' st-laid' : ''}"><button class="st-item${row.unread ? ' st-unread' : ''}" data-key="${key}">
      <span class="st-byline"><span>${esc(row.byline)}</span>
      <time>${row.unread ? 'Unread · ' : ''}${notificationAge(row.ts)}</time></span>
      ${row.parts ? '' : `<span class="st-question">${esc(row.title)}</span>`}${row.detail ? `<span class="st-detail">${esc(row.detail)}</span>` : ''}${row.action ? `<span class="st-action">${esc(row.action)}</span>` : ''}</button>${row.parts ? `<div class="st-parts toast-parts" data-parts="${key}"></div>` : ''}${rowTools(row, key)}</li>`;
    }).join('')}</ol>
    ${items.length || source?.notice ? '' : '<p>No notifications yet.</p>'}`;
  if (source) inbox.querySelector('[data-choice]').onclick = source.settings;
  const readAll = inbox.querySelector('[data-key="read-all"]');
  if (readAll) readAll.onclick = markAllRead;
  inbox.querySelectorAll('li').forEach((li, i) => {
    const row = items[i];
    li.querySelector('.st-item').onclick = row.open;
    if (row.parts) {
      const blank = li.querySelector('.st-parts'), at = blank.dataset.parts;
      // The same buttons as before the redraw, so one that is pressed keeps its place.
      const host = parts.get(at) || blank;
      if (host !== blank) blank.replaceWith(host);
      noticeStyle();
      drawParts(host, row.parts, (part, old) => actionButton({}, part, old));
      host.querySelectorAll('.toast-action').forEach((button, n) => { button.dataset.key = `${at}:part:${n}`; });
      // The words open it too, as pressing the rest of the row does.
      host.onclick = event => { if (!event.target.closest('button, a') && !String(getSelection())) row.open(); };
    }
    const toggle = li.querySelector('[data-tool="unread"]');
    if (toggle) toggle.onclick = () => {
      // Keep focus on the toggle, whose key follows the new state.
      nextFocus = li.querySelector('.st-item').dataset.key + (row.unread ? ':unread' : ':read');
      row.setUnread(!row.unread);
    };
    const remove = li.querySelector('[data-tool="remove"]');
    if (remove) remove.onclick = () => {
      // Move on to the next row, or the one before when this was the last.
      const next = li.nextElementSibling || li.previousElementSibling;
      nextFocus = next?.querySelector('.st-item').dataset.key ?? null;
      row.remove();
    };
  });
  const target = focused && [...inbox.querySelectorAll('button, a')].find(button => button.dataset.key === focused);
  inbox.scrollTop = scroll;
  // Land on the newest row, not the header's Mark all read, so Enter opens it.
  const fallback = inbox.querySelector('.st-item') || inbox.querySelector('button') || inbox;
  if (keyboard || focused) (target || fallback).focus({ preventScroll: true });
}

function markAllRead() {
  for (const item of alerts) item.unread = false;
  source?.markAllRead?.();
  save();
}

export let inboxUnread = false;

function update() {
  const unread = alerts.filter(item => item.unread).length + (source?.items.filter(row => row.unread).length || 0);
  if (inboxUnread !== !!unread) {
    inboxUnread = !!unread;
    document.dispatchEvent(new CustomEvent('orc:inbox-unread'));
  }
  bell.classList.toggle('st-new', inboxUnread);
  bell.setAttribute('aria-label', 'Notifications' + (unread ? ', ' + unread + ' unread' : ''));
  if (!inbox.hidden && inbox.querySelector('ol')) showInbox(false);
}

function save() {
  try { sessionStorage.setItem(key, JSON.stringify(alerts)); } catch { /* Keep the in-memory list. */ }
  update();
}

// The vault an alert is about is already in front of the user.
function vaultOnScreen(url) {
  const vault = url.match(/^#vaults\/[^/]+/)?.[0];
  return !!vault && location.hash === vault && document.visibilityState === 'visible';
}

// A `quiet` alert is for the bell alone: a pop-up with its buttons says it
// (review-prompts.js).
export function receiveNotification(event) {
  if (isOtherComputerWindow()) return;
  if (!valid(event)) return;
  const { title, message, url, detail, design } = event;
  const seen = vaultOnScreen(url);
  const item = { title, message, url, ...(detail ? { detail } : {}), ...(design ? { design } : {}), ts: Date.now() / 1000, unread: !seen };
  alerts.unshift(item);
  alerts.length = Math.min(alerts.length, LIMIT);
  save();
  if (seen || event.quiet) return;
  if (design) { popUp(item); return; }
  const label = url.startsWith('#vaults/') ? 'Open vault'
    : url.startsWith('#campaigns/') ? 'Open project'
    : url.includes('/') ? 'Open' : 'Open run';
  toast(title, { kind: 'notification', description: message, detail, actions: [{ label, onClick: () => openAlert(item) }] });
}

// The pop-up of a notification somebody laid out, as they laid it out.
async function popUp(item) {
  await noticeStyle();
  const { title, design } = item;
  let shown = null;
  const parts = () => laidOut(item, () => shown?.update({ parts: parts() }), () => shown?.dismiss());
  shown = toast(title, { kind: 'prose', tone: design.tone, parts: parts(),
    duration: design.stays === 'close' ? Infinity : undefined });
  if (design.sound && soundsAreEnabled()) playChoice(design.sound);
}

// Orc.app says when a download lands; the bell keeps the saved ones.
export function receiveDownload(detail) {
  if (detail.state === 'saved') {
    alerts.unshift({ kind: 'download', name: detail.name, path: detail.path,
      size: Number(detail.size) || 0, ts: Date.now() / 1000, unread: true });
    alerts.length = Math.min(alerts.length, LIMIT);
    save();
  }
  if (detail.toast) showDownloadToast(detail);
}
onDownload(receiveDownload);

export const notificationInbox = {
  root, bell, inbox, surface, showInbox, closeInbox,
  setSource(next) {
    source = next;
    if (!source && (inbox.hidden || inbox.querySelector('form'))) {
      closeInbox();
      inbox.replaceChildren();
    }
    update();
  },
};

function mount() {
  const view = surface();
  if (root.parentElement === view) return;
  closeInbox();
  source?.dismiss();
  if (view) view.append(root);
  else root.remove();
}

bell.onclick = event => inbox.hidden ? showInbox(!event.detail) : closeInbox();
document.addEventListener('pointerdown', event => {
  if (!root.contains(event.target)) closeInbox();
});
root.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || inbox.hidden) return;
  event.preventDefault();
  event.stopPropagation();
  closeInbox();
  bell.focus();
});
root.addEventListener('focusout', event => {
  if (event.relatedTarget && !root.contains(event.relatedTarget)) closeInbox();
});
const observer = new MutationObserver(mount);
for (const view of [composer, header]) observer.observe(view, { childList: true, attributeFilter: ['hidden'] });
window.addEventListener('hashchange', () => {
  closeInbox();
  source?.dismiss();
});
update();
mount();
