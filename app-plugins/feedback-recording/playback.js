// Separate microphone and app-audio playback mixer for window recordings.
// Keeps the native <video> element as the transport, master volume, and mute
// control while routing extracted mic (boosted + peak-limited) and app audio
// tracks through Web Audio.

import { escapeHtml as esc } from './clock.js';

export const DEFAULT_MIX = Object.freeze({ mic: 200, app: 35 });
export const MIX_LIMITS = Object.freeze({
  mic: Object.freeze({ min: 0, max: 400 }),
  app: Object.freeze({ min: 0, max: 100 }),
});

const STORAGE_PREFIX = 'orc.feedbackRecording.mix.';
const DRIFT_SECONDS = 0.08;
const SYNC_INTERVAL_MS = 250;
const ATTACHED = new WeakMap();

const clamp = (value, { min, max }, fallback) => {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
};

const progressPct = (value, max) => `${Math.max(0, Math.min(100, (value / max) * 100)).toFixed(2)}%`;
const valueText = value => (value <= 0 ? 'Muted' : `${value}%`);

export function loadMix(sessionId) {
  if (!sessionId) return { ...DEFAULT_MIX };
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + sessionId);
    if (!raw) return { ...DEFAULT_MIX };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_MIX };
    return {
      mic: clamp(parsed.mic, MIX_LIMITS.mic, DEFAULT_MIX.mic),
      app: clamp(parsed.app, MIX_LIMITS.app, DEFAULT_MIX.app),
    };
  } catch {
    return { ...DEFAULT_MIX };
  }
}

export function saveMix(sessionId, mix) {
  if (!sessionId) return;
  try {
    localStorage.setItem(STORAGE_PREFIX + sessionId, JSON.stringify({
      mic: clamp(mix.mic, MIX_LIMITS.mic, DEFAULT_MIX.mic),
      app: clamp(mix.app, MIX_LIMITS.app, DEFAULT_MIX.app),
    }));
  } catch { /* storage unavailable or full */ }
}

export function clearMix(sessionId) {
  if (!sessionId) return;
  try {
    localStorage.removeItem(STORAGE_PREFIX + sessionId);
  } catch { /* storage unavailable */ }
}

export function audioMixHtml(sessionId, apiBase) {
  const mix = loadMix(sessionId);
  const id = esc(sessionId);
  const slider = (key, label) => {
    const limits = MIX_LIMITS[key];
    const value = mix[key];
    return `<label><span>${label}</span><input class="feedback-mix-slider" type="range" min="${limits.min}" max="${limits.max}" step="1" value="${value}" style="--progress:${progressPct(value, limits.max)}" data-feedback-mix-slider="${key}" aria-label="${label}" aria-valuetext="${valueText(value)}"><output data-feedback-mix-value="${key}">${value}%</output></label>`;
  };
  return `<div class="feedback-audio-mix" data-feedback-mix role="group" aria-label="Playback volume">
    ${slider('mic', 'Your mic')}
    ${slider('app', 'App audio')}
    <audio data-feedback-track="mic" preload="metadata" src="${apiBase}/sessions/${id}/audio-track/mic" hidden></audio>
    <audio data-feedback-track="app" preload="metadata" src="${apiBase}/sessions/${id}/audio-track/app" hidden></audio>
  </div>`;
}

const withinTrack = (track, targetTime) => (
  !Number.isFinite(track.duration) || track.duration === 0 || targetTime < track.duration - 0.05
);

const alignTrack = (track, targetTime, force = false) => {
  if (track.readyState < 1) return;
  const maxTime = Number.isFinite(track.duration) && track.duration > 0
    ? Math.max(0, track.duration - 0.01)
    : targetTime;
  const clamped = Math.max(0, Math.min(targetTime, maxTime));
  if (force || Math.abs(track.currentTime - clamped) > DRIFT_SECONDS) {
    try { track.currentTime = clamped; } catch { /* ignore out-of-range seek before metadata settles */ }
  }
};

export function attachAudioMix(root, sessionId) {
  const mixEl = root?.querySelector('[data-feedback-mix]');
  const video = root?.querySelector('video');
  const micAudio = mixEl?.querySelector('[data-feedback-track="mic"]');
  const appAudio = mixEl?.querySelector('[data-feedback-track="app"]');
  const micSlider = mixEl?.querySelector('[data-feedback-mix-slider="mic"]');
  const appSlider = mixEl?.querySelector('[data-feedback-mix-slider="app"]');
  const micOutput = mixEl?.querySelector('[data-feedback-mix-value="mic"]');
  const appOutput = mixEl?.querySelector('[data-feedback-mix-value="app"]');
  if (!mixEl || !video || !micAudio || !appAudio || !micSlider || !appSlider || !micOutput || !appOutput) {
    return null;
  }

  ATTACHED.get(video)?.destroy();

  const mix = loadMix(sessionId);
  const paintSlider = (key, value) => {
    const slider = key === 'mic' ? micSlider : appSlider;
    const output = key === 'mic' ? micOutput : appOutput;
    const max = MIX_LIMITS[key].max;
    slider.value = String(value);
    slider.style.setProperty('--progress', progressPct(value, max));
    slider.setAttribute('aria-valuetext', valueText(value));
    output.textContent = `${value}%`;
  };
  paintSlider('mic', mix.mic);
  paintSlider('app', mix.app);

  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) {
    mixEl.hidden = true;
    return null;
  }

  let ctx;
  let videoSource;
  let micSource;
  let appSource;
  let fallbackGain;
  let masterGain;
  let micGain;
  let appGain;
  let micLimiter;
  try {
    ctx = new AudioCtx();
    videoSource = ctx.createMediaElementSource(video);
    fallbackGain = ctx.createGain();
    fallbackGain.gain.value = 0;
    videoSource.connect(fallbackGain);
    fallbackGain.connect(ctx.destination);

    masterGain = ctx.createGain();
    masterGain.gain.value = video.muted ? 0 : video.volume;
    masterGain.connect(ctx.destination);

    micGain = ctx.createGain();
    micGain.gain.value = mix.mic / 100;
    // Soft peak limiter so boosted quiet speech stays clear when the voice rises.
    micLimiter = ctx.createDynamicsCompressor();
    micLimiter.threshold.value = -6;
    micLimiter.knee.value = 6;
    micLimiter.ratio.value = 12;
    micLimiter.attack.value = 0.003;
    micLimiter.release.value = 0.15;

    appGain = ctx.createGain();
    appGain.gain.value = mix.app / 100;

    micSource = ctx.createMediaElementSource(micAudio);
    micSource.connect(micGain);
    micGain.connect(micLimiter);
    micLimiter.connect(masterGain);

    appSource = ctx.createMediaElementSource(appAudio);
    appSource.connect(appGain);
    appGain.connect(masterGain);
  } catch {
    ctx?.close?.().catch(() => {});
    mixEl.hidden = true;
    return null;
  }

  micAudio.muted = false;
  micAudio.volume = 1;
  appAudio.muted = false;
  appAudio.volume = 1;

  const controller = new AbortController();
  const { signal } = controller;
  const tracks = [micAudio, appAudio];
  let syncTimer = null;
  let failed = false;
  let destroyed = false;

  const resume = () => {
    if (destroyed || ctx.state !== 'suspended') return;
    ctx.resume().catch(() => {});
  };

  const stopSyncTimer = () => {
    if (syncTimer) {
      clearInterval(syncTimer);
      syncTimer = null;
    }
  };

  const pauseTracks = () => {
    stopSyncTimer();
    for (const track of tracks) {
      if (!track.paused) track.pause();
    }
  };

  const syncTracks = (force = false) => {
    if (failed || destroyed) return;
    const t = video.currentTime;
    const shouldPlay = !video.paused && !video.ended && !video.seeking;
    for (const track of tracks) {
      if (track.playbackRate !== video.playbackRate) track.playbackRate = video.playbackRate;
      if (!withinTrack(track, t)) {
        if (!track.paused) track.pause();
        continue;
      }
      alignTrack(track, t, force);
      if (shouldPlay && track.paused) track.play().catch(() => {});
    }
  };

  const startSyncTimer = () => {
    if (syncTimer || failed || destroyed) return;
    syncTimer = setInterval(() => syncTracks(false), SYNC_INTERVAL_MS);
  };

  const fallbackToNative = () => {
    if (failed || destroyed) return;
    failed = true;
    pauseTracks();
    fallbackGain.gain.value = 1;
    masterGain.gain.value = 0;
    mixEl.hidden = true;
  };

  const onSliderInput = key => event => {
    const value = clamp(event.target.value, MIX_LIMITS[key], DEFAULT_MIX[key]);
    mix[key] = value;
    paintSlider(key, value);
    saveMix(sessionId, mix);
    if (key === 'mic') micGain.gain.value = value / 100;
    else appGain.gain.value = value / 100;
    resume();
  };

  micSlider.addEventListener('input', onSliderInput('mic'), { signal });
  appSlider.addEventListener('input', onSliderInput('app'), { signal });

  video.addEventListener('play', () => {
    resume();
    if (failed) return;
    syncTracks(true);
    startSyncTimer();
  }, { signal });
  video.addEventListener('playing', () => {
    resume();
    if (failed) return;
    syncTracks(false);
    startSyncTimer();
  }, { signal });
  video.addEventListener('pause', pauseTracks, { signal });
  video.addEventListener('ended', pauseTracks, { signal });
  video.addEventListener('emptied', pauseTracks, { signal });
  video.addEventListener('waiting', pauseTracks, { signal });
  video.addEventListener('seeking', () => {
    pauseTracks();
    syncTracks(true);
  }, { signal });
  video.addEventListener('seeked', () => syncTracks(true), { signal });
  video.addEventListener('ratechange', () => {
    for (const track of tracks) track.playbackRate = video.playbackRate;
  }, { signal });
  video.addEventListener('volumechange', () => {
    if (failed || destroyed) return;
    masterGain.gain.value = video.muted ? 0 : video.volume;
  }, { signal });

  for (const track of tracks) {
    track.addEventListener('loadedmetadata', () => {
      if (failed || destroyed) return;
      alignTrack(track, video.currentTime, true);
      if (!video.paused && !video.ended && !video.seeking && withinTrack(track, video.currentTime)) {
        track.play().catch(() => {});
      }
    }, { signal });
    track.addEventListener('canplay', () => {
      if (failed || destroyed) return;
      if (!video.paused && !video.ended && !video.seeking && withinTrack(track, video.currentTime) && track.paused) {
        alignTrack(track, video.currentTime, false);
        track.play().catch(() => {});
      }
    }, { signal });
    track.addEventListener('error', fallbackToNative, { signal });
  }

  const handle = {
    resume,
    setVisible(visible) {
      if (destroyed || failed) return;
      mixEl.hidden = !visible;
    },
    sync: (force = false) => syncTracks(force),
    getMix: () => ({ ...mix }),
    getLevels: () => ({
      mic: micGain.gain.value,
      app: appGain.gain.value,
      master: masterGain.gain.value,
      fallback: fallbackGain.gain.value,
      failed,
    }),
    destroy() {
      if (destroyed) return;
      destroyed = true;
      controller.abort();
      pauseTracks();
      if (ATTACHED.get(video) === handle) ATTACHED.delete(video);
      ctx.close?.().catch(() => {});
    },
  };

  ATTACHED.set(video, handle);
  return handle;
}
