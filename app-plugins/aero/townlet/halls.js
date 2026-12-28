// What a run lives in above the clouds: a tower of glass, a tower of pearls, or a
// stack of windows. Each gets something new at every level, and stands on y = 0.
import { crate, drawPlanLines as draft } from '/js/townlet-draft.js';
import { circle, face, FRONT, round, shine, spot, TURN, UP } from './cast.js';

/** How a window looks: lit when somebody is at work, and only glass when not. */
const lit = busy => ({ lit: busy });

/** The light that slides over a wall of glass that looks to +z: two slanted stripes, a wide one and a thin one. */
function gleam(kit, wide, tall, at, turn) {
  kit.group({ at, turn }, () => {
    const lean = Math.min(wide * 0.5, tall * 0.42);
    for (const [from, to] of [[-0.44, -0.06], [0.03, 0.13]]) {
      const [left, right] = [from * wide, to * wide];
      face(kit, 'gloss', [[left, 0], [right, 0], [Math.min(wide / 2, right + lean), tall], [Math.min(wide / 2 - 0.02, left + lean), tall]], 0.012, [0, 0, 0], { clear: 0.66 });
    }
  });
}

/**
 * A few floors of glass with white between them. It looks out to +z and +x.
 * @param {number[]} size width, height of one floor, depth
 */
function floors(kit, [x, y, z], [wide, tall, deep], count, busy, { from = 0, cut = 0.16 } = {}) {
  for (let i = from; i < count; i++) {
    const low = y + i * tall;
    kit.box('roof', [wide, tall - 0.06, deep], [x, low, z], { round: cut, shade: 0.9 + (i / Math.max(4, count)) * 0.3 });
    kit.box('wall', [wide + 0.12, 0.09, deep + 0.12], [x, low + tall - 0.09, z]);
    // Not every office is in use, but there is always somebody in the one on the corner.
    kit.box('glass', [cut * 1.4 - 0.06, tall - 0.3, 0.05], [x + wide / 2 - cut / 2, low + 0.12, z + deep / 2 - cut / 2], { turn: FRONT, ...lit(busy) });
    for (const [across, turn, size, out] of [[wide, 0, wide, deep / 2], [deep, TURN, deep, wide / 2]]) {
      const rooms = Math.max(2, Math.round(across / 0.42));
      kit.group({ at: [x + (turn ? out : 0), low, z + (turn ? 0 : out)], turn }, () => {
        for (let k = 0; k < rooms; k++) {
          const step = (size - cut * 2) / rooms;
          kit.box('glass', [step - 0.06, tall - 0.3, 0.05], [(k - (rooms - 1) / 2) * step, 0.12, 0], { ...lit(busy && kit.chance(0.72)), shade: kit.random(0.94, 1.12) });
        }
      });
    }
  }
}

/** A round tree of the kind that only grows on roofs. */
function shrub(kit, [x, y, z], size, color = 'leaf') {
  kit.post('trunk', [0.035, size * 0.7], [x, y, z], { sides: 5 });
  kit.ball(color, size * 0.6, [x, y + size, z], { smooth: true });
  kit.ball(color, [size * 0.38, size * 0.26, size * 0.38], [x, y + size * 1.4, z], { detail: 0, smooth: true, shade: 1.26 });
}

/** A lawn on a roof, with a rail of glass around it. */
function terrace(kit, [x, y, z], [wide, deep], trees) {
  kit.box('meadow', [wide - 0.1, 0.06, deep - 0.1], [x, y, z]);
  kit.box('pane', [wide, 0.2, 0.04], [x, y, z + deep / 2 - 0.02], { clear: 0.35 });
  kit.box('pane', [0.04, 0.2, deep], [x + wide / 2 - 0.02, y, z], { clear: 0.35 });
  trees.forEach(([dx, dz, size], i) => shrub(kit, [x + dx, y + 0.04, z + dz], size, `leaf.${i % 3}`));
}

/** The way in. It looks to +z. */
function entrance(kit, at, turn, busy) {
  kit.group({ at, turn }, () => {
    kit.box('wall', [0.86, 0.92, 0.12], [0, 0, 0], { round: 0.05 });
    kit.box('glass', [0.62, 0.76, 0.1], [0, 0, 0.05], lit(busy));
    kit.box('wall', [0.05, 0.76, 0.05], [0, 0, 0.1]);
    kit.box('wall', [1.1, 0.07, 0.6], [0, 0.94, 0.24], { round: 0.03 });
    kit.box('rim', [0.94, 0.05, 0.5], [0, 0, 0.34]);
  });
}

/** An orb with a light in it, for the top of something. */
function beacon(kit, at, size, busy) {
  kit.ball('aqua', size, at, { smooth: true, ...(busy ? { glow: 0.9 } : {}) });
  shine(kit, [size * 0.4, size * 0.24, size * 0.3], [at[0], at[1] + size * 0.6, at[2] + size * 0.5]);
}

/** A pearl big enough to live in, with a row of windows around its middle. */
function orb(kit, at, size, busy) {
  const large = size > 0.5;
  const sides = large ? 20 : 12;
  kit.group({ at }, () => {
    round(kit, 'roof', [size, size], [0, 0, 0], { sides, rows: large ? 6 : 3 });
    const wide = y => Math.sqrt(1 - y * y) * size + 0.03;
    kit.post('glass', [wide(-0.2), size * 0.36, wide(0.16)], [0, size * -0.2, 0], { sides, ...lit(busy) });
    for (const y of [-0.24, 0.14]) kit.post('wall', [wide(y) + 0.03, 0.07], [0, size * y, 0], { sides });
    if (large) circle(12, angle => kit.bar('wall', spot(angle, wide(-0.2), size * -0.2), spot(angle, wide(0.16), size * 0.16), 0.05));
    kit.group({ turn: FRONT }, () => kit.dome('gloss', [size * 0.76, size * 0.5], [0, size * 0.54, size * 0.14], { sides: large ? 14 : 9, detail: large ? 3 : 2, smooth: true, clear: 0.6 }));
  });
}

/** What can be on a page. Each gets the width and the height that it may fill, and draws from its lower left corner. */
const pages = {
  // Lines of writing. From far away they are floors.
  text(kit, wide, tall, busy) {
    const count = Math.max(2, Math.round(tall / 0.34));
    for (let i = 0; i < count; i++) {
      const y = tall - (i + 0.6) * (tall / count);
      kit.box('tint', [0.18, 0.18, 0.04], [0.12, y, 0]);
      const long = (wide - 0.46) * kit.random(0.55, 1);
      kit.box('glass', [long, 0.13, 0.04], [0.36 + long / 2, y + 0.02, 0], lit(busy));
    }
  },
  // The picture that came with it.
  picture(kit, wide, tall) {
    kit.box('sheen', [wide, tall, 0.02], [wide / 2, 0, 0]);
    kit.ball('gold', [0.2, 0.2, 0.04], [wide * 0.76, tall * 0.76, 0.02], { smooth: true, glow: 0.4 });
    const hill = (from, to, high, color) => face(kit, color, [[from, 0], ...Array.from({ length: 7 }, (_, i) => [from + ((i + 0.5) / 7) * (to - from), Math.sin(((i + 0.5) / 7) * Math.PI) * high]), [to, 0]], 0.03, [0, 0, 0.01]);
    hill(wide * 0.2, wide, tall * 0.5, 'leaf.2');
    hill(0, wide * 0.74, tall * 0.36, 'meadow');
  },
  // Numbers that went up.
  chart(kit, wide, tall, busy) {
    const count = Math.round(wide / 0.32);
    for (let i = 0; i < count; i++) kit.box(i % 2 ? 'aqua' : 'glass', [0.2, tall * (0.24 + (i / count) * 0.56 + kit.random(0, 0.16)), 0.05], [(i + 0.5) * (wide / count), 0, 0], lit(busy));
    kit.box('tint', [wide, 0.05, 0.06], [wide / 2, 0, 0]);
  },
};

/** A window as tall as a house. It looks to +z. */
export function screen(kit, at, [wide, tall], page, busy) {
  const deep = 0.44;
  kit.group({ at }, () => {
    kit.box('roof', [wide, tall, deep], [0, 0, 0], { round: 0.1 });
    // The bar at the top is lighter in its upper half, like everything here.
    kit.box('sheen', [wide - 0.16, 0.12, 0.03], [0, tall - 0.2, deep / 2]);
    kit.box('close', [0.36, 0.2, 0.05], [wide / 2 - 0.3, tall - 0.27, deep / 2]);
    for (const lean of [-0.78, 0.78]) kit.box('gloss', [0.17, 0.04, 0.03], [wide / 2 - 0.3, tall - 0.19, deep / 2 + 0.04], { lean });
    for (const x of [0.6, 0.8]) kit.box('rim', [0.15, 0.15, 0.04], [wide / 2 - x, tall - 0.25, deep / 2]);
    kit.box('page', [wide - 0.24, tall - 0.46, 0.04], [0, 0.12, deep / 2]);
    kit.group({ at: [-(wide - 0.44) / 2, 0.22, deep / 2 + 0.04] }, () => pages[page](kit, wide - 0.44, tall - 0.66, busy));
  });
  gleam(kit, wide - 0.3, tall - 0.5, [at[0], at[1] + 0.14, at[2] + deep / 2 + 0.1], 0);
}

export const halls = [
  // A tower of glass, and gardens on its roofs.
  (kit, level, busy) => {
    const [main, side] = [[0, 0, 2, 4, 4, 6][level], [0, 0, 0, 2, 4, 4][level]];
    kit.box('wall', [3.5, 0.14, 3.1], [0, 0, 0], { round: 0.06 });
    floors(kit, [0, 0.14, 0], [3.1, 0.92, 2.7], 1, busy, { cut: 0.3 });
    entrance(kit, [0.5, 0.12, 1.42], 0, busy);
    if (level < 2) {
      terrace(kit, [0, 1.06, 0], [3.1, 2.7], [[-0.9, -0.5, 0.42], [-0.2, 0.3, 0.34], [0.8, -0.3, 0.46], [0.95, 0.75, 0.3]]);
      kit.box('wall', [0.9, 0.3, 0.7], [-0.6, 1.06, 0.55], { round: 0.05 });
      return;
    }
    terrace(kit, [0, 1.06, 0], [3.1, 2.7], level < 3 ? [[1.1, 0.9, 0.36], [1.1, -0.2, 0.46], [0.9, -0.9, 0.36]] : [[1.2, 1, 0.34], [0.5, 1.02, 0.28]]);
    floors(kit, [-0.55, 1.06, -0.25], [1.7, 0.72, 1.7], main, busy);
    gleam(kit, 1.5, main * 0.72 - 0.1, [-0.55, 1.1, 0.64], 0);
    gleam(kit, 1.5, main * 0.72 - 0.1, [0.34, 1.1, -0.25], TURN);
    const top = 1.06 + main * 0.72;
    if (side) {
      floors(kit, [0.98, 1.06, -0.55], [1, 0.72, 1.2], side, busy);
      terrace(kit, [0.98, 1.06 + side * 0.72, -0.55], [1, 1.2], [[-0.1, -0.2, 0.36], [0.2, 0.3, 0.26]]);
    }
    if (level === 4) {
      // A bridge between the two, for whoever is in a hurry.
      kit.box('pane', [0.5, 0.36, 0.5], [0.38, 2.6, 0.24], { clear: 0.2 });
      kit.box('wall', [0.56, 0.06, 0.56], [0.38, 2.94, 0.24]);
    }
    if (level < 5) return terrace(kit, [-0.55, top, -0.25], [1.7, 1.7], [[-0.35, -0.3, 0.4], [0.4, 0.1, 0.32]]);
    // A crown that leans into the wind.
    kit.box('wall', [1.5, 0.12, 1.5], [-0.55, top, -0.25], { round: 0.05 });
    kit.group({ at: [-0.55, top + 0.1, -0.25], turn: TURN }, () => kit.wedge('roof', [1.3, 0.95, 1.3], [0, 0, 0], { shade: 1.2 }));
    kit.bar('wall', [-1, top + 0.6, -0.3], [-1, top + 1.7, -0.3], 0.07, { sides: 6 });
    beacon(kit, [-1, top + 1.76, -0.3], 0.17, busy);
  },
  // Pearls on a string, with rooms in them.
  (kit, level, busy) => {
    kit.post('wall', [2, 0.14], [0, 0, 0], { sides: 26 });
    kit.post('aqua', [1.78, 0.15], [0, 0, 0], { sides: 26 });
    kit.post('wall', [1.36, 0.2], [0, 0, 0], { sides: 22 });
    kit.post('glass', [0.86, 0.72], [0, 0.18, 0], { sides: 16, ...lit(busy) });
    circle(8, angle => kit.box('wall', [0.06, 0.72, 0.06], spot(angle, 0.86, 0.18)));
    kit.post('wall', [1.06, 0.1], [0, 0.88, 0], { sides: 24 });
    circle(3, angle => kit.bar('wall', spot(angle, 1.62, 0.1), spot(angle, 0.34, 2.3), 0.2, { sides: 8 }), FRONT + TURN * 0.68);
    kit.post('roof', [0.34, 1.1], [0, 0.96, 0], { sides: 12 });
    orb(kit, [0, 2.3, 0], 1.16, busy);
    const string = (low, high) => circle(3, angle => kit.bar('wall', spot(angle, 0.27, low), spot(angle, 0.2, high), 0.13, { sides: 7 }), 0.4);
    if (level >= 2) {
      string(3.3, 4.2);
      orb(kit, [0, 4.36, 0], 0.7, busy);
    }
    if (level >= 3) {
      circle(3, angle => orb(kit, spot(angle, 1.62, 0.5), 0.46, busy), FRONT + TURN * 0.68);
      kit.ring('aqua', [1.62, 0.15], [0, 2.34, 0], { sides: 24, glow: busy ? 0.8 : 0 });
      circle(6, angle => kit.bar('wall', spot(angle, 1.1, 2.34), spot(angle, 1.6, 2.34), 0.07));
    }
    if (level >= 4) {
      string(4.95, 5.6);
      orb(kit, [0, 5.68, 0], 0.44, busy);
    }
    const top = [0, 3.44, 5.04, 5.04, 6.1, 6.1][level];
    kit.cone('wall', [0.13, level >= 5 ? 0.95 : 0.5], [0, top, 0], { sides: 8 });
    beacon(kit, [0, top + (level >= 5 ? 0.92 : 0.5), 0], level >= 5 ? 0.17 : 0.13, busy);
  },
  // Windows behind windows. The one at the back is always the tallest.
  (kit, level, busy) => {
    kit.box('wall', [3.4, 0.14, 3.1], [0, 0, 0], { turn: FRONT, round: 0.06 });
    kit.group({ at: [0, 0.14, 0], turn: FRONT - 0.3 }, () => {
      const stack = [
        [[0.12, 0, 1.12], [2.3, 1.74], 'picture'],
        [[-0.52, 0, 0.54], [2.05, 3], 'text'],
        [[0.62, 0, -0.04], [2.05, 4.1], 'chart'],
        [[-0.34, 0, -0.62], [2.1, 5.1], 'text'],
        [[0.5, 0, -1.2], [1.9, 6.05], 'text'],
      ];
      stack.slice(0, level).forEach(([at, size, page]) => screen(kit, at, size, page, busy));
      entrance(kit, [0.12, 0, 1.5], 0, busy);
      const [[x, , z], [, tall]] = stack[level - 1];
      if (level >= 5) beacon(kit, [x, tall + 0.2, z], 0.24, busy);
    });
  },
];

/** The same three as a plan, in the order of `halls`. */
export const plans = [
  kit => {
    const boxes = [[[0, 0.1, 0], [3.1, 0.92, 2.7]], [[-0.55, 1.06, -0.25], [1.7, 2.9, 1.7]], [[0.98, 1.06, -0.55], [1, 1.5, 1.2]]];
    kit.ghost('planning', () => boxes.forEach(([at, size]) => kit.box('wall', size, at)));
    boxes.forEach(([at, size]) => crate(kit, size, at));
    for (const y of [2, 2.95]) draft(kit, [[-1.4, y, 0.6], [0.3, y, 0.6], [0.3, y, -1.1]]);
  },
  kit => {
    const orbs = [[2.3, 1.16], [4.36, 0.7]];
    kit.ghost('planning', () => orbs.forEach(([y, size]) => kit.ball('wall', size, [0, y, 0], { detail: 1 })));
    kit.group({ turn: FRONT }, () => {
      for (const [y, size] of orbs) {
        // Tilted back, so that it is round for the viewer.
        kit.ring('planning', [size, 0.12], [0, y, 0], { tilt: TURN + UP, sides: 28, glow: 0.95 });
        kit.ring('planning', [size, 0.09], [0, y, 0], { sides: 28, glow: 0.95 });
      }
      draft(kit, [[-1.6, 0.05, 0.2], [-0.34, 2, 0]], [[1.6, 0.05, 0.2], [0.34, 2, 0]], [[0, 0.05, 1.6], [0, 1.5, 0.6]], [[-0.2, 3.3, 0], [-0.2, 3.75, 0]], [[0.2, 3.3, 0], [0.2, 3.75, 0]], [[0, 5.06, 0], [0, 5.7, 0]]);
      kit.ring('planning', [1.6, 0.1], [0, 0.08, 0], { sides: 30, glow: 0.95 });
    });
  },
  kit => {
    const windows = [[[0.12, 0.1, 1.3], [2.3, 1.74]], [[-0.52, 0.1, 0.72], [2.05, 3]], [[0.62, 0.1, 0.14], [2.05, 4.1]]];
    kit.group({ turn: FRONT - 0.3 }, () => {
      kit.ghost('planning', () => windows.forEach(([[x, y, z], [wide, tall]]) => kit.box('wall', [wide, tall, 0.2], [x, y, z])));
      for (const [[x, y, z], [wide, tall]] of windows) {
        const [left, right, top] = [x - wide / 2, x + wide / 2, y + tall];
        draft(kit, [[left, y, z], [right, y, z], [right, top, z], [left, top, z], [left, y, z]], [[left, top - 0.32, z], [right, top - 0.32, z]]);
        kit.box('planning', [0.3, 0.14, 0.08], [right - 0.26, top - 0.23, z], { glow: 0.95 });
      }
    });
  },
];
