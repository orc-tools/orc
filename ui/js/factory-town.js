// Townlet owns the camera and plots. The Agents tab owns the selection, the
// ticket and the feed.
export { themeColor } from './townlet-worlds.js';
import { worldOf } from './townlet-worlds.js';
import { miniatureTown } from './factory-miniatures.js';
import { mountTown } from './townlet.js';
import { softwareRenderer } from './webgl.js';

export const agentWorld = theme => worldOf(theme, miniatureTown);

const resting = { like: 'working', shows: ['hall'], crew: 'rest', color: 'clearing', urgency: 0 };
const looks = {
  running: { like: 'working' },
  queued: { like: 'planning' },
  reading: { like: 'reviewing' },
  idle: resting, stopped: resting, unknown: resting,
  finished: { like: 'done', keeps: false },
  done: { keeps: false },
};

function places(agents) {
  return agents.map(({ id, name, state }) => ({
    id, name, state,
    crew: [{ id, name, state: state.startsWith('work-') || ['running', 'working', 'reading'].includes(state) ? 'working' : 'resting' }],
  }));
}

// The built-in labels follow the camera even when a crowded town hides
// their text. Extend each button over the building above it, scaled by the
// plot width Townlet publishes. Keyboard focus always reveals the name.
const style = `
  :host { min-height: 0; }
  .label.title { display: none; }
  :host([data-miniature]) .stage::after {
    z-index: 1;
    background: var(--town-sky, none);
    -webkit-mask-image: linear-gradient(black, transparent 38%);
    mask-image: linear-gradient(black, transparent 38%);
  }
  :host([data-miniature="night"]) canvas { filter: brightness(1.18); }
  :host([data-miniature]) .labels { z-index: 2; }
  :host([data-miniature]) .label button::before {
    width: calc(var(--room) * .75); height: calc(var(--room) * .82);
    clip-path: polygon(0 100%, 0 31%, 30% 0, 70% 0, 100% 31%, 100% 100%);
  }
  .label { border-radius: 8px; }
  .label button { position: absolute; inset: 0; width: 100%; height: 100%; border-radius: inherit; }
  .label button::before {
    content: ''; position: absolute; left: 50%; bottom: 100%; transform: translateX(-50%);
    width: calc(var(--room) * .68); height: calc(var(--room) * .58); pointer-events: auto;
  }
  .label:is(:focus-within, :hover, :has(.is-hot)) { z-index: 3; opacity: 1; }
  .label button:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
`;

export function createFactoryTown(stage, { world, mode, still, labels, pick, unavailable }) {
  const rules = Object.fromEntries(Object.entries(labels).map(([key, label]) => {
    const look = key.startsWith('work-') ? looks.running : looks[key];
    return [key, { ...look, label }];
  }));
  const { town, shadow } = mountTown(stage, { board: false, world, mode, motion: still ? 'still' : 'full', rules }, style);
  function scenery({ look }, time) {
    const { host } = shadow;
    let sky = '';
    if (look.miniature) {
      host.dataset.miniature = time;
      // A theme can lose its background without losing the selectable map.
      try {
        sky = String(look.backdrop?.(time) || '');
      } catch (error) {
        console.warn('The agents map could not draw its backdrop.', error);
      }
    } else delete host.dataset.miniature;
    host.style.setProperty('--town-sky', sky);
  }
  scenery(world, mode);
  let canvas = shadow.querySelector('canvas');
  if (!canvas) {
    town.destroy();
    throw new Error('Townlet could not start WebGL');
  }
  // Continuous software rendering can starve the board and its composer.
  // Still mode draws every change to the crew, camera and selection.
  const software = softwareRenderer(canvas.getContext('webgl2'));
  function motion(reduced) {
    const next = reduced || software;
    if (next === still) return;
    still = next;
    town.setMotion(still ? 'still' : 'full');
  }
  motion(still);
  canvas.addEventListener('webglcontextlost', unavailable, { once: true });
  const plots = shadow.querySelector('.labels');
  plots.removeAttribute('aria-hidden');
  plots.setAttribute('role', 'group');
  plots.setAttribute('aria-label', 'Agent plots');
  // Townlet focuses its own details row when it centres a plot. Detach that
  // unused list so WebKit keeps focus on the agent that opened the ticket.
  shadow.querySelector('.details').remove();
  plots.addEventListener('click', event => {
    event.stopImmediatePropagation();
    const id = event.target.closest('[data-id]')?.dataset.id;
    if (id) pick(id);
  }, true);

  // Townlet creates and removes labels on its own frame, after set() returns.
  // Link the button to the live name and state so a poll keeps keyboard focus.
  let selected = null;
  let nextId = 0;
  const buttons = new MutationObserver(records => {
    for (const record of records) for (const label of record.addedNodes) {
      if (!label.dataset?.id) continue;
      const name = label.querySelector('b');
      const status = label.querySelector('span');
      const button = document.createElement('button');
      name.setAttribute('aria-hidden', 'true');
      status.setAttribute('aria-hidden', 'true');
      name.id = `name-${++nextId}`;
      status.id = `status-${nextId}`;
      button.type = 'button';
      button.dataset.factorySelect = '';
      button.setAttribute('aria-labelledby', `${name.id} ${status.id}`);
      button.setAttribute('aria-pressed', String(selected === label.dataset.id));
      label.append(button);
    }
  });
  buttons.observe(plots, { childList: true });

  let last;
  return {
    update(crew) {
      // Polls also carry costs, timestamps and work counts. Only a change to
      // the plots should wake a settled map.
      const next = places(crew);
      const snapshot = JSON.stringify(next);
      if (snapshot === last) return;
      town.set(next);
      last = snapshot;
    },
    focus(id) {
      selected = id;
      town.focus(id);
    },
    buttonFor: id => plots.querySelector(`[data-id="${CSS.escape(id)}"] button`),
    motion,
    restyle(nextWorld, nextMode, reduced) {
      // Townlet fades the new canvas in and deliberately loses the old
      // context. Only a failure of the current world should show Retry.
      const previous = new Set(shadow.querySelectorAll('canvas'));
      canvas.removeEventListener('webglcontextlost', unavailable);
      town.setWorld(nextWorld);
      scenery(nextWorld, nextMode);
      const current = [...shadow.querySelectorAll('canvas')].find(node => !previous.has(node));
      if (!current) throw new Error('Townlet could not switch worlds');
      canvas = current;
      canvas.addEventListener('webglcontextlost', unavailable, { once: true });
      town.setMode(nextMode);
      motion(reduced);
    },
    dispose() {
      buttons.disconnect();
      canvas.removeEventListener('webglcontextlost', unavailable);
      town.destroy();
    },
  };
}
