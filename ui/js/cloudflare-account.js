// Settings → Account & devices. OAuth tokens stay on the host.
import { announce, esc, openSignIn, watchSignIn } from './core.js';
import { SITE_MARKS } from './agent-marks.js';

const POLL_MS = 1500;
const ROUTE = '/api/cloudflare';

// Every state is the same card: a header that names the state and holds its one
// action, then rows parted by hairlines, as DESIGN.md's control panel has them.
const STYLE = `<style>
  #cloudflare-card[data-lamp="on"] > .settings-fieldset { --cp-lamp: var(--cp-on); --cp-lamp-glow: color-mix(in srgb, var(--cp-on) 75%, transparent); }
  #cloudflare-card[data-lamp="idle"] > .settings-fieldset { --cp-lamp: var(--cp-idle); }
  .cf { --cf-line: 1px solid color-mix(in srgb, var(--cp-edge, var(--border)) 75%, transparent); min-width: 0; font-size: 13px; line-height: 1.5; color: var(--text); }
  :where(.cf) :is(p, h4, h5, ul, ol, dl, dd) { margin: 0; padding: 0; }
  :where(.cf) :is(ul, ol) { list-style: none; }
  .cf a { color: var(--accent-text); text-underline-offset: 2px; }
  .cf a:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; border-radius: 4px; }
  .cf code { font: 12px/1.5 var(--orc-font-mono); color: var(--heading); overflow-wrap: anywhere; }

  .cf-head { --tone: var(--muted-strong); --tone-text: var(--muted-strong); display: flex; align-items: center; gap: 14px; padding: 4px 0 18px; }
  .cf-head[data-tone="accent"] { --tone: var(--accent); --tone-text: var(--accent-text); }
  .cf-head[data-tone="green"] { --tone: var(--green); --tone-text: var(--green-text); }
  .cf-head[data-tone="yellow"] { --tone: var(--yellow); --tone-text: var(--yellow-text); }
  .cf-head[data-tone="red"] { --tone: var(--red); --tone-text: var(--red-text); }
  /* Cloudflare's own orange in both modes: a theme's text orange is brown in the light. */
  .cf-mark { position: relative; flex: none; display: grid; place-items: center; box-sizing: border-box; width: 40px; height: 40px; border: 1px solid var(--border); border-radius: 10px; background: var(--bg); color: #f6821f; }
  .cf-mark > svg { width: 26px; height: 26px; }
  /* The state sits on the logo's corner, cut out of it by a ring in the card's colour. */
  .cf-badge { position: absolute; right: -8px; bottom: -8px; display: grid; place-items: center; width: 17px; height: 17px; border-radius: 50%; background: var(--tone); color: var(--bg); box-shadow: 0 0 0 2px var(--cp-plate, var(--bg)); }
  .cf-badge svg { width: 11px; height: 11px; fill: none; stroke: currentColor; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
  .cf-badge:has(orc-status-dot) { background: var(--chip); }
  .cf-words { flex: 1 1 0; min-width: 0; }
  .cf-words h4 { font-size: 16px; font-weight: 600; line-height: 1.35; color: var(--heading); overflow-wrap: anywhere; text-wrap: balance; }
  .cf-words h4:focus { outline: none; }
  .cf-words p { margin-top: 2px; max-width: 62ch; color: var(--muted-strong); text-wrap: pretty; overflow-wrap: anywhere; }
  .cf-words p.cf-state { color: var(--tone-text); }
  .cf-tools { flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }

  .cf-form .cf-link, .cf-help .cf-link { margin-left: 6px; }
  .cf .settings-btn-inline { display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; min-height: 34px; padding: 6px 14px; font-size: 13px; line-height: 20px; white-space: nowrap; }
  .cf .cf-primary { border-color: var(--accent); background: var(--accent); color: var(--bg); }
  .cf .cf-primary:not(:disabled):hover { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 86%, var(--heading)); color: var(--bg); }
  .cf a.settings-btn-inline { color: var(--heading); }
  .cf .cf-quiet { border-color: transparent; background: none; color: var(--muted-strong); }
  .cf .settings-btn-inline:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }

  .cf-row { display: flex; align-items: center; justify-content: space-between; gap: 6px 24px; padding: 13px 0; border-top: var(--cf-line); }
  .cf-row > :first-child { min-width: 0; }
  .cf-row strong { display: block; font-weight: 600; color: var(--heading); overflow-wrap: anywhere; }
  .cf-row p { max-width: 68ch; color: var(--muted-strong); text-wrap: pretty; overflow-wrap: anywhere; }
  .cf-row p.cf-error { color: var(--red-text); }
  .cf-row > :is(.settings-btn-inline, .cf-how, orc-switch) { flex: none; }
  .cf-site a { text-decoration: none; }
  .cf-site a:hover { text-decoration: underline; }
  .cf-how { color: var(--muted-strong); }
  .cf orc-switch::part(control) { padding-inline: 0 48px; }
  .cf orc-switch::part(input), .cf orc-switch::part(track) { inset-inline: auto 0; }
  .cf-title { padding: 14px 0 8px; border-top: var(--cf-line); font-size: 13px; font-weight: 600; color: var(--heading); }
  .cf-title + ul > .cf-row:first-child { padding-top: 4px; border-top: 0; }
  .cf-foot { padding: 11px 0 13px; border-top: var(--cf-line); font-size: 12.5px; color: var(--muted-strong); }

  .cf-facts > div { display: grid; grid-template-columns: 220px minmax(0, 1fr); gap: 2px 24px; padding: 11px 0; border-top: var(--cf-line); }
  .cf-facts dt { font-weight: 600; color: var(--heading); }
  .cf-facts dd { max-width: 62ch; color: var(--muted-strong); text-wrap: pretty; }

  .cf-steps { counter-reset: cf-step; }
  .cf-steps > li { counter-increment: cf-step; display: grid; grid-template-columns: 24px minmax(0, 1fr) auto; align-items: center; gap: 10px 12px; padding: 14px 0 16px; border-top: var(--cf-line); }
  .cf-steps > li::before { content: counter(cf-step); box-sizing: border-box; width: 24px; height: 24px; border: 1px solid var(--cp-edge, var(--border)); border-radius: 50%; font: 600 12px/22px var(--orc-font-mono); text-align: center; color: var(--muted-strong); }
  .cf-steps strong { font-weight: 600; color: var(--heading); }
  .cf-form { grid-column: 2 / -1; display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 7px 20px; padding: 12px 14px; border-radius: 8px; background: var(--code); }
  .cf-form > div { display: contents; }
  .cf-form dt { color: var(--muted-strong); }
  .cf-form dd { color: var(--heading); }
  .cf-form li + li { margin-top: 2px; }
  .cf-client { grid-column: 2 / -1; display: flex; gap: 8px; }
  .cf-client .settings-field { flex: 1 1 0; min-width: 0; max-width: 420px; }
  .cf-client .settings-field input { width: 100%; box-sizing: border-box; min-height: 34px; }
  .cf-link { padding: 0; border: 0; border-radius: 4px; background: none; color: var(--accent-text); font: inherit; cursor: var(--orc-cursor-pointer, pointer); }
  .cf-link:hover { text-decoration: underline; text-underline-offset: 2px; }
  .cf-link:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
  .cf-end { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px 24px; }
  .cf-end orc-accordion { flex: 1 1 0; min-width: 0; }
  .cf-help { display: grid; gap: 8px; max-width: 72ch; }
  .cf-help > li { color: var(--muted-strong); text-wrap: pretty; }
  .cf-help strong { font-weight: 600; color: var(--heading); }
  orc-accordion .cf-help { padding: 10px 0 2px 16px; }
  .cf > .cf-help { padding-bottom: 16px; }
  [data-cf-note] { margin: 0; padding: 11px 0; border-top: 1px solid color-mix(in srgb, var(--cp-edge, var(--border)) 75%, transparent); font-size: 12.5px; }
  [data-cf-note]:empty { display: none; }

  @container settings (max-width: 560px) {
    /* Disconnect stays small beside the account; any other action gets the width. */
    .cf-head { align-items: flex-start; }
    .cf-head:not(:has([data-cf-action="disconnect"])) { flex-wrap: wrap; }
    .cf-head:not(:has([data-cf-action="disconnect"])) .cf-words { flex-basis: calc(100% - 54px); }
    .cf-head:not(:has([data-cf-action="disconnect"])) .cf-tools { flex: 1 0 100%; }
    .cf-head:not(:has([data-cf-action="disconnect"])) .cf-tools > * { flex: 1 1 0; }
    .cf-row { flex-direction: column; align-items: stretch; }
    .cf-row > .settings-btn-inline { margin-top: 6px; }
    .cf-facts > div, .cf-form { grid-template-columns: minmax(0, 1fr); }
    .cf-form { gap: 0; }
    .cf-form dd + dt, .cf-form > div + div dt { margin-top: 10px; }
    .cf-steps > li { grid-template-columns: 24px minmax(0, 1fr); }
    .cf-steps > li > a { grid-column: 2; }
    .cf-steps > li > :is(.cf-form, .cf-client) { grid-column: 1 / -1; }
  }
  @media (pointer: coarse) {
    .cf .settings-btn-inline { min-height: 44px; }
    .cf-client .settings-field input { min-height: 44px; }
    .cf-link { min-height: 44px; }
  }
</style>`;

const CLIENTS = 'https://dash.cloudflare.com/?to=/:account/oauth-clients';
const OUT = 'target="_blank" rel="noopener noreferrer"';
// A sign-in Cloudflare will not renew, with every other permission in place.
const cannotRenew = status => status.missing?.length === 1 && status.missing[0] === 'offline_access';

const badge = paths => `<svg viewBox="0 0 24 24">${paths}</svg>`;
const BADGES = {
  done: badge('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
  alert: badge('<path d="M12 4.5v9M12 19v.1"/>'),
  busy: '<orc-status-dot pulse></orc-status-dot>',
};

const button = (action, label, { kind = '', value = '' } = {}) =>
  `<button type="button" class="settings-btn-inline${kind ? ` cf-${kind}` : ''}" data-cf-action="${action}"${value ? ` data-value="${esc(value)}"` : ''}>${esc(label)}</button>`;
const row = (title, text, action = '', error = false) =>
  `<div class="cf-row"><div><strong>${esc(title)}</strong><p${error ? ' class="cf-error" role="alert"' : ''}>${text}</p></div>${action}</div>`;
const copyUrl = status => `<code translate="no">${esc(status.redirectUri)}</code> <button type="button" class="cf-link" data-cf-action="copy" data-value="${esc(status.redirectUri)}" aria-label="Copy the redirect URL">Copy</button>`;

// Cloudflare's own page can fail without ever telling Orc, so this says what
// to look at there.
const helpHtml = status => !status.customClient ? `<p class="cf-help">Check that you’re signed in to the right Cloudflare account in your browser, then try again.</p>` : `<ul class="cf-help">
    <li><strong>Check who is signed in.</strong> A new OAuth client only works for members of the Cloudflare account that made it. If your browser is signed in to Cloudflare as someone else, switch there first.</li>
    <li><strong>Check the client.</strong> In <a href="${CLIENTS}" ${OUT}>OAuth clients ↗</a>, its redirect URL must be exactly ${copyUrl(status)}</li>
  </ul>`;

const PROMISES = `<dl class="cf-facts">
    <div><dt>Shows each deploy in Chat</dt><dd>From the merge until the site is live, with the build log when one fails.</dd></div>
    <div><dt>Deploys when you say so</dt><dd>When you ask in Chat, or after each merge for a site you switch on. Every switch starts off.</dd></div>
    <div><dt>Keeps the sign-in here</dt><dd>It stays on this computer. Agents can ask Orc to deploy, and never see a token.</dd></div>
  </dl>`;

const setupHtml = status => `<ol class="cf-steps">
    <li><strong>Create an OAuth client with these settings</strong><a class="settings-btn-inline" href="${CLIENTS}" ${OUT}>Open OAuth clients ↗</a>
      <dl class="cf-form">
        <div><dt>Response type</dt><dd>Code</dd></div>
        <div><dt>Grant types</dt><dd>Authorization Code and Refresh Token</dd></div>
        <div><dt>Token authentication</dt><dd>None (PKCE)</dd></div>
        <div><dt>Redirect URL</dt><dd>${copyUrl(status)}</dd></div>
        <div><dt>Permissions</dt><dd><ul><li>Account Settings: Read</li><li>Workers: Metadata Read and Edit</li><li>Workers CI: Read and Edit</li><li>Workers Routes: Edit</li><li>Zone: Read</li></ul></dd></div>
      </dl></li>
    <li><strong>Paste its client ID</strong>
      <div class="cf-client"><label class="settings-field"><input type="text" name="cf-client-id" aria-label="Client ID" autocomplete="off" spellcheck="false"></label>${button('save-client', 'Save', { kind: 'primary' })}</div></li>
  </ol>`;

function siteHtml(site) {
  const live = site.liveUrl && site.host ? `<a href="${esc(site.liveUrl)}" ${OUT}>${esc(site.host)} ↗</a>` : '';
  const how = site.canDeploy === false
    ? `<span class="cf-how">${esc(site.owner || 'Tracking only')}</span>`
    : site.builds
    ? `<span class="cf-how">Cloudflare deploys each push to ${esc(site.branch || 'its branches')}</span>`
    : `<orc-switch data-cf-deploy="${esc(site.repo)}" label="Deploy after merge" aria-label="${esc(`Deploy ${site.name} after merge`)}"${site.deployAfterMerge ? ' checked' : ''}></orc-switch>`;
  return `<li class="cf-row"><div class="cf-site"><strong translate="no">${esc(site.name)}</strong>${live}</div>${how}</li>`;
}

function connectedState(status) {
  const leave = button('disconnect', 'Disconnect');
  const again = button('connect', 'Connect again', { kind: 'primary' });
  const parts = [];
  if (cannotRenew(status)) {
    parts.push(row('This sign-in can’t renew', status.customClient ? `In <a href="${CLIENTS}" ${OUT}>OAuth clients ↗</a>, turn on your client’s Refresh Token grant type, then connect again to stay signed in.` : 'Connect again and allow Orc to stay signed in.', again));
  } else if (status.missing.length) {
    parts.push(row('Some deploys will fail', 'Cloudflare left out part of what Orc asked for. Connect again and allow every permission.', again));
  }
  if (status.notice) parts.push(row('Cloudflare sign-in didn’t finish', esc(status.notice), '', true));
  if (status.error) parts.push(row('Couldn’t read your sites', esc(status.error), button('refresh', 'Try again'), true));
  if (!status.account) {
    if (status.accounts.length > 1) {
      return { tone: 'accent', title: 'Choose an account', text: 'You let Orc in to more than one. Pick the one your sites are in.', tools: leave,
        body: `${parts.join('')}<ul aria-label="Accounts">${status.accounts.map(item => `<li class="cf-row"><strong translate="no">${esc(item.name)}</strong><button type="button" class="settings-btn-inline" data-cf-action="choose-account" data-value="${esc(item.id)}" aria-label="${esc(`Use ${item.name}`)}">Use this account</button></li>`).join('')}</ul>` };
    }
    return status.error
      ? { tone: 'yellow', badge: 'alert', title: 'Signed in to Cloudflare', text: 'Orc has not read your account yet.', tools: leave, body: parts.join('') }
      : { tone: 'accent', badge: 'busy', title: 'Reading your account…', text: 'Looking for sites that match your Orc projects.', tools: leave, body: parts.join('') };
  }
  if (status.sites.length) {
    parts.push(`<h5 class="cf-title">Sites</h5><ul aria-label="Sites">${status.sites.map(siteHtml).join('')}</ul>`);
    if (status.others) parts.push(`<p class="cf-foot">${status.others === 1 ? '1 other site in this account has' : `${status.others} other sites in this account have`} no project in Orc.</p>`);
  } else if (status.scanning) {
    parts.push(row('Looking for your sites…', 'Orc matches them to your projects.'));
  } else if (!status.error) {
    parts.push(row('No matching sites yet', 'A project matches by the name in its Wrangler configuration, or by the GitHub repository Cloudflare builds.', button('refresh', 'Look again')));
  }
  const limited = status.missing.length > 0;
  return { tone: limited ? 'yellow' : 'green', badge: limited ? 'alert' : 'done', title: status.account.name, own: true, state: true,
    text: cannotRenew(status) ? 'Connected for up to an hour' : limited ? 'Needs more access' : 'Connected', tools: leave, body: parts.join('') };
}

function disconnectedState(status) {
  if (status.paused) {
    return { tone: 'muted', title: 'Cloudflare is paused',
      text: 'Resuming restores your saved account and any sites set to deploy after a merge.',
      tools: button('resume', 'Resume Cloudflare', { kind: 'primary' }) + button('disconnect', 'Disconnect') };
  }
  if (!status.clientReady && !status.editing) {
    return { tone: 'muted', title: 'Cloudflare sign-in is unavailable',
      text: 'This build of Orc has no registered Cloudflare app. You can still use your own OAuth client.',
      tools: button('change-client', 'Use your own client') };
  }
  if (status.editing) {
    return { tone: status.notice ? 'red' : 'accent', badge: status.notice ? 'alert' : '', title: 'Set up a Cloudflare client',
      text: status.notice ? esc(status.notice) : 'You do this once. Cloudflare lets an app in through an OAuth client, so make one in your account and give Orc its ID.',
      alert: Boolean(status.notice), tools: button('keep-client', 'Cancel'), body: setupHtml(status) };
  }
  if (!status.portReady) {
    return { tone: 'yellow', badge: 'alert', title: `Open Orc on port ${status.orcPort} to connect`,
      text: `Cloudflare signs in only to Orc on that port, and this one is on ${Number(status.port)}.`, body: PROMISES };
  }
  if (status.waiting) {
    return { tone: 'accent', badge: 'busy', title: 'Finish in your browser', text: 'Allow Orc on Cloudflare’s page. This card updates when you’re done.',
      tools: `${button('stop-waiting', 'Cancel', { kind: 'quiet' })}${button('connect', 'Open again')}`,
      body: `<h5 class="cf-title">Cloudflare shows an error or a 404?</h5>${helpHtml(status)}` };
  }
  const change = status.customClient ? '<button type="button" class="cf-link" data-cf-action="change-client">Change client ID</button>' : '';
  if (status.notice) {
    return { tone: 'red', badge: 'alert', title: 'Cloudflare isn’t connected', text: esc(status.notice), alert: true,
      tools: button('connect', 'Try again', { kind: 'primary' }), body: `<h5 class="cf-title">Still not working?</h5>${helpHtml(status)}<div class="cf-foot">${change}</div>` };
  }
  return { tone: 'accent', title: 'Connect your Cloudflare account', text: 'Follow builds in Chat and choose which sites deploy after a merge.',
    tools: button('connect', 'Connect Cloudflare', { kind: 'primary' }),
    body: !status.customClient ? '' : `${PROMISES}<div class="cf-foot cf-end"><orc-accordion label="Cloudflare showed an error or a 404?">${helpHtml(status)}</orc-accordion>${change}</div>` };
}

function stateOf(status) {
  if (!status) return { tone: 'muted', badge: 'busy', title: 'Checking Cloudflare…' };
  if (status.remote) return { tone: 'muted', title: 'Local access only', text: 'Connect and manage Cloudflare on the computer running Orc.' };
  if (status.failed) return { tone: 'red', badge: 'alert', title: 'Couldn’t check Cloudflare', text: 'Orc did not answer. It may be restarting.', tools: button('reload', 'Try again') };
  return status.signedIn ? connectedState(status) : disconnectedState(status);
}

export function cardHtml(status) {
  const { tone, badge: mark, title, own, text, state, alert, tools, body } = stateOf(status);
  return `<div class="cf">
    <div class="cf-head" data-tone="${tone}">
      <span class="cf-mark" aria-hidden="true">${SITE_MARKS.cloudflare[1]}${mark ? `<span class="cf-badge">${BADGES[mark]}</span>` : ''}</span>
      <div class="cf-words"><h4 tabindex="-1"${own ? ' translate="no"' : ''}>${esc(title)}</h4>${text ? `<p${state ? ' class="cf-state"' : ''}${alert ? ' role="alert"' : ''}>${text}</p>` : ''}</div>
      ${tools ? `<div class="cf-tools">${tools}</div>` : ''}
    </div>
    ${body || ''}
  </div>`;
}

// The last answer, drawn at once when Settings opens again.
let known = null;

export function mountCloudflare(card, signal) {
  card.innerHTML = `${STYLE}<fieldset class="settings-fieldset">
    <legend class="settings-label">Cloudflare</legend>
    <div data-cf-card></div>
    <p class="settings-note" data-cf-note role="status" aria-live="polite"></p>
  </fieldset>`;
  const host = card.querySelector('[data-cf-card]');
  const note = card.querySelector('[data-cf-note]');
  let status = known;
  let waiting = false;
  // Each press of Connect starts a wait of its own, and ends the last one's.
  let wait = 0;
  let editing = false;
  let before = null;
  let edits = 0;
  let painted = '';
  let timer = 0;
  signal.addEventListener('abort', () => clearTimeout(timer), { once: true });

  const say = (text, error = false) => {
    note.classList.toggle('error', error);
    note.textContent = text;
    if (text) announce(text);
  };
  // Drawing only what changed keeps a half-typed client ID and the focus.
  const paint = (force = false) => {
    card.dataset.lamp = status?.account ? 'on' : 'idle';
    const html = cardHtml(status && !status.signedIn && !status.remote && !status.failed ? { ...status, waiting, editing } : status);
    if (html === painted && !force) return;
    const focused = host.contains(document.activeElement) ? document.activeElement : null;
    const key = focused?.dataset.cfDeploy !== undefined ? `[data-cf-deploy="${CSS.escape(focused.dataset.cfDeploy)}"]`
      : focused?.dataset.cfAction ? `[data-cf-action="${focused.dataset.cfAction}"]` : '';
    painted = html;
    host.innerHTML = html;
    if (key) host.querySelector(key)?.focus({ preventScroll: true });
  };
  // Connecting again starts signed in, so only a newer sign-in ends the wait.
  const landed = next => Boolean(next.signedIn && (!before?.signedIn || next.signedInAt !== before.signedInAt));
  const show = next => {
    status = next;
    if (!next.failed) known = next;
    if (landed(status)) waiting = false;
    paint();
    clearTimeout(timer);
    if (status.scanning && !signal.aborted) timer = setTimeout(load, POLL_MS);
  };
  async function load() {
    const asOf = edits;
    let next;
    try {
      const response = await fetch(ROUTE, { cache: 'no-store' });
      next = response.status === 403 ? { remote: true } : response.ok ? await response.json() : { failed: true };
    } catch {
      next = { failed: true };
    }
    // An answer from before the last change would undo it on screen.
    if (asOf !== edits && status) next = status;
    // One failed read keeps the last answer on screen.
    if (next.failed && known) next = known;
    if (!signal.aborted) show(next);
    return next;
  }
  async function act(action, extra = {}) {
    edits += 1;
    const response = await fetch(ROUTE, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...extra }),
    }).finally(() => { edits += 1; });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Cloudflare did not answer. Try again.');
    return data;
  }
  const connect = async () => {
    const data = await act('connect');
    before = data;
    waiting = openSignIn(data.signInUrl);
    const mine = ++wait;
    show(data);
    if (!waiting) return;
    // Signed out, the card itself says to finish in the browser.
    if (data.signedIn) say('Finish in your browser. This card updates when Cloudflare lets Orc in.');
    else announce('Finish in your browser. This card updates when Cloudflare lets Orc in.');
    watchSignIn(async () => {
      const next = await load();
      if (mine !== wait) return true;
      const connected = landed(next);
      if (!connected && !next.notice) return false;
      waiting = false;
      // Both signed-in and signed-out cards render status.notice directly.
      say(connected && !next.notice ? 'Cloudflare is connected.' : '', false);
      paint();
      return true;
    }, () => !signal.aborted && waiting && mine === wait);
  };

  card.addEventListener('click', async event => {
    const pressed = event.target.closest('[data-cf-action]');
    if (!pressed || pressed.disabled) return;
    const { cfAction: action, value } = pressed.dataset;
    pressed.disabled = true;
    say('');
    try {
      if (action === 'connect') await connect();
      else if (action === 'reload') await load();
      else if (action === 'stop-waiting') { waiting = false; paint(); }
      else if (action === 'change-client' || action === 'keep-client') {
        editing = action === 'change-client';
        paint();
        if (editing) host.querySelector('[name="cf-client-id"]').focus();
      } else if (action === 'copy') {
        await navigator.clipboard.writeText(value).catch(() => { throw new Error('Select the redirect URL and copy it.'); });
        say('Redirect URL copied.');
      } else if (action === 'choose-account') show(await act(action, { account: value }));
      else if (action === 'refresh' || action === 'resume') show(await act(action));
      else if (action === 'save-client') {
        const data = await act(action, { clientId: host.querySelector('[name="cf-client-id"]').value });
        editing = false;
        show(data);
      } else {
        const data = await act(action);
        show(data);
        say(data.warning || 'Cloudflare is disconnected. Saved project commands are unchanged.', Boolean(data.warning));
      }
    } catch (error) {
      say(error.message, true);
    } finally {
      if (pressed.isConnected) pressed.disabled = false;
      // Disabling a button drops its focus. Hand it to the same action in the
      // new state, or to that state's name.
      else if (document.activeElement === document.body) {
        (host.querySelector(`[data-cf-action="${action}"]`) || host.querySelector('h4')).focus({ preventScroll: true });
      }
    }
  }, { signal });
  card.addEventListener('change', async event => {
    const toggle = event.target.closest('[data-cf-deploy]');
    if (!toggle) return;
    event.stopPropagation();
    const on = Boolean(toggle.checked);
    const site = status.sites.find(row => row.repo === toggle.dataset.cfDeploy);
    try {
      show(await act('deploy-after-merge', { repo: toggle.dataset.cfDeploy, on }));
      say(on ? `Orc deploys ${site.name} after each merge.` : `Merges no longer deploy ${site.name}.`);
    } catch (error) {
      say(error.message, true);
      paint(true);
    }
  }, { signal });
  // Settings wraps this card in its own form, so Enter saves the client ID here.
  card.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || !event.target.matches('[name="cf-client-id"]')) return;
    event.preventDefault();
    host.querySelector('[data-cf-action="save-client"]').click();
  }, { signal });
  paint();
  load();
}
