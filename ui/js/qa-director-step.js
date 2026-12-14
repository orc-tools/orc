import { esc, formatTime, mediaUrl } from './qa-director-player.js';

const paths = {
  play: 'M6 4 20 12 6 20Z', pause: 'M8 5V19M16 5V19', replay: 'M4 5v6h6M4 11a8 8 0 1 1 2 7',
  expand: 'M4 9V4h5m6 0h5v5m0 6v5h-5M9 20H4v-5', down: 'm6 9 6 6 6-6',
  save: 'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4', more: 'M4 12h1m6 0h1m6 0h1',
  warning: 'M10.7 4.4c.6-1 2-1 2.6 0L22 19c.4.8-.2 1.5-1.1 1.5H3.1c-.9 0-1.5-.7-1.1-1.5zM12 9v4m0 3.5v.2',
};
export function icon(name, size = 15) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="${name === 'more' ? 3 : 1.8}" fill="${name === 'play' ? 'currentColor' : 'none'}" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
}

const actionNames = { goto: 'Open page', click: 'Click', api: 'Request', control: 'Control', 'manual-click': 'Click', 'manual-type': 'Type', 'manual-press': 'Press', 'manual-scroll': 'Scroll', 'manual-goto': 'Open page' };

function logRows(rows, replay) {
  return rows.map(row => {
    const ms = Number(row.offsetMs) || 0;
    const time = replay
      ? `<button type="button" class="qa-link mono" data-seek="${ms}" aria-label="Play from ${formatTime(ms)}">${formatTime(ms)}</button>`
      : `<span class="mono">${formatTime(ms)}</span>`;
    const label = actionNames[row.kind] || row.level || row.method || row.kind;
    const text = row.detail ?? row.text ?? `${row.status || 'Failed'} ${row.url}`;
    return `<li>${time}<span>${esc(label)}</span><span${row.kind === 'goto' ? ' class="mono"' : ''}>${esc(text)}</span></li>`;
  }).join('');
}

export function stepPlayer(element, runId, command, begin) {
  const $ = selector => element.querySelector(selector);
  const source = file => esc(mediaUrl(runId, file));
  let key, clip, guide, tab, activityKey;

  function details() {
    const actions = clip?.actions || guide.live?.recentActions || [];
    const issues = [...(clip?.consoleErrors || guide.live?.consoleErrors || []), ...(clip?.networkErrors || guide.live?.networkErrors || [])];
    const id = JSON.stringify([tab, actions, issues]);
    if (activityKey === id) return;
    activityKey = id;
    const tabs = [['actions', 'Actions', actions.length], ['issues', 'Console &amp; network', issues.length]];
    if (clip?.before && clip.thumb) tabs.push(['compare', 'Before / After', 0]);
    $('.qag-tabs').innerHTML = tabs.map(([id, label, count]) =>
      `<button type="button" data-log="${id}" aria-pressed="${tab === id}">${label}${count ? ` <span class="mono">${count}</span>` : ''}</button>`).join('');
    if (tab === 'compare') {
      $('.qag-log').innerHTML = ['Before', 'After'].map((label, index) =>
        `<li><span>${label}</span><img alt="${label} this step" src="${source(index ? clip.thumb : clip.before)}"></li>`).join('');
      return;
    }
    const rows = tab === 'issues' ? issues : actions;
    $('.qag-log').innerHTML = logRows(rows, Boolean(clip)) ||
      `<li>${tab === 'issues' ? 'No console or network issues.' : 'Waiting for the first action…'}</li>`;
  }

  function openLog(id) {
    tab = id;
    details();
    $(`[data-log="${id}"]`)?.focus();
  }

  function frame() {
    const img = $('.qag-live-frame');
    if (!img || element.hidden || (!img.complete && img.hasAttribute('src'))) return;
    img.src = mediaUrl(runId, 'live-frame.jpg') + '?t=' + Date.now();
  }

  function transport() {
    const video = $('video');
    const seek = $('input[type="range"]');
    const duration = () => Number.isFinite(video.duration) ? video.duration : clip.durationMs / 1000;
    const updateTime = () => {
      seek.max = duration();
      seek.value = video.currentTime;
      seek.style.setProperty('--played', (100 * video.currentTime / (duration() || 1)) + '%');
      $('.qag-clock').textContent = formatTime(video.currentTime * 1000) + ' / ' + formatTime(duration() * 1000);
    };
    const play = $('[data-player="play"]');
    function label() {
      const paused = video.paused || video.ended;
      play.innerHTML = paused ? icon('replay') + 'Replay step' : icon('pause') + 'Pause';
    }
    video.onloadedmetadata = updateTime;
    video.ontimeupdate = updateTime;
    video.onpause = video.onplay = video.onended = label;
    video.onerror = () => { $('.qag-hold').textContent = 'Clip unavailable. Try downloading the MP4.'; };
    video.oncanplay = () => {
      video.oncanplay = null;
      if (video.paused && !video.played.length) video.currentTime = Math.max(0, duration() - .05);
    };
    seek.oninput = () => { video.oncanplay = null; video.currentTime = Number(seek.value); };
    $('[data-speed]').onchange = event => { video.playbackRate = Number(event.target.value); };
    video.src = mediaUrl(runId, clip.video);
    updateTime();
    label();
  }

  function show(step, total, session, recording, current) {
    guide = session;
    clip = recording;
    const phase = clip ? 'clip' : guide.state;
    const next = [step.id, phase, clip?.video, current, guide.live?.paused].join(':');
    if (next !== key) {
      const video = $('video');
      if (video) {
        video.oncanplay = video.onloadedmetadata = video.ontimeupdate = video.onpause = video.onplay = video.onended = video.onerror = null;
        video.pause();
      }
      key = next;
      tab = 'actions';
      activityKey = null;
      const number = step.number;
      const paused = guide.live?.paused;
      const running = phase === 'recording';
      const options = current ? `<details class="qag-menu"><summary aria-label="More options for this clip">${icon('more',18)}</summary>
        <div><button data-player="retry">Run step again</button><button data-player="stop">Stop Auto-QA</button></div></details>` : '';
      const controls = clip
        ? `<a class="qa-link" download="step-${number}.mp4" href="${source(clip.video)}">${icon('save')}Download MP4</a>${options}`
        : `${running ? `<button class="qa-btn" data-player="${paused ? 'resume' : 'pause'}">${icon(paused ? 'play' : 'pause')}${paused ? 'Resume' : 'Pause and take over'}</button>` : ''}
           <button class="qa-btn" data-player="stop">Stop</button>`;
      const live = running || phase === 'ready';
      const status = phase === 'error' ? guide.error : phase === 'encoding' ? 'Saving the clip…' : 'Opening the live browser…';
      const media = clip ? `<video playsinline muted preload="auto" poster="${source(clip.thumb)}" aria-label="Step ${number} recording"></video>`
        : live ? `<img class="qag-live-frame" alt="Live view of step ${number}" ${paused ? 'data-paused' : ''}>`
          : `<p role="status">${esc(status)}</p>`;
      element.innerHTML = `<div class="qag-player">
        <header><h2>${esc(step.title)}</h2><span>Step ${number} of ${total}</span><div class="qag-controls">${controls}</div></header>
        <section class="qag-stage"><div class="qag-picture">${media}</div>
        ${clip ? `<div class="qag-transport">
          <input type="range" step=".01" min="0" aria-label="Step ${number} recording position">
          <button class="qa-link" data-player="play"></button><span class="mono qag-clock"></span>
          <span class="qag-hold" role="status">${current ? 'Waiting for your verdict' : 'Recorded step'}</span>
          <select aria-label="Playback speed" data-speed>${[.5,1,1.5,2].map(speed => `<option value="${speed}" ${speed === 1 ? 'selected' : ''}>${speed}×</option>`).join('')}</select>
          <button class="qa-nav" aria-label="Full screen" data-player="expand">${icon('expand',18)}</button></div>`
          : live ? `<div class="qag-livebar"><span class="qag-live">${paused ? 'Paused' : 'Live'}</span><span class="mono qag-clock"></span><span class="qag-current"></span>
            <span class="qa-quiet">${paused ? 'Click the picture to take over.' : 'Orc will pause after this step.'}</span></div>
            ${paused ? `<form class="qag-take"><input aria-label="Text to type in the live browser" placeholder="Type into the focused field"><button class="qa-btn">Type</button>
              <button type="button" class="qa-btn" data-player="enter">Enter</button></form>` : ''}` : ''}
        </section>
        <nav class="qag-tabs" aria-label="Step details"></nav><ol class="qag-log"></ol>
      </div>`;
      if (clip) transport();
      if (live) {
        $('.qag-live-frame').onerror = () => {
          if (key === next) $('.qag-current').textContent = 'Waiting for a live picture…';
        };
      }
      if (phase === 'ready') {
        const token = guide.token;
        $('.qag-live-frame').onload = () => requestAnimationFrame(() => requestAnimationFrame(() => {
          if (guide.token === token && key === next && element.isConnected && !element.hidden && !document.hidden) begin(token);
        }));
      }
    }
    if (!clip && $('.qag-clock')) {
      frame();
      $('.qag-clock').textContent = formatTime(guide.live?.elapsedMs);
      const action = guide.live?.recentActions?.at(-1);
      $('.qag-current').textContent = guide.live?.movingTo ? 'Moving to ' + guide.live.movingTo
        : action ? (actionNames[action.kind] || action.kind) + ' ' + action.detail : 'Starting step…';
    }
    details();
  }

  async function playFrom(time) {
    const video = $('video');
    video.oncanplay = null;
    if (time != null) video.currentTime = time;
    try { await video.play(); }
    catch { if ($('video') === video) $('.qag-hold').textContent = 'Playback unavailable. Try downloading the MP4.'; }
  }

  element.onclick = event => {
    const target = event.target.closest('button, video, img[data-paused]');
    if (!target) return;
    if (target.dataset.log) return openLog(target.dataset.log);
    if (target.dataset.seek) return playFrom(Number(target.dataset.seek) / 1000);
    if (target.matches('img[data-paused]')) {
      const r = target.getBoundingClientRect();
      return command('click', { xNorm: (event.clientX - r.left) / r.width, yNorm: (event.clientY - r.top) / r.height });
    }
    const action = target.dataset.player;
    const video = $('video');
    if (action === 'play' || target === video) {
      if (!video.paused) return video.pause();
      return playFrom(action === 'play' || video.ended || video.currentTime >= video.duration - .1 ? 0 : null);
    }
    if (action === 'expand') {
      if (document.fullscreenElement) return document.exitFullscreen();
      if ($('.qag-stage').requestFullscreen) return $('.qag-stage').requestFullscreen();
      return video.webkitEnterFullscreen?.();
    }
    if (action === 'enter') return command('press', { key: 'Enter' });
    if (action) command(action);
  };
  element.onsubmit = event => {
    event.preventDefault();
    const input = event.target.querySelector('input');
    if (input.value) command('type', { text: input.value });
    input.value = '';
  };
  element.onwheel = event => {
    if (event.target.matches('img[data-paused]')) {
      event.preventDefault();
      command('scroll', { deltaY: event.deltaY });
    }
  };
  return { show, openLog, pause: () => $('video')?.pause() };
}
