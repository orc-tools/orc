// What orcs build here, out of bones, hides and basalt. Only the sides that face
// the viewer (+x and +z) get doors and windows.
import { blown, drawPlanLines as draft, GLOW, loop, patch } from '/js/townlet-draft.js';
import { chain, egg, FRONT, limb, oval, speckled, spot, trikeHead, TAU, TURN } from './cast.js';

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
];

/** What a plan is made of. */
const glass = 'hide';

/** The same three as a plan. */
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
];
