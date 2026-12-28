// What the town is drawn on: stacks of continuous paper with green bars, as they
// came out of every line printer, and the strips that lead from one to the next.
import { block, DESK, FAINT, floor, geometry, quad, spot, TAU, TURN } from './craft.js';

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
/** The lines where the paper can be torn. */
const TEARS = plates('tears', () => [-1, 1].flatMap(side => Array.from({ length: 24 }, (_, i) => [side * (HALF - HOLE * 2), (i - 11.5) * 0.39, 0.035, 0.22])));
/** Small crosses, where somebody could draw something. */
const CROSSES = plates('crosses', () => Array.from({ length: 49 }, (_, i) => [(i % 7 - 3) * 1.3, (Math.floor(i / 7) - 3) * 1.3]).flatMap(([x, z]) => [[x, z, 0.26, 0.04], [x, z, 0.04, 0.26]]));
/** The lines on the desk around one plot. Those of its neighbours carry on where they end. */
const LINES = plates('lines', () => Array.from({ length: 8 }, (_, i) => ((i + 0.5) / 8 - 0.5) * PLOTS).flatMap(at => [[at, 0, 0.045, PLOTS], [0, at, PLOTS, 0.045]]));

export function grid(kit) {
  kit.mesh('grid', LINES, [0, DESK + 0.02, 0]);
}

export function ground(kit, plot) {
  grid(kit);
  stack(kit, plot);
}

export function stack(kit, { wild }) {
  // The sheets of a stack never lie quite straight. Only the one on top has a surface that shows, and
  // it is a little greyer where nobody works.
  const sheets = wild ? [[0.7, 0], [0.15, 0.03]] : [[0.19, 0], [0.16, -0.06], [0.18, 0.02], [0.19, -0.04], [0.13, 0.02]];
  let y = DESK;
  for (const [thick, grow] of sheets) {
    const top = y + thick > -0.01;
    kit.tile(top ? 'ground' : 'roof', thick, y, { grow, shade: top ? (wild ? 0.92 : 1) : 1.2 });
    y += thick;
  }
  if (wild) {
    kit.mesh('band', CROSSES, [0, 0.01, 0]);
    return;
  }
  kit.mesh('band', BARS, [0, 0.01, 0]);
  kit.mesh('hole', holes((HALF - HOLE) * 2, HALF * 2), [0, 0.014, 0]);
  kit.mesh('hole', TEARS, [0, 0.014, 0]);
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
      kit.mesh('hole', holes(wide - 0.3, PITCH, long / 2), [0, 0.07, 0]);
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
