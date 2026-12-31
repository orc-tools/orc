// Settings → Account: one card per login, under its agent's heading. A card
// joins what three checks know about the login: the CLI's own sign-in
// (agent-accounts.js), what its plan has left (provider-usage.js) and, in the
// heading, whether the installed CLI still works with Orc (cli-compat.js).
// Each check polls on its own, so any of them redraws the cards. Settings
// search (settings-search.js) lands on three anchors here: `usage` on the bar,
// `agents` on the modules and `cli-compat` on Claude Code's module.
import { $, esc, focusTemporarily } from './core.js';
import { harnessMark } from './agent-marks.js';
import { accountDetailText, accountFactsHtml, defaultLoginNoteHtml, accountFolderHtml, accountInstallHtml, accountParts, accountStateHtml, addAccountButtonHtml, agentAccounts, cancelAccountRename, mountAgentAccounts, removedAccountsHtml, SIGN_IN_NOTE } from './agent-accounts.js';
import { checkCliCompatNow, cliCompatCheckError, cliCompatCheckedText, cliCompatHeadingHtml, cliCompatLines, cliCompatStatus, cliCompatTextHtml, refreshCliCompat } from './cli-compat.js';
import { allowanceHtml, hideUsage, isPluginUsage, mountUsageSettings, refreshProviderUsage, showSidebarUsage, usageExhausted, usageHidden, usageLoginKey, usageMeterHtml, usageName, usageSnapshot, usageStripHtml, usageWaitingHtml, usageWindowsHtml } from './provider-usage.js';
import { scheduleSettingsSave, settingsAnchorFromHash } from './settings.js';
import { settingsSectionGroupHtml } from './settings-sections.js';
import { settingsViewActive } from './settings-state.js';

// Where each agent's three checks meet: `accounts` is its provider in
// /api/agent-accounts, `usage` its provider in /api/provider-usage and `cli`
// its name in /api/harness-compat. Gemini is built in but signs in through
// Antigravity CLI (agy), whose name its usage row keeps, and has one login.
const AGENTS = [
  { id: 'claude', label: 'Claude Code', accounts: 'claude', usage: 'claude', cli: 'claude' },
  { id: 'codex', label: 'Codex', accounts: 'codex', usage: 'codex', cli: 'codex' },
  { id: 'gemini', label: 'Gemini', accounts: 'gemini', usage: 'agy', cli: 'gemini', single: true },
];

const STATE_HINT = {
  signin: () => 'Sign in to see what this login has left and to run on it.',
  error: () => 'Orc could not check this login. Sign in again, or check everything again.',
  missing: agent => `${agent.label} is not installed on this computer.`,
  checking: () => 'Checking this login…',
};
const SHOW_USAGE_HINT = 'Also shows what each login has left at the foot of the sidebar. Saved on this computer only: your other computers keep their own answer.';
const CHEVRON = '<svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5"/></svg>';

let root = null;
// Cards start closed. These survive every redraw, as the name and renewal
// drafts do in their own modules.
const openLogins = new Set();
const showRemoved = new Set();
let anchored = null;
const painted = new WeakMap();

const remote = () => !!window.ORC_INSTANCE?.remote;
const domId = key => `login-${key.replace(/[^\w-]/g, '-')}`;

// innerHTML only when the markup changed, so a poll that found nothing new
// leaves focus, hover and a half-read tooltip alone.
function setHtml(element, html) {
  if (!element || painted.get(element) === html) return;
  painted.set(element, html);
  element.innerHTML = html;
}

function codexFastModeHtml(ui) {
  const offered = ui.offerFastMode !== false;
  return `<div class="settings-dependent" data-settings-anchor="fast-mode">
    <orc-switch class="settings-check" id="set-offer-fast" name="set-offer-fast" label="Offer Fast mode" aria-describedby="hint-offer-fast" ${offered ? 'checked' : ''}></orc-switch>
    <p class="settings-hint" id="hint-offer-fast">Codex replies faster and uses more of your plan.</p>
    <orc-checkbox id="set-default-fast" name="set-default-fast" label="Use Fast mode by default" ${ui.defaultFastMode === true ? 'checked' : ''} ${offered ? '' : 'disabled'}></orc-checkbox>
  </div>`;
}

function moduleShellHtml(agent, ui) {
  const first = agent.id === 'claude';
  return `<div class="settings-card login-module" data-login-agent="${agent.id}" data-section-icon="agent:${agent.id}" data-settings-anchor="${first ? 'cli-compat' : agent.id}">
    <fieldset class="settings-fieldset"${first ? ' data-settings-anchor="agents"' : ''}>
      <legend class="settings-label">${esc(agent.label)}</legend>
      <p class="login-module-cli" data-login-cli data-cli-compat-cli="${agent.cli}"></p>
      <div class="login-module-body" data-login-body><p class="settings-note">Checking…</p></div>
      ${agent.id === 'codex' ? codexFastModeHtml(ui) : ''}
    </fieldset>
  </div>`;
}

// The Agents group: what needs the user and the one check for everything lead
// it, then a card per agent, then what the plans outside them have left.
export function accountLoginsHtml(ui) {
  return settingsSectionGroupHtml('account-agents', 'Agents', `
    <p class="settings-note" data-accounts-status role="status" aria-live="polite"></p>
    <p class="settings-note" data-cli-compat-status role="status"></p>
    <ul class="login-other-clis" data-login-other-clis aria-label="Other agent CLIs"></ul>
    ${AGENTS.map(agent => moduleShellHtml(agent, ui)).join('')}
    <div class="settings-plugin-accounts" data-plugin-accounts="agents"></div>
    ${otherAllowancesHtml()}
    ${sidebarUsageHtml(ui)}`, {
    attrs: ' id="account-logins"',
    tools: `<div class="settings-group-tools">
        <span class="settings-note" data-logins-checked role="status"></span>
        <button type="button" class="settings-btn-inline" data-accounts-refresh data-track="Check everything again">Check everything again</button>
      </div>`,
    lead: `<div class="account-needs"><p data-logins-needs role="status"><orc-status-dot tone="muted" pulse></orc-status-dot><span>Checking your logins…</span></p></div>`,
  });
}

// Whether the sidebar repeats what the cards above say.
function sidebarUsageHtml(ui) {
  const inSidebar = ui.showUsage !== false;
  return `<div class="settings-card" id="sidebar-usage-card" data-settings-anchor="usage" data-section-icon="sidebar">
    <fieldset class="settings-fieldset">
      <legend class="settings-label">Sidebar usage</legend>
      <orc-switch class="settings-check" id="set-show-usage" name="set-show-usage" label="Show usage in sidebar" data-track="Show usage in sidebar" aria-describedby="hint-show-usage" ${inSidebar ? 'checked' : ''}></orc-switch>
      <p class="settings-hint" id="hint-show-usage">${esc(SHOW_USAGE_HINT)}</p>
      <orc-switch class="settings-check" id="set-five-hour-limits" name="set-five-hour-limits" label="Show 5-hour limits" data-track="Show 5-hour limits" ${ui.showFiveHourLimits !== false ? 'checked' : ''} ${inSidebar ? '' : 'disabled'}></orc-switch>
    </fieldset>
  </div>`;
}

// A switch per plugin that reports an allowance, after the two above. They
// arrive with a usage check, so they are kept in step in place: one the user
// just pressed keeps its focus.
function paintUsageSwitches(plugins) {
  const fiveHour = $('set-five-hour-limits');
  if (!fiveHour) return;
  const shown = [...fiveHour.parentElement.querySelectorAll('[data-usage-shown]')];
  const same = shown.length === plugins.length
    && shown.every((control, index) => control.dataset.usageShown === plugins[index].provider && control.getAttribute('label') === `Show ${usageName(plugins[index])}`);
  if (!same) {
    shown.forEach(control => control.remove());
    fiveHour.insertAdjacentHTML('afterend', plugins.map(plugin => {
      const id = `set-show-usage-${esc(plugin.provider)}`;
      return `<orc-switch class="settings-check" id="${id}" name="${id}" label="${esc(`Show ${usageName(plugin)}`)}" data-usage-shown="${esc(plugin.provider)}" data-track="Show plugin in sidebar usage"></orc-switch>`;
    }).join(''));
  }
  const inSidebar = $('set-show-usage').checked;
  for (const plugin of plugins) {
    const control = $(`set-show-usage-${plugin.provider}`);
    control.checked = !usageHidden(plugin);
    control.toggleAttribute('disabled', !inSidebar);
  }
}

function otherAllowancesHtml() {
  return `<div class="settings-card" id="other-allowances-card" data-section-icon="gauge" hidden>
    <fieldset class="settings-fieldset">
      <legend class="settings-label">Other allowances</legend>
      <div class="login-allowances" data-allowances></div>
    </fieldset>
  </div>`;
}

// What needs the user before this login can run: a sign-in, a check that
// failed, or an allowance with nothing left. Gemini is optional, so a
// signed-out or missing agy is offered on its card but never needs the user.
function loginNeed({ row, usage, name }) {
  if (row?.builtin && signedOut(row)) return '';
  if (row?.outdated && !row.installing) return `${name} needs an update.`;
  if (row && !row.signingIn && row.state === 'signin') return `${name} is not signed in.`;
  if (row && !row.signingIn && row.state === 'error') return `Orc could not check ${name}.`;
  return usageExhausted(usage) ? `${name} has nothing left.` : '';
}

// Usage read for a login before it signed out, or before its CLI went, says
// nothing about what signing in again would find, even while that sign-in is
// open. A reconnect keeps its state ready, so its usage stays.
const signedOut = row => row.state === 'signin' || row.state === 'missing';

// An agent's logins, the ones that need the user first. A usage row with no
// sign-in row gets a card only until the sign-in check answers. Once it has,
// a usage row it does not list is one that check has dropped, such as a login
// just removed, and the next usage check drops too.
function agentLogins(agent, accounts, providers) {
  const usage = new Map((providers || []).filter(provider => provider.provider === agent.usage).map(provider => [usageLoginKey(provider), provider]));
  const logins = (accounts || []).filter(row => row.provider === agent.accounts).map(row => {
    const key = `${row.provider}:${row.account}`;
    const found = usage.get(key) || null;
    usage.delete(key);
    return { key, row, usage: signedOut(row) ? null : found, name: row.label };
  });
  if (!accounts) {
    for (const [key, provider] of usage) logins.push({ key, row: null, usage: provider, name: usageName(provider) });
  }
  for (const login of logins) login.need = loginNeed(login);
  return logins.sort((a, b) => Boolean(b.need) - Boolean(a.need));
}

const loginReady = login => login.row ? login.row.state === 'ready' : login.usage?.status === 'available';

function loginMiddleHtml({ row, usage }, agent, usageState) {
  const ready = !row || row.state === 'ready';
  if (usage?.status === 'available' || (usage && !usageState.failed && ready)) return usageMeterHtml(usage);
  const waiting = usageState.failed ? 'Usage unavailable. Check everything again to retry.'
    : 'Usage is not reported for this login.';
  // A paired browser cannot sign a login in: that happens on the host.
  if (ready && !usageState.failed && !usageState.providers) return usageWaitingHtml();
  const text = ready ? waiting
    : row.signingIn ? SIGN_IN_NOTE
      : accountDetailText(row) || (remote() ? 'Manage this login in Orc on the host machine.' : (STATE_HINT[row.state] || STATE_HINT.error)(agent));
  return `<p class="login-note">${esc(text)}</p>${row?.state === 'missing' ? accountInstallHtml(row) : ''}`;
}

function loginHtml(login, agent, usageState) {
  const { key, row, usage, name, need } = login;
  const parts = row ? accountParts(row) : null;
  const id = domId(key);
  const windows = usage ? usageWindowsHtml(usage) : '';
  const hasMore = Boolean(row || windows);
  const open = hasMore && openLogins.has(key);
  const title = `<span class="agent-account-name"><span class="agent-account-mark" aria-hidden="true">${harnessMark(agent.id)?.[1] || ''}</span><h4 id="${id}-name">${esc(name)}</h4></span>`;
  const plan = row?.plan ? `<span class="agent-account-plan" translate="no">${esc(row.plan)}</span>` : '';
  const email = row?.email || usage?.email;
  const sub = email ? `<span translate="no">${esc(email)}</span>` : row ? accountFolderHtml(row) : '';
  // A login that is not ready shows its way back without being opened.
  const inline = parts && row.state !== 'ready';
  const keep = row?.builtin ? 'Antigravity CLI (agy)' : parts ? `${parts.rename}${parts.reconnect}` : '';
  const leave = parts ? `${parts.disconnect}${inline ? '' : parts.remove}` : '';
  const toggle = hasMore ? `<button type="button" class="login-toggle" data-login-toggle="${esc(key)}" data-track="Show login details" aria-expanded="${open}"${open ? ` aria-controls="${id}-more"` : ''} aria-label="${esc(`${name} details`)}">${CHEVRON}</button>` : '';
  const attrs = row ? ` data-provider="${esc(row.provider)}" data-account="${esc(row.account)}" data-account-row` : '';
  return `<li class="login${need ? ' login-needs' : ''}" data-login="${esc(key)}"${attrs} data-settings-anchor="${esc(key)}" aria-labelledby="${id}-name">
    <div class="login-row">
      <div class="login-who">
        <div class="login-title">${title}${plan}</div>
        ${sub ? `<p class="login-sub">${sub}</p>` : ''}
      </div>
      <div class="login-middle">${loginMiddleHtml(login, agent, usageState)}</div>
      <div class="login-side">
        ${parts ? accountStateHtml(parts.tone, parts.text, parts.pulse) : accountStateHtml('muted', 'Checking…', true)}
        ${inline && (parts.signIn || parts.remove) ? `<div class="login-inline lan-actions">${parts.signIn}${parts.remove}</div>` : ''}
        ${toggle}
      </div>
    </div>
    ${usage ? usageStripHtml(usage) : ''}
    ${open ? `<div class="login-more" id="${id}-more">
      ${row && (!row.builtin || email) ? accountFactsHtml(row) : ''}
      ${row ? defaultLoginNoteHtml(row) : ''}
      ${windows}
      ${parts?.renameForm || ''}
      ${keep || leave ? `<div class="agent-account-actions">
        ${keep ? `<div class="lan-actions">${keep}</div>` : ''}
        ${leave ? `<div class="lan-actions agent-account-leave">${leave}</div>` : ''}
      </div>` : ''}
    </div>` : ''}
  </li>`;
}

// Multi-account providers (Claude Code, Codex) get a footer to add another
// login and bring back any taken off the list.
function moduleFootHtml(agent, accounts) {
  const removed = (accounts?.removed || []).filter(row => row.provider === agent.accounts);
  const open = showRemoved.has(agent.id);
  const summary = removed.length ? `<span>${removed.length === 1 ? '1 login removed from Orc is' : `${removed.length} logins removed from Orc are`} still signed in on this computer.</span>
    <button type="button" class="login-link" data-removed-toggle="${esc(agent.id)}" data-track="Show removed logins" aria-expanded="${open}" aria-label="${open ? 'Hide' : 'Show'} removed logins">${open ? 'Hide' : 'Show'}</button>` : '';
  if (remote()) {
    const noun = agent.id === 'claude' ? 'a Claude subscription' : 'a Codex account';
    return `<div class="login-quiet"><span>Manage on the host machine to sign in or add ${noun}.</span></div>`;
  }
  return `<div class="login-quiet">${summary}<span class="login-quiet-end">${addAccountButtonHtml(agent.accounts)}</span></div>
    ${removedAccountsHtml(`settings-accounts-${agent.id}`, removed, !removed.length || !open)}`;
}

function moduleBodyHtml(agent, logins, line, accounts, usageState) {
  // A release that breaks Orc is said in full under the agent's heading.
  const warning = line?.warn ? `<p class="settings-note ${line.tone === 'red' ? 'error' : 'warn'} login-module-warning" data-cli-compat-warning>${cliCompatTextHtml(line.detail)}</p>` : '';
  const list = logins.length
    ? `<ul class="login-list" aria-label="${esc(agent.label)} logins">${logins.map(login => loginHtml(login, agent, usageState)).join('')}</ul>`
    : `<p class="settings-note">${accounts ? `No ${agent.label} login yet.` : 'Checking accounts…'}</p>`;
  return `${warning}${list}${agent.single ? '' : moduleFootHtml(agent, accounts)}`;
}

function paintHeading(element, line, checked) {
  if (!element) return;
  element.title = [line && !line.warn ? line.detail : '', checked].filter(Boolean).join(' ');
  setHtml(element, line ? cliCompatHeadingHtml(line) : '');
}

// A package draws its agent's card; Orc adds what it alone knows, the CLI
// check, to that card's heading.
function paintPluginHeadings(lines, checked) {
  for (const card of root.querySelectorAll('[data-plugin-accounts="agents"] > [data-plugin-account]')) {
    const fieldset = card.querySelector('.settings-fieldset');
    if (!fieldset) continue;
    let heading = fieldset.querySelector(':scope > [data-login-cli]');
    if (!heading) {
      heading = document.createElement('p');
      heading.className = 'login-module-cli';
      heading.dataset.loginCli = '';
      heading.dataset.cliCompatCli = card.dataset.pluginAccount;
      const legend = fieldset.querySelector(':scope > legend');
      if (legend) legend.after(heading);
      else fieldset.prepend(heading);
    }
    paintHeading(heading, lines.find(line => line.cli === card.dataset.pluginAccount), checked);
  }
}

function needsHtml(needs, loading, noneReady) {
  if (!needs.length) {
    const text = loading ? 'Checking your logins…' : noneReady ? 'No agent is signed in yet.' : 'No login needs you.';
    return `<orc-status-dot tone="${loading || noneReady ? 'muted' : 'green'}"${loading ? ' pulse' : ''}></orc-status-dot><span>${text}</span>`;
  }
  const shown = `${needs.slice(0, 2).join(' ')}${needs.length > 2 ? ` And ${needs.length - 2} more.` : ''}`;
  return `<orc-status-dot tone="yellow"></orc-status-dot><strong>${needs.length === 1 ? '1 login needs you' : `${needs.length} logins need you`}</strong><span>${esc(shown)}</span>`;
}

function checkedText(usageState, accounts, compat) {
  if (usageState.checking || accounts?.refreshing) return 'Checking…';
  if (compat?.running) return 'Checking agent CLIs…';
  if (usageState.failed) return 'Could not check usage';
  if (usageState.providers?.some(provider => provider.stale)) return 'Latest check failed; showing earlier results';
  if (usageState.checkedAt === null) return '';
  const minutes = Math.floor((Date.now() - usageState.checkedAt) / 60000);
  return minutes < 1 ? 'Checked just now' : `Checked ${minutes} min ago`;
}

function paintCompatStatus(status) {
  const note = root.querySelector('[data-cli-compat-status]');
  const error = cliCompatCheckError();
  const text = error || (status?.error ? cliCompatCheckedText({ ...status, running: false }) : '');
  note.className = `settings-note${error ? ' error' : status?.error ? ' warn' : ''}`;
  note.textContent = text;
}

// The sidebar's gear opens Settings on one login: #settings/account/<key>.
// Its card opens once for that link, and stays shut if the user shuts it.
function openAnchoredLogin() {
  const key = settingsAnchorFromHash();
  if (key && key !== anchored) openLogins.add(key);
  anchored = key;
}

const OWN_DATA = /^(?:provider|account|renewal|usage|login|removed)/;

// Names a control by what it acts on, so it can be found again in new markup.
// A card is named by its login alone: it gains attributes when the sign-in
// check answers after the usage check has already drawn it.
function focusKey(element) {
  if (element.matches('[data-login]')) return { login: element.dataset.login, form: '', tag: element.localName, text: 'login' };
  // Only the attributes this tab's markup writes: other code marks controls it has seen with its own.
  const data = Object.entries(element.dataset).filter(([name]) => OWN_DATA.test(name)).map(([name, value]) => `${name}=${value}`).sort().join('&');
  return {
    login: element.closest('[data-login]')?.dataset.login || '',
    form: element.closest('[data-renewal-form]')?.dataset.account || '',
    tag: element.localName,
    text: `${element.localName}|${element.id}|${data}`,
  };
}

function restoreFocus(key, caret) {
  const same = [...root.querySelectorAll(key.tag)].find(node => {
    const other = focusKey(node);
    return !node.disabled && other.text === key.text && other.login === key.login && other.form === key.form;
  });
  // The control went with what it did, such as Save with its form, or is
  // disabled while it saves: fall back to that form, then that login, then
  // the bar.
  const form = key.form ? [...root.querySelectorAll('[data-renewal-form]')].find(node => node.dataset.account === key.form) : null;
  const login = key.login ? [...root.querySelectorAll('[data-login]')].find(node => node.dataset.login === key.login) : null;
  const next = same
    || form?.querySelector('[data-renewal-input], [data-renewal-edit]')
    || login?.querySelector('[data-account-sign-in], [data-login-toggle]')
    || root.querySelector('[data-accounts-refresh]');
  if (!next) return;
  if (next.matches('[data-login]')) focusTemporarily(next, { preventScroll: true });
  else next.focus({ preventScroll: true });
  if (caret && next === same) next.setSelectionRange(caret.start, caret.end);
}

function render() {
  if (!root?.isConnected) return;
  const accounts = agentAccounts();
  const usageState = usageSnapshot();
  const status = cliCompatStatus();
  const lines = cliCompatLines(status);
  const checked = status ? cliCompatCheckedText(status) : '';
  openAnchoredLogin();

  const active = root.contains(document.activeElement) ? document.activeElement : null;
  const key = active && focusKey(active);
  // Null on an input with no caret to put back, such as a number or a date.
  const caret = active?.matches('input') && active.selectionStart !== null ? { start: active.selectionStart, end: active.selectionEnd } : null;
  // A redraw replaces the name field, so a half-typed name is carried across it.
  const draft = root.querySelector('[data-account-rename-input]');
  const typed = draft && { value: draft.value, provider: draft.dataset.provider, account: draft.dataset.account };

  const needs = [];
  for (const agent of AGENTS) {
    const module = root.querySelector(`[data-login-agent="${agent.id}"]`);
    const logins = agentLogins(agent, accounts?.accounts, usageState.providers);
    const own = logins.map(login => login.need).filter(Boolean);
    needs.push(...own);
    // The section list marks this card while one of its logins needs the user.
    if (own.length) module.dataset.sectionNeed = own.join(' ');
    else delete module.dataset.sectionNeed;
    module.dataset.lamp = logins.some(loginReady) ? 'on' : 'idle';
    const line = lines.find(item => item.cli === agent.cli);
    paintHeading(module.querySelector('[data-login-cli]'), line, checked);
    setHtml(module.querySelector('[data-login-body]'), moduleBodyHtml(agent, logins, line, accounts, usageState));
  }
  paintPluginHeadings(lines, checked);
  for (const card of root.querySelectorAll('[data-plugin-account][data-login-need]')) needs.push(card.dataset.loginNeed);
  // A CLI Orc checks whose agent has no heading here, such as a package's
  // that is switched off, still says whether it works.
  const headed = new Set([...root.querySelectorAll('.login-module:not([hidden]) [data-login-cli]')].map(node => node.dataset.cliCompatCli));
  setHtml(root.querySelector('[data-login-other-clis]'), lines.filter(line => !headed.has(line.cli)).map(line =>
    `<li data-cli-compat-cli="${esc(line.cli)}"${line.detail ? ` title="${esc(line.detail)}"` : ''}><strong>${esc(line.label)}</strong>${cliCompatHeadingHtml(line)}</li>`).join(''));

  setHtml(root.querySelector('[data-logins-needs]'), needsHtml(needs, !accounts && !usageState.providers, accounts?.anyReady === false));
  root.querySelector('[data-logins-checked]').textContent = checkedText(usageState, accounts, status);
  paintCompatStatus(status);

  const rows = (usageState.providers || []).filter(isPluginUsage);
  paintUsageSwitches(rows);
  const allowances = $('other-allowances-card');
  if (allowances) {
    allowances.hidden = !rows.length;
    setHtml(allowances.querySelector('[data-allowances]'), rows.map(allowanceHtml).join(''));
  }

  const input = root.querySelector('[data-account-rename-input]');
  if (typed && input && input !== draft && input.dataset.provider === typed.provider && input.dataset.account === typed.account) input.value = typed.value;
  if (active && !active.isConnected) restoreFocus(key, caret);
}

function onClick(event) {
  const toggle = event.target.closest('[data-login-toggle]');
  if (toggle) {
    const key = toggle.dataset.loginToggle;
    if (openLogins.delete(key)) cancelAccountRename(key);
    else openLogins.add(key);
    render();
    return;
  }
  const removedToggle = event.target.closest('[data-removed-toggle]');
  if (removedToggle) {
    const provider = removedToggle.dataset.removedToggle || 'claude';
    if (!showRemoved.delete(provider)) showRemoved.add(provider);
    render();
    return;
  }
  // One button checks all three: the shared sign-in handler rechecks the
  // logins (agent-accounts.js), and this adds usage and the agent CLIs.
  if (event.target.closest('[data-accounts-refresh]')) {
    refreshProviderUsage(true);
    if (remote()) return;
    checkCliCompatNow();
  }
}

export function mountAccountLogins() {
  const host = $('account-logins');
  if (!host || host.dataset.logins) return;
  host.dataset.logins = '1';
  root = host;
  root.addEventListener('click', onClick);
  // The sidebar rows follow the switch at once; Settings' own save makes it stick.
  const usage = root.querySelector('#set-show-usage');
  const fiveHour = root.querySelector('#set-five-hour-limits');
  usage.addEventListener('change', () => {
    fiveHour.toggleAttribute('disabled', !usage.checked);
    showSidebarUsage(usage.checked);
    render();
  });
  fiveHour.addEventListener('change', () => showSidebarUsage(usage.checked, fiveHour.checked));
  // The form's own handlers were attached before these switches existed.
  root.addEventListener('change', event => {
    const control = event.target.closest('[data-usage-shown]');
    if (!control) return;
    hideUsage(control.dataset.usageShown, !control.checked);
    scheduleSettingsSave();
  });
  // A package's card says here when its own login needs the user.
  root.addEventListener('orc:login-need', render);
  mountUsageSettings(root);
  mountAgentAccounts(root);
  refreshCliCompat();
  render();
}

document.addEventListener('orc:agent-accounts', render);
document.addEventListener('orc:provider-usage', render);
document.addEventListener('orc:plugin-accounts', render);
window.addEventListener('orc-cli-compat-status', render);
window.addEventListener('hashchange', () => {
  if (settingsViewActive && root && !root.closest('[hidden]')) render();
});
