import { takeover } from './qa-takeover.js';

export const outcomes = {
  reproduced: ['Reproduced', 'red'],
  'not-reproduced': ['Not reproduced', 'green'],
  blocked: ['Blocked', 'orange'],
};

export function notices(lines, esc) {
  return (lines || []).map(text => {
    const [lead, ...rest] = text.split('. ');
    return '<p class="qa-untested"><strong>' + esc(lead) + (rest.length ? '.</strong> ' + esc(rest.join('. ')) : '</strong>') + '</p>';
  }).join('');
}

function summary(sides, data) {
  if (sides.length === 1) return '';
  const [main, branch] = sides.map(side => side.verdict);
  if (main === 'blocked' || branch === 'blocked') return 'Orc couldn’t complete both checks.';
  if (main === branch) return main === 'reproduced'
    ? 'Both branches reproduced the issue.' : 'Neither branch reproduced the issue.';
  if (main === 'reproduced') return data.difference || 'Only main reproduced the issue.';
  return 'Only your branch reproduced the issue.';
}

function time(ms) {
  const seconds = Math.floor(ms / 1000);
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

// Each mark is the start of one action. Hold the faster copy until its
// partner catches up, including when seeking backwards across an action.
function timeline(element, films) {
  const tracks = films.flatMap((film, index) => film ? [{
    ...film, image: element.querySelectorAll('.qa-col')[index].querySelector('img'),
  }] : []);
  const starts = [0];
  for (let i = 1; i < tracks[0].marks.length; i++) {
    const duration = Math.max(0, ...tracks.map(({ marks }) => marks[i] - marks[i - 1]));
    starts.push(starts[i - 1] + 900 + duration);
  }
  const length = starts.at(-1) + 1800;
  const range = element.querySelector('input');
  const clock = element.querySelector('time');
  range.max = length;
  const button = element.querySelector('.qa-timeline button');
  const label = tracks.length === 2 ? ' both' : '';
  let frame, position, last;

  function seek(ms) {
    position = Math.max(0, Math.min(length, ms));
    const step = starts.filter(start => start <= position).length - 1;
    for (const track of tracks) {
      const at = Math.min(track.marks[step + 1] ?? Infinity,
        track.marks[step] + Math.max(0, position - starts[step] - 900));
      let index = track.frames.length - 1;
      while (index > 0 && track.frames[index][0] > at) index--;
      if (index === track.index) continue;
      track.index = index;
      track.image.src = 'data:image/jpeg;base64,' + track.frames[index][1];
    }
    range.value = position;
    const value = time(position) + ' / ' + time(length);
    if (clock.textContent !== value) {
      clock.textContent = value;
      range.setAttribute('aria-valuetext', time(position) + ' of ' + time(length));
    }
  }

  function pause() {
    cancelAnimationFrame(frame);
    frame = null;
    button.querySelector('span').textContent = 'Play' + label;
    button.querySelector('path').setAttribute('d', 'M3 2 14 8 3 14Z');
  }

  function tick(now) {
    seek(position + now - last);
    last = now;
    if (position === length) pause();
    else frame = requestAnimationFrame(tick);
  }

  button.onclick = () => {
    if (frame != null) return pause();
    if (position === length) seek(0);
    button.querySelector('span').textContent = 'Pause' + label;
    button.querySelector('path').setAttribute('d', 'M3 2H7V14H3ZM9 2H13V14H9Z');
    last = performance.now();
    frame = requestAnimationFrame(tick);
  };
  range.oninput = () => seek(Number(range.value));
  pause();
  seek(length);
  element.querySelector('.qa-timeline').hidden = false;
  return pause;
}

export function playback({ tabs, qaPost, esc, compare, announce, onSaved }) {
  function leave(tab = tabs.get('comparison')) {
    tab?.pause?.();
    if (!tab?.stop) return;
    tab.stop();
    tab.stop = null;
    tab.film.hidden = false;
  }

  function start(tab, scenario, demo, historical) {
    leave(tab);
    tab.returnTo = demo ? 'demo' : 'comparison';
    tab.film.hidden = true;
    tab.element.scrollTop = 0;
    tab.stop = takeover({ element: tab.element, scenario, demo, historical, qaPost, announce, onSaved,
      onBack() {
        leave(tab);
        (tab.film.querySelector('[data-takeover]') || tab.button).focus();
      },
    });
  }

  function open(id, data) {
    const element = document.createElement('section');
    element.className = 'qa-playback';
    element.setAttribute('role', 'tabpanel');
    let tab;
    tab = tabs.openCustom({ id, label: id === 'comparison' ? 'Comparison' : 'Main recording',
      element, dispose: () => leave(tab) });
    if (!tab.film) {
      tab.film = document.createElement('div');
      tab.element.append(tab.film);
      tab.leave = () => leave(tab);
    }
    leave(tab);
    tab.returnTo = 'comparison';
    tab.button.id = 'qa-tab-' + id;
    tab.element.setAttribute('aria-labelledby', tab.button.id);
    tab.button.focus();
    update(id, data);
    if (matchMedia('(max-width: 899px)').matches) tab.button.scrollIntoView({ block: 'start' });
    return tab;
  }

  function update(id, data) {
    const tab = tabs.get(id);
    if (!tab || data.preparing) return;
    const pair = id === 'comparison';
    if (!pair && !data.recording) return tabs.close(id);
    const element = tab.film;
    const result = pair ? data.comparison : { recording: data.recording,
      sides: [{ branch: 'main', commit: data.commit, verdict: data.verdict, observed: data.observed }] };
    const pending = pair && data.comparing;
    const key = JSON.stringify([pending, result?.recording?.id, result?.sides, result?.takeover,
      result?.historical, data.active, data.finished, data.comparisonError]);
    if (tab.key === key) return;
    tab.key = key;
    leave(tab);
    tab.pause = null;
    if (pending || !result || (pair && data.comparisonError && !result.takeover)) {
      element.innerHTML = `<p role="status">${pending ? 'Recording main and ' + esc(pending) + '…'
        : esc(data.comparisonError || 'The recording is unavailable.')}</p>`;
      return;
    }
    const { sides, recording } = result;
    const headline = data.comparisonError && result.takeover ? 'Last successful recording. The new comparison was blocked.'
      : result.historical ? 'Historical example' : summary(sides, data);
    element.innerHTML = `<header><div><h2>${esc(data.trigger)}</h2>
      <p>${esc(headline)}</p></div>
      <div class="qa-pair-buttons">
        ${result.takeover ? '<button type="button" class="qa-btn primary" tabindex="0" data-takeover>Take over</button>' : ''}
        ${pair && data.paired && data.active && !result.historical ? '<button type="button" class="qa-btn" tabindex="0" data-again>Compare again</button>' : ''}
      </div></header>
      <div class="qa-cols">${sides.map(side => {
        const [label, color] = outcomes[side.verdict] || outcomes.blocked;
        return `<section class="qa-col" aria-label="${esc(side.branch)} recording">
          <div class="qa-colhead"><b>${esc(side.branch)}</b><code title="${esc(side.commit)}">${esc(side.commit.slice(0, 7))}</code>
            <span class="${color}">${label}</span></div>
          ${side.reason ? '<p>' + esc(side.reason) + '</p>'
            : `<img alt="${esc(side.observed?.replaceAll('**', ''))}">`}
        </section>`;
      }).join('')}</div>
      <div class="qa-timeline" role="group" aria-label="Recording playback" hidden>
        <button type="button"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path/></svg><span></span></button>
        <input type="range" min="0" step="any" aria-label="Time in ${pair ? 'both recordings' : 'recording'}">
        <time></time>
      </div>
      <p class="qa-playback-status" role="status"></p>
      ${notices(data.notices, esc)}`;
    const take = element.querySelector('[data-takeover]');
    if (take) take.onclick = () => start(tab, result.takeover, false, result.historical);
    const again = element.querySelector('[data-again]');
    if (again) again.onclick = () => compare(sides[1].branch);
    if (headline) announce(headline);
    if (!recording) return;
    const status = element.querySelector('.qa-playback-status');
    status.textContent = 'Loading recording…';
    qaPost({ action: 'playback', ...recording }).then(({ films }) => {
      if (tab.key !== key || !element.isConnected) return;
      tab.pause = timeline(element, films);
      status.textContent = '';
    }).catch(() => {
      status.textContent = 'This recording is unavailable. Reopen QA to refresh the saved recording.';
    });
  }

  function launch(data, demo = false) {
    const tab = open('comparison', data);
    start(tab, demo ? data.savedDemo : data.comparison.takeover, demo, data.comparison?.historical);
  }

  return { open, update, launch, leave };
}
