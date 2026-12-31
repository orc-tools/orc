import { notices, outcomes, playback } from './qa-playback.js';

export function reproductionView({ rail, pane, act, announce, esc, markdown, tag, tabs, qaPost }) {
  rail.classList.add('qa-reproduction');
  const copy = document.createElement('div');
  copy.className = 'qa-view';
  tabs.qa.element = copy;
  pane.replaceChildren(pane.querySelector('.qa-tool-strip'), copy);
  const player = playback({ tabs, qaPost, esc, announce });
  let finishing, previous, data, error;

  rail.addEventListener('click', async event => {
    const action = event.target.closest('[data-copy]')?.dataset.copy;
    if (!action || finishing) return;
    if (action === 'watch') return player.open('check', data);
    if (action === 'comparison') return player.open(action, data);
    player.leave();
    finishing = true;
    await act({ action: 'finish' }, 'reproduction');
    finishing = false;
    draw();
  });

  function steps() {
    if (!data.trigger) return '';
    const instructions = data.instructions || [];
    const setup = instructions.map(([title, detail], i) => `
      <li class="qa-step">
        <span class="qa-num">${i + 1}</span>
        <div class="qa-body"><div class="qa-step-title">${esc(title)}</div><div class="qa-meta">${esc(detail)}</div></div>
      </li>`).join('');
    return `<h2 class="qa-steps-head">Reproduction steps</h2>
      <ol class="qa-step-list">${setup}
        <li class="qa-step now" aria-current="step">
          <span class="qa-num">${instructions.length + 1}</span>
          <div class="qa-body">
            <div class="qa-step-title">${esc(data.trigger)}</div>
            <div class="qa-label">Expected</div><div class="qa-say">${esc(data.expected)}</div>
            ${data.observed ? '<div class="qa-label">What Orc saw on main</div><div class="qa-say">' + markdown(data.observed) + '</div>' : ''}
          </div>
        </li>
      </ol>`;
  }

  function status() {
    const [label, color] = outcomes[data.verdict] || outcomes.blocked;
    return `<div class="qa-statuses">
        <div class="qa-status" role="status"><span class="qa-dot ${color}"></span><b>${label}</b>
          <code class="qa-val mono">${data.commit ? 'main · ' + esc(data.commit.slice(0, 7)) : ''}</code>
          ${data.recording ? '<button type="button" tabindex="0" class="qa-link" data-copy="watch">Watch run</button>' : ''}</div>
      </div>`;
  }

  function draw() {
    const focused = document.activeElement?.dataset.copy;
    const scrollTop = rail.querySelector('.qa-steps')?.scrollTop || 0;
    rail.innerHTML = `<header class="qa-rail-head">
      <h1 class="has-crumb">${tag}${esc(data.title || 'QA replay')}</h1>
      <div class="qa-crumb">${data.source ? esc(data.source) + ' · ' : ''}Fictional team and content</div>
      ${status()}
      ${data.reason ? '<p class="qa-note">' + esc(data.reason) + '</p>' : ''}
      ${error ? '<p class="qa-error" role="alert">' + esc(error) + '</p>' : ''}
    </header>
    <section class="qa-steps">${steps()}${notices(data.notices, esc)}</section>
    ${data.comparison ? `<section class="qa-compare" aria-labelledby="compare-title">
      <h2 id="compare-title">Compared with main</h2>
      <button type="button" tabindex="0" class="qa-link" data-copy="comparison">View comparison</button>
    </section>` : ''}
    <footer class="qa-rail-foot">${data.finished ? '<span>QA finished.</span>'
      : `<button type="button" tabindex="0" class="qa-btn" data-copy="finish"${finishing ? ' aria-disabled="true"' : ''}>Finish QA</button>
        <span>Close this QA session.</span>`}</footer>`;
    rail.querySelector('.qa-steps').scrollTop = scrollTop;
    if (focused) (rail.querySelector('[data-copy="' + focused + '"]') || rail.querySelector('button'))?.focus({ preventScroll: true });
  }

  function render(next, problem) {
    data = next;
    error = problem;
    const empty = document.createElement('div');
    empty.className = 'qa-pane-empty';
    empty.textContent = data.comparison ? 'Choose View comparison to watch both recordings.'
      : data.recording ? 'Choose Watch run to view the recording.'
      : data.reason || (data.finished ? 'QA finished.' : 'No recording is available.');
    copy.replaceChildren(empty);
    if (previous !== data.verdict && data.verdict) announce(outcomes[data.verdict]?.[0] || 'Blocked');
    previous = data.verdict;
    draw();
    player.update('comparison', data);
    player.update('check', data);
  }

  render.leave = player.leave;
  return render;
}
