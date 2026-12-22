import { announce, esc, openSignIn, toast, watchSignIn } from './core.js';
import { ConnectSurface, PRESS_AFTER_MS, clockText, connectList, connectRow, connectState, timeText } from './connect-controls.js';
import { cloudAccountStatus, connectApi, connectOwner, loadCloud, publishCloud } from './connect-status.js';
import { githubActivitySettings } from './integrations.js';
import { personaImgHtml } from './persona.js';
import { quietNow } from './quiet.js';

export function githubSettingsHtml(config) {
  return `<div class="settings-card" id="github-card" data-settings-anchor="github" data-section-icon="github">
    <fieldset class="settings-fieldset">
      <legend class="settings-label">GitHub</legend>
      <div class="settings-row">
        <div class="settings-row-text">
          <h3 class="settings-row-label" data-cli-title>GitHub CLI</h3>
          <p class="settings-hint">Orc uses this login for repositories, pull requests and checks.</p>
        </div>
        <div class="settings-row-control">
          <div class="integration-body" data-integration-body="github"></div>
          <p class="settings-note" data-integrations-status role="status">Checking GitHub CLI…</p>
        </div>
      </div>
      <div class="settings-block integration-body" data-github-alerts></div>
      <div class="settings-block">${githubActivitySettings(config)}</div>
    </fieldset>
  </div>`;
}

const DEVICE_PARTS = [
  // key, legend, anchor, icon
  ['phone', 'Computers & phones', 'connect-phone', 'phone'],
  ['sync', 'Settings sync', 'connect-sync', 'sync'],
];
const partHtml = key => key === 'account'
  ? '<div class="connect-part" data-part="account"><p class="settings-hint connect-loading">Checking Orc Connect…</p></div><section class="connect-group" data-join hidden></section>'
  : `<div class="connect-part" data-part="${key}"></div>`;

export const connectHtml = () => `<div class="connect-body" data-connect>${partHtml('account')}</div>`;

const cardHtml = (id, key, legend, anchor, icon, attrs = '') => `<div class="settings-card" id="${id}" data-settings-anchor="${anchor}" data-section-icon="${icon}" data-connect${attrs}>
    <fieldset class="settings-fieldset"><legend class="settings-label">${esc(legend)}</legend><div class="connect-body">${partHtml(key)}</div></fieldset></div>`;

// Settings opens on the account card. What it connects sits with the other devices.
export const connectSettingsHtml = () => cardHtml('connect-card', 'account', 'Orc Connect', 'connect', 'connect');
export const devicesSettingsHtml = () => DEVICE_PARTS.map(([key, ...card]) => cardHtml(`connect-${key}-card`, key, ...card, ' hidden')).join('');

const linkHint = 'Paired phones can open all your connected computers. Those computers can open each other on the same network.';
const usageNotice = 'By signing in, you agree to share anonymous usage data with Orc.';

// One device in the picture. It shows Orc's face once it is connected, and a
// dashed outline until then. `linked` draws its line to this computer in green.
function deviceHtml(kind, { name, state, joined = false, linked = false, dim = false }) {
  return `<li class="connect-device" data-kind="${kind}"${joined ? ' data-joined' : ''}${linked ? ' data-linked' : ''}${dim ? ' data-dim' : ''}>
      <div class="connect-shape" aria-hidden="true"><span class="connect-screen">${joined ? personaImgHtml('gary', kind === 'here' ? 44 : 26) : ''}</span></div>
      <div class="connect-device-text"><strong title="${esc(name)}">${esc(name)}</strong>${state}</div>
    </li>`;
}

// This computer between the phones and the other computers it can reach.
function devicesPicture({ signedIn, remote, online, hostName, devices = [], peers = [] }) {
  const on = Boolean(signedIn && remote);
  const phones = on ? devices : [];
  const others = on ? peers : [];
  const awake = others.filter(peer => peer.online).length;
  const caption = text => `<span>${text}</span>`;
  const reach = up => connectState(up ? 'Online' : 'Offline', up ? 'on' : '');
  const here = on ? reach(online) : hostName ? caption(signedIn ? 'Not connected' : 'This computer') : '';
  const phone = phones.length
    ? { name: phones.length > 1 ? `${phones.length} phones` : phones[0].name, state: caption('Approved'), joined: true, linked: online }
    : { name: 'Your phone', state: caption('From anywhere') };
  let other = { name: 'Other computer', state: caption('Same network') };
  if (others.length) {
    other = {
      name: others.length > 1 ? `${others.length} computers` : others[0].name,
      state: others.length > 1 ? connectState(`${awake} of ${others.length} online`, awake ? 'on' : '') : reach(awake),
      joined: true, linked: online && awake > 0, dim: !awake,
    };
  } else if (on && !online) {
    // The service lists them, so nothing is known about them while this computer is offline.
    other = { name: 'Other computers', state: caption('Unknown while offline') };
  }
  return `<ul class="connect-picture" role="list" aria-label="Your devices">
      ${deviceHtml('phone', phone)}
      ${deviceHtml('here', { name: hostName || 'This computer', state: here, joined: true, dim: on && !online })}
      ${deviceHtml('other', other)}
    </ul>`;
}

function accountHtml(ui, s, welcome) {
  if (s.hostOnly) return '<p class="settings-hint">Manage Orc Connect on this machine.</p>';
  if (s.unavailable) return `<p class="settings-hint">${esc(s.error)}</p>${ui.button('refresh', 'Retry')}${ui.note('account')}`;
  if (!s.signedIn) {
    const signIn = ui.button(welcome ? 'join' : 'sign-in', 'Sign in to Orc Connect', { primary: !welcome }) + ui.note('account');
    if (welcome) return signIn;
    return `<div class="connect-intro">
        <div class="connect-words">
          <h3>Open Orc from your phone and your other computers</h3>
          <p class="settings-hint">Sign in with the same account on each one. Orc works here without an account.</p>
          ${signIn}
        </div>
        <details data-invitation>
          <summary>Need an invitation?</summary>
          <div class="connect-part" data-options aria-live="polite"></div>
        </details>
        ${devicesPicture(s)}
      </div>
      <p class="settings-hint connect-foot">${usageNotice}</p>`;
  }
  if (welcome) {
    return `<p tabindex="-1">Signed in as ${esc(s.login)}${s.hostName ? ' on ' + esc(s.hostName) : ''}</p>
      <a href="#settings/account/connect">Manage account and devices</a>`;
  }
  const rows = [connectRow({
    name: s.login, state: connectState('Signed in', 'on'), facts: ['Signing out unlinks these devices.'],
    actions: ui.button('sign-out', 'Sign out', { busy: 'Signing out…' }),
  })];
  if (s.owner) rows.push(connectRow({
    name: 'Connect Admin', facts: ['You run this service. Manage its people, invitations and access rules.'],
    actions: '<a class="settings-btn-inline" href="#settings/connect-admin" aria-label="Open Connect Admin">Open</a>',
  }));
  return `<div class="connect-intro">
      <div class="connect-words">
        <h3 tabindex="-1">Your devices</h3>
        <p class="settings-hint">${linkHint} <a href="#settings/account/linked-laptops">Linked laptops</a></p>
        <a class="settings-btn-inline" href="#settings/account/connect-phone">${s.remote ? 'Manage devices' : 'Connect this computer'}</a>
      </div>
      ${devicesPicture(s)}
    </div>
    ${connectList(rows)}${ui.note('account')}${s.error && !s.remote ? `<p class="settings-note error">${esc(s.error)}</p>` : ''}`;
}

const FEATURES = {
  previews: ['Localhost previews', 'Open the apps your runs start on this machine. On unless you turn it off.'],
  notifications: ['Phone notifications', 'Send alerts to the iPhone app.'],
  mcp: ['Private MCP', 'Let MCP clients you authorize reach Orc.'],
  sharing: ['Public read-only plan links', 'Share a plan by a link anyone can open.'],
};

// A request can push its buttons under a click that was meant for something else.
const requestShown = new Map();
const justShown = id => Date.now() - (requestShown.get(id) ?? Date.now()) < PRESS_AFTER_MS;

function pairingRow(ui, row) {
  if (!requestShown.has(row.id)) {
    requestShown.set(row.id, Date.now());
    setTimeout(() => ui.repaint(), PRESS_AFTER_MS);
  }
  const locked = justShown(row.id);
  if (row.expiresAt * 1000 <= Date.now()) {
    return connectRow({ name: row.name, state: connectState('Expired'), facts: ['Start again on the phone.'] });
  }
  return connectRow({
    name: row.name, state: connectState('Wants to connect', 'wait'), facts: [`Expires at ${clockText(row.expiresAt)}`],
    extra: `<strong class="connect-number">${esc(String(row.code))}</strong>`,
    actions: ui.button('approve', 'Approve', { id: row.id, name: row.name, busy: 'Approving…', primary: true, locked })
      + ui.button('deny', 'Deny', { id: row.id, name: row.name, busy: 'Denying…', locked }),
  });
}

function computerControls(ui, s, invite, needsCode) {
  if (!s.remote) {
    const connect = ui.button('confirm-computer', needsCode ? 'Connect with code' : 'Connect this computer', { primary: true, busy: 'Connecting…' });
    if (!needsCode) return `<p class="settings-hint">Open Orc on this computer from your phone. Orc downloads and verifies Cloudflare’s connector.</p>
      ${connect}${ui.note('remote')}`;
    return `<p class="settings-hint">On a connected computer, choose Add computer in Account &amp; devices. Enter its code here.</p>
      <div class="connect-line"><input type="text" data-computer-code aria-label="Computer code" placeholder="Computer code" maxlength="12" autocomplete="off" spellcheck="false">
      ${connect}</div>${ui.note('remote')}`;
  }
  const show = invite && invite.expiresAt * 1000 > Date.now() && invite.user === s.userId;
  const code = show ? `<div class="connect-line"><strong class="connect-number" translate="no">${esc(invite.code)}</strong>
    ${ui.button('cancel-code', 'Revoke code', { busy: 'Revoking…' })}</div>
    <p class="settings-hint">On the other computer, choose Connect this computer in Account &amp; devices. Enter this code once before ${clockText(invite.expiresAt)}.</p>`
    : ui.button('computer-code', 'Add computer', { busy: 'Getting code…' });
  return code + ui.note('remote');
}

function phoneHtml(ui, s, addPhone, invite, needsCode) {
  const { remote, phoneUrl, online, devices = [], pairings = [], peers = [], features = {} } = s;
  const access = computerControls(ui, s, invite, needsCode);
  if (!remote) return access;
  const phones = devices.map(row => connectRow({
    name: row.name, state: connectState('Approved', 'on'), facts: [`Since ${timeText(row.at)}`],
    actions: ui.button('revoke', 'Revoke', { id: row.id, name: row.name, busy: 'Revoking…' }),
  }));
  const macs = peers.map(row => connectRow({
    name: row.name, state: connectState(row.online ? 'Online' : 'Offline', row.online ? 'on' : ''),
    actions: ui.button('remove-computer', 'Remove', { id: row.id, name: row.name, busy: 'Removing…' }),
  }));
  return `${access}
    <div class="connect-line">${connectState(online ? 'This machine is online' : 'This machine is offline', online ? 'on' : 'bad')}
      ${online ? '' : ui.button('reconnect', 'Retry connection', { busy: 'Reconnecting…' })}</div>
    ${s.error ? `<p class="settings-note error">${esc(s.error)}</p>` : ''}
    ${pairings.length ? `<section class="connect-group"><h3 class="integration-heading">Waiting for your approval</h3>
      <p class="settings-hint">Approve only a matching number. This phone will have access to all your connected computers.</p>
      ${connectList(pairings.map(row => pairingRow(ui, row)))}</section>` : ''}
    <section class="connect-group"><h3 class="integration-heading" tabindex="-1">Your devices</h3>
      <p class="settings-hint">Revoking a phone ends its access everywhere. Removing a computer ends phone and local Connect access.</p>
      ${ui.note('devices')}
      ${phones.length || macs.length ? connectList([...phones, ...macs]) : '<p class="settings-hint">No phones yet.</p>'}
      ${/^https:\/\//i.test(phoneUrl) ? `<details data-add-phone${addPhone ? ' open' : ''}><summary data-action="add-phone">Connect a phone</summary>
        <div class="connect-add-phone"><img data-phone-qr width="132" height="132" alt="Scan to open this machine on your phone">
          <div class="connect-part"><p class="settings-hint">Scan this with the phone, sign in with the same account and choose ${esc(s.hostName || 'this machine')}. Approve it once for all your connected computers.</p>
          <a href="${esc(phoneUrl)}" target="_blank" rel="noopener noreferrer">${esc(phoneUrl.replace(/^https:\/\/|\/$/g, ''))}</a></div></div></details>` : ''}</section>
    <section class="connect-group"><h3 class="integration-heading">What this machine offers</h3>
      ${Object.entries(FEATURES).map(([key, [label, hint]]) => ui.switch(key, label, features[key], hint)).join('')}</section>`;
}

const JUST_NOW_MS = 60_000;
function syncHtml(ui, s) {
  const last = s.lastSync?.at ? new Date(s.lastSync.at).getTime() : 0;
  const failed = last && s.lastSync.ok === false;
  const state = !last ? connectState('Not synced yet')
    : failed ? connectState('Couldn’t sync', 'bad')
      : connectState(Date.now() - last < JUST_NOW_MS ? 'Synced just now' : `Last synced ${timeText(s.lastSync.at)}`, 'on');
  return `${ui.switch('sync', 'Sync settings and Swarm profiles', s.sync, 'Keeps them the same on your machines. Each one chooses whether to join in.')}
    ${s.sync ? `<div class="connect-line">${state}${ui.button('sync-now', failed ? 'Try again' : 'Sync now', { busy: 'Syncing…' })}</div>
    ${failed ? `<p class="settings-note error">${esc(s.lastSync.error || 'Check your connection and try again.')}</p>` : ''}${ui.note('sync-now')}` : ''}`;
}

function invitationHtml(ui, options) {
  // A Connect service from before several organizations sends the one as `org`.
  const { org, orgs = org ? [org] : [], accounts } = options;
  const names = orgs.map(({ login }) => esc(login));
  const member = names.length && `active membership in ${names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names.at(-1)}` : names[0]}`;
  const github = accounts
    ? `If the owner allowed your GitHub account, Connect emails an invitation to its verified primary address.${member
      ? ` If not, GitHub checks ${member}. That second permission covers your other organizations too.` : ''}`
    : member && `GitHub checks ${member} and your verified primary email for an invitation. Its permission covers your other organizations too.`;
  return `${github ? `<p class="settings-hint">${github}</p>${ui.button('github', 'Check GitHub')}` : ''}
    ${options.requests ? `<p class="settings-hint">Enter your email in your browser for the owner to review.</p>${ui.button('request', 'Request access')}` : ''}`;
}

function joinHtml(ui, options) {
  return `<h3 class="integration-heading">Join Connect</h3>
    <p class="settings-hint">Already have access? Sign in to connect your own devices. ${usageNotice}</p>${ui.button('sign-in', 'Sign in')}
    ${invitationHtml(ui, options)}
    ${ui.button('close-join', 'Back to local work')}${ui.note('join')}`;
}

function drawPhoneQr(image, url) {
  import('/vendor/orc-qr.min.js').then(mod => {
    const code = (mod.default || mod)(0, 'M');
    code.addData(url);
    code.make();
    image.src = code.createDataURL(6, 24);
  }).catch(() => {});
}

const SWITCH_PROGRESS = {
  sync: ['Turning on and syncing…', 'Turning off…'],
};
const BROWSER_STEPS = {
  'sign-in': 'Finish signing in using your browser.',
  github: 'Check your email for an invitation, then sign in.',
  request: 'Finish your request in your browser.',
};
// An instant answer still shows that something happened.
const SEEN_MS = 450;
const seen = work => Promise.all([work, new Promise(resolve => { setTimeout(resolve, SEEN_MS); })]).then(([answer]) => answer);
// Settings redraws its page when a setting changes, so this outlives one page.
const settingsSurface = new ConnectSurface();
let addPhone = null;

// `host` holds every Connect card on its page, and may hold other cards too.
export function mountConnect(host) {
  if (!host || host.dataset.mounted) return;
  host.dataset.mounted = '1';
  const welcome = Boolean(host.closest('#welcome-view'));
  const ui = welcome ? new ConnectSurface() : settingsSurface;
  const part = name => host.querySelector(`[data-connect] [data-part="${name}"]`);
  const account = part('account'), join = host.querySelector('[data-join]');
  let signInAttempt = 0;
  let invite;
  let entered = null;
  host.addEventListener('input', event => {
    if (event.target.matches('[data-computer-code]')) entered = event.target.value;
  });
  host.addEventListener('keydown', event => {
    if (event.key === 'Enter' && event.target.matches('[data-computer-code]')) {
      host.querySelector('[data-action="confirm-computer"]')?.click();
    }
  });

  function paint(how) {
    const s = cloudAccountStatus();
    if (!s) return;
    // Someone reading how to join keeps their place while sign-in is checked.
    const reading = !s.signedIn && !s.unavailable && account.querySelector('[data-invitation][open]');
    if (!reading) ui.paint(account, accountHtml(ui, s, welcome), how);
    account.querySelector('[data-invitation]')?.addEventListener('toggle', showInvitations);
    if (s.signedIn || s.unavailable) { join.hidden = true; account.hidden = false; join.replaceChildren(); }
    if (welcome) return;
    if (!s.signedIn) invite = null;
    if (!s.signedIn || s.remote) entered = null;
    if (invite && s.peers?.some(peer => !invite.known.has(peer.id))) invite = null;
    const open = addPhone ?? !(s.devices?.length || s.pairings?.length);
    for (const [name, html] of Object.entries({ phone: phoneHtml, sync: syncHtml })) {
      part(name).closest('.settings-card').hidden = !s.signedIn;
      ui.paint(part(name), s.signedIn ? html(ui, s, open, invite, entered !== null) : '', how);
    }
    const input = part('phone').querySelector('[data-computer-code]');
    if (input && input.value !== entered) input.value = entered;
    // The page's list of sections marks Computers & phones while one waits to be approved.
    const waiting = s.signedIn ? (s.pairings || []).filter(row => row.expiresAt * 1000 > Date.now()).length : 0;
    const phones = part('phone').closest('.settings-card');
    if (waiting) phones.dataset.sectionNeed = waiting === 1 ? 'A phone is waiting for your approval.' : `${waiting} phones are waiting for your approval.`;
    else delete phones.dataset.sectionNeed;
    const image = part('phone').querySelector('[data-phone-qr]:not([src])');
    if (image) drawPhoneQr(image, s.phoneUrl);
  }
  ui.attach(host, paint);
  // What is already known shows at once, so a redrawn page does not jump.
  if (!welcome) paint();
  const update = () => {
    if (host.isConnected) paint();
    else document.removeEventListener('orc:cloud-account', update);
  };
  document.addEventListener('orc:cloud-account', update);

  async function showInvitations({ currentTarget: details }) {
    if (!details.open || details.dataset.asked) return;
    details.dataset.asked = '1';
    const options = details.querySelector('[data-options]');
    options.textContent = 'Checking invitation options…';
    try {
      const rules = await connectApi('/options');
      options.innerHTML = rules.org || rules.accounts || rules.requests ? invitationHtml(ui, rules)
        : '<p class="settings-hint">Ask the owner for an invitation, then open the link in your email.</p>';
    } catch (error) {
      options.textContent = error.message;
      delete details.dataset.asked;
    }
  }

  async function openBrowser(action, control) {
    const attempt = ++signInAttempt;
    const { authorizeUrl } = await connectApi('/' + action, {});
    if (!/^https:\/\//i.test(authorizeUrl)) throw new Error('Connect returned an invalid sign-in link.');
    if (!openSignIn(authorizeUrl)) return '';
    if (action === 'sign-in') {
      watchSignIn(async () => {
        const s = await loadCloud();
        if (!s.signedIn && !s.error) return false;
        ui.say('account', s.error || 'Signed in to Orc Connect.', s.error ? 'error' : 'ok');
        (account.querySelector('[tabindex="-1"], [data-action]') || account).focus();
        return true;
      }, () => attempt === signInAttempt && (control.isConnected ? control : account).getClientRects().length > 0);
    }
    return BROWSER_STEPS[action];
  }

  // Where each button reports, what it does, and what it says once done.
  const change = (action, body = {}) => async () => { publishCloud(await connectApi('/' + action, body)); };
  const BUTTONS = {
    refresh: () => ({ at: 'account', work: async () => { await loadCloud(); } }),
    'computer-code': () => ({ at: 'remote', work: async () => {
      const { userId: user, peers = [] } = cloudAccountStatus();
      invite = { ...await connectApi('/computer-code', {}), user, known: new Set(peers.map(peer => peer.id)) };
    } }),
    'cancel-code': () => ({ at: 'remote', work: async () => {
      await connectApi('/computer-code', { cancel: true });
      invite = null;
    } }),
    'confirm-computer': () => ({ at: 'remote', work: async () => {
      const body = entered === null ? { first: true } : { code: entered.trim() };
      const status = await connectApi('/remote', { enabled: true, ...body });
      if (status.codeRequired) {
        entered = '';
        return;
      }
      invite = null;
      publishCloud(status);
    } }),
    'remove-computer': id => ({ at: 'devices', work: change('remove-computer', { id }), done: 'Computer removed.' }),
    reconnect: () => ({ at: 'remote', work: change('remote', { enabled: true }) }),
    'sign-out': () => ({ at: 'account', work: change('sign-out') }),
    'sync-now': () => ({ at: 'sync-now', work: async () => {
      const { lastSync } = publishCloud(await seen(connectApi('/sync-now', {})));
      announce(lastSync?.ok === false ? `Couldn’t sync. ${lastSync.error || ''}` : 'Synced just now.');
    } }),
    approve: id => ({ at: 'devices', work: change('approve', { id }), done: 'Approved. The phone opens Orc by itself.' }),
    deny: id => ({ at: 'devices', work: change('deny', { id }), done: 'Denied. Start again on the phone to retry.' }),
    revoke: id => ({ at: 'devices', work: change('revoke', { id }), done: 'Revoked. That phone needs your approval to come back.' }),
    join: () => ({ at: 'account', work: async () => {
      join.innerHTML = joinHtml(ui, await connectApi('/options'));
      account.hidden = true;
      join.hidden = false;
      join.querySelector('button').focus();
    } }),
  };

  host.addEventListener('change', event => {
    const control = event.target.closest('[data-connect] orc-switch[data-action]');
    if (!control) return;
    const { action } = control.dataset;
    const { checked: enabled } = event.detail;
    const [on, off] = SWITCH_PROGRESS[action] || ['Turning on…', 'Turning off…'];
    ui.run(control, change(action, { enabled }), { doing: enabled ? on : off, failed: loadCloud });
  });
  host.addEventListener('click', event => {
    const control = event.target.closest('[data-connect] [data-action]:not([disabled])');
    if (!control) return;
    const { action, id } = control.dataset;
    if (action === 'add-phone') {
      addPhone = !control.parentElement.open;
    } else if (action === 'close-join') {
      signInAttempt++;
      join.hidden = true;
      account.hidden = false;
      account.querySelector('button').focus();
    } else if (Object.hasOwn(BROWSER_STEPS, action)) {
      ui.run(control, () => openBrowser(action, control),
        { at: join.contains(control) ? 'join' : 'account', doing: 'Opening your browser…', tone: 'busy' });
    } else if (Object.hasOwn(BUTTONS, action)) {
      const { at, work, done } = BUTTONS[action](id);
      const first = action === 'confirm-computer' && entered === null;
      ui.run(control, work, { at, done, failed: loadCloud }).then(ok => {
        if (ok && first) host.querySelector('[data-computer-code]')?.focus();
      });
    }
  });
  async function poll() {
    if (!host.isConnected) return;
    if (cloudAccountStatus()?.signedIn && !document.hidden && account.getClientRects().length) await loadCloud();
    setTimeout(poll, 5000);
  }
  loadCloud().then(() => {
    if (connectOwner()) initConnectAlerts();
    if (!welcome) setTimeout(poll, 5000);
  });
}

const muteKey = 'orc.connect.muteAccessAlerts';
export const alertsMuted = () => { try { return localStorage.getItem(muteKey) === 'true'; } catch { return false; } };
export function muteAlerts(muted) {
  try { localStorage.setItem(muteKey, String(muted)); } catch {}
  if (muted) dismissAlerts();
}
const shown = new Map();
let alertsStarted = false;
let alertsFor = null;
function dismissAlerts() {
  for (const handle of shown.values()) handle.dismiss();
  shown.clear();
}

export function initConnectAlerts() {
  if (alertsStarted) return;
  alertsStarted = true;
  const { userId, login } = cloudAccountStatus() || {};
  alertsFor = connectOwner() ? userId || login : null;
  let checking = false;
  const check = async () => {
    if (checking || !connectOwner() || document.hidden || alertsMuted() || quietNow()) return;
    checking = true;
    const { userId } = cloudAccountStatus();
    try {
      const { alerts = [] } = await connectApi('/alerts');
      if (!connectOwner() || cloudAccountStatus().userId !== userId) return;
      for (const [id, handle] of shown) {
        if (!alerts.some(row => row.id === id)) { handle.dismiss(); shown.delete(id); }
      }
      for (const row of alerts) {
        if (shown.has(row.id) || alertsMuted()) continue;
        shown.set(row.id, toast('Access requested', {
          description: row.email + ' · ' + timeText(row.at), duration: Infinity,
          actions: [{ label: 'Review', onClick() {
            location.hash = 'settings/connect-admin/invitations';
            connectApi('/access/read', { id: row.id }).catch(error => announce(error.message));
          } }],
        }));
      }
    } catch (error) { if (error.status === 403 || error.status === 401) dismissAlerts(); }
    finally { checking = false; }
  };
  document.addEventListener('orc:cloud-account', ({ detail }) => {
    if (detail.unavailable && !detail.hostOnly) return;
    const owner = detail.owner ? detail.userId || detail.login : null;
    if (owner === alertsFor) return;
    alertsFor = owner;
    dismissAlerts();
    if (owner) check();
  });
  check();
  window.addEventListener('online', check);
  window.addEventListener('focus', check);
  setInterval(check, 30000);
}
