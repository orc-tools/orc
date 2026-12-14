import { esc, toast } from './core.js';

const BELL = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18.5 9a6.5 6.5 0 1 0-13 0c0 4.7-1.1 6-2.2 7.4a1 1 0 0 0 .8 1.6h15.8a1 1 0 0 0 .8-1.6c-1.1-1.4-2.2-2.7-2.2-7.4Z"/><path d="M9.8 21a3.1 3.1 0 0 0 4.4 0"/></svg>';
const LIMIT = 50;
const key = 'orcNotifications:' + (window.ORC_INSTANCE?.runsDir || '');
const githubLink = url => /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/(?:pull|actions|commit)\//.test(url);
const valid = item => typeof item?.title === 'string' && typeof item.message === 'string'
  && typeof item.url === 'string' && (item.url.startsWith('#') || githubLink(item.url));

function recentAlerts() {
  try {
    const rows = JSON.parse(sessionStorage.getItem(key) || '[]');
    return rows.filter(item => valid(item) && Number.isFinite(item.ts)).slice(0, LIMIT);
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

function alertRow(item) {
  const label = item.url.startsWith('#vaults/') ? 'Vault · ' : item.url.includes('/') ? '' : 'Run · ';
  return { byline: label + item.title, title: item.message, ts: item.ts, unread: item.unread,
    open: () => openAlert(item) };
}

function showInbox(keyboard = true) {
  const items = [...alerts.map(alertRow), ...(source?.items || [])].sort((a, b) => b.ts - a.ts);
  const focused = inbox.contains(document.activeElement) ? document.activeElement.dataset.key : null;
  const scroll = inbox.hidden ? 0 : inbox.scrollTop;
  inbox.hidden = false;
  bell.setAttribute('aria-expanded', 'true');
  inbox.innerHTML = `<header><h2>Notifications</h2>${source ? `<button data-choice data-key="settings">${esc(source.action)}</button>` : ''}</header>
    ${source?.notice ? `<p role="status">${esc(source.notice)}</p>` : ''}
    <ol>${items.map(row => `<li><button class="st-item${row.unread ? ' st-unread' : ''}" data-key="${esc(String(row.ts))}">
      <span class="st-byline"><span>${esc(row.byline)}</span>
      <time>${row.unread ? 'Unread · ' : ''}${notificationAge(row.ts)}</time></span>
      <span class="st-question">${esc(row.title)}</span></button></li>`).join('')}</ol>
    ${items.length || source?.notice ? '' : '<p>No notifications yet.</p>'}`;
  if (source) inbox.querySelector('[data-choice]').onclick = source.settings;
  inbox.querySelectorAll('.st-item').forEach((button, i) => { button.onclick = items[i].open; });
  const target = focused && [...inbox.querySelectorAll('button')].find(button => button.dataset.key === focused);
  inbox.scrollTop = scroll;
  if (keyboard || focused) (target || inbox.querySelector('button') || inbox).focus({ preventScroll: true });
}

function update() {
  const unread = alerts.filter(item => item.unread).length + (source?.items.filter(row => row.unread).length || 0);
  bell.classList.toggle('st-new', !!unread);
  bell.setAttribute('aria-label', 'Notifications' + (unread ? ', ' + unread + ' unread' : ''));
  if (!inbox.hidden && inbox.querySelector('ol')) showInbox(false);
}

function save() {
  try { sessionStorage.setItem(key, JSON.stringify(alerts)); } catch { /* Keep the in-memory list. */ }
  update();
}

export function receiveNotification(event) {
  if (!valid(event)) return;
  const { title, message, url } = event;
  const item = { title, message, url, ts: Date.now() / 1000, unread: true };
  alerts.unshift(item);
  alerts.length = Math.min(alerts.length, LIMIT);
  save();
  const label = url.startsWith('#vaults/') ? 'Open vault' : url.includes('/') ? 'Open' : 'Open run';
  toast(title, { kind: 'notification', description: message, actions: [{ label, onClick: () => openAlert(item) }] });
}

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
