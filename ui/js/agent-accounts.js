// Claude Code and Codex accounts, one per config folder, as each CLI reports
// its own sign-in, and Gemini's one agy login (ui/agent_accounts.py). Settings →
// Account draws each as a login card (account-logins.js) and Welcome as a row
// (welcome.js), from the same parts and the same click handling.
import { announce, esc } from './core.js';
import { confirmChange } from './confirm-change.js';
import { harnessMark } from './agent-marks.js';
import { builtinHarnesses, setBuiltinSignedIn, setClaudeSignedIn, setCodexSignedIn } from './harnesses.js';

const POLL_MS = 3000;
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

// What a login says about itself and what it offers, for the Settings card to
// lay out its own way.
function accountParts(row) {
  const [tone, text] = row.signingIn ? ['yellow', 'Waiting for sign-in…']
    : row.installing ? ['muted', row.outdated ? 'Updating…' : 'Installing…']
      : row.outdated ? ['yellow', 'Needs an update'] : STATE_TEXT[row.state] || STATE_TEXT.error;
  const remote = !!window.ORC_INSTANCE?.remote;
  const signInButton = (text, verb, track = '') => `<button type="button" class="settings-btn-inline${track ? '' : ' agent-account-primary'}" data-account-sign-in data-provider="${esc(row.provider)}" data-account="${esc(row.account)}"${track ? ` data-track="${track}"` : ''} aria-label="${esc(`${verb} ${row.label}`)}">${text}</button>`;
  const canSignIn = !row.signingIn && !remote;
  // While a sign-in is open, its button is the way out of it.
  const cancel = row.signingIn && !remote ? cancelSignInHtml(row, row.label) : '';
  const pulse = Boolean(row.signingIn || row.installing || row.state === 'checking');
  const key = `${row.provider}:${row.account}`;
  const disabled = row.signingIn || row.state === 'checking' || changing.has(key);
  const attrs = `data-provider="${esc(row.provider)}" data-account="${esc(row.account)}"${disabled ? ' disabled' : ''}`;
  // Gemini signs in and out through agy; it has no folder to name or remove.
  if (row.builtin) {
    return {
      tone, text, pulse, reconnect: '', rename: '', remove: '',
      signIn: canSignIn && (row.state === 'signin' || row.state === 'error') ? signInButton('Sign in', 'Sign in to') : cancel,
      disconnect: remote || row.state !== 'ready' ? '' : `<button type="button" class="settings-btn-inline" data-account-action="disconnect" ${attrs} aria-label="Sign out of Antigravity CLI (agy)">Sign out</button>`,
    };
  }
  const editing = !remote && renaming === key;
  const inputId = `agent-account-name-${esc(row.provider)}-${esc(row.account)}`;
  const fallback = row.defaultLabel || row.label;
  return {
    key, tone, text, remote, pulse,
    signIn: canSignIn && (row.state === 'signin' || row.state === 'error') ? signInButton('Sign in', 'Sign in to')
      : row.state === 'ready' ? '' : cancel,
    // Reconnect runs the CLI's login over one that still works.
    reconnect: row.state !== 'ready' ? '' : canSignIn ? signInButton('Reconnect', 'Reconnect', 'Reconnect account') : cancel,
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

const cancelSignInHtml = (row, name) => `<button type="button" class="settings-btn-inline" data-account-cancel data-provider="${esc(row.provider)}" data-account="${esc(row.account)}" data-track="Cancel sign-in" aria-label="${esc(`Cancel signing in to ${name}`)}">Cancel</button>`;

// What a missing CLI's row knows about installing it. Only the host can
// install, so a paired browser shows the sentence alone.
const accountInstall = row => (row.state === 'missing' && !row.installing && !window.ORC_INSTANCE?.remote ? row.install : null);
const accountDetailText = row => row.installing ? 'This can take a few minutes. It carries on if you leave this page.' : row.installFailed || row.detail;
function installButtonHtml(row, name) {
  const verb = row.outdated ? 'Update' : 'Install';
  return `<button type="button" class="settings-btn-inline agent-account-primary" data-account-install data-provider="${esc(row.provider)}" data-account="${esc(row.account)}" data-track="${verb} agent" aria-label="${esc(`${row.installFailed ? `Try again to ${verb.toLowerCase()}` : verb} ${name}`)}">${row.installFailed ? 'Try again' : verb}</button>`;
}
// The command and the maker's guide, for when Orc's Install or Update did not work.
function installByHandHtml(row) {
  const { command, guide } = row.install || {};
  if (!row.installFailed || !command) return '';
  return `<p class="settings-hint">Or paste this into a terminal:</p>
    <div class="agent-account-install"><code translate="no">${esc(command)}</code><orc-copy-button variant="ghost" size="compact" value="${esc(command)}" aria-label="Copy the ${row.outdated ? 'update' : 'install'} command">Copy</orc-copy-button>${installGuideHtml(guide, 'Install guide')}</div>`;
}
const installGuideHtml = (guide, text) => /^https:\/\//.test(guide || '') ? `<a href="${esc(guide)}" target="_blank" rel="noopener">${text}</a>` : '';
// Settings' way in for a missing CLI: Install, or agy's guide, since Google
// publishes no one-line installer for it.
function accountInstallHtml(row) {
  const install = accountInstall(row);
  if (!install) return '';
  if (!install.command) {
    const guide = installGuideHtml(install.guide, 'How to install agy');
    return guide && `<div class="agent-account-install">${guide}<button type="button" class="settings-btn-inline" data-accounts-refresh data-track="Check agy again">Check again</button></div>`;
  }
  return `<div class="agent-account-install">${installButtonHtml(row, row.provider === 'codex' ? 'Codex' : 'Claude Code')}</div>${installByHandHtml(row)}`;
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

function addAccountButtonHtml(provider = 'claude') {
  const copy = ADD_ACCOUNT_CONFIG[provider] || ADD_ACCOUNT_CONFIG.claude;
  return `<button type="button" class="settings-btn-inline agent-account-add" data-account-add-submit="${esc(provider)}" title="${esc(copy.hint)}"><span class="agent-account-mark" aria-hidden="true">${harnessMark(provider)?.[1] || ''}</span>${esc(copy.button)}</button>`;
}

// The logins Orc stopped listing, to restore or to sign out and forget.
function removedAccountsHtml(idPrefix, rows, hidden) {
  return `<div class="agent-account-removed" role="group" aria-labelledby="${idPrefix}-removed-label" data-accounts-removed${hidden ? ' hidden' : ''}>
      <h4 id="${idPrefix}-removed-label">Removed from Orc</h4>
      <p class="settings-hint">Still signed in on this computer. Restore one to list it again, or use × to sign it out and forget it.</p>
      <ul class="agent-account-removed-list" data-accounts-removed-list>${rows.map(removedHtml).join('')}</ul>
    </div>`;
}

export const agentAccounts = () => accountsSnapshot;
// A card shut over a half-typed name gives the name up.
export function cancelAccountRename(key) {
  if (renaming === key) renaming = null;
}
export { accountDetailText, accountFactsHtml, defaultLoginNoteHtml, accountFolderHtml, accountInstallHtml, accountParts, accountStateHtml, addAccountButtonHtml, cancelSignInHtml, installButtonHtml, installByHandHtml, removedAccountsHtml };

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

// Whether a page that shows accounts is still here to be kept current.
function watched() {
  for (const host of hosts) if (!host.isConnected) hosts.delete(host);
  return hosts.size > 0;
}

function scheduleAccountsPoll() {
  clearTimeout(pollTimer);
  const busy = !accountsSnapshot || accountsSnapshot.refreshing || accountsSnapshot.accounts.some(row => row.signingIn || row.installing || row.state === 'checking');
  if (busy && watched()) pollTimer = setTimeout(() => loadAgentAccounts().catch(() => {}), POLL_MS);
}

// Before a first answer a page has no account to show and nothing to press, so
// each one says that Orc is still trying.
const UNREAD_NOTE = 'Orc could not check your accounts. Trying again…';
function noteUnread(unread) {
  for (const host of hosts) {
    const status = host.querySelector('[data-accounts-status]');
    if ((status.textContent === UNREAD_NOTE) === unread) continue;
    status.className = `settings-note${unread ? ' error' : ''}`;
    status.textContent = unread ? UNREAD_NOTE : '';
  }
}

// Only a fresh, conclusive account reply can change availability. Repainting
// a cached card must not undo a newer answer from the plugin poll.
function acceptAccounts(snapshot) {
  accountsSnapshot = snapshot;
  noteUnread(false);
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
  if (changed && watched()) loadAgentAccounts().catch(() => {});
});

export async function loadAgentAccounts(refresh = false) {
  // An older poll cannot undo a newer poll or a successful account change.
  const revision = ++accountRevision;
  const harnesses = builtinHarnesses();
  const snapshot = await fetch(`/api/agent-accounts${refresh ? '?refresh=1' : ''}`, { cache: 'no-store' })
    .then(response => response.ok ? response.json() : null).catch(() => null);
  if (revision !== accountRevision) return accountsSnapshot;
  if (!snapshot) {
    if (!accountsSnapshot) noteUnread(true);
    scheduleAccountsPoll();
    throw new Error(accountsSnapshot ? 'Orc could not check your accounts.' : UNREAD_NOTE);
  }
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

const confirmAccountChange = (change, label) => confirmChange({ heading: `${change.verb} ${label}?`, text: change.text, ok: change.ok });

export const SIGN_IN_NOTE = 'Finish signing in in the browser or Terminal window that opened. This updates on its own.';
const RECONNECT_NOTE = 'Finish signing in in the browser or Terminal window that opened. The current login stays until you do.';

export function mountAgentAccounts(host) {
  if (!host || host.dataset.mounted) return;
  host.dataset.mounted = '1';
  hosts.add(host);
  const status = host.querySelector('[data-accounts-status]');
  const say = (text, tone = '') => { status.className = `settings-note${tone ? ' ' + tone : ''}`; status.textContent = text; };
  // The login that is waiting shows how to finish, so only a screen reader is told here.
  const sayWaiting = () => { say(''); announce(SIGN_IN_NOTE); };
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
    const press = event.target.closest('[data-account-install], [data-account-cancel]');
    const signIn = event.target.closest('[data-account-sign-in]');
    const refresh = event.target.closest('[data-accounts-refresh]');
    const add = event.target.closest('[data-account-add-submit]');
    const button = press || signIn || refresh || add;
    if (!button || button.getAttribute('aria-disabled') === 'true') return;
    // Not `disabled`, which drops the focus that the next redraw hands on.
    button.setAttribute('aria-disabled', 'true');
    try {
      if (press) {
        const { provider, account } = press.dataset;
        await postAccountAction(press.hasAttribute('data-account-install') ? 'install' : 'cancel-sign-in', { provider, account });
        say('');
      } else if (add) {
        const provider = add.dataset.accountAddSubmit || 'claude';
        await postAccountAction('add', provider === 'claude' ? {} : { provider });
        sayWaiting();
      } else if (signIn) {
        const { provider, account } = signIn.dataset;
        const reconnect = accountsSnapshot?.accounts.some(row => row.provider === provider && row.account === account && row.state === 'ready');
        await postAccountAction('sign-in', { provider, account });
        if (reconnect) {
          // This one still works, so it goes on showing its usage instead.
          say(RECONNECT_NOTE);
          window.addEventListener('orc:account-sign-in', () => { if (status.textContent === RECONNECT_NOTE) say(''); }, { once: true });
        } else sayWaiting();
      } else {
        // The Agents heading says Checking… beside this button, where a line here would push every card down.
        await loadAgentAccounts(true);
        say('');
        announce('Accounts checked');
      }
    } catch (error) {
      say(error.message, 'error');
    } finally {
      button.removeAttribute('aria-disabled');
    }
  });
  if (accountsSnapshot) paintAccounts();
  loadAgentAccounts().catch(error => say(error.message, 'error'));
}
