import { applyCostCurrencyConfig } from './currency.js';

let cached = null;
let cachedEtag = null;
let cachedScope = null;
let pending = null;
let pendingScope = null;

export function cachedConfigData() {
  return cached;
}

export function fetchConfigData({ fresh = false, scope = 'slim' } = {}) {
  const wantFull = scope === 'full';
  if (!pending || fresh || (wantFull && pendingScope !== 'full')) {
    const reqScope = wantFull ? 'full' : 'slim';
    const headers = reqScope === 'slim' ? { 'X-Orc-Config-Scope': 'slim' } : {};
    if (cached && cachedEtag && cachedScope === reqScope) headers['If-None-Match'] = cachedEtag;
    const request = fetch('/api/config', { cache: 'no-store', headers }).then(async response => {
      if (response.status === 304 && cached && cachedScope === reqScope) return cached;
      if (!response.ok) throw new Error(`Config request failed: ${response.status}`);
      const data = await response.json();
      const etag = response.headers?.get?.('ETag') || null;
      if (pending === request) {
        cached = data;
        cachedEtag = etag;
        cachedScope = reqScope;
        applyCostCurrencyConfig(data);
      }
      return data;
    }).finally(() => {
      if (pending === request) {
        pending = null;
        pendingScope = null;
      }
    });
    pending = request;
    pendingScope = reqScope;
  }
  return pending;
}

// A tilde-form path ("~/Projects/orc") and an absolute one for the same repo
// ("/Users/developer/Projects/orc") must compare equal when matching config.repos
// keys — including absolute paths recorded under a different home (another
// machine or username). Identity is home-agnostic: any /Users/<name> or
// /home/<name> prefix contracts to ~, mirroring canonical_path in serve.py.
export function normPath(p) {
  if (p === '~' || p.startsWith('~/')) return p;
  return p.replace(/^\/(?:Users|home)\/[^/]+(?=\/|$)/, '~');
}

// Saves keys under `ui` in config.json: `patch` maps each key to its new
// value, or undefined to remove it. For a change inside a list or object,
// compute the patch from the file we actually write, including on a retry.
export async function saveUiConfig(change) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const read = await fetch('/api/config', { cache: 'no-store', headers: { 'X-Orc-Config-Scope': 'slim' } });
    if (!read.ok) throw new Error('Orc is not answering');
    const { config, configMtime } = await read.json();
    const ui = { ...(config?.ui || {}) };
    const patch = typeof change === 'function' ? change(ui) : change;
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) delete ui[key];
      else ui[key] = value;
    }
    const next = { ...(config || {}), ui };
    const res = await fetch('/api/config', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ config: next, baseMtime: configMtime }),
    });
    if (res.status === 409) continue;
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
    // Keep the next palette opening current without replacing Settings' own
    // copy, which may still have edits waiting to save.
    if (cached) {
      cached = { ...cached, config: next, configMtime: body.configMtime };
      cachedEtag = null;
    }
    return { patch, config: next, configMtime: body.configMtime, baseMtime: configMtime };
  }
  throw new Error('Settings changed somewhere else. Try again.');
}
