// The console under a project's page: the wizard that builds it, the strip you
// watch while it builds, and the box that changes it afterwards. Each is
// {node, update, focus}, and the screen shows one at a time.
import { esc } from '/js/core.js';
import { ncAgents } from '/js/launch-options.js';
import { createStandaloneSelection, launchSetup } from '/js/launch-selection.js';
import { ensureLaunchControls } from '/js/secondary-screens.js';
import { icon } from './library.js';

// The agents a page can be built with (project_pages.py's AGENTS).
const BUILDERS = ['claude', 'codex'];
const drawing = (body, box = '0 0 24 24') => `<svg viewBox="${box}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const ROCKET = drawing('<path d="M14.5 4.5c2-1.4 4.3-1.7 6-1.5.2 1.7-.1 4-1.5 6-1.5 2.2-4.3 4.5-7.2 6.2l-3-3c1.7-2.9 3.5-6.2 5.7-7.7Z"/><path d="m9 9.5-3.7.6L3 13l4 .7M14.5 15l-.6 3.7L11 21l-.7-4"/><path d="M5.5 16.5c-1.2.9-1.7 2.8-1.8 3.8 1 0 2.9-.6 3.8-1.8"/><circle cx="15.3" cy="8.7" r="1.3"/>');
const DRAWN = {
  run: drawing('<path d="M4 5h16v14H4zM9.5 5v14M15 5v14M6 9h1.5M6 12h1.5M11.5 9h1.5M17 9h1.5M17 12h1.5M17 15h1.5"/>'),
  ship: ROCKET,
  show: drawing('<path d="M3.5 5h17v14h-17zM3.5 15l4.5-4.5 4 4 3-3 5.5 5"/><circle cx="15.5" cy="8.7" r="1.3"/>'),
  find: drawing('<path d="M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6ZM9 4v14M15 6v14"/>'),
  // Four small pages, one for each look.
  own: null,
  calm: drawing('<path d="M8 11h20M8 21h48M8 27h48M8 33h30" stroke-width="1.2"/>', '0 0 64 44'),
  bold: drawing('<path d="M8 8h28v28H8zM42 8h14v12H42zM42 26h14v10H42z" fill="currentColor" stroke="none"/>', '0 0 64 44'),
  playful: drawing('<circle cx="17" cy="16" r="8" fill="currentColor" stroke="none"/><path d="m31 11 16-3 3 14-16 3ZM8 35c5-7 10 5 15-1s10 5 15-1 10 4 18-1" stroke-width="2.2"/>', '0 0 64 44'),
};
const PLACEHOLDER = { wizard: 'Anything it must have? Say it here, or leave it to Orc.', editor: 'Change anything: add a chart, move the sprint up, make it calmer…' };

const lower = text => text[0].toLowerCase() + text.slice(1);

function element(tag, className, html) {
  const node = document.createElement(tag);
  node.className = className;
  node.innerHTML = html;
  return node;
}

// Orc's own model picker, for the one model that builds this page. Returns
// what is picked, which before the picker has loaded is what it starts on.
function mountPicker(slot, chosen) {
  let picked = chosen;
  Promise.all([createStandaloneSelection(chosen), ensureLaunchControls()]).then(([selection]) => {
    slot.innerHTML = `<orc-model-picker floating aria-label="Model that builds the page"><div slot="foot"><orc-effort-slider orc></orc-effort-slider></div></orc-model-picker>`;
    const picker = slot.firstElementChild, slider = picker.querySelector('orc-effort-slider');
    const draw = () => {
      const state = { ...selection.snapshot(), hidden: ncAgents().filter(agent => !BUILDERS.includes(agent)) };
      const { agent, model, effort = '' } = selection.value;
      if (model) picked = { agent, model, effort };
      slider.parentElement.hidden = !state.takesEffort && !state.fixedEffort;
      slider.selection = picker.selection = state;
      picker.setup = launchSetup(state);
    };
    picker.addEventListener('change', event => {
      if (event.target !== picker) return;
      selection.restore(picker.choice);
      draw();
    });
    slider.addEventListener('change', () => {
      selection.choose({ effort: slider.value });
      draw();
    });
    draw();
  }).catch(() => { slot.textContent = ''; });
  return () => picked;
}

function growing(box) {
  const fit = () => {
    box.style.height = 'auto';
    box.style.height = `${box.scrollHeight}px`;
  };
  box.addEventListener('input', fit);
  requestAnimationFrame(fit);
}

/** The minutes and seconds since `at`. */
function sinceText(at) {
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(at)) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/**
 * The wizard: one sentence that already says a whole page, whose three parts
 * open to be changed. `draft` keeps what was picked while the user is elsewhere.
 */
export function wizard({ begin, selection, draft, logo, build }) {
  const { purposes, sections, looks } = begin.wizard;
  const starts = row => row.needs === '' || Boolean(begin.has[row.needs]);
  draft.purpose ||= purposes[0].id;
  draft.look ||= looks[0].id;
  draft.sections ||= sections.filter(starts).map(row => row.id);
  const label = (rows, id) => lower(rows.find(row => row.id === id).label);
  const said = {
    purpose: () => label(purposes, draft.purpose),
    sections: () => {
      const names = sections.filter(row => draft.sections.includes(row.id)).map(row => lower(row.label));
      if (!names.length) return 'whatever fits best';
      return names.length < 3 ? names.join(' and ') : `${names[0]}, ${names[1]} and ${names.length - 2} more`;
    },
    look: () => label(looks, draft.look),
  };
  const dial = name => `<button type="button" class="pp-dial" data-dial="${name}" aria-expanded="false" aria-controls="pp-options">${esc(said[name]())}</button>`;
  const node = element('form', 'pp-console pp-wizard', `
    <div id="pp-options" class="pp-options" hidden></div>
    <p class="pp-sentence">A page to ${dial('purpose')}, showing ${dial('sections')}, that looks ${dial('look')}.</p>
    <textarea rows="1" aria-label="Anything else the page must have" placeholder="${PLACEHOLDER.wizard}" maxlength="8000">${esc(draft.note || '')}</textarea>
    <p class="pp-error" role="alert"></p>
    <div class="pp-foot"><div class="pp-model"></div><span class="pp-fine">You can leave while it builds.</span>
      <button type="submit" class="pp-go">${ROCKET}<span>Build the page</span></button></div>`);
  const options = node.querySelector('#pp-options');
  const note = node.querySelector('textarea');
  const model = mountPicker(node.querySelector('.pp-model'), selection);
  growing(note);

  const cards = (name, rows, title) => `<fieldset><legend>${title}</legend><div class="pp-cards">${rows.map(row => `<label class="pp-card">
      <input type="radio" name="${name}" value="${row.id}"${draft[name] === row.id ? ' checked' : ''}>
      <span class="pp-drawn">${row.id === 'own' ? logo : DRAWN[row.id]}</span><strong>${esc(row.label)}</strong>${row.hint ? `<span>${esc(row.hint)}</span>` : ''}</label>`).join('')}</div></fieldset>`;
  const drawn = {
    purpose: () => cards('purpose', purposes, 'What is it for?'),
    look: () => cards('look', looks, 'How should it look?'),
    sections: () => `<fieldset><legend>What goes on it?</legend><div class="pp-chips">${sections.map(row => `<label class="pp-chip">
      <input type="checkbox" name="sections" value="${row.id}"${draft.sections.includes(row.id) ? ' checked' : ''}><span><i>${icon('plus')}${icon('check')}</i>${esc(row.label)}</span></label>`).join('')}</div></fieldset>`,
  };
  let open = '';
  function turn(name) {
    open = open === name ? '' : name;
    options.hidden = !open;
    options.innerHTML = open ? drawn[open]() : '';
    node.closest('.pp-stage')?.classList.toggle('has-options', Boolean(open));
    for (const button of node.querySelectorAll('.pp-dial')) button.setAttribute('aria-expanded', String(button.dataset.dial === open));
  }
  node.addEventListener('click', event => {
    const button = event.target.closest('.pp-dial');
    if (!button) return;
    turn(button.dataset.dial);
    // The choices sit before the sentence, so a key that opens them goes on to them.
    if (open && !event.detail) (options.querySelector(':checked') || options.querySelector('input')).focus();
  });
  options.addEventListener('change', event => {
    const { name, value, checked } = event.target;
    if (name === 'sections') draft.sections = checked ? [...draft.sections, value] : draft.sections.filter(id => id !== value);
    else draft[name] = value;
    node.querySelector(`[data-dial="${name}"]`).textContent = said[name]();
  });
  note.addEventListener('input', () => { draft.note = note.value; });
  node.addEventListener('keydown', event => {
    if (event.key === 'Escape' && open) {
      event.stopPropagation();
      const button = node.querySelector(`[data-dial="${open}"]`);
      turn(open);
      button.focus();
    }
    if (event.key === 'Enter' && event.target === note && (event.metaKey || event.ctrlKey) && !event.isComposing) node.requestSubmit();
  });
  const go = node.querySelector('.pp-go');
  node.addEventListener('submit', event => {
    event.preventDefault();
    if (go.disabled) return;
    if (open) turn(open);
    go.disabled = true;
    build({ prompt: note.value.trim(), selection: model(),
      choices: { purpose: draft.purpose, look: draft.look, sections: sections.map(row => row.id).filter(id => draft.sections.includes(id)) } })
      .finally(() => { go.disabled = false; });
  });
  return {
    node,
    // Whoever pressed Stop knows why there is no page.
    update: ({ build: { outcome, error: ended } }, error) => { node.querySelector('.pp-error').textContent = error || (outcome === 'interrupted' ? '' : ended) || ''; },
    focus: () => note.focus({ preventScroll: true }),
  };
}

/** The strip under the trip to a new page: what the builder is doing, for how long, and Stop. */
export function flight({ stop }) {
  const node = element('div', 'pp-console pp-flight', `<span class="status-spinner" aria-hidden="true"></span>
    <p><strong role="status"></strong><span>You can leave. Orc tells you when it is ready.</span></p>
    <time aria-hidden="true"></time>
    <button type="button" class="cmp-btn cmp-btn-compact">Stop</button>`);
  const [status, time, button] = ['strong', 'time', 'button'].map(name => node.querySelector(name));
  button.onclick = () => {
    button.disabled = true;
    stop().finally(() => { button.disabled = false; });
  };
  let startedAt = '';
  const tick = setInterval(() => {
    if (!node.isConnected) clearInterval(tick);
    else if (startedAt) time.textContent = sinceText(startedAt);
  }, 1000);
  return {
    node,
    update({ build }) {
      startedAt = build.startedAt;
      time.textContent = sinceText(startedAt);
      if (status.textContent !== build.activity) status.textContent = build.activity;
    },
    focus: () => button.focus({ preventScroll: true }),
  };
}

/** The box that changes a page: what it last did, with Undo, and what to change next. */
export function editor({ selection, draft, build, stop, undo, close }) {
  const node = element('form', 'pp-console pp-editor', `
    <div class="pp-said"><p role="status"></p><button type="button" class="pf-link" data-undo>Undo</button><button type="button" class="pf-link" data-stop>Stop</button>
      <button type="button" class="pp-close" aria-label="Close" title="Close">${icon('close')}</button></div>
    <textarea rows="1" aria-label="What to change on this page" placeholder="${PLACEHOLDER.editor}" maxlength="8000">${esc(draft.change || '')}</textarea>
    <p class="pp-error" role="alert"></p>
    <div class="pp-foot"><div class="pp-model"></div><button type="submit" class="pp-go"><span>Change the page</span></button></div>`);
  const note = node.querySelector('textarea'), status = node.querySelector('[role="status"]');
  const go = node.querySelector('.pp-go'), [back, halt] = ['[data-undo]', '[data-stop]'].map(name => node.querySelector(name));
  const model = mountPicker(node.querySelector('.pp-model'), selection);
  let building = false, sending = false;
  growing(note);
  const settle = () => { go.disabled = building || sending || !note.value.trim(); };
  note.addEventListener('input', () => {
    draft.change = note.value;
    settle();
  });
  node.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close();
    } else if (event.key === 'Enter' && event.target === note && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      node.requestSubmit();
    }
  });
  back.onclick = undo;
  halt.onclick = stop;
  node.querySelector('.pp-close').onclick = close;
  node.addEventListener('submit', async event => {
    event.preventDefault();
    settle();
    if (go.disabled) return;
    sending = true;
    settle();
    if (await build({ prompt: note.value.trim(), selection: model() })) {
      note.value = draft.change = '';
      note.dispatchEvent(new Event('input'));
    }
    sending = false;
    settle();
  });
  return {
    node,
    update(detail, error) {
      const last = detail.history.at(-1);
      building = detail.build.state === 'building';
      const text = building ? `${detail.build.activity}…` : last?.error || last?.reply || 'Say what to change. The rest of the page stays as it is.';
      if (status.textContent !== text) status.textContent = text;
      node.classList.toggle('is-building', building);
      back.hidden = building || !detail.canUndo;
      halt.hidden = !building;
      node.querySelector('.pp-error').textContent = error || '';
      settle();
    },
    focus: () => note.focus({ preventScroll: true }),
  };
}
