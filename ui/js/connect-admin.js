// Settings → Connect Admin: what the owner of a Connect service does for
// everyone on it. Settings adds the tab only for a signed-in owner, and the
// Worker checks the owner again on every read and change.
import { announce, esc } from './core.js';
import { alertsMuted, muteAlerts } from './cloud-account.js';
import { confirmChange } from './confirm-change.js';
import { ConnectSurface, connectList, connectRow, connectState, timeText } from './connect-controls.js';
import { cloudAccountStatus, connectApi, connectOwner } from './connect-status.js';

const ROOT = 'settings/connect-admin';
const SECTIONS = [
  ['overview', 'Overview', '<path d="M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-3H4zM14 7h6V4h-6z"/>'],
  ['people', 'People', '<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><path d="M16 6a3 3 0 0 1 0 5.5M17.5 14.4a5.5 5.5 0 0 1 3 4.6"/>'],
  ['invitations', 'Invitations', '<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="m4 7 8 6 8-6"/>'],
  ['rules', 'Access rules', '<path d="M12 3.5 5 6v5.5c0 4.3 2.9 7.3 7 9 4.1-1.7 7-4.7 7-9V6Z"/><path d="m9 12 2.2 2.2L15.2 10"/>'],
];
const sectionHash = id => id === 'overview' ? `#${ROOT}` : `#${ROOT}/${id}`;
const REFRESH_MS = 20_000;

const ACTIVE = new Set(['active', 'claimed']);
const SENT = {
  queued: ['Setting up', 'wait'], sending: ['Setting up', 'wait'], failed: ['Not set up', 'bad'],
  invited: ['Waiting for sign-in', 'wait'], awaiting_sign_in: ['Waiting for sign-in', 'wait'],
};
const CLOSED = { declined: 'Declined', closed: 'Closed', withdrawn: 'Withdrawn', revoked: 'Revoked', expired: 'Expired' };
const plural = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
const both = words => words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0];
function routeText(grant, { orgs = [], accounts = [] }) {
  if (grant.route !== 'org' && !grant.githubId) return 'Approved email';
  const login = grant.route === 'org' ? orgs.find(({ id }) => id === grant.orgId)?.login : accounts.find(({ id }) => id === grant.githubId)?.login;
  return `${grant.route === 'org' ? 'Joined through GitHub' : 'Allowed GitHub account'}${login ? ` (${login})` : ''}`;
}
const sameEmail = email => String(email || '').toLowerCase();

const ui = new ConnectSurface();
let data = null;
let failure = '';
let section = 'overview';
// The name being typed under Access rules, and whether its card must hold still for it.
let draft = '';
let typing = false;
let historyOpen = false;
let reads = 0;
let timer = 0;

// One entry a person, however many ways they were let in. A suspended account
// stays listed after its last grant ends, so it can be resumed.
function people({ grants = [], suspended = [] }) {
  const found = new Map();
  for (const grant of grants) {
    const off = suspended.includes(grant.userId);
    if (!ACTIVE.has(grant.status) && !off) continue;
    const key = grant.userId || grant.id;
    const person = found.get(key) || { key, email: grant.email, userId: grant.userId, suspended: off, grants: [] };
    if (ACTIVE.has(grant.status)) person.grants.push(grant);
    found.set(key, person);
  }
  for (const userId of suspended) {
    if (!found.has(userId)) found.set(userId, { key: userId, email: 'Former member', userId, suspended: true, grants: [] });
  }
  return [...found.values()];
}

function connectedPeople({ users = [] }) {
  const found = new Map();
  for (const { email, version } of users) {
    const person = found.get(sameEmail(email)) || { email, versions: new Set(), desktops: 0 };
    person.desktops++;
    if (version) person.versions.add(version);
    found.set(sameEmail(email), person);
  }
  return [...found.values()];
}

const card = (legend, body) => `<div class="settings-card"><fieldset class="settings-fieldset">
  <legend class="settings-label">${esc(legend)}</legend><div class="connect-body"><div class="connect-part">${body}</div></div></fieldset></div>`;
const link = (id, label, name) => `<a class="settings-btn-inline" href="${sectionHash(id)}" aria-label="${esc(name)}">${esc(label)}</a>`;
const count = value => `<strong class="connect-count">${esc(String(value))}</strong>`;
const isOwner = email => sameEmail(email) === sameEmail(cloudAccountStatus()?.login);

function joinText({ orgs = [], requests, accounts = [] }) {
  const ways = [orgs.length && `members of ${both(orgs.map(org => org.login))} on GitHub`, accounts.length && `${plural(accounts.length, 'GitHub account')} you allowed`,
    requests && 'anyone you approve by email'].filter(Boolean);
  if (!ways.length) return 'No one new. Every way to join is off.';
  const text = ways.length > 1 ? `${ways.slice(0, -1).join(', ')}, and ${ways.at(-1)}.` : `${ways[0]}.`;
  return text[0].toUpperCase() + text.slice(1);
}

// Everyone allowed through GitHub: organizations first, then single people.
const allowed = ({ orgs = [], accounts = [] }) => [...orgs.map(org => ({ ...org, org: true })), ...accounts];
const allowedName = ({ login, org }) => org ? login : `@${login}`;
// The access each one has given so far, and the invitations still unused.
function admitted({ id, org }, grants = []) {
  const own = grants.filter(grant => (org ? grant.orgId : grant.githubId) === id);
  return { active: own.filter(grant => ACTIVE.has(grant.status)), sent: own.filter(grant => Object.hasOwn(SENT, grant.status)) };
}
function allowedRow(entry, grants) {
  const { active, sent } = admitted(entry, grants);
  const [grant] = [...active, ...sent];
  const state = active.length ? connectState('Has access', 'on') : sent.length ? connectState(...SENT[grant.status]) : connectState('Not joined yet');
  const name = allowedName(entry);
  return connectRow({ name, state: entry.org ? '' : state,
    facts: entry.org ? ['Organization', active.length ? `${plural(active.length, 'person', 'people')} joined` : 'No one has joined yet'] : [grant?.email],
    actions: ui.button('remove', 'Remove', { id: entry.id, name, busy: 'Removing…' }) });
}

const SECTION_HTML = {
  overview() {
    const { access, connected } = data;
    const online = connected ? connectedPeople(connected) : [];
    const pending = access.pending?.length || 0;
    const now = [
      connectRow({ name: 'People using Orc now', facts: ['Signed in on a desktop in the last three minutes.'], extra: count(connected ? online.length : '–') }),
      connectRow({ name: 'Connected desktops', facts: ['One person can use several.'], extra: count(connected ? connected.users.length : '–') }),
      connectRow({ name: 'Requests waiting for you', state: pending ? connectState('Needs an answer', 'wait') : '', extra: count(pending),
        actions: pending ? link('invitations', 'Review', 'Review requests') : '' }),
      connectRow({ name: 'Who can join', facts: [joinText(access)], actions: link('rules', 'Change', 'Change access rules') }),
    ];
    const list = !connected
      ? `<p class="settings-hint">Orc could not read who is connected.</p>${ui.button('refresh', 'Try again')}`
      : online.length ? connectList(online.map(person => connectRow({
        name: person.email, state: connectState(isOwner(person.email) ? 'You' : 'Online', 'on'),
        facts: [plural(person.desktops, 'desktop'), [...person.versions].map(version => `Orc ${version}`).join(', ')],
      }))) : '<p class="settings-hint">No one is signed in on a desktop right now.</p>';
    return card('Right now', connectList(now))
      + card('Connected desktops', `${list}<p class="settings-hint">Phones never report here, and Connect keeps no history of who was online.</p>`);
  },
  people() {
    const { access, connected } = data;
    const online = new Set((connected?.users || []).map(user => sameEmail(user.email)));
    const members = people(access);
    const rows = members.map(person => connectRow({
      name: person.email,
      state: person.suspended ? connectState('Suspended', 'bad') : connectState(online.has(sameEmail(person.email)) ? 'Online now' : 'Has access', 'on'),
      facts: person.grants.length ? person.grants.map(grant => routeText(grant, access)) : ['No access left to restore'],
      actions: (person.userId ? person.suspended
        ? ui.button('resume', 'Resume', { id: person.key, name: person.email, busy: 'Resuming…' })
        : ui.button('suspend', 'Suspend', { id: person.key, name: person.email, busy: 'Suspending…' }) : '')
        + (person.grants.length ? ui.button('revoke', 'Revoke access', { id: person.key, name: person.email, busy: 'Revoking…' }) : ''),
    }));
    return card('People', `<p class="settings-hint" tabindex="-1">Everyone who can use this Connect service. Suspend stops an account until you resume it. Revoke ends its access.</p>
      ${ui.note('people')}
      ${connectList([connectRow({ name: cloudAccountStatus()?.login || 'You', state: connectState('Owner', 'on'), facts: ['You always have access.'] }), ...rows])}
      ${members.length ? '' : `<p class="settings-hint">No one else has access yet. ${access.requests
        ? `Approve a request in <a href="${sectionHash('invitations')}">Invitations</a> to add someone.`
        : `Choose how people can join in <a href="${sectionHash('rules')}">Access rules</a>.`}</p>`}`);
  },
  invitations() {
    const { pending = [], grants = [], requests } = data.access;
    const sent = grants.filter(grant => Object.hasOwn(SENT, grant.status));
    const closed = grants.filter(grant => Object.hasOwn(CLOSED, grant.status));
    const waiting = pending.map(row => connectRow({
      name: row.email, state: connectState('Unverified', 'wait'), facts: [`Asked ${timeText(row.at)}`],
      actions: ui.button('approve', 'Approve', { id: row.id, name: row.email, busy: 'Approving…', primary: true })
        + ui.button('decline', 'Decline', { id: row.id, name: row.email, busy: 'Declining…' }),
    }));
    return card('Requests', `<p class="settings-hint" tabindex="-1">Approving lets that address sign in straight away. Orc sends no email, so tell the person yourself. The address is unverified until they sign in.</p>
      ${ui.note('requests')}
      ${waiting.length ? connectList(waiting) : `<p class="settings-hint">${requests ? 'No requests waiting.' : `Email requests are off. Turn them on in <a href="${sectionHash('rules')}">Access rules</a>.`}</p>`}`)
      + card('Waiting for sign-in', `${ui.note('sent')}${sent.length ? connectList(sent.map(grant => connectRow({
        name: grant.email, state: connectState(...SENT[grant.status]), facts: [routeText(grant, data.access)], error: grant.error,
        actions: (grant.error || grant.status === 'failed' ? ui.button('retry', 'Try again', { id: grant.id, name: grant.email, busy: 'Trying…' }) : '')
          + ui.button('withdraw', 'Withdraw', { id: grant.id, name: grant.email, busy: 'Withdrawing…' }),
      }))) : '<p class="settings-hint">Everyone you let in has signed in.</p>'}
      ${closed.length ? `<details${historyOpen ? ' open' : ''}><summary data-action="history">${plural(closed.length, 'closed invitation')}</summary>${connectList(closed.map(grant =>
        connectRow({ name: grant.email, state: connectState(CLOSED[grant.status]), facts: [routeText(grant, data.access)] })))}</details>` : ''}`)
      + card('Alerts on this machine', ui.switch('alerts', 'Tell me about new requests', !alertsMuted(), 'Only changes alerts in Orc on this machine. Requests still arrive here.'));
  },
  rules() {
    const list = allowed(data.access);
    return card('Allowed on GitHub', `<p class="settings-hint" tabindex="-1">Add people and whole organizations by name. They sign in to Orc Connect with GitHub and are in, with no invitation to accept. Someone who leaves an organization loses the access it gave.</p>
      <form class="connect-part" data-allow novalidate>
        <label>GitHub username or organization<input data-allow-login autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="40" value="${esc(draft)}"></label>
        <div class="connect-line">${ui.button('allow', 'Allow', { name: 'on GitHub', busy: 'Looking up…', submit: true })}${ui.note('allowed')}</div>
      </form>
      ${list.length ? connectList(list.map(entry => allowedRow(entry, data.access.grants))) : '<p class="settings-hint">No one is allowed through GitHub yet.</p>'}`);
  },
  email() {
    return card('Email requests', ui.switch('email-requests', 'Anyone can ask to join by email', data.access.requests, 'Each request waits in Invitations until you approve it.'));
  },
};
// Each section's parts, painted apart so typing a name never holds back the switch.
const PARTS = SECTIONS.flatMap(([id, label]) => id === 'rules' ? [[id, id, label], [id, 'email', 'Email requests']] : [[id, id, label]]);

const shellHtml = () => `<div class="connect-admin">
  <p class="connect-scope"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SECTIONS[1][2]}</svg>
    <span><strong>This affects everyone.</strong> Changes here apply to the whole Connect service. Your own devices are in <a href="#settings/account/connect">Account &amp; devices</a>.</span></p>
  <nav class="cp-rail" aria-label="Connect Admin">${SECTIONS.map(([id, label, icon]) => `<a class="cp-key" href="${sectionHash(id)}" data-admin-link="${id}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icon}</svg><span>${label}</span></a>`).join('')}</nav>
  <div data-admin-state role="status"><p class="settings-hint is-waiting">Loading Connect Admin…</p></div>
  ${PARTS.map(([id, part, label]) => `<section class="connect-admin-part" data-section="${id}" data-part="${part}" aria-label="${label}" hidden></section>`).join('')}
</div>`;

function paint(how) {
  const { host } = ui;
  if (!host?.isConnected) return;
  for (const key of host.querySelectorAll('[data-admin-link]')) {
    if (key.dataset.adminLink === section) key.setAttribute('aria-current', 'location');
    else key.removeAttribute('aria-current');
  }
  const pending = data?.access.pending?.length || 0;
  const label = host.querySelector('[data-admin-link="invitations"] span');
  const words = pending ? `Invitations (${pending})` : 'Invitations';
  if (label.textContent !== words) label.textContent = words;
  const state = host.querySelector('[data-admin-state]');
  state.hidden = Boolean(data) && !failure;
  if (failure) state.innerHTML = `<p class="settings-note error">${esc(failure)}</p>${data ? '' : ui.button('refresh', 'Try again')}`;
  for (const part of host.querySelectorAll('[data-part]')) {
    const { part: name, section: within } = part.dataset;
    const open = Boolean(data) && within === section;
    part.hidden = !open;
    // A half-filled form keeps what was typed while the rest refreshes.
    if (open && !(typing && name === 'rules')) ui.paint(part, SECTION_HTML[name](), how);
  }
}

async function read() {
  const mine = ++reads;
  const owner = cloudAccountStatus()?.userId;
  try {
    const [access, connected] = await Promise.all([connectApi('/access'), connectApi('/connected').catch(() => null)]);
    if (mine !== reads || !connectOwner() || cloudAccountStatus().userId !== owner) return;
    data = { access, connected };
    failure = '';
  } catch (error) {
    if (mine !== reads) return;
    failure = error.message;
  }
  paint();
}

function schedule() {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    if (!ui.host?.isConnected) return;
    if (!document.hidden && ui.host.getClientRects().length) await read();
    schedule();
  }, REFRESH_MS);
}

const change = (action, body) => async () => {
  await connectApi('/access/' + action, body);
  await read();
};

async function revoke(person) {
  const { orgs = [], accounts = [] } = data.access;
  const through = orgs.filter(({ id }) => person.grants.some(grant => grant.orgId === id)).map(org => org.login);
  const account = accounts.find(({ id }) => person.grants.some(grant => grant.githubId === id));
  const sure = await confirmChange({
    heading: `Revoke access for ${person.email}?`, ok: 'Revoke access',
    text: `This signs them out of Connect on every machine and phone and stops their remote access. Orc keeps working locally on their machines. ${through.length
      ? `As a member of ${both(through)} they can join again. To keep them out, suspend the account instead.`
      : account ? `@${account.login} is still allowed, so they can join again. To keep them out, remove that GitHub account in Access rules.`
        : 'They can ask to join again.'}`,
  });
  if (!sure) return '';
  for (const grant of person.grants) await connectApi('/access/revoke', { id: grant.id });
  await read();
  return `${person.email} no longer has access.`;
}

async function setRequests(requests) {
  const waiting = data.access.pending?.length;
  if (!requests && waiting && !await confirmChange({ heading: 'Stop email requests?', ok: 'Turn off',
    text: `${plural(waiting, 'waiting request')} will be closed without an answer.` })) return '';
  await connectApi('/access/rules', { requests });
  await read();
  return requests ? 'Anyone can ask to join now.' : 'Email requests are off.';
}

async function allow() {
  const field = ui.host.querySelector('[data-allow-login]');
  const login = field.value.trim().replace(/^@/, '');
  try {
    if (!login) throw new Error('Enter a GitHub username or organization.');
    const { account } = await connectApi('/access/lookup', { login });
    const name = allowedName(account);
    if (allowed(data.access).some(({ id }) => id === account.id)) throw new Error(`${name} is already allowed.`);
    const who = account.name ? `${account.name} (${name})` : name;
    const sure = await confirmChange({
      heading: `Allow ${name}?`, ok: 'Allow', danger: false,
      picture: `https://avatars.githubusercontent.com/u/${encodeURIComponent(account.id)}?s=96`,
      text: account.org ? `Every active member of ${who} can join this Connect service with GitHub. The organization may have to approve Connect’s GitHub app first.`
        : `${who} can join this Connect service with GitHub, using the primary email address on that account.`,
    });
    if (!sure) return '';
    await connectApi('/access/allow', { id: account.id, login: account.login });
    stopTyping();
    await read();
    return `${name} is allowed. ${account.org ? 'Its members' : 'They'} can sign in to Orc Connect with GitHub now.`;
  } catch (error) {
    field.focus();
    throw error;
  }
}

async function remove(entry) {
  const { active, sent } = admitted(entry, data.access.grants);
  const name = allowedName(entry);
  const effects = [];
  if (active.length) {
    effects.push(`${entry.org ? `${plural(active.length, 'person', 'people')} who joined through ${name} ${active.length === 1 ? 'loses' : 'lose'} access now`
      : `This ends the access ${active[0].email} got through this account`}, on every machine and phone. Orc keeps working locally on their machines.`);
  }
  if (sent.length) effects.push(`${plural(sent.length, 'unused invitation')} ${sent.length === 1 ? 'stops' : 'stop'} working.`);
  if (effects.length && !await confirmChange({ heading: `Remove ${name}?`, ok: 'Remove', text: effects.join(' ') })) return '';
  await connectApi('/access/remove', { id: entry.id });
  // A name half typed above the list stays, and the list still updates.
  typing = false;
  await read();
  return entry.org ? `Members of ${name} can no longer join through it.` : `${name} can no longer join.`;
}

const person = id => people(data.access).find(entry => entry.key === id);
const request = id => (data.access.pending || []).find(row => row.id === id)?.email;
// Where each button reports, what it does and what it says once done.
const BUTTONS = {
  refresh: () => ({ work: read }),
  allow: () => ({ at: 'allowed', work: allow, doing: 'Looking up that name…', failed: () => {} }),
  remove: id => ({ at: 'allowed', work: () => remove(allowed(data.access).find(entry => entry.id === id)) }),
  approve: id => ({ at: 'requests', work: change('approve', { id }), done: `Approved ${request(id)}. They can sign in with that address now. Let them know.` }),
  decline: id => ({ at: 'requests', work: change('decline', { id }), done: `Declined ${request(id)}. They are not told.` }),
  retry: id => ({ at: 'sent', work: change('retry', { id }), done: 'Setting up their account again.' }),
  withdraw: id => ({ at: 'sent', work: change('withdraw', { id }), done: 'Withdrawn. They can no longer join with it.' }),
  suspend: id => ({ at: 'people', work: change('suspend', { id }), done: `${person(id).email} is suspended.` }),
  resume: id => ({ at: 'people', work: change('resume', { id }), done: `${person(id).email} can use Connect again.` }),
  revoke: id => ({ at: 'people', work: () => revoke(person(id)) }),
};

function wire(host) {
  const act = control => {
    const { action, id } = control.dataset;
    const { work, ...told } = BUTTONS[action](id);
    ui.run(control, work, { failed: read, ...told });
  };
  host.addEventListener('click', event => {
    const control = event.target.closest('[data-action]');
    if (!control || control.type === 'submit') return;
    const { action } = control.dataset;
    if (action === 'history') historyOpen = !control.parentElement.open;
    else if (Object.hasOwn(BUTTONS, action)) act(control);
  });
  host.addEventListener('input', event => {
    if (!event.target.matches('[data-allow-login]')) return;
    typing = true;
    draft = event.target.value;
  });
  host.addEventListener('change', event => {
    if (event.target.matches('[data-action="alerts"]')) {
      muteAlerts(!event.detail.checked);
      announce(event.detail.checked ? 'Alerts are on for this machine.' : 'Alerts are off for this machine.');
    } else if (event.target.matches('[data-action="email-requests"]')) {
      const { checked } = event.detail;
      ui.run(event.target, () => setRequests(checked), { doing: checked ? 'Turning on…' : 'Turning off…', failed: read });
    }
  });
  host.addEventListener('submit', event => {
    event.preventDefault();
    act(event.submitter);
  });
}

function stopTyping() {
  typing = false;
  draft = '';
}

export function showConnectAdmin(host, hash) {
  const wanted = hash.slice(ROOT.length + 1);
  const next = SECTIONS.some(([id]) => id === wanted) ? wanted : 'overview';
  const moved = next !== section;
  if (moved) stopTyping();
  section = next;
  const fresh = ui.host !== host;
  if (fresh) {
    host.innerHTML = `<div data-admin-root>${shellHtml()}</div>`;
    wire(host.firstElementChild);
    ui.attach(host, paint);
  }
  paint();
  // The link that led here may have been in the section it left.
  if (moved && !fresh && (!document.activeElement || document.activeElement === document.body)) {
    host.querySelector(`[data-admin-link="${section}"]`)?.focus({ preventScroll: true });
  }
  read();
  schedule();
}

// Nothing about other people stays behind once the owner signs out.
document.addEventListener('orc:cloud-account', () => {
  if (connectOwner()) return;
  reads++;
  data = null;
  stopTyping();
  clearTimeout(timer);
});
