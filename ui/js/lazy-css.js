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

export function loadStyle(href, { retryOnError = false } = {}) {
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
  const link = existing || document.createElement('link');
  const promise = new Promise(resolve => {
    let settled = false;
    const done = event => {
      if (settled) return;
      // WebKit can fire load but leave this sheet out of the cascade until
      // another pending sheet arrives. Don't show the screen in between.
      if (event?.type !== 'error' && link.isConnected && link.sheet && ![...document.styleSheets].includes(link.sheet)) {
        requestAnimationFrame(done);
        return;
      }
      settled = true;
      pending.delete(key);
      // Existing views repaint on completion even when CSS fails. Required
      // styles can instead be retried on the next user action.
      if (retryOnError && event?.type === 'error') link.remove();
      else loaded.add(key);
      resolve();
    };
    if (link.sheet) return done();
    link.addEventListener('load', done, { once: true });
    link.addEventListener('error', done, { once: true });
    if (existing) return;
    link.rel = 'stylesheet';
    link.href = mapped;
    link.dataset.orcLazyCss = key;
    const anchor = document.head.querySelector('meta[name="orc-lazy-css-anchor"]')
      || document.head.querySelector('link[data-app-plugin-style], link[href*="theme.css"]');
    if (anchor?.parentNode) anchor.parentNode.insertBefore(link, anchor);
    else document.head.appendChild(link);
    if (link.sheet) done();
  });
  if (!loaded.has(key)) pending.set(key, promise);
  return promise;
}

export function loadStyles(hrefs, options) {
  const list = Array.isArray(hrefs) ? hrefs : [hrefs];
  if (!list.length) return Promise.resolve();
  if (list.every(isStyleLoaded)) return Promise.resolve();
  return Promise.all(list.map(href => loadStyle(href, options)));
}

// Puts another build's sheets in place of the page's own, without a reload:
// `core` is its core.css, `lazy` its map of sheets loaded on demand. Each old
// sheet stays until the new one has loaded, so the page is never unstyled.
export async function swapStyles({ core, lazy }) {
  const node = document.getElementById('orc-lazy-css');
  if (!node) return;
  const swap = (link, href) => new Promise(resolve => {
    if (link.getAttribute('href') === href) { resolve(); return; }
    const next = link.cloneNode();
    next.href = href;
    const done = event => {
      if (event.type === 'load') link.remove(); else next.remove();
      resolve();
    };
    next.addEventListener('load', done, { once: true });
    next.addEventListener('error', done, { once: true });
    link.after(next);
  });
  const links = [...document.head.querySelectorAll('link[rel="stylesheet"]')];
  const coreLink = links.find(link => /\/dist\/core\.css(?:\?|$)/.test(link.getAttribute('href')));
  lazyMap = lazy;
  node.textContent = JSON.stringify(lazy);
  await Promise.all([
    coreLink && swap(coreLink, core),
    ...links.map(link => lazy[link.dataset.orcLazyCss] && swap(link, lazy[link.dataset.orcLazyCss])),
  ]);
}
