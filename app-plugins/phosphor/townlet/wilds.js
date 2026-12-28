// What grows where nobody works: binary trees, hills out of a wireframe and
// games that nobody finished. All of it is in thin, dim lines, so that a plot
// with a run on it always stands out.
import { block, FAINT, floor, geometry, quad, spot, TAU, wire } from './craft.js';
import { bug } from './things.js';

// ── Small ────────────────────────────────────────────────────────────────────────────────────────

/** The limbs and leaves of a tree that splits in two this many times. */
function split(times) {
  const [limbs, leaves] = [[], []];
  const grow = ([x, y, z], wide, high, left) => {
    const top = [x, y + high, z];
    limbs.push([[x, y, z], top]);
    if (!left) return void leaves.push(top);
    for (const side of [-1, 1]) {
      const at = left % 2 ? [x + side * wide, top[1], z] : [x, top[1], z + side * wide];
      limbs.push([top, at]);
      grow(at, wide * 0.6, high * 0.74, left - 1);
    }
  };
  grow([0, 0, 0], 0.5, 0.66, times);
  return { limbs, leaves };
}
const TREES = [split(2), split(3)];

/** A binary tree, up to 2 tall at size 1. */
export function tree(kit, size = 1, splits = kit.pick([0, 1, 1])) {
  const { limbs, leaves } = TREES[splits];
  kit.group({ scale: size, sway: 0.006 }, () => {
    wire(kit, FAINT, limbs, 0.06, { glow: 1 });
    leaves.forEach(([x, y, z], i) => kit.box('leaf', splits ? [0.27, 0.27, 0.27] : [0.4, 0.4, 0.4], [x, y - 0.04, z], { shade: 0.92 + (i % 3) * 0.08 }));
  });
}

/** Cursors that somebody left behind, like stones. */
function cursors(kit) {
  for (const [x, z, high] of [[0, 0, 0.72], [0.46, 0.12, 0.4], [-0.32, 0.36, 0.22]]) block(kit, 'leaf', [0.34, high, 0.34], [x, 0, z], { pen: FAINT });
}

/** A stack. What came last leaves first. */
function stack(kit) {
  for (let i = 0; i < 4; i++) block(kit, 'leaf', [0.72, 0.13, 0.72], [0, i * 0.17 + (i > 2 ? 0.26 : 0), 0], { pen: FAINT, turn: i > 2 ? 0.3 : 0 });
}

/** A list. Each block knows where the next one is. */
function list(kit) {
  const nodes = [[-0.62, -0.2], [0, 0.22], [0.6, -0.16]];
  wire(kit, FAINT, [nodes.map(([x, z]) => [x, 0.16, z])], 0.05, { glow: 1 });
  for (const [x, z] of nodes) block(kit, 'leaf', [0.36, 0.32, 0.36], [x, 0, z], { pen: FAINT });
}

const beetle = kit => kit.group({ scale: 0.8 }, () => bug(kit, { color: 'leaf', pen: FAINT, eyes: 'pen' }));

const small = [tree, tree, tree, tree, cursors, stack, list, beetle];

// ── Large ────────────────────────────────────────────────────────────────────────────────────────

/** How many squares a hill has along each side, and how wide all of them are. */
const [CELLS, SPAN] = [8, 4.4];
/** A few hills: where each top lies, how high it is and how wide. */
const RANGES = [
  [[-0.4, -0.3, 2.3, 1.15], [1.05, 0.5, 1.2, 0.8]],
  [[0.5, -0.6, 1.7, 1], [-0.8, 0.4, 2, 0.95], [0.9, 1, 0.7, 0.6]],
];

/** The hill of a wireframe: a surface that hides what is behind it, with a line along each row and column. */
function hills(kit) {
  const kind = kit.pick([0, 1]);
  const at = (i, j, up = 0) => {
    const [x, z] = [i, j].map(n => (n / CELLS - 0.5) * SPAN);
    const edge = Math.min(1, Math.min(i, j, CELLS - i, CELLS - j) / 1.6);
    return [x, up + 0.02 + edge * RANGES[kind].reduce((sum, [px, pz, high, wide]) => sum + high * Math.exp(-((x - px) ** 2 + (z - pz) ** 2) / wide ** 2), 0), z];
  };
  const rows = Array.from({ length: CELLS + 1 }, (_, i) => i);
  kit.mesh('leaf', geometry(`hills ${kind}`, () => Array.from({ length: CELLS ** 2 }, (_, k) => {
    const [i, j] = [k % CELLS, Math.floor(k / CELLS)];
    return quad(at(i, j + 1), at(i + 1, j + 1), at(i + 1, j), at(i, j));
  }).flat()));
  wire(kit, FAINT, [...rows.map(i => rows.map(j => at(i, j, 0.015))), ...rows.map(j => rows.map(i => at(i, j, 0.015)))], 0.035, { glow: 1 });
}

/** The maze that one line of BASIC prints: 10 PRINT CHR$(205.5+RND(1)); : GOTO 10. */
function maze(kit) {
  const [cells, wide, high] = [9, 0.46, 0.3];
  const kind = kit.pick([0, 1]);
  const turns = Array.from({ length: cells ** 2 }, (_, i) => Math.abs(Math.sin((i + 1) * (78.233 + kind * 9.7)) * 43758.5453) % 1 > 0.5);
  const walls = turns.map((left, i) => {
    const [x, z] = [(i % cells - cells / 2) * wide, (Math.floor(i / cells) - cells / 2) * wide];
    return left ? [[x, 0, z], [x + wide, 0, z + wide]] : [[x + wide, 0, z], [x, 0, z + wide]];
  });
  block(kit, 'roof', [cells * wide + 0.3, 0.06, cells * wide + 0.3], [0, 0, 0], { pen: FAINT });
  kit.mesh('leaf', geometry(`maze ${kind}`, () => walls.flatMap(([[ax, , az], [bx, , bz]]) => {
    const [low, top] = [0.06, 0.06 + high];
    return [...quad([ax, low, az], [bx, low, bz], [bx, top, bz], [ax, top, az]), ...quad([bx, low, bz], [ax, low, az], [ax, top, az], [bx, top, bz])];
  })));
  wire(kit, FAINT, walls.map(ends => ends.map(([x, , z]) => [x, 0.06 + high, z])), 0.07, { glow: 1 });
}

/** A game for two, with nobody to play it. The bats never miss. */
function pong(kit) {
  const [wide, deep] = [3.9, 2.7];
  block(kit, 'roof', [wide, 0.12, deep], [0, 0, 0], { pen: FAINT });
  for (const z of [-1, 1]) floor(kit, FAINT, [wide - 0.3, 0.07], [0, 0.13, z * (deep / 2 - 0.14)]);
  for (let i = -3; i <= 3; i++) floor(kit, FAINT, [0.07, 0.18], [0, 0.13, i * 0.34]);
  /** Where the ball is after this many seconds, from -1 to 1 both ways. */
  const back = t => Math.abs(((t % 4) + 4) % 4 - 2) - 1;
  const [reach, side] = [wide / 2 - 0.42, deep / 2 - 0.42];
  kit.moving({ at: [0, 0.12, 0] }, ball => ball.box('pen', [0.2, 0.2, 0.2], [0, 0, 0], { glow: 1 }), (ball, t) => {
    ball.position.set(back(t * 0.5) * reach, 0, back(t * 0.31) * side);
  });
  kit.moving({ at: [0, 0.12, 0] }, bats => {
    for (const x of [-1, 1]) bats.box(FAINT, [0.16, 0.26, 0.74], [x * (reach + 0.2), 0, 0], { glow: 1 });
  }, (bats, t) => {
    bats.position.z = back(t * 0.31) * side * 0.72;
  });
}

/** The teapot that everybody draws first in three dimensions. */
function teapot(kit) {
  block(kit, 'roof', [2.9, 0.2, 2.9], [0, 0, 0], { pen: FAINT });
  kit.group({ at: [0, 0.2, 0] }, () => {
    kit.spun('leaf', [[0.72, 0], [1.05, 0.24], [1.16, 0.6], [1, 1], [0.7, 1.24]], [0, 0, 0], { sides: 14 });
    kit.spun('leaf', [[0.74, 1.24], [0.6, 1.42], [0.2, 1.54], [0.001, 1.56]], [0, 0, 0], { sides: 14 });
    kit.ball('leaf', 0.15, [0, 1.68, 0], { detail: 1 });
    [[[0.95, 0.42, 0], [1.42, 0.62, 0], 0.4], [[1.42, 0.62, 0], [1.82, 1.18, 0], 0.26]].forEach(([from, to, thick]) => kit.bar('leaf', from, to, thick, { sides: 8 }));
    const grip = [[-0.98, 1, 0], [-1.5, 1.04, 0], [-1.66, 0.72, 0], [-1.4, 0.38, 0], [-1.06, 0.34, 0]];
    grip.slice(1).forEach((to, i) => kit.bar('leaf', grip[i], to, 0.16, { sides: 6 }));
  });
}

/** Many trees, which is what grows when everything splits in two. */
function grove(kit) {
  for (let i = 0; i < 5; i++) {
    const [x, , z] = spot((i / 5) * TAU, 1.35);
    kit.group({ at: [x, 0, z] }, () => tree(kit, 0.9 + (i % 2) * 0.3, i % 2));
  }
  kit.group({ at: [0, 0, 0] }, () => tree(kit, 1.5, 1));
}

const large = [hills, hills, hills, maze, pong, teapot, grove];

export function wild(kit, { room }) {
  if (room > 1.6) return void kit.pick(large)(kit);
  const draw = kit.pick(small);
  if (draw === tree) tree(kit, room * 0.95);
  else draw(kit);
}
