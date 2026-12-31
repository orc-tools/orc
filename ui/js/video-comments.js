import { ASSET_ICONS, clockTime } from './assets-state.js';
import {
  ICON_FRAME_BACK, ICON_FRAME_FWD, ICON_MUTE_ON, ICON_MUTE_OFF, ICON_FULLSCREEN,
  enterNativeVideoFullscreen, exitNativeVideoFullscreen,
} from './assets-stream-player.js';
import { headerEnd, sourceRate } from './video-rate.js';
import { timestamp } from './video-timeline.js';

// WebKit hides its scrubber until the first play. Keep one visible even on
// the first frame, and pause at the spot where the user starts typing.
export function frameComments(video, signal, frames, save) {
  const panel = document.createElement('section');
  panel.className = 'frame-comments';
  panel.setAttribute('aria-label', 'Frame comments');
  panel.innerHTML = `
    <div class="frame-position">
      <orc-icon-button label="Play">${ASSET_ICONS.play}</orc-icon-button>
      <orc-icon-button label="Step back (comma)">${ICON_FRAME_BACK}</orc-icon-button>
      <time></time>
      <orc-icon-button label="Step forward (period)">${ICON_FRAME_FWD}</orc-icon-button>
      <div class="frame-track">
        <input type="range" aria-label="Seek" min="0" step="0.001" value="0">
        <div aria-hidden="true"></div>
      </div>
      <time></time>
      <orc-icon-button label="Mute">${ICON_MUTE_ON}</orc-icon-button>
      <orc-icon-button label="Full screen">${ICON_FULLSCREEN}</orc-icon-button>
    </div>
    <div class="frame-entry">
      <input type="text" aria-label="Comment on this frame" placeholder="Comment on this frame…" autocomplete="off">
      <orc-button size="compact" variant="primary" disabled>Add</orc-button>
    </div>
    <div class="frame-list" aria-live="polite"></div>`;
  const dialog = video.closest('dialog');
  const [play, back, next, mute, full] = panel.querySelectorAll('orc-icon-button');
  const [time, duration] = panel.querySelectorAll('time');
  const seek = panel.querySelector('input[type=range]');
  const ticks = seek.nextElementSibling;
  const input = panel.querySelector('.frame-entry input');
  const add = panel.querySelector('orc-button');
  const list = panel.querySelector('.frame-list');
  let editing, at, fps;

  function sync() {
    panel.hidden = !Number.isFinite(video.duration) || !video.duration || Boolean(video.error);
    if (panel.hidden) { video.controls = true; return; }
    if (document.fullscreenElement !== video && !video.webkitDisplayingFullscreen) video.controls = false;
    if (Number(seek.max) !== video.duration) {
      seek.max = video.duration;
      duration.textContent = clockTime(video.duration);
      render();
    }
    seek.value = video.currentTime;
    time.textContent = timestamp(at ?? video.currentTime);
    seek.setAttribute('aria-valuetext', `${time.textContent} of ${duration.textContent}`);
    back.disabled = video.currentTime <= 0;
    next.disabled = video.currentTime >= video.duration;
    if (play.getAttribute('label') !== (video.paused ? 'Play' : 'Pause')) {
      play.setAttribute('label', video.paused ? 'Play' : 'Pause');
      play.innerHTML = video.paused ? ASSET_ICONS.play : ASSET_ICONS.pause;
    }
    add.disabled = !input.value.trim() || input.value.trim() === editing?.text;
    add.textContent = editing ? 'Save' : 'Add';
  }

  function finish() {
    const text = input.value.trim();
    const changed = text && text !== editing?.text;
    if (changed) {
      if (editing) editing.text = text;
      else frames.push({ time: at, stamp: timestamp(at), text });
      frames.sort((a, b) => a.time - b.time);
      save(frames);
    }
    input.value = '';
    at = editing = null;
    if (changed) render();
    sync();
  }

  function render() {
    list.replaceChildren();
    ticks.replaceChildren();
    for (const frame of frames) {
      const tick = document.createElement('i');
      tick.style.left = `${100 * frame.time / video.duration}%`;
      ticks.append(tick);
      const row = document.createElement('div');
      row.innerHTML = `<button type="button"><time></time><span></span></button><button type="button">Remove</button>`;
      const [jump, remove] = row.children;
      jump.querySelector('time').textContent = frame.stamp;
      jump.querySelector('span').textContent = frame.text;
      jump.title = 'Go to this frame and edit the comment';
      jump.onclick = () => {
        finish();
        video.pause();
        editing = frame;
        video.currentTime = at = frame.time;
        input.value = frame.text;
        sync();
        input.focus();
      };
      remove.setAttribute('aria-label', `Remove comment at ${frame.stamp}`);
      remove.onclick = () => {
        if (editing === frame) { input.value = ''; finish(); }
        frames.splice(frames.indexOf(frame), 1);
        save(frames);
        row.remove();
        tick.remove();
        input.focus();
      };
      list.append(row);
    }
  }

  input.onfocus = () => video.pause();
  input.oninput = () => {
    video.pause();
    at ??= video.currentTime;
    sync();
  };
  input.onkeydown = event => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    finish();
  };
  add.onclick = () => { finish(); seek.focus(); };
  function toggle() {
    if (video.paused) video.play().catch(() => { video.controls = true; });
    else video.pause();
  }
  play.onclick = toggle;
  video.addEventListener('click', () => { if (!video.controls) toggle(); }, { signal });
  function updateSound() {
    mute.setAttribute('label', video.muted ? 'Unmute' : 'Mute');
    mute.innerHTML = video.muted ? ICON_MUTE_OFF : ICON_MUTE_ON;
  }
  mute.onclick = () => { video.muted = !video.muted; };
  video.addEventListener('volumechange', updateSound, { signal });
  updateSound();
  full.hidden = !video.webkitEnterFullscreen && !document.fullscreenEnabled;
  full.onclick = () => enterNativeVideoFullscreen(video);
  seek.oninput = () => {
    video.pause();
    video.currentTime = seek.valueAsNumber;
  };
  const src = video.src;
  fetch(src, { headers: { Range: `bytes=0-${headerEnd}` }, signal })
    .then(response => sourceRate(response, src, signal)).then(rate => {
      if (rate > 0 && rate <= 1000) fps = rate;
    }).catch(() => {}); // Unknown frame rates still allow small time steps.
  function step(direction) {
    video.pause();
    video.currentTime = Math.max(0, Math.min(video.duration, video.currentTime + direction / (fps || 60)));
  }
  back.onclick = () => step(-1);
  next.onclick = () => step(1);
  dialog.addEventListener('keydown', event => {
    if (panel.hidden || event.target === input || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === ' ' && event.target === seek) toggle();
    else if (event.key === ',' || event.key === '.') step(event.key === ',' ? -1 : 1);
    else if (event.target === seek && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) step(event.key === 'ArrowLeft' ? -1 : 1);
    else return;
    event.preventDefault();
  }, { signal });
  for (const type of ['loadeddata', 'durationchange', 'timeupdate', 'pause', 'error']) video.addEventListener(type, sync, { signal });
  video.addEventListener('play', finish, { signal });
  video.addEventListener('seeking', () => {
    if (at != null && timestamp(video.currentTime) !== timestamp(at)) finish();
    sync();
  }, { signal });
  signal.addEventListener('abort', () => {
    finish();
    exitNativeVideoFullscreen(video);
    video.controls = true;
    panel.remove();
  }, { once: true });
  sync();
  dialog.append(panel);
}
