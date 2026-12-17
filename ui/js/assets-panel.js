import { $, esc, fileUrl } from './core.js';
import { isClip } from './chat-timeline.js';
import {
  PLAYBACK_RATES, clipError, clipPlayback, clipPreferences,
  onClipChange, onClipTime, playClips, playCustomMedia, seekClip,
  setClipsMuted, setClipsPaused, setClipsPlaybackRate, setClipsVolume,
  stepClipFrame, stopClips,
} from './clip-player.js';
import { attachLiveStream, ICON_MUTE_ON, ICON_MUTE_OFF, ICON_FULLSCREEN, targetMatchesFilter } from './assets-stream-player.js';
import { revealDiffPanel } from './panel-navigation.js';
import { assetsMenuAvailable, openAssetMenu, openVideoMenu } from './assets-menu.js';
import { runAssetsExplorer } from './app-plugins.js';
import {
  ASSET_ICONS, assetGroup, assetPathOnDisk, assetUrl, assetsTab,
  clipUrl, clockTime, hasAssets, hasStreamCatalog, loadRunDiffFiles,
  mediaUrl, onRunDiffFiles, recordAssetMove, runAssets, runDiffFiles,
  resolveRunAsset,
} from './assets-state.js';
export {
  ASSET_ICONS, assetPathOnDisk, clipUrl, clockTime, hasAssets,
  loadRunDiffFiles, mediaUrl, onRunDiffFiles, runDiffFiles,
};

const KIND_NAMES = { audio: 'Audio', video: 'Video', image: 'Image' };
const GROUP_LABELS = { files: 'Changed files', pr: 'PR screenshots', mockups: 'Mockups', linked: 'Opened from chat' };
const SEEK_STEP = 5;
const STREAM_POLL_STARTING_MS = 500;
const STREAM_POLL_LIVE_MS = 1500;
const STREAM_PREFIX = '__stream__:';

const ICON_FRAME_BACK = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 6v12"/><path d="m18 7-7 5 7 5z" fill="currentColor"/></svg>';
const ICON_FRAME_FWD = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 6v12"/><path d="m6 7 7 5-7 5z" fill="currentColor"/></svg>';
const ICON_EXIT_FULLSCREEN = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/></svg>';

const isImagePair = asset => Boolean(asset?.built || (asset?.prShot && asset.before && asset.before.media === 'image' && asset.after?.media === 'image'));

const assetPlayback = runId => clipPlayback(runId, 'assets');
const durationKey = (runId, path) => `${runId}:${path}`;

function getStreamState(runId) {
  let state = assetsTab.streams.get(runId);
  if (!state) {
    state = {
      loaded: false,
      loading: false,
      available: false,
      branchScoped: false,
      showAllTargets: false,
      host: null,
      defaults: { fps: 30, fpsOptions: [30], resolution: '1080p' },
      categories: [],
      targets: [],
      active: null,
      error: '',
      filterText: '',
      filterCategory: 'all',
      fps: null,
      pollTimer: 0,
      livePlayer: null,
      starting: false,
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

// One metadata probe at a time, so a run with dozens of clips doesn't fire
// dozens of requests at once.
function probeDurations(run, assets) {
  if (assetsTab.probing) return;
  const asset = assets.find(item => !item.isLiveStream && isClip(item) && !assetsTab.durations.has(durationKey(run.id, item.path)));
  if (!asset) return;
  assetsTab.probing = true;
  const probe = document.createElement(asset.media === 'video' ? 'video' : 'audio');
  const done = seconds => {
    const key = durationKey(run.id, asset.path);
    assetsTab.durations.set(key, seconds);
    if (asset.media === 'video' && probe.videoHeight > 0) {
      assetsTab.resolutions.set(key, { width: probe.videoWidth, height: probe.videoHeight });
    }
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

function streamStageOverlayHtml(session) {
  const badge = session.state === 'starting' ? 'Starting stream' : 'Live stream';
  return `<div class="assets-stage-stream">
    <span class="assets-stage-badge"><span class="assets-live-dot" aria-hidden="true"></span>${esc(badge)}</span>
    <span class="assets-stage-title">${esc(session.title || session.target)}</span>
    <span class="assets-stage-spec">${esc(streamSpecText(session))}</span>
  </div>`;
}

function stageHtml(asset, runId, streamState) {
  if (!asset) {
    const hostLabel = streamState?.host ? ` from ${streamState.host}` : '';
    return `<div class="assets-stage-stream assets-stage-idle">
      <span class="assets-stage-title">Pick a target below to stream${esc(hostLabel)}</span>
      <span class="assets-stage-spec">${esc(`${streamState?.defaults?.resolution || '1080p'} · ${streamState?.fps || streamState?.defaults?.fps || 30} fps · Audio`)}</span>
    </div>`;
  }
  if (asset.isLiveStream) return streamStageOverlayHtml(asset.streamSession);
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
  const hay = `${asset.flow || ''} ${asset.path}`.toLowerCase();
  return hay.includes(query);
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
    return `<li><button type="button" class="assets-item" data-asset="${esc(asset.path)}" data-focus-key="asset:${esc(asset.path)}"${current ? ' aria-current="true"' : ''} title="${esc(session.title || session.target)}" aria-label="${esc(`${session.target}, ${metaText}${state}`)}">
      <span class="assets-item-icon" aria-hidden="true">${ASSET_ICONS.video}</span>
      <span class="assets-item-name">${esc(session.target)}</span>
      <span class="assets-item-path chat-mono">${esc(folder)}</span>
      <span class="assets-item-meta"><span class="assets-live-dot" aria-hidden="true"></span>${esc(metaText)}</span>
    </button></li>`;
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
  const activeTarget = activeStreamTargetId(streamState);
  const all = (streamState.targets || []).filter(target => target.id !== activeTarget);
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
    const showGroups = assets.some(asset => asset.prShot);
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
  const filteredAssets = assets.filter(asset => assetMatchesFilter(asset, query, category, streamState.targets));
  const filteredTargets = visibleTargets.filter(target => targetMatchesFilter(target, query, category));

  const parts = [];
  if (filteredAssets.length) {
    parts.push('<li class="assets-group" role="presentation">Live &amp; recorded</li>');
    for (const asset of filteredAssets) {
      parts.push(recordedAssetRowHtml(asset, selected, runId, playing));
    }
  }

  const fpsOptions = streamState.defaults?.fpsOptions || [30];
  const currentFps = streamState.fps || streamState.defaults?.fps || 30;
  const fpsBtn = fpsOptions.length > 1
    ? `<button type="button" class="assets-fps-toggle" data-assets-action="toggle-fps" data-focus-key="toggle-fps" aria-label="Capture frame rate">${esc(`${currentFps} fps`)}</button>`
    : '';
  const nextGroup = filteredAssets.length ? ' assets-group-next' : '';

  if (streamState.loading && !streamState.targets.length) {
    parts.push(`<li class="assets-group${nextGroup}" role="presentation">Stream from checkout</li>`);
    parts.push('<li class="assets-list-empty" role="status">Loading stream catalog…</li>');
  } else if (filteredTargets.length) {
    parts.push(`<li class="assets-group assets-group-row${nextGroup}" role="presentation"><span>Stream from checkout</span>${fpsBtn}</li>`);
    for (const target of filteredTargets) {
      const est = Number.isFinite(target.estimatedSeconds) ? `~${clockTime(target.estimatedSeconds)}` : '';
      const meta = [target.cached ? 'Cached' : 'Stream', est].filter(Boolean).join(' · ');
      const title = target.title && target.title !== target.id ? `${target.title} (${target.id})` : target.id;
      parts.push(`<li><button type="button" class="assets-item" data-stream-target="${esc(target.id)}" data-focus-key="stream:${esc(target.id)}" title="${esc(title)}" aria-label="${esc(`${target.id}, ${target.kindLabel}, ${meta}`)}">
        <span class="assets-item-icon" aria-hidden="true">${ASSET_ICONS.video}</span>
        <span class="assets-item-name">${esc(target.id)}</span>
        <span class="assets-item-path">${esc(target.kindLabel)}</span>
        <span class="assets-item-meta">${esc(meta)}</span>
      </button></li>`);
    }
  } else if (!filteredAssets.length) {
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

function updateModalElements(run, selected, playing, time, duration, prefs) {
  const modal = $('assets-video-modal');
  if (!modal || !assetsTab.videoFullscreen) return;
  const titleEl = modal.querySelector('.assets-fs-title');
  const specEl = modal.querySelector('.assets-fs-spec');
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

  const frameDisabled = !selected || selected.media !== 'video' || running || (selected.isLiveStream && selected.streamSession?.state === 'starting');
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
  modal.querySelector('.assets-speed').textContent = formatRate(prefs.playbackRate);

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

// Moves the scrubber and the clock without redrawing anything else, so a
// drag stays under the pointer.
function paintAssetsTime() {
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

  if (assetsTab.videoFullscreen) {
    const prefs = live ? { volume: playing.volume, muted: playing.muted, playbackRate: playing.playbackRate } : clipPreferences();
    updateModalElements(run, selected, live ? playing : null, time, duration, prefs);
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
    onStop: () => destroyLivePlayer(run.id),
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
    body.innerHTML = '<p class="run-diff-note" role="status">No images, audio or video in this run.</p>';
    return;
  }

  if (!assets.length && catalogAvailable) {
    if (!streamState?.loaded && !streamState?.error) {
      body.innerHTML = '<p class="assets-empty-note" role="status">Loading stream catalog…</p>';
      return;
    }
    const { visible: visibleTargets, hiddenCount } = checkoutTargetsForState(streamState);
    if (!visibleTargets.length) {
      const emptyMsg = streamState?.error
        ? esc(streamState.error)
        : explorerNoteHtml(run, streamState, hiddenCount, { empty: true });
      body.innerHTML = `<p class="assets-empty-note" role="status">${emptyMsg}</p>`;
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
    body.innerHTML = `<section class="assets-player" aria-label="Player">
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
        <button type="button" class="diff-tool assets-speed" data-assets-action="speed" data-focus-key="speed" aria-label="Playback speed" title="Playback speed">1×</button>
        <button type="button" class="assets-fullscreen assets-video-fullscreen" data-assets-action="fullscreen" data-focus-key="video-fullscreen" title="Open full screen (F)">${ICON_FULLSCREEN}Full screen</button>
        <div class="assets-image-meta" hidden>
          <span class="assets-index"></span>
          <button type="button" class="assets-fullscreen" data-zoom="0" data-focus-key="fullscreen" title="Open full screen (Enter)">${ICON_FULLSCREEN}Full screen</button>
        </div>
      </div>
      <p class="assets-now"><span class="assets-now-name"></span><span class="assets-now-path chat-mono"></span><a class="assets-now-open" target="_blank" rel="noopener" hidden>Open mockup</a><button type="button" class="assets-now-stop" data-assets-action="stop-stream" data-focus-key="stop-stream" hidden>Stop stream</button></p>
      <p class="assets-error" role="status" hidden></p>
    </section>
    <div class="assets-filter-bar" hidden>
      <input type="search" class="diff-jump-filter assets-filter-input" placeholder="Filter cutscenes and playthroughs…" aria-label="Filter cutscenes and playthroughs" data-focus-key="stream-filter">
      <div class="diff-tool-group" role="group" aria-label="Filter stream catalog"></div>
    </div>
    <ul class="assets-list" style="scroll-padding-block:6px" aria-label="Assets"></ul>`;
  }

  const stage = assetsTab.videoFullscreen
    ? $('assets-video-modal').querySelector('.assets-fs-stage')
    : body.querySelector('.assets-stage');
  const pair = selected ? isImagePair(selected) : false;
  const livePlayerEntry = selected?.isLiveStream && streamState?.livePlayer?.sessionId === selected.streamSession?.sessionId
    ? streamState.livePlayer
    : null;
  const media = selected?.isLiveStream
    ? (livePlayerEntry?.video || null)
    : (live && selected?.media === 'video' ? playing.media : null);

  const stageKey = selected
    ? `${selected.path}:${selected.isLiveStream ? `${selected.streamSession.state}:${livePlayerEntry?.hasFrame ? 'video' : 'card'}` : (media ? 'live' : 'idle')}:${selected.built?.path || ''}:${selected.before?.path || ''}`
    : `empty:${streamState?.host || ''}:${streamState?.fps || ''}`;

  if (stage.dataset.key !== stageKey || (media && !stage.contains(media))) {
    stage.dataset.key = stageKey;
    stage.dataset.kind = !selected ? 'video' : (pair ? 'pair' : selected.media);
    stage.innerHTML = stageHtml(selected, run.id, streamState);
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
      const video = media || Object.assign(document.createElement('video'), { preload: 'metadata', muted: true, src: assetUrl(run.id, selected) });
      const filename = selected.path.split('/').pop();
      video.setAttribute('aria-label', filename);
      // WebKit's own video menu bypasses Orc's download delegate. Keep
      // the file URL and name together even if playback advances mid-menu.
      video.oncontextmenu = event => {
        if (!window.webkit?.messageHandlers?.orcDownloads) return;
        event.preventDefault();
        openVideoMenu(video, event, assetUrl(run.id, selected), filename);
      };
      stage.append(video);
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
  imageMeta.hidden = !isImage;
  if (isImage) {
    body.querySelector('.assets-index').textContent = `${index + 1} / ${assets.length}`;
    body.querySelector('.assets-fullscreen').disabled = !pair && assetsTab.imageErrors.has(durationKey(run.id, selected.path));
  }

  const toggle = body.querySelector('.assets-toggle');
  const running = live && !playing.paused;
  toggle.disabled = !clipSelected || (selected?.isLiveStream && selected.streamSession?.state === 'starting');
  toggle.innerHTML = running ? ASSET_ICONS.pause : ASSET_ICONS.play;
  toggle.setAttribute('aria-label', running ? 'Pause' : 'Play');
  toggle.title = running ? 'Pause (Space)' : 'Play (Space)';

  const showFrameSteps = Boolean(isVideo && !running && !(selected?.isLiveStream && selected.streamSession?.state === 'starting'));
  for (const btn of body.querySelectorAll('.assets-frame-step')) {
    btn.hidden = !showFrameSteps;
    btn.disabled = !showFrameSteps;
  }

  const prefs = live ? { volume: playing.volume, muted: playing.muted, playbackRate: playing.playbackRate } : clipPreferences();
  const volumeWrap = body.querySelector('.assets-volume-wrap');
  const speedBtn = body.querySelector('.assets-speed');
  const videoFsBtn = body.querySelector('.assets-video-fullscreen');
  volumeWrap.hidden = !clipSelected;
  speedBtn.hidden = !clipSelected;
  videoFsBtn.hidden = !isVideo;
  videoFsBtn.disabled = !isVideo;

  const muted = Boolean(prefs.muted || prefs.volume === 0);
  const muteBtn = body.querySelector('.assets-mute');
  muteBtn.disabled = !clipSelected;
  muteBtn.innerHTML = muted ? ICON_MUTE_OFF : ICON_MUTE_ON;
  muteBtn.setAttribute('aria-label', muted ? 'Unmute' : 'Mute');
  muteBtn.setAttribute('aria-pressed', String(muted));
  const volSlider = body.querySelector('.assets-volume-slider');
  if (volSlider && document.activeElement !== volSlider) volSlider.value = String(muted ? 0 : prefs.volume);
  speedBtn.disabled = !clipSelected;
  speedBtn.textContent = formatRate(prefs.playbackRate);

  body.querySelector('[data-assets-action="prev"]').disabled = index <= 0;
  body.querySelector('[data-assets-action="next"]').disabled = index < 0 || index >= assets.length - 1;

  const nowName = body.querySelector('.assets-now-name');
  const nowPath = body.querySelector('.assets-now-path');
  const open = body.querySelector('.assets-now-open');
  const stopBtn = body.querySelector('.assets-now-stop');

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
  } else {
    const name = selected.prShot ? selected.flow : selected.path.split('/').pop();
    nowName.textContent = name;
    nowPath.textContent = selected.removed ? `Removed: ${selected.path}`
      : selected.prShot ? (selected.before ? 'PR screenshots · Before / After' : 'PR screenshots · After')
      : selected.planRun ? `Plan ${selected.planRun}: ${selected.path}`
      : selected.sourceRun ? `Run ${selected.sourceRun}: ${selected.path}`
      : selected.mockup ? `Mockup: ${selected.path}`
      : selected.runFolder ? `Run folder: ${selected.path}` : selected.path;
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

async function fetchStreamCatalog(run, { refresh = false } = {}) {
  if (!run?.id || !hasStreamCatalog(run)) return;
  const state = getStreamState(run.id);
  if (state.loading) return;
  state.loading = true;
  if (assetsTab.run?.id === run.id && !$('run-panel-assets').hidden) renderAssets();
  try {
    const url = `/api/runs/${encodeURIComponent(run.id)}/streams/catalog${refresh ? '?refresh=1' : ''}`;
    const response = await fetch(url, { cache: 'no-store' });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) {
      throw new Error(data?.error || 'Could not load stream catalog.');
    }
    state.loaded = true;
    state.available = Boolean(data.available);
    state.host = data.host || null;
    state.defaults = data.defaults || state.defaults;
    if (!state.fps) state.fps = state.defaults.fps || 30;
    state.categories = Array.isArray(data.categories) ? data.categories : [];
    const targets = Array.isArray(data.targets) ? data.targets : [];
    state.branchScoped = typeof data.branchScoped === 'boolean'
      ? data.branchScoped
      : targets.some(target => typeof target?.changed === 'boolean');
    state.targets = targets;
    state.error = data.error || '';
    if (data.active && (data.active.state === 'starting' || data.active.state === 'live')) {
      applyStreamSession(run, data.active);
    }
  } catch (error) {
    state.error = error?.message || 'Could not load stream catalog.';
  } finally {
    state.loading = false;
    if (assetsTab.run?.id === run.id && !$('run-panel-assets').hidden) renderAssets();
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
      if (response.ok && data?.session && state.active?.sessionId === sessionId && !state.starting) {
        applyStreamSession(run, data.session);
      }
    } catch {}
  }, delay);
}

function applyStreamSession(run, session, { autoOpen = false } = {}) {
  const state = getStreamState(run.id);
  if (!session) return;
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

  if (session.state === 'complete' && session.savedPath) {
    state.active = null;
    state.error = '';
    const target = state.targets.find(item => item.id === session.target);
    if (target) {
      target.cached = true;
      target.cachedPath = session.savedPath;
    }
    if (watchingThis && assetsTab.run?.id === run.id) {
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
        playAssets(run.id, [saved], { at: session.cached ? 0 : resumeAt });
      }
    }
    document.dispatchEvent(new CustomEvent('orc:runs-stale'));
    if (assetsTab.run?.id === run.id && !$('run-panel-assets').hidden) renderAssets();
    return;
  }

  if (session.state === 'error' || session.state === 'stopped') {
    state.active = null;
    if (session.state === 'error') state.error = session.error || 'Stream failed.';
    if (assetPlayback(run.id)?.path === wasLivePath) stopClips({ quiet: true });
    destroyLivePlayer(run.id);
    if (assetsTab.run?.id === run.id && assetsTab.videoFullscreen && watchingThis) closeVideoFullscreen({ restoreFocus: false });
    if (assetsTab.run?.id === run.id && !$('run-panel-assets').hidden) renderAssets();
  }
}

async function startStreamTarget(run, targetId) {
  if (!run?.id || !targetId) return;
  const state = getStreamState(run.id);
  if (state.starting) return;
  state.starting = true;
  state.error = '';
  stopStreamPoll(run.id);
  if (assetPlayback(run.id)) stopClips({ quiet: true });
  destroyLivePlayer(run.id);
  const fps = state.fps || state.defaults?.fps || 30;
  try {
    const response = await fetch(`/api/runs/${encodeURIComponent(run.id)}/streams/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target: targetId, fps }),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.session) {
      throw new Error(data?.error || 'Could not start stream.');
    }
    const session = data.session;
    applyStreamSession(run, session, { autoOpen: true });
    if (assetsTab.run?.id !== run.id) return;
    if (session.state === 'starting' || session.state === 'live') {
      revealAsset(`${STREAM_PREFIX}${session.sessionId}`);
    } else if (session.savedPath) {
      revealAsset(session.savedPath);
    }
  } catch (error) {
    state.error = error?.message || 'Could not start stream.';
    if (assetsTab.run?.id === run.id && !$('run-panel-assets').hidden) renderAssets();
  } finally {
    state.starting = false;
  }
}

async function stopActiveStream(run) {
  if (!run?.id) return;
  const state = getStreamState(run.id);
  const sessionId = state.active?.sessionId || null;
  stopStreamPoll(run.id);
  if (assetPlayback(run.id)?.custom) stopClips({ quiet: true });
  destroyLivePlayer(run.id);
  state.active = null;
  if (assetsTab.picked.get(run.id)?.startsWith(STREAM_PREFIX)) {
    assetsTab.picked.delete(run.id);
  }
  if (assetsTab.videoFullscreen) closeVideoFullscreen({ restoreFocus: true });
  renderAssets();
  try {
    await fetch(`/api/runs/${encodeURIComponent(run.id)}/streams/stop`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId }),
    });
  } catch {}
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
    <button type="button" class="assets-fs-btn" data-assets-action="exit-fullscreen" aria-label="Exit full screen">${ICON_EXIT_FULLSCREEN}Exit full screen</button>
  </header>
  <div class="assets-fs-stage"></div>
  <div class="assets-fs-controls">
    <button type="button" class="diff-tool assets-toggle" data-assets-action="toggle" aria-label="Play"></button>
    <button type="button" class="diff-tool assets-frame-step" data-assets-action="frame-back" aria-label="Previous frame" title="Previous frame (,)">${ICON_FRAME_BACK}</button>
    <button type="button" class="diff-tool assets-frame-step" data-assets-action="frame-forward" aria-label="Next frame" title="Next frame (.)">${ICON_FRAME_FWD}</button>
    <span class="assets-time"></span>
    <input type="range" class="assets-scrubber" aria-label="Seek" min="0" max="0" step="0.01" value="0">
    <span class="assets-duration"></span>
    <button type="button" class="diff-tool assets-mute" data-assets-action="mute" aria-label="Mute" title="Mute (M)">${ICON_MUTE_ON}</button>
    <input type="range" class="assets-volume-slider" min="0" max="1" step="0.05" value="1" aria-label="Volume">
    <button type="button" class="diff-tool assets-speed" data-assets-action="speed" aria-label="Playback speed" title="Playback speed">1×</button>
  </div>`;

  modal.addEventListener('click', event => {
    if (event.target.matches('.assets-stage video')) {
      toggleAsset();
      return;
    }
    const action = event.target.closest('[data-assets-action]')?.dataset.assetsAction;
    if (action === 'exit-fullscreen') {
      closeVideoFullscreen({ restoreFocus: true });
      return;
    }
    if (action === 'toggle' || event.target.matches('.assets-fs-stage video')) toggleAsset();
    else if (action === 'frame-back') stepVideoFrame(-1);
    else if (action === 'frame-forward') stepVideoFrame(1);
    else if (action === 'mute') toggleMute();
    else if (action === 'speed') cyclePlaybackSpeed();
    else if (action === 'stop-stream' && assetsTab.run) stopActiveStream(assetsTab.run);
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
    if (event.target.closest('#assets-menu')) return;
    if (!modal.contains(event.target) && event.target !== document.body) return;
    if (event.key === ' ' && event.target.closest('button')) return;
    if (event.key === 'Tab') {
      const controls = [...modal.querySelectorAll('button:enabled, input:enabled')].filter(el => el.getClientRects().length);
      const index = controls.indexOf(document.activeElement);
      const next = index < 0 ? (event.shiftKey ? controls.length - 1 : 0)
        : (index + (event.shiftKey ? -1 : 1) + controls.length) % controls.length;
      event.preventDefault();
      controls[next]?.focus();
      return;
    }
    const onScrubber = event.target.matches('.assets-scrubber');
    const onVol = event.target.matches('.assets-volume-slider');
    if (event.key === 'Escape' || event.key === 'f' || event.key === 'F') {
      closeVideoFullscreen({ restoreFocus: true });
    } else if (event.key === ' ' || event.key === 'k' || event.key === 'K') {
      toggleAsset();
    } else if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && !onScrubber && !onVol) {
      const playing = assetPlayback(assetsTab.run?.id);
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

function openVideoFullscreen() {
  const run = assetsTab.run;
  const body = $('run-assets-body');
  if (!run || !body) return;
  const selected = selectedAsset(combinedAssets(run));
  if (!selected || selected.media !== 'video') return;
  const panelStage = body.querySelector('.assets-stage');
  if (!panelStage) return;

  const modal = $('assets-video-modal') || createVideoModal();
  const fsStage = modal.querySelector('.assets-fs-stage');
  const video = panelStage.querySelector('video');
  const streamCard = panelStage.querySelector('.assets-stage-stream');
  fsStage.dataset.key = panelStage.dataset.key;
  fsStage.replaceChildren(...[streamCard, video].filter(Boolean));

  assetsTab.videoFullscreen = true;
  modal.hidden = false;
  paintAssetsTime();
  modal.focus({ preventScroll: true });

  if (modal.requestFullscreen && document.fullscreenEnabled && !document.fullscreenElement) {
    modal.requestFullscreen().catch(() => {});
  }
}

function focusVideoFullscreenButton() {
  const btn = $('run-assets-body')?.querySelector('.assets-video-fullscreen');
  if (btn && !btn.hidden && !btn.disabled) btn.focus({ preventScroll: true });
}

function closeVideoFullscreen({ restoreFocus = true } = {}) {
  const modal = $('assets-video-modal');
  if (!assetsTab.videoFullscreen) return;
  assetsTab.videoFullscreen = false;
  let exiting = null;
  if (modal) {
    if (document.fullscreenElement === modal && document.exitFullscreen) {
      exiting = document.exitFullscreen().catch(() => {});
    }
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
  renderAssets();
  if (restoreFocus) {
    focusVideoFullscreenButton();
    if (exiting) {
      exiting.then(() => { if (!assetsTab.videoFullscreen) focusVideoFullscreenButton(); });
    }
    requestAnimationFrame(() => { if (!assetsTab.videoFullscreen) focusVideoFullscreenButton(); });
  }
}

document.addEventListener('fullscreenchange', () => {
  const modal = $('assets-video-modal');
  if (assetsTab.videoFullscreen && modal && document.fullscreenElement !== modal) {
    closeVideoFullscreen({ restoreFocus: true });
  }
});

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
  const run = assetsTab.run;
  if (!run) return;
  const assets = combinedAssets(run);
  const selected = selectedAsset(assets);
  if (!selected || selected.media !== 'video') return;
  const fps = currentVideoFps(run, selected);
  const playing = assetPlayback(run.id);
  if (playing?.path === selected.path) {
    stepClipFrame(deltaFrames, fps);
  } else if (!selected.isLiveStream) {
    pickAsset(selected, { paused: true, at: Math.max(0, deltaFrames / fps) });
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
  renderAssets();
}

export function hideAssetsPanel() {
  const id = assetsTab.run?.id;
  if (!id) return;
  assetsTab.run = null;
  closeVideoFullscreen({ restoreFocus: false });
  stopStreamPoll(id);
  if (assetPlayback(id)?.custom) stopClips({ quiet: true });
  destroyLivePlayer(id);
}

export function showAssetsPanel(run) {
  if (assetsTab.run?.id !== run.id) {
    hideAssetsPanel();
    $('run-assets-body').replaceChildren();
  }
  assetsTab.run = run;
  renderAssets();
  if (hasStreamCatalog(run)) {
    const state = getStreamState(run.id);
    if (!state.loaded && !state.loading) fetchStreamCatalog(run);
    else if (state.active && (state.active.state === 'starting' || state.active.state === 'live') && !state.pollTimer) {
      const delay = state.active.state === 'starting' ? STREAM_POLL_STARTING_MS : STREAM_POLL_LIVE_MS;
      scheduleStreamPoll(run, state.active.sessionId, delay);
    }
  }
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

export function openRunAsset(run, rawPath, { play = true, sourceRun = null } = {}) {
  if (!run?.id) return false;
  const existing = runAssets(run);
  const target = resolveRunAsset(run, rawPath, existing, sourceRun);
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
  if (assetsTab.run?.id !== run.id) hideAssetsPanel();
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
  if (asset.isLiveStream) {
    if (asset.streamSession?.playlistUrl || asset.streamSession?.mediaUrl) {
      ensureLivePlayer(run, asset.streamSession);
    } else {
      renderAssets();
    }
    return;
  }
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
  const run = assetsTab.run;
  const selected = selectedAsset(combinedAssets(run));
  if (!selected || !isClip(selected)) return;
  if (selected.isLiveStream && selected.streamSession?.state === 'starting') return;
  const playing = assetPlayback(run.id);
  if (playing?.path === selected.path) setClipsPaused(!playing.paused);
  else pickAsset(selected);
}

function seekAsset(seconds) {
  const run = assetsTab.run;
  const selected = selectedAsset(combinedAssets(run));
  if (!selected || !isClip(selected)) return;
  const playing = assetPlayback(run.id);
  if (playing?.path === selected.path) seekClip(seconds);
  else if (!selected.isLiveStream) pickAsset(selected, { paused: true, at: seconds });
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
window.addEventListener('orc-plugins-changed', () => {
  if (assetsTab.run && !$('run-panel-assets').hidden) renderAssets();
});

(() => {
  const view = $('run-panel-assets');
  const body = $('run-assets-body');
  view.tabIndex = -1;
  view.style.outline = 'none';
  $('run-panel-tab-assets')?.addEventListener('keydown', event => {
    if (event.key !== 'ArrowDown' || view.hidden || !assetsTab.run || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const assets = combinedAssets(assetsTab.run);
    if (!assets.length) return;
    const index = assets.indexOf(selectedAsset(assets));
    selectAssetAt(Math.min(Math.max(0, index) + 1, assets.length - 1), { focusItem: true });
    event.preventDefault();
  });
  body.addEventListener('click', event => {
    const zoom = event.target.closest('[data-zoom]');
    if (zoom) {
      const items = stagePictures(selectedAsset(combinedAssets(assetsTab.run)), assetsTab.run.id);
      if (!items.length) return;
      // The viewer hands focus back to what had it, and WKWebView leaves a
      // clicked <button> unfocused.
      zoom.focus({ preventScroll: true });
      window.postMessage({ type: 'orc-lightbox', items, i: Number(zoom.dataset.zoom) }, location.origin);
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
        pickAsset(asset);
        // WKWebView on macOS leaves <button> unfocused on pointer click.
        revealAsset(asset.path);
      }
      return;
    }
    if (event.target.matches('.assets-stage video')) {
      toggleAsset();
      return;
    }
    const action = event.target.closest('[data-assets-action]')?.dataset.assetsAction;
    if (!action) return;
    if (action === 'toggle' || event.target.matches('.assets-fs-stage video')) toggleAsset();
    else if (action === 'prev') stepAsset(-1);
    else if (action === 'next') stepAsset(1);
    else if (action === 'frame-back') stepVideoFrame(-1);
    else if (action === 'frame-forward') stepVideoFrame(1);
    else if (action === 'mute') toggleMute();
    else if (action === 'speed') cyclePlaybackSpeed(1);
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
    if (event.target.matches('.assets-filter-input')) return;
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
