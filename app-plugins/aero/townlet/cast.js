// Who lives above the clouds: the winged orcs of the Vista Aero theme, and what
// flies past them. They all face +z and stand on y = 0, except where it says so.
export const TURN = Math.PI / 2;
export const FRONT = Math.PI / 4;
export const TAU = Math.PI * 2;
/** Tilted back like this, something that looks to +z looks the viewer in the eye. */
export const UP = -0.72;

/** A spot this many radians around, and this far out. */
export const spot = (angle, far, y = 0) => [Math.cos(angle) * far, y, Math.sin(angle) * far];

/** Calls `draw` for each of `count` angles around a circle. */
export function circle(count, draw, from = 0) {
  for (let i = 0; i < count; i++) draw(from + (i / count) * TAU, i);
}

/** A flat shape without dents that looks to +z. Its corners are `[x, y]`. */
export const face = (kit, color, corners, deep, at, look) => kit.slab(color, corners.map(([x, y]) => [x, -y]), deep, at, { tilt: TURN, ...look });

/** A round plate that looks to +z. */
export const plate = (kit, color, radius, deep, at, look) => kit.post(color, [radius, deep], at, { tilt: TURN, sides: 24, ...look });

/** Points along a curve through the air: `[x, y, z]` for every share from 0 to 1. */
export function strand(kit, color, count, at, thick, look) {
  let last = at(0);
  for (let i = 1; i <= count; i++) {
    const next = at(i / count);
    kit.bar(color, last, next, thick, look);
    last = next;
  }
}

/** The light that lies on everything smooth in this theme. */
export const shine = (kit, size, at, look) => kit.ball('gloss', size, at, { detail: 1, smooth: true, glow: 0.8, ...look });

/**
 * Something round and smooth, from two halves. It takes less than half of the triangles of a ball.
 * @param {number[]} size radius, height of half of it, and radius from front to back
 * @param {{ sides?: number, rows?: number, low?: number }} [look] `low` is how finely the lower half is cut
 */
export function round(kit, color, [wide, tall, deep = wide], at, { sides = 12, rows = 4, low = Math.ceil(rows / 2), turn, tilt, lean, ...look } = {}) {
  kit.group({ at, turn, tilt, lean, scale: [wide, tall, deep] }, () => {
    kit.dome(color, [1, 1], [0, 0, 0], { sides, detail: rows, smooth: true, ...look });
    kit.dome(color, [1, 1], [0, 0, 0], { sides, detail: low, smooth: true, tilt: Math.PI, ...look });
  });
}

/** A drop of water, or a bubble. */
export function drop(kit, [x, y, z], size) {
  kit.ball('pane', size, [x, y, z], { detail: size > 0.24 ? 2 : 1, smooth: true, clear: 0.45 });
  kit.ball('gloss', [size * 0.34, size * 0.12, size * 0.34], [x, y + size * 0.84, z], { detail: 0, smooth: true, glow: 0.9 });
}

/** A pearl of glass, seen from the front. What is in it is up to `inside`. */
export function pearl(kit, at, size, inside) {
  kit.group({ at }, () => {
    kit.group({ at: [0, 0.001, 0] }, inside);
    kit.ball('pane', size, [0, 0, 0], { detail: 2, smooth: true, clear: 0.76 });
    // What makes it a pearl from far away: its edge, and the light on its shoulder.
    kit.group({ tilt: UP }, () => {
      kit.ring('gloss', [size, size * 0.1], [0, 0, 0], { tilt: TURN, sides: 20, glow: 0.4 });
      const around = (from, to) => share => [Math.cos(from + (to - from) * share) * size * 0.74, Math.sin(from + (to - from) * share) * size * 0.74, size * 0.6];
      strand(kit, 'gloss', 4, around(1.9, 2.8), size * 0.12, { glow: 0.9 });
    });
  });
}

/**
 * Two wings that beat together. Townlet starts whatever moves at a moment of its own, so the left
 * one keeps the time for both.
 * @param {number[]} hinge of the right one
 * @param {(half: object, side: number) => void} draw
 * @param {(half: object, side: number, time: number) => void} beat
 */
export function wings(kit, [x, y, z], draw, beat) {
  let time = 0;
  for (const side of [-1, 1]) {
    kit.moving({ at: [side * x, y, z] }, half => draw(half, side), (half, t) => {
      if (side < 0) time = t;
      beat(half, side, time);
    });
  }
}

/** Gary or Sheila, only the head. Its middle is at 0, and it is two wide without the ears. */
function head(kit, sheila) {
  round(kit, 'skin.0', [1, 1.04, 0.91], [0, 0, 0], { sides: 24, rows: 7 });
  kit.cone('nose', [0.17, 0.26], [0, -0.32, 0.84], { sides: 4, tilt: -0.1 });
  // A grin from ear to ear, almost.
  strand(kit, 'brow', 6, share => {
    const x = (share - 0.5) * 1.04;
    return [x, -0.6 + x * x * 0.62, 0.77 - x * x * 0.42];
  }, 0.1);
  for (const side of [-1, 1]) {
    kit.cone('skin.0', [0.3, 0.84], [side * 0.8, -0.04, 0.02], { sides: 5, lean: side * -1.06 });
    kit.cone('nose', [0.15, 0.56], [side * 0.92, 0.02, 0.15], { sides: 4, lean: side * -1.06 });
    round(kit, 'ivory', [0.25, 0.28, 0.17], [side * 0.39, -0.06, 0.76], { rows: 3, low: 3 });
    kit.ball('pupil', [0.16, 0.18, 0.1], [side * 0.36, -0.07, 0.88], { smooth: true });
    kit.ball('gloss', 0.055, [side * 0.36 - 0.05, 0, 0.97], { detail: 0, glow: 1 });
    kit.cone('ivory', [0.1, 0.36], [side * 0.4, -0.62, 0.74], { sides: 6, lean: side * -0.2 });
    if (sheila) {
      kit.bar('hair', [side * 0.2, 0.3, 0.9], [side * 0.58, 0.28, 0.76], 0.075);
      kit.ball('hair', [0.24, 0.62, 0.28], [side * 0.88, -0.36, 0.08], { smooth: true });
      kit.ball('gold', [0.2, 0.09, 0.2], [side * 0.9, -0.92, 0.12], { detail: 1 });
      kit.ball('hair', [0.19, 0.26, 0.19], [side * 0.9, -1.12, 0.12], { smooth: true });
    } else {
      kit.box('brow', [0.56, 0.17, 0.2], [side * 0.4, 0.2, 0.8], { lean: side * 0.3, round: 0.05 });
    }
  }
  if (sheila) {
    kit.ball('hair', [1.03, 0.62, 0.95], [0, 0.55, -0.08], { detail: 2, smooth: true });
    kit.ball('hair', [0.7, 0.28, 0.28], [-0.26, 0.66, 0.6], { detail: 2, smooth: true, lean: 0.36 });
    // Hair this well kept shines in a band.
    strand(kit, 'hair', 6, share => {
      const angle = share * 1.3 - 1;
      return [Math.sin(angle) * 0.72, 1.05 - (share - 0.5) ** 2 * 0.2, Math.cos(angle) * 0.62 - 0.06];
    }, 0.1, { shade: 1.9 });
    flower(kit, [0.62, 0.76, 0.72], 0.34);
  } else {
    // The gloss of an icon: a cap of light on the forehead.
    kit.ball('gloss', [0.84, 0.57, 0.86], [0, 0.52, 0.12], { detail: 2, smooth: true, clear: 0.62 });
  }
}

/** The flower in Sheila's hair. It looks to +z. */
function flower(kit, at, size) {
  kit.group({ at, scale: size }, () => {
    circle(5, angle => kit.ball('petal', [0.42, 0.42, 0.2], [Math.sin(angle) * 0.5, Math.cos(angle) * 0.5, 0], { smooth: true }));
    kit.ball('gold', [0.34, 0.34, 0.26], [0, 0, 0.12], { smooth: true });
  });
}

/**
 * A head that hovers, with wings of glass that beat.
 * @param {{ sheila?: boolean, pace?: number }} [who]
 */
export function hovering(kit, place, { sheila = false, pace = 1 } = {}) {
  kit.moving(place, orc => {
    head(orc, sheila);
    // The four wings are what an orc here is known by.
    wings(orc, [0.66, 0.02, -0.36], (half, side) => {
      round(half, 'wing', [0.3, 1.02, 0.09], [side * 0.56, 0.66, 0], { sides: 10, rows: 5, low: 5, lean: side * -0.56, glow: 0.3 });
      round(half, 'wing', [0.3, 0.66, 0.09], [side * 0.56, -0.42, 0], { sides: 10, rows: 4, low: 4, lean: side * 0.86, glow: 0.3 });
      half.bar('gloss', [side * 0.4, 0.5, 0.1], [side * 0.86, 1.3, 0.1], 0.08, { glow: 0.9, sides: 6 });
      half.bar('gloss', [side * 0.42, -0.34, 0.1], [side * 0.84, -0.6, 0.1], 0.07, { glow: 0.9, sides: 6 });
    }, (half, side, t) => {
      half.rotation.y = side * (0.2 + Math.sin(t * 2.6 * pace) * 0.3);
    });
  }, (orc, t) => {
    orc.position.y = Math.sin(t * 1.1 * pace) * 0.09;
    orc.rotation.z = Math.sin(t * 0.6 * pace) * 0.04;
    orc.rotation.y = Math.sin(t * 0.37 * pace) * 0.14;
  });
}

/**
 * One of the small ones who do the work, about 1 tall. No glass in it, because
 * Townlet draws all of them in one go.
 * @param {{ shirt?: string, sheila?: boolean, cap?: string, skin?: string, left?: number[], right?: number[] }} [who] where each hand is
 */
export function orc(kit, { shirt = 'crew', sheila = false, cap, skin = 'skin', left = [0.27, 0.3, 0.1], right = [-0.27, 0.3, 0.1] } = {}) {
  for (const side of [-1, 1]) {
    kit.post('denim', [0.08, 0.2], [side * 0.09, 0.05, 0], { sides: 6 });
    kit.box('ivory', [0.13, 0.08, 0.21], [side * 0.09, 0, 0.03]);
    kit.bar(shirt, [side * 0.15, 0.48, 0], side < 0 ? right : left, 0.095);
    kit.ball(skin, 0.06, side < 0 ? right : left, { detail: 0 });
    kit.cone(skin, [0.07, 0.25], [side * 0.18, 0.74, 0], { sides: 4, lean: side * -1.1 });
    kit.ball('wing', [0.115, 0.36, 0.03], [side * 0.3, 0.74, -0.2], { detail: 1, smooth: true, lean: side * -0.62, turn: side * 0.3, glow: 0.35 });
    kit.ball('wing', [0.1, 0.22, 0.03], [side * 0.27, 0.38, -0.2], { detail: 0, smooth: true, lean: side * 0.95, turn: side * 0.3, glow: 0.35 });
    kit.cone('ivory', [0.03, 0.09], [side * 0.08, 0.6, 0.2], { sides: 4 });
    if (sheila) kit.bar('hair', [side * 0.19, 0.76, 0.04], [side * 0.22, 0.46, 0.08], 0.09);
  }
  kit.post(shirt, [0.19, 0.32, 0.13], [0, 0.22, 0], { sides: 8 });
  kit.ball(skin, [0.23, 0.225, 0.21], [0, 0.72, 0.02], { smooth: true });
  kit.box('brow', [0.25, 0.05, 0.05], [0, 0.755, 0.205]);
  if (sheila) {
    kit.ball('hair', [0.245, 0.16, 0.225], [0, 0.84, -0.01], { smooth: true });
    kit.ball('petal', 0.075, [0.15, 0.93, 0.13], { detail: 0 });
  }
  if (cap) {
    kit.dome(cap, [0.24, 0.17], [0, 0.79, 0], { sides: 8, detail: 2 });
    kit.box(cap, [0.26, 0.035, 0.2], [0, 0.8, 0.22]);
  }
}

/** A butterfly that looks to +z. */
export function butterfly(kit, color, size, place, pace = 1) {
  const half = (part, side) => {
    part.ball(color, [0.5, 0.05, 0.4], [side * 0.5, 0, 0.26], { smooth: true, turn: side * -0.5, glow: 0.5 });
    part.ball(color, [0.36, 0.05, 0.32], [side * 0.4, 0, -0.32], { smooth: true, turn: side * 0.6, glow: 0.5, shade: 0.9 });
    part.ball('gloss', [0.17, 0.03, 0.12], [side * 0.6, 0.05, 0.36], { smooth: true, turn: side * -0.5, glow: 0.8 });
  };
  kit.moving(place, whole => {
    whole.group({ scale: size }, () => {
      whole.bar('brow', [0, 0, -0.4], [0, 0.04, 0.46], 0.11, { sides: 6 });
      for (const side of [-1, 1]) {
        whole.bar('brow', [0, 0.04, 0.44], [side * 0.22, 0.16, 0.8], 0.035);
        whole.group({ lean: side * 0.42 }, () => half(whole, side));
      }
    });
  }, (whole, t) => {
    // It rocks as a whole. Wings that beat would cost two more draw calls for every butterfly.
    whole.position.set(Math.sin(t * 0.5 * pace) * 0.42, Math.sin(t * 1.3 * pace) * 0.2, Math.cos(t * 0.37 * pace) * 0.34);
    whole.rotation.set(-0.5 + Math.sin(t * 2.1 * pace) * 0.12, Math.sin(t * 0.31 * pace) * 0.7, Math.sin(t * 1.7 * pace) * 0.22);
  });
}

/** Somebody's file. It stands on its lower edge and looks to +z. */
export function folder(kit, size, at = [0, 0, 0], look = {}) {
  kit.group({ at, scale: size, ...look }, () => {
    kit.box('folder.1', [1, 0.72, 0.08], [0, 0, -0.08]);
    kit.box('folder.1', [0.42, 0.12, 0.08], [-0.27, 0.7, -0.08]);
    kit.box('page', [0.86, 0.66, 0.05], [0.02, 0.1, -0.02], { lean: -0.04 });
    kit.box('folder.0', [1.04, 0.62, 0.07], [0, 0, 0.1], { tilt: 0.16 });
    kit.box('folder.0', [1.02, 0.08, 0.03], [0, 0.53, 0.22], { tilt: 0.16, shade: 1.3 });
  });
}

/** A plane without a motor. Its wings are wider than a hall. */
function glider(kit) {
  kit.group({ at: [0, 0.5, 0], tilt: TURN }, () => {
    kit.spun('wall', [[0.02, -2.2], [0.1, -1.9], [0.13, -0.8], [0.27, 0.5], [0.25, 1.1], [0.12, 1.55], [0, 1.7]], [0, 0, 0], { sides: 10 });
    kit.ball('accent', [0.17, 0.52, 0.16], [0, 0.95, -0.16], { detail: 2, smooth: true });
    shine(kit, [0.05, 0.24, 0.05], [-0.07, 1.05, -0.3]);
  });
  for (const side of [-1, 1]) {
    kit.slab('wall', [[0, -0.32], [0, 0.3], [side * 1.6, 0.2], [side * 3.3, 0], [side * 3.3, -0.14], [side * 1.6, -0.28]], 0.07, [0, 0.62, 0.42], { lean: side * 0.07 });
    kit.slab('accent', [[side * 2.5, -0.23], [side * 2.5, 0.13], [side * 3.3, 0.02], [side * 3.3, -0.16]], 0.08, [0, 0.626, 0.42], { lean: side * 0.07 });
    // Red and green, so that it can be seen by night.
    kit.ball(side < 0 ? 'close' : 'lime', 0.11, [side * 3.32, 0.89, 0.36], { detail: 0, smooth: true, glow: 1 });
  }
  kit.box('wall', [0.07, 0.8, 0.4], [0, 0.5, -1.98], { tilt: -0.2 });
  kit.box('accent', [1.5, 0.05, 0.36], [0, 1.24, -2.12]);
}

/** Someone who has all day. */
function balloon(kit) {
  kit.group({ at: [0, 0, 0], scale: 1.1 }, () => {
    const bands = [[0.32, 1.35], [0.84, 1.95], [1.2, 2.6], [1.26, 3.15], [1.02, 3.7], [0.56, 4.08], [0.001, 4.2]];
    bands.slice(1).forEach((to, i) => kit.spun(['rim', 'aqua', 'wall', 'lime', 'wall', 'aqua'][i], [bands[i], to], [0, 0, 0], { sides: 14 }));
    kit.group({ turn: FRONT }, () => shine(kit, [0.18, 0.5, 0.1], [-0.66, 3.2, 0.92], { lean: 0.24, clear: 0.2 }));
    for (const x of [-1, 1]) for (const z of [-1, 1]) kit.bar('wood', [x * 0.24, 0.5, z * 0.24], [x * 0.24, 1.42, z * 0.24], 0.035);
    kit.box('wood', [0.66, 0.5, 0.66], [0, 0, 0], { round: 0.08 });
    kit.box('folder.0', [0.72, 0.09, 0.72], [0, 0.45, 0]);
    kit.group({ at: [0, 0.2, 0.05], scale: 0.86 }, () => orc(kit, { shirt: 'crew.3', left: [0.34, 0.86, 0.1] }));
    kit.light('light', 1.6, [0, 1.5, 0], { strength: 0.9, halo: 1.3, day: 0.12, flicker: 0.12 });
  });
}

/** Sheila brings the post, and her bubbles come along. */
function courier(kit) {
  kit.group({ at: [0, 0.5, 0], tilt: 0.62, scale: 1.7 }, () => orc(kit, { shirt: 'petal', sheila: true, left: [0.2, 0.36, 0.34], right: [-0.2, 0.36, 0.34] }));
  folder(kit, 0.92, [0, 0.5, 1.14], { tilt: 0.3 });
  for (const [x, y, z, size] of [[0.1, 1.1, -1, 0.26], [-0.34, 0.9, -1.7, 0.18], [0.26, 1.2, -2.2, 0.13], [-0.06, 1, -2.8, 0.09]]) drop(kit, [x, y, z], size);
  kit.light('light', 2, [0, 1.2, 1.3], { strength: 0.9, halo: 1.5, day: 0 });
}

/** Paper, folded five times. */
function dart(kit) {
  kit.group({ at: [0, 0.6, 0], tilt: -0.08, scale: 1.35 }, () => {
    for (const side of [-1, 1]) {
      kit.slab('page', [[0, 1.4], [0, -1.1], [side * 1.05, -1.1]], 0.035, [0, 0.1, 0], { lean: side * 0.16, lit: side < 0 ? '#3b9cc2' : 'sheen' });
      kit.slab('page', [[0, 1.4], [0, -1.1], [side * 0.42, -1.1]], 0.03, [0, 0.1, 0], { lean: side * -1.15, shade: 0.84 });
    }
    for (let i = 1; i < 6; i++) kit.ball('gloss', 0.075 - i * 0.008, [Math.sin(i * 0.9) * 0.3, 0.1 + Math.cos(i * 0.9) * 0.12, -1.1 - i * 0.42], { detail: 0, glow: 0.8 });
  });
}

export const roamers = [glider, courier, balloon, dart];
