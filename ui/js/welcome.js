// The first screen on a computer with no runs and no projects (#welcome):
// connect an AI account, then choose a project. What to do next is always
// filled. Accounts and their presses are agent-accounts.js's.
import { $, announce, esc, focusTemporarily, isOtherComputerWindow, showMainView } from './core.js';
import { accountStateHtml, agentAccounts, cancelSignInHtml, installButtonHtml, installByHandHtml, loadAgentAccounts, mountAgentAccounts, SIGN_IN_NOTE } from './agent-accounts.js';
import { connectHtml, mountConnect } from './cloud-account.js';
import { fetchConfigData } from './config-data.js';
import { harnessMark } from './agent-marks.js';
import { ncSwitchProject } from './panel-navigation.js';
import { WELCOME_DONE_KEY, WELCOME_PROJECT_KEY } from './secondary-screens.js';

// The account people know, the app Orc runs for it and the plans that include
// that app. Orc Installer asks the same (installer/web/js/chapters-setup.js).
const ACCOUNTS = [
  { id: 'claude', name: 'Claude', agent: 'Claude Code', plans: 'Pro, Max, Team or Enterprise' },
  { id: 'codex', name: 'ChatGPT', agent: 'Codex', plans: 'Plus, Pro, Business or Enterprise' },
];
// Gemini is optional, so it is here only for someone who already uses it.
const GEMINI = { id: 'gemini', name: 'Gemini', agent: 'Gemini' };
const CHECK = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="Done"><path d="m3 8.5 3.5 3.5L13 4.5"/></svg>';

let projects = [];      // configured project keys and any added here
let chosen = '';        // the last folder picked on Welcome, even before signing in
let shown = '';         // the account rows on screen, so a poll that changed nothing repaints nothing
const said = new Map(); // each account's last state, so a change is announced once

const connected = () => Boolean(agentAccounts()?.anyReady);

// One login per account is enough here. Settings lists the rest.
function loginOf(id) {
  const rows = (agentAccounts()?.accounts || []).filter(row => row.provider === id);
  return rows.find(row => row.state === 'ready') || rows.find(row => row.signingIn) || rows[0];
}

function accountHtml({ id, name, agent, plans }, row, nextUp) {
  const state = row?.state || 'checking';
  const elsewhere = isOtherComputerWindow();
  let note = `Needs a ${plans} plan.`;
  let next = '';
  if (state === 'ready') {
    note = [row.email && `<span translate="no">${esc(row.email)}</span>`, row.plan && `<span translate="no">${esc(row.plan)}</span>`].filter(Boolean).join(' · ');
    if (!note && id !== 'gemini') note = 'Ready to use.';
    next = accountStateHtml('green', 'Signed in');
  } else if (state === 'checking') {
    next = accountStateHtml('muted', 'Checking…', true);
  } else if (row.installing) {
    const doing = row.outdated ? 'Updating' : 'Installing';
    note = `${doing} ${agent}, the app Orc uses for it. This can take a few minutes.`;
    next = accountStateHtml('muted', `${doing}…`, true);
  } else if (row.signingIn) {
    note = window.ORC_INSTANCE?.windows ? 'Finish signing in through the Ubuntu window. This updates on its own.' : SIGN_IN_NOTE;
    next = `${accountStateHtml('yellow', 'Waiting…', true)}${elsewhere ? '' : cancelSignInHtml(row, name)}`;
  } else if (elsewhere) {
    note = 'Set this up in Orc on that computer.';
    next = accountStateHtml('muted', row.outdated ? 'Needs an update' : state === 'missing' ? 'Not installed' : 'Not signed in');
  } else if (state === 'missing') {
    if (row.installFailed) note = `<span class="settings-note error">${esc(row.installFailed)}</span>`;
    else if (row.outdated) note = esc(row.detail);
    next = installButtonHtml(row, agent);
  } else {
    if (state === 'error' && row.detail) note = `Orc could not check it: ${esc(row.detail)}`;
    else if (said.get(id) === 'unfinished') note = 'Sign-in didn’t finish. Select Sign in to try again.';
    next = `<button type="button" class="settings-btn-inline agent-account-primary" data-account-sign-in data-provider="${esc(row.provider)}" data-account="${esc(row.account)}" aria-label="Sign in to ${name}">Sign in</button>`;
  }
  return `<li class="welcome-account" data-provider="${id}"${nextUp ? ' data-next' : ''} aria-labelledby="welcome-account-${id}">
      <span class="agent-account-mark" aria-hidden="true">${harnessMark(id)?.[1] || ''}</span>
      <div class="welcome-account-text">
        <h4 id="welcome-account-${id}">${name}${state !== 'ready' && !elsewhere ? ` <span class="settings-hint">via ${agent}</span>` : ''}</h4>
        ${note ? `<p class="settings-hint">${note}</p>` : ''}
      </div>
      <div class="welcome-account-next">${next}</div>
      ${row && !elsewhere ? installByHandHtml(row) : ''}
    </li>`;
}

// What changed while someone waited, in words.
function announceAccounts(accounts) {
  for (const { id, name, agent } of accounts) {
    const row = loginOf(id);
    const before = said.get(id);
    const now = row?.installing ? 'installing' : row?.installFailed ? 'failed'
      : row?.signingIn ? 'waiting'
      : row?.state === 'signin' && (before === 'waiting' || before === 'unfinished') ? 'unfinished' : row?.state;
    said.set(id, now);
    if (before === undefined || before === now) continue;
    if (now === 'ready') announce(`${name} is signed in.`);
    else if (now === 'unfinished') announce(`${name} sign-in didn’t finish. You can try again.`);
    else if (now === 'failed') announce(row.installFailed);
    else if (before === 'installing' && now === 'signin') announce(`${agent} is installed. Sign in next.`);
  }
}

function paintAccounts() {
  const list = $('welcome-accounts');
  // An existing Gemini login takes the place of the one-account hint.
  const gemini = loginOf('gemini')?.state === 'ready';
  const accounts = gemini ? [GEMINI, ...ACCOUNTS] : ACCOUNTS;
  announceAccounts(accounts);
  // One already installed here has only to be signed in to, so it goes first.
  const installed = accounts.some(({ id }) => ['signin', 'error'].includes(loginOf(id)?.state));
  const html = accounts.map(account => {
    const row = loginOf(account.id);
    return accountHtml(account, row, !connected() && (row?.state !== 'missing' || !installed));
  }).join('');
  if (html === shown) return;
  shown = html;
  $('welcome-account-hint').hidden = gemini;
  const held = list.contains(document.activeElement) ? document.activeElement.closest('[data-provider]').dataset.provider : '';
  list.innerHTML = html;
  if (!held) return;
  // The button that was pressed has gone. What replaced it, or its row while
  // there is nothing to press, keeps the place.
  const row = list.querySelector(`[data-provider="${CSS.escape(held)}"]`);
  const button = row?.querySelector('.welcome-account-next button');
  if (button) button.focus();
  else if (row) focusTemporarily(row, { preventScroll: true });
}

const projectName = key => key.replace(/\/+$/, '').split('/').pop();

function paint() {
  if (!$('welcome-accounts')) return;
  paintAccounts();
  const ai = connected(), project = projects.length > 0;
  $('welcome-step-ai').toggleAttribute('data-done', ai);
  $('welcome-step-project').toggleAttribute('data-done', project);
  const note = $('welcome-project-note');
  if (projects.length > 1) note.textContent = `${projects.length} projects added.` + (chosen ? ` Selected: ${chosen}` : '');
  else if (project) note.textContent = `${projectName(projects[0])} added.`;
  else if (isOtherComputerWindow()) note.textContent = 'Pick the folder you want to work in.';
  else if (window.ORC_INSTANCE?.windows) note.textContent = 'Orc works on a copy of your Windows folder in Ubuntu. The original stays where it is.';
  else note.textContent = 'Use a folder or start fresh. GitHub is optional.';
  $('welcome-lede').textContent = ai && project ? 'You’re ready. Tell Orc what you want built or fixed.'
    : `${ai || project ? 'One step left' : 'Two steps'}, then tell Orc what you want built or fixed.`;
  $('welcome-continue').textContent = ai && project ? 'Start' : 'Skip for now';
  $('welcome-continue').classList.toggle('welcome-primary', ai && project);
  $('welcome-new-project')?.classList.toggle('welcome-primary', ai && !project);
}

// Asks each CLI again. One that was installed or signed in to outside Orc
// shows as soon as someone comes back to this window.
let checking = null;
function check() {
  if (connected()) return;
  checking ??= loadAgentAccounts(true).catch(() => {}).finally(() => { checking = null; });
}

async function loadProjects() {
  const count = projects.length;
  try {
    const saved = Object.keys((await fetchConfigData({ fresh: true }))?.config?.repos || {});
    // A folder added while this request was in flight may not be in its reply.
    projects = [...new Set([...saved, ...projects.slice(count)])];
    if (!chosen) {
      try { chosen = localStorage.getItem(WELCOME_PROJECT_KEY); } catch {}
    }
    if (!projects.includes(chosen)) chosen = '';
  } catch {
    return;
  }
  paint();
}

function finish() {
  try {
    localStorage.setItem(WELCOME_DONE_KEY, '1');
    localStorage.removeItem(WELCOME_PROJECT_KEY);
  } catch {}
  if (chosen) ncSwitchProject(chosen);
  else location.hash = 'new';
  chosen = '';
}

function build(view) {
  view.innerHTML = `<div class="welcome-wrap">
    <header class="welcome-head">
      <h2 id="welcome-title" tabindex="-1">Welcome to Orc</h2>
      <p id="welcome-lede" role="status"></p>
    </header>
    <ol class="welcome-steps">
      <li class="welcome-step" id="welcome-step-ai">
        <h3>${CHECK}<span>Connect your AI</span></h3>
        <p class="settings-note" data-accounts-status role="status" aria-live="polite"></p>
        <p class="settings-hint" id="welcome-account-hint">Orc uses your own account. You only need one.</p>
        <ul class="welcome-accounts" id="welcome-accounts"></ul>
      </li>
      <li class="welcome-step" id="welcome-step-project">
        <h3>${CHECK}<span>Choose a project</span></h3>
        <p class="settings-hint" id="welcome-project-note"></p>
        <div class="welcome-project">
          ${isOtherComputerWindow() ? '' : '<button type="button" class="settings-btn-inline" id="welcome-new-project">Start something new</button>'}
          <button type="button" class="settings-btn-inline" id="welcome-add-project">Use a folder I have</button>
        </div>
      </li>
    </ol>
    <button type="button" class="settings-btn-inline" id="welcome-continue"></button>
    ${isOtherComputerWindow() ? '' : `<details class="welcome-connect">
      <summary>Already use Orc on another computer?</summary>
      ${connectHtml()}
    </details>`}
  </div>`;
  $('welcome-continue').addEventListener('click', finish);
  $('welcome-new-project')?.addEventListener('click', () => window.orcOpenNewProject?.());
  $('welcome-add-project').addEventListener('click', () => window.orcOpenAddProject?.());
  const connect = view.querySelector('.welcome-connect');
  connect?.addEventListener('toggle', () => {
    if (!connect.open) return;
    mountConnect(connect);
    // At the foot of a phone screen even the first line can open out of sight.
    connect.scrollIntoView({ block: 'nearest' });
    if (!connect.querySelector('.connect-loading')) return;
    const top = view.scrollTop, focus = document.activeElement;
    document.addEventListener('orc:cloud-account', () => {
      if (view.hidden || !connect.open || view.scrollTop !== top || document.activeElement !== focus) return;
      connect.scrollIntoView({ block: 'nearest' });
    }, { once: true });
  });
  document.addEventListener('orc:agent-accounts', paint);
  document.addEventListener('orc:project-added', ({ detail: { key } }) => {
    if (view.hidden) return;
    if (!projects.includes(key)) projects.push(key);
    chosen = key;
    paint();
    if (connected()) return finish();
    try { localStorage.setItem(WELCOME_PROJECT_KEY, key); } catch {}
  });
  window.addEventListener('focus', () => { if (!view.hidden) check(); });
}

export function showWelcome() {
  const view = $('welcome-view');
  showMainView('welcome-view');
  if (!view.childElementCount) build(view);
  paint();
  mountAgentAccounts($('welcome-step-ai'));
  check();
  loadProjects();
  $('welcome-title').focus();
}
