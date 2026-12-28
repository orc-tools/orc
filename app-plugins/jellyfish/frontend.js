// Jellyfish: Home is the water of jellyfish.rickbooth.me and every run swims in it.
import { extendProjectComposer } from '/js/activity.js';
import { defineFunMode } from '/js/fun-modes.js';
import { createWorld, followRuns } from '/theme-kit/4/world.js';
import { lightChannel } from './current.js';

const HOME_ID = 'jellyfish-sea', RIPPLES_ID = 'jellyfish-ripples';
const SPARKS = 10, BURST = SPARKS + 2;
const TINTS = ['#a2f4ff', '#ffbf93', '#ffdcab', '#b3aaff'];
const FAVICON = 'data:image/svg+xml,' + encodeURIComponent(
  "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><rect width='64' height='64' rx='15' fill='#041529'/>"
  + "<path d='M20 38c-3 8 3 10 0 19M28 39c-2 7 3 12 1 20M36 39c2 7-3 12-1 20M44 38c3 8-3 10 0 19' fill='none' stroke='#ff9d6b' stroke-width='3' stroke-linecap='round'/>"
  + "<path d='M10 36C10 18 19 8 32 8s22 10 22 28c-3 4-7 4-11 1-4 4-7 4-11 0-4 4-7 4-11 0-4 3-8 3-11-1z' fill='#ffbf93'/>"
  + "<path d='M18 27c1-7 5-11 10-12' fill='none' stroke='#fff9ef' stroke-width='3' stroke-linecap='round'/></svg>",
);
let sea = null, runs = null, leaveComposer = null, leaveChat = null;

// Every computer's runs share one sea, as they share the list beside it.
const followComposer = composer => (runs = followRuns(composer, 'jellyfish-total'));

function drain() {
  sea?.stop();
  sea = null;
}

function homeLayer() {
  drain();
  const home = document.createElement('div');
  home.id = HOME_ID;
  home.setAttribute('aria-hidden', 'true');
  if (typeof IntersectionObserver !== 'undefined') {
    sea = createWorld({
      home, projectSessions: () => runs?.sessions, currentProject: () => 'jellyfish:computers',
      async grow(gpu) {
        const { growBloom, takeHands } = await import('./scene.bundle.js');
        return growBloom(gpu, (canvas, world) => takeHands(canvas, world, () => runs));
      },
      // Without WebGPU, or with motion off, the painting of the same water stays.
      today: () => () => {},
    });
  }
  return home;
}

function ripples() {
  const layer = document.createElement('div');
  layer.id = RIPPLES_ID;
  layer.setAttribute('aria-hidden', 'true');
  return layer;
}
const inWater = () => document.querySelector('#new-view.jellyfish-in-water');

function burst(x, y, { zap, layerWithRoom }) {
  // Open water on Home answers a press itself.
  if (inWater()) return;
  const layer = layerWithRoom(BURST);
  if (!layer) return;
  const at = { '--px': x + 'px', '--py': y + 'px' };
  layer.append(zap('jellyfish-burst jellyfish-ring', { ...at, '--tint': TINTS[0] }));
  for (let i = 0; i < SPARKS; i++) {
    const angle = i * 2 * Math.PI / SPARKS + Math.random() * .32, reach = 30 + Math.random() * 44;
    layer.append(zap('jellyfish-burst jellyfish-spark' + (i % 3 ? '' : ' jellyfish-air'), {
      ...at, '--dx': Math.round(Math.cos(angle) * reach) + 'px', '--dy': Math.round(Math.sin(angle) * reach * .78) + 'px', '--tint': TINTS[i % TINTS.length],
    }));
  }
}

let turn = 0;
function trail(x, y, { zap, layerWithRoom }) {
  if (inWater()) return;
  const layer = layerWithRoom(1);
  if (!layer) return;
  turn++;
  layer.append(zap('jellyfish-burst jellyfish-spark' + (turn % 4 ? '' : ' jellyfish-air'), {
    '--px': x + 'px', '--py': y + 'px', '--dx': (turn % 5 - 2) * 8 + 'px', '--dy': (turn % 3 - 1) * 9 + 'px', '--tint': TINTS[turn % TINTS.length],
  }));
}

function typing({ kind, streak, fieldRect, spawn }) {
  const side = streak % 2 ? 1 : -1;
  const bubble = (dx, size) => spawn('jellyfish-typed jellyfish-typed-bubble', '', { '--dx': dx + 'px', '--size': size + 'px' });
  if (kind === 'char' && streak % 2) bubble(side * (4 + streak % 4 * 3), 4 + streak % 3 * 2);
  else if (kind === 'space') bubble(side * 9, 9);
  else if (kind === 'delete') for (const part of ['close', 'spark']) spawn('jellyfish-typed jellyfish-typed-' + part, '');
  else if (kind === 'paste') for (let i = 0; i < 6; i++) bubble((i - 2.5) * 13, 5 + i % 3 * 3);
  if (streak % 24 === 0) spawn('jellyfish-typed jellyfish-typed-jelly', '', { '--x': fieldRect.right - 46 + 'px', '--y': fieldRect.top + 6 + 'px' });
}

const mode = defineFunMode({
  id: 'jellyfish', label: 'Jellyfish', blurb: 'Every run is a jellyfish', favicon: FAVICON,
  announce: { on: 'Jellyfish mode on. Mind the tentacles.', off: 'Jellyfish mode off' },
  layerId: RIPPLES_ID, zapSelector: '.jellyfish-burst', zapCap: BURST * 5, buildLayer: ripples,
  homeLayerId: HOME_ID, buildHomeLayer: homeLayer,
  onPaint(on, animate, { freshlyMounted }) {
    if (on) {
      // Main isolates the water. Keep ripples inside it so they pass over the
      // transcript but behind the composer and the side panel that follows main.
      if (freshlyMounted) document.querySelector('main')?.append(document.getElementById(RIPPLES_ID));
      leaveComposer ??= extendProjectComposer(followComposer);
      leaveChat ??= lightChannel();
      return;
    }
    drain();
    leaveChat?.();
    leaveChat = null;
    leaveComposer?.();
    leaveComposer = null;
  },
  burst, trail, typing,
});

export const JELLYFISH_STORAGE_KEY = mode.storageKey;
export const jellyfishIsOn = mode.isOn;
export const paintJellyfish = mode.paint;
export const setJellyfish = mode.set;
export const toggleJellyfish = mode.toggle;
export const leaveJellyfish = mode.leave;
export const activate = ctx => mode.activate(ctx);
