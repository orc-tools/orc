import { notices, outcomes, playback } from './qa-playback.js';

export function reproductionView({ rail, pane, act, announce, esc, markdown, tag, tabs, qaPost, onSaved }) {
  rail.classList.add('qa-reproduction');
  const copy = document.createElement('div');
  copy.className = 'qa-view';
  tabs.qa.element = copy;
  pane.replaceChildren(pane.querySelector('.qa-tool-strip'), copy);
  const player = playback({ tabs, qaPost, esc, compare, announce, onSaved });
  let pending, message = '';
  let previous, data, error, branch;
  let candidate, checking, testResult = '';

  function progress(text) {
    message = text;
    const line = rail.querySelector('.qa-progress');
    if (line) line.textContent = text;
    announce(text);
  }

  async function compare(target) {
    if (!target || pending || data.comparing || !data.paired) return;
    player.leave();
    progress('');
    pending = 'compare';
    branch = target;
    const answer = await act({ action: 'compare-branches', branch }, 'reproduction');
    pending = null;
    draw();
    if (answer) player.open('comparison', data);
  }

  rail.addEventListener('change', event => {
    if (event.target.matches('[data-branch]')) branch = event.target.value;
    if (event.target.matches('[data-candidate]')) {
      candidate = event.target.value;
      testResult = '';
      rail.querySelector('.qa-test-result').textContent = '';
    }
  });

  async function runTest() {
    if (checking || !data.candidates?.includes(candidate)) return;
    const request = { branch: candidate };
    checking = request;
    testResult = 'Running the saved test…';
    draw();
    try {
      const result = await qaPost({ action: 'takeover', op: 'test', branch: candidate });
      if (checking !== request) return;
      testResult = (result.passed ? 'Passed' : 'Failed') + ' · ' + result.commit.slice(0, 7) + '. ' + result.observed;
    } catch (failure) {
      if (checking !== request) return;
      testResult = 'Blocked. ' + failure.message;
    }
    checking = null;
    draw();
    announce(testResult);
  }

  function exportTest() {
    const file = new Blob([JSON.stringify(data.savedTest, null, 2) + '\n'], { type: 'application/json' });
    const link = document.createElement('a');
    link.download = 'qa-test.json';
    link.href = URL.createObjectURL(file);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }

  rail.addEventListener('click', async event => {
    const action = event.target.closest('[data-copy]')?.dataset.copy;
    if (!action || pending) return;
    if (action === 'watch') return player.open('check', data);
    if (action === 'comparison') {
      progress('');
      return player.open(action, data);
    }
    if (action === 'compare') return compare(branch);
    if (action === 'demo') return player.launch(data, true);
    if (action === 'test') return runTest();
    if (action === 'export-test') return exportTest();
    if (action !== 'finish') return;
    player.leave();
    pending = action;
    await act({ action }, 'reproduction');
    pending = null;
    draw();
  });

  function button(action, label, primary = false) {
    return '<button type="button" tabindex="0" class="qa-btn' + (primary ? ' primary' : '') + '" data-copy="' + action + '"'
      + (pending ? ' aria-disabled="true"' : '') + '>' + label + '</button>';
  }

  function steps() {
    if (!data.trigger) return '';
    const instructions = data.instructions || [];
    const observation = data.paired ? data.comparison?.sides[0]?.observed : data.observed;
    const source = data.comparison?.historical ? 'Before' : 'main';
    const setup = instructions.map(([title, detail], i) => `
      <li class="qa-step ${data.active ? 'done' : ''}">
        <span class="qa-num">${data.active ? '<svg aria-label="Ready" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7"><path d="m3 8 3.5 3.5L13 4"/></svg>' : i + 1}</span>
        <div class="qa-body"><div class="qa-step-title">${esc(title)}</div><div class="qa-meta">${esc(detail)}</div></div>
      </li>`).join('');
    return `<h2 class="qa-steps-head">Reproduction steps</h2>
      <ol class="qa-step-list">${setup}
        <li class="qa-step now" aria-current="step">
          <span class="qa-num">${instructions.length + 1}</span>
          <div class="qa-body">
            <div class="qa-step-title">${esc(data.trigger)}</div>
            <div class="qa-label">Expected</div><div class="qa-say">${esc(data.expected)}</div>
            ${observation ? '<div class="qa-label">What Orc saw on ' + source + '</div><div class="qa-say">' + markdown(observation) + '</div>' : ''}
          </div>
        </li>
      </ol>`;
  }

  function comparison() {
    if (!(data.paired && data.active) && !data.comparison) return '';
    const choices = data.branches || [];
    if (!choices.includes(branch)) {
      branch = [data.preferred, data.comparison?.sides[1].branch, choices[0]].find(name => choices.includes(name));
    }
    const watch = data.comparison || data.comparing
      ? '<button type="button" tabindex="0" class="qa-link" data-copy="comparison">View comparison</button>' : '';
    return `<section class="qa-compare" aria-labelledby="compare-title">
      <div><h2 id="compare-title">${data.comparison?.historical ? 'Historical example' : 'Compare with main'}</h2>${watch}</div>
      ${data.paired && data.active ? choices.length ? `<p>${esc(data.compare || 'Replay the same steps on a fresh copy of each branch.')}</p>
        <div class="qa-actions">
          <select data-branch aria-label="Your branch">${choices.map(name =>
            `<option${branch === name ? ' selected' : ''}>${esc(name)}</option>`).join('')}</select>
          <button type="button" tabindex="0" class="qa-btn" data-copy="compare"${data.comparing || pending === 'compare' ? ' disabled' : ''}>
            ${data.comparing || pending === 'compare' ? 'Recording…' : 'Compare branches'}</button>
        </div>` : '<p>Make a local branch to compare it with main.</p>' : ''}
      ${data.comparisonError ? '<p class="qa-error" role="alert">' + esc(data.comparisonError) + '</p>' : ''}
    </section>`;
  }

  function savedActions() {
    const { savedDemo, savedTest, candidates = [] } = data;
    if (!savedDemo && !savedTest) return '';
    if (savedTest && !customElements.get('orc-select')) {
      const designSystem = '/vendor/orc-ds.min.js';
      import(designSystem);
    }
    if (!candidates.includes(candidate)) {
      candidate = candidates.includes('main') ? 'main' : candidates[0];
      checking = null;
      testResult = '';
    }
    return `<section class="qa-compare qa-saved" aria-label="Saved locally">
      ${savedDemo ? `<div>${button('demo', 'Replay saved demo')}<span>${esc(savedDemo.delayLabel)} ${savedDemo.delay / 1000} s</span></div>` : ''}
      ${savedTest ? `<div><h2>Saved test · ${savedTest.delay / 1000} s</h2>
          <button type="button" tabindex="0" class="qa-link" data-copy="export-test">Export JSON</button></div>
        ${candidate ? `<div><orc-select data-candidate aria-label="Test branch"${checking ? ' disabled' : ''}>
          ${candidates.map(name => `<option value="${esc(name)}"${candidate === name ? ' selected' : ''}>${esc(name)}</option>`).join('')}
          </orc-select><button type="button" tabindex="0" class="qa-btn" data-copy="test"${checking ? ' aria-disabled="true"' : ''}>Run test</button></div>`
          : '<p>No local branches are available.</p>'}
        <p class="qa-test-result" role="status">${esc(testResult)}</p>` : ''}
    </section>`;
  }

  function copyControls() {
    if (data.paired) return '';
    const [label, color] = data.preparing ? ['Preparing and checking main…', 'muted'] : outcomes[data.verdict] || outcomes.blocked;
    return `<div class="qa-statuses">
        <div class="qa-status" role="status"><span class="qa-dot ${color}"></span><b>${label}</b>
          <code class="qa-val mono">${data.commit ? 'main · ' + esc(data.commit.slice(0, 7)) : ''}</code>
          ${data.recording ? '<button type="button" tabindex="0" class="qa-link" data-copy="watch">Watch run</button>' : ''}</div>
      </div>`;
  }

  function draw() {
    const focused = document.activeElement?.dataset.copy;
    const picking = document.activeElement?.matches('[data-branch]') ? '[data-branch]'
      : document.activeElement?.matches('[data-candidate]') ? '[data-candidate]' : null;
    const scrollTop = rail.querySelector('.qa-steps')?.scrollTop || 0;
    rail.classList.toggle('qa-paired', Boolean(data.paired));
    rail.innerHTML = `<header class="qa-rail-head">
      <h1 class="has-crumb">${tag}${esc(data.title || 'QA replay')}</h1>
      <div class="qa-crumb">${data.source ? esc(data.source) + ' · ' : ''}${data.paired ? 'Fictional copies · Simulated delivery' : 'Fictional team and content'}</div>
      ${copyControls()}
      ${data.reason ? '<p class="qa-note">' + esc(data.reason) + '</p>' : ''}
      <p class="qa-progress" role="status">${esc(message)}</p>
      ${error ? '<p class="qa-error" role="alert">' + esc(error) + '</p>' : ''}
    </header>
    <section class="qa-steps">${steps()}${notices(data.notices, esc)}${savedActions()}</section>
    ${comparison()}
    <footer class="qa-rail-foot">${data.finished ? '<span>QA finished. The disposable copies are closed.</span>'
      : button('finish', 'Finish QA') + '<span>' + (data.paired ? 'Orc closes both copies and keeps saved demos and tests.'
        : 'Close this QA session.') + '</span>'}</footer>`;
    rail.querySelector('.qa-steps').scrollTop = scrollTop;
    if (picking) rail.querySelector(picking)?.focus({ preventScroll: true });
    if (focused) (rail.querySelector('[data-copy="' + focused + '"]') || rail.querySelector('button'))?.focus({ preventScroll: true });
  }

  function render(next, problem) {
    if (JSON.stringify(data?.savedTest) !== JSON.stringify(next.savedTest)) {
      checking = null;
      testResult = '';
    }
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

  render.launch = id => {
    if (!id || id !== data.comparison?.takeover?.id || id !== data.comparison.recording?.id) {
      player.leave();
      tabs.selectQa();
      progress(data.active && data.branches?.length
        ? 'This comparison is no longer available. Compare branches again to make a fresh recording.'
        : 'This comparison is no longer available.');
      rail.querySelector('[data-copy="compare"], [data-copy="comparison"]')?.focus();
      return;
    }
    progress('');
    player.launch(data);
  };
  render.leave = () => {
    player.leave();
    if (checking) {
      checking = null;
      testResult = '';
    }
  };
  return render;
}
