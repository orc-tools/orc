import { esc } from './dom-text.js';

// What Orc knows about this machine's Connect account, shared by Settings,
// Swarm, the pairing prompt and Connect Admin. Only the machine Orc
// runs on can read it: the server answers 403 to everything else.

let snapshot;
let owner = false;
// Reads are numbered in the order they were asked for: the last one shown, and
// the last one asked for before a change was saved.
let asked = 0;
let shown = 0;
let changed = 0;
// Failed reads in a row. A restart or a slow answer fails one or two.
let missed = 0;
const STALE_AFTER = 3;
export const cloudAccountStatus = () => snapshot;
// One failed read says nothing about who is signed in, so it changes nothing here.
export const connectOwner = () => owner;

export async function connectApi(path = '', body) {
  const response = await fetch('/api/connect' + path, body === undefined ? { cache: 'no-store' } : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || `Connect could not finish (${response.status}).`);
    error.status = response.status;
    error.code = data.code;
    throw error;
  }
  return data;
}

export function publishCloud(status, read = 0) {
  if (!read) {
    changed = asked;
    missed = 0;
  }
  shown = read || asked;
  snapshot = status;
  if (!status.unavailable || status.hostOnly) owner = Boolean(status.signedIn && status.owner);
  document.dispatchEvent(new CustomEvent('orc:cloud-account', { detail: status }));
  return status;
}

// A failed read keeps the last answer on every screen, so its cards stay put
// until the next one. `stale` marks an answer Orc has failed to renew for a while.
export async function loadCloud() {
  const read = ++asked;
  let status;
  try { status = await connectApi(); } catch (error) {
    status = { hostOnly: error.status === 403, unavailable: true, error: error.message };
  }
  // A change was saved meanwhile, so this may be how things were before it.
  if (read <= changed) return loadCloud();
  if (!status.unavailable || status.hostOnly) missed = 0;
  else if (snapshot && !snapshot.unavailable) {
    missed += 1;
    if (missed < STALE_AFTER || snapshot.stale || read <= shown) return snapshot;
    status = { ...snapshot, stale: true };
  }
  return read > shown ? publishCloud(status, read) : snapshot;
}

export async function syncSwarmProfiles() {
  return publishCloud(await connectApi('/sync-now', {}));
}

// A plugin supplies the value it actually has on this computer. Only a
// deliberate switch change can start remembering it on the account.
export function mountPluginPreference(host, key, signal) {
  const amp = key === 'ampEmail';
  let local = '', saving = false, error = '', last = '';
  const render = () => {
    if (signal.aborted) return;
    const sync = snapshot?.pluginSync;
    const saved = sync?.[key];
    const value = saved || local;
    const pending = sync?.pending?.includes(key);
    const issue = error || sync?.issues?.[key];
    const hint = amp ? `Suggest ${value} when you set up Amp on another computer. You’ll still sign in there.`
      : `Use ${value} for Linear ticket links on computers with Settings sync on.`;
    const html = !sync || sync.supported === false ? '' : `
      ${value ? `<div class="plugin-remember">
        <div><strong>Remember this ${amp ? 'account' : 'workspace'} in Orc Connect</strong>
          <p class="settings-hint" id="${key}-hint">${esc(hint)}</p></div>
        <orc-switch aria-label="Remember ${esc(value)} in Orc Connect" aria-describedby="${key}-hint"${saved ? ' checked' : ''}${saving ? ' disabled' : ''}></orc-switch>
      </div>` : ''}
      ${pending ? '<p class="settings-note" role="status">Waiting to sync. <button class="settings-btn-inline" type="button">Retry</button></p>' : ''}
      ${issue ? `<p class="settings-note error" role="alert">${esc(issue)}</p>` : ''}`;
    if (last === html) return;
    const focus = host.contains(document.activeElement);
    host.innerHTML = last = html;
    if (focus) host.querySelector('orc-switch,button')?.focus({ preventScroll: true });
  };
  const save = async (value, retry = false) => {
    if (saving || !snapshot?.pluginSync) return;
    saving = true;
    error = '';
    render();
    const userId = snapshot.userId;
    try {
      const response = await (retry ? connectApi('/sync-now', {}) : connectApi('/plugin-choice', {
        key, userId, value, previous: snapshot.pluginSync[key] ?? null,
      }));
      if (snapshot?.userId === userId) publishCloud(response);
    } catch (e) {
      if (snapshot?.userId === userId) error = e.message;
    } finally {
      saving = false;
      render();
    }
  };
  host.addEventListener('change', event => {
    event.stopPropagation();
    save(event.target.checked ? local : null);
  }, { signal });
  host.addEventListener('click', event => {
    if (event.target.closest('button')) save(null, true);
  }, { signal });
  document.addEventListener('orc:cloud-account', render, { signal });
  if (!snapshot) loadCloud();
  return (value, edited = false) => {
    local = value || '';
    if (edited && snapshot?.pluginSync?.[key]) save(local || null);
    else render();
  };
}
