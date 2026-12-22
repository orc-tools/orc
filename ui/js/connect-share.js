import { esc } from './core.js';
import { extendPlanTools } from './app-plugins.js';
import { cloudAccountStatus } from './connect-status.js';
import { trackUsage } from './usage-tracking.js';

const INFO_SVG = '<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>';
const settingsHref = () => `#settings/account/${cloudAccountStatus()?.signedIn ? 'connect-phone' : 'connect'}`;

async function call(path, body) {
  const options = body === undefined ? { cache: 'no-store' }
    : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
  const response = await fetch(path, options);
  let data = {};
  try { data = await response.json(); } catch {}
  if (!response.ok) throw new Error(data.error || (response.status === 404 ? 'Enable public plan links in Account & devices.' : 'Sharing failed.'));
  return data;
}
const post = (action, body = {}) => call(`/api/connect/${action}`, body);

const DAY_MS = 86400000;
export function expiresIn(expiresAt, now = Date.now()) {
  const left = expiresAt * 1000 - now;
  if (!(left > 0)) return 'Expired';
  const days = Math.round(left / DAY_MS);
  if (days >= 1) return `Expires in ${days} day${days === 1 ? '' : 's'}`;
  const hours = Math.max(1, Math.round(left / 3600000));
  return `Expires in ${hours} hour${hours === 1 ? '' : 's'}`;
}

const shares = new Map();
const SHARE_TTL_MS = 30000;

// Sharing was turned on or off in Settings: a plan page kept open behind it
// drops what it showed, and the next one asks again.
function forgetShares() {
  shares.clear();
  document.querySelectorAll('[data-connect-share-card]').forEach(node => node.remove());
}

// The card at the foot of the steps panel. Messages are one plain line; only
// a live share, with its link and Stop sharing, gets a box.
function shareCard(runId, entry) {
  if (entry.error) {
    return { plain: true, html: `<p class="connect-share-error" role="alert">${esc(entry.error)}</p>` };
  }
  const state = entry.state || {};
  if (entry.offered && !state.available) {
    return { plain: true, html: `<p class="connect-share-off" role="status">${INFO_SVG}<span>Sharing by link is off. Turn it on in <a href="${settingsHref()}">settings</a>.${state.error ? ` ${esc(state.error)}` : ''}</span></p>` };
  }
  const share = state.share;
  if (!share) return null;
  return { plain: false, html: `<p class="connect-share-title"><span class="connect-share-dot" aria-hidden="true"></span>Anyone with the link can read this plan</p>
    <p class="connect-share-note">A read-only copy of the plan as it is now, pictures included. Nothing else on this computer is reachable from it.</p>
    <div class="connect-share-link">
      <input class="connect-share-url" readonly value="${esc(share.url)}" aria-label="Share link" translate="no">
      <orc-copy-button variant="ghost" size="compact" value="${esc(share.url)}" data-track="Plan › Copy share link">Copy</orc-copy-button>
    </div>
    <p class="connect-share-foot"><span>${esc(expiresIn(share.expiresAt))} · this computer must be awake</span>
      <button type="button" class="connect-share-stop" data-connect-share-stop="${esc(runId)}">Stop sharing</button></p>` };
}

function paintShare(runId, actions, work) {
  work.querySelectorAll('[data-connect-share-card]').forEach(node => node.remove());
  const entry = shares.get(runId) || {};
  const menu = actions.querySelector('.plan-share-menu');
  let button = menu?.querySelector('[data-plan-export="connect"]');
  if (menu && !button) {
    button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('role', 'menuitem');
    button.dataset.planExport = 'connect';
    button.dataset.planExtension = 'connect';
    const notion = menu.querySelector('[data-plan-export="notion"]');
    if (notion) menu.insertBefore(button, notion);
    else menu.append(button);
  }
  if (button) {
    button.disabled = !!entry.busy;
    button.textContent = entry.state?.share ? 'Update public read-only copy' : 'Create public link for 7 days';
  }
  if (entry.refused) return;
  const shown = shareCard(runId, entry);
  if (!shown) return;
  const card = document.createElement('div');
  card.className = shown.plain ? 'connect-share-card connect-share-plain' : 'connect-share-card';
  card.dataset.planExtension = 'connect';
  card.dataset.connectShareCard = runId;
  card.innerHTML = shown.html;
  work.append(card);
}

function renderShare({ runId, layout, actions, work }) {
  if (layout !== 'page' || window.ORC_INSTANCE?.remote || window.ORC_LINK_VIEW) return;
  paintShare(runId, actions, work);
  const entry = shares.get(runId);
  if (entry?.busy || (entry?.at && Date.now() - entry.at < SHARE_TTL_MS)) return;
  const pending = { ...entry, at: Date.now() };
  shares.set(runId, pending);
  fetch(`/api/connect/share?run=${encodeURIComponent(runId)}`, { cache: 'no-store' })
    .then(async response => {
      const state = response.ok ? await response.json() : null;
      if (shares.get(runId) !== pending) return;
      if (response.status === 403 || response.status === 404) {
        shares.set(runId, { ...pending, refused: true });
        return;
      }
      if (state) shares.set(runId, { state, at: Date.now() });
    })
    .catch(() => {})
    .finally(() => { if (actions.isConnected && shares.has(runId)) paintShare(runId, actions, work); });
}

async function shareAction(runId, action, holder) {
  const layout = holder.closest('.plan-layout');
  const actions = layout?.querySelector('.plan-actions');
  const work = layout?.querySelector('.plan-work');
  const repaint = () => { if (actions?.isConnected && work) paintShare(runId, actions, work); };
  const pending = { ...shares.get(runId), busy: true, error: null, offered: true };
  shares.set(runId, pending);
  repaint();
  try {
    const state = await post(action, { runId });
    if (shares.get(runId) !== pending) return;
    shares.set(runId, { state, at: Date.now(), offered: true });
    if (action === 'share' && state.share) {
      try { await navigator.clipboard?.writeText(state.share.url); } catch {}
    }
  } catch (error) {
    // Ask again whether sharing is on, so a refusal for that reason shows the
    // way to turn it on rather than the backend's error text.
    let state = shares.get(runId)?.state;
    try { state = await call(`/api/connect/share?run=${encodeURIComponent(runId)}`); } catch {}
    if (shares.get(runId) !== pending) return;
    const off = state && !state.available;
    shares.set(runId, { state, offered: true, busy: false, error: off ? null : error.message, at: off ? Date.now() : 0 });
  }
  repaint();
  (work?.querySelector('[data-connect-share-card] .connect-share-url') || actions?.querySelector('orc-menu')?.shadowRoot?.querySelector('button'))?.focus();
}

function onShareLink(event) {
  const { runId } = event.detail;
  event.preventDefault();
  if (shares.get(runId)?.busy) return;
  trackUsage('connect.share', shares.get(runId)?.state?.share ? 'Plan › Share again' : 'Plan › Share');
  shareAction(runId, 'share', event.target);
}

function onPlanClick(event) {
  const stop = event.target.closest?.('[data-connect-share-stop]');
  if (stop) {
    trackUsage('connect.share', 'Plan › Stop sharing');
    shareAction(stop.dataset.connectShareStop, 'share-stop', stop);
  }
}


extendPlanTools('connect', renderShare);
document.addEventListener('orc:plan-share-link', onShareLink);
document.addEventListener('click', onPlanClick);
document.addEventListener('orc:cloud-account', event => {
  if (!event.detail?.features?.sharing) forgetShares();
});
