import { esc } from './core.js';
import { ASSET_ICONS } from './assets-state.js';
import { ICON_FRAME_BACK, ICON_FRAME_FWD, ICON_MUTE_OFF, ICON_MUTE_ON } from './assets-stream-player.js';
import { PLAYBACK_RATES } from './clip-player.js';
import { timestamp } from './video-timeline.js';
import { comparisonPlayback } from './comparison-playback.js';
import { comparisonComments } from './comparison-comments.js';

const icon = path => `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
const expand = icon('M4 9V4h5m6 0h5v5m0 6v5h-5M9 20H4v-5');
const shrink = icon('M9 4v5H4m11-5v5h5m0 6h-5v5M4 15h5v5');
const lock = 'M7 10h10q2 0 2 2v7q0 2-2 2H7q-2 0-2-2v-7q0-2 2-2M12 14v3M8 10V7a4 4 0 0 1 8 0';
const comment = icon('M5 4h14q2 0 2 2v10q0 2-2 2h-9l-6 3v-3q-1-1-1-2V6q0-2 2-2ZM8 11h8M12 7v8');

function action(button, label, image) {
  if (button.title === label) return;
  button.setAttribute('aria-label', label);
  button.title = label;
  if (image) button.innerHTML = image;
}

function controls(tracks) {
  const audio = ({ side, label }) => `<div class="cv-audio" data-side="${side}">
    <strong>${label}</strong><button type="button" class="diff-tool cv-mute"></button>
    <span class="cv-slider"><input type="range" aria-label="${label} volume" min="0" max="100"></span></div>`;
  const seek = ({ label, side }) => `<span class="cv-slider" data-side="${side}">
    <input type="range" min="0" step="1" aria-label="Seek ${label}"></span>`;
  const note = ({ label, side }) => `<button type="button" class="diff-tool cv-comment" data-side="${side}"
    aria-label="Comments on ${label}" title="Comment on the ${label} frame" aria-expanded="false">${comment}<span>Comments</span></button>`;
  return `<div class="cv-cues">
      <div class="cv-ruler" aria-hidden="true"></div>
      <div class="cv-timing">${tracks.map(seek).join('')}<div class="cv-needle"></div></div>
      ${tracks.map(track => audio(track) + note(track)).join('')}
    </div>
    <div class="cv-master">
      <div class="cv-time"><b></b><span>/</span><time></time></div>
      <div class="cv-transport">
        <button type="button" class="diff-tool cv-back">${ICON_FRAME_BACK}</button>
        <button type="button" class="diff-tool cv-play"></button>
        <button type="button" class="diff-tool cv-forward">${ICON_FRAME_FWD}</button>
      </div>
      <div class="cv-tools"><span class="cv-fps"></span><orc-select aria-label="Playback speed" size="compact">
        ${PLAYBACK_RATES.map(rate => `<option value="${rate}"${rate === 1 ? ' selected' : ''}>${rate}×</option>`).join('')}
      </orc-select></div>
    </div>`;
}

function ruler(element, duration) {
  const step = duration >= 4 ? Math.max(1, Math.round(duration / 5)) : Math.max(0.1, Math.round(duration * 2) / 10);
  const ticks = [];
  for (let i = 0; i * step < duration - step * 0.8; i++) {
    ticks.push(`<span style="left:${100 * i * step / duration}%">${+(i * step).toFixed(2)}s</span>`);
  }
  element.innerHTML = ticks.join('') + `<span style="left:100%">${+duration.toFixed(2)}s</span>`;
}

function bindVolume(track, element, signal) {
  const { video, label } = track;
  const button = element.querySelector('button');
  const level = element.querySelector('input');
  function update() {
    const muted = video.muted || !video.volume;
    action(button, (muted ? 'Unmute ' : 'Mute ') + label, muted ? ICON_MUTE_OFF : ICON_MUTE_ON);
    element.classList.toggle('cv-muted', muted);
    level.value = muted ? 0 : Math.round(100 * video.volume);
    level.parentNode.style.setProperty('--progress', level.value + '%');
  }
  button.onclick = () => {
    video.muted = !video.muted && video.volume > 0;
    if (!video.volume) video.volume = 1;
  };
  level.oninput = () => {
    video.volume = level.valueAsNumber / 100;
    video.muted = !video.volume;
  };
  video.addEventListener('volumechange', update, { signal });
  update();
}

function bindExpand(section, panel, signal) {
  const button = panel.querySelector('.cv-expand');
  const dialog = document.createElement('dialog');
  dialog.className = 'cv-expanded';
  dialog.setAttribute('aria-label', panel.getAttribute('aria-label'));
  action(button, 'Full screen', expand);
  const move = parent => parent.moveBefore ? parent.moveBefore(panel, null) : parent.append(panel);
  button.onclick = () => {
    if (dialog.open) return dialog.close();
    section.append(dialog);
    dialog.showModal();
    move(dialog);
    action(button, 'Exit full screen', shrink);
    button.focus({ preventScroll: true });
  };
  dialog.addEventListener('close', () => {
    move(section);
    dialog.remove();
    action(button, 'Full screen', expand);
    button.focus({ preventScroll: true });
  }, { signal });
  signal.addEventListener('abort', () => dialog.close());
}

export function videoComparison(runId, screen, caption, picture, signal, sessions) {
  const { tracks, name } = screen;
  const section = document.createElement('section');
  section.className = 'changes-video';
  const key = JSON.stringify(tracks.map(track => track.url));
  const session = sessions.get(key) || {};
  sessions.set(key, session);
  const figure = side => {
    const track = tracks.find(item => item.side === side);
    if (!track) return screen[side] ? picture(screen, side, false) : '';
    track.label = side === 'before' ? 'Before' : 'After';
    return `<figure data-side="${side}">
        <figcaption><strong>${track.label}</strong> ${esc(caption(screen, side))}</figcaption>
        <button type="button" class="cv-screen"><video playsinline muted preload="metadata" aria-label="${track.label} · ${esc(name)}"></video></button>
        <button type="button" class="cv-retry" hidden>${track.label} couldn’t load. Try again</button>
      </figure>`;
  };
  section.innerHTML = `<div class="cv-panel" role="group" aria-label="${esc(name)}">
    <div class="cv-head">
      <h3>${esc(name)}</h3>
      <div class="cv-tools">
        <div role="group" class="diff-tool-group" aria-label="Playback sync" ${tracks.length < 2 ? 'hidden' : ''}>
          <button type="button" class="diff-tool cv-lock" aria-label="In sync">${icon(lock + 'v3')}<span>In sync</span></button>
          <button type="button" class="diff-tool cv-unlock" aria-label="Separate">${icon(lock)}<span>Separate</span></button>
        </div>
        <button type="button" class="diff-tool cv-expand"></button>
      </div>
    </div>
    <div class="cv-workspace">
      <div class="cv-watch" tabindex="0" role="group" aria-label="Video playback. Space plays or pauses. Comma and period step through frames.">
        <div class="cv-pair">${figure('before')}${figure('after')}</div>
        ${controls(tracks)}
      </div>
      <div class="cv-comments" role="region" hidden aria-label="Comments"></div>
    </div>
    <div role="status"></div>
  </div>`;
  const panel = section.firstElementChild;
  const find = selector => panel.querySelector(selector);
  const play = find('.cv-play'), back = find('.cv-back'), forward = find('.cv-forward');
  const together = find('.cv-lock'), separate = find('.cv-unlock'), speed = find('orc-select');
  const elapsed = find('.cv-time b'), length = find('.cv-time time'), fps = find('.cv-fps');
  const timing = find('.cv-timing');
  const pair = find('.cv-pair');
  let previousTotal;
  for (const track of tracks) {
    const part = selector => find(selector + `[data-side="${track.side}"]`);
    const frame = part('figure');
    track.video = frame.querySelector('video');
    track.screen = frame.querySelector('.cv-screen');
    track.retry = frame.querySelector('.cv-retry');
    track.comment = part('.cv-comment');
    track.seek = part('.cv-timing .cv-slider').querySelector('input');
    track.audio = part('.cv-audio');
  }

  function render({ locked, selected, playing, time, duration, total, rate }) {
    const target = locked && tracks.length > 1 ? 'both videos' : selected.label;
    const disabled = !duration;
    if (previousTotal !== total) {
      ruler(find('.cv-ruler'), total);
      previousTotal = total;
    }
    if (panel.classList.contains('cv-split') === locked || !together.hasAttribute('aria-pressed')) {
      panel.classList.toggle('cv-split', !locked);
      together.setAttribute('aria-pressed', String(locked));
      separate.setAttribute('aria-pressed', String(!locked));
    }
    if (speed.value !== String(rate)) speed.value = String(rate);
    elapsed.textContent = timestamp(time);
    const end = timestamp(duration);
    if (length.textContent !== end) length.textContent = end;
    const label = selected.fps ? `${+selected.fps.toFixed(3)} fps` : '';
    if (fps.textContent !== label) fps.textContent = label;
    action(play, (playing ? 'Pause ' : 'Play ') + target + ' (Space)', playing ? ASSET_ICONS.pause : ASSET_ICONS.play);
    action(back, selected.fps ? `Previous frame, ${target} (,)` : `Step back, ${target} (,)`);
    action(forward, selected.fps ? `Next frame, ${target} (.)` : `Step forward, ${target} (.)`);
    play.disabled = selected.failed || false;
    back.disabled = forward.disabled = disabled;
    timing.style.setProperty('--position', (total ? time / total * 100 : 0) + '%');
    for (const track of tracks) {
      const { video, seek, screen, retry, comment, failed } = track;
      const position = locked ? time : track.position ?? video.currentTime;
      const limit = locked ? total : video.duration;
      const progress = total ? position / total * 100 : 0;
      seek.disabled = !limit || !!failed;
      const max = String(Math.round((total || 0) * 1000));
      if (seek.max !== max) seek.max = max;
      seek.value = Math.round(position * 1000);
      seek.setAttribute('aria-valuetext', `${timestamp(position)} of ${timestamp(limit || 0)}`);
      seek.parentNode.style.setProperty('--progress', progress + '%');
      seek.parentNode.classList.toggle('cv-active', track === selected);
      if (screen.hidden !== !!failed) {
        screen.hidden = !!failed;
        retry.hidden = !failed;
      }
      if (failed) comment.disabled = true;
      action(screen, (locked ? playing : track.running) ? `Pause ${track.label}` : `Play ${track.label}`);
    }
  }
  const player = comparisonPlayback(pair, tracks, session, render, signal);
  for (const track of tracks) {
    bindVolume(track, track.audio, signal);
    track.screen.onclick = () => player.toggle(track);
    track.seek.oninput = () => player.seek(track, track.seek.valueAsNumber / 1000);
    track.retry.onclick = () => {
      track.comment.disabled = false;
      player.retry(track);
    };
  }
  together.onclick = () => player.lock(true);
  separate.onclick = () => player.lock(false);
  play.onclick = () => player.toggle();
  back.onclick = () => player.step(-1);
  forward.onclick = () => player.step(1);
  speed.addEventListener('change', () => player.speed(Number(speed.value)), { signal });
  panel.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.target.closest('textarea, .cv-comments, orc-select, [contenteditable]')) return;
    if (event.key === ' ' && event.target.closest('button')) return;
    if (event.key === ' ') player.toggle();
    else if (event.key === ',' || event.key === '.') player.step(event.key === ',' ? -1 : 1);
    else return;
    event.preventDefault();
    event.stopPropagation();
  }, { signal });
  comparisonComments(panel, runId, name, tracks, player, session, signal);
  bindExpand(section, panel, signal);
  render(player.state());
  return section;
}
