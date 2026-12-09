import { fileUrl, keepRecent } from './core.js';
import { diffFiles, isClip, mediaKind, runFolderClips } from './chat-timeline.js';
import { checkoutPathOnDisk } from './finder.js';

// serve.py's media route: one changed file, with Range so a player can seek.
// With `blob` it is the version git holds under that id, not the checkout's.
export const mediaUrl = (runId, path, blob) => `/api/runs/${encodeURIComponent(runId)}/media?path=${encodeURIComponent(path)}${blob ? `&blob=${blob}` : ''}`;
// A removed asset is gone from the checkout, so it plays from git. One the
// run saved in its own folder is a run file, served beside its other files;
// a plan's mockup is a file in the plan run's folder.
export const assetUrl = (runId, asset) => (asset.planRun ? fileUrl(asset.planRun, asset.path)
  : asset.sourceRun ? fileUrl(asset.sourceRun, asset.path)
  : asset.runFolder ? fileUrl(runId, asset.path)
  : mediaUrl(runId, asset.path, asset.removed ? asset.blob : null));
export const clipUrl = (runId, path, runFolder) => assetUrl(runId, { path, runFolder });

// A run's diff.patch per file, fetched once per patch size via the compact
// /diff-summary endpoint (falling back to diff.patch when mocked or absent).
// The Assets tab and Pull request panel share what this caches.
const RUN_PATCHES_MAX = 64;
const RUN_SHOT_PAIRS_MAX = 64;
const runPatches = new Map(); // runId -> { key, files, promise }
const runPatchListeners = new Set();
const patchEntryOf = run => (run?.files || []).find(file => file.path === 'diff.patch') || null;
export const patchKey = run => {
  const patch = patchEntryOf(run);
  return patch ? `${run.id}:${patch.size}` : null;
};

function rememberRunPatch(runId, entry) {
  keepRecent(runPatches, runId, entry, RUN_PATCHES_MAX);
}

async function fetchDiffFilesSummary(runId, expectedSize) {
  const summaryResponse = await fetch(`/api/runs/${encodeURIComponent(runId)}/diff-summary`).catch(() => null);
  if (summaryResponse?.ok) {
    const data = await summaryResponse.json().catch(() => null);
    if (Array.isArray(data?.files) && (expectedSize == null || data.size === expectedSize)) {
      return data.files;
    }
  }
  const text = await fetch(fileUrl(runId, 'diff.patch')).then(r => (r.ok ? r.text() : null)).catch(() => null);
  return text === null ? null : diffFiles(text);
}

export function onRunDiffFiles(fn) {
  runPatchListeners.add(fn);
}

export function loadRunDiffFiles(run) {
  const patch = patchEntryOf(run);
  const key = patch ? `${run.id}:${patch.size}` : null;
  const known = runPatches.get(run?.id);
  if (known?.key === key) {
    rememberRunPatch(run.id, known);
    return known.promise || Promise.resolve(known.files);
  }
  if (!run) return Promise.resolve(null);
  const entry = { key, files: null, promise: null };
  rememberRunPatch(run.id, entry);
  if (!key) return Promise.resolve(null);
  entry.promise = fetchDiffFilesSummary(run.id, patch.size).then(files => {
    entry.promise = null;
    if (runPatches.get(run.id) !== entry || files === null) return null;
    entry.files = files;
    runPatchListeners.forEach(fn => fn(run.id));
    return files;
  });
  return entry.promise;
}

export function runDiffFiles(run) {
  const key = patchKey(run);
  const known = runPatches.get(run?.id);
  if (known?.key === key) {
    rememberRunPatch(run.id, known);
    return known.files;
  }
  if (!run) return null;
  loadRunDiffFiles(run);
  return null;
}

// What shots/manifest.json records: each mockup -> after pair for runMockups,
// plus normalized PR before/after entries for runPrShots, fetched once per
// manifest size like the patch.
const runShotManifests = new Map(); // runId -> { key, pairs, shots }
const manifestKey = run => {
  const manifest = (run?.files || []).find(file => file.path === 'shots/manifest.json');
  return manifest ? `${run.id}:${manifest.size}` : null;
};

const stem = path => path.split('/').pop().replace(/\.[^.]+$/, '');

function shotRelPath(raw) {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
  if (!cleaned) return null;
  const rel = cleaned.startsWith('shots/') ? cleaned : `shots/${cleaned}`;
  return mediaKind(rel) ? rel : null;
}

function runShotManifest(run) {
  const key = manifestKey(run);
  const known = runShotManifests.get(run?.id);
  if (known?.key === key) {
    keepRecent(runShotManifests, run.id, known, RUN_SHOT_PAIRS_MAX);
    return known;
  }
  const entry = { key, pairs: new Map(), shots: [] };
  if (!run?.id) return entry;
  keepRecent(runShotManifests, run.id, entry, RUN_SHOT_PAIRS_MAX);
  if (!key) return entry;
  fetch(fileUrl(run.id, 'shots/manifest.json')).then(r => (r.ok ? r.json() : null)).catch(() => null).then(json => {
    const shots = Array.isArray(json) ? json : json?.shots;
    if (runShotManifests.get(run.id) !== entry || !Array.isArray(shots)) return;
    for (const shot of shots) {
      if (!shot || typeof shot !== 'object') continue;
      const afterPath = shotRelPath(shot.after);
      if (!afterPath) continue;
      const beforePath = shotRelPath(shot.before);
      const mockupPath = shotRelPath(shot.mockup);
      if (mockupPath) {
        entry.pairs.set(mockupPath, { path: afterPath, flow: shot.flow || '' });
      }
      const label = [shot.flow, shot.label, shot.view].find(v => typeof v === 'string' && v.trim());
      entry.shots.push({
        afterPath,
        beforePath,
        mockupPath,
        flow: (label || stem(afterPath)).trim(),
      });
    }
    if (entry.pairs.size || entry.shots.length) runPatchListeners.forEach(fn => fn(run.id));
  });
  return entry;
}

const runMockups = run => {
  const own = (run?.files || [])
    .filter(file => file.path.startsWith('shots/mockup/') && mediaKind(file.path) === 'image')
    .map(file => ({ path: file.path, media: 'image', runFolder: true, mockup: true }));
  const plan = run?.meta?.planMockups;
  const fromPlan = [];
  for (const mockup of plan?.mockups || []) {
    const copy = own.find(asset => stem(asset.path) === mockup.label);
    const page = mockup.html ? { run: plan.runId, path: mockup.html } : null;
    if (copy) copy.page = page;
    else fromPlan.push({ path: mockup.picture, media: 'image', runFolder: true, mockup: true, planRun: plan.runId, page });
  }
  if (own.length) {
    const { pairs } = runShotManifest(run);
    own.forEach(asset => { asset.built = pairs.get(asset.path) || null; });
  }
  return [...own, ...fromPlan];
};

function runPrShots(run, mockupBuiltPaths) {
  const { shots } = runShotManifest(run);
  if (!shots.length) return [];
  const runFiles = new Set((run?.files || []).map(file => file.path));
  const result = [];
  for (const shot of shots) {
    if (!runFiles.has(shot.afterPath)) continue;
    const hasBefore = Boolean(shot.beforePath && runFiles.has(shot.beforePath));
    if (!hasBefore && mockupBuiltPaths.has(shot.afterPath)) continue;
    result.push({
      path: shot.afterPath,
      media: mediaKind(shot.afterPath),
      runFolder: true,
      prShot: true,
      flow: shot.flow || stem(shot.afterPath),
      before: hasBefore ? { path: shot.beforePath, media: mediaKind(shot.beforePath) } : null,
      after: { path: shot.afterPath, media: mediaKind(shot.afterPath) },
    });
  }
  return result;
}

// The tab's state lives in one object: the module test reads every top-level
// name as app-wide.
export const assetsTab = {
  run: null,
  picked: new Map(),      // runId -> the path last picked or played
  durations: new Map(),   // `${runId}:${path}` -> seconds
  linked: new Map(),      // runId -> Map(path -> asset) opened from a chat/doc link
  forcedOpen: new Set(),  // runId explicitly opened via a chat/doc link
  imageErrors: new Map(), // `${runId}:${path}` -> error text
  probing: false,
  scrubbing: false,
};

// What the Assets tab's menu renamed or deleted, by the path it had:
// runId -> { key, paths: Map(old -> { to, runFolder }) }, where `to` is null
// for a delete. The run's diff.patch is written when it ships, so a change in
// the checkout holds until the patch changes. The run folder's file list is
// live, so a change there holds until the list stops naming the old path.
const assetMoves = new Map();

function movedAssets(run, assets) {
  const moves = assetMoves.get(run?.id);
  if (!moves) return assets;
  if (moves.key !== patchKey(run)) {
    assetMoves.delete(run.id);
    return assets;
  }
  const folderPaths = new Set((run.files || []).map(file => file.path));
  for (const [from, move] of moves.paths) {
    if (move.runFolder && !folderPaths.has(from)) moves.paths.delete(from);
  }
  return assets.flatMap(asset => {
    const move = moves.paths.get(asset.path);
    if (!move) return [asset];
    return move.to ? [{ ...asset, path: move.to, listedPath: asset.path }] : [];
  });
}

export function recordAssetMove(run, asset, to) {
  const key = patchKey(run);
  const moves = assetMoves.get(run.id)?.key === key ? assetMoves.get(run.id) : { key, paths: new Map() };
  // A renamed asset renamed again still starts from the path the run lists.
  const listed = [...moves.paths].find(([, move]) => move.to === asset.path)?.[0] ?? asset.path;
  moves.paths.set(listed, { to, runFolder: !!asset.runFolder });
  assetMoves.set(run.id, moves);
}

export const assetGroup = asset => (asset.prShot ? 'pr' : asset.mockup ? 'mockups' : asset.linked ? 'linked' : 'files');

export const runAssets = run => {
  const known = runPatches.get(run?.id);
  const media = (known && known.key === patchKey(run) && known.files || []).filter(file => file.media);
  const mockups = runMockups(run);
  const mockupBuiltPaths = new Set(mockups.map(asset => asset.built?.path).filter(Boolean));
  const prShots = runPrShots(run, mockupBuiltPaths);
  const linked = [...(assetsTab.linked.get(run?.id)?.values() || [])];
  const ordered = [...media.filter(file => !file.removed), ...runFolderClips(run?.files),
    ...prShots, ...mockups, ...media.filter(file => file.removed), ...linked];
  const byPath = new Map();
  for (const asset of ordered) {
    if (!byPath.has(asset.path)) byPath.set(asset.path, asset);
  }
  return movedAssets(run, [...byPath.values()]);
};

export function hasAssets(run, { playableOnly = false } = {}) {
  const assets = runAssets(run);
  if (playableOnly) return assets.some(asset => (isClip(asset) && !asset.removed) || (assetsTab.forcedOpen.has(run?.id) && asset.linked));
  return assets.length > 0;
}

const ASSET_ICON = (body, size = 16) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
export const ASSET_ICONS = {
  audio: ASSET_ICON('<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>'),
  video: ASSET_ICON('<rect x="3" y="5" width="13" height="14" rx="2"/><path d="m16 10 5-3v10l-5-3"/>'),
  image: ASSET_ICON('<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>'),
  play: ASSET_ICON('<path d="M7 4.5v15l12-7.5z" fill="currentColor"/>'),
  pause: ASSET_ICON('<rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor"/>'),
  prev: ASSET_ICON('<path d="M6 5v14"/><path d="M19 5 9 12l10 7z" fill="currentColor"/>'),
  next: ASSET_ICON('<path d="M18 5v14"/><path d="m5 5 10 7-10 7z" fill="currentColor"/>'),
};

export function clockTime(seconds) {
  if (!Number.isFinite(seconds)) return '–:––';
  const whole = Math.max(0, Math.floor(seconds));
  const pad = value => String(value).padStart(2, '0');
  const [h, m, s] = [Math.floor(whole / 3600), Math.floor(whole / 60) % 60, whole % 60];
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

export function unwrapMediaPath(rawPath) {
  let path = String(rawPath || '').trim();
  if (/^file:\/\//i.test(path)) {
    try {
      const url = new URL(path);
      if (url.hostname && url.hostname.toLowerCase() !== 'localhost') return '';
      path = decodeURIComponent(url.pathname);
    } catch {
      return '';
    }
  }
  return path.replace(/\\/g, '/');
}

export function assetPathOnDisk(run, rawPath) {
  const path = unwrapMediaPath(rawPath);
  if (!path) return null;
  if (/^(?:\/|~\/)/.test(path)) return path;
  const rel = path.replace(/^\.\//, '');
  const runsDir = window.ORC_INSTANCE?.runsDir?.replace(/\/+$/, '');
  if (runsDir && run?.id && (run.files || []).some(file => file.path === rel)) {
    return `${runsDir}/${run.id}/${rel}`;
  }
  return run ? checkoutPathOnDisk(run, rel) : null;
}
