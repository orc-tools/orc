// Claude Code and Codex accounts, one per config folder, as each CLI reports
// its own sign-in, and Gemini's one agy login (ui/agent_accounts.py). The first-run #welcome view lists them as rows
// here; Settings → Account draws each as a login card (account-logins.js)
// from the same parts and the same click handling.
import { $, announce, esc, focusTemporarily } from './core.js';
import { githubAccountHtml, mountGithubAccount, syncText } from './cloud-account.js';
import { GITHUB_CLI_GUIDE, githubCliInstallCommand, githubCliSnapshot, githubCliState, loadGithubCli, postGithubCliAction } from './github-cli.js';
import { harnessMark } from './agent-marks.js';
import { fetchConfigData } from './config-data.js';
import { builtinHarnesses, setBuiltinSignedIn, setClaudeSignedIn, setCodexSignedIn } from './harnesses.js';
import { GITHUB_MARK_SVG } from './pr-badge.js';

const POLL_MS = 3000;
const WELCOME_DONE_KEY = 'orc.welcome.done';
const STATE_TEXT = {
  checking: ['muted', 'Checking…'],
  ready: ['green', 'Signed in'],
  signin: ['yellow', 'Not signed in'],
  missing: ['muted', 'Not installed'],
  error: ['red', 'Couldn’t check'],
};

let accountsSnapshot = null;
let accountRevision = 0;
let pollTimer = null;
const hosts = new Set();
let renaming = null;
const changing = new Set();
let signingIn = new Set();
const NAME_MAX = 40;

function accountExpiryText(value) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  return `by ${date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

const accountFolder = row => (row.account?.startsWith('.') ? `~/${row.account}` : `~/.${row.provider}`);

const accountFolderHtml = row => `<span class="agent-account-folder" translate="no">${esc(accountFolder(row))}</span>`;

const accountNameHtml = row => `<span class="agent-account-name"><span class="agent-account-mark" aria-hidden="true">${harnessMark(row.provider)?.[1] || ''}</span><span>${esc(row.label)}</span></span>`;

// Claude names a personal plan's organization after its email, which the row already shows.
const accountOrg = row => row.org && row.email && row.org.toLowerCase().startsWith(row.email.toLowerCase()) ? '' : row.org;

// Each multi-account provider's default login has no Remove: runs that name no
// login fall back to it. Its card says so rather than leaving Remove missing.
const isDefaultAccount = row => (row.provider === 'claude' && row.account === '.claude')
  || (row.provider === 'codex' && row.account === '.codex');
function defaultLoginNoteHtml(row) {
  if (!isDefaultAccount(row)) return '';
  const name = row.provider === 'codex' ? 'Codex' : 'Claude Code';
  const signOut = !window.ORC_INSTANCE?.remote && ['ready', 'error'].includes(row.state) ? ' Use Disconnect to sign out.' : '';
  return `<p class="settings-hint agent-account-note">${name}’s default login. Runs that don’t pick another login use it, so it can’t be removed.${signOut}</p>`;
}

function accountFactsHtml(row) {
  const facts = [
    ['Organization', accountOrg(row) ? `<span translate="no">${esc(row.org)}</span>` : ''],
    ['Folder', accountFolderHtml(row)],
    ['Login renews', row.state === 'ready' ? esc(accountExpiryText(row.expiresAt)) : ''],
  ].filter(([, value]) => value);
  return `<dl class="agent-account-facts">${facts.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>`;
}

const accountStateHtml = (tone, text, pulse) => `<p class="agent-account-state" role="status" data-tone="${tone}"><orc-status-dot tone="${tone}"${pulse ? ' pulse' : ''}></orc-status-dot><span>${esc(text)}</span></p>`;

function accountHeadHtml(row, tone, text, pulse) {
  const id = `agent-account-${esc(row.provider)}-${esc(row.account)}`;
  return `<span class="agent-account-mark" aria-hidden="true">${harnessMark(row.provider)?.[1] || ''}</span>
    <div class="agent-account-head">
      <h4 id="${id}" class="agent-account-title">${esc(row.label)}</h4>
      ${accountStateHtml(tone, text, pulse)}
    </div>`;
}

// The welcome screen only reports Gemini's existing CLI login.
function builtinAccountHtml(row) {
  const key = `${row.provider}:${row.account}`;
  return `<li class="agent-account" data-provider="${esc(row.provider)}" data-account="${esc(row.account)}" data-settings-anchor="${esc(key)}" data-account-row aria-labelledby="agent-account-${esc(row.provider)}-${esc(row.account)}">
    ${accountHeadHtml(row, 'green', 'Signed in', false)}
    ${accountFactsHtml(row)}
    <p class="settings-hint agent-account-note">Signed in through Antigravity CLI (agy).</p>
  </li>`;
}

// What a login says about itself and what it offers, for the welcome row and
// the Settings card to lay out their own way.
function accountParts(row) {
  const [tone, text] = row.signingIn ? ['yellow', 'Waiting for sign-in…'] : STATE_TEXT[row.state] || STATE_TEXT.error;
  const remote = !!window.ORC_INSTANCE?.remote;
  const signInButton = (text, verb, track = '') => `<button type="button" class="settings-btn-inline${track ? '' : ' agent-account-primary'}" data-account-sign-in data-provider="${esc(row.provider)}" data-account="${esc(row.account)}"${track ? ` data-track="${track}"` : ''} aria-label="${esc(`${verb} ${row.label}`)}">${text}</button>`;
  const canSignIn = !row.signingIn && !remote;
  const key = `${row.provider}:${row.account}`;
  const disabled = row.signingIn || row.state === 'checking' || changing.has(key);
  const attrs = `data-provider="${esc(row.provider)}" data-account="${esc(row.account)}"${disabled ? ' disabled' : ''}`;
  // Gemini signs in and out through agy; it has no folder to name or remove.
  if (row.builtin) {
    return {
      tone, text, pulse: Boolean(row.signingIn || row.state === 'checking'), reconnect: '', rename: '', remove: '',
      signIn: canSignIn && (row.state === 'signin' || row.state === 'error') ? signInButton('Sign in', 'Sign in to') : '',
      disconnect: remote || row.state !== 'ready' ? '' : `<button type="button" class="settings-btn-inline" data-account-action="disconnect" ${attrs} aria-label="Sign out of Antigravity CLI (agy)">Sign out</button>`,
    };
  }
  const editing = !remote && renaming === key;
  const inputId = `agent-account-name-${esc(row.provider)}-${esc(row.account)}`;
  const fallback = row.defaultLabel || row.label;
  return {
    key, tone, text, remote,
    pulse: Boolean(row.signingIn || row.state === 'checking'),
    signIn: canSignIn && (row.state === 'signin' || row.state === 'error') ? signInButton('Sign in', 'Sign in to') : '',
    // Reconnect runs the CLI's login over one that still works.
    reconnect: canSignIn && row.state === 'ready' ? signInButton('Reconnect', 'Reconnect', 'Reconnect account') : '',
    disconnect: !remote && ['ready', 'error'].includes(row.state)
      ? `<button type="button" class="settings-btn-inline" data-account-action="disconnect" ${attrs} aria-label="Disconnect ${esc(row.label)}">Disconnect</button>` : '',
    remove: !remote && (row.provider === 'claude' || row.provider === 'codex') && !isDefaultAccount(row)
      ? `<button type="button" class="settings-btn-inline" data-account-action="remove" ${attrs} aria-label="Remove ${esc(row.label)}">Remove</button>` : '',
    rename: remote || editing ? ''
      : `<button type="button" class="settings-btn-inline" data-account-rename data-provider="${esc(row.provider)}" data-account="${esc(row.account)}"${changing.has(key) ? ' disabled' : ''} aria-label="Rename ${esc(row.label)}">Rename</button>`,
    renameForm: editing ? `<div class="agent-account-rename" role="group" aria-label="Rename ${esc(row.label)}">
      <label for="${inputId}">Name</label>
      <div class="agent-account-rename-row">
        <input id="${inputId}" data-account-rename-input data-provider="${esc(row.provider)}" data-account="${esc(row.account)}" value="${esc(row.renamed ? row.label : '')}" maxlength="${NAME_MAX}" placeholder="${esc(fallback)}" autocomplete="off" aria-describedby="${inputId}-hint">
        <button type="button" class="settings-btn-inline" data-account-rename-save ${attrs}>Save name</button>
        <button type="button" class="settings-btn-inline" data-account-rename-cancel ${attrs}>Cancel</button>
      </div>
      <p class="settings-hint" id="${inputId}-hint">Leave it empty to use ${esc(fallback)}.</p>
    </div>` : '',
  };
}

// A missing CLI's install command, with Copy and the vendor's guide, or the
// guide alone for a CLI with no one-line installer (agy). Only the host can
// install, so a paired browser shows the sentence alone.
const accountInstall = row => (row.state === 'missing' && !window.ORC_INSTANCE?.remote && (row.install?.command || row.install?.guide) ? row.install : null);
// What a row says about itself, with the step its install command asks for.
function accountDetailText(row) {
  return accountInstall(row)?.command ? `${row.detail || ''} Run this in a terminal, then check again.`.trim() : row.detail;
}
function accountInstallHtml(row) {
  const install = accountInstall(row);
  if (!install) return '';
  const link = /^https:\/\//.test(install.guide || '') ? install.guide : '';
  if (!install.command) {
    return link ? `<div class="agent-account-install"><a href="${esc(link)}" target="_blank" rel="noopener">How to install agy</a><button type="button" class="settings-btn-inline" data-accounts-refresh data-track="Check agy again">Check again</button></div>` : '';
  }
  const guide = link ? `<a href="${esc(link)}" target="_blank" rel="noopener">Install guide</a>` : '';
  return `<div class="agent-account-install"><code translate="no">${esc(install.command)}</code><orc-copy-button variant="ghost" size="compact" value="${esc(install.command)}" aria-label="${esc(`Copy the ${row.provider === 'codex' ? 'Codex' : 'Claude Code'} install command`)}">Copy</orc-copy-button>${guide}</div>`;
}

function accountHtml(row) {
  if (row.builtin) return builtinAccountHtml(row);
  const parts = accountParts(row);
  const who = [row.email ? `<span translate="no">${esc(row.email)}</span>` : '',
    row.plan ? `<span class="agent-account-plan" translate="no">${esc(row.plan)}</span>` : ''].join('');
  const detail = row.detail && row.state !== 'ready' ? `<p class="settings-hint">${esc(accountDetailText(row))}</p>` : '';
  // A CLI that is not installed has nothing to name yet: its row offers the install.
  const keep = `${parts.signIn}${row.state === 'missing' ? '' : parts.rename}${parts.reconnect}`;
  const leave = `${parts.disconnect}${parts.remove}`;
  return `<li class="agent-account" data-provider="${esc(row.provider)}" data-account="${esc(row.account)}" data-settings-anchor="${esc(parts.key)}" data-account-row aria-labelledby="agent-account-${esc(row.provider)}-${esc(row.account)}">
    ${accountHeadHtml(row, parts.tone, parts.text, parts.pulse)}
    ${who ? `<p class="agent-account-who">${who}</p>` : ''}
    ${detail}
    ${accountInstallHtml(row)}
    ${row.state === 'missing' ? '' : accountFactsHtml(row)}
    ${defaultLoginNoteHtml(row)}
    ${parts.renameForm}
    ${keep || leave ? `<div class="agent-account-actions">
      ${keep ? `<div class="lan-actions">${keep}</div>` : ''}
      ${leave ? `<div class="lan-actions agent-account-leave">${leave}</div>` : ''}
    </div>` : ''}
    ${parts.remote && row.state !== 'ready' ? '<p class="settings-hint">Manage on the host machine.</p>' : ''}
  </li>`;
}

const ADD_ACCOUNT_CONFIG = {
  claude: {
    button: 'Add a Claude subscription',
    hint: 'For a second Claude plan. Orc gives it its own folder and opens Claude Code’s sign-in.',
  },
  codex: {
    button: 'Add a Codex account',
    hint: 'For a second Codex login. Orc gives it its own folder and opens Codex’s sign-in.',
  },
};

function addAccountButtonHtml(provider = 'claude', describedBy = '') {
  const copy = ADD_ACCOUNT_CONFIG[provider] || ADD_ACCOUNT_CONFIG.claude;
  return `<button type="button" class="settings-btn-inline agent-account-add" data-account-add-submit="${esc(provider)}"${describedBy ? ` aria-describedby="${describedBy}"` : ` title="${esc(copy.hint)}"`}><span class="agent-account-mark" aria-hidden="true">${harnessMark(provider)?.[1] || ''}</span>${esc(copy.button)}</button>`;
}

const addClaudeButtonHtml = (describedBy = '') => addAccountButtonHtml('claude', describedBy);

// The logins Orc stopped listing, to restore or to sign out and forget.
function removedAccountsHtml(idPrefix, rows = [], hidden = !rows.length) {
  return `<div class="agent-account-removed" role="group" aria-labelledby="${idPrefix}-removed-label" data-accounts-removed${hidden ? ' hidden' : ''}>
      <h4 id="${idPrefix}-removed-label">Removed from Orc</h4>
      <p class="settings-hint">Still signed in on this computer. Restore one to list it again, or use × to sign it out and forget it.</p>
      <ul class="agent-account-removed-list" data-accounts-removed-list>${rows.map(removedHtml).join('')}</ul>
    </div>`;
}

// The welcome view's list of sign-ins.
export function agentAccountsHtml(idPrefix) {
  const remote = !!window.ORC_INSTANCE?.remote;
  return `<div class="agent-accounts" data-agent-accounts>
    <ul class="agent-account-list" id="${idPrefix}-list" aria-busy="true"><li class="settings-note">Checking accounts…</li></ul>
    <div class="agent-accounts-foot">
      ${remote ? '' : `${addAccountButtonHtml('claude', `${idPrefix}-add-hint`)}${addAccountButtonHtml('codex', `${idPrefix}-add-hint`)}`}
      <button type="button" class="settings-btn-inline agent-accounts-refresh" data-accounts-refresh><svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9"/><path d="M13.5 2.5v3h-3"/></svg>Check again</button>
    </div>
    ${remote ? '<p class="settings-hint">Manage on the host machine to sign in or add an account.</p>' : `<p class="settings-hint" id="${idPrefix}-add-hint">For a second login, Orc gives it its own folder and opens that CLI’s sign-in.</p>
    ${removedAccountsHtml(idPrefix)}`}
    <p class="settings-note" data-accounts-status role="status" aria-live="polite"></p>
  </div>`;
}

export const agentAccounts = () => accountsSnapshot;
// A card shut over a half-typed name gives the name up.
export function cancelAccountRename(key) {
  if (renaming === key) renaming = null;
}
export { accountDetailText, accountFactsHtml, defaultLoginNoteHtml, accountFolderHtml, accountInstallHtml, accountParts, accountStateHtml, addAccountButtonHtml, addClaudeButtonHtml, removedAccountsHtml };

const FOCUS_ATTRS = ['data-account-rename-input', 'data-account-rename-save',
  'data-account-rename-cancel', 'data-account-rename', 'data-account-restore', 'data-account-sign-in', 'data-account-row'];

function removedHtml(row) {
  const key = `${row.provider}:${row.account}`;
  const attrs = `data-provider="${esc(row.provider)}" data-account="${esc(row.account)}"${changing.has(key) ? ' disabled' : ''}`;
  return `<li>${accountNameHtml(row)}
      ${accountFolderHtml(row)}
      <button type="button" class="settings-btn-inline" data-account-restore ${attrs} aria-label="Restore ${esc(row.label)}">Restore</button>
      <button type="button" class="settings-btn-inline agent-account-forget" data-account-action="forget" ${attrs} aria-label="Forget ${esc(row.label)}" title="Sign out and forget"><svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/></svg></button>
    </li>`;
}

function paintAccounts() {
  for (const host of [...hosts]) {
    if (!host.isConnected) { hosts.delete(host); continue; }
    const list = host.querySelector('.agent-account-list');
    // Settings' login cards have no list: they redraw on the event below.
    if (!accountsSnapshot || !list) continue;
    const active = host.contains(document.activeElement) ? document.activeElement : null;
    const focused = active?.dataset?.account;
    const attr = FOCUS_ATTRS.find(name => active?.hasAttribute(name)) || 'data-account-sign-in';
    const control = active?.dataset?.accountAction ? `[data-account-action="${active.dataset.accountAction}"]` : `[${attr}]`;
    // A poll repaints the list, so a half-typed name is carried across it.
    const draft = list.querySelector('[data-account-rename-input]');
    const typed = draft && { value: draft.value, start: draft.selectionStart, end: draft.selectionEnd };
    // The welcome screen offers Claude and Codex; it shows Gemini only once agy is signed in.
    list.innerHTML = accountsSnapshot.accounts.filter(row => !row.builtin || row.state === 'ready').map(accountHtml).join('');
    list.setAttribute('aria-busy', String(!!accountsSnapshot.refreshing));
    const input = list.querySelector('[data-account-rename-input]');
    if (typed && input) {
      input.value = typed.value;
      input.setSelectionRange(typed.start, typed.end);
    }
    const removed = host.querySelector('[data-accounts-removed]');
    if (removed) {
      const rows = accountsSnapshot.removed || [];
      removed.hidden = !rows.length;
      removed.querySelector('[data-accounts-removed-list]').innerHTML = rows.map(removedHtml).join('');
    }
    if (focused) {
      const next = host.querySelector(`${control}[data-account="${CSS.escape(focused)}"][data-provider="${CSS.escape(active.dataset.provider)}"]`) || host.querySelector('[data-accounts-refresh]');
      if (next?.hasAttribute('data-account-row')) focusTemporarily(next, { preventScroll: true });
      else next?.focus();
    }
  }
  const claudeRows = (accountsSnapshot?.accounts || []).filter(row => row.provider === 'claude');
  if (claudeRows.some(row => row.state === 'ready')) setClaudeSignedIn(true);
  else if (claudeRows.length && claudeRows.every(row => row.state === 'signin' || row.state === 'missing')) setClaudeSignedIn(false);
  const codexRow = accountsSnapshot?.accounts?.find(row => row.provider === 'codex');
  if (codexRow?.state === 'ready') setCodexSignedIn(true);
  else if (codexRow && (codexRow.state === 'signin' || codexRow.state === 'missing')) setCodexSignedIn(false);
  document.dispatchEvent(new CustomEvent('orc:agent-accounts', { detail: accountsSnapshot }));
  const waiting = new Set((accountsSnapshot?.accounts || []).filter(row => row.signingIn).map(row => `${row.provider}:${row.account}`));
  const finished = [...signingIn].some(key => !waiting.has(key));
  signingIn = waiting;
  // A finished sign-in may have changed who the account is, so what was read for the old login is stale.
  if (finished) window.dispatchEvent(new Event('orc:account-sign-in'));
}

function scheduleAccountsPoll() {
  clearTimeout(pollTimer);
  const busy = accountsSnapshot && (accountsSnapshot.refreshing || accountsSnapshot.accounts.some(row => row.signingIn || row.state === 'checking'));
  if (busy && [...hosts].some(host => host.isConnected)) pollTimer = setTimeout(() => loadAgentAccounts().catch(scheduleAccountsPoll), POLL_MS);
}

// Only a fresh, conclusive account reply can change availability. Repainting
// a cached card must not undo a newer answer from the plugin poll.
function acceptAccounts(snapshot) {
  accountsSnapshot = snapshot;
  for (const harness of builtinHarnesses()) {
    const row = snapshot.accounts.find(entry => entry.provider === harness.id);
    if (row?.state === 'ready') setBuiltinSignedIn(harness.id, true);
    else if (row?.state === 'signin' || row?.state === 'missing') setBuiltinSignedIn(harness.id, false);
  }
  paintAccounts();
  scheduleAccountsPoll();
}

// A background check can finish after Settings has stopped polling.
window.addEventListener('orc-plugins-changed', () => {
  const changed = builtinHarnesses().some(harness => {
    const row = accountsSnapshot?.accounts.find(entry => entry.provider === harness.id);
    return row && typeof harness.signedIn === 'boolean' && (row.state === 'ready') !== harness.signedIn;
  });
  if (changed && [...hosts].some(host => host.isConnected)) loadAgentAccounts().catch(scheduleAccountsPoll);
});

export async function loadAgentAccounts(refresh = false) {
  // An older poll cannot undo a newer poll or a successful account change.
  const revision = ++accountRevision;
  const harnesses = builtinHarnesses();
  const response = await fetch(`/api/agent-accounts${refresh ? '?refresh=1' : ''}`, { cache: 'no-store' });
  if (!response.ok) throw new Error('Could not read agent accounts.');
  const snapshot = await response.json();
  if (revision !== accountRevision) return accountsSnapshot;
  if (harnesses.length && harnesses !== builtinHarnesses()) return loadAgentAccounts();
  acceptAccounts(snapshot);
  return accountsSnapshot;
}

async function postAccountAction(action, body) {
  const response = await fetch(`/api/agent-accounts/${action}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Could not update the agent account.');
  accountRevision++;
  acceptAccounts(data);
  return data;
}

// Resolves true only for the confirm button; Cancel, Escape and any other close resolve false.
const ACCOUNT_CHANGES = {
  agy: { verb: 'Sign out of', ok: 'Sign out', done: 'Signed out of agy.',
    text: 'This clears the saved Antigravity CLI (agy) sign-in on this computer, including in Terminal. To use Gemini again, select Sign in on its card.' },
  disconnect: { verb: 'Disconnect', ok: 'Disconnect login', done: 'Login disconnected. You can sign in with another account.',
    text: 'This signs this login out of the CLI on this computer. You can sign in with another account afterward.' },
  remove: { verb: 'Remove', ok: 'Remove from Orc', done: 'Account removed from Orc. Its files and login are preserved, and you can restore it below.',
    text: 'Orc stops listing this account. Its login and files stay on this computer, and you can restore it from this list.' },
  forget: { verb: 'Forget', ok: 'Sign out and forget', done: 'Account signed out and forgotten.',
    text: 'This signs the account out of Claude Code and takes it off this list, so it can no longer be restored. Its folder and transcripts stay on this computer.' },
};

function confirmAccountChange(change, label) {
  const dialog = $('account-confirm-dialog');
  dialog.setAttribute('heading', `${change.verb} ${label}?`);
  $('account-confirm-desc').textContent = change.text;
  $('account-confirm-ok').textContent = change.ok;
  return new Promise(resolve => {
    let confirmed = false;
    $('account-confirm-ok').onclick = () => { confirmed = true; dialog.close(); };
    $('account-confirm-cancel').onclick = () => dialog.close();
    dialog.addEventListener('close', () => resolve(confirmed), { once: true });
    dialog.show();
  });
}

const SIGN_IN_NOTE = 'Finish signing in in the browser or Terminal window that opened. This updates on its own.';
const RECONNECT_NOTE = 'Finish signing in in the browser or Terminal window that opened. The current login stays until you do.';

export function mountAgentAccounts(host) {
  if (!host || host.dataset.mounted) return;
  host.dataset.mounted = '1';
  hosts.add(host);
  const status = host.querySelector('[data-accounts-status]');
  const say = (text, tone = '') => { status.className = `settings-note${tone ? ' ' + tone : ''}`; status.textContent = text; };
  const rowButton = (attr, provider, account) =>
    host.querySelector(`[${attr}][data-account="${CSS.escape(account)}"][data-provider="${CSS.escape(provider)}"]`);
  const saveName = async (provider, account) => {
    const key = `${provider}:${account}`;
    const input = rowButton('data-account-rename-input', provider, account);
    if (!input || changing.has(key)) return;
    changing.add(key);
    try {
      await postAccountAction('rename', { provider, account, name: input.value });
      renaming = null;
      say('Name saved.');
      window.dispatchEvent(new Event('orc:account-names'));
    } catch (error) {
      say(error.message, 'error');
    } finally {
      changing.delete(key);
      paintAccounts();
      (rowButton('data-account-rename-input', provider, account) || rowButton('data-account-rename', provider, account)
        || host.querySelector('[data-accounts-refresh]'))?.focus();
    }
  };
  host.addEventListener('keydown', event => {
    const input = event.target.closest('[data-account-rename-input]');
    if (!input || event.isComposing) return;
    const { provider, account } = input.dataset;
    if (event.key === 'Enter') {
      event.preventDefault();
      saveName(provider, account);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      renaming = null;
      paintAccounts();
      rowButton('data-account-rename', provider, account)?.focus();
    }
  });
  host.addEventListener('click', async event => {
    const naming = event.target.closest('[data-account-rename], [data-account-rename-save], [data-account-rename-cancel]');
    if (naming) {
      const { provider, account } = naming.dataset;
      if (naming.hasAttribute('data-account-rename-save')) return saveName(provider, account);
      const open = naming.hasAttribute('data-account-rename');
      renaming = open ? `${provider}:${account}` : null;
      paintAccounts();
      const target = rowButton(open ? 'data-account-rename-input' : 'data-account-rename', provider, account);
      target?.focus();
      if (open) target?.select();
      return;
    }
    const restore = event.target.closest('[data-account-restore]');
    if (restore) {
      const { provider, account } = restore.dataset;
      const key = `${provider}:${account}`;
      if (changing.has(key)) return;
      changing.add(key);
      try {
        await postAccountAction('restore', { provider, account });
        say('Account restored.');
        window.dispatchEvent(new Event('orc:account-sign-in'));
      } catch (error) {
        say(error.message, 'error');
      } finally {
        changing.delete(key);
        paintAccounts();
        (rowButton('data-account-rename', provider, account) || host.querySelector('[data-accounts-refresh]'))?.focus();
      }
      return;
    }
    const choice = event.target.closest('[data-account-action]');
    if (choice) {
      const { provider, account, accountAction: action } = choice.dataset;
      const key = `${provider}:${account}`;
      if (changing.has(key)) return;
      const label = [...accountsSnapshot?.accounts || [], ...accountsSnapshot?.removed || []]
        .find(row => row.provider === provider && row.account === account)?.label || account;
      const agy = provider === 'gemini' && action === 'disconnect';
      const change = agy ? ACCOUNT_CHANGES.agy : ACCOUNT_CHANGES[action];
      const confirmed = await confirmAccountChange(change, agy ? 'Antigravity CLI (agy)' : label);
      // The list repaints on every poll, so the button that opened the dialog may be gone.
      const refocus = () => (host.querySelector(`[data-account-action="${action}"][data-provider="${CSS.escape(provider)}"][data-account="${CSS.escape(account)}"]:not([disabled])`)
        || host.querySelector(`[data-account-sign-in][data-provider="${CSS.escape(provider)}"][data-account="${CSS.escape(account)}"]`)
        || host.querySelector('[data-accounts-refresh]'))?.focus();
      if (!confirmed) { refocus(); return; }
      changing.add(key);
      paintAccounts();
      try {
        await postAccountAction(action, { provider, account });
        say(change.done);
        // What usage read for this login no longer holds, as after a sign-in.
        window.dispatchEvent(new Event('orc:account-sign-in'));
      } catch (error) {
        say(error.message, 'error');
      } finally {
        changing.delete(key);
        paintAccounts();
        refocus();
      }
      return;
    }
    const signIn = event.target.closest('[data-account-sign-in]');
    const refresh = event.target.closest('[data-accounts-refresh]');
    const add = event.target.closest('[data-account-add-submit]');
    if (!signIn && !refresh && !add) return;
    const button = signIn || refresh || add;
    const held = document.activeElement === button;
    button.disabled = true;
    try {
      if (add) {
        const provider = add.dataset.accountAddSubmit || 'claude';
        await postAccountAction('add', provider === 'claude' ? {} : { provider });
        say(SIGN_IN_NOTE);
      } else if (signIn) {
        const { provider, account } = signIn.dataset;
        const reconnect = accountsSnapshot?.accounts.some(row => row.provider === provider && row.account === account && row.state === 'ready');
        await postAccountAction('sign-in', { provider, account });
        say(reconnect ? RECONNECT_NOTE : SIGN_IN_NOTE);
      } else {
        say('Checking…');
        await loadAgentAccounts(true);
        say('');
        announce('Accounts checked');
      }
    } catch (error) {
      say(error.message, 'error');
    } finally {
      if (button.isConnected) {
        button.disabled = false;
        // Disabling a focused button drops focus to the page; hand it back unless it has moved on.
        if (held && (!document.activeElement || document.activeElement === document.body)) button.focus();
      }
    }
  });
  if (accountsSnapshot) paintAccounts();
  loadAgentAccounts().catch(error => say(error.message, 'error'));
}

// ---------- #welcome: the first-run landing ----------
// Three steps to a first run: an agent to do the work, a project to do it
// in, and GitHub CLI for Open PR. A finished step folds to one line. Settings
// sync from another computer waits behind a link in step 2.

const PROVIDER_NAMES = { claude: 'Claude', codex: 'Codex', gemini: 'Gemini' };
const CHEVRON = '<svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 2.5 8 6l-3.5 3.5"/></svg>';
const REFRESH_ICON = '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9"/><path d="M13.5 2.5v3h-3"/></svg>';
// null while unknown; agents: whether one is signed in, projects: the
// configured project keys, github: GitHub CLI status from /api/integrations.
const welcome = { agents: null, accounts: [], projects: null, changingAgents: false, github: null, githubError: null };
let welcomeGithubTimer = null;

const listText = names => names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
const projectCount = data => Object.keys(data?.config?.repos || {}).length;

function welcomeGithubRowHtml(github, errorText = null) {
  const remote = !!window.ORC_INSTANCE?.remote;
  const state = errorText ? 'error' : githubCliState(github);
  if (state === 'checking') {
    return '<li class="settings-note">Checking GitHub CLI…</li>';
  }
  const [tone, text] = state === 'signingIn'
    ? ['yellow', 'Waiting for sign-in…']
    : STATE_TEXT[state] || STATE_TEXT.error;
  const pulse = state === 'signingIn';
  const head = `<span class="agent-account-mark" aria-hidden="true">${GITHUB_MARK_SVG}</span>
    <div class="agent-account-head">
      <h4 id="welcome-github-cli-title" class="agent-account-title">GitHub CLI</h4>
      ${accountStateHtml(tone, text, pulse)}
    </div>`;
  let detail = '';
  let commandRow = '';
  let actions = '';
  if (state === 'error') {
    detail = `<p class="settings-hint">${esc(errorText)}</p>`;
  } else if (state === 'missing') {
    if (remote) {
      detail = `<p class="settings-hint">The GitHub CLI is not on this computer. Install it on the host machine from <a href="${GITHUB_CLI_GUIDE}" target="_blank" rel="noopener noreferrer">cli.github.com</a>.</p>`;
    } else {
      const cmd = githubCliInstallCommand(github);
      detail = '<p class="settings-hint">The GitHub CLI is not on this computer. Install it in a terminal, then check again.</p>';
      commandRow = `<div class="agent-account-install"><code translate="no">${esc(cmd)}</code><orc-copy-button variant="ghost" size="compact" value="${esc(cmd)}" aria-label="Copy the GitHub CLI install command">Copy</orc-copy-button><a href="${GITHUB_CLI_GUIDE}" target="_blank" rel="noopener noreferrer">cli.github.com</a></div>`;
    }
  } else if (state === 'signingIn') {
    detail = '<p class="settings-hint">Finish signing in in the Terminal window that opened. This updates on its own.</p>';
  } else if (state === 'ready') {
    detail = `<p class="settings-hint">Signed in as <b translate="no">${esc(github.login)}</b>.</p>`;
  } else {
    detail = '<p class="settings-hint">Sign in to open pull requests and check their status from Orc.</p>';
    if (remote) {
      detail += '<p class="settings-hint">Manage on the host machine.</p>';
    } else {
      commandRow = '<div class="agent-account-install"><code translate="no">gh auth login</code><orc-copy-button variant="ghost" size="compact" value="gh auth login" aria-label="Copy the GitHub CLI sign-in command">Copy</orc-copy-button></div>';
      actions = '<div class="agent-account-actions"><div class="lan-actions"><button type="button" class="settings-btn-inline agent-account-primary" data-gh-action="sign-in" aria-label="Sign in to GitHub CLI">Sign in</button></div></div>';
    }
  }
  return `<li class="agent-account" data-github-cli-row aria-labelledby="welcome-github-cli-title">
    ${head}${detail}${commandRow}${actions}
  </li>`;
}

function welcomeSteps() {
  return `<li class="welcome-step" id="welcome-step-agents">
      <div class="welcome-done" data-welcome-done hidden>
        <h3>Connect your agents</h3>
        <p class="settings-hint" id="welcome-agents-summary"></p>
        <button type="button" class="settings-btn-inline" id="welcome-agents-change" aria-describedby="welcome-agents-summary">Change</button>
      </div>
      <div class="welcome-step-body" data-welcome-body>
        <h3 id="welcome-agents-title">Connect your agents</h3>
        <p class="settings-hint">Orc runs your work through an agent’s command-line tool. Sign in to Claude Code, Codex or both.</p>
        ${agentAccountsHtml('welcome-accounts')}
      </div>
    </li>
    <li class="welcome-step" id="welcome-step-project">
      <div class="welcome-done" data-welcome-done hidden>
        <h3>Add your first project</h3>
        <p class="settings-hint" id="welcome-project-summary"></p>
      </div>
      <div class="welcome-step-body" data-welcome-body>
        <h3>Add your first project</h3>
        <p class="settings-hint">Orc plans and builds inside a folder on this computer, usually a Git checkout. Pick the one you want to work in first.</p>
        <div class="welcome-project"><button type="button" class="settings-btn-inline welcome-primary" id="welcome-add-project">Add a project</button></div>
      </div>
      <button type="button" class="welcome-restore" id="welcome-restore-toggle" aria-expanded="false" aria-controls="welcome-restore-panel">${CHEVRON}Used Orc on another computer? Restore your projects and settings</button>
      <div class="welcome-restore-panel" id="welcome-restore-panel" hidden>
        <p class="settings-hint">Your settings live in your own Cloudflare Worker under your GitHub account, and your phone signs in with GitHub instead of a code. Skip this if you haven’t set up the Worker.</p>
        ${githubAccountHtml('welcome-github')}
        <p class="settings-hint" id="welcome-restore" role="status">Signing in brings back the projects, sounds and power mode you saved from another computer.</p>
      </div>
    </li>
    <li class="welcome-step" id="welcome-step-github">
      <div class="welcome-done" data-welcome-done hidden>
        <h3>Connect GitHub</h3>
        <p class="settings-hint" id="welcome-github-summary"></p>
      </div>
      <div class="welcome-step-body" data-welcome-body>
        <h3>Connect GitHub</h3>
        <p class="settings-hint">Orc opens pull requests through the GitHub CLI (gh) by default. Sign in to open PRs from Ship, or change the default Ship action in <a href="#settings/projects/ship-action">Settings</a>.</p>
        <div class="agent-accounts" data-github-cli>
          <ul class="agent-account-list" id="welcome-github-cli-list" aria-busy="true">${welcomeGithubRowHtml(null)}</ul>
          <div class="agent-accounts-foot">
            <button type="button" class="settings-btn-inline agent-accounts-refresh" data-gh-action="check">${REFRESH_ICON}Check again</button>
          </div>
          <p class="settings-note" data-gh-status role="status" aria-live="polite"></p>
        </div>
      </div>
    </li>`;
}

// Folds a finished step to its one line. Focus inside a step that folds moves
// on to the next thing to do.
function foldWelcomeStep(step, done) {
  const body = step.querySelector('[data-welcome-body]');
  if (body.hidden === done) return false;
  const held = done && body.contains(document.activeElement);
  body.hidden = done;
  step.querySelector('[data-welcome-done]').hidden = !done;
  step.classList.toggle('welcome-step-done', done);
  return held;
}

function scheduleWelcomeGithubPoll() {
  clearTimeout(welcomeGithubTimer);
  const view = $('welcome-view');
  if (welcome.github?.signingIn && view && !view.hidden) {
    welcomeGithubTimer = setTimeout(() => {
      loadGithubCli().catch(() => {});
    }, POLL_MS);
  }
}

function mountWelcomeGithubCli(host) {
  if (!host || host.dataset.mounted) return;
  host.dataset.mounted = '1';
  const status = host.querySelector('[data-gh-status]');
  const say = (text, tone = '') => {
    if (!status) return;
    status.className = `settings-note${tone ? ' ' + tone : ''}`;
    status.textContent = text;
  };
  host.addEventListener('click', async event => {
    const button = event.target.closest('[data-gh-action]');
    if (!button || button.disabled) return;
    const action = button.dataset.ghAction;
    const held = document.activeElement === button;
    button.disabled = true;
    try {
      if (action === 'sign-in') {
        await postGithubCliAction('sign-in');
        say('Finish signing in in the Terminal window that opened. This updates on its own.');
      } else {
        say('Checking…');
        await postGithubCliAction('check');
        say('');
        announce('GitHub CLI checked');
      }
    } catch (error) {
      say(error.message, 'error');
    } finally {
      if (button.isConnected) {
        button.disabled = false;
        if (held && (!document.activeElement || document.activeElement === document.body)) button.focus();
      }
    }
  });
}

function paintWelcomeGithub() {
  const list = $('welcome-github-cli-list');
  const step = $('welcome-step-github');
  if (!list || !step) return;
  const active = list.contains(document.activeElement) ? document.activeElement : null;
  const action = active?.dataset?.ghAction;
  list.innerHTML = welcomeGithubRowHtml(welcome.github, welcome.githubError);
  list.setAttribute('aria-busy', String(welcome.github === null && !welcome.githubError));
  if (action) list.querySelector(`[data-gh-action="${CSS.escape(action)}"]`)?.focus();
}

function paintWelcome() {
  if (!$('welcome-step-agents')) return;
  const ready = welcome.agents === true;
  const projects = welcome.projects || [];
  const names = [...new Set(welcome.accounts.filter(row => row.state === 'ready').map(row => PROVIDER_NAMES[row.provider] || row.label))];
  $('welcome-agents-summary').textContent = names.length ? `${listText(names)} ${names.length > 1 ? 'are' : 'is'} signed in.` : '';
  $('welcome-project-summary').textContent = projects.length === 1
    ? `${projects[0].replace(/\/+$/, '').split('/').pop()} is added.` : `${projects.length} projects are added.`;
  const ghReady = Boolean(welcome.github?.installed && welcome.github?.login);
  $('welcome-github-summary').textContent = ghReady ? `Signed in as ${welcome.github.login} through the GitHub CLI.` : '';
  paintWelcomeGithub();
  const heldAgents = foldWelcomeStep($('welcome-step-agents'), ready && !welcome.changingAgents);
  const heldProject = foldWelcomeStep($('welcome-step-project'), projects.length > 0);
  const heldGithub = foldWelcomeStep($('welcome-step-github'), ghReady);
  if (heldAgents) (projects.length ? $('welcome-continue') : $('welcome-add-project')).focus();
  if (heldProject || heldGithub) $('welcome-continue').focus();
  if (welcome.agents === null || welcome.projects === null) return;
  const left = [!ready && 'connect an agent', !projects.length && 'add a project'].filter(Boolean);
  const githubNeeded = welcome.github !== null && !ghReady;
  if (!left.length && githubNeeded) {
    $('welcome-lede').textContent = 'You’re ready for your first run. Connect GitHub to open pull requests, or change this later in Settings.';
    $('welcome-ready').textContent = 'Ready to start. Connect GitHub to open pull requests at Ship, or skip for now.';
  } else {
    $('welcome-lede').textContent = `${['You’re ready for your first run.', 'One step left before your first run.', 'Two steps to your first run.'][left.length]} You can change all of it later in Settings.`;
    $('welcome-ready').textContent = left.length ? `Left to do: ${left.join(' and ')}. You can still look around.` : 'You’re ready to start.';
  }
}

async function loadWelcomeProjects() {
  try {
    const data = await fetchConfigData({ fresh: true });
    welcome.projects = Object.keys(data?.config?.repos || {});
  } catch {
    welcome.projects ??= [];
  }
  paintWelcome();
}

export function showWelcome() {
  const view = $('welcome-view');
  for (const id of ['empty', 'head', 'tabs', 'version-banner', 'content', 'settings-view', 'changelog-view', 'new-view', 'stats-view', 'gallery-view', 'servers-view', 'bots-view', 'run-times']) {
    if ($(id)) $(id).hidden = true;
  }
  view.hidden = false;
  if (!view.childElementCount) {
    view.innerHTML = `<div class="welcome-wrap">
      <header class="welcome-head">
        <h2 id="welcome-title" tabindex="-1">Welcome to Orc</h2>
        <p id="welcome-lede">Two steps to your first run. You can change all of it later in Settings.</p>
      </header>
      <ol class="welcome-steps" data-welcome-steps>${welcomeSteps()}</ol>
      <div class="welcome-foot">
        <button type="button" class="welcome-continue" id="welcome-continue">Start using Orc</button>
        <p class="settings-note" id="welcome-ready" role="status" aria-live="polite"></p>
      </div>
    </div>`;
    $('welcome-continue').addEventListener('click', () => {
      try { localStorage.setItem(WELCOME_DONE_KEY, '1'); } catch {}
      location.hash = 'new';
    });
    $('welcome-agents-change').addEventListener('click', () => {
      welcome.changingAgents = true;
      paintWelcome();
      $('welcome-step-agents').querySelector('[data-welcome-body] button:not([disabled])')?.focus();
    });
    $('welcome-add-project').addEventListener('click', () => window.orcOpenAddProject?.());
    $('welcome-restore-toggle').addEventListener('click', event => {
      const panel = $('welcome-restore-panel');
      panel.hidden = !panel.hidden;
      event.currentTarget.setAttribute('aria-expanded', String(!panel.hidden));
    });
    document.addEventListener('orc:cloud-account', event => {
      const note = $('welcome-restore');
      const status = event.detail;
      if (note && status?.signedIn) note.textContent = syncText(status);
      // A restore can bring projects back.
      if (status?.signedIn && !$('welcome-view').hidden) loadWelcomeProjects();
    });
    document.addEventListener('orc:agent-accounts', event => {
      if (!event.detail) return;
      welcome.agents = Boolean(event.detail.anyReady);
      welcome.accounts = event.detail.accounts || [];
      paintWelcome();
    });
    document.addEventListener('orc:github-cli', event => {
      welcome.github = event.detail || null;
      welcome.githubError = null;
      paintWelcome();
      scheduleWelcomeGithubPoll();
    });
    document.addEventListener('orc:project-added', event => {
      const key = event.detail?.key;
      if (key && welcome.projects && !welcome.projects.includes(key)) welcome.projects = [...welcome.projects, key];
      paintWelcome();
    });
  }
  if (accountsSnapshot) {
    welcome.agents = Boolean(accountsSnapshot.anyReady);
    welcome.accounts = accountsSnapshot.accounts || [];
  }
  if (githubCliSnapshot()) {
    welcome.github = githubCliSnapshot();
  }
  view.querySelectorAll('[data-agent-accounts]').forEach(mountAgentAccounts);
  view.querySelectorAll('[data-github-account]').forEach(mountGithubAccount);
  view.querySelectorAll('[data-github-cli]').forEach(mountWelcomeGithubCli);
  loadWelcomeProjects();
  loadGithubCli().catch(error => {
    welcome.githubError = error.message || 'Could not check GitHub CLI.';
    paintWelcome();
  });
  document.dispatchEvent(new CustomEvent('orc:welcome-shown'));
  $('welcome-title').focus();
}

export function hideWelcome() {
  clearTimeout(welcomeGithubTimer);
  const view = $('welcome-view');
  if (view) view.hidden = true;
}

// Opens #welcome on a host with no runs and no projects, on every launch
// until the user chooses Start using Orc. It opens whether or not an agent is
// signed in: one that is folds to a line, and the project step still leads.
export async function maybeOpenWelcome({ hasRuns }) {
  if (window.ORC_INSTANCE?.remote || hasRuns) return false;
  try { if (localStorage.getItem(WELCOME_DONE_KEY)) return false; } catch {}
  try { if (projectCount(await fetchConfigData())) return false; } catch { return false; }
  if (location.hash === '#new' || !location.hash) location.hash = 'welcome';
  return true;
}
