// Upside Down: a small town in the autumn of 1983, and the same town gone wrong.
// The drawing never changes. By day, creeper and a few cracks have got hold of the empty lots.
// When night falls the creeper is black and something glows down in the cracks, and whoever is
// at work keeps the lights on.
// Only the sides that face the viewer (+x and +z) get doors and windows.
import { blown, crate, drawPlanLines as draft, gabled, GLOW, patch, solid } from '/js/townlet-draft.js';

const TURN = Math.PI / 2;
const FRONT = Math.PI / 4;
const TAU = Math.PI * 2;
/** The road lies this far below the lots. */
const ROAD = -0.82;

/** A spot this many radians around, and this far out. */
const spot = (angle, far, y = 0) => [Math.cos(angle) * far, y, Math.sin(angle) * far];
/** Part of the way from one point to another. */
const between = (from, to, share) => from.map((v, i) => v + (to[i] - v) * share);

// ── What the town is made of ─────────────────────────────────────────────────────────────────────

/** Single-sided detail, drawn flat on the ground unless tilted towards the camera. */
function paint(kit, color, points, at, look) {
  kit.mesh(color, { attributes: {
    position: { count: points.length, getX: i => points[i][0], getY: () => 0, getZ: i => points[i][1] },
    normal: { getX: () => 0, getY: () => 1, getZ: () => 0 },
  } }, at, look);
}
const quad = (a, b, c, d) => [a, b, c, a, c, d];

// Linked islands share plot coordinates and random seeds, but each painted island has its own
// bank of colours. Keep the bank size (133 slots) coprime to three so neighbours get different
// districts. The same probe gives us the turn that faces a landmark towards the camera.
function island(kit) {
  kit.box('panel', [1, 1, 1]);
  const { color, matrix } = kit.drawing.pieces.pop();
  return { district: color % 3, front: FRONT + Math.atan2(matrix[2], matrix[0]) };
}

/** A wire that sags from one hook to the next. `bulb` draws what hangs from it at each point. */
function wire(kit, from, to, count, sag, bulb) {
  let last = from;
  for (let i = 1; i <= count + 1; i++) {
    const at = between(from, to, i / (count + 1));
    at[1] -= Math.sin((i / (count + 1)) * Math.PI) * sag;
    kit.bar('wire', last, at, 0.032);
    if (i <= count) bulb(at, i);
    last = at;
  }
}

/** The string of lights. Each bulb has the next of the four colours. */
function lights(kit, from, to, count, { sag = 0.16, size = 0.075, on = true } = {}) {
  wire(kit, from, to, count, sag, ([x, y, z], i) => {
    kit.ball(`bulb.${i % 4}`, [size, size * 1.3, size], [x, y - size * 1.2, z], { detail: 0, lit: on && `bulb.${i % 4}` });
  });
}

/** Something bare that reaches along these points, and gets thinner. */
function tendril(kit, points, thick) {
  points.slice(1).forEach((to, i) => kit.bar('tendril', points[i], to, thick * (1 - (i / points.length) * 0.5), { sides: 5 }));
}

/** What climbs up a wall along these points: red creeper by day, black rot by night. */
function creeper(kit, points, size = 0.2) {
  points.slice(1).forEach((to, i) => {
    kit.bar('vine', points[i], to, size * 0.4);
    for (const share of [0.25, 0.7]) {
      const big = size * (share < 0.5 ? 1 : 0.72);
      kit.ball('vine', [big, big * 0.8, big], between(points[i], to, share), { detail: 0, shade: share < 0.5 ? 0.88 : 1.12 });
    }
  });
}

// ── Who lives here ───────────────────────────────────────────────────────────────────────────────

/** One of the kids. They face +z and are about 1 tall. `right` and `left` are where their hands are. */
function kid(kit, { clothes = 'crew', style = 'cap', skin = 'skin', pack = false, right = [-0.25, 0.3, 0.08], left = [0.25, 0.3, 0.08] }) {
  for (const side of [-1, 1]) {
    kit.box('denim', [0.13, 0.26, 0.15], [side * 0.085, 0, 0]);
    kit.box('trim', [0.14, 0.07, 0.22], [side * 0.085, 0, 0.03]);
    kit.box('brow', [0.045, 0.06, 0.03], [side * 0.075, 0.71, 0.185]);
  }
  [right, left].forEach((hand, i) => {
    kit.bar(clothes, [i * 0.34 - 0.17, 0.53, 0], hand, 0.1);
    kit.ball(skin, 0.06, hand, { detail: 0 });
  });
  kit.post(clothes, [0.21, 0.34, 0.15], [0, 0.23, 0], { sides: 7 });
  kit.ball(skin, [0.21, 0.2, 0.2], [0, 0.74, 0]);
  if (style === 'cap') {
    for (const [x, z] of [[-0.18, -0.02], [0.18, -0.02], [-0.1, -0.16], [0.1, -0.16]]) kit.ball('hair.0', 0.09, [x, 0.7, z], { detail: 0 });
    kit.dome('cap', [0.22, 0.2], [0, 0.79, -0.01], { sides: 8, detail: 2 });
    kit.box('trim', [0.25, 0.18, 0.08], [0, 0.8, 0.13], { tilt: -0.2 });
    kit.box('red', [0.14, 0.09, 0.09], [0, 0.85, 0.135], { tilt: -0.2 });
    kit.box('cap', [0.28, 0.04, 0.15], [0, 0.8, 0.23], { tilt: 0.06, shade: 1.15 });
  } else if (style === 'curls') {
    for (let i = 0; i < 7; i++) {
      const brow = i > 0 && i < 3;
      kit.ball('hair.1', 0.115, spot(i * (TAU / 7) + 0.2, brow ? 0.13 : 0.16, brow ? 0.9 : 0.87), { detail: 0 });
    }
    kit.ball('hair.1', 0.15, [0, 0.95, 0], { detail: 0 });
  } else {
    kit.dome('hair.2', [0.235, 0.23], [0, 0.76, -0.02], { sides: 8, detail: 2 });
    for (const side of [-1, 1]) kit.box('hair.2', [0.06, 0.24, 0.24], [side * 0.2, 0.6, -0.04]);
    kit.box('hair.2', [0.4, 0.26, 0.08], [0, 0.58, -0.17]);
  }
  if (pack) kit.box('pack', [0.28, 0.3, 0.14], [0, 0.28, -0.2], { round: 0.03 });
}

/** A walkie-talkie with its aerial out. */
function walkie(kit, [x, y, z]) {
  kit.box('walkie', [0.1, 0.18, 0.08], [x, y, z]);
  kit.bar('metal', [x + 0.03, y + 0.17, z], [x + 0.05, y + 0.44, z], 0.032);
}

/** A torch, held at this point, that shines along +z. */
function torch(kit, [x, y, z]) {
  kit.post('walkie', [0.05, 0.23, 0.08], [x, y, z], { tilt: TURN, sides: 7 });
  kit.ball('light', 0.075, [x, y, z + 0.24], { detail: 0, glow: 1 });
}

/** The monster from the other side: thin and bent, with a flower of teeth for a face. It faces +z and is about 2 tall. `bloom` puts the flower in its place, so that it can move. */
function monster(kit, bloom = (at, draw) => kit.group(at, draw)) {
  for (const side of [-1, 1]) {
    kit.bar('hide', [side * 0.14, 0.95, -0.05], [side * 0.3, 0.52, 0.16], 0.16, { sides: 6 });
    kit.bar('hide', [side * 0.3, 0.54, 0.16], [side * 0.24, 0.02, -0.06], 0.12, { sides: 6 });
    kit.box('hide', [0.14, 0.07, 0.32], [side * 0.24, 0, 0.06]);
    // Arms that are too long, and what they end in.
    kit.bar('hide', [side * 0.24, 1.5, 0.06], [side * 0.6, 1.12, 0.14], 0.14, { sides: 6 });
    kit.bar('hide', [side * 0.6, 1.14, 0.14], [side * 0.52, 0.74, 0.56], 0.1, { sides: 6 });
    for (const finger of [-0.08, 0, 0.08]) kit.bar('ivory', [side * 0.52 + finger, 0.76, 0.56], [side * 0.52 + finger * 1.9, 0.52, 0.72], 0.045);
  }
  kit.post('hide', [0.15, 0.4, 0.2], [0, 0.86, -0.05], { sides: 7, tilt: 0.1 });
  kit.post('hide', [0.22, 0.42, 0.26], [0, 1.2, -0.01], { sides: 7, tilt: 0.16, shade: 1.06 });
  for (let i = 0; i < 3; i++) kit.box('hide', [0.44, 0.035, 0.36], [0, 1.2 + i * 0.12, 0.03], { shade: 0.74 });
  kit.bar('hide', [0, 1.56, 0.06], [0, 1.8, 0.2], 0.2, { sides: 6 });
  kit.ball('hide', [0.19, 0.19, 0.2], [0, 1.92, 0.18]);
  bloom({ at: [0, 1.92, 0.3] }, face => {
    face.post('gate', [0.17, 0.05], [0, 0, 0.02], { tilt: TURN, sides: 10, glow: 0.5 });
    face.post('brow', [0.1, 0.06], [0, 0, 0.03], { tilt: TURN, sides: 8 });
    for (let i = 0; i < 5; i++) {
      const angle = TURN + (i * TAU) / 5;
      face.group({ at: [Math.cos(angle) * 0.13, Math.sin(angle) * 0.13, 0], lean: angle - TURN, tilt: 0.3, scale: 1.2 }, () => {
        face.ball('hide', [0.2, 0.34, 0.05], [0, 0.28, -0.03]);
        face.ball('flesh', [0.165, 0.3, 0.05], [0, 0.27, 0.015]);
        for (const [x, y] of [[-0.1, 0.16], [0.1, 0.16], [-0.1, 0.34], [0.1, 0.34], [0, 0.47]]) face.cone('ivory', [0.026, 0.1], [x, y, 0.045], { sides: 4, tilt: TURN });
      });
    }
  });
}

// ── What they get about in ───────────────────────────────────────────────────────────────────────

/** A wheel that rolls along z. */
function wheel(kit, [x, y, z], radius) {
  kit.post('tyre', [radius, 0.16], [x + 0.08, y, z], { lean: TURN, sides: 10 });
  kit.post('metal', [radius * 0.5, 0.19], [x + 0.095, y, z], { lean: TURN, sides: 8, shade: 1.2 });
}

/** A bike with a long saddle. It faces +z. */
function bike(kit, color) {
  const [rear, pedals, seat, head, front] = [[0, 0.22, -0.4], [0, 0.22, 0], [0, 0.5, -0.12], [0, 0.56, 0.3], [0, 0.22, 0.42]];
  for (const hub of [rear, front]) kit.ring('tyre', [0.19, 0.06], hub, { lean: TURN, sides: 10 });
  for (const [from, to] of [[rear, pedals], [rear, seat], [pedals, seat], [pedals, head], [seat, head], [head, front]]) kit.bar(color, from, to, 0.06);
  kit.box('tyre', [0.13, 0.06, 0.38], [0, 0.51, -0.2]);
  kit.bar('metal', head, [0, 0.7, 0.24], 0.045);
  kit.bar('metal', [-0.2, 0.7, 0.24], [0.2, 0.7, 0.24], 0.05);
}

/** A truck without its load. It faces +z. */
function truck(kit, color, length) {
  const front = length / 2;
  kit.box('tyre', [0.78, 0.2, length - 0.1], [0, 0.22, 0]);
  kit.box(color, [1, 0.42, 1.12], [0, 0.28, front - 0.6], { round: 0.05 });
  kit.box(color, [0.94, 0.42, 0.62], [0, 0.68, front - 0.84], { round: 0.05, shade: 1.06 });
  kit.box('glass', [0.78, 0.28, 0.06], [0, 0.74, front - 0.53]);
  kit.box('metal', [0.98, 0.1, 0.08], [0, 0.26, front - 0.02]);
  for (const side of [-1, 1]) {
    kit.box('glass', [0.05, 0.26, 0.4], [side * 0.46, 0.75, front - 0.84]);
    kit.ball('light', 0.08, [side * 0.34, 0.5, front - 0.02], { detail: 0, lit: true });
    for (const z of [front - 0.55, 0.5 - front]) wheel(kit, [side * 0.43, 0.21, z], 0.21);
  }
}

/** The school bus. It faces +z. */
function bus(kit, lit) {
  kit.box('bus', [1.1, 0.86, 2.7], [0, 0.24, -0.2], { round: 0.1 });
  kit.box('bus', [1, 0.48, 0.62], [0, 0.24, 1.36], { round: 0.08 });
  kit.box('tyre', [1.13, 0.06, 2.66], [0, 0.5, -0.2]);
  for (let i = 0; i < 5; i++) kit.box('glass', [1.13, 0.27, 0.36], [0, 0.68, -1.22 + i * 0.48], { lit });
  kit.box('glass', [0.86, 0.3, 0.06], [0, 0.68, 1.15], { lit });
  for (const side of [-1, 1]) {
    for (const z of [1.2, -0.95]) wheel(kit, [side * 0.5, 0.21, z], 0.21);
    kit.ball('light', 0.09, [side * 0.34, 0.46, 1.68], { detail: 0, lit });
    kit.ball('red', 0.07, [side * 0.36, 1.12, 1.1], { detail: 0, lit: lit && 'bulb.0' });
  }
}

// ── What grows and stands about ──────────────────────────────────────────────────────────────────

/** A skirt of leaf litter, with a few bright leaves still on top. */
function litter(kit, size) {
  const edge = [0.65, 0.47, 0.73, 0.62, 0.52, 0.77, 0.58, 0.46, 0.61, 0.43].map((radius, i) => {
    const [x, , z] = spot(i * TAU / 10, size * radius);
    return [x, z];
  });
  paint(kit, 'leaf', edge.flatMap((p, i) => [[0, 0], edge[(i + 1) % edge.length], p]), [0, 0.033, 0], { shade: 0.56 });
  for (let i = 0; i < 3; i++) {
    paint(kit, `flower.${i}`, quad([-0.18, 0], [0, 0.12], [0.16, 0], [0.03, -0.12]), spot(i * 2.4 + 0.6, size * 0.62, 0.038), { turn: i });
  }
}

/** A maple in its autumn colours. */
function maple(kit, size) {
  kit.group({ at: [0, 0.001, 0], scale: size, sway: 0.016 }, () => {
    kit.post('trunk', [0.15, 1.65, 0.07], [0, 0, 0], { sides: 5 });
    // Rust underneath, sun on the upper boughs. Leave a notch between the two sides.
    const [lower, crown] = kit.pick([['leaf.1', 'leaf.0'], ['leaf.3', 'leaf.2'], ['leaf', 'leaf']]);
    for (const [i, angle] of [0.3, 2.5, 4.4].entries()) {
      const tip = spot(angle, 0.6, 1.35 + i * 0.19);
      kit.bar('trunk', [0, 0.72 + i * 0.13, 0], tip, 0.09);
      kit.ball(lower, [0.62, 0.44, 0.58], tip, { detail: 0, shade: 0.8 + i * 0.14, turn: angle });
      kit.ball(i ? crown : lower, [0.43, 0.32, 0.45], spot(angle + 0.32, 0.57, tip[1] + 0.31), { detail: 0, shade: 1.08 });
    }
    kit.ball(lower, [0.81, 0.73, 0.74], [0, 1.95, 0], { detail: 0, shade: 1.16 });
    kit.ball(crown, [0.68, 0.47, 0.54], [-0.18, 2.4, 0.03], { detail: 0, shade: 1.24, lean: 0.23 });
  });
  litter(kit, size);
}

/** A tree that has lost all of its leaves. They lie around it. */
function bare(kit, size) {
  kit.group({ at: [0, 0.001, 0], scale: size, sway: 0.012 }, () => {
    kit.spun('trunk', [[0.24, 0], [0.13, 0.22], [0.1, 1.2], [0.03, 2.35]], [0, 0, 0], { sides: 5 });
    for (let i = 0; i < 4; i++) {
      const [angle, y] = [i * 2.4 + 0.4, 0.76 + i * 0.36];
      const long = 1.02 - i * 0.15;
      const fork = spot(angle, long * 0.58, y + kit.random(0.24, 0.5));
      kit.bar('trunk', [0, y, 0], fork, 0.11 - i * 0.012);
      kit.bar('trunk', fork, spot(angle + 0.24, long, fork[1] + 0.14), 0.058);
      kit.bar('trunk', fork, spot(angle - 0.45, long * 0.7, fork[1] + 0.47), 0.05);
    }
  });
  litter(kit, size);
}

/** The oldest tree in town, with the gate in its trunk. It faces +z. */
function gateTree(kit, district) {
  const [lower, crown] = [['leaf.1', 'leaf.0'], ['leaf.0', 'leaf.2'], ['pine', 'leaf.2']][district];
  kit.spun('trunk', [[1.35, 0], [1.02, 0.25], [0.88, 0.8], [0.8, 2.1], [0.6, 3], [0.42, 3.7], [0.1, 4.3]], [0, 0, 0], { sides: 9 });
  for (const angle of [0.1, 0.75, 2.4, 3.1]) kit.bar('trunk', spot(angle, 0.8, 0.45), spot(angle, 1.75, -0.06), 0.34, { sides: 5, shade: 0.92 });
  for (const [i, [angle, y, far, up]] of [[0.1, 2.6, 2.35, 1.42], [2.98, 2.6, 2.52, 1.12], [3.9, 3, 1.9, 1.85], [5.5, 3.1, 1.8, 1.32], [1.6, 3.3, 0.8, 1.5]].entries()) {
    const [elbow, tip, twig] = [spot(angle, far * 0.55, y + up * 0.3), spot(angle + 0.2, far, y + up), spot(angle - 0.45, far * 0.95, y + up * 0.7)];
    kit.bar('trunk', [0, y - 0.15, 0], elbow, 0.46, { sides: 5 });
    kit.bar('trunk', elbow, tip, 0.25, { sides: 5 });
    kit.bar('trunk', elbow, twig, 0.12);
    // A ragged canopy. Black runners hang from the low branches.
    kit.ball(lower, [1.08, 0.52, 0.87], tip, { detail: 0, shade: 0.84 + i * 0.09, turn: angle });
    kit.ball(crown, [0.79, 0.48, 0.75], [tip[0] * 0.76, tip[1] + 0.39, tip[2]], { detail: 0, shade: 1.12 });
    kit.ball(lower, [0.73, 0.41, 0.62], twig, { detail: 0, shade: 0.78 });
    if (i < 2) {
      const [x, y, z] = tip;
      const out = Math.sign(x);
      kit.ball('leaf.3', [0.63, 0.37, 0.54], [x * 0.57, y - 0.04, z], { detail: 0, shade: 0.92 });
      kit.ball(crown, [0.45, 0.31, 0.42], [x + out * 0.63, y + 0.25, z], { detail: 0 });
      tendril(kit, [tip, [x + out * 0.52, y - 0.34, z], [x + out * 0.68, y - 0.96, z], [x + out * 0.46, y - 1.32, z]], 0.13);
      tendril(kit, [elbow, [x * 0.8, y - 0.68, z], [x, y - 0.95, z], [x * 0.96, y - 1.53, z]], 0.1);
    }
  }
  kit.ball(crown, [1.45, 0.73, 1.14], [-0.18, 5.18, -0.28]);
  kit.ball('leaf.2', [0.91, 0.48, 0.79], [-0.58, 5.63, -0.24], { detail: 0, shade: 1.12 });
  // The wound in its trunk: the lips, what burns behind them, and the sinews across.
  const bend = y => 0.09 * Math.sin(y * 4);
  const lens = (wide, tall) => Array.from({ length: 20 }, (_, i) => {
    const across = Math.cos((i / 20) * TAU);
    const y = Math.sin((i / 20) * TAU) * tall;
    return [across * Math.sqrt(Math.abs(across)) * wide + bend(y), y];
  });
  kit.slab('flesh', lens(0.74, 1.2), 0.2, [0, 1.42, 0.76], { tilt: TURN - 0.05 });
  kit.slab('gate', lens(0.55, 1), 0.06, [0, 1.42, 0.95], { tilt: TURN - 0.05, glow: 0.85 });
  kit.slab('heat', lens(0.14, 0.82), 0.04, [0, 1.42, 1], { tilt: TURN - 0.05, glow: 1 });
  for (const [left, right] of [[2.05, 1.86], [1.62, 1.8], [1.4, 1.2], [0.98, 1.12]]) {
    const lip = (y, side) => [bend(y - 1.42) + side * 0.6 * (1 - (y - 1.42) ** 2) ** 0.75, y, 1.05];
    kit.bar('flesh', lip(left, -1), lip(right, 1), 0.055);
  }
  tendril(kit, [[-0.6, 1.9, 0.8], [-0.82, 2.6, 0.5], [-0.5, 3.2, 0.45], [-0.7, 3.8, 0.2]], 0.17);
  tendril(kit, [[0.6, 1.8, 0.8], [0.86, 2.3, 0.35], [0.66, 3, 0.35], [0.2, 3.5, 0.42]], 0.16);
}

// The moon is just off centre, leaving a hot crescent at the lower left.
function eclipse(kit) {
  kit.group({ at: [0, 6.25, -3.42], tilt: -0.58 }, () => {
    kit.post('corona', [2.28, 0.1], [0, 0, 0], { sides: 48, tilt: TURN, glow: 0.95 });
    kit.post('heat', [2.11, 0.06], [0, 0, 0.1], { sides: 48, tilt: TURN, glow: 1 });
    kit.post('eclipse', [1.95, 0.09], [0.07, 0.08, 0.17], { sides: 48, tilt: TURN });
    kit.light('corona', 4, [0, 0, -0.16], { strength: 0.4, day: 0.12 });
    // Uneven tongues of fire behind the disc.
    const rays = [];
    for (let i = 0; i < 44; i++) {
      const a = TAU * i / 44;
      const point = (offset, radius) => [Math.cos(a + offset) * radius, Math.sin(a + offset) * radius];
      rays.push(point(-0.12, 2.1), point(0.08, 2.14), point(-0.11, kit.random(2.2, 2.84)));
    }
    paint(kit, 'gate', rays, [0, 0, -0.03], { tilt: TURN, glow: 0.8 });
    // A flock of bats breaks the edge of the sun.
    for (const [x, y, size, lean] of [[-2.55, 0.35, 0.52, 0.18], [-2.14, 0.9, 0.33, -0.16], [-1.6, 1.15, 0.62, -0.38], [1.65, -0.2, 0.4, 0.3], [2.4, 0.32, 0.64, -0.22]]) {
      kit.group({ at: [x, y, 0.36], scale: size, lean }, () => {
        for (const s of [-1, 1]) {
          kit.bar('eclipse', [0, 0, 0], [s * 0.45, 0.46, 0], 0.16);
          kit.bar('eclipse', [s * 0.45, 0.46, 0], [s * 0.98, 0.35, 0], 0.1);
        }
      });
    }
  });
}

/** The station clock broke free of its tower, scattering its hour marks. */
function clock(kit) {
  kit.group({ at: [0, 6.3, -3.15], tilt: -0.55, lean: -0.17 }, () => {
    kit.post('beam', [2.24, 0.34], [0, 0, -0.33], { sides: 32, tilt: TURN });
    kit.post('dusk', [2.04, 0.04], [0, 0, 0.02], { sides: 32, tilt: TURN });
    kit.ring('brass', [2.2, 0.23], [0, 0, 0.08], { sides: 32, tilt: TURN, lit: 'brass' });
    kit.ring('brass', [1.32, 0.06], [0, 0, 0.09], { sides: 28, tilt: TURN, lit: 'brass' });
    for (let i = 0; i < 12; i++) {
      kit.group({ lean: i * TAU / 12 }, () => {
        const slipped = i === 8 || i === 9;
        kit.box('brass', [i % 3 ? 0.11 : 0.22, 0.46, 0.12], [0, slipped ? 2.55 : 1.46, 0.1], { lit: 'heat', lean: slipped ? 0.45 : 0 });
        kit.box('wood', [0.35, 0.32, 0.3], [0, 2.14, -0.19], { shade: 1.3 });
      });
    }
    for (const end of [[-0.92, 0.68, 0.22], [0.42, 1.6, 0.22]]) kit.bar('brass', [0, 0, 0.22], end, 0.17, { lit: 'heat' });
    kit.ball('brass', 0.25, [0, 0, 0.23], { glow: 0.9 });
    kit.light('violet', 4, [0, 0, -0.4], { strength: 0.45, day: 0.12 });
  });
}

/** A piece of the next street, lifted into the sky whole. The roof points down. */
function skyHouse(kit) {
  kit.group({ at: [0, 8.1, -3.5], turn: -0.26, tilt: -0.7, lean: Math.PI - 0.16, scale: 1.42 }, () => {
    kit.post('soil', [1.04, 0.86, 1.96], [0, -1.12, 0], { sides: 8 });
    kit.post('pine', [2, 0.25], [0, -0.26, 0], { sides: 8 });
    floor(kit, [0, 0, 0], [2.6, 1.7], 'ice', { door: true, tall: 1.4 });
    kit.gable('wall', [1.7, 1.32, 2.6], [0, 1.4, 0], { turn: TURN });
    for (const side of [-1, 1]) {
      kit.bar('ice', [side * 1.57, 1.24, 0.92], [0, 2.82, 0.92], 0.14, { lit: 'ice' });
      kit.box('roof.1', [2.2, 0.12, 2], [side * 0.78, 2, 0], { lean: -side * FRONT });
    }
    kit.post('ice', [0.24, 0.1], [0, 1.96, 0.84], { sides: 10, tilt: TURN, lit: 'ice' });
    kit.box('brick', [0.43, 1.55, 0.43], [-0.76, 1.62, -0.42]);
    for (const x of [-1.36, -0.5, 0.8, 1.44]) {
      tendril(kit, [[x, -0.16, 0.62], [x * 1.24, -0.81, 0.42], [x * 1.37, -1.35, 0.7]], 0.12);
    }
    kit.light('ice', 4.6, [0, 0.6, 0.65], { strength: 0.55, day: 0.12 });
  });
}

// Shards of the hillside hang between the roots and the tear in the sky.
function breach(kit, district, done) {
  const light = ['corona', 'violet', 'ice'][district];
  [eclipse, clock, skyHouse][district](kit);
  for (const side of [-1, 1]) {
    const spine = [[2.1, 0, -1.85], [3.34, 1.28, -1.8], [3.03, 2.12, -2.3], [3.78, 3.65, -2.42], [3.35, 4.05, -2.68], [3.52, 4.9, -2.94], [2, 5.91, -3.22]];
    const bolt = spine.map(([x, y, z]) => [side * (x + kit.random(-0.28, 0.28)), y + kit.random(-0.3, 0.3), z]);
    bolt.slice(1).forEach((to, i) => kit.bar(light, bolt[i], to, 0.058, { lit: light }));
    for (let i = 0; i < 8; i++) {
      const [x, y, z] = bolt[i % 6];
      const r = kit.random(0.2, 0.45) * (i > 3 ? 0.66 : 1);
      kit.ball('basalt', [r, r * 1.6, r], [x + kit.random(-0.48, 0.48), y + 0.3, z + 0.25], { detail: 0, lean: side * -0.56, turn: i });
    }
    for (let i = 0; i < 7 + Math.min(12, done); i++) {
      kit.ball(light, kit.random(0.03, 0.08), [side * kit.random(2.1, 4.2), kit.random(1.4, 6.9), kit.random(-3.2, -1.8)], { detail: 0, lit: light });
    }
  }
}

/** A pumpkin of a few round ribs, without a face. */
function pumpkin(kit, size, at = [0, 0, 0]) {
  kit.group({ at, scale: size }, () => {
    for (let i = 0; i < 5; i++) kit.ball('pumpkin', [0.24, 0.3, 0.24], spot(i * (TAU / 5) + 0.3, 0.16, 0.27), { detail: 0, shade: 0.94 + (i % 2) * 0.1 });
    kit.bar('stem', [0, 0.5, 0], [0.06, 0.7, 0.03], 0.09);
  });
}

/** A pumpkin with a face, which is only a hole by day. It looks up at whoever looks down on it. */
function carved(kit, size, index, at) {
  kit.group({ at, scale: size, tilt: -0.38 }, () => {
    pumpkin(kit, 1);
    const hole = { lit: 'flame' };
    for (const side of [-1, 1]) {
      if (index % 3 === 1) kit.box('brow', [0.11, 0.09, 0.05], [side * 0.13, 0.32, 0.36], { lean: side * 0.4, ...hole });
      else kit.gable('brow', [0.05, 0.13, 0.14], [side * 0.13, 0.31, 0.36], { turn: TURN, ...hole });
    }
    for (let i = -2; i <= 2; i++) {
      const tall = index % 2 ? 0.07 : i % 2 ? 0.1 : 0.05;
      kit.box('brow', [0.085, tall, 0.05], [i * 0.078, 0.13 + Math.abs(i) * (index % 3 === 2 ? -0.015 : 0.025), 0.385 - Math.abs(i) * 0.02], hole);
    }
  });
}

function pole(kit) {
  kit.post('beam', [0.09, 3.3, 0.07], [0, 0, 0], { sides: 6 });
  kit.box('beam', [1.15, 0.09, 0.09], [0, 2.85, 0], { turn: FRONT });
  kit.box('beam', [0.8, 0.07, 0.07], [0, 2.5, 0], { turn: FRONT });
  for (const side of [-0.5, -0.24, 0.24, 0.5]) kit.post('stone', [0.05, 0.13], [side * 0.72, 2.94, side * -0.72], { sides: 5 });
  // A few of the old sodium lamps still work.
  if (kit.chance(0.55)) {
    kit.bar('metal', [0, 1.94, 0], [0.52, 2.38, 0], 0.08);
    kit.bar('metal', [0, 2.38, 0], [0.82, 2.38, 0], 0.09);
    kit.post('metal', [0.23, 0.14, 0.12], [0.81, 2.23, 0], { sides: 7 });
    kit.ball('ivory', [0.2, 0.23, 0.2], [0.81, 2.11, 0], { detail: 0, lit: 'sodium' });
    kit.light('sodium', 2.65, [0.81, 2.11, 0], { strength: 0.38, day: 0 });
  }
}

function pine(kit, size, at = [0, 0, 0]) {
  kit.group({ at, scale: size, sway: 0.012 }, () => {
    kit.post('trunk', [0.16, 1, 0.1], [0, 0, 0], { sides: 5 });
    for (let i = 0; i < 4; i++) {
      kit.cone('pine', [1.04 - 0.16 * i, 1.76], [0, 0.48 + i * 0.59, 0], { sides: 7, turn: i * 0.4, shade: 0.79 + i * 0.23 });
    }
  });
}

const small = [
  kit => maple(kit, kit.random(0.93, 1.38)),
  kit => maple(kit, kit.random(0.75, 1.08)),
  kit => bare(kit, kit.random(0.8, 1.24)),
  kit => pine(kit, kit.random(0.76, 1.23)),
  kit => {
    pine(kit, 0.82, [-0.32, 0, 0.18]);
    pine(kit, 0.56, [0.48, 0, -0.25]);
  },
  kit => {
    // A cluster of strange mushrooms growing out of the shale.
    kit.ball('rock', [0.72, 0.52, 0.68], [-0.16, 0, -0.15], { detail: 0 });
    for (let i = 0; i < 3; i++) {
      const h = 0.26 + i * 0.15;
      const at = spot(i * 2.32, 0.62);
      kit.post('ivory', [0.07, h], at, { sides: 4 });
      kit.cone('vine', [h * 0.66, h * 0.5], [at[0], h, at[2]], { sides: 6, lit: 'neon' });
    }
  },
  pole,
  kit => {
    pumpkin(kit, 0.9);
    pumpkin(kit, 0.66, [0.42, 0, 0.26]);
    pumpkin(kit, 0.5, [-0.12, 0, 0.44]);
  },
];

// ── The streets and what is built along them ─────────────────────────────────────────────────────

/** A window with a cross in it. */
function sash(kit, at, turn, lit, [w, h] = [0.36, 0.5]) {
  kit.group({ at, turn }, () => {
    kit.box('trim', [w + 0.13, h + 0.13, 0.05], [0, -0.065, 0]);
    kit.window([w, h], [0, 0, 0.012], { lit });
    kit.box('trim', [w, 0.04, 0.03], [0, h * 0.5, 0.045]);
  });
}

function doorway(kit, at, turn, lit) {
  kit.group({ at, turn }, () => {
    kit.box('trim', [0.6, 0.92, 0.06]);
    kit.box('door', [0.44, 0.82, 0.1]);
    kit.box('glass', [0.26, 0.24, 0.12], [0, 0.48, 0], { lit });
  });
}

/** A roof with two slopes that lies over its gable. The ridge runs along x. */
function pitched(kit, at, [long, wide], height, { over = 0.2 } = {}) {
  kit.group({ at }, () => {
    const steep = Math.atan2(height, wide / 2);
    const slope = Math.hypot(height, wide / 2) + over;
    kit.gable('wall', [long, height, wide]);
    for (const side of [1, -1]) {
      kit.box('roof', [long + over * 2, 0.11, slope], [0, height - Math.sin(steep) * slope * 0.5, side * Math.cos(steep) * slope * 0.5], { tilt: side * steep, shade: side > 0 ? 1.05 : 0.95 });
    }
    kit.box('roof', [long + over * 2 + 0.04, 0.1, 0.2], [0, height + 0.05, 0], { shade: 0.8 });
  });
}

/** One floor of a wooden house, with its boards and its windows. */
function floor(kit, [x, y, z], [w, d], lit, { tall = 1.1, door = false } = {}) {
  kit.box('wall', [w, tall, d], [x, y, z]);
  for (let line = 1; line < 4; line++) kit.box('wall', [w + 0.03, 0.03, d + 0.03], [x, y + (tall * line) / 4, z], { shade: 0.86 });
  for (const [sx, sz] of [[-1, 1], [1, 1], [1, -1]]) kit.box('trim', [0.1, tall, 0.1], [x + (sx * w) / 2, y, z + (sz * d) / 2]);
  const across = w > 2 ? [-0.8, 0, 0.8] : [-0.3, 0.3];
  across.forEach((along, i) => (door && i === 1 ? doorway(kit, [x + along, y, z + d / 2], 0, lit) : sash(kit, [x + along, y + tall * 0.34, z + d / 2], 0, lit)));
  for (const along of d > 1.6 ? [-0.45, 0.45] : [0]) sash(kit, [x + w / 2, y + tall * 0.34, z + along], TURN, lit);
}

/** A flat roof behind its low wall. */
function flat(kit, [x, y, z], [w, d], color = 'brick') {
  kit.box('tar', [w, 0.05, d], [x, y, z]);
  for (const side of [-1, 1]) {
    kit.box(color, [w + 0.1, 0.24, 0.1], [x, y, z + (side * d) / 2], { shade: 0.96 });
    kit.box(color, [0.1, 0.24, d + 0.1], [x + (side * w) / 2, y, z], { shade: 0.96 });
  }
  kit.box('stone', [w + 0.2, 0.06, 0.18], [x, y + 0.22, z + d / 2]);
  kit.box('stone', [0.18, 0.06, d + 0.2], [x + w / 2, y + 0.22, z]);
}

/** Charred banks, a red seam and a hairline of fire. Only a failed run burns in daylight. */
function rift(kit, points, wide, state = 'wild') {
  const failed = state === 'failed';
  const path = points.map(([x, z], i) => {
    const [[fromX, fromZ], [toX, toZ]] = [points[i - 1] ?? points[i], points[i + 1] ?? points[i]];
    const length = Math.hypot(toX - fromX, toZ - fromZ);
    const dx = (toX - fromX) / length, dz = (toZ - fromZ) / length;
    const half = (0.02 + Math.sin((i / (points.length - 1)) * Math.PI)) * (i % 2 ? 0.38 : 0.58);
    return { half, offset: (across, along = 0) => [x + along * dx - across * dz, z + along * dz + across * dx] };
  });
  const seam = failed ? { glow: 0.95 } : { lit: state === 'wild' && 'seep' };
  const layers = [['rot', wide + 0.12], [failed ? 'gate' : 'crack', wide * 0.72, seam]];
  if (failed || state === 'wild') layers.push([failed ? 'heat' : 'tendril', wide * 0.2, failed ? { glow: 0.85 } : { lit: 'coal' }]);
  for (const [i, [color, width, look]] of layers.entries()) {
    const banks = path.map(({ half, offset }) => [offset(half * width), offset(-half * width)]);
    const faces = banks.slice(1).flatMap(([left, right], j) => quad(banks[j][0], left, right, banks[j][1]));
    if (points.length >= 5) {
      const { offset } = path[Math.floor(path.length / 2)];
      const bend = offset(0.53, 0.23), edge = offset(0.53, 0.23 + width * 0.2);
      faces.push(...quad(offset(0, -width * 0.25), bend, edge, offset(0, width * 0.25)), bend, offset(0.96, 0.08), edge);
    }
    paint(kit, color, faces, [0, 0.042 + i * 0.006, 0], look);
  }
}

/** What stands on empty land where there is room for more than a tree. */
const large = [
  // A flooded quarry. The last boat is still tied to the jetty.
  kit => {
    const shore = [[-2.2, 0.12], [-1.76, 1.19], [-0.35, 1.85], [1.35, 1.53], [2.12, 0.48], [1.76, -1], [0.19, -1.73], [-1.4, -1.42]];
    kit.slab('sand', shore, 0.085);
    kit.slab('pond', shore.map(([x, z]) => [0.92 * x, 0.88 * z]), 0.1);
    for (const [i, [x, z]] of shore.entries()) {
      if (i === 2 || i === 3) continue;
      const h = 0.22 + kit.random(0, z < 0 ? 1.36 : 0.33);
      kit.ball('rock', [0.86, h, 0.66], [x, 0, z], { detail: 0, shade: 0.84 + i * 0.06 });
    }
    pine(kit, 0.98, [-1.25, 0.6, -1.36]);
    pine(kit, 0.62, [0.82, 0.4, -1.56]);
    for (let i = 0; i < 6; i++) kit.box('wood', [0.78, 0.14, 0.23], [0.83, 0.13, 0.61 + i * 0.26], { shade: i % 2 ? 0.95 : 1.08 });
    for (const x of [0.45, 1.2]) kit.post('beam', [0.08, 0.54], [x, 0.02, 0.65], { sides: 5 });
    kit.group({ at: [-0.48, 0.11, 0.38], turn: -0.38 }, () => {
      kit.ball('red', [0.84, 0.19, 0.31], [0, 0.04, 0], { detail: 0 });
      kit.box('beam', [0.96, 0.06, 0.32], [0, 0.17, 0]);
      for (const x of [-0.28, 0.28]) kit.box('timber', [0.1, 0.09, 0.44], [x, 0.19, 0]);
    });
    for (const [x, z, w] of [[-0.48, -0.55, 0.8], [0.25, -0.32, 0.46], [-1, 0.94, 0.38], [0.86, 0.28, 0.66]]) {
      paint(kit, 'foam', quad([-w / 2, 0], [0, 0.06], [w / 2, 0], [0, -0.04]), [x, 0.11, z]);
    }
    kit.light('ice', 2.45, [0, 0.36, -0.45], { day: 0, strength: 0.45 });
  },
  // The fire lookout, above the treeline. A warm window on all four sides.
  kit => {
    for (const side of [-1, 1]) {
      for (const z of [-1, 1]) {
        kit.bar('beam', [side, 0, z], [side * 0.62, 3.76, z * 0.62], 0.2);
        kit.bar('wood', [side, 0.34, z], [-side * 0.72, 2.8, z * 0.72], 0.1);
      }
      kit.bar('wood', [side, 0.34, -1], [side * 0.72, 2.8, 0.72], 0.1);
    }
    kit.box('wood', [2.8, 0.24, 2.5], [0, 3.2, 0]);
    kit.box('red', [1.96, 0.48, 1.72], [0, 3.44, 0]);
    kit.box('glass', [1.9, 0.7, 1.65], [0, 3.92, 0], { lit: 'sodium' });
    for (const x of [-0.92, -0.32, 0.32, 0.92]) for (const z of [-0.8, 0.8]) kit.box('trim', [0.09, 0.74, 0.09], [x, 3.91, z]);
    kit.hip('roof.1', [2.62, 0.85, 2.4], [0, 4.6, 0]);
    kit.post('metal', [0.05, 1.58], [-0.74, 5, 0], { sides: 4 });
    kit.flag('red', [0.85, 0.49], [-0.71, 6.02, 0]);
    pine(kit, 0.86, [-1.25, 0, -0.76]);
    pine(kit, 0.55, [1.3, 0, 0.4]);
    kit.light('sodium', 2.3, [0, 4.18, 0.88], { day: 0, strength: 0.3, halo: 1.45 });
  },
  // The fair closed years ago. Every other carriage still lights up.
  kit => {
    kit.post('soil', [2.16, 0.1], [0, 0, 0], { sides: 10 });
    const hub = [0, 2.94, 0];
    for (const z of [-0.44, 0.44]) for (const s of [-1, 1]) kit.bar('red', [s * 1.35, 0, z], [0, 2.94, z], 0.18);
    kit.ring('brass', [2.17, 0.1], hub, { sides: 24, tilt: TURN, lit: 'sodium' });
    kit.ring('red', [1.62, 0.11], hub, { sides: 24, tilt: TURN });
    for (let i = 0; i < 12; i++) {
      const x = 2.17 * Math.cos(i * TAU / 12), y = 2.94 + 2.17 * Math.sin(i * TAU / 12);
      const color = `bulb.${i % 4}`;
      kit.bar('metal', hub, [x, y, 0], 0.066);
      kit.box(color, [0.58, 0.32, 0.52], [x, y - 0.45, 0.04]);
      kit.box('glass', [0.5, 0.25, 0.48], [x, y - 0.14, 0.04], { lit: i % 2 === 0 && color });
      kit.box('trim', [0.64, 0.08, 0.58], [x, y + 0.1, 0.04]);
    }
    kit.post('neon', [0.52, 1.16], [0, 2.94, -0.58], { sides: 10, tilt: TURN });
    kit.post('brass', [0.26, 0.12], [0, 2.94, 0.59], { sides: 8, tilt: TURN, lit: 'brass' });
    kit.light('neon', 3.2, [0, 1.2, 0.58], { strength: 0.52, day: 0 });
  },
  // Nobody at camp. The fire is still burning and they left a bike behind.
  kit => {
    pine(kit, kit.random(0.7, 1.1), [-1.26, 0, -1.06]);
    pine(kit, 0.58, [0.05, 0, -1.2]);
    kit.gable('cloth', [1.68, 1.4, 1.76], [0.98, 0, -0.3], { turn: TURN });
    kit.gable('brow', [0.08, 1, 0.92], [0.98, 0, 0.54], { turn: TURN });
    kit.group({ at: [-1.46, 0.02, 0.25], turn: 0.52, lean: 0.34 }, () => bike(kit, 'red'));
    kit.group({ at: [-0.18, 0, 1] }, () => {
      for (let i = 0; i < 7; i++) kit.ball('rock', 0.18, spot(i * TAU / 7, 0.56, 0.11), { detail: 0 });
      kit.fire([0, 0.12, 0], 0.62);
    });
  },
  // Three films in rotation at the drive-in.
  kit => {
    for (const x of [-1.52, 1.52]) kit.bar('beam', [x, 0, -0.82], [x, 3.6, -0.82], 0.18);
    kit.box('trim', [4.25, 2.46, 0.22], [0, 1.12, -0.79]);
    kit.box('dusk', [3.94, 2.18, 0.08], [0, 1.26, -0.66]);
    const film = kit.pick(['sunset', 'saucer', 'saturn']);
    if (film === 'sunset') {
      kit.post('brass', [0.64, 0.04], [0.45, 2.52, -0.61], { sides: 16, tilt: TURN, lit: 'sodium' });
      for (const [x, h, z] of [[1.08, 1, -0.54], [-0.86, 1.36, -0.49], [0.05, 0.72, -0.43]]) {
        kit.gable('neon', [0.05, h, 1.78], [x, 1.28, z], { turn: TURN, lit: 'neon' });
      }
    } else if (film === 'saucer') {
      kit.gable('ice', [0.05, 1.48, 1.64], [0, 1.28, -0.55], { turn: TURN, lit: 'ice' });
      kit.ball('denim', [0.59, 0.52, 0.07], [0, 2.7, -0.56], { detail: 0 });
      kit.ball('violet', [1.35, 0.26, 0.04], [0, 2.7, -0.46], { detail: 0, lit: 'violet' });
    } else {
      kit.post('ice', [0.81, 0.04], [0, 2.34, -0.61], { sides: 16, tilt: TURN, lit: 'screen' });
      kit.bar('neon', [-1.53, 1.75, -0.52], [1.53, 2.93, -0.52], 0.21, { lit: 'neon' });
      kit.post('brass', [0.21, 0.04], [-1.34, 2.91, -0.61], { sides: 8, tilt: TURN, lit: 'brass' });
    }
    for (const x of [-0.88, 0.88]) {
      kit.box(x < 0 ? 'red' : 'denim', [1.05, 0.46, 1.76], [x, 0.13, 1.1]);
      kit.box('glass', [0.88, 0.36, 0.94], [x, 0.58, 1.22]);
      kit.box('trim', [0.94, 0.08, 0.98], [x, 0.93, 1.22]);
      for (const dx of [-0.34, 0.34]) kit.box('red', [0.21, 0.14, 0.08], [x + dx, 0.3, 1.99], { lit: 'coal' });
    }
    kit.light('violet', 2.9, [0, 1.6, 0.42], { day: 0, strength: 0.45 });
  },
  // A house that stands on its roof. By day it is only odd.
  kit => {
    kit.shade([3.4, 3.4], [0, 0.03, 0], 0.4);
    rift(kit, [[-1.7, 1.5], [-0.9, 1.1], [-0.3, 1.35], [0.4, 0.8], [1, 0.95], [1.3, 0.2], [1.9, -0.1]], 0.5);
    kit.group({ at: [0, 2.3, 0], turn: TURN + 0.12, lean: Math.PI - 0.13, tilt: 0.09 }, () => {
      kit.box('soil', [1.9, 0.18, 1.5], [0, -0.14, 0]);
      kit.box('stone', [2.16, 0.12, 1.76]);
      floor(kit, [0, 0.1, 0], [2, 1.6], false, { door: true });
      pitched(kit, [0, 1.2, 0], [2, 1.6], 1.05);
      creeper(kit, [[-0.7, 0.05, 0.86], [-0.5, 0.5, 0.88], [-0.75, 0.95, 0.88], [-0.4, 1.3, 0.95]], 0.17);
      creeper(kit, [[1.05, 0.1, 0.5], [1.07, 0.6, 0.62], [1.07, 1.1, 0.35]], 0.17);
      for (const [x, z, lean] of [[-0.6, 0.3, 0.3], [0.2, -0.3, -0.35], [0.6, 0.4, 0.2]]) kit.bar('trunk', [x, -0.1, z], [x + lean, -0.6, z + lean * 0.4], 0.08);
    });
    kit.light('seep', 2.4, [0.6, 0.4, 1], { strength: 0.45, day: 0 });
  },
  // The old bus. Somebody keeps watch on its roof.
  kit => {
    kit.shade([2, 3.8], [0, 0.03, 0], 0.4);
    kit.group({ at: [0, -0.07, 0], turn: 0.62, lean: 0.03 }, () => {
      bus(kit, false);
      for (const [x, z] of [[-0.48, -1.4], [0.48, -1.4], [-0.48, 0.2], [0.48, 0.2]]) kit.box('wood', [0.07, 0.5, 0.07], [x, 1.08, z]);
      for (const y of [1.3, 1.52]) {
        for (const x of [-0.48, 0.48]) kit.box('wood', [0.05, 0.07, 1.7], [x, y, -0.6]);
        for (const z of [-1.4, 0.2]) kit.box('wood', [1, 0.07, 0.05], [0, y, z]);
      }
      kit.box('cloth.1', [0.4, 0.3, 0.4], [0.05, 1.1, -0.7]);
      creeper(kit, [[0.62, 0.05, 0.5], [0.58, 0.6, 0.2], [0.58, 1, -0.3]], 0.16);
    });
    for (let i = 0; i < 3; i++) kit.ring('tyre', [0.24, 0.17], [-1.25, 0.09 + i * 0.16, 0.9], { sides: 10 });
    kit.ring('tyre', [0.24, 0.17], [1.3, 0.2, -0.5], { sides: 10, tilt: 1.1, turn: 0.6 });
  },
  // A fort of sticks. Knock first.
  kit => {
    kit.post('path', [1.3, 0.03], [0, 0, 0], { sides: 9 });
    kit.group({ turn: FRONT, scale: 1.15 }, () => {
      for (let i = 0; i < 12; i++) {
        const angle = TURN + 0.42 + (i / 11) * (TAU - 0.84);
        kit.bar('wood', spot(angle, 0.92), spot(angle + 0.3, 0.12, 1.5 + (i % 3) * 0.14), 0.13, { shade: 0.84 + (i % 4) * 0.08 });
      }
      kit.cone('cloth.2', [0.74, 1.1], [0, 0.06, -0.06], { sides: 9, shade: 0.8 });
      kit.gable('brow', [0.05, 0.62, 0.5], [0, 0.02, 0.62], { turn: TURN, tilt: 0 });
      kit.box('paper', [0.6, 0.2, 0.05], [0, 0.72, 0.6], { lean: 0.08 });
      kit.bar('beam', [0, 1.3, -0.05], [0, 2.3, -0.05], 0.05);
      kit.flag('red', [0.55, 0.36], [0.03, 1.92, -0.05]);
      kit.bar('wood', [-0.8, 0.06, 0.95], [-0.2, 0.06, 1.12], 0.1);
    });
  },
  // Pumpkins in rows, and the one who minds them.
  kit => {
    for (const row of [-1, 0, 1]) kit.box('soil', [2.7, 0.07, 0.5], [0, 0, row * 0.78], { shade: 1.1 });
    for (const row of [-1, 0, 1]) {
      for (let i = -1; i <= 1; i++) if (row || i) pumpkin(kit, kit.random(0.62, 0.95), [i * 0.88 + kit.random(-0.1, 0.1), 0.05, row * 0.78]);
    }
    kit.group({ turn: FRONT }, () => {
      kit.bar('beam', [0, 0, 0], [0, 1.5, 0], 0.09);
      kit.bar('beam', [-0.62, 1.16, 0], [0.62, 1.1, 0], 0.07);
      kit.post('cloth.1', [0.27, 0.62, 0.17], [0, 0.6, 0], { sides: 7 });
      for (const side of [-1, 1]) kit.bar('cloth.1', [side * 0.14, 1.14, 0], [side * 0.5, 1.1, 0], 0.15);
      kit.ball('crop', 0.2, [0, 1.42, 0]);
      kit.post('beam', [0.34, 0.04], [0, 1.52, 0], { sides: 9 });
      kit.cone('beam', [0.2, 0.32], [0, 1.54, 0], { sides: 7, lean: 0.12 });
    });
  },
  // Where it came through.
  kit => {
    rift(kit, [[-0.5, 0.35], [-0.2, 0.9], [-0.5, 1.3], [-0.3, 1.8]], 0.26);
    rift(kit, [[0.7, 0.3], [1, 0.8], [0.75, 1.2], [0.95, 1.7]], 0.24);
    rift(kit, [[-2, 0.5], [-1.2, 0.05], [-0.6, 0.4], [0.15, -0.05], [0.7, 0.35], [1.3, -0.1], [2, 0.1]], 0.56);
    kit.group({ at: [0.4, 0, -1] }, () => bare(kit, 1.35));
    for (const [x, z, dx, tall] of [[-1.1, -0.2, 0.3, 0.9], [-0.1, -0.3, -0.35, 0.7], [1.2, 0.35, -0.3, 0.8]]) {
      tendril(kit, [[x, 0, z], [x + dx * 0.2, tall * 0.7, z], [x + dx, tall, z + 0.15], [x + dx * 1.7, tall * 0.72, z + 0.3]], 0.2);
    }
    kit.light('seep', 2.6, [0, 0.4, 0.4], { strength: 0.4, day: 0 });
  },
];

/** Each letter in strokes. A stroke goes from point to point, and a point is how far across (0 to 2) and how far up (0 to 4). */
const LETTERS = {
  A: '00 03 14 23 20/02 22', B: '00 04 14 23 12 21 10 00/02 12', C: '24 04 00 20', D: '00 04 14 23 21 10 00', E: '24 04 00 20/02 12', F: '24 04 00/02 12',
  G: '24 04 00 20 22 12', H: '00 04/20 24/02 22', I: '10 14', J: '24 20 00 01', K: '00 04/24 02 20', L: '04 00 20', M: '00 04 12 24 20', N: '00 04 20 24',
  O: '00 04 24 20 00', P: '00 04 24 22 02', Q: '00 04 24 20 00/11 20', R: '00 04 24 22 02 20', S: '24 04 02 22 20 00', T: '04 24/14 10', U: '04 00 20 24',
  V: '04 10 24', W: '04 00 12 20 24', X: '00 24/04 20', Y: '04 12 24/12 10', Z: '04 24 00 20',
};
/** Writes one letter that faces +z, from its lower left corner. */
function write(kit, letter, [x, y, z], tall, color, look) {
  for (const stroke of LETTERS[letter].split('/')) {
    const points = stroke.split(' ').map(([across, up]) => [x + across * tall * 0.28, y + (up * tall) / 4, z]);
    points.slice(1).forEach((to, i) => kit.bar(color, points[i], to, tall * 0.17, look));
  }
}

/** Each kind of hall adds something at every level. */
const halls = [
  // The house at the end of the road, which ends up with a turret and a radio mast.
  (kit, level, busy) => {
    const floors = level >= 3 ? 2 : 1;
    const top = 0.18 + floors * 1.1;
    kit.box('stone', [2.66, 0.18, 2.06], [-0.3, 0, -0.1]);
    for (let i = 0; i < floors; i++) floor(kit, [-0.3, 0.18 + i * 1.1, -0.1], [2.5, 1.9], busy, { door: i === 0 });
    // The porch, with the string of lights along it.
    kit.box('wood', [2.6, 0.16, 0.7], [-0.3, 0, 1.2]);
    kit.box('stone', [0.8, 0.08, 0.3], [-0.3, 0, 1.68]);
    for (const x of [-1.5, -0.75, 0.15, 0.9]) kit.box('trim', [0.09, 0.88, 0.09], [x, 0.16, 1.48]);
    kit.box('roof', [2.8, 0.09, 0.95], [-0.3, 1.12, 1.22], { tilt: 0.26, shade: 0.92 });
    lights(kit, [-1.6, 1.08, 1.62], [1, 1.08, 1.62], 7, { on: busy });
    pitched(kit, [-0.3, top, -0.1], [2.5, 1.9], 1.05);
    // Two dormers. By night they are what you see of the house from afar.
    for (const x of [-0.85, 0.25]) {
      kit.box('wall', [0.6, 0.66, 0.8], [x, top + 0.1, 0.38]);
      sash(kit, [x, top + 0.3, 0.78], 0, busy, [0.34, 0.38]);
      kit.gable('roof', [0.9, 0.34, 0.78], [x, top + 0.74, 0.38], { turn: TURN, shade: 1.08 });
    }
    kit.box('brick', [0.42, 1.35, 0.42], [-1, top + 0.3, -0.4]);
    kit.box('stone', [0.52, 0.1, 0.52], [-1, top + 1.65, -0.4]);
    if (busy) kit.smoke('smoke', [-1, top + 1.8, -0.4], { size: 0.26, height: 2.3, count: 5, speed: 0.11 });
    if (level >= 2) {
      // The garage.
      floor(kit, [1.55, 0.06, -0.2], [1.25, 1.5], busy, { tall: 0.95 });
      kit.box('trim', [0.06, 0.72, 1], [2.19, 0.06, -0.2]);
      for (let i = 0; i < 3; i++) kit.box('cloth.0', [0.06, 0.18, 0.92], [2.21, 0.12 + i * 0.22, -0.2]);
      pitched(kit, [1.55, 1.01, -0.2], [1.25, 1.5], 0.7);
    }
    if (level >= 4) {
      kit.post('wall', [0.6, 3.5], [1, 0, 0.86], { sides: 8 });
      for (const y of [1.15, 2.3, 3.42]) kit.post('trim', [0.66, 0.09], [1, y, 0.86], { sides: 8 });
      for (const y of [0.4, 1.5, 2.6]) for (const turn of [0, FRONT, TURN]) sash(kit, [1 + Math.sin(turn) * 0.55, y, 0.86 + Math.cos(turn) * 0.55], turn, busy, [0.24, 0.52]);
      kit.cone('roof', [0.86, 1.5], [1, 3.5, 0.86], { sides: 8 });
      kit.bar('metal', [1, 4.9, 0.86], [1, 5.4, 0.86], 0.05);
    }
    if (level >= 5) {
      const feet = [[-1.9, -0.9], [-1.3, -1.5], [-1.9, -1.5]];
      for (const [x, z] of feet) kit.bar('metal', [x, 0, z], [-1.65, 6.5, -1.25], 0.07);
      for (let y = 0.8; y < 5.6; y += 0.8) {
        feet.forEach(([x, z], i) => {
          const [nx, nz] = feet[(i + 1) % 3];
          kit.bar('metal', between([x, 0, z], [-1.65, 6.5, -1.25], y / 6.5), between([nx, 0, nz], [-1.65, 6.5, -1.25], (y + 0.5) / 6.5), 0.04);
        });
      }
      kit.ball('bulb.0', 0.13, [-1.65, 6.6, -1.25], { detail: 0, glow: 1, blink: 0.35 });
    }
  },
  // Main street: an arcade that takes over the block, with its sign on the corner.
  (kit, level, busy) => {
    const upper = level >= 3;
    const top = upper ? 2.75 : 1.5;
    kit.box('brick', [2.5, 1.5, 2.2], [-0.45, 0, -0.2]);
    kit.box('stone', [2.6, 0.12, 2.3], [-0.45, 0, -0.2]);
    for (const x of [-1.24, 0.34]) {
      kit.box('trim', [0.86, 0.86, 0.05], [x, 0.18, 0.9]);
      kit.box('glass', [0.74, 0.74, 0.07], [x, 0.24, 0.91], { lit: busy && 'screen' });
    }
    kit.box('trim', [0.6, 1, 0.05], [-0.45, 0.1, 0.9]);
    kit.box('glass', [0.46, 0.86, 0.08], [-0.45, 0.12, 0.91], { lit: busy });
    // The marquee over the door, with a row of bulbs under it.
    kit.box('neon', [2.3, 0.34, 0.5], [-0.45, 1.12, 1.12]);
    kit.box('trim', [2.36, 0.06, 0.56], [-0.45, 1.46, 1.12], { lit: busy && 'screen' });
    kit.box('cloth.0', [2.32, 0.065, 0.52], [-0.45, 1.22, 1.12], { lit: busy && 'neon' });
    for (let i = 0; i < 7; i++) kit.ball('bulb.1', 0.06, [-1.44 + i * 0.33, 1.08, 1.34], { detail: 0, lit: busy && 'bulb.1' });
    if (upper) {
      kit.box('brick', [2.5, 1.2, 2.2], [-0.45, 1.55, -0.2], { shade: 1.05 });
      kit.box('stone', [2.62, 0.09, 2.32], [-0.45, 1.5, -0.2]);
      for (const x of [-1.24, -0.45, 0.34]) sash(kit, [x, 1.86, 0.9], 0, busy, [0.42, 0.58]);
      for (const z of [-0.8, 0, 0.5]) sash(kit, [0.8, 1.86, z - 0.1], TURN, busy, [0.36, 0.58]);
    } else if (level < 2) {
      sash(kit, [0.8, 0.5, -0.5], TURN, busy, [0.5, 0.5]);
      sash(kit, [0.8, 0.5, 0.3], TURN, busy, [0.5, 0.5]);
    }
    if (level < 5) flat(kit, [-0.45, top, -0.2], [2.5, 2.2]);
    if (level >= 2) {
      // The shop next door, under its awning.
      kit.box('wall', [1.3, 1.25, 1.75], [1.45, 0, -0.35]);
      flat(kit, [1.45, 1.25, -0.35], [1.3, 1.75], 'wall');
      for (const turn of [0, TURN]) {
        kit.group({ at: turn ? [2.1, 0, -0.35] : [1.45, 0, 0.525], turn }, () => {
          kit.box('glass', [turn ? 1.3 : 0.95, 0.6, 0.06], [0, 0.2, 0], { lit: busy });
          const count = turn ? 6 : 4;
          for (let i = 0; i < count; i++) kit.box(i % 2 ? 'cloth.0' : 'door', [0.25, 0.05, 0.42], [(i - (count - 1) / 2) * 0.25, 0.92, 0.16], { tilt: 0.55 });
        });
      }
    }
    if (level >= 4) {
      kit.group({ at: [0.98, 1.3, 1.08], turn: FRONT }, () => {
        kit.box('neon', [0.68, 3.1, 0.2]);
        for (const side of [-0.36, 0.36]) kit.box('trim', [0.07, 3.16, 0.24], [side, -0.03, 0], { lit: busy && 'neon' });
        [...'ARCADE'].forEach((letter, i) => write(kit, letter, [-0.16, 2.62 - i * 0.49, 0.12], 0.34, 'trim', { lit: busy && 'trim' }));
        kit.ball('bulb.1', 0.2, [0, 3.3, 0], { lit: busy && 'bulb.1' });
      });
    }
    if (level >= 5) {
      kit.box('brick', [1.9, 1.1, 1.6], [-0.65, 2.75, -0.4], { shade: 0.96 });
      kit.box('stone', [2.62, 0.09, 2.32], [-0.45, 2.7, -0.2]);
      for (const x of [-1.2, -0.65, -0.1]) sash(kit, [x, 3.04, 0.4], 0, busy, [0.34, 0.52]);
      for (const z of [-0.75, -0.1]) sash(kit, [0.3, 3.04, z], TURN, busy, [0.34, 0.52]);
      flat(kit, [-0.65, 3.85, -0.4], [1.9, 1.6]);
      // A joystick that nobody can miss.
      kit.box('tyre', [1.05, 0.34, 0.95], [-0.65, 3.88, -0.4], { round: 0.08 });
      kit.post('metal', [0.08, 0.95], [-0.65, 4.2, -0.4]);
      kit.ball('bulb.0', 0.36, [-0.65, 5.3, -0.4], { lit: busy && 'bulb.0' });
      for (const [x, color] of [[-0.3, 'bulb.1'], [-0.3, 'bulb.3']]) kit.post(color, [0.1, 0.08], [x, 4.2, color === 'bulb.1' ? -0.2 : 0.02], { lit: busy && color });
    }
  },
  // The laboratory. Nobody in town knows what they do there.
  (kit, level, busy) => {
    const lit = busy && 'lab';
    /** Windows all along a wall, behind their posts. */
    const band = (at, turn, wide, tall = 0.3) => {
      kit.group({ at, turn }, () => {
        kit.box('glass', [wide, tall, 0.06], [0, 0, 0], { lit });
        const count = Math.round(wide / 0.42);
        for (let i = 0; i <= count; i++) kit.box('concrete', [0.06, tall, 0.12], [(i / count - 0.5) * wide, 0, 0], { shade: 0.92 });
      });
    };
    kit.box('concrete', [3.2, 0.14, 2.4], [-0.1, 0, 0], { shade: 0.8 });
    kit.box('concrete', [3, 1.05, 2.2], [-0.1, 0.1, 0]);
    band([-0.5, 0.56, 1.1], 0, 2);
    band([1.4, 0.56, 0], TURN, 1.8);
    flat(kit, [-0.1, 1.15, 0], [3, 2.2], 'concrete');
    kit.box('glass', [0.62, 0.78, 0.08], [0.98, 0.12, 1.1], { lit });
    kit.box('concrete', [0.92, 0.1, 0.6], [0.98, 0.94, 1.32], { shade: 1.08 });
    for (const x of [0.6, 1.36]) kit.box('metal', [0.06, 0.94, 0.06], [x, 0, 1.56]);
    for (const x of [-1.1, -0.5]) kit.box('metal', [0.4, 0.3, 0.4], [x, 1.18, 0.5], { shade: 1.1 });
    if (level >= 2) {
      kit.box('concrete', [1.4, 1.1, 1.3], [-0.85, 1.15, -0.35], { shade: 1.04 });
      band([-0.85, 1.6, 0.3], 0, 1.1);
      if (level < 4) flat(kit, [-0.85, 2.25, -0.35], [1.4, 1.3], 'concrete');
      for (const z of [0.55, -0.25]) {
        kit.post('trim', [0.33, 1.2], [1.85, 0.06, z], { sides: 9 });
        kit.dome('trim', [0.33, 0.2], [1.85, 1.26, z], { sides: 9, detail: 2 });
        kit.post('red', [0.34, 0.1], [1.85, 0.8, z], { sides: 9 });
      }
    }
    if (level >= 3) {
      kit.box('concrete', [1.6, 3, 1.4], [0.6, 1.15, -0.35], { shade: 1.02 });
      for (let i = 0; i < 4; i++) {
        band([0.6, 1.62 + i * 0.64, 0.36], 0, 1.3, 0.28);
        band([1.41, 1.62 + i * 0.64, -0.35], TURN, 1.1, 0.28);
      }
      flat(kit, [0.6, 4.15, -0.35], [1.6, 1.4], 'concrete');
    }
    if (level >= 4) {
      // The dish listens to something that is not in the sky.
      kit.box('concrete', [1.5, 0.12, 1.4], [-0.85, 2.25, -0.35], { shade: 0.86 });
      kit.post('metal', [0.16, 0.6, 0.1], [-0.85, 2.35, -0.35]);
      kit.group({ at: [-0.85, 3, -0.35], turn: 0.35, tilt: 0.75 }, () => {
        kit.spun('trim', [[0.12, 0], [0.55, 0.1], [0.92, 0.38], [0.87, 0.4], [0.5, 0.17], [0, 0.09]], [0, 0, 0], { sides: 12 });
        for (const angle of [0.5, 2.6, 4.7]) kit.bar('metal', spot(angle, 0.7, 0.26), [0, 0.95, 0], 0.045);
        kit.ball('bulb.0', 0.09, [0, 0.98, 0], { detail: 0, lit: busy && 'bulb.0' });
      });
    }
    if (level >= 5) {
      kit.box('concrete', [1, 0.7, 0.9], [0.5, 4.15, -0.4], { shade: 1.06 });
      band([0.5, 4.36, 0.06], 0, 0.8, 0.26);
      for (let i = 0; i < 6; i++) kit.post(i % 2 ? 'red' : 'trim', [0.25 - i * 0.012, 1.08, 0.238 - i * 0.012], [1.72, i * 1.08, -1.05], { sides: 8 });
      kit.ball('bulb.0', 0.12, [1.72, 6.6, -1.05], { detail: 0, glow: 1, blink: 0.3 });
      if (busy) kit.smoke('smoke', [1.72, 6.5, -1.05], { size: 0.32, height: 2, count: 5, speed: 0.09 });
    }
  },
];

/** How high the scaffolding goes at each level. */
const builtTo = [1.5, 2.2, 3, 3.3, 3.9];

// ── The same three as a plan ─────────────────────────────────────────────────────────────────────

/** What they are made of. */
const glass = 'denim';
/** Windows in a wall that faces +z, or +x: `[along, up]` for each of them. */
const openings = (kit, side, out, spots, size = [0.36, 0.44]) => {
  kit.group({ turn: side ? TURN : 0 }, () => spots.forEach(([x, y]) => patch(kit, size, [side ? -x : x, y, out])));
};

const plans = [
  kit => {
    crate(kit, [2.5, 1.14, 1.9], [-0.3, 0.05, -0.1], { glass });
    crate(kit, [2.5, 1.14, 1.9], [-0.3, 1.19, -0.1], { glass });
    gabled(kit, [2.9, 1.15, 2.3], [-0.3, 2.33, -0.1], { glass });
    crate(kit, [0.42, 1, 0.42], [-1, 3, -0.4], { glass });
    // The garage.
    crate(kit, [1.25, 0.95, 1.5], [1.6, 0.05, -0.2], { glass });
    gabled(kit, [1.4, 0.7, 1.8], [1.67, 1, -0.2], { glass });
    // The porch.
    draft(kit, [[-1.6, 0.05, 1.5], [-1.6, 1.05, 1.5], [1, 1.05, 1.5], [1, 0.05, 1.5]], [[-1.6, 1.05, 1.5], [-1.6, 1.4, 0.85]], [[1, 1.05, 1.5], [1, 1.4, 0.85]]);
    openings(kit, 0, 0.86, [[-1.1, 1.55], [-0.3, 1.55], [0.5, 1.55]]);
    openings(kit, 0, 0.86, [[-0.3, 0.05]], [0.46, 0.8]);
    openings(kit, 1, 0.96, [[-0.55, 1.55], [0.35, 1.55]]);
  },
  kit => {
    crate(kit, [2.5, 1.5, 2.2], [-0.45, 0.05, -0.2], { glass });
    crate(kit, [2.5, 1.2, 2.2], [-0.45, 1.55, -0.2], { glass });
    crate(kit, [2.3, 0.34, 0.5], [-0.45, 1.05, 1.15], { glass });
    crate(kit, [1.3, 1.25, 1.75], [1.45, 0.05, -0.35], { glass });
    openings(kit, 0, 0.91, [[-1.24, 1.86], [-0.45, 1.86]], [0.42, 0.56]);
    openings(kit, 1, 0.81, [[-0.8, 1.86], [0, 1.86]], [0.42, 0.56]);
    openings(kit, 0, 0.91, [[-1.24, 0.24], [0.34, 0.24]], [0.7, 0.6]);
    openings(kit, 1, 2.11, [[-0.35, 0.3]], [1.2, 0.56]);
    // Its name comes first.
    kit.group({ at: [0.98, 1.3, 1.08], turn: FRONT }, () => {
      crate(kit, [0.86, 3.16, 0.2], [0, 0, 0], { glass });
      [...'ARCADE'].forEach((letter, i) => write(kit, letter, [-0.18, 2.64 - i * 0.5, 0.13], 0.36, 'planning', GLOW));
    });
  },
  kit => {
    crate(kit, [3, 1.05, 2.2], [-0.1, 0.05, 0], { glass });
    crate(kit, [1.4, 1.1, 1.3], [-0.85, 1.1, -0.35], { glass });
    crate(kit, [1.6, 3, 1.4], [0.6, 1.1, -0.35], { glass });
    openings(kit, 0, 1.11, [[-0.5, 0.5]], [1.8, 0.26]);
    openings(kit, 1, 1.41, [[0, 0.5]], [1.7, 0.26]);
    for (let i = 0; i < 4; i++) {
      openings(kit, 0, 0.36, [[0.6, 1.5 + i * 0.66]], [1.2, 0.26]);
      openings(kit, 1, 1.41, [[-0.35, 1.5 + i * 0.66]], [1, 0.26]);
    }
    // The dish listens to something that is not in the sky.
    draft(kit, [[-0.85, 2.2, -0.35], [-0.85, 2.7, -0.35]]);
    kit.group({ at: [-0.85, 2.7, -0.35], turn: 0.35, tilt: 0.75 }, () => {
      blown(kit, [[0.12, 0], [0.55, 0.12], [0.94, 0.4]], [2], { sides: 14, glass });
      draft(kit, [[0, 0.1, 0], [0, 0.95, 0]]);
      kit.ball('planning', 0.13, [0, 1, 0], { detail: 1, ...GLOW });
    });
  },
];

// ── The side streets ─────────────────────────────────────────────────────────────────────────────

// Yards face the viewer. The house is at zero, the pavement at z = 6. Leave the two sides
// clear for the water tower and the wall of lights, and the near edge for the crew.
function paving(kit, color, [w, d], at, look) {
  paint(kit, color, quad([-w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2], [w / 2, -d / 2]), at, look);
}

// Turning a plan end-on brings the far slope into view, too.
function frontGable(kit, [w, h, d], at) {
  kit.group({ at, turn: -TURN }, () => {
    gabled(kit, [d, h, w], [0, 0, 0], { glass });
    draft(kit, [[d / 2, 0, -w / 2], [-d / 2, 0, -w / 2], [-d / 2, h, 0]]);
  });
}

// A fishing cabin on the quarry. The glass goes all the way up to the ridge.
const cabin = {
  yard(kit) {
    const shore = [[-3.4, 0.3], [-3.15, 2.6], [-1.6, 3.65], [0.6, 3.35], [2.68, 2.45], [2.82, 0.32], [1.6, -1.4], [-1.8, -1.55]];
    kit.slab('sand', shore, 0.035);
    kit.slab('pond', shore.map(([x, z]) => [x * 0.94, z * 0.91]), 0.041);
    for (const [x, z, w] of [[-2.5, 1.5, 0.78], [-1.25, 2.2, 0.52], [-1.82, 2.67, 0.82], [1, 1.84, 0.58], [1.6, 2.34, 0.47]]) {
      paving(kit, 'foam', [w, 0.056], [x, 0.046, z], { shade: 0.86 });
    }
    for (let i = 0; i < 13; i++) paving(kit, 'wood', [1.08, 0.29], [0, 0.048, 1.66 + i * 0.32], { shade: i % 2 ? 1 : 1.14 });
    for (const x of [-0.53, 0.53]) for (const z of [1.9, 3.3]) kit.post('beam', [0.09, 0.47], [x, 0, z]);
    kit.group({ at: [-2.04, 0.14, 1.75], turn: -0.42 }, () => {
      kit.ball('red', [0.96, 0.2, 0.38], [0, 0, 0], { detail: 0 });
      kit.box('beam', [1.2, 0.04, 0.36], [0, 0.14, 0]);
      for (const x of [-0.34, 0.34]) kit.box('timber', [0.13, 0.07, 0.46], [x, 0.17, 0]);
    });
  },
  plan(kit) {
    frontGable(kit, [3.5, 3.9, 2.8], [0, 0.25, 0]);
    crate(kit, [0.48, 4.15, 0.52], [-1.12, 0, -0.53], { glass });
    draft(kit, [[0, 0.26, 1.42], [0, 4.12, 1.42]], [[-1.16, 1.54, 1.42], [1.16, 1.54, 1.42]]);
  },
  build(kit, level, busy) {
    const h = 2.85 + 0.33 * level;
    const roof = kit.pick(['roof.1', 'pine', 'roof.0']);
    kit.box('beam', [3.65, 0.26, 3.02]);
    kit.gable('wood', [2.62, h, 3.42], [0, 0.26, 0], { turn: TURN });
    kit.gable('glass', [0.08, h * 0.86, 2.96], [0, 0.29, 1.32], { turn: TURN, lit: busy });
    for (const side of [-1, 1]) {
      const eave = [side * 1.8, 0.15, 1.44];
      kit.box(roof, [Math.hypot(h, 1.8), 0.17, 2.94], [side * 0.88, h / 2 + 0.16, 0], { lean: -side * Math.atan2(h, 1.8) });
      kit.bar('timber', eave, [0, h + 0.37, 1.44], 0.17);
      kit.box('beam', [0.1, h * 0.56, 0.1], [side * 0.54, 0.26, 1.38]);
    }
    kit.box('beam', [0.12, h, 0.12], [0, 0.26, 1.4]);
    kit.box('timber', [2.4, 0.12, 0.12], [0, 0.26 + h * 0.34, 1.4]);
    doorway(kit, [0, 0.26, 1.45], 0, busy);
    if (level >= 2) {
      kit.box('brick', [0.48, h + 0.4, 0.52], [-1.12, 0, -0.53]);
      kit.box('stone', [0.62, 0.16, 0.66], [-1.12, h + 0.4, -0.53]);
    }
    if (level >= 3) lights(kit, [-1.26, 1.45, 1.56], [1.26, 1.45, 1.56], 8, { on: busy });
    if (level >= 4) {
      kit.gable(roof, [1.28, 1.08, 1.38], [1.14, 1.45, 0]);
      sash(kit, [1.78, 1.56, 0], TURN, busy);
    }
    if (level >= 5) pine(kit, 1.22, [-1.54, 0, -1.56]);
  },
};

// A barn with a silver grain silo. The crop rows stop at the wheel tracks.
const barn = {
  yard(kit) {
    const hay = kit.chance(0.4);
    for (const s of [-1, 1]) {
      paving(kit, 'sand', [0.29, 5.44], [s * 0.45, 0.035, 3]);
      for (let i = 0; i < 4; i++) {
        const z = 1.1 + i * 0.84;
        paving(kit, 'soil', [2.76, 0.68], [s * 2.19, 0.035, z]);
        paving(kit, 'crop', [2.74, hay ? 0.49 : 0.12], [s * 2.19, 0.04, z - 0.12], { shade: 0.87 });
      }
      if (hay) {
        for (const [x, z] of [[1.48, 1.96], [1.69, 2.76]]) {
          kit.box('crop', [1.03, 0.55, 0.62], [s * x, 0, z], { shade: 1.18 });
          for (const dx of [-0.31, 0.31]) kit.box('wood', [0.08, 0.57, 0.64], [s * x + dx, 0, z]);
        }
        continue;
      }
      for (const [x, z] of [[1.22, 1.86], [1.82, 1.92], [1.4, 2.74], [2.04, 2.62]]) {
        kit.ball('pumpkin', [0.29, 0.24, 0.28], [s * x, 0.22, z], { detail: 0, shade: kit.random(0.85, 1.28) });
        kit.box('stem', [0.08, 0.14, 0.08], [s * x, 0.42, z], { lean: s * 0.2 });
      }
    }
  },
  plan(kit) {
    crate(kit, [2.66, 1.96, 2.3], [-0.48, 0, 0], { glass });
    frontGable(kit, [2.94, 1.38, 2.6], [-0.48, 1.96, 0]);
    kit.group({ at: [1.57, 0, -0.48] }, () => blown(kit, [[0.59, 0], [0.59, 3.98], [0.42, 4.4], [0.03, 4.58]], [1], { glass }));
    draft(kit, [[-1.14, 0, 1.2], [0.18, 1.37, 1.2]], [[0.18, 0, 1.2], [-1.14, 1.37, 1.2]]);
  },
  build(kit, level, busy) {
    const h = level < 3 ? 1.62 : 2.06;
    const [wall, roof] = kit.pick([['wood', 'pine'], ['red', 'roof.1'], ['red', 'roof.2']]);
    kit.box(wall, [2.66, h, 2.3], [-0.48, 0, 0]);
    kit.gable(wall, [2.3, 1.38, 2.66], [-0.48, h, 0], { turn: TURN });
    kit.box(roof, [0.2, 0.11, 2.65], [-0.48, h + 1.34, 0]);
    for (const s of [-1, 1]) {
      kit.box(roof, [2.18, 0.14, 2.65], [-0.48 + s * 0.75, h + 0.55, 0], { lean: -s * FRONT });
      kit.bar('trim', [-0.48, h + 1.39, 1.34], [-0.48 + s * 1.54, h - 0.15, 1.34], 0.14);
      kit.box('trim', [0.13, h, 0.13], [-0.48 + s * 1.3, 0, 1.14]);
      kit.bar('trim', [-0.48 + s * 0.67, 0.1, 1.25], [-0.48 - s * 0.67, 1.38, 1.25], 0.105);
      sash(kit, [0.86, 0.57, s * 0.55], TURN, busy);
    }
    kit.box('door', [1.45, 1.4, 0.1], [-0.48, 0.03, 1.16]);
    kit.box('trim', [2.75, 0.12, 0.13], [-0.48, h - 0.14, 1.2]);
    sash(kit, [-0.48, h + 0.12, 1.16], 0, busy, [0.54, 0.54]);
    if (level >= 2) {
      const top = 2.84 + level * 0.38;
      kit.post('tank', [0.59, top], [1.57, 0, -0.48], { sides: 10 });
      kit.dome('metal', [0.62, 0.6], [1.57, top, -0.48], { sides: 10, detail: 3 });
      for (let i = 1; i <= 4; i++) kit.post('metal', [0.61, 0.1], [1.57, top * i / 4 - 0.13, -0.48], { sides: 10 });
    }
    if (level >= 4) {
      kit.box('trim', [0.59, 0.85, 0.59], [-0.48, h + 1.02, -0.52]);
      kit.box('glass', [0.5, 0.31, 0.61], [-0.48, h + 1.49, -0.52], { lit: busy });
      kit.hip(roof, [0.94, 0.72, 0.94], [-0.48, h + 1.87, -0.52]);
    }
    if (level >= 5) kit.bar('metal', [-0.48, h + 2.45, -0.52], [1.58, 5.46, -0.48], 0.17);
  },
};

// The all-night diner. A coffee cup big enough to see from the highway.
const diner = {
  yard(kit) {
    paving(kit, 'tar', [6.8, 5.2], [0, 0.034, 0.95]);
    paving(kit, 'trim', [5.12, 1.28], [0, 0.038, 2.36]);
    for (let row = 0; row < 4; row++) {
      const tiles = [];
      for (let x = row % 2; x < 16; x += 2) tiles.push(...quad([x, 0], [x, 1], [x + 1, 1], [x + 1, 0]));
      paint(kit, 'tyre', tiles.map(([x, z]) => [x * 0.32, z * 0.32]), [-2.56, 0.042, 1.72 + row * 0.32]);
    }
    paving(kit, 'red', [5.12, 0.16], [0, 0.038, 3.08]);
  },
  plan(kit) {
    crate(kit, [3.96, 1.42, 2.14], [0, 0, 0], { glass });
    crate(kit, [4.36, 0.27, 2.58], [0, 1.42, 0], { glass });
    kit.group({ at: [-0.76, 1.93, 0] }, () => {
      blown(kit, [[0.57, 0], [0.86, 1.13]], [0, 1], { glass });
      draft(kit, [[0.75, 0.9, 0], [1.33, 0.86, 0], [1.32, 0.36, 0], [0.65, 0.16, 0]]);
    });
  },
  build(kit, level, busy) {
    const w = level >= 2 ? 4 : 3.2;
    const h = level >= 4 ? 1.86 : 1.42;
    kit.box('red', [w, h, 2.14]);
    kit.box('glass', [w + 0.02, h - 0.62, 2.16], [0, 0.48, 0], { lit: busy && 'light' });
    for (let i = 0; i <= 6; i++) kit.box('trim', [0.08, h - 0.4, 2.21], [w * (i / 6 - 0.5), 0.41, 0]);
    doorway(kit, [0, 0, 1.14], 0, busy);
    for (const [i, color] of ['trim', 'neon', 'trim'].entries()) {
      kit.box(color, [w + 0.46, 0.11, 2.65], [0, h + i * 0.11, 0], { lit: busy && (i === 1 ? 'neon' : 'screen') });
    }
    kit.box(kit.pick(['pond', 'red', 'denim']), [w - 0.35, 0.23, 1.84], [0, h + 0.33, 0]);
    kit.group({ at: [-0.63, h + 0.56, -0.04], turn: FRONT, scale: level >= 3 ? 1.22 : 0.94 }, () => {
      kit.post('red', [0.92, 0.1], [0, 0, 0], { sides: 12 });
      kit.post('ivory', [0.49, 0.94, 0.78], [0, 0.09, 0], { sides: 12, lit: busy && 'sodium' });
      kit.post('beam', [0.64, 0.035], [0, 1.03, 0], { sides: 12 });
      kit.ring('ivory', [0.35, 0.14], [0.81, 0.56, 0], { tilt: TURN, sides: 10, lit: busy && 'sodium' });
      if (level >= 5) for (const x of [-0.25, 0.18]) {
        kit.bar('trim', [x, 1.2, 0], [x + 0.22, 1.69, 0], 0.13, { lit: busy && 'screen' });
        kit.bar('trim', [x + 0.22, 1.69, 0], [x, 2.14, 0], 0.13, { lit: busy && 'screen' });
      }
    });
  },
};

// The school gym. The clock above the court still says ten past ten.
const school = {
  yard(kit) {
    paving(kit, 'brick', [5.26, 2.9], [0, 0.035, 2.6]);
    for (const s of [-1, 1]) {
      paving(kit, 'cap', [1.26, 1.12], [s * 1.76, 0.039, 2.6]);
      paving(kit, 'stripe', [4.86, 0.08], [0, 0.043, 2.6 + s * 1.23]);
      paving(kit, 'stripe', [0.08, 2.46], [s * 2.39, 0.043, 2.6]);
    }
    paving(kit, 'stripe', [0.08, 2.46], [0, 0.043, 2.6]);
    kit.post('stripe', [0.64, 0.044], [0, 0, 2.6], { sides: 16 });
    kit.post('brick', [0.54, 0.047], [0, 0, 2.6], { sides: 16 });
  },
  plan(kit) {
    crate(kit, [4.1, 1.88, 1.9], [0, 0, -0.26], { glass });
    crate(kit, [1.22, 3.81, 1.32], [0, 0, 0.62], { glass });
    draft(kit, [[-0.7, 3.81, 1.36], [0, 4.95, 0.62], [0.7, 3.81, 1.36]]);
    kit.post('planning', [0.4, 0.08], [0, 3.14, 1.28], { tilt: TURN, sides: 12, ...GLOW });
  },
  build(kit, level, busy) {
    const top = 2.71 + level * 0.36;
    const w = level < 2 ? 3.24 : 4.1;
    const h = level < 3 ? 1.32 : 1.92;
    kit.box('brick', [w, h, 1.9], [0, 0, -0.26]);
    kit.hip('roof.1', [w + 0.3, 0.7, 2.24], [0, h, -0.26], { ridge: 0.69 });
    kit.box('brick', [1.22, top, 1.32], [0, 0, 0.62], { shade: 1.13 });
    for (const y of [top - 1.21, top - 0.13]) kit.box('trim', [1.4, 0.14, 1.5], [0, y, 0.62]);
    kit.hip('pine', [1.58, 1.16, 1.72], [0, top, 0.62]);
    for (const turn of [0, TURN]) kit.group({ at: [0, top - 0.6, 0.62], turn }, () => {
      kit.post('ivory', [0.42, 0.1], [0, 0, 0.6], { tilt: TURN, sides: 12, lit: busy });
      for (const x of [-0.19, 0.29]) kit.bar('brow', [0, 0, 0.73], [x, 0.16, 0.73], 0.078);
    });
    doorway(kit, [0, 0, 1.3], 0, busy);
    for (const s of [-1, 1]) {
      for (const y of level >= 3 ? [0.29, 1.13] : [0.43]) sash(kit, [s * (w / 4 + 0.32), y, 0.7], 0, busy, [w / 2 - 0.87, 0.56]);
      if (level >= 4) kit.box('trim', [0.11, h, 0.1], [s * (w / 2 - 0.08), 0, 0.7]);
    }
    if (level >= 5) kit.bar('brass', [0, top + 1.09, 0.62], [0, top + 1.74, 0.62], 0.1);
  },
};

// The county observatory, with a star chart set into the paving stones.
const observatory = {
  yard(kit) {
    kit.post('basalt', [3.52, 0.034], [0, 0, 0.62], { sides: 20 });
    kit.post('metal', [3.21, 0.038], [0, 0, 0.62], { sides: 20 });
    kit.post('dusk', [3.11, 0.041], [0, 0, 0.62], { sides: 20 });
    kit.group({ at: [0, 0.045, 0.62] }, () => {
      for (let i = 0; i < 12; i++) {
        const point = (a, r) => [Math.cos(a) * r, Math.sin(a) * r];
        const a = i * TAU / 12;
        paint(kit, i % 3 ? 'metal' : 'brass', [point(a + 0.15, 1.7), point(a, 3), point(a - 0.15, 1.7)]);
      }
    });
  },
  plan(kit) {
    blown(kit, [[1.58, 0], [1.58, 1.9], [1.26, 2.76], [0.72, 3.18], [0.02, 3.35]], [0, 1], { glass });
    draft(kit, [[0, 2.4, 0], [2.14, 4.3, 0]], [[0.14, 2, 0], [2.44, 4, 0]]);
  },
  build(kit, level, busy) {
    const h = 0.78 + level * 0.38;
    kit.post('denim', [1.58, h], [0, 0, 0], { sides: 12 });
    kit.post('glass', [1.6, 0.42], [0, h - 0.6, 0], { sides: 12, lit: busy && 'ice' });
    for (let i = -1; i < 6; i++) kit.box('concrete', [0.15, 0.55, 0.15], spot((i + 0.5) * TAU / 12, 1.56, h - 0.64));
    kit.post('metal', [1.7, 0.2], [0, h - 0.1, 0], { sides: 12 });
    kit.dome('trim', [1.58, 1.46], [0, h + 0.1, 0], { sides: 12, detail: 4 });
    kit.group({ scale: [1, 1, 0.29] }, () => kit.dome('dusk', [1.63, 1.52], [0, h + 0.11, 0], { sides: 12, detail: 4 }));
    kit.group({ at: [0, h + 0.44, 0], lean: -0.93 }, () => {
      const length = 2.3 + level * 0.24;
      kit.post('denim', [0.32, length, 0.37], [0, 0, 0], { sides: 8 });
      for (const y of [length - 0.7, length - 0.18]) kit.post('brass', [0.43, 0.18], [0, y, 0], { sides: 8 });
      kit.post('glass', [0.33, 0.04], [0, length, 0], { sides: 8, lit: busy && 'ice' });
    });
    if (level >= 2) doorway(kit, [0, 0, 1.6], 0, busy);
    if (level >= 4) {
      kit.post('denim', [0.69, 1.55], [-1.61, 0, 0.6], { sides: 8 });
      kit.dome('trim', [0.74, 0.69], [-1.61, 1.55, 0.6], { sides: 8 });
    }
  },
};

// A sawtooth roof, striped chimneys and the freight spur beside the mill.
const mill = {
  yard(kit) {
    paving(kit, 'rock', [6.6, 5.1], [0, 0.035, 0.85]);
    for (let i = -7; i <= 7; i++) paving(kit, 'beam', [0.25, 1.38], [i * 0.5, 0.038, 2.76]);
    for (const z of [2.32, 3.2]) paving(kit, 'metal', [7.4, 0.13], [0, 0.043, z], { shade: 1.36 });
    for (const x of [-2.95, -2.34]) {
      kit.box('box', [0.56, 0.56, 0.56], [x, 0, 1.55]);
      kit.box('beam', [0.11, 0.58, 0.58], [x, 0, 1.55]);
    }
  },
  plan(kit) {
    crate(kit, [3.7, 1.74, 2.32], [0, 0, 0], { glass });
    for (const x of [-1.22, 0, 1.22]) draft(kit, [[x - 0.61, 1.74, 1.16], [x + 0.61, 2.56, 1.16], [x + 0.61, 1.74, 1.16]]);
    for (const x of [-1.4, -0.46]) kit.group({ at: [x, 0, -1.28] }, () => blown(kit, [[0.37, 0], [0.25, 4.85]], [1], { sides: 8, glass }));
  },
  build(kit, level, busy) {
    const h = level >= 3 ? 1.74 : 1.32;
    kit.box('brick', [3.68, h, 2.32]);
    for (const x of [-1.22, 0, 1.22]) {
      kit.wedge('brick', [2.32, 0.82, 1.22], [x, h, 0], { turn: -TURN });
      kit.box('roof.1', [1.49, 0.12, 2.5], [x, h + 0.42, 0], { lean: 0.59 });
      kit.box('glass', [0.06, 0.52, 2.12], [x + 0.61, h + 0.1, 0], { lit: busy && 'ice' });
      if (x) sash(kit, [x, 0.45, 1.17], 0, busy && 'sodium', [0.73, h - 0.72]);
    }
    kit.box('metal', [1.11, 1.22, 0.09], [0, 0, 1.16]);
    for (let i = 0; i < 4; i++) kit.box('beam', [1.08, 0.07, 0.08], [0, 0.24 + i * 0.25, 1.2]);
    for (let i = 0; i < (level >= 2 ? 2 : 1); i++) {
      const x = -1.4 + i * 0.97, top = 3.43 + level * 0.47 - i * 0.81;
      kit.post('brick', [0.42, top, 0.28], [x, 0, -1.26], { sides: 8 });
      for (const y of [top - 1.2, top - 0.62]) kit.post('trim', [0.33, 0.25], [x, y, -1.26], { sides: 8 });
      kit.post('tyre', [0.35, 0.15], [x, top, -1.26], { sides: 8 });
      if (!i && busy) kit.smoke('smoke', [x, top + 0.13, -1.26], { size: 0.38, height: 1.86, count: 5, speed: 0.1 });
    }
  },
};

const house = {
  build: halls[0], plan: plans[0],
  yard(kit) {
    for (let i = 0; i < 7; i++) paving(kit, 'path', [1.13, 0.48], [-0.53 * Math.sin(i * 0.58), 0.035, 1.8 + i * 0.61]);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i++) kit.box('trim', [0.18, 0.62, 0.11], [s * (1.14 + i * 0.32), 0, 3.14]);
      kit.box('trim', [1.17, 0.12, 0.1], [s * 1.62, 0.31, 3.06]);
    }
  },
};

const arcade = {
  build: halls[1], plan: plans[1],
  yard(kit) {
    paving(kit, 'road', [6.46, 5.84], [0, 0.034, 1.27]);
    for (let i = -2; i <= 2; i++) paving(kit, 'stripe', [0.085, 2.15], [i * 1.34, 0.039, 2.91], { turn: 0.28 });
    paving(kit, 'kerb', [5.6, 0.34], [0, 0.043, 1.66]);
  },
};

const lab = {
  build: halls[2], plan: plans[2],
  yard(kit) {
    kit.post('concrete', [3.05, 0.035], [0, 0, 0.15], { sides: 8 });
    paving(kit, 'road', [2.25, 3.8], [0, 0.039, 3.96]);
    for (const s of [-1, 1]) for (let i = 0; i < 7; i++) paving(kit, 'lane', [0.43, 0.22], [s * 0.88, 0.043, 2.48 + i * 0.51], { turn: s * 0.55 });
  },
};

// Each street has its own night lighting.
const streets = [
  { lots: [house, cabin, barn], porch: 'light', side: 'sodium' },
  { lots: [arcade, diner, school], porch: 'violet', side: 'screen' },
  { lots: [lab, observatory, mill], porch: 'lab', side: 'ice' },
];

function hall(kit, { level, busy, state }, miniature = false) {
  // Both the plan and the finished building start with the same run-seeded choices. The
  // soil belongs to the map cell; the yard belongs to the run and travels with its hall.
  const { lots, porch, side } = kit.pick(streets);
  const lot = kit.pick(lots);
  const facing = miniature ? {} : { turn: kit.random(-0.08, 0.5), scale: [1, kit.random(0.92, 1.15), 1] };
  if (state === 'planning') return kit.group(facing, () => solid(kit, lot.plan));
  if (!miniature) kit.group({ turn: FRONT }, lot.yard);
  kit.shade([5.4, 5.2], [0.2, 0.05, 0.2], 0.4);
  kit.group(facing, () => lot.build(kit, level, busy));
  if (!busy) return;
  kit.light(porch, 4.6, [0.6, 1, 2.6], { strength: 0.85, day: 0 });
  kit.light(side, 4.2, [2.7, 1, 0], { strength: 0.75, day: 0 });
}

export const agents = {
  scale: 1.08,
  monument: 1,
  // At level four the arcade has its neon sign and the lab its dish.
  hall: (kit, place) => hall(kit, { ...place, level: 4 }, true),
  backdrop: time => time === 'night' ? `url("${new URL('../storm.webp', import.meta.url)}") center top / cover no-repeat` : '',
  day: { water: '#538886', ripple: '#7fa9a1', glint: '#ffdb8c', ground: '#acaa62' },
  night: { water: '#0b1830', ripple: '#1b3557', glint: '#4598c7', pine: '#18435b' },
  underlay(kit) {
    // The roads meet halfway between plots even where the worker's yard shrinks.
    kit.tile('road', 0.06, ROAD - 0.06, { grow: 0.95 });
    const lane = [-3.6, -1.8, 0, 1.8, 3.6].flatMap(z =>
      quad([5.31, z - 0.4], [5.31, z + 0.4], [5.41, z + 0.4], [5.41, z - 0.4]));
    for (let side = 0; side < 4; side++) paint(kit, 'lane', lane, [0, ROAD + 0.01, 0], { turn: side * TURN });
    kit.group({ turn: FRONT }, () => {
      for (let i = 0; i < 24; i++) {
        const [x, , z] = spot(kit.random(0, TAU), kit.random(7.4, 12));
        kit.box('ripple', [kit.random(0.65, 2.4), 0.02, 0.11], [x, -0.86, z]);
        kit.box(kit.chance(0.35) ? 'glint' : 'ripple', [kit.random(0.2, 0.9), 0.02, 0.08], [x + 0.3, -0.86, z + 0.32]);
      }
    });
  },
  edge(kit) {
    kit.post('rock', [2, 0.62, 1.65], [0, -0.9, 0], { sides: 7 });
    kit.post('ground', [1.72, 0.12], [0, -0.31, 0], { sides: 7 });
    pine(kit, kit.random(0.8, 1.28), [-0.5, -0.2, 0]);
    pine(kit, 0.58, [0, -0.2, -1.05]);
    kit.group({ at: [0.72, -0.2, 0.48] }, () => maple(kit, 0.82));
  },
  verge(kit) {
    rift(kit, [[-0.85, 4.1], [1.76, 3.35], [2.1, 3.6], [3.7, 1.8], [4, -0.44]], 0.45);
    for (const x of [-3.88, -0.58]) kit.post('trunk', [0.08, 1.8], [x, 0, 2]);
    lights(kit, [-3.88, 1.8, 2], [-0.58, 1.8, 2], 6, { size: 0.12, sag: 0.32 });
    kit.group({ at: [-3.25, 0, 2.67], turn: FRONT }, () => carved(kit, 1.26, 0));
    pumpkin(kit, 0.86, [-2.36, 0, 2.88]);
  },
};

export default {
  around: 'space',
  air: { day: 'petals', night: 'sparks' },
  light: { from: [-0.52, 0.62, 0.56] },
  day: {
    ground: '#94a46f', meadow: '#a3b17a', soil: '#725344', rock: '#a39c8d', sand: '#cfc39c', path: '#e1cfad',
    grove: ['#90a663', '#aeb76d', '#84985b'], moor: ['#ae855c', '#bd9057', '#af9c69'], glen: ['#70997b', '#6a9b83', '#79aa81'],
    pine: '#266353', basalt: '#524857', pond: '#429697', eclipse: '#231728', dusk: '#382040',
    corona: '#ff5528', brass: '#ffbe53', violet: '#d68bff', ice: '#77eaff',
    leaf: ['#d95826', '#b83027', '#ec9a2c', '#bd532c'], trunk: '#54372c', crop: '#d9b65c', flower: ['#e97c29', '#bb3825', '#ffc356'],
    water: '#497d87', shallow: '#7ec4ba', deep: '#223956', foam: '#fff7e0',
    wall: ['#f4ead0', '#c6d4c4', '#e9c99b', '#bdcbd7'], beam: '#5b4434', wood: '#a57b52', stone: '#bbb3a3', door: '#8a3b2c', glass: '#5c7683', metal: '#757c82',
    roof: ['#8e4a37', '#46606c', '#6d5948', '#7a6a3c'], cloth: ['#f3ead4', '#d9a25a', '#8aa3ad'],
    light: '#ffd98a', sodium: '#eda863', smoke: '#f1eadb', sun: '#ffedce', sky: '#cfdeec', haze: '#ffe6c4', accent: '#e8434f',
    // Pale, so that the outline of a plan shows on the grass
    planning: '#ffe08f',
    // Pale as a torch, by night too: the theme's own blue for In review looks just like the one for Building
    reviewing: '#7ff5ff',
    // Of its own
    road: '#68636a', kerb: '#d3c8b3', lane: '#f8c765', stripe: '#f4eedd', brick: '#a5553f', trim: '#fffaf0',
    wire: '#3c463c', bulb: ['#ff3b4a', '#ffc857', '#4fd08a', '#5aa9ff'], vine: '#a8432b', crack: '#382526', gate: '#ff2d3f', seep: '#71112a', coal: '#c22a30',
    pumpkin: '#e2822b', stem: '#5f6b34', red: '#c2412f', tar: '#6d665f', tyre: '#2c2825', concrete: '#c9c4b6', neon: '#b83a72', screen: '#7fe3ef', lab: '#cfeaff',
    rot: '#4a3c34', tendril: '#6a4438', heat: '#ffd9a0', hide: '#a39287', flesh: '#c2473f', ivory: '#f6ecd6', brow: '#2b211c',
    hair: ['#6b4226', '#4a3020', '#a4602f'], denim: '#4a6a90', cap: '#3a64b4', pack: '#9a6f3a', walkie: '#33363c', suit: '#f1eee6',
    paper: '#f3e9c9', timber: '#cf9f5c', truck: '#e8b23f', bus: '#edb02f', tank: '#c3d6d8', box: '#c0925c',
  },
  night: {
    ground: '#2c485e', meadow: '#33536a', soil: '#141b30', rock: '#2f3b58', sand: '#1b2438', path: '#46546c',
    grove: ['#273f62', '#36476a', '#263958'], moor: ['#543357', '#513659', '#60384c'], glen: ['#205669', '#1f5361', '#225a66'],
    pine: '#14314a', basalt: '#16162a', pond: '#175174', eclipse: '#09051e', dusk: '#261535',
    corona: '#ff462e', brass: '#ffb439', violet: '#c06fff', ice: '#70dbff',
    gate: '#ff253c', coal: '#c32a38', seep: '#721331', sodium: '#efa95f', bulb: ['#ff3b4a', '#ffc857', '#4fd08a', '#5aa9ff'],
    leaf: ['#59324f', '#502441', '#325375', '#283e64'], trunk: '#080b16', crop: '#4a4258', flower: ['#7e4552', '#55233a', '#59738b'],
    water: '#141d39', shallow: '#1b384d', deep: '#460e29', foam: '#bdcde8',
    wall: ['#7286b0', '#5f78a0', '#7c7fa8', '#6680ad'], beam: '#1b2238', wood: '#465680', stone: '#43516f', door: '#141a2c', glass: '#10182a', metal: '#6a7894',
    roof: ['#3a3052', '#28405c', '#33324f', '#353a58'], cloth: ['#8797c0', '#8a7a6a', '#5a75a0'],
    light: '#ffd58a', smoke: '#4a5676', sun: '#b4ddff', sky: '#748abf', haze: '#45122a', accent: '#cfdcf5',
    // The theme's own blue and yellow for the night are close to a review and to a run that needs you
    planning: '#ffe08f', working: '#58aeed', reviewing: '#b6fbff',
    road: '#101830', kerb: '#485d7b', lane: '#94815c', stripe: '#7c97af', brick: '#6a4a68', trim: '#93a8cc',
    wire: '#2c3a4a', vine: '#04060c', crack: '#05070e', pumpkin: '#a35a30', stem: '#3d4a38',
    red: '#7a2f42', tar: '#1c2438', tyre: '#070910', concrete: '#6f7fa3', neon: '#8f2f6a', screen: '#6fe0ff', lab: '#bfe2ff',
    rot: '#0a0c18', tendril: '#0d0f1d', heat: '#ffe2b8', hide: '#77718a', flesh: '#8f2a3c', ivory: '#cdd3e6', brow: '#090c18',
    hair: ['#2c2030', '#1c1828', '#4a3038'], denim: '#2f4468', cap: '#2a4688', pack: '#4a3f50', walkie: '#14182a', suit: '#a9b7d6',
    paper: '#b3a9b4', timber: '#6f6480', truck: '#9a7a4a', bus: '#a37a3a', tank: '#7387ad', box: '#74606a',
  },
  parts: {
    // A block with its pavement, and the half of each street that belongs to it.
    ground(kit, { wild, centre }) {
      // Only Agents supplies centre, on its square plots. In Hive the asphalt needs sharp
      // corners, or a triangle of the field shows through every three-way junction.
      const square = centre !== undefined;
      if (!square) kit.post('road', [5.6 + 0.95 / Math.cos(Math.PI / 6), 0.06], [0, ROAD - 0.06, 0], { sides: 6 });
      kit.tile('kerb', 0.2, ROAD - 0.02, { grow: 0.36, round: 0.05 });
      kit.tile('soil', 0.6, -0.68, { grow: 0.02 });
      const local = square ? 'ground' : ['grove', 'moor', 'glen'][island(kit).district];
      const turf = square ? local : kit.pick([local, local, 'grove', 'moor', 'glen']);
      kit.tile(turf, 0.2, -0.2, { grow: 0.1, round: 0.08 });
      // The neighbours paint the other half of the lines.
      const sides = square ? 2 : 3;
      const marks = square ? [-4, -2.4, -0.8, 0.8, 2.4, 4] : [-2.4, -0.8, 0.8, 2.4];
      const stripes = (w, h) => marks.flatMap(z => quad([-w, z - h], [-w, z + h], [w, z + h], [w, z - h]));
      const lane = stripes(0.05, 0.37), joints = stripes(0.1, 0.03);
      for (let side = 0; side < sides; side++) {
        kit.group({ turn: -side * (Math.PI / sides) }, () => {
          if (!square) paint(kit, 'lane', lane, [5.8, ROAD + 0.012, 0]);
          paint(kit, 'stone', joints, [square ? 5 : 5.05, ROAD + 0.186, 0], { shade: 0.7 });
        });
      }
      for (let i = 0; i < 6; i++) {
        const at = spot(kit.random(0, TAU), kit.random(1, 3.5), 0.012 + i * 0.002);
        const r = kit.random(0.55, 1.45);
        const rim = [[-1, 0], [-0.52, 0.5], [0.27, 0.68], [1, 0.2], [0.72, -0.4], [-0.66, -0.54]].map(([x, z]) => [x * r, z * r]);
        paint(kit, turf, rim.flatMap((p, j) => [p, rim[(j + 1) % rim.length], [0, 0]]), at, { turn: at[0], shade: i % 2 ? 1.1 : 0.91 });
      }
      // The wind sweeps the fallen leaves into little drifts.
      for (let i = 0; i < 16; i++) {
        const at = spot(kit.random(0, TAU), kit.random(0.8, 4.5), 0.03);
        paint(kit, `flower.${i % 3}`, [
          ...quad([-0.15, 0], [0, 0.09], [0.13, -0.04], [-0.03, -0.08]),
          ...quad([0.15, 0.1], [0.23, 0.24], [0.29, 0.16], [0.24, 0.08]),
          [-0.36, 0.13], [-0.34, 0.22], [-0.22, 0.16],
        ], at, { turn: i * 1.3 });
      }
      if (wild) {
        // Where nobody works, the ground has begun to open.
        if (kit.chance(0.42)) kit.group({ turn: -kit.pick([0, 1, 2]) * (Math.PI / 3) }, () => {
          const along = kit.random(-1.4, 1.4);
          const path = [4.8, 4.25, 3.95, 3.2, 2.85, 1.9].map((far, i) => [far, along + (i % 2 ? 0.35 : -0.28) * kit.random(0.3, 1.2)]);
          rift(kit, path, 0.29);
        });
        return;
      }
      // The small Agents map keeps its shared yard and straight path.
      if (!square) return;
      kit.post('path', [2.8, 0.035], [-0.8, 0, -0.8], { sides: 8, turn: Math.PI / 8 });
      kit.box('path', [1.3, 0.04, 3.4], [2.05, 0, 2.05], { turn: FRONT, shade: 0.98 });
      for (let i = 0; i < 3; i++) kit.box('path', [1.3, 0.012, 0.05], [1.4 + i * 0.66, 0.036, 1.4 + i * 0.66], { turn: FRONT, shade: 0.8 });
      // The same woods and power lines as on the far shore. Leave the two
      // front corners free for the agent's water tower and wall of lights.
      kit.group({ turn: FRONT }, () => {
        for (const side of [-1, 1]) {
          pine(kit, kit.random(0.94, 1.32), [side * 3.6, 0, -2.16]);
          pine(kit, 0.72, [side * 4.68, 0, -1.48]);
          kit.group({ at: [side * 2.49, 0, -3.75] }, () => maple(kit, kit.random(0.87, 1.26)));
          if (!centre) continue;
          kit.group({ at: [side * 4.68, 0, 0.22] }, () => bare(kit, 1.1));
          rift(kit, [[side * 1.42, 1.4], [side * 2.44, 2.36], [side * 3.2, 1.9], [side * 3.8, 2.27], [side * 4.48, 1.88]], 0.68);
        }
        if (!centre) return;
        kit.group({ at: [-3.88, 0, 1.75], turn: -FRONT }, pole);
        kit.group({ at: [-1.28, 0, 4.64], turn: -FRONT }, pole);
        lights(kit, [-3.88, 2.9, 1.75], [-1.28, 2.9, 4.64], 7, { sag: 0.5, size: 0.11 });
        kit.group({ at: [2.3, 0, 3.46], turn: 1.94, scale: 1.48 }, () => bike(kit, 'red'));
        carved(kit, 1.32, 1, [1.19, 0, 4.52]);
        pumpkin(kit, 0.91, [1.92, 0, 4.32]);
      });
    },

    // Steps down to the pavement, and a zebra crossing.
    bridge(kit, { length }) {
      for (const [edge, way] of [[0, 1], [length, -1]]) {
        for (let i = 0; i < 3; i++) kit.box('stone', [1.3, 0.24, 0.24], [0, -0.26 - i * 0.2, edge + way * (0.18 + i * 0.17)], { shade: 1.06 - i * 0.05 });
      }
      const stripes = [-0.54, -0.18, 0.18, 0.54].flatMap(x => quad([x - 0.1, 0.51], [x - 0.1, length - 0.51], [x + 0.1, length - 0.51], [x + 0.1, 0.51]));
      paint(kit, 'stripe', stripes, [0, ROAD + 0.02, 0]);
    },

    wild(kit, { room }) {
      const { district, front } = island(kit);
      const choices = room > 1.6 ? large : small;
      const draw = choices[Math.floor(((kit.random() + district / 3) % 1) * choices.length)];
      if (choices === small) draw(kit);
      else kit.group({ turn: front + kit.random(-0.42, 0.42) }, draw);
    },

    // The gate, in the oldest tree in town. One of the kids got there first.
    landmark(kit, { done }) {
      const { district } = island(kit);
      kit.post('kerb', [2.55, 0.12], [0, 0, 0], { sides: 18 });
      kit.post('ground', [2.42, 0.06], [0, 0.1, 0], { sides: 18, shade: 1.06 });
      kit.group({ at: [0, 0.16, 0], turn: FRONT }, () => {
        breach(kit, district, done);
        kit.post('rot', [1.5, 0.02], [0, 0, -0.1], { sides: 11 });
        kit.group({ at: [0, 0, -0.85] }, () => gateTree(kit, district));
        for (const path of [
          [[-0.3, 0.68, 0.15], [-0.65, 0.12, 0.7], [-0.4, 0.05, 1.5], [-0.8, 0.03, 2.2]],
          [[0.3, 0.68, 0.15], [0.3, 0.12, 1], [0.75, 0.05, 1.7], [0.5, 0.03, 2.3]],
          [[0.7, 0.3, -0.2], [1.35, 0.06, -0.1], [1.8, 0.05, -0.4], [2.35, 0.03, -0.1]],
          [[-0.7, 0.3, -0.2], [-1.4, 0.06, 0], [-1.85, 0.05, -0.4], [-2.35, 0.03, -0.1]],
        ]) {
          tendril(kit, path, 0.22);
          // A thread of heat runs along the tops of the roots.
          const vein = path.map(([x, y, z], i) => [x, y + 0.1 - i * 0.012, z + 0.04]);
          vein.slice(1).forEach((to, i) => kit.bar('vine', vein[i], to, 0.055, { lit: 'coal' }));
        }
        kit.light('gate', 4.2, [0, 1.3, 0.7], { strength: 0.9, halo: 2.6, day: 0.12, flicker: 0.12 });

        kit.group({ at: [1.4, 0, 0.45], turn: -0.22, scale: 1.18 }, () => monster(kit, (at, draw) => kit.moving(at, draw, (face, t) => {
          // It smells the air, and now and then it shows its teeth.
          const open = 0.6 + 0.4 * Math.sin(t * 0.55) * Math.cos(t * 0.21);
          face.scale.set(0.5 + open * 0.7, 0.5 + open * 0.7, 1.8 - open * 0.8);
          face.rotation.set(-0.3, Math.sin(t * 0.34) * 0.24, Math.sin(t * 0.27) * 0.12);
        })));
        kit.group({ at: [-1.45, 0, 1.05], turn: 0.95, scale: 1.3 }, () => {
          kid(kit, { clothes: 'bulb.3', skin: 'skin.0', pack: true, right: [-0.22, 0.52, 0.3], left: [0.27, 0.58, 0.12] });
          walkie(kit, [0.29, 0.58, 0.13]);
          torch(kit, [-0.22, 0.53, 0.28]);
          kit.ray('light', [1.7, 0.95], [-0.22, 0.53, 0.55], { tilt: -0.2, turn: 0.12, strength: 1.3, day: 0 });
        });
        // The lights that somebody strung up to talk to the other side.
        for (const side of [-1, 1]) {
          kit.bar('beam', [side * 2.3, 0, 0.35], [side * 2.3, 2.5, 0.35], 0.1);
          lights(kit, [side * 2.3, 2.42, 0.35], [side * 0.5, 3.05, -0.25], 6, { sag: 0.4, size: 0.105 });
        }
        lights(kit, [-0.5, 3.05, -0.25], [0.5, 3.05, -0.25], 3, { sag: 0.16, size: 0.105 });
      });
    },

    // Pumpkins that somebody carved, one for each merge.
    keepsake(kit, { index }) {
      kit.box('crop', [0.8, 0.34, 0.6], [0, 0, 0], { round: 0.05 });
      for (const x of [-0.2, 0.2]) kit.box('crop', [0.05, 0.36, 0.62], [x, 0, 0], { shade: 0.7 });
      carved(kit, 1.18, index, [0, 0.33, 0]);
      kit.light('flame', 1.3, [0, 0.4, 0.6], { strength: 0.8, halo: 0.5, day: 0, flicker: 0.15 });
    },

    // A lot that is pegged out, and the table where the party makes its plan.
    site(kit) {
      const corners = [[-1.6, 1.35], [1.5, 1.35], [1.5, -1.35], [-1.6, -1.35]];
      kit.post('soil', [2.82, 0.05], [0, 0, 0], { sides: 8, turn: Math.PI / 8, shade: 0.8 });
      for (let i = 0; i < 7; i++) kit.ball('soil', [0.24, 0.12, 0.2], spot(i * 0.62 + 2.3, 2.2, 0.03), { detail: 0, shade: 0.95 });
      corners.forEach(([x, z], i) => {
        kit.box('wood', [0.1, 0.8, 0.1], [x, 0, z]);
        kit.box('planning', [0.16, 0.14, 0.16], [x, 0.72, z], { glow: 0.6 });
        const [nx, nz] = corners[(i + 1) % 4];
        kit.bar('planning', [x, 0.6, z], [nx, 0.6, nz], 0.04, { glow: 0.4 });
      });
      kit.group({ at: [1.9, 0, 1.9], turn: FRONT }, () => {
        kit.shade([2.3, 1.7], [0, 0.05, 0], 0.4);
        for (const [x, z] of [[-0.62, 0.34], [0.62, 0.34], [0.62, -0.34], [-0.62, -0.34]]) kit.box('beam', [0.08, 0.5, 0.08], [x, 0, z]);
        kit.box('wood', [1.5, 0.07, 0.92], [0, 0.5, 0]);
        // The map, and who is on it.
        kit.box('cloth.0', [1.02, 0.015, 0.68], [0.06, 0.57, 0.02], { glow: 0.3 });
        kit.bar('red', [-0.3, 0.59, 0.2], [0.1, 0.59, -0.06], 0.035);
        kit.bar('red', [0.1, 0.59, -0.06], [0.42, 0.59, 0.12], 0.035);
        [[-0.3, 0.2], [-0.12, 0.14], [0.12, -0.08], [0.42, 0.12]].forEach(([x, z], i) => kit.cone(`bulb.${i}`, [0.06, 0.18], [x, 0.58, z], { sides: 6, glow: 0.3 }));
        for (const [x, turn] of [[-0.56, 0.5], [-0.3, 0]]) kit.box('red', [0.28, 0.24, 0.03], [x, 0.57, -0.34], { turn });
        kit.light('planning', 3, [0, 1.4, 0], { strength: 0.9, halo: 1.5, day: 0.05 });
      });
      // The die is still in the air.
      kit.moving({ at: [1.9, 1.75, 1.9] }, die => {
        die.ball('planning', 0.42, [0, 0, 0], { detail: 0, glow: 0.35 });
      }, (die, t) => {
        die.rotation.set(Math.sin(t * 0.37) * 1.2, t * 0.6, 0);
        die.position.y = Math.sin(t * 0.9) * 0.1;
      });
    },

    hall,

    // The power company sent its truck, and somebody goes up in the bucket.
    works(kit, { level }) {
      const top = builtTo[level - 1];
      for (const x of [-1.6, -0.25, 1.1]) for (const z of [2.15, 2.65]) kit.box('metal', [0.07, top + 0.4, 0.07], [x, 0, z], { shade: 1.15 });
      for (let y = 0.95; y < top; y += 1.05) {
        kit.box('timber', [2.95, 0.07, 0.62], [-0.25, y, 2.4]);
        kit.box('metal', [2.75, 0.05, 0.05], [-0.25, y + 0.45, 2.66], { shade: 1.15 });
        kit.bar('metal', [-1.6, y - 0.9, 2.68], [-0.25, y, 2.68], 0.05, { shade: 1.15 });
      }
      const ladder = Math.min(top, 2);
      for (const x of [0.62, 0.92]) kit.bar('timber', [x, 0, 3.05], [x, ladder, 2.7], 0.06);
      for (let i = 1; i < 6; i++) kit.box('timber', [0.3, 0.05, 0.05], [0.77, (i / 6) * ladder, 3.05 - (i / 6) * 0.35]);
      kit.group({ at: [2.15, 0, -2.2], turn: TURN + FRONT }, () => {
        kit.shade([1.8, 3.4], [0, 0.05, 0], 0.4);
        truck(kit, 'truck', 2.5);
        kit.box('truck', [0.94, 0.4, 1.2], [0, 0.42, -0.62], { shade: 0.94 });
        kit.post('metal', [0.26, 0.3], [0, 0.82, -0.7], { sides: 8 });
        kit.moving({ at: [0, 1.08, -0.7] }, boom => {
          // Up, over the roof of the hall, and a little down again.
          const [elbow, end] = [[0, top - 0.15, 0.95], [0, top + 0.55, -1.5]];
          boom.bar('truck', [0, 0, 0], elbow, 0.17);
          boom.bar('truck', elbow, end, 0.13, { shade: 1.08 });
          boom.ball('metal', 0.14, elbow, { detail: 0 });
          boom.group({ at: [0, end[1] - 0.5, end[2] - 0.3] }, () => {
            boom.post('trim', [0.3, 0.46, 0.34], [0, 0, 0], { sides: 8 });
            boom.post('red', [0.35, 0.07], [0, 0.42, 0], { sides: 8 });
            boom.group({ at: [0, 0.12, 0], turn: Math.PI }, () => {
              boom.post('vest', [0.17, 0.36, 0.13], [0, 0.2, 0], { sides: 7 });
              boom.ball('skin.0', 0.17, [0, 0.68, 0], { detail: 0 });
              boom.dome('helmet', [0.2, 0.18], [0, 0.72, 0], { sides: 8, detail: 2 });
              boom.bar('vest', [0.14, 0.5, 0.02], [0.2, 0.52, 0.34], 0.09);
            });
            boom.ball('ember', 0.1, [-0.2, 0.62, -0.46], { detail: 0, glow: 1, blink: 0.6 });
          });
        }, (boom, t) => {
          boom.rotation.y = Math.sin(t * 0.23) * 0.42;
          boom.rotation.x = Math.sin(t * 0.17 + 1) * 0.05;
        });
      });
    },

    // The water tower, with a torch that goes around it.
    tower(kit) {
      kit.shade([3, 3], [0, 0.05, 0], 0.4);
      const leg = (i, y) => spot((i * TAU) / 5 + 0.4, 1.02 - y * 0.07, y);
      for (let i = 0; i < 5; i++) {
        kit.bar('metal', leg(i, 0), leg(i, 3.7), 0.13);
        for (const y of [1.2, 2.5]) kit.bar('metal', leg(i, y), leg(i + 1, y), 0.07);
        kit.bar('metal', leg(i, 0.1), leg(i + 1, 1.2), 0.045);
        kit.bar('metal', leg(i, 1.2), leg(i + 1, 2.5), 0.045);
      }
      kit.post('metal', [0.15, 3.7], [0, 0, 0], { shade: 0.86 });
      kit.spun('tank', [[0.24, 3.4], [0.94, 3.72], [1.08, 3.95], [1.08, 5.05]], [0, 0, 0], { sides: 14 });
      kit.cone('red', [1.24, 0.72], [0, 5.02, 0], { sides: 14 });
      kit.ball('trim', 0.1, [0, 5.78, 0], { detail: 0 });
      kit.post('reviewing', [1.1, 0.3], [0, 4.5, 0], { sides: 14, glow: 0.75 });
      kit.post('wood', [1.36, 0.08], [0, 3.86, 0], { sides: 14 });
      for (let i = 0; i < 9; i++) kit.bar('metal', spot(i * 0.7, 1.3, 3.94), spot(i * 0.7, 1.3, 4.24), 0.045);
      kit.ring('metal', [1.3, 0.055], [0, 4.25, 0], { sides: 14 });
      kit.light('reviewing', 2.8, [0, 4, 0], { strength: 0.7, halo: 1.6, day: 0.3 });
      kit.moving({ at: [0, 4.2, 0] }, torch => {
        torch.post('walkie', [0.15, 0.3, 0.2], [0, 0.02, 1.3], { tilt: TURN + 0.35, sides: 8 });
        torch.ball('reviewing', 0.17, [0, -0.09, 1.62], { detail: 1, glow: 1 });
        torch.ray('reviewing', [10.5, 3.6], [0, -0.05, 1.55], { tilt: 0.42, strength: 1.05, day: 0.9 });
      }, (torch, t) => {
        torch.rotation.y = t * 0.4;
      });
    },

    // The wall that talks. Its light goes from letter to letter: R, U, N.
    signal(kit) {
      kit.pulse('waiting', 3.3, [0.5, 0.12, 0.4]);
      // A step forward, so that a tree at the edge of the lot does not hide it.
      kit.group({ at: [0.5, 0, 0.4], turn: FRONT }, () => {
        const [wide, tall, foot] = [2.9, 2.35, 1.05];
        for (const side of [-1, 1]) {
          kit.box('beam', [0.15, foot + tall + 0.1, 0.15], [side * wide * 0.5, 0, -0.05]);
          kit.bar('beam', [side * wide * 0.5, 1.5, -0.1], [side * wide * 0.5, 0, -0.75], 0.1);
        }
        kit.box('paper', [wide, tall, 0.1], [0, foot, 0]);
        for (let i = -3; i <= 3; i++) kit.box('paper', [0.12, tall, 0.11], [i * 0.4, foot, 0], { shade: 0.9 });
        // A frame that shines, so the wall can be seen from the other end of town.
        for (const y of [foot - 0.06, foot + tall - 0.06]) kit.box('waiting', [wide + 0.24, 0.13, 0.17], [0, y, 0], { glow: 1 });
        for (const side of [-1, 1]) kit.box('waiting', [0.13, tall, 0.17], [side * (wide * 0.5 + 0.055), foot, 0], { glow: 1 });
        const place = {};
        ['ABCDEFGH', 'IJKLMNOPQ', 'RSTUVWXYZ'].forEach((row, line) => {
          const y = foot + tall - 0.76 - line * 0.74;
          const from = -(row.length - 1) * 0.155;
          kit.bar('wire', [-wide * 0.47, y + 0.52, 0.09], [wide * 0.47, y + 0.52, 0.09], 0.03);
          [...row].forEach((letter, i) => {
            const x = from + i * 0.31;
            place[letter] = [x, y + 0.42];
            write(kit, letter, [x - 0.08, y, 0.08], 0.29, 'brow');
            kit.ball(`bulb.${(i + line) % 4}`, [0.05, 0.07, 0.05], [x, y + 0.43, 0.1], { detail: 0, glow: 0.35 });
          });
        });
        kit.moving({ at: [0, 0, 0.16] }, bulb => {
          bulb.ball('waiting', [0.15, 0.2, 0.12], [0, 0, 0], { glow: 1 });
          bulb.light('waiting', 2.4, [0, 0, 0.3], { strength: 0.8, halo: 1.1, day: 0.8 });
        }, (bulb, t) => {
          // A second and a half for each letter, and then a rest.
          const [letter, share] = [Math.floor(t / 1.5) % 5, (t / 1.5) % 1];
          const [x, y] = place['RUN'[letter]] ?? place.U;
          bulb.position.set(x, y, 0);
          bulb.scale.setScalar(letter > 2 ? 0.001 : Math.min(1, Math.sin(share * Math.PI) * 2.4) + 0.001);
        });
      });
      kit.post('tyre', [0.24, 0.16, 0.18], [1.2, 0, 1.1], { sides: 8 });
      kit.ball('waiting', 0.18, [1.2, 0.26, 1.1], { glow: 1 });
      kit.light('waiting', 8.5, [1.2, 0.45, 1.1], { strength: 1.3, halo: 1.7, day: 0.3, flicker: 0.1 });
    },

    // Packed and ready to go: the string of lights is up, and the box is on the bike.
    bunting(kit) {
      const poles = [[-2.2, 2.6], [0.45, 3.15], [3, 2.35], [3.05, -0.2]];
      poles.forEach(([x, z], i) => {
        kit.bar('beam', [x, 0, z], [x, 2.5, z], 0.1);
        kit.ball('ready', 0.17, [x, 2.6, z], { detail: 1, glow: 0.9 });
        const next = poles[i + 1];
        if (!next) return;
        wire(kit, [x, 2.42, z], [next[0], 2.42, next[1]], 6, 0.5, (at, k) => {
          const hang = [at[0], at[1] - 0.2, at[2]];
          if (k % 2) kit.ball('ready', [0.15, 0.2, 0.15], hang, { detail: 1, glow: 0.9 });
          else kit.ball(`bulb.${(i + k / 2) % 4}`, [0.1, 0.14, 0.1], hang, { detail: 0, glow: 0.9 });
          if (k === 2 || k === 5) kit.light('ready', 2.6, [at[0], 1.4, at[2]], { strength: 0.8, halo: 0.9, day: 0.05 });
        });
      });
      kit.light('ready', 4.4, [0.6, 1, 3], { strength: 0.6, day: 0.05 });
      kit.group({ at: [1.55, 0, 2.65], turn: -FRONT * 0.6, scale: 1.25 }, () => {
        bike(kit, 'ready');
        kit.box('box', [0.36, 0.3, 0.34], [0, 0.52, -0.42]);
        kit.box('trim', [0.09, 0.31, 0.35], [0, 0.52, -0.42]);
      });
    },

    // Pumpkins under the flag, because it is worth a party.
    flag(kit) {
      kit.group({ at: [2.1, 0, 2.1] }, () => {
        kit.post('stone', [0.5, 0.2, 0.42], [0, 0, 0], { sides: 8 });
        kit.post('trim', [0.07, 4.7, 0.05], [0, 0.15, 0]);
        kit.ball('bulb.1', 0.13, [0, 4.92, 0], { detail: 1 });
        kit.flag('done', [1.6, 1.15], [0.04, 3.6, 0.02], { turn: FRONT });
        kit.light('done', 3, [0, 2, 0], { strength: 0.6, day: 0 });
        kit.group({ turn: FRONT }, () => {
          for (const [i, [x, z, size]] of [[-0.62, 0.1, 0.85], [0.6, 0.2, 0.95], [0.02, 0.72, 0.72]].entries()) carved(kit, size, i, [x, 0, z]);
        });
        kit.light('flame', 1.8, [0.4, 0.4, 0.5], { strength: 0.7, day: 0, flicker: 0.15 });
      });
    },

    // It opened under the house. When a run is only over, and did not fail, there is no fire and nothing comes out.
    ruin(kit, { level, state }) {
      const failed = state === 'failed';
      const size = 0.74 + level * 0.06;
      kit.shade([5, 4.8], [0.1, 0.05, 0.1], 0.5);
      kit.post('soil', [2.5, 0.05], [0, 0, 0], { sides: 9, shade: 0.7 });
      kit.group({ at: [0, 0.05, 0], turn: FRONT }, () => {
        const torn = [[0.1, -1.7], [-0.2, -0.9], [0.15, -0.1], [-0.15, 0.7], [0.25, 1.3], [-0.1, 1.9], [0.15, 2.7]];
        rift(kit, torn, failed ? 1 : 0.6, state);
        for (const side of [-1, 1]) {
          // Each half leans away from the other.
          kit.group({ at: [side * 1.02, -0.12, -0.25], lean: side * -0.27, tilt: 0.07, scale: size }, () => {
            kit.box('wall', [1.3, 1.5, 1.7], [0, 0, 0], { shade: 0.86 });
            for (const y of [0.4, 0.8, 1.2]) kit.box('wall', [1.32, 0.03, 1.73], [0, y, 0], { shade: 0.7 });
            kit.box('brow', [0.05, 1.3, 1.5], [side * -0.65, 0.12, 0]);
            pitched(kit, [side * 0.06, 1.5, 0], [1.2, 1.7], 0.95, { over: 0.14 });
            kit.box('brow', [0.46, 0.54, 0.05], [side * 0.12, 0.62, 0.86]);
            for (const lean of [0.35, -0.3]) kit.box('wood', [0.64, 0.11, 0.05], [side * 0.12, 0.84, 0.9], { lean });
            // What held it together.
            for (const [y, z, long] of [[0.75, 0.6, 0.5], [0.8, -0.2, 0.36], [1.5, 0.75, 0.44], [1.95, 0.42, 0.6], [2.4, 0.04, 0.42]]) kit.bar('wood', [side * -0.5, y, z], [side * (-0.66 - long), y - 0.1, z + 0.06], 0.09);
          });
        }
        kit.group({ at: [-1.5, 1.7 * size, -0.4], lean: 0.42 }, () => kit.box('brick', [0.34, 1.1 * size, 0.34]));
        if (failed) {
          for (const [side, z, tall, far] of [[-1, 0.75, 1.9, 1.15], [1, 0.6, 1.75, 1.2], [-1, 1.5, 0.75, 1], [1, 1.55, 0.6, 1.15]]) {
            tendril(kit, [[side * 0.1, 0, z], [side * 0.05, tall * 0.7 * size, z + 0.1], [side * far * 0.45, tall * size, z - 0.05], [side * far, tall * 0.92 * size, z - 0.25], [side * far * 1.25, tall * 0.55 * size, z + 0.05]], 0.22);
          }
          kit.light('gate', 4.8, [0, 0.7, 1.1], { strength: 1.1, halo: 2.2, day: 0.15, flicker: 0.12 });
        }
        for (let i = 0; i < 7; i++) kit.box(i % 3 ? 'wood' : 'wall', [kit.random(0.4, 0.8), 0.07 + i * 0.004, 0.17], [(i % 2 ? 1 : -1) * kit.random(0.6, 1.9), 0.04, kit.random(1.1, 1.8)], { turn: kit.random(0, 3), shade: 0.86 });
        for (const side of [-1, 1]) {
          kit.group({ at: [side * 0.86, -0.05, 2.75], turn: side * 0.2 }, () => {
            for (const foot of [-0.55, 0.55]) for (const lean of [-0.24, 0.24]) kit.box('trim', [0.07, 0.85, 0.07], [foot, 0, lean * 0.9], { tilt: -lean });
            for (const y of [0.32, 0.62]) {
              kit.box(failed ? 'failed' : 'clearing', [1.45, 0.2, 0.06], [0, y, 0.12], { glow: failed && 0.25 });
              for (const along of [-0.45, 0, 0.45]) kit.box('trim', [0.15, 0.2, 0.065], [along, y, 0.122]);
            }
            if (failed) kit.ball('failed', 0.1, [0, 0.9, 0.1], { detail: 0, glow: 1, blink: 0.5 });
          });
        }
      });
    },

    home(kit, { index, awake }) {
      kit.shade([1.8, 1.8], [0, 0.05, 0], 0.34);
      const shelter = (index + island(kit).district + kit.pick([0, 1, 2])) % 3;
      if (shelter === 0) {
        // A tent in the yard.
        kit.gable('crew', [1.1, 0.95, 1.15], [0, 0, 0], { turn: TURN });
        kit.gable('crew', [1.14, 0.1, 0.2], [0, 0.88, 0], { turn: TURN, shade: 0.8 });
        kit.gable('brow', [0.04, 0.66, 0.6], [0, 0.02, 0.55], { turn: TURN, lit: awake });
        for (const side of [-1, 1]) kit.bar('wire', [side * 0.55, 0.12, 0.5], [side * 0.78, 0, 0.66], 0.035);
      } else if (shelter === 1) {
        // A caravan with a round back.
        kit.box('trim', [0.86, 0.62, 1.3], [0, 0.16, 0], { round: 0.16 });
        kit.box('crew', [0.9, 0.2, 1.24], [0, 0.3, 0]);
        kit.box('glass', [0.5, 0.2, 0.05], [0, 0.54, 0.63], { lit: awake });
        for (const z of [-0.3, 0.28]) kit.box('glass', [0.05, 0.18, 0.34], [0.43, 0.54, z], { lit: awake });
        for (const side of [-1, 1]) wheel(kit, [side * 0.4, 0.17, 0], 0.17);
        kit.bar('metal', [0, 0.2, 0.6], [0, 0.12, 0.92], 0.06);
      } else {
        // The den: a shed with the aerial of its radio.
        kit.box('wood', [0.98, 0.66, 0.86], [0, 0, -0.05]);
        kit.box('crew', [1.2, 0.09, 1.16], [0, 0.72, -0.02], { tilt: 0.2 });
        kit.box('crew', [0.36, 0.52, 0.05], [-0.2, 0, 0.39]);
        kit.box('glass', [0.26, 0.24, 0.05], [0.26, 0.28, 0.39], { lit: awake });
        kit.box('glass', [0.05, 0.24, 0.3], [0.49, 0.28, -0.05], { lit: awake });
        kit.bar('metal', [0.36, 0.7, -0.3], [0.36, 1.5, -0.3], 0.045);
        for (const y of [1.2, 1.4]) kit.box('metal', [0.42, 0.04, 0.04], [0.36, y, -0.3]);
      }
      kit.bar('beam', [0.72, 0, 0.5], [0.72, 0.7, 0.5], 0.055);
      kit.box('light', [0.13, 0.17, 0.13], [0.72, 0.68, 0.5], { lit: awake });
      if (awake) kit.light('light', 1.7, [0.45, 0.5, 0.75], { strength: 0.9, halo: 0.42, day: 0 });
    },

    worker(kit, { role, index }) {
      if (role === 'clearer') {
        // From the laboratory, in a suit that lets nothing in.
        for (const side of [-1, 1]) {
          kit.post('suit', [0.095, 0.3], [side * 0.105, 0.04, 0], { sides: 6 });
          kit.box('tyre', [0.16, 0.09, 0.26], [side * 0.105, 0, 0.03]);
          kit.bar('suit', [side * 0.2, 0.6, 0], [side * 0.29, 0.34, 0.12], 0.13, { sides: 6 });
          kit.ball('tyre', 0.075, [side * 0.29, 0.32, 0.13], { detail: 0 });
        }
        kit.post('suit', [0.27, 0.42, 0.2], [0, 0.26, 0], { sides: 8 });
        kit.post('vest', [0.265, 0.07], [0, 0.42, 0], { sides: 8 });
        kit.ball('suit', [0.23, 0.25, 0.22], [0, 0.84, 0]);
        kit.box('brow', [0.27, 0.16, 0.08], [0, 0.78, 0.17], { round: 0.03 });
        for (const side of [-0.09, 0.09]) kit.post('vest', [0.075, 0.38], [side, 0.36, -0.24], { sides: 6 });
        kit.bar('metal', [0.29, 0.28, 0.02], [0.27, 0.56, 0.62], 0.055);
      } else if (role === 'reviewer') {
        // The one with the glasses holds the torch.
        kid(kit, { clothes: 'reviewing', style: 'bob', left: [0.24, 0.4, 0.24] });
        for (const side of [-1, 1]) kit.ring('brow', [0.068, 0.035], [side * 0.085, 0.74, 0.205], { tilt: TURN, sides: 8 });
        torch(kit, [0.24, 0.4, 0.24]);
      } else if (index === 0) {
        kid(kit, { style: 'cap', pack: true, left: [0.27, 0.56, 0.16] });
        walkie(kit, [0.29, 0.56, 0.17]);
      } else if (index === 1) {
        kid(kit, { style: 'curls', pack: true, right: [-0.18, 0.36, 0.2], left: [0.18, 0.36, 0.2] });
        kit.box('box', [0.34, 0.24, 0.26], [0, 0.32, 0.29]);
      } else {
        kid(kit, { style: 'bob', left: [0.25, 0.4, 0.2] });
        kit.bar('wood', [0.25, 0.36, 0.1], [0.25, 0.58, 0.5], 0.06).box('metal', [0.1, 0.2, 0.1], [0.25, 0.5, 0.5]);
      }
    },

    // The laboratory cleans up after itself.
    wagon(kit, { cargo }) {
      kit.group({ at: [0, ROAD, 0] }, () => {
        truck(kit, 'suit', 3.1);
        kit.box('vest', [1.08, 0.08, 1.76], [0, 0.46, -0.6]);
        kit.box('metal', [1, 0.06, 1.8], [0, 0.42, -0.6]);
        for (const side of [-1, 1]) kit.box('suit', [0.06, 0.26, 1.8], [side * 0.5, 0.46, -0.6]);
        for (const z of [-1.5, 0.28]) kit.box('suit', [1.02, z > 0 ? 0.5 : 0.26, 0.06], [0, 0.46, z]);
        kit.box('light', [0.5, 0.1, 0.14], [0, 1.14, 0.72], { glow: 1, blink: 0.9 });
        kit.ray('light', [3, 1.5], [0, 0.35, 1.5], { tilt: 0.1, strength: 0.8, day: 0 });
        kit.light('light', 2.2, [0, 0.8, 0.4], { strength: 0.5, halo: 0.7, day: 0.1 });
        if (cargo === 'rubble') {
          for (let i = 0; i < 11; i++) {
            const size = kit.random(0.22, 0.42);
            kit.box(['wood', 'wall', 'brick', 'roof'][i % 4], [size * 1.3, size * 0.45, size], [kit.random(-0.28, 0.28), 0.5 + (i > 6 ? 0.2 : 0), kit.random(-1.25, 0)], { turn: i, tilt: 0.3 });
          }
          tendril(kit, [[-0.4, 0.5, -1.2], [0, 1, -0.7], [0.45, 0.6, -0.2]], 0.12);
        } else if (cargo === 'keepsake') {
          kit.group({ at: [0, 0.48, -0.62], scale: 0.98 }, () => kit.part('keepsake', { index: 0 }));
        } else {
          for (const [x, z] of [[-0.24, -1.1], [0.22, -1.05]]) kit.post('vest', [0.17, 0.44], [x, 0.48, z], { sides: 8 });
          for (const [x, z] of [[-0.24, -0.45], [0.2, -0.3]]) kit.cone('vest', [0.15, 0.4], [x, 0.48, z], { sides: 7 });
        }
      });
    },

    roamer(kit, { index }) {
      kit.group({ at: [0, ROAD, 0] }, () => {
        if (index % 3 === 1) {
          // The last bus home.
          bus(kit, true);
          kit.ray('light', [3.6, 1.8], [0, 0.4, 1.65], { tilt: 0.1, strength: 0.8, day: 0 });
        } else if (index % 3 === 2) {
          // It follows the bikes. It keeps its distance.
          kit.group({ tilt: 0.12, scale: 0.86 }, () => monster(kit));
          kit.light('seep', 2, [0, 0.5, 0], { strength: 0.8, day: 0 });
        } else {
          // Three of them on their way home, with one light between them.
          [[0, 1, 'cap', 'bulb.3'], [-0.36, -0.15, 'curls', 'bulb.1'], [0.34, -0.7, 'bob', 'bulb.2']].forEach(([x, z, style, clothes], i) => {
            kit.group({ at: [x, 0, z] }, () => {
              bike(kit, ['red', 'denim', 'bulb.1'][i]);
              kit.group({ at: [0, 0.3, -0.12], tilt: 0.12 }, () => kid(kit, { style, clothes, skin: `skin.${i}`, pack: i === 1, right: [-0.18, 0.42, 0.34], left: [0.18, 0.42, 0.34] }));
            });
          });
          kit.ball('light', 0.07, [0, 0.6, 1.42], { detail: 0, lit: true });
          kit.ray('light', [3.2, 1.6], [0, 0.55, 1.45], { tilt: 0.14, strength: 0.9, day: 0 });
          kit.light('light', 1.8, [0, 0.5, 0.2], { strength: 0.5, day: 0 });
        }
      });
    },
  },
};
