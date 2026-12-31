// Who lives in the caldera: the animals of the Dino theme, and the orcs in their
// dino suits. They all face +z and stand on y = 0, except where it says so.
export const TURN = Math.PI / 2;
export const FRONT = Math.PI / 4;
export const TAU = Math.PI * 2;

/** A spot this many radians around, and this far out. */
export const spot = (angle, far, y = 0) => [Math.cos(angle) * far, y, Math.sin(angle) * far];

/** A round limb from one point to the next. It can get thinner on its way. */
export function limb(kit, color, from, to, [thick, thin = thick], look) {
  const [x, y, z] = to.map((end, i) => end - from[i]);
  const flat = Math.hypot(x, z);
  kit.post(color, [thick, Math.hypot(flat, y), thin], from, { sides: 7, turn: Math.atan2(x, z), tilt: Math.atan2(flat, y), ...look });
}

/** Limbs in a row, such as a tail: `[[x, y, z], radius]` for every joint. */
export function chain(kit, color, joints, look) {
  joints.slice(1).forEach(([to, thin], i) => {
    const [from, thick] = joints[i];
    limb(kit, color, from, to, [thick, thin], look);
    if (i) kit.ball(color, thick * 0.99, from, { detail: thick > 0.25 ? 1 : 0, ...look });
  });
}

/** An eye with a glint in it, on the left (-1) or the right (1) of a face. */
function eye(kit, side, [x, y, z], size) {
  const detail = size > 0.12 ? 1 : 0;
  kit.ball('honey', size, [side * x, y, z], { detail, glow: 0.38 });
  kit.ball('soot', [size * 0.66, size * 0.76, size * 0.6], [side * (x + size * 0.26), y + size * 0.1, z + size * 0.56], { detail });
  kit.ball('ivory', size * 0.29, [side * (x + size * 0.1), y + size * 0.52, z + size * 1.02], { detail: 0, glow: 0.92 });
}

/** One of the plates on a rex's back, glowing from within. */
const plate = (kit, [y, z], size, tilt = 0) => {
  kit.group({ at: [0, y, z], tilt, scale: [size * 0.65, size, size] }, () => {
    kit.cone('plate', [0.26, 0.52], [0, -0.06, 0], { sides: 4, turn: FRONT, glow: 0.72 });
    kit.cone('honey', [0.15, 0.33], [0, 0.17, 0], { sides: 4, turn: FRONT, glow: 0.98 });
  });
};

// ── The rex ──────────────────────────────────────────────────────────────────────────────────────

/** Where its head joins the neck, and its tail the hips. */
export const REX_NECK = [0, 1.78, 0.3];
export const REX_HIPS = [0, 1.12, -0.36];

/** The head, around the joint of the neck. `jaw` draws what moves when it yawns. */
export function rexHead(kit, jaw = rexJaw) {
  kit.ball('hide', [0.62, 0.52, 0.6], [0, 0.42, 0.12], { detail: 2 });
  kit.box('hide', [0.88, 0.5, 0.86], [0, 0.12, 0.62], { round: 0.17 });
  kit.box('hide', [0.62, 0.2, 0.5], [0, 0.52, 0.58], { round: 0.09, tilt: 0.18, shade: 1.08 });
  kit.box('maw', [0.8, 0.05, 0.8], [0, 0.09, 0.62]);
  for (const side of [-1, 1]) {
    eye(kit, side, [0.42, 0.55, 0.48], 0.205);
    kit.ball('hide', [0.24, 0.12, 0.3], [side * 0.38, 0.77, 0.4], { shade: 0.78, lean: side * -0.3, detail: 1 });
    kit.ball('soot', 0.05, [side * 0.2, 0.57, 1.02], { detail: 0 });
    for (const z of [0.98, 0.72, 0.48]) kit.cone('ivory', [0.065, z === 0.98 ? 0.22 : 0.17], [side * 0.38, 0.17, z], { sides: 5, tilt: Math.PI });
    for (const [y, z, size] of [[0.36, 0.28, 0.055], [0.27, 0.16, 0.036], [0.42, 0.12, 0.04]]) kit.ball('honey', size, [side * 0.6, y, z], { detail: 0, glow: 0.66 });
  }
  for (const [y, z, size, tilt] of [[0.86, 0.3, 0.72, 0.1], [0.92, 0, 0.98, -0.18], [0.74, -0.3, 0.9, -0.7], [0.42, -0.46, 0.74, -1.2]]) plate(kit, [y, z], size, tilt);
  jaw(kit);
}

export function rexJaw(kit) {
  kit.box('hide', [0.78, 0.17, 0.8], [0, -0.07, 0.6], { round: 0.07, shade: 0.9 });
  kit.box('tongue', [0.4, 0.04, 0.56], [0, 0.09, 0.6]);
}

/** Its body and its legs, without the head and the tail. */
export function rexBody(kit) {
  kit.ball('hide', [0.6, 0.76, 0.68], [0, 1.24, -0.02], { tilt: 0.34, detail: 2 });
  kit.ball('belly', [0.45, 0.62, 0.4], [0, 1.16, 0.3], { tilt: 0.3, detail: 1 });
  kit.ball('hide', [0.43, 0.46, 0.42], [0, 1.76, 0.26], { detail: 1 });
  for (const side of [-1, 1]) {
    kit.ball('hide', [0.29, 0.45, 0.42], [side * 0.45, 0.76, -0.16], { detail: 1 });
    limb(kit, 'hide', [side * 0.47, 0.6, -0.24], [side * 0.47, 0.1, -0.1], [0.2, 0.15]);
    kit.box('hide', [0.36, 0.17, 0.56], [side * 0.48, 0, 0.06], { round: 0.07, turn: side * 0.22, shade: 0.94 });
    for (const toe of [-1, 0, 1]) kit.cone('ivory', [0.055, 0.17], [side * 0.54 + toe * 0.11, 0.06, 0.32], { sides: 4, tilt: TURN - 0.16 });
    limb(kit, 'hide', [side * 0.4, 1.5, 0.48], [side * 0.45, 1.2, 0.7], [0.12, 0.09]);
    limb(kit, 'hide', [side * 0.45, 1.22, 0.68], [side * 0.36, 1.18, 0.9], [0.09, 0.075]);
    for (const claw of [-0.05, 0.05]) kit.cone('ivory', [0.03, 0.11], [side * 0.35 + claw, 1.16, 0.93], { sides: 4, tilt: 2.4 });
  }
  for (const [y, z, size, tilt] of [[1.98, -0.12, 0.98, -0.62], [1.72, -0.42, 1.1, -0.86], [1.4, -0.62, 1.04, -1]]) plate(kit, [y, z], size, tilt);
}

/** The tail, around the joint of the hips. */
export function rexTail(kit) {
  const joints = [[[0, 0, 0.1], 0.46], [[0, -0.1, -0.5], 0.35], [[0, -0.08, -1], 0.24], [[0.02, 0.06, -1.45], 0.15], [[0.05, 0.3, -1.82], 0.03]];
  chain(kit, 'hide', joints);
  for (const [y, z, size, tilt] of [[0.3, -0.4, 0.86, -0.66], [0.22, -0.8, 0.7, -0.56], [0.24, -1.2, 0.54, -0.4], [0.32, -1.52, 0.38, -0.3]]) plate(kit, [y, z], size, tilt);
}

/**
 * The skull of one, around the joint of the neck. Its eyes and its mouth are
 * `inside`, which shines unless it is soot. The jaw hangs `open`, in radians.
 */
export function skull(kit, inside, open) {
  const look = { detail: 0, glow: inside === 'soot' ? false : 1 };
  kit.ball('ivory', [0.5, 0.42, 0.46], [0, 0.5, 0], { detail: 1 });
  kit.box('ivory', [0.64, 0.34, 0.76], [0, 0.32, 0.46], { round: 0.12 });
  kit.box('ivory', [0.32, 0.14, 0.56], [0, 0.6, 0.42], { round: 0.05, tilt: 0.2, shade: 1.06 });
  kit.ball(inside, [0.24, 0.13, 0.36], [0, 0.24, 0.42], look);
  for (const side of [-1, 1]) {
    kit.ball(inside, [0.12, 0.14, 0.14], [side * 0.36, 0.55, 0.32], look);
    kit.ball('ivory', [0.17, 0.07, 0.22], [side * 0.36, 0.72, 0.28], { detail: 0, shade: 0.9 });
    kit.ball('soot', [0.055, 0.05, 0.05], [side * 0.15, 0.49, 0.83], { detail: 0 });
    for (const z of [0.76, 0.58, 0.4]) kit.cone('ivory', [0.05, 0.18], [side * 0.26, 0.36, z], { sides: 4, tilt: Math.PI });
  }
  kit.group({ at: [0, 0.2, 0.04], tilt: open }, () => {
    kit.box('ivory', [0.54, 0.12, 0.78], [0, -0.14, 0.38], { round: 0.05, shade: 0.94 });
    for (const side of [-1, 1]) for (const z of [0.68, 0.48]) kit.cone('ivory', [0.045, 0.15], [side * 0.2, -0.05, z], { sides: 4 });
  });
}

// ── Eggs ─────────────────────────────────────────────────────────────────────────────────────────

/** The outline of an egg on its thick end, `size` wide and a third taller: [radius, height] from bottom to top. */
export const oval = size => [[0.5, 0], [0.86, 0.13], [1, 0.34], [0.9, 0.6], [0.58, 0.84], [0.2, 0.97], [0, 1]].map(([out, up]) => [(out * size) / 2, up * size * 1.34]);

/** An egg. Its spots are in `tint`. */
export function egg(kit, size, tint = 'hide') {
  kit.spun('ivory', oval(size), [0, 0, 0], { sides: 10 });
  speckled(kit, size, tint);
}

/** The spots of an egg. */
export function speckled(kit, size, color, look) {
  const [r, h] = [size / 2, size * 1.34];
  for (const [angle, y, wide] of [[0.2, 0.3, 0.17], [1.05, 0.56, 0.2], [1.75, 0.26, 0.15], [0.55, 0.78, 0.14], [2.5, 0.5, 0.18], [-0.5, 0.58, 0.16]]) {
    const far = r * (y < 0.4 ? 0.95 : y < 0.65 ? 0.9 : 0.64);
    kit.ball(color, [size * wide * 0.5, size * wide * 0.5, size * 0.06], spot(angle, far, h * y), { turn: TURN - angle, tilt: y > 0.65 ? -0.8 : y > 0.5 ? -0.24 : 0.1, detail: 0, ...look });
  }
}

/** A row of points around the broken edge of a shell. `down` hangs them from it. */
function jagged(kit, radius, y, down = false) {
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * TAU;
    kit.cone('ivory', [radius * 0.36, radius * 0.5], spot(angle, radius * 0.88, y), { sides: 4, turn: FRONT - angle, tilt: down ? Math.PI : 0 });
  }
}

/** A small rex that looks out of its egg, with the top of the shell still on its head. */
export function hatchling(kit, tint = 'hide') {
  kit.spun('ivory', [[0.17, 0], [0.31, 0.1], [0.36, 0.3], [0.35, 0.4], [0.28, 0.4], [0.2, 0.2]], [0, 0, 0], { sides: 9 });
  jagged(kit, 0.36, 0.36);
  kit.ball(tint, [0.27, 0.3, 0.26], [0, 0.56, 0], { detail: 1 });
  kit.box(tint, [0.34, 0.17, 0.26], [0, 0.44, 0.2], { round: 0.06 });
  for (const side of [-1, 1]) {
    eye(kit, side, [0.16, 0.66, 0.17], 0.085);
    kit.ball(tint, [0.07, 0.05, 0.08], [side * 0.22, 0.42, 0.27], { detail: 0, shade: 0.9 });
  }
  kit.dome('ivory', [0.24, 0.2], [0, 0.78, -0.03], { sides: 9, detail: 2 });
  jagged(kit, 0.24, 0.82, true);
}

// ── The others ───────────────────────────────────────────────────────────────────────────────────

/** Where the neck of a long-neck starts. */
export const LONG_NECK = [0, 1.5, 0.74];

/** A long-neck without its neck, about 2.4 long from the chest to the end of its tail. */
export function longNeckBody(kit, hide = 'calm') {
  kit.ball(hide, [0.64, 0.64, 1], [0, 1.22, 0], { detail: 1 });
  kit.ball('belly', [0.5, 0.44, 0.84], [0, 1, 0.04], { detail: 1 });
  kit.ball(hide, [0.42, 0.46, 0.46], [0, 1.42, 0.66], { detail: 1 });
  for (const [x, z] of [[-0.36, 0.56], [0.36, 0.56], [-0.38, -0.5], [0.38, -0.5]]) {
    limb(kit, hide, [x, 1, z], [x, 0, z], [0.23, 0.19], { shade: 0.93 });
    kit.post('ivory', [0.2, 0.05], [x, 0, z + 0.03]);
  }
  chain(kit, hide, [[[0, 1.24, -0.8], 0.36], [[0.04, 1, -1.32], 0.23], [[0.14, 0.72, -1.74], 0.13], [[0.34, 0.6, -2.1], 0.03]]);
  for (const [x, y, z, size] of [[0.3, 1.72, -0.3, 0.1], [0.42, 1.6, 0.1, 0.13], [-0.34, 1.7, -0.1, 0.12], [-0.42, 1.54, -0.5, 0.1], [0.4, 1.52, -0.56, 0.09]]) {
    kit.ball(hide, [size, size * 0.7, size], [x, y, z], { shade: 1.25, detail: 0 });
  }
}

/** Its neck, this long, and the head at the end of it. It reaches up and a little forward. */
export function longNeck(kit, long, hide = 'calm') {
  const at = share => [0, Math.sin(share * 1.25) * long * 1.02, (share * 0.2 + share ** 3 * 0.24) * long];
  chain(kit, hide, [[[0, -0.16, -0.12], 0.4], [at(0.2), 0.3], [at(0.42), 0.23], [at(0.64), 0.19], [at(0.84), 0.17], [at(1), 0.16]]);
  chain(kit, 'belly', [[[0, -0.1, 0.12], 0.3], [at(0.22).map((v, i) => v + [0, 0, 0.08][i]), 0.24], [at(0.46).map((v, i) => v + [0, 0, 0.06][i]), 0.185]], { sides: 6 });
  kit.group({ at: at(1) }, () => {
    kit.ball(hide, [0.24, 0.22, 0.28], [0, 0.06, 0.08], { detail: 1 });
    kit.box(hide, [0.32, 0.2, 0.36], [0, -0.1, 0.3], { round: 0.08 });
    kit.box('maw', [0.33, 0.025, 0.32], [0, -0.04, 0.33]);
    kit.ball(hide, [0.13, 0.09, 0.12], [0, 0.26, 0.04], { detail: 0, shade: 1.12 });
    for (const side of [-1, 1]) {
      eye(kit, side, [0.17, 0.12, 0.16], 0.085);
      kit.ball('soot', 0.026, [side * 0.07, 0.09, 0.47], { detail: 0 });
    }
  });
  return at(1);
}

/** Where the head of a three-horn joins its body. */
export const TRIKE_NECK = [0, 0.8, 0.62];

/** A three-horn without its head. */
export function trikeBody(kit) {
  kit.ball('cool', [0.54, 0.5, 0.8], [0, 0.78, -0.04], { detail: 1 });
  kit.ball('belly', [0.42, 0.34, 0.66], [0, 0.62, 0], { detail: 1 });
  for (const [x, z] of [[-0.3, 0.42], [0.3, 0.42], [-0.32, -0.46], [0.32, -0.46]]) {
    limb(kit, 'cool', [x, 0.66, z], [x, 0, z], [0.19, 0.16], { shade: 0.92 });
    kit.post('ivory', [0.17, 0.05], [x, 0, z + 0.02]);
  }
  chain(kit, 'cool', [[[0, 0.78, -0.66], 0.28], [[0, 0.56, -1.02], 0.14], [[0.05, 0.48, -1.3], 0.03]]);
}

/** The head of a three-horn, around the joint of its neck. `lit` is what shines out of the eyes of a skull, if anything does. */
export function trikeHead(kit, { hide = 'cool', shield = 'flower.0', lit } = {}) {
  kit.group({ at: [0, 0.16, 0.02], tilt: -0.5 }, () => {
    kit.post(hide, [0.6, 0.1], [0, 0.12, 0], { sides: 11, tilt: TURN });
    kit.post(shield, [0.45, 0.05], [0, 0.12, 0.08], { sides: 11, tilt: TURN, shade: 0.86 });
    for (let i = 0; i < 9; i++) {
      const angle = -0.35 + (i / 8) * (Math.PI + 0.7);
      kit.cone('ivory', [0.09, 0.18], [Math.cos(angle) * 0.57, 0.12 + Math.sin(angle) * 0.57, 0.05], { sides: 4, lean: angle - TURN });
    }
  });
  kit.ball(hide, [0.34, 0.31, 0.42], [0, 0.04, 0.3], { detail: 1 });
  kit.box(hide, [0.34, 0.26, 0.4], [0, -0.22, 0.52], { round: 0.09, shade: 0.96 });
  kit.cone('ivory', [0.14, 0.26], [0, -0.13, 0.68], { sides: 5, tilt: 1.95 });
  kit.cone('ivory', [0.08, 0.28], [0, 0.05, 0.66], { sides: 5, tilt: 0.42 });
  for (const side of [-1, 1]) {
    kit.cone('ivory', [0.1, 0.84], [side * 0.2, 0.22, 0.34], { sides: 6, tilt: 0.78, lean: side * -0.2 });
    if (lit === undefined) eye(kit, side, [0.26, 0.09, 0.42], 0.085);
    else kit.ball('soot', [0.1, 0.12, 0.12], [side * 0.27, 0.08, 0.44], { detail: 0, lit });
  }
}

/** A flying one without its wings, around its chest. */
export function flyerBody(kit) {
  kit.ball('hide', [0.24, 0.22, 0.56], [0, 0, 0], { detail: 1 });
  kit.ball('belly', [0.18, 0.14, 0.42], [0, -0.1, 0.06], { detail: 1 });
  limb(kit, 'hide', [0, 0.05, 0.4], [0, 0.26, 0.74], [0.15, 0.12]);
  kit.ball('hide', [0.16, 0.16, 0.22], [0, 0.32, 0.84], { detail: 1 });
  kit.cone('honey', [0.11, 0.72], [0, 0.29, 0.94], { sides: 5, tilt: TURN + 0.12 });
  kit.cone('plate', [0.1, 0.72], [0, 0.4, 0.76], { sides: 4, tilt: -1.05, glow: 0.3 });
  for (const side of [-1, 1]) {
    eye(kit, side, [0.12, 0.37, 0.92], 0.06);
    limb(kit, 'hide', [side * 0.12, -0.04, -0.42], [side * 0.18, -0.12, -0.86], [0.07, 0.04]);
  }
}

/** One of its wings, on the left (-1) or the right (1). */
export function flyerWing(kit, side) {
  const flat = points => points.map(([x, z]) => [side * x, z]);
  limb(kit, 'hide', [side * 0.1, 0.03, 0.16], [side * 0.92, 0.07, 0.36], [0.09, 0.07]);
  limb(kit, 'hide', [side * 0.92, 0.07, 0.36], [side * 2, 0, -0.16], [0.07, 0.03]);
  kit.slab('wing', flat([[0.08, 0.18], [0.92, 0.36], [0.98, -0.34], [0.1, -0.5]]), 0.045, [0, 0, 0]);
  kit.slab('wing', flat([[0.92, 0.36], [2, -0.16], [1.5, -0.28], [0.98, -0.34]]), 0.04, [0, 0.01, 0], { shade: 1.08 });
}

// ── The orcs ─────────────────────────────────────────────────────────────────────────────────────

/** An orc in a dino suit, about one tall. */
export function orc(kit, { suit, braids = false, hood = true }) {
  for (const side of [-1, 1]) {
    kit.box(suit, [0.17, 0.13, 0.27], [side * 0.1, 0, 0.05], { shade: 0.9 });
    limb(kit, suit, [side * 0.17, 0.43, 0.02], [side * 0.25, 0.24, 0.14], [0.065, 0.055], { sides: 5 });
    kit.ball('skin', 0.06, [side * 0.255, 0.21, 0.16], { detail: 0 });
  }
  kit.post(suit, [0.22, 0.42, 0.16], [0, 0.08, 0], { sides: 7 });
  kit.ball('belly', [0.13, 0.16, 0.07], [0, 0.28, 0.16], { detail: 0 });
  kit.cone(suit, [0.13, 0.44], [0, 0.18, -0.12], { sides: 5, tilt: -1.9 });
  kit.ball('skin', [0.19, 0.18, 0.15], [0, 0.63, 0.1], { detail: hood ? 0 : 1 });
  for (const side of [-1, 1]) {
    kit.cone('ivory', [0.026, 0.085], [side * 0.075, 0.55, 0.23], { sides: 4 });
    kit.box('soot', [0.045, 0.055, 0.04], [side * 0.075, 0.64, 0.225]);
    if (braids) limb(kit, 'hair', [side * 0.17, 0.62, 0.12], [side * 0.2, 0.32, 0.17], [0.05, 0.035], { sides: 5 });
  }
  if (!hood) return;
  kit.ball(suit, [0.255, 0.25, 0.23], [0, 0.69, -0.05], { detail: 1 });
  kit.ball(suit, [0.23, 0.1, 0.22], [0, 0.83, 0.11], { detail: 0, shade: 1.06 });
  for (const x of [-0.1, 0, 0.1]) kit.cone('ivory', [0.035, 0.08], [x, 0.8, 0.29 - Math.abs(x) * 0.5], { sides: 3, tilt: Math.PI });
  for (const side of [-1, 1]) kit.box('soot', [0.07, 0.09, 0.08], [side * 0.13, 0.87, 0.1]);
  for (const [y, z, tilt] of [[0.92, -0.05, -0.1], [0.83, -0.2, -0.75], [0.62, -0.27, -1.3]]) kit.cone('ivory', [0.06, 0.16], [0, y, z], { sides: 3, tilt });
}
