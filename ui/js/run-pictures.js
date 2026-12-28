// The pictures and clips a run leaves behind, the stars kept on them, and the
// dialog that shows one large. The home strip (home-media.js) and the gallery
// (run-gallery.js) both read them here.
import { runShotManifest } from './assets-state.js';
import { mediaKind } from './chat-timeline.js';
import { esc, fileUrl } from './core.js';

export const pictureId = ({ runId, path }) => JSON.stringify([runId, path]);
const fileVersion = file => [file.mtime, file.size];
const safeFile = path => path && !path.includes('\\') && path.split('/').every(part => part && !part.startsWith('.'));
export const isMovie = path => /^media\/[^/]+$/.test(path) && mediaKind(path) === 'video';

export const galleryMovie = path => isMovie(path) || (/^(playthroughs|cutscenes|menus)\/[^/]+$/.test(path) && mediaKind(path) === 'video');

function captureName(path) {
  const name = path.split('/').pop().replace(/\.[^.]+$/, '');
  return /^(clip|video|view)$/i.test(name) ? '' : name;
}

// A run's After pictures in order, then its clips.
export function runPictures(run, manifests, { computer = null, gallery = false } = {}) {
  const files = new Map((run.files || []).map(file => [file.path, file]));
  const origin = computer?.href || (run.owner && run.origin);
  const urlFor = file => {
    const path = fileUrl(run.originalId || run.id, file.path) + '?v=' + encodeURIComponent(fileVersion(file).join(':'));
    return origin ? new URL(path, origin).href : path;
  };
  const found = new Map();
  const add = (path, title, beforePath) => {
    const file = files.get(path);
    const kind = mediaKind(path);
    if (!file || file.size === 0 || !safeFile(path) || !['image', 'video'].includes(kind)) return;
    const asset = { path, runId: run.id, version: fileVersion(file), video: kind === 'video', title: title || run.meta.title || path.split('/').pop(),
      url: urlFor(file) };
    if (asset.video) {
      const cover = ['jpg', 'png', 'webp'].map(ext => files.get(path.replace(/\.[^.]+$/, '.poster.' + ext)))
        .find(file => file?.size);
      if (cover) asset.poster = urlFor(cover);
    }
    const before = beforePath && files.get(beforePath);
    if (before?.size && safeFile(beforePath) && mediaKind(beforePath) === 'image') asset.before = urlFor(before);
    found.set(path, asset);
  };
  // Linked home rows carry their shots.
  let shots = run.owner ? run.shots : null;
  if (!run.owner && !computer && files.has('shots/manifest.json')) {
    const manifest = runShotManifest(run, manifests);
    shots = manifest?.shots;
  }
  for (const shot of shots || []) {
    if (shot.afterPath.startsWith('shots/after/')) add(shot.afterPath, shot.flow, shot.beforePath);
  }
  if (computer) {
    for (const path of files.keys()) {
      if (!path.startsWith('shots/after/') || found.has(path) || mediaKind(path) !== 'image') continue;
      add(path, '');
    }
  }
  for (const path of files.keys()) {
    if (gallery ? galleryMovie(path) : isMovie(path)) add(path, gallery ? captureName(path) : '');
  }
  return [...found.values()].filter(asset => !computer || !asset.video || asset.poster);
}

// A still makes a quick cover without having to play a clip.
export function pictureCover(items, preferred) {
  return (preferred && items.find(preferred))
    || items.find(({ path, video }) => !video && !/\.gif$/i.test(path)) || items[0];
}

// ---------- stars ----------
// Kept in this browser, a list for each project.
const STARS_KEY = 'orcHomeStars:';
function parseStars(key) {
  try {
    const ids = JSON.parse(localStorage.getItem(key));
    return new Set(Array.isArray(ids) ? ids : []);
  } catch { return new Set(); }
}
export const readStars = project => parseStars(STARS_KEY + project);
export function writeStars(project, stars) {
  try { localStorage.setItem(STARS_KEY + project, JSON.stringify([...stars])); } catch {}
}

const starLists = () => {
  try { return Object.keys(localStorage).filter(key => key.startsWith(STARS_KEY)).map(key => key.slice(STARS_KEY.length)); } catch { return []; }
};
const starredFile = id => {
  try { return JSON.parse(id); } catch { return []; }
};
export function starredRuns(stars) {
  return new Set([...stars].map(id => starredFile(id)?.[0]).filter(id => typeof id === 'string'));
}
// Every starred path, by its run.
export function starsByRun() {
  const byRun = new Map();
  for (const project of starLists()) {
    for (const id of readStars(project)) {
      const [runId, path] = starredFile(id);
      if (runId) byRun.set(runId, (byRun.get(runId) || new Set()).add(path));
    }
  }
  return byRun;
}
// A run with any star loses them all. One without gets it on `path`, its cover.
export function toggleRunStar(project, runId, path = '') {
  const held = starsByRun().has(runId);
  if (!held) {
    writeStars(project, readStars(project).add(pictureId({ runId, path })));
    return true;
  }
  for (const list of starLists()) {
    const stars = readStars(list), kept = [...stars].filter(id => starredFile(id)[0] !== runId);
    if (kept.length !== stars.size) writeStars(list, kept);
  }
  return false;
}

// ---------- icons ----------
export const homeIcon = (path, size = 16) => `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
export const closeIcon = homeIcon('M6 6l12 12M6 18 18 6', 14);
export const starIcon = homeIcon('m12 2 3.1 6.4 7 1-5.1 5 1.2 7L12 18l-6.2 3.4 1.2-7-5.1-5 7-1Z', 15);
export const playIcon = homeIcon('M6 4L20 12 6 20Z', 12);
export const galleryIcon = homeIcon('M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM3.5 17.5l5-5 4 4 3-3 5 5M15.5 9.2h.01');
export const previousIcon = homeIcon('m15 6-6 6 6 6');
export const nextIcon = homeIcon('m9 6 6 6-6 6');

// ---------- one picture, large ----------
// Several take arrows. `runHref` adds the way to the run they came from.
export function previewPictures(items, opener, { at: first = 0, runHref = '', title = '', fallback, onShow, onError } = {}) {
  const page = opener.closest('#new-view, #run-gallery-view');
  const dialog = document.createElement('dialog');
  dialog.className = 'home-preview';
  dialog.dataset.trackArea = 'Merge preview';
  dialog.innerHTML = `<header><strong></strong>
    ${items.length > 1 ? `<span class="home-preview-step"><button type="button" aria-label="Previous picture">${previousIcon}</button><span role="status"></span><button type="button" aria-label="Next picture">${nextIcon}</button></span>` : ''}
    ${runHref ? `<a href="${esc(runHref)}">Open run</a>` : ''}
    <button type="button" data-close aria-label="Close preview">${closeIcon}</button></header><div></div>`;
  const stage = dialog.lastElementChild;
  let at = 0, media;
  function show(next) {
    at = (next + items.length) % items.length;
    const asset = items[at];
    media?.pause?.();
    media = document.createElement(asset.video ? 'video' : 'img');
    if (asset.video) {
      media.controls = true;
      media.playsInline = true;
    } else media.alt = asset.title;
    const drawn = media;
    media.onerror = () => {
      if (drawn !== media || !dialog.open) return;
      if (onError) onError(asset);
      else drawn.replaceWith(runHref ? 'This picture could not be loaded.' : 'This preview is unavailable. Choose another reference.');
    };
    media.src = asset.url;
    stage.replaceChildren(media);
    dialog.setAttribute('aria-label', title || asset.title);
    dialog.querySelector('strong').textContent = title || asset.title;
    const count = dialog.querySelector('[role=status]');
    if (count) count.textContent = `${at + 1} of ${items.length}`;
    onShow?.(asset, media);
    if (asset.video && dialog.open) media.play().catch(() => {});
  }
  const [previous, next] = dialog.querySelectorAll('.home-preview-step button');
  if (next) {
    previous.onclick = () => show(at - 1);
    next.onclick = () => show(at + 1);
    dialog.addEventListener('keydown', event => {
      const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (!by || event.target.matches('video') || event.metaKey || event.ctrlKey || event.altKey) return;
      event.preventDefault();
      show(at + by);
    });
  }
  show(first);
  page.append(dialog);
  const close = () => dialog.close();
  const openedAt = location.hash;
  window.addEventListener('hashchange', close, { once: true });
  dialog.querySelector('[data-close]').onclick = close;
  dialog.onclick = event => { if (event.target === dialog) dialog.close(); };
  dialog.addEventListener('close', () => {
    window.removeEventListener('hashchange', close);
    media.pause?.();
    dialog.remove();
    if (location.hash === openedAt && !page.hidden) (opener.isConnected ? opener : fallback)?.focus({ preventScroll: true });
  });
  dialog.showModal();
  if (items[at].video) media.play().catch(() => {});
  return dialog;
}
