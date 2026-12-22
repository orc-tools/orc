// Shared by the plugin page and the floating badge: how a recording's times read.

// 154.2 → "02:34"; an hour or more → "1:02:34".
export function clock(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = String(total % 60).padStart(2, '0');
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${String(minutes).padStart(2, '0')}:${rest}`;
}

// Seconds since an ISO time, never negative.
export function since(iso, now = Date.now()) {
  const at = Date.parse(iso || '');
  return Number.isFinite(at) ? Math.max(0, (now - at) / 1000) : 0;
}

// Active recording seconds excluding paused intervals.
export function activeSeconds(session, now = Date.now()) {
  if (!session) return 0;
  const elapsed = session.elapsedSeconds;
  const hasElapsed = typeof elapsed === 'number' && Number.isFinite(elapsed);
  if (hasElapsed && (session.state === 'paused' || session.pausedAt || session.endedAt)) {
    return Math.max(0, elapsed);
  }
  const paused = Number.isFinite(Number(session.pausedSeconds)) ? Number(session.pausedSeconds) : 0;
  const started = Date.parse(session.startedAt || '');
  if (session.endedAt && Number.isFinite(started)) {
    return Math.max(0, (Date.parse(session.endedAt) - started) / 1000 - paused);
  }
  return Number.isFinite(started) ? Math.max(0, (now - started) / 1000 - paused) : 0;
}

// Decimal GB label (floor at 0.1 GB so free space never rounds up past a threshold).
export function formatGB(bytes) {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value < 0) return '0 GB';
  const tenths = Math.floor(value / 100_000_000);
  if (tenths === 0) return value === 0 ? '0 GB' : '0.1 GB';
  const gb = tenths / 10;
  return `${Number.isInteger(gb) ? gb.toFixed(0) : gb.toFixed(1)} GB`;
}

// The sources a session records, as the badge and the list say them.
export function sourcesLabel(sources = {}) {
  const parts = [];
  if (sources.video) parts.push('Video');
  if (sources.appAudio) parts.push(sources.video ? 'app audio' : 'App audio');
  if (sources.mic) parts.push(parts.length ? 'mic' : 'Mic');
  if (parts.length === 1) return `${parts[0]} only`;
  return parts.join(' + ') || 'Nothing';
}

export function speakerDisplayName(speaker, speakers = {}, lineLabel = '') {
  if (!speaker || speaker === 'you') return 'You';
  if (speaker === 'computer') return 'Computer';
  if (speaker === 'unclear') return 'Unclear';
  if (speakers && speakers[speaker]?.label) return speakers[speaker].label;
  if (lineLabel) return lineLabel;
  const match = /^speaker-(\d+)$/.exec(String(speaker));
  return match ? `Speaker ${match[1]}` : String(speaker);
}

export function recordingTitle(item) {
  const title = typeof item?.title === 'string' ? item.title.trim() : '';
  return title || item?.app || item?.windowTitle || 'Recording';
}

export function escapeHtml(text) {
  return String(text ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}
