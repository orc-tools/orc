// Live CMAF HLS + native HLS stream playback for the Assets tab.

export const ICON_MUTE_ON = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/></svg>';
export const ICON_MUTE_OFF = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4z"/><path d="m22 9-6 6"/><path d="m16 9 6 6"/></svg>';
export const ICON_FULLSCREEN = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>';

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

  // Safari and WKWebView play CMAF HLS natively when given the playlist URL.
  if (video.canPlayType && video.canPlayType('application/vnd.apple.mpegurl')) {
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

  const MediaSourceImpl = window.MediaSource || window.ManagedMediaSource;
  if (!MediaSourceImpl) {
    onError?.("Live video streaming isn't supported in this browser.");
    return { mode: 'unsupported', destroy() {} };
  }
  const mime = pickMimeType(MediaSourceImpl, codec);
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
      for (const seg of parsed.segments) {
        if (destroyed) return;
        if (seenSegments.has(seg.url)) continue;
        const bytes = await fetchBytes(seg.url);
        await appendBytes(bytes);
        seenSegments.add(seg.url);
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
