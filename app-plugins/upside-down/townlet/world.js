// Upside Down: a small town in the autumn of 1983, and the same town gone wrong.
// The drawing never changes. By day, creeper and a few cracks have got hold of the empty lots.
// When night falls the creeper is black and something glows down in the cracks, and whoever is
// at work keeps the lights on.
// Only the sides that face the viewer (+x and +z) get doors and windows.
import { blown, crate, drawPlanLines as draft, gabled, GLOW, patch, solid } from '/js/townlet-draft.js';
import { dapple } from '/js/townlet-ground.js';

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

/** A maple in its autumn colours. */
function maple(kit, size) {
  kit.group({ at: [0, 0.001, 0], scale: size, sway: 0.016 }, () => {
    kit.post('trunk', [0.13, 1.2, 0.08], [0, 0, 0], { sides: 5 });
    for (const angle of [0.3, 2.5, 4.4]) kit.bar('trunk', [0, 0.85, 0], spot(angle, 0.42, 1.35), 0.07);
    kit.ball('leaf', [0.72, 0.62, 0.72], [0, 1.75, 0]);
    kit.ball('leaf', [0.46, 0.4, 0.46], [0.46, 1.42, 0.3], { detail: 0, shade: 0.93 });
    kit.ball('leaf', [0.44, 0.38, 0.44], [-0.4, 1.46, 0.36], { detail: 0, shade: 1.06 });
    kit.ball('leaf', [0.42, 0.34, 0.42], [0.14, 2.2, -0.1], { detail: 0, shade: 1.12 });
  });
  kit.post('leaf', [0.62 * size, 0.03], [0.1, 0, 0.14], { sides: 7, shade: 0.92 });
}

/** A tree that has lost all of its leaves. They lie around it. */
function bare(kit, size) {
  kit.group({ at: [0, 0.001, 0], scale: size, sway: 0.012 }, () => {
    kit.spun('trunk', [[0.24, 0], [0.13, 0.22], [0.1, 1.2], [0.03, 2.35]], [0, 0, 0], { sides: 5 });
    for (let i = 0; i < 5; i++) {
      const [angle, y] = [i * 2.4 + 0.4, 0.8 + i * 0.27];
      const long = 0.86 - i * 0.12;
      const tip = spot(angle, long, y + long * 0.8);
      kit.bar('trunk', [0, y, 0], tip, 0.075 - i * 0.008);
      const from = between([0, y, 0], tip, 0.55);
      kit.bar('trunk', from, [from[0] + Math.cos(angle + 0.9) * 0.34, from[1] + 0.42, from[2] + Math.sin(angle + 0.9) * 0.34], 0.045);
    }
  });
  for (let i = 0; i < 3; i++) kit.ball('leaf', [0.34, 0.09, 0.3], spot(i * 2.1 + 0.5, 0.3 * size, 0.01), { detail: 0, shade: 0.9 + i * 0.08 });
}

/** The oldest tree in town, with the gate in its trunk. It faces +z. */
function gateTree(kit) {
  kit.spun('trunk', [[1.35, 0], [1.02, 0.25], [0.88, 0.8], [0.8, 2.1], [0.6, 3], [0.42, 3.7], [0.1, 4.3]], [0, 0, 0], { sides: 9 });
  for (const angle of [0.1, 0.75, 2.4, 3.1]) kit.bar('trunk', spot(angle, 0.8, 0.45), spot(angle, 1.75, -0.06), 0.34, { sides: 5, shade: 0.92 });
  for (const [i, [angle, y, far, up]] of [[0.2, 2.6, 1.9, 1.2], [2.94, 2.6, 1.95, 1.1], [3.9, 3, 1.5, 1.5], [5.5, 3.1, 1.5, 1.4], [1.6, 3.3, 0.8, 1.5]].entries()) {
    const [elbow, tip, twig] = [spot(angle, far * 0.55, y + up * 0.3), spot(angle + 0.2, far, y + up), spot(angle - 0.45, far * 0.95, y + up * 0.7)];
    kit.bar('trunk', [0, y - 0.15, 0], elbow, 0.34, { sides: 5 });
    kit.bar('trunk', elbow, tip, 0.17, { sides: 5 });
    kit.bar('trunk', elbow, twig, 0.12);
    // What is left of its leaves.
    kit.ball(`leaf.${i % 2}`, [0.74, 0.34, 0.66], [tip[0], tip[1] + 0.12, tip[2]], { shade: 0.94 + i * 0.04 });
    kit.ball('leaf.1', [0.5, 0.24, 0.46], twig, { detail: 0, shade: 0.9 + i * 0.05 });
  }
  kit.ball('leaf.0', [0.95, 0.42, 0.85], [0, 5.1, -0.1], { shade: 1.08 });
  // The wound in its trunk: the lips, what burns behind them, and the sinews across.
  const lens = (wide, tall) => Array.from({ length: 14 }, (_, i) => {
    const across = Math.cos((i / 14) * TAU);
    return [across * Math.sqrt(Math.abs(across)) * wide, Math.sin((i / 14) * TAU) * tall];
  });
  kit.slab('flesh', lens(0.74, 1.2), 0.2, [0, 1.42, 0.76], { tilt: TURN - 0.05 });
  kit.slab('gate', lens(0.55, 1), 0.06, [0, 1.42, 0.95], { tilt: TURN - 0.05, glow: 0.85 });
  kit.slab('heat', lens(0.2, 0.68), 0.04, [0, 1.42, 1], { tilt: TURN - 0.05, glow: 1 });
  for (const [left, right] of [[2.05, 1.86], [1.62, 1.8], [1.4, 1.2], [0.98, 1.12]]) {
    const lip = y => 0.6 * (1 - (y - 1.42) ** 2) ** 0.75;
    kit.bar('flesh', [-lip(left), left, 1.02], [lip(right), right, 1.02], 0.055);
  }
  tendril(kit, [[-0.6, 1.9, 0.8], [-0.82, 2.6, 0.5], [-0.5, 3.2, 0.45], [-0.7, 3.8, 0.2]], 0.17);
  tendril(kit, [[0.6, 1.8, 0.8], [0.86, 2.3, 0.35], [0.66, 3, 0.35], [0.2, 3.5, 0.42]], 0.16);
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
}

const small = [
  kit => maple(kit, kit.random(0.86, 1.14)),
  kit => maple(kit, kit.random(0.72, 0.95)),
  kit => bare(kit, kit.random(0.85, 1.1)),
  kit => bare(kit, kit.random(0.7, 0.95)),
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

/** The ground, torn open along these points and widest in the middle. By night something seeps out, dimly: bright red is for a run that failed. */
function rift(kit, points, wide = 0.3, color = 'crack', look = { lit: 'seep' }) {
  const banks = grow => points.map(([x, z], i) => {
    const [[fromX, fromZ], [toX, toZ]] = [points[i - 1] ?? points[i], points[i + 1] ?? points[i]];
    const half = (wide / 2) * (0.1 + Math.sin((i / (points.length - 1)) * Math.PI)) + grow;
    const share = half / Math.hypot(toX - fromX, toZ - fromZ);
    const [dx, dz] = [(fromZ - toZ) * share, (toX - fromX) * share];
    return [[x + dx, z + dz], [x - dx, z - dz]];
  });
  for (const [paint, height, grow, shine] of [['rot', 0.035, 0.09, {}], [color, 0.05, 0, look]]) {
    const at = banks(grow);
    at.slice(1).forEach(([left, right], i) => kit.slab(paint, [at[i][0], left, right, at[i][1]], height, [0, 0, 0], shine));
  }
}

/** What stands on empty land where there is room for more than a tree. */
const large = [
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
    kit.box('trim', [2.36, 0.06, 0.56], [-0.45, 1.46, 1.12]);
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
        for (const side of [-0.36, 0.36]) kit.box('trim', [0.07, 3.16, 0.24], [side, -0.03, 0]);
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

export const agents = {
  scale: 1.18,
  backdrop: time => time === 'night' ? `url("${new URL('../storm.webp', import.meta.url)}") center top / cover no-repeat` : '',
  verge(kit) {
    rift(kit, [[-.85, 4.1], [1.76, 3.35], [2.1, 3.6], [3.7, 1.8], [4, -.44]], .35);
    for (const x of [-3.88, -.58]) kit.post('trunk', [.08, 1.8], [x, 0, 2]);
    lights(kit, [-3.88, 1.8, 2], [-.58, 1.8, 2], 6);
  },
};

export default {
  around: 'land',
  air: { day: 'petals', night: 'sparks' },
  light: { from: [-0.52, 0.62, 0.56] },
  day: {
    ground: '#a9a75f', meadow: '#bab66f', soil: '#7d5d47', rock: '#a39c8d', sand: '#cfc39c', path: '#d8ceb4',
    leaf: ['#cf6f2c', '#b5402b', '#dc9f36', '#a56a33'], trunk: '#5b4637', crop: '#d9b65c', flower: ['#dd7b2e', '#c03f2b', '#e6b040'],
    water: '#c8ab60', shallow: '#8a847a', deep: '#a18a4b', foam: '#fff7e0',
    wall: ['#f4ead0', '#c6d4c4', '#e9c99b', '#bdcbd7'], beam: '#5b4434', wood: '#a57b52', stone: '#bbb3a3', door: '#8a3b2c', glass: '#5c7683', metal: '#757c82',
    roof: ['#8e4a37', '#46606c', '#6d5948', '#7a6a3c'], cloth: ['#f3ead4', '#d9a25a', '#8aa3ad'],
    light: '#ffd98a', smoke: '#f1eadb', sun: '#ffe9c4', sky: '#dcdccb', haze: '#eadfc3', accent: '#e8434f',
    // Pale, so that the outline of a plan shows on the grass
    planning: '#ffe08f',
    // Pale as a torch, by night too: the theme's own blue for In review looks just like the one for Building
    reviewing: '#7ff5ff',
    // Of its own
    road: '#7b766e', kerb: '#cdc5b2', lane: '#e9c25a', stripe: '#f4eedd', brick: '#a5553f', trim: '#fffaf0',
    wire: '#3c463c', bulb: ['#ff3b4a', '#ffc857', '#4fd08a', '#5aa9ff'], vine: '#a8432b', crack: '#4d3629', gate: '#ff2d3f', seep: '#8e1b31',
    pumpkin: '#e2822b', stem: '#5f6b34', red: '#c2412f', tar: '#6d665f', tyre: '#2c2825', concrete: '#c9c4b6', neon: '#b83a72', screen: '#7fe3ef', lab: '#cfeaff',
    rot: '#4a3c34', tendril: '#6a4438', heat: '#ffd9a0', hide: '#a39287', flesh: '#c2473f', ivory: '#f6ecd6', brow: '#2b211c',
    hair: ['#6b4226', '#4a3020', '#a4602f'], denim: '#4a6a90', cap: '#3a64b4', pack: '#9a6f3a', walkie: '#33363c', suit: '#f1eee6',
    paper: '#f3e9c9', timber: '#cf9f5c', truck: '#e8b23f', bus: '#edb02f', tank: '#c3d6d8', box: '#c0925c',
  },
  night: {
    ground: '#2a3a58', meadow: '#324468', soil: '#151b2f', rock: '#2f3b58', sand: '#1b2438', path: '#2f3d5a',
    leaf: ['#3a2740', '#40233a', '#2c3558', '#242f4e'], trunk: '#080b16', crop: '#4a4258', flower: ['#4a2a35', '#3d2030', '#54404a'],
    water: '#1c1830', shallow: '#151e33', deep: '#2a0f20', foam: '#cfdcf5',
    wall: ['#7286b0', '#5f78a0', '#7c7fa8', '#6680ad'], beam: '#1b2238', wood: '#465680', stone: '#43516f', door: '#141a2c', glass: '#10182a', metal: '#6a7894',
    roof: ['#3a3052', '#28405c', '#33324f', '#353a58'], cloth: ['#8797c0', '#8a7a6a', '#5a75a0'],
    light: '#ffd58a', smoke: '#4a5676', sun: '#b9c4ff', sky: '#6a78b8', haze: '#3a0f1f', accent: '#cfdcf5',
    // The theme's own blue and yellow for the night are close to a review and to a run that needs you
    planning: '#ffe08f', working: '#58aeed', reviewing: '#b6fbff',
    road: '#111a2b', kerb: '#36435f', lane: '#7a6a48', stripe: '#5a6a8c', brick: '#6a4a68', trim: '#93a8cc',
    wire: '#2c3a4a', vine: '#04060c', crack: '#05070e', pumpkin: '#a35a30', stem: '#3d4a38',
    red: '#7a2f42', tar: '#1c2438', tyre: '#070910', concrete: '#6f7fa3', neon: '#8f2f6a', screen: '#6fe0ff', lab: '#bfe2ff',
    rot: '#0a0c18', tendril: '#0d0f1d', heat: '#ffe2b8', hide: '#77718a', flesh: '#8f2a3c', ivory: '#cdd3e6', brow: '#090c18',
    hair: ['#2c2030', '#1c1828', '#4a3038'], denim: '#2f4468', cap: '#2a4688', pack: '#4a3f50', walkie: '#14182a', suit: '#a9b7d6',
    paper: '#b3a9b4', timber: '#6f6480', truck: '#9a7a4a', bus: '#a37a3a', tank: '#7387ad', box: '#74606a',
  },
  parts: {
    // A block with its pavement, and the half of each street that belongs to it.
    ground(kit, { wild }) {
      kit.tile('road', 0.06, ROAD - 0.06, { grow: 0.95 });
      kit.tile('kerb', 0.2, ROAD - 0.02, { grow: 0.36, round: 0.05 });
      kit.tile('soil', 0.6, -0.68, { grow: 0.02 });
      kit.tile('ground', 0.2, -0.2, { grow: 0.1, round: 0.08 });
      // The three sides that can be seen. The neighbours paint the line of the other three.
      for (let side = 0; side < 3; side++) {
        kit.group({ turn: -side * (Math.PI / 3) }, () => {
          for (let i = 0; i < 4; i++) kit.box('lane', [0.09, 0.012, 0.72], [5.8, ROAD, (i - 1.5) * 1.6]);
        });
      }
      for (let i = 0; i < 6; i++) {
        const at = spot(kit.random(0, TAU), kit.random(1, 4));
        dapple(kit, 'meadow', i, kit.random(0.5, 1.2), at, { sides: 8, turn: at[0] });
      }
      for (let i = 0; i < 16; i++) kit.box(`flower.${i % 3}`, [0.19, 0.03, 0.12], spot(kit.random(0, TAU), kit.random(0.8, 4.6), 0.015), { turn: i * 1.3 });
      if (wild) {
        // Where nobody works, the ground has begun to open.
        if (kit.chance(0.42)) kit.group({ turn: -kit.pick([0, 1, 2]) * (Math.PI / 3) }, () => {
          const along = kit.random(-1.4, 1.4);
          const path = [4.8, 4.3, 3.7, 3.1, 2.5, 1.9].map((far, i) => [far, along + (i % 2 ? 0.3 : -0.26) * kit.random(0.7, 1.2)]);
          rift(kit, path, 0.34);
        });
        return;
      }
      // The yard, and the way from the door to the street.
      kit.post('path', [2.8, 0.035], [-0.8, 0, -0.8], { sides: 8, turn: Math.PI / 8 });
      kit.box('path', [1.3, 0.04, 3.4], [2.05, 0, 2.05], { turn: FRONT, shade: 0.98 });
      for (let i = 0; i < 3; i++) kit.box('path', [1.3, 0.012, 0.05], [1.4 + i * 0.66, 0.036, 1.4 + i * 0.66], { turn: FRONT, shade: 0.8 });
    },

    // Steps down to the pavement, and a zebra crossing.
    bridge(kit, { length }) {
      for (const [edge, way] of [[0, 1], [length, -1]]) {
        for (let i = 0; i < 3; i++) kit.box('stone', [1.3, 0.24, 0.24], [0, -0.26 - i * 0.2, edge + way * (0.18 + i * 0.17)], { shade: 1.06 - i * 0.05 });
      }
      for (let i = 0; i < 4; i++) kit.box('stripe', [0.2, 0.014, length - 1.02], [(i - 1.5) * 0.36, ROAD, length / 2]);
    },

    wild(kit, { room }) {
      kit.pick(room > 1.6 ? large : small)(kit);
    },

    // The gate, in the oldest tree in town. One of the kids got there first.
    landmark(kit) {
      kit.post('kerb', [2.55, 0.12], [0, 0, 0], { sides: 18 });
      kit.post('ground', [2.42, 0.06], [0, 0.1, 0], { sides: 18, shade: 1.06 });
      kit.group({ at: [0, 0.16, 0], turn: FRONT }, () => {
        kit.post('rot', [1.5, 0.02], [0, 0, -0.1], { sides: 11 });
        kit.group({ at: [0, 0, -0.85] }, () => gateTree(kit));
        for (const path of [
          [[-0.3, 0.3, 0.15], [-0.65, 0.06, 0.7], [-0.4, 0.05, 1.5], [-0.8, 0.03, 2.2]],
          [[0.3, 0.3, 0.15], [0.3, 0.06, 1], [0.75, 0.05, 1.7], [0.5, 0.03, 2.3]],
          [[0.7, 0.3, -0.2], [1.35, 0.06, -0.1], [1.8, 0.05, -0.4], [2.35, 0.03, -0.1]],
          [[-0.7, 0.3, -0.2], [-1.4, 0.06, 0], [-1.85, 0.05, -0.4], [-2.35, 0.03, -0.1]],
        ]) tendril(kit, path, 0.2);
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

    hall(kit, { level, busy, state }) {
      const kind = kit.pick([0, 1, 2]);
      if (state === 'planning') return solid(kit, plans[kind]);
      kit.shade([5.4, 5.2], [0.2, 0.05, 0.2], 0.4);
      halls[kind](kit, level, busy);
      if (!busy) return;
      kit.light('light', 4.6, [0.6, 1, 2.6], { strength: 0.85, day: 0 });
      kit.light('light', 4.2, [2.7, 1, 0], { strength: 0.75, day: 0 });
    },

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
        rift(kit, torn, failed ? 1 : 0.6, failed ? 'gate' : 'crack', failed ? { glow: 0.95 } : {});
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
      if (index % 3 === 0) {
        // A tent in the yard.
        kit.gable('crew', [1.1, 0.95, 1.15], [0, 0, 0], { turn: TURN });
        kit.gable('crew', [1.14, 0.1, 0.2], [0, 0.88, 0], { turn: TURN, shade: 0.8 });
        kit.gable('brow', [0.04, 0.66, 0.6], [0, 0.02, 0.55], { turn: TURN, lit: awake });
        for (const side of [-1, 1]) kit.bar('wire', [side * 0.55, 0.12, 0.5], [side * 0.78, 0, 0.66], 0.035);
      } else if (index % 3 === 1) {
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
