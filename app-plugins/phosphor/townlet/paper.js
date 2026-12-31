// What the town is drawn on: stacks of continuous paper with green bars, as they
// came out of every line printer, and the strips that lead from one to the next.
import { block, DESK, disc, FAINT, floor, geometry, quad, spot, TAU, TURN } from './craft.js';

/** From the middle of a stack to its edge. */
const HALF = 4.8;
/** How deep one bar is. A bar is followed by as much plain paper. */
const BAR = 0.8;
/** How far the holes are from the edge, and from each other. */
const [HOLE, PITCH] = [0.34, 0.6];
/** Two plots are this far apart, and so are every eight lines on the desk. */
const PLOTS = 11.5;

/** Flat things on the ground, all in one piece. Each is [x, z, width, depth]. */
const plates = (key, draw) => geometry(key, () => draw().flatMap(([x, z, w, d]) => (
  quad([x - w / 2, 0, z + d / 2], [x + w / 2, 0, z + d / 2], [x + w / 2, 0, z - d / 2], [x - w / 2, 0, z - d / 2]))));

/** The holes along both sides of a strip that runs along z, `wide` from the one row to the other. */
const holes = (wide, long, start = 0) => geometry(`holes ${wide} ${long} ${start}`, () => {
  const count = Math.floor(long / PITCH);
  return Array.from({ length: count * 2 }, (_, k) => {
    const [x, z] = [(k % 2 ? 0.5 : -0.5) * wide, start + (Math.floor(k / 2) - (count - 1) / 2) * PITCH];
    const at = i => { const [a, , b] = spot(-(i / 8) * TAU, 0.1); return [x + a, 0, z + b]; };
    return Array.from({ length: 6 }, (_, i) => [at(0), at(i + 1), at(i + 2)]);
  }).flat();
});

const BARS = plates('bars', () => [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5].map(i => [0, i * BAR * 2 + BAR / 2, HALF * 2 - HOLE * 4, BAR]));
const GRAPH = plates('graph', () => [
  ...Array.from({ length: 13 }, (_, i) => [(i - 6) * 0.62, 0, 0.048, 9.3]),
  ...Array.from({ length: 15 }, (_, i) => [0, (i - 7) * 0.62, 8, 0.048]),
]);
const PUNCHES = plates('punches', () => Array.from({ length: 18 }, (_, i) => (
  [i % 5, 5 + (i * 7) % 6, 11 + (i * 3) % 5].map(row => [(i - 8.5) * 0.42, (row - 7.5) * 0.49, 0.2, 0.34])
)).flat());
const LISTING = plates('listing', () => Array.from({ length: 16 }, (_, i) => {
  const z = (i - 7.5) * 0.56, indent = [0, 0.4, 0.8, 0.4][i % 4], width = 0.86 + (i * 5) % 7 * 0.44;
  return [[-3.64, z, 0.38, 0.23], [-3.14 + indent + width / 2, z, width, 0.23], [2.9, z, 0.42 + (i % 3) * 0.5, 0.23]];
}).flat());
const TICKS = plates('ticks', () => Array.from({ length: 32 }, (_, i) => {
  const [x, , z] = spot(i * TAU / 32, 3.74);
  return [x, z, 0.14, 0.14];
}));
/** The lines where the paper can be torn. */
const TEARS = plates('tears', () => [-1, 1].flatMap(side => Array.from({ length: 24 }, (_, i) => [side * (HALF - HOLE * 2), (i - 11.5) * 0.39, 0.035, 0.22])));
/** Paired tracks and their little solder pads, visible wherever the desk has no paper. */
const TRACKS = plates('tracks', () => [-1, 1].flatMap(x => [-1, 1].flatMap(z => [
  [x * 3.18, z * 4.33, 2.36, 0.06], [x * 4.33, z * 3.18, 0.06, 2.36],
  [x * 2, z * 4.33, 0.2, 0.2], [x * 4.33, z * 2, 0.2, 0.2],
  [x * 3.52, z * 4.04, 1.1, 0.06], [x * 4.04, z * 3.52, 0.06, 1.1],
  [x * 2.97, z * 4.04, 0.16, 0.16], [x * 4.04, z * 2.97, 0.16, 0.16],
])));
/** The lines on the desk around one plot. Those of its neighbours carry on where they end. */
const LINES = plates('lines', () => Array.from({ length: 8 }, (_, i) => ((i + 0.5) / 8 - 0.5) * PLOTS).flatMap(at => [[at, 0, 0.045, PLOTS], [0, at, PLOTS, 0.045]]));

export function grid(kit) {
  kit.mesh('grid', LINES, [0, DESK + 0.02, 0]);
}

export function ground(kit, plot) {
  grid(kit);
  stack(kit, plot, false);
}

export function stack(kit, { wild }, lined = true) {
  if (wild) {
    kit.tile('board', 0.7, DESK, { shade: 0.78 });
    kit.tile('board', 0.15, -0.15, { grow: 0.03 });
    kit.mesh('trace', TRACKS, [0, 0.01, 0]);
    return;
  }
  // The sheets of a stack never lie quite straight.
  let y = DESK;
  for (const [thick, grow] of [[0.19, 0], [0.16, -0.06], [0.18, 0.02], [0.19, -0.04]]) {
    kit.tile('roof', thick, y, { grow, shade: 1.2 });
    y += thick;
  }
  kit.tile('ground', 0.13, y, { grow: 0.02 });
  if (lined) kit.mesh('band', BARS, [0, 0.01, 0]);
  kit.mesh('hole', holes((HALF - HOLE) * 2, HALF * 2), [0, 0.014, 0]);
  kit.mesh('hole', TEARS, [0, 0.014, 0]);
}

/** The cell owns the paper, but the run owns what is printed on it. Its hall sits 0.8 back on each axis. */
export function stationery(kit) {
  const print = kit.pick([BARS, GRAPH, PUNCHES, LISTING, TICKS]);
  const at = [0.8, 0.01, 0.8];
  if (print === BARS) return kit.mesh('band', BARS, at);
  if (print === GRAPH) return kit.mesh('trace', GRAPH, at);
  if (print === PUNCHES) {
    for (const z of [-4.28, 4.28]) floor(kit, 'band', [8.2, 0.62], [0.8, 0.01, 0.8 + z]);
  }
  if (print === TICKS) {
    kit.group({ at, tilt: -TURN }, () => {
      for (const radius of [1.42, 2.48, 3.48]) disc(kit, 'trace', [radius - 0.07, radius], [0, 0, 0], { lit: 'line' }, 32);
    });
  }
  kit.mesh(print === LISTING ? 'trace' : 'hole', print, at, { lit: 'line' });
}

/** One strip of the same paper, from z = 0 to z = `length` and on over both stacks. */
export function bridge(kit, { length }) {
  const [wide, over, folds] = [1.7, 0.7, 6];
  const at = share => [0, 0.05 + Math.sin(share * Math.PI) * 0.42, -over + (length + over * 2) * share];
  for (let i = 0; i < folds; i++) {
    const [from, to] = [at(i / folds), at((i + 1) / folds)];
    const [, up, far] = to.map((v, axis) => v - from[axis]);
    const long = Math.hypot(up, far);
    kit.group({ at: from, tilt: -Math.atan2(up, far) }, () => {
      kit.box('ground', [wide, 0.06, long], [0, 0, long / 2]);
      if (i % 2) floor(kit, 'band', [wide - 0.62, long], [0, 0.066, long / 2]);
      kit.mesh('contact', holes(wide - 0.3, PITCH, long / 2), [0, 0.07, 0], { lit: 'contact' });
    });
  }
}

/**
 * A page of the same paper that stands upright and faces +z, [width, height]. It has text on it, and
 * shines while somebody works.
 */
export function page(kit, [w, h], at, on, look = {}) {
  kit.group({ at, ...look }, () => {
    block(kit, 'ground', [w, h, 0.07]);
    kit.group({ at: [0, 0, 0.045], tilt: TURN }, () => {
      const bars = Math.max(2, Math.round(h / 0.36 / 2) * 2);
      const each = h / bars;
      for (let i = 0; i < bars; i += 2) floor(kit, 'band', [w - 0.5, each], [0, 0, -(i + 0.5) * each], on ? { lit: 'glow' } : {});
      for (let i = 1; i < bars; i += 2) floor(kit, on ? 'pen' : FAINT, [w * kit.random(0.3, 0.62), each * 0.34], [w * -0.08, 0.01, -(i + 0.5) * each], on ? { lit: 'text' } : {});
      kit.mesh('hole', holes(w - 0.24, h - 0.1, -h / 2), [0, 0.012, 0]);
    });
  });
}
