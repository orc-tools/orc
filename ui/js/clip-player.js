import { mediaKind } from './chat-timeline.js';

export const PLAYBACK_RATES = [0.25, 0.5, 1, 1.5, 2];

// One player for the page, so starting a run's clips stops any others. The
// chat's clip button and the Assets tab both drive it, so they always agree
// about what is playing.
let current = null;   // { runId, owner, paths, urlFor, index, media, paused, pendingAt, failed, custom, onStop }
let lastError = null; // { runId, message }
let preferredVolume = 1;
let preferredMuted = false;
let preferredRate = 1;
const listeners = new Set();
const timeListeners = new Set();

const notify = () => listeners.forEach(fn => fn());
const notifyTime = () => timeListeners.forEach(fn => fn());
const fileName = clip => clip.split('/').pop();

function playErrorMessage(clip, error) {
  if (error?.name === 'NotAllowedError') return 'Press Play to start playback with audio.';
  const name = fileName(clip);
  const detail = typeof error?.message === 'string' ? error.message.trim() : '';
  return detail ? `Couldn't play ${name} (${detail})` : `Couldn't play ${name}`;
}

export function onClipChange(fn) {
  listeners.add(fn);
}

// The clip's clock ticking and seeks landing, kept apart from onClipChange so
// the chat does not redraw on every tick.
export function onClipTime(fn) {
  timeListeners.add(fn);
}

export function clipPreferences() {
  return { volume: preferredVolume, muted: preferredMuted, playbackRate: preferredRate };
}

export function clipPlayback(runId, owner) {
  if (!current || current.runId !== runId || (owner && current.owner !== owner)) return null;
  const { media } = current;
  const offset = current.timeline?.timeOffset || 0;
  return {
    path: current.paths[current.index], index: current.index, count: current.paths.length,
    paused: current.paused, media,
    custom: Boolean(current.custom),
    time: current.pendingAt ?? (media?.currentTime || 0) + offset,
    duration: Number.isFinite(media?.duration) ? media.duration + offset : null,
    volume: media ? (media.volume ?? preferredVolume) : preferredVolume,
    muted: media ? Boolean(media.muted) : preferredMuted,
    playbackRate: media ? (media.playbackRate ?? preferredRate) : preferredRate,
  };
}

export function clipError(runId) {
  return lastError?.runId === runId ? lastError.message : null;
}

// Plays `paths` in turn from `index`, `at` seconds in. `paused` cues the clip
// without starting it, for a seek or a step while paused.
export function playClips(runId, paths, urlFor, { index = 0, at = 0, paused = false, owner = null, playsInline = true } = {}) {
  stopClips({ quiet: true });
  lastError = null;
  current = {
    runId, owner, paths, urlFor, index: index - 1, media: null,
    paused, pendingAt: at || null, failed: [], custom: false, onStop: null,
    playsInline: Boolean(playsInline),
  };
  advance(current);
}

export function playCustomMedia(runId, path, media, { owner = null, paused = false, timeline = null, onStop = null } = {}) {
  stopClips({ quiet: true });
  lastError = null;
  const playback = {
    runId, owner, paths: [path], urlFor: null, index: 0, media,
    paused, pendingAt: null, failed: [], custom: true, timeline, onStop,
  };
  current = playback;
  applyPreferences(media);
  const live = () => current === playback && playback.media === media;
  bindMediaEvents(playback, media, live, () => {
    if (!live()) return;
    playback.paused = true;
    notify();
  }, () => {
    if (!live()) return;
    lastError = { runId: playback.runId, message: `Stream playback failed for ${fileName(path)}` };
    notify();
  });
  notify();
  if (!playback.paused) {
    applyPreferences(media);
    Promise.resolve(media.play()).catch(error => {
      if (!live() || playback.paused) return;
      playback.paused = true;
      lastError = { runId: playback.runId, message: playErrorMessage(path, error) };
      notify();
    });
  }
}

export function stopClips({ quiet = false } = {}) {
  if (!current) return;
  const stopped = current;
  current = null;
  stopped.preview?.stop();
  stopped.media?.pause();
  if (typeof stopped.onStop === 'function') {
    try { stopped.onStop(); } catch {}
  }
  if (!quiet) notify();
}

export function pauseClipsOutsideRun(owner, visibleRunId) {
  if (current && current.owner === owner && current.runId !== visibleRunId) setClipsPaused(true);
}

export function setClipsPaused(paused) {
  if (!current || current.paused === paused) return;
  const playback = current;
  playback.paused = paused;
  if (paused) {
    playback.preview?.stop();
    playback.media?.pause();
  }
  else if (playback.media) {
    lastError = null;
    applyPreferences(playback.media);
    Promise.resolve(playback.media.play()).catch(error => {
      if (current !== playback || playback.paused) return;
      playback.paused = true;
      playback.preview?.stop();
      lastError = { runId: playback.runId, message: playErrorMessage(playback.paths[playback.index], error) };
      notify();
    });
  }
  notify();
}

// A live window may start partway through the recording. Its offset is
// known only once the first fragment arrives, even for an earlier seek.
function mediaTime(playback, seconds) {
  const { media } = playback;
  const end = Number.isFinite(media.duration) ? media.duration
    : media.seekable?.length ? media.seekable.end(media.seekable.length - 1) : Infinity;
  return Math.max(0, Math.min(seconds - (playback.timeline?.timeOffset || 0), end));
}

export function seekClip(seconds) {
  if (!current?.media) return;
  current.preview?.stop();
  const { media } = current;
  if (media.readyState >= 1) media.currentTime = mediaTime(current, seconds);
  else current.pendingAt = Math.max(0, seconds);
  notifyTime();
}

export function setClipsVolume(next) {
  const clamped = Math.max(0, Math.min(1, Number(next)));
  if (!Number.isFinite(clamped)) return;
  preferredVolume = clamped;
  if (clamped > 0 && preferredMuted) preferredMuted = false;
  if (current?.media) {
    current.media.volume = preferredVolume;
    current.media.muted = preferredMuted;
  }
  notify();
}

export function setClipsMuted(next) {
  preferredMuted = Boolean(next);
  if (current?.media) current.media.muted = preferredMuted;
  notify();
}

export function setClipsPlaybackRate(rate) {
  const value = Number(rate);
  if (!Number.isFinite(value) || value <= 0) return;
  current?.preview?.stop();
  preferredRate = value;
  if (current?.media) current.media.playbackRate = preferredRate;
  notify();
}

export function frameSeconds(deltaFrames, fps) {
  return (Number(deltaFrames) || 0) / (Number.isFinite(fps) && fps > 0 ? fps : 30);
}

export function stepClipFrame(deltaFrames, fps = 30) {
  if (!current?.media) return;
  const deltaSeconds = frameSeconds(deltaFrames, fps);
  if (!current.paused) setClipsPaused(true);
  seekClip(clipPlayback(current.runId).time + deltaSeconds);
}

// A review loop belongs to the mounted player. A seek, pause or change of
// asset releases it without changing the user's speed or advancing the queue.
export function previewClipSections(media, sections, onStop) {
  const playback = current;
  if (!media || playback?.media !== media || playback.custom || !sections.length) return;
  playback.preview?.stop();
  let index = 0;
  let frame;
  function jump(previousEnd) {
    const { start, end, rate = preferredRate } = sections[index];
    playback.preview.rate = rate;
    media.playbackRate = rate;
    // Keep the decoder running across an adjacent speed change.
    if (previousEnd === start && media.currentTime >= start && media.currentTime < end) return;
    if (media.readyState >= 1) media.currentTime = start;
    else playback.pendingAt = start;
  }
  function next() {
    const previousEnd = sections[index].end;
    index = (index + 1) % sections.length;
    jump(previousEnd);
    if (media.paused && !playback.paused) {
      playback.paused = true;
      setClipsPaused(false);
    }
  }
  function tick() {
    if (!media.seeking && media.currentTime >= sections[index].end) next();
  }
  function watch() {
    tick();
    frame = requestAnimationFrame(watch);
  }
  function stop() {
    if (playback.preview?.stop !== stop) return;
    cancelAnimationFrame(frame);
    playback.preview = null;
    media.playbackRate = preferredRate;
    onStop();
  }
  playback.preview = { next, tick, stop };
  jump();
  setClipsPaused(false);
  frame = requestAnimationFrame(watch);
  return stop;
}

function applyPreferences(media) {
  media.volume = preferredVolume;
  media.muted = preferredMuted;
  media.playbackRate = current?.preview?.rate ?? preferredRate;
}

function bindMediaEvents(playback, media, live, onEnded, onError) {
  media.addEventListener('ended', () => {
    if (!live()) return;
    if (playback.preview) {
      if (media.ended) playback.preview.next();
    } else onEnded();
  });
  media.addEventListener('error', () => {
    if (live()) playback.preview?.stop();
    onError();
  });
  media.addEventListener('loadedmetadata', () => {
    if (!live()) return;
    applyPreferences(media);
    if (playback.pendingAt !== null) media.currentTime = mediaTime(playback, playback.pendingAt);
    playback.pendingAt = null;
    notify();
  });
  media.addEventListener('durationchange', () => { if (live()) notifyTime(); });
  for (const type of ['timeupdate', 'seeked']) media.addEventListener(type, () => {
    if (!live()) return;
    playback.preview?.tick();
    notifyTime();
  });
  // A pause from outside, such as a media key, shows as paused too. The
  // pause that comes with a clip's end is not one.
  media.addEventListener('pause', () => {
    if (!live() || media.ended || playback.paused || !media.paused) return;
    playback.preview?.stop();
    playback.paused = true;
    notify();
  });
  media.addEventListener('play', () => {
    if (!live() || media.paused || !playback.paused) return;
    playback.paused = false;
    notify();
  });
  media.addEventListener('volumechange', () => {
    if (!live()) return;
    if (Number.isFinite(media.volume)) preferredVolume = media.volume;
    preferredMuted = Boolean(media.muted);
    notify();
  });
  media.addEventListener('ratechange', () => {
    if (!live()) return;
    if (!playback.preview && Number.isFinite(media.playbackRate) && media.playbackRate > 0) preferredRate = media.playbackRate;
    notify();
  });
}

function mediaFor(clip, src, playsInline = true) {
  if (mediaKind(clip) !== 'video') {
    const audio = new window.Audio(src);
    audio.preload = 'auto';
    return audio;
  }
  const video = document.createElement('video');
  video.preload = 'auto';
  video.playsInline = Boolean(playsInline);
  if (video.playsInline && typeof video.setAttribute === 'function') {
    video.setAttribute('playsinline', '');
  }
  video.src = src;
  return video;
}

function advance(playback) {
  if (current !== playback) return;
  playback.index++;
  if (playback.index >= playback.paths.length) {
    if (playback.failed.length) {
      lastError = { runId: playback.runId, message: `Couldn't play ${playback.failed.map(fileName).join(', ')}` };
    }
    current = null;
    notify();
    return;
  }
  const clip = playback.paths[playback.index];
  const media = mediaFor(clip, playback.urlFor(playback.runId, clip), playback.playsInline);
  playback.media = media;
  applyPreferences(media);
  let settled = false;
  const live = () => current === playback && playback.media === media;
  const next = failed => {
    if (settled || !live()) return;
    settled = true;
    if (failed) playback.failed.push(clip);
    playback.pendingAt = null;
    advance(playback);
  };
  bindMediaEvents(playback, media, live, () => next(false), () => next(true));
  // Mount the new video element in the stage before starting playback so
  // mobile browsers see a connected element during the tap gesture.
  notify();
  // A pause before play() settles rejects it too, which is no failure.
  if (!playback.paused) {
    applyPreferences(media);
    Promise.resolve(media.play()).catch(() => { if (!playback.paused) next(true); });
  }
}
