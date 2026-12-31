import { soundsAreEnabled } from './activity.js';
import { pluginViewFamily } from './app-plugins.js';
import { connectedRunRoute, esc, isOtherComputerWindow, plainRunId, runById, toast } from './core.js';
import { downloadByline, onDownload, revealDownload, showDownloadToast } from './download-notice.js';
import { noticeStyle, pressNotice, validDesign, willDo } from './laid-out-notice.js';
import { loadStyle } from './lazy-css.js';
import { liveEventsConnected, onLiveEvent } from './live-events.js';
import { answerPost, askWords, closeAnswered, popUpPost, postKey, pressOn, sayAnswered, validPost, wordsNow } from './post-card.js';
import { linkedId, openLaptop, readLinkedAlerts } from './linked-runs.js';
import { floatRect, overBrowser } from './over-browser.js';
import { newRequestId } from './request-id.js';
import { playChoice } from './sound.js';
import { actionButton, drawParts, keepToastsClearOf, toastCovers } from './toast.js';

const BELL = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18.5 9a6.5 6.5 0 1 0-13 0c0 4.7-1.1 6-2.2 7.4a1 1 0 0 0 .8 1.6h15.8a1 1 0 0 0 .8-1.6c-1.1-1.4-2.2-2.7-2.2-7.4Z"/><path d="M9.8 21a3.1 3.1 0 0 0 4.4 0"/></svg>';
const LIMIT = 50;
const svg = paths => `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const READ = svg('<path d="M5 12.5l4.5 4.5L19 7"/>');
const UNREAD = svg('<circle cx="12" cy="12" r="4"/>');
const REMOVE = svg('<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>');
const CHEVRON = svg('<path d="m9 6 6 6-6 6"/>');
const githubLink = url => /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/(?:pull|actions|commit)\//.test(url);
const valid = item => typeof item?.title === 'string' && typeof item.message === 'string'
  && (item.detail === undefined || typeof item.detail === 'string')
  && (item.design === undefined || (item.design?.post ? validPost(item.design) : validDesign(item.design)))
  && typeof item.url === 'string' && (item.url.startsWith('#') || githubLink(item.url));
// A file Orc.app saved into Downloads, kept beside the alerts.
const savedFile = item => item?.kind === 'download' && typeof item.name === 'string'
  && typeof item.path === 'string' && item.path.startsWith('/');

export function notificationAge(ts) {
  const minutes = Math.max(0, Math.floor((Date.now() / 1000 - Number(ts)) / 60));
  if (minutes < 1) return 'Now';
  return minutes < 60 ? minutes + 'm' : minutes < 1440 ? Math.floor(minutes / 60) + 'h' : Math.floor(minutes / 1440) + 'd';
}

// Orc keeps the history and the marks. The linked computers and plugins
// supply their own rows; their contents never go into this computer's list.
let alerts = [], marks = {}, revision = -1;
const feeds = new Map();
// GitHub watchers share an event id. Run and plugin ids belong to their computer.
const shared = id => /^github-[a-f0-9]{64}$/.test(id);
const identity = item => shared(item.id) ? item.id : item.key;
function linkedItems() {
  const seen = new Set(alerts.map(identity));
  return [...feeds.values()].flatMap(feed => feed.items.filter(item => {
    const key = identity(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return marks[item.key] !== 'remove';
  }));
}

// A live delivery can beat the inbox read, and a peer can replay an older
// snapshot after reconnecting. Remember arrivals separately from visible cards.
const arrivals = new Set();
function firstArrival(item) {
  const key = identity(item);
  if (arrivals.has(key)) return false;
  arrivals.add(key);
  if (arrivals.size > 1000) arrivals.delete(arrivals.values().next().value);
  return true;
}
const unread = item => !marks[item.key];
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
  if (unread(item)) sync({ action: 'read', keys: [item.key] });
  if (githubLink(item.url)) window.open(item.url, '_blank', 'noopener,noreferrer');
  else if (item.feed && !item.feed.owner.current) openLaptop(item.feed.owner.id, item.url, {});
  else location.hash = item.url;
}

// The buttons of an alert somebody laid out, that are doing what they say now.
const waiting = new Map();

// Its parts as buttons and lines. `redraw` shows a button waiting, and
// `done` closes the pop-up it was pressed in.
function laidOut(item, redraw, done = () => {}) {
  const { parts } = item.design, busy = waiting.get(item.key) || {};
  return parts.map((part, at) => part.type !== 'button' ? part : {
    type: 'button', label: busy[at] || part.label, title: willDo(part), disabled: Object.values(busy).some(Boolean), dismiss: false,
    href: part.does === 'link' ? part.url : undefined,
    onClick: async () => {
      if (unread(item)) sync({ action: 'read', keys: [item.key] });
      // Its own address opens it: the button is a link.
      const over = part.does === 'link' && part.url.startsWith('https://') || await pressNotice(item, at, words => {
        if (words) waiting.set(item.key, { [at]: words });
        else waiting.delete(item.key);
        redraw();
        update();
      });
      if (over) done();
    },
  });
}

function alertRow(item) {
  const tools = {
    key: item.key, ts: item.ts, unread: unread(item),
    setUnread: value => sync({ action: value ? 'unread' : 'read', keys: [item.key] }),
    remove: () => sync({ action: 'remove', keys: [item.key] }),
  };
  if (savedFile(item)) {
    return { ...tools, byline: downloadByline(item.size), title: item.name, action: 'Show in Finder',
      open: () => { closeInbox(); tools.setUnread(false); revealDownload(item.path); } };
  }
  // The first segment of a plugin route is not a run. For an artifact link,
  // only group it when the run is known. Identical ids on two Macs differ.
  const linked = connectedRunRoute(item.url);
  const hash = linked?.hash || item.url;
  const id = hash.startsWith('#') && plainRunId(hash);
  const owner = linked?.owner || item.feed?.owner.id || 'self';
  if (id && !pluginViewFamily(hash.slice(1)) && (!hash.includes('/') || runById(owner === 'self' ? id : linkedId(owner, id)))) {
    tools.run = `${owner}:${id}`;
    tools.computer = item.feed?.owner.name;
  }
  if (item.design) return { ...tools, title: item.title, parts: laidOut(item, () => {}), open: () => openAlert(item) };
  const label = item.feed ? item.feed.owner.name + ' · '
    : /^#(?:vaults|campaigns)\//.test(item.url) ? 'Vault · ' : '';
  return { ...tools, title: item.title, byline: label + item.message, message: item.message, detail: item.detail, open: () => openAlert(item) };
}

// What automations have ready to send, as the server has it: the same in every
// window, and here for as long as it waits.
let waits = [];

// One of those, with its own two buttons. It leaves the bell once it is answered.
function waitRow(item) {
  const words = askWords(item.post), doing = pressOn(item);
  const answer = async action => {
    if (pressOn(item)) return;
    const asked = answerPost(item, action);
    update();
    try {
      const done = await asked;
      waits = waits.filter(row => postKey(row) !== postKey(item));
      sayAnswered(item, action, done);
    } catch (error) { toast(error.message, { tone: 'error' }); }
    update();
  };
  const button = (action, label, more = {}) => ({ type: 'button', label, disabled: Boolean(doing), dismiss: false, onClick: () => answer(action), ...more });
  return { key: 'post:' + postKey(item), ts: Date.parse(item.at) / 1000, unread: true, title: words.title, byline: item.from,
    open: () => { closeInbox(); location.hash = `#automations/${item.rule}/${item.event}`; },
    parts: wordsNow(item).map(text => ({ type: 'text', text })).concat([
      button('send', doing === 'send' ? words.busy : words.button), button('skip', 'Skip', { title: 'Nothing is sent' })]) };
}

const allRows = () => [...waits.map(waitRow), ...alerts.map(alertRow), ...linkedItems().map(alertRow), ...(source?.items || [])].sort((a, b) => b.ts - a.ts);
// The key to focus on the next draw, when the focused button goes away.
let nextFocus = null;

// The newest alert fixes the group's position. Keep disclosure state through
// incoming alerts and mark changes, independently of what has been read.
const expanded = new Set();
function groupRows(items) {
  const groups = new Map();
  for (const row of items) {
    const key = row.run || row;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  for (const key of expanded) if ((groups.get(key)?.length || 0) < 2) expanded.delete(key);
  return [...groups.values()].map(rows => {
    const [latest] = rows;
    if (rows.length === 1) return latest;
    const { run, title, ts } = latest;
    const count = rows.filter(row => row.unread).length;
    const shown = expanded.has(run);
    return {
      key: 'run:' + run, title, ts, unread: count > 0, shown, count: rows.length,
      byline: shown ? [latest.computer, count && `${count} unread`].filter(Boolean).join(' · ') : latest.byline,
      children: shown ? rows.map(row => row.title === title && row.message
        ? { ...row, title: row.message, byline: '' } : row) : [],
      open() {
        if (shown) expanded.delete(run);
        else expanded.add(run);
        nextFocus = 'run:' + run;
        showInbox(false);
      },
    };
  });
}

function rowTools(row, key) {
  const read = row.unread ? ['read', 'Mark read', READ] : ['unread', 'Mark unread', UNREAD];
  return `<span class="st-tools">${row.setUnread ? `<button type="button" data-key="${key}:${read[0]}" data-tool="unread" aria-label="${read[1]}" title="${read[1]}">${read[2]}</button>` : ''}${
    row.remove ? `<button type="button" data-key="${key}:remove" data-tool="remove" aria-label="Remove" title="Remove">${REMOVE}</button>` : ''}</span>`;
}

function showInbox(keyboard = true) {
  loadStyle('/notification-inbox.css');
  const items = allRows();
  const active = inbox.contains(document.activeElement) ? document.activeElement.dataset.key : null;
  const parts = new Map([...inbox.querySelectorAll('.st-parts')].map(el => [el.dataset.parts, el]));
  const focused = nextFocus ?? active;
  nextFocus = null;
  const scroll = inbox.hidden ? 0 : inbox.scrollTop;
  const anyUnread = items.some(row => row.unread && row.setUnread);
  const visible = [];
  function drawRow(row) {
    visible.push(row);
    const key = esc(String(row.key ?? row.ts));
    const count = row.children ? `<span class="st-count">${row.count} alerts${CHEVRON}</span>` : '';
    const byline = [esc(row.byline || ''), count].filter(Boolean).join(' · ');
    return `<li class="${row.setUnread || row.remove ? 'st-has-tools' : ''}${row.parts ? ' st-laid' : ''}"><button class="st-item${row.unread ? ' st-unread' : ''}" data-key="${key}"${row.children ? ` aria-expanded="${row.shown}"` : ''}>
      ${row.unread ? '<span class="sr-only">Unread</span>' : ''}
      <span class="st-head"><span class="st-question">${esc(row.title)}</span>
      <time>${notificationAge(row.ts)}</time></span>
      ${byline ? `<span class="st-byline">${byline}</span>` : ''}${row.detail ? `<span class="st-detail">${esc(row.detail)}</span>` : ''}${row.action ? `<span class="st-action">${esc(row.action)}</span>` : ''}</button>${row.parts ? `<div class="st-parts toast-parts" data-parts="${key}"></div>` : ''}${row.children ? (row.shown ? `<ol>${row.children.map(drawRow).join('')}</ol>` : '') : rowTools(row, key)}</li>`;
  }
  inbox.hidden = false;
  bell.setAttribute('aria-expanded', 'true');
  inbox.innerHTML = `<header><h2>Notifications</h2><span class="st-links">${anyUnread ? '<button type="button" data-key="read-all">Mark all read</button>' : ''}${
    source ? `<button data-choice data-key="settings">${esc(source.action)}</button>` : ''}</span></header>
    ${source?.notice ? `<p role="status">${esc(source.notice)}</p>` : ''}
    <ol>${groupRows(items).map(drawRow).join('')}</ol>
    ${items.length || source?.notice ? '' : '<p>No notifications yet.</p>'}`;
  if (source) inbox.querySelector('[data-choice]').onclick = source.settings;
  const readAll = inbox.querySelector('[data-key="read-all"]');
  if (readAll) readAll.onclick = markAllRead;
  inbox.querySelectorAll('li').forEach((li, i) => {
    const row = visible[i];
    li.querySelector('.st-item').onclick = row.open;
    if (row.children) return;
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
  // A newer alert might already be on the server. Only mark what was here.
  const keys = [...alerts, ...linkedItems()].filter(unread).map(item => item.key);
  if (keys.length) sync({ action: 'read', keys });
  source?.markAllRead?.();
}

export let inboxUnread = false;

function update() {
  // Reporting a mirrored alert would light up the receiving laptop on every other one.
  const local = waits.length + alerts.filter(unread).length + (source?.items.filter(row => row.unread).length || 0);
  const count = local + linkedItems().filter(unread).length;
  if (inboxUnread !== !!local) {
    inboxUnread = !!local;
    document.dispatchEvent(new CustomEvent('orc:inbox-unread'));
  }
  bell.classList.toggle('st-new', !!count);
  bell.setAttribute('aria-label', 'Notifications' + (count ? ', ' + count + ' unread' : ''));
  if (!inbox.hidden && inbox.querySelector('ol')) showInbox(false);
}

// History is quiet. Only live delivery (below) may pop up a card or play a
// sound. A slow read, including the very first one, cannot undo a later write.
const adding = new Map();
async function sync(change) {
  if (window.ORC_INSTANCE?.remote) return;
  try {
    const url = window.ORC_LINK_VIEW ? '/api/link/notification-marks' : '/api/notifications';
    const response = await fetch(url, { cache: 'no-store', ...(change && {
      method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(change),
    }) });
    if (!response.ok) throw new Error();
    const state = await response.json();
    if (!Array.isArray(state.rows) || !Number.isFinite(state.revision) || state.revision <= revision) return;
    revision = state.revision;
    marks = state.marks;
    const previous = new Map(alerts.map(item => [item.id, item]));
    alerts = state.rows.filter(row => (valid(row) || savedFile(row)) && !row.design?.post && Number.isFinite(row.ts))
      .map(row => previous.get(row.id) || { ...row, key: 'self:' + row.id, design: row.design || adding.get(row.id) });
    for (const feed of feeds.values()) {
      for (const item of feed.items) if (marks[item.key] === 'remove') item.popup?.dismiss();
    }
    update();
  } catch {
    if (change) {
      nextFocus = null;
      toast('Couldn’t save notifications. Try again.', { tone: 'error' });
    }
  }
}

// Send a burst in arrival order, even when every timestamp is identical.
// A preview's buttons stay in the page that created them, never on disk.
const pending = [];
function add(item) {
  if (item.design) adding.set(item.id, item.design);
  pending.push(item);
  if (pending.length > 1) return;
  queueMicrotask(async () => {
    const items = pending.splice(0);
    await sync({ action: 'add', items: items.slice(-LIMIT) });
    for (const row of items) adding.delete(row.id);
  });
}

// The vault an alert is about is already in front of the user.
function pageOnScreen(url) {
  const page = url.match(/^#vaults\/[^/]+/)?.[0];
  return page === location.hash && document.visibilityState === 'visible';
}

// A `quiet` alert is for the bell alone: a pop-up with its buttons says it
// (review-prompts.js, run-prompts.js).
export function receiveNotification(event) {
  if (isOtherComputerWindow()) return;
  if (!valid(event)) return;
  const { title, message, url, detail, design } = event;
  // What is ready to send stays in the bell by itself (setWaiting), so this only pops it up.
  if (design?.post) { popUpPost(design); return; }
  const seen = pageOnScreen(url);
  const id = event.id || 'app-' + (event.clientId || newRequestId());
  const item = { id, key: 'self:' + id, title, message, url, detail, design, ts: event.ts || Date.now() / 1000 };
  if (!event.id) add(item);
  if (seen) sync({ action: 'read', keys: [item.key] });
  else if (event.revision > revision) sync();
  if (!firstArrival(item) || !unread(item) || seen || event.quiet || toastCovers(event)) return;
  // Its pop-up brings buttons that ask for a review, unless none can show here.
  if (event.ask && !document.dispatchEvent(new CustomEvent('orc:review-ask', { cancelable: true, detail: { ...event.ask, quote: detail } }))) return;
  if (design) { popUp(item); return; }
  alertPopup(item);
}

function alertPopup(item) {
  const { title, message, detail, url, feed } = item;
  const label = /^#(?:vaults|campaigns)\//.test(url) ? 'Open vault'
    : url.includes('/') ? 'Open' : 'Open run';
  return toast(feed ? feed.owner.name + ' · ' + title : title, {
    kind: 'notification', description: message, detail,
    openOnCard: !url.includes('/') && Boolean(plainRunId(url) || connectedRunRoute(url)),
    actions: [{ label, onClick: () => openAlert(item) }],
  });
}

// The first successful read fills the bell quietly. Later reads can bring a
// pop-up even when the owner showed a local prompt with its own buttons.
async function readFeed(feed) {
  const { id } = feed.owner;
  feed.busy = true;
  try {
    const snapshot = await readLinkedAlerts(id, feed.snapshot);
    if (feeds.get(id) !== feed || !Array.isArray(snapshot.rows) || snapshot.rows === feed.snapshot?.rows) return;
    const previous = new Map(feed.items.map(item => [item.id, item]));
    const items = new Map();
    for (const row of snapshot.rows.slice(0, LIMIT)) {
      if (!valid(row) || !Number.isFinite(row.ts) || typeof row.id !== 'string' || items.has(row.id)) continue;
      const { id, title, message, url, detail, ts } = row;
      // A switched window can only mark the host's own shared rows as self.
      const owner = shared(id) && !window.ORC_LINK_VIEW ? 'self' : feed.owner.id;
      const item = previous.get(id) || { id, title, message, url, detail, ts, feed,
        key: owner + ':' + id };
      items.set(id, item);
    }
    for (const old of feed.items) if (!items.has(old.id)) old.popup?.dismiss();
    feed.items = [...items.values()];
    for (const item of [...feed.items].reverse()) {
      if (previous.has(item.id) || !firstArrival(item) || !feed.snapshot || !unread(item)) continue;
      if (alerts.some(local => local.key === item.key)) continue;
      if (feed.owner.current && item.message === 'Merged') continue;
      item.popup = alertPopup(item);
    }
    feed.snapshot = snapshot;
    update();
  } catch { /* An asleep or older computer can miss a poll. */ }
  finally { feed.busy = false; }
}

export function refreshLinkedAlerts(computers) {
  // A switched window ignores live notifications. Read the viewed computer
  // here too, alongside the local machine and the other direct links.
  const targets = computers.filter(owner => owner.href && (!owner.current || window.ORC_LINK_VIEW));
  for (const [id, feed] of feeds) {
    if (targets.some(owner => owner.id === id)) continue;
    feeds.delete(id);
    for (const item of feed.items) item.popup?.dismiss();
    update();
  }
  for (const owner of targets) {
    let feed = feeds.get(owner.id);
    if (!feed) {
      feed = { owner, items: [] };
      feeds.set(owner.id, feed);
    }
    const renamed = owner.name !== feed.owner.name;
    feed.owner = owner;
    if (renamed) update();
    if (!owner.asleep && !feed.busy) readFeed(feed);
  }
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

// Orc.app says when a download lands; the bell keeps the saved ones. A window
// on another computer's Orc only shows the notice: this Mac's bell has the file.
export function receiveDownload(detail) {
  if (detail.state === 'saved' && !isOtherComputerWindow()) {
    const id = 'app-' + newRequestId();
    add({ id, key: 'self:' + id, kind: 'download', name: detail.name, path: detail.path,
      size: Number(detail.size) || 0, ts: Date.now() / 1000 });
  }
  if (detail.toast) showDownloadToast(detail);
}
onDownload(receiveDownload);

export const notificationInbox = {
  root, bell, inbox, surface, showInbox, closeInbox,
  setWaiting(items) {
    waits = items.filter(validPost);
    closeAnswered(waits);
    update();
  },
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

bell.addEventListener('pointerenter', () => loadStyle('/notification-inbox.css'), { once: true });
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
// A new alert must not cover Mark all read or a group's buttons. Follow
// the whole menu as it opens, grows, and shrinks back to just the bell.
const inboxMoved = overBrowser(() => floatRect(inbox, 10));
new ResizeObserver(([{ target }]) => {
  keepToastsClearOf(target, 'top');
  inboxMoved();
}).observe(root.querySelector('.st-menu'));
const observer = new MutationObserver(mount);
for (const view of [composer, header]) observer.observe(view, { childList: true, attributeFilter: ['hidden'] });
window.addEventListener('hashchange', () => {
  closeInbox();
  source?.dismiss();
});
onLiveEvent('notification-inbox', event => { if (event.revision > revision) sync(); });
onLiveEvent('state', ({ connected, resumed }) => { if (connected && !resumed) sync(); });
// Switched windows have no event stream. Catch up when the stream is down too.
const poll = () => { if (!document.hidden && !liveEventsConnected()) sync(); };
setInterval(poll, 10000);
document.addEventListener('visibilitychange', poll);
sync();
update();
mount();
