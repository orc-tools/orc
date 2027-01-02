// Live CMAF HLS + native HLS stream playback for the Assets tab.
import { PHONE_MEDIA } from './layout-media.js';

export const ICON_FRAME_BACK = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 6v12"/><path d="m18 7-7 5 7 5z" fill="currentColor"/></svg>';
export const ICON_FRAME_FWD = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 6v12"/><path d="m6 7 7 5-7 5z" fill="currentColor"/></svg>';
export const ICON_MUTE_ON = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/></svg>';
export const ICON_MUTE_OFF = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4z"/><path d="m22 9-6 6"/><path d="m16 9 6 6"/></svg>';
export const ICON_FULLSCREEN = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>';

const COARSE_POINTER_MEDIA = '(pointer: coarse)';
const nativeFullscreenSessions = new WeakMap();

export function prefersNativeMobileVideo(video = null) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  if (document.documentElement?.classList?.contains('orc-ios-app')) return true;
  if (window.matchMedia?.(COARSE_POINTER_MEDIA)?.matches && window.matchMedia?.(PHONE_MEDIA)?.matches) return true;
  if (document.fullscreenEnabled === false) {
    if (typeof video?.webkitEnterFullscreen === 'function') return true;
    if (typeof window.HTMLVideoElement === 'function'
      && typeof window.HTMLVideoElement.prototype?.webkitEnterFullscreen === 'function') {
      return true;
    }
  }
  return false;
}

export function setVideoPlaysInline(video, inline) {
  if (!video) return;
  const allowInline = Boolean(inline);
  video.playsInline = allowInline;
  if (typeof video.setAttribute === 'function' && typeof video.removeAttribute === 'function') {
    if (allowInline) {
      video.setAttribute('playsinline', '');
      video.setAttribute('webkit-playsinline', '');
    } else {
      video.removeAttribute('playsinline');
      video.removeAttribute('webkit-playsinline');
    }
  }
}

function isLandscapeVideo(video) {
  return Boolean(video && video.videoWidth > 0 && video.videoHeight > 0 && video.videoWidth > video.videoHeight);
}

function lockLandscapeIfWidescreen(video) {
  if (!isLandscapeVideo(video)) return false;
  const orientation = typeof screen !== 'undefined' ? screen.orientation : null;
  if (typeof orientation?.lock !== 'function') return false;
  try {
    Promise.resolve(orientation.lock('landscape')).catch(() => {});
    return true;
  } catch {
    return false;
  }
}

function unlockScreenOrientation() {
  const orientation = typeof screen !== 'undefined' ? screen.orientation : null;
  if (typeof orientation?.unlock !== 'function') return;
  try {
    orientation.unlock();
  } catch {}
}

export function exitNativeVideoFullscreen(video) {
  if (!video) return;
  const session = nativeFullscreenSessions.get(video);
  if (typeof document !== 'undefined' && document.fullscreenElement === video && typeof document.exitFullscreen === 'function') {
    try { Promise.resolve(document.exitFullscreen()).catch(() => {}); } catch {}
  } else if (video.webkitDisplayingFullscreen && typeof video.webkitExitFullscreen === 'function') {
    try { video.webkitExitFullscreen(); } catch {}
  }
  session?.cleanup({ notifyExit: false });
}

// Hands a mobile video to the OS native full-screen player: WebKit's native
// AVPlayerViewController on iOS (via webkitEnterFullscreen or non-inline play
// before metadata arrives), and native video fullscreen + landscape lock for
// widescreen clips on Android.
export function enterNativeVideoFullscreen(video, { onExit = null, onFallback = null, autoPlay = false } = {}) {
  if (!video) {
    onFallback?.();
    return false;
  }
  nativeFullscreenSessions.get(video)?.cleanup({ notifyExit: false });

  if (typeof video.webkitEnterFullscreen === 'function') {
    let finished = false;
    const cleanup = ({ notifyExit = true } = {}) => {
      if (finished) return;
      finished = true;
      nativeFullscreenSessions.delete(video);
      video.removeEventListener?.('webkitendfullscreen', handleEnd);
      video.removeEventListener?.('error', handleError);
      setVideoPlaysInline(video, true);
      if (notifyExit) onExit?.();
    };
    const handleEnd = () => cleanup({ notifyExit: true });
    const handleError = () => cleanup({ notifyExit: false });
    video.addEventListener?.('webkitendfullscreen', handleEnd);
    video.addEventListener?.('error', handleError);
    nativeFullscreenSessions.set(video, { cleanup });

    setVideoPlaysInline(video, false);
    if (autoPlay && video.paused) {
      try { Promise.resolve(video.play?.()).catch(() => {}); } catch {}
    }
    if (video.readyState >= 1 && video.webkitSupportsFullscreen !== false) {
      try {
        video.webkitEnterFullscreen();
        return true;
      } catch {
        if (video.paused) {
          cleanup({ notifyExit: false });
          onFallback?.();
          return false;
        }
        return true;
      }
    }
    return true;
  }

  if (typeof video.requestFullscreen === 'function') {
    const prevControls = Boolean(video.controls);
    let lockedOrientation = false;
    let entered = false;
    let finished = false;

    const applyOrientation = () => {
      if (!finished && !lockedOrientation && typeof document !== 'undefined' && document.fullscreenElement === video) {
        lockedOrientation = lockLandscapeIfWidescreen(video);
      }
    };
    const cleanup = ({ notifyExit = true } = {}) => {
      if (finished) return;
      finished = true;
      nativeFullscreenSessions.delete(video);
      if (typeof document !== 'undefined') document.removeEventListener('fullscreenchange', handleFullscreenChange);
      video.removeEventListener?.('loadedmetadata', applyOrientation);
      video.controls = prevControls;
      if (lockedOrientation) {
        lockedOrientation = false;
        unlockScreenOrientation();
      }
      if (notifyExit) onExit?.();
    };
    const handleFullscreenChange = () => {
      if (document.fullscreenElement === video) {
        entered = true;
        applyOrientation();
      } else if (entered) {
        cleanup({ notifyExit: true });
      }
    };

    video.controls = true;
    if (typeof document !== 'undefined') document.addEventListener('fullscreenchange', handleFullscreenChange);
    video.addEventListener?.('loadedmetadata', applyOrientation);
    nativeFullscreenSessions.set(video, { cleanup });

    if (autoPlay && video.paused) {
      try { Promise.resolve(video.play?.()).catch(() => {}); } catch {}
    }
    try {
      Promise.resolve(video.requestFullscreen()).then(() => {
        if (finished) return;
        entered = true;
        applyOrientation();
      }, () => {
        cleanup({ notifyExit: false });
        onFallback?.();
      });
      return true;
    } catch {
      cleanup({ notifyExit: false });
      onFallback?.();
      return false;
    }
  }

  onFallback?.();
  return false;
}

export function targetMatchesFilter(target, query, category) {
  if (category !== 'all' && target.category !== category) return false;
  if (!query) return true;
  const hay = `${target.id} ${target.title} ${target.kindLabel || ''} ${target.category} ${(target.tags || []).join(' ')}`.toLowerCase();
  return hay.includes(query);
}

const DEFAULT_CODECS = [
  'video/mp4; codecs="avc1.640028,mp4a.40.2"',
  'video/mp4; codecs="avc1.4d401f,mp4a.40.2"',
  'video/mp4; codecs="avc1.42E01E,mp4a.40.2"',
  'video/mp4; codecs="avc1.640028"',
  'video/mp4; codecs="avc1.42E01E"',
];

function pickMimeType(MediaSourceImpl, preferredCodec) {
  const candidates = preferredCodec ? [preferredCodec, ...DEFAULT_CODECS] : DEFAULT_CODECS;
  return candidates.find(mime => mime && MediaSourceImpl.isTypeSupported(mime)) || null;
}

function usesNativeHls(video, mime) {
  // Chromium advertises native HLS but can lose playback as a live window rolls.
  if (mime && /Chrom(?:e|ium)\//.test(navigator.userAgent)) return false;
  return Boolean(video.canPlayType?.('application/vnd.apple.mpegurl'));
}

const loadHls = () => import('../vendor/orc-hls.min.js');

// Overlap the module load with capture startup. The browser shares the import
// with attachLiveStream, which owns playback and reports any load failure.
export function preloadLiveStream(video = document.createElement('video')) {
  const source = window.MediaSource || window.ManagedMediaSource;
  const mime = source && pickMimeType(source);
  if (mime && !usesNativeHls(video, mime)) loadHls().catch(() => {});
}

export function attachLiveStream(video, { playlistUrl, codec = null, onUpdate = null, onError = null } = {}) {
  if (!video || !playlistUrl) {
    onError?.('Missing live stream source.');
    return { mode: 'none', destroy() {} };
  }

  const MediaSourceImpl = window.MediaSource || window.ManagedMediaSource;
  const mime = MediaSourceImpl && pickMimeType(MediaSourceImpl, codec);
  // Safari and WKWebView play CMAF HLS natively when given the playlist URL.
  if (usesNativeHls(video, mime)) {
    let destroyed = false;
    const onMediaError = () => {
      if (!destroyed) onError?.('Live stream playback failed.');
    };
    video.addEventListener('error', onMediaError);
    video.src = playlistUrl;
    return {
      mode: 'native-hls',
      destroy() {
        destroyed = true;
        video.removeEventListener('error', onMediaError);
        video.pause();
        video.removeAttribute('src');
        video.load();
      },
    };
  }

  if (!MediaSourceImpl) {
    onError?.("Live video streaming isn't supported in this browser.");
    return { mode: 'unsupported', destroy() {} };
  }
  if (!mime) {
    onError?.("This browser can't decode the live H.264/AAC stream.");
    return { mode: 'unsupported', destroy() {} };
  }

  // Callers play synchronously, while they still have the user's gesture.
  // Give hls.js this same source so attaching it won't abort that play().
  const mediaSource = new MediaSourceImpl();
  const objectUrl = URL.createObjectURL(mediaSource);
  video.src = objectUrl;
  const controller = { mode: 'mse', timeOffset: 0, destroy };
  let hls = null;
  let destroyed = false;

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    video.pause();
    if (hls) {
      hls.destroy();
    } else {
      // Switched away before the module took ownership of the object URL.
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(objectUrl);
    }
  }

  function fail() {
    if (destroyed) return;
    destroy();
    onError?.('Live stream playback failed.');
  }

  loadHls().then(({ default: Hls }) => {
    if (destroyed) return;
    hls = new Hls({
      enableWorker: false,
      startPosition: 0, // Play a growing recording from the start, not the live edge.
      backBufferLength: 30,
    });
    // Orc returns 404 while a live file isn't ready. Retry it and dropped
    // connections (XHR status 0) with the same limits as server errors.
    const { manifestLoadPolicy, playlistLoadPolicy, fragLoadPolicy } = hls.config;
    for (const policy of [manifestLoadPolicy, playlistLoadPolicy, fragLoadPolicy]) {
      policy.default.errorRetry.shouldRetry = (config, count, timeout, response, retry) =>
        retry || (count < config.maxNumRetry && (response?.code === 404 || response?.code === 0));
    }
    // hls.js puts the first available segment at zero. Keep the original
    // CMAF clock for seeks and the handoff to the complete recording.
    hls.once(Hls.Events.INIT_PTS_FOUND, (_, { initPTS, timescale }) => {
      controller.timeOffset = Math.max(0, initPTS / timescale);
    });
    hls.on(Hls.Events.LEVEL_UPDATED, (_, { details }) => {
      onUpdate?.({ totalDuration: details.edge + controller.timeOffset, ended: !details.live });
    });
    hls.on(Hls.Events.ERROR, (_, { fatal }) => {
      if (fatal) fail(); // Leave recoverable errors to hls.js's retry policy.
    });
    hls.attachMedia({ media: video, mediaSource });
    hls.loadSource(playlistUrl);
  }).catch(fail);

  return controller;
}
