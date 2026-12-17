import { $, showToast, toast } from './core.js';

const MODULE_IMPORT_ERROR_RE =
  /importing a module script failed|failed to fetch dynamically imported module|error loading dynamically imported module/i;

let uiBuildStale = false;
let appStaleBannerTimer = 0;

function readHeader(headers, name) {
  if (!headers) return '';
  if (typeof headers.get === 'function') return headers.get(name) || '';
  const lower = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === lower) return value || '';
  }
  return '';
}

function revealStaleBanner() {
  if (appStaleBannerTimer) {
    clearTimeout(appStaleBannerTimer);
    appStaleBannerTimer = 0;
  }
  const banner = $('ui-stale');
  if (banner) banner.hidden = false;
}

export function isModuleImportError(error) {
  if (!error) return false;
  if (error.name === 'ChunkLoadError') return true;
  return MODULE_IMPORT_ERROR_RE.test(String(error.message || ''));
}

export function isUiBuildStale() {
  return uiBuildStale;
}

export function observeServerBuild(headers, { isApp = false, revealDelayMs = 5000 } = {}) {
  const instance = window.ORC_INSTANCE;
  const build = readHeader(headers, 'X-Orc-Build');
  const distVersion = readHeader(headers, 'X-Orc-Dist-Version');
  const changed = Boolean(
    (build && instance?.build && build !== instance.build) ||
    (distVersion && instance?.distVersion && distVersion !== instance.distVersion),
  );
  if (!changed) return false;
  uiBuildStale = true;
  if (!isApp) {
    revealStaleBanner();
  } else if (!appStaleBannerTimer) {
    // Orc.app reloads when its SSE stream reconnects; only show the banner if
    // that reload did not happen within a few seconds.
    appStaleBannerTimer = setTimeout(() => {
      appStaleBannerTimer = 0;
      const banner = $('ui-stale');
      if (banner) banner.hidden = false;
    }, revealDelayMs);
  }
  return true;
}

export async function probeServerBuild({ fetchImpl = fetch } = {}) {
  if (uiBuildStale) {
    revealStaleBanner();
    return 'stale';
  }
  let res;
  try {
    res = await fetchImpl('/api/app', { cache: 'no-store' });
  } catch {
    return 'unreachable';
  }
  if (!res) return 'unreachable';
  if (observeServerBuild(res.headers, { isApp: false })) return 'stale';
  return 'reachable';
}

export function reportChunkLoadError(error, { label = 'this view', launched = '' } = {}) {
  if (!isModuleImportError(error)) {
    showToast(error?.message || `Could not open ${label}.`);
    return Promise.resolve('other');
  }
  return probeServerBuild().then(state => {
    if (state === 'stale') {
      revealStaleBanner();
      toast(`Reload to open ${label}`, {
        tone: 'error',
        description: launched
          ? `Orc updated while this window was open. ${launched} still started.`
          : 'Orc updated while this window was open.',
        actions: [{ label: 'Reload', onClick: () => location.reload() }],
      });
      return state;
    }
    if (state === 'unreachable') {
      toast(launched ? `Could not open ${label}` : `Could not load ${label}`, {
        tone: 'error',
        description: launched
          ? `${launched} started, but Orc is not answering. Try again in a moment.`
          : 'Orc is not answering. Try again in a moment.',
      });
      return state;
    }
    toast(launched ? `Could not open ${label}` : `Could not load ${label}`, {
      tone: 'error',
      description: launched
        ? `${launched} still started. Reload to view its terminal tab.`
        : 'Reload and try again.',
      actions: [{ label: 'Reload', onClick: () => location.reload() }],
    });
    return state;
  });
}
