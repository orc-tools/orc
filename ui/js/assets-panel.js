import { canAddFeedback } from './image-feedback.js';
import { canAnnotateVideo, setupVideoFeedback } from './video-feedback.js';
import { videoVersion } from './video-sections.js';
import { requestStream } from './game-launch.js';
import { $, esc, fileUrl } from './core.js';
import { keepToastsClearOf } from './toast.js';
import { captureFps, inspectKind, isLiveSession, reviewSource } from './assets-streams.js';
import { createAssetsReview } from './assets-review.js';
import { isClip } from './chat-timeline.js';
import {
  PLAYBACK_RATES, clipError, clipPlayback, clipPreferences,
  onClipChange, onClipTime, playClips, playCustomMedia, seekClip,
  setClipsMuted, setClipsPaused, setClipsPlaybackRate, setClipsVolume,
  stepClipFrame, stopClips,
} from './clip-player.js';
import {
  attachLiveStream, enterNativeVideoFullscreen, exitNativeVideoFullscreen,
  ICON_MUTE_ON, ICON_MUTE_OFF, ICON_FULLSCREEN, ICON_FRAME_BACK, ICON_FRAME_FWD,
  prefersNativeMobileVideo, preloadLiveStream, setVideoPlaysInline, targetMatchesFilter,
} from './assets-stream-player.js';
import { revealDiffPanel, orcRegisterOverlayCloser } from './panel-navigation.js';
import { assetsMenuAvailable, openAssetMenu, openVideoMenu } from './assets-menu.js';
import { runAssetsExplorer } from './app-plugins.js';
import {
  ASSET_ICONS, assetGroup, assetPathOnDisk, assetUrl, assetsTab,
  clipUrl, clockTime, hasAssets, hasStreamCatalog, loadRunDiffFiles,
  mediaUrl, onRunDiffFiles, recordAssetMove, runAssets, runDiffFiles,
  notionText, resolveRunAsset,
} from './assets-state.js';
import { notionMarkdown } from './notion-markdown.js';
import { outsideMarkdownHtml } from './user-markdown.js';
export {
  ASSET_ICONS, assetPathOnDisk, clipUrl, clockTime, hasAssets,
  loadRunDiffFiles, mediaUrl, onRunDiffFiles, runDiffFiles,
};

const KIND_NAMES = { audio: 'Audio', video: 'Video', image: 'Image', notion: 'Notion' };
const GROUP_LABELS = { files: 'Changed files', pr: 'PR screenshots', mockups: 'Mockups', notion: 'Notion docs', linked: 'Opened from chat' };
const SEEK_STEP = 5;
const FRAME_HOLD_DELAY_MS = 320;
const FRAME_HOLD_INTERVAL_MS = 75;
const STREAM_POLL_STARTING_MS = 500;
const STREAM_POLL_LIVE_MS = 1500;
const STREAM_PREFIX = '__stream__:';

const ICON_CHEVRON_DOWN = '<svg class="assets-speed-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
const ICON_CHECK = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5 10 17.5 19 7.5"/></svg>';

const isImagePair = asset => Boolean(asset?.built || (asset?.prShot && asset.before && asset.before.media === 'image' && asset.after?.media === 'image'));

const assetPlayback = runId => clipPlayback(runId, 'assets');
const durationKey = (runId, path) => `${runId}:${path}`;

function getStreamState(runId) {
  let state = assetsTab.streams.get(runId);
  if (!state) {
    state = {
      loaded: false,
      loading: null,
      revision: 0,
      available: false,
      branchScoped: false,
      showAllTargets: false,
      host: null,
      defaults: { fps: 30, fpsOptions: [30], resolution: '1080p' },
      categories: [],
      targets: [],
      savedTargets: new Map(),
      active: null,
      error: '',
      filterText: '',
      filterCategory: 'all',
      fps: null,
      pollTimer: 0,
      livePlayer: null,
      starting: false,
      stopping: false,
      watchedSessionId: null,
    };
    assetsTab.streams.set(runId, state);
  }
  return state;
}

function stopStreamPoll(runId) {
  const state = assetsTab.streams.get(runId);
  if (!state?.pollTimer) return;
  clearTimeout(state.pollTimer);
  state.pollTimer = 0;
}

function destroyLivePlayer(runId) {
  const state = assetsTab.streams.get(runId);
  const player = state?.livePlayer;
  if (!player) return;
  state.livePlayer = null;
  try { player.controller?.destroy(); } catch {}
}

function streamAssetItem(session) {
  return {
    path: `${STREAM_PREFIX}${session.sessionId}`,
    media: 'video',
    isLiveStream: true,
    streamSession: session,
  };
}

function combinedAssets(run) {
  const recorded = runAssets(run);
  const state = assetsTab.streams.get(run?.id);
  const active = state?.active;
  if (active && (active.state === 'starting' || active.state === 'live')) {
    return [streamAssetItem(active), ...recorded];
  }
  return recorded;
}

// What the player at the top shows: the clip playing, else the last one
// picked or played, else the first asset.
function selectedAsset(assets) {
  const runId = assetsTab.run.id;
  const playing = assetPlayback(runId);
  const path = playing?.path || assetsTab.picked.get(runId);
  return assets.find(asset => asset.path === path) || assets[0] || null;
}

function formatRate(rate) {
  const value = Number(rate) || 1;
  return `${Number.isInteger(value) ? value : String(value)}×`;
}

function speedDropdownHtml({ focusKey = null } = {}) {
  const fk = focusKey ? ` data-focus-key="${esc(focusKey)}"` : '';
  const items = PLAYBACK_RATES.map(rate => `<button type="button" class="assets-speed-option" role="menuitemradio" aria-checked="${rate === 1}" data-speed-rate="${rate}" tabindex="-1"><span class="assets-speed-check" aria-hidden="true">${ICON_CHECK}</span><span>${formatRate(rate)}</span></button>`).join('');
  return `<div class="assets-speed-wrap">
    <button type="button" class="diff-tool assets-speed" data-assets-action="speed-toggle"${fk} aria-haspopup="menu" aria-expanded="false" aria-label="Playback speed" title="Playback speed"><span class="assets-speed-value">1×</span>${ICON_CHEVRON_DOWN}</button>
    <div class="assets-speed-menu" role="menu" aria-label="Playback speed" hidden>${items}</div>
  </div>`;
}

function syncSpeedDropdown(root, rate, disabled = false) {
  const wrap = root?.querySelector('.assets-speed-wrap');
  if (!wrap) return;
  const trigger = wrap.querySelector('.assets-speed');
  const label = wrap.querySelector('.assets-speed-value');
  if (label) label.textContent = formatRate(rate);
  if (trigger) trigger.disabled = Boolean(disabled);
  const current = Number(rate) || 1;
  for (const option of wrap.querySelectorAll('[data-speed-rate]')) {
    option.setAttribute('aria-checked', String(Number(option.dataset.speedRate) === current));
  }
  if (disabled) closeSpeedMenu(wrap);
}

function positionSpeedMenu(wrap) {
  const trigger = wrap?.querySelector('.assets-speed');
  const menu = wrap?.querySelector('.assets-speed-menu');
  if (!trigger || !menu) return;
  const rect = trigger.getBoundingClientRect();
  menu.style.left = '0px';
  menu.style.top = '0px';
  const menuRect = menu.getBoundingClientRect();
  const margin = 8;
  const gap = 8;
  const fitsAbove = rect.top - gap - menuRect.height >= margin;
  const top = fitsAbove
    ? rect.top - gap - menuRect.height
    : Math.min(window.innerHeight - menuRect.height - margin, rect.bottom + gap);
  const left = Math.max(margin, Math.min(window.innerWidth - menuRect.width - margin, rect.right - menuRect.width));
  menu.style.left = `${left}px`;
  menu.style.top = `${Math.max(margin, top)}px`;
}

function closeSpeedMenu(wrap, { refocus = false } = {}) {
  const menu = wrap?.querySelector('.assets-speed-menu');
  const trigger = wrap?.querySelector('.assets-speed');
  if (!menu || menu.hidden) return false;
  menu.hidden = true;
  trigger?.setAttribute('aria-expanded', 'false');
  if (refocus && trigger && !trigger.disabled) trigger.focus({ preventScroll: true });
  return true;
}

function closeAllSpeedMenus({ refocus = false, except = null } = {}) {
  let closed = false;
  for (const wrap of document.querySelectorAll('.assets-speed-wrap')) {
    if (wrap === except) continue;
    if (closeSpeedMenu(wrap, { refocus })) closed = true;
  }
  return closed;
}

function openSpeedMenu(wrap) {
  const trigger = wrap?.querySelector('.assets-speed');
  const menu = wrap?.querySelector('.assets-speed-menu');
  if (!trigger || !menu || trigger.disabled) return;
  closeAllSpeedMenus({ except: wrap });
  menu.hidden = false;
  trigger.setAttribute('aria-expanded', 'true');
  positionSpeedMenu(wrap);
  const current = menu.querySelector('[aria-checked="true"]') || menu.querySelector('[role="menuitemradio"]');
  current?.focus({ preventScroll: true });
}

function toggleSpeedMenu(wrap) {
  const menu = wrap?.querySelector('.assets-speed-menu');
  if (!menu) return;
  if (menu.hidden) openSpeedMenu(wrap);
  else closeSpeedMenu(wrap, { refocus: true });
}

function handleSpeedMenuClick(event) {
  const option = event.target.closest('[data-speed-rate]');
  if (option) {
    const rate = Number(option.dataset.speedRate);
    const wrap = option.closest('.assets-speed-wrap');
    if (Number.isFinite(rate) && rate > 0) setClipsPlaybackRate(rate);
    closeSpeedMenu(wrap, { refocus: true });
    return true;
  }
  const toggle = event.target.closest('[data-assets-action="speed-toggle"]');
  if (toggle) {
    toggleSpeedMenu(toggle.closest('.assets-speed-wrap'));
    return true;
  }
  return false;
}

function bindSpeedMenuGlobalListeners() {
  document.addEventListener('pointerdown', event => {
    for (const menu of document.querySelectorAll('.assets-speed-menu:not([hidden])')) {
      const wrap = menu.closest('.assets-speed-wrap');
      if (wrap && !wrap.contains(event.target)) closeSpeedMenu(wrap);
    }
  }, true);
  document.addEventListener('keydown', event => {
    const openMenu = event.target.closest?.('.assets-speed-menu:not([hidden])');
    if (!openMenu) return;
    const wrap = openMenu.closest('.assets-speed-wrap');
    const items = [...openMenu.querySelectorAll('[role="menuitemradio"]')];
    const index = items.indexOf(document.activeElement);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const step = event.key === 'ArrowDown' ? 1 : -1;
      items[(index + step + items.length) % items.length]?.focus({ preventScroll: true });
    } else if (event.key === 'Home') {
      items[0]?.focus({ preventScroll: true });
    } else if (event.key === 'End') {
      items[items.length - 1]?.focus({ preventScroll: true });
    } else if (event.key === 'Escape') {
      closeSpeedMenu(wrap, { refocus: true });
    } else if (event.key === 'Tab') {
      closeSpeedMenu(wrap);
      return;
    } else {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  }, true);
  window.addEventListener('resize', () => closeAllSpeedMenus());
  window.addEventListener('blur', () => closeAllSpeedMenus());
}

bindSpeedMenuGlobalListeners();

let frameHold = null;
let lastPointerStep = null;

function stopFrameHold() {
  if (!frameHold) return;
  const active = frameHold;
  frameHold = null;
  clearTimeout(active.delayTimer);
  clearInterval(active.intervalTimer);
  active.cleanup();
}

function stepFrameIfWithinBounds(delta) {
  const run = activeModalRun();
  if (!run) return false;
  const selected = activeModalAsset(run);
  if (!selected || selected.media !== 'video') return false;
  const playing = assetPlayback(run.id);
  if (playing?.path === selected.path) {
    if (delta < 0 && playing.time <= 0) return false;
    if (delta > 0 && playing.duration !== null && playing.time >= playing.duration) return false;
  }
  stepVideoFrame(delta);
  return true;
}

function bindFrameStepHold(root) {
  root.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    const button = event.target.closest('.assets-frame-step');
    if (!button || button.disabled) return;
    const delta = button.dataset.assetsAction === 'frame-back' ? -1 : 1;
    stopFrameHold();
    lastPointerStep = { button, at: performance.now() };
    stepFrameIfWithinBounds(delta);
    const release = () => stopFrameHold();
    const onVisibility = () => { if (document.hidden) stopFrameHold(); };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    window.addEventListener('blur', release);
    document.addEventListener('visibilitychange', onVisibility);
    try { button.setPointerCapture?.(event.pointerId); } catch {}
    const hold = {
      button,
      delta,
      delayTimer: 0,
      intervalTimer: 0,
      cleanup() {
        window.removeEventListener('pointerup', release);
        window.removeEventListener('pointercancel', release);
        window.removeEventListener('blur', release);
        document.removeEventListener('visibilitychange', onVisibility);
        try { button.releasePointerCapture?.(event.pointerId); } catch {}
      },
    };
    hold.delayTimer = setTimeout(() => {
      if (frameHold !== hold) return;
      hold.intervalTimer = setInterval(() => {
        if (frameHold !== hold || !button.isConnected || button.disabled) {
          stopFrameHold();
          return;
        }
        if (!stepFrameIfWithinBounds(delta)) stopFrameHold();
      }, FRAME_HOLD_INTERVAL_MS);
    }, FRAME_HOLD_DELAY_MS);
    frameHold = hold;
  });
}

function consumePointerFrameClick(event, button) {
  if (!button || event.detail === 0 || !lastPointerStep) return false;
  const matched = lastPointerStep.button === button && performance.now() - lastPointerStep.at < 1000;
  lastPointerStep = null;
  return matched;
}

function activeModalRun() {
  return (assetsTab.videoFullscreen && assetsTab.modalRun) || assetsTab.run;
}

function activeModalAsset(run) {
  if (!run) return null;
  if (assetsTab.videoFullscreen && assetsTab.modalStandalone && assetsTab.modalAsset) {
    return assetsTab.modalAsset;
  }
  return selectedAsset(combinedAssets(run));
}

function assetsPanelShowingRun(runId) {
  const panel = $('run-panel-assets');
  return Boolean(panel && !panel.hidden && assetsTab.run?.id === runId);
}

function wireVideoContextMenu(video, run, asset) {
  if (canAnnotateVideo(run.id, asset)) videoVersion(video);
  const filename = asset.path.split('/').pop();
  video.setAttribute('aria-label', filename);
  // WebKit's own video menu bypasses Orc's download delegate. Keep
  // the file URL and name together even if playback advances mid-menu.
  video.oncontextmenu = event => {
    if (!window.webkit?.messageHandlers?.orcDownloads) return;
    event.preventDefault();
    openVideoMenu(video, event, assetUrl(run.id, asset), filename);
  };
}

function currentVideoFps(run, selected) {
  if (selected?.isLiveStream) return selected.streamSession?.fps || 30;
  const state = assetsTab.streams.get(run?.id);
  return state?.fps || state?.defaults?.fps || 30;
}

function streamSpecText(session) {
  if (!session) return '';
  const parts = [
    session.resolution || '1080p',
    `${session.fps || 30} fps`,
    session.audio === false ? 'Muted capture' : 'Audio',
    session.host || '',
  ].filter(Boolean);
  return parts.join(' · ');
}

function streamNowLineText(session) {
  if (!session) return '';
  const stateWord = session.state === 'starting' ? 'Starting' : 'Live';
  return [stateWord, session.resolution || '1080p', session.host || ''].filter(Boolean).join(' · ');
}

function cancelDurationProbe() {
  const active = assetsTab.probe;
  if (!active) return;
  assetsTab.probe = null;
  assetsTab.probing = false;
  active.abort();
}

// One metadata probe at a time, so a run with dozens of clips doesn't fire
// dozens of requests at once. Pause probing while a clip actively plays so
// background requests do not contend with playback over Orc Link.
function probeDurations(run, assets) {
  const playing = assetPlayback(run.id);
  if (playing && !playing.paused) {
    cancelDurationProbe();
    return;
  }
  if (assetsTab.probing) return;
  const asset = assets.find(item => !item.isLiveStream && isClip(item) && !assetsTab.durations.has(durationKey(run.id, item.path)));
  if (!asset) return;
  assetsTab.probing = true;
  const probe = document.createElement(asset.media === 'video' ? 'video' : 'audio');
  let settled = false;
  const release = () => {
    probe.removeAttribute('src');
    probe.load();
  };
  const entry = {
    abort() {
      if (settled) return;
      settled = true;
      release();
    },
  };
  assetsTab.probe = entry;
  const done = seconds => {
    if (settled) return;
    settled = true;
    const key = durationKey(run.id, asset.path);
    assetsTab.durations.set(key, seconds);
    if (asset.media === 'video' && probe.videoHeight > 0) {
      assetsTab.resolutions.set(key, { width: probe.videoWidth, height: probe.videoHeight });
    }
    release();
    if (assetsTab.probe === entry) {
      assetsTab.probe = null;
      assetsTab.probing = false;
    }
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
      { src: fileUrl(runId, asset.built.path), alt: `Built ${asset.built.flow || name}`, name: asset.built.flow || name, label: 'Built', set: 0 },
    ];
  }
  if (asset.prShot && asset.before && asset.before.media === 'image' && asset.after?.media === 'image') {
    return [
      { src: fileUrl(runId, asset.before.path), alt: `Before ${asset.flow}`, label: 'Before', set: 0 },
      { src: fileUrl(runId, asset.after.path), alt: `After ${asset.flow}`, name: asset.flow, label: 'After', set: 0 },
    ];
  }
  if (asset.prShot && asset.media === 'image') {
    return [{ src: fileUrl(runId, asset.after.path), alt: `After ${asset.flow}`, label: '', set: -1 }];
  }
  return asset.media === 'image' ? [{ src: assetUrl(runId, asset), alt: name, label: '', set: -1 }] : [];
}

// What a press on the stage opens: every pair the run has, each as its own
// set, with the pressed picture's place among them. A lone picture opens alone.
function openedPictures(asset, assets, runId, index) {
  if (!isImagePair(asset)) return { items: stagePictures(asset, runId), i: index };
  const pairs = assets.filter(isImagePair);
  return { items: pairs.flatMap((item, set) => stagePictures(item, runId).map(picture => ({ ...picture, set }))),
    i: pairs.indexOf(asset) * 2 + index };
}

// Each picture is a button that opens it full screen.
const zoomHtml = (picture, index) => `<button type="button" class="assets-zoom" data-zoom="${index}" data-focus-key="zoom:${index}" aria-label="${esc(`Open ${picture.alt} full screen`)}" title="Open full screen (Enter)"><img src="${esc(picture.src)}" alt="${esc(picture.alt)}"></button>`;

function streamStageOverlayHtml(session) {
  const badge = session.state === 'starting' ? 'Starting stream' : 'Live stream';
  return `<div class="assets-stage-stream">
    <span class="assets-stage-badge"><span class="assets-live-dot" aria-hidden="true"></span>${esc(badge)}</span>
    <span class="assets-stage-title">${esc(session.title || session.target)}</span>
    <span class="assets-stage-spec">${esc(streamSpecText(session))}</span>
  </div>`;
}

// A Notion page as the run last left it. Notion does not let its own pages be
// framed, so this draws the Markdown the agent wrote.
function notionStageHtml(run, { doc }) {
  if (!doc.preview) return '<p class="assets-doc-note">Orc has no copy of this page to preview.</p>';
  const { text, failed } = notionText(run, doc);
  if (text === null) {
    return failed
      ? '<p class="assets-doc-note" role="status">Couldn’t load the preview. <button type="button" class="assets-fullscreen" data-assets-action="retry-notion">Try again</button></p>'
      : '<p class="assets-doc-note is-waiting" role="status">Loading preview…</p>';
  }
  const html = outsideMarkdownHtml(notionMarkdown(text), { newTab: true, refs: false, formatting: true, tableClass: 'assets-doc-table' });
  return `<article class="md assets-doc" tabindex="0" aria-label="${esc(`${doc.title}, preview`)}">${html ?? `<pre>${esc(text)}</pre>`}</article>`;
}

const notionNote = doc => (!doc.preview ? 'Notion'
  : doc.partial ? 'Preview from this run. Some of its later edits are missing.' : 'Preview as this run left it');

function stageHtml(asset, runId, streamState) {
  if (!asset) {
    const hostLabel = streamState?.host ? ` from ${streamState.host}` : '';
    return `<div class="assets-stage-stream assets-stage-idle">
      <span class="assets-stage-title">Pick a target below to stream${esc(hostLabel)}</span>
      <span class="assets-stage-spec">${esc(`${streamState?.defaults?.resolution || '1080p'} · ${streamState?.fps || streamState?.defaults?.fps || 30} fps · Audio`)}</span>
    </div>`;
  }
  if (asset.isLiveStream) return streamStageOverlayHtml(asset.streamSession);
  if (asset.media === 'notion') return notionStageHtml(assetsTab.run, asset);
  const name = esc(asset.path.split('/').pop());
  const pictures = stagePictures(asset, runId);
  if (isImagePair(asset)) {
    return pictures.map((picture, index) => `<figure class="assets-pair-pane">${zoomHtml(picture, index)}<figcaption>${esc(picture.label)}</figcaption></figure>`).join('\n      ');
  }
  if (asset.media === 'image') return zoomHtml(pictures[0], 0);
  if (asset.media === 'video') return '';
  return `<div class="assets-stage-audio">${ASSET_ICONS.audio}<span>${name}</span></div>`;
}

function assetMatchesFilter(asset, query, category, targets) {
  if (asset.isLiveStream) {
    const session = asset.streamSession;
    if (category !== 'all') {
      const targetInfo = targets.find(item => item.id === session.target);
      if (targetInfo && targetInfo.category !== category) return false;
    }
    if (!query) return true;
    const hay = `${session.target} ${session.title} ${session.kindLabel || ''}`.toLowerCase();
    return hay.includes(query);
  }
  if (category !== 'all') {
    const catLower = category.toLowerCase();
    const singular = catLower.endsWith('s') ? catLower.slice(0, -1) : catLower;
    const matchedTarget = targets.find(item => item.cachedPath === asset.path);
    if (matchedTarget) {
      if (matchedTarget.category !== category) return false;
    } else if (!asset.path.toLowerCase().includes(catLower) && !asset.path.toLowerCase().includes(singular)) {
      return false;
    }
  }
  if (!query) return true;
  const hay = `${asset.flow || ''} ${asset.doc?.title || ''} ${asset.path}`.toLowerCase();
  return hay.includes(query);
}

function targetRowHtml(target, button, state) {
  const id = esc(target.id);
  const inspect = inspectKind(state.capabilities)
    ? `<button type="button" class="assets-fullscreen" data-inspect-target="${id}" data-focus-key="inspect:${id}" aria-label="Inspect ${id}" aria-controls="assets-inspector" aria-expanded="${review?.target === target.id}">Inspect</button>` : '';
  const reason = target.changed === true && target.changeReason;
  const files = target.changed === true && target.changedFiles;
  const details = [
    typeof reason === 'string' && reason && `<span>${esc(reason)}</span>`,
    Array.isArray(files) && files.length && `<span class="chat-mono">${files.map(esc).join(' · ')}</span>`,
  ].filter(Boolean).join('');
  return `<li class="assets-target">${button}${inspect}${details ? `<div class="assets-changes">${details}</div>` : ''}</li>`;
}

function checkoutRowHtml(target, state) {
  const est = Number.isFinite(target.estimatedSeconds) ? `~${clockTime(target.estimatedSeconds)}` : '';
  const meta = [target.cached ? 'Cached' : 'Stream', est].filter(Boolean).join(' · ');
  const title = target.title && target.title !== target.id ? `${target.title} (${target.id})` : target.id;
  const kind = target.kindLabel || 'Video';
  return targetRowHtml(target, `<button type="button" class="assets-item" data-stream-target="${esc(target.id)}" data-focus-key="stream:${esc(target.id)}" title="${esc(title)}" aria-label="${esc(`${target.id}, ${kind}, ${meta}`)}">
    <span class="assets-item-icon" aria-hidden="true">${ASSET_ICONS.video}</span>
    <span class="assets-item-name">${esc(target.id)}</span>
    <span class="assets-item-path">${esc(kind)}</span>
    <span class="assets-item-meta">${esc(meta)}</span>
  </button>`, state);
}

function recordedAssetRowHtml(asset, selected, runId, playing) {
  if (asset.isLiveStream) {
    const session = asset.streamSession;
    const current = asset === selected;
    const elapsed = playing?.time ?? session.elapsedSeconds ?? 0;
    const metaText = session.state === 'starting'
      ? `Starting · ${session.resolution || '1080p'}`
      : `Live · ${session.resolution || '1080p'} · ${clockTime(elapsed)}`;
    const targetInfo = assetsTab.streams.get(runId)?.targets?.find(item => item.id === session.target);
    const folder = session.category || targetInfo?.category || 'stream';
    const state = current && playing ? (playing.paused ? ', paused' : ', playing') : '';
    const button = `<button type="button" class="assets-item" data-asset="${esc(asset.path)}" data-focus-key="asset:${esc(asset.path)}"${current ? ' aria-current="true"' : ''} title="${esc(session.title || session.target)}" aria-label="${esc(`${session.target}, ${metaText}${state}`)}">
      <span class="assets-item-icon" aria-hidden="true">${ASSET_ICONS.video}</span>
      <span class="assets-item-name">${esc(session.target)}</span>
      <span class="assets-item-path chat-mono">${esc(folder)}</span>
      <span class="assets-item-meta"><span class="assets-live-dot" aria-hidden="true"></span>${esc(metaText)}</span>
    </button>`;
    return targetInfo ? targetRowHtml(targetInfo, button, assetsTab.streams.get(runId)) : `<li>${button}</li>`;
  }
  const key = durationKey(runId, asset.path);
  const seconds = assetsTab.durations.get(key);
  const resolution = assetsTab.resolutions.get(key);
  const resTag = asset.media === 'video' && resolution?.height >= 720 ? `${resolution.height}p` : '';
  let name, folder, meta, title;
  if (asset.prShot) {
    name = asset.flow;
    folder = 'shots';
    const pairLabel = asset.before ? 'Before / After' : 'After';
    meta = [asset.media === 'video' ? KIND_NAMES.video : '', resTag, pairLabel, Number.isFinite(seconds) ? clockTime(seconds) : ''].filter(Boolean).join(' · ');
    title = asset.before ? `${asset.before.path} → ${asset.after.path}` : asset.after.path;
  } else if (asset.media === 'notion') {
    name = title = [asset.doc.icon, asset.doc.title].filter(Boolean).join(' ');
    folder = '';
    meta = KIND_NAMES.notion;
  } else {
    name = asset.path.split('/').pop();
    folder = asset.path.slice(0, -name.length).replace(/\/$/, '');
    const where = asset.planRun ? 'Plan mockup'
      : asset.sourceRun ? `Run ${asset.sourceRun}`
      : asset.external ? 'Session'
      : asset.mockup ? 'Mockup'
      : asset.runFolder ? 'Run folder' : '';
    meta = [KIND_NAMES[asset.media], asset.removed ? 'Removed' : '', where, resTag, Number.isFinite(seconds) ? clockTime(seconds) : ''].filter(Boolean).join(' · ');
    title = asset.path;
  }
  const current = asset === selected;
  const state = current && playing ? (playing.paused ? ', paused' : ', playing') : '';
  return `<li><button type="button" class="assets-item${asset.removed ? ' is-removed' : ''}" data-asset="${esc(asset.path)}" data-focus-key="asset:${esc(asset.path)}"${current ? ' aria-current="true"' : ''} title="${esc(title)}" aria-label="${esc(`${name}, ${meta}${state}`)}">
    <span class="assets-item-icon" aria-hidden="true">${ASSET_ICONS[asset.media]}</span>
    <span class="assets-item-name">${esc(name)}</span>
    <span class="assets-item-path chat-mono">${esc(folder)}</span>
    <span class="assets-item-meta">${esc(meta)}</span>
  </button></li>`;
}

function activeStreamTargetId(streamState) {
  const active = streamState?.active;
  return active && (active.state === 'starting' || active.state === 'live') ? active.target : null;
}

function checkoutTargetsForState(streamState) {
  if (!streamState?.available) return { visible: [], hiddenCount: 0 };
  const all = streamState.targets || [];
  if (!streamState.branchScoped || streamState.showAllTargets) return { visible: all, hiddenCount: 0 };
  const visible = all.filter(target => target.changed === true);
  return { visible, hiddenCount: all.length - visible.length };
}

function explorerActionHtml(explorer, { allowToggle, showAll }) {
  if (explorer) {
    const titleAttr = explorer.title ? ` title="${esc(explorer.title)}"` : '';
    if (explorer.hash && !explorer.action) {
      return `<a class="assets-explorer-link" href="#${esc(explorer.hash)}"${titleAttr} data-focus-key="assets-explorer">${esc(explorer.label)}</a>`;
    }
    return `<button type="button" class="assets-explorer-link" data-assets-action="open-explorer"${titleAttr} data-focus-key="assets-explorer">${esc(explorer.label)}</button>`;
  }
  if (showAll) {
    return '<button type="button" class="assets-explorer-link" data-assets-action="hide-unchanged-targets" data-focus-key="hide-unchanged-targets">Show only changed targets</button>';
  }
  if (allowToggle) {
    return '<button type="button" class="assets-explorer-link" data-assets-action="show-all-targets" data-focus-key="show-all-targets">Show all checkout targets</button>';
  }
  return '';
}

function explorerNoteHtml(run, streamState, hiddenCount, { empty = false, visibleCount = 0 } = {}) {
  const explorer = runAssetsExplorer(run);
  if (empty) {
    if (explorer) {
      return `No assets changed on this branch. Unchanged ${esc(explorer.itemsLabel)} are in ${explorerActionHtml(explorer, { allowToggle: false, showAll: false })}.`;
    }
    if (hiddenCount > 0) {
      return `No assets changed on this branch. ${explorerActionHtml(null, { allowToggle: true, showAll: false })}`;
    }
    return 'No assets or streamable targets changed on this branch.';
  }
  if (!streamState?.available || !streamState.branchScoped) return '';
  if (explorer && !streamState.showAllTargets && (hiddenCount > 0 || visibleCount === 0)) {
    return `Unchanged ${esc(explorer.itemsLabel)} are in ${explorerActionHtml(explorer, { allowToggle: false, showAll: false })}`;
  }
  if (streamState.showAllTargets) {
    return `Showing all checkout targets · ${explorerActionHtml(null, { allowToggle: false, showAll: true })}`;
  }
  if (hiddenCount > 0) {
    return `Unchanged checkout targets are hidden · ${explorerActionHtml(null, { allowToggle: true, showAll: false })}`;
  }
  return '';
}

function listHtml(assets, selected, run, playing, streamState) {
  const runId = run.id;
  const { visible: visibleTargets, hiddenCount } = checkoutTargetsForState(streamState);
  const showStreamSection = Boolean(
    streamState?.available && (visibleTargets.length > 0 || (streamState.loading && !streamState.targets.length)),
  );
  if (!showStreamSection) {
    const showGroups = assets.some(asset => asset.prShot || asset.media === 'notion');
    let lastGroup = null;
    const rows = assets.map(asset => {
      const group = assetGroup(asset);
      let heading = '';
      if (showGroups && group !== lastGroup) {
        const next = lastGroup !== null ? ' assets-group-next' : '';
        lastGroup = group;
        heading = `<li class="assets-group${next}" role="presentation">${esc(GROUP_LABELS[group])}</li>`;
      }
      return `${heading}${recordedAssetRowHtml(asset, selected, runId, playing)}`;
    });
    if (streamState?.available && streamState.branchScoped) {
      const note = explorerNoteHtml(run, streamState, hiddenCount, { empty: false, visibleCount: 0 });
      if (note) rows.push(`<li class="assets-explorer-note">${note}</li>`);
    }
    return rows.join('');
  }

  const query = (streamState.filterText || '').trim().toLowerCase();
  const category = streamState.filterCategory || 'all';
  const active = activeStreamTargetId(streamState);
  const targets = visibleTargets.filter(target => targetMatchesFilter(target, query, category));
  const changed = targets.filter(target => target.changed === true);
  const other = targets.filter(target => target.changed !== true && target.id !== active);
  const filteredAssets = assets.filter(asset => {
    if (asset.media === 'notion' || (asset.isLiveStream && changed.some(target => target.id === active))) return false;
    return assetMatchesFilter(asset, query, category, streamState.targets);
  });
  const parts = [];
  const fpsOptions = streamState.defaults?.fpsOptions || [30];
  const currentFps = streamState.fps || streamState.defaults?.fps || 30;
  const fpsBtn = fpsOptions.length > 1
    ? `<button type="button" class="assets-fps-toggle" data-assets-action="toggle-fps" data-focus-key="toggle-fps" aria-label="Capture frame rate">${esc(`${currentFps} fps`)}</button>`
    : '';
  function heading(label, fps = '') {
    const next = parts.length ? ' assets-group-next' : '';
    parts.push(`<li class="assets-group assets-group-row${next}" role="presentation"><span>${label}</span>${fps}</li>`);
  }
  if (changed.length) {
    const total = visibleTargets.filter(target => target.changed === true).length;
    heading(`<span>Changed on this branch</span> <span class="assets-changed-count">${total}</span>`, fpsBtn);
    for (const target of changed) {
      const live = target.id === active && assets.find(asset => asset.isLiveStream);
      parts.push(live ? recordedAssetRowHtml(live, selected, runId, playing) : checkoutRowHtml(target, streamState));
    }
  }
  if (filteredAssets.length) {
    heading('Live &amp; recorded');
    for (const asset of filteredAssets) parts.push(recordedAssetRowHtml(asset, selected, runId, playing));
  }
  const notion = category === 'all'
    ? assets.filter(asset => asset.media === 'notion' && assetMatchesFilter(asset, query, category, streamState.targets)) : [];
  if (notion.length) {
    heading(GROUP_LABELS.notion);
    for (const asset of notion) parts.push(recordedAssetRowHtml(asset, selected, runId, playing));
  }
  if (streamState.loading && !streamState.targets.length) {
    heading('Stream from checkout');
    parts.push('<li class="assets-list-empty is-waiting" role="status">Loading stream catalog…</li>');
  } else if (other.length) {
    heading('Stream from checkout', changed.length ? '' : fpsBtn);
    for (const target of other) parts.push(checkoutRowHtml(target, streamState));
  } else if (!parts.length) {
    const emptyMsg = query || category !== 'all'
      ? 'No matching cutscenes or playthroughs.'
      : (streamState.error || 'No streamable targets on this branch.');
    parts.push(`<li class="assets-list-empty" role="status">${esc(emptyMsg)}</li>`);
  }
  if (streamState.branchScoped) {
    const note = explorerNoteHtml(run, streamState, hiddenCount, { empty: false, visibleCount: visibleTargets.length });
    if (note) parts.push(`<li class="assets-explorer-note">${note}</li>`);
  }
  return parts.join('');
}

let videoFeedback;
let review;

function updateModalElements(run, selected, playing, time, duration, prefs) {
  const modal = $('assets-video-modal');
  if (!modal || !assetsTab.videoFullscreen) return;
  videoFeedback.sync(run.id, selected, time, duration);
  const titleEl = modal.querySelector('.assets-fs-title');
  const specEl = modal.querySelector('.assets-fs-spec');
  modal.querySelector('[data-assets-action="pin-frame"]').hidden = assetsTab.modalStandalone || !canAddFeedback(run.id) || selected?.media !== 'video'
    || (selected.isLiveStream && !modal.querySelector('.assets-fs-stage video'));
  const stopBtn = modal.querySelector('[data-assets-action="stop-stream"]');
  if (selected?.isLiveStream) {
    const session = selected.streamSession;
    titleEl.textContent = session.title || session.target;
    specEl.textContent = streamSpecText(session);
    stopBtn.hidden = false;
  } else if (selected) {
    titleEl.textContent = selected.prShot ? selected.flow : selected.path.split('/').pop();
    specEl.textContent = selected.path;
    stopBtn.hidden = true;
  }
  const toggle = modal.querySelector('.assets-toggle');
  const running = Boolean(playing && !playing.paused);
  toggle.disabled = !selected || !isClip(selected) || (selected.isLiveStream && selected.streamSession?.state === 'starting');
  toggle.innerHTML = running ? ASSET_ICONS.pause : ASSET_ICONS.play;
  toggle.setAttribute('aria-label', running ? 'Pause' : 'Play');

  const frameDisabled = !selected || selected.media !== 'video' || (selected.isLiveStream && selected.streamSession?.state === 'starting');
  for (const btn of modal.querySelectorAll('.assets-frame-step')) btn.disabled = frameDisabled;

  const muteBtn = modal.querySelector('[data-assets-action="mute"]');
  const muted = Boolean(prefs.muted || prefs.volume === 0);
  muteBtn.innerHTML = muted ? ICON_MUTE_OFF : ICON_MUTE_ON;
  muteBtn.setAttribute('aria-label', muted ? 'Unmute' : 'Mute');
  muteBtn.setAttribute('aria-pressed', String(muted));

  const volSlider = modal.querySelector('.assets-volume-slider');
  if (volSlider && document.activeElement !== volSlider) {
    volSlider.value = String(muted ? 0 : prefs.volume);
  }
  syncSpeedDropdown(modal, prefs.playbackRate, !selected || !isClip(selected));

  const errorEl = modal.querySelector('.assets-fs-error');
  if (errorEl) {
    const streamState = run ? assetsTab.streams.get(run.id) : null;
    const message = run ? (clipError(run.id) || streamState?.error || '') : '';
    if (errorEl.textContent !== message) errorEl.textContent = message;
    errorEl.hidden = !message;
  }

  const scrubber = modal.querySelector('.assets-scrubber');
  const seekDisabled = !selected || !isClip(selected) || duration === null || (selected.isLiveStream && !(playing?.media?.readyState >= 1));
  scrubber.disabled = seekDisabled;
  scrubber.max = String(duration ?? 0);
  if (!assetsTab.scrubbing) scrubber.value = String(Math.min(time, duration ?? 0));
  const progress = duration ? Math.min(1, Number(scrubber.value) / duration) : 0;
  scrubber.style.setProperty('--progress', `${(progress * 100).toFixed(2)}%`);
  scrubber.setAttribute('aria-valuetext', `${clockTime(time)} of ${clockTime(duration ?? NaN)}`);
  modal.querySelector('.assets-time').textContent = clockTime(time);
  modal.querySelector('.assets-duration').textContent = clockTime(duration ?? NaN);
}

function syncModalState({ remountStage = false } = {}) {
  const modal = $('assets-video-modal');
  if (!modal || !assetsTab.videoFullscreen) return;
  const run = activeModalRun();
  if (!run) return;
  const selected = activeModalAsset(run);
  const playing = assetPlayback(run.id);
  const live = playing && playing.path === selected?.path;
  if (remountStage && assetsTab.modalStandalone && selected?.media === 'video' && !selected.isLiveStream) {
    const fsStage = modal.querySelector('.assets-fs-stage');
    const targetMedia = live ? playing.media : null;
    const stageKey = `${run.id}:${selected.path}:${targetMedia ? 'live' : 'idle'}`;
    if (fsStage && (fsStage.dataset.key !== stageKey || (targetMedia && !fsStage.contains(targetMedia)))) {
      fsStage.dataset.key = stageKey;
      fsStage.dataset.kind = 'video';
      const video = targetMedia || Object.assign(document.createElement('video'), {
        preload: 'metadata', muted: true, playsInline: true, src: assetUrl(run.id, selected),
      });
      wireVideoContextMenu(video, run, selected);
      fsStage.replaceChildren(video);
    }
  }
  const known = selected && !selected.isLiveStream ? assetsTab.durations.get(durationKey(run.id, selected.path)) : null;
  const streamDur = selected?.isLiveStream ? (selected.streamSession?.durationSeconds ?? selected.streamSession?.estimatedSeconds) : null;
  const duration = live && playing.duration !== null
    ? playing.duration
    : Number.isFinite(known) ? known : (Number.isFinite(streamDur) ? streamDur : null);
  const time = live
    ? playing.time
    : (selected?.isLiveStream ? (selected.streamSession?.elapsedSeconds || 0) : 0);
  const prefs = live ? { volume: playing.volume, muted: playing.muted, playbackRate: playing.playbackRate } : clipPreferences();
  updateModalElements(run, selected, live ? playing : null, time, duration, prefs);
}

// Moves the scrubber and the clock without redrawing anything else, so a
// drag stays under the pointer.
function paintAssetsTime() {
  if (assetsTab.videoFullscreen) {
    syncModalState();
  }
  const body = $('run-assets-body');
  const run = assetsTab.run;
  const scrubber = body?.querySelector('.assets-scrubber');
  if (!run || !scrubber) return;
  const assets = combinedAssets(run);
  const selected = selectedAsset(assets);
  const playing = assetPlayback(run.id);
  const live = playing && playing.path === selected?.path;
  const known = selected && !selected.isLiveStream ? assetsTab.durations.get(durationKey(run.id, selected.path)) : null;
  const streamDur = selected?.isLiveStream ? (selected.streamSession?.durationSeconds ?? selected.streamSession?.estimatedSeconds) : null;
  const duration = live && playing.duration !== null
    ? playing.duration
    : Number.isFinite(known) ? known : (Number.isFinite(streamDur) ? streamDur : null);
  const time = live
    ? playing.time
    : (selected?.isLiveStream ? (selected.streamSession?.elapsedSeconds || 0) : 0);

  const seekDisabled = !selected || !isClip(selected) || duration === null || (selected.isLiveStream && !(playing?.media?.readyState >= 1));
  scrubber.disabled = seekDisabled;
  scrubber.max = String(duration ?? 0);
  if (!assetsTab.scrubbing) scrubber.value = String(Math.min(time, duration ?? 0));
  const progress = duration ? Math.min(1, Number(scrubber.value) / duration) : 0;
  scrubber.style.setProperty('--progress', `${(progress * 100).toFixed(2)}%`);
  scrubber.setAttribute('aria-valuetext', `${clockTime(time)} of ${clockTime(duration ?? NaN)}`);
  body.querySelector('.assets-time').textContent = clockTime(time);
  body.querySelector('.assets-duration').textContent = clockTime(duration ?? NaN);

  if (selected?.isLiveStream) {
    const liveRowMeta = body.querySelector(`.assets-item[data-asset="${CSS.escape(selected.path)}"] .assets-item-meta`);
    if (liveRowMeta) {
      const session = selected.streamSession;
      const metaText = session.state === 'starting'
        ? `Starting · ${session.resolution || '1080p'}`
        : `Live · ${session.resolution || '1080p'} · ${clockTime(time)}`;
      liveRowMeta.innerHTML = `<span class="assets-live-dot" aria-hidden="true"></span>${esc(metaText)}`;
    }
  }
}

function renderFilterBar(body, streamState, visibleTargets) {
  const bar = body.querySelector('.assets-filter-bar');
  if (!bar) return;
  const show = Boolean(streamState?.available && (visibleTargets.length > 0 || (streamState.loading && !streamState.loaded)));
  bar.hidden = !show;
  if (!show) return;

  const input = bar.querySelector('.assets-filter-input');
  if (input && input.value !== (streamState.filterText || '')) {
    input.value = streamState.filterText || '';
  }

  let catList = streamState.categories || [];
  if (streamState.branchScoped && !streamState.showAllTargets) {
    const presentCats = new Set(visibleTargets.map(target => target.category).filter(Boolean));
    const narrowed = catList.filter(cat => presentCats.has(cat.id));
    if (narrowed.length) catList = narrowed;
  }
  if (streamState.filterCategory && streamState.filterCategory !== 'all'
      && !catList.some(cat => cat.id === streamState.filterCategory)) {
    streamState.filterCategory = 'all';
  }

  const group = bar.querySelector('.diff-tool-group');
  const categories = [{ id: 'all', label: 'All' }, ...catList];
  const sig = categories.map(c => `${c.id}:${c.label}`).join('|') + '::' + (streamState.filterCategory || 'all');
  if (group.dataset.sig !== sig) {
    group.dataset.sig = sig;
    group.innerHTML = categories.map(cat => {
      const pressed = (streamState.filterCategory || 'all') === cat.id;
      return `<button type="button" class="diff-tool" data-stream-category="${esc(cat.id)}" data-focus-key="cat:${esc(cat.id)}" aria-pressed="${pressed}">${esc(cat.label)}</button>`;
    }).join('');
  }
}

function ensureLivePlayer(run, session) {
  const state = getStreamState(run.id);
  const targetUrl = session.playlistUrl || session.mediaUrl || '';
  if (!targetUrl) return null;
  const existing = state.livePlayer;
  if (existing && existing.sessionId === session.sessionId && existing.url === targetUrl) {
    return existing;
  }
  destroyLivePlayer(run.id);

  const video = document.createElement('video');
  video.preload = 'auto';
  video.playsInline = true;
  video.setAttribute('aria-label', session.title || session.target);
  const entry = {
    sessionId: session.sessionId,
    url: targetUrl,
    video,
    controller: null,
    hasFrame: false,
  };
  state.livePlayer = entry;

  const markReady = () => {
    if (state.livePlayer !== entry || entry.hasFrame) return;
    if (video.readyState >= 2) {
      entry.hasFrame = true;
      if (assetsTab.run?.id === run.id) renderAssets();
    }
  };
  video.addEventListener('loadeddata', markReady);
  video.addEventListener('canplay', markReady);

  if (session.playlistUrl) {
    entry.controller = attachLiveStream(video, {
      playlistUrl: session.playlistUrl,
      codec: session.codec || null,
      onUpdate: parsed => {
        if (state.livePlayer !== entry) return;
        if (parsed.totalDuration > 0 && !Number.isFinite(session.durationSeconds)) {
          session.durationSeconds = parsed.totalDuration;
          if (assetsTab.run?.id === run.id) paintAssetsTime();
        }
      },
      onError: message => {
        if (state.livePlayer !== entry) return;
        state.error = message;
        if (assetsTab.run?.id === run.id) renderAssets();
      },
    });
  } else {
    video.src = session.mediaUrl;
  }

  playCustomMedia(run.id, `${STREAM_PREFIX}${session.sessionId}`, video, {
    owner: 'assets',
    timeline: entry.controller,
    onStop: () => { if (state.livePlayer === entry) destroyLivePlayer(run.id); },
  });
  return entry;
}

function renderAssets() {
  const body = $('run-assets-body');
  const run = assetsTab.run;
  if (!run) return;
  const streamState = assetsTab.streams.get(run.id);
  const assets = combinedAssets(run);
  const catalogAvailable = Boolean(streamState?.available || hasStreamCatalog(run));

  if (!assets.length && !catalogAvailable) {
    body.innerHTML = '<p class="run-diff-note" role="status">No images, audio, video or Notion docs in this run.</p>';
    body.append(review.root);
    return;
  }

  if (!assets.length && catalogAvailable) {
    if (!streamState?.loaded && !streamState?.error) {
      body.innerHTML = '<p class="assets-empty-note is-waiting" role="status">Loading stream catalog…</p>';
      return;
    }
    const { visible: visibleTargets, hiddenCount } = checkoutTargetsForState(streamState);
    if (!visibleTargets.length) {
      const emptyMsg = streamState?.error
        ? esc(streamState.error)
        : explorerNoteHtml(run, streamState, hiddenCount, { empty: true });
      body.innerHTML = `<p class="assets-empty-note" role="status">${emptyMsg}</p>`;
      body.append(review.root);
      return;
    }
  }

  const playing = assetPlayback(run.id);
  if (playing && playing.duration !== null && !playing.custom) {
    assetsTab.durations.set(durationKey(run.id, playing.path), playing.duration);
  }
  const selected = assets.length ? selectedAsset(assets) : null;
  const live = Boolean(selected && playing && playing.path === selected.path);
  const index = selected ? assets.indexOf(selected) : -1;
  const view = $('run-panel-assets');
  const hadFocus = view.contains(document.activeElement);
  const focusKey = hadFocus ? document.activeElement.dataset.focusKey : null;

  if (!body.querySelector('.assets-player')) {
    body.innerHTML = `<div class="assets-workbench"><section class="assets-player" aria-label="Player">
      <div class="assets-stage"></div>
      <div class="assets-transport">
        <button type="button" class="diff-tool" data-assets-action="prev" data-focus-key="prev" aria-label="Previous asset" title="Previous asset (↑ or [)">${ASSET_ICONS.prev}</button>
        <button type="button" class="diff-tool assets-toggle" data-assets-action="toggle" data-focus-key="toggle"></button>
        <button type="button" class="diff-tool" data-assets-action="next" data-focus-key="next" aria-label="Next asset" title="Next asset (↓ or ])">${ASSET_ICONS.next}</button>
        <button type="button" class="diff-tool assets-frame-step" data-assets-action="frame-back" data-focus-key="frame-back" aria-label="Previous frame" title="Previous frame (,)" hidden>${ICON_FRAME_BACK}</button>
        <button type="button" class="diff-tool assets-frame-step" data-assets-action="frame-forward" data-focus-key="frame-forward" aria-label="Next frame" title="Next frame (.)" hidden>${ICON_FRAME_FWD}</button>
        <span class="assets-time"></span>
        <input type="range" class="assets-scrubber" aria-label="Seek" min="0" max="0" step="0.01" value="0" data-focus-key="seek">
        <span class="assets-duration"></span>
        <div class="assets-volume-wrap">
          <button type="button" class="diff-tool assets-mute" data-assets-action="mute" data-focus-key="mute" aria-label="Mute" title="Mute (M)">${ICON_MUTE_ON}</button>
          <div class="assets-volume-popover" role="group" aria-label="Volume">
            <input type="range" class="assets-volume-slider" min="0" max="1" step="0.05" value="1" aria-label="Volume" data-focus-key="volume">
          </div>
        </div>
        ${speedDropdownHtml({ focusKey: 'speed' })}
        <button type="button" class="assets-fullscreen assets-video-fullscreen" data-assets-action="fullscreen" data-focus-key="video-fullscreen" title="Open full screen (F)">${ICON_FULLSCREEN}Full screen</button>
        <div class="assets-image-meta" hidden>
          <span class="assets-index"></span>
          <span class="assets-pin-images"></span>
          <button type="button" class="assets-fullscreen" data-zoom="0" data-focus-key="fullscreen" title="Open full screen (Enter)">${ICON_FULLSCREEN}Full screen</button>
        </div>
      </div>
      <p class="assets-now"><span class="assets-now-name"></span><span class="assets-now-path chat-mono"></span>
        <button type="button" class="assets-fullscreen assets-pin-frame" data-assets-action="pin-frame" data-focus-key="pin-frame" hidden>Pin frame</button><button type="button" class="assets-fullscreen assets-annotate" data-assets-action="annotate" data-focus-key="annotate" hidden>Annotate</button><a class="assets-now-open" target="_blank" rel="noopener" hidden>Open mockup</a><button type="button" class="assets-now-stop" data-assets-action="stop-stream" data-focus-key="stop-stream" hidden>Stop stream</button></p>
      <p class="assets-error" role="status" hidden></p>
    </section></div>
    <div class="assets-filter-bar" hidden>
      <input type="search" class="diff-jump-filter assets-filter-input" placeholder="Filter cutscenes and playthroughs…" aria-label="Filter cutscenes and playthroughs" data-focus-key="stream-filter">
      <div class="diff-tool-group" role="group" aria-label="Filter stream catalog"></div>
    </div>
    <ul class="assets-list" style="scroll-padding-block:6px" aria-label="Assets"></ul>`;
    body.querySelector('.assets-workbench').append(review.root);
  }

  const stage = assetsTab.videoFullscreen
    ? $('assets-video-modal').querySelector('.assets-fs-stage')
    : body.querySelector('.assets-stage');
  const pair = selected ? isImagePair(selected) : false;
  const livePlayerEntry = selected?.isLiveStream && streamState?.livePlayer?.sessionId === selected.streamSession?.sessionId
    ? streamState.livePlayer
    : null;
  const nativeFsVideo = assetsTab.nativeFullscreen?.runId === run.id
    && assetsTab.nativeFullscreen?.path === selected?.path
    ? assetsTab.nativeFullscreen.video
    : null;
  const media = selected?.isLiveStream
    ? (livePlayerEntry?.video || nativeFsVideo || null)
    : (selected?.media === 'video'
      ? ((live ? playing.media : null) || nativeFsVideo)
      : (selected?.media === 'audio' && live ? playing.media : null));

  const notion = selected?.media === 'notion' ? selected.doc : null;
  const notionCopy = notion?.preview ? notionText(run, notion) : null;
  const stageKey = notion
    ? `${selected.path}:${notion.preview}:${notionCopy?.failed}:${notionCopy?.text ?? ''}`
    : selected
    ? `${selected.path}:${selected.isLiveStream ? `${selected.streamSession.state}:${livePlayerEntry?.hasFrame ? 'video' : 'card'}` : (media ? 'live' : 'idle')}:${selected.built?.path || ''}:${selected.before?.path || ''}`
    : `empty:${streamState?.host || ''}:${streamState?.fps || ''}`;

  if (stage.dataset.key !== stageKey || (media && !stage.contains(media))) {
    stage.dataset.key = stageKey;
    stage.dataset.kind = !selected ? 'video' : (pair ? 'pair' : selected.media);
    // An edit to the page on screen keeps the reader's place.
    const scroll = notion && stage.dataset.shown === selected.path ? stage.querySelector('.assets-doc')?.scrollTop : 0;
    stage.innerHTML = stageHtml(selected, run.id, streamState);
    stage.dataset.shown = selected?.path || '';
    if (scroll) stage.querySelector('.assets-doc')?.scrollTo(0, scroll);
    if (selected && selected.media === 'image' && !pair) {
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
    if (selected?.isLiveStream) {
      if (livePlayerEntry?.video) {
        livePlayerEntry.video.hidden = !livePlayerEntry.hasFrame;
        if (livePlayerEntry.hasFrame) stage.replaceChildren(livePlayerEntry.video);
        else stage.append(livePlayerEntry.video);
      }
    } else if (selected?.media === 'video') {
      // An idle video shows its first frame until it plays.
      const video = media || Object.assign(document.createElement('video'), { preload: 'metadata', muted: true, playsInline: true, src: assetUrl(run.id, selected) });
      wireVideoContextMenu(video, run, selected);
      stage.append(video);
    } else if (selected?.media === 'audio' && media) {
      media.controls = false;
      media.setAttribute('aria-hidden', 'true');
      stage.append(media);
    }
  }

  if (selected && selected.media === 'image' && !pair) {
    const failed = assetsTab.imageErrors.has(durationKey(run.id, selected.path));
    const zoom = stage.querySelector('.assets-zoom');
    const img = zoom?.querySelector('img');
    if (img) img.hidden = failed;
    if (zoom) zoom.disabled = failed;
  }

  const transport = body.querySelector('.assets-transport');
  const transportKind = selected ? selected.media : 'video';
  transport.dataset.kind = transportKind;
  const isImage = selected?.media === 'image';
  const isVideo = selected?.media === 'video';
  const clipSelected = Boolean(selected && isClip(selected));

  const imageMeta = body.querySelector('.assets-image-meta');
  imageMeta.hidden = !isImage && !notion;
  imageMeta.querySelector('[data-zoom]').hidden = !isImage;
  if (notion) {
    body.querySelector('.assets-index').textContent = `${index + 1} / ${assets.length}`;
    body.querySelector('.assets-pin-images').replaceChildren();
  }
  if (isImage) {
    body.querySelector('.assets-index').textContent = `${index + 1} / ${assets.length}`;
    const imagePins = body.querySelector('.assets-pin-images');
    const buttons = !canAddFeedback(run.id) ? '' : stagePictures(selected, run.id).map(({ label }, i) =>
      `<button type="button" class="assets-fullscreen" data-pin-image="${i}" data-focus-key="pin-image:${i}">Pin ${label || 'image'}</button>`).join('');
    if (imagePins.innerHTML !== buttons) imagePins.innerHTML = buttons;
    body.querySelector('.assets-image-meta [data-zoom]').disabled = !pair && assetsTab.imageErrors.has(durationKey(run.id, selected.path));
  }

  const toggle = body.querySelector('.assets-toggle');
  const running = live && !playing.paused;
  toggle.hidden = Boolean(notion);
  toggle.disabled = !clipSelected || (selected?.isLiveStream && selected.streamSession?.state === 'starting');
  toggle.innerHTML = running ? ASSET_ICONS.pause : ASSET_ICONS.play;
  toggle.setAttribute('aria-label', running ? 'Pause' : 'Play');
  toggle.title = running ? 'Pause (Space)' : 'Play (Space)';

  const showFrameSteps = Boolean(isVideo && !(selected?.isLiveStream && selected.streamSession?.state === 'starting'));
  for (const btn of body.querySelectorAll('.assets-frame-step')) {
    btn.hidden = !showFrameSteps;
    btn.disabled = !showFrameSteps;
  }

  body.querySelector('.assets-pin-frame').hidden = !showFrameSteps || !canAddFeedback(run.id) || (selected.isLiveStream && !media);
  body.querySelector('.assets-player').classList.toggle('assets-idle-review', !selected && !streamState?.error && Boolean(inspectKind(streamState?.capabilities)));
  review.sync(isVideo ? reviewSource(selected, streamState).target : null);

  const prefs = live ? { volume: playing.volume, muted: playing.muted, playbackRate: playing.playbackRate } : clipPreferences();
  const volumeWrap = body.querySelector('.assets-volume-wrap');
  const speedWrap = body.querySelector('.assets-speed-wrap');
  const videoFsBtn = body.querySelector('.assets-video-fullscreen');
  volumeWrap.hidden = !clipSelected;
  if (speedWrap) speedWrap.hidden = !clipSelected;
  videoFsBtn.hidden = !isVideo;
  videoFsBtn.disabled = !isVideo;
  body.querySelector('.assets-annotate').hidden = !canAnnotateVideo(run.id, selected);

  const muted = Boolean(prefs.muted || prefs.volume === 0);
  const muteBtn = body.querySelector('.assets-mute');
  muteBtn.disabled = !clipSelected;
  muteBtn.innerHTML = muted ? ICON_MUTE_OFF : ICON_MUTE_ON;
  muteBtn.setAttribute('aria-label', muted ? 'Unmute' : 'Mute');
  muteBtn.setAttribute('aria-pressed', String(muted));
  const volSlider = body.querySelector('.assets-volume-slider');
  if (volSlider && document.activeElement !== volSlider) volSlider.value = String(muted ? 0 : prefs.volume);
  syncSpeedDropdown(body, prefs.playbackRate, !clipSelected);

  body.querySelector('[data-assets-action="prev"]').disabled = index <= 0;
  body.querySelector('[data-assets-action="next"]').disabled = index < 0 || index >= assets.length - 1;

  const nowName = body.querySelector('.assets-now-name');
  const nowPath = body.querySelector('.assets-now-path');
  const open = body.querySelector('.assets-now-open');
  const stopBtn = body.querySelector('.assets-now-stop');
  nowPath.classList.toggle('chat-mono', !notion);

  if (!selected) {
    nowName.textContent = 'No stream active';
    nowPath.textContent = streamState?.host ? `Ready on ${streamState.host}` : '';
    open.hidden = true;
    open.removeAttribute('href');
    stopBtn.hidden = true;
  } else if (selected.isLiveStream) {
    const session = selected.streamSession;
    nowName.textContent = session.target;
    nowPath.textContent = streamNowLineText(session);
    open.hidden = true;
    open.removeAttribute('href');
    stopBtn.hidden = false;
  } else if (notion) {
    nowName.textContent = notion.title;
    nowPath.textContent = notionNote(notion);
    open.textContent = 'Open in Notion';
    open.hidden = false;
    open.href = notion.url;
    stopBtn.hidden = true;
  } else {
    const name = selected.prShot ? selected.flow : selected.path.split('/').pop();
    nowName.textContent = name;
    nowPath.textContent = selected.removed ? `Removed: ${selected.path}`
      : selected.prShot ? (selected.before ? 'PR screenshots · Before / After' : 'PR screenshots · After')
      : selected.planRun ? `Plan ${selected.planRun}: ${selected.path}`
      : selected.sourceRun ? `Run ${selected.sourceRun}: ${selected.path}`
      : selected.mockup ? `Mockup: ${selected.path}`
      : selected.runFolder ? `Run folder: ${selected.path}` : selected.path;
    open.textContent = 'Open mockup';
    open.hidden = !selected.page;
    if (selected.page) open.href = fileUrl(selected.page.run, selected.page.path);
    else open.removeAttribute('href');
    stopBtn.hidden = true;
  }

  const error = body.querySelector('.assets-error');
  const message = selected?.isLiveStream
    ? (streamState?.error || clipError(run.id) || '')
    : (selected && isClip(selected)
      ? (clipError(run.id) || streamState?.error || '')
      : ((selected && assetsTab.imageErrors.get(durationKey(run.id, selected.path))) || streamState?.error || ''));
  if (error.textContent !== message) error.textContent = message;
  error.hidden = !message;

  const { visible: visibleTargets } = checkoutTargetsForState(streamState);
  renderFilterBar(body, streamState, visibleTargets);
  body.querySelector('.assets-list').innerHTML = listHtml(assets, selected, run, live ? playing : null, streamState);
  paintAssetsTime();

  if (hadFocus && !view.contains(document.activeElement) && !assetsTab.videoFullscreen) {
    const restored = focusKey && body.querySelector(`[data-focus-key="${CSS.escape(focusKey)}"]`);
    // Disabling prev/next/toggle/seek drops focus to body; keep it in the panel.
    if (restored && !restored.disabled) restored.focus({ preventScroll: true });
    else view.focus({ preventScroll: true });
  }
  probeDurations(run, assets);
}

function fetchStreamCatalog(run) {
  if (!run?.id || !hasStreamCatalog(run)) return;
  const state = getStreamState(run.id);
  if (!state.loading) {
    const revision = state.revision;
    const pending = loadStreamCatalog(run, state, revision).finally(() => {
      if (state.loading !== pending) return;
      state.loading = null;
      if (assetsPanelShowingRun(run.id)) renderAssets();
    });
    state.loading = pending;
  }
  return state.loading;
}

async function loadStreamCatalog(run, state, revision) {
  if (assetsTab.run?.id === run.id && !$('run-panel-assets').hidden) renderAssets();
  try {
    const url = `/api/runs/${encodeURIComponent(run.id)}/streams/catalog`;
    const response = await fetch(url, { cache: 'no-store' });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) {
      throw new Error(data?.error || 'Could not load stream catalog.');
    }
    if (state.revision !== revision) return;
    state.loaded = true;
    state.available = Boolean(data.available);
    state.host = data.host || null;
    state.defaults = data.defaults || state.defaults;
    state.fps = captureFps(state.defaults, state.fps);
    state.categories = Array.isArray(data.categories) ? data.categories : [];
    const targets = Array.isArray(data.targets) ? data.targets : [];
    state.branchScoped = typeof data.branchScoped === 'boolean'
      ? data.branchScoped
      : targets.some(target => typeof target?.changed === 'boolean');
    state.targets = targets;
    state.capabilities = data.capabilities;
    state.error = data.error || '';
    if (isLiveSession(data.active, run.id)) {
      if (data.active.liveOnly) state.watchedSessionId = data.active.sessionId;
      applyStreamSession(run, data.active, { autoOpen: data.active.liveOnly });
    } else if (state.active) {
      applyStreamSession(run, { ...state.active, state: 'stopped' });
    }
    return data;
  } catch (error) {
    if (state.revision === revision) state.error = error?.message || 'Could not load stream catalog.';
  }
}

function scheduleStreamPoll(run, sessionId, delay) {
  stopStreamPoll(run.id);
  const state = getStreamState(run.id);
  state.pollTimer = setTimeout(async () => {
    state.pollTimer = 0;
    if (!assetsTab.run || assetsTab.run.id !== run.id || $('run-panel-assets').hidden) return;
    try {
      const response = await fetch(
        `/api/runs/${encodeURIComponent(run.id)}/streams/status?session=${encodeURIComponent(sessionId)}`,
        { cache: 'no-store' },
      );
      const data = await response.json().catch(() => null);
      if (state.active?.sessionId !== sessionId || state.starting || state.stopping || !assetsPanelShowingRun(run.id)) return;
      if (response.ok && data && 'session' in data) {
        applyStreamSession(run, data.session || { ...state.active, state: 'stopped' });
        return;
      }
    } catch {}
    if (state.active?.sessionId === sessionId && !state.starting && !state.stopping && assetsPanelShowingRun(run.id)) {
      scheduleStreamPoll(run, sessionId, STREAM_POLL_LIVE_MS);
    }
  }, delay);
}

function applyStreamSession(run, session, { autoOpen = false } = {}) {
  const state = getStreamState(run.id);
  if (!session) return;
  if (state.watchedSessionId === session.sessionId && session.cached) {
    session = { ...session, state: 'error', error: 'The provider returned a saved clip for this target.' };
  }
  if (session.state === 'starting' || session.state === 'live') {
    state.active = session;
    state.error = '';
    const livePath = `${STREAM_PREFIX}${session.sessionId}`;
    const currentPicked = assetsTab.picked.get(run.id);
    if (autoOpen || !currentPicked || currentPicked.startsWith(STREAM_PREFIX)) {
      assetsTab.picked.set(run.id, livePath);
    }
    if (assetsTab.run?.id !== run.id) return;
    if (assetsTab.picked.get(run.id) === livePath && session.state === 'live' && (session.playlistUrl || session.mediaUrl)) {
      ensureLivePlayer(run, session);
    }
    const delay = session.state === 'starting' ? STREAM_POLL_STARTING_MS : STREAM_POLL_LIVE_MS;
    scheduleStreamPoll(run, session.sessionId, delay);
    if (assetsTab.run?.id === run.id && !$('run-panel-assets').hidden) renderAssets();
    return;
  }

  stopStreamPoll(run.id);
  const wasLivePath = `${STREAM_PREFIX}${session.sessionId}`;
  const watchingThis = autoOpen || assetsTab.picked.get(run.id) === wasLivePath || assetPlayback(run.id)?.path === wasLivePath;
  const resumeAt = assetPlayback(run.id)?.path === wasLivePath ? (assetPlayback(run.id)?.time || 0) : 0;

  if (state.watchedSessionId === session.sessionId) state.watchedSessionId = null;
  if (session.state === 'complete' && session.savedPath) {
    state.active = null;
    state.error = '';
    // A later catalog can omit cachedPath even for a take this tab just opened.
    state.savedTargets.set(session.savedPath, session.target);
    const target = state.targets.find(item => item.id === session.target);
    if (target) {
      target.cached = true;
      target.cachedPath = session.savedPath;
    }
    if (watchingThis && assetsTab.run?.id === run.id) {
      if (assetsTab.nativeFullscreen?.path === wasLivePath) clearNativeVideoFullscreen({ exit: true });
      if (assetPlayback(run.id)?.path === wasLivePath) stopClips({ quiet: true });
      destroyLivePlayer(run.id);
      const existing = runAssets(run);
      const saved = resolveRunAsset(run, session.savedPath, existing, run.id);
      if (saved) {
        if (!existing.includes(saved)) {
          let linked = assetsTab.linked.get(run.id);
          if (!linked) {
            linked = new Map();
            assetsTab.linked.set(run.id, linked);
          }
          linked.set(saved.path, saved);
        }
        assetsTab.picked.set(run.id, saved.path);
        const nativeFs = saved.media === 'video' && prefersNativeMobileVideo();
        playAssets(run.id, [saved], { at: session.cached ? 0 : resumeAt, playsInline: !nativeFs });
        if (nativeFs) {
          const started = assetPlayback(run.id);
          if (started?.media) openNativeVideoFullscreen(run, saved, started.media);
        }
      }
    }
    document.dispatchEvent(new CustomEvent('orc:runs-stale'));
    if (assetsTab.run?.id === run.id && !$('run-panel-assets').hidden) renderAssets();
    return;
  }

  if (session.state === 'error' || session.state === 'stopped') {
    state.active = null;
    if (session.state === 'error') state.error = session.error || 'Stream failed.';
    if (assetsTab.nativeFullscreen?.path === wasLivePath) clearNativeVideoFullscreen({ exit: true });
    if (assetPlayback(run.id)?.path === wasLivePath) stopClips({ quiet: true });
    destroyLivePlayer(run.id);
    if (assetsTab.run?.id === run.id && assetsTab.videoFullscreen && watchingThis) closeVideoFullscreen({ restoreFocus: false });
    if (assetsTab.run?.id === run.id && !$('run-panel-assets').hidden) renderAssets();
  }
}

async function startStreamTarget(run, targetId) {
  if (!run?.id || !targetId) return;
  const state = getStreamState(run.id);
  if (state.starting || state.stopping) return false;
  state.starting = true;
  state.revision++;
  state.error = '';
  stopStreamPoll(run.id);
  if (assetPlayback(run.id)) stopClips({ quiet: true });
  destroyLivePlayer(run.id);
  const fps = state.fps || state.defaults?.fps || 30;
  try {
    if (!state.targets.find(target => target.id === targetId)?.cached) preloadLiveStream();
    const session = await requestStream(run.id, targetId, fps);
    applyStreamSession(run, session, { autoOpen: true });
    if (!assetsPanelShowingRun(run.id)) return false;
    if (session.state === 'starting' || session.state === 'live') {
      revealAsset(`${STREAM_PREFIX}${session.sessionId}`);
    } else if (session.savedPath) {
      revealAsset(session.savedPath);
    }
    return isLiveSession(session, run.id, targetId);
  } catch (error) {
    state.error = error?.message || 'Could not start stream.';
    if (assetsTab.run?.id === run.id && !$('run-panel-assets').hidden) renderAssets();
    return false;
  } finally {
    state.starting = false;
  }
}

async function stopActiveStream(run) {
  if (!run?.id) return;
  const state = getStreamState(run.id);
  const sessionId = state.active?.sessionId;
  if (!sessionId || state.stopping || state.starting) return;
  state.stopping = true;
  state.revision++;
  stopStreamPoll(run.id);
  try {
    const response = await fetch(`/api/runs/${encodeURIComponent(run.id)}/streams/stop`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId }),
    });
    if (!response.ok) throw new Error('Could not stop stream. Try again.');
    if (state.active?.sessionId === sessionId) {
      applyStreamSession(run, { ...state.active, state: 'stopped' });
    }
  } catch (error) {
    state.error = error?.message || 'Could not stop stream.';
    if (assetsPanelShowingRun(run.id) && state.active?.sessionId === sessionId) {
      renderAssets();
      scheduleStreamPoll(run, sessionId, STREAM_POLL_LIVE_MS);
    }
  } finally {
    state.stopping = false;
  }
}

function createVideoModal() {
  const modal = document.createElement('section');
  modal.id = 'assets-video-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-label', 'Full screen video player');
  modal.tabIndex = -1;
  modal.innerHTML = `<header class="assets-fs-bar">
    <div class="assets-fs-meta">
      <h2 class="assets-fs-title"></h2>
      <span class="assets-fs-spec chat-mono"></span>
    </div>
    <button type="button" class="assets-fs-btn assets-now-stop" data-assets-action="stop-stream" hidden>Stop stream</button>
    <button type="button" class="assets-fs-btn" data-assets-action="pin-frame" hidden>Pin frame</button>
    <button type="button" class="assets-fs-btn assets-annotate" aria-controls="video-feedback" aria-expanded="false" hidden>Annotate</button>
    <button type="button" class="assets-fs-btn" data-assets-action="exit-fullscreen" aria-label="Close">Close</button>
  </header>
  <div class="assets-fs-view">
    <div class="video-surface">
      <div class="assets-fs-stage"></div>
      <section class="video-timeline" aria-label="Select a video section" hidden></section>
    </div>
    <section id="video-feedback" aria-label="Video notes" hidden></section>
  </div>
  <p class="assets-fs-error" role="status" hidden></p>
  <div class="assets-fs-controls">
    <button type="button" class="diff-tool assets-toggle" data-assets-action="toggle" aria-label="Play"></button>
    <button type="button" class="diff-tool assets-frame-step" data-assets-action="frame-back" aria-label="Previous frame" title="Previous frame (,)">${ICON_FRAME_BACK}</button>
    <button type="button" class="diff-tool assets-frame-step" data-assets-action="frame-forward" aria-label="Next frame" title="Next frame (.)">${ICON_FRAME_FWD}</button>
    <span class="assets-time"></span>
    <input type="range" class="assets-scrubber" aria-label="Seek" min="0" max="0" step="0.01" value="0">
    <span class="assets-duration"></span>
    ${speedDropdownHtml()}
    <button type="button" class="diff-tool assets-mute" data-assets-action="mute" aria-label="Mute" title="Mute (M)">${ICON_MUTE_ON}</button>
    <input type="range" class="assets-volume-slider" min="0" max="1" step="0.05" value="1" aria-label="Volume">
  </div>`;

  videoFeedback = setupVideoFeedback(modal, {
    pause: () => {
      const run = activeModalRun();
      if (run && assetPlayback(run.id)?.path === activeModalAsset(run)?.path) setClipsPaused(true);
    },
    seek: seekAsset,
    frameStep: () => {
      const run = activeModalRun();
      return 1 / currentVideoFps(run, activeModalAsset(run));
    },
    close: () => closeVideoFullscreen({ restoreFocus: false }),
  });
  bindFrameStepHold(modal);

  modal.addEventListener('click', event => {
    if (handleSpeedMenuClick(event)) return;
    if (event.target.matches('.assets-stage video')) {
      toggleAsset();
      return;
    }
    const actionBtn = event.target.closest('[data-assets-action]');
    const action = actionBtn?.dataset.assetsAction;
    if (action === 'pin-frame') {
      pinVideo(modal.querySelector('.assets-fs-stage video'));
      return;
    }
    if (action === 'exit-fullscreen') {
      closeVideoFullscreen({ restoreFocus: true });
      return;
    }
    if (action === 'toggle' || event.target.matches('.assets-fs-stage video')) toggleAsset();
    else if (action === 'frame-back') { if (!consumePointerFrameClick(event, actionBtn)) stepFrameIfWithinBounds(-1); }
    else if (action === 'frame-forward') { if (!consumePointerFrameClick(event, actionBtn)) stepFrameIfWithinBounds(1); }
    else if (action === 'mute') toggleMute();
    else if (action === 'stop-stream' && activeModalRun()) stopActiveStream(activeModalRun());
  });

  modal.addEventListener('input', event => {
    if (event.target.matches('.assets-scrubber')) seekAsset(Number(event.target.value));
    else if (event.target.matches('.assets-volume-slider')) setClipsVolume(Number(event.target.value));
  });

  modal.addEventListener('pointerdown', event => {
    if (!event.target.matches('.assets-scrubber')) return;
    assetsTab.scrubbing = true;
    const release = () => {
      assetsTab.scrubbing = false;
      paintAssetsTime();
    };
    window.addEventListener('pointerup', release, { once: true });
    window.addEventListener('pointercancel', release, { once: true });
  });

  document.addEventListener('keydown', event => {
    if (modal.hidden || event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.target.closest('#assets-menu, .assets-speed-menu')) return;
    const inNotice = event.target.closest('#toast-region');
    if (event.key !== 'Escape' && !modal.contains(event.target) && event.target !== document.body
      && !(inNotice && event.key === 'Tab')) return;
    if (event.key === ' ' && event.target.closest('button')) return;
    if (event.key === 'Tab') {
      // A notice shows over the player, so Tab reaches its buttons too.
      const controls = [...document.querySelectorAll(':is(#assets-video-modal, #toast-region) :is(button, input, textarea):enabled')]
        .filter(el => el.getClientRects().length && !el.closest('[inert]'));
      const index = controls.indexOf(document.activeElement);
      const next = index < 0 ? (event.shiftKey ? controls.length - 1 : 0)
        : (index + (event.shiftKey ? -1 : 1) + controls.length) % controls.length;
      event.preventDefault();
      controls[next]?.focus();
      return;
    }
    if (event.target.matches('textarea') && event.key !== 'Escape') return;
    if (videoFeedback.key(event)) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const onScrubber = event.target.matches('.assets-scrubber');
    const onVol = event.target.matches('.assets-volume-slider');
    if (event.key === 'Escape') {
      if (closeAllSpeedMenus({ refocus: true })) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      closeVideoFullscreen({ restoreFocus: true });
    } else if (event.key === 'f' || event.key === 'F') {
      closeVideoFullscreen({ restoreFocus: true });
    } else if (event.key === ' ' || event.key === 'k' || event.key === 'K') {
      toggleAsset();
    } else if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && !onScrubber && !onVol) {
      const playing = assetPlayback(activeModalRun()?.id);
      if (playing) seekClip(playing.time + (event.key === 'ArrowLeft' ? -1 : 1) * SEEK_STEP);
    } else if (event.key === ',') {
      stepVideoFrame(-1);
    } else if (event.key === '.') {
      stepVideoFrame(1);
    } else if (event.key === 'm' || event.key === 'M') {
      toggleMute();
    } else if ((event.key === 'ArrowUp' || event.key === 'ArrowDown') && !onVol) {
      const { volume, muted } = clipPreferences();
      const base = muted ? 0 : volume;
      setClipsVolume(base + (event.key === 'ArrowUp' ? 0.1 : -0.1));
    } else if (event.key === '>' || event.key === '<') {
      cyclePlaybackSpeed(event.key === '>' ? 1 : -1);
    } else {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  }, true);

  document.body.append(modal);
  return modal;
}

function clearNativeVideoFullscreen({ exit = false } = {}) {
  const active = assetsTab.nativeFullscreen;
  if (!active) return;
  assetsTab.nativeFullscreen = null;
  if (exit) exitNativeVideoFullscreen(active.video);
}

function openNativeVideoFullscreen(run, selected, video, { autoPlay = false, onFallback = null } = {}) {
  if (!run || !selected || !video) {
    onFallback?.();
    return false;
  }
  if (assetsTab.nativeFullscreen?.video && assetsTab.nativeFullscreen.video !== video) {
    exitNativeVideoFullscreen(assetsTab.nativeFullscreen.video);
  }
  const entry = { runId: run.id, path: selected.path, video };
  assetsTab.nativeFullscreen = entry;
  const started = enterNativeVideoFullscreen(video, {
    autoPlay,
    onExit: () => {
      if (assetsTab.nativeFullscreen === entry) assetsTab.nativeFullscreen = null;
      const playing = assetPlayback(run.id);
      if (playing?.media === video && !playing.paused) setClipsPaused(true);
      else if (!video.paused) video.pause();
      if (assetsTab.run?.id === run.id && !$('run-panel-assets').hidden) renderAssets();
    },
    onFallback: () => {
      if (assetsTab.nativeFullscreen === entry) assetsTab.nativeFullscreen = null;
      onFallback?.();
    },
  });
  if (!started && assetsTab.nativeFullscreen === entry) assetsTab.nativeFullscreen = null;
  return started;
}

function showVideoModal(modal) {
  assetsTab.videoFullscreen = true;
  modal.hidden = false;
  keepToastsClearOf(modal.querySelector('.assets-fs-controls'), 'player');
}

function openVideoModal({ standalone = false, opener = null, run = null, asset = null } = {}) {
  const targetRun = run || assetsTab.run;
  if (!targetRun) return;
  const modal = $('assets-video-modal') || createVideoModal();
  const fsStage = modal.querySelector('.assets-fs-stage');
  stopFrameHold();
  closeAllSpeedMenus();

  if (standalone) {
    assetsTab.modalStandalone = true;
    assetsTab.modalOpener = opener || null;
    assetsTab.modalRun = targetRun;
    assetsTab.modalAsset = asset;
    showVideoModal(modal);
    syncModalState({ remountStage: true });
    modal.focus({ preventScroll: true });
    return;
  }

  const body = $('run-assets-body');
  const selected = asset || selectedAsset(combinedAssets(targetRun));
  if (!body || !selected || selected.media !== 'video') return;
  const panelStage = body.querySelector('.assets-stage');
  if (!panelStage) return;

  const video = panelStage.querySelector('video');
  const streamCard = panelStage.querySelector('.assets-stage-stream');
  fsStage.dataset.key = panelStage.dataset.key;
  fsStage.replaceChildren(...[streamCard, video].filter(Boolean));

  assetsTab.modalStandalone = false;
  assetsTab.modalOpener = opener || null;
  assetsTab.modalRun = targetRun;
  assetsTab.modalAsset = null;
  showVideoModal(modal);
  syncModalState();
  modal.focus({ preventScroll: true });
}

function openVideoFullscreen() {
  const run = assetsTab.run;
  const body = $('run-assets-body');
  if (!run || !body) return;
  const selected = selectedAsset(combinedAssets(run));
  if (!selected || selected.media !== 'video') return;
  const panelStage = body.querySelector('.assets-stage');
  if (!panelStage) return;

  const stageVideo = panelStage.querySelector('video');
  if (prefersNativeMobileVideo(stageVideo)) {
    if (selected.isLiveStream) {
      const liveEntry = assetsTab.streams.get(run.id)?.livePlayer;
      const streamVideo = liveEntry?.sessionId === selected.streamSession?.sessionId ? liveEntry.video : stageVideo;
      if (streamVideo && liveEntry?.hasFrame) {
        openNativeVideoFullscreen(run, selected, streamVideo, { autoPlay: streamVideo.paused, onFallback: openVideoModal });
        return;
      }
      openVideoModal();
      return;
    }
    const playing = assetPlayback(run.id);
    if (playing?.path === selected.path && playing.media) {
      if (playing.paused) {
        setVideoPlaysInline(playing.media, false);
        setClipsPaused(false);
      }
      openNativeVideoFullscreen(run, selected, playing.media, { autoPlay: true, onFallback: openVideoModal });
      return;
    }
    pickAsset(selected, { nativeFullscreen: true, onFallback: openVideoModal });
    return;
  }

  openVideoModal();
}

function focusVideoFullscreenButton() {
  const btn = $('run-assets-body')?.querySelector('.assets-video-fullscreen');
  if (btn && !btn.hidden && !btn.disabled) btn.focus({ preventScroll: true });
}

function closeVideoFullscreen({ restoreFocus = true } = {}) {
  const modal = $('assets-video-modal');
  if (!assetsTab.videoFullscreen) return;
  stopFrameHold();
  closeAllSpeedMenus();
  videoFeedback.reset();
  keepToastsClearOf(null, 'player');
  const wasStandalone = assetsTab.modalStandalone;
  const opener = assetsTab.modalOpener;
  const modalRun = assetsTab.modalRun;
  assetsTab.videoFullscreen = false;
  assetsTab.modalStandalone = false;
  assetsTab.modalOpener = null;
  assetsTab.modalRun = null;
  assetsTab.modalAsset = null;

  if (wasStandalone) {
    if (modalRun?.id && assetPlayback(modalRun.id)) setClipsPaused(true);
    if (modal) {
      const fsStage = modal.querySelector('.assets-fs-stage');
      if (fsStage) {
        fsStage.removeAttribute('data-key');
        fsStage.replaceChildren();
      }
      modal.hidden = true;
    }
    if (modalRun && assetsPanelShowingRun(modalRun.id)) renderAssets();
    if (restoreFocus && opener?.isConnected) {
      opener.focus({ preventScroll: true });
      requestAnimationFrame(() => { if (!assetsTab.videoFullscreen && opener.isConnected) opener.focus({ preventScroll: true }); });
    }
    return;
  }

  if (modal) {
    const body = $('run-assets-body');
    const panelStage = body?.querySelector('.assets-stage');
    const fsStage = modal.querySelector('.assets-fs-stage');
    if (panelStage && fsStage) {
      panelStage.dataset.key = fsStage.dataset.key;
      const children = [...fsStage.children];
      if (children.length) panelStage.replaceChildren(...children);
      else panelStage.removeAttribute('data-key');
    }
    modal.hidden = true;
  }
  if (assetsTab.run && !$('run-panel-assets')?.hidden) renderAssets();
  if (restoreFocus) {
    if (opener?.isConnected) opener.focus({ preventScroll: true });
    else focusVideoFullscreenButton();
    requestAnimationFrame(() => {
      if (assetsTab.videoFullscreen) return;
      const active = document.activeElement;
      if (active === document.body || modal.contains(active)) focusVideoFullscreenButton();
    });
  }
}

orcRegisterOverlayCloser('video-modal', () => closeVideoFullscreen({ restoreFocus: false }));

function toggleMute() {
  const { muted, volume } = clipPreferences();
  if (muted || volume === 0) {
    setClipsMuted(false);
    if (volume === 0) setClipsVolume(1);
  } else {
    setClipsMuted(true);
  }
}

function cyclePlaybackSpeed(dir = 1) {
  const { playbackRate } = clipPreferences();
  const index = PLAYBACK_RATES.indexOf(playbackRate);
  const current = index >= 0 ? index : PLAYBACK_RATES.indexOf(1);
  const nextIndex = (current + dir + PLAYBACK_RATES.length) % PLAYBACK_RATES.length;
  setClipsPlaybackRate(PLAYBACK_RATES[nextIndex]);
}

function stepVideoFrame(deltaFrames) {
  const run = activeModalRun();
  if (!run) return;
  const selected = activeModalAsset(run);
  if (!selected || selected.media !== 'video') return;
  const fps = currentVideoFps(run, selected);
  const playing = assetPlayback(run.id);
  if (playing?.path === selected.path) {
    stepClipFrame(deltaFrames, fps);
  } else if (!selected.isLiveStream) {
    pickAsset(selected, { paused: true, at: Math.max(0, deltaFrames / fps), run });
  }
}

function toggleStreamFps() {
  const run = assetsTab.run;
  if (!run) return;
  const state = getStreamState(run.id);
  const options = state.defaults?.fpsOptions || [30];
  if (options.length < 2) return;
  const current = state.fps || state.defaults?.fps || 30;
  const index = options.indexOf(current);
  state.fps = options[(index + 1) % options.length];
  try { sessionStorage.setItem('orcCaptureFps:' + run.id, String(state.fps)); } catch {}
  renderAssets();
}

export function hideAssetsPanel() {
  const id = assetsTab.run?.id;
  if (!id) return;
  review?.destroy();
  review = null;
  assetsTab.run = null;
  delete $('run-assets-body').dataset.assetsRunId;
  stopFrameHold();
  closeAllSpeedMenus();
  cancelDurationProbe();
  clearNativeVideoFullscreen({ exit: true });
  if (!assetsTab.modalStandalone) closeVideoFullscreen({ restoreFocus: false });
  stopStreamPoll(id);
  const state = assetsTab.streams.get(id);
  if (state) {
    state.active = null;
    state.loaded = false;
    state.loading = null;
    state.revision++;
  }
  if (assetPlayback(id)?.custom) stopClips({ quiet: true });
  destroyLivePlayer(id);
}

// A Watch action in the same open panel may leave the URL unchanged.
document.addEventListener('orc-watch-session', ({ detail: session }) => {
  const run = assetsTab.run;
  if (!run || !isLiveSession(session, run.id) || !assetsPanelShowingRun(run.id)) return;
  const state = getStreamState(run.id);
  state.revision++;
  state.watchedSessionId = session.sessionId;
  applyStreamSession(run, session, { autoOpen: true });
});

function setAssetsRun(run) {
  if (assetsTab.run?.id !== run.id) {
    hideAssetsPanel();
    $('run-assets-body').replaceChildren();
    review = createAssetsReview(run.id, $('run-assets-body'), seekAsset);
  }
  assetsTab.run = run;
}

export function showAssetsPanel(run) {
  setAssetsRun(run);
  renderAssets();
  $('run-assets-body').dataset.assetsRunId = run.id;
  if (hasStreamCatalog(run)) {
    const state = getStreamState(run.id);
    if (!state.loaded && !state.loading && !state.starting && !state.stopping) fetchStreamCatalog(run);
    else if (state.active && !state.starting && !state.stopping && !state.pollTimer) {
      const delay = state.active.state === 'starting' ? STREAM_POLL_STARTING_MS : STREAM_POLL_LIVE_MS;
      scheduleStreamPoll(run, state.active.sessionId, delay);
    }
  }
}

export function openAssetClips(run, paths, { opener = null } = {}) {
  const byPath = new Map(runAssets(run).filter(asset => isClip(asset) && !asset.removed)
    .map(asset => [asset.listedPath || asset.path, asset]));
  const clips = paths.map(path => byPath.get(path)).filter(Boolean);
  if (!clips.length) return;
  const first = clips[0];
  const nativeFs = first.media === 'video' && prefersNativeMobileVideo();
  if (first.media === 'video' && !nativeFs) {
    const panelOpen = assetsPanelShowingRun(run.id);
    const playing = assetPlayback(run.id);
    const active = clips.find(asset => asset.path === playing?.path);
    const target = active || first;
    assetsTab.picked.set(run.id, target.path);
    const shouldPlay = !active;
    if (shouldPlay) playAssets(run.id, clips, { paused: true, playsInline: true });
    if (panelOpen) {
      renderAssets();
      openVideoModal({ standalone: false, opener, run, asset: target });
    } else {
      openVideoModal({ standalone: true, opener, run, asset: target });
    }
    if (shouldPlay) setClipsPaused(false);
    return;
  }
  revealDiffPanel('assets');
  const playing = assetPlayback(run.id);
  const active = clips.find(asset => asset.path === playing?.path);
  if (!active) {
    playAssets(run.id, clips, { playsInline: !nativeFs });
    if (nativeFs) {
      const started = assetPlayback(run.id);
      if (started?.media) openNativeVideoFullscreen(run, first, started.media);
    }
  }
  revealAsset((active || first).path);
}

export function openRunAsset(run, rawPath, { play = true, sourceRun = null, opener = null, checkout = false, sourceMediaRun = null, blob = null } = {}) {
  if (!run?.id) return false;
  const existing = runAssets(run);
  const target = resolveRunAsset(run, rawPath, existing, sourceRun, checkout ? { checkout: true, sourceMediaRun, blob } : null);
  if (!target) return false;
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
  const playing = assetPlayback(run.id);
  const nativeFs = play && target.media === 'video' && prefersNativeMobileVideo(playing?.media);
  if (play && target.media === 'video' && !nativeFs) {
    const panelOpen = assetsPanelShowingRun(run.id);
    assetsTab.picked.set(run.id, target.path);
    const reusing = playing?.path === target.path;
    if (!reusing) playAssets(run.id, [target], { paused: true, at: 0, playsInline: true });
    if (panelOpen) {
      renderAssets();
      openVideoModal({ standalone: false, opener, run, asset: target });
    } else {
      openVideoModal({ standalone: true, opener, run, asset: target });
    }
    if (!reusing || playing.paused) setClipsPaused(false);
    return true;
  }
  setAssetsRun(run);
  assetsTab.picked.set(run.id, target.path);
  revealDiffPanel('assets');
  if (isClip(target)) {
    if (playing?.path === target.path) {
      if (play && playing.paused) {
        if (nativeFs) setVideoPlaysInline(playing.media, false);
        setClipsPaused(false);
        if (nativeFs) openNativeVideoFullscreen(run, target, playing.media);
      } else if (nativeFs && playing.media) {
        openNativeVideoFullscreen(run, target, playing.media);
      } else {
        renderAssets();
      }
    } else if (play) {
      pickAsset(target, { nativeFullscreen: nativeFs });
    } else {
      renderAssets();
    }
  } else {
    clearNativeVideoFullscreen({ exit: true });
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
function pickAsset(asset, { paused = false, at = 0, nativeFullscreen = false, onFallback = null, run: overrideRun = null } = {}) {
  const run = overrideRun || assetsTab.run;
  if (assetsTab.nativeFullscreen?.path && assetsTab.nativeFullscreen.path !== asset.path) {
    clearNativeVideoFullscreen({ exit: true });
  }
  assetsTab.picked.set(run.id, asset.path);
  if (asset.isLiveStream) {
    if (asset.streamSession?.playlistUrl || asset.streamSession?.mediaUrl) {
      const entry = ensureLivePlayer(run, asset.streamSession);
      if (nativeFullscreen && entry?.video && entry.hasFrame) {
        openNativeVideoFullscreen(run, asset, entry.video, { autoPlay: !paused, onFallback });
      }
    } else {
      renderAssets();
    }
    return;
  }
  if (!isClip(asset)) {
    clearNativeVideoFullscreen({ exit: true });
    stopClips();
    renderAssets();
    return;
  }
  const useNativeFs = Boolean(nativeFullscreen && !paused && asset.media === 'video');
  playAssets(run.id, [asset], { paused, at, playsInline: !useNativeFs });
  if (useNativeFs) {
    const playing = assetPlayback(run.id);
    if (playing?.media) openNativeVideoFullscreen(run, asset, playing.media, { onFallback });
    else onFallback?.();
  }
}

// The menu renamed or deleted `asset`: the list and the player follow it.
function assetChanged(asset, to) {
  const run = assetsTab.run;
  if (!run) return;
  clearNativeVideoFullscreen({ exit: true });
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
    const selected = assetsTab.run && selectedAsset(combinedAssets(assetsTab.run));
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
  const assets = combinedAssets(run);
  const target = assets[index];
  if (!target) return;
  const inList = !!$('run-assets-body').querySelector('.assets-list')?.contains(document.activeElement);
  if (target !== selectedAsset(assets)) {
    const playing = assetPlayback(run.id);
    // With nothing playing, stepping only moves the selection.
    if (!playing && isClip(target) && !target.isLiveStream) {
      clearNativeVideoFullscreen({ exit: true });
      assetsTab.picked.set(run.id, target.path);
      renderAssets();
    } else {
      pickAsset(target, { paused: !!playing?.paused });
    }
  }
  revealAsset(target.path, focusItem || inList);
}

function stepAsset(step, options) {
  const assets = combinedAssets(assetsTab.run);
  const focusedPath = document.activeElement?.closest?.('[data-asset]')?.dataset.asset;
  const anchor = (focusedPath && assets.find(asset => asset.path === focusedPath)) || selectedAsset(assets);
  const index = assets.indexOf(anchor);
  if (index >= 0) selectAssetAt(index + step, options);
}

function toggleAsset() {
  const run = activeModalRun();
  const selected = activeModalAsset(run);
  if (!run || !selected || !isClip(selected)) return;
  if (selected.isLiveStream && selected.streamSession?.state === 'starting') return;
  const playing = assetPlayback(run.id);
  if (playing?.path === selected.path) {
    if (playing.paused) {
      const nativeFs = selected.media === 'video' && !assetsTab.videoFullscreen && prefersNativeMobileVideo(playing.media);
      if (nativeFs) setVideoPlaysInline(playing.media, false);
      setClipsPaused(false);
      if (nativeFs) openNativeVideoFullscreen(run, selected, playing.media);
    } else {
      setClipsPaused(true);
    }
  } else {
    pickAsset(selected, {
      run,
      nativeFullscreen: selected.media === 'video' && !assetsTab.videoFullscreen && prefersNativeMobileVideo(),
    });
  }
}

function pinVideo(video) {
  const run = assetsTab.run;
  if (!run || !review || !video) return;
  const state = assetsTab.streams.get(run.id);
  const asset = selectedAsset(combinedAssets(run));
  if (asset?.media !== 'video') return;
  const identity = reviewSource(asset, state);
  const fallback = !identity.assetPath && state?.capabilities?.framePin === true;
  const opener = $('run-assets-body').querySelector('.assets-pin-frame');
  const playing = assetPlayback(run.id);
  const seconds = playing?.media === video ? playing.time : video.currentTime;
  review.pin(video, identity, 'video', seconds, opener, fallback);
  if (assetsTab.videoFullscreen) closeVideoFullscreen({ restoreFocus: false });
}

function seekAsset(seconds) {
  const run = activeModalRun();
  const selected = activeModalAsset(run);
  if (!run || !selected || !isClip(selected)) return;
  const playing = assetPlayback(run.id);
  if (playing?.path === selected.path) seekClip(seconds);
  else if (!selected.isLiveStream) pickAsset(selected, { paused: true, at: seconds, run });
}

onClipChange(() => {
  if (assetsTab.videoFullscreen) {
    const modalRun = activeModalRun();
    const playing = modalRun ? assetPlayback(modalRun.id) : null;
    if (playing && assetsTab.modalStandalone) {
      const next = runAssets(modalRun).find(asset => asset.path === playing.path);
      if (next) assetsTab.modalAsset = next;
    }
    syncModalState({ remountStage: true });
  }
  const run = assetsTab.run;
  if (!run) return;
  const playing = assetPlayback(run.id);
  if (playing) assetsTab.picked.set(run.id, playing.path);
  if (!$('run-panel-assets').hidden) renderAssets();
});
onClipTime(() => {
  if (assetsTab.run && !$('run-panel-assets').hidden) paintAssetsTime();
  else if (assetsTab.videoFullscreen) syncModalState();
});
onRunDiffFiles(runId => { if (assetsTab.run?.id === runId && !$('run-panel-assets').hidden) renderAssets(); });
window.addEventListener('orc-plugins-changed', () => {
  if (assetsTab.run && !$('run-panel-assets').hidden) renderAssets();
});

(() => {
  const view = $('run-panel-assets');
  const body = $('run-assets-body');
  view.style.outline = 'none';
  bindFrameStepHold(body);
  view.addEventListener('keydown', event => {
    if (event.target !== view || event.key !== 'ArrowDown' || view.hidden || !assetsTab.run || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const assets = combinedAssets(assetsTab.run);
    if (!assets.length) return;
    const index = assets.indexOf(selectedAsset(assets));
    selectAssetAt(Math.min(Math.max(0, index) + 1, assets.length - 1), { focusItem: true });
    event.preventDefault();
  });
  body.addEventListener('click', event => {
    if (handleSpeedMenuClick(event)) return;
    const inspect = event.target.closest('[data-inspect-target]');
    if (inspect && assetsTab.run) {
      const state = getStreamState(assetsTab.run.id);
      const item = state.targets.find(target => target.id === inspect.dataset.inspectTarget);
      const kind = inspectKind(state.capabilities);
      if (item && kind) review.inspect(item, kind);
      return;
    }
    const pin = event.target.closest('[data-pin-image]');
    if (pin && assetsTab.run) {
      const selected = selectedAsset(combinedAssets(assetsTab.run));
      const image = body.querySelectorAll('.assets-stage img')[Number(pin.dataset.pinImage)];
      const path = Number(pin.dataset.pinImage) ? selected.built?.path || selected.after?.path
        : selected.before?.path || selected.path;
      review.pin(image, { target: path, assetPath: path }, 'image', null, pin);
      return;
    }
    const zoom = event.target.closest('[data-zoom]');
    if (zoom) {
      // Our viewer handles the entire group. Do not let the document open
      // the clicked image in a second viewer behind it.
      event.stopPropagation();
      const assets = combinedAssets(assetsTab.run);
      const { items, i } = openedPictures(selectedAsset(assets), assets, assetsTab.run.id, Number(zoom.dataset.zoom));
      if (!items.length) return;
      // The viewer hands focus back to what had it, and WKWebView leaves a
      // clicked <button> unfocused.
      zoom.focus({ preventScroll: true });
      window.postMessage({ type: 'orc-lightbox', items, i, feedbackRunId: assetsTab.run.id }, location.origin);
      return;
    }
    const catBtn = event.target.closest('[data-stream-category]');
    if (catBtn && assetsTab.run) {
      const state = getStreamState(assetsTab.run.id);
      state.filterCategory = catBtn.dataset.streamCategory;
      renderAssets();
      return;
    }
    const targetBtn = event.target.closest('[data-stream-target]');
    if (targetBtn && assetsTab.run) {
      startStreamTarget(assetsTab.run, targetBtn.dataset.streamTarget);
      return;
    }
    const item = event.target.closest('[data-asset]');
    if (item) {
      const asset = combinedAssets(assetsTab.run).find(entry => entry.path === item.dataset.asset);
      if (asset) {
        pickAsset(asset, { nativeFullscreen: asset.media === 'video' && prefersNativeMobileVideo() });
        // WKWebView on macOS leaves <button> unfocused on pointer click.
        revealAsset(asset.path);
      }
      return;
    }
    if (event.target.matches('.assets-stage video')) {
      toggleAsset();
      return;
    }
    const actionBtn = event.target.closest('[data-assets-action]');
    const action = actionBtn?.dataset.assetsAction;
    if (!action) return;
    if (action === 'retry-notion') {
      notionText(assetsTab.run, selectedAsset(combinedAssets(assetsTab.run)).doc, { retry: true });
      renderAssets();
      view.focus({ preventScroll: true });
      return;
    }
    if (action === 'toggle' || event.target.matches('.assets-fs-stage video')) toggleAsset();
    else if (action === 'prev') stepAsset(-1);
    else if (action === 'next') stepAsset(1);
    else if (action === 'frame-back') { if (!consumePointerFrameClick(event, actionBtn)) stepFrameIfWithinBounds(-1); }
    else if (action === 'frame-forward') { if (!consumePointerFrameClick(event, actionBtn)) stepFrameIfWithinBounds(1); }
    else if (action === 'mute') toggleMute();
    else if (action === 'pin-frame') { pinVideo(body.querySelector('.assets-stage video')); return; }
    else if (action === 'annotate') {
      const video = body.querySelector('.assets-stage video');
      if (video) setVideoPlaysInline(video, true);
      openVideoModal({ opener: actionBtn });
      videoFeedback.open();
      return;
    }
    else if (action === 'fullscreen') { openVideoFullscreen(); return; }
    else if (action === 'stop-stream') { stopActiveStream(assetsTab.run); return; }
    else if (action === 'toggle-fps') { toggleStreamFps(); return; }
    else if (action === 'show-all-targets' && assetsTab.run) {
      const state = getStreamState(assetsTab.run.id);
      state.showAllTargets = true;
      renderAssets();
      const target = body.querySelector('.assets-filter-input')
        || body.querySelector('[data-stream-target]')
        || view;
      target.focus({ preventScroll: true });
      return;
    } else if (action === 'hide-unchanged-targets' && assetsTab.run) {
      const state = getStreamState(assetsTab.run.id);
      state.showAllTargets = false;
      state.filterText = '';
      state.filterCategory = 'all';
      renderAssets();
      const target = body.querySelector('[data-assets-action="show-all-targets"]') || view;
      target.focus({ preventScroll: true });
      return;
    } else if (action === 'open-explorer' && assetsTab.run) {
      const explorer = runAssetsExplorer(assetsTab.run);
      if (explorer?.action) explorer.action(assetsTab.run);
      else if (explorer?.hash) location.hash = explorer.hash;
      return;
    }
    const button = body.querySelector(`[data-assets-action="${CSS.escape(action)}"]`);
    (button && !button.disabled ? button : view).focus({ preventScroll: true });
  });
  body.addEventListener('dblclick', event => {
    if (event.target.closest('.assets-stage video')) openVideoFullscreen();
  });
  body.addEventListener('contextmenu', event => {
    const item = event.target.closest('[data-asset]');
    if (!item || !assetsTab.run || !assetsMenuAvailable()) return;
    const asset = combinedAssets(assetsTab.run).find(entry => entry.path === item.dataset.asset);
    if (!asset || asset.isLiveStream) return;
    event.preventDefault();
    openAssetMenu(item, assetsTab.run, asset, event.clientX, event.clientY, assetMenuHooks);
  });
  // Every input seeks at once, so a drag is heard and seen as it moves.
  body.addEventListener('input', event => {
    if (event.target.matches('.assets-scrubber')) seekAsset(Number(event.target.value));
    else if (event.target.matches('.assets-volume-slider')) setClipsVolume(Number(event.target.value));
    else if (event.target.matches('.assets-filter-input') && assetsTab.run) {
      getStreamState(assetsTab.run.id).filterText = event.target.value;
      renderAssets();
    }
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
    // The page's own text scrolls with the arrow keys.
    if (event.target.closest('.assets-doc') && event.key !== '[' && event.key !== ']') return;
    if (event.target.closest('.assets-filter-input, .assets-review, [data-inspect-target], [data-pin-image]')) return;
    const assets = combinedAssets(assetsTab.run);
    if (!assets.length) return;
    const item = event.target.closest('[data-asset]');
    const onActionButton = !!event.target.closest('[data-assets-action]');
    const onScrubber = event.target.matches('.assets-scrubber, .assets-volume-slider');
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
    else if (event.key === ',') stepVideoFrame(-1);
    else if (event.key === '.') stepVideoFrame(1);
    else if (event.key === 'm' || event.key === 'M') toggleMute();
    else if (event.key === 'f' || event.key === 'F') openVideoFullscreen();
    else return;
    event.preventDefault();
  });
})();
