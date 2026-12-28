// Only Pull request promotes previews to playable recordings. The Ship offer and
// the picture viewer share an image-only list, including on older runs.
import { versionedFileUrl } from './core.js';
import { assetUrl, runDiffFiles, runShotManifest } from './assets-state.js';
import { mediaKind } from './chat-timeline.js';

export function comparisonKey(src) {
  const url = new URL(src, location.href);
  const path = url.searchParams.get('path');
  return url.origin + url.pathname + (path ? '?' + path : '');
}

function localSource(src) {
  if (!src) return null;
  const url = new URL(src, location.href);
  if (url.origin !== location.origin) return null;
  const file = /^\/runs\/([^/]+)\/(.+)$/.exec(url.pathname);
  const checkout = /^\/api\/runs\/([^/]+)\/media$/.exec(url.pathname);
  if (!file && !checkout) return null;
  try {
    const owner = decodeURIComponent((file || checkout)[1]);
    const path = file ? decodeURIComponent(file[2]) : url.searchParams.get('path');
    if (!path || path.split('/').includes('..')) return null;
    return { path, owner, runFolder: !!file, url: url.href };
  } catch { return null; }
}

export const videoLink = src => mediaKind(localSource(src)?.path) === 'video';

// Side may be a folder or part of the name. Keep the rest of the path:
// two scenes called "drop" in different folders aren't interchangeable.
function recordingKey(path, side) {
  const parts = path.replace(/^(shots|media)\//, '').replace(/\.[^.]+$/, '').toLowerCase().split(/[/_. -]+/);
  if (!parts.includes(side) || parts.includes(side === 'after' ? 'before' : 'after')) return null;
  return parts.filter(part => part !== side).join('/') || side;
}

export function comparisonMedia(run, manifest, evidence) {
  const shots = manifest ? runShotManifest(run).shots : [];
  const file = path => path && versionedFileUrl(run.id, path);
  const rows = shots.map(shot => ({ name: shot.flow, isNew: shot.new,
    before: file(shot.beforePath), after: file(shot.afterPath), shot }));
  const recordings = (run.files || []).filter(item => mediaKind(item.path) === 'video');
  const checkout = manifest ? (runDiffFiles(run) || []).filter(item => item.media === 'video') : [];

  function resolve(src, side, shot) {
    const original = localSource(src);
    if (!original) return null;
    const own = original.owner === run.id && manifest;
    const details = shot?.recordings?.[side];
    const fps = details?.fps ?? shot?.fps;
    const recording = source => ({ ...source, side, fps: Number.isFinite(fps) && fps > 0 ? fps : null });
    const asset = own && original.runFolder && !run.files.some(item => item.path === original.path)
      && checkout.find(item => item.path === original.path);
    if (mediaKind(original.path) === 'video') {
      return recording(asset ? localSource(assetUrl(run.id, asset)) : original);
    }
    if (!own || !original.runFolder || !/\.gif$/i.test(original.path)) return null;
    const explicit = typeof details === 'string' ? details : details?.path;
    if (explicit) {
      const found = recordings.find(item => item.path === explicit);
      const changed = checkout.find(item => item.path === explicit);
      const url = found ? file(found.path) : changed && assetUrl(run.id, changed);
      return url ? recording(localSource(url)) : null;
    }
    const key = recordingKey(original.path, side);
    if (!key) return null;
    const matches = recordings.filter(item => recordingKey(item.path, side) === key);
    return matches.length === 1 ? recording(localSource(file(matches[0].path))) : null;
  }

  function prepare(screen) {
    const key = comparisonKey(screen.after);
    const matches = rows.filter(entry => comparisonKey(entry.after) === key
      && (!screen.before || (entry.before && comparisonKey(entry.before) === comparisonKey(screen.before))));
    const row = matches.length === 1 ? matches[0] : null;
    const shot = screen.shot || row?.shot;
    const before = screen.before || (row && videoLink(row.before) ? row.before : null);
    const tracks = [resolve(before, 'before', shot), resolve(screen.after, 'after', shot)].filter(Boolean);
    return { ...screen, before, tracks };
  }

  // The server omits video rows and sometimes only the Before half. Keep
  // manifest order, taking richer picture captions and QA links from evidence.
  const reported = new Map((evidence || []).filter(item => item.after).map(item => [comparisonKey(item.after), item]));
  const extra = [];
  for (const row of rows) {
    const key = comparisonKey(row.after);
    const item = reported.get(key);
    const screen = prepare(item || row);
    if (item || !evidence || screen.tracks.length) extra.push(screen);
    reported.delete(key);
  }
  if (manifest) extra.push(...[...reported.values()].map(prepare));
  return { prepare, extra };
}
