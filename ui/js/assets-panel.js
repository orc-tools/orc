import { $, esc, fileUrl } from './core.js';
import { isClip, mediaKind } from './chat-timeline.js';
import { clipError, clipPlayback, onClipChange, onClipTime, playClips, seekClip, setClipsPaused, stopClips } from './clip-player.js';
import { revealDiffPanel } from './panel-navigation.js';
import { assetsMenuAvailable, openAssetMenu } from './assets-menu.js';
import {
  ASSET_ICONS, assetGroup, assetPathOnDisk, assetUrl, assetsTab, clipUrl,
  clockTime, hasAssets, loadRunDiffFiles, mediaUrl, onRunDiffFiles,
  recordAssetMove, runAssets, runDiffFiles, unwrapMediaPath,
} from './assets-state.js';
export {
  ASSET_ICONS, assetPathOnDisk, clipUrl, clockTime, hasAssets,
  loadRunDiffFiles, mediaUrl, onRunDiffFiles, runDiffFiles,
};

const KIND_NAMES = { audio: 'Audio', video: 'Video', image: 'Image' };
const GROUP_LABELS = { files: 'Changed files', pr: 'PR screenshots', mockups: 'Mockups', linked: 'Opened from chat' };
const SEEK_STEP = 5;

const isImagePair = asset => Boolean(asset?.built || (asset?.prShot && asset.before && asset.before.media === 'image' && asset.after?.media === 'image'));

const assetPlayback = runId => clipPlayback(runId, 'assets');
const durationKey = (runId, path) => `${runId}:${path}`;

// What the player at the top shows: the clip playing, else the last one
// picked or played, else the first asset.
function selectedAsset(assets) {
  const runId = assetsTab.run.id;
  const playing = assetPlayback(runId);
  const path = playing?.path || assetsTab.picked.get(runId);
  return assets.find(asset => asset.path === path) || assets[0] || null;
}

// One metadata probe at a time, so a run with dozens of clips doesn't fire
// dozens of requests at once.
function probeDurations(run, assets) {
  if (assetsTab.probing) return;
  const asset = assets.find(item => isClip(item) && !assetsTab.durations.has(durationKey(run.id, item.path)));
  if (!asset) return;
  assetsTab.probing = true;
  const probe = document.createElement(asset.media === 'video' ? 'video' : 'audio');
  const done = seconds => {
    assetsTab.durations.set(durationKey(run.id, asset.path), seconds);
    probe.removeAttribute('src');
    probe.load();
    assetsTab.probing = false;
    if (assetsTab.run?.id === run.id) renderAssets();
  };
  probe.preload = 'metadata';
  probe.addEventListener('loadedmetadata', () => done(Number.isFinite(probe.duration) ? probe.duration : NaN), { once: true });
  probe.addEventListener('error', () => done(NaN), { once: true });
  probe.src = assetUrl(run.id, asset);
}

// The pictures the stage shows for `asset`, as the picture viewer
// (ui/js/palette.js) takes them: a mockup and what was built from it, or a
// PR screenshot's Before and After, are one pair so the viewer switches between
// them; a lone image has no pair.
function stagePictures(asset, runId) {
  const name = asset.path.split('/').pop();
  if (asset.built) {
    return [
      { src: assetUrl(runId, asset), alt: `Mockup ${name}`, label: 'Mockup', set: 0 },
      { src: fileUrl(runId, asset.built.path), alt: `Built ${asset.built.flow || name}`, label: 'Built', set: 0 },
    ];
  }
  if (asset.prShot && asset.before && asset.before.media === 'image' && asset.after?.media === 'image') {
    return [
      { src: fileUrl(runId, asset.before.path), alt: `Before ${asset.flow}`, label: 'Before', set: 0 },
      { src: fileUrl(runId, asset.after.path), alt: `After ${asset.flow}`, label: 'After', set: 0 },
    ];
  }
  if (asset.prShot && asset.media === 'image') {
    return [{ src: fileUrl(runId, asset.after.path), alt: `After ${asset.flow}`, label: '', set: -1 }];
  }
  return asset.media === 'image' ? [{ src: assetUrl(runId, asset), alt: name, label: '', set: -1 }] : [];
}

// Each picture is a button that opens it full screen.
const zoomHtml = (picture, index) => `<button type="button" class="assets-zoom" data-zoom="${index}" data-focus-key="zoom:${index}" aria-label="${esc(`Open ${picture.alt} full screen`)}" title="Open full screen (Enter)"><img src="${esc(picture.src)}" alt="${esc(picture.alt)}"></button>`;

function stageHtml(asset, runId) {
  if (!asset) return '';
  const name = esc(asset.path.split('/').pop());
  const pictures = stagePictures(asset, runId);
  if (isImagePair(asset)) {
    return pictures.map((picture, index) => `<figure class="assets-pair-pane">${zoomHtml(picture, index)}<figcaption>${esc(picture.label)}</figcaption></figure>`).join('\n      ');
  }
  if (asset.media === 'image') return zoomHtml(pictures[0], 0);
  if (asset.media === 'video') return '';
  return `<div class="assets-stage-audio">${ASSET_ICONS.audio}<span>${name}</span></div>`;
}

function listHtml(assets, selected, runId, playing) {
  const showGroups = assets.some(asset => asset.prShot);
  let lastGroup = null;
  return assets.map(asset => {
    const group = assetGroup(asset);
    let heading = '';
    if (showGroups && group !== lastGroup) {
      const next = lastGroup !== null ? ' assets-group-next' : '';
      lastGroup = group;
      heading = `<li class="assets-group${next}" role="presentation">${esc(GROUP_LABELS[group])}</li>`;
    }
    const seconds = assetsTab.durations.get(durationKey(runId, asset.path));
    let name, folder, meta, title;
    if (asset.prShot) {
      name = asset.flow;
      folder = 'shots';
      const pairLabel = asset.before ? 'Before / After' : 'After';
      meta = [asset.media === 'video' ? KIND_NAMES.video : '', pairLabel, Number.isFinite(seconds) ? clockTime(seconds) : ''].filter(Boolean).join(' · ');
      title = asset.before ? `${asset.before.path} → ${asset.after.path}` : asset.after.path;
    } else {
      name = asset.path.split('/').pop();
      folder = asset.path.slice(0, -name.length).replace(/\/$/, '');
      const where = asset.planRun ? 'Plan mockup'
        : asset.sourceRun ? `Run ${asset.sourceRun}`
        : asset.external ? 'Session'
        : asset.mockup ? 'Mockup'
        : asset.runFolder ? 'Run folder' : '';
      meta = [KIND_NAMES[asset.media], asset.removed ? 'Removed' : '', where, Number.isFinite(seconds) ? clockTime(seconds) : ''].filter(Boolean).join(' · ');
      title = asset.path;
    }
    const current = asset === selected;
    const state = current && playing ? (playing.paused ? ', paused' : ', playing') : '';
    return `${heading}<li><button type="button" class="assets-item${asset.removed ? ' is-removed' : ''}" data-asset="${esc(asset.path)}" data-focus-key="asset:${esc(asset.path)}"${current ? ' aria-current="true"' : ''} title="${esc(title)}" aria-label="${esc(`${name}, ${meta}${state}`)}">
      <span class="assets-item-icon" aria-hidden="true">${ASSET_ICONS[asset.media]}</span>
      <span class="assets-item-name">${esc(name)}</span>
      <span class="assets-item-path chat-mono">${esc(folder)}</span>
      <span class="assets-item-meta">${esc(meta)}</span>
    </button></li>`;
  }).join('');
}

// Moves the scrubber and the clock without redrawing anything else, so a
// drag stays under the pointer.
function paintAssetsTime() {
  const body = $('run-assets-body');
  const run = assetsTab.run;
  const scrubber = body.querySelector('.assets-scrubber');
  if (!run || !scrubber) return;
  const assets = runAssets(run);
  const selected = selectedAsset(assets);
  const playing = assetPlayback(run.id);
  const live = playing && playing.path === selected?.path;
  const known = assetsTab.durations.get(durationKey(run.id, selected?.path));
  const duration = live && playing.duration !== null ? playing.duration : Number.isFinite(known) ? known : null;
  const time = live ? playing.time : 0;
  scrubber.disabled = !selected || !isClip(selected) || duration === null;
  scrubber.max = String(duration ?? 0);
  if (!assetsTab.scrubbing) scrubber.value = String(Math.min(time, duration ?? 0));
  const progress = duration ? Math.min(1, Number(scrubber.value) / duration) : 0;
  scrubber.style.setProperty('--progress', `${(progress * 100).toFixed(2)}%`);
  scrubber.setAttribute('aria-valuetext', `${clockTime(time)} of ${clockTime(duration ?? NaN)}`);
  body.querySelector('.assets-time').textContent = clockTime(time);
  body.querySelector('.assets-duration').textContent = clockTime(duration ?? NaN);
}

function renderAssets() {
  const body = $('run-assets-body');
  const run = assetsTab.run;
  if (!run) return;
  const assets = runAssets(run);
  if (!assets.length) {
    body.innerHTML = '<p class="run-diff-note" role="status">No images, audio or video in this run.</p>';
    return;
  }
  const playing = assetPlayback(run.id);
  if (playing && playing.duration !== null) assetsTab.durations.set(durationKey(run.id, playing.path), playing.duration);
  const selected = selectedAsset(assets);
  const live = playing && playing.path === selected.path;
  const index = assets.indexOf(selected);
  const view = $('run-panel-assets');
  const hadFocus = view.contains(document.activeElement);
  const focusKey = hadFocus ? document.activeElement.dataset.focusKey : null;
  if (!body.querySelector('.assets-player')) {
    body.innerHTML = `<section class="assets-player" aria-label="Player">
      <div class="assets-stage"></div>
      <div class="assets-transport">
        <button type="button" class="diff-tool" data-assets-action="prev" data-focus-key="prev" aria-label="Previous asset" title="Previous asset (↑ or [)">${ASSET_ICONS.prev}</button>
        <button type="button" class="diff-tool assets-toggle" data-assets-action="toggle" data-focus-key="toggle"></button>
        <button type="button" class="diff-tool" data-assets-action="next" data-focus-key="next" aria-label="Next asset" title="Next asset (↓ or ])">${ASSET_ICONS.next}</button>
        <span class="assets-time"></span>
        <input type="range" class="assets-scrubber" aria-label="Seek" min="0" max="0" step="0.01" value="0" data-focus-key="seek">
        <span class="assets-duration"></span>
        <div class="assets-image-meta" hidden>
          <span class="assets-index"></span>
          <button type="button" class="assets-fullscreen" data-zoom="0" data-focus-key="fullscreen" title="Open full screen (Enter)"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>Full screen</button>
        </div>
      </div>
      <p class="assets-now"><span class="assets-now-name"></span><span class="assets-now-path chat-mono"></span><a class="assets-now-open" target="_blank" rel="noopener" hidden>Open mockup</a></p>
      <p class="assets-error" role="status" hidden></p>
    </section>
    <ul class="assets-list" style="scroll-padding-block:6px" aria-label="Assets"></ul>`;
  }
  const stage = body.querySelector('.assets-stage');
  const pair = isImagePair(selected);
  const media = live && selected.media === 'video' ? playing.media : null;
  const stageKey = `${selected.path}:${media ? 'live' : 'idle'}:${selected.built?.path || ''}:${selected.before?.path || ''}`;
  if (stage.dataset.key !== stageKey) {
    stage.dataset.key = stageKey;
    stage.dataset.kind = pair ? 'pair' : selected.media;
    stage.innerHTML = stageHtml(selected, run.id);
    if (selected.media === 'image' && !pair) {
      const zoom = stage.querySelector('.assets-zoom');
      const img = zoom?.querySelector('img');
      if (img) {
        const key = durationKey(run.id, selected.path);
        img.addEventListener('error', () => {
          assetsTab.imageErrors.set(key, `Couldn't load ${selected.path.split('/').pop()} — the file may be missing on disk.`);
          img.hidden = true;
          zoom.disabled = true;
          if (assetsTab.run?.id === run.id) renderAssets();
        }, { once: true });
        img.addEventListener('load', () => {
          const hadError = assetsTab.imageErrors.delete(key);
          img.hidden = false;
          zoom.disabled = false;
          if (hadError && assetsTab.run?.id === run.id) renderAssets();
        }, { once: true });
      }
    }
    // An idle video shows its first frame until it plays.
    if (selected.media === 'video') {
      const video = media || Object.assign(document.createElement('video'), { preload: 'metadata', muted: true, src: assetUrl(run.id, selected) });
      video.setAttribute('aria-label', selected.path.split('/').pop());
      stage.append(video);
    }
  }
  if (selected.media === 'image' && !pair) {
    const failed = assetsTab.imageErrors.has(durationKey(run.id, selected.path));
    const zoom = stage.querySelector('.assets-zoom');
    const img = zoom?.querySelector('img');
    if (img) img.hidden = failed;
    if (zoom) zoom.disabled = failed;
  }
  body.querySelector('.assets-transport').dataset.kind = selected.media;
  const imageMeta = body.querySelector('.assets-image-meta');
  const isImage = selected.media === 'image';
  imageMeta.hidden = !isImage;
  if (isImage) {
    body.querySelector('.assets-index').textContent = `${index + 1} / ${assets.length}`;
    body.querySelector('.assets-fullscreen').disabled = !pair && assetsTab.imageErrors.has(durationKey(run.id, selected.path));
  }
  const toggle = body.querySelector('.assets-toggle');
  const running = live && !playing.paused;
  toggle.disabled = !isClip(selected);
  toggle.innerHTML = running ? ASSET_ICONS.pause : ASSET_ICONS.play;
  toggle.setAttribute('aria-label', running ? 'Pause' : 'Play');
  toggle.title = running ? 'Pause (Space)' : 'Play (Space)';
  body.querySelector('[data-assets-action="prev"]').disabled = index <= 0;
  body.querySelector('[data-assets-action="next"]').disabled = index >= assets.length - 1;
  const name = selected.prShot ? selected.flow : selected.path.split('/').pop();
  body.querySelector('.assets-now-name').textContent = name;
  body.querySelector('.assets-now-path').textContent = selected.removed ? `Removed: ${selected.path}`
    : selected.prShot ? (selected.before ? 'PR screenshots · Before / After' : 'PR screenshots · After')
    : selected.planRun ? `Plan ${selected.planRun}: ${selected.path}`
    : selected.sourceRun ? `Run ${selected.sourceRun}: ${selected.path}`
    : selected.mockup ? `Mockup: ${selected.path}`
    : selected.runFolder ? `Run folder: ${selected.path}` : selected.path;
  const error = body.querySelector('.assets-error');
  const message = isClip(selected)
    ? (clipError(run.id) || '')
    : (assetsTab.imageErrors.get(durationKey(run.id, selected.path)) || '');
  if (error.textContent !== message) error.textContent = message;
  error.hidden = !message;
  const open = body.querySelector('.assets-now-open');
  open.hidden = !selected.page;
  if (selected.page) open.href = fileUrl(selected.page.run, selected.page.path);
  else open.removeAttribute('href');
  body.querySelector('.assets-list').innerHTML = listHtml(assets, selected, run.id, live ? playing : null);
  paintAssetsTime();
  if (hadFocus && !view.contains(document.activeElement)) {
    const restored = focusKey && body.querySelector(`[data-focus-key="${CSS.escape(focusKey)}"]`);
    // Disabling prev/next/toggle/seek drops focus to body; keep it in the panel.
    if (restored && !restored.disabled) restored.focus({ preventScroll: true });
    else view.focus({ preventScroll: true });
  }
  probeDurations(run, assets);
}

export function showAssetsPanel(run) {
  if (assetsTab.run?.id !== run.id) $('run-assets-body').replaceChildren();
  assetsTab.run = run;
  renderAssets();
}

export function openAssetClips(run, paths) {
  revealDiffPanel('assets');
  const byPath = new Map(runAssets(run).filter(asset => isClip(asset) && !asset.removed)
    .map(asset => [asset.listedPath || asset.path, asset]));
  const clips = paths.map(path => byPath.get(path)).filter(Boolean);
  if (!clips.length) return;
  const playing = assetPlayback(run.id);
  const active = clips.find(asset => asset.path === playing?.path);
  if (!active) playAssets(run.id, clips);
  revealAsset((active || clips[0]).path);
}

function runFolderRef(run, normalized) {
  const runsDir = window.ORC_INSTANCE?.runsDir?.replace(/\/+$/, '');
  if (runsDir && normalized.startsWith(`${runsDir}/`)) {
    const rest = normalized.slice(runsDir.length + 1);
    const slash = rest.indexOf('/');
    if (slash > 0 && slash < rest.length - 1) {
      return { ownerId: rest.slice(0, slash), rel: rest.slice(slash + 1) };
    }
  }
  const homeRun = /^~\/\.orc\/runs\/([^/]+)\/(.+)$/.exec(normalized);
  if (homeRun) return { ownerId: homeRun[1], rel: homeRun[2] };
  return null;
}

function checkoutRootsOf(run) {
  return [
    run?.meta?.worktree?.path,
    run?.meta?.repoPath,
    run?.meta?.mainRepoPath,
    ...(Array.isArray(run?.meta?.repositories)
      ? run.meta.repositories.flatMap(repo => [repo?.worktree?.path, repo?.repoPath, repo?.mainRepoPath])
      : []),
  ].filter(root => typeof root === 'string' && root.trim()).map(root => root.replace(/\\/g, '/').replace(/\/+$/, ''));
}

export function openRunAsset(run, rawPath, { play = true, sourceRun = null } = {}) {
  if (!run?.id) return false;
  const normalized = unwrapMediaPath(rawPath);
  if (!normalized) return false;
  const media = mediaKind(normalized);
  if (!media) return false;
  const existing = runAssets(run);
  let target = null;
  if (sourceRun) {
    const rel = normalized.replace(/^\/+/, '');
    if (sourceRun === run.id) {
      target = existing.find(asset => asset.runFolder && (asset.path === rel || asset.listedPath === rel || (asset.prShot && (asset.before?.path === rel || asset.after?.path === rel))));
    } else {
      target = existing.find(asset => (asset.sourceRun === sourceRun || asset.planRun === sourceRun)
        && (asset.path === rel || asset.listedPath === rel));
    }
    if (!target) {
      target = { path: rel, media, runFolder: true, ...(sourceRun !== run.id ? { sourceRun } : {}), linked: true };
    }
  } else {
    const runMatch = runFolderRef(run, normalized);
    if (runMatch) {
      const { ownerId, rel } = runMatch;
      if (ownerId === run.id) {
        target = existing.find(asset => asset.runFolder && (asset.path === rel || asset.listedPath === rel || (asset.prShot && (asset.before?.path === rel || asset.after?.path === rel))))
          || { path: rel, media, runFolder: true, linked: true };
      } else {
        target = existing.find(asset => (asset.sourceRun === ownerId || asset.planRun === ownerId)
          && (asset.path === rel || asset.listedPath === rel))
          || { path: rel, media, runFolder: true, sourceRun: ownerId, linked: true };
      }
    } else {
      const checkoutRoot = checkoutRootsOf(run).find(root => normalized.startsWith(`${root}/`));
      if (checkoutRoot) {
        const rel = normalized.slice(checkoutRoot.length + 1);
        target = existing.find(asset => !asset.runFolder && !asset.sourceRun && !asset.planRun
          && (asset.path === rel || asset.listedPath === rel))
          || { path: rel, media, linked: true };
      } else if (!normalized.startsWith('/') && !normalized.startsWith('~/')) {
        const rel = normalized.replace(/^\.\//, '');
        target = existing.find(asset => asset.path === rel || asset.listedPath === rel || (asset.prShot && (asset.before?.path === rel || asset.after?.path === rel)));
        if (!target) {
          const inRun = (run.files || []).some(file => file.path === rel);
          target = { path: rel, media, ...(inRun ? { runFolder: true } : {}), linked: true };
        }
      } else {
        target = existing.find(asset => asset.path === normalized)
          || { path: normalized, media, external: true, diskPath: normalized, linked: true };
      }
    }
  }
  assetsTab.forcedOpen.add(run.id);
  if (!existing.includes(target)) {
    let linked = assetsTab.linked.get(run.id);
    if (!linked) {
      linked = new Map();
      assetsTab.linked.set(run.id, linked);
    }
    linked.set(target.path, target);
  }
  if (assetsTab.imageErrors.delete(durationKey(run.id, target.path))) {
    $('run-assets-body')?.querySelector('.assets-stage')?.removeAttribute('data-key');
  }
  assetsTab.run = run;
  assetsTab.picked.set(run.id, target.path);
  revealDiffPanel('assets');
  if (isClip(target)) {
    const playing = assetPlayback(run.id);
    if (playing?.path === target.path) {
      if (play && playing.paused) setClipsPaused(false);
      else renderAssets();
    } else if (play) {
      playAssets(run.id, [target]);
    } else {
      renderAssets();
    }
  } else {
    stopClips();
    renderAssets();
  }
  revealAsset(target.path);
  return true;
}

function playAssets(runId, assets, options) {
  const urls = new Map(assets.map(asset => [asset.path, assetUrl(runId, asset)]));
  playClips(runId, [...urls.keys()], (_, path) => urls.get(path), { ...options, owner: 'assets' });
}

// Plays or shows one asset. A clip plays on its own and stops when it ends,
// keeping the player's play or pause and starting from `at` seconds in.
function pickAsset(asset, { paused = false, at = 0 } = {}) {
  const run = assetsTab.run;
  assetsTab.picked.set(run.id, asset.path);
  if (!isClip(asset)) {
    stopClips();
    renderAssets();
    return;
  }
  playAssets(run.id, [asset], { paused, at });
}

// The menu renamed or deleted `asset`: the list and the player follow it.
function assetChanged(asset, to) {
  const run = assetsTab.run;
  if (!run) return;
  // A queued playlist still names the old path, so any playback stops.
  if (assetPlayback(run.id)) stopClips();
  recordAssetMove(run, asset, to);
  if (assetsTab.picked.get(run.id) === asset.path) {
    if (to) assetsTab.picked.set(run.id, to);
    else assetsTab.picked.delete(run.id);
  }
  const seconds = assetsTab.durations.get(durationKey(run.id, asset.path));
  if (to && seconds !== undefined) assetsTab.durations.set(durationKey(run.id, to), seconds);
  renderAssets();
}

const assetMenuHooks = {
  renamed: (asset, to) => assetChanged(asset, to),
  deleted: asset => assetChanged(asset, null),
  // After a delete the selected row takes focus, or the panel when none is left.
  focusAsset: path => {
    const body = $('run-assets-body');
    const selected = assetsTab.run && selectedAsset(runAssets(assetsTab.run));
    const row = [path, selected?.path].filter(Boolean)
      .map(each => body.querySelector(`[data-focus-key="asset:${CSS.escape(each)}"]`)).find(Boolean);
    (row || $('run-panel-assets')).focus({ preventScroll: true });
  },
};

function revealAsset(path, focus = true) {
  const item = $('run-assets-body').querySelector(`[data-focus-key="asset:${CSS.escape(path)}"]`);
  if (!item) return;
  item.scrollIntoView({ block: 'nearest' });
  if (focus) item.focus({ preventScroll: true });
}

function selectAssetAt(index, { focusItem = false } = {}) {
  const run = assetsTab.run;
  const assets = runAssets(run);
  const target = assets[index];
  if (!target) return;
  const inList = !!$('run-assets-body').querySelector('.assets-list')?.contains(document.activeElement);
  if (target !== selectedAsset(assets)) {
    const playing = assetPlayback(run.id);
    // With nothing playing, stepping only moves the selection.
    if (!playing && isClip(target)) {
      assetsTab.picked.set(run.id, target.path);
      renderAssets();
    } else {
      pickAsset(target, { paused: !!playing?.paused });
    }
  }
  revealAsset(target.path, focusItem || inList);
}

function stepAsset(step, options) {
  const assets = runAssets(assetsTab.run);
  const focusedPath = document.activeElement?.closest?.('[data-asset]')?.dataset.asset;
  const anchor = (focusedPath && assets.find(asset => asset.path === focusedPath)) || selectedAsset(assets);
  const index = assets.indexOf(anchor);
  if (index >= 0) selectAssetAt(index + step, options);
}

function toggleAsset() {
  const run = assetsTab.run;
  const selected = selectedAsset(runAssets(run));
  if (!selected || !isClip(selected)) return;
  const playing = assetPlayback(run.id);
  if (playing?.path === selected.path) setClipsPaused(!playing.paused);
  else pickAsset(selected);
}

function seekAsset(seconds) {
  const run = assetsTab.run;
  const selected = selectedAsset(runAssets(run));
  if (!selected || !isClip(selected)) return;
  const playing = assetPlayback(run.id);
  if (playing?.path === selected.path) seekClip(seconds);
  else pickAsset(selected, { paused: true, at: seconds });
}

onClipChange(() => {
  const run = assetsTab.run;
  if (!run) return;
  const playing = assetPlayback(run.id);
  if (playing) assetsTab.picked.set(run.id, playing.path);
  if (!$('run-panel-assets').hidden) renderAssets();
});
onClipTime(() => { if (assetsTab.run && !$('run-panel-assets').hidden) paintAssetsTime(); });
onRunDiffFiles(runId => { if (assetsTab.run?.id === runId && !$('run-panel-assets').hidden) renderAssets(); });

(() => {
  const view = $('run-panel-assets');
  const body = $('run-assets-body');
  view.tabIndex = -1;
  view.style.outline = 'none';
  $('run-panel-tab-assets')?.addEventListener('keydown', event => {
    if (event.key !== 'ArrowDown' || view.hidden || !assetsTab.run || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const assets = runAssets(assetsTab.run);
    if (!assets.length) return;
    const index = assets.indexOf(selectedAsset(assets));
    selectAssetAt(Math.min(Math.max(0, index) + 1, assets.length - 1), { focusItem: true });
    event.preventDefault();
  });
  body.addEventListener('click', event => {
    const zoom = event.target.closest('[data-zoom]');
    if (zoom) {
      const items = stagePictures(selectedAsset(runAssets(assetsTab.run)), assetsTab.run.id);
      if (!items.length) return;
      // The viewer hands focus back to what had it, and WKWebView leaves a
      // clicked <button> unfocused.
      zoom.focus({ preventScroll: true });
      window.postMessage({ type: 'orc-lightbox', items, i: Number(zoom.dataset.zoom) }, location.origin);
      return;
    }
    const item = event.target.closest('[data-asset]');
    if (item) {
      const asset = runAssets(assetsTab.run).find(entry => entry.path === item.dataset.asset);
      if (asset) {
        pickAsset(asset);
        // WKWebView on macOS leaves <button> unfocused on pointer click.
        revealAsset(asset.path);
      }
      return;
    }
    const action = event.target.closest('[data-assets-action]')?.dataset.assetsAction;
    if (!action) return;
    if (action === 'toggle') toggleAsset();
    else if (action === 'prev') stepAsset(-1);
    else if (action === 'next') stepAsset(1);
    const button = body.querySelector(`[data-assets-action="${CSS.escape(action)}"]`);
    (button && !button.disabled ? button : view).focus({ preventScroll: true });
  });
  body.addEventListener('contextmenu', event => {
    const item = event.target.closest('[data-asset]');
    if (!item || !assetsTab.run || !assetsMenuAvailable()) return;
    const asset = runAssets(assetsTab.run).find(entry => entry.path === item.dataset.asset);
    if (!asset) return;
    event.preventDefault();
    openAssetMenu(item, assetsTab.run, asset, event.clientX, event.clientY, assetMenuHooks);
  });
  // Every input seeks at once, so a drag is heard and seen as it moves.
  body.addEventListener('input', event => {
    if (event.target.matches('.assets-scrubber')) seekAsset(Number(event.target.value));
  });
  body.addEventListener('pointerdown', event => {
    if (!event.target.matches('.assets-scrubber')) return;
    assetsTab.scrubbing = true;
    const release = () => {
      assetsTab.scrubbing = false;
      paintAssetsTime();
    };
    window.addEventListener('pointerup', release, { once: true });
    window.addEventListener('pointercancel', release, { once: true });
  });
  view.addEventListener('keydown', event => {
    if (!assetsTab.run || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    const assets = runAssets(assetsTab.run);
    if (!assets.length) return;
    const item = event.target.closest('[data-asset]');
    const onActionButton = !!event.target.closest('[data-assets-action]');
    const onScrubber = event.target.matches('.assets-scrubber');
    const selected = selectedAsset(assets);
    const playing = assetPlayback(assetsTab.run.id);
    if (event.key === ' ') {
      // Native <button> activation on Space clicks the row and restarts from 0:00.
      if (onActionButton || (item && item.dataset.asset !== selected?.path)) return;
      toggleAsset();
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      if (event.shiftKey) return;
      stepAsset(event.key === 'ArrowUp' ? -1 : 1, { focusItem: true });
    } else if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && !onScrubber) {
      if (event.shiftKey) return;
      const dir = event.key === 'ArrowLeft' ? -1 : 1;
      if (playing) seekClip(playing.time + dir * SEEK_STEP);
      else stepAsset(dir, { focusItem: true });
    } else if ((event.key === 'Home' || event.key === 'End') && !onScrubber) {
      if (event.shiftKey) return;
      selectAssetAt(event.key === 'Home' ? 0 : assets.length - 1, { focusItem: true });
    } else if (event.key === '[') stepAsset(-1);
    else if (event.key === ']') stepAsset(1);
    else return;
    event.preventDefault();
  });
})();
