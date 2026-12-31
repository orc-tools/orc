// Three families above the clouds: glass skylines, bubbles and desktop icons.
// Each grows from y = 0 and has a matching outline for the drawing board.
import { blown, crate, drawPlanLines as draft, GLOW } from '/js/townlet-draft.js';
import { circle, face, FRONT, plate, round, shine, spot, strand, TURN, UP } from './cast.js';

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

// A curved span between two roofs. In a plan only the near edge is inked in.
const span = (t, top, z) => [(t - 0.5) * 2.6, top + Math.sin(t * Math.PI) * 0.65, z];

// The airship's envelope, from its tail to the nose. Each band has the same
// section at the join so the white stripes follow the curve of the hull.
const hull = [[0.1, -1.92], [0.46, -1.25], [0.63, -0.72], [0.68, -0.48], [0.76, 0.4], [0.74, 0.76], [0.69, 0.98], [0.59, 1.24], [0.42, 1.44], [0.18, 1.56], [0.01, 1.58]];

export const halls = {
  // A tower of glass, and gardens on its roofs.
  terraces(kit, level, busy) {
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
  // The sky garden hangs over a pair of slim, widely spaced offices.
  skywalk(kit, level, busy) {
    const top = (level + 1) * 0.78 + 0.14;
    kit.group({ turn: FRONT - 0.25 }, () => {
      for (const x of [-1.3, 1.3]) {
        kit.box('wall', [1.3, 0.14, 1.8], [x, 0, 0]);
        floors(kit, [x, 0.14, 0], [1.08, 0.78, 1.6], level + 1, busy);
        gleam(kit, 1, top - 0.2, [x, 0.15, 0.86], 0);
        entrance(kit, [x, 0.12, 0.86], 0, busy);
        shrub(kit, [x, top, -0.48], 0.45);
      }
      for (const z of [-0.36, 0.36]) {
        strand(kit, 'wall', 10, t => span(t, top, z), 0.14);
        strand(kit, 'aqua', 10, t => span(t, top + 0.32, z), 0.07, { lit: 'sheen' });
      }
      for (let i = 0; i <= 10; i++) {
        kit.box('meadow', [0.27, 0.1, 0.68], span(i / 10, top, 0), { lean: 0.68 * Math.cos(i * Math.PI / 10) });
        if (i % 2 === 0) kit.box('wall', [0.06, 0.3, 0.06], span(i / 10, top, 0.36));
      }
      kit.post('rim', [0.7, 0.14], [0, 0, 0], { sides: 16 });
      kit.post('aqua', [0.59, 0.15], [0, 0, 0], { sides: 16 });
      shrub(kit, [0, 0.15, 0], 0.76, 'leaf.1');
    });
  },
  // An observation deck on a flared needle, with the sky reflected in the cap.
  needle(kit, level, busy) {
    const deck = 0.89 + level * 0.73;
    kit.post('wall', [1.54, 0.16], [0, 0, 0], { sides: 20 });
    kit.post('roof', [1.34, 0.72, 0.9], [0, 0.16, 0], { sides: 20 });
    entrance(kit, spot(FRONT, 1.25, 0.14), FRONT, busy);
    kit.post('glass', [0.31, deck - 0.7], [0, 0.74, 0], { sides: 12, ...lit(busy) });
    circle(4, angle => {
      const waist = spot(angle, 0.38, deck * 0.62);
      kit.bar('wall', spot(angle, 1.43, 0.16), waist, 0.18);
      kit.bar('wall', waist, spot(angle, 1.17, deck + 0.16), 0.18);
    });
    kit.spun('wall', [[0.52, -0.36], [1.76, 0], [1.78, 0.13]], [0, deck, 0], { sides: 24 });
    kit.post('roof', [1.4, 0.62, 1.64], [0, deck + 0.12, 0], { sides: 24 });
    for (let i = -5; i <= 5; i++) {
      const angle = FRONT + i * 0.28;
      kit.box('glass', [0.35, 0.46, 0.07], spot(angle, 1.46, deck + 0.2), { turn: TURN - angle, tilt: 0.36, ...lit(busy) });
    }
    kit.post('rim', [1.84, 0.12, 1.67], [0, deck + 0.74, 0], { sides: 24 });
    kit.dome('roof', [1.37, 0.55], [0, deck + 0.86, 0], { sides: 24, detail: 4, smooth: true });
    shine(kit, [0.48, 0.06, 0.18], [-0.12, deck + 1.37, 0.46], { turn: 0.32 });
    kit.cone('wall', [0.14, 1.1], [0, deck + 1.32, 0], { sides: 8 });
    beacon(kit, [0, deck + 2.32, 0], 0.15, busy);
  },
  // Pearls on a string, with rooms in them.
  pearls(kit, level, busy) {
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
  // The winter garden grows outwards first. The two little domes flank a tall
  // greenhouse, clear enough to see the tree inside, even when the lights are off.
  garden(kit, level, busy) {
    const tall = 1.5 + level * 0.53;
    kit.group({ turn: FRONT }, () => {
      kit.post('wall', [1.68, 0.28], [0, 0, 0], { sides: 24 });
      kit.post('meadow', [1.54, 0.3], [0, 0, 0], { sides: 24 });
      kit.post('trunk', [0.13, tall * 0.6, 0.07], [0, 0.3, 0], { sides: 6 });
      for (const [x, y, z, r, color] of [[0, 0.72, 0, 0.66, 'leaf.1'], [-0.58, 0.46, 0, 0.5, 'leaf.2'], [0.5, 0.39, 0.3, 0.59, 'leaf.0']]) {
        kit.bar('trunk', [0, tall * 0.24, 0], [x, tall * y + 0.3, z], 0.09);
        round(kit, color, [r, r * 1.16], [x, tall * y + 0.3, z]);
      }
      kit.dome('pane', [1.55, tall], [0, 0.3, 0], { sides: 24, detail: 6, smooth: true, clear: 0.72 });
      circle(8, angle => strand(kit, 'rim', 6, t => spot(angle, Math.cos(t * TURN) * 1.57, 0.3 + Math.sin(t * TURN) * tall), 0.077));
      kit.post('gold', [0.22, 0.12], [0, tall + 0.27, 0], { sides: 12 });
      beacon(kit, [0, tall + 0.56, 0], 0.24, busy);
      entrance(kit, [0, 0.12, 1.48], 0, busy);
      for (const side of [-1, 1]) {
        if (level < (side < 0 ? 2 : 3)) continue;
        kit.post('wall', [0.61, 0.22], [1.56 * side, 0, 0.62], { sides: 14 });
        orb(kit, [1.56 * side, 0.68, 0.62], 0.54, busy);
      }
    });
  },
  // An airship docked at its mooring mast. The cabin stays just above the jetty.
  airship(kit, level, busy) {
    const dock = 0.38 + level * 0.64;
    kit.group({ turn: FRONT - 0.33 }, () => {
      kit.box('wall', [3.7, 0.14, 1.86], [0, 0, 0]);
      floors(kit, [-1.11, 0.14, 0], [1.22, 0.64, 1.48], level, busy);
      kit.post('wall', [0.19, dock, 0.1], [1.12, 0.1, 0], { sides: 8 });
      kit.bar('wall', [-1.1, 0.18, 0], [1.12, dock, 0], 0.13);
      kit.box('roof', [3.16, 0.18, 1.4], [0, dock - 0.24, 0], { round: 0.08 });
      kit.box('rim', [3.28, 0.08, 1.48], [0, dock - 0.06, 0]);
      kit.box('glass', [1.3, 0.5, 0.72], [0.35, dock, 0], { round: 0.12, ...lit(busy) });
      for (const x of [-0.06, 0.34, 0.74]) kit.box('wall', [0.07, 0.42, 0.06], [x, dock + 0.06, 0.36]);
      kit.group({ at: [0.14, dock + 1.09, 0] }, () => {
        for (const [from, to, color] of [[0, 2, 'roof'], [2, 3, 'rim'], [3, 5, 'roof'], [5, 6, 'rim'], [6, 10, 'roof']]) {
          kit.spun(color, hull.slice(from, to + 1), [0, 0, 0], { lean: -TURN, sides: 18 });
        }
        shine(kit, [0.43, 0.06, 0.13], [0.17, 0.7, 0.19], { tilt: 0.34 });
        for (const tilt of [0, TURN, Math.PI, -TURN]) {
          kit.group({ tilt }, () => face(kit, 'aqua', [[-1.9, 0], [-2.12, 0.8], [-1.72, 0.8], [-1.16, 0]], 0.09, [0, 0, 0]));
        }
      });
    });
  },
  // Windows behind windows. The one at the back is always the tallest.
  windows(kit, level, busy) {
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
  // An open folder. As it fills up, more pages peek over the lip.
  archive(kit, level, busy) {
    kit.group({ turn: FRONT + 0.24 }, () => {
      kit.box('wall', [3.66, 0.16, 2.14], [0, 0, 0], { round: 0.07 });
      kit.box('folder.1', [3.4, 2.04, 0.16], [0, 0.15, -0.76], { tilt: -0.1 });
      kit.box('folder.1', [1.44, 0.46, 0.16], [-0.98, 2.14, -0.96], { round: 0.07 });
      const stack = [pages.picture, pages.text, pages.chart, pages.picture, pages.text];
      stack.slice(0, level).forEach((page, i) => {
        kit.group({ at: [i % 2 ? -0.32 : 0.32, 0.82 + i * 0.59, 0.46 - i * 0.27], lean: i % 2 ? 0.14 : -0.12 }, () => {
          kit.box('rim', [2.45, 2.18, 0.12], [0, 0, 0], { round: 0.05 });
          kit.group({ at: [-1.07, 0.25, 0.07] }, () => page(kit, 2.14, 1.78, busy));
        });
      });
      kit.group({ at: [0, 0.14, 0.78], tilt: 0.23 }, () => {
        kit.box('folder.0', [3.56, 1.67, 0.18], [0, 0, 0], { round: 0.08 });
        kit.box('page', [3.36, 0.1, 0.04], [0, 1.47, 0.09], { clear: 0.35 });
        kit.box('folder.1', [3.38, 0.4, 0.04], [0, 0.09, 0.09], { clear: 0.42 });
        entrance(kit, [0.54, 0, 0.12], 0, busy);
      });
    });
  },
  // A silver disc in a player, two speakers and the lights of an equaliser.
  studio(kit, level, busy) {
    const high = 0.56 + 0.59 * level;
    kit.group({ turn: FRONT - 0.18 }, () => {
      kit.box('wall', [3.86, 0.17, 1.98], [0, 0, 0], { round: 0.08 });
      kit.box('roof', [2.52, high, 1.3], [0, 0.15, 0], { round: 0.14 });
      kit.box('rim', [2.7, 0.12, 1.42], [0, high + 0.12, 0]);
      kit.box('print', [2.28, high - 0.25, 0.08], [0, 0.28, 0.65]);
      for (let i = -5; i <= 5; i++) {
        const tall = (high - 0.48) * kit.random(0.22, 1);
        kit.box(i % 2 ? 'aurora' : 'aqua', [0.14, tall, 0.04], [i * 0.19, 0.4, 0.7], { lit: busy && 'aurora' });
      }
      for (const x of [-1.58, 1.58]) {
        kit.box('handle', [0.64, 1.47, 1.21], [x, 0.16, 0.18], { round: 0.1 });
        for (const y of [0.59, 1.22]) {
          plate(kit, 'rim', 0.26, 0.06, [x, y, 0.78], { sides: 12 });
          plate(kit, 'print', 0.18, 0.06, [x, y, 0.83], { sides: 12 });
        }
      }
      kit.group({ at: [0, high + 1.19, -0.25], tilt: -0.28 }, () => {
        plate(kit, 'rim', 1.61, 0.13, [0, 0, 0], { sides: 36 });
        plate(kit, 'sheen', 1.53, 0.04, [0, 0, 0.13], { sides: 36 });
        circle(2, lean => kit.group({ lean }, () => {
          for (const [i, color] of ['tint', 'aqua', 'aurora', 'lime', 'gloss'].entries()) {
            const point = j => [1.49 * Math.cos(j * 0.18), 1.49 * Math.sin(j * 0.18)];
            face(kit, color, [[0, 0], point(i), point(i + 1)], 0.025, [0, 0, 0.17], { glow: 0.36 });
          }
          shine(kit, [0.12, 0.54, 0.03], [1.19, -0.46, 0.18], { lean: -0.44, clear: 0.3 });
        }), 0.4);
        plate(kit, 'rim', 0.55, 0.06, [0, 0, 0.2]);
        plate(kit, 'print', 0.33, 0.04, [0, 0, 0.26]);
      });
    });
  },
};

/** The same places as a plan. Outline the silhouette rather than every window. */
export const plans = {
  terraces(kit) {
    const boxes = [[[0, 0.1, 0], [3.1, 0.92, 2.7]], [[-0.55, 1.06, -0.25], [1.7, 2.9, 1.7]], [[0.98, 1.06, -0.55], [1, 1.5, 1.2]]];
    kit.ghost('planning', () => boxes.forEach(([at, size]) => kit.box('wall', size, at)));
    boxes.forEach(([at, size]) => crate(kit, size, at));
    for (const y of [2, 2.95]) draft(kit, [[-1.4, y, 0.6], [0.3, y, 0.6], [0.3, y, -1.1]]);
  },
  skywalk(kit) {
    kit.group({ turn: FRONT - 0.25 }, () => {
      kit.ghost('planning', () => {
        for (const x of [-1.3, 1.3]) kit.box('wall', [1.08, 3.2, 1.6], [x, 0.1, 0]);
      });
      for (const x of [-1.3, 1.3]) crate(kit, [1.08, 3.2, 1.6], [x, 0.1, 0]);
      for (const y of [3.3, 3.62]) strand(kit, 'planning', 10, t => span(t, y, 0.36), 0.11, GLOW);
    });
  },
  needle(kit) {
    kit.ghost('planning', () => kit.post('wall', [1.5, 0.72], [0, 3.14, 0], { sides: 16 }));
    blown(kit, [[1.42, 0.12], [0.38, 1.95], [1.76, 3.1], [1.84, 3.88], [0.13, 4.48], [0, 5.4]], [0, 2, 3]);
  },
  pearls(kit) {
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
  garden(kit) {
    kit.ghost('planning', () => kit.dome('wall', [1.56, 3.1], [0, 0.28, 0], { sides: 12, detail: 4 }));
    circle(6, angle => strand(kit, 'planning', 6, t => spot(angle, Math.cos(t * TURN) * 1.57, 0.28 + Math.sin(t * TURN) * 3.1), 0.1, GLOW), FRONT);
    kit.ring('planning', [1.56, 0.1], [0, 0.28, 0], { sides: 24, ...GLOW });
  },
  airship(kit) {
    kit.group({ turn: FRONT - 0.33 }, () => {
      kit.ghost('planning', () => kit.spun('wall', hull, [0.14, 3.39, 0], { lean: -TURN, sides: 10 }));
      crate(kit, [1.22, 1.92, 1.48], [-1.11, 0.14, 0]);
      crate(kit, [3.16, 0.22, 1.4], [0, 2.06, 0]);
      kit.group({ at: [0.14, 3.39, 0], lean: -TURN }, () => blown(kit, hull, [2, 5]));
    });
  },
  windows(kit) {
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
  archive(kit) {
    kit.group({ turn: FRONT + 0.24 }, () => {
      kit.ghost('planning', () => kit.box('wall', [3.56, 1.67, 0.18], [0, 0.14, 0.78], { tilt: 0.23 }));
      kit.group({ at: [0, 0.14, 0.78], tilt: 0.23 }, () => crate(kit, [3.56, 1.67, 0.18]));
      for (const side of [-1, 1]) {
        kit.group({ at: [side * 0.32, 1.7 + side * 0.3, -side * 0.16], lean: -side * 0.13 }, () => crate(kit, [2.45, 2.18, 0.12]));
      }
    });
  },
  studio(kit) {
    kit.group({ turn: FRONT - 0.18 }, () => {
      kit.ghost('planning', () => plate(kit, 'wall', 1.6, 0.12, [0, 3.52, -0.25], { tilt: TURN - 0.28 }));
      crate(kit, [2.52, 2.3, 1.3], [0, 0.12, 0]);
      for (const r of [0.52, 1.61]) kit.ring('planning', [r, 0.11], [0, 3.52, -0.25], { tilt: TURN - 0.28, sides: 32, ...GLOW });
    });
  },
};
