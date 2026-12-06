// On-demand loader for secondary stylesheets split out of ui/dist/core.css.
// Bundled index.html embeds #orc-lazy-css with { "/foo.css": "/dist/foo-HASH.css" }
// and meta[name="orc-lazy-css-anchor"] right after core.css so lazy sheets always
// cascade after core.css and before theme overrides. Unbundled mode omits
// #orc-lazy-css and loads every stylesheet upfront, so loadStyle resolves immediately.

let lazyMap = null;
const loaded = new Set();
const pending = new Map();

function normalizeHref(href) {
  const raw = String(href || '').trim();
  if (!raw) return '';
  return raw.startsWith('/') ? raw : `/${raw}`;
}

function readLazyMap() {
  if (lazyMap !== null) return lazyMap;
  if (typeof document === 'undefined') return {};
  const node = document.getElementById?.('orc-lazy-css');
  if (!node) {
    lazyMap = {};
    return lazyMap;
  }
  try {
    const parsed = JSON.parse(node.textContent || '{}');
    lazyMap = parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    lazyMap = {};
  }
  return lazyMap;
}

export function isStyleLoaded(href) {
  const key = normalizeHref(href);
  if (!key || typeof document === 'undefined') return true;
  const map = readLazyMap();
  if (!map[key]) return true;
  return loaded.has(key);
}

export function loadStyle(href) {
  const key = normalizeHref(href);
  if (!key || typeof document === 'undefined' || !document.head) return Promise.resolve();
  const map = readLazyMap();
  const mapped = map[key];
  if (!mapped) return Promise.resolve();
  if (loaded.has(key)) return Promise.resolve();
  const inflight = pending.get(key);
  if (inflight) return inflight;

  const existing = document.head.querySelector(
    `link[rel="stylesheet"][data-orc-lazy-css="${key}"], link[rel="stylesheet"][href="${mapped}"], link[rel="stylesheet"][href="${key}"]`
  );
  if (existing) {
    if (existing.sheet) {
      loaded.add(key);
      return Promise.resolve();
    }
    const waitExisting = new Promise(resolve => {
      const done = () => {
        pending.delete(key);
        loaded.add(key);
        resolve();
      };
      existing.addEventListener('load', done, { once: true });
      existing.addEventListener('error', done, { once: true });
    });
    pending.set(key, waitExisting);
    return waitExisting;
  }

  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = mapped;
  link.dataset.orcLazyCss = key;

  const promise = new Promise(resolve => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      pending.delete(key);
      loaded.add(key);
      resolve();
    };
    link.addEventListener('load', done, { once: true });
    link.addEventListener('error', done, { once: true });
    const anchor = document.head.querySelector('meta[name="orc-lazy-css-anchor"]')
      || document.head.querySelector('link[data-app-plugin-style], link[href*="theme.css"]');
    if (anchor?.parentNode) anchor.parentNode.insertBefore(link, anchor);
    else document.head.appendChild(link);
    if (link.sheet) done();
  });
  pending.set(key, promise);
  return promise;
}

export function loadStyles(hrefs) {
  const list = Array.isArray(hrefs) ? hrefs : [hrefs];
  if (!list.length) return Promise.resolve();
  if (list.every(isStyleLoaded)) return Promise.resolve();
  return Promise.all(list.map(loadStyle));
}
