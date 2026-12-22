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
  return {
    path: current.paths[current.index], index: current.index, count: current.paths.length,
    paused: current.paused, media,
    custom: Boolean(current.custom),
    time: current.pendingAt ?? (media?.currentTime || 0),
    duration: Number.isFinite(media?.duration) ? media.duration : null,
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

export function playCustomMedia(runId, path, media, { owner = null, paused = false, onStop = null } = {}) {
  stopClips({ quiet: true });
  lastError = null;
  const playback = {
    runId, owner, paths: [path], urlFor: null, index: 0, media,
    paused, pendingAt: null, failed: [], custom: true, onStop,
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
  if (paused) playback.media?.pause();
  else if (playback.media) {
    lastError = null;
    applyPreferences(playback.media);
    Promise.resolve(playback.media.play()).catch(error => {
      if (current !== playback || playback.paused) return;
      playback.paused = true;
      lastError = { runId: playback.runId, message: playErrorMessage(playback.paths[playback.index], error) };
      notify();
    });
  }
  notify();
}

function maxSeekable(media) {
  if (Number.isFinite(media.duration)) return media.duration;
  if (media.seekable?.length) return media.seekable.end(media.seekable.length - 1);
  return Infinity;
}

export function seekClip(seconds) {
  if (!current?.media) return;
  const { media } = current;
  const end = maxSeekable(media);
  const at = Math.max(0, Math.min(seconds, end));
  // Before its metadata a clip can't seek; it starts there once it can.
  if (media.readyState >= 1) media.currentTime = at;
  else current.pendingAt = at;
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
  preferredRate = value;
  if (current?.media) current.media.playbackRate = preferredRate;
  notify();
}

export function stepClipFrame(deltaFrames, fps = 30) {
  if (!current?.media) return;
  const safeFps = Number.isFinite(fps) && fps > 0 ? fps : 30;
  const deltaSeconds = (Number(deltaFrames) || 0) / safeFps;
  if (!current.paused) setClipsPaused(true);
  const baseTime = current.pendingAt ?? (current.media.currentTime || 0);
  seekClip(baseTime + deltaSeconds);
}

function applyPreferences(media) {
  media.volume = preferredVolume;
  media.muted = preferredMuted;
  media.playbackRate = preferredRate;
}

function bindMediaEvents(playback, media, live, onEnded, onError) {
  media.addEventListener('ended', onEnded);
  media.addEventListener('error', onError);
  media.addEventListener('loadedmetadata', () => {
    if (!live()) return;
    applyPreferences(media);
    if (playback.pendingAt !== null) media.currentTime = playback.pendingAt;
    playback.pendingAt = null;
    notify();
  });
  media.addEventListener('durationchange', () => { if (live()) notifyTime(); });
  for (const type of ['timeupdate', 'seeked']) media.addEventListener(type, () => { if (live()) notifyTime(); });
  // A pause from outside, such as a media key, shows as paused too. The
  // pause that comes with a clip's end is not one.
  media.addEventListener('pause', () => {
    if (!live() || media.ended || playback.paused) return;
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
    if (Number.isFinite(media.playbackRate) && media.playbackRate > 0) preferredRate = media.playbackRate;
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
