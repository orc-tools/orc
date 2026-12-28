// Who lives in the city: the pink orcs of the theme and its tin robot. They are
// about one tall, stand on y = 0 and look at +z.
import { both, TURN } from './neon.js';

/** A limb from one point to the next. */
const limb = (kit, color, from, to, thick, look) => kit.bar(color, from, to, thick, { sides: 6, ...look });

/**
 * The head of an orc around its middle, about one to each side without the ears.
 * @param {{ braids?: boolean, shades?: boolean, fine?: boolean }} [orc] `fine` is for the ones that people see from close by
 */
export function orcHead(kit, { braids = false, shades = false, fine = false } = {}) {
  kit.ball('orc', [0.98, 1.04, 0.94], [0, 0.06, 0], { detail: fine ? 2 : 1 });
  kit.ball('orc', [0.7, 0.56, 0.7], [0, -0.58, 0.14], { detail: 1 });
  both(side => {
    // The ears are flat, and the light of the city catches one of them.
    kit.group({ at: [side * 0.82, -0.02, -0.06], lean: side * -1.16, scale: [1, 1, 0.5] }, () => {
      kit.cone('orc', [0.4, 1.24], [0, 0, 0], { sides: 5, shade: 0.96 });
      kit.cone('blush', [0.24, 0.86], [0, 0.12, 0.26], { sides: 4 });
    });
    kit.cone('tusk', [0.13, 0.5], [side * 0.42, -0.72, 0.72], { sides: 5, lean: side * -0.12 });
    if (!shades) {
      kit.ball('tusk', [0.2, 0.2, 0.12], [side * 0.37, 0.06, 0.82], { detail: 1 });
      kit.ball('jet', [0.1, 0.11, 0.08], [side * 0.34, 0.05, 0.92], { detail: 0 });
      kit.box('brow', [0.62, 0.2, 0.22], [side * 0.42, 0.3, 0.82], { lean: side * 0.26, turn: side * 0.22 });
    }
  });
  kit.cone('brow', [0.25, 0.46], [0, -0.42, 0.88], { sides: 4, turn: Math.PI / 4, tilt: -0.1 });
  if (fine) kit.bar('mouth', [-0.38, -0.66, 0.76], [0.38, -0.66, 0.76], 0.07);
  if (shades) {
    // Sunglasses, which nobody here works without at night.
    kit.box('jet', [1.62, 0.46, 0.2], [0, -0.1, 0.8], { round: 0.08 });
    kit.box('pink', [1.5, 0.09, 0.04], [0, 0.2, 0.9], { glow: 0.9 });
    both(side => kit.box('jet', [0.08, 0.12, 0.9], [side * 0.88, 0.14, 0.42]));
  }
  if (!braids) return;
  kit.dome('hair', [1.08, 0.98], [0, 0.22, -0.12], { sides: 12, detail: 3 });
  kit.ball('hair', [0.66, 0.34, 0.3], [-0.38, 0.68, 0.62], { lean: 0.5, detail: 1 });
  kit.ball('hair', [0.44, 0.26, 0.26], [0.5, 0.62, 0.62], { lean: -0.7, detail: 1 });
  both(side => {
    for (let i = 0; i < 4; i++) kit.ball('hair', [0.27 - i * 0.02, 0.29, 0.27 - i * 0.02], [side * (0.86 - i * 0.02), -0.42 - i * 0.42, 0.34], { detail: 0, turn: i });
    kit.ball('gold', [0.2, 0.11, 0.2], [side * 0.8, -1.92, 0.34], { detail: 0 });
    kit.ball('hair', [0.2, 0.26, 0.2], [side * 0.8, -2.12, 0.34], { detail: 0 });
    kit.ring('gold', [0.17, 0.08], [side * 1.04, -0.36, 0.2], { tilt: TURN, sides: 8 });
  });
}

/**
 * An orc in a jacket with wide shoulders. The rest of its look is for the head.
 * @param {object} [look]
 * @param {[number, number, number][]} [look.hands] where the left and the right hand are
 */
export function orc(kit, { jacket = 'crew', shirt = 'white', legs = 'denim', hands = [[-0.26, 0.26, 0.1], [0.26, 0.26, 0.1]], ...face } = {}) {
  both(side => {
    kit.box('white', [0.13, 0.08, 0.23], [side * 0.1, 0, 0.03]);
    limb(kit, legs, [side * 0.095, 0.05, 0], [side * 0.085, 0.3, 0], 0.14);
    const [x, y, z] = hands[side < 0 ? 0 : 1];
    const elbow = [side * 0.29, 0.34 + (y - 0.26) * 0.45, z * 0.4 - 0.03];
    limb(kit, jacket, [side * 0.2, 0.5, 0], elbow, 0.13);
    limb(kit, jacket, elbow, [x, y, z], 0.105, { shade: 1.08 });
    kit.ball('orc', 0.062, [x, y, z], { detail: 0 });
  });
  kit.box(jacket, [0.36, 0.34, 0.24], [0, 0.24, 0], { round: 0.05 });
  kit.box(jacket, [0.5, 0.1, 0.24], [0, 0.48, 0], { round: 0.04, shade: 1.1 });
  kit.box(shirt, [0.13, 0.26, 0.03], [0, 0.29, 0.11]);
  kit.group({ at: [0, 0.8, 0.01], scale: 0.215 }, () => orcHead(kit, face));
}

/** A keytar, worn across the chest. */
export function keytar(kit) {
  kit.group({ at: [0.02, 0.36, 0.22], lean: 0.46 }, () => {
    kit.box('yellow', [0.56, 0.18, 0.05], [-0.08, -0.09, 0], { round: 0.02 });
    kit.box('yellow', [0.34, 0.075, 0.045], [0.34, -0.04, 0]);
    kit.box('ivory', [0.46, 0.1, 0.02], [-0.08, -0.08, 0.03]);
    for (let i = 0; i < 6; i++) kit.box('jet', [0.03, 0.06, 0.02], [-0.27 + i * 0.077, -0.04, 0.045]);
  });
}

/** Whoever clears up wears overalls and a cap, and carries a machine on the back that swallows everything. */
export function cleaner(kit) {
  orc(kit, { jacket: 'yellow', shirt: 'denim', legs: 'denim', hands: [[-0.16, 0.36, 0.26], [0.2, 0.3, 0.24]] });
  kit.group({ at: [0, 0.8, 0.01], scale: 0.215 }, () => {
    kit.dome('yellow', [1.06, 0.62], [0, 0.5, -0.04], { sides: 9, detail: 2 });
    kit.box('yellow', [1.1, 0.12, 0.62], [0, 0.5, 0.98]);
  });
  kit.box('jet', [0.34, 0.4, 0.18], [0, 0.22, -0.22], { round: 0.03 });
  kit.ring('pink', [0.1, 0.05], [0, 0.44, -0.32], { tilt: TURN, sides: 9, glow: 1 });
  kit.bar('jet', [0.14, 0.3, -0.2], [0.3, 0.24, 0.02], 0.06);
  kit.bar('jet', [0.3, 0.24, 0.02], [0.2, 0.32, 0.24], 0.06);
  kit.bar('chrome', [-0.18, 0.38, 0.24], [0.26, 0.04, 0.5], 0.05);
  kit.box('chrome', [0.2, 0.05, 0.12], [0.27, 0.01, 0.52]);
}

/** The robot: a drum for a head with a visor around it, a tape in its chest, and moon boots. */
export function bot(kit, suit = 'crew') {
  both(side => {
    kit.box(suit, [0.15, 0.1, 0.24], [side * 0.11, 0, 0.03], { round: 0.03 });
    limb(kit, 'chrome', [side * 0.1, 0.08, 0], [side * 0.09, 0.26, 0], 0.1);
    const [elbow, hand] = [[side * 0.29, 0.36, 0.04], [side * 0.27, 0.27, 0.1]];
    kit.ball(suit, 0.085, [side * 0.22, 0.51, 0], { detail: 0 });
    limb(kit, 'chrome', [side * 0.22, 0.5, 0], elbow, 0.075);
    limb(kit, 'chrome', elbow, hand, 0.085);
    kit.ball(suit, 0.065, hand, { detail: 0 });
  });
  kit.post(suit, [0.15, 0.33, 0.2], [0, 0.23, 0], { sides: 9 });
  kit.box('jet', [0.24, 0.15, 0.05], [0, 0.35, 0.165], { tilt: 0.12 });
  both(side => kit.box('white', [0.05, 0.05, 0.02], [side * 0.055, 0.4, 0.2], { tilt: 0.12 }));
  kit.post('jet', [0.09, 0.06], [0, 0.55, 0], { sides: 7 });
  kit.post('chrome', [0.21, 0.22], [0, 0.6, 0], { sides: 11 });
  kit.dome('chrome', [0.21, 0.13], [0, 0.82, 0], { sides: 11, detail: 2 });
  kit.post('jet', [0.217, 0.13], [0, 0.645, 0], { sides: 11 });
  both(side => {
    kit.box('cyan', [0.07, 0.055, 0.03], [side * 0.075, 0.683, 0.205], { glow: 1 });
    kit.post(suit, [0.06, 0.06], [side * 0.2, 0.71, 0], { lean: side * -TURN, sides: 7 });
  });
  kit.bar('chrome', [0, 0.93, 0], [0, 1.06, 0], 0.03);
  kit.ball('pink', 0.05, [0, 1.09, 0], { detail: 0, glow: 1 });
}
