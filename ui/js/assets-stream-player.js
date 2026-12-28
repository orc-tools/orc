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

const POLL_MS = 600;
const DEFAULT_CODECS = [
  'video/mp4; codecs="avc1.640028,mp4a.40.2"',
  'video/mp4; codecs="avc1.4d401f,mp4a.40.2"',
  'video/mp4; codecs="avc1.42E01E,mp4a.40.2"',
  'video/mp4; codecs="avc1.640028"',
  'video/mp4; codecs="avc1.42E01E"',
];

function resolveUri(uri, baseUrl) {
  if (!uri) return '';
  if (!baseUrl) return uri;
  try {
    const origin = 'http://localhost';
    const base = new URL(baseUrl, origin);
    const resolved = new URL(uri, base);
    return baseUrl.startsWith('/') && resolved.origin === origin
      ? `${resolved.pathname}${resolved.search}${resolved.hash}`
      : resolved.href;
  } catch {
    return uri;
  }
}

function unquote(raw) {
  const trimmed = String(raw || '').trim();
  if ((trimmed.startsWith('"') && trimmed.endsWith('"'))
    || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

export function parseMediaPlaylist(text, baseUrl = '') {
  const lines = String(text || '').split(/\r?\n/);
  let initUri = null;
  let pendingDuration = null;
  let ended = false;
  const segments = [];
  let totalDuration = 0;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('#EXT-X-MAP:')) {
      const match = /(?:^|,)URI=("[^"]*"|'[^']*'|[^,\s]+)/.exec(line.slice('#EXT-X-MAP:'.length));
      if (match) initUri = unquote(match[1]);
    } else if (line.startsWith('#EXTINF:')) {
      const num = parseFloat(line.slice('#EXTINF:'.length).split(',', 1)[0]);
      pendingDuration = Number.isFinite(num) && num >= 0 ? num : 0;
    } else if (line === '#EXT-X-ENDLIST') {
      ended = true;
    } else if (!line.startsWith('#')) {
      const duration = pendingDuration ?? 0;
      pendingDuration = null;
      totalDuration += duration;
      segments.push({
        uri: line,
        url: resolveUri(line, baseUrl),
        duration,
      });
    }
  }

  return {
    initUri,
    initUrl: initUri ? resolveUri(initUri, baseUrl) : null,
    segments,
    ended,
    totalDuration,
  };
}

function waitForUpdateEnd(sourceBuffer) {
  if (!sourceBuffer.updating) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const onEnd = () => { cleanup(); resolve(); };
    const onErr = () => { cleanup(); reject(new Error('SourceBuffer error')); };
    const cleanup = () => {
      sourceBuffer.removeEventListener('updateend', onEnd);
      sourceBuffer.removeEventListener('error', onErr);
    };
    sourceBuffer.addEventListener('updateend', onEnd);
    sourceBuffer.addEventListener('error', onErr);
  });
}

function pickMimeType(MediaSourceImpl, preferredCodec) {
  const candidates = preferredCodec ? [preferredCodec, ...DEFAULT_CODECS] : DEFAULT_CODECS;
  return candidates.find(mime => mime && MediaSourceImpl.isTypeSupported(mime)) || null;
}

export function attachLiveStream(video, { playlistUrl, codec = null, onUpdate = null, onError = null } = {}) {
  if (!video || !playlistUrl) {
    onError?.('Missing live stream source.');
    return { mode: 'none', destroy() {} };
  }

  const MediaSourceImpl = window.MediaSource || window.ManagedMediaSource;
  const mime = MediaSourceImpl && pickMimeType(MediaSourceImpl, codec);
  // Chromium also advertises native HLS, but can continuously refetch a rolling
  // playlist and lose playback as the host removes old segments.
  const useMse = mime && /Chrom(?:e|ium)\//.test(navigator.userAgent);
  // Safari and WKWebView play CMAF HLS natively when given the playlist URL.
  if (!useMse && video.canPlayType && video.canPlayType('application/vnd.apple.mpegurl')) {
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

  let destroyed = false;
  let pollTimer = 0;
  let controller = new AbortController();
  const mediaSource = new MediaSourceImpl();
  const objectUrl = URL.createObjectURL(mediaSource);
  let sourceBuffer = null;
  let initLoaded = false;
  const seenSegments = new Set();

  const cleanup = () => {
    if (destroyed) return;
    destroyed = true;
    if (pollTimer) clearTimeout(pollTimer);
    pollTimer = 0;
    controller.abort();
    if (mediaSource.readyState === 'open' && !sourceBuffer?.updating) {
      try { mediaSource.endOfStream(); } catch {}
    }
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(objectUrl);
  };

  async function fetchBytes(url) {
    const response = await fetch(url, { cache: 'no-store', signal: controller.signal });
    if (!response.ok) throw new Error(`Stream request failed (${response.status})`);
    return response.arrayBuffer();
  }

  async function appendBytes(bytes) {
    if (destroyed || !sourceBuffer || mediaSource.readyState !== 'open') return;
    await waitForUpdateEnd(sourceBuffer);
    if (destroyed || mediaSource.readyState !== 'open') return;
    sourceBuffer.appendBuffer(bytes);
    await waitForUpdateEnd(sourceBuffer);
  }

  async function pump() {
    if (destroyed) return;
    try {
      const response = await fetch(playlistUrl, { cache: 'no-store', signal: controller.signal });
      if (!response.ok) throw new Error(`Playlist unavailable (${response.status})`);
      const text = await response.text();
      if (destroyed) return;
      const parsed = parseMediaPlaylist(text, playlistUrl);
      onUpdate?.(parsed);
      if (parsed.initUrl && !initLoaded) {
        const initBytes = await fetchBytes(parsed.initUrl);
        await appendBytes(initBytes);
        initLoaded = true;
      }
      const inPlaylist = new Set(parsed.segments.map(segment => segment.url));
      for (const url of seenSegments) if (!inPlaylist.has(url)) seenSegments.delete(url);
      if (sourceBuffer.buffered.length && video.currentTime - sourceBuffer.buffered.start(0) > 60) {
        sourceBuffer.remove(sourceBuffer.buffered.start(0), video.currentTime - 30);
        await waitForUpdateEnd(sourceBuffer);
      }
      for (const seg of parsed.segments) {
        if (destroyed) return;
        if (seenSegments.has(seg.url)) continue;
        const bytes = await fetchBytes(seg.url);
        await appendBytes(bytes);
        seenSegments.add(seg.url);
        if (sourceBuffer.buffered.length && video.currentTime < sourceBuffer.buffered.start(0)) {
          video.currentTime = sourceBuffer.buffered.start(0);
        }
      }
      if (parsed.ended) {
        if (!destroyed && mediaSource.readyState === 'open' && !sourceBuffer?.updating) {
          try { mediaSource.endOfStream(); } catch {}
        }
        return;
      }
    } catch (error) {
      if (destroyed || error?.name === 'AbortError') return;
      onError?.(error?.message || 'Live stream interrupted.');
      return;
    }
    if (!destroyed) pollTimer = setTimeout(pump, POLL_MS);
  }

  mediaSource.addEventListener('sourceopen', () => {
    if (destroyed) return;
    try {
      sourceBuffer = mediaSource.addSourceBuffer(mime);
    } catch (error) {
      onError?.(error?.message || 'Could not initialize stream decoder.');
      cleanup();
      return;
    }
    pump();
  }, { once: true });

  video.src = objectUrl;
  return { mode: 'mse', destroy: cleanup };
}
