import { notices, outcomes, playback } from './qa-playback.js';

// The QA rail can redraw freely. Only a new copy gets a new browsing context.
export function reproductionView({ rail, pane, act, announce, esc, markdown, tag, tabs, qaPost }) {
  rail.classList.add('qa-reproduction');
  const copy = document.createElement('div');
  copy.className = 'qa-view';
  tabs.qa.element = copy;
  pane.replaceChildren(pane.querySelector('.qa-tool-strip'), copy);
  const player = playback({ tabs, qaPost, esc, compare, announce });
  let frame, started, slow, timeout, loading, pending, message = '';
  let previous, data, error, branch;

  function progress(text) {
    message = text;
    const line = rail.querySelector('.qa-progress');
    if (line) line.textContent = text;
    announce(text);
  }

  function resetTimers() {
    clearTimeout(slow);
    clearTimeout(timeout);
    loading = false;
  }

  function showCopy(url) {
    if (frame?.src === url) return;
    resetTimers();
    frame = document.createElement('iframe');
    frame.className = 'qa-reproduction-page';
    frame.title = 'Local reproduction';
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms');
    frame.referrerPolicy = 'no-referrer';
    frame.src = url;
    loading = true;
    started ??= performance.now();
    const elapsed = performance.now() - started;
    slow = setTimeout(() => progress('Still restoring the test page…'), Math.max(0, 1000 - elapsed));
    timeout = setTimeout(() => {
      resetTimers();
      progress('The page didn’t confirm it was ready. Try Reset.');
      draw();
    }, 15000);
    copy.replaceChildren(frame);
  }

  window.addEventListener('message', event => {
    if (!frame || !loading || event.source !== frame.contentWindow || event.origin !== new URL(frame.src).origin
        || event.data?.type !== 'orc:reproduction-ready') return;
    const ms = Math.ceil(performance.now() - started);
    resetTimers();
    started = null;
    progress(ms > 1000 ? 'Page ready after ' + (ms / 1000).toFixed(1) + ' seconds.' : '');
    if (ms <= 1000) announce('Reproduction ready.');
    draw();
  });

  async function compare(target) {
    if (!target || pending || data.comparing) return;
    pending = 'compare';
    branch = target;
    const answer = await act({ action: 'compare-branches', branch }, 'reproduction');
    pending = null;
    draw();
    if (answer) player.open('comparison', data);
  }

  rail.addEventListener('change', event => {
    if (event.target.matches('[data-branch]')) branch = event.target.value;
  });

  rail.addEventListener('click', async event => {
    const action = event.target.closest('[data-copy]')?.dataset.copy;
    if (!action || pending) return;
    if (action === 'watch') return player.open('check', data);
    if (action === 'comparison') return player.open(action, data);
    if (action === 'compare') return compare(branch);
    if (action === 'open' || action === 'reopen' || action === 'reset') tabs.selectQa();
    if (action === 'open' && frame) {
      frame.focus();
      return;
    }
    pending = action;
    if (action === 'reset' || action === 'open') {
      resetTimers();
      started = performance.now();
      progress(action === 'reset' ? 'Restoring a fresh copy…' : 'Opening the reproduction…');
      slow = setTimeout(() => progress('Waiting for a fresh copy…'), 1000);
    }
    const answer = await act({ action }, 'reproduction');
    if (!answer || !loading) {
      resetTimers();
      started = null;
      message = '';
    }
    pending = null;
    draw();
  });

  function button(action, label, primary = false) {
    return '<button type="button" tabindex="0" class="qa-btn' + (primary ? ' primary' : '') + '" data-copy="' + action + '"'
      + (action === 'reset' ? ' aria-describedby="reset-note"' : '')
      + (pending ? ' aria-disabled="true"' : '') + '>' + label + '</button>';
  }

  function steps() {
    if (!data.trigger) return '';
    const instructions = data.instructions || [];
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
            ${data.observed ? '<div class="qa-label">What Orc saw on main</div><div class="qa-say">' + markdown(data.observed) + '</div>' : ''}
          </div>
        </li>
      </ol>`;
  }

  function comparison() {
    if (!data.active && !data.comparison) return '';
    const choices = data.branches || [];
    if (!choices.includes(branch)) {
      branch = [data.preferred, data.comparison?.sides[1].branch, choices[0]].find(name => choices.includes(name));
    }
    const watch = data.comparison || data.comparing
      ? '<button type="button" class="qa-link" data-copy="comparison">View comparison</button>' : '';
    return `<section class="qa-compare" aria-labelledby="compare-title">
      <div><h2 id="compare-title">Compare with main</h2>${watch}</div>
      ${data.active ? choices.length ? `<p>${esc(data.compare || 'Replay the same steps on a fresh copy of each branch.')}</p>
        <div class="qa-actions">
          <select data-branch aria-label="Your branch">${choices.map(name =>
            `<option${branch === name ? ' selected' : ''}>${esc(name)}</option>`).join('')}</select>
          <button type="button" class="qa-btn" data-copy="compare"${data.comparing || pending === 'compare' ? ' disabled' : ''}>
            ${data.comparing || pending === 'compare' ? 'Recording…' : 'Compare branches'}</button>
        </div>` : '<p>Make a local branch to compare it with main.</p>' : ''}
      ${data.comparisonError ? '<p class="qa-error" role="alert">' + esc(data.comparisonError) + '</p>' : ''}
      ${data.comparison?.shared && !data.comparing && !data.comparisonError
        ? `<p class="qa-note">Orc includes the recipe in PRs for <code>${esc(data.comparison.sides[1].commit.slice(0, 7))}</code>. Recordings stay local.</p>` : ''}
    </section>`;
  }

  function draw() {
    const focused = document.activeElement?.dataset.copy;
    const picking = document.activeElement?.matches('[data-branch]');
    const scrollTop = rail.querySelector('.qa-steps')?.scrollTop || 0;
    const [label, color] = data.preparing ? ['Preparing and checking main…', 'muted'] : outcomes[data.verdict] || outcomes.blocked;
    const host = data.url ? new URL(data.url).host : 'Local copies ready';
    rail.innerHTML = `<header class="qa-rail-head">
      <h1 class="has-crumb">${tag}${esc(data.title || 'Reproduce in QA')}</h1>
      <div class="qa-crumb">${data.source ? esc(data.source) + ' · ' : ''}Fictional team and content</div>
      <div class="qa-statuses">
        ${data.active ? '<div class="qa-status"><span class="qa-dot green"></span><b>Running</b><span class="qa-val mono">' + esc(host) + '</span></div>' : ''}
        <div class="qa-status" role="status"><span class="qa-dot ${color}"></span><b>${label}</b>
          <code class="qa-val mono">${data.commit ? 'main · ' + esc(data.commit.slice(0, 7)) : ''}</code>
          ${data.recording ? '<button type="button" class="qa-link" data-copy="watch">Watch run</button>' : ''}</div>
      </div>
      ${data.active ? `<div class="qa-actions">${button('open', 'Open reproduction', true)}${button('reset', 'Reset')}</div>
        <p class="qa-note" id="reset-note">${esc(data.reset)}</p>`
        : data.saved ? '<div class="qa-actions">' + button('reopen', 'Open reproduction', true) + '</div>' : ''}
      ${data.reason ? '<p class="qa-note">' + esc(data.reason) + '</p>' : ''}
      <p class="qa-progress" role="status">${esc(message)}</p>
      ${data.refillFailed ? '<p class="qa-error">Orc couldn’t prepare another copy. Finish QA and reopen to try again.</p>' : ''}
      ${data.discardFailed ? '<p class="qa-error">A used copy couldn’t be removed. Check the plugin.</p>' : ''}
      ${error ? '<p class="qa-error" role="alert">' + esc(error) + '</p>' : ''}
    </header>
    <section class="qa-steps">${steps()}${notices(data.notices, esc)}</section>
    ${comparison()}
    <footer class="qa-rail-foot">${data.finished ? '<span>QA finished. The disposable copies are closed.</span>'
      : button('finish', 'Finish QA') + '<span>' + (data.active ? 'Orc keeps the reproduction and removes the disposable copy.' : 'Close this QA session.') + '</span>'}</footer>`;
    rail.querySelector('.qa-steps').scrollTop = scrollTop;
    if (picking) rail.querySelector('[data-branch]')?.focus({ preventScroll: true });
    if (focused) (rail.querySelector('[data-copy="' + focused + '"]') || rail.querySelector('button'))?.focus({ preventScroll: true });
  }

  return (next, problem) => {
    data = next;
    error = problem;
    if (data.url && data.active) showCopy(data.url);
    else {
      if (!pending) resetTimers();
      frame = null;
      const empty = document.createElement('div');
      empty.className = 'qa-pane-empty';
      empty.textContent = data.preparing ? 'Preparing fictional data and checking the report on a separate copy…'
        : data.finished ? 'QA finished.' : data.reason || 'Open the reproduction to try the triggering action.';
      copy.replaceChildren(empty);
    }
    if (previous !== data.verdict && data.verdict) announce(outcomes[data.verdict]?.[0] || 'Blocked');
    previous = data.verdict;
    draw();
    player.update('comparison', data);
    player.update('check', data);
  };
}
