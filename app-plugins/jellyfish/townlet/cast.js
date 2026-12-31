// Who lives on the reef: the animals of the Jellyfish theme, and the orcs in their
// wetsuits. They all face +z and stand on y = 0, except where it says so.
export const TURN = Math.PI / 2;
export const FRONT = Math.PI / 4;
export const TAU = Math.PI * 2;

/** A spot this many radians around, and this far out. */
export const spot = (angle, far, y = 0) => [Math.cos(angle) * far, y, Math.sin(angle) * far];
/** Part of the way from one point to another. */
export const between = (from, to, share) => from.map((v, i) => v + (to[i] - v) * share);

/** How to turn something that stands upright, so that it points from one point to another. */
export function towards(from, to) {
  const [x, y, z] = to.map((end, i) => end - from[i]);
  return { turn: Math.atan2(x, z), tilt: Math.atan2(Math.hypot(x, z), y) };
}

/** A round limb from one point to the next. It can get thinner on its way. */
export function limb(kit, color, from, to, [thick, thin = thick], look) {
  kit.post(color, [thick, Math.hypot(...to.map((end, i) => end - from[i])), thin], from, { sides: 6, ...towards(from, to), ...look });
}

/** Limbs in a row, such as a tail: `[[x, y, z], radius]` for every joint. */
export function chain(kit, color, joints, look) {
  joints.slice(1).forEach(([to, thin], i) => {
    const [from, thick] = joints[i];
    limb(kit, color, from, to, [thick, thin], look);
    if (i) kit.ball(color, thick * 0.98, from, { detail: thick > 0.25 ? 1 : 0, ...look });
  });
}

/** A smooth way through a few points, in this many steps. */
function curve(points, steps) {
  const at = i => points[Math.min(points.length - 1, Math.max(0, i))];
  return Array.from({ length: steps + 1 }, (_, step) => {
    const far = (step / steps) * (points.length - 1);
    const i = Math.min(points.length - 2, Math.floor(far));
    const t = far - i;
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    return b.map((v, k) => v + 0.5 * t * (c[k] - a[k] + t * (2 * a[k] - 5 * v + 4 * c[k] - d[k] + t * (3 * (v - c[k]) + d[k] - a[k]))));
  });
}

/** A hose or a rope through a few points, as thick everywhere. */
export function hose(kit, color, points, thick, steps = 7) {
  chain(kit, color, curve(points, steps).map(joint => [joint, thick]), { sides: 6 });
}

/** An eye with a glint in it. It looks towards +z. */
function eye(kit, [x, y, z], size) {
  kit.ball('ivory', size, [x, y, z], { detail: size > 0.12 ? 1 : 0 });
  kit.ball('dark', [size * 0.6, size * 0.68, size * 0.5], [x, y, z + size * 0.66], { detail: 0 });
  if (size > 0.12) kit.ball('ivory', size * 0.22, [x + size * 0.2, y + size * 0.34, z + size * 1.08], { detail: 0, glow: 0.6 });
}

// ── The octopus ──────────────────────────────────────────────────────────────────────────────────

/** One of its arms along a few points. It goes from purple to teal, and has suckers on the side that `under` points to. */
export function arm(kit, points, [thick, thin], { steps = 11, under } = {}) {
  const joints = curve(points, steps);
  const size = i => thick + (thin - thick) * (i / steps) ** 0.85;
  joints.slice(1).forEach((to, i) => {
    const color = `octopus.${Math.min(4, Math.floor((i / steps) * 5))}`;
    limb(kit, color, joints[i], to, [size(i), size(i + 1)]);
    if (i && under) kit.ball(color, size(i) * 0.98, joints[i], { detail: size(i) > 0.22 ? 1 : 0 });
    if (under) kit.ball('sucker', size(i) * 0.44, joints[i].map((v, k) => v + under[k] * size(i) * 0.78), { detail: 0 });
  });
  kit.ball('octopus.4', thin, joints[steps], { detail: 0 });
}

/** Its head, one wide to each side, around the spot where the arms meet. A `young` one has a rounder face and fewer faces. */
export function octopusHead(kit, young = false) {
  const detail = young ? 0 : 1;
  kit.ball('octopus.0', [1, 1.22, 1.04], [0, 1.5, -0.42], { tilt: -0.42, detail: detail + 1, smooth: !young });
  kit.ball('octopus.0', [0.84, 0.66, 0.74], [0, 0.52, 0.06], { detail, smooth: !young });
  if (!young) {
    // A little of the treasure has gone to its head.
    kit.group({ at: [0.08, 2.42, -0.68], lean: -0.16, tilt: 0.12 }, () => {
      kit.spun('brass', [[0.62, 0], [0.58, 0.16], [0.63, 0.25], [0.53, 0.25], [0.5, 0]], [0, 0, 0], { sides: 14 });
      kit.ring('gold', [0.59, 0.08], [0, 0.06, 0], { sides: 14, glow: 0.38 });
      for (let i = 0; i < 6; i++) {
        const angle = TURN + i * TAU / 6;
        kit.cone('gold', [0.24, 0.41], spot(angle, 0.56, 0.19), { sides: 5, turn: TURN - angle, tilt: 0.32, glow: 0.32 });
        kit.ball(i ? 'pearl' : 'gleam', i ? 0.075 : 0.12, spot(angle, 0.68, 0.56), { detail: 0, glow: 0.73 });
      }
    });
    for (const [x, y, z, size] of [[0.4, 2.3, 0.12, 0.16], [-0.58, 1.98, 0.2, 0.15], [0.66, 1.72, 0.26, 0.11], [0.06, 1.98, 0.46, 0.1]]) {
      kit.ball('sucker', [size, size, size * 0.5], [x, y, z], { tilt: -0.6, detail: 0, glow: 0.32 });
    }
  }
  for (const side of [-1, 1]) {
    kit.ball('octopus.0', 0.37, [side * 0.5, 0.78, 0.48], { shade: 1.06, detail });
    kit.ball('ivory', 0.3, [side * 0.52, 0.8, 0.62], { detail: 1 });
    kit.ball('dark', [0.19, 0.14, 0.12], [side * 0.5, 0.84, 0.84], { detail });
    kit.ball('ivory', 0.055, [side * 0.5 + 0.07, 0.94, 0.94], { detail: 0, glow: 0.7 });
    // Heavy eyelids. It has seen a lot.
    if (!young) kit.dome('octopus.0', [0.36, 0.28], [side * 0.52, 1, 0.54], { tilt: 0.12, sides: 9, shade: 0.9, smooth: true });
  }
}

// ── Small ones ───────────────────────────────────────────────────────────────────────────────────

/** A fish around its middle, about `size` long. */
export function fish(kit, color, size, look) {
  kit.ball(color, [size * 0.16, size * 0.27, size * 0.42], [0, 0, 0], { detail: 0, ...look });
  kit.cone(color, [size * 0.24, size * 0.36], [0, 0, -size * 0.68], { sides: 4, tilt: TURN, shade: 0.86, ...look });
}

/** The yellow one with the long nose, about one long. */
export function butterflyfish(kit) {
  kit.ball('fish.0', [0.11, 0.38, 0.36], [0, 0, 0], { detail: 1 });
  kit.ball('dark', [0.115, 0.2, 0.13], [0, 0.04, 0.27], { detail: 0 });
  kit.cone('ivory', [0.07, 0.36], [0, -0.04, 0.32], { sides: 5, tilt: TURN });
  kit.cone('fish.0', [0.2, 0.3], [0, 0, -0.58], { sides: 4, tilt: TURN, shade: 1.1 });
  kit.cone('fish.1', [0.18, 0.4], [0, 0.18, -0.2], { sides: 4, tilt: -0.7 });
  kit.cone('fish.1', [0.18, 0.4], [0, -0.18, -0.2], { sides: 4, tilt: -2.4 });
}

/** A jellyfish around the rim of its bell. Its four petals show through the glass. */
export function jelly(kit, color, size, { glow = 0, heart = 'amber' } = {}) {
  kit.group({ scale: size }, () => {
    // Keep the reef colonies and bunting in the opaque batch. Only the big bells need glass.
    const large = size >= 0.7;
    const sides = large ? 12 : 9;
    kit.dome(color, [1, 0.9], [0, 0, 0], { sides, smooth: true, clear: large ? 0.3 : 0, glow: glow * 0.65 });
    kit.post(color, [0.86, 0.13, 1.04], [0, -0.1, 0], { sides, glow });
    if (large) {
      kit.ball('pearl', [0.16, 0.06, 0.09], [-0.53, 0.71, 0.22], { lean: 0.6, detail: 0, glow: 0.8 });
      for (let i = 0; i < 4; i++) {
        const angle = i * TURN + 0.3;
        kit.ball(heart, [0.18, 0.18, 0.29], spot(angle, 0.32, 0.44), { turn: TURN - angle, detail: 0, glow });
      }
    }
    for (let i = 0; i < 8; i++) {
      const angle = i * TAU / 8;
      const length = 1.6 + (i % 3) * 0.5;
      const root = spot(angle, 0.74, -0.06);
      if (!large) {
        kit.cone(color, [0.1, length], root, { sides: 3, turn: TURN - angle, tilt: Math.PI - 0.1, glow });
        continue;
      }
      kit.ball('pearl', [0.18, 0.115, 0.12], spot(angle, 0.96, -0.04), { turn: TURN - angle, detail: 0, glow: 0.78 });
      let from = root;
      for (let j = 1; j <= 6; j++) {
        const to = spot(angle + 0.07 * j, 0.74 - 0.025 * j, -length * j / 6);
        to[0] += 0.16 * Math.sin(j + angle * 0.5);
        limb(kit, color, from, to, [0.09 - j * 0.01, 0.08 - j * 0.01], { sides: 3, glow });
        from = to;
      }
    }
    for (const [angle, long] of [[0.4, 1.7], [2.5, 1.4], [4.6, 1.9]]) kit.cone(heart, [0.24, long], spot(angle, 0.2, -0.1), { sides: 4, tilt: Math.PI, glow });
  });
}

/** A starfish that lies on its back. */
export function starfish(kit, color, size, at = [0, 0, 0], look = {}) {
  kit.group({ at, ...look }, () => {
    kit.group({ scale: [1, 0.55, 1] }, () => {
      for (let i = 0; i < 5; i++) kit.cone(color, [size * 0.27, size * 1.02], [0, size * 0.16, 0], { sides: 4, turn: (i / 5) * TAU, tilt: TURN });
    });
    kit.ball('ivory', size * 0.09, [0, size * 0.2, 0], { detail: 0 });
  });
}

/** Half of a shell, as a fan of ribs that starts at its hinge and spreads towards +z. */
export function scallop(kit, color, size, { ribs = 7, spread = 2, thick = 0.13, detail = 1, ...look } = {}) {
  for (let i = 0; i < ribs; i++) {
    const angle = (i / (ribs - 1) - 0.5) * spread;
    const long = size * (0.84 + 0.16 * Math.cos(angle));
    kit.ball(color, [(size * spread * 0.62) / ribs, size * thick, long / 2], [(Math.sin(angle) * long) / 2, 0, (Math.cos(angle) * long) / 2], { turn: angle, shade: i % 2 ? 0.92 : 1.06, detail, ...look });
  }
  kit.ball(color, [size * 0.24, size * thick * 0.9, size * 0.12], [0, 0, size * 0.04], { shade: 0.9, detail: 0, ...look });
}

/** A crab in a vest and a hard hat. It is at work. */
export function crab(kit) {
  for (const side of [-1, 1]) {
    for (const z of [-0.2, -0.02, 0.15]) {
      limb(kit, 'crab', [side * 0.24, 0.26, z], [side * 0.5, 0.4, z * 1.3], [0.05, 0.045], { sides: 4, shade: 0.86 });
      limb(kit, 'crab', [side * 0.5, 0.4, z * 1.3], [side * 0.6, 0, z * 1.6], [0.045, 0.02], { sides: 4, shade: 0.86 });
    }
    limb(kit, 'crab', [side * 0.26, 0.34, 0.16], [side * 0.46, 0.5, 0.34], [0.07, 0.06], { sides: 5 });
    kit.ball('crab', [0.14, 0.17, 0.12], [side * 0.47, 0.64, 0.38], { detail: 1, lean: side * 0.2 });
    kit.cone('crab', [0.07, 0.24], [side * 0.55, 0.74, 0.4], { sides: 5, lean: side * 0.16 });
    kit.cone('crab', [0.05, 0.2], [side * 0.4, 0.75, 0.4], { sides: 5, lean: side * 0.3 });
    limb(kit, 'crab', [side * 0.1, 0.44, 0.2], [side * 0.12, 0.64, 0.24], [0.03], { sides: 4 });
    eye(kit, [side * 0.12, 0.68, 0.25], 0.075);
  }
  kit.ball('crab', [0.36, 0.2, 0.28], [0, 0.34, 0], { detail: 1 });
  kit.ball('shellfish', [0.27, 0.13, 0.12], [0, 0.29, 0.2], { detail: 0 });
  kit.post('vest', [0.33, 0.12, 0.29], [0, 0.4, -0.02], { sides: 9 });
  kit.dome('helmet', [0.23, 0.19], [0, 0.5, -0.03], { sides: 9 });
  kit.post('helmet', [0.28, 0.035], [0, 0.49, 0], { sides: 9 });
}

// ── The orcs ─────────────────────────────────────────────────────────────────────────────────────

/** An orc in a wetsuit with a bottle of air on its back, about one tall. */
export function orc(kit, { suit, hat, braids = false }) {
  for (const side of [-1, 1]) {
    kit.box('fin', [0.15, 0.05, 0.36], [side * 0.12, 0, 0.09], { turn: side * 0.2 });
    limb(kit, suit, [side * 0.1, 0.03, 0], [side * 0.08, 0.28, 0], [0.075, 0.085], { sides: 5, shade: 0.88 });
    limb(kit, suit, [side * 0.16, 0.5, 0.01], [side * 0.26, 0.31, 0.12], [0.065, 0.055], { sides: 5, shade: 0.94 });
    kit.ball('skin', 0.062, [side * 0.265, 0.28, 0.14], { detail: 0 });
    kit.cone('skin', [0.075, 0.27], [side * 0.15, 0.73, 0], { sides: 4, lean: side * -1.15 });
    kit.cone('ivory', [0.03, 0.1], [side * 0.08, 0.61, 0.17], { sides: 4 });
    kit.ball('dark', 0.026, [side * 0.07, 0.735, 0.175], { detail: 0 });
    if (!braids) kit.box('brow', [0.12, 0.04, 0.04], [side * 0.078, 0.765, 0.165], { lean: side * 0.2 });
  }
  kit.post(suit, [0.2, 0.32, 0.155], [0, 0.23, 0], { sides: 7 });
  kit.post('brass', [0.085, 0.3], [0, 0.26, -0.2], { sides: 6 });
  kit.ball('skin', [0.19, 0.205, 0.18], [0, 0.72, 0]);
  if (hat === 'helmet') {
    // A diver of the old school.
    kit.post('brass', [0.25, 0.09], [0, 0.49, 0], { sides: 8 });
    kit.dome('brass', [0.245, 0.24], [0, 0.79, -0.03], { sides: 8, detail: 2 });
    kit.post('brass', [0.25, 0.26], [0, 0.55, -0.07], { sides: 8, shade: 0.94 });
  } else if (hat === 'mask') {
    kit.box('fin', [0.3, 0.1, 0.1], [0, 0.82, 0.12], { round: 0.03 });
    kit.box('glass', [0.23, 0.07, 0.05], [0, 0.835, 0.16]);
    kit.bar('fin', [0.2, 0.7, 0.06], [0.22, 1.08, 0], 0.045);
  }
  if (!braids) return;
  kit.dome('hair', [0.205, 0.19], [0, 0.77, -0.03], { sides: 8, detail: 2 });
  for (const side of [-1, 1]) {
    kit.ball('hair', [0.12, 0.06, 0.05], [side * 0.07, 0.86, 0.13], { lean: side * -0.5, detail: 0 });
    for (let i = 0; i < 3; i++) kit.ball('hair', [0.06, 0.075, 0.06], [side * (0.18 + i * 0.012), 0.6 - i * 0.12, 0.1], { detail: 0 });
    kit.ball('gold', 0.035, [side * 0.21, 0.68, 0.06], { detail: 0 });
  }
}

// ── Large ones, around the middle of their body ──────────────────────────────────────────────────

/** A humpback, about five long. */
export function humpback(kit) {
  kit.ball('whale', [0.86, 0.78, 1.75], [0, 0, 0.1], { detail: 2 });
  kit.ball('whale', [0.68, 0.5, 1.2], [0, -0.06, 1.3], { detail: 1 });
  kit.ball('belly', [0.78, 0.6, 1.5], [0, -0.28, 0.42], { detail: 1 });
  kit.ball('belly', [0.6, 0.36, 1.05], [0, -0.26, 1.4], { detail: 1 });
  kit.cone('whale', [0.2, 0.42], [0, 0.66, -0.62], { sides: 4, tilt: -0.8 });
  for (const side of [-1, 1]) {
    kit.ball('dark', 0.055, [side * 0.62, -0.06, 1.5], { detail: 0 });
    for (const [x, z] of [[0.2, 2.1], [0.34, 1.8], [0.14, 1.72]]) kit.ball('belly', 0.045, [side * x, 0.36 - (z - 1.7) * 0.3, z], { detail: 0 });
    // Its arms are a third as long as it is.
    const flat = [[0.55, 0.95], [1.5, 0.42], [2.05, -0.12], [1.95, -0.3], [1.3, 0], [0.5, 0.42]].map(([x, z]) => [side * x, z]);
    kit.group({ lean: side * -0.34, at: [0, -0.2, 0] }, () => {
      kit.slab('whale', flat, 0.09, [0, 0, 0]);
      kit.slab('belly', flat, 0.05, [0, -0.05, 0]);
    });
  }
  kit.moving({ at: [0, 0.02, -1.2] }, tail => {
    chain(tail, 'whale', [[[0, 0, 0.4], 0.62], [[0, 0.02, -0.5], 0.36], [[0, 0.06, -1.25], 0.15]], { sides: 8 });
    for (const side of [-1, 1]) {
      tail.slab('whale', [[0, -1.05], [0.42, -1.3], [0.98, -1.78], [0.6, -1.76], [0, -1.6]].map(([x, z]) => [side * x, z]), 0.09, [0, 0.03, 0]);
    }
  }, (tail, t) => {
    tail.rotation.x = Math.sin(t * 0.9) * 0.2;
  });
}

/** A manta, about four wide. */
export function manta(kit) {
  kit.ball('manta', [0.56, 0.26, 0.86], [0, 0, 0.05], { detail: 1 });
  kit.ball('belly', [0.48, 0.2, 0.74], [0, -0.09, 0.1], { detail: 1 });
  limb(kit, 'manta', [0, 0, -0.7], [0, 0.04, -2.1], [0.07, 0.015], { sides: 4 });
  for (const side of [-1, 1]) {
    kit.ball('belly', [0.13, 0.06, 0.26], [side * 0.28, 0.2, 0.2], { turn: side * -0.5, detail: 0 });
    kit.ball('dark', 0.05, [side * 0.46, 0.04, 0.6], { detail: 0 });
    limb(kit, 'manta', [side * 0.3, 0, 0.78], [side * 0.24, -0.05, 1.14], [0.09, 0.05], { sides: 5 });
    kit.moving({ at: [side * 0.3, 0, 0] }, wing => {
      const [near, far] = [[[0, 0.72], [0.85, 0.38], [0.8, -0.3], [0, -0.62]], [[0.85, 0.38], [1.75, -0.26], [1.66, -0.4], [0.8, -0.3]]];
      for (const [i, half] of [near, far].entries()) {
        const outline = half.map(([x, z]) => [side * x, z]);
        wing.slab('manta', outline, 0.1 - i * 0.02, [0, -0.02, 0], { shade: 1 + i * 0.08 });
        wing.slab('belly', outline, 0.04, [0, -0.055, 0]);
      }
    }, (wing, t) => {
      wing.rotation.z = side * (0.08 + Math.sin(t * 1.1) * 0.34);
    });
  }
}

/** A sea turtle, about two long, with a strong back. */
export function turtle(kit) {
  kit.dome('carapace', [0.72, 0.42], [0, 0, 0], { sides: 11, detail: 3 });
  kit.spun('turtle', [[0.6, 0], [0.8, 0.08], [0.72, 0.16]], [0, -0.08, 0], { sides: 11, shade: 1.1 });
  kit.ball('belly', [0.6, 0.18, 0.66], [0, -0.06, 0], { detail: 1 });
  limb(kit, 'turtle', [0, 0, 0.62], [0, 0.14, 0.98], [0.17, 0.15]);
  kit.ball('turtle', [0.2, 0.19, 0.25], [0, 0.2, 1.1], { detail: 1 });
  for (const side of [-1, 1]) {
    kit.ball('dark', 0.05, [side * 0.16, 0.24, 1.2], { detail: 0 });
    kit.slab('turtle', [[0.3, -0.48], [0.78, -0.86], [0.7, -1.06], [0.24, -0.72]].map(([x, z]) => [side * x, z]), 0.07, [0, -0.06, 0]);
    kit.moving({ at: [side * 0.52, 0.02, 0.42] }, flipper => {
      flipper.slab('turtle', [[-0.1, 0.16], [0.6, 0.1], [1.06, -0.4], [0.98, -0.52], [0.4, -0.36], [-0.1, -0.16]].map(([x, z]) => [side * x, z]), 0.08, [0, -0.04, 0]);
    }, (flipper, t) => {
      flipper.rotation.z = side * Math.sin(t * 1.7) * 0.42;
      flipper.rotation.y = side * Math.cos(t * 1.7) * 0.16;
    });
  }
}

/**
 * The one from the deep, around the middle of its body, with its lamp in the
 * colour `lamp`. It is mostly mouth.
 */
export function anglerfish(kit, lamp) {
  kit.ball('angler', [0.72, 0.74, 0.86], [0, 0, -0.1], { detail: 2 });
  kit.ball('angler', [0.62, 0.26, 0.6], [0, -0.42, 0.4], { detail: 1, shade: 0.92 });
  kit.ball('maw', [0.52, 0.34, 0.42], [0, -0.16, 0.5], { detail: 1 });
  for (let i = 0; i < 7; i++) {
    const angle = TURN + (i / 6 - 0.5) * 2.1;
    kit.cone('ivory', [0.055, i % 2 ? 0.2 : 0.34], spot(angle, 0.52, -0.3).map((v, k) => v + [0, 0, 0.36][k]), { sides: 4 });
    kit.cone('ivory', [0.05, i % 2 ? 0.26 : 0.17], spot(angle, 0.54, 0.14).map((v, k) => v + [0, 0, 0.24][k]), { sides: 4, tilt: Math.PI });
  }
  for (const side of [-1, 1]) {
    eye(kit, [side * 0.42, 0.34, 0.4], 0.17);
    kit.ball('angler', [0.21, 0.09, 0.2], [side * 0.42, 0.49, 0.38], { lean: side * -0.35, shade: 0.82, detail: 0 });
    kit.slab('angler', [[0.5, 0.12], [1.02, -0.1], [1, -0.42], [0.5, -0.22]].map(([x, z]) => [side * x, z]), 0.06, [0, -0.12, 0], { shade: 1.25 });
  }
  kit.cone('angler', [0.5, 0.72], [0, 0, -0.72], { sides: 7, tilt: -TURN });
  for (const lean of [-0.5, 0, 0.5]) kit.cone('angler', [0.12, 0.66], [0, 0, -1.2], { sides: 4, tilt: -TURN + lean, shade: 1.25 });
  for (const [z, size] of [[-0.1, 0.34], [-0.4, 0.3], [-0.68, 0.24]]) kit.cone('angler', [0.08, size], [0, 0.6 + z * 0.28, z], { sides: 4, tilt: -0.5, shade: 1.25 });
  chain(kit, 'angler', [[[0, 0.66, 0.1], 0.075], [[0, 1.14, 0.4], 0.055], [[0, 1.2, 0.9], 0.045], [[0, 0.92, 1.2], 0.035]], { shade: 1.25 });
  kit.ball(lamp, 0.23, [0, 0.76, 1.26], { glow: 1 });
}
