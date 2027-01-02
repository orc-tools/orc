import { announce, esc, openSignIn, toast, watchSignIn } from './core.js';
import { ConnectSurface, PRESS_AFTER_MS, clockText, connectList, connectRow, connectState, drawPhoneQr, timeText } from './connect-controls.js';
import { cloudAccountStatus, connectApi, connectOwner, loadCloud, publishCloud } from './connect-status.js';
import { githubActivitySettings } from './integrations.js';
import { personaImgHtml } from './persona.js';
import { bindMcp, mcpHtml } from './connect-mcp.js';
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

const partHtml = key => key === 'account'
  ? '<div class="connect-part" data-part="account"><p class="settings-hint connect-loading is-waiting">Checking Orc Connect…</p></div>'
  : `<div class="connect-part" data-part="${key}"></div>`;

export const connectHtml = () => `<div class="connect-body" data-connect>${partHtml('account')}</div>`;

const cardHtml = (id, key, legend, anchor, icon, attrs = '', local = '') => `<div class="settings-card" id="${id}"${anchor ? ` data-settings-anchor="${anchor}"` : ''} data-section-icon="${icon}" data-connect${attrs}>
    <fieldset class="settings-fieldset"><legend class="settings-label">${esc(legend)}</legend><div class="connect-body">${partHtml(key)}${local}</div></fieldset></div>`;

// Local pairing stays usable even when the hosted account can't be reached.
export const connectSettingsHtml = local => cardHtml('connect-card', 'account', 'Orc Connect', 'connect', 'connect', '', local)
  + cardHtml('connect-sync-card', 'sync', 'Settings sync', 'connect-sync', 'sync', ' hidden');
export const devicesSettingsHtml = () => cardHtml('connect-phone-card', 'phone', 'Computers & phones', '', 'phone', ' hidden');

const accessHint = 'Approved phones can open Orc on this computer from anywhere. Orc downloads and verifies Cloudflare’s connector.';
const SYNC_LABEL = 'Sync settings and Swarm profiles';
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
  let other = { name: 'Other computer', state: caption('Same account') };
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

function accountHtml(ui, s, welcome, invite, needsCode) {
  if (s.hostOnly && document.documentElement.classList.contains('orc-ios-app')) {
    return '<a href="orc-connect://choose">Choose another connection</a>';
  }
  if (s.hostOnly) return '<p class="settings-hint">Manage Orc Connect on this machine.</p>';
  if (s.unavailable) return `<p class="settings-hint">${esc(s.error)}</p>${ui.button('refresh', 'Retry')}${ui.note('account')}`;
  if (s.credentialsLocked && !s.signedIn) return computerControls(ui, s, invite, needsCode);
  if (!s.signedIn) {
    const button = ui.button('sign-in', 'Sign in to Orc Connect', { primary: !welcome });
    const signIn = button + ui.note('account');
    const sync = ui.switch('sync', SYNC_LABEL, s.sync, 'Starts when you sign in. If your account already has settings, they replace the ones on this computer.');
    if (s.resumeAfterSignIn) return `<div class="connect-words">
        <h3>Your Orc Connect session expired</h3>
        <p class="settings-hint">Sign in with the same account to reconnect this computer and restore access for approved phones.</p>
        <div class="connect-row-actions">${button}${ui.button('sign-out', 'Disconnect this computer')}</div>
        ${ui.note('account')}
      </div>${sync}<p class="settings-hint connect-foot">${usageNotice}</p>`;
    const invitation = `<details data-invitation>
          <summary>New to Orc Connect?</summary>
          <div class="connect-part" data-options aria-live="polite"></div>
        </details>`;
    if (welcome) return `<p class="settings-hint">Sign in with the same account${s.sync ? ' to sync your settings and Swarm profiles' : ''}. Then connect this computer in Account &amp; devices. ${usageNotice}</p>${signIn}${invitation}`;
    return `<div class="connect-intro">
        <div class="connect-words">
          <h3>Use Orc from anywhere</h3>
          <p class="settings-hint">Sign in first, then connect this computer. If you have a computer code, use the same account as the computer that showed it.</p>
          ${signIn}
        </div>
        ${invitation}
        ${devicesPicture(s)}
      </div>
      ${sync}
      <p class="settings-hint connect-foot">${usageNotice}</p>`;
  }
  if (welcome) {
    return `<p tabindex="-1">Signed in as ${esc(s.login)}${s.hostName ? ' on ' + esc(s.hostName) : ''}</p>
      <a href="#settings/account/connect">Manage account and devices</a>`;
  }
  const rows = [connectRow({
    name: s.login, state: s.stale ? connectState('Can’t refresh', 'wait') : connectState('Signed in', 'on'), facts: ['Signing out leaves Wi-Fi pairings in place.'],
    actions: ui.button('sign-out', 'Sign out', { busy: 'Signing out…' }),
  })];
  if (s.owner) rows.push(connectRow({
    name: 'Connect Admin', facts: ['You run this service. Manage its people, invitations and access rules.'],
    actions: '<a class="settings-btn-inline" href="#settings/connect-admin" aria-label="Open Connect Admin">Open</a>',
  }));
  return `${computerControls(ui, s, invite, needsCode)}${connectList(rows)}${ui.note('account')}`;
}

const FEATURES = {
  previews: ['Localhost previews', 'Open the apps your runs start on this machine. On unless you turn it off.'],
  notifications: ['Phone notifications', 'Send alerts to the iPhone app.'],
  mcp: ['Private MCP', 'Let MCP clients you authorize reach Orc. On with the MCP server plugin unless you turn it off.'],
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

function retryCredentials(ui, s) {
  return ui.button('retry-credentials', s.keychain ? 'Unlock Keychain and retry' : 'Retry access', { primary: true, busy: 'Checking access…' }) + ui.note('credentials');
}

function computerControls(ui, s, invite, needsCode) {
  const expired = invite && invite.expiresAt * 1000 <= Date.now();
  const revoke = invite && !expired ? ui.button('cancel-code', 'Revoke code', { busy: 'Revoking…' }) + ui.note('cancel-code') : '';
  if (s.credentialsLocked) return `<div class="connect-intro">
    <div class="connect-words">
      <h3 tabindex="-1">${s.keychain ? 'Orc needs access to your Keychain' : 'Orc can’t read your saved credentials'}</h3>
      <p class="settings-hint">${s.online ? 'This computer is still online, but Orc can’t renew the connection or add a computer. ' : ''}${s.keychain ? 'Unlock your login keychain in the macOS prompt.' : 'Check that your user account can access the credential store.'} No restart needed.</p>
      ${retryCredentials(ui, s)}${revoke}
    </div>${devicesPicture(s)}
  </div>`;
  if (needsCode) return `<div class="connect-intro">
    <div class="connect-words">
      <h3 tabindex="-1">Connect ${esc(s.hostName || 'this computer')}</h3>
      <p class="settings-hint" id="computer-code-help">On a connected computer, open Settings → Account &amp; devices and choose <strong>Add computer</strong>. Enter its 12-character code here.</p>
      <p class="settings-hint">${accessHint}</p>
    </div>
    <div class="connect-words connect-code">
      <label>Computer code<input type="text" data-computer-code aria-describedby="computer-code-help" placeholder="XXXX XXXX XXXX" autocomplete="off" autocapitalize="characters" spellcheck="false"${ui.pending('confirm-computer') ? ' readonly' : ''}></label>
      <div class="connect-row-actions">${ui.button('confirm-computer', 'Connect with code', { primary: true, busy: 'Connecting…' })}${ui.button('back', 'Back', { locked: ui.pending('confirm-computer') })}</div>
      ${ui.note('remote')}
    </div>
  </div>`;
  if (invite && !expired) return `<div class="connect-intro">
    <div class="connect-words">
      <h3 tabindex="-1">Add another computer</h3>
      <p class="settings-hint">On the new computer, sign in as <strong>${esc(s.login)}</strong>. In Settings → Account &amp; devices, choose <strong>Enter a code</strong>.</p>
      <p class="settings-hint">Only use this code on a computer you trust.</p>
    </div>
    <div class="connect-words connect-code">
      <div class="connect-row-actions"><strong class="connect-number" translate="no">${esc(invite.code.match(/.{4}/g).join(' '))}</strong>
        <orc-copy-button variant="ghost" size="compact" value="${esc(invite.code)}">Copy code</orc-copy-button></div>
      <p class="settings-hint">One use · Expires at ${clockText(invite.expiresAt)}</p>
      ${revoke}
    </div>
  </div>`;
  const title = !s.remote ? 'Use Orc from anywhere' : s.online ? 'This computer is online' : 'This computer is offline';
  const hint = !s.remote ? accessHint : !s.online ? 'Reconnect here to restore phone access and add computers.'
    : expired ? 'Your computer code expired. Get a new one to try again.'
      : 'Approved phones can open all your connected computers. Add another computer with a one-time code.';
  const actions = !s.remote
    ? ui.button('confirm-computer', 'Connect this computer', { primary: true, busy: 'Connecting…' }) + ui.button('enter-code', 'Enter a code', { locked: ui.pending('confirm-computer') })
    : (s.online ? ui.button('computer-code', expired ? 'Get a new code' : 'Add computer', { primary: true, busy: 'Getting code…' })
      : ui.button('reconnect', 'Retry connection', { primary: true, busy: 'Reconnecting…' }))
      + '<a class="settings-btn-inline" href="#settings/account/connect-phone">Manage devices</a>';
  return `<div class="connect-intro">
      <div class="connect-words">
        <h3 tabindex="-1">${title}</h3>
        <p class="settings-hint">${hint}</p>
        <div class="connect-row-actions">${actions}</div>
        ${ui.note('remote', s.error)}
      </div>${devicesPicture(s)}
    </div>`;
}

function phoneHtml(ui, s, addPhone) {
  const { phoneUrl, devices = [], pairings = [], peers = [], features = {} } = s;
  const phones = devices.map(row => connectRow({
    name: row.name, state: connectState('Approved', 'on'), facts: [`Since ${timeText(row.at)}`],
    actions: ui.button('revoke', 'Revoke', { id: row.id, name: row.name, busy: 'Revoking…' }),
  }));
  const macs = peers.map(row => connectRow({
    name: row.name, state: connectState(row.online ? 'Online' : 'Offline', row.online ? 'on' : ''),
    actions: ui.button('remove-computer', 'Remove', { id: row.id, name: row.name, busy: 'Removing…' }),
  }));
  return `${s.online ? '' : '<p class="settings-hint">Phone access is offline. <a href="#settings/account/connect">Check connection</a></p>'}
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
    ${mcpHtml(ui, s)}
    <section class="connect-group"><h3 class="integration-heading">What this machine offers</h3>
      ${Object.entries(FEATURES).map(([key, [label, hint]]) => ui.switch(key, label, features[key], hint)).join('')}</section>`;
}

const JUST_NOW_MS = 60_000;
function instructionSyncHtml(ui, sync = {}, review) {
  const control = ui.switch('sync-instructions', 'Sync the main copy of agent instructions', sync.enabled !== false,
    'Share one copy across your computers. Turn this off to keep a separate copy on this computer.');
  if (sync.error) return control + `<p class="settings-note error">${esc(sync.error)}</p>`;
  if (!sync.review) return control;
  const id = sync.review;
  const prompt = review?.id === id
    ? `<div class="instruction-review">
        ${review.linked ? '<p class="settings-hint">A linked agent reads this file directly. Using the account copy changes what it reads.</p>' : ''}
        ${review.diff}
        <details><summary>Show both saved copies</summary>
          <p class="settings-hint">This computer</p><pre>${esc(review.local)}</pre>
          <p class="settings-hint">Orc Connect</p><pre>${esc(review.remote)}</pre>
        </details>
        <div class="ins-row-actions">
          ${review.digest ? ui.button('keep-local', 'Use this computer’s copy everywhere', { id }) : ''}
          ${ui.button('keep-remote', 'Use account copy here', { id })}
        </div>
      </div>`
    : `<div class="connect-line">${connectState('Instructions need review', 'wait')}
         ${ui.button('instruction-review', 'Compare copies', { id, busy: 'Reading…' })}</div>`;
  return control + prompt + ui.note('instruction-review');
}

function encryptionImportControls(ui, peers, keyInput) {
  const peerButtons = peers.map(peer =>
    ui.button('encryption-copy-peer', `Copy key from ${peer.name}`, { id: peer.id, busy: 'Copying…' })
  ).join('');
  return `${peerButtons ? `<div class="connect-line">${peerButtons}</div>` : ''}
    <details data-encryption-import${keyInput !== null ? ' open' : ''}><summary>Enter recovery key</summary>
      <div class="connect-line"><input type="text" class="connect-recovery-input" data-recovery-key aria-label="Recovery key" placeholder="XXXX-XXXX-…" autocomplete="off" spellcheck="false">${ui.button('encryption-import', 'Import key', { busy: 'Importing…' })}</div>
    </details>`;
}

function encryptionHtml(ui, s, revealedKey, keyInput) {
  const enc = s.encryption || {};
  const onlinePeers = enc.peers || [];
  if (enc.keyMismatch || enc.error) return `<section class="connect-group" data-encryption>
    <h3 class="integration-heading">Unlock settings sync</h3>
    <p class="settings-hint">${enc.error ? esc(enc.error) : 'This key unlocks your synced data. You don’t need it to connect this computer.'}</p>
    <p class="settings-hint">${onlinePeers.length ? 'Copy the key from a linked computer below.' : 'To copy the key directly, keep both linked computers awake on the same Wi-Fi.'} Or choose <strong>Show recovery key</strong> in Settings sync on a computer that already syncs, then enter it here.</p>
    ${encryptionImportControls(ui, onlinePeers, keyInput)}${ui.note('encryption')}
  </section>`;
  if (enc.configured) {
    return `<section class="connect-group" data-encryption>
      <h3 class="integration-heading">Data encryption</h3>
      <p class="settings-hint">Settings, instructions and personal plugin data are encrypted before storage or upload. Your key stays on your computers.</p>
      <div class="connect-line">
        ${connectState(`Key active (${enc.keyId})`, 'on')}
        ${revealedKey
          ? ui.button('encryption-hide', 'Hide recovery key')
          : ui.button('encryption-reveal', 'Show recovery key', { busy: 'Reading…' })}
      </div>
      ${!enc.backedUp && !revealedKey ? '<p class="settings-hint">Keep a copy of your recovery key in a password manager in case you lose access to your computers.</p>' : ''}
      ${revealedKey ? `<div class="connect-line"><code class="connect-recovery-key" translate="no">${esc(revealedKey)}</code>${ui.button('encryption-copy-text', 'Copy')}</div>
        <p class="settings-hint">Save this recovery key in your password manager. Use it on another computer if your linked computers are offline.</p>` : ''}
      ${ui.note('encryption')}
    </section>`;
  }
  return `<section class="connect-group" data-encryption>
    <h3 class="integration-heading">Data encryption</h3>
    <p class="settings-hint">Synced settings, instructions and personal plugin data are encrypted automatically before storage or upload. Your key stays only on your computers.</p>
    <div class="connect-line">
      ${connectState('Turns on automatically on sync')}
      ${ui.button('encryption-create', 'Create key now', { busy: 'Creating…' })}
    </div>
    ${encryptionImportControls(ui, onlinePeers, keyInput)}
    ${ui.note('encryption')}
  </section>`;
}

function syncHtml(ui, s, review, revealedKey, keyInput) {
  const toggle = ui.switch('sync', SYNC_LABEL, s.sync, 'Includes plugin install choices and preferences you choose to remember. Turning it off here leaves your other computers syncing.');
  if (!s.sync) return toggle;
  if (s.encryption?.credentialsLocked) return `${toggle}<p class="settings-hint">Sync is paused because Orc can’t read the saved encryption key.</p>
    ${s.credentialsLocked ? '<a href="#settings/account/connect">Restore access in Orc Connect</a>' : retryCredentials(ui, s)}`;
  const needsKey = s.encryption?.keyMismatch || s.encryption?.error;
  const last = s.lastSync?.at ? new Date(s.lastSync.at).getTime() : 0;
  const failed = last && s.lastSync.ok === false;
  const state = needsKey ? connectState('Waiting for recovery key', 'wait') : !last ? connectState('Not synced yet')
    : failed ? connectState('Couldn’t sync', 'bad')
      : connectState(Date.now() - last < JUST_NOW_MS ? 'Synced just now' : `Last synced ${timeText(s.lastSync.at)}`, 'on');
  return `${toggle}${instructionSyncHtml(ui, s.instructionSync, review)}${encryptionHtml(ui, s, revealedKey, keyInput)}
    <div class="connect-line" data-sync-state>${state}${ui.button('sync-now', needsKey ? 'Check again' : failed ? 'Try again' : 'Sync now', { busy: 'Syncing…' })}</div>
    ${failed && !needsKey ? `<p class="settings-note error">${esc(s.lastSync.error || 'Check your connection and try again.')}</p>` : ''}${ui.note('sync-now')}`;
}

function invitationHtml(ui, options) {
  // A Connect service from before several organizations sends the one as `org`.
  const { org, orgs = org ? [org] : [], accounts } = options;
  const names = orgs.map(({ login }) => esc(login));
  const member = names.length && `active membership in ${names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names.at(-1)}` : names[0]}`;
  const github = accounts
    ? `If the owner allowed your GitHub account, sign in and choose Continue with GitHub.${member
      ? ` If not, GitHub checks ${member}. That permission covers your other organizations too.` : ''}`
    : member && `Sign in and choose Continue with GitHub. GitHub checks ${member} and your verified primary email. Its permission covers your other organizations too.`;
  return `${github ? `<p class="settings-hint">${github}</p>` : ''}
    ${options.requests ? `<p class="settings-hint">${github ? 'Or ask' : 'Ask'} to join by email. Once the owner approves it, sign in with that address.</p>${ui.button('request', 'Request access')}` : ''}`;
}

const SWITCH_PROGRESS = {
  sync: ['Turning on and syncing…', 'Turning off…'],
};
const BROWSER_STEPS = {
  'sign-in': 'Finish signing in using your browser.',
  request: 'Finish your request in your browser.',
};
// An instant answer still shows that something happened.
const SEEN_MS = 450;
const seen = work => Promise.all([work, new Promise(resolve => { setTimeout(resolve, SEEN_MS); })]).then(([answer]) => answer);
// Settings redraws its page when a setting changes, so this outlives one page.
const settingsSurface = new ConnectSurface();
let addPhone = null;

// The MCP server plugin opens just the bot controls, outside the account page.
export async function mountMcpGuide(part, signal, onAction) {
  const ui = new ConnectSurface();
  const paint = how => ui.paint(part, mcpHtml(ui, cloudAccountStatus(), true), how);
  ui.attach(part, paint);
  await loadCloud();
  if (signal.aborted) return;
  document.addEventListener('orc:cloud-account', () => paint(), { signal });
  paint();
  bindMcp(ui, part, { signal, onAction });
}

// `host` holds every Connect card on its page, and may hold other cards too.
export function mountConnect(host) {
  if (!host || host.dataset.mounted) return;
  host.dataset.mounted = '1';
  const welcome = Boolean(host.closest('#welcome-view'));
  const ui = welcome ? new ConnectSurface() : settingsSurface;
  const part = name => host.querySelector(`[data-connect] [data-part="${name}"]`);
  const account = part('account');
  let signInAttempt = 0;
  let previous;
  let invite;
  let entered = null;
  let review;
  let revealedKey = '';
  let recoveryInput = null;
  host.addEventListener('input', event => {
    if (event.target.matches('[data-computer-code]')) entered = event.target.value;
    if (event.target.matches('[data-recovery-key]')) recoveryInput = event.target.value;
  });
  host.addEventListener('keydown', event => {
    if (event.key === 'Enter' && event.target.matches('[data-computer-code]')) {
      host.querySelector('[data-action="confirm-computer"]')?.click();
    }
    if (event.key === 'Enter' && event.target.matches('[data-recovery-key]')) {
      host.querySelector('[data-action="encryption-import"]')?.click();
    }
  });

  function paint(how) {
    const s = cloudAccountStatus();
    if (!s) return;
    if (previous?.userId !== s.userId || !s.signedIn) {
      entered = null;
      revealedKey = '';
      recoveryInput = null;
    }
    if (previous?.userId !== s.userId || previous?.online !== s.online || previous?.credentialsLocked !== s.credentialsLocked) {
      ui.say('remote', '');
      ui.say('credentials', '');
    }
    previous = s;
    if (s.remote) entered = null;
    if (invite && (!s.remote || invite.user !== s.userId || s.peers?.some(peer => !invite.known.has(peer.id)))) invite = null;
    // Someone reading how to join keeps their place while sign-in is checked.
    const reading = !s.credentialsLocked && !s.signedIn && !s.unavailable && account.querySelector('[data-invitation][open]');
    if (!reading) ui.paint(account, accountHtml(ui, s, welcome, invite, entered !== null), how);
    else if (how?.force === 'account') {
      // The sync choice they just made may not have saved.
      const sync = account.querySelector('orc-switch[data-action="sync"]');
      if (sync) sync.checked = s.sync;
    }
    account.querySelector('[data-invitation]')?.addEventListener('toggle', showInvitations);
    if (welcome) return;
    if (!s.signedIn || !s.sync || review?.id !== s.instructionSync?.review) review = null;
    const open = addPhone ?? !(s.devices?.length || s.pairings?.length);
    const phones = part('phone').closest('.settings-card');
    phones.hidden = !s.signedIn || !s.remote;
    // Links into phone setup land on the prerequisite until this computer joins.
    delete (phones.hidden ? phones : account).dataset.settingsAnchor;
    (phones.hidden ? account : phones).dataset.settingsAnchor = 'connect-phone';
    part('sync').closest('.settings-card').hidden = !s.signedIn;
    ui.paint(part('phone'), phones.hidden ? '' : phoneHtml(ui, s, open), how);
    ui.paint(part('sync'), s.signedIn ? syncHtml(ui, s, review, revealedKey, recoveryInput) : '', how);
    const input = account.querySelector('[data-computer-code]');
    if (input && input.value !== entered) input.value = entered;
    const keyField = part('sync').querySelector('[data-recovery-key]');
    if (keyField && recoveryInput !== null && keyField.value !== recoveryInput) keyField.value = recoveryInput;
    // The page's list of sections marks Computers & phones while one waits to be approved.
    const waiting = s.signedIn ? (s.pairings || []).filter(row => row.expiresAt * 1000 > Date.now()).length : 0;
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
    options.textContent = 'Checking how to join…';
    try {
      const rules = await connectApi('/options');
      options.innerHTML = rules.org || rules.accounts || rules.requests ? invitationHtml(ui, rules)
        : '<p class="settings-hint">Ask the owner to let you in, then sign in.</p>';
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
  const useCopy = (id, choice) => ({
    at: 'instruction-review', work: change('instruction-resolve', { id, choice }),
  });
  const BUTTONS = {
    'instruction-review': id => ({ at: 'instruction-review', work: async () => {
      const copies = await connectApi('/instruction-review', { id });
      const { instructionDiffHtml } = await import('./instructions.js');
      const diff = copies.local.length + copies.remote.length > 100000
        ? '<p class="settings-hint">Open both copies below to compare these long instructions.</p>'
        : instructionDiffHtml(copies.local, copies.remote, 'Orc Connect');
      review = { ...copies, diff };
    } }),
    'keep-local': id => useCopy(id, 'local'),
    'keep-remote': id => useCopy(id, 'remote'),
    refresh: () => ({ at: 'account', work: async () => { await loadCloud(); } }),
    'retry-credentials': () => ({ at: 'credentials', work: async () => {
      const status = await connectApi('/retry-credentials', {});
      ui.say('account', '');
      ui.say('encryption', '');
      publishCloud(status);
      if (status.encryption?.credentialsLocked) throw new Error(status.encryption.error);
    } }),
    'computer-code': () => ({ at: 'remote', work: async () => {
      const { userId: user, peers = [] } = cloudAccountStatus();
      const result = await connectApi('/computer-code', {});
      if (!/^[0-9a-f]{12}$/i.test(result.code) || !Number.isFinite(result.expiresAt)) throw new Error('Orc couldn’t get a computer code. Try again.');
      invite = { ...result, user, known: new Set(peers.map(peer => peer.id)) };
    } }),
    'cancel-code': () => ({ at: 'cancel-code', work: async () => {
      await connectApi('/computer-code', { cancel: true });
      invite = null;
    } }),
    'confirm-computer': () => ({ at: 'remote', work: async () => {
      const code = entered?.replace(/[\s-]/g, '').toUpperCase();
      if (entered !== null && !/^[0-9A-F]{12}$/.test(code)) throw new Error('Enter all 12 characters from Add computer. Use 0–9 and A–F.');
      const body = entered === null ? { first: true } : { code };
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
      const instructions = cloudAccountStatus().instructionSync;
      announce(lastSync?.ok === false ? `Couldn’t sync. ${lastSync.error || ''}`
        : instructions?.error || (instructions?.review ? 'Instructions need review.' : 'Synced just now.'));
    } }),
    approve: id => ({ at: 'devices', work: change('approve', { id }), done: 'Approved. The phone opens Orc by itself.' }),
    deny: id => ({ at: 'devices', work: change('deny', { id }), done: 'Denied. Start again on the phone to retry.' }),
    revoke: id => ({ at: 'devices', work: change('revoke', { id }), done: 'Revoked. That phone needs your approval to come back.' }),
    'encryption-create': () => ({ at: 'encryption', work: async () => {
      const result = await connectApi('/encryption-create', {});
      revealedKey = result.recoveryKey || '';
      publishCloud(result);
    }, done: 'Encryption key created. Save your recovery key in a password manager.' }),
    'encryption-reveal': () => ({ at: 'encryption', work: async () => {
      const result = await connectApi('/encryption-reveal', {});
      revealedKey = result.recoveryKey || '';
      if (result.encryption) publishCloud(result);
    } }),
    'encryption-hide': () => ({ at: 'encryption', work: async () => { revealedKey = ''; } }),
    'encryption-copy-text': () => ({ at: 'encryption', work: async () => {
      if (!revealedKey) throw new Error('Reveal the recovery key first.');
      if (!navigator.clipboard?.writeText) throw new Error('Select and copy the recovery key above.');
      await navigator.clipboard.writeText(revealedKey);
    }, done: 'Recovery key copied.' }),
    'encryption-import': () => ({ at: 'encryption', work: async () => {
      const text = (recoveryInput ?? part('sync').querySelector('[data-recovery-key]')?.value ?? '').trim();
      if (!text) throw new Error('Paste your recovery key first.');
      const result = await connectApi('/encryption-import', { recoveryKey: text });
      recoveryInput = null;
      revealedKey = '';
      publishCloud(result);
    }, done: 'Encryption key imported. Syncing encrypted data…' }),
    'encryption-copy-peer': id => ({ at: 'encryption', work: async () => {
      const result = await connectApi('/encryption-copy-peer', { peerId: id });
      recoveryInput = null;
      revealedKey = '';
      publishCloud(result);
    }, done: 'Encryption key copied from linked computer.' }),
  };

  host.addEventListener('change', event => {
    const control = event.target.closest('[data-connect] orc-switch[data-action]');
    if (!control) return;
    const { action } = control.dataset;
    const { checked: enabled } = event.detail;
    const [on, off] = (cloudAccountStatus().signedIn && SWITCH_PROGRESS[action]) || ['Turning on…', 'Turning off…'];
    const body = action === 'sync-instructions' ? { enabled, userId: cloudAccountStatus().userId } : { enabled };
    ui.run(control, change(action, body), { doing: enabled ? on : off, failed: loadCloud });
  });
  host.addEventListener('click', event => {
    const control = event.target.closest('[data-connect] [data-action]:not([disabled])');
    if (!control || control.closest('#link-card')) return;
    const { action, id } = control.dataset;
    if (action === 'enter-code' || action === 'back') {
      entered = action === 'enter-code' ? '' : null;
      ui.say('remote', '');
      paint();
      account.querySelector('[data-computer-code], [data-action="enter-code"]')?.focus();
    } else if (action === 'add-phone') {
      addPhone = !control.parentElement.open;
    } else if (Object.hasOwn(BROWSER_STEPS, action)) {
      ui.run(control, () => openBrowser(action, control), { at: 'account', doing: 'Opening your browser…', tone: 'busy' });
    } else if (Object.hasOwn(BUTTONS, action)) {
      const { at, work, done } = BUTTONS[action](id);
      ui.run(control, work, { at, done, failed: loadCloud }).then(() => {
        if (action === 'confirm-computer' || action === 'retry-credentials') account.querySelector('[data-computer-code]')?.focus();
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
    if (!welcome) {
      setTimeout(poll, 5000);
      bindMcp(ui, part('phone'));
    }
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
