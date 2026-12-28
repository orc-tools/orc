import { announce, esc } from '/js/core.js';
import { harnessMark } from '/js/agent-marks.js';
import { settingsData } from '/js/settings-state.js';
import { applyUiConfig } from '/js/panel-navigation.js';
import { ampDestination } from './launch.js';
import { listThreads, threadsNote } from './threads.js';

const POLL_MS = 3000;

// Amp's login is drawn as Settings → Account draws every agent's (ui/settings.css's
// .login rules); these are the parts only this card has.
const ACCOUNT_STYLE = `<style>
  .amp-account :is(.lan-actions:not(:has(> :not([hidden]))), .login-note:empty, .login-sub[hidden]), [data-amp-note]:empty, [data-amp-settings] .settings-note:empty { display: none; }
  .amp-account-foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px; }
  [data-plugin-account="amp"] .settings-btn-inline:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  @media (pointer: coarse) { [data-plugin-account="amp"] .settings-btn-inline { min-height: 44px; } }
</style>`;

async function accountStatus(refresh, signal) {
  const response = await fetch(`/api/amp-account${refresh ? '?refresh=1' : ''}`, { cache: 'no-store', signal });
  if (response.status === 403) return { remote: true };
  if (!response.ok) return { failed: true };
  return response.json();
}

async function accountAction(action, payload = {}, signal) {
  const response = await fetch(`/api/amp-account/${action}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Amp sign-in failed.');
  return data;
}

async function signIn(signal, report, waiting) {
  let status = await accountStatus(true, signal);
  if (status.state === 'signed-out' && !status.signingIn) {
    report('Opening Amp sign-in…');
    status = await accountAction('sign-in', {}, signal);
  }
  if (status.signingIn) report(waiting);
  while (status.signingIn && status.state === 'signed-out') {
    await new Promise(resolve => setTimeout(resolve, POLL_MS));
    status = await accountStatus(true, signal);
  }
  if (status.state !== 'signed-in') {
    const message = status.state === 'signed-out' ? 'Amp sign-in timed out. Try again.' : stateLine(status)[1];
    throw new Error(message);
  }
  document.dispatchEvent(new CustomEvent('orc:amp-account-change'));
}

function stateLine(status) {
  if (!status) return ['muted', 'Checking Amp sign-in…', true];
  if (status.remote) return ['muted', 'Manage Amp sign-in in Orc on the host machine.'];
  if (status.failed) return ['red', 'Couldn’t check Amp sign-in.'];
  if (status.state === 'signed-in') return ['green', 'Signed in'];
  if (status.signingIn) return ['muted', 'Waiting for Amp sign-in…', true];
  if (status.state === 'not-installed') return ['yellow', 'Amp CLI not installed'];
  if (status.state === 'error') return ['red', 'Couldn’t check Amp sign-in.'];
  return ['yellow', 'Not signed in'];
}

function mountAccountCard(card, rememberPreference, status, update) {
  card.dataset.lamp = 'on';
  card.innerHTML = `${ACCOUNT_STYLE}<fieldset class="settings-fieldset">
    <legend class="settings-label">Amp</legend>
    <div data-amp-rows></div>
    <div data-amp-remember></div>
    <div class="login-quiet amp-account-foot" data-amp-foot hidden>
      <span class="login-quiet-end"><button type="button" class="settings-btn-inline agent-account-add" data-amp-sign-in><span class="agent-account-mark" aria-hidden="true">${harnessMark('amp')?.[1] || ''}</span>Add an Amp account</button></span>
    </div>
    <p class="settings-note" data-amp-note role="status" aria-live="polite"></p>
    <div class="settings-block" data-amp-settings></div>
  </fieldset>`;
  const controller = new AbortController();
  const remember = rememberPreference?.(card.querySelector('[data-amp-remember]'), 'ampEmail', controller.signal);
  mountThreadSettings(card.querySelector('[data-amp-settings]'), controller.signal);
  const rowsHost = card.querySelector('[data-amp-rows]');
  const foot = card.querySelector('[data-amp-foot]');
  const note = card.querySelector('[data-amp-note]');
  const say = (text, tone = '') => { note.className = `settings-note${tone ? ' ' + tone : ''}`; note.textContent = text; };
  const list = status.accounts?.length ? status.accounts : [{ email: status.email || '', active: true }];
  if (status.apiKey) {
    rowsHost.innerHTML = '<p class="login-quiet">Connected with the AMP_API_KEY environment variable. Remove it to use a saved account.</p>';
  } else {
    rowsHost.innerHTML = `<ul class="login-list" aria-label="Amp logins">${list.map((entry, idx) => `<li class="login amp-account">
      <div class="login-row">
        <div class="login-who">
          <div class="login-title"><span class="agent-account-name"><span class="agent-account-mark" aria-hidden="true">${harnessMark('amp')?.[1] || ''}</span><h4>${list.length > 1 ? esc(`Amp ${idx + 1}`) : 'Amp'}</h4></span></div>
          ${entry.email ? `<p class="login-sub" translate="no">${esc(entry.email)}</p>` : ''}
        </div>
        <div class="login-middle">
          <p class="login-note">${entry.active ? 'Active account for new Amp runs when none is picked.' : 'Saved Amp account.'}</p>
        </div>
        <div class="login-side"><p class="agent-account-state" role="status" data-tone="${entry.active ? 'green' : 'muted'}"><orc-status-dot tone="${entry.active ? 'green' : 'muted'}"></orc-status-dot><span>${entry.active ? 'Active' : 'Saved'}</span></p>
          <div class="login-inline lan-actions">
            ${!entry.active && entry.email ? `<button type="button" class="settings-btn-inline" data-amp-switch="${esc(entry.email)}">Use</button>` : ''}
            <button type="button" class="settings-btn-inline" data-amp-sign-out="${esc(entry.email || '')}">Sign out</button>
          </div></div>
      </div>
    </li>`).join('')}</ul>`;
    remember?.(list.find(entry => entry.active)?.email || list[0]?.email);
    foot.hidden = false;
  }
  const action = (name, data) => accountAction(name, data, controller.signal);
  card.addEventListener('click', async event => {
    const button = event.target.closest('[data-amp-sign-in], [data-amp-sign-out], [data-amp-switch]');
    if (!button) return;
    button.disabled = true;
    let next;
    try {
      if (button.matches('[data-amp-sign-in]')) {
        say('Opening Amp sign-in in Terminal…');
        next = await action('sign-in');
        say('Finish signing in to Amp in the Terminal window. This card updates when you’re done.');
      } else if (button.matches('[data-amp-switch]')) {
        const account = button.dataset.ampSwitch;
        next = await action('switch', { account });
        say(`Switched active Amp account to ${account}.`);
      } else {
        const account = button.dataset.ampSignOut || '';
        next = await action('sign-out', account ? { account } : {});
        say(account ? `Signed out ${account}.` : 'This computer is signed out of Amp.');
      }
      announce(note.textContent);
      update(next);
    } catch (error) {
      say(error.message, 'error');
    } finally {
      if (button.isConnected) button.disabled = false;
    }
  });
  return () => controller.abort();
}

function mountThreadSettings(slot, signal) {
  slot.innerHTML = `
    <orc-switch class="settings-check" data-amp-threads label="Show your Amp threads" aria-describedby="amp-threads-hint" disabled></orc-switch>
    <p class="settings-hint" id="amp-threads-hint">Choose Amp runs in the computer menu to see unarchived conversations and reply to remote threads. Turn this off to stop fetching threads.</p>
    <p class="settings-note" data-amp-threads-note role="status" aria-live="polite"></p>
    <div data-amp-reload-row hidden><button type="button" class="settings-btn-inline" data-amp-reload>Reload settings</button></div>
    <p class="settings-note" data-amp-save-status role="status" aria-live="polite"></p>
  `;
  const threadsSwitch = slot.querySelector('[data-amp-threads]');
  const paintThreadsNote = () => { slot.querySelector('[data-amp-threads-note]').textContent = threadsNote(); };
  const reloadRow = slot.querySelector('[data-amp-reload-row]');
  const statusNote = slot.querySelector('[data-amp-save-status]');

  let snapshot = null;
  let saving = false;
  let queued = false;

  const say = (message, error = false) => {
    statusNote.textContent = message;
    statusNote.className = `settings-note${error ? ' error' : ''}`;
    reloadRow.hidden = !error;
  };

  const request = async (url, options = {}) => {
    const response = await fetch(url, { ...options, signal });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
    return data;
  };

  const persist = async () => {
    if (!snapshot) return;
    if (saving) {
      queued = true;
      return;
    }
    saving = true;
    say('Saving…');
    try {
      do {
        queued = false;
        const nextConfig = structuredClone(snapshot.config);
        if (threadsSwitch.checked) delete nextConfig.ampThreads;
        else nextConfig.ampThreads = false;
        const result = await request('/api/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ config: nextConfig, baseMtime: snapshot.configMtime }),
        });
        snapshot = { ...snapshot, config: nextConfig, configMtime: result.configMtime };
        if (settingsData) {
          settingsData.config = structuredClone(nextConfig);
          settingsData.configMtime = result.configMtime;
        }
        applyUiConfig(nextConfig);
      } while (queued && !signal.aborted);
      if (!signal.aborted) say('Saved.');
    } catch (error) {
      if (!signal.aborted) say(`${error.message} Reload settings to retry.`, true);
    } finally {
      saving = false;
    }
  };

  const load = async () => {
    say('Loading settings…');
    threadsSwitch.setAttribute('disabled', '');
    try {
      snapshot = await request('/api/config');
      if (signal.aborted) return;
      if (snapshot.configError) throw new Error('config.json has a syntax error. Fix it on disk, then reload settings.');
      threadsSwitch.checked = snapshot.config?.ampThreads !== false;
      threadsSwitch.removeAttribute('disabled');
      say('');
    } catch (error) {
      if (!signal.aborted) say(error.message, true);
    }
  };

  // Keep #settings-body from scheduling General autosaves on plugin-card edits.
  slot.addEventListener('input', event => event.stopPropagation(), { signal });
  threadsSwitch.addEventListener('change', event => {
    event.stopPropagation();
    persist();
  }, { signal });
  slot.querySelector('[data-amp-reload]').addEventListener('click', load, { signal });

  document.addEventListener('orc:amp-threads-note', paintThreadsNote, { signal });
  paintThreadsNote();
  load();
}

export async function activate({ accounts, signal, rememberPreference, threads, view, base, destination }) {
  let session;
  let dispose;
  let previous = '';
  let generation = 0;
  let timer;
  function disconnect() {
    session?.abort();
    dispose?.();
    session = dispose = null;
    accounts(null);
    view(null);
  }
  function update(status) {
    if (signal.aborted) return;
    generation++;
    clearTimeout(timer);
    const connected = status.state === 'signed-in';
    const identity = connected ? JSON.stringify([status.email, status.apiKey, status.accounts, status.remote]) : '';
    if (identity !== previous) {
      if (session) disconnect();
      previous = identity;
      if (connected) {
        session = new AbortController();
        const lifetime = session.signal;
        if (!status.remote) accounts(card => mountAccountCard(card, rememberPreference, status, update));
        destination({ ...ampDestination(lifetime),
          signIn: (signal, report) => signIn(signal, report, 'Finish signing in to Amp. Your draft stays here.'),
        }, lifetime);
        dispose = listThreads({ signal: lifetime, threads, view, base, signIn });
      }
      window.dispatchEvent(new Event('orc:account-sign-in'));
    }
    timer = setTimeout(() => { if (!document.hidden) check(); }, 30000);
  }
  async function check() {
    const current = ++generation;
    let status;
    try {
      if (globalThis.ORC_APP_PLUGINS?.canManage) status = await accountStatus(false, signal);
      else {
        const response = await fetch('/api/amp-connected', { cache: 'no-store', signal });
        const connected = response.ok && (await response.json()).connected;
        status = { remote: true, state: connected ? 'signed-in' : 'signed-out' };
      }
    } catch { status = { failed: true }; }
    if (current === generation) update(status);
  }
  window.addEventListener('focus', check, { signal });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); }, { signal });
  signal.addEventListener('abort', () => { clearTimeout(timer); disconnect(); }, { once: true });
  await check();
}
