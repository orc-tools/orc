// The toy orcs, what they carry and where they live. They are one tall and
// face +z. Gary is four tall, because it is his town.
import { brick, STUD, TURN, upright, WHOLE } from './bricks.js';

/** A hard hat for a head this wide, with the ridge over its top. */
function helmet(kit, color, wide, [x, y, z]) {
  kit.post(color, [wide * 1.16, wide * 0.17], [x, y, z + wide * 0.08], { sides: 10 });
  kit.dome(color, [wide * 1.04, wide * 0.86], [x, y + wide * 0.1, z], { sides: 10 });
  kit.box(color, [wide * 0.34, wide * 0.94, wide * 1.62], [x, y + wide * 0.1, z], { shade: 1.1 });
}

/** A braid over the shoulder, from the top down. */
function braid(kit, wide, [x, y, z]) {
  kit.dome('hair', [wide * 1.08, wide * 0.5], [x, y - wide * 0.2, z - wide * 0.1], { sides: 10 });
  [[0.98, 0, 0.3, 0.3], [1.1, -0.42, 0.42, 0.34], [1.12, -0.88, 0.5, 0.36], [1.02, -1.34, 0.56, 0.3]].forEach(([across, up, out, size]) => {
    kit.ball('hair', wide * size, [x + wide * across, y + wide * up, z + wide * out], { detail: 0 });
  });
}

/**
 * One of the many who do the work.
 * @param {{ shirt: string, hat: string, bib?: string, hair?: boolean }} clothes
 */
export function orc(kit, { shirt, hat, bib = 'brown', hair = false }) {
  for (const side of [-1, 1]) {
    kit.box('brown', [0.16, 0.27, 0.19], [side * 0.09, 0, 0]);
    kit.box('brown', [0.16, 0.1, 0.27], [side * 0.09, 0, 0.03], { shade: 0.8 });
    kit.bar(shirt, [side * 0.2, 0.6, 0], [side * 0.27, 0.42, 0.1], 0.115);
    kit.ball('skin', 0.07, [side * 0.275, 0.38, 0.13], { detail: 0 });
    kit.cone('skin', [0.07, 0.19], [side * 0.15, 0.79, 0], { sides: 4, lean: side * -1.15 });
    kit.cone('ivory', [0.03, 0.09], [side * 0.075, 0.69, 0.16], { sides: 4 });
  }
  upright(kit, shirt, [[-0.21, 0.27], [0.21, 0.27], [0.16, 0.63], [-0.16, 0.63]], 0.2, [0, 0, -0.1]);
  upright(kit, bib, [[-0.13, 0.27], [0.13, 0.27], [0.11, 0.5], [-0.11, 0.5]], 0.03, [0, 0, 0.1]);
  kit.post('skin', [0.165, 0.22, 0.155], [0, 0.63, 0], { sides: 8 });
  kit.box('black', [0.2, 0.04, 0.03], [0, 0.79, 0.15]);
  if (hair) braid(kit, 0.165, [0, 0.84, 0]);
  helmet(kit, hat, 0.175, [0, 0.83, 0]);
}

/** A spanner that is held upright, this long. */
function spanner(kit, long, [x, y, z]) {
  kit.group({ at: [x, y, z], scale: long }, () => {
    kit.box('metal', [0.13, 0.78, 0.08]);
    for (const side of [-1, 1]) kit.bar('metal', [side * 0.04, 0.74, 0], [side * 0.17, 0.88, 0], 0.12).bar('metal', [side * 0.17, 0.86, 0], [side * 0.12, 1.02, 0], 0.11);
  });
}

/** Whoever works in town. `index` tells three kinds of crew from each other. */
export function worker(kit, role, index) {
  if (role === 'clearer') {
    orc(kit, { shirt: 'vest', hat: 'white', bib: 'yellow' });
    kit.bar('brown', [0.29, 0.02, 0.2], [0.29, 1.02, 0.08], 0.05);
    kit.box('red', [0.36, 0.14, 0.14], [0.29, 0, 0.22]);
  } else if (role === 'reviewer') {
    // Sheila looks at everything twice.
    orc(kit, { shirt: 'reviewing', hat: 'red', hair: true });
    kit.bar('black', [-0.28, 0.32, 0.16], [-0.3, 0.56, 0.24], 0.055);
    kit.post('black', [0.17, 0.05], [-0.31, 0.7, 0.24], { tilt: TURN, sides: 10 });
    kit.post('reviewing', [0.13, 0.05], [-0.31, 0.7, 0.26], { tilt: TURN, sides: 10, glow: 0.6 });
  } else {
    orc(kit, { shirt: 'crew', hat: 'helmet' });
    if (index === 0) spanner(kit, 0.72, [0.29, 0.22, 0.17]);
    if (index === 1) kit.group({ at: [0, 0.34, 0.28], scale: 0.5 }, () => brick(kit, 'red', [2, 2, 1], [-1, 0, -0.5], WHOLE));
    if (index === 2) kit.box('blue', [0.42, 0.3, 0.03], [0, 0.34, 0.22], { tilt: -0.5 }).box('white', [0.3, 0.2, 0.03], [0, 0.39, 0.225], { tilt: -0.5 });
  }
}

// ── Homes ────────────────────────────────────────────────────────────────────────────────────────

/** The homes of the crew, each about one wide, in the colour of whoever lives there. */
const homes = [
  // A cabin.
  (kit, lit) => {
    kit.box('grey', [1.02, 0.08, 1.02]);
    kit.box('white', [0.84, 0.46, 0.84], [0, 0.08, 0]);
    kit.gable('crew', [1.06, 0.48, 1.06], [0, 0.54, 0]);
    kit.box('crew', [1.06, 0.1, 0.24], [0, 0.96, 0], { shade: 1.06 });
    for (const x of [-0.27, 0.27]) kit.post('crew', [0.09, 0.08], [x, 1.06, 0], { sides: 8, shade: 1.12 });
    kit.box('brown', [0.26, 0.4, 0.05], [-0.18, 0.08, 0.42]);
    kit.box('glass', [0.24, 0.22, 0.05], [0.2, 0.22, 0.42], { lit });
    kit.box('glass', [0.05, 0.22, 0.3], [0.42, 0.22, 0], { lit });
  },
  // A caravan.
  (kit, lit) => {
    for (const x of [-0.24, 0.24]) kit.post('black', [0.13, 0.62], [x, 0.13, -0.31], { tilt: TURN, sides: 10 });
    kit.box('crew', [1.06, 0.3, 0.6], [0, 0.16, 0]);
    kit.box('white', [1.06, 0.3, 0.6], [0, 0.46, 0]);
    kit.box('crew', [0.94, 0.12, 0.56], [0, 0.76, 0], { shade: 1.06 });
    for (const x of [-0.3, 0, 0.3]) kit.post('crew', [0.09, 0.08], [x, 0.88, 0], { sides: 8, shade: 1.12 });
    kit.box('glass', [0.34, 0.2, 0.05], [-0.26, 0.5, 0.29], { lit });
    kit.box('brown', [0.24, 0.46, 0.05], [0.22, 0.2, 0.29]);
    kit.box('glass', [0.05, 0.2, 0.3], [0.52, 0.5, 0], { lit });
    kit.bar('grey', [-0.5, 0.2, 0], [-0.74, 0.12, 0], 0.07);
  },
  // Round bricks under a dome.
  (kit, lit) => {
    kit.post('grey', [0.55, 0.08], [0, 0, 0], { sides: 12 });
    kit.post('white', [0.46, 0.4], [0, 0.08, 0], { sides: 12 });
    kit.dome('crew', [0.52, 0.46], [0, 0.48, 0], { sides: 12 });
    kit.post('crew', [0.1, 0.1], [0, 0.92, 0], { sides: 8, shade: 1.12 });
    kit.box('brown', [0.28, 0.4, 0.06], [0, 0.08, 0.44]);
    kit.box('glass', [0.17, 0.18, 0.06], [0, 0.24, 0.46], { lit });
  },
];

export function home(kit, { index, awake }) {
  kit.shade([1.7, 1.7], [0, 0.06, 0], 0.34);
  homes[index % homes.length](kit, awake);
  if (awake) kit.light('light', 1.7, [0.2, 0.5, 0.7], { strength: 0.9, day: 0 });
}

// ── Gary ─────────────────────────────────────────────────────────────────────────────────────────

/** One hand holds a spanner. The other one lifts the next golden brick. */
export function gary(kit) {
  for (const side of [-1, 1]) {
    kit.box('brown', [0.72, 1.1, 0.8], [side * 0.39, 0, 0], { round: 0.05 });
    kit.box('brown', [0.72, 0.36, 1.12], [side * 0.39, 0, 0.14], { round: 0.05, shade: 0.84 });
  }
  kit.box('brown', [1.54, 0.26, 0.84], [0, 1.1, 0], { shade: 0.9 });
  kit.box('black', [1.56, 0.12, 0.86], [0, 1.34, 0]);
  kit.box('gold', [0.26, 0.17, 0.06], [0, 1.315, 0.43]);
  // A green chest in brown overalls.
  upright(kit, 'skin.0', [[-0.8, 1.44], [0.8, 1.44], [0.6, 2.58], [-0.6, 2.58]], 0.78, [0, 0, -0.39]);
  upright(kit, 'brown', [[-0.62, 1.44], [0.62, 1.44], [0.5, 2.16], [-0.5, 2.16]], 0.07, [0, 0, 0.38]);
  kit.box('sand', [0.42, 0.34, 0.06], [0, 1.62, 0.44], { shade: 0.86 });
  for (const side of [-1, 1]) {
    kit.bar('brown', [side * 0.4, 2.1, 0.42], [side * 0.36, 2.6, 0.36], 0.16);
    kit.post('metal', [0.09, 0.05], [side * 0.4, 2.1, 0.46], { tilt: TURN, sides: 8 });
  }
  // The arm with the spanner hangs down.
  kit.ball('skin.0', 0.3, [-0.78, 2.3, 0]);
  kit.bar('skin.0', [-0.82, 2.26, 0], [-1.08, 1.62, 0.24], 0.36, { sides: 8 });
  kit.bar('skin.0', [-1.08, 1.66, 0.22], [-1.06, 1.42, 0.62], 0.32, { sides: 8 });
  kit.post('skin.0', [0.24, 0.3], [-1.06, 1.24, 0.72], { sides: 8, shade: 0.9 });
  spanner(kit, 1.9, [-1.06, 0.7, 0.72]);
  // He looks around for whoever comes by.
  kit.moving({ at: [0, 2.58, 0] }, face => {
    face.post('skin.0', [0.34, 0.12], [0, 0, 0], { sides: 10, shade: 0.8 });
    face.box('skin.0', [1.2, 1.02, 1.02], [0, 0.1, 0], { round: 0.2 });
    for (const side of [-1, 1]) {
      upright(face, 'skin.0', [[side * 0.52, 0.42], [side * 1.06, 0.98], [side * 0.54, 0.86]], 0.16, [0, 0, -0.1], { shade: 0.94 });
      face.post('black', [0.165, 0.05], [side * 0.27, 0.68, 0.49], { tilt: TURN, sides: 12 });
      face.post('ivory', [0.135, 0.06], [side * 0.27, 0.68, 0.5], { tilt: TURN, sides: 12, shade: 1.15 });
      face.post('black', [0.06, 0.05], [side * 0.25, 0.68, 0.55], { tilt: TURN, sides: 8 });
      face.box('brow', [0.42, 0.14, 0.12], [side * 0.29, 0.8, 0.52], { lean: side * 0.24 });
      upright(face, 'ivory', [[side * 0.2, 0.24], [side * 0.38, 0.24], [side * 0.32, 0.56]], 0.1, [0, 0, 0.49], { shade: 1.1 });
    }
    upright(face, 'brow', [[-0.14, 0.44], [0.14, 0.44], [0, 0.66]], 0.12, [0, 0, 0.5]);
    face.box('black', [0.44, 0.05, 0.04], [0, 0.25, 0.5]);
    helmet(face, 'helmet', 0.66, [0, 1, 0]);
  }, (head, t) => {
    head.rotation.y = Math.sin(t * 0.27) * 0.32;
    head.rotation.x = Math.sin(t * 0.61) * 0.04;
  });
  kit.moving({ at: [0.8, 2.34, 0] }, arm => {
    arm.ball('skin.0', 0.3, [0, 0, 0]);
    arm.bar('skin.0', [0, 0, 0], [0.34, 0.12, 0.52], 0.36, { sides: 8 });
    arm.bar('skin.0', [0.34, 0.08, 0.5], [0.3, 0.52, 0.86], 0.32, { sides: 8 });
    arm.post('skin.0', [0.24, 0.26], [0.28, 0.54, 0.9], { sides: 8, shade: 0.9 });
    arm.group({ at: [0.28 - STUD, 0.8, 0.9 - STUD / 2] }, () => brick(arm, 'gold', [2, 2, 1], [0, 0, 0], { ...WHOLE, glow: 0.25 }));
  }, (arm, t) => {
    arm.rotation.x = -0.12 + Math.sin(t * 0.55) * 0.2;
  });
}

/** How many golden bricks the pile beside Gary has room for. */
const MOST = 24;
/** A pile of golden bricks, four in every layer. It is four studs by two, from its corner with the lowest x and z. */
export function gold(kit, count) {
  const gap = 0.07;
  for (let i = 0; i < Math.min(count, MOST); i++) {
    const [layer, k] = [Math.floor(i / 4), i % 4];
    const [w, d, x, z] = layer % 2 ? [1, 2, k, 0] : [2, 1, (k % 2) * 2, 1 - Math.floor(k / 2)];
    brick(kit, 'gold', [w - gap, 2, d - gap], [x + gap / 2, layer * 2, z + gap / 2], { shade: 0.93 + ((i * 5) % 7) * 0.03 });
  }
}
