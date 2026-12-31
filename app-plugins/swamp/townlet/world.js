// Swamp: huts on stilts in a mossy bog. In the middle of town Gary stirs the
// cauldron, and everything that merged today stands around him as a rune stone.
// Only the sides that face the viewer (+x and +z) get doors and windows.
import { blown, crate, dot, drawPlanLines as draft, gabled, GLOW, patch, solid } from '/js/townlet-draft.js';
import { dapple } from '/js/townlet-ground.js';

const TURN = Math.PI / 2;
const FRONT = Math.PI / 4;
const TAU = Math.PI * 2;
/** Water lies this far below the plots. */
const WATER = -0.83;

/** A spot this many radians around, and this far out. */
const spot = (angle, far, y = 0) => [Math.cos(angle) * far, y, Math.sin(angle) * far];

// ── What grows and lives in the bog ──────────────────────────────────────────────────────────────

// Start at the notch so the triangles fan out from the stem, leaving the water visible.
const lily = [[0.08, 0], [0.89, -0.36], [0.34, -0.94], [-0.44, -0.87], [-1, -0.16], [-0.8, 0.6], [-0.05, 0.98], [0.69, 0.72], [0.98, 0.18]];

function pad(kit, at, size, flower = false) {
  kit.group({ at, turn: at[0] + at[2], scale: size }, () => {
    kit.slab('lily', lily, 0.09, [0, 0, 0], { shade: flower ? 1.15 : 0.94 });
    if (!flower) return;
    for (let i = 0; i < 5; i++) {
      kit.cone('flower.0', [0.29, 0.7], [-0.14, 0.18, 0], { sides: 4, tilt: 0.92, turn: i * TAU / 5, shade: 1 + (i % 2) * 0.3 });
    }
    kit.dome('flower.2', [0.22, 0.22], [-0.14, 0.36, 0], { sides: 5, detail: 1, glow: 0.45 });
  });
}

function tuft(kit, at, height, turn) {
  for (const lean of [-0.72, 0.06, 0.65]) {
    kit.cone(lean > 0.5 ? 'moss' : 'leaf.2', [height * 0.23, height * (1 - Math.abs(lean) * 0.32)], at, { sides: 3, turn, lean });
  }
}

function reeds(kit, count, spread) {
  kit.group({ at: [0, 0.001, 0], sway: 0.06 }, () => {
    for (let i = 0; i < count; i++) {
      const [x, z, tall] = [kit.random(-spread, spread), kit.random(-spread, spread), kit.random(0.7, 1.3)];
      if (i % 3 === 0) tuft(kit, [x, 0, z], tall * 0.68, i);
      else {
        kit.post('leaf.2', [0.04, tall], [x, 0, z], { sides: 3 });
        kit.post('trunk', [0.075, 0.34, 0.06], [x, tall - 0.16, z], { sides: 4, shade: 1.3 });
      }
    }
  });
}

function frog(kit) {
  kit.ball('frog', [0.3, 0.2, 0.34], [0, 0.2, 0]);
  kit.ball('belly', [0.21, 0.12, 0.14], [0, 0.15, 0.23], { detail: 0 });
  for (const side of [-1, 1]) {
    kit.ball('frog', [0.12, 0.13, 0.22], [side * 0.28, 0.13, -0.1], { detail: 0, shade: 0.92 });
    kit.ball('frog', 0.105, [side * 0.16, 0.4, 0.14], { detail: 0 });
    kit.ball('ivory', 0.066, [side * 0.17, 0.42, 0.2], { detail: 0 });
    kit.ball('brow', 0.04, [side * 0.175, 0.43, 0.255], { detail: 0 });
  }
}

function snail(kit) {
  kit.slab('snail', [[-0.17, -0.75], [-0.19, 0.4], [0, 0.72], [0.19, 0.4], [0.17, -0.75]], 0.17, [0, 0, 0], { round: 0.06 });
  kit.ball('snail', [0.17, 0.2, 0.18], [0, 0.27, 0.56], { detail: 0 });
  for (const side of [-1, 1]) {
    kit.bar('snail', [side * 0.07, 0.4, 0.6], [side * 0.15, 0.66, 0.74], 0.045);
    kit.ball('brow', 0.055, [side * 0.15, 0.69, 0.75], { detail: 0 });
  }
  kit.ball('shell', [0.3, 0.46, 0.46], [0, 0.52, -0.14]);
  for (const [radius, side] of [[0.3, 0.2], [0.15, 0.27]]) kit.ring('shellLine', [radius, 0.07], [side, 0.54, -0.14], { lean: TURN, sides: 10 });
}

/** Moss that hangs from a branch or a roof. */
const beard = (kit, at, long) => kit.cone('moss', [0.075, long], at, { sides: 4, tilt: Math.PI, shade: 0.9 });

/** A tree on its roots, with a flat round crown. */
function mangrove(kit, size) {
  kit.group({ at: [0, 0.001, 0], scale: size, sway: 0.018 }, () => {
    for (let i = 0; i < 4; i++) kit.bar('trunk', spot(i * TURN + 0.4, 0.52), spot(i * TURN + 0.4, 0.08, 0.71), 0.16, { sides: 3 });
    kit.post('trunk', [0.19, 0.9, 0.11], [0, 0.48, 0], { sides: 5, lean: 0.16 });
    kit.ball('leaf', [1.02, 0.59, 0.96], [-0.12, 1.56, 0], { shade: 0.86 });
    kit.ball('leaf', [0.81, 0.5, 0.73], [-0.28, 1.97, -0.09], { detail: 0, shade: 1.36 });
    kit.ball('leaf', [0.63, 0.42, 0.6], [0.55, 1.64, 0.32], { detail: 0, shade: 1.15 });
    kit.ball('leaf', [0.52, 0.37, 0.55], [-0.55, 1.4, 0.52], { detail: 0 });
    for (const [x, z, long] of [[0.3, 0.71, 0.65], [0.84, 0.1, 0.54], [-0.43, 0.85, 0.73], [0.58, 0.68, 0.47]]) beard(kit, [x, 1.48, z], long);
  });
}

/** A bald cypress: a wide foot, a tall trunk and a few thin layers of leaves. */
function cypress(kit, size) {
  kit.group({ at: [0, 0.001, 0], scale: size, sway: 0.02 }, () => {
    kit.spun('trunk', [[0.46, 0], [0.24, 0.24], [0.15, 0.75], [0.1, 1.9], [0.04, 2.9]], [0, 0, 0], { sides: 7 });
    [[0.86, 1.15], [0.68, 1.7], [0.46, 2.2], [0.27, 2.62]].forEach(([radius, y], i) => {
      kit.cone('leaf.1', [radius, 0.62], [0, y, 0], { sides: 7, turn: i * 0.7, shade: 0.9 + i * 0.09 });
      if (i < 2) for (const angle of [0.2, 0.9, 1.5]) beard(kit, spot(angle + i * 0.4, radius * 0.84, y + 0.06), 0.42);
    });
  });
}

/** An old willow whose branches reach the ground. */
function willow(kit) {
  kit.spun('trunk', [[0.62, 0], [0.36, 0.3], [0.26, 1.1], [0.34, 1.9]], [0, 0, 0], { sides: 7 });
  kit.group({ at: [0, 0.001, 0], sway: 0.02 }, () => {
    kit.dome('leaf.2', [1.75, 1.25], [0, 1.75, 0], { sides: 11, shade: 1.02 });
    kit.ball('leaf.2', [1.1, 0.5, 1.1], [0.1, 2.85, 0], { shade: 1.12 });
    for (let i = 0; i < 19; i++) {
      const angle = (i / 19) * TAU;
      const long = kit.random(0.85, 1.6);
      kit.cone('leaf.2', [kit.random(0.13, 0.2), long], spot(angle, kit.random(1.45, 1.72), 1.95), { sides: 4, tilt: Math.PI, shade: kit.random(0.84, 1.1) });
    }
  });
}

function mushrooms(kit) {
  for (const [x, z, size] of [[0, 0, 1], [0.34, 0.18, 0.66], [-0.24, 0.3, 0.52]]) {
    kit.post('ivory', [0.1 * size, 0.42 * size, 0.07 * size], [x, 0, z], { sides: 4 });
    kit.dome('cap', [0.34 * size, 0.27 * size], [x, 0.38 * size, z], { sides: 6, detail: 2 });
    for (const [angle, far, y] of [[0.2, 0.2, 0.55], [1.5, 0.23, 0.52], [3.7, 0.08, 0.61]]) {
      const [dx, , dz] = spot(angle, far * size);
      kit.dome('spore', [0.083 * size, 0.075 * size], [x + dx, y * size, z + dz], { sides: 4, detail: 1, lit: 'spore' });
    }
  }
  kit.light('spore', 1.5, [0.1, 0.4, 0.2], { strength: 0.6, day: 0 });
}

const small = [
  kit => mangrove(kit, kit.random(0.74, 1.24)),
  kit => {
    for (const [x, z, h] of [[-0.42, 0, 0.53], [0.12, 0.3, 0.35], [0.46, -0.32, 0.64]]) {
      kit.ball('leaf', [0.58, h, 0.53], [x, h * 0.5, z], { detail: 0, shade: 1 + x * 0.35 });
      kit.ball('flower.0', 0.14, [x, h * 1.35, z], { detail: 0 });
    }
  },
  kit => cypress(kit, kit.random(0.55, 1.32)),
  kit => reeds(kit, 6, 0.5),
  kit => {
    if (kit.chance(0.4)) return kit.group({ scale: kit.random(1.1, 1.65) }, mushrooms);
    kit.post('trunk', [0.42, 0.42, 0.34], [0, 0, 0], { sides: 8 });
    kit.post('crop', [0.3, 0.02], [0, 0.42, 0], { sides: 8 });
    kit.group({ at: [0.42, 0, 0.34], scale: 0.8 }, mushrooms);
  },
  kit => {
    kit.ball('rock', [0.5, 0.36, 0.42], [0, 0.12, 0], { detail: 0, turn: kit.random(0, 3) });
    kit.ball('moss', [0.36, 0.14, 0.3], [-0.03, 0.42, -0.02], { detail: 0 });
    kit.ball('rock', [0.26, 0.2, 0.24], [0.46, 0.06, 0.24], { detail: 0, turn: 1, shade: 1.1 });
    if (kit.chance(0.4)) kit.group({ at: [0.05, 0.42, 0.04], turn: FRONT, scale: 0.8 }, frog);
  },
];

/** A dark pool with water lilies on it. */
function pool(kit, wide) {
  kit.post('sand', [wide + 0.18, 0.04], [0, 0, 0], { sides: 11 });
  kit.post('shallow', [wide, 0.05], [0, 0, 0], { sides: 11, turn: 0.3 });
  kit.post('water', [wide * 0.85, 0.06], [-0.12, 0, 0.08], { sides: 10 });
  for (const [angle, size] of [[0, 0.36], [0.56, 0.23], [2.45, 0.29], [2.99, 0.4], [3.58, 0.2]]) {
    pad(kit, spot(angle, wide * 0.82, 0.065), size, size > 0.3);
  }
}

/** A stretch of open water. Keep both banks below the buildings' contact shadows. */
function inlet(kit, at, width, depth, turn) {
  kit.group({ at, turn, scale: [width, 1, depth] }, () => {
    dapple(kit, 'sand', 0, 1.09, [0, 0, 0], { from: 0.031, sides: 9 });
    dapple(kit, 'shallow', 1, 1.03, [0, 0, 0], { from: 0.033, sides: 9 });
    dapple(kit, 'water', 2, 0.9, [0.035, 0, -0.04], { from: 0.035, sides: 9, turn: 0.18 });
  });
}

const large = [
  // A pond where a frog sings.
  kit => {
    pool(kit, 1.62);
    pad(kit, [0.42, 0.07, 0.4], 0.46);
    kit.group({ at: [-1.35, 0, 0.75] }, () => reeds(kit, 9, 0.42));
    kit.group({ at: [1.15, 0, -1.3] }, () => cypress(kit, 0.85));
    kit.moving({ at: [0.42, 0.1, 0.4], turn: kit.random(0.3, 1.3) }, frog, (singer, t) => {
      const breath = Math.max(0, Math.sin(t * 0.9)) ** 3 * Math.abs(Math.sin(t * 9));
      singer.scale.set(1 + breath * 0.12, 1 - breath * 0.08, 1 + breath * 0.12);
      // Every now and then it hops around to look the other way.
      const hop = (t * 0.045) % 1;
      singer.position.y = hop > 0.96 ? Math.sin(((hop - 0.96) / 0.04) * Math.PI) * 0.45 : 0;
    });
  },
  // A willow on a rise.
  kit => {
    kit.ball('meadow', [2, 0.34, 1.9], [0, -0.05, 0]);
    kit.group({ at: [-0.2, 0.2, -0.2], scale: kit.random(0.84, 1.34) }, willow);
  },
  // A spring beneath the remains of a moss-grown stone arch.
  kit => {
    inlet(kit, [0, 0, 0], 2.1, 1.65, -0.45);
    const high = kit.random(1.6, 2.6);
    const broken = kit.chance(0.4);
    for (const side of [-1, 1]) {
      kit.post('rock', [0.61, broken && side > 0 ? 0.7 : high, 0.38], [side * 1.12, 0, 0], { sides: 5, lean: side * 0.09 });
      kit.ball('stone', [0.7, 0.38, 0.58], [side * 1.24, 0.12, 0.24], { detail: 0 });
      pad(kit, [side * 0.52, 0.04, side * 0.9], 0.38, side > 0);
    }
    kit.group({ at: broken ? [-0.23, high / 2, 0] : [0, high - 0.12, 0], lean: broken ? -0.73 : 0 }, () => {
      kit.box('stone', [3, 0.48, 0.86], [0, 0, 0], { round: 0.12 });
      kit.ball('moss', [1.65, 0.32, 0.62], [-0.15, 0.45, 0], { detail: 0 });
      tuft(kit, [0.56, 0.64, 0], 0.72, 1);
    });
    if (broken) kit.group({ at: [1.4, 0, -0.64] }, () => reeds(kit, 6, 0.48));
    else for (const x of [-0.73, -0.44, 0.66]) beard(kit, [x, high + 0.28, 0.46], kit.random(0.6, 1.35));
  },
  // A grove, with something that glows in the middle of it.
  kit => {
    for (const [x, z, size] of [[-0.95, -0.7, 1.12], [0.6, -1, 0.95], [1.35, 0.35, 0.8]]) kit.group({ at: [x, 0, z] }, () => cypress(kit, size));
    kit.group({ at: [-0.1, 0, 0.75], scale: 1.35 }, mushrooms);
    kit.group({ at: [-1.25, 0, 0.8] }, () => reeds(kit, 6, 0.3));
  },
  // A boat that nobody came back for.
  kit => {
    pool(kit, 1.5);
    kit.group({ at: [0.1, -0.04, 0.1], turn: 0.9, lean: 0.24, tilt: -0.08 }, () => {
      kit.slab('wood', [[-0.34, -0.95], [-0.48, 0.1], [0, 1.15], [0.48, 0.1], [0.34, -0.95]], 0.34, [0, 0, 0], { shade: 0.82 });
      kit.slab('soil', [[-0.24, -0.8], [-0.36, 0.1], [0, 0.92], [0.36, 0.1], [0.24, -0.8]], 0.02, [0, 0.34, 0]);
      kit.box('wood', [0.76, 0.05, 0.18], [0, 0.35, -0.2]);
      kit.ball('moss', [0.2, 0.1, 0.26], [-0.28, 0.36, 0.3], { detail: 0 });
    });
    kit.group({ at: [1.3, 0, -0.7] }, () => mangrove(kit, 0.95));
    kit.group({ at: [-1.2, 0, 0.9] }, () => reeds(kit, 7, 0.36));
  },
  // A snail on its evening walk.
  kit => {
    kit.ball('meadow', [1.5, 0.16, 1.3], [0, -0.03, 0]);
    kit.group({ at: [-1.1, 0, -0.9] }, () => mangrove(kit, 1.05));
    kit.group({ at: [1.2, 0, -0.5], scale: 1.1 }, mushrooms);
    kit.moving({ at: [0.1, 0.1, 0.45] }, snail, (walker, t) => {
      const [angle, far] = [t * 0.05, 0.85];
      walker.position.set(Math.sin(angle) * far, 0, Math.cos(angle) * far * 0.6);
      walker.rotation.y = angle + TURN;
      walker.scale.z = 1 + Math.sin(t * 1.6) * 0.05;
    });
  },
];

// ── How the bog builds ───────────────────────────────────────────────────────────────────────────

/** A lantern that hangs from a hook. */
function lantern(kit, [x, y, z], lit = true) {
  kit.bar('beam', [x, y, z], [x, y + 0.2, z], 0.04);
  kit.post('light', [0.1, 0.24, 0.14], [x, y - 0.22, z], { sides: 6, lit });
  kit.cone('beam', [0.18, 0.12], [x, y + 0.02, z], { sides: 6 });
  kit.post('timber', [0.08, 0.06, 0.13], [x, y - 0.28, z], { sides: 6 });
}

/** A round window in its frame. */
function porthole(kit, at, radius, turn, busy) {
  kit.group({ at, turn }, () => {
    kit.post('beam', [radius + 0.07, 0.06], [0, 0, 0], { tilt: TURN, sides: 9 });
    kit.post('glass', [radius, 0.05], [0, 0, 0.035], { tilt: TURN, sides: 9, lit: busy });
    kit.box('beam', [0.035, radius * 2, 0.03], [0, -radius, 0.09]);
    kit.box('beam', [radius * 2, 0.035, 0.03], [0, -0.02, 0.09]);
  });
}

function framedWindow(kit, at, turn, busy) {
  kit.group({ at, turn }, () => {
    kit.box('beam', [0.44, 0.52, 0.06]);
    kit.window([0.32, 0.38], [0, 0.07, 0.02], { lit: busy });
    kit.box('beam', [0.035, 0.38, 0.03], [0, 0.07, 0.07]);
  });
}

function doorway(kit, at, turn, busy) {
  kit.group({ at, turn }, () => {
    kit.box('beam', [0.68, 0.92, 0.08]);
    kit.box('door', [0.5, 0.8, 0.12]);
    kit.ball('ember', 0.04, [0.15, 0.4, 0.08], { detail: 0 });
    lantern(kit, [0.5, 0.78, 0.16], busy);
  });
}

/** Two crossed tusks, the way orcs finish a gable. They face the front. */
function tusks(kit, at, size, turn = 0) {
  kit.group({ at, turn, scale: size }, () => {
    for (const side of [-1, 1]) {
      kit.bar('ivory', [side * -0.14, -0.2, 0], [side * 0.2, 0.3, 0], 0.13, { sides: 6 });
      kit.bar('ivory', [side * 0.2, 0.28, 0], [side * 0.33, 0.66, 0], 0.1, { sides: 6 });
      kit.cone('ivory', [0.05, 0.4], [side * 0.325, 0.64, 0], { sides: 6, lean: side * 0.16 });
    }
  });
}

/** A roof that curls up at its eaves, with moss on it. */
function curled(kit, [x, y, z], [w, d], height) {
  kit.box('beam', [w + 0.7, 0.08, d + 0.7], [x, y - 0.07, z]);
  kit.hip('roof', [w + 0.82, height * 0.38, d + 0.82], [x, y + 0.01, z], { shade: 0.74 });
  kit.hip('roof', [w + 0.34, height * 0.69, d + 0.34], [x, y + height * 0.1, z]);
  kit.hip('roof', [w * 0.69, height * 0.69, d * 0.69], [x, y + height * 0.38, z], { shade: 1.24 });
  for (const [sx, sz] of [[-1, 1], [1, 1], [1, -1]]) {
    const tip = [x + sx * (w / 2 + 0.52), y + 0.28, z + sz * (d / 2 + 0.52)];
    kit.bar('beam', [x + sx * (w / 2 + 0.23), y + 0.02, z + sz * (d / 2 + 0.23)], tip, 0.12, { sides: 4 });
    kit.cone('timber', [0.1, 0.18], tip, { sides: 4 });
  }
  kit.ball('moss', [0.34, 0.12, 0.21], [x - w * 0.2, y + 0.07, z + d / 2 + 0.26], { detail: 0 });
  beard(kit, [x - w * 0.2, y + 0.08, z + d / 2 + 0.39], 0.37);
  beard(kit, [x - w * 0.2 - 0.16, y + 0.08, z + d / 2 + 0.36], 0.23);
}

/** One floor of boards between its corner posts. */
function storey(kit, [x, y, z], [w, d], busy, { door = false, tall = 0.95 } = {}) {
  kit.box('wall', [w, tall, d], [x, y, z]);
  for (const line of [0.32, 0.64]) kit.box('wood', [w + 0.03, 0.035, d + 0.03], [x, y + tall * line, z], { shade: 0.8 });
  for (const [sx, sz] of [[-1, 1], [1, 1], [1, -1]]) kit.box('beam', [0.16, tall, 0.16], [x + sx * (w / 2), y, z + sz * (d / 2)]);
  const count = w > 1.8 ? 2 : 1;
  for (let i = 0; i < count; i++) {
    const along = (i - (count - 1) / 2) * 0.92;
    if (!(door && i === 0)) framedWindow(kit, [x + along, y + tall * 0.3, z + d / 2], 0, busy);
    framedWindow(kit, [x + w / 2, y + tall * 0.3, z - along], TURN, busy);
  }
  if (door) doorway(kit, [x - (count - 1) * 0.46, y, z + d / 2], 0, busy);
}

/** A deck on stilts. */
function deck(kit, [x, y, z], [w, d]) {
  for (const [sx, sz] of [[-1, 1], [0, 1], [1, 1], [1, 0], [1, -1]]) {
    kit.bar('beam', [x + sx * (w / 2 - 0.1), 0, z + sz * (d / 2 - 0.1)], [x + sx * (w / 2 - 0.18), y - 0.1, z + sz * (d / 2 - 0.18)], 0.15, { sides: 5 });
  }
  kit.box('wood', [w, 0.13, d], [x, y - 0.13, z]);
  kit.box('beam', [w + 0.06, 0.07, d + 0.06], [x, y - 0.17, z]);
}

/** Steps from the ground up to a deck, climbing away from +z. */
function steps(kit, [x, y, z]) {
  for (let i = 0; i < 4; i++) kit.box('wood', [0.8, 0.08, 0.26], [x, y - 0.14 - i * (y / 4.4), z + 0.14 + i * 0.22], { shade: 1.06 - i * 0.05 });
  for (const side of [-0.42, 0.42]) kit.bar('beam', [x + side, 0, z + 0.98], [x + side, y - 0.05, z + 0.04], 0.07);
}

function chimney(kit, at, height, busy) {
  const [x, y, z] = at;
  kit.post('stone', [0.2, height, 0.16], at, { sides: 6, shade: 0.86 });
  kit.post('stone', [0.24, 0.1], [x, y + height, z], { sides: 6, shade: 0.72 });
  if (busy) kit.smoke('smoke', [x, y + height + 0.1, z], { size: 0.28, height: 2.5, count: 5, speed: 0.11 });
}

/** The approach to a house follows its turn, rather than the grid. */
function stones(kit, turn) {
  const bend = kit.random(-0.92, 0.92);
  kit.group({ turn }, () => {
    for (let i = 0; i < 6; i++) {
      const x = Math.sin(i * 0.65) * bend;
      kit.post('stone', [kit.random(0.21, 0.29), 0.08], [x, 0, 1.55 + i * 0.55], { sides: 5, turn: i, shade: kit.random(0.85, 1.16) });
    }
  });
}

function jetty(kit, at, turn) {
  kit.group({ at, turn }, () => {
    for (let i = 0; i < 8; i++) kit.box('wood', [1.14 - i % 3 * 0.06, 0.1, 0.26], [0, 0.025, i * 0.29], { shade: 1 - i % 3 * 0.08 });
    for (const x of [-0.48, 0.48]) {
      kit.post('beam', [0.1, 0.47], [x, 0, 0], { sides: 5 });
      kit.post('timber', [0.11, 0.075], [x, 0.32, 0], { sides: 5 });
    }
  });
}

const waterside = [
  // A pair of net sheds, sharing one long wharf. Either one can grow taller.
  (kit, level, busy, plan) => {
    const side = kit.pick([-1, 1]);
    kit.group({ turn: FRONT - 0.18 }, () => {
      if (plan) crate(kit, [4.6, 0.18, 2.2], [0, 0.55, 0], { glass });
      else {
        inlet(kit, [0, 0, 0.65], 3.55, 1.95, -0.2);
        deck(kit, [0, 0.72, 0], [4.6, 2.2]);
        steps(kit, [0, 0.72, 1.08]);
        jetty(kit, [0, 0, 2.05], 0);
        pad(kit, [-1.65, 0.04, 1.72], 0.55, true);
        pad(kit, [1.71, 0.04, 1.48], 0.37);
        // A fishing net drying in front of the taller shed.
        kit.group({ at: [side * 1.35, 0.72, 0.94] }, () => {
          for (const x of [-0.7, 0.7]) kit.post('beam', [0.06, 0.87], [x, 0, 0]);
          for (const y of [0.18, 0.46, 0.74]) kit.box('crop', [1.47, 0.045, 0.045], [0, y, 0]);
          for (let i = -2; i <= 2; i++) kit.box('crop', [0.045, 0.62, 0.045], [i * 0.24, 0.16, 0.02]);
        });
      }
      for (const sign of [-1, 1]) {
        const tall = sign === side ? 1 + level * 0.37 : 1 + Math.max(0, level - 3) * 0.32;
        kit.group({ at: [sign * 1.24, 0.72, -0.16] }, () => {
          if (plan) {
            crate(kit, [1.52, tall, 1.48], [0, 0, 0], { glass });
            return swept(kit, tall, 1.52, 1.16);
          }
          storey(kit, [0, 0, 0], [1.52, 1.48], busy, { door: sign !== side, tall });
          if (tall > 1.9) {
            kit.box('beam', [1.68, 0.12, 1.64], [0, tall - 0.83, 0]);
            porthole(kit, [0, tall - 0.46, 0.74], 0.21, 0, busy);
          }
          curled(kit, [0, tall, 0], [1.52, 1.48], sign === side ? 1.48 : 0.86);
        });
      }
    });
  },
  // A houseboat. The reeds of its fan sail follow the same ribs in the plan.
  (kit, level, busy, plan) => {
    const top = 3.25 + level * 0.48;
    kit.group({ turn: FRONT + kit.pick([-0.28, 0.28]) }, () => {
      if (plan) {
        draft(kit, [[-2.58, 0.86, 0], [-1.74, 0.12, 0.86], [1.72, 0.12, 0.86], [2.58, 0.86, 0], [-2.58, 0.86, 0]], [[0.36, 0.7, 0], [0.36, top + 0.38, 0]]);
        crate(kit, [1.9, 1, 1.38], [-0.84, 0.7, 0], { glass });
      } else {
        inlet(kit, [0, 0, 0.5], 3.66, 2.48, 0);
        jetty(kit, [0.86, 0, 0.96], 0.3);
        for (const [x, z] of [[-2.25, 1.18], [-1.61, 1.53], [1.96, -0.96]]) pad(kit, [x, 0.04, z], x < -2 ? 0.55 : 0.32, x < -2);
        const hull = [[-2.62, 0], [-1.61, 0.94], [1.52, 0.94], [2.66, 0], [1.52, -0.94], [-1.61, -0.94]];
        kit.slab('wood', hull, 0.6, [0, 0, 0]);
        kit.slab('beam', hull, 0.12, [0, 0.6, 0]);
        for (const x of [-1.18, -0.38, 0.42, 1.22]) kit.post('timber', [0.12, 0.06], [x, 0.36, 0.94], { sides: 6, tilt: TURN });
        storey(kit, [-0.84, 0.72, 0], [1.9, 1.38], busy, { door: true });
        kit.hip('roof', [2.48, 0.54, 1.94], [-0.84, 1.66, 0], { ridge: 0.65 });
        kit.post('beam', [0.09, top - 0.34], [0.36, 0.72, 0]);
        kit.bar('wood', [1.96, 0.68, 0], [2.77, 1.53, 0], 0.18);
        lantern(kit, [2.57, 1.18, 0.05], busy);
        if (level >= 3) chimney(kit, [-1.48, 1.86, 0], 0.82, busy);
      }
      const edge = [[0.36, 1.26], [1.94, 1.52], [2.28, top * 0.64], [2.04, top * 0.87], [0.36, top + 0.15]];
      kit.slab(plan ? glass : 'cloth.0', edge, 0.06, [0, 0, -0.04], { tilt: -TURN, clear: plan ? 0.5 : 0 });
      const corners = edge.map(([x, y]) => [x, y, 0]);
      if (plan) return draft(kit, corners, [corners[0], corners[2]]);
      kit.slab('roof', [[0.36, top - 0.57], [2.04, top * 0.87], [0.36, top + 0.15]], 0.07, [0, 0, 0.01], { tilt: -TURN });
      for (let i = 1; i < corners.length; i++) {
        kit.bar('timber', corners[i - 1], corners[i], 0.085);
        if (i === 2 || i === 3) kit.bar('wood', [0.36, 1.26 + (i - 1) * 0.58, 0], corners[i], 0.065);
      }
    });
  },
  // A pagoda on stilts, with a landing in the lilies.
  (kit, level, busy, plan) => {
    if (plan) return plans.pagoda(kit);
    inlet(kit, [0.44, 0, 0.51], 3.32, 2.74, kit.random(-0.66, 0.66));
    jetty(kit, [-0.44, 0, 2.54], 0.46);
    pad(kit, [1.02, 0.04, 2.29], 0.46, true);
    pad(kit, [1.64, 0.04, 2.09], 0.29);
    pad(kit, [2.63, 0.04, -0.18], 0.38);
    const floors = level >= 4 ? 3 : level >= 2 ? 2 : 1;
    const wide = floor => 2.35 - floor * 0.36;
    const y = 0.72;
    deck(kit, [0, y, 0], [3.3, 3.3]);
    steps(kit, [-0.46, y, 1.62]);
    for (let floor = 0; floor < floors; floor++) {
      const at = [0, y + floor * 1.36, 0];
      storey(kit, at, [wide(floor), wide(floor)], busy, { door: floor === 0, tall: 1.05 });
      if (floor < floors - 1) curled(kit, [0, at[1] + 1.05, 0], [wide(floor), wide(floor)], 0.62);
    }
    const top = y + (floors - 1) * 1.36 + 1.05;
    curled(kit, [0, top, 0], [wide(floors - 1), wide(floors - 1)], 1.35);
    if (level >= 3) {
      // A smaller one beside it.
      deck(kit, [1.55, 0.5, 1.1], [1.25, 1.35]);
      storey(kit, [1.55, 0.5, 1.1], [0.95, 0.95], busy, { tall: 0.8 });
      curled(kit, [1.55, 1.3, 1.1], [0.95, 0.95], 0.85);
    } else {
      // The open porch, before the side room takes its place.
      for (const [x, z] of [[0, 1.52], [1.52, 1.52], [1.52, 0], [1.52, -1.52]]) {
        kit.box('beam', [0.1, 0.32, 0.1], [x, y, z]);
      }
      kit.box('wood', [1.66, 0.09, 0.12], [0.76, y + 0.31, 1.52], { shade: 1.25 });
      kit.box('wood', [0.12, 0.09, 3.04], [1.52, y + 0.31, -0.06], { shade: 1.25 });
    }
    if (level >= 5) {
      kit.post('beam', [0.07, 0.95], [0, top + 1.3, 0]);
      kit.post('ember', [0.14, 0.24], [0, top + 1.62, 0], { sides: 6, glow: 0.6 });
      kit.cone('roof', [0.27, 0.2], [0, top + 1.86, 0], { sides: 6 });
      for (const [x, z] of [[-1.3, 1.3], [1.3, 1.3], [1.3, -1.3]]) lantern(kit, [x, y + 0.98, z], busy);
    } else {
      kit.ball('ember', 0.09, [0, top + 1.48, 0], { detail: 0 });
    }
  },
];

/** The white spots sit on the slope of the cap, above its pale gills. */
function toadstool(kit, at, scale, color) {
  kit.group({ at, scale }, () => {
    kit.post('cap', [1.24, 0.25, 1.85], [0, -0.18, 0], { sides: 12 });
    kit.dome(color, [1.96, 1.34], [0, 0, 0], { sides: 12, detail: 4, shade: 1.22 });
    for (let i = 0; i < 10; i++) {
      const near = i % 2 === 0;
      kit.group({ turn: i * TAU / 10 }, () => {
        kit.ball('ivory', near ? [0.22, 0.1, 0.22] : [0.3, 0.1, 0.3], [0, near ? 0.56 : 1.11, near ? 1.67 : 0.95], { detail: 0, tilt: near ? 1 : 0.41 });
      });
    }
    kit.ball('ivory', [0.24, 0.09, 0.24], [0.15, 1.32, 0], { detail: 0 });
  });
}

const woodland = [
  // A hollow tree.
  (kit, level, busy, plan) => {
    if (plan) return plans.hollow(kit);
    kit.post('soil', [2.33, 0.035], [0, 0, 0], { sides: 9, shade: 1.36 });
    stones(kit, FRONT);
    const tall = level >= 5 ? 4 : level >= 3 ? 3.1 : 1.75;
    kit.spun('trunk', [[1.85, 0], [1.4, 0.22], [1.15, 0.75], [1, 1.75], ...(tall > 2 ? [[0.86, 2.6], [0.92, tall]] : [])], [0, 0, 0], { sides: 9 });
    for (const angle of [-0.5, 0.25, 1.35, 2.1, 3.3, 4.4]) kit.bar('trunk', spot(angle, 1, 0.6), spot(angle, 2.2, -0.05), 0.4, { sides: 5, shade: 0.92 });
    kit.group({ turn: FRONT }, () => {
      doorway(kit, [0, 0.12, 1.24], 0, busy);
      kit.box('stone', [0.9, 0.12, 0.5], [0, 0, 1.5]);
    });
    porthole(kit, [0.36, 1.35, 1.02], 0.2, 0.34, busy);
    porthole(kit, [1.04, 1.28, 0.24], 0.2, 1.3, busy);
    for (const [i, radius] of [1.65, 1.31, 0.91, 0.53].entries()) {
      kit.cone('roof', [radius, 0.65 + i * 0.09], [0, tall - 0.06 + i * 0.27, 0], { sides: 9, turn: i * 0.36, shade: 0.74 + i * 0.17 });
    }
    kit.ball('moss', [0.4, 0.16, 0.34], [0.6, tall + 0.18, 0.98], { detail: 0 });
    kit.ball('ember', 0.12, [0, tall + 1.68, 0], { detail: 0 });
    for (const angle of [0.25, 0.98, 1.14, 1.4]) beard(kit, spot(angle, 1.47, tall), 0.42);
    chimney(kit, [-0.62, tall + 0.3, 0.3], 0.95, busy);
    if (level >= 2) {
      // A shed that leans on it.
      deck(kit, [1.62, 0.42, -0.5], [1.2, 1.5]);
      storey(kit, [1.55, 0.42, -0.5], [0.95, 1.2], busy, { tall: 0.8 });
      curled(kit, [1.55, 1.22, -0.5], [0.95, 1.2], 0.75);
    }
    if (level >= 3) {
      // A walk around it, and rooms further up.
      kit.post('wood', [1.55, 0.1], [0, 2, 0], { sides: 11 });
      kit.post('beam', [1.6, 0.06], [0, 1.95, 0], { sides: 11 });
      for (let i = 0; i < 8; i++) kit.bar('beam', spot(i * 0.42 - 0.7, 1.48, 2.1), spot(i * 0.42 - 0.7, 1.48, 2.45), 0.05);
      kit.ring('wood', [1.48, 0.07], [0, 2.46, 0], { sides: 11 });
      porthole(kit, [0.2, 2.72, 0.88], 0.17, 0.2, busy);
      porthole(kit, [0.88, 2.72, 0.2], 0.17, 1.36, busy);
    }
    if (level >= 4) {
      // A hut that hangs from it.
      kit.bar('beam', [-0.6, 1.3, 0.8], [-1.35, 2.15, 1], 0.12);
      storey(kit, [-1.3, 2.1, 0.75], [1.05, 1.05], busy, { tall: 0.8 });
      curled(kit, [-1.3, 2.9, 0.75], [1.05, 1.05], 0.85);
    }
    if (level >= 5) {
      kit.group({ at: [0, tall, 0], sway: 0.008 }, () => {
        for (const [x, y, z, size] of [[-1.15, 0.5, -0.7, 0.95], [0.9, 0.45, -1.05, 0.95], [1.45, 0.2, 0.25, 0.62], [-0.2, 1.05, -1.1, 0.85]]) {
          kit.ball('leaf', [size, size * 0.62, size], [x, y, z], { shade: 0.94 + size * 0.1 });
        }
      });
      for (const [x, z] of [[1.5, 0.55], [0.55, 1.5]]) lantern(kit, [x, tall - 0.2, z], busy);
    }
  },
  // The small caps sprout beside the big one, leaving a path to its door.
  (kit, level, busy, plan) => {
    const tall = 1.25 + 0.48 * level;
    const stem = [[1.22, 0], [0.93, 0.46], [0.74, tall - 0.62], [1.28, tall]];
    if (plan) {
      blown(kit, stem, [], { glass });
      blown(kit, [[1.96, tall], [1.66, tall + 0.72], [0.95, tall + 1.16], [0, tall + 1.34]], [0], { glass });
      return kit.group({ turn: FRONT }, () => patch(kit, [0.54, 0.8], [0, 0.12, 1.05]));
    }
    const color = kit.pick(['roof.2', 'roof.3']);
    const side = kit.pick([-1, 1]);
    kit.post('leaf.1', [2.7, 0.033], [0, 0, 0], { sides: 8 });
    stones(kit, FRONT + side * 0.32);
    kit.spun('cap', stem, [0, 0, 0], { sides: 10 });
    kit.group({ turn: FRONT }, () => {
      kit.box('wood', [0.8, 1.08, 0.46], [0, 0, 0.86]);
      doorway(kit, [0, 0.12, 1.1], 0, busy);
      for (const sign of [-1, 1]) {
        const x = sign * 1.79;
        const size = sign === side ? 0.36 : 0.49;
        const y = size * (1.65 + 0.27 * level);
        kit.post('cap', [size * 0.94, y, size * 0.6], [x, 0, 0.5], { sides: 7 });
        toadstool(kit, [x, y, 0.5], size, color);
        tuft(kit, [x, 0.04, 1.04], 0.49, sign);
      }
    });
    const radius = 0.93 - 0.19 * (0.88 - 0.46) / (tall - 0.62 - 0.46);
    for (const turn of [-0.22, 1.78]) kit.group({ turn }, () => porthole(kit, [0, 0.88, radius - 0.025], 0.22, 0, busy));
    if (level >= 3) porthole(kit, [0.55, tall - 1.1, 0.55], 0.27, FRONT, busy);
    toadstool(kit, [0, tall, 0], 1, color);
  },
  // A cabin high in a forked tree, with a ladder hanging off the balcony.
  (kit, level, busy, plan) => {
    const floor = 1.34 + 0.42 * level;
    const side = kit.pick([-1, 1]);
    const fork = [[0, 0, 0], [-0.38, floor * 0.58, 0], [0.92, floor, 0]];
    const branch = [[-0.38, floor * 0.58, 0], [side * 1.68, floor + 0.74, -0.72], [side * 1.68, floor + 2.16, -0.72]];
    if (plan) {
      draft(kit, fork, branch);
      crate(kit, [3.04, 0.16, 2.68], [0, floor - 0.16, 0], { glass });
      crate(kit, [2, 1.2, 1.72], [0, floor, 0], { glass });
      return swept(kit, floor + 1.2, 1.92, 1.1);
    }
    kit.ball('meadow', [2.38, 0.46, 1.96], [0, -0.12, 0], { detail: 0 });
    kit.group({ at: [-0.46, 0, 0.22] }, () => stones(kit, 0.12));
    for (const angle of [0, 1.24, 2.62, 4.3]) kit.bar('trunk', spot(angle, 1.72), fork[1], 0.45, { sides: 5 });
    for (const [base, joint, tip] of [fork, branch]) {
      kit.bar('trunk', base, joint, 0.74, { sides: 6 });
      kit.bar('trunk', joint, tip, 0.53, { sides: 5 });
    }
    kit.bar('trunk', fork[1], [-1.05, floor, 0], 0.48, { sides: 5 });
    kit.box('beam', [3.04, 0.16, 2.68], [0, floor - 0.16, 0]);
    for (const [x, z] of [[0.05, 1.24], [1.4, 1.24], [1.4, -1.24]]) kit.post('wood', [0.06, 0.47], [x, floor, z]);
    kit.box('timber', [1.49, 0.08, 0.09], [0.72, floor + 0.44, 1.24]);
    kit.box('timber', [0.09, 0.08, 2.56], [1.4, floor + 0.44, 0]);
    storey(kit, [0, floor, 0], [2, 1.72], busy, { door: true, tall: 1.2 });
    curled(kit, [0, floor + 1.2, 0], [2, 1.72], 1.1);
    for (const x of [-0.82, -0.1]) kit.bar('crop', [x, 0, 1.94], [x, floor, 1.34], 0.075);
    for (let y = 0.2; y < floor; y += 0.34) kit.box('wood', [0.92, 0.08, 0.15], [-0.46, y, 1.94 - 0.6 * y / floor]);
    kit.group({ at: branch[2], sway: 0.02 }, () => {
      kit.ball('leaf.1', [1.22, 0.87, 1.32], [0, 0, 0]);
      kit.ball('leaf.0', [1.15, 0.78, 1.18], [-side * 0.4, 0.63, 0], { detail: 0, shade: 1.18 });
      for (const angle of [0.34, 1.25, 1.52, 2.58]) beard(kit, spot(angle, 1, -0.12), kit.random(0.7, 1.54));
    });
    lantern(kit, [1.38, floor - 0.32, 1.21], busy);
  },
];

function field(kit, at, turn) {
  kit.group({ at, turn }, () => {
    kit.box('soil', [2.24, 0.08, 1.28], [0, 0, 0]);
    const gourds = kit.chance(0.5);
    for (let i = -2; i <= 2; i++) {
      if (gourds) {
        kit.ball('roof.2', kit.random(0.19, 0.27), [i * 0.43, 0.21, i % 2 ? 0.04 : -0.26], { detail: 0, shade: 1.3 });
      } else {
        kit.box('crop', [0.32, kit.random(0.21, 0.44), 1.18], [i * 0.43, 0, 0], { shade: kit.random(0.85, 1.18) });
      }
      tuft(kit, [i * 0.43, 0.12, 0.42], 0.56, 0);
    }
  });
}

/** The whole wheel turns as one piece, and stops when the crew rests. */
function millWheel(kit, at, busy, draw) {
  if (busy) kit.moving({ at }, draw, (wheel, t) => { wheel.rotation.z = t * 0.28; });
  else kit.group({ at }, draw);
}

const farmland = [
  // A longhouse with tusks on its gables, roof upon roof.
  (kit, level, busy, plan) => {
    if (plan) return plans.longhouse(kit);
    kit.post('path', [2.42, 0.035], [0, 0, 0], { sides: 8 });
    field(kit, [-0.93, 0, 3.12], 0.37);
    stones(kit, 0.27);
    /** Boards that overlap like scales, on both sides of a ridge along x. */
    const shingles = (at, [long, wide], height, dormers = []) => {
      kit.group({ at }, () => {
        kit.gable('wall', [long, height, wide]);
        const half = wide / 2 + 0.3;
        const steep = Math.atan2(height, wide / 2);
        const slope = half / Math.cos(steep);
        for (const side of [1, -1]) {
          for (let i = 0; i < 4; i++) {
            const middle = ((i + 0.5) / 4) * slope;
            kit.box('roof', [long + 0.5 - (i % 2) * 0.1, 0.12, slope / 4 + 0.08], [0, height - Math.sin(steep) * middle + 0.03, side * Math.cos(steep) * middle], { tilt: side * (steep - 0.2), shade: 1.1 - i * 0.075 });
          }
        }
        for (const x of dormers) {
          kit.group({ at: [x, height * 0.3, wide * 0.36] }, () => {
            kit.box('wall', [0.5, 0.46, 0.5], [0, 0, 0]);
            framedWindow(kit, [0, 0.02, 0.25], 0, busy);
            kit.gable('roof', [0.8, 0.32, 0.72], [0, 0.46, 0.02], { turn: TURN, shade: 0.94 });
          });
        }
        kit.box('beam', [long + 0.6, 0.15, 0.2], [0, height + 0.04, 0]);
        for (const x of [-long / 2, long / 2]) kit.box('timber', [0.13, 0.2, 0.23], [x, height + 0.02, 0]);
        kit.ball('moss', [0.5, 0.12, 0.26], [-long * 0.2, height * 0.5, wide * 0.29], { detail: 0, tilt: steep });
        tusks(kit, [long / 2 + 0.22, height, 0], 0.5 + wide * 0.17, TURN);
        porthole(kit, [long / 2 + 0.01, height * 0.36, 0], Math.min(0.2, wide * 0.12), TURN, busy);
      });
    };
    kit.box('stone', [3.3, 0.24, 2.15], [0, 0, 0], { shade: 0.9 });
    storey(kit, [0, 0.22, 0], [3.1, 1.95], busy, { door: level < 2, tall: 0.9 });
    shingles([0, 1.1, 0], [3.1, 1.95], 1.5, level < 2 ? [-0.75, 0.75] : [0.85]);
    if (level >= 2) {
      // A porch.
      kit.group({ at: [-0.5, 0, 1.4], turn: -TURN }, () => {
        kit.box('stone', [1.15, 0.24, 1.35], [0, 0, 0], { shade: 0.9 });
        shingles([0, 1.05, 0], [1.1, 1.2], 0.9);
        for (const [x, z] of [[0.45, 0.5], [0.45, -0.5]]) kit.post('beam', [0.08, 0.86], [x, 0.22, z]);
      });
      doorway(kit, [-0.5, 0.22, 1], 0, busy);
    }
    if (level >= 3) {
      storey(kit, [0, 2, 0], [2, 1], busy, { tall: 0.85 });
      shingles([0, 2.82, 0], [2, 1], 1);
    }
    if (level >= 4) {
      chimney(kit, [-1.25, 1.7, -0.3], 1.5, busy);
      kit.group({ at: [1.55, 0, 0.95] }, () => {
        kit.box('stone', [1.1, 0.24, 1.2], [0, 0, 0], { shade: 0.9 });
        storey(kit, [0, 0.22, 0], [0.95, 1.05], busy, { tall: 0.85 });
        curled(kit, [0, 1.07, 0], [0.95, 1.05], 0.95);
      });
    }
    if (level >= 5) {
      storey(kit, [0, 3.5, 0], [0.95, 0.75], busy, { tall: 0.7 });
      kit.hip('roof', [1.4, 0.4, 1.2], [0, 4.2, 0], { shade: 0.88 });
      kit.hip('roof', [1.05, 1.7, 0.9], [0, 4.3, 0]);
      kit.ball('ember', 0.1, [0, 6.05, 0], { detail: 0, glow: 0.5 });
    }
  },
  // A watermill straddling a narrow millpond. Its wheel dips into the water.
  (kit, level, busy, plan) => {
    const top = 1.49 + level * 0.34;
    const axle = [1.23, 1.08, 0.87];
    kit.group({ turn: FRONT - 0.27 }, () => {
      if (plan) {
        crate(kit, [2.4, top, 2.02], [-0.76, 0, 0], { glass });
        gabled(kit, [3.02, 1.45, 2.6], [-0.76, top, 0], { glass });
        return kit.group({ at: axle }, () => {
          kit.ring('planning', [1.12, 0.12], [0, 0, 0], { tilt: TURN, sides: 12, ...GLOW });
          draft(kit, [[-1.1, 0, 0], [1.1, 0, 0]], [[0, -1.1, 0], [0, 1.1, 0]]);
        });
      }
      inlet(kit, [1.03, 0, 0.87], 2.25, 2.06, 0.46);
      pad(kit, [1.48, 0.04, 2.2], 0.43, true);
      jetty(kit, [-0.72, 0, 1.33], 0.24);
      kit.box('stone', [2.63, 0.32, 2.32], [-0.76, 0, 0]);
      storey(kit, [-0.76, 0.3, 0], [2.4, 2.02], busy, { door: true, tall: top - 0.3 });
      if (level >= 3) {
        kit.box('beam', [2.6, 0.13, 2.16], [-0.76, top - 0.94, 0]);
        for (const x of [-1.31, -0.21]) framedWindow(kit, [x, top - 0.74, 1.01], 0, busy);
      }
      kit.gable('roof', [3.02, 1.45, 2.6], [-0.76, top, 0]);
      kit.box('beam', [3.25, 0.18, 0.21], [-0.76, top + 1.37, 0]);
      kit.box('wood', [0.82, 0.63, 0.8], [-0.72, top + 0.18, 0.82]);
      kit.gable('roof', [1.18, 0.49, 1.12], [-0.72, top + 0.8, 0.86], { turn: TURN, shade: 1.25 });
      porthole(kit, [-0.72, top + 0.56, 1.22], 0.22, 0, busy);
      kit.ball('moss', [0.53, 0.14, 0.26], [-1.74, top + 0.1, 1.21], { detail: 0 });
      beard(kit, [-1.66, top + 0.06, 1.33], 0.46);
      chimney(kit, [-1.42, top + 0.3, -0.43], 1.46, busy);
      kit.box('beam', [1.7, 0.2, 0.24], [0.64, 0.97, 0]);
      kit.post('wood', [0.17, 1.38], [1.23, 1.08, 0], { sides: 7, tilt: TURN });
      millWheel(kit, axle, busy, wheel => {
        wheel.ring('beam', [0.94, 0.18], [0, 0, 0.33], { tilt: TURN, sides: 12 });
        wheel.post('timber', [0.25, 0.15], [0, 0, 0.32], { tilt: TURN, sides: 8 });
        for (let i = 0; i < 10; i++) wheel.group({ lean: i * TAU / 10 }, () => {
          wheel.box('wood', [0.12, 0.93, 0.14], [0, 0, 0.31]);
          wheel.box('timber', [0.36, 0.13, 0.8], [0, 0.99, 0]);
        });
      });
    });
  },
  // A wind pump on a stone footing, with canvas over four wooden spars.
  (kit, level, busy, plan) => {
    const top = 2.74 + level * 0.4;
    const tower = [[1.57, 0], [1.32, 0.44], [0.88, top], [1.36, top + 0.08], [0, top + 1.38]];
    const axle = [0, top - 0.46, 1.6];
    if (plan) blown(kit, tower, [1, 3], { glass });
    else {
      kit.post('path', [2.33, 0.036], [0, 0, 0], { sides: 9 });
      field(kit, [2.35, 0, 0.68], TURN - 0.28);
      stones(kit, FRONT);
      kit.spun('wall', tower.slice(0, 3), [0, 0, 0], { sides: 10 });
      kit.post('stone', [1.68, 0.48, 1.38], [0, 0, 0], { sides: 10 });
      kit.post('beam', [1.3, 0.14], [0, 1.46, 0], { sides: 10 });
      kit.cone('roof', [1.47, 1.46], [0, top, 0], { sides: 10 });
      kit.cone('roof', [1.14, 1.48], [0, top + 0.25, 0], { sides: 10, shade: 1.2 });
      kit.group({ turn: FRONT }, () => doorway(kit, [0, 0.43, 1.28], 0, busy));
      const slope = (1.32 - 0.88) / (top - 0.44);
      const radius = 1.32 - slope * (1.83 - 0.44);
      for (const turn of [-0.16, 0.83, 1.8]) kit.group({ turn }, () => {
        kit.group({ at: [0, 1.83, radius], tilt: -Math.atan(slope) }, () => framedWindow(kit, [0, 0, 0], 0, busy));
      });
    }
    kit.group({ turn: FRONT - 0.24 }, () => {
      if (!plan) kit.post('beam', [0.19, 1], [0, top - 0.46, 0.76], { tilt: TURN });
      millWheel(kit, axle, busy, wheel => {
        wheel.post(plan ? 'planning' : 'timber', [0.27, 0.28], [0, 0, 0], { tilt: TURN, sides: 8, glow: plan });
        for (let i = 0; i < 4; i++) wheel.group({ lean: 0.56 + i * TURN }, () => {
          if (plan) return draft(wheel, [[0, 0, 0], [0, 2.13, 0], [0.56, 2.13, 0], [0.4, 0.67, 0], [0, 0.67, 0]]);
          wheel.box('beam', [0.13, 2.24, 0.13], [0, 0, 0]);
          wheel.box('cloth.0', [0.52, 1.51, 0.08], [0.29, 0.59, 0]);
          for (const y of [0.62, 1.32, 2.04]) wheel.box('wood', [0.65, 0.07, 0.08], [0.26, y, 0.05]);
          wheel.box('roof', [0.52, 0.21, 0.09], [0.29, 1.8, 0]);
        });
      });
    });
  },
];

/** How high the scaffolding has to reach at each level. */
const builtTo = [1.7, 2.5, 3, 3.6, 3.9];

// ── Outlines for the more intricate buildings ────────────────────────────────────────────────────

/** What they are made of. */
const glass = 'door';

/** A roof that curls up at its eaves. It ends in a point, or at the walls of a floor that is `narrow` wide. */
function swept(kit, y, wide, height, narrow = 0) {
  const [eave, end] = [wide / 2 + 0.38, narrow / 2];
  kit.spun(glass, [[eave * Math.SQRT2, 0], [Math.max(0.001, end * Math.SQRT2), height]], [0, y, 0], { sides: 4, turn: FRONT, clear: 0.5 });
  const ribs = [[-1, 1], [1, 1], [1, -1]].map(([x, z]) => [[eave + 0.3, 0.34], [eave, 0.04], [end + (eave - end) * 0.42, height * 0.4], [end, height]].map(([out, up]) => [x * out, y + up, z * out]));
  draft(kit, ...ribs, ribs.map(rib => rib[1]));
}

const plans = {
  pagoda(kit) {
    const [deck, wide, narrow] = [0.72, 2.35, 1.7];
    kit.box(glass, [3.3, 0.13, 3.3], [0, deck - 0.13, 0], { clear: 0.5 });
    draft(kit, [[-1.65, deck, 1.65], [1.65, deck, 1.65], [1.65, deck, -1.65]], ...[[-1.5, 1.5], [0, 1.5], [1.5, 1.5], [1.5, 0], [1.5, -1.5]].map(([x, z]) => [[x, 0.05, z], [x, deck, z]]));
    crate(kit, [wide, 1.05, wide], [0, deck, 0], { glass });
    swept(kit, deck + 1.05, wide, 0.46, narrow);
    crate(kit, [narrow, 0.9, narrow], [0, deck + 1.51, 0], { glass });
    swept(kit, deck + 2.41, narrow, 1.45);
    kit.ball('planning', 0.14, [0, deck + 3.98, 0], { detail: 1, ...GLOW });
    for (const turn of [0, TURN]) {
      kit.group({ turn }, () => {
        patch(kit, [0.5, 0.8], [0, deck, wide / 2]);
        for (const x of [-0.42, 0.42]) patch(kit, [0.3, 0.38], [x, deck + 1.76, narrow / 2]);
      });
    }
  },
  hollow(kit) {
    const tall = 3;
    blown(kit, [[1.5, 0.05], [1.16, 0.4], [1.02, 1], [0.94, 2], [1, tall]], [], { glass });
    // Its roots, and a branch on each side.
    draft(kit, ...[-0.4, 0.3, 1.27, 1.97].map(angle => [spot(angle, 1.06, 0.72), spot(angle, 1.42, 0.24), spot(angle, 2.25, 0.05)]));
    for (const [angle, y, size] of [[FRONT - TURN, 1.5, 1], [FRONT + TURN, 2, 0.8]]) {
      const at = (out, up) => spot(angle, 0.94 + out * size, y + up * size);
      draft(kit, [at(0, 0), at(0.6, 0.3), at(0.95, 0.95)], [at(0.6, 0.3), at(1.2, 0.36)]);
    }
    blown(kit, [[1.5, tall - 0.05], [0.96, tall + 0.62], [0.42, tall + 1.3], [0, tall + 2.1]], [0], { sides: 14, glass });
    kit.group({ turn: FRONT }, () => patch(kit, [0.56, 0.86], [0, 0.1, 1.16]));
    for (const [turn, y] of [[0.3, 1.25], [1.27, 1.25], [FRONT, 2.1]]) kit.group({ turn }, () => dot(kit, 0.21, [0, y, 0.98]));
  },
  longhouse(kit) {
    crate(kit, [3.1, 1.05, 1.95], [0, 0.05, 0], { glass });
    gabled(kit, [3.5, 1.5, 2.5], [0, 1.1, 0], { glass });
    crate(kit, [1.9, 0.85, 0.95], [0, 2.05, 0], { glass });
    gabled(kit, [2.3, 1, 1.45], [0, 2.9, 0], { glass });
    // The tusks on both ends of its ridge.
    for (const x of [-1.15, 1.15]) draft(kit, ...[-1, 1].map(side => [[-0.3, -0.3], [0.3, 0.3], [0.54, 0.76], [0.46, 1.24]].map(([out, up]) => [x, 3.9 + up, side * out])));
    patch(kit, [0.6, 0.82], [0, 0.1, 1]);
    for (const x of [-1, 1]) patch(kit, [0.34, 0.4], [x, 0.4, 1]);
    kit.group({ turn: TURN }, () => {
      for (const x of [-0.45, 0.45]) patch(kit, [0.34, 0.4], [x, 0.4, 1.55]);
      dot(kit, 0.22, [0, 1.6, 1.74]);
    });
  },
};

// ── Who lives here ───────────────────────────────────────────────────────────────────────────────

/** Gary, who has been cooking since this morning. He faces +z. */
function gary(kit) {
  for (const side of [-1, 1]) kit.box('hide', [0.3, 0.42, 0.34], [side * 0.22, 0, 0]);
  kit.post('hide', [0.56, 1.05, 0.44], [0, 0.36, 0], { sides: 9 });
  kit.box('cloth.0', [0.62, 0.95, 0.12], [0, 0.34, 0.45], { tilt: -0.1 });
  kit.post('beam', [0.57, 0.12], [0, 0.62, 0], { sides: 9 });
  for (const side of [-1, 1]) {
    kit.ball('skin.0', 0.24, [side * 0.52, 1.26, 0.02]);
    kit.bar('skin.0', [side * 0.56, 1.24, 0.04], [side * 0.5, 0.98, 0.52], 0.24, { sides: 7 });
    kit.bar('skin.0', [side * 0.5, 0.98, 0.5], [side * 0.12, 1.18, 0.86], 0.2, { sides: 7 });
    kit.ball('skin.0', 0.15, [side * 0.1, 1.2, 0.9], { detail: 0 });
  }
  kit.moving({ at: [0, 1.38, 0.06] }, face => {
    face.ball('skin.0', [0.52, 0.56, 0.5], [0, 0.46, 0], { detail: 2 });
    face.ball('skin.0', [0.32, 0.26, 0.32], [0, 0.12, 0.1]);
    face.cone('brow', [0.1, 0.2], [0, 0.32, 0.5], { sides: 4 });
    for (const side of [-1, 1]) {
      face.cone('skin.0', [0.19, 0.52], [side * 0.45, 0.43, 0], { sides: 5, lean: side * -1.02 });
      face.ball('ivory', 0.12, [side * 0.2, 0.52, 0.42]);
      face.ball('brow', 0.062, [side * 0.19, 0.51, 0.52], { detail: 0 });
      face.ball('ivory', 0.022, [side * 0.19 - 0.02, 0.535, 0.57], { detail: 0, glow: 0.7 });
      face.box('brow', [0.31, 0.1, 0.1], [side * 0.2, 0.65, 0.43], { lean: side * 0.3 });
      face.cone('ivory', [0.075, 0.26], [side * 0.18, 0.08, 0.42], { sides: 5, lean: side * -0.2 });
    }
  }, (head, t) => {
    head.rotation.y = Math.sin(t * 0.31) * 0.3;
    head.rotation.x = -0.15 + Math.sin(t * 0.83) * 0.05;
  });
}

/** One of the small ones who do the work. They face +z. */
function orc(kit, { clothes, hair = false }) {
  for (const side of [-1, 1]) kit.box('hide', [0.11, 0.17, 0.13], [side * 0.085, 0, 0]);
  kit.post(clothes, [0.215, 0.42, 0.15], [0, 0.14, 0], { sides: 7 });
  kit.post('hide', [0.215, 0.05], [0, 0.25, 0], { sides: 7 });
  kit.ball('skin', [0.18, 0.185, 0.17], [0, 0.72, 0], { detail: 1 });
  kit.box('brow', [0.2, 0.04, 0.05], [0, 0.755, 0.145]);
  for (const side of [-1, 1]) {
    kit.cone('skin', [0.06, 0.22], [side * 0.15, 0.71, 0], { sides: 4, lean: side * -1.2 });
    kit.cone('ivory', [0.025, 0.08], [side * 0.065, 0.62, 0.155], { sides: 4 });
    kit.bar('skin', [side * 0.17, 0.5, 0], [side * 0.22, 0.3, 0.11], 0.08);
    if (hair) {
      kit.bar('hair', [side * 0.15, 0.76, 0.02], [side * 0.19, 0.42, 0.08], 0.075);
      kit.box('ember', [0.085, 0.03, 0.085], [side * 0.185, 0.46, 0.07]);
    }
  }
  if (hair) kit.dome('hair', [0.195, 0.17], [0, 0.755, -0.015], { sides: 8 });
}

export const agents = {
  scale: 1.2,
  verge(kit) {
    kit.group({ at: [-3.38, 0, 1.36], scale: .56 }, willow);
    kit.group({ at: [3.65, 0, -.5] }, () => reeds(kit, 8, .59));
    kit.post('trunk', [.1, 1.45], [3.6, 0, 1.1]);
    lantern(kit, [3.6, 1.45, 1.1]);
  },
  edge(kit) {
    pad(kit, [0, WATER, 0], .78, true);
    pad(kit, [.6, WATER, .97], .45);
  },
};

export default {
  around: 'water',
  air: { day: 'dust', night: 'fireflies' },
  light: { from: [-0.48, 0.78, 0.55], sky: 1.1 },
  day: {
    ground: '#79a761', meadow: '#97bb63', soil: '#665044', rock: '#86958a', sand: '#ac9562', path: '#bd9e69',
    leaf: ['#66a044', '#318264', '#a3bc47', '#d5a23d'], trunk: '#694739', crop: '#e1bc70', flower: ['#ff91b5', '#ffffff', '#ffe687'],
    water: '#388e89', shallow: '#7fcab0', deep: '#205a68', foam: '#d1f5df',
    wall: '#d8ab72', beam: '#57382f', wood: '#b37848', stone: '#acb3a7', door: '#31796b', glass: '#457078', metal: '#53606c',
    roof: ['#548d47', '#287d86', '#c95c34', '#815a95'], cloth: ['#efe6c3', '#dccb9e', '#c9d9b5'],
    skin: ['#7db548', '#6aa142', '#93c15c', '#5e9340'], hat: '#5fa854', helmet: '#e9b54b', vest: '#ff8a35',
    light: '#ffbf61', smoke: '#e7ede3', sun: '#fff1d0', sky: '#c8e7fc', haze: '#b4d8cb', accent: '#a6e34f',
    // Of its own
    moss: '#accc59', lily: '#72b64c', frog: '#7fc24f', belly: '#cdeaa0', snail: '#c2ad84', shell: '#a8623f', shellLine: '#6d3e27',
    cap: '#e9dcc0', spore: '#8ff0c4', hide: '#6b4c35', hair: '#5a3a29', brow: '#26392d', ivory: '#f4e9cf',
    pot: '#303745', brew: '#8cdb43', bubble: '#e3ffad', rune: '#b98cf0', timber: '#dba64b', witch: '#46608c',
    // Pale, so that the outline of a plan shows on the mud. And the theme's own colours for Building and In review are both teal. By night too
    planning: '#fff3bf', plan: '#f3c454', working: '#7db6ff',
  },
  night: {
    ground: '#28544b', meadow: '#366451', soil: '#322837', rock: '#4a6067', sand: '#476053', path: '#5c5045',
    leaf: ['#317054', '#236060', '#6e913d', '#99703c'], trunk: '#443437', crop: '#98815b', flower: ['#ef90b5', '#8fa39a', '#8b8250'],
    water: '#103b46', shallow: '#24736a', deep: '#08192b', foam: '#78b9a9',
    wall: '#826149', beam: '#382631', wood: '#714c38', stone: '#5b6471', door: '#28625c', metal: '#384456',
    roof: ['#418057', '#206c7b', '#9f5139', '#694d80'], cloth: ['#8f8a72', '#7c7257', '#6f7d66'],
    skin: ['#5a8a3a', '#4c7a35', '#6b9446', '#44702f'], hat: '#3a7a3c',
    moss: '#65964e', lily: '#429654', frog: '#5c9a3e', belly: '#93b070', snail: '#7a6d54', shell: '#6e4430', shellLine: '#3f281c',
    cap: '#7f8a78', hide: '#3f3024', hair: '#38261d', brow: '#141f19', ivory: '#b9b299', pot: '#15191b', timber: '#b58438', witch: '#33466c',
    haze: '#0f2634', smoke: '#61778a', sky: '#83b4e0', sun: '#bcdffd', glass: '#142833', planning: '#fff3bf', working: '#7db6ff',
  },
  parts: {
    ground(kit, { wild }) {
      const grass = kit.pick(['ground', 'ground', 'leaf.0', 'meadow']);
      const marsh = wild && kit.chance(0.36);
      kit.tile('sand', 0.3, -1.08, { grow: 0.18, round: 0.09 });
      kit.tile('soil', 0.64, -0.85, { grow: 0.03 });
      kit.tile(marsh ? 'shallow' : 'leaf.0', 0.2, -0.36, { grow: 0.1 });
      kit.tile(grass, 0.21, -0.21, { grow: marsh ? -0.36 : 0.12, round: 0.1, shade: kit.random(0.84, 1.08) });
      // Streaks of yellow grass and tufts on the outer banks.
      for (let i = 0; i < (wild ? 6 : 4); i++) {
        const angle = kit.random(0, TAU);
        const wide = kit.random(0.74, 1.52);
        kit.group({ at: spot(angle, kit.random(2.3, 3.95)), turn: -angle, scale: [0.51, 1, 1] }, () => {
          dapple(kit, i % 3 ? 'meadow' : 'leaf.0', i, wide, [0, 0, 0], { sides: 6, turn: angle });
        });
        tuft(kit, spot(angle, kit.random(3.44, 4.18)), kit.random(0.29, 0.56), angle);
      }
      // Each bank has a knot of roots, with lilies in the lee, clear of the bridge.
      for (let side = 0; side < 3; side++) {
        const along = kit.pick([-1, 1]) * kit.random(1.25, 1.85);
        const flower = kit.chance(0.55);
        kit.group({ turn: -side * (Math.PI / 3) }, () => {
          for (const dz of [-0.4, 0.24]) kit.bar('trunk', [4.88, -0.12, along], [5.25, -0.9, along + dz], 0.17, { sides: 4 });
          kit.ball('leaf.0', [0.36, 0.22, 0.72], [4.86, -0.06, along], { detail: 0 });
          kit.ball('moss', [0.29, 0.18, 0.42], [4.99, -0.06, along - 0.34], { detail: 0 });
          tuft(kit, [4.8, 0.05, along], 0.56, TURN);
          pad(kit, [5.65, WATER, along], 0.45, flower);
          pad(kit, [5.48, WATER, along + 0.69], 0.28);
        });
      }
    },

    bridge(kit, { length }) {
      const [from, to] = [-0.75, length + 0.75];
      const count = Math.round((to - from) / 0.27);
      const sag = share => -Math.sin(share * Math.PI) * 0.16;
      for (let i = 0; i < count; i++) {
        const share = (i + 0.5) / count;
        kit.box('wood', [1.05 + (i % 3) * 0.09, 0.09, 0.21], [(i % 2) * 0.05 - 0.02, sag(share) + 0.05, from + share * (to - from)], { shade: 0.86 + (i % 4) * 0.07, turn: ((i * 7) % 5) * 0.03 - 0.06 });
      }
      for (const side of [-0.56, 0.56]) {
        let last = null;
        for (const share of [0, 0.5, 1]) {
          const z = from + share * (to - from);
          kit.bar('beam', [side, -0.7 * (share === 0.5 ? 1 : 0), z], [side * 1.06, 0.68 + sag(share), z], 0.1, { sides: 6 });
          const top = [side * 1.06, 0.6 + sag(share), z];
          if (last) {
            const middle = [side * 1.04, (last[1] + top[1]) / 2 - 0.13, (last[2] + top[2]) / 2];
            kit.bar('crop', last, middle, 0.045);
            kit.bar('crop', middle, top, 0.045);
          }
          last = top;
        }
      }
    },

    wild(kit, { room }) {
      kit.pick(room > 1.6 ? large : small)(kit);
    },

    landmark(kit) {
      kit.group({ turn: FRONT }, () => {
        // Planks over the lily pond, with a lantern hanging off each side.
        pool(kit, 3.3);
        kit.post('beam', [2.42, 0.13], [0, 0, 0], { sides: 20 });
        for (let i = -5; i <= 5; i++) {
          const z = i * 0.44;
          kit.box('wood', [Math.sqrt(2.45 ** 2 - z ** 2) * 2, 0.06, 0.41], [0, 0.12, z], { shade: 0.9 + ((i + 5) % 3) * 0.09 });
        }
        for (const side of [-1, 1]) {
          const x = side * 1.82;
          kit.post('beam', [0.1, 1.88, 0.07], [x, 0, 1.33], { sides: 6 });
          kit.post('timber', [0.11, 0.1], [x, 1.58, 1.33], { sides: 6 });
          kit.bar('beam', [x, 1.74, 1.33], [x, 1.8, 1.88], 0.1, { sides: 5 });
          lantern(kit, [x, 1.6, 1.8]);
          kit.light('light', 2.5, [x, 1.48, 1.8], { strength: 0.9, halo: 0.85, day: 0 });
        }
        // The pot, and the fire under it.
        kit.group({ at: [0, 0.18, 0.86] }, () => {
          for (let i = 0; i < 6; i++) kit.bar('trunk', spot(i * 1.05, 0.95, 0.06), spot(i * 1.05 + 2.8, 0.2, 0.3), 0.17, { sides: 5 });
          kit.ball('flame', [0.62, 0.2, 0.62], [0, 0.12, 0], { glow: 0.8, detail: 0 });
          kit.light('flame', 3.4, [0, 0.3, 0.6], { strength: 0.8, day: 0.12, flicker: 0.12 });
          for (const angle of [0.52, 2.62, 4.71]) kit.bar('pot', spot(angle, 1.02, 0), spot(angle, 0.9, 0.7), 0.17, { sides: 6 });
          kit.spun('pot', [[0.5, 0.28], [1, 0.48], [1.24, 0.86], [1.2, 1.2], [1.04, 1.4], [1.22, 1.54], [1.22, 1.62], [1.06, 1.62], [1, 1.46]], [0, 0, 0], { sides: 20 });
          kit.ring('metal', [1.14, 0.2], [0, 1.61, 0], { sides: 20, turn: Math.PI / 20 });
          kit.post('timber', [1.245, 0.09, 1.23], [0, 1.05, 0], { sides: 20 });
          for (const side of [-1, 1]) kit.ring('timber', [0.28, 0.1], [side * 1.36, 1.26, 0], { tilt: 1.1, sides: 10 });
          kit.post('brew', [1.06, 0.04], [0, 1.5, 0], { sides: 20, glow: 0.7 });
          kit.smoke('bubble', [0.42, 1.49, 0.3], { size: 0.15, height: 0.85, count: 4, speed: 0.22, glow: 0.7 });
          kit.smoke('bubble', [-0.5, 1.49, 0.2], { size: 0.1, height: 0.55, count: 3, speed: 0.27, glow: 0.7 });
          kit.light('brew', 4.2, [0, 1.86, 0.2], { strength: 0.58, halo: 1.65, day: 0.05 });
        });
        // The cook stands on a crate behind it, and stirs.
        kit.box('timber', [1.7, 0.62, 1.1], [0, 0.18, -1.25], { shade: 0.8 });
        for (const y of [0.3, 0.66]) kit.box('beam', [1.76, 0.08, 1.16], [0, y, -1.25]);
        kit.group({ at: [0, 0.8, -1.2], scale: 1.18 }, () => gary(kit));
        kit.moving({ at: [0, 2.24, -0.12] }, ladle => {
          ladle.bar('wood', [0, 0.36, -0.2], [0, -0.52, 0.86], 0.12, { sides: 6 });
          ladle.bar('wood', [0, -0.5, 0.84], [0, -0.66, 0.98], 0.24, { sides: 6 });
        }, (ladle, t) => {
          ladle.rotation.y = Math.sin(t * 0.8) * 0.4;
          ladle.position.z = Math.cos(t * 0.8) * 0.16;
        });
      });
    },

    keepsake(kit, { index }) {
      kit.post('rock', [0.48, 0.15, 0.4], [0, 0, 0], { sides: 6, turn: Math.PI / 6 });
      kit.group({ at: [0, 0, 0], lean: kit.random(-0.07, 0.07) }, () => {
        const tall = kit.random(1, 1.35);
        kit.post('stone', [0.36, tall, 0.23], [0, 0, 0], { sides: 6, turn: Math.PI / 6 });
        kit.ball('moss', [0.28, 0.14, 0.25], [-0.05, tall, 0], { detail: 0 });
        beard(kit, [-0.15, tall, 0.18], 0.24);
        kit.group({ at: [0, tall * 0.34, 0.3], tilt: -0.1 }, () => {
          const mark = (from, to) => kit.bar('rune', [...from, 0], [...to, -0.02], 0.055, { glow: 0.85 });
          mark([0, 0], [0, 0.46]);
          if (index % 3 !== 1) mark([0, 0.46], [0.13, 0.3]);
          if (index % 3 !== 2) mark([0, 0.24], [-0.13, 0.38]);
          if (index % 2) mark([0, 0.02], [0.13, 0.14]);
        });
      });
      kit.ball('moss', [0.3, 0.1, 0.22], [-0.24, 0.02, 0.2], { detail: 0 });
      kit.light('rune', 1.2, [0, 0.4, 0.5], { strength: 0.75, day: 0 });
    },

    site(kit) {
      kit.post('path', [2.82, 0.04], [0, 0, 0], { sides: 8 });
      stones(kit, kit.pick([0.31, 1.27]));
      const corners = [[-1.5, 1.35], [1.5, 1.35], [1.5, -1.35], [-1.5, -1.35]];
      kit.box('soil', [2.8, 0.05, 2.5], [0, 0.02, 0], { shade: 1.15 });
      corners.forEach(([x, z], i) => {
        kit.bar('wood', [x, 0, z], [x + 0.06, 0.85, z - 0.04], 0.12, { sides: 5 });
        kit.ball('plan', 0.11, [x + 0.06, 0.92, z - 0.04], { detail: 0, glow: 0.7 });
        const [nx, nz] = corners[(i + 1) % 4];
        kit.bar('crop', [x, 0.62, z], [nx, 0.62, nz], 0.04);
      });
      // A stump with the plan rolled out on it.
      kit.group({ at: [1.9, 0, 1.9], turn: 0.6 }, () => {
        kit.post('trunk', [0.52, 0.56, 0.44], [0, 0, 0], { sides: 9 });
        kit.post('crop', [0.42, 0.03], [0, 0.55, 0], { sides: 9 });
        kit.box('cloth.0', [1, 0.03, 0.62], [0, 0.62, 0], { tilt: 0.14, glow: 0.35 });
        for (const x of [-0.5, 0.5]) kit.post('cloth.1', [0.07, 0.68], [x, 0.64, 0.33], { tilt: -TURN + 0.14, sides: 6 });
        kit.box('plan', [0.36, 0.02, 0.3], [-0.12, 0.655, 0], { tilt: 0.14, glow: 0.7 });
        kit.post('ivory', [0.05, 0.2], [0.34, 0.66, -0.16]);
        kit.ball('flame', [0.045, 0.09, 0.045], [0.34, 0.93, -0.16], { detail: 0, glow: 1 });
        kit.light('plan', 2.6, [0, 0.9, 0], { strength: 0.8, halo: 0.6, day: 0 });
      });
      for (let i = 0; i < 6; i++) kit.bar('wood', [-2.45, 0.12 + (i > 2 ? 0.2 : 0), 1.35 + (i % 3) * 0.24 + (i > 2 ? 0.1 : 0)], [-1.15, 0.12 + (i > 2 ? 0.2 : 0), 1.75 + (i % 3) * 0.24 + (i > 2 ? 0.1 : 0)], 0.21, { sides: 6, shade: 0.9 + i * 0.03 });
    },

    hall(kit, { level, busy, state }) {
      // Townlet seeds the ground by cell, but the hall by run. Keep its landscape,
      // building and plan on the same lot even as its level and crew change.
      const family = kit.pick([waterside, woodland, farmland]);
      const build = kit.pick(family);
      const offset = kit.random(-0.34, 0.34);
      const layout = { at: [offset, 0, -offset - 0.15], turn: kit.random(-0.18, 0.23), scale: [1, kit.random(0.92, 1.09), 1] };
      if (state === 'planning') return solid(kit, () => kit.group(layout, () => build(kit, level, false, true)));
      kit.shade([5.4, 5.2], [0.2, 0.05, 0.2], 0.45);
      kit.group(layout, () => build(kit, level, busy, false));
      if (!busy) return;
      kit.light('light', 4.6, [0.6, 1, 2.6], { strength: 0.85, day: 0 });
      kit.light('light', 4.2, [2.7, 1, 0], { strength: 0.75, day: 0 });
    },

    works(kit, { level }) {
      const top = builtTo[level - 1];
      for (const x of [-1.5, -0.2, 1.1]) {
        for (const z of [2.2, 2.65]) kit.bar('timber', [x, 0, z], [x + 0.05, top + 0.35, z], 0.08, { sides: 5, shade: 0.86 });
      }
      for (let y = 0.95; y < top; y += 1.05) {
        kit.box('wood', [2.95, 0.07, 0.6], [-0.2, y, 2.42], { shade: 1.15 });
        kit.bar('timber', [-1.5, y + 0.45, 2.65], [1.1, y + 0.45, 2.65], 0.05);
        kit.bar('timber', [-0.2, y - 0.9, 2.67], [1.1, y, 2.67], 0.05);
        for (const x of [-1.5, 1.1]) kit.box('crop', [0.14, 0.12, 0.14], [x, y - 0.03, 2.65]);
      }
      // A crane with a wheel to walk in.
      kit.group({ at: [2.25, 0, -1.8] }, () => {
        const tall = top + 1.75;
        for (const z of [-0.34, 0.34]) kit.bar('beam', [-0.75, 0.1, z], [0.75, 0.1, z], 0.2, { sides: 6 });
        for (const [x, z] of [[-0.55, 0.42], [0.55, 0.42], [0, -0.62]]) kit.bar('timber', [x, 0, z], [0, tall, 0], 0.13, { sides: 6 });
        for (let y = 0.7; y < tall - 0.7; y += 0.8) {
          const near = 1 - y / tall;
          kit.bar('timber', [-0.55 * near, y, 0.42 * near], [0.55 * near, y, 0.42 * near], 0.07);
        }
        kit.moving({ at: [0.12, 0.95, 0.62], turn: 0.5 }, wheel => {
          wheel.ring('timber', [0.74, 0.13], [0, 0, 0], { tilt: TURN, sides: 12 });
          for (const angle of [0, 1.05, 2.1]) {
            const [x, , y] = spot(angle, 0.7);
            wheel.bar('wood', [x, y, 0], [-x, -y, 0], 0.07);
          }
          wheel.ball('ember', 0.1, [0, 0, 0.05], { detail: 0 });
        }, (wheel, t) => {
          wheel.rotation.z = Math.sin(t * 0.32) * 2.4;
        });
        kit.moving({ at: [0, tall - 0.1, 0] }, arm => {
          arm.bar('timber', [0, 0, -1.45], [0, 0.95, 3.35], 0.17, { sides: 6 });
          arm.bar('timber', [0, 0, 0], [0, 1.25, -0.1], 0.1);
          arm.bar('crop', [0, 1.2, -0.1], [0, 0.9, 3.1], 0.035);
          arm.bar('crop', [0, 1.2, -0.1], [0, 0.05, -1.35], 0.035);
          arm.post('beam', [0.34, 0.6, 0.3], [0, -0.35, -1.4], { sides: 8 });
          arm.post('timber', [0.36, 0.08], [0, -0.1, -1.4], { sides: 8 });
          lantern(arm, [0, 0.62, 3.38]);
          arm.cone('vest', [0.17, 0.62], [0, 1.12, 3.4], { sides: 3, tilt: TURN });
          const reach = t => 1.65 + Math.sin(t * 0.32) * 0.85;
          arm.moving({ at: [0, 0.78, 2.6] }, rope => {
            rope.bar('crop', [0, 0, 0], [0, -1, 0], 0.035);
          }, (rope, t) => {
            rope.scale.y = reach(t);
          });
          arm.moving({ at: [0, 0.78, 2.6] }, load => {
            for (const [x, y] of [[-0.13, 0], [0.13, 0], [0, 0.2]]) load.bar('wood', [x, y - 0.28, -0.62], [x, y - 0.28, 0.62], 0.21, { sides: 6 });
            load.box('crop', [0.5, 0.42, 0.08], [0, -0.38, 0]);
          }, (load, t) => {
            load.position.y = -reach(t);
            load.rotation.y = 0.8 + Math.sin(t * 0.5) * 0.25;
          });
        }, (arm, t) => {
          arm.rotation.y = -0.75 + Math.sin(t * 0.21) * 0.8;
        });
      });
    },

    // A lighthouse that wears a witch's hat.
    tower(kit) {
      kit.shade([2.7, 2.7], [0, 0.05, 0], 0.42);
      kit.post('rock', [1.05, 0.34, 0.9], [0, 0, 0], { sides: 9 });
      kit.spun('stone', [[0.82, 0], [0.64, 0.8], [0.54, 2], [0.62, 3]], [0, 0.3, 0], { sides: 9 });
      for (let i = 0; i < 9; i++) {
        const [angle, y] = [-0.4 + (i * 0.83) % 2.4, 0.5 + i * 0.27];
        kit.box('rock', [0.3, 0.17, 0.12], spot(angle, 0.75 - y * 0.075, y), { turn: TURN - angle, shade: 0.9 + (i % 3) * 0.1 });
      }
      for (const [angle, y, size] of [[0.3, 0.5, 0.26], [1.3, 1.1, 0.2], [0.9, 2.6, 0.18]]) kit.ball('moss', [size, size * 0.6, size], spot(angle, 0.66 - y * 0.05, y), { detail: 0 });
      kit.group({ turn: FRONT }, () => {
        kit.box('beam', [0.48, 0.78, 0.1], [0, 0.3, 0.72], { tilt: -0.12 });
        kit.box('door', [0.34, 0.66, 0.14], [0, 0.3, 0.72], { tilt: -0.12 });
      });
      // The windows along its stairs still show when a label hides the lamp.
      for (const [turn, y, far] of [[0.62, 1.3, 0.62], [1.5, 1.7, 0.58], [0.62, 2.1, 0.56], [1.5, 2.55, 0.57]]) kit.group({ turn }, () => kit.box('reviewing', [0.24, 0.42, 0.1], [0, y, far], { glow: 1.2 }));
      kit.post('wood', [0.88, 0.1], [0, 3.28, 0], { sides: 10 });
      for (let i = 0; i < 8; i++) kit.bar('beam', spot(i * 0.785, 0.8, 3.36), spot(i * 0.785, 0.8, 3.68), 0.045);
      kit.ring('wood', [0.8, 0.06], [0, 3.7, 0], { sides: 10 });
      kit.post('reviewing', [0.4, 0.92], [0, 3.36, 0], { sides: 8, glow: 1 });
      for (const angle of [0, TURN, FRONT]) kit.bar('beam', spot(angle, 0.45, 3.36), spot(angle, 0.45, 4.3), 0.055);
      kit.cone('witch', [0.86, 0.24], [0, 4.24, 0], { sides: 11 });
      kit.cone('witch', [0.54, 1.05], [0, 4.34, 0], { sides: 9, shade: 1.08 });
      kit.post('timber', [0.55, 0.13, 0.49], [0, 4.4, 0], { sides: 9 });
      kit.cone('witch', [0.25, 0.78], [-0.02, 4.98, 0], { sides: 7, lean: 0.34, shade: 1.12 });
      kit.cone('witch', [0.12, 0.54], [-0.23, 5.58, 0], { sides: 6, lean: 1.05, shade: 1.16 });
      kit.light('reviewing', 2.6, [0, 3.8, 0], { strength: 0.7, halo: 1.8, day: 0.3 });
      kit.moving({ at: [0, 3.8, 0] }, beam => {
        beam.ray('reviewing', [11, 3.4], [0, 0, 0], { tilt: 0.39, strength: 1.5, day: 0.55 });
      }, (beam, t) => {
        beam.rotation.y = t * 0.42;
      });
    },

    // A bonfire, and a mark above it that nobody can miss.
    signal(kit) {
      kit.pulse('waiting', 3.4, [0, 0.12, 0]);
      for (let i = 0; i < 9; i++) kit.ball('rock', [0.27, 0.22, 0.24], spot((i / 9) * TAU, 0.95, 0.1), { detail: 0, shade: 0.85 + (i % 3) * 0.1 });
      kit.post('ember', [0.8, 0.06], [0, 0, 0], { sides: 9, glow: 0.4 });
      for (let i = 0; i < 7; i++) {
        const angle = (i / 7) * TAU;
        kit.bar('trunk', spot(angle, 0.72, 0), spot(angle + 0.5, 0.14, 1.65), 0.17, { sides: 5, shade: 1.1 });
      }
      kit.fire([0, 0.25, 0], 1.75);
      kit.light('light', 9, [0, 1.5, 0], { strength: 1.1, day: 0.25, flicker: 0.12 });
      kit.smoke('waiting', [0, 2.1, 0], { size: 0.56, height: 6.6, count: 11, speed: 0.08, glow: 0.4 });
    },

    // Fireflies in jars, strung along the front.
    bunting(kit) {
      const poles = [[-2.1, 2.6], [0.4, 3.1], [2.9, 2.5], [3, 0.1]];
      poles.forEach(([x, z], i) => {
        kit.bar('beam', [x, 0, z], [x + 0.08, 2.25, z - 0.05], 0.12, { sides: 6 });
        kit.ball('ready', 0.15, [x + 0.08, 2.32, z - 0.05], { detail: 0, glow: 0.8 });
        const next = poles[i + 1];
        if (!next) return;
        let last = [x + 0.08, 2.15, z - 0.05];
        for (let k = 1; k <= 6; k++) {
          const share = k / 6;
          const to = [x + (next[0] - x) * share + 0.08, 2.15 - Math.sin(share * Math.PI) * 0.42, z + (next[1] - z) * share - 0.05];
          kit.bar('crop', last, to, 0.035);
          last = to;
          if (k === 6) continue;
          if (k % 2) {
            kit.group({ at: to, sway: 0.08 }, () => {
              kit.post('ready', [0.12, 0.24, 0.13], [0, -0.34, 0], { sides: 7, glow: 0.9 });
              kit.post('beam', [0.1, 0.08], [0, -0.1, 0], { sides: 7 });
            });
            kit.light('ready', 2, [to[0], 1.4, to[2]], { strength: 0.7, halo: 0.7, day: 0.05 });
          } else {
            kit.group({ at: to, turn: Math.atan2(-(next[1] - z), next[0] - x), sway: 0.1 }, () => kit.cone(`crew.${(i * 5 + k) % 6}`, [0.15, 0.36], [0, 0, 0], { sides: 4, tilt: Math.PI, glow: 0.25 }));
          }
        }
      });
      kit.light('ready', 4.4, [0.4, 1, 3.1], { strength: 0.6, day: 0.05 });
    },

    flag(kit) {
      kit.group({ at: [2.1, 0, 2.1] }, () => {
        kit.post('stone', [0.55, 0.22, 0.45], [0, 0, 0], { sides: 8 });
        kit.bar('beam', [0, 0.15, 0], [0.05, 4.5, -0.05], 0.13, { sides: 6 });
        tusks(kit, [0.05, 4.5, -0.05], 0.62, FRONT);
        kit.flag('done', [1.45, 1.55], [0.05, 2.75, -0.05], { turn: FRONT });
        kit.light('done', 3, [0, 2, 0], { strength: 0.5, day: 0 });
        for (let i = 0; i < 7; i++) {
          const [x, , z] = spot(i * 0.9, 0.7);
          kit.post('ivory', [0.06, 0.16 + (i % 3) * 0.08], [x, 0, z]);
          kit.ball('flame', [0.04, 0.08, 0.04], [x, 0.26 + (i % 3) * 0.08, z], { detail: 0, glow: 1 });
        }
        kit.light('light', 1.6, [0.3, 0.4, 0.3], { strength: 0.6, day: 0 });
      });
    },

    // It sank.
    ruin(kit, { level, state }) {
      const size = 0.72 + level * 0.07;
      kit.shade([4.8, 4.4], [0.1, 0.05, 0.1], 0.5);
      kit.post('soil', [2.05, 0.05], [0, 0, 0], { sides: 11, shade: 0.8 });
      kit.post('water', [1.75, 0.04], [0.05, 0.03, 0.05], { sides: 11, shade: 0.8 });
      kit.group({ at: [-0.15, -0.25, -0.2], turn: 0.5, tilt: 0.3, lean: 0.36, scale: size }, () => {
        kit.box('wall', [1.9, 0.6, 1.9], [0, 0, 0], { shade: 0.8 });
        kit.hip('roof', [3, 0.5, 3], [0, 0.6, 0], { shade: 0.7 });
        kit.hip('roof', [2.4, 1.6, 2.4], [0, 0.7, 0], { shade: 0.82 });
        kit.box('soil', [0.7, 0.04, 0.6], [0.42, 1.12, 0.55], { tilt: 0.92, turn: 0.5 });
      });
      for (const [x, z, tall, dx, dz] of [[-1.5, 0.9, 1.6, -0.35, 0.2], [1.35, -0.9, 1.9, 0.4, -0.15], [1.15, 1.05, 0.9, 0.2, 0.3], [-0.6, 1.5, 0.7, -0.2, 0.1]]) {
        kit.bar('beam', [x, 0, z], [x + dx, tall * size, z + dz], 0.16, { sides: 6 });
      }
      for (let i = 0; i < 9; i++) {
        const [x, , z] = spot(kit.random(-0.4, 2.2), kit.random(1.1, 2.1));
        kit.box(i % 3 ? 'wood' : 'wall', [kit.random(0.5, 0.95), 0.07, 0.19], [x, 0.09, z], { turn: kit.random(0, 3), tilt: kit.random(-0.12, 0.12), shade: 0.86 });
      }
      kit.smoke('smoke', [-0.2, 0.9, -0.2], { size: 0.3, height: 2.6, count: 4, speed: 0.08 });
      if (state !== 'failed') return;
      // Boards and red lamps keep everyone off the mud.
      for (const [x, z, turn] of [[2.3, 1.45, 0.8], [0.75, 2.6, 0.2]]) {
        kit.group({ at: [x, 0, z], turn }, () => {
          for (const side of [-0.7, 0.7]) {
            kit.bar('beam', [side, 0, 0], [side * 1.05, 0.95, 0], 0.12, { sides: 5 });
            kit.ball('failed', 0.13, [side * 1.05, 1.06, 0], { detail: 0, glow: 1, blink: 0.4 });
          }
          for (const [i, lean] of [[0, 0.1], [1, -0.08]]) kit.box('failed', [1.6, 0.2, 0.07], [0, 0.32 + i * 0.32, 0.07], { lean, glow: 0.5 });
        });
      }
      kit.light('failed', 3.8, [1.8, 0.7, 2], { strength: 0.8, day: 0.08 });
    },

    home(kit, { awake }) {
      kit.shade([1.7, 1.7], [0, 0.05, 0], 0.34);
      const glow = awake ? 'light' : false;
      const shelter = kit.pick(['tent', 'barrel', 'leaf']);
      if (shelter === 'tent') {
        // Hides over crossed poles.
        kit.cone('crew', [0.68, 1.05], [0, 0, 0], { sides: 7 });
        kit.post('cloth.1', [0.69, 0.13, 0.62], [0, 0, 0], { sides: 7 });
        for (const angle of [0.4, 1.9, 3.5]) kit.bar('wood', spot(angle, 0.1, 0.86), spot(angle + Math.PI, 0.14, 1.4), 0.05);
        kit.gable('beam', [0.05, 0.62, 0.44], [0, 0.03, 0.66], { turn: TURN, lean: -0.56, lit: glow });
      } else if (shelter === 'barrel') {
        // A barrel on its side.
        kit.post('crew', [0.46, 1.05], [0, 0.44, -0.55], { tilt: TURN, sides: 10, shade: 0.94 });
        for (const z of [-0.5, 0, 0.42]) kit.post('beam', [0.485, 0.09], [0, 0.44, z - 0.02], { tilt: TURN, sides: 10 });
        kit.post('beam', [0.3, 0.05], [0, 0.4, 0.49], { tilt: TURN, sides: 9, lit: glow });
        kit.post('stone', [0.07, 0.4], [0.2, 0.76, -0.3]);
        kit.box('wood', [0.5, 0.06, 0.3], [0, 0, 0.72]);
      } else {
        // A hut under a leaf.
        kit.post('cloth.0', [0.46, 0.5, 0.42], [0, 0, 0], { sides: 9 });
        kit.dome('crew', [0.76, 0.5], [0, 0.46, 0], { sides: 9 });
        kit.post('crew', [0.78, 0.06], [0, 0.42, 0], { sides: 9, shade: 0.84 });
        kit.bar('leaf.0', [0, 0.92, 0], [0.12, 1.2, 0.05], 0.06);
        kit.box('beam', [0.28, 0.4, 0.06], [0, 0, 0.44], { lit: glow });
      }
      kit.bar('beam', [0.66, 0, 0.44], [0.66, 0.72, 0.44], 0.055);
      kit.ball('light', 0.09, [0.66, 0.76, 0.44], { detail: 0, lit: awake });
      if (awake) kit.light('light', 1.7, [0.4, 0.5, 0.7], { strength: 0.9, halo: 0.42, day: 0 });
    },

    worker(kit, { role, index }) {
      if (role === 'clearer') {
        orc(kit, { clothes: 'vest' });
        kit.post('ember', [0.2, 0.06], [0, 0.36, 0], { sides: 7 });
        kit.dome('helmet', [0.2, 0.17], [0, 0.78, 0], { sides: 8 });
        kit.post('helmet', [0.235, 0.03], [0, 0.78, 0.03], { sides: 8 });
        kit.bar('wood', [0.27, 0.05, 0.14], [0.27, 0.98, 0.06], 0.05).box('metal', [0.26, 0.28, 0.05], [0.27, 0.92, 0.06]);
      } else if (role === 'reviewer') {
        // Sheila looks at everything twice.
        orc(kit, { clothes: 'reviewing', hair: true });
        kit.bar('beam', [0.23, 0.32, 0.12], [0.27, 0.56, 0.22], 0.04);
        kit.ring('ember', [0.13, 0.05], [0.28, 0.68, 0.26], { tilt: TURN, sides: 10 });
      } else {
        orc(kit, { clothes: 'crew', hair: index === 2 });
        if (index === 0) kit.bar('wood', [0.21, 0.6, -0.55], [0.21, 0.62, 0.55], 0.11, { sides: 6 });
        if (index === 1) {
          kit.post('hat', [0.32, 0.04], [0, 0.86, 0], { sides: 9 });
          kit.ball('flower.0', [0.09, 0.07, 0.09], [0.05, 0.93, 0.02], { detail: 0 });
        }
        if (index === 2) kit.post('timber', [0.14, 0.26, 0.14], [0, 0.26, 0.26], { sides: 8 });
      }
    },

    // A raft, with a frog at the pole.
    wagon(kit, { cargo }) {
      for (let i = -2; i <= 2; i++) kit.bar('wood', [i * 0.25, -0.74, -1.55 + Math.abs(i) * 0.12], [i * 0.25, -0.74, 1.6 - Math.abs(i) * 0.16], 0.26, { sides: 7, shade: 0.92 + ((i + 2) % 3) * 0.08 });
      for (const z of [-1.1, 1]) kit.box('beam', [1.3, 0.1, 0.16], [0, -0.64, z]);
      for (const [x, z] of [[-0.55, -1.25], [0.55, -1.25], [-0.55, -0.35], [0.55, -0.35]]) kit.bar('beam', [x, -0.62, z], [x, 0.36, z], 0.07);
      kit.gable('vest', [1.25, 0.34, 1.36], [0, 0.32, -0.8], { turn: 0 });
      kit.group({ at: [0, -0.6, -0.8], scale: 0.95 }, frog);
      kit.ball('waiting', 0.1, [0, 0.72, -0.8], { detail: 0, glow: 1, blink: 0.8 });
      kit.light('waiting', 2.2, [0, 0.3, 0], { strength: 0.6, halo: 0.6, day: 0.2 });
      if (cargo === 'rubble') {
        for (let i = 0; i < 11; i++) {
          const size = kit.random(0.22, 0.42);
          kit.box(['wood', 'wall', 'beam', 'roof'][i % 4], [size * 1.3, size * 0.45, size], [kit.random(-0.36, 0.36), -0.58 + (i > 6 ? 0.18 : 0), kit.random(0.05, 1.05)], { turn: i, tilt: 0.3 });
        }
      } else if (cargo === 'keepsake') {
        kit.group({ at: [0, -0.6, 0.5], scale: 0.95 }, () => kit.part('keepsake', { index: 0 }));
      } else {
        for (const [x, z] of [[-0.28, 0.25], [0.24, 0.6]]) kit.cone('vest', [0.15, 0.34], [x, -0.6, z], { sides: 7 });
        kit.post('timber', [0.17, 0.32], [-0.22, -0.6, 0.85], { sides: 8 });
      }
    },

    roamer(kit, { index }) {
      if (index % 3 === 1) {
        // An orc who has gone fishing.
        kit.slab('wood', [[-0.3, -1.15], [-0.42, 0], [0, 1.4], [0.42, 0], [0.3, -1.15]], 0.32, [0, -0.88, 0]);
        kit.slab('beam', [[-0.34, -1.2], [-0.46, 0], [0, 1.48], [0.46, 0], [0.34, -1.2]], 0.07, [0, -0.58, 0]);
        kit.group({ at: [0, -0.62, -0.25] }, () => orc(kit, { clothes: 'roof.2' }));
        kit.bar('timber', [0.2, -0.2, -0.1], [0.75, 0.75, 1.5], 0.04);
        kit.bar('cloth.0', [0.75, 0.75, 1.5], [0.78, -0.84, 1.55], 0.015);
        lantern(kit, [0, 0.05, 1.05]);
        kit.light('light', 2, [0, 0, 1], { strength: 0.8, halo: 0.6, day: 0 });
        return;
      }
      // A frog or a snail on a leaf, with a light to see by.
      kit.post('lily', [0.72, 0.07], [0, -0.85, 0], { sides: 11 });
      kit.ring('leaf.2', [0.7, 0.09], [0, -0.79, 0], { sides: 11 });
      kit.group({ at: [0, -0.8, 0.05] }, index % 3 ? snail : frog);
      kit.bar('beam', [-0.42, -0.8, -0.3], [-0.42, 0.42, -0.3], 0.05);
      kit.bar('beam', [-0.42, 0.4, -0.3], [-0.2, 0.4, -0.14], 0.04);
      lantern(kit, [-0.2, 0.22, -0.14]);
      kit.light('light', 2, [-0.2, 0.1, 0], { strength: 0.8, halo: 0.6, day: 0 });
    },
  },
};
