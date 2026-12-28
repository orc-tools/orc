import { clockTime } from './assets-state.js';

export function timestamp(seconds) {
  const ms = Math.round(seconds * 1000);
  return clockTime(ms / 1000) + '.' + String(ms % 1000).padStart(3, '0');
}

export const sectionLabel = ({ start, end }) => timestamp(start) + ' – ' + timestamp(end);
export const sameSection = (a, b) => a?.start === b?.start && a?.end === b?.end;
const round = t => Math.round(t * 1000) / 1000;

// Seek a single muted decoder in sequence. The user's player never moves and
// even a long take costs at most twelve thumbnails.
function filmstrip(canvas, url, duration, onReady) {
  const probe = document.createElement('video');
  const ctx = canvas.getContext('2d');
  const count = Math.min(12, Math.max(4, Math.round(canvas.clientWidth / 85)));
  canvas.width = count * 160;
  canvas.height = 90;
  let index = 0;
  function dispose() {
    probe.onloadedmetadata = probe.onseeked = probe.onerror = null;
    probe.removeAttribute('src');
    probe.load();
  }
  function sample() {
    probe.currentTime = (index + 0.5) * duration / count;
  }
  probe.onloadedmetadata = sample;
  probe.onerror = dispose;
  probe.onseeked = () => {
    if (!probe.videoWidth || !probe.videoHeight) return dispose();
    const scale = Math.min(probe.videoWidth / 160, probe.videoHeight / 90);
    const w = 160 * scale, h = 90 * scale;
    ctx.drawImage(probe, (probe.videoWidth - w) / 2, (probe.videoHeight - h) / 2, w, h, index * 160, 0, 160, 90);
    if (++index === count) {
      onReady(count);
      dispose();
    }
    else sample();
  };
  probe.preload = 'metadata';
  probe.muted = probe.playsInline = true;
  probe.src = url;
  return dispose;
}

export function setupTimeline(root, { pause, seek, positionNow, change, replay, frameStep, thumbnailsReady }) {
  root.innerHTML = `
    <div class="video-ruler" aria-hidden="true"></div>
    <div class="video-track">
      <canvas aria-hidden="true"></canvas>
      <div class="video-selection" hidden>
        <button type="button" role="slider" data-bound="start" aria-label="Selection start"></button>
        <button type="button" role="slider" data-bound="end" aria-label="Selection end"></button>
      </div>
      <div class="video-playhead"></div>
    </div>
    <div class="video-bands"></div>
    <div class="video-marks">
      <span class="video-hint">Drag to select</span>
      <button type="button" class="assets-fs-btn" data-mark="start" aria-label="Mark in" title="Set start (I)">In <kbd>I</kbd></button>
      <button type="button" class="assets-fs-btn" data-mark="end" aria-label="Mark out" title="Set end (O)">Out <kbd>O</kbd></button>
      <button type="button" class="assets-fs-btn video-loop" aria-pressed="false" title="Loop selection (L)">Loop selection</button>
      <button type="button" class="assets-fs-btn video-clear">Clear</button>
    </div>`;
  const track = root.querySelector('.video-track');
  const canvas = track.querySelector('canvas');
  const ruler = root.querySelector('.video-ruler');
  const region = root.querySelector('.video-selection');
  const bands = root.querySelector('.video-bands');
  const clear = root.querySelector('.video-clear');
  const hint = root.querySelector('.video-hint');
  const loop = root.querySelector('.video-loop');
  let selection, duration, time, drag, dispose, tiles;
  const fraction = t => 100 * t / duration + '%';
  const bounded = t => round(Math.max(0, Math.min(duration, t)));

  function sync(position) {
    time = bounded(position);
    track.style.setProperty('--position', fraction(time));
    for (const button of bands.querySelectorAll('button')) {
      button.setAttribute('aria-current', String(time >= button.dataset.start && time < button.dataset.end));
    }
  }

  function select(next) {
    selection = next;
    region.hidden = clear.hidden = !next;
    loop.disabled = !next;
    hint.textContent = next ? sectionLabel(next) : 'Drag to select';
    if (!next) return;
    region.style.left = fraction(next.start);
    region.style.right = fraction(duration - next.end);
    for (const handle of region.querySelectorAll('button')) {
      const side = handle.dataset.bound;
      handle.setAttribute('aria-valuemin', side === 'start' ? 0 : round(next.start + 0.001));
      handle.setAttribute('aria-valuemax', side === 'end' ? duration : round(next.end - 0.001));
      handle.setAttribute('aria-valuenow', next[side]);
      handle.setAttribute('aria-valuetext', timestamp(next[side]));
    }
  }

  function mark(side) {
    sync(positionNow() ?? time);
    const { start = 0, end = duration } = selection || {};
    if (side === 'start' && time < duration) change({ start: time, end: time < end ? end : duration });
    if (side === 'end' && time > 0) change({ start: time > start ? start : 0, end: time });
  }

  function trim(side, value) {
    const step = Math.min(frameStep(), selection.end - selection.start);
    const limit = side === 'start' ? Math.min(value, selection.end - step) : Math.max(value, selection.start + step);
    const at = bounded(limit);
    change({ ...selection, [side]: at });
    seek(at);
  }
  for (const button of root.querySelectorAll('[data-mark]')) button.onclick = () => mark(button.dataset.mark);
  clear.onclick = () => change(null);

  function position(event) {
    const rect = track.getBoundingClientRect();
    return bounded((event.clientX - rect.left) * duration / rect.width);
  }
  track.onpointerdown = event => {
    if (event.button !== 0 || drag) return;
    event.preventDefault();
    pause();
    const side = event.target.dataset.bound;
    const at = position(event);
    drag = { id: event.pointerId, at, x: event.clientX, side, initial: selection?.[side] };
    track.setPointerCapture(event.pointerId);
    seek(side ? selection[side] : at);
  };
  track.onpointermove = event => {
    if (drag?.id !== event.pointerId) return;
    const at = position(event);
    if (drag.side) trim(drag.side, drag.initial + at - drag.at);
    else if (Math.abs(event.clientX - drag.x) >= 3 && at !== drag.at) {
      change({ start: Math.min(drag.at, at), end: Math.max(drag.at, at) });
      seek(at);
    }
  };
  track.onlostpointercapture = track.onpointercancel = track.onpointerup = () => { drag = null; };

  function key(event) {
    const side = event.target.dataset?.bound;
    if (side && selection) {
      const step = event.shiftKey ? 1 : frameStep();
      const value = selection[side];
      const to = { ArrowLeft: value - step, ArrowDown: value - step, ArrowRight: value + step,
        ArrowUp: value + step, Home: 0, End: duration }[event.key];
      if (Number.isFinite(to)) {
        pause();
        trim(side, to);
        return true;
      }
    }
    switch (event.key.toLowerCase()) {
      case 'i': mark('start'); return true;
      case 'o': mark('end'); return true;
      case 'l': loop.click(); return true;
      default: return false;
    }
  }

  function notes(sections) {
    bands.replaceChildren();
    const lanes = [];
    for (const entry of sections) {
      let lane = lanes.find(row => row.until <= entry.start);
      if (!lane) {
        lane = document.createElement('div');
        bands.append(lane);
        lanes.push(lane);
      }
      lane.until = entry.end;
      const button = document.createElement('button');
      button.type = 'button';
      button.style.left = fraction(entry.start);
      button.style.width = fraction(entry.end - entry.start);
      button.dataset.start = entry.start;
      button.dataset.end = entry.end;
      button.textContent = entry.text;
      button.title = sectionLabel(entry) + ' · ' + entry.text;
      button.setAttribute('aria-label', 'Replay note at ' + button.title);
      button.onclick = () => replay(entry);
      lane.append(button);
    }
    sync(time);
  }

  return {
    select, sync, notes, key, loop,
    thumbnail(at, target) {
      if (!tiles) return;
      const i = Math.min(tiles - 1, Math.floor(at / duration * tiles));
      target.getContext('2d').drawImage(canvas, i * 160, 0, 160, 90, 0, 0, target.width, target.height);
    },
    open(url, length, position) {
      duration = round(length);
      root.hidden = false;
      sync(position);
      const steps = Math.max(2, Math.min(6, Math.floor(track.clientWidth / 84)));
      ruler.replaceChildren();
      for (let i = 0; i <= steps; i++) {
        const label = document.createElement('span');
        const t = i * duration / steps;
        label.textContent = duration < steps ? timestamp(t) : clockTime(Math.round(t));
        label.style.left = fraction(t);
        ruler.append(label);
      }
      tiles = 0;
      dispose = filmstrip(canvas, url, duration, count => {
        tiles = count;
        thumbnailsReady();
      });
    },
    close() {
      dispose?.();
      dispose = drag = null;
      root.hidden = true;
      bands.replaceChildren();
    },
  };
}
