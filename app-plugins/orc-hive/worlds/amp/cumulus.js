// The island: one large cloud with a flat spot for every run, that rises into
// towers behind them.
import { clamp, ease, FRONT, mix, once, spot, TAU } from './craft.js';
import { skin, SMALL } from './cloud.js';
import { moon } from './sky.js';
import { fall, whale } from './whale.js';

/** From one row of runs to the next. */
const ROW = 11.1;
/** Where the runs lie around the heart: how many half gaps across, and how many rows nearer. The ones in front are taken first. */
const RINGS = [
  [[1, 1], [-1, 1], [2, 0], [-2, 0], [1, -1], [-1, -1]],
  [[0, 2], [3, 1], [-3, 1], [3, -1], [-3, -1], [0, -2]],
  [[2, 2], [-2, 2], [4, 0], [-4, 0], [2, -2], [-2, -2]],
];

/**
 * Where the runs lie on the cloud, its heart first. The rows are staggered, so
 * the label of a run comes in the gap of the row in front of it.
 * @param {number} count six for each ring
 * @returns {{ across: number, near: number }[]}
 */
export function berths(count) {
  // From further away a label is wider.
  const half = count < 12 ? 7.2 : 8;
  return [[0, 0], ...RINGS.slice(0, count / 6).flat()].map(([gaps, rows]) => ({ across: gaps * half, near: rows * ROW }));
}

/** Across the screen and towards the viewer, as x and z. */
const flat = (across, near) => [(across + near) / Math.SQRT2, (near - across) / Math.SQRT2];

/** The same dice every time, so the cloud looks the same on every screen. */
function dice(seed) {
  return (min = 0, max = 1) => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return min + (((t ^ (t >>> 14)) >>> 0) / 4294967296) * (max - min);
  };
}

/** The smallest oval around the heart that every berth lies in, as half its width and half its depth on the screen. */
function oval(spots) {
  const deep = stretch => Math.max(...spots.map(({ across, near }) => Math.hypot(across / stretch, near)));
  const stretch = Array.from({ length: 61 }, (_, i) => 0.8 + i * 0.02).reduce((best, one) => (one * deep(one) ** 2 < best * deep(best) ** 2 ? one : best));
  return [stretch * deep(stretch), deep(stretch)];
}

/** Half the width and half the depth of the whole cloud on the screen. */
export function spread(spots) {
  const [wide, deep] = oval(spots);
  return [wide + 9.5, deep + 9];
}

/** A spot this far outside the oval of the berths. `turn` runs from the front over the right side to the back. */
const edge = ([wide, deep], turn, far) => [Math.sin(turn) * (wide + far), Math.cos(turn) * (deep + far * 0.86)];

/** The puffs of the whole cloud. @param {{ across: number, near: number }[]} spots */
function heap(spots) {
  const roll = dice(11);
  const size = oval(spots);
  const [wide, deep] = size;
  const puffs = [];
  /** @param {number} across @param {number} y @param {number} near @param {number} wide @param {number} [tall] */
  const puff = (across, y, near, wide, tall = wide) => {
    const [x, z] = flat(across, near);
    puffs.push([x, y, z, wide, tall, wide]);
    return puffs.at(-1);
  };
  /** Smaller puffs all over a larger one, the way a cumulus boils up. */
  const boil = ([x, y, z, wide, tall], count, from = -0.3) => {
    for (let i = 0; i < count; i++) {
      const up = mix(from, 0.9, (i + roll(0.2, 0.8)) / count);
      const [ax, , az] = spot(i * 2.39996 + roll(0, 0.7), Math.sqrt(1 - up * up) * wide * 0.8);
      const r = wide * roll(0.42, 0.62);
      puffs.push([x + ax, y + up * tall * 0.8, z + az, r, r * 0.95, r]);
    }
  };
  const away = (across, near) => Math.min(...spots.map(berth => Math.hypot(berth.across - across, berth.near - near)));

  for (const { across, near } of spots) puff(across, -2.55, near, 7.2, 2.4);
  // One floor under all of it, so nobody sees the sea between two puffs.
  for (const side of [-1, 0, 1]) puff(side * (wide - deep), -4.4, 0, deep + 3, 2.2);
  // Its rim, from the front on, and what hangs under it.
  const around = (grow, count, draw) => {
    for (let i = 0; i < count; i++) {
      const turn = ((i + roll(-0.22, 0.22)) / count) * TAU;
      draw(...edge(size, turn, grow), (1 - Math.cos(turn)) / 2);
    }
  };
  const length = TAU * Math.sqrt(((wide + 6) ** 2 + (deep + 6) ** 2) / 2);
  around(5.4, Math.round(length / 5), (a, n, back) => {
    const r = roll(2.5, 3.9);
    boil(puff(a, mix(-2.1, -0.6, back) + roll(-0.5, 0.3), n, r, r * 0.92), 5);
  });
  around(3.4, Math.round(length / 6), (a, n) => {
    const r = roll(2.6, 3.6);
    boil(puff(a, -4 + roll(-0.4, 0.4), n, r, r * 0.8), 4, -0.7);
  });
  around(-1.5, Math.round(length / 7), (a, n) => puff(a, -5.4 + roll(-0.5, 0.4), n, roll(2.6, 3.8), 2));
  // What boils up between the berths.
  for (let i = 0; i < 700; i++) {
    const [turn, far] = [roll(0, TAU), Math.sqrt(roll())];
    const [a, n] = [Math.sin(turn) * far * (wide + 4), Math.cos(turn) * far * (deep + 4)];
    const room = away(a, n) - 3.9;
    if (room < 0.8) continue;
    const [x, z] = flat(a, n);
    const r = clamp(room * 0.95, 0.8, 2.6) * roll(0.8, 1.05);
    if (puffs.some(puff => puff[1] > -1.6 && Math.hypot(puff[0] - x, puff[2] - z) < (puff[3] + r) * 0.62)) continue;
    puff(a, clamp(room * 0.5, 0.2, 1.4) - r * 0.55, n, r);
  }
  // Behind the last row it towers, with a gap in the middle for its name.
  const towers = [[-1.02, 5, 3.6], [-0.7, 11.5, 4.9], [-0.34, 3.4, 4], [0, 1, 3.5], [0.34, 3, 3.9], [0.66, 7.6, 4.6], [0.98, 4.4, 3.8]];
  for (const [aside, tall, r] of towers) {
    const [a, n] = edge(size, Math.PI - aside * 1.15, 6.5);
    boil(puff(a, 0.2, n, r * 1.1, r), 6);
    for (let y = r * 0.9, size = r; y < tall; y += size * 0.95, size *= 0.86) boil(puff(a + roll(-1, 1), y, n - y * 0.12, size, size * 0.95), 6);
  }
  return puffs;
}

/** How many colours a cloud has, from the bottom of its folds to where the sun is. */
export const SHADES = 48;

/** The skin of the whole cloud. It takes a moment, so each size is made once. */
const cloud = spots => once(`cloud ${spots.length}`, () => {
  const puffs = heap(spots);
  // It is rosy below, and white where the sun comes.
  const paint = (x, y, z, up) => 0.56 * ease(-7, 0.5, y) + 0.34 * ease(-1, 14, y) + 0.1 * up;
  return { puffs, skins: skin(puffs, { cell: 0.5 + spots.length * 0.012, shades: SHADES, paint }) };
});

/** The skin of one of the small clouds beside it. */
const wisp = i => once(`wisp ${i}`, () => {
  const roll = dice(31 + i);
  const puffs = SMALL.map(puff => puff.map((v, axis) => (axis < 3 ? v + roll(-0.22, 0.22) : v * roll(0.9, 1.15))));
  return skin(puffs, { cell: 0.36, shades: SHADES, turn: FRONT, paint: (x, y, z, up) => 0.3 + 0.55 * ease(-1.3, 1.4, y) + 0.12 * up });
});

/** @param {{ across: number, near: number }[]} spots @param {number} height how far its berths are above the sea */
export function drawCloud(kit, spots, height) {
  const { skins, puffs } = cloud(spots);
  skins.forEach((geometry, i) => geometry && kit.mesh(`cloud.${i}`, geometry));
  // The skin has no back, so something inside it has to stop the light.
  for (const [x, y, z, wide, tall] of puffs) if (wide > 1.6) kit.ball('cloud.40', [wide * 0.86, tall * 0.86, wide * 0.86], [x, y, z], { detail: 1 });
  const size = oval(spots);
  const at = ([across, near], y = 0) => { const [x, z] = flat(across, near); return [x, y, z]; };
  const [moonX, moonY, moonZ] = at([size[0] * 0.62 + 2, -size[1] - 8], 9);
  kit.group({ at: [moonX, moonY, moonZ] }, moon);
  kit.light('light', 12, [moonX, 0, moonZ], { strength: 2.6, day: 0 });
  // By day light from everywhere fills its shadows. By night it glows along its edge.
  for (let i = 0; i < 9; i++) kit.light('fill', 24, i ? at(edge(size, (i / 8) * TAU, 4.5)) : [0, 0, 0], { strength: 0.14, day: 9.4 });
  const lamps = Math.round((size[0] + size[1]) / 2);
  for (let i = 0; i < lamps; i++) {
    kit.light(i % 2 ? 'rose' : 'lilac', 8.5, at(edge(size, mix(-2.1, 2.1, i / (lamps - 1)), 8)), { strength: 1.7, day: 0 });
  }
  // Small ones drift along its front, now nearer and now further away.
  for (const [i, [turn, y, scale]] of [[-1.15, -3.4, 1.15], [-0.62, -5.2, 0.9], [0.52, -4.6, 1.3]].entries()) {
    kit.moving({ at: at(edge(size, turn, 16), y), turn: FRONT, scale }, part => {
      wisp(i).forEach((geometry, tone) => geometry && part.mesh(`cloud.${tone}`, geometry));
      part.light(i % 2 ? 'rose' : 'lilac', 5.5, [0, 0, 0], { strength: 1.5, day: 0 });
    }, (part, seconds) => part.position.set(2.2 * Math.sin(seconds * 0.05), 0.35 * Math.sin(seconds * 0.31), 0));
  }
  whale(kit, seconds => at(edge(size, seconds * 0.042, 15), -2.6));
  kit.group({ at: at(edge(size, 1.22, 6), -0.9), turn: FRONT + 0.85 }, () => fall(kit, height));
}
