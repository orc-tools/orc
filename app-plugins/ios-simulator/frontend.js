// A Simulator tab in the side panel, next to Chat, in a run on an iOS app: pick
// an iPhone or iPad, start it, and use it. The screen is serve-sim's page, which the backend
// starts; this tab asks for it as long as it is open, and the backend stops it
// soon after nobody does.
import { esc, toast } from '/js/core.js';

const API = '/api/ios-simulator/';
const KEY = 'orcIosSimulator';
const BUSY_MS = 700;
const IDLE_MS = 10000;
const LOOK_AGAIN_MS = 60000;
const STEPS = {
  installing: 'Getting the simulator viewer. This happens once.',
  booting: 'Starting it. The first start of a new simulator can take a minute.',
  connecting: 'Connecting to its screen.',
};
const ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="2.5" width="12" height="19" rx="3"/><path d="M10.5 5.5h3"/></svg>';

async function ask(path, body) {
  const response = await fetch(API + path, body ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  } : { cache: 'no-store' });
  const answer = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(answer.error || 'Orc did not answer. Try again.');
  return answer;
}

// ---- Which runs have the tab

const looked = new Map();

/** Whether a run's checkout holds an iOS app. Asked once, and again later while it does not. */
function isIos({ id }) {
  const known = looked.get(id);
  if (known?.ios || (known && Date.now() - known.at < LOOK_AGAIN_MS)) return known.ios;
  const entry = { ios: false, at: Date.now() };
  looked.set(id, entry);
  ask(`run?id=${encodeURIComponent(id)}`).then(({ ios }) => {
    entry.ios = ios;
    if (ios) window.dispatchEvent(new Event('orc-run-tabs-changed'));
  }).catch(() => {});
  return false;
}

// ---- The tab

function template(html) {
  const element = document.createElement('template');
  element.innerHTML = html.trim();
  return element.content.firstChild;
}

function savedDevices() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}

function mount({ run, slot, signal, draftChat }) {
  const project = run.meta.mainRepoPath || run.meta.repoPath || '';
  let state = null;
  let problem = '';
  let chosen = savedDevices()[project] || '';
  // The simulator this tab is showing, so its screen comes back after Orc restarts.
  let showing = '';
  let timer = 0;
  let asking = 0;
  let drawnDevices = '';
  let drawnBody = '';

  const root = template(`<div class="ios-sim">
    <header hidden><orc-select aria-label="Simulator"></orc-select><span class="ios-sim-acts"></span></header>
    <div class="ios-sim-body"></div></div>`);
  const [header, picker, acts, body] = ['header', 'orc-select', '.ios-sim-acts', '.ios-sim-body'].map(part => root.querySelector(part));
  slot.append(root);

  const device = () => state?.devices.find(({ udid }) => udid === chosen);
  const button = (act, label, variant = 'ghost') => `<orc-button size="compact" variant="${variant}" data-act="${act}">${label}</orc-button>`;

  function choose() {
    if (!state.devices.length || device()) return;
    const { devices } = state;
    chosen = (devices.find(({ on }) => on) || devices.find(({ name }) => name.startsWith('iPhone')) || devices[0]).udid;
  }

  function drawDevices() {
    const { devices } = state;
    const key = JSON.stringify([chosen, devices.map(({ udid, on }) => [udid, on])]);
    if (key === drawnDevices) return;
    drawnDevices = key;
    header.hidden = !devices.length;
    picker.innerHTML = devices.map(({ udid, name, ios, on }) =>
      `<option value="${esc(udid)}"${udid === chosen ? ' selected' : ''}>${esc(name)} · iOS ${esc(ios)}${on ? ' · on' : ''}</option>`).join('');
  }

  const note = (heading, text, button = '') => `<div class="ios-sim-note"><h3>${esc(heading)}</h3><p>${esc(text)}</p>${button}</div>`;

  function bodyHtml(now) {
    if (problem) return `<orc-callout variant="red" heading="Could not reach the simulator"><p>${esc(problem)}</p>${button('again', 'Try again')}</orc-callout>`;
    if (!state) return '<p class="ios-sim-quiet" role="status">Looking for simulators…</p>';
    if (state.problem) return note('No simulator on this device yet', state.problem, button('again', 'Look again', 'primary'));
    if (!now) return note('Xcode has no iOS simulators', 'Add one in Xcode under Settings → Components, then look again.', button('again', 'Look again', 'primary'));
    const { stream } = now;
    if (stream?.step === 'live') {
      return `<iframe src="${esc(stream.url)}" title="${esc(now.name)} simulator" sandbox="allow-scripts allow-same-origin allow-downloads" allow="clipboard-read; clipboard-write"></iframe>`;
    }
    if (stream?.step === 'failed') {
      return `<orc-callout variant="red" heading="Could not show ${esc(now.name)}"><p>${esc(stream.error)}</p>${button('start', 'Try again')}</orc-callout>`;
    }
    if (STEPS[stream?.step]) return `<div class="ios-sim-note" role="status"><h3>${esc(now.name)}</h3><p>${STEPS[stream.step]}</p></div>`;
    return note(now.name, now.on ? 'It is already on. Show its screen here to tap, swipe and type in it.'
      : 'Start it to tap, swipe and type in your app here.', button('start', now.on ? 'Show screen' : 'Start simulator', 'primary'));
  }

  function draw() {
    if (state) {
      choose();
      drawDevices();
    }
    const now = device();
    const live = !problem && now?.stream?.step === 'live';
    const html = bodyHtml(now);
    // Drawing the same frame again would reconnect it.
    if (html === drawnBody) return;
    drawnBody = html;
    root.classList.toggle('is-live', live);
    acts.innerHTML = live ? button('build', 'Ask to run the app') + button('shutdown', 'Shut down') : '';
    body.innerHTML = html;
  }

  /** Ask the backend something; only the newest answer counts. */
  async function update(path, sent) {
    clearTimeout(timer);
    const mine = ++asking;
    try {
      const answer = await ask(path, sent);
      if (mine !== asking || signal.aborted) return;
      state = answer;
      problem = '';
    } catch (error) {
      if (mine !== asking || signal.aborted) return;
      problem = error.message;
    }
    draw();
    const now = device();
    if (now?.stream?.step === 'live') showing = now.udid;
    else if (now?.stream?.step === 'failed') showing = '';
    else if (!problem && now && !now.stream && showing === now.udid) {
      showing = '';
      if (now.on) return start();
    }
    timer = setTimeout(look, STEPS[now?.stream?.step] ? BUSY_MS : IDLE_MS);
  }

  const look = () => update(`state?watching=${encodeURIComponent(chosen)}`);
  const start = () => update('start', { udid: chosen });

  const ACTS = {
    again: look,
    start,
    shutdown() {
      showing = '';
      return update('shutdown', { udid: chosen });
    },
    build() {
      const { name, udid, ios } = device();
      if (!draftChat(`Build this app and run it on the ${name} simulator (iOS ${ios}, ${udid}). It is already on, and I am watching it in the Simulator tab. Tell me when it is ready to try.`)) {
        toast('Chat cannot take a message right now.');
      }
    },
  };

  root.addEventListener('click', async event => {
    const pressed = event.target.closest('[data-act]');
    if (!pressed || pressed.hasAttribute('disabled')) return;
    pressed.setAttribute('disabled', '');
    await ACTS[pressed.dataset.act]();
    pressed.removeAttribute('disabled');
  });
  picker.addEventListener('change', () => {
    chosen = picker.value;
    showing = '';
    try { localStorage.setItem(KEY, JSON.stringify({ ...savedDevices(), [project]: chosen })); } catch { /* It is chosen for now. */ }
    draw();
    look();
  });
  // A press in the simulator's page does not give it the keyboard, so the pointer
  // arriving does, unless someone is writing elsewhere.
  body.addEventListener('pointerover', ({ target }) => {
    if (target.localName === 'iframe' && !document.activeElement?.matches('input, textarea, [contenteditable]')) target.focus();
  });
  const onShow = () => { if (!document.hidden) look(); };
  document.addEventListener('visibilitychange', onShow);
  draw();
  look();
  return () => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', onShow);
  };
}

export function activate({ base, signal, runTab }) {
  // The simulator's page opens only on the Mac that runs it.
  if (window.ORC_INSTANCE?.remote || window.ORC_LINK_VIEW) return;
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = base + 'ios-simulator.css';
  document.head.append(style);
  signal.addEventListener('abort', () => style.remove(), { once: true });
  runTab({ id: 'simulator', label: 'Simulator', icon: template(ICON), when: isIos, mount, beside: true });
}
