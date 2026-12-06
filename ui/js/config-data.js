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
