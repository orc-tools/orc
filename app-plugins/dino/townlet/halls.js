// What orcs build here, out of bones, hides and basalt. Only the sides that face
// the viewer (+x and +z) get doors and windows.
import { blown, crate, drawPlanLines as draft, GLOW, loop, patch } from '/js/townlet-draft.js';
import { chain, egg, flyerBody, flyerWing, FRONT, limb, oval, speckled, spot, trikeHead, TAU, TURN } from './cast.js';
import { crown, crystal, pool } from './wild.js';

/** A bone with its two knuckles at each end. */
export function bone(kit, from, to, thick) {
  limb(kit, 'ivory', from, to, [thick], { sides: 6 });
  for (const [x, y, z] of [from, to]) {
    for (const side of [-1, 1]) kit.ball('ivory', thick * 1.35, [x + side * thick * 0.8, y, z + side * thick * 0.5], { detail: 0 });
  }
}

/** A lamp that hangs from a hook: an egg with a light in it. */
export function lamp(kit, [x, y, z], lit = true) {
  kit.bar('beam', [x, y, z], [x, y + 0.18, z], 0.03);
  kit.ball('ivory', [0.1, 0.14, 0.1], [x, y - 0.08, z], { detail: 0, lit: lit && 'light' });
  kit.cone('beam', [0.1, 0.08], [x, y + 0.02, z], { sides: 5 });
}

/** A nest of twigs. */
export function nest(kit, at, radius) {
  kit.group({ at, scale: radius }, () => {
    kit.spun('crop', [[0.5, 0], [0.96, 0.24], [1.06, 0.42], [0.94, 0.5], [0.76, 0.34], [0, 0.3]], [0, 0, 0], { sides: 10 });
    for (let i = 0; i < 10; i++) {
      const angle = (i / 10) * TAU;
      kit.bar(i % 2 ? 'wood' : 'crop', spot(angle, 1.03, 0.18), spot(angle + 0.74, 1.07, 0.36 + (i % 3) * 0.1), 0.085, { shade: 0.84 + (i % 4) * 0.09 });
    }
  });
}

function doorway(kit, at, turn, busy) {
  kit.group({ at, turn }, () => {
    kit.box('door', [0.56, 0.82, 0.1], [0, 0, 0], { lit: busy });
    for (const side of [-1, 1]) limb(kit, 'ivory', [side * 0.33, 0, 0.05], [side * 0.05, 1.08, 0.08], [0.085, 0.045], { sides: 5 });
    kit.box('stone', [0.86, 0.08, 0.34], [0, 0, 0.2]);
    lamp(kit, [0.54, 0.74, 0.16], busy);
  });
}

function porthole(kit, at, turn, busy, size = 0.2) {
  kit.group({ at, turn }, () => {
    kit.post('ivory', [size + 0.065, 0.06], [0, 0, 0], { tilt: TURN, sides: 7 });
    kit.post('glass', [size, 0.05], [0, 0, 0.035], { tilt: TURN, sides: 7, lit: busy });
  });
}

/** A round room with walls of hide between bones. */
function lodge(kit, at, radius, tall, busy, windows) {
  kit.group({ at }, () => {
    kit.post('wall', [radius, tall, radius * 0.95], [0, 0, 0], { sides: 12 });
    kit.post('cloth.1', [radius + 0.03, 0.15], [0, 0, 0], { sides: 12 });
    kit.post('roof', [radius * 0.98, 0.1], [0, tall * 0.74, 0], { sides: 12, shade: 1.06 });
    for (let i = 0; i < 7; i++) {
      const angle = -0.52 + i * 0.436;
      limb(kit, 'ivory', spot(angle, radius + 0.03), spot(angle, radius * 0.96, tall + 0.12), [0.075, 0.05], { sides: 5 });
    }
    for (const turn of windows) porthole(kit, [Math.sin(turn) * radius * 0.96, tall * 0.44, Math.cos(turn) * radius * 0.96], turn, busy);
  });
}

/** A roof of hides over poles that stick out at the top. */
function hides(kit, at, radius, tall) {
  kit.group({ at }, () => {
    kit.cone('roof', [radius + 0.42, tall * 0.42], [0, 0, 0], { sides: 12, shade: 0.84 });
    kit.cone('roof', [radius + 0.14, tall], [0, 0.07, 0], { sides: 12, shade: 1.04 });
    for (let i = 0; i < 5; i++) kit.bar('ivory', [0, tall * 0.86, 0], spot(i * 1.26 + 0.3, 0.24, tall * 1.22), 0.055);
  });
}

/** A house in an egg, with a hat of hide on. */
function eggHouse(kit, at, size, busy, door = true) {
  kit.group({ at, scale: size }, () => {
    egg(kit, 1, 'roof');
    kit.cone('roof', [0.4, 0.46], [0, 1.04, 0], { sides: 9 });
    kit.cone('roof', [0.5, 0.17], [0, 1.02, 0], { sides: 9, shade: 0.84 });
    kit.ball('ember', 0.055, [0, 1.52, 0], { detail: 0 });
    if (door) {
      kit.group({ turn: FRONT }, () => {
        kit.box('ivory', [0.4, 0.56, 0.1], [0, 0.1, 0.43], { shade: 0.86 });
        kit.box('door', [0.28, 0.46, 0.12], [0, 0.12, 0.44], { lit: busy });
      });
    }
    for (const turn of door ? [0.04, TURN - 0.04] : [0.16, TURN - 0.16]) porthole(kit, [Math.sin(turn) * 0.47, 0.56, Math.cos(turn) * 0.47], turn, busy, 0.115);
  });
}

/** Rungs between two poles, leaning against something. */
function ladder(kit, at, tall, turn, lean = 0.22) {
  kit.group({ at, turn, tilt: -lean }, () => {
    for (const x of [-0.16, 0.16]) kit.bar('wood', [x, 0, 0], [x, tall, 0], 0.06);
    for (let y = 0.2; y < tall - 0.1; y += 0.27) kit.bar('ivory', [-0.2, y, 0.02], [0.2, y, 0.02], 0.045);
  });
}

/** Seven basalt columns: one in the middle, then the six around it, from the right one on towards the viewer. */
const COLUMN = 0.64;
const APART = COLUMN * Math.sqrt(3);
const columns = [[0, 0, 0], ...Array.from({ length: 6 }, (_, i) => spot((i * Math.PI) / 3, APART))];
/** How tall they are at each level. */
const heights = [
  [1.9, 1, 0.55, 1.1, 1.5, 2.3, 1.6],
  [2.4, 1.3, 0.55, 1.6, 2, 3, 2.2],
  [3.1, 1.7, 0.95, 2.1, 2.6, 3.8, 2.8],
  [3.7, 2.1, 0.95, 2.5, 3.2, 4.4, 3.4],
  [4.4, 2.5, 1.25, 2.9, 3.7, 5.1, 4],
];

/** The tips of two enormous tusks meet over a piece of amber. */
const arch = (side, y) => [[1.35, 0], [1.56, 1.06], [1.26, 1.82], [0.63, 2.32], [-0.18, 2.44]]
  .map(([x, up]) => [side * x, y + up, 0]);

const veins = [[-1.2, 0.6, 0.35, 0.42], [-0.6, 0.95, 0.51, 0.17], [0.27, 0.72, 0.38, -0.05], [0.82, 0.89, 0.46, -0.29], [1.42, 0.49, 0.32, -0.51]];

/** Each kind adds something at every level. */
export const halls = [
  // A lodge of hides that looks at you with the skull of a three-horn.
  (kit, level, busy) => {
    const floors = level >= 4 ? 3 : level >= 2 ? 2 : 1;
    const wide = floor => 1.56 - floor * 0.27;
    kit.post('stone', [1.86, 0.16], [0, 0, 0], { sides: 12, shade: 0.92 });
    let y = 0.14;
    for (let floor = 0; floor < floors; floor++) {
      const tall = 1.12 - floor * 0.06;
      lodge(kit, [0, y, 0], wide(floor), tall, busy, floor ? [-0.1, 0.35, 1.22, 1.67] : [-0.06, 1.63]);
      y += tall;
      if (floor === floors - 1) continue;
      kit.cone('roof', [wide(floor) + 0.4, 0.62], [0, y, 0], { sides: 12, shade: 0.86 });
      y += 0.16;
    }
    const top = wide(floors - 1);
    hides(kit, [0, y, 0], top, 1.35);
    doorway(kit, spot(FRONT, 1.55, 0.14), FRONT, busy);
    kit.group({ at: spot(FRONT, top + 0.02, y + 0.02), turn: FRONT, scale: 1.6 }, () => trikeHead(kit, { hide: 'ivory', shield: 'roof', lit: busy && 'flame' }));
    if (level >= 3) {
      lodge(kit, [1.62, 0, -0.95], 0.72, 0.85, busy, [0.2, 1.4]);
      hides(kit, [1.62, 0.85, -0.95], 0.72, 0.95);
    }
    if (level >= 5) {
      lodge(kit, [-1.05, 0, 1.6], 0.66, 0.8, busy, [0.1, 1.2]);
      hides(kit, [-1.05, 0.8, 1.6], 0.66, 0.9);
      kit.ball('ember', 0.14, [0, y + 1.72, 0], { detail: 0, glow: 0.7 });
      // A gate of tusks.
      for (const side of [-1, 1]) {
        const at = (aside, far, y) => spot(FRONT + side * aside, far, y);
        chain(kit, 'ivory', [[at(0.4, 2.15, 0), 0.17], [at(0.48, 2.25, 0.9), 0.14], [at(0.34, 2.2, 1.75), 0.09], [at(0.08, 2.1, 2.2), 0.02]], { sides: 6 });
      }
    }
  },
  // A keep in a stack of basalt, with fire in its seams.
  (kit, level, busy) => {
    const tall = heights[level - 1];
    columns.forEach(([x, , z], i) => {
      kit.post(i % 2 ? 'rock' : 'soil', [COLUMN, tall[i]], [x, 0, z], { shade: 1 + (i % 3) * 0.09 });
      kit.post('stone', [COLUMN * 0.94, 0.07], [x, tall[i], z], { shade: 1.12 });
      // Windows on the sides that can be seen, above whatever stands in front of them.
      for (const angle of [0, Math.PI / 3]) {
        const [nx, , nz] = spot(angle, 1);
        const before = columns.findIndex(([ox, , oz]) => Math.hypot(ox - x - nx * APART, oz - z - nz * APART) < 0.1);
        for (let y = (before < 0 ? 0.2 : tall[before]) + 0.24; y < tall[i] - 0.5; y += 0.78) {
          kit.window([0.28, 0.42], [x + nx * COLUMN * 0.86, y, z + nz * COLUMN * 0.86], { turn: TURN - angle, lit: busy });
        }
      }
    });
    for (const i of level >= 4 ? [1, 3, 5, 6] : level >= 2 ? [3, 5, 1] : [5, 3]) {
      const [x, , z] = columns[i];
      const long = i === 5 ? 1.2 : 0.9;
      kit.cone('roof', [COLUMN + 0.26, 0.34], [x, tall[i], z], { shade: 0.86 });
      kit.cone('roof', [COLUMN + 0.08, long], [x, tall[i] + 0.06, z]);
      kit.ball('ivory', 0.08, [x, tall[i] + long + 0.1, z], { detail: 0 });
    }
    doorway(kit, [1.1, 0, 1.38], 0.52, busy);
    // Where the columns meet, the heat shows.
    if (busy) for (const [x, z, to] of [[0.98, 0.58, 1], [0, 1.16, 3], [0.4, 0.36, 0]]) kit.bar('lava', [x, tall[2] * 0.6, z], [x, Math.max(tall[2], tall[to]) - 0.1, z], 0.1, { glow: 0.8 });
    if (level >= 3) {
      for (const [x, z, high] of [[2, -0.75, 1.2], [1.75, -1.4, 1.9], [-1.75, 1.35, 0.8]]) kit.post('soil', [0.44, high], [x, 0, z], { shade: 1.1 });
    }
    if (level >= 5) {
      // The forge at the top.
      const y = tall[0];
      kit.post('soil', [0.5, 0.3, 0.62], [0, y, 0]);
      kit.post('lava', [0.5, 0.05], [0, y + 0.28, 0], { glow: 0.9 });
      for (const [x, z, high, lean] of [[0, 0, 1, 0], [0.2, 0.1, 0.7, -0.24], [-0.18, 0.16, 0.6, 0.26]]) kit.cone('plate', [0.16, high], [x, y + 0.28, z], { sides: 5, lean, glow: 0.7 });
    } else if (busy) kit.smoke('smoke', [0, tall[0] + 0.1, 0], { size: 0.26, height: 2.2, count: 4, speed: 0.11 });
  },
  // Nests on spires of rock, with a house in every egg.
  (kit, level, busy) => {
    const spire = [0, 0, 2.5, 3, 3.9][level - 1];
    kit.spun('rock', [[1.75, 0], [1.5, 0.22], [1.36, 0.5], [0, 0.5]], [0.3, 0, 0.3], { sides: 9 });
    nest(kit, [0.3, 0.46, 0.3], 1.2);
    eggHouse(kit, [0.3, 0.84, 0.3], 1.5, busy);
    ladder(kit, [1.75, 0, 1.75], 0.95, FRONT);
    if (level >= 2) {
      kit.spun('rock', [[0.8, 0], [0.5, 0.4], [0.42, 1.2], [0.66, 1.62], [0, 1.62]], [1.5, 0, -1.1], { sides: 8, shade: 1.06 });
      nest(kit, [1.5, 1.56, -1.1], 0.74);
      eggHouse(kit, [1.5, 1.8, -1.1], 0.98, busy, false);
      ladder(kit, [1.6, 0, -0.3], 1.7, 0.1, 0.34);
    }
    if (level >= 3) {
      kit.spun('rock', [[1.1, 0], [0.75, 0.5], [0.52, 1.4], [0.46, spire - 0.5], [0.8, spire], [0, spire]], [-1.05, 0, -1.05], { sides: 8, shade: 0.96 });
      nest(kit, [-1.05, spire - 0.06, -1.05], 0.92);
      eggHouse(kit, [-1.05, spire + 0.22, -1.05], 1.16, busy, false);
    }
    if (level >= 4) {
      kit.spun('rock', [[0.72, 0], [0.42, 0.36], [0.36, 1.3], [0.56, 1.7], [0, 1.7]], [-1.35, 0, 1], { sides: 8, shade: 1.08 });
      nest(kit, [-1.35, 1.64, 1], 0.64);
      eggHouse(kit, [-1.35, 1.86, 1], 0.84, busy, false);
    }
    if (level >= 5) {
      // A roof of leaves over the highest one.
      for (const [x, z] of [[-1.5, -1.5], [-0.5, -1.5], [-1.6, -0.6]]) limb(kit, 'trunk', [x, spire, z], [x * 1.12, spire + 2, z * 1.12], [0.09, 0.05], { sides: 5 });
      kit.group({ at: [-1.1, spire + 1.95, -1.1], sway: 0.01 }, () => {
        for (let i = 0; i < 11; i++) {
          kit.group({ turn: (i / 11) * TAU, tilt: 0.24 + (i % 2) * 0.16 }, () => kit.slab(`leaf.${i % 3}`, [[-0.08, 0], [-0.26, 0.6], [0, 1.5], [0.26, 0.6], [0.08, 0]], 0.05));
        }
      });
    }
  },
  // The longhouse wears the back plates of a stegosaur. Its ribs bind the hides.
  (kit, level, busy) => {
    const y = 1.12 + 0.23 * level;
    kit.box('wall', [3.68, y, 2.1], [0, 0, 0]);
    kit.box('wood', [3.84, 0.24, 2.24], [0, 0, 0]);
    kit.group({ at: [0, y, 0], scale: [1, 0.68, 1] }, () => {
      kit.post('roof', [1.24, 4.12], [-2.06, 0, 0], { lean: -TURN, sides: 12 });
      for (let i = -3; i <= 3; i++) kit.post('ivory', [1.29, 0.09], [i * 0.66 - 0.045, 0, 0], { lean: -TURN, sides: 12 });
    });
    for (let i = -2; i <= 2; i++) {
      const h = (1.02 + 0.14 * level) * (1 - 0.21 * Math.abs(i));
      kit.group({ at: [i * 0.78, y + 0.72, 0.15], tilt: -TURN, turn: i * 0.12 }, () => {
        kit.slab('plate', [[-0.28, 0], [-0.36, h * 0.54], [0.06, h], [0.38, h * 0.56], [0.23, 0]], 0.26, [0, 0, 0], { glow: 0.25 });
        kit.slab('honey', [[-0.16, 0], [0.06, h * 0.7], [0.16, 0]], 0.04, [0, -0.03, 0], { glow: 0.44 });
      });
    }
    for (const side of [-1, 1]) {
      for (const x of [0.64, 1.64]) kit.post('beam', [0.09, y], [side * x, 0, 1.1]);
      porthole(kit, [side * 1.14, 0.59, 1.05], 0, busy);
      if (level >= 4) porthole(kit, [side * 1.14, 1.26, 1.05], 0, busy);
    }
    doorway(kit, [0, 0, 1.1], 0, busy);
  },
  // The amber gate. Its twin gatehouses grow up the sides of the arch.
  (kit, level, busy) => {
    const y = 0.92 + level * 0.49;
    for (const side of [-1, 1]) {
      const x = side * 1.35;
      kit.post('soil', [0.91, y, 0.72], [x, 0, 0], { sides: 8, shade: 1.2 });
      kit.post('roof', [0.92, 0.24, 0.76], [x, y - 0.14, 0], { sides: 8 });
      kit.post('stone', [0.83, 0.11], [x, y + 0.1, 0], { sides: 8 });
      for (let up = 0.44; up < y - 0.32; up += 0.78) porthole(kit, [x, up, 0.84 - up / y * 0.15], 0, busy);
      chain(kit, 'ivory', arch(side, y).map((at, i) => [at, 0.38 - 0.08 * i]), { sides: 6 });
    }
    kit.box('wood', [2.16, y * 0.62, 1], [0, 0, 0]);
    kit.hip('roof', [2.24, 0.48, 1.64], [0, y * 0.62, 0], { ridge: 0.8 });
    doorway(kit, [0, 0, 0.52], 0, busy);
    kit.bar('beam', [0, y + 2.46, 0], [0, y + 1.76, 0], 0.12);
    kit.spun('amber', [[0, -0.82], [0.6, -0.14], [0.52, 0.38], [0, 0.76]], [0, y + 1.17, 0], { sides: 6, glow: 0.42 });
    kit.ball('ivory', [0.09, 0.2, 0.07], [-0.23, y + 1.38, 0.44], { detail: 0, lean: -0.35 });
  },
  // Spring water falls from the basalt shelves into the hatchery.
  (kit, level, busy) => {
    const y = 1.15 + level * 0.62;
    kit.group({ at: [0.68, 0.025, 0.8], scale: [1.03, 1, 0.85] }, pool);
    for (const [x, z, h] of [[-0.35, -0.9, 0.78], [0.62, -0.85, 1], [1.58, -0.62, 0.68], [1.97, 0, 0.36]]) {
      kit.post('rock', [0.76, h * y, 0.63], [x, 0, z]);
      kit.post('meadow', [0.68, 0.13], [x, h * y, z]);
    }
    kit.post('spring.3', [0.56, 0.05], [0.62, y + 0.12, -0.85]);
    for (const [x, wide, color] of [[0.6, 0.82, 'spring.3'], [0.42, 0.14, 'ivory'], [0.89, 0.08, 'spring.2']]) {
      kit.box(color, [wide, y + 0.18, 0.26], [x, 0, wide > 0.2 ? 0.28 : 0.31], { tilt: -0.56 / y, glow: 0.22 });
    }
    for (const x of [0.21, 0.62, 0.96]) kit.ball('ivory', [0.29, 0.15, 0.36], [x, 0.15, 0.5], { detail: 0, glow: 0.24 });
    kit.post('rock', [1.08, 0.55, 0.89], [-1.06, 0, 0.16]);
    nest(kit, [-1.06, 0.5, 0.16], 1.02);
    kit.group({ at: [-1.06, 0.82, 0.16], turn: -FRONT }, () => eggHouse(kit, [0, 0, 0], 1.48, busy));
    ladder(kit, [-1.06, 0, 1.39], 0.94, 0);
    if (level >= 3) crown(kit, [1.66, y * 0.68 + 0.14, -0.62], 0.92, 'leaf.1', 0.6);
    if (level >= 4) kit.group({ at: [-0.35, y * 0.78 + 0.12, -0.9] }, () => egg(kit, 0.85, 'roof'));
  },
  // A landing perch with a flyer spreading its wings over the lookout.
  (kit, level, busy) => {
    const y = 0.5 + level * 0.54;
    kit.post('rock', [1.58, y, 0.91], [0, 0, 0]);
    for (const side of [-1, 1]) {
      limb(kit, 'beam', [side * 0.66, 0, 0.54], [side * 1.42, y, 0.75], [0.14, 0.09]);
      kit.post('rock', [0.59, y * 0.52, 0.4], [side * 1.38, 0, -0.48]);
    }
    kit.post('wood', [1.82, 0.24], [0, y - 0.16, 0], { sides: 10 });
    lodge(kit, [0, y, 0], 1.26, 1.04, busy, [0.82, 1.43, 1.96, 2.46]);
    kit.cone('roof', [1.75, 0.84], [0, y + 1, 0], { sides: 10 });
    doorway(kit, [0, y, 1.24], 0, busy);
    ladder(kit, [0, 0, 1.97], y + 0.16, 0, 0.32 / y);
    kit.group({ at: [0, y + 2.09, 0], turn: kit.pick([-0.46, 0.46]), scale: 1.25 }, () => {
      flyerBody(kit);
      for (const side of [-1, 1]) kit.group({ lean: side * (0.26 + level * 0.09) }, () => flyerWing(kit, side));
    });
  },
  // A cut into a geode. The teeth over the entrance are stalactites.
  (kit, level, busy) => {
    const y = 1.45 + level * 0.7;
    kit.dome('rock', [2.18, 2.34], [0, 0, -0.18], { sides: 9 });
    for (const [x, h, width, lean] of veins) crystal(kit, [x, 1.14, -0.62], h * y, width, lean);
    kit.post('soil', [1.34, 1.36], [0, 0, 0.78], { tilt: TURN, sides: 10 });
    kit.post('soot', [1.08, 0.09], [0, 0, 2.09], { tilt: TURN, sides: 10 });
    kit.box('roof', [2.52, 0.2, 0.46], [0, 1.24, 2.09]);
    for (const x of [-0.98, -0.57, -0.13, 0.28, 0.82]) kit.cone('ivory', [0.16, 0.24 + Math.abs(x) * 0.39], [x, 1.26, 2.19], { tilt: Math.PI, sides: 5 });
    doorway(kit, [0, 0, 2.18], 0, busy);
    for (const side of [-1, 1]) {
      crystal(kit, [side * 1.38, 0, 1.04], y * 0.54, 0.38, -0.33 * side);
      crystal(kit, [side * 1.46, 0, 1.4], 0.93, 0.24, 0.26 * side);
    }
  },
  // A tree fern with nests in the crooks of its branches.
  (kit, level, busy) => {
    const y = 1.08 + level * 0.41;
    kit.spun('trunk', [[1.24, 0], [0.62, 0.78], [0.42, y], [0.35, y + 2.06]], [0, 0, -0.5], { sides: 7 });
    for (let i = 0; i < 5; i++) limb(kit, 'trunk', [0, 1.3, -0.5], spot(i * 1.26, 1.54), [0.34, 0.16], { sides: 5 });
    crown(kit, [0, y + 1.99, -0.5], 1.98, 'leaf.0', 0.39);
    crown(kit, [0, y + 2.06, -0.5], 1.29, 'leaf.2', 0.69);
    for (const [x, up, size] of [[-1.06, y, 1.27], [1.2, y * 0.58, 0.97]]) {
      limb(kit, 'trunk', [0, up - 0.94, -0.5], [x, up + 0.11, 0.38], [0.31, 0.2]);
      nest(kit, [x, up, 0.38], size * 0.78);
      kit.group({ at: [x, up + 0.24, 0.38], turn: -FRONT }, () => eggHouse(kit, [0, 0, 0], size, busy));
    }
    ladder(kit, [-1.06, 0, 1.97], y + 0.32, 0);
    if (level >= 3) crown(kit, [0.66, 0.14, 0.95], 1.06, 'leaf.1', 0.51);
    if (level >= 4) kit.group({ at: [1.24, 0, 1.6] }, () => egg(kit, 0.74, 'roof'));
  },
];

/** What a plan is made of. */
const glass = 'hide';

/** Each hall as a plan. Show the roofline and its most recognisable feature. */
export const plans = [
  kit => {
    // One room on the other, under a tent of hides on poles.
    blown(kit, [[1.6, 0.05], [1.6, 1.3]], [0, 1], { sides: 16, glass });
    blown(kit, [[1.2, 1.3], [1.2, 2.3]], [], { sides: 16, glass });
    blown(kit, [[1.62, 2.1], [0.06, 4.1]], [0], { sides: 16, glass });
    for (const turn of [-1, -0.33, 0.33, 1]) draft(kit, [spot(FRONT + turn, 1.62, 2.1), [0, 4.1, 0], spot(FRONT + turn + Math.PI, 0.36, 4.7)]);
    for (const turn of [-1.24, -0.62, 0, 0.62, 1.24]) {
      kit.group({ turn: FRONT + turn }, () => patch(kit, turn ? [0.34, 0.42] : [0.5, 0.9], [0, turn ? 0.5 : 0.05, 1.6]));
    }
  },
  kit => {
    columns.forEach(([x, , z], i) => {
      const tall = heights[2][i];
      kit.group({ at: [x, 0, z] }, () => {
        blown(kit, [[COLUMN, 0.05], [COLUMN, tall]], [1], { sides: 6, glass });
        if ([1, 3, 5].includes(i)) blown(kit, [[COLUMN + 0.24, tall], [0, tall + 1.1]], [0], { sides: 6, glass });
      });
    });
  },
  kit => {
    for (const [x, z, y, size] of [[0.3, 0.3, 0.1, 1.74], [1.5, -1.1, 1.62, 1.14], [-1.05, -1.05, 2.5, 1.35]]) {
      kit.group({ at: [x, 0, z] }, () => {
        if (y > 1) blown(kit, [[0.66, 0.05], [0.4, 0.5], [0.36, y * 0.7], [0.56, y]].map(([out, up]) => [out * size, up]), [], { glass });
        // The nest, and the egg in it.
        draft(kit, loop(size * 0.62, y, 18).map(([px, py, pz], i) => [px, py + (i % 2) * 0.24, pz]));
        kit.group({ at: [0, y, 0] }, () => {
          blown(kit, oval(size), [], { sides: 14, glass });
          speckled(kit, size, 'planning', GLOW);
        });
      });
    }
  },
  kit => {
    crate(kit, [3.7, 1.8, 2.1], [0, 0.06, 0], { glass });
    for (const x of [-2, -0.66, 0.66, 2]) draft(kit, [[x, 1.8, -1.2], [x, 2.66, 0], [x, 1.8, 1.2]]);
    for (let i = -2; i <= 2; i++) draft(kit, [[i * 0.8 - 0.4, 2.66, 0], [i * 0.8, 4 - Math.abs(i) * 0.3, 0], [i * 0.8 + 0.4, 2.66, 0]]);
  },
  kit => {
    for (const side of [-1, 1]) {
      kit.group({ at: [side * 1.35, 0, 0] }, () => blown(kit, [[0.88, 0.06], [0.74, 2.4]], [1], { glass, sides: 8 }));
      draft(kit, arch(side, 2.4));
    }
    draft(kit, [[0, 4.84, 0], [0, 4.3, 0], [0.6, 3.6, 0], [0, 2.8, 0], [-0.6, 3.6, 0], [0, 4.3, 0]]);
  },
  kit => {
    kit.group({ at: [-1.06, 0.67, 0.16] }, () => blown(kit, oval(1.6), [1], { glass }));
    kit.group({ at: [0.62, 0, -0.85] }, () => blown(kit, [[0.85, 0.06], [0.69, 3.2]], [1], { glass, sides: 6 }));
    draft(kit, loop(1.32, 0.1, 12).map(([x, y, z]) => [x + 0.68, y, z + 0.8]));
    for (const x of [0.2, 1]) draft(kit, [[x, 3.2, -0.24], [x, 0.2, 0.48]]);
  },
  kit => {
    blown(kit, [[1.54, 0.06], [0.94, 2.1], [1.65, 2.1], [1.65, 3.1], [0.02, 3.96]], [2, 3], { glass });
    for (const side of [-1, 1]) draft(kit, [[0, 4.4, 0], [side, 4.98, 0.4], [side * 2.3, 5.2, -0.3], [0, 4, -0.55]]);
  },
  kit => {
    blown(kit, [[2, 0.06], [1.63, 1.68], [0, 2.32]], [0], { glass });
    for (const [x, h, width, lean] of veins) {
      kit.group({ at: [x, 1.14, -0.62], lean }, () => blown(kit, [[width, 0], [width * 0.82, h * 2.7], [0, h * 3.55]], [], { glass }));
    }
  },
  kit => {
    blown(kit, [[1.24, 0.06], [0.43, 1.38], [0.36, 4.3]], [], { glass });
    for (let i = 0; i < 6; i++) draft(kit, [[0, 4.3, 0], spot(i * TAU / 6, 1.16, 4.94), spot(i * TAU / 6, 2.12, 4.12)]);
    for (const [x, y, size] of [[-1.06, 2.3, 1.27], [1.2, 1.33, 0.97]]) {
      kit.group({ at: [x, y, 0.38] }, () => blown(kit, oval(size), [1], { glass }));
      draft(kit, [[0, y - 1, 0], [x, y, 0.38]]);
    }
  },
];
