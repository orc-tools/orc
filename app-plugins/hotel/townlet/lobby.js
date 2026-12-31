// The furniture of the hotel, and the small things that are used all over it.
import { both, FRONT, spot, TAU, TURN } from './cast.js';

/**
 * Flat rectangles as one piece without a line around each of them, for the floors.
 * `kit.mesh` only reads corners and normals, so a plain object does.
 * @param {[number, number, number, number][]} list the middle, x and z, and the size of each
 */
export function flat(list) {
  const corners = list.flatMap(([x, z, w, d]) => {
    const [a, b, c, e] = [x - w / 2, x + w / 2, z - d / 2, z + d / 2];
    return [[a, e], [b, e], [b, c], [a, e], [b, c], [a, c]];
  });
  const read = at => ({ count: corners.length, getX: i => at(corners[i])[0], getY: i => at(corners[i])[1], getZ: i => at(corners[i])[2] });
  return { attributes: { position: read(([x, z]) => [x, 0, z]), normal: read(() => [0, 1, 0]) } };
}

/** Layers of inlay between the dance tiles and the shadows of the buildings. */
export function inlay(kit, color, layer, rectangles, look) {
  kit.mesh(color, flat(rectangles), [0, 0.027 + layer * 0.003, 0], look);
}

/** The boards around the pools and sun decks. */
export function boards(kit, x, z, width, depth) {
  const count = Math.round(depth / 0.48);
  inlay(kit, 'wood', 0, [[x, z, width, depth]], { shade: 1.26 });
  inlay(kit, 'beam', 1, Array.from({ length: count - 1 }, (_, i) => [x, z + depth * ((i + 1) / count - 0.5), width, 0.045]));
}

// ── Letters ──────────────────────────────────────────────────────────────────────────────────────

/** The letters of the theme's own typeface that a hotel needs. */
const LETTERS = {
  C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
};

/** The blocks a letter is made of, as few as possible: [x, y, width, height]. */
function strokes(rows) {
  const left = rows.map(row => [...row].map(dot => dot === '#'));
  const list = [];
  rows.forEach((row, y) => [...row].forEach((_, x) => {
    if (!left[y][x]) return;
    let [w, h] = [1, 1];
    while (left[y][x + w]) w++;
    while (w === 1 && left[y + h]?.[x] && !left[y + h][x + 1]) h++;
    for (let i = 0; i < h; i++) left[y + i].fill(false, x, x + w);
    list.push([x, y, w, h]);
  }));
  return list;
}

/** Blocks of one picture, in dots with y up, that face +z: some depth, and a clean front without lines. */
function relief(kit, color, blocks, dot, look) {
  for (const [x, y, w, h] of blocks) kit.box(color, [w * dot, h * dot, dot * 1.4], [(x + w / 2) * dot, y * dot, 0], { ...look, shade: 0.72 });
  kit.mesh(color, flat(blocks.map(([x, y, w, h]) => [(x + w / 2) * dot, -(y + h / 2) * dot, w * dot, h * dot])), [0, 0, dot * 0.7 + 0.012], { tilt: TURN, ...look });
}

/** A word that stands on y = 0 and faces +z, or hangs down letter by letter from it. */
export function word(kit, text, color, dot, { down = false, ...look } = {}) {
  relief(kit, color, [...text].flatMap((letter, i) => {
    const [left, top] = down ? [-2.5, -i * 8.4] : [i * 6 - text.length * 3 + 0.5, 7];
    return strokes(LETTERS[letter]).map(([x, y, w, h]) => [left + x, top - y - h, w, h]);
  }), dot, look);
}

/** The star of the theme, eleven dots wide. */
const STAR = [[5, 8, 1, 3], [4, 7, 3, 1], [0, 6, 11, 1], [1, 5, 9, 1], [2, 4, 7, 1], [3, 2, 5, 2], [2, 1, 3, 1], [6, 1, 3, 1], [2, 0, 2, 1], [7, 0, 2, 1]];

/** A star of this size in its outline. It stands on `at` and leans back, towards whoever looks down at it. */
export function star(kit, color, size, at, { lean = 0.3, ...look } = {}) {
  const dot = size / 11;
  const grown = by => flat(STAR.map(([x, y, w, h]) => [(x + w / 2 - 5.5) * dot, -(y + h / 2) * dot, (w + by) * dot, (h + by) * dot]));
  kit.group({ at, tilt: -lean }, () => {
    kit.mesh('outline', grown(1), [0, 0, 0], { tilt: TURN });
    kit.mesh(color, grown(0), [0, 0, 0.02], { tilt: TURN, ...look });
  });
}

// ── The lobby ────────────────────────────────────────────────────────────────────────────────────

/** A palm in a pot, its leaves in steps. */
export function palm(kit, size) {
  kit.group({ scale: size }, () => {
    kit.box('clay', [0.5, 0.42, 0.5]);
    kit.box('clay', [0.62, 0.12, 0.62], [0, 0.4, 0], { shade: 1.15 });
    kit.box('trunk', [0.12, 0.72, 0.12], [0, 0.5, 0]);
    kit.group({ at: [0, 1.16, 0], sway: 0.03 }, () => {
      for (let i = 0; i < 6; i++) {
        kit.group({ turn: (i / 6) * TAU + 0.3 }, () => {
          const leaf = `leaf.${i % 2}`;
          kit.box(leaf, [0.42, 0.09, 0.2], [0.24, 0.08, 0]);
          kit.box(leaf, [0.32, 0.09, 0.22], [0.56, -0.02, 0], { shade: 0.94 });
          kit.box(leaf, [0.16, 0.24, 0.18], [0.76, -0.22, 0], { shade: 0.86 });
        });
      }
      kit.box('leaf.1', [0.2, 0.42, 0.2], [0, 0.06, 0], { shade: 1.1 });
    });
  });
}

/** A blue sofa that faces +z. */
export function sofa(kit, wide) {
  kit.box('blue', [wide, 0.28, 0.72], [0, 0.08, 0]);
  kit.box('blue', [wide, 0.72, 0.22], [0, 0.08, -0.34], { shade: 1.12 });
  both(side => {
    kit.box('azure', [wide / 2 - 0.2, 0.14, 0.52], [side * (wide / 4 - 0.08), 0.36, 0.06]);
    kit.box('blue', [0.2, 0.48, 0.76], [side * (wide / 2 - 0.02), 0.08, 0.02], { shade: 0.9 });
  });
}

/** A standing lamp. By night it lights the floor a little. */
export function lamp(kit, tall) {
  kit.box('enamel', [0.46, 0.1, 0.46]);
  kit.box('brass', [0.32, 0.1, 0.32], [0, 0.1, 0]);
  kit.box('brass', [0.1, tall - 0.56, 0.1], [0, 0.2, 0]);
  kit.box('brass', [0.56, 0.07, 0.56], [0, tall - 0.5, 0]);
  kit.box('shade', [0.48, 0.36, 0.48], [0, tall - 0.43, 0], { lit: 'glim' });
  kit.box('enamel', [0.54, 0.08, 0.54], [0, tall - 0.07, 0]);
  kit.box('brass', [0.16, 0.1, 0.16], [0, tall, 0]);
  kit.light('light', 2.2, [0, 0.8, 0], { strength: 0.42, day: 0 });
}

const CASES = [['brown', 0.62, 0.44, 0.34], ['blue', 0.5, 0.36, 0.28], ['livery', 0.56, 0.3, 0.3]];

/** A strapped suitcase, lying down or up on its end. */
export function suitcase(kit, kind = 0) {
  const [color, w, h, d] = CASES[kind % CASES.length];
  kit.box(color, [w, h, d]);
  both(side => kit.box('brass', [0.08, h + 0.02, d + 0.02], [side * w * 0.27, 0, 0]));
  kit.box('suit', [0.2, 0.07, 0.08], [0, h, 0]);
}

/** Suitcases on top of each other. */
export function luggage(kit, count) {
  let y = 0;
  for (let i = 0; i < count; i++) {
    kit.group({ at: [kit.random(-0.05, 0.05), y, 0], turn: kit.random(-0.2, 0.2) }, () => suitcase(kit, i));
    y += CASES[i % CASES.length][2];
  }
}

/** Something brass that stands on the floor and holds a rope, a flag or a light. */
export function pole(kit, at, tall, thick = 0.09) {
  kit.group({ at }, () => {
    kit.post('brass', [0.2, 0.08], [0, 0, 0], { sides: 8 });
    kit.post('brass', [thick / 2, tall], [0, 0.04, 0], { sides: 6 });
    kit.ball('brass', thick * 1.2, [0, tall + thick, 0], { detail: 0 });
  });
}

/** A rope that sags between two points. */
export function rope(kit, color, from, to, thick, sag) {
  const at = share => from.map((v, i) => v + (to[i] - v) * share - (i === 1 ? Math.sin(share * Math.PI) * sag : 0));
  for (let i = 0; i < 4; i++) kit.bar(color, at(i / 4), at((i + 1) / 4), thick);
}

/** A brass key, standing on its tip and facing +z, with its tag on the ring. */
export function key(kit, tag) {
  kit.ring('brass', [0.2, 0.17], [0, 0.86, 0], { tilt: TURN, sides: 8 });
  kit.box('brass', [0.1, 0.66, 0.1], [0, 0.04, 0]);
  kit.box('brass', [0.2, 0.09, 0.1], [0.14, 0.06, 0]);
  kit.box('brass', [0.15, 0.09, 0.1], [0.12, 0.24, 0]);
  kit.bar('suit', [-0.18, 0.84, 0.05], [-0.34, 0.76, 0.07], 0.04);
  kit.box(tag, [0.26, 0.4, 0.07], [-0.36, 0.38, 0.07]);
}

/** A front desk with a star on it, this wide and this deep. It faces +z. */
export function desk(kit, wide, deep) {
  kit.box('beam', [wide, 0.96, deep]);
  kit.box('brass', [wide + 0.08, 0.08, deep + 0.08], [0, 0.06, 0]);
  kit.box('brass', [wide + 0.08, 0.06, deep + 0.08], [0, 0.9, 0]);
  kit.box('paper', [wide + 0.14, 0.1, deep + 0.14], [0, 0.96, 0]);
  for (let x = 0.72; x < wide / 2 - 0.3; x += 0.7) both(side => kit.box('wood', [0.5, 0.62, 0.06], [side * x, 0.2, deep / 2]));
  kit.box('enamel', [0.78, 0.76, 0.08], [0, 0.14, deep / 2]);
  star(kit, 'brass', 0.6, [0, 0.22, deep / 2 + 0.05], { lean: 0 });
}

/** The bell on every front desk. */
export function bell(kit, color = 'brass', look = {}) {
  kit.post('suit', [0.56, 0.12], [0, 0, 0], { sides: 12 });
  kit.dome(color, [0.5, 0.44], [0, 0.12, 0], { sides: 12, detail: 3, ...look });
  // Where the light catches it.
  kit.box('paper', [0.07, 0.2, 0.05], [-0.13, 0.28, 0.4], { tilt: -0.62, turn: -0.3 });
  kit.post('brass', [0.07, 0.12], [0, 0.54, 0], { sides: 8 });
  kit.post('brass', [0.14, 0.08], [0, 0.64, 0], { sides: 8 });
}

/** The brass trolley of a hotel, 1.7 long, with a rail to hang coats on. */
export function trolley(kit) {
  kit.box('brass', [1.16, 0.12, 1.76], [0, 0.24, 0]);
  kit.box('carpet', [1.02, 0.06, 1.62], [0, 0.35, 0]);
  both(side => {
    for (const z of [-0.68, 0.68]) kit.post('suit', [0.15, 0.12], [side * 0.44 - 0.06, 0.15, z], { lean: -TURN, sides: 8 });
    for (const z of [-0.8, 0.8]) {
      kit.bar('brass', [side * 0.5, 0.36, z], [side * 0.5, 1.5, z], 0.08);
      kit.bar('brass', [side * 0.5, 1.5, z], [side * 0.2, 1.84, z * 0.42], 0.08);
      kit.bar('brass', [side * 0.2, 1.84, z * 0.42], [0, 1.9, 0], 0.08);
    }
  });
  kit.ball('brass', 0.12, [0, 1.98, 0], { detail: 0 });
}

/** A flying carpet, this wide and this long. It carries on y = 0, flies to +z and has its front edge up. */
export function carpet(kit, wide, long) {
  kit.box('brass', [wide, 0.05, long], [0, -0.06, 0]);
  kit.box('blue', [wide - 0.16, 0.06, long], [0, -0.06, 0]);
  kit.box('gold', [wide * 0.42, 0.02, wide * 0.42], [0, -0.01, 0], { turn: FRONT });
  both(end => kit.group({ at: [0, -0.03, end * long / 2], tilt: -0.5 }, () => {
    kit.box('blue', [wide, 0.06, 0.3], [0, -0.03, end * 0.14]);
    kit.box('brass', [wide, 0.07, 0.09], [0, -0.035, end * 0.2]);
    for (let i = 0; i < 5; i++) kit.box('brass', [0.07, 0.05, 0.16], [(i / 4 - 0.5) * (wide - 0.1), -0.03, end * 0.34]);
  }));
}

/** A parasol, and a lounger under it. */
export function parasol(kit, color, tall) {
  kit.bar('paper', [0, 0, 0], [0, tall, 0], 0.07);
  for (let i = 0; i < 8; i++) {
    const [a, b] = [spot((i / 8) * TAU, 0.95), spot(((i + 1) / 8) * TAU, 0.95)];
    kit.slab(i % 2 ? 'paper' : color, [[0, 0], [a[0], a[2]], [b[0], b[2]]], 0.1, [0, tall - 0.26, 0]);
  }
  kit.hip(color, [0.7, 0.24, 0.7], [0, tall - 0.18, 0]);
}

export function lounger(kit, color) {
  kit.box('paper', [0.56, 0.1, 1], [0, 0.16, 0.2]);
  kit.box(color, [0.42, 0.06, 0.96], [0, 0.26, 0.2]);
  kit.group({ at: [0, 0.18, -0.28], tilt: -0.6 }, () => {
    kit.box('paper', [0.56, 0.62, 0.1]);
    kit.box(color, [0.42, 0.56, 0.06], [0, 0.02, 0.07]);
  });
  both(side => { for (const z of [-0.2, 0.62]) kit.box('metal', [0.07, 0.18, 0.07], [side * 0.22, 0, z]); });
}

/** A balloon on its string, which starts at [0, 0, 0]. */
export function balloon(kit, color, [x, y, z], look = {}) {
  kit.bar('paper', [0, 0, 0], [x, y - 0.4, z], 0.035);
  kit.box(color, [0.13, 0.1, 0.13], [x, y - 0.5, z], look);
  kit.ball(color, [0.38, 0.46, 0.38], [x, y, z], { detail: 2, smooth: true, ...look });
  kit.ball('paper', [0.06, 0.11, 0.05], [x - 0.14, y + 0.2, z + 0.29], { lean: 0.5, smooth: true });
}

/** A bubble that somebody talks in, with its tail at [0, 0, 0]. */
export function bubble(kit, color, look = {}) {
  kit.box(color, [1.6, 0.92, 0.22], [0.2, 0.3, 0], look);
  kit.box(color, [0.42, 0.18, 0.22], [-0.16, 0.13, 0], look);
  kit.box(color, [0.22, 0.16, 0.22], [-0.22, 0, 0], look);
}
