// Clouds. A cloud is a heap of puffs that melt into each other, and what is
// drawn is the one skin around them, as far as anybody can see it.
import { clamp, ease, FRONT, mix, solid, spot, STEEP } from './craft.js';

/** How far two puffs melt into each other. */
const MELT = 0.24;
/** Beyond this a puff has no say in where the skin is. */
const FAR = 4.5 * MELT;
/** What lies this deep in a fold of the skin gets less light. */
const FOLD = 0.6;

/** @typedef {number[]} Puff x, y and z of its middle, and how far it reaches in each direction */

/** The puffs of a small cloud, with a flat bottom. @type {Puff[]} */
export const SMALL = [
  [0, 0, 0, 1.7, 1.25, 1.5], [-1.7, -0.1, 0.1, 1.25, 0.95, 1.2], [1.65, -0.15, -0.1, 1.3, 0.95, 1.2], [-0.75, 0.85, -0.2, 1.15, 1.05, 1.1],
  [0.75, 0.75, 0, 1.2, 1, 1.1], [-2.6, -0.35, 0, 0.8, 0.62, 0.8], [2.6, -0.4, 0.1, 0.78, 0.6, 0.8], [0.1, -0.5, 0.8, 1.6, 0.7, 0.9], [-1.4, -0.55, 0.6, 1.1, 0.6, 0.8], [1.4, -0.55, 0.6, 1.1, 0.6, 0.8],
];

/**
 * The skin around these puffs, cut into bands of colour.
 * @param {Puff[]} puffs
 * @param {object} how
 * @param {number} how.cell how fine it is cut
 * @param {number} how.shades how many colours there are
 * @param {number} [how.turn] how far it is turned where it is drawn, in radians
 * @param {(x: number, y: number, z: number, up: number) => number} how.paint from 0, the first colour, to 1
 * @returns {object[]} a geometry for each colour, or null
 */
export function skin(puffs, { cell, shades, turn = 0, paint }) {
  const low = [0, 1, 2].map(axis => Math.min(...puffs.map(puff => puff[axis] - puff[axis + 3])) - 2 * cell);
  const [nx, ny, nz] = [0, 1, 2].map(axis => Math.ceil((Math.max(...puffs.map(puff => puff[axis] + puff[axis + 3])) - low[axis]) / cell) + 3);
  const value = new Float32Array(nx * ny * nz);
  // Which puffs matter around a spot, in boxes of this many cells.
  const box = 3;
  const [bx, by] = [Math.ceil(nx / box), Math.ceil(ny / box)];
  const near = new Map();
  const reach = 2 * FOLD;
  for (const puff of puffs) {
    const [px, py, pz, sx, sy, sz] = puff;
    const from = [0, 1, 2].map(axis => Math.max(0, Math.floor((puff[axis] - puff[axis + 3] - reach - low[axis]) / cell)));
    const to = [nx, ny, nz].map((n, axis) => Math.min(n - 1, Math.ceil((puff[axis] + puff[axis + 3] + reach - low[axis]) / cell)));
    for (let k = from[2]; k <= to[2]; k++) {
      const c = (low[2] + k * cell - pz) / sz;
      for (let j = from[1]; j <= to[1]; j++) {
        const b = (low[1] + j * cell - py) / sy;
        for (let i = from[0], at = i + nx * (j + ny * k); i <= to[0]; i++, at++) {
          const a = (low[0] + i * cell - px) / sx;
          const size = Math.sqrt(a * a + b * b + c * c);
          const far = size && (size * (size - 1)) / Math.sqrt((a / sx) ** 2 + (b / sy) ** 2 + (c / sz) ** 2);
          if (far < FAR) value[at] += Math.exp(-far / MELT);
        }
      }
    }
    for (let k = Math.floor(from[2] / box); k <= to[2] / box; k++) for (let j = Math.floor(from[1] / box); j <= to[1] / box; j++) for (let i = Math.floor(from[0] / box); i <= to[0] / box; i++) {
      const key = i + bx * (j + by * k);
      if (near.has(key)) near.get(key).push(puff);
      else near.set(key, [puff]);
    }
  }
  for (let at = 0; at < value.length; at++) value[at] = -MELT * Math.log(Math.max(value[at], 1e-9));

  /** How far a spot is from the skin, which way is out, and how deep in a fold it lies. */
  const seen = { far: 0, x: 0, y: 1, z: 0, fold: 0 };
  const look = (x, y, z) => {
    const key = Math.floor((x - low[0]) / cell / box) + bx * (Math.floor((y - low[1]) / cell / box) + by * Math.floor((z - low[2]) / cell / box));
    let [total, close, ox, oy, oz] = [1e-9, 0, 0, 0, 0];
    for (const [px, py, pz, sx, sy, sz] of near.get(key) ?? []) {
      const [a, b, c] = [(x - px) / sx, (y - py) / sy, (z - pz) / sz];
      const size = Math.sqrt(a * a + b * b + c * c);
      const steep = Math.sqrt((a / sx) ** 2 + (b / sy) ** 2 + (c / sz) ** 2);
      const far = size && (size * (size - 1)) / steep;
      close += Math.exp(-far / FOLD);
      if (far > FAR) continue;
      const share = Math.exp(-far / MELT);
      total += share;
      ox += (share * a) / sx / steep; oy += (share * b) / sy / steep; oz += (share * c) / sz / steep;
    }
    const size = Math.sqrt(ox * ox + oy * oy + oz * oz) || 1;
    seen.far = -MELT * Math.log(total);
    [seen.x, seen.y, seen.z] = [ox / size, oy / size, oz / size];
    seen.fold = Math.log2(Math.max(1, close));
  };

  // One corner in every cell that the skin goes through.
  const corners = [];
  const cornerOf = new Int32Array(value.length).fill(-1);
  const steps = [0, 1, nx, nx + 1, nx * ny, nx * ny + 1, nx * ny + nx, nx * ny + nx + 1];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const at = i + nx * (j + ny * k);
    let inside = 0;
    for (let step = 0; step < 8; step++) if (value[at + steps[step]] < 0) inside++;
    if (!inside || inside === 8) continue;
    let [count, x, y, z] = [0, 0, 0, 0];
    for (const [a, b] of edges) {
      const [from, to] = [value[at + steps[a]], value[at + steps[b]]];
      if (from < 0 === to < 0) continue;
      const share = from / (from - to);
      x += mix(a & 1, b & 1, share); y += mix((a >> 1) & 1, (b >> 1) & 1, share); z += mix(a >> 2, b >> 2, share);
      count++;
    }
    [x, y, z] = [low[0] + (i + x / count) * cell, low[1] + (j + y / count) * cell, low[2] + (k + z / count) * cell];
    // Onto the real skin, which the cells only come close to.
    for (let turn = 0; turn < 2; turn++) {
      look(x, y, z);
      const by = clamp(seen.far, -cell / 2, cell / 2);
      x -= by * seen.x; y -= by * seen.y; z -= by * seen.z;
    }
    look(x, y, z);
    // Light has a hard time getting into a fold, so there the skin looks away from the sun.
    const deep = ease(0.7, 2, seen.fold);
    const [wx, wy, wz] = [seen.x + deep * 0.3, seen.y - deep * 0.7, seen.z - deep * 0.4];
    const size = Math.hypot(wx, wy, wz) || 1;
    cornerOf[at] = corners.length;
    corners.push([x, y, z, wx / size, wy / size, wz / size, clamp(paint(x, y, z, seen.y), 0, 0.9999) * shades]);
  }

  const bands = Array.from({ length: shades }, () => []);
  const viewer = spot(FRONT - turn, Math.cos(STEEP), Math.sin(STEEP));
  const across = [[1, nx, nx * ny], [nx, nx * ny, 1], [nx * ny, 1, nx]];
  const apart = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const at = i + nx * (j + ny * k);
    for (const [along, u, v] of across) {
      const here = value[at] < 0;
      if (here === value[at + along] < 0) continue;
      const quad = [at - u - v, at - v, at, at - u].map(cell => corners[cornerOf[cell]]);
      if (!here) quad.reverse();
      const [a, b, c, d] = apart(quad[0], quad[2]) < apart(quad[1], quad[3]) ? quad : [quad[1], quad[2], quad[3], quad[0]];
      for (const triangle of [[a, b, c], [a, c, d]]) if (faces(triangle, viewer)) {
        const tone = bands[Math.floor((triangle[0][6] + triangle[1][6] + triangle[2][6]) / 3)];
        for (const corner of triangle) for (let axis = 0; axis < 6; axis++) tone.push(corner[axis]);
      }
    }
  }
  return bands.map(numbers => (numbers.length ? solid(numbers) : null));
}

/** Whether anybody can see it. The view sways a little, so what is nearly edge on counts as well. */
function faces([a, b, c], viewer) {
  const [ux, uy, uz, vx, vy, vz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2], c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const [x, y, z] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  return x * viewer[0] + y * viewer[1] + z * viewer[2] > -0.15 * Math.hypot(x, y, z);
}
