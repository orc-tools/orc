import { escapeHtml as esc } from './qa-step-text.js';

// A paired browser over HTTP may not expose randomUUID.
const requestId = () => crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
const seconds = ms => (ms / 1000).toFixed(2) + ' s';
const sideName = i => i ? 'After' : 'Before';

// The server knows the frozen pointer. Only the named action and preset go
// back, even when the reviewer presses a scaled image on a phone.
function frame(side, i, ready, result, label) {
  const name = sideName(i);
  const status = result ? side.status : ready ? 'Ready' : 'Waiting for click';
  const description = result ? side.observed : ready
    ? label + ' is under the pointer.' : 'The pointer stays where you aimed.';
  let target = '';
  if (ready && side.box) {
    const [x, y, w, h] = side.box.map(v => Number(v) * 100);
    target = `<button type="button" tabindex="0" data-op="play" class="qa-aim" aria-label="${esc(label)} on ${name}"
      style="left:${x + w / 2}%;top:${y + h / 2}%;width:${w}%;height:${h}%"></button>`;
  }
  return `<section class="qa-col" aria-label="${name}">
    <div class="qa-colhead"><b>${name}</b><code title="${esc(side.commit)}">${esc(side.commit.slice(0, 7))}</code>
      <span class="${result ? side.passed ? 'green' : 'red' : ''}">${esc(status)}</span></div>
    <div class="qa-crop"><img src="data:image/jpeg;base64,${esc(side.image)}" alt="${name} at the ${result ? 'click' : 'checkpoint'}">${target}</div>
    <p>${esc(description)}</p>
  </section>`;
}

export function takeover({ element, scenario, demo, historical, qaPost, announce, onSaved, onBack }) {
  const { label, delayLabel, delays, clickMs } = scenario;
  const root = document.createElement('section');
  root.className = 'qa-takeover';
  root.setAttribute('aria-label', scenario.title);
  element.append(root);
  let delay = scenario.delay ?? delays[0];
  let generation = 0, launchId, session, sides, result, busy, problem, preview;
  const saved = new Set();
  const post = (op, fields) => qaPost({ action: 'takeover', op, ...fields });
  const close = id => { if (id) post('close', { session: id }).catch(() => {}); };

  function dispose() {
    generation++;
    if (launchId) post('close', { launchId }).catch(() => {});
    close(session);
    session = null;
    root.remove();
  }

  function button(op, text, classes = 'qa-link', disabled = false) {
    return `<button type="button" tabindex="0" class="${classes}" data-op="${op}"${disabled ? ' disabled' : ''}>${esc(text)}</button>`;
  }

  function saveControls() {
    if (preview) return `<div class="qa-invariant"><p><b>Expected at ${seconds(clickMs)}</b> · ${esc(delayLabel)} ${seconds(delay)}</p>
      <p>${esc(scenario.expected)}</p><div class="qa-actions">
      ${button('save-test', busy ? 'Saving…' : 'Confirm save', 'qa-btn primary', busy)}
      ${button('cancel', 'Cancel', 'qa-btn', busy)}</div></div>`;
    return `<div class="qa-keep">
      ${saved.has('save-demo') ? 'Demo saved' : button('save-demo', busy ? 'Saving…' : 'Save demo', 'qa-link', busy)}
      ${saved.has('save-test') ? 'Test saved' : button('preview', 'Save test', 'qa-link', busy)}
    </div>`;
  }

  function draw(focus) {
    const ready = !busy && !result && sides;
    const playing = busy === 'play';
    const title = `<div><h2>${esc(scenario.title)}</h2><p>${demo ? 'Saved demo' : historical ? 'Historical example' : 'Fictional copies'} · Delivery is simulated.</p></div>`;
    const back = button('back', 'Back to recording');
    if (!sides) {
      root.innerHTML = `<header>${title}</header>
        ${problem ? `<p class="qa-error" role="alert">Blocked. ${esc(problem)}</p>`
          : `<p class="pending-status">${busy === 'demo' ? 'Replaying the demo…' : 'Preparing both copies…'}</p>`}
        ${back}`;
    } else {
      const state = result ? 'Clicked' : playing ? 'Playing' : 'Paused';
      const hint = result ? result.explanation : (ready ? 'Press ' + label + ' once. ' : '')
        + 'Both copies click the marked spot at ' + seconds(clickMs) + '.';
      root.innerHTML = `<header>${title}
        <div class="qa-pair-controls"><span>${esc(delayLabel)}</span>
          <div class="qa-delay" role="radiogroup" aria-label="${esc(delayLabel)}">
            ${delays.map(ms => `<label><input type="radio" tabindex="0" name="qa-delay" value="${Number(ms)}"
              ${ms === delay ? 'checked' : ''} ${ready ? '' : 'disabled'}><span>${ms / 1000} s</span></label>`).join('')}
          </div>
          <div class="qa-pair-buttons">${button('play', label, ready ? 'qa-btn primary' : 'qa-btn', !ready)}
            ${button('reset', 'Reset both', 'qa-btn' + (ready ? ' quiet' : ''), busy && !playing)}</div>
        </div></header>
        <div class="qa-cols">${sides.map((side, i) => frame(side, i, ready, result, label)).join('')}</div>
        <div class="qa-pair-time ${result ? 'clicked' : ''}">
          ${playing ? '<span class="status-spinner" aria-hidden="true"></span>' :
            '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><circle cx="8" cy="8" r="6.5"/><path d="M8 4v4l3 2"/></svg>'}
          ${state}<span class="qa-track"></span><time>${playing ? '…' : seconds(result ? clickMs : 0)}</time>
        </div>
        <footer><div><p>${esc(hint)}</p>
          ${result?.firstDifference && result.firstDifference !== hint ? '<p>' + esc(result.firstDifference) + '</p>' : ''}</div>
          ${result ? saveControls() : ''}</footer>
        ${problem ? '<p class="qa-error" role="alert">' + esc(problem) + '</p>' : ''}${back}`;
    }
    if (focus) root.querySelector(`[data-op="${focus}"]`)?.focus({ preventScroll: true });
  }

  async function run(op) {
    if (busy && !(op === 'reset' && busy === 'play')) return;
    const mine = ++generation;
    const saving = op.startsWith('save-');
    const opening = op === 'demo' || op === 'start';
    const fields = opening ? { id: scenario.id } : { session };
    if (opening || op === 'reset') {
      launchId = requestId();
      fields.launchId = launchId;
    }
    if (op === 'play') Object.assign(fields, { delay, actionId: requestId() });
    if (op === 'reset') {
      result = sides = preview = null;
      saved.clear();
    }
    problem = null;
    busy = op;
    draw(op === 'play' ? 'reset' : 'back');
    announce(saving ? 'Saving…' : op === 'play' ? 'Playing both copies.' : 'Preparing both copies.');
    try {
      const reply = await post(op, fields);
      // A reset, tab switch or close can overtake an outstanding request.
      if (mine !== generation) {
        if (reply.session && reply.session !== session) close(reply.session);
        return;
      }
      launchId = null;
      busy = null;
      const focus = root.contains(document.activeElement);
      if (saving) {
        onSaved(reply);
        saved.add(op);
        preview = false;
        draw(focus && (op === 'save-demo' && !saved.has('save-test') ? 'preview' : 'reset'));
        announce(op === 'save-demo' ? 'Demo saved.' : 'Test saved.');
        return;
      }
      session = reply.session ?? session;
      delay = reply.delay ?? delay;
      sides = reply.sides;
      result = op === 'play' || op === 'demo' ? reply : null;
      draw(focus && (result ? 'reset' : 'play'));
      if ((opening || op === 'reset') && matchMedia('(max-width: 899px)').matches) {
        root.closest('.qa-pane')?.scrollIntoView({ block: 'start' });
      }
      announce(result ? sides.map((side, i) => sideName(i) + '. ' + side.status + '. ' + side.observed).join(' ')
        + ' ' + result.explanation : 'Both copies ready. Press ' + label + ' once.');
    } catch (error) {
      if (mine !== generation) return;
      if (launchId) post('close', { launchId }).catch(() => {});
      launchId = null;
      busy = null;
      problem = error.message;
      if (!saving) {
        close(session);
        session = sides = null;
      }
      draw(root.contains(document.activeElement) && (saving ? op : 'back'));
    }
  }

  root.onchange = event => { delay = Number(event.target.value); };
  root.onclick = event => {
    const op = event.target.closest('[data-op]')?.dataset.op;
    if (!op) return;
    if (op === 'back') return onBack();
    if (op === 'preview' || op === 'cancel') {
      preview = op === 'preview';
      draw(preview ? 'save-test' : 'preview');
      if (preview) announce(scenario.expected);
      return;
    }
    run(op);
  };
  run(demo ? 'demo' : 'start');
  return dispose;
}
